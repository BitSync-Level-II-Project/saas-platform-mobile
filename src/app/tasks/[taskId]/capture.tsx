import { useLocalSearchParams } from "expo-router";
import { Text } from "react-native";

import { TaskUnavailable } from "@/features/worker/TaskUnavailable";
import WorkerFormScreen from "@/features/worker/WorkerFormScreen";
import { useWorkerSession } from "@/features/worker/WorkerSessionProvider";
import { findAssignedDemoTask } from "@/features/worker/demo-worker-task";

export default function TaskCaptureRoute() {
  const { taskId } = useLocalSearchParams();
  const { session } = useWorkerSession();
  if (!session) return null;

  const task = findAssignedDemoTask(session.workerId, taskId);
  if (!task) return <TaskUnavailable />;
  if (task.form.versionId !== task.templateVersionId) {
    return <Text style={{ padding: 20 }}>The task form is unavailable.</Text>;
  }

  return <WorkerFormScreen key={JSON.stringify([task.id, task.templateVersionId])} task={task} />;
}
