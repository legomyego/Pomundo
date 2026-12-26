"use client";

import { makeJpeg, type Jpeg } from "@/lib/jpeg";
import { createClient } from "@/lib/supabase/client";
import { call, TalkError } from "./remote";

// Photos in a conversation: supabase/migrations/20261226150000_message_photos.sql. The file has the name of its message.

const BUCKET = "message-photos";
const MAX_SIDE = 1280;
const MAX_BYTES = 1024 * 1024; // as in the bucket
const QUALITIES = [0.8, 0.6, 0.4];

const files = () => createClient().storage.from(BUCKET);
const nameOf = (message: string) => `${message}.jpg`;

/** Small enough to send, and without the place where it was taken. */
export async function preparePhoto(file: Blob): Promise<Jpeg> {
  const image = await createImageBitmap(file);
  try {
    const whole = { left: 0, top: 0, width: image.width, height: image.height };
    for (const quality of QUALITIES) {
      const photo = await makeJpeg(image, whole, MAX_SIDE, quality);
      if (photo.blob.size <= MAX_BYTES) return photo;
    }
  } finally {
    image.close();
  }
  throw new Error("The photo is too big");
}

type NewPhoto = { id: string; conversation: string; text: string; photo: Jpeg };

/** Sending the same id again is safe. */
export async function sendPhoto({ id, conversation, text, photo }: NewPhoto): Promise<void> {
  await call<void>("take_photo_ticket", { p_id: id, p_conversation: conversation });
  // Not kept by the browser: a deleted photo must not come back from there.
  const { error } = await files().upload(nameOf(id), photo.blob, { contentType: "image/jpeg", cacheControl: "0" });
  // The file may be there already, from a try whose answer was lost. If it is not, the database refuses the message.
  if (error && !/exists/i.test(error.message)) throw new TalkError("failed");
  await call<void>("send_photo", {
    p_id: id,
    p_conversation: conversation,
    p_width: photo.width,
    p_height: photo.height,
    p_text: text,
  });
}

/** Kept only in memory, until the app is closed. */
const loaded = new Map<string, Promise<Blob>>();

export function loadPhoto(message: string): Promise<Blob> {
  const known = loaded.get(message);
  if (known) return known;
  const loading = files()
    .download(nameOf(message))
    .then(({ data, error }) => {
      if (error) throw error;
      return new Blob([data], { type: "image/jpeg" }); // whatever the sender called it
    });
  loaded.set(message, loading);
  loading.catch(() => loaded.delete(message)); // to try again
  return loading;
}
