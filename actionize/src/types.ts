// ─── User Master ──────────────────────────────────────────────────────────────

export interface User {
  id: string;
  name: string;
  role: string;
  responsibilities: string[];
}

// ─── LLM Extraction Output ───────────────────────────────────────────────────

export interface ParticipantUpdate {
  participant: string;
  update: string;
}

export interface ParticipantBlocker {
  participant: string;
  blocker: string;
}

export type Priority = "low" | "medium" | "high";

export interface ExtractedTask {
  title: string;
  description: string;
  suggestedRole: string;
  dueDate: string;
  priority: Priority;
}

export interface ManagerReport {
  summary: string;
  totalTasks: number;
  totalBlockers: number;
}

export interface LLMExtractionResult {
  updates: ParticipantUpdate[];
  blockers: ParticipantBlocker[];
  tasks: ExtractedTask[];
  managerReport: ManagerReport;
}

// ─── Assigned Task (after role-based matching) ───────────────────────────────

export interface AssignedTask {
  title: string;
  description: string;
  assigneeId: string;
  assigneeName: string;
  assigneeRole: string;
  dueDate: string;
  priority: Priority;
}

// ─── Request / Response bodies ───────────────────────────────────────────────

export interface ProcessTranscriptRequest {
  transcript: string;
  participants: string[];
}

export interface ProcessTranscriptResponse {
  meetingId: string;
  updates: ParticipantUpdate[];
  blockers: ParticipantBlocker[];
  tasks: AssignedTask[];
  managerReport: ManagerReport;
}

export interface SendToTrelloRequest {
  meetingId: string;
  tasks: AssignedTask[];
}

export interface TrelloCard {
  id: string;
  name: string;
  shortUrl: string;
}

export interface SendToTrelloResponse {
  created: TrelloCard[];
  failed: { title: string; error: string }[];
}

// ─── Database row shapes (snake_case as returned by pg) ──────────────────────

export interface DbUser {
  id: string;
  name: string;
  role: string;
  responsibilities: string[];
  created_at: Date;
}

export interface DbMeeting {
  id: string;
  transcript: string;
  participants: string[];
  summary: string | null;
  total_tasks: number;
  total_blockers: number;
  created_at: Date;
}

export interface DbTask {
  id: string;
  meeting_id: string;
  title: string;
  description: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_role: string | null;
  due_date: string | null;
  priority: Priority | null;
  trello_card_id: string | null;
  trello_card_url: string | null;
  created_at: Date;
}

export type TrelloStatus = "To Do" | "Doing" | "Done" | "Not in Trello";

export interface TaskWithTrelloStatus extends DbTask {
  trello_status: TrelloStatus;
}

export interface MeetingListItem {
  id: string;
  created_at: Date;
  participants: string[];
  participant_count: number;
  total_tasks: number;
  total_blockers: number;
  summary: string | null;
}
