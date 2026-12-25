"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { MACRO_FIELDS, MacroInputs, toMacroFields, type MacroFields } from "@/components/diary/macro-inputs";
import { DraftNote } from "@/components/layout/draft-note";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { useDraft } from "@/lib/drafts";
import { formatInput, parseNumber } from "@/lib/numbers";
import { DEFAULT_TARGETS, type Macros } from "@/lib/nutrition";
import { updateProfile } from "@/lib/profile/actions";
import { calculateNorm, type Body } from "@/lib/profile/norm";
import { ACTIVITIES, SEXES, WEIGHT_GOALS, type Profile } from "@/lib/profile/types";
import { useAppData } from "@/lib/store/store";
import { useToday } from "@/lib/use-today";

/** Daily targets: typed by hand or worked out from the body data. */
export function GoalsCard() {
  const data = useAppData();
  if (!data) return null;
  const { profile } = data;
  // New numbers from another device start the form again.
  return <GoalsForm key={JSON.stringify(profile)} profile={profile} />;
}

function GoalsForm({ profile }: { profile: Profile }) {
  const t = useTranslations("goals");
  const saved = toMacroFields(profile.targets ?? DEFAULT_TARGETS);
  /** applied = the body data the numbers were worked out from, saved together with them. */
  const draft = useDraft<{ fields: MacroFields; applied: Body | null }>("goals", { fields: saved, applied: null });
  const { fields, applied } = draft.value;
  const [invalid, setInvalid] = useState(false);

  const [kcal, protein, fat, carbs] = MACRO_FIELDS.map(({ key }) => parseNumber(fields[key]) ?? NaN);
  const byMacros = Math.round(protein * 4 + fat * 9 + carbs * 4);
  const changed =
    profile.targets === null || applied !== null || MACRO_FIELDS.some(({ key }) => fields[key] !== saved[key]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const valid = kcal >= 1 && kcal <= 20_000 && [protein, fat, carbs].every((v) => v >= 0 && v <= 5_000);
    setInvalid(!valid);
    if (!valid) return;
    draft.clear();
    updateProfile({ ...applied, targets: { kcal: Math.round(kcal), protein, fat, carbs } });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleSubmit} className="space-y-3">
          <p className="text-muted-foreground text-sm">{profile.targets ? t("hint") : t("default")}</p>
          {draft.restored && <DraftNote onReset={draft.reset} />}
          <div className="grid grid-cols-2 gap-3">
            <MacroInputs
              idPrefix="goal"
              values={fields}
              onChange={(key, value) => {
                draft.set((d) => ({ ...d, fields: { ...d.fields, [key]: value } }));
                setInvalid(false);
              }}
            />
          </div>
          {Math.abs(byMacros - kcal) > kcal * 0.05 && (
            <p className="text-muted-foreground text-xs">{t("mismatch", { kcal: byMacros })}</p>
          )}
          {applied && (
            <p className="text-sm" role="status">
              {t("applied")}
            </p>
          )}
          {invalid && <FormError>{t("invalid")}</FormError>}
          <Button type="submit" className="w-full" disabled={!changed}>
            {changed ? t("save") : t("saved")}
          </Button>
        </form>

        <details>
          <summary className="text-primary cursor-pointer text-sm">{t("calculate")}</summary>
          <BodyForm
            profile={profile}
            onApply={(norm, body) => draft.set({ fields: toMacroFields(norm), applied: body })}
          />
        </details>
      </CardContent>
    </Card>
  );
}

const inRange = (value: number | null, min: number, max: number) =>
  value !== null && value >= min && value <= max ? value : null;

function BodyForm({ profile, onApply }: { profile: Profile; onApply: (norm: Macros, body: Body) => void }) {
  const today = useToday();
  const t = useTranslations("goals");
  const { sex, birthDate, activity, goal } = profile;
  const { value: body, set: setBody } = useDraft<
    Pick<Body, "sex" | "birthDate" | "activity" | "goal"> & { height: string; weight: string }
  >("goals/body", {
    sex,
    birthDate,
    activity,
    goal,
    height: formatInput(profile.heightCm),
    weight: formatInput(profile.weightKg),
  });

  const complete: Body = {
    sex: body.sex,
    birthDate: body.birthDate,
    activity: body.activity,
    goal: body.goal,
    heightCm: inRange(parseNumber(body.height), 100, 250),
    weightKg: inRange(parseNumber(body.weight), 30, 400),
  };
  const norm = calculateNorm(complete, today);

  /** `items` are the choices, null is shown as "choose". */
  const select = <K extends "sex" | "activity" | "goal">(
    key: K,
    items: readonly NonNullable<Body[K]>[],
    label: (item: NonNullable<Body[K]>) => string,
  ) => (
    <NativeSelect
      id={`body-${key}`}
      value={body[key] ?? ""}
      onChange={(e) => setBody((b) => ({ ...b, [key]: e.target.value || null }))}
    >
      <option value="">{t("choose")}</option>
      {items.map((item) => (
        <option key={item} value={item}>
          {label(item)}
        </option>
      ))}
    </NativeSelect>
  );

  return (
    <div className="mt-3 grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="body-sex">{t("sex")}</Label>
          {select("sex", SEXES, (s) => t(`sexes.${s}`))}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="body-birth">{t("birthDate")}</Label>
          <Input
            id="body-birth"
            type="date"
            max={today}
            value={body.birthDate ?? ""}
            onChange={(e) => setBody((b) => ({ ...b, birthDate: e.target.value || null }))}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="body-height">{t("height")}</Label>
          <Input
            id="body-height"
            inputMode="decimal"
            autoComplete="off"
            value={body.height}
            onChange={(e) => setBody((b) => ({ ...b, height: e.target.value }))}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="body-weight">{t("weight")}</Label>
          <Input
            id="body-weight"
            inputMode="decimal"
            autoComplete="off"
            value={body.weight}
            onChange={(e) => setBody((b) => ({ ...b, weight: e.target.value }))}
          />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="body-activity">{t("activity")}</Label>
        {select("activity", ACTIVITIES, (a) => t(`activities.${a}`))}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="body-goal">{t("goal")}</Label>
        {select("goal", WEIGHT_GOALS, (g) => t(`weightGoals.${g}`))}
      </div>

      {norm ? (
        <div className="space-y-2">
          <p className="text-sm font-medium tabular-nums">{t("result", norm)}</p>
          <Button type="button" variant="outline" className="w-full" onClick={() => onApply(norm, complete)}>
            {t("apply")}
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{t("incomplete")}</p>
      )}
      <p className="text-muted-foreground text-xs">{t("about")}</p>
    </div>
  );
}
