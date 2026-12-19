import { applicationId } from "expo-application";
import { createContext, useContext, useState, type ReactNode } from "react";

import { isWorkerDemoEnabled, signInDemoWorker } from "./demo-worker-session";
import { getLiveApiBaseUrl, loginLiveWorker } from "./worker-live-api";

const mode = {
  applicationId,
  development: __DEV__,
  workerMode: process.env.EXPO_PUBLIC_WORKER_MODE,
};

export type ActiveWorkerSession = Readonly<{
  workerId: string;
  organizationId: string;
  displayName: string;
  accessToken: string | null;
  isLive: boolean;
}>;

export type SignInResult = { ok: true } | { ok: false; error: string };

type WorkerSessionContext = {
  session: ActiveWorkerSession | null;
  demoEnabled: boolean;
  liveMode: boolean;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => void;
};

const WorkerSession = createContext<WorkerSessionContext | null>(null);

export function WorkerSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<ActiveWorkerSession | null>(null);
  const liveMode = Boolean(getLiveApiBaseUrl());
  const demoEnabled = liveMode || isWorkerDemoEnabled(mode);

  async function signIn(email: string, password: string): Promise<SignInResult> {
    if (liveMode) {
      try {
        const live = await loginLiveWorker(email, password);
        setSession({
          workerId: live.workerId,
          organizationId: live.organizationId,
          displayName: live.displayName,
          accessToken: live.accessToken,
          isLive: true,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Email or password is incorrect.",
        };
      }
    }

    const next = signInDemoWorker(email, password, mode);
    if (!next) {
      return { ok: false, error: "Email or password is incorrect." };
    }
    setSession({
      workerId: next.workerId,
      organizationId: "demo-org",
      displayName: next.displayName,
      accessToken: null,
      isLive: false,
    });
    return { ok: true };
  }

  return (
    <WorkerSession.Provider
      value={{
        session,
        demoEnabled,
        liveMode,
        signIn,
        signOut: () => setSession(null),
      }}
    >
      {children}
    </WorkerSession.Provider>
  );
}

export function useWorkerSession() {
  const context = useContext(WorkerSession);
  if (!context) throw new Error("WorkerSessionProvider is required.");
  return context;
}
