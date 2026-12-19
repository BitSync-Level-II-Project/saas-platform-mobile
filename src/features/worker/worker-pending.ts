import {
  snapshotAttempt,
  type AttemptPayload,
} from "./worker-offline-model";
import type { PendingScope, PendingStore } from "./worker-pending-store";

const memoryRows = new Map<string, string>();

function makeKey(scope: PendingScope, task: string, version: string) {
  return JSON.stringify([scope.organizationId, scope.workerId, task, version]);
}

const memoryPendingStore: PendingStore = {
  read(scope, task, version) {
    return memoryRows.get(makeKey(scope, task, version)) ?? null;
  },
  save(scope, attempt: AttemptPayload) {
    const k = makeKey(scope, attempt.taskId, attempt.templateVersionId);
    const body = JSON.stringify(snapshotAttempt(attempt));
    const existing = memoryRows.get(k);
    if (existing !== undefined && existing !== body) {
      throw new Error("Recover the existing pending attempt");
    }
    memoryRows.set(k, body);
    return body;
  },
  updateAnswer(scope, task, version, clientAttemptId, fieldId, value) {
    const k = makeKey(scope, task, version);
    const raw = memoryRows.get(k);
    if (!raw) throw new Error("Missing pending attempt");
    const existing = snapshotAttempt(JSON.parse(raw) as AttemptPayload);
    if (existing.clientAttemptId !== clientAttemptId) {
      throw new Error("Recover the existing pending attempt");
    }
    if (!existing.answers.some((answer) => answer.fieldId === fieldId)) {
      throw new Error(`Missing answer for field ${fieldId}`);
    }
    const body = JSON.stringify(
      snapshotAttempt({
        ...existing,
        answers: existing.answers.map((answer) =>
          answer.fieldId === fieldId ? { ...answer, value } : answer,
        ),
      }),
    );
    memoryRows.set(k, body);
    return body;
  },
  remove(scope, task, version) {
    memoryRows.delete(makeKey(scope, task, version));
  },
};

export function getWorkerPendingStore(): PendingStore {
  return memoryPendingStore;
}

export async function persistLivePhoto(uri: string): Promise<string> {
  return uri;
}

export async function cleanupLivePhotos(
  _uris: readonly string[],
): Promise<void> {}
