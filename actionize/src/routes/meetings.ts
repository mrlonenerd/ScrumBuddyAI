import { Router, Request, Response } from "express";
import axios from "axios";
import { pool } from "../db";
import { DbTask, TaskWithTrelloStatus, TrelloStatus } from "../types";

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

// GET /meetings/:id/tasks — tasks enriched with live Trello status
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
          // Fetch which Trello list the card is currently in
          const cardRes = await axios.get(`${TRELLO_BASE}/cards/${task.trello_card_id}`, {
            params: { key: apiKey, token, fields: "idList" },
          });
          const listId: string = cardRes.data.idList;

          // Resolve list name (cached)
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

          // Normalize to canonical statuses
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

export default router;
