import { useState, useRef } from "react";
import { Upload, FileText, Sparkles, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface TranscriptInputProps {
  onGenerate: (transcript: string) => void;
  isProcessing: boolean;
}

const TranscriptInput = ({ onGenerate, isProcessing }: TranscriptInputProps) => {
  const [transcript, setTranscript] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setTranscript(ev.target?.result as string);
    };
    reader.readAsText(file);
  };

  const handleGenerate = () => {
    if (transcript.trim()) {
      onGenerate(transcript);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6 h-full flex flex-col">
      <div className="flex items-center gap-2 mb-4">
        <FileText className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">
          Meeting Transcript
        </h2>
      </div>

      <textarea
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder="Paste your meeting transcript here..."
        className="flex-1 min-h-[300px] w-full bg-muted/50 border border-border rounded-lg p-4 text-sm text-foreground placeholder:text-muted-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all font-mono"
      />

      <div className="flex items-center gap-3 mt-4">
        <Button
          onClick={handleGenerate}
          disabled={!transcript.trim() || isProcessing}
          className="flex-1 h-11 font-semibold gap-2"
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Processing...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Generate Tasks
            </>
          )}
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".txt"
          className="hidden"
          onChange={handleFileUpload}
        />
        <Button
          variant="outline"
          size="icon"
          className="h-11 w-11 shrink-0"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="w-4 h-4" />
        </Button>
      </div>

      {isProcessing && (
        <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <div className="h-1 flex-1 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary rounded-full animate-pulse-glow" style={{ width: "60%" }} />
          </div>
          <span className="font-mono">Analyzing...</span>
        </div>
      )}
    </div>
  );
};

export default TranscriptInput;
