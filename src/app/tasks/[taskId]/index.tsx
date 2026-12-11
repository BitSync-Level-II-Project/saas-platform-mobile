import { Link, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { TaskUnavailable } from "@/features/worker/TaskUnavailable";
import { useWorkerSession } from "@/features/worker/WorkerSessionProvider";
import {
  findAssignedDemoTask,
  type WorkerTask,
} from "@/features/worker/demo-worker-task";
import { useWorkerRecords } from "@/features/worker/use-worker-records";
import {
  fetchLiveWorkerTaskDetail,
  type LiveWorkerTaskDetail,
} from "@/features/worker/worker-live-api";
import { getWorkerPendingStore } from "@/features/worker/worker-pending";
import {
  localRecordLabel,
  workerIdentity,
  workerSlotKey,
} from "@/features/worker/worker-offline-model";

export default function TaskDetailsScreen() {
  const { taskId } = useLocalSearchParams();
  const { session } = useWorkerSession();
  if (!session) return null;

  const id = Array.isArray(taskId) ? taskId[0] : taskId;
  if (session.isLive && session.accessToken) {
    if (!id) return <TaskUnavailable />;
    return (
      <LiveTaskDetails
        taskId={id}
        accessToken={session.accessToken}
        organizationId={session.organizationId}
        workerId={session.workerId}
      />
    );
  }

  const task = findAssignedDemoTask(session.workerId, taskId);
  return task ? <DemoTaskDetails task={task} /> : <TaskUnavailable />;
}

function LiveTaskDetails({
  taskId,
  accessToken,
  organizationId,
  workerId,
}: {
  taskId: string;
  accessToken: string;
  organizationId: string;
  workerId: string;
}) {
  const [task, setTask] = useState<LiveWorkerTaskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      setLoading(true);
      setError(null);

      fetchLiveWorkerTaskDetail(accessToken, taskId, controller.signal)
        .then((detail) => {
          if (!controller.signal.aborted) {
            setTask(detail);
            setError(null);
            setLoading(false);
          }
        })
        .catch((err: unknown) => {
          if (!controller.signal.aborted) {
            setTask(null);
            setError(
              err instanceof Error ? err.message : "Task unavailable.",
            );
            setLoading(false);
          }
        });

      return () => controller.abort();
    }, [accessToken, taskId]),
  );

  if (loading) {
    return (
      <View style={styles.content}>
        <Text style={styles.muted}>Loading task details…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>Unable to open task</Text>
          <Text accessibilityRole="alert" style={styles.muted}>
            {error}
          </Text>
        </View>
      </View>
    );
  }

  if (!task) {
    return <TaskUnavailable />;
  }

  let hasPending = false;
  try {
    hasPending = Boolean(
      getWorkerPendingStore().read(
        { organizationId, workerId },
        task.id,
        task.templateVersionId,
      ),
    );
  } catch {
    hasPending = false;
  }
  const canCapture =
    hasPending || task.status === "ASSIGNED" || task.status === "IN_PROGRESS";

  const details = [
    ["Site / location", `${task.site} · ${task.location}`],
    ["Due", task.dueLabel],
    ["Template", `${task.form.details.name} · v${task.form.version}`],
    ["Supervisor", task.supervisorName],
  ];

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{task.title}</Text>
      <Text style={styles.badge}>
        {task.code} · {task.statusLabel}
      </Text>
      <Text style={styles.muted}>Live workspace</Text>

      <View style={styles.card}>
        {details.map(([label, value]) => (
          <View key={label} style={{ gap: 4 }}>
            <Text style={styles.muted}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        ))}
      </View>

      {task.instructions ? (
        <Text style={styles.muted}>{task.instructions}</Text>
      ) : null}

      {canCapture ? (
        <Link
          href={{
            pathname: "/tasks/[taskId]/capture",
            params: { taskId: task.id },
          }}
          asChild
        >
          <Pressable style={styles.button}>
            <Text style={styles.buttonText}>
              {hasPending ? "Retry pending submission" : "Start capture"}
            </Text>
          </Pressable>
        </Link>
      ) : (
        <View style={styles.card}>
          <Text style={styles.value}>
            This task has already been submitted ({task.statusLabel}).
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

function DemoTaskDetails({ task }: { task: WorkerTask }) {
  const tasks = useMemo(() => [task], [task]);
  const { records, retryLoad } = useWorkerRecords(tasks);
  const read = records[workerSlotKey(workerIdentity(task))];
  const phase = read?.kind === "found" ? read.slot.phase : null;
  const actionLabel =
    phase === "draft"
      ? "Resume draft"
      : phase === "pending-demo"
        ? "Retry demo"
        : phase === "confirmed-demo"
          ? "View demo receipt"
          : "Start capture";

  const details = [
    ["Site / location", `${task.warehouse} · ${task.location}`],
    ["Due", task.dueLabel],
    ["Template", `${task.form.details.name} · v${task.form.version}`],
    ["Supervisor", task.supervisorName],
  ];

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{task.title}</Text>
      <Text style={styles.badge}>{task.status}</Text>
      <Text style={styles.muted}>
        Demo workspace · {localRecordLabel(read) ?? "No saved record"}
      </Text>
      {(read?.kind === "invalid" || read?.kind === "unavailable") && (
        <View style={styles.card}>
          <Text accessibilityRole="alert" style={styles.muted}>
            {read.message}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retryLoad}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Retry load</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.card}>
        {details.map(([label, value]) => (
          <View key={label} style={{ gap: 4 }}>
            <Text style={styles.muted}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.muted}>{task.instructions}</Text>

      <Link
        href={{
          pathname: "/tasks/[taskId]/capture",
          params: { taskId: task.id },
        }}
        asChild
      >
        <Pressable style={styles.button}>
          <Text style={styles.buttonText}>
            {!read
              ? "Loading saved record…"
              : read.kind === "invalid" || read.kind === "unavailable"
                ? "View saved record issue"
                : actionLabel}
          </Text>
        </Pressable>
      </Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f6f7fb" },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  title: { fontSize: 24, fontWeight: "700", color: "#20223d" },
  badge: {
    alignSelf: "flex-start",
    color: "#4f46e5",
    backgroundColor: "#ecebff",
    fontWeight: "700",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  card: {
    backgroundColor: "#fff",
    borderColor: "#e1e5ef",
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 18,
  },
  muted: { color: "#59617d", lineHeight: 20 },
  value: { color: "#20223d", fontSize: 16, fontWeight: "600" },
  button: {
    minHeight: 48,
    backgroundColor: "#4f46e5",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { color: "#fff", fontWeight: "700" },
});
