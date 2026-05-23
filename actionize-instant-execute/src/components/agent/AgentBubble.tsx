import { Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AgentBubbleProps {
  message: string;
  className?: string;
}

export function AgentBubble({ message, className }: AgentBubbleProps) {
  return (
    <div className={cn('flex items-start gap-3 animate-in fade-in slide-in-from-left-4 duration-500', className)}>
      {/* Agent avatar */}
      <div className="shrink-0 w-9 h-9 rounded-full bg-primary/20 border border-primary/40 flex items-center justify-center shadow-[0_0_12px_hsl(190_90%_50%/0.3)]">
        <Zap className="w-4 h-4 text-primary" />
      </div>

      {/* Bubble */}
      <div className="relative max-w-prose">
        {/* Left accent bar */}
        <div className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-primary/60" />

        <div className="bg-card/60 backdrop-blur-md border border-primary/20 rounded-xl rounded-tl-none px-4 py-3 ml-2 shadow-sm">
          <p className="text-sm text-foreground/90 leading-relaxed">{message}</p>
        </div>

        {/* Agent label */}
        <span className="ml-2 mt-1 block text-[10px] text-muted-foreground font-mono uppercase tracking-wider">
          Actionize AI
        </span>
      </div>
    </div>
  );
}
