import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { applyConnectorLink, CONNECTOR_COLORS, graphNodeLabel, makeConnectorLink, NODE_KINDS, NODE_LABELS, portsForBlock, reorderBlocksForExecution, syncConnectorGraph, validateConnectorLink } from "@/lib/psp/connector-graph";
import type { CodeBlock, ConnectorGraph, ConnectorLink, ConnectorNode, ConnectorNodeKind, ConnectorPort } from "@/lib/psp/types";
import { makeId } from "@/lib/psp/types";

const W = 238; const H = 144; const BASE_W = 1800; const BASE_H = 1250;
type Snapshot = { blocks: CodeBlock[]; graph: ConnectorGraph };
type Props = { blocks: CodeBlock[]; graph: ConnectorGraph; onBlocksChange: (blocks: CodeBlock[]) => void; onGraphChange: (graph: ConnectorGraph) => void; onNotice: (message: string) => void; readOnly?: boolean };
type Hit = { node: ConnectorNode; port: ConnectorPort; x: number; y: number };

function createGraphBlock(kind: ConnectorNodeKind, blocks: CodeBlock[]): CodeBlock[] {
  const id = makeId("block"); const structure = blocks.find((block) => block.kind === "structure");
  switch (kind) {
    case "event": return [{ id, kind: "start" }];
    case "variable": return [{ id, kind: "variable", name: `value_${blocks.filter((block) => block.kind === "variable").length + 1}`, value: 0, valueType: "int" }];
    case "pointer": return [{ id, kind: "pointer", name: `ptr_${blocks.filter((block) => block.kind === "pointer").length + 1}`, target: null, pointeeType: "int", scope: "main()" }];
    case "constant": return [{ id, kind: "constant", name: `LIMIT_${blocks.filter((block) => block.kind === "constant").length + 1}`, valueType: "int", value: "10" }];
    case "function": return [{ id, kind: "function", name: `update_${blocks.filter((block) => block.kind === "function").length + 1}`, returnType: "void", parameters: [], returnValue: "0" }];
    case "condition": return [{ id, kind: "condition", name: `condition_${blocks.filter((block) => block.kind === "condition").length + 1}`, left: "score", operator: ">", right: "0" }];
    case "loop": return [{ id, kind: "repeat", count: 3 }];
    case "structure": return [{ id, kind: "structure", name: `Struct${blocks.filter((block) => block.kind === "structure").length + 1}`, instanceName: `instance${blocks.filter((block) => block.kind === "structure").length + 1}`, fields: [] }];
    case "array": return [{ id, kind: "array", name: `items_${blocks.filter((block) => block.kind === "array").length + 1}`, elementType: "int", size: 8, initialValue: "0" }];
    case "functionCall": return [{ id, kind: "functionCall", name: "pspDebugScreenInit", args: [] }];
    case "objectCreate": {
      if (structure?.kind === "structure") return [{ id, kind: "objectCreate", typeName: structure.name, instanceName: `object${blocks.filter((block) => block.kind === "objectCreate").length + 1}` }];
      const structId = makeId("block");
      return [{ id: structId, kind: "structure", name: "NodeObject", instanceName: "nodeObjectType", fields: [] }, { id, kind: "objectCreate", typeName: "NodeObject", instanceName: "object1" }];
    }
  }
}
function portRowIndex(port: ConnectorPort): number {
  const key = port.id.split(":").pop() ?? "";
  const indexes: Record<string, number> = { "exec-in": 0, "exec-out": 0, "pointer-out": 1, "value-in": 1, "value-out": 1, "address-in": 2, "struct-out": 1, "struct-in": 1, "condition-in": 1, "condition-out": 2, "arg-0": 1, "left-in": 1, "right-in": 2 };
  return indexes[key] ?? 2;
}
function portPoint(node: ConnectorNode, port: ConnectorPort, zoom: number) { return { x: (node.x + (port.direction === "input" ? 4 : W - 4)) * zoom, y: (node.y + portRowIndex(port) * 27 + 43) * zoom }; }
function cPath(a: { x: number; y: number }, b: { x: number; y: number }) { const mid = (a.x + b.x) / 2; return `M ${a.x} ${a.y} C ${mid} ${a.y}, ${mid} ${b.y}, ${b.x} ${b.y}`; }

export default function ConnectorGraphEditor({ blocks, graph, onBlocksChange, onGraphChange, onNotice, readOnly = false }: Props) {
  const [zoom, setZoom] = useState(1); const [search, setSearch] = useState(""); const [dragWire, setDragWire] = useState<{ from: Hit; x: number; y: number } | null>(null);
  const [dragNode, setDragNode] = useState<{ id: string; startX: number; startY: number; x: number; y: number } | null>(null);
  const blocksRef = useRef(blocks); const graphRef = useRef(graph); const callbacks = useRef({ onBlocksChange, onGraphChange, onNotice });
  const undoStack = useRef<Snapshot[]>([]); const redoStack = useRef<Snapshot[]>([]);
  useEffect(() => { blocksRef.current = blocks; graphRef.current = graph; callbacks.current = { onBlocksChange, onGraphChange, onNotice }; }, [blocks, graph, onBlocksChange, onGraphChange, onNotice]);
  const blockByNode = useMemo(() => new Map(graph.nodes.map((node) => [node.id, blocks.find((block) => block.id === node.blockId)!])), [blocks, graph.nodes]);
  const filteredKinds = NODE_KINDS.filter((kind) => NODE_LABELS[kind].toLowerCase().includes(search.trim().toLowerCase()));

  const commit = (nextBlocks: CodeBlock[], nextGraph: ConnectorGraph) => {
    undoStack.current.push({ blocks: blocksRef.current, graph: graphRef.current }); if (undoStack.current.length > 60) undoStack.current.shift(); redoStack.current = [];
    const canonical = syncConnectorGraph(nextBlocks, nextGraph); blocksRef.current = nextBlocks; graphRef.current = canonical;
    callbacks.current.onBlocksChange(nextBlocks); callbacks.current.onGraphChange(canonical);
  };
  const undo = () => { const previous = undoStack.current.pop(); if (!previous) return; redoStack.current.push({ blocks: blocksRef.current, graph: graphRef.current }); blocksRef.current = previous.blocks; graphRef.current = syncConnectorGraph(previous.blocks, previous.graph); callbacks.current.onBlocksChange(previous.blocks); callbacks.current.onGraphChange(graphRef.current); };
  const redo = () => { const next = redoStack.current.pop(); if (!next) return; undoStack.current.push({ blocks: blocksRef.current, graph: graphRef.current }); blocksRef.current = next.blocks; graphRef.current = syncConnectorGraph(next.blocks, next.graph); callbacks.current.onBlocksChange(next.blocks); callbacks.current.onGraphChange(graphRef.current); };

  const hitPort = (x: number, y: number): Hit | null => {
    const g = graphRef.current; const bs = blocksRef.current;
    for (const node of g.nodes) {
      const block = bs.find((item) => item.id === node.blockId); if (!block) continue;
      for (const port of portsForBlock(block, node.id, bs)) {
        const point = portPoint(node, port, zoom); if (Math.hypot(point.x - x, point.y - y) <= 19 * zoom) return { node, port, x: point.x, y: point.y };
      }
    }
    return null;
  };
  const hitHeader = (x: number, y: number) => graphRef.current.nodes.find((node) => x >= node.x * zoom && x <= (node.x + W) * zoom && y >= node.y * zoom && y <= (node.y + 38) * zoom);
  const gestureState = useRef<{ type: "wire"; hit: Hit } | { type: "node"; node: ConnectorNode; x: number; y: number; lastX: number; lastY: number } | null>(null);

  const connect = (from: Hit, to: Hit) => {
    if (readOnly) { callbacks.current.onNotice("사용자 정의 C 코드가 보존 중이므로 그래프 연결은 잠겨 있습니다."); return; }
    let source = from; let target = to;
    if (source.port.direction === "input" && target.port.direction === "output") [source, target] = [target, source];
    const g = graphRef.current; const bs = blocksRef.current;
    const checked = validateConnectorLink(g, bs, { nodeId: source.node.id, portId: source.port.id }, { nodeId: target.node.id, portId: target.port.id });
    if (!checked.ok) { callbacks.current.onNotice(checked.reason); return; }
    if (checked.connector === "execution") {
      const nextBlocks = reorderBlocksForExecution(bs, source.node.blockId, target.node.blockId);
      commit(nextBlocks, syncConnectorGraph(nextBlocks, g)); callbacks.current.onNotice("실행 연결을 적용하고 블록 실행 순서를 갱신했습니다."); return;
    }
    const nextLink = makeConnectorLink({ nodeId: source.node.id, portId: source.port.id }, { nodeId: target.node.id, portId: target.port.id }, checked.connector);
    const pruned = g.links.filter((item) => !(item.toNodeId === target.node.id && item.toPortId === target.port.id));
    const tempGraph = { ...g, links: [...pruned, nextLink] };
    const nextBlocks = applyConnectorLink(bs, tempGraph, nextLink);
    commit(nextBlocks, tempGraph);
    callbacks.current.onNotice(`${checked.connector} 연결을 적용했습니다. 공유 블록 데이터와 C 생성 결과가 갱신됩니다.`);
  };
  const disconnect = (item: ConnectorLink) => {
    if (readOnly) { callbacks.current.onNotice("사용자 정의 C 코드가 보존 중이므로 그래프 연결은 잠겨 있습니다."); return; }
    if (item.connector === "execution") return;
    const g = graphRef.current; const bs = blocksRef.current;
    const targetNode = g.nodes.find((node) => node.id === item.toNodeId); const targetBlock = targetNode && bs.find((block) => block.id === targetNode.blockId);
    let nextBlocks = bs;
    if (targetBlock?.kind === "repeat" && item.connector === "condition") nextBlocks = bs.map((block) => block.id === targetBlock.id ? { ...targetBlock, condition: undefined } : block);
    if (targetBlock?.kind === "fieldAccess" && item.connector === "struct") nextBlocks = bs.map((block) => block.id === targetBlock.id ? { ...targetBlock, instanceName: "" } : block);
    const sourceNode = g.nodes.find((node) => node.id === item.fromNodeId); const sourceBlock = sourceNode && bs.find((block) => block.id === sourceNode.blockId);
    if (sourceBlock?.kind === "pointer" && item.connector === "pointer") nextBlocks = bs.map((block) => block.id === sourceBlock.id ? { ...sourceBlock, target: null, targetId: undefined } : block);
    const nextGraph = { ...g, links: g.links.filter((edge) => edge.id !== item.id) };
    commit(nextBlocks, nextGraph); callbacks.current.onNotice("연결을 해제했습니다.");
  };
  const addNode = (kind: ConnectorNodeKind) => {
    if (readOnly) { onNotice("사용자 정의 C 코드가 있어 그래프 편집을 잠갔습니다. 코드를 보존하기 위해 노드 추가를 차단했습니다."); return; }
    const added = createGraphBlock(kind, blocksRef.current); const nextBlocks = [...blocksRef.current, ...added];
    const nextGraph = syncConnectorGraph(nextBlocks, graphRef.current);
    const node = nextGraph.nodes.find((item) => item.blockId === added[added.length - 1].id);
    if (node) { node.x = 90 + (nextGraph.nodes.length % 4) * 300; node.y = 90 + Math.floor(nextGraph.nodes.length / 4) * 210; }
    commit(nextBlocks, nextGraph); onNotice(`${NODE_LABELS[kind]} 노드를 추가했습니다. C 생성 가능한 공유 IR에 포함됐습니다.`);
  };
  const setPointerNull = (node: ConnectorNode) => {
    if (readOnly) { onNotice("사용자 정의 C 코드가 보존 중이므로 그래프 편집은 잠겨 있습니다."); return; }
    const block = blocksRef.current.find((item) => item.id === node.blockId); if (block?.kind !== "pointer") return;
    const nextBlocks = blocksRef.current.map((item) => item.id === block.id ? { ...block, target: null, targetId: undefined } : item);
    commit(nextBlocks, syncConnectorGraph(nextBlocks, graphRef.current)); onNotice(`${block.name}을(를) NULL로 지정했습니다.`);
  };
  const responderHandlers = {
    onStartShouldSetResponder: (event: any) => { const x = event.nativeEvent.locationX; const y = event.nativeEvent.locationY; return Boolean(hitPort(x, y) || hitHeader(x, y)); },
    onMoveShouldSetResponder: () => Boolean(gestureState.current),
    onResponderGrant: (event: any) => {
      const x = event.nativeEvent.locationX; const y = event.nativeEvent.locationY; const hit = hitPort(x, y);
      if (hit?.port.direction === "output") { gestureState.current = { type: "wire", hit }; setDragWire({ from: hit, x, y }); return; }
      const node = hitHeader(x, y);
      if (node) { gestureState.current = { type: "node", node, x: node.x, y: node.y, lastX: x, lastY: y }; setDragNode({ id: node.id, startX: x, startY: y, x: node.x, y: node.y }); }
    },
    onResponderMove: (event: any) => {
      const gesture = gestureState.current; const x = event.nativeEvent.locationX; const y = event.nativeEvent.locationY;
      if (gesture?.type === "wire") setDragWire({ from: gesture.hit, x, y });
      if (gesture?.type === "node") { gesture.x = Math.max(0, gesture.x + (x - gesture.lastX) / zoom); gesture.y = Math.max(0, gesture.y + (y - gesture.lastY) / zoom); gesture.lastX = x; gesture.lastY = y; setDragNode({ id: gesture.node.id, startX: gesture.node.x, startY: gesture.node.y, x: gesture.x, y: gesture.y }); }
    },
    onResponderRelease: (event: any) => {
      const gesture = gestureState.current; const x = event.nativeEvent.locationX; const y = event.nativeEvent.locationY;
      if (gesture?.type === "wire") { const target = hitPort(x, y); if (target) connect(gesture.hit, target); else onNotice("포트에 놓지 않아 연결을 취소했습니다."); }
      if (gesture?.type === "node") { const nextGraph = { ...graphRef.current, nodes: graphRef.current.nodes.map((node) => node.id === gesture.node.id ? { ...node, x: gesture.x, y: gesture.y } : node) }; commit(blocksRef.current, nextGraph); }
      gestureState.current = null; setDragWire(null); setDragNode(null);
    },
    onResponderTerminate: () => { gestureState.current = null; setDragWire(null); setDragNode(null); },
  };

  const nodePorts = (node: ConnectorNode) => { const block = blockByNode.get(node.id); return block ? portsForBlock(block, node.id, blocks) : []; };
  const getPoint = (nodeId: string, portId: string) => { const node = graph.nodes.find((entry) => entry.id === nodeId); const port = node && nodePorts(node).find((entry) => entry.id === portId); return node && port ? portPoint(node, port, zoom) : null; };
  const canvasWidth = Math.max(900, BASE_W * zoom); const canvasHeight = Math.max(660, BASE_H * zoom);

  return <View style={styles.root}>
    <View style={styles.toolbar}>
      <TextInput value={search} onChangeText={setSearch} placeholder="노드 검색" style={styles.search} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.addKinds}>{filteredKinds.map((kind) => <Pressable key={kind} disabled={readOnly} onPress={() => addNode(kind)} style={[styles.addButton, readOnly && styles.disabled]}><Text style={styles.addText}>＋ {NODE_LABELS[kind]}</Text></Pressable>)}</ScrollView>
      <Pressable onPress={undo} style={styles.tool}><Text style={styles.toolText}>↶</Text></Pressable><Pressable onPress={redo} style={styles.tool}><Text style={styles.toolText}>↷</Text></Pressable>
      <Pressable onPress={() => setZoom((value) => Math.max(0.5, Math.round((value - 0.1) * 10) / 10))} style={styles.tool}><Text style={styles.toolText}>−</Text></Pressable><Text style={styles.zoom}>{Math.round(zoom * 100)}%</Text><Pressable onPress={() => setZoom((value) => Math.min(1.5, Math.round((value + 0.1) * 10) / 10))} style={styles.tool}><Text style={styles.toolText}>＋</Text></Pressable>
    </View>
    <View style={styles.legend}>{Object.entries(CONNECTOR_COLORS).map(([type, color]) => <View key={type} style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: color }]} /><Text style={styles.legendText}>{({ execution: "실행", data: "데이터", pointer: "포인터", struct: "구조체", condition: "조건" } as any)[type]}</Text></View>)}<Text style={styles.hint}>포트에서 드래그해 연결 · 노드 상단을 끌어 이동 · 선을 눌러 연결 해제</Text></View>
    {readOnly && <Text style={styles.readOnly}>사용자 정의 C 초안이 보존 중입니다. 임의의 그래프 변환을 막기 위해 편집을 잠갔습니다.</Text>}
    <ScrollView horizontal nestedScrollEnabled style={styles.horizontal} contentContainerStyle={{ minWidth: canvasWidth }}>
      <ScrollView nestedScrollEnabled style={styles.vertical} contentContainerStyle={{ width: canvasWidth, height: canvasHeight }}>
        <View style={[styles.canvas, { width: canvasWidth, height: canvasHeight }]} {...responderHandlers}>
          <Svg pointerEvents="box-none" width={canvasWidth} height={canvasHeight} style={StyleSheet.absoluteFill}>
            {graph.links.map((link) => { const a = getPoint(link.fromNodeId, link.fromPortId); const b = getPoint(link.toNodeId, link.toPortId); if (!a || !b) return null; return <Path key={link.id} d={cPath(a, b)} stroke={CONNECTOR_COLORS[link.connector]} strokeWidth={3 * zoom} fill="none" strokeLinecap="round" onPress={() => disconnect(link)} />; })}
            {dragWire && <Path d={cPath(dragWire.from, { x: dragWire.x, y: dragWire.y })} stroke={CONNECTOR_COLORS[dragWire.from.port.connector]} strokeWidth={2 * zoom} strokeDasharray="7 5" fill="none" />}
          </Svg>
          {graph.nodes.map((node) => {
            const block = blockByNode.get(node.id); if (!block) return null;
            const moving = dragNode?.id === node.id; const x = (moving ? dragNode!.x : node.x) * zoom; const y = (moving ? dragNode!.y : node.y) * zoom; const ports = nodePorts(node);
            return <View key={node.id} style={[styles.node, { left: x, top: y, width: W * zoom, height: H * zoom, borderColor: block.kind === "pointer" ? CONNECTOR_COLORS.pointer : block.kind === "structure" || block.kind === "objectCreate" ? CONNECTOR_COLORS.struct : "#BDC5D1" }]} pointerEvents="box-none">
              <View style={[styles.nodeHeader, { height: 37 * zoom, backgroundColor: block.kind === "pointer" ? "#E33445" : block.kind === "structure" || block.kind === "objectCreate" ? "#7950C7" : "#414856", paddingHorizontal: 10 * zoom }]} pointerEvents="none"><Text numberOfLines={1} style={[styles.nodeTitle, { fontSize: 12 * zoom }]}>{graphNodeLabel(node, blocks)}</Text></View>
              <View style={styles.nodeBody} pointerEvents="none"><Text numberOfLines={2} style={[styles.nodeKind, { fontSize: 10 * zoom }]}>{NODE_LABELS[node.kind]}</Text>{ports.filter((item) => item.connector !== "execution").map((item) => <View key={item.id} style={[styles.portLabel, { top: (portRowIndex(item) * 27 + 37) * zoom, left: item.direction === "input" ? 14 * zoom : undefined, right: item.direction === "output" ? 14 * zoom : undefined }]}><Text style={[styles.portText, { color: CONNECTOR_COLORS[item.connector], fontSize: 9 * zoom }]}>{item.name}</Text></View>)}</View>
              {ports.map((item) => { const point = portPoint(node, item, zoom); const localY = point.y - y - 7 * zoom; return <View key={item.id} style={[styles.portDot, { left: item.direction === "input" ? -6 * zoom : undefined, right: item.direction === "output" ? -6 * zoom : undefined, top: localY, width: 14 * zoom, height: 14 * zoom, backgroundColor: CONNECTOR_COLORS[item.connector], borderRadius: item.connector === "execution" || item.connector === "struct" ? 2 * zoom : 9 * zoom, transform: item.connector === "condition" ? [{ rotate: "45deg" }] : [] }]} pointerEvents="none" />; })}
              {block.kind === "pointer" && <Pressable onPress={() => setPointerNull(node)} style={[styles.nullButton, { bottom: 4 * zoom, right: 5 * zoom }]}><Text style={styles.nullText}>NULL</Text></Pressable>}
            </View>;
          })}
        </View>
      </ScrollView>
    </ScrollView>
    <View style={styles.footer}><Text style={styles.footerText}>{graph.nodes.length} 노드 · {graph.links.length} 연결 · 데이터/포인터/구조체/조건 연결은 공유 블록 IR 및 C 코드에 반영됩니다.</Text></View>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#EDF0F4", minHeight: 360 },
  toolbar: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderColor: "#D9DCE3" },
  search: { width: 130, height: 32, borderWidth: 1, borderColor: "#D9DCE3", paddingHorizontal: 8, fontSize: 12, backgroundColor: "#F7F8FA" }, addKinds: { flexGrow: 1, maxWidth: 520 }, addButton: { height: 30, paddingHorizontal: 8, justifyContent: "center", borderRightWidth: 1, borderColor: "#E3E6EB" }, disabled: { opacity: 0.45 }, addText: { fontSize: 11, color: "#303643", fontWeight: "600" }, tool: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#D9DCE3", backgroundColor: "#F7F8FA" }, toolText: { fontSize: 18, color: "#303643" }, zoom: { width: 40, textAlign: "center", fontSize: 10, color: "#5A6270" },
  legend: { minHeight: 30, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12, paddingHorizontal: 10, backgroundColor: "#F8F9FB", borderBottomWidth: 1, borderColor: "#D9DCE3" }, legendItem: { flexDirection: "row", alignItems: "center", gap: 4 }, legendDot: { width: 8, height: 8, borderRadius: 4 }, legendText: { fontSize: 10, color: "#535A66" }, hint: { fontSize: 10, color: "#777F8A", marginLeft: 8 }, readOnly: { padding: 8, backgroundColor: "#FFF4E5", color: "#795400", fontSize: 11 },
  horizontal: { flex: 1 }, vertical: { flex: 1 }, canvas: { backgroundColor: "#F5F6F8", overflow: "hidden", position: "relative" },
  node: { position: "absolute", backgroundColor: "#FFFFFF", borderWidth: 1.5, borderRadius: 5, overflow: "visible", shadowColor: "#18202B", shadowOpacity: 0.14, shadowRadius: 3, elevation: 2 }, nodeHeader: { justifyContent: "center", borderTopLeftRadius: 3, borderTopRightRadius: 3 }, nodeTitle: { color: "#FFFFFF", fontWeight: "700" }, nodeBody: { flex: 1, padding: 9 }, nodeKind: { color: "#747C89", fontWeight: "600" }, portLabel: { position: "absolute", height: 20, justifyContent: "center" }, portText: { fontWeight: "600" }, portDot: { position: "absolute", borderWidth: 1.5, borderColor: "#FFFFFF" }, nullButton: { position: "absolute", paddingHorizontal: 6, paddingVertical: 3, backgroundColor: "#FFF0F0", borderRadius: 3 }, nullText: { color: "#CE2636", fontSize: 9, fontWeight: "700" },
  footer: { minHeight: 26, paddingHorizontal: 10, justifyContent: "center", backgroundColor: "#FFFFFF", borderTopWidth: 1, borderColor: "#D9DCE3" }, footerText: { fontSize: 10, color: "#68717F" },
});
