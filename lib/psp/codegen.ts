import type { CodeBlock } from "./types";

function identifier(value: string, fallback: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_]/g, "_");
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `${fallback}_${cleaned || "item"}`;
}

function cString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\"/g, "\\\"").replace(/\r?\n/g, "\\n");
}

export function generateC(blocks: CodeBlock[]): string {
  const variables = blocks.filter((block): block is Extract<CodeBlock, { kind: "variable" }> => block.kind === "variable");
  const variableNames = new Set(variables.map((block) => identifier(block.name, "value")));
  const uniqueVariables = variables.filter((block, index) => variables.findIndex((candidate) => identifier(candidate.name, "value") === identifier(block.name, "value")) === index);
  const structures = blocks.filter((block): block is Extract<CodeBlock, { kind: "structure" }> => block.kind === "structure");
  const uniqueStructures = structures.filter((block, index) => structures.findIndex((candidate) => identifier(candidate.name, "Type") === identifier(block.name, "Type")) === index);

  const structureDeclarations = uniqueStructures.map((block) => {
    const typeName = identifier(block.name, "Type");
    const fields = block.fields.length ? block.fields : ["value"];
    return `typedef struct {\n${fields.map((field) => `    int ${identifier(field, "field")};`).join("\n")}\n} ${typeName};`;
  });

  const body = blocks.flatMap((block) => {
    switch (block.kind) {
      case "start":
      case "variable":
        return [];
      case "pointer": {
        const target = identifier(block.target, "value");
        const pointer = identifier(block.name, "pointer");
        if (!variableNames.has(target)) return [`    // TODO: add a variable initializer for ${target} before using this pointer.`];
        return [
          `    int *${pointer} = &${target};`,
          `    pspDebugScreenPrintf("Pointer value: %d\\n", *${pointer});`,
        ];
      }
      case "print":
        return [`    pspDebugScreenPrintf("${cString(block.text)}\\n");`];
      case "repeat": {
        const count = Math.max(1, Math.min(99, Math.trunc(block.count) || 1));
        return [
          `    for (int i = 0; i < ${count}; i++) {`,
          `        pspDebugScreenPrintf("Loop %d\\n", i + 1);`,
          "    }",
        ];
      }
      case "structure":
        return [`    ${identifier(block.name, "Type")} player = {0};`, "    (void)player;"];
    }
  });

  const variableLines = uniqueVariables.map((block) => `    int ${identifier(block.name, "value")} = ${Number.isFinite(block.value) ? Math.trunc(block.value) : 0};`);
  return [
    "#include <pspkernel.h>",
    "#include <pspdebug.h>",
    "",
    'PSP_MODULE_INFO("PocketHomebrew", 0, 1, 0);',
    "PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER);",
    "",
    ...structureDeclarations.flatMap((declaration, index) => index === 0 ? [declaration] : ["", declaration]),
    ...(structureDeclarations.length ? [""] : []),
    "int main(int argc, char *argv[]) {",
    "    (void)argc;",
    "    (void)argv;",
    "    pspDebugScreenInit();",
    ...variableLines,
    ...(body.length ? body : ["    pspDebugScreenPrintf(\"Add a block.\\n\");"]),
    "    sceKernelSleepThread();",
    "    return 0;",
    "}",
  ].join("\n");
}
