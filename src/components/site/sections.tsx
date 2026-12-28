import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ExternalLink } from "./external-link";
import { Logo } from "./logo";
import { frameUrl } from "./opening-frames";

/** Why it matters, said once, with the source. */
export function Stuck() {
  return (
    <section aria-label="Why it matters" className="py-20 sm:py-32">
      <div className="container-page">
        <p className="t-big max-w-[19ch]">
          7.5 million U.S. students get special education services. <span className="text-ink-3">AdaptED starts with the worksheet you already have.</span>
        </p>
        <p className="mt-6 text-sm text-ink-3">
          That is 15% of public school students.{" "}
          <ExternalLink href="https://nces.ed.gov/programs/coe/indicator/cgg/students-with-disabilities" className="text-ink-2 underline decoration-ink-3 hover:text-ink">
            NCES, 2024
          </ExternalLink>
        </p>
      </div>
    </section>
  );
}

export function CloseCta() {
  return (
    <section aria-labelledby="close-heading" className="closing">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={frameUrl(4)} alt="" width={1000} height={1250} loading="lazy" className="closing-paper" />
      <div className="container-page relative">
        <h2 id="close-heading" className="t-big max-w-[14ch]">
          Open up your next lesson
        </h2>
        <p className="t-lead mt-6 text-ink-2">Free. No account. Nothing kept on our side.</p>
        <Link href="/studio" className="btn btn-brand mt-8 px-6 text-lg">
          Adapt an assignment <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

const FOOTER_LINKS = [
  ["/studio", "Adapt an assignment"],
  ["/#how", "How it works"],
  ["/#research", "Research"],
] as const;

export function Footer() {
  return (
    <footer className="no-print border-t border-rule pt-10 pb-12">
      <div className="container-page">
        <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
          <Link href="/" aria-label="AdaptED home" className="-mx-1 inline-flex min-h-11 items-center px-1">
            <Logo />
          </Link>
          <nav aria-label="Footer">
            <ul className="-mx-3 flex flex-wrap">
              {FOOTER_LINKS.map(([href, text]) => (
                <li key={href}>
                  <Link href={href} className="inline-flex min-h-11 items-center px-3 text-base text-ink-2 transition-colors hover:text-ink">
                    {text}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="mt-8 grid gap-x-10 gap-y-4 text-sm text-ink-3 md:grid-cols-2">
          <p className="max-w-[56ch]">
            Made for the 2026 Congressional App Challenge. AdaptED does not diagnose students or replace IEP or 504 plans, and it can’t promise results. Always check AI-made work before you use it. AI tools helped build this project; see the README.
          </p>
          <p className="max-w-[56ch] md:justify-self-end">
            Works with a keyboard and screen readers (WCAG 2.2 AA). Calm mode turns off motion, and follows your device’s setting. Set in Atkinson Hyperlegible, from the Braille Institute.
          </p>
        </div>
      </div>
    </footer>
  );
}
