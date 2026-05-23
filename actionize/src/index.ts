import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { testConnection } from "./db";
import { runMigrations } from "./migrate";

import usersRouter from "./routes/users";
import transcriptRouter from "./routes/transcript";
import trelloRouter from "./routes/trello";
import jiraRouter from "./routes/jira";
import meetingsRouter from "./routes/meetings";
import tasksRouter from "./routes/tasks";
import authRouter from "./routes/auth";
import activityRouter from "./routes/activity";
import analyticsRouter from "./routes/analytics";
import accessRequestsRouter from "./routes/accessRequests";
import onboardingRouter from "./routes/onboarding";

const app = express();
const PORT = process.env.PORT ?? 3001;

// ─── Middleware ───────────────────────────────────────────────────────────────

app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "2mb" }));

// ─── Routes ───────────────────────────────────────────────────────────────────

app.use("/auth", authRouter);
app.use("/activity", activityRouter);
app.use("/analytics", analyticsRouter);
app.use("/access-requests", accessRequestsRouter);
app.use("/onboarding", onboardingRouter);
app.use("/users", usersRouter);
app.use("/process-transcript", transcriptRouter);
app.use("/send-to-trello", trelloRouter);
app.use("/send-to-jira", jiraRouter);
app.use("/meetings", meetingsRouter);
app.use("/tasks", tasksRouter);

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "Actionize", timestamp: new Date().toISOString() });
});

// ─── Global error handler ─────────────────────────────────────────────────────

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[Error]", err.message);
  res.status(500).json({ error: err.message });
});

// ─── Boot ─────────────────────────────────────────────────────────────────────

(async () => {
  try {
    await testConnection();
    await runMigrations();
  } catch (err) {
    console.error("[Boot] Startup failed:", err);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`\n🚀 Actionize backend running on http://localhost:${PORT}`);
    console.log(`   GET    /health`);
    console.log(`   GET    /onboarding/status`);
    console.log(`   POST   /onboarding/step-1/role`);
    console.log(`   POST   /onboarding/step-2/profile`);
    console.log(`   POST   /onboarding/step-3/responsibilities`);
    console.log(`   POST   /onboarding/step-4/notifications`);
    console.log(`   POST   /onboarding/step-5/team-confirm`);
    console.log(`   POST   /onboarding/step-7/task`);
    console.log(`   POST   /onboarding/step-8/complete`);
    console.log(`   GET    /onboarding/summary`);
    console.log(`   GET    /activity`);
    console.log(`   POST   /activity/log`);
    console.log(`   GET    /analytics/users`);
    console.log(`   GET    /analytics/engagement`);
    console.log(`   GET    /analytics/teams/:id/health`);
    console.log(`   GET    /access-requests`);
    console.log(`   POST   /access-requests`);
    console.log(`   PUT    /access-requests/:id`);
    console.log(`   POST   /auth/register`);
    console.log(`   POST   /auth/login`);
    console.log(`   POST   /auth/logout`);
    console.log(`   POST   /auth/refresh`);
    console.log(`   GET    /auth/verify`);
    console.log(`   POST   /auth/forgot-password`);
    console.log(`   POST   /auth/reset-password`);
    console.log(`   GET    /auth/me`);
    console.log(`   PUT    /auth/me`);
    console.log(`   GET    /users`);
    console.log(`   POST   /users`);
    console.log(`   PUT    /users/:id`);
    console.log(`   DELETE /users/:id`);
    console.log(`   POST   /process-transcript`);
    console.log(`   POST   /send-to-trello`);
    console.log(`   POST   /send-to-jira`);
    console.log(`   GET    /meetings`);
    console.log(`   GET    /meetings/:id`);
    console.log(`   POST   /meetings/persist`);
    console.log(`   GET    /meetings/:id/tasks`);
    console.log(`   GET    /tasks/:id`);
    console.log(`   PATCH  /tasks/:id\n`);
  });
})();

export default app;
