import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { mediaQueueSql } from "../src/features/worker/worker-media.schema.ts";

test("photo queue survives restart without duplicate or stale rows", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "media-"));
  const path = join(dir, "app.db");
  let db = new DatabaseSync(path);

  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  db.exec("CREATE TABLE storage(key TEXT PRIMARY KEY NOT NULL, value TEXT)");
  const key = "worker-slot/sitetrace-worker-demo/task1/v1";

  function save(name) {
    const record = {
      taskId: "task1",
      templateVersionId: "v1",
      evidence: name ? { fileName: name } : null,
    };

    db.prepare(
      `
      INSERT INTO storage VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `,
    ).run(key, JSON.stringify(record));
  }

  function rows() {
    return db
      .prepare("SELECT local_id, state FROM worker_demo_media_v1")
      .all()
      .map((row) => [row.local_id, row.state]);
  }

  // A photo draft that existed before this feature was installed.
  save("photo-a.jpg");
  db.exec(mediaQueueSql);

  // Saving the same photo again must keep one row.
  save("photo-a.jpg");

  // Close and reopen the actual database file.
  db.close();
  db = new DatabaseSync(path);
  assert.deepEqual(rows(), [["photo-a.jpg", "pending"]]);

  // Replacing the photo must remove the previous reference.
  save("photo-b.jpg");
  assert.deepEqual(rows(), [["photo-b.jpg", "pending"]]);

  // Removing the photo must clear the queue.
  save(null);
  assert.deepEqual(rows(), []);

  // Discarding the entire draft must also clear the queue.
  save("photo-c.jpg");
  db.prepare("DELETE FROM storage WHERE key = ?").run(key);
  assert.deepEqual(rows(), []);
});
