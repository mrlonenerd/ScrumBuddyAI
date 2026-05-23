import { Router, Request, Response } from "express";
import { pool } from "../db";
import { authenticate } from "../auth";
import { requirePermission } from "../rbac";

const router = Router();

// ─── GET /activity ───────────────────────────────────────────────────────────

router.get("/", authenticate, async (req: Request, res: Response) => {
  try {
    const { filter = "all", limit = 50 } = req.query;
    const userId = req.user!.id;

    let query = `
      SELECT al.*, u.name as actor_name, u.email as actor_email
      FROM activity_log al
      LEFT JOIN users u ON al.user_id = u.id
    `;

    const conditions: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    switch (filter) {
      case "mine":
        conditions.push(`al.user_id = $${paramCount}`);
        values.push(userId);
        paramCount++;
        break;
      case "assigned_to_me":
        conditions.push(`al.action LIKE '%assigned%' AND al.changes::text LIKE '%' || $${paramCount} || '%'`);
        values.push(userId);
        paramCount++;
        break;
      case "assigned_by_me":
        conditions.push(`al.action LIKE '%assigned%' AND al.user_id = $${paramCount}`);
        values.push(userId);
        paramCount++;
        break;
      case "mentions":
        conditions.push(`al.changes->>'mentioned_user_id' = $${paramCount}`);
        values.push(userId);
        paramCount++;
        break;
      default:
        // "all" - show team activity (no filter)
        break;
    }

    if (conditions.length > 0) {
      query += ` WHERE ${conditions.join(" AND ")}`;
    }

    query += ` ORDER BY al.created_at DESC LIMIT $${paramCount}`;
    values.push(Number(limit));

    const { rows } = await pool.query(query, values);

    res.json({
      activities: rows,
      total: rows.length,
      filter,
    });
  } catch (err) {
    console.error("[Activity] Fetch error:", err);
    res.status(500).json({ error: "Failed to fetch activity." });
  }
});

// ─── POST /activity/log ──────────────────────────────────────────────────────

router.post("/log", authenticate, requirePermission("tasks.view_own"), async (req: Request, res: Response) => {
  const { action, resourceType, resourceId, changes } = req.body;

  if (!action) {
    res.status(400).json({ error: "action is required." });
    return;
  }

  // Validate resourceId is UUID if provided
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (resourceId && typeof resourceId === "string" && !uuidRegex.test(resourceId)) {
    res.status(400).json({ error: "resourceId must be a valid UUID.", received: resourceId });
    return;
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, resource_id, changes, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        req.user!.id,
        action,
        resourceType || null,
        resourceId || null,
        changes ? JSON.stringify(changes) : "{}",
        req.ip,
      ]
    );

    res.status(201).json({ activity: rows[0] });
  } catch (err) {
    console.error("[Activity] Log error:", err);
    res.status(500).json({ error: "Failed to log activity." });
  }
});

export default router;
