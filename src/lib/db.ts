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
  search_text: string;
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
          search_text TEXT NOT NULL DEFAULT ''
        )
      `);

      await db.execute(`
        INSERT OR IGNORE INTO process_config (id, search_text)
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
    "SELECT id, search_text FROM process_config ORDER BY id ASC LIMIT 1",
  );

  if (rows.length === 0) {
    return {
      searchText: "",
    };
  }

  return {
    searchText: rows[0].search_text,
  };
}

export async function listProcessConfigs(): Promise<ProcessConfigListItem[]> {
  const db = await getDb();
  const rows = await db.select<ProcessConfigRow[]>(
    "SELECT id, search_text FROM process_config ORDER BY id ASC",
  );

  return rows.map((row) => ({
    id: row.id,
    searchText: row.search_text,
  }));
}

export async function saveProcessConfig(config: ProcessConfig): Promise<void> {
  const db = await getDb();

  const updated = await db.execute(
    "UPDATE process_config SET search_text = ? WHERE id = 1",
    [config.searchText.trim()],
  );

  if (updated.rowsAffected === 0) {
    await db.execute(
      "INSERT INTO process_config (id, search_text) VALUES (1, ?)",
      [config.searchText.trim()],
    );
  }
}

export async function addProcessConfig(
  searchText: string,
): Promise<AddProcessConfigResult> {
  const normalized = searchText.trim();

  if (!normalized) {
    throw new Error("検索文字列が空です。");
  }

  const db = await getDb();
  const existing = await db.select<ProcessConfigRow[]>(
    "SELECT id, search_text FROM process_config WHERE search_text = ? ORDER BY id ASC LIMIT 1",
    [normalized],
  );

  if (existing.length > 0) {
    return {
      inserted: false,
      item: {
        id: existing[0].id,
        searchText: existing[0].search_text,
      },
    };
  }

  await db.execute("INSERT INTO process_config (search_text) VALUES (?)", [
    normalized,
  ]);

  const inserted = await db.select<ProcessConfigRow[]>(
    "SELECT id, search_text FROM process_config WHERE search_text = ? ORDER BY id DESC LIMIT 1",
    [normalized],
  );

  if (inserted.length === 0) {
    throw new Error("プロセス設定の追加に失敗しました。");
  }

  return {
    inserted: true,
    item: {
      id: inserted[0].id,
      searchText: inserted[0].search_text,
    },
  };
}
