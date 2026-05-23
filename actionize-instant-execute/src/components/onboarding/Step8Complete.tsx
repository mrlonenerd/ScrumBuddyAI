import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useNavigate } from "react-router-dom";
import { OnboardingSummary } from "@/services/api";

interface Step8CompleteProps {
  summary: OnboardingSummary | null;
  onComplete: () => void;
  submitting: boolean;
  userName?: string;
  teamName?: string;
}

export function Step8Complete({ summary, onComplete, submitting, userName, teamName }: Step8CompleteProps) {
  const navigate = useNavigate();

  const stepsTotal = summary?.total_steps ?? 8;
  const stepsDone = summary?.steps_completed ?? 0;
  const pct = Math.round((stepsDone / stepsTotal) * 100);

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <div className="text-5xl mb-4">🎉</div>
        <h2 className="text-2xl font-bold">You're All Set!</h2>
        <p className="text-muted-foreground">Welcome to Actionize{userName ? `, ${userName}` : ""}!</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your Setup</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex justify-between text-sm">
            <span>Progress</span>
            <span className="font-medium">{pct}%</span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div className="bg-primary h-2 rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>

          <div className="space-y-2 pt-2">
            {summary?.steps.map((s) => (
              <div key={s.step} className="flex items-center gap-2 text-sm">
                <span className="text-lg">
                  {s.status === "completed" ? "✅" : s.status === "skipped" ? "⏭️" : "⬜"}
                </span>
                <span className={s.status === "pending" ? "text-muted-foreground" : ""}>
                  {s.step.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2 space-y-1 text-sm text-muted-foreground">
            <p>• {summary?.tasks_created ?? 0} task(s) created</p>
            <p>• {summary?.integrations_connected ?? 0} integration(s) connected</p>
            {teamName && <p>• Member of {teamName}</p>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quick Reference</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>• <strong>Create task:</strong> Click "+" button on dashboard</p>
          <p>• <strong>Update status:</strong> Drag task card</p>
          <p>• <strong>Process meeting:</strong> Paste transcript on Home</p>
          <p>• <strong>Invite team:</strong> Settings → Team</p>
        </CardContent>
      </Card>

      <div className="flex items-center justify-center gap-3 pt-4">
        <Button
          onClick={async () => {
            await onComplete();
            navigate("/dashboard");
          }}
          disabled={submitting}
          size="lg"
        >
          {submitting ? "Finishing..." : "Go to Dashboard"}
        </Button>
        <Button variant="outline" onClick={() => navigate("/")} disabled={submitting}>
          Home
        </Button>
      </div>
    </div>
  );
}
