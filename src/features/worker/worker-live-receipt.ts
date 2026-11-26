import type { AttemptPayload } from "./worker-offline-model.ts";

type WorkerTaskStatus = "ASSIGNED" | "IN_PROGRESS" | "IN_REVIEW" | "COMPLETE";

export type WorkerLiveReceipt = Readonly<{
  submissionId: string;
  attemptId: string;
  clientAttemptId: string;
  taskId: string;
  templateVersionId: string;
  taskStatus: WorkerTaskStatus;
}>;

type AttemptIdentity = Pick<
  AttemptPayload,
  "clientAttemptId" | "taskId" | "templateVersionId"
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isTaskStatus(value: unknown): value is WorkerTaskStatus {
  return (
    value === "ASSIGNED" ||
    value === "IN_PROGRESS" ||
    value === "IN_REVIEW" ||
    value === "COMPLETE"
  );
}

export function readWorkerLiveReceipt(
  value: unknown,
  pending: AttemptIdentity,
): WorkerLiveReceipt {
  if (!isRecord(value)) {
    throw new Error("Invalid submission receipt.");
  }

  const {
    submissionId,
    attemptId,
    clientAttemptId,
    taskId,
    templateVersionId,
    taskStatus,
  } = value;

  if (!isNonEmptyString(submissionId) || !isNonEmptyString(attemptId)) {
    throw new Error("Submission receipt is missing a submission or attempt ID.");
  }

  if (
    clientAttemptId !== pending.clientAttemptId ||
    taskId !== pending.taskId ||
    templateVersionId !== pending.templateVersionId
  ) {
    throw new Error("Submission receipt does not match the pending attempt.");
  }

  if (!isTaskStatus(taskStatus)) {
    throw new Error("Submission receipt contains an unknown task status.");
  }

  return {
    submissionId,
    attemptId,
    clientAttemptId,
    taskId,
    templateVersionId,
    taskStatus,
  };
}
