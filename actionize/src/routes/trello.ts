import { Router, Request, Response } from "express";
import axios from "axios";
import { pool } from "../db";
import { AssignedTask, SendToTrelloRequest, SendToTrelloResponse, TrelloCard } from "../types";

const router = Router();
const TRELLO_BASE = "https://api.trello.com/1";

async function createTrelloCard(task: AssignedTask): Promise<TrelloCard> {
  const apiKey = process.env.TRELLO_API_KEY;
  const token = process.env.TRELLO_TOKEN;
  const listId = process.env.TRELLO_LIST_ID;

  if (!apiKey || !token || !listId) {
    throw new Error("Missing Trello credentials. Set TRELLO_API_KEY, TRELLO_TOKEN, and TRELLO_LIST_ID.");
  }

  const description = [
    `**Assignee:** ${task.assigneeName} (${task.assigneeRole})`,
    `**Priority:** ${task.priority.toUpperCase()}`,
    "",
    task.description,
  ].join("\n");

  const response = await axios.post(`${TRELLO_BASE}/cards`, null, {
    params: {
      key: apiKey,
      token,
      idList: listId,
      name: task.title,
      desc: description,
      due: task.dueDate,
    },
  });

  return {
    id: response.data.id,
    name: response.data.name,
    shortUrl: response.data.shortUrl,
  };
}

// POST /send-to-trello — { meetingId, tasks }
router.post("/", async (req: Request, res: Response) => {
  const { meetingId, tasks } = req.body as SendToTrelloRequest;

  if (!meetingId || typeof meetingId !== "string") {
    res.status(400).json({ error: "meetingId is required." });
    return;
  }

  if (!Array.isArray(tasks) || tasks.length === 0) {
    res.status(400).json({ error: "tasks must be a non-empty array." });
    return;
  }

  const created: TrelloCard[] = [];
  const failed: { title: string; error: string }[] = [];

  for (const task of tasks) {
    try {
      const card = await createTrelloCard(task);
      created.push(card);

      // Store Trello card reference in DB
      await pool.query(
        `UPDATE tasks SET trello_card_id = $1, trello_card_url = $2
         WHERE meeting_id = $3 AND title = $4`,
        [card.id, card.shortUrl, meetingId, task.title]
      );

      console.log(`[Trello] Created card: "${card.name}" → ${card.shortUrl}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      console.error(`[Trello] Failed to create card "${task.title}":`, message);
      failed.push({ title: task.title, error: message });
    }
  }

  const result: SendToTrelloResponse = { created, failed };
  res.status(created.length === 0 ? 500 : 200).json(result);
});

export default router;
