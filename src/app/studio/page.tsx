import type { Metadata } from "next";
import { Nav } from "@/components/site/nav";
import { Studio } from "@/components/studio/studio";
import { NEED_IDS, type NeedId } from "@/lib/adapt/types";

export const metadata: Metadata = {
  title: "Adapt an assignment · AdaptED",
  description: "Paste, upload, or create an assignment, pick what your student needs, and get a version they can use.",
};

/** The workspace. /studio?need=adhd opens the science sample already adapted for that need. */
export default async function StudioPage({ searchParams }: PageProps<"/studio">) {
  const { need } = await searchParams;
  const initial = NEED_IDS.find((n) => n === need) as NeedId | undefined;
  return (
    <>
      <Nav workspace />
      <main id="main">
        <Studio key={initial ?? "new"} initialNeed={initial} />
      </main>
    </>
  );
}
