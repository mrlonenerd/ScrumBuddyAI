import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SkipButton } from "./SkipButton";

interface Step6IntegrationsProps {
  onNext: (selected: string[]) => void;
  onSkip: () => void;
  submitting: boolean;
}

const INTEGRATIONS = [
  {
    id: "trello",
    name: "Trello",
    desc: "Sync tasks to your Trello board",
    color: "#0079BF",
  },
  {
    id: "jira",
    name: "Jira",
    desc: "Create Jira issues from tasks",
    color: "#0052CC",
  },
  {
    id: "slack",
    name: "Slack",
    desc: "Get notifications in Slack",
    color: "#4A154B",
  },
];

export function Step6Integrations({ onNext, onSkip, submitting }: Step6IntegrationsProps) {
  const [selected, setSelected] = useState<string[]>([]);

  const toggle = (id: string) => {
    setSelected((prev) => prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]);
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold">Connect Your Tools</h2>
        <p className="text-muted-foreground">Choose which integrations to enable</p>
      </div>

      <div className="space-y-3">
        {INTEGRATIONS.map((int) => (
          <Card
            key={int.id}
            className={`cursor-pointer transition-all hover:border-primary ${
              selected.includes(int.id) ? "border-primary ring-1 ring-primary" : ""
            }`}
            onClick={() => toggle(int.id)}
          >
            <CardHeader className="p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold text-sm"
                    style={{ backgroundColor: int.color }}
                  >
                    {int.name.charAt(0)}
                  </div>
                  <div>
                    <CardTitle className="text-base">{int.name}</CardTitle>
                    <CardDescription>{int.desc}</CardDescription>
                  </div>
                </div>
                <Badge variant={selected.includes(int.id) ? "default" : "outline"}>
                  {selected.includes(int.id) ? "Selected" : "Not connected"}
                </Badge>
              </div>
            </CardHeader>
          </Card>
        ))}
      </div>

      <div className="flex items-center justify-between pt-4">
        <SkipButton onSkip={onSkip} disabled={submitting} label="Skip integrations" />
        <Button onClick={() => onNext(selected)} disabled={submitting}>
          {submitting ? "Saving..." : selected.length > 0 ? "Save & Continue" : "Next"}
        </Button>
      </div>
    </div>
  );
}
