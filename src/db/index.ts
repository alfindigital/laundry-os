import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { uuidv7 } from "uuidv7";

export { uuidv7 };
export const generateId = (): string => uuidv7();

const dbPath = process.env.DATABASE_URL || "./laundry.db";

export const sqlite = new Database(dbPath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

export const db = drizzle(sqlite, { schema });

export function createDatabase(path: string = "./laundry.db") {
  const client = new Database(path);
  client.pragma("journal_mode = WAL");
  client.pragma("foreign_keys = ON");
  return {
    client,
    db: drizzle(client, { schema }),
  };
}

export * from "./schema";
export default db;
