import type { IconSymbolName } from "@/components/ui/IconSymbol";

export type CategoryIconOption = {
  name: IconSymbolName;
  label: string;
};

export type CategoryIconGroup = {
  id: string;
  label: string;
  icons: readonly CategoryIconOption[];
};

export const CATEGORY_ICON_GROUPS: readonly CategoryIconGroup[] = [
  {
    id: "food",
    label: "食事",
    icons: [
      { name: "fork.knife", label: "食事" },
      { name: "cart.fill", label: "スーパー" },
      { name: "cup.and.saucer.fill", label: "カフェ" },
      { name: "wineglass.fill", label: "外食・飲み会" },
      { name: "takeoutbag.and.cup.and.straw.fill", label: "テイクアウト" },
      { name: "birthday.cake.fill", label: "スイーツ" },
    ],
  },
  {
    id: "living",
    label: "暮らし",
    icons: [
      { name: "house.fill", label: "住まい" },
      { name: "bolt.fill", label: "電気・光熱" },
      { name: "flame.fill", label: "ガス" },
      { name: "drop.fill", label: "水道" },
      { name: "wifi", label: "通信" },
      { name: "iphone", label: "スマホ" },
    ],
  },
  {
    id: "shopping",
    label: "買物",
    icons: [
      { name: "bag.fill", label: "買物" },
      { name: "basket.fill", label: "日用品" },
      { name: "tshirt.fill", label: "衣服" },
      { name: "scissors", label: "美容" },
      { name: "gift.fill", label: "交際・ギフト" },
      { name: "sofa.fill", label: "家具・家電" },
    ],
  },
  {
    id: "transport",
    label: "移動",
    icons: [
      { name: "tram.fill", label: "電車" },
      { name: "car.fill", label: "クルマ" },
      { name: "fuelpump.fill", label: "ガソリン" },
      { name: "bus.fill", label: "バス" },
      { name: "airplane", label: "旅行" },
    ],
  },
  {
    id: "hobby",
    label: "趣味・健康",
    icons: [
      { name: "gamecontroller.fill", label: "エンタメ" },
      { name: "film.fill", label: "映画・動画" },
      { name: "music.note", label: "音楽" },
      { name: "book.fill", label: "本・学び" },
      { name: "cross.case.fill", label: "医療・保険" },
      { name: "figure.run", label: "運動・健康" },
      { name: "pawprint.fill", label: "ペット" },
    ],
  },
  {
    id: "money",
    label: "お金・他",
    icons: [
      { name: "yensign.circle.fill", label: "給与・お金" },
      { name: "banknote.fill", label: "賞与・臨時" },
      { name: "chart.line.uptrend.xyaxis", label: "配当・投資" },
      { name: "briefcase.fill", label: "仕事・副業" },
      { name: "doc.text.fill", label: "税金・手続き" },
      { name: "star.fill", label: "その他" },
    ],
  },
] as const;

export const ALL_CATEGORY_ICON_OPTIONS: readonly CategoryIconOption[] =
  CATEGORY_ICON_GROUPS.flatMap((group) => group.icons);

const VALID_CATEGORY_ICON_SET = new Set<string>(
  ALL_CATEGORY_ICON_OPTIONS.map((item) => item.name),
);

export type CategoryIconName =
  (typeof ALL_CATEGORY_ICON_OPTIONS)[number]["name"];

export const DEFAULT_CATEGORY_ICON_BY_NAME: Record<string, CategoryIconName> = {
  食費: "fork.knife",
  外食: "cup.and.saucer.fill",
  日用品: "basket.fill",
  日用雑貨: "basket.fill",
  "水道・光熱": "bolt.fill",
  光熱費: "bolt.fill",
  住まい: "house.fill",
  住居費: "house.fill",
  通信: "wifi",
  "医療・保険": "cross.case.fill",
  クルマ: "car.fill",
  交通: "tram.fill",
  交通費: "tram.fill",
  "美容・衣服": "tshirt.fill",
  エンタメ: "gamecontroller.fill",
  "趣味・娯楽": "gamecontroller.fill",
  交際費: "gift.fill",
  税金: "doc.text.fill",
  小遣い: "yensign.circle.fill",
  "教育・教養": "book.fill",
  大型出費: "sofa.fill",
  その他: "star.fill",
  給与所得: "yensign.circle.fill",
  賞与: "banknote.fill",
  臨時収入: "banknote.fill",
  配当金: "chart.line.uptrend.xyaxis",
  その他収入: "briefcase.fill",
};

export function isCategoryIconName(value: unknown): value is CategoryIconName {
  return typeof value === "string" && VALID_CATEGORY_ICON_SET.has(value);
}

/**
 * カテゴリの表示アイコンを解決する。
 * - `icon === ""` はユーザーが明示的に「色ドットのみ」を選択した扱いとして null を返す
 * - 有効なアイコン名ならそのまま返す
 * - 未設定（null/undefined）の既存データや過去取引は、既知のカテゴリ名ならデフォルトアイコンへフォールバックする
 */
export function resolveCategoryIcon(
  icon: string | null | undefined,
  categoryName?: string | null,
): CategoryIconName | null {
  if (icon === "") return null;
  if (isCategoryIconName(icon)) return icon;
  const trimmed = categoryName?.trim();
  if (trimmed && trimmed in DEFAULT_CATEGORY_ICON_BY_NAME) {
    return DEFAULT_CATEGORY_ICON_BY_NAME[trimmed];
  }
  return null;
}

export function findCategoryIconGroupId(
  icon: string | null | undefined,
): string {
  if (isCategoryIconName(icon)) {
    const found = CATEGORY_ICON_GROUPS.find((g) =>
      g.icons.some((item) => item.name === icon),
    );
    if (found) return found.id;
  }
  return CATEGORY_ICON_GROUPS[0].id;
}
