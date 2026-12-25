"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useDraft } from "@/lib/drafts";
import { parseSheet, type Sheet } from "@/lib/sheet-import/table";

/** Takes the table as a CSV file or as cells copied from a spreadsheet. */
export function SourceCard({ onRead }: { onRead: (sheet: Sheet) => void }) {
  const t = useTranslations("import");
  const fileInput = useRef<HTMLInputElement>(null);
  const { value: text, set: setText, clear } = useDraft("import/text", "");
  const [error, setError] = useState<"nothingFound" | "fileFailed" | null>(null);

  function read(source: string) {
    const sheet = parseSheet(source);
    if (sheet.meals.length === 0) setError("nothingFound");
    else {
      clear();
      onRead(sheet);
    }
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    try {
      read(await file.text());
    } catch {
      setError("fileFailed");
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4 text-sm">
        <p>{t("intro")}</p>
        <p className="text-muted-foreground">{t("columns")}</p>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          className="hidden"
          onChange={(e) => {
            void readFile(e.target.files?.[0]);
            e.target.value = ""; // the same file can be chosen again
          }}
        />
        <Button type="button" className="w-full" onClick={() => fileInput.current?.click()}>
          <FileUp />
          {t("file")}
        </Button>
        <div className="grid gap-2">
          <Label htmlFor="import-text" className="leading-snug">
            {t("paste")}
          </Label>
          <textarea
            id="import-text"
            rows={5}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            className="border-input focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-base outline-none focus-visible:ring-[3px] md:text-sm"
          />
        </div>
        {error && (
          <p className="text-destructive" role="alert">
            {t(error)}
          </p>
        )}
        <Button type="button" variant="outline" disabled={!text.trim()} onClick={() => read(text)}>
          {t("read")}
        </Button>
      </CardContent>
    </Card>
  );
}
