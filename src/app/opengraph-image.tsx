import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "AdaptED: One lesson. Every learner. A worksheet adapted for dyslexia, ADHD, auditory processing, and autism.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CANVAS = "#0f1012";
const INK = "#1d1e22";
const YELLOW = "#ffd43b";
const PAPER = "#fbfaf7";

const NEEDS: [string, string][] = [
  ["Dyslexia", "#006697"],
  ["ADHD", "#ab4400"],
  ["Auditory Processing", "#006d4b"],
  ["Autism", "#6f3e9d"],
];

export default async function OpengraphImage() {
  const font = (f: string) => readFile(join(process.cwd(), "assets/fonts", f));
  const [regular, bold] = await Promise.all([font("AtkinsonHyperlegibleNext-Regular.ttf"), font("AtkinsonHyperlegibleNext-Bold.ttf")]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", position: "relative", overflow: "hidden", background: CANVAS, color: "#f4f3ef", fontFamily: "Atkinson" }}>
        <div style={{ marginTop: 56, display: "flex", fontSize: 30, fontWeight: 700 }}>AdaptED</div>
        <div style={{ marginTop: 26, display: "flex", fontSize: 84, letterSpacing: -2.5 }}>One lesson. Every learner.</div>
        <div style={{ marginTop: 14, display: "flex", fontSize: 28, color: "#c6c6c4" }}>Adapt any assignment for the student in front of you.</div>
        {NEEDS.map(([label, color], i) => {
          const o = [-2, -1, 1, 2][i];
          return (
            <div key={label} style={{ position: "absolute", left: 410 + o * 205, top: 330 + Math.abs(o) * 34, width: 380, height: 420, display: "flex", padding: "26px 30px", borderRadius: 14, background: Math.abs(o) === 2 ? "#a5a4a1" : "#cfcecb", color: INK, transform: `rotate(${o * 3.2}deg)` }}>
              <div style={{ display: "flex", alignItems: "flex-start", fontSize: 21, fontWeight: 700, color, marginLeft: o === 1 ? 170 : o === 2 ? 215 : 0, textAlign: "right" }}>{label}</div>
            </div>
          );
        })}
        <div style={{ position: "absolute", left: 390, top: 316, width: 420, height: 420, display: "flex", flexDirection: "column", padding: "30px 36px", borderRadius: 14, background: PAPER, color: INK }}>
          <div style={{ fontSize: 25, fontWeight: 700 }}>Photosynthesis and Ecosystems</div>
          <div style={{ marginTop: 16, fontSize: 19, lineHeight: 1.55 }}>Every living thing needs energy, and for almost every ecosystem on Earth that energy starts with photosynthesis.</div>
          <div style={{ display: "flex", marginTop: 12, padding: "6px 8px", borderRadius: 4, background: YELLOW, fontSize: 19, lineHeight: 1.5 }}>Inside the chloroplasts of leaf cells, the pigment chlorophyll absorbs sunlight; the plant then uses</div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Atkinson", data: regular, weight: 400, style: "normal" },
        { name: "Atkinson", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
}
