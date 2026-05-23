import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AgentStepper } from './AgentStepper';
import { Stage1TeamSetup } from './Stage1TeamSetup';
import { Stage2Intake } from './Stage2Intake';
import { Stage3Review } from './Stage3Review';
import { Stage4Sync } from './Stage4Sync';
import { useAgentSession } from '@/hooks/useAgentSession';
import { processTranscriptDryRun, persistMeeting, sendTasksToTrello, sendTasksToJira } from '@/services/api';
import type { Task } from '@/data/mockData';

interface AgentJourneyProps {
  onExit: () => void;
}

export function AgentJourney({ onExit }: AgentJourneyProps) {
  const navigate = useNavigate();
  const {
    session,
    goToStage,
    resetSession,
    setTranscript,
    setParticipants,
    setContext,
    setExtractedData,
    updateReviewTask,
    setConfirmedMeetingId,
    setTrelloStatus,
    setJiraStatus,
  } = useAgentSession();

  const [isProcessing, setIsProcessing] = useState(false);
  const [isPersisting, setIsPersisting] = useState(false);
  const [isSyncingTrello, setIsSyncingTrello] = useState(false);
  const [isSyncingJira, setIsSyncingJira] = useState(false);

  // ── Stage 2 → 3: dry run ──────────────────────────────────────────────────
  const handleProcess = async () => {
    setIsProcessing(true);
    try {
      const result = await processTranscriptDryRun(
        session.transcript,
        session.participants
      );
      setExtractedData({
        reviewTasks: result.reviewTasks,
        extractedBlockers: result.blockers,
        extractedUpdates: result.updates,
        managerSummary: result.summary,
      });
      goToStage(3);
      toast.success('Processing complete!', {
        description: `Found ${result.reviewTasks.length} tasks and ${result.blockers.length} blockers.`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Processing failed';
      toast.error('Failed to process transcript', { description: message });
    } finally {
      setIsProcessing(false);
    }
  };

  // ── Get confirmed tasks helper ─────────────────────────────────────────────
  const getConfirmedTasks = () => session.reviewTasks.filter(
    t => t.decision !== 'skipped' && t.decision !== 'pending'
  );

  const getSyncTasks = (confirmedTasks: ReturnType<typeof getConfirmedTasks>): Task[] =>
    confirmedTasks.map((t, i) => ({
      id: `t${i}`,
      title: t.title,
      assignee: `${t.finalAssigneeName} · ${t.finalAssigneeRole}`,
      dueDate: t.dueDate,
      priority: t.priority,
      status: 'pending' as const,
    }));

  // ── Stage 4: persist only ──────────────────────────────────────────────────
  const handlePersist = async () => {
    setIsPersisting(true);
    try {
      const confirmedTasks = getConfirmedTasks();

      const payload = {
        transcript: session.transcript,
        participants: session.participants,
        context: session.context,
        summary: session.managerSummary,
        totalTasks: confirmedTasks.length,
        totalBlockers: session.extractedBlockers.length + confirmedTasks.filter(t => t.isBlocker || t.decision === 'blocker').length,
        tasks: confirmedTasks.map(t => ({
          title: t.title,
          description: t.description,
          assigneeId: t.finalAssigneeId,
          assigneeName: t.finalAssigneeName,
          assigneeRole: t.finalAssigneeRole,
          dueDate: t.dueDate,
          priority: t.priority,
          confidenceScore: t.confidenceScore,
        })),
        blockers: session.extractedBlockers,
        updates: session.extractedUpdates,
      };

      const { meetingId } = await persistMeeting(payload);
      setConfirmedMeetingId(meetingId);
      toast.success('Meeting saved!', { description: `Meeting ID: ${meetingId}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Save failed';
      toast.error('Failed to save meeting', { description: message });
      throw err;
    } finally {
      setIsPersisting(false);
    }
  };

  // ── Sync to Trello ─────────────────────────────────────────────────────────
  const handleSyncTrello = async () => {
    if (!session.confirmedMeetingId) return;
    setIsSyncingTrello(true);
    setTrelloStatus('syncing');
    try {
      const tasks = getSyncTasks(getConfirmedTasks());
      const { created } = await sendTasksToTrello(session.confirmedMeetingId, tasks);
      setTrelloStatus('success', created);
      toast.success(`Synced ${created} cards to Trello!`);
    } catch (err) {
      setTrelloStatus('failed');
      const message = err instanceof Error ? err.message : 'Trello sync failed';
      toast.error(message);
    } finally {
      setIsSyncingTrello(false);
    }
  };

  // ── Sync to Jira ───────────────────────────────────────────────────────────
  const handleSyncJira = async () => {
    if (!session.confirmedMeetingId) return;
    setIsSyncingJira(true);
    setJiraStatus('syncing');
    try {
      const tasks = getSyncTasks(getConfirmedTasks());
      const { created } = await sendTasksToJira(session.confirmedMeetingId, tasks);
      setJiraStatus('success', created);
      toast.success(`Created ${created} issues in Jira!`);
    } catch (err) {
      setJiraStatus('failed');
      const message = err instanceof Error ? err.message : 'Jira sync failed';
      toast.error(message);
    } finally {
      setIsSyncingJira(false);
    }
  };

  const handleStartOver = () => {
    resetSession();
    goToStage(1);
    toast.info('Ready to process a new meeting.');
  };

  const handleViewDashboard = () => {
    navigate('/dashboard');
  };

  return (
    <div className="space-y-6">
      {/* Journey header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Guided Journey</h2>
          <p className="text-xs text-muted-foreground">
            AI-powered step-by-step meeting processing
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
          onClick={onExit}
        >
          <X className="w-3.5 h-3.5" />
          Exit
        </Button>
      </div>

      {/* Stage stepper */}
      <div className="bg-card/40 backdrop-blur-md border border-border/50 rounded-xl px-6 py-2">
        <AgentStepper current={session.stage} />
      </div>

      {/* Stage content */}
      <div className="min-h-[400px]">
        {session.stage === 1 && (
          <Stage1TeamSetup onContinue={() => goToStage(2)} />
        )}
        {session.stage === 2 && (
          <Stage2Intake
            transcript={session.transcript}
            participants={session.participants}
            context={session.context}
            onTranscriptChange={setTranscript}
            onParticipantsChange={setParticipants}
            onContextChange={setContext}
            onProcess={handleProcess}
            isProcessing={isProcessing}
          />
        )}
        {session.stage === 3 && (
          <Stage3Review
            reviewTasks={session.reviewTasks}
            blockers={session.extractedBlockers}
            updates={session.extractedUpdates}
            onUpdateTask={updateReviewTask}
            onConfirm={() => goToStage(4)}
            onBack={() => goToStage(2)}
          />
        )}
        {session.stage === 4 && (
          <Stage4Sync
            session={session}
            onPersist={handlePersist}
            onSyncTrello={handleSyncTrello}
            onSyncJira={handleSyncJira}
            onViewDashboard={handleViewDashboard}
            onStartOver={handleStartOver}
            isPersisting={isPersisting}
            isSyncingTrello={isSyncingTrello}
            isSyncingJira={isSyncingJira}
          />
        )}
      </div>
    </div>
  );
}
