import type { CodeBlock, StructField } from "./types";
import { normalizeStructField } from "./structures";
import { getPointerType, resolvePointerTarget } from "./pointers";

function identifier(value: string, fallback: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_]/g, "_");
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `${fallback}_${cleaned || "item"}`;
}

function cString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/\r?\n/g, "\\n");
}

function charLiteral(value: string): string {
  const char = [...value][0] ?? "\0";
  const escaped: Record<string, string> = { "\0": "\\0", "\n": "\\n", "\r": "\\r", "\t": "\\t", "\\": "\\\\", "'": "\\'" };
  return `'${escaped[char] ?? char}'`;
}

function numericLiteral(value: string, type: string): string {
  const trimmed = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) return type === "float" || type === "double" ? "0.0" : "0";
  if (type === "float" && !/[.eE]/.test(trimmed)) return `${trimmed}.0f`;
  return type === "float" && !/[fF]$/.test(trimmed) ? `${trimmed}f` : trimmed;
}

function fieldDeclaration(field: StructField, knownTypes: Set<string>): string {
  const type = identifier(field.type, "int");
  const pointer = field.isPointer;
  const cType = pointer && knownTypes.has(type) ? `struct ${type}` : type;
  const suffix = `${pointer ? " *" : " "}${identifier(field.name, "field")}${field.arraySize ? `[${Math.max(1, Math.min(256, Math.trunc(field.arraySize))) }]` : ""}`;
  return `    ${cType}${suffix};`;
}

function fieldInitializer(field: StructField): string {
  const name = identifier(field.name, "field");
  const type = identifier(field.type, "int");
  const value = field.initialValue.trim();
  let initializer = "0";
  if (field.isPointer) initializer = field.arraySize ? "{NULL}" : "NULL";
  else if (field.arraySize) {
    if (type === "char" && value) initializer = `"${cString(value)}"`;
    else if (type === "bool") initializer = `{${value === "true" || value === "1" ? "true" : "false"}}`;
    else if (type === "int" || type === "float" || type === "double") initializer = `{${numericLiteral(value, type)}}`;
    else initializer = "{0}";
  } else if (type === "char") {
    initializer = charLiteral(value);
  } else if (type === "bool") initializer = value === "true" || value === "1" ? "true" : "false";
  else if (type === "int" || type === "float" || type === "double") initializer = numericLiteral(value, type);
  else initializer = "{0}";
  return `.${name} = ${initializer}`;
}

function structureFields(block: Extract<CodeBlock, { kind: "structure" }>): StructField[] {
  return block.fields.map(normalizeStructField);
}

function sortStructures(structures: Extract<CodeBlock, { kind: "structure" }>[]): Extract<CodeBlock, { kind: "structure" }>[] {
  const byName = new Map(structures.map((block) => [identifier(block.name, "Type"), block]));
  const result: typeof structures = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (block: (typeof structures)[number]) => {
    const name = identifier(block.name, "Type");
    if (visited.has(name) || visiting.has(name)) return;
    visiting.add(name);
    for (const field of structureFields(block)) {
      if (field.isPointer) continue;
      const dependency = byName.get(identifier(field.type, "Type"));
      if (dependency) visit(dependency);
    }
    visiting.delete(name);
    visited.add(name);
    result.push(block);
  };
  structures.forEach(visit);
  return result;
}

function fieldByReference(blocks: CodeBlock[], instanceName: string, fieldName: string): StructField | null {
  const structure = blocks.find((block) => block.kind === "structure" && (block.instanceName || "player") === instanceName);
  if (!structure || structure.kind !== "structure") return null;
  return structureFields(structure).find((field) => field.name === fieldName) ?? null;
}

function accessCode(block: Extract<CodeBlock, { kind: "fieldAccess" }>, blocks: CodeBlock[]): string[] {
  const instance = identifier(block.instanceName, "player");
  const field = identifier(block.fieldName, "field");
  const definition = fieldByReference(blocks, block.instanceName, block.fieldName);
  if (!definition) return [`    // TODO: unresolved structure field ${instance}.${field}.`];
  const access = `${instance}.${field}${definition.arraySize ? "[0]" : ""}`;
  if (block.operation === "write") {
    const value = definition.isPointer ? "NULL" : definition.type === "char" ? charLiteral(block.value || "\0") : definition.type === "bool" ? (block.value === "true" ? "true" : "false") : numericLiteral(block.value, definition.type);
    return [`    ${access} = ${value};`];
  }
  const format = definition.isPointer ? "%p" : definition.arraySize && definition.type === "char" ? "%s" : definition.type === "char" ? "%c" : definition.type === "float" || definition.type === "double" ? "%f" : "%d";
  const value = definition.isPointer ? `(void *)${access}` : access;
  return [`    pspDebugScreenPrintf("${cString(block.instanceName)}.${cString(block.fieldName)}: ${format}\\n", ${value});`];
}

export function generateC(blocks: CodeBlock[]): string {
  const variables = blocks.filter((block): block is Extract<CodeBlock, { kind: "variable" }> => block.kind === "variable");
  const uniqueVariables = variables.filter((block, index) => variables.findIndex((candidate) => identifier(candidate.name, "value") === identifier(block.name, "value")) === index);
  const structures = blocks.filter((block): block is Extract<CodeBlock, { kind: "structure" }> => block.kind === "structure");
  const uniqueStructures = structures.filter((block, index) => structures.findIndex((candidate) => identifier(candidate.name, "Type") === identifier(block.name, "Type")) === index);
  const knownTypes = new Set(uniqueStructures.map((block) => identifier(block.name, "Type")));
  const variableLines = uniqueVariables.map((block) => {
    const type = block.valueType === "float" ? "float" : "int";
    const value = numericLiteral(String(block.value), type);
    return `    ${type} ${identifier(block.name, "value")} = ${value};`;
  });
  const structureDefinitions = sortStructures(uniqueStructures).map((block) => {
    const fields = structureFields(block);
    const declarations = fields.length ? fields.map((field) => fieldDeclaration(field, knownTypes)) : ["    unsigned char _empty;"];
    return [`typedef struct ${identifier(block.name, "Type")} {`, ...declarations, `} ${identifier(block.name, "Type")};`].join("\n");
  });
  const structureInstances = uniqueStructures.map((block) => {
    const fields = structureFields(block);
    const initializers = fields.map(fieldInitializer);
    const initializer = initializers.length ? `{ ${initializers.join(", ")} }` : "{0}";
    return `    ${identifier(block.name, "Type")} ${identifier(block.instanceName || "player", "instance")} = ${initializer};`;
  });

  const pointers = blocks.filter((block): block is Extract<CodeBlock, { kind: "pointer" }> => block.kind === "pointer");
  const uniquePointers = pointers.filter((block, index) => pointers.findIndex((candidate) => identifier(candidate.name, "pointer") === identifier(block.name, "pointer")) === index);
  const pointerDeclarations = uniquePointers.map((pointer) => {
    const type = identifier(getPointerType(pointer), "int");
    const target = resolvePointerTarget(pointer, blocks);
    const valid = target && target.type === getPointerType(pointer) && target.scope === (pointer.scope ?? "main()");
    return `    ${type} *${identifier(pointer.name, "pointer")} = ${valid ? `&${identifier(target.name, "value")}` : "NULL"};`;
  });
  const seenPointers = new Set<string>();

  const body = blocks.flatMap((block) => {
    switch (block.kind) {
      case "start":
      case "variable":
      case "structure":
        return [];
      case "pointer": {
        const pointerName = identifier(block.name, "pointer");
        const firstDeclaration = !seenPointers.has(pointerName);
        seenPointers.add(pointerName);
        const target = resolvePointerTarget(block, blocks);
        const type = getPointerType(block);
        if (!target) {
          if (block.target === null && firstDeclaration) return [];
          return [`    ${pointerName} = NULL; // TODO: reference target is missing or out of scope.`];
        }
        if (target.type !== type) return [`    ${pointerName} = NULL; // TODO: ${target.type} is incompatible with ${type}*.`];
        if (target.scope !== (block.scope ?? "main()")) return [`    ${pointerName} = NULL; // TODO: target lifetime is shorter than pointer scope.`];
        if (firstDeclaration) return [];
        return [`    ${pointerName} = &${identifier(target.name, "value")};`];
      }
      case "fieldAccess":
        return accessCode(block, blocks);
      case "print":
        return [`    pspDebugScreenPrintf("${cString(block.text)}\\n");`];
      case "repeat": {
        const count = Math.max(1, Math.min(99, Math.trunc(block.count) || 1));
        return [`    for (int i = 0; i < ${count}; i++) {`, `        pspDebugScreenPrintf("Loop %d\\n", i + 1);`, "    }"];
      }
    }
  });

  const needsBool = uniqueStructures.some((block) => structureFields(block).some((field) => field.type === "bool")) || blocks.some((block) => block.kind === "fieldAccess" && fieldByReference(blocks, block.instanceName, block.fieldName)?.type === "bool");
  return [
    "#include <pspkernel.h>",
    "#include <pspdebug.h>",
    "#include <stddef.h>",
    ...(needsBool ? ["#include <stdbool.h>"] : []),
    "",
    'PSP_MODULE_INFO("PocketHomebrew", 0, 1, 0);',
    "PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER);",
    "",
    ...structureDefinitions.flatMap((declaration, index) => index === 0 ? [declaration] : ["", declaration]),
    ...(structureDefinitions.length ? [""] : []),
    "int main(int argc, char *argv[]) {",
    "    (void)argc;",
    "    (void)argv;",
    "    pspDebugScreenInit();",
    ...variableLines,
    ...structureInstances,
    ...pointerDeclarations,
    ...(body.length ? body : ['    pspDebugScreenPrintf("Add a block.\\n");']),
    "    sceKernelSleepThread();",
    "    return 0;",
    "}",
  ].join("\n");
}
