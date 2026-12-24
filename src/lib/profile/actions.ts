"use client";

import { PROFILE_ID } from "@/lib/store/data";
import { change } from "@/lib/store/store";
import type { ProfilePatch } from "./types";

export function updateProfile(patch: ProfilePatch): void {
  change({ kind: "profile", op: "put", value: { id: PROFILE_ID, patch } });
}
