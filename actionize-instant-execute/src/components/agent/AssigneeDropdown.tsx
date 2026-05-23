import { useQuery } from '@tanstack/react-query';
import { getAllUsers } from '@/services/api';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

interface AssigneeDropdownProps {
  value: string; // userId
  onValueChange: (userId: string, name: string, role: string) => void;
  placeholder?: string;
}

export function AssigneeDropdown({ value, onValueChange, placeholder = 'Select assignee…' }: AssigneeDropdownProps) {
  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: getAllUsers,
    staleTime: 60_000,
  });

  if (isLoading) {
    return <Skeleton className="h-9 w-full rounded-md" />;
  }

  return (
    <Select
      value={value}
      onValueChange={(userId) => {
        const user = users.find(u => u.id === userId);
        if (user) {
          onValueChange(user.id, user.name, user.role);
        }
      }}
    >
      <SelectTrigger className="h-9 text-sm bg-background/50 border-border/60">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {users.map(user => (
          <SelectItem key={user.id} value={user.id}>
            <div className="flex flex-col">
              <span className="font-medium">{user.name}</span>
              <span className="text-xs text-muted-foreground">{user.role}</span>
            </div>
          </SelectItem>
        ))}
        {users.length === 0 && (
          <div className="px-3 py-2 text-xs text-muted-foreground">No users found</div>
        )}
      </SelectContent>
    </Select>
  );
}
