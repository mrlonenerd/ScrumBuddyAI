import { useQuery } from '@tanstack/react-query';
import { Users, ArrowRight, Plus, CheckCircle2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { AgentBubble } from './AgentBubble';
import { getAllUsers } from '@/services/api';

interface Stage1TeamSetupProps {
  onContinue: () => void;
}

export function Stage1TeamSetup({ onContinue }: Stage1TeamSetupProps) {
  const navigate = useNavigate();
  const { data: users = [], isLoading, isError } = useQuery({
    queryKey: ['users'],
    queryFn: getAllUsers,
    staleTime: 30_000,
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <AgentBubble
        message={
          users.length > 0
            ? `I found ${users.length} team member${users.length !== 1 ? 's' : ''} in your system. Review them below, then continue to start processing your meeting. You can always add more members from the Team Members page. 👥`
            : "Welcome to the Guided Journey! First, let's make sure your team is set up. Add at least one team member so I can assign tasks correctly. 👥"
        }
      />

      {/* Team members display */}
      <div className="bg-card/60 backdrop-blur-md border border-border/50 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold">Team Members</h3>
            {users.length > 0 && (
              <Badge variant="secondary" className="text-xs bg-primary/10 text-primary border-primary/20">
                {users.length}
              </Badge>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={() => navigate('/users')}
          >
            <Plus className="w-3.5 h-3.5" />
            Manage Team
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : isError ? (
          <div className="text-sm text-muted-foreground text-center py-4">
            Failed to load users. Is the backend running?
          </div>
        ) : users.length === 0 ? (
          <div className="text-center py-8 space-y-3">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto">
              <Users className="w-6 h-6 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">No team members yet.</p>
            <Button
              onClick={() => navigate('/users')}
              variant="outline"
              size="sm"
              className="gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Team Members
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {users.map(user => (
              <div
                key={user.id}
                className="flex items-center gap-3 p-3 rounded-lg border border-border/40 bg-background/30"
              >
                {/* Avatar */}
                <div className="w-9 h-9 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  <span className="text-xs font-bold text-primary">
                    {user.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{user.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{user.role}</p>
                </div>
                <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Continue button */}
      <div className="flex justify-end">
        <Button
          onClick={onContinue}
          disabled={users.length === 0 || isLoading}
          size="lg"
          className="gap-2 min-w-[200px]"
        >
          Continue to Meeting Intake
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>

      {users.length === 0 && !isLoading && (
        <p className="text-xs text-muted-foreground text-center -mt-2">
          Add at least one team member to continue.
        </p>
      )}
    </div>
  );
}
