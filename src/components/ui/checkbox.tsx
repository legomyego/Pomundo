import * as React from "react";

import { cn } from "@/lib/utils";

type Props = Omit<React.ComponentProps<"input">, "type" | "onChange"> & { onCheckedChange: (checked: boolean) => void };

/** The browser's own one. It stands at the first line of a longer text beside it. */
function Checkbox({ className, onCheckedChange, ...props }: Props) {
  return (
    <input
      type="checkbox"
      className={cn("accent-primary mt-0.5 size-4 shrink-0", className)}
      onChange={(e) => onCheckedChange(e.target.checked)}
      {...props}
    />
  );
}

export { Checkbox };
