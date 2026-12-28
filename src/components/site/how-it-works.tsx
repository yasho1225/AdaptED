import { CheckVisual, StudentVisual } from "./how-visuals";

/** The opening shows what AdaptED finds and makes. These are the two things it leaves to say. */
const PARTS = [
  {
    title: "You choose the help.",
    body: "Pick what the student needs, and turn any kind of help on or off. You never type names or medical details.",
    Visual: StudentVisual,
  },
  {
    title: "AI writes. AdaptED checks.",
    body: "Every question kept, no answers given away. AdaptED counts the questions, choices, and key words itself, and puts back anything missing.",
    Visual: CheckVisual,
  },
];

export function HowItWorks() {
  return (
    <section id="how" aria-label="How it works" className="band py-24 sm:py-36">
      <div className="container-page grid gap-24 sm:gap-36">
        {PARTS.map(({ title, body, Visual }) => (
          <div key={title} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
            <div>
              <h2 className="t-big">{title}</h2>
              <p className="mt-6 max-w-[42ch] text-xl leading-normal text-ink-2">{body}</p>
            </div>
            <div aria-hidden>
              <Visual />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
