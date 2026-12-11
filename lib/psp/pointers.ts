import type { CodeBlock } from "./types";
import { normalizeStructField } from "./structures";

export type PointerTarget = {
  id: string;
  name: string;
  type: string;
  value: string;
  scope: string;
};

export type PointerDiagnostic = {
  pointerId: string;
  severity: "warning" | "error";
  message: string;
};

export function getPointerType(pointer: Extract<CodeBlock, { kind: "pointer" }>): string {
  return pointer.pointeeType?.trim() || "int";
}

export function getPointerTargets(blocks: CodeBlock[]): PointerTarget[] {
  const targets: PointerTarget[] = [];
  for (const block of blocks) {
    if (block.kind === "variable") {
      targets.push({ id: block.id, name: block.name, type: block.valueType ?? "int", value: String(block.value), scope: block.scope ?? "main()" });
    } else if (block.kind === "structure") {
      const fields = block.fields.map(normalizeStructField);
      targets.push({
        id: block.id,
        name: block.instanceName || "player",
        type: block.name,
        value: `{ ${fields.map((field) => field.name).join(", ")} }`,
        scope: block.scope ?? "main()",
      });
    } else if (block.kind === "objectCreate") {
      targets.push({ id: block.id, name: block.instanceName, type: block.typeName, value: `{ ${block.typeName} }`, scope: "main()" });
    }
  }
  return targets;
}

export function resolvePointerTarget(pointer: Extract<CodeBlock, { kind: "pointer" }>, blocks: CodeBlock[]): PointerTarget | null {
  if (pointer.target === null) return null;
  const targets = getPointerTargets(blocks);
  if (pointer.targetId) {
    const byId = targets.find((target) => target.id === pointer.targetId);
    return byId ?? null;
  }
  return targets.find((target) => target.name === pointer.target) ?? null;
}

export function compatiblePointerTargets(pointer: Extract<CodeBlock, { kind: "pointer" }>, blocks: CodeBlock[]): PointerTarget[] {
  const type = getPointerType(pointer);
  return getPointerTargets(blocks).filter((target) => target.type === type && target.scope === (pointer.scope ?? "main()"));
}

export function validatePointerRelationships(blocks: CodeBlock[]): PointerDiagnostic[] {
  const diagnostics: PointerDiagnostic[] = [];
  for (const pointer of blocks) {
    if (pointer.kind !== "pointer" || pointer.target === null) continue;
    const target = resolvePointerTarget(pointer, blocks);
    if (!target) {
      diagnostics.push({ pointerId: pointer.id, severity: "error", message: `포인터 ${pointer.name}의 대상 “${pointer.target}”을 찾을 수 없어요.` });
      continue;
    }
    if (target.scope !== (pointer.scope ?? "main()")) {
      diagnostics.push({ pointerId: pointer.id, severity: "error", message: `${pointer.name}은(는) ${target.scope} 범위의 ${target.name}을 참조할 수 없어요. 대상 수명이 포인터 범위보다 짧습니다.` });
      continue;
    }
    if (target.type !== getPointerType(pointer)) {
      diagnostics.push({ pointerId: pointer.id, severity: "error", message: `${pointer.name}의 타입은 ${getPointerType(pointer)}*이지만 ${target.name}은(는) ${target.type} 타입이에요.` });
    }
  }
  return diagnostics;
}
