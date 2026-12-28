"use client";

import { useEffect, type RefObject } from "react";
import { FRAMES, frameUrl } from "./opening-frames";

/** Where each part of the opening starts and ends, as a share of the scroll. */
const OPEN = [0.01, 0.46] as const;
/** The sheet is in its place before it is flat, so the space above it doesn't stay empty. */
const MOVE = [0.01, 0.3] as const;
const SWAP = [0.45, 0.52] as const;
const MARK = [0.52, 0.7] as const;
const DEAL = [0.76, 0.97] as const;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const part = (p: number, [a, b]: readonly [number, number]) => clamp((p - a) / (b - a));
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Ties the opening to the scroll: the crumpled worksheet is smoothed out, the live sheet takes the picture's
 * place, its barriers are marked, and the hand is dealt. The pictures load coarse to fine, so the
 * sheet can open before all of them have arrived. Does nothing when the opening is flat (Calm mode, short screens).
 */
export function useOpening(section: RefObject<HTMLElement | null>, canvas: RefObject<HTMLCanvasElement | null>, flat: boolean) {
  useEffect(() => {
    const el = section.current;
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (flat || !el || !cv || !ctx) return;

    const small = window.innerWidth < 640;
    const pictures: (HTMLImageElement | undefined)[] = new Array(FRAMES);
    let raf = 0;
    let shown = -1;
    let at = -1;
    let stopped = false;

    /** The loaded picture closest to the one wanted. */
    const nearest = (i: number) => {
      for (let d = 0; d < FRAMES; d++) {
        if (pictures[i - d]) return i - d;
        if (pictures[i + d]) return i + d;
      }
      return -1;
    };

    const draw = () => {
      raf = 0;
      const track = el.offsetHeight - window.innerHeight;
      const target = clamp(-el.getBoundingClientRect().top / track);
      // Glide to where the scroll is, so a mouse wheel's steps don't show.
      at = at < 0 ? target : at + (target - at) * 0.2;
      if (Math.abs(target - at) < 0.0005) at = target;

      const i = nearest(Math.round(part(at, OPEN) * (FRAMES - 1)));
      if (i >= 0 && i !== shown) {
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.drawImage(pictures[i]!, 0, 0, cv.width, cv.height);
        shown = i;
        el.dataset.drawn = "";
      }
      const s = el.style;
      s.setProperty("--open", part(at, OPEN).toFixed(4));
      s.setProperty("--move", ease(part(at, MOVE)).toFixed(4));
      s.setProperty("--swap", part(at, SWAP).toFixed(4));
      s.setProperty("--marked", part(at, MARK).toFixed(4));
      s.setProperty("--deal", ease(part(at, DEAL)).toFixed(4));
      el.dataset.stage = at < MARK[0] - 0.03 ? "crumpled" : at < DEAL[0] ? "marked" : "dealt";
      if (at !== target) raf = requestAnimationFrame(draw);
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };

    const order: number[] = [];
    for (const step of [8, 4, 2, 1]) for (let i = 0; i < FRAMES; i += step) if (!order.includes(i)) order.push(i);
    order.splice(1, 0, FRAMES - 1);
    const load = async () => {
      while (order.length && !stopped) {
        const i = order.shift()!;
        const img = new Image();
        img.src = frameUrl(i, small);
        try {
          await img.decode();
        } catch {
          continue;
        }
        pictures[i] = img;
        shown = -1;
        queue();
      }
    };
    for (let n = 0; n < 4; n++) void load();

    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    queue();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      el.removeAttribute("style");
      delete el.dataset.stage;
      delete el.dataset.drawn;
    };
  }, [section, canvas, flat]);
}
