from core import *
from items import METAL, OUT

WOOD = ['#2c1b11', '#53341d', '#86572f', '#b07a45', '#d29a5e']
STEEL = ['#2a2a38', '#5a5a70', '#9a9ab2', '#d4d4e4', '#ffffff']

def pickaxe(s, rot=-38):
    k = s / 48; sk = Sketch(s)
    cx = s / 2
    # handle
    sk.rect(cx - 2.2 * k, 14 * k, cx + 2.2 * k, 46 * k, WOOD[2])
    sk.rect(cx - 2.2 * k, 14 * k, cx - 0.6 * k, 46 * k, WOOD[3])
    sk.rect(cx + 0.8 * k, 14 * k, cx + 2.2 * k, 46 * k, WOOD[1])
    for y in (36, 40):
        sk.rect(cx - 2.6 * k, y * k, cx + 2.6 * k, (y + 2) * k, '#3a2418')
    # head: crescent band
    def arc(r, a0, a1, cy):
        return [(cx + math.cos(math.radians(a)) * r, cy + math.sin(math.radians(a)) * r * 0.55) for a in np.linspace(a0, a1, 24)]
    cy = 22 * k
    outer = arc(22 * k, 180, 360, cy + 4 * k)
    inner = arc(18 * k, 360, 180, cy + 8 * k)
    sk.poly(outer + inner, STEEL[1])
    sk.poly(arc(22 * k, 185, 355, cy + 4 * k) + arc(19.5 * k, 355, 185, cy + 6 * k), STEEL[2])
    sk.poly(arc(21.5 * k, 200, 330, cy + 4 * k) + arc(20.5 * k, 330, 200, cy + 4.5 * k), STEEL[3])
    sk.rect(cx - 3.5 * k, 9 * k, cx + 3.5 * k, 16 * k, STEEL[0])
    sk.rect(cx - 2.5 * k, 10 * k, cx + 1 * k, 12 * k, STEEL[2])
    sk.rotate(rot)
    return sk.render()

def hammer(s, rot=-28):
    k = s / 48; sk = Sketch(s); cx = s / 2
    sk.rect(cx - 2.4 * k, 16 * k, cx + 2.4 * k, 46 * k, WOOD[2])
    sk.rect(cx - 2.4 * k, 16 * k, cx - 0.6 * k, 46 * k, WOOD[3])
    sk.rect(cx + 1 * k, 16 * k, cx + 2.4 * k, 46 * k, WOOD[1])
    sk.rect(cx - 2.8 * k, 38 * k, cx + 2.8 * k, 46 * k, '#3a2418')
    sk.rect(cx - 15 * k, 4 * k, cx + 15 * k, 18 * k, STEEL[1])
    sk.rect(cx - 15 * k, 4 * k, cx + 15 * k, 8 * k, STEEL[3])
    sk.rect(cx - 15 * k, 8 * k, cx + 15 * k, 13 * k, STEEL[2])
    sk.rect(cx - 15 * k, 4 * k, cx - 12 * k, 18 * k, STEEL[0])
    sk.rect(cx + 12 * k, 4 * k, cx + 15 * k, 18 * k, STEEL[1])
    sk.rect(cx - 11 * k, 5 * k, cx - 4 * k, 6 * k, STEEL[4])
    sk.rotate(rot)
    return sk.render()

def wheel(s):
    k = s / 24; sk = Sketch(s); c = s / 2
    pts = []
    for i in range(32):
        a = i / 32 * 2 * math.pi; r = (11.2 if i % 2 == 0 else 9.6) * k
        pts.append((c + math.cos(a) * r, c + math.sin(a) * r))
    sk.poly(pts, STEEL[1])
    sk.ell(c - 8.6 * k, c - 8.6 * k, c + 8.6 * k, c + 8.6 * k, STEEL[2])
    sk.ell(c - 8.6 * k, c - 8.6 * k, c + 5 * k, c + 5 * k, STEEL[3])
    sk.ell(c - 4 * k, c - 4 * k, c + 4 * k, c + 4 * k, STEEL[1])
    sk.ell(c - 2 * k, c - 2 * k, c + 2 * k, c + 2 * k, '#07050c')
    return sk.render()

def star_pts(cx, cy, R, r, n=4, rot=-90):
    pts = []
    for i in range(n * 2):
        a = math.radians(rot + i * 180 / n); rr = R if i % 2 == 0 else r
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    return pts

def sparkle_icon(s):
    k = s / 24; sk = Sketch(s)
    sk.poly(star_pts(10 * k, 13 * k, 10 * k, 2.6 * k), '#e0a21c')
    sk.poly(star_pts(10 * k, 13 * k, 7 * k, 1.6 * k), '#f8d25a')
    sk.poly(star_pts(10 * k, 13 * k, 3 * k, 1.2 * k), '#ffffff')
    sk.poly(star_pts(19 * k, 5 * k, 4.4 * k, 1.4 * k), '#f8d25a')
    sk.poly(star_pts(19.5 * k, 18.5 * k, 3 * k, 1 * k), '#e0a21c')
    return sk.render()

def coin_icon(s):
    k = s / 24; sk = Sketch(s); g = METAL['gold']
    sk.ell(2 * k, 2 * k, 22 * k, 22 * k, g[2])
    sk.ell(2 * k, 2 * k, 21 * k, 21 * k, g[3])
    sk.ell(4.5 * k, 4.5 * k, 19.5 * k, 19.5 * k, g[2], width=1.2 * k)
    sk.poly([(12 * k, 7 * k), (17 * k, 12 * k), (12 * k, 17 * k), (7 * k, 12 * k)], g[4])
    sk.poly([(12 * k, 7 * k), (17 * k, 12 * k), (12 * k, 12 * k), (7 * k, 12 * k)], g[5])
    sk.ell(5 * k, 5 * k, 8 * k, 8 * k, g[5])
    return sk.render(g[0])

def chest_icon(s):
    k = s / 24; sk = Sketch(s)
    sk.rect(2 * k, 11 * k, 22 * k, 21 * k, WOOD[2])
    sk.rect(2 * k, 11 * k, 22 * k, 13 * k, WOOD[1])
    sk.poly([(2 * k, 11 * k), (2 * k, 7 * k), (5 * k, 4 * k), (19 * k, 4 * k), (22 * k, 7 * k), (22 * k, 11 * k)], WOOD[3])
    sk.rect(2 * k, 5.5 * k, 22 * k, 7 * k, WOOD[4])
    for x in (5, 17):
        sk.rect(x * k, 4 * k, (x + 2) * k, 21 * k, '#e0a21c')
    sk.rect(10 * k, 9 * k, 14 * k, 15 * k, '#f8d25a')
    sk.rect(11.5 * k, 11 * k, 12.5 * k, 13.5 * k, '#2a1804')
    return sk.render()

def cloth(s):
    k = s / 48; sk = Sketch(s)
    T = ['#0e3a36', '#1c5e56', '#2a8478', '#4ec0b0', '#9cf0e4']
    sk.poly([(6 * k, 20 * k), (16 * k, 8 * k), (34 * k, 6 * k), (44 * k, 16 * k), (42 * k, 34 * k), (30 * k, 42 * k), (12 * k, 40 * k), (4 * k, 30 * k)], T[2])
    sk.poly([(16 * k, 8 * k), (34 * k, 6 * k), (40 * k, 14 * k), (24 * k, 16 * k), (10 * k, 18 * k)], T[3])
    sk.poly([(20 * k, 9 * k), (30 * k, 8 * k), (26 * k, 11 * k)], T[4])
    sk.poly([(10 * k, 30 * k), (28 * k, 26 * k), (42 * k, 34 * k), (30 * k, 42 * k), (12 * k, 40 * k)], T[1])
    sk.line([(12 * k, 24 * k), (26 * k, 20 * k), (38 * k, 24 * k)], T[1], 1.2 * k)
    sk.line([(8 * k, 33 * k), (22 * k, 31 * k)], T[0], 1 * k)
    return sk.render()

def all_tools():
    return {
        'pick48': pickaxe(48), 'hammer48': hammer(48), 'cloth48': cloth(48),
        'i_pick': pickaxe(24, -38), 'i_hammer': hammer(24, -28), 'i_cut': wheel(24),
        'i_sparkle': sparkle_icon(24), 'i_coin': coin_icon(24), 'i_chest': chest_icon(24),
    }

if __name__ == '__main__':
    t = all_tools()
    for kk, v in t.items(): save(v, f'{OUT}/{kk}.png')
    sheet = np.zeros((220, 1100, 3), np.uint8); sheet[:] = hx('#120d1b'); x = 10
    for kk, v in t.items():
        sc = 4 if v.shape[0] == 48 else 4
        im = np.asarray(Image.fromarray(v, 'RGBA').resize((v.shape[1] * sc, v.shape[0] * sc), Image.NEAREST))
        paste(sheet, im, x, 10); x += im.shape[1] + 10
    save(sheet, os.path.join(OUT, 'tools_sheet.png'))
