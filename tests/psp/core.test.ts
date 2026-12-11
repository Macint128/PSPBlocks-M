import { describe, expect, it } from "vitest";
import { generateC } from "../../lib/psp/codegen";
import { analyzeBuildLog } from "../../lib/psp/diagnostics";
import { resolvePointerTarget, validatePointerRelationships } from "../../lib/psp/pointers";
import { normalizeStructField } from "../../lib/psp/structures";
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

  it("keeps invalid pointer output safe and explains when its target is missing", () => {
    const code = generateC([{ id: "pointer", kind: "pointer", name: "p", target: "missing" }]);
    expect(code).toContain("TODO: reference target is missing or out of scope.");
    expect(code).not.toContain("int *p = &missing;");
  });

  it("emits structure definitions and bounded repeat loops", () => {
    const code = generateC([
      { id: "structure", kind: "structure", name: "Player", fields: ["hp", "level"] },
      { id: "repeat", kind: "repeat", count: 120 },
    ]);
    expect(code).toContain("} Player;");
    expect(code).toContain("Player player = { .hp = 0, .level = 0 };");
    expect(code).toContain("for (int i = 0; i < 99; i++)");
  });

  it("preserves legacy string fields as int fields with zero initializers", () => {
    expect(normalizeStructField("hp")).toMatchObject({ name: "hp", type: "int", initialValue: "0", arraySize: null, isPointer: false });
    const code = generateC([{ id: "s", kind: "structure", name: "Player", fields: ["hp", "level"] }]);
    expect(code).toContain("int hp;");
    expect(code).toContain("int level;");
    expect(code).toContain("Player player = { .hp = 0, .level = 0 };");
  });

  it("generates typed, ordered fields, arrays, pointers, and structure instances", () => {
    const code = generateC([
      { id: "s", kind: "structure", name: "Player", instanceName: "hero", fields: [
        { id: "a", name: "health", type: "int", initialValue: "100", arraySize: null, isPointer: false },
        { id: "b", name: "name", type: "char", initialValue: "Hero", arraySize: 16, isPointer: false },
        { id: "c", name: "active", type: "bool", initialValue: "true", arraySize: null, isPointer: false },
        { id: "d", name: "next", type: "Player", initialValue: "NULL", arraySize: null, isPointer: true },
      ] },
    ]);
    expect(code).toContain("#include <stdbool.h>");
    expect(code).toContain("int health;");
    expect(code).toContain("char name[16];");
    expect(code).toContain("bool active;");
    expect(code).toContain("struct Player *next;");
    expect(code).toContain('Player hero = { .health = 100, .name = "Hero", .active = true, .next = NULL };');
  });

  it("tracks target IDs, typed pointers, and explicit NULL in generated C", () => {
    const blocks: CodeBlock[] = [
      { id: "health", kind: "variable", name: "health", value: 100 },
      { id: "mana", kind: "variable", name: "mana", value: 50 },
      { id: "p", kind: "pointer", name: "value_ptr", target: "health", targetId: "health", pointeeType: "int" },
    ];
    expect(resolvePointerTarget(blocks[2] as Extract<CodeBlock, { kind: "pointer" }>, blocks)?.name).toBe("health");
    blocks[2] = { ...(blocks[2] as Extract<CodeBlock, { kind: "pointer" }>), target: "mana", targetId: "mana" };
    expect(generateC(blocks)).toContain("int *value_ptr = &mana;");
    blocks[2] = { ...(blocks[2] as Extract<CodeBlock, { kind: "pointer" }>), target: null, targetId: undefined };
    expect(generateC(blocks)).toContain("int *value_ptr = NULL;");
  });

  it("diagnoses incompatible pointer targets and emits safe NULL for invalid references", () => {
    const blocks: CodeBlock[] = [
      { id: "n", kind: "variable", name: "amount", value: 3, valueType: "float" },
      { id: "p", kind: "pointer", name: "p", target: "amount", pointeeType: "int" },
    ];
    expect(validatePointerRelationships(blocks)[0]?.message).toContain("타입은 int*");
    expect(generateC(blocks)).toContain("int *p = NULL;");
    expect(generateC(blocks)).toContain("incompatible with int*");
  });

  it("generates pointers to structure instances and warns about shorter target lifetimes", () => {
    const structBlocks: CodeBlock[] = [
      { id: "player-type", kind: "structure", name: "Player", instanceName: "hero", fields: ["hp"] },
      { id: "player-pointer", kind: "pointer", name: "hero_ptr", target: "hero", targetId: "player-type", pointeeType: "Player" },
    ];
    expect(generateC(structBlocks)).toContain("Player *hero_ptr = &hero;");
    const scopedBlocks: CodeBlock[] = [
      { id: "local", kind: "variable", name: "local_value", value: 1, scope: "update()" },
      { id: "global-p", kind: "pointer", name: "global_ptr", target: "local_value", scope: "main()" },
    ];
    expect(validatePointerRelationships(scopedBlocks)[0]?.message).toContain("대상 수명이 포인터 범위보다 짧습니다");
    expect(generateC(scopedBlocks)).toContain("target lifetime is shorter than pointer scope");
  });

  it("does not silently retarget a stale saved target ID to a same-name object", () => {
    const blocks: CodeBlock[] = [
      { id: "replacement", kind: "variable", name: "health", value: 90 },
      { id: "p", kind: "pointer", name: "p", target: "health", targetId: "deleted-target", pointeeType: "int" },
    ];
    expect(resolvePointerTarget(blocks[1] as Extract<CodeBlock, { kind: "pointer" }>, blocks)).toBeNull();
    expect(validatePointerRelationships(blocks)[0]?.severity).toBe("error");
    expect(generateC(blocks)).toContain("int *p = NULL;");
  });

  it("converts structure field reads and writes to C member access", () => {
    const code = generateC([
      { id: "s", kind: "structure", name: "Player", instanceName: "hero", fields: [{ name: "health", type: "int", initialValue: "10", arraySize: null, isPointer: false }] },
      { id: "w", kind: "fieldAccess", instanceName: "hero", fieldName: "health", operation: "write", value: "75" },
      { id: "r", kind: "fieldAccess", instanceName: "hero", fieldName: "health", operation: "read", value: "" },
    ]);
    expect(code).toContain("hero.health = 75;");
    expect(code).toContain('pspDebugScreenPrintf("hero.health: %d\\n", hero.health);');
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
