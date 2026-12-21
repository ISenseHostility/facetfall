"""Facetfall asset build.

Copies the untouched handoff PNGs the game uses from design/gem-game-design/assets
and generates the extra states the MVP needs, all with the handoff generators
(working copies in this folder) and the GEMS palettes from items.py:

  wallface.png / wallface_m.png   unbroken rock, no geodes, no baked hit effect
  geode_sealed.png, shell_N.png   fully sealed stones (items.geode chip=False)
  rough_<species>.png             rough blank that sits inside every shell
  gem_<shape>_<species>.png       finished art, icon size (fills the 32 frame)
  gemw_<shape>_<species>.png      finished art, workpiece size (cut + polish)
  pad_<grit>.png                  abrasive pads for polishing
  src/generated/masks.ts          alpha masks + geometry shared with the rules

Run from the repository root:  python3 art-src/facetfall_assets.py
Needs numpy + Pillow. Output is committed, so the game itself needs no Python.
"""
import os, sys, math, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from PIL import Image, ImageDraw
from core import hx, P, grid, quant_idx, quant, voronoi, vnoise, fbm, bayer, rgba, outline, paste, save, Sketch
from items import GEMS, L3, sparkle, geode
from scenes4 import wall_face4

ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'design', 'gem-game-design', 'assets')
DST = os.path.join(ROOT, 'public', 'assets')
MASKS_TS = os.path.join(ROOT, 'src', 'generated', 'masks.ts')
os.makedirs(DST, exist_ok=True); os.makedirs(os.path.dirname(MASKS_TS), exist_ok=True)

SPECIES = ['ruby', 'sapphire', 'emerald', 'amethyst']
SHAPES = ['square', 'hexagon', 'octagon']
# facet count + angle of the first facet normal (radians, image coords: +x right, +y down)
SHAPE_GEO = {'square': (4, 0.0), 'hexagon': (6, math.pi / 6), 'octagon': (8, 0.0)}
FRAME = 32
GEM_C = (15.5, 16.5)          # rough / workpiece centre (x, y) in the 32 frame
ICON_C = (15.5, 15.5)
ICON_RIN = {'square': 13.0, 'hexagon': 13.0, 'octagon': 15.0}
SHELL_SEEDS = [4, 7, 12, 19]

COPY = [f'bg_{n}.png' for n in ('mine', 'smash', 'cut', 'polish', 'market', 'collection')] + \
       [f'bgm_{n}.png' for n in ('mine', 'smash', 'cut', 'polish', 'market', 'collection')] + \
       ['ui_panel.png', 'ui_slot.png', 'ui_slot_sel.png', 'ui_slot_empty.png', 'ui_btn_gold.png', 'ui_btn_dark.png',
        'ui_btn_off.png', 'ui_tab.png', 'ui_bar.png', 'ui_fill_gold.png', 'ui_fill_green.png', 'ui_fill_violet.png',
        'ui_seg_red.png', 'ui_seg_green.png', 'ui_marker.png', 'ui_hdr.png', 'ui_hdr_m.png', 'ui_nav_m.png',
        'i_pick.png', 'i_hammer.png', 'i_cut.png', 'i_sparkle.png', 'i_coin.png', 'i_chest.png',
        'coin8.png', 'pick.png', 'hammer.png', 'cloth.png', 'felt.png', 'pedestal.png', 'geode16.png']


def poly_metric(dx, dy, shape):
    n, th0 = SHAPE_GEO[shape]
    r = None
    for k in range(n):
        a = th0 + k * 2 * math.pi / n
        v = dx * math.cos(a) + dy * math.sin(a)
        r = v if r is None else np.maximum(r, v)
    return r


def cut_shape(pal, shape, rin, center, frame=FRAME, edges=True, spark=2):
    """Generalised items.cut_gem: same lighting, facet rings and outline, any regular polygon.
    For shape='octagon', rin=15, centre 15.5 it reproduces items.cut_gem(32) exactly."""
    p = P(pal); n, th0 = SHAPE_GEO[shape]
    yy, xx = grid(frame, frame); cx, cy = center
    dx, dy = xx - cx, yy - cy
    r = poly_metric(dx, dy, shape) / rin
    ins = r <= 1
    ang = np.arctan2(dy, dx) + math.pi - th0
    if shape == 'square':   # step cut: concentric trapezoid steps
        rings = [(0.42, 0.66, 4, 0.5, 0.45), (0.66, 0.84, 4, 0.5, 0.75), (0.84, 1.01, 4, 0.5, 1.0)]
    else:                   # brilliant-style crown: 2N star facets, N edge facets
        rings = [(0.5, 0.76, 2 * n, 0.0, 0.55), (0.76, 1.01, n, 0.5, 0.95)]
    tab = rings[0][0]
    b = np.zeros((frame, frame)); fid = np.full((frame, frame), -1.0)
    for i, (r0, r1, k, off, tilt) in enumerate(rings):
        m = (r >= r0) & (r < r1)
        step = 2 * math.pi / k
        f = np.floor(ang / step + off) % k
        th = (f + 0.5 - off) * step - math.pi + th0
        nx, ny, nz = math.sin(tilt) * np.cos(th), math.sin(tilt) * np.sin(th), math.cos(tilt)
        jit = (((f + i * 31) * 7919) % 13) / 13 - 0.5
        bb = nx * L3[0] + ny * L3[1] + nz * L3[2] + jit * 0.24
        b = np.where(m, bb, b); fid = np.where(m, f + i * 100, fid)
    tb = 0.8 - (dx + dy) / (rin * 3.2)
    b = np.where(r < tab, tb, b)
    v = np.clip((b + 0.08) / 1.2, 0, 0.999)
    tone = 1 + quant_idx(v, 5, 0.0)
    if edges:
        edge = (fid != np.roll(fid, -1, 1)) | (fid != np.roll(fid, -1, 0))
        tone = np.where(edge & (tone > 1), tone - 1, tone)
    out = rgba(p[tone], ins)
    out = outline(out, pal[0])
    if spark:
        gx, gy = int(cx - rin * 0.3), int(cy - rin * 0.3)
        sparkle(out, gx, gy, spark, pal[5])
    return out


def rough_blank(pal, seed, center=GEM_C, rmin=11.2, rmax=12.4, ysq=0.86, nv=16):
    """items.rough_gem shading on a rounder outline so it fits inside every sealed shell
    and still contains every finished shape (so each facet visibly removes material)."""
    s = FRAME; rng = np.random.default_rng(seed); p = P(pal)
    cx, cy = center
    pts = []
    for i in range(nv):
        a = i / nv * 2 * math.pi + rng.uniform(-0.1, 0.1)
        rr = rng.uniform(rmin, rmax)
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr * ysq))
    m = Image.new('L', (s, s), 0); ImageDraw.Draw(m).polygon(pts, fill=1)
    mask = np.asarray(m) > 0
    d1, d2, own, sp = voronoi(s, s, 11, seed + 5)
    nrm = rng.normal(size=(11, 3)); nrm[:, 2] = abs(nrm[:, 2]) + 0.6
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    bb = nrm @ L3
    yy, xx = grid(s, s)
    gdir = rng.normal(size=(11, 2))
    rel = ((xx - sp[own, 0]) * gdir[own, 0] + (yy - sp[own, 1]) * gdir[own, 1]) / (s * 0.5)
    streak = vnoise(s, s, max(2, s / 4), max(1.5, s / 40), seed) - 0.5
    v = 0.24 + bb[own] * 0.6 + rel * 0.25 + streak * 0.12 - ((xx - cx) + (yy - cy)) / (s * 2.2)
    v = np.clip(v, 0, 0.999)
    tone = 1 + quant_idx(v, 4, 0.0)
    out = outline(rgba(p[tone], mask), pal[0])
    for (gx, gy) in ((int(cx - s * 0.12), int(cy - s * 0.16)), (int(cx + s * 0.05), int(cy - s * 0.25))):
        sparkle(out, gx, gy, 1, pal[5])
    return out


def erode(m):
    e = m.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        e &= np.roll(np.roll(m, dy, 0), dx, 1)
    return e


def dilate(m):
    d = m.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        d |= np.roll(np.roll(m, dy, 0), dx, 1)
    return d


def poly_mask(shape, rin, center):
    yy, xx = grid(FRAME, FRAME)
    return poly_metric(xx - center[0], yy - center[1], shape) / rin <= 1


def pad(s, grit):
    """Abrasive pad: wooden block with a grit face. Coarser grit = bigger, sparser specks."""
    face = {400: ['#2a1608', '#5a3216', '#8a5226', '#b8773a', '#e0a866'],
            1000: ['#141a2a', '#2e3a58', '#4c5e86', '#7a8cb4', '#b4c4e4'],
            3000: ['#1e1c22', '#4a4652', '#7c7886', '#b4b0bc', '#ece8f2']}[grit]
    wood = ['#2c1b11', '#53341d', '#86572f', '#b07a45']
    a = np.zeros((s, s, 4), np.uint8)
    def f(x0, y0, x1, y1, c): a[y0:y1, x0:x1, :3] = hx(c); a[y0:y1, x0:x1, 3] = 255
    k = s / 32
    bx0, bx1, by0, by1 = int(4 * k), int(28 * k), int(8 * k), int(16 * k)
    f(bx0, by0, bx1, by1, wood[2]); f(bx0, by0, bx1, by0 + 1, wood[3]); f(bx0, by1 - 1, bx1, by1, wood[1])
    fx0, fx1, fy0, fy1 = int(3 * k), int(29 * k), int(16 * k), int(25 * k)
    f(fx0, fy0, fx1, fy1, face[2])
    rng = np.random.default_rng(grit)
    if grit == 400:   step, dens = 2, 0.55
    elif grit == 1000: step, dens = 1, 0.35
    else:             step, dens = 1, 0.12
    for y in range(fy0, fy1, step):
        for x in range(fx0, fx1, step):
            r_ = rng.random()
            if r_ < dens / 2: a[y, x, :3] = hx(face[3 if grit != 400 else 4])
            elif r_ < dens: a[y, x, :3] = hx(face[1])
    f(fx0, fy0, fx1, fy0 + 1, face[4 if grit == 3000 else 3])
    f(fx0, fy1 - 1, fx1, fy1, face[0])
    return outline(a)


def bits(m):
    return [''.join('#' if v else '.' for v in row) for row in m]


def ts_mask(name, m):
    rows = ',\n    '.join(f"'{r}'" for r in bits(m))
    return f"export const {name}: BitMask = {{\n  w: {m.shape[1]},\n  h: {m.shape[0]},\n  rows: [\n    {rows},\n  ],\n}};\n"


def main():
    for n in COPY:
        shutil.copyfile(os.path.join(SRC, n), os.path.join(DST, n))
    out = {}
    # 1) Mine wall: unbroken rock only
    out['wallface'] = wall_face4(152, 104, None, [])
    out['wallface_m'] = wall_face4(75, 116, None, [])
    # 2) Sealed stones (items.py geode, chip=False -> no crystal window)
    out['geode_sealed'] = geode(32, 4, chip=False)
    shells = [geode(32, sd, chip=False) for sd in SHELL_SEEDS]
    for i, sh in enumerate(shells): out[f'shell_{i}'] = sh
    shell_ok = None
    for sh in shells:
        e = erode(sh[..., 3] > 0)
        shell_ok = e if shell_ok is None else (shell_ok & e)
    # 3) Rough blanks per species, checked against every shell
    rough = {}
    for i, sp in enumerate(SPECIES):
        for seed in range(100 + i * 50, 100 + i * 50 + 400):
            r = rough_blank(GEMS[sp], seed)
            a = r[..., 3] > 0
            if np.all(shell_ok[a]):
                rough[sp] = r; break
        else:
            raise SystemExit(f'no rough blank fits for {sp}')
        out[f'rough_{sp}'] = rough[sp]
    rough_inner = None
    for sp in SPECIES:
        a = rough[sp][..., 3] > 0
        inner = erode(a)
        rough_inner = inner if rough_inner is None else (rough_inner & inner)
    # 4) Largest workpiece polygon per shape that every rough blank contains with an outline to spare
    rin_work = {}
    for sh in SHAPES:
        n, _ = SHAPE_GEO[sh]
        best = None
        for rc10 in range(130, 60, -1):
            rc = rc10 / 10
            rin = round(rc * math.cos(math.pi / n), 2)
            if abs(rin * 2 - round(rin * 2)) < 0.03: rin = round(rin + 0.04, 2)   # avoid ties on pixel centres
            pm = dilate(poly_mask(sh, rin, GEM_C))
            if np.all(rough_inner[pm]):
                best = rin; break
        rin_work[sh] = best
        print('workpiece', sh, 'rin', best)
    for sh in SHAPES:
        for sp in SPECIES:
            out[f'gem_{sh}_{sp}'] = cut_shape(GEMS[sp], sh, ICON_RIN[sh], ICON_C, spark=2)
            out[f'gemw_{sh}_{sp}'] = cut_shape(GEMS[sp], sh, rin_work[sh], GEM_C, spark=1)
    for g in (400, 1000, 3000): out[f'pad_{g}'] = pad(32, g)
    for k, v in out.items(): save(v, os.path.join(DST, f'{k}.png'))
    # sanity: octagon icon == handoff gem art
    for sp in SPECIES:
        orig = np.asarray(Image.open(os.path.join(SRC, f'gem_{sp}.png')).convert('RGBA'))
        assert np.array_equal(orig, out[f'gem_octagon_{sp}']), sp
    # alpha identical across species for a shape
    for sh in SHAPES:
        a0 = out[f'gemw_{sh}_ruby'][..., 3] > 0
        for sp in SPECIES: assert np.array_equal(a0, out[f'gemw_{sh}_{sp}'][..., 3] > 0)
    # 5) masks for the rules
    parts = ['// AUTO-GENERATED by art-src/facetfall_assets.py. Do not edit by hand.\n',
             '/* eslint-disable */\n',
             'export interface BitMask { w: number; h: number; rows: string[] }\n\n',
             ts_mask('WALL_DESKTOP', out['wallface'][..., 3] > 0),
             ts_mask('WALL_MOBILE', out['wallface_m'][..., 3] > 0)]
    for i, sh in enumerate(shells): parts.append(ts_mask(f'SHELL_{i}', sh[..., 3] > 0))
    parts.append(f'export const SHELLS: BitMask[] = [{", ".join(f"SHELL_{i}" for i in range(len(shells)))}];\n')
    for sp in SPECIES: parts.append(ts_mask(f'ROUGH_{sp.upper()}', rough[sp][..., 3] > 0))
    parts.append('export const ROUGH: Record<string, BitMask> = { ' + ', '.join(f'{sp}: ROUGH_{sp.upper()}' for sp in SPECIES) + ' };\n')
    for sh in SHAPES: parts.append(ts_mask(f'GEMW_{sh.upper()}', out[f'gemw_{sh}_ruby'][..., 3] > 0))
    parts.append('export const GEMW: Record<string, BitMask> = { ' + ', '.join(f'{sh}: GEMW_{sh.upper()}' for sh in SHAPES) + ' };\n')
    parts.append(f'export const FRAME = {FRAME};\n')
    parts.append(f'export const GEM_CENTER = {{ x: {GEM_C[0]}, y: {GEM_C[1]} }};\n')
    parts.append(f'export const ICON_CENTER = {{ x: {ICON_C[0]}, y: {ICON_C[1]} }};\n')
    geo = ', '.join(f"{sh}: {{ n: {SHAPE_GEO[sh][0]}, theta0: {SHAPE_GEO[sh][1]!r}, rinWork: {rin_work[sh]}, rinIcon: {ICON_RIN[sh]} }}" for sh in SHAPES)
    parts.append(f'export const SHAPE_GEOMETRY = {{ {geo} }};\n')
    pals = ', '.join(f"{sp}: [{', '.join(repr(c) for c in GEMS[sp])}]" for sp in SPECIES)
    parts.append(f'/** items.py GEMS: 6 tones per species, darkest first. */\nexport const GEM_PALETTES: Record<string, string[]> = {{ {pals} }};\n')
    with open(MASKS_TS, 'w') as fh: fh.write('\n'.join(parts))
    print('wrote', len(out), 'generated PNGs,', len(COPY), 'copied, masks ->', os.path.relpath(MASKS_TS, ROOT))


if __name__ == '__main__':
    main()
