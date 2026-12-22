import type { Px } from './art';
import { assetUrl } from './assets';
import { h } from './dom';

interface Chip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  c: string;
}

const ANCHOR = { x: 20, y: 15 };

/** The hammer and what it does to a rock on a canvas: the swing, flying chips and cracks. */
export class Hammer {
  readonly el: HTMLImageElement;
  private chips: { t0: number; list: Chip[] }[] = [];
  private cracks: { t0: number; pts: [number, number][] }[] = [];
  private scale = 4;

  constructor() {
    this.el = h('img', { class: 'hammer', src: assetUrl('hammer'), alt: '', hidden: true });
    this.el.addEventListener('animationend', () => {
      this.el.hidden = true;
      this.el.classList.remove('swing');
    });
  }

  layout(scale: number): void {
    this.scale = scale;
    this.el.style.width = `${32 * scale}px`;
    this.el.style.height = `${32 * scale}px`;
  }

  /** Something is still moving: keep drawing. */
  get busy(): boolean {
    return this.chips.length > 0 || this.cracks.length > 0;
  }

  clear(): void {
    this.chips = [];
    this.cracks = [];
    this.el.hidden = true;
  }

  swing(e: PointerEvent, wrap: HTMLElement): void {
    const r = wrap.getBoundingClientRect();
    this.el.style.left = `${Math.round(e.clientX - r.left - ANCHOR.x * this.scale)}px`;
    this.el.style.top = `${Math.round(e.clientY - r.top - ANCHOR.y * this.scale)}px`;
    this.el.hidden = false;
    this.el.classList.remove('swing');
    void this.el.offsetWidth;
    this.el.classList.add('swing');
  }

  /** Chips fly off the pixels `pix` (away from the centre of the 32x32 frame). */
  scatter(pix: readonly Px[], now: number, most = 14): void {
    if (!pix.length) return;
    let sx = 0;
    for (const p of pix) sx += p.x;
    const cx = sx / pix.length;
    const list: Chip[] = [];
    for (let k = 0; k < Math.min(most, pix.length); k++) {
      const p = pix[Math.floor((k / most) * pix.length)]!;
      const ax = p.x - 15.5 + (p.x - cx) * 0.6;
      const ay = p.y - 16.5 - 6;
      const len = Math.hypot(ax, ay) || 1;
      const sp = 14 + Math.random() * 18;
      list.push({ x: p.x, y: p.y, vx: (ax / len) * sp, vy: (ay / len) * sp - 10, c: `rgb(${p.c.join(',')})` });
    }
    this.chips.push({ t0: now, list });
  }

  /** Jagged cracks running from the impact into the surrounding rock. */
  crack(x: number, y: number, now: number): void {
    const pts: [number, number][] = [];
    for (let k = 0; k < 5; k++) {
      let a = (k / 5) * Math.PI * 2 + Math.random();
      let px = x + 0.5;
      let py = y + 0.5;
      for (let j = 0; j < 6; j++) {
        a += (Math.random() - 0.5) * 1.1;
        px += Math.cos(a);
        py += Math.sin(a);
        pts.push([Math.floor(px), Math.floor(py)]);
      }
    }
    this.cracks.push({ t0: now, pts });
  }

  /** Draw what is in the air. The 32x32 frame starts at (m, m); cracks only show where `isRock`. */
  draw(ctx: CanvasRenderingContext2D, now: number, m: number, isRock: (x: number, y: number) => boolean): void {
    this.cracks = this.cracks.filter((c) => now - c.t0 < 380);
    for (const c of this.cracks) {
      ctx.globalAlpha = Math.max(0, 1 - (now - c.t0) / 380);
      ctx.fillStyle = '#07050c';
      for (const [x, y] of c.pts) if (x >= 0 && y >= 0 && x < 32 && y < 32 && isRock(x, y)) ctx.fillRect(x + m, y + m, 1, 1);
    }
    this.chips = this.chips.filter((b) => now - b.t0 < 700);
    for (const b of this.chips) {
      const t = (now - b.t0) / 1000;
      ctx.globalAlpha = Math.max(0, 1 - (now - b.t0) / 700);
      for (const c of b.list) {
        ctx.fillStyle = c.c;
        ctx.fillRect(Math.round(c.x + m + c.vx * t), Math.round(c.y + m + c.vy * t + 60 * t * t), 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  }
}
