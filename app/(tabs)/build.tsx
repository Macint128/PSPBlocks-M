import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { analyzeBuildLog } from "@/lib/psp/diagnostics";

const DEMO_LOG = "psp-gcc: command not found";
const SAMPLE_ERRORS = [
  { label: "컴파일러 없음", log: "psp-gcc: command not found" },
  { label: "헤더 없음", log: "fatal error: pspdebug.h: No such file or directory" },
  { label: "링커 오류", log: "undefined reference to `pspDebugScreenInit'" },
];

export default function BuildScreen() {
  const [log, setLog] = useState("");
  const [showAnalysis, setShowAnalysis] = useState(false);
  const diagnostic = useMemo(() => analyzeBuildLog(log), [log]);

  const runDemo = () => {
    setLog(`[DEMO] PSPDEV toolchain is not connected\n${DEMO_LOG}`);
    setShowAnalysis(true);
  };

  const inspectSample = (sample: (typeof SAMPLE_ERRORS)[number]) => {
    setLog(sample.log);
    setShowAnalysis(true);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.header}><View><Text style={styles.kicker}>BUILD & DEBUG</Text><Text style={styles.title}>빌드 문제 해결</Text></View><View style={styles.headerMark}><Text style={styles.headerMarkText}>⌘</Text></View></View>
        <Text style={styles.subtitle}>오류 로그를 붙여 넣고 원인과 다음 행동을 찾아요.</Text>

        <View style={styles.statusCard}>
          <View style={styles.statusTop}><View style={styles.statusDot} /><Text style={styles.statusTitle}>AMD64 Linux · 데모 모드</Text></View>
          <Text style={styles.statusBody}>실제 원격 PSPDEV 서버는 아직 연결되지 않았어요. 아래 콘솔은 설명용이며, 이 앱이 실제 컴파일이나 AI 에이전트를 실행하지 않습니다.</Text>
          <View style={styles.tagRow}><Text style={styles.tag}>Ubuntu AMD64 예정</Text><Text style={styles.tag}>PSPDEV 예정</Text><Text style={styles.tag}>에이전트 연결 미포함</Text></View>
        </View>

        <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>터미널 작업 흐름</Text><Text style={styles.sectionSub}>원격 러너를 연결할 때 사용할 PSPDEV 단계</Text></View></View>
        <View style={styles.stepsCard}>
          <View style={styles.stepRow}><View style={styles.stepNumber}><Text style={styles.stepNumberText}>1</Text></View><View style={styles.stepCopy}><Text style={styles.stepTitle}>컴파일러 확인</Text><Text style={styles.command}>command -v psp-gcc</Text></View></View>
          <View style={styles.stepRow}><View style={styles.stepNumber}><Text style={styles.stepNumberText}>2</Text></View><View style={styles.stepCopy}><Text style={styles.stepTitle}>PSP C 코드 빌드</Text><Text style={styles.command}>psp-gcc -O2 -G0 -Wall main.c -o EBOOT.ELF</Text></View></View>
          <View style={styles.stepRow}><View style={styles.stepNumber}><Text style={styles.stepNumberText}>3</Text></View><View style={styles.stepCopy}><Text style={styles.stepTitle}>패키징 후 기기에서 실행</Text><Text style={styles.command}>PARAM.SFO + EBOOT.PBP</Text></View></View>
        </View>

        <View style={styles.consoleCard}>
          <View style={styles.consoleHeader}><View style={styles.consoleTitleRow}><View style={styles.consoleLed} /><Text style={styles.consoleTitle}>BUILD CONSOLE</Text></View><Text style={styles.demoBadge}>DEMO ONLY</Text></View>
          <Text style={styles.consoleHelp}>예시 오류를 눌러 보거나, 실제 빌드 로그를 붙여 넣으세요.</Text>
          <View style={styles.sampleRow}>{SAMPLE_ERRORS.map((sample) => <Pressable key={sample.label} onPress={() => inspectSample(sample)} style={styles.sampleChip}><Text style={styles.sampleText}>{sample.label}</Text></Pressable>)}</View>
          <TextInput value={log} onChangeText={(value) => { setLog(value); setShowAnalysis(false); }} multiline autoCapitalize="none" autoCorrect={false} placeholder={'예: psp-gcc: command not found'} placeholderTextColor="#77778A" style={styles.logInput} textAlignVertical="top" />
          <View style={styles.buttonRow}><Pressable onPress={runDemo} style={styles.demoButton}><Text style={styles.demoButtonText}>데모 로그 넣기</Text></Pressable><Pressable onPress={() => setShowAnalysis(true)} style={styles.analyzeButton}><Text style={styles.analyzeButtonText}>오류 설명 보기</Text></Pressable></View>
          <View style={styles.disclaimer}><Text style={styles.disclaimerMark}>i</Text><Text style={styles.disclaimerText}>이 화면은 로그를 해석할 뿐, 현재 iPhone이나 이 앱에서 `psp-gcc`를 실행하지 않아요.</Text></View>
        </View>

        {showAnalysis && (
          <View style={[styles.resultCard, diagnostic.severity === "error" && styles.resultError]}>
            <View style={styles.resultHeader}><Text style={styles.resultKicker}>{diagnostic.matched ? "오류 풀이" : "로그 안내"}</Text><Text style={styles.resultSeverity}>{diagnostic.severity === "error" ? "ERROR" : "INFO"}</Text></View>
            <Text style={styles.resultTitle}>{diagnostic.title}</Text>
            <Text style={styles.resultBody}>{diagnostic.explanation}</Text>
            <View style={styles.resultSteps}>{diagnostic.steps.map((step, index) => <View key={step} style={styles.resultStep}><Text style={styles.resultStepNum}>{index + 1}</Text><Text style={styles.resultStepText}>{step}</Text></View>)}</View>
          </View>
        )}

        <View style={styles.futureCard}><View style={styles.futureMark}><Text style={styles.futureMarkText}>⌁</Text></View><View style={styles.futureCopy}><Text style={styles.futureTitle}>다음 단계: 원격 빌드 러너</Text><Text style={styles.futureBody}>별도 AMD64 Linux 실행 환경에 PSPDEV를 설치하고 인증/자원 정책을 정한 뒤 연결해야 실제 ELF·PBP를 만들 수 있어요.</Text></View></View>
        <View style={{ height: 10 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F6F5F0" },
  page: { paddingHorizontal: 19, paddingTop: 14, paddingBottom: 18 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  kicker: { color: "#888798", fontSize: 9, letterSpacing: 1.5, fontWeight: "900" },
  title: { color: "#202034", fontSize: 25, fontWeight: "900", marginTop: 3 },
  headerMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#FFE9E9", alignItems: "center", justifyContent: "center" },
  headerMarkText: { color: "#F05A68", fontSize: 19, fontWeight: "900" },
  subtitle: { color: "#77778A", fontSize: 11, marginTop: 5, marginBottom: 15 },
  statusCard: { backgroundColor: "#202034", borderRadius: 19, padding: 16 },
  statusTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: "#F2B544" },
  statusTitle: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  statusBody: { color: "#C4C4D0", fontSize: 10, lineHeight: 15, marginTop: 9 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  tag: { color: "#DEDEEA", backgroundColor: "#34344A", borderRadius: 7, paddingHorizontal: 7, paddingVertical: 5, fontSize: 8, fontWeight: "800" },
  sectionHead: { marginTop: 18, marginBottom: 8 },
  sectionTitle: { color: "#202034", fontSize: 14, fontWeight: "900" },
  sectionSub: { color: "#77778A", fontSize: 9, marginTop: 3 },
  stepsCard: { backgroundColor: "#FFFFFF", borderRadius: 17, borderWidth: 1, borderColor: "#E8E6DF", paddingHorizontal: 12 },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#F0EFEA" },
  stepNumber: { width: 25, height: 25, borderRadius: 9, backgroundColor: "#F1EDFF", alignItems: "center", justifyContent: "center" },
  stepNumberText: { color: "#7650D8", fontSize: 10, fontWeight: "900" },
  stepCopy: { flex: 1 },
  stepTitle: { color: "#202034", fontSize: 10, fontWeight: "900" },
  command: { color: "#77778A", fontSize: 8, fontFamily: "monospace", marginTop: 4 },
  consoleCard: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 14, marginTop: 16, borderWidth: 1, borderColor: "#E8E6DF" },
  consoleHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  consoleTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  consoleLed: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#F05A68" },
  consoleTitle: { color: "#202034", fontSize: 10, letterSpacing: 1, fontWeight: "900", fontFamily: "monospace" },
  demoBadge: { color: "#A25D16", backgroundColor: "#FFF2D8", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4, fontSize: 8, fontFamily: "monospace", fontWeight: "900" },
  consoleHelp: { color: "#77778A", fontSize: 9, lineHeight: 14, marginTop: 9 },
  sampleRow: { flexDirection: "row", gap: 6, flexWrap: "wrap", marginTop: 10 },
  sampleChip: { backgroundColor: "#F3F2ED", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 },
  sampleText: { color: "#666577", fontSize: 8, fontWeight: "800" },
  logInput: { minHeight: 92, maxHeight: 160, borderRadius: 12, backgroundColor: "#202034", marginTop: 10, padding: 11, color: "#ECECF5", fontFamily: "monospace", fontSize: 10, lineHeight: 16 },
  buttonRow: { flexDirection: "row", gap: 7, marginTop: 9 },
  demoButton: { flex: 1, borderRadius: 10, backgroundColor: "#F2F1EC", alignItems: "center", paddingVertical: 10 },
  demoButtonText: { color: "#5E5D6E", fontSize: 9, fontWeight: "900" },
  analyzeButton: { flex: 1, borderRadius: 10, backgroundColor: "#F05A68", alignItems: "center", paddingVertical: 10 },
  analyzeButtonText: { color: "#FFFFFF", fontSize: 9, fontWeight: "900" },
  disclaimer: { flexDirection: "row", alignItems: "flex-start", gap: 7, marginTop: 10, backgroundColor: "#FFF8EA", borderRadius: 10, padding: 9 },
  disclaimerMark: { color: "#D99419", fontWeight: "900", fontSize: 11 },
  disclaimerText: { color: "#846334", fontSize: 8, lineHeight: 13, flex: 1 },
  resultCard: { backgroundColor: "#F0F5FF", borderRadius: 17, padding: 14, marginTop: 12, borderWidth: 1, borderColor: "#D5E4FF" },
  resultError: { backgroundColor: "#FFF2F2", borderColor: "#F7CACA" },
  resultHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resultKicker: { color: "#77778A", fontSize: 8, letterSpacing: 1, fontWeight: "900" },
  resultSeverity: { color: "#D94C59", fontFamily: "monospace", fontSize: 8, fontWeight: "900" },
  resultTitle: { color: "#202034", fontSize: 13, fontWeight: "900", marginTop: 8 },
  resultBody: { color: "#5D5D70", fontSize: 9, lineHeight: 14, marginTop: 5 },
  resultSteps: { gap: 8, marginTop: 11 },
  resultStep: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  resultStepNum: { color: "#D94C59", fontSize: 9, fontWeight: "900", width: 12 },
  resultStepText: { color: "#4D4D60", fontSize: 9, lineHeight: 13, flex: 1 },
  futureCard: { flexDirection: "row", gap: 10, backgroundColor: "#EAF4ED", borderRadius: 15, padding: 13, marginTop: 14, alignItems: "flex-start" },
  futureMark: { width: 27, height: 27, backgroundColor: "#CEE9D6", borderRadius: 9, alignItems: "center", justifyContent: "center" },
  futureMarkText: { color: "#3D8A52", fontSize: 17, fontWeight: "900" },
  futureCopy: { flex: 1 },
  futureTitle: { color: "#27663A", fontSize: 10, fontWeight: "900" },
  futureBody: { color: "#588267", fontSize: 9, lineHeight: 14, marginTop: 4 },
});
