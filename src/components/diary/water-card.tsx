"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, GlassWater, Pencil, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { waterActions } from "@/lib/body/actions";
import { MAX_GOAL_ML, MIN_GOAL_ML, waterGoal } from "@/lib/body/water";
import { parseNumber } from "@/lib/numbers";
import { canTrack, type AppData } from "@/lib/store/data";

const PORTIONS = [200, 300, 500];

/** Water of the day. Hidden while the database has no place for it. */
export function WaterCard({ data, date }: { data: AppData; date: string }) {
  const t = useTranslations("water");
  const format = useFormatter();
  const [editing, setEditing] = useState(false);
  if (!canTrack(data)) return null;

  const drunk = data.water.reduce((sum, w) => (w.date === date ? sum + w.ml : sum), 0);
  const goal = waterGoal(data.profile);
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-sm">
            <h2 className="flex items-center gap-2 font-semibold">
              <GlassWater className="size-4" aria-hidden />
              {t("title")}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-1 font-normal tabular-nums"
              aria-label={t("editGoal")}
              onClick={() => setEditing(!editing)}
            >
              {t("amount", { drunk: format.number(drunk), goal: format.number(goal) })}
              <Pencil className="size-3" />
            </Button>
          </div>
          <Progress value={(drunk / goal) * 100} aria-label={t("title")} />
        </div>
        {editing && <GoalForm goal={goal} onDone={() => setEditing(false)} />}
        <div className="flex gap-2">
          {PORTIONS.map((ml) => (
            <Button
              key={ml}
              variant="outline"
              size="sm"
              className="flex-1 px-1"
              onClick={() => waterActions.drink(date, ml)}
            >
              {t("add", { ml })}
            </Button>
          ))}
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t("undo")}
            title={t("undo")}
            disabled={drunk === 0}
            onClick={() => waterActions.undo(date)}
          >
            <Undo2 />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function GoalForm({ goal, onDone }: { goal: number; onDone: () => void }) {
  const t = useTranslations("water");
  const [value, setValue] = useState(String(goal));
  const ml = parseNumber(value);
  const valid = ml === null || (ml >= MIN_GOAL_ML && ml <= MAX_GOAL_ML);
  return (
    <form
      className="grid gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        waterActions.setGoal(ml === null ? null : Math.round(ml));
        onDone();
      }}
    >
      <div className="flex gap-1">
        <Input
          autoFocus
          inputMode="numeric"
          autoComplete="off"
          aria-label={t("goal")}
          value={value}
          aria-invalid={!valid || undefined}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button type="submit" variant="outline" size="icon" aria-label={t("save")}>
          <Check />
        </Button>
      </div>
      <p className={valid ? "text-muted-foreground text-xs" : "text-destructive text-xs"}>
        {t(valid ? "goalHint" : "goalInvalid", { min: MIN_GOAL_ML, max: MAX_GOAL_ML })}
      </p>
    </form>
  );
}
