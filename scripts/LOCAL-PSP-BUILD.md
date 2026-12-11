# Local PSP build runner

The Build tab submits the current project's generated C or saved C draft to a small local HTTP service; it does not accept shell commands, custom Makefiles, or arbitrary build arguments. Code remains hidden unless **코드 보기** is selected. The service writes the submitted source into a fresh temporary directory, runs a fixed `make` recipe with `shell: false`, returns the compiler log, and exposes `EBOOT.PBP` only when it actually exists. Failed temporary workspaces are removed. Successful artifacts are bearer-token protected and expire after 15 minutes (cleanup runs on the next request).

## Setup (Debian ARM64 host)

1. Install Docker Engine and Docker Compose v2 on a native Debian ARM64 host, and make sure the host has internet access.
2. From the project root run `bash scripts/setup-local-psp-build.sh`. It verifies `dpkg --print-architecture` and the Docker daemon architecture are ARM64, generates a private token at `scripts/.env.psp`, and starts the runner.
3. The first container image build compiles the official `pspdev/psptoolchain` source inside an ARM64 Debian container. This may take a long time and requires substantial free disk space and network access. This approach does not rely on the ambiguous-architecture Debian release archive, and is not a claim of a prebuilt PSPDEV Debian ARM64 package.
4. Enter `http://127.0.0.1:8787` and the printed token in Build > Runner connection. The app saves these values locally. The Build tab loads the current project source automatically; tap **PSP 빌드** to compile without a terminal command. On iOS/Android, the PBP result opens the system file-sharing sheet so it can be saved or shared.

If the build fails, read its returned compiler log. The demo diagnostics remain available, but are explicitly not a real build.

## Phone access and security

By default the service binds to loopback only. To use a phone on the same trusted LAN, set `PSP_BUILD_BIND=<host LAN IP>` in `scripts/.env.psp`, stop and restart Compose, and enter `http://<host LAN IP>:8787` in the app. Keep the generated random token secret, restrict firewall access to your LAN, and do not expose this plain-HTTP service to the public internet. The bearer token protects build and artifact routes; `/health` is intentionally unauthenticated and returns only service health/compiler name. The runner accepts source up to 200 KB, each build has a 2-minute process timeout, and Compose limits the container to 2 GB RAM, 2 CPUs and 128 processes. LAN transport is not encrypted. The toolchain is built from official PSPDEV sources on ARM64; an actual ARM64 Docker build was not available for validation in the current development environment.

`docker compose --env-file scripts/.env.psp -f scripts/docker-compose.psp.yml down` stops the service. Re-run the setup script to start it again. The app can build only while the runner is running and reachable from the device.
