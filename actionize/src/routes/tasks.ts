import { Router, Request, Response } from "express";
import { pool } from "../db";
import { DbTask, Priority } from "../types";

const router = Router();

// GET /tasks/:id — fetch a single task by id
router.get("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const { rows } = await pool.query<DbTask>(
      "SELECT * FROM tasks WHERE id = $1",
      [id]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    res.json({ task: rows[0] });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// PATCH /tasks/:id — partial update of a task
// Accepted fields: status, assignee_id, assignee_name, assignee_role, priority, due_date
router.patch("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  const {
    status,
    assignee_id,
    assignee_name,
    assignee_role,
    priority,
    due_date,
  } = req.body as {
    status?: "pending" | "in_progress" | "done" | "blocked";
    assignee_id?: string;
    assignee_name?: string;
    assignee_role?: string;
    priority?: Priority;
    due_date?: string;
  };

  const setClauses: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (status !== undefined)       { setClauses.push(`status = $${i++}`);        values.push(status); }
  if (assignee_id !== undefined)  { setClauses.push(`assignee_id = $${i++}`);   values.push(assignee_id); }
  if (assignee_name !== undefined){ setClauses.push(`assignee_name = $${i++}`); values.push(assignee_name); }
  if (assignee_role !== undefined){ setClauses.push(`assignee_role = $${i++}`); values.push(assignee_role); }
  if (priority !== undefined)     { setClauses.push(`priority = $${i++}`);      values.push(priority); }
  if (due_date !== undefined)     { setClauses.push(`due_date = $${i++}`);      values.push(due_date); }

  if (setClauses.length === 0) {
    res.status(400).json({ error: "No fields to update." });
    return;
  }

  values.push(id);
  try {
    const { rows } = await pool.query<DbTask>(
      `UPDATE tasks SET ${setClauses.join(", ")} WHERE id = $${i} RETURNING *`,
      values
    );
    if (rows.length === 0) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    res.json({ task: rows[0] });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
