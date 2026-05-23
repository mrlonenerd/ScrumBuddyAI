import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

import { useOnboarding } from "@/hooks/useOnboarding";
import { OnboardingLayout } from "./OnboardingLayout";
import { Step1Role } from "./Step1Role";
import { Step2Profile } from "./Step2Profile";
import { Step3Responsibilities } from "./Step3Responsibilities";
import { Step4Notifications } from "./Step4Notifications";
import { Step5TeamConfirm } from "./Step5TeamConfirm";
import { Step6Integrations } from "./Step6Integrations";
import { Step7FirstTask } from "./Step7FirstTask";
import { Step8Complete } from "./Step8Complete";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

const TOTAL_STEPS = 8;

export function OnboardingWrapper() {
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const {
    loading,
    submitting,
    error,
    status,
    summary,
    step,
    progress,
    submitRole,
    submitProfile,
    submitResponsibilities,
    submitNotifications,
    submitTeamConfirm,
    submitFirstTask,
    finishOnboarding,
    refresh,
  } = useOnboarding();

  if (authLoading || loading) {
    return (
      <OnboardingLayout step={0} progress={0} totalSteps={TOTAL_STEPS}>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      </OnboardingLayout>
    );
  }

  if (!isAuthenticated) {
    return (
      <OnboardingLayout step={0} progress={0} totalSteps={TOTAL_STEPS}>
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <p className="text-muted-foreground">Please sign in to set up your profile</p>
          <Button onClick={() => navigate("/login")}>Sign In</Button>
        </div>
      </OnboardingLayout>
    );
  }

  if (status?.completed) {
    return (
      <OnboardingLayout step={TOTAL_STEPS} progress={100} totalSteps={TOTAL_STEPS}>
        <Step8Complete
          summary={summary}
          onComplete={async () => {}}
          submitting={false}
        />
      </OnboardingLayout>
    );
  }

  const lastCompletedStep = status?.current_step || 0;
  const nextStep = Math.min(lastCompletedStep + 1, TOTAL_STEPS);
  const progressPct = status?.progress_pct || 0;

  const stepNames = ["step_1_role", "step_2_profile", "step_3_responsibilities", "step_4_notifications", "step_5_team", "step_6_integrations", "step_7_task", "step_8_complete"];

  const skipAndAdvance = async (stepNum: number) => {
    const { skipOnboardingStep: skipApi } = await import("@/services/api");
    await skipApi(stepNames[stepNum - 1]);
    await refresh();
  };

  const renderStep = () => {
    switch (nextStep) {
      case 1:
        return (
          <Step1Role
            onNext={(role, customRole) => submitRole(role, customRole)}
            onSkip={() => skipAndAdvance(1)}
            submitting={submitting}
          />
        );
      case 2:
        return (
          <Step2Profile
            onNext={(data) => submitProfile(data)}
            onSkip={() => skipAndAdvance(2)}
            submitting={submitting}
          />
        );
      case 3:
        return (
          <Step3Responsibilities
            onNext={(data) => submitResponsibilities(data)}
            onSkip={() => skipAndAdvance(3)}
            submitting={submitting}
            role={user?.role}
          />
        );
      case 4:
        return (
          <Step4Notifications
            onNext={(data) => submitNotifications(data)}
            onSkip={() => skipAndAdvance(4)}
            submitting={submitting}
          />
        );
      case 5:
        return (
          <Step5TeamConfirm
            onNext={(data) => submitTeamConfirm(data)}
            onSkip={() => skipAndAdvance(5)}
            submitting={submitting}
          />
        );
      case 6:
        return (
          <Step6Integrations
            onNext={async (selected: string[]) => {
              const { completeOnboardingStep } = await import("@/services/api");
              await completeOnboardingStep("step_6_integrations", { integrations: selected });
              if (selected.length > 0) {
                const apiBase = import.meta.env.VITE_API_URL ?? "http://localhost:3001";
                const headers = { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` };
                await Promise.all(selected.map((type) =>
                  fetch(`${apiBase}/onboarding/integrations/connect`, {
                    method: "POST", headers, body: JSON.stringify({ integration_type: type, token: "pending" }),
                  }).catch(() => {})
                ));
              }
              await refresh();
            }}
            onSkip={() => skipAndAdvance(6)}
            submitting={submitting}
          />
        );
      case 7:
        return (
          <Step7FirstTask
            onNext={(data) => submitFirstTask(data)}
            onSkip={() => skipAndAdvance(7)}
            submitting={submitting}
          />
        );
      case 8:
        return (
          <Step8Complete
            summary={summary}
            onComplete={finishOnboarding}
            submitting={submitting}
          />
        );
      default:
        return <div>Unknown step</div>;
    }
  };

  return (
    <OnboardingLayout step={nextStep} progress={progressPct || 0} totalSteps={TOTAL_STEPS}>
      {error && (
        <div className="w-full mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm text-center">
          {error}
        </div>
      )}
      {renderStep()}
    </OnboardingLayout>
  );
}
