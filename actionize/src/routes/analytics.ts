import { Router, Request, Response } from "express";
import { pool } from "../db";
import { authenticate } from "../auth";
import { requirePermission } from "../rbac";

const router = Router();

// ─── GET /analytics/users ────────────────────────────────────────────────────

router.get("/users", authenticate, requirePermission("analytics.view"), async (req: Request, res: Response) => {
  try {
    const { period = "30" } = req.query;
    const days = Number(period);

    // User growth
    const { rows: growthRows } = await pool.query(
      `SELECT
        DATE(created_at) as date,
        COUNT(*) as new_users
       FROM users
       WHERE created_at >= NOW() - INTERVAL '${days} days'
       AND deleted_at IS NULL
       GROUP BY DATE(created_at)
       ORDER BY date ASC`
    );

    // Active users
    const { rows: activeRows } = await pool.query(
      `SELECT
        COUNT(DISTINCT user_id) as active_users,
        COUNT(*) as total_logins
       FROM activity_log
       WHERE action = 'login'
       AND created_at >= NOW() - INTERVAL '${days} days'`
    );

    // User role distribution
    const { rows: roleDist } = await pool.query(
      `SELECT role, COUNT(*) as count
       FROM users
       WHERE deleted_at IS NULL
       GROUP BY role
       ORDER BY count DESC`
    );

    // Email verification rate
    const { rows: verificationRows } = await pool.query(
      `SELECT
        COUNT(*) as total,
        COUNT(CASE WHEN email_verified = true THEN 1 END) as verified,
        ROUND(100.0 * COUNT(CASE WHEN email_verified = true THEN 1 END) / NULLIF(COUNT(*), 0), 1) as verification_rate
       FROM users
       WHERE deleted_at IS NULL`
    );

    // Onboarding completion rate
    const { rows: onboardingRows } = await pool.query(
      `SELECT
        COUNT(*) as total,
        COUNT(CASE WHEN onboarding_completed = true THEN 1 END) as completed,
        ROUND(100.0 * COUNT(CASE WHEN onboarding_completed = true THEN 1 END) / NULLIF(COUNT(*), 0), 1) as completion_rate
       FROM users
       WHERE deleted_at IS NULL`
    );

    res.json({
      userGrowth: growthRows,
      activeUsers: activeRows[0],
      roleDistribution: roleDist,
      emailVerificationRate: verificationRows[0],
      onboardingCompletionRate: onboardingRows[0],
      period: `${days} days`,
    });
  } catch (err) {
    console.error("[Analytics] Users error:", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: `Failed to fetch user analytics: ${message}` });
  }
});

// ─── GET /analytics/engagement ───────────────────────────────────────────────

router.get("/engagement", authenticate, requirePermission("analytics.view"), async (req: Request, res: Response) => {
  try {
    const { period = "30" } = req.query;
    const days = Number(period);

    // Task completion velocity
    const { rows: taskVelocity } = await pool.query(
      `SELECT
        COUNT(*) as total_tasks,
        COUNT(CASE WHEN status = 'done' THEN 1 END) as completed_tasks,
        COUNT(CASE WHEN status = 'in_progress' THEN 1 END) as in_progress_tasks,
        COUNT(CASE WHEN status = 'blocked' THEN 1 END) as blocked_tasks,
        COUNT(CASE WHEN status = 'pending' THEN 1 END) as pending_tasks,
        ROUND(100.0 * COUNT(CASE WHEN status = 'done' THEN 1 END) / NULLIF(COUNT(*), 0), 1) as completion_rate
       FROM tasks
       WHERE created_at >= NOW() - INTERVAL '${days} days'`
    );

    // Meeting processing frequency
    const { rows: meetingFreq } = await pool.query(
      `SELECT
        COUNT(*) as total_meetings,
        ROUND(AVG(total_tasks), 1) as avg_tasks_per_meeting,
        ROUND(AVG(total_blockers), 1) as avg_blockers_per_meeting
       FROM meetings
       WHERE created_at >= NOW() - INTERVAL '${days} days'`
    );

    // Integration usage
    const { rows: integrationUsage } = await pool.query(
      `SELECT
        COUNT(DISTINCT CASE WHEN trello_card_id IS NOT NULL THEN id END) as trello_cards,
        COUNT(DISTINCT CASE WHEN jira_issue_key IS NOT NULL THEN id END) as jira_issues
       FROM tasks
       WHERE created_at >= NOW() - INTERVAL '${days} days'`
    );

    // Activity heatmap (by day of week)
    const { rows: activityHeatmap } = await pool.query(
      `SELECT
        EXTRACT(DOW FROM created_at) as day_of_week,
        COUNT(*) as activity_count
       FROM activity_log
       WHERE created_at >= NOW() - INTERVAL '${days} days'
       GROUP BY EXTRACT(DOW FROM created_at)
       ORDER BY day_of_week`
    );

    res.json({
      taskVelocity: taskVelocity[0],
      meetingFrequency: meetingFreq[0],
      integrationUsage: integrationUsage[0],
      activityHeatmap,
      period: `${days} days`,
    });
  } catch (err) {
    console.error("[Analytics] Engagement error:", err);
    res.status(500).json({ error: "Failed to fetch engagement analytics." });
  }
});

// ─── GET /analytics/teams/:teamId/health ─────────────────────────────────────

router.get("/teams/:teamId/health", authenticate, async (req: Request, res: Response) => {
  try {
    const { teamId } = req.params;

    // Team members count
    const { rows: memberRows } = await pool.query(
      `SELECT COUNT(*) as total_members
       FROM team_members
       WHERE team_id = $1`,
      [teamId]
    );

    // Active members (logged in last 24h)
    const { rows: activeRows } = await pool.query(
      `SELECT COUNT(DISTINCT al.user_id) as active_members
       FROM activity_log al
       JOIN team_members tm ON al.user_id = tm.user_id
       WHERE tm.team_id = $1
       AND al.action = 'login'
       AND al.created_at >= NOW() - INTERVAL '24 hours'`,
      [teamId]
    );

    // Tasks per member
    const { rows: taskRows } = await pool.query(
      `SELECT
        ROUND(AVG(task_count), 1) as avg_tasks_per_person
       FROM (
         SELECT u.id, COUNT(t.id) as task_count
         FROM team_members tm
         JOIN users u ON tm.user_id = u.id
         LEFT JOIN tasks t ON t.assignee_id = u.id AND t.status != 'done'
         WHERE tm.team_id = $1
         GROUP BY u.id
       ) sub`,
      [teamId]
    );

    // Total blockers
    const { rows: blockerRows } = await pool.query(
      `SELECT
        COUNT(*) as total_blockers,
        COUNT(CASE WHEN t.priority = 'high' THEN 1 END) as critical_blockers
       FROM tasks t
       JOIN team_members tm ON t.assignee_id = tm.user_id
       WHERE tm.team_id = $1 AND t.status = 'blocked'`,
      [teamId]
    );

    // Per-member breakdown
    const { rows: memberBreakdown } = await pool.query(
      `SELECT
        u.id,
        u.name,
        u.role,
        COUNT(CASE WHEN t.status != 'done' THEN t.id END) as active_tasks,
        COUNT(CASE WHEN t.status = 'done' AND t.created_at >= NOW() - INTERVAL '7 days' THEN t.id END) as completed_this_week,
        COUNT(CASE WHEN t.status = 'blocked' THEN t.id END) as blockers,
        EXISTS(
          SELECT 1 FROM activity_log al
          WHERE al.user_id = u.id AND al.action = 'login'
          AND al.created_at >= NOW() - INTERVAL '24 hours'
        ) as is_online
       FROM team_members tm
       JOIN users u ON tm.user_id = u.id
       LEFT JOIN tasks t ON t.assignee_id = u.id
       WHERE tm.team_id = $1
       GROUP BY u.id, u.name, u.role
       ORDER BY u.name`,
      [teamId]
    );

    res.json({
      teamId,
      totalMembers: Number(memberRows[0].total_members),
      activeMembers: Number(activeRows[0].active_members),
      avgTasksPerPerson: Number(taskRows[0].avg_tasks_per_person) || 0,
      totalBlockers: Number(blockerRows[0].total_blockers),
      criticalBlockers: Number(blockerRows[0].critical_blockers),
      memberBreakdown,
    });
  } catch (err) {
    console.error("[Analytics] Team health error:", err);
    res.status(500).json({ error: "Failed to fetch team health." });
  }
});

export default router;
