import { useState, useCallback } from 'react';
import type { AgentSession, ReviewTask, AgentStage } from '@/data/mockData';
import { INITIAL_SESSION } from '@/data/mockData';

export function useAgentSession() {
  const [session, setSession] = useState<AgentSession>(INITIAL_SESSION);

  const goToStage = useCallback((stage: AgentStage) => {
    setSession(s => ({ ...s, stage }));
  }, []);

  const resetSession = useCallback(() => {
    setSession(INITIAL_SESSION);
  }, []);

  const setTranscript = useCallback((transcript: string) => {
    setSession(s => ({ ...s, transcript }));
  }, []);

  const setParticipants = useCallback((participants: string[]) => {
    setSession(s => ({ ...s, participants }));
  }, []);

  const setContext = useCallback((context: string) => {
    setSession(s => ({ ...s, context }));
  }, []);

  const setExtractedData = useCallback((data: {
    reviewTasks: ReviewTask[];
    extractedBlockers: AgentSession['extractedBlockers'];
    extractedUpdates: AgentSession['extractedUpdates'];
    managerSummary: string;
  }) => {
    setSession(s => ({ ...s, ...data }));
  }, []);

  const updateReviewTask = useCallback((taskId: string, updates: Partial<ReviewTask>) => {
    setSession(s => ({
      ...s,
      reviewTasks: s.reviewTasks.map(t => t.id === taskId ? { ...t, ...updates } : t),
    }));
  }, []);

  const setConfirmedMeetingId = useCallback((id: string) => {
    setSession(s => ({ ...s, confirmedMeetingId: id }));
  }, []);

  const setTrelloStatus = useCallback((status: AgentSession['trelloSyncStatus'], cardCount?: number) => {
    setSession(s => ({ ...s, trelloSyncStatus: status, trelloCardCount: cardCount ?? s.trelloCardCount }));
  }, []);

  const setJiraStatus = useCallback((status: AgentSession['jiraSyncStatus'], issueCount?: number) => {
    setSession(s => ({ ...s, jiraSyncStatus: status, jiraIssueCount: issueCount ?? s.jiraIssueCount }));
  }, []);

  return {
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
  };
}
