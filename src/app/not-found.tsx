import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Nav } from "@/components/site/nav";

export const metadata: Metadata = { title: "Page not found · AdaptED" };

export default function NotFound() {
  return (
    <>
      <Nav />
      <main id="main" className="mx-auto grid min-h-[calc(100svh-4rem)] max-w-[76rem] content-center px-5 py-16 sm:px-8">
        <h1 className="t-display">This page isn’t here.</h1>
        <p className="t-lead mt-5 max-w-[34ch] text-ink-2">The address may have a typing mistake, or the page has moved.</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/studio" className="btn btn-brand px-6 text-lg">
            Adapt an assignment <ArrowRight className="size-4 shrink-0" aria-hidden />
          </Link>
          <Link href="/" className="btn btn-ghost px-6 text-lg">
            Go to the home page
          </Link>
        </div>
      </main>
    </>
  );
}
