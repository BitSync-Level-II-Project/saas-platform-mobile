import { Directory, File, Paths } from "expo-file-system";
import { openDatabaseSync } from "expo-sqlite";
import { openPendingStore, type PendingStore } from "./worker-pending-store";

let cachedStore: PendingStore | undefined;

function livePhotoDirectory() {
  return new Directory(Paths.document, "worker-live-pending");
}

function uniquePhotoId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function openNativeWorkerPendingStore(): PendingStore {
  if (!cachedStore) {
    cachedStore = openPendingStore(openDatabaseSync("worker-live-pending.db"));
  }
  return cachedStore;
}

export function getWorkerPendingStore(): PendingStore {
  return openNativeWorkerPendingStore();
}

export async function persistLivePhoto(uri: string): Promise<string> {
  if (!uri || uri.startsWith("orgs/")) return uri;
  const directory = livePhotoDirectory();
  if (uri.startsWith(directory.uri)) {
    if (!new File(uri).exists) {
      throw new Error("The photo is no longer available. Please retake it.");
    }
    return uri;
  }
  const source = new File(uri);
  if (!source.exists) {
    throw new Error("The photo is no longer available. Please retake it.");
  }
  await directory.create({ idempotent: true, intermediates: true });
  const destination = new File(directory, `live-${uniquePhotoId()}.jpg`);
  await source.copy(destination);
  if (!destination.exists) {
    throw new Error("Could not keep the photo on this device.");
  }
  return destination.uri;
}

export async function cleanupLivePhotos(
  uris: readonly string[],
): Promise<void> {
  const directoryUri = livePhotoDirectory().uri;
  for (const uri of uris) {
    if (!uri.startsWith(directoryUri)) continue;
    try {
      const file = new File(uri);
      if (file.exists) await file.delete();
    } catch {
      /* Best-effort cleanup after SQLite records the S3 object key. */
    }
  }
}
