// Pages come from strangers, and a regular expression over a whole page can be made to run for minutes. So these
// go through the text once, whatever is in it.

export type Tag = {
  /** In lower case. */
  name: string;
  isClosing: boolean;
  /** The whole tag. */
  text: string;
  start: number;
  end: number;
};

const NAME = /^<(\/?)([a-z][a-z0-9]*)/i;

/** Tags of the page in their order. */
export function* tagsOf(html: string): Generator<Tag> {
  let end = 0;
  for (let start = html.indexOf("<"); start >= 0;) {
    if (end <= start) end = html.indexOf(">", start) + 1;
    if (end === 0) return;
    const found = NAME.exec(html.slice(start, start + 40));
    if (found) {
      yield { name: found[2].toLowerCase(), isClosing: found[1] !== "", text: html.slice(start, end), start, end };
    }
    start = html.indexOf("<", found ? end : start + 1);
  }
}

/** Without the tags. `strict` leaves "a < b > c" alone. */
export function withoutTags(html: string, strict = false): string {
  let kept = "";
  let from = 0;
  let end = -1;
  for (let start = html.indexOf("<"); start >= 0;) {
    if (end <= start) end = html.indexOf(">", start);
    if (end < 0) break;
    const isTag = strict ? NAME.test(html.slice(start, start + 3)) : end > start + 1;
    if (isTag) {
      kept += `${html.slice(from, start)} `;
      from = end + 1;
    }
    start = html.indexOf("<", isTag ? from : start + 1);
  }
  return kept + html.slice(from);
}

/** Where `</name>` begins after `from`. -1 = nowhere. */
export function closingOf(html: string, name: string, from: number): number {
  const closing = new RegExp(`</${name}>`, "gi");
  closing.lastIndex = from;
  return closing.exec(html)?.index ?? -1;
}

/** Without these elements and what is in them. One that is never closed stays. */
export function withoutElements(html: string, names: string[]): string {
  const opening = new RegExp(`<(${names.join("|")})\\b`, "gi");
  const unclosed = new Set<string>();
  let kept = "";
  let from = 0;
  for (let m = opening.exec(html); m && unclosed.size < names.length; m = opening.exec(html)) {
    const name = m[1].toLowerCase();
    const end = unclosed.has(name) ? -1 : closingOf(html, name, opening.lastIndex);
    if (end < 0) {
      unclosed.add(name);
      continue;
    }
    kept += `${html.slice(from, m.index)} `;
    from = end + name.length + 3;
    opening.lastIndex = from;
  }
  return kept + html.slice(from);
}

/** What is inside of the first element with this name, null = there is none. */
export function firstElement(html: string, name: string): string | null {
  for (const tag of tagsOf(html)) {
    if (tag.name !== name || tag.isClosing) continue;
    const end = closingOf(html, name, tag.end);
    return end < 0 ? null : html.slice(tag.end, end);
  }
  return null;
}
