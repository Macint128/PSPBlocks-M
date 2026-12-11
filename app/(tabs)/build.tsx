import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as SecureStore from "expo-secure-store";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { analyzeBuildLog } from "@/lib/psp/diagnostics";
import { generateC } from "@/lib/psp/codegen";
import { loadBlocks, loadCodeDraft } from "@/lib/psp/project-store";
import PspNativeRuntimeModule from "@/modules/psp-native-runtime/src/PspNativeRuntimeModule";
import type { NativeRuntimeStatus } from "@/modules/psp-native-runtime/src/PspNativeRuntime.types";

const DEMO_LOG = "psp-gcc: command not found";
const SAMPLE_ERRORS = [
  { label: "컴파일러 없음", log: "psp-gcc: command not found" },
  { label: "헤더 없음", log: "fatal error: pspdebug.h: No such file or directory" },
  { label: "링커 오류", log: "undefined reference to `pspDebugScreenInit'" },
];
const DEFAULT_SOURCE = `#include <pspkernel.h>\n#include <pspdebug.h>\n\nPSP_MODULE_INFO("PSPBlocks", 0, 1, 0);\nPSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER);\n\nint main(int argc, char *argv[]) {\n    pspDebugScreenInit();\n    pspDebugScreenPrintf("Hello from PSP Blocks!\\n");\n    sceKernelSleepThread();\n    return 0;\n}`;
const URL_KEY = "psp-build-runner-url";
const TOKEN_KEY = "psp-build-runner-token";
const getSaved = async (key: string): Promise<string> => {
  try { return (Platform.OS === "web" ? globalThis.localStorage?.getItem(key) : await SecureStore.getItemAsync(key)) ?? ""; } catch { return ""; }
};
const save = async (key: string, value: string) => {
  try { if (Platform.OS === "web") globalThis.localStorage?.setItem(key, value); else await SecureStore.setItemAsync(key, value); } catch { /* Storage may be unavailable in preview. */ }
};
const unavailableRuntimeStatus = (): NativeRuntimeStatus => ({
  platform: Platform.OS,
  nativeBridge: "unavailable",
  pspdevCompiler: "not_linked",
  ppssppCore: "not_linked",
  ishLinuxCore: "not_linked",
  ishLinuxShell: "not_bootable",
});

export default function BuildScreen() {
  const [runnerUrl, setRunnerUrl] = useState("");
  const [token, setToken] = useState("");
  const [source, setSource] = useState(DEFAULT_SOURCE);
  const [log, setLog] = useState("");
  const [busy, setBusy] = useState(false);
  const [resultUrl, setResultUrl] = useState("");
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [runtimeStatus] = useState<NativeRuntimeStatus>(() => {
    try {
      return PspNativeRuntimeModule?.getRuntimeStatus() ?? unavailableRuntimeStatus();
    } catch {
      return unavailableRuntimeStatus();
    }
  });
  const diagnostic = useMemo(() => analyzeBuildLog(log), [log]);
  useEffect(() => { void Promise.all([getSaved(URL_KEY), getSaved(TOKEN_KEY)]).then(([url, savedToken]) => { setRunnerUrl(url); setToken(savedToken); }); }, []);
  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([loadBlocks(), loadCodeDraft()]).then(([blocks, draft]) => {
      if (!active) return;
      setSource(draft ?? (blocks ? generateC(blocks) : DEFAULT_SOURCE));
    });
    return () => { active = false; };
  }, []));

  const runDemo = () => { setResultUrl(""); setLog(`[DEMO] PSPDEV toolchain is not connected\n${DEMO_LOG}`); setShowAnalysis(true); };
  const inspectSample = (sample: (typeof SAMPLE_ERRORS)[number]) => { setLog(sample.log); setShowAnalysis(true); };
  const build = async () => {
    const base = runnerUrl.trim().replace(/\/+$/, "");
    if (!base || !token.trim()) { setLog("빌드 러너 URL과 토큰을 입력하세요. 먼저 Debian ARM64 컴퓨터에서 setup-local-psp-build.sh를 실행해야 합니다."); setResultUrl(""); return; }
    setBusy(true); setShowAnalysis(false); setResultUrl(""); setLog("로컬 PSPDEV 러너에 연결 중…\n소스 전송 및 컴파일을 기다리는 중입니다.");
    await Promise.all([save(URL_KEY, base), save(TOKEN_KEY, token.trim())]);
    try {
      const response = await fetch(`${base}/build`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token.trim()}` }, body: JSON.stringify({ source }) });
      const data = await response.json();
      setLog(`${data.ok ? "빌드 성공" : "빌드 실패"} (HTTP ${response.status})\n${data.log || data.error || "러너가 응답을 반환하지 않았습니다."}`);
      if (data.ok && data.eboot) setResultUrl(`${base}${data.eboot}`);
      setShowAnalysis(!data.ok);
    } catch (e) {
      setLog(`러너 연결에 실패했습니다. URL/토큰과 러너 상태를 확인하세요.\n${e instanceof Error ? e.message : String(e)}`);
      setShowAnalysis(true);
    } finally { setBusy(false); }
  };
  const download = async () => {
    if (!resultUrl) return;
    try {
      if (Platform.OS === "web") {
        const res = await fetch(resultUrl, { headers: { authorization: `Bearer ${token.trim()}` } });
        if (!res.ok) throw new Error(`다운로드 실패 (HTTP ${res.status})`);
        const blob = await res.blob(); const href = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = href; anchor.download = "EBOOT.PBP"; anchor.click(); URL.revokeObjectURL(href);
      } else {
        const directory = FileSystem.cacheDirectory;
        if (!directory) throw new Error("기기에 임시 파일을 저장할 수 없습니다.");
        const file = await FileSystem.downloadAsync(resultUrl, `${directory}EBOOT.PBP`, { headers: { authorization: `Bearer ${token.trim()}` } });
        if (file.status < 200 || file.status >= 300) throw new Error(`다운로드 실패 (HTTP ${file.status})`);
        let shareUri = file.uri;
        if (Platform.OS === "ios" && PspNativeRuntimeModule) {
          const staged = await PspNativeRuntimeModule.stagePbp(file.uri);
          shareUri = staged.uri;
          setLog((current) => `${current}\nPBP 헤더 검증 및 앱 내부 보관 완료: ${staged.fileName}`);
        } else if (Platform.OS === "ios") {
          setLog((current) => `${current}\n네이티브 브리지가 없는 실행 환경입니다. PBP를 기존 파일 공유 경로로 전달합니다.`);
        }
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(shareUri, { mimeType: "application/octet-stream", dialogTitle: "EBOOT.PBP 저장 또는 공유" });
        else setLog((current) => `${current}\nEBOOT.PBP가 기기에 저장되었습니다: ${shareUri}`);
      }
    } catch (e) { setLog((current) => `${current}\n${e instanceof Error ? e.message : String(e)}`); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.header}><View><Text style={styles.kicker}>BUILD & DEBUG</Text><Text style={styles.title}>PSP 빌드</Text></View><View style={styles.headerMark}><Text style={styles.headerMarkText}>⌘</Text></View></View>
        <Text style={styles.subtitle}>러너를 한 번 연결하면 버튼 하나로 컴파일해요.</Text>
        <View style={styles.statusCard}>
          <View style={styles.statusTop}><View style={styles.statusDot} /><Text style={styles.statusTitle}>기기 내 PSP 런타임 PoC</Text></View>
          <Text style={styles.statusBody}>
            {runtimeStatus.pspdevCompiler === "archive_bundled" ? "Alpine x86·musl용 PSPDEV SDK 루트 파일시스템이 앱에 포함되어 있습니다. " : "이 실행 환경에는 PSPDEV SDK 번들이 없습니다. "}
            iSH fakefs 가져오기와 세션·TTY 브리지는 아직 구현되지 않아 앱 내부 셸은 부팅되지 않습니다. 아래 빌드는 계속 Debian ARM64 러너를 사용합니다. PPSSPP 코어도 화면·입력·오디오 프런트엔드 전에는 게임을 실행하지 않습니다.
          </Text>
          <View style={styles.tagRow}>
            <Text style={styles.tag}>브리지 {runtimeStatus.nativeBridge === "ready" ? "연결됨" : "미연결"}</Text>
            <Text style={styles.tag}>{runtimeStatus.pspdevCompiler === "archive_bundled" ? "PSPDEV 번들 포함 · 미실행" : "PSPDEV 번들 없음"}</Text>
            <Text style={styles.tag}>{runtimeStatus.ishLinuxCore === "framework_bundled" ? "iSH 코어 포함 · 셸 미부팅" : "iSH 코어 미연결"}</Text>
            <Text style={styles.tag}>{runtimeStatus.ppssppCore === "framework_bundled" ? "PPSSPP 코어 포함 · 미실행" : "PPSSPP 코어 미연결"}</Text>
          </View>
        </View>
        <View style={styles.configCard}><Text style={styles.sectionTitle}>러너 연결</Text><Text style={styles.fieldLabel}>러너 주소</Text><TextInput value={runnerUrl} onChangeText={setRunnerUrl} onBlur={() => void save(URL_KEY, runnerUrl.trim())} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.1.20:8787" placeholderTextColor="#898899" style={styles.field} /><Text style={styles.fieldLabel}>러너 토큰</Text><TextInput value={token} onChangeText={setToken} onBlur={() => void save(TOKEN_KEY, token.trim())} autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="setup 스크립트가 출력한 토큰" placeholderTextColor="#898899" style={styles.field} /><Text style={styles.smallHelp}>같은 컴퓨터에서는 http://127.0.0.1:8787. 휴대전화는 같은 LAN에서 호스트의 LAN 주소를 입력하세요. LAN 공개는 setup 문서의 보안 주의사항을 확인하세요.</Text></View>
        <View style={styles.consoleCard}><View style={styles.consoleHeader}><View style={styles.consoleTitleRow}><View style={styles.consoleLed} /><Text style={styles.consoleTitle}>BUILD CONSOLE</Text></View><Text style={styles.demoBadge}>LOCAL RUNNER</Text></View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}><View><Text style={styles.fieldLabel}>현재 프로젝트 소스</Text><Text style={styles.smallHelp}>블록 또는 저장된 C 초안에서 자동으로 불러옵니다 · {source.length.toLocaleString()}자</Text></View><Pressable onPress={() => setShowCode((value) => !value)} accessibilityLabel={showCode ? "코드 숨기기" : "코드 보기"} style={styles.demoButton}><Text style={styles.demoButtonText}>{showCode ? "코드 숨기기" : "코드 보기"}</Text></Pressable></View>
          {showCode && <TextInput value={source} onChangeText={setSource} multiline autoCapitalize="none" autoCorrect={false} spellCheck={false} placeholder="C 소스 코드" placeholderTextColor="#77778A" style={styles.sourceInput} textAlignVertical="top" />}
          <Pressable onPress={build} disabled={busy} style={[styles.buildButton, busy && styles.disabledButton]}>{busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buildButtonText}>PSP 빌드</Text>}</Pressable>
          <Text style={styles.consoleHelp}>고정된 Makefile로 제출한 C 코드만 컴파일합니다. 임의 명령어나 Makefile은 실행하지 않습니다.</Text>
          <View style={styles.logBox}><Text selectable style={styles.logText}>{log || "빌드를 누르면 연결 및 컴파일 로그가 여기에 표시됩니다."}</Text></View>
          {!!resultUrl && <Pressable onPress={download} style={styles.downloadButton}><Text style={styles.downloadText}>EBOOT.PBP 다운로드</Text></Pressable>}
          <View style={styles.sampleRow}>{SAMPLE_ERRORS.map((sample) => <Pressable key={sample.label} onPress={() => inspectSample(sample)} style={styles.sampleChip}><Text style={styles.sampleText}>{sample.label}</Text></Pressable>)}</View>
          <View style={styles.buttonRow}><Pressable onPress={runDemo} style={styles.demoButton}><Text style={styles.demoButtonText}>데모 로그 넣기</Text></Pressable><Pressable onPress={() => setShowAnalysis(true)} style={styles.analyzeButton}><Text style={styles.analyzeButtonText}>오류 설명 보기</Text></Pressable></View>
          <View style={styles.disclaimer}><Text style={styles.disclaimerMark}>i</Text><Text style={styles.disclaimerText}>데모 분석은 실제 컴파일이 아닙니다. PSPDEV 설치/빌드가 완료되기 전까지 빌드 버튼은 실패를 표시하며 성공을 가장하지 않습니다.</Text></View>
        </View>
        {showAnalysis && <View style={[styles.resultCard, diagnostic.severity === "error" && styles.resultError]}><View style={styles.resultHeader}><Text style={styles.resultKicker}>{diagnostic.matched ? "오류 풀이" : "로그 안내"}</Text><Text style={styles.resultSeverity}>{diagnostic.severity === "error" ? "ERROR" : "INFO"}</Text></View><Text style={styles.resultTitle}>{diagnostic.title}</Text><Text style={styles.resultBody}>{diagnostic.explanation}</Text><View style={styles.resultSteps}>{diagnostic.steps.map((step, index) => <View key={step} style={styles.resultStep}><Text style={styles.resultStepNum}>{index + 1}</Text><Text style={styles.resultStepText}>{step}</Text></View>)}</View></View>}
        <View style={styles.futureCard}><View style={styles.futureMark}><Text style={styles.futureMarkText}>!</Text></View><View style={styles.futureCopy}><Text style={styles.futureTitle}>처음 한 번은 러너 설정이 필요해요</Text><Text style={styles.futureBody}>Debian ARM64 호스트에서 Docker와 인터넷이 필요합니다. 컨테이너는 ARM64 Debian 기반이며 PSPDEV 도구체인을 소스에서 빌드합니다.</Text></View></View>
        <View style={{ height: 10 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F6F5F0" }, page: { paddingHorizontal: 19, paddingTop: 14, paddingBottom: 18 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, kicker: { color: "#888798", fontSize: 9, letterSpacing: 1.5, fontWeight: "900" }, title: { color: "#202034", fontSize: 25, fontWeight: "900", marginTop: 3 }, headerMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#FFE9E9", alignItems: "center", justifyContent: "center" }, headerMarkText: { color: "#F05A68", fontSize: 19, fontWeight: "900" }, subtitle: { color: "#77778A", fontSize: 11, marginTop: 5, marginBottom: 15 },
  statusCard: { backgroundColor: "#202034", borderRadius: 19, padding: 16 }, statusTop: { flexDirection: "row", alignItems: "center", gap: 8 }, statusDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: "#58CC7A" }, statusTitle: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" }, statusBody: { color: "#C4C4D0", fontSize: 10, lineHeight: 15, marginTop: 9 }, tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }, tag: { color: "#DEDEEA", backgroundColor: "#34344A", borderRadius: 7, paddingHorizontal: 7, paddingVertical: 5, fontSize: 8, fontWeight: "800" },
  configCard: { backgroundColor: "#FFFFFF", borderRadius: 17, borderWidth: 1, borderColor: "#E8E6DF", padding: 13, marginTop: 14 }, sectionTitle: { color: "#202034", fontSize: 14, fontWeight: "900", marginBottom: 8 }, fieldLabel: { color: "#666577", fontSize: 9, fontWeight: "900", marginTop: 8, marginBottom: 5 }, field: { borderRadius: 10, backgroundColor: "#F5F4F0", paddingHorizontal: 10, paddingVertical: 9, color: "#202034", fontSize: 11 }, smallHelp: { color: "#77778A", fontSize: 8, lineHeight: 12, marginTop: 8 },
  consoleCard: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 14, marginTop: 14, borderWidth: 1, borderColor: "#E8E6DF" }, consoleHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, consoleTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 }, consoleLed: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#F05A68" }, consoleTitle: { color: "#202034", fontSize: 10, letterSpacing: 1, fontWeight: "900", fontFamily: "monospace" }, demoBadge: { color: "#28683B", backgroundColor: "#E5F6E9", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4, fontSize: 8, fontFamily: "monospace", fontWeight: "900" }, consoleHelp: { color: "#77778A", fontSize: 9, lineHeight: 14, marginTop: 8 }, sourceInput: { minHeight: 190, maxHeight: 300, borderRadius: 12, backgroundColor: "#202034", marginTop: 3, padding: 11, color: "#ECECF5", fontFamily: "monospace", fontSize: 10, lineHeight: 15 }, buildButton: { borderRadius: 11, backgroundColor: "#F05A68", alignItems: "center", justifyContent: "center", paddingVertical: 12, marginTop: 10, minHeight: 42 }, disabledButton: { opacity: 0.65 }, buildButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" }, logBox: { minHeight: 65, borderRadius: 10, backgroundColor: "#202034", padding: 10, marginTop: 9 }, logText: { color: "#E6E6F0", fontFamily: "monospace", fontSize: 9, lineHeight: 14 }, downloadButton: { borderRadius: 10, backgroundColor: "#246A3B", alignItems: "center", paddingVertical: 11, marginTop: 9 }, downloadText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" }, sampleRow: { flexDirection: "row", gap: 6, flexWrap: "wrap", marginTop: 10 }, sampleChip: { backgroundColor: "#F3F2ED", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 }, sampleText: { color: "#666577", fontSize: 8, fontWeight: "800" }, buttonRow: { flexDirection: "row", gap: 7, marginTop: 9 }, demoButton: { flex: 1, borderRadius: 10, backgroundColor: "#F2F1EC", alignItems: "center", paddingVertical: 10 }, demoButtonText: { color: "#5E5D6E", fontSize: 9, fontWeight: "900" }, analyzeButton: { flex: 1, borderRadius: 10, backgroundColor: "#F05A68", alignItems: "center", paddingVertical: 10 }, analyzeButtonText: { color: "#FFFFFF", fontSize: 9, fontWeight: "900" }, disclaimer: { flexDirection: "row", alignItems: "flex-start", gap: 7, marginTop: 10, backgroundColor: "#FFF8EA", borderRadius: 10, padding: 9 }, disclaimerMark: { color: "#D99419", fontWeight: "900", fontSize: 11 }, disclaimerText: { color: "#846334", fontSize: 8, lineHeight: 13, flex: 1 },
  resultCard: { backgroundColor: "#F0F5FF", borderRadius: 17, padding: 14, marginTop: 12, borderWidth: 1, borderColor: "#D5E4FF" }, resultError: { backgroundColor: "#FFF2F2", borderColor: "#F7CACA" }, resultHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, resultKicker: { color: "#77778A", fontSize: 8, letterSpacing: 1, fontWeight: "900" }, resultSeverity: { color: "#D94C59", fontFamily: "monospace", fontSize: 8, fontWeight: "900" }, resultTitle: { color: "#202034", fontSize: 13, fontWeight: "900", marginTop: 8 }, resultBody: { color: "#5D5D70", fontSize: 9, lineHeight: 14, marginTop: 5 }, resultSteps: { gap: 8, marginTop: 11 }, resultStep: { flexDirection: "row", gap: 8, alignItems: "flex-start" }, resultStepNum: { color: "#D94C59", fontSize: 9, fontWeight: "900", width: 12 }, resultStepText: { color: "#4D4D60", fontSize: 9, lineHeight: 13, flex: 1 }, futureCard: { flexDirection: "row", gap: 10, backgroundColor: "#EAF4ED", borderRadius: 15, padding: 13, marginTop: 14, alignItems: "flex-start" }, futureMark: { width: 27, height: 27, backgroundColor: "#CEE9D6", borderRadius: 9, alignItems: "center", justifyContent: "center" }, futureMarkText: { color: "#3D8A52", fontSize: 17, fontWeight: "900" }, futureCopy: { flex: 1 }, futureTitle: { color: "#27663A", fontSize: 10, fontWeight: "900" }, futureBody: { color: "#588267", fontSize: 9, lineHeight: 14, marginTop: 4 },
});
