"use client";

import { SendHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  label: string;
  placeholder: string;
  sendLabel: string;
  maxLength: number;
  value: string;
  disabled?: boolean;
  /** The last message is still on its way. */
  busy: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
  /** A button before the field. */
  start?: React.ReactNode;
};

/** The field of a talk, which grows with the text, and the button that sends it. It stands inside a form. */
export function MessageField({ label, sendLabel, value, busy, onChange, onSend, start, ...field }: Props) {
  return (
    <div className="flex items-end gap-2">
      {start}
      <textarea
        rows={1}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Enter sends on a computer; on a phone it makes a new line and the button sends.
          const isPhone = window.matchMedia("(pointer: coarse)").matches;
          if (e.key === "Enter" && !e.shiftKey && !isPhone && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSend();
          }
        }}
        className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 field-sizing-content max-h-40 min-h-9 w-full min-w-0 resize-none rounded-md border px-3 py-1.5 text-base shadow-xs outline-none focus-visible:ring-[3px] disabled:opacity-50 md:text-sm"
        {...field}
      />
      <Button
        type="submit"
        size="icon"
        className="shrink-0"
        aria-label={sendLabel}
        disabled={field.disabled || busy || !value.trim()}
      >
        <SendHorizontal />
      </Button>
    </div>
  );
}
