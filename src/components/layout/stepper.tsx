import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

type Arrow = { label: string; onClick: () => void; disabled?: boolean };
type Props = { back: Arrow; forward: Arrow; children: React.ReactNode };

/** A day, week or month between two arrows. */
export function Stepper({ back, forward, children }: Props) {
  return (
    <div className="flex items-center justify-between">
      <Button variant="ghost" size="icon" aria-label={back.label} disabled={back.disabled} onClick={back.onClick}>
        <ChevronLeft />
      </Button>
      {children}
      <Button
        variant="ghost"
        size="icon"
        aria-label={forward.label}
        disabled={forward.disabled}
        onClick={forward.onClick}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
