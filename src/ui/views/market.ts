import { BALANCE } from '../../core/balance';
import { cm3, metalLeft, orePrice, oreSellPrice } from '../../core/metal';
import { slotOpen } from '../../core/setting';
import type { Ingot, OreLot, Piece, Stone } from '../../core/types';
import type { App, Layout, View } from '../app';
import { stoneIcon } from '../art';
import { clear, fmt, h } from '../dom';
import { castIcon, lotIcon, pieceIcon } from '../metalArt';
import { play } from '../sound';
import { button, coin, gradeClass, label, panel } from '../widgets';
import { ingotName, lotName, lumpText, originText, pieceName, shapeName, slotsText, speciesName, stoneName } from './names';

type Tab = App['marketTab'];

/** One line of the list, whatever it is that is traded. */
interface Offer {
  id: string;
  icon: HTMLCanvasElement;
  name: string;
  /** What it is called in a sentence, when the row's name leaves something out. */
  fullName?: string;
  sub: string;
  /** The middle column: score and grade, or how much metal. */
  measure: (Node | string)[];
  price: number;
  buying: boolean;
  /** Why it cannot be traded now. */
  blocked: string | null;
  trade: () => { ok: true } | { ok: false; message: string };
}

const COLUMNS: Record<Tab, [item: string, measure: string]> = {
  gems: ['Gem', 'Score'],
  ore: ['Ore', 'Metal'],
  sell: ['Yours', 'Quality'],
};

export class MarketView implements View {
  readonly id = 'market' as const;
  readonly el: HTMLElement;
  private chips = h('div', { class: 'chips' });
  private rows = h('div', { class: 'rows' });
  private note = h('p', { class: 'market-note' });
  private colItem = h('span', { class: 'label c-item' });
  private colMeasure = h('span', { class: 'label c-score' });
  private lastKey = '';
  /** ids shown in the current tab, in order, so traded rows keep their place */
  private shown: string[] = [];
  /** rows traded in this tab: they stay put as a disabled receipt */
  private ghosts = new Map<string, { offer: Offer; text: string }>();
  /** the last one of those: its receipt is stamped */
  private justTraded = '';

  constructor(private app: App) {
    const head = h('div', { class: 'market-head' }, this.chips, this.note);
    const cols = h('div', { class: 'cols' }, this.colItem, this.colMeasure, h('span', { class: 'label c-price' }, 'Price'), h('span', { class: 'label c-trade' }, 'Trade'));
    this.el = h('section', { class: 'view view-market' }, panel('market-panel', head, cols, this.rows));
  }

  private get tab(): Tab {
    return this.app.marketTab;
  }

  mount(): void {
    this.lastKey = '';
    this.shown = [];
    this.ghosts.clear();
    this.justTraded = '';
    if (this.app.game.stock().length === 0) this.app.game.restock();
  }
  unmount(): void {}
  layout(_l: Layout): void {
    this.lastKey = '';
  }

  // ---------------------------------------------------------------- what is for sale

  private short(price: number): string | null {
    const { coins } = this.app.game.state;
    return coins < price ? `Need ${fmt(price - coins)} more coins` : null;
  }

  private gem(s: Stone, buying: boolean): Offer {
    const g = this.app.game;
    const q = g.quote(s);
    const price = buying ? q.buy : q.sell;
    const wanted = !buying && g.guild.ordersFor(s).length > 0;
    const fresh = s.owner === 'player' && s.disposition === 'pending';
    return {
      id: s.id,
      icon: stoneIcon(s, 'sprite icon-2x'),
      name: speciesName(s.species, true),
      fullName: stoneName(s),
      sub: buying ? shapeName(s.cut.shape) : `${shapeName(s.cut.shape)} · ${wanted ? 'Wanted at the guild' : fresh ? 'Fresh from polishing' : originText(s)}`,
      measure: [h('span', { class: 'num' }, String(q.score)), h('span', { class: gradeClass(q.grade) }, q.grade)],
      price,
      buying,
      blocked: buying ? (this.short(price) ?? (g.capacityLeft() <= 0 ? 'Collection full' : null)) : null,
      trade: () => (buying ? g.buy(s.id) : g.sell(s.id)),
    };
  }

  private ore(l: OreLot, buying: boolean): Offer {
    const f = this.app.game.forge;
    const price = buying ? orePrice(l) : oreSellPrice(l);
    return {
      id: l.id,
      icon: lotIcon(l, 'sprite icon-2x'),
      name: lotName(l),
      sub: lumpText(l),
      measure: [h('span', { class: gradeClass(l.grade), title: `Grade ${l.grade}: ${Math.round(BALANCE.ore.gradeShare[l.grade] * 100)}% metal` }, l.grade), h('span', { class: 'num vol' }, cm3(metalLeft(l)))],
      price,
      buying,
      blocked: buying ? this.short(price) : null,
      trade: () => (buying ? f.buyOre(l.id) : f.sellOre(l.id)),
    };
  }

  private jewel(p: Piece): Offer {
    const f = this.app.game.forge;
    return {
      id: p.id,
      icon: pieceIcon(p, (s) => f.gemIn(s), 'sprite icon-2x'),
      name: pieceName(p),
      sub: this.app.game.guild.ordersFor(p).length ? 'Wanted at the guild' : slotsText(p.slots),
      measure: [h('span', { class: 'num vol' }, cm3(p.volume))],
      price: f.piecePrice(p),
      buying: false,
      blocked: p.slots.some(slotOpen) ? 'Finish its setting first' : null,
      trade: () => f.sellPiece(p.id),
    };
  }

  private ingot(i: Ingot): Offer {
    const f = this.app.game.forge;
    return {
      id: i.id,
      icon: castIcon(i.metal, 'ingot', 'sprite icon-2x'),
      name: ingotName(i),
      sub: 'Pure metal',
      measure: [h('span', { class: 'num vol' }, cm3(i.volume))],
      price: f.ingotPrice(i),
      buying: false,
      blocked: null,
      trade: () => f.sellIngot(i.id),
    };
  }

  private offers(tab: Tab): (() => Offer)[] {
    const g = this.app.game;
    if (tab === 'gems') return g.stock().map((s) => () => this.gem(s, true));
    if (tab === 'ore') return g.forge.offers().map((l) => () => this.ore(l, true));
    return [
      ...g.sellable().map((s) => () => this.gem(s, false)),
      ...g.forge.pieces().map((p) => () => this.jewel(p)),
      ...g.forge.ingots().map((i) => () => this.ingot(i)),
      ...g.forge.lots().map((l) => () => this.ore(l, false)),
    ];
  }

  // ---------------------------------------------------------------- list

  render(): void {
    const g = this.app.game;
    const s = g.state;
    const mine = g.sellable();
    const key = [
      this.tab, s.coins, g.capacityLeft(), this.ghosts.size,
      g.stock().map((x) => x.id), g.forge.offers().map((x) => x.id), mine.map((x) => x.id + x.disposition), Object.keys(s.pieces), Object.keys(s.ingots), g.forge.lots().map((x) => x.id),
    ].join(':');
    if (key === this.lastKey) return;
    this.lastKey = key;
    clear(this.chips);
    for (const [t, text] of [['gems', 'Gems'], ['ore', 'Ore'], ['sell', 'Sell']] as const) {
      const c = h('button', { class: `chip ${this.tab === t ? 'active' : ''}`, type: 'button', 'data-tab': t, 'aria-pressed': this.tab === t ? 'true' : 'false' }, `${text} (${this.offers(t).length})`);
      c.addEventListener('click', () => {
        if (this.tab !== t) {
          this.shown = [];
          this.ghosts.clear();
        }
        this.app.marketTab = t;
        this.lastKey = '';
        this.render();
      });
      this.chips.appendChild(c);
    }
    this.note.textContent =
      this.tab === 'gems'
        ? `The merchant asks ${Math.round((BALANCE.market.buyMarkup - 1) * 100)}% over the sale price. A new gem comes in every time you sell one. Collection space: ${g.capacityLeft()}.`
        : this.tab === 'ore'
          ? 'A better grade means more metal in the lump. New ore comes in every time you smelt.'
          : 'Gems sell by species and score, metal by volume. Jewellery is worth more than both. Ore sells at a loss.';
    [this.colItem.textContent, this.colMeasure.textContent] = COLUMNS[this.tab];
    clear(this.rows);
    const list = this.offers(this.tab).map((make) => make());
    // keep the previous order; traded rows become receipts in place, new rows go last
    const byId = new Map(list.map((o) => [o.id, o]));
    const order: string[] = [];
    for (const id of this.shown) if (byId.has(id) || this.ghosts.has(id)) order.push(id);
    for (const o of list) if (!order.includes(o.id)) order.push(o.id);
    this.shown = order;
    if (list.length === 0 && this.ghosts.size === 0) {
      this.rows.appendChild(
        h(
          'div',
          { class: 'empty-row' },
          this.tab === 'sell'
            ? h('p', null, 'Nothing to sell. Polish a gem, or cast something at the forge.')
            : h('p', null, 'The merchant is restocking. Check back after your next sale.'),
          this.tab === 'sell' ? h('div', { class: 'btn-row' }, button('Go to polish', { onClick: () => this.app.go('polish') }), button('Go to the forge', { onClick: () => this.app.go('forge') })) : null,
        ),
      );
      return;
    }
    for (const id of order) {
      const live = byId.get(id);
      const ghost = this.ghosts.get(id);
      if (ghost) this.rows.appendChild(this.ghostRow(ghost.offer, ghost.text));
      else if (live) this.rows.appendChild(this.row(live));
    }
  }

  private item(o: Offer): HTMLElement {
    return h('div', { class: 'c-item' }, o.icon, h('div', { class: 'item-text' }, h('div', { class: 'item-name' }, o.name), h('div', { class: 'item-sub' }, o.sub)));
  }

  private ghostRow(o: Offer, text: string): HTMLElement {
    const done = h('button', { class: 'btn btn-dark trade-btn', type: 'button', disabled: true }, text);
    const go = o.buying && this.tab === 'ore' ? button('Crush it', { kind: 'gold', cls: 'to-forge', onClick: () => this.toForge(o.id) }) : null;
    return h('div', { class: `row traded ${o.id === this.justTraded ? 'fresh' : ''}`, 'data-id': o.id }, this.item(o), h('div', { class: 'c-score' }), h('div', { class: 'c-price' }), h('div', { class: 'c-trade' }, go ?? done));
  }

  private toForge(id: string): void {
    if (!this.app.tradeReady()) return; // the second half of a double press on Buy
    this.app.game.setActive('crush', id);
    this.app.go('crush');
  }

  private row(o: Offer): HTMLElement {
    const price = fmt(o.price);
    const btn = button(o.buying ? `Buy ${price}` : `Sell ${price}`, { kind: o.buying ? 'gold' : 'dark', cls: 'trade-btn', title: o.blocked ?? undefined });
    btn.disabled = !!o.blocked;
    btn.addEventListener('click', () => {
      if (btn.disabled || !this.app.tradeReady()) return;
      btn.disabled = true;
      // the receipt is recorded first: the trade re-renders the list synchronously
      this.ghosts.set(o.id, { offer: o, text: `✓ ${o.buying ? 'Bought' : 'Sold'} ${price}` });
      this.justTraded = o.id;
      const r = o.trade();
      if (!r.ok) this.ghosts.delete(o.id);
      this.lastKey = '';
      this.render();
      if (r.ok) {
        this.app.markTrade();
        play('coin');
        this.app.toast(`${o.buying ? 'Bought' : 'Sold'} ${o.fullName ?? o.name} for ${price}.`, 'good');
      } else {
        play('blocked');
        this.app.toast(r.message, 'bad');
      }
    });
    return h(
      'div',
      { class: 'row', 'data-id': o.id },
      this.item(o),
      h('div', { class: 'c-score' }, ...o.measure),
      h('div', { class: 'c-price' }, coin(o.price)),
      h('div', { class: 'c-trade' }, btn, o.blocked ? h('span', { class: 'why' }, o.blocked) : null),
      label(o.buying ? 'Buy' : 'Sell', 'mobile-only'),
    );
  }
}
