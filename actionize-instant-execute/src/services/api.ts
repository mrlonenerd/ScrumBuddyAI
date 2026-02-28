/**
 * Actionize API Service
 * All backend communication and response adaptation lives here.
 */

import type { MeetingResult, Task, UserRecord, MeetingListItem, DashboardTask } from "@/data/mockData";

const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

// ─── Backend type definitions ─────────────────────────────────────────────────

interface BackendUser {
  id: string;
  name: string;
  role: string;
  responsibilities: string[];
}

interface BackendUpdate {
  participant: string;
  update: string;
}

interface BackendBlocker {
  participant: string;
  blocker: string;
}

interface BackendAssignedTask {
  title: string;
  description: string;
  assigneeId: string;
  assigneeName: string;
  assigneeRole: string;
  dueDate: string;
  priority: "low" | "medium" | "high";
}

interface BackendProcessResponse {
  meetingId: string;
  updates: BackendUpdate[];
  blockers: BackendBlocker[];
  tasks: BackendAssignedTask[];
  managerReport: {
    summary: string;
    totalTasks: number;
    totalBlockers: number;
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function getUsers(): Promise<BackendUser[]> {
  const res = await fetch(`${API_BASE}/users`);
  if (!res.ok) throw new Error(`Failed to fetch users (${res.status})`);
  const data = await res.json();
  return data.users as BackendUser[];
}

function toMeetingResult(
  data: BackendProcessResponse,
  users: BackendUser[],
  transcript: string
): MeetingResult {
  const roleByName: Record<string, string> = {};
  for (const u of users) roleByName[u.name.toLowerCase()] = u.role;

  const updatesByParticipant: Record<string, string[]> = {};
  for (const { participant, update } of data.updates) {
    if (!updatesByParticipant[participant]) updatesByParticipant[participant] = [];
    updatesByParticipant[participant].push(update);
  }

  const participants = Object.entries(updatesByParticipant).map(([name, updates]) => ({
    name,
    role: roleByName[name.toLowerCase()] ?? "Team Member",
    updates,
  }));

  const blockers = data.blockers.map((b, i) => ({
    id: `b${i + 1}`,
    description: b.blocker,
    reportedBy: b.participant,
    severity: "medium" as const,
  }));

  const tasks: Task[] = data.tasks.map((t, i) => ({
    id: `t${i + 1}`,
    title: t.title,
    assignee: `${t.assigneeName} · ${t.assigneeRole}`,
    dueDate: t.dueDate,
    priority: t.priority,
    status: "pending" as const,
  }));

  const words = transcript.trim().split(/\s+/).length;
  const meetingDuration = `~${Math.max(5, Math.round(words / 130))} min`;

  return {
    participants,
    blockers,
    tasks,
    summary: {
      totalTasks: tasks.length,
      totalBlockers: blockers.length,
      totalParticipants: participants.length,
      meetingDuration,
    },
  };
}

// ─── Transcript processing ────────────────────────────────────────────────────

export async function processTranscript(
  transcript: string
): Promise<{ meetingId: string; result: MeetingResult }> {
  const users = await getUsers();
  const participantNames = users.map((u) => u.name);

  const res = await fetch(`${API_BASE}/process-transcript`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript, participants: participantNames }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Server error ${res.status}`);
  }

  const data: BackendProcessResponse = await res.json();
  return {
    meetingId: data.meetingId,
    result: toMeetingResult(data, users, transcript),
  };
}

// ─── Trello export ────────────────────────────────────────────────────────────

export async function sendTasksToTrello(
  meetingId: string,
  tasks: Task[]
): Promise<{ created: number; failed: number }> {
  const backendTasks = tasks.map((t) => ({
    title: t.title,
    description: t.title,
    assigneeId: "",
    assigneeName: t.assignee,
    assigneeRole: "",
    dueDate: t.dueDate,
    priority: t.priority === "critical" ? "high" : t.priority,
  }));

  const res = await fetch(`${API_BASE}/send-to-trello`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meetingId, tasks: backendTasks }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Trello error ${res.status}`);
  }

  const data = await res.json();
  return {
    created: (data.created as unknown[]).length,
    failed: (data.failed as unknown[]).length,
  };
}

// ─── User CRUD ────────────────────────────────────────────────────────────────

export async function getAllUsers(): Promise<UserRecord[]> {
  const res = await fetch(`${API_BASE}/users`);
  if (!res.ok) throw new Error(`Failed to fetch users (${res.status})`);
  const data = await res.json();
  return data.users as UserRecord[];
}

export async function createUser(payload: {
  name: string;
  role: string;
  responsibilities: string[];
}): Promise<UserRecord> {
  const res = await fetch(`${API_BASE}/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Failed to create user (${res.status})`);
  }
  const data = await res.json();
  return data.user as UserRecord;
}

export async function updateUser(
  id: string,
  payload: Partial<{ name: string; role: string; responsibilities: string[] }>
): Promise<UserRecord> {
  const res = await fetch(`${API_BASE}/users/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Failed to update user (${res.status})`);
  }
  const data = await res.json();
  return data.user as UserRecord;
}

export async function deleteUser(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/users/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Failed to delete user (${res.status})`);
  }
}

// ─── Dashboard / Meetings ─────────────────────────────────────────────────────

export async function fetchMeetings(): Promise<MeetingListItem[]> {
  const res = await fetch(`${API_BASE}/meetings`);
  if (!res.ok) throw new Error(`Failed to fetch meetings (${res.status})`);
  const data = await res.json();
  return data.meetings as MeetingListItem[];
}

export async function fetchMeetingTasks(meetingId: string): Promise<DashboardTask[]> {
  const res = await fetch(`${API_BASE}/meetings/${meetingId}/tasks`);
  if (!res.ok) throw new Error(`Failed to fetch tasks (${res.status})`);
  const data = await res.json();
  return data.tasks as DashboardTask[];
}
