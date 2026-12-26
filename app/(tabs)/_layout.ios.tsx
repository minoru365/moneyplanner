import { NativeTabs } from "expo-router/native-tabs";
import React from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAppTheme } from "@/hooks/useAppTheme";
import { getSceneTopPadding } from "@/lib/safeAreaLayout";

export default function TabLayout() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const contentStyle = {
    backgroundColor: colors.background,
    paddingTop: getSceneTopPadding(insets.top),
  };

  return (
    <NativeTabs
      tintColor={colors.tint}
      iconColor={{
        default: colors.tabIconDefault,
        selected: colors.tabIconSelected,
      }}
      labelStyle={{
        default: { color: colors.tabIconDefault },
        selected: { color: colors.tabIconSelected, fontWeight: "600" },
      }}
      blurEffect={
        colors.mode === "dark"
          ? "systemChromeMaterialDark"
          : "systemChromeMaterialLight"
      }
      minimizeBehavior="never"
      sidebarAdaptable={false}
    >
      <NativeTabs.Trigger
        name="index"
        contentStyle={contentStyle}
        disableAutomaticContentInsets
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: "plus.circle", selected: "plus.circle.fill" }}
        />
        <NativeTabs.Trigger.Label>記録</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="history"
        contentStyle={contentStyle}
        disableAutomaticContentInsets
      >
        <NativeTabs.Trigger.Icon sf="list.bullet" />
        <NativeTabs.Trigger.Label>履歴</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="summary"
        contentStyle={contentStyle}
        disableAutomaticContentInsets
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: "chart.bar", selected: "chart.bar.fill" }}
        />
        <NativeTabs.Trigger.Label>集計</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="settings"
        contentStyle={contentStyle}
        disableAutomaticContentInsets
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: "gearshape", selected: "gearshape.fill" }}
        />
        <NativeTabs.Trigger.Label>設定</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="help"
        contentStyle={contentStyle}
        disableAutomaticContentInsets
      >
        <NativeTabs.Trigger.Icon
          sf={{
            default: "questionmark.circle",
            selected: "questionmark.circle.fill",
          }}
        />
        <NativeTabs.Trigger.Label>ヘルプ</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
