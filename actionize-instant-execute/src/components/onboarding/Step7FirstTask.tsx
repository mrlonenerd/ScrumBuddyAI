import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SkipButton } from "./SkipButton";

interface Step7FirstTaskProps {
  onNext: (data: { title: string; description?: string; priority?: string; due_date?: string }) => void;
  onSkip: () => void;
  submitting: boolean;
}

export function Step7FirstTask({ onNext, onSkip, submitting }: Step7FirstTaskProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("high");
  const [dueDate, setDueDate] = useState(new Date().toISOString().split("T")[0]);

  const PRIORITIES = ["low", "normal", "high"];

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold">Create Your First Task</h2>
        <p className="text-muted-foreground">Let's get something on your board</p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="taskTitle">Task Title</Label>
          <Input
            id="taskTitle"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Complete user setup"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="taskDesc">Description (optional)</Label>
          <Textarea
            id="taskDesc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add more details..."
            rows={3}
          />
        </div>

        <div className="space-y-2">
          <Label>Priority</Label>
          <div className="flex gap-2">
            {PRIORITIES.map((p) => (
              <div
                key={p}
                className={`flex-1 p-3 rounded-lg border cursor-pointer text-center capitalize transition-all ${
                  priority === p ? "border-primary bg-primary/5 font-medium" : "border-border text-muted-foreground"
                }`}
                onClick={() => setPriority(p)}
              >
                {p}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="dueDate">Due Date</Label>
          <Input
            id="dueDate"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>
      </div>

      <div className="flex items-center justify-between pt-4">
        <SkipButton onSkip={onSkip} disabled={submitting} label="Skip this" />
        <Button onClick={() => onNext({ title, description, priority, due_date: dueDate })} disabled={submitting || !title}>
          {submitting ? "Creating..." : "Create Task"}
        </Button>
      </div>
    </div>
  );
}
