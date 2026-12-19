import type { WorkerField } from "./demo-worker-task.ts";

export type WorkerTaskStatus =
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "IN_REVIEW"
  | "COMPLETE";

type GetJson = (path: string, signal?: AbortSignal) => Promise<unknown>;
type JsonObject = Record<string, unknown>;

function readObject(value: unknown): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Invalid worker API response.");
  }
  return value as JsonObject;
}

function readText(row: JsonObject, key: string, allowEmpty = false): string {
  const value = row[key];
  if (typeof value !== "string" || (!allowEmpty && !value.trim())) {
    throw new Error(`Invalid worker API field: ${key}.`);
  }
  return value;
}

function readStatus(value: unknown): WorkerTaskStatus {
  if (
    value === "ASSIGNED" ||
    value === "IN_PROGRESS" ||
    value === "IN_REVIEW" ||
    value === "COMPLETE"
  ) {
    return value;
  }
  throw new Error("Unknown task status.");
}

function readSite(row: JsonObject): string {
  const site = row.site;
  if (typeof site === "string" && site.trim()) {
    return site;
  }
  const warehouse = row.warehouse;
  if (typeof warehouse === "string" && warehouse.trim()) {
    return warehouse;
  }
  throw new Error("Invalid worker API field: site.");
}

function readTaskSummary(value: unknown) {
  const row = readObject(value);
  const site = readSite(row);
  return {
    id: readText(row, "id"),
    code: readText(row, "code"),
    title: readText(row, "title"),
    status: readStatus(row.status),
    site,
    warehouse: site,
    location: readText(row, "location"),
    dueDate: readText(row, "dueDate"),
  };
}

function readField(value: unknown): WorkerField {
  const row = readObject(value);
  const { type, required, options } = row;

  if (
    type !== "short-text" &&
    type !== "long-text" &&
    type !== "number" &&
    type !== "yes-no" &&
    type !== "barcode" &&
    type !== "dropdown" &&
    type !== "photo"
  ) {
    throw new Error(
      "This form contains a field the mobile app cannot display yet.",
    );
  }

  if (typeof required !== "boolean") {
    throw new Error("Invalid form field requirement.");
  }

  const field: WorkerField = {
    id: readText(row, "id"),
    label: readText(row, "label"),
    type,
    required,
  };

  if (type === "dropdown") {
    if (!Array.isArray(options) || options.length === 0) {
      throw new Error("Dropdown options are missing.");
    }
    field.options = options.map((option: unknown) => {
      if (typeof option !== "string" || !option.trim()) {
        throw new Error("Invalid dropdown option.");
      }
      return option;
    });
  }

  return field;
}

export function readWorkerTaskDetail(value: unknown, requestedTaskId: string) {
  const row = readObject(value);
  const task = readTaskSummary(row);
  const form = readObject(row.form);
  const templateVersionId = readText(row, "templateVersionId");
  const versionId = readText(form, "versionId");
  const { version } = form;
  const { evidencePolicy } = row;

  if (task.id !== requestedTaskId) {
    throw new Error("The API returned a different task.");
  }
  if (versionId !== templateVersionId) {
    throw new Error("The form does not match the task's pinned version.");
  }
  if (
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1 ||
    !Array.isArray(form.fields)
  ) {
    throw new Error("Invalid published form.");
  }
  if (evidencePolicy !== "optional" && evidencePolicy !== "required") {
    throw new Error("Unknown photo requirement.");
  }

  const fields = form.fields.map(readField);
  if (new Set(fields.map((field) => field.id)).size !== fields.length) {
    throw new Error("The published form contains duplicate field IDs.");
  }

  return {
    ...task,
    supervisorName: readText(row, "supervisorName"),
    instructions: readText(row, "instructions", true),
    templateVersionId,
    evidencePolicy,
    form: { versionId, version, name: readText(form, "name"), fields },
  };
}

export function createWorkerTaskApi(getJson: GetJson) {
  const path = "/api/v1/worker/tasks";

  return {
    async list(signal?: AbortSignal) {
      const response = readObject(await getJson(path, signal));
      if (!Array.isArray(response.items)) {
        throw new Error("The assigned-task list is missing.");
      }
      return response.items.map(readTaskSummary);
    },

    async detail(taskId: string, signal?: AbortSignal) {
      const response = await getJson(
        `${path}/${encodeURIComponent(taskId)}`,
        signal,
      );
      return readWorkerTaskDetail(response, taskId);
    },
  };
}
