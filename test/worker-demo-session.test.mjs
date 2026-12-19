import assert from "node:assert/strict";
import test from "node:test";

import { signInDemoWorker, workerApiUrl } from "../src/features/worker/demo-worker-session.ts";
import {
  demoWorkerTasks,
  findAssignedDemoTask,
  listAssignedDemoTasks,
} from "../src/features/worker/demo-worker-task.ts";
import { workerIdentity, workerSlotKey } from "../src/features/worker/worker-offline-model.ts";

const email = "kavindu@example.test";
const password = "WorkerDemo42!";
const development = { development: true };
const kavindu = signInDemoWorker(email, password, development);

test("demo login trims the email and returns a stable worker identity", () => {
  assert.deepEqual(kavindu, { workerId: "demo-worker-kavindu", displayName: "Kavindu" });
  assert.deepEqual(signInDemoWorker("  KAVINDU@example.test  ", password, development), kavindu);
});

test("demo login rejects invalid credentials and treats the password literally", () => {
  for (const [enteredEmail, enteredPassword] of [
    ["", password],
    ["someone@example.test", password],
    [email, ""],
    [email, "bad password"],
    [email, password.toLowerCase()],
    [email, password + " "],
  ]) {
    assert.equal(signInDemoWorker(enteredEmail, enteredPassword, development), null);
  }
});

test("fixture credentials are disabled in production and live mode", () => {
  assert.deepEqual(signInDemoWorker(email, password, { ...development, workerMode: "demo" }), kavindu);
  assert.equal(signInDemoWorker(email, password, { ...development, workerMode: "live" }), null);
  assert.equal(signInDemoWorker(email, password, { development: false, workerMode: "demo" }), null);
});

test("Kavindu's assigned tasks keep their statuses, template versions and legacy SQLite keys", () => {
  const tasks = listAssignedDemoTasks(kavindu.workerId);
  assert.deepEqual(tasks.map(({ id, status, form }) => [id, status, form.version]), [
    ["equipment-check", "Assigned", 3],
    ["loading-bay", "In progress", 1],
  ]);
  assert.deepEqual(tasks.map((task) => workerSlotKey(workerIdentity(task))), [
    "worker-slot/sitetrace-worker-demo/equipment-check/11111111-1111-4111-8111-111111111111",
    "worker-slot/sitetrace-worker-demo/loading-bay/22222222-2222-4222-8222-222222222222",
  ]);
  for (const task of tasks) {
    assert.equal(findAssignedDemoTask(kavindu.workerId, task.id), task);
  }
});

test("the same ownership check scopes list and lookup against foreign and missing IDs", () => {
  const foreignTask = { ...demoWorkerTasks[0], id: "foreign-task", assignedWorkerId: "other-worker" };
  const assignments = [...demoWorkerTasks, foreignTask];

  assert.deepEqual(listAssignedDemoTasks(kavindu.workerId, assignments), demoWorkerTasks);
  assert.equal(findAssignedDemoTask(kavindu.workerId, foreignTask.id, assignments), undefined);
  assert.deepEqual(listAssignedDemoTasks(foreignTask.assignedWorkerId, assignments), [foreignTask]);
  assert.equal(findAssignedDemoTask(foreignTask.assignedWorkerId, "equipment-check", assignments), undefined);
  assert.equal(findAssignedDemoTask(kavindu.workerId, "missing-task"), undefined);
  assert.equal(findAssignedDemoTask(kavindu.workerId, undefined), undefined);
  assert.equal(findAssignedDemoTask(kavindu.workerId, ["equipment-check"]), undefined);
});

test("workers without assignments receive an empty list", () => {
  assert.deepEqual(listAssignedDemoTasks("worker-with-no-tasks"), []);
  assert.deepEqual(listAssignedDemoTasks(kavindu.workerId, []), []);
});


test("only the exact internal Android ID enables offline login in a release-style bundle", () => {
  const internal = { development: false, applicationId: "com.anonymous.saasplatformmobile.demo" };
  assert.deepEqual(signInDemoWorker(email, password, internal), kavindu);
  assert.equal(signInDemoWorker(email, "wrong", internal), null);
  for (const applicationId of [null, "com.anonymous.saasplatformmobile", "unrelated.demo"]) {
    assert.equal(signInDemoWorker(email, password, { ...internal, applicationId, workerMode: "demo" }), null);
  }
});

test("the demo ignores local API settings while the regular worker keeps its API", () => {
  const regular = "com.anonymous.saasplatformmobile";
  const url = "https://worker.example.test";
  assert.equal(workerApiUrl(regular + ".demo", url), null);
  assert.equal(workerApiUrl(regular, " "), null);
  assert.equal(workerApiUrl(regular, url + "/"), url + "/api/v1");
  assert.equal(workerApiUrl(regular, url + "/api/v1/"), url + "/api/v1");
});
