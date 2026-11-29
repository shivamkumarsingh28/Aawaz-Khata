import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  backoffMs,
  enqueueEntry,
  loadOutbox,
  markOutboxAttempt,
  removeFromOutbox,
} from "../src/offline/outbox";
import type { CreateEntryInput } from "../src/api/client";

function payload(key: string): CreateEntryInput {
  return {
    idempotencyKey: key,
    customerId: "c1",
    type: "udhaar",
    amount: 50,
    items: [],
    clientCreatedAt: new Date().toISOString(),
  };
}

describe("outbox", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  test("enqueue keeps FIFO order and dedupes same key", async () => {
    await enqueueEntry(payload("k1"));
    await enqueueEntry(payload("k2"));
    await enqueueEntry(payload("k1"));
    const items = await loadOutbox();
    expect(items.map((i) => i.key)).toEqual(["k1", "k2"]);
  });

  test("remove drops only the synced key", async () => {
    await enqueueEntry(payload("k1"));
    await enqueueEntry(payload("k2"));
    await removeFromOutbox("k1");
    expect((await loadOutbox()).map((i) => i.key)).toEqual(["k2"]);
  });

  test("attempt counter grows; backoff capped", async () => {
    await enqueueEntry(payload("k1"));
    await markOutboxAttempt("k1", "timeout");
    await markOutboxAttempt("k1", "timeout");
    const [item] = await loadOutbox();
    expect(item?.attempts).toBe(2);
    expect(backoffMs(0)).toBe(1000);
    expect(backoffMs(10)).toBe(30_000);
  });
});
