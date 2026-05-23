import { Button } from "@/components/ui/button";

interface SkipButtonProps {
  onSkip: () => void;
  disabled?: boolean;
  label?: string;
}

export function SkipButton({ onSkip, disabled, label = "Skip for now" }: SkipButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onSkip}
      disabled={disabled}
      className="text-muted-foreground"
    >
      {label}
    </Button>
  );
}
