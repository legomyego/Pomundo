"use client";

import { useState } from "react";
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
import { BookmarkPlus, ChevronLeft, ChevronRight, Plus, Repeat2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddEntryDialog } from "@/components/diary/add-entry-dialog";
import { CopyDialog, type CopySource } from "@/components/diary/copy-dialog";
import { DayExtras } from "@/components/diary/day-extras";
import { DaySummary } from "@/components/diary/day-summary";
import { DeleteMealDialog } from "@/components/diary/delete-meal-dialog";
import { MealCard } from "@/components/diary/meal-card";
import { useMealName } from "@/components/diary/meal-name";
import { FoodAmount, RecipeAmount } from "@/components/diary/entry-amount";
import { WaterCard } from "@/components/diary/water-card";
import { SectionLinks } from "@/components/layout/section-links";
import { DayPlanCard } from "@/components/planner/day-plan-card";
import { FoodDialog, type FoodDialogStart } from "@/components/search/search-dialog";
import { SuggestDialog } from "@/components/suggest/suggest-dialog";
import { SyncStatus } from "@/components/sync/sync-status";
import { TemplatesDialog, type TemplatePlace } from "@/components/templates/templates-dialog";
import { PlanCard } from "@/components/trainer/plan-card";
import { diaryActions, type DeletedEntry } from "@/lib/diary/local-store";
import type { DiaryEntry, FoodEntryInput, MealSlot } from "@/lib/diary/types";
import { addDays, fromDateKey } from "@/lib/dates";
import { DEFAULT_TARGETS, deviation, sumMacros } from "@/lib/nutrition";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { useAppData } from "@/lib/store/store";
import { addAgain } from "@/lib/templates/actions";
import type { TemplateItem } from "@/lib/templates/types";
import { useToday } from "@/lib/use-today";

export function DiaryView() {
  const t = useTranslations("diary");
  const ts = useTranslations("search");
  const tg = useTranslations("suggest");
  const tt = useTranslations("templates");
  const format = useFormatter();
  const state = useAppData();
  const foods = useFoodIndex(state);
  const today = useToday();
  /** null = today, whatever day it is by now. */
  const [otherDay, setOtherDay] = useState<string | null>(null);
  const date = otherDay ?? today;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [picking, setPicking] = useState<{ meal: MealSlot; start: FoodDialogStart } | null>(null);
  const [addingTo, setAddingTo] = useState<MealSlot | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [copying, setCopying] = useState<CopySource | null>(null);
  /** mealId = null: templates of the whole day. */
  const [templates, setTemplates] = useState<(TemplatePlace & { mealId: string | null }) | null>(null);
  /** What was just added with one tap, to take it back. */
  const [added, setAdded] = useState<{ date: string; ids: string[]; text: string } | null>(null);
  /** The entry just deleted, to bring it back. */
  const [deleted, setDeleted] = useState<DeletedEntry | null>(null);
  const [deleting, setDeleting] = useState<MealSlot | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const mealName = useMealName();

  if (!state) {
    return <p className="text-muted-foreground py-8 text-center text-sm">{t("loading")}</p>;
  }

  const dayEntries = state.entries.filter((e) => e.date === date);
  const eaten = sumMacros(dayEntries);
  const before = state.entries.filter((e) => e.date === addDays(date, -1));
  const target = state.profile.targets ?? DEFAULT_TARGETS;

  function setDate(day: string) {
    setOtherDay(day === today ? null : day);
    setDeleted(null);
  }

  function saveEntry(entry: FoodEntryInput) {
    if (picking) diaryActions.addEntry({ ...entry, date, mealId: picking.meal.id });
    setPicking(null);
  }

  function fill(items: TemplateItem[], mealId: string | null, text: string) {
    setAdded({ date, ids: addAgain(items, date, mealId, foods), text });
    setTemplates(null);
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!state || !over || active.id === over.id) return;
    const from = state.meals.findIndex((m) => m.id === active.id);
    const to = state.meals.findIndex((m) => m.id === over.id);
    diaryActions.moveMeal(from, to);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <Button variant="ghost" size="icon" aria-label={t("prevDay")} onClick={() => setDate(addDays(date, -1))}>
          <ChevronLeft />
        </Button>
        <button type="button" className="text-center" onClick={() => setDate(today)}>
          <h1 className="text-xl font-semibold">
            {date === today
              ? t("today")
              : format.dateTime(fromDateKey(date), { weekday: "long" }).replace(/^./, (c) => c.toUpperCase())}
          </h1>
          <p className="text-muted-foreground text-sm">
            {format.dateTime(fromDateKey(date), { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </button>
        <Button variant="ghost" size="icon" aria-label={t("nextDay")} onClick={() => setDate(addDays(date, 1))}>
          <ChevronRight />
        </Button>
      </header>

      <DaySummary eaten={eaten} target={target}>
        <DayExtras data={state} entries={dayEntries} targetKcal={target.kcal} />
      </DaySummary>

      <WaterCard data={state} date={date} />

      <SectionLinks />

      {added?.date === date && (
        <div className="bg-muted flex items-center gap-2 rounded-md px-3 py-2 text-sm">
          <p className="min-w-0 flex-1 break-words" role="status">
            {tt("added", { name: added.text })}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              diaryActions.deleteEntries(added.ids);
              setAdded(null);
            }}
          >
            {tt("undo")}
          </Button>
        </div>
      )}

      <PlanCard data={state} date={date} />
      <DayPlanCard data={state} date={date} mealName={mealName} />

      {dayEntries.length === 0 && before.length > 0 && (
        <Button variant="outline" className="w-full" onClick={() => fill(before, null, tt("sameDay"))}>
          <Repeat2 />
          {tt("sameDay")}, {format.number(sumMacros(before).kcal, { maximumFractionDigits: 0 })} {t("kcal")}
        </Button>
      )}

      <Button variant="outline" className="w-full" onClick={() => setSuggesting(true)}>
        <Sparkles />
        {tg("open")}
      </Button>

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
                onTemplates={() =>
                  setTemplates({
                    kind: "meal",
                    mealId: meal.id,
                    title: tt("titleMeal", { meal: mealName(meal) }),
                    entries: dayEntries.filter((e) => e.mealId === meal.id),
                  })
                }
                quickAdd={
                  <QuickAdd
                    before={before.filter((e) => e.mealId === meal.id)}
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
                deleted={
                  deleted?.entry.date === date && deleted.entry.mealId === meal.id ? (
                    <div className="bg-muted mb-2 flex items-center gap-2 rounded-md px-3 py-2 text-sm">
                      <p className="min-w-0 flex-1 break-words" role="status">
                        {t("entryDeleted", { name: deleted.entry.note ?? t("quickEntry") })}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          diaryActions.restoreEntry(deleted);
                          setDeleted(null);
                        }}
                      >
                        {tt("undo")}
                      </Button>
                    </div>
                  ) : null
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
        onClose={() => setPicking(null)}
        title={picking ? ts("title", { meal: mealName(picking.meal) }) : ""}
        withCooked
        amount={(context) => <FoodAmount {...context} onSave={saveEntry} />}
        recipeAmount={(context) => <RecipeAmount {...context} onSave={saveEntry} />}
        onQuickEntry={() => {
          setAddingTo(picking?.meal ?? null);
          setPicking(null);
        }}
      />

      <SuggestDialog
        open={suggesting}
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

type QuickAddProps = {
  /** The same meal the day before. */
  before: DiaryEntry[];
  hasTemplates: boolean;
  onSame: (items: DiaryEntry[]) => void;
  onTemplates: () => void;
};

/** One-tap ways to fill an empty meal. */
function QuickAdd({ before, hasTemplates, onSame, onTemplates }: QuickAddProps) {
  const t = useTranslations("diary");
  const tt = useTranslations("templates");
  const format = useFormatter();
  if (before.length === 0 && !hasTemplates) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {before.length > 0 && (
        <Button variant="outline" size="sm" onClick={() => onSame(before)}>
          <Repeat2 />
          {tt("same")}, {format.number(sumMacros(before).kcal, { maximumFractionDigits: 0 })} {t("kcal")}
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
