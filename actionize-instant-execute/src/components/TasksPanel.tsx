import { CheckCircle2, Clock, ArrowUpRight } from "lucide-react";
import type { Task } from "@/data/mockData";

interface TasksPanelProps {
  tasks: Task[];
}

const priorityStyles: Record<string, string> = {
  critical: "bg-destructive text-destructive-foreground",
  high: "bg-warning text-warning-foreground",
  medium: "bg-primary/20 text-primary",
  low: "bg-muted text-muted-foreground",
};

const TasksPanel = ({ tasks }: TasksPanelProps) => {
  return (
    <div className="space-y-3">
      {tasks.map((t) => (
        <div
          key={t.id}
          className="bg-card border border-border rounded-xl p-4 card-hover flex items-center gap-4"
        >
          <div className="shrink-0">
            {t.status === "in-progress" ? (
              <Clock className="w-4 h-4 text-warning" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-muted-foreground" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground truncate">{t.title}</p>
            <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
              <span>{t.assignee}</span>
              <span>·</span>
              <span>Due {t.dueDate}</span>
            </div>
          </div>
          <span
            className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full shrink-0 ${priorityStyles[t.priority]}`}
          >
            {t.priority}
          </span>
          <ArrowUpRight className="w-4 h-4 text-muted-foreground shrink-0" />
        </div>
      ))}
    </div>
  );
};

export default TasksPanel;
