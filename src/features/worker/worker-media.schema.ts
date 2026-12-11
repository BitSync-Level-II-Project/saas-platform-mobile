// This queue belongs to the current worker demo only.
const prefix = "worker-slot/sitetrace-worker-demo/";
const file = "json_extract(NEW.value, '$.evidence.fileName')";

const triggers = ["INSERT", "UPDATE"]
  .map(
    (event) => `
  CREATE TRIGGER IF NOT EXISTS demo_media_${event.toLowerCase()}_v1
  AFTER ${event} ON storage WHEN NEW.key LIKE '${prefix}%'
  BEGIN
    DELETE FROM worker_demo_media_v1
      WHERE slot_key = NEW.key AND local_id IS NOT ${file};

    INSERT OR IGNORE INTO worker_demo_media_v1
      (slot_key, local_id, task_id, version_id)
      SELECT NEW.key, ${file}, json_extract(NEW.value, '$.taskId'),
             json_extract(NEW.value, '$.templateVersionId')
      WHERE ${file} IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM worker_demo_media_v1 WHERE slot_key = NEW.key
        );
  END;
`,
  )
  .join("\n");

export const mediaQueueSql = `
  CREATE TABLE IF NOT EXISTS worker_demo_media_v1 (
    slot_key   TEXT PRIMARY KEY NOT NULL,
    local_id   TEXT NOT NULL UNIQUE,
    task_id    TEXT NOT NULL,
    version_id TEXT NOT NULL,
    state      TEXT NOT NULL DEFAULT 'pending'
  );

  ${triggers}

  CREATE TRIGGER IF NOT EXISTS demo_media_delete_v1 AFTER DELETE ON storage
  WHEN OLD.key LIKE '${prefix}%'
  BEGIN
    DELETE FROM worker_demo_media_v1 WHERE slot_key = OLD.key;
  END;

  INSERT OR IGNORE INTO worker_demo_media_v1
    (slot_key, local_id, task_id, version_id)
    SELECT key, json_extract(value, '$.evidence.fileName'),
           json_extract(value, '$.taskId'),
           json_extract(value, '$.templateVersionId')
    FROM storage
    WHERE key LIKE '${prefix}%'
      AND json_valid(value)
      AND json_extract(value, '$.evidence.fileName') IS NOT NULL;
`;
