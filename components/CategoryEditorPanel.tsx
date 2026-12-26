import React, { useMemo, useState } from "react";
import {
  Alert,
  InputAccessoryView,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import MoneyInputModal from "@/components/MoneyInputModal";
import { IconSymbol } from "@/components/ui/IconSymbol";
import { CategoryBadge } from "@/components/ui/IosPrimitives";
import {
  ALL_CATEGORY_ICON_OPTIONS,
  CATEGORY_ICON_GROUPS,
  findCategoryIconGroupId,
} from "@/constants/CategoryIcons";
import type { AppTheme } from "@/constants/Themes";
import type { TransactionType } from "@/lib/firestore";
import { formatBudgetInputDisplay } from "@/lib/settingsKeyboardAccessory";

export type CategoryEditorSubmitPayload = {
  id: string | null;
  pendingCreateId?: string;
  name: string;
  color: string;
  icon: string;
  budget: string;
  initialBudget: string;
};

export type CategoryEditorInitialDraft = {
  id: string | null;
  pendingCreateId?: string;
  name: string;
  color: string;
  icon: string;
  budget: string;
};

type CategoryEditorPanelProps = {
  colors: AppTheme;
  activeType: TransactionType;
  presetColors: readonly string[];
  initialDraft: CategoryEditorInitialDraft;
  submitLabel: string;
  canDelete: boolean;
  disabled: boolean;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (payload: CategoryEditorSubmitPayload) => void;
  onDelete: () => void;
};

const CATEGORY_NAME_ACCESSORY_ID = "settings-category-name-accessory";

function CategoryEditorPanelInner({
  colors,
  activeType,
  presetColors,
  initialDraft,
  submitLabel,
  canDelete,
  disabled,
  saving,
  onCancel,
  onSubmit,
  onDelete,
}: CategoryEditorPanelProps) {
  const [name, setName] = useState(initialDraft.name);
  const [color, setColor] = useState(initialDraft.color);
  const [icon, setIcon] = useState(initialDraft.icon);
  const [iconGroupId, setIconGroupId] = useState(() =>
    findCategoryIconGroupId(initialDraft.icon),
  );
  const [budget, setBudget] = useState(initialDraft.budget);
  const [showBudgetModal, setShowBudgetModal] = useState(false);

  const activeGroup = useMemo(
    () =>
      CATEGORY_ICON_GROUPS.find((g) => g.id === iconGroupId) ??
      CATEGORY_ICON_GROUPS[0],
    [iconGroupId],
  );

  const selectedIconLabel = useMemo(() => {
    if (!icon) return "アイコンなし（色のみ）";
    const found = ALL_CATEGORY_ICON_OPTIONS.find((opt) => opt.name === icon);
    return `アイコン: ${found?.label ?? "選択済み"}`;
  }, [icon]);

  const isBusy = disabled || saving;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: colors.surfaceSecondary,
              borderColor: colors.border,
            },
          ]}
        >
          <CategoryBadge color={color} icon={icon} size={40} />
          <View style={styles.previewTextWrap}>
            <Text
              style={[styles.previewName, { color: colors.text }]}
              numberOfLines={1}
            >
              {name.trim() || "新しいカテゴリ"}
            </Text>
            <Text
              style={[styles.previewMeta, { color: colors.subText }]}
              numberOfLines={1}
            >
              {selectedIconLabel}
            </Text>
          </View>
        </View>

        <Text style={[styles.groupLabel, { color: colors.subText }]}>
          カテゴリ名
        </Text>
        <TextInput
          style={[
            styles.textInput,
            { borderColor: colors.border, color: colors.text },
          ]}
          value={name}
          onChangeText={setName}
          placeholder="カテゴリ名"
          placeholderTextColor={colors.subText}
          maxLength={20}
          returnKeyType="done"
          blurOnSubmit
          onSubmitEditing={Keyboard.dismiss}
          inputAccessoryViewID={
            Platform.OS === "ios" ? CATEGORY_NAME_ACCESSORY_ID : undefined
          }
        />

        <Text style={[styles.groupLabel, { color: colors.subText }]}>色</Text>
        <View style={styles.colorGrid}>
          {presetColors.map((c) => {
            const isSelectedColor = color === c;
            return (
              <TouchableOpacity
                key={c}
                style={[
                  styles.colorSwatch,
                  { backgroundColor: c },
                  isSelectedColor && [
                    styles.colorSwatchSelected,
                    { borderColor: colors.text },
                  ],
                  isBusy && styles.disabledControl,
                ]}
                disabled={isBusy}
                onPress={() => setColor(c)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelectedColor }}
              >
                {isSelectedColor ? (
                  <IconSymbol name="checkmark" size={14} color="#FFFFFF" />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.iconPickerHeader}>
          <Text
            style={[
              styles.groupLabel,
              styles.iconPickerHeaderLabel,
              { color: colors.subText },
            ]}
          >
            アイコン
          </Text>
          <TouchableOpacity
            style={[
              styles.iconNoneChip,
              {
                borderColor: icon === "" ? colors.tint : colors.border,
                backgroundColor:
                  icon === "" ? colors.tintSoft : colors.surfaceSecondary,
              },
              isBusy && styles.disabledControl,
            ]}
            disabled={isBusy}
            onPress={() => setIcon("")}
            accessibilityRole="button"
            accessibilityLabel="アイコンなし（色のみ）"
            accessibilityState={{ selected: icon === "" }}
          >
            <View
              style={[styles.iconNoneDot, { backgroundColor: color }]}
            />
            <Text
              style={[
                styles.iconNoneChipText,
                { color: icon === "" ? colors.tint : colors.subText },
              ]}
            >
              色のみ
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.iconGroupRow}
        >
          {CATEGORY_ICON_GROUPS.map((group) => {
            const isActiveGroup = group.id === iconGroupId;
            return (
              <TouchableOpacity
                key={group.id}
                style={[
                  styles.iconGroupTab,
                  {
                    backgroundColor: isActiveGroup
                      ? colors.tint
                      : colors.surfaceSecondary,
                  },
                ]}
                onPress={() => setIconGroupId(group.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActiveGroup }}
              >
                <Text
                  style={[
                    styles.iconGroupTabText,
                    {
                      color: isActiveGroup ? colors.onTint : colors.subText,
                    },
                  ]}
                >
                  {group.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.iconOptionGrid}>
          {activeGroup.icons.map((option) => {
            const isSelected = icon === option.name;
            return (
              <TouchableOpacity
                key={option.name}
                style={[
                  styles.iconOptionTile,
                  {
                    backgroundColor: isSelected
                      ? color + "22"
                      : colors.surfaceSecondary,
                    borderColor: isSelected ? color : colors.border,
                  },
                  isBusy && styles.disabledControl,
                ]}
                disabled={isBusy}
                onPress={() => setIcon(option.name)}
                accessibilityRole="button"
                accessibilityLabel={`アイコン ${option.label}`}
                accessibilityState={{ selected: isSelected }}
              >
                <IconSymbol
                  name={option.name}
                  size={21}
                  color={isSelected ? color : colors.text}
                />
                <Text
                  style={[
                    styles.iconOptionLabel,
                    {
                      color: isSelected ? colors.text : colors.subText,
                      fontWeight: isSelected ? "700" : "500",
                    },
                  ]}
                  numberOfLines={1}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {activeType === "expense" ? (
          <>
            <Text style={[styles.groupLabel, { color: colors.subText }]}>
              月次予算
            </Text>
            <TouchableOpacity
              style={[
                styles.textInput,
                styles.numericInputButton,
                { borderColor: colors.border },
                isBusy && styles.disabledControl,
              ]}
              disabled={isBusy}
              onPress={() => {
                Keyboard.dismiss();
                setShowBudgetModal(true);
              }}
            >
              <Text
                style={[
                  styles.numericInputButtonText,
                  { color: budget ? colors.text : colors.subText },
                ]}
              >
                {formatBudgetInputDisplay(budget) || "予算なし"}
              </Text>
            </TouchableOpacity>
          </>
        ) : null}

        <View
          style={[
            styles.editorFooter,
            { borderTopColor: colors.border },
          ]}
        >
          <TouchableOpacity
            style={[styles.formButton, { borderColor: colors.border }]}
            disabled={saving}
            onPress={onCancel}
          >
            <Text style={[styles.formButtonText, { color: colors.subText }]}>
              キャンセル
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.formButton,
              {
                backgroundColor: isBusy ? colors.border : colors.tint,
                borderColor: isBusy ? colors.border : colors.tint,
              },
            ]}
            disabled={isBusy}
            onPress={() =>
              onSubmit({
                id: initialDraft.id,
                pendingCreateId: initialDraft.pendingCreateId,
                name,
                color,
                icon,
                budget,
                initialBudget: initialDraft.budget,
              })
            }
          >
            <Text style={[styles.formButtonText, { color: colors.onTint }]}>
              {saving ? "保存中…" : submitLabel}
            </Text>
          </TouchableOpacity>
        </View>

        {canDelete ? (
          <TouchableOpacity
            style={[
              styles.editorDeleteButton,
              {
                borderColor: colors.danger,
                backgroundColor: colors.dangerSoft,
              },
              isBusy && styles.disabledControl,
            ]}
            disabled={isBusy}
            onPress={onDelete}
          >
            <Text
              style={[
                styles.editorDeleteButtonText,
                { color: colors.danger },
              ]}
            >
              このカテゴリを削除
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <MoneyInputModal
        visible={showBudgetModal}
        title="月次予算"
        value={budget}
        placeholder="予算なし"
        colors={colors}
        allowOperators
        allowNegative={false}
        onChange={setBudget}
        emptyValue={null}
        onInvalidExpression={() =>
          Alert.alert("エラー", "計算式を確認してください")
        }
        onCancel={() => setShowBudgetModal(false)}
        onConfirm={() => setShowBudgetModal(false)}
        useNativeModal={false}
      />

      {Platform.OS === "ios" ? (
        <InputAccessoryView nativeID={CATEGORY_NAME_ACCESSORY_ID}>
          <View
            style={[
              styles.keyboardAccessory,
              { backgroundColor: colors.card, borderTopColor: colors.border },
            ]}
          >
            <View style={styles.keyboardAccessoryPreviewWrap}>
              <Text
                style={[
                  styles.keyboardAccessoryLabel,
                  { color: colors.subText },
                ]}
              >
                カテゴリ名
              </Text>
              <Text
                style={[styles.keyboardAccessoryValue, { color: colors.text }]}
                numberOfLines={1}
              >
                {name || "未入力"}
              </Text>
            </View>
            <TouchableOpacity onPress={Keyboard.dismiss}>
              <Text
                style={[styles.keyboardAccessoryDone, { color: colors.tint }]}
              >
                入力完了
              </Text>
            </TouchableOpacity>
          </View>
        </InputAccessoryView>
      ) : null}
    </View>
  );
}

const CategoryEditorPanel = React.memo(CategoryEditorPanelInner);
export default CategoryEditorPanel;

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    padding: 16,
    paddingBottom: 24,
  },
  disabledControl: { opacity: 0.45 },
  previewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 4,
  },
  previewTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  previewName: { fontSize: 16, fontWeight: "700" },
  previewMeta: { fontSize: 12 },
  groupLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 10,
    marginBottom: 6,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  numericInputButton: {
    minHeight: 43,
    justifyContent: "center",
  },
  numericInputButtonText: { fontSize: 15, fontVariant: ["tabular-nums"] },
  colorGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 6,
    marginBottom: 12,
  },
  colorSwatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  colorSwatchSelected: {
    borderWidth: 2,
  },
  iconPickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: 8,
  },
  iconPickerHeaderLabel: {
    marginTop: 0,
    marginBottom: 0,
  },
  iconNoneChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  iconNoneDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  iconNoneChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  iconGroupRow: {
    flexDirection: "row",
    gap: 6,
    paddingBottom: 10,
  },
  iconGroupTab: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  iconGroupTabText: {
    fontSize: 12,
    fontWeight: "600",
  },
  iconOptionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  iconOptionTile: {
    width: "31%",
    minHeight: 60,
    borderWidth: 1.5,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    paddingVertical: 8,
    gap: 4,
  },
  iconOptionLabel: {
    fontSize: 11,
  },
  editorFooter: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  formButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  formButtonText: { fontSize: 14, fontWeight: "600" },
  editorDeleteButton: {
    marginTop: 22,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: "center",
  },
  editorDeleteButtonText: {
    fontSize: 14,
    fontWeight: "600",
  },
  keyboardAccessory: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  keyboardAccessoryPreviewWrap: { flex: 1 },
  keyboardAccessoryLabel: {
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 2,
  },
  keyboardAccessoryValue: { fontSize: 14, fontWeight: "500" },
  keyboardAccessoryDone: { fontSize: 16, fontWeight: "600" },
});
