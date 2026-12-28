import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import { MotionProvider } from "@/components/motion/motion-provider";
import "./globals.css";

const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-body", display: "swap", adjustFontFallback: false, fallback: ["system-ui", "sans-serif"] });
const description =
  "AdaptED helps teachers turn one assignment into accessible versions for students with dyslexia, ADHD, auditory processing differences, and autism — keeping the learning goals intact and showing exactly what changed and why.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://adapted-fawn.vercel.app"),
  title: "AdaptED — One lesson. Every learner.",
  description,
  openGraph: { title: "AdaptED — One lesson. Every learner.", description, type: "website", siteName: "AdaptED" },
  twitter: { card: "summary_large_image", title: "AdaptED — One lesson. Every learner.", description },
};

export const viewport: Viewport = {
  themeColor: "#0f1012",
};

/** Applies saved calm mode, and the unpinned opening on short screens, before paint (no flash, no motion surprise). */
const bootScript = `(function(){try{var d=document.documentElement;var c=localStorage.getItem('adapted-calm');if(c===null){c=matchMedia('(prefers-reduced-motion: reduce)').matches?'true':'false'}d.dataset.calm=c;d.dataset.flat=String(c==='true'||matchMedia('(max-height: 540px)').matches)}catch(e){}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={body.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body suppressHydrationWarning>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
