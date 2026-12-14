import pg from "pg";

const { Pool } = pg;

const globalForDb = globalThis;

export const db =
  globalForDb.__impactBeaconDb ||
  new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 8,
    idleTimeoutMillis: 30_000
  });

if (process.env.NODE_ENV !== "production") globalForDb.__impactBeaconDb = db;

export async function query(text, values = []) {
  return db.query(text, values);
}

export async function transaction(callback) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
