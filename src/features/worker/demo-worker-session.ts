export const DEMO_WORKER_ID = "demo-worker-kavindu";

export type DemoWorkerSession = Readonly<{
  workerId: typeof DEMO_WORKER_ID;
  displayName: string;
}>;

type WorkerMode = { development: boolean; workerMode?: string };

export function isWorkerDemoEnabled({ development, workerMode }: WorkerMode) {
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
