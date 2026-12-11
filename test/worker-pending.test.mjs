import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  openPendingStore,
  sendAndConfirmLiveAttempt,
} from "../src/features/worker/worker-pending-store.ts";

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

test("mismatched receipt task or attempt ID leaves the submission pending in SQLite", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "worker-pending-receipt-"));
  const path = join(dir, "worker.db");
  const db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const store = openPendingStore({
    execSync: (sql) => db.exec(sql),
    runSync: (sql, ...args) => db.prepare(sql).run(...args),
    getFirstSync: (sql, ...args) => db.prepare(sql).get(...args),
  });

  const scope = { organizationId: "org-a", workerId: "worker-a" };
  const attempt = {
    taskId: "11111111-1111-4111-8111-111111111111",
    templateVersionId: "22222222-2222-4222-8222-222222222222",
    clientAttemptId: "33333333-3333-4333-8333-333333333333",
    answers: [{ fieldId: "code", value: "00123" }],
  };

  const validReceipt = {
    submissionId: "44444444-4444-4444-8444-444444444444",
    attemptId: "55555555-5555-4555-8555-555555555555",
    clientAttemptId: attempt.clientAttemptId,
    taskId: attempt.taskId,
    templateVersionId: attempt.templateVersionId,
    taskStatus: "IN_REVIEW",
  };

  // Different taskId must fail and keep the submission pending
  await assert.rejects(
    () =>
      sendAndConfirmLiveAttempt({
        store,
        scope,
        attempt,
        send: async () => ({ ...validReceipt, taskId: "other-task-id" }),
      }),
    /does not match/,
  );
  assert.deepEqual(
    JSON.parse(store.read(scope, attempt.taskId, attempt.templateVersionId)),
    attempt,
  );

  // Different clientAttemptId must fail and keep the submission pending
  await assert.rejects(
    () =>
      sendAndConfirmLiveAttempt({
        store,
        scope,
        attempt,
        send: async () => ({
          ...validReceipt,
          clientAttemptId: "99999999-9999-4999-8999-999999999999",
        }),
      }),
    /does not match/,
  );
  assert.deepEqual(
    JSON.parse(store.read(scope, attempt.taskId, attempt.templateVersionId)),
    attempt,
  );

  // Matching receipt confirms and clears the pending row
  const confirmed = await sendAndConfirmLiveAttempt({
    store,
    scope,
    attempt,
    send: async () => validReceipt,
  });
  assert.deepEqual(confirmed, validReceipt);
  assert.equal(store.read(scope, attempt.taskId, attempt.templateVersionId), null);
});
