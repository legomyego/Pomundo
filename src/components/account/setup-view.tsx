"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog";
import { SignOutButton } from "@/components/account/sign-out-button";
import { useMealName } from "@/components/diary/meal-name";
import { GoalsCard } from "@/components/profile/goals-card";
import { LanguageCard } from "@/components/profile/language-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/locales";
import { isIosApp } from "@/lib/account/google";
import { PRIVACY_VERSION } from "@/lib/account/privacy";
import { acceptPrivacy, finishSetup, type AccountStatus } from "@/lib/account/status";
import { diaryActions } from "@/lib/diary/local-store";
import { updateProfile } from "@/lib/profile/actions";
import { useAppData } from "@/lib/store/store";

const STEPS = ["privacy", "goals", "meals"] as const;

/** The first opening: consent, daily targets, meals. A new version of the policy asks for the consent alone. */
export function SetupView({ userId, status }: { userId: string; status: AccountStatus }) {
  const t = useTranslations("setup");
  const locale = useLocale() as Locale;
  const [afterConsent, setAfterConsent] = useState<"goals" | "meals">("goals");
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const step = status.privacyVersion !== PRIVACY_VERSION ? "privacy" : afterConsent;

  async function run(action: () => Promise<void>) {
    setState("busy");
    try {
      await action();
      setState("idle");
    } catch (e) {
      console.error("Setup failed:", e);
      setState("failed");
    }
  }

  function done() {
    updateProfile({ locale }); // It may have been chosen before the registration. The reminders need it.
    void run(() => finishSetup(userId));
  }

  return (
    <main className="mx-auto w-full max-w-md space-y-4 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-10">
      <header className="space-y-1">
        {!status.setupDone && (
          <p className="text-muted-foreground text-sm">
            {t("step", { step: STEPS.indexOf(step) + 1, count: STEPS.length })}
          </p>
        )}
        <h1 className="text-2xl leading-tight font-bold">{t(`${step}.title`)}</h1>
        <p className="text-muted-foreground text-sm">{t(`${step}.hint`)}</p>
      </header>

      {step === "privacy" && (
        <Consent userId={userId} admin={status.admin} busy={state === "busy"} onAgree={() => run(() => acceptPrivacy(userId))} />
      )}
      {step === "goals" && <Goals onNext={() => setAfterConsent("meals")} />}
      {step === "meals" && (
        <Meals busy={state === "busy"} onBack={() => setAfterConsent("goals")} onDone={done} />
      )}
      {state === "failed" && (
        <p role="alert" className="text-destructive text-sm">
          {t("failed")}
        </p>
      )}
    </main>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input
        type="checkbox"
        className="accent-primary mt-0.5 size-5 shrink-0"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

type ConsentProps = { userId: string; admin: boolean; busy: boolean; onAgree: () => void };

function Consent({ userId, admin, busy, onAgree }: ConsentProps) {
  const t = useTranslations("setup.privacy");
  const ta = useTranslations("account");
  const [adult, setAdult] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <LanguageCard />
      <Card>
        <CardContent className="space-y-4">
          <Check checked={adult} onChange={setAdult}>
            {t("adult")}
          </Check>
          <Check checked={agreed} onChange={setAgreed}>
            {t.rich("agree", {
              link: (chunks) => (
                <Link href="/privacy" target="_blank" className="text-primary underline underline-offset-4">
                  {chunks}
                </Link>
              ),
            })}
          </Check>
          <p className="text-muted-foreground text-xs">{t("withdraw")}</p>
        </CardContent>
      </Card>
      <Button className="w-full" size="lg" disabled={!adult || !agreed || busy} onClick={onAgree}>
        {t("next")}
      </Button>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <SignOutButton />
        {!admin && (
          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(true)}>
            {ta("delete")}
          </Button>
        )}
      </div>
      <DeleteAccountDialog userId={userId} open={deleting} onOpenChange={setDeleting} />
    </>
  );
}

function Goals({ onNext }: { onNext: () => void }) {
  const t = useTranslations("setup.goals");
  const saved = useAppData()?.profile.targets != null;
  return (
    <>
      <GoalsCard />
      <Button className="w-full" size="lg" variant={saved ? "default" : "outline"} onClick={onNext}>
        {saved ? t("next") : t("skip")}
      </Button>
    </>
  );
}

function Meals({ busy, onBack, onDone }: { busy: boolean; onBack: () => void; onDone: () => void }) {
  const t = useTranslations("setup.meals");
  const mealName = useMealName();
  const meals = useAppData()?.meals ?? [];
  const [added, setAdded] = useState("");
  // This screen is drawn in the browser only, after the data has loaded.
  const [onIphone] = useState(() => /iPhone|iPad/.test(navigator.userAgent) && !isIosApp());

  return (
    <>
      <Card>
        <CardContent className="space-y-2">
          <ul className="space-y-2">
            {meals.map((meal) => (
              <li key={meal.id} className="flex gap-2">
                <Input
                  key={mealName(meal)}
                  defaultValue={mealName(meal)}
                  aria-label={t("name")}
                  maxLength={60}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (!name) e.target.value = mealName(meal);
                    else if (name !== mealName(meal)) diaryActions.renameMeal(meal.id, name);
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={meals.length === 1}
                  aria-label={t("remove", { name: mealName(meal) })}
                  onClick={() => diaryActions.deleteMeal(meal.id)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!added.trim()) return;
              diaryActions.addMeal(added.trim());
              setAdded("");
            }}
          >
            <Input
              value={added}
              placeholder={t("placeholder")}
              aria-label={t("add")}
              maxLength={60}
              onChange={(e) => setAdded(e.target.value)}
            />
            <Button type="submit" variant="outline" size="icon" aria-label={t("add")} disabled={!added.trim()}>
              <Plus />
            </Button>
          </form>
        </CardContent>
      </Card>
      {onIphone && <p className="bg-muted rounded-xl px-3 py-2 text-sm">{t("install")}</p>}
      <div className="flex gap-2">
        <Button variant="outline" size="lg" onClick={onBack}>
          {t("back")}
        </Button>
        <Button className="flex-1" size="lg" disabled={busy} onClick={onDone}>
          {t("done")}
        </Button>
      </div>
    </>
  );
}
