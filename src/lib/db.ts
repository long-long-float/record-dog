import Database from "@tauri-apps/plugin-sql";
import type {
  ProcessConfig,
  ProcessConfigListItem,
  TimeRecord,
} from "@/lib/types";

const DB_URL = "sqlite:record_dog.db";

type RecordRow = {
  id: number;
  start_time: number;
  end_time: number | null;
  description: string;
};

type ProcessConfigRow = {
  id: number;
  executable_path: string;
};

export type AddProcessConfigResult = {
  inserted: boolean;
  item: ProcessConfigListItem;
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
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          executable_path TEXT NOT NULL DEFAULT ''
        )
      `);

      await db.execute(`
        INSERT OR IGNORE INTO process_config (id, executable_path)
        VALUES (1, '')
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
    "SELECT id, executable_path FROM process_config ORDER BY id ASC LIMIT 1",
  );

  if (rows.length === 0) {
    return {
      executablePath: "",
    };
  }

  return {
    executablePath: rows[0].executable_path,
  };
}

export async function listProcessConfigs(): Promise<ProcessConfigListItem[]> {
  const db = await getDb();
  const rows = await db.select<ProcessConfigRow[]>(
    "SELECT id, executable_path FROM process_config ORDER BY id ASC",
  );

  return rows.map((row) => ({
    id: row.id,
    executablePath: row.executable_path,
  }));
}

export async function saveProcessConfig(config: ProcessConfig): Promise<void> {
  const db = await getDb();

  const updated = await db.execute(
    "UPDATE process_config SET executable_path = ? WHERE id = 1",
    [config.executablePath.trim()],
  );

  if (updated.rowsAffected === 0) {
    await db.execute(
      "INSERT INTO process_config (id, executable_path) VALUES (1, ?)",
      [config.executablePath.trim()],
    );
  }
}

export async function addProcessConfig(
  executablePath: string,
): Promise<AddProcessConfigResult> {
  const normalized = executablePath.trim();

  if (!normalized) {
    throw new Error("検索文字列が空です。");
  }

  const db = await getDb();
  const existing = await db.select<ProcessConfigRow[]>(
    "SELECT id, executable_path FROM process_config WHERE executable_path = ? ORDER BY id ASC LIMIT 1",
    [normalized],
  );

  if (existing.length > 0) {
    return {
      inserted: false,
      item: {
        id: existing[0].id,
        executablePath: existing[0].executable_path,
      },
    };
  }

  await db.execute("INSERT INTO process_config (executable_path) VALUES (?)", [
    normalized,
  ]);

  const inserted = await db.select<ProcessConfigRow[]>(
    "SELECT id, executable_path FROM process_config WHERE executable_path = ? ORDER BY id DESC LIMIT 1",
    [normalized],
  );

  if (inserted.length === 0) {
    throw new Error("プロセス設定の追加に失敗しました。");
  }

  return {
    inserted: true,
    item: {
      id: inserted[0].id,
      executablePath: inserted[0].executable_path,
    },
  };
}
