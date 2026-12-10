import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { openPendingStore } from "../src/features/worker/worker-pending-store.ts";

test("restart keeps the exact pending body under the original worker scope", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "worker-pending-"));
  const path = join(dir, "worker.db");
  let db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  function store() {
    return openPendingStore({
      execSync: (sql) => db.exec(sql),
      runSync: (sql, ...args) => db.prepare(sql).run(...args),
      getFirstSync: (sql, ...args) => db.prepare(sql).get(...args),
    });
  }

  const me = { organizationId: "org-a", workerId: "worker-a" };
  const payload = {
    taskId: "task-a",
    templateVersionId: "22222222-2222-4222-8222-222222222222",
    clientAttemptId: "33333333-3333-4333-8333-333333333333",
    answers: [
      { fieldId: "label", value: "0012" },
      { fieldId: "n", value: 0 },
      { fieldId: "ok", value: false },
    ],
  };
  const body = store().save(me, payload);
  db.close();
  db = new DatabaseSync(path);
  const reopened = store();
  const read = (scope) =>
    reopened.read(scope, payload.taskId, payload.templateVersionId);
  assert.equal(read(me), body);
  assert.deepEqual(JSON.parse(body), payload);
  assert.equal(reopened.save(me, payload), body);
  assert.equal(read({ ...me, workerId: "worker-b" }), null);
  assert.equal(read({ ...me, organizationId: "org-b" }), null);
  assert.equal(reopened.read(me, payload.taskId, "another-version"), null);
  assert.throws(
    () => reopened.save(me, { ...payload, answers: [] }),
    /existing pending/,
  );
  assert.equal(read(me), body);
});
