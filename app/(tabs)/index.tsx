import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { BLOCK_CATALOG, BLOCK_COLORS, CATEGORIES, createBlock, makeStarterBlocks } from "@/lib/psp/blocks";
import { generateC } from "@/lib/psp/codegen";
import { clearCodeDraft, loadBag, loadBlocks, loadCodeDraft, saveBlocks, saveCodeDraft } from "@/lib/psp/project-store";
import type { BagItem, BlockCategory, CodeBlock } from "@/lib/psp/types";

const C = { ink: "#292D3A", paper: "#F4F5F7", line: "#D9DCE3", muted: "#737987", blue: "#4C97FF", green: "#59C059", red: "#F05A68", white: "#FFFFFF" };
const categoryColors: Record<BlockCategory, string> = { 시작: "#FFD500", 변수: "#F05A68", 외형: "#9966FF", 반복: "#FFAB19" };
const CATEGORY_ICONS: Record<BlockCategory, keyof typeof Ionicons.glyphMap> = { 시작: "flag", 변수: "ellipse", 외형: "eye", 반복: "repeat" };
type DragProps = { draggable?: boolean; onDragStart?: (event: any) => void; onDragOver?: (event: any) => void; onDrop?: (event: any) => void };
const dragProps = (props: DragProps) => Platform.OS === "web" ? props as any : {};

function blockText(block: CodeBlock): string {
  switch (block.kind) {
    case "start": return "초록 깃발을 클릭했을 때";
    case "variable": return <>{"변수 "}<Text style={inlineStyles.input}>{block.name}</Text>{" 을(를) "}<Text style={inlineStyles.input}>{String(block.value)}</Text>{"(으)로 정하기"}</> as unknown as string;
    case "pointer": return `포인터 ${block.name} → ${block.target}`;
    case "print": return `화면에 “${block.text}” 말하기`;
    case "repeat": return <>{" "}<Text style={inlineStyles.input}>{String(block.count)}</Text>{" 번 반복하기"}</> as unknown as string;
    case "structure": return `${block.name} 구조체 만들기 · ${block.fields.join(", ")}`;
  }
}

function previewLines(blocks: CodeBlock[]): string[] {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.kind === "print") lines.push(block.text);
    if (block.kind === "variable") lines.push(`${block.name} = ${block.value}`);
    if (block.kind === "pointer") lines.push(`${block.name} → ${block.target}`);
    if (block.kind === "repeat") for (let i = 0; i < Math.max(1, Math.min(5, block.count)); i++) lines.push(`반복 ${i + 1}`);
    if (block.kind === "structure") lines.push(`${block.name} { ${block.fields.join(", ")} }`);
  }
  return lines.slice(0, 5);
}

export default function StudioScreen() {
  const { width } = useWindowDimensions();
  const router = useRouter();
  const wide = width >= 1080;
  const [blocks, setBlocks] = useState<CodeBlock[]>(makeStarterBlocks());
  const [category, setCategory] = useState<BlockCategory>("시작");
  const [mode, setMode] = useState<"blocks" | "code">("blocks");
  const [customSource, setCustomSource] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [projectName, setProjectName] = useState("나의 PSP 게임");
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [sprites, setSprites] = useState<BagItem[]>([]);
  const [selectedSprite, setSelectedSprite] = useState<string | null>(null);
  const [panel, setPanel] = useState<"속성" | "코스튬" | "사운드" | "변수">("속성");
  const generatedC = useMemo(() => generateC(blocks), [blocks]);
  const lines = useMemo(() => previewLines(blocks), [blocks]);
  const visibleBlocks = BLOCK_CATALOG.filter((item) => item.category === category);

  useFocusEffect(useCallback(() => {
    let alive = true;
    Promise.all([loadBlocks(), loadCodeDraft()]).then(([savedBlocks, savedCode]) => {
      if (!alive) return;
      if (savedBlocks) setBlocks(savedBlocks);
      setCustomSource(savedCode);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, []));
  useEffect(() => {
    void loadBag().then((bag) => { setSprites(bag); setSelectedSprite(bag[0]?.id ?? null); });
  }, []);
  useEffect(() => { if (loaded) void saveBlocks(blocks); }, [blocks, loaded]);
  useEffect(() => { if (loaded && customSource !== null) void saveCodeDraft(customSource); }, [customSource, loaded]);

  const addBlock = (kind: CodeBlock["kind"], at = blocks.length) => {
    const block = createBlock(kind);
    setBlocks((current) => { const next = [...current]; next.splice(Math.max(0, Math.min(at, next.length)), 0, block); return next; });
    setCustomSource(null); void clearCodeDraft();
  };
  const moveBlock = (from: number, to: number) => {
    if (from === to || from < 0 || from >= blocks.length) return;
    setBlocks((current) => { const next = [...current]; const [item] = next.splice(from, 1); next.splice(Math.max(0, Math.min(to, next.length)), 0, item); return next; });
    setCustomSource(null); void clearCodeDraft();
  };
  const removeBlock = (id: string) => { setBlocks((current) => current.filter((item) => item.id !== id)); setCustomSource(null); void clearCodeDraft(); };
  const updateBlock = (id: string, patch: Partial<CodeBlock>) => {
    setBlocks((current) => current.map((item) => item.id === id ? { ...item, ...patch } as CodeBlock : item));
    setCustomSource(null);
    void clearCodeDraft();
  };
  const onPaletteDrag = (event: any, kind: CodeBlock["kind"]) => { event?.dataTransfer?.setData("application/x-psp-block", kind); event?.dataTransfer?.setData("text/plain", kind); };
  const onWorkspaceDrop = (event: any, index: number) => {
    event?.preventDefault?.();
    const kind = event?.dataTransfer?.getData("application/x-psp-block") || event?.dataTransfer?.getData("text/plain");
    const from = Number(event?.dataTransfer?.getData("application/x-psp-index"));
    if (kind && BLOCK_CATALOG.some((item) => item.kind === kind)) addBlock(kind as CodeBlock["kind"], index);
    else if (Number.isInteger(from)) moveBlock(from, index);
  };
  const startDrag = (event: any, index: number) => event?.dataTransfer?.setData("application/x-psp-index", String(index));
  const exportSource = async () => {
    const source = customSource ?? generatedC;
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const url = URL.createObjectURL(new Blob([source], { type: "text/x-c;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "main.c";
      link.click();
      URL.revokeObjectURL(url);
      return;
    }
    await Share.share({ title: "main.c", message: source });
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <View style={styles.app}>
        <View style={styles.toolbar}>
          <View style={styles.brand}><View style={styles.brandMark}><Text style={styles.brandP}>P</Text></View><Text style={styles.brandName}>PSP Game Maker</Text><View style={styles.toolbarDivider} />
            <TextInput value={projectName} onChangeText={setProjectName} style={styles.projectName} accessibilityLabel="프로젝트 이름" />
          </View>
          <View style={styles.actions}>
            <Pressable accessibilityLabel={mode === "code" ? "블록 보기" : "코드 보기"} onPress={() => setMode(mode === "code" ? "blocks" : "code")} style={styles.toolButton}><Ionicons name="document-outline" size={16} color={C.ink} /><Text style={styles.toolLabel}>{mode === "code" ? "블록 보기" : "코드 보기"}</Text></Pressable>
            <Pressable accessibilityLabel="저장" onPress={() => { void saveBlocks(blocks); if (customSource !== null) void saveCodeDraft(customSource); }} style={[styles.toolButton, styles.saveButton]}><Ionicons name="save-outline" size={16} color="#fff" /><Text style={styles.saveLabel}>저장</Text></Pressable>
            <Pressable accessibilityLabel="실행" onPress={() => setPlaying(true)} style={[styles.toolButton, styles.runButton]}><Ionicons name="play" size={15} color="#fff" /><Text style={styles.saveLabel}>실행</Text></Pressable>
            <Pressable accessibilityLabel="정지" onPress={() => setPlaying(false)} style={[styles.toolButton, styles.stopButton]}><Ionicons name="stop" size={14} color="#fff" /><Text style={styles.saveLabel}>정지</Text></Pressable>
            <Pressable onPress={() => router.push("/(tabs)/build")} style={[styles.toolButton, styles.buildButton]}><Ionicons name="hardware-chip-outline" size={15} color="#fff" /><Text style={styles.saveLabel}>PSP 빌드</Text></Pressable>
            <Pressable onPress={() => void exportSource()} style={styles.exportButton}><Ionicons name="download-outline" size={16} color={C.ink} /><Text style={styles.toolLabel}>내보내기</Text></Pressable>
          </View>
        </View>
        <View style={styles.studioTabs}>
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: true }} onPress={() => setMode("blocks")} style={[styles.studioTab, styles.studioTabActive]}><Ionicons name="code-slash" size={15} color="#4C97FF" /><Text style={styles.studioTabText}>블록</Text></Pressable>
          <Pressable accessibilityRole="tab" onPress={() => router.push({ pathname: "/(tabs)/assets", params: { panel: "costumes" } })} style={styles.studioTab}><Ionicons name="color-palette-outline" size={15} color={C.muted} /><Text style={styles.studioTabText}>모양</Text></Pressable>
          <Pressable accessibilityRole="tab" onPress={() => router.push({ pathname: "/(tabs)/assets", params: { panel: "sounds" } })} style={styles.studioTab}><Ionicons name="musical-notes-outline" size={15} color={C.muted} /><Text style={styles.studioTabText}>소리</Text></Pressable>
        </View>
        <View style={[styles.workspaceLayout, wide && styles.workspaceWide]}>
          <View style={[styles.palettePane, wide && styles.paneWide]}>
            <Text style={styles.paneTitle}>블록</Text>
            <View style={styles.editorBody}>
              <ScrollView style={styles.categoryList} showsVerticalScrollIndicator={false}>
                {CATEGORIES.map((item) => <Pressable key={item} onPress={() => setCategory(item)} style={[styles.categoryItem, category === item && { backgroundColor: categoryColors[item] }]}><Ionicons name={CATEGORY_ICONS[item]} size={16} color={category === item ? C.ink : categoryColors[item]} /><Text style={[styles.categoryLabel, category === item && styles.categoryLabelActive]}>{item}</Text></Pressable>)}
              </ScrollView>
              <ScrollView style={styles.paletteList} contentContainerStyle={{ paddingBottom: 14 }}>
                {visibleBlocks.map((item) => <Pressable key={item.kind} onPress={() => addBlock(item.kind)} {...dragProps({ draggable: true, onDragStart: (event: any) => onPaletteDrag(event, item.kind) })} style={[styles.paletteBlock, { backgroundColor: item.color }]}><View style={styles.puzzleTab} /><Text style={styles.paletteBlockText}>{item.title}</Text><Text style={styles.paletteHelp}>{item.description}</Text></Pressable>)}
                <Text style={styles.dragHelp}>{Platform.OS === "web" ? "블록을 작업 공간으로 끌어 놓으세요." : "블록을 눌러 추가하고, 화살표로 순서를 바꾸세요."}</Text>
              </ScrollView>
            </View>
          </View>

          <View style={[styles.canvasPane, wide && styles.canvasWide]}>
            <View style={styles.canvasHeader}><View><Text style={styles.paneTitle}>작업 공간</Text><Text style={styles.canvasSub}>블록을 끌어 연결하고 프로그램을 구성하세요</Text></View><View style={styles.zoomControls}><Pressable accessibilityLabel="축소" onPress={() => setZoom((value) => Math.max(0.7, Math.round((value - 0.1) * 10) / 10))} style={styles.zoomButton}><Text style={styles.zoomText}>−</Text></Pressable><Text style={styles.zoomValue}>{Math.round(zoom * 100)}%</Text><Pressable accessibilityLabel="확대" onPress={() => setZoom((value) => Math.min(1.5, Math.round((value + 0.1) * 10) / 10))} style={styles.zoomButton}><Text style={styles.zoomText}>＋</Text></Pressable></View></View>
            {mode === "blocks" ? <ScrollView style={styles.workspace} contentContainerStyle={styles.workspaceContent}>
              <View style={styles.gridDots} pointerEvents="none" />
              {blocks.map((block, index) => <View key={block.id} {...dragProps({ onDragOver: (event: any) => event?.preventDefault?.(), onDrop: (event: any) => onWorkspaceDrop(event, index) })}>
                {index > 0 && <View style={styles.connector}><View style={[styles.connectorLine, { backgroundColor: BLOCK_COLORS[block.kind] }]} /></View>}
                <View style={[styles.blockRow, { transform: [{ scale: zoom }] }]} {...dragProps({ draggable: true, onDragStart: (event: any) => startDrag(event, index), onDragOver: (event: any) => event?.preventDefault?.(), onDrop: (event: any) => onWorkspaceDrop(event, index) })}>
                  <View style={[styles.workspaceBlock, { backgroundColor: BLOCK_COLORS[block.kind] }]}><View style={styles.puzzleTop} /><Text style={styles.workspaceBlockText}>{blockText(block) as any}</Text>
                    {block.kind === "variable" && <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} /><TextInput value={String(block.value)} keyboardType="numeric" onChangeText={(value) => updateBlock(block.id, { value: Number(value) || 0 } as Partial<CodeBlock>)} style={styles.smallInput} /></View>}
                    {block.kind === "print" && <TextInput value={block.text} onChangeText={(text) => updateBlock(block.id, { text } as Partial<CodeBlock>)} style={styles.inlineTextInput} />}
                    {block.kind === "repeat" && <TextInput value={String(block.count)} keyboardType="numeric" onChangeText={(value) => updateBlock(block.id, { count: Number(value) || 1 } as Partial<CodeBlock>)} style={styles.smallInput} />}
                    <View style={styles.puzzleBottom} />
                  </View>
                  <View style={styles.blockTools}><Pressable accessibilityLabel="위로 이동" onPress={() => moveBlock(index, index - 1)} style={styles.miniTool}><Ionicons name="chevron-up" size={15} color={C.muted} /></Pressable><Pressable accessibilityLabel="아래로 이동" onPress={() => moveBlock(index, index + 1)} style={styles.miniTool}><Ionicons name="chevron-down" size={15} color={C.muted} /></Pressable><Pressable accessibilityLabel="블록 삭제" onPress={() => removeBlock(block.id)} style={styles.miniTool}><Ionicons name="close" size={15} color={C.muted} /></Pressable></View>
                </View>
              </View>)}
              <View {...dragProps({ onDragOver: (event: any) => event?.preventDefault?.(), onDrop: (event: any) => onWorkspaceDrop(event, blocks.length) })} style={styles.dropEnd}><View style={styles.dropRing} /><Text style={styles.dropText}>{blocks.length ? "여기에 블록을 놓으세요" : "블록 팔레트에서 블록을 끌어 놓으세요"}</Text></View>
              {blocks.length === 0 && Platform.OS !== "web" && <Text style={styles.emptyWorkspace}>왼쪽 목록을 눌러 첫 블록을 추가하세요.</Text>}
            </ScrollView> : <ScrollView style={styles.workspace}><TextInput value={customSource ?? generatedC} onChangeText={setCustomSource} multiline autoCapitalize="none" autoCorrect={false} spellCheck={false} style={styles.codeInput} textAlignVertical="top" /><Pressable onPress={() => { setCustomSource(null); void clearCodeDraft(); }} style={styles.regenerate}><Text style={styles.regenerateText}>블록에서 코드 다시 생성</Text></Pressable></ScrollView>}
          </View>

          <View style={[styles.stagePane, wide && styles.paneWide]}>
            <View style={styles.stageTitleRow}><Text style={styles.paneTitle}>스테이지</Text><Text style={styles.resolution}>480 × 272</Text></View>
            <View style={styles.stage}>
              <View style={styles.stageTop}><Text style={styles.stageGameName}>PSP GAME PREVIEW</Text><View style={[styles.liveDot, playing && styles.liveOn]} /></View>
              <View style={styles.stageContent}>{playing ? lines.length ? lines.map((line, index) => <Text key={`${index}-${line}`} numberOfLines={1} style={styles.stageOutput}>{line}</Text>) : <Text style={styles.stageOutput}>프로그램 실행 중</Text> : <><Text style={styles.stageLogo}>PSP</Text><Text style={styles.stageHint}>실행 버튼을 눌러 미리보기</Text></>}</View>
              <View style={styles.stageFooter}><Text style={styles.stageFooterText}>480 × 272 · 16:9</Text><Text style={styles.stageFooterText}>{playing ? "RUNNING" : "STOPPED"}</Text></View>
            </View>
            <View style={styles.spriteHeader}><Text style={styles.paneTitle}>스프라이트</Text><Pressable onPress={() => router.push("/(tabs)/assets")} style={styles.addSprite}><Text style={styles.addSpriteText}>＋ 추가</Text></Pressable></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.spriteStrip}>
              {sprites.length ? sprites.map((sprite) => <Pressable key={sprite.id} onPress={() => setSelectedSprite(sprite.id)} style={[styles.spriteItem, selectedSprite === sprite.id && styles.spriteSelected]}><View style={[styles.spriteThumb, { backgroundColor: sprite.color }]} /><Text numberOfLines={1} style={styles.spriteName}>{sprite.name}</Text></Pressable>) : <Pressable onPress={() => router.push("/(tabs)/assets")} style={styles.emptySprite}><Text style={styles.emptySpriteText}>＋ 스프라이트 만들기</Text></Pressable>}
            </ScrollView>
            <View style={styles.propertyTabs}>{(["속성", "코스튬", "사운드", "변수"] as const).map((item) => <Pressable key={item} onPress={() => setPanel(item)} style={[styles.propertyTab, panel === item && styles.propertyTabActive]}><Text style={[styles.propertyTabText, panel === item && styles.propertyTabTextActive]}>{item}</Text></Pressable>)}</View>
            <View style={styles.propertyBody}><Text style={styles.propertyText}>{panel === "속성" ? `선택: ${sprites.find((sprite) => sprite.id === selectedSprite)?.name ?? "기본 스테이지"}    x 0    y 0` : panel === "변수" ? "변수 및 리스트는 가방 탭에서 관리합니다." : `${panel} 편집은 에셋 탭에서 관리합니다.`}</Text><Pressable onPress={() => router.push(panel === "변수" ? "/(tabs)/bag" : "/(tabs)/assets")}><Text style={styles.propertyLink}>열기 →</Text></Pressable></View>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const inlineStyles = StyleSheet.create({ input: { color: "#fff", backgroundColor: "rgba(0,0,0,0.15)", paddingHorizontal: 8, borderRadius: 12, fontWeight: "800" } });
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.paper }, app: { flex: 1, backgroundColor: C.paper },
  toolbar: { minHeight: 56, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, studioTabs: { height: 39, flexDirection: "row", backgroundColor: C.white, borderBottomWidth: 1, borderColor: C.line, paddingHorizontal: 9, gap: 3 }, studioTab: { minWidth: 76, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderBottomWidth: 3, borderBottomColor: "transparent" }, studioTabActive: { borderBottomColor: "#4C97FF" }, studioTabText: { color: C.ink, fontSize: 11, fontWeight: "800" },
  brand: { flexDirection: "row", alignItems: "center", gap: 9, flexShrink: 1 }, brandMark: { width: 30, height: 30, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }, brandP: { color: "#FFD500", fontWeight: "900", fontSize: 19 }, brandName: { color: C.ink, fontWeight: "900", fontSize: 14 }, toolbarDivider: { width: 1, height: 24, backgroundColor: C.line, marginHorizontal: 4 }, projectName: { minWidth: 90, maxWidth: 180, color: C.ink, fontSize: 12, fontWeight: "700", paddingVertical: 6 }, actions: { flexDirection: "row", alignItems: "center", gap: 5 }, toolButton: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 9, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }, toolLabel: { fontSize: 11, color: C.ink, fontWeight: "700" }, saveButton: { backgroundColor: "#6750A4", borderColor: "#6750A4" }, runButton: { backgroundColor: C.green, borderColor: C.green }, stopButton: { backgroundColor: C.red, borderColor: C.red }, buildButton: { backgroundColor: C.ink, borderColor: C.ink }, saveLabel: { color: C.white, fontSize: 11, fontWeight: "800" }, exportButton: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7 },
  workspaceLayout: { flex: 1, flexDirection: "column", gap: 1 }, workspaceWide: { flexDirection: "row" }, palettePane: { backgroundColor: C.white, minHeight: 214, borderBottomWidth: 1, borderColor: C.line }, paneWide: { width: 280, minHeight: 0, borderRightWidth: 1, borderBottomWidth: 0 }, paneTitle: { fontSize: 13, fontWeight: "900", color: C.ink }, editorBody: { flex: 1, flexDirection: "row" }, categoryList: { width: 80, borderRightWidth: 1, borderColor: C.line }, categoryItem: { height: 52, alignItems: "center", justifyContent: "center", gap: 3, borderLeftWidth: 3, borderLeftColor: "transparent" }, categoryLabel: { color: C.muted, fontSize: 10, fontWeight: "700" }, categoryLabelActive: { color: C.ink, fontWeight: "900" }, paletteList: { flex: 1, padding: 9 }, paletteBlock: { minHeight: 54, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 9, justifyContent: "center", position: "relative", borderTopLeftRadius: 3, borderTopRightRadius: 12, borderBottomRightRadius: 12, borderBottomLeftRadius: 12 }, puzzleTab: { position: "absolute", top: -3, left: 17, height: 7, width: 24, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, backgroundColor: "rgba(255,255,255,0.3)" }, paletteBlockText: { color: "#fff", fontSize: 12, fontWeight: "900" }, paletteHelp: { color: "rgba(255,255,255,0.88)", fontSize: 9, marginTop: 2 }, dragHelp: { color: C.muted, fontSize: 9, lineHeight: 14, paddingHorizontal: 3, paddingVertical: 5 },
  canvasPane: { flex: 1, minHeight: 390, backgroundColor: "#FAFBFC", borderBottomWidth: 1, borderColor: C.line }, canvasWide: { minWidth: 400, borderBottomWidth: 0 }, canvasHeader: { minHeight: 52, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.white, borderBottomWidth: 1, borderColor: C.line }, canvasSub: { color: C.muted, fontSize: 9, marginTop: 3 }, zoomControls: { flexDirection: "row", alignItems: "center", gap: 7 }, zoomButton: { height: 27, width: 29, alignItems: "center", justifyContent: "center", backgroundColor: "#F0F1F4" }, zoomText: { color: C.ink, fontSize: 17 }, zoomValue: { color: C.muted, fontSize: 10, minWidth: 38, textAlign: "center" }, workspace: { flex: 1, minHeight: 330 }, workspaceContent: { padding: 20, minHeight: 330 }, gridDots: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.35 }, blockRow: { flexDirection: "row", alignItems: "center", gap: 7, alignSelf: "flex-start", maxWidth: "100%" }, workspaceBlock: { minWidth: 205, maxWidth: 340, minHeight: 46, paddingHorizontal: 15, paddingVertical: 12, justifyContent: "center", borderTopLeftRadius: 3, borderTopRightRadius: 18, borderBottomRightRadius: 14, borderBottomLeftRadius: 14, position: "relative", overflow: "visible" }, puzzleTop: { position: "absolute", top: -3, left: 19, width: 24, height: 8, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, backgroundColor: "rgba(255,255,255,0.28)" }, puzzleBottom: { position: "absolute", bottom: -3, left: 32, width: 24, height: 7, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: "rgba(35,35,52,0.16)" }, workspaceBlockText: { color: "#fff", fontSize: 12, fontWeight: "800" }, inlineEditors: { flexDirection: "row", gap: 6, marginTop: 7 }, smallInput: { backgroundColor: "rgba(255,255,255,0.25)", color: "#fff", minWidth: 42, maxWidth: 100, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, fontSize: 11, fontWeight: "800" }, inlineTextInput: { marginTop: 6, backgroundColor: "rgba(255,255,255,0.24)", color: "#fff", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 11, fontSize: 11 }, blockTools: { flexDirection: "row", gap: 2 }, miniTool: { width: 25, height: 25, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.line }, connector: { height: 10, width: 33, borderLeftWidth: 3, borderColor: "#ADB3BF", marginLeft: 32 }, connectorLine: { height: 10, width: 3 }, dropEnd: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, marginTop: 8, borderWidth: 1, borderStyle: "dashed", borderColor: "#C9CDD5", alignSelf: "flex-start" }, dropRing: { width: 12, height: 12, borderRadius: 8, borderWidth: 2, borderColor: "#9BA2AE" }, dropText: { color: C.muted, fontSize: 10 }, emptyWorkspace: { color: C.muted, fontSize: 11, padding: 12 }, codeInput: { minHeight: 270, padding: 14, color: "#EDF0F7", backgroundColor: "#222536", fontSize: 11, lineHeight: 18, fontFamily: "monospace" }, regenerate: { padding: 10 }, regenerateText: { color: "#6750A4", fontSize: 11, fontWeight: "800" },
  stagePane: { backgroundColor: C.white, padding: 12, minHeight: 270, borderBottomWidth: 1, borderColor: C.line }, stageTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }, resolution: { fontFamily: "monospace", color: C.muted, fontSize: 9 }, stage: { width: "100%", aspectRatio: 480 / 272, backgroundColor: "#171B2A", padding: 9, justifyContent: "space-between" }, stageTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, stageGameName: { color: "#939BAD", fontSize: 8, letterSpacing: 1.2, fontWeight: "800" }, liveDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: "#747B88" }, liveOn: { backgroundColor: C.green }, stageContent: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }, stageLogo: { color: "#FFD500", fontWeight: "900", fontSize: 28, letterSpacing: 2 }, stageHint: { color: "#A7ADBB", fontSize: 9 }, stageOutput: { color: "#fff", fontSize: 11, fontFamily: "monospace" }, stageFooter: { flexDirection: "row", justifyContent: "space-between" }, stageFooterText: { color: "#8C93A2", fontSize: 8, fontFamily: "monospace" }, spriteHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 13, marginBottom: 5 }, addSprite: { paddingHorizontal: 7, paddingVertical: 4, backgroundColor: "#F0F1F4" }, addSpriteText: { color: C.ink, fontSize: 9, fontWeight: "800" }, spriteStrip: { maxHeight: 68 }, spriteItem: { width: 58, alignItems: "center", padding: 4, marginRight: 5, borderWidth: 1, borderColor: "transparent" }, spriteSelected: { borderColor: C.blue, backgroundColor: "#EEF5FF" }, spriteThumb: { width: 29, height: 29, borderRadius: 3 }, spriteName: { color: C.ink, fontSize: 8, marginTop: 3, maxWidth: 54 }, emptySprite: { borderWidth: 1, borderStyle: "dashed", borderColor: C.line, padding: 10 }, emptySpriteText: { color: C.muted, fontSize: 9 }, propertyTabs: { flexDirection: "row", borderBottomWidth: 1, borderColor: C.line, marginTop: 9 }, propertyTab: { paddingHorizontal: 8, paddingVertical: 7, borderBottomWidth: 2, borderBottomColor: "transparent" }, propertyTabActive: { borderBottomColor: C.blue }, propertyTabText: { color: C.muted, fontSize: 9 }, propertyTabTextActive: { color: C.ink, fontWeight: "900" }, propertyBody: { paddingVertical: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, propertyText: { color: C.muted, fontSize: 9, flex: 1 }, propertyLink: { color: C.blue, fontSize: 9, fontWeight: "800" },
});
