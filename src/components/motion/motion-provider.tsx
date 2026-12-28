"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { useKeepPlace } from "./use-keep-place";

interface MotionContextValue {
  /** Calm mode: no smooth scrolling and no decorative motion. */
  calm: boolean;
  /** The opening isn't pinned: in Calm mode, or on a screen too short to hold it (a phone on its side). */
  flat: boolean;
  setCalm: (v: boolean) => void;
  /** Scrolls an element to just below the sticky nav. */
  scrollToEl: (el: HTMLElement) => void;
}

const SHORT = "(max-height: 540px)";
const NAV_OFFSET = 64;

const MotionContext = createContext<MotionContextValue>({ calm: true, flat: true, setCalm: () => {}, scrollToEl: () => {} });

export function useMotion() {
  return useContext(MotionContext);
}

export function MotionProvider({ children }: { children: React.ReactNode }) {
  // Start calm on the server; the boot script has already set the real value on <html>.
  const [calm, setCalmState] = useState(true);

  useEffect(() => {
    // Sync React state with what the pre-paint boot script decided.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCalmState(document.documentElement.dataset.calm === "true");
  }, []);

  const [short, setShort] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia(SHORT);
    const sync = () => setShort(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const flat = calm || short;
  useKeepPlace();
  // The boot script set this before the first paint; from then on it follows the setting and the screen.
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current) document.documentElement.dataset.flat = String(flat);
    synced.current = true;
  }, [flat]);

  const setCalm = useCallback((v: boolean) => {
    setCalmState(v);
    document.documentElement.dataset.calm = String(v);
    try {
      localStorage.setItem("adapted-calm", String(v));
    } catch {
      /* storage unavailable */
    }
  }, []);

  const scrollToEl = useCallback((el: HTMLElement) => {
    const top = el.getBoundingClientRect().top + window.scrollY - NAV_OFFSET;
    window.scrollTo({ top, behavior: document.documentElement.dataset.calm === "true" ? "auto" : "smooth" });
  }, []);

  return <MotionContext.Provider value={{ calm, flat, setCalm, scrollToEl }}>{children}</MotionContext.Provider>;
}
