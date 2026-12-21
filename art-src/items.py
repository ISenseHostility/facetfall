from core import *
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'art'); os.makedirs(OUT, exist_ok=True)

GEMS = {
    'ruby':     ['#2a0610', '#5e0c1e', '#9a1730', '#d42a3c', '#f2606a', '#ffd6da'],
    'sapphire': ['#060c2e', '#11266e', '#1c48a8', '#2f6fd6', '#6aa8f4', '#e0f0ff'],
    'emerald':  ['#04200f', '#0a4a26', '#11743c', '#22b45a', '#6ae08e', '#e0ffe8'],
    'amethyst': ['#1e0630', '#43166a', '#6a2494', '#a24ad2', '#d08cf2', '#f8e8ff'],
}
METAL = {
    'gold':   ['#2a1804', '#5c3a08', '#a8680e', '#e0a21c', '#f8d25a', '#fff6cc'],
    'silver': ['#15151f', '#3c3c4e', '#6c6c80', '#a8a8bc', '#dcdce8', '#ffffff'],
    'copper': ['#200a04', '#4a1c0a', '#8a3a14', '#c8642a', '#f0965a', '#ffdcc4'],
}
CRUST = ['#160f0b', '#2a1f18', '#40312a', '#57463a', '#6f5b4a', '#8a745f', '#a68f77', '#c4ae94']
L3 = np.array([-0.55, -0.65, 0.52]); L3 = L3 / np.linalg.norm(L3)

def sparkle(arr, x, y, r, col):
    H, W = arr.shape[:2]
    for i in range(-r, r + 1):
        for (px, py) in ((x + i, y), (x, y + i)):
            if 0 <= px < W and 0 <= py < H and arr[py, px, 3]:
                arr[py, px, :3] = hx(col)

def cut_gem(s, pal):
    p = P(pal)
    yy, xx = grid(s, s); c = (s - 1) / 2; R = s / 2 - 1
    dx, dy = xx - c, yy - c
    r = np.maximum(np.maximum(abs(dx), abs(dy)), (abs(dx) + abs(dy)) / 1.4142) / R
    ins = r <= 1
    ang = np.arctan2(dy, dx) + math.pi
    n16 = 2 * math.pi / 16
    big = s >= 48
    rings = [(0.44, 0.64, 16, 0.0, 0.42), (0.64, 0.84, 16, 0.5, 0.72), (0.84, 1.01, 32, 0.0, 1.0)] if big else \
            [(0.5, 0.76, 16, 0.0, 0.55), (0.76, 1.01, 8, 0.5, 0.95)]
    tab = rings[0][0]
    b = np.zeros((s, s)); fid = np.full((s, s), -1.0)
    for i, (r0, r1, n, off, tilt) in enumerate(rings):
        m = (r >= r0) & (r < r1)
        step = 2 * math.pi / n
        f = np.floor(ang / step + off) % n
        th = (f + 0.5 - off) * step - math.pi
        nx, ny, nz = math.sin(tilt) * np.cos(th), math.sin(tilt) * np.sin(th), math.cos(tilt)
        jit = (((f + i * 31) * 7919) % 13) / 13 - 0.5
        bb = nx * L3[0] + ny * L3[1] + nz * L3[2] + jit * 0.24 - (r - (r0 + r1) / 2) * (0.5 if big else 0)
        b = np.where(m, bb, b); fid = np.where(m, f + i * 100, fid)
    tb = 0.8 - (dx + dy) / (R * 3.2)
    if big:
        band = abs((dx - dy) / R + 0.15) < 0.16
        tb = np.where(band, tb + 0.18, tb)
    b = np.where(r < tab, tb, b)
    v = np.clip((b + 0.08) / 1.2, 0, 0.999)
    tone = 1 + quant_idx(v, 5, 0.7 if s >= 96 else 0.0)
    if s >= 28:
        edge = (fid != np.roll(fid, -1, 1)) | (fid != np.roll(fid, -1, 0))
        tone = np.where(edge & (tone > 1), tone - 1, tone)
    out = rgba(p[tone], ins)
    out = outline(out, pal[0])
    if s >= 20:
        g = int(c - R * 0.3)
        sparkle(out, g, g, max(1, s // 14), pal[5])
        if big: sparkle(out, int(c + R * 0.45), int(c - R * 0.55), max(1, s // 28), pal[5])
    return out

def rough_gem(s, pal, seed=3):
    rng = np.random.default_rng(seed); p = P(pal)
    c = (s - 1) / 2
    pts = []
    for i in range(10):
        a = i / 10 * 2 * math.pi + rng.uniform(-0.2, 0.2)
        rr = rng.uniform(s * 0.30, s * 0.47)
        pts.append((c + math.cos(a) * rr, c + math.sin(a) * rr * 0.92))
    m = Image.new('L', (s, s), 0); ImageDraw.Draw(m).polygon(pts, fill=1)
    mask = np.asarray(m) > 0
    d1, d2, own, sp = voronoi(s, s, 11, seed + 5)
    nrm = rng.normal(size=(11, 3)); nrm[:, 2] = abs(nrm[:, 2]) + 0.6
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    b = nrm @ L3
    yy, xx = grid(s, s)
    # per-cell gradient across the facet + light streaks inside the crystal
    gdir = rng.normal(size=(11, 2))
    rel = ((xx - sp[own, 0]) * gdir[own, 0] + (yy - sp[own, 1]) * gdir[own, 1]) / (s * 0.5)
    streak = vnoise(s, s, max(2, s / 4), max(1.5, s / 40), seed) - 0.5
    v = 0.15 + b[own] * 0.6 + rel * 0.25 + streak * 0.12 - ((xx - c) + (yy - c)) / (s * 2.2)
    v = np.clip(v, 0, 0.999)
    tone = 1 + quant_idx(v, 4, 0.9 if s >= 40 else 0.0)
    if s >= 40:
        tone = np.where((d2 - d1) < 1.0, 1, tone)
        tone = np.where(((d2 - d1) >= 1.0) & ((d2 - d1) < 2.0) & (np.roll(own, 2, 0) != own), np.minimum(5, tone + 1), tone)
    rgb = p[tone]
    host = (own == np.argmax(sp[:, 1])) | (own == np.argmax(sp[:, 1] + sp[:, 0] * 0.3))
    hv = 0.4 + fbm(s, s, max(2, s / 10), seed) * 0.5 - (yy - c) / (s * 2)
    rgb = np.where(host[..., None], quant(hv, CRUST[2:]), rgb)
    out = outline(rgba(rgb, mask), pal[0])
    if s >= 20:
        for (gx, gy) in ((int(c - s * 0.12), int(c - s * 0.16)), (int(c + s * 0.05), int(c - s * 0.25))):
            sparkle(out, gx, gy, min(2, max(1, s // 24)), pal[5])
    return out

def geode(s, seed=4, cracked=False, ramp=CRUST):
    yy, xx = grid(s, s); c = (s - 1) / 2; R = s * 0.46
    dx, dy = (xx - c) / R, (yy - c) / R
    a = np.arctan2(dy, dx)
    rng = np.random.default_rng(seed); ph = rng.uniform(0, 6, 3)
    rm = 1 + 0.06 * (np.sin(3 * a + ph[0]) + 0.6 * np.sin(5 * a + ph[1]) + 0.4 * np.sin(9 * a + ph[2]))
    r2 = (dx * dx + dy * dy) / (rm * rm)
    ins = r2 <= 1
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    h = fbm(s, s, max(2, s / 7 if s >= 64 else s / 4), seed, 3 if s >= 64 else 2)
    gy, gx = np.gradient(h)
    k = s * 0.28
    nx, ny, nz = dx / rm - gx * k, dy / rm - gy * k, z + 0.15
    nl = np.sqrt(nx * nx + ny * ny + nz * nz)
    b = (nx * L3[0] + ny * L3[1] + nz * L3[2]) / nl
    v = 0.12 + b * 0.8 + (h - 0.5) * 0.18
    pit = vnoise(s, s, max(1.5, s / 40), max(1.5, s / 40), seed + 9) > 0.86
    v = np.where(pit, v - 0.22, v)
    out = rgba(quant(v, ramp, 0.9 if s >= 64 else 0.0), ins)
    out = outline(out, ramp[0])
    if cracked:
        im = Image.fromarray(out, 'RGBA'); d = ImageDraw.Draw(im)
        w = max(1, s // 48)
        def walk(x, y, ang, n, step, seed2):
            r2 = np.random.default_rng(seed2); pts = [(x, y)]; ang0 = ang
            for _ in range(n):
                ang += r2.uniform(-0.6, 0.6); ang = ang * 0.65 + ang0 * 0.35; x += math.cos(ang) * step; y += math.sin(ang) * step
                pts.append((x, y))
            return pts
        main = walk(c + s * 0.03, c - R * 0.95, math.pi / 2, 12, s * 0.06, 1)
        br1 = walk(*main[3], math.pi * 0.95, 4, s * 0.05, 2)
        br2 = walk(*main[5], math.pi * 0.05, 4, s * 0.05, 3)
        br3 = walk(*main[8], math.pi * 0.7, 3, s * 0.05, 4)
        for ln in (main, br1, br2, br3):
            d.line([(x + 1, y) for x, y in ln], fill=hx('#d8c6aa') + (255,), width=w)
        for ln in (main, br1, br2, br3):
            d.line(ln, fill=hx('#0a0604') + (255,), width=w + (1 if ln is main else 0))
        out = np.asarray(im).copy()
        for (px, py) in (main[2], main[4], main[6]):
            px, py = int(px), int(py)
            for (ox, oy, col) in ((0, 0, '#d08cf2'), (0, 1, '#a24ad2'), (1, 0, '#f8e8ff')):
                if out[py + oy, px + ox, 3]: out[py + oy, px + ox, :3] = hx(col)
    return out

def geode_open(s, gem='ruby'):
    out = geode(s, seed=8, chip=False)
    yy, xx = grid(s, s); c = (s - 1) / 2; R = s * 0.46
    d = np.hypot(xx - c, yy - c) / R
    rng = np.random.default_rng(3)
    agate = (d < 0.8) & (d >= 0.66)
    band = np.floor((d - 0.66) / 0.14 * 4).astype(int) % 2
    out[agate, :3] = np.where(band[agate][:, None] == 0, np.array(hx('#e8e0e8')), np.array(hx('#b8aec4')))
    cav = d < 0.66
    n = fbm(s, s, max(1.5, s / 22), 5, 2)
    v = n * 0.5 + (0.66 - d) * 0.9 + (rng.random((s, s)) - 0.5) * 0.25
    am = ['#1a0628', '#3a1460', '#6a2494', '#a24ad2', '#d08cf2', '#f8e8ff']
    cr = quant(v, am, 1.0)
    out[cav, :3] = cr[cav]
    g = cut_gem(int(s * 0.42), GEMS[gem]); gs = g.shape[0]
    paste(out, g, int(c - gs / 2 + 1), int(c - gs / 2 + 1))
    return out

def metal_shade(b, pal, s):
    return P(pal)[np.select([b < 0.1, b < 0.35, b < 0.6, b < 0.82], [1, 2, 3, 4], 5)]

def torus(s, cx, cy, rox, roy, rix, riy, pal):
    yy, xx = grid(s, s)
    ex, ey = xx - cx, yy - cy
    ro = (ex / rox) ** 2 + (ey / roy) ** 2; ri = (ex / rix) ** 2 + (ey / riy) ** 2
    band = (ro <= 1) & (ri > 1)
    rmx, rmy = (rox + rix) / 2, (roy + riy) / 2
    e = np.sqrt((ex / rmx) ** 2 + (ey / rmy) ** 2)
    t = np.clip((e - 1) / ((rox / rmx) - 1), -1, 1)
    ln = np.hypot(ex, ey) + 1e-6
    nx, ny, nz = ex / ln * t, ey / ln * t * 0.8, np.sqrt(np.clip(1 - t * t, 0, 1))
    b = nx * L3[0] + ny * L3[1] + nz * L3[2]
    b = np.where(ey < 0, b - 0.15, b)
    return rgba(metal_shade(b, pal, s), band)

def ring(s, metal='gold', gem='ruby'):
    pal = METAL[metal]
    out = torus(s, s * 0.5, s * 0.66, s * 0.40, s * 0.25, s * 0.28, s * 0.13, pal)
    out = outline(out, pal[0])
    g = cut_gem(max(7, int(s * 0.44)), GEMS[gem]); gs = g.shape[0]
    # setting
    sx, sy = int(s * 0.5 - gs / 2), int(s * 0.66 - s * 0.25 - gs * 0.72)
    cup = torus(s, s * 0.5, sy + gs * 0.82, gs * 0.42, gs * 0.18, gs * 0.2, gs * 0.07, pal)
    cup = outline(cup, pal[0])
    paste(out, cup, 0, 0)
    paste(out, g, sx, sy)
    return out

def band(s, metal='silver'):
    pal = METAL[metal]
    return outline(torus(s, s * 0.5, s * 0.55, s * 0.44, s * 0.3, s * 0.3, s * 0.16, pal), pal[0])

def pendant(s, metal='silver', gem='sapphire'):
    pal = P(METAL[metal]); out = np.zeros((s, s, 4), np.uint8)
    n = max(4, int(s * 0.42))
    for i in range(n):
        t = i / (n - 1)
        for sx in (1, -1):
            x = int(round(s * 0.5 + sx * (s * 0.44 - t * s * 0.4)))
            y = int(round(t * s * 0.4))
            col = pal[4] if i % 2 else pal[2]
            out[y, x, :3] = col; out[y, x, 3] = 255
            if s >= 48 and i % 2 == 0 and y + 1 < s: out[y + 1, x, :3] = pal[1]; out[y + 1, x, 3] = 255
    gs = max(7, int(s * 0.52))
    bz = torus(s, s * 0.5, s * 0.42 + gs * 0.55, gs * 0.6, gs * 0.6, gs * 0.46, gs * 0.46, METAL[metal])
    bail = torus(s, s * 0.5, s * 0.42, s * 0.06 + 1, s * 0.06 + 1, s * 0.03, s * 0.03, METAL[metal])
    paste(out, bail, 0, 0)
    paste(out, bz, 0, 0)
    g = cut_gem(gs, GEMS[gem])
    paste(out, g, int(s * 0.5 - gs / 2 + 0.5), int(s * 0.42 + gs * 0.55 - gs / 2 + 0.5))
    return outline(out, METAL[metal][0])

def brooch(s, metal='gold', gem='emerald'):
    pal = METAL[metal]
    yy, xx = grid(s, s); c = (s - 1) / 2
    out = torus(s, c, c, s * 0.48, s * 0.42, s * 0.33, s * 0.28, pal)
    a = np.arctan2(yy - c, xx - c)
    bead = (np.sin(a * max(8, s // 4)) > 0.55) & (out[..., 3] > 0) & (np.hypot((xx - c) / 0.48, (yy - c) / 0.42) > s * 0.92)
    out[bead, :3] = hx(pal[5])
    out = outline(out, pal[0])
    gs = max(7, int(s * 0.54)); g = cut_gem(gs, GEMS[gem])
    paste(out, g, int(c - gs / 2 + 0.5), int(c - gs / 2 + 0.5))
    return out

def earrings(s, metal='silver', gem='amethyst'):
    out = np.zeros((s, s, 4), np.uint8)
    for cx in (s * 0.27, s * 0.73):
        hp = torus(s, cx, s * 0.2, s * 0.14, s * 0.14, s * 0.09, s * 0.09, METAL[metal])
        paste(out, outline(hp, METAL[metal][0]), 0, 0)
        gs = max(6, int(s * 0.4)); g = cut_gem(gs, GEMS[gem])
        paste(out, g, int(cx - gs / 2 + 0.5), int(s * 0.32))
    return out

def ingot(s, metal):
    pal = METAL[metal]
    sk = Sketch(s)
    top = [(s * 0.22, s * 0.32), (s * 0.78, s * 0.32), (s * 0.94, s * 0.58), (s * 0.06, s * 0.58)]
    sk.poly([(s * 0.06, s * 0.58), (s * 0.94, s * 0.58), (s * 0.94, s * 0.76), (s * 0.06, s * 0.76)], pal[2])
    sk.poly([(s * 0.06, s * 0.58), (s * 0.94, s * 0.58), (s * 0.94, s * 0.66), (s * 0.06, s * 0.66)], pal[3])
    sk.poly(top, pal[4])
    sk.poly([(s * 0.26, s * 0.36), (s * 0.5, s * 0.36), (s * 0.46, s * 0.42), (s * 0.24, s * 0.42)], pal[5])
    return sk.render(pal[0])

def chain(s, metal='gold'):
    pal = METAL[metal]
    sk = Sketch(s)
    n = 6
    for i in range(n):
        t = i / (n - 1)
        cx, cy = s * (0.14 + t * 0.72), s * (0.72 - t * 0.44)
        if i % 2:
            sk.ell(cx - s * 0.1, cy - s * 0.06, cx + s * 0.1, cy + s * 0.06, pal[2], width=s * 0.05)
            sk.ell(cx - s * 0.1, cy - s * 0.06, cx + s * 0.06, cy + s * 0.02, pal[4], width=s * 0.03)
        else:
            sk.ell(cx - s * 0.06, cy - s * 0.09, cx + s * 0.06, cy + s * 0.09, pal[3], width=s * 0.05)
    return sk.render(pal[0], 0.55)

def coin(s):
    yy, xx = grid(s, s); c = (s - 1) / 2
    d = np.hypot(xx - c, yy - c)
    ins = d <= s / 2 - 0.6
    v = np.where((xx - c) + (yy - c) < -s * 0.25, 4, 3)
    if s >= 10:
        rim = (d > s / 2 - 2.4) & (d <= s / 2 - 1.4)
        v = np.where(rim, 2, v)
        v = np.where((abs(xx - c) + abs(yy - c) <= s * 0.16), 5, v)
    return outline(rgba(P(METAL['gold'])[v], ins), METAL['gold'][0])

def all_items():
    out = {}
    for g, pal in GEMS.items():
        for s in (24, 32, 48):
            out[f'gem{s}_{g}'] = cut_gem(s, pal)
    out['rough24_emerald'] = rough_gem(24, GEMS['emerald'], 2)
    out['rough128_emerald'] = rough_gem(128, GEMS['emerald'], 7)
    out['geode128_crack'] = geode(128, 4, True)
    for s in (24, 32):
        out[f'geode{s}'] = geode(s, 4)
    out['geode48_open'] = geode_open(48)
    for m in ('gold', 'silver', 'copper'):
        out[f'ingot24_{m}'] = ingot(24, m)
    out['chain24_gold'] = chain(24)
    out['band24_silver'] = band(24)
    for s in (32, 48, 96):
        out[f'ring{s}'] = ring(s)
        out[f'pendant{s}'] = pendant(s)
        out[f'brooch{s}'] = brooch(s)
        out[f'earrings{s}'] = earrings(s)
    out['coin8'] = coin(8); out['coin12'] = coin(12)
    return out

if __name__ == '__main__':
    items = all_items()
    for k, v in items.items(): save(v, f'{OUT}/{k}.png')
    # preview sheet
    sheet = np.zeros((900, 1400, 3), np.uint8); sheet[:] = hx('#120d1b')
    x = y = 10; rowh = 0
    for k, v in items.items():
        sc = 2 if v.shape[0] >= 64 else 3 if v.shape[0] >= 40 else 4
        im = np.asarray(Image.fromarray(v, 'RGBA').resize((v.shape[1] * sc, v.shape[0] * sc), Image.NEAREST))
        if x + im.shape[1] > 1390: x = 10; y += rowh + 10; rowh = 0
        paste(sheet, im, x, y); x += im.shape[1] + 10; rowh = max(rowh, im.shape[0])
    save(sheet, os.path.join(OUT, 'items_sheet.png'))

def dull_gem(s, pal):
    g = cut_gem(s, pal)
    yy, xx = grid(s, s)
    n = fbm(s, s, max(2, s / 10), 6, 2)
    f = np.zeros((s, s), np.float32)
    for (bx, by, br) in ((0.68, 0.3, 0.2), (0.3, 0.68, 0.18), (0.7, 0.72, 0.15), (0.45, 0.42, 0.08)):
        d = np.hypot(xx / s - bx, yy / s - by) / br
        f = np.maximum(f, np.clip(1.25 - d + (n - 0.5) * 0.6, 0, 1))
    haze = f + (bayer(s, s) - 0.5) * 0.5 > 0.5
    body = (g[..., 3] > 0) & np.any(g[..., :3] != np.array(hx(pal[0])), axis=2)
    m = haze & body
    rgb = g[..., :3].astype(np.int32)
    grey = rgb.mean(axis=2, keepdims=True)
    mixed = (rgb * 0.35 + grey * 0.4 + np.array([150, 146, 168]) * 0.25).astype(np.uint8)
    g[m, :3] = mixed[m]
    return g

CRUST2 = ['#160f14', '#2e2128', '#4a3638', '#665046', '#866a58', '#a88b70', '#c9ae8e']
_geode_old = geode
def geode(s, seed=4, cracked=False, ramp=None):
    if s > 48: return _geode_old(s, seed, cracked)
    ramp = CRUST2
    rng = np.random.default_rng(seed)
    yy, xx = grid(s, s); c = (s - 1) / 2; R = s * 0.45
    dx, dy = (xx - c) / R, (yy - c) / (R * 0.94)
    a = np.arctan2(dy, dx); ph = rng.uniform(0, 6, 2)
    rm = 1 + 0.045 * (np.sin(3 * a + ph[0]) + 0.7 * np.sin(5 * a + ph[1]))
    r2 = (dx * dx + dy * dy) / (rm * rm)
    ins = r2 <= 1
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    b = (dx / rm) * L3[0] + (dy / rm) * L3[1] + z * L3[2]
    v = 0.3 + b * 0.68 + (vnoise(s, s, max(2, s / 5), max(2, s / 5), seed) - 0.5) * 0.12
    n = len(ramp)
    tone = np.clip((v * (n - 1)).astype(int), 1, n - 1)
    # knobbly bumps: lit upper-left, shaded lower-right
    for i in range(max(2, s // 4)):
        ang = rng.uniform(0, 2 * math.pi); rr = rng.uniform(0, 0.78) * R
        bx, by = c + math.cos(ang) * rr, c + math.sin(ang) * rr
        br = rng.uniform(1.6, 2.8) * s / 32
        d = np.hypot(xx - bx, yy - by)
        cap = ins & (d <= br)
        up = cap & (((xx - bx) + (yy - by)) < 0)
        lo = ins & (d > br * 0.6) & (d <= br + 0.9) & (((xx - bx) + (yy - by)) > br * 0.4)
        tone = np.where(up, np.minimum(n - 1, tone + 1), tone)
        tone = np.where(lo & ~up, np.maximum(1, tone - 1), tone)
    # pits
    for i in range(max(2, s // 6)):
        px_, py_ = int(rng.uniform(c - R * 0.6, c + R * 0.6)), int(rng.uniform(c - R * 0.6, c + R * 0.6))
        if ins[py_, px_] and ins[py_ + 1, px_ + 1]:
            tone[py_, px_] = max(1, tone[py_, px_] - 2); tone[py_ + 1, px_ + 1] = min(n - 1, tone[py_ + 1, px_ + 1] + 1)
    out = outline(rgba(P(ramp)[tone], ins), ramp[0])
    return out

CHALK = ['#141018', '#2a2532', '#433d4c', '#5f5868', '#7f7783', '#a39b9c', '#c9c0b4', '#ebe2d2']
AMY = ['#1e0630', '#43166a', '#6a2494', '#a24ad2', '#d08cf2', '#f8e8ff']
_geode_v2 = geode
def geode(s, seed=4, cracked=False, ramp=None, chip=None):
    if s > 48: return _geode_v2(s, seed, cracked)
    rng = np.random.default_rng(seed)
    yy, xx = grid(s, s); c = (s - 1) / 2
    rx, ry = s * 0.46, s * 0.40
    cy = c + s * 0.03
    dx, dy = (xx - c) / rx, (yy - cy) / ry
    a = np.arctan2(dy, dx); ph = rng.uniform(0, 6, 2)
    rm = 1 + 0.035 * (np.sin(4 * a + ph[0]) + np.sin(7 * a + ph[1]))
    r2 = (dx * dx + dy * dy) / (rm * rm)
    ins = r2 <= 1
    # nodules (cauliflower crust)
    nr = max(1.6, s / 9.0) if s >= 24 else max(1.6, s / 6.0)
    pts = []
    for _ in range(400):
        px, py = rng.uniform(0, s), rng.uniform(0, s)
        if ins[int(py), int(px)] and all((px - qx) ** 2 + (py - qy) ** 2 > (nr * 1.5) ** 2 for qx, qy in pts):
            pts.append((px, py))
    pts = np.array(pts)
    d = np.stack([np.hypot(xx - px, yy - py) for px, py in pts])
    own = d.argmin(0); d1 = d.min(0)
    dsort = np.sort(d, 0); gap = dsort[1] - dsort[0] if len(pts) > 1 else np.full_like(d1, 9)
    lx, ly = (xx - pts[own, 0]) / (nr * 1.3), (yy - pts[own, 1]) / (nr * 1.3)
    lz = np.sqrt(np.clip(1 - lx * lx - ly * ly, 0, 1))
    local = lx * L3[0] + ly * L3[1] + lz * L3[2]
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    glob = (dx / rm) * L3[0] + (dy / rm) * L3[1] + z * L3[2]
    v = 0.18 + glob * 0.5 + local * 0.38
    n = len(CHALK)
    tone = np.clip((v * (n - 1)).astype(int), 1, n - 1)
    crev = gap < (0.9 if s >= 20 else 0.5)
    tone = np.where(crev, np.maximum(1, tone - (2 if s >= 20 else 1)), tone)
    out = rgba(P(CHALK)[tone], ins)
    # chipped window showing amethyst, cut into the silhouette at the upper right
    if chip is None: chip = s >= 24
    if chip:
        cx0, cy0, cr = c + rx * 0.5, cy - ry * 0.48, s * 0.19
        jag = (vnoise(s, s, 1.5, 1.5, seed + 3) - 0.5) * 2.2
        cd = np.hypot(xx - cx0, (yy - cy0) * 1.15) + jag
        win = ins & (cd < cr)
        ang = (np.arctan2(yy - cy0, xx - cx0) / (2 * math.pi)) * 8 + 0.5
        fr = ang - np.floor(ang)
        lit = fr < 0.5
        t = np.where(cd < cr * 0.38, 1, np.where(lit, 4, 3))
        t = np.where((cd > cr * 0.78) & lit, 5, t)
        t = np.where((abs(fr - 0.5) < 0.08) | (fr < 0.06), 2, t)
        out[win, :3] = P(AMY)[t][win]
        rind = ins & ~win & (cd < cr + 1.3)
        out[rind, :3] = hx(CHALK[6])
        # a few loose crystal points poking out past the rind
        out[..., 3] = np.where(ins, 255, 0)
    out = outline(out, CHALK[0])
    return out
