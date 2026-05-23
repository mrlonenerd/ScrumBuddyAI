import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SkipButton } from "./SkipButton";

interface Step1RoleProps {
  onNext: (role: string, customRole?: string) => void;
  onSkip: () => void;
  submitting: boolean;
}

const ROLES = [
  { id: "Backend Developer", label: "Backend Developer", desc: "Write & review API code, design databases" },
  { id: "Frontend Developer", label: "Frontend Developer", desc: "Build UI/UX, fix bugs & optimize" },
  { id: "Product Manager", label: "Product Manager", desc: "Define features, track progress" },
  { id: "Designer", label: "Designer", desc: "Create mockups, design systems" },
  { id: "DevOps Engineer", label: "DevOps Engineer", desc: "Manage infrastructure, CI/CD pipelines" },
  { id: "QA Engineer", label: "QA Engineer", desc: "Test, automate & ensure quality" },
  { id: "Other", label: "Other / Not sure yet", desc: "I'll help you figure it out" },
];

export function Step1Role({ onNext, onSkip, submitting }: Step1RoleProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [customRole, setCustomRole] = useState("");

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold">Welcome to Actionize!</h2>
        <p className="text-muted-foreground">Let's get you set up in 2 minutes. What's your primary role?</p>
      </div>

      <div className="grid gap-3">
        {ROLES.map((r) => (
          <Card
            key={r.id}
            className={`cursor-pointer transition-all hover:border-primary ${selected === r.id ? "border-primary ring-1 ring-primary" : ""}`}
            onClick={() => setSelected(r.id)}
          >
            <CardHeader className="p-4">
              <div className="flex items-start gap-3">
                <div className={`w-5 h-5 rounded-full border-2 flex-shrink-0 mt-0.5 ${selected === r.id ? "border-primary bg-primary" : "border-muted-foreground"}`}>
                  {selected === r.id && <div className="w-full h-full flex items-center justify-center text-white text-xs">✓</div>}
                </div>
                <div>
                  <CardTitle className="text-base">{r.label}</CardTitle>
                  <CardDescription className="text-sm">{r.desc}</CardDescription>
                </div>
              </div>
            </CardHeader>
          </Card>
        ))}
      </div>

      {selected === "Other" && (
        <div className="space-y-2">
          <Label htmlFor="customRole">Tell us your role</Label>
          <Input
            id="customRole"
            placeholder="e.g. Engineering Manager"
            value={customRole}
            onChange={(e) => setCustomRole(e.target.value)}
          />
        </div>
      )}

      <div className="flex items-center justify-between pt-4">
        <SkipButton onSkip={onSkip} disabled={submitting} />
        <Button
          onClick={() => selected && onNext(selected, selected === "Other" ? customRole : undefined)}
          disabled={!selected || submitting}
        >
          {submitting ? "Saving..." : "Next"}
        </Button>
      </div>
    </div>
  );
}
