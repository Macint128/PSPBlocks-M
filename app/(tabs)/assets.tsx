import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Svg, { Circle, Line, Polygon, Rect } from "react-native-svg";
import { addBagItem, loadAssetDraft, loadSounds, saveAssetDraft, saveSounds } from "@/lib/psp/project-store";
import { makeId } from "@/lib/psp/types";
import type { AssetShape, AssetShapeKind, SoundAsset } from "@/lib/psp/types";

const COLORS = ["#F05A68", "#4C97FF", "#FFD500", "#59C059", "#9966FF", "#202034"];
const TOOLS: { kind: AssetShapeKind; label: string }[] = [
  { kind: "square", label: "네모" }, { kind: "circle", label: "원" }, { kind: "line", label: "선" }, { kind: "diamond", label: "마름모" },
];
const PRESETS: { name: string; shapes: Omit<AssetShape, "id">[] }[] = [
  { name: "코인", shapes: [{ kind: "circle", color: "#FFD500", x: 160, y: 92, size: 35 }, { kind: "circle", color: "#F5A800", x: 160, y: 92, size: 22 }] },
  { name: "하트 파워", shapes: [{ kind: "diamond", color: "#F05A68", x: 160, y: 82, size: 42 }, { kind: "circle", color: "#F05A68", x: 143, y: 68, size: 22 }, { kind: "circle", color: "#F05A68", x: 177, y: 68, size: 22 }] },
  { name: "픽셀 별", shapes: [{ kind: "square", color: "#4C97FF", x: 160, y: 92, size: 48 }, { kind: "diamond", color: "#FFD500", x: 160, y: 92, size: 30 }] },
];
const DEFAULT_SOUNDS: SoundAsset[] = [
  { id: "sound-pop", name: "팝", frequency: 660, duration: 0.18 },
  { id: "sound-beep", name: "비프", frequency: 440, duration: 0.35 },
];

export default function AssetsScreen() {
  const params = useLocalSearchParams<{ panel?: string }>();
  const router = useRouter();
  const [selectedTab, setSelectedTab] = useState<"shape" | "sound">("shape");
  const tab = params.panel === "sounds" ? "sound" : params.panel === "costumes" ? "shape" : selectedTab;
  const [shapes, setShapes] = useState<AssetShape[]>([]);
  const [tool, setTool] = useState<AssetShapeKind>("square");
  const [color, setColor] = useState(COLORS[0]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("나의 스프라이트");
  const [loaded, setLoaded] = useState(false);
  const [sounds, setSounds] = useState<SoundAsset[]>([]);
  const [soundsLoaded, setSoundsLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [canvasWidth, setCanvasWidth] = useState(320);
  const dragOffset = useRef({ x: 0, y: 0 });
  const selected = shapes.find((shape) => shape.id === selectedId);

  useEffect(() => {
    let active = true;
    loadAssetDraft().then((items) => { if (active) { setShapes(items); setLoaded(true); } });
    loadSounds().then((items) => { if (active) { setSounds(items.length ? items : DEFAULT_SOUNDS); setSoundsLoaded(true); } });
    return () => { active = false; };
  }, []);
  useEffect(() => { if (loaded) void saveAssetDraft(shapes); }, [shapes, loaded]);
  useEffect(() => { if (soundsLoaded) void saveSounds(sounds); }, [sounds, soundsLoaded]);

  const addShapeAt = (x: number, y: number) => {
    if (shapes.length >= 24) { setNotice("도형은 최대 24개까지 놓을 수 있어요."); return; }
    const shape = { id: makeId("shape"), kind: tool, color, x, y, size: 30 };
    setShapes((current) => [...current, shape]); setSelectedId(shape.id);
    setNotice(`${TOOLS.find((item) => item.kind === tool)?.label} 도형을 캔버스에 놓았어요.`);
  };
  const pickShape = (x: number, y: number) => [...shapes].reverse().find((shape) => Math.hypot(shape.x - x, shape.y - y) <= Math.max(shape.size / 2 + 9, 18));
  const canvasPoint = (event: any) => ({ x: Math.max(0, Math.min(320, event.nativeEvent.locationX * 320 / canvasWidth)), y: Math.max(0, Math.min(190, event.nativeEvent.locationY * 190 / 190)) });
  const onCanvasStart = (event: any) => {
    const point = canvasPoint(event); const hit = pickShape(point.x, point.y);
    if (hit) { setSelectedId(hit.id); setColor(hit.color); dragOffset.current = { x: point.x - hit.x, y: point.y - hit.y }; }
    else { setSelectedId(null); addShapeAt(point.x, point.y); }
  };
  const onCanvasMove = (event: any) => {
    if (!selectedId) return;
    const point = canvasPoint(event);
    setShapes((items) => items.map((shape) => shape.id === selectedId ? { ...shape, x: Math.max(0, Math.min(320, point.x - dragOffset.current.x)), y: Math.max(0, Math.min(190, point.y - dragOffset.current.y)) } : shape));
  };
  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setName(preset.name); const next = preset.shapes.map((shape) => ({ ...shape, id: makeId("shape") })); setShapes(next); setSelectedId(null); setNotice(`${preset.name} 프리셋을 불러왔어요.`);
  };
  const saveToBag = async () => {
    await addBagItem({ id: makeId("bag"), name: name.trim() || "새 스프라이트", kind: "sprite", color, shapes, savedAt: new Date().toISOString() });
    setNotice("나의 가방에 저장했어요.");
  };
  const previewSound = (sound: SoundAsset) => {
    if (Platform.OS !== "web") { setNotice("사운드는 저장할 수 있지만 미리듣기는 웹 브라우저에서만 지원돼요."); return; }
    try {
      const AudioContextClass = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
      if (!AudioContextClass) { setNotice("이 브라우저에서는 Web Audio 미리듣기를 지원하지 않아요."); return; }
      const context = new AudioContextClass(); const oscillator = context.createOscillator(); const gain = context.createGain();
      oscillator.frequency.value = sound.frequency; oscillator.type = "sine"; gain.gain.setValueAtTime(0.12, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + sound.duration); oscillator.connect(gain); gain.connect(context.destination);
      oscillator.start(); oscillator.stop(context.currentTime + sound.duration); oscillator.onended = () => void context.close(); setNotice(`${sound.name} 미리듣기`);
    } catch { setNotice("오디오 재생을 시작할 수 없어요. 브라우저 설정을 확인해 주세요."); }
  };
  const addSound = () => setSounds((items) => [...items, { id: makeId("sound"), name: "새 소리", frequency: 523, duration: 0.3 }]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.header}><View><Text style={styles.kicker}>ASSET WORKSHOP</Text><Text style={styles.title}>에셋 만들기</Text></View><View style={styles.headerMark}><Text style={styles.headerMarkText}>✎</Text></View></View>
        <Text style={styles.subtitle}>스프라이트 모양과 효과음을 만들고 관리해요.</Text>
        <View style={styles.tabs}>{([['shape', '모양'], ['sound', '소리']] as const).map(([key, label]) => <Pressable key={key} onPress={() => { setSelectedTab(key); if (params.panel) router.setParams({ panel: undefined }); }} style={[styles.tab, tab === key && styles.tabActive]}><Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text></Pressable>)}</View>
        {tab === "shape" ? <>
          <View style={styles.canvasCard}>
            <View style={styles.canvasHeader}><View><Text style={styles.cardTitle}>픽셀 작업대</Text><Text style={styles.cardSub}>빈 곳을 탭해 추가 · 도형을 드래그해 이동</Text></View><Text style={styles.canvasCount}>{shapes.length} / 24</Text></View>
            <View style={styles.canvas} onLayout={(event) => setCanvasWidth(event.nativeEvent.layout.width)} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderGrant={onCanvasStart} onResponderMove={onCanvasMove} accessibilityLabel="도형을 선택하고 움직이는 그리기 캔버스">
              <Svg width="100%" height="100%" viewBox="0 0 320 190" preserveAspectRatio="none" pointerEvents="none">
                <Rect x="0" y="0" width="320" height="190" fill="#F8F7F2" />
                {Array.from({ length: 9 }).map((_, i) => <Line key={`v${i}`} x1={i * 40} y1="0" x2={i * 40} y2="190" stroke="#EAE9E2" strokeWidth="1" />)}
                {Array.from({ length: 5 }).map((_, i) => <Line key={`h${i}`} x1="0" y1={i * 40} x2="320" y2={i * 40} stroke="#EAE9E2" strokeWidth="1" />)}
                {shapes.map((shape) => { const half = shape.size / 2; const stroke = shape.id === selectedId ? "#202034" : "none";
                  if (shape.kind === "circle") return <Circle key={shape.id} cx={shape.x} cy={shape.y} r={half} fill={shape.color} stroke={stroke} strokeWidth="3" />;
                  if (shape.kind === "line") return <Line key={shape.id} x1={shape.x-half} y1={shape.y-half} x2={shape.x+half} y2={shape.y+half} stroke={shape.color} strokeWidth={shape.id === selectedId ? 8 : 5} strokeLinecap="round" />;
                  if (shape.kind === "diamond") return <Polygon key={shape.id} points={`${shape.x},${shape.y-half} ${shape.x+half},${shape.y} ${shape.x},${shape.y+half} ${shape.x-half},${shape.y}`} fill={shape.color} stroke={stroke} strokeWidth="3" />;
                  return <Rect key={shape.id} x={shape.x-half} y={shape.y-half} width={shape.size} height={shape.size} rx="4" fill={shape.color} stroke={stroke} strokeWidth="3" />;
                })}
              </Svg>
              {shapes.length === 0 && <View pointerEvents="none" style={styles.canvasPrompt}><Text style={styles.canvasPromptIcon}>＋</Text><Text style={styles.canvasPromptText}>선택한 도형을 놓을게요</Text></View>}
            </View>
            <View style={styles.toolRow}>{TOOLS.map((item) => <Pressable key={item.kind} onPress={() => setTool(item.kind)} style={[styles.toolButton, tool === item.kind && styles.toolButtonActive]}><Text style={[styles.toolLabel, tool === item.kind && styles.toolLabelActive]}>{item.label}</Text></Pressable>)}</View>
            <View style={styles.paletteRow}><Text style={styles.paletteLabel}>색상</Text>{COLORS.map((item) => <Pressable key={item} onPress={() => { setColor(item); if (selectedId) setShapes((current) => current.map((s) => s.id === selectedId ? { ...s, color: item } : s)); }} style={[styles.colorButton, { backgroundColor: item }, color === item && styles.colorButtonSelected]} />)}</View>
            {selected ? <View style={styles.editRow}><Text style={styles.paletteLabel}>선택됨 · 크기 {selected.size}</Text><Pressable onPress={() => setShapes((items) => items.map((s) => s.id === selectedId ? { ...s, size: Math.max(8, s.size - 4) } : s))} style={styles.smallButton}><Text>−</Text></Pressable><Pressable onPress={() => setShapes((items) => items.map((s) => s.id === selectedId ? { ...s, size: Math.min(100, s.size + 4) } : s))} style={styles.smallButton}><Text>＋ 크기</Text></Pressable><Pressable onPress={() => { setShapes((items) => items.filter((s) => s.id !== selectedId)); setSelectedId(null); }} style={styles.deleteButton}><Text style={styles.deleteText}>삭제</Text></Pressable></View> : <Text style={styles.hint}>도형을 선택하면 크기 조절과 삭제 도구가 나타나요.</Text>}
            <Pressable onPress={() => { setShapes([]); setSelectedId(null); }} style={styles.clearButton}><Text style={styles.clearText}>캔버스 비우기</Text></Pressable>
          </View>
          <View style={styles.presetSection}><View style={styles.sectionHeading}><View><Text style={styles.cardTitle}>프리셋 보관함</Text><Text style={styles.cardSub}>한 번 탭해서 캔버스로 가져오기</Text></View><Text style={styles.presetCount}>03 PRESETS</Text></View><View style={styles.presetRow}>{PRESETS.map((preset) => <Pressable key={preset.name} onPress={() => applyPreset(preset)} style={styles.presetCard}><View style={styles.presetPreview}><Text style={{ color: preset.shapes[0].color, fontSize: 25, fontWeight: "900" }}>{preset.name === "코인" ? "●" : preset.name === "픽셀 별" ? "◆" : "♥"}</Text></View><Text style={styles.presetName}>{preset.name}</Text></Pressable>)}</View></View>
          <View style={styles.saveCard}><Text style={styles.cardTitle}>나의 가방에 넣기</Text><Text style={styles.cardSub}>이 스프라이트는 학습용 그림 데이터예요. PSP 하드웨어 기능을 직접 제어하진 않아요.</Text><TextInput value={name} onChangeText={setName} style={styles.nameInput} placeholder="에셋 이름" /><Pressable onPress={saveToBag} style={styles.saveButton}><Text style={styles.saveButtonText}>가방에 저장</Text></Pressable></View>
        </> : <View style={styles.soundCard}>
          <View style={styles.sectionHeading}><View><Text style={styles.cardTitle}>소리 보관함</Text><Text style={styles.cardSub}>이름, 주파수(Hz), 길이를 설정해 소리를 정의해요.</Text></View><Text style={styles.presetCount}>{sounds.length} SOUNDS</Text></View>
          {Platform.OS === "web" ? <Text style={styles.platformNote}>웹에서는 Web Audio로 간단한 톤을 미리 들을 수 있어요.</Text> : <Text style={styles.platformNote}>미리듣기는 웹 브라우저에서만 지원돼요. 이 기기에서는 사운드 정의를 저장·편집할 수 있어요.</Text>}
          {sounds.map((sound) => <View key={sound.id} style={styles.soundItem}><TextInput value={sound.name} onChangeText={(value) => setSounds((items) => items.map((s) => s.id === sound.id ? { ...s, name: value } : s))} style={styles.soundName} placeholder="소리 이름"/><View style={styles.soundFields}><View style={styles.field}><Text style={styles.fieldLabel}>주파수 Hz</Text><TextInput keyboardType="numeric" value={String(sound.frequency)} onChangeText={(value) => setSounds((items) => items.map((s) => s.id === sound.id ? { ...s, frequency: Math.max(20, Math.min(20000, Number(value) || 20)) } : s))} style={styles.numberInput}/></View><View style={styles.field}><Text style={styles.fieldLabel}>길이 초</Text><TextInput keyboardType="decimal-pad" value={String(sound.duration)} onChangeText={(value) => setSounds((items) => items.map((s) => s.id === sound.id ? { ...s, duration: Math.max(0.05, Math.min(5, Number(value) || 0.05)) } : s))} style={styles.numberInput}/></View><Pressable onPress={() => previewSound(sound)} style={styles.playButton}><Text style={styles.playText}>▶ 미리듣기</Text></Pressable><Pressable accessibilityLabel={`${sound.name} 삭제`} onPress={() => setSounds((items) => items.filter((s) => s.id !== sound.id))} style={styles.soundDelete}><Text style={styles.deleteText}>삭제</Text></Pressable></View></View>)}
          <Pressable onPress={addSound} style={styles.addSound}><Text style={styles.addSoundText}>＋ 소리 추가</Text></Pressable>
        </View>}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <View style={{ height: 8 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F6F5F0" }, page: { paddingHorizontal: 19, paddingTop: 14, paddingBottom: 18 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, kicker: { color: "#888798", fontSize: 9, letterSpacing: 1.5, fontWeight: "900" }, title: { color: "#202034", fontSize: 25, fontWeight: "900", marginTop: 3 }, headerMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#FFF1D7", alignItems: "center", justifyContent: "center" }, headerMarkText: { color: "#E79016", fontSize: 22, fontWeight: "900" }, subtitle: { color: "#77778A", fontSize: 11, marginTop: 5, marginBottom: 15 },
  tabs: { flexDirection: "row", gap: 8, marginBottom: 13 }, tab: { flex: 1, paddingVertical: 11, borderRadius: 12, backgroundColor: "#EAE9E2", alignItems: "center" }, tabActive: { backgroundColor: "#202034" }, tabText: { color: "#77778A", fontSize: 12, fontWeight: "900" }, tabTextActive: { color: "#FFFFFF" },
  canvasCard: { backgroundColor: "#FFFFFF", borderRadius: 21, padding: 14, borderWidth: 1, borderColor: "#E8E6DF" }, canvasHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }, cardTitle: { color: "#202034", fontSize: 14, fontWeight: "900" }, cardSub: { color: "#77778A", fontSize: 9, lineHeight: 14, marginTop: 3 }, canvasCount: { color: "#77778A", fontSize: 9, fontFamily: "monospace" }, canvas: { height: 190, borderRadius: 15, overflow: "hidden", borderWidth: 1, borderColor: "#E6E4DC", position: "relative" }, canvasPrompt: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }, canvasPromptIcon: { color: "#77778A", fontSize: 22, fontWeight: "600" }, canvasPromptText: { color: "#77778A", fontSize: 10, marginTop: 2 },
  toolRow: { flexDirection: "row", gap: 7, marginTop: 12 }, toolButton: { flex: 1, alignItems: "center", backgroundColor: "#F1F0EB", borderRadius: 10, paddingVertical: 9 }, toolButtonActive: { backgroundColor: "#202034" }, toolLabel: { color: "#77778A", fontSize: 10, fontWeight: "800" }, toolLabelActive: { color: "#FFFFFF" }, paletteRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 }, paletteLabel: { color: "#77778A", fontSize: 10, fontWeight: "800" }, colorButton: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: "#FFFFFF" }, colorButtonSelected: { borderColor: "#202034", transform: [{ scale: 1.1 }] }, editRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12, gap: 5 }, smallButton: { backgroundColor: "#F1F0EB", paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8 }, deleteButton: { backgroundColor: "#FCE7E9", paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8 }, deleteText: { color: "#CF4250", fontSize: 9, fontWeight: "900" }, hint: { color: "#9998A7", fontSize: 9, marginTop: 11 }, clearButton: { alignSelf: "flex-end", paddingHorizontal: 7, paddingVertical: 8, marginTop: 4 }, clearText: { color: "#77778A", fontSize: 9, fontWeight: "700" },
  presetSection: { marginTop: 19 }, sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 9 }, presetCount: { color: "#9998A7", fontFamily: "monospace", fontSize: 8, fontWeight: "700" }, presetRow: { flexDirection: "row", gap: 9 }, presetCard: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 15, padding: 8, borderWidth: 1, borderColor: "#E8E6DF" }, presetPreview: { height: 61, borderRadius: 10, backgroundColor: "#F8F7F2", alignItems: "center", justifyContent: "center" }, presetName: { color: "#202034", fontSize: 9, fontWeight: "800", textAlign: "center", marginTop: 7 }, saveCard: { backgroundColor: "#202034", borderRadius: 20, padding: 16, marginTop: 17 }, nameInput: { backgroundColor: "#FFFFFF", borderRadius: 10, color: "#202034", paddingHorizontal: 11, paddingVertical: 10, fontSize: 11, marginTop: 12 }, saveButton: { backgroundColor: "#F05A68", borderRadius: 11, alignItems: "center", paddingVertical: 11, marginTop: 9 }, saveButtonText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" }, notice: { color: "#4D8D49", fontSize: 10, marginTop: 8, textAlign: "center" },
  soundCard: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 14, borderWidth: 1, borderColor: "#E8E6DF" }, platformNote: { backgroundColor: "#F8F7F2", borderRadius: 10, color: "#77778A", fontSize: 10, lineHeight: 15, padding: 10, marginBottom: 10 }, soundItem: { borderWidth: 1, borderColor: "#E8E6DF", borderRadius: 13, padding: 10, marginTop: 9 }, soundName: { fontSize: 12, fontWeight: "800", color: "#202034", paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: "#EEEDE8" }, soundFields: { flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 8 }, field: { flex: 1 }, fieldLabel: { color: "#77778A", fontSize: 8, marginBottom: 4 }, numberInput: { backgroundColor: "#F8F7F2", borderRadius: 8, paddingHorizontal: 7, paddingVertical: 8, fontSize: 10, color: "#202034" }, playButton: { backgroundColor: "#E8F4E7", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 9 }, playText: { color: "#397E3C", fontSize: 9, fontWeight: "900" }, soundDelete: { backgroundColor: "#FCE7E9", borderRadius: 8, paddingHorizontal: 7, paddingVertical: 9 }, addSound: { alignItems: "center", backgroundColor: "#202034", borderRadius: 10, paddingVertical: 11, marginTop: 12 }, addSoundText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
});
