import { BALANCE } from '../../core/balance';
import { BOWL_W, fineness, inBowl } from '../../core/grind';
import { toNativeF } from '../../core/masks';
import { RubTracker } from '../../core/polish';
import type { OreLot } from '../../core/types';
import type { App } from '../app';
import { blit } from '../art';
import { assetUrl, img } from '../assets';
import { h, setText } from '../dom';
import { hostPal, renderMortar } from '../metalArt';
import { OreBench } from '../oreBench';
import { play } from '../sound';
import { Bar, label } from '../widgets';

const N = 56;
/** Where the 32x32 grinding frame sits in the mortar art. */
const FRAME = 12;
/** The foot of the pestle in its own art. */
const FOOT = { x: 8, y: 25 };
/** What the ore is after each pass. */
export const TEXTURE = ['Gravel', 'Grit', 'Sand', 'Dust'] as const;

/** Rub the gravel down with the pestle. Works like polishing. */
export class GrindView extends OreBench {
  private pestle = h('img', { class: 'pestle', src: assetUrl('pestle'), alt: '' });
  private bar = new Bar('green', 'pass-bar');
  private what = label('');
  private percent = h('span', { class: 'num' });
  private tracker = new RubTracker(BOWL_W, inBowl);
  private pointer: number | null = null;
  private puffs: { x: number; y: number; vx: number; vy: number; t0: number; c: string }[] = [];
  private lastSound = 0;

  constructor(app: App) {
    super(app, 'grind', {
      tip: ['Grind it down', 'Hold and rub the pestle through the bowl, round and round, until the gravel is dust.'],
      art: { w: N, h: N },
      room: { desktop: [480, 118], phone: [8, 216], low: 12 },
      max: 9,
      empty: 'Nothing to grind',
    });
    this.canvas.setAttribute('aria-label', 'Mortar: rub to grind the gravel');
    this.wrap.classList.add('grind-wrap');
    this.wrap.append(this.pestle);
    this.rows.append(h('div', { class: 'prog-row' }, this.what, this.bar.el, this.percent));
  }

  protected listen(signal: AbortSignal): void {
    const w = this.wrap;
    w.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    w.addEventListener('pointermove', (e) => this.onMove(e), { signal });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      w.addEventListener(t, (e) => e.pointerId === this.pointer && this.release(), { signal });
    w.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    this.rest();
  }

  protected release(): void {
    this.pointer = null;
    this.tracker.end();
    this.pestle.classList.remove('held');
  }

  protected override scaled(scale: number): void {
    this.pestle.style.width = `${32 * scale}px`;
    this.pestle.style.height = `${32 * scale}px`;
    this.rest();
  }

  /** Put the foot of the pestle at a native canvas pixel. */
  private put(x: number, y: number): void {
    // the foot stays on the floor of the bowl
    const dx = x - N / 2;
    const dy = y - N / 2;
    const r = Math.hypot(dx, dy);
    const k = r > 14 ? 14 / r : 1;
    this.pestle.style.left = `${Math.round((N / 2 + dx * k - FOOT.x) * this.scale)}px`;
    this.pestle.style.top = `${Math.round((N / 2 + dy * k - FOOT.y) * this.scale)}px`;
  }

  private rest(): void {
    this.put(N / 2, N / 2 + 4);
  }

  private native(e: PointerEvent): { x: number; y: number } {
    const p = toNativeF(e.clientX, e.clientY, this.canvas.getBoundingClientRect(), N, N);
    return { x: p.x - FRAME, y: p.y - FRAME };
  }

  private onDown(e: PointerEvent): void {
    if (!e.isTrusted || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const lot = this.lot();
    if (!lot || lot === this.finished || this.pointer !== null) return;
    e.preventDefault();
    this.pointer = e.pointerId;
    try {
      this.wrap.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    const p = this.native(e);
    this.tracker.start(p, e.timeStamp > 0 ? e.timeStamp : performance.now());
    this.put(p.x + FRAME, p.y + FRAME);
    this.pestle.classList.add('held');
    this.app.tips.mark('grind');
  }

  private onMove(e: PointerEvent): void {
    if (e.pointerId !== this.pointer) return;
    const lot = this.lot();
    if (!lot || lot === this.finished) return;
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    let widths = 0;
    const samples: { x: number; y: number }[] = [];
    for (const ev of events.length ? events : [e]) {
      const r = this.tracker.move(this.native(ev), ev.timeStamp > 0 ? ev.timeStamp : performance.now());
      widths += r.widths;
      samples.push(...r.samples);
    }
    const p = this.native(e);
    this.put(p.x + FRAME, p.y + FRAME);
    if (widths <= 0) return;
    const now = performance.now();
    if (now - this.lastSound > 110) {
      this.lastSound = now;
      play('grind');
    }
    const at = samples[samples.length - 1];
    if (at && !this.app.reducedMotion && this.puffs.length < 40) {
      const pal = hostPal(lot.metal);
      for (let i = 0; i < 2; i++)
        this.puffs.push({ x: at.x + FRAME, y: at.y + FRAME, vx: (Math.random() - 0.5) * 26, vy: -6 - Math.random() * 16, t0: now, c: `rgb(${pal[3 + Math.floor(Math.random() * 3)]!.join(',')})` });
    }
    const r = this.app.game.forge.grind(lot.id, widths, samples);
    this.dirty = true;
    if (!r.passDone) return;
    if (r.finished) {
      play('done');
      this.release();
      this.rest();
      this.finish(lot);
    } else {
      play('pass');
      const box = this.canvas.getBoundingClientRect();
      const now2 = TEXTURE[lot.grind.passes]!;
      this.app.pop(`✓ ${now2}`, box.left + box.width / 2, box.top + box.height * 0.25, 'good');
    }
  }

  protected key(lot: OreLot): string {
    return `${lot.grind.passes}:${Math.floor(fineness(lot.grind) * 100)}`;
  }

  protected update(lot: OreLot): void {
    const f = fineness(lot.grind);
    this.bar.set(f);
    setText(this.what, TEXTURE[lot.grind.passes]!);
    setText(this.percent, `${Math.floor(f * 100)}%`);
  }

  protected hintText(lot: OreLot, done: boolean): string {
    return done ? 'Rock dust and ore dust, all mixed up. Sieve it next.' : `Rub until the ${TEXTURE[Math.min(lot.grind.passes, BALANCE.grind.passes - 1)]!.toLowerCase()} is dust.`;
  }

  protected doneNote(): string {
    return 'Ground to dust. Grinding loses nothing.';
  }

  protected draw(lot: OreLot, now: number): void {
    if (!this.dirty && !this.puffs.length) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, N, N);
    ctx.drawImage(img('mortar'), 0, 0);
    blit(ctx, renderMortar(lot), FRAME, FRAME);
    this.puffs = this.puffs.filter((p) => now - p.t0 < 420);
    for (const p of this.puffs) {
      const t = (now - p.t0) / 1000;
      ctx.globalAlpha = Math.max(0, 1 - t / 0.42);
      ctx.fillStyle = p.c;
      ctx.fillRect(Math.round(p.x + p.vx * t), Math.round(p.y + p.vy * t + 40 * t * t), 1, 1);
    }
    ctx.globalAlpha = 1;
    this.dirty = false;
  }
}
