"use client";

import { useState } from "react";
import { OfferDialog } from "@/components/talk/offer-dialog";
import { useConversations } from "@/lib/talk/conversations";
import type { Offer } from "@/lib/talk/offer";

/** Offering food from any screen. `dialog` has to be drawn there; `offer` is null when there is nobody to offer to. */
export function useOffering(): { offer: ((offer: Offer) => void) | null; dialog: React.ReactNode } {
  const canOffer = useConversations().length > 0;
  const [offering, setOffering] = useState<Offer | null>(null);
  return {
    offer: canOffer ? setOffering : null,
    dialog: offering && <OfferDialog offer={offering} onClose={() => setOffering(null)} />,
  };
}
