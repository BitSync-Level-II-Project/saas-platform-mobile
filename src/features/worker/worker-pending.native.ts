import { openDatabaseSync } from "expo-sqlite";
import { openPendingStore } from "./worker-pending-store";

export function openNativeWorkerPendingStore() {
  return openPendingStore(openDatabaseSync("worker-live-pending.db"));
}
