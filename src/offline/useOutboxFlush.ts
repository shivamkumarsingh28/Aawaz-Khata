import NetInfo from "@react-native-community/netinfo";
import { useEffect } from "react";

import { createEntry } from "../api/client";
import { ApiError } from "../api/errors";
import {
  backoffMs,
  loadOutbox,
  markOutboxAttempt,
  removeFromOutbox,
} from "./outbox";

/**
 * Flush the offline outbox in FIFO order whenever connectivity returns.
 * Each entry keeps its original idempotencyKey, so a retried POST that the
 * server already stored returns 409 -> treated as success (no duplicates).
 */
export function useOutboxFlush(onChange?: () => void) {
  useEffect(() => {
    let cancelled = false;
    let flushing = false;

    async function flush() {
      if (flushing || cancelled) return;
      flushing = true;
      try {
        let items = await loadOutbox();
        for (const item of items) {
          if (cancelled) break;
          try {
            await createEntry(item.payload);
            items = await removeFromOutbox(item.key);
            onChange?.();
          } catch (e) {
            if (e instanceof ApiError && e.code === "DUPLICATE") {
              items = await removeFromOutbox(item.key);
              onChange?.();
              continue;
            }
            const msg = e instanceof Error ? e.message : "sync failed";
            items = await markOutboxAttempt(item.key, msg);
            onChange?.();
            await new Promise((r) => setTimeout(r, backoffMs(item.attempts)));
            if (e instanceof ApiError && (e.code === "NETWORK" || e.code === "TIMEOUT")) break;
          }
        }
      } finally {
        flushing = false;
      }
    }

    const unsub = NetInfo.addEventListener((s) => {
      if (s.isConnected && s.isInternetReachable !== false) void flush();
    });
    void flush();
    return () => {
      cancelled = true;
      unsub();
    };
  }, [onChange]);
}
