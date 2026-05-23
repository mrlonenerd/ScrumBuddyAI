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
  confidenceScore: number;
  candidates: { userId: string; name: string; role: string; score: number }[];
}

// ─── Request / Response bodies ───────────────────────────────────────────────

export interface ProcessTranscriptRequest {
  transcript: string;
  participants: string[];
}

export interface ProcessTranscriptResponse {
  meetingId?: string;
  updates: ParticipantUpdate[];
  blockers: ParticipantBlocker[];
  tasks: AssignedTask[];
  managerReport: ManagerReport;
}

export interface PersistMeetingRequest {
  transcript: string;
  participants: string[];
  context?: string;
  summary: string;
  totalTasks: number;
  totalBlockers: number;
  tasks: AssignedTask[];
  blockers: { participant: string; blocker: string }[];
  updates: { participant: string; update: string }[];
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

// ─── Jira ────────────────────────────────────────────────────────────────────

export interface SendToJiraRequest {
  meetingId: string;
  tasks: AssignedTask[];
}

export interface JiraIssue {
  key: string;
  url: string;
}

export interface SendToJiraResponse {
  created: JiraIssue[];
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
  context: string | null;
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
  status: 'pending' | 'in_progress' | 'done' | 'blocked';
  confidence_score: number | null;
  trello_card_id: string | null;
  trello_card_url: string | null;
  jira_issue_key: string | null;
  jira_issue_url: string | null;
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

// ─── Auth ────────────────────────────────────────────────────────────────────

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  role?: string;
  responsibilities?: string[];
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    emailVerified: boolean;
    mfaEnabled: boolean;
    status: string;
  };
  token: string;
  refreshToken: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface UserProfileUpdate {
  name?: string;
  bio?: string;
  title?: string;
  timezone?: string;
  location?: string;
  pronouns?: string;
  socialLinks?: Record<string, string>;
}

export interface InvitationRequest {
  email: string;
  teamId?: string;
  roleSuggested?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  role: string;
}

// ─── Onboarding ────────────────────────────────────────────────────────────────

export type OnboardingStep =
  | "step_1_role"
  | "step_2_profile"
  | "step_3_responsibilities"
  | "step_4_notifications"
  | "step_5_team"
  | "step_6_integrations"
  | "step_7_task"
  | "step_8_complete";

export type OnboardingRole =
  | "Backend Developer"
  | "Frontend Developer"
  | "Product Manager"
  | "Designer"
  | "DevOps Engineer"
  | "QA Engineer"
  | "Other";

export type Capacity = "low" | "medium" | "high";
export type SkillLevel = "junior" | "mid" | "senior";

export interface OnboardingProgress {
  user_id: string;
  step: OnboardingStep;
  step_data: Record<string, unknown>;
  completed_at: string | null;
  skipped_at: string | null;
}

export interface OnboardingStatus {
  started: boolean;
  completed: boolean;
  current_step: number;
  progress_pct: number;
  current_step_name: OnboardingStep | null;
}

export interface RoleSelection {
  role: OnboardingRole;
  customRole?: string;
}

export interface ProfileSetup {
  name: string;
  title: string;
  timezone: string;
  bio?: string;
  avatar_url?: string;
  useGravatar?: boolean;
}

export interface ResponsibilitiesSetup {
  responsibilities: string[];
  capacity: Capacity;
  skill_level: SkillLevel;
}

export interface NotificationPreferencesSetup {
  email_enabled: boolean;
  email_frequency: "daily" | "digest" | "realtime";
  inapp_enabled: boolean;
  inapp_sound: boolean;
  slack_enabled: boolean;
  quiet_hours_start?: string;
  quiet_hours_end?: string;
  critical_alerts: string[];
}

export interface TeamConfirmData {
  team_id: string;
  confirmed: boolean;
  invite_members?: { email: string; role: string }[];
}

export interface FirstTaskData {
  title: string;
  description?: string;
  priority: "low" | "normal" | "high";
  due_date: string;
}

export interface OnboardingSummary {
  steps_completed: number;
  steps_skipped: number;
  total_steps: number;
  integrations_connected: number;
  tasks_created: number;
  steps: {
    step: OnboardingStep;
    status: "completed" | "skipped" | "pending";
    completed_at: string | null;
  }[];
}
