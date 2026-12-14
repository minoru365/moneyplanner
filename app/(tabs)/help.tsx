import React from "react";
import { NativeModules, Platform } from "react-native";

import HelpContentView from "@/components/HelpContentView";
import { useBottomTabOverflow } from "@/components/ui/TabBarBackground";
import { useAppTheme } from "@/hooks/useAppTheme";

export default function HelpScreen() {
  const { colors } = useAppTheme();
  const bottomTabOverflow = useBottomTabOverflow();
  const includeWatchAndSiri =
    Platform.OS === "ios" &&
    Boolean(NativeModules.NanboSiriBridge || NativeModules.NanboWatchBridge);

  return (
    <HelpContentView
      colors={colors}
      bottomPadding={bottomTabOverflow}
      includeWatchAndSiri={includeWatchAndSiri}
    />
  );
}
