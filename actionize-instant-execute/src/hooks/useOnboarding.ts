import { useState, useEffect, useCallback } from "react";
import {
  OnboardingStatus,
  OnboardingSummary,
  getOnboardingStatus,
  getOnboardingSummary,
  submitOnboardingRole,
  submitOnboardingProfile,
  submitOnboardingResponsibilities,
  submitOnboardingNotifications,
  submitOnboardingTeamConfirm,
  submitOnboardingFirstTask,
  completeOnboarding,
  skipOnboardingStep,
} from "@/services/api";

const STEP_LABELS: Record<number, string> = {
  1: "Welcome & Role",
  2: "Profile Setup",
  3: "Responsibilities",
  4: "Notifications",
  5: "Team",
  6: "Integrations",
  7: "First Task",
  8: "Complete",
};

export function useOnboarding(userId?: string) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [summary, setSummary] = useState<OnboardingSummary | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [s, sum] = await Promise.all([
        getOnboardingStatus(),
        getOnboardingSummary(),
      ]);
      setStatus(s);
      setSummary(sum);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, userId]);

  const completeStep = useCallback(async (step: string, data?: Record<string, unknown>) => {
    try {
      setSubmitting(true);
      setError(null);
      const { completeOnboardingStep } = await import("@/services/api");
      await completeOnboardingStep(step, data);
      await refresh();
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const skipStep = useCallback(async (step: string, reason?: string) => {
    try {
      setSubmitting(true);
      setError(null);
      await skipOnboardingStep(step, reason);
      await refresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const submitRole = useCallback(async (role: string, customRole?: string) => {
    try {
      setSubmitting(true);
      setError(null);
      await submitOnboardingRole({ role, customRole });
      await refresh();
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const submitProfile = useCallback(async (data: Parameters<typeof submitOnboardingProfile>[0]) => {
    try {
      setSubmitting(true);
      setError(null);
      const result = await submitOnboardingProfile(data);
      await refresh();
      return result;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const submitResponsibilities = useCallback(async (data: Parameters<typeof submitOnboardingResponsibilities>[0]) => {
    try {
      setSubmitting(true);
      setError(null);
      await submitOnboardingResponsibilities(data);
      await refresh();
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const submitNotifications = useCallback(async (data: Parameters<typeof submitOnboardingNotifications>[0]) => {
    try {
      setSubmitting(true);
      setError(null);
      await submitOnboardingNotifications(data);
      await refresh();
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const submitTeamConfirm = useCallback(async (data: Parameters<typeof submitOnboardingTeamConfirm>[0]) => {
    try {
      setSubmitting(true);
      setError(null);
      await submitOnboardingTeamConfirm(data);
      await refresh();
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const submitFirstTask = useCallback(async (data: Parameters<typeof submitOnboardingFirstTask>[0]) => {
    try {
      setSubmitting(true);
      setError(null);
      const result = await submitOnboardingFirstTask(data);
      await refresh();
      return result;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const finishOnboarding = useCallback(async () => {
    try {
      setSubmitting(true);
      setError(null);
      const result = await completeOnboarding();
      await refresh();
      return result;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  return {
    loading,
    submitting,
    error,
    status,
    summary,
    step: status?.current_step ?? 0,
    progress: status?.progress_pct ?? 0,
    completed: status?.completed ?? false,
    stepLabel: status?.current_step ? STEP_LABELS[status.current_step] ?? "" : "",
    refresh,
    completeStep,
    skipStep,
    submitRole,
    submitProfile,
    submitResponsibilities,
    submitNotifications,
    submitTeamConfirm,
    submitFirstTask,
    finishOnboarding,
  };
}
