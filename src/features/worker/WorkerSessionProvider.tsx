import { createContext, useContext, useState, type ReactNode } from "react";

import { isWorkerDemoEnabled, signInDemoWorker, type DemoWorkerSession } from "./demo-worker-session";

const mode = { development: __DEV__, workerMode: process.env.EXPO_PUBLIC_WORKER_MODE };

type WorkerSessionContext = {
  session: DemoWorkerSession | null;
  demoEnabled: boolean;
  signIn: (email: string, password: string) => boolean;
  signOut: () => void;
};

const WorkerSession = createContext<WorkerSessionContext | null>(null);

export function WorkerSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<DemoWorkerSession | null>(null);

  function signIn(email: string, password: string) {
    const next = signInDemoWorker(email, password, mode);
    if (!next) return false;
    setSession(next);
    return true;
  }

  return (
    <WorkerSession.Provider value={{
      session,
      demoEnabled: isWorkerDemoEnabled(mode),
      signIn,
      signOut: () => setSession(null),
    }}>
      {children}
    </WorkerSession.Provider>
  );
}

export function useWorkerSession() {
  const context = useContext(WorkerSession);
  if (!context) throw new Error("WorkerSessionProvider is required.");
  return context;
}
