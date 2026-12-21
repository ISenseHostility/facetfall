import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from items import *
from tools import pickaxe, hammer, cloth, wheel, sparkle_icon, coin_icon, chest_icon
O = os.path.join(HERE, 'out', 'art32'); os.makedirs(O, exist_ok=True)

def dull32(pal):
    g = cut_gem(32, pal)
    yy, xx = grid(32, 32)
    f = np.zeros((32, 32))
    for (bx, by, br) in ((0.68, 0.3, 0.2), (0.3, 0.68, 0.18), (0.7, 0.72, 0.15)):
        f = np.maximum(f, 1.2 - np.hypot(xx / 32 - bx, yy / 32 - by) / br)
    haze = (f + (bayer(32, 32) - 0.5) * 0.35) > 0.5
    body = (g[..., 3] > 0) & np.any(g[..., :3] != np.array(hx(pal[0])), axis=2)
    m = haze & body
    rgb = g[..., :3].astype(np.int32); grey = rgb.mean(axis=2, keepdims=True)
    g[m, :3] = (rgb * 0.35 + grey * 0.4 + np.array([150, 146, 168]) * 0.25).astype(np.uint8)[m]
    return g

out = {}
for g, pal in GEMS.items(): out[f'gem_{g}'] = cut_gem(32, pal)
out['rough_emerald'] = rough_gem(32, GEMS['emerald'], 7)
out['rough_emerald_s'] = rough_gem(32, GEMS['emerald'], 2)
g = geode(32, 4, False)
# hand-placed crack for the small sprite
path = [(18,15),(17,16),(17,17),(16,18),(15,19),(15,20),(14,21),(14,22),(15,23),(15,24),(14,25),(14,26)]
br = [(17,15),(16,15),(15,16),(14,16),(13,17),(12,17),(11,18)]
main = set(path) | set((x + 1, y) for x, y in path)
brs = set(br) | set((x, y + 1) for x, y in br)
allp = main | brs
for (x, y) in allp:
    if g[y, x, 3]: g[y, x, :3] = hx('#0a0608')
for (x, y) in path:
    if (x + 2, y) not in allp and g[y, x + 2, 3]: g[y, x + 2, :3] = hx('#ebe2d2')
for (x, y) in br:
    if (x, y + 2) not in allp and g[y + 2, x, 3]: g[y + 2, x, :3] = hx('#ebe2d2')
for (x, y, c) in ((16, 19, '#d08cf2'), (15, 21, '#a24ad2'), (16, 20, '#f8e8ff'), (15, 23, '#a24ad2')):
    g[y, x, :3] = hx(c)
out['geode_crack'] = g
out['geode'] = geode(32, 4); out['geode16'] = geode(16, 4)
out['geode_open'] = geode_open(32)
for m in ('gold', 'silver'): out[f'ingot_{m}'] = ingot(32, m)
out['chain_gold'] = chain(32); out['band_silver'] = band(32)
out['ring'] = ring(32); out['pendant'] = pendant(32); out['brooch'] = brooch(32); out['earrings'] = earrings(32)
out['coin8'] = coin(8)
out['gem_dull'] = dull32(GEMS['sapphire'])
out['pick'] = pickaxe(32); out['hammer'] = hammer(32); out['cloth'] = cloth(32)
out['i_pick'] = pickaxe(16); out['i_hammer'] = hammer(16); out['i_cut'] = wheel(16)
out['i_sparkle'] = sparkle_icon(16); out['i_coin'] = coin_icon(16); out['i_chest'] = chest_icon(16)
for k, v in out.items(): save(v, f'{O}/{k}.png')
sheet = np.zeros((560, 1400, 3), np.uint8); sheet[:] = hx('#120d1b'); x = y = 8; rowh = 0
for k, v in out.items():
    sc = 4 if v.shape[0] >= 24 else 6
    im_ = np.asarray(Image.fromarray(v, 'RGBA').resize((v.shape[1] * sc, v.shape[0] * sc), Image.NEAREST))
    if x + im_.shape[1] > 1392: x = 8; y += rowh + 8; rowh = 0
    paste(sheet, im_, x, y); x += im_.shape[1] + 8; rowh = max(rowh, im_.shape[0])
save(sheet, os.path.join(HERE, 'out', 's32.png'))

def emerald_crystal(s=32):
    from core import Sketch
    k = s / 32; sk = Sketch(s)
    E = GEMS['emerald']
    # host rock at base
    sk.poly([(3*k, 26*k), (8*k, 22*k), (24*k, 22*k), (30*k, 26*k), (27*k, 31*k), (6*k, 31*k)], '#57463a')
    sk.poly([(3*k, 26*k), (8*k, 22*k), (16*k, 22*k), (12*k, 27*k)], '#8a745f')
    # tilted hexagonal prism
    sk.poly([(9*k, 9*k), (14*k, 6*k), (14*k, 24*k), (9*k, 26*k)], E[3])        # left face
    sk.poly([(14*k, 6*k), (21*k, 6*k), (21*k, 24*k), (14*k, 24*k)], E[2])      # front face
    sk.poly([(21*k, 6*k), (25*k, 9*k), (25*k, 25*k), (21*k, 24*k)], E[1])      # right face
    sk.poly([(9*k, 9*k), (12*k, 4*k), (17*k, 2*k), (23*k, 3*k), (25*k, 9*k), (21*k, 6*k), (14*k, 6*k)], E[4])  # top
    sk.poly([(12*k, 5*k), (16*k, 3*k), (19*k, 4*k), (15*k, 5.5*k)], E[5])
    sk.rect(10*k, 11*k, 11*k, 20*k, E[4])
    sk.rect(17*k, 10*k, 18*k, 14*k, E[3]); sk.rect(16*k, 17*k, 17*k, 20*k, E[1])
    # small side crystal
    sk.poly([(24*k, 16*k), (28*k, 13*k), (30*k, 15*k), (29*k, 25*k), (25*k, 25*k)], E[2])
    sk.poly([(24*k, 16*k), (28*k, 13*k), (30*k, 15*k), (26*k, 17*k)], E[4])
    return sk.render(E[0], 0.5)
save(emerald_crystal(32), f'{O}/rough_emerald.png')
