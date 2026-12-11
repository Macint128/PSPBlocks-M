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
