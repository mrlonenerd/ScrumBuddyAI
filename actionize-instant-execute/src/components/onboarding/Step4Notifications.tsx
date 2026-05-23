import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SkipButton } from "./SkipButton";

interface Step4NotificationsProps {
  onNext: (data: {
    email_enabled: boolean;
    email_frequency: string;
    inapp_enabled: boolean;
    inapp_sound: boolean;
    slack_enabled: boolean;
    quiet_hours_start?: string;
    quiet_hours_end?: string;
    critical_alerts: string[];
  }) => void;
  onSkip: () => void;
  submitting: boolean;
}

export function Step4Notifications({ onNext, onSkip, submitting }: Step4NotificationsProps) {
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [emailFreq, setEmailFreq] = useState("digest");
  const [inappEnabled, setInappEnabled] = useState(true);
  const [inappSound, setInappSound] = useState(false);
  const [slackEnabled, setSlackEnabled] = useState(false);
  const [quietHours, setQuietHours] = useState(true);
  const [quietStart, setQuietStart] = useState("18:00");
  const [quietEnd, setQuietEnd] = useState("09:00");
  const [criticalAlerts, setCriticalAlerts] = useState<string[]>(["blocker", "due_today", "mention"]);

  const toggleCritical = (item: string) => {
    setCriticalAlerts((prev) => prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]);
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold">Stay Connected</h2>
        <p className="text-muted-foreground">Choose how you want to be notified</p>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between p-4 rounded-lg border">
          <div>
            <Label className="text-base font-medium">Email Notifications</Label>
            <p className="text-sm text-muted-foreground">Receive updates via email</p>
          </div>
          <Switch checked={emailEnabled} onCheckedChange={setEmailEnabled} />
        </div>

        {emailEnabled && (
          <div className="pl-4 space-y-2">
            <Label>Frequency</Label>
            <select
              value={emailFreq}
              onChange={(e) => setEmailFreq(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="daily">Daily summary</option>
              <option value="digest">Weekly digest</option>
              <option value="realtime">Real-time</option>
            </select>
          </div>
        )}

        <div className="flex items-center justify-between p-4 rounded-lg border">
          <div>
            <Label className="text-base font-medium">In-App Notifications</Label>
            <p className="text-sm text-muted-foreground">Notification bell in app</p>
          </div>
          <Switch checked={inappEnabled} onCheckedChange={setInappEnabled} />
        </div>

        {inappEnabled && (
          <div className="pl-4 flex items-center justify-between">
            <Label>Sound</Label>
            <Switch checked={inappSound} onCheckedChange={setInappSound} />
          </div>
        )}

        <div className="flex items-center justify-between p-4 rounded-lg border">
          <div>
            <Label className="text-base font-medium">Slack (if connected)</Label>
            <p className="text-sm text-muted-foreground">Send notifications to Slack</p>
          </div>
          <Switch checked={slackEnabled} onCheckedChange={setSlackEnabled} />
        </div>

        <div className="flex items-center justify-between p-4 rounded-lg border">
          <div>
            <Label className="text-base font-medium">Quiet Hours</Label>
            <p className="text-sm text-muted-foreground">Pause notifications during certain hours</p>
          </div>
          <Switch checked={quietHours} onCheckedChange={setQuietHours} />
        </div>

        {quietHours && (
          <div className="pl-4 grid grid-cols-2 gap-3">
            <div>
              <Label>From</Label>
              <input
                type="time"
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <Label>To</Label>
              <input
                type="time"
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <Label>Critical Alerts Only</Label>
          <div className="space-y-2">
            {[
              { value: "blocker", label: "Blocker identified" },
              { value: "due_today", label: "Task due today" },
              { value: "mention", label: "Someone mentioned me" },
            ].map((item) => (
              <div key={item.value} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={criticalAlerts.includes(item.value)}
                  onChange={() => toggleCritical(item.value)}
                  className="rounded border-muted-foreground"
                />
                <Label className="text-sm font-normal">{item.label}</Label>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-4">
        <SkipButton onSkip={onSkip} disabled={submitting} />
        <Button
          onClick={() =>
            onNext({
              email_enabled: emailEnabled,
              email_frequency: emailFreq,
              inapp_enabled: inappEnabled,
              inapp_sound: inappSound,
              slack_enabled: slackEnabled,
              quiet_hours_start: quietHours ? quietStart : undefined,
              quiet_hours_end: quietHours ? quietEnd : undefined,
              critical_alerts: criticalAlerts,
            })
          }
          disabled={submitting}
        >
          {submitting ? "Saving..." : "Next"}
        </Button>
      </div>
    </div>
  );
}
