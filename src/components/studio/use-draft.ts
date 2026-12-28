"use client";

import { useEffect, useRef } from "react";
import type { AdaptResult, LearnerProfile } from "@/lib/adapt/types";

const KEY = "adapted-draft-1";

export interface Draft {
  source: string;
  profile: LearnerProfile;
  ran: { source: string; profile: LearnerProfile } | null;
  result: AdaptResult | null;
}

/**
 * Keeps the teacher's work in this browser tab, so a reload or a visit to the home page doesn't lose it.
 * It is gone when the tab closes, and nothing is sent anywhere. While `visiting` a sample from the home page,
 * the teacher's own draft is neither shown nor written over.
 */
export function useDraft(draft: Draft, visiting: boolean, restore: (d: Draft) => void, otherwise: () => void) {
  const ready = useRef(false);
  const first = useRef({ visiting, restore, otherwise });

  useEffect(() => {
    // After the first paint, because the server's page can't know what is stored here.
    const id = setTimeout(() => {
      const { visiting, restore, otherwise } = first.current;
      ready.current = true;
      const saved = read();
      // "Open this version" on the home page asks for that version, not for whatever was open before.
      if (saved && !visiting) restore(saved);
      else otherwise();
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const { source, profile, ran, result } = draft;
  useEffect(() => {
    if (!ready.current || visiting) return;
    const id = setTimeout(() => {
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ source, profile, ran, result }));
      } catch {
        /* storage is off or full: the page works the same, it just won't be there after a reload */
      }
    }, 250);
    return () => clearTimeout(id);
  }, [visiting, source, profile, ran, result]);
}

function read(): Draft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Draft | null;
    return d && typeof d.source === "string" && Array.isArray(d.profile?.needs) && Array.isArray(d.profile.supports) ? d : null;
  } catch {
    return null;
  }
}
