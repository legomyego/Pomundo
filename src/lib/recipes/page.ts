// Reads a recipe out of the HTML of a page. Most recipe sites describe their recipes for search engines as
// schema.org data, either JSON-LD or microdata, so nothing here depends on a particular site. For the others the list
// of products is looked for in the text.

import { closingOf, firstElement, tagsOf, withoutElements, withoutTags } from "./html";
import { findProductList, withoutComments } from "./page-list";

export type PageRecipe = {
  name: string;
  /** null = the page does not say. */
  servings: number | null;
  /** Lines as on the page, "Мука 200 г". */
  ingredients: string[];
  steps: string[];
};

const MAX_LINES = 60;
const MAX_LINE = 300;
const MAX_STEPS_LENGTH = 6000;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const toList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", laquo: "«", raquo: "»",
  frac12: "½", frac14: "¼", frac34: "¾", deg: "°", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”",
  auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", eacute: "é", egrave: "è", times: "×",
}; // prettier-ignore

function decode(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code] ?? whole;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

/** Text without tags. Some sites encode it twice. */
function clean(html: string): string {
  const once = decode(withoutTags(withoutElements(html, ["script", "style"])));
  return decode(withoutTags(once, true))
    .replace(/\s+/g, " ")
    .trim();
}

const texts = (values: unknown[]) => values.flatMap((v) => (typeof v === "string" ? [clean(v)] : [])).filter(Boolean);

/** "6 порций", ["4", "4 servings"], 4. "на 26 см" is not a number of servings, but nobody can tell it here. */
function toServings(value: unknown): number | null {
  for (const v of toList(value)) {
    const n = Number(/\d+/.exec(String(v))?.[0]);
    if (n > 0 && n <= 100) return n;
  }
  return null;
}

/** Steps come as text, a list of texts, HowToStep, or sections of steps. */
function toSteps(value: unknown, depth = 0): string[] {
  if (depth > 6) return [];
  return toList(value)
    .flatMap((v) => {
      if (typeof v === "string") return v.split(/\n+|<br\s*\/?>|<\/p>|<\/li>/i).map(clean);
      if (!isObject(v)) return [];
      if (v.itemListElement) return toSteps(v.itemListElement, depth + 1);
      return [clean(String(v.text ?? v.name ?? ""))];
    })
    .filter(Boolean);
}

function findRecipe(value: unknown, depth = 0): Json | null {
  if (depth > 6) return null;
  if (Array.isArray(value)) {
    for (const v of value) {
      const found = findRecipe(v, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (!isObject(value)) return null;
  const isRecipe = toList(value["@type"]).some((t) => /(^|\/)Recipe$/.test(String(t)));
  if (isRecipe && (value.recipeIngredient ?? value.ingredients)) return value;
  return findRecipe(
    [value["@graph"], value.mainEntity, value.mainEntityOfPage, value.itemListElement, value.item],
    depth + 1,
  );
}

function parseJson(text: string): unknown {
  const body = text
    .replace(/^\s*(<!--|\/\/<!\[CDATA\[|\/\*<!\[CDATA\[\*\/)/, "")
    .replace(/(-->|\/\/\]\]>|\/\*\]\]>\*\/)\s*$/, "");
  // Line breaks inside of strings are a common mistake of the sites.
  for (const candidate of [body, body.replace(/[\u0000-\u001f]+/g, " ")]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next one.
    }
  }
  return null;
}

/** What is in the scripts with the data for search engines. */
function* jsonLd(html: string): Generator<string> {
  let from = 0;
  for (const tag of tagsOf(html)) {
    if (tag.start < from || tag.name !== "script" || tag.isClosing) continue;
    const end = closingOf(html, "script", tag.end);
    if (end < 0) return;
    if (/application\/ld\+json/i.test(tag.text)) yield html.slice(tag.end, end);
    from = end;
  }
}

function fromJsonLd(html: string): PageRecipe | null {
  for (const body of jsonLd(html)) {
    const recipe = findRecipe(parseJson(body));
    if (!recipe) continue;
    const lines = toList(recipe.recipeIngredient ?? recipe.ingredients);
    const [only] = lines;
    return {
      name: texts([recipe.name])[0] ?? "",
      servings: toServings(recipe.recipeYield ?? recipe.yield),
      // Some sites put the whole list into one text.
      ingredients: texts(lines.length === 1 && typeof only === "string" ? only.split(/\n|<br\s*\/?>/i) : lines),
      steps: toSteps(recipe.recipeInstructions),
    };
  }
  return null;
}

const VOID = /^(meta|link|img|input|br|hr)$/;
/** Elements may be inside of each other, so the same text could be read again and again. */
const MAX_ELEMENTS_LENGTH = 1_000_000;

type Element = { props: string; tag: string; name: string; start: number; end: number };

/** Elements with an itemprop. `end` is at the closing tag of the element, over the same tags inside of it. */
function microdataElements(html: string): Element[] {
  const found: Element[] = [];
  const open = new Map<string, (Element | null)[]>();
  for (const { name, isClosing, text, start, end } of tagsOf(html)) {
    if (isClosing) {
      const element = open.get(name)?.pop();
      if (element) element.end = start;
      continue;
    }
    const props = /\bitemprop\s*=\s*["']?([\w-]+)(?=["'\s>/])/i.exec(text)?.[1];
    const element = props ? { props, tag: text, name, start: end, end: html.length } : null;
    if (element) found.push(element);
    if (VOID.test(name)) continue;
    const same = open.get(name);
    if (same) same.push(element);
    else open.set(name, [element]);
  }
  return found;
}

/** What is inside of the elements with this itemprop. */
function microdata(html: string, elements: Element[], ...props: string[]): string[] {
  let left = MAX_ELEMENTS_LENGTH;
  return elements
    .filter((e) => props.includes(e.props))
    .flatMap(({ tag, name, start, end }) => {
      const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (content || VOID.test(name)) return [content?.[1] ?? content?.[2] ?? ""];
      if (left <= 0) return [];
      const inside = html.slice(start, Math.min(end, start + left));
      left -= inside.length;
      return [inside];
    });
}

function fromMicrodata(html: string): PageRecipe | null {
  const from = html.search(/itemtype\s*=\s*["']?https?:\/\/schema\.org\/Recipe\b/i);
  if (from < 0) return null;
  const recipe = html.slice(from);
  const elements = microdataElements(recipe);
  const ingredients = texts(microdata(recipe, elements, "recipeIngredient", "ingredients"));
  if (ingredients.length === 0) return null;
  return {
    name: texts(microdata(recipe, elements, "name"))[0] ?? "",
    servings: toServings(texts(microdata(recipe, elements, "recipeYield"))),
    ingredients,
    steps: microdata(recipe, elements, "recipeInstructions").flatMap((text) => toSteps(text)),
  };
}

/** Without the steps: nothing in the text tells them from the rest of the page. */
function fromText(html: string): PageRecipe | null {
  const found = findProductList(html, clean);
  if (!found) return null;
  const page = withoutComments(html);
  return { name: clean(firstElement(page, "h1") ?? firstElement(page, "title") ?? ""), ...found, steps: [] };
}

const orNull = (recipe: PageRecipe | null) => (recipe && recipe.ingredients.length > 0 ? recipe : null);

/** null = the page has no recipe the app can read. */
export function parseRecipePage(html: string): PageRecipe | null {
  const found = orNull(fromJsonLd(html)) ?? fromMicrodata(html) ?? fromText(html);
  if (!found) return null;
  let length = 0;
  return {
    name: found.name.slice(0, MAX_LINE),
    servings: found.servings,
    ingredients: found.ingredients.slice(0, MAX_LINES).map((l) => l.slice(0, MAX_LINE)),
    steps: found.steps.filter((s) => (length += s.length) <= MAX_STEPS_LENGTH),
  };
}
