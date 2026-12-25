// Finds a list of products in the visible text of a page: a heading like "Продукты" and the lines under it. Used for
// the pages without schema.org data, for example russianfood.com. It is a guess, so the list is checked in the app.

import { tagsOf, withoutElements } from "./html";

const HEADING =
  /^(?:продукты|ингредиенты|состав|(?:вам |нам )?(?:понадобится|потребуется)|ingredients|you will need|sastāvdaļas|sastāvs|nepieciešams)(?!\p{L})[^\p{L}]*(?:(?:на|для|for|serves|makes)(?!\p{L}).{0,40})?$/iu;

/** The next part of the page. */
const END =
  /^(?:(?:способ |как |пошагов\p{L}* |фото )*(?:приготов\p{L}*|готовить|рецепт\p{L}*)|инструкци\p{L}*|шаг|калорийность|пищевая ценность|комментари\p{L}*|method|directions|instructions|preparation|steps?|how to|nutrition\p{L}*|notes?|comments?|(?:pa)?gatavošana\p{L}*)(?!\p{L})/iu;

const AMOUNT = /[\d½¼¾⅓⅔]|по вкусу|щепотк|to taste|pinch|pēc garšas|šķipsn/i;

const MAX_LINE = 120;
/** Subheadings and products without an amount may stand between the others. */
const MAX_GAP = 3;
const MAX_PRODUCTS = 200;
const MAX_LISTS = 50;

export type ListedProducts = { servings: number | null; ingredients: string[] };

type Line = {
  text: string;
  /** What the line is made of: "tr.ingr_tr_". The same for all lines of one list. */ kind: string;
};

/** Without the comments. One that is never closed hides the rest of the page, as in a browser. */
export function withoutComments(html: string): string {
  let kept = "";
  let from = 0;
  while (from < html.length) {
    const open = html.indexOf("<!--", from);
    if (open < 0) return kept + html.slice(from);
    kept += `${html.slice(from, open)} `;
    const close = html.indexOf("-->", open + 4);
    if (close < 0) return kept;
    from = close + 3;
  }
  return kept;
}

const ROW_PARTS = new Set(["li", "tr", "table", "ul", "ol"]);

/** Every row that holds no other row becomes one line, even when the name and the amount are in different cells. */
function joinRows(html: string, text: (html: string) => string): string {
  let joined = "";
  let from = 0;
  let row: { name: string; end: number } | null = null;
  for (const { name, isClosing, start, end } of tagsOf(html)) {
    if (!ROW_PARTS.has(name)) continue;
    if (row && isClosing && name === row.name) {
      const line = text(html.slice(row.end, start));
      if (line.length <= MAX_LINE) {
        joined += `${html.slice(from, row.end)}${line.replace(/</g, "&lt;")}<p>`;
        from = end;
      }
    }
    row = !isClosing && (name === "li" || name === "tr") ? { name, end } : null;
  }
  return joined + html.slice(from);
}

/** `text` takes the tags and entities out. */
function toLines(html: string, text: (html: string) => string): Line[] {
  const rows = joinRows(withoutElements(withoutComments(html), ["script", "style", "noscript"]), text);
  const lines: Line[] = [];
  let kind = "";
  for (const part of rows.split(/(?=<\/?(?:p|div|li|ul|ol|tr|td|table|h[1-6]|br|section|article|dt|dd|label)\b)/i)) {
    const tag = /^<([a-z]+\d?)\b([^>]*)>/i.exec(part);
    if (tag && tag[1].toLowerCase() !== "br") {
      const name = /\bclass\s*=\s*["']?([^"'>]*)/i.exec(tag[2])?.[1] ?? "";
      kind = `${tag[1].toLowerCase()}.${name.replace(/\d+/g, "").trim()}`;
    }
    const line = text(part);
    if (line) lines.push({ text: line, kind });
  }
  return lines;
}

/** The products from the line `start` on. */
function readList(lines: Line[], start: number): string[] {
  const list: Line[] = [];
  let end = 0;
  for (const line of lines.slice(start, start + MAX_PRODUCTS)) {
    if (line.text.length > MAX_LINE || END.test(line.text)) break;
    list.push(line);
    const last = list[end - 1];
    if (
      AMOUNT.test(line.text) ||
      (last && list.length === end + 1 && last.kind === line.kind && /^(?:li|tr)/.test(line.kind))
    )
      end = list.length;
    else if (list.length - end > MAX_GAP) break;
  }
  // "Для теста:" and "*" are not products.
  return list
    .slice(0, end)
    .map((l) => l.text)
    .filter((l) => !l.endsWith(":") && /\p{L}{2}/u.test(l));
}

const withAmount = (list: string[]) => list.filter((l) => AMOUNT.test(l)).length;

export function findProductList(html: string, text: (html: string) => string): ListedProducts | null {
  const lines = toLines(html, text);
  let best: ListedProducts | null = null;
  let lists = 0;
  lines.forEach((line, i) => {
    if (line.text.length > MAX_LINE || !HEADING.test(line.text) || ++lists > MAX_LISTS) return;
    let start = i + 1;
    let about = line.text;
    // "(на 2 порции)" may be a line of its own.
    const next = lines[start]?.text ?? "";
    if (/^\(?(?:на|для|for|serves|makes|порци\p{L}*|servings)(?!\p{L}).{0,40}$/iu.test(next)) {
      about += ` ${next}`;
      start++;
    }
    const ingredients = readList(lines, start);
    if (withAmount(ingredients) < 2 || withAmount(ingredients) <= withAmount(best?.ingredients ?? [])) return;
    const servings = Number(/(\d+)[^\d]{0,12}(?:порци|персон|человек|serving|people|porcij)/i.exec(about)?.[1]);
    best = { servings: servings > 0 && servings <= 100 ? servings : null, ingredients };
  });
  return best;
}
