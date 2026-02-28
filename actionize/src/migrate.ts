import { pool } from "./db";

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await client.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(255) NOT NULL,
        role VARCHAR(255) NOT NULL,
        responsibilities TEXT[] NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS meetings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        transcript TEXT NOT NULL,
        participants TEXT[] NOT NULL,
        summary TEXT,
        total_tasks INT DEFAULT 0,
        total_blockers INT DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS tasks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        meeting_id UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        title VARCHAR(500) NOT NULL,
        description TEXT,
        assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
        assignee_name VARCHAR(255),
        assignee_role VARCHAR(255),
        due_date DATE,
        priority VARCHAR(20) CHECK (priority IN ('low', 'medium', 'high')),
        trello_card_id VARCHAR(255),
        trello_card_url VARCHAR(500),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Seed default team members — idempotent (safe to run on every restart)
    const seeds = [
      { name: "Rahul",  role: "Backend Developer",  resp: ["API","Database","Server","backend","REST","Node"] },
      { name: "Priya",  role: "Frontend Developer", resp: ["UI","React","Frontend","CSS","design","component"] },
      { name: "Arun",   role: "DevOps Engineer",    resp: ["Deployment","Infrastructure","CI/CD","Docker","pipeline","cloud"] },
      { name: "Meena",  role: "Product Manager",    resp: ["Planning","Coordination","Reporting","roadmap","stakeholder","sprint"] },
    ];

    for (const u of seeds) {
      await client.query(
        `INSERT INTO users (name, role, responsibilities)
         SELECT $1::VARCHAR, $2::VARCHAR, $3::TEXT[]
         WHERE NOT EXISTS (SELECT 1 FROM users WHERE name = $1::VARCHAR)`,
        [u.name, u.role, u.resp]
      );
    }

    await client.query("COMMIT");
    console.log("[DB] Migrations complete.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
