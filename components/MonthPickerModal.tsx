import React from "react";
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { IconSymbol } from "@/components/ui/IconSymbol";
import type { AppTheme } from "@/constants/Themes";
import { shiftYearMonth } from "@/lib/monthPicker";

type MonthPickerModalProps = {
  visible: boolean;
  colors: Pick<
    AppTheme,
    "text" | "subText" | "card" | "border" | "tint" | "onTint" | "surfaceSecondary" | "separator"
  >;
  year: number;
  month: number;
  title: string;
  onClose: () => void;
  onChange: (year: number, month: number) => void;
};

const MONTH_LABELS = [
  "1月",
  "2月",
  "3月",
  "4月",
  "5月",
  "6月",
  "7月",
  "8月",
  "9月",
  "10月",
  "11月",
  "12月",
];

export default function MonthPickerModal({
  visible,
  colors,
  year,
  month,
  title,
  onClose,
  onChange,
}: MonthPickerModalProps) {
  const selectToday = () => {
    const today = new Date();
    onChange(today.getFullYear(), today.getMonth() + 1);
    onClose();
  };

  const selectMonth = (nextMonth: number) => {
    onChange(year, nextMonth);
    onClose();
  };

  const prevYear = () => {
    const next = shiftYearMonth(year, month, -12);
    onChange(next.year, next.month);
  };

  const nextYear = () => {
    const next = shiftYearMonth(year, month, 12);
    onChange(next.year, next.month);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View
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
            style={[styles.header, { borderBottomColor: colors.separator }]}
          >
            <TouchableOpacity onPress={selectToday} style={styles.headerBtn}>
              <Text style={[styles.headerAction, { color: colors.tint }]}>
                今月
              </Text>
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
            <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
              <Text
                style={[
                  styles.headerAction,
                  styles.headerDone,
                  { color: colors.tint },
                ]}
              >
                完了
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.yearRow}>
            <TouchableOpacity
              onPress={prevYear}
              style={[
                styles.yearButton,
                { backgroundColor: colors.surfaceSecondary },
              ]}
              accessibilityRole="button"
              accessibilityLabel="前年"
            >
              <IconSymbol name="chevron.left" size={18} color={colors.tint} />
            </TouchableOpacity>
            <Text style={[styles.yearLabel, { color: colors.text }]}>
              {year}年
            </Text>
            <TouchableOpacity
              onPress={nextYear}
              style={[
                styles.yearButton,
                { backgroundColor: colors.surfaceSecondary },
              ]}
              accessibilityRole="button"
              accessibilityLabel="翌年"
            >
              <IconSymbol name="chevron.right" size={18} color={colors.tint} />
            </TouchableOpacity>
          </View>

          <View style={styles.monthGrid}>
            {MONTH_LABELS.map((label, index) => {
              const nextMonth = index + 1;
              const isSelected = nextMonth === month;
              return (
                <TouchableOpacity
                  key={label}
                  activeOpacity={0.75}
                  style={[
                    styles.monthButton,
                    {
                      backgroundColor: isSelected
                        ? colors.tint
                        : colors.surfaceSecondary,
                    },
                  ]}
                  onPress={() => selectMonth(nextMonth)}
                >
                  <Text
                    style={[
                      styles.monthText,
                      { color: isSelected ? colors.onTint : colors.text },
                      isSelected && styles.monthTextSelected,
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingBottom: 28,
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
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: { minWidth: 56, paddingVertical: 4 },
  headerAction: { fontSize: 16, fontWeight: "600" },
  headerDone: { textAlign: "right", fontWeight: "700" },
  title: { fontSize: 16, fontWeight: "700" },
  yearRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
  },
  yearButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  yearLabel: {
    fontSize: 19,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  monthGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 14,
    gap: 8,
  },
  monthButton: {
    width: "31.5%",
    minHeight: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  monthText: { fontSize: 15, fontWeight: "600" },
  monthTextSelected: { fontWeight: "700" },
});
