"use client";

import { callDatabase } from "@/lib/household/actions";
import type { Macros } from "@/lib/nutrition";
import { PLAN_COLUMNS, rowToPlanItem, type PlanRow } from "@/lib/store/remote";
import { createClient } from "@/lib/supabase/client";
import type { Client, PlanItem } from "./types";

// The trainer's side. It works with other people's data, so it is not kept in the browser and needs a connection.

type PersonRow = {
  user_id: string;
  name: string | null;
  is_client: boolean;
  meals: string[] | null;
  kcal_target: number | null;
  protein_target_g: number | null;
  fat_target_g: number | null;
  carbs_target_g: number | null;
};

function toTargets(p: PersonRow): Macros | null {
  const { kcal_target: kcal, protein_target_g: protein, fat_target_g: fat, carbs_target_g: carbs } = p;
  return kcal !== null && protein !== null && fat !== null && carbs !== null ? { kcal, protein, fat, carbs } : null;
}

export type TrainerPeople = { clients: Client[]; trainers: Pick<Client, "id" | "name">[] };

export async function loadPeople(): Promise<TrainerPeople> {
  const rows = await callDatabase<PersonRow[]>("trainer_people");
  return {
    clients: rows
      .filter((p) => p.is_client)
      .map((p) => ({ id: p.user_id, name: p.name, targets: toTargets(p), meals: p.meals ?? [] })),
    trainers: rows.filter((p) => !p.is_client).map((p) => ({ id: p.user_id, name: p.name })),
  };
}

export const acceptTrainer = (code: string) => callDatabase<void>("accept_trainer", { p_code: code });

async function currentUserId(): Promise<string> {
  const { data } = await createClient().auth.getSession();
  if (!data.session) throw new Error("Signed out");
  return data.session.user.id;
}

/** Ends the agreement from either side. The plans go away with it. */
export async function endAgreement(personId: string, role: "client" | "trainer"): Promise<void> {
  const me = await currentUserId();
  const [trainer, client] = role === "client" ? [me, personId] : [personId, me];
  const { error } = await createClient()
    .from("trainer_clients")
    .delete()
    .match({ trainer_id: trainer, client_id: client });
  if (error) throw error;
}

export type ClientDay = { plan: PlanItem[]; eaten: Macros | null };

export async function loadClientDay(clientId: string, date: string): Promise<ClientDay> {
  const me = await currentUserId();
  const [plan, days] = await Promise.all([
    createClient()
      .from("plan_items")
      .select(PLAN_COLUMNS)
      .match({ trainer_id: me, client_id: clientId, plan_date: date })
      .order("position")
      .order("created_at")
      .overrideTypes<PlanRow[], { merge: false }>(),
    callDatabase<Macros[]>("client_days", { p_client: clientId, p_from: date, p_to: date }),
  ]);
  if (plan.error) throw plan.error;
  return { plan: plan.data.map(rowToPlanItem), eaten: days[0] ?? null };
}

export type PlanInput = Omit<PlanItem, "id" | "eaten" | "createdAt">;

export async function addPlanItems(clientId: string, items: PlanInput[]): Promise<void> {
  const rows = items.map((i) => ({
    client_id: clientId,
    plan_date: i.date,
    meal: i.meal,
    name: i.name,
    food_id: i.foodId,
    recipe_id: i.recipeId,
    grams: i.grams,
    state: i.state,
    kcal: i.kcal,
    protein: i.protein,
    fat: i.fat,
    carbs: i.carbs,
  }));
  const { error } = await createClient().from("plan_items").insert(rows);
  if (error) throw error;
}

export async function deletePlanItem(id: string): Promise<void> {
  const { error } = await createClient().from("plan_items").delete().eq("id", id);
  if (error) throw error;
}
