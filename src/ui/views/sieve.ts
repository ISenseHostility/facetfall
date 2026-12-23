import { BALANCE } from '../../core/balance';
import { cm3 } from '../../core/metal';
import { shakeOf, SieveTracker, type Shake } from '../../core/sieve';
import type { OreLot } from '../../core/types';
import type { App, Layout } from '../app';
import { blit, put } from '../art';
import { img } from '../assets';
import { h, setText } from '../dom';
import { groundTexel, hostPal, renderHeap, richness, veinPal } from '../metalArt';
import { OreBench } from '../oreBench';
import { play } from '../sound';
import { TimingBar } from '../timingBar';
import { Bar, label } from '../widgets';

const W = 132;
const H = 66;
const SIEVE_W = 48;
const SIEVE_Y = 8;
const TRAY_X = (W - 72) / 2;
const TRAY_Y = H - 21;
const MID = (W - SIEVE_W) / 2;
/** The speed gauge: how many steps, and the speed at its far end (sieve widths per second). */
const STEPS = 30;
const TOP_SPEED = 7.5;

const WORD: Record<Shake, string> = { slow: 'Too slow', good: 'Good', hard: 'Too hard!' };

interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t0: number;
  c: string;
  /** Falls onto the tray (rather than off the bench). */
  caught: boolean;
}

/** Shake the sieve from side to side: quick enough to sift, not so hard that the dust flies. */
export class SieveView extends OreBench {
  private gauge = new TimingBar('speed-bar');
  private word = h('span', { class: 'gauge-word outlined' });
  private bar = new Bar('green', 'pass-bar');
  private percent = h('span', { class: 'num' });
  private tracker = new SieveTracker();
  private pointer: number | null = null;
  /** Left edge of the sieve in art pixels, and where finger and sieve were at the press. */
  private x = MID;
  private from = { px: 0, x: 0 };
  private grains: Grain[] = [];
  private lastSound = 0;
  private lastPop = 0;
  private lastFrame = 0;
  private shown: Shake = 'slow';

  constructor(app: App) {
    super(app, 'sieve', {
      tip: ['Shake the sieve', 'Drag it left and right, quickly. Too slow does little, too hard throws metal off.'],
      art: { w: W, h: H },
      room: { desktop: [440, 208], phone: [0, 276], low: 84 },
      max: 6,
      empty: 'Nothing to sieve',
    });
    this.canvas.setAttribute('aria-label', 'Sieve: drag left and right to shake it');
    this.wrap.classList.add('sieve-wrap');
    this.bench.append(h('div', { class: 'gauge' }, this.gauge.el, this.word));
    this.rows.append(h('div', { class: 'prog-row' }, label('Sifted'), this.bar.el, this.percent));
  }

  override layout(l: Layout): void {
    if (l.low) this.gauge.layoutLow(STEPS, l.artW);
    else this.gauge.layout(STEPS, l.mobile ? 4 : 5, l.mobile ? l.stageW - 12 : Math.min(480, l.stageW - 420));
    super.layout(l);
  }

  protected listen(signal: AbortSignal): void {
    const b = this.bench;
    b.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    b.addEventListener('pointermove', (e) => this.onMove(e), { signal });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      b.addEventListener(t, (e) => e.pointerId === this.pointer && this.release(), { signal });
    b.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
  }

  protected release(): void {
    this.pointer = null;
    this.tracker.end();
    this.bench.classList.remove('held');
  }

  private onDown(e: PointerEvent): void {
    if (!e.isTrusted || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const lot = this.lot();
    if (!lot || lot === this.finished || this.pointer !== null) return;
    e.preventDefault();
    this.pointer = e.pointerId;
    try {
      this.bench.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    this.from = { px: e.clientX, x: this.x };
    this.tracker.start(this.x / SIEVE_W, e.timeStamp > 0 ? e.timeStamp : performance.now());
    this.bench.classList.add('held');
    this.app.tips.mark('sieve');
  }

  private onMove(e: PointerEvent): void {
    if (e.pointerId !== this.pointer) return;
    const lot = this.lot();
    if (!lot || lot === this.finished) return;
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const sum = { travel: 0, spill: 0 };
    let moved = 0;
    for (const ev of events.length ? events : [e]) {
      // what counts is how far the sieve itself goes: it stops at the ends of the bench
      const x = Math.max(1, Math.min(W - SIEVE_W - 1, this.from.x + (ev.clientX - this.from.px) / this.scale));
      moved += Math.abs(x - this.x);
      this.x = x;
      const r = this.tracker.move(x / SIEVE_W, ev.timeStamp > 0 ? ev.timeStamp : performance.now());
      sum.travel += r.travel;
      sum.spill += r.spill;
    }
    this.dirty = true;
    const now = performance.now();
    const how = shakeOf(this.tracker.speed(now));
    this.throwDust(lot, how, moved, now);
    if (now - this.lastSound > (how === 'hard' ? 140 : 90) && how !== 'slow') {
      this.lastSound = now;
      play(how === 'hard' ? 'spill' : 'sift');
    }
    if (sum.spill > 0 && now - this.lastPop > 700) {
      this.lastPop = now;
      this.app.pop('✕ Dust flies off', e.clientX, this.wrap.getBoundingClientRect().top + 40, 'bad');
    }
    if (this.app.game.forge.sift(lot.id, sum).finished) {
      play('done');
      this.release();
      this.finish(lot);
    }
  }

  /** Grains fall through the mesh, or over the rim when it is shaken too hard. */
  private throwDust(lot: OreLot, how: Shake, moved: number, now: number): void {
    if (this.app.reducedMotion || this.grains.length > 160) return;
    const host = hostPal(lot.metal);
    const vein = veinPal(lot.metal);
    const share = richness(lot);
    const n = Math.min(10, (moved / 5) * (how === 'slow' ? 0.4 : 1));
    for (let i = Math.random(); i < n; i++) {
      const pal = Math.random() < share ? vein[1 + Math.floor(Math.random() * 3)]! : host[3 + Math.floor(Math.random() * 3)]!;
      const c = `rgb(${pal.join(',')})`;
      const x = this.x + 8 + Math.random() * 32;
      if (how === 'hard' && Math.random() < 0.6) {
        const side = x > this.x + SIEVE_W / 2 ? 1 : -1;
        this.grains.push({ x, y: SIEVE_Y + 5, vx: side * (14 + Math.random() * 60), vy: -40 - Math.random() * 45, t0: now, c, caught: false });
      } else this.grains.push({ x, y: SIEVE_Y + 22, vx: (Math.random() - 0.5) * 4, vy: 4, t0: now, c, caught: true });
    }
  }

  protected key(lot: OreLot): string {
    return String(Math.floor((lot.sieve.progress / BALANCE.sieve.travel) * 100));
  }

  protected update(lot: OreLot): void {
    const f = Math.min(1, lot.sieve.progress / BALANCE.sieve.travel);
    this.bar.set(f);
    setText(this.percent, `${Math.floor(f * 100)}%`);
  }

  protected hintText(_lot: OreLot, done: boolean): string {
    return done ? 'Sifted. Now pick how to get the metal out of the dust.' : 'Keep the marker on green.';
  }

  protected doneNote(lot: OreLot): string {
    return lot.lost.sieve >= 0.5 ? `Sifted. ${cm3(lot.lost.sieve)} of metal flew off.` : 'Sifted without losing any metal.';
  }

  protected draw(lot: OreLot, now: number): void {
    const done = lot === this.finished;
    const dt = Math.min(100, now - this.lastFrame) / 1000;
    this.lastFrame = now;
    // speed gauge
    const speed = done ? 0 : this.tracker.speed(now);
    const how = shakeOf(speed);
    const { goodMin, goodMax } = BALANCE.sieve;
    const mark = Math.min(STEPS - 1, Math.floor((speed / TOP_SPEED) * STEPS));
    this.gauge.draw(
      (k) => {
        const v = ((k + 0.5) / STEPS) * TOP_SPEED;
        return v < goodMin ? 'cold' : v > goodMax ? 'rough' : 'perfect';
      },
      mark,
      this.pointer !== null,
    );
    if (this.pointer === null) setText(this.word, done ? 'Done' : 'Speed');
    else if (how !== this.shown || this.word.textContent !== WORD[how]) setText(this.word, WORD[how]);
    this.word.className = `gauge-word outlined ${this.pointer === null ? '' : how}`;
    this.shown = how;
    // let go: the sieve swings back to the middle
    if (this.pointer === null && Math.abs(this.x - MID) > 0.5) {
      this.x += (MID - this.x) * Math.min(1, dt * 8);
      this.dirty = true;
    }
    if (!this.dirty && !this.grains.length) return;
    this.dirty = false;
    const f = Math.min(1, lot.sieve.progress / BALANCE.sieve.travel);
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img('tray'), TRAY_X, TRAY_Y);
    if (f > 0) {
      const pw = Math.round(14 + 42 * Math.sqrt(f));
      const ph = Math.round(3 + 11 * f);
      blit(ctx, renderHeap(lot.metal, lot.seed, 3, richness(lot), pw, ph), Math.round(W / 2 - pw / 2), TRAY_Y + 12 - ph);
    }
    // grains between sieve and tray
    this.grains = this.grains.filter((g) => {
      const t = (now - g.t0) / 1000;
      const y = g.y + g.vy * t + 110 * t * t;
      if (g.caught ? y > TRAY_Y + 7 : y > H || t > 1.2) return false;
      ctx.fillStyle = g.c;
      ctx.fillRect(Math.round(g.x + g.vx * t), Math.round(y), 1, 1);
      return true;
    });
    const sx = Math.round(this.x);
    ctx.drawImage(img('sieve'), sx, SIEVE_Y);
    if (f < 1) blit(ctx, meshFill(lot, 1 - f), sx, SIEVE_Y);
  }
}

/** Dust still lying on the mesh: an oval that shrinks as it falls through. */
function meshFill(lot: OreLot, left: number): ImageData {
  const out = new ImageData(SIEVE_W, 24);
  const host = hostPal(lot.metal);
  const rx = 6 + 12 * left;
  const ry = 1.5 + 3 * left;
  const lift = Math.round(4 * left);
  for (let y = 0; y < 14; y++)
    for (let x = 0; x < SIEVE_W; x++) {
      const dx = (x - 23.5) / rx;
      const inBase = (yy: number) => dx * dx + ((yy - 7.5) / ry) ** 2 <= 1;
      let k = -1;
      for (let up = lift; up >= 0 && k < 0; up--) if (inBase(y + up)) k = up;
      if (k < 0) continue;
      const c = groundTexel(lot.metal, lot.seed, 2, x, y, richness(lot));
      put(out, y * SIEVE_W + x, !inBase(y - 1) && !inBase(y - 1 + lift) ? host[5]! : c);
    }
  return out;
}
