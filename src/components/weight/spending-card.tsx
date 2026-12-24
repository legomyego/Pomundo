"use client";

import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useMacroLine } from "@/components/diary/macro-line";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { totalsByDay } from "@/lib/diary/days";
import { DEFAULT_TARGETS } from "@/lib/nutrition";
import { updateProfile } from "@/lib/profile/actions";
import { WEIGHT_GOALS, type WeightGoal } from "@/lib/profile/types";
import type { AppData } from "@/lib/store/data";
import { estimateSpending, isSameTarget, MIN_DAYS, MIN_WEIGHINGS, suggestTarget, type Estimate } from "@/lib/weight/estimate";

type Props = { data: AppData; today: string };

/** What the weight and the diary say about the calories. The target changes only when the user accepts it. */
export function SpendingCard({ data, today }: Props) {
  const t = useTranslations("spending");
  const { entries, weights, profile } = data;
  const target = profile.targets ?? DEFAULT_TARGETS;
  const estimate = useMemo(
    () => estimateSpending(weights, totalsByDay(entries), target.kcal, today),
    [weights, entries, target.kcal, today],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {estimate.kind === "ready" ? (
          <Result estimate={estimate} data={data} today={today} />
        ) : (
          <>
            <p>
              {estimate.kind === "weigh"
                ? t("weigh", {
                    weighings: estimate.weighings,
                    needWeighings: MIN_WEIGHINGS,
                    days: estimate.days,
                    needDays: MIN_DAYS,
                  })
                : estimate.kind === "diary"
                  ? t("diary", { logged: estimate.logged, days: estimate.days })
                  : t("noisy")}
            </p>
            <p className="text-muted-foreground text-xs">{t("how")}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

type ResultProps = Props & { estimate: Extract<Estimate, { kind: "ready" }> };

function Result({ estimate, data: { profile }, today }: ResultProps) {
  const t = useTranslations("spending");
  const tg = useTranslations("goals");
  const line = useMacroLine();
  const format = useFormatter();
  const target = profile.targets ?? DEFAULT_TARGETS;
  const suggested = suggestTarget(estimate.kcal, profile, target, today);
  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });

  return (
    <>
      <p>
        <span className="block text-2xl font-semibold">{t("spent", { kcal: n(estimate.kcal) })}</span>
        <span className="text-muted-foreground">{t("error", { error: n(estimate.error) })}</span>
      </p>
      <p>
        {t("why", {
          days: estimate.days,
          eaten: n(estimate.eaten),
          change: format.number(estimate.kgPerWeek, { maximumFractionDigits: 2, signDisplay: "exceptZero" }),
        })}
      </p>
      <div className="grid gap-2">
        <Label htmlFor="spending-goal">{tg("goal")}</Label>
        <NativeSelect
          id="spending-goal"
          value={profile.goal ?? ""}
          onChange={(e) => updateProfile({ goal: (e.target.value || null) as WeightGoal | null })}
        >
          <option value="">{tg("choose")}</option>
          {WEIGHT_GOALS.map((g) => (
            <option key={g} value={g}>
              {tg(`weightGoals.${g}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      {suggested &&
        (isSameTarget(suggested.kcal, target.kcal) ? (
          <p className="font-medium" role="status">
            {t("fits", { kcal: n(target.kcal) })}
          </p>
        ) : (
          <div className="space-y-2">
            <p className="tabular-nums">
              <span className="text-muted-foreground block">
                {t("now")}: {line(target)}
              </span>
              <span className="block font-medium">
                {t("suggested")}: {line(suggested)}
              </span>
            </p>
            <Button className="w-full" onClick={() => updateProfile({ targets: suggested })}>
              {t("accept")}
            </Button>
          </div>
        ))}
      <p className="text-muted-foreground text-xs">
        {t("counted", { logged: estimate.logged, days: estimate.days })} {t("caveat")}
      </p>
    </>
  );
}
