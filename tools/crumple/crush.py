"""Usage: python crush.py <outDir>. Crushes a letter-size sheet into a ball and saves every step.

The sheet is a mesh of points that can't stretch, resists bending, keeps the creases it is given, and
can't pass through itself. A shrinking, slightly flattened sphere around it does the crushing.
"""
import sys

import numpy as np
from numba import njit
from scipy.spatial import Delaunay

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
SEED = 11
WIDTH, HEIGHT = 1.0, 1.294  # letter paper
SPACING = 0.0245
FRAMES, STEPS = 84, 42
START_RADIUS, END_RADIUS = 0.83, 0.262

rng = np.random.default_rng(SEED)


def make_sheet():
    """An uneven triangle mesh, so creases don't line up with a grid."""
    rows = np.linspace(0, HEIGHT, int(round(HEIGHT / (SPACING * 0.866))) + 1)
    points = []
    for j, y in enumerate(rows):
        xs = np.linspace(0, WIDTH, int(round(WIDTH / SPACING)) + 1)
        if j % 2:
            xs = np.concatenate([[0], (xs[:-1] + xs[1:]) / 2, [WIDTH]])
        for x in xs:
            dx = 0 if x in (0, WIDTH) else rng.uniform(-0.28, 0.28) * SPACING
            dy = 0 if j in (0, len(rows) - 1) else rng.uniform(-0.28, 0.28) * SPACING
            points.append((x + dx, y + dy))
    points = np.array(points)
    tris = Delaunay(points).simplices
    a, b, c = points[tris[:, 0]], points[tris[:, 1]], points[tris[:, 2]]
    area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    tris, area = tris[abs(area) > 1e-6], area[abs(area) > 1e-6]
    tris[area < 0] = tris[area < 0][:, ::-1]
    return points, tris


def find_edges(tris):
    """Every edge, and for inner edges the two points facing each other across it."""
    facing = {}
    for t in tris:
        for k in range(3):
            i, j = t[k], t[(k + 1) % 3]
            facing.setdefault((min(i, j), max(i, j)), []).append(t[(k + 2) % 3])
    return np.array(list(facing)), np.array([(*e, *f) for e, f in facing.items() if len(f) == 2])


@njit(cache=True)
def hold_lengths(X, edges, length):
    for m in range(len(edges)):
        i, j = edges[m]
        d = X[i] - X[j]
        now = np.sqrt((d * d).sum()) + 1e-12
        push = (now - length[m]) * 0.5 / now
        X[i] -= d * push
        X[j] += d * push


@njit(cache=True)
def resist_bending(X, hinges, rest, flat, stiffness, give, creep):
    """Past `give`, the fold is kept: the resting shape itself moves."""
    for m in range(len(hinges)):
        i, j = hinges[m, 2], hinges[m, 3]
        d = X[i] - X[j]
        now = np.sqrt((d * d).sum()) + 1e-12
        off = now - rest[m]
        if abs(off) > give * flat[m]:
            rest[m] += creep * (off - np.sign(off) * give * flat[m])
            off = now - rest[m]
        push = off * stiffness * 0.5 / now
        X[i] -= d * push
        X[j] += d * push


@njit(cache=True)
def keep_apart(X, V, flat, r, friction):
    """Points closer than r push each other away, found through a grid of cells."""
    n = len(X)
    low = np.array([X[:, 0].min(), X[:, 1].min(), X[:, 2].min()]) - r
    cell = ((X - low) / r).astype(np.int64)
    ny, nz = cell[:, 1].max() + 2, cell[:, 2].max() + 2
    head = -np.ones((cell[:, 0].max() + 2) * ny * nz, np.int64)
    link = -np.ones(n, np.int64)
    for i in range(n):
        home = cell[i, 0] * ny * nz + cell[i, 1] * nz + cell[i, 2]
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                for dz in range(-1, 2):
                    q = home + dx * ny * nz + dy * nz + dz
                    if q < 0 or q >= len(head):
                        continue
                    j = head[q]
                    while j >= 0:
                        d = X[i] - X[j]
                        near2 = (d * d).sum()
                        if near2 < r * r:
                            f = flat[i] - flat[j]
                            least = min(r, 0.95 * np.sqrt((f * f).sum()))
                            near = np.sqrt(near2) + 1e-12
                            if near < least:
                                push = (least - near) * 0.5 / near
                                X[i] += d * push
                                X[j] -= d * push
                                drag = (V[i] - V[j]) * friction * 0.5
                                V[i] -= drag
                                V[j] += drag
                        j = link[j]
        link[i] = head[home]
        head[home] = i


@njit(cache=True)
def squeeze(X, radius, squash):
    for i in range(len(X)):
        p = X[i]
        r = np.sqrt(p[0] ** 2 + p[1] ** 2 + (p[2] / squash) ** 2)
        if r > radius:
            X[i] = p * (radius / r)


def fold_angles(X, hinges):
    def normal(i, j, k):
        n = np.cross(X[j] - X[i], X[k] - X[i])
        return n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12)

    a = normal(hinges[:, 0], hinges[:, 1], hinges[:, 2])
    b = normal(hinges[:, 1], hinges[:, 0], hinges[:, 3])
    return np.arccos(np.clip((a * b).sum(1), -1, 1))


points, tris = make_sheet()
edges, hinges = find_edges(tris)
X = np.c_[points - [WIDTH / 2, HEIGHT / 2], np.zeros(len(points))]
flat = X.copy()
length = np.linalg.norm(X[edges[:, 0]] - X[edges[:, 1]], axis=1)
rest = np.linalg.norm(X[hinges[:, 2]] - X[hinges[:, 3]], axis=1)
rest_flat = rest.copy()
# Broad waves to start from, so the sheet folds in large planes and not in ripples.
for _ in range(7):
    k = rng.normal(size=2)
    k /= np.linalg.norm(k)
    turns = rng.uniform(3, 7)
    X[:, 2] += 0.012 * np.sin((X[:, :2] @ k) * turns + rng.uniform(0, 6))

V = np.zeros_like(X)
creases = np.zeros(len(hinges))
steps = [X.copy()]
for frame in range(FRAMES):
    for step in range(STEPS):
        t = (frame * STEPS + step) / (FRAMES * STEPS)
        done = 1 - (1 - min(1, t / 0.93)) ** 1.6
        radius = START_RADIUS + (END_RADIUS - START_RADIUS) * done
        before = X.copy()
        X += V * 0.985
        for pass_ in range(6):
            squeeze(X, radius, 0.75 + 0.2 * done)
            resist_bending(X, hinges, rest, rest_flat, 0.85, 0.018, 0.2)
            hold_lengths(X, edges, length)
            if pass_ % 2:
                keep_apart(X, V, flat, SPACING * 0.78, 0.5)
        hold_lengths(X, edges, length)
        V = X - before
        speed = np.linalg.norm(V, axis=1, keepdims=True)
        V *= np.minimum(1, 0.004 / (speed + 1e-12))
    creases = np.maximum(creases, fold_angles(X, hinges))
    steps.append(X.copy())

np.savez(f"{OUT}/crush.npz", X=np.array(steps), T=tris, P=points, hi=hinges, hist=creases, W=WIDTH, H=HEIGHT)
