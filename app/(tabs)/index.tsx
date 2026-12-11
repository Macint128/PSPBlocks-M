import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import Svg, { Line } from "react-native-svg";
import AgentScreen from "./agent";
import { BLOCK_CATALOG, BLOCK_COLORS, CATEGORIES, createBlock, makeStarterBlocks } from "@/lib/psp/blocks";
import { generateC } from "@/lib/psp/codegen";
import { clearCodeDraft, loadBag, loadProjectIR, loadCodeDraft, saveCodeDraft, saveProjectIR } from "@/lib/psp/project-store";
import ConnectorGraphEditor from "@/components/connector-graph";
import ScratchBlock from "@/components/scratch-block";
import { syncConnectorGraph } from "@/lib/psp/connector-graph";
import { STRUCT_FIELD_TYPES, fieldLabel, normalizeStructField } from "@/lib/psp/structures";
import { compatiblePointerTargets, getPointerTargets, getPointerType, resolvePointerTarget, validatePointerRelationships } from "@/lib/psp/pointers";
import { makeId, type BagItem, type BlockCategory, type CodeBlock, type ConnectorGraph, type StructField } from "@/lib/psp/types";

const C = { ink: "#292D3A", paper: "#F4F5F7", line: "#D9DCE3", muted: "#737987", blue: "#4C97FF", green: "#59C059", red: "#F05A68", white: "#FFFFFF" };
const categoryColors: Record<BlockCategory, string> = { 시작: "#FFD500", 변수: "#F05A68", 외형: "#9966FF", 반복: "#FFAB19" };
const CATEGORY_ICONS: Record<BlockCategory, keyof typeof Ionicons.glyphMap> = { 시작: "flag", 변수: "ellipse", 외형: "eye", 반복: "repeat" };
type DragProps = { draggable?: boolean; onDragStart?: (event: any) => void; onDragOver?: (event: any) => void; onDrop?: (event: any) => void };
const dragProps = (props: DragProps) => Platform.OS === "web" ? props as any : {};

function blockText(block: CodeBlock): string {
  switch (block.kind) {
    case "start": return "초록 깃발을 클릭했을 때";
    case "variable": return <>{"변수 "}<Text style={inlineStyles.input}>{block.name}</Text>{" 을(를) "}<Text style={inlineStyles.input}>{String(block.value)}</Text>{"(으)로 정하기"}</> as unknown as string;
    case "pointer": return `포인터 ${block.name} · ${block.pointeeType ?? "int"}* → ${block.target ?? "NULL"}`;
    case "print": return `화면에 “${block.text}” 말하기`;
    case "repeat": return <>{" "}<Text style={inlineStyles.input}>{String(block.count)}</Text>{" 번 반복하기"}</> as unknown as string;
    case "structure": return `${block.name} 구조체 · ${(block.fields ?? []).length}개 필드`;
    case "fieldAccess": return `${block.instanceName}.${block.fieldName} ${block.operation === "read" ? "읽기" : `← ${block.value}`}`;
    case "constant": return `상수 ${block.name} = ${block.value}`;
    case "function": return `${block.returnType} 함수 ${block.name}`;
    case "functionCall": return `${block.name}(${block.args.join(", ")}) 호출`;
    case "condition": return `조건 ${block.left} ${block.operator} ${block.right}`;
    case "array": return `${block.elementType} ${block.name}[${block.size}]`;
    case "objectCreate": return `${block.typeName} ${block.instanceName} 생성`;
  }
}

function previewLines(blocks: CodeBlock[]): string[] {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.kind === "print") lines.push(block.text);
    if (block.kind === "variable") lines.push(`${block.name} = ${block.value}`);
    if (block.kind === "pointer") lines.push(`${block.name} → ${block.target}`);
    if (block.kind === "repeat") for (let i = 0; i < Math.max(1, Math.min(5, block.count)); i++) lines.push(`반복 ${i + 1}`);
    if (block.kind === "structure") lines.push(`${block.name} { ${block.fields.map((field) => normalizeStructField(field).name).join(", ")} }`);
  }
  return lines.slice(0, 5);
}

export default function StudioScreen() {
  const { width } = useWindowDimensions();
  const router = useRouter();
  const wide = width >= 1080;
  const [blocks, setBlocks] = useState<CodeBlock[]>(makeStarterBlocks());
  const [connectorGraph, setConnectorGraph] = useState<ConnectorGraph>(() => syncConnectorGraph(makeStarterBlocks()));
  const [studioTab, setStudioTab] = useState<"blocks" | "connectors" | "preview">("blocks");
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
  const [blockLayouts, setBlockLayouts] = useState<Record<string, { x: number; y: number; width: number; height: number }>>({});
  const [workspaceSize, setWorkspaceSize] = useState({ width: 800, height: 500 });
  const [activePointerId, setActivePointerId] = useState<string | null>(null);
  const [pointerPanel, setPointerPanel] = useState<"menu" | "targets" | "types">("menu");
  const [activeStructId, setActiveStructId] = useState<string | null>(null);
  const [fieldDraft, setFieldDraft] = useState<StructField | null>(null);
  const [editingFieldIndex, setEditingFieldIndex] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [agentOpen, setAgentOpen] = useState(false);
  const generatedC = useMemo(() => generateC(blocks), [blocks]);
  const activeGraph = useMemo(() => syncConnectorGraph(blocks, connectorGraph), [blocks, connectorGraph]);
  const lines = useMemo(() => previewLines(blocks), [blocks]);
  const visibleBlocks = BLOCK_CATALOG.filter((item) => item.category === category);
  const pointerDiagnostics = useMemo(() => validatePointerRelationships(blocks), [blocks]);
  const pointerTargets = useMemo(() => getPointerTargets(blocks), [blocks]);
  const activePointer = blocks.find((block): block is Extract<CodeBlock, { kind: "pointer" }> => block.id === activePointerId && block.kind === "pointer");
  const activeStruct = blocks.find((block): block is Extract<CodeBlock, { kind: "structure" }> => block.id === activeStructId && block.kind === "structure");
  const availablePointerTypes = [...new Set(["int", "float", "double", "char", "bool", ...blocks.filter((block): block is Extract<CodeBlock, { kind: "structure" }> => block.kind === "structure").map((block) => block.name)])];

  useFocusEffect(useCallback(() => {
    let alive = true;
    Promise.all([loadProjectIR(), loadCodeDraft()]).then(([project, savedCode]) => {
      if (!alive) return;
      if (project) { setBlocks(project.blocks); setConnectorGraph(project.graph); }
      setCustomSource(savedCode);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, []));
  useEffect(() => {
    void loadBag().then((bag) => { setSprites(bag); setSelectedSprite(bag[0]?.id ?? null); });
  }, []);
  useEffect(() => { if (loaded) void saveProjectIR({ version: 1, blocks, graph: activeGraph }); }, [blocks, activeGraph, loaded]);
  useEffect(() => { if (loaded && customSource !== null) void saveCodeDraft(customSource); }, [customSource, loaded]);

  const addBlock = (kind: CodeBlock["kind"], at = blocks.length) => {
    let block = createBlock(kind);
    if (block.kind === "structure") {
      const structureCount = blocks.filter((item) => item.kind === "structure").length;
      block = { ...block, name: structureCount === 0 ? "Player" : `Struct${structureCount + 1}`, instanceName: structureCount === 0 ? "player" : `instance${structureCount + 1}`, fields: [] };
    }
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
  const openFieldEditor = (structureId: string, index: number | null = null) => {
    const structure = blocks.find((item) => item.id === structureId && item.kind === "structure");
    if (!structure || structure.kind !== "structure") return;
    const field = index === null ? null : normalizeStructField(structure.fields[index], index);
    setActiveStructId(structureId);
    setEditingFieldIndex(index);
    setFieldDraft(field ? { ...field } : { name: "new_field", type: "int", initialValue: "0", arraySize: null, isPointer: false });
  };
  const saveField = () => {
    if (!fieldDraft || !activeStruct) return;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(fieldDraft.name)) { setNotice("필드 이름은 영문자 또는 밑줄로 시작하고 영문자·숫자·밑줄만 사용할 수 있어요."); return; }
    const fields = activeStruct.fields.map(normalizeStructField);
    if (fields.some((field, index) => index !== editingFieldIndex && field.name === fieldDraft.name)) { setNotice("같은 구조체 안에서 필드 이름은 중복될 수 없어요."); return; }
    if (editingFieldIndex === null && fields.length >= 24) { setNotice("구조체에는 최대 24개 필드까지 추가할 수 있어요."); return; }
    const saved = { ...fieldDraft, id: fieldDraft.id ?? makeId("field"), arraySize: fieldDraft.arraySize ? Math.max(1, Math.min(256, Math.trunc(fieldDraft.arraySize))) : null };
    if (editingFieldIndex === null) fields.push(saved); else fields[editingFieldIndex] = saved;
    updateBlock(activeStruct.id, { fields } as Partial<CodeBlock>);
    setFieldDraft(null);
    setNotice(`필드 ${saved.name}을 저장했어요.`);
  };
  const deleteField = () => {
    if (!activeStruct || editingFieldIndex === null) return;
    const fields = activeStruct.fields.map(normalizeStructField).filter((_, index) => index !== editingFieldIndex);
    updateBlock(activeStruct.id, { fields } as Partial<CodeBlock>);
    setFieldDraft(null);
    setNotice("구조체 필드를 삭제했어요.");
  };
  const moveField = (structureId: string, index: number, delta: number) => {
    const structure = blocks.find((item) => item.id === structureId && item.kind === "structure");
    if (!structure || structure.kind !== "structure") return;
    const fields = structure.fields.map(normalizeStructField);
    const target = index + delta;
    if (target < 0 || target >= fields.length) return;
    [fields[index], fields[target]] = [fields[target], fields[index]];
    updateBlock(structureId, { fields } as Partial<CodeBlock>);
  };
  const setPointerTarget = (target: (typeof pointerTargets)[number]) => {
    if (!activePointer || !compatiblePointerTargets(activePointer, blocks).some((candidate) => candidate.id === target.id)) return;
    updateBlock(activePointer.id, { target: target.name, targetId: target.id } as Partial<CodeBlock>);
    setActivePointerId(null);
    setNotice(`${activePointer.name} → ${target.name} 연결을 저장했어요.`);
  };
  const setPointerType = (type: string) => {
    if (!activePointer) return;
    const target = resolvePointerTarget(activePointer, blocks);
    const preserveTarget = target?.type === type && target.scope === (activePointer.scope ?? "main()");
    updateBlock(activePointer.id, { pointeeType: type, target: preserveTarget ? target.name : null, targetId: preserveTarget ? target.id : undefined } as Partial<CodeBlock>);
    setPointerPanel("menu");
    setNotice(`${activePointer.name}의 타입을 ${type}*로 설정했어요.${target && target.type !== type ? " 기존 대상 연결은 타입이 달라 NULL로 바꿨어요." : ""}`);
  };
  const recordBlockLayout = (id: string, layout: { x: number; y: number; width: number; height: number }) => {
    setBlockLayouts((current) => {
      const previous = current[id];
      if (previous && previous.x === layout.x && previous.y === layout.y && previous.width === layout.width && previous.height === layout.height) return current;
      return { ...current, [id]: layout };
    });
  };
  const pointerConnections = blocks.flatMap((block) => {
    if (block.kind !== "pointer" || block.target === null) return [];
    const target = resolvePointerTarget(block, blocks);
    const from = blockLayouts[block.id];
    const to = target ? blockLayouts[target.id] : null;
    if (!target || !from || !to) return [];
    const scaled = (rect: typeof from) => ({ x: rect.x + rect.width * (1 - zoom) / 2, y: rect.y + rect.height * (1 - zoom) / 2, width: rect.width * zoom, height: rect.height * zoom });
    const a = scaled(from); const b = scaled(to);
    return [{ id: block.id, x1: a.x + a.width / 2, y1: a.y + a.height / 2, x2: b.x + b.width / 2, y2: b.y + b.height / 2 }];
  });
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
            <Pressable accessibilityLabel="AI 에이전트 열기" onPress={() => setAgentOpen(true)} style={styles.agentToolButton}><Ionicons name="sparkles-outline" size={17} color="#6750A4" /></Pressable>
            <Pressable accessibilityLabel={mode === "code" ? "블록 보기" : "코드 보기"} onPress={() => { setStudioTab("blocks"); setMode(mode === "code" ? "blocks" : "code"); }} style={styles.toolButton}><Ionicons name="document-outline" size={16} color={C.ink} /><Text style={styles.toolLabel}>{mode === "code" ? "블록 보기" : "코드 보기"}</Text></Pressable>
            <Pressable accessibilityLabel="저장" onPress={() => { void saveProjectIR({ version: 1, blocks, graph: activeGraph }); if (customSource !== null) void saveCodeDraft(customSource); }} style={[styles.toolButton, styles.saveButton]}><Ionicons name="save-outline" size={16} color="#fff" /><Text style={styles.saveLabel}>저장</Text></Pressable>
            <Pressable accessibilityLabel="실행" onPress={() => setPlaying(true)} style={[styles.toolButton, styles.runButton]}><Ionicons name="play" size={15} color="#fff" /><Text style={styles.saveLabel}>실행</Text></Pressable>
            <Pressable accessibilityLabel="정지" onPress={() => setPlaying(false)} style={[styles.toolButton, styles.stopButton]}><Ionicons name="stop" size={14} color="#fff" /><Text style={styles.saveLabel}>정지</Text></Pressable>
            <Pressable onPress={() => router.push("/(tabs)/build")} style={[styles.toolButton, styles.buildButton]}><Ionicons name="hardware-chip-outline" size={15} color="#fff" /><Text style={styles.saveLabel}>PSP 빌드</Text></Pressable>
            <Pressable onPress={() => void exportSource()} style={styles.exportButton}><Ionicons name="download-outline" size={16} color={C.ink} /><Text style={styles.toolLabel}>내보내기</Text></Pressable>
          </View>
        </View>
        <View style={styles.studioTabs}>
          {(["blocks", "connectors", "preview"] as const).map((tab) => <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: studioTab === tab }} onPress={() => { setStudioTab(tab); if (tab === "blocks") setMode("blocks"); }} style={[styles.studioTab, studioTab === tab && styles.studioTabActive]}><Ionicons name={tab === "blocks" ? "code-slash" : tab === "connectors" ? "git-network-outline" : "eye-outline"} size={15} color={studioTab === tab ? "#4C97FF" : C.muted} /><Text style={styles.studioTabText}>{tab === "blocks" ? "Blocks" : tab === "connectors" ? "Connectors" : "Preview"}</Text></Pressable>)}
        </View>
        {studioTab === "connectors" ? <ConnectorGraphEditor blocks={blocks} graph={activeGraph} onBlocksChange={(next) => { setBlocks(next); setCustomSource(null); void clearCodeDraft(); }} onGraphChange={setConnectorGraph} onNotice={setNotice} readOnly={customSource !== null && customSource !== generatedC} /> : <View style={[styles.workspaceLayout, wide && styles.workspaceWide]}>
          <View style={[styles.palettePane, wide && styles.paneWide, studioTab === "preview" && { display: "none" }]}>
            <Text style={styles.paneTitle}>블록</Text>
            <View style={styles.editorBody}>
              <ScrollView style={styles.categoryList} showsVerticalScrollIndicator={false}>
                {CATEGORIES.map((item) => <Pressable key={item} onPress={() => setCategory(item)} style={[styles.categoryItem, category === item && { backgroundColor: categoryColors[item] }]}><Ionicons name={CATEGORY_ICONS[item]} size={16} color={category === item ? C.ink : categoryColors[item]} /><Text style={[styles.categoryLabel, category === item && styles.categoryLabelActive]}>{item}</Text></Pressable>)}
              </ScrollView>
              <ScrollView style={styles.paletteList} contentContainerStyle={{ paddingBottom: 14 }}>
                {visibleBlocks.map((item) => <ScratchBlock key={item.kind} kind={item.kind} onPress={() => addBlock(item.kind)} onLongPress={() => addBlock(item.kind)} style={styles.paletteBlock} {...dragProps({ draggable: true, onDragStart: (event: any) => onPaletteDrag(event, item.kind) })}><Text style={styles.paletteBlockText}>{item.title}</Text><Text style={styles.paletteHelp}>{item.description}</Text></ScratchBlock>)}
                <Text style={styles.dragHelp}>{Platform.OS === "web" ? "블록을 작업 공간으로 끌어 놓으세요." : "블록을 눌러 추가하고, 화살표로 순서를 바꾸세요."}</Text>
              </ScrollView>
            </View>
          </View>

          <View style={[styles.canvasPane, wide && styles.canvasWide, studioTab === "preview" && { display: "none" }]}>
            <View style={styles.canvasHeader}><View><Text style={styles.paneTitle}>작업 공간</Text><Text style={styles.canvasSub}>블록을 끌어 연결하고 프로그램을 구성하세요{pointerDiagnostics.length ? ` · 포인터 오류 ${pointerDiagnostics.length}` : ""}</Text></View><View style={styles.zoomControls}><Pressable accessibilityLabel="축소" onPress={() => setZoom((value) => Math.max(0.7, Math.round((value - 0.1) * 10) / 10))} style={styles.zoomButton}><Text style={styles.zoomText}>−</Text></Pressable><Text style={styles.zoomValue}>{Math.round(zoom * 100)}%</Text><Pressable accessibilityLabel="확대" onPress={() => setZoom((value) => Math.min(1.5, Math.round((value + 0.1) * 10) / 10))} style={styles.zoomButton}><Text style={styles.zoomText}>＋</Text></Pressable></View></View>
            {notice ? <Pressable onPress={() => setNotice("")} style={extraStyles.noticeBar}><Text numberOfLines={2} style={extraStyles.noticeText}>{notice}</Text><Text style={extraStyles.noticeClose}>×</Text></Pressable> : null}
            {mode === "blocks" ? <ScrollView style={styles.workspace} contentContainerStyle={styles.workspaceContent} onContentSizeChange={(width, height) => setWorkspaceSize((size) => size.width === width && size.height === height ? size : { width, height })}>
              <View style={styles.gridDots} pointerEvents="none" />
              <Svg pointerEvents="none" width={Math.max(workspaceSize.width, 400)} height={Math.max(workspaceSize.height, 400)} style={extraStyles.pointerLines}>
                {pointerConnections.map((connection) => <Line key={connection.id} x1={connection.x1} y1={connection.y1} x2={connection.x2} y2={connection.y2} stroke="#E33445" strokeWidth={3} strokeLinecap="round" />)}
              </Svg>
              {blocks.map((block, index) => <View key={block.id} onLayout={(event) => recordBlockLayout(block.id, event.nativeEvent.layout)} {...dragProps({ onDragOver: (event: any) => event?.preventDefault?.(), onDrop: (event: any) => onWorkspaceDrop(event, index) })}>
                {index > 0 && <View style={styles.connector}><View style={[styles.connectorLine, { backgroundColor: BLOCK_COLORS[block.kind] }]} /></View>}
                <View style={[styles.blockRow, { transform: [{ scale: zoom }] }]} {...dragProps({ draggable: true, onDragStart: (event: any) => startDrag(event, index), onDragOver: (event: any) => event?.preventDefault?.(), onDrop: (event: any) => onWorkspaceDrop(event, index) })}>
                  <ScratchBlock kind={block.kind} delayLongPress={520} onLongPress={block.kind === "pointer" ? () => { setActivePointerId(block.id); setPointerPanel("menu"); } : undefined} style={[styles.workspaceBlock, { backgroundColor: BLOCK_COLORS[block.kind] }, block.kind === "pointer" && extraStyles.pointerObject]}>
                    <Text style={styles.workspaceBlockText}>{blockText(block) as any}</Text>
                    {block.kind === "variable" && <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} /><TextInput value={block.initializer ?? String(block.value)} onChangeText={(raw) => updateBlock(block.id, Number.isFinite(Number(raw)) ? { value: Number(raw), initializer: undefined } as Partial<CodeBlock> : { initializer: raw } as Partial<CodeBlock>)} style={styles.smallInput} /><Pressable onPress={() => updateBlock(block.id, { valueType: block.valueType === "float" ? "int" : "float" } as Partial<CodeBlock>)} style={extraStyles.smallToggle}><Text style={extraStyles.smallToggleText}>{block.valueType ?? "int"}</Text></Pressable></View>}
                    {block.kind === "pointer" && <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} /><Text style={extraStyles.pointerHint}>길게 눌러 대상 편집</Text></View>}
                    {block.kind === "print" && <TextInput value={block.text} onChangeText={(text) => updateBlock(block.id, { text } as Partial<CodeBlock>)} style={styles.inlineTextInput} />}
                    {block.kind === "repeat" && <TextInput value={String(block.count)} keyboardType="numeric" onChangeText={(value) => updateBlock(block.id, { count: Number(value) || 1 } as Partial<CodeBlock>)} style={styles.smallInput} />}
                    {block.kind === "structure" && <View style={extraStyles.structureBox}>
                      <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} placeholder="타입 이름" /><TextInput value={block.instanceName ?? "player"} onChangeText={(instanceName) => updateBlock(block.id, { instanceName } as Partial<CodeBlock>)} style={styles.smallInput} placeholder="인스턴스" /></View>
                      {block.fields.map((rawField, fieldIndex) => { const field = normalizeStructField(rawField, fieldIndex); return <View key={field.id ?? `${field.name}-${fieldIndex}`} style={extraStyles.structFieldRow}>
                        <Pressable onPress={() => openFieldEditor(block.id, fieldIndex)} style={extraStyles.structFieldName}><Text numberOfLines={1} style={extraStyles.structFieldText}>{fieldLabel(field)} = {field.initialValue || "0"}</Text></Pressable>
                        <Pressable accessibilityLabel="필드 위로" onPress={() => moveField(block.id, fieldIndex, -1)} style={extraStyles.fieldOrderButton}><Text style={extraStyles.fieldOrderText}>↑</Text></Pressable>
                        <Pressable accessibilityLabel="필드 아래로" onPress={() => moveField(block.id, fieldIndex, 1)} style={extraStyles.fieldOrderButton}><Text style={extraStyles.fieldOrderText}>↓</Text></Pressable>
                      </View>; })}
                      <Pressable onPress={() => openFieldEditor(block.id)} style={extraStyles.addFieldButton}><Text style={extraStyles.addFieldText}>＋ 필드 추가</Text></Pressable>
                    </View>}
                    {block.kind === "fieldAccess" && (() => { const owner = blocks.find((candidate) => candidate.kind === "structure" && (candidate.instanceName ?? "player") === block.instanceName); const fieldNames = owner?.kind === "structure" ? owner.fields.map((field) => normalizeStructField(field).name) : []; return <View style={extraStyles.fieldAccessEditors}>
                      <View style={styles.inlineEditors}><TextInput value={block.instanceName} onChangeText={(instanceName) => updateBlock(block.id, { instanceName } as Partial<CodeBlock>)} style={styles.smallInput} /><TextInput value={block.fieldName} onChangeText={(fieldName) => updateBlock(block.id, { fieldName } as Partial<CodeBlock>)} style={styles.smallInput} placeholder="필드" /><Pressable onPress={() => updateBlock(block.id, { operation: block.operation === "read" ? "write" : "read" } as Partial<CodeBlock>)} style={extraStyles.smallToggle}><Text style={extraStyles.smallToggleText}>{block.operation === "read" ? "읽기" : "쓰기"}</Text></Pressable></View>
                      {fieldNames.length > 0 && <View style={extraStyles.suggestions}>{fieldNames.map((fieldName) => <Pressable key={fieldName} onPress={() => updateBlock(block.id, { fieldName } as Partial<CodeBlock>)} style={extraStyles.suggestionChip}><Text style={extraStyles.suggestionText}>{fieldName}</Text></Pressable>)}</View>}
                      {block.operation === "write" && <TextInput value={block.value} onChangeText={(value) => updateBlock(block.id, { value } as Partial<CodeBlock>)} style={styles.inlineTextInput} placeholder="필드에 쓸 값" />}
                    </View>; })()}
                    {block.kind === "constant" && <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} /><TextInput value={block.value} onChangeText={(value) => updateBlock(block.id, { value } as Partial<CodeBlock>)} style={styles.smallInput} /><Pressable onPress={() => updateBlock(block.id, { valueType: block.valueType === "float" ? "int" : "float" } as Partial<CodeBlock>)} style={extraStyles.smallToggle}><Text style={extraStyles.smallToggleText}>{block.valueType}</Text></Pressable></View>}
                    {block.kind === "function" && <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} /><Pressable onPress={() => updateBlock(block.id, { returnType: block.returnType === "void" ? "int" : "void" } as Partial<CodeBlock>)} style={extraStyles.smallToggle}><Text style={extraStyles.smallToggleText}>{block.returnType}</Text></Pressable><TextInput value={block.returnValue} onChangeText={(returnValue) => updateBlock(block.id, { returnValue } as Partial<CodeBlock>)} style={styles.smallInput} placeholder="return 값" /></View>}
                    {block.kind === "functionCall" && <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} placeholder="C 함수" /><TextInput value={block.args.join(", ")} onChangeText={(value) => updateBlock(block.id, { args: value.split(",").map((arg) => arg.trim()).filter(Boolean) } as Partial<CodeBlock>)} style={styles.smallInput} placeholder="인수" /></View>}
                    {block.kind === "condition" && <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} /><TextInput value={block.left} onChangeText={(left) => updateBlock(block.id, { left } as Partial<CodeBlock>)} style={styles.smallInput} /><Pressable onPress={() => { const ops = ["==", "!=", "<", ">", "<=", ">="] as const; updateBlock(block.id, { operator: ops[(ops.indexOf(block.operator) + 1) % ops.length] } as Partial<CodeBlock>); }} style={extraStyles.smallToggle}><Text style={extraStyles.smallToggleText}>{block.operator}</Text></Pressable><TextInput value={block.right} onChangeText={(right) => updateBlock(block.id, { right } as Partial<CodeBlock>)} style={styles.smallInput} /></View>}
                    {block.kind === "array" && <View style={styles.inlineEditors}><TextInput value={block.name} onChangeText={(name) => updateBlock(block.id, { name } as Partial<CodeBlock>)} style={styles.smallInput} /><TextInput value={String(block.size)} keyboardType="numeric" onChangeText={(size) => updateBlock(block.id, { size: Number(size) || 1 } as Partial<CodeBlock>)} style={styles.smallInput} /><TextInput value={block.initialValue} onChangeText={(initialValue) => updateBlock(block.id, { initialValue } as Partial<CodeBlock>)} style={styles.smallInput} /></View>}
                    {block.kind === "objectCreate" && <View style={styles.inlineEditors}><TextInput value={block.typeName} onChangeText={(typeName) => updateBlock(block.id, { typeName } as Partial<CodeBlock>)} style={styles.smallInput} /><TextInput value={block.instanceName} onChangeText={(instanceName) => updateBlock(block.id, { instanceName } as Partial<CodeBlock>)} style={styles.smallInput} /></View>}
                  </ScratchBlock>
                  <View style={styles.blockTools}><Pressable accessibilityLabel="위로 이동" onPress={() => moveBlock(index, index - 1)} style={styles.miniTool}><Ionicons name="chevron-up" size={15} color={C.muted} /></Pressable><Pressable accessibilityLabel="아래로 이동" onPress={() => moveBlock(index, index + 1)} style={styles.miniTool}><Ionicons name="chevron-down" size={15} color={C.muted} /></Pressable><Pressable accessibilityLabel="블록 삭제" onPress={() => removeBlock(block.id)} style={styles.miniTool}><Ionicons name="close" size={15} color={C.muted} /></Pressable></View>
                </View>
              </View>)}
              <View {...dragProps({ onDragOver: (event: any) => event?.preventDefault?.(), onDrop: (event: any) => onWorkspaceDrop(event, blocks.length) })} style={styles.dropEnd}><View style={styles.dropRing} /><Text style={styles.dropText}>{blocks.length ? "여기에 블록을 놓으세요" : "블록 팔레트에서 블록을 끌어 놓으세요"}</Text></View>
              {blocks.length === 0 && Platform.OS !== "web" && <Text style={styles.emptyWorkspace}>왼쪽 목록을 눌러 첫 블록을 추가하세요.</Text>}
            </ScrollView> : <ScrollView style={styles.workspace}><TextInput value={customSource ?? generatedC} onChangeText={setCustomSource} multiline autoCapitalize="none" autoCorrect={false} spellCheck={false} style={styles.codeInput} textAlignVertical="top" /><Pressable onPress={() => { setCustomSource(null); void clearCodeDraft(); }} style={styles.regenerate}><Text style={styles.regenerateText}>블록에서 코드 다시 생성</Text></Pressable></ScrollView>}
          </View>

          <View style={[styles.stagePane, wide && styles.paneWide, studioTab === "preview" && styles.previewPane]}>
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
        </View>}
      </View>
      <Modal visible={Boolean(activePointer)} transparent animationType="fade" onRequestClose={() => setActivePointerId(null)}>
        <View style={extraStyles.modalBackdrop}><Pressable style={extraStyles.modalDismiss} onPress={() => setActivePointerId(null)} /><View style={extraStyles.modalSheet}>
          {activePointer && <>
            <Text style={extraStyles.modalTitle}>포인터 편집 · {activePointer.name}</Text>
            {pointerPanel === "menu" && <>
              <Text style={extraStyles.modalSub}>현재 {getPointerType(activePointer)}* · {resolvePointerTarget(activePointer, blocks)?.name ?? "NULL"}</Text>
              <Pressable onPress={() => setPointerPanel("targets")} style={extraStyles.menuAction}><Text style={extraStyles.menuActionText}>변수 지정 / 참조 대상 변경</Text></Pressable>
              <Pressable onPress={() => setPointerPanel("types")} style={extraStyles.menuAction}><Text style={extraStyles.menuActionText}>포인터 타입 설정</Text></Pressable>
              <Pressable onPress={() => Alert.alert("포인터 타입", `${getPointerType(activePointer)}* 포인터입니다. 현재 대상: ${resolvePointerTarget(activePointer, blocks)?.type ?? "NULL"} ${resolvePointerTarget(activePointer, blocks)?.name ?? ""}`)} style={extraStyles.menuAction}><Text style={extraStyles.menuActionText}>포인터 타입 확인</Text></Pressable>
              <Pressable onPress={() => { updateBlock(activePointer.id, { target: null, targetId: undefined } as Partial<CodeBlock>); setActivePointerId(null); setNotice(`${activePointer.name}을(를) NULL로 지정했어요.`); }} style={extraStyles.menuAction}><Text style={[extraStyles.menuActionText, extraStyles.nullAction]}>NULL 지정</Text></Pressable>
              <Pressable onPress={() => { const target = resolvePointerTarget(activePointer, blocks); const diagnostic = pointerDiagnostics.find((item) => item.pointerId === activePointer.id); Alert.alert("포인터 정보", `이름: ${activePointer.name}\n타입: ${getPointerType(activePointer)}*\n대상: ${target?.name ?? "NULL"}\n대상 타입: ${target?.type ?? "없음"}\n스코프: ${activePointer.scope ?? "main()"}${diagnostic ? `\n검사: ${diagnostic.message}` : "\n검사: 정상"}`); }} style={extraStyles.menuAction}><Text style={extraStyles.menuActionText}>포인터 정보</Text></Pressable>
            </>}
            {pointerPanel === "targets" && <>
              <View style={extraStyles.modalTitleRow}><Pressable onPress={() => setPointerPanel("menu")}><Text style={extraStyles.backText}>‹ 메뉴</Text></Pressable><Text style={extraStyles.modalSub}>{getPointerType(activePointer)}* 호환 대상만 선택 가능</Text></View>
              <ScrollView style={extraStyles.modalList}>
                {pointerTargets.map((target) => { const enabled = compatiblePointerTargets(activePointer, blocks).some((candidate) => candidate.id === target.id); return <Pressable key={target.id} disabled={!enabled} onPress={() => setPointerTarget(target)} style={[extraStyles.targetOption, !enabled && extraStyles.targetDisabled]}>
                  <Text style={extraStyles.targetName}>{target.name}{activePointer.targetId === target.id || (!activePointer.targetId && activePointer.target === target.name) ? "  ✓" : ""}</Text>
                  <Text style={extraStyles.targetDetails}>타입 {target.type} · 값 {target.value} · 범위 {target.scope}{enabled ? "" : ` · ${target.type !== getPointerType(activePointer) ? "타입 불일치" : "범위 불일치"}`}</Text>
                </Pressable>; })}
                {pointerTargets.length === 0 && <Text style={extraStyles.emptyModal}>현재 스코프에 참조 후보가 없습니다.</Text>}
              </ScrollView>
            </>}
            {pointerPanel === "types" && <>
              <View style={extraStyles.modalTitleRow}><Pressable onPress={() => setPointerPanel("menu")}><Text style={extraStyles.backText}>‹ 메뉴</Text></Pressable><Text style={extraStyles.modalSub}>가리키는 데이터 타입 선택</Text></View>
              <View style={extraStyles.typeOptions}>{availablePointerTypes.map((type) => <Pressable key={type} onPress={() => setPointerType(type)} style={[extraStyles.typeOption, type === getPointerType(activePointer) && extraStyles.typeSelected]}><Text style={[extraStyles.typeOptionText, type === getPointerType(activePointer) && extraStyles.typeOptionTextSelected]}>{type}*</Text></Pressable>)}</View>
            </>}
            <Pressable onPress={() => setActivePointerId(null)} style={extraStyles.modalClose}><Text style={extraStyles.modalCloseText}>닫기</Text></Pressable>
          </>}
        </View></View>
      </Modal>
      <Modal visible={Boolean(fieldDraft && activeStruct)} transparent animationType="slide" onRequestClose={() => setFieldDraft(null)}>
        <View style={extraStyles.modalBackdrop}><Pressable style={extraStyles.modalDismiss} onPress={() => setFieldDraft(null)} /><View style={extraStyles.modalSheet}>
          {fieldDraft && activeStruct && <>
            <Text style={extraStyles.modalTitle}>{editingFieldIndex === null ? `${activeStruct.name} 필드 추가` : "구조체 필드 편집"}</Text>
            <ScrollView style={extraStyles.fieldEditorScroll} keyboardShouldPersistTaps="handled">
              <Text style={extraStyles.fieldCaption}>데이터 타입</Text>
              <View style={extraStyles.typeOptions}>{[...STRUCT_FIELD_TYPES, ...blocks.filter((block): block is Extract<CodeBlock, { kind: "structure" }> => block.kind === "structure" && block.id !== activeStruct.id).map((block) => block.name)].map((type) => <Pressable key={type} onPress={() => setFieldDraft({ ...fieldDraft, type })} style={[extraStyles.typeOption, type === fieldDraft.type && extraStyles.typeSelected]}><Text style={[extraStyles.typeOptionText, type === fieldDraft.type && extraStyles.typeOptionTextSelected]}>{type}</Text></Pressable>)}</View>
              <Text style={extraStyles.fieldCaption}>필드 이름</Text><TextInput value={fieldDraft.name} onChangeText={(name) => setFieldDraft({ ...fieldDraft, name })} autoCapitalize="none" style={extraStyles.fieldInput} placeholder="예: health" />
              <Text style={extraStyles.fieldCaption}>초기값</Text><TextInput value={fieldDraft.initialValue} onChangeText={(initialValue) => setFieldDraft({ ...fieldDraft, initialValue })} style={extraStyles.fieldInput} placeholder="0" />
              <View style={extraStyles.fieldFlags}>
                <Pressable onPress={() => setFieldDraft({ ...fieldDraft, isPointer: !fieldDraft.isPointer })} style={[extraStyles.flagButton, fieldDraft.isPointer && extraStyles.flagSelected]}><Text style={[extraStyles.flagText, fieldDraft.isPointer && extraStyles.flagTextSelected]}>{fieldDraft.isPointer ? "✓ " : ""}포인터 필드</Text></Pressable>
                <Pressable onPress={() => setFieldDraft({ ...fieldDraft, arraySize: fieldDraft.arraySize ? null : 8 })} style={[extraStyles.flagButton, Boolean(fieldDraft.arraySize) && extraStyles.flagSelected]}><Text style={[extraStyles.flagText, Boolean(fieldDraft.arraySize) && extraStyles.flagTextSelected]}>{fieldDraft.arraySize ? "✓ " : ""}배열</Text></Pressable>
              </View>
              {Boolean(fieldDraft.arraySize) && <><Text style={extraStyles.fieldCaption}>배열 크기</Text><TextInput value={String(fieldDraft.arraySize)} keyboardType="number-pad" onChangeText={(value) => setFieldDraft({ ...fieldDraft, arraySize: Math.max(1, Math.min(256, Number(value) || 1)) })} style={extraStyles.fieldInput} /></>}
            </ScrollView>
            <View style={extraStyles.modalButtonRow}>{editingFieldIndex !== null && <Pressable onPress={deleteField} style={extraStyles.deleteFieldButton}><Text style={extraStyles.deleteFieldText}>삭제</Text></Pressable>}<Pressable onPress={() => setFieldDraft(null)} style={extraStyles.cancelButton}><Text style={extraStyles.cancelText}>취소</Text></Pressable><Pressable onPress={saveField} style={extraStyles.primaryButton}><Text style={extraStyles.primaryText}>저장</Text></Pressable></View>
          </>}
        </View></View>
      </Modal>
      <Modal visible={agentOpen} transparent animationType={wide ? "fade" : "slide"} onRequestClose={() => setAgentOpen(false)}>
        <View style={extraStyles.agentOverlay}>
          <Pressable accessibilityLabel="AI 에이전트 닫기" onPress={() => setAgentOpen(false)} style={StyleSheet.absoluteFill} />
          <View style={[extraStyles.agentDrawer, { width: wide ? Math.min(520, Math.round(width * 0.44)) : width }]}>
            <View style={extraStyles.agentDrawerHeader}><Text style={extraStyles.agentDrawerTitle}>AI 에이전트</Text><Pressable accessibilityLabel="AI 에이전트 닫기" onPress={() => setAgentOpen(false)} style={extraStyles.agentClose}><Ionicons name="close" size={20} color={C.ink} /></Pressable></View>
            <AgentScreen />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const inlineStyles = StyleSheet.create({ input: { color: "#fff", backgroundColor: "rgba(0,0,0,0.15)", paddingHorizontal: 8, borderRadius: 12, fontWeight: "800" } });
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.paper }, app: { flex: 1, backgroundColor: C.paper },
  toolbar: { minHeight: 56, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.line, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, studioTabs: { height: 39, flexDirection: "row", backgroundColor: C.white, borderBottomWidth: 1, borderColor: C.line, paddingHorizontal: 9, gap: 3 }, studioTab: { minWidth: 76, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderBottomWidth: 3, borderBottomColor: "transparent" }, studioTabActive: { borderBottomColor: "#4C97FF" }, studioTabText: { color: C.ink, fontSize: 11, fontWeight: "800" },
  brand: { flexDirection: "row", alignItems: "center", gap: 9, flexShrink: 1 }, brandMark: { width: 30, height: 30, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }, brandP: { color: "#FFD500", fontWeight: "900", fontSize: 19 }, brandName: { color: C.ink, fontWeight: "900", fontSize: 14 }, toolbarDivider: { width: 1, height: 24, backgroundColor: C.line, marginHorizontal: 4 }, projectName: { minWidth: 90, maxWidth: 180, color: C.ink, fontSize: 12, fontWeight: "700", paddingVertical: 6 }, actions: { flexDirection: "row", alignItems: "center", gap: 5 }, agentToolButton: { minHeight: 34, width: 34, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#D8CFF2", backgroundColor: "#F5F1FF" }, toolButton: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 9, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }, toolLabel: { fontSize: 11, color: C.ink, fontWeight: "700" }, saveButton: { backgroundColor: "#6750A4", borderColor: "#6750A4" }, runButton: { backgroundColor: C.green, borderColor: C.green }, stopButton: { backgroundColor: C.red, borderColor: C.red }, buildButton: { backgroundColor: C.ink, borderColor: C.ink }, saveLabel: { color: C.white, fontSize: 11, fontWeight: "800" }, exportButton: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7 },
  workspaceLayout: { flex: 1, flexDirection: "column", gap: 1 }, workspaceWide: { flexDirection: "row" }, palettePane: { backgroundColor: C.white, minHeight: 214, borderBottomWidth: 1, borderColor: C.line }, paneWide: { width: 280, minHeight: 0, borderRightWidth: 1, borderBottomWidth: 0 }, paneTitle: { fontSize: 13, fontWeight: "900", color: C.ink }, editorBody: { flex: 1, flexDirection: "row" }, categoryList: { width: 80, borderRightWidth: 1, borderColor: C.line }, categoryItem: { height: 52, alignItems: "center", justifyContent: "center", gap: 3, borderLeftWidth: 3, borderLeftColor: "transparent" }, categoryLabel: { color: C.muted, fontSize: 10, fontWeight: "700" }, categoryLabelActive: { color: C.ink, fontWeight: "900" }, paletteList: { flex: 1, padding: 9 }, paletteBlock: { minHeight: 54, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 9, justifyContent: "center", position: "relative", borderTopLeftRadius: 3, borderTopRightRadius: 12, borderBottomRightRadius: 12, borderBottomLeftRadius: 12 }, puzzleTab: { position: "absolute", top: -3, left: 17, height: 7, width: 24, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, backgroundColor: "rgba(255,255,255,0.3)" }, paletteBlockText: { color: "#fff", fontSize: 12, fontWeight: "900" }, paletteHelp: { color: "rgba(255,255,255,0.88)", fontSize: 9, marginTop: 2 }, dragHelp: { color: C.muted, fontSize: 9, lineHeight: 14, paddingHorizontal: 3, paddingVertical: 5 },
  canvasPane: { flex: 1, minHeight: 390, backgroundColor: "#FAFBFC", borderBottomWidth: 1, borderColor: C.line }, canvasWide: { minWidth: 400, borderBottomWidth: 0 }, canvasHeader: { minHeight: 52, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.white, borderBottomWidth: 1, borderColor: C.line }, canvasSub: { color: C.muted, fontSize: 9, marginTop: 3 }, zoomControls: { flexDirection: "row", alignItems: "center", gap: 7 }, zoomButton: { height: 27, width: 29, alignItems: "center", justifyContent: "center", backgroundColor: "#F0F1F4" }, zoomText: { color: C.ink, fontSize: 17 }, zoomValue: { color: C.muted, fontSize: 10, minWidth: 38, textAlign: "center" }, workspace: { flex: 1, minHeight: 330 }, workspaceContent: { padding: 20, minHeight: 330 }, gridDots: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.35 }, blockRow: { flexDirection: "row", alignItems: "center", gap: 7, alignSelf: "flex-start", maxWidth: "100%" }, workspaceBlock: { minWidth: 205, maxWidth: 340, minHeight: 46, paddingHorizontal: 15, paddingVertical: 12, justifyContent: "center", borderTopLeftRadius: 3, borderTopRightRadius: 18, borderBottomRightRadius: 14, borderBottomLeftRadius: 14, position: "relative", overflow: "visible" }, puzzleTop: { position: "absolute", top: -3, left: 19, width: 24, height: 8, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, backgroundColor: "rgba(255,255,255,0.28)" }, puzzleBottom: { position: "absolute", bottom: -3, left: 32, width: 24, height: 7, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: "rgba(35,35,52,0.16)" }, workspaceBlockText: { color: "#fff", fontSize: 12, fontWeight: "800" }, inlineEditors: { flexDirection: "row", gap: 6, marginTop: 7 }, smallInput: { backgroundColor: "rgba(255,255,255,0.25)", color: "#fff", minWidth: 42, maxWidth: 100, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, fontSize: 11, fontWeight: "800" }, inlineTextInput: { marginTop: 6, backgroundColor: "rgba(255,255,255,0.24)", color: "#fff", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 11, fontSize: 11 }, blockTools: { flexDirection: "row", gap: 2 }, miniTool: { width: 25, height: 25, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.line }, connector: { height: 10, width: 33, borderLeftWidth: 3, borderColor: "#ADB3BF", marginLeft: 32 }, connectorLine: { height: 10, width: 3 }, dropEnd: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, marginTop: 8, borderWidth: 1, borderStyle: "dashed", borderColor: "#C9CDD5", alignSelf: "flex-start" }, dropRing: { width: 12, height: 12, borderRadius: 8, borderWidth: 2, borderColor: "#9BA2AE" }, dropText: { color: C.muted, fontSize: 10 }, emptyWorkspace: { color: C.muted, fontSize: 11, padding: 12 }, codeInput: { minHeight: 270, padding: 14, color: "#EDF0F7", backgroundColor: "#222536", fontSize: 11, lineHeight: 18, fontFamily: "monospace" }, regenerate: { padding: 10 }, regenerateText: { color: "#6750A4", fontSize: 11, fontWeight: "800" },
  stagePane: { backgroundColor: C.white, padding: 12, minHeight: 270, borderBottomWidth: 1, borderColor: C.line }, previewPane: { flex: 1, width: "100%", minHeight: 0, padding: 24 }, stageTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }, resolution: { fontFamily: "monospace", color: C.muted, fontSize: 9 }, stage: { width: "100%", aspectRatio: 480 / 272, backgroundColor: "#171B2A", padding: 9, justifyContent: "space-between" }, stageTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, stageGameName: { color: "#939BAD", fontSize: 8, letterSpacing: 1.2, fontWeight: "800" }, liveDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: "#747B88" }, liveOn: { backgroundColor: C.green }, stageContent: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }, stageLogo: { color: "#FFD500", fontWeight: "900", fontSize: 28, letterSpacing: 2 }, stageHint: { color: "#A7ADBB", fontSize: 9 }, stageOutput: { color: "#fff", fontSize: 11, fontFamily: "monospace" }, stageFooter: { flexDirection: "row", justifyContent: "space-between" }, stageFooterText: { color: "#8C93A2", fontSize: 8, fontFamily: "monospace" }, spriteHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 13, marginBottom: 5 }, addSprite: { paddingHorizontal: 7, paddingVertical: 4, backgroundColor: "#F0F1F4" }, addSpriteText: { color: C.ink, fontSize: 9, fontWeight: "800" }, spriteStrip: { maxHeight: 68 }, spriteItem: { width: 58, alignItems: "center", padding: 4, marginRight: 5, borderWidth: 1, borderColor: "transparent" }, spriteSelected: { borderColor: C.blue, backgroundColor: "#EEF5FF" }, spriteThumb: { width: 29, height: 29, borderRadius: 3 }, spriteName: { color: C.ink, fontSize: 8, marginTop: 3, maxWidth: 54 }, emptySprite: { borderWidth: 1, borderStyle: "dashed", borderColor: C.line, padding: 10 }, emptySpriteText: { color: C.muted, fontSize: 9 }, propertyTabs: { flexDirection: "row", borderBottomWidth: 1, borderColor: C.line, marginTop: 9 }, propertyTab: { paddingHorizontal: 8, paddingVertical: 7, borderBottomWidth: 2, borderBottomColor: "transparent" }, propertyTabActive: { borderBottomColor: C.blue }, propertyTabText: { color: C.muted, fontSize: 9 }, propertyTabTextActive: { color: C.ink, fontWeight: "900" }, propertyBody: { paddingVertical: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, propertyText: { color: C.muted, fontSize: 9, flex: 1 }, propertyLink: { color: C.blue, fontSize: 9, fontWeight: "800" },
});


const extraStyles = StyleSheet.create({
  agentOverlay: { flex: 1, flexDirection: "row", justifyContent: "flex-end", backgroundColor: "rgba(22,26,37,0.42)" }, agentDrawer: { height: "100%", maxWidth: "100%", backgroundColor: C.white, borderLeftWidth: 1, borderColor: C.line, shadowColor: "#111827", shadowOpacity: 0.18, shadowRadius: 14, elevation: 12 }, agentDrawerHeader: { height: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, borderBottomWidth: 1, borderColor: C.line, backgroundColor: C.white }, agentDrawerTitle: { color: C.ink, fontSize: 13, fontWeight: "900" }, agentClose: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  noticeBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#FFF5DA", paddingHorizontal: 12, paddingVertical: 6, borderBottomWidth: 1, borderColor: "#F0D681" }, noticeText: { color: "#665112", fontSize: 10, flex: 1 }, noticeClose: { fontSize: 17, color: "#665112", paddingHorizontal: 7 },
  pointerLines: { position: "absolute", top: 0, left: 0, zIndex: 0 }, pointerObject: { borderWidth: 2, borderColor: "#B32331", borderLeftWidth: 6 },
  smallToggle: { paddingHorizontal: 8, paddingVertical: 5, backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 10 }, smallToggleText: { color: "#fff", fontSize: 10, fontWeight: "900" }, pointerHint: { color: "#fff", fontSize: 9, opacity: 0.9 },
  structureBox: { marginTop: 7, padding: 7, borderWidth: 1, borderColor: "rgba(255,255,255,0.38)", backgroundColor: "rgba(30,20,80,0.11)" }, structFieldRow: { minHeight: 27, flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }, structFieldName: { flex: 1, minWidth: 0, paddingVertical: 4 }, structFieldText: { color: "#fff", fontSize: 10, fontWeight: "700" }, fieldOrderButton: { width: 25, height: 23, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)" }, fieldOrderText: { color: "#fff", fontSize: 12, fontWeight: "900" }, addFieldButton: { marginTop: 6, minHeight: 27, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.6)", alignItems: "center", justifyContent: "center" }, addFieldText: { color: "#fff", fontWeight: "900", fontSize: 10 },
  fieldAccessEditors: { marginTop: 2 }, suggestions: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 5 }, suggestionChip: { paddingHorizontal: 7, paddingVertical: 3, backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 8 }, suggestionText: { color: "#fff", fontSize: 9, fontWeight: "800" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(18,22,34,0.42)" }, modalDismiss: { ...StyleSheet.absoluteFill }, modalSheet: { width: "100%", maxWidth: 560, maxHeight: "86%", alignSelf: "center", padding: 18, backgroundColor: C.white, borderTopLeftRadius: 18, borderTopRightRadius: 18, gap: 10 }, modalTitle: { color: C.ink, fontSize: 17, fontWeight: "900" }, modalSub: { color: C.muted, fontSize: 11 }, modalTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginVertical: 5 }, backText: { color: C.blue, fontSize: 12, fontWeight: "800" },
  menuAction: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderWidth: 1, borderColor: C.line, backgroundColor: "#FAFBFC" }, menuActionText: { color: C.ink, fontWeight: "800", fontSize: 13 }, nullAction: { color: "#B42332" }, modalList: { maxHeight: 340 }, targetOption: { padding: 11, borderWidth: 1, borderColor: C.line, marginTop: 6 }, targetDisabled: { opacity: 0.44 }, targetName: { color: C.ink, fontSize: 13, fontWeight: "900" }, targetDetails: { color: C.muted, fontSize: 10, marginTop: 3 }, emptyModal: { color: C.muted, fontSize: 12, paddingVertical: 18 },
  typeOptions: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginVertical: 5 }, typeOption: { paddingHorizontal: 11, paddingVertical: 8, borderWidth: 1, borderColor: C.line, backgroundColor: "#FAFBFC" }, typeSelected: { borderColor: C.blue, backgroundColor: "#EEF5FF" }, typeOptionText: { color: C.ink, fontSize: 11, fontWeight: "700" }, typeOptionTextSelected: { color: "#245FAF", fontWeight: "900" }, modalClose: { alignItems: "center", paddingVertical: 10 }, modalCloseText: { color: C.muted, fontWeight: "800" },
  fieldEditorScroll: { maxHeight: 440 }, fieldCaption: { color: C.muted, fontSize: 11, fontWeight: "800", marginTop: 8, marginBottom: 4 }, fieldInput: { borderWidth: 1, borderColor: C.line, paddingHorizontal: 10, paddingVertical: 9, color: C.ink, fontSize: 13 }, fieldFlags: { flexDirection: "row", gap: 8, marginTop: 12 }, flagButton: { borderWidth: 1, borderColor: C.line, paddingHorizontal: 10, paddingVertical: 8 }, flagSelected: { borderColor: C.blue, backgroundColor: "#EEF5FF" }, flagText: { color: C.muted, fontSize: 11, fontWeight: "700" }, flagTextSelected: { color: "#245FAF", fontWeight: "900" },
  modalButtonRow: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 8, marginTop: 7 }, deleteFieldButton: { marginRight: "auto", paddingHorizontal: 12, paddingVertical: 9, backgroundColor: "#FDEBED" }, deleteFieldText: { color: "#B42332", fontSize: 11, fontWeight: "900" }, cancelButton: { paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: C.line }, cancelText: { color: C.ink, fontSize: 11, fontWeight: "800" }, primaryButton: { paddingHorizontal: 16, paddingVertical: 9, backgroundColor: C.blue }, primaryText: { color: C.white, fontSize: 11, fontWeight: "900" },
});
