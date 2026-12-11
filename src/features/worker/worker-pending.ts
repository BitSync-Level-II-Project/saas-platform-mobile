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
  remove(scope, task, version) {
    memoryRows.delete(makeKey(scope, task, version));
  },
};

export function getWorkerPendingStore(): PendingStore {
  return memoryPendingStore;
}
