import Database from "@tauri-apps/plugin-sql";
import type { ProcessConfig, TimeRecord } from "@/lib/types";

const DB_URL = "sqlite:easy_time_recorder.db";

type RecordRow = {
  id: number;
  start_time: number;
  end_time: number | null;
  description: string;
};

type ProcessConfigRow = {
  search_text: string;
  launch_command: string;
};

let dbPromise: Promise<Database> | null = null;

function mapRecord(row: RecordRow): TimeRecord {
  return {
    id: row.id,
    startTime: row.start_time,
    endTime: row.end_time,
    description: row.description,
  };
}

async function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await Database.load(DB_URL);

      // TODO: Use migrations for schema management
      await db.execute(`
        CREATE TABLE IF NOT EXISTS record (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          start_time INTEGER NOT NULL,
          end_time INTEGER,
          description TEXT NOT NULL DEFAULT ''
        )
      `);

      await db.execute(`
        CREATE TABLE IF NOT EXISTS process_config (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          search_text TEXT NOT NULL DEFAULT '',
          launch_command TEXT NOT NULL DEFAULT ''
        )
      `);

      await db.execute(`
        INSERT OR IGNORE INTO process_config (id, search_text, launch_command)
        VALUES (1, '', '')
      `);

      return db;
    })();
  }

  return dbPromise;
}

export async function getActiveRecord(): Promise<TimeRecord | null> {
  const db = await getDb();
  const rows = await db.select<RecordRow[]>(
    "SELECT id, start_time, end_time, description FROM record WHERE end_time IS NULL ORDER BY start_time DESC LIMIT 1",
  );

  if (rows.length === 0) {
    return null;
  }

  return mapRecord(rows[0]);
}

export async function startRecord(description: string): Promise<void> {
  const active = await getActiveRecord();

  if (active) {
    throw new Error("An active task already exists.");
  }

  const db = await getDb();
  const nowSec = Math.floor(Date.now() / 1000);

  await db.execute(
    "INSERT INTO record (start_time, end_time, description) VALUES (?, NULL, ?)",
    [nowSec, description.trim()],
  );
}

export async function stopActiveRecord(): Promise<boolean> {
  const db = await getDb();
  const nowSec = Math.floor(Date.now() / 1000);

  const result = await db.execute(
    "UPDATE record SET end_time = ? WHERE id = (SELECT id FROM record WHERE end_time IS NULL ORDER BY start_time DESC LIMIT 1)",
    [nowSec],
  );

  return result.rowsAffected > 0;
}

export async function listRecords(): Promise<TimeRecord[]> {
  const db = await getDb();
  const rows = await db.select<RecordRow[]>(
    "SELECT id, start_time, end_time, description FROM record ORDER BY start_time DESC",
  );

  return rows.map(mapRecord);
}

export async function getProcessConfig(): Promise<ProcessConfig> {
  const db = await getDb();
  const rows = await db.select<ProcessConfigRow[]>(
    "SELECT search_text, launch_command FROM process_config WHERE id = 1 LIMIT 1",
  );

  if (rows.length === 0) {
    return {
      searchText: "",
      launchCommand: "",
    };
  }

  return {
    searchText: rows[0].search_text,
    launchCommand: rows[0].launch_command,
  };
}

export async function saveProcessConfig(config: ProcessConfig): Promise<void> {
  const db = await getDb();

  await db.execute(
    "UPDATE process_config SET search_text = ?, launch_command = ? WHERE id = 1",
    [config.searchText.trim(), config.launchCommand.trim()],
  );
}
