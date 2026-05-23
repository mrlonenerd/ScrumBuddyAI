import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Calendar,
  Users,
  ListTodo,
  AlertTriangle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import Header from "@/components/Header";
import { ManagerReportPanel } from "@/components/agent/ManagerReportPanel";
import { fetchMeetings, fetchMeetingTasks } from "@/services/api";
import type { MeetingListItem, DashboardTask, TrelloStatus } from "@/data/mockData";

// ─── Status badge styles ──────────────────────────────────────────────────────

const TRELLO_STATUS_STYLES: Record<TrelloStatus, string> = {
  "To Do":         "bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-900/30 dark:text-yellow-400",
  "Doing":         "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-400",
  "Done":          "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/30 dark:text-green-400",
  "Not in Trello": "bg-muted text-muted-foreground border-border",
};

const TASK_STATUS_STYLES: Record<string, string> = {
  pending:     "bg-yellow-500/10 text-yellow-400 border-yellow-500/30",
  in_progress: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  done:        "bg-green-500/10 text-green-400 border-green-500/30",
  blocked:     "bg-red-500/10 text-red-400 border-red-500/30",
};

const TASK_STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  done: "Done",
  blocked: "Blocked",
};

const PRIORITY_STYLES: Record<string, string> = {
  high:   "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/30 dark:text-orange-400",
  medium: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-400",
  low:    "bg-muted text-muted-foreground border-border",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ─── Tasks sub-table (loaded lazily per meeting) ──────────────────────────────

function MeetingTasksTable({
  meetingId,
  meeting,
}: {
  meetingId: string;
  meeting: MeetingListItem;
}) {
  const { data: tasks = [], isLoading, isError } = useQuery({
    queryKey: ["meeting-tasks", meetingId],
    queryFn: () => fetchMeetingTasks(meetingId),
    staleTime: 30_000,
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-2">
        {[1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full rounded" />)}
      </div>
    );
  }

  if (isError) {
    return <p className="p-4 text-sm text-muted-foreground">Failed to load tasks.</p>;
  }

  if (tasks.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">No tasks found for this meeting.</p>;
  }

  return (
    <div>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent border-border/50">
            <TableHead className="text-xs text-muted-foreground">Title</TableHead>
            <TableHead className="text-xs text-muted-foreground">Assignee</TableHead>
            <TableHead className="text-xs text-muted-foreground">Due Date</TableHead>
            <TableHead className="text-xs text-muted-foreground">Priority</TableHead>
            <TableHead className="text-xs text-muted-foreground">Status</TableHead>
            <TableHead className="text-xs text-muted-foreground">Trello</TableHead>
            <TableHead className="text-xs text-muted-foreground">Jira</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.map((task: DashboardTask) => (
            <TableRow key={task.id} className="border-border/50 hover:bg-muted/30">
              <TableCell className="text-sm font-medium max-w-xs">
                {task.trello_card_url ? (
                  <a
                    href={task.trello_card_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 hover:text-primary transition-colors group"
                  >
                    <span className="truncate">{task.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </a>
                ) : (
                  <span className="truncate">{task.title}</span>
                )}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                <div>
                  <span>{task.assignee_name ?? "—"}</span>
                  {task.assignee_role && (
                    <span className="block text-xs text-muted-foreground/70">{task.assignee_role}</span>
                  )}
                </div>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                {task.due_date ?? "—"}
              </TableCell>
              <TableCell>
                {task.priority ? (
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-semibold uppercase ${PRIORITY_STYLES[task.priority]}`}
                  >
                    {task.priority}
                  </Badge>
                ) : "—"}
              </TableCell>
              <TableCell>
                {task.status ? (
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-semibold ${TASK_STATUS_STYLES[task.status]}`}
                  >
                    {TASK_STATUS_LABEL[task.status] ?? task.status}
                  </Badge>
                ) : "—"}
              </TableCell>
              <TableCell>
                <Badge
                  variant="outline"
                  className={`text-[10px] font-semibold ${TRELLO_STATUS_STYLES[task.trello_status]}`}
                >
                  {task.trello_status}
                </Badge>
              </TableCell>
              <TableCell>
                {task.jira_issue_key ? (
                  <a
                    href={task.jira_issue_url ?? "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-mono text-primary hover:underline"
                  >
                    {task.jira_issue_key}
                  </a>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* Manager Report Panel */}
      <div className="px-5 pb-5">
        <ManagerReportPanel meeting={meeting} tasks={tasks} />
      </div>
    </div>
  );
}

// ─── Meeting row (collapsible) ────────────────────────────────────────────────

function MeetingRow({ meeting }: { meeting: MeetingListItem }) {
  const [isOpen, setIsOpen] = useState(false);
  const [hasExpanded, setHasExpanded] = useState(false);

  const handleToggle = () => {
    if (!hasExpanded) setHasExpanded(true);
    setIsOpen((prev) => !prev);
  };

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {/* Blocker warning callout */}
        {meeting.total_blockers > 0 && (
          <div className="flex items-center gap-2 px-5 py-2 bg-red-500/5 border-b border-red-500/20 text-xs text-red-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              ⚠️ {meeting.total_blockers} blocker{meeting.total_blockers !== 1 ? "s" : ""} need
              attention
            </span>
          </div>
        )}

        {/* Meeting summary row */}
        <CollapsibleTrigger asChild>
          <button
            onClick={handleToggle}
            className="w-full text-left px-5 py-4 hover:bg-muted/30 transition-colors"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 flex-1 min-w-0">
                {/* Date */}
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0">
                  <Calendar className="w-3.5 h-3.5" />
                  <span className="font-mono">{formatDate(meeting.created_at)}</span>
                </div>

                {/* Participants */}
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{meeting.participants.join(", ")}</span>
                </div>
              </div>

              {/* Stats + chevron */}
              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <ListTodo className="w-3.5 h-3.5" />
                    {meeting.total_tasks} tasks
                  </span>
                  <span className="text-border">·</span>
                  <span className={`flex items-center gap-1 ${meeting.total_blockers > 0 ? "text-red-400" : "text-muted-foreground"}`}>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {meeting.total_blockers} blockers
                  </span>
                </div>
                {isOpen
                  ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  : <ChevronRight className="w-4 h-4 text-muted-foreground" />
                }
              </div>
            </div>

            {/* Summary */}
            {meeting.summary && (
              <p className="mt-2 text-xs text-muted-foreground italic line-clamp-2 text-left">
                {meeting.summary}
              </p>
            )}
          </button>
        </CollapsibleTrigger>

        {/* Tasks table */}
        <CollapsibleContent>
          <div className="border-t border-border">
            {hasExpanded && <MeetingTasksTable meetingId={meeting.id} meeting={meeting} />}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

// ─── Filter tab types ─────────────────────────────────────────────────────────

type FilterTab = "all" | "blockers" | "completed";

// ─── Dashboard page ───────────────────────────────────────────────────────────

const Dashboard = () => {
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");

  const { data: meetings = [], isLoading, isError } = useQuery({
    queryKey: ["meetings"],
    queryFn: fetchMeetings,
  });

  const filteredMeetings = meetings.filter(m => {
    if (activeFilter === "blockers") return m.total_blockers > 0;
    if (activeFilter === "completed") return m.total_tasks > 0 && m.total_blockers === 0;
    return true;
  });

  const filterTabs: { key: FilterTab; label: string; count?: number }[] = [
    { key: "all", label: "All", count: meetings.length },
    { key: "blockers", label: "Has Blockers", count: meetings.filter(m => m.total_blockers > 0).length },
    { key: "completed", label: "Completed", count: meetings.filter(m => m.total_tasks > 0 && m.total_blockers === 0).length },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />

      <main className="flex-1 container max-w-5xl mx-auto px-6 py-8">
        {/* Page header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
            <LayoutDashboard className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Manager Dashboard</h2>
            <p className="text-xs text-muted-foreground">
              All meetings with tasks, assignees, and live Trello status
            </p>
          </div>
        </div>

        {/* Filter tabs */}
        {!isLoading && !isError && meetings.length > 0 && (
          <div className="flex items-center gap-1 mb-4 bg-card/40 border border-border/50 rounded-lg p-1 w-fit">
            {filterTabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveFilter(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-150 ${
                  activeFilter === tab.key
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                }`}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                      activeFilter === tab.key
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Content */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
          </div>
        ) : isError ? (
          <div className="text-center py-16 text-muted-foreground">
            <p>Failed to load meetings. Is the backend running?</p>
          </div>
        ) : meetings.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <LayoutDashboard className="w-10 h-10 mx-auto mb-3 opacity-20" />
            <p className="text-sm">No meetings yet.</p>
            <p className="text-xs mt-1">
              Process a transcript on the{" "}
              <a href="/" className="text-primary hover:underline">Home</a> page to get started.
            </p>
          </div>
        ) : filteredMeetings.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground">
            <p className="text-sm">No meetings match the selected filter.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredMeetings.map((meeting) => (
              <MeetingRow key={meeting.id} meeting={meeting} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default Dashboard;
