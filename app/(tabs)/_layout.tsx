import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import React from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconSymbol, type IconSymbolName } from "@/components/ui/IconSymbol";
import { useAppTheme } from "@/hooks/useAppTheme";
import { getSceneTopPadding } from "@/lib/safeAreaLayout";

const TAB_ITEMS: Record<
  string,
  { title: string; icon: IconSymbolName }
> = {
  index: { title: "記録", icon: "plus.circle.fill" },
  history: { title: "履歴", icon: "list.bullet" },
  summary: { title: "集計", icon: "chart.bar.fill" },
  settings: { title: "設定", icon: "gearshape.fill" },
  help: { title: "ヘルプ", icon: "questionmark.circle.fill" },
};

function FloatingLiquidGlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
}: BottomTabBarProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  const glassStyle =
    Platform.OS === "web"
      ? ({
          backdropFilter: "blur(24px) saturate(180%)",
          WebkitBackdropFilter: "blur(24px) saturate(180%)",
          boxShadow:
            colors.mode === "dark"
              ? "0 10px 30px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.08)"
              : "0 8px 28px rgba(43, 30, 26, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.85)",
        } as unknown as ViewStyle)
      : {
          elevation: 6,
        };

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.floatingOuter,
        { bottom: Math.max(insets.bottom, 12) },
      ]}
    >
      <View
        style={[
          styles.floatingBar,
          {
            backgroundColor: colors.tabBarBackground,
            borderColor: colors.tabBarBorder,
          },
          glassStyle,
        ]}
      >
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const meta = TAB_ITEMS[route.name];
          if (!meta) return null;
          const { options } = descriptors[route.key];
          const label =
            typeof options.title === "string" ? options.title : meta.title;
          const color = isFocused
            ? colors.tabIconSelected
            : colors.tabIconDefault;

          const onPress = () => {
            const event = emitter.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={label}
              onPress={onPress}
              style={[
                styles.floatingTabItem,
                isFocused && {
                  backgroundColor: colors.tintSoft,
                },
              ]}
            >
              <IconSymbol name={meta.icon} size={22} color={color} />
              <Text
                style={[
                  styles.floatingTabLabel,
                  { color },
                  isFocused && styles.floatingTabLabelSelected,
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      tabBar={(props) => <FloatingLiquidGlassTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: colors.background,
          paddingTop: getSceneTopPadding(insets.top),
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "記録" }} />
      <Tabs.Screen name="history" options={{ title: "履歴" }} />
      <Tabs.Screen name="summary" options={{ title: "集計" }} />
      <Tabs.Screen name="settings" options={{ title: "設定" }} />
      <Tabs.Screen name="help" options={{ title: "ヘルプ" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  floatingOuter: {
    position: "absolute",
    left: 14,
    right: 14,
    alignItems: "center",
  },
  floatingBar: {
    width: "100%",
    maxWidth: 460,
    flexDirection: "row",
    alignItems: "center",
    padding: 5,
    borderRadius: 30,
    borderWidth: 1,
    gap: 2,
  },
  floatingTabItem: {
    flex: 1,
    minHeight: 50,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 5,
    paddingHorizontal: 2,
    gap: 2,
  },
  floatingTabLabel: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: -0.1,
  },
  floatingTabLabelSelected: {
    fontWeight: "700",
  },
});
