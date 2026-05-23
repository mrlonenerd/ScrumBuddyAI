import { Router, Request, Response } from "express";
import axios from "axios";
import { pool } from "../db";
import { AssignedTask, SendToTrelloRequest, SendToTrelloResponse, TrelloCard } from "../types";

const router = Router();
const TRELLO_BASE = "https://api.trello.com/1";

// Cache board members to avoid repeated API calls per card
let boardMembersCache: { id: string; fullName: string; username: string }[] | null = null;
let boardMembersCacheListId: string | null = null;

async function getBoardMembers(listId: string) {
  if (boardMembersCache && boardMembersCacheListId === listId) {
    return boardMembersCache;
  }

  const apiKey = process.env.TRELLO_API_KEY!;
  const token = process.env.TRELLO_TOKEN!;

  const boardRes = await axios.get(`${TRELLO_BASE}/lists/${listId}/board`, {
    params: { key: apiKey, token, fields: "id" },
  });
  const boardId = boardRes.data.id as string;

  const membersRes = await axios.get(`${TRELLO_BASE}/boards/${boardId}/members`, {
    params: { key: apiKey, token, fields: "fullName,username" },
  });

  boardMembersCache = membersRes.data as { id: string; fullName: string; username: string }[];
  boardMembersCacheListId = listId;
  return boardMembersCache;
}

async function findTrelloMemberId(assigneeName: string, listId: string): Promise<string | null> {
  if (!assigneeName || assigneeName === "Unassigned") return null;
  const members = await getBoardMembers(listId);
  const name = assigneeName.trim().toLowerCase();

  // Try exact match on fullName first, then username
  const match =
    members.find(m => m.fullName.toLowerCase() === name) ??
    members.find(m => m.username.toLowerCase() === name) ??
    members.find(m => m.fullName.toLowerCase().includes(name)) ??
    members.find(m => m.username.toLowerCase().includes(name));

  return match ? match.id : null;
}

async function createTrelloCard(task: AssignedTask): Promise<TrelloCard> {
  const apiKey = process.env.TRELLO_API_KEY!;
  const token = process.env.TRELLO_TOKEN!;
  const listId = process.env.TRELLO_LIST_ID!;

  if (!apiKey || !token || !listId) {
    throw new Error("Missing Trello credentials. Set TRELLO_API_KEY, TRELLO_TOKEN, and TRELLO_LIST_ID.");
  }

  const description = [
    `**Assignee:** ${task.assigneeName} (${task.assigneeRole})`,
    `**Priority:** ${task.priority.toUpperCase()}`,
    "",
    task.description,
  ].join("\n");

  const params: Record<string, string> = {
    key: apiKey,
    token,
    idList: listId,
    name: task.title,
    desc: description,
  };

  if (task.dueDate) params.due = task.dueDate;

  // Assign card to Trello member matching assigneeName
  const memberId = await findTrelloMemberId(task.assigneeName, listId);
  if (memberId) {
    params.idMembers = memberId;
  }

  const response = await axios.post(`${TRELLO_BASE}/cards`, null, { params });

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

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(meetingId)) {
    res.status(400).json({ error: "meetingId must be a valid UUID." });
    return;
  }

  if (!Array.isArray(tasks) || tasks.length === 0) {
    res.status(400).json({ error: "tasks must be a non-empty array." });
    return;
  }

  // Verify meeting exists
  const { rows: meetings } = await pool.query(
    "SELECT id FROM meetings WHERE id = $1",
    [meetingId]
  );
  if (meetings.length === 0) {
    res.status(404).json({ error: `Meeting ${meetingId} not found.` });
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
