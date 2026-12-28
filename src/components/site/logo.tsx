import { cn } from "@/lib/utils";

/** The mark: a worksheet's lines with one highlighted (same drawing as the favicon). */
export function Logomark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="8" className="fill-surface-3" />
      <rect x="7" y="8" width="18" height="3" className="fill-ink" />
      <rect x="5" y="13" width="22" height="6" rx="1.5" className="fill-yellow" />
      <rect x="8.5" y="14.5" width="12" height="3" className="fill-on-brand" />
      <rect x="7" y="21.5" width="11" height="3" className="fill-ink" />
    </svg>
  );
}

/** Mark plus wordmark. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Logomark />
      <span className="text-[1.375rem] leading-none font-bold tracking-[-0.02em]">
        AdaptED
      </span>
    </span>
  );
}
