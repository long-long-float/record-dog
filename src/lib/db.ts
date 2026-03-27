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
  is_auto: number;
};

type ProcessConfigRow = {
  id: number;
  executable_path: string;
  window_title: string;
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
    isAuto: row.is_auto !== 0,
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
          description TEXT NOT NULL DEFAULT '',
          is_auto INTEGER NOT NULL DEFAULT 0
        )
      `);

      await db.execute(`
        CREATE TABLE IF NOT EXISTS process_config (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          executable_path TEXT NOT NULL DEFAULT '',
          window_title TEXT NOT NULL DEFAULT ''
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

export async function getActiveRecords(): Promise<TimeRecord[]> {
  const db = await getDb();
  const rows = await db.select<RecordRow[]>(
    "SELECT id, start_time, end_time, description, is_auto FROM record WHERE end_time IS NULL ORDER BY start_time DESC",
  );
  return rows.map(mapRecord);
}

export async function startRecord(
  description: string,
  isAuto: boolean,
): Promise<void> {
  const db = await getDb();
  const nowSec = Math.floor(Date.now() / 1000);
  const normalizedDescription = description.trim();

  if (isAuto) {
    const existing = await db.select<RecordRow[]>(
      "SELECT id, start_time, end_time, description, is_auto FROM record WHERE end_time IS NULL AND description = ? AND is_auto = 1 ORDER BY start_time DESC LIMIT 1",
      [normalizedDescription],
    );

    if (existing.length > 0) {
      return;
    }
  }

  await db.execute(
    "INSERT INTO record (start_time, end_time, description, is_auto) VALUES (?, NULL, ?, ?)",
    [nowSec, normalizedDescription, isAuto ? 1 : 0],
  );
}

export async function stopActiveRecord(recordId: number): Promise<boolean> {
  const db = await getDb();
  const nowSec = Math.floor(Date.now() / 1000);

  const result = await db.execute(
    "UPDATE record SET end_time = ? WHERE id = ? AND end_time IS NULL",
    [nowSec, recordId],
  );

  return result.rowsAffected > 0;
}

export async function stopAllActiveRecords(): Promise<boolean> {
  const db = await getDb();
  const nowSec = Math.floor(Date.now() / 1000);

  const result = await db.execute(
    "UPDATE record SET end_time = ? WHERE end_time IS NULL",
    [nowSec],
  );

  return result.rowsAffected > 0;
}

export async function listRecords(): Promise<TimeRecord[]> {
  const db = await getDb();
  const rows = await db.select<RecordRow[]>(
    "SELECT id, start_time, end_time, description, is_auto FROM record ORDER BY start_time DESC",
  );

  return rows.map(mapRecord);
}

export async function getProcessConfig(): Promise<ProcessConfig> {
  const db = await getDb();
  const rows = await db.select<ProcessConfigRow[]>(
    "SELECT id, executable_path, window_title FROM process_config ORDER BY id ASC",
  );

  return {
    items: rows.map((row) => ({
      executablePath: row.executable_path,
      windowTitle: row.window_title,
    })),
  };
}

export async function listProcessConfigs(): Promise<ProcessConfigListItem[]> {
  const db = await getDb();
  const rows = await db.select<ProcessConfigRow[]>(
    "SELECT id, executable_path, window_title FROM process_config ORDER BY id ASC",
  );

  return rows.map((row) => ({
    id: row.id,
    executablePath: row.executable_path,
    windowTitle: row.window_title,
  }));
}

export async function addProcessConfig(
  executablePath: string,
  windowTitle: string,
): Promise<AddProcessConfigResult> {
  const normalized = executablePath.trim();
  const normalizedWindowTitle = windowTitle.trim();

  if (!normalized) {
    throw new Error("検索文字列が空です。");
  }

  const db = await getDb();
  const existing = await db.select<ProcessConfigRow[]>(
    "SELECT id, executable_path, window_title FROM process_config WHERE executable_path = ? AND window_title = ? ORDER BY id ASC LIMIT 1",
    [normalized, normalizedWindowTitle],
  );

  if (existing.length > 0) {
    return {
      inserted: false,
      item: {
        id: existing[0].id,
        executablePath: existing[0].executable_path,
        windowTitle: existing[0].window_title,
      },
    };
  }

  await db.execute(
    "INSERT INTO process_config (executable_path, window_title) VALUES (?, ?)",
    [normalized, normalizedWindowTitle],
  );

  const inserted = await db.select<ProcessConfigRow[]>(
    "SELECT id, executable_path, window_title FROM process_config WHERE executable_path = ? AND window_title = ? ORDER BY id DESC LIMIT 1",
    [normalized, normalizedWindowTitle],
  );

  if (inserted.length === 0) {
    throw new Error("プロセス設定の追加に失敗しました。");
  }

  return {
    inserted: true,
    item: {
      id: inserted[0].id,
      executablePath: inserted[0].executable_path,
      windowTitle: inserted[0].window_title,
    },
  };
}
