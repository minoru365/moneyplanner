import type { TransactionType } from "./firestore";

export type CategoryBudgetAction =
  | { kind: "unchanged" }
  | { kind: "set"; amount: number }
  | { kind: "delete" };

export type CategorySavePlanInput = {
  editingId: string | null;
  pendingCreateId?: string;
  activeType: TransactionType;
  trimmedBudget: string;
  initialBudget: string;
  parsedBudgetAmount: number | null;
};

export type CategorySavePlan = {
  mode: "create" | "update";
  targetCategoryId: string;
  budgetAction: CategoryBudgetAction;
};

const ID_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * Firestore の自動採番と同形式（20文字英数字）のクライアント側IDを生成する。
 * 新規作成モーダルを開く時点で確定させておくことで、タイムアウトや再試行時も
 * 同一IDを冪等に再利用でき、孤児予算（"unknown"）や重複カテゴリを防げる。
 */
export function generateClientCategoryId(randomFn: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < 20; i += 1) {
    const idx = Math.floor(randomFn() * ID_ALPHABET.length) % ID_ALPHABET.length;
    out += ID_ALPHABET[idx];
  }
  return out;
}

export function buildCategoryBudgetAction(input: {
  mode: "create" | "update";
  activeType: TransactionType;
  trimmedBudget: string;
  initialBudget: string;
  parsedBudgetAmount: number | null;
}): CategoryBudgetAction {
  if (input.activeType !== "expense") {
    return { kind: "unchanged" };
  }
  if (input.mode === "create") {
    if (input.parsedBudgetAmount !== null && input.parsedBudgetAmount >= 0) {
      return { kind: "set", amount: input.parsedBudgetAmount };
    }
    return { kind: "unchanged" };
  }
  if (input.trimmedBudget === input.initialBudget.trim()) {
    return { kind: "unchanged" };
  }
  if (!input.trimmedBudget) {
    return { kind: "delete" };
  }
  if (input.parsedBudgetAmount !== null && input.parsedBudgetAmount >= 0) {
    return { kind: "set", amount: input.parsedBudgetAmount };
  }
  return { kind: "unchanged" };
}

export function buildCategorySavePlan(
  input: CategorySavePlanInput,
): CategorySavePlan {
  const mode = input.editingId ? "update" : "create";
  const targetCategoryId =
    input.editingId ?? input.pendingCreateId ?? generateClientCategoryId();
  const budgetAction = buildCategoryBudgetAction({
    mode,
    activeType: input.activeType,
    trimmedBudget: input.trimmedBudget,
    initialBudget: input.initialBudget,
    parsedBudgetAmount: input.parsedBudgetAmount,
  });
  return {
    mode,
    targetCategoryId,
    budgetAction,
  };
}
