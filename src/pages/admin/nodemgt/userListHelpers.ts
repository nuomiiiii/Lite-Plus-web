const DAY_MS = 86_400_000;

export function userSortKey(row?: { sort_index?: number | string | null } | null): number {
  const raw = row?.sort_index;
  if (raw == null || raw === "") return Number.POSITIVE_INFINITY;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : Number.POSITIVE_INFINITY;
}

export function sortUsersByOrder<
  T extends { sort_index?: number | string | null; created_at?: string; id?: string },
>(rows: readonly T[]): T[] {
  return rows.slice().sort(
    (a, b) =>
      userSortKey(a) - userSortKey(b) ||
      String(a?.created_at || "").localeCompare(String(b?.created_at || "")) ||
      String(a?.id || "").localeCompare(String(b?.id || "")),
  );
}

export function sortSubscriptionsByUsers<
  T extends { user_id?: string; created_at?: string; id?: string },
>(subs: readonly T[], orderedUsers: readonly { id?: string }[]): T[] {
  const order = new Map<string, number>();
  orderedUsers.forEach((user, index) => {
    const id = String(user?.id || "").trim();
    if (id && !order.has(id)) order.set(id, index);
  });
  return subs.slice().sort((a, b) => {
    const ia = order.get(String(a?.user_id || "").trim()) ?? Number.POSITIVE_INFINITY;
    const ib = order.get(String(b?.user_id || "").trim()) ?? Number.POSITIVE_INFINITY;
    if (ia !== ib) return ia - ib;
    return (
      String(a?.created_at || "").localeCompare(String(b?.created_at || "")) ||
      String(a?.id || "").localeCompare(String(b?.id || ""))
    );
  });
}

export function applyReorderedUserIDs<T extends { id?: string; sort_index?: number }>(
  users: readonly T[],
  orderedIDs: readonly string[],
): T[] {
  const rank = new Map<string, number>();
  orderedIDs.forEach((id, index) => {
    const trimmed = String(id || "").trim();
    if (trimmed && !rank.has(trimmed)) rank.set(trimmed, index + 1);
  });
  return users.map((user) => {
    const next = rank.get(String(user?.id || "").trim());
    return next != null ? { ...user, sort_index: next } : user;
  });
}

const DECIMAL_MULTIPLIER_RE = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

export function parseTrafficMultiplierInput(raw: string): { ok: true; value: number } | { ok: false } {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { ok: true, value: 1 };
  if (!DECIMAL_MULTIPLIER_RE.test(trimmed)) return { ok: false };
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false };
  const rounded = Math.round(n * 100) / 100;
  if (n > 0 && rounded === 0) return { ok: false };
  return { ok: true, value: rounded === 0 ? 0 : rounded };
}

export function normalizeTrafficMultiplierValue(raw: unknown): number {
  if (raw == null || typeof raw === "boolean") return 1;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || !DECIMAL_MULTIPLIER_RE.test(trimmed)) return 1;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 1;
  if (n > 100) return 100;
  const rounded = Math.round(n * 100) / 100;
  if (n > 0 && rounded === 0) return 0.01;
  return rounded === 0 ? 0 : rounded;
}

export function formatTrafficMultiplier(raw: unknown): string {
  const value = normalizeTrafficMultiplierValue(raw);
  const text = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
  return `${text}x`;
}

export type RemainingDaysState =
  | { kind: "none" }
  | { kind: "expired" }
  | { kind: "less_than_one" }
  | { kind: "days"; days: number };

export function remainingDaysInfo(expiresAt: unknown, nowMs = Date.now()): RemainingDaysState {
  if (!expiresAt) return { kind: "none" };
  const ts = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(String(expiresAt));
  if (!Number.isFinite(ts)) return { kind: "none" };
  const diff = ts - nowMs;
  if (diff <= 0) return { kind: "expired" };
  if (diff < DAY_MS) return { kind: "less_than_one" };
  return { kind: "days", days: Math.floor(diff / DAY_MS) };
}
