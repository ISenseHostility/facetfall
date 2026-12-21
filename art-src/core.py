import numpy as np, math
from PIL import Image, ImageDraw

def hx(h):
    h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def P(lst): return np.array([hx(c) for c in lst], dtype=np.uint8)

B4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0
def bayer(H, W): return np.tile(B4, (H // 4 + 1, W // 4 + 1))[:H, :W]

def quant_idx(v, n, dither=1.0):
    H, W = v.shape
    return np.clip(np.floor(v * n + (bayer(H, W) - 0.5) * dither), 0, n - 1).astype(int)

def quant(v, colors, dither=1.0):
    return P(colors)[quant_idx(np.clip(v, 0, 0.9999), len(colors), dither)]

def grid(H, W):
    yy, xx = np.mgrid[0:H, 0:W]
    return yy.astype(np.float32), xx.astype(np.float32)

def vnoise(H, W, cy, cx, seed):
    r = np.random.default_rng(seed)
    gh, gw = int(H / cy) + 3, int(W / cx) + 3
    g = (r.random((gh, gw)) * 255).astype(np.uint8)
    im = Image.fromarray(g).resize((int(gw * cx), int(gh * cy)), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32)[:H, :W] / 255

def fbm(H, W, cell, seed, octs=3, aspect=1.0):
    v = 0; a = 1; t = 0
    for o in range(octs):
        c = max(1.5, cell / (2 ** o))
        v = v + a * vnoise(H, W, c, c * aspect, seed + 17 * o); t += a; a *= 0.5
    return v / t

def voronoi(H, W, n, seed, sy=1.0):
    r = np.random.default_rng(seed)
    pts = r.random((n, 2)) * [W, H]
    yy, xx = grid(H, W)
    d1 = np.full((H, W), 1e9, np.float32); d2 = d1.copy(); own = np.zeros((H, W), np.int32)
    for i, (px, py) in enumerate(pts):
        d = np.sqrt((xx - px) ** 2 + ((yy - py) * sy) ** 2)
        m = d < d1
        d2 = np.where(m, d1, np.minimum(d2, d))
        own = np.where(m, i, own); d1 = np.where(m, d, d1)
    return d1, d2, own, pts

def rgba(rgb, mask):
    H, W = mask.shape
    out = np.zeros((H, W, 4), np.uint8)
    out[..., :3] = rgb; out[..., 3] = np.where(mask, 255, 0)
    return out

def outline(arr, col='#07050c', inner=None):
    a = arr[..., 3] > 0
    nb = np.zeros_like(a)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nb |= np.roll(np.roll(a, dy, 0), dx, 1)
    edge = (~a) & nb
    out = arr.copy()
    out[edge, :3] = hx(col); out[edge, 3] = 255
    return out

def paste(dst, src, x, y):
    """alpha-paste numpy rgba src onto rgba/rgb dst at x,y (clipped)."""
    H, W = dst.shape[:2]; h, w = src.shape[:2]
    x0, y0 = max(0, x), max(0, y); x1, y1 = min(W, x + w), min(H, y + h)
    if x1 <= x0 or y1 <= y0: return
    s = src[y0 - y:y1 - y, x0 - x:x1 - x]
    m = s[..., 3] > 0
    d = dst[y0:y1, x0:x1]
    d[..., :3][m] = s[..., :3][m]
    if dst.shape[2] == 4: d[..., 3][m] = 255

def save(arr, path):
    mode = 'RGBA' if arr.shape[2] == 4 else 'RGB'
    Image.fromarray(arr.astype(np.uint8), mode).save(path)

# ---- vector drawing at 4x then majority downsample (crisp pixel shapes) ----
class Sketch:
    def __init__(self, size, k=4, colors=None):
        self.s = size; self.k = k
        self.colors = ['#000000'] + (colors or [])
        self.im = Image.new('L', (size * k, size * k), 0)
        self.d = ImageDraw.Draw(self.im)
    def c(self, col):
        if col not in self.colors: self.colors.append(col)
        return self.colors.index(col)
    def S(self, v): return v * self.k
    def poly(self, pts, col): self.d.polygon([(x * self.k, y * self.k) for x, y in pts], fill=self.c(col))
    def rect(self, x0, y0, x1, y1, col): self.d.rectangle([x0 * self.k, y0 * self.k, x1 * self.k - 1, y1 * self.k - 1], fill=self.c(col))
    def ell(self, x0, y0, x1, y1, col, width=None):
        if width: self.d.ellipse([x0 * self.k, y0 * self.k, x1 * self.k, y1 * self.k], outline=self.c(col), width=int(width * self.k))
        else: self.d.ellipse([x0 * self.k, y0 * self.k, x1 * self.k, y1 * self.k], fill=self.c(col))
    def line(self, pts, col, w): self.d.line([(x * self.k, y * self.k) for x, y in pts], fill=self.c(col), width=int(w * self.k), joint='curve')
    def rotate(self, ang): self.im = self.im.rotate(ang, resample=Image.NEAREST); self.d = ImageDraw.Draw(self.im)
    def render(self, ol='#07050c', thresh=0.5):
        a = np.asarray(self.im); k = self.k; s = self.s
        b = a.reshape(s, k, s, k).transpose(0, 2, 1, 3).reshape(s, s, k * k)
        out = np.zeros((s, s, 4), np.uint8)
        pal = P(self.colors)
        for i in range(s):
            for j in range(s):
                cnt = np.bincount(b[i, j], minlength=len(self.colors))
                if cnt[0] > k * k * thresh: continue
                cnt[0] = 0
                out[i, j, :3] = pal[cnt.argmax()]; out[i, j, 3] = 255
        return outline(out, ol) if ol else out
