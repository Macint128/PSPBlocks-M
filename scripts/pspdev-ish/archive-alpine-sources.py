#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Preserve exact installed Alpine recipes and checksum-verified source files.

Usage:
  python3 archive-alpine-sources.py RUNTIME_ROOT OUTPUT [--cache-dir DIR ...]

Only OUTPUT is written; RUNTIME_ROOT and cache directories are read-only. Recipes
are untrusted text, never sourced, executed, or passed to a shell. Exit status 2
means the inventory has unresolved entries (unless --allow-incomplete is given).
"""
import argparse
import concurrent.futures
import datetime
import fnmatch
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import posixpath
import re
import shutil
import sys
import tarfile
import threading
import time
import urllib.parse
import urllib.request

API = 'https://gitlab.alpinelinux.org/api/v4/projects/alpine%2Faports'
BRANCH_API = 'https://api.github.com/repos/alpinelinux/aports/commits/3.14-stable'
GIT_REPOSITORY = 'https://gitlab.alpinelinux.org/alpine/aports.git'
MIRROR = 'https://distfiles.alpinelinux.org/distfiles/v3.14/'
NAME = re.compile(r'^[A-Za-z0-9_.+@\-]+$')
ASSIGN = re.compile(r'^\s*([A-Za-z_][A-Za-z0-9_]*)(\+?)=(.*)$')
FUNC = re.compile(r'^[A-Za-z_][A-Za-z0-9_]*\s*\(\s*\)\s*\{')


def digest(path, algorithm='sha256'):
    h = hashlib.new(algorithm)
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def json_write(path, obj):
    path.write_text(json.dumps(obj, indent=2, sort_keys=True) + '\n')


class Unsupported(ValueError):
    pass


def parameter(expr, env):
    """A deliberately small, deterministic subset of POSIX/bash expansion."""
    match = re.fullmatch(r'([A-Za-z_][A-Za-z0-9_]*)(.*)', expr, re.S)
    if not match:
        raise Unsupported('unsupported parameter: ${' + expr + '}')
    name, suffix = match.groups()
    if suffix.startswith(':-'):
        return env.get(name) or evaluate(suffix[2:], env)
    if name not in env:
        raise Unsupported('unknown/dynamic variable: ' + name)
    value = env[name]
    if not suffix:
        return value
    if suffix.startswith('//') or suffix.startswith('/'):
        global_replace = suffix.startswith('//')
        rest = suffix[2:] if global_replace else suffix[1:]
        parts = rest.split('/')
        if len(parts) != 2 or not parts[0] or any(c in parts[0] for c in '*?[]'):
            raise Unsupported('unsupported replacement: ${' + expr + '}')
        return value.replace(parts[0], parts[1], -1 if global_replace else 1)
    for operator in ('%%', '##', '%', '#'):
        if suffix.startswith(operator):
            pattern = suffix[len(operator):]
            if '$' in pattern or '[' in pattern:
                raise Unsupported('unsupported trim pattern: ' + pattern)
            sizes = range(len(value), -1, -1) if len(operator) == 2 else range(len(value) + 1)
            for n in sizes:
                part = value[len(value)-n:] if operator[0] == '%' else value[:n]
                if fnmatch.fnmatchcase(part, pattern):
                    return value[:len(value)-n] if operator[0] == '%' else value[n:]
            return value
    raise Unsupported('unsupported parameter: ${' + expr + '}')


def evaluate(raw, env):
    """Parse one shell assignment RHS as data, with no command execution."""
    result, quote, i = [], None, 0
    while i < len(raw):
        c = raw[i]
        if c == "'" and quote != '"':
            quote = None if quote == "'" else "'"
            i += 1
            continue
        if c == '"' and quote != "'":
            quote = None if quote == '"' else '"'
            i += 1
            continue
        if quote == "'":
            result.append(c)
            i += 1
            continue
        if c == '\\':
            i += 1
            if i >= len(raw):
                raise Unsupported('trailing backslash')
            if raw[i] != '\n':
                result.append(raw[i])
            i += 1
            continue
        if c == '`' or (c == '$' and raw[i:i+2] == '$('):
            raise Unsupported('command/arithmetic substitution is not executed')
        if c == '$':
            if raw[i:i+2] == '${':
                end = raw.find('}', i+2)
                if end == -1 or '{' in raw[i+2:end]:
                    raise Unsupported('nested/unclosed parameter expansion')
                result.append(parameter(raw[i+2:end], env))
                i = end + 1
                continue
            match = re.match(r'\$([A-Za-z_][A-Za-z0-9_]*)', raw[i:])
            if not match:
                raise Unsupported('unsupported dollar expansion')
            name = match.group(1)
            if name not in env:
                raise Unsupported('unknown/dynamic variable: ' + name)
            result.append(env[name])
            i += len(match.group(0))
            continue
        if quote is None and c.isspace():
            tail = raw[i:].strip()
            if tail and not tail.startswith('#'):
                raise Unsupported('unquoted whitespace or shell commands in assignment')
            break
        if quote is None and c in ';|&<>()':
            raise Unsupported('shell syntax in assignment')
        result.append(c)
        i += 1
    if quote:
        raise Unsupported('unclosed quote')
    return ''.join(result)


def continued(raw):
    quote, escape = None, False
    for index, c in enumerate(raw):
        if escape:
            escape = False
        elif c == '#' and quote is None and (index == 0 or raw[index-1].isspace()):
            break
        elif c == '\\' and quote != "'":
            escape = True
        elif c in "\"'" and (quote is None or quote == c):
            quote = None if quote == c else c
    return quote is not None or escape


def parse_recipe(text, arch):
    """Ignore function bodies; reject conditional definitions used by source."""
    env = {'CARCH': arch}
    errors, conditional, definitions = {}, set(), {}
    lines, i, in_function, depth = text.splitlines(), 0, False, 0
    while i < len(lines):
        line = lines[i]
        i += 1
        if in_function:
            if line.startswith('}'):
                in_function = False
            continue
        if FUNC.match(line):
            in_function = not line.rstrip().endswith('}')
            continue
        stripped = line.strip()
        if not stripped or stripped.startswith('#'):
            continue
        if re.match(r'^(fi|esac|done)\b', stripped):
            depth = max(0, depth - 1)
            continue
        if re.match(r'^(if|case|for|while|until)\b', stripped):
            depth += 1
            # A multi-line conditional block is never evaluated.
            continue
        match = ASSIGN.match(line)
        if not match:
            # Catch conditional one-liners mutating relevant data.
            for name in re.findall(r'(?:^|[ ;])([A-Za-z_][A-Za-z0-9_]*)=', line):
                conditional.add(name)
            continue
        name, append, raw = match.groups()
        while continued(raw) and i < len(lines):
            raw += '\n' + lines[i]
            i += 1
        if depth:
            conditional.add(name)
            continue
        definitions.setdefault(name, []).append(raw)
        try:
            value = evaluate(raw, env)
            if append:
                if name not in env:
                    raise Unsupported('append to unknown variable: ' + name)
                value = env[name] + value
            env[name] = value
            errors.pop(name, None)
        except Unsupported as exc:
            env.pop(name, None)
            errors[name] = str(exc)
    problems = []
    for required in ('pkgver', 'pkgrel', 'source'):
        if required not in env:
            problems.append(required + ': ' + errors.get(required, 'missing assignment'))
        if required in conditional:
            problems.append(required + ': conditional assignment not evaluated')
    # A source expression depending on a conditionally mutated variable is unsafe.
    dependencies = set()
    todo = ['source', 'pkgver', 'pkgrel']
    while todo:
        name = todo.pop()
        for raw in definitions.get(name, []):
            for dep in re.findall(r'\$(?:\{)?([A-Za-z_][A-Za-z0-9_]*)', raw):
                if dep not in dependencies:
                    dependencies.add(dep)
                    todo.append(dep)
    for name in sorted(dependencies & conditional):
        problems.append(name + ': source/version depends on conditional assignment')
    checksums = {}
    for algorithm in ('sha512', 'sha256', 'sha1', 'md5'):
        key = algorithm + 'sums'
        if key in conditional:
            problems.append(key + ': conditional checksums not evaluated')
        if key in errors:
            problems.append(key + ': ' + errors[key])
        value = env.get(key, '')
        for row in value.splitlines():
            fields = row.split()
            if not fields:
                continue
            if len(fields) != 2:
                problems.append(key + ': malformed checksum row')
                continue
            expected, filename = fields
            if expected == 'SKIP':
                problems.append('unverified source checksum (SKIP): ' + filename)
            elif not re.fullmatch('[0-9a-fA-F]{' + str(hashlib.new(algorithm).digest_size * 2) + '}', expected):
                problems.append('invalid checksum: ' + filename)
            else:
                checksums.setdefault(filename, {})[algorithm] = expected.lower()
    if not checksums and env.get('source', '').strip():
        problems.append('no usable source checksums')
    return env, checksums, list(dict.fromkeys(problems))


class Downloader:
    def __init__(self, output, total_limit, file_limit, timeout):
        self.output, self.total_limit, self.file_limit, self.timeout = output, total_limit, file_limit, timeout
        self.lock, self.downloaded = threading.Lock(), 0

    def get(self, url, target, checksums=None, limit=None):
        checksums = checksums or {}
        if target.is_file() and self.valid(target, checksums):
            return {'url': url, 'reused': True}
        limit = min(limit or self.file_limit, self.file_limit)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(target.name + '.part-' + str(threading.get_ident()))
        for attempt in range(2):
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'PSPDEV-Alpine-source-preservation/1.0'})
                with urllib.request.urlopen(req, timeout=self.timeout) as response, tmp.open('wb') as stream:
                    length = response.headers.get('Content-Length')
                    if length and int(length) > limit:
                        raise ValueError('file size exceeds configured cap')
                    size = 0
                    while True:
                        block = response.read(256 * 1024)
                        if not block:
                            break
                        size += len(block)
                        with self.lock:
                            self.downloaded += len(block)
                            total = self.downloaded
                        if size > limit or total > self.total_limit:
                            raise ValueError('download byte cap exceeded')
                        stream.write(block)
                    final_url = response.url
                if not self.valid(tmp, checksums):
                    raise ValueError('APKBUILD checksum mismatch')
                os.replace(tmp, target)
                return {'url': url, 'final_url': final_url, 'reused': False}
            except Exception:
                tmp.unlink(missing_ok=True)
                if attempt:
                    raise
                time.sleep(0.4)

    @staticmethod
    def valid(path, checksums):
        return all(digest(path, alg) == value for alg, value in checksums.items())


def safe_filename(name):
    if not NAME.fullmatch(name) or name in ('.', '..'):
        raise Unsupported('unsafe/non-flat filename: ' + repr(name))
    return name


def unpack_recipe(archive, destination, recipe_path):
    """Never tar.extract; materialize only regular files/internal link contents.

    The untouched archive preserves exact symlinks. Extracted internal symlinks
    become ordinary files, with their original targets recorded separately.
    """
    with tarfile.open(archive, 'r:gz') as tar:
        members = tar.getmembers()
        if len(members) > 10000 or sum(m.size for m in members) > 64 * 1024 * 1024:
            raise ValueError('oversized filtered recipe archive')
        by_name = {member.name: member for member in members}
        files, links = [], []
        for member in members:
            parts = PurePosixPath(member.name).parts
            if not parts or member.name.startswith('/') or '..' in parts:
                raise ValueError('unsafe tar member')
            relative = PurePosixPath(*parts[1:])
            if str(relative) == '.' or member.isdir():
                continue
            if not str(relative).startswith(recipe_path + '/'):
                raise ValueError('archive not restricted to requested recipe directory')
            if not (member.isfile() or member.issym() or member.islnk()):
                raise ValueError('recipe archive contains special file: ' + member.name)
            resolved = member
            for _ in range(16):
                if resolved.isfile():
                    break
                if resolved.linkname.startswith('/'):
                    raise ValueError('absolute recipe link rejected')
                target = (posixpath.join(posixpath.dirname(resolved.name), resolved.linkname)
                          if resolved.issym() else resolved.linkname)
                target = posixpath.normpath(target)
                allowed = parts[0] + '/' + recipe_path + '/'
                if not target.startswith(allowed) or target not in by_name:
                    raise ValueError('external/missing recipe link target: ' + target)
                resolved = by_name[target]
            else:
                raise ValueError('recipe link cycle/excessive depth')
            if not resolved.isfile():
                raise ValueError('recipe link target is not a regular file')
            files.append((relative, resolved))
            if member.issym() or member.islnk():
                links.append({'path': str(relative), 'target': member.linkname,
                              'type': 'symlink' if member.issym() else 'hardlink'})
        for relative, resolved in files:
            local = destination.joinpath(*relative.parts)
            local.parent.mkdir(parents=True, exist_ok=True)
            with tar.extractfile(resolved) as src, local.open('wb') as dst:
                shutil.copyfileobj(src, dst)
        if links:
            json_write(destination / 'MATERIALIZED-LINKS.json', links)
    if not (destination / recipe_path / 'APKBUILD').is_file():
        raise ValueError('APKBUILD missing from filtered recipe archive')


def installed_inventory(raw):
    records = []
    mapping = {'P': 'name', 'V': 'version', 'o': 'origin', 'L': 'license',
               'A': 'architecture', 'c': 'aports_commit', 'C': 'apk_checksum',
               'U': 'upstream_url', 't': 'build_timestamp'}
    for stanza in raw.decode().split('\n\n'):
        record = {}
        for line in stanza.splitlines():
            if len(line) > 1 and line[1] == ':' and line[0] in mapping:
                record[mapping[line[0]]] = line[2:]
        if 'name' in record:
            record['origin'] = record.get('origin') or record['name']
            records.append(record)
    return sorted(records, key=lambda item: item['name'])


def cache_index(directories):
    result = {}
    for directory in directories:
        if not directory.is_dir():
            continue
        for root, dirs, files in os.walk(directory, followlinks=False):
            dirs[:] = [d for d in dirs if d not in ('.git', 'proc', 'sys', 'dev', 'node_modules')]
            for name in files:
                path = Path(root) / name
                if path.is_file() and not path.is_symlink():
                    result.setdefault(name, []).append(path)
    return result


def capture_origin(packages, args, output, dl, cache):
    first = packages[0]
    origin, commit = first['origin'], first.get('aports_commit', '')
    result = {'origin': origin, 'aports_commit': commit, 'packages': [p['name'] for p in packages],
              'installed_versions': sorted({p.get('version', '') for p in packages}),
              'licenses': sorted({p.get('license', '') for p in packages}),
              'status': 'unresolved', 'issues': [], 'sources': []}
    try:
        safe_filename(origin)
        if not re.fullmatch('[0-9a-f]{40}', commit):
            raise Unsupported('missing exact installed aports commit; no latest-branch substitution')
        root = output / 'origins' / (origin + '-' + commit)
        root.mkdir(parents=True, exist_ok=True)
        recipe_errors = []
        for repo in ('main', 'community', 'testing'):
            recipe_path = repo + '/' + origin
            url = API + '/repository/archive.tar.gz?' + urllib.parse.urlencode({'sha': commit, 'path': recipe_path})
            archive = root / 'aports-recipe.tar.gz'
            try:
                provenance = dl.get(url, archive, limit=16 * 1024 * 1024)
                unpack_recipe(archive, root / 'recipe', recipe_path)
                result.update({'recipe_path': recipe_path, 'recipe_archive': str(archive.relative_to(output)),
                               'recipe_provenance': provenance})
                break
            except Exception as exc:
                recipe_errors.append(repo + ': ' + str(exc))
                archive.unlink(missing_ok=True)
        else:
            raise ValueError('exact recipe unavailable: ' + '; '.join(recipe_errors))
        directory = root / 'recipe' / recipe_path
        env, checksums, issues = parse_recipe((directory / 'APKBUILD').read_text(), first.get('architecture', 'x86'))
        result['issues'].extend(issues)
        result['recipe_version'] = env.get('pkgver', '') + '-r' + env.get('pkgrel', '')
        result['recipe_license'] = env.get('license')
        if any(v != result['recipe_version'] for v in result['installed_versions']):
            result['issues'].append('recipe version does not equal every installed package version')
        entries = {}
        for token in env.get('source', '').split():
            if '::' in token:
                filename, url = token.split('::', 1)
            elif urllib.parse.urlparse(token).scheme:
                url = token
                filename = urllib.parse.unquote(PurePosixPath(urllib.parse.urlparse(token).path).name)
            else:
                filename, url = token, None
            try:
                safe_filename(filename)
            except Unsupported as exc:
                result['issues'].append(str(exc))
                continue
            if filename in entries and entries[filename] != url:
                result['issues'].append('conflicting source filename: ' + filename)
            entries[filename] = url
        # Checksum-only files are also preserved even when a dynamic source cannot
        # be parsed. Such preservation never clears the parse failure above.
        for filename in checksums:
            entries.setdefault(filename, None)
        for filename, url in sorted(entries.items()):
            item = {'filename': filename, 'upstream_url': url, 'expected_checksums': checksums.get(filename, {}),
                    'status': 'unresolved'}
            result['sources'].append(item)
            try:
                safe_filename(filename)
                expected = checksums.get(filename)
                if not expected:
                    raise ValueError('no usable APKBUILD checksum; refusing unverified distfile')
                target = root / 'distfiles' / filename
                local = directory / filename
                if local.is_file() and dl.valid(local, expected):
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(local, target)
                    item['provenance'] = {'kind': 'exact-aports-local-file'}
                elif target.is_file() and dl.valid(target, expected):
                    item['provenance'] = {'kind': 'existing-verified-output'}
                else:
                    for source in cache.get(filename, []):
                        if dl.valid(source, expected):
                            target.parent.mkdir(parents=True, exist_ok=True)
                            shutil.copy2(source, target)
                            item['provenance'] = {'kind': 'verified-local-cache', 'path': str(source)}
                            break
                    else:
                        candidates = [MIRROR + urllib.parse.quote(filename)]
                        if url:
                            parsed = urllib.parse.urlparse(url)
                            if parsed.scheme not in ('http', 'https', 'ftp'):
                                raise Unsupported('unsupported source URL protocol: ' + parsed.scheme)
                            if parsed.scheme == 'http':
                                candidates.append('https:' + url[5:])
                            candidates.append(url)
                        candidates.extend(base.rstrip('/') + '/' + urllib.parse.quote(filename)
                                          for base in args.extra_distfile_mirror)
                        failures = []
                        for candidate in dict.fromkeys(candidates):
                            try:
                                item['provenance'] = dl.get(candidate, target, expected)
                                break
                            except Exception as exc:
                                failures.append(candidate + ': ' + str(exc))
                        else:
                            raise ValueError('; '.join(failures))
                item.update({'status': 'preserved-verified', 'file': str(target.relative_to(output)),
                             'sha256': digest(target), 'bytes': target.stat().st_size})
            except Exception as exc:
                item['error'] = str(exc)
                result['issues'].append(filename + ': ' + str(exc))
        if not result['issues']:
            result['status'] = 'complete-source-capture'
        json_write(root / 'ORIGIN.json', result)
    except Exception as exc:
        result['issues'].append(str(exc))
    print(origin + '@' + commit[:12] + ': ' + result['status'] + ' (' +
          str(len(result['sources'])) + ' files, ' + str(len(result['issues'])) + ' issues)', flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('runtime_root', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--cache-dir', type=Path, action='append', default=[])
    parser.add_argument('--extra-distfile-mirror', action='append', default=[],
                        help='additional flat HTTP(S) mirror, always verified against APKBUILD checksums')
    parser.add_argument('--branch-commit', help='immutable 3.14-stable commit; otherwise resolve the official mirror')
    parser.add_argument('--workers', type=int, default=4)
    parser.add_argument('--max-download-mib', type=int, default=2048)
    parser.add_argument('--max-file-mib', type=int, default=256)
    parser.add_argument('--timeout', type=int, default=30)
    parser.add_argument('--allow-incomplete', action='store_true', help='exit 0 after explicitly recording unresolved entries')
    args = parser.parse_args()
    runtime, output = args.runtime_root.resolve(), args.output.resolve()
    if output == runtime or runtime in output.parents or output in runtime.parents:
        parser.error('output must be separate from runtime_root')
    if not 1 <= args.workers <= 8 or not 1 <= args.max_download_mib < 5120 or args.max_file_mib <= 0:
        parser.error('workers must be 1..8 and total downloads must be below 5 GiB')
    if any(urllib.parse.urlparse(base).scheme not in ('http', 'https') for base in args.extra_distfile_mirror):
        parser.error('supplemental mirrors must use HTTP(S)')
    raw = (runtime / 'lib/apk/db/installed').read_bytes()
    packages = installed_inventory(raw)
    if not packages:
        parser.error('empty installed package inventory')
    output.mkdir(parents=True, exist_ok=True)
    (output / 'installed.apk-db').write_bytes(raw)
    dl = Downloader(output, args.max_download_mib * 1024 * 1024, args.max_file_mib * 1024 * 1024, args.timeout)
    branch = {'name': '3.14-stable', 'repository': GIT_REPOSITORY, 'commit': args.branch_commit}
    global_issues = []
    if args.branch_commit and not re.fullmatch('[0-9a-f]{40}', args.branch_commit):
        parser.error('--branch-commit must be a full immutable SHA-1 commit')
    if not args.branch_commit:
        try:
            metadata = output / 'branch-resolution.json'
            metadata.unlink(missing_ok=True)
            branch['resolution'] = dl.get(BRANCH_API, metadata, limit=1024 * 1024)
            data = json.loads(metadata.read_text())
            branch['commit'] = data['sha']
            branch['commit_date'] = data['commit']['committer']['date']
            if not re.fullmatch('[0-9a-f]{40}', branch['commit']):
                raise ValueError('invalid branch commit response')
        except Exception as exc:
            global_issues.append('3.14-stable branch pin unresolved: ' + str(exc))
    json_write(output / 'PACKAGES.json', packages)
    # Preserve license texts already present in the runtime, without following
    # links outside it. Full upstream tarballs retain their own license texts.
    licenses = runtime / 'usr/share/licenses'
    if licenses.is_dir():
        for root, dirs, files in os.walk(licenses, followlinks=False):
            dirs[:] = [d for d in dirs if not (Path(root) / d).is_symlink()]
            for name in files:
                path = Path(root) / name
                if path.is_file() and not path.is_symlink():
                    target = output / 'runtime-license-texts' / path.relative_to(licenses)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(path, target)
    shutil.copy2(Path(__file__), output / 'archive-alpine-sources.py')
    groups = {}
    for package in packages:
        key = (package['origin'], package.get('aports_commit', ''))
        groups.setdefault(key, []).append(package)
    cache = cache_index(args.cache_dir)
    print('Inventory: ' + str(len(packages)) + ' packages, ' + str(len({p[0] for p in groups})) +
          ' origins, ' + str(len(groups)) + ' exact origin revisions; branch ' + str(branch['commit']), flush=True)
    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(capture_origin, group, args, output, dl, cache) for _, group in sorted(groups.items())]
        for future in concurrent.futures.as_completed(futures):
            results.append(future.result())
    results.sort(key=lambda r: (r['origin'], r['aports_commit']))
    captured = {(r['origin'], r['aports_commit']) for r in results if r['status'] == 'complete-source-capture'}
    complete_origins = {origin for origin, _ in groups if all(key in captured for key in groups if key[0] == origin)}
    complete_packages = sum((p['origin'], p.get('aports_commit', '')) in captured for p in packages)
    sources = [s for result in results for s in result['sources']]
    summary = {'packages_total': len(packages), 'packages_complete_source_capture': complete_packages,
               'packages_unresolved': len(packages) - complete_packages,
               'origins_total': len({key[0] for key in groups}), 'origins_complete_source_capture': len(complete_origins),
               'origins_unresolved': len({key[0] for key in groups}) - len(complete_origins),
               'origin_revisions_total': len(groups), 'origin_revisions_complete_source_capture': len(captured),
               'origin_revisions_unresolved': len(groups) - len(captured),
               'source_files_total': len(sources), 'source_files_preserved_verified': sum(s['status'] == 'preserved-verified' for s in sources),
               'source_files_unresolved': sum(s['status'] != 'preserved-verified' for s in sources),
               'downloaded_bytes_this_run': dl.downloaded}
    manifest = {'format_version': 1, 'created_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                'scope': 'Installed Alpine runtime origins only; not a legal compliance certification.',
                'runtime_root': str(runtime), 'installed_database_sha256': hashlib.sha256(raw).hexdigest(),
                'branch_pin': branch, 'summary': summary, 'global_issues': global_issues, 'origins': results,
                'extra_distfile_mirrors': args.extra_distfile_mirror}
    json_write(output / 'INVENTORY.json', manifest)
    json_write(output / 'UNRESOLVED.json', {'global_issues': global_issues,
               'origins': [r for r in results if r['status'] != 'complete-source-capture']})
    (output / 'README.txt').write_text(
        'Alpine runtime corresponding-source preservation\n'
        '===============================================\n'
        'PACKAGES.json and installed.apk-db identify the installed package metadata.\n'
        'INVENTORY.json maps each package origin/revision to the exact aports commit\n'
        'recorded by apk, its full aport directory, patches, build/install scripts,\n'
        'and checksum-verified source distfiles. 3.14-stable is pinned separately;\n'
        'current branch recipes are NOT substituted for historical installed ones.\n'
        'Untouched recipe tarballs preserve links. In extracted recipes, internal\n'
        'links are materialized as regular files; MATERIALIZED-LINKS.json records\n'
        'their original targets. No archive can create an external filesystem link.\n'
        'Upstream source archives are retained intact, including their license texts.\n'
        'Available installed license texts are also copied to runtime-license-texts.\n'
        'APKBUILDs are untrusted data. No recipes or shell fragments were executed.\n'
        'Only plain assignments/simple parameter expansions are parsed. Dynamic or\n'
        'conditional source/version expressions remain explicitly unresolved even\n'
        'if all checksum-listed files were separately preserved from Alpine mirrors.\n'
        'complete-source-capture means an exact recipe/version and all parsed source\n'
        'files were captured and verified; it is NOT a GPL-compliance certification.\n'
        'UNRESOLVED.json must be reviewed before distributing a source offer. Runtime\n'
        'local changes, replacement libraries (including external GPGME upgrades),\n'
        'SDK/toolchain sources, transitive build tools, build environment/instructions\n'
        'and license-specific obligations need separate preservation/review. Recipes\n'
        'describe build dependencies but this does not capture all their sources.\n'
        'SHA256SUMS hashes every regular file except SHA256SUMS itself.\n'
        'Verify: cd THIS_DIRECTORY && sha256sum -c SHA256SUMS\n'
        'Re-run with the same output to retry failures/reuse verified source files:\n'
        'python3 archive-alpine-sources.py RUNTIME_ROOT THIS_DIRECTORY '
        '--branch-commit ' + str(branch['commit']) + '\n'
        'Exit 2 indicates unresolved entries; --allow-incomplete suppresses only\n'
        'that exit code, never the recorded failures. Downloads are capped below\n'
        '5 GiB by default, with 4 bounded workers and no historical git clone.\n')
    hashes = []
    for path in sorted(output.rglob('*')):
        if path.is_file() and not path.is_symlink() and path != output / 'SHA256SUMS' and '.part-' not in path.name:
            hashes.append(digest(path) + '  ' + str(path.relative_to(output)))
    (output / 'SHA256SUMS').write_text('\n'.join(hashes) + '\n')
    print(json.dumps(summary, indent=2), flush=True)
    print('Inventory SHA256: ' + digest(output / 'INVENTORY.json'), flush=True)
    return 2 if (global_issues or summary['packages_unresolved']) and not args.allow_incomplete else 0


if __name__ == '__main__':
    sys.exit(main())
