import { accountDotColor } from "@/lib/historyDisplayPreferenceFormat";
import { router, useFocusEffect, type Href } from "expo-router";
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    ActionSheetIOS,
    Alert,
    Animated,
    Easing,
    InputAccessoryView,
    Keyboard,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import CategoryEditorPanel, {
    type CategoryEditorInitialDraft,
    type CategoryEditorSubmitPayload,
} from "@/components/CategoryEditorPanel";
import { InviteQrCode } from "@/components/InviteQrCode";
import MoneyInputModal from "@/components/MoneyInputModal";
import ProgressOverlay, {
    type ProgressOverlayProgress,
} from "@/components/ProgressOverlay";
import { IconSymbol } from "@/components/ui/IconSymbol";
import {
    CategoryBadge,
    IosGroupedSection,
    IosIconBadge,
    IosListRow,
    IosSegmentedControl,
} from "@/components/ui/IosPrimitives";
import { useBottomTabOverflow } from "@/components/ui/TabBarBackground";
import { resolveCategoryIcon } from "@/constants/CategoryIcons";
import { THEME_IDS, THEMES } from "@/constants/Themes";
import { useAppTheme } from "@/hooks/useAppTheme";
import { useCsvImportPurchase } from "@/hooks/useCsvImportPurchase";
import { useCollection } from "@/hooks/useFirestore";
import { useHistoryDisplayPreference } from "@/hooks/useHistoryDisplayPreference";
import {
    ACCOUNT_DELETION_CONFIRMATION_TEXT,
    isAccountDeletionConfirmationValid,
} from "@/lib/accountDeletion";
import {
    deleteCurrentUserAccountWithReauthRetry,
    getCurrentUser,
    reauthenticateAndRevokeAppleToken,
    signOut,
} from "@/lib/auth";
import { exportCSV } from "@/lib/csvExport";
import type { CsvFormat } from "@/lib/csvFormat";
import { formatImportErrors, prepareCsvImport } from "@/lib/csvImport";
import {
    Account,
    addAccount,
    addBreakdown,
    Breakdown,
    Category,
    DEFAULT_ACCOUNT_ID,
    deleteAccountAndMoveToDefault,
    deleteBreakdown,
    deleteCategory,
    deleteHouseholdDataAndCurrentUserProfile,
    getAccounts,
    getAllTransactions,
    getBreakdownsByCategory,
    getCategories,
    getCategoryDeletionImpact,
    getMonthlyBudgets,
    householdCollection,
    mapAccount,
    resetCategoryAndBreakdownsToDefault,
    resetFirestoreForDevelopment,
    saveCategoryWithBudget,
    TransactionType,
    updateAccountBalance,
    updateAccountName,
    updateBreakdown,
    updateBreakdownDisplayOrders,
    updateCategoryDisplayOrders,
} from "@/lib/firestore";
import {
    buildCategorySavePlan,
    generateClientCategoryId,
} from "@/lib/categorySavePlan";
import { buildFirestoreQueryKey } from "@/lib/firestoreSubscription";
import {
    approveJoinRequest,
    getHouseholdId,
    getHouseholdMembers,
    getInviteCode,
    getPendingJoinRequests,
    HouseholdJoinRequest,
    regenerateInviteCode,
    rejectJoinRequest,
    removeHouseholdMember,
    type HouseholdMember,
} from "@/lib/household";
import { waitForPendingWrite } from "@/lib/pendingWrite";
import { buildBudgetInputMap } from "@/lib/settingsBudgetEditor";
import { getMemberRemovalActionLabel } from "@/lib/settingsHouseholdMembers";
import {
    formatAccountBalanceInputDisplay,
    getSettingsKeyboardAccessoryPreview,
    resolveAccountBalanceInput,
    resolveBudgetInput,
    type SettingsKeyboardField,
} from "@/lib/settingsKeyboardAccessory";
import {
    buildAccountEditorDraft,
    buildBreakdownEditorDraft,
    buildCategoryEditorDraft,
    buildEditorMeta,
    buildEmptyAccountEditorDraft,
    buildEmptyBreakdownEditorDraft,
    buildEmptyCategoryEditorDraft,
    type SettingsManagerTab,
} from "@/lib/settingsManagerEditor";
import { getSettingsWriteAvailability } from "@/lib/settingsWriteAvailability";

const WRITE_ACK_TIMEOUT_MS = 900;

const PRESET_COLORS = [
  "#6E8FB5",
  "#88A8C8",
  "#9BB8D8",
  "#6E9E94",
  "#8FAE8B",
  "#C96B7B",
  "#C2879F",
  "#C98A4B",
  "#D9B36B",
  "#9C8AC9",
  "#A88FB8",
  "#7D8A99",
  "#A09A94",
  "#A98E7E",
  "#7BA277",
];

const KEYBOARD_ACCESSORY_VIEW_ID = "settings-keyboard-accessory";

type NumericInputTarget = "account-balance";

export default function SettingsScreen() {
  const { colors, themeId, setThemeId } = useAppTheme();
  const bottomTabOverflow = useBottomTabOverflow();
  const {
    showFutureTransactions,
    setShowFutureTransactions,
    accountDisplay,
    setAccountDisplay,
  } = useHistoryDisplayPreference();
  const insets = useSafeAreaInsets();
  const {
    access: csvImportAccess,
    purchasing: csvImportPurchasing,
    purchase: purchaseCsvImport,
    restore: restoreCsvImport,
  } = useCsvImportPurchase();

  const sheetAnim = useRef(new Animated.Value(220)).current;

  const [categories, setCategories] = useState<Category[]>([]);
  const [breakdowns, setBreakdowns] = useState<Breakdown[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);

  const [showManagerModal, setShowManagerModal] = useState(false);
  const [showInviteQr, setShowInviteQr] = useState(false);
  const [showEditorModal, setShowEditorModal] = useState(false);
  // 口座の残高保存は全取引を読むため時間がかかる。実行中フラグでボタンに反映する。
  const [savingAccount, setSavingAccount] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const savingCategoryRef = useRef(false);
  const [managerMode, setManagerMode] = useState<"category" | "account">(
    "category",
  );

  useEffect(() => {
    if (showEditorModal) {
      sheetAnim.setValue(220);
      Animated.timing(sheetAnim, {
        toValue: 0,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [showEditorModal, sheetAnim]);

  const [managerTab, setManagerTab] = useState<SettingsManagerTab>("category");
  const [activeType, setActiveType] = useState<TransactionType>("expense");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null,
  );

  const [categoryEditingId, setCategoryEditingId] = useState<string | null>(
    null,
  );
  const [categoryEditorDraft, setCategoryEditorDraft] =
    useState<CategoryEditorInitialDraft | null>(null);
  const [categoryEditorNonce, setCategoryEditorNonce] = useState(0);

  const [breakdownEditingId, setBreakdownEditingId] = useState<string | null>(
    null,
  );
  const [breakdownNameInput, setBreakdownNameInput] = useState("");
  const [accountEditingId, setAccountEditingId] = useState<string | null>(null);
  const [accountNameInput, setAccountNameInput] = useState("");
  const [accountBalanceInput, setAccountBalanceInput] = useState("");
  const [activeKeyboardField, setActiveKeyboardField] =
    useState<SettingsKeyboardField>(null);
  const [numericInputTarget, setNumericInputTarget] =
    useState<NumericInputTarget | null>(null);

  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] =
    useState<ProgressOverlayProgress | null>(null);
  // 誤操作防止のため、破壊的操作を含むセクションはデフォルトで閉じる。
  const [householdSectionExpanded, setHouseholdSectionExpanded] =
    useState(false);
  // 誤操作防止のため、破壊的操作を含むセクションはデフォルトで閉じる
  // （Issue #10 対応。App Store Guideline 5.1.1(v) 再却下リスクを承知の上での変更。
  // 経緯は docs/decisions/ 参照）。
  const [accountSectionExpanded, setAccountSectionExpanded] = useState(false);
  const [budgetInputs, setBudgetInputs] = useState<Record<string, string>>({});
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [householdMembers, setHouseholdMembers] = useState<HouseholdMember[]>(
    [],
  );
  const [pendingJoinRequests, setPendingJoinRequests] = useState<
    HouseholdJoinRequest[]
  >([]);
  const [householdLoading, setHouseholdLoading] = useState(false);
  const [regeneratingInviteCode, setRegeneratingInviteCode] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [accountDeletionProgress, setAccountDeletionProgress] =
    useState<ProgressOverlayProgress | null>(null);
  const [memberRemovalMessage, setMemberRemovalMessage] = useState<
    string | null
  >(null);
  const [memberRemovalProgress, setMemberRemovalProgress] =
    useState<ProgressOverlayProgress | null>(null);
  const currentUser = getCurrentUser();

  const settingsConnectivitySubscription = useCollection<Account>(
    buildFirestoreQueryKey(householdId, "accounts", "settings-connectivity"),
    () => (householdId ? householdCollection(householdId, "accounts") : null),
    mapAccount,
  );
  const settingsWriteAvailability = getSettingsWriteAvailability({
    settingsDataFromCache:
      !settingsConnectivitySubscription.loading &&
      settingsConnectivitySubscription.fromCache,
  });
  const isSettingsWriteDisabled = !settingsWriteAvailability.canWrite;

  useEffect(() => {
    if (isSettingsWriteDisabled && numericInputTarget !== null) {
      setNumericInputTarget(null);
    }
    if (isSettingsWriteDisabled && showEditorModal) {
      setShowEditorModal(false);
      setActiveKeyboardField(null);
      Keyboard.dismiss();
    }
  }, [isSettingsWriteDisabled, numericInputTarget, showEditorModal]);

  const showSettingsOfflineAlert = () => {
    Alert.alert(
      "オンライン接続が必要です",
      "設定変更は他メンバーの操作と競合しやすいため、オフライン中は操作できません。オンライン復帰後に更新してください。",
    );
  };

  const guardSettingsWrite = (): boolean => {
    if (!isSettingsWriteDisabled) return true;
    showSettingsOfflineAlert();
    return false;
  };

  const closeTransientInputs = () => {
    setActiveKeyboardField(null);
    setNumericInputTarget(null);
    Keyboard.dismiss();
  };

  const load = useCallback(async () => {
    const [incomeCategories, expenseCategories, loadedAccounts] =
      await Promise.all([
        getCategories("income"),
        getCategories("expense"),
        getAccounts(),
      ]);
    const allCategories = [...incomeCategories, ...expenseCategories];
    setCategories(allCategories);
    setAccounts(loadedAccounts);

    const firstCategory =
      allCategories.find((c) => c.type === activeType) ?? null;
    const nextCategoryId =
      selectedCategoryId &&
      allCategories.some((c) => c.id === selectedCategoryId)
        ? selectedCategoryId
        : (firstCategory?.id ?? null);

    setSelectedCategoryId(nextCategoryId);
    if (nextCategoryId) {
      setBreakdowns(await getBreakdownsByCategory(nextCategoryId));
    } else {
      setBreakdowns([]);
    }
  }, [activeType, selectedCategoryId]);

  const loadBudgetEditor = useCallback(async () => {
    const rows = await getMonthlyBudgets("expense");
    setBudgetInputs(buildBudgetInputMap(rows));
  }, []);

  const loadHouseholdInfo = useCallback(async () => {
    setHouseholdLoading(true);
    try {
      const nextHouseholdId = await getHouseholdId();
      setHouseholdId(nextHouseholdId);
      if (!nextHouseholdId) {
        setInviteCode(null);
        setHouseholdMembers([]);
        setPendingJoinRequests([]);
        return;
      }

      const [nextInviteCode, nextMembers, nextJoinRequests] = await Promise.all(
        [
          getInviteCode(nextHouseholdId),
          getHouseholdMembers(nextHouseholdId),
          getPendingJoinRequests(nextHouseholdId),
        ],
      );
      setInviteCode(nextInviteCode);
      setHouseholdMembers(nextMembers);
      setPendingJoinRequests(nextJoinRequests);
    } catch {
      setInviteCode(null);
      setHouseholdMembers([]);
      setPendingJoinRequests([]);
    } finally {
      setHouseholdLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      void loadBudgetEditor();
      void loadHouseholdInfo();
    }, [load, loadBudgetEditor, loadHouseholdInfo]),
  );

  useEffect(() => {
    void loadBudgetEditor();
  }, [loadBudgetEditor]);

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.type === activeType),
    [categories, activeType],
  );

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  );

  const handleMoveCategoryToIndex = async (
    categoryId: string,
    toIndex: number,
  ) => {
    if (!guardSettingsWrite()) return;

    const sorted = [...visibleCategories];
    const fromIndex = sorted.findIndex((c) => c.id === categoryId);
    if (fromIndex < 0 || fromIndex === toIndex) return;

    const [moved] = sorted.splice(fromIndex, 1);
    sorted.splice(toIndex, 0, moved);

    const movedQueue = [...sorted];
    const nextCategories = categories.map((category) =>
      category.type === activeType
        ? (movedQueue.shift() ?? category)
        : category,
    );

    setCategories(nextCategories);
    await updateCategoryDisplayOrders(sorted);
    await load();
  };

  const handleOpenCategoryOrderPicker = (
    categoryId: string,
    currentIndex: number,
  ) => {
    if (isSettingsWriteDisabled) return;
    const positionOptions = visibleCategories.map((_, i) => `${i + 1}番目`);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...positionOptions, "キャンセル"],
        cancelButtonIndex: positionOptions.length,
        title: "並び順を選択",
      },
      (buttonIndex) => {
        if (buttonIndex === positionOptions.length) return;
        if (buttonIndex === currentIndex) return;
        void handleMoveCategoryToIndex(categoryId, buttonIndex);
      },
    );
  };

  const handleMoveBreakdownToIndex = async (
    breakdownId: string,
    toIndex: number,
  ) => {
    if (!guardSettingsWrite()) return;

    const sorted = [...breakdowns];
    const fromIndex = sorted.findIndex(
      (breakdown) => breakdown.id === breakdownId,
    );
    if (fromIndex < 0 || fromIndex === toIndex) return;

    const [moved] = sorted.splice(fromIndex, 1);
    sorted.splice(toIndex, 0, moved);

    setBreakdowns(sorted);
    await updateBreakdownDisplayOrders(sorted);
    await reloadBreakdowns(selectedCategoryId);
  };

  const handleOpenBreakdownOrderPicker = (
    breakdownId: string,
    currentIndex: number,
  ) => {
    if (isSettingsWriteDisabled) return;
    const positionOptions = breakdowns.map((_, index) => `${index + 1}番目`);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...positionOptions, "キャンセル"],
        cancelButtonIndex: positionOptions.length,
        title: "並び順を選択",
      },
      (buttonIndex) => {
        if (buttonIndex === positionOptions.length) return;
        if (buttonIndex === currentIndex) return;
        void handleMoveBreakdownToIndex(breakdownId, buttonIndex);
      },
    );
  };

  const isEditingCurrentTab =
    (managerTab === "category" && categoryEditingId !== null) ||
    (managerTab === "breakdown" && breakdownEditingId !== null) ||
    (managerTab === "account" && accountEditingId !== null);

  const editorMeta = buildEditorMeta(managerTab, isEditingCurrentTab);

  const keyboardAccessoryPreview = useMemo(() => {
    return getSettingsKeyboardAccessoryPreview(activeKeyboardField, {
      categoryName: "",
      breakdownName: breakdownNameInput,
      accountName: accountNameInput,
      accountBalance: accountBalanceInput,
      budgetValue: "",
    });
  }, [
    accountBalanceInput,
    accountNameInput,
    activeKeyboardField,
    breakdownNameInput,
  ]);

  const resetCategoryForm = () => {
    setCategoryEditingId(null);
    setCategoryEditorDraft(null);
    setActiveKeyboardField(null);
  };

  const resetBreakdownForm = () => {
    setBreakdownEditingId(null);
    setBreakdownNameInput("");
    setActiveKeyboardField(null);
  };

  const resetAccountForm = () => {
    setAccountEditingId(null);
    setAccountNameInput("");
    setAccountBalanceInput("");
    setActiveKeyboardField(null);
  };

  const reloadBreakdowns = async (categoryId: string | null) => {
    if (!categoryId) {
      setBreakdowns([]);
      return;
    }
    setBreakdowns(await getBreakdownsByCategory(categoryId));
  };

  const handleTypeChange = (type: TransactionType) => {
    setActiveType(type);
    const first = categories.find((c) => c.type === type) ?? null;
    const nextId = first?.id ?? null;
    setSelectedCategoryId(nextId);
    void reloadBreakdowns(nextId);
    resetCategoryForm();
    resetBreakdownForm();
    resetAccountForm();
  };

  const handleSaveAccount = async () => {
    if (!guardSettingsWrite()) return;

    const trimmed = accountNameInput.trim();
    if (!trimmed) {
      Alert.alert("エラー", "口座名を入力してください");
      return;
    }

    const balance = resolveAccountBalanceInput(accountBalanceInput);
    if (balance === null) {
      Alert.alert("エラー", "初期残高の入力内容を確認してください");
      return;
    }

    setSavingAccount(true);
    try {
      if (accountEditingId) {
        // 口座名変更は全取引のスナップショット名を書き換えるため重い。
        // 名前が変わっていない（残高だけ変更）場合はスキップする。
        if (editingAccount?.name !== trimmed) {
          await waitForPendingWrite(
            updateAccountName(accountEditingId, trimmed),
            WRITE_ACK_TIMEOUT_MS,
          );
        }
        await waitForPendingWrite(
          updateAccountBalance(accountEditingId, balance),
          WRITE_ACK_TIMEOUT_MS,
        );
      } else {
        await waitForPendingWrite(
          addAccount(trimmed, balance),
          WRITE_ACK_TIMEOUT_MS,
        );
      }
    } catch (error) {
      Alert.alert(
        "エラー",
        error instanceof Error ? error.message : "保存に失敗しました",
      );
      return;
    } finally {
      setSavingAccount(false);
    }

    await load();
    resetAccountForm();
    setShowEditorModal(false);
  };

  const handleEditAccount = (account: Account) => {
    if (!guardSettingsWrite()) return;

    setAccountEditingId(account.id);
    const draft = buildAccountEditorDraft(account);
    setAccountNameInput(draft.name);
    setAccountBalanceInput(draft.balance);
    setManagerTab("account");
    setShowEditorModal(true);
  };

  const handleDeleteAccount = (account: Account) => {
    if (!guardSettingsWrite()) return;

    if (account.id === DEFAULT_ACCOUNT_ID || account.isDefault) {
      Alert.alert("削除不可", "既定口座は削除できません");
      return;
    }

    const initialBalanceWarning =
      account.initialBalance !== null && account.initialBalance !== 0
        ? `\n\n⚠️ 初期残高 ¥${account.initialBalance.toLocaleString()} は引き継がれません。`
        : "";

    Alert.alert(
      "口座を削除",
      `「${account.name}」の取引は既定口座へ移管されます。\n\n削除口座の現在の残高は既定口座に加算されません。移管される取引の収支のみが既定口座の残高に反映されます。${initialBalanceWarning}`,

      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "削除",
          style: "destructive",
          onPress: async () => {
            try {
              await waitForPendingWrite(
                deleteAccountAndMoveToDefault(account.id),
                WRITE_ACK_TIMEOUT_MS,
              );
              await load();
              resetAccountForm();
            } catch (error) {
              Alert.alert(
                "エラー",
                error instanceof Error
                  ? error.message
                  : "口座削除に失敗しました",
              );
            }
          },
        },
      ],
    );
  };

  const numericModalValue =
    numericInputTarget === "account-balance" ? accountBalanceInput : "";
  const handleNumericModalChange = (value: string) => {
    if (numericInputTarget === "account-balance") setAccountBalanceInput(value);
  };

  const handleSaveCategory = async (payload: CategoryEditorSubmitPayload) => {
    if (!guardSettingsWrite()) return;
    if (savingCategoryRef.current) return;

    const trimmed = payload.name.trim();
    if (!trimmed) {
      Alert.alert("エラー", "カテゴリ名を入力してください");
      return;
    }

    const trimmedBudget = payload.budget.trim();
    const shouldSaveBudget =
      activeType === "expense" && trimmedBudget.length > 0;
    const parsedBudgetAmount = shouldSaveBudget
      ? resolveBudgetInput(trimmedBudget)
      : null;
    if (shouldSaveBudget && parsedBudgetAmount === null) {
      Alert.alert("エラー", "予算額の入力内容を確認してください");
      return;
    }

    const plan = buildCategorySavePlan({
      editingId: payload.id,
      pendingCreateId: payload.pendingCreateId,
      activeType,
      trimmedBudget,
      initialBudget: payload.initialBudget,
      parsedBudgetAmount,
    });

    savingCategoryRef.current = true;
    setSavingCategory(true);
    try {
      const writeResult = await waitForPendingWrite(
        saveCategoryWithBudget({
          id: plan.mode === "update" ? plan.targetCategoryId : null,
          presetId: plan.mode === "create" ? plan.targetCategoryId : undefined,
          name: trimmed,
          type: activeType,
          color: payload.color,
          icon: payload.icon,
          budgetAction: plan.budgetAction,
        }),
        WRITE_ACK_TIMEOUT_MS,
      );
      const savedCategoryId =
        writeResult.status === "acknowledged"
          ? writeResult.value
          : plan.targetCategoryId;

      if (plan.mode === "update") {
        setCategories((prev) =>
          prev.map((cat) =>
            cat.id === savedCategoryId
              ? {
                  ...cat,
                  name: trimmed,
                  color: payload.color,
                  icon: payload.icon,
                }
              : cat,
          ),
        );
      } else {
        setCategories((prev) =>
          prev.some((cat) => cat.id === savedCategoryId)
            ? prev
            : [
                ...prev,
                {
                  id: savedCategoryId,
                  name: trimmed,
                  type: activeType,
                  color: payload.color,
                  icon: payload.icon,
                  displayOrder: prev.filter((c) => c.type === activeType)
                    .length,
                  isDefault: false,
                },
              ],
        );
      }

      if (plan.budgetAction.kind === "set") {
        const nextBudgetStr = String(plan.budgetAction.amount);
        setBudgetInputs((prev) => ({
          ...prev,
          [savedCategoryId]: nextBudgetStr,
        }));
      } else if (plan.budgetAction.kind === "delete") {
        setBudgetInputs((prev) => {
          const next = { ...prev };
          delete next[savedCategoryId];
          return next;
        });
      }

      resetCategoryForm();
      setShowEditorModal(false);
      if (plan.mode === "create") {
        void Promise.all([load(), loadBudgetEditor()]).catch(() => {});
      }
    } catch (error) {
      Alert.alert(
        "エラー",
        error instanceof Error ? error.message : "保存に失敗しました",
      );
      void Promise.all([load(), loadBudgetEditor()]).catch(() => {});
    } finally {
      savingCategoryRef.current = false;
      setSavingCategory(false);
    }
  };

  const handleEditCategory = (cat: Category) => {
    if (!guardSettingsWrite()) return;

    setCategoryEditingId(cat.id);
    const draft = buildCategoryEditorDraft(cat);
    const initialIcon =
      cat.icon === ""
        ? ""
        : (resolveCategoryIcon(draft.icon ?? cat.icon, cat.name) ?? "");
    setCategoryEditorDraft({
      id: cat.id,
      name: draft.name,
      color: draft.color,
      icon: initialIcon,
      budget: budgetInputs[cat.id] ?? "",
    });
    setCategoryEditorNonce((n) => n + 1);
    setManagerTab("category");
    setShowEditorModal(true);
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!guardSettingsWrite()) return;

    let impactText =
      "履歴一覧のカテゴリ名表示は残りますが、カテゴリ管理・予算管理の対象から外れます。";
    try {
      const impact = await getCategoryDeletionImpact(cat.id);
      const lines: string[] = [];
      lines.push(
        "履歴一覧のカテゴリ名表示は残ります（取引スナップショット）。",
      );
      lines.push("このカテゴリはカテゴリ管理・予算管理の対象から外れます。");
      lines.push(
        "既存取引のカテゴリ連携は解除されるため、編集時は再選択が必要になる場合があります。",
      );
      lines.push(
        `過去 ${impact.transactionCount} 件の取引でカテゴリ連携が解除されます。`,
      );
      if (impact.breakdownCount > 0) {
        lines.push(`内訳 ${impact.breakdownCount} 件が削除されます。`);
      }
      if (impact.hasBudget) {
        lines.push("このカテゴリの予算設定は削除されます。");
      }
      impactText = lines.join("\n");
    } catch {
      impactText =
        "履歴一覧のカテゴリ名表示は残りますが、カテゴリ管理・予算管理の対象から外れ、既存取引とのカテゴリ連携が解除されます。";
    }

    Alert.alert(
      "削除確認",
      `「${cat.name}」を削除しますか？\n\n${impactText}`,
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "削除",
          style: "destructive",
          onPress: async () => {
            setCategories((prev) => prev.filter((item) => item.id !== cat.id));
            setBreakdowns((prev) =>
              prev.filter((item) => item.categoryId !== cat.id),
            );
            setBudgetInputs((prev) => {
              const next = { ...prev };
              delete next[cat.id];
              return next;
            });
            if (selectedCategoryId === cat.id) {
              setSelectedCategoryId(null);
            }
            try {
              await waitForPendingWrite(
                deleteCategory(cat.id),
                WRITE_ACK_TIMEOUT_MS,
              );
              await load();
              await loadBudgetEditor();
            } catch (error) {
              Alert.alert(
                "エラー",
                error instanceof Error
                  ? error.message
                  : "カテゴリ削除に失敗しました",
              );
              await load();
              await loadBudgetEditor();
            }
          },
        },
      ],
    );
  };

  const handleSaveBreakdown = async () => {
    if (!guardSettingsWrite()) return;

    const trimmed = breakdownNameInput.trim();
    if (!trimmed) {
      Alert.alert("エラー", "内訳名を入力してください");
      return;
    }
    if (!selectedCategoryId) {
      Alert.alert("エラー", "カテゴリを選択してください");
      return;
    }

    try {
      if (breakdownEditingId) {
        await waitForPendingWrite(
          updateBreakdown(breakdownEditingId, trimmed),
          WRITE_ACK_TIMEOUT_MS,
        );
      } else {
        await waitForPendingWrite(
          addBreakdown(selectedCategoryId, trimmed),
          WRITE_ACK_TIMEOUT_MS,
        );
      }

      await reloadBreakdowns(selectedCategoryId);
      resetBreakdownForm();
      setShowEditorModal(false);
    } catch (error) {
      Alert.alert(
        "エラー",
        error instanceof Error ? error.message : "保存に失敗しました",
      );
    }
  };

  const handleEditBreakdown = (item: Breakdown) => {
    if (!guardSettingsWrite()) return;

    setBreakdownEditingId(item.id);
    const draft = buildBreakdownEditorDraft(item);
    setBreakdownNameInput(draft.name);
    setManagerTab("breakdown");
    setShowEditorModal(true);
  };

  const handleDeleteBreakdown = (item: Breakdown) => {
    if (!guardSettingsWrite()) return;

    Alert.alert("削除確認", `「${item.name}」を削除しますか？`, [
      { text: "キャンセル", style: "cancel" },
      {
        text: "削除",
        style: "destructive",
        onPress: async () => {
          setBreakdowns((prev) => prev.filter((row) => row.id !== item.id));
          try {
            await waitForPendingWrite(
              deleteBreakdown(item.id),
              WRITE_ACK_TIMEOUT_MS,
            );
            await reloadBreakdowns(selectedCategoryId);
          } catch (error) {
            Alert.alert(
              "エラー",
              error instanceof Error ? error.message : "内訳削除に失敗しました",
            );
            await reloadBreakdowns(selectedCategoryId);
          }
        },
      },
    ]);
  };

  const handleResetMasterToDefault = () => {
    if (!guardSettingsWrite()) return;

    Alert.alert(
      "カテゴリ/内訳をデフォルトに戻す",
      "カテゴリと内訳のマスタを初期状態に戻します。記録済みデータは削除されず、同名カテゴリの予算とお店候補は可能な範囲で引き継がれます。独自カテゴリや独自内訳は削除されます。実行しますか？",
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "実行",
          style: "destructive",
          onPress: async () => {
            try {
              await resetCategoryAndBreakdownsToDefault();
              await load();
              resetCategoryForm();
              resetBreakdownForm();
              await loadBudgetEditor();
              Alert.alert("完了", "カテゴリ/内訳をデフォルトに戻しました");
            } catch {
              Alert.alert("エラー", "初期化に失敗しました");
            }
          },
        },
      ],
    );
  };

  const handleOpenManager = () => {
    if (!guardSettingsWrite()) return;

    resetCategoryForm();
    resetBreakdownForm();
    resetAccountForm();
    closeTransientInputs();
    setShowEditorModal(false);
    setManagerMode("category");
    setManagerTab("category");
    setShowManagerModal(true);
  };

  const handleOpenAccountManager = async () => {
    if (!guardSettingsWrite()) return;

    await load();

    resetCategoryForm();
    resetBreakdownForm();
    resetAccountForm();
    closeTransientInputs();
    setShowEditorModal(false);
    setManagerMode("account");
    setManagerTab("account");
    setShowManagerModal(true);
  };

  const handleCloseManagerModal = () => {
    closeTransientInputs();
    setShowEditorModal(false);
    setShowManagerModal(false);
  };

  const handleOpenCategoryCreate = () => {
    if (!guardSettingsWrite()) return;

    resetCategoryForm();
    const draft = buildEmptyCategoryEditorDraft(
      activeType,
      activeType === "income" ? PRESET_COLORS[0] : PRESET_COLORS[5],
    );
    const defaultIcon =
      activeType === "income" ? "yensign.circle.fill" : "star.fill";
    setCategoryEditorDraft({
      id: null,
      pendingCreateId: generateClientCategoryId(),
      name: draft.name,
      color: draft.color,
      icon: defaultIcon,
      budget: "",
    });
    setCategoryEditorNonce((n) => n + 1);
    setManagerTab("category");
    setShowEditorModal(true);
  };

  const handleOpenBreakdownCreate = () => {
    if (!guardSettingsWrite()) return;

    if (!selectedCategoryId) {
      Alert.alert("エラー", "カテゴリを選択してください");
      return;
    }
    resetBreakdownForm();
    const draft = buildEmptyBreakdownEditorDraft();
    setBreakdownNameInput(draft.name);
    setManagerTab("breakdown");
    setShowEditorModal(true);
  };

  const handleOpenAccountCreate = () => {
    if (!guardSettingsWrite()) return;

    resetAccountForm();
    const draft = buildEmptyAccountEditorDraft();
    setAccountNameInput(draft.name);
    setAccountBalanceInput(draft.balance);
    setManagerTab("account");
    setShowEditorModal(true);
  };

  const handleCloseEditorModal = () => {
    closeTransientInputs();
    setShowEditorModal(false);
    if (managerTab === "category") {
      resetCategoryForm();
      return;
    }
    if (managerTab === "breakdown") {
      resetBreakdownForm();
      return;
    }
    resetAccountForm();
  };

  // 一覧での誤タップ防止のため、削除は編集画面内からのみ行う。
  // 既定口座は削除不可のため削除ボタン自体を出さない。
  const editingAccount = accounts.find((a) => a.id === accountEditingId);
  const editorDeleteVisible =
    managerTab === "category"
      ? categoryEditingId !== null
      : managerTab === "breakdown"
        ? breakdownEditingId !== null
        : editingAccount !== undefined &&
          !editingAccount.isDefault &&
          editingAccount.id !== DEFAULT_ACCOUNT_ID;

  const handleDeleteFromEditor = () => {
    if (managerTab === "category") {
      const target = categories.find((c) => c.id === categoryEditingId);
      if (!target) return;
      handleCloseEditorModal();
      void handleDeleteCategory(target);
      return;
    }
    if (managerTab === "breakdown") {
      const target = breakdowns.find((b) => b.id === breakdownEditingId);
      if (!target) return;
      handleCloseEditorModal();
      handleDeleteBreakdown(target);
      return;
    }
    if (!editingAccount) return;
    handleCloseEditorModal();
    handleDeleteAccount(editingAccount);
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const transactions = await getAllTransactions();
      if (transactions.length === 0) {
        Alert.alert("CSV出力", "出力対象のデータがありません");
        return;
      }

      const format = await new Promise<CsvFormat | null>((resolve) => {
        Alert.alert(
          "CSVの形式",
          "旧版用では使用ポイントをCSVのメモ末尾に記載します。再取り込み時にポイントとして集計できるのは9列形式です。",
          [
            { text: "ポイント列あり（9列）", onPress: () => resolve("points") },
            { text: "旧版用（8列）", onPress: () => resolve("legacy") },
            {
              text: "キャンセル",
              style: "cancel",
              onPress: () => resolve(null),
            },
          ],
          { cancelable: false },
        );
      });
      if (format) await exportCSV(transactions, format);
    } catch (error) {
      if (error instanceof Error) {
        const message = error.message || "CSV出力に失敗しました";
        const normalized = message.toLowerCase();
        if (
          normalized.includes("cancel") ||
          normalized.includes("canceled") ||
          normalized.includes("cancelled") ||
          message.includes("キャンセル")
        ) {
          Alert.alert("CSV出力", "CSV共有をキャンセルしました");
        } else {
          Alert.alert("エラー", `CSV出力に失敗しました\n${message}`);
        }
      } else {
        Alert.alert("エラー", "CSV出力に失敗しました");
      }
    } finally {
      setExporting(false);
    }
  };

  const handlePurchaseCsvImport = async () => {
    const result = await purchaseCsvImport();
    if (result.outcome === "purchased") {
      Alert.alert(
        "CSV取り込み",
        "購入が完了しました。CSV取り込みが利用できます。",
      );
    } else if (result.outcome === "failed") {
      Alert.alert("エラー", `購入を完了できませんでした\n${result.message}`);
    }
    // cancelled はユーザー操作のため何も表示しない
  };

  const handleRestoreCsvImport = async () => {
    const result = await restoreCsvImport();
    if (result.outcome === "restored") {
      Alert.alert(
        "CSV取り込み",
        "購入を復元しました。CSV取り込みが利用できます。",
      );
    } else if (result.outcome === "not-found") {
      Alert.alert(
        "CSV取り込み",
        "このApple IDで復元できる購入が見つかりませんでした",
      );
    } else {
      Alert.alert("エラー", `購入の復元に失敗しました\n${result.message}`);
    }
  };

  const handleImportCSV = async () => {
    if (!csvImportAccess.allowed) {
      if (csvImportPurchasing) return;
      Alert.alert("CSV取り込み", csvImportAccess.message, [
        { text: "キャンセル", style: "cancel" },
        {
          text: "購入を復元",
          onPress: () => {
            void handleRestoreCsvImport();
          },
        },
        {
          text: `${csvImportAccess.priceLabel}で購入`,
          onPress: () => {
            void handlePurchaseCsvImport();
          },
        },
      ]);
      return;
    }

    setImporting(true);
    try {
      const prepared = await prepareCsvImport();
      if (prepared.status === "cancelled") {
        return;
      }
      if (prepared.status === "encoding-error") {
        Alert.alert("CSV取り込み", "UTF-8のCSVのみ対応しています");
        return;
      }
      if (prepared.status === "format-error") {
        Alert.alert(
          "CSV取り込み",
          `フォーマットエラーがあるため取り込みを中止しました\n\n${formatImportErrors(prepared.errors)}`,
        );
        return;
      }

      Alert.alert(
        "CSV取り込み",
        `${prepared.rowCount}件を取り込みますか？\n（口座残高は調整されません）`,
        [
          { text: "キャンセル", style: "cancel" },
          {
            text: "取り込む",
            onPress: async () => {
              setImporting(true);
              setImportProgress({ done: 0, total: prepared.rowCount });
              try {
                const count = await prepared.execute((done, total) =>
                  setImportProgress({ done, total }),
                );
                Alert.alert("CSV取り込み", `${count}件を取り込みました`);
              } catch (error) {
                const message =
                  error instanceof Error ? `\n${error.message}` : "";
                Alert.alert("エラー", `CSV取り込みに失敗しました${message}`);
              } finally {
                setImportProgress(null);
                setImporting(false);
              }
            },
          },
        ],
      );
    } catch (error) {
      const message = error instanceof Error ? `\n${error.message}` : "";
      Alert.alert("エラー", `CSV取り込みに失敗しました${message}`);
    } finally {
      setImporting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch {
      Alert.alert("エラー", "ログアウトに失敗しました");
    }
  };

  const executeAccountDeletion = async (confirmationInput?: string) => {
    if (!guardSettingsWrite()) return;

    if (!isAccountDeletionConfirmationValid(confirmationInput ?? "")) {
      Alert.alert(
        "確認できません",
        `「${ACCOUNT_DELETION_CONFIRMATION_TEXT}」と入力してください`,
      );
      return;
    }

    setDeletingAccount(true);
    try {
      await reauthenticateAndRevokeAppleToken();
      // 削除は完全性が必須のため、900ms打ち切りの waitForPendingWrite は使わず
      // サーバー反映まで待つ（build 26 で Auth 先行削除により Firestore 側の
      // 削除が認証失効で失われる競合が発生した）。オフライン時は
      // guardSettingsWrite が先にブロックする。
      await deleteHouseholdDataAndCurrentUserProfile((done, total) =>
        setAccountDeletionProgress({ done, total }),
      );
      await deleteCurrentUserAccountWithReauthRetry();
      router.replace("/auth" as Href);
    } catch (error) {
      Alert.alert(
        "エラー",
        error instanceof Error
          ? error.message
          : "アカウント削除に失敗しました",
      );
    } finally {
      setAccountDeletionProgress(null);
      setDeletingAccount(false);
    }
  };

  const handleDeleteAccountAndAllData = () => {
    if (!guardSettingsWrite()) return;

    if (!currentUser || !householdId) {
      Alert.alert("エラー", "ログインまたは世帯情報を確認できません");
      return;
    }

    const otherMemberCount = householdMembers.filter(
      (member) => member.uid !== currentUser.uid,
    ).length;
    const memberWarning =
      otherMemberCount > 0
        ? `この世帯には他のメンバーが ${otherMemberCount} 名います。実行すると他メンバーの家計データも消えます。`
        : "この操作は世帯データを完全に削除します。";

    Alert.alert(
      "アカウントを削除",
      `${memberWarning}\n\n世帯の共有データをすべて削除し、現在のアカウント（Apple IDとの連携を含む）を削除します。削除前に必要なデータはCSVで書き出してください。`,
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "続ける",
          style: "destructive",
          onPress: () => {
            Alert.prompt(
              "確認入力",
              `実行するには「${ACCOUNT_DELETION_CONFIRMATION_TEXT}」と入力してください`,
              [
                { text: "キャンセル", style: "cancel" },
                {
                  text: "削除する",
                  style: "destructive",
                  onPress: (text?: string) => void executeAccountDeletion(text),
                },
              ],
              "plain-text",
            );
          },
        },
      ],
    );
  };

  const handleRemoveMember = (member: HouseholdMember) => {
    if (!guardSettingsWrite()) return;

    if (!householdId) return;

    const isSelf = currentUser?.uid === member.uid;
    const otherActiveMembers = householdMembers.filter(
      (row) => row.uid !== currentUser?.uid,
    ).length;
    Alert.alert(
      isSelf ? "世帯から退出" : "メンバーを解除",
      isSelf
        ? otherActiveMembers === 0
          ? "最後のメンバーとして退出すると、世帯データは全削除されます。実行しますか？"
          : "世帯から退出します。世帯データは削除されません。実行しますか？"
        : `「${member.displayName}」を世帯から解除します。解除されたメンバーは次回アクセス時に世帯データへアクセスできなくなります。`,
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: isSelf ? "退出" : "解除",
          style: "destructive",
          onPress: async () => {
            // 最後の1人の退出は世帯データの全削除を伴うため、900ms打ち切りの
            // waitForPendingWrite は使わずサーバー反映まで待つ。
            setMemberRemovalMessage(
              isSelf ? "世帯から退出しています…" : "メンバーを解除しています…",
            );
            try {
              await removeHouseholdMember(
                householdId,
                member.uid,
                // 最後の1人の退出（世帯全削除）時のみ呼ばれ、進捗バーを出す。
                (done, total) => setMemberRemovalProgress({ done, total }),
              );
              if (isSelf) {
                router.replace("/household" as Href);
                return;
              }
              await loadHouseholdInfo();
              Alert.alert(
                "メンバーを解除しました",
                "再参加を防ぐため、必要に応じて招待コードを再発行してください。",
              );
            } catch (error) {
              Alert.alert(
                "エラー",
                error instanceof Error
                  ? error.message
                  : isSelf
                    ? "退出に失敗しました"
                    : "解除に失敗しました",
              );
            } finally {
              setMemberRemovalMessage(null);
              setMemberRemovalProgress(null);
            }
          },
        },
      ],
    );
  };

  const handleRegenerateInviteCode = () => {
    if (!guardSettingsWrite()) return;

    if (!householdId) {
      Alert.alert("エラー", "世帯情報を確認できません");
      return;
    }

    Alert.alert(
      "招待コードを再発行",
      "現在の招待コードを無効にし、新しいコードを発行します。すでに共有済みの古いコードでは参加できなくなります。現在のメンバーには影響しません。",
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "再発行",
          style: "destructive",
          onPress: async () => {
            setRegeneratingInviteCode(true);
            try {
              const result = await waitForPendingWrite(
                regenerateInviteCode(householdId),
                WRITE_ACK_TIMEOUT_MS,
              );
              const nextInviteCode =
                result.status === "acknowledged" ? result.value : null;
              if (nextInviteCode) {
                setInviteCode(nextInviteCode);
                Alert.alert("完了", "招待コードを再発行しました");
              } else {
                Alert.alert(
                  "エラー",
                  "招待コードの再発行に失敗しました（同期待ち）",
                );
              }
            } catch (error) {
              try {
                const currentCode = await getInviteCode(householdId);
                if (currentCode) {
                  setInviteCode(currentCode);
                }
              } catch {}
              Alert.alert(
                "エラー",
                error instanceof Error
                  ? error.message
                  : "招待コードの再発行に失敗しました",
              );
            } finally {
              setRegeneratingInviteCode(false);
            }
          },
        },
      ],
    );
  };

  const handleApproveJoinRequest = async (request: HouseholdJoinRequest) => {
    if (!guardSettingsWrite()) return;
    if (!householdId) {
      Alert.alert("エラー", "世帯情報を確認できません");
      return;
    }

    Alert.alert(
      "参加リクエスト承認",
      `「${request.displayName}」を世帯へ参加させますか？`,
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "承認",
          onPress: async () => {
            try {
              await waitForPendingWrite(
                approveJoinRequest(householdId, request.uid),
                WRITE_ACK_TIMEOUT_MS,
              );
              await loadHouseholdInfo();
              Alert.alert("完了", "参加リクエストを承認しました");
            } catch (error) {
              Alert.alert(
                "エラー",
                error instanceof Error ? error.message : "承認に失敗しました",
              );
            }
          },
        },
      ],
    );
  };

  const handleRejectJoinRequest = async (request: HouseholdJoinRequest) => {
    if (!guardSettingsWrite()) return;
    if (!householdId) {
      Alert.alert("エラー", "世帯情報を確認できません");
      return;
    }

    Alert.alert(
      "参加リクエスト却下",
      `「${request.displayName}」の参加リクエストを却下しますか？`,
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "却下",
          style: "destructive",
          onPress: async () => {
            try {
              await waitForPendingWrite(
                rejectJoinRequest(householdId, request.uid),
                WRITE_ACK_TIMEOUT_MS,
              );
              await loadHouseholdInfo();
              Alert.alert("完了", "参加リクエストを却下しました");
            } catch (error) {
              Alert.alert(
                "エラー",
                error instanceof Error ? error.message : "却下に失敗しました",
              );
            }
          },
        },
      ],
    );
  };

  const handleResetDatabase = () => {
    if (!guardSettingsWrite()) return;

    Alert.alert(
      "開発用DBリセット",
      "カテゴリ・内訳・記録データをすべて初期化します。実行しますか？",
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "リセット",
          style: "destructive",
          onPress: async () => {
            try {
              await resetFirestoreForDevelopment();
              await load();
              setSelectedCategoryId(null);
              setCategoryEditingId(null);
              setCategoryEditorDraft(null);
              setBreakdownEditingId(null);
              setBreakdownNameInput("");
              Alert.alert("完了", "DBを初期化しました（開発用）");
            } catch {
              Alert.alert("エラー", "DB初期化に失敗しました");
            }
          },
        },
      ],
    );
  };

  const incomeColor = colors.income;
  const expenseColor = colors.expense;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottomTabOverflow + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {isSettingsWriteDisabled ? (
          <View
            style={[
              styles.offlineBanner,
              {
                backgroundColor: colors.warningSoft,
                borderColor: colors.warning,
              },
            ]}
          >
            <IconSymbol
              name="wifi.slash"
              size={16}
              color={colors.warning}
            />
            <Text style={[styles.offlineBannerText, { color: colors.warning }]}>
              オフライン中は設定の変更ができません
            </Text>
          </View>
        ) : null}

        <IosGroupedSection colors={colors} title="マスタ管理">
          <IosListRow
            colors={colors}
            icon="tag.fill"
            iconColor={colors.expense}
            iconBg={colors.expenseSoft}
            label="カテゴリ・内訳"
            subtitle="追加・編集・並び替え・月次予算"
            showChevron
            disabled={isSettingsWriteDisabled}
            onPress={handleOpenManager}
          />
          <IosListRow
            colors={colors}
            icon="building.columns.fill"
            iconColor={colors.income}
            iconBg={colors.incomeSoft}
            label="口座管理"
            subtitle="口座の追加・名称・残高設定"
            showChevron
            showDivider
            disabled={isSettingsWriteDisabled}
            onPress={handleOpenAccountManager}
          />
          <IosListRow
            colors={colors}
            icon="arrow.counterclockwise"
            iconColor={colors.warning}
            iconBg={colors.warningSoft}
            label="カテゴリ・内訳を初期状態に戻す"
            showDivider
            disabled={isSettingsWriteDisabled}
            onPress={handleResetMasterToDefault}
          />
        </IosGroupedSection>

        <IosGroupedSection colors={colors} title="データ（CSV）">
          <IosListRow
            colors={colors}
            icon="square.and.arrow.up"
            iconColor={colors.tint}
            iconBg={colors.tintSoft}
            label={exporting ? "出力中..." : "CSVで書き出す"}
            subtitle="Excel対応 UTF-8（BOM付き）"
            showChevron={!exporting}
            disabled={exporting}
            onPress={handleExportCSV}
          />
          <IosListRow
            colors={colors}
            icon="square.and.arrow.down"
            iconColor={colors.tint}
            iconBg={colors.tintSoft}
            label={importing ? "取り込み中..." : "CSVを取り込む"}
            showChevron={!importing}
            showDivider
            disabled={importing || isSettingsWriteDisabled}
            onPress={handleImportCSV}
          />
        </IosGroupedSection>

        <IosGroupedSection
          colors={colors}
          title="表示"
          footer="この端末にのみ保存されます。オフのときは履歴一覧に今日までの記録だけを表示します（検索で終了日を指定した場合を除く）。"
        >
          <IosListRow
            colors={colors}
            icon="clock.fill"
            iconColor={colors.tint}
            iconBg={colors.tintSoft}
            label="未来の記録を表示"
            trailing={
              <Switch
                value={showFutureTransactions}
                onValueChange={setShowFutureTransactions}
                trackColor={{ true: colors.tint, false: colors.border }}
                accessibilityLabel="未来の記録を表示"
              />
            }
          />
        </IosGroupedSection>

        <IosGroupedSection
          colors={colors}
          title="履歴の口座表示"
          footer="この端末にのみ保存されます。"
        >
          <View style={{ padding: 12, gap: 12 }}>
            <IosSegmentedControl
              colors={colors}
              value={accountDisplay}
              onChange={setAccountDisplay}
              options={[
                { value: "dot", label: "色ドット" },
                { value: "name", label: "口座名" },
                { value: "hidden", label: "非表示" },
              ]}
            />
            {accountDisplay === "dot" && (
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "center",
                  gap: 14,
                  flexWrap: "wrap",
                }}
              >
                {[...accounts]
                  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
                  .map((a, i) => (
                    <Text
                      key={a.id}
                      style={{ color: colors.text, fontSize: 14 }}
                    >
                      <Text style={{ color: accountDotColor(i) }}>● </Text>
                      {a.name}
                    </Text>
                  ))}
              </View>
            )}
          </View>
        </IosGroupedSection>

        <IosGroupedSection
          colors={colors}
          title="配色テーマ"
          footer="アプリ全体の配色を選べます。この端末にのみ保存されます。"
          cardStyle={styles.themeCardPadding}
        >
          <View style={styles.themeGrid}>
            {THEME_IDS.map((id) => {
              const theme = THEMES[id];
              const selected = id === themeId;
              return (
                <TouchableOpacity
                  key={id}
                  activeOpacity={0.8}
                  style={[
                    styles.themeOption,
                    {
                      backgroundColor: theme.background,
                      borderColor: selected ? colors.tint : theme.border,
                      borderWidth: selected ? 2 : 1,
                    },
                  ]}
                  onPress={() => setThemeId(id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <View style={styles.themeTopRow}>
                    <View style={styles.themeSwatchRow}>
                      <View
                        style={[
                          styles.themeSwatch,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.border,
                          },
                        ]}
                      />
                      <View
                        style={[
                          styles.themeSwatch,
                          { backgroundColor: theme.tint },
                        ]}
                      />
                      <View
                        style={[
                          styles.themeSwatch,
                          { backgroundColor: theme.income },
                        ]}
                      />
                      <View
                        style={[
                          styles.themeSwatch,
                          { backgroundColor: theme.expense },
                        ]}
                      />
                    </View>
                    {selected ? (
                      <IconSymbol
                        name="checkmark.circle.fill"
                        size={18}
                        color={theme.tint}
                      />
                    ) : null}
                  </View>
                  <Text style={[styles.themeLabel, { color: theme.text }]}>
                    {theme.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </IosGroupedSection>

        <IosGroupedSection colors={colors} title="家族・世帯">
          <TouchableOpacity
            style={styles.collapsibleHeader}
            onPress={() => setHouseholdSectionExpanded((value) => !value)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityState={{ expanded: householdSectionExpanded }}
          >
            <View style={styles.collapsibleLeading}>
              <IosIconBadge
                icon="person.2.fill"
                color={colors.income}
                backgroundColor={colors.incomeSoft}
              />
              <View style={styles.collapsibleTextCol}>
                <Text style={[styles.collapsibleTitle, { color: colors.text }]}>
                  世帯とメンバー管理
                </Text>
                <Text
                  style={[styles.collapsibleSubtitle, { color: colors.subText }]}
                >
                  招待コード・QR・承認リクエスト
                </Text>
              </View>
            </View>
            <IconSymbol
              name={householdSectionExpanded ? "chevron.up" : "chevron.down"}
              size={18}
              color={colors.subText}
            />
          </TouchableOpacity>

          {householdSectionExpanded ? (
            <View
              style={[
                styles.collapsibleBody,
                { borderTopColor: colors.separator },
              ]}
            >
              <View
                style={[
                  styles.inviteCodeBox,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.infoLabel, { color: colors.subText }]}>
                  招待コード
                </Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>
                  {householdLoading ? "読み込み中..." : (inviteCode ?? "未設定")}
                </Text>
              </View>

              <IosListRow
                colors={colors}
                icon="qrcode"
                iconColor={colors.tint}
                iconBg={colors.tintSoft}
                label="招待コードをQRで表示"
                showChevron
                disabled={!inviteCode || householdLoading}
                onPress={() => setShowInviteQr(true)}
              />
              <IosListRow
                colors={colors}
                icon="arrow.counterclockwise"
                iconColor={colors.tint}
                iconBg={colors.tintSoft}
                label={
                  regeneratingInviteCode
                    ? "再発行中..."
                    : "招待コードを再発行"
                }
                showDivider
                disabled={
                  isSettingsWriteDisabled ||
                  householdLoading ||
                  regeneratingInviteCode ||
                  !householdId
                }
                onPress={handleRegenerateInviteCode}
              />

              <View
                style={[
                  styles.subBlock,
                  { borderTopColor: colors.separator },
                ]}
              >
                <Text style={[styles.groupLabel, { color: colors.subText }]}>
                  メンバー
                </Text>
                {householdMembers.length === 0 ? (
                  <Text style={[styles.emptyText, { color: colors.subText }]}>
                    メンバー情報がありません
                  </Text>
                ) : (
                  householdMembers.map((member) => {
                    const isSelf = member.uid === currentUser?.uid;
                    return (
                      <View
                        key={member.uid}
                        style={[
                          styles.memberRow,
                          {
                            borderColor: isSelf ? colors.tint : colors.border,
                            backgroundColor: isSelf
                              ? colors.tintSoft
                              : colors.surfaceSecondary,
                          },
                        ]}
                      >
                        <View style={styles.memberInfoWrap}>
                          <View style={styles.memberNameRow}>
                            <Text
                              style={[styles.itemName, { color: colors.text }]}
                            >
                              {member.displayName}
                            </Text>
                            {isSelf ? (
                              <View
                                style={[
                                  styles.selfBadgeWrap,
                                  { backgroundColor: colors.tint },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.selfBadge,
                                    { color: colors.onTint },
                                  ]}
                                >
                                  自分
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text
                            style={[
                              styles.memberUidText,
                              { color: colors.subText },
                            ]}
                            numberOfLines={1}
                          >
                            {member.uid}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={[
                            styles.memberActionButton,
                            {
                              borderColor: isSelf
                                ? colors.warning
                                : colors.danger,
                              backgroundColor: isSelf
                                ? colors.warningSoft
                                : colors.dangerSoft,
                            },
                            isSettingsWriteDisabled && styles.disabledControl,
                          ]}
                          onPress={() => handleRemoveMember(member)}
                          disabled={isSettingsWriteDisabled}
                        >
                          <Text
                            style={[
                              styles.memberActionText,
                              {
                                color: isSelf ? colors.warning : colors.danger,
                              },
                              isSettingsWriteDisabled && {
                                color: colors.subText,
                              },
                            ]}
                          >
                            {getMemberRemovalActionLabel(
                              currentUser?.uid,
                              member.uid,
                            )}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })
                )}

                <Text style={[styles.groupLabel, { color: colors.subText }]}>
                  参加リクエスト
                </Text>
                {pendingJoinRequests.length === 0 ? (
                  <Text style={[styles.emptyText, { color: colors.subText }]}>
                    承認待ちの参加リクエストはありません
                  </Text>
                ) : (
                  pendingJoinRequests.map((request) => (
                    <View
                      key={request.uid}
                      style={[
                        styles.requestRow,
                        {
                          borderColor: colors.border,
                          backgroundColor: colors.surfaceSecondary,
                        },
                      ]}
                    >
                      <View style={styles.memberInfoWrap}>
                        <Text
                          style={[styles.itemName, { color: colors.text }]}
                        >
                          {request.displayName}
                        </Text>
                        <Text
                          style={[
                            styles.memberUidText,
                            { color: colors.subText },
                          ]}
                          numberOfLines={1}
                        >
                          {request.uid}
                        </Text>
                      </View>
                      <View style={styles.requestActions}>
                        <TouchableOpacity
                          style={[
                            styles.requestButton,
                            {
                              borderColor: colors.safe,
                              backgroundColor: colors.safeSoft,
                            },
                            isSettingsWriteDisabled && styles.disabledControl,
                          ]}
                          onPress={() => handleApproveJoinRequest(request)}
                          disabled={isSettingsWriteDisabled}
                        >
                          <Text
                            style={[
                              styles.requestButtonText,
                              { color: colors.safe },
                            ]}
                          >
                            承認
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.requestButton,
                            {
                              borderColor: colors.danger,
                              backgroundColor: colors.dangerSoft,
                            },
                            isSettingsWriteDisabled && styles.disabledControl,
                          ]}
                          onPress={() => handleRejectJoinRequest(request)}
                          disabled={isSettingsWriteDisabled}
                        >
                          <Text
                            style={[
                              styles.requestButtonText,
                              { color: colors.danger },
                            ]}
                          >
                            却下
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>
          ) : null}
        </IosGroupedSection>

        <IosGroupedSection colors={colors} title="アカウント">
          <TouchableOpacity
            style={styles.collapsibleHeader}
            onPress={() => setAccountSectionExpanded((value) => !value)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityState={{ expanded: accountSectionExpanded }}
          >
            <View style={styles.collapsibleLeading}>
              <IosIconBadge
                icon="person.crop.circle.fill"
                color={colors.subText}
                backgroundColor={colors.surfaceSecondary}
              />
              <View style={styles.collapsibleTextCol}>
                <Text style={[styles.collapsibleTitle, { color: colors.text }]}>
                  ログアウト・アカウント削除
                </Text>
              </View>
            </View>
            <IconSymbol
              name={accountSectionExpanded ? "chevron.up" : "chevron.down"}
              size={18}
              color={colors.subText}
            />
          </TouchableOpacity>
          {accountSectionExpanded ? (
            <View
              style={[
                styles.collapsibleBody,
                { borderTopColor: colors.separator },
              ]}
            >
              <IosListRow
                colors={colors}
                icon="rectangle.portrait.and.arrow.right"
                iconColor={colors.subText}
                iconBg={colors.surfaceSecondary}
                label="ログアウト"
                onPress={handleSignOut}
              />
              <IosListRow
                colors={colors}
                icon="trash.fill"
                label={
                  deletingAccount
                    ? "削除中..."
                    : "アカウントを削除（全データ削除）"
                }
                destructive
                showDivider
                disabled={isSettingsWriteDisabled || deletingAccount}
                onPress={handleDeleteAccountAndAllData}
              />
            </View>
          ) : null}
        </IosGroupedSection>

        {__DEV__ ? (
          <IosGroupedSection colors={colors} title="開発用">
            <IosListRow
              colors={colors}
              icon="wrench.and.screwdriver"
              iconColor={colors.subText}
              iconBg={colors.surfaceSecondary}
              label="開発用: UIプレビュー"
              showChevron
              onPress={() => router.push("/dev-ui-preview" as Href)}
            />
            <IosListRow
              colors={colors}
              icon="trash.fill"
              label="開発用: DBをリセット"
              destructive
              showDivider
              disabled={isSettingsWriteDisabled}
              onPress={handleResetDatabase}
            />
          </IosGroupedSection>
        ) : null}
      </ScrollView>

      <Modal visible={showInviteQr} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.inviteQrCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.inviteQrTitle, { color: colors.text }]}>
              招待コード
            </Text>
            {inviteCode ? (
              <View style={styles.inviteQrCodeWrap}>
                <InviteQrCode value={inviteCode} size={220} />
              </View>
            ) : null}
            <Text style={[styles.inviteQrCodeText, { color: colors.tint }]}>
              {inviteCode ?? ""}
            </Text>
            <Text style={[styles.inviteQrNote, { color: colors.subText }]}>
              参加する家族の端末で、世帯参加画面の「QRコードを読み取る」から読み取れます
            </Text>
            <TouchableOpacity
              style={[
                styles.actionButton,
                styles.inviteQrCloseButton,
                { backgroundColor: colors.tint },
              ]}
              onPress={() => setShowInviteQr(false)}
            >
              <Text
                style={[styles.actionButtonText, { color: colors.onTint }]}
              >
                閉じる
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showManagerModal || showEditorModal}
        transparent
        animationType="fade"
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.popupWindow,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View
              style={[styles.popupHeader, { borderBottomColor: colors.border }]}
            >
              <Text style={[styles.popupTitle, { color: colors.text }]}>
                {managerMode === "account" ? "口座管理" : "カテゴリ/内訳管理"}
              </Text>
              <TouchableOpacity onPress={handleCloseManagerModal}>
                <Text style={[styles.popupClose, { color: colors.tint }]}>
                  閉じる
                </Text>
              </TouchableOpacity>
            </View>

            {managerMode === "category" ? (
              <IosSegmentedControl
                colors={colors}
                value={managerTab === "breakdown" ? "breakdown" : "category"}
                onChange={(next) => setManagerTab(next)}
                options={[
                  { value: "category", label: "カテゴリ" },
                  { value: "breakdown", label: "内訳" },
                ]}
                style={styles.managerSegmentWrap}
              />
            ) : null}

            {managerTab !== "account" ? (
              <IosSegmentedControl
                colors={colors}
                value={activeType}
                onChange={handleTypeChange}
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
                style={styles.managerTypeWrap}
              />
            ) : null}

            <View style={styles.managerBody}>
              {managerTab === "category" ? (
                <ScrollView
                  style={styles.managerListScroll}
                  contentContainerStyle={styles.managerListContent}
                >
                  <TouchableOpacity
                    style={[
                      styles.secondaryActionButton,
                      { borderColor: colors.tint },
                      isSettingsWriteDisabled && styles.disabledControl,
                    ]}
                    onPress={handleOpenCategoryCreate}
                    disabled={isSettingsWriteDisabled}
                  >
                    <Text
                      style={[
                        styles.secondaryActionButtonText,
                        { color: colors.tint },
                      ]}
                    >
                      カテゴリを追加
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.groupLabel, { color: colors.subText }]}>
                    カテゴリ一覧
                  </Text>
                  {visibleCategories.map((cat, categoryIndex) => (
                    <View
                      key={cat.id}
                      style={[styles.itemRow, { borderColor: colors.border }]}
                    >
                      <TouchableOpacity
                        style={[
                          styles.orderBadge,
                          { borderColor: colors.border },
                          isSettingsWriteDisabled && { opacity: 0.35 },
                        ]}
                        disabled={isSettingsWriteDisabled}
                        onPress={() =>
                          handleOpenCategoryOrderPicker(cat.id, categoryIndex)
                        }
                      >
                        <Text
                          style={[
                            styles.orderBadgeText,
                            { color: colors.tint },
                          ]}
                        >
                          {categoryIndex + 1}
                        </Text>
                      </TouchableOpacity>
                      <View style={styles.categoryBadgeCell}>
                        <CategoryBadge
                          color={cat.color}
                          icon={cat.icon}
                          categoryName={cat.name}
                          size={30}
                        />
                      </View>
                      <Text style={[styles.itemName, { color: colors.text }]}>
                        {cat.name}
                      </Text>
                      {activeType === "expense" ? (
                        <Text
                          style={[
                            styles.budgetDisplayText,
                            { color: colors.subText },
                          ]}
                        >
                          {budgetInputs[cat.id]
                            ? `予算 ¥${parseInt(budgetInputs[cat.id], 10).toLocaleString("ja-JP")}`
                            : "予算なし"}
                        </Text>
                      ) : null}
                      <TouchableOpacity
                        onPress={() => handleEditCategory(cat)}
                        disabled={isSettingsWriteDisabled}
                      >
                        <Text
                          style={[
                            styles.itemAction,
                            {
                              color: isSettingsWriteDisabled
                                ? colors.subText
                                : colors.tint,
                            },
                          ]}
                        >
                          編集
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              ) : managerTab === "breakdown" ? (
                <ScrollView
                  style={styles.managerListScroll}
                  contentContainerStyle={styles.managerListContent}
                >
                  <TouchableOpacity
                    style={[
                      styles.secondaryActionButton,
                      { borderColor: colors.tint },
                      isSettingsWriteDisabled && styles.disabledControl,
                    ]}
                    onPress={handleOpenBreakdownCreate}
                    disabled={isSettingsWriteDisabled}
                  >
                    <Text
                      style={[
                        styles.secondaryActionButtonText,
                        { color: colors.tint },
                      ]}
                    >
                      内訳を追加
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.groupLabel, { color: colors.subText }]}>
                    対象カテゴリ
                  </Text>
                  <View style={styles.chipWrap}>
                    {visibleCategories.map((cat) => (
                      <TouchableOpacity
                        key={cat.id}
                        style={[
                          styles.chip,
                          { borderColor: cat.color },
                          selectedCategoryId === cat.id && {
                            backgroundColor: cat.color,
                          },
                        ]}
                        onPress={() => {
                          setSelectedCategoryId(cat.id);
                          void reloadBreakdowns(cat.id);
                          resetBreakdownForm();
                        }}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: cat.color },
                            selectedCategoryId === cat.id && { color: "#fff" },
                          ]}
                        >
                          {cat.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={[styles.groupLabel, { color: colors.subText }]}>
                    内訳一覧
                  </Text>
                  {selectedCategory ? (
                    breakdowns.length > 0 ? (
                      breakdowns.map((item, breakdownIndex) => (
                        <View
                          key={item.id}
                          style={[
                            styles.itemRow,
                            { borderColor: colors.border },
                          ]}
                        >
                          <TouchableOpacity
                            style={[
                              styles.orderBadge,
                              { borderColor: colors.border },
                              isSettingsWriteDisabled && { opacity: 0.35 },
                            ]}
                            disabled={isSettingsWriteDisabled}
                            onPress={() =>
                              handleOpenBreakdownOrderPicker(
                                item.id,
                                breakdownIndex,
                              )
                            }
                          >
                            <Text
                              style={[
                                styles.orderBadgeText,
                                { color: colors.tint },
                              ]}
                            >
                              {breakdownIndex + 1}
                            </Text>
                          </TouchableOpacity>
                          <Text
                            style={[styles.itemName, { color: colors.text }]}
                          >
                            {item.name}
                          </Text>
                          <TouchableOpacity
                            onPress={() => handleEditBreakdown(item)}
                            disabled={isSettingsWriteDisabled}
                          >
                            <Text
                              style={[
                                styles.itemAction,
                                {
                                  color: isSettingsWriteDisabled
                                    ? colors.subText
                                    : colors.tint,
                                },
                              ]}
                            >
                              編集
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ))
                    ) : (
                      <Text
                        style={[styles.emptyText, { color: colors.subText }]}
                      >
                        内訳がありません
                      </Text>
                    )
                  ) : (
                    <Text style={[styles.emptyText, { color: colors.subText }]}>
                      カテゴリを選択してください
                    </Text>
                  )}
                </ScrollView>
              ) : (
                <ScrollView
                  style={styles.managerListScroll}
                  contentContainerStyle={styles.managerListContent}
                >
                  <TouchableOpacity
                    style={[
                      styles.secondaryActionButton,
                      { borderColor: colors.tint },
                      isSettingsWriteDisabled && styles.disabledControl,
                    ]}
                    onPress={handleOpenAccountCreate}
                    disabled={isSettingsWriteDisabled}
                  >
                    <Text
                      style={[
                        styles.secondaryActionButtonText,
                        { color: colors.tint },
                      ]}
                    >
                      口座を追加
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.groupLabel, { color: colors.subText }]}>
                    口座一覧
                  </Text>
                  {accounts.map((account) => (
                    <View
                      key={account.id}
                      style={[styles.itemRow, { borderColor: colors.border }]}
                    >
                      <View style={styles.accountInfoWrap}>
                        <Text style={[styles.itemName, { color: colors.text }]}>
                          {account.name}
                          {account.isDefault ? "（既定）" : ""}
                        </Text>
                        <Text
                          style={[
                            styles.accountBalanceText,
                            { color: colors.subText },
                          ]}
                        >
                          ¥{account.balance.toLocaleString("ja-JP")}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => handleEditAccount(account)}
                        disabled={isSettingsWriteDisabled}
                      >
                        <Text
                          style={[
                            styles.itemAction,
                            {
                              color: isSettingsWriteDisabled
                                ? colors.subText
                                : colors.tint,
                            },
                          ]}
                        >
                          編集
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              )}
            </View>
          </View>
        </View>
        {showEditorModal && (
          <View style={styles.editorOverlay}>
            <Animated.View
              style={[
                styles.editorWindow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  paddingTop: insets.top,
                  paddingBottom: insets.bottom,
                },
                { transform: [{ translateY: sheetAnim }] },
              ]}
            >
              <View
                style={[
                  styles.popupHeader,
                  { borderBottomColor: colors.border },
                ]}
              >
                <Text style={[styles.popupTitle, { color: colors.text }]}>
                  {editorMeta.title}
                </Text>
                <TouchableOpacity onPress={handleCloseEditorModal}>
                  <Text style={[styles.popupClose, { color: colors.tint }]}>
                    閉じる
                  </Text>
                </TouchableOpacity>
              </View>

              {managerTab === "category" && categoryEditorDraft ? (
                <CategoryEditorPanel
                  key={`category-editor-${categoryEditorNonce}`}
                  colors={colors}
                  activeType={activeType}
                  presetColors={PRESET_COLORS}
                  initialDraft={categoryEditorDraft}
                  submitLabel={editorMeta.submitLabel}
                  canDelete={editorDeleteVisible}
                  disabled={isSettingsWriteDisabled}
                  saving={savingCategory}
                  onCancel={handleCloseEditorModal}
                  onSubmit={(payload) => {
                    void handleSaveCategory(payload);
                  }}
                  onDelete={handleDeleteFromEditor}
                />
              ) : (
              <ScrollView
                contentContainerStyle={styles.editorContent}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
              >
                {managerTab === "breakdown" ? (
                  <>
                    <Text
                      style={[styles.groupLabel, { color: colors.subText }]}
                    >
                      対象カテゴリ
                    </Text>
                    <View
                      style={[
                        styles.editorInfoCard,
                        {
                          borderColor: colors.border,
                          backgroundColor: colors.background,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.editorInfoText, { color: colors.text }]}
                      >
                        {selectedCategory?.name ?? "カテゴリ未選択"}
                      </Text>
                    </View>

                    <Text
                      style={[styles.groupLabel, { color: colors.subText }]}
                    >
                      内訳名
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        { borderColor: colors.border, color: colors.text },
                      ]}
                      value={breakdownNameInput}
                      onChangeText={setBreakdownNameInput}
                      onFocus={() =>
                        setActiveKeyboardField({ kind: "breakdown-name" })
                      }
                      onBlur={() => setActiveKeyboardField(null)}
                      placeholder="内訳名"
                      placeholderTextColor={colors.subText}
                      maxLength={30}
                      returnKeyType="done"
                      blurOnSubmit
                      onSubmitEditing={Keyboard.dismiss}
                      inputAccessoryViewID={
                        Platform.OS === "ios"
                          ? KEYBOARD_ACCESSORY_VIEW_ID
                          : undefined
                      }
                    />
                  </>
                ) : (
                  <>
                    <Text
                      style={[styles.groupLabel, { color: colors.subText }]}
                    >
                      口座名
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        { borderColor: colors.border, color: colors.text },
                      ]}
                      value={accountNameInput}
                      onChangeText={setAccountNameInput}
                      onFocus={() =>
                        setActiveKeyboardField({ kind: "account-name" })
                      }
                      onBlur={() => setActiveKeyboardField(null)}
                      placeholder="口座名"
                      placeholderTextColor={colors.subText}
                      maxLength={20}
                      returnKeyType="done"
                      blurOnSubmit
                      onSubmitEditing={Keyboard.dismiss}
                      inputAccessoryViewID={
                        Platform.OS === "ios"
                          ? KEYBOARD_ACCESSORY_VIEW_ID
                          : undefined
                      }
                    />

                    <Text
                      style={[styles.groupLabel, { color: colors.subText }]}
                    >
                      初期残高
                    </Text>
                    <TouchableOpacity
                      style={[
                        styles.textInput,
                        styles.numericInputButton,
                        { borderColor: colors.border },
                        isSettingsWriteDisabled && styles.disabledControl,
                      ]}
                      disabled={isSettingsWriteDisabled}
                      onPress={() => {
                        Keyboard.dismiss();
                        setActiveKeyboardField(null);
                        setNumericInputTarget("account-balance");
                      }}
                    >
                      <Text
                        style={[
                          styles.numericInputButtonText,
                          {
                            color: accountBalanceInput
                              ? colors.text
                              : colors.subText,
                          },
                        ]}
                      >
                        {formatAccountBalanceInputDisplay(
                          accountBalanceInput,
                        ) || "初期残高（例: ¥100000）"}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.inlineClearButton,
                        { borderColor: colors.border },
                        isSettingsWriteDisabled && styles.disabledControl,
                      ]}
                      disabled={isSettingsWriteDisabled}
                      onPress={() => setAccountBalanceInput("0")}
                    >
                      <Text
                        style={[
                          styles.inlineClearButtonText,
                          { color: colors.subText },
                        ]}
                      >
                        初期残高を0にする
                      </Text>
                    </TouchableOpacity>
                    {isSettingsWriteDisabled ? (
                      <Text
                        style={[
                          styles.offlineNoticeText,
                          { color: colors.subText },
                        ]}
                      >
                        オフライン中は設定変更できません
                      </Text>
                    ) : null}
                  </>
                )}
                <View
                  style={[
                    styles.editorFooter,
                    { borderTopColor: colors.border },
                  ]}
                >
                  <TouchableOpacity
                    style={[styles.formButton, { borderColor: colors.border }]}
                    onPress={handleCloseEditorModal}
                  >
                    <Text
                      style={[styles.formButtonText, { color: colors.subText }]}
                    >
                      キャンセル
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.formButton,
                      {
                        backgroundColor: isSettingsWriteDisabled
                          ? colors.border
                          : colors.tint,
                        borderColor: isSettingsWriteDisabled
                          ? colors.border
                          : colors.tint,
                      },
                    ]}
                    disabled={isSettingsWriteDisabled || savingAccount}
                    onPress={
                      managerTab === "breakdown"
                        ? handleSaveBreakdown
                        : handleSaveAccount
                    }
                  >
                    <Text
                      style={[styles.formButtonText, { color: colors.onTint }]}
                    >
                      {editorMeta.submitLabel}
                    </Text>
                  </TouchableOpacity>
                </View>
                {editorDeleteVisible ? (
                  <TouchableOpacity
                    style={[
                      styles.editorDeleteButton,
                      {
                        borderColor: colors.danger,
                        backgroundColor: colors.dangerSoft,
                      },
                      isSettingsWriteDisabled && styles.disabledControl,
                    ]}
                    disabled={isSettingsWriteDisabled}
                    onPress={handleDeleteFromEditor}
                  >
                    <Text
                      style={[
                        styles.editorDeleteButtonText,
                        { color: colors.danger },
                      ]}
                    >
                      {managerTab === "breakdown"
                        ? "この内訳を削除"
                        : "この口座を削除"}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </ScrollView>
              )}
            </Animated.View>
          </View>
        )}
        <MoneyInputModal
          visible={numericInputTarget !== null}
          title="初期残高"
          value={numericModalValue}
          placeholder="¥0"
          colors={colors}
          allowOperators
          allowNegative
          onChange={handleNumericModalChange}
          emptyValue={0}
          onInvalidExpression={() =>
            Alert.alert("エラー", "計算式を確認してください")
          }
          onCancel={() => setNumericInputTarget(null)}
          onConfirm={() => setNumericInputTarget(null)}
          useNativeModal={false}
        />
      </Modal>

      {Platform.OS === "ios" ? (
        <InputAccessoryView nativeID={KEYBOARD_ACCESSORY_VIEW_ID}>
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
                {keyboardAccessoryPreview?.title ?? "入力中"}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.keyboardAccessoryValue,
                  {
                    color: keyboardAccessoryPreview?.isPlaceholder
                      ? colors.subText
                      : colors.text,
                  },
                ]}
              >
                {keyboardAccessoryPreview?.text ??
                  "入力内容がここに表示されます"}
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

      <ProgressOverlay
        visible={
          importProgress !== null ||
          savingAccount ||
          accountDeletionProgress !== null ||
          memberRemovalMessage !== null
        }
        message={
          importProgress !== null
            ? "CSVを取り込んでいます…"
            : accountDeletionProgress !== null
              ? "全データを削除しています…"
              : (memberRemovalMessage ?? "保存中…")
        }
        progress={
          importProgress ?? accountDeletionProgress ?? memberRemovalProgress
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 10 },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  offlineBannerText: {
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  collapsibleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 54,
    gap: 10,
  },
  collapsibleLeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  collapsibleTextCol: {
    flex: 1,
    minWidth: 0,
  },
  collapsibleTitle: { fontSize: 16, fontWeight: "500" },
  collapsibleSubtitle: { fontSize: 12, marginTop: 2 },
  collapsibleBody: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inviteCodeBox: {
    margin: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  subBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 14,
  },
  themeCardPadding: {
    padding: 12,
  },
  themeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  themeOption: {
    flexBasis: "47%",
    flexGrow: 1,
    borderRadius: 14,
    padding: 12,
  },
  themeTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  themeSwatchRow: {
    flexDirection: "row",
    gap: 5,
  },
  themeSwatch: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
  themeLabel: { fontSize: 14, fontWeight: "700" },
  actionButton: {
    borderRadius: 14,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  disabledControl: { opacity: 0.45 },
  actionButtonText: { fontSize: 16, fontWeight: "700" },
  infoLabel: { fontSize: 12, fontWeight: "600", marginBottom: 4 },
  infoValue: { fontSize: 20, fontWeight: "700", letterSpacing: 2.5 },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    gap: 8,
  },
  memberNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  memberInfoWrap: { flex: 1, minWidth: 0 },
  memberUidText: { fontSize: 11, marginTop: 2 },
  selfBadgeWrap: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  selfBadge: {
    fontSize: 11,
    fontWeight: "700",
  },
  memberActionButton: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  memberActionText: { fontSize: 13, fontWeight: "700" },
  requestRow: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  requestActions: {
    flexDirection: "row",
    gap: 8,
  },
  requestButton: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  requestButtonText: { fontSize: 13, fontWeight: "700" },
  managerSegmentWrap: {
    marginHorizontal: 12,
    marginTop: 12,
  },
  managerTypeWrap: {
    marginHorizontal: 12,
    marginTop: 10,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  inviteQrCard: {
    width: "100%",
    maxWidth: 320,
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
  },
  inviteQrTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 16,
  },
  inviteQrCodeWrap: {
    borderRadius: 8,
    overflow: "hidden",
    marginBottom: 12,
  },
  inviteQrCodeText: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: 3,
    marginBottom: 12,
  },
  inviteQrNote: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    marginBottom: 20,
  },
  inviteQrCloseButton: {
    alignSelf: "stretch",
  },
  popupWindow: {
    width: "100%",
    maxWidth: 640,
    height: "85%",
    borderRadius: 18,
    borderWidth: 1,
    overflow: "hidden",
  },
  popupHeader: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  popupTitle: { fontSize: 17, fontWeight: "700" },
  popupClose: { fontSize: 14, fontWeight: "600" },
  tabRow: {
    flexDirection: "row",
    margin: 12,
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  tabButton: { flex: 1, paddingVertical: 10, alignItems: "center" },
  tabButtonText: { fontSize: 14, fontWeight: "600", color: "#999" },
  typeToggle: {
    flexDirection: "row",
    marginHorizontal: 12,
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  typeButton: { flex: 1, paddingVertical: 10, alignItems: "center" },
  typeText: { fontSize: 14, fontWeight: "600", color: "#999" },
  managerBody: { flex: 1 },
  managerListScroll: { flex: 1 },
  managerListContent: { padding: 12, paddingBottom: 12 },
  secondaryActionButton: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 12,
  },
  secondaryActionButtonText: { fontSize: 14, fontWeight: "700" },
  groupLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 10,
    marginBottom: 6,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginBottom: 8,
  },
  accountInfoWrap: { flex: 1 },
  accountBalanceText: {
    fontSize: 12,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  orderBadge: {
    width: 30,
    height: 30,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  orderBadgeText: {
    fontSize: 14,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  categoryBadgeCell: { marginRight: 10 },
  itemName: { flex: 1, fontSize: 15 },
  itemAction: { fontSize: 13, fontWeight: "600", marginRight: 10 },
  editorDeleteButton: {
    marginTop: 28,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#C25E6E",
    paddingVertical: 12,
    alignItems: "center",
  },
  editorDeleteButtonText: {
    color: "#C62828",
    fontSize: 14,
    fontWeight: "600",
  },
  budgetDisplayText: {
    fontSize: 12,
    marginRight: 8,
    minWidth: 48,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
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
  inlineClearButton: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 8,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  inlineClearButtonText: { fontSize: 13, fontWeight: "600" },
  offlineNoticeText: { fontSize: 12, fontWeight: "600", marginTop: 8 },
  formButtons: { flexDirection: "row", gap: 10 },
  formButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  formButtonText: { fontSize: 14, fontWeight: "600" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  chip: {
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { fontSize: 13, fontWeight: "600" },
  emptyText: { fontSize: 13, marginBottom: 8 },
  editorOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  editorWindow: {
    flex: 1,
    width: "100%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 0,
    overflow: "hidden",
  },
  editorContent: {
    padding: 16,
    paddingBottom: 20,
  },
  editorFooter: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  editorInfoCard: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  editorInfoText: {
    fontSize: 15,
    fontWeight: "500",
  },
  keyboardAccessory: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  keyboardAccessoryPreviewWrap: {
    flex: 1,
  },
  keyboardAccessoryLabel: {
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 2,
  },
  keyboardAccessoryValue: {
    fontSize: 14,
    fontWeight: "500",
  },
  keyboardAccessoryDone: { fontSize: 16, fontWeight: "600" },
});
