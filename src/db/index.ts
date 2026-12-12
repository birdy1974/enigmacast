import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { schema } from "./schema";

const globalForDb = globalThis as typeof globalThis & { enigmacastPool?: Pool };

export const pool = globalForDb.enigmacastPool ?? new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 3000,
  idleTimeoutMillis: 30_000,
});

if (process.env.NODE_ENV !== "production") globalForDb.enigmacastPool = pool;

export const db = drizzle(pool, { schema });
