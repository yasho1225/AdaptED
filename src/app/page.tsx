import { Hero } from "@/components/site/hero";
import { HowItWorks } from "@/components/site/how-it-works";
import { Nav } from "@/components/site/nav";
import { Research } from "@/components/site/research";
import { CloseCta, Footer, Stuck } from "@/components/site/sections";

export default function Home() {
  return (
    <>
      <Nav />
      <main id="main">
        <Hero />
        <Stuck />
        <HowItWorks />
        <Research />
        <CloseCta />
      </main>
      <Footer />
    </>
  );
}
