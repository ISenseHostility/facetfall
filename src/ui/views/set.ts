import { BALANCE } from '../../core/balance';
import { stepGrade, type FacetGrade, type Zone } from '../../core/cut';
import { HoldController } from '../../core/hold';
import { ITEM_INFO } from '../../core/metal';
import { barEffect, barsFor, settingStep, settingZone, slotDone, slotEmpty, slotOpen } from '../../core/setting';
import type { GemSlot, Piece, SettingStyle, Stone } from '../../core/types';
import { artScale, artStep, type App, type Layout, type View } from '../app';
import { stoneIcon } from '../art';
import { assetUrl, ctx2d } from '../assets';
import { clear, fmt, h, replay, setText } from '../dom';
import { HoldSurface } from '../holdSurface';
import { drawPiece, pieceIcon, renderSeat, SEAT, settingText } from '../metalArt';
import { PickDialog } from '../pickDialog';
import { play } from '../sound';
import { TimingBar } from '../timingBar';
import { TipCard } from '../tip';
import { button, ChangeButton, coin, label, panel } from '../widgets';
import { metalName, pieceName, speciesName, stoneName } from './names';

const PIP: Record<FacetGrade, string> = { perfect: '✓', okay: '≈', rough: '✕' };
const PIP_CLASS: Record<FacetGrade, string> = { perfect: 'good', okay: 'okay', rough: 'bad' };
const RESULT_MS = 650;

const percent = (f: number): string => `${f >= 0 ? '+' : '−'}${Math.round(Math.abs(f) * 100)}%`;

const STYLE: Record<SettingStyle, { name: string; bars: string; what: string }> = {
  prong: { name: 'Prongs', bars: '4 easy bars', what: 'prong' },
  flush: { name: 'Flush', bars: '1 hard bar', what: 'rim' },
};

/** Fix a finished gem into a slot, with the same timing bar that cuts gems. */
export class SetView implements View {
  readonly id = 'set' as const;
  readonly el: HTMLElement;
  private tip: TipCard;
  private seat = h('canvas', { class: 'seat-canvas', 'aria-label': 'Gem slot, close up' });
  private sctx: CanvasRenderingContext2D;
  private whole = h('canvas', { class: 'piece-canvas', 'aria-label': 'The piece' });
  private pctx: CanvasRenderingContext2D;
  private wrap: HTMLElement;
  private bench: HTMLElement;
  private side: HTMLElement;
  private empty = h('div', { class: 'empty-state panel', hidden: true });
  private hint = h('p', { class: 'hint outlined' });
  private barText = h('span', { class: 'facet-text' });
  private pips = h('div', { class: 'facet-pips' });
  private bar = new TimingBar();
  private surface: HoldSurface;
  private name = h('div', { class: 'stone-name' });
  private sub = h('div', { class: 'stone-sub' });
  private slots = h('div', { class: 'slot-row' });
  private picker = h('button', { class: 'btn cut-choice gem-choice', type: 'button', 'aria-haspopup': 'dialog' });
  private styles = h('div', { class: 'styles', role: 'group', 'aria-label': 'Setting' });
  private styleBtns = new Map<SettingStyle, HTMLButtonElement>();
  private value = h('div', { class: 'value-line' });
  private doneText = h('p', { class: 'bench-done', hidden: true });
  private actions = h('div', { class: 'btn-row actions' });
  private change = new ChangeButton('Change piece', () => this.openPieces());
  private gems = new PickDialog('Choose a gem', 'Finished gems you own, dearest first.', 'gem', 'gem-dialog');
  private pieces = new PickDialog('Choose a piece', 'Everything with room for a gem. ◇ is how many it can still take.', 'piece', 'piece-dialog');
  private hold = new HoldController((ms) => settingStep(this.style, ms));
  private style: SettingStyle = 'prong';
  private gemId: string | null = null;
  private slotNo = 0;
  private pieceId: string | null = null;
  /** Result on show between two bars. */
  private shown: { t0: number; step: number; zone: Zone } | null = null;
  /** The slot was just finished: it stays up until the player moves on. */
  private finished: { piece: string; slot: number } | null = null;
  private scale = 5;
  private mobile = false;
  private low = false;
  private dirty = true;
  private lastKey = '';

  constructor(private app: App) {
    this.tip = new TipCard(app, 'set', 'Set the gem', 'Let go on green. Prongs: 4 easy bars. Flush: 1 hard bar.');
    this.seat.width = this.seat.height = SEAT;
    this.sctx = ctx2d(this.seat);
    this.whole.width = this.whole.height = 32;
    this.pctx = ctx2d(this.whole);
    this.surface = new HoldSurface('Hold to set', { down: (id, t) => this.press(id, t), up: (id, t) => this.letGo(id, t), cancel: (id) => this.drop(id) }, this.bar.el);
    this.wrap = h('div', { class: 'bench-wrap seat-wrap' }, this.whole, this.seat);
    this.bench = h('div', { class: 'bench' }, panel('facet-panel', h('div', { class: 'facet-row' }, this.barText, this.pips)), this.wrap, this.surface.el);
    for (const st of ['prong', 'flush'] as const) {
      const best = barsFor(st) * barEffect(st, 'perfect');
      const b = h(
        'button',
        { class: 'pad-btn style-btn', type: 'button', 'data-style': st },
        h('span', { class: 'pad-name' }, STYLE[st].name),
        h('span', { class: 'style-bars' }, STYLE[st].bars),
        h('span', { class: 'pad-note-s' }, `up to ${percent(best)}`),
      );
      b.addEventListener('click', () => {
        if (this.hold.phase !== 'idle') return;
        this.style = st;
        this.render();
      });
      this.styleBtns.set(st, b);
      this.styles.appendChild(b);
    }
    this.picker.addEventListener('click', () => this.openGems());
    this.side = panel('bench-side set-side side', h('div', { class: 'set-head' }, h('div', { class: 'set-title' }, this.name, this.sub), this.slots), this.picker, this.styles, this.doneText, this.value, this.actions, this.change.el);
    this.el = h('section', { class: 'view view-forge view-set' }, this.bench, this.side, this.empty, this.hint, this.gems.el, this.pieces.el);
  }

  mount(signal: AbortSignal): void {
    this.surface.mount(signal);
    this.tip.mount();
    this.reset();
  }

  unmount(): void {
    this.reset();
    this.gems.close();
    this.pieces.close();
  }

  private reset(): void {
    this.hold.reset();
    this.surface.held(false);
    this.shown = null;
    this.finished = null;
    this.pieceId = null;
    this.lastKey = '';
    this.dirty = true;
  }

  interrupt(): void {
    if (!this.hold.cancel()) return;
    this.surface.held(false);
    this.render();
    this.app.toast('Setting cancelled. Nothing was changed.', 'info');
  }

  layout(l: Layout): void {
    this.mobile = l.mobile;
    this.low = l.low;
    this.tip.place(l.mobile, this.el, this.wrap);
    if (l.low) this.bar.layoutLow(BALANCE.set.prong.steps, l.artW);
    else this.bar.layout(BALANCE.set.prong.steps, l.mobile ? 4 : 5, l.mobile ? l.stageW - 12 : Math.min(480, l.stageW - 420));
    const max = l.low ? Math.min((l.artW - 12) / (SEAT + 32), (l.stageH - 150) / SEAT) : l.mobile ? Math.min((l.stageW - 24) / (SEAT + 32), (l.stageH - 366) / SEAT) : Math.min((l.stageW - 460) / (SEAT + 32), (l.stageH - 278) / SEAT);
    this.applyScale(Math.max(this.least, Math.min(7, artScale(max, l.mobile))));
    this.dirty = true;
  }

  /** Smallest art scale. */
  private get least(): number {
    return this.low ? 1 : this.mobile ? 1.5 : 2;
  }

  private applyScale(s: number): void {
    this.scale = s;
    this.seat.style.width = this.seat.style.height = `${SEAT * s}px`;
    const ws = Math.max(this.least, s - (this.mobile ? 0 : 1));
    this.whole.style.width = this.whole.style.height = `${32 * ws}px`;
  }

  shrink(): boolean {
    if (this.scale <= this.least) return false;
    this.applyScale(this.scale - artStep(this.mobile));
    return true;
  }

  // ---------------------------------------------------------------- what is on the bench

  private piece(): Piece | null {
    const f = this.app.game.forge;
    if (this.finished) {
      const p = f.piece(this.finished.piece);
      if (p) return p;
      this.finished = null;
    }
    const list = f.settable();
    // a gem that is half set comes first
    const p = list.find((x) => x.id === this.app.game.state.active.set) ?? list[0] ?? null;
    if (p && p.id !== this.pieceId) {
      this.pieceId = p.id;
      this.slotNo = p.slots.findIndex((s) => !slotDone(s));
    }
    return p;
  }

  private slotAt(p: Piece): number {
    if (this.finished) return this.finished.slot;
    const open = p.slots.findIndex(slotOpen);
    if (open >= 0) return open;
    if (!p.slots[this.slotNo] || slotDone(p.slots[this.slotNo]!)) this.slotNo = Math.max(0, p.slots.findIndex((s) => !slotDone(s)));
    return this.slotNo;
  }

  /** The gem for the slot: the one already in it, else the one picked. */
  private gemFor(slot: GemSlot): Stone | null {
    const f = this.app.game.forge;
    if (!slotEmpty(slot)) return f.gemIn(slot);
    return f.looseGems().find((s) => s.id === this.gemId) ?? null;
  }

  /** Marker step of the hold in progress (what the bar shows), or null. */
  get liveStep(): number | null {
    return this.hold.stepNow(performance.now());
  }

  // ---------------------------------------------------------------- input

  private press(id: number, t: number): boolean {
    const p = this.piece();
    if (!p || this.finished || this.shown) return false;
    const slot = p.slots[this.slotAt(p)]!;
    if (!this.gemFor(slot)) {
      play('blocked');
      this.app.toast('Choose a gem first.', 'info');
      return false;
    }
    if (slot.style) this.style = slot.style;
    if (!this.hold.down(id, t)) return false;
    this.app.tips.mark('set');
    this.surface.held(true);
    this.surface.text('Release on green');
    this.render();
    return true;
  }

  private drop(id: number): void {
    if (this.hold.phase !== 'holding' || this.hold.activePointer !== id) return;
    this.hold.cancel();
    this.surface.held(false);
    this.render();
  }

  private letGo(id: number, t: number): void {
    const step = this.hold.up(id, t);
    if (step === null) return;
    this.surface.held(false);
    const p = this.piece();
    const gem = p ? this.gemFor(p.slots[this.slotAt(p)]!) : null;
    if (!p || !gem) {
      this.hold.reset();
      return;
    }
    const no = this.slotAt(p);
    const zone = settingZone(p, no, this.style, p.slots[no]!.bars.length);
    const style = this.style;
    const r = this.app.game.forge.setBar(p.id, no, gem.id, style, step);
    if (!r.ok) {
      this.hold.reset();
      this.app.toast(r.message, 'bad');
      return;
    }
    play('clink');
    play(r.grade === 'perfect' ? 'green' : r.grade === 'okay' ? 'okay' : 'red');
    const effect = barEffect(style, r.grade);
    const box = this.seat.getBoundingClientRect();
    this.app.pop(
      `${PIP[r.grade]} ${r.grade === 'perfect' ? 'Perfect' : r.grade === 'okay' ? 'Okay' : 'Rough'} ${STYLE[style].what} ${percent(effect)}`,
      box.left + box.width / 2,
      box.top + box.height * 0.25,
      r.grade === 'perfect' ? 'good' : r.grade === 'okay' ? 'okay' : 'bad',
    );
    this.shown = { t0: performance.now(), step, zone };
    if (r.slotDone) {
      this.finished = { piece: p.id, slot: no };
      this.gemId = null;
      play('done');
    }
    this.lastKey = '';
    this.app.refresh();
    replay(this.pips.children[p.slots[no]!.bars.length - 1] as HTMLElement, 'stamp');
  }

  // ---------------------------------------------------------------- panel

  render(): void {
    const g = this.app.game;
    const f = g.forge;
    const p = this.piece();
    this.empty.hidden = !!p;
    this.bench.hidden = !p;
    this.side.hidden = !p;
    if (!p) {
      this.renderEmpty();
      return;
    }
    const no = this.slotAt(p);
    const slot = p.slots[no]!;
    const locked = !slotEmpty(slot);
    if (slot.style) this.style = slot.style;
    const gem = this.gemFor(slot);
    const done = !!this.finished;
    const loose = f.looseGems();
    const list = f.settable();
    const key = `${p.id}:${no}:${p.slots.map((s) => s.stoneId + s.bars.join('')).join('|')}:${gem?.id}:${this.style}:${done}:${loose.length}:${list.map((x) => x.id).join(',')}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.dirty = true;
      setText(this.name, pieceName(p));
      setText(this.sub, p.slots.length > 1 ? `Gem slot ${no + 1} of ${p.slots.length}` : 'One gem slot');
      this.renderPips(slot);
      this.renderSlots(p, no, done);
      this.picker.hidden = locked;
      this.styles.hidden = locked;
      if (!locked) this.renderPicker(gem, loose.length);
      for (const [st, b] of this.styleBtns) {
        b.classList.toggle('active', st === this.style);
        b.setAttribute('aria-pressed', st === this.style ? 'true' : 'false');
      }
      this.surface.el.hidden = done;
      this.surface.btn.disabled = !gem;
      this.bench.classList.toggle('no-gem', !gem);
      clear(this.value);
      this.value.append(label('Piece sells for'), coin(f.piecePrice(p)));
      this.doneText.hidden = !done;
      clear(this.actions);
      if (done) this.renderDone(p, slot, list);
      else if (!loose.length && !locked) this.renderNoGems();
      this.change.set(done ? 0 : list.length - 1);
    }
    const n = slot.bars.length;
    if (this.hold.phase !== 'holding')
      this.surface.text(!gem ? 'Choose a gem first' : this.style === 'prong' ? `Hold to set prong ${Math.min(4, n + 1)}` : 'Hold to set the rim');
    this.tip.update(!!gem && !done);
    setText(
      this.hint,
      done
        ? 'The gem sits. Go on, or leave the rest for later.'
        : !gem
          ? 'Choose a gem for this slot.'
          : locked
            ? 'The gem is locked in. Finish its setting.'
            : 'The first bar locks the gem and the setting.',
    );
  }

  private renderPips(slot: GemSlot): void {
    const n = barsFor(this.style);
    setText(this.barText, this.style === 'prong' ? `Prong ${Math.min(n, slot.bars.length + (slotDone(slot) ? 0 : 1))} / ${n}` : 'Flush rim');
    clear(this.pips);
    for (let i = 0; i < n; i++) {
      const g = slot.bars[i];
      this.pips.appendChild(h('span', { class: g ? `pip ${PIP_CLASS[g]}` : i === slot.bars.length ? 'pip current' : 'pip', title: g ?? '' }, g ? PIP[g] : ''));
    }
  }

  private renderSlots(p: Piece, no: number, done: boolean): void {
    clear(this.slots);
    this.slots.hidden = p.slots.length < 2;
    if (this.slots.hidden) return;
    const busy = p.slots.some(slotOpen);
    p.slots.forEach((s, i) => {
      const gem = this.app.game.forge.gemIn(s);
      const b = h(
        'button',
        { class: `slot-btn ${i === no ? 'sel' : ''}`, type: 'button', 'data-slot': i, disabled: slotDone(s) || (busy && i !== no) || done, 'aria-label': `Slot ${i + 1}: ${gem ? speciesName(gem.species, true) : 'empty'}` },
        gem ? stoneIcon(gem, 'sprite icon-1x') : h('span', { class: 'slot-no num' }, String(i + 1)),
        slotDone(s) ? h('span', { class: 'slot-gain num' }, settingText(s)) : null,
      );
      b.addEventListener('click', () => {
        this.slotNo = i;
        this.app.refresh();
      });
      this.slots.appendChild(b);
    });
  }

  private renderPicker(gem: Stone | null, loose: number): void {
    clear(this.picker);
    this.picker.disabled = loose === 0;
    this.picker.classList.toggle('btn-gold', !gem && loose > 0);
    this.picker.classList.toggle('btn-dark', !!gem || loose === 0);
    if (!gem) {
      this.picker.append(
        h('span', { class: 'choice-text' }, h('span', { class: 'choice-name' }, loose ? 'Choose a gem' : 'No gems to set'), h('span', { class: 'choice-note' }, loose ? `${loose} finished gem${loose > 1 ? 's' : ''} to pick from.` : 'Polish one, or buy one.')),
      );
      return;
    }
    const q = this.app.game.quote(gem);
    this.picker.append(
      stoneIcon(gem, 'sprite choice-icon'),
      h('span', { class: 'choice-text' }, h('span', { class: 'choice-name' }, speciesName(gem.species, true)), h('span', { class: 'choice-note' }, `Worth ${fmt(q.sell)}`)),
      h('span', { class: 'choice-act' }, 'Change'),
    );
  }

  private renderNoGems(): void {
    this.actions.append(
      button('Go polish', { onClick: () => this.app.go('polish') }),
      button('Buy a gem', {
        onClick: () => {
          this.app.marketTab = 'gems';
          this.app.go('market');
        },
      }),
    );
  }

  private renderDone(p: Piece, slot: GemSlot, list: Piece[]): void {
    const f = this.app.game.forge;
    const gem = f.gemIn(slot)!;
    const change = settingText(slot);
    setText(this.doneText, `${speciesName(gem.species, true)} set ${slot.style === 'prong' ? 'with prongs' : 'flush'}: its price goes ${change.startsWith('−') ? 'down' : 'up'} ${change}.`);
    const more = p.slots.some((s) => !slotDone(s));
    if (more) this.actions.append(button('Next slot', { kind: 'gold', onClick: () => this.take(p.id) }));
    else if (list.length) this.actions.append(button(`Next piece (${list.length})`, { cls: 'next-piece', onClick: () => (list.length > 1 ? this.openPieces() : this.take(list[0]!.id)) }));
    this.actions.append(
      button('See it', {
        kind: more ? 'dark' : 'gold',
        onClick: () => {
          this.app.collectionTab = 'jewellery';
          this.app.game.setActive('collection', p.id);
          this.app.go('collection');
        },
      }),
    );
  }

  private renderEmpty(): void {
    this.tip.update(false);
    setText(this.hint, '');
    if (this.lastKey === 'empty') return;
    this.lastKey = 'empty';
    clear(this.empty);
    this.empty.append(
      h('img', { src: assetUrl('i_set'), class: 'sprite icon-4x', alt: '' }),
      h('h2', null, 'Nothing to set'),
      h('p', null, 'Cast a piece with a gem slot first: a ring, a pendant, earrings or something bigger.'),
      h('div', { class: 'btn-row' }, button('Go cast', { kind: 'gold', onClick: () => this.app.go('cast') })),
    );
  }

  private openGems(): void {
    if (this.hold.phase !== 'idle' || this.shown) return;
    const g = this.app.game;
    this.gems.open(
      g.forge.looseGems().map((s) => {
        const q = g.quote(s);
        return {
          key: s.id,
          art: stoneIcon(s, 'sprite shape-icon'),
          name: speciesName(s.species, true),
          corner: q.grade,
          note: fmt(q.sell),
          label: `${stoneName(s)}, score ${q.score}, worth ${fmt(q.sell)}`,
          sel: s.id === this.gemId,
        };
      }),
      (id) => {
        this.gemId = id;
        this.app.refresh();
      },
    );
  }

  private openPieces(): void {
    if (!this.finished && (this.hold.phase !== 'idle' || this.shown)) return;
    const f = this.app.game.forge;
    const on = this.finished ? null : this.piece();
    this.pieces.open(
      f.settable().map((p) => {
        const free = p.slots.filter((s) => !slotDone(s)).length;
        return {
          key: p.id,
          art: pieceIcon(p, (s) => f.gemIn(s), 'sprite shape-icon'),
          name: ITEM_INFO[p.item].name,
          corner: `◇${free}`,
          note: metalName(p.metal, true),
          label: `${pieceName(p)}, room for ${free} gem${free > 1 ? 's' : ''}`,
          sel: p === on,
        };
      }),
      (id) => {
        if (id !== on?.id) this.take(id);
      },
    );
  }

  /** Put a piece on the bench, at its first free slot. */
  private take(id: string): void {
    this.finished = null;
    this.shown = null;
    this.hold.reset();
    this.pieceId = null;
    this.lastKey = '';
    this.app.game.setActive('set', id);
    this.app.refresh();
  }

  // ---------------------------------------------------------------- frame

  frame(now: number): void {
    const p = this.piece();
    if (!p) return;
    const no = this.slotAt(p);
    const slot = p.slots[no]!;
    if (this.shown && now - this.shown.t0 >= RESULT_MS) {
      this.shown = null;
      this.hold.ready();
      this.lastKey = '';
      this.render();
    }
    const gem = this.gemFor(slot);
    const zone = this.shown?.zone ?? (gem && !slotDone(slot) ? settingZone(p, no, this.style, slot.bars.length) : null);
    const step = this.hold.stepNow(now) ?? this.shown?.step ?? 0;
    this.bar.draw((k) => (zone ? stepGrade(k, zone) : 'rough'), step, !!zone);
    if (!this.dirty) return;
    this.dirty = false;
    this.sctx.putImageData(renderSeat({ metal: p.metal, gem, style: gem ? this.style : null, bars: slot.bars, active: gem && !slotDone(slot) ? slot.bars.length : null }), 0, 0);
    this.pctx.clearRect(0, 0, 32, 32);
    drawPiece(this.pctx, p, (s) => this.app.game.forge.gemIn(s));
  }
}
