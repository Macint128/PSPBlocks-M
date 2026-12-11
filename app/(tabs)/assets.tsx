import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Line, Polygon, Rect } from "react-native-svg";
import { addBagItem, loadAssetDraft, saveAssetDraft } from "@/lib/psp/project-store";
import { makeId } from "@/lib/psp/types";
import type { AssetShape, AssetShapeKind } from "@/lib/psp/types";

const COLORS = ["#F05A68", "#4C97FF", "#FFD500", "#59C059", "#9966FF", "#202034"];
const TOOLS: { kind: AssetShapeKind; label: string }[] = [
  { kind: "square", label: "네모" },
  { kind: "circle", label: "원" },
  { kind: "line", label: "선" },
  { kind: "diamond", label: "마름모" },
];
const PRESETS: { name: string; shapes: Omit<AssetShape, "id">[] }[] = [
  { name: "코인", shapes: [{ kind: "circle", color: "#FFD500", x: 160, y: 92, size: 35 }, { kind: "circle", color: "#F5A800", x: 160, y: 92, size: 22 }] },
  { name: "하트 파워", shapes: [{ kind: "diamond", color: "#F05A68", x: 160, y: 82, size: 42 }, { kind: "circle", color: "#F05A68", x: 143, y: 68, size: 22 }, { kind: "circle", color: "#F05A68", x: 177, y: 68, size: 22 }] },
  { name: "픽셀 별", shapes: [{ kind: "square", color: "#4C97FF", x: 160, y: 92, size: 48 }, { kind: "diamond", color: "#FFD500", x: 160, y: 92, size: 30 }] },
];

export default function AssetsScreen() {
  const [shapes, setShapes] = useState<AssetShape[]>([]);
  const [tool, setTool] = useState<AssetShapeKind>("square");
  const [color, setColor] = useState(COLORS[0]);
  const [name, setName] = useState("나의 스프라이트");
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    loadAssetDraft().then((items) => { if (active) { setShapes(items); setLoaded(true); } });
    return () => { active = false; };
  }, []);

  useEffect(() => { if (loaded) void saveAssetDraft(shapes); }, [shapes, loaded]);

  const addShape = () => {
    const n = shapes.length;
    const x = 46 + ((n * 57) % 235);
    const y = 40 + ((n * 41) % 116);
    setShapes((current) => [...current, { id: makeId("shape"), kind: tool, color, x, y, size: 24 + (n % 3) * 5 }]);
    setNotice(`${TOOLS.find((item) => item.kind === tool)?.label} 도형을 캔버스에 놓았어요.`);
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setName(preset.name);
    setShapes(preset.shapes.map((shape) => ({ ...shape, id: makeId("shape") })));
    setNotice(`${preset.name} 프리셋을 불러왔어요.`);
  };

  const saveToBag = async () => {
    const item = { id: makeId("bag"), name: name.trim() || "새 스프라이트", kind: "sprite" as const, color, shapes, savedAt: new Date().toISOString() };
    await addBagItem(item);
    setNotice("나의 가방에 저장했어요.");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.header}><View><Text style={styles.kicker}>ASSET WORKSHOP</Text><Text style={styles.title}>에셋 그리기</Text></View><View style={styles.headerMark}><Text style={styles.headerMarkText}>✎</Text></View></View>
        <Text style={styles.subtitle}>기본 도형으로 홈브루에 쓸 그림을 조립해요.</Text>

        <View style={styles.canvasCard}>
          <View style={styles.canvasHeader}><View><Text style={styles.cardTitle}>픽셀 작업대</Text><Text style={styles.cardSub}>도형을 고르고 캔버스를 탭해 보세요</Text></View><Text style={styles.canvasCount}>{shapes.length} / 24</Text></View>
          <Pressable onPress={addShape} style={styles.canvas} accessibilityLabel="도형을 놓을 그리기 캔버스">
            <Svg width="100%" height="100%" viewBox="0 0 320 190" preserveAspectRatio="xMidYMid meet">
              <Rect x="0" y="0" width="320" height="190" fill="#F8F7F2" />
              {Array.from({ length: 9 }).map((_, i) => <Line key={`v${i}`} x1={i * 40} y1="0" x2={i * 40} y2="190" stroke="#EAE9E2" strokeWidth="1" />)}
              {Array.from({ length: 5 }).map((_, i) => <Line key={`h${i}`} x1="0" y1={i * 40} x2="320" y2={i * 40} stroke="#EAE9E2" strokeWidth="1" />)}
              {shapes.map((shape) => {
                const half = shape.size / 2;
                if (shape.kind === "circle") return <Circle key={shape.id} cx={shape.x} cy={shape.y} r={half} fill={shape.color} />;
                if (shape.kind === "line") return <Line key={shape.id} x1={shape.x - half} y1={shape.y - half} x2={shape.x + half} y2={shape.y + half} stroke={shape.color} strokeWidth="5" strokeLinecap="round" />;
                if (shape.kind === "diamond") return <Polygon key={shape.id} points={`${shape.x},${shape.y - half} ${shape.x + half},${shape.y} ${shape.x},${shape.y + half} ${shape.x - half},${shape.y}`} fill={shape.color} />;
                return <Rect key={shape.id} x={shape.x - half} y={shape.y - half} width={shape.size} height={shape.size} rx="4" fill={shape.color} />;
              })}
            </Svg>
            {shapes.length === 0 && <View pointerEvents="none" style={styles.canvasPrompt}><Text style={styles.canvasPromptIcon}>＋</Text><Text style={styles.canvasPromptText}>선택한 도형을 놓을게요</Text></View>}
          </Pressable>
          <View style={styles.toolRow}>{TOOLS.map((item) => <Pressable key={item.kind} onPress={() => setTool(item.kind)} style={[styles.toolButton, tool === item.kind && styles.toolButtonActive]}><Text style={[styles.toolLabel, tool === item.kind && styles.toolLabelActive]}>{item.label}</Text></Pressable>)}</View>
          <View style={styles.paletteRow}><Text style={styles.paletteLabel}>색상</Text>{COLORS.map((item) => <Pressable key={item} onPress={() => setColor(item)} style={[styles.colorButton, { backgroundColor: item }, color === item && styles.colorButtonSelected]} />)}</View>
          <Pressable onPress={() => setShapes([])} style={styles.clearButton}><Text style={styles.clearText}>캔버스 비우기</Text></Pressable>
        </View>

        <View style={styles.presetSection}>
          <View style={styles.sectionHeading}><View><Text style={styles.cardTitle}>프리셋 보관함</Text><Text style={styles.cardSub}>한 번 탭해서 캔버스로 가져오기</Text></View><Text style={styles.presetCount}>03 PRESETS</Text></View>
          <View style={styles.presetRow}>{PRESETS.map((preset) => <Pressable key={preset.name} onPress={() => applyPreset(preset)} style={styles.presetCard}><View style={styles.presetPreview}><Text style={{ color: preset.shapes[0].color, fontSize: 25, fontWeight: "900" }}>{preset.name === "코인" ? "●" : preset.name === "픽셀 별" ? "◆" : "♥"}</Text></View><Text style={styles.presetName}>{preset.name}</Text></Pressable>)}</View>
        </View>

        <View style={styles.saveCard}>
          <Text style={styles.cardTitle}>나의 가방에 넣기</Text>
          <Text style={styles.cardSub}>이 Sprite는 학습용 그림 데이터예요. PSP 하드웨어 스프라이트 기능을 직접 제어하진 않아요.</Text>
          <TextInput value={name} onChangeText={setName} style={styles.nameInput} placeholder="에셋 이름" />
          <Pressable onPress={saveToBag} style={styles.saveButton}><Text style={styles.saveButtonText}>가방에 저장</Text></Pressable>
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        </View>
        <View style={{ height: 8 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F6F5F0" },
  page: { paddingHorizontal: 19, paddingTop: 14, paddingBottom: 18 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  kicker: { color: "#888798", fontSize: 9, letterSpacing: 1.5, fontWeight: "900" },
  title: { color: "#202034", fontSize: 25, fontWeight: "900", marginTop: 3 },
  headerMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#FFF1D7", alignItems: "center", justifyContent: "center" },
  headerMarkText: { color: "#E79016", fontSize: 22, fontWeight: "900" },
  subtitle: { color: "#77778A", fontSize: 11, marginTop: 5, marginBottom: 15 },
  canvasCard: { backgroundColor: "#FFFFFF", borderRadius: 21, padding: 14, borderWidth: 1, borderColor: "#E8E6DF" },
  canvasHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  cardTitle: { color: "#202034", fontSize: 14, fontWeight: "900" },
  cardSub: { color: "#77778A", fontSize: 9, lineHeight: 14, marginTop: 3 },
  canvasCount: { color: "#77778A", fontSize: 9, fontFamily: "monospace" },
  canvas: { height: 190, borderRadius: 15, overflow: "hidden", borderWidth: 1, borderColor: "#E6E4DC", position: "relative" },
  canvasPrompt: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  canvasPromptIcon: { color: "#77778A", fontSize: 22, fontWeight: "600" },
  canvasPromptText: { color: "#77778A", fontSize: 10, marginTop: 2 },
  toolRow: { flexDirection: "row", gap: 7, marginTop: 12 },
  toolButton: { flex: 1, alignItems: "center", backgroundColor: "#F1F0EB", borderRadius: 10, paddingVertical: 9 },
  toolButtonActive: { backgroundColor: "#202034" },
  toolLabel: { color: "#77778A", fontSize: 10, fontWeight: "800" },
  toolLabelActive: { color: "#FFFFFF" },
  paletteRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 },
  paletteLabel: { color: "#77778A", fontSize: 10, fontWeight: "800" },
  colorButton: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: "#FFFFFF" },
  colorButtonSelected: { borderColor: "#202034", transform: [{ scale: 1.1 }] },
  clearButton: { alignSelf: "flex-end", paddingHorizontal: 7, paddingVertical: 8, marginTop: 4 },
  clearText: { color: "#77778A", fontSize: 9, fontWeight: "700" },
  presetSection: { marginTop: 19 },
  sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 9 },
  presetCount: { color: "#9998A7", fontFamily: "monospace", fontSize: 8, fontWeight: "700" },
  presetRow: { flexDirection: "row", gap: 9 },
  presetCard: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 15, padding: 8, borderWidth: 1, borderColor: "#E8E6DF" },
  presetPreview: { height: 61, borderRadius: 10, backgroundColor: "#F8F7F2", alignItems: "center", justifyContent: "center" },
  presetName: { color: "#202034", fontSize: 9, fontWeight: "800", textAlign: "center", marginTop: 7 },
  saveCard: { backgroundColor: "#202034", borderRadius: 20, padding: 16, marginTop: 17 },
  saveCardTitle: { color: "#FFFFFF" },
  nameInput: { backgroundColor: "#FFFFFF", borderRadius: 10, color: "#202034", paddingHorizontal: 11, paddingVertical: 10, fontSize: 11, marginTop: 12 },
  saveButton: { backgroundColor: "#F05A68", borderRadius: 11, alignItems: "center", paddingVertical: 11, marginTop: 9 },
  saveButtonText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  notice: { color: "#D9F2D3", fontSize: 9, marginTop: 8, textAlign: "center" },
});
