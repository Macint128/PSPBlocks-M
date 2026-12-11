#!/usr/bin/env bash
# Rebuild official PSPDEV from source for 32-bit x86 musl (iSH).
set -Eeuo pipefail
export PSPDEV=${PSPDEV:-/usr/local/pspdev}
export PSPDEV_JOBS=${PSPDEV_JOBS:-4}
export LOCAL_PACKAGE_BUILD=1
export PATH="/opt/ish-host/bin:$PSPDEV/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
mkdir -p /opt/ish-host/bin "$PSPDEV" /src/logs /src/state
for compiler in gcc g++; do
  if [ -x "/opt/ish-host/bin/native-$compiler" ]; then
    cp "/opt/ish-host/bin/native-$compiler" "/opt/ish-host/bin/$compiler"
    continue
  fi
  cat > "/opt/ish-host/bin/$compiler" <<EOF
#!/bin/sh
exec /usr/bin/$compiler -march=i486 -mtune=generic -mno-mmx -mno-sse -mno-sse2 "\$@"
EOF
  chmod +x "/opt/ish-host/bin/$compiler"
done
ln -sf gcc /opt/ish-host/bin/cc
ln -sf g++ /opt/ish-host/bin/c++
cat > /opt/ish-host/bin/getconf <<'EOF'
#!/bin/sh
if [ "$1" = _NPROCESSORS_ONLN ]; then
  echo "${PSPDEV_JOBS:-4}"
else
  exec /usr/bin/getconf "$@"
fi
EOF
chmod +x /opt/ish-host/bin/getconf
export MAKEFLAGS="-j$PSPDEV_JOBS"
export WITH_PYTHON=no
# These variables must not leak host CPU flags into PSP target builds.
unset CC CXX CFLAGS CXXFLAGS CPPFLAGS LDFLAGS || true
stage() {
  local name=$1; shift
  if [ -f "/src/state/$name.done" ]; then
    echo "SKIP $name (already completed)"; return
  fi
  echo "START $name $(date -u +%FT%TZ)"
  "$@" 2>&1 | tee "/src/logs/$name.log"
  touch "/src/state/$name.done"
  echo "DONE $name $(date -u +%FT%TZ)"
}
cd /src/psptoolchain-allegrex
stage binutils ./toolchain.sh 1
stage gcc-stage1 ./toolchain.sh 2
stage newlib ./toolchain.sh 3
stage pthread ./toolchain.sh 4
stage gcc-stage2 ./toolchain.sh 5
cd /src/psptoolchain-extra
stage extra ./build-all.sh
cd /src/pspsdk
stage sdk ./build-and-install.sh
cd /src/pspdev
if [ "$(id -u)" = 0 ] && [ -x "$PSPDEV/bin/psp-makepkg" ]; then
  # psp-pacman carries the explicit --asroot option for this isolated build.
  # Without it pacman's safety guard aborts the LOCAL_PACKAGE_BUILD path.
  sed -i 's/^makepkg "\$@"$/makepkg --asroot "\$@"/' "$PSPDEV/bin/psp-makepkg"
fi
stage libraries env LOCAL_PACKAGE_BUILD=1 ./build-all.sh 3
stage psplinkusb ./build-all.sh 4
stage ebootsigner ./build-all.sh 5
psp-gcc --version
psp-g++ --version
psp-config --pspsdk-path
printf 'PSPDEV_SOURCE_BUILD_COMPLETED\n'
