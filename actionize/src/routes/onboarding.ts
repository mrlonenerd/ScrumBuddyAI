import { Router, Request, Response } from "express";
import { pool } from "../db";
import { authenticate } from "../auth";
import { requirePermission } from "../rbac";
import crypto from "crypto";

const router = Router();

const STEP_NAMES = [
  "step_1_role",
  "step_2_profile",
  "step_3_responsibilities",
  "step_4_notifications",
  "step_5_team",
  "step_6_integrations",
  "step_7_task",
  "step_8_complete",
] as const;

const TOTAL_STEPS = STEP_NAMES.length;

function getStepIndex(step: string): number {
  return STEP_NAMES.indexOf(step as any);
}

// ─── (STATUS routes - no conflict) ──────────────────────────────────────────────

router.get("/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed, onboarding_step,
              onboarding_started_at, onboarding_completed_at
       FROM users WHERE id = $1`,
      [req.user!.id]
    );
    const user = rows[0];
    const started = !!user?.onboarding_started;
    const completed = !!user?.onboarding_completed;
    const current_step = user?.onboarding_step ?? 0;
    const progress_pct = completed ? 100 : Math.round((current_step / TOTAL_STEPS) * 100);
    const current_step_name = current_step > 0 && current_step <= TOTAL_STEPS
      ? STEP_NAMES[current_step - 1]
      : null;

    res.json({
      started,
      completed,
      current_step,
      progress_pct,
      current_step_name,
    } as import("../types").OnboardingStatus);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/progress/:step", authenticate, async (req: Request, res: Response) => {
  try {
    const { step } = req.params;
    const { rows } = await pool.query(
      `SELECT step, step_data, completed_at, skipped_at
       FROM onboarding_progress
       WHERE user_id = $1 AND step = $2`,
      [req.user!.id, step]
    );
    if (rows.length === 0) {
      res.json({ step, step_data: {}, completed_at: null, skipped_at: null });
      return;
    }
    res.json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/summary", authenticate, async (req: Request, res: Response) => {
  try {
    const progress = await pool.query(
      `SELECT step, completed_at, skipped_at FROM onboarding_progress WHERE user_id = $1`,
      [req.user!.id]
    );

    const skips = await pool.query(
      `SELECT COUNT(*) as count FROM onboarding_skips WHERE user_id = $1`,
      [req.user!.id]
    );

    const integrations = await pool.query(
      `SELECT COUNT(*) as count FROM user_integrations WHERE user_id = $1`,
      [req.user!.id]
    );

    const tasks = await pool.query(
      `SELECT COUNT(*) as count FROM tasks WHERE assignee_id = $1`,
      [req.user!.id]
    );

    const steps = STEP_NAMES.map((s) => {
      const p = progress.rows.find((r: any) => r.step === s);
      return {
        step: s,
        status: p?.completed_at ? "completed" : p?.skipped_at ? "skipped" : "pending",
        completed_at: p?.completed_at || p?.skipped_at || null,
      };
    });

    const stepsCompleted = steps.filter((s) => s.status === "completed").length;
    const stepsSkipped = steps.filter((s) => s.status === "skipped").length;

    res.json({
      steps_completed: stepsCompleted,
      steps_skipped: stepsSkipped,
      total_steps: TOTAL_STEPS,
      integrations_connected: parseInt(integrations.rows[0]?.count || "0"),
      tasks_created: parseInt(tasks.rows[0]?.count || "0"),
      steps,
    } as import("../types").OnboardingSummary);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── SPECIFIC STEP ROUTES (before parameterized routes to avoid conflicts) ─────

// Step 1: Role
router.post("/step-1/role", authenticate, async (req: Request, res: Response) => {
  try {
    const { role, customRole } = req.body as import("../types").RoleSelection;
    if (!role) {
      res.status(400).json({ error: "Role is required" });
      return;
    }

    const finalRole = role === "Other" && customRole ? customRole : role;

    await pool.query(`UPDATE users SET role = $1, onboarding_step = 1, onboarding_started = true, onboarding_started_at = NOW() WHERE id = $2`, [finalRole, req.user!.id]);

    await pool.query(
      `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, updated_at = NOW()`,
      [req.user!.id, finalRole]
    );

    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, completed_at)
       VALUES ($1, 'step_1_role', $2, NOW())
       ON CONFLICT (user_id, step) DO UPDATE SET step_data = EXCLUDED.step_data, completed_at = NOW(), skipped_at = NULL`,
      [req.user!.id, JSON.stringify({ role: finalRole })]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, changes)
       VALUES ($1, 'onboarding_role_selected', 'onboarding', $2)`,
      [req.user!.id, JSON.stringify({ role: finalRole })]
    );

    res.json({ message: "Role saved", role: finalRole });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Step 2: Profile
router.post("/step-2/profile", authenticate, async (req: Request, res: Response) => {
  try {
    const { name, title, timezone, bio, avatar_url, useGravatar } = req.body as import("../types").ProfileSetup;
    let finalAvatar = avatar_url;

    if (useGravatar) {
      const email = req.user!.email;
      const hash = crypto.createHash("md5").update(email.toLowerCase().trim()).digest("hex");
      finalAvatar = `https://gravatar.com/avatar/${hash}`;
    }

    if (name) {
      await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name, req.user!.id]);
    }

    await pool.query(
      `INSERT INTO user_profiles (user_id, avatar_url, title, timezone, bio)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id)
       DO UPDATE SET avatar_url = COALESCE($2, user_profiles.avatar_url),
                     title = COALESCE($3, user_profiles.title),
                     timezone = COALESCE($4, user_profiles.timezone),
                     bio = COALESCE($5, user_profiles.bio),
                     updated_at = NOW()`,
      [req.user!.id, finalAvatar, title, timezone || "UTC", bio]
    );

    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, completed_at)
       VALUES ($1, 'step_2_profile', $2, NOW())
       ON CONFLICT (user_id, step) DO UPDATE SET step_data = EXCLUDED.step_data, completed_at = NOW(), skipped_at = NULL`,
      [req.user!.id, JSON.stringify({ name, title, timezone, bio, avatar_url: finalAvatar })]
    );

    await pool.query(
      `UPDATE users SET onboarding_step = 2 WHERE id = $1 AND onboarding_step < 2`,
      [req.user!.id]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, changes)
       VALUES ($1, 'profile_setup_complete', 'onboarding', $2)`,
      [req.user!.id, JSON.stringify({ name, title, timezone })]
    );

    res.json({ message: "Profile saved", avatar_url: finalAvatar });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Step 3: Responsibilities
router.post("/step-3/responsibilities", authenticate, async (req: Request, res: Response) => {
  try {
    const { responsibilities, capacity, skill_level } = req.body as import("../types").ResponsibilitiesSetup;

    const assignmentScore = {
      keywords: responsibilities || [],
      capacity: capacity || "medium",
      skill_level: skill_level || "mid",
    };

    await pool.query(
      `INSERT INTO user_roles (user_id, responsibilities, capacity, skill_level, assignment_score)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id)
       DO UPDATE SET responsibilities = $2, capacity = $3, skill_level = $4,
                     assignment_score = $5, updated_at = NOW()`,
      [req.user!.id, responsibilities, capacity, skill_level, JSON.stringify(assignmentScore)]
    );

    await pool.query(
      `UPDATE users SET responsibilities = $1, onboarding_step = 3 WHERE id = $2 AND onboarding_step < 3`,
      [responsibilities, req.user!.id]
    );

    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, completed_at)
       VALUES ($1, 'step_3_responsibilities', $2, NOW())
       ON CONFLICT (user_id, step) DO UPDATE SET step_data = EXCLUDED.step_data, completed_at = NOW(), skipped_at = NULL`,
      [req.user!.id, JSON.stringify({ responsibilities, capacity, skill_level })]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, changes)
       VALUES ($1, 'responsibilities_configured', 'onboarding', $2)`,
      [req.user!.id, JSON.stringify({ responsibilities, capacity, skill_level })]
    );

    res.json({ message: "Responsibilities saved" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Step 4: Notifications
router.post("/step-4/notifications", authenticate, async (req: Request, res: Response) => {
  try {
    const { email_enabled, email_frequency, inapp_enabled, inapp_sound, slack_enabled, quiet_hours_start, quiet_hours_end, critical_alerts } =
      req.body as import("../types").NotificationPreferencesSetup;

    const channels = { email: email_enabled, inapp: inapp_enabled, slack: slack_enabled };
    const settings = {
      email_frequency: email_frequency || "digest",
      inapp_sound: inapp_sound ?? true,
      critical_alerts: critical_alerts || [],
    };

    await pool.query(
      `INSERT INTO notification_preferences (user_id, channels, settings, email_frequency, inapp_sound, quiet_hours_start, quiet_hours_end)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id)
       DO UPDATE SET channels = $2, settings = $3, email_frequency = $4, inapp_sound = $5,
                     quiet_hours_start = $6, quiet_hours_end = $7, updated_at = NOW()`,
      [req.user!.id, JSON.stringify(channels), JSON.stringify(settings), email_frequency || "digest", inapp_sound ?? true, quiet_hours_start || null, quiet_hours_end || null]
    );

    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, completed_at)
       VALUES ($1, 'step_4_notifications', $2, NOW())
       ON CONFLICT (user_id, step) DO UPDATE SET step_data = EXCLUDED.step_data, completed_at = NOW(), skipped_at = NULL`,
      [req.user!.id, JSON.stringify({ email_enabled, email_frequency, inapp_enabled, inapp_sound, slack_enabled, quiet_hours_start, quiet_hours_end })]
    );

    await pool.query(
      `UPDATE users SET onboarding_step = 4 WHERE id = $1 AND onboarding_step < 4`,
      [req.user!.id]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, changes)
       VALUES ($1, 'notification_preferences_set', 'onboarding', $2)`,
      [req.user!.id, JSON.stringify({ email_enabled, email_frequency })]
    );

    res.json({ message: "Notification preferences saved" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Step 5: Team confirm
router.post("/step-5/team-confirm", authenticate, async (req: Request, res: Response) => {
  try {
    const { team_id, confirmed } = req.body as import("../types").TeamConfirmData;

    if (team_id) {
      await pool.query(
        `UPDATE team_members SET confirmed_onboarding = true WHERE user_id = $1 AND team_id = $2`,
        [req.user!.id, team_id]
      );
    }

    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, completed_at)
       VALUES ($1, 'step_5_team', $2, NOW())
       ON CONFLICT (user_id, step) DO UPDATE SET step_data = EXCLUDED.step_data, completed_at = NOW(), skipped_at = NULL`,
      [req.user!.id, JSON.stringify({ team_id, confirmed })]
    );

    await pool.query(
      `UPDATE users SET onboarding_step = 5 WHERE id = $1 AND onboarding_step < 5`,
      [req.user!.id]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, changes)
       VALUES ($1, 'team_confirmed', 'onboarding', $2)`,
      [req.user!.id, JSON.stringify({ team_id })]
    );

    if (req.body?.invite_members?.length) {
      for (const invite of req.body.invite_members) {
        const token = crypto.randomBytes(32).toString("hex");
        await pool.query(
          `INSERT INTO invitations (email, invited_by_id, team_id, role_suggested, token, expires_at)
           VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '7 days')`,
          [invite.email, req.user!.id, team_id, invite.role, token]
        );
      }
    }

    res.json({ message: "Team confirmed" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Step 7: First task
router.post("/step-7/task", authenticate, async (req: Request, res: Response) => {
  try {
    const { title, description, priority, due_date } = req.body as import("../types").FirstTaskData;

    if (!title) {
      res.status(400).json({ error: "Task title is required" });
      return;
    }

    const { rows } = await pool.query(
      `INSERT INTO tasks (title, description, assignee_id, assignee_name, priority, due_date, meeting_id, status)
       VALUES ($1, $2, $3, (SELECT name FROM users WHERE id = $3), $4, $5, NULL, 'pending')
       RETURNING id`,
      [title, description || null, req.user!.id, priority || "normal", due_date || null]
    );

    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, completed_at)
       VALUES ($1, 'step_7_task', $2, NOW())
       ON CONFLICT (user_id, step) DO UPDATE SET step_data = EXCLUDED.step_data, completed_at = NOW(), skipped_at = NULL`,
      [req.user!.id, JSON.stringify({ task_id: rows[0].id, title })]
    );

    await pool.query(
      `UPDATE users SET onboarding_step = 7 WHERE id = $1 AND onboarding_step < 7`,
      [req.user!.id]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, resource_id, changes)
       VALUES ($1, 'first_task_created', 'task', $2, $3)`,
      [req.user!.id, rows[0].id, JSON.stringify({ title })]
    );

    res.json({ message: "First task created", task_id: rows[0].id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Step 8: Complete
router.post("/step-8/complete", authenticate, async (req: Request, res: Response) => {
  try {
    const stepsDone = await pool.query(
      `SELECT COUNT(*) as count FROM onboarding_progress WHERE user_id = $1 AND completed_at IS NOT NULL`,
      [req.user!.id]
    );

    const integrations = await pool.query(
      `SELECT COUNT(*) as count FROM user_integrations WHERE user_id = $1`,
      [req.user!.id]
    );

    const tasksCreated = await pool.query(
      `SELECT COUNT(*) as count FROM tasks WHERE assignee_id = $1`,
      [req.user!.id]
    );

    const firstTask = await pool.query(
      `SELECT COUNT(*) as count FROM onboarding_progress WHERE user_id = $1 AND step = 'step_7_task' AND completed_at IS NOT NULL`,
      [req.user!.id]
    );

    // Step 1: Save progress
    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, completed_at)
       VALUES ($1, 'step_8_complete', $2, NOW())
       ON CONFLICT (user_id, step) DO UPDATE SET step_data = EXCLUDED.step_data, completed_at = NOW()`,
      [req.user!.id, JSON.stringify({ completed: true })]
    );

    // Step 2: Upsert analytics
    await pool.query(
      `INSERT INTO onboarding_analytics (user_id, steps_completed, steps_skipped, integrations_connected, first_task_created, completion_date)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (user_id)
       DO UPDATE SET steps_completed = $2, steps_skipped = $3, integrations_connected = $4, first_task_created = $5, completion_date = NOW()`,
      [
        req.user!.id,
        parseInt(stepsDone.rows[0]?.count || "0"),
        0,
        parseInt(integrations.rows[0]?.count || "0"),
        parseInt(firstTask.rows[0]?.count || "0") > 0,
      ]
    );

    // Step 3: Log activity
    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, changes)
       VALUES ($1, 'onboarding_completed', 'onboarding', $2)`,
      [req.user!.id, JSON.stringify({ steps_completed: stepsDone.rows[0]?.count, tasks_created: tasksCreated.rows[0]?.count })]
    );

    // Step 4: Update team count (ignore failure if column doesn't exist)
    try {
      await pool.query(
        `UPDATE teams SET member_onboarded_count = (
          SELECT COUNT(*) FROM team_members WHERE team_id = teams.id AND confirmed_onboarding = true
        )`
      );
    } catch { /* column may not exist yet */ }

    // Step 5: Mark user as completed (LAST — after all other work succeeds)
    await pool.query(
      `UPDATE users SET onboarding_completed = true, onboarding_completed_at = NOW(), onboarding_step = 8 WHERE id = $1`,
      [req.user!.id]
    );

    res.json({
      message: "Onboarding complete! Welcome to Actionize.",
      stats: {
        steps_completed: parseInt(stepsDone.rows[0]?.count || "0"),
        integrations_connected: parseInt(integrations.rows[0]?.count || "0"),
        tasks_created: parseInt(tasksCreated.rows[0]?.count || "0"),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── PARAMETERIZED ROUTES (registered AFTER specific step routes) ───────────────

router.post("/:step/complete", authenticate, async (req: Request, res: Response) => {
  try {
    const { step } = req.params;
    const stepIndex = getStepIndex(step);
    if (stepIndex === -1) {
      res.status(400).json({ error: `Unknown step: ${step}` });
      return;
    }

    const stepNumber = stepIndex + 1;
    const stepData = req.body || {};

    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, completed_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id, step)
       DO UPDATE SET step_data = EXCLUDED.step_data, completed_at = NOW(), skipped_at = NULL`,
      [req.user!.id, step, JSON.stringify(stepData)]
    );

    await pool.query(
      `UPDATE users SET onboarding_step = GREATEST(onboarding_step, $1) WHERE id = $2`,
      [stepNumber, req.user!.id]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action, resource_type, changes)
       VALUES ($1, $2, 'onboarding', $3)`,
      [req.user!.id, `onboarding_${step}_complete`, JSON.stringify({ step, data: stepData })]
    );

    res.json({ message: `Step ${step} completed`, next_step: stepNumber < TOTAL_STEPS ? STEP_NAMES[stepNumber] : null });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:step/skip", authenticate, async (req: Request, res: Response) => {
  try {
    const { step } = req.params;
    const reason = req.body?.reason || "skipped";
    const stepIndex = getStepIndex(step);
    if (stepIndex === -1) {
      res.status(400).json({ error: `Unknown step: ${step}` });
      return;
    }

    const stepNumber = stepIndex + 1;
    const stepData = req.body?.data || {};

    await pool.query(
      `INSERT INTO onboarding_progress (user_id, step, step_data, skipped_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id, step)
       DO UPDATE SET step_data = EXCLUDED.step_data, skipped_at = NOW()`,
      [req.user!.id, step, JSON.stringify(stepData)]
    );

    await pool.query(
      `INSERT INTO onboarding_skips (user_id, step, reason) VALUES ($1, $2, $3)`,
      [req.user!.id, step, reason]
    );

    await pool.query(
      `UPDATE users SET onboarding_step = GREATEST(onboarding_step, $1) WHERE id = $2`,
      [stepNumber, req.user!.id]
    );

    res.json({ message: `Step ${step} skipped`, next_step: stepNumber < TOTAL_STEPS ? STEP_NAMES[stepNumber] : null });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /onboarding/integrations ───────────────────────────────────────────────

router.get("/integrations", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT integration_type, connected_at, metadata FROM user_integrations WHERE user_id = $1 ORDER BY connected_at DESC`,
      [req.user!.id]
    );
    res.json({ integrations: rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /onboarding/integrations/connect ──────────────────────────────────────

router.post("/integrations/connect", authenticate, async (req: Request, res: Response) => {
  try {
    const { integration_type, token, metadata } = req.body as {
      integration_type: string;
      token?: string;
      metadata?: Record<string, unknown>;
    };
    if (!integration_type) {
      res.status(400).json({ error: "integration_type is required" });
      return;
    }

    await pool.query(
      `INSERT INTO user_integrations (user_id, integration_type, token, metadata, connected_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (user_id, integration_type)
       DO UPDATE SET token = $3, metadata = $4, connected_at = NOW()`,
      [req.user!.id, integration_type, token || "pending", metadata ? JSON.stringify(metadata) : "{}"]
    );

    res.json({ message: `${integration_type} connected` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Admin ──────────────────────────────────────────────────────────────────────

router.get("/admin/analytics", authenticate, requirePermission("users.manage"), async (_req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        COUNT(user_id) as total_users,
        COUNT(CASE WHEN completion_date IS NOT NULL THEN 1 END) as completed,
        COALESCE(AVG(steps_completed), 0) as avg_steps,
        COALESCE(AVG(integrations_connected), 0) as avg_integrations,
        COUNT(CASE WHEN first_task_created THEN 1 END) as with_first_task
      FROM onboarding_analytics
    `);
    res.json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/admin/reset-onboarding/:userId", authenticate, requirePermission("users.manage"), async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(userId)) {
      res.status(400).json({ error: "Invalid user ID format" });
      return;
    }

    await pool.query(`DELETE FROM onboarding_progress WHERE user_id = $1`, [userId]);
    await pool.query(`DELETE FROM onboarding_skips WHERE user_id = $1`, [userId]);
    await pool.query(`DELETE FROM onboarding_analytics WHERE user_id = $1`, [userId]);
    await pool.query(
      `UPDATE users SET onboarding_started = false, onboarding_completed = false,
       onboarding_completed_at = NULL, onboarding_step = 0, onboarding_started_at = NULL
       WHERE id = $1`,
      [userId]
    );

    res.json({ message: "Onboarding reset for user" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
