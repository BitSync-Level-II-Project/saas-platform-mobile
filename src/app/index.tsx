import { Link, router } from "expo-router";
import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useWorkerSession } from "@/features/worker/WorkerSessionProvider";
import { listAssignedDemoTasks } from "@/features/worker/demo-worker-task";
import type { DemoWorkerSession } from "@/features/worker/demo-worker-session";
import { localRecordLabel, workerIdentity, workerSlotKey } from "@/features/worker/worker-offline-model";
import { useWorkerRecords } from "@/features/worker/use-worker-records";

export default function MyTasksScreen() {
  const { session, signOut } = useWorkerSession();
  return session && <AssignedTasks session={session} signOut={signOut} />;
}

function AssignedTasks({ session, signOut }: { session: DemoWorkerSession; signOut: () => void }) {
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
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ color: "#20223d", fontSize: 24, fontWeight: "700" }}>
          Good morning, {displayName}
        </Text>
        <Pressable accessibilityRole="button" onPress={handleSignOut} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text style={{ color: "#4f46e5", fontWeight: "700" }}>Sign out</Text>
        </Pressable>
      </View>
      <Text style={{ color: "#59617d" }}>Demo workspace</Text>
      <Text style={{ color: "#20223d", fontSize: 17, fontWeight: "700" }}>
        Assigned tasks
      </Text>

      {tasks.length === 0 && <Text style={{ color: "#59617d" }}>No tasks assigned.</Text>}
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
      {Object.values(records).some((read) => read.kind === "invalid" || read.kind === "unavailable") && (
        <Pressable accessibilityRole="button" onPress={retryLoad} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text style={{ color: "#4f46e5", fontWeight: "700" }}>Retry load saved records</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
