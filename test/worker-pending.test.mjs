import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  openPendingStore,
  prepareAndSubmitLiveAttempt,
  sendAndConfirmLiveAttempt,
} from "../src/features/worker/worker-pending-store.ts";

function openSqliteStore(db) {
  return openPendingStore({
    execSync: (sql) => db.exec(sql),
    runSync: (sql, ...args) => db.prepare(sql).run(...args),
    getFirstSync: (sql, ...args) => db.prepare(sql).get(...args),
  });
}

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

test("failed S3 upload preserves durable photo and answers across restart, then retries cleanly", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "worker-pending-durable-"));
  const path = join(dir, "worker.db");
  let db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const scope = { organizationId: "org-a", workerId: "worker-a" };
  const attempt = {
    taskId: "11111111-1111-4111-8111-111111111111",
    templateVersionId: "22222222-2222-4222-8222-222222222222",
    clientAttemptId: "33333333-3333-4333-8333-333333333333",
    answers: [
      { fieldId: "note", value: "Valve sealed" },
      { fieldId: "photo-1", value: "file:///tmp/cam-1.jpg" },
    ],
  };
  const photoFieldIds = new Set(["photo-1"]);
  const persisted = [];
  const uploadedOnRetry = [];
  const cleaned = [];

  await assert.rejects(
    () =>
      prepareAndSubmitLiveAttempt({
        store: openSqliteStore(db),
        scope,
        attempt,
        photoFieldIds,
        persistPhoto: async (uri) => {
          persisted.push(uri);
          return "file:///documents/worker-live-pending/live-1.jpg";
        },
        uploadPhoto: async () => {
          throw new Error("S3 upload failed");
        },
        send: async () => {
          throw new Error("should not submit when S3 upload fails");
        },
      }),
    /S3 upload failed/,
  );

  // Close and reopen SQLite to simulate app restart after upload failure.
  db.close();
  db = new DatabaseSync(path);
  const reopenedStore = openSqliteStore(db);
  const saved = JSON.parse(
    reopenedStore.read(scope, attempt.taskId, attempt.templateVersionId),
  );
  assert.deepEqual(saved.answers, [
    { fieldId: "note", value: "Valve sealed" },
    { fieldId: "photo-1", value: "file:///documents/worker-live-pending/live-1.jpg" },
  ]);

  let submittedPayload;
  const receipt = await prepareAndSubmitLiveAttempt({
    store: reopenedStore,
    scope,
    attempt: saved,
    photoFieldIds,
    persistPhoto: async () => {
      throw new Error("should reuse saved durable URI across restart");
    },
    uploadPhoto: async (uri) => {
      uploadedOnRetry.push(uri);
      return "orgs/org-a/tasks/task-1/photo-1.jpg";
    },
    send: async (payload) => {
      submittedPayload = payload;
      return {
        submissionId: "44444444-4444-4444-8444-444444444444",
        attemptId: "55555555-5555-4555-8555-555555555555",
        clientAttemptId: attempt.clientAttemptId,
        taskId: attempt.taskId,
        templateVersionId: attempt.templateVersionId,
        taskStatus: "IN_REVIEW",
      };
    },
    cleanupPhotos: async (uris) => {
      cleaned.push(...uris);
    },
  });

  assert.deepEqual(persisted, ["file:///tmp/cam-1.jpg"]);
  assert.deepEqual(uploadedOnRetry, [
    "file:///documents/worker-live-pending/live-1.jpg",
  ]);
  assert.deepEqual(submittedPayload.answers, [
    { fieldId: "note", value: "Valve sealed" },
    { fieldId: "photo-1", value: "orgs/org-a/tasks/task-1/photo-1.jpg" },
  ]);
  assert.deepEqual(cleaned, ["file:///documents/worker-live-pending/live-1.jpg"]);
  assert.equal(
    reopenedStore.read(scope, attempt.taskId, attempt.templateVersionId),
    null,
  );
  assert.equal(receipt.taskStatus, "IN_REVIEW");
});

test("partial multi-photo upload persists each S3 object key and retry skips already-uploaded photos", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "worker-pending-partial-"));
  const path = join(dir, "worker.db");
  let db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const scope = { organizationId: "org-a", workerId: "worker-a" };
  const attempt = {
    taskId: "11111111-1111-4111-8111-111111111111",
    templateVersionId: "22222222-2222-4222-8222-222222222222",
    clientAttemptId: "33333333-3333-4333-8333-333333333333",
    answers: [
      { fieldId: "photo-1", value: "file:///tmp/cam-1.jpg" },
      { fieldId: "photo-2", value: "file:///tmp/cam-2.jpg" },
    ],
  };
  const photoFieldIds = new Set(["photo-1", "photo-2"]);
  const firstAttemptUploads = [];
  const retryUploads = [];

  await assert.rejects(
    () =>
      prepareAndSubmitLiveAttempt({
        store: openSqliteStore(db),
        scope,
        attempt,
        photoFieldIds,
        persistPhoto: async (uri) =>
          uri.replace("file:///tmp/cam-", "file:///durable/live-"),
        uploadPhoto: async (uri) => {
          firstAttemptUploads.push(uri);
          if (uri.endsWith("live-1.jpg")) {
            return "orgs/org-a/tasks/task-1/live-1.jpg";
          }
          throw new Error("Photo 2 upload interrupted");
        },
        send: async () => {
          throw new Error("should not submit before all photos upload");
        },
      }),
    /Photo 2 upload interrupted/,
  );

  // Simulate app restart and confirm photo-1 already saved its S3 key in SQLite.
  db.close();
  db = new DatabaseSync(path);
  const reopenedStore = openSqliteStore(db);
  const recovered = JSON.parse(
    reopenedStore.read(scope, attempt.taskId, attempt.templateVersionId),
  );
  assert.deepEqual(recovered.answers, [
    { fieldId: "photo-1", value: "orgs/org-a/tasks/task-1/live-1.jpg" },
    { fieldId: "photo-2", value: "file:///durable/live-2.jpg" },
  ]);

  let sentPayload;
  await prepareAndSubmitLiveAttempt({
    store: reopenedStore,
    scope,
    attempt: recovered,
    photoFieldIds,
    uploadPhoto: async (uri) => {
      retryUploads.push(uri);
      return "orgs/org-a/tasks/task-1/live-2.jpg";
    },
    send: async (payload) => {
      sentPayload = payload;
      return {
        submissionId: "44444444-4444-4444-8444-444444444444",
        attemptId: "55555555-5555-4555-8555-555555555555",
        clientAttemptId: attempt.clientAttemptId,
        taskId: attempt.taskId,
        templateVersionId: attempt.templateVersionId,
        taskStatus: "IN_REVIEW",
      };
    },
  });

  assert.deepEqual(firstAttemptUploads, [
    "file:///durable/live-1.jpg",
    "file:///durable/live-2.jpg",
  ]);
  assert.deepEqual(retryUploads, ["file:///durable/live-2.jpg"]);
  assert.deepEqual(sentPayload.answers, [
    { fieldId: "photo-1", value: "orgs/org-a/tasks/task-1/live-1.jpg" },
    { fieldId: "photo-2", value: "orgs/org-a/tasks/task-1/live-2.jpg" },
  ]);
  assert.equal(
    reopenedStore.read(scope, attempt.taskId, attempt.templateVersionId),
    null,
  );
});

test("live capture form passes non-demo photo hint", () => {
  const source = readFileSync(
    new URL("../src/features/worker/LiveWorkerCaptureForm.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /<WorkerEvidenceField[\s\S]*hint=/);
  assert.doesNotMatch(source, /Save draft|Simulate submission/);
});

test("shared per-attempt lock prevents duplicate S3 uploads across overlapping retries", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "worker-pending-lock-"));
  const path = join(dir, "worker.db");
  const db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const store = openSqliteStore(db);
  const scope = { organizationId: "org-a", workerId: "worker-a" };
  const attempt = {
    taskId: "11111111-1111-4111-8111-111111111111",
    templateVersionId: "22222222-2222-4222-8222-222222222222",
    clientAttemptId: "33333333-3333-4333-8333-333333333333",
    answers: [{ fieldId: "photo-1", value: "file:///tmp/cam-1.jpg" }],
  };
  const photoFieldIds = new Set(["photo-1"]);

  let releaseFirstUpload;
  let uploadStarted;
  const uploadStartedPromise = new Promise((resolve) => {
    uploadStarted = resolve;
  });
  let uploadCount = 0;
  let sendCount = 0;

  const firstRun = prepareAndSubmitLiveAttempt({
    store,
    scope,
    attempt,
    photoFieldIds,
    persistPhoto: async () => "file:///durable/live-1.jpg",
    uploadPhoto: async () => {
      uploadCount += 1;
      uploadStarted();
      return new Promise((resolve) => {
        releaseFirstUpload = () => resolve(`orgs/org-a/photo-${uploadCount}.jpg`);
      });
    },
    send: async (payload) => {
      sendCount += 1;
      return {
        submissionId: "44444444-4444-4444-8444-444444444444",
        attemptId: "55555555-5555-4555-8555-555555555555",
        clientAttemptId: payload.clientAttemptId,
        taskId: payload.taskId,
        templateVersionId: payload.templateVersionId,
        taskStatus: "IN_REVIEW",
      };
    },
  });

  await uploadStartedPromise;

  const pendingAfterSave = JSON.parse(
    store.read(scope, attempt.taskId, attempt.templateVersionId),
  );

  // Overlapping retry with a mismatched clientAttemptId is rejected cleanly.
  await assert.rejects(
    () =>
      prepareAndSubmitLiveAttempt({
        store,
        scope,
        attempt: {
          ...pendingAfterSave,
          clientAttemptId: "99999999-9999-4999-8999-999999999999",
        },
        photoFieldIds,
        uploadPhoto: async () => {
          uploadCount += 1;
          return "orgs/org-a/should-not-upload.jpg";
        },
        send: async () => {
          sendCount += 1;
          return {};
        },
      }),
    /existing pending attempt/,
  );

  // Overlapping retry after reopening the task shares the in-flight attempt without re-uploading.
  const overlappingRetry = prepareAndSubmitLiveAttempt({
    store,
    scope,
    attempt: pendingAfterSave,
    photoFieldIds,
    uploadPhoto: async () => {
      uploadCount += 1;
      return "orgs/org-a/duplicate-key.jpg";
    },
    send: async () => {
      sendCount += 1;
      return {};
    },
  });

  releaseFirstUpload();
  const [firstReceipt, retryReceipt] = await Promise.all([
    firstRun,
    overlappingRetry,
  ]);

  assert.equal(uploadCount, 1);
  assert.equal(sendCount, 1);
  assert.deepEqual(retryReceipt, firstReceipt);
  assert.equal(
    store.read(scope, attempt.taskId, attempt.templateVersionId),
    null,
  );
});
