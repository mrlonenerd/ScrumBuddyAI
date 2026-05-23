import { useState } from 'react';
import { Check, RotateCcw, AlertTriangle, SkipForward, Calendar, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AssigneeDropdown } from './AssigneeDropdown';
import { cn } from '@/lib/utils';
import type { ReviewTask } from '@/data/mockData';

interface TaskReviewCardProps {
  task: ReviewTask;
  index: number;
  onAccept: () => void;
  onReassign: (userId: string, name: string, role: string) => void;
  onMarkBlocker: () => void;
  onSkip: () => void;
}

function ConfidenceBar({ score }: { score: number }) {
  const color =
    score >= 85
      ? 'from-green-500 to-green-400'
      : score >= 60
      ? 'from-yellow-500 to-amber-400'
      : 'from-red-500 to-orange-400';

  const label =
    score >= 85 ? 'High Confidence' : score >= 60 ? 'Review Suggested' : 'Manual Assignment Needed';

  const labelColor =
    score >= 85 ? 'text-green-400' : score >= 60 ? 'text-amber-400' : 'text-red-400';

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">AI Confidence</span>
        <span className={cn('font-semibold', labelColor)}>
          {score}% — {label}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
        <div
          className={cn('h-full rounded-full bg-gradient-to-r transition-all duration-700', color)}
          style={{ width: `${score}%` }}
        />
      </div>
    </div>
  );
}

const PRIORITY_STYLES: Record<string, string> = {
  high: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
  medium: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
  low: 'bg-muted text-muted-foreground border-border',
};

function getInitials(name: string) {
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function TaskReviewCard({
  task,
  index,
  onAccept,
  onReassign,
  onMarkBlocker,
  onSkip,
}: TaskReviewCardProps) {
  const [showReassign, setShowReassign] = useState(false);

  const isDecided = task.decision !== 'pending';
  const isAccepted = task.decision === 'accepted';
  const isBlocker = task.decision === 'blocker' || task.isBlocker;
  const isSkipped = task.decision === 'skipped';
  const isReassigned = task.decision === 'reassigned';

  const cardBorder = isAccepted
    ? 'border-green-500/50'
    : isBlocker
    ? 'border-red-500/50 animate-pulse'
    : isSkipped
    ? 'border-border/30'
    : isReassigned
    ? 'border-blue-500/50'
    : 'border-border/50 hover:border-primary/30';

  return (
    <div
      className={cn(
        'bg-card/60 backdrop-blur-md border rounded-xl p-5 space-y-4 transition-all duration-300',
        'hover:shadow-lg hover:-translate-y-0.5',
        cardBorder,
        isSkipped && 'opacity-50',
        isBlocker && 'shadow-[0_0_12px_hsl(0_62%_50%/0.3)]'
      )}
    >
      {/* Header */}
      <div className="flex items-start gap-3">
        {/* Task number */}
        <div
          className={cn(
            'shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold',
            isAccepted ? 'bg-green-500/20 text-green-400' : 'bg-primary/10 text-primary'
          )}
        >
          {isAccepted ? <Check className="w-3.5 h-3.5" /> : index + 1}
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-start gap-2 flex-wrap">
            <h3 className="font-semibold text-sm text-foreground leading-snug flex-1 min-w-0">
              {task.title}
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              {isBlocker && (
                <Badge className="bg-red-500/10 text-red-400 border-red-500/30 text-[10px] gap-1">
                  <AlertTriangle className="w-2.5 h-2.5" />
                  BLOCKER
                </Badge>
              )}
              {isReassigned && (
                <Badge className="bg-blue-500/10 text-blue-400 border-blue-500/30 text-[10px]">
                  REASSIGNED
                </Badge>
              )}
              {isAccepted && (
                <Badge className="bg-green-500/10 text-green-400 border-green-500/30 text-[10px]">
                  ACCEPTED
                </Badge>
              )}
              {isSkipped && (
                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                  SKIPPED
                </Badge>
              )}
              <Badge
                variant="outline"
                className={cn('text-[10px] font-semibold uppercase', PRIORITY_STYLES[task.priority])}
              >
                {task.priority}
              </Badge>
            </div>
          </div>

          {task.description && (
            <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
              {task.description}
            </p>
          )}
        </div>
      </div>

      {/* Confidence bar */}
      <ConfidenceBar score={task.confidenceScore} />

      {/* Assignee + due date */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center">
            <span className="text-[10px] font-bold text-primary">
              {getInitials(task.finalAssigneeName || task.suggestedAssigneeName || '?')}
            </span>
          </div>
          <div>
            <p className="text-xs font-medium">
              {task.finalAssigneeName || task.suggestedAssigneeName || 'Unassigned'}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {task.finalAssigneeRole || task.suggestedAssigneeRole}
            </p>
          </div>
        </div>

        {task.dueDate && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Calendar className="w-3.5 h-3.5" />
            <span>{task.dueDate}</span>
          </div>
        )}
      </div>

      {/* Reassign dropdown (shown inline when user clicks Reassign) */}
      {showReassign && (
        <div className="space-y-2 animate-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <User className="w-3.5 h-3.5" />
            <span>Choose new assignee:</span>
          </div>
          <AssigneeDropdown
            value={task.finalAssigneeId}
            onValueChange={(userId, name, role) => {
              onReassign(userId, name, role);
              setShowReassign(false);
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-muted-foreground"
            onClick={() => setShowReassign(false)}
          >
            Cancel
          </Button>
        </div>
      )}

      {/* Action row */}
      {!isDecided && (
        <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-border/30">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5 border-green-500/40 text-green-400 hover:bg-green-500/10 hover:border-green-500/60"
            onClick={onAccept}
          >
            <Check className="w-3.5 h-3.5" />
            Accept
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5 border-blue-500/40 text-blue-400 hover:bg-blue-500/10 hover:border-blue-500/60"
            onClick={() => setShowReassign(s => !s)}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reassign
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5 border-red-500/40 text-red-400 hover:bg-red-500/10 hover:border-red-500/60"
            onClick={onMarkBlocker}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Blocker
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs gap-1.5 text-muted-foreground hover:text-foreground ml-auto"
            onClick={onSkip}
          >
            <SkipForward className="w-3.5 h-3.5" />
            Skip
          </Button>
        </div>
      )}

      {/* Decided state — allow re-evaluate */}
      {isDecided && (
        <div className="flex items-center justify-end pt-1 border-t border-border/20">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1"
            onClick={() => {
              // Reset decision — parent handles via onAccept/onReassign logic but we can expose a reset
              // For now just show re-assign
              setShowReassign(false);
              onSkip(); // trick: call skip then let parent re-set to pending via updateReviewTask
            }}
          >
            <RotateCcw className="w-3 h-3" />
            Change decision
          </Button>
        </div>
      )}
    </div>
  );
}
