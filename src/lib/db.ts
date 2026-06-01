import Database from "@tauri-apps/plugin-sql";
import {
  DEFAULT_CATEGORY_COLOR,
  getCategoryColor,
  normalizeCategoryColor,
} from "@/lib/category-color";
import type {
  Category,
  ProcessConfig,
  ProcessConfigListItem,
  TimeRecord,
} from "@/lib/types";

const DB_URL = "sqlite:record_dog.db";
const DEFAULT_CATEGORIES = ["Home", "Work"] as const;

type RecordRow = {
  id: number;
  start_time: number;
  end_time: number | null;
  description: string;
  is_auto: number;
  process_config_id: number | null;
  category_name: string | null;
  category_color: string | null;
  process_executable_path: string | null;
  process_window_title: string | null;
};

type ProcessConfigRow = {
  id: number;
  executable_path: string;
  window_title: string;
  category_id: number | null;
  category_name: string | null;
};

type CategoryRow = {
  id: number;
  name: string;
  color: string | null;
};

type TableInfoRow = {
  name: string;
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
    processConfigId: row.process_config_id,
    categoryName: row.category_name,
    categoryColor:
      row.category_name === null ? null : getCategoryColor(row.category_color),
    processExecutablePath: row.process_executable_path,
    processWindowTitle: row.process_window_title,
  };
}

function mapCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    color: getCategoryColor(row.color),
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
          is_auto INTEGER NOT NULL DEFAULT 0,
          process_config_id INTEGER
        )
      `);

      await db.execute(`
        CREATE TABLE IF NOT EXISTS process_config (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          executable_path TEXT NOT NULL DEFAULT '',
          window_title TEXT NOT NULL DEFAULT '',
          category_id INTEGER
        )
      `);

      await db.execute(`
        CREATE TABLE IF NOT EXISTS category (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE,
          color TEXT
        )
      `);

      const categoryColumns = await db.select<TableInfoRow[]>(
        "PRAGMA table_info(category)",
      );

      if (!categoryColumns.some((column) => column.name === "color")) {
        await db.execute("ALTER TABLE category ADD COLUMN color TEXT");
      }

      const recordColumns = await db.select<TableInfoRow[]>(
        "PRAGMA table_info(record)",
      );

      if (!recordColumns.some((column) => column.name === "category_id")) {
        await db.execute(
          "ALTER TABLE record ADD COLUMN category_id INTEGER",
        );
      }

      const defaultCategoryPlaceholders = DEFAULT_CATEGORIES.map(
        () => "(?, ?)",
      ).join(", ");
      const defaultCategoryParams = DEFAULT_CATEGORIES.flatMap((name) => [
        name,
        DEFAULT_CATEGORY_COLOR,
      ]);

      await db.execute(
        `INSERT OR IGNORE INTO category (name, color) VALUES ${defaultCategoryPlaceholders}`,
        defaultCategoryParams,
      );

      return db;
    })();
  }

  return dbPromise;
}

export async function getActiveRecords(): Promise<TimeRecord[]> {
  const db = await getDb();
  const rows = await db.select<RecordRow[]>(
    `SELECT
      record.id,
      record.start_time,
      record.end_time,
      record.description,
      record.is_auto,
      record.process_config_id,
      COALESCE(direct_cat.name, proc_cat.name) AS category_name,
      COALESCE(direct_cat.color, proc_cat.color) AS category_color,
      process_config.executable_path AS process_executable_path,
      process_config.window_title AS process_window_title
    FROM record
    LEFT JOIN process_config ON process_config.id = record.process_config_id
    LEFT JOIN category AS proc_cat ON proc_cat.id = process_config.category_id
    LEFT JOIN category AS direct_cat ON direct_cat.id = record.category_id
    WHERE record.end_time IS NULL
    ORDER BY record.start_time DESC`,
  );
  return rows.map(mapRecord);
}

export async function startRecord(
  description: string,
  isAuto: boolean,
  processConfigId: number | null = null,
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
    "INSERT INTO record (start_time, end_time, description, is_auto, process_config_id) VALUES (?, NULL, ?, ?, ?)",
    [nowSec, normalizedDescription, isAuto ? 1 : 0, processConfigId],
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
    `SELECT
      record.id,
      record.start_time,
      record.end_time,
      record.description,
      record.is_auto,
      record.process_config_id,
      process_config.executable_path AS process_executable_path,
      process_config.window_title AS process_window_title,
      COALESCE(direct_cat.name, proc_cat.name) AS category_name,
      COALESCE(direct_cat.color, proc_cat.color) AS category_color
    FROM record
    LEFT JOIN process_config ON process_config.id = record.process_config_id
    LEFT JOIN category AS proc_cat ON proc_cat.id = process_config.category_id
    LEFT JOIN category AS direct_cat ON direct_cat.id = record.category_id
    ORDER BY record.start_time DESC`,
  );

  return rows.map(mapRecord);
}

export async function addManualRecord(
  startTime: number,
  endTime: number | null,
  categoryId: number | null,
  description: string,
): Promise<TimeRecord> {
  const db = await getDb();
  const normalizedDescription = description.trim();

  const result = await db.execute(
    "INSERT INTO record (start_time, end_time, description, is_auto, category_id) VALUES (?, ?, ?, 0, ?)",
    [startTime, endTime, normalizedDescription, categoryId],
  );

  const rows = await db.select<RecordRow[]>(
    `SELECT
      record.id,
      record.start_time,
      record.end_time,
      record.description,
      record.is_auto,
      record.process_config_id,
      process_config.executable_path AS process_executable_path,
      process_config.window_title AS process_window_title,
      COALESCE(direct_cat.name, proc_cat.name) AS category_name,
      COALESCE(direct_cat.color, proc_cat.color) AS category_color
    FROM record
    LEFT JOIN process_config ON process_config.id = record.process_config_id
    LEFT JOIN category AS proc_cat ON proc_cat.id = process_config.category_id
    LEFT JOIN category AS direct_cat ON direct_cat.id = record.category_id
    WHERE record.id = ?`,
    [result.lastInsertId],
  );

  if (rows.length === 0) {
    throw new Error("Failed to add record.");
  }

  return mapRecord(rows[0]);
}

export async function getProcessConfig(): Promise<ProcessConfig> {
  const db = await getDb();
  const rows = await db.select<ProcessConfigRow[]>(
    `SELECT
      process_config.id,
      process_config.executable_path,
      process_config.window_title,
      process_config.category_id,
      category.name AS category_name
    FROM process_config
    LEFT JOIN category ON category.id = process_config.category_id
    ORDER BY process_config.id ASC`,
  );

  return {
    items: rows.map((row) => ({
      id: row.id,
      executablePath: row.executable_path,
      windowTitle: row.window_title,
      categoryId: row.category_id,
      categoryName: row.category_name,
    })),
  };
}

export async function listProcessConfigs(): Promise<ProcessConfigListItem[]> {
  const db = await getDb();
  const rows = await db.select<ProcessConfigRow[]>(
    `SELECT
      process_config.id,
      process_config.executable_path,
      process_config.window_title,
      process_config.category_id,
      category.name AS category_name
    FROM process_config
    LEFT JOIN category ON category.id = process_config.category_id
    ORDER BY process_config.id ASC`,
  );

  return rows.map((row) => ({
    id: row.id,
    executablePath: row.executable_path,
    windowTitle: row.window_title,
    categoryId: row.category_id,
    categoryName: row.category_name,
  }));
}

export async function addProcessConfig(
  executablePath: string,
  windowTitle: string,
  categoryId: number | null,
): Promise<AddProcessConfigResult> {
  const normalized = executablePath.trim();
  const normalizedWindowTitle = windowTitle.trim();

  if (!normalized) {
    throw new Error("Search string cannot be empty.");
  }

  const db = await getDb();
  const existing = await db.select<ProcessConfigRow[]>(
    `SELECT
      process_config.id,
      process_config.executable_path,
      process_config.window_title,
      process_config.category_id,
      category.name AS category_name
    FROM process_config
    LEFT JOIN category ON category.id = process_config.category_id
    WHERE process_config.executable_path = ? AND process_config.window_title = ?
    ORDER BY process_config.id ASC
    LIMIT 1`,
    [normalized, normalizedWindowTitle],
  );

  if (existing.length > 0) {
    return {
      inserted: false,
      item: {
        id: existing[0].id,
        executablePath: existing[0].executable_path,
        windowTitle: existing[0].window_title,
        categoryId: existing[0].category_id,
        categoryName: existing[0].category_name,
      },
    };
  }

  await db.execute(
    "INSERT INTO process_config (executable_path, window_title, category_id) VALUES (?, ?, ?)",
    [normalized, normalizedWindowTitle, categoryId],
  );

  const inserted = await db.select<ProcessConfigRow[]>(
    `SELECT
      process_config.id,
      process_config.executable_path,
      process_config.window_title,
      process_config.category_id,
      category.name AS category_name
    FROM process_config
    LEFT JOIN category ON category.id = process_config.category_id
    WHERE process_config.executable_path = ? AND process_config.window_title = ?
    ORDER BY process_config.id DESC
    LIMIT 1`,
    [normalized, normalizedWindowTitle],
  );

  if (inserted.length === 0) {
    throw new Error("Failed to add process config.");
  }

  return {
    inserted: true,
    item: {
      id: inserted[0].id,
      executablePath: inserted[0].executable_path,
      windowTitle: inserted[0].window_title,
      categoryId: inserted[0].category_id,
      categoryName: inserted[0].category_name,
    },
  };
}

export async function updateProcessConfig(
  processConfigId: number,
  windowTitle: string,
  categoryId: number | null,
): Promise<ProcessConfigListItem> {
  const normalizedWindowTitle = windowTitle.trim();
  const db = await getDb();

  await db.execute(
    "UPDATE process_config SET window_title = ?, category_id = ? WHERE id = ?",
    [normalizedWindowTitle, categoryId, processConfigId],
  );

  const updated = await db.select<ProcessConfigRow[]>(
    `SELECT
      process_config.id,
      process_config.executable_path,
      process_config.window_title,
      process_config.category_id,
      category.name AS category_name
    FROM process_config
    LEFT JOIN category ON category.id = process_config.category_id
    WHERE process_config.id = ?
    LIMIT 1`,
    [processConfigId],
  );

  if (updated.length === 0) {
    throw new Error("Failed to update process config.");
  }

  return {
    id: updated[0].id,
    executablePath: updated[0].executable_path,
    windowTitle: updated[0].window_title,
    categoryId: updated[0].category_id,
    categoryName: updated[0].category_name,
  };
}

export async function deleteProcessConfig(
  processConfigId: number,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE record SET process_config_id = NULL WHERE process_config_id = ?",
    [processConfigId],
  );
  await db.execute("DELETE FROM process_config WHERE id = ?", [
    processConfigId,
  ]);
}

export async function deleteRecord(recordId: number): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM record WHERE id = ?", [recordId]);
}

export async function listCategories(): Promise<Category[]> {
  const db = await getDb();
  const rows = await db.select<CategoryRow[]>(
    "SELECT id, name, color FROM category ORDER BY id ASC",
  );

  return rows.map(mapCategory);
}

export async function addCategory(
  name: string,
  color: string,
): Promise<Category> {
  const normalized = name.trim();
  const normalizedColor = normalizeCategoryColor(color);

  if (!normalized) {
    throw new Error("Please enter a category name.");
  }

  const db = await getDb();
  const existing = await db.select<CategoryRow[]>(
    "SELECT id, name, color FROM category WHERE name = ? ORDER BY id ASC LIMIT 1",
    [normalized],
  );

  if (existing.length > 0) {
    throw new Error("A category with the same name already exists.");
  }

  await db.execute("INSERT INTO category (name, color) VALUES (?, ?)", [
    normalized,
    normalizedColor,
  ]);

  const inserted = await db.select<CategoryRow[]>(
    "SELECT id, name, color FROM category WHERE name = ? ORDER BY id DESC LIMIT 1",
    [normalized],
  );

  if (inserted.length === 0) {
    throw new Error("Failed to add category.");
  }

  return mapCategory(inserted[0]);
}

export async function updateCategory(
  categoryId: number,
  name: string,
  color: string,
): Promise<Category> {
  const normalized = name.trim();
  const normalizedColor = normalizeCategoryColor(color);

  if (!normalized) {
    throw new Error("Please enter a category name.");
  }

  const db = await getDb();
  const existing = await db.select<CategoryRow[]>(
    "SELECT id, name, color FROM category WHERE name = ? AND id <> ? ORDER BY id ASC LIMIT 1",
    [normalized, categoryId],
  );

  if (existing.length > 0) {
    throw new Error("A category with the same name already exists.");
  }

  await db.execute("UPDATE category SET name = ?, color = ? WHERE id = ?", [
    normalized,
    normalizedColor,
    categoryId,
  ]);

  return {
    id: categoryId,
    name: normalized,
    color: normalizedColor,
  };
}

export async function deleteCategory(categoryId: number): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE process_config SET category_id = NULL WHERE category_id = ?",
    [categoryId],
  );
  await db.execute("DELETE FROM category WHERE id = ?", [categoryId]);
}
