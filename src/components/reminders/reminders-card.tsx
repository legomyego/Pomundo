"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { NeedsAccount } from "@/components/layout/needs-account";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { useAccountStatus } from "@/lib/account/status";
import {
  loadReminders,
  RemindersError,
  saveSettings,
  sendTest,
  subscribe,
  unsubscribe,
  type ReminderSettings,
  type ReminderState,
} from "@/lib/reminders/push";
import { useAppData } from "@/lib/store/store";

type Notice = "saved" | "test_sent" | "test_nobody" | RemindersError["reason"];

const DIARY_HOURS = [17, 18, 19, 20, 21, 22, 23];

/** Push reminders about what to buy and about messages. */
export function RemindersCard() {
  const t = useTranslations("reminders");
  const [state, setState] = useState<ReminderState | null>(null);

  useEffect(() => {
    let active = true;
    loadReminders()
      .catch((): ReminderState => ({ kind: "failed" }))
      .then((next) => active && setState(next));
    return () => {
      active = false;
    };
  }, []);

  if (!state) return null;
  if (state.kind === "signed_out") return <NeedsAccount />;
  return (
    <Card>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">{t("hint")}</p>
        {state.kind === "ready" ? <Controls initial={state} /> : <p>{t(state.kind)}</p>}
      </CardContent>
    </Card>
  );
}

function Controls({ initial }: { initial: Extract<ReminderState, { kind: "ready" }> }) {
  const t = useTranslations("reminders");
  const format = useFormatter();
  const [settings, setSettings] = useState(initial.settings);
  const [subscribed, setSubscribed] = useState(initial.subscribed);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const on = subscribed && settings.enabled;
  // Only for checking that the sender works.
  const admin = useAccountStatus(useAppData()?.ownerId ?? null)?.admin === true;

  async function run(action: () => Promise<Notice | null>) {
    setBusy(true);
    setNotice(null);
    try {
      setNotice(await action());
    } catch (e) {
      setNotice(e instanceof RemindersError ? e.reason : "failed");
    } finally {
      setBusy(false);
    }
  }

  const turnOn = () =>
    run(async () => {
      await subscribe();
      const next = { ...settings, enabled: true };
      await saveSettings(next);
      setSettings(next);
      setSubscribed(true);
      return "saved";
    });

  const turnOff = () =>
    run(async () => {
      await unsubscribe();
      setSubscribed(false);
      return null;
    });

  const update = (patch: Partial<ReminderSettings>) =>
    run(async () => {
      const next = { ...settings, ...patch };
      await saveSettings(next);
      setSettings(next);
      return "saved";
    });

  // 2024-01-01 was a Monday.
  const weekdayName = (day: number) => format.dateTime(new Date(2024, 0, day), { weekday: "long" });

  return (
    <>
      {on ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="reminder-day">{t("day")}</Label>
              <NativeSelect
                id="reminder-day"
                disabled={busy}
                value={settings.weekday ?? ""}
                onChange={(e) => update({ weekday: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{t("everyDay")}</option>
                {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                  <option key={day} value={day}>
                    {weekdayName(day)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="reminder-hour">{t("hour")}</Label>
              <NativeSelect
                id="reminder-hour"
                disabled={busy}
                value={settings.hour}
                onChange={(e) => update({ hour: Number(e.target.value) })}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {`${String(hour).padStart(2, "0")}:00`}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          {settings.diaryHour !== undefined ? (
            <div className="grid gap-2">
              <Label htmlFor="reminder-diary">{t("diary")}</Label>
              <NativeSelect
                id="reminder-diary"
                disabled={busy}
                value={settings.diaryHour ?? ""}
                onChange={(e) => update({ diaryHour: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{t("diaryNever")}</option>
                {DIARY_HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {t("diaryAt", { hour: `${hour}:00` })}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : (
            <p className="text-muted-foreground text-xs break-words">{t("diaryNotReady")}</p>
          )}
          {settings.messages !== undefined ? (
            <label className="flex items-start gap-2">
              <Checkbox
                checked={settings.messages}
                disabled={busy}
                onCheckedChange={(messages) => update({ messages })}
              />
              <span className="min-w-0">
                {t("messages")}
                <span className="text-muted-foreground block text-xs">{t("messagesHint")}</span>
              </span>
            </label>
          ) : (
            <p className="text-muted-foreground text-xs break-words">{t("messagesNotReady")}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {admin && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => run(async () => ((await sendTest()) > 0 ? "test_sent" : "test_nobody"))}
              >
                {t("test")}
              </Button>
            )}
            <Button variant="ghost" size="sm" disabled={busy} onClick={turnOff}>
              {t("turnOff")}
            </Button>
          </div>
        </>
      ) : (
        <Button className="w-full" disabled={busy} onClick={turnOn}>
          {t("turnOn")}
        </Button>
      )}
      {notice && (
        <p role="status" className={["saved", "test_sent"].includes(notice) ? undefined : "text-destructive"}>
          {t(`notice.${notice}`)}
        </p>
      )}
    </>
  );
}
