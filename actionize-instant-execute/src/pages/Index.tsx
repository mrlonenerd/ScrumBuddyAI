import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Zap, Sparkles, ArrowRight, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import Header from "@/components/Header";
import TranscriptInput from "@/components/TranscriptInput";
import OutputDashboard from "@/components/OutputDashboard";
import { AgentJourney } from "@/components/agent/AgentJourney";
import { type MeetingResult } from "@/data/mockData";
import { processTranscript } from "@/services/api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type HomeMode = "landing" | "quick" | "journey";

const Index = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<HomeMode>("landing");

  // Quick mode state
  const [result, setResult] = useState<MeetingResult | null>(null);
  const [meetingId, setMeetingId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Handle ?journey=true or ?mode=journey URL params
  useEffect(() => {
    const journeyParam = searchParams.get("journey");
    const modeParam = searchParams.get("mode");
    if (journeyParam === "true" || modeParam === "journey") {
      setMode("journey");
    }
  }, [searchParams]);

  const enterMode = (m: HomeMode) => {
    setMode(m);
    if (m === "journey") {
      setSearchParams({ journey: "true" });
    } else {
      setSearchParams({});
    }
  };

  const exitMode = () => {
    setMode("landing");
    setSearchParams({});
    setResult(null);
    setMeetingId(null);
  };

  const handleGenerate = async (transcript: string) => {
    setIsProcessing(true);
    setResult(null);
    setMeetingId(null);
    try {
      const { meetingId: mid, result: data } = await processTranscript(transcript);
      setMeetingId(mid);
      setResult(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong";
      toast.error("Processing failed", { description: message });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />

      <main className="flex-1 container max-w-7xl mx-auto px-6 py-8">
        {/* ── Landing mode ─────────────────────────────────────────────────── */}
        {mode === "landing" && (
          <div className="flex flex-col items-center justify-center min-h-[60vh] gap-10">
            {/* Hero */}
            <div className="text-center space-y-4 max-w-2xl">
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
                Turn meetings into{" "}
                <span className="bg-gradient-to-r from-primary to-cyan-400 bg-clip-text text-transparent">
                  action
                </span>
              </h1>
              <p className="text-muted-foreground text-lg">
                AI-powered meeting processing — extract tasks, assign owners, sync to Trello.
              </p>
            </div>

            {/* Mode cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-2xl">
              {/* Quick Mode */}
              <button
                onClick={() => enterMode("quick")}
                className={cn(
                  "group text-left p-6 rounded-2xl border bg-card/60 backdrop-blur-md",
                  "border-border/50 hover:border-primary/40 hover:bg-card/80",
                  "transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5",
                  "space-y-4"
                )}
              >
                <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center group-hover:shadow-[0_0_16px_hsl(190_90%_50%/0.3)] transition-all">
                  <Zap className="w-6 h-6 text-primary" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-foreground text-lg">Quick Mode</h3>
                  <p className="text-sm text-muted-foreground">
                    Instant execution — paste your transcript and get results immediately.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-sm font-medium text-primary">
                  Start Quick Mode
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>

              {/* Guided Journey */}
              <button
                onClick={() => enterMode("journey")}
                className={cn(
                  "group text-left p-6 rounded-2xl border bg-card/60 backdrop-blur-md",
                  "border-border/50 hover:border-primary/40 hover:bg-card/80",
                  "transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5",
                  "space-y-4 relative overflow-hidden"
                )}
              >
                {/* Glow effect */}
                <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-cyan-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                <div className="relative w-12 h-12 rounded-xl bg-gradient-to-br from-primary/20 to-cyan-500/10 border border-primary/30 flex items-center justify-center group-hover:shadow-[0_0_20px_hsl(190_90%_50%/0.4)] transition-all">
                  <Sparkles className="w-6 h-6 text-primary" />
                </div>
                <div className="relative space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-foreground text-lg">Guided Journey</h3>
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                      New
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Step-by-step AI agent workflow with task review and approval.
                  </p>
                </div>
                <div className="relative flex items-center gap-1.5 text-sm font-medium text-primary">
                  Start Guided Journey
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            </div>
          </div>
        )}

        {/* ── Quick Mode ───────────────────────────────────────────────────── */}
        {mode === "quick" && (
          <div className="space-y-6">
            {/* Back button */}
            <button
              onClick={exitMode}
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              Back to Home
            </button>

            <div className={`grid gap-6 ${result ? "lg:grid-cols-2" : "max-w-2xl mx-auto w-full"}`}>
              <TranscriptInput onGenerate={handleGenerate} isProcessing={isProcessing} />
              {result && meetingId && (
                <OutputDashboard result={result} meetingId={meetingId} />
              )}
            </div>
          </div>
        )}

        {/* ── Guided Journey ───────────────────────────────────────────────── */}
        {mode === "journey" && (
          <div className="max-w-3xl mx-auto">
            <AgentJourney onExit={exitMode} />
          </div>
        )}
      </main>
    </div>
  );
};

export default Index;
