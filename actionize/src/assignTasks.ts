import { AssignedTask, ExtractedTask, User } from "./types";
import { pool } from "./db";

// ─── Role keyword map ─────────────────────────────────────────────────────────

const ROLE_ALIAS_MAP: Record<string, string> = {
  backend: "Backend Developer",
  "backend developer": "Backend Developer",
  api: "Backend Developer",
  server: "Backend Developer",
  database: "Backend Developer",
  frontend: "Frontend Developer",
  "frontend developer": "Frontend Developer",
  ui: "Frontend Developer",
  react: "Frontend Developer",
  devops: "DevOps Engineer",
  "devops engineer": "DevOps Engineer",
  deployment: "DevOps Engineer",
  infrastructure: "DevOps Engineer",
  "ci/cd": "DevOps Engineer",
  pm: "Product Manager",
  "product manager": "Product Manager",
  planning: "Product Manager",
  coordination: "Product Manager",
};

// ─── Scoring ──────────────────────────────────────────────────────────────────

function scoreUserForTask(user: User, task: ExtractedTask): number {
  const haystack =
    `${task.title} ${task.description} ${task.suggestedRole}`.toLowerCase();

  let score = 0;

  const canonicalRole =
    ROLE_ALIAS_MAP[task.suggestedRole.toLowerCase()] ?? task.suggestedRole;
  if (user.role.toLowerCase() === canonicalRole.toLowerCase()) {
    score += 10;
  }

  for (const responsibility of user.responsibilities) {
    if (haystack.includes(responsibility.toLowerCase())) {
      score += 2;
    }
  }

  return score;
}

// ─── Assignment logic (async — fetches users from DB) ─────────────────────────

export async function assignTasks(extractedTasks: ExtractedTask[]): Promise<AssignedTask[]> {
  const { rows: users } = await pool.query<User>(
    "SELECT id, name, role, responsibilities FROM users ORDER BY created_at ASC"
  );

  if (users.length === 0) {
    throw new Error("No users found in database. Please add team members first.");
  }

  return extractedTasks.map((task) => {
    // Score every user for this task
    const scored = users
      .map((user) => ({ user, score: scoreUserForTask(user, task) }))
      .sort((a, b) => b.score - a.score);

    const best = scored[0];
    const bestUser = best.user;
    const bestScore = best.score;

    // Confidence: normalise against max possible score (role match=10 + up to 2 keyword hits)
    const MAX_SCORE = 12;
    const confidenceScore = Math.min(100, Math.round((bestScore / MAX_SCORE) * 100));

    // Top-3 candidates (may be fewer if team is small)
    const candidates = scored.slice(0, 3).map(({ user, score }) => ({
      userId: user.id,
      name: user.name,
      role: user.role,
      score,
    }));

    return {
      title: task.title,
      description: task.description,
      assigneeId: bestUser.id,
      assigneeName: bestUser.name,
      assigneeRole: bestUser.role,
      dueDate: task.dueDate,
      priority: task.priority,
      confidenceScore,
      candidates,
    };
  });
}
