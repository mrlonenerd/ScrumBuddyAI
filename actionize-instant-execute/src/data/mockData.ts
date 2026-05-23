export interface ParticipantUpdate {
  name: string;
  role: string;
  updates: string[];
}

export interface Blocker {
  id: string;
  description: string;
  reportedBy: string;
  severity: "high" | "medium" | "low";
}

export interface Task {
  id: string;
  title: string;
  assignee: string;
  dueDate: string;
  priority: "critical" | "high" | "medium" | "low";
  status: "pending" | "in-progress";
}

export interface MeetingResult {
  participants: ParticipantUpdate[];
  blockers: Blocker[];
  tasks: Task[];
  summary: {
    totalTasks: number;
    totalBlockers: number;
    totalParticipants: number;
    meetingDuration: string;
  };
}

// ─── New types for DB-backed features ────────────────────────────────────────

export type TrelloStatus = "To Do" | "Doing" | "Done" | "Not in Trello";

export interface UserRecord {
  id: string;
  name: string;
  role: string;
  responsibilities: string[];
  created_at: string;
}

export interface MeetingListItem {
  id: string;
  created_at: string;
  participants: string[];
  participant_count: number;
  total_tasks: number;
  total_blockers: number;
  summary: string | null;
}

export interface DashboardTask {
  id: string;
  meeting_id: string;
  title: string;
  description: string | null;
  assignee_name: string | null;
  assignee_role: string | null;
  due_date: string | null;
  priority: "low" | "medium" | "high" | null;
  trello_card_id: string | null;
  trello_card_url: string | null;
  jira_issue_key: string | null;
  jira_issue_url: string | null;
  trello_status: TrelloStatus;
  status: 'pending' | 'in_progress' | 'done' | 'blocked' | null;
  created_at: string;
}

// ─────────────────────────────────────────────────────────────────────────────

// ─── Agent Workflow Types ─────────────────────────────────────────────────────

export type AgentStage = 1 | 2 | 3 | 4 | 5;

export interface TaskCandidate {
  userId: string;
  name: string;
  role: string;
  score: number;
}

export interface ReviewTask {
  id: string;
  title: string;
  description: string;
  suggestedAssigneeId: string;
  suggestedAssigneeName: string;
  suggestedAssigneeRole: string;
  confidenceScore: number; // 0-100
  candidates: TaskCandidate[];
  dueDate: string;
  priority: 'low' | 'medium' | 'high';
  // After user review:
  decision: 'pending' | 'accepted' | 'reassigned' | 'blocker' | 'skipped';
  finalAssigneeId: string;
  finalAssigneeName: string;
  finalAssigneeRole: string;
  isBlocker: boolean;
}

export interface AgentSession {
  stage: AgentStage;
  // Stage 2
  transcript: string;
  participants: string[];
  context: string;
  // Stage 3 (from dry-run)
  meetingId?: string;
  reviewTasks: ReviewTask[];
  extractedBlockers: { participant: string; blocker: string }[];
  extractedUpdates: { participant: string; update: string }[];
  managerSummary: string;
  // Stage 4
  confirmedMeetingId?: string;
  trelloSyncStatus: 'idle' | 'syncing' | 'success' | 'failed';
  trelloCardCount: number;
  jiraSyncStatus: 'idle' | 'syncing' | 'success' | 'failed';
  jiraIssueCount: number;
}

export const INITIAL_SESSION: AgentSession = {
  stage: 1,
  transcript: '',
  participants: [],
  context: '',
  reviewTasks: [],
  extractedBlockers: [],
  extractedUpdates: [],
  managerSummary: '',
  trelloSyncStatus: 'idle',
  trelloCardCount: 0,
  jiraSyncStatus: 'idle',
  jiraIssueCount: 0,
};

// ─────────────────────────────────────────────────────────────────────────────

export const mockResult: MeetingResult = {
  participants: [
    {
      name: "Sarah Chen",
      role: "Engineering Lead",
      updates: [
        "Completed the API refactor for v2 endpoints",
        "Code review backlog cleared — merged 6 PRs",
        "Started spike on WebSocket integration for real-time sync",
      ],
    },
    {
      name: "Marcus Johnson",
      role: "Product Manager",
      updates: [
        "Finalized Q2 roadmap with stakeholders",
        "User research interviews completed — 12 sessions",
        "Prioritized 3 feature requests from enterprise clients",
      ],
    },
    {
      name: "Aisha Patel",
      role: "Designer",
      updates: [
        "Delivered high-fidelity mockups for the dashboard redesign",
        "Design system components updated in Figma",
        "Accessibility audit completed — 4 issues flagged",
      ],
    },
    {
      name: "David Kim",
      role: "Backend Engineer",
      updates: [
        "Database migration scripts ready for staging",
        "Optimized query performance — 40% improvement on reports",
      ],
    },
  ],
  blockers: [
    {
      id: "b1",
      description: "CI/CD pipeline failing on staging — blocking all deployments since Monday",
      reportedBy: "Sarah Chen",
      severity: "high",
    },
    {
      id: "b2",
      description: "Waiting on legal approval for third-party data processing agreement",
      reportedBy: "Marcus Johnson",
      severity: "medium",
    },
    {
      id: "b3",
      description: "Design tokens not syncing with Tailwind config — manual overrides needed",
      reportedBy: "Aisha Patel",
      severity: "low",
    },
  ],
  tasks: [
    {
      id: "t1",
      title: "Fix CI/CD pipeline on staging environment",
      assignee: "Sarah Chen",
      dueDate: "2026-03-02",
      priority: "critical",
      status: "pending",
    },
    {
      id: "t2",
      title: "Implement WebSocket connection for live updates",
      assignee: "Sarah Chen",
      dueDate: "2026-03-10",
      priority: "high",
      status: "in-progress",
    },
    {
      id: "t3",
      title: "Draft PRD for enterprise SSO feature",
      assignee: "Marcus Johnson",
      dueDate: "2026-03-05",
      priority: "high",
      status: "pending",
    },
    {
      id: "t4",
      title: "Resolve accessibility issues from audit",
      assignee: "Aisha Patel",
      dueDate: "2026-03-07",
      priority: "medium",
      status: "pending",
    },
    {
      id: "t5",
      title: "Deploy database migration to staging",
      assignee: "David Kim",
      dueDate: "2026-03-03",
      priority: "high",
      status: "pending",
    },
    {
      id: "t6",
      title: "Follow up on legal data processing agreement",
      assignee: "Marcus Johnson",
      dueDate: "2026-03-04",
      priority: "medium",
      status: "pending",
    },
  ],
  summary: {
    totalTasks: 6,
    totalBlockers: 3,
    totalParticipants: 4,
    meetingDuration: "32 min",
  },
};
