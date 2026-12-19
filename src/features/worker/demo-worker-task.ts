import { DEMO_WORKER_ID } from "./demo-worker-session.ts";

export type WorkerField = {
  id: string;
  label: string;
  required: boolean;
  type:
    | "short-text"
    | "long-text"
    | "number"
    | "yes-no"
    | "barcode"
    | "dropdown"
    | "photo";
  options?: string[];
};

export type WorkerTask = {
  id: string;
  code: string;
  title: string;
  status: "Assigned" | "In progress";
  warehouse: string;
  location: string;
  dueLabel: string;
  supervisorName: string;
  instructions: string;
  templateVersionId: string;
  evidencePolicy: "optional" | "required";
  form: {
    versionId: string;
    version: number;
    details: { name: string };
    fields: WorkerField[];
  };
};

const equipmentVersion = "11111111-1111-4111-8111-111111111111";
const loadingBayVersion = "22222222-2222-4222-8222-222222222222";

type WorkerAssignment = WorkerTask & { readonly assignedWorkerId: string };

// Both legacy SQLite slots belong to this worker. Keep their task and version IDs.
export const demoWorkerTasks: readonly (WorkerTask & { readonly assignedWorkerId: typeof DEMO_WORKER_ID })[] = [
  {
    id: "equipment-check",
    assignedWorkerId: DEMO_WORKER_ID,
    code: "TSK-1042",
    title: "Morning equipment check",
    status: "Assigned",
    warehouse: "Colombo",
    location: "Machine room",
    dueLabel: "Today, 11:00",
    supervisorName: "Malith Senanayake",
    instructions: "Read the equipment display and record the condition.",
    templateVersionId: equipmentVersion,
    evidencePolicy: "optional",
    form: {
      versionId: equipmentVersion,
      version: 3,
      details: { name: "Equipment inspection" },
      fields: [
        {
          id: "equipment-code",
          label: "Equipment code",
          type: "barcode",
          required: true,
        },
        {
          id: "condition",
          label: "Condition",
          type: "dropdown",
          required: true,
          options: ["Good", "Needs attention"],
        },
        {
          id: "temperature",
          label: "Temperature (°C)",
          type: "number",
          required: true,
        },
        { id: "note", label: "Note", type: "short-text", required: false },
      ],
    },
  },
  {
    id: "loading-bay",
    assignedWorkerId: DEMO_WORKER_ID,
    code: "TSK-1041",
    title: "Loading bay inspection",
    status: "In progress",
    warehouse: "Colombo",
    location: "Loading bay",
    dueLabel: "Today, 14:00",
    supervisorName: "Malith Senanayake",
    instructions: "Check that the loading bay entrance is clear.",
    templateVersionId: loadingBayVersion,
    evidencePolicy: "required",
    form: {
      versionId: loadingBayVersion,
      version: 1,
      details: { name: "Loading bay checklist" },
      fields: [
        {
          id: "entrance-clear",
          label: "Is the entrance clear?",
          type: "yes-no",
          required: true,
        },
      ],
    },
  },
];

export function listAssignedDemoTasks(
  workerId: string,
  assignments: readonly WorkerAssignment[] = demoWorkerTasks,
) {
  return assignments.filter((task) => task.assignedWorkerId === workerId);
}

export function findAssignedDemoTask(
  workerId: string,
  taskId: string | string[] | undefined,
  assignments: readonly WorkerAssignment[] = demoWorkerTasks,
) {
  return listAssignedDemoTasks(workerId, assignments).find((task) => task.id === taskId);
}
