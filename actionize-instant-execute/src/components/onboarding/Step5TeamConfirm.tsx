import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SkipButton } from "./SkipButton";
import { UserRecord } from "@/data/mockData";
import { getAllUsers } from "@/services/api";

interface Step5TeamConfirmProps {
  onNext: (data: { team_id?: string; confirmed: boolean; invite_members?: { email: string; role: string }[] }) => void;
  onSkip: () => void;
  submitting: boolean;
}

export function Step5TeamConfirm({ onNext, onSkip, submitting }: Step5TeamConfirmProps) {
  const [members, setMembers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAllUsers()
      .then(setMembers)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold">Your Team</h2>
        <p className="text-muted-foreground">Here are the people you'll be working with</p>
      </div>

      {loading ? (
        <div className="text-center text-muted-foreground py-8">Loading team...</div>
      ) : (
        <div className="space-y-2">
          {members.map((m) => (
            <Card key={m.id}>
              <CardHeader className="p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-medium">{m.name}</CardTitle>
                    <p className="text-xs text-muted-foreground">{m.role}</p>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    {m.responsibilities?.length || 0} skills
                  </Badge>
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      <div className="p-4 rounded-lg bg-muted/50 space-y-3">
        <Label className="text-sm font-medium">Invite more teammates (optional)</Label>
        <p className="text-xs text-muted-foreground">You can also invite them later from Settings</p>
      </div>

      <div className="flex items-center justify-between pt-4">
        <SkipButton onSkip={onSkip} disabled={submitting} />
        <Button onClick={() => onNext({ confirmed: true })} disabled={submitting}>
          {submitting ? "Saving..." : "Confirm & Continue"}
        </Button>
      </div>
    </div>
  );
}
