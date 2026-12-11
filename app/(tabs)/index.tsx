import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BlockCard } from "@/components/psp/BlockCard";
import { BLOCK_CATALOG, CATEGORIES, createBlock, makeStarterBlocks } from "@/lib/psp/blocks";
import { generateC } from "@/lib/psp/codegen";
import { clearCodeDraft, loadBlocks, loadCodeDraft, saveBlocks, saveCodeDraft } from "@/lib/psp/project-store";
import type { BlockCategory, CodeBlock } from "@/lib/psp/types";

const C = {
  ink: "#202034",
  muted: "#77778A",
  paper: "#F6F5F0",
  white: "#FFFFFF",
  line: "#E8E6DF",
  red: "#F05A68",
  blue: "#4C97FF",
  mint: "#59C059",
};

export default function StudioScreen() {
  const [blocks, setBlocks] = useState<CodeBlock[]>(makeStarterBlocks());
  const [category, setCategory] = useState<BlockCategory>("변수");
  const [mode, setMode] = useState<"blocks" | "code">("blocks");
  const [customSource, setCustomSource] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [codeStatus, setCodeStatus] = useState("");
  const generatedC = useMemo(() => generateC(blocks), [blocks]);

  useEffect(() => {
    let alive = true;
    Promise.all([loadBlocks(), loadCodeDraft()]).then(([savedBlocks, savedCode]) => {
      if (!alive) return;
      if (savedBlocks?.length) setBlocks(savedBlocks);
      if (savedCode) setCustomSource(savedCode);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (loaded) void saveBlocks(blocks);
  }, [blocks, loaded]);

  useEffect(() => {
    if (loaded && customSource !== null) void saveCodeDraft(customSource);
  }, [customSource, loaded]);

  const addBlock = (kind: CodeBlock["kind"]) => {
    const block = createBlock(kind);
    setBlocks((current) => [...current, block]);
    setCustomSource(null);
    setCodeStatus("");
    void clearCodeDraft();
  };

  const removeBlock = (id: string) => {
    setBlocks((current) => current.filter((block) => block.id !== id));
    setCustomSource(null);
    setCodeStatus("");
    void clearCodeDraft();
  };

  const source = customSource ?? generatedC;
  const visibleBlocks = BLOCK_CATALOG.filter((item) => item.category === category);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.topLine}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}><Text style={styles.brandP}>P</Text></View>
            <View>
              <Text style={styles.eyebrow}>POCKET DEV LAB</Text>
              <Text style={styles.brandName}>PSP 스튜디오</Text>
            </View>
          </View>
          <View style={styles.savePill}><View style={styles.saveDot} /><Text style={styles.saveText}>기기에 저장</Text></View>
        </View>

        <View style={styles.hero}>
          <View style={styles.heroGlow} />
          <View style={styles.heroTop}><Text style={styles.heroKicker}>HOME BREW · 초보 모드</Text><Text style={styles.heroIcon}>◈</Text></View>
          <Text style={styles.heroTitle}>블록으로 시작,{"\n"}C 코드로 완성.</Text>
          <Text style={styles.heroSub}>색 블록을 조립하면 PSP용 C 코드가 함께 만들어져요.</Text>
          <View style={styles.heroMeta}><View style={styles.fileTag}><Text style={styles.fileTagText}>main.c</Text></View><Text style={styles.heroMetaText}> · 저장된 프로젝트</Text></View>
        </View>

        <View style={styles.sectionHeader}>
          <View><Text style={styles.sectionTitle}>코딩 작업대</Text><Text style={styles.sectionSub}>블록 모양 안에 C의 원리가 있어요</Text></View>
          <View style={styles.modeSwitch}>
            <Pressable onPress={() => setMode("blocks")} style={[styles.modeButton, mode === "blocks" && styles.modeButtonActive]}><Text style={[styles.modeText, mode === "blocks" && styles.modeTextActive]}>블록</Text></Pressable>
            <Pressable onPress={() => setMode("code")} style={[styles.modeButton, mode === "code" && styles.modeButtonActive]}><Text style={[styles.modeText, mode === "code" && styles.modeTextActive]}>C 코드</Text></Pressable>
          </View>
        </View>

        {mode === "blocks" ? (
          <View style={styles.workCard}>
            <View style={styles.workCardTop}>
              <View><Text style={styles.workTitle}>내 PSP 프로그램</Text><Text style={styles.workHint}>블록을 탭해 작업대에 추가해요</Text></View>
              <View style={styles.cBadge}><Text style={styles.cBadgeText}>C</Text></View>
            </View>
            <View style={styles.categoryRow}>
              {CATEGORIES.map((item) => <Pressable key={item} onPress={() => setCategory(item)} style={[styles.categoryChip, category === item && styles.categoryChipActive]}><Text style={[styles.categoryText, category === item && styles.categoryTextActive]}>{item}</Text></Pressable>)}
            </View>
            <View style={styles.catalogArea}>
              {visibleBlocks.map((item) => (
                <Pressable key={item.kind} onPress={() => addBlock(item.kind)} style={styles.catalogItem}>
                  <View style={[styles.catalogSwatch, { backgroundColor: item.color }]} />
                  <View style={styles.catalogCopy}><Text style={styles.catalogTitle}>{item.title}</Text><Text style={styles.catalogDescription}>{item.description}</Text></View>
                  <Text style={styles.catalogPlus}>＋</Text>
                </Pressable>
              ))}
              {category === "반복" && <Text style={styles.categoryFootnote}>구조체 만들기는 여러 값을 묶어 쓰는 C 도구예요.</Text>}
            </View>
            <View style={styles.divider} />
            <View style={styles.stackHeader}><Text style={styles.stackTitle}>내 블록 스택</Text><Text style={styles.stackCount}>{blocks.length} blocks</Text></View>
            <View style={styles.stack}>
              {blocks.map((block) => {
                return (
                  <View key={block.id}>
                    <View style={styles.blockRow}>
                      <View style={styles.blockGrow}><BlockCard block={block} compact /></View>
                      <Pressable accessibilityLabel="블록 삭제" onPress={() => removeBlock(block.id)} style={styles.removeBlock}><Text style={styles.removeBlockText}>×</Text></Pressable>
                    </View>
                    {block.kind === "variable" && blocks.some((candidate) => candidate.kind === "pointer" && candidate.target === block.name) && <View style={styles.variableLink}><View style={styles.variableWire} /><Text style={styles.variableLinkText}>포인터가 {block.name} 주소를 가리켜요</Text></View>}
                  </View>
                );
              })}
              {blocks.length === 0 && <Text style={styles.emptyStack}>왼쪽 블록을 탭해 첫 명령을 추가해 보세요.</Text>}
            </View>
            <View style={styles.tutorNote}><Text style={styles.tutorIcon}>✦</Text><Text style={styles.tutorText}>빨간 선은 포인터가 변수를 가리키는 연결이에요.</Text></View>
          </View>
        ) : (
          <View style={styles.codeCard}>
            <View style={styles.codeHeader}><View><Text style={styles.workTitle}>생성된 C 코드</Text><Text style={styles.workHint}>블록에서 만든 C · 직접 편집 가능</Text></View><View style={styles.cBadge}><Text style={styles.cBadgeText}>C</Text></View></View>
            <Text style={styles.codeNotice}>코드를 직접 수정한 뒤 블록을 바꾸면 블록 기준으로 다시 생성돼요.</Text>
            <View style={styles.codeEditorWrap}>
              <TextInput
                value={source}
                onChangeText={setCustomSource}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                selectionColor={C.red}
                style={styles.codeEditor}
                textAlignVertical="top"
                accessibilityLabel="C 코드 편집기"
              />
            </View>
            <Pressable onPress={() => { setCustomSource(null); void clearCodeDraft(); setCodeStatus("블록 스택에서 C 코드를 다시 생성했어요."); }} style={styles.regenerateButton}><Text style={styles.regenerateText}>블록에서 다시 생성</Text></Pressable>
            {codeStatus ? <Text style={styles.workHint}>{codeStatus}</Text> : null}
          </View>
        )}

        <View style={styles.tipCard}>
          <View style={styles.tipIcon}><Text style={styles.tipIconText}>?</Text></View>
          <View style={styles.tipCopy}><Text style={styles.tipTitle}>오늘의 C 한입</Text><Text style={styles.tipBody}>포인터는 값이 아니라 변수의 “주소”를 담아요. 빨간 연결선이 가리키는 관계를 살펴보세요.</Text></View>
        </View>
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.paper },
  page: { paddingHorizontal: 19, paddingTop: 8, paddingBottom: 20 },
  topLine: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 17 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandMark: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" },
  brandP: { color: C.red, fontSize: 23, fontWeight: "900", lineHeight: 26 },
  eyebrow: { color: C.muted, fontSize: 9, letterSpacing: 1.5, fontWeight: "800" },
  brandName: { color: C.ink, fontSize: 16, fontWeight: "900", marginTop: 1 },
  savePill: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#E9F5E8" },
  saveDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: C.mint },
  saveText: { color: "#317B32", fontSize: 10, fontWeight: "800" },
  hero: { backgroundColor: C.ink, borderRadius: 24, padding: 20, overflow: "hidden", marginBottom: 23, minHeight: 190 },
  heroGlow: { position: "absolute", width: 190, height: 190, right: -75, top: 24, borderRadius: 100, backgroundColor: "#34344D" },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  heroKicker: { color: "#A5A5B8", fontSize: 9, letterSpacing: 1.1, fontWeight: "800" },
  heroIcon: { color: "#F7C843", fontSize: 25, fontWeight: "800" },
  heroTitle: { color: "#FFFDF5", fontSize: 27, lineHeight: 31, letterSpacing: -0.8, fontWeight: "900", marginTop: 12 },
  heroSub: { color: "#C4C4D0", fontSize: 12, lineHeight: 18, marginTop: 8, maxWidth: 280 },
  heroMeta: { flexDirection: "row", alignItems: "center", marginTop: 12 },
  fileTag: { backgroundColor: "#333348", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  fileTagText: { color: "#FFFFFF", fontSize: 10, fontFamily: "monospace", fontWeight: "700" },
  heroMetaText: { color: "#A5A5B8", fontSize: 10 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 11 },
  sectionTitle: { color: C.ink, fontSize: 18, fontWeight: "900", letterSpacing: -0.3 },
  sectionSub: { color: C.muted, fontSize: 11, marginTop: 2 },
  modeSwitch: { backgroundColor: "#E9E8E2", borderRadius: 11, padding: 3, flexDirection: "row" },
  modeButton: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  modeButtonActive: { backgroundColor: C.white },
  modeText: { color: C.muted, fontSize: 10, fontWeight: "800" },
  modeTextActive: { color: C.ink },
  workCard: { backgroundColor: C.white, borderRadius: 22, padding: 16, borderWidth: 1, borderColor: C.line },
  workCardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  workTitle: { color: C.ink, fontSize: 15, fontWeight: "900" },
  workHint: { color: C.muted, fontSize: 10, marginTop: 3 },
  cBadge: { width: 32, height: 32, borderRadius: 10, backgroundColor: "#F1EDFF", alignItems: "center", justifyContent: "center" },
  cBadgeText: { color: "#7650D8", fontSize: 15, fontWeight: "900", fontFamily: "monospace" },
  categoryRow: { flexDirection: "row", gap: 7, marginTop: 15, marginBottom: 8 },
  categoryChip: { backgroundColor: "#F2F1EC", borderRadius: 15, paddingHorizontal: 11, paddingVertical: 7 },
  categoryChipActive: { backgroundColor: C.ink },
  categoryText: { color: C.muted, fontSize: 10, fontWeight: "800" },
  categoryTextActive: { color: C.white },
  catalogArea: { backgroundColor: "#FAF9F6", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  catalogItem: { minHeight: 53, borderBottomWidth: 1, borderBottomColor: "#EFEEE8", flexDirection: "row", alignItems: "center", gap: 10 },
  catalogSwatch: { width: 12, height: 28, borderRadius: 6 },
  catalogCopy: { flex: 1 },
  catalogTitle: { color: C.ink, fontSize: 12, fontWeight: "800" },
  catalogDescription: { color: C.muted, fontSize: 9, marginTop: 2 },
  catalogPlus: { color: C.ink, fontSize: 18, fontWeight: "700", paddingHorizontal: 4 },
  categoryFootnote: { color: C.muted, fontSize: 9, lineHeight: 14, paddingVertical: 8 },
  divider: { height: 1, backgroundColor: C.line, marginVertical: 14 },
  stackHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  stackTitle: { color: C.ink, fontSize: 12, fontWeight: "900" },
  stackCount: { color: C.muted, fontSize: 9, fontFamily: "monospace" },
  stack: { gap: 8 },
  blockRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  blockGrow: { flex: 1 },
  removeBlock: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#F4F3EF", alignItems: "center", justifyContent: "center" },
  removeBlockText: { color: C.muted, fontSize: 19, lineHeight: 21 },
  variableLink: { minHeight: 23, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 20 },
  variableWire: { width: 2, height: 20, backgroundColor: C.red, borderRadius: 2 },
  variableLinkText: { color: C.red, fontSize: 9, fontWeight: "800" },
  emptyStack: { color: C.muted, fontSize: 11, paddingVertical: 18, textAlign: "center" },
  tutorNote: { marginTop: 13, backgroundColor: "#FFF4F3", borderRadius: 11, padding: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  tutorIcon: { color: C.red, fontSize: 15, fontWeight: "900" },
  tutorText: { color: "#9C4D57", fontSize: 10, fontWeight: "700", flex: 1 },
  codeCard: { backgroundColor: C.white, borderRadius: 22, padding: 16, borderWidth: 1, borderColor: C.line },
  codeHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  codeNotice: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 13, marginBottom: 10 },
  codeEditorWrap: { backgroundColor: "#202034", borderRadius: 15, minHeight: 360, padding: 13 },
  codeEditor: { color: "#E9EAF6", fontSize: 11, lineHeight: 18, fontFamily: "monospace", minHeight: 330 },
  regenerateButton: { marginTop: 12, minHeight: 40, borderRadius: 12, backgroundColor: "#F1EDFF", alignItems: "center", justifyContent: "center" },
  regenerateText: { color: "#7650D8", fontSize: 11, fontWeight: "900" },
  tipCard: { marginTop: 14, backgroundColor: "#EEF4FF", borderRadius: 17, padding: 14, flexDirection: "row", gap: 10, alignItems: "flex-start" },
  tipIcon: { width: 24, height: 24, borderRadius: 8, backgroundColor: C.blue, alignItems: "center", justifyContent: "center" },
  tipIconText: { color: C.white, fontWeight: "900", fontSize: 14 },
  tipCopy: { flex: 1 },
  tipTitle: { color: C.ink, fontSize: 11, fontWeight: "900" },
  tipBody: { color: "#586578", fontSize: 10, lineHeight: 15, marginTop: 4 },
  bottomSpacer: { height: 6 },
});
