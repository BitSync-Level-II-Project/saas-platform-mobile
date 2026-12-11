import { initializeWorkerSQLite as initializeOfflineStore } from "./worker-offline-store.native";
import { openNativeWorkerPendingStore } from "./worker-pending.native";

export async function initializeWorkerSQLite() {
  await initializeOfflineStore();
  openNativeWorkerPendingStore();
}
