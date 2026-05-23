import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SkipButton } from "./SkipButton";

interface Step2ProfileProps {
  onNext: (data: {
    name?: string;
    title?: string;
    timezone?: string;
    bio?: string;
    avatar_url?: string;
    useGravatar?: boolean;
  }) => void;
  onSkip: () => void;
  submitting: boolean;
  defaultName?: string;
}

const TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Kolkata",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Asia/Dubai",
  "Australia/Sydney",
  "Pacific/Auckland",
];

export function Step2Profile({ onNext, onSkip, submitting, defaultName }: Step2ProfileProps) {
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [name, setName] = useState(defaultName || "");
  const [title, setTitle] = useState("");
  const [timezone, setTimezone] = useState(TIMEZONES.includes(browserTz) ? browserTz : "UTC");
  const [bio, setBio] = useState("");
  const [useGravatar, setUseGravatar] = useState(true);

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold">Set Up Your Profile</h2>
        <p className="text-muted-foreground">Help your team recognize you</p>
      </div>

      <div className="flex items-center justify-center">
        <Avatar className="w-20 h-20">
          <AvatarImage src="" />
          <AvatarFallback className="text-lg">{(name || "U").charAt(0).toUpperCase()}</AvatarFallback>
        </Avatar>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="useGravatar"
            checked={useGravatar}
            onChange={(e) => setUseGravatar(e.target.checked)}
            className="rounded border-muted-foreground"
          />
          <Label htmlFor="useGravatar">Use Gravatar (from email)</Label>
        </div>

        <div className="space-y-2">
          <Label htmlFor="name">Full Name</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="title">Job Title</Label>
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Senior Engineer" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="timezone">Timezone</Label>
          <select
            id="timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
          >
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">Detected: {browserTz}</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="bio">Bio (optional)</Label>
          <Textarea
            id="bio"
            value={bio}
            onChange={(e) => e.target.value.length <= 200 && setBio(e.target.value)}
            placeholder="Tell us about yourself..."
            rows={3}
          />
          <p className="text-xs text-muted-foreground text-right">{bio.length}/200</p>
        </div>
      </div>

      <div className="flex items-center justify-between pt-4">
        <SkipButton onSkip={onSkip} disabled={submitting} />
        <Button onClick={() => onNext({ name, title, timezone, bio, useGravatar })} disabled={submitting || !name}>
          {submitting ? "Saving..." : "Save & Continue"}
        </Button>
      </div>
    </div>
  );
}
