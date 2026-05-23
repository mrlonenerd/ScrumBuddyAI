/**
 * Actionize API Service
 * All backend communication and response adaptation lives here.
 */

import type { MeetingResult, Task, UserRecord, MeetingListItem, DashboardTask, ReviewTask, TaskCandidate } from "@/data/mockData";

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
  const backendTasks = tasks.map((t) => {
    const assigneeName = t.assignee ? t.assignee.split(" · ")[0].trim() : "";
    const assigneeRole = t.assignee ? t.assignee.split(" · ")[1]?.trim() ?? "" : "";
    return {
      title: t.title,
      description: t.title,
      assigneeId: "",
      assigneeName,
      assigneeRole,
      dueDate: t.dueDate,
      priority: t.priority === "critical" ? "high" : t.priority,
    };
  });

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

// ─── Jira export ──────────────────────────────────────────────────────────────

export async function sendTasksToJira(
  meetingId: string,
  tasks: Task[]
): Promise<{ created: number; failed: number }> {
  const backendTasks = tasks.map((t) => {
    const assigneeName = t.assignee ? t.assignee.split(" · ")[0].trim() : "";
    const assigneeRole = t.assignee ? t.assignee.split(" · ")[1]?.trim() ?? "" : "";
    return {
      title: t.title,
      description: t.title,
      assigneeId: "",
      assigneeName,
      assigneeRole,
      dueDate: t.dueDate,
      priority: t.priority === "critical" ? "high" : t.priority,
    };
  });

  const res = await fetch(`${API_BASE}/send-to-jira`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meetingId, tasks: backendTasks }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Jira error ${res.status}`);
  }

  const data = await res.json();
  return {
    created: (data.created as unknown[]).length,
    failed: (data.failed as unknown[]).length,
  };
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

// ─── Guided Workflow API ──────────────────────────────────────────────────────

export async function processTranscriptDryRun(
  transcript: string,
  participants: string[]
): Promise<{
  reviewTasks: ReviewTask[];
  blockers: { participant: string; blocker: string }[];
  updates: { participant: string; update: string }[];
  summary: string;
  totalTasks: number;
  totalBlockers: number;
}> {
  const res = await fetch(`${API_BASE}/process-transcript?persist=false`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transcript, participants }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Server error ${res.status}`);
  }
  const data = await res.json();
  const reviewTasks: ReviewTask[] = (data.tasks as (BackendAssignedTask & { confidenceScore?: number; candidates?: TaskCandidate[] })[]).map(
    (t, i) => ({
      id: `rt-${i}`,
      title: t.title,
      description: t.description,
      suggestedAssigneeId: t.assigneeId,
      suggestedAssigneeName: t.assigneeName,
      suggestedAssigneeRole: t.assigneeRole,
      confidenceScore: t.confidenceScore ?? 75,
      candidates: t.candidates ?? [],
      dueDate: t.dueDate,
      priority: t.priority,
      decision: 'pending' as const,
      finalAssigneeId: t.assigneeId,
      finalAssigneeName: t.assigneeName,
      finalAssigneeRole: t.assigneeRole,
      isBlocker: false,
    })
  );
  return {
    reviewTasks,
    blockers: data.blockers ?? [],
    updates: data.updates ?? [],
    summary: data.managerReport?.summary ?? '',
    totalTasks: data.managerReport?.totalTasks ?? reviewTasks.length,
    totalBlockers: data.managerReport?.totalBlockers ?? (data.blockers ?? []).length,
  };
}

export async function persistMeeting(payload: {
  transcript: string;
  participants: string[];
  context?: string;
  summary: string;
  totalTasks: number;
  totalBlockers: number;
  tasks: {
    title: string;
    description: string;
    assigneeId: string;
    assigneeName: string;
    assigneeRole: string;
    dueDate: string;
    priority: string;
    confidenceScore?: number;
  }[];
  blockers: { participant: string; blocker: string }[];
  updates: { participant: string; update: string }[];
}): Promise<{ meetingId: string; taskCount: number }> {
  const res = await fetch(`${API_BASE}/meetings/persist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Persist error ${res.status}`);
  }
  return res.json();
}

// ─── Onboarding API ───────────────────────────────────────────────────────────

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem("token");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

export interface OnboardingStatus {
  started: boolean;
  completed: boolean;
  current_step: number;
  progress_pct: number;
  current_step_name: string | null;
}

export interface OnboardingSummary {
  steps_completed: number;
  steps_skipped: number;
  total_steps: number;
  integrations_connected: number;
  tasks_created: number;
  steps: { step: string; status: string; completed_at: string | null }[];
}

export async function getOnboardingStatus(): Promise<OnboardingStatus> {
  const res = await fetch(`${API_BASE}/onboarding/status`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error(`Failed to get onboarding status (${res.status})`);
  return res.json();
}

export async function getOnboardingSummary(): Promise<OnboardingSummary> {
  const res = await fetch(`${API_BASE}/onboarding/summary`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error(`Failed to get onboarding summary (${res.status})`);
  return res.json();
}

export async function submitOnboardingRole(payload: { role: string; customRole?: string }): Promise<void> {
  const res = await fetch(`${API_BASE}/onboarding/step-1/role`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify(payload),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to save role"); }
}

export async function submitOnboardingProfile(payload: {
  name?: string; title?: string; timezone?: string; bio?: string; avatar_url?: string; useGravatar?: boolean;
}): Promise<{ avatar_url?: string }> {
  const res = await fetch(`${API_BASE}/onboarding/step-2/profile`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify(payload),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to save profile"); }
  return res.json();
}

export async function submitOnboardingResponsibilities(payload: {
  responsibilities: string[]; capacity: string; skill_level: string;
}): Promise<void> {
  const res = await fetch(`${API_BASE}/onboarding/step-3/responsibilities`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify(payload),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to save responsibilities"); }
}

export async function submitOnboardingNotifications(payload: {
  email_enabled: boolean; email_frequency: string; inapp_enabled: boolean;
  inapp_sound: boolean; slack_enabled: boolean;
  quiet_hours_start?: string; quiet_hours_end?: string; critical_alerts?: string[];
}): Promise<void> {
  const res = await fetch(`${API_BASE}/onboarding/step-4/notifications`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify(payload),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to save notifications"); }
}

export async function submitOnboardingTeamConfirm(payload: {
  team_id?: string; confirmed: boolean; invite_members?: { email: string; role: string }[];
}): Promise<void> {
  const res = await fetch(`${API_BASE}/onboarding/step-5/team-confirm`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify(payload),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to confirm team"); }
}

export async function submitOnboardingFirstTask(payload: {
  title: string; description?: string; priority?: string; due_date?: string;
}): Promise<{ task_id: string }> {
  const res = await fetch(`${API_BASE}/onboarding/step-7/task`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify(payload),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to create task"); }
  return res.json();
}

export async function completeOnboarding(): Promise<{ message: string; stats: Record<string, number> }> {
  const res = await fetch(`${API_BASE}/onboarding/step-8/complete`, {
    method: "POST", headers: getAuthHeaders(),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to complete onboarding"); }
  return res.json();
}

export async function skipOnboardingStep(step: string, reason?: string): Promise<void> {
  const res = await fetch(`${API_BASE}/onboarding/${step}/skip`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify({ reason }),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to skip step"); }
}

export async function getUserIntegrations(): Promise<string[]> {
  const res = await fetch(`${API_BASE}/onboarding/integrations`, { headers: getAuthHeaders() });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.integrations as { integration_type: string }[]).map((i) => i.integration_type);
}

export async function connectIntegration(type: string): Promise<void> {
  const res = await fetch(`${API_BASE}/onboarding/integrations/connect`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify({ integration_type: type, token: "pending" }),
  });
  if (!res.ok) throw new Error(`Failed to connect ${type}`);
}

export async function completeOnboardingStep(step: string, data?: Record<string, unknown>): Promise<void> {
  const res = await fetch(`${API_BASE}/onboarding/${step}/complete`, {
    method: "POST", headers: getAuthHeaders(), body: JSON.stringify(data ?? {}),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as any).error ?? "Failed to complete step"); }
}

export async function getOnboardingStepProgress(step: string): Promise<{ step: string; step_data: Record<string, unknown>; completed_at: string | null; skipped_at: string | null }> {
  const res = await fetch(`${API_BASE}/onboarding/progress/${step}`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error(`Failed to get step progress (${res.status})`);
  return res.json();
}

export async function updateTask(
  id: string,
  updates: {
    status?: 'pending' | 'in_progress' | 'done' | 'blocked';
    assignee_id?: string;
    assignee_name?: string;
    assignee_role?: string;
    priority?: string;
    due_date?: string;
  }
): Promise<DashboardTask> {
  const res = await fetch(`${API_BASE}/tasks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Update task error ${res.status}`);
  }
  const data = await res.json();
  return data.task as DashboardTask;
}

