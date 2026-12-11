import { describe, expect, it } from "vitest";
import { generateC } from "../../lib/psp/codegen";
import { analyzeBuildLog } from "../../lib/psp/diagnostics";
import type { CodeBlock } from "../../lib/psp/types";

const starter: CodeBlock[] = [
  { id: "start", kind: "start" },
  { id: "score", kind: "variable", name: "score", value: 12 },
  { id: "pointer", kind: "pointer", name: "score_ptr", target: "score" },
  { id: "print", kind: "print", text: "Hello, PSP!" },
];

describe("generateC", () => {
  it("produces PSP headers, variable initialization, a connected pointer, and output", () => {
    const code = generateC(starter);
    expect(code).toContain("#include <pspdebug.h>");
    expect(code).toContain("int score = 12;");
    expect(code).toContain("int *score_ptr = &score;");
    expect(code).toContain("Hello, PSP!");
  });

  it("keeps pointer output valid and explains when its initializer is missing", () => {
    const code = generateC([{ id: "pointer", kind: "pointer", name: "p", target: "missing" }]);
    expect(code).toContain("TODO: add a variable initializer for missing");
    expect(code).not.toContain("int *p = &missing;");
  });

  it("emits structure definitions and bounded repeat loops", () => {
    const code = generateC([
      { id: "structure", kind: "structure", name: "Player", fields: ["hp", "level"] },
      { id: "repeat", kind: "repeat", count: 120 },
    ]);
    expect(code).toContain("} Player;");
    expect(code).toContain("Player player = {0};");
    expect(code).toContain("for (int i = 0; i < 99; i++)");
  });

  it("escapes newline and quotes in screen strings", () => {
    const code = generateC([{ id: "print", kind: "print", text: 'say "hi"\nnext' }]);
    expect(code).toContain('say \\"hi\\"\\nnext');
  });
});

describe("analyzeBuildLog", () => {
  it("explains a missing PSPDEV compiler without claiming the app ran it", () => {
    const result = analyzeBuildLog("psp-gcc: command not found");
    expect(result.matched).toBe(true);
    expect(result.title).toContain("컴파일러");
    expect(result.explanation).toContain("실제 컴파일");
  });

  it("recognizes missing PSP headers", () => {
    const result = analyzeBuildLog("fatal error: pspdebug.h: No such file or directory");
    expect(result.matched).toBe(true);
    expect(result.title).toContain("헤더");
  });

  it("returns a useful fallback for unknown logs", () => {
    const result = analyzeBuildLog("some unrelated output");
    expect(result.matched).toBe(false);
    expect(result.steps.length).toBeGreaterThan(0);
  });
});
