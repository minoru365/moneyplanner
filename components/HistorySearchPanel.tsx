import DateTimePicker from "@react-native-community/datetimepicker";
import React, { useRef } from "react";
import {
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";

import { IconSymbol } from "@/components/ui/IconSymbol";
import { getCardShadow } from "@/components/ui/IosPrimitives";
import type { AppTheme } from "@/constants/Themes";

import {
    buildHistorySearchConditionSummary,
    type HistorySearchType,
} from "@/lib/historySearch";
import {
    shouldShowHistorySearchCategoryFilter,
    shouldShowHistorySearchStoreFilter,
} from "@/lib/historySearchPanelState";

export type HistorySearchDateTarget = "from" | "to";

type HistorySearchPanelColors = AppTheme;

type HistorySearchPanelProps = {
  colors: HistorySearchPanelColors;
  type: HistorySearchType;
  categoryName: string;
  breakdownName: string;
  accountName: string;
  storeName: string;
  memoQuery: string;
  fromDate: string | null;
  toDate: string | null;
  datePickerTarget: HistorySearchDateTarget | null;
  categoryOptions: string[];
  breakdownOptions: string[];
  accountOptions: string[];
  storeOptions: string[];
  expanded: boolean;
  pointsOnly?: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onTypeChange: (type: HistorySearchType) => void;
  onCategoryNameChange: (name: string) => void;
  onBreakdownNameChange: (name: string) => void;
  onAccountNameChange: (name: string) => void;
  onStoreNameChange: (name: string) => void;
  onMemoQueryChange: (query: string) => void;
  onFromDateChange: (date: string | null) => void;
  onToDateChange: (date: string | null) => void;
  onDatePickerTargetChange: (target: HistorySearchDateTarget | null) => void;
  onClearConditions: () => void;
  onSubmit: () => void;
};

function parseYMD(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return { y, m, d };
}

function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function displayDate(dateStr: string): string {
  return dateStr.replace(/-/g, "/");
}

function toLocalDate(dateStr: string): Date {
  const { y, m, d } = parseYMD(dateStr);
  return new Date(y, m - 1, d);
}

export default function HistorySearchPanel({
  colors,
  type,
  categoryName,
  breakdownName,
  accountName,
  storeName,
  memoQuery,
  fromDate,
  toDate,
  datePickerTarget,
  categoryOptions,
  breakdownOptions,
  accountOptions,
  storeOptions,
  expanded,
  pointsOnly,
  onExpandedChange,
  onTypeChange,
  onCategoryNameChange,
  onBreakdownNameChange,
  onAccountNameChange,
  onStoreNameChange,
  onMemoQueryChange,
  onFromDateChange,
  onToDateChange,
  onDatePickerTargetChange,
  onClearConditions,
  onSubmit,
}: HistorySearchPanelProps) {
  const summary = buildHistorySearchConditionSummary({
    type,
    categoryName,
    breakdownName,
    accountName,
    storeName,
    memoQuery,
    fromDate: fromDate ? displayDate(fromDate) : null,
    toDate: toDate ? displayDate(toDate) : null,
  });
  const hasConditions = summary.count > 0;
  const showCategoryFilter = shouldShowHistorySearchCategoryFilter(type);
  const showStoreFilter = shouldShowHistorySearchStoreFilter(type);

  // 別のピッカーが開いている状態で切り替えるときは一度閉じてからフレームをまたいで開く
  const pendingTarget = useRef<HistorySearchDateTarget | null>(null);
  const openDatePicker = (target: HistorySearchDateTarget) => {
    if (datePickerTarget !== null && datePickerTarget !== target) {
      // 現在開いているピッカーをまず閉じる
      pendingTarget.current = target;
      onDatePickerTargetChange(null);
      // 次のフレームで新しいピッカーを開く
      requestAnimationFrame(() => {
        onDatePickerTargetChange(pendingTarget.current);
        pendingTarget.current = null;
      });
    } else if (datePickerTarget === target) {
      // 同じボタンを再タップで閉じる
      onDatePickerTargetChange(null);
    } else {
      onDatePickerTargetChange(target);
    }
  };

  const getDatePickerValue = (target: HistorySearchDateTarget): Date =>
    toLocalDate(
      target === "from"
        ? (fromDate ?? formatDate(new Date()))
        : (toDate ?? formatDate(new Date())),
    );

  return (
    <View
      style={[
        styles.searchPanel,
        { backgroundColor: colors.card, borderColor: colors.border },
        getCardShadow(colors),
      ]}
    >
      <View style={styles.searchSummaryHeaderOuter}>
        <TouchableOpacity
          style={styles.searchSummaryHeader}
          onPress={() => onExpandedChange(!expanded)}
          activeOpacity={0.7}
        >
          <View
            style={[
              styles.searchLeadingIcon,
              { backgroundColor: colors.tintSoft },
            ]}
          >
            <IconSymbol name="magnifyingglass" size={15} color={colors.tint} />
          </View>
          <View style={styles.searchSummaryTextWrap}>
            <View style={styles.searchSummaryTitleRow}>
              <Text style={[styles.searchSummaryTitle, { color: colors.text }]}>
                検索条件
              </Text>
              {hasConditions ? (
                <View
                  style={[
                    styles.conditionBadge,
                    { backgroundColor: colors.tint },
                  ]}
                >
                  <Text
                    style={[
                      styles.conditionBadgeText,
                      { color: colors.onTint },
                    ]}
                  >
                    {summary.count}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={2}
              style={[
                styles.searchSummaryLabel,
                { color: hasConditions ? colors.text : colors.subText },
              ]}
            >
              {pointsOnly ? "ポイント利用 · " : ""}{summary.label.replace(/(\d{4})\/01\/01〜\1\/12\/31$/, "$1年")}
            </Text>
          </View>
          <IconSymbol
            name={expanded ? "chevron.up" : "chevron.down"}
            size={18}
            color={colors.subText}
          />
        </TouchableOpacity>
        {hasConditions ? (
          <TouchableOpacity
            style={[
              styles.searchClearIconButton,
              {
                borderColor: colors.border,
                backgroundColor: colors.surfaceSecondary,
              },
            ]}
            onPress={onClearConditions}
            accessibilityLabel="検索条件をクリア"
          >
            <IconSymbol
              name="xmark.circle.fill"
              size={15}
              color={colors.subText}
            />
            <Text
              style={[styles.searchClearIconLabel, { color: colors.subText }]}
            >
              クリア
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {!expanded ? null : (
        <>
          <ScrollView style={{flexGrow:0, minHeight:0}} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          <Text style={[styles.searchLabel, { color: colors.subText }]}>
            種別
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={[styles.searchChipRow, { marginBottom: 2 }]}>
              {(
                [
                  ["all", "指定なし"],
                  ["expense", "支出"],
                  ["income", "収入"],
                ] as const
              ).map(([value, label]) => (
                <TouchableOpacity
                  key={value}
                  style={[
                    styles.searchChip,
                    {
                      borderColor: type === value ? colors.tint : colors.border,
                      backgroundColor:
                        type === value ? colors.tint : "transparent",
                    },
                  ]}
                  onPress={() => onTypeChange(value)}
                >
                  <Text
                    style={[
                      styles.searchChipText,
                      { color: type === value ? colors.onTint : colors.subText },
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          {/* 口座は種別・カテゴリと独立した軸なので、カテゴリの絞り込み条件の外に置く。 */}
          {accountOptions.length > 0 ? (
            <>
              <Text style={[styles.searchLabel, { color: colors.subText }]}>
                口座
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.searchChipRow}>
                  <TouchableOpacity
                    style={[
                      styles.searchChip,
                      { borderColor: colors.border },
                      !accountName && { backgroundColor: colors.tint },
                    ]}
                    onPress={() => onAccountNameChange("")}
                  >
                    <Text
                      style={[
                        styles.searchChipText,
                        { color: accountName ? colors.text : colors.onTint },
                      ]}
                    >
                      指定なし
                    </Text>
                  </TouchableOpacity>
                  {accountOptions.map((name) => (
                    <TouchableOpacity
                      key={name}
                      style={[
                        styles.searchChip,
                        { borderColor: colors.border },
                        accountName === name && {
                          backgroundColor: colors.tint,
                        },
                      ]}
                      onPress={() => onAccountNameChange(name)}
                    >
                      <Text
                        style={[
                          styles.searchChipText,
                          { color: accountName === name ? colors.onTint : colors.text },
                        ]}
                      >
                        {name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </>
          ) : null}

          {showCategoryFilter ? (
            <>
              <Text style={[styles.searchLabel, { color: colors.subText }]}>
                カテゴリ
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.searchChipRow}>
                  <TouchableOpacity
                    style={[
                      styles.searchChip,
                      { borderColor: colors.border },
                      !categoryName && { backgroundColor: colors.tint },
                    ]}
                    onPress={() => {
                      onCategoryNameChange("");
                      onBreakdownNameChange("");
                      onStoreNameChange("");
                    }}
                  >
                    <Text
                      style={[
                        styles.searchChipText,
                        { color: categoryName ? colors.text : colors.onTint },
                      ]}
                    >
                      指定なし
                    </Text>
                  </TouchableOpacity>
                  {categoryOptions.map((name) => (
                    <TouchableOpacity
                      key={name}
                      style={[
                        styles.searchChip,
                        { borderColor: colors.border },
                        categoryName === name && {
                          backgroundColor: colors.tint,
                        },
                      ]}
                      onPress={() => {
                        onCategoryNameChange(name);
                        onBreakdownNameChange("");
                        onStoreNameChange("");
                      }}
                    >
                      <Text
                        style={[
                          styles.searchChipText,
                          {
                            color: categoryName === name ? colors.onTint : colors.text,
                          },
                        ]}
                      >
                        {name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              {!categoryName ? null : (
                <>
                  <Text style={[styles.searchLabel, { color: colors.subText }]}>
                    内訳
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.searchChipRow}>
                      <TouchableOpacity
                        style={[
                          styles.searchChip,
                          { borderColor: colors.border },
                          !breakdownName && { backgroundColor: colors.tint },
                        ]}
                        onPress={() => {
                          onBreakdownNameChange("");
                          onStoreNameChange("");
                        }}
                      >
                        <Text
                          style={[
                            styles.searchChipText,
                            { color: breakdownName ? colors.text : colors.onTint },
                          ]}
                        >
                          指定なし
                        </Text>
                      </TouchableOpacity>
                      {breakdownOptions.map((name) => (
                        <TouchableOpacity
                          key={name}
                          style={[
                            styles.searchChip,
                            { borderColor: colors.border },
                            breakdownName === name && {
                              backgroundColor: colors.tint,
                            },
                          ]}
                          onPress={() => onBreakdownNameChange(name)}
                        >
                          <Text
                            style={[
                              styles.searchChipText,
                              {
                                color:
                                  breakdownName === name ? colors.onTint : colors.text,
                              },
                            ]}
                          >
                            {name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                </>
              )}

              {showStoreFilter ? (
                <>
                  <Text style={[styles.searchLabel, { color: colors.subText }]}>
                    お店
                  </Text>
                  <TextInput
                    style={[
                      styles.searchInput,
                      { borderColor: colors.border, color: colors.text },
                    ]}
                    value={storeName}
                    onChangeText={onStoreNameChange}
                    placeholder="お店名を部分一致で検索"
                    placeholderTextColor={colors.subText}
                    returnKeyType="search"
                    onSubmitEditing={onSubmit}
                    autoCorrect={false}
                  />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={[styles.searchChipRow, { marginTop: 8 }]}>
                      <TouchableOpacity
                        style={[
                          styles.searchChip,
                          { borderColor: colors.border },
                          !storeName && { backgroundColor: colors.tint },
                        ]}
                        onPress={() => onStoreNameChange("")}
                      >
                        <Text
                          style={[
                            styles.searchChipText,
                            { color: storeName ? colors.text : colors.onTint },
                          ]}
                        >
                          指定なし
                        </Text>
                      </TouchableOpacity>
                      {storeOptions.map((name) => (
                        <TouchableOpacity
                          key={name}
                          style={[
                            styles.searchChip,
                            { borderColor: colors.border },
                            storeName === name && {
                              backgroundColor: colors.tint,
                            },
                          ]}
                          onPress={() => onStoreNameChange(name)}
                        >
                          <Text
                            style={[
                              styles.searchChipText,
                              {
                                color:
                                  storeName === name ? colors.onTint : colors.text,
                              },
                            ]}
                          >
                            {name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                </>
              ) : null}
            </>
          ) : null}

          <Text style={[styles.searchLabel, { color: colors.subText }]}>
            メモ
          </Text>
          <TextInput
            style={[
              styles.searchInput,
              { borderColor: colors.border, color: colors.text },
            ]}
            value={memoQuery}
            onChangeText={onMemoQueryChange}
            placeholder="メモを部分一致で検索"
            placeholderTextColor={colors.subText}
            returnKeyType="search"
            onSubmitEditing={onSubmit}
            autoCorrect={false}
          />

          <Text style={[styles.searchLabel, { color: colors.subText }]}>
            日付
          </Text>
          <View style={styles.searchDateRow}>
            <TouchableOpacity
              style={[styles.searchDateButton, { borderColor: colors.border }]}
              onPress={() => openDatePicker("from")}
            >
              <Text style={[styles.searchDateText, { color: colors.text }]}>
                {`開始: ${fromDate ? displayDate(fromDate) : "未指定"}`}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.searchDateButton, { borderColor: colors.border }]}
              onPress={() => openDatePicker("to")}
            >
              <Text style={[styles.searchDateText, { color: colors.text }]}>
                {`終了: ${toDate ? displayDate(toDate) : "未指定"}`}
              </Text>
            </TouchableOpacity>
          </View>
          {datePickerTarget ? (
            <View
              style={[
                styles.inlineDatePickerWrap,
                { borderColor: colors.border },
              ]}
            >
              <View
                style={[
                  styles.inlineDatePickerHeader,
                  { borderBottomColor: colors.border },
                ]}
              >
                <TouchableOpacity
                  onPress={() => {
                    if (datePickerTarget === "from") {
                      onFromDateChange(null);
                    } else {
                      onToDateChange(null);
                    }
                    onDatePickerTargetChange(null);
                  }}
                >
                  <Text
                    style={[styles.searchClearText, { color: colors.subText }]}
                  >
                    未指定にする
                  </Text>
                </TouchableOpacity>
                <View style={styles.inlineDatePickerHeaderActions}>
                  <TouchableOpacity
                    onPress={() => {
                      const today = formatDate(new Date());
                      if (datePickerTarget === "from") {
                        onFromDateChange(today);
                      } else {
                        onToDateChange(today);
                      }
                    }}
                  >
                    <Text
                      style={[styles.datePickerToday, { color: colors.tint }]}
                    >
                      今日
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => onDatePickerTargetChange(null)}
                  >
                    <Text
                      style={[styles.datePickerDone, { color: colors.tint }]}
                    >
                      完了
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
              <DateTimePicker
                value={getDatePickerValue(datePickerTarget)}
                mode="date"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                locale="ja-JP"
                themeVariant={colors.mode}
                onChange={(event, selected) => {
                  if (Platform.OS !== "ios") onDatePickerTargetChange(null);
                  if (event.type === "dismissed" || !selected) return;
                  const nextDate = formatDate(selected);
                  if (datePickerTarget === "from") {
                    onFromDateChange(nextDate);
                  } else {
                    onToDateChange(nextDate);
                  }
                }}
              />
            </View>
          ) : null}
          </ScrollView>
          <TouchableOpacity
            style={[
              styles.searchSubmitButton,
              { backgroundColor: colors.tint },
            ]}
            onPress={onSubmit}
          >
            <IconSymbol
              name="magnifyingglass"
              size={16}
              color={colors.onTint}
            />
            <Text
              style={[
                styles.searchSubmitButtonText,
                { color: colors.onTint },
              ]}
            >
              検索
            </Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  searchPanel: {
    flexShrink: 1,
    minHeight: 0,
    marginHorizontal: 16,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  searchLeadingIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  searchLabel: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
    marginTop: 10,
  },
  searchSummaryHeaderOuter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  searchSummaryHeader: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  searchSummaryTextWrap: { flex: 1, minWidth: 0 },
  searchClearIconButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    marginLeft: 8,
  },
  searchClearIconLabel: {
    fontSize: 11,
    fontWeight: "600",
  },
  searchSummaryTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 2,
  },
  searchSummaryTitle: { fontSize: 14, fontWeight: "600" },
  searchSummaryLabel: { fontSize: 12, fontWeight: "500" },
  conditionBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  conditionBadgeText: { fontSize: 11, fontWeight: "700" },
  searchChipRow: { flexDirection: "row", gap: 8, paddingRight: 8 },
  searchChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  searchChipText: { fontSize: 13, fontWeight: "600" },
  searchInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  searchDateRow: { flexDirection: "row", gap: 8 },
  searchDateButton: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchDateText: { fontSize: 13, fontWeight: "600" },
  searchClearButton: {
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  searchClearText: { fontSize: 14, fontWeight: "600" },
  searchSubmitButton: {
    marginTop: 12,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  searchSubmitButtonText: { fontSize: 15, fontWeight: "700" },
  inlineDatePickerWrap: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  inlineDatePickerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inlineDatePickerHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  datePickerToday: { fontSize: 15, fontWeight: "600" },
  datePickerDone: { fontSize: 17, fontWeight: "600" },
});
