import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): {
      get(...params: unknown[]): unknown;
      all(...params: unknown[]): unknown[];
      run(...params: unknown[]): { changes: number; lastInsertRowid: number };
    };
  };
};

/**
 * Lightweight Cloudflare D1-compatible adapter over Node 22's built-in node:sqlite.
 * Enables full local development and end-to-end API testing on all platforms (including Windows ARM64)
 * using the exact same SQL migrations and Cloudflare Pages Functions code.
 */
export function createSqliteD1(dbPath: string, migrationsDir?: string): D1Database {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");

  if (migrationsDir && fs.existsSync(migrationsDir)) {
    db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );`);
    const applied = new Set(
      db.prepare("SELECT filename FROM schema_migrations").all().map((row) => String((row as { filename: string }).filename))
    );
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)").run(
        file,
        new Date().toISOString()
      );
    }
  }

  function normalizeRow<T>(row: unknown): T {
    if (!row || typeof row !== "object") return row as T;
    return { ...(row as Record<string, unknown>) } as T;
  }

  function makeStatement(query: string, params: unknown[] = []): D1PreparedStatement {
    const stmtObj = {
      bind(...values: unknown[]) {
        return makeStatement(query, values);
      },
      async first<T = unknown>(colName?: string): Promise<T | null> {
        const stmt = db.prepare(query);
        const row = stmt.get(...(params as Array<string | number | null | Uint8Array>));
        if (!row) return null;
        const normalized = normalizeRow<Record<string, unknown>>(row);
        if (colName) return (normalized[colName] as T) ?? null;
        return normalized as T;
      },
      async all<T = unknown>(): Promise<D1Result<T>> {
        const stmt = db.prepare(query);
        const rows = stmt.all(...(params as Array<string | number | null | Uint8Array>));
        return {
          results: rows.map((r) => normalizeRow<T>(r)),
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
          },
        };
      },
      async run(): Promise<D1Result> {
        const stmt = db.prepare(query);
        const info = stmt.run(...(params as Array<string | number | null | Uint8Array>));
        return {
          results: [],
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: Number(info.changes || 0),
            last_row_id: Number(info.lastInsertRowid || 0),
            changed_db: Number(info.changes || 0) > 0,
            changes: Number(info.changes || 0),
          },
        };
      },
      async raw<T = unknown[]>(): Promise<T[]> {
        const stmt = db.prepare(query);
        const rows = stmt.all(...(params as Array<string | number | null | Uint8Array>));
        return rows.map((r) => Object.values(r as Record<string, unknown>)) as T[];
      },
    };
    return stmtObj as unknown as D1PreparedStatement;
  }

  return {
    prepare(query: string) {
      return makeStatement(query);
    },
    async dump() {
      return new ArrayBuffer(0);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const results: D1Result<T>[] = [];
      for (const s of statements) {
        results.push((await s.all()) as D1Result<T>);
      }
      return results;
    },
    async exec(query: string) {
      db.exec(query);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;
}
