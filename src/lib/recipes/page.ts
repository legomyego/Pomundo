// Reads a recipe out of the HTML of a page. Most recipe sites describe their recipes for search engines as
// schema.org data, either JSON-LD or microdata, so nothing here depends on a particular site. For the others the list
// of products is looked for in the text.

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
  const once = decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "));
  return decode(once.replace(/<\/?[a-z][^>]*>/gi, " "))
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
function toSteps(value: unknown): string[] {
  return toList(value)
    .flatMap((v) => {
      if (typeof v === "string") return v.split(/\n+|<br\s*\/?>|<\/p>|<\/li>/i).map(clean);
      if (!isObject(v)) return [];
      if (v.itemListElement) return toSteps(v.itemListElement);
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

function fromJsonLd(html: string): PageRecipe | null {
  for (const [, body] of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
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

const VOID = /^(meta|link|img|input|br|hr)$/i;

/** What is inside of the elements with this itemprop. */
function microdata(html: string, prop: string): string[] {
  const found: string[] = [];
  const open = new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\bitemprop\\s*=\\s*["']?(?:${prop})(?=["'\\s>/])[^>]*>`, "gi");
  for (const m of html.matchAll(open)) {
    const [tag, name] = m;
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (content || VOID.test(name)) {
      found.push(content?.[1] ?? content?.[2] ?? "");
      continue;
    }
    // Up to the closing tag of the same element, over the same tags inside of it.
    const start = m.index + tag.length;
    const tags = new RegExp(`<(/?)${name}\\b[^>]*>`, "gi");
    tags.lastIndex = start;
    let depth = 1;
    let end = html.length;
    for (let t = tags.exec(html); t; t = tags.exec(html)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) {
        end = t.index;
        break;
      }
    }
    found.push(html.slice(start, end));
  }
  return found;
}

function fromMicrodata(html: string): PageRecipe | null {
  const from = html.search(/itemtype\s*=\s*["']?https?:\/\/schema\.org\/Recipe\b/i);
  if (from < 0) return null;
  const recipe = html.slice(from);
  const ingredients = texts(microdata(recipe, "recipeIngredient|ingredients"));
  if (ingredients.length === 0) return null;
  return {
    name: texts(microdata(recipe, "name"))[0] ?? "",
    servings: toServings(texts(microdata(recipe, "recipeYield"))),
    ingredients,
    steps: microdata(recipe, "recipeInstructions").flatMap(toSteps),
  };
}

/** Without the steps: nothing in the text tells them from the rest of the page. */
function fromText(html: string): PageRecipe | null {
  const found = findProductList(html, clean);
  if (!found) return null;
  const page = withoutComments(html);
  const title = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(page) ?? /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(page);
  return { name: clean(title?.[1] ?? ""), ...found, steps: [] };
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
