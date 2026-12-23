import { castingPrice, cm3, ITEM_INFO, metalPrice, pourMs } from '../../core/metal';
import { ITEMS, METALS, type Ingot, type Item, type Metal, type Piece } from '../../core/types';
import { artScale, artStep, type App, type Layout, type View } from '../app';
import { blit, put } from '../art';
import { assetUrl, ctx2d, img, pixels } from '../assets';
import { clear, h, setText } from '../dom';
import { HoldSurface } from '../holdSurface';
import { castIcon } from '../metalArt';
import { PickDialog } from '../pickDialog';
import { play } from '../sound';
import { TipCard } from '../tip';
import { button, coin, label, panel } from '../widgets';
import { ingotName, metalName, pieceName } from './names';

const W = 64;
const H = 74;
/** The mould, and the 32x32 frame in it. */
const MOULD = { x: 8, y: 29 };
const FRAME = { x: MOULD.x + 8, y: MOULD.y + 6 };
const COOL_MS = 900;
/** The pour is heard again and again while it runs. */
const POUR_SOUND_MS = 600;

type What = Item | 'ingot';
const LIST: readonly What[] = ['ingot', ...ITEMS];
const nameOf = (w: What): string => (w === 'ingot' ? 'Ingot' : ITEM_INFO[w].name);
const gemsOf = (n: number): string => (n ? `${n} gem slot${n > 1 ? 's' : ''}` : 'no gem slots');

/**
 * Pour the molten metal: jewellery takes a fixed volume, an ingot any amount. Metal
 * runs for as long as the button is held. Letting go pauses it, and nothing leaves
 * the crucible for good before the mould is full, so there is nothing to lose.
 */
export class CastView implements View {
  readonly id = 'cast' as const;
  readonly el: HTMLElement;
  private tip: TipCard;
  private canvas = h('canvas', { class: 'bench-canvas', 'aria-label': 'Casting mould' });
  private ctx: CanvasRenderingContext2D;
  private wrap: HTMLElement;
  private bench: HTMLElement;
  private side: HTMLElement;
  private empty = h('div', { class: 'empty-state panel', hidden: true });
  private hint = h('p', { class: 'hint outlined' });
  private metals = h('div', { class: 'metals', role: 'group', 'aria-label': 'Metal in the crucible' });
  private picker = h('button', { class: 'btn btn-dark cut-choice item-choice', type: 'button', 'aria-haspopup': 'dialog' });
  private slider = h('input', { class: 'amount', type: 'range', min: 1, step: 1, 'aria-label': 'Metal for the ingot' });
  private sliderText = h('span', { class: 'num' });
  private sliderRow: HTMLElement;
  private useText = h('p', { class: 'use-line' });
  private surface: HoldSurface;
  private meltBtn = button('Melt an ingot', { cls: 'melt-btn', onClick: () => this.openIngots() });
  private setup = h('div', { class: 'cast-setup' });
  private result = h('div', { class: 'cast-result', hidden: true });
  private items = new PickDialog('What will it be?', 'Each piece needs its volume of metal. ◆ is how many gems it can hold.', 'item', 'item-dialog');
  private ingots = new PickDialog('Melt an ingot', 'It goes back into the crucible. Nothing is lost.', 'ingot', 'ingot-dialog');
  private what: What = 'ingot';
  /** Ingot size, or null for everything there is. */
  private amount: number | null = null;
  /** Metal in the mould so far, as ms of pouring, and what is being poured: a change of plan starts over. */
  private poured = 0;
  private plan = '';
  /** Pointer on the button, or null. */
  private pointer: number | null = null;
  private last = 0;
  private lastSound = 0;
  /** What just came out of the mould. */
  private made: { piece: Piece | null; ingot: Ingot | null; metal: Metal; what: What; t0: number } | null = null;
  private scale = 4;
  private mobile = false;
  private dirty = true;
  private lastKey = '';

  constructor(private app: App) {
    this.tip = new TipCard(app, 'cast', 'Hold to cast', 'Let go to pause. No metal is lost.');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = ctx2d(this.canvas);
    this.wrap = h('div', { class: 'bench-wrap' }, this.canvas);
    this.surface = new HoldSurface('Hold to cast', { down: (id) => this.press(id), up: (id) => this.letGo(id), cancel: (id) => this.letGo(id) });
    this.bench = h('div', { class: 'bench' }, this.wrap, this.surface.el);
    this.sliderRow = h('div', { class: 'amount-row' }, label('Amount'), this.slider, this.sliderText);
    this.slider.addEventListener('input', () => {
      const v = Number(this.slider.value);
      this.amount = v >= Number(this.slider.max) ? null : v;
      this.render();
    });
    this.picker.addEventListener('click', () => this.openItems());
    this.setup.append(this.picker, this.sliderRow, h('div', { class: 'cast-foot' }, this.useText, this.meltBtn));
    this.side = panel('bench-side cast-side side', label('In the crucible'), this.metals, this.setup, this.result);
    this.el = h('section', { class: 'view view-forge view-cast' }, this.bench, this.side, this.empty, this.hint, this.items.el, this.ingots.el);
  }

  mount(signal: AbortSignal): void {
    this.surface.mount(signal);
    this.made = null;
    this.lastKey = '';
    this.dirty = true;
    this.tip.mount();
  }

  unmount(): void {
    this.release();
    this.poured = 0; // what was in the mould runs back into the crucible
    this.made = null;
    this.items.close();
    this.ingots.close();
  }

  interrupt(): void {
    this.release();
    this.render();
  }

  layout(l: Layout): void {
    this.mobile = l.mobile;
    this.tip.place(l.mobile, this.el, this.wrap);
    const max = l.low ? Math.min(l.artW / W, (l.stageH - 70) / H) : l.mobile ? Math.min((l.stageW - 8) / W, (l.stageH - 370) / H) : Math.min((l.stageW - 520) / W, (l.stageH - 160) / H);
    this.applyScale(Math.max(1.5, Math.min(7, artScale(max, l.mobile))));
    this.dirty = true;
    this.lastKey = '';
  }

  private applyScale(s: number): void {
    this.scale = s;
    this.canvas.style.width = `${W * s}px`;
    this.canvas.style.height = `${H * s}px`;
  }

  shrink(): boolean {
    if (this.scale <= (this.mobile ? 1.5 : 2)) return false;
    this.applyScale(this.scale - artStep(this.mobile));
    return true;
  }

  /** The metal on the bench: the last one used, else whatever there is most of. */
  private metal(): Metal {
    const f = this.app.game.forge;
    const on = this.app.game.state.active.cast as Metal | null;
    if (on && f.molten(on) > 0) return on;
    return [...METALS].sort((a, b) => f.molten(b) - f.molten(a))[0]!;
  }

  private volume(): number {
    const have = this.app.game.forge.molten(this.metal());
    return this.what === 'ingot' ? Math.min(have, this.amount ?? have) : ITEM_INFO[this.what].volume;
  }

  render(): void {
    const g = this.app.game;
    const f = g.forge;
    const stored = f.ingots();
    const any = METALS.some((m) => f.molten(m) > 0) || stored.length > 0 || !!this.made;
    this.empty.hidden = any;
    this.bench.hidden = !any;
    this.side.hidden = !any;
    if (!any) {
      this.renderEmpty();
      return;
    }
    const metal = this.metal();
    const have = f.molten(metal);
    const need = this.volume();
    const plan = `${metal}:${this.what}:${need}`;
    if (plan !== this.plan) {
      this.plan = plan;
      this.poured = 0;
      this.dirty = true;
    }
    const enough = need > 0 && have >= need;
    const key = `${metal}:${METALS.map((m) => f.molten(m)).join(',')}:${this.what}:${need}:${stored.length}:${this.made ? (this.made.piece ?? this.made.ingot)!.id : ''}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.dirty = true;
      this.renderMetals(metal);
      this.setup.hidden = !!this.made;
      this.result.hidden = !this.made;
      if (this.made) this.renderResult(this.made);
      else this.renderSetup(metal, have, need, stored.length);
      this.surface.el.hidden = !!this.made;
      this.surface.btn.disabled = !enough;
    }
    this.surface.text(!enough ? 'Not enough metal' : this.pointer !== null ? 'Keep holding' : this.poured > 0 ? 'Hold to continue' : 'Hold to cast');
    this.tip.update(!this.made);
    setText(
      this.hint,
      this.made
        ? this.made.piece?.slots.length
          ? 'It has room for gems. Set them now, or any time later.'
          : 'Sell it at the market, or keep it.'
        : have === 0
          ? 'Melt an ingot to cast from it.'
          : this.pointer !== null
            ? 'Hold until the mould is full.'
            : this.poured > 0
              ? 'Paused. No metal is lost.'
              : 'Pick what to make, then hold to cast.',
    );
  }

  private renderMetals(metal: Metal): void {
    const f = this.app.game.forge;
    clear(this.metals);
    for (const m of METALS) {
      const v = f.molten(m);
      const b = h(
        'button',
        { class: `pad-btn metal ${m === metal && v > 0 ? 'active' : ''}`, type: 'button', 'data-metal': m, disabled: v === 0 || !!this.made, 'aria-pressed': m === metal && v > 0 ? 'true' : 'false', 'aria-label': `${metalName(m, true)}, ${cm3(v)}` },
        castIcon(m, 'ingot', 'sprite icon-1x'),
        h('span', { class: 'metal-name' }, metalName(m, true)),
        h('span', { class: 'num metal-vol' }, v ? (v / 1000).toFixed(v < 10_000 ? 2 : 1) : '–'),
      );
      b.addEventListener('click', () => {
        this.amount = null;
        this.app.game.setActive('cast', m);
      });
      this.metals.appendChild(b);
    }
  }

  private renderSetup(metal: Metal, have: number, need: number, stored: number): void {
    const ingot = this.what === 'ingot';
    const enough = need > 0 && have >= need;
    clear(this.picker);
    this.picker.append(
      castIcon(metal, this.what, 'sprite choice-icon'),
      h(
        'span',
        { class: 'choice-text' },
        h('span', { class: 'choice-name' }, nameOf(this.what)),
        h('span', { class: 'choice-note' }, ingot ? 'Any amount' : `${cm3(need)}, ${gemsOf(ITEM_INFO[this.what as Item].slots)}`),
      ),
      h('span', { class: 'choice-act' }, 'Change'),
    );
    this.sliderRow.hidden = !ingot || have < 2;
    this.slider.max = String(Math.max(1, have));
    this.slider.value = String(need);
    setText(this.sliderText, cm3(need));
    clear(this.useText);
    if (enough) {
      const worth = ingot ? metalPrice(metal, need) : castingPrice({ metal, item: this.what as Item, volume: need });
      this.useText.append(this.mobile ? 'Sells for ' : `Uses ${cm3(need)} of ${cm3(have)}. Sells for `, coin(worth));
    } else this.useText.append(have === 0 ? 'The crucible is empty.' : `Not enough ${metalName(metal)}: ${cm3(have)} of ${cm3(need)}.`);
    this.useText.classList.toggle('bad', !enough);
    this.meltBtn.hidden = stored === 0;
    setText(this.meltBtn, this.mobile ? 'Melt ingot' : `Melt ingot (${stored})`);
  }

  private renderResult(made: NonNullable<CastView['made']>): void {
    const { piece, ingot } = made;
    const f = this.app.game.forge;
    clear(this.result);
    const name = piece ? pieceName(piece) : ingotName(ingot!);
    const see = () => {
      this.app.collectionTab = piece ? 'jewellery' : 'ingots';
      this.app.game.setActive('collection', (piece ?? ingot)!.id);
      this.app.go('collection');
    };
    const again = button('Cast more', {
      kind: piece?.slots.length ? 'dark' : 'gold',
      onClick: () => {
        this.made = null;
        this.amount = null;
        this.app.refresh();
      },
    });
    this.result.append(
      h('div', { class: 'stone-name' }, name),
      h('div', { class: 'stone-sub' }, `${cm3((piece ?? ingot)!.volume)}, ${piece ? gemsOf(piece.slots.length) : 'pure metal'}`),
      h('div', { class: 'value-line' }, label('Sells for'), coin(piece ? f.piecePrice(piece) : f.ingotPrice(ingot!))),
      h(
        'div',
        { class: 'btn-row' },
        piece?.slots.length
          ? button('Set gems', {
              kind: 'gold',
              onClick: () => {
                this.app.game.setActive('set', piece.id);
                this.app.go('set');
              },
            })
          : null,
        again,
        button(piece ? 'See it' : 'Store it', { onClick: see }),
      ),
    );
  }

  private renderEmpty(): void {
    const lots = this.app.game.forge.lots().length;
    const key = `empty:${lots}`;
    this.tip.update(false);
    setText(this.hint, '');
    if (key === this.lastKey) return;
    this.lastKey = key;
    clear(this.empty);
    this.empty.append(
      h('img', { src: assetUrl('i_cast'), class: 'sprite icon-4x', alt: '' }),
      h('h2', null, 'The crucible is empty'),
      h('p', null, lots ? `Smelt ore to fill it. You have ${lots} lot${lots > 1 ? 's' : ''} in the workshop.` : 'Smelt ore to fill it. Raw ore is for sale at the market.'),
      h(
        'div',
        { class: 'btn-row' },
        button(lots ? 'Go smelt' : 'Buy ore', {
          kind: 'gold',
          onClick: () => {
            this.app.marketTab = 'ore';
            this.app.go(lots ? 'smelt' : 'market');
          },
        }),
      ),
    );
  }

  private openItems(): void {
    if (this.made) return;
    const metal = this.metal();
    const have = this.app.game.forge.molten(metal);
    this.items.open(
      LIST.map((w) => {
        const info = w === 'ingot' ? null : ITEM_INFO[w];
        const short = info ? have < info.volume : have === 0;
        return {
          key: w,
          art: castIcon(metal, w, 'sprite shape-icon'),
          name: nameOf(w),
          corner: info?.slots ? `◆${info.slots}` : undefined,
          note: info ? (info.volume / 1000).toFixed(2) : 'any',
          label: `${nameOf(w)}, ${info ? `${cm3(info.volume)}, ${gemsOf(info.slots)}` : 'any amount'}${short ? ', not enough metal' : ''}`,
          sel: w === this.what,
          disabled: short,
        };
      }),
      (w) => {
        this.what = w as What;
        this.app.refresh();
      },
    );
  }

  private openIngots(): void {
    const f = this.app.game.forge;
    this.ingots.open(
      f.ingots().map((i) => ({
        key: i.id,
        art: castIcon(i.metal, 'ingot', 'sprite shape-icon'),
        name: metalName(i.metal, true),
        note: (i.volume / 1000).toFixed(2),
        label: `${ingotName(i)}, ${cm3(i.volume)}`,
      })),
      (id) => {
        const r = f.meltIngot(id);
        if (!r.ok) {
          this.app.toast(r.message, 'bad');
          return;
        }
        play('pour');
        this.amount = null;
        this.app.toast(`${cm3(r.volume)} of ${metalName(r.metal)} melted.`, 'good');
      },
    );
  }

  // ---------------------------------------------------------------- pouring

  private press(id: number): boolean {
    if (this.made || this.pointer !== null || this.surface.btn.disabled) return false;
    this.pointer = id;
    this.last = performance.now();
    this.surface.held(true);
    this.app.tips.mark('cast');
    this.render();
    return true;
  }

  private letGo(id: number): void {
    if (id !== this.pointer) return;
    this.release();
    this.render();
  }

  private release(): void {
    this.pointer = null;
    this.surface.held(false);
    this.dirty = true;
  }

  /** The mould is full: now the metal is spent. */
  private finish(): void {
    const metal = this.metal();
    const what = this.what;
    this.release();
    this.poured = 0;
    const r = this.app.game.forge.cast(metal, what, what === 'ingot' ? this.volume() : undefined);
    if (!r.ok) {
      play('blocked');
      this.app.toast(r.message, 'bad');
      return;
    }
    play('extract');
    this.made = { piece: r.piece, ingot: r.ingot, metal, what, t0: performance.now() };
    this.amount = null;
    this.app.refresh();
  }

  // ---------------------------------------------------------------- art

  frame(now: number): void {
    if (this.pointer !== null) {
      // a dropped frame must not fill the mould
      this.poured += Math.max(0, Math.min(100, now - this.last));
      this.last = now;
      this.dirty = true;
      if (now - this.lastSound > POUR_SOUND_MS) {
        this.lastSound = now;
        play('pour');
      }
      if (this.poured >= pourMs(this.volume())) this.finish();
    }
    const t = this.made ? (this.app.reducedMotion ? Infinity : now - this.made.t0) : 0;
    if (!this.dirty && !(this.made && t < COOL_MS + 100)) return;
    this.dirty = false;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img('mould'), MOULD.x, MOULD.y);
    const metal = this.made?.metal ?? this.metal();
    const what = this.made?.what ?? this.what;
    const art = pixels(`cast_${what}_${metal}`);
    const fill = this.made ? 1 : Math.min(1, this.poured / pourMs(this.volume()));
    const cool = this.made ? Math.min(1, t / COOL_MS) : 0;
    let top = 32;
    let bottom = 0;
    for (let i = 0; i < 1024; i++)
      if (art.data[i * 4 + 3]) {
        top = Math.min(top, i >> 5);
        bottom = Math.max(bottom, i >> 5);
      }
    const line = bottom + 1 - (bottom + 1 - top) * fill;
    const out = new ImageData(32, 32);
    for (let i = 0; i < 1024; i++) {
      if (!art.data[i * 4 + 3]) continue;
      const x = i % 32;
      const y = i >> 5;
      const own: [number, number, number] = [art.data[i * 4]!, art.data[i * 4 + 1]!, art.data[i * 4 + 2]!];
      if (y < line) put(out, i, [44, 32, 20]); // the hollow in the sand
      else if (cool >= 1 || ((x * 5 + y * 3) % 8) / 8 < cool) put(out, i, own);
      else put(out, i, y < line + 1 && fill < 1 ? [255, 251, 224] : (x + y) % 5 === 0 ? [255, 210, 90] : [255, 154, 46]);
    }
    blit(ctx, out, FRAME.x, FRAME.y);
    // the crucible hangs over the mould and tips while it pours
    const pouring = this.pointer !== null;
    const full = this.app.game.forge.molten(metal) > 0 || pouring;
    ctx.save();
    ctx.translate(W / 2 + (pouring ? -14 : -2), 14);
    if (pouring) ctx.rotate(Math.PI / 5);
    ctx.drawImage(img('crucible'), -12, -12);
    if (full) {
      ctx.fillStyle = '#ffa82e';
      ctx.fillRect(-6, -8, 12, 2);
      ctx.fillStyle = '#fffbe0';
      ctx.fillRect(-4, -8, 5, 1);
    }
    ctx.restore();
    if (pouring) {
      const x = W / 2 - 1;
      const end = FRAME.y + Math.max(top, Math.floor(line));
      for (let y = 11; y < end; y++) {
        const w = 2 + ((y + Math.floor(now / 60)) % 7 === 0 ? 1 : 0);
        ctx.fillStyle = '#ff9a2e';
        ctx.fillRect(x - 1, y, w + 1, 1);
        ctx.fillStyle = '#fff0a8';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}
