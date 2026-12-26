import { query, where } from "@react-native-firebase/firestore";
import { useFocusEffect, useIsFocused } from "expo-router";
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    Alert,
    Animated,
    AppState,
    Easing,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";

import TransactionEditor from "@/components/TransactionEditor";
import { IconSymbol } from "@/components/ui/IconSymbol";
import { getCardShadow } from "@/components/ui/IosPrimitives";
import { useBottomTabOverflow } from "@/components/ui/TabBarBackground";
import { useAppTheme } from "@/hooks/useAppTheme";
import { useCachedStoreOptions } from "@/hooks/useCachedStoreOptions";
import { useCollection, useHouseholdId } from "@/hooks/useFirestore";
import { getSiriNativeBridge } from "@/hooks/useSiriExpenseBridge";
import { sortBreakdownsForDisplay } from "@/lib/breakdownOrdering";
import {
    Account,
    addTransaction,
    Breakdown,
    Category,
    DEFAULT_ACCOUNT_ID,
    getBudgetStatusForDate,
    householdCollection,
    mapAccount,
    mapBreakdown,
    mapCategory,
    TransactionType,
} from "@/lib/firestore";
import { buildFirestoreQueryKey } from "@/lib/firestoreSubscription";
import { waitForPendingWrite } from "@/lib/pendingWrite";
import { buildRecordCategoryOptions } from "@/lib/recordOptions";
import {
    buildSiriAiCatalog,
    buildSiriStoreOptions,
    parseSiriExpenseInput,
    type SiriLiteralField,
} from "@/lib/siriExpense";
import {
    clearPendingSiriExpense,
    consumePendingSiriExpense,
    getPendingSiriExpense,
    subscribePendingSiriExpense,
    type PendingSiriExpense,
} from "@/lib/siriPendingStore";
import { resolveTransactionAmountInput } from "@/lib/transactionAmountInput";
import {
    isValidTransactionAmount,
    MAX_TRANSACTION_AMOUNT,
} from "@/lib/transactionAmountValidation";
import { mergeWatchSuggestion } from "@/lib/watchSuggestion";

function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

type ToastVariant = "info" | "warning" | "exceeded";
const WRITE_ACK_TIMEOUT_MS = 900;
const SIRI_AI_TIMEOUT_MS = 10000;

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default function RecordScreen() {
  const { colors } = useAppTheme();
  const bottomTabOverflow = useBottomTabOverflow();
  const householdId = useHouseholdId();
  const isFocused = useIsFocused();

  const [type, setType] = useState<TransactionType>("expense");
  const [amountRaw, setAmountRaw] = useState("");
  const [date, setDate] = useState(formatDate(new Date()));
  const [accountId, setAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [breakdownId, setBreakdownId] = useState<string | null>(null);
  const [storeName, setStoreName] = useState("");
  const [points, setPoints] = useState(0);
  const [memo, setMemo] = useState("");
  const [saving, setSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastVariant, setToastVariant] = useState<ToastVariant>("info");
  const [pendingSiri, setPendingSiri] = useState<PendingSiriExpense | null>(() =>
    getPendingSiriExpense(),
  );
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastSlideX = useRef(new Animated.Value(72)).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const siriSessionRef = useRef<{
    token: string;
    touched: Set<SiriLiteralField>;
    categoryId?: string;
    breakdownId?: string;
  } | null>(null);

  const accountSubscription = useCollection<Account>(
    buildFirestoreQueryKey(householdId, "accounts"),
    () => (householdId ? householdCollection(householdId, "accounts") : null),
    mapAccount,
  );
  const categorySubscription = useCollection<Category>(
    buildFirestoreQueryKey(householdId, "categories", type),
    () =>
      householdId
        ? query(
            householdCollection(householdId, "categories"),
            where("type", "==", type),
          )
        : null,
    mapCategory,
  );
  const breakdownSubscription = useCollection<Breakdown>(
    buildFirestoreQueryKey(householdId, "breakdowns", "all"),
    () => (householdId ? householdCollection(householdId, "breakdowns") : null),
    mapBreakdown,
  );

  const accounts = useMemo(
    () =>
      [...accountSubscription.data].sort((a, b) => {
        if (a.isDefault !== b.isDefault) return b.isDefault ? 1 : -1;
        return a.id.localeCompare(b.id);
      }),
    [accountSubscription.data],
  );
  const categories = useMemo(
    () => buildRecordCategoryOptions(categorySubscription.data),
    [categorySubscription.data],
  );
  const breakdowns = useMemo(
    () => sortBreakdownsForDisplay(breakdownSubscription.data),
    [breakdownSubscription.data],
  );
  const selectedAccount = useMemo(
    () => accounts.find((account) => account.id === accountId) ?? null,
    [accountId, accounts],
  );
  const selectedCategory = useMemo(
    () => categories.find((category) => category.id === categoryId) ?? null,
    [categories, categoryId],
  );
  const selectedBreakdown = useMemo(
    () => breakdowns.find((breakdown) => breakdown.id === breakdownId) ?? null,
    [breakdownId, breakdowns],
  );
  const {
    storeOptions,
    transactions: storeSourceTransactions,
    refresh: refreshStoreOptions,
  } = useCachedStoreOptions(
    householdId,
    selectedCategory?.name ?? "",
  );
  const siriStoreOptions = useMemo(
    () => buildSiriStoreOptions(storeSourceTransactions, categories),
    [categories, storeSourceTransactions],
  );

  useEffect(() => {
    setAccountId((prev) => {
      if (prev && accounts.some((account) => account.id === prev)) return prev;
      const defaultAccount =
        accounts.find((account) => account.id === DEFAULT_ACCOUNT_ID) ??
        accounts[0] ??
        null;
      return defaultAccount?.id ?? null;
    });
  }, [accounts]);

  useEffect(() => {
    setCategoryId((prev) =>
      prev && categories.some((category) => category.id === prev) ? prev : null,
    );
  }, [categories]);

  useEffect(() => {
    setBreakdownId((prev) =>
      prev &&
      breakdowns.some(
        (breakdown) =>
          breakdown.id === prev && breakdown.categoryId === categoryId,
      )
        ? prev
        : null,
    );
  }, [breakdowns, categoryId]);

  const resetForm = useCallback(() => {
    siriSessionRef.current = null;
    setAmountRaw("");
    setMemo("");
    setPoints(0);
    setDate(formatDate(new Date()));
    setStoreName("");
    setCategoryId(null);
    setBreakdownId(null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!getPendingSiriExpense(householdId)) {
        resetForm();
      }
      refreshStoreOptions();
    }, [householdId, refreshStoreOptions, resetForm]),
  );

  useEffect(() => {
    setPendingSiri(getPendingSiriExpense(householdId));
    return subscribePendingSiriExpense(setPendingSiri);
  }, [householdId]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "background") {
        siriSessionRef.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const hideToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    Animated.parallel([
      Animated.timing(toastSlideX, {
        toValue: 72,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(toastOpacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setToastMessage("");
      }
    });
  }, [toastOpacity, toastSlideX]);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "info") => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToastMessage(message);
      setToastVariant(variant);
      toastSlideX.setValue(72);
      toastOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(toastSlideX, {
          toValue: 0,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(toastOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
      toastTimerRef.current = setTimeout(() => {
        hideToast();
      }, 3000);
    },
    [hideToast, toastOpacity, toastSlideX],
  );

  useEffect(() => {
    if (!isFocused || !householdId || !pendingSiri) return;
    if (pendingSiri.householdId !== householdId) {
      clearPendingSiriExpense();
      return;
    }
    if (type !== "expense") {
      setType("expense");
      return;
    }
    const expenseCategories = categories.filter((c) => c.type === "expense");
    if (expenseCategories.length === 0) return;

    const item = consumePendingSiriExpense(householdId);
    if (!item) return;

    const parsed = parseSiriExpenseInput(
      item.text,
      expenseCategories,
      breakdowns,
      siriStoreOptions,
    );
    resetForm();
    if (parsed.status === "retry") {
      showToast("金額を一つ伝えてください（例: ローソンで800円）", "warning");
      return;
    }

    const token = `siri-${item.id}`;
    siriSessionRef.current = {
      token,
      touched: new Set(parsed.literal),
      categoryId: parsed.categoryId,
      breakdownId: parsed.breakdownId,
    };
    setAmountRaw(String(parsed.amount));
    setCategoryId(parsed.categoryId ?? null);
    setBreakdownId(parsed.breakdownId ?? null);
    setStoreName(parsed.storeName ?? "");
    showToast("Siriから入力しました（確認して保存）", "info");

    const bridge = getSiriNativeBridge();
    if (!parsed.numericOnly && bridge?.classifyInput) {
      const scope = `siri:${householdId}`;
      const catalogJson = buildSiriAiCatalog(scope, expenseCategories, breakdowns);
      const snapshotCategories = expenseCategories.map((c) => ({
        id: c.id,
        name: c.name,
      }));
      const snapshotBreakdowns = breakdowns.map((b) => ({
        id: b.id,
        name: b.name,
        categoryId: b.categoryId,
      }));
      void withTimeout(
        bridge.classifyInput(item.text, scope, catalogJson),
        SIRI_AI_TIMEOUT_MS,
        { available: false },
      ).then((reply) => {
        const session = siriSessionRef.current;
        if (!session || session.token !== token) return;
        const merged = mergeWatchSuggestion(
          {
            token,
            categoryId: session.categoryId,
            breakdownId: session.breakdownId,
          },
          token,
          reply,
          session.touched,
          { categories: snapshotCategories, breakdowns: snapshotBreakdowns },
        );
        const changed =
          merged.categoryId !== session.categoryId ||
          merged.breakdownId !== session.breakdownId;
        session.categoryId = merged.categoryId;
        session.breakdownId = merged.breakdownId;
        if (changed) {
          setCategoryId(merged.categoryId ?? null);
          setBreakdownId(merged.breakdownId ?? null);
          showToast("AIでカテゴリを推測しました", "info");
        }
      });
    }
  }, [
    breakdowns,
    categories,
    householdId,
    isFocused,
    pendingSiri,
    resetForm,
    showToast,
    siriStoreOptions,
    type,
  ]);

  const handleTypeChange = (newType: TransactionType) => {
    siriSessionRef.current = null;
    setType(newType);
    if (newType === "income") setPoints(0);
    setCategoryId(null);
    setBreakdownId(null);
    setStoreName("");
  };

  const handleCategoryChange = (nextCategoryId: string) => {
    if (siriSessionRef.current) {
      siriSessionRef.current.touched.add("category");
      siriSessionRef.current.categoryId = nextCategoryId;
      siriSessionRef.current.breakdownId = undefined;
    }
    setCategoryId(nextCategoryId);
    setBreakdownId(null);
    setStoreName("");
  };

  const handleBreakdownChange = (nextBreakdownId: string | null) => {
    if (siriSessionRef.current) {
      siriSessionRef.current.touched.add("category");
      siriSessionRef.current.touched.add("breakdown");
      siriSessionRef.current.breakdownId = nextBreakdownId ?? undefined;
    }
    setBreakdownId(nextBreakdownId);
  };

  const handleStoreChange = (nextStoreName: string) => {
    if (siriSessionRef.current) {
      siriSessionRef.current.touched.add("store");
    }
    setStoreName(nextStoreName);
  };

  const handleSave = async () => {
    if (saving) return;
    const amount = resolveTransactionAmountInput(amountRaw);
    if (!isValidTransactionAmount(amount, memo, points)) {
      Alert.alert(
        "エラー",
        amount !== null && amount > MAX_TRANSACTION_AMOUNT
          ? `金額が上限（${MAX_TRANSACTION_AMOUNT.toLocaleString("ja-JP")}円）を超えています`
          : type === "expense"
            ? "金額・メモ・ポイントのいずれかを入力してください"
            : "金額またはメモを入力してください",
      );
      return;
    }
    if (!categoryId) {
      Alert.alert("エラー", "カテゴリを選択してください");
      return;
    }
    if (!accountId) {
      Alert.alert("エラー", "口座を選択してください");
      return;
    }

    setSaving(true);
    try {
      const writeResult = await waitForPendingWrite(
        addTransaction(
          date,
          amount,
          type,
          categoryId,
          accountId,
          memo,
          breakdownId,
          null,
          {
            accountName: selectedAccount?.name,
            categoryName: selectedCategory?.name,
            categoryColor: selectedCategory?.color,
            ...(selectedCategory?.icon !== undefined
              ? { categoryIcon: selectedCategory.icon }
              : {}),
            breakdownName: selectedBreakdown?.name,
            storeName,
          },
          points,
        ),
        WRITE_ACK_TIMEOUT_MS,
      );

      const afterStatus =
        writeResult.status === "acknowledged" && type === "expense"
          ? await withTimeout(
              getBudgetStatusForDate(date, categoryId),
              WRITE_ACK_TIMEOUT_MS,
              null,
            )
          : null;
      let nextToastMessage =
        writeResult.status === "queued"
          ? "保存しました（同期待ち）"
          : "保存しました";
      let nextToastVariant: ToastVariant = "info";
      if (
        afterStatus &&
        !afterStatus.fromCache &&
        (afterStatus.level === "warning" || afterStatus.level === "exceeded")
      ) {
        const percent = Math.round(afterStatus.usageRate * 100);
        nextToastMessage =
          afterStatus.level === "exceeded"
            ? `予算超過: ${afterStatus.categoryName} (${percent}%)`
            : `予算注意: ${afterStatus.categoryName} (${percent}%)`;
        nextToastVariant =
          afterStatus.level === "exceeded" ? "exceeded" : "warning";
      }

      resetForm();
      refreshStoreOptions();
      showToast(nextToastMessage, nextToastVariant);
    } catch (error) {
      Alert.alert(
        "エラー",
        error instanceof Error ? error.message : "保存に失敗しました",
      );
    } finally {
      setSaving(false);
    }
  };

  const incomeColor = colors.income;
  const expenseColor = colors.expense;

  const getToastStyle = () => {
    if (toastVariant === "exceeded") {
      return {
        backgroundColor: colors.exceeded,
        borderColor: colors.exceeded,
        textColor: colors.mode === "dark" ? colors.onExpense : "#FFFFFF",
      };
    }
    if (toastVariant === "warning") {
      return {
        backgroundColor: colors.warning,
        borderColor: colors.warning,
        textColor: colors.mode === "dark" ? "#1E160A" : "#FFFFFF",
      };
    }
    return {
      backgroundColor:
        colors.mode === "dark" ? colors.card : "#3E3534",
      borderColor: colors.mode === "dark" ? colors.border : "transparent",
      textColor: colors.mode === "dark" ? colors.text : "#FFFFFF",
    };
  };
  const toastStyle = getToastStyle();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <TransactionEditor
        colors={colors}
        type={type}
        amountRaw={amountRaw}
        date={date}
        categories={categories}
        accounts={accounts}
        accountId={accountId}
        categoryId={categoryId}
        breakdowns={breakdowns}
        breakdownId={breakdownId}
        storeName={storeName}
        storeOptions={storeOptions}
        memo={memo}
        points={points}
        onPointsChange={setPoints}
        incomeColor={incomeColor}
        expenseColor={expenseColor}
        footerBottomPadding={bottomTabOverflow + 8}
        submitLabel={saving ? "保存中..." : "保存する"}
        onTypeChange={handleTypeChange}
        onAmountRawChange={setAmountRaw}
        onDateChange={setDate}
        onAccountChange={setAccountId}
        onCategoryChange={handleCategoryChange}
        onBreakdownChange={handleBreakdownChange}
        onStoreChange={handleStoreChange}
        // 選択を開いたときだけ全期間から候補を作り直す。部分一致の検索が
        // 過去のお店に当たらないと使えないため（ADR: 店舗候補の網羅性）。
        onStorePickerOpen={() => refreshStoreOptions({ full: true })}
        onMemoChange={setMemo}
        onSubmit={handleSave}
      />

      {toastMessage ? (
        <View style={styles.toastWrap} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.toastCard,
              {
                backgroundColor: toastStyle.backgroundColor,
                borderColor: toastStyle.borderColor,
                opacity: toastOpacity,
                transform: [{ translateX: toastSlideX }],
              },
              getCardShadow(colors),
            ]}
          >
            <View style={styles.toastRow}>
              <Text
                style={[styles.toastText, { color: toastStyle.textColor }]}
              >
                {toastMessage}
              </Text>
              <TouchableOpacity
                style={styles.toastCloseButton}
                onPress={hideToast}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="通知を閉じる"
              >
                <IconSymbol
                  name="xmark"
                  size={16}
                  color={toastStyle.textColor}
                />
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  toastWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 96,
    alignItems: "flex-end",
    paddingHorizontal: 16,
    zIndex: 1000,
    elevation: 1000,
  },
  toastCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    width: "100%",
    maxWidth: 360,
  },
  toastRow: { flexDirection: "row", alignItems: "center" },
  toastText: {
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  toastCloseButton: {
    marginLeft: 8,
    minWidth: 28,
    minHeight: 28,
    alignItems: "center",
    justifyContent: "center",
  },
});
