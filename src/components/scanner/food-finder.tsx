"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Globe, Search } from "lucide-react";
import { AiLeft } from "@/components/ai/ai-notice";
import { useMacroLine } from "@/components/diary/macro-line";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { askFoodByName, useAiStatus } from "@/lib/ai/client";
import { useOtherFoods } from "@/lib/foods/all-foods";
import { MAX_FOOD_NAME_CHARS, type FoundFoods } from "@/lib/foods/found";
import { searchSimilar } from "@/lib/foods/search";
import type { Food } from "@/lib/foods/types";
import { useStateWords } from "@/lib/foods/use-state-words";
import { useAppData } from "@/lib/store/store";

const MAX_SHOWN = 6;

/** What is taken from a similar food: everything but what belongs to the package itself. */
export type FoodFacts = Pick<
  Food,
  "name" | "state" | "kcal" | "protein" | "fat" | "carbs" | "fiber" | "sugar" | "salt" | "pieceGrams" | "source"
>;

type Props = {
  /** The name in the form. */
  name: string;
  /** The food being corrected is not its own example. */
  exceptId: string | null;
  onPick: (facts: FoodFacts) => void;
};

/** "КБЖУ нет на упаковке": takes them from a similar food, of the app or from the internet. */
export function FoodFinder({ name, exceptId, onPick }: Props) {
  const t = useTranslations("scanner.finder");
  const tf = useTranslations("food");
  const stateWords = useStateWords();
  const macroLine = useMacroLine();
  const data = useAppData();
  const catalog = useOtherFoods(data);
  const [open, setOpen] = useState(false);
  const query = name.trim();

  const foods = data?.foods;
  const entries = data?.entries;
  const similar = useMemo(() => {
    if (!open || !foods || !entries) return [];
    return searchSimilar(query, { foods, entries }, catalog, stateWords)
      .filter((f) => f.id !== exceptId)
      .slice(0, MAX_SHOWN);
  }, [stateWords, open, query, foods, entries, catalog, exceptId]);

  function pick(facts: FoodFacts) {
    setOpen(false);
    onPick(facts);
  }

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-9 whitespace-normal"
        onClick={() => setOpen(true)}
      >
        <Search />
        {t("open")}
      </Button>
    );
  }
  return (
    <section className="grid min-w-0 gap-2 rounded-lg border p-3" aria-label={t("open")}>
      {!query ? (
        <p className="text-sm">{t("needName")}</p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm" role="status">
            {similar.length > 0 ? t("choose") : t("notInBase")}
          </p>
          {similar.length > 0 && (
            <ul className="divide-y">
              {similar.map((food) => (
                <FoodRow
                  key={food.id}
                  name={food.name}
                  note={[food.state && tf(`stateWeight.${food.state}`), food.brand].filter(Boolean).join(" · ")}
                  macros={macroLine(food, 1)}
                  onClick={() => pick(food)}
                />
              ))}
            </ul>
          )}
          {/* A new name is a new search. */}
          <OnlineSearch key={query} name={query} onPick={pick} />
        </>
      )}
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
        {t("cancel")}
      </Button>
    </section>
  );
}

type RowProps = { name: string; note: string; macros: string; onClick: () => void };

function FoodRow({ name, note, macros, onClick }: RowProps) {
  return (
    <li>
      <button
        type="button"
        className="hover:bg-accent focus-visible:bg-accent w-full rounded-sm px-1 py-2 text-left text-sm outline-none"
        onClick={onClick}
      >
        <span className="block break-words">
          {name}
          {note && <span className="text-muted-foreground"> · {note}</span>}
        </span>
        <span className="text-muted-foreground block text-xs tabular-nums">{macros}</span>
      </button>
    </li>
  );
}

type Online = "idle" | "searching" | "offline" | "signed_out" | "failed" | FoundFoods;

function OnlineSearch({ name, onPick }: { name: string; onPick: (facts: FoodFacts) => void }) {
  const t = useTranslations("scanner.finder");
  const macroLine = useMacroLine();
  const locale = useLocale();
  const ai = useAiStatus();
  const [state, setState] = useState<Online>("idle");
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function search() {
    const controller = new AbortController();
    request.current = controller;
    setState("searching");
    const answer = await askFoodByName(name.slice(0, MAX_FOOD_NAME_CHARS), locale, controller.signal);
    if (controller.signal.aborted) return;
    if ("result" in answer) setState(answer.result);
    else setState(answer.error === "offline" || answer.error === "signed_out" ? answer.error : "failed");
  }

  if (state === "searching") {
    return (
      <p className="animate-pulse py-2 text-center text-sm" role="status">
        {t("searching")}
      </p>
    );
  }
  if (typeof state === "object" && state.status === "done") {
    if (state.foods.length === 0) {
      return (
        <p className="text-sm" role="status">
          {t(state.translated ? "nothingOnline" : "onlyEnglish")}
        </p>
      );
    }
    return (
      <>
        <p className="text-muted-foreground text-sm" role="status">
          {t("online")}
        </p>
        <ul className="divide-y">
          {state.foods.map((food) => (
            <FoodRow
              key={food.id}
              name={food.name}
              note={food.name === food.original ? "" : food.original}
              macros={macroLine(food, 1)}
              onClick={() => onPick({ ...food, state: null, pieceGrams: null, source: "usda" })}
            />
          ))}
        </ul>
      </>
    );
  }

  const problem = typeof state === "object" ? state.status : state === "idle" ? null : state;
  return (
    <>
      {problem && <FormError>{t(`problems.${problem}`)}</FormError>}
      <Button type="button" variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={search}>
        <Globe />
        {t("searchOnline")}
      </Button>
      <p className="text-muted-foreground text-xs">{t("onlineHint")}</p>
      {ai && !ai.problem && <AiLeft status={ai} />}
    </>
  );
}
