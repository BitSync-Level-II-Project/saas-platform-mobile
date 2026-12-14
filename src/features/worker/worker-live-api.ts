import { Platform } from "react-native";

import type { WorkerField } from "./demo-worker-task";
import {
  readWorkerLiveReceipt,
  type WorkerLiveReceipt,
} from "./worker-live-receipt";
import type { WorkerAnswer } from "./worker-offline-model";
import { createWorkerTaskApi, type WorkerTaskStatus } from "./worker-task-api";

export type LiveWorkerTaskSummary = {
  id: string;
  code: string;
  title: string;
  status: WorkerTaskStatus;
  statusLabel: string;
  site: string;
  location: string;
  dueDate: string;
};

export type LiveWorkerTaskDetail = {
  id: string;
  code: string;
  title: string;
  status: WorkerTaskStatus;
  statusLabel: string;
  site: string;
  warehouse: string;
  location: string;
  dueLabel: string;
  supervisorName: string;
  instructions: string;
  templateVersionId: string;
  evidencePolicy: "optional" | "required";
  form: {
    versionId: string;
    version: number;
    details: { name: string };
    fields: WorkerField[];
  };
};

export type LiveSubmissionReceipt = WorkerLiveReceipt;

const STATUS_LABELS: Record<WorkerTaskStatus, string> = {
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  COMPLETE: "Complete",
};

export function getLiveApiBaseUrl(): string | null {
  const raw = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!raw) return null;
  const trimmed = raw.replace(/\/+$/, "");
  return trimmed.endsWith("/api/v1") ? trimmed : `${trimmed}/api/v1`;
}

function getErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && "message" in payload) {
    const message = (payload as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
    if (Array.isArray(message)) {
      const joined = message
        .filter((item): item is string => typeof item === "string")
        .join(" ");
      if (joined) return joined;
    }
  }
  return fallback;
}

async function fetchJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<unknown> {
  const base = getLiveApiBaseUrl();
  if (!base) {
    throw new Error("EXPO_PUBLIC_API_URL is not configured.");
  }

  const relativePath = path.startsWith("/api/v1")
    ? path.slice("/api/v1".length)
    : path;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${base}${relativePath}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error(
      "Cannot connect to the API. Check EXPO_PUBLIC_API_URL and that the backend is running.",
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      getErrorMessage(payload, `Request failed (HTTP ${response.status}).`),
    );
  }
  return payload;
}

export async function loginLiveWorker(email: string, password: string) {
  const payload = await fetchJson("/auth/login", {
    method: "POST",
    body: { email: email.trim(), password },
  });

  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid login response.");
  }
  const data = payload as {
    accessToken?: unknown;
    user?: { id?: unknown; name?: unknown; organizationId?: unknown };
  };
  if (
    typeof data.accessToken !== "string" ||
    !data.accessToken ||
    typeof data.user?.id !== "string" ||
    !data.user.id ||
    typeof data.user?.organizationId !== "string" ||
    !data.user.organizationId
  ) {
    throw new Error("Invalid login response.");
  }

  return {
    workerId: data.user.id,
    organizationId: data.user.organizationId,
    displayName:
      typeof data.user.name === "string" && data.user.name.trim()
        ? data.user.name
        : data.user.id,
    accessToken: data.accessToken,
  };
}

export async function fetchLiveWorkerTasks(
  accessToken: string,
  signal?: AbortSignal,
): Promise<LiveWorkerTaskSummary[]> {
  const api = createWorkerTaskApi((path, s) =>
    fetchJson(path, { token: accessToken, signal: s }),
  );
  const items = await api.list(signal);
  return items.map((task) => ({
    id: task.id,
    code: task.code,
    title: task.title,
    status: task.status,
    statusLabel: STATUS_LABELS[task.status],
    site: task.site,
    location: task.location,
    dueDate: task.dueDate,
  }));
}

export async function fetchLiveWorkerTaskDetail(
  accessToken: string,
  taskId: string,
  signal?: AbortSignal,
): Promise<LiveWorkerTaskDetail> {
  const api = createWorkerTaskApi((path, s) =>
    fetchJson(path, { token: accessToken, signal: s }),
  );
  const detail = await api.detail(taskId, signal);
  return {
    id: detail.id,
    code: detail.code,
    title: detail.title,
    status: detail.status,
    statusLabel: STATUS_LABELS[detail.status],
    site: detail.site,
    warehouse: detail.site,
    location: detail.location,
    dueLabel: detail.dueDate,
    supervisorName: detail.supervisorName,
    instructions: detail.instructions,
    templateVersionId: detail.templateVersionId,
    evidencePolicy: detail.evidencePolicy === "required" ? "required" : "optional",
    form: {
      versionId: detail.form.versionId,
      version: detail.form.version,
      details: { name: detail.form.name },
      fields: detail.form.fields,
    },
  };
}

export async function uploadLiveWorkerPhoto(
  accessToken: string,
  taskId: string,
  localUri: string,
): Promise<string> {
  const presign = (await fetchJson("/media/presign", {
    method: "POST",
    token: accessToken,
    body: { taskId, contentType: "image/jpeg" },
  })) as { uploadUrl?: unknown; objectKey?: unknown };

  if (
    typeof presign?.uploadUrl !== "string" ||
    typeof presign?.objectKey !== "string" ||
    !presign.uploadUrl ||
    !presign.objectKey
  ) {
    throw new Error("Invalid photo upload URL response.");
  }

  if (Platform.OS !== "web") {
    const { File, UploadTask, UploadType } = await import("expo-file-system");
    const file = new File(localUri);
    if (!file.exists) {
      throw new Error("Photo file could not be read. Please retake the photo.");
    }
    const uploadTask = new UploadTask(file, presign.uploadUrl, {
      httpMethod: "PUT",
      uploadType: UploadType.BINARY_CONTENT,
      headers: { "Content-Type": "image/jpeg" },
    });
    const result = await uploadTask.uploadAsync();
    if (result.status < 200 || result.status >= 300) {
      throw new Error(`Photo upload to S3 failed (HTTP ${result.status}).`);
    }
    return presign.objectKey;
  }

  const fileResponse = await fetch(localUri);
  if (!fileResponse.ok) {
    throw new Error("Photo file could not be read. Please retake the photo.");
  }
  const blob = await fileResponse.blob();

  const uploadResponse = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: blob,
  });

  if (!uploadResponse.ok) {
    throw new Error(`Photo upload to S3 failed (HTTP ${uploadResponse.status}).`);
  }

  return presign.objectKey;
}

export async function submitLiveWorkerAttempt(
  accessToken: string,
  payload: {
    taskId: string;
    templateVersionId: string;
    clientAttemptId: string;
    answers: readonly WorkerAnswer[];
  },
): Promise<LiveSubmissionReceipt> {
  const response = await fetchJson("/submissions", {
    method: "POST",
    token: accessToken,
    body: payload,
  });

  return readWorkerLiveReceipt(response, payload);
}
