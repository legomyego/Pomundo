"use client";

import { useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { BookmarkPlus, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Plus, Repeat2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddEntryDialog } from "@/components/diary/add-entry-dialog";
import { CalendarDialog } from "@/components/diary/calendar-dialog";
import { CopyDialog, type CopySource } from "@/components/diary/copy-dialog";
import { DayExtras } from "@/components/diary/day-extras";
import { DaySummary } from "@/components/diary/day-summary";
import { DeleteMealDialog } from "@/components/diary/delete-meal-dialog";
import { DishEditor, loadOpenDish, newDish, type OpenDish } from "@/components/diary/dish-editor";
import { FromDayDialog } from "@/components/diary/from-day-dialog";
import { MealCard } from "@/components/diary/meal-card";
import { useMealName } from "@/components/diary/meal-name";
import { FoodAmount, RecipeAmount } from "@/components/diary/entry-amount";
import { WaterCard } from "@/components/diary/water-card";
import { PlannedInMeal } from "@/components/planner/planned-in-meal";
import { FoodDialog, type FoodDialogStart } from "@/components/search/search-dialog";
import { DayDialog } from "@/components/suggest/day-dialog";
import { SuggestDialog } from "@/components/suggest/suggest-dialog";
import { SyncStatus } from "@/components/sync/sync-status";
import { TemplatesDialog, type TemplatePlace } from "@/components/templates/templates-dialog";
import { PlanCard } from "@/components/trainer/plan-card";
import { diaryActions, type DeletedEntry } from "@/lib/diary/local-store";
import { recipeFromEntries } from "@/lib/diary/to-dish";
import type { DiaryEntry, FoodEntryInput, MealSlot } from "@/lib/diary/types";
import { addDays, fromDateKey } from "@/lib/dates";
import { DEFAULT_TARGETS, deviation, sumMacros } from "@/lib/nutrition";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { useShopping } from "@/lib/shopping/use-shopping";
import type { Recipe } from "@/lib/recipes/types";
import { canExtend, type AppData } from "@/lib/store/data";
import { resolveId, useAppData } from "@/lib/store/store";
import { addAgain } from "@/lib/templates/actions";
import type { TemplateItem } from "@/lib/templates/types";
import { useToday } from "@/lib/use-today";

export function DiaryView() {
  const t = useTranslations("diary");
  const data = useAppData();
  if (!data) return <p className="text-muted-foreground py-8 text-center text-sm">{t("loading")}</p>;
  // Another account has other drafts.
  return <Diary key={data.ownerId} state={data} />;
}

function Diary({ state }: { state: AppData }) {
  const t = useTranslations("diary");
  const ts = useTranslations("search");
  const tg = useTranslations("suggest");
  const tr = useTranslations("restDay");
  const tt = useTranslations("templates");
  const td = useTranslations("dish");
  const tc = useTranslations("copy");
  const format = useFormatter();
  const foods = useFoodIndex(state);
  const { lacks } = useShopping(state);
  const today = useToday();
  /** null = today, whatever day it is by now. */
  const [otherDay, setOtherDay] = useState<string | null>(null);
  const date = otherDay ?? today;
  const [editingId, setEditingId] = useState<string | null>(null);
  /** recipe = a dish that was just made and now needs the amount. */
  const [picking, setPicking] = useState<{ meal: MealSlot; start: FoodDialogStart; recipe?: Recipe } | null>(null);
  /** The dish being made here. It is still open after a change of the tab. */
  const [dish, setDish] = useState<OpenDish | null>(loadOpenDish);
  /** The recipe just made of a meal. */
  const [dishSaved, setDishSaved] = useState<{ date: string; name: string; replaced: boolean } | null>(null);
  const [addingTo, setAddingTo] = useState<MealSlot | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  /** The day just planned, and how many products it needs from the shop. */
  const [planned, setPlanned] = useState<{ date: string; toBuy: number } | null>(null);
  const [copying, setCopying] = useState<CopySource | null>(null);
  /** mealId = null: templates of the whole day. */
  const [templates, setTemplates] = useState<(TemplatePlace & { mealId: string | null }) | null>(null);
  /** What was just added with one tap, to take it back. Shown on `date`: in the meal, or above all if there is none. */
  const [added, setAdded] = useState<{ date: string; mealId: string | null; ids: string[]; text: string } | null>(null);
  /** The meal that gets food of another day. */
  const [fillingFromDay, setFillingFromDay] = useState<MealSlot | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  /** The entry just deleted, to bring it back. */
  const [deleted, setDeleted] = useState<DeletedEntry | null>(null);
  const [deleting, setDeleting] = useState<MealSlot | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const mealName = useMealName();

  if (dish) {
    const meal = state.meals.find((m) => m.id === resolveId(dish.mealId)) ?? state.meals[0];
    const close = () => {
      setDate(dish.date);
      setDish(null);
    };
    return (
      <DishEditor
        dish={dish}
        foods={foods}
        mealName={meal ? mealName(meal) : ""}
        onClose={close}
        onSaved={(recipe, replaced) => {
          close();
          if (dish.entryIds.length > 0) setDishSaved({ date: dish.date, name: recipe.name, replaced });
          else if (meal) setPicking({ meal, start: "search", recipe });
        }}
      />
    );
  }

  const dayEntries = state.entries.filter((e) => e.date === date);
  const eaten = sumMacros(dayEntries);
  const before = state.entries.filter((e) => e.date === addDays(date, -1));
  const hasOtherDays = state.entries.some((e) => e.date <= today && e.date !== date);
  const target = state.profile.targets ?? DEFAULT_TARGETS;
  // A day that is over, or a database without the plan, leaves only one meal at a time out of the stock.
  const canPlan = date >= today && canExtend(state);

  function setDate(day: string) {
    setOtherDay(day === today ? null : day);
    setDeleted(null);
    setDishSaved(null);
  }

  /** null = nothing in the meal to make a recipe of. */
  function recipeSaver(meal: MealSlot, entries: DiaryEntry[]) {
    const start = recipeFromEntries(entries, foods, state);
    return start && (() => setDish(newDish({ date, mealId: meal.id, start, entryIds: entries.map((e) => e.id) })));
  }

  function saveEntry(entry: FoodEntryInput) {
    if (picking) diaryActions.addEntry({ ...entry, date, mealId: picking.meal.id });
    setPicking(null);
  }

  function fill(items: TemplateItem[], mealId: string | null, text: string) {
    setAdded({ date, mealId, ids: addAgain(items, date, mealId, foods), text: tt("added", { name: text }) });
    setTemplates(null);
    setFillingFromDay(null);
  }

  function copyToToday(entries: DiaryEntry[], meal: MealSlot) {
    const name = entries.length === 1 ? (entries[0].note ?? t("quickEntry")) : mealName(meal);
    const ids = addAgain(entries, today, meal.id, foods);
    setAdded({ date, mealId: meal.id, ids, text: tc("doneToday", { name }) });
  }

  const addedNotice = added && (
    <UndoNotice
      text={added.text}
      onUndo={() => {
        diaryActions.deleteEntries(added.ids);
        setAdded(null);
      }}
    />
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = state.meals.findIndex((m) => m.id === active.id);
    const to = state.meals.findIndex((m) => m.id === over.id);
    diaryActions.moveMeal(from, to);
  }

  return (
    <div className="space-y-4">
      <DaySummary
        eaten={eaten}
        target={target}
        header={
          <header className="flex items-center justify-between">
            <Button variant="ghost" size="icon" aria-label={t("prevDay")} onClick={() => setDate(addDays(date, -1))}>
              <ChevronLeft />
            </Button>
            <button type="button" className="rounded-lg px-3 text-center" onClick={() => setCalendarOpen(true)}>
              <h1 className="text-xl font-bold">
                {date === today
                  ? t("today")
                  : format.dateTime(fromDateKey(date), { weekday: "long" }).replace(/^./, (c) => c.toUpperCase())}
              </h1>
              <p className="text-hero-muted flex items-center justify-center gap-1.5 text-sm">
                <CalendarDays className="size-4 shrink-0" aria-hidden />
                {format.dateTime(fromDateKey(date), { day: "numeric", month: "long", year: "numeric" })}
              </p>
              <span className="sr-only">{t("pickDay")}</span>
            </button>
            <Button variant="ghost" size="icon" aria-label={t("nextDay")} onClick={() => setDate(addDays(date, 1))}>
              <ChevronRight />
            </Button>
          </header>
        }
      >
        <DayExtras data={state} entries={dayEntries} targetKcal={target.kcal} />
      </DaySummary>

      <WaterCard data={state} date={date} />

      {added?.date === date && added.mealId === null && addedNotice}

      {dishSaved?.date === date && (
        <div className="bg-muted flex items-center gap-2 rounded-xl px-3 py-2 text-sm">
          <p className="min-w-0 flex-1 break-words" role="status">
            {td(dishSaved.replaced ? "savedReplaced" : "saved", { name: dishSaved.name })}
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href="/recipes" prefetch>
              {td("openRecipes")}
            </Link>
          </Button>
        </div>
      )}

      <PlanCard data={state} date={date} />

      {dayEntries.length === 0 && before.length > 0 && (
        <Button variant="outline" className="w-full" onClick={() => fill(before, null, tt("sameDay"))}>
          <Repeat2 />
          {tt("sameDay")}, {format.number(sumMacros(before).kcal, { maximumFractionDigits: 0 })} {t("kcal")}
        </Button>
      )}

      <Button variant="outline" className="w-full" onClick={() => setSuggesting(true)}>
        <Sparkles />
        {canPlan ? tr("open") : tg("open")}
      </Button>

      {planned?.date === date && (
        <div className="bg-muted flex items-center gap-2 rounded-xl px-3 py-2 text-sm">
          <p className="min-w-0 flex-1 break-words" role="status">
            {planned.toBuy > 0 ? tr("savedShop", { count: planned.toBuy }) : tr("saved")}
          </p>
          {planned.toBuy > 0 && (
            <Button asChild variant="outline" size="sm">
              <Link href="/shopping" prefetch>
                {tr("openShopping")}
              </Link>
            </Button>
          )}
        </div>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={state.meals.map((m) => m.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-3">
            {state.meals.map((meal, i) => (
              <MealCard
                key={meal.id}
                id={meal.id}
                name={mealName(meal)}
                entries={dayEntries.filter((e) => e.mealId === meal.id)}
                isFirst={i === 0}
                isLast={i === state.meals.length - 1}
                editing={editingId === meal.id}
                onStartEdit={() => setEditingId(meal.id)}
                onEndEdit={() => setEditingId(null)}
                onRename={(name) => diaryActions.renameMeal(meal.id, name)}
                onMoveUp={() => diaryActions.moveMeal(i, i - 1)}
                onMoveDown={() => diaryActions.moveMeal(i, i + 1)}
                onDelete={() => setDeleting(meal)}
                onAddEntry={() => setPicking({ meal, start: "search" })}
                onScan={() => setPicking({ meal, start: "scan" })}
                onCopy={() =>
                  setCopying({
                    date,
                    mealId: meal.id,
                    title: mealName(meal),
                    entries: dayEntries.filter((e) => e.mealId === meal.id),
                  })
                }
                onCopyToToday={date === today ? undefined : (entries) => copyToToday(entries, meal)}
                onFromDay={() => setFillingFromDay(meal)}
                onSaveRecipe={recipeSaver(
                  meal,
                  dayEntries.filter((e) => e.mealId === meal.id),
                )}
                onTemplates={() =>
                  setTemplates({
                    kind: "meal",
                    mealId: meal.id,
                    title: tt("titleMeal", { meal: mealName(meal) }),
                    entries: dayEntries.filter((e) => e.mealId === meal.id),
                  })
                }
                planned={<PlannedInMeal data={state} date={date} mealId={meal.id} foods={foods} lacks={lacks} />}
                quickAdd={
                  <QuickAdd
                    before={before.filter((e) => e.mealId === meal.id)}
                    hasOtherDays={hasOtherDays}
                    onFromDay={() => setFillingFromDay(meal)}
                    hasTemplates={state.templates.some((x) => x.kind === "meal")}
                    onSame={(items) => fill(items, meal.id, `${mealName(meal)}, ${tt("same").toLowerCase()}`)}
                    onTemplates={() =>
                      setTemplates({
                        kind: "meal",
                        mealId: meal.id,
                        title: tt("titleMeal", { meal: mealName(meal) }),
                        entries: [],
                      })
                    }
                  />
                }
                onCopyEntry={(entry) =>
                  setCopying({ date, mealId: meal.id, title: entry.note ?? t("quickEntry"), entries: [entry] })
                }
                onDeleteEntry={(id) => setDeleted(diaryActions.deleteEntry(id))}
                notice={
                  <>
                    {added?.date === date && added.mealId === meal.id && addedNotice}
                    {deleted?.entry.date === date && deleted.entry.mealId === meal.id && (
                      <UndoNotice
                        text={t("entryDeleted", { name: deleted.entry.note ?? t("quickEntry") })}
                        onUndo={() => {
                          diaryActions.restoreEntry(deleted);
                          setDeleted(null);
                        }}
                      />
                    )}
                  </>
                }
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <Button variant="outline" className="w-full" onClick={() => setEditingId(diaryActions.addMeal(t("newMealName")))}>
        <Plus />
        {t("addMeal")}
      </Button>
      <Button
        variant="outline"
        className="w-full"
        onClick={() => setTemplates({ kind: "day", mealId: null, title: tt("titleDay"), entries: dayEntries })}
      >
        <BookmarkPlus />
        {tt("titleDay")}
      </Button>

      <SyncStatus className="text-center" />

      <FoodDialog
        start={picking?.start ?? null}
        recipe={picking?.recipe}
        onClose={() => setPicking(null)}
        title={picking ? ts("title", { meal: mealName(picking.meal) }) : ""}
        withCooked
        amount={(context) => <FoodAmount {...context} onSave={saveEntry} />}
        recipeAmount={(context) => <RecipeAmount {...context} onSave={saveEntry} />}
        onCreateRecipe={(name) => {
          if (!picking) return;
          const start = name ? { name, servings: 1, totalGrams: null, notes: null, items: [] } : null;
          setDish(newDish({ date, mealId: picking.meal.id, start, entryIds: [] }));
          setPicking(null);
        }}
        onQuickEntry={() => {
          setAddingTo(picking?.meal ?? null);
          setPicking(null);
        }}
      />

      <DayDialog
        open={suggesting && canPlan}
        onClose={() => setSuggesting(false)}
        data={state}
        foods={foods}
        date={date}
        target={target}
        mealName={mealName}
        onPlanned={(toBuy) => setPlanned({ date, toBuy })}
      />

      <SuggestDialog
        open={suggesting && !canPlan}
        onClose={() => setSuggesting(false)}
        date={date}
        left={deviation(target, eaten)}
        mealName={mealName}
      />

      <AddEntryDialog
        open={addingTo !== null}
        onOpenChange={(o) => !o && setAddingTo(null)}
        mealName={addingTo ? mealName(addingTo) : ""}
        onSave={(entry) => addingTo && diaryActions.addEntry({ ...entry, date, mealId: addingTo.id })}
      />

      <CalendarDialog
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        date={date}
        today={today}
        entries={state.entries}
        onPick={(day) => {
          setDate(day);
          setCalendarOpen(false);
        }}
      />

      <FromDayDialog
        meal={fillingFromDay}
        onClose={() => setFillingFromDay(null)}
        entries={state.entries}
        meals={state.meals}
        date={date}
        today={today}
        mealName={mealName}
        onAdd={(items, name) => fillingFromDay && fill(items, fillingFromDay.id, name)}
      />

      <CopyDialog
        data={state}
        source={copying}
        mealName={mealName}
        onClose={() => setCopying(null)}
        onOpenDay={(day) => {
          setDate(day);
          setCopying(null);
        }}
      />

      <TemplatesDialog
        data={state}
        place={templates}
        onAdd={(items, name) => templates && fill(items, templates.mealId, name)}
        onClose={() => setTemplates(null)}
      />

      <DeleteMealDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        mealName={deleting ? mealName(deleting) : ""}
        entryCount={deleting ? state.entries.filter((e) => e.mealId === deleting.id).length : 0}
        onConfirm={() => deleting && diaryActions.deleteMeal(deleting.id)}
      />
    </div>
  );
}

/** Says what was done and offers to take it back. */
function UndoNotice({ text, onUndo }: { text: string; onUndo: () => void }) {
  const tt = useTranslations("templates");
  return (
    <div className="bg-muted mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-sm">
      <p className="min-w-0 flex-1 break-words" role="status">
        {text}
      </p>
      <Button variant="outline" size="sm" onClick={onUndo}>
        {tt("undo")}
      </Button>
    </div>
  );
}

type QuickAddProps = {
  /** The same meal the day before. */
  before: DiaryEntry[];
  hasOtherDays: boolean;
  hasTemplates: boolean;
  onFromDay: () => void;
  onSame: (items: DiaryEntry[]) => void;
  onTemplates: () => void;
};

/** One-tap ways to fill an empty meal. */
function QuickAdd({ before, hasOtherDays, hasTemplates, onSame, onFromDay, onTemplates }: QuickAddProps) {
  const t = useTranslations("diary");
  const tt = useTranslations("templates");
  const tf = useTranslations("fromDay");
  const format = useFormatter();
  if (!hasOtherDays && !hasTemplates) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {before.length > 0 && (
        <Button variant="outline" size="sm" onClick={() => onSame(before)}>
          <Repeat2 />
          {tt("same")}, {format.number(sumMacros(before).kcal, { maximumFractionDigits: 0 })} {t("kcal")}
        </Button>
      )}
      {hasOtherDays && (
        <Button variant="outline" size="sm" onClick={onFromDay}>
          <CalendarPlus />
          {tf("open")}
        </Button>
      )}
      {hasTemplates && (
        <Button variant="outline" size="sm" onClick={onTemplates}>
          <BookmarkPlus />
          {tt("choose")}
        </Button>
      )}
    </div>
  );
}
