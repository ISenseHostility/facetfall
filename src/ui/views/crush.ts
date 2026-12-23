import { BALANCE } from '../../core/balance';
import { toNative } from '../../core/masks';
import { cm3 } from '../../core/metal';
import { buildOre } from '../../core/shell';
import type { OreLot } from '../../core/types';
import type { App } from '../app';
import { blit } from '../art';
import { assetUrl } from '../assets';
import { clear, h, replay, setText } from '../dom';
import { Hammer } from '../hammer';
import { orePatchPixels, renderHeap, renderOre, richness } from '../metalArt';
import { OreBench } from '../oreBench';
import { play } from '../sound';
import { label } from '../widgets';

const M = 6;
const N = 32 + M * 2;

/** Break the lump into gravel, one area per blow. */
export class CrushView extends OreBench {
  private hammer = new Hammer();
  private pedestal = h('img', { class: 'pedestal', src: assetUrl('pedestal'), alt: '' });
  private pips = h('div', { class: 'pips' });
  private left = h('span', { class: 'num' });
  /** The lump on the pedestal: another one is put down with a little thud. */
  private onPedestal: string | null = null;

  constructor(app: App) {
    super(app, 'crush', {
      tip: ['Break it up', 'Tap the ore: every blow turns an area into gravel. Hitting gravel scatters metal.'],
      art: { w: N, h: N },
      room: { desktop: [480, 158], phone: [16, 246], low: 12 },
      max: 10,
      empty: 'No ore to crush',
    });
    this.canvas.setAttribute('aria-label', 'Raw ore: tap rock to crush it');
    this.canvas.classList.add('crush-canvas');
    this.wrap.append(this.hammer.el);
    this.bench.append(this.pedestal);
    this.rows.append(h('div', { class: 'rock-left' }, label('Rock left'), this.pips, this.left));
  }

  protected listen(signal: AbortSignal): void {
    this.onPedestal = null;
    this.canvas.addEventListener('pointerdown', (e) => this.onPress(e), { signal });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
  }

  protected release(): void {
    this.hammer.clear();
    this.dirty = true;
  }

  protected override scaled(scale: number): void {
    const ps = Math.max(2, Math.min(5, Math.round(scale / 2)));
    this.pedestal.style.width = `${60 * ps}px`;
    this.pedestal.style.height = `${24 * ps}px`;
    this.pedestal.style.marginTop = `${-(M + 3) * scale}px`;
    this.hammer.layout(ps);
  }

  private onPress(e: PointerEvent): void {
    if (!e.isTrusted || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const lot = this.lot();
    if (!lot || lot === this.finished) return;
    const p = toNative(e.clientX, e.clientY, this.canvas.getBoundingClientRect(), N, N);
    if (!p) return;
    const x = p.x - M;
    const y = p.y - M;
    const r = this.app.game.forge.crush(lot.id, x, y);
    if (!r.ok || r.target === 'empty') return;
    this.app.tips.mark('crush');
    this.hammer.swing(e, this.wrap);
    const now = performance.now();
    const calm = this.app.reducedMotion;
    const pix = orePatchPixels(lot, r.patch);
    if (r.target === 'rock') {
      play('rock');
      if (!calm) this.hammer.scatter(pix, now, 9);
      this.hammer.crack(x, y, now);
      if (r.finished) {
        play('done');
        this.finish(lot);
      }
    } else {
      play('spill');
      if (!calm) this.hammer.scatter(pix, now, 18);
      this.app.pop(r.lost > 0 ? `✕ Scattered −${cm3(r.lost)}` : '✕ Already gravel', e.clientX, e.clientY, 'bad');
    }
    this.dirty = true;
  }

  protected key(lot: OreLot): string {
    return String(lot.crush.removed.length);
  }

  protected update(lot: OreLot): void {
    if (lot.id !== this.onPedestal) {
      this.onPedestal = lot.id;
      replay(this.canvas, 'land');
    }
    const n = buildOre(lot.seed, lot.crush.variant).count;
    clear(this.pips);
    for (let p = 0; p < n; p++) this.pips.appendChild(h('span', { class: `pip ${lot.crush.removed.includes(p) ? 'off' : 'on'}` }));
    setText(this.left, `${n - lot.crush.removed.length} / ${n}`);
  }

  protected hintText(lot: OreLot, done: boolean): string {
    if (done) return 'All gravel. Take it to the mortar.';
    return lot.crush.removed.length ? `Hit fresh rock. A blow on gravel scatters ${BALANCE.crush.scatter * 100}% of the metal.` : 'Tap the ore to break off a piece.';
  }

  protected doneNote(lot: OreLot): string {
    return lot.lost.crush > 0 ? `Crushed. ${cm3(lot.lost.crush)} of metal was scattered.` : 'Crushed without losing a grain.';
  }

  protected draw(lot: OreLot, now: number): void {
    if (!this.dirty && !this.hammer.busy) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, N, N);
    if (lot === this.finished) blit(ctx, renderHeap(lot.metal, lot.seed, 0, richness(lot), 38, 21), 3, N - 21 - 5);
    else blit(ctx, renderOre(lot), M, M);
    const layout = buildOre(lot.seed, lot.crush.variant);
    const removed = new Set(lot.crush.removed);
    this.hammer.draw(ctx, now, M, (x, y) => {
      const p = layout.patch[y * 32 + x]!;
      return p >= 0 && !removed.has(p);
    });
    this.dirty = false;
  }
}
