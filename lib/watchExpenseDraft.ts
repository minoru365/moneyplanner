import type { Category } from "./firestore";
import { isValidTransactionAmount } from "./transactionAmountValidation";

export type WatchBreakdownOption = {
  id: string;
  categoryId: string;
  name: string;
};

export type WatchStoreOption = {
  id: string;
  name: string;
  categoryId: string | null;
};

export type WatchDraft =
  | { status: "retry" }
  | { status: "chooseCategory"; amount: number; storeId?: string }
  | {
      status: "confirm";
      amount: number;
      categoryId: string;
      breakdownId?: string;
      storeId?: string;
    };

// 円を付けた整数を一つだけ受け付ける。入力の一部を金額として拾わない。
const yen = /^(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)\s*円$/;
const label = /^[ぁ-んァ-ヶー一-龯々・a-zA-Z\s]+$/;
const uncertain = /約|およそ|だいたい|大体|くらい|ぐらい|ほど|前後|程度|オフ|off|引き|割引|値引|以上|以下|未満/i;

type DictRule = {
  keywords: readonly string[];
  categoryNames: readonly string[];
  breakdownNames?: readonly string[];
};

const DICTIONARY_RULES: readonly DictRule[] = [
  {
    keywords: ["焼肉", "焼き肉", "ラーメン", "寿司", "すし", "うどん", "そば", "パスタ", "カレー", "牛丼", "マック", "マクドナルド", "ランチ", "昼飯", "昼食", "朝飯", "朝食", "晩飯", "夕食", "夜飯", "外食", "居酒屋", "飲み会", "ファミレス", "レストラン", "定食"],
    categoryNames: ["食費", "外食"],
    breakdownNames: ["外食", "外食費", "ランチ", "昼食", "食事"],
  },
  {
    keywords: ["スタバ", "スターバックス", "カフェ", "コーヒー", "珈琲", "ドトール", "タリーズ", "コメダ", "喫茶店", "喫茶", "ラテ"],
    categoryNames: ["食費", "外食"],
    breakdownNames: ["カフェ", "コーヒー", "喫茶", "外食"],
  },
  {
    keywords: ["ローソン", "ファミマ", "ファミリーマート", "セブン", "セブンイレブン", "ミニストップ", "コンビニ", "弁当", "パン", "スイーツ"],
    categoryNames: ["食費"],
    breakdownNames: ["コンビニ", "軽食", "お菓子"],
  },
  {
    keywords: ["スーパー", "イオン", "業務スーパー", "ライフ", "西友", "ヤオコー", "オーケー", "成城石井", "八百屋", "食材"],
    categoryNames: ["食費"],
    breakdownNames: ["食材", "スーパー", "自炊"],
  },
  {
    keywords: ["電車", "地下鉄", "バス", "タクシー", "新幹線", "suica", "スイカ", "pasmo", "パスモ", "icoca", "イコカ", "ガソリン", "駐車場", "高速", "etc"],
    categoryNames: ["交通費", "交通"],
  },
  {
    keywords: ["ドラッグストア", "薬局", "マツキヨ", "ウエルシア", "ツルハ", "ダイソー", "セリア", "キャンドゥ", "ホームセンター", "洗剤", "ティッシュ", "トイレットペーパー", "シャンプー", "日用品"],
    categoryNames: ["日用品", "生活用品"],
  },
  {
    keywords: ["病院", "クリニック", "歯医者", "歯科", "処方箋", "調剤", "医療"],
    categoryNames: ["医療費", "医療"],
  },
  {
    keywords: ["ユニクロ", "gu", "美容院", "美容室", "床屋", "散髪", "クリーニング"],
    categoryNames: ["衣服", "被服費", "美容", "衣服・美容"],
  },
  {
    keywords: ["プレゼント", "お土産", "ご祝儀", "お年玉"],
    categoryNames: ["交際費"],
  },
];

function norm(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

function uniqueById<T extends { id: string }>(items: readonly T[]): T | undefined {
  return items.length === 1 ? items[0] : undefined;
}

function findLongestMatch<T extends { name: string }>(
  text: string,
  items: readonly T[],
): T[] {
  const candidates = items
    .map((item) => ({ item, key: norm(item.name) }))
    .filter((entry) => entry.key.length > 0 && text.includes(entry.key));
  if (!candidates.length) return [];
  const maxLen = Math.max(...candidates.map((c) => c.key.length));
  return candidates.filter((c) => c.key.length === maxLen).map((c) => c.item);
}

/** 音声認識後の文字列を確認用の候補に変換する。原文は保持しない。 */
export function watchExpenseDraft(
  input: string,
  categories: readonly Pick<Category, "id" | "name" | "type">[],
  breakdowns: readonly WatchBreakdownOption[] = [],
  stores: readonly WatchStoreOption[] = [],
): WatchDraft {
  const text = input.normalize("NFKC").trim().replace(/。$/, "").trim();
  const parts = text.match(/^([^\d]*?)([\d,]+\s*円)([^\d]*)$/);
  if (!parts || !yen.test(parts[2])) return { status: "retry" };

  const before = parts[1].trim();
  const after = parts[3].trim();
  if (before && after) return { status: "retry" };
  const hint = before || after;
  if (hint && (!label.test(hint) || uncertain.test(hint) ||
      /[零〇一二三四五六七八九十百千万億円]|マイナス|まいなす/.test(hint))) {
    return { status: "retry" };
  }

  const amount = Number(parts[2].replace(/,/g, "").slice(0, -1));
  if (!isValidTransactionAmount(amount, "")) return { status: "retry" };

  const name = before ? before.replace(/で$/, "").trim() : after;
  const normalized = norm(name);
  const expenses = categories.filter((category) => category.type === "expense");
  if (!normalized) return { status: "chooseCategory", amount };

  const storeMatch = uniqueById(findLongestMatch(normalized, stores));
  const storeId = storeMatch?.id;

  const exactCategory = uniqueById(expenses.filter((c) => norm(c.name) === normalized));
  const partialCategory = exactCategory ?? uniqueById(findLongestMatch(normalized, expenses));

  const expenseCategoryIds = new Set(expenses.map((c) => c.id));
  const validBreakdowns = breakdowns.filter((b) => expenseCategoryIds.has(b.categoryId));
  const matchedBreakdowns = findLongestMatch(normalized, validBreakdowns);

  let matchedRule: DictRule | undefined;
  let bestKeywordLen = 0;
  for (const rule of DICTIONARY_RULES) {
    for (const kw of rule.keywords) {
      const k = norm(kw);
      if (normalized.includes(k) && k.length > bestKeywordLen) {
        bestKeywordLen = k.length;
        matchedRule = rule;
      }
    }
  }

  let category = partialCategory;
  if (!category && matchedBreakdowns.length > 0) {
    const parentIds = new Set(matchedBreakdowns.map((b) => b.categoryId));
    if (parentIds.size === 1) {
      const [onlyCatId] = parentIds;
      category = expenses.find((c) => c.id === onlyCatId);
    }
  }
  if (!category && storeMatch?.categoryId) {
    category = expenses.find((c) => c.id === storeMatch.categoryId);
  }
  if (!category && matchedRule) {
    for (const candidateName of matchedRule.categoryNames) {
      const exact = uniqueById(expenses.filter((c) => norm(c.name) === norm(candidateName)));
      if (exact) {
        category = exact;
        break;
      }
    }
  }

  if (!category) {
    return storeId
      ? { status: "chooseCategory", amount, storeId }
      : { status: "chooseCategory", amount };
  }

  const catBreakdowns = validBreakdowns.filter((b) => b.categoryId === category.id);
  let breakdown = uniqueById(matchedBreakdowns.filter((b) => b.categoryId === category.id));
  if (!breakdown && matchedRule?.breakdownNames) {
    for (const candidateName of matchedRule.breakdownNames) {
      const exact = uniqueById(catBreakdowns.filter((b) => norm(b.name) === norm(candidateName)));
      if (exact) {
        breakdown = exact;
        break;
      }
    }
  }

  return {
    status: "confirm",
    amount,
    categoryId: category.id,
    ...(breakdown ? { breakdownId: breakdown.id } : {}),
    ...(storeId ? { storeId } : {}),
  };
}
