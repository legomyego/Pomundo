// What an error looks like in the log. The log must not get food, weight or chats, and the text of
// an error can quote them, so everything that may be data is cut out here, before it is saved anywhere.

const MAX_MESSAGE = 500;
const MAX_FRAMES = 15;

/** A name from the code ("reading 'kcal'", constraint "foods_pkey"), as opposed to a value. */
const CODE_NAME = /^[A-Za-z_$][\w$.]*$/;

function withoutQuoted(text: string): string {
  return text.replace(
    /(^|\W)(["'`])([^"'`]*)\2/g,
    (whole, before: string, quote: string, inside: string, at: number) => {
      // `invalid input syntax for type integer: "abc"`: after a colon comes the value.
      const afterColon = /:\s*$/.test(text.slice(0, at) + before);
      return CODE_NAME.test(inside) && !afterColon ? whole : `${before}${quote}…${quote}`;
    },
  );
}

/** Leaves the words of the browser and the database, takes out values, addresses and people's text. */
function redact(text: string): string {
  return withoutQuoted(
    text.replace(/\b[a-z][\w+.-]*:\/\/[^\s"'`)]+/gi, "[url]").replace(/[^\s"'`<>(),;:]+@[^\s"'`<>(),;:]+/g, "[email]"),
  )
    .replace(/[^\x00-\x7F…]+(?:[\s\d.,-]*[^\x00-\x7F…]+)*/g, "…") // the app's own errors are in English
    .replace(/\d+[.,]\d+/g, "#")
    .slice(0, MAX_MESSAGE);
}

export function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    // An object could hold anything, so only its kind is noted.
    return typeof error === "string" ? redact(error) : `Not an Error: ${Object.prototype.toString.call(error)}`;
  }
  const { name, message } = error;
  // JSON.parse quotes the text it could not read, with quotes inside.
  const safe = name === "SyntaxError" ? message.replace(/["'`][^]*["'`]/, "…") : message;
  const digest = "digest" in error && typeof error.digest === "string" ? ` [digest ${error.digest}]` : "";
  return redact(`${name}: ${safe}`) + digest;
}

/** Places in the code, one per line, without the text of the error, which some browsers put on top. */
export function codePlaces(error: unknown): string {
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  const lines = stack.split("\n").map((line) => line.trim());
  const chrome = lines.filter((line) => /^at .*:\d+:\d+\)?$/.test(line));
  const frames = chrome.length > 0 ? chrome : lines.filter((line) => /^[^\s@]*@\S+:\d+:\d+$/.test(line));
  return frames
    .slice(0, MAX_FRAMES)
    .map((line) =>
      line
        .replaceAll(window.location.origin, "")
        .replace(/\?[^:\s)]*/g, "")
        .slice(0, 250),
    )
    .join("\n");
}

/** Errors that say nothing about the app: no internet, a closed page, a browser extension. */
export function isNoise(error: unknown): boolean {
  if (!navigator.onLine) return true;
  const { name, message } = error instanceof Error ? error : { name: "", message: String(error) };
  return (
    name === "AbortError" ||
    /Failed to fetch|Load failed|NetworkError when|network error|network connection was lost/i.test(message) ||
    /ResizeObserver loop|^Script error\.?$/i.test(message)
  );
}
