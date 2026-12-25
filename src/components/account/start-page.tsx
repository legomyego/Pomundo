import type { ReactNode } from "react";
import Image from "next/image";
import { LanguageCard } from "@/components/profile/language-card";

/** Pages for people who have not signed in: no menu, the icon on top. */
export function StartPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-md space-y-5 px-4 pt-[max(2.5rem,env(safe-area-inset-top))] pb-10">
      <header className="space-y-3 text-center">
        <Image src="/icons/icon-192.png" alt="" width={72} height={72} className="mx-auto rounded-2xl" priority />
        <h1 className="text-2xl leading-tight font-bold">{title}</h1>
      </header>
      {children}
      <LanguageCard />
    </main>
  );
}
