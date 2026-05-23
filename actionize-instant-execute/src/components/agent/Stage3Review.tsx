import { ArrowLeft, ArrowRight, CheckCheck, AlertTriangle, ListTodo, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AgentBubble } from './AgentBubble';
import { TaskReviewCard } from './TaskReviewCard';
import type { ReviewTask } from '@/data/mockData';

interface Stage3ReviewProps {
  reviewTasks: ReviewTask[];
  blockers: { participant: string; blocker: string }[];
  updates: { participant: string; update: string }[];
  onUpdateTask: (taskId: string, updates: Partial<ReviewTask>) => void;
  onConfirm: () => void;
  onBack: () => void;
}

export function Stage3Review({
  reviewTasks,
  blockers,
  updates,
  onUpdateTask,
  onConfirm,
  onBack,
}: Stage3ReviewProps) {
  const totalTasks = reviewTasks.length;
  const decidedCount = reviewTasks.filter(t => t.decision !== 'pending').length;
  const pendingCount = totalTasks - decidedCount;
  const blockerCount = reviewTasks.filter(t => t.decision === 'blocker' || t.isBlocker).length;
  const allDecided = pendingCount === 0 && totalTasks > 0;

  const acceptAll = () => {
    reviewTasks.forEach(task => {
      if (task.decision === 'pending') {
        onUpdateTask(task.id, {
          decision: 'accepted',
          finalAssigneeId: task.suggestedAssigneeId,
          finalAssigneeName: task.suggestedAssigneeName,
          finalAssigneeRole: task.suggestedAssigneeRole,
        });
      }
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <AgentBubble
        message={`Processing complete! I found ${totalTasks} task${totalTasks !== 1 ? 's' : ''} and ${blockers.length} blocker${blockers.length !== 1 ? 's' : ''}. Review each task below — accept the AI suggestion, reassign to someone else, flag as a blocker, or skip. 🎯`}
      />

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-3 text-center">
          <div className="flex items-center justify-center gap-1.5 mb-1">
            <ListTodo className="w-4 h-4 text-primary" />
            <span className="text-xl font-bold text-foreground">{totalTasks}</span>
          </div>
          <p className="text-xs text-muted-foreground">Total Tasks</p>
        </div>

        <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-3 text-center">
          <div className="flex items-center justify-center gap-1.5 mb-1">
            <AlertTriangle className="w-4 h-4 text-red-400" />
            <span className="text-xl font-bold text-red-400">{blockers.length + blockerCount}</span>
          </div>
          <p className="text-xs text-muted-foreground">Blockers</p>
        </div>

        <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-3 text-center">
          <div className="flex items-center justify-center gap-1.5 mb-1">
            <Clock className="w-4 h-4 text-amber-400" />
            <span className="text-xl font-bold text-amber-400">{pendingCount}</span>
          </div>
          <p className="text-xs text-muted-foreground">Pending Review</p>
        </div>

        <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-3 text-center">
          <div className="flex items-center justify-center gap-1.5 mb-1">
            <CheckCheck className="w-4 h-4 text-green-400" />
            <span className="text-xl font-bold text-green-400">{updates.length}</span>
          </div>
          <p className="text-xs text-muted-foreground">Updates</p>
        </div>
      </div>

      {/* Extracted blockers section (from transcript analysis) */}
      {blockers.length > 0 && (
        <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400" />
            <h4 className="text-sm font-semibold text-red-400">
              Identified Blockers ({blockers.length})
            </h4>
          </div>
          <div className="space-y-1.5">
            {blockers.map((b, i) => (
              <div key={i} className="flex items-start gap-2 text-xs">
                <Badge variant="outline" className="text-[10px] border-red-500/30 text-red-400 shrink-0">
                  {b.participant}
                </Badge>
                <span className="text-muted-foreground">{b.blocker}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Task cards */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">Task Assignments</h3>
          {pendingCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5 border-green-500/40 text-green-400 hover:bg-green-500/10"
              onClick={acceptAll}
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Accept All Remaining
            </Button>
          )}
        </div>

        <div className="space-y-3">
          {reviewTasks.map((task, idx) => (
            <TaskReviewCard
              key={task.id}
              task={task}
              index={idx}
              onAccept={() =>
                onUpdateTask(task.id, {
                  decision: 'accepted',
                  finalAssigneeId: task.suggestedAssigneeId,
                  finalAssigneeName: task.suggestedAssigneeName,
                  finalAssigneeRole: task.suggestedAssigneeRole,
                })
              }
              onReassign={(userId, name, role) =>
                onUpdateTask(task.id, {
                  decision: 'reassigned',
                  finalAssigneeId: userId,
                  finalAssigneeName: name,
                  finalAssigneeRole: role,
                })
              }
              onMarkBlocker={() =>
                onUpdateTask(task.id, {
                  decision: 'blocker',
                  isBlocker: true,
                })
              }
              onSkip={() =>
                onUpdateTask(task.id, {
                  decision: 'pending',
                })
              }
            />
          ))}
        </div>
      </div>

      {/* Sticky bottom bar */}
      <div className="sticky bottom-0 bg-background/80 backdrop-blur-md border-t border-border/50 -mx-6 px-6 py-4 mt-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={onBack} className="gap-1.5">
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </Button>

            {/* Progress indicator */}
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{decidedCount}</span>
              <span>of</span>
              <span className="font-semibold text-foreground">{totalTasks}</span>
              <span>reviewed</span>
            </div>

            {/* Progress bar */}
            <div className="hidden sm:block h-1.5 w-24 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{ width: `${totalTasks > 0 ? (decidedCount / totalTasks) * 100 : 0}%` }}
              />
            </div>
          </div>

          <Button
            onClick={onConfirm}
            disabled={!allDecided}
            className="gap-2"
            size="sm"
          >
            Confirm All & Save
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>

        {!allDecided && totalTasks > 0 && (
          <p className="text-xs text-muted-foreground mt-2 text-right">
            Review all {pendingCount} remaining task{pendingCount !== 1 ? 's' : ''} to continue.
          </p>
        )}
      </div>
    </div>
  );
}
