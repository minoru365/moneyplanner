// Siri からの発話を JS メモリ上だけで一時保持する。永続化しない。
export const SIRI_PENDING_TTL_MS = 90_000;

export type PendingSiriExpense = {
  id: number;
  text: string;
  householdId: string;
  receivedAt: number;
};

type Listener = (pending: PendingSiriExpense | null) => void;

let seq = 0;
let current: PendingSiriExpense | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) {
    listener(current);
  }
}

function expireIfStale(now: number): void {
  if (current && now - current.receivedAt > SIRI_PENDING_TTL_MS) {
    current = null;
    emit();
  }
}

export function setPendingSiriExpense(
  text: string,
  householdId: string,
  now = Date.now(),
): void {
  const trimmed = text.trim();
  if (!trimmed || !householdId) return;
  current = { id: ++seq, text: trimmed, householdId, receivedAt: now };
  emit();
}

export function getPendingSiriExpense(
  householdId?: string | null,
  now = Date.now(),
): PendingSiriExpense | null {
  expireIfStale(now);
  if (!current) return null;
  if (householdId !== undefined && current.householdId !== householdId) {
    return null;
  }
  return current;
}

export function consumePendingSiriExpense(
  householdId: string,
  now = Date.now(),
): PendingSiriExpense | null {
  expireIfStale(now);
  if (!current || current.householdId !== householdId) return null;
  const item = current;
  current = null;
  emit();
  return item;
}

export function clearPendingSiriExpense(): void {
  if (!current) return;
  current = null;
  emit();
}

export function subscribePendingSiriExpense(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
