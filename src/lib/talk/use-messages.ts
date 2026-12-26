"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { refreshConversations } from "./conversations";
import { conversationState, loadMessages, markRead, PAGE, problemOf, type Message, type TalkProblem } from "./remote";

const INTERVAL_MS = 5_000;

type State = { messages: Message[]; hasMore: boolean };

/** What has not changed stays the same object, so that nothing is worked out again for it. */
function keepSame(old: Message[], page: Message[]): Message[] {
  const known = new Map(old.map((m) => [m.id, m]));
  const changing = (m: Message) => JSON.stringify([m.authorName, m.accepted]);
  return page.map((m) => {
    const before = known.get(m.id);
    return before && changing(before) === changing(m) ? before : m;
  });
}

/** The fresh page takes the place of what it covers: a message may have been deleted or an offer used since. */
function merge(old: State | null, loaded: Message[]): State {
  const page = keepSame(old?.messages ?? [], loaded);
  const full = page.length === PAGE;
  if (!old || !full) return { messages: page, hasMore: full };
  const covered = old.messages.findIndex((m) => m.id === page[0].id);
  // Not found: there was more news than one page, and what is between is not known.
  return covered < 0
    ? { messages: page, hasMore: true }
    : { messages: [...old.messages.slice(0, covered), ...page], hasMore: old.hasMore };
}

/** Notifications about what is on the screen now. The tag is set by supabase/functions/reminders. */
async function closeNotifications(conversation: string) {
  const registration = await navigator.serviceWorker?.getRegistration();
  const shown = (await registration?.getNotifications?.({ tag: conversation })) ?? [];
  shown.forEach((n) => n.close());
}

/** One conversation. While it is on the screen, it is asked for again every few seconds and counts as read. */
export function useMessages(conversation: string) {
  const [state, setState] = useState<State | null>(null);
  const [problem, setProblem] = useState<TalkProblem | null>(null);
  /** The time of the last message that was marked. */
  const read = useRef("");
  /** What the database said about the messages on the screen. */
  const known = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      // Asked before the messages: what comes in between only makes the next answer differ.
      const now = await conversationState(conversation);
      setProblem(null);
      if (now === known.current) return;
      const page = await loadMessages(conversation);
      setState((old) => merge(old, page));
      const last = page.at(-1);
      if (last && last.at !== read.current) {
        await markRead(conversation, last.at);
        read.current = last.at;
      }
      known.current = now;
      void refreshConversations();
      void closeNotifications(conversation).catch(() => {});
    } catch (e) {
      setProblem(problemOf(e));
    }
  }, [conversation]);

  // The list still has it: it was asked for up to a minute ago.
  useEffect(() => {
    if (problem === "gone") void refreshConversations();
  }, [problem]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    // The next question waits for the answer to this one.
    async function run() {
      clearTimeout(timer);
      if (document.visibilityState === "visible") await refresh();
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(run, INTERVAL_MS);
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };
    void run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  async function loadOlder() {
    const first = state?.messages[0];
    if (!first) return;
    try {
      const page = await loadMessages(conversation, first.at);
      setState((s) => s && { messages: [...page, ...s.messages], hasMore: page.length === PAGE });
    } catch (e) {
      setProblem(problemOf(e));
    }
  }

  return { messages: state?.messages ?? null, hasMore: state?.hasMore ?? false, problem, refresh, loadOlder };
}
