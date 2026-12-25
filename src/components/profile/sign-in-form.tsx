"use client";

import { useActionState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { signIn, type SignInState } from "@/app/(app)/profile/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestSync } from "@/lib/store/sync";

const initialState: SignInState = { error: null, email: "" };

/** With an address and a password: accounts made in the Supabase dashboard. */
export function SignInForm() {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState(signIn, initialState);
  const signedIn = state.error === null && state.email !== "";
  useEffect(() => {
    if (signedIn) void requestSync(); // The browser has to notice the new session.
  }, [signedIn]);

  return (
        <form action={action} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">{t("email")}</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              defaultValue={state.email}
              aria-invalid={state.error === "invalid"}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">{t("password")}</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              aria-invalid={state.error === "invalid"}
            />
          </div>
          {state.error && (
            <p role="alert" className="text-destructive text-sm">
              {t(state.error === "invalid" ? "invalid" : "failed")}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? t("signingIn") : t("signIn")}
          </Button>
        </form>
  );
}
