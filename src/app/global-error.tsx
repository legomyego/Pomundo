"use client";

import { useEffect, useSyncExternalStore } from "react";
import { reportError } from "@/lib/problems/report";

// Replaces the whole page when the layout itself broke, so there are no styles and no next-intl here.
// Only these few words are kept outside messages/*.json: importing the files would add all of them to every page.
const TEXTS = {
  ru: { title: "Приложение не открылось", text: "Ошибка записана. Данные в этом браузере не пропали.", retry: "Попробовать ещё раз" },
  lv: { title: "Lietotne neatvērās", text: "Kļūda ir pierakstīta. Dati šajā pārlūkā nav pazuduši.", retry: "Mēģināt vēlreiz" },
  en: { title: "The app did not open", text: "The error has been logged. The data in this browser is not lost.", retry: "Try again" },
};
type Lang = keyof typeof TEXTS;

/** The language is in a cookie, see src/i18n. */
function readLang(): Lang {
  const lang = /(?:^|; )NEXT_LOCALE=(\w+)/.exec(document.cookie)?.[1] ?? "";
  return lang in TEXTS ? (lang as Lang) : "ru";
}

export default function GlobalError({ error }: { error: unknown; retry: () => void }) {
  const lang = useSyncExternalStore(() => () => {}, readLang, () => "ru" as const);
  const t = TEXTS[lang];
  useEffect(() => reportError("screen", error, "layout"), [error]);

  return (
    <html lang={lang}>
      <body style={{ fontFamily: "system-ui, sans-serif", maxWidth: "24rem", margin: "20vh auto", padding: "0 1rem" }}>
        <title>Pomundo</title>
        <h1 style={{ fontSize: "1.5rem" }}>{t.title}</h1>
        <p>{t.text}</p>
        <button type="button" onClick={() => window.location.reload()} style={{ font: "inherit", padding: "0.5rem 1rem", border: "1px solid", borderRadius: 8 }}>
          {t.retry}
        </button>
      </body>
    </html>
  );
}
