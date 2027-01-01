import { useEffect, useState } from "react";

import {
  getAccountPasskeySnapshot,
  prefetchAccountPasskeys,
} from "@/lib/accountPasskeys";

export function usePasskeyAvailable(enabled = true, fallback = false): boolean {
  const [available, setAvailable] = useState<boolean>(() => {
    if (!enabled) return false;
    const cached = getAccountPasskeySnapshot();
    return cached ? cached.length > 0 : fallback;
  });

  useEffect(() => {
    if (!enabled) {
      setAvailable(false);
      return;
    }
    let cancelled = false;
    const cached = getAccountPasskeySnapshot();
    if (cached) {
      setAvailable(cached.length > 0);
    }
    void prefetchAccountPasskeys(true)
      .then((items) => {
        if (!cancelled) setAvailable(items.length > 0);
      })
      .catch(() => {
        if (!cancelled) {
          const latest = getAccountPasskeySnapshot();
          setAvailable(latest ? latest.length > 0 : fallback);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, fallback]);

  return available;
}
