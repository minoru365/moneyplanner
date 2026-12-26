import { accountDotColor } from "@/lib/historyDisplayPreferenceFormat";
import { sumPoints } from "@/lib/transactionPoints";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    Alert,
    FlatList,
    Modal,
    Platform,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import HistorySearchPanel, {
    type HistorySearchDateTarget,
} from "@/components/HistorySearchPanel";
import MonthPickerModal from "@/components/MonthPickerModal";
import ProgressOverlay from "@/components/ProgressOverlay";
import TransactionEditor from "@/components/TransactionEditor";
import { IconSymbol } from "@/components/ui/IconSymbol";
import {
    CategoryBadge,
    getCardShadow,
    IosSegmentedControl,
} from "@/components/ui/IosPrimitives";
import { useBottomTabOverflow } from "@/components/ui/TabBarBackground";
import { useAppTheme } from "@/hooks/useAppTheme";
import { useCachedStoreOptions } from "@/hooks/useCachedStoreOptions";
import { useCachedTransactions } from "@/hooks/useCachedTransactions";
import { useCollection, useHouseholdId } from "@/hooks/useFirestore";
import { useHistoryDisplayPreference } from "@/hooks/useHistoryDisplayPreference";
import { usePaginatedTransactions } from "@/hooks/usePaginatedTransactions";
import { sortBreakdownsForDisplay } from "@/lib/breakdownOrdering";
import {
    Account,
    addTransaction,
    Breakdown,
    Category,
    DEFAULT_ACCOUNT_ID,
    deleteTransactionFromPrevious,
    householdCollection,
    mapAccount,
    mapBreakdown,
    mapCategory,
    Transaction,
    TransactionType,
    updateTransactionFromPrevious,
} from "@/lib/firestore";
import { buildFirestoreQueryKey } from "@/lib/firestoreSubscription";
import { parseHistoryDrilldownParams } from "@/lib/historyDrilldown";
import { getHistoryEditEditorBreakdowns } from "@/lib/historyEditForm";
import { buildHistoryListTransactions } from "@/lib/historyList";
import {
    filterHistoryTransactions,
    type HistorySearchType,
} from "@/lib/historySearch";
import {
    filterTransactionsUpToDate,
    resolveHistoryDateCutoff,
} from "@/lib/historyFutureVisibility";
import { hasHistorySearchCriteria } from "@/lib/historySearchCriteria";
import { buildHistorySearchTotals } from "@/lib/historySearchTotals";
import {
    buildHistorySearchAccountOptions,
    buildHistorySearchBreakdownOptions,
    buildHistorySearchCategoryOptions,
    buildHistorySearchStoreOptions,
} from "@/lib/historySearchOptions";
import { getHistorySearchExpandedAfterClear } from "@/lib/historySearchPanelState";
import { formatYearMonthLabel, shiftYearMonth } from "@/lib/monthPicker";
import { waitForPendingWrite } from "@/lib/pendingWrite";
import { buildRecordCategoryOptions } from "@/lib/recordOptions";
import { buildStoreOptionsFromTransactions } from "@/lib/storeOptions";
import { resolveTransactionAmountInput } from "@/lib/transactionAmountInput";
import {
    isValidTransactionAmount,
    MAX_TRANSACTION_AMOUNT,
} from "@/lib/transactionAmountValidation";
import {
    buildBreakdownsByCategory,
    getSelectionCopyButtonLabel,
    resolveEditInitialCategoryId,
    resolveTransactionCopyTarget,
    resolveTransactionMasterSelection,
} from "@/lib/transactionCopy";
import { buildBulkCopyAlert } from "@/lib/transactionCopyResult";
import {
    fromYearMonthDate as fromYearMonthDateString,
    toYearMonthDate as toYearMonthDateString,
} from "@/lib/yearMonthDateRange";

type ViewMode = "list" | "calendar";
const WRITE_ACK_TIMEOUT_MS = 900;

/** 参照が変わると FlatList が無駄に再描画されるため、空配列は使い回す。 */
const EMPTY_TRANSACTIONS: Transaction[] = [];

type UncopiedRecord = {
  id: string;
  date: string;
  type: TransactionType;
  amount: number;
  categoryName: string;
  breakdownName: string;
};

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

function formatAmount(amount: number): string {
  return amount.toLocaleString("ja-JP");
}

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

export default function HistoryScreen() {
  const { colors } = useAppTheme();
  const bottomTabOverflow = useBottomTabOverflow();
  const safeAreaInsets = useSafeAreaInsets();
  const householdId = useHouseholdId();
  const historyParams = useLocalSearchParams<{
    historyType?: string;
    categoryName?: string;
    fromDate?: string;
    toDate?: string;
    expandSearch?: string;
    drilldownAt?: string;
    pointsOnly?: string;
  }>();
  const {
    historyType,
    categoryName: drilldownCategoryName,
    fromDate: drilldownFromDate,
    toDate: drilldownToDate,
    expandSearch,
    drilldownAt,
  } = historyParams;

  const now = new Date();
  const todayDate = formatDate(now);
  const { showFutureTransactions, accountDisplay } =
    useHistoryDisplayPreference();
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [markedDates, setMarkedDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedDateTxs, setSelectedDateTxs] = useState<Transaction[]>([]);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editAmountRaw, setEditAmountRaw] = useState("");
  const [editType, setEditType] = useState<TransactionType>("expense");
  const [editAccounts, setEditAccounts] = useState<Account[]>([]);
  const [editAccountId, setEditAccountId] = useState<string | null>(null);
  const [editCategoryId, setEditCategoryId] = useState<string | null>(null);
  const [editBreakdownId, setEditBreakdownId] = useState<string | null>(null);
  const [editPoints, setEditPoints] = useState(0);
  const [editMemo, setEditMemo] = useState("");
  const [editStoreName, setEditStoreName] = useState("");
  const [editCategories, setEditCategories] = useState<Category[]>([]);
  const [editBreakdowns, setEditBreakdowns] = useState<Breakdown[]>([]);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [showBulkCopyModal, setShowBulkCopyModal] = useState(false);
  const [copyDate, setCopyDate] = useState(formatDate(new Date()));
  const [showCopyDatePicker, setShowCopyDatePicker] = useState(false);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [showUncopiedModal, setShowUncopiedModal] = useState(false);
  const [uncopiedRecords, setUncopiedRecords] = useState<UncopiedRecord[]>([]);
  const [historySearchType, setHistorySearchType] =
    useState<HistorySearchType>("all");
  const [historySearchCategoryName, setHistorySearchCategoryName] =
    useState("");
  const [historySearchBreakdownName, setHistorySearchBreakdownName] =
    useState("");
  const [historySearchAccountName, setHistorySearchAccountName] = useState("");
  const [historySearchStoreName, setHistorySearchStoreName] = useState("");
  const [historySearchMemoQuery, setHistorySearchMemoQuery] = useState("");
  const [historySearchFromDate, setHistorySearchFromDate] = useState<
    string | null
  >(null);
  const [historySearchToDate, setHistorySearchToDate] = useState<string | null>(
    null,
  );
  const [appliedHistorySearchType, setAppliedHistorySearchType] =
    useState<HistorySearchType>("all");
  const [
    appliedHistorySearchCategoryName,
    setAppliedHistorySearchCategoryName,
  ] = useState("");
  const [
    appliedHistorySearchBreakdownName,
    setAppliedHistorySearchBreakdownName,
  ] = useState("");
  const [appliedHistorySearchAccountName, setAppliedHistorySearchAccountName] =
    useState("");
  const [appliedHistorySearchStoreName, setAppliedHistorySearchStoreName] =
    useState("");
  const [appliedHistorySearchMemoQuery, setAppliedHistorySearchMemoQuery] =
    useState("");
  const [appliedHistorySearchFromDate, setAppliedHistorySearchFromDate] =
    useState<string | null>(null);
  const [appliedHistorySearchToDate, setAppliedHistorySearchToDate] = useState<
    string | null
  >(null);
  const [searchDatePickerTarget, setSearchDatePickerTarget] =
    useState<HistorySearchDateTarget | null>(null);
  const [isHistorySearchExpanded, setIsHistorySearchExpanded] = useState(false);
  const [pointsOnly, setPointsOnly] = useState(false);

  const appliedHistorySearchCriteria = useMemo(
    () => ({
      type: appliedHistorySearchType,
      categoryName: appliedHistorySearchCategoryName,
      breakdownName: appliedHistorySearchBreakdownName,
      accountName: appliedHistorySearchAccountName,
      storeName: appliedHistorySearchStoreName,
      memoQuery: appliedHistorySearchMemoQuery,
      fromDate: appliedHistorySearchFromDate,
      toDate: appliedHistorySearchToDate,
    }),
    [
      appliedHistorySearchAccountName,
      appliedHistorySearchBreakdownName,
      appliedHistorySearchCategoryName,
      appliedHistorySearchFromDate,
      appliedHistorySearchMemoQuery,
      appliedHistorySearchStoreName,
      appliedHistorySearchToDate,
      appliedHistorySearchType,
    ],
  );
  const shouldReadAllHistory = hasHistorySearchCriteria(
    appliedHistorySearchCriteria,
  );

  const monthScope = `${year}-${String(month).padStart(2, "0")}`;
  const accountSubscription = useCollection<Account>(
    buildFirestoreQueryKey(householdId, "accounts", "history-edit"),
    () => (householdId ? householdCollection(householdId, "accounts") : null),
    mapAccount,
  );
  // 履歴リストは全件購読すると大量データでJSスレッドが固まるため、
  // 日付降順のカーソルページング（初回100件＋スクロールで追加）で読む。
  const {
    items: paginatedTransactionItems,
    loadingInitial: paginatedLoadingInitial,
    loadingMore: paginatedLoadingMore,
    itemsComplete: paginatedItemsComplete,
    loadMore: loadMorePaginatedTransactions,
    refreshIfStale: refreshPaginatedTransactionsIfStale,
  } = usePaginatedTransactions(
    householdId,
    {
      from: appliedHistorySearchFromDate,
      to: appliedHistorySearchToDate,
    },
    { readAll: shouldReadAllHistory },
  );

  const {
    data: monthTransactionData,
    refreshIfStale: refreshMonthTransactionsIfStale,
  } = useCachedTransactions(householdId, {
    scopeKey: `history-month:${monthScope}`,
    range: {
      from: fromYearMonthDateString(year, month),
      to: toYearMonthDateString(year, month),
    },
    orderByDateDesc: true,
  });
  const categorySubscription = useCollection<Category>(
    buildFirestoreQueryKey(householdId, "categories", "history-edit"),
    () => (householdId ? householdCollection(householdId, "categories") : null),
    mapCategory,
  );
  const breakdownSubscription = useCollection<Breakdown>(
    buildFirestoreQueryKey(householdId, "breakdowns", "history-edit"),
    () => (householdId ? householdCollection(householdId, "breakdowns") : null),
    mapBreakdown,
  );

  const listTransactions = useMemo(
    () => buildHistoryListTransactions(paginatedTransactionItems),
    [paginatedTransactionItems],
  );

  // 削除の反映を待たずに一覧から消すための保持（下の filteredListTransactions を参照）。
  const [pendingDeletedIds, setPendingDeletedIds] = useState<readonly string[]>(
    [],
  );

  const calendarTransactions = useMemo(() => {
    const built = buildHistoryListTransactions(monthTransactionData);
    if (pendingDeletedIds.length === 0) return built;
    const removed = new Set(pendingDeletedIds);
    return built.filter((tx) => !removed.has(tx.id));
  }, [monthTransactionData, pendingDeletedIds]);

  // 既定では当日より後の記録を履歴一覧に出さない（Issue #13）。設定タブの
  // 「未来の記録を表示」で切り替える。合計も同じ配列から出すため、表示と合計がずれない。
  const historyDateCutoff = resolveHistoryDateCutoff({
    showFutureTransactions,
    toDate: appliedHistorySearchToDate,
    today: todayDate,
  });

  const searchedListTransactions = useMemo(() => {
    const rows = filterHistoryTransactions(
      listTransactions,
      appliedHistorySearchCriteria,
    );
    return pointsOnly
      ? rows.filter((t) => t.type === "expense" && (t.points ?? 0) > 0)
      : rows;
  }, [appliedHistorySearchCriteria, listTransactions, pointsOnly]);

  const filteredListTransactions = useMemo(() => {
    const filtered = filterTransactionsUpToDate(
      searchedListTransactions,
      historyDateCutoff,
    );
    if (pendingDeletedIds.length === 0) return filtered;
    const removed = new Set(pendingDeletedIds);
    return filtered.filter((tx) => !removed.has(tx.id));
  }, [historyDateCutoff, pendingDeletedIds, searchedListTransactions]);

  // 未来の記録を隠したことを一覧の空表示で伝えるための件数。
  const hiddenFutureCount = useMemo(() => {
    if (!historyDateCutoff) return 0;
    return searchedListTransactions.filter((tx) => tx.date > historyDateCutoff)
      .length;
  }, [historyDateCutoff, searchedListTransactions]);

  // 削除した項目は、書き込みの返事を待たずに一覧から消す。
  // `deleteTransactionFromPrevious` が前提としている「呼び出し側UIが削除済み項目を
  // 即時に一覧から除く」の実装。ackを待ってから読み直すと、オフラインでは必ず
  // 上限時間ぶん（WRITE_ACK_TIMEOUT_MS）待たされ、オンラインでも往復ぶん遅れる。
  //
  // 読み直しが反映され次第、`listTransactions` から消えるので保持をやめる。
  // 反映されるまでは保持し続けるため、途中で別の再読込が挟まっても復活しない。
  useEffect(() => {
    setPendingDeletedIds((prev) => {
      if (prev.length === 0) return prev;
      const stillPresent = new Set(listTransactions.map((tx) => tx.id));
      const next = prev.filter((id) => stillPresent.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [listTransactions]);

  // 検索結果の合計。検索条件ありのときは全件取得（readAll）されるため合計が正確になる。
  // 条件なしの履歴はページング読みで手元に一部しかないため、合計は表示しない。
  const searchTotals = useMemo(
    () => buildHistorySearchTotals(filteredListTransactions),
    [filteredListTransactions],
  );
  // 判定は「読み込み中か」ではなく「いま手元の items が現在の日付範囲に対する
  // 全件か」で行う（ADR の R8）。読み込み中を基準にすると、キャッシュから即座に
  // 返せる場合でも合計が一度消えて出直す。一方で items の完全性を見なければ、
  // ページング読みの先頭ページから部分集計を全体の合計として表示しうる。
  const showSearchTotals =
    viewMode === "list" && shouldReadAllHistory && paginatedItemsComplete;

  // 検索を適用した直後は、スコープが page から all へ切り替わる一方で items には
  // まだ切り替え前の先頭ページが残っている。それを絞り込むと**実際より少ない
  // 検索結果**を確定値のように見せてしまう（合計は itemsComplete で守っていたが、
  // 一覧は無防備だった）。全件そろうまでは一覧を出さず、検索中であることを示す。
  const searchResultsPending = shouldReadAllHistory && !paginatedItemsComplete;
  const visibleListTransactions = searchResultsPending
    ? EMPTY_TRANSACTIONS
    : filteredListTransactions;

  const accountOptions = useMemo(
    () => [...accountSubscription.data],
    [accountSubscription.data],
  );
  const accountColors = useMemo(
    () =>
      new Map(
        accountOptions
          .map((a) => a.id)
          .sort()
          .map((id, i) => [id, accountDotColor(i)]),
      ),
    [accountOptions],
  );
  const categoryOptions = useMemo(
    () => buildRecordCategoryOptions(categorySubscription.data),
    [categorySubscription.data],
  );
  const categoryById = useMemo(
    () => new Map(categoryOptions.map((category) => [category.id, category])),
    [categoryOptions],
  );
  const breakdownOptions = useMemo(
    () => sortBreakdownsForDisplay(breakdownSubscription.data),
    [breakdownSubscription.data],
  );
  const breakdownsByCategory = useMemo(
    () => buildBreakdownsByCategory(breakdownOptions),
    [breakdownOptions],
  );
  const selectedEditAccount = useMemo(
    () =>
      accountOptions.find((account) => account.id === editAccountId) ?? null,
    [accountOptions, editAccountId],
  );
  const selectedEditCategory = useMemo(
    () =>
      editCategories.find((category) => category.id === editCategoryId) ?? null,
    [editCategories, editCategoryId],
  );
  const selectedEditBreakdown = useMemo(
    () =>
      editBreakdowns.find((breakdown) => breakdown.id === editBreakdownId) ??
      null,
    [editBreakdowns, editBreakdownId],
  );
  const {
    transactions: cachedStoreTransactions,
    refresh: refreshCachedStoreOptions,
  } = useCachedStoreOptions(householdId, "");

  const historySearchCategoryOptions = useMemo(
    () =>
      buildHistorySearchCategoryOptions(
        listTransactions,
        historySearchType,
        cachedStoreTransactions,
      ),
    [cachedStoreTransactions, historySearchType, listTransactions],
  );

  const historySearchAccountOptions = useMemo(
    () =>
      buildHistorySearchAccountOptions(
        listTransactions,
        historySearchType,
        cachedStoreTransactions,
      ),
    [cachedStoreTransactions, historySearchType, listTransactions],
  );

  const historySearchBreakdownOptions = useMemo(
    () =>
      buildHistorySearchBreakdownOptions(
        listTransactions,
        {
          type: historySearchType,
          categoryName: historySearchCategoryName,
        },
        cachedStoreTransactions,
      ),
    [
      cachedStoreTransactions,
      historySearchCategoryName,
      historySearchType,
      listTransactions,
    ],
  );

  const historySearchStoreOptions = useMemo(
    () =>
      buildHistorySearchStoreOptions(
        listTransactions,
        {
          categoryName: historySearchCategoryName,
          storeQuery: historySearchStoreName,
        },
        cachedStoreTransactions,
      ),
    [
      cachedStoreTransactions,
      historySearchCategoryName,
      historySearchStoreName,
      listTransactions,
    ],
  );

  const editStoreOptions = useMemo(
    () =>
      buildStoreOptionsFromTransactions(
        cachedStoreTransactions,
        selectedEditCategory?.name ?? "",
      ),
    [cachedStoreTransactions, selectedEditCategory?.name],
  );

  const load = useCallback(async () => {
    setTransactions(filteredListTransactions);
    setMarkedDates(
      Array.from(new Set(calendarTransactions.map((tx) => tx.date))),
    );
    setSelectedDateTxs(
      selectedDate
        ? calendarTransactions.filter((tx) => tx.date === selectedDate)
        : [],
    );
  }, [calendarTransactions, filteredListTransactions, selectedDate]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    refreshCachedStoreOptions();
  }, [listTransactions.length, refreshCachedStoreOptions]);

  // 履歴リストはリアルタイム購読ではなくページング取得のため、
  // タブにフォーカスするたびにマーカーだけ確認し、変更がある場合のみ先頭ページを取り直す。
  useFocusEffect(
    useCallback(() => {
      refreshPaginatedTransactionsIfStale();
      refreshMonthTransactionsIfStale();
      refreshCachedStoreOptions();
    }, [
      refreshCachedStoreOptions,
      refreshMonthTransactionsIfStale,
      refreshPaginatedTransactionsIfStale,
    ]),
  );

  // プルリフレッシュのスピナーは専用stateで制御する。共有の loadingInitial に紐づけると
  // フォーカス更新などプル以外の読み込みでもスピナーが出てネイティブ制御と食い違い、固着（フリーズ）するため。
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const handlePullRefresh = useCallback(() => {
    setIsPullRefreshing(true);
    refreshPaginatedTransactionsIfStale();
    refreshMonthTransactionsIfStale();
  }, [refreshMonthTransactionsIfStale, refreshPaginatedTransactionsIfStale]);
  useEffect(() => {
    if (isPullRefreshing && !paginatedLoadingInitial) {
      setIsPullRefreshing(false);
    }
  }, [isPullRefreshing, paginatedLoadingInitial]);

  // onEndReached の暴走防止。1スクロールにつき loadMore は1回だけ許可し、
  // ユーザーが再度ドラッグするか、絞り込み条件が変わった時に再武装する。
  // （ドリルダウンで絞り込むとリストが短くなり onEndReached が連続発火→全ページ取得→フリーズするため）
  const canLoadMoreRef = useRef(true);
  useEffect(() => {
    canLoadMoreRef.current = true;
  }, [
    appliedHistorySearchFromDate,
    appliedHistorySearchToDate,
    appliedHistorySearchType,
    appliedHistorySearchCategoryName,
    appliedHistorySearchBreakdownName,
    appliedHistorySearchAccountName,
    appliedHistorySearchStoreName,
    appliedHistorySearchMemoQuery,
  ]);
  const handleListEndReached = useCallback(() => {
    if (!canLoadMoreRef.current) return;
    canLoadMoreRef.current = false;
    loadMorePaginatedTransactions();
  }, [loadMorePaginatedTransactions]);

  useEffect(() => {
    const parsed = parseHistoryDrilldownParams({
      historyType,
      categoryName: drilldownCategoryName,
      fromDate: drilldownFromDate,
      toDate: drilldownToDate,
      expandSearch,
    });
    if (!parsed) return;

    setPointsOnly(
      historyParams.pointsOnly === "1" && parsed.type === "expense",
    );
    setViewMode("list");
    setHistorySearchType(parsed.type);
    setHistorySearchCategoryName(parsed.categoryName);
    setHistorySearchBreakdownName("");
    setHistorySearchAccountName("");
    setHistorySearchStoreName("");
    setHistorySearchMemoQuery("");
    setHistorySearchFromDate(parsed.fromDate || null);
    setHistorySearchToDate(parsed.toDate || null);
    setAppliedHistorySearchType(parsed.type);
    setAppliedHistorySearchCategoryName(parsed.categoryName);
    setAppliedHistorySearchBreakdownName("");
    setAppliedHistorySearchAccountName("");
    setAppliedHistorySearchStoreName("");
    setAppliedHistorySearchMemoQuery("");
    setAppliedHistorySearchFromDate(parsed.fromDate || null);
    setAppliedHistorySearchToDate(parsed.toDate || null);
    setSearchDatePickerTarget(null);
    setIsHistorySearchExpanded(parsed.expandSearch);
    clearCalendarSelection();
  }, [
    drilldownAt,
    historyParams.pointsOnly,
    drilldownCategoryName,
    drilldownFromDate,
    drilldownToDate,
    expandSearch,
    historyType,
  ]);

  const clearHistorySearchConditions = () => {
    setPointsOnly(false);
    setHistorySearchType("all");
    setHistorySearchCategoryName("");
    setHistorySearchBreakdownName("");
    setHistorySearchAccountName("");
    setHistorySearchStoreName("");
    setHistorySearchMemoQuery("");
    setHistorySearchFromDate(null);
    setHistorySearchToDate(null);
    setAppliedHistorySearchType("all");
    setAppliedHistorySearchCategoryName("");
    setAppliedHistorySearchBreakdownName("");
    setAppliedHistorySearchAccountName("");
    setAppliedHistorySearchStoreName("");
    setAppliedHistorySearchMemoQuery("");
    setAppliedHistorySearchFromDate(null);
    setAppliedHistorySearchToDate(null);
    setSearchDatePickerTarget(null);
    setIsHistorySearchExpanded(getHistorySearchExpandedAfterClear());
  };

  const applyHistorySearchConditions = () => {
    if (historySearchType !== "expense") setPointsOnly(false);
    setAppliedHistorySearchType(historySearchType);
    setAppliedHistorySearchCategoryName(historySearchCategoryName);
    setAppliedHistorySearchBreakdownName(historySearchBreakdownName);
    setAppliedHistorySearchAccountName(historySearchAccountName);
    setAppliedHistorySearchStoreName(historySearchStoreName);
    setAppliedHistorySearchMemoQuery(historySearchMemoQuery);
    setAppliedHistorySearchFromDate(historySearchFromDate);
    setAppliedHistorySearchToDate(historySearchToDate);
    setSearchDatePickerTarget(null);
    setIsHistorySearchExpanded(false);
    clearCalendarSelection();
  };

  const handleHistorySearchTypeChange = (nextType: HistorySearchType) => {
    setHistorySearchType(nextType);
    setHistorySearchCategoryName("");
    setHistorySearchBreakdownName("");
    setHistorySearchAccountName("");
    setHistorySearchStoreName("");
    setHistorySearchMemoQuery("");
    setHistorySearchFromDate(null);
    setHistorySearchToDate(null);
    setSearchDatePickerTarget(null);
  };

  useFocusEffect(
    useCallback(() => {
      return () => {
        setIsSelectionMode(false);
        setSelectedTxIds([]);
        setShowBulkCopyModal(false);
        setShowCopyDatePicker(false);
        setShowUncopiedModal(false);
        setUncopiedRecords([]);
      };
    }, []),
  );

  const clearCalendarSelection = () => {
    setSelectedDate(null);
    setSelectedDateTxs([]);
  };

  const prevMonth = () => {
    const next = shiftYearMonth(year, month, -1);
    setYear(next.year);
    setMonth(next.month);
    clearCalendarSelection();
  };

  const nextMonth = () => {
    const next = shiftYearMonth(year, month, 1);
    setYear(next.year);
    setMonth(next.month);
    clearCalendarSelection();
  };

  const handleSwitchToCalendarView = () => {
    setViewMode("calendar");
    setSearchDatePickerTarget(null);
    // カレンダー表示時は検索条件を非適用にする
    setHistorySearchType("all");
    setHistorySearchCategoryName("");
    setHistorySearchBreakdownName("");
    setHistorySearchAccountName("");
    setHistorySearchStoreName("");
    setHistorySearchMemoQuery("");
    setHistorySearchFromDate(null);
    setHistorySearchToDate(null);
    setAppliedHistorySearchType("all");
    setAppliedHistorySearchCategoryName("");
    setAppliedHistorySearchBreakdownName("");
    setAppliedHistorySearchAccountName("");
    setAppliedHistorySearchStoreName("");
    setAppliedHistorySearchMemoQuery("");
    setAppliedHistorySearchFromDate(null);
    setAppliedHistorySearchToDate(null);
  };

  const handleHistoryScrollBeginDrag = () => {
    setShowMonthPicker(false);
    setSearchDatePickerTarget(null);
  };

  const handleSwitchToListView = () => {
    setViewMode("list");
    clearCalendarSelection();
  };

  const handleDelete = (tx: Transaction) => {
    Alert.alert(
      "削除確認",
      `この記録を削除しますか？\n${tx.categoryName} ¥${formatAmount(tx.amount)}`,
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "削除",
          style: "destructive",
          onPress: async () => {
            // 先に一覧から消す。書き込みの返事を待つと、オフラインでは必ず
            // 上限時間ぶん待たされ、オンラインでも往復ぶん遅れる。
            setPendingDeletedIds((prev) =>
              prev.includes(tx.id) ? prev : [...prev, tx.id],
            );
            try {
              await waitForPendingWrite(
                deleteTransactionFromPrevious(tx),
                WRITE_ACK_TIMEOUT_MS,
              );
            } catch (error) {
              // 書き込み自体が失敗したなら消したままにはできない。保持をやめて
              // 次の読み直しで元に戻す。オフラインでの未送信は失敗ではないため
              // ここには来ない（waitForPendingWrite が queued として返す）。
              setPendingDeletedIds((prev) => prev.filter((id) => id !== tx.id));
              if (__DEV__) {
                console.warn("[history] 取引の削除に失敗しました", error);
              }
            }
            // 自分の書き込み直後は forceServer を使わない。書き込みは既にローカルの
            // キャッシュへ反映されており、サーバーだけを読む指定にすると、オフラインでは
            // 読み取りが失敗して画面が更新されないまま残る。マーカーは自分の書き込みで
            // 進んでいるため、IfStale でもオンラインならサーバーから読み直される。
            refreshPaginatedTransactionsIfStale();
            refreshMonthTransactionsIfStale();
            refreshCachedStoreOptions();
          },
        },
      ],
    );
  };

  const handleDeleteFromEditModal = () => {
    if (!editingTx) return;
    const targetTx = editingTx;
    setShowEditModal(false);
    setEditingTx(null);
    setEditingTxId(null);
    handleDelete(targetTx);
  };

  const exitSelectionMode = () => {
    setIsSelectionMode(false);
    setSelectedTxIds([]);
  };

  const toggleSelection = (id: string) => {
    setSelectedTxIds((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
    );
  };

  const handleLongPressTransaction = (id: string) => {
    if (!isSelectionMode) {
      setIsSelectionMode(true);
      setSelectedTxIds([id]);
      return;
    }
    toggleSelection(id);
  };

  const handleOpenBulkCopy = () => {
    if (selectedTxIds.length === 0) {
      Alert.alert("未選択", "コピーする記録を選択してください");
      return;
    }
    setCopyDate(formatDate(new Date()));
    setShowBulkCopyModal(true);
  };

  const handleExecuteBulkCopy = async () => {
    if (selectedTxIds.length === 0) {
      Alert.alert("未選択", "コピーする記録を選択してください");
      return;
    }

    let copied = 0;
    let skipped = 0;
    let fallbackCount = 0;
    let categoryFallbackCount = 0;
    const failed: UncopiedRecord[] = [];
    // 選択はリストビュー・カレンダービューのどちらでもできる。カレンダーは月スコープの
    // 別データを描いているため、一覧側だけを見ると選択済みの記録を取りこぼす
    // （未来の記録を一覧から隠すと、カレンダーで選んだぶんが該当しうる）。
    const sourceMap = new Map(
      [...transactions, ...calendarTransactions].map((tx) => [tx.id, tx]),
    );

    const categories = categoryOptions;
    const accounts = accountOptions;

    for (const id of selectedTxIds) {
      const tx = sourceMap.get(id);
      if (!tx) {
        skipped += 1;
        continue;
      }

      const target = resolveTransactionCopyTarget(tx, {
        categories,
        breakdownsByCategory,
        accounts,
        defaultAccountId: DEFAULT_ACCOUNT_ID,
      });
      if (target.accountFallback) {
        fallbackCount += 1;
      }
      if (target.categoryFallback) {
        categoryFallbackCount += 1;
      }

      try {
        const targetCategory = categories.find(
          (category) => category.id === target.categoryId,
        );
        await waitForPendingWrite(
          addTransaction(
            copyDate,
            tx.amount,
            tx.type,
            target.categoryId,
            target.accountId,
            tx.memo ?? "",
            target.breakdownId,
            null,
            {
              accountName:
                accounts.find((account) => account.id === target.accountId)
                  ?.name ?? tx.accountName,
              categoryName: targetCategory?.name ?? tx.categoryName,
              categoryColor: targetCategory?.color ?? tx.categoryColor,
              ...(targetCategory
                ? targetCategory.icon !== undefined
                  ? { categoryIcon: targetCategory.icon }
                  : {}
                : tx.categoryIcon !== undefined
                  ? { categoryIcon: tx.categoryIcon }
                  : {}),
              breakdownName:
                (target.breakdownId
                  ? breakdownsByCategory
                      .get(target.categoryId)
                      ?.find((breakdown) => breakdown.id === target.breakdownId)
                      ?.name
                  : "") ?? tx.breakdownName,
              storeName: tx.storeName,
            },
            tx.points ?? 0,
          ),
          WRITE_ACK_TIMEOUT_MS,
        );
        copied += 1;
      } catch {
        // 1件の書き込み失敗で残りを巻き添えにしない。未コピー分は下のモーダルで示す。
        failed.push({
          id: tx.id,
          date: tx.date,
          type: tx.type,
          amount: tx.amount,
          categoryName: tx.categoryName,
          breakdownName: tx.breakdownName,
        });
      }
    }

    setShowBulkCopyModal(false);
    setShowCopyDatePicker(false);
    exitSelectionMode();
    // 自分の書き込み直後は forceServer を使わない（削除時と同じ理由）。
    refreshPaginatedTransactionsIfStale();
    refreshMonthTransactionsIfStale();
    refreshCachedStoreOptions();
    await load();

    setUncopiedRecords(failed);
    setShowUncopiedModal(failed.length > 0);

    const alert = buildBulkCopyAlert({
      copied,
      failed: failed.length,
      skipped,
      accountFallback: fallbackCount,
      categoryFallback: categoryFallbackCount,
    });
    if (alert) {
      Alert.alert(alert.title, alert.message);
    }
  };

  const syncEditCategories = (
    type: TransactionType,
    preferredCategoryId?: string | null,
    preferredBreakdownId?: string | null,
    preferredCategoryName = "",
    preferredBreakdownName = "",
  ) => {
    const cats = categoryOptions.filter((category) => category.type === type);
    setEditCategories(cats);

    const initialSelection = resolveTransactionMasterSelection(
      {
        type,
        categoryId: preferredCategoryId ?? null,
        categoryName: preferredCategoryName,
        breakdownId: preferredBreakdownId ?? null,
        breakdownName: preferredBreakdownName,
      },
      { categories: cats, breakdownsByCategory: new Map() },
    );
    const nextCategoryId = resolveEditInitialCategoryId(
      initialSelection,
      preferredCategoryId !== undefined,
      preferredCategoryId ?? null,
      cats[0]?.id ?? null,
    );
    setEditCategoryId(nextCategoryId);

    if (nextCategoryId) {
      const bds = breakdownsByCategory.get(nextCategoryId) ?? [];
      setEditBreakdowns(bds);
      const selection = resolveTransactionMasterSelection(
        {
          type,
          categoryId: nextCategoryId,
          categoryName: preferredCategoryName,
          breakdownId: preferredBreakdownId ?? null,
          breakdownName: preferredBreakdownName,
        },
        {
          categories: cats,
          breakdownsByCategory: new Map([[nextCategoryId, bds]]),
        },
      );
      setEditBreakdownId(selection?.breakdownId ?? null);
    } else {
      setEditBreakdowns([]);
      setEditBreakdownId(null);
    }
  };

  const openEditModal = async (tx: Transaction) => {
    setEditAccounts(accountOptions);
    setEditingTxId(tx.id);
    setEditingTx(tx);
    setEditDate(tx.date);
    setEditAmountRaw(String(tx.amount));
    setEditType(tx.type);
    setEditAccountId(
      accountOptions.some((account) => account.id === tx.accountId)
        ? tx.accountId
        : (accountOptions.find((account) => account.id === DEFAULT_ACCOUNT_ID)
            ?.id ??
            accountOptions[0]?.id ??
            null),
    );
    setEditMemo(tx.memo || "");
    setEditPoints(tx.points ?? 0);
    setEditStoreName(tx.storeName);
    syncEditCategories(
      tx.type,
      tx.categoryId,
      tx.breakdownId,
      tx.categoryName,
      tx.breakdownName,
    );
    setShowEditModal(true);
  };

  const handleEditTypeChange = (nextType: TransactionType) => {
    setEditType(nextType);
    if (nextType === "income") setEditPoints(0);
    setEditStoreName("");
    syncEditCategories(nextType);
  };

  const handleEditCategoryChange = (nextCategoryId: string) => {
    setEditCategoryId(nextCategoryId);
    const bds = breakdownsByCategory.get(nextCategoryId) ?? [];
    setEditBreakdowns(bds);
    setEditBreakdownId(null);
    setEditStoreName("");
  };

  const handleUpdate = async () => {
    if (!editingTxId || !editingTx) return;

    const amount = resolveTransactionAmountInput(editAmountRaw);
    if (!isValidTransactionAmount(amount, editMemo, editPoints)) {
      Alert.alert(
        "エラー",
        amount !== null && amount > MAX_TRANSACTION_AMOUNT
          ? `金額が上限（${MAX_TRANSACTION_AMOUNT.toLocaleString("ja-JP")}円）を超えています`
          : editType === "expense"
            ? "金額・メモ・ポイントのいずれかを入力してください"
            : "金額またはメモを入力してください",
      );
      return;
    }
    if (!editCategoryId) {
      Alert.alert("エラー", "カテゴリを選択してください");
      return;
    }
    if (!editAccountId) {
      Alert.alert("エラー", "口座を選択してください");
      return;
    }

    const updateWrite = updateTransactionFromPrevious(
      editingTx,
      editDate,
      amount,
      editType,
      editCategoryId,
      editAccountId,
      editMemo,
      editBreakdownId,
      null,
      {
        accountName: selectedEditAccount?.name ?? editingTx.accountName,
        categoryName: selectedEditCategory?.name ?? editingTx.categoryName,
        categoryColor: selectedEditCategory?.color ?? editingTx.categoryColor,
        ...(selectedEditCategory
          ? selectedEditCategory.icon !== undefined
            ? { categoryIcon: selectedEditCategory.icon }
            : {}
          : editingTx.categoryIcon !== undefined
            ? { categoryIcon: editingTx.categoryIcon }
            : {}),
        breakdownName: selectedEditBreakdown?.name ?? editingTx.breakdownName,
        storeName: editStoreName,
      },
      editPoints === (editingTx.points ?? 0) ? undefined : editPoints,
    );

    await waitForPendingWrite(updateWrite, WRITE_ACK_TIMEOUT_MS);

    setShowEditModal(false);
    setEditingTxId(null);
    setEditingTx(null);
    // 自分の書き込み直後は forceServer を使わない（削除時と同じ理由）。
    refreshPaginatedTransactionsIfStale();
    refreshMonthTransactionsIfStale();
    refreshCachedStoreOptions();
  };

  const handleEditAccountPickerOpen = async () => {
    setEditAccounts(accountOptions);
  };

  const handleSelectDate = (dateStr: string) => {
    if (selectedDate === dateStr) {
      setSelectedDate(null);
      setSelectedDateTxs([]);
    } else {
      setSelectedDate(dateStr);
      setSelectedDateTxs(transactions.filter((tx) => tx.date === dateStr));
    }
  };

  const incomeColor = colors.income;
  const expenseColor = colors.expense;

  const renderTransactionItem = (tx: Transaction) => {
    const isSelected = selectedTxIds.includes(tx.id);
    const amountText = `${tx.type === "income" ? "+" : "-"}¥${formatAmount(tx.amount)}`;
    const pts = tx.points || undefined;
    const note = tx.memo;
    const subtitleParts = [
      tx.storeName,
      (accountDisplay === "name" ||
        (accountDisplay === "dot" && !accountColors.has(tx.accountId ?? ""))) &&
        tx.accountName,
    ].filter(Boolean);
    const liveCategory = tx.categoryId
      ? categoryById.get(tx.categoryId)
      : undefined;
    const badgeColor = liveCategory?.color ?? tx.categoryColor;
    const badgeIcon = liveCategory ? liveCategory.icon : tx.categoryIcon;
    const badgeCategoryName = liveCategory?.name ?? tx.categoryName;
    return (
      <TouchableOpacity
        key={tx.id}
        style={[
          styles.txRow,
          isSelectionMode && styles.txRowSelection,
        ]}
        activeOpacity={0.75}
        onLongPress={() => handleLongPressTransaction(tx.id)}
        delayLongPress={220}
        onPress={() => {
          if (isSelectionMode) {
            toggleSelection(tx.id);
          } else {
            openEditModal(tx);
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={`${tx.categoryName} ${amountText} ${displayDate(tx.date)}`}
      >
        {isSelectionMode ? (
          <View
            style={[
              styles.checkbox,
              { borderColor: colors.tint },
              isSelected && { backgroundColor: colors.tint },
            ]}
          >
            {isSelected ? (
              <IconSymbol name="checkmark" size={14} color={colors.onTint} />
            ) : null}
          </View>
        ) : null}

        <View
          style={[
            styles.txItem,
            !!pts && styles.txItemWithPoints,
            {
              backgroundColor: isSelected ? colors.tintSoft : colors.card,
              borderColor: isSelected ? colors.tint : colors.border,
            },
            getCardShadow(colors),
            isSelectionMode && styles.txItemShifted,
          ]}
        >
          <CategoryBadge
            color={badgeColor}
            icon={badgeIcon}
            categoryName={badgeCategoryName}
            size={36}
          />

          <View style={styles.txMain}>
            <View style={styles.txHeaderLine}>
              {accountDisplay === "dot" &&
                tx.accountId &&
                accountColors.has(tx.accountId) && (
                  <View
                    accessibilityLabel={tx.accountName}
                    style={{
                      backgroundColor: accountColors.get(tx.accountId),
                      width: 9,
                      height: 9,
                      borderRadius: 5,
                      marginRight: 3,
                    }}
                  />
                )}
              <Text
                style={[styles.txCategory, { color: colors.text }]}
                numberOfLines={1}
              >
                {tx.categoryName}
              </Text>
              {tx.breakdownName ? (
                <View
                  style={[
                    styles.txBreakdownPill,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text
                    style={[styles.txBreakdownText, { color: colors.subText }]}
                    numberOfLines={1}
                  >
                    {tx.breakdownName}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text
              style={[styles.txSubMeta, { color: colors.subText }]}
              numberOfLines={1}
            >
              {[displayDate(tx.date), ...subtitleParts].join(" · ")}
            </Text>

            {note ? (
              <Text
                style={[styles.txMemo, { color: colors.subText }]}
                numberOfLines={1}
              >
                {note}
              </Text>
            ) : null}
          </View>

          <View style={styles.txTrailing}>
            <View style={styles.txAmountCol}>
              {pts ? <View style={styles.txPointsSpacer} /> : null}
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
                style={[
                  styles.txAmount,
                  { color: tx.type === "income" ? incomeColor : expenseColor },
                  isSelectionMode && styles.txAmountSelecting,
                ]}
              >
                {amountText}
              </Text>
              {pts ? (
                <View
                  style={[
                    styles.txPointsBadge,
                    { backgroundColor: colors.tintSoft },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.txPointsText, { color: colors.tint }]}
                  >
                    P {pts.toLocaleString("ja-JP")}
                  </Text>
                </View>
              ) : null}
            </View>
            {!isSelectionMode ? (
              <IconSymbol
                name="chevron.right"
                size={15}
                color={colors.subText}
              />
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // --- カレンダー計算 ---
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
  const calendarCells: (number | null)[] = [
    ...Array(firstDayOfWeek).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background },
        viewMode === "list" &&
          isHistorySearchExpanded && {
            paddingBottom: bottomTabOverflow + (isSelectionMode ? 96 : 8),
          },
      ]}
    >
      <View style={styles.topControls}>
        <View style={styles.topControlRow}>
          <View style={styles.segmentWrap}>
            <IosSegmentedControl
              colors={colors}
              value={viewMode}
              onChange={(next) => {
                if (next === "list") handleSwitchToListView();
                else handleSwitchToCalendarView();
              }}
              options={[
                { value: "list", label: "リスト" },
                { value: "calendar", label: "カレンダー" },
              ]}
            />
          </View>
          {viewMode === "list" && visibleListTransactions.length > 0 ? (
            <TouchableOpacity
              style={[
                styles.headerActionButton,
                {
                  backgroundColor: isSelectionMode
                    ? colors.tintSoft
                    : colors.card,
                  borderColor: isSelectionMode ? colors.tint : colors.border,
                },
              ]}
              onPress={() => {
                if (isSelectionMode) {
                  exitSelectionMode();
                } else {
                  setIsSelectionMode(true);
                  setSelectedTxIds([]);
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={
                isSelectionMode ? "選択モードを終了" : "複数選択してコピー"
              }
            >
              <Text style={[styles.headerActionText, { color: colors.tint }]}>
                {isSelectionMode ? "完了" : "選択"}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {viewMode === "calendar" ? (
          <View
            style={[
              styles.monthNav,
              { backgroundColor: colors.card, borderColor: colors.border },
              getCardShadow(colors),
            ]}
          >
            <TouchableOpacity
              onPress={prevMonth}
              style={styles.navButton}
              accessibilityRole="button"
              accessibilityLabel="前月"
            >
              <IconSymbol name="chevron.left" size={18} color={colors.tint} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.monthTitleButton}
              onPress={() => setShowMonthPicker((visible) => !visible)}
              accessibilityRole="button"
              accessibilityLabel="表示月を選択"
            >
              <Text style={[styles.monthTitle, { color: colors.text }]}>
                {formatYearMonthLabel(year, month, "monthly")}
              </Text>
              <IconSymbol name="chevron.down" size={15} color={colors.tint} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={nextMonth}
              style={styles.navButton}
              accessibilityRole="button"
              accessibilityLabel="翌月"
            >
              <IconSymbol name="chevron.right" size={18} color={colors.tint} />
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {viewMode === "calendar" && showMonthPicker ? (
        <MonthPickerModal
          visible={showMonthPicker}
          colors={colors}
          year={year}
          month={month}
          title="表示月を選択"
          onClose={() => setShowMonthPicker(false)}
          onChange={(nextYear, nextMonth) => {
            setYear(nextYear);
            setMonth(nextMonth);
            clearCalendarSelection();
          }}
        />
      ) : null}

      {viewMode === "list" ? (
        <HistorySearchPanel
          pointsOnly={pointsOnly}
          colors={colors}
          type={historySearchType}
          categoryName={historySearchCategoryName}
          breakdownName={historySearchBreakdownName}
          accountName={historySearchAccountName}
          storeName={historySearchStoreName}
          memoQuery={historySearchMemoQuery}
          fromDate={historySearchFromDate}
          toDate={historySearchToDate}
          datePickerTarget={searchDatePickerTarget}
          categoryOptions={historySearchCategoryOptions}
          breakdownOptions={historySearchBreakdownOptions}
          accountOptions={historySearchAccountOptions}
          storeOptions={historySearchStoreOptions}
          expanded={isHistorySearchExpanded}
          onExpandedChange={setIsHistorySearchExpanded}
          onTypeChange={handleHistorySearchTypeChange}
          onCategoryNameChange={setHistorySearchCategoryName}
          onBreakdownNameChange={setHistorySearchBreakdownName}
          onAccountNameChange={setHistorySearchAccountName}
          onStoreNameChange={setHistorySearchStoreName}
          onMemoQueryChange={setHistorySearchMemoQuery}
          onFromDateChange={setHistorySearchFromDate}
          onToDateChange={setHistorySearchToDate}
          onDatePickerTargetChange={setSearchDatePickerTarget}
          onClearConditions={clearHistorySearchConditions}
          onSubmit={applyHistorySearchConditions}
        />
      ) : null}

      {showSearchTotals && !isHistorySearchExpanded ? (
        <View
          style={[
            styles.searchTotalsBar,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.searchTotalsCount, { color: colors.subText }]}>
            {searchTotals.count}件
          </Text>
          <View style={styles.searchTotalsAmounts}>
            {pointsOnly || sumPoints(filteredListTransactions) > 0 ? (
              <Text style={{ color: colors.tint, fontWeight: "700" }}>
                {sumPoints(filteredListTransactions).toLocaleString("ja-JP")} pt
              </Text>
            ) : null}
            {searchTotals.hasIncome ? (
              <Text style={[styles.searchTotalsAmount, { color: incomeColor }]}>
                +¥{formatAmount(searchTotals.income)}
              </Text>
            ) : null}
            {searchTotals.hasExpense ? (
              <Text style={[styles.searchTotalsAmount, { color: expenseColor }]}>
                -¥{formatAmount(searchTotals.expense)}
              </Text>
            ) : null}
            {searchTotals.hasIncome && searchTotals.hasExpense ? (
              <Text
                style={[
                  styles.searchTotalsAmount,
                  { color: searchTotals.net >= 0 ? incomeColor : expenseColor },
                ]}
              >
                差引 {searchTotals.net >= 0 ? "+" : "-"}¥
                {formatAmount(Math.abs(searchTotals.net))}
              </Text>
            ) : null}
            {!searchTotals.hasIncome && !searchTotals.hasExpense ? (
              <Text
                style={[styles.searchTotalsAmount, { color: colors.subText }]}
              >
                ¥0
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {viewMode === "list" ? (
        // --- リストビュー（カーソルページング + 仮想化）---
        <FlatList
          style={styles.listFill}
          showsVerticalScrollIndicator={false}
          data={visibleListTransactions}
          extraData={`${isSelectionMode ? selectedTxIds.join(",") : ""}|${accountDisplay}`}
          keyExtractor={(tx) => tx.id}
          renderItem={({ item }) => renderTransactionItem(item)}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: bottomTabOverflow + (isSelectionMode ? 96 : 24) },
          ]}
          onScrollBeginDrag={() => {
            canLoadMoreRef.current = true;
            handleHistoryScrollBeginDrag();
          }}
          onEndReached={handleListEndReached}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={isPullRefreshing}
              onRefresh={handlePullRefresh}
              tintColor={colors.tint}
            />
          }
          ListEmptyComponent={
            // 検索中は ProgressOverlay が出るので、一覧側には何も出さない。
            searchResultsPending || paginatedLoadingInitial ? undefined : (
              <Text style={[styles.emptyText, { color: colors.subText }]}>
                {hiddenFutureCount > 0
                  ? `記録がありません（未来の日付の${hiddenFutureCount}件は非表示です）`
                  : "記録がありません"}
              </Text>
            )
          }
          ListFooterComponent={
            paginatedLoadingMore ? (
              <Text style={[styles.emptyText, { color: colors.subText }]}>
                読み込み中…
              </Text>
            ) : undefined
          }
        />
      ) : (
        // --- カレンダービュー ---
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: bottomTabOverflow + (isSelectionMode ? 96 : 24) },
          ]}
          onScrollBeginDrag={handleHistoryScrollBeginDrag}
        >
          <View>
            {/* 曜日ヘッダー */}
            <View style={styles.weekHeader}>
              {WEEKDAYS.map((w, i) => (
                <Text
                  key={w}
                  style={[
                    styles.weekDay,
                    {
                      color:
                        i === 0
                          ? expenseColor
                          : i === 6
                            ? incomeColor
                            : colors.subText,
                    },
                  ]}
                >
                  {w}
                </Text>
              ))}
            </View>

            {/* 日付グリッド */}
            <View style={styles.calendarGrid}>
              {calendarCells.map((day, idx) => {
                if (day === null)
                  return <View key={`e-${idx}`} style={styles.dayCell} />;
                const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const hasData = markedDates.includes(dateStr);
                const isSelected = selectedDate === dateStr;
                const dayOfWeek = idx % 7;
                const dayColor =
                  dayOfWeek === 0
                    ? expenseColor
                    : dayOfWeek === 6
                      ? incomeColor
                      : colors.text;

                return (
                  <TouchableOpacity
                    key={dateStr}
                    style={styles.dayCell}
                    onPress={() => hasData && handleSelectDate(dateStr)}
                  >
                    <View
                      style={[
                        styles.dayCircle,
                        isSelected && { backgroundColor: colors.tint },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNumber,
                          { color: isSelected ? colors.onTint : dayColor },
                          isSelected && { fontWeight: "700" },
                        ]}
                      >
                        {day}
                      </Text>
                    </View>
                    {hasData ? (
                      <View
                        style={[
                          styles.dateDot,
                          { backgroundColor: colors.tint },
                        ]}
                      />
                    ) : (
                      <View style={styles.dateDotPlaceholder} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 選択日の記録 */}
            {selectedDate && (
              <View style={{ marginTop: 8 }}>
                <Text
                  style={[styles.selectedDateTitle, { color: colors.subText }]}
                >
                  {displayDate(selectedDate)}
                </Text>
                {selectedDateTxs.map((tx) => renderTransactionItem(tx))}
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {isSelectionMode ? (
        <View
          style={[
            styles.selectionBar,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.separator,
              paddingBottom: bottomTabOverflow + 8,
            },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.selectionButton,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={exitSelectionMode}
          >
            <Text style={[styles.selectionCancelText, { color: colors.text }]}>
              キャンセル
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.selectionButton,
              { backgroundColor: colors.tint, borderColor: colors.tint },
              selectedTxIds.length === 0 && { opacity: 0.45 },
            ]}
            disabled={selectedTxIds.length === 0}
            onPress={handleOpenBulkCopy}
          >
            <Text style={[styles.selectionCopyText, { color: colors.onTint }]}>
              {getSelectionCopyButtonLabel(selectedTxIds.length)}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Modal visible={showBulkCopyModal} transparent animationType="fade">
        <View style={styles.copyModalOverlay}>
          <View
            style={[styles.copyModalCard, { backgroundColor: colors.card }]}
          >
            <Text style={[styles.copyModalTitle, { color: colors.text }]}>
              一括コピー
            </Text>
            <Text style={[styles.copyModalDesc, { color: colors.subText }]}>
              コピー先の日付を選択してください
            </Text>

            <TouchableOpacity
              style={[styles.copyDateButton, { borderColor: colors.border }]}
              onPress={() => setShowCopyDatePicker(true)}
            >
              <Text style={[styles.copyDateText, { color: colors.text }]}>
                {displayDate(copyDate)}
              </Text>
            </TouchableOpacity>

            {showCopyDatePicker ? (
              Platform.OS === "ios" ? (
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
                      onPress={() => setCopyDate(formatDate(new Date()))}
                    >
                      <Text
                        style={[styles.datePickerToday, { color: colors.tint }]}
                      >
                        今日
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setShowCopyDatePicker(false)}
                    >
                      <Text
                        style={[styles.datePickerDone, { color: colors.tint }]}
                      >
                        完了
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <DateTimePicker
                    value={toLocalDate(copyDate)}
                    mode="date"
                    display="spinner"
                    locale="ja-JP"
                    themeVariant={colors.mode}
                    onChange={(_, selected) => {
                      if (selected) setCopyDate(formatDate(selected));
                    }}
                  />
                </View>
              ) : (
                <DateTimePicker
                  value={toLocalDate(copyDate)}
                  mode="date"
                  display="default"
                  onChange={(event, selected) => {
                    setShowCopyDatePicker(false);
                    if (event.type === "set" && selected) {
                      setCopyDate(formatDate(selected));
                    }
                  }}
                />
              )
            ) : null}

            <View style={styles.copyModalActions}>
              <TouchableOpacity
                style={[
                  styles.copyActionButton,
                  { borderColor: colors.border },
                ]}
                onPress={() => {
                  setShowBulkCopyModal(false);
                  setShowCopyDatePicker(false);
                }}
              >
                <Text style={[styles.copyActionCancel, { color: colors.text }]}>
                  キャンセル
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.copyActionButton,
                  { backgroundColor: colors.tint, borderColor: colors.tint },
                ]}
                onPress={handleExecuteBulkCopy}
              >
                <Text style={[styles.copyActionRun, { color: colors.onTint }]}>
                  コピー実行
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showEditModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setShowEditModal(false);
          setEditingTx(null);
          setEditingTxId(null);
        }}
      >
        <View
          style={[
            styles.editSheetContainer,
            {
              backgroundColor: colors.background,
              paddingTop: Platform.OS === "ios" ? 0 : safeAreaInsets.top,
            },
          ]}
        >
          <View
            style={[
              styles.modalHeader,
              {
                backgroundColor: colors.card,
                borderBottomColor: colors.separator,
              },
            ]}
          >
            <TouchableOpacity
              onPress={handleDeleteFromEditModal}
              style={styles.modalHeaderSide}
              accessibilityRole="button"
              accessibilityLabel="この記録を削除"
            >
              <Text style={[styles.modalDeleteText, { color: colors.danger }]}>
                削除
              </Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              記録を編集
            </Text>
            <TouchableOpacity
              style={[styles.modalHeaderSide, styles.modalHeaderRight]}
              onPress={() => {
                setShowEditModal(false);
                setEditingTx(null);
                setEditingTxId(null);
              }}
            >
              <Text style={[styles.modalClose, { color: colors.tint }]}>
                閉じる
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.modalEditorContainer}>
            <TransactionEditor
              colors={colors}
              type={editType}
              amountRaw={editAmountRaw}
              date={editDate}
              categories={editCategories}
              accounts={editAccounts}
              accountId={editAccountId}
              categoryId={editCategoryId}
              breakdowns={getHistoryEditEditorBreakdowns(breakdownOptions)}
              breakdownId={editBreakdownId}
              storeName={editStoreName}
              storeOptions={editStoreOptions}
              memo={editMemo}
              points={editPoints}
              onPointsChange={setEditPoints}
              incomeColor={incomeColor}
              expenseColor={expenseColor}
              footerBottomPadding={safeAreaInsets.bottom + 18}
              isInsideModal
              onAccountPickerOpen={handleEditAccountPickerOpen}
              submitLabel="更新する"
              onTypeChange={handleEditTypeChange}
              onAmountRawChange={setEditAmountRaw}
              onDateChange={setEditDate}
              onAccountChange={setEditAccountId}
              onCategoryChange={handleEditCategoryChange}
              onBreakdownChange={setEditBreakdownId}
              onStoreChange={setEditStoreName}
              onStorePickerOpen={() =>
                refreshCachedStoreOptions({ full: true })
              }
              onMemoChange={setEditMemo}
              onSubmit={handleUpdate}
            />
          </View>
        </View>
      </Modal>

      <Modal visible={showUncopiedModal} transparent animationType="fade">
        <View style={styles.copyModalOverlay}>
          <View
            style={[styles.copyModalCard, { backgroundColor: colors.card }]}
          >
            <Text style={[styles.copyModalTitle, { color: colors.text }]}>
              一部コピーされませんでした
            </Text>
            <Text style={[styles.copyModalDesc, { color: colors.subText }]}>
              保存に失敗したため、下記はコピーされませんでした。通信状況を確認して
              もう一度お試しください。
            </Text>

            <ScrollView
              style={styles.uncopiedList}
              contentContainerStyle={styles.uncopiedListContent}
            >
              {uncopiedRecords.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.uncopiedItem,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.background,
                    },
                  ]}
                >
                  <Text style={[styles.uncopiedTitle, { color: colors.text }]}>
                    {displayDate(item.date)} /{" "}
                    {item.type === "income" ? "収入" : "支出"}
                  </Text>
                  <Text
                    style={[styles.uncopiedMeta, { color: colors.subText }]}
                  >
                    カテゴリ: {item.categoryName || "未分類"}
                  </Text>
                  {item.breakdownName ? (
                    <Text
                      style={[styles.uncopiedMeta, { color: colors.subText }]}
                    >
                      内訳: {item.breakdownName}
                    </Text>
                  ) : null}
                  <Text
                    style={[styles.uncopiedMeta, { color: colors.subText }]}
                  >
                    金額: ¥{formatAmount(item.amount)}
                  </Text>
                </View>
              ))}
            </ScrollView>

            <TouchableOpacity
              style={[
                styles.copyActionButton,
                {
                  backgroundColor: colors.tint,
                  borderColor: colors.tint,
                  marginTop: 10,
                },
              ]}
              onPress={() => {
                setShowUncopiedModal(false);
                setUncopiedRecords([]);
              }}
            >
              <Text style={[styles.copyActionRun, { color: colors.onTint }]}>
                閉じる
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ProgressOverlay
        visible={
          searchResultsPending ||
          (paginatedLoadingInitial && filteredListTransactions.length === 0)
        }
        message={searchResultsPending ? "検索中…" : "読み込み中…"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topControls: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
  },
  topControlRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  segmentWrap: {
    flex: 1,
    minWidth: 0,
  },
  headerActionButton: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  headerActionText: {
    fontSize: 14,
    fontWeight: "700",
  },
  monthNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 6,
  },
  navButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  monthTitleButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    flex: 1,
  },
  monthTitle: {
    fontSize: 17,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  listFill: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 110 },
  emptyText: { textAlign: "center", marginTop: 48, fontSize: 15 },
  searchTotalsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
  },
  searchTotalsCount: { fontSize: 13, fontWeight: "600" },
  searchTotalsAmounts: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
  },
  searchTotalsAmount: {
    fontSize: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  txRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  txRowSelection: {
    paddingLeft: 2,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  txItem: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    flex: 1,
  },
  txItemWithPoints: {
    paddingVertical: 8,
    minHeight: 74,
  },
  txItemShifted: { marginLeft: 2, paddingHorizontal: 12 },
  txMain: { flex: 1, minWidth: 0, gap: 3 },
  txHeaderLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  txCategory: {
    fontSize: 15,
    fontWeight: "600",
    flexShrink: 1,
  },
  txBreakdownPill: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: "48%",
  },
  txBreakdownText: {
    fontSize: 11,
    fontWeight: "600",
  },
  txSubMeta: {
    fontSize: 12,
    lineHeight: 16,
  },
  txMemo: {
    fontSize: 12,
    lineHeight: 16,
  },
  txTrailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "42%",
  },
  txAmountCol: {
    alignItems: "flex-end",
    flexShrink: 1,
  },
  txPointsSpacer: {
    height: 22,
  },
  txPointsBadge: {
    marginTop: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    alignSelf: "flex-end",
    overflow: "hidden",
  },
  txPointsText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  txAmount: {
    fontSize: 16,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    textAlign: "right",
  },
  txAmountSelecting: { fontSize: 15 },
  weekHeader: { flexDirection: "row", marginBottom: 6, marginTop: 4 },
  weekDay: { flex: 1, textAlign: "center", fontSize: 12, fontWeight: "600" },
  calendarGrid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: {
    width: `${100 / 7}%`,
    alignItems: "center",
    paddingVertical: 4,
  },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  dayNumber: { fontSize: 15, fontVariant: ["tabular-nums"] },
  dateDot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
  dateDotPlaceholder: { width: 5, height: 5, marginTop: 2 },
  selectedDateTitle: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 8,
    marginLeft: 4,
  },
  selectionBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 10,
    paddingTop: 10,
    paddingHorizontal: 16,
  },
  selectionButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  selectionCancelText: { fontSize: 15, fontWeight: "600" },
  selectionCopyText: { fontSize: 15, fontWeight: "700" },
  copyModalOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
    paddingHorizontal: 20,
  },
  copyModalCard: {
    width: "100%",
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  copyModalTitle: { fontSize: 18, fontWeight: "700" },
  copyModalDesc: { fontSize: 13, marginTop: 4, marginBottom: 14, lineHeight: 19 },
  copyDateButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  copyDateText: { fontSize: 16, fontWeight: "600" },
  inlineDatePickerWrap: {
    marginTop: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    overflow: "hidden",
  },
  inlineDatePickerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  datePickerToday: { fontSize: 15, fontWeight: "600" },
  datePickerDone: { fontSize: 16, fontWeight: "700" },
  copyActionButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  copyActionCancel: { fontSize: 15, fontWeight: "600" },
  copyActionRun: { fontSize: 15, fontWeight: "700" },
  copyModalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  uncopiedList: {
    maxHeight: 260,
    marginTop: 8,
  },
  uncopiedListContent: {
    gap: 8,
  },
  uncopiedItem: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  uncopiedTitle: { fontSize: 13, fontWeight: "700" },
  uncopiedMeta: {
    fontSize: 12,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  editSheetContainer: {
    flex: 1,
  },
  modalHeader: {
    minHeight: 54,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalHeaderSide: {
    minWidth: 64,
    paddingVertical: 8,
  },
  modalHeaderRight: {
    alignItems: "flex-end",
  },
  modalTitle: { fontSize: 17, fontWeight: "700" },
  modalClose: { fontSize: 16, fontWeight: "700" },
  modalDeleteText: { fontSize: 16, fontWeight: "600" },
  modalEditorContainer: { flex: 1, minHeight: 0 },
});
