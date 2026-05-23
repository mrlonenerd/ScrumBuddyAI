import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Loader2, Upload, X, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { AgentBubble } from './AgentBubble';
import { getAllUsers } from '@/services/api';

interface Stage2IntakeProps {
  transcript: string;
  participants: string[];
  context: string;
  onTranscriptChange: (t: string) => void;
  onParticipantsChange: (p: string[]) => void;
  onContextChange: (c: string) => void;
  onProcess: () => void;
  isProcessing: boolean;
}

export function Stage2Intake({
  transcript,
  participants,
  context,
  onTranscriptChange,
  onParticipantsChange,
  onContextChange,
  onProcess,
  isProcessing,
}: Stage2IntakeProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customParticipant, setCustomParticipant] = useState('');
  const [validationError, setValidationError] = useState('');

  const { data: users = [] } = useQuery({
    queryKey: ['users'],
    queryFn: getAllUsers,
    staleTime: 60_000,
  });

  const toggleUser = (name: string) => {
    if (participants.includes(name)) {
      onParticipantsChange(participants.filter(p => p !== name));
    } else {
      onParticipantsChange([...participants, name]);
    }
  };

  const addCustomParticipant = () => {
    const trimmed = customParticipant.trim();
    if (trimmed && !participants.includes(trimmed)) {
      onParticipantsChange([...participants, trimmed]);
    }
    setCustomParticipant('');
  };

  const removeParticipant = (name: string) => {
    onParticipantsChange(participants.filter(p => p !== name));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      onTranscriptChange(ev.target?.result as string ?? '');
    };
    reader.readAsText(file);
    // Reset input so same file can be re-uploaded
    e.target.value = '';
  };

  const handleProcess = () => {
    setValidationError('');
    if (transcript.trim().length < 50) {
      setValidationError('Transcript must be at least 50 characters.');
      return;
    }
    if (participants.length === 0) {
      setValidationError('Please select or add at least one participant.');
      return;
    }
    onProcess();
  };

  const canProcess = transcript.trim().length >= 50 && participants.length > 0;
  const dbUserNames = new Set(users.map(u => u.name));
  const customParticipants = participants.filter(p => !dbUserNames.has(p));

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <AgentBubble message="Great! Let's process your meeting. Fill in the details below and I'll extract all the tasks, blockers, and updates automatically. 📝" />

      {/* Transcript */}
      <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <Label className="text-sm font-semibold">Meeting Transcript</Label>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{transcript.length} chars</span>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1.5"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-3 h-3" />
              Upload .txt
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md"
              className="hidden"
              onChange={handleFileUpload}
            />
          </div>
        </div>
        <Textarea
          placeholder="Paste your meeting transcript here…&#10;&#10;Example:&#10;Sarah: We completed the API refactor this week.&#10;Marcus: The legal review is blocking us on the data agreement..."
          value={transcript}
          onChange={e => onTranscriptChange(e.target.value)}
          className="min-h-[200px] font-mono text-xs resize-y bg-background/50 border-border/60 leading-relaxed"
        />
        {transcript.trim().length > 0 && transcript.trim().length < 50 && (
          <p className="text-xs text-amber-500">Transcript is too short — need at least 50 characters.</p>
        )}
      </div>

      {/* Participants */}
      <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-5 space-y-4">
        <Label className="text-sm font-semibold">Participants</Label>

        {/* DB Users as checkboxes */}
        {users.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Select from your team:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {users.map(user => (
                <label
                  key={user.id}
                  className="flex items-center gap-3 p-3 rounded-lg border border-border/40 bg-background/30 cursor-pointer hover:border-primary/40 hover:bg-primary/5 transition-all"
                >
                  <Checkbox
                    checked={participants.includes(user.name)}
                    onCheckedChange={() => toggleUser(user.name)}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{user.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{user.role}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Add custom participant */}
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Or add by name:</p>
          <div className="flex gap-2">
            <Input
              placeholder="e.g. John Smith"
              value={customParticipant}
              onChange={e => setCustomParticipant(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addCustomParticipant()}
              className="h-9 text-sm bg-background/50 border-border/60"
            />
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 shrink-0"
              onClick={addCustomParticipant}
              disabled={!customParticipant.trim()}
            >
              <Plus className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Selected participants chips */}
        {participants.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {participants.map(name => (
              <Badge
                key={name}
                variant="secondary"
                className="gap-1.5 pr-1.5 bg-primary/10 text-primary border-primary/30"
              >
                {name}
                <button
                  onClick={() => removeParticipant(name)}
                  className="ml-0.5 hover:text-destructive transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}

        {participants.length === 0 && (
          <p className="text-xs text-muted-foreground italic">No participants selected yet.</p>
        )}
      </div>

      {/* Context */}
      <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-5 space-y-3">
        <Label className="text-sm font-semibold">
          Sprint / Project Context
          <span className="text-muted-foreground font-normal ml-1 text-xs">(optional)</span>
        </Label>
        <Input
          placeholder="e.g. Q1 Backend Overhaul, Sprint 3"
          value={context}
          onChange={e => onContextChange(e.target.value)}
          className="h-9 text-sm bg-background/50 border-border/60"
        />
        <p className="text-xs text-muted-foreground">
          Helps the AI provide better context in the task summaries.
        </p>
      </div>

      {/* Validation error */}
      {validationError && (
        <p className="text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded-lg px-4 py-2">
          {validationError}
        </p>
      )}

      {/* Process button */}
      <div className="flex justify-end">
        <Button
          onClick={handleProcess}
          disabled={!canProcess || isProcessing}
          size="lg"
          className="gap-2 min-w-[200px]"
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Processing…
            </>
          ) : (
            <>
              Process Meeting
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
