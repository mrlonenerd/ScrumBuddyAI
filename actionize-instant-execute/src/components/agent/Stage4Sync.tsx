import { useState } from 'react';
import {
  Save,
  CheckCircle2,
  XCircle,
  Loader2,
  LayoutDashboard,
  RotateCcw,
  AlertTriangle,
  ListTodo,
  ShieldAlert,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AgentBubble } from './AgentBubble';
import { cn } from '@/lib/utils';
import type { AgentSession } from '@/data/mockData';

interface Stage4SyncProps {
  session: AgentSession;
  onPersist: () => Promise<void>;
  onSyncTrello: () => Promise<void>;
  onSyncJira: () => Promise<void>;
  onViewDashboard: () => void;
  onStartOver: () => void;
  isPersisting: boolean;
  isSyncingTrello: boolean;
  isSyncingJira: boolean;
}

export function Stage4Sync({
  session,
  onPersist,
  onSyncTrello,
  onSyncJira,
  onViewDashboard,
  onStartOver,
  isPersisting,
  isSyncingTrello,
  isSyncingJira,
}: Stage4SyncProps) {
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const confirmedTasks = session.reviewTasks.filter(
    t => t.decision === 'accepted' || t.decision === 'reassigned'
  );
  const blockerTasks = session.reviewTasks.filter(
    t => t.decision === 'blocker' || t.isBlocker
  );
  const skippedTasks = session.reviewTasks.filter(t => t.decision === 'skipped');

  const trelloStatus = session.trelloSyncStatus;
  const jiraStatus = session.jiraSyncStatus;
  const hasSucceeded = saved && session.confirmedMeetingId;

  const handleSave = async () => {
    setSaveError(null);
    try {
      await onPersist();
      setSaved(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <AgentBubble
        message={`All ${session.reviewTasks.length} tasks reviewed! Ready to save. ${blockerTasks.length > 0 ? `⚠️ ${blockerTasks.length} blocker${blockerTasks.length !== 1 ? 's' : ''} flagged.` : '✅ No blockers — great sprint!'} After saving, you can sync to Trello, Jira, or both.`}
      />

      {/* Summary card */}
      <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Review Summary</h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-green-500/5 border border-green-500/20">
            <CheckCircle2 className="w-5 h-5 text-green-400 shrink-0" />
            <div>
              <p className="text-lg font-bold text-green-400">{confirmedTasks.length}</p>
              <p className="text-xs text-muted-foreground">Tasks confirmed</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-red-500/5 border border-red-500/20">
            <ShieldAlert className="w-5 h-5 text-red-400 shrink-0" />
            <div>
              <p className="text-lg font-bold text-red-400">{blockerTasks.length}</p>
              <p className="text-xs text-muted-foreground">Blockers flagged</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border border-border/40">
            <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
            <div>
              <p className="text-lg font-bold text-foreground">{session.extractedUpdates.length}</p>
              <p className="text-xs text-muted-foreground">Updates captured</p>
            </div>
          </div>
        </div>

        {skippedTasks.length > 0 && (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <ListTodo className="w-3.5 h-3.5" />
            {skippedTasks.length} task{skippedTasks.length !== 1 ? 's' : ''} skipped
          </p>
        )}
      </div>

      {saveError && (
        <div className="p-3 rounded-lg bg-destructive/10 text-destructive text-sm text-center">
          {saveError}
        </div>
      )}

      {/* Save button */}
      {!hasSucceeded && (
        <div className="space-y-3">
          <Button className="w-full gap-2 h-11" onClick={handleSave} disabled={isPersisting}>
            {isPersisting ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>
            ) : (
              <><Save className="w-4 h-4" /> Save Meeting</>
            )}
          </Button>
          <p className="text-xs text-center text-muted-foreground">
            Tasks will be saved to the database. Then choose where to sync.
          </p>
        </div>
      )}

      {/* Success + sync buttons */}
      {hasSucceeded && (
        <div className="space-y-4 animate-in fade-in duration-500">
          <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-5 flex items-start gap-4">
            <div className="w-10 h-10 rounded-full bg-green-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-green-400" />
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold text-green-400">Meeting saved successfully!</h3>
              {session.confirmedMeetingId && (
                <p className="text-xs text-muted-foreground font-mono">ID: {session.confirmedMeetingId}</p>
              )}
              <p className="text-xs text-muted-foreground">
                {confirmedTasks.length} task{confirmedTasks.length !== 1 ? 's' : ''} in database.
              </p>
            </div>
          </div>

          {/* Sync buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Button
              variant="outline"
              className="gap-2 h-11"
              onClick={onSyncTrello}
              disabled={isSyncingTrello}
            >
              {isSyncingTrello ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Syncing…</>
              ) : trelloStatus === 'success' ? (
                <><CheckCircle2 className="w-4 h-4 text-green-400" /> Trello Synced</>
              ) : trelloStatus === 'failed' ? (
                <><AlertTriangle className="w-4 h-4 text-amber-400" /> Retry Trello</>
              ) : (
                <><Save className="w-4 h-4" /> Sync to Trello</>
              )}
            </Button>
            <Button
              variant="outline"
              className="gap-2 h-11"
              onClick={onSyncJira}
              disabled={isSyncingJira}
            >
              {isSyncingJira ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Syncing…</>
              ) : jiraStatus === 'success' ? (
                <><CheckCircle2 className="w-4 h-4 text-green-400" /> Jira Synced</>
              ) : jiraStatus === 'failed' ? (
                <><AlertTriangle className="w-4 h-4 text-amber-400" /> Retry Jira</>
              ) : (
                <><Save className="w-4 h-4" /> Sync to Jira</>
              )}
            </Button>
          </div>

          {/* Trello status */}
          {trelloStatus === 'success' && (
            <div className="p-3 rounded-lg bg-green-500/5 border border-green-500/30 text-sm text-green-400">
              {session.trelloCardCount} card{session.trelloCardCount !== 1 ? 's' : ''} created in Trello.
            </div>
          )}

          {/* Jira status */}
          {jiraStatus === 'success' && (
            <div className="p-3 rounded-lg bg-green-500/5 border border-green-500/30 text-sm text-green-400">
              {session.jiraIssueCount} issue{session.jiraIssueCount !== 1 ? 's' : ''} created in Jira.
            </div>
          )}

          {/* Next steps */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button onClick={onViewDashboard} className="flex-1 gap-2 h-11">
              <LayoutDashboard className="w-4 h-4" />
              View Dashboard
            </Button>
            <Button variant="outline" onClick={onStartOver} className="flex-1 gap-2 h-11">
              <RotateCcw className="w-4 h-4" />
              Process Another
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
