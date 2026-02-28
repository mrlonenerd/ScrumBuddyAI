import { User } from "lucide-react";
import type { ParticipantUpdate } from "@/data/mockData";

interface ParticipantUpdatesProps {
  participants: ParticipantUpdate[];
}

const ParticipantUpdates = ({ participants }: ParticipantUpdatesProps) => {
  return (
    <div className="space-y-4">
      {participants.map((p) => (
        <div key={p.name} className="bg-card border border-border rounded-xl p-5 card-hover">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center">
              <User className="w-4 h-4 text-accent-foreground" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">{p.name}</h3>
              <p className="text-xs text-muted-foreground">{p.role}</p>
            </div>
          </div>
          <ul className="space-y-2">
            {p.updates.map((u, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-foreground/80">
                <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                {u}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
};

export default ParticipantUpdates;
