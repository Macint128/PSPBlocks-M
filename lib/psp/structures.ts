import type { StructField } from "./types";

export const STRUCT_FIELD_TYPES = ["int", "float", "double", "char", "bool"] as const;

export function normalizeStructField(field: string | StructField, index = 0): StructField {
  if (typeof field === "string") {
    return { name: field, type: "int", initialValue: "0", arraySize: null, isPointer: false };
  }
  return {
    id: field.id,
    name: field.name || `field_${index + 1}`,
    type: field.type || "int",
    initialValue: field.initialValue ?? "0",
    arraySize: field.arraySize ?? null,
    isPointer: field.isPointer ?? false,
  };
}

export function fieldLabel(field: string | StructField): string {
  const normalized = normalizeStructField(field);
  const type = `${normalized.type}${normalized.isPointer ? "*" : ""}`;
  const array = normalized.arraySize ? `[${normalized.arraySize}]` : "";
  return `${type} ${normalized.name}${array}`;
}
