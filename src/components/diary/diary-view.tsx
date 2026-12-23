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
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddEntryDialog } from "@/components/diary/add-entry-dialog";
import { DaySummary } from "@/components/diary/day-summary";
import { DeleteMealDialog } from "@/components/diary/delete-meal-dialog";
import { MealCard } from "@/components/diary/meal-card";
import { ScanDialog } from "@/components/scanner/scan-dialog";
import { SearchDialog } from "@/components/search/search-dialog";
import { SyncStatus } from "@/components/sync/sync-status";
import { diaryActions } from "@/lib/diary/local-store";
import type { MealSlot } from "@/lib/diary/types";
import { addDays, fromDateKey, toDateKey } from "@/lib/dates";
import { DEFAULT_TARGETS, sumMacros } from "@/lib/nutrition";
import { useAppData } from "@/lib/store/store";

export function DiaryView() {
  const t = useTranslations("diary");
  const format = useFormatter();
  const state = useAppData();
  const [date, setDate] = useState(() => toDateKey(new Date()));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchingFor, setSearchingFor] = useState<MealSlot | null>(null);
  const [addingTo, setAddingTo] = useState<MealSlot | null>(null);
  const [scanningTo, setScanningTo] = useState<MealSlot | null>(null);
  const [deleting, setDeleting] = useState<MealSlot | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const today = toDateKey(new Date());
  const mealName = (m: MealSlot) => m.name ?? (m.key ? t(`meals.${m.key}`) : t("newMealName"));

  if (!state) {
    return <p className="text-muted-foreground py-8 text-center text-sm">{t("loading")}</p>;
  }

  const dayEntries = state.entries.filter((e) => e.date === date);
  const eaten = sumMacros(dayEntries);

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!state || !over || active.id === over.id) return;
    const from = state.meals.findIndex((m) => m.id === active.id);
    const to = state.meals.findIndex((m) => m.id === over.id);
    diaryActions.moveMeal(from, to);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <Button variant="ghost" size="icon" aria-label={t("prevDay")} onClick={() => setDate((d) => addDays(d, -1))}>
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
        <Button variant="ghost" size="icon" aria-label={t("nextDay")} onClick={() => setDate((d) => addDays(d, 1))}>
          <ChevronRight />
        </Button>
      </header>

      <DaySummary eaten={eaten} target={state.targets ?? DEFAULT_TARGETS} />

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
                onAddEntry={() => setSearchingFor(meal)}
                onScan={() => setScanningTo(meal)}
                onDeleteEntry={(id) => diaryActions.deleteEntry(id)}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <Button
        variant="outline"
        className="w-full"
        onClick={() => setEditingId(diaryActions.addMeal(t("newMealName")))}
      >
        <Plus />
        {t("addMeal")}
      </Button>

      <SyncStatus className="text-center" />

      <SearchDialog
        open={searchingFor !== null}
        onOpenChange={(o) => !o && setSearchingFor(null)}
        mealName={searchingFor ? mealName(searchingFor) : ""}
        onSave={(entry) => searchingFor && diaryActions.addEntry({ ...entry, date, mealId: searchingFor.id })}
        onScan={() => {
          setScanningTo(searchingFor);
          setSearchingFor(null);
        }}
        onQuickEntry={() => {
          setAddingTo(searchingFor);
          setSearchingFor(null);
        }}
      />

      <AddEntryDialog
        open={addingTo !== null}
        onOpenChange={(o) => !o && setAddingTo(null)}
        mealName={addingTo ? mealName(addingTo) : ""}
        onSave={(entry) => addingTo && diaryActions.addEntry({ ...entry, date, mealId: addingTo.id })}
      />

      <ScanDialog
        open={scanningTo !== null}
        onOpenChange={(o) => !o && setScanningTo(null)}
        mealName={scanningTo ? mealName(scanningTo) : ""}
        onSave={(entry) => scanningTo && diaryActions.addEntry({ ...entry, date, mealId: scanningTo.id })}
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
