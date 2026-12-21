"""Cut geometry and finished-gem art for every cut in the game.

A cut is a list of straight facets. Facet i keeps the points p (relative to the
gem centre, image coordinates: +x right, +y down) with  p . u(a_i) <= d_i,
where u(a) = (cos a, sin a). Curved outlines (round, oval, pear, heart,
marquise, cabochon, trillion, rose, briolette, portuguese, old mine) are circumscribed: each facet touches the ideal outline, so
the d_i come from that outline's support function. The heart also has a notch:
one facet made of two planes that removes the V between the lobes (a point is
kept when it is inside either plane).

The three original cuts (square, hexagon, octagon) are regular polygons and keep
their exact original numbers, so their art and rules do not change.
"""
import math
import numpy as np
from core import P, grid, quant_idx, rgba, outline
from items import L3, sparkle

FRAME = 32

# Original regular cuts: workpiece inradius as shipped, icon inradius (handoff).
REGULAR = {
    'square': dict(n=4, theta0=0.0, rin_work=6.43, rin_icon=13.0, style='step'),
    'hexagon': dict(n=6, theta0=math.pi / 6, rin_work=7.62, rin_icon=13.0, style='brilliant'),
    'octagon': dict(n=8, theta0=0.0, rin_work=8.41, rin_icon=15.0, style='brilliant'),
}

# Picker order: the cuts the player asked for first, then the original three.
SHAPES = ['round', 'oval', 'princess', 'cushion', 'radiant', 'step', 'asscher', 'baguette',
          'pear', 'heart', 'cabochon', 'marquise', 'trillion', 'rose', 'briolette', 'portuguese', 'oldmine',
          'square', 'hexagon', 'octagon']

LABELS = {
    'round': 'Round brilliant', 'oval': 'Oval', 'princess': 'Princess', 'cushion': 'Cushion',
    'radiant': 'Radiant', 'step': 'Emerald cut', 'asscher': 'Asscher', 'baguette': 'Baguette',
    'pear': 'Pear', 'heart': 'Heart', 'cabochon': 'Cabochon', 'marquise': 'Marquise',
    'trillion': 'Trillion', 'rose': 'Rose', 'briolette': 'Briolette', 'portuguese': 'Portuguese', 'oldmine': 'Old mine',
    'square': 'Square', 'hexagon': 'Hexagon', 'octagon': 'Octagon',
}


def U(a_deg):
    r = math.radians(a_deg)
    return math.cos(r), math.sin(r)


# ---------------------------------------------------------------- ideal outlines (dense boundary points)

def circle(cx, cy, R, n=1440):
    return [(cx + R * math.cos(t), cy + R * math.sin(t)) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def ellipse(a, b, n=1440):
    return [(a * math.cos(t), b * math.sin(t)) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def rrect(hx, hy, rc, n=360):
    pts = []
    for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        cx, cy = sx * (hx - rc), sy * (hy - rc)
        pts += circle(cx, cy, rc, n)
    return pts


def rect(hx, hy):
    return [(hx, hy), (-hx, hy), (-hx, -hy), (hx, -hy)]


def support(pts, a_deg):
    ux, uy = U(a_deg)
    return max(px * ux + py * uy for px, py in pts)


def tip_tangent(tip, c, R, side):
    """Normal angle (deg) of the line through `tip` tangent to circle (c, R); side=+1 right, -1 left."""
    vx, vy = c[0] - tip[0], c[1] - tip[1]
    D = math.hypot(vx, vy)
    phi = math.degrees(math.atan2(vy, vx))
    off = math.degrees(math.acos(-R / D))
    cands = [phi + off, phi - off]
    # the right-hand tangent has a normal with positive x
    cands.sort(key=lambda a: -side * math.cos(math.radians(a)))
    return cands[0]


def even(a0, a1, n):
    return [a0 + (a1 - a0) * k / (n - 1) for k in range(n)]


# ---------------------------------------------------------------- cut table

def build_cuts():
    """name -> dict(label, style, facets=[(angle_deg, d)], notch=None|dict, boundary pts)."""
    C = {}

    def add(name, style, pts, angles, notch=None):
        C[name] = dict(label=LABELS[name], style=style, pts=pts,
                       facets=[(a, support(pts, a)) for a in angles], notch=notch)

    twelve = [-90 + 30 * k for k in range(12)]
    add('round', 'brilliant', circle(0, 0, 8.75), twelve)
    add('oval', 'brilliant', ellipse(9.2, 6.9), twelve)
    add('princess', 'princess', rect(6.5, 6.5), [-90, 0, 90, 180])
    add('cushion', 'brilliant', rrect(7.5, 7.5, 4.3), twelve)
    # rectangles with clipped corners: sides at hx/hy, corner facets at 45 degrees
    def clipped(hx, hy, clip):
        dc = (hx + hy) / math.sqrt(2) - clip
        k = dc * math.sqrt(2)
        return [(hx, k - hx), (k - hy, hy), (-(k - hy), hy), (-hx, k - hx),
                (-hx, -(k - hx)), (-(k - hy), -hy), (k - hy, -hy), (hx, -(k - hx))]
    eight = [-90, -45, 0, 45, 90, 135, 180, 225]
    add('radiant', 'brilliant', clipped(8.45, 6.25, 1.55), eight)
    add('step', 'step', clipped(8.75, 5.75, 1.75), eight)
    add('asscher', 'step', clipped(7.55, 7.55, 2.55), eight)
    add('baguette', 'step', rect(8.55, 4.05), [-90, 0, 90, 180])
    # pear: round end below, point up
    pc, pR, pt = (0.0, 2.2), 6.6, (0.0, -9.0)
    a_r = tip_tangent(pt, pc, pR, +1)
    a_l = 180 - a_r
    add('pear', 'brilliant', circle(*pc, pR) + [pt], even(a_r, a_l, 10))
    # heart: two lobes, point down, a V notch between the lobes
    lc, lR, ht = (3.35, -2.15), 4.95, (0.0, 8.6)
    lobes = circle(lc[0], lc[1], lR) + circle(-lc[0], lc[1], lR) + [ht]
    t_r = tip_tangent(ht, lc, lR, +1)          # right flank, ends at the tip
    t_l = 180 - t_r
    right = even(-58, t_r, 4)
    left = even(t_l, 238, 4)
    apex_y, side = -3.3, math.radians(33)
    ua = (-math.cos(side), -math.sin(side))
    ub = (math.cos(side), -math.sin(side))
    da = apex_y * ua[1]
    db = apex_y * ub[1]
    notch = dict(a=(math.degrees(math.atan2(ua[1], ua[0])), da), b=(math.degrees(math.atan2(ub[1], ub[0])), db),
                 apex=-apex_y)
    C['heart'] = dict(label=LABELS['heart'], style='brilliant', pts=lobes, notch=notch,
                      facets=[(-90, None)] + [(a, support(lobes, a)) for a in right + left + [270]])
    add('cabochon', 'cabochon', ellipse(8.6, 7.4), [-90 + 36 * k for k in range(10)])
    # marquise: two arcs meeting in points left and right
    mx, mh = 9.25, 4.8
    mR = (mx * mx + mh * mh) / (2 * mh)
    up = [p for p in circle(0, mR - mh, mR, 4000) if p[1] <= 0 and abs(p[0]) <= mx]
    lo = [p for p in circle(0, -(mR - mh), mR, 4000) if p[1] >= 0 and abs(p[0]) <= mx]
    mpts = up + lo + [(mx, 0.0), (-mx, 0.0)]
    tipn = math.degrees(math.atan2(-(mR - mh), mx))   # upper arc normal at the right point
    arc_up = even(tipn, -180 - tipn, 4)                # -36 .. -144
    arc_lo = [-a for a in arc_up]
    angs = sorted(arc_up + arc_lo, key=lambda a: (a + 90) % 360)
    add('marquise', 'brilliant', mpts, angs)
    # trillion: a triangle with bulging sides, point up; three facets per side. It sits a
    # little low so the outline is centred in the frame.
    tR, ty, sag = 8.6, 1.0, 1.35
    tv = [(tR * math.cos(math.radians(a)), tR * math.sin(math.radians(a)) + ty) for a in (-90, 30, 150)]
    half = tR * math.sqrt(3) / 2
    arcR = (half * half + sag * sag) / (2 * sag)
    lean = math.degrees(math.asin(half / arcR))        # arc normal at the corners
    tpts = list(tv)
    for mid in (-30, 90, 210):
        ux, uy = U(mid)
        off = tR / 2 + sag - arcR                      # arc centre along the side's normal
        tpts += [(ux * off + arcR * math.cos(t), uy * off + ty + arcR * math.sin(t))
                 for t in np.radians(np.linspace(mid - lean, mid + lean, 400))]
    add('trillion', 'brilliant', tpts, [mid + k * lean for mid in (-30, 90, 210) for k in (-1, 0, 1)])
    # rose: a round, domed crown of triangles that meet in one point (no table)
    add('rose', 'rose', circle(0, 0, 8.35), twelve)
    # briolette: a long, slim drop with facets all over
    bc, bR, bt = (0.0, 3.1), 5.5, (0.0, -9.1)
    b_r = tip_tangent(bt, bc, bR, +1)
    add('briolette', 'briolette', circle(*bc, bR) + [bt], even(b_r, 180 - b_r, 8))
    # portuguese: round, with rows upon rows of small facets: the longest cut there is
    add('portuguese', 'portuguese', circle(0, 0, 8.8), [-90 + 22.5 * k for k in range(16)])
    # old mine: a chunky, slightly oblong cushion with a small table and an open culet
    add('oldmine', 'oldmine', rrect(8.3, 7.2, 5.2), eight)
    for name, g in REGULAR.items():
        n = g['n']
        C[name] = dict(label=LABELS[name], style=g['style'], regular=n,
                       facets=[(-90 + 360 * k / n, g['rin_work']) for k in range(n)], notch=None)
    # keep every facet line off pixel centres so rasterising has no ties
    for name, c in C.items():
        if c.get('regular'):
            continue
        out = []
        for a, d in c['facets']:
            if d is not None:
                d = round(d, 3)
                d = untie(a, d)
            out.append((round(a, 4), d))
        c['facets'] = out
    for k in SHAPES:
        C[k]['n'] = len(C[k]['facets'])
    return C


def untie(a, d):
    ux, uy = U(a)
    yy, xx = grid(FRAME, FRAME)
    proj = (xx.astype(np.float64) - 15.5) * ux + (yy.astype(np.float64) - 16.5) * uy
    for _ in range(50):
        if np.min(np.abs(proj - d)) >= 0.006:
            return d
        d = round(d + 0.01, 3)
    raise SystemExit(f'cannot untie facet at {a}')


# ---------------------------------------------------------------- rasterising

def planes(cut, scale=1.0):
    """[(ux, uy, d)] of the convex facets (notch excluded), scaled."""
    out = []
    for a, d in cut['facets']:
        if d is None:
            continue
        ux, uy = U(a)
        out.append((ux, uy, d * scale))
    return out


def notch_keep(cut, dx, dy, scale=1.0):
    n = cut.get('notch')
    if not n:
        return np.ones_like(dx, dtype=bool)
    (aa, da), (ab, db) = n['a'], n['b']
    ua, ub = U(aa), U(ab)
    sa = da * scale - (dx * ua[0] + dy * ua[1])
    sb = db * scale - (dx * ub[0] + dy * ub[1])
    return (sa >= 0) | (sb >= 0)


def gauge(cut, dx, dy, scale=1.0):
    """Normalised polygon distance (<= 1 inside the convex part) and the active facet index."""
    pl = planes(cut, scale)
    vals = np.stack([(dx * ux + dy * uy) / d for ux, uy, d in pl])
    return vals.max(0), vals.argmax(0)


def regular_metric(dx, dy, name):
    g = REGULAR[name]
    n, th0 = g['n'], g['theta0']
    r = None
    for k in range(n):
        a = th0 + k * 2 * math.pi / n
        v = dx * math.cos(a) + dy * math.sin(a)
        r = v if r is None else np.maximum(r, v)
    return r


def inside_mask(cut, scale, center, frame=FRAME):
    yy, xx = grid(frame, frame)
    dx, dy = xx - center[0], yy - center[1]
    if cut.get('regular'):
        name = [k for k, v in REGULAR.items() if v['n'] == cut['regular']][0]
        rin = REGULAR[name]['rin_work'] * scale
        return regular_metric(dx, dy, name) / rin <= 1
    r, _ = gauge(cut, dx, dy, scale)
    return (r <= 1) & notch_keep(cut, dx, dy, scale)


def vertices(cut, scale=1.0):
    """Corner points of the convex facet polygon, in facet-angle order."""
    pl = sorted(planes(cut, scale), key=lambda p: math.atan2(p[1], p[0]))
    vs = []
    for i in range(len(pl)):
        a1, b1, d1 = pl[i]
        a2, b2, d2 = pl[(i + 1) % len(pl)]
        det = a1 * b2 - a2 * b1
        vs.append(((d1 * b2 - d2 * b1) / det, (a1 * d2 - a2 * d1) / det))
    return vs


def outline_row(cut, scale, y):
    """Where the facet polygon crosses the horizontal line at height y."""
    vs = vertices(cut, scale)
    out = []
    for i in range(len(vs)):
        (x1, y1), (x2, y2) = vs[i], vs[(i + 1) % len(vs)]
        if (y1 > y) != (y2 > y):
            out.append(((x2 - x1) * (y - y1) / (y2 - y1) + x1, y))
    return out


def icon_scale(cut, limit=14.6):
    vs = vertices(cut)
    ext = max(max(abs(x) for x, _ in vs), max(abs(y) for _, y in vs))
    return round(limit / ext, 4)


# ---------------------------------------------------------------- finished art

def cut_art(pal, cut, scale, center, spark=2, material=None, frame=FRAME):
    """Finished gem art for a non-regular cut, in the same style as the original cut_shape:
    five lit tones per facet, darker creases between facets, palette outline, a sparkle."""
    p = P(pal)
    yy, xx = grid(frame, frame)
    cx, cy = center
    dx, dy = xx - cx, yy - cy
    r, e = gauge(cut, dx, dy, scale)
    ins = (r <= 1) & notch_keep(cut, dx, dy, scale)
    pl = planes(cut, scale)
    nang = np.array([math.atan2(uy, ux) for ux, uy, _ in pl])
    size = float(np.mean([d for _, _, d in pl]))
    style = cut['style']
    b = np.zeros((frame, frame))
    fid = np.full((frame, frame), -1.0)
    if style == 'cabochon':
        # smooth dome over the ideal ellipse: no facets, a soft highlight
        vs = vertices(cut, scale)
        a = max(abs(x) for x, _ in vs) + 0.4
        bb = max(abs(y) for _, y in vs) + 0.4
        q = np.sqrt((dx / a) ** 2 + (dy / bb) ** 2)
        z = np.sqrt(np.clip(1 - q * q, 0.0, 1)) * 0.9
        nx, ny = dx / a, dy / bb
        nl = np.sqrt(nx * nx + ny * ny + z * z) + 1e-6
        b = (nx * L3[0] + ny * L3[1] + z * L3[2]) / nl
        hl = ((dx + a * 0.34) / (a * 0.3)) ** 2 + ((dy + bb * 0.4) / (bb * 0.22)) ** 2 < 1
        b = np.where(hl, 1.2, b)
        v = np.clip((b + 0.2) / 1.25, 0, 0.999)
        tone = 1 + quant_idx(v, 5, 0.6)
        fid = np.zeros((frame, frame))
    elif style == 'briolette':
        # a drop with no table: rows of diamond-shaped facets wrapped around the body
        half = np.array([[max((abs(x) for x, yy_ in outline_row(cut, scale, y - cy)), default=0.0)] for y in range(frame)])
        half = np.maximum(half, 0.6)
        phi = np.arcsin(np.clip(dx / half, -1, 1))
        row_h = (3.1 if scale > 1.2 else 2.3)
        a = phi / math.radians(38) + dy / row_h / 2
        c = phi / math.radians(38) - dy / row_h / 2
        ia, ic = np.floor(a + 0.5), np.floor(c + 0.5)
        fid = ia * 40 + ic
        jit = ((np.abs(fid) * 7919) % 13) / 13 - 0.5
        mid = (ia + ic) / 2 * math.radians(38)           # facet centre around the drop
        slope = np.where(dy < cut['pts'][0][1] * scale * 0.2, -0.35, 0.3)
        nx, ny = np.sin(mid) * np.cos(slope), np.sin(slope)
        nz = np.cos(mid) * np.cos(slope)
        b = nx * L3[0] + ny * L3[1] + nz * L3[2] + jit * 0.5
        v = np.clip((b + 0.42) / 1.4, 0, 0.999)
        tone = 1 + quant_idx(v, 5, 0.0)
        edge = (fid != np.roll(fid, -1, 1)) & (fid != np.roll(fid, -1, 0))
        tone = np.where(edge & (tone > 1), tone - 1, tone)
    else:
        # step: concentric steps parallel to the outline; brilliant/princess: table, star, girdle
        if style == 'step':
            rings = [(0.42, 0.66, 'edge', 0.45), (0.66, 0.84, 'edge', 0.75), (0.84, 1.01, 'edge', 1.0)]
        elif style == 'princess':
            rings = [(0.36, 0.72, 'kite', 0.6), (0.72, 1.01, 'kite', 0.95)]
        elif style == 'rose':
            # six big triangles meet in the middle, a ring of small ones around them
            rings = [(0.0, 0.6, 'star', 0.5), (0.6, 1.01, 'kite', 0.95)]
        elif style == 'portuguese':
            rings = [(0.24, 0.5, 'pair', 0.4), (0.5, 0.76, 'edge', 0.7), (0.76, 1.01, 'pair', 1.0)]
        elif style == 'oldmine':
            rings = [(0.4, 0.74, 'kite', 0.6), (0.74, 1.01, 'edge', 1.0)]
        else:
            rings = [(0.5, 0.76, 'kite', 0.55), (0.76, 1.01, 'edge', 0.95)]
        tab = rings[0][0]
        # facet direction per pixel
        own = nang[e]
        ux, uy = np.cos(own), np.sin(own)
        side = np.sign(-uy * dx + ux * dy)            # which half of the facet sector
        vang = sorted([math.atan2(vy, vx) for vx, vy in vertices(cut, scale)])
        def half_width(a):
            # angular distance from a facet normal to its neighbouring corner
            ds = [abs(math.remainder(a - v, 2 * math.pi)) for v in vang]
            return min(ds)
        hw = np.array([half_width(a) for a in nang])[e]
        for i, (r0, r1, mode, tilt) in enumerate(rings):
            m = (r >= r0) & (r < r1)
            if mode == 'edge':
                th = own
                f = e.astype(float)
            elif mode == 'pair':   # two neighbouring sectors share a facet
                f = np.floor(e / 2)
                th = nang[0] + (f * 2 + 0.5) * (2 * math.pi / len(pl))
            elif mode == 'star':   # six triangles with a common tip
                k = np.floor((np.arctan2(dy, dx) + math.pi / 2) / (math.pi / 3))
                th = -math.pi / 2 + (k + 0.5) * math.pi / 3
                f = k % 6
            else:   # kite: each facet sector split in two at its normal
                th = own + side * hw * 0.5
                f = e * 2 + (side > 0)
            nx, ny, nz = math.sin(tilt) * np.cos(th), math.sin(tilt) * np.sin(th), math.cos(tilt)
            jit = (((f + i * 31) * 7919) % 13) / 13 - 0.5
            bb = nx * L3[0] + ny * L3[1] + nz * L3[2] + jit * 0.24
            if style == 'portuguese':
                bb = bb + np.where((f + i) % 2 == 0, 0.2, -0.24)   # neighbours glitter light and dark
            b = np.where(m, bb, b)
            fid = np.where(m, f + i * 100, fid)
        tb = 0.8 - (dx + dy) / (size * 3.2)
        b = np.where(r < tab, tb, b)
        # the domed crowns are all facets: more light from below keeps their shadow side readable
        lift, span = (0.34, 1.32) if style in ('rose', 'portuguese', 'oldmine') else (0.08, 1.2)
        v = np.clip((b + lift) / span, 0, 0.999)
        tone = 1 + quant_idx(v, 5, 0.0)
        edge = (fid != np.roll(fid, -1, 1)) | (fid != np.roll(fid, -1, 0))
        if style == 'portuguese':
            # facets are only a few pixels wide here: creases would leave nothing else
            edge = np.zeros_like(edge)
        tone = np.where(edge & (tone > 1), tone - 1, tone)
        if style == 'rose':
            seam = (fid != np.roll(fid, -1, 1)) & (r < 0.6)
            tone = np.where(seam & (tone > 2), tone - 1, tone)
        if style == 'oldmine':
            # the cut-off point at the bottom of the stone shows through the table
            cu = np.maximum(np.maximum(np.abs(dx), np.abs(dy)), (np.abs(dx) + np.abs(dy)) / 1.4) / size
            tone = np.where(cu < 0.13, np.maximum(2, tone - 2), tone)
    rgb = p[tone]
    if material:
        rgb = material(rgb, tone, ins, dx, dy, r)
    out = rgba(rgb, ins)
    out = outline(out, pal[0])
    if spark:
        if style == 'cabochon':
            pass
        else:
            vs = vertices(cut, scale)
            gx = int(cx - max(abs(x) for x, _ in vs) * 0.32)
            gy = int(cy - max(abs(y) for _, y in vs) * 0.34)
            sparkle(out, gx, gy, spark, pal[5])
    return out
