import { useState } from "react";
import { Users, AlertTriangle, ListTodo, BarChart3, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ParticipantUpdates from "./ParticipantUpdates";
import BlockersPanel from "./BlockersPanel";
import TasksPanel from "./TasksPanel";
import ManagerReport from "./ManagerReport";
import type { MeetingResult } from "@/data/mockData";
import { toast } from "sonner";
import { sendTasksToTrello } from "@/services/api";

interface OutputDashboardProps {
  result: MeetingResult;
  meetingId: string;
}

const OutputDashboard = ({ result, meetingId }: OutputDashboardProps) => {
  const [activeTab, setActiveTab] = useState("updates");
  const [isSending, setIsSending] = useState(false);

  const handleSendToTrello = async () => {
    setIsSending(true);
    try {
      const { created, failed } = await sendTasksToTrello(meetingId, result.tasks);
      if (failed > 0) {
        toast.warning("Partially exported to Trello", {
          description: `${created} cards created, ${failed} failed.`,
        });
      } else {
        toast.success("Tasks sent to Trello!", {
          description: `${created} tasks exported successfully.`,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      toast.error("Trello export failed", { description: message });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">
          Output Dashboard
        </h2>
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
          <span className="w-2 h-2 rounded-full bg-success" />
          {result.summary.totalTasks} tasks · {result.summary.totalBlockers} blockers
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col">
        <TabsList className="w-full grid grid-cols-4 mb-4">
          <TabsTrigger value="updates" className="gap-1.5 text-xs">
            <Users className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Updates</span>
          </TabsTrigger>
          <TabsTrigger value="blockers" className="gap-1.5 text-xs">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Blockers</span>
          </TabsTrigger>
          <TabsTrigger value="tasks" className="gap-1.5 text-xs">
            <ListTodo className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tasks</span>
          </TabsTrigger>
          <TabsTrigger value="report" className="gap-1.5 text-xs">
            <BarChart3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Report</span>
          </TabsTrigger>
        </TabsList>

        <div className="flex-1 overflow-y-auto pr-1">
          <TabsContent value="updates" className="mt-0">
            <ParticipantUpdates participants={result.participants} />
          </TabsContent>
          <TabsContent value="blockers" className="mt-0">
            <BlockersPanel blockers={result.blockers} />
          </TabsContent>
          <TabsContent value="tasks" className="mt-0">
            <TasksPanel tasks={result.tasks} />
          </TabsContent>
          <TabsContent value="report" className="mt-0">
            <ManagerReport summary={result.summary} />
          </TabsContent>
        </div>
      </Tabs>

      <div className="mt-4 pt-4 border-t border-border">
        <Button
          variant="outline"
          className="w-full gap-2"
          onClick={handleSendToTrello}
          disabled={isSending}
        >
          <Send className={`w-4 h-4 ${isSending ? "animate-pulse" : ""}`} />
          {isSending ? "Sending to Trello..." : "Send Tasks to Trello"}
        </Button>
      </div>
    </div>
  );
};

export default OutputDashboard;
