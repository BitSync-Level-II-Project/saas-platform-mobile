import { Directory, File, Paths } from "expo-file-system";
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import Storage from "expo-sqlite/kv-store";
import { mediaQueueSql } from "./worker-media.schema";

function randomUUID(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

import {
  createWorkerOfflineStore,
  isEvidenceBasename,
  type LocalEvidence,
  type WorkerOfflineStore,
} from "./worker-offline-model";

let mediaQueueReady: Promise<void> | undefined;
let mediaQueueDatabase: SQLiteDatabase | undefined;

function prepareMediaQueue(): Promise<void> {
  if (mediaQueueDatabase) return Promise.resolve();

  if (!mediaQueueReady) {
    mediaQueueReady = (async () => {
      // Let Expo initialize the existing key-value table first.
      await Storage.getItem("worker-media-init-probe");

      // This is the default kv-store database in expo-sqlite 58.0.18.
      const db = await openDatabaseAsync("ExpoSQLiteStorage");
      await db.execAsync(mediaQueueSql);
      mediaQueueDatabase = db;
    })().catch((error: unknown) => {
      mediaQueueReady = undefined;
      throw error;
    });
  }

  return mediaQueueReady;
}

export async function initializeWorkerSQLite() {
  await prepareMediaQueue();
}

const storageWithMediaQueue = {
  async getItem(key: string) {
    await prepareMediaQueue();
    return Storage.getItem(key);
  },

  async setItem(key: string, value: string) {
    await prepareMediaQueue();
    await Storage.setItem(key, value);
  },

  async removeItem(key: string) {
    await prepareMediaQueue();
    await Storage.removeItem(key);
  },
};
function evidenceDirectory() {
  return new Directory(Paths.document, "worker-demo-evidence");
}
function evidenceFile(evidence: LocalEvidence) {
  if (!isEvidenceBasename(evidence.fileName))
    throw new Error("Invalid evidence filename.");
  return new File(evidenceDirectory(), evidence.fileName);
}

export const workerOfflineStore: WorkerOfflineStore = createWorkerOfflineStore({
  storage: storageWithMediaQueue,
  randomUUID,
  files: {
    async copyTemporary(uri) {
      const source = new File(uri);
      if (!source.exists)
        throw new Error("The photo is no longer available. Please retake it.");
      const directory = evidenceDirectory();
      await directory.create({ idempotent: true, intermediates: true });
      const evidence = { fileName: `evidence-${randomUUID()}.jpg` };
      const destination = evidenceFile(evidence);
      if (destination.exists)
        throw new Error(
          "Could not prepare a unique photo file. Please try again.",
        );
      try {
        await source.copy(destination);
        if (!destination.exists)
          throw new Error("Could not keep the photo on this device.");
      } catch (error) {
        // This unique destination has never been committed to a record.
        try {
          if (destination.exists) await destination.delete();
        } catch {
          /* Leave orphan. */
        }
        throw error;
      }
      return evidence;
    },
    async resolve(evidence) {
      const file = evidenceFile(evidence);
      return file.exists ? file.uri : null;
    },
    async temporaryAvailable(uri) {
      return new File(uri).exists;
    },
    async remove(evidence) {
      const file = evidenceFile(evidence);
      if (file.exists) await file.delete();
    },
  },
});
