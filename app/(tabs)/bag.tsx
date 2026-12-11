import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { loadBag, loadSaveVariables, saveBag, saveSaveVariables } from "@/lib/psp/project-store";
import { makeId } from "@/lib/psp/types";
import type { BagItem, SaveVariable } from "@/lib/psp/types";

export default function BagScreen() {
  const [items, setItems] = useState<BagItem[]>([]);
  const [variables, setVariables] = useState<SaveVariable[]>([]);
  const [newName, setNewName] = useState("");
  const [newValue, setNewValue] = useState("0");
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([loadBag(), loadSaveVariables()]).then(([savedItems, savedVars]) => {
      if (!active) return;
      setItems(savedItems);
      setVariables(savedVars.length ? savedVars : [{ id: "save-coins", name: "coins", value: "0", type: "number" }]);
      setLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => { if (loaded) { void saveBag(items); void saveSaveVariables(variables); } }, [items, variables, loaded]);

  const addVariable = () => {
    const name = newName.trim().replace(/[^a-zA-Z0-9_]/g, "_");
    if (!name) { setNotice("변수 이름을 입력해 주세요."); return; }
    if (variables.some((item) => item.name === name)) { setNotice("같은 이름의 세이브 변수가 있어요."); return; }
    setVariables((current) => [...current, { id: makeId("save"), name, value: newValue, type: /^-?\d+(\.\d+)?$/.test(newValue) ? "number" : "text" }]);
    setNewName("");
    setNewValue("0");
    setNotice(`${name}을(를) PSP 세이브 데이터에 추가했어요.`);
  };

  const updateValue = (id: string, value: string) => setVariables((current) => current.map((item) => item.id === id ? { ...item, value, type: /^-?\d+(\.\d+)?$/.test(value) ? "number" : "text" } : item));

  const deleteVariable = (id: string) => {
    setVariables((current) => current.filter((item) => item.id !== id));
    setNotice("세이브 변수를 목록에서 삭제했어요.");
  };

  const deleteItem = (id: string) => setItems((current) => current.filter((item) => item.id !== id));

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.header}><View><Text style={styles.kicker}>MY TOOLBOX</Text><Text style={styles.title}>나의 가방</Text></View><View style={styles.bagMark}><Text style={styles.bagIcon}>▣</Text></View></View>
        <Text style={styles.subtitle}>내 에셋과 홈브루 세이브 변수를 모아둬요.</Text>

        <View style={styles.statsRow}><View style={styles.statCard}><Text style={styles.statNumber}>{items.length.toString().padStart(2, "0")}</Text><Text style={styles.statLabel}>저장한 에셋</Text></View><View style={styles.statCard}><Text style={styles.statNumber}>{variables.length.toString().padStart(2, "0")}</Text><Text style={styles.statLabel}>세이브 변수</Text></View></View>

        <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>저장한 스프라이트</Text><Text style={styles.sectionSub}>앱 안에서 관리하는 Sprite 표현</Text></View><Text style={styles.count}>{items.length} ITEMS</Text></View>
        <View style={styles.itemList}>
          {items.length === 0 ? <View style={styles.emptyCard}><Text style={styles.emptyIcon}>◇</Text><Text style={styles.emptyTitle}>가방이 아직 비어 있어요</Text><Text style={styles.emptyBody}>에셋 그리기 탭에서 도형을 만들어 저장해 보세요.</Text></View> : items.map((item) => (
            <View key={item.id} style={styles.itemCard}>
              <View style={styles.itemPreview}><View style={[styles.itemShape, { backgroundColor: item.color }]} /></View>
              <View style={styles.itemInfo}><Text style={styles.itemName}>{item.name}</Text><Text style={styles.itemMeta}>{item.kind === "sprite" ? "학습용 스프라이트" : "프리셋"} · {item.shapes.length} 도형</Text></View>
              <Pressable onPress={() => deleteItem(item.id)} style={styles.deleteButton}><Text style={styles.deleteText}>×</Text></Pressable>
            </View>
          ))}
        </View>

        <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>세이브 데이터 변수</Text><Text style={styles.sectionSub}>PSP 저장 데이터에 기록할 값의 모형</Text></View><View style={styles.saveTag}><Text style={styles.saveTagText}>SAVE</Text></View></View>
        <View style={styles.saveInfo}><Text style={styles.saveInfoIcon}>ⓘ</Text><Text style={styles.saveInfoText}>“클라우드 변수”처럼 유지되는 값을 홈브루에서는 PSP SaveData로 표현해요. 지금은 이 앱의 기기에 로컬 저장되며, PSP 파일로 내보내거나 클라우드 동기화하진 않아요.</Text></View>
        <View style={styles.variableList}>
          {variables.map((item) => <View key={item.id} style={styles.variableRow}><View style={styles.variableSymbol}><Text style={styles.variableSymbolText}>↳</Text></View><View style={styles.variableInfo}><Text style={styles.variableName}>{item.name}</Text><Text style={styles.variableType}>{item.type === "number" ? "정수 / 숫자" : "문자열"}</Text></View><TextInput value={item.value} onChangeText={(value) => updateValue(item.id, value)} style={styles.valueInput} selectTextOnFocus />
            <Pressable onPress={() => deleteVariable(item.id)} style={styles.deleteButton}><Text style={styles.deleteText}>×</Text></Pressable></View>)}
          {variables.length === 0 && <Text style={styles.emptyVars}>세이브 변수가 없습니다. 아래에서 추가해 보세요.</Text>}
        </View>
        <View style={styles.addCard}><Text style={styles.addTitle}>세이브 변수 추가</Text><View style={styles.inputRow}><TextInput value={newName} onChangeText={setNewName} placeholder="예: lives" autoCapitalize="none" style={[styles.addInput, { flex: 1.15 }]} /><TextInput value={newValue} onChangeText={setNewValue} placeholder="값" style={[styles.addInput, { flex: 0.85 }]} /></View><Pressable onPress={addVariable} style={styles.addButton}><Text style={styles.addButtonText}>＋ 변수 만들기</Text></Pressable>{notice ? <Text style={styles.notice}>{notice}</Text> : null}</View>
        <View style={{ height: 10 }} />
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
  bagMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#E8F2FF", alignItems: "center", justifyContent: "center" },
  bagIcon: { color: "#4C83CE", fontSize: 20, fontWeight: "900" },
  subtitle: { color: "#77778A", fontSize: 11, marginTop: 5, marginBottom: 15 },
  statsRow: { flexDirection: "row", gap: 10, marginBottom: 21 },
  statCard: { flex: 1, backgroundColor: "#202034", borderRadius: 16, padding: 14 },
  statNumber: { color: "#FFFFFF", fontSize: 24, fontWeight: "900", fontFamily: "monospace" },
  statLabel: { color: "#B9B9C8", fontSize: 9, marginTop: 3 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 9, marginTop: 2 },
  sectionTitle: { color: "#202034", fontSize: 14, fontWeight: "900" },
  sectionSub: { color: "#77778A", fontSize: 9, marginTop: 3 },
  count: { color: "#9493A2", fontSize: 8, fontFamily: "monospace", fontWeight: "800" },
  itemList: { gap: 8, marginBottom: 20 },
  emptyCard: { alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 17, borderWidth: 1, borderColor: "#E8E6DF", padding: 20 },
  emptyIcon: { color: "#B7B6C1", fontSize: 26 },
  emptyTitle: { color: "#202034", fontSize: 11, fontWeight: "900", marginTop: 7 },
  emptyBody: { color: "#77778A", fontSize: 9, marginTop: 4, textAlign: "center" },
  itemCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FFFFFF", padding: 9, borderRadius: 15, borderWidth: 1, borderColor: "#E8E6DF" },
  itemPreview: { width: 46, height: 46, borderRadius: 12, backgroundColor: "#F4F3EE", alignItems: "center", justifyContent: "center" },
  itemShape: { width: 21, height: 21, borderRadius: 6 },
  itemInfo: { flex: 1 },
  itemName: { color: "#202034", fontSize: 11, fontWeight: "900" },
  itemMeta: { color: "#77778A", fontSize: 9, marginTop: 3 },
  deleteButton: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#F1F0EB", alignItems: "center", justifyContent: "center" },
  deleteText: { color: "#77778A", fontSize: 18, lineHeight: 21 },
  saveTag: { backgroundColor: "#FFF0F0", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  saveTagText: { color: "#E15B68", fontFamily: "monospace", fontSize: 9, fontWeight: "900" },
  saveInfo: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#FFF6E7", borderRadius: 13, padding: 11, marginBottom: 8 },
  saveInfoIcon: { color: "#D99419", fontSize: 13, fontWeight: "900" },
  saveInfoText: { color: "#846334", fontSize: 9, lineHeight: 14, flex: 1 },
  variableList: { gap: 7 },
  variableRow: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 14, padding: 9, borderWidth: 1, borderColor: "#E8E6DF", gap: 8 },
  variableSymbol: { width: 30, height: 30, borderRadius: 10, backgroundColor: "#FFF0F0", alignItems: "center", justifyContent: "center" },
  variableSymbolText: { color: "#F05A68", fontSize: 17, fontWeight: "900" },
  variableInfo: { flex: 1 },
  variableName: { color: "#202034", fontSize: 11, fontWeight: "900", fontFamily: "monospace" },
  variableType: { color: "#77778A", fontSize: 8, marginTop: 3 },
  valueInput: { minWidth: 55, backgroundColor: "#F5F4F0", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, textAlign: "right", color: "#202034", fontSize: 10, fontFamily: "monospace" },
  emptyVars: { color: "#77778A", fontSize: 9, paddingVertical: 8 },
  addCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E8E6DF", borderRadius: 17, padding: 13, marginTop: 10 },
  addTitle: { color: "#202034", fontSize: 11, fontWeight: "900" },
  inputRow: { flexDirection: "row", gap: 7, marginTop: 9 },
  addInput: { backgroundColor: "#F6F5F0", borderRadius: 9, paddingHorizontal: 9, paddingVertical: 10, fontSize: 10, color: "#202034" },
  addButton: { borderRadius: 10, backgroundColor: "#202034", paddingVertical: 10, alignItems: "center", marginTop: 8 },
  addButtonText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  notice: { color: "#77778A", fontSize: 9, textAlign: "center", marginTop: 8 },
});
