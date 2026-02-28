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
    let bestUser: User = users[0];
    let bestScore = -1;

    for (const user of users) {
      const score = scoreUserForTask(user, task);
      if (score > bestScore) {
        bestScore = score;
        bestUser = user;
      }
    }

    return {
      title: task.title,
      description: task.description,
      assigneeId: bestUser.id,
      assigneeName: bestUser.name,
      assigneeRole: bestUser.role,
      dueDate: task.dueDate,
      priority: task.priority,
    };
  });
}
