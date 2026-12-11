import type { BlockCategory, BlockKind, CodeBlock } from "./types";
import { makeId } from "./types";
import { fieldLabel } from "./structures";

export type BlockMeta = {
  kind: BlockKind;
  category: BlockCategory;
  title: string;
  color: string;
  description: string;
};

export const BLOCK_COLORS = {
  start: "#FFD500",
  variable: "#F05A68",
  pointer: "#F05A68",
  print: "#9966FF",
  repeat: "#FFAB19",
  structure: "#FF8C1A",
  fieldAccess: "#E07A24",
} as const;

export const BLOCK_CATALOG: BlockMeta[] = [
  { kind: "start", category: "시작", title: "시작하기", color: BLOCK_COLORS.start, description: "홈브루 프로그램을 시작해요." },
  { kind: "variable", category: "변수", title: "변수 초기화", color: BLOCK_COLORS.variable, description: "숫자를 담을 C 변수를 만들어요." },
  { kind: "pointer", category: "변수", title: "포인터 연결", color: BLOCK_COLORS.pointer, description: "변수의 주소를 가리키는 포인터예요." },
  { kind: "print", category: "외형", title: "화면에 말하기", color: BLOCK_COLORS.print, description: "PSP 화면에 문장을 출력해요." },
  { kind: "repeat", category: "반복", title: "반복하기", color: BLOCK_COLORS.repeat, description: "정해진 횟수만큼 코드를 반복해요." },
  { kind: "structure", category: "변수", title: "구조체 컨테이너", color: BLOCK_COLORS.structure, description: "타입이 있는 필드를 담는 C 구조체를 만들어요." },
  { kind: "fieldAccess", category: "변수", title: "구조체 필드 사용", color: BLOCK_COLORS.fieldAccess, description: "구조체 변수를 읽거나 필드 값을 바꿔요." },
];

export const CATEGORIES: BlockCategory[] = ["시작", "변수", "외형", "반복"];

export function makeStarterBlocks(): CodeBlock[] {
  return [
    { id: "block-start", kind: "start" },
    { id: "block-score", kind: "variable", name: "score", value: 0 },
    { id: "block-score-pointer", kind: "pointer", name: "score_ptr", target: "score", targetId: "block-score", pointeeType: "int", scope: "main()" },
    { id: "block-print", kind: "print", text: "Hello, PSP!" },
  ];
}

export function createBlock(kind: BlockKind): CodeBlock {
  const id = makeId("block");
  switch (kind) {
    case "start":
      return { id, kind: "start" };
    case "variable":
      return { id, kind: "variable", name: "score", value: 0 };
    case "pointer":
      return { id, kind: "pointer", name: "value_ptr", target: null, pointeeType: "int", scope: "main()" };
    case "print":
      return { id, kind: "print", text: "Hello, PSP!" };
    case "repeat":
      return { id, kind: "repeat", count: 3 };
    case "structure":
      return { id, kind: "structure", name: "Player", instanceName: "player", fields: ["hp", "level"] };
    case "fieldAccess":
      return { id, kind: "fieldAccess", instanceName: "player", fieldName: "hp", operation: "read", value: "0" };
  }
}

export function blockLabel(block: CodeBlock): string {
  switch (block.kind) {
    case "start": return "초록 깃발을 눌렀을 때";
    case "variable": return `변수 ${block.name} 을(를) ${block.value}(으)로 초기화`;
    case "pointer": return `포인터 ${block.name} (${block.pointeeType ?? "int"}*) → ${block.target ?? "NULL"}`;
    case "print": return `화면에 “${block.text}” 말하기`;
    case "repeat": return `${block.count} 번 반복하기`;
    case "structure": return `${block.name} 구조체 · ${block.fields.map(fieldLabel).join(", ")}`;
    case "fieldAccess": return `${block.instanceName}.${block.fieldName} ${block.operation === "read" ? "읽기" : `← ${block.value}`}`;
  }
}

export function blockMeta(kind: BlockKind): BlockMeta {
  return BLOCK_CATALOG.find((item) => item.kind === kind)!;
}
