# The crumpled worksheet

Makes the pictures in `public/crumple/`: AdaptED's own science sample, crushed into a ball and played backwards. The site uses the second half, from half open to flat. Everything is made here in code; no outside images or models are used.

```bash
uv venv -p 3.13 .venv && uv pip install -p .venv/bin/python bpy==5.2.6 numba scipy pillow
npm run build && npm start -- -p 3100      # the worksheet is photographed from the page itself
node tools/crumple/worksheet.mjs out       # out/worksheet.png
.venv/bin/python tools/crumple/crush.py out    # out/crush.npz, about a minute
.venv/bin/python tools/crumple/render.py out   # out/frames/, about 20 s a picture on 4 cores
.venv/bin/python tools/crumple/pack.py out     # public/crumple/
```

The last picture lands exactly on the live sheet (`.print-page` in `globals.css`): the flat sheet fills 82% of the picture's height. If the sample worksheet or `.print-page` changes, make the pictures again.
