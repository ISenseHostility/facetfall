"""Facetfall asset build.

Copies the untouched handoff PNGs the game uses from design/gem-game-design/assets
and generates the extra states the game needs, with the handoff generators
(working copies in this folder), crystals.py (species) and gemcuts.py (cuts):

  wallface.png                    unbroken rock, no geodes, no baked hit effect
  geode_sealed.png                sealed stone icon (items.geode chip=False)
  shell_N.png                     sealed shells on the pedestal (crystals.shell_geode)
  rough_<species>.png             each species' own rough crystal, inside every shell
  gems_icon.png                   finished art, icon size: one 32x32 cell per species (row) x cut (column)
  gems_work.png                   the same at workpiece size (cut + polish)
  pad_<grit>.png                  abrasive pads for polishing
  src/generated/masks.ts          alpha masks + geometry shared with the rules
  signs.py                        the hanging sign with a workshop's steps, and the lapidary icon
  metals.py                       everything for the forge: ore, castings, tools, scenes, src/generated/metals.ts
  guild.py                        the guild's hall and icons, and the wall in the colours of the deeper shafts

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
import crystals as X
import gemcuts as G
import metals as M
import signs as N
import guild as D

ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'design', 'gem-game-design', 'assets')
DST = os.path.join(ROOT, 'src', 'assets')
MASKS_TS = os.path.join(ROOT, 'src', 'generated', 'masks.ts')
os.makedirs(DST, exist_ok=True); os.makedirs(os.path.dirname(MASKS_TS), exist_ok=True)

SPECIES = X.SPECIES
SHAPES = G.SHAPES
HANDOFF_SPECIES = ['ruby', 'sapphire', 'emerald', 'amethyst']
# facet count + angle of the first facet normal (radians, image coords: +x right, +y down)
SHAPE_GEO = {k: (v['n'], v['theta0']) for k, v in G.REGULAR.items()}
FRAME = 32
GEM_C = X.GEM_C               # rough / workpiece centre (x, y) in the 32 frame
ICON_C = (15.5, 15.5)
ICON_RIN = {k: v['rin_icon'] for k, v in G.REGULAR.items()}
SHELL_SEEDS = X.SHELL_SEEDS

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


def cut_shape(pal, shape, rin, center, frame=FRAME, edges=True, spark=2, material=None):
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
    rgb = p[tone]
    if material:
        rgb = material(rgb, tone, ins, dx, dy, np.clip(r, 0, 1))
    out = rgba(rgb, ins)
    out = outline(out, pal[0])
    if spark:
        gx, gy = int(cx - rin * 0.3), int(cy - rin * 0.3)
        sparkle(out, gx, gy, spark, pal[5])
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


def gem_art(sp, shape, icon):
    """Finished art for one species x cut, icon size (fills the frame) or workpiece size."""
    pal = X.PALETTES[sp]
    mat = X.material(sp)
    cut = CUTS[shape]
    if cut.get('regular'):
        rin = ICON_RIN[shape] if icon else G.REGULAR[shape]['rin_work']
        return cut_shape(pal, shape, rin, ICON_C if icon else GEM_C, spark=2 if icon else 1, material=mat)
    k = G.icon_scale(cut) if icon else 1.0
    return G.cut_art(pal, cut, k, ICON_C if icon else GEM_C, spark=2 if icon else 1, material=mat)


def atlas(cells):
    """Rows = species, columns = cuts, 32x32 cells."""
    a = np.zeros((len(SPECIES) * FRAME, len(SHAPES) * FRAME, 4), np.uint8)
    for i, sp in enumerate(SPECIES):
        for j, sh in enumerate(SHAPES):
            a[i * FRAME:(i + 1) * FRAME, j * FRAME:(j + 1) * FRAME] = cells[(sh, sp)]
    return a


def geometry_ts():
    """Facet table for the rules: work-size facets [angle (rad), distance], icon scale, notch."""
    rows = []
    for sh in SHAPES:
        c = CUTS[sh]
        if c.get('regular'):
            g = G.REGULAR[sh]
            rows.append(f"  {sh}: {{ regular: {g['n']}, rinWork: {g['rin_work']}, rinIcon: {g['rin_icon']}, "
                        f"iconScale: {g['rin_icon'] / g['rin_work']!r}, facets: [], notch: null }}")
            continue
        fs = []
        for a, d in c['facets']:
            if d is None:
                fs.append('null')
            else:
                fs.append(f'[{math.radians(a)!r}, {d!r}]')
        n = c['notch']
        notch = 'null'
        if n:
            notch = (f"{{ a: [{math.radians(n['a'][0])!r}, {n['a'][1]!r}], b: [{math.radians(n['b'][0])!r}, {n['b'][1]!r}], "
                     f"apex: {n['apex']!r} }}")
        rin = min(d for _, d in c['facets'] if d is not None)
        rows.append(f"  {sh}: {{ regular: 0, rinWork: {rin!r}, rinIcon: {rin * G.icon_scale(c)!r}, "
                    f"iconScale: {G.icon_scale(c)!r}, facets: [{', '.join(fs)}], notch: {notch} }}")
    return ('/** Facets of every cut at workpiece size: [normal angle (rad, 0 = +x, y down), distance (px)].\n'
            ' * null marks the notch facet (two planes, see notch). Regular cuts use n and rinWork. */\n'
            'export interface CutGeometry { regular: number; rinWork: number; rinIcon: number; iconScale: number;\n'
            '  facets: ([number, number] | null)[]; notch: { a: [number, number]; b: [number, number]; apex: number } | null }\n'
            'export const CUT_GEOMETRY: Record<string, CutGeometry> = {\n' + ',\n'.join(rows) + ',\n};\n')


CUTS = G.build_cuts()


def seg(c4):
    """One 8x10 cut-bar segment, drawn like ui4.seg (highlight, body, two shade rows, dark gap)."""
    a = np.zeros((10, 8, 4), np.uint8)
    def fill(x0, y0, x1, y1, c):
        a[y0:y1, x0:x1, :3] = hx(c)
        a[y0:y1, x0:x1, 3] = 255
    fill(0, 0, 7, 10, c4[1]); fill(0, 0, 7, 1, c4[0]); fill(0, 8, 7, 10, c4[2]); fill(0, 9, 7, 10, c4[3])
    fill(7, 0, 8, 10, '#07050c')
    return a


def main():
    for n in COPY:
        shutil.copyfile(os.path.join(SRC, n), os.path.join(DST, n))
    out = {}
    # 1) Mine wall: unbroken rock only
    out['wallface'] = wall_face4(152, 104, None, [])
    # 2) Sealed stones: the list icon (items.py geode, chip=False -> no crystal window) and
    #    rounder shells for the pedestal, so each species' rough has room for its own outline
    out['geode_sealed'] = geode(32, 4, chip=False)
    # cut bar: orange (okay) segment between the handoff's red and green
    out['ui_seg_orange'] = seg(['#ffd29a', '#f0902c', '#a8561a', '#5e2c0c'])
    shells = [X.shell_geode(sd) for sd in SHELL_SEEDS]
    for i, sh in enumerate(shells): out[f'shell_{i}'] = sh
    shell_ok = None
    for sh in shells:
        e = erode(sh[..., 3] > 0)
        shell_ok = e if shell_ok is None else (shell_ok & e)
    # 3) Every cut's workpiece (with its outline) must fit inside every rough
    core = np.zeros((FRAME, FRAME), bool)
    work_masks = {}
    for sh in SHAPES:
        m = G.inside_mask(CUTS[sh], 1.0, GEM_C)
        work_masks[sh] = m
        core |= dilate(m)
    # 4) Rough crystals per species, checked against every shell and every cut
    rough = {}
    fitted = {}
    for sp in SPECIES:
        r = X.rough_crystal(sp, erode(shell_ok), core, report=fitted)
        a = r[..., 3] > 0
        if not np.all(shell_ok[a]): raise SystemExit(f'rough {sp} pokes out of a shell')
        if not np.all(erode(a)[core]): raise SystemExit(f'rough {sp} does not hold every cut')
        rough[sp] = r
        out[f'rough_{sp}'] = r
    print('rough fit (pixels clipped by the shell, added for the cuts):', fitted)
    # 5) Finished art, icon and workpiece size
    cells_i, cells_w = {}, {}
    for sh in SHAPES:
        for sp in SPECIES:
            cells_i[(sh, sp)] = gem_art(sp, sh, True)
            cells_w[(sh, sp)] = gem_art(sp, sh, False)
    out['gems_icon'] = atlas(cells_i)
    out['gems_work'] = atlas(cells_w)
    for g in (400, 1000, 3000): out[f'pad_{g}'] = pad(32, g)
    for k, v in out.items(): save(v, os.path.join(DST, f'{k}.png'))
    # sanity: octagon icon == handoff gem art
    for sp in HANDOFF_SPECIES:
        orig = np.asarray(Image.open(os.path.join(SRC, f'gem_{sp}.png')).convert('RGBA'))
        assert np.array_equal(orig, cells_i[('octagon', sp)]), sp
    # alpha identical across species for a cut, and equal to the cut's own outline
    for sh in SHAPES:
        a0 = cells_w[(sh, 'ruby')][..., 3] > 0
        assert np.array_equal(a0, outline_mask(work_masks[sh])), sh
        for sp in SPECIES: assert np.array_equal(a0, cells_w[(sh, sp)][..., 3] > 0), (sh, sp)
    # 6) masks for the rules
    parts = ['// AUTO-GENERATED by art-src/facetfall_assets.py. Do not edit by hand.\n',
             '/* eslint-disable */\n',
             'export interface BitMask { w: number; h: number; rows: string[] }\n\n',
             ts_mask('WALL', out['wallface'][..., 3] > 0)]
    for i, sh in enumerate(shells): parts.append(ts_mask(f'SHELL_{i}', sh[..., 3] > 0))
    parts.append(f'export const SHELLS: BitMask[] = [{", ".join(f"SHELL_{i}" for i in range(len(shells)))}];\n')
    for sp in SPECIES: parts.append(ts_mask(f'ROUGH_{sp.upper()}', rough[sp][..., 3] > 0))
    parts.append('export const ROUGH: Record<string, BitMask> = { ' + ', '.join(f'{sp}: ROUGH_{sp.upper()}' for sp in SPECIES) + ' };\n')
    for sh in SHAPES: parts.append(ts_mask(f'GEMW_{sh.upper()}', cells_w[(sh, 'ruby')][..., 3] > 0))
    parts.append('export const GEMW: Record<string, BitMask> = { ' + ', '.join(f'{sh}: GEMW_{sh.upper()}' for sh in SHAPES) + ' };\n')
    parts.append(f'export const FRAME = {FRAME};\n')
    parts.append(f'export const GEM_CENTER = {{ x: {GEM_C[0]}, y: {GEM_C[1]} }};\n')
    parts.append(f'export const ICON_CENTER = {{ x: {ICON_C[0]}, y: {ICON_C[1]} }};\n')
    parts.append(geometry_ts())
    parts.append('/** Cell order of gems_icon.png and gems_work.png: rows are species, columns are cuts. */\n'
                 f'export const ATLAS = {{ species: [{", ".join(repr(s) for s in SPECIES)}], shapes: [{", ".join(repr(s) for s in SHAPES)}] }};\n')
    pals = ', '.join(f"{sp}: [{', '.join(repr(c) for c in X.PALETTES[sp])}]" for sp in SPECIES)
    parts.append(f'/** 6 tones per species, darkest first (the first four from items.py GEMS). */\nexport const GEM_PALETTES: Record<string, string[]> = {{ {pals} }};\n')
    with open(MASKS_TS, 'w') as fh: fh.write('\n'.join(parts))
    print('wrote', len(out), 'generated PNGs,', len(COPY), 'copied, masks ->', os.path.relpath(MASKS_TS, ROOT))
    # 7) signs, the forge and the guild
    N.build()
    M.build()
    D.build()


def outline_mask(m):
    """Body plus the one-pixel outline core.outline() draws around it."""
    return dilate(m)


if __name__ == '__main__':
    main()
