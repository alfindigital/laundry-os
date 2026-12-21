import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "fs";
import path from "path";
import * as schema from "../../src/db/schema";

/**
 * Builds a throwaway SQLite database (migration + dummy seed data) for tests
 * that go through the real API routes. The path comes from DATABASE_URL,
 * which vitest.config.ts points at the OS temp dir. No .db file is committed.
 */
export default async function setup() {
  const dbPath = process.env.DATABASE_URL;
  if (!dbPath) throw new Error("DATABASE_URL must be set by vitest.config.ts");

  for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(dbPath + suffix, { force: true });

  const client = new Database(dbPath);
  client.pragma("journal_mode = WAL");
  client.pragma("foreign_keys = ON");

  const ddl = fs.readFileSync(
    path.resolve(__dirname, "../../src/db/migrations/0000_low_lord_hawal.sql"),
    "utf-8"
  );
  for (const stmt of ddl.split("--> statement-breakpoint")) {
    if (stmt.trim()) client.exec(stmt.trim());
  }

  const { seed } = await import("../../src/db/seed");
  const log = console.log;
  console.log = () => {};
  try {
    await seed(drizzle(client, { schema }) as any);
  } finally {
    console.log = log;
    client.close();
  }

  // Best effort: on Windows a worker may still hold the file; the next run recreates it anyway.
  return () => {
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(dbPath + suffix, { force: true });
      } catch {
        /* ignore */
      }
    }
  };
}
