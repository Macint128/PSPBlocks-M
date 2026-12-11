#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if ! command -v docker >/dev/null 2>&1; then echo "Docker is required. Install Docker Engine with Compose v2 on the Debian ARM64 host." >&2; exit 1; fi
ARCH="$(dpkg --print-architecture 2>/dev/null || true)"
if [[ "$ARCH" != arm64 ]]; then echo "Unsupported host architecture: ${ARCH:-unknown}. This setup targets Debian ARM64 only; it will not run ARM binaries on another architecture." >&2; exit 1; fi
if ! docker compose version >/dev/null 2>&1; then echo "Docker Compose v2 is required (docker compose)." >&2; exit 1; fi
if ! docker info --format '{{.Architecture}}' 2>/dev/null | grep -qiE 'aarch64|arm64'; then echo "Docker daemon architecture is not ARM64. Use a native ARM64 daemon; emulation is not enabled by this setup." >&2; exit 1; fi
ENV_FILE="$ROOT/scripts/.env.psp"
if [[ ! -f "$ENV_FILE" ]]; then umask 077; printf 'BUILD_TOKEN=%s\n' "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')" > "$ENV_FILE"; fi
TOKEN="$(sed -n 's/^BUILD_TOKEN=//p' "$ENV_FILE" | head -n1)"
if [[ ${#TOKEN} -lt 24 ]]; then echo "Invalid runner token in scripts/.env.psp; remove it and rerun setup." >&2; exit 1; fi
echo "Building ARM64 PSP toolchain image in a Debian ARM64 container. The first source build can take a long time and requires internet access."
echo "This uses the official psptoolchain source build, not a verified prebuilt Debian ARM64 PSPDEV archive."
docker compose --env-file "$ENV_FILE" -f scripts/docker-compose.psp.yml up -d --build
printf '\nRunner URL: http://127.0.0.1:8787\nRunner token: %s\n' "$TOKEN"
echo "For phone access only: edit scripts/.env.psp and set PSP_BUILD_BIND to the host's LAN IP, then restart Compose. Do so only on a trusted LAN; the random token is required."
echo "Compose project: docker compose --env-file scripts/.env.psp -f scripts/docker-compose.psp.yml"
