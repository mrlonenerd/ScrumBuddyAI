import { useState } from "react";
import Header from "@/components/Header";
import TranscriptInput from "@/components/TranscriptInput";
import OutputDashboard from "@/components/OutputDashboard";
import { type MeetingResult } from "@/data/mockData";
import { processTranscript } from "@/services/api";
import { toast } from "sonner";

const Index = () => {
  const [result, setResult] = useState<MeetingResult | null>(null);
  const [meetingId, setMeetingId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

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
        <div className={`grid gap-6 ${result ? "lg:grid-cols-2" : "max-w-2xl mx-auto"}`}>
          <TranscriptInput onGenerate={handleGenerate} isProcessing={isProcessing} />
          {result && meetingId && (
            <OutputDashboard result={result} meetingId={meetingId} />
          )}
        </div>
      </main>
    </div>
  );
};

export default Index;
