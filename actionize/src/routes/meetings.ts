import { Router, Request, Response } from "express";
import axios from "axios";
import { pool } from "../db";
import { DbMeeting, DbTask, PersistMeetingRequest, TaskWithTrelloStatus, TrelloStatus } from "../types";

const router = Router();
const TRELLO_BASE = "https://api.trello.com/1";

// GET /meetings — list all meetings (newest first)
router.get("/", async (_req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        id,
        created_at,
        participants,
        array_length(participants, 1) AS participant_count,
        total_tasks,
        total_blockers,
        summary
      FROM meetings
      ORDER BY created_at DESC
    `);
    res.json({ meetings: rows });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// POST /meetings/persist — persist a reviewed meeting + tasks to DB
// IMPORTANT: registered BEFORE /:id so Express doesn't match "persist" as an :id value
router.post("/persist", async (req: Request, res: Response) => {
  const body = req.body as PersistMeetingRequest;
  const { transcript, participants, context, summary, totalTasks, totalBlockers, tasks } = body;

  if (!transcript || !Array.isArray(participants) || !Array.isArray(tasks)) {
    res.status(400).json({ error: "transcript, participants, and tasks are required." });
    return;
  }

  try {
    // Step 1 — Insert meeting row
    const { rows: meetingRows } = await pool.query<{ id: string }>(
      `INSERT INTO meetings (transcript, participants, context, summary, total_tasks, total_blockers)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [transcript, participants, context ?? null, summary, totalTasks, totalBlockers]
    );
    const meetingId = meetingRows[0].id;

    // Step 2 — Insert each confirmed task
    for (const task of tasks) {
      await pool.query(
        `INSERT INTO tasks
           (meeting_id, title, description, assignee_id, assignee_name, assignee_role,
            due_date, priority, confidence_score, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')`,
        [
          meetingId,
          task.title,
          task.description,
          task.assigneeId || null,
          task.assigneeName,
          task.assigneeRole,
          task.dueDate || null,
          task.priority,
          task.confidenceScore ?? null,
        ]
      );
    }

    res.status(201).json({ meetingId, taskCount: tasks.length });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /meetings/:id/tasks — tasks enriched with live Trello status
// IMPORTANT: registered BEFORE /:id to prevent shadowing by the more-general route
router.get("/:id/tasks", async (req: Request, res: Response) => {
  const { id } = req.params;
  const apiKey = process.env.TRELLO_API_KEY;
  const token = process.env.TRELLO_TOKEN;

  try {
    const { rows: tasks } = await pool.query<DbTask>(
      "SELECT * FROM tasks WHERE meeting_id = $1 ORDER BY created_at ASC",
      [id]
    );

    // Cache listId → listName to avoid repeated Trello API calls within one request
    const listNameCache = new Map<string, string>();

    const enriched: TaskWithTrelloStatus[] = await Promise.all(
      tasks.map(async (task): Promise<TaskWithTrelloStatus> => {
        if (!task.trello_card_id || !apiKey || !token) {
          return { ...task, trello_status: "Not in Trello" };
        }

        try {
          const cardRes = await axios.get(`${TRELLO_BASE}/cards/${task.trello_card_id}`, {
            params: { key: apiKey, token, fields: "idList" },
          });
          const listId: string = cardRes.data.idList;

          let listName: string;
          if (listNameCache.has(listId)) {
            listName = listNameCache.get(listId)!;
          } else {
            const listRes = await axios.get(`${TRELLO_BASE}/lists/${listId}`, {
              params: { key: apiKey, token, fields: "name" },
            });
            listName = listRes.data.name as string;
            listNameCache.set(listId, listName);
          }

          const lc = listName.toLowerCase();
          let trello_status: TrelloStatus;
          if (lc.includes("doing") || lc.includes("in progress"))  trello_status = "Doing";
          else if (lc.includes("done") || lc.includes("complete")) trello_status = "Done";
          else if (lc.includes("to do") || lc.includes("todo"))    trello_status = "To Do";
          else trello_status = listName as TrelloStatus;

          return { ...task, trello_status };
        } catch {
          return { ...task, trello_status: "Not in Trello" };
        }
      })
    );

    res.json({ tasks: enriched });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /meetings/:id — single meeting detail
router.get("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const { rows } = await pool.query<DbMeeting>(
      "SELECT * FROM meetings WHERE id = $1",
      [id]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: "Meeting not found." });
      return;
    }
    res.json({ meeting: rows[0] });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
