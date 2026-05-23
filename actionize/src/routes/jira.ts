import { Router, Request, Response } from "express";
import axios from "axios";
import { pool } from "../db";
import { AssignedTask, SendToJiraRequest, SendToJiraResponse, JiraIssue } from "../types";

const router = Router();

function jiraAuthHeaders(): Record<string, string> {
  const host = process.env.JIRA_HOST;
  const username = process.env.JIRA_USERNAME;
  const password = process.env.JIRA_PASSWORD;

  if (!host || !username || !password) {
    throw new Error("Missing Jira credentials. Set JIRA_HOST, JIRA_USERNAME, and JIRA_PASSWORD.");
  }

  const encoded = Buffer.from(`${username}:${password}`).toString("base64");
  return {
    "Authorization": `Basic ${encoded}`,
    "Content-Type": "application/json",
  };
}

async function createJiraIssue(task: AssignedTask): Promise<JiraIssue> {
  const host = process.env.JIRA_HOST!;
  const projectKey = process.env.JIRA_PROJECT_KEY;

  if (!projectKey) {
    throw new Error("Missing JIRA_PROJECT_KEY.");
  }

  const priorityMap: Record<string, string> = {
    high: "High",
    medium: "Medium",
    low: "Low",
  };

  const descriptionContent: any[] = [
    {
      type: "paragraph",
      content: [
        { type: "text", text: task.description || "No description provided", marks: [] },
      ],
    },
  ];

  if (task.assigneeName) {
    descriptionContent.push(
      { type: "paragraph", content: [] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Assignee: ", marks: [{ type: "strong" }] },
          { type: "text", text: `${task.assigneeName}${task.assigneeRole ? ` (${task.assigneeRole})` : ""}` },
        ],
      }
    );
  }

  const body: any = {
    fields: {
      project: { key: projectKey },
      summary: task.title,
      description: {
        type: "doc",
        version: 1,
        content: descriptionContent,
      },
      issuetype: { name: "Task" },
      duedate: task.dueDate || undefined,
      priority: { name: priorityMap[task.priority] ?? "Medium" },
    },
  };

  // Try to assign by display name if assigneeName is available
  if (task.assigneeName) {
    try {
      const searchRes = await axios.get(
        `${host}/rest/api/3/user/assignable/search?query=${encodeURIComponent(task.assigneeName)}&project=${projectKey}`,
        { headers: jiraAuthHeaders(), timeout: 5000 }
      );
      if (Array.isArray(searchRes.data) && searchRes.data.length > 0) {
        body.fields.assignee = { accountId: searchRes.data[0].accountId };
      }
    } catch {
      // assignee lookup failed; issue will be unassigned
    }
  }

  const response = await axios.post(
    `${host}/rest/api/3/issue`,
    body,
    { headers: jiraAuthHeaders() }
  );

  return {
    key: response.data.key as string,
    url: `${host}/browse/${response.data.key}`,
  };
}

// POST /send-to-jira — { meetingId, tasks }
router.post("/", async (req: Request, res: Response) => {
  const { meetingId, tasks } = req.body as SendToJiraRequest;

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

  const created: JiraIssue[] = [];
  const failed: { title: string; error: string }[] = [];

  for (const task of tasks) {
    try {
      const issue = await createJiraIssue(task);
      created.push(issue);

      await pool.query(
        `UPDATE tasks SET jira_issue_key = $1, jira_issue_url = $2
         WHERE meeting_id = $3 AND title = $4`,
        [issue.key, issue.url, meetingId, task.title]
      );

      console.log(`[Jira] Created issue: "${issue.key}" → ${issue.url}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      console.error(`[Jira] Failed to create issue "${task.title}":`, message);
      failed.push({ title: task.title, error: message });
    }
  }

  const result: SendToJiraResponse = { created, failed };
  res.status(created.length === 0 ? 500 : 200).json(result);
});

export default router;
