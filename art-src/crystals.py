"""Species art: palettes, surface materials, sealed shells and rough crystals.

Every species has its own rough silhouette and face layout (taken loosely from
its real crystal habit), so a stone can be told apart without relying on colour.
All roughs share one centre and must
  * sit inside every sealed shell with a rim of rock to spare, and
  * contain every cut's workpiece with an outline to spare,
which facetfall_assets.py checks.
"""
import math
import numpy as np
from core import hx, P, grid, quant, quant_idx, vnoise, fbm, voronoi, rgba, outline
from items import GEMS, CHALK, L3, sparkle

SPECIES = ['ruby', 'sapphire', 'emerald', 'amethyst', 'diamond', 'topaz', 'garnet', 'aquamarine',
           'opal', 'turquoise', 'agate', 'lapis']

NAMES = {'ruby': 'Ruby', 'sapphire': 'Sapphire', 'emerald': 'Emerald', 'amethyst': 'Amethyst',
         'diamond': 'Diamond', 'topaz': 'Topaz', 'garnet': 'Garnet', 'aquamarine': 'Aquamarine',
         'opal': 'Opal', 'turquoise': 'Turquoise', 'agate': 'Agate', 'lapis': 'Lapis lazuli'}

# 6 tones each, darkest first (the darkest is the outline). The first four are the handoff's.
PALETTES = dict(GEMS)
PALETTES.update({
    'diamond':    ['#151926', '#464f68', '#8995ae', '#c3cde0', '#e7edf7', '#ffffff'],
    'topaz':      ['#2a1204', '#693006', '#a85a0c', '#df8b1b', '#f7bf4f', '#fff1cb'],
    'garnet':     ['#1a0507', '#3d0c11', '#67141b', '#8d2425', '#bb4a3f', '#e9b09f'],
    'aquamarine': ['#08202c', '#0f4a5f', '#1d7893', '#45adca', '#93dbed', '#e7faff'],
    'opal':       ['#211a26', '#695a71', '#ab9bb3', '#dbcedf', '#f1e9f3', '#fffdfe'],
    'turquoise':  ['#06221c', '#0d4d3f', '#19806a', '#2fb395', '#6ddfc1', '#cffff0'],
    'agate':      ['#200c06', '#4d200e', '#893e1a', '#c3692e', '#e7a369', '#fae5cb'],
    'lapis':      ['#070826', '#131a5b', '#1f2e95', '#2f47c3', '#5b73e1', '#c3cefb'],
})

OPAQUE = {'opal', 'turquoise', 'agate', 'lapis'}


def hash01(x, y, seed):
    """Deterministic per-pixel noise in [0, 1)."""
    x = x.astype(np.int64)
    y = y.astype(np.int64)
    h = (x * 374761393 + y * 668265263 + seed * 2246822519) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return (h % 10007) / 10007.0


# ---------------------------------------------------------------- materials

FIRE = [('#ff7aa8', '#c4467a'), ('#72f0ae', '#2fae72'), ('#7ab8ff', '#3a74d6'), ('#ffb54e', '#cc7a1e'),
        ('#c992ff', '#8a4fd6')]
MATRIX = ('#2c2217', '#5b4630')
PYRITE = ('#f3c94b', '#a87a1c')
CALCITE = '#c9cde3'
DIAMOND_FIRE = ['#ffd2ee', '#cff5ff', '#fff1b9']
AGATE_CREAM = ['#2d2018', '#6e5a48', '#ac9680', '#dccab4', '#f3e8da', '#fffaf2']


def material(species, seed=0):
    """Returns f(rgb, tone, mask, dx, dy, r) -> rgb, or None for a plain species.
    r is a 0..1 distance from the middle to the edge (used for agate bands)."""
    pal = P(PALETTES[species])
    if species == 'opal':
        def f(rgb, tone, m, dx, dy, r):
            H, W = m.shape
            yy, xx = grid(H, W)
            _, _, own, _ = voronoi(H, W, 9, 40 + seed)
            fl = vnoise(H, W, 2.4, 2.4, 7 + seed) > 0.68
            rgb = rgb.copy()
            for k, (lt, dk) in enumerate(FIRE):
                sel = m & fl & (own % len(FIRE) == k) & (tone >= 2)
                rgb[sel & (tone >= 4)] = hx(lt)
                rgb[sel & (tone < 4)] = hx(dk)
            return rgb
        return f
    if species == 'turquoise':
        def f(rgb, tone, m, dx, dy, r):
            H, W = m.shape
            d1, d2, own, _ = voronoi(H, W, 9, 60 + seed)
            vein = m & ((d2 - d1) < 0.9)
            rgb = rgb.copy()
            rgb[vein & (tone <= 3)] = hx(MATRIX[0])
            rgb[vein & (tone > 3)] = hx(MATRIX[1])
            return rgb
        return f
    if species == 'agate':
        cream = P(AGATE_CREAM)
        def f(rgb, tone, m, dx, dy, r):
            H, W = m.shape
            wob = vnoise(H, W, 5, 5, 80 + seed) - 0.5
            t = r * 4.2 + wob * 0.9
            band = np.floor(t).astype(int) % 4
            shift = np.array([0, 1, -1, 0])[band]
            t2 = np.clip(tone + shift, 1, 5)
            out = np.where((band == 3)[..., None], cream[t2], pal[t2])
            return np.where(m[..., None], out, rgb).astype(np.uint8)
        return f
    if species == 'lapis':
        def f(rgb, tone, m, dx, dy, r):
            H, W = m.shape
            yy, xx = grid(H, W)
            h = hash01(xx, yy, 91 + seed)
            streak = vnoise(H, W, 1.6, 6, 33 + seed) > 0.8
            rgb = rgb.copy()
            rgb[m & streak & (tone >= 2)] = hx(CALCITE)
            gold = m & (h > 0.93) & (tone >= 2)
            rgb[gold & (tone >= 3)] = hx(PYRITE[0])
            rgb[gold & (tone < 3)] = hx(PYRITE[1])
            return rgb
        return f
    if species == 'diamond':
        def f(rgb, tone, m, dx, dy, r):
            H, W = m.shape
            yy, xx = grid(H, W)
            h = hash01(xx, yy, 17 + seed)
            rgb = rgb.copy()
            for k, c in enumerate(DIAMOND_FIRE):
                rgb[m & (tone >= 4) & (h > 0.97 + k * 0.009) & (h <= 0.979 + k * 0.009)] = hx(c)
            return rgb
        return f
    return None


# ---------------------------------------------------------------- sealed shells

SHELL_SEEDS = [4, 7, 12, 19]
SHELL_C = (15.5, 16.0)
SHELL_R = (14.25, 14.0)
SHELL_WOB = 0.02


def shell_geode(seed, s=32):
    """The handoff's small geode (items.geode, cauliflower crust) with a rounder, fuller
    outline, so the stone inside has room for a recognisable silhouette."""
    rng = np.random.default_rng(seed)
    yy, xx = grid(s, s)
    c, cy = SHELL_C
    rx, ry = SHELL_R
    dx, dy = (xx - c) / rx, (yy - cy) / ry
    a = np.arctan2(dy, dx)
    ph = rng.uniform(0, 6, 2)
    rm = 1 + SHELL_WOB * (np.sin(4 * a + ph[0]) + np.sin(7 * a + ph[1]))
    r2 = (dx * dx + dy * dy) / (rm * rm)
    ins = r2 <= 1
    nr = max(1.6, s / 9.0)
    pts = []
    for _ in range(400):
        px, py = rng.uniform(0, s), rng.uniform(0, s)
        if ins[int(py), int(px)] and all((px - qx) ** 2 + (py - qy) ** 2 > (nr * 1.5) ** 2 for qx, qy in pts):
            pts.append((px, py))
    pts = np.array(pts)
    d = np.stack([np.hypot(xx - px, yy - py) for px, py in pts])
    own = d.argmin(0)
    dsort = np.sort(d, 0)
    gap = dsort[1] - dsort[0]
    lx, ly = (xx - pts[own, 0]) / (nr * 1.3), (yy - pts[own, 1]) / (nr * 1.3)
    lz = np.sqrt(np.clip(1 - lx * lx - ly * ly, 0, 1))
    local = lx * L3[0] + ly * L3[1] + lz * L3[2]
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    glob = (dx / rm) * L3[0] + (dy / rm) * L3[1] + z * L3[2]
    v = 0.18 + glob * 0.5 + local * 0.38
    n = len(CHALK)
    tone = np.clip((v * (n - 1)).astype(int), 1, n - 1)
    tone = np.where(gap < 0.9, np.maximum(1, tone - 2), tone)
    out = rgba(P(CHALK)[tone], ins)
    return outline(out, CHALK[0])


# ---------------------------------------------------------------- rough crystals

GEM_C = (15.5, 16.5)


def polar(pts):
    """[(angle_deg, radius)] -> [(x, y)] relative to the centre."""
    return [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a, r in pts]


def inside_poly(px, py, poly):
    """Even-odd point in polygon for arrays of points."""
    ins = np.zeros(px.shape, bool)
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i][:2]
        x2, y2 = poly[(i + 1) % n][:2]
        cond = (y1 > py) != (y2 > py)
        xint = (x2 - x1) * (py - y1) / ((y2 - y1) if y2 != y1 else 1e-9) + x1
        ins ^= cond & (px < xint)
    return ins


def newell(face):
    nx = ny = nz = 0.0
    for i in range(len(face)):
        x1, y1, z1 = face[i]
        x2, y2, z2 = face[(i + 1) % len(face)]
        nx += (y1 - y2) * (z1 + z2)
        ny += (z1 - z2) * (x1 + x2)
        nz += (x1 - x2) * (y1 + y2)
    n = np.array([nx, ny, nz])
    n /= np.linalg.norm(n) + 1e-9
    if n[2] < 0:
        n = -n
    return n


def fan(apex, ring):
    """Triangles/quads from an apex (x, y, z) to consecutive ring points."""
    return [[apex, ring[i], ring[(i + 1) % len(ring)]] for i in range(len(ring))]


def ring3(pts2, z):
    return [(x, y, z) for x, y in pts2]


def table_and_bevels(outer, inner, z_in, z_out=0.0):
    """A flat table (inner polygon) joined to the outline by one bevel per side."""
    faces = [ring3(inner, z_in)]
    n = len(outer)
    for i in range(n):
        j = (i + 1) % n
        faces.append([(*outer[i], z_out), (*outer[j], z_out), (*inner[j], z_in), (*inner[i], z_in)])
    return faces


def scale_pts(pts, k, ox=0.0, oy=0.0):
    return [(x * k + ox, y * k + oy) for x, y in pts]


def design(species):
    """Faces [(x, y, z)...] of the rough as seen from above, and its shading kind."""
    if species == 'diamond':
        # octahedron: four sharp points, four faces meeting in an X
        tips = polar([(-90, 12.3), (0, 12.4), (90, 11.4), (180, 12.4)])
        mids = polar([(-45, 10.6), (45, 10.4), (135, 10.4), (225, 10.6)])
        apex = (-0.6, -0.8, 9.0)
        faces = []
        for i in range(4):
            faces.append([apex, (*tips[i], 0), (*mids[i], 0), (*tips[(i + 1) % 4], 0)])
        return faces, 'facet'
    if species == 'ruby':
        # trigonal tablet: three rounded points, a flat triangular table, bevels
        outer = polar([(-90, 12.2), (-30, 10.5), (30, 12.1), (90, 10.4), (150, 12.1), (210, 10.5)])
        inner = scale_pts(outer, 0.52, -0.3, -0.4)
        return table_and_bevels(outer, inner, 5.0), 'facet'
    if species == 'sapphire':
        # hexagonal barrel lying down: points left and right, three long prism faces
        top, bot = -10.3, 10.2
        L, R = -12.6, 12.6
        sh = 8.4
        mid1, mid2 = -3.3, 3.6
        faces = [
            [(-sh, top, 2), (sh, top, 2), (sh + 1.2, mid1, 6), (-sh - 1.2, mid1, 6)],
            [(-sh - 1.2, mid1, 6), (sh + 1.2, mid1, 6), (sh + 1.0, mid2, 6), (-sh - 1.0, mid2, 6)],
            [(-sh - 1.0, mid2, 6), (sh + 1.0, mid2, 6), (sh, bot, 2), (-sh, bot, 2)],
            [(sh, top, 2), (R, 0.2, 0), (sh + 1.2, mid1, 6)],
            [(sh + 1.2, mid1, 6), (R, 0.2, 0), (sh + 1.0, mid2, 6)],
            [(sh + 1.0, mid2, 6), (R, 0.2, 0), (sh, bot, 2)],
            [(-sh, top, 2), (-sh - 1.2, mid1, 6), (L, 0.2, 0)],
            [(-sh - 1.2, mid1, 6), (-sh - 1.0, mid2, 6), (L, 0.2, 0)],
            [(-sh - 1.0, mid2, 6), (-sh, bot, 2), (L, 0.2, 0)],
        ]
        return faces, 'facet'
    if species == 'emerald':
        # upright hexagonal prism: flat top, square shoulders, vertical prism faces
        T, B, W = -11.2, 10.9, 11.6
        c = 3.2
        xs = [-W, -4.2, 3.9, W]
        faces = [
            [(xs[0] + c, T, 3), (xs[1], T - 0.0, 6), (xs[1], B, 6), (xs[0] + c, B, 3), (xs[0], B - c, 1), (xs[0], T + c, 1)],
            [(xs[1], T, 6), (xs[2], T, 7), (xs[2], B, 7), (xs[1], B, 6)],
            [(xs[2], T, 7), (xs[3] - c, T, 3), (xs[3], T + c, 1), (xs[3], B - c, 1), (xs[3] - c, B, 3), (xs[2], B, 7)],
        ]
        return faces, 'facet'
    if species == 'amethyst':
        # crystal point: pyramid tip at the top, prism below
        tip = (0.4, -13.0, 4)
        sl, sr = (-11.3, -4.6, 2), (11.4, -4.4, 2)
        ml = (-3.0, -3.2, 6)
        mr = (3.6, -3.0, 6)
        bl, br = (-11.0, 8.3, 1), (11.0, 8.4, 1)
        bml, bmr = (-3.0, 10.6, 6), (3.6, 10.6, 6)
        bll, brr = (-8.0, 10.6, 2), (8.3, 10.6, 2)
        faces = [
            [tip, ml, sl],
            [tip, mr, ml],
            [tip, sr, mr],
            [sl, ml, bml, bll, bl],
            [ml, mr, bmr, bml],
            [mr, sr, br, brr, bmr],
        ]
        return faces, 'facet'
    if species == 'topaz':
        # prism leaning up and to the right, ending in a chisel point; flat broken base
        ang = math.radians(-52)
        ax, ay = math.cos(ang), math.sin(ang)
        px, py = -ay, ax
        def P2(t, s):
            return (t * ax + s * px, t * ay + s * py)
        base, shoulder, tip, w = -10.4, 4.2, 12.6, 9.6
        faces = [
            [(*P2(base, -w), 1), (*P2(shoulder, -w), 2), (*P2(shoulder + 1.0, -2.2), 6), (*P2(base, -2.4), 6)],
            [(*P2(base, -2.4), 6), (*P2(shoulder + 1.0, -2.2), 6), (*P2(shoulder + 0.6, 3.0), 7), (*P2(base, 3.2), 7)],
            [(*P2(base, 3.2), 7), (*P2(shoulder + 0.6, 3.0), 7), (*P2(shoulder, w), 2), (*P2(base, w), 1)],
            [(*P2(shoulder, -w), 2), (*P2(tip, -0.6), 4), (*P2(shoulder + 1.0, -2.2), 6)],
            [(*P2(shoulder + 1.0, -2.2), 6), (*P2(tip, -0.6), 4), (*P2(shoulder + 0.6, 3.0), 7)],
            [(*P2(shoulder + 0.6, 3.0), 7), (*P2(tip, -0.6), 4), (*P2(shoulder, w), 2)],
        ]
        return faces, 'facet'
    if species == 'garnet':
        # dodecahedral ball: a diamond-shaped face in the middle, four faces around it
        outer = polar([(-90, 11.3), (-45, 11.7), (0, 12.1), (45, 11.4), (90, 10.9), (135, 11.4), (180, 12.1), (225, 11.7)])
        inner = [(0.0, -6.0), (5.6, -0.4), (0.0, 5.4), (-5.6, -0.4)]
        faces = [ring3(inner, 8.0)]
        for i in range(4):
            a, b = inner[i], inner[(i + 1) % 4]
            o0, o1, o2 = outer[2 * i], outer[2 * i + 1], outer[(2 * i + 2) % 8]
            faces.append([(*a, 8.0), (*o0, 0.0), (*o1, 0.0), (*o2, 0.0), (*b, 8.0)])
        return faces, 'facet'
    if species == 'aquamarine':
        # long prism lying on a diagonal, flat ends, stripes along its length
        ang = math.radians(27)
        ax, ay = math.cos(ang), math.sin(ang)
        px, py = -ay, ax
        Lh, Wh = 13.1, 9.3
        def P2(t, s):
            return (t * ax + s * px, t * ay + s * py)
        cut = 3.6
        faces = []
        bands = [(-Wh, -3.2, 2), (-3.2, 3.0, 7), (3.0, Wh, 2)]
        for s0, s1, z in bands:
            l0 = Lh - (cut if s0 <= -Wh + 0.01 else 0)
            l1 = Lh - (cut if s1 >= Wh - 0.01 else 0)
            faces.append([(*P2(-l0, s0), z), (*P2(l0, s0), z), (*P2(l1, s1), z), (*P2(-l1, s1), z)])
        return faces, 'facet'
    if species == 'lapis':
        # broken blocky chunk: a few big flat faces, irregular outline
        o = [(-11.6, -7.2), (-2.0, -11.0), (9.8, -9.4), (12.3, -1.0), (10.2, 8.6), (-1.0, 10.9), (-10.6, 8.0), (-12.6, 0.6)]
        k = (0.6, -1.4)
        faces = [
            [(*o[0], 1), (*o[1], 2), (*o[2], 2), (k[0] + 2.0, k[1] - 1.4, 6), (k[0] - 3.4, k[1], 6)],
            [(*o[2], 2), (*o[3], 1), (*o[4], 1), (k[0] + 3.2, k[1] + 5.4, 6), (k[0] + 2.0, k[1] - 1.4, 6)],
            [(*o[4], 1), (*o[5], 2), (*o[6], 1), (k[0] - 4.2, k[1] + 5.2, 6), (k[0] + 3.2, k[1] + 5.4, 6)],
            [(*o[6], 1), (*o[7], 2), (*o[0], 1), (k[0] - 3.4, k[1], 6), (k[0] - 4.2, k[1] + 5.2, 6)],
            [(k[0] - 3.4, k[1], 6), (k[0] + 2.0, k[1] - 1.4, 6), (k[0] + 3.2, k[1] + 5.4, 6), (k[0] - 4.2, k[1] + 5.2, 6)],
        ]
        return faces, 'facet'
    if species == 'opal':
        # smooth bean: a gentle dent along the top
        pts = []
        for i in range(72):
            a = i / 72 * 2 * math.pi
            r = 11.7 + 0.5 * math.cos(2 * a)
            dent = 1.7 * math.exp(-((math.remainder(a + math.pi / 2, 2 * math.pi)) / 0.42) ** 2)
            pts.append((r * math.cos(a), (r - dent) * math.sin(a) * 0.98 + 0.3))
        return [ring3(pts, 0)], 'smooth'
    if species == 'turquoise':
        # lumpy nugget: six rounded bumps
        pts = []
        for i in range(90):
            a = i / 90 * 2 * math.pi
            bump = abs(math.cos(3 * (a + 0.3)))
            r = 10.4 + 1.9 * bump ** 0.6
            pts.append((r * math.cos(a), r * math.sin(a)))
        return [ring3(pts, 0)], 'lumpy'
    if species == 'agate':
        # sliced nodule: domed top, flat sawn base
        pts = []
        for i in range(90):
            a = -math.pi + i / 89 * math.pi
            pts.append((12.3 * math.cos(a), 12.0 * math.sin(a) + 0.4))
        pts += [(12.3, 5.0), (10.8, 10.3), (-10.8, 10.3), (-12.3, 5.0)]
        return [ring3(pts, 0)], 'smooth'
    raise KeyError(species)


def fit(fid, allowed, core):
    """Clip a face map to `allowed` and grow it over `core` (nearest face wins).
    Returns the new map and how many pixels were cut off / added."""
    clipped = int(((fid >= 0) & ~allowed).sum())
    fid = np.where(allowed, fid, -1)
    need = core & (fid < 0)
    added = int(need.sum())
    while need.any():
        grown = fid.copy()
        for oy, ox in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nb = np.roll(np.roll(fid, oy, 0), ox, 1)
            grown = np.where((grown < 0) & need & (nb >= 0), nb, grown)
        fid = grown
        need = core & (fid < 0)
    return fid, clipped, added


def rough_crystal(species, allowed=None, core=None, center=GEM_C, frame=32, light_seed=0, report=None):
    pal = PALETTES[species]
    p = P(pal)
    faces, kind = design(species)
    yy, xx = grid(frame, frame)
    dx, dy = xx - center[0], yy - center[1]
    fid = np.full((frame, frame), -1)
    for i, f in enumerate(faces):
        fid = np.where((fid < 0) & inside_poly(dx, dy, f), i, fid)
    if allowed is not None:
        fid, clipped, added = fit(fid, allowed, core)
        if report is not None:
            report[species] = (clipped, added)
    body = fid >= 0
    streak = vnoise(frame, frame, 8, 1.6, 3 + light_seed) - 0.5
    if kind == 'facet':
        b = np.zeros((frame, frame))
        for i, f in enumerate(faces):
            n = newell(f)
            jit = ((i * 7919) % 13) / 13 - 0.5
            b = np.where(fid == i, n @ L3 + jit * 0.1, b)
        v = 0.3 + b * 0.62 + streak * 0.14 - (dx + dy) / (frame * 2.6)
        tone = 1 + quant_idx(np.clip(v, 0, 0.999), 4, 0.0)
        # crisp ridges: the lit side of every edge between faces gets one lighter tone
        ridge = ((fid != np.roll(fid, -1, 1)) | (fid != np.roll(fid, -1, 0))) & body
        ridge &= (np.roll(fid, -1, 1) >= 0) & (np.roll(fid, -1, 0) >= 0)
        tone = np.where(ridge, np.minimum(5, tone + 1), tone)
    else:
        # smooth or lumpy surface: a dome over the silhouette
        dist = np.zeros((frame, frame))
        cur = body.copy()
        for k in range(16):
            dist += cur
            e = cur.copy()
            for oy, ox in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                e &= np.roll(np.roll(cur, oy, 0), ox, 1)
            cur = e
        hgt = np.sqrt(np.clip(dist / 6.0, 0, 1)) * 6.0
        if kind == 'lumpy':
            hgt = hgt + (vnoise(frame, frame, 3.2, 3.2, 21) - 0.5) * 2.4
        gy, gx = np.gradient(hgt)
        nz = np.ones_like(hgt) * 1.1
        nl = np.sqrt(gx * gx + gy * gy + nz * nz)
        b = (-gx * L3[0] - gy * L3[1] + nz * L3[2]) / nl
        v = 0.2 + b * 0.7 + streak * 0.06
        tone = 1 + quant_idx(np.clip(v, 0, 0.999), 4, 0.5)
        # glossy highlight on the upper left
        hl = ((dx + 4.5) / 2.4) ** 2 + ((dy + 5.0) / 1.6) ** 2 < 1
        tone = np.where(hl & body, 5, tone)
    rgb = p[tone]
    mat = material(species, light_seed)
    if mat:
        rr = np.clip(np.hypot(dx / 12.3, dy / 11.5), 0, 1)
        rgb = mat(rgb, tone, body, dx, dy, rr)
    out = outline(rgba(rgb, body), pal[0])
    if kind == 'facet' and species not in ('lapis',):
        for gx_, gy_ in ((int(center[0] - 4), int(center[1] - 5)), (int(center[0] + 2), int(center[1] - 8))):
            sparkle(out, gx_, gy_, 1, pal[5])
    return out
