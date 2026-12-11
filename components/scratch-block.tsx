import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { BlockKind } from "@/lib/psp/types";

type Props = { kind: BlockKind; children: ReactNode; onPress?: () => void; onLongPress?: () => void; delayLongPress?: number; style?: StyleProp<ViewStyle> };
const colors: Record<BlockKind, string> = {
  start: "#FFD500", variable: "#F05A68", pointer: "#F05A68", print: "#9966FF", repeat: "#FFAB19", structure: "#FF8C1A", fieldAccess: "#E07A24",
  constant: "#28A9C7", function: "#505B6B", functionCall: "#7B61A8", condition: "#45A66A", array: "#2387A1", objectCreate: "#7950C7",
};
export default function ScratchBlock({ kind, children, onPress, onLongPress, delayLongPress, style }: Props) {
  const reporter = kind === "variable" || kind === "pointer" || kind === "constant" || kind === "array";
  const boolean = kind === "condition";
  const hat = kind === "start";
  const container = kind === "repeat" || kind === "structure";
  return <Pressable delayLongPress={delayLongPress} onPress={onPress} onLongPress={onLongPress} style={[styles.block, { backgroundColor: colors[kind] }, reporter && styles.reporter, boolean && styles.boolean, hat && styles.hat, container && styles.container, style]}>
    {!hat && !reporter && !boolean && <View style={styles.topConnector} pointerEvents="none" />}
    {hat && <View style={styles.hatCap} pointerEvents="none" />}
    <View style={styles.content}>{children}</View>
    {container && <View style={styles.containerFoot} pointerEvents="none" />}
    {!reporter && !boolean && <View style={styles.bottomConnector} pointerEvents="none" />}
  </Pressable>;
}
const styles = StyleSheet.create({
  block: { position: "relative", minWidth: 180, maxWidth: 340, minHeight: 42, paddingHorizontal: 13, paddingTop: 14, paddingBottom: 12, borderRadius: 5, alignSelf: "flex-start", shadowColor: "#333", shadowOpacity: 0.12, shadowRadius: 1.5, elevation: 1 },
  content: { zIndex: 1, gap: 5 },
  topConnector: { position: "absolute", top: -5, left: 24, width: 26, height: 8, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: "rgba(0,0,0,0.12)" },
  bottomConnector: { position: "absolute", bottom: -5, left: 24, width: 26, height: 8, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, backgroundColor: "rgba(0,0,0,0.12)" },
  hatCap: { position: "absolute", height: 12, top: -8, left: 0, right: 0, backgroundColor: colors.start, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  reporter: { minHeight: 38, borderRadius: 24, paddingHorizontal: 15, paddingVertical: 9 },
  hat: { borderTopLeftRadius: 0, borderTopRightRadius: 0, paddingTop: 14 },
  boolean: { minHeight: 42, borderRadius: 9, paddingHorizontal: 19, transform: [{ skewX: "-4deg" }] },
  container: { minWidth: 190, paddingBottom: 22, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  containerFoot: { position: "absolute", bottom: 4, left: 15, width: 80, height: 8, borderRadius: 4, backgroundColor: "rgba(0,0,0,0.12)" },
});
