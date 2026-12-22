"""Forge art: ore, the seven benches, the castings and their gem slots.

Called by facetfall_assets.py; run on its own it only rebuilds the forge files:

  ores.png                 raw lumps, 32x32 cells: one row per metal, one column per shape
  castings.png             ingot + jewellery, 32x32 cells: one row per metal, one column per item
  mortar, pestle, sieve, tray, pan, magnet, cell, furnace, bellows_*, crucible, mould
  m_<method>.png           the three separation methods as 32x32 icons
  i_<step>.png             16x16 icons of the Forge tab and its steps
  bg_/bgm_mill, furnace    two scenes, desktop and phone
  src/generated/metals.ts  ore masks, metal colours and gem slot positions for the rules and the UI
"""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from core import hx, P, grid, quant, voronoi, vnoise, fbm, rgba, paste, save, Sketch
import items as T
from items import METAL, L3, torus
from tools import WOOD, STEEL, hammer
from scenes import Scene, ROCK, WOODR, GROUND, STONEW, STEEL as STEELR
from scenes4 import bricks, plank, bench4, torch_s, lamp_sprite

ROOT = os.path.dirname(HERE)
DST = os.path.join(ROOT, 'public', 'assets')
METALS_TS = os.path.join(ROOT, 'src', 'generated', 'metals.ts')


def outline(arr, col='#07050c'):
    """core.outline without its wrap-around: art here may touch the edge of its frame."""
    a = arr[..., 3] > 0
    pad = np.pad(a, 1)
    nb = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    edge = ~a & nb
    out = arr.copy()
    out[edge, :3] = hx(col); out[edge, 3] = 255
    return out


def drawn(sk, col='#07050c'):
    return outline(sk.render(None), col)


METALS = ['copper', 'iron', 'cobalt', 'silver', 'platinum', 'gold']
# six tones, darkest first; gold, silver and copper come from the handoff
METAL.update({
    'iron':     ['#0e0b0d', '#2b2628', '#4b4446', '#6f6769', '#9b9395', '#d0c9c9'],
    'cobalt':   ['#090d22', '#1d2a5a', '#36508e', '#5f80c0', '#9ab8e8', '#e6f0ff'],
    'platinum': ['#10191c', '#30454b', '#5f828b', '#9bbec5', '#d3ecee', '#ffffff'],
})
# the rock each metal is found in (7 tones), and the colours of the metal as it shows in the ore
HOST = {
    'copper':   ['#100f0c', '#26271f', '#3b4034', '#535a48', '#6e755e', '#8f9479', '#b5b89c'],
    'iron':     ['#140b09', '#2f1a16', '#4a2a22', '#673d31', '#855442', '#a67058', '#c99676'],
    'cobalt':   ['#0b0c12', '#1c1f2b', '#2f3444', '#454c5f', '#5f677c', '#80889c', '#a9b0c0'],
    'silver':   ['#121114', '#2a282e', '#423f48', '#5d5963', '#7a757f', '#9b959e', '#c2bcc2'],
    'platinum': ['#09090b', '#17171b', '#26262c', '#38383f', '#4d4d55', '#686870', '#8b8b92'],
    'gold':     ['#1a1614', '#3d3632', '#625852', '#897d74', '#ada095', '#cfc4b8', '#efe8de'],
}
VEIN = {
    'copper':   ['#0f5a48', '#1f9a78', '#58d8ae', '#f0965a'],
    'iron':     ['#5a1408', '#a83418', '#de6a3a', '#ffb48a'],
    'cobalt':   ['#1c2f8a', '#3f63d6', '#86a8ff', '#f08cc8'],
    'silver':   ['#7c7c92', '#b4b4c8', '#e6e6f0', '#ffffff'],
    'platinum': ['#5f828b', '#9bbec5', '#d3ecee', '#ffffff'],
    'gold':     ['#a8680e', '#e0a21c', '#f8d25a', '#fff6cc'],
}
ORE_SHAPES = 3
ITEMS = ['ingot', 'charm', 'band', 'ring', 'earrings', 'pendant', 'trilogy', 'brooch',
         'chain', 'bracelet', 'necklace', 'armband', 'crown']


# ------------------------------------------------------------------ ore

def lump_mask(k):
    """An angular lump: a many-sided polygon, different per shape."""
    rng = np.random.default_rng(40 + k)
    yy, xx = grid(32, 32)
    c = 15.5
    n = 9
    r = None
    for i in range(n):
        a = i / n * 2 * math.pi + rng.uniform(-0.22, 0.22)
        d = rng.uniform(12.6, 15.2) * (0.9 if abs(math.sin(a)) > 0.7 else 1.0)
        v = ((xx - c) * math.cos(a) + (yy - c) * math.sin(a)) / d
        r = v if r is None else np.maximum(r, v)
    return r <= 1


def lump(metal, k):
    ramp = HOST[metal]
    m = lump_mask(k)
    d1, d2, own, sp = voronoi(32, 32, 13, 60 + k)
    rng = np.random.default_rng(70 + k)
    nrm = rng.normal(size=(13, 3)); nrm[:, 2] = abs(nrm[:, 2]) + 0.7
    # facets lean the way they face, so the lump reads as solid
    nrm[:, 0] = nrm[:, 0] * 0.35 + (sp[:, 0] - 15.5) / 11
    nrm[:, 1] = nrm[:, 1] * 0.35 + (sp[:, 1] - 15.5) / 11
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    b = (nrm @ L3)[own]
    v = 0.36 + b * 0.52 + (vnoise(32, 32, 2.5, 2.5, 80 + k) - 0.5) * 0.16
    v = np.where((d2 - d1) < 0.9, v - 0.14, v)
    tone = np.clip((v * 7).astype(int), 1, 6)
    return outline(rgba(P(ramp)[tone], m), ramp[0])


def ores():
    a = np.zeros((32 * len(METALS), 32 * ORE_SHAPES, 4), np.uint8)
    for i, m in enumerate(METALS):
        for k in range(ORE_SHAPES):
            a[i * 32:(i + 1) * 32, k * 32:(k + 1) * 32] = lump(m, k)
    return a


# ------------------------------------------------------------------ castings
# Gem slots: centre pixel and diameter in the 32x32 sprite. An empty slot is a dark
# hole with a rim; the game draws the player's own gem into it.

SLOTS = {k: [] for k in ITEMS}
SLOTS.update({
    'ring': [(16, 9, 11)],
    'earrings': [(8, 21, 10), (24, 21, 10)],
    'pendant': [(16, 21, 12)],
    'trilogy': [(16, 10, 9), (8, 13, 7), (24, 13, 7)],
    'brooch': [(16, 16, 12)],
    'bracelet': [(16, 24, 7), (8, 21, 7), (24, 21, 7)],
    'necklace': [(16, 24, 9), (8, 19, 7), (24, 19, 7)],
    'armband': [(16, 20, 9), (7, 17, 6), (25, 17, 6)],
    'crown': [(16, 18, 7), (8, 20, 6), (24, 20, 6)],
})


def hole(a, x, y, d, pal):
    """Rim plus an empty seat of diameter d around pixel (x, y)."""
    yy, xx = grid(32, 32)
    o = 0.0 if d % 2 else -0.5
    r = np.hypot(xx - x - o, yy - y - o)
    rim = (r <= d / 2 + 1.1)
    lit = ((xx - x) + (yy - y)) < 0
    a[rim & lit, :3] = hx(pal[4]); a[rim & ~lit, :3] = hx(pal[2]); a[rim, 3] = 255
    seat = r <= d / 2
    a[seat, :3] = hx(pal[0])
    # the light reaches the far wall of the seat, so it reads as hollow
    a[seat & (np.hypot(xx - x - o + d * 0.16, yy - y - o + d * 0.16) > d * 0.44), :3] = hx(pal[1])
    if d >= 9: a[seat & (np.hypot(xx - x - o + d * 0.22, yy - y - o + d * 0.22) > d * 0.6), :3] = hx(pal[2])


def links(a, pts, pal, every=2):
    """Chain links along a list of points."""
    for i, (x, y) in enumerate(pts):
        x, y = int(round(x)), int(round(y))
        for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
            if 0 <= y + dy < 32 and 0 <= x + dx < 32:
                a[y + dy, x + dx, :3] = hx(pal[(4 if dx + dy == 0 else 3) if i % every == 0 else 2])
                a[y + dy, x + dx, 3] = 255


def arc(cx, cy, rx, ry, a0, a1, n):
    return [(cx + math.cos(t) * rx, cy + math.sin(t) * ry) for t in np.linspace(math.radians(a0), math.radians(a1), n)]


def casting(item, metal):
    pal = METAL[metal]
    a = np.zeros((32, 32, 4), np.uint8)
    if item == 'ingot':
        return T.ingot(32, metal)
    if item == 'band':
        return T.band(32, metal)
    if item == 'chain':
        links(a, arc(15, 4, 12, 23, 180, 0, 26), pal)
        links(a, arc(15, 4, 7, 15, 180, 0, 17), pal)
        a = outline(a, pal[0])
        clasp = outline(torus(32, 16, 27.5, 3, 3, 1.4, 1.4, pal), pal[0])
        paste(a, clasp, 0, 0)
        return a
    if item == 'charm':
        sk = Sketch(32)
        star = []
        for i in range(10):
            t = math.radians(-90 + i * 36); r = 10.5 if i % 2 == 0 else 5.2
            star.append((16 + math.cos(t) * r, 19.5 + math.sin(t) * r))
        sk.poly(star, pal[3])
        sk.poly([star[0], star[1], (16, 19.5), star[9]], pal[5])
        sk.poly([star[9], star[8], (16, 19.5)], pal[4])
        sk.poly([star[3], star[4], (16, 19.5)], pal[2]); sk.poly([star[4], star[5], (16, 19.5)], pal[2])
        a = drawn(sk, pal[0])
        bail = outline(torus(32, 16, 6, 3.6, 3.6, 1.8, 1.8, pal), pal[0])
        out = np.zeros_like(a); paste(out, bail, 0, 0); paste(out, a, 0, 0)
        return out
    if item == 'ring' or item == 'trilogy':
        a = outline(torus(32, 16, 21, 12, 8.6, 8.6, 5.4, pal), pal[0])
        if item == 'trilogy':
            for s in (SLOTS[item][1], SLOTS[item][2], SLOTS[item][0]):
                h_ = np.zeros_like(a); hole(h_, *s, pal); paste(a, outline(h_, pal[0]), 0, 0)
            return a
    elif item == 'earrings':
        for cx in (8, 24):
            paste(a, outline(torus(32, cx, 6, 4.2, 4.2, 2.4, 2.4, pal), pal[0]), 0, 0)
            for y in (11, 12, 13, 14):
                a[y, cx - 1:cx + 2, :3] = hx(pal[0]); a[y, cx - 1:cx + 2, 3] = 255
                a[y, cx, :3] = hx(pal[4 if y % 2 else 2])
    elif item == 'pendant':
        links(a, [(15 - 13 + t * 12, t * 11) for t in np.linspace(0, 1, 13)], pal)
        links(a, [(15 + 13 - t * 12, t * 11) for t in np.linspace(0, 1, 13)], pal)
        a = outline(a, pal[0])
        yy, xx = grid(32, 32)
        d = np.hypot(xx - 15.5, yy - 20.5)
        plate = np.zeros_like(a)
        pm = d <= 9.3
        plate[pm, :3] = P(pal)[np.where((xx + yy)[pm] < 34, 4, 2)]; plate[pm, 3] = 255
        paste(a, outline(plate, pal[0]), 0, 0)
    elif item == 'brooch':
        a = torus(32, 15.5, 15.5, 14.6, 13, 9, 8, pal)
        yy, xx = grid(32, 32)
        t = np.arctan2(yy - 15.5, xx - 15.5)
        bead = (np.sin(t * 12) > 0.35) & (a[..., 3] > 0) & (np.hypot((xx - 15.5) / 14.6, (yy - 15.5) / 13) > 0.84)
        a[bead, :3] = hx(pal[5])
        fill = np.hypot((xx - 15.5) / 10, (yy - 15.5) / 9) <= 1
        a[fill, :3] = hx(pal[2]); a[fill, 3] = 255
        a = outline(a, pal[0])
    elif item == 'bracelet':
        links(a, arc(15, 14, 13, 10, 0, 360, 44)[:-1], pal)
        a = outline(a, pal[0])
    elif item == 'necklace':
        links(a, arc(15, 2, 13, 17, 180, 0, 34), pal)
        a = outline(a, pal[0])
        for x, y in ((8, 14), (24, 14), (16, 18)):
            a[y, x, :3] = hx(pal[4]); a[y, x, 3] = 255
    elif item == 'armband':
        yy, xx = grid(32, 32)
        # a wide cuff seen from slightly above: front wall, then the dark inside
        x_ = np.clip((xx - 15.5) / 14.5, -1, 1)
        bow = np.sqrt(1 - x_ ** 2)
        top = 9 + bow * 4; bot = 19 + bow * 7.5
        front = (abs(xx - 15.5) <= 14.5) & (yy >= top) & (yy <= bot)
        back = (abs(xx - 15.5) <= 14.5) & (yy >= 9 - bow * 5) & (yy < top)
        inside = back & (yy >= 11.5 - bow * 5)
        b = 0.72 - x_ * 0.28 - abs(x_ + 0.25) * 0.25
        tone = np.select([b < 0.3, b < 0.5, b < 0.68], [1, 2, 3], 4)
        a[front, :3] = P(pal)[tone][front]; a[back, :3] = hx(pal[3]); a[inside, :3] = hx(pal[1])
        a[front | back, 3] = 255
        for e in (front & (yy < top + 1.2), front & (yy > bot - 1.4)): a[e, :3] = hx(pal[4])
        lip = front & (yy > bot - 2.6) & (yy <= bot - 1.4); a[lip, :3] = hx(pal[1])
        a = outline(a, pal[0])
    elif item == 'crown':
        sk = Sketch(32)
        pts = [(2, 25), (2, 8), (8, 15), (11, 5), (16, 12), (21, 5), (24, 15), (30, 8), (30, 25)]
        sk.poly(pts, pal[3])
        sk.poly([(2, 25), (2, 8), (8, 15), (11, 5), (13, 9), (10, 25)], pal[4])
        sk.poly([(24, 15), (30, 8), (30, 25), (24, 25)], pal[2])
        sk.rect(2, 25, 30, 29, pal[2]); sk.rect(2, 25, 30, 26.2, pal[5])
        for x, y in ((2.5, 7), (11, 4), (21, 4), (29.5, 7)): sk.ell(x - 1.8, y - 1.8, x + 1.8, y + 1.8, pal[5])
        a = drawn(sk, pal[0])
    for s in SLOTS[item]:
        h_ = np.zeros_like(a); hole(h_, *s, pal); paste(a, outline(h_, pal[0]), 0, 0)
    return a


def castings():
    a = np.zeros((32 * len(METALS), 32 * len(ITEMS), 4), np.uint8)
    for i, m in enumerate(METALS):
        for j, it in enumerate(ITEMS):
            a[i * 32:(i + 1) * 32, j * 32:(j + 1) * 32] = casting(it, m)
    return a


# ------------------------------------------------------------------ bench props

STONE = ['#0c0a12', '#1f1b2a', '#363045', '#524a63', '#736a84', '#9990a8', '#c3bccf']


def crop(a, x0, y0, x1, y1):
    return a[y0:y1, x0:x1].copy()


def mortar():
    """Stone bowl from above, 56x56. The 32x32 grinding frame sits at (12, 12)."""
    yy, xx = grid(56, 56); c = 27.5
    d = np.hypot(xx - c, yy - c)
    lean = ((xx - c) * L3[0] + (yy - c) * L3[1]) / np.maximum(d, 1)
    n = (fbm(56, 56, 3, 9, 2) - 0.5) * 0.14
    # wall: bright towards the light outside, the other way round inside
    outer = 0.52 + lean * 0.3 + n
    inner = 0.34 - lean * 0.22 + n
    v = np.where(d > 22.5, outer, np.where(d > 17, 0.72 + lean * 0.12 + n, inner))
    v = np.where((d > 16.4) & (d <= 17.6), 0.2, v)
    return outline(rgba(quant(np.clip(v, 0, 0.999), STONE, 0.3), d <= 27))


def pestle():
    """32x32, its foot at (8, 25)."""
    sk = Sketch(32)
    sk.line([(8, 25), (27, 5)], STONE[3], 6)
    sk.line([(7, 23.5), (26, 3.5)], STONE[5], 2)
    sk.line([(9.8, 26), (28, 7)], STONE[2], 1.6)
    sk.ell(2.5, 18.5, 14, 30, STONE[3]); sk.ell(3, 19, 11.5, 27, STONE[4]); sk.ell(4.5, 20.5, 8.5, 24, STONE[6])
    sk.ell(23, 1, 31, 9, STONE[4]); sk.ell(24, 1.5, 29, 6, STONE[6])
    return drawn(sk)


def sieve():
    """Wooden hoop with a mesh, 48x24, seen from slightly above. The mesh is x 5-42, y 3-12."""
    a = np.zeros((24, 48, 4), np.uint8)
    yy, xx = grid(24, 48)
    ex = (xx - 23.5) / 22.5
    top = ((yy - 7.5) / 6.5) ** 2 + ex ** 2 <= 1
    body = (abs(ex) <= 1) & (yy >= 7.5) & (yy <= 14.5 + 6.5 * np.sqrt(np.clip(1 - ex ** 2, 0, 1)))
    lit = 0.62 - ex * 0.3
    tone = np.select([lit < 0.42, lit < 0.6, lit < 0.76], [1, 2, 3], 4)
    a[body | top, :3] = P(WOOD)[tone][body | top]; a[body | top, 3] = 255
    band = body & (abs(yy - (11.5 + 6.5 * np.sqrt(np.clip(1 - ex ** 2, 0, 1)))) < 0.9)
    a[band, :3] = hx(STEEL[1])
    mesh = ((yy - 7.5) / 4.8) ** 2 + ((xx - 23.5) / 19.5) ** 2 <= 1
    a[mesh, :3] = hx('#1c1826')
    wire = mesh & (((xx + yy) % 3 == 0) | ((xx - yy) % 3 == 0))
    a[wire, :3] = hx('#6c6c80')
    return outline(a)


def tray():
    """Wooden catch tray, 72x20, seen from slightly above. The floor is x 6-65, y 4-13."""
    a = np.zeros((20, 72, 4), np.uint8)
    yy, xx = grid(20, 72)
    ex = (xx - 35.5) / 34.5
    curve = np.sqrt(np.clip(1 - ex ** 2, 0, 1))
    top = (abs(ex) <= 1) & (abs(yy - 8) <= 7 * curve)
    body = (abs(ex) <= 1) & (yy >= 8) & (yy <= 11 + 7 * curve)
    lit = 0.58 - ex * 0.28
    tone = np.select([lit < 0.4, lit < 0.56, lit < 0.74], [1, 2, 3], 4)
    m = top | body
    a[m, :3] = P(WOOD)[tone][m]; a[m, 3] = 255
    floor = (np.abs(yy - 8.5) / 5) ** 2 + ((xx - 35.5) / 30) ** 2 <= 1
    a[floor, :3] = hx('#2c1b11')
    a[floor & (yy < 6), :3] = hx('#1c100a')
    return outline(a)


def pan():
    """Prospector's pan, 72x26, seen from slightly above. The water is x 8-63, y 4-14."""
    a = np.zeros((26, 72, 4), np.uint8)
    yy, xx = grid(26, 72)
    ex = (xx - 35.5) / 34.5
    curve = np.sqrt(np.clip(1 - ex ** 2, 0, 1))
    top = (abs(ex) <= 1) & (abs(yy - 9) <= 8 * curve)
    ex2 = np.clip(ex / np.clip(1 - (yy - 9) * 0.022, 0.6, 1), -1.01, 1.01)
    body = (abs(ex2) <= 1) & (yy >= 9) & (yy <= 14 + 9 * np.sqrt(np.clip(1 - ex2 ** 2, 0, 1)))
    lit = 0.6 - ex * 0.34 - (yy - 9) * 0.012
    tone = np.select([lit < 0.34, lit < 0.52, lit < 0.72], [1, 1, 2], 3)
    m = top | body
    a[m, :3] = P(STEEL)[tone][m]; a[m, 3] = 255
    rim = top & ~((np.abs(yy - 9) / 6.6) ** 2 + ((xx - 35.5) / 32.5) ** 2 <= 1)
    a[rim, :3] = hx(STEEL[3])
    water = (np.abs(yy - 9.5) / 5.6) ** 2 + ((xx - 35.5) / 29) ** 2 <= 1
    a[water, :3] = hx('#1c4a6e')
    a[water & (yy < 6), :3] = hx('#123250')
    return outline(a)


def magnet(s=32):
    k = s / 32; sk = Sketch(s)
    R, D = '#c8323e', '#8c1c26'
    sk.ell(3 * k, 1 * k, 29 * k, 27 * k, R)
    sk.ell(3 * k, 1 * k, 29 * k, 27 * k, D, width=1.6 * k)
    sk.rect(3 * k, 14 * k, 11 * k, 30 * k, R); sk.rect(21 * k, 14 * k, 29 * k, 30 * k, R)
    sk.rect(21 * k + 5 * k, 14 * k, 29 * k, 25 * k, D)
    sk.ell(11 * k, 9 * k, 21 * k, 19 * k, '#000000'); sk.rect(11 * k, 14 * k, 21 * k, 32 * k, '#000000')
    sk.im.paste(0, [int(11 * k * 4), int(14 * k * 4), int(21 * k * 4), int(32 * k * 4)])
    from PIL import ImageDraw
    ImageDraw.Draw(sk.im).ellipse([11 * k * 4, 9 * k * 4, 21 * k * 4, 19 * k * 4], fill=0)
    sk.rect(3 * k, 25 * k, 11 * k, 31 * k, '#d4d4e4'); sk.rect(21 * k, 25 * k, 29 * k, 31 * k, '#d4d4e4')
    sk.rect(9 * k, 25 * k, 11 * k, 31 * k, '#9a9ab2'); sk.rect(27 * k, 25 * k, 29 * k, 31 * k, '#9a9ab2')
    sk.line([(7 * k, 12 * k), (10 * k, 7 * k), (15 * k, 4.4 * k)], '#ff8a8f', 1.8 * k)
    return drawn(sk)


def cell():
    """Glass flotation cell, 56x60. The water is x 5-50, y 12-54; froth gathers above it."""
    a = np.zeros((60, 56, 4), np.uint8)
    def f(x0, y0, x1, y1, c): a[y0:y1, x0:x1, :3] = hx(c); a[y0:y1, x0:x1, 3] = 255
    f(2, 4, 54, 58, '#5a5a70'); f(3, 4, 53, 57, '#9a9ab2')
    f(5, 4, 51, 55, '#14283e')
    f(1, 3, 55, 5, '#d4d4e4'); f(1, 57, 55, 59, '#5a5a70')
    f(5, 12, 51, 55, '#1c4a6e'); f(5, 12, 51, 13, '#4a90b8')
    f(7, 15, 9, 48, '#2f6a94'); f(48, 15, 49, 40, '#2f6a94')
    # the air pipe that makes the bubbles
    f(27, 0, 30, 50, '#5a5a70'); f(27, 0, 28, 50, '#9a9ab2'); f(22, 50, 35, 53, '#5a5a70'); f(22, 50, 35, 51, '#9a9ab2')
    return outline(a)


def furnace():
    """Brick furnace, 64x64. The fire shows through the arch x 16-47, y 24-55."""
    a = np.zeros((64, 64, 4), np.uint8)
    yy, xx = grid(64, 64)
    body = (yy >= 12) & (abs(xx - 31.5) <= 26 + np.clip((yy - 12) * 0.08, 0, 5))
    flue = (yy >= 1) & (yy < 13) & (abs(xx - 31.5) <= 11)
    ramp = ['#170b0a', '#321512', '#52231b', '#753628', '#985039', '#bb7252', '#dba07c']
    v = bricks(64, 64, 10, 5, 6, 0.42, 0.62) - (xx - 31.5) / 190
    m = body | flue
    a[m, :3] = quant(np.clip(v, 0, 0.999), ramp, 0.3)[m]; a[m, 3] = 255
    for y0, y1, w in ((0, 2, 13), (11, 14, 29)):
        s = (yy >= y0) & (yy < y1) & (abs(xx - 31.5) <= w)
        a[s, :3] = hx('#7a7a92'); a[s & (yy == y0), :3] = hx('#b4b4c8'); a[s & (yy == y1 - 1), :3] = hx('#4a4a5e'); a[s, 3] = 255
    arch = ((yy >= 40) & (yy < 56) & (abs(xx - 31.5) <= 16)) | (np.hypot(xx - 31.5, yy - 40) <= 16.4)
    ring = ((yy >= 40) & (yy < 56) & (abs(xx - 31.5) <= 19)) | (np.hypot(xx - 31.5, yy - 40) <= 19.4)
    ang = (np.arctan2(yy - 40, xx - 31.5) * 6).astype(int)
    st = ring & ~arch
    a[st, :3] = hx('#8d7f8c'); a[st & (((ang % 2) == 0) & (yy < 40)), :3] = hx('#6d6070')
    a[st & (yy >= 40) & ((yy // 4) % 2 == 0), :3] = hx('#6d6070')
    a[arch, :3] = hx('#0c0608')
    sill = (yy >= 56) & (yy < 60) & (abs(xx - 31.5) <= 22)
    a[sill, :3] = hx('#8d7f8c'); a[sill & (yy == 56), :3] = hx('#b9acb8')
    return outline(a)


def bellows(open_):
    """36x24, nozzle on the right. Two frames: full and squeezed."""
    s = Sketch(36); g = 0 if open_ else 4
    s.poly([(2, 7 + g), (24, 9 + g), (24, 19 - g * 0.4), (2, 21 - g)], '#5a3216')
    for i in range(4):
        x = 4 + i * 5
        s.line([(x, 8 + g), (x + 2, 20 - g * 0.8)], '#8a5226', 1.4)
    s.poly([(0, 4 + g), (25, 8 + g), (25, 11 + g), (0, 8 + g)], WOOD[3])
    s.poly([(0, 20 - g), (25, 17 - g * 0.3), (25, 20 - g * 0.3), (0, 24 - g)], WOOD[2])
    s.rect(24, 11, 28, 18, '#4a4a5e'); s.rect(28, 13, 35, 16, '#9a9ab2'); s.rect(28, 15, 35, 16, '#5a5a70')
    return crop(drawn(s), 0, 2, 36, 26)


def crucible():
    """24x24 pot; the melt shows at x 5-18, y 3-6."""
    sk = Sketch(24)
    sk.poly([(2, 4), (22, 4), (19, 21), (5, 21)], '#3a3440')
    sk.poly([(2, 4), (8, 4), (8, 21), (5, 21)], '#625a6c')
    sk.poly([(17, 4), (22, 4), (19, 21), (16, 21)], '#241f2a')
    sk.ell(1, 1, 23, 8, '#7a7086'); sk.ell(3.4, 2.4, 20.6, 7, '#120d1b')
    return drawn(sk)


def mould():
    """Two-part sand mould in a wooden box, 48x44. The casting (32x32) sits at (8, 6)."""
    a = np.zeros((44, 48, 4), np.uint8)
    def f(x0, y0, x1, y1, c): a[y0:y1, x0:x1, :3] = hx(c); a[y0:y1, x0:x1, 3] = 255
    f(1, 1, 47, 43, WOOD[2]); f(1, 1, 47, 2, WOOD[4]); f(1, 1, 2, 43, WOOD[3]); f(46, 1, 47, 43, WOOD[1]); f(1, 41, 47, 43, WOOD[1])
    yy, xx = grid(44, 48)
    sand = (xx >= 4) & (xx < 44) & (yy >= 4) & (yy < 40)
    v = 0.55 + (fbm(44, 48, 2.5, 12, 2) - 0.5) * 0.35
    a[sand, :3] = quant(np.clip(v, 0, 0.999), ['#3a2a1c', '#543e2a', '#6e543a', '#8a6d4c', '#a68a64'], 0.8)[sand]
    f(4, 4, 44, 5, '#2c1f14'); f(4, 4, 5, 40, '#2c1f14')
    for x, y in ((2, 2), (44, 2), (2, 40), (44, 40)): f(x, y, x + 2, y + 2, '#9a9ab2')
    return outline(a)


def pad_to(a, h, w):
    out = np.zeros((h, w, 4), np.uint8)
    paste(out, a, (w - a.shape[1]) // 2, (h - a.shape[0]) // 2)
    return out


# ------------------------------------------------------------------ icons

def m_pan():
    """The method icons carry no metal colours: which metal goes where is for the player to know."""
    sk = Sketch(32)
    sk.ell(1, 8, 31, 24, STEEL[1]); sk.poly([(1.5, 15), (30.5, 15), (24, 27), (8, 27)], STEEL[1])
    sk.poly([(1.5, 15), (10, 18), (11, 27), (8, 27)], STEEL[2])
    sk.ell(1, 7, 31, 23, STEEL[3]); sk.ell(3.4, 8.8, 28.6, 21.2, '#1c4a6e'); sk.ell(6, 10, 24, 16, '#2f7ab0')
    for x, y in ((9, 17), (12, 18), (15, 17.6), (18, 18.2), (13.5, 16)): sk.rect(x, y, x + 2, y + 1.6, '#e6e6f0')
    for x, y in ((20, 13), (23, 15), (17, 12)): sk.rect(x, y, x + 1.6, y + 1.6, '#a68f77')
    return drawn(sk)


def m_froth():
    sk = Sketch(32)
    sk.rect(4, 8, 28, 30, '#9a9ab2'); sk.rect(6, 8, 26, 28, '#1c4a6e'); sk.rect(6, 15, 8, 26, '#2f7ab0')
    for x, y, r in ((9, 8, 4), (15, 6.6, 4.6), (22, 8, 4), (12, 10.5, 3), (19, 10.5, 3)):
        sk.ell(x - r, y - r, x + r, y + r, '#e6f0ff'); sk.ell(x - r * 0.2, y - r * 0.1, x + r * 0.8, y + r * 0.8, '#a9c4e0')
    for x, y in ((11, 7), (17, 5.6), (21.5, 8), (14, 10)): sk.rect(x - 0.8, y - 0.8, x + 0.9, y + 0.9, '#5a5a70')
    for x, y, r in ((12, 19, 1.7), (18, 23, 1.5), (21, 17.6, 1.5), (14, 25, 1.2)): sk.ell(x - r, y - r, x + r, y + r, '#9cd0f0')
    return drawn(sk)


# Drawn pixel by pixel, lit from the upper left like the handoff icons. Lit parts first in every palette.
HOT = {'W': '#fffbe0', 'Y': '#ffd25a', 'O': '#ff9a2e', 'R': '#d8501c', 'r': '#8a2c12'}
IRONWORK = {'a': '#ffffff', 'b': '#d4d4e4', 'c': '#9a9ab2', 'd': '#6f6f88', 'e': '#4a4a5e', 'f': '#2f2e40'}
PIXEL_ICONS = {
    # red-hot iron on an anvil, horn to the left
    'i_forge': ([
        '...........Y....',
        '......Y.........',
        '................',
        '.....OYWWYYO....',
        '.....YWYYOOR....',
        '.....ROOORRr....',
        '....bbYYYObbbbba',
        'abbccccOOcccccce',
        '.cccddddddddddde',
        '...ddddddddddeef',
        '.....eeddeef....',
        '......cdef......',
        '......cdef......',
        '....abccdde.....',
        '...bbcccddddef..',
        '...ddddddeeeff..',
    ], IRONWORK | HOT),
    # a stone mortar with ore dust in it
    'i_grind': ([
        '............Bb..',
        '...........BAbd.',
        '...........bbcd.',
        '..........bce...',
        '.........bce....',
        '..BBAABBbceBBb..',
        '.BcffffbceffffC.',
        '.Bfgtgbceggtgfc.',
        '.CBccCCCCCccccd.',
        '.BAbCCCCcccdde..',
        '.BAbCbCCccddde..',
        '..BbCCCccdcde...',
        '...bCCcccdde....',
        '....eddddef.....',
        '...bccccddde....',
        '................',
    ], {'A': '#e6deea', 'B': '#c4bccc', 'b': '#a79db0', 'C': '#8d8398', 'c': '#746a82', 'd': '#564d66', 'e': '#3c3450', 'f': '#221c30', 'g': '#a68a64', 't': '#f8d25a'}),
    # a wooden hoop with a mesh; the fine grains fall through
    'i_sieve': ([
        '....wvvvvvuu....',
        '..xwmnmnmnmnuu..',
        '.xwmnmnmnmnmnut.',
        '.wmnmngnmnmnmnt.',
        'xvnmngGGgnmnmnut',
        'xwvmnmgmnmnmnuts',
        'xwwvvnmnmnmuutts',
        'xwwvvvuuuuuuttts',
        'IwwvvvuuuuuutttH',
        '.IIIvvuuuuutHHh.',
        '..wiIIIIiiihhs..',
        '....vuuuuttt....',
        '................',
        '...G....g...G...',
        '................',
        '.....g....G.....',
    ], {'x': '#e8b87a', 'w': '#d29a5e', 'v': '#b07a45', 'u': '#86572f', 't': '#6a4024', 's': '#53341d', 'm': '#8c8ca2', 'n': '#2c2a3a', 'g': '#c9a266', 'G': '#f8d25a', 'I': '#d4d4e4', 'i': '#9a9ab2', 'H': '#7c7c92', 'h': '#5a5a70'}),
    # a magnet pulls filings out of the dust
    'i_separate': ([
        '....pqrrrrs.....',
        '...pqqrrrrsst...',
        '..pqqrrrrrrsst..',
        '..qqrrst.srrst..',
        '..qrrs....rrst..',
        '..qrrs....rrst..',
        '..qrrs....rrst..',
        '..abbc....bbcd..',
        '..abbc....bbcd..',
        '..bccd....ccde..',
        '..k.f......f.k..',
        '................',
        '...f...gg...k...',
        '.....gghhgj.....',
        '...gghkhhfhjj...',
        '.ghhhhhjhhhjhjj.',
    ], {'p': '#ffb0b0', 'q': '#f2606a', 'r': '#d42a3c', 's': '#9a1730', 't': '#6a1024', 'a': '#ffffff', 'b': '#d4d4e4', 'c': '#9a9ab2', 'd': '#6f6f88', 'e': '#4a4a5e', 'f': '#9a9ab2', 'k': '#d4d4e4', 'g': '#c4a47c', 'h': '#8f7355', 'j': '#5e4830'}),
    # a crucible pours into a sand mould
    'i_cast': ([
        '...bb...........',
        '..bdOWb.........',
        '.bcdRYWYb.......',
        '.bccdROYWYb.....',
        '.dcccddOYWO.....',
        '..dcccdeeYO.....',
        '...ddeef.WO.....',
        '....eef..WO.....',
        '.........YO.....',
        '.xwwwwwwwYOwwwv.',
        '.wssssSssYOssSu.',
        '.wsSRROOYWYORsu.',
        '.wsROYYWWWYYORu.',
        '.wssRRROOORRssu.',
        '.vuuuuuuuuuuuut.',
        '................',
    ], HOT | {'b': '#b0a6bc', 'c': '#7a7086', 'd': '#564d60', 'e': '#3a3440', 'f': '#241f2a', 'x': '#e8b87a', 'w': '#d29a5e', 'v': '#b07a45', 'u': '#86572f', 't': '#53341d', 's': '#8a6d4c', 'S': '#a68a64'}),
    # a cut gem in the claws of a gold ring
    'i_set': ([
        '.....lmmmn......',
        '....llmmnnk.....',
        '...hlljkkkkh....',
        '...ghljkkjihg...',
        '....ghljjihg....',
        '.....gGjiGg.....',
        '....GHgGGggF....',
        '...HGgF..FggF...',
        '..HGF......FgE..',
        '..HG........gE..',
        '..HG........FE..',
        '..GGF......FFE..',
        '...GgF....FFE...',
        '....gFFFFFFE....',
        '......EEEE......',
        '................',
    ], {'l': '#a8d4ff', 'm': '#e4f4ff', 'n': '#ffffff', 'k': '#6aa8f4', 'j': '#4a8ae0', 'i': '#2c5cb0', 'h': '#f8d25a', 'g': '#e0a21c', 'G': '#f8d25a', 'H': '#fff6cc', 'F': '#a8680e', 'E': '#74440a'}),
}


def icon(rows, cols):
    """16x16 icon from character rows."""
    a = np.zeros((16, 16, 4), np.uint8)
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch in cols: a[y, x, :3] = hx(cols[ch]); a[y, x, 3] = 255
    return a


def small(fn, *a):
    """Draw with the vector sketch straight at 16 px."""
    sk = Sketch(16); fn(sk, *a); return drawn(sk)


def icons():
    def flame(s):
        s.poly([(8, 0.4), (12.6, 6), (13.4, 10.6), (11, 14.6), (5, 14.6), (2.6, 10.6), (4, 6.4), (6, 7.6)], '#e8602a')
        s.poly([(8.2, 4), (11, 8), (11, 12), (9.4, 14.2), (6.4, 14.2), (5, 11.4), (6, 8.8)], '#ffb53a')
        s.poly([(8.2, 8), (9.8, 11), (8.8, 13.8), (7, 13.8), (6.6, 11.4)], '#fff4c0')
    out = {name: outline(icon(*art)) for name, art in PIXEL_ICONS.items()}
    out['i_smelt'] = small(flame)
    return out


# ------------------------------------------------------------------ scenes

def heap(S, cx, by, w, h, metal, seed):
    """A pile of broken ore on the floor."""
    rng = np.random.default_rng(seed)
    for i in range(int(w * h / 7)):
        t = rng.random(); x = cx + rng.uniform(-w / 2, w / 2) * (1 - t * 0.85); y = by - t * h
        r = rng.uniform(1.4, 2.8)
        m = (abs(S.xx - x) + abs(S.yy - y) * 1.2) < r
        S.paint(m, 0.5 - ((S.xx - x) + (S.yy - y)) / (r * 5), HOST[metal])
        if rng.random() < 0.45: S.paint((S.xx == int(x)) & (S.yy == int(y)), np.full((S.H, S.W), 0.6), VEIN[metal])


def mill4(W, H, m):
    S = Scene(W, H, 0.46)
    lxs = [W * 0.5] if m else [W * 0.36, W * 0.72]
    for x in lxs: S.glow(x, H * 0.2, W * (0.6 if m else 0.26), 0.95, 1.1)
    for x in ((0.1, 0.9) if m else (0.13, 0.93)): S.glow(W * x, H * 0.94, W * (0.3 if m else 0.13), 0.75, 1.4)
    S.vignette(0.55)
    fy = int(H * 0.8)
    S.paint(S.yy < fy, bricks(H, W, 9 if m else 13, 4 if m else 6, 13, 0.36, 0.54), STONEW)
    S.paint(S.yy >= fy, plank(H, W, 4 if m else 5, 21, False, 0.4, 0.54), WOODR)
    S.paint(S.yy == fy, np.full((H, W), 0.14), WOODR)
    bh = 4 if m else 7
    S.paint((S.yy >= 4) & (S.yy < 4 + bh), np.where(S.yy == 4, 0.75, plank(H, W, bh, 6, False, 0.5, 0.6, False)), WOODR)
    for x in lxs:
        S.paint((S.xx == int(x)) & (S.yy >= 4 + bh) & (S.yy < 9 + bh), np.full((H, W), 0.5), STEELR, lit=False)
        S.sprite(lamp_sprite(6 if m else 8), int(x) - (3 if m else 4), 9 + bh)
    # the mill's big cog, half in the wall
    cx, cy, r = (W * 0.98, H * 0.5, 15) if m else (W * 0.055, H * 0.5, 27)
    d = np.hypot(S.xx - cx, S.yy - cy); a = np.arctan2(S.yy - cy, S.xx - cx)
    teeth = (d < r + 3) & (np.sin(a * (14 if m else 20)) > 0.1)
    S.paint(teeth | (d < r), 0.46 - ((S.xx - cx) + (S.yy - cy)) / (r * 6), WOODR)
    S.paint((d < r) & (d > r - 3), np.full((H, W), 0.6), WOODR)
    S.paint((d < r - 3) & (d > 5) & (np.abs(np.sin(a * 3)) > 0.35), np.full((H, W), 0.12), STONEW)
    S.paint(d < 4, np.full((H, W), 0.55), STEELR)
    if m:
        heap(S, W * 0.1, H * 0.985, 22, 8, 'gold', 5); heap(S, W * 0.9, H * 0.985, 22, 8, 'copper', 6)
    else:
        for i, (mt, x) in enumerate((('copper', 0.9), ('iron', 0.965), ('cobalt', 0.13))): heap(S, W * x, H * 0.95, 34, 13, mt, 5 + i)
        x1, x2, sy = int(W * 0.84), int(W * 0.99), int(H * 0.36)
        S.paint((S.yy >= sy) & (S.yy < sy + 2) & (S.xx >= x1) & (S.xx < x2), np.where(S.yy == sy, 0.8, 0.5), WOODR)
        for i in range(3): S.sprite(crop(sack(i), 0, 0, 14, 13), x1 + 2 + i * 15, sy - 13)
    return S.rgb


def sack(i):
    sk = Sketch(14); c = [('#8a6d4c', '#a68a64', '#5e4830'), ('#7a5f44', '#96795a', '#50392a'), ('#8f7a5c', '#b09a78', '#60503a')][i]
    sk.poly([(3, 4), (11, 4), (13, 9), (12, 13), (2, 13), (1, 9)], c[0]); sk.poly([(3, 4), (6, 4), (5, 13), (2, 13), (1, 9)], c[1])
    sk.poly([(4, 1), (10, 1), (9, 4), (5, 4)], c[1]); sk.rect(4, 3.6, 10, 4.8, c[2])
    return drawn(sk)


def furnace4(W, H, m):
    S = Scene(W, H, 0.34)
    hx0 = W * 0.5 if m else W * 0.5
    S.glow(hx0, H * 0.62, W * (0.75 if m else 0.36), 1.05, 1.1)
    if not m:
        S.glow(W * 0.07, H * 0.66, W * 0.13, 1.1); S.glow(W * 0.93, H * 0.3, W * 0.16, 0.9)
    S.vignette(0.55)
    fy = int(H * 0.8)
    WARM = ['#0b0505', '#190b09', '#29120e', '#3c1b14', '#53271b', '#6d3624', '#8a4a30', '#aa6540', '#c98656', '#e4ab78']
    S.paint(S.yy < fy, bricks(H, W, 9 if m else 14, 4 if m else 6, 17, 0.36, 0.56), WARM)
    S.paint(S.yy >= fy, bricks(H, W, 11 if m else 18, 4 if m else 5, 4, 0.32, 0.44), STONEW)
    S.paint(S.yy == fy, np.full((H, W), 0.14), STONEW)
    if m:
        for x in (W * 0.08, W * 0.92): S.sprite(torch_s(10), int(x) - 2, int(H * 0.2))
    else:
        # hearth on the left
        x0, y0, w, h = 4, int(H * 0.52), 38, fy - int(H * 0.52)
        S.paint((S.xx >= x0) & (S.xx < x0 + w) & (S.yy >= y0) & (S.yy < fy), bricks(H, W, 8, 4, 3, 0.5, 0.66), STONEW)
        fire = (S.xx >= x0 + 6) & (S.xx < x0 + w - 6) & (S.yy >= y0 + 10 - 5 * np.sin((S.xx - x0 - 6) / (w - 12) * math.pi)) & (S.yy < fy - 2)
        fv = (S.yy - y0) / h + (vnoise(H, W, 5, 2.4, 8) - 0.5) * 0.7
        S.paint(fire, np.clip(fv, 0, 0.99), ['#2a0a08', '#6a1a0c', '#b8401a', '#e8702a', '#ffb53a', '#fff0b0'], lit=False)
        S.paint((S.xx >= x0 - 2) & (S.xx < x0 + w + 2) & (S.yy >= y0 - 2) & (S.yy < y0), np.where(S.yy == y0 - 2, 0.85, 0.6), STONEW)
        # tongs and ladles on the right wall, an anvil below them
        for i, x in enumerate((0.86, 0.9, 0.94)):
            xx_ = int(W * x); y1 = int(H * 0.2); ln = 24 + (i % 2) * 6
            S.paint((S.xx >= xx_) & (S.xx < xx_ + 2) & (S.yy >= y1) & (S.yy < y1 + ln), 0.6 + np.where(S.xx == xx_, 0.2, 0), STEELR)
            S.paint((np.hypot(S.xx - xx_ - 0.5, S.yy - y1 - ln - 2) < 3.4), np.full((H, W), 0.5), STEELR)
        S.sprite(torch_s(12), int(W * 0.975) - 2, int(H * 0.3))
        big = np.kron(icons()['i_forge'][2:, :], np.ones((2, 2, 1), np.uint8)).astype(np.uint8)  # without the sparks
        S.paint((S.xx >= W * 0.875) & (S.xx < W * 0.945) & (S.yy >= fy - 9) & (S.yy < fy + 2), plank(H, W, 4, 2, True, 0.4, 0.5, False), WOODR)
        S.sprite(big, int(W * 0.861), fy - 37)
    return S.rgb


# ------------------------------------------------------------------ build

def bits(m):
    return [''.join('#' if v else '.' for v in row) for row in m]


def metals_ts():
    ore = lambda k: lump('iron', k)[..., 3] > 0
    masks = ',\n'.join("  {\n    w: 32,\n    h: 32,\n    rows: [\n      " + ',\n      '.join(f"'{r}'" for r in bits(ore(k))) + ',\n    ],\n  }' for k in range(ORE_SHAPES))
    q = lambda l: '[' + ', '.join(f"'{c}'" for c in l) + ']'
    rec = lambda d: '{\n' + ''.join(f'  {k}: {q(d[k])},\n' for k in METALS) + '}'
    slots = ''.join(f"  {k}: [{', '.join(f'{{ x: {x}, y: {y}, d: {d} }}' for x, y, d in SLOTS[k])}],\n" for k in ITEMS)
    return ('// AUTO-GENERATED by art-src/metals.py. Do not edit by hand.\n\n'
            '/* eslint-disable */\n\n'
            "import type { BitMask } from './masks';\n\n"
            '/** Outline of each raw ore shape: the same pixels for every metal. */\n'
            f'export const ORE_MASKS: BitMask[] = [\n{masks},\n];\n\n'
            '/** Cell order of ores.png (rows) and castings.png (rows, columns). */\n'
            f'export const FORGE_ATLAS = {{ metals: {q(METALS)}, items: {q(ITEMS)} }};\n\n'
            '/** Six tones per metal, darkest first. */\n'
            f'export const METAL_PALETTES: Record<string, string[]> = {rec(METAL)};\n\n'
            '/** The rock around each metal, seven tones, darkest first. */\n'
            f'export const HOST_PALETTES: Record<string, string[]> = {rec(HOST)};\n\n'
            '/** The metal as it shows in the ore, four tones. */\n'
            f'export const VEIN_PALETTES: Record<string, string[]> = {rec(VEIN)};\n\n'
            '/** Gem slots of every casting: centre pixel and diameter in its 32x32 sprite. */\n'
            f'export const ITEM_SLOTS: Record<string, {{ x: number; y: number; d: number }}[]> = {{\n{slots}}};\n')


def build():
    a0 = [lump(METALS[0], k)[..., 3] > 0 for k in range(ORE_SHAPES)]
    for m in METALS:
        for k in range(ORE_SHAPES): assert np.array_equal(a0[k], lump(m, k)[..., 3] > 0), (m, k)
    out = {'ores': ores(), 'castings': castings(), 'mortar': mortar(), 'pestle': pestle(), 'sieve': sieve(), 'tray': tray(),
           'pan': pan(), 'magnet': magnet(), 'cell': cell(), 'furnace': furnace(), 'bellows_0': bellows(True), 'bellows_1': bellows(False),
           'crucible': crucible(), 'mould': mould(), 'm_pan': m_pan(), 'm_magnet': magnet(), 'm_froth': m_froth()}
    out.update(icons())
    for name, fn in (('mill', mill4), ('furnace', furnace4)):
        out[f'bg_{name}'] = fn(320, 178, False)
        out[f'bgm_{name}'] = fn(98, 174, True)
    for k, v in out.items(): save(v, os.path.join(DST, f'{k}.png'))
    with open(METALS_TS, 'w') as fh: fh.write(metals_ts())
    print('wrote', len(out), 'forge PNGs ->', os.path.relpath(METALS_TS, ROOT))
    return out


if __name__ == '__main__':
    build()
