import { Progress } from "@/components/ui/progress";

interface ProgressBarProps {
  step: number;
  totalSteps: number;
  progressPct: number;
}

export function ProgressBar({ step, totalSteps, progressPct }: ProgressBarProps) {
  return (
    <div className="w-full space-y-2">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>Step {step} of {totalSteps}</span>
        <span>{progressPct}%</span>
      </div>
      <Progress value={progressPct} className="h-2" />
    </div>
  );
}
