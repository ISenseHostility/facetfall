import type { FacetGrade } from '../core/cut';
import { ctx2d, img } from './assets';
import { h } from './dom';

/** Colour of one step on the bar. `cold` is the harmless side of a gauge. */
export type BarTone = FacetGrade | 'cold';

/**
 * The bar with the green zone and the marker, drawn step by step so what you see is
 * exactly what is judged. Cutting, setting, the furnace and the sieve all use it.
 */
export class TimingBar {
  readonly el: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private steps = 1;
  private cellW = 5;

  constructor(cls = 'cut-bar') {
    this.el = h('canvas', { class: cls });
    this.ctx = ctx2d(this.el);
  }

  /** `cellW` is the width of one step in art pixels, `maxW` the room there is on screen. */
  layout(steps: number, cellW: number, maxW: number): void {
    this.steps = steps;
    this.cellW = cellW;
    this.el.width = steps * cellW + 4;
    this.el.height = 18;
    this.ctx = ctx2d(this.el);
    const s = Math.max(2, Math.min(4, Math.floor(maxW / this.el.width)));
    this.el.style.width = `${this.el.width * s}px`;
    this.el.style.height = `${this.el.height * s}px`;
  }

  /** On a low screen: as wide as it can be, but no higher than it must. */
  layoutLow(steps: number, maxW: number): void {
    this.layout(steps, Math.max(3, Math.min(8, Math.floor((maxW / 2 - 4) / steps))), 0);
  }

  draw(toneAt: (step: number) => BarTone, marker: number, live = true): void {
    const { ctx, cellW: cw } = this;
    ctx.clearRect(0, 0, this.el.width, this.el.height);
    for (let k = 0; k < this.steps; k++) {
      const tone = toneAt(k);
      const x = 2 + k * cw;
      if (tone === 'cold') {
        ctx.fillStyle = '#1b2a4d';
        ctx.fillRect(x, 4, cw, 10);
        ctx.fillStyle = '#2f4a80';
        ctx.fillRect(x, 5, cw - 1, 7);
        ctx.fillStyle = '#4a6cae';
        ctx.fillRect(x, 5, cw - 1, 2);
        continue;
      }
      const tile = img(tone === 'perfect' ? 'ui_seg_green' : tone === 'okay' ? 'ui_seg_orange' : 'ui_seg_red');
      ctx.drawImage(tile, 0, 0, cw - 1, 10, x, 4, cw - 1, 10);
      ctx.drawImage(tile, 7, 0, 1, 10, x + cw - 1, 4, 1, 10);
      // a cue that does not rely on colour: solid underline under green, dotted under orange
      if (tone === 'perfect') {
        ctx.fillStyle = '#c6ffcc';
        ctx.fillRect(x, 15, cw, 2);
      } else if (tone === 'okay') {
        ctx.fillStyle = '#ffd29a';
        for (let px = x; px < x + cw; px++) if (px % 2 === 0) ctx.fillRect(px, 15, 1, 2);
      }
    }
    if (!live) ctx.globalAlpha = 0.5;
    ctx.drawImage(img('ui_marker'), 2 + marker * cw + Math.floor(cw / 2) - 2, 0);
    ctx.globalAlpha = 1;
  }
}
