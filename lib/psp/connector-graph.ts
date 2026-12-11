import { normalizeStructField } from "./structures";
import type { CodeBlock, ConnectorGraph, ConnectorLink, ConnectorNode, ConnectorNodeKind, ConnectorPort, ConnectorType } from "./types";
import { makeId } from "./types";
import { compatiblePointerTargets, resolvePointerTarget } from "./pointers";

export const CONNECTOR_COLORS: Record<ConnectorType, string> = {
  execution: "#D6A400",
  data: "#28A9C7",
  pointer: "#E33445",
  struct: "#9767E8",
  condition: "#45A66A",
};

export const NODE_KINDS: ConnectorNodeKind[] = ["variable", "constant", "function", "event", "condition", "loop", "structure", "pointer", "array", "functionCall", "objectCreate"];
export const NODE_LABELS: Record<ConnectorNodeKind, string> = {
  variable: "변수", constant: "상수", function: "함수", event: "이벤트", condition: "조건문", loop: "반복문",
  structure: "구조체", pointer: "포인터", array: "배열", functionCall: "함수 호출", objectCreate: "객체 생성",
};

const nodeIdFor = (blockId: string) => `node:${blockId}`;
const portIdFor = (nodeId: string, key: string) => `${nodeId}:${key}`;
const blockValueType = (block: CodeBlock, blocks: CodeBlock[] = [block]): string => {
  if (block.kind === "variable") return block.valueType ?? "int";
  if (block.kind === "constant") return block.valueType;
  if (block.kind === "array") return `${block.elementType}[]`;
  if (block.kind === "structure") return block.name;
  if (block.kind === "objectCreate") return block.typeName;
  if (block.kind === "fieldAccess") {
    const struct = blocks.find((item) => item.kind === "structure" && (item.instanceName ?? "player") === block.instanceName);
    if (struct?.kind === "structure") return normalizeStructField(struct.fields.find((field) => normalizeStructField(field).name === block.fieldName) ?? "int").type;
  }
  return "int";
};

export function connectorNodeKind(block: CodeBlock): ConnectorNodeKind {
  switch (block.kind) {
    case "start": return "event";
    case "variable": return "variable";
    case "pointer": return "pointer";
    case "print": return "functionCall";
    case "repeat": return "loop";
    case "structure": return "structure";
    case "fieldAccess": return "functionCall";
    case "constant": return "constant";
    case "function": return "function";
    case "functionCall": return "functionCall";
    case "condition": return "condition";
    case "array": return "array";
    case "objectCreate": return "objectCreate";
  }
}

function port(nodeId: string, key: string, name: string, direction: ConnectorPort["direction"], connector: ConnectorType, valueType?: string): ConnectorPort {
  return { id: portIdFor(nodeId, key), name, direction, connector, ...(valueType ? { valueType } : {}) };
}

export function portsForBlock(block: CodeBlock, nodeId = nodeIdFor(block.id), blocks: CodeBlock[] = [block]): ConnectorPort[] {
  const ports: ConnectorPort[] = [];
  const exec = () => { ports.push(port(nodeId, "exec-in", "실행 입력", "input", "execution"), port(nodeId, "exec-out", "실행 출력", "output", "execution")); };
  const valueType = blockValueType(block, blocks);
  switch (block.kind) {
    case "start": ports.push(port(nodeId, "exec-out", "실행", "output", "execution")); break;
    case "variable": exec(); ports.push(port(nodeId, "value-in", "초기값", "input", "data", valueType), port(nodeId, "value-out", "값", "output", "data", valueType), port(nodeId, "address-in", "주소 대상", "input", "pointer", valueType)); break;
    case "pointer": exec(); ports.push(port(nodeId, "pointer-out", "참조 대상", "output", "pointer", block.pointeeType ?? "int")); break;
    case "print": exec(); ports.push(port(nodeId, "value-in", "문자열", "input", "data", "char[]")); break;
    case "repeat": exec(); ports.push(port(nodeId, "condition-in", "조건", "input", "condition", "bool")); break;
    case "structure": exec(); ports.push(port(nodeId, "struct-out", "구조체 값", "output", "struct", block.name), port(nodeId, "address-in", "주소 대상", "input", "pointer", block.name)); break;
    case "fieldAccess": {
      exec();
      const owner = blocks.find((candidate) => (candidate.kind === "structure" && (candidate.instanceName ?? "player") === block.instanceName) || (candidate.kind === "objectCreate" && candidate.instanceName === block.instanceName));
      const ownerType = owner?.kind === "structure" ? owner.name : owner?.kind === "objectCreate" ? owner.typeName : "*";
      const definition = blocks.find((candidate) => candidate.kind === "structure" && candidate.name === ownerType);
      const field = definition?.kind === "structure" ? definition.fields.map((item) => normalizeStructField(item)).find((item) => item.name === block.fieldName) : undefined;
      const fieldType = field ? `${field.type}${field.isPointer ? "*" : ""}${field.arraySize ? "[]" : ""}` : "int";
      ports.push(port(nodeId, "struct-in", "대상 구조체", "input", "struct", ownerType));
      if (block.operation === "write") ports.push(port(nodeId, "value-in", "필드 값", "input", "data", fieldType));
      else ports.push(port(nodeId, "value-out", "필드 값", "output", "data", fieldType));
      break;
    }
    case "constant": exec(); ports.push(port(nodeId, "value-out", "상수 값", "output", "data", block.valueType)); break;
    case "function": break;
    case "functionCall": exec(); ports.push(port(nodeId, "arg-0", "인수 1", "input", "data", "*")); break;
    case "condition": exec(); ports.push(port(nodeId, "left-in", "왼쪽 값", "input", "data", "*"), port(nodeId, "right-in", "오른쪽 값", "input", "data", "*"), port(nodeId, "condition-out", "참/거짓", "output", "condition", "bool")); break;
    case "array": exec(); ports.push(port(nodeId, "value-in", "초기값", "input", "data", block.elementType), port(nodeId, "value-out", "배열 값", "output", "data", `${block.elementType}[]`)); break;
    case "objectCreate": exec(); ports.push(port(nodeId, "address-in", "주소 대상", "input", "pointer", block.typeName), port(nodeId, "struct-in", "구조체 타입", "input", "struct", block.typeName), port(nodeId, "struct-out", "객체", "output", "struct", block.typeName)); break;
  }
  return ports;
}

export function graphNodeLabel(node: ConnectorNode, blocks: CodeBlock[]): string {
  const block = blocks.find((item) => item.id === node.blockId);
  if (!block) return NODE_LABELS[node.kind];
  switch (block.kind) {
    case "start": return "게임 시작 이벤트";
    case "variable": return `${block.valueType ?? "int"} ${block.name}`;
    case "pointer": return `${block.pointeeType ?? "int"}* ${block.name} → ${block.target ?? "NULL"}`;
    case "print": return "화면 출력 함수";
    case "repeat": return `${block.count}회 반복${block.condition ? ` · ${block.condition}` : ""}`;
    case "structure": return `${block.name} · ${block.instanceName ?? "player"}`;
    case "fieldAccess": return `${block.instanceName}.${block.fieldName}`;
    case "constant": return `const ${block.valueType} ${block.name} = ${block.value}`;
    case "function": return `${block.returnType} ${block.name}()`;
    case "functionCall": return `${block.name}(${block.args.join(", ")})`;
    case "condition": return `${block.name}: ${block.left} ${block.operator} ${block.right}`;
    case "array": return `${block.elementType} ${block.name}[${block.size}]`;
    case "objectCreate": return `${block.typeName} ${block.instanceName} 생성`;
  }
}

function link(from: ConnectorNode, fromPort: ConnectorPort, to: ConnectorNode, toPort: ConnectorPort, connector: ConnectorType, id: string): ConnectorLink {
  return { id, fromNodeId: from.id, fromPortId: fromPort.id, toNodeId: to.id, toPortId: toPort.id, connector };
}

export function syncConnectorGraph(blocks: CodeBlock[], previous?: ConnectorGraph | null): ConnectorGraph {
  const previousNodes = new Map((previous?.nodes ?? []).map((node) => [node.id, node]));
  const nodes: ConnectorNode[] = blocks.map((block, index) => {
    const id = nodeIdFor(block.id);
    const saved = previousNodes.get(id);
    return { id, blockId: block.id, kind: connectorNodeKind(block), x: saved?.x ?? 70 + (index % 3) * 290, y: saved?.y ?? 70 + Math.floor(index / 3) * 210 };
  });
  const nodeMap = new Map(nodes.map((node) => [node.blockId, node]));
  const portMaps = new Map(blocks.map((block) => {
    const node = nodeMap.get(block.id)!;
    return [block.id, portsForBlock(block, node.id, blocks)];
  }));
  const byPort = (blockId: string, key: string) => portMaps.get(blockId)?.find((item) => item.id.endsWith(`:${key}`));
  const links: ConnectorLink[] = [];
  // Keep data relationships created in the graph; all other semantic links are derived from the shared blocks.
  for (const saved of previous?.links ?? []) {
    if (saved.connector !== "data") continue;
    const from = nodes.find((node) => node.id === saved.fromNodeId);
    const to = nodes.find((node) => node.id === saved.toNodeId);
    if (!from || !to) continue;
    const fromPort = portMaps.get(from.blockId)?.find((item) => item.id === saved.fromPortId);
    const toPort = portMaps.get(to.blockId)?.find((item) => item.id === saved.toPortId);
    const fromType = fromPort?.valueType ?? "*"; const toType = toPort?.valueType ?? "*";
    if (fromPort && toPort && fromPort.connector === "data" && toPort.connector === "data" && (fromType === "*" || toType === "*" || fromType === toType)) links.push(saved);
  }
  // Block order is the executable sequence. Reflect it as explicit execution wires.
  const flowBlocks = blocks.filter((block) => byPort(block.id, "exec-out") && byPort(block.id, "exec-in"));
  const event = blocks.find((block) => block.kind === "start");
  if (event && flowBlocks.length) {
    const from = nodeMap.get(event.id)!; const to = nodeMap.get(flowBlocks[0].id)!;
    links.push(link(from, byPort(event.id, "exec-out")!, to, byPort(flowBlocks[0].id, "exec-in")!, "execution", `exec:${event.id}:${flowBlocks[0].id}`));
  }
  for (let i = 1; i < flowBlocks.length; i++) {
    const before = flowBlocks[i - 1]; const after = flowBlocks[i];
    const from = nodeMap.get(before.id)!; const to = nodeMap.get(after.id)!;
    links.push(link(from, byPort(before.id, "exec-out")!, to, byPort(after.id, "exec-in")!, "execution", `exec:${before.id}:${after.id}`));
  }
  for (const block of blocks) {
    const sourceNode = nodeMap.get(block.id)!;
    if (block.kind === "pointer" && block.target !== null) {
      const target = resolvePointerTarget(block, blocks);
      if (target) {
        const targetNode = nodeMap.get(target.id);
        const sourcePort = byPort(block.id, "pointer-out");
        const targetPort = byPort(target.id, "address-in");
        if (targetNode && sourcePort && targetPort && sourcePort.valueType === targetPort.valueType) links.push(link(sourceNode, sourcePort, targetNode, targetPort, "pointer", `pointer:${block.id}`));
      }
    }
    if (block.kind === "fieldAccess") {
      const structure = blocks.find((item) => (item.kind === "structure" && (item.instanceName ?? "player") === block.instanceName) || (item.kind === "objectCreate" && item.instanceName === block.instanceName));
      const targetNode = structure ? nodeMap.get(structure.id) : undefined;
      const sourcePort = structure ? byPort(structure.id, "struct-out") : undefined;
      const targetPort = byPort(block.id, "struct-in");
      if (targetNode && sourcePort && targetPort) links.push(link(targetNode, sourcePort, sourceNode, targetPort, "struct", `struct:${structure!.id}:${block.id}`));
    }
    if (block.kind === "objectCreate") {
      const structure = blocks.find((item) => item.kind === "structure" && item.name === block.typeName);
      const sourceNode = structure ? nodeMap.get(structure.id) : undefined;
      const sourcePort = structure ? byPort(structure.id, "struct-out") : undefined;
      const targetPort = byPort(block.id, "struct-in");
      if (sourceNode && sourcePort && targetPort) links.push(link(sourceNode, sourcePort, nodeMap.get(block.id)!, targetPort, "struct", `struct:${structure!.id}:${block.id}`));
    }
    if (block.kind === "repeat" && block.condition) {
      const condition = blocks.find((item) => item.kind === "condition" && item.name === block.condition);
      const targetPort = byPort(block.id, "condition-in");
      const sourcePort = condition ? byPort(condition.id, "condition-out") : undefined;
      const conditionNode = condition ? nodeMap.get(condition.id) : undefined;
      if (conditionNode && sourcePort && targetPort) links.push(link(conditionNode, sourcePort, sourceNode, targetPort, "condition", `condition:${conditionNode.blockId}:${block.id}`));
    }
  }
  return { version: 1, nodes, links };
}

export function findGraphPort(graph: ConnectorGraph, blocks: CodeBlock[], nodeId: string, portId: string): ConnectorPort | undefined {
  const node = graph.nodes.find((item) => item.id === nodeId);
  const block = node && blocks.find((item) => item.id === node.blockId);
  return node && block ? portsForBlock(block, node.id, blocks).find((item) => item.id === portId) : undefined;
}

export function validateConnectorLink(graph: ConnectorGraph, blocks: CodeBlock[], source: { nodeId: string; portId: string }, target: { nodeId: string; portId: string }): { ok: true; sourcePort: ConnectorPort; targetPort: ConnectorPort; connector: ConnectorType } | { ok: false; reason: string } {
  const sourcePort = findGraphPort(graph, blocks, source.nodeId, source.portId);
  const targetPort = findGraphPort(graph, blocks, target.nodeId, target.portId);
  if (!sourcePort || !targetPort) return { ok: false, reason: "연결 포트를 찾을 수 없습니다." };
  if (sourcePort.direction !== "output" || targetPort.direction !== "input") return { ok: false, reason: "출력 포트에서 입력 포트 방향으로 연결해야 합니다." };
  if (sourcePort.connector !== targetPort.connector) return { ok: false, reason: `${sourcePort.connector}와 ${targetPort.connector} 포트는 서로 연결할 수 없습니다.` };
  const a = sourcePort.valueType ?? "*"; const b = targetPort.valueType ?? "*";
  if (a !== "*" && b !== "*" && a !== b) return { ok: false, reason: `타입이 맞지 않습니다: ${a} → ${b}.` };
  if (sourcePort.connector === "pointer") {
    const sourceBlock = nodeBlock(graph, source.nodeId, blocks);
    const targetNode = graph.nodes.find((node) => node.id === target.nodeId);
    const targetBlock = targetNode && blocks.find((block) => block.id === targetNode.blockId);
    if (!sourceBlock || sourceBlock.kind !== "pointer" || !targetBlock || !compatibleConnectorTarget("pointer", targetBlock, sourcePort.valueType)) return { ok: false, reason: "포인터는 같은 타입의 변수·구조체 객체에만 연결할 수 있습니다." };
    const targetId = targetBlock.id;
    if (!compatiblePointerTargets(sourceBlock, blocks).some((candidate) => candidate.id === targetId)) return { ok: false, reason: "대상 타입이 맞지 않거나 스코프/수명이 포인터 범위와 호환되지 않습니다." };
  }
  if (sourcePort.connector === "struct") {
    const sourceBlock = nodeBlock(graph, source.nodeId, blocks);
    const targetBlock = nodeBlock(graph, target.nodeId, blocks);
    const allowed = sourceBlock?.kind === "structure" && (targetBlock?.kind === "fieldAccess" || targetBlock?.kind === "objectCreate") || sourceBlock?.kind === "objectCreate" && targetBlock?.kind === "fieldAccess";
    if (!allowed) return { ok: false, reason: "구조체 연결은 구조체 정의→객체 생성 또는 구조체/객체→필드 접근에만 사용할 수 있습니다." };
  }
  const already = graph.links.find((item) => item.fromNodeId === source.nodeId && item.fromPortId === source.portId && item.toNodeId === target.nodeId && item.toPortId === target.portId);
  if (already) return { ok: false, reason: "이 포트는 이미 연결되어 있습니다." };
  return { ok: true, sourcePort, targetPort, connector: sourcePort.connector };
}

export function makeConnectorLink(source: { nodeId: string; portId: string }, target: { nodeId: string; portId: string }, connector: ConnectorType): ConnectorLink {
  return { id: makeId("wire"), fromNodeId: source.nodeId, fromPortId: source.portId, toNodeId: target.nodeId, toPortId: target.portId, connector };
}

export function nodeBlock(graph: ConnectorGraph, nodeId: string, blocks: CodeBlock[]): CodeBlock | undefined {
  const node = graph.nodes.find((item) => item.id === nodeId);
  return node && blocks.find((item) => item.id === node.blockId);
}

export function compatibleConnectorTarget(connector: ConnectorType, targetBlock: CodeBlock, valueType?: string): boolean {
  if (connector === "pointer") return (targetBlock.kind === "variable" && (targetBlock.valueType ?? "int") === valueType) || (targetBlock.kind === "structure" && targetBlock.name === valueType) || (targetBlock.kind === "objectCreate" && targetBlock.typeName === valueType);
  if (connector === "struct") return targetBlock.kind === "fieldAccess" || targetBlock.kind === "objectCreate";
  if (connector === "condition") return targetBlock.kind === "repeat";
  return true;
}


function safeGraphExpression(value: string): string {
  const text = value.trim();
  if (/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/.test(text) || /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text) || /^(?:NULL|true|false)$/.test(text) || /^'(?:\\.|[^'\\])'$/.test(text) || /^"(?:\\.|[^"\\])*"$/.test(text)) return text;
  return "0";
}

function graphValueExpression(block: CodeBlock): string | null {
  if (block.kind === "variable") return block.name;
  if (block.kind === "constant") return block.valueType === "char" ? `'${block.value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").slice(0, 1)}'` : safeGraphExpression(block.value);
  if (block.kind === "array") return block.name;
  if (block.kind === "objectCreate") return block.instanceName;
  if (block.kind === "fieldAccess" && block.operation === "read") return `${block.instanceName}.${block.fieldName}`;
  return null;
}

export function applyConnectorLink(blocks: CodeBlock[], graph: ConnectorGraph, item: ConnectorLink): CodeBlock[] {
  const sourceNode = graph.nodes.find((node) => node.id === item.fromNodeId);
  const targetNode = graph.nodes.find((node) => node.id === item.toNodeId);
  const source = sourceNode && blocks.find((block) => block.id === sourceNode.blockId);
  const target = targetNode && blocks.find((block) => block.id === targetNode.blockId);
  if (!source || !target) return blocks;
  const next = blocks.map((block) => ({ ...block })) as CodeBlock[];
  const replace = (changed: CodeBlock) => next.map((block) => block.id === changed.id ? changed : block);
  if (item.connector === "pointer" && source.kind === "pointer") {
    if (target.kind === "variable") return replace({ ...source, target: target.name, targetId: target.id });
    if (target.kind === "structure") return replace({ ...source, target: target.instanceName ?? "player", targetId: target.id });
    if (target.kind === "objectCreate") return replace({ ...source, target: target.instanceName, targetId: target.id, pointeeType: target.typeName });
  }
  if (item.connector === "struct") {
    if (target.kind === "fieldAccess") {
      const instanceName = source.kind === "structure" ? (source.instanceName ?? "player") : source.kind === "objectCreate" ? source.instanceName : null;
      if (instanceName) return replace({ ...target, instanceName });
    }
    if (target.kind === "objectCreate" && source.kind === "structure") return replace({ ...target, typeName: source.name });
  }
  if (item.connector === "condition" && source.kind === "condition" && target.kind === "repeat") return replace({ ...target, condition: source.name });
  if (item.connector === "data") {
    const value = graphValueExpression(source);
    if (value === null) return blocks;
    const targetKey = item.toPortId.split(":").at(-1);
    if (target.kind === "variable" && targetKey === "value-in") {
      const literal = source.kind === "constant" ? safeGraphExpression(source.value) : value;
      const numeric = Number(literal);
      return replace({ ...target, ...(Number.isFinite(numeric) ? { value: numeric } : {}), initializer: safeGraphExpression(literal) });
    }
    if (target.kind === "functionCall" && targetKey === "arg-0") return replace({ ...target, args: [value, ...target.args.slice(1)] });
    if (target.kind === "print" && targetKey === "value-in") return replace({ ...target, valueExpression: value });
    if (target.kind === "array" && targetKey === "value-in") return replace({ ...target, initialValue: value });
    if (target.kind === "condition") {
      if (targetKey === "left-in") return replace({ ...target, left: value });
      if (targetKey === "right-in") return replace({ ...target, right: value });
    }
    if (target.kind === "fieldAccess" && targetKey === "value-in") return replace({ ...target, value });
  }
  return blocks;
}

export function reorderBlocksForExecution(blocks: CodeBlock[], fromBlockId: string, toBlockId: string): CodeBlock[] {
  const sourceIndex = blocks.findIndex((block) => block.id === fromBlockId);
  const targetIndex = blocks.findIndex((block) => block.id === toBlockId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return blocks;
  const next = [...blocks];
  const [source] = next.splice(sourceIndex, 1);
  const adjustedTarget = next.findIndex((block) => block.id === toBlockId);
  next.splice(adjustedTarget, 0, source);
  return next;
}
