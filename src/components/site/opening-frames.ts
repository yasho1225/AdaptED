/** Pictures of one crumpled worksheet being smoothed out, from half open (0) to flat. Rendered by tools/crumple. */
export const FRAMES = 51;

export const frameUrl = (i: number, small = false) => `/crumple/${small ? "s" : "l"}/${String(i).padStart(2, "0")}.webp`;
