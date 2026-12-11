export type BlockKind = "start" | "variable" | "pointer" | "print" | "repeat" | "structure";

export type CodeBlock =
  | { id: string; kind: "start" }
  | { id: string; kind: "variable"; name: string; value: number }
  | { id: string; kind: "pointer"; name: string; target: string }
  | { id: string; kind: "print"; text: string }
  | { id: string; kind: "repeat"; count: number }
  | { id: string; kind: "structure"; name: string; fields: string[] };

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
