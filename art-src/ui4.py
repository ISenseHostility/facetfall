import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from core import *
from scenes4 import plank
from scenes import WOODR
O = os.path.join(HERE, 'out', 'art32'); os.makedirs(O, exist_ok=True)
def cv(w, h): return np.zeros((h, w, 4), np.uint8)
def f(a, x0, y0, x1, y1, c): a[y0:y1, x0:x1, :3] = hx(c); a[y0:y1, x0:x1, 3] = 255
def notch(a):
    h, w = a.shape[:2]
    for (x, y) in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)): a[y, x] = 0
def framed(s, outl, light, dark, body, fillc, inner=None):
    a = cv(s, s); f(a, 0, 0, s, s, outl); f(a, 1, 1, s - 1, s - 1, body)
    f(a, 1, 1, s - 1, 2, light); f(a, 1, 1, 2, s - 1, light); f(a, 1, s - 2, s - 1, s - 1, dark); f(a, s - 2, 1, s - 1, s - 1, dark)
    k = 2
    if inner: f(a, 3, 3, s - 3, s - 3, inner); k = 4
    f(a, k, k, s - k, s - k, fillc); notch(a); return a
out = {}
p = framed(16, '#07050c', '#75689a', '#211a33', '#3a2e55', '#17111f', inner='#0e0a17')
for (x, y) in ((2, 2), (13, 2), (2, 13), (13, 13)): f(p, x, y, x + 1, y + 1, '#f2c14e')
out['ui_panel'] = p                                     # slice 5 -> 20px
out['ui_slot'] = framed(8, '#07050c', '#0b0812', '#4b3c66', '#2c2343', '#1d1629')        # slice 2 -> 8px
out['ui_slot_sel'] = framed(8, '#2a1804', '#fff6cc', '#c0861e', '#f2c14e', '#2a2140')
out['ui_slot_empty'] = framed(8, '#07050c', '#0b0812', '#1a1428', '#100c17', '#100c17')
def button(outl, light, body, dark, s=8):
    a = cv(s, s); f(a, 0, 0, s, s, outl); f(a, 1, 1, s - 1, s - 1, body); f(a, 1, 1, s - 1, 2, light)
    f(a, 1, s - 3, s - 1, s - 1, dark); notch(a); return a
out['ui_btn_gold'] = button('#2a1804', '#fff2a8', '#f2c14e', '#c0861e')   # slice 3 -> 12px
out['ui_btn_dark'] = button('#07050c', '#6b5a86', '#3a2e55', '#261d38')
out['ui_btn_off'] = button('#07050c', '#2a2140', '#1d1629', '#17111f')
out['ui_tab'] = framed(8, '#2a1804', '#f2c14e', '#a8680e', '#c0861e', '#2a2140')        # slice 2 -> 8px
out['ui_bar'] = framed(8, '#07050c', '#07050c', '#3a2e55', '#0e0a17', '#0e0a17')         # slice 2 -> 8px
def tile(c3):
    a = cv(4, 3); f(a, 0, 0, 3, 3, c3[1]); f(a, 0, 0, 3, 1, c3[0]); f(a, 0, 2, 3, 3, c3[2]); f(a, 3, 0, 4, 3, '#0e0a17'); return a
out['ui_fill_gold'] = tile(['#fff2a8', '#f2c14e', '#c0861e'])
out['ui_fill_green'] = tile(['#b6f5bd', '#5ed16a', '#2f8a3c'])
out['ui_fill_violet'] = tile(['#c4b8dc', '#8a7aaa', '#4b3c66'])
def seg(c4):
    a = cv(8, 10); f(a, 0, 0, 7, 10, c4[1]); f(a, 0, 0, 7, 1, c4[0]); f(a, 0, 8, 7, 10, c4[2]); f(a, 0, 9, 7, 10, c4[3]); f(a, 7, 0, 8, 10, '#07050c'); return a
out['ui_seg_red'] = seg(['#ff8a8f', '#c4303a', '#8c1c26', '#5e0c1e'])
out['ui_seg_green'] = seg(['#c6ffcc', '#5ed16a', '#2f8a3c', '#14522a'])
mk = cv(5, 18); f(mk, 2, 2, 3, 16, '#ffffff'); f(mk, 1, 0, 4, 1, '#ffffff'); f(mk, 2, 1, 3, 2, '#ffffff'); f(mk, 1, 17, 4, 18, '#ffffff'); f(mk, 2, 16, 3, 17, '#ffffff')
out['ui_marker'] = outline(np.pad(mk, ((0, 0), (0, 0), (0, 0))))
def strip(w, h, top):
    v = plank(h, w, max(4, (h - 3) // 3), 4, False, 0.34, 0.44, False)
    a = cv(w, h); a[..., :3] = quant(v, WOODR, 0.3); a[..., 3] = 255
    rows = (0, 1) if top else (h - 1, h - 2)
    a[rows[0], :, :3] = hx('#07050c'); a[rows[1], :, :3] = hx('#86572f')
    for by in ((h // 4, 3 * h // 4) if h > 18 else (h // 2,)):
        f(a, 3, by, 5, by + 2, '#4a4a5e'); a[by, 3, :3] = hx('#b4b4c8')
    return a
out['ui_hdr'] = strip(32, 22, False); out['ui_hdr_m'] = strip(32, 16, False); out['ui_nav_m'] = strip(32, 21, True)
for k, v in out.items(): save(v, f'{O}/{k}.png')
print(len(out))
