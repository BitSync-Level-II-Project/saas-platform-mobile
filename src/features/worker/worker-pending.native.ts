import { openDatabaseSync } from "expo-sqlite";
import { openPendingStore, type PendingStore } from "./worker-pending-store";

let cachedStore: PendingStore | undefined;

export function openNativeWorkerPendingStore(): PendingStore {
  if (!cachedStore) {
    cachedStore = openPendingStore(openDatabaseSync("worker-live-pending.db"));
  }
  return cachedStore;
}

export function getWorkerPendingStore(): PendingStore {
  return openNativeWorkerPendingStore();
}
