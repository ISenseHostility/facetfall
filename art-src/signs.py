"""The sign with a workshop's steps on it, and the icons of the lapidary and the logbook.

Called by facetfall_assets.py. Everything but the icon is shown at 4x, like the header it hangs from:

  ui_sign.png       the board, a 9-slice (edge 3 px): two planks that tile sideways
  ui_chain.png      one link pair of the chain, tiles downwards
  ui_hook.png       the iron plate that bolts a chain to the board
  i_lapidary.png    16x16 icon: a cut gem
  i_book.png        16x16 icon: a book with a gem on its cover
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from core import hx, save, Sketch

ROOT = os.path.dirname(HERE)
DST = os.path.join(ROOT, 'src', 'assets')
INK = '#07050c'
# lighter than the header's beam, so the sign stands off from it
WOOD = ['#3a2413', '#5c3a20', '#744a29', '#8a5a33', '#9c6a3e', '#bd8850']
IRON = ['#2b2938', '#4a4a5e', '#7c7c92', '#b4b4c8']


def fill(a, x0, y0, x1, y1, c):
    a[y0:y1, x0:x1, :3] = hx(c)
    a[y0:y1, x0:x1, 3] = 255


def board(w=38, h=16, edge=3):
    """Dark outline, a lit top and left edge, a shaded bottom, and grain that repeats every w - 2 * edge px."""
    a = np.zeros((h, w, 4), np.uint8)
    fill(a, 0, 0, w, h, INK)
    fill(a, 1, 1, w - 1, h - 1, WOOD[2])
    rng = np.random.default_rng(8)
    tile = w - 2 * edge
    seam = h // 2
    for y in range(edge, h - edge):
        # each row is a few long strokes; they wrap round, so the tiles join up
        row = np.full(tile, 2 if y < seam else 1)
        for _ in range(3):
            x, n = int(rng.integers(tile)), int(rng.integers(5, 13))
            row[(x + np.arange(n)) % tile] += int(rng.choice([-1, 1, 1]))
        for x in range(1, w - 1): a[y, x, :3] = hx(WOOD[row[(x - edge) % tile]])
    fill(a, 1, seam, w - 1, seam + 1, WOOD[0])
    fill(a, 1, seam + 1, w - 1, seam + 2, WOOD[3])
    fill(a, 1, 1, w - 1, 2, WOOD[5]); fill(a, 1, 2, w - 1, 3, WOOD[3])
    fill(a, 1, h - 3, w - 1, h - 2, WOOD[1]); fill(a, 1, h - 2, w - 1, h - 1, WOOD[0])
    fill(a, 1, 2, 2, h - 2, WOOD[4]); fill(a, w - 2, 2, w - 1, h - 2, WOOD[0])
    for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)): a[y, x] = 0
    return a


def rows(lines, cols):
    a = np.zeros((len(lines), len(lines[0]), 4), np.uint8)
    for y, r in enumerate(lines):
        for x, ch in enumerate(r):
            if ch in cols: a[y, x, :3] = hx(cols[ch]); a[y, x, 3] = 255
    return a


CHAIN = ['.#o#.',
         '#o#s#',
         '#o#s#',
         '.#s#.',
         '.#d#.',
         '.#d#.']
HOOK = ['.#####.',
        '#lsssd#',
        '#s#l#d#',
        '#ddddd#',
        '.#####.']
METAL = {'#': INK, 'o': IRON[3], 'l': IRON[3], 's': IRON[2], 'd': IRON[1]}


def gem_icon():
    s = Sketch(16)
    s.poly([(4, 2), (12, 2), (15, 6.4), (8, 14.4), (1, 6.4)], '#4a8ae0')
    s.poly([(4, 2), (8, 2), (5.4, 6.4), (1, 6.4)], '#a8d4ff')
    s.poly([(8, 2), (12, 2), (10.6, 6.4), (5.4, 6.4)], '#e4f4ff')
    s.poly([(12, 2), (15, 6.4), (10.6, 6.4)], '#6aa8f4')
    s.poly([(1, 6.4), (5.4, 6.4), (8, 14.4)], '#7cb8fa')
    s.poly([(10.6, 6.4), (15, 6.4), (8, 14.4)], '#2c5cb0')
    return s.render(INK)


BOOK = ['................',
        '..############..',
        '.#rrrrrrrrrrrr#.',
        '.#dRRRRRRRRRRr#.',
        '.#dRRRRggRRRRr#.',
        '.#dRRRgwbgRRRr#.',
        '.#dRRgwbbbgRRr#.',
        '.#dRRgbbbcgRRr#.',
        '.#dRRRgbcgRRRr#.',
        '.#dRRRRggRRRRr#.',
        '.#dRRRRRRRRRRr#.',
        '.#dddddddddddd#.',
        '.#dppppppppppp#.',
        '.#dqqqqqqqqqqq#.',
        '..############..',
        '................']
COVER = {'#': INK, 'r': '#c8506a', 'R': '#a03450', 'd': '#6a1f38', 'g': '#f2c14e', 'w': '#e4f4ff', 'b': '#6aa8f4', 'c': '#2c5cb0', 'p': '#f4e8cc', 'q': '#c4b08c'}


def build():
    out = {'ui_sign': board(), 'ui_chain': rows(CHAIN, METAL), 'ui_hook': rows(HOOK, METAL), 'i_lapidary': gem_icon(), 'i_book': rows(BOOK, COVER)}
    for k, v in out.items(): save(v, os.path.join(DST, f'{k}.png'))
    print('wrote', len(out), 'sign PNGs')
    return out


if __name__ == '__main__':
    build()
