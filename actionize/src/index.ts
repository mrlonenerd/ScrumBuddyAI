import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { testConnection } from "./db";
import { runMigrations } from "./migrate";

import usersRouter from "./routes/users";
import transcriptRouter from "./routes/transcript";
import trelloRouter from "./routes/trello";
import meetingsRouter from "./routes/meetings";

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

app.use("/users", usersRouter);
app.use("/process-transcript", transcriptRouter);
app.use("/send-to-trello", trelloRouter);
app.use("/meetings", meetingsRouter);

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
    console.log(`   GET    /users`);
    console.log(`   POST   /users`);
    console.log(`   PUT    /users/:id`);
    console.log(`   DELETE /users/:id`);
    console.log(`   POST   /process-transcript`);
    console.log(`   POST   /send-to-trello`);
    console.log(`   GET    /meetings`);
    console.log(`   GET    /meetings/:id/tasks\n`);
  });
})();

export default app;
