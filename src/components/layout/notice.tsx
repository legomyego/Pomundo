import { cn } from "@/lib/utils";

type Props = {
  children: React.ReactNode;
  /** A button next to the text. */
  action?: React.ReactNode;
  className?: string;
};

/** Says what has just been done, or something to know before going on. */
export function Notice({ children, action, className }: Props) {
  return (
    <div className={cn("bg-muted flex items-center gap-2 rounded-xl px-3 py-2 text-sm", className)}>
      <p className="min-w-0 flex-1 break-words" role="status">
        {children}
      </p>
      {action}
    </div>
  );
}
