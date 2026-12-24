import { BALANCE } from '../../core/balance';
import { heatStep, smeltLoss } from '../../core/furnace';
import { cm3, METAL_INFO, metalLeft } from '../../core/metal';
import type { Metal, OreLot } from '../../core/types';
import type { App, Layout } from '../app';
import { img } from '../assets';
import { h, setText } from '../dom';
import { HoldSurface } from '../holdSurface';
import { metalPal } from '../metalArt';
import { OreBench } from '../oreBench';
import { play } from '../sound';
import { TimingBar } from '../timingBar';
import { Bar, label } from '../widgets';
import { metalName } from './names';

const W = 104;
const H = 66;
const FURNACE_X = 38;
/** The mouth of the furnace in art pixels: a round arch. */
const MOUTH = { x0: FURNACE_X + 16, x1: FURNACE_X + 47, top: 26, floor: 57 };
const FIRE = ['#5a1408', '#a83418', '#e8601c', '#ffa82e', '#ffe08a', '#fffbe0'];

/** Blow air to keep the furnace at the melting point for a few seconds. */
export class SmeltView extends OreBench {
  private bar = new TimingBar();
  private surface: HoldSurface;
  private temp = h('div', { class: 'temp-line' });
  private heat = h('span', { class: 'heat-word' });
  private clockBar = new Bar('violet', 'pass-bar');
  private clock = h('span', { class: 'num' });
  /** Pointer on the bellows, or null. */
  private pointer: number | null = null;
  /** The furnace only runs while the player is at it: it waits for the first blow. */
  private running = false;
  private last = 0;
  private lastSound = 0;
  /** Last flicker of the fire that was drawn. */
  private beat = -1;

  constructor(app: App) {
    super(app, 'smelt', {
      tip: ['Mind the heat', `Hold to blow air: it gets hotter. Let go: it cools. Stay on green for ${BALANCE.smelt.durationMs / 1000} seconds.`],
      art: { w: W, h: H },
      room: { desktop: [440, 278], phone: [8, 346], low: 130 },
      max: 6,
      empty: 'Nothing to smelt',
    });
    this.canvas.setAttribute('aria-label', 'Furnace');
    this.surface = new HoldSurface('Hold to blow air', { down: (id) => this.press(id), up: (id) => this.letGo(id), cancel: (id) => this.letGo(id) }, this.temp, this.bar.el);
    this.temp.append(this.heat);
    this.bench.append(this.surface.el);
    this.rows.append(h('div', { class: 'prog-row' }, label('Time'), this.clockBar.el, this.clock));
  }

  override layout(l: Layout): void {
    if (l.low) this.bar.layoutLow(BALANCE.smelt.steps, l.artW);
    else this.bar.layout(BALANCE.smelt.steps, l.mobile ? 4 : 5, l.mobile ? l.stageW - 12 : Math.min(480, l.stageW - 420));
    super.layout(l);
  }

  protected listen(signal: AbortSignal): void {
    this.surface.mount(signal);
  }

  /** Marker step on the bar right now. */
  get step(): number {
    const lot = this.lot();
    return lot ? heatStep(lot.smelt.temp) : 0;
  }

  protected release(): void {
    this.pointer = null;
    this.running = false;
    this.surface.held(false);
    this.dirty = true;
  }

  override interrupt(): void {
    if (!this.running) return;
    this.release();
    this.render();
    this.app.toast('Furnace paused. Hold to carry on.', 'info');
  }

  private press(id: number): boolean {
    const lot = this.lot();
    if (!lot || lot === this.finished || this.pointer !== null) return false;
    this.pointer = id;
    this.running = true;
    this.last = performance.now();
    this.surface.held(true);
    this.app.tips.mark('smelt');
    this.render();
    return true;
  }

  private letGo(id: number): void {
    if (id !== this.pointer) return;
    this.pointer = null;
    this.surface.held(false);
  }

  override frame(now: number): void {
    const lot = this.lot();
    if (lot && lot !== this.finished && this.running) {
      // a dropped frame must not cook the metal
      const dt = Math.max(0, Math.min(100, now - this.last));
      this.last = now;
      const blowing = this.pointer !== null;
      if (blowing && now - this.lastSound > 300) {
        this.lastSound = now;
        play('air');
      }
      const r = this.app.game.forge.blow(lot.id, blowing, dt);
      this.dirty = true;
      if (r.finished) {
        this.release();
        play('pour');
        play('done');
        this.finish(lot);
      } else this.render();
    }
    super.frame(now);
  }

  protected key(lot: OreLot): string {
    return `${this.running}:${lot.smelt.lit}:${Math.floor(lot.smelt.ms / 100)}`;
  }

  protected update(lot: OreLot, done: boolean): void {
    const total = BALANCE.smelt.durationMs;
    const left = (total - lot.smelt.ms) / 1000;
    this.clockBar.set(lot.smelt.ms / total);
    setText(this.clock, `${left.toFixed(1)}s`);
    this.surface.el.hidden = done;
  }

  protected hintText(lot: OreLot, done: boolean): string {
    if (done) return 'It is in the crucible now. Cast something from it.';
    if (!this.running) return lot.smelt.lit ? 'Paused. Hold the button to carry on.' : 'Hold the button to heat the furnace.';
    if (!lot.smelt.lit) return 'Heat it up. The clock starts at the green.';
    return 'Stay on green. Metal burns off outside it.';
  }

  protected doneNote(lot: OreLot): string {
    const lost = smeltLoss(lot.smelt);
    return `${cm3(metalLeft(lot))} of ${metalName(lot.metal)} poured into the crucible.${lost > 0.004 ? ` ${Math.round(lost * 100)}% burned off.` : ' Nothing burned off.'}`;
  }

  protected draw(lot: OreLot, now: number): void {
    const s = lot.smelt;
    const done = lot === this.finished;
    const zone = this.app.game.forge.heatZone(lot);
    this.bar.draw((k) => (k < zone.start ? 'cold' : k > zone.end ? 'rough' : 'perfect'), heatStep(s.temp), this.running);
    const how = this.app.game.forge.heat(lot);
    const word = !s.lit && how === 'cold' ? 'Heating up' : how === 'cold' ? 'Too cold' : how === 'hot' ? 'Too hot' : 'Just right';
    setText(this.heat, `${word} · ${Math.round((s.temp * BALANCE.smelt.maxCelsius) / 10) * 10} °C`);
    this.heat.className = `heat-word outlined ${how}`;
    this.heat.title = `${METAL_INFO[lot.metal].name} melts at ${METAL_INFO[lot.metal].melts} °C`;
    // the fire keeps flickering, at a pixel-art pace
    const beat = this.app.reducedMotion ? 0 : Math.floor(now / 90);
    if (!this.dirty && beat === this.beat) return;
    this.beat = beat;
    this.dirty = false;
    this.drawFurnace(lot.metal, done ? 0.5 : s.temp, s.air, done || (s.lit && how !== 'cold'), beat);
  }

  private drawFurnace(metal: Metal, temp: number, air: number, molten: boolean, beat: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img('furnace'), FURNACE_X, 2);
    // flames fill the arch from the floor up, hotter ones taller and paler
    const { x0, x1, top, floor } = MOUTH;
    const mid = (x0 + x1) / 2;
    const half = (x1 - x0 + 1) / 2;
    const power = Math.min(1, temp * 1.15 + air * 0.18);
    for (let x = x0; x <= x1; x++) {
      const u = (x - mid) / half;
      const roof = top + (1 - Math.sqrt(Math.max(0, 1 - u * u))) * half;
      const lick = 0.55 + 0.45 * Math.sin(x * 0.9 + beat * 1.7) * Math.sin(x * 0.37 - beat * 0.9) + 0.18 * Math.sin(x * 2.3 + beat * 2.9);
      const hgt = (floor - roof) * Math.min(1, power * (0.75 + 0.45 * lick) + 0.04);
      for (let y = floor; y > floor - hgt; y--) {
        if (y <= roof) break;
        const v = (floor - y) / Math.max(1, hgt); // 0 at the coals, 1 at the tip
        const tone = Math.floor((1 - v) * 3.2 + temp * 2.6 - Math.abs(u) * 1.2);
        ctx.fillStyle = FIRE[Math.max(0, Math.min(5, tone))]!;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // crucible in the fire, its content glowing once it melts
    const cx = Math.round(mid) - 12;
    const cy = floor - 22;
    ctx.drawImage(img('crucible'), cx, cy);
    const pal = metalPal(metal);
    for (let x = 0; x < 14; x++)
      for (let y = 0; y < 4; y++) {
        const dx = (x - 6.5) / 7;
        const dy = (y - 1.5) / 2;
        if (dx * dx + dy * dy > 1.02) continue;
        const wave = Math.sin(x * 0.8 + beat * 0.5 + y);
        ctx.fillStyle = molten ? (wave > 0.55 ? '#fffbe0' : wave > -0.2 ? '#ffd25a' : '#ff9a2e') : `rgb(${pal[1 + ((x + y) % 3)]!.join(',')})`;
        ctx.fillRect(cx + 5 + x, cy + 3 + y, 1, 1);
      }
    // bellows on the left, squeezed while they blow
    const squeezed = this.pointer !== null && beat % 6 < 4;
    ctx.drawImage(img(squeezed ? 'bellows_1' : 'bellows_0'), 4, floor - 18);
    if (air > 0.25 && !this.app.reducedMotion) {
      ctx.fillStyle = '#cfe4f5';
      for (let k = 0; k < 4; k++) {
        const q = (beat * 0.22 + k * 0.29) % 1;
        ctx.globalAlpha = 0.7 * (1 - q) * air;
        ctx.fillRect(Math.round(40 + q * 13), floor - 8 + ((k * 3) % 5), 2, 1);
      }
      ctx.globalAlpha = 1;
    }
  }
}
