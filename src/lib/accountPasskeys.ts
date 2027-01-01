export type AccountPasskeySummary = {
  id: string;
  name: string;
  created_at?: string;
  aaguid?: string;
};

const windowsHelloAAGUIDs = new Set([
  "08987058-cadc-4b81-b6e1-30de50dcbe96",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2",
]);

export function isWindowsHelloPasskey(aaguid?: string) {
  return windowsHelloAAGUIDs.has((aaguid || "").trim().toLowerCase());
}

let accountPasskeysSnapshot: AccountPasskeySummary[] | null = null;
let accountPasskeysPending: Promise<AccountPasskeySummary[]> | null = null;
let snapshotVersion = 0;
let snapshotCommitVersion = 0;

export function readPasskeyList(body: unknown): AccountPasskeySummary[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data)) {
    return (body as { data: AccountPasskeySummary[] }).data;
  }
  return [];
}

export function getAccountPasskeySnapshot(): AccountPasskeySummary[] | null {
  return accountPasskeysSnapshot;
}

export function clearAccountPasskeysSnapshot(): void {
  snapshotVersion += 1;
  snapshotCommitVersion = snapshotVersion;
  accountPasskeysSnapshot = null;
  accountPasskeysPending = null;
}

export function rememberAccountPasskeys(
  items: AccountPasskeySummary[],
): AccountPasskeySummary[] {
  const list = Array.isArray(items) ? items : [];
  snapshotVersion += 1;
  snapshotCommitVersion = snapshotVersion;
  accountPasskeysSnapshot = list;
  accountPasskeysPending = null;
  return list;
}

async function fetchAccountPasskeys(version: number): Promise<AccountPasskeySummary[]> {
  const response = await fetch("/api/admin/account/passkeys", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const list = readPasskeyList(await response.json());
  if (version === snapshotVersion) {
    accountPasskeysSnapshot = list;
    snapshotCommitVersion = version;
    return list;
  }
  while (true) {
    if (snapshotCommitVersion > version) {
      return accountPasskeysSnapshot !== null
        ? accountPasskeysSnapshot
        : (accountPasskeysPending ?? []);
    }
    const pending = accountPasskeysPending;
    if (!pending) {
      accountPasskeysSnapshot = list;
      snapshotCommitVersion = version;
      return list;
    }
    try {
      return await pending;
    } catch {
      if (accountPasskeysPending === pending) {
        accountPasskeysPending = null;
      }
    }
  }
}

export async function prefetchAccountPasskeys(
  force = false,
): Promise<AccountPasskeySummary[]> {
  if (!force && accountPasskeysSnapshot) return accountPasskeysSnapshot;
  if (!force && accountPasskeysPending) return accountPasskeysPending;
  const version = ++snapshotVersion;
  const request = fetchAccountPasskeys(version).finally(() => {
    if (accountPasskeysPending === request) {
      accountPasskeysPending = null;
    }
  });
  accountPasskeysPending = request;
  return request;
}
