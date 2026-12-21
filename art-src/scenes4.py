"""Backgrounds, props and UI at a 4x pixel scale (each art pixel = 4 css px)."""
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from scenes import *
from scenes import rock_value as _rv
from items import geode, cut_gem, rough_gem, GEMS
O = os.path.join(HERE, 'out', 'art32'); os.makedirs(O, exist_ok=True)

def I(v, mn=1): return max(mn, int(round(v)))

def plank(H, W, pw, seed, vertical=True, lo=0.45, hi=0.62, seams=True):
    yy, xx = grid(H, W)
    a, b = (xx, yy) if vertical else (yy, xx)
    idx = (a // pw).astype(int)
    rng = np.random.default_rng(seed)
    off = rng.uniform(0, 100, idx.max() + 2)[idx]
    seg = ((b + off) // (pw * 6)).astype(int)
    key = idx * 97 + seg
    tone = lo + (hi - lo) * (((key * 2654435761) % 1000) / 1000.0)
    grain = vnoise(H, W, 14, 1.5, seed) if vertical else vnoise(H, W, 1.5, 14, seed)
    v = tone + (grain - 0.5) * 0.2
    w = a % pw
    v = np.where(w == 1, v + 0.1, v); v = np.where(w == 0, 0.12, v)
    if seams: v = np.where(((b + off) % (pw * 6)) < 1, 0.15, v)
    return v

def bricks(H, W, bw, bh, seed, lo=0.38, hi=0.58):
    yy, xx = grid(H, W)
    row = (yy // bh).astype(int); off = (row % 2) * (bw // 2)
    col = ((xx + off) // bw).astype(int)
    key = row * 131 + col
    tone = lo + (hi - lo) * (((key * 2654435761) % 1000) / 1000.0)
    v = tone + (fbm(H, W, 3, seed, 2) - 0.5) * 0.14
    ly, lx = yy % bh, (xx + off) % bw
    v = np.where((ly == 1) | (lx == 1), v + 0.1, v)
    return np.where((ly == 0) | (lx == 0), 0.1, v)

def rockv(H, W, area, seed, lo, hi):
    d1, d2, own, pts = voronoi(H, W, max(8, int(W * H / area)), seed, 1.2)
    rng = np.random.default_rng(seed)
    n = len(pts)
    tone = rng.uniform(lo, hi, n)[own]
    edge = (d2 - d1) < 1.0
    up = (np.roll(edge, 1, 0) | np.roll(edge, 1, 1)) & ~edge
    v = tone + (fbm(H, W, 3, seed + 1, 2) - 0.5) * 0.1
    yy, xx = grid(H, W)
    v -= ((yy - pts[own, 1]) + (xx - pts[own, 0])) / (math.sqrt(area) * 6)
    v = np.where(up, v + 0.14, v)
    return np.where(edge, 0.12, v)

def lamp_sprite(s):
    a = np.zeros((s, s, 4), np.uint8)
    def f(x0, y0, x1, y1, c): a[y0:y1, x0:x1, :3] = hx(c); a[y0:y1, x0:x1, 3] = 255
    f(1, 0, s - 1, 1, '#4a4a5e'); f(1, 1, s - 1, s - 1, '#ffb53a'); f(2, 2, s - 2, s - 2, '#ffd36b'); f(s // 2 - 1, 2, s // 2 + 1, s - 3, '#fff4c0')
    f(0, s - 1, s, s, '#4a4a5e')
    return outline(a)

def torch_s(h):
    a = np.zeros((h, 5, 4), np.uint8)
    def p(x, y, c): a[y, x, :3] = hx(c); a[y, x, 3] = 255
    for y in range(4, h): p(2, y, '#8c5d38')
    for x in range(1, 4): p(x, h - 3, '#4a4a5e')
    for (x, y, c) in ((2, 0, '#e8602a'), (1, 1, '#e8602a'), (2, 1, '#ffb53a'), (3, 1, '#e8602a'), (1, 2, '#ffb53a'), (2, 2, '#fff4c0'), (3, 2, '#ffb53a'), (2, 3, '#ffb53a')):
        p(x, y, c)
    return outline(a)

def mine4(W, H, m):
    S = Scene(W, H, 0.55)
    pw, x0, bh = (3, 2, 3) if m else (11, 17, 8)
    lxs = [W - x0 - pw - 9] if m else [x0 + pw + 11, W - x0 - pw - 19]
    ls = 6 if m else 8
    for x in lxs: S.glow(x + ls / 2, bh + 6 + ls, W * (0.55 if m else 0.3), 1.1)
    S.vignette(0.6)
    rv = rockv(H, W, 130, 11, 0.3, 0.46)
    rv = np.where((S.yy >= bh) & (S.yy < bh + 3), rv * 0.55, rv)
    S.paint(S.all(), rv, ROCK)
    ft = int(H * 0.87)
    S.paint(S.yy >= ft, 0.45 + (fbm(H, W, 1.5, 5, 1) - 0.5) * 0.5 + np.where(S.yy == ft, 0.15, 0), GROUND)
    r1, r2 = ft + I((H - ft) * 0.35), ft + I((H - ft) * 0.75)
    sl = (S.yy >= r1 - 1) & (S.yy <= r2 + 1) & ((S.xx % (5 if m else 8)) < 2)
    S.paint(sl, np.full((H, W), 0.5), WOODR)
    for r in (r1, r2): S.paint(S.yy == r, np.full((H, W), 0.8), STEEL)
    wv = plank(H, W, pw, 4, True, 0.5, 0.6, False)
    for px in (x0, W - x0 - pw):
        post = (S.xx >= px) & (S.xx < px + pw) & (S.yy >= bh) & (S.yy < H * 0.93)
        S.paint(post, wv + np.where(S.xx == px, 0.12, 0) - np.where(S.xx == px + pw - 1, 0.14, 0), WOODR)
    beam = (S.yy < bh) & (S.xx >= x0 - 1) & (S.xx < W - x0 + 1)
    S.paint(beam, np.where(S.yy == bh - 1, 0.22, np.where(S.yy == 0, 0.7, plank(H, W, bh, 6, False, 0.5, 0.6, False))), WOODR)
    for x in lxs:
        S.paint((S.xx == int(x + ls / 2)) & (S.yy >= bh) & (S.yy < bh + 5), np.full((H, W), 0.5), STEEL, lit=False)
        S.sprite(lamp_sprite(ls), x, bh + 5)
    rng = np.random.default_rng(4)
    for i in range(6 if m else 14):
        cx = rng.uniform(0, W); cy = ft + rng.uniform(-1, 2); r = rng.uniform(1, 2.4)
        mk = ((S.xx - cx) ** 2 + ((S.yy - cy) * 1.6) ** 2) < r * r
        S.paint(mk, 0.55 - (S.yy - cy) / (r * 4), ROCK)
    return S.rgb

def smash4(W, H, m):
    S = Scene(W, H, 0.5)
    tx = [W * 0.08, W * 0.92] if m else [W * 0.06, W * 0.94]
    ty = int(H * 0.3)
    for x in tx: S.glow(x, ty, W * (0.45 if m else 0.22), 1.15)
    S.glow(W / 2, H * 0.78, W * (0.6 if m else 0.3), 0.55, 2.5)
    S.vignette(0.5)
    fy = int(H * 0.76)
    S.paint(S.yy < fy, bricks(H, W, 8 if m else 12, 4 if m else 5, 3), ROCK)
    S.paint(S.yy >= fy, plank(H, W, 4 if m else 5, 7, False, 0.42, 0.56), WOODR)
    S.paint(S.yy == fy, np.full((H, W), 0.15), WOODR)
    for x in tx: S.sprite(torch_s(12 if not m else 10), int(x) - 2, ty - 4)
    if not m:
        x1, x2 = int(W * 0.1), int(W * 0.26)
        for sy, gs in ((int(H * 0.5), (10, 12, 10, 12)), (int(H * 0.28), (9, 9))):
            S.paint((S.yy >= sy) & (S.yy < sy + 2) & (S.xx >= x1) & (S.xx < x2), np.where(S.yy == sy, 0.75, 0.45), WOODR)
            n = len(gs)
            for i, g in enumerate(gs):
                gg = geode(g, 10 + i + sy); S.sprite(gg, x1 + 3 + i * ((x2 - x1 - 6) // n), sy - g + 1)
    return S.rgb

def bench4(S, top, m):
    W, H = S.W, S.H; th = 3 if m else 4
    S.paint((S.yy >= top) & (S.yy < top + th), np.where(S.yy == top, 0.85, plank(H, W, th, 9, False, 0.62, 0.7)), WOODR)
    S.paint(S.yy >= top + th, np.where(S.yy == top + th, 0.12, plank(H, W, 5 if m else 7, 12, False, 0.34, 0.46)), WOODR)

def cut4(W, H, m):
    S = Scene(W, H, 0.42)
    lx = W // 2; top = int(H * (0.66 if m else 0.62)); sh = 10 if m else 13
    S.glow(lx, sh + 3, W * 0.12, 1.2); S.glow(lx, top, W * (0.5 if m else 0.3), 0.9, 3.0)
    cone = (abs(S.xx - lx) < (S.yy - sh) * (0.55 if m else 0.62) + 3) & (S.yy > sh) & (S.yy < top)
    S.light += np.where(cone, 0.28, 0)
    S.vignette(0.55)
    S.paint(S.yy < top, plank(H, W, 6 if m else 8, 5, True, 0.36, 0.48), WOODR)
    bench4(S, top, m)
    S.paint((S.xx == lx) & (S.yy < sh - 4), np.full((H, W), 0.3), STEEL, lit=False)
    hw = 5 if m else 7
    shade = (S.yy >= sh - 4) & (S.yy < sh) & (abs(S.xx - lx + 0.5) < (S.yy - (sh - 4)) * (hw / 4) + 1.5)
    S.paint(shade, 0.5 - (S.xx - lx) / (hw * 3) + np.where(S.yy == sh - 4, 0.2, 0), ['#06140e', '#0c2a1e', '#16442f', '#246647', '#3a8a62', '#62b088'], lit=False)
    S.paint((abs(S.xx - lx + 0.5) < 1.5) & (S.yy == sh), np.full((H, W), 0.99), ['#fff4c0'], lit=False)
    if not m:
        cx0, cy0, cw, ch = int(W * 0.08), int(H * 0.2), 34, 28
        S.paint((S.xx >= cx0) & (S.xx < cx0 + cw) & (S.yy >= cy0) & (S.yy < cy0 + ch), np.full((H, W), 0.55), WOODR)
        S.paint((S.xx >= cx0 + 2) & (S.xx < cx0 + cw - 2) & (S.yy >= cy0 + 2) & (S.yy < cy0 + ch - 2), np.full((H, W), 0.62),
                ['#1c1712', '#3a3126', '#5e5140', '#8a7a62', '#b8a888', '#e0d4b8'])
        for i, g in enumerate(('ruby', 'sapphire', 'emerald', 'amethyst')):
            S.sprite(cut_gem(8, GEMS[g]), cx0 + 5 + (i % 2) * 15, cy0 + 4 + (i // 2) * 11)
        for i, x in enumerate((int(W * 0.82), int(W * 0.86), int(W * 0.9))):
            ln = 16 + i * 3; y0 = int(H * 0.18)
            S.paint((S.xx >= x) & (S.xx < x + 2) & (S.yy >= y0) & (S.yy < y0 + ln), 0.55 + np.where(S.xx == x, 0.2, 0), STEEL)
            S.paint((S.xx >= x) & (S.xx < x + 2) & (S.yy >= y0 + ln) & (S.yy < y0 + ln + 6), np.full((H, W), 0.55), WOODR)
    xs = (W * 0.06, W * 0.13, W * 0.86) if not m else (W * 0.06, W * 0.86)
    for x, g in zip(xs, ('ruby', 'amethyst', 'sapphire')): S.sprite(cut_gem(6, GEMS[g]), int(x), top - 5)
    return S.rgb

def polish4(W, H, m):
    S = Scene(W, H, 0.45)
    S.glow(W / 2, H * 0.1, W * (0.6 if m else 0.35), 0.8, 1.2); S.glow(W / 2, H * 0.55, W * (0.6 if m else 0.32), 0.5)
    S.vignette(0.55)
    fy = int(H * 0.82)
    S.paint(S.yy < fy, bricks(H, W, 10 if m else 16, 5 if m else 7, 8, 0.4, 0.56), STONEW)
    S.paint(S.yy >= fy, bricks(H, W, 12 if m else 20, 4 if m else 5, 2, 0.3, 0.4), STONEW)
    S.paint(S.yy == fy, np.full((H, W), 0.15), STONEW)
    jars = [('#2a8478', '#9cf0e4'), ('#c8323e', '#ffb0b6'), ('#e0a21c', '#fff2b0'), ('#2f6fd6', '#b8dcff')]
    sy = int(H * (0.16 if m else 0.22))
    for (a, b) in ([(0.05, 0.4), (0.6, 0.95)] if m else [(0.04, 0.26), (0.74, 0.96)]):
        x1, x2 = int(W * a), int(W * b)
        S.paint((S.yy >= sy) & (S.yy < sy + 2) & (S.xx >= x1) & (S.xx < x2), np.where(S.yy == sy, 0.8, 0.5), WOODR)
        for i in range((x2 - x1 - 2) // 6):
            c = jars[(i + int(a * 10)) % 4]; x = x1 + 2 + i * 6
            S.paint((S.xx >= x) & (S.xx < x + 4) & (S.yy >= sy - 5) & (S.yy < sy), np.full((H, W), 0.5), [c[0]], lit=False)
            S.paint((S.xx == x) & (S.yy >= sy - 4) & (S.yy < sy - 1), np.full((H, W), 0.5), [c[1]], lit=False)
            S.paint((S.xx >= x) & (S.xx < x + 4) & (S.yy == sy - 6), np.full((H, W), 0.5), ['#70492c'], lit=False)
    if not m:
        cx, cy, r = W * 0.12, H * 0.56, 13
        S.paint((S.xx >= cx - 11) & (S.xx < cx + 11) & (S.yy >= cy + 9) & (S.yy < fy), plank(H, W, 4, 5, False, 0.42, 0.52, False), WOODR)
        d = np.hypot(S.xx - cx, S.yy - cy)
        S.paint(d < r, 0.62 - ((S.xx - cx) + (S.yy - cy)) / (r * 5) + np.where(d > r - 1.5, -0.25, 0), ['#06140e', '#0e3a36', '#1c5e56', '#2a8478', '#4ec0b0', '#9cf0e4'])
        S.paint(d < 2.5, np.full((H, W), 0.5), STEEL)
        cx2 = W * 0.88
        S.paint((S.xx >= cx2 - 9) & (S.xx < cx2 + 9) & (S.yy >= int(H * 0.6)) & (S.yy < fy), plank(H, W, 3, 3, False, 0.45, 0.55, False), WOODR)
        for i, g in enumerate(('ruby', 'emerald')): S.sprite(cut_gem(7, GEMS[g]), int(cx2 - 8 + i * 8), int(H * 0.6) - 7)
    return S.rgb

def market4(W, H, m):
    S = Scene(W, H, 0.5)
    ah = int(H * (0.08 if m else 0.12)); sw = 6 if m else 8
    lxs = [W * 0.1, W * 0.9] if m else [W * 0.07, W * 0.93]
    for x in lxs: S.glow(x, ah + 8, W * (0.35 if m else 0.18), 1.0)
    S.vignette(0.5)
    rv = rockv(H, W, 120, 21, 0.36, 0.5)
    S.paint(S.all(), np.where(S.yy < ah + 5, rv * 0.6, rv), ROCK)
    ph = (S.xx % sw) / sw
    edge = ah + np.round(np.sin(ph * math.pi) * (2 if m else 3))
    aw = S.yy < edge; stripe = ((S.xx // sw) % 2).astype(int)
    av = 0.82 - S.yy / (ah + 3) * 0.3 + np.cos((ph - 0.5) * math.pi) * 0.12
    av = np.where(S.yy >= edge - 1, av - 0.25, av)
    S.paint(aw & (stripe == 0), av, AWN_R, lit=False, dither=0.3); S.paint(aw & (stripe == 1), av, AWN_C, lit=False, dither=0.3)
    S.paint(S.yy < 2, np.where(S.yy == 0, 0.8, 0.5), WOODR, lit=False)
    for px in ((0, W - 2) if m else (1, W - 4)):
        S.paint((S.xx >= px) & (S.xx < px + (2 if m else 3)) & (S.yy >= edge), np.where(S.xx == px, 0.65, 0.5), WOODR)
    for x in lxs:
        S.paint((S.xx == int(x)) & (S.yy >= ah) & (S.yy < ah + 4), np.full((H, W), 0.4), STEEL, lit=False)
        a = np.zeros((8, 7, 4), np.uint8)
        for (yy, row) in enumerate(['..ooo..', '.orrro.', 'oryyyro', 'orryrro', 'oryyyro', '.orrro.', '..ooo..', '...o...']):
            for xx, ch in enumerate(row):
                if ch != '.': a[yy, xx, :3] = hx({'o': '#2a0a10', 'r': '#c8323e', 'y': '#ffb53a'}[ch]); a[yy, xx, 3] = 255
        S.sprite(a, int(x) - 3, ah + 4)
    cy = int(H * 0.92)
    S.paint(S.yy >= cy, np.where(S.yy == cy, 0.72, plank(H, W, 3 if m else 4, 3, False, 0.42, 0.56)), WOODR)
    cw = 11 if m else 20
    boxes = ((1, cw), (W - cw - 1, cw)) if m else ((2, cw), (W - cw - 2, cw), (4 + cw, 14))
    for bx, bw in boxes:
        bh = int(bw * 0.8); by = cy - bh
        box = (S.xx >= bx) & (S.xx < bx + bw) & (S.yy >= by) & (S.yy < cy)
        lx, ly = S.xx - bx, S.yy - by
        v = np.where((lx == 0) | (lx == bw - 1) | (ly == 0) | (ly == bh - 1) | (abs(lx / bw - ly / bh) < 0.06), 0.7, plank(H, W, 3, bx, False, 0.5, 0.6, False))
        S.paint(box, np.where((lx == 0) | (ly == 0), 0.85, v), WOODR)
    return S.rgb

def collection4(W, H, m):
    S = Scene(W, H, 0.48)
    for x in (W * 0.3, W * 0.7):
        S.light += np.where((abs(S.xx - x) < S.yy * 0.32 + 2) & (S.yy < H * 0.9), 0.16, 0); S.glow(x, H * 0.08, W * 0.12, 0.6)
    S.glow(W / 2, H * 0.5, W * 0.6, 0.3); S.vignette(0.55)
    rail = int(H * 0.74); fl = int(H * 0.9); pw = W // (3 if m else 6)
    lx, ly = S.xx % pw, S.yy
    v = np.full((H, W), 0.42) + (fbm(H, W, 5, 4, 2) - 0.5) * 0.1
    m1 = (lx >= 3) & (lx < pw - 3) & (ly >= 7) & (ly < rail - 5)
    v = np.where(m1, 0.5 + (vnoise(H, W, 14, 1.5, 3) - 0.5) * 0.1, v)
    v = np.where(m1 & ((lx == 3) | (ly == 7)), 0.22, v); v = np.where(m1 & ((lx == pw - 4) | (ly == rail - 6)), 0.66, v)
    v = np.where(lx == 0, 0.2, v)
    S.paint(ly < rail, v, REDW)
    S.paint((ly >= rail) & (ly < fl), plank(H, W, 5 if m else 7, 3, True, 0.3, 0.4, False), REDW)
    S.paint((ly >= rail) & (ly < rail + 2), np.where(ly == rail, 0.95, 0.65), GOLD, lit=False)
    S.paint(ly >= fl, np.where(((S.xx + S.yy) % 6 < 1) | ((S.xx - S.yy) % 6 < 1), 0.6, 0.42), VELVET)
    cw = int(W * 0.09)
    for side in (0, 1):
        xx = S.xx if side == 0 else (W - 1 - S.xx)
        tie = H * 0.55
        inner = cw * (1 - 0.38 * np.exp(-((S.yy - tie) / (H * 0.14)) ** 2))
        cur = xx < inner
        cv = 0.48 + np.cos(xx / max(2, cw / 3) * 2 * math.pi) * 0.18 - np.where(xx > inner - 1, 0.15, 0)
        S.paint(cur, cv, VELVET, dither=0.4)
        S.paint(cur & (abs(S.yy - tie) < 1), np.full((H, W), 0.9), GOLD, lit=False)
    vh = int(H * (0.05 if m else 0.07)); ph = (S.xx % 12) / 12
    ve = vh + np.round(np.sin(ph * math.pi) * 2)
    S.paint(S.yy < ve, 0.55 + np.cos((ph - 0.5) * math.pi) * 0.15 - S.yy / (vh * 4), VELVET, dither=0.4)
    S.paint(S.yy == ve, np.where(S.xx % 2 == 0, 0.9, 0.6), GOLD, lit=False)
    return S.rgb

def wall_face4(W, H, hit=None, geodes=(), seed=3):
    """Mine wall face. Facetfall MVP: call with geodes=() and hit=None so the wall
    is unbroken rock (no geodes, no crystal chips) and has no baked hit effect;
    impacts are animated at the real tap position at runtime."""
    yy, xx = grid(H, W); cx, cy = W / 2, H / 2
    nx, ny = (xx - cx) / (W / 2), (yy - cy) / (H / 2)
    mask = (abs(nx) ** 4 + abs(ny) ** 4) < (1 - (fbm(H, W, 6, seed, 2) - 0.5) * 0.4) * 0.92
    v = rockv(H, W, 70, seed + 7, 0.54, 0.74) - (nx + ny) * 0.06
    rim = mask & ~(np.roll(mask, 2, 0) & np.roll(mask, -2, 0) & np.roll(mask, 2, 1) & np.roll(mask, -2, 1))
    v = np.where(rim, v - 0.18, v)
    out = rgba(quant(np.clip(v, 0, 0.999), ROCK, 0.4), mask)
    rng = np.random.default_rng(seed)
    for i in range(int(W * H / 260)):
        x, y = int(rng.uniform(3, W - 4)), int(rng.uniform(3, H - 4))
        if mask[y, x]:
            out[y, x, :3] = hx('#f8d25a')
            if rng.random() < 0.5: out[y, x + 1, :3] = hx('#a8680e')
    for (gx, gy, gs, sd) in geodes: paste(out, geode(gs, sd), gx, gy)
    out = outline(out)
    if hit is None: return out
    hx_, hy_ = hit
    for a in (0.2, 1.4, 2.5, 3.6, 4.6, 5.5):
        x, y = float(hx_), float(hy_)
        for j in range(int(rng.integers(3, 6))):
            a2 = a + rng.uniform(-0.4, 0.4); x += math.cos(a2) * 1.3; y += math.sin(a2) * 1.3
            out[int(round(y)), int(round(x)), :3] = hx('#07050c')
    for (dx, dy) in ((0, 0), (1, 0), (0, 1), (-1, 0), (0, -1)): out[hy_ + dy, hx_ + dx, :3] = hx('#07050c')
    for (sx, sy) in ((hx_ - 5, hy_ - 4),):
        for i in (-2, -1, 1, 2): out[sy, sx + i, :3] = hx('#fff6cc'); out[sy + i, sx, :3] = hx('#fff6cc')
        out[sy, sx, :3] = (255, 255, 255)
    out[hy_ - 3, hx_ + 5, :3] = hx('#fff6cc')
    return out

def pedestal4(W, H):
    yy, xx = grid(H, W); th = int(H * 0.3)
    top = (yy < th) & (abs(xx - W / 2 + 0.5) < W / 2 - 2 + yy * 2 / th)
    front = yy >= th
    v = np.where(top, 0.72 - yy / th * 0.1, 0.46 - (yy - th) / (H - th) * 0.12) + (fbm(H, W, 3, 3, 1) - 0.5) * 0.12
    bv = bricks(H, W, 15, 6, 5, 0.42, 0.5)
    v = np.where(front & (bv < 0.15), 0.18, v); v = np.where(front & (yy == th), 0.85, v)
    return outline(rgba(quant(np.clip(v, 0, 0.999), ROCK, 0.3), top | front))

def felt4(s):
    yy, xx = grid(s, s); c = (s - 1) / 2
    d = np.hypot(xx - c, yy - c) / (s / 2 - 1)
    v = 0.55 + (fbm(s, s, 2, 4, 1) - 0.5) * 0.1 - ((xx - c) + (yy - c)) / (s * 3)
    st = (abs(d - 0.88) < 0.025) & ((np.arctan2(yy - c, xx - c) * s / 4) % 2 < 1)
    v = np.where(st, 0.85, np.where(d > 0.95, 0.25, v))
    return outline(rgba(quant(v, ['#04120f', '#08221d', '#0e3a36', '#1c5e56', '#2a8478', '#4ec0b0', '#9cf0e4'], 0.4), d <= 1))

if __name__ == '__main__':
    out = {}
    for name, fn in (('mine', mine4), ('smash', smash4), ('cut', cut4), ('polish', polish4), ('market', market4), ('collection', collection4)):
        out[f'bg_{name}'] = fn(320, 178, False)
        out[f'bgm_{name}'] = fn(98, 174, True)
    # Facetfall: unbroken rock only (empty geode list, no baked hit effect).
    out['wallface'] = wall_face4(152, 104, None, [])
    out['wallface_m'] = wall_face4(75, 116, None, [])
    out['pedestal'] = pedestal4(60, 24); out['felt'] = felt4(80)
    for k, v in out.items(): save(v, f'{O}/{k}.png')
    from PIL import Image as Im
    sheet = Im.new('RGB', (1280 * 2, 712 * 3))
    for i, n in enumerate(['mine', 'smash', 'cut', 'polish', 'market', 'collection']):
        sheet.paste(Im.open(f'{O}/bg_{n}.png').resize((1280, 712), Im.NEAREST), ((i % 2) * 1280, (i // 2) * 712))
    sheet.resize((1280, 1068), Im.NEAREST).save(os.path.join(HERE, 'out', 'bg4.png'))
    s2 = Im.new('RGB', (392 * 6 + 640, 700))
    for i, n in enumerate(['mine', 'smash', 'cut', 'polish', 'market', 'collection']):
        s2.paste(Im.open(f'{O}/bgm_{n}.png').resize((392, 696), Im.NEAREST), (i * 392, 0))
    w = Im.open(f'{O}/wallface.png').resize((608, 416), Im.NEAREST); s2.paste(w, (392 * 6, 0), w)
    p = Im.open(f'{O}/pedestal.png').resize((240, 96), Im.NEAREST); s2.paste(p, (392 * 6, 430), p)
    f = Im.open(f'{O}/felt.png').resize((240, 240), Im.NEAREST); s2.paste(f, (392 * 6 + 260, 430), f)
    s2.resize((s2.width // 2, 350), Im.NEAREST).save(os.path.join(HERE, 'out', 'bgm4.png'))
    print('ok')
