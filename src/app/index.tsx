import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import {
  useWorkerSession,
  type ActiveWorkerSession,
} from "@/features/worker/WorkerSessionProvider";
import { listAssignedDemoTasks } from "@/features/worker/demo-worker-task";
import { useWorkerRecords } from "@/features/worker/use-worker-records";
import {
  fetchLiveWorkerTasks,
  type LiveWorkerTaskSummary,
} from "@/features/worker/worker-live-api";
import {
  localRecordLabel,
  workerIdentity,
  workerSlotKey,
} from "@/features/worker/worker-offline-model";

export default function MyTasksScreen() {
  const { session, signOut } = useWorkerSession();
  if (!session) return null;
  if (session.isLive && session.accessToken) {
    return (
      <LiveAssignedTasks
        session={session}
        accessToken={session.accessToken}
        signOut={signOut}
      />
    );
  }
  return <DemoAssignedTasks session={session} signOut={signOut} />;
}

function LiveAssignedTasks({
  session,
  accessToken,
  signOut,
}: {
  session: ActiveWorkerSession;
  accessToken: string;
  signOut: () => void;
}) {
  const [tasks, setTasks] = useState<LiveWorkerTaskSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);

    fetchLiveWorkerTasks(accessToken, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setTasks(items);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setTasks([]);
          setError(
            err instanceof Error
              ? err.message
              : "Could not load assigned tasks.",
          );
          setLoading(false);
        }
      });
  }, [accessToken]);

  useFocusEffect(
    useCallback(() => {
      refresh();
      return () => request.current?.abort();
    }, [refresh]),
  );

  function handleSignOut() {
    if (router.canDismiss()) router.dismissAll();
    signOut();
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "#f6f7fb" }}
      contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 16 }}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text style={{ color: "#20223d", fontSize: 24, fontWeight: "700" }}>
          Good morning, {session.displayName}
        </Text>
        <View style={{ flexDirection: "row", gap: 16 }}>
          <Pressable
            accessibilityRole="button"
            onPress={refresh}
            style={{ minHeight: 48, justifyContent: "center" }}
          >
            <Text style={{ color: "#4f46e5", fontWeight: "700" }}>Refresh</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={handleSignOut}
            style={{ minHeight: 48, justifyContent: "center" }}
          >
            <Text style={{ color: "#4f46e5", fontWeight: "700" }}>Sign out</Text>
          </Pressable>
        </View>
      </View>

      <Text style={{ color: "#59617d" }}>Live workspace · {session.workerId}</Text>
      <Text style={{ color: "#20223d", fontSize: 17, fontWeight: "700" }}>
        Assigned tasks
      </Text>

      {loading && <Text style={{ color: "#59617d" }}>Loading assigned tasks…</Text>}

      {error && (
        <View
          style={{
            gap: 10,
            padding: 16,
            borderRadius: 14,
            backgroundColor: "#fff",
            borderWidth: 1,
            borderColor: "#e1e5ef",
          }}
        >
          <Text accessibilityRole="alert" style={{ color: "#b42318" }}>
            {error}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={refresh}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={{ color: "#4f46e5", fontWeight: "700" }}>Retry</Text>
          </Pressable>
        </View>
      )}

      {!loading && !error && tasks.length === 0 && (
        <Text style={{ color: "#59617d" }}>No tasks assigned yet.</Text>
      )}

      {!loading &&
        tasks.map((task) => (
          <Link
            key={task.id}
            href={{ pathname: "/tasks/[taskId]", params: { taskId: task.id } }}
            asChild
          >
            <Pressable
              style={{
                gap: 10,
                padding: 16,
                borderRadius: 14,
                backgroundColor: "#fff",
                borderWidth: 1,
                borderColor: "#e1e5ef",
              }}
            >
              <Text style={{ color: "#20223d", fontSize: 17, fontWeight: "700" }}>
                {task.title}
              </Text>
              <Text style={{ color: "#59617d" }}>
                {task.site} · {task.location} · {task.code}
              </Text>
              <View
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: "#ecebff",
                  borderRadius: 20,
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                }}
              >
                <Text style={{ color: "#4f46e5", fontWeight: "700" }}>
                  {task.statusLabel}
                </Text>
              </View>
              <Text style={{ color: "#59617d" }}>Due {task.dueDate}</Text>
            </Pressable>
          </Link>
        ))}
    </ScrollView>
  );
}

function DemoAssignedTasks({
  session,
  signOut,
}: {
  session: ActiveWorkerSession;
  signOut: () => void;
}) {
  const { displayName, workerId } = session;
  const tasks = useMemo(() => listAssignedDemoTasks(workerId), [workerId]);
  const { records, retryLoad } = useWorkerRecords(tasks);

  function handleSignOut() {
    if (router.canDismiss()) router.dismissAll();
    signOut();
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "#f6f7fb" }}
      contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 16 }}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text style={{ color: "#20223d", fontSize: 24, fontWeight: "700" }}>
          Good morning, {displayName}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={handleSignOut}
          style={{ minHeight: 48, justifyContent: "center" }}
        >
          <Text style={{ color: "#4f46e5", fontWeight: "700" }}>Sign out</Text>
        </Pressable>
      </View>
      <Text style={{ color: "#59617d" }}>Demo workspace</Text>
      <Text style={{ color: "#20223d", fontSize: 17, fontWeight: "700" }}>
        Assigned tasks
      </Text>

      {tasks.length === 0 && (
        <Text style={{ color: "#59617d" }}>No tasks assigned.</Text>
      )}
      {tasks.map((task) => (
        <Link
          key={task.id}
          href={{ pathname: "/tasks/[taskId]", params: { taskId: task.id } }}
          asChild
        >
          <Pressable
            style={{
              gap: 10,
              padding: 16,
              borderRadius: 14,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "#e1e5ef",
            }}
          >
            <Text style={{ color: "#20223d", fontSize: 17, fontWeight: "700" }}>
              {task.title}
            </Text>
            <Text style={{ color: "#59617d" }}>
              {task.location} · {task.code}
            </Text>
            <View
              style={{
                alignSelf: "flex-start",
                backgroundColor: "#ecebff",
                borderRadius: 20,
                paddingHorizontal: 12,
                paddingVertical: 5,
              }}
            >
              <Text style={{ color: "#4f46e5", fontWeight: "700" }}>
                {task.status}
              </Text>
            </View>
            <Text style={{ color: "#59617d" }}>{task.dueLabel}</Text>
            {localRecordLabel(records[workerSlotKey(workerIdentity(task))]) && (
              <Text style={{ color: "#59617d", fontSize: 13, fontWeight: "600" }}>
                {localRecordLabel(records[workerSlotKey(workerIdentity(task))])}
              </Text>
            )}
          </Pressable>
        </Link>
      ))}
      {Object.values(records).some(
        (read) => read.kind === "invalid" || read.kind === "unavailable",
      ) && (
        <Pressable
          accessibilityRole="button"
          onPress={retryLoad}
          style={{ minHeight: 48, justifyContent: "center" }}
        >
          <Text style={{ color: "#4f46e5", fontWeight: "700" }}>
            Retry load saved records
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
