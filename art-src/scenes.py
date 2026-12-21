from core import *
from items import geode, cut_gem, GEMS, METAL, OUT, rough_gem
from tools import WOOD as TW

ROCK = ['#07050c', '#0e0a17', '#171124', '#211a33', '#2c2343', '#3a2e55', '#4b3c66', '#5e4c74', '#7a6178', '#a07e74', '#cfa577']
WOODR = ['#0b0705', '#160e09', '#22160e', '#311f13', '#432b1a', '#583922', '#70492c', '#8c5d38', '#ab7647', '#cc945b']
GROUND = ['#07050a', '#110c0e', '#1c1514', '#2a201b', '#3b2e24', '#504030', '#6a553f', '#8a6f52']
STEEL = ['#0e0e16', '#2a2a38', '#4a4a5e', '#7a7a92', '#b4b4c8', '#e6e6f0']
STONEW = ['#0a0707', '#150f0d', '#211813', '#2e221a', '#3e2e22', '#52402e', '#6a533b', '#88694b', '#ab855d', '#cda575']
REDW = ['#090405', '#140809', '#200d0f', '#2e1416', '#3e1c1d', '#512625', '#68322e', '#844238', '#a65645', '#c87056']
VELVET = ['#0c0207', '#1e0511', '#36091d', '#520f2c', '#73173d', '#972451', '#bc3a66']
AWN_R = ['#1a0408', '#3a0812', '#6a0f1e', '#9a1a2c', '#c8323e', '#e8606a']
AWN_C = ['#2a2016', '#54442e', '#8a7350', '#bea47a', '#e6d2a8', '#fff2d6']
GOLD = METAL['gold']

class Scene:
    def __init__(self, W, H, base_light=0.6):
        self.W, self.H = W, H
        self.yy, self.xx = grid(H, W)
        self.light = np.full((H, W), base_light, np.float32)
        self.rgb = np.zeros((H, W, 3), np.uint8)
    def glow(self, x, y, r, s, sy=1.0):
        self.light += s * np.exp(-(((self.xx - x) ** 2 + ((self.yy - y) * sy) ** 2) / (r * r)))
    def vignette(self, k=0.45):
        cx, cy = self.W / 2, self.H / 2
        d = ((self.xx - cx) / cx) ** 2 + ((self.yy - cy) / cy) ** 2
        self.light *= np.clip(1 - k * d * 0.5, 0.35, 1)
    def paint(self, mask, v, ramp, lit=True, dither=1.0):
        vv = v * self.light if lit else v
        q = quant(np.clip(vv, 0, 0.9999), ramp, dither)
        self.rgb[mask] = q[mask]
    def sprite(self, arr, x, y): paste(self.rgb, arr, int(x), int(y))
    def all(self): return np.ones((self.H, self.W), bool)

def rock_value(H, W, n, seed, lo=0.42, hi=0.62, sy=1.25):
    d1, d2, own, pts = voronoi(H, W, n, seed, sy)
    rng = np.random.default_rng(seed)
    tone = rng.uniform(lo, hi, n)[own]
    edge = (d2 - d1) < 1.3
    up = np.roll(edge, 1, 0) | np.roll(edge, 1, 1)
    dn = np.roll(edge, -1, 0) | np.roll(edge, -1, 1)
    yy, xx = grid(H, W)
    cs = math.sqrt(W * H / n)
    v = tone + (fbm(H, W, 6, seed + 1, 2) - 0.5) * 0.14
    v -= ((yy - pts[own, 1]) + (xx - pts[own, 0])) / (cs * 7)
    v = np.where(up & ~edge, v + 0.14, v)
    v = np.where(dn & ~edge & ~up, v - 0.1, v)
    return np.where(edge, 0.12, v)

def plank_value(H, W, pw, seed, vertical=True, lo=0.45, hi=0.62, seams=True):
    yy, xx = grid(H, W)
    a, b = (xx, yy) if vertical else (yy, xx)
    rng = np.random.default_rng(seed)
    idx = (a // pw).astype(int)
    off = rng.uniform(0, 200, idx.max() + 2)[idx]
    seg = ((b + off) // (pw * 6)).astype(int)
    key = idx * 97 + seg
    tone = lo + (hi - lo) * (((key * 2654435761) % 1000) / 1000.0)
    grain = vnoise(H, W, 1.5, 40, seed) if vertical else vnoise(H, W, 40 / 26, 40, seed)
    if not vertical: grain = vnoise(H, W, 1.5, 28, seed)
    else: grain = vnoise(H, W, 28, 1.5, seed)
    v = tone + (grain - 0.5) * 0.22
    w = a % pw
    v = np.where(w == 1, v + 0.1, v)
    v = np.where(w == pw - 1, v - 0.1, v)
    v = np.where(w == 0, 0.12, v)
    if seams:
        sb = (b + off) % (pw * 6)
        v = np.where(sb < 1, 0.15, v)
    return v

def brick_value(H, W, bw, bh, seed, lo=0.38, hi=0.58):
    yy, xx = grid(H, W)
    row = (yy // bh).astype(int)
    off = (row % 2) * (bw // 2)
    col = ((xx + off) // bw).astype(int)
    key = row * 131 + col
    tone = lo + (hi - lo) * (((key * 2654435761) % 1000) / 1000.0)
    v = tone + (fbm(H, W, 5, seed, 2) - 0.5) * 0.18
    ly, lx = yy % bh, (xx + off) % bw
    v = np.where((ly == 1) | (lx == 1), v + 0.1, v)
    v = np.where((ly == bh - 1) | (lx == bw - 1), v - 0.1, v)
    return np.where((ly == 0) | (lx == 0), 0.1, v)

def lantern(s, glass=('#ffb53a', '#ffd36b', '#fff4c0')):
    k = s / 16; sk = Sketch(s)
    sk.rect(5 * k, 1 * k, 11 * k, 3 * k, '#2a2a38')
    sk.rect(4 * k, 3 * k, 12 * k, 5 * k, '#4a4a5e')
    sk.rect(4 * k, 5 * k, 12 * k, 14 * k, glass[0])
    sk.rect(6 * k, 6 * k, 10 * k, 13 * k, glass[1])
    sk.rect(7 * k, 8 * k, 9 * k, 11 * k, glass[2])
    for x in (4, 7.5, 11):
        sk.rect(x * k, 5 * k, (x + 1) * k, 14 * k, '#2a2a38')
    sk.rect(3 * k, 14 * k, 13 * k, 16 * k, '#4a4a5e')
    return sk.render()

def torch(s):
    k = s / 24; sk = Sketch(s, colors=[])
    sk.rect(10 * k, 10 * k, 14 * k, 24 * k, '#70492c')
    sk.rect(10 * k, 10 * k, 11.5 * k, 24 * k, '#8c5d38')
    sk.rect(8 * k, 15 * k, 16 * k, 17 * k, '#4a4a5e')
    sk.poly([(12 * k, 0), (17 * k, 7 * k), (16 * k, 11 * k), (8 * k, 11 * k), (7 * k, 7 * k)], '#e8602a')
    sk.poly([(12 * k, 2 * k), (15 * k, 7 * k), (14 * k, 10 * k), (10 * k, 10 * k), (9 * k, 7 * k)], '#ffb53a')
    sk.poly([(12 * k, 5 * k), (13.5 * k, 8 * k), (12 * k, 10 * k), (10.5 * k, 8 * k)], '#fff4c0')
    return sk.render(thresh=0.6)

def paper_lantern(s):
    k = s / 16; sk = Sketch(s)
    sk.rect(7 * k, 0, 9 * k, 3 * k, '#2a2a38')
    sk.ell(2 * k, 3 * k, 14 * k, 15 * k, '#c8323e')
    sk.ell(4 * k, 4 * k, 12 * k, 14 * k, '#e8602a')
    sk.ell(6 * k, 6 * k, 10 * k, 12 * k, '#ffb53a')
    for y in (6, 9, 12):
        sk.rect(3 * k, y * k, 13 * k, (y + 0.7) * k, '#9a1a2c')
    sk.rect(6 * k, 14 * k, 10 * k, 16 * k, '#2a2a38')
    return sk.render()

def jar(s, glass):
    k = s / 12; sk = Sketch(s)
    sk.rect(3 * k, 0, 9 * k, 2 * k, '#70492c')
    sk.rect(2 * k, 2 * k, 10 * k, 12 * k, glass[0])
    sk.rect(3 * k, 3 * k, 9 * k, 11 * k, glass[1])
    sk.rect(3.5 * k, 3.5 * k, 5 * k, 9 * k, glass[2])
    return sk.render()

# ------------------------------------------------------------------ scenes
def mine(W, H, m):
    S = Scene(W, H, 0.55)
    pw, x0, bh = (7, 4, 7) if m else (22, 34, 16)
    lx = [W - x0 - pw - 16] if m else [x0 + pw + 22, W - x0 - pw - 38]
    ls = 12 if m else 16
    for x in lx: S.glow(x + ls / 2, bh + 10 + ls, W * (0.55 if m else 0.3), 1.1)
    S.vignette(0.6)
    rv = rock_value(H, W, int(W * H / 520), 11, 0.3, 0.46)
    sh = (S.yy >= bh) & (S.yy < bh + 6)
    rv = np.where(sh, rv * 0.55, rv)
    S.paint(S.all(), rv, ROCK)
    # floor
    ft = H * 0.87 + (vnoise(H, W, 4, 8, 3)[0] - 0.5) * 6
    floor = S.yy >= ft[None, :]
    gv = 0.45 + (fbm(H, W, 2.5, 5, 2) - 0.5) * 0.5
    gv = np.where(S.yy < ft[None, :] + 2, gv + 0.12, gv)
    S.paint(floor, gv, GROUND)
    top = int(H * 0.87) + 3; r1, r2 = top + int((H - top) * 0.3), top + int((H - top) * 0.72)
    sl = (S.yy >= r1 - 2) & (S.yy <= r2 + 3) & ((S.xx % (12 if m else 16)) < (4 if m else 6))
    S.paint(sl, plank_value(H, W, 6, 2, True, 0.4, 0.55, False), WOODR)
    for r in (r1, r2):
        rail = (S.yy >= r) & (S.yy < r + 2)
        S.paint(rail, np.where(S.yy == r, 0.85, 0.5), STEEL)
    # posts + beam
    wood_v = plank_value(H, W, pw, 4, True, 0.5, 0.6, False)
    for px in (x0, W - x0 - pw):
        post = (S.xx >= px) & (S.xx < px + pw) & (S.yy >= bh) & (S.yy < H * 0.92)
        S.paint(post, wood_v + np.where(S.xx < px + 2, 0.12, 0) - np.where(S.xx >= px + pw - 2, 0.12, 0), WOODR)
    beam = (S.yy < bh) & (S.xx >= x0 - 3) & (S.xx < W - x0 + 3)
    bv = plank_value(H, W, bh, 6, False, 0.5, 0.6, False)
    bv = np.where(S.yy == bh - 1, 0.2, np.where(S.yy == 0, bv + 0.1, bv))
    S.paint(beam, bv, WOODR)
    for x in lx:
        chain = (S.xx == int(x + ls / 2)) & (S.yy >= bh) & (S.yy < bh + 10)
        S.paint(chain, np.full((H, W), 0.5), STEEL, lit=False)
        S.sprite(lantern(ls), x, bh + 10)
    # rubble
    rng = np.random.default_rng(4)
    for i in range(10 if m else 22):
        cx = rng.uniform(0, W); cy = H * 0.87 + rng.uniform(-2, 6); r = rng.uniform(1.5, 4.5)
        mk = ((S.xx - cx) ** 2 + ((S.yy - cy) * 1.6) ** 2) < r * r
        S.paint(mk, 0.55 - (S.yy - cy) / (r * 4) - (S.xx - cx) / (r * 6), ROCK)
    return S.rgb

def smash(W, H, m):
    S = Scene(W, H, 0.5)
    tx = [W * 0.08, W * 0.92] if m else [W * 0.06, W * 0.94]
    ty = H * 0.3
    for x in tx: S.glow(x, ty, W * (0.45 if m else 0.22), 1.15)
    S.glow(W / 2, H * 0.78, W * (0.6 if m else 0.3), 0.55, 2.5)
    S.vignette(0.5)
    fy = int(H * 0.76)
    S.paint(S.yy < fy, brick_value(H, W, 16 if m else 24, 8 if m else 10, 3), ROCK)
    pv = plank_value(H, W, 8 if m else 10, 7, False, 0.42, 0.56)
    S.paint(S.yy >= fy, pv, WOODR)
    S.paint((S.yy >= fy) & (S.yy < fy + 3), np.where(S.yy == fy, 0.15, 0.3), WOODR)
    ts = 20 if m else 24
    for x in tx: S.sprite(torch(ts), x - ts / 2, ty - ts * 0.4)
    if not m:
        sy0 = int(H * 0.5); x1, x2 = int(W * 0.1), int(W * 0.26)
        shelf = (S.yy >= sy0) & (S.yy < sy0 + 4) & (S.xx >= x1) & (S.xx < x2)
        S.paint(shelf, np.where(S.yy == sy0, 0.75, 0.5), WOODR)
        for bx in (x1 + 6, x2 - 9):
            br = (S.xx >= bx) & (S.xx < bx + 3) & (S.yy >= sy0 + 4) & (S.yy < sy0 + 11)
            S.paint(br, np.full((H, W), 0.4), STEEL)
        for i, gx in enumerate((x1 + 8, x1 + 28, x1 + 50, x1 + 72)):
            g = geode(18 if i % 2 else 22, 10 + i)
            S.sprite(g, gx, sy0 - g.shape[0] + 2)
        sy1 = int(H * 0.28)
        shelf = (S.yy >= sy1) & (S.yy < sy1 + 4) & (S.xx >= x1) & (S.xx < x2)
        S.paint(shelf, np.where(S.yy == sy1, 0.75, 0.5), WOODR)
        for i, gx in enumerate((x1 + 14, x1 + 52)):
            g = geode(16, 20 + i); S.sprite(g, gx, sy1 - 14)
    return S.rgb

def bench(S, top, m, front_lo=0.34):
    W, H = S.W, S.H
    th = 6 if m else 8
    surf = (S.yy >= top) & (S.yy < top + th)
    sv = plank_value(H, W, th, 9, False, 0.62, 0.7, True)
    sv = np.where(S.yy == top, 0.85, sv)
    S.paint(surf, sv, WOODR)
    front = S.yy >= top + th
    fv = plank_value(H, W, 10 if m else 14, 12, False, front_lo, front_lo + 0.12)
    fv = np.where(S.yy < top + th + 2, 0.12, fv)
    S.paint(front, fv, WOODR)

def cut(W, H, m):
    S = Scene(W, H, 0.42)
    lx = W / 2; top = int(H * (0.66 if m else 0.62))
    sh_y = 20 if m else 26
    S.glow(lx, sh_y + 6, W * 0.12, 1.2)
    S.glow(lx, top, W * (0.5 if m else 0.3), 0.9, 3.0)
    cone = (abs(S.xx - lx) < (S.yy - sh_y) * (0.55 if m else 0.62) + 6) & (S.yy > sh_y) & (S.yy < top)
    S.light += np.where(cone, 0.28, 0)
    S.vignette(0.55)
    S.paint(S.yy < top, plank_value(H, W, 12 if m else 16, 5, True, 0.36, 0.48), WOODR)
    bench(S, top, m)
    # lamp
    cord = (abs(S.xx - lx) < 1) & (S.yy < sh_y - 8)
    S.paint(cord, np.full((H, W), 0.3), STEEL, lit=False)
    hw = 10 if m else 14
    shade = (S.yy >= sh_y - 8) & (S.yy < sh_y) & (abs(S.xx - lx) < (S.yy - (sh_y - 8)) * (hw / 8) + 3)
    S.paint(shade, 0.5 - (S.xx - lx) / (hw * 3) + np.where(S.yy == sh_y - 8, 0.2, 0), ['#06140e', '#0c2a1e', '#16442f', '#246647', '#3a8a62', '#62b088'], lit=False)
    bulb = ((S.xx - lx) ** 2 + ((S.yy - sh_y) * 1.5) ** 2) < (3 if m else 4) ** 2
    S.paint(bulb & (S.yy >= sh_y), np.full((H, W), 0.99), ['#fff4c0'], lit=False)
    # wall decor: gem chart + hanging tools
    if not m:
        cx0, cy0, cw, ch = int(W * 0.08), int(H * 0.2), 70, 56
        fr = (S.xx >= cx0) & (S.xx < cx0 + cw) & (S.yy >= cy0) & (S.yy < cy0 + ch)
        inner = (S.xx >= cx0 + 4) & (S.xx < cx0 + cw - 4) & (S.yy >= cy0 + 4) & (S.yy < cy0 + ch - 4)
        S.paint(fr, np.full((H, W), 0.55), WOODR)
        S.paint(inner, 0.62 + (fbm(H, W, 6, 2, 1) - 0.5) * 0.1, ['#1c1712', '#3a3126', '#5e5140', '#8a7a62', '#b8a888', '#e0d4b8'])
        for i, g in enumerate(('ruby', 'sapphire', 'emerald', 'amethyst')):
            S.sprite(cut_gem(12, GEMS[g]), cx0 + 9 + (i % 2) * 30, cy0 + 9 + (i // 2) * 22)
        for i, x in enumerate((int(W * 0.82), int(W * 0.86), int(W * 0.9))):
            ln = 34 + i * 6
            tool = (S.xx >= x) & (S.xx < x + 3) & (S.yy >= int(H * 0.18)) & (S.yy < int(H * 0.18) + ln)
            S.paint(tool, 0.55 + np.where(S.xx == x, 0.2, 0), STEEL)
            hdl = (S.xx >= x - 1) & (S.xx < x + 4) & (S.yy >= int(H * 0.18) + ln) & (S.yy < int(H * 0.18) + ln + 12)
            S.paint(hdl, np.full((H, W), 0.55), WOODR)
    # bench clutter
    gy = top - 7
    xs = (W * 0.06, W * 0.13, W * 0.86) if not m else (W * 0.05, W * 0.86)
    for x, g in zip(xs, ('ruby', 'amethyst', 'sapphire')):
        S.sprite(rough_gem(10, GEMS[g], 5), x, gy)
    return S.rgb

def polish(W, H, m):
    S = Scene(W, H, 0.45)
    S.glow(W / 2, H * 0.1, W * (0.6 if m else 0.35), 0.8, 1.2)
    S.glow(W / 2, H * 0.55, W * (0.6 if m else 0.32), 0.5)
    S.vignette(0.55)
    fy = int(H * 0.82)
    S.paint(S.yy < fy, brick_value(H, W, 20 if m else 32, 10 if m else 14, 8, 0.4, 0.56), STONEW)
    tile = brick_value(H, W, 24 if m else 40, 8 if m else 10, 2, 0.3, 0.4)
    S.paint(S.yy >= fy, tile, STONEW)
    S.paint((S.yy >= fy) & (S.yy < fy + 2), np.full((H, W), 0.15), STONEW)
    # shelves with jars
    jars = [('#0e3a36', '#2a8478', '#9cf0e4'), ('#5e0c1e', '#c8323e', '#ffb0b6'), ('#5c3a08', '#e0a21c', '#fff2b0'), ('#11266e', '#2f6fd6', '#b8dcff')]
    spans = [(0.04, 0.26), (0.74, 0.96)] if not m else [(0.05, 0.4), (0.6, 0.95)]
    sy = int(H * (0.16 if m else 0.22))
    for (a, b) in spans:
        x1, x2 = int(W * a), int(W * b)
        sh = (S.yy >= sy) & (S.yy < sy + 4) & (S.xx >= x1) & (S.xx < x2)
        S.paint(sh, np.where(S.yy == sy, 0.8, 0.5), WOODR)
        js = 10 if m else 12
        n = (x2 - x1 - 4) // (js + 4)
        for i in range(n):
            S.sprite(jar(js, jars[(i + int(a * 10)) % 4]), x1 + 3 + i * (js + 4), sy - js)
    if not m:
        # polishing lap machine on the left
        cx, cy, r = W * 0.12, H * 0.56, 26
        box = (S.xx >= cx - 22) & (S.xx < cx + 22) & (S.yy >= cy + 18) & (S.yy < fy)
        S.paint(box, plank_value(H, W, 8, 5, False, 0.42, 0.52, False) + np.where(S.yy == cy + 18, 0.3, 0), WOODR)
        d = np.hypot(S.xx - cx, S.yy - cy)
        S.paint(d < r, 0.62 - ((S.xx - cx) + (S.yy - cy)) / (r * 5) + np.where(d > r - 3, -0.25, 0) + np.where(abs(d - r * 0.55) < 1, 0.2, 0), ['#06140e', '#0e3a36', '#1c5e56', '#2a8478', '#4ec0b0', '#9cf0e4'])
        S.paint(d < 5, np.where(d < 2, 0.2, 0.6), STEEL)
        guard = (d >= r) & (d < r + 3) & (S.yy < cy)
        S.paint(guard, 0.5 + np.where(S.yy < cy - r * 0.7, 0.2, 0), STEEL)
        cx2 = W * 0.88
        stand = (S.xx >= cx2 - 18) & (S.xx < cx2 + 18) & (S.yy >= int(H * 0.6)) & (S.yy < fy)
        S.paint(stand, plank_value(H, W, 6, 3, False, 0.45, 0.55, False), WOODR)
        for i, g in enumerate(('ruby', 'emerald')):
            S.sprite(cut_gem(14, GEMS[g]), cx2 - 15 + i * 16, int(H * 0.6) - 13)
    return S.rgb

def market(W, H, m):
    S = Scene(W, H, 0.5)
    ah = int(H * (0.08 if m else 0.12)); sw = 12 if m else 16
    lxs = [W * 0.1, W * 0.9] if m else [W * 0.07, W * 0.93, W * 0.3, W * 0.7]
    for x in lxs: S.glow(x, ah + 14, W * (0.35 if m else 0.18), 1.0)
    S.vignette(0.5)
    rv = rock_value(H, W, int(W * H / 480), 21, 0.36, 0.5)
    rv = np.where(S.yy < ah + 10, rv * 0.6, rv)
    S.paint(S.all(), rv, ROCK)
    # awning
    ph = (S.xx % sw) / sw
    edge = ah + np.sin(ph * math.pi) * (4 if m else 6)
    aw = S.yy < edge
    stripe = ((S.xx // sw) % 2).astype(int)
    av = 0.82 - S.yy / (ah + 6) * 0.3 + np.cos((ph - 0.5) * math.pi) * 0.12
    av = np.where(S.yy > edge - 2, av - 0.25, av)
    S.paint(aw & (stripe == 0), av, AWN_R, lit=False)
    S.paint(aw & (stripe == 1), av, AWN_C, lit=False)
    rod = (S.yy >= 0) & (S.yy < 4)
    S.paint(rod, np.where(S.yy == 0, 0.8, 0.5), WOODR, lit=False)
    # poles
    for px in (2, W - 7) if not m else (1, W - 5):
        pole = (S.xx >= px) & (S.xx < px + (5 if not m else 4)) & (S.yy >= edge)
        S.paint(pole, np.full((H, W), 0.5) + np.where(S.xx == px, 0.15, 0), WOODR)
    ls = 12 if m else 16
    for x in lxs:
        S.paint((abs(S.xx - x) < 0.6) & (S.yy >= ah) & (S.yy < ah + 8), np.full((H, W), 0.4), STEEL, lit=False)
        S.sprite(paper_lantern(ls), x - ls / 2, ah + 8)
    # counter + crates
    cy = int(H * 0.92)
    S.paint(S.yy >= cy, plank_value(H, W, 6 if m else 8, 3, False, 0.42, 0.56), WOODR)
    S.paint((S.yy >= cy) & (S.yy < cy + 2), np.full((H, W), 0.72), WOODR)
    cw = 22 if m else 40
    for bx, by, bw in ((4, cy - cw * 0.8, cw), (W - cw - 4, cy - cw * 0.8, cw), (8 + cw, cy - cw * 0.55, int(cw * 0.7))) if not m else ((3, cy - cw * 0.8, cw), (W - cw - 3, cy - cw * 0.8, cw)):
        bx, by, bh = int(bx), int(by), int(by) and int(cw * 0.8)
        bh = int(bw * 0.8 if bw == cw else bw * 0.8)
        box = (S.xx >= bx) & (S.xx < bx + bw) & (S.yy >= cy - bh) & (S.yy < cy)
        lxx, lyy = S.xx - bx, S.yy - (cy - bh)
        v = plank_value(H, W, 6, bx, False, 0.5, 0.6, False)
        frame = (lxx < 2) | (lxx >= bw - 2) | (lyy < 2) | (lyy >= bh - 2)
        diag = abs(lxx / bw - lyy / bh) < 0.07
        v = np.where(frame | diag, 0.7, v)
        v = np.where((lxx == 0) | (lyy == 0), 0.85, v)
        S.paint(box, v, WOODR)
    if not m:
        for i in range(3):
            S.sprite(cut_gem(12, GEMS[('ruby', 'emerald', 'sapphire')[i]]), 8 + i * 12, int(cy - 40 * 0.8) - 11)
    return S.rgb

def collection(W, H, m):
    S = Scene(W, H, 0.48)
    for x in (W * 0.3, W * 0.7):
        cone = (abs(S.xx - x) < S.yy * 0.32 + 4) & (S.yy < H * 0.9)
        S.light += np.where(cone, 0.16, 0)
        S.glow(x, H * 0.08, W * 0.12, 0.6)
    S.glow(W / 2, H * 0.5, W * 0.6, 0.3)
    S.vignette(0.55)
    rail = int(H * 0.74); fl = int(H * 0.9)
    pw = W // (3 if m else 6)
    lx, ly = S.xx % pw, S.yy
    v = np.full((H, W), 0.42) + (fbm(H, W, 10, 4, 2) - 0.5) * 0.12
    m1 = (lx >= 6) & (lx < pw - 6) & (ly >= 14) & (ly < rail - 10)
    v = np.where(m1, 0.5 + (vnoise(H, W, 30, 1.5, 3) - 0.5) * 0.12, v)
    v = np.where(m1 & ((lx == 6) | (ly == 14)), 0.22, v)
    v = np.where(m1 & ((lx == pw - 7) | (ly == rail - 11)), 0.66, v)
    v = np.where((lx == 0), 0.2, v)
    S.paint(ly < rail, v, REDW)
    S.paint((ly >= rail) & (ly < fl), plank_value(H, W, 10 if m else 14, 3, True, 0.3, 0.4, False), REDW)
    gl = (ly >= rail) & (ly < rail + 3)
    S.paint(gl, np.where(ly == rail, 0.95, 0.65), GOLD, lit=False)
    car = ly >= fl
    pat = ((S.xx + S.yy) % 12 < 1) | ((S.xx - S.yy) % 12 < 1)
    S.paint(car, np.where(pat, 0.6, 0.42), VELVET)
    # curtains
    cw = int(W * (0.09 if m else 0.09))
    for side in (0, 1):
        xx = S.xx if side == 0 else (W - 1 - S.xx)
        tie = H * 0.55
        inner = cw * (1 - 0.38 * np.exp(-((S.yy - tie) / (H * 0.14)) ** 2))
        cur = xx < inner
        fold = np.cos(xx / max(4, cw / 3) * 2 * math.pi)
        cv = 0.48 + fold * 0.18 - np.where(xx > inner - 2, 0.15, 0)
        S.paint(cur, cv, VELVET)
        rope = cur & (abs(S.yy - tie) < 2)
        S.paint(rope, np.where(S.yy < tie, 0.95, 0.7), GOLD, lit=False)
    vh = int(H * (0.05 if m else 0.07))
    ph = (S.xx % 24) / 24
    vedge = vh + np.sin(ph * math.pi) * 5
    val = S.yy < vedge
    S.paint(val, 0.55 + np.cos((ph - 0.5) * math.pi) * 0.15 - S.yy / (vh * 4), VELVET)
    fr = (S.yy >= vedge) & (S.yy < vedge + 2)
    S.paint(fr, np.where(S.xx % 2 == 0, 0.9, 0.6), GOLD, lit=False)
    return S.rgb

# -------------------------------------------------- props (sprites)
def wall_face(W, H, hit, geodes, seed=3):
    yy, xx = grid(H, W); cx, cy = W / 2, H / 2
    nx, ny = (xx - cx) / (W / 2), (yy - cy) / (H / 2)
    n = fbm(H, W, 10, seed, 2)
    mask = (abs(nx) ** 4 + abs(ny) ** 4) < (1 - (n - 0.5) * 0.4) * 0.92
    v = rock_value(H, W, int(W * H / 260), seed + 7, 0.54, 0.74)
    v += -(nx + ny) * 0.06
    vein = abs(fbm(H, W, 30, seed + 3, 1) - 0.5) < 0.006
    v = np.where(vein, 0.86, v)
    rim = mask & ~(np.roll(mask, 3, 0) & np.roll(mask, -3, 0) & np.roll(mask, 3, 1) & np.roll(mask, -3, 1))
    v = np.where(rim, v - 0.18, v)
    out = rgba(quant(np.clip(v, 0, 0.999), ROCK), mask)
    rng = np.random.default_rng(seed)
    gpal = [hx('#a8680e'), hx('#e0a21c'), hx('#f8d25a'), hx('#fff6cc')]
    for i in range(int(W * H / 900)):
        x, y = int(rng.uniform(4, W - 6)), int(rng.uniform(4, H - 6))
        if not mask[y, x]: continue
        for (ox, oy, ci) in ((0, 0, 1), (1, 0, 2), (0, 1, 0), (1, 1, 1), (2, 0, 3) if rng.random() < 0.5 else (0, 0, 1)):
            out[y + oy, x + ox, :3] = gpal[ci]
    for (gx, gy, gs, sd) in geodes:
        paste(out, geode(gs, sd), gx, gy)
    out = outline(out)
    hx_, hy_ = hit
    im = Image.fromarray(out, 'RGBA'); d = ImageDraw.Draw(im)
    for a in (0.2, 1.4, 2.5, 3.6, 4.6, 5.5):
        pts = [(hx_, hy_)]; x, y = hx_, hy_
        for j in range(int(rng.integers(4, 8))):
            a2 = a + rng.uniform(-0.5, 0.5); x += math.cos(a2) * 3; y += math.sin(a2) * 3; pts.append((x, y))
        d.line(pts, fill=(7, 5, 12, 255), width=1)
    d.ellipse([hx_ - 3, hy_ - 2, hx_ + 3, hy_ + 2], fill=(7, 5, 12, 255))
    out = np.asarray(im).copy()
    for (sx, sy, r) in ((hx_ - 9, hy_ - 8, 3), (hx_ + 10, hy_ - 5, 2), (hx_ + 4, hy_ + 9, 1)):
        for i in range(-r, r + 1):
            out[sy, sx + i, :3] = hx('#fff6cc'); out[sy + i, sx, :3] = hx('#fff6cc')
        out[sy, sx, :3] = (255, 255, 255)
    return out

def pedestal(W, H):
    yy, xx = grid(H, W)
    th = int(H * 0.3)
    top = (yy < th) & (abs(xx - W / 2) < W / 2 - 4 + yy * 4 / th)
    front = (yy >= th) & (xx >= 0) & (xx < W)
    v = np.where(top, 0.72 - yy / th * 0.12, 0.48 - (yy - th) / (H - th) * 0.14)
    v += (fbm(H, W, 5, 3, 2) - 0.5) * 0.18
    bv = brick_value(H, W, 30, 12, 5, 0.42, 0.5)
    v = np.where(front & (bv < 0.15), 0.18, v)
    v = np.where(front & (yy == th), 0.85, v)
    v = np.where(front & ((xx < 2)), v + 0.12, v)
    v = np.where(front & ((xx >= W - 2)), v - 0.12, v)
    out = rgba(quant(np.clip(v, 0, 0.999), ROCK), top | front)
    return outline(out)

def felt(s):
    yy, xx = grid(s, s); c = (s - 1) / 2
    d = np.hypot(xx - c, yy - c) / (s / 2 - 1)
    ins = d <= 1
    v = 0.55 + (fbm(s, s, 3, 4, 2) - 0.5) * 0.12 - ((xx - c) + (yy - c)) / (s * 3)
    st = (abs(d - 0.9) < 0.012 * 160 / s) & ((np.arctan2(yy - c, xx - c) * s / 6) % 2 < 1)
    v = np.where(st, 0.85, v)
    v = np.where(d > 0.96, 0.25, v)
    T = ['#04120f', '#08221d', '#0e3a36', '#1c5e56', '#2a8478', '#4ec0b0', '#9cf0e4']
    return outline(rgba(quant(v, T), ins))

def all_scenes():
    out = {}
    for name, fn in (('mine', mine), ('smash', smash), ('cut', cut), ('polish', polish), ('market', market), ('collection', collection)):
        out[f'bg_{name}'] = fn(640, 356, False)
        out[f'bgm_{name}'] = fn(195, 348, True)
    out['wallface'] = wall_face(304, 208, (152, 100), [(24, 22, 40, 1), (226, 120, 34, 2), (238, 18, 26, 3), (70, 140, 30, 5), (120, 34, 20, 6)])
    out['wallface_m'] = wall_face(150, 232, (75, 112), [(14, 16, 34, 1), (92, 150, 30, 2), (104, 30, 22, 3), (20, 176, 26, 5)])
    out['pedestal'] = pedestal(120, 48)
    out['felt160'] = felt(160); out['felt130'] = felt(130)
    return out

if __name__ == '__main__':
    import sys
    sc = all_scenes()
    for k, v in sc.items(): save(v, f'{OUT}/{k}.png')
    print('ok')
