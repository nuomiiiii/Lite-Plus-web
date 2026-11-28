import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useOptionalAccount } from "@/contexts/AccountContext";
import { useRPC2Call } from "@/contexts/RPC2Context";
import type { LiveDataResponse } from "@/types/LiveData";
import { nodeOnlineState } from "@/utils/adminNodeOnlineState";
import { mergeLatestStatus } from "@/utils/liveData";

export { nodeOnlineState };

export const ADMIN_NODE_LIVE_INTERVAL_MS = 5000;

type AdminNodeLiveDataValue = {
  liveData: LiveDataResponse | null;
  onlineSet: ReadonlySet<string>;
  available: boolean;
  subscribe: () => () => void;
  subscribeOnlineOnly: () => () => void;
};

const EMPTY_ONLINE_SET: ReadonlySet<string> = new Set<string>();

function sameOnlineSet(
  previous: ReadonlySet<string>,
  online: readonly string[],
): boolean {
  if (previous.size !== online.length) return false;
  for (let i = 0; i < online.length; i += 1) {
    if (!previous.has(online[i])) return false;
  }
  return true;
}

const AdminNodeLiveDataContext = createContext<AdminNodeLiveDataValue | null>(
  null,
);

let cachedLiveData: LiveDataResponse | null = null;
let cachedAvailable = false;

export function clearAdminNodeLiveDataCache(): void {
  cachedLiveData = null;
  cachedAvailable = false;
}

export function isUnauthorizedLiveDataError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /\b401\b|unauthorized|unauthenticated|not logged in/i.test(message);
}

function AdminNodeLiveDataPoller({ children }: { children: ReactNode }) {
  const { call } = useRPC2Call();
  const accountContext = useOptionalAccount();
  const loggedOut =
    accountContext?.account !== undefined &&
    accountContext.account !== null &&
    !accountContext.account.logged_in;
  const [liveData, setLiveData] = useState<LiveDataResponse | null>(() =>
    loggedOut ? null : cachedLiveData,
  );
  const [available, setAvailable] = useState(() =>
    loggedOut ? false : cachedAvailable,
  );
  const [hasSubscribers, setHasSubscribers] = useState(false);
  const [needsFullMetrics, setNeedsFullMetrics] = useState(false);
  const fullSubscribersRef = useRef(0);
  const onlineOnlySubscribersRef = useRef(0);
  const liveDataRef = useRef<LiveDataResponse | null>(
    loggedOut ? null : cachedLiveData,
  );

  useEffect(() => {
    if (!loggedOut) return;
    clearAdminNodeLiveDataCache();
    liveDataRef.current = null;
    setLiveData(null);
    setAvailable(false);
  }, [loggedOut]);

  const syncSubscriberFlags = useCallback(() => {
    setHasSubscribers(
      fullSubscribersRef.current + onlineOnlySubscribersRef.current > 0,
    );
    setNeedsFullMetrics(fullSubscribersRef.current > 0);
  }, []);

  const subscribe = useCallback(() => {
    fullSubscribersRef.current += 1;
    syncSubscriberFlags();
    return () => {
      fullSubscribersRef.current = Math.max(0, fullSubscribersRef.current - 1);
      syncSubscriberFlags();
    };
  }, [syncSubscriberFlags]);

  const subscribeOnlineOnly = useCallback(() => {
    onlineOnlySubscribersRef.current += 1;
    syncSubscriberFlags();
    return () => {
      onlineOnlySubscribersRef.current = Math.max(
        0,
        onlineOnlySubscribersRef.current - 1,
      );
      syncSubscriberFlags();
    };
  }, [syncSubscriberFlags]);

  useEffect(() => {
    if (!hasSubscribers) return;
    if (loggedOut) return;

    let timer: number | undefined;
    let stopped = false;
    let running = false;

    const clearTimer = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (!stopped && !document.hidden) {
        timer = window.setTimeout(fetchLatest, ADMIN_NODE_LIVE_INTERVAL_MS);
      }
    };

    const fetchLatest = async () => {
      if (running || stopped || document.hidden) return;
      running = true;
      let unauthorized = false;
      try {
        let next: LiveDataResponse;
        if (needsFullMetrics) {
          const result = await call<
            { compact: true },
            Record<string, unknown>
          >("common:getNodesLatestStatus", { compact: true });
          if (stopped) return;
          next = mergeLatestStatus(result, liveDataRef.current);
        } else {
          const result = await call<
            { online_only: true },
            { online?: unknown }
          >("common:getNodesLatestStatus", { online_only: true });
          if (stopped) return;
          const nextOnline = Array.isArray(result?.online)
            ? result.online.filter((id): id is string => typeof id === "string")
            : [];
          const prev = liveDataRef.current;
          const prevOnline = prev?.data.online ?? [];
          const unchanged =
            prev !== null &&
            prevOnline.length === nextOnline.length &&
            nextOnline.every((id, index) => id === prevOnline[index]);
          next = unchanged
            ? prev
            : {
                data: {
                  online: nextOnline,
                  data: prev?.data.data ?? {},
                },
                status: "ok",
              };
        }
        if (next !== liveDataRef.current) {
          liveDataRef.current = next;
          cachedLiveData = next;
          setLiveData(next);
        }
        cachedAvailable = true;
        setAvailable(true);
      } catch (error) {
        if (isUnauthorizedLiveDataError(error)) {
          unauthorized = true;
          clearAdminNodeLiveDataCache();
          liveDataRef.current = null;
          if (!stopped) {
            setLiveData(null);
            setAvailable(false);
          }
        } else if (!stopped && !liveDataRef.current) {
          setAvailable(false);
        }
      } finally {
        running = false;
        if (!unauthorized) {
          scheduleNext();
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimer();
      } else if (!running) {
        void fetchLatest();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    if (!document.hidden) void fetchLatest();

    return () => {
      stopped = true;
      clearTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [call, hasSubscribers, loggedOut, needsFullMetrics]);

  const onlineSetRef = useRef<ReadonlySet<string>>(
    loggedOut
      ? EMPTY_ONLINE_SET
      : cachedLiveData?.data.online?.length
        ? new Set(cachedLiveData.data.online)
        : EMPTY_ONLINE_SET,
  );
  const onlineSet = useMemo(() => {
    const list = liveData?.data.online;
    if (!list || list.length === 0) {
      onlineSetRef.current = EMPTY_ONLINE_SET;
      return EMPTY_ONLINE_SET;
    }
    if (sameOnlineSet(onlineSetRef.current, list)) {
      return onlineSetRef.current;
    }
    const next = new Set(list);
    onlineSetRef.current = next;
    return next;
  }, [liveData]);

  const value = useMemo(
    () => ({ liveData, onlineSet, available, subscribe, subscribeOnlineOnly }),
    [liveData, onlineSet, available, subscribe, subscribeOnlineOnly],
  );

  return createElement(
    AdminNodeLiveDataContext.Provider,
    { value },
    children,
  );
}

export function AdminNodeLiveDataProvider({
  children,
}: {
  children: ReactNode;
}) {
  const existing = useContext(AdminNodeLiveDataContext);
  if (existing) return children;
  return createElement(AdminNodeLiveDataPoller, null, children);
}

export function useAdminNodeLiveData() {
  const context = useContext(AdminNodeLiveDataContext);
  if (!context) {
    throw new Error(
      "useAdminNodeLiveData must be used within AdminNodeLiveDataProvider",
    );
  }
  const { subscribe, liveData, onlineSet, available } = context;
  useEffect(() => subscribe(), [subscribe]);
  return { liveData, onlineSet, available };
}

export function useAdminNodeOnlineStatus() {
  const context = useContext(AdminNodeLiveDataContext);
  if (!context) {
    throw new Error(
      "useAdminNodeOnlineStatus must be used within AdminNodeLiveDataProvider",
    );
  }
  const { subscribeOnlineOnly, onlineSet, available } = context;
  useEffect(() => subscribeOnlineOnly(), [subscribeOnlineOnly]);
  return { onlineSet, available };
}
