import { StyleSheet, Text, View } from "react-native";
import { blockLabel, blockMeta } from "@/lib/psp/blocks";
import type { CodeBlock } from "@/lib/psp/types";

export function BlockCard({ block, compact = false }: { block: CodeBlock; compact?: boolean }) {
  const meta = blockMeta(block.kind);
  return (
    <View style={[styles.shell, { backgroundColor: meta.color }, compact && styles.compact]}>
      <View style={styles.notch} />
      <Text style={[styles.label, compact && styles.compactLabel]} numberOfLines={2}>
        {blockLabel(block)}
      </Text>
      <View style={styles.tail} />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    minHeight: 50,
    borderRadius: 14,
    paddingHorizontal: 17,
    paddingVertical: 14,
    justifyContent: "center",
    position: "relative",
    overflow: "visible",
    shadowColor: "#1A1A2B",
    shadowOpacity: 0.12,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  compact: { minHeight: 44, paddingVertical: 11 },
  label: { color: "#fff", fontSize: 15, fontWeight: "800", letterSpacing: -0.2 },
  compactLabel: { fontSize: 13 },
  notch: {
    position: "absolute",
    width: 22,
    height: 7,
    top: -1,
    left: 22,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  tail: {
    position: "absolute",
    width: 22,
    height: 7,
    bottom: -1,
    left: 38,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    backgroundColor: "rgba(35,35,52,0.12)",
  },
});
