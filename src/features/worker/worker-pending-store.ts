import type { SQLiteDatabase } from "expo-sqlite";
import {
  readWorkerLiveReceipt,
  type WorkerLiveReceipt,
} from "./worker-live-receipt.ts";
import {
  snapshotAttempt,
  type AttemptPayload,
} from "./worker-offline-model.ts";

type Database = Pick<SQLiteDatabase, "execSync" | "runSync" | "getFirstSync">;
export type PendingScope = { organizationId: string; workerId: string };
export type PendingStore = ReturnType<typeof openPendingStore>;

export function openPendingStore(db: Database) {
  db.execSync(`CREATE TABLE IF NOT EXISTS worker_pending_v1 (
    org TEXT NOT NULL, worker TEXT NOT NULL, task TEXT NOT NULL,
    version TEXT NOT NULL, body TEXT NOT NULL,
    PRIMARY KEY (org, worker, task, version)
  )`);

  function key(scope: PendingScope, task: string, version: string) {
    const parts = [scope.organizationId, scope.workerId, task, version];
    if (parts.some((part) => !part?.trim()))
      throw new Error("Missing worker context");
    return parts;
  }

  function read(scope: PendingScope, task: string, version: string) {
    const row = db.getFirstSync<{ body: string }>(
      "SELECT body FROM worker_pending_v1 WHERE org=? AND worker=? AND task=? AND version=?",
      ...key(scope, task, version),
    );
    return row?.body ?? null;
  }

  function save(scope: PendingScope, attempt: AttemptPayload) {
    const { taskId, templateVersionId } = attempt;
    const body = JSON.stringify(snapshotAttempt(attempt));
    db.runSync(
      `INSERT INTO worker_pending_v1 (org, worker, task, version, body)
       VALUES (?, ?, ?, ?, ?) ON CONFLICT (org, worker, task, version) DO NOTHING`,
      ...key(scope, taskId, templateVersionId),
      body,
    );
    const saved = read(scope, taskId, templateVersionId);
    if (saved !== body) throw new Error("Recover the existing pending attempt");
    return saved;
  }

  function remove(scope: PendingScope, task: string, version: string) {
    db.runSync(
      "DELETE FROM worker_pending_v1 WHERE org=? AND worker=? AND task=? AND version=?",
      ...key(scope, task, version),
    );
  }

  return { read, save, remove };
}

export async function sendAndConfirmLiveAttempt(params: {
  store: Pick<PendingStore, "read" | "save" | "remove">;
  scope: PendingScope;
  attempt: AttemptPayload;
  send: (payload: AttemptPayload) => Promise<unknown>;
}): Promise<WorkerLiveReceipt> {
  const savedBody = params.store.save(params.scope, params.attempt);
  const pendingPayload = JSON.parse(savedBody) as AttemptPayload;
  const rawReceipt = await params.send(pendingPayload);
  const receipt = readWorkerLiveReceipt(rawReceipt, pendingPayload);
  params.store.remove(
    params.scope,
    pendingPayload.taskId,
    pendingPayload.templateVersionId,
  );
  return receipt;
}
