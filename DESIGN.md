---
version: 6
name: AdaptED
description: A quiet dark room with paper on the desk. Neutral dark surfaces for what a teacher operates, warm white paper for what a student reads, one accent, highlighter yellow, and one typeface made to be easy to read.

colors:
  canvas: "#0F1012"
  surface: "#17181B"
  surface-2: "#212327"
  surface-3: "#2D3036"
  ink: "#F4F3EF"
  ink-2: "#C6C6C4"
  ink-3: "#9D9EA1"
  yellow: "#FFD43B"
  paper: "#FBFAF7"
  paper-ink: "#1D1E22"

typography:
  family: "Atkinson Hyperlegible Next, 400/500/600/700"

rounded:
  sheet: 14px
  button: 10px
  field: 8px
---

# AdaptED: DESIGN.md

Version 6 (December 2026) makes the opening quieter: daylight on the paper, no glow, a headline beside it, and smaller section type. Version 4 keeps the dark ground and the highlighter yellow, and drops the navy, the slanted "chisel" shapes, and the condensed headline face. The tool has its own page.

## The idea

One worksheet becomes a version for every learner. The site opens on a crumpled worksheet, the one a student gave up on. It lies beside the headline in plain daylight, and scrolling smooths it out. Flat, it becomes the live page: the hard parts are highlighted, then it is dealt into its versions, like a hand of cards, and picking one brings it to the front. The same crumpled sheet closes the page, and it opens again in the workspace while a new version is written.

It follows what the best sites on MotionSites share: one clear subject, very few words, and scrolling that changes the subject instead of sliding boxes in.

Everything a student reads is **paper**. Everything a teacher operates is **dark**. The paper is the brightest thing on any screen, so it is what people look at.

## Colour

- Neutral greys for the ground and surfaces. No hue in the controls.
- **Yellow means two things:** a highlighted barrier, and the one main action on the screen.
- Need colours (sky, apricot, mint, lavender) appear on worksheets and in small tags beside a barrier. They never colour a control.

## Type

Atkinson Hyperlegible Next everywhere, from the Braille Institute. Headlines are weight 500 with tight tracking, up to 5.25rem on the first screen and 3.75rem on the others; controls 600; reading text 400. Nothing under 13px.

## Pages

| Page | What it holds |
| --- | --- |
| `/` | The opening, one sentence on why it matters, the two things to know, the research, one closing action |
| `/studio` | The workspace. Left: the assignment, the student, and a pinned Adapt button. Right: the document. It fills the window on wide screens and is one column on phones |

In the workspace, the right side is never empty: before anything runs it shows the original with its barriers marked, updated as the teacher types. After a change, the button says "Update for …". Results are five tabs: before and after, student view, what changed, teacher notes, all four.

## Motion

- The opening is tied to the scroll and runs both ways. The hand turns when a version is picked (0.8s, transform only).
- Everything else: colour changes under 200ms and a slight press on buttons.
- Calm mode, and the device's reduced-motion setting, skip the opening: the page starts with the headline and the finished hand.

## Rules

- One yellow button per screen.
- Measured numbers come from AdaptED's code. If a number didn't change, say "same as before".
- Say plainly when a version was pre-made, or made without AI, and why.
- No panel inside a panel, no eyebrow labels, no stock photos, no invented proof.
- Touch targets are 44px on phones; WCAG 2.2 AA throughout.
