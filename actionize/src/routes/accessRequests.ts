import { Router, Request, Response } from "express";
import { pool } from "../db";
import { authenticate } from "../auth";
import { requirePermission } from "../rbac";

const router = Router();

// ─── GET /access-requests ────────────────────────────────────────────────────

router.get("/", authenticate, requirePermission("access_requests.manage"), async (req: Request, res: Response) => {
  try {
    const { status = "pending" } = req.query;

    const { rows } = await pool.query(
      `SELECT ar.*, u.name as requester_name, u.email as requester_email,
              approver.name as approver_name
       FROM access_requests ar
       JOIN users u ON ar.user_id = u.id
       LEFT JOIN users approver ON ar.approved_by_id = approver.id
       WHERE ar.status = $1
       ORDER BY ar.requested_at DESC`,
      [status]
    );

    res.json({ requests: rows });
  } catch (err) {
    console.error("[Access] Fetch requests error:", err);
    res.status(500).json({ error: "Failed to fetch access requests." });
  }
});

// ─── POST /access-requests ───────────────────────────────────────────────────

router.post("/", authenticate, async (req: Request, res: Response) => {
  const { resourceType, resourceId, reason } = req.body;

  if (!resourceType) {
    res.status(400).json({ error: "resourceType is required." });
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
      `INSERT INTO access_requests (user_id, resource_type, resource_id, reason, status)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING *`,
      [req.user!.id, resourceType, resourceId || null, reason || ""]
    );

    // Notify admins (log for now, would send email in production)
    console.log(`[Access Request] ${req.user!.email} requested access to ${resourceType}: ${reason}`);

    res.status(201).json({ request: rows[0] });
  } catch (err) {
    console.error("[Access] Create request error:", err);
    res.status(500).json({ error: "Failed to create access request." });
  }
});

// ─── PUT /access-requests/:id ────────────────────────────────────────────────

router.put("/:id", authenticate, requirePermission("access_requests.manage"), async (req: Request, res: Response) => {
  const { id } = req.params;
  const { status } = req.body;

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(id)) {
    res.status(400).json({ error: "Invalid request ID format. Must be UUID.", received: id });
    return;
  }

  if (!["approved", "denied"].includes(status)) {
    res.status(400).json({ error: "status must be 'approved' or 'denied'." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `UPDATE access_requests
       SET status = $1, approved_by_id = $2, approved_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status, req.user!.id, id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "Access request not found." });
      return;
    }

    // Log the decision
    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, resource_id, changes)
       VALUES ($1, 'access_request_${status}', 'access_request', $2, $3)`,
      [req.user!.id, id, JSON.stringify({ status, approvedBy: req.user!.id })]
    );

    res.json({ request: rows[0] });
  } catch (err) {
    console.error("[Access] Update request error:", err);
    res.status(500).json({ error: "Failed to update access request." });
  }
});

export default router;
