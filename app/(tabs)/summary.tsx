import { sumPoints } from "@/lib/transactionPoints";
import { router, useFocusEffect, type Href } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";

import MonthPickerModal from "@/components/MonthPickerModal";
import ProgressOverlay from "@/components/ProgressOverlay";
import { IconSymbol } from "@/components/ui/IconSymbol";
import {
  CategoryBadge,
  getCardShadow,
  IosGroupedSection,
  IosSegmentedControl,
} from "@/components/ui/IosPrimitives";
import { useBottomTabOverflow } from "@/components/ui/TabBarBackground";
import { useAppTheme } from "@/hooks/useAppTheme";
import { useCachedTransactions } from "@/hooks/useCachedTransactions";
import { useCollection, useHouseholdId } from "@/hooks/useFirestore";
import {
  BudgetDefinition,
  BudgetStatus,
  Category,
  householdCollection,
  mapBudgetDefinition,
  mapCategory,
  MonthlyCategorySummary,
  MonthlyTotal,
} from "@/lib/firestore";
import { buildFirestoreQueryKey } from "@/lib/firestoreSubscription";
import { buildHistoryDrilldownParams } from "@/lib/historyDrilldown";
import { formatYearMonthLabel, shiftYearMonth } from "@/lib/monthPicker";
import {
  buildBudgetStatusesFromData,
  buildMonthCategorySummaryFromTransactions,
  buildYearMonthlyTotalsFromTransactions,
} from "@/lib/summaryAggregation";
import {
  computeBarPercent,
  computeSummaryCardBarPercents,
  computeYearlyRowBarScales,
} from "@/lib/summaryBarRatio";
import { SUMMARY_PERIOD_NAV_LAYOUT } from "@/lib/summaryPeriodNav";

type ViewMode = "monthly" | "yearly";

function fmt(n: number): string {
  return n.toLocaleString("ja-JP");
}

function formatSharePercent(amount: number, total: number): string {
  if (total <= 0 || amount <= 0) return "0%";
  const pct = (amount / total) * 100;
  return pct < 1 ? "<1%" : `${Math.round(pct)}%`;
}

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

export default function SummaryScreen() {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const bottomTabOverflow = useBottomTabOverflow();
  const householdId = useHouseholdId();

  const now = new Date();
  const [viewMode, setViewMode] = useState<ViewMode>("monthly");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [showPeriodPicker, setShowPeriodPicker] = useState(false);
  const yearScope = String(year);
  const {
    data: transactionData,
    loading: transactionLoading,
    fromCache: transactionFromCache,
    hasSettled: transactionHasSettled,
    isComplete: transactionIsComplete,
    refreshIfStale: refreshTransactionsIfStale,
  } = useCachedTransactions(householdId, {
    scopeKey: `summary-year:${yearScope}`,
    range: { from: `${year}-01-01`, to: `${year}-12-31` },
  });
  const budgetSubscription = useCollection<BudgetDefinition>(
    buildFirestoreQueryKey(householdId, "budgets"),
    () => (householdId ? householdCollection(householdId, "budgets") : null),
    mapBudgetDefinition,
  );
  const categorySubscription = useCollection<Category>(
    buildFirestoreQueryKey(householdId, "categories", "all"),
    () => (householdId ? householdCollection(householdId, "categories") : null),
    mapCategory,
  );

  useFocusEffect(
    useCallback(() => {
      refreshTransactionsIfStale();
    }, [refreshTransactionsIfStale]),
  );

  const categorySummary: MonthlyCategorySummary[] = useMemo(
    () =>
      buildMonthCategorySummaryFromTransactions(
        transactionData,
        year,
        month,
        categorySubscription.data,
      ),
    [categorySubscription.data, month, transactionData, year],
  );
  const budgetStatuses: BudgetStatus[] = useMemo(
    () =>
      buildBudgetStatusesFromData({
        year,
        month,
        transactions: transactionData,
        budgets: budgetSubscription.data,
        categories: categorySubscription.data,
        fromCache:
          transactionFromCache ||
          budgetSubscription.fromCache ||
          categorySubscription.fromCache,
      }),
    [
      budgetSubscription.data,
      budgetSubscription.fromCache,
      categorySubscription.data,
      categorySubscription.fromCache,
      month,
      transactionData,
      transactionFromCache,
      year,
    ],
  );
  const yearlyData: MonthlyTotal[] = useMemo(
    () => buildYearMonthlyTotalsFromTransactions(transactionData, year),
    [transactionData, year],
  );

  const loading =
    householdId === null ||
    transactionLoading ||
    budgetSubscription.loading ||
    categorySubscription.loading;
  const canShowEmptyMessage = !loading && transactionHasSettled;
  const canShowAggregates = transactionIsComplete;

  const prevPeriod = () => {
    if (viewMode === "monthly") {
      const next = shiftYearMonth(year, month, -1);
      setYear(next.year);
      setMonth(next.month);
    } else {
      setYear((y) => y - 1);
    }
  };

  const nextPeriod = () => {
    if (viewMode === "monthly") {
      const next = shiftYearMonth(year, month, 1);
      setYear(next.year);
      setMonth(next.month);
    } else {
      setYear((y) => y + 1);
    }
  };

  const openHistoryDrilldown = (item: {
    type: "income" | "expense" | "all";
    categoryName: string;
    targetMonth?: number;
    pointsOnly?: boolean;
  }) => {
    router.push({
      pathname: "/(tabs)/history",
      params: {
        ...buildHistoryDrilldownParams({
          type: item.type,
          categoryName: item.categoryName,
          year,
          month: viewMode === "monthly" ? month : item.targetMonth,
        }),
        pointsOnly: item.pointsOnly ? "1" : "0",
        drilldownAt: String(Date.now()),
      },
    } as Href);
  };

  function yearLink(
    kind: "income" | "expense" | "balance" | "points",
    targetMonth?: number,
  ) {
    const label = {
      income: "収入",
      expense: "支出",
      balance: "収支",
      points: "ポイント利用",
    }[kind];
    return {
      accessibilityRole: "button" as const,
      accessibilityLabel:
        year +
        "年" +
        (targetMonth ? targetMonth + "月" : "合計") +
        label +
        "の明細",
      onPress: () =>
        openHistoryDrilldown({
          type:
            kind === "balance" ? "all" : kind === "points" ? "expense" : kind,
          categoryName: "",
          targetMonth,
          pointsOnly: kind === "points",
        }),
    };
  }
  const isDark = colors.mode === "dark";
  const incomeColor = colors.income;
  const expenseColor = colors.expense;
  const incomeBarBg = incomeColor + (isDark ? "36" : "24");
  const expenseBarBg = expenseColor + (isDark ? "36" : "24");
  const categoryBarAlpha = isDark ? "2E" : "1C";

  function renderAmountText(
    amount: number | null,
    kind: "income" | "expense" | "balance",
    variant: "summary" | "month" | "total" = "summary",
  ) {
    const positiveBalance = kind === "balance" && amount !== null && amount >= 0;
    const value =
      amount === null ? "-" : `${positiveBalance ? "+" : ""}¥${fmt(amount)}`;
    const color =
      amount === null
        ? colors.subText
        : kind === "income" || positiveBalance
          ? incomeColor
          : expenseColor;
    const summary = variant === "summary";
    const base = summary ? styles.summaryValue : styles.yearCellText;
    const columnWidth = summary ? (width - 76) / 3 : ((width - 76) * 2) / 7;
    const fontSize = Math.min(base.fontSize, columnWidth / (value.length * 0.64));
    return (
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
        style={[
          base,
          { color, fontSize },
          variant === "total" && styles.yearTotal,
        ]}
      >
        {value}
      </Text>
    );
  }

  function renderSummaryCard(
    incomeLabel: string,
    expenseLabel: string,
    incomeVal: number,
    expenseVal: number,
    balanceVal: number,
  ) {
    const bars = computeSummaryCardBarPercents(
      incomeVal,
      expenseVal,
      balanceVal,
    );
    const balanceBarBg = balanceVal >= 0 ? incomeBarBg : expenseBarBg;
    return (
      <View
        style={[
          styles.summaryCard,
          { backgroundColor: colors.card, borderColor: colors.border },
          getCardShadow(colors),
        ]}
      >
        <View style={styles.summaryRow}>
          <TouchableOpacity
            style={styles.summaryItem}
            disabled={viewMode !== "yearly"}
            {...(viewMode === "yearly" ? yearLink("income") : {})}
          >
            <Text style={[styles.summaryLabel, { color: colors.subText }]}>
              {incomeLabel}
            </Text>
            <View
              style={[
                styles.summaryBarBox,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              {bars.income > 0 ? (
                <View
                  style={[
                    styles.barFillLeft,
                    {
                      width: `${bars.income}%`,
                      backgroundColor: incomeBarBg,
                    },
                  ]}
                />
              ) : null}
              {renderAmountText(incomeVal, "income")}
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.summaryItem}
            disabled={viewMode !== "yearly"}
            {...(viewMode === "yearly" ? yearLink("expense") : {})}
          >
            <Text style={[styles.summaryLabel, { color: colors.subText }]}>
              {expenseLabel}
            </Text>
            <View
              style={[
                styles.summaryBarBox,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              {bars.expense > 0 ? (
                <View
                  style={[
                    styles.barFillLeft,
                    {
                      width: `${bars.expense}%`,
                      backgroundColor: expenseBarBg,
                    },
                  ]}
                />
              ) : null}
              {renderAmountText(expenseVal, "expense")}
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.summaryItem}
            disabled={viewMode !== "yearly"}
            {...(viewMode === "yearly" ? yearLink("balance") : {})}
          >
            <Text style={[styles.summaryLabel, { color: colors.subText }]}>
              収支
            </Text>
            <View
              style={[
                styles.summaryBarBox,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              {bars.balance > 0 ? (
                <View
                  style={[
                    styles.barFillLeft,
                    {
                      width: `${bars.balance}%`,
                      backgroundColor: balanceBarBg,
                    },
                  ]}
                />
              ) : null}
              {renderAmountText(balanceVal, "balance")}
            </View>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const incomeItems = categorySummary.filter((s) => s.type === "income");
  const expenseItems = categorySummary.filter((s) => s.type === "expense");
  const totalIncome = incomeItems.reduce((s, c) => s + c.total, 0);
  const totalExpense = expenseItems.reduce((s, c) => s + c.total, 0);
  const balance = totalIncome - totalExpense;

  const monthsWithRecords = useMemo(
    () =>
      new Set(
        transactionData
          .filter((t) => t.date.startsWith(yearScope + "-"))
          .map((t) => Number(t.date.slice(5, 7))),
      ),
    [transactionData, yearScope],
  );
  const yearTotalIncome = yearlyData.reduce((s, m) => s + m.income, 0);
  const yearTotalExpense = yearlyData.reduce((s, m) => s + m.expense, 0);
  const yearBalance = yearTotalIncome - yearTotalExpense;
  const yearlyBarScales = useMemo(
    () => computeYearlyRowBarScales(yearlyData),
    [yearlyData],
  );

  const getStatusMeta = (status: BudgetStatus) => {
    if (status.level === "exceeded") {
      return {
        label: "超過",
        color: colors.exceeded,
        tint: colors.exceededSoft,
      };
    }
    if (status.level === "warning") {
      return {
        label: "注意",
        color: colors.warning,
        tint: colors.warningSoft,
      };
    }
    return {
      label: "安全",
      color: colors.safe,
      tint: colors.safeSoft,
    };
  };

  const renderCategoryBreakdownSection = (
    title: string,
    items: MonthlyCategorySummary[],
    total: number,
    sectionType: "income" | "expense",
    accentColor: string,
  ) => (
    <IosGroupedSection colors={colors} title={title}>
      {items.map((item, idx) => {
        const pct = computeBarPercent(item.total, total);
        return (
          <TouchableOpacity
            key={`${item.categoryId}-${item.categoryName}-${item.categoryColor}`}
            style={[
              styles.categoryRow,
              idx > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.separator,
              },
            ]}
            activeOpacity={0.72}
            onPress={() => openHistoryDrilldown(item)}
          >
            {/* 数値・行の背景に敷くカテゴリ構成比バーグラフ */}
            {pct > 0 ? (
              <View
                pointerEvents="none"
                style={[
                  styles.categoryBgBar,
                  {
                    width: `${pct}%`,
                    backgroundColor: item.categoryColor + categoryBarAlpha,
                  },
                ]}
              />
            ) : null}

            <View style={styles.categoryForegroundRow}>
              <View style={styles.categoryNameCol}>
                <CategoryBadge
                  color={item.categoryColor}
                  icon={item.categoryIcon}
                  categoryName={item.categoryName}
                  size={28}
                />
                <Text
                  style={[styles.categoryName, { color: colors.text }]}
                  numberOfLines={1}
                >
                  {item.categoryName}
                </Text>
                <Text style={[styles.shareText, { color: colors.subText }]}>
                  {formatSharePercent(item.total, total)}
                </Text>
              </View>
              <View style={styles.categoryAmountWrap}>
                <Text style={[styles.categoryAmount, { color: accentColor }]}>
                  ¥{fmt(item.total)}
                </Text>
                <IconSymbol
                  name="chevron.right"
                  size={15}
                  color={colors.subText}
                />
              </View>
            </View>
          </TouchableOpacity>
        );
      })}
      <TouchableOpacity
        style={[
          styles.totalRow,
          {
            borderTopColor: colors.separator,
            backgroundColor: colors.surfaceSecondary,
          },
        ]}
        activeOpacity={0.7}
        onPress={() =>
          openHistoryDrilldown({
            type: sectionType,
            categoryName: "",
          })
        }
      >
        <Text style={[styles.totalLabel, { color: colors.subText }]}>合計</Text>
        <View style={styles.categoryAmountWrap}>
          <Text style={[styles.totalAmount, { color: accentColor }]}>
            ¥{fmt(total)}
          </Text>
          <IconSymbol name="chevron.right" size={15} color={colors.subText} />
        </View>
      </TouchableOpacity>
    </IosGroupedSection>
  );

  const renderYearlyBarCell = (
    amount: number | null,
    kind: "income" | "expense" | "balance",
    percent: number,
    targetMonth?: number,
  ) => {
    const barColor =
      kind === "income"
        ? incomeBarBg
        : kind === "expense"
          ? expenseBarBg
          : (amount ?? 0) >= 0
            ? incomeBarBg
            : expenseBarBg;
    return (
      <TouchableOpacity
        disabled={amount === null}
        {...(amount === null ? {} : yearLink(kind, targetMonth))}
        hitSlop={{ top: 6, bottom: 6, left: 0, right: 0 }}
        style={[
          styles.yearCellBox,
          amount !== null && { backgroundColor: colors.surfaceSecondary },
        ]}
      >
        {amount !== null && percent > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.yearCellBar,
              { width: `${percent}%`, backgroundColor: barColor },
            ]}
          />
        ) : null}
        {renderAmountText(amount, kind, targetMonth ? "month" : "total")}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.topControls}>
        <IosSegmentedControl
          colors={colors}
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "monthly", label: "月次" },
            { value: "yearly", label: "年次" },
          ]}
        />

        {/* 期間ナビゲーション */}
        <View
          style={[
            styles.monthNav,
            { backgroundColor: colors.card, borderColor: colors.border },
            getCardShadow(colors),
          ]}
        >
          <TouchableOpacity
            onPress={prevPeriod}
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel="前の期間"
          >
            <IconSymbol name="chevron.left" size={18} color={colors.tint} />
          </TouchableOpacity>
          <View style={styles.monthTitleSlot} pointerEvents="box-none">
            <TouchableOpacity
              style={styles.monthTitleButton}
              onPress={() => setShowPeriodPicker((visible) => !visible)}
              accessibilityRole="button"
              accessibilityLabel="集計期間を選択"
            >
              <Text style={[styles.monthTitle, { color: colors.text }]}>
                {formatYearMonthLabel(year, month, viewMode)}
              </Text>
              <IconSymbol name="chevron.down" size={15} color={colors.tint} />
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            onPress={nextPeriod}
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel="次の期間"
          >
            <IconSymbol name="chevron.right" size={18} color={colors.tint} />
          </TouchableOpacity>
        </View>
      </View>

      {showPeriodPicker ? (
        <MonthPickerModal
          visible={showPeriodPicker}
          colors={colors}
          year={year}
          month={month}
          title="集計月を選択"
          onClose={() => setShowPeriodPicker(false)}
          onChange={(nextYear, nextMonth) => {
            setYear(nextYear);
            setMonth(nextMonth);
          }}
        />
      ) : null}

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomTabOverflow + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {canShowAggregates && (
          <TouchableOpacity
            disabled={viewMode !== "yearly"}
            {...(viewMode === "yearly" ? yearLink("points") : {})}
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              backgroundColor: colors.card,
              borderRadius: 14,
              padding: 14,
              marginBottom: 10,
            }}
          >
            <Text style={{ color: colors.text }}>ポイント利用</Text>
            <Text style={{ color: colors.tint, fontWeight: "700" }}>
              {sumPoints(
                transactionData,
                viewMode === "monthly"
                  ? year + "-" + String(month).padStart(2, "0")
                  : String(year),
              ).toLocaleString()}{" "}
              pt
            </Text>
          </TouchableOpacity>
        )}
        {!canShowAggregates ? (
          canShowEmptyMessage ? (
            <View style={styles.unavailableBlock}>
              <Text style={[styles.emptyText, { color: colors.subText }]}>
                集計を表示できません
              </Text>
              <Text
                style={[styles.unavailableHint, { color: colors.subText }]}
              >
                この期間の記録が、まだすべてこの端末に届いていません。
                オンラインのときにもう一度開くと集計できます。
              </Text>
            </View>
          ) : null
        ) : viewMode === "monthly" ? (
          <>
            {renderSummaryCard(
              "収入",
              "支出",
              totalIncome,
              totalExpense,
              balance,
            )}

            {/* 予算進捗 */}
            {budgetStatuses.length > 0 ? (
              <IosGroupedSection colors={colors} title="予算進捗（支出）">
                {budgetStatuses.map((item, idx) => {
                  const meta = getStatusMeta(item);
                  const progressWidth =
                    `${Math.min(item.usageRate * 100, 100)}%` as `${number}%`;
                  const percent = Math.round(item.usageRate * 100);
                  const delta = item.budgetAmount - item.spentAmount;
                  return (
                    <TouchableOpacity
                      key={`budget-${item.categoryId}`}
                      style={[
                        styles.budgetRow,
                        idx > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.separator,
                        },
                      ]}
                      activeOpacity={0.7}
                      onPress={() =>
                        openHistoryDrilldown({
                          type: "expense",
                          categoryName: item.categoryName,
                        })
                      }
                    >
                      <View style={styles.budgetHeaderRow}>
                        <View style={styles.budgetNameWrap}>
                          <CategoryBadge
                            color={item.categoryColor}
                            icon={item.categoryIcon}
                            categoryName={item.categoryName}
                            size={28}
                          />
                          <Text
                            style={[
                              styles.budgetCategoryName,
                              { color: colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {item.categoryName}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: meta.tint },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              { color: meta.color },
                            ]}
                          >
                            {meta.label} {percent}%
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.progressTrack,
                          { backgroundColor: colors.track },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: progressWidth,
                              backgroundColor: meta.color,
                            },
                          ]}
                        />
                      </View>

                      <View style={styles.budgetFooterRow}>
                        <Text
                          style={[
                            styles.budgetMetaText,
                            { color: colors.subText },
                          ]}
                        >
                          支出 ¥{fmt(item.spentAmount)} / 予算 ¥
                          {fmt(item.budgetAmount)}
                        </Text>
                        <Text
                          style={[styles.budgetDeltaText, { color: meta.color }]}
                        >
                          {delta >= 0
                            ? `残り ¥${fmt(delta)}`
                            : `超過 ¥${fmt(Math.abs(delta))}`}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </IosGroupedSection>
            ) : null}

            {/* 収入カテゴリ */}
            {incomeItems.length > 0
              ? renderCategoryBreakdownSection(
                  "収入カテゴリ",
                  incomeItems,
                  totalIncome,
                  "income",
                  incomeColor,
                )
              : null}

            {/* 支出カテゴリ */}
            {expenseItems.length > 0
              ? renderCategoryBreakdownSection(
                  "支出カテゴリ",
                  expenseItems,
                  totalExpense,
                  "expense",
                  expenseColor,
                )
              : null}

            {canShowEmptyMessage && categorySummary.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.subText }]}>
                記録がありません
              </Text>
            ) : null}
          </>
        ) : (
          <>
            {renderSummaryCard(
              "収入合計",
              "支出合計",
              yearTotalIncome,
              yearTotalExpense,
              yearBalance,
            )}

            {/* 月別テーブル（各数値セル背景バーグラフ付き） */}
            <IosGroupedSection colors={colors} title={`${year}年 月別推移`}>
              <View
                style={[
                  styles.tableHeaderRow,
                  {
                    borderBottomColor: colors.separator,
                    backgroundColor: colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tableHeaderCell,
                    { color: colors.subText, flex: 0.9 },
                  ]}
                >
                  月
                </Text>
                <Text
                  style={[
                    styles.tableHeaderCell,
                    { color: incomeColor, flex: 2, textAlign: "right" },
                  ]}
                >
                  収入
                </Text>
                <Text
                  style={[
                    styles.tableHeaderCell,
                    { color: expenseColor, flex: 2, textAlign: "right" },
                  ]}
                >
                  支出
                </Text>
                <Text
                  style={[
                    styles.tableHeaderCell,
                    { color: colors.subText, flex: 2, textAlign: "right" },
                  ]}
                >
                  収支
                </Text>
              </View>
              {yearlyData.map((row, idx) => {
                const bal = row.income - row.expense;
                const hasData =
                  row.income > 0 ||
                  row.expense > 0 ||
                  monthsWithRecords.has(row.month);
                const incPct = computeBarPercent(
                  row.income,
                  yearlyBarScales.maxFlow,
                );
                const expPct = computeBarPercent(
                  row.expense,
                  yearlyBarScales.maxFlow,
                );
                const balPct = computeBarPercent(
                  bal,
                  yearlyBarScales.maxAbsBalance,
                );
                return (
                  <View
                    key={row.month}
                    style={[
                      styles.yearTableRow,
                      idx > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.separator,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.yearMonthLabel, { color: colors.text }]}
                    >
                      {MONTH_LABELS[row.month - 1]}
                    </Text>
                    {renderYearlyBarCell(
                      hasData ? row.income : null,
                      "income",
                      incPct,
                      row.month,
                    )}
                    {renderYearlyBarCell(
                      hasData ? row.expense : null,
                      "expense",
                      expPct,
                      row.month,
                    )}
                    {renderYearlyBarCell(
                      hasData ? bal : null,
                      "balance",
                      balPct,
                      row.month,
                    )}
                  </View>
                );
              })}
              {(() => {
                const yearTotalBars = computeSummaryCardBarPercents(
                  yearTotalIncome,
                  yearTotalExpense,
                  yearBalance,
                );
                return (
                  <View
                    style={[
                      styles.yearTableRow,
                      styles.yearTotalRow,
                      {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.separator,
                        backgroundColor: colors.card,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.yearMonthLabel,
                        { color: colors.text, fontWeight: "700" },
                      ]}
                    >
                      合計
                    </Text>
                    {renderYearlyBarCell(
                      yearTotalIncome,
                      "income",
                      yearTotalBars.income,
                    )}
                    {renderYearlyBarCell(
                      yearTotalExpense,
                      "expense",
                      yearTotalBars.expense,
                    )}
                    {renderYearlyBarCell(
                      yearBalance,
                      "balance",
                      yearTotalBars.balance,
                    )}
                  </View>
                );
              })()}
            </IosGroupedSection>
          </>
        )}
      </ScrollView>

      <ProgressOverlay visible={loading} message="読み込み中…" />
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
  monthNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 6,
  },
  navButton: {
    width: SUMMARY_PERIOD_NAV_LAYOUT.sideButtonSize,
    minHeight: SUMMARY_PERIOD_NAV_LAYOUT.sideButtonSize,
    alignItems: "center",
    justifyContent: "center",
  },
  monthTitleSlot: { flex: 1, alignItems: "center", paddingHorizontal: 8 },
  monthTitleButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: SUMMARY_PERIOD_NAV_LAYOUT.titleMinHeight,
    justifyContent: "center",
    paddingHorizontal: SUMMARY_PERIOD_NAV_LAYOUT.titleHorizontalPadding,
    flexGrow: SUMMARY_PERIOD_NAV_LAYOUT.titleConsumesFlexibleSpace ? 1 : 0,
  },
  monthTitle: {
    fontSize: 17,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  scrollContent: { paddingHorizontal: 16, paddingTop: 4 },
  emptyText: { textAlign: "center", marginTop: 48, fontSize: 15 },
  unavailableBlock: { paddingHorizontal: 24 },
  unavailableHint: {
    textAlign: "center",
    marginTop: 12,
    fontSize: 13,
    lineHeight: 20,
  },
  summaryCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    paddingHorizontal: 12,
    marginBottom: 18,
  },
  summaryRow: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  summaryItem: { flex: 1, minWidth: 0 },
  summaryLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 6,
    textAlign: "center",
  },
  summaryBarBox: {
    position: "relative",
    borderRadius: 10,
    overflow: "hidden",
    paddingVertical: 9,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  barFillLeft: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    width: "100%",
    textAlign: "center",
  },
  categoryRow: {
    position: "relative",
    overflow: "hidden",
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 50,
    justifyContent: "center",
  },
  categoryBgBar: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
  },
  categoryForegroundRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  categoryNameCol: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  categoryName: { fontSize: 15, fontWeight: "600", flexShrink: 1 },
  shareText: {
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  categoryAmountWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  categoryAmount: {
    fontSize: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  totalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 46,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  totalLabel: { fontSize: 13, fontWeight: "700" },
  totalAmount: {
    fontSize: 16,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  tableHeaderRow: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  tableHeaderCell: { fontSize: 12, fontWeight: "700" },
  yearTableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 6,
  },
  yearTotalRow: {
    paddingVertical: 8,
  },
  yearMonthLabel: { flex: 0.9, fontSize: 13, fontWeight: "600" },
  yearCellBox: {
    flex: 2,
    minWidth: 0,
    position: "relative",
    borderRadius: 7,
    overflow: "hidden",
    paddingVertical: 5,
    paddingHorizontal: 6,
    justifyContent: "center",
  },
  yearCellBar: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
  },
  yearCellText: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  yearTotal: { fontWeight: "700" },
  budgetRow: {
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  budgetHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 9,
    gap: 8,
  },
  budgetNameWrap: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    minWidth: 0,
    gap: 9,
  },
  budgetCategoryName: {
    fontSize: 15,
    fontWeight: "600",
    flexShrink: 1,
  },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: "hidden",
    marginBottom: 8,
  },
  progressFill: { height: "100%", borderRadius: 999 },
  budgetFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
  },
  budgetMetaText: {
    fontSize: 12,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  budgetDeltaText: {
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
