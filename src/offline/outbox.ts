import AsyncStorage from "@react-native-async-storage/async-storage";

import type { CreateEntryInput } from "../api/client";

export type OutboxItem = {
  key: string;
  payload: CreateEntryInput;
  attempts: number;
  lastError: string | null;
  enqueuedAt: string;
};

const STORAGE_KEY = "aawazkhata.outbox.v1";

export async function loadOutbox(): Promise<OutboxItem[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OutboxItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveOutbox(items: OutboxItem[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export async function enqueueEntry(payload: CreateEntryInput): Promise<OutboxItem[]> {
  const items = await loadOutbox();
  if (items.some((i) => i.key === payload.idempotencyKey)) return items;
  const next: OutboxItem[] = [
    ...items,
    {
      key: payload.idempotencyKey,
      payload,
      attempts: 0,
      lastError: null,
      enqueuedAt: new Date().toISOString(),
    },
  ];
  await saveOutbox(next);
  return next;
}

export async function removeFromOutbox(key: string): Promise<OutboxItem[]> {
  const items = await loadOutbox();
  const next = items.filter((i) => i.key !== key);
  await saveOutbox(next);
  return next;
}

export async function markOutboxAttempt(
  key: string,
  error: string,
): Promise<OutboxItem[]> {
  const items = await loadOutbox();
  const next = items.map((i) =>
    i.key === key
      ? { ...i, attempts: i.attempts + 1, lastError: error }
      : i,
  );
  await saveOutbox(next);
  return next;
}

export async function clearOutbox(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}

export function backoffMs(attempts: number): number {
  return Math.min(1000 * 2 ** attempts, 30_000);
}
