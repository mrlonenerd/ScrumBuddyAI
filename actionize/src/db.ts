import { Pool } from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set in environment variables.");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }, // Required for Render PostgreSQL
});

pool.on("error", (err) => {
  console.error("[DB] Unexpected pool error:", err.message);
});

export async function testConnection(): Promise<void> {
  const { rows } = await pool.query<{ now: Date }>("SELECT NOW() AS now");
  console.log(`[DB] Connected — server time: ${rows[0].now.toISOString()}`);
}
