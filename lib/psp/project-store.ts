import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AssetShape, BagItem, CodeBlock, ConnectorGraph, ProjectIR, SaveVariable, SoundAsset } from "./types";
import { syncConnectorGraph } from "./connector-graph";

const KEYS = {
  blocks: "pspforge:blocks:v1",
  connectorGraph: "pspforge:connector-graph:v1",
  codeDraft: "pspforge:code-draft:v1",
  bag: "pspforge:bag:v1",
  variables: "pspforge:save-variables:v1",
  assetDraft: "pspforge:asset-draft:v1",
  sounds: "pspforge:sounds:v1",
} as const;

async function readValue<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function writeValue<T>(key: string, value: T): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export const loadBlocks = () => readValue<CodeBlock[] | null>(KEYS.blocks, null);
export const loadConnectorGraph = () => readValue<ConnectorGraph | null>(KEYS.connectorGraph, null);
export async function loadProjectIR(): Promise<ProjectIR | null> {
  const [blocks, graph] = await Promise.all([loadBlocks(), loadConnectorGraph()]);
  return blocks ? { version: 1, blocks, graph: syncConnectorGraph(blocks, graph) } : null;
}
export async function saveProjectIR(project: ProjectIR): Promise<void> {
  const graph = syncConnectorGraph(project.blocks, project.graph);
  await AsyncStorage.multiSet([[KEYS.blocks, JSON.stringify(project.blocks)], [KEYS.connectorGraph, JSON.stringify(graph)]]);
}
export async function saveBlocks(blocks: CodeBlock[]): Promise<void> {
  const previous = await loadConnectorGraph();
  const graph = syncConnectorGraph(blocks, previous);
  await AsyncStorage.multiSet([[KEYS.blocks, JSON.stringify(blocks)], [KEYS.connectorGraph, JSON.stringify(graph)]]);
}
export const saveConnectorGraph = async (graph: ConnectorGraph): Promise<void> => writeValue(KEYS.connectorGraph, graph);
export const loadCodeDraft = () => readValue<string | null>(KEYS.codeDraft, null);
export const saveCodeDraft = (code: string) => writeValue(KEYS.codeDraft, code);
export const clearCodeDraft = () => AsyncStorage.removeItem(KEYS.codeDraft);
export const loadBag = () => readValue<BagItem[]>(KEYS.bag, []);
export const saveBag = (items: BagItem[]) => writeValue(KEYS.bag, items);
export const loadSaveVariables = () => readValue<SaveVariable[]>(KEYS.variables, []);
export const saveSaveVariables = (items: SaveVariable[]) => writeValue(KEYS.variables, items);
export const loadAssetDraft = () => readValue<AssetShape[]>(KEYS.assetDraft, []);
export const saveAssetDraft = (shapes: AssetShape[]) => writeValue(KEYS.assetDraft, shapes);
export const loadSounds = () => readValue<SoundAsset[]>(KEYS.sounds, []);
export const saveSounds = (sounds: SoundAsset[]) => writeValue(KEYS.sounds, sounds);

export async function addBagItem(item: BagItem): Promise<BagItem[]> {
  const current = await loadBag();
  const next = [item, ...current];
  await saveBag(next);
  return next;
}
