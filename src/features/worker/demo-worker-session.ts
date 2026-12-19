export const DEMO_WORKER_ID = "demo-worker-kavindu";

export type DemoWorkerSession = Readonly<{
  workerId: typeof DEMO_WORKER_ID;
  displayName: string;
}>;

type WorkerMode = {
  development: boolean;
  workerMode?: string;
  applicationId?: string | null;
};

// Only the separate Android demo package may use fixtures without a dev server.
export function isStandaloneDemo(applicationId?: string | null) {
  return applicationId === "com.anonymous.saasplatformmobile.demo";
}

export function workerApiUrl(applicationId: string | null, value?: string) {
  if (isStandaloneDemo(applicationId)) return null;
  const raw = value?.trim();
  if (!raw) return null;
  const trimmed = raw.replace(/\/+$/, "");
  return trimmed.endsWith("/api/v1") ? trimmed : `${trimmed}/api/v1`;
}

export function isWorkerDemoEnabled({ development, workerMode, applicationId }: WorkerMode) {
  if (isStandaloneDemo(applicationId)) return true;
  return development && (workerMode === undefined || workerMode === "demo");
}

export function signInDemoWorker(
  email: string,
  password: string,
  mode: WorkerMode,
): DemoWorkerSession | null {
  if (!isWorkerDemoEnabled(mode)) return null;
  if (email.trim().toLowerCase() !== "kavindu@example.test" || password !== "WorkerDemo42!") return null;

  return { workerId: DEMO_WORKER_ID, displayName: "Kavindu" };
}
