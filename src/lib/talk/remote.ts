"use client";

import { createClient } from "@/lib/supabase/client";
import type { Offer } from "./offer";

// Messages between the family, a trainer and a client. They live only in the database (the functions of
// supabase/migrations/20261226120000_messages.sql), so they need a connection.

export type Conversation = {
  /** The key in the database. */
  id: string;
  /** Who the others are to the user. */
  kind: "family" | "client" | "trainer";
  /** The trainer or the client. */
  person: Person | null;
  /** Everybody in the family, the user included. */
  people: Person[];
  last: { text: string | null; offer: string | null; photo: boolean; authorId: string; at: string } | null;
  /** At most 100. */
  unread: number;
};

export type Person = { id: string; name: string | null };

export type Message = {
  id: string;
  authorId: string;
  authorName: string | null;
  text: string | null;
  /** Not checked yet, see parseOffer(). */
  offer: unknown;
  photo: MessagePhoto | null;
  /** As the database wrote it: a Date would lose the microseconds. */
  at: string;
  /** Who has used the offer. */
  accepted: Person[];
};

/** Its size in pixels, and the time when the file is deleted. */
export type MessagePhoto = { width: number; height: number; until: string };

export const PAGE = 50; // as in read_messages()
export const MAX_MESSAGE_CHARS = 4000;

/**
 * gone = the family or the agreement with the trainer has ended, not_ready = the migration is not run yet,
 * no_photos = nothing deletes the old photos, so new ones are not taken.
 */
export type TalkProblem = "gone" | "limit" | "not_ready" | "no_photos" | "failed";

export class TalkError extends Error {
  constructor(readonly reason: TalkProblem) {
    super(reason);
  }
}
export const problemOf = (e: unknown): TalkProblem => (e instanceof TalkError ? e.reason : "failed");

const REASONS: Record<string, TalkProblem> = {
  PT404: "gone",
  PT429: "limit",
  PGRST202: "not_ready",
  PT503: "no_photos",
};

export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await createClient().rpc(name, args);
  if (error) throw new TalkError(REASONS[error.code] ?? "failed");
  return data as T;
}

type ConversationRow = {
  conversation: string;
  kind: Conversation["kind"];
  person_id: string | null;
  name: string | null;
  people: Person[] | null;
  last_text: string | null;
  last_offer: string | null;
  /** Missing until the migration with photos is run, like `photo` of a message. */
  last_photo?: boolean;
  last_author: string | null;
  last_at: string | null;
  unread: number;
};

export async function loadConversations(): Promise<Conversation[]> {
  const rows = await call<ConversationRow[]>("conversations");
  return rows.map((r) => ({
    id: r.conversation,
    kind: r.kind,
    person: r.person_id ? { id: r.person_id, name: r.name } : null,
    people: r.people ?? [],
    last:
      r.last_author && r.last_at
        ? {
            text: r.last_text,
            offer: r.last_offer,
            photo: r.last_photo ?? false,
            authorId: r.last_author,
            at: r.last_at,
          }
        : null,
    unread: r.unread,
  }));
}

type MessageRow = {
  id: string;
  author_id: string;
  author_name: string | null;
  text: string | null;
  offer: unknown;
  photo?: MessagePhoto | null;
  created_at: string;
  accepted: Person[];
};

/** Another answer = there is something new, or something was deleted or accepted. */
export const conversationState = (conversation: string) =>
  call<string>("conversation_state", { p_conversation: conversation });

/** The latest ones, or those before `before`. The newest come last. */
export async function loadMessages(conversation: string, before: string | null = null): Promise<Message[]> {
  const rows = await call<MessageRow[]>("read_messages", { p_conversation: conversation, p_before: before });
  return rows
    .map((r) => ({
      id: r.id,
      authorId: r.author_id,
      authorName: r.author_name,
      text: r.text,
      offer: r.offer,
      photo: r.photo ?? null,
      at: r.created_at,
      accepted: r.accepted,
    }))
    .reverse();
}

export type NewMessage = { id: string; conversation: string; text: string; offer?: Offer | null };

/** Sending the same id again is safe. */
export const sendMessage = ({ id, conversation, text, offer = null }: NewMessage) =>
  call<void>("send_message", { p_id: id, p_conversation: conversation, p_text: text, p_offer: offer });

/** For everybody in the conversation. */
export const deleteMessage = (id: string) => call<void>("delete_message", { p_id: id });

export const markRead = (conversation: string, until: string) =>
  call<void>("mark_read", { p_conversation: conversation, p_until: until });

/** The author sees who has used the offer, but not for what. */
export const setAccepted = (id: string, accepted: boolean) =>
  call<void>("accept_offer", { p_id: id, p_accepted: accepted });
