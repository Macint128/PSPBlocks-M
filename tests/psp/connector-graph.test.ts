import { describe, expect, it } from "vitest";
import { applyConnectorLink, makeConnectorLink, syncConnectorGraph, validateConnectorLink } from "../../lib/psp/connector-graph";
import { generateC } from "../../lib/psp/codegen";
import type { CodeBlock } from "../../lib/psp/types";

function port(graph: ReturnType<typeof syncConnectorGraph>, blockId: string, suffix: string) {
  const node = graph.nodes.find((item) => item.blockId === blockId)!;
  return { nodeId: node.id, portId: `${node.id}:${suffix}` };
}

describe("connector graph IR", () => {
  it("pointer wire updates the canonical target and emitted C address", () => {
    const blocks: CodeBlock[] = [
      { id: "v1", kind: "variable", name: "health", value: 100 },
      { id: "v2", kind: "variable", name: "mana", value: 50 },
      { id: "p1", kind: "pointer", name: "player_value", target: null, pointeeType: "int", scope: "main()" },
    ];
    const graph = syncConnectorGraph(blocks);
    const source = port(graph, "p1", "pointer-out"); const target = port(graph, "v2", "address-in");
    const check = validateConnectorLink(graph, blocks, source, target);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const edge = makeConnectorLink(source, target, check.connector);
    const next = applyConnectorLink(blocks, { ...graph, links: [...graph.links, edge] }, edge);
    expect(next.find((block) => block.id === "p1")).toMatchObject({ target: "mana", targetId: "v2" });
    expect(generateC(next)).toContain("int *player_value = &mana;");
    expect(syncConnectorGraph(next, graph).links.some((link) => link.connector === "pointer")).toBe(true);
  });

  it("blocks a mismatched pointer type and reports why", () => {
    const blocks: CodeBlock[] = [
      { id: "p1", kind: "pointer", name: "p", target: null, pointeeType: "float" },
      { id: "v1", kind: "variable", name: "count", value: 3, valueType: "int" },
    ];
    const graph = syncConnectorGraph(blocks);
    const check = validateConnectorLink(graph, blocks, port(graph, "p1", "pointer-out"), port(graph, "v1", "address-in"));
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.reason).toContain("타입이 맞지 않습니다");
  });

  it("condition wire drives a generated loop guard", () => {
    const blocks: CodeBlock[] = [
      { id: "v1", kind: "variable", name: "score", value: 8 },
      { id: "c1", kind: "condition", name: "is_alive", left: "score", operator: ">", right: "0" },
      { id: "r1", kind: "repeat", count: 3 },
    ];
    const graph = syncConnectorGraph(blocks);
    const source = port(graph, "c1", "condition-out"); const target = port(graph, "r1", "condition-in");
    const check = validateConnectorLink(graph, blocks, source, target);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const edge = makeConnectorLink(source, target, check.connector);
    const next = applyConnectorLink(blocks, { ...graph, links: [...graph.links, edge] }, edge);
    const code = generateC(next);
    expect(code).toContain("bool is_alive = (score > 0);");
    expect(code).toContain("i < 3 && is_alive");
  });

  it("data wire changes a function argument and C invocation", () => {
    const blocks: CodeBlock[] = [
      { id: "v1", kind: "variable", name: "score", value: 9 },
      { id: "f1", kind: "functionCall", name: "consume_score", args: [] },
    ];
    const graph = syncConnectorGraph(blocks);
    const source = port(graph, "v1", "value-out"); const target = port(graph, "f1", "arg-0");
    const check = validateConnectorLink(graph, blocks, source, target);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const edge = makeConnectorLink(source, target, check.connector);
    const next = applyConnectorLink(blocks, { ...graph, links: [...graph.links, edge] }, edge);
    expect(generateC(next)).toContain("consume_score(score);");
  });

  it("preserves node positions and data links on synchronization", () => {
    const blocks: CodeBlock[] = [
      { id: "v1", kind: "variable", name: "score", value: 9 },
      { id: "f1", kind: "functionCall", name: "consume_score", args: ["score"] },
    ];
    const original = syncConnectorGraph(blocks);
    original.nodes[0].x = 777;
    const source = port(original, "v1", "value-out"); const target = port(original, "f1", "arg-0");
    const edge = makeConnectorLink(source, target, "data");
    const next = syncConnectorGraph(blocks, { ...original, links: [edge] });
    expect(next.nodes[0].x).toBe(777);
    expect(next.links.some((link) => link.id === edge.id)).toBe(true);
  });
});
