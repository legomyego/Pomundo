"use client";

import { useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, MoreVertical, Pencil, Plus, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { waterActions } from "@/lib/body/actions";
import { MAX_GOAL_ML, MIN_GOAL_ML, waterGoal } from "@/lib/body/water";
import { parseNumber } from "@/lib/numbers";
import { canTrack, type AppData } from "@/lib/store/data";

const PORTIONS = [200, 300];
/** A bottle: in the menu, there is no room for it in the row. */
const BIG_PORTION = 500;

/** Water of the day. Hidden while the database has no place for it. */
export function WaterCard({ data, date }: { data: AppData; date: string }) {
  const t = useTranslations("water");
  const format = useFormatter();
  const [editing, setEditing] = useState(false);
  // The menu keeps the focus while it is open, so the field for the goal appears after it has closed.
  const editAfterMenu = useRef(false);
  if (!canTrack(data)) return null;

  const drunk = data.water.reduce((sum, w) => (w.date === date ? sum + w.ml : sum), 0);
  const goal = waterGoal(data.profile);
  const liters = (ml: number) => format.number(ml / 1000, { maximumFractionDigits: 2 });
  return (
    <Card className="py-2.5">
      <CardContent className="space-y-2 pr-2">
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1 space-y-1.5 pr-1.5">
            <h2 className="flex justify-between gap-2 text-sm">
              <span className="font-semibold">{t("title")}</span>
              <span className="text-muted-foreground whitespace-nowrap tabular-nums">
                {t("amount", { drunk: liters(drunk), goal: liters(goal) })}
              </span>
            </h2>
            <Progress value={(drunk / goal) * 100} aria-label={t("title")} />
          </div>
          {PORTIONS.map((ml) => (
            <Button
              key={ml}
              variant="outline"
              size="sm"
              aria-label={t("add", { ml })}
              onClick={() => waterActions.drink(date, ml)}
            >
              +{ml}
            </Button>
          ))}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="w-8" aria-label={t("actions")}>
                <MoreVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(e) => {
                if (!editAfterMenu.current) return;
                editAfterMenu.current = false;
                e.preventDefault();
                setEditing(true);
              }}
            >
              <DropdownMenuItem onSelect={() => waterActions.drink(date, BIG_PORTION)}>
                <Plus />
                {t("addMore", { ml: BIG_PORTION })}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={drunk === 0} onSelect={() => waterActions.undo(date)}>
                <Undo2 />
                {t("undo")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  editAfterMenu.current = true;
                }}
              >
                <Pencil />
                {t("editGoal")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {editing && <GoalForm goal={goal} onDone={() => setEditing(false)} />}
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
