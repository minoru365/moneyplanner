import * as Haptics from "expo-haptics";
import React from "react";
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  applyNumericInputKey,
  type NumericInputKey,
} from "@/lib/numericInput";

export type NumericInputModalColors = {
  text: string;
  subText: string;
  background: string;
  card: string;
  surfaceSecondary?: string;
  border: string;
  separator?: string;
  tint: string;
  onTint?: string;
  tintSoft?: string;
};

type NumericInputModalProps = {
  visible: boolean;
  title: string;
  value: string;
  displayValue: string;
  placeholder: string;
  colors: NumericInputModalColors;
  allowOperators?: boolean;
  allowNegative?: boolean;
  onChange: (value: string) => void;
  onEvaluate?: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  pointsMode?: boolean;
  onDismiss?: () => void;
  switchField?: () => void;
  onMemo?: () => void;
  useNativeModal?: boolean;
};

const DIGIT_ROWS: NumericInputKey[][] = [
  ["7", "8", "9", "backspace"],
  ["4", "5", "6", "clear"],
  ["1", "2", "3"],
  ["0"],
];

// 演算記号は右端の縦一列にまとめ、上から ＋ － × ÷ の順に並べる。
// 記号が行をまたいで散らないぶん、狙って押しやすい。
// 押し出される ⌫ は最下段（0 の隣）へ置く。
const OPERATOR_ROWS: NumericInputKey[][] = [
  ["7", "8", "9", "+"],
  ["4", "5", "6", "-"],
  ["1", "2", "3", "*"],
  ["clear", "0", "backspace", "/"],
];

function getKeyLabel(key: NumericInputKey): string {
  if (key === "backspace") return "⌫";
  if (key === "clear") return "C";
  if (key === "*") return "×";
  if (key === "/") return "÷";
  return key;
}

export default function NumericInputModal({
  visible,
  title,
  value,
  displayValue,
  placeholder,
  colors,
  allowOperators = false,
  allowNegative = false,
  onChange,
  pointsMode = false,
  switchField,
  onMemo,
  onEvaluate,
  onDismiss,
  onCancel,
  onConfirm,
  useNativeModal = true,
}: NumericInputModalProps) {
  const points = pointsMode;
  const rows = allowOperators
    ? OPERATOR_ROWS
    : points
      ? OPERATOR_ROWS.map((row) => row.slice(0, 3))
      : DIGIT_ROWS;
  const surfaceBg = colors.surfaceSecondary ?? colors.background;
  const separatorColor = colors.separator ?? colors.border;
  const onTintColor = colors.onTint ?? "#FFFFFF";

  const handlePress = (key: NumericInputKey) => {
    playKeyFeedback();
    onChange(
      applyNumericInputKey(value, key, { allowOperators, allowNegative }),
    );
  };

  const content = visible ? (
    <View style={styles.overlay}>
      <SafeAreaView
        edges={["bottom"]}
        style={[
          styles.sheet,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.grabberRow}>
          <View
            style={[styles.grabber, { backgroundColor: colors.border }]}
          />
        </View>

        <View
          style={[styles.header, { borderBottomColor: separatorColor }]}
        >
          <TouchableOpacity onPress={onCancel} style={styles.headerButton}>
            <Text style={[styles.cancelText, { color: colors.subText }]}>
              閉じる
            </Text>
          </TouchableOpacity>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <TouchableOpacity onPress={onConfirm} style={styles.headerButton}>
            <Text style={[styles.doneText, { color: colors.tint }]}>完了</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.preview, { backgroundColor: surfaceBg }]}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            style={[
              styles.previewText,
              { color: value ? colors.text : colors.subText },
            ]}
          >
            {displayValue || placeholder}
          </Text>
        </View>

        <View style={styles.keypad}>
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.keyRow}>
              {row.map((key) => {
                const isOp = isOperatorKey(key);
                const isAction = key === "clear" || key === "backspace";
                return (
                  <TouchableOpacity
                    key={key}
                    activeOpacity={0.75}
                    style={[
                      styles.key,
                      {
                        backgroundColor: isOp
                          ? colors.tint
                          : isAction
                            ? surfaceBg
                            : colors.background,
                        borderColor: isOp ? colors.tint : colors.border,
                      },
                    ]}
                    onPress={() => handlePress(key)}
                  >
                    <Text
                      style={[
                        styles.keyText,
                        {
                          color: isOp
                            ? onTintColor
                            : isAction
                              ? colors.subText
                              : colors.text,
                        },
                      ]}
                    >
                      {getKeyLabel(key)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>

        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 14 }}>
          {onMemo && (
            <TouchableOpacity
              onPress={onMemo}
              style={{
                justifyContent: "center",
                paddingHorizontal: 6,
                marginBottom: 10,
              }}
            >
              <Text style={{ color: colors.tint, fontWeight: "700" }}>
                メモへ
              </Text>
            </TouchableOpacity>
          )}
          {switchField && (
            <TouchableOpacity
              onPress={switchField}
              style={[
                styles.evaluateButton,
                {
                  backgroundColor: surfaceBg,
                  marginHorizontal: 0,
                  paddingHorizontal: 12,
                },
              ]}
            >
              <Text style={{ color: colors.tint, fontWeight: "700" }}>
                {points ? "金額へ" : "ポイントへ"}
              </Text>
            </TouchableOpacity>
          )}
          {onEvaluate || points ? (
            <TouchableOpacity
              activeOpacity={0.85}
              style={[
                styles.evaluateButton,
                { backgroundColor: colors.tint, flex: 1, marginHorizontal: 0 },
              ]}
              onPress={() => {
                playKeyFeedback();
                if (points) onConfirm();
                else onEvaluate?.();
              }}
            >
              <Text style={[styles.evaluateButtonText, { color: onTintColor }]}>
                {points ? "確定" : "計算して確定"}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
  ) : null;

  if (!useNativeModal) {
    return content;
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onCancel}
      onDismiss={onDismiss}
    >
      {content}
    </Modal>
  );
}

function isOperatorKey(key: NumericInputKey): boolean {
  return key === "+" || key === "-" || key === "*" || key === "/";
}

function playKeyFeedback(): void {
  if (Platform.OS === "ios") {
    void Haptics.selectionAsync().catch(() => undefined);
  }
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.4)",
    zIndex: 20,
    elevation: 20,
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  grabberRow: {
    alignItems: "center",
    paddingTop: 8,
    paddingBottom: 2,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  header: {
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  headerButton: { minWidth: 64, paddingVertical: 10 },
  cancelText: { fontSize: 16, fontWeight: "500" },
  doneText: { fontSize: 16, fontWeight: "700", textAlign: "right" },
  title: { fontSize: 16, fontWeight: "700" },
  preview: {
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 10,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  previewText: {
    fontSize: 32,
    fontWeight: "700",
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  evaluateButton: {
    marginHorizontal: 14,
    marginTop: 2,
    marginBottom: 12,
    borderRadius: 14,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  evaluateButtonText: { fontSize: 16, fontWeight: "700" },
  keypad: { paddingHorizontal: 14, paddingBottom: 10, gap: 8 },
  keyRow: { flexDirection: "row", gap: 8 },
  key: {
    flex: 1,
    minHeight: 54,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  keyText: {
    fontSize: 22,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
});
