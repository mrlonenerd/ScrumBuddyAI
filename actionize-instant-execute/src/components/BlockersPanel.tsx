import { AlertTriangle } from "lucide-react";
import type { Blocker } from "@/data/mockData";

interface BlockersPanelProps {
  blockers: Blocker[];
}

const severityStyles: Record<string, string> = {
  high: "border-destructive/40 bg-destructive/5",
  medium: "border-warning/40 bg-warning/5",
  low: "border-border bg-muted/30",
};

const severityBadge: Record<string, string> = {
  high: "bg-destructive text-destructive-foreground",
  medium: "bg-warning text-warning-foreground",
  low: "bg-muted text-muted-foreground",
};

const BlockersPanel = ({ blockers }: BlockersPanelProps) => {
  return (
    <div className="space-y-4">
      {blockers.map((b) => (
        <div
          key={b.id}
          className={`border rounded-xl p-5 card-hover ${severityStyles[b.severity]}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-destructive mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-foreground">{b.description}</p>
                <p className="text-xs text-muted-foreground mt-1">Reported by {b.reportedBy}</p>
              </div>
            </div>
            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${severityBadge[b.severity]}`}
            >
              {b.severity}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};

export default BlockersPanel;
