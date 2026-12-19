import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { LiveWorkerCaptureForm } from "@/features/worker/LiveWorkerCaptureForm";
import { TaskUnavailable } from "@/features/worker/TaskUnavailable";
import WorkerFormScreen from "@/features/worker/WorkerFormScreen";
import { useWorkerSession } from "@/features/worker/WorkerSessionProvider";
import { findAssignedDemoTask } from "@/features/worker/demo-worker-task";
import {
  fetchLiveWorkerTaskDetail,
  type LiveWorkerTaskDetail,
} from "@/features/worker/worker-live-api";

export default function TaskCaptureRoute() {
  const { taskId } = useLocalSearchParams();
  const { session } = useWorkerSession();
  if (!session) return null;

  const id = Array.isArray(taskId) ? taskId[0] : taskId;
  if (session.isLive && session.accessToken) {
    if (!id) return <TaskUnavailable />;
    return (
      <LiveCaptureLoader
        key={JSON.stringify([session.organizationId, session.workerId, id])}
        taskId={id}
        accessToken={session.accessToken}
        organizationId={session.organizationId}
        workerId={session.workerId}
      />
    );
  }

  const task = findAssignedDemoTask(session.workerId, taskId);
  if (!task) return <TaskUnavailable />;
  if (task.form.versionId !== task.templateVersionId) {
    return <Text style={{ padding: 20 }}>The task form is unavailable.</Text>;
  }

  return (
    <WorkerFormScreen
      key={JSON.stringify([task.id, task.templateVersionId])}
      task={task}
    />
  );
}

function LiveCaptureLoader({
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

  useEffect(() => {
    const controller = new AbortController();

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
            err instanceof Error ? err.message : "The task form is unavailable.",
          );
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [accessToken, taskId]);

  if (loading) {
    return (
      <View style={{ padding: 20 }}>
        <Text>Loading form…</Text>
      </View>
    );
  }

  if (error || !task) {
    return (
      <View style={{ padding: 20 }}>
        <Text>{error ?? "The task form is unavailable."}</Text>
      </View>
    );
  }

  return (
    <LiveWorkerCaptureForm
      key={JSON.stringify([task.id, task.templateVersionId])}
      task={task}
      accessToken={accessToken}
      organizationId={organizationId}
      workerId={workerId}
    />
  );
}
