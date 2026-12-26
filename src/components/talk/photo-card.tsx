"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ImageOff, RotateCw } from "lucide-react";
import { AppDialog } from "@/components/layout/app-dialog";
import { ActionsMenu, DeleteItem } from "@/components/talk/actions-menu";
import { Button } from "@/components/ui/button";
import { loadPhoto } from "@/lib/talk/photo";
import type { Message, MessagePhoto } from "@/lib/talk/remote";

type Props = { message: Message; photo: MessagePhoto; author: string; mine: boolean; onDelete: () => void };

/** A photo in a conversation. After a week only the words stay. */
export function PhotoCard({ message, photo, author, mine, onDelete }: Props) {
  const t = useTranslations("talk");
  const format = useFormatter();
  // Looked at once: a photo that expires while it is on the screen may stay there.
  const [expired] = useState(() => Date.parse(photo.until) <= Date.now());
  return (
    <article className="bg-card grid min-w-0 gap-2 rounded-2xl border p-2 text-sm" aria-label={t("photo")}>
      {!expired && <Photo message={message.id} photo={photo} author={author} />}
      <div className="flex items-start gap-2 px-1">
        <div className="min-w-0 flex-1">
          {message.text && <p className="break-words whitespace-pre-wrap">{message.text}</p>}
          <p className="text-muted-foreground text-xs">
            {expired
              ? t("photoExpired")
              : t("photoUntil", { date: format.dateTime(new Date(photo.until), { day: "numeric", month: "long" }) })}
          </p>
        </div>
        {mine && (
          <ActionsMenu>
            <DeleteItem onDelete={onDelete} />
          </ActionsMenu>
        )}
      </div>
    </article>
  );
}

/** Loaded only when it comes near the screen. */
function Photo({ message, photo, author }: { message: string; photo: MessagePhoto; author: string }) {
  const t = useTranslations("talk");
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), {
      rootMargin: "400px",
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const load = useCallback(() => {
    let made: string | null = null;
    let stopped = false;
    loadPhoto(message).then(
      (blob) => {
        if (stopped) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => !stopped && setFailed(true),
    );
    return () => {
      stopped = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [message]);
  useEffect(() => (near && !failed ? load() : undefined), [near, failed, load]);

  const image = (className: string) => (
    // A file from the memory of the page: there is nothing for next/image to make smaller.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url!} alt={t("photoFrom", { name: author })} className={className} onError={() => setFailed(true)} />
  );
  return (
    <div
      ref={box}
      className="bg-muted text-muted-foreground grid max-h-80 w-full place-items-center overflow-hidden rounded-xl"
      style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
    >
      {failed ? (
        <div className="grid justify-items-center gap-2 p-3 text-center">
          <ImageOff className="size-5" aria-hidden />
          <p>{t("photoFailed")}</p>
          <Button variant="outline" size="sm" onClick={() => setFailed(false)}>
            <RotateCw />
            {t("photoAgain")}
          </Button>
        </div>
      ) : url ? (
        <button
          type="button"
          className="focus-visible:ring-ring/50 size-full outline-none focus-visible:ring-[3px]"
          aria-label={t("photoOpen")}
          onClick={() => setOpen(true)}
        >
          {image("size-full object-cover")}
        </button>
      ) : (
        <p className="animate-pulse">{t("photoLoading")}</p>
      )}
      <AppDialog
        open={open && url !== null}
        onClose={() => setOpen(false)}
        title={t("photoFrom", { name: author })}
        noFocus
      >
        {image("max-h-[calc(100dvh-9rem)] w-full rounded-md object-contain")}
      </AppDialog>
    </div>
  );
}
