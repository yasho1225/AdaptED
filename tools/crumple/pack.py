"""Usage: python pack.py <outDir>. Writes the pictures the site serves: large, small, and the workspace's strip."""
import os
import sys

import numpy as np
from PIL import Image

from frames import COUNT, WANTED

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
SITE = os.path.join(os.path.dirname(__file__), "../../public/crumple")
STRIP = 14
PAPER = np.array([0xFB, 0xFA, 0xF7])  # --sheet in globals.css


def frame(step):
    """The last third brightens to the live sheet's own white, so the change from picture to page doesn't show."""
    picture = Image.open(f"{OUT}/frames/{step:03d}.png").convert("RGBA")
    t = min(1, max(0, (step / WANTED[-1] - 0.62) / 0.36))
    pixels = np.asarray(picture).astype(np.float32)
    pixels[..., :3] *= 1 + (PAPER / FLAT - 1) * t * t * (3 - 2 * t)
    return Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8), "RGBA")


flat = np.asarray(Image.open(f"{OUT}/frames/{WANTED[-1]:03d}.png").convert("RGBA"))
FLAT = np.percentile(flat[flat[..., 3] > 250][:, :3], 60, axis=0)

for name, width, quality in (("l", 1000, 76), ("s", 640, 72)):
    os.makedirs(f"{SITE}/{name}", exist_ok=True)
    for i, step in enumerate(WANTED):
        frame(step).resize((width, width * 5 // 4), Image.LANCZOS).save(f"{SITE}/{name}/{i:02d}.webp", quality=quality, alpha_quality=85, method=4)

strip = Image.new("RGBA", (STRIP * 440, 550))
for i in range(STRIP):
    picture = frame(WANTED[round(i * (COUNT - 1) / (STRIP - 1))])
    strip.paste(picture.resize((440, 550), Image.LANCZOS), (i * 440, 0))
strip.save(f"{SITE}/loader.webp", quality=70, alpha_quality=80, method=5)
