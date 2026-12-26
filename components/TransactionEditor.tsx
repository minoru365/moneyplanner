import DateTimePicker from "@react-native-community/datetimepicker";
import React, { useMemo, useState } from "react";
import {
  Alert,
  InputAccessoryView,
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import MoneyInputModal from "@/components/MoneyInputModal";
import { IconSymbol } from "@/components/ui/IconSymbol";
import {
  CategoryBadge,
  getCardShadow,
  IosGroupedSection,
  IosListRow,
  IosSegmentedControl,
} from "@/components/ui/IosPrimitives";
import type { AppTheme } from "@/constants/Themes";
import { TransactionType } from "@/lib/firestore";
import {
  buildVisibleStorePickerOptions,
  type StorePickerOption,
} from "@/lib/storeOptions";
import { formatTransactionAmountInputDisplay } from "@/lib/transactionAmountInput";
import {
  buildCategoryDisplayName,
  getBreakdownChoicesForCategory,
  getCategoryModalNextStep,
} from "@/lib/transactionEditorPresentation";

type EditorId = string | number;

type Account = {
  id: EditorId;
  name: string;
  balance: number;
};

type Category = {
  id: EditorId;
  name: string;
  color: string;
  icon?: string | null;
};

type Breakdown = {
  id: EditorId;
  categoryId: EditorId;
  name: string;
};

type CategoryModalStep = "category" | "breakdown";

const ACCOUNT_PICKER_PRELOAD_TIMEOUT_MS = 900;

type Props = {
  colors: AppTheme;
  type: TransactionType;
  amountRaw: string;
  date: string;
  categories: Category[];
  accounts: Account[];
  accountId: EditorId | null;
  categoryId: EditorId | null;
  breakdowns: Breakdown[];
  breakdownId: EditorId | null;
  storeName: string;
  storeOptions: StorePickerOption[];
  memo: string;
  points: number;
  onPointsChange: (value: number) => void;
  incomeColor: string;
  expenseColor: string;
  footerBottomPadding: number;
  isInsideModal?: boolean;
  onAccountPickerOpen?: () => void | Promise<unknown>;
  onStorePickerOpen?: () => void | Promise<unknown>;
  submitLabel: string;
  onTypeChange: (type: TransactionType) => void;
  onAmountRawChange: (amountRaw: string) => void;
  onDateChange: (date: string) => void;
  onAccountChange: (accountId: any) => void;
  onCategoryChange: (categoryId: any) => void;
  onBreakdownChange: (breakdownId: any) => void;
  onStoreChange: (storeName: string) => void;
  onMemoChange: (memo: string) => void;
  onSubmit: () => void;
};

function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function displayDate(dateStr: string): string {
  return dateStr.replace(/-/g, "/");
}

async function waitForOptionalPreload(
  preload?: () => void | Promise<unknown>,
): Promise<void> {
  if (!preload) return;

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      Promise.resolve(preload()).catch(() => undefined),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, ACCOUNT_PICKER_PRELOAD_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default function TransactionEditor({
  colors,
  type,
  amountRaw,
  date,
  categories,
  accounts,
  accountId,
  categoryId,
  breakdowns,
  breakdownId,
  storeName,
  storeOptions,
  memo,
  points,
  onPointsChange,
  incomeColor,
  expenseColor,
  footerBottomPadding,
  isInsideModal = false,
  onAccountPickerOpen,
  onStorePickerOpen,
  submitLabel,
  onTypeChange,
  onAmountRawChange,
  onDateChange,
  onAccountChange,
  onCategoryChange,
  onBreakdownChange,
  onStoreChange,
  onMemoChange,
  onSubmit,
}: Props) {
  const insets = useSafeAreaInsets();
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showAmountModal, setShowAmountModal] = useState(false);
  const memoRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const focusMemo = () => memoRef.current?.focus();
  const focusAfterDismiss = React.useRef(false);
  const closeKeypad = () => {
    setEditingPoints(false);
    setShowAmountModal(false);
  };
  const moveToMemo = () => {
    focusAfterDismiss.current = Platform.OS === "ios" && !isInsideModal;
    closeKeypad();
    if (!focusAfterDismiss.current) requestAnimationFrame(focusMemo);
  };
  const [editingPoints, setEditingPoints] = useState(false);
  const empty =
    !isInsideModal && !memo.trim() && !points && /^0*$/.test(amountRaw);
  const label = empty ? "金額を入力" : submitLabel;
  const chip = {
    backgroundColor: colors.card,
    borderRadius: 15,
    width: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  } as const;
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showStoreModal, setShowStoreModal] = useState(false);
  const [storeSearchQuery, setStoreSearchQuery] = useState("");
  const [categoryModalStep, setCategoryModalStep] =
    useState<CategoryModalStep>("category");
  const [modalBreakdownCategory, setModalBreakdownCategory] =
    useState<Category | null>(null);
  const [modalBreakdownChoices, setModalBreakdownChoices] = useState<
    Breakdown[]
  >([]);
  const [categorySelectionLoadingId, setCategorySelectionLoadingId] =
    useState<EditorId | null>(null);
  const [pendingBreakdown, setPendingBreakdown] = useState<Breakdown | null>(
    null,
  );
  const [isMemoFocused, setIsMemoFocused] = useState(false);
  const keyboardAccessoryViewId = "transaction-editor-keyboard-accessory";

  const activeColor = type === "income" ? incomeColor : expenseColor;
  const activeOnColor =
    type === "income" ? colors.onIncome : colors.onExpense;
  const activeSoftColor =
    type === "income" ? colors.incomeSoft : colors.expenseSoft;
  const amountDisplay = formatTransactionAmountInputDisplay(amountRaw);
  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) ?? null,
    [categories, categoryId],
  );
  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === accountId) ?? null,
    [accounts, accountId],
  );
  const selectedBreakdown = useMemo(
    () =>
      breakdowns.find((b) => b.id === breakdownId) ??
      (pendingBreakdown?.id === breakdownId ? pendingBreakdown : null),
    [breakdowns, breakdownId, pendingBreakdown],
  );
  const currentCategoryBreakdowns = useMemo(
    () => getBreakdownChoicesForCategory(categoryId, breakdowns),
    [breakdowns, categoryId],
  );
  const categoryDisplayName = selectedCategory
    ? buildCategoryDisplayName({
        categoryName: selectedCategory.name,
        breakdownName: selectedBreakdown?.name,
      })
    : "";
  const filteredStores = useMemo(() => {
    return buildVisibleStorePickerOptions(storeOptions, storeSearchQuery);
  }, [storeOptions, storeSearchQuery]);

  const exactStoreMatchExists = useMemo(
    () =>
      storeOptions.some(
        (s) =>
          s.name.trim().toLowerCase() === storeSearchQuery.trim().toLowerCase(),
      ),
    [storeOptions, storeSearchQuery],
  );

  const openStorePicker = () => {
    setStoreSearchQuery("");
    void onStorePickerOpen?.();
    setShowStoreModal(true);
  };

  const openAccountPicker = async () => {
    await waitForOptionalPreload(onAccountPickerOpen);
    setShowAccountModal(true);
  };

  const openCategoryPicker = () => {
    setCategoryModalStep("category");
    setModalBreakdownCategory(selectedCategory);
    setModalBreakdownChoices(currentCategoryBreakdowns);
    setCategorySelectionLoadingId(null);
    setShowCategoryModal(true);
  };

  const closeCategoryPicker = () => {
    setShowCategoryModal(false);
    setCategoryModalStep("category");
    setCategorySelectionLoadingId(null);
  };

  const handleCategorySelect = async (cat: Category) => {
    setCategorySelectionLoadingId(cat.id);
    try {
      const nextBreakdowns = getBreakdownChoicesForCategory(cat.id, breakdowns);
      setModalBreakdownCategory(cat);
      setModalBreakdownChoices(nextBreakdowns);

      if (getCategoryModalNextStep(nextBreakdowns.length) === "close") {
        onCategoryChange(cat.id);
        onBreakdownChange(null);
        setPendingBreakdown(null);
        closeCategoryPicker();
        return;
      }

      setCategoryModalStep("breakdown");
    } finally {
      setCategorySelectionLoadingId(null);
    }
  };

  const handleBreakdownSelect = (item: Breakdown) => {
    if (modalBreakdownCategory) {
      onCategoryChange(modalBreakdownCategory.id);
    }
    setPendingBreakdown(item);
    onBreakdownChange(item.id);
    closeCategoryPicker();
  };

  const sheetTopPadding = Platform.OS === "ios" ? 0 : insets.top;

  return (
    <>
      <View style={styles.container}>
        {/* 上部固定エリア：収入/支出・金額・メモ（スクロールで見切れない） */}
        <View
          style={[
            styles.fixedTop,
            {
              backgroundColor: colors.background,
              borderBottomColor: colors.separator,
            },
          ]}
        >
          <IosSegmentedControl
            colors={colors}
            value={type}
            onChange={onTypeChange}
            options={[
              {
                value: "income",
                label: "収入",
                activeColor: incomeColor,
                onActiveColor: colors.onIncome,
              },
              {
                value: "expense",
                label: "支出",
                activeColor: expenseColor,
                onActiveColor: colors.onExpense,
              },
            ]}
            style={styles.segmentWrap}
          />

          <TouchableOpacity
            activeOpacity={0.8}
            style={[
              styles.amountHeroCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
              getCardShadow(colors),
            ]}
            onPress={() => {
              Keyboard.dismiss();
              setShowAmountModal(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="金額を入力"
          >
            <View style={styles.amountHeroHeader}>
              <View
                style={[
                  styles.amountTypePill,
                  { backgroundColor: activeSoftColor },
                ]}
              >
                <Text
                  style={[styles.amountTypePillText, { color: activeColor }]}
                >
                  {type === "income" ? "収入金額" : "支出金額"}
                </Text>
              </View>
              <Text style={[styles.amountEditHint, { color: colors.subText }]}>
                タップして入力
              </Text>
            </View>
            <View style={styles.amountRow}>
              <Text style={[styles.yen, { color: activeColor }]}>¥</Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.5}
                style={[
                  styles.amountInputText,
                  { color: amountRaw ? activeColor : colors.subText },
                ]}
              >
                {amountDisplay.replace(/^¥/, "") || "0"}
              </Text>
            </View>
            {type === "expense" && points > 0 ? (
              <View
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: colors.tintSoft,
                  borderRadius: 8,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  marginTop: 4,
                  overflow: "hidden",
                }}
              >
                <Text
                  style={{
                    color: colors.tint,
                    fontSize: 13,
                    lineHeight: 18,
                    fontWeight: "700",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  P {points.toLocaleString("ja-JP")}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>

          <View
            style={[
              styles.memoCardOuter,
              {
                backgroundColor: colors.card,
                borderColor: isMemoFocused ? colors.tint : colors.border,
                borderWidth: isMemoFocused ? 1.5 : StyleSheet.hairlineWidth,
              },
              getCardShadow(colors),
            ]}
          >
            <View style={styles.memoRow}>
              <View
                style={[
                  styles.memoIconBadge,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <IconSymbol
                  name="note.text"
                  size={15}
                  color={colors.subText}
                />
              </View>
              <TextInput
                style={[styles.memoInput, { color: colors.text }]}
                ref={memoRef}
                value={memo}
                onChangeText={onMemoChange}
                onFocus={() => setIsMemoFocused(true)}
                onBlur={() => setIsMemoFocused(false)}
                placeholder="メモを入力（任意）"
                placeholderTextColor={colors.subText}
                multiline
                maxLength={100}
                returnKeyType="done"
                blurOnSubmit
                onSubmitEditing={Keyboard.dismiss}
                inputAccessoryViewID={
                  Platform.OS === "ios" ? keyboardAccessoryViewId : undefined
                }
              />
            </View>
            {Platform.OS === "ios" && isMemoFocused ? (
              <TouchableOpacity
                style={[
                  styles.memoDoneButton,
                  { borderTopColor: colors.separator },
                ]}
                onPress={Keyboard.dismiss}
              >
                <Text
                  style={[styles.memoDoneButtonText, { color: colors.tint }]}
                >
                  メモ入力を完了
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* 中央スクロールエリア：日付・口座・カテゴリ・お店 */}
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <IosGroupedSection colors={colors} style={styles.detailsGroup}>
            <IosListRow
              colors={colors}
              icon="calendar"
              iconColor={colors.tint}
              iconBg={colors.tintSoft}
              label="日付"
              value={displayDate(date)}
              showChevron
              onPress={() => {
                Keyboard.dismiss();
                setShowDatePicker(true);
              }}
            />
            <IosListRow
              colors={colors}
              icon="building.columns.fill"
              iconColor={colors.income}
              iconBg={colors.incomeSoft}
              label="口座"
              value={selectedAccount?.name}
              valuePlaceholder="選択する"
              showChevron
              showDivider
              onPress={() => {
                Keyboard.dismiss();
                void openAccountPicker();
              }}
            />
            <IosListRow
              colors={colors}
              icon={selectedCategory ? undefined : "tag.fill"}
              iconColor={colors.expense}
              iconBg={colors.expenseSoft}
              leading={
                selectedCategory ? (
                  <CategoryBadge
                    color={selectedCategory.color}
                    icon={selectedCategory.icon}
                    categoryName={selectedCategory.name}
                    size={30}
                  />
                ) : undefined
              }
              label="カテゴリ"
              value={categoryDisplayName}
              valuePlaceholder="選択する"
              showChevron
              showDivider
              onPress={() => {
                Keyboard.dismiss();
                openCategoryPicker();
              }}
            />
            {type === "expense" ? (
              <IosListRow
                colors={colors}
                icon="storefront.fill"
                iconColor={colors.warning}
                iconBg={colors.warningSoft}
                label="お店"
                value={storeName}
                valuePlaceholder="任意"
                showChevron={!storeName}
                showDivider
                trailing={
                  storeName ? (
                    <TouchableOpacity
                      style={styles.storeClearButton}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      onPress={() => onStoreChange("")}
                      accessibilityRole="button"
                      accessibilityLabel="お店をクリア"
                    >
                      <IconSymbol
                        name="xmark.circle.fill"
                        size={18}
                        color={colors.subText}
                      />
                    </TouchableOpacity>
                  ) : undefined
                }
                onPress={() => {
                  Keyboard.dismiss();
                  openStorePicker();
                }}
              />
            ) : null}
          </IosGroupedSection>

          {Platform.OS === "ios" && !isInsideModal ? (
            <Modal
              transparent
              animationType="slide"
              visible={showDatePicker}
              onRequestClose={() => setShowDatePicker(false)}
            >
              <View style={styles.datePickerOverlay}>
                <View
                  style={[
                    styles.datePickerContainer,
                    { backgroundColor: colors.card },
                  ]}
                >
                  <View
                    style={[
                      styles.datePickerHeader,
                      { borderBottomColor: colors.separator },
                    ]}
                  >
                    <TouchableOpacity
                      onPress={() => onDateChange(formatDate(new Date()))}
                    >
                      <Text
                        style={[styles.datePickerToday, { color: colors.tint }]}
                      >
                        今日
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                      <Text
                        style={[styles.datePickerDone, { color: colors.tint }]}
                      >
                        完了
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <DateTimePicker
                    value={new Date(date)}
                    mode="date"
                    display="spinner"
                    locale="ja-JP"
                    themeVariant={colors.mode}
                    onChange={(_, selected) => {
                      if (selected) onDateChange(formatDate(selected));
                    }}
                  />
                </View>
              </View>
            </Modal>
          ) : Platform.OS !== "ios" ? (
            showDatePicker && (
              <DateTimePicker
                value={new Date(date)}
                mode="date"
                display="default"
                onChange={(_, selected) => {
                  setShowDatePicker(false);
                  if (selected) onDateChange(formatDate(selected));
                }}
              />
            )
          ) : null}
        </ScrollView>

        {/* 下部固定 保存ボタン */}
        <View
          style={[
            styles.fixedBottom,
            {
              backgroundColor: colors.background,
              paddingBottom: footerBottomPadding,
              flexDirection: "row",
              gap: 7,
            },
          ]}
        >
          <TouchableOpacity
            style={chip}
            accessibilityRole="button"
            accessibilityLabel="メモを入力"
            onPress={focusMemo}
          >
            <IconSymbol name="note.text" size={23} color={colors.tint} />
          </TouchableOpacity>
          {type === "expense" && (
            <TouchableOpacity
              style={chip}
              accessibilityRole="button"
              accessibilityLabel="ポイントを入力"
              onPress={() => {
                Keyboard.dismiss();
                setEditingPoints(true);
                setShowAmountModal(true);
              }}
            >
              <Text
                style={{ fontWeight: "700", fontSize: 21, color: colors.tint }}
              >
                P
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            activeOpacity={0.85}
            style={[
              styles.submitButton,
              { flex: 1 },
              { backgroundColor: activeColor },
              getCardShadow(colors),
            ]}
            onPress={
              empty
                ? () => {
                    Keyboard.dismiss();
                    setShowAmountModal(true);
                  }
                : onSubmit
            }
            accessibilityRole="button"
            accessibilityLabel={label}
          >
            <Text style={[styles.submitButtonText, { color: activeOnColor }]}>
              {label}
            </Text>
          </TouchableOpacity>
        </View>

        {Platform.OS === "ios" && isInsideModal && showDatePicker ? (
          <View style={styles.datePickerOverlayAbsolute}>
            <View
              style={[
                styles.datePickerContainer,
                { backgroundColor: colors.card },
              ]}
            >
              <View
                style={[
                  styles.datePickerHeader,
                  { borderBottomColor: colors.separator },
                ]}
              >
                <TouchableOpacity
                  onPress={() => onDateChange(formatDate(new Date()))}
                >
                  <Text
                    style={[styles.datePickerToday, { color: colors.tint }]}
                  >
                    今日
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                  <Text style={[styles.datePickerDone, { color: colors.tint }]}>
                    完了
                  </Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={new Date(date)}
                mode="date"
                display="spinner"
                locale="ja-JP"
                themeVariant={colors.mode}
                onChange={(_, selected) => {
                  if (selected) onDateChange(formatDate(selected));
                }}
              />
            </View>
          </View>
        ) : null}

        <MoneyInputModal
          onMemo={moveToMemo}
          onDismiss={() => {
            if (focusAfterDismiss.current) {
              focusAfterDismiss.current = false;
              focusMemo();
            }
          }}
          switchField={
            type === "expense"
              ? () => setEditingPoints(!editingPoints)
              : undefined
          }
          visible={showAmountModal}
          pointsMode={editingPoints}
          title={editingPoints ? "ポイント使用" : "金額"}
          value={editingPoints ? (points ? String(points) : "") : amountRaw}
          placeholder="¥0"
          colors={colors}
          allowOperators={!editingPoints}
          emptyValue={editingPoints ? null : 0}
          useNativeModal={!isInsideModal}
          onChange={
            editingPoints
              ? (s) => onPointsChange(Number(s.slice(0, 8)))
              : onAmountRawChange
          }
          onInvalidExpression={() =>
            Alert.alert("エラー", "計算式を確認してください")
          }
          onCancel={closeKeypad}
          onConfirm={closeKeypad}
        />
      </View>

      {Platform.OS === "ios" ? (
        <InputAccessoryView nativeID={keyboardAccessoryViewId}>
          <View
            style={[
              styles.keyboardAccessory,
              { backgroundColor: colors.card, borderTopColor: colors.separator },
            ]}
          >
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

      {/* カテゴリ・内訳選択（iOS pageSheet） */}
      <Modal
        visible={showCategoryModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={closeCategoryPicker}
      >
        <View
          style={[
            styles.sheetContainer,
            { backgroundColor: colors.background, paddingTop: sheetTopPadding },
          ]}
        >
          <View
            style={[
              styles.sheetHeader,
              {
                backgroundColor: colors.card,
                borderBottomColor: colors.separator,
              },
            ]}
          >
            {categoryModalStep === "breakdown" ? (
              <TouchableOpacity
                style={styles.sheetHeaderSide}
                onPress={() => setCategoryModalStep("category")}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <IconSymbol
                  name="chevron.left"
                  size={18}
                  color={colors.tint}
                />
                <Text style={[styles.sheetHeaderAction, { color: colors.tint }]}>
                  戻る
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.sheetHeaderSide} />
            )}
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              {categoryModalStep === "breakdown"
                ? (modalBreakdownCategory?.name ?? "内訳を選択")
                : "カテゴリを選択"}
            </Text>
            <TouchableOpacity
              style={[styles.sheetHeaderSide, styles.sheetHeaderRight]}
              onPress={closeCategoryPicker}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text
                style={[
                  styles.sheetHeaderAction,
                  styles.sheetHeaderBold,
                  { color: colors.tint },
                ]}
              >
                閉じる
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.sheetScrollContent}>
            {categoryModalStep === "category" ? (
              <IosGroupedSection colors={colors}>
                {categories.map((cat, idx) => {
                  const isSelected = categoryId === cat.id;
                  return (
                    <IosListRow
                      key={cat.id}
                      colors={colors}
                      disabled={categorySelectionLoadingId !== null}
                      showDivider={idx > 0}
                      leading={
                        <CategoryBadge
                          color={cat.color}
                          icon={cat.icon}
                          categoryName={cat.name}
                          size={30}
                        />
                      }
                      label={cat.name}
                      trailing={
                        categorySelectionLoadingId === cat.id ? (
                          <Text
                            style={[
                              styles.sheetRowMeta,
                              { color: colors.subText },
                            ]}
                          >
                            確認中...
                          </Text>
                        ) : isSelected ? (
                          <IconSymbol
                            name="checkmark"
                            size={18}
                            color={cat.color}
                          />
                        ) : undefined
                      }
                      onPress={() => {
                        void handleCategorySelect(cat);
                      }}
                    />
                  );
                })}
              </IosGroupedSection>
            ) : (
              <IosGroupedSection
                colors={colors}
                title={`${modalBreakdownCategory?.name ?? ""} の内訳`}
              >
                {modalBreakdownChoices.map((item, idx) => {
                  const isSelected = breakdownId === item.id;
                  return (
                    <IosListRow
                      key={item.id}
                      colors={colors}
                      showDivider={idx > 0}
                      label={item.name}
                      trailing={
                        isSelected ? (
                          <IconSymbol
                            name="checkmark"
                            size={18}
                            color={modalBreakdownCategory?.color ?? colors.tint}
                          />
                        ) : undefined
                      }
                      onPress={() => handleBreakdownSelect(item)}
                    />
                  );
                })}
              </IosGroupedSection>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* 口座選択（iOS pageSheet） */}
      <Modal
        visible={showAccountModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowAccountModal(false)}
      >
        <View
          style={[
            styles.sheetContainer,
            { backgroundColor: colors.background, paddingTop: sheetTopPadding },
          ]}
        >
          <View
            style={[
              styles.sheetHeader,
              {
                backgroundColor: colors.card,
                borderBottomColor: colors.separator,
              },
            ]}
          >
            <View style={styles.sheetHeaderSide} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              口座を選択
            </Text>
            <TouchableOpacity
              style={[styles.sheetHeaderSide, styles.sheetHeaderRight]}
              onPress={() => setShowAccountModal(false)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text
                style={[
                  styles.sheetHeaderAction,
                  styles.sheetHeaderBold,
                  { color: colors.tint },
                ]}
              >
                閉じる
              </Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.sheetScrollContent}>
            <IosGroupedSection colors={colors}>
              {accounts.map((account, idx) => {
                const isSelected = accountId === account.id;
                return (
                  <IosListRow
                    key={account.id}
                    colors={colors}
                    showDivider={idx > 0}
                    icon="building.columns.fill"
                    iconColor={colors.income}
                    iconBg={colors.incomeSoft}
                    label={account.name}
                    value={`¥${account.balance.toLocaleString("ja-JP")}`}
                    valueColor={colors.subText}
                    trailing={
                      isSelected ? (
                        <IconSymbol
                          name="checkmark"
                          size={18}
                          color={colors.tint}
                        />
                      ) : undefined
                    }
                    onPress={() => {
                      onAccountChange(account.id);
                      setShowAccountModal(false);
                    }}
                  />
                );
              })}
            </IosGroupedSection>
          </ScrollView>
        </View>
      </Modal>

      {/* お店選択（iOS pageSheet） */}
      <Modal
        visible={showStoreModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowStoreModal(false)}
      >
        <View
          style={[
            styles.sheetContainer,
            { backgroundColor: colors.background, paddingTop: sheetTopPadding },
          ]}
        >
          <View
            style={[
              styles.sheetHeader,
              {
                backgroundColor: colors.card,
                borderBottomColor: colors.separator,
              },
            ]}
          >
            <View style={styles.sheetHeaderSide} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              お店を選択
            </Text>
            <TouchableOpacity
              style={[styles.sheetHeaderSide, styles.sheetHeaderRight]}
              onPress={() => setShowStoreModal(false)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text
                style={[
                  styles.sheetHeaderAction,
                  styles.sheetHeaderBold,
                  { color: colors.tint },
                ]}
              >
                閉じる
              </Text>
            </TouchableOpacity>
          </View>
          <View
            style={[
              styles.storeSearchWrap,
              {
                borderBottomColor: colors.separator,
                backgroundColor: colors.card,
              },
            ]}
          >
            <View
              style={[
                styles.storeSearchField,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <IconSymbol
                name="magnifyingglass"
                size={16}
                color={colors.subText}
              />
              <TextInput
                style={[styles.storeSearchInput, { color: colors.text }]}
                value={storeSearchQuery}
                onChangeText={setStoreSearchQuery}
                placeholder="お店名で検索または新しく入力"
                placeholderTextColor={colors.subText}
                autoFocus
                returnKeyType="done"
                blurOnSubmit={false}
              />
              {storeSearchQuery ? (
                <TouchableOpacity onPress={() => setStoreSearchQuery("")}>
                  <IconSymbol
                    name="xmark.circle.fill"
                    size={16}
                    color={colors.subText}
                  />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
          <ScrollView
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {storeSearchQuery.trim() !== "" && !exactStoreMatchExists ? (
              <TouchableOpacity
                activeOpacity={0.85}
                style={[
                  styles.addStoreButton,
                  { backgroundColor: colors.tint },
                ]}
                onPress={() => {
                  const name = storeSearchQuery.trim();
                  onStoreChange(name);
                  setShowStoreModal(false);
                }}
              >
                <Text
                  style={[
                    styles.addStoreButtonText,
                    { color: colors.onTint },
                  ]}
                >
                  「{storeSearchQuery.trim()}」を選択
                </Text>
              </TouchableOpacity>
            ) : null}
            {filteredStores.length === 0 && storeSearchQuery.trim() === "" ? (
              <Text style={[styles.storeEmptyText, { color: colors.subText }]}>
                候補のお店がありません
              </Text>
            ) : null}
            {filteredStores.length > 0 ? (
              <IosGroupedSection colors={colors}>
                {filteredStores.map((store, idx) => {
                  const isSelected =
                    storeName.trim() === store.name.trim();
                  return (
                    <IosListRow
                      key={store.id ?? store.name}
                      colors={colors}
                      showDivider={idx > 0}
                      icon="storefront"
                      iconColor={colors.subText}
                      iconBg={colors.surfaceSecondary}
                      label={store.name}
                      trailing={
                        isSelected ? (
                          <IconSymbol
                            name="checkmark"
                            size={18}
                            color={colors.tint}
                          />
                        ) : undefined
                      }
                      onPress={() => {
                        onStoreChange(store.name);
                        setShowStoreModal(false);
                      }}
                    />
                  );
                })}
              </IosGroupedSection>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, position: "relative" },
  fixedTop: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  scrollArea: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  segmentWrap: {
    marginBottom: 10,
  },
  amountHeroCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    marginBottom: 10,
  },
  amountHeroHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  amountTypePill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  amountTypePillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  amountEditHint: {
    fontSize: 11,
    fontWeight: "500",
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "baseline",
    minHeight: 42,
  },
  yen: {
    fontSize: 24,
    fontWeight: "700",
    marginRight: 6,
  },
  amountInputText: {
    flex: 1,
    fontSize: 36,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.6,
  },
  memoCardOuter: {
    borderRadius: 14,
    overflow: "hidden",
  },
  detailsGroup: {
    marginBottom: 4,
  },
  storeClearButton: {
    minWidth: 32,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  memoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 10,
  },
  memoIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  memoInput: {
    flex: 1,
    fontSize: 16,
    lineHeight: 20,
    minHeight: 32,
    maxHeight: 68,
    paddingVertical: 4,
  },
  memoDoneButton: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
    alignItems: "center",
  },
  memoDoneButtonText: { fontSize: 14, fontWeight: "700" },
  fixedBottom: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  submitButton: {
    borderRadius: 14,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  submitButtonText: {
    fontSize: 17,
    fontWeight: "700",
  },
  keyboardAccessory: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: "flex-end",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  keyboardAccessoryDone: { fontSize: 16, fontWeight: "600" },
  datePickerOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  datePickerOverlayAbsolute: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.4)",
    zIndex: 25,
    elevation: 25,
  },
  datePickerContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 24,
  },
  datePickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  datePickerToday: { fontSize: 16, fontWeight: "600" },
  datePickerDone: { fontSize: 16, fontWeight: "700" },
  sheetContainer: { flex: 1 },
  sheetHeader: {
    minHeight: 54,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sheetHeaderSide: {
    minWidth: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  sheetHeaderRight: {
    justifyContent: "flex-end",
  },
  sheetTitle: { fontSize: 17, fontWeight: "700" },
  sheetHeaderAction: { fontSize: 16, fontWeight: "500" },
  sheetHeaderBold: { fontWeight: "700" },
  sheetScrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  sheetRowMeta: {
    fontSize: 13,
    fontWeight: "600",
  },
  storeSearchWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  storeSearchField: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 40,
    gap: 8,
  },
  storeSearchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 8,
  },
  addStoreButton: {
    borderRadius: 14,
    minHeight: 48,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  addStoreButtonText: { fontSize: 15, fontWeight: "700" },
  storeEmptyText: { fontSize: 14, textAlign: "center", paddingVertical: 24 },
});
