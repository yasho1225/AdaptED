"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Menu, Wind, X } from "lucide-react";
import { useMotion } from "@/components/motion/motion-provider";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

const LINKS = [
  ["/#how", "How it works"],
  ["/#research", "Research"],
] as const;

/** Which section is on screen, for the nav's active link. */
function useCurrentSection() {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>("main > section")];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent((e.target as HTMLElement).id || null);
      },
      { rootMargin: "-40% 0px -55% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);
  return current;
}

/** A plain bar: mark, two links, Calm mode, one action. On phones the links move into a menu. */
export function Nav({ workspace = false }: { workspace?: boolean }) {
  const { calm, setCalm } = useMotion();
  const current = useCurrentSection();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // An open menu takes focus, and closes on Escape, on a tap outside, or when the screen widens.
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    const close = (refocus: boolean) => {
      setOpen(false);
      if (refocus) buttonRef.current?.focus();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(true);
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) close(false);
    };
    const wide = window.matchMedia("(min-width: 768px)");
    const onWide = () => wide.matches && close(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    wide.addEventListener("change", onWide);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  const calmToggle = (full: boolean) => (
    <button
      type="button"
      onClick={() => setCalm(!calm)}
      aria-pressed={calm}
      className={cn("btn btn-ghost btn-sm", full ? "w-full justify-start" : "!px-3.5")}
      title="Calm mode turns off smooth scrolling and animations"
    >
      <Wind className={cn("size-4", calm && "text-brand")} aria-hidden />
      <span className={full ? "" : "hidden lg:inline"}>Calm mode</span>
      {!full && <span className="sr-only lg:hidden">Calm mode</span>}
    </button>
  );

  return (
    <header className={cn("no-print sticky top-0 z-50", workspace ? "bg-canvas" : "bg-canvas/80 backdrop-blur-md")}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-4 focus:z-50 focus:bg-ink focus:px-4 focus:py-2 focus:font-bold focus:text-canvas">
        Skip to the content
      </a>
      <div className={cn("flex h-16 items-center justify-between gap-3", workspace ? "border-b border-rule px-4 sm:px-6" : "px-4 sm:px-6 lg:px-[2.8vw]")}>
        <Link href="/" aria-label="AdaptED home" className="-mx-1 inline-flex min-h-11 items-center px-1">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {LINKS.map(([href, label]) => {
            const on = current === href.slice(2);
            return (
              <a
                key={href}
                href={href}
                aria-current={on ? "location" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center px-3.5 text-base transition-colors duration-200",
                  on ? "text-ink" : "text-ink-2 hover:text-ink",
                )}
              >
                {label}
              </a>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <div className="hidden md:block">{calmToggle(false)}</div>
          {!workspace && (
            <Link href="/studio" className="btn btn-primary btn-sm">
              Try it
            </Link>
          )}
          <button
            ref={buttonRef}
            type="button"
            className="btn btn-ghost btn-sm !px-3 md:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            <span className="sr-only">Menu</span>
          </button>
        </div>
      </div>
      {open && (
        <div ref={menuRef} id="mobile-menu" className="absolute inset-x-0 top-full animate-[menu-in_200ms_var(--ease-out)] bg-surface pb-6 md:hidden">
          <nav aria-label="Main" className="container-page flex flex-col pt-2">
            {LINKS.map(([href, label]) => (
              <a key={href} href={href} onClick={() => setOpen(false)} aria-current={current === href.slice(2) ? "location" : undefined} className="flex min-h-14 items-center text-xl text-ink aria-[current=location]:text-brand">
                {label}
              </a>
            ))}
            <div className="mt-4">{calmToggle(true)}</div>
          </nav>
        </div>
      )}
    </header>
  );
}
