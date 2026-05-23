import { Printer, AlertTriangle, CheckCircle2, ListTodo, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { MeetingListItem, DashboardTask } from '@/data/mockData';

interface ManagerReportPanelProps {
  meeting: MeetingListItem;
  tasks: DashboardTask[];
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  done: 'Done',
  blocked: 'Blocked',
};

const STATUS_COLOR: Record<string, string> = {
  pending: 'bg-yellow-500',
  in_progress: 'bg-blue-500',
  done: 'bg-green-500',
  blocked: 'bg-red-500',
};

export function ManagerReportPanel({ meeting, tasks }: ManagerReportPanelProps) {
  const totalTasks = tasks.length;
  const doneTasks = tasks.filter(t => t.status === 'done').length;
  const blockedTasks = tasks.filter(t => t.status === 'blocked').length;
  const inProgressTasks = tasks.filter(t => t.status === 'in_progress').length;
  const pendingTasks = tasks.filter(t => !t.status || t.status === 'pending').length;
  const completionRate = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const highPriority = tasks.filter(t => t.priority === 'high').length;
  const medPriority = tasks.filter(t => t.priority === 'medium').length;
  const lowPriority = tasks.filter(t => t.priority === 'low').length;

  const blockerTasksList = tasks.filter(t => t.status === 'blocked');

  const statusGroups: { key: string; count: number }[] = [
    { key: 'pending', count: pendingTasks },
    { key: 'in_progress', count: inProgressTasks },
    { key: 'done', count: doneTasks },
    { key: 'blocked', count: blockedTasks },
  ].filter(s => s.count > 0);

  return (
    <div className="mt-4 border-t border-border/50 pt-4 space-y-5 print:border-0 print:pt-0">
      {/* Report header */}
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-primary" />
          Manager Report
        </h4>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs gap-1.5 text-muted-foreground hover:text-foreground print:hidden"
          onClick={() => window.print()}
        >
          <Printer className="w-3.5 h-3.5" />
          Print
        </Button>
      </div>

      {/* Metrics grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-card/40 border border-border/40 rounded-lg p-3 text-center">
          <div className="flex items-center justify-center gap-1 mb-0.5">
            <ListTodo className="w-3.5 h-3.5 text-primary" />
          </div>
          <p className="text-xl font-bold text-foreground">{totalTasks}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Total Tasks</p>
        </div>

        <div className="bg-card/40 border border-border/40 rounded-lg p-3 text-center">
          <div className="flex items-center justify-center gap-1 mb-0.5">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
          </div>
          <p className="text-xl font-bold text-red-400">{meeting.total_blockers}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Blockers</p>
        </div>

        <div className="bg-card/40 border border-border/40 rounded-lg p-3 text-center">
          <div className="flex items-center justify-center gap-1 mb-0.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />
          </div>
          <p className="text-xl font-bold text-green-400">{completionRate}%</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Completion Rate</p>
        </div>

        <div className="bg-card/40 border border-border/40 rounded-lg p-3 text-center">
          <div className="flex items-center justify-center gap-1 mb-0.5">
            <TrendingUp className="w-3.5 h-3.5 text-orange-400" />
          </div>
          <p className="text-xl font-bold text-orange-400">{highPriority}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">High Priority</p>
        </div>
      </div>

      {/* Summary text */}
      {meeting.summary && (
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs font-medium text-primary mb-1">AI Summary</p>
          <p className="text-xs text-muted-foreground leading-relaxed">{meeting.summary}</p>
        </div>
      )}

      {/* Task status breakdown */}
      {totalTasks > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Task Status Breakdown</p>
          {/* Horizontal bar */}
          <div className="h-2.5 rounded-full overflow-hidden flex gap-px">
            {statusGroups.map(sg => (
              <div
                key={sg.key}
                className={cn('h-full transition-all duration-700', STATUS_COLOR[sg.key])}
                style={{ width: `${(sg.count / totalTasks) * 100}%` }}
              />
            ))}
          </div>
          {/* Legend */}
          <div className="flex flex-wrap gap-3">
            {statusGroups.map(sg => (
              <div key={sg.key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className={cn('w-2 h-2 rounded-full', STATUS_COLOR[sg.key])} />
                <span>{STATUS_LABEL[sg.key]}: {sg.count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Priority distribution */}
      {totalTasks > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-foreground">Priority Distribution</p>
          <div className="flex gap-2 flex-wrap">
            {highPriority > 0 && (
              <Badge variant="outline" className="text-[10px] text-orange-400 border-orange-500/30">
                {highPriority} High
              </Badge>
            )}
            {medPriority > 0 && (
              <Badge variant="outline" className="text-[10px] text-blue-400 border-blue-500/30">
                {medPriority} Medium
              </Badge>
            )}
            {lowPriority > 0 && (
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                {lowPriority} Low
              </Badge>
            )}
          </div>
        </div>
      )}

      {/* Blockers section */}
      {blockerTasksList.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
            <p className="text-xs font-semibold text-red-400">
              Blocked Tasks Requiring Attention
            </p>
          </div>
          <div className="space-y-1.5">
            {blockerTasksList.map(task => (
              <div
                key={task.id}
                className="flex items-start gap-2 p-2.5 rounded-lg bg-red-500/5 border border-red-500/20"
              >
                <AlertTriangle className="w-3 h-3 text-red-400 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground truncate">{task.title}</p>
                  {task.assignee_name && (
                    <p className="text-[10px] text-muted-foreground">
                      Assigned: {task.assignee_name}
                      {task.priority === 'high' && (
                        <Badge className="ml-1.5 text-[9px] bg-red-500/10 text-red-400 border-red-500/30 py-0">
                          Critical
                        </Badge>
                      )}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
