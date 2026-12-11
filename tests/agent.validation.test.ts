import { describe, expect, it } from "vitest";
import { agentInputSchema } from "../server/agent-router";

describe("agent request validation", () => {
  it("accepts a valid Korean request and supported existing blocks", () => {
    const result = agentInputSchema.safeParse({
      prompt: "점수를 만들고 출력해 줘",
      code: "int main(void) { return 0; }",
      blocks: [
        { id: "old-start", kind: "start" },
        { id: "score", kind: "variable", name: "score", value: 0 },
        { id: "print", kind: "print", text: "안녕" },
      ],
    });
    expect(result.success).toBe(true);
  });

  it("accepts nullable typed pointers, typed structure fields, and member access blocks", () => {
    const result = agentInputSchema.safeParse({
      prompt: "Player 구조체와 필드 접근을 추가해 줘",
      code: "int main(void) { return 0; }",
      blocks: [
        { id: "struct", kind: "structure", name: "Player", instanceName: "hero", fields: [{ name: "health", type: "int", initialValue: "100", arraySize: null, isPointer: false }, { name: "title", type: "char", initialValue: "Hero", arraySize: 16, isPointer: false }] },
        { id: "pointer", kind: "pointer", name: "hero_ptr", target: null, pointeeType: "Player" },
        { id: "access", kind: "fieldAccess", instanceName: "hero", fieldName: "health", operation: "write", value: "75" },
      ],
    });
    expect(result.success).toBe(true);
  });

  it("rejects incomplete typed structure fields and invalid pointer targets", () => {
    expect(agentInputSchema.safeParse({ prompt: "요청", code: "int main(void) {}", blocks: [{ id: "s", kind: "structure", name: "Player", fields: [{ name: "health", type: "int" }] }] }).success).toBe(false);
    expect(agentInputSchema.safeParse({ prompt: "요청", code: "int main(void) {}", blocks: [{ id: "p", kind: "pointer", name: "ptr", target: "bad name", pointeeType: "int" }] }).success).toBe(false);
  });

  it("rejects unsupported kinds, extra fields, invalid identifiers, and oversized input", () => {
    expect(agentInputSchema.safeParse({ prompt: "요청", code: "int main(void) {}", blocks: [{ id: "x", kind: "unknown" }] }).success).toBe(false);
    expect(agentInputSchema.safeParse({ prompt: "요청", code: "int main(void) {}", blocks: [{ id: "x", kind: "start", extra: true }] }).success).toBe(false);
    expect(agentInputSchema.safeParse({ prompt: "요청", code: "int main(void) {}", blocks: [{ id: "x", kind: "variable", name: "잘못된 이름", value: 0 }] }).success).toBe(false);
    expect(agentInputSchema.safeParse({ prompt: "x".repeat(1201), code: "int main(void) {}", blocks: [] }).success).toBe(false);
    expect(agentInputSchema.safeParse({ prompt: "요청", code: "int main(void) {}", blocks: Array.from({ length: 61 }, (_, index) => ({ id: String(index), kind: "start" })) }).success).toBe(false);
    expect(agentInputSchema.safeParse({ prompt: "요청", blocks: [] }).success).toBe(false);
    expect(agentInputSchema.safeParse({ prompt: "요청", code: "x".repeat(20001), blocks: [] }).success).toBe(false);
  });
});
