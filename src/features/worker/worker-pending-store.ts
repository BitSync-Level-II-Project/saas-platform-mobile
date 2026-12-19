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

  function updateAnswer(
    scope: PendingScope,
    task: string,
    version: string,
    clientAttemptId: string,
    fieldId: string,
    value: string | boolean,
  ) {
    const raw = read(scope, task, version);
    if (!raw) throw new Error("Missing pending attempt");
    const existing = snapshotAttempt(JSON.parse(raw) as AttemptPayload);
    if (existing.clientAttemptId !== clientAttemptId) {
      throw new Error("Recover the existing pending attempt");
    }
    if (!existing.answers.some((answer) => answer.fieldId === fieldId)) {
      throw new Error(`Missing answer for field ${fieldId}`);
    }
    const updated = snapshotAttempt({
      ...existing,
      answers: existing.answers.map((answer) =>
        answer.fieldId === fieldId ? { ...answer, value } : answer,
      ),
    });
    const body = JSON.stringify(updated);
    db.runSync(
      "UPDATE worker_pending_v1 SET body=? WHERE org=? AND worker=? AND task=? AND version=?",
      body,
      ...key(scope, task, version),
    );
    return body;
  }

  function remove(scope: PendingScope, task: string, version: string) {
    db.runSync(
      "DELETE FROM worker_pending_v1 WHERE org=? AND worker=? AND task=? AND version=?",
      ...key(scope, task, version),
    );
  }

  return { read, save, updateAnswer, remove };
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

function isUnuploadedPhoto(
  fieldId: string,
  value: unknown,
  photoFieldIds: ReadonlySet<string>,
): value is string {
  return (
    photoFieldIds.has(fieldId) &&
    typeof value === "string" &&
    value.length > 0 &&
    !value.startsWith("orgs/")
  );
}

type InFlightSubmission = {
  clientAttemptId: string;
  promise: Promise<WorkerLiveReceipt>;
};

const inFlightSubmissions = new Map<string, InFlightSubmission>();

function submissionLockKey(
  scope: PendingScope,
  taskId: string,
  templateVersionId: string,
) {
  return JSON.stringify([
    scope.organizationId,
    scope.workerId,
    taskId,
    templateVersionId,
  ]);
}

async function runPrepareAndSubmitLiveAttempt(params: {
  store: Pick<PendingStore, "read" | "save" | "updateAnswer" | "remove">;
  scope: PendingScope;
  attempt: AttemptPayload;
  photoFieldIds: ReadonlySet<string>;
  persistPhoto?: (localUri: string) => Promise<string>;
  uploadPhoto: (localUri: string) => Promise<string>;
  send: (payload: AttemptPayload) => Promise<unknown>;
  onProgress?: (attempt: AttemptPayload) => void;
  cleanupPhotos?: (uris: readonly string[]) => Promise<void>;
}): Promise<WorkerLiveReceipt> {
  const { scope, photoFieldIds } = params;
  const existingBody = params.store.read(
    scope,
    params.attempt.taskId,
    params.attempt.templateVersionId,
  );

  let workingAttempt: AttemptPayload;
  if (existingBody) {
    const existing = snapshotAttempt(JSON.parse(existingBody) as AttemptPayload);
    if (existing.clientAttemptId !== params.attempt.clientAttemptId) {
      throw new Error("Recover the existing pending attempt");
    }
    workingAttempt = existing;
  } else {
    const durableAnswers = [];
    for (const answer of params.attempt.answers) {
      if (
        params.persistPhoto &&
        isUnuploadedPhoto(answer.fieldId, answer.value, photoFieldIds)
      ) {
        const durableUri = await params.persistPhoto(answer.value);
        durableAnswers.push({ fieldId: answer.fieldId, value: durableUri });
      } else {
        durableAnswers.push(answer);
      }
    }
    const prepared = snapshotAttempt({
      ...params.attempt,
      answers: durableAnswers,
    });
    const savedBody = params.store.save(scope, prepared);
    workingAttempt = JSON.parse(savedBody) as AttemptPayload;
  }
  params.onProgress?.(workingAttempt);

  for (const answer of workingAttempt.answers) {
    if (!isUnuploadedPhoto(answer.fieldId, answer.value, photoFieldIds)) {
      continue;
    }
    const objectKey = await params.uploadPhoto(answer.value);
    const updatedBody = params.store.updateAnswer(
      scope,
      workingAttempt.taskId,
      workingAttempt.templateVersionId,
      workingAttempt.clientAttemptId,
      answer.fieldId,
      objectKey,
    );
    workingAttempt = JSON.parse(updatedBody) as AttemptPayload;
    params.onProgress?.(workingAttempt);
    if (params.cleanupPhotos) {
      try {
        await params.cleanupPhotos([answer.value]);
      } catch {
        /* Cleanup is best-effort once SQLite stores the S3 object key. */
      }
    }
  }

  return sendAndConfirmLiveAttempt({
    store: params.store,
    scope,
    attempt: workingAttempt,
    send: params.send,
  });
}

/**
 * Copies captured photos to durable storage and saves the attempt in SQLite
 * before any S3 upload starts, persisting each uploaded S3 object key as it finishes.
 * Coalesces overlapping submissions for the same attempt to avoid duplicate S3 uploads.
 */
export function prepareAndSubmitLiveAttempt(
  params: Parameters<typeof runPrepareAndSubmitLiveAttempt>[0],
): Promise<WorkerLiveReceipt> {
  const lockKey = submissionLockKey(
    params.scope,
    params.attempt.taskId,
    params.attempt.templateVersionId,
  );
  const existing = inFlightSubmissions.get(lockKey);
  if (existing) {
    if (existing.clientAttemptId !== params.attempt.clientAttemptId) {
      return Promise.reject(new Error("Recover the existing pending attempt"));
    }
    return existing.promise;
  }

  const promise = runPrepareAndSubmitLiveAttempt(params).finally(() => {
    const current = inFlightSubmissions.get(lockKey);
    if (current?.promise === promise) {
      inFlightSubmissions.delete(lockKey);
    }
  });
  inFlightSubmissions.set(lockKey, {
    clientAttemptId: params.attempt.clientAttemptId,
    promise,
  });
  return promise;
}
