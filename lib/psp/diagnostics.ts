export type DiagnosticSeverity = "error" | "warning" | "info";

export type BuildDiagnostic = {
  severity: DiagnosticSeverity;
  title: string;
  explanation: string;
  steps: string[];
  matched: boolean;
};

const UNKNOWN: BuildDiagnostic = {
  severity: "info",
  title: "로그에서 익숙한 오류를 찾지 못했어요",
  explanation: "에러가 시작되는 줄과 그 위의 첫 번째 warning을 함께 확인해 보세요. 첫 오류가 뒤따르는 오류의 원인인 경우가 많아요.",
  steps: ["오류가 포함된 로그를 빠짐없이 붙여넣어요.", "파일명과 줄 번호가 있으면 해당 줄 주변의 C 코드를 확인해요.", "PSPDEV 버전과 실행한 명령도 함께 기록해요."],
  matched: false,
};

export function analyzeBuildLog(log: string): BuildDiagnostic {
  const text = log.toLowerCase();
  if (!text.trim()) return UNKNOWN;

  if (/psp-gcc:.*(not found|command not found)|psp-gcc.*찾을 수 없/.test(text)) {
    return {
      severity: "error",
      title: "PSPDEV 컴파일러를 찾을 수 없어요",
      explanation: "현재 터미널이 실제 PSPDEV AMD64 빌드 환경에 연결되지 않았거나, PATH에 PSPDEV bin 경로가 빠졌을 수 있어요. 앱의 터미널은 데모 모드라 실제 컴파일을 실행하지 않습니다.",
      steps: ["PSPDEV가 설치된 Linux AMD64 환경인지 확인해요.", "`command -v psp-gcc` 로 실행 경로를 확인해요.", "PATH에 PSPDEV의 bin 디렉터리를 추가한 뒤 새 터미널에서 다시 확인해요."],
      matched: true,
    };
  }

  if (/fatal error:.*psp(debug|kernel|display|ctrl).*\.h: no such file|no such file or directory.*psp(debug|kernel)/.test(text)) {
    return {
      severity: "error",
      title: "PSP 헤더 파일을 찾지 못했어요",
      explanation: "일반 C 컴파일러를 사용 중이거나 PSPDEV SDK 경로가 설정되지 않았을 수 있어요.",
      steps: ["`psp-config --pspdev-path` 로 SDK 설치 경로를 확인해요.", "호스트용 `gcc` 대신 `psp-gcc`를 사용해요.", "빌드 스크립트가 PSPDEV의 include 경로를 덮어쓰지 않는지 확인해요."],
      matched: true,
    };
  }

  if (/undefined reference to.*pspdebugscreen/.test(text)) {
    return {
      severity: "error",
      title: "PSP 디버그 화면 라이브러리 연결이 빠졌어요",
      explanation: "헤더는 읽었지만 링커가 `pspDebugScreen...` 함수가 들어 있는 라이브러리를 못 찾고 있어요.",
      steps: ["PSPDEV 프로젝트의 기본 Makefile 또는 라이브러리 목록을 사용해요.", "컴파일 단계뿐 아니라 링크 단계에도 PSP 시스템 라이브러리가 포함됐는지 봐요.", "링커 옵션은 소스/오브젝트 파일 뒤에 두고 다시 빌드해요."],
      matched: true,
    };
  }

  if (/undefined reference to [`']?main|undefined reference to `?_?main/.test(text)) {
    return {
      severity: "error",
      title: "프로그램 시작 함수 main을 찾을 수 없어요",
      explanation: "링크 대상에 `int main(int argc, char *argv[])` 함수가 없거나, main이 든 소스 파일이 빌드 목록에서 빠졌어요.",
      steps: ["시작 함수 이름이 `main`인지 확인해요.", "main이 포함된 `.c` 파일이 Makefile의 소스 목록에 있는지 확인해요.", "C++ 파일이라면 이름 맹글링 여부를 확인해요."],
      matched: true,
    };
  }

  if (/expected [';']|expected ';'|expected expression/.test(text)) {
    return {
      severity: "error",
      title: "C 문장 끝이나 괄호가 맞지 않는 것 같아요",
      explanation: "C 컴파일러가 필요한 토큰을 찾지 못했어요. 표시된 줄보다 바로 앞 줄에서 괄호나 세미콜론이 빠진 경우가 흔해요.",
      steps: ["오류 줄과 그 위 한두 줄을 함께 확인해요.", "`{}`·`()`가 짝을 이루는지 살펴봐요.", "변수 선언과 실행 문장 뒤에 `;`가 있는지 확인해요."],
      matched: true,
    };
  }

  return UNKNOWN;
}
