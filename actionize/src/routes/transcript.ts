import { Router, Request, Response } from "express";
import { extractFromTranscript } from "../llm";
import { assignTasks } from "../assignTasks";
import { pool } from "../db";
import { ProcessTranscriptRequest, ProcessTranscriptResponse } from "../types";

const router = Router();

// POST /process-transcript[?persist=false]
router.post("/", async (req: Request, res: Response) => {
  const { transcript, participants } = req.body as ProcessTranscriptRequest;
  const shouldPersist = req.query["persist"] !== "false";

  if (!transcript || typeof transcript !== "string" || transcript.trim() === "") {
    res.status(400).json({ error: "transcript is required and must be a non-empty string." });
    return;
  }

  if (!Array.isArray(participants) || participants.length === 0) {
    res.status(400).json({ error: "participants must be a non-empty array of names." });
    return;
  }

  try {
    // Step A — LLM extraction
    const extracted = await extractFromTranscript(transcript, participants);

    // Step B — Role-based task assignment (async, fetches users from DB)
    const assignedTasks = await assignTasks(extracted.tasks);

    let meetingId: string | undefined;

    if (shouldPersist) {
      // Step C — Persist meeting
      const { rows: meetingRows } = await pool.query<{ id: string }>(
        `INSERT INTO meetings (transcript, participants, summary, total_tasks, total_blockers)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          transcript,
          participants,
          extracted.managerReport.summary,
          assignedTasks.length,
          extracted.blockers.length,
        ]
      );
      meetingId = meetingRows[0].id;

      // Step D — Persist each task
      for (const task of assignedTasks) {
        await pool.query(
          `INSERT INTO tasks
             (meeting_id, title, description, assignee_id, assignee_name, assignee_role, due_date, priority, confidence_score)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            meetingId,
            task.title,
            task.description,
            task.assigneeId || null,
            task.assigneeName,
            task.assigneeRole,
            task.dueDate || null,
            task.priority,
            task.confidenceScore,
          ]
        );
      }
    }

    const response: ProcessTranscriptResponse = {
      ...(meetingId !== undefined ? { meetingId } : {}),
      updates: extracted.updates,
      blockers: extracted.blockers,
      tasks: assignedTasks,
      managerReport: {
        ...extracted.managerReport,
        totalTasks: assignedTasks.length,
        totalBlockers: extracted.blockers.length,
      },
    };

    res.json(response);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[/process-transcript] Error:", message);
    res.status(500).json({ error: message });
  }
});

export default router;
