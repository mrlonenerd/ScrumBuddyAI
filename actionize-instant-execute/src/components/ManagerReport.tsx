import { BarChart3, Users, AlertTriangle, ListTodo, Clock } from "lucide-react";
import type { MeetingResult } from "@/data/mockData";

interface ManagerReportProps {
  summary: MeetingResult["summary"];
}

const ManagerReport = ({ summary }: ManagerReportProps) => {
  const stats = [
    { label: "Participants", value: summary.totalParticipants, icon: Users, color: "text-primary" },
    { label: "Tasks Created", value: summary.totalTasks, icon: ListTodo, color: "text-success" },
    { label: "Blockers", value: summary.totalBlockers, icon: AlertTriangle, color: "text-destructive" },
    { label: "Duration", value: summary.meetingDuration, icon: Clock, color: "text-warning" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="bg-card border border-border rounded-xl p-5 card-hover text-center"
          >
            <s.icon className={`w-5 h-5 mx-auto mb-2 ${s.color}`} />
            <p className="text-2xl font-bold text-foreground">{s.value}</p>
            <p className="text-xs text-muted-foreground mt-1">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <BarChart3 className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">Executive Summary</h3>
        </div>
        <p className="text-sm text-foreground/80 leading-relaxed">
          Meeting covered updates from <strong>{summary.totalParticipants} participants</strong> across engineering,
          product, and design. <strong>{summary.totalTasks} action items</strong> were identified with{" "}
          <strong>{summary.totalBlockers} active blockers</strong> requiring immediate attention. CI/CD pipeline
          failure is the highest-priority blocker affecting deployment velocity. Recommended follow-up in 48 hours.
        </p>
      </div>
    </div>
  );
};

export default ManagerReport;
