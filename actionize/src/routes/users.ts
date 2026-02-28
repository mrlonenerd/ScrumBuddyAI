import { Router, Request, Response } from "express";
import { pool } from "../db";
import { DbUser } from "../types";

const router = Router();

// GET /users
router.get("/", async (_req: Request, res: Response) => {
  try {
    const { rows } = await pool.query<DbUser>(
      "SELECT id, name, role, responsibilities, created_at FROM users ORDER BY created_at ASC"
    );
    res.json({ users: rows });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// POST /users — { name, role, responsibilities: string[] }
router.post("/", async (req: Request, res: Response) => {
  const { name, role, responsibilities } = req.body as Partial<DbUser>;

  if (!name || !role || !Array.isArray(responsibilities)) {
    res.status(400).json({ error: "name, role, and responsibilities[] are required." });
    return;
  }

  try {
    const { rows } = await pool.query<DbUser>(
      "INSERT INTO users (name, role, responsibilities) VALUES ($1, $2, $3) RETURNING *",
      [name.trim(), role.trim(), responsibilities.map((r) => r.trim()).filter(Boolean)]
    );
    res.status(201).json({ user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// PUT /users/:id — partial update
router.put("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, role, responsibilities } = req.body as Partial<DbUser>;

  const updates: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (name !== undefined)             { updates.push(`name = $${i++}`);             values.push(name.trim()); }
  if (role !== undefined)             { updates.push(`role = $${i++}`);             values.push(role.trim()); }
  if (responsibilities !== undefined) { updates.push(`responsibilities = $${i++}`); values.push(responsibilities.map((r) => r.trim()).filter(Boolean)); }

  if (updates.length === 0) {
    res.status(400).json({ error: "No fields to update." });
    return;
  }

  values.push(id);
  try {
    const { rows } = await pool.query<DbUser>(
      `UPDATE users SET ${updates.join(", ")} WHERE id = $${i} RETURNING *`,
      values
    );
    if (rows.length === 0) { res.status(404).json({ error: "User not found." }); return; }
    res.json({ user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// DELETE /users/:id
router.delete("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const result = await pool.query("DELETE FROM users WHERE id = $1", [id]);
    if (result.rowCount === 0) { res.status(404).json({ error: "User not found." }); return; }
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
