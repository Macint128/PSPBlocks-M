import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Platform } from "react-native";
import { HapticTab } from "@/components/haptic-tab";

const INK = "#202034";
const MUTED = "#92919E";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 8 : Math.max(insets.bottom, 8);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarActiveTintColor: INK,
        tabBarInactiveTintColor: MUTED,
        tabBarLabelStyle: { fontSize: 9, fontWeight: "800", marginTop: 1 },
        tabBarStyle: {
          paddingTop: 7,
          paddingBottom: bottomPadding,
          height: 56 + bottomPadding,
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E8E6DF",
          borderTopWidth: 0.5,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "스튜디오", tabBarIcon: ({ color, size }) => <Ionicons name="code-slash" size={size} color={typeof color === "string" ? color : INK} /> }} />
      <Tabs.Screen name="agent" options={{ href: null, title: "AI", tabBarIcon: ({ color, size }) => <Ionicons name="sparkles-outline" size={size} color={typeof color === "string" ? color : INK} /> }} />
      <Tabs.Screen name="assets" options={{ href: null, title: "에셋", tabBarIcon: ({ color, size }) => <Ionicons name="color-palette-outline" size={size} color={typeof color === "string" ? color : INK} /> }} />
      <Tabs.Screen name="bag" options={{ href: null, title: "가방", tabBarIcon: ({ color, size }) => <Ionicons name="briefcase-outline" size={size} color={typeof color === "string" ? color : INK} /> }} />
      <Tabs.Screen name="build" options={{ href: null, title: "빌드", tabBarIcon: ({ color, size }) => <Ionicons name="terminal-outline" size={size} color={typeof color === "string" ? color : INK} /> }} />
    </Tabs>
  );
}
