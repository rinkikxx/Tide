import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { readFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const url = process.env.DATABASE_URL;
const directory = process.env.TIDE_DATA ?? join(homedir(), ".local/share/tide/postgres");
if (!url) await mkdir(directory, { recursive: true, mode: 0o700 });

const pool = url ? new pg.Pool({ connectionString: url }) : null;
const local = pool ? null : new PGlite(directory);
const schema = await readFile(new URL("../supabase/accounts.sql", import.meta.url), "utf8");
if (pool) await pool.query(schema);
else await local!.exec(schema);

export async function query<T>(sql: string, values: string[] = []): Promise<T | undefined> {
    const result = pool ? await pool.query(sql, values) : await local!.query<T>(sql, values);
    return result.rows[0] as T | undefined;
}

export async function disconnect() {
    if (pool) await pool.end();
    else await local!.close();
}
