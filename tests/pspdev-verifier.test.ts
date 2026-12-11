// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../scripts/verify-pspdev-ish.py", import.meta.url));
const archive = "alpine-pspdev-x86.tar.gz";
const directories: string[] = [];
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const fixture = () => {
  const dir = mkdtempSync(join(tmpdir(), "pspdev-verifier-"));
  directories.push(dir);
  const data = Buffer.from("Synthetic fixture, not a PSPDEV SDK");
  writeFileSync(join(dir, `${archive}.part00`), data);
  const manifest = {
    formatVersion: 1, architecture: "x86", libc: "musl", archive,
    sha256: hash(data), archiveBytes: data.length,
    verification: { qemu: true, ishCli: true, iosApp: false },
    chunks: [{ file: `${archive}.part00`, bytes: data.length, sha256: hash(data) }],
  };
  const save = () => writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
  save();
  const run = () => spawnSync("python3", [script, dir, "--assemble"], { encoding: "utf8" });
  return { dir, data, manifest, save, run };
};
afterEach(() => { for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe("PSPDEV chunk verifier behavior", () => {
  it("assembles validated chunks and accepts a second run", () => {
    const f = fixture();
    expect(f.run().status).toBe(0);
    expect(readFileSync(join(f.dir, archive))).toEqual(f.data);
    expect(f.run().status).toBe(0);
  });
  it("does not publish an archive when overall hash fails and permits repair", () => {
    const f = fixture();
    f.manifest.sha256 = "0".repeat(64); f.save();
    expect(f.run().status).toBe(1);
    expect(existsSync(join(f.dir, archive))).toBe(false);
    expect(readdirSync(f.dir).some(name => name.includes("assembling"))).toBe(false);
    f.manifest.sha256 = hash(f.data); f.save();
    expect(f.run().status).toBe(0);
  });
  it("repairs an existing invalid canonical archive from valid chunks", () => {
    const f = fixture();
    writeFileSync(join(f.dir, archive), "broken");
    expect(f.run().status).toBe(0);
    expect(readFileSync(join(f.dir, archive))).toEqual(f.data);
  });
  it("rejects incomplete validation metadata before publishing", () => {
    const f = fixture();
    f.manifest.verification.ishCli = false; f.save();
    expect(f.run().status).toBe(1);
    expect(existsSync(join(f.dir, archive))).toBe(false);
  });
  it("rejects mutated chunks and removes staging files", () => {
    const f = fixture();
    writeFileSync(join(f.dir, `${archive}.part00`), Buffer.alloc(f.data.length));
    expect(f.run().status).toBe(1);
    expect(existsSync(join(f.dir, archive))).toBe(false);
    expect(readdirSync(f.dir).some(name => name.includes("assembling"))).toBe(false);
  });
  it("does not follow chunk symlinks", () => {
    const f = fixture();
    const part = join(f.dir, `${archive}.part00`);
    rmSync(part); writeFileSync(join(f.dir, "external"), f.data);
    symlinkSync(join(f.dir, "external"), part);
    expect(f.run().status).toBe(1);
  });
});
