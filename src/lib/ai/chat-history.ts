"use client";

import { readJson, writeJson } from "@/lib/browser-store";
import type { ChatContext } from "./context";
import { toBlock, type Proposal } from "./proposal";
import { MAX_TURNS, type ChatTurn } from "./types";

/** A question with its answer. */
export type Exchange = {
  id: string;
  question: string;
  answer: string;
  proposal: Proposal | null;
  /** Entries written from the proposal. null = the button has not been pressed. */
  addedIds: string[] | null;
};

// The talk stays in this browser. It is not saved to the database.
const STORAGE_KEY = "pomona:chat:v1";
const MAX_SAVED = 30;

type Saved = { ownerId: string | null; exchanges: Exchange[] };

/** Somebody else's talk is not shown. */
export function loadExchanges(ownerId: string | null): Exchange[] {
  const saved = readJson<Saved>(STORAGE_KEY);
  return saved?.ownerId === ownerId && Array.isArray(saved.exchanges) ? saved.exchanges : [];
}

export function saveExchanges(ownerId: string | null, exchanges: Exchange[]) {
  writeJson(STORAGE_KEY, { ownerId, exchanges: exchanges.slice(-MAX_SAVED) } satisfies Saved);
}

/** The end of the talk and the new question. */
export function toTurns(exchanges: Exchange[], question: string, context: ChatContext): ChatTurn[] {
  return [
    ...exchanges.slice(-Math.floor((MAX_TURNS - 1) / 2)).flatMap((e): ChatTurn[] => [
      { role: "user", content: e.question },
      {
        role: "assistant",
        content: (e.answer + (e.proposal ? toBlock(e.proposal, context) : "")).slice(0, 8000) || "…",
      },
    ]),
    { role: "user", content: question },
  ];
}
