"""The guild: its hall, the tools it sells, the stars it gives, and the rock of the deeper shafts.

Called by facetfall_assets.py; run on its own it only rebuilds these files:

  i_guild.png              16x16 icon of the Guild tab: a shield with a star
  t_<tool>.png             16x16 icons of the tools that have no bench of their own
  star8, star8_off.png     8x8 star, earned and still to earn
  wall_<shaft>.png         wallface.png in the colours of each shaft: the same rock, pixel for pixel
  bg_/bgm_guild.png        the hall, desktop and phone
"""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from core import hx, fbm, save, Sketch
from items import cut_gem, GEMS
from scenes import Scene, ROCK, WOODR, STONEW, STEEL, GOLD, VELVET
from scenes4 import bricks, plank, lamp_sprite, wall_face4
from signs import rows, INK

ROOT = os.path.dirname(HERE)
DST = os.path.join(ROOT, 'src', 'assets')

# ---------------------------------------------------------------- icons

SHIELD = ['................',
          '.##############.',
          '.#gggggggggggg#.',
          '.#gVVVVVVvvvvd#.',
          '.#gVVVVwVvvvvd#.',
          '.#gVVVwwwvvvvd#.',
          '.#gVwwwwwyyvvd#.',
          '.#gVVwwwyyvvvd#.',
          '.#gVVwwyyyvvvd#.',
          '.#gVVwVvvyvvvd#.',
          '..#gVVVvvvvvd#..',
          '..#gVVVvvvvvd#..',
          '...#gVVvvvvd#...',
          '....#gVvvvd#....',
          '.....##gd##.....',
          '.......##.......']
SHIELD_C = {'#': INK, 'g': '#f2c14e', 'd': '#a8680e', 'V': '#8a4ad0', 'v': '#5e2c9c', 'w': '#fff2a8', 'y': '#f2c14e'}

STAR = ['...##...',
        '..#lg#..',
        '###lg###',
        '#llgggd#',
        '.#lggd#.',
        '.#lggd#.',
        '#ld##dd#',
        '.##..##.']
STAR_ON = {'#': INK, 'l': '#fff2a8', 'g': '#f2c14e', 'd': '#c0861e'}
STAR_OFF = {'#': INK, 'l': '#5e4c74', 'g': '#3a2e55', 'd': '#2c2343'}

BOARD = ['................',
         '.##############.',
         '.#lllllllllllw#.',
         '.#wccccccccccd#.',
         '.#wcpppcqqqqcd#.',
         '.#wcpkpcqkkqcd#.',
         '.#wcpppcqqqqcd#.',
         '.#wcpkpccccccd#.',
         '.#wcpppcpppccd#.',
         '.#wccccopkpccd#.',
         '.#wcqqqcpppccd#.',
         '.#wcqkqccccccd#.',
         '.#wddddddddddd#.',
         '.##############.',
         '..#w#......#w#..',
         '..###......###..']
BOARD_C = {'#': INK, 'l': '#bd8850', 'w': '#8a5a33', 'd': '#5c3a20', 'c': '#744a29', 'p': '#f4e8cc', 'q': '#d8c49c', 'k': '#6a533b', 'o': '#c8323e'}


def powder():
    """A keg with a burning fuse."""
    s = Sketch(16)
    s.poly([(3.5, 6), (12.5, 6), (13.6, 10.5), (12.5, 15), (3.5, 15), (2.4, 10.5)], '#8a5a33')
    s.poly([(3.5, 6), (6, 6), (5.4, 10.5), (6, 15), (3.5, 15), (2.4, 10.5)], '#bd8850')
    s.poly([(10.4, 6), (12.5, 6), (13.6, 10.5), (12.5, 15), (10.4, 15), (11, 10.5)], '#5c3a20')
    s.rect(2.8, 7.2, 13.2, 8.4, '#7c7c92'); s.rect(2.8, 12.6, 13.2, 13.8, '#7c7c92')
    s.line([(8, 6), (8.4, 4.4), (10.4, 3.4)], '#b4b4c8', 1.1)
    s.rect(10, 1, 13, 4, '#ffb53a'); s.rect(11, 2, 12, 3, '#fff4c0')
    return s.render(INK)


def chisel():
    """Steel blade, wooden handle, on the diagonal like the pick and the hammer."""
    s = Sketch(16)
    s.poly([(1.4, 12.2), (3.8, 14.6), (9.6, 8.8), (7.2, 6.4)], '#b4b4c8')
    s.poly([(1.4, 12.2), (2.6, 13.4), (8.4, 7.6), (7.2, 6.4)], '#e6e6f0')
    s.poly([(7.2, 5.4), (10.6, 8.8), (11.8, 7.6), (8.4, 4.2)], '#7c7c92')
    s.poly([(8.8, 4.6), (11.4, 7.2), (14.8, 3.8), (12.2, 1.2)], '#a8683a')
    s.poly([(8.8, 4.6), (10, 5.8), (13.4, 2.4), (12.2, 1.2)], '#d09a5c')
    return s.render(INK)


def wheel():
    """A toothed cutting wheel."""
    s = Sketch(16)
    for k in range(8):
        a = k * math.pi / 4
        c, d = math.cos(a), math.sin(a)
        s.poly([(8 + c * 4 - d * 1.7, 8 + d * 4 + c * 1.7), (8 + c * 7 - d * 1.1, 8 + d * 7 + c * 1.1),
                (8 + c * 7 + d * 1.1, 8 + d * 7 - c * 1.1), (8 + c * 4 + d * 1.7, 8 + d * 4 - c * 1.7)], '#8f8fa6')
    s.ell(2.6, 2.6, 13.4, 13.4, '#b4b4c8')
    s.ell(3.8, 3.8, 13.4, 13.4, '#7c7c92')
    s.ell(5, 5, 11, 11, '#f2c14e'); s.ell(6.6, 6.6, 9.4, 9.4, INK)
    return s.render(INK)


def paste_jar():
    """Polishing paste in a glass jar."""
    s = Sketch(16)
    s.rect(4, 1.5, 12, 4, '#a8683a'); s.rect(4, 1.5, 12, 2.6, '#d09a5c')
    s.poly([(3, 5), (13, 5), (13.6, 7), (13.6, 14.6), (2.4, 14.6), (2.4, 7)], '#2a8478')
    s.poly([(3, 5), (5.4, 5), (5, 14.6), (2.4, 14.6), (2.4, 7)], '#9cf0e4')
    s.rect(5.6, 8, 12, 12, '#f4e8cc'); s.rect(7, 9.2, 10.6, 10.6, '#c8323e')
    return s.render(INK)


def loupe():
    """A magnifying glass with a gem's glint in it."""
    s = Sketch(16)
    s.line([(9.4, 9.4), (14, 14)], '#a8683a', 2.8)
    s.ell(1.2, 1.2, 11.2, 11.2, '#f2c14e')
    s.ell(2.8, 2.8, 9.6, 9.6, '#a8d4ff')
    s.poly([(4, 6.8), (6.8, 4), (8, 4), (4, 8)], '#ffffff')
    return s.render(INK)


# ---------------------------------------------------------------- the shafts' rock

# as many tones as ROCK, darkest first; then the glint in the rock and its shade
SHAFT_ROCK = {
    'ember': (['#07050c', '#12080a', '#22100f', '#341815', '#48211b', '#5f2c22', '#7a3a29', '#8f4a32', '#a86040', '#cc8250', '#f0b070'], '#ff9a4a', '#c4303a'),
    'gallery': (['#07050c', '#080d18', '#0e1628', '#15213a', '#1d2f4e', '#284064', '#36547c', '#45688f', '#5c84a6', '#86acc4', '#bcdce4'], '#9cf0ff', '#2f6fd6'),
    'fern': (['#07050c', '#08110c', '#0f1d14', '#172b1d', '#203b27', '#2c4e33', '#3b6541', '#4b7a4d', '#66955c', '#94b876', '#cce0a0'], '#c6ff8a', '#8a4ad0'),
    'star': (['#07050c', '#0a0a14', '#12121f', '#1b1b2d', '#26263c', '#34344e', '#464664', '#58587a', '#747498', '#a0a0c0', '#dcdcf0'], '#ffffff', '#b4a0ff'),
}


def wall(shaft):
    ramp, glint, shade = SHAFT_ROCK[shaft]
    a = wall_face4(152, 104, None, [])
    out = a.copy()
    for old, new in [*zip(ROCK, ramp), ('#f8d25a', glint), ('#a8680e', shade)]:
        out[(a[..., :3] == hx(old)).all(-1) & (a[..., 3] > 0), :3] = hx(new)
    return out


# ---------------------------------------------------------------- the hall

VIOLET = ['#0c0616', '#1a0c30', '#2c164e', '#43226f', '#5e3292', '#7a48b4', '#9c6cd4']


def banner(S, x, y, w, h, gem, ramp):
    """Cloth on a gilded rod, with a swallowtail and a gem on it."""
    lx = S.xx - x
    tail = h - np.where(np.abs(lx - (w - 1) / 2) < w * 0.32, (w * 0.32 - np.abs(lx - (w - 1) / 2)), 0)
    cloth = (lx >= 0) & (lx < w) & (S.yy >= y) & (S.yy < y + tail)
    v = 0.6 + np.cos(lx / max(3, w / 3) * 2 * math.pi) * 0.12 - (S.yy - y) / h * 0.14
    S.paint(cloth, v, ramp, dither=0.35)
    S.paint(cloth & ((lx == 1) | (lx == w - 2)), np.full((S.H, S.W), 0.72), GOLD, dither=0.2)
    S.paint((lx >= -2) & (lx < w + 2) & (S.yy >= y - 2) & (S.yy < y), np.where(S.yy == y - 2, 0.9, 0.55), GOLD, lit=False)
    s = max(8, int(w * 0.6))
    S.sprite(cut_gem(s, GEMS[gem]), x + (w - s) // 2, y + int(h * 0.34) - s // 2 + 1)


def guild4(W, H, m):
    S = Scene(W, H, 0.48)
    lxs = [W * 0.5] if m else [W * 0.3, W * 0.5, W * 0.7]
    for x in lxs: S.glow(x, H * 0.08, W * (0.55 if m else 0.2), 0.75, 1.2)
    for x in ((0.08, 0.92) if m else (0.07, 0.93)): S.glow(W * x, H * 0.4, W * (0.35 if m else 0.14), 0.5, 1.0)
    S.glow(W * 0.5, H * 0.95, W * (0.7 if m else 0.42), 0.55, 1.6)
    S.vignette(0.5)
    rail, fl = int(H * 0.7), int(H * 0.88)
    S.paint(S.yy < rail, bricks(H, W, 12 if m else 18, 5 if m else 8, 23, 0.4, 0.54), STONEW)
    S.paint((S.yy >= rail) & (S.yy < fl), plank(H, W, 6 if m else 9, 17, True, 0.4, 0.52), WOODR)
    S.paint((S.yy >= rail) & (S.yy < rail + 3), np.where(S.yy == rail, 0.85, np.where(S.yy == rail + 2, 0.15, 0.6)), WOODR)
    S.paint(S.yy >= fl, plank(H, W, 4 if m else 5, 31, False, 0.36, 0.48), WOODR)
    S.paint(S.yy == fl, np.full((H, W), 0.12), WOODR)
    # a runner down the middle of the hall, wider towards the front
    half = W * (0.3 if m else 0.2) + (S.yy - fl) * 1.6
    run = (S.yy > fl) & (np.abs(S.xx - W / 2) < half)
    S.paint(run, 0.55 + (fbm(H, W, 2, 6, 1) - 0.5) * 0.12, VELVET)
    S.paint(run & (np.abs(S.xx - W / 2) > half - 3) & (np.abs(S.xx - W / 2) < half - 1), np.full((H, W), 0.8), GOLD)
    # the beam the lamps and the banners hang from
    bh = 4 if m else 7
    S.paint(S.yy < bh, np.where(S.yy == bh - 1, 0.2, np.where(S.yy == 0, 0.75, plank(H, W, bh, 6, False, 0.5, 0.6, False))), WOODR)
    ls = 6 if m else 8
    for x in lxs:
        S.paint((S.xx == int(x)) & (S.yy >= bh) & (S.yy < bh + 3), np.full((H, W), 0.5), STEEL, lit=False)
        S.sprite(lamp_sprite(ls), int(x) - ls // 2, bh + 3)
    if m:
        banner(S, 5, 9, 15, 44, 'ruby', VELVET); banner(S, W - 20, 9, 15, 44, 'sapphire', VIOLET)
    else:
        for x, g, r in ((6, 'ruby', VIOLET), (W - 29, 'sapphire', VIOLET), (34, 'emerald', VELVET), (W - 57, 'amethyst', VELVET)):
            banner(S, x, 12, 23, 72 if r is VIOLET else 56, g, r)
        # a cabinet at each side with what former masters made
        for x1 in (4, W - 38):
            y1 = int(H * 0.6)
            box = (S.xx >= x1) & (S.xx < x1 + 34) & (S.yy >= y1) & (S.yy < fl + 5)
            lx, ly = S.xx - x1, S.yy - y1
            S.paint(box, np.where((lx == 0) | (ly == 0), 0.85, np.where((lx == 33) | (ly % 17 == 0), 0.25, 0.55)), WOODR)
            S.paint(box & (lx > 1) & (lx < 32) & (ly % 17 > 1) & (ly % 17 < 15) & (ly < 51), np.full((H, W), 0.22), REDDARK)
            for k, g in enumerate(('sapphire', 'ruby', 'amethyst', 'emerald', 'ruby', 'sapphire')):
                S.sprite(cut_gem(9, GEMS[g]), x1 + 5 + (k % 2) * 14, y1 + 6 + (k // 2) * 17)
    return S.rgb


REDDARK = ['#120709', '#1e0b0e', '#2e1115', '#40181d']


def build():
    out = {'i_guild': rows(SHIELD, SHIELD_C), 'star8': rows(STAR, STAR_ON), 'star8_off': rows(STAR, STAR_OFF),
           't_powder': powder(), 't_chisel': chisel(), 't_wheel': wheel(), 't_paste': paste_jar(), 't_loupe': loupe(), 't_board': rows(BOARD, BOARD_C),
           'bg_guild': guild4(320, 178, False), 'bgm_guild': guild4(98, 174, True)}
    for k in SHAFT_ROCK: out[f'wall_{k}'] = wall(k)
    for k, v in out.items(): save(v, os.path.join(DST, f'{k}.png'))
    print('wrote', len(out), 'guild PNGs')
    return out


if __name__ == '__main__':
    build()
