import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AgentStage } from '@/data/mockData';

const STAGES: { num: AgentStage; label: string }[] = [
  { num: 1, label: 'Team Setup' },
  { num: 2, label: 'Meeting Intake' },
  { num: 3, label: 'Task Review' },
  { num: 4, label: 'Sync & Save' },
  { num: 5, label: 'Dashboard' },
];

interface AgentStepperProps {
  current: AgentStage;
}

export function AgentStepper({ current }: AgentStepperProps) {
  return (
    <div className="w-full py-4">
      <div className="flex items-center justify-between relative">
        {/* Connecting line behind */}
        <div className="absolute top-5 left-0 right-0 h-px bg-border/60 z-0" />

        {STAGES.map((stage, idx) => {
          const isCompleted = stage.num < current;
          const isActive = stage.num === current;
          const isUpcoming = stage.num > current;

          return (
            <div key={stage.num} className="flex flex-col items-center gap-2 z-10 flex-1">
              {/* Step circle */}
              <div
                className={cn(
                  'w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold transition-all duration-300 relative',
                  isCompleted && 'bg-green-500/20 border-2 border-green-500 text-green-400',
                  isActive && [
                    'bg-primary/20 border-2 border-primary text-primary',
                    'shadow-[0_0_16px_hsl(190_90%_50%/0.5),0_0_32px_hsl(190_90%_50%/0.2)]',
                    'ring-4 ring-primary/10',
                  ],
                  isUpcoming && 'bg-card border-2 border-border/50 text-muted-foreground'
                )}
              >
                {isCompleted ? (
                  <Check className="w-4 h-4 text-green-400" strokeWidth={2.5} />
                ) : (
                  <span>{stage.num}</span>
                )}

                {/* Active pulse ring */}
                {isActive && (
                  <span className="absolute inset-0 rounded-full border-2 border-primary/40 animate-ping opacity-60" />
                )}
              </div>

              {/* Label */}
              <span
                className={cn(
                  'text-xs font-medium text-center leading-tight transition-colors duration-200 hidden sm:block',
                  isCompleted && 'text-green-400',
                  isActive && 'text-primary',
                  isUpcoming && 'text-muted-foreground/60'
                )}
              >
                {stage.label}
              </span>

              {/* Active indicator dot */}
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse hidden sm:block" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
