/** Pictures of one worksheet opening, from a tight ball (0) to flat. Rendered by tools/crumple. */
export const FRAMES = 56;

export const frameUrl = (i: number, small = false) => `/crumple/${small ? "s" : "l"}/${String(i).padStart(2, "0")}.webp`;
