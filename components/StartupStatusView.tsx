import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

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
        {!isError ? (
          <ActivityIndicator
            size="large"
            color={colors.tint}
            style={styles.spinner}
          />
        ) : null}

        <Text style={[styles.title, { color: colors.text }]}>{copy.title}</Text>
        <Text style={[styles.message, { color: colors.text }]}>
          {copy.message}
        </Text>

        <View
          style={[
            styles.hintBox,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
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
            style={[styles.retryButton, { backgroundColor: colors.tint }]}
          >
            <Text style={styles.retryButtonText}>再試行</Text>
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
  spinner: {
    marginBottom: 18,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 8,
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 16,
    textAlign: "center",
  },
  hintBox: {
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    width: "100%",
  },
  hintText: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  retryButton: {
    borderRadius: 10,
    minWidth: 140,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
});
