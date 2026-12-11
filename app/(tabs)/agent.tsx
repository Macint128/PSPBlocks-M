import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { trpc } from "@/lib/trpc";
import { loadBlocks, loadCodeDraft, saveBlocks, saveCodeDraft } from "@/lib/psp/project-store";
import { blockLabel, BLOCK_COLORS } from "@/lib/psp/blocks";
import { generateC } from "@/lib/psp/codegen";
import { makeId, type CodeBlock } from "@/lib/psp/types";

const C = { paper: "#F6F5F0", ink: "#202034", muted: "#77778A", line: "#E8E6DF", purple: "#7650D8", green: "#247A45", red: "#B63E4A" };

type PlanBlock = Omit<CodeBlock, "id">;

export default function AgentScreen() {
  const [blocks, setBlocks] = useState<CodeBlock[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [proposal, setProposal] = useState<{ response: string; blocks: PlanBlock[]; code: string; source: CodeBlock[]; sourceCode: string; model: string } | null>(null);
  const [notice, setNotice] = useState("");
  const mutation = trpc.agent.propose.useMutation();

  useEffect(() => { void loadBlocks().then((current) => { setBlocks(current ?? []); setLoaded(true); }).catch(() => { setLoaded(true); setNotice("현재 블록을 불러오지 못했어요."); }); }, []);

  const requestPlan = async () => {
    setNotice("");
    setProposal(null);
    try {
      const current = (await loadBlocks()) ?? [];
      const code = (await loadCodeDraft()) ?? generateC(current);
      setBlocks(current);
      const supported = current.filter((block): block is Extract<CodeBlock, { kind: "start" | "variable" | "pointer" | "print" | "repeat" | "structure" | "fieldAccess" }> => ["start", "variable", "pointer", "print", "repeat", "structure", "fieldAccess"].includes(block.kind));
      const result = await mutation.mutateAsync({ prompt, blocks: supported, code });
      setProposal({ response: result.response, blocks: result.blocks as PlanBlock[], code: result.code, source: current, sourceCode: code, model: result.model });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "제안을 만들지 못했어요. 서버 설정과 연결을 확인해 주세요.");
    }
  };

  const applyProposal = async () => {
    if (!proposal) return;
    const latest = (await loadBlocks()) ?? [];
    const latestCode = (await loadCodeDraft()) ?? generateC(latest);
    if (JSON.stringify(latest) !== JSON.stringify(proposal.source) || latestCode !== proposal.sourceCode) {
      setBlocks(latest);
      setProposal(null);
      setNotice("제안 생성 후 작업 공간 블록이 변경되어 적용하지 않았어요. 최신 블록을 다시 확인하고 새 제안을 요청해 주세요.");
      return;
    }
    const graphBlocks = proposal.source.filter((block) => !["start", "variable", "pointer", "print", "repeat", "structure", "fieldAccess"].includes(block.kind));
    const next = [...proposal.blocks.map((block) => ({ ...block, id: makeId("agent") })), ...graphBlocks] as CodeBlock[];
    await saveBlocks(next);
    await saveCodeDraft(proposal.code);
    setBlocks(next);
    setProposal(null);
    setNotice("제안한 블록을 작업 공간에 적용했어요.");
  };

  const stackText = useMemo(() => blocks.length ? blocks.map((block, index) => `${index + 1}. ${blockLabel(block)}`).join("\n") : "블록이 비어 있어요.", [blocks]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.header}><View><Text style={styles.kicker}>PSPBLOCKS · ASSISTANT</Text><Text style={styles.title}>블록 AI 에이전트</Text></View><View style={styles.mark}><Text style={styles.markText}>✦</Text></View></View>
        <Text style={styles.subtitle}>원하는 기능을 말하면 현재 블록 프로젝트를 참고해 편집안을 제안해요.</Text>

        <View style={styles.infoCard}><Text style={styles.infoTitle}>서버 AI 사용 안내</Text><Text style={styles.infoText}>에이전트는 현재 C 코드와 블록을 함께 읽고 수정안을 만듭니다. 코드 초안과 요청은 서버의 Forge 모델로 전달됩니다. 제안을 적용하면 C 초안도 저장되지만, 일반 화면에는 블록만 보이고 코드 보기로 전환했을 때만 표시됩니다. 서버 Forge 인증이 필요하며 모델 크레딧이 소모될 수 있어요. 인증 키는 앱에 입력하지 마세요.</Text></View>

        <View style={styles.card}><View style={styles.rowHead}><Text style={styles.sectionTitle}>현재 작업 공간</Text><Text style={styles.count}>{loaded ? `${blocks.length}개 블록` : "불러오는 중"}</Text></View><Text style={styles.stack} selectable>{stackText}</Text></View>

        <View style={styles.card}><Text style={styles.sectionTitle}>어떤 편집을 원하나요?</Text><Text style={styles.help}>예: 점수를 0으로 초기화하고, 10번 반복하며 화면에 점수를 출력하는 블록을 구성해 줘.</Text><TextInput value={prompt} onChangeText={(value) => { setPrompt(value); setProposal(null); }} multiline maxLength={1200} placeholder="한국어로 원하는 블록 편집을 설명하세요" placeholderTextColor="#9998A5" style={styles.input} textAlignVertical="top" />
          <Text style={styles.counter}>{prompt.length}/1200자</Text>
          <Pressable disabled={!loaded || !prompt.trim() || mutation.isPending} onPress={() => void requestPlan()} style={[styles.primary, (!loaded || !prompt.trim() || mutation.isPending) && styles.disabled]}>
            {mutation.isPending ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryText}>블록 편집안 만들기</Text>}
          </Pressable>
        </View>

        {!!notice && <View style={[styles.notice, notice.includes("적용했어요") && styles.success]}><Text style={styles.noticeText}>{notice}</Text></View>}
        {mutation.error && !notice && <View style={styles.notice}><Text style={styles.noticeText}>{mutation.error.message}</Text></View>}

        {proposal && <View style={styles.proposal}><View style={styles.rowHead}><View><Text style={styles.sectionTitle}>제안 미리보기</Text><Text style={styles.model}>모델: {proposal.model}</Text></View><Text style={styles.badge}>적용 전</Text></View><Text style={styles.response}>{proposal.response}</Text>
          <View style={styles.previewList}>{proposal.blocks.length ? proposal.blocks.map((block, index) => { const full = { id: `preview-${index}`, ...block } as CodeBlock; return <View key={`${index}-${block.kind}`} style={[styles.block, { backgroundColor: BLOCK_COLORS[block.kind] }]}><Text style={styles.blockText}>{index + 1}. {blockLabel(full)}</Text></View>; }) : <Text style={styles.empty}>제안된 블록이 없어요.</Text>}</View>
          <Text style={styles.warning}>적용하면 위 목록이 현재 블록 스택과 C 초안을 함께 대체합니다. C는 코드 보기에서만 표시돼요. 기존 블록과 제안 내용을 꼭 확인하세요.</Text>
          <Pressable onPress={() => void applyProposal()} style={styles.apply}><Text style={styles.applyText}>이 제안을 작업 공간에 적용</Text></Pressable>
          <Pressable onPress={() => setProposal(null)} style={styles.cancel}><Text style={styles.cancelText}>적용하지 않기</Text></Pressable>
        </View>}
        <Text style={styles.footer}>AI는 편집안을 제시할 뿐 자동 저장하지 않습니다. 적용은 이 버튼을 눌렀을 때만 수행됩니다.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.paper }, page: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 24, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, kicker: { color: "#888798", fontSize: 9, letterSpacing: 1.4, fontWeight: "900" }, title: { color: C.ink, fontSize: 24, fontWeight: "900", marginTop: 3 }, mark: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#EEE8FF", alignItems: "center", justifyContent: "center" }, markText: { color: C.purple, fontSize: 21 }, subtitle: { color: C.muted, fontSize: 11, lineHeight: 17 },
  infoCard: { backgroundColor: "#202034", borderRadius: 14, padding: 13 }, infoTitle: { color: "#FFF", fontSize: 11, fontWeight: "900" }, infoText: { color: "#D1D0DB", fontSize: 9, lineHeight: 15, marginTop: 5 }, card: { backgroundColor: "#FFF", borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 13 }, rowHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, sectionTitle: { color: C.ink, fontSize: 12, fontWeight: "900" }, count: { color: C.muted, fontSize: 9 }, stack: { color: "#545365", fontSize: 10, lineHeight: 17, marginTop: 9 }, help: { color: C.muted, fontSize: 9, lineHeight: 14, marginTop: 6 }, input: { minHeight: 88, maxHeight: 180, borderRadius: 11, backgroundColor: "#F7F6FA", borderWidth: 1, borderColor: "#E7E3EF", marginTop: 9, padding: 11, color: C.ink, fontSize: 11, lineHeight: 17 }, counter: { color: C.muted, fontSize: 8, textAlign: "right", marginTop: 4 }, primary: { minHeight: 42, borderRadius: 11, backgroundColor: C.purple, alignItems: "center", justifyContent: "center", marginTop: 8 }, disabled: { opacity: 0.45 }, primaryText: { color: "#FFF", fontSize: 11, fontWeight: "900" }, notice: { borderRadius: 11, padding: 11, backgroundColor: "#FFF0F0", borderWidth: 1, borderColor: "#F2D0D0" }, success: { backgroundColor: "#EAF5ED", borderColor: "#CFE8D5" }, noticeText: { color: C.red, fontSize: 10, lineHeight: 15 }, proposal: { backgroundColor: "#FFF", borderRadius: 16, borderWidth: 1, borderColor: "#D8CEFA", padding: 13 }, model: { color: C.muted, fontSize: 8, marginTop: 3 }, badge: { color: C.purple, backgroundColor: "#F0ECFF", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7, fontSize: 8, fontWeight: "900" }, response: { color: "#4D4B60", fontSize: 10, lineHeight: 16, marginTop: 11 }, previewList: { gap: 6, marginTop: 10 }, block: { borderRadius: 9, padding: 9 }, blockText: { color: "#FFF", fontSize: 9, lineHeight: 14, fontWeight: "800" }, empty: { color: C.muted, fontSize: 10 }, warning: { color: "#88611C", backgroundColor: "#FFF7E7", borderRadius: 9, padding: 9, fontSize: 9, lineHeight: 14, marginTop: 11 }, apply: { borderRadius: 10, backgroundColor: C.green, paddingVertical: 12, alignItems: "center", marginTop: 10 }, applyText: { color: "#FFF", fontSize: 10, fontWeight: "900" }, cancel: { paddingVertical: 10, alignItems: "center" }, cancelText: { color: C.muted, fontSize: 10, fontWeight: "800" }, footer: { color: C.muted, fontSize: 8, lineHeight: 13, textAlign: "center", paddingHorizontal: 8 },
});
