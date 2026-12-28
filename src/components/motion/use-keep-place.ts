"use client";

import { useEffect } from "react";

/**
 * Calm mode and turning a phone change how tall the opening is, which would leave the reader somewhere else
 * on the page. This remembers which section is at the top third of the screen and puts it back there.
 */
export function useKeepPlace() {
  useEffect(() => {
    const root = document.documentElement;
    let place: { el: Element; share: number } | null = null;
    let layout = "";
    let raf = 0;
    const now = () => `${window.innerWidth} ${root.dataset.flat}`;
    const line = () => window.innerHeight / 3;

    const note = () => {
      // The page moved because the layout changed, not because it was scrolled.
      if (now() !== layout) return;
      place = null;
      for (const el of document.querySelectorAll("main > section")) {
        const r = el.getBoundingClientRect();
        if (r.top <= line() && r.bottom > line()) place = { el, share: (line() - r.top) / r.height };
      }
    };
    const back = () => {
      if (!place?.el.isConnected || window.scrollY === 0) return;
      const r = place.el.getBoundingClientRect();
      const by = r.top + r.height * place.share - line();
      if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: "instant" });
    };
    const restore = () => {
      if (now() === layout) return;
      cancelAnimationFrame(raf);
      // Now, and again once the browser has made its own correction for what moved.
      back();
      raf = requestAnimationFrame(() => {
        back();
        raf = requestAnimationFrame(() => {
          back();
          layout = now();
          note();
        });
      });
    };
    layout = now();
    note();
    window.addEventListener("scroll", note, { passive: true });
    window.addEventListener("resize", restore);
    const watch = new MutationObserver(restore);
    watch.observe(root, { attributes: true, attributeFilter: ["data-flat"] });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", note);
      window.removeEventListener("resize", restore);
      watch.disconnect();
    };
  }, []);
}
