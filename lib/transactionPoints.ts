export const MAX_POINTS = 99_999_999;

export function isValidPoints(type: string, value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_POINTS &&
    (value === 0 || type === "expense")
  );
}

// 旧データ、旧クライアントが収入に変更した取引、不正な保存値は集計しない。
export function readPoints(type: string, value: unknown): number {
  return isValidPoints(type, value) ? value : 0;
}

export function pointsForWrite(type: string, value: unknown = 0): number {
  if (!isValidPoints(type, value)) throw new Error("使用ポイントが不正です");
  return value;
}

// 旧形式のまま保存できる取引にはキーを追加しない。
export function createPointFields(type: string, value?: number) {
  const points = pointsForWrite(type, value);
  return points ? { points } : {};
}

// 同じ種別の未変更値は送らない。種別変更時は旧版が残した値を引き継がない。
export function pointUpdate(type: string, value?: number, previousType = type) {
  if (value === undefined && previousType === type) return {};
  return { points: pointsForWrite(type, value) };
}

export function sumPoints(
  rows: readonly { type: string; date: string; points?: number }[],
  period = "",
): number {
  return rows.reduce(
    (sum, row) =>
      row.date.startsWith(period)
        ? sum + readPoints(row.type, row.points)
        : sum,
    0,
  );
}
