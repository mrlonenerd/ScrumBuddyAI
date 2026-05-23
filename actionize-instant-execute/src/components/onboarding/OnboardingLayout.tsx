import { ReactNode } from "react";
import { ProgressBar } from "./ProgressBar";
import { Zap } from "lucide-react";

interface OnboardingLayoutProps {
  step: number;
  progress: number;
  totalSteps: number;
  children: ReactNode;
}

export function OnboardingLayout({ step, progress, totalSteps, children }: OnboardingLayoutProps) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm">
        <div className="container max-w-3xl mx-auto px-6 py-4 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
            <Zap className="w-4 h-4 text-primary-foreground" />
          </div>
          <h1 className="text-lg font-bold tracking-tight">Actionize</h1>
        </div>
      </header>

      <div className="container max-w-3xl mx-auto px-6 py-6">
        <ProgressBar step={step} totalSteps={totalSteps} progressPct={progress} />
      </div>

      <main className="container max-w-3xl mx-auto px-6 pb-12 flex-1 flex items-start justify-center pt-8">
        {children}
      </main>
    </div>
  );
}
