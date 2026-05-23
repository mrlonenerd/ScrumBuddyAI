import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SkipButton } from "./SkipButton";

interface Step3ResponsibilitiesProps {
  onNext: (data: { responsibilities: string[]; capacity: string; skill_level: string }) => void;
  onSkip: () => void;
  submitting: boolean;
  role?: string;
}

const ROLE_SKILLS: Record<string, string[]> = {
  "Backend Developer": ["API Development", "Database Design", "Authentication & Security", "Performance Optimization", "System Architecture", "Deployment & DevOps"],
  "Frontend Developer": ["UI/UX Implementation", "Component Development", "State Management", "Responsive Design", "Performance Optimization", "Accessibility"],
  "Product Manager": ["Feature Definition", "Roadmap Planning", "Progress Tracking", "Stakeholder Communication", "User Research", "Sprint Planning"],
  "Designer": ["UI Design", "UX Research", "Prototyping", "Design Systems", "Accessibility", "Visual Design"],
  "DevOps Engineer": ["CI/CD Pipelines", "Cloud Infrastructure", "Monitoring & Alerting", "Containerization", "Security", "Automation"],
  "QA Engineer": ["Test Automation", "Manual Testing", "Performance Testing", "Security Testing", "Test Planning", "Bug Tracking"],
};

const CAPACITIES = [
  { value: "low", label: "Low", desc: "1-2 new tasks/week" },
  { value: "medium", label: "Medium", desc: "3-5 new tasks/week" },
  { value: "high", label: "High", desc: "6+ new tasks/week" },
];

const SKILL_LEVELS = [
  { value: "junior", label: "Junior", desc: "Learning" },
  { value: "mid", label: "Mid-level", desc: "Experienced" },
  { value: "senior", label: "Senior", desc: "Expert" },
];

export function Step3Responsibilities({ onNext, onSkip, submitting, role }: Step3ResponsibilitiesProps) {
  const skills = ROLE_SKILLS[role || ""] || ["API Development", "UI/UX", "Testing", "Planning", "DevOps", "Documentation"];
  const [selected, setSelected] = useState<string[]>([skills[0]]);
  const [capacity, setCapacity] = useState("medium");
  const [skillLevel, setSkillLevel] = useState("mid");

  const toggle = (skill: string) => {
    setSelected((prev) => prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]);
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold">Your Strengths</h2>
        <p className="text-muted-foreground">Select what you typically work on</p>
      </div>

      <div className="space-y-3">
        <Label>What are your strengths? (Select all that apply)</Label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {skills.map((skill) => (
            <div
              key={skill}
              className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer transition-all ${
                selected.includes(skill) ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
              }`}
              onClick={() => toggle(skill)}
            >
              <div className={`w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center ${
                selected.includes(skill) ? "border-primary bg-primary" : "border-muted-foreground"
              }`}>
                {selected.includes(skill) && <span className="text-white text-xs">✓</span>}
              </div>
              <span className="text-sm">{skill}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <Label>How much capacity do you have?</Label>
        <div className="grid grid-cols-3 gap-2">
          {CAPACITIES.map((c) => (
            <div
              key={c.value}
              className={`p-3 rounded-lg border cursor-pointer text-center transition-all ${
                capacity === c.value ? "border-primary bg-primary/5" : "border-border"
              }`}
              onClick={() => setCapacity(c.value)}
            >
              <div className="font-medium text-sm">{c.label}</div>
              <div className="text-xs text-muted-foreground">{c.desc}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <Label>Skill level</Label>
        <div className="grid grid-cols-3 gap-2">
          {SKILL_LEVELS.map((s) => (
            <div
              key={s.value}
              className={`p-3 rounded-lg border cursor-pointer text-center transition-all ${
                skillLevel === s.value ? "border-primary bg-primary/5" : "border-border"
              }`}
              onClick={() => setSkillLevel(s.value)}
            >
              <div className="font-medium text-sm">{s.label}</div>
              <div className="text-xs text-muted-foreground">{s.desc}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between pt-4">
        <SkipButton onSkip={onSkip} disabled={submitting} />
        <Button onClick={() => onNext({ responsibilities: selected, capacity, skill_level: skillLevel })} disabled={submitting || selected.length === 0}>
          {submitting ? "Saving..." : "Next"}
        </Button>
      </div>
    </div>
  );
}
