import { BALANCE } from '../../core/balance';
import { cm3, METAL_INFO } from '../../core/metal';
import { mulberry32 } from '../../core/rng';
import { METHODS, type Method, type OreLot } from '../../core/types';
import type { App } from '../app';
import { blit } from '../art';
import { assetUrl, img } from '../assets';
import { h, setText } from '../dom';
import { hostPal, renderHeap, richness, veinPal } from '../metalArt';
import { OreBench } from '../oreBench';
import { play } from '../sound';
import { button } from '../widgets';
import { METHOD_NAME, metalName } from './names';

const W = 96;
const H = 68;
const SHOW_MS = 1900;

/** What each method does. Which metal needs which is for the player to know. */
const HOW: Record<Method, string> = {
  pan: 'Swirl it in water. Light grains wash away, heavy ones stay.',
  magnet: 'Hold a magnet over it. Whatever is magnetic jumps up.',
  froth: 'Blow bubbles through it. Grains that cling float up in the foam.',
};

const WHY: Record<Method, string> = {
  pan: 'is so heavy that it stays in the pan',
  magnet: 'is magnetic',
  froth: 'clings to the bubbles',
};

/** One grain of dust in the animation. */
interface Grain {
  x: number;
  y: number;
  /** 0..1, when it starts to move and how fast. */
  at: number;
  drift: number;
  metal: boolean;
  c: string;
}

/** Pick the method that fits the metal. There is one try. */
export class SeparateView extends OreBench {
  private cards = new Map<Method, HTMLButtonElement>();
  private note = h('p', { class: 'pad-note method-note' });
  private go = button('Choose a method', { kind: 'gold', cls: 'use-method', onClick: () => this.use() });
  private choice = h('div', { class: 'methods' });
  private picked: Method | null = null;
  private grains: Grain[] = [];
  private grainsFor = '';
  private t0 = -1;

  constructor(app: App) {
    super(app, 'separate', {
      tip: ['One of three ways', 'Each metal has one method that gets it out of the dust. You get one try.'],
      art: { w: W, h: H },
      room: { desktop: [500, 138], phone: [8, 276], low: 12 },
      max: 7,
      empty: 'Nothing to separate',
    });
    this.canvas.setAttribute('aria-label', 'Sifted dust');
    for (const m of METHODS) {
      const b = h(
        'button',
        { class: 'pad-btn method', type: 'button', 'data-method': m, 'aria-pressed': 'false' },
        h('img', { src: assetUrl(`m_${m}`), class: 'sprite pad-img', alt: '' }),
        h('span', { class: 'pad-name' }, METHOD_NAME[m]),
      );
      b.addEventListener('click', () => this.pick(m));
      this.cards.set(m, b);
      this.choice.appendChild(b);
    }
    this.rows.append(this.choice, this.note, this.go);
  }

  protected listen(): void {
    this.picked = null;
    this.t0 = -1;
  }

  protected release(): void {
    this.picked = null;
    this.t0 = -1;
  }

  /** Losing the window must not undo a choice; only leaving the bench does. */
  override interrupt(): void {}

  private pick(m: Method): void {
    if (this.finished) return;
    this.picked = m;
    this.app.tips.mark('separate');
    this.lastKey = '';
    this.render();
  }

  private use(): void {
    const lot = this.lot();
    const m = this.picked;
    if (!lot || !m || lot === this.finished) return;
    this.plan(lot);
    // on show before the rules run: they redraw the panel, which must hold its tongue
    this.t0 = performance.now();
    this.finished = lot;
    const r = this.app.game.forge.separate(lot.id, m);
    if (!r.ok) {
      this.t0 = -1;
      this.finished = null;
      this.app.toast(r.message, 'bad');
      return;
    }
    play(m === 'magnet' ? 'clink' : 'splash');
    this.finish(lot);
    const box = this.canvas.getBoundingClientRect();
    const tell = () => {
      if (this.finished !== lot) return;
      play(r.right ? 'done' : 'red');
      if (!r.right) this.app.pop(`✕ Lost ${cm3(r.lost)}`, box.left + box.width / 2, box.top + box.height / 2, 'bad');
      this.lastKey = '';
      this.render();
    };
    setTimeout(tell, this.app.reducedMotion ? 0 : SHOW_MS);
  }

  protected override get settling(): boolean {
    return this.t0 >= 0 && !this.app.reducedMotion && performance.now() - this.t0 < SHOW_MS;
  }

  protected key(lot: OreLot): string {
    return `${this.picked}:${lot.method}`;
  }

  protected update(_lot: OreLot, done: boolean): void {
    this.rows.hidden = done && !this.settling;
    for (const [m, b] of this.cards) {
      const on = m === this.picked;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = done;
    }
    setText(this.note, this.picked ? HOW[this.picked] : `Pick one to see how it works. The wrong one loses ${BALANCE.separate.wrongLoss * 100}% of the metal.`);
    this.go.disabled = !this.picked || done;
    setText(this.go, this.picked ? `Use ${METHOD_NAME[this.picked].toLowerCase()}` : 'Choose a method');
  }

  protected hintText(lot: OreLot, done: boolean): string {
    if (this.settling) return 'Here it goes…';
    if (done) return 'Concentrate. The furnace is next.';
    return `How do you get ${metalName(lot.metal)} out of the dust? One try.`;
  }

  protected doneNote(lot: OreLot): string {
    const right = METAL_INFO[lot.metal].method;
    const name = metalName(lot.metal, true);
    return lot.method === right
      ? `✓ Right: ${name.toLowerCase()} ${WHY[right]}. Nothing lost.`
      : `✕ ${METHOD_NAME[lot.method!]} does not work on ${name.toLowerCase()}. It ${WHY[right]}, so it needs ${METHOD_NAME[right].toLowerCase()}. ${cm3(lot.lost.separate)} is gone.`;
  }

  // ---------------------------------------------------------------- art

  /** Fix every grain's place and colour before the method runs. */
  private plan(lot: OreLot): void {
    if (this.grainsFor === lot.id) return;
    this.grainsFor = lot.id;
    const rng = mulberry32(lot.seed ^ 0x5e9);
    const host = hostPal(lot.metal);
    const vein = veinPal(lot.metal);
    this.grains = Array.from({ length: 170 }, () => {
      const metal = rng() < richness(lot);
      const c = metal ? vein[1 + Math.floor(rng() * 3)]! : host[2 + Math.floor(rng() * 4)]!;
      return { x: rng(), y: rng(), at: rng(), drift: rng(), metal, c: `rgb(${c.join(',')})` };
    });
  }

  protected draw(lot: OreLot, now: number): void {
    this.plan(lot);
    const method = lot === this.finished ? lot.method : this.picked;
    const run = lot === this.finished ? (this.app.reducedMotion || this.t0 < 0 ? 1 : Math.min(1, (now - this.t0) / SHOW_MS)) : 0;
    if (!this.dirty && (run === 0 || run === 1) && method !== 'froth') return;
    this.dirty = run > 0 && run < 1;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);
    // only grains the method really catches end up where they should
    const right = lot.method ? METAL_INFO[lot.metal].method === lot.method : false;
    const caught = (g: Grain) => g.metal && (right || g.drift < 1 - BALANCE.separate.wrongLoss);
    if (method === 'pan') this.drawPan(caught, run, now);
    else if (method === 'magnet') this.drawMagnet(lot, caught, run);
    else if (method === 'froth') this.drawFroth(caught, run, now);
    else blit(ctx, renderHeap(lot.metal, lot.seed, 3, richness(lot), 56, 20), 20, H - 28);
  }

  private dot(c: string, x: number, y: number): void {
    this.ctx.fillStyle = c;
    this.ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }

  private drawPan(caught: (g: Grain) => boolean, run: number, now: number): void {
    const swirl = run > 0 && run < 1 ? Math.sin(now / 90) * 3 : 0;
    const px = 12 + swirl;
    const py = H - 38;
    this.ctx.drawImage(img('pan'), Math.round(px), py);
    for (const g of this.grains) {
      const a = g.x * Math.PI * 2 + (run > 0 ? run * 9 : 0);
      const r = Math.sqrt(g.y);
      const cx = px + 35.5;
      const cy = py + 9;
      const gone = !caught(g) && run > 0.12 + g.at * 0.75;
      if (gone) {
        // over the rim with the water
        const t = Math.min(1, (run - 0.12 - g.at * 0.75) * 5);
        if (t >= 1) continue;
        this.dot(g.c, cx + 26 + g.drift * 10 + t * 8, cy + 2 + t * t * 34);
        continue;
      }
      // what is heavy gathers in the middle
      const k = caught(g) ? 1 - run * 0.55 : 1;
      this.dot(g.c, cx + Math.cos(a) * r * 24 * k, cy + Math.sin(a) * r * 3.6 * k + (caught(g) ? run : 0));
    }
  }

  private drawMagnet(lot: OreLot, caught: (g: Grain) => boolean, run: number): void {
    // down, then up again with whatever sticks
    const down = Math.min(1, run / 0.3);
    const up = Math.max(0, (run - 0.6) / 0.4);
    const my = -8 + (run > 0 ? 24 * down - 14 * up : 0);
    const mx = W / 2 - 16;
    const floor = H - 9;
    for (const g of this.grains) {
      const hx = 20 + g.x * 56;
      const hy = floor - g.y * 17 * Math.sin(g.x * Math.PI);
      if (!caught(g) || run < 0.28 + g.at * 0.25) {
        this.dot(g.c, hx, hy);
        continue;
      }
      const t = Math.min(1, (run - 0.28 - g.at * 0.25) / 0.14);
      const pole = g.drift < 0.5 ? 4 : 26;
      const tx = mx + pole + (g.x - 0.5) * 11;
      const ty = my + 31 + g.y * 5;
      this.dot(g.c, hx + (tx - hx) * t, hy + (ty - hy) * t);
    }
    // the rest of the heap has weight of its own
    blit(this.ctx, renderHeap(lot.metal, lot.seed, 3, run > 0.5 && METAL_INFO[lot.metal].method === 'magnet' ? 0.03 : richness(lot), 50, 7), 23, floor - 5);
    this.ctx.drawImage(img('magnet'), mx, Math.round(my));
  }

  private drawFroth(caught: (g: Grain) => boolean, run: number, now: number): void {
    const x0 = 20;
    const y0 = H - 61;
    const ctx = this.ctx;
    ctx.drawImage(img('cell'), x0, y0);
    const left = x0 + 7;
    const wide = 42;
    const top = y0 + 13;
    const bottom = y0 + 52;
    // foam builds up on the water
    const foam = Math.round(9 * Math.min(1, run * 1.4));
    if (foam > 0)
      for (let x = 0; x < wide + 2; x++) {
        const hgt = foam - Math.round((Math.sin(x * 0.9) + Math.sin(x * 0.37 + 2)) * 1.1);
        for (let y = 0; y < hgt; y++) {
          ctx.fillStyle = (x * 7 + y * 5) % 6 === 0 ? '#9fc6e6' : (x + y * 3) % 5 === 0 ? '#cfe4f5' : '#f2f9ff';
          ctx.fillRect(left - 1 + x, top + 1 - y, 1, 1);
        }
      }
    if (run > 0) {
      for (let k = 0; k < 16; k++) {
        const u = (now / 900 + k * 0.37) % 1;
        const bx = left + ((k * 11) % wide) + Math.sin(u * 7 + k) * 1.5;
        const by = bottom - 3 - u * (bottom - top - 6);
        ctx.fillStyle = '#bfe6ff';
        ctx.fillRect(Math.round(bx), Math.round(by), 2, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(bx), Math.round(by), 1, 1);
      }
    }
    for (const g of this.grains) {
      const gx = left + g.x * wide;
      const rest = bottom - g.y * 5;
      if (run === 0) this.dot(g.c, gx, rest);
      else if (caught(g) && run > g.at * 0.6) {
        const t = Math.min(1, (run - g.at * 0.6) / 0.35);
        this.dot(g.c, gx + Math.sin(t * 9 + g.x * 9) * 1.5, rest + (top - 1 - g.y * Math.max(1, foam - 3) - rest) * t);
      } else {
        // stirred up, then it sinks again
        const s = Math.sin(Math.min(1, run * 1.6) * Math.PI) * g.drift * 26;
        this.dot(g.c, gx, rest - s);
      }
    }
  }
}
