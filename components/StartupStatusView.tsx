import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { IconSymbol } from "@/components/ui/IconSymbol";
import { getCardShadow } from "@/components/ui/IosPrimitives";
import { useAppTheme } from "@/hooks/useAppTheme";
import { getStartupStatusCopy } from "@/lib/startupFlow";

export type StartupStatusViewProps = {
  phase: "loading_server" | "retrying" | "error";
  onRetry?: () => void;
};

export default function StartupStatusView({
  phase,
  onRetry,
}: StartupStatusViewProps) {
  const { colors } = useAppTheme();
  const copy = getStartupStatusCopy(phase);
  const isError = phase === "error";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        {isError ? (
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: colors.dangerSoft },
            ]}
          >
            <IconSymbol name="wifi.slash" size={28} color={colors.danger} />
          </View>
        ) : (
          <ActivityIndicator
            size="large"
            color={colors.tint}
            style={styles.spinner}
          />
        )}

        <Text style={[styles.title, { color: colors.text }]}>{copy.title}</Text>
        <Text style={[styles.message, { color: colors.subText }]}>
          {copy.message}
        </Text>

        <View
          style={[
            styles.hintBox,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
            getCardShadow(colors),
          ]}
        >
          <Text style={[styles.hintText, { color: colors.subText }]}>
            {copy.hint}
          </Text>
        </View>

        {isError && onRetry ? (
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={({ pressed }) => [
              styles.retryButton,
              { backgroundColor: colors.tint },
              pressed && styles.retryButtonPressed,
            ]}
          >
            <Text style={[styles.retryButtonText, { color: colors.onTint }]}>
              再試行
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  content: {
    alignItems: "center",
    maxWidth: 340,
    width: "100%",
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  spinner: {
    marginBottom: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 8,
    textAlign: "center",
    letterSpacing: -0.3,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 18,
    textAlign: "center",
  },
  hintBox: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
    width: "100%",
  },
  hintText: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  retryButton: {
    borderRadius: 14,
    minHeight: 48,
    minWidth: 168,
    paddingHorizontal: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  retryButtonPressed: {
    opacity: 0.85,
  },
  retryButtonText: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
});
