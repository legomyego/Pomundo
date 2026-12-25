/** "auto" = as on the phone. */
export const THEMES = ["auto", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_KEY = "pomona:theme";
export const THEME_EVENT = "pomona:theme";

/** --background of globals.css: the browser paints its own bars with it. */
export const PAGE_COLORS = { light: "#f0f6e9", dark: "#0f1710" } as const;

/**
 * Sets data-theme before the first paint, so that a dark screen does not flash white, and keeps it right when the
 * phone switches or the choice changes. The meta tag is its own, not from "viewport" in the layout: React would put
 * the original colour back. The choice is not in a cookie: it has to work offline too.
 */
export const THEME_SCRIPT = `(() => {
  const system = matchMedia("(prefers-color-scheme: dark)");
  const colors = ${JSON.stringify(PAGE_COLORS)};
  const bar = document.head.appendChild(document.createElement("meta"));
  bar.name = "theme-color";
  const apply = () => {
    let theme = null;
    try { theme = localStorage.getItem("${THEME_KEY}"); } catch {}
    if (theme !== "light" && theme !== "dark") theme = system.matches ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    bar.content = colors[theme];
  };
  apply();
  system.addEventListener("change", apply);
  addEventListener("${THEME_EVENT}", apply);
  addEventListener("storage", apply);
})()`;
