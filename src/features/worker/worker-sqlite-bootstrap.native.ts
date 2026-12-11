import { getLiveApiBaseUrl } from "./worker-live-api";
import { initializeWorkerSQLite as initializeOfflineStore } from "./worker-offline-store.native";
import { openNativeWorkerPendingStore } from "./worker-pending.native";

export async function initializeWorkerSQLite() {
  if (getLiveApiBaseUrl()) return;
  try {
    await initializeOfflineStore();
    openNativeWorkerPendingStore();
  } catch {
    // Native SQLite is unavailable in this runtime; live API mode does not require it.
  }
}
