# iSH용 PSPDEV SDK 번들

이 디렉터리는 Alpine x86·musl용 PSPDEV를 iSH의 Linux 파일시스템으로 전달하는 경로입니다. SDK는 iOS Mach-O 라이브러리가 아닙니다. iSH 에뮬레이터 내부에서 실행하는 32비트 x86 Linux 프로그램입니다.

## 배포 파일

`alpine-pspdev-x86.tar.gz`는 Alpine 런타임과 `/usr/local/pspdev`를 담는 루트 파일시스템 아카이브입니다. `manifest.json`에 아카이브 크기와 SHA256이 기록됩니다. 두 파일 모두 존재할 때 CocoaPods가 `PspDevIsh.bundle`에 포함합니다. 일부 SDK만 빌드한 상태에서는 패키징 도구가 배포 파일을 만들지 않습니다.

GitHub의 단일 파일 크기 제한을 피하기 위해 Git에는 최대 75 MiB 조각인 `.tar.gz.part00`, `.part01` 등을 저장합니다. 전체 아카이브는 로컬에서 재조립하며 Git 추적에서 제외합니다. CocoaPods 설치 전에 다음 명령을 실행합니다. iOS CI도 같은 절차를 수행합니다.

```bash
python3 scripts/verify-pspdev-ish.py --assemble
```

각 조각과 전체 파일의 SHA256을 모두 확인합니다. 파일 이름을 바꾸거나 조각을 빼면 검증에 실패합니다. iSH에는 조각 파일이 아니라 재조립한 `.tar.gz`를 가져옵니다.

원본 소스와 검토한 커밋은 `SOURCES.json`에 있습니다. 실제 빌드에 사용된 커밋은 SDK의 `build.txt`를 기준으로 확인합니다. 빌드 변경사항은 `scripts/pspdev-ish`와 `scripts/package-pspdev-ish.py`에 있습니다.

## 빌드와 검증

전용 Alpine 3.14 x86 빌드 환경에서 다음 순서로 실행합니다. ARM64·x86_64용 Alpine에서 빌드한 호스트 바이너리는 이 배포 형식과 다릅니다.

```bash
bash scripts/pspdev-ish/prepare-alpine.sh
PSPDEV_JOBS=4 bash scripts/pspdev-ish/build-in-alpine.sh
bash scripts/pspdev-ish/verify.sh
```

GitHub Actions의 **Rebuild PSPDEV for iSH (Alpine x86)** 워크플로는 수동으로 실행합니다. x86_64 Linux 러너에서 32비트 Alpine 컨테이너를 사용하므로 ARM64→x86 에뮬레이션 없이 빌드합니다. 결과 아티팩트는 SDK 설치 경로, 단계 표식, 로그와 대응 소스를 담는 빌드 루트이며, 아직 iSH 검증을 마친 배포 루트 파일시스템은 아닙니다. QEMU/iSH 검증과 최종 패키징은 별도로 수행합니다.

Alpine 3.14의 GPGME 1.15는 pacman 7.1에 부족합니다. `prepare-alpine.sh`는 체크섬을 고정한 GPGME 1.18.0을 소스 빌드하며 OpenPGP 서명 지원을 유지합니다. 선택적 C++/Qt/Python 언어 바인딩만 제외합니다. 배포 파일에는 새 GPGME 공유 라이브러리를 복사하고 `manifest.json`의 `runtimeOverrides`에 기록합니다. Alpine APK 목록에는 원래 패키지 버전이 남아 있으므로 두 기록을 함께 확인합니다.

전체 빌드는 binutils/GDB, GCC C/C++ 두 단계, newlib, pthread-embedded, PSP 패키지 관리 도구, PSPSDK, 추가 PSP 라이브러리, PSPLINK USB 도구와 ebootsigner를 포함합니다. `LOCAL_PACKAGE_BUILD=1`로 PSP 라이브러리도 소스에서 빌드합니다. 공식 `psp-packages/build.sh`가 기본 전체 빌드에서 제외하는 `lua51`, `lua52`, `lua53`, `pocketpy`, `luasocket`은 별도 선택 빌드 대상입니다.

격리된 root 빌드에서는 PSPSDK가 빌드한 `psp-makepkg`에 공식 PSP pacman 패치의 `--asroot` 옵션을 사용합니다. 이 옵션을 생략하면 pacman의 root 안전 차단으로 PSP 패키지 단계가 중단됩니다. 일반 호스트에서 임의로 root 패키지 빌드를 허용하는 설정은 아닙니다.

x86 호스트 컴파일러 래퍼는 i486/no-MMX/no-SSE/no-SSE2 옵션을 사용합니다. 이 옵션은 PSP용 MIPS 컴파일러에 전달하지 않습니다. `PSPDEV_JOBS=1`로 동시 실행 수를 줄일 수 있습니다. iSH 자체에서 소스 전체를 빌드하면 매우 오래 걸릴 수 있으므로 전용 빌드 호스트 사용을 권장합니다.

`verify.sh`는 C/C++를 각각 `-O0`·`-O2`로 컴파일합니다. LTO 오브젝트와 정적 아카이브를 만들고, C++/STL/예외 처리 샘플을 SDK와 링크해 `EBOOT.PBP`를 생성합니다. QEMU와 공식 iSH CLI에서 모두 성공한 검증 기록이 있어야 패키징할 수 있습니다. PSP 프로그램을 iSH에서 실행하는 테스트는 아닙니다.

```bash
sudo python3 scripts/package-pspdev-ish.py \
  --build-root /path/to/alpine-build \
  --runtime-root /path/to/fresh-alpine-runtime \
  --verification /path/to/verification.json
python3 scripts/verify-pspdev-ish.py
```

런타임 루트는 Alpine 3.14.10 x86 minirootfs를 새 디렉터리에 풀어 준비합니다. 빌드 루트와 공유하지 않습니다. `/src`와 네이티브 빌드 가속 도구는 런타임 배포 파일에 넣지 않습니다.

## iSH와 앱의 차이

iSH 앱의 파일시스템 가져오기 기능에 루트 파일시스템 아카이브를 전달한 뒤 새 환경에서 다음을 확인합니다. 기존 iSH 파일시스템을 교체하기 전에 별도 백업을 보관하세요.

```sh
. /etc/profile.d/pspdev.sh
psp-gcc --version
psp-config --pspsdk-path
```

PSPBlocks-M의 `getSdkBundle()`은 번들 파일의 메타데이터와 SHA256을 확인하고 로컬 파일 URI를 반환합니다. 압축 해제, fakefs 가져오기, 셸 실행, TTY 연결은 구현하지 않습니다. `archive_bundled` 상태도 SDK가 앱에 들어 있다는 뜻입니다. 앱 내부 컴파일 성공을 뜻하지 않습니다. 기존 빌드 버튼은 계속 설정된 Debian ARM64 HTTP 러너를 사용합니다.

iSH CLI 검증과 iPhone 앱 검증은 구분합니다. Swift/CocoaPods/Xcode 빌드와 iOS 수명주기·메모리 제약은 macOS 및 실제 기기에서 확인해야 합니다. PSPLINK의 USB 호스트 도구를 포함해도 iSH에서 PSP USB 연결을 사용할 수 있다는 뜻은 아닙니다.

## 라이선스와 대응 소스

GCC/binutils/GDB의 GPL 조건, libstdc++의 GCC Runtime Library Exception, newlib·PSPSDK 및 각 PSP 라이브러리의 개별 라이선스를 적용합니다. Alpine 런타임 패키지의 소스와 빌드 레시피도 함께 추적해야 합니다. iSH의 GPL과 추가 iOS 조건은 `modules/psp-native-runtime/licenses`에 있습니다.

앱이나 SDK 바이너리를 배포할 때 정확한 대응 소스, 라이선스 텍스트, 사용한 패치와 빌드 방법을 제공해야 합니다. `SOURCES.json`은 소스 추적 목록이며, 각 라이선스가 요구하는 완전한 대응 소스 전달을 대신하지 않습니다. SDK의 라이선스 디렉터리와 소스 배포 기록을 함께 유지합니다.
