export type BlockKind = "start" | "variable" | "pointer" | "print" | "repeat" | "structure" | "fieldAccess" | "constant" | "function" | "functionCall" | "condition" | "array" | "objectCreate";

export type ConnectorNodeKind = "variable" | "constant" | "function" | "event" | "condition" | "loop" | "structure" | "pointer" | "array" | "functionCall" | "objectCreate";
export type ConnectorType = "execution" | "data" | "pointer" | "struct" | "condition";
export type ConnectorDirection = "input" | "output";

export type ConnectorPort = { id: string; name: string; direction: ConnectorDirection; connector: ConnectorType; valueType?: string };
export type ConnectorNode = { id: string; blockId: string; kind: ConnectorNodeKind; x: number; y: number };
export type ConnectorLink = { id: string; fromNodeId: string; fromPortId: string; toNodeId: string; toPortId: string; connector: ConnectorType };
export type ConnectorGraph = { version: 1; nodes: ConnectorNode[]; links: ConnectorLink[] };
export type ProjectIR = { version: 1; blocks: CodeBlock[]; graph: ConnectorGraph };

export type StructField = {
  id?: string;
  name: string;
  type: string;
  initialValue: string;
  arraySize: number | null;
  isPointer: boolean;
};

export type CodeBlock =
  | { id: string; kind: "start" }
  | { id: string; kind: "variable"; name: string; value: number; valueType?: "int" | "float"; scope?: string; initializer?: string }
  | { id: string; kind: "pointer"; name: string; target: string | null; targetId?: string; pointeeType?: string; scope?: string }
  | { id: string; kind: "print"; text: string; valueExpression?: string }
  | { id: string; kind: "repeat"; count: number; condition?: string }
  | { id: string; kind: "structure"; name: string; fields: (string | StructField)[]; instanceName?: string; scope?: string }
  | { id: string; kind: "fieldAccess"; instanceName: string; fieldName: string; operation: "read" | "write"; value: string }
  | { id: string; kind: "constant"; name: string; valueType: "int" | "float" | "double" | "char" | "bool"; value: string }
  | { id: string; kind: "function"; name: string; returnType: "void" | "int" | "float"; parameters: Array<{ name: string; type: "int" | "float" | "double" | "char" | "bool" }>; returnValue: string }
  | { id: string; kind: "functionCall"; name: string; args: string[] }
  | { id: string; kind: "condition"; name: string; left: string; operator: "==" | "!=" | "<" | ">" | "<=" | ">="; right: string }
  | { id: string; kind: "array"; name: string; elementType: "int" | "float" | "double" | "char" | "bool"; size: number; initialValue: string }
  | { id: string; kind: "objectCreate"; typeName: string; instanceName: string };

export type BlockCategory = "시작" | "변수" | "외형" | "반복";

export type AssetShapeKind = "square" | "circle" | "line" | "diamond";

export type AssetShape = {
  id: string;
  kind: AssetShapeKind;
  color: string;
  x: number;
  y: number;
  size: number;
};

export type SoundAsset = {
  id: string;
  name: string;
  frequency: number;
  duration: number;
};

export type BagItem = {
  id: string;
  name: string;
  kind: "sprite" | "preset";
  color: string;
  shapes: AssetShape[];
  savedAt: string;
};

export type SaveVariable = {
  id: string;
  name: string;
  value: string;
  type: "number" | "text";
};

export const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
