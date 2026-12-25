"use client";

import { useState, type ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** A whole row of a list that opens the actions with it. */
export function RowMenu({ items, children }: { items: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        className="hover:bg-accent data-[state=open]:bg-accent focus-visible:ring-ring/50 -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left text-sm outline-none focus-visible:ring-[3px]"
        // Radix opens the menu as soon as a finger touches it, so scrolling from a row would open it too.
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => setOpen(true)}
      >
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{items}</DropdownMenuContent>
    </DropdownMenu>
  );
}
