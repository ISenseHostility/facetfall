import { BALANCE } from '../../core/balance';
import type { Stone } from '../../core/types';
import type { App, Layout, View } from '../app';
import { stoneIcon } from '../art';
import { clear, fmt, h } from '../dom';
import { play } from '../sound';
import { button, coin, gradeClass, label, panel } from '../widgets';
import { idTag, originText, shapeName, speciesName } from './names';

type Tab = 'buy' | 'sell';

export class MarketView implements View {
  readonly id = 'market' as const;
  readonly el: HTMLElement;
  private tab: Tab = 'buy';
  private chips = h('div', { class: 'chips' });
  private rows = h('div', { class: 'rows' });
  private note = h('p', { class: 'market-note' });
  private lastKey = '';
  /** ids shown in the current tab, in order, so traded rows keep their place */
  private shown: string[] = [];
  /** rows traded in this tab: they stay put as a disabled receipt */
  private ghosts = new Map<string, { stone: Stone; text: string }>();

  constructor(private app: App) {
    const head = h('div', { class: 'market-head' }, this.chips, this.note);
    const cols = h(
      'div',
      { class: 'cols' },
      h('span', { class: 'label c-item' }, 'Gem'),
      h('span', { class: 'label c-score' }, 'Score'),
      h('span', { class: 'label c-price' }, 'Price'),
      h('span', { class: 'label c-trade' }, 'Trade'),
    );
    this.el = h('section', { class: 'view view-market' }, panel('market-panel', head, cols, this.rows));
  }

  mount(): void {
    this.lastKey = '';
    this.shown = [];
    this.ghosts.clear();
    if (this.app.game.stock().length === 0) this.app.game.restock();
  }
  unmount(): void {}
  layout(_l: Layout): void {
    this.lastKey = '';
  }

  render(): void {
    const g = this.app.game;
    const stock = g.stock();
    const mine = g.sellable();
    const key = `${this.tab}:${g.state.coins}:${stock.map((s) => s.id).join(',')}:${mine.map((s) => s.id + s.disposition).join(',')}:${g.capacityLeft()}:${this.ghosts.size}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    clear(this.chips);
    for (const [t, text, n] of [
      ['buy', 'Buy', stock.length],
      ['sell', 'Sell', mine.length],
    ] as const) {
      const c = h('button', { class: `chip ${this.tab === t ? 'active' : ''}`, type: 'button', 'aria-pressed': this.tab === t ? 'true' : 'false' }, `${text} (${n})`);
      c.addEventListener('click', () => {
        if (this.tab !== t) {
          this.shown = [];
          this.ghosts.clear();
        }
        this.tab = t;
        this.lastKey = '';
        this.render();
      });
      this.chips.appendChild(c);
    }
    this.note.textContent =
      this.tab === 'buy'
        ? `The merchant asks ${Math.round((BALANCE.market.buyMarkup - 1) * 100)}% over the sale price. Collection space: ${g.capacityLeft()}.`
        : 'Sale price depends only on species and score. Higher score, higher price.';
    clear(this.rows);
    const list = this.tab === 'buy' ? stock : mine;
    // keep the previous order; traded rows become receipts in place, new rows go last
    const byId = new Map(list.map((s) => [s.id, s]));
    const order: string[] = [];
    for (const id of this.shown) if (byId.has(id) || this.ghosts.has(id)) order.push(id);
    for (const s of list) if (!order.includes(s.id)) order.push(s.id);
    this.shown = order;
    if (list.length === 0 && this.ghosts.size === 0) {
      this.rows.appendChild(
        h(
          'div',
          { class: 'empty-row' },
          this.tab === 'buy'
            ? h('p', null, 'The merchant is restocking. Check back after your next sale.')
            : h('p', null, 'No finished gems to sell. Polish a gem, or buy one here.'),
          this.tab === 'sell' ? button('Go to polish', { onClick: () => this.app.go('polish') }) : null,
        ),
      );
      return;
    }
    for (const id of order) {
      const live = byId.get(id);
      if (live && !this.ghosts.has(id)) this.rows.appendChild(this.row(live));
      else {
        const gh = this.ghosts.get(id);
        if (gh) this.rows.appendChild(this.ghostRow(gh.stone, gh.text));
      }
    }
  }

  private ghostRow(s: Stone, text: string): HTMLElement {
    const done = h('button', { class: 'btn btn-dark trade-btn', type: 'button', disabled: true }, text);
    return h(
      'div',
      { class: 'row traded', 'data-id': s.id },
      h('div', { class: 'c-item' }, stoneIcon(s, 'sprite icon-2x'), h('div', { class: 'item-text' }, h('div', { class: 'item-name' }, speciesName(s.species, true)), h('div', { class: 'item-sub' }, `${shapeName(s.cut.shape)} · `, idTag(s.id)))),
      h('div', { class: 'c-score' }),
      h('div', { class: 'c-price' }),
      h('div', { class: 'c-trade' }, done),
    );
  }

  private row(s: Stone): HTMLElement {
    const g = this.app.game;
    const q = g.quote(s);
    const buying = this.tab === 'buy';
    const price = buying ? q.buy : q.sell;
    const sub =
      s.owner === 'player' && s.disposition === 'pending'
        ? [`${shapeName(s.cut.shape)} · `, idTag(s.id), ' · fresh from polishing']
        : [`${shapeName(s.cut.shape)} · `, idTag(s.id), ` · ${originText(s)}`];
    const btn = button(buying ? `Buy ${fmt(price)}` : `Sell ${fmt(price)}`, { kind: buying ? 'gold' : 'dark', cls: 'trade-btn' });
    if (buying) {
      if (g.state.coins < price) {
        btn.disabled = true;
        btn.title = `Need ${fmt(price - g.state.coins)} more coins`;
      } else if (g.capacityLeft() <= 0) {
        btn.disabled = true;
        btn.title = 'Collection full';
      }
    }
    btn.addEventListener('click', () => {
      if (btn.disabled || !this.app.tradeReady()) return;
      btn.disabled = true;
      // the receipt is recorded first: the trade re-renders the list synchronously
      this.ghosts.set(s.id, { stone: structuredClone(s), text: buying ? `✓ Bought ${fmt(price)}` : `✓ Sold ${fmt(price)}` });
      const r = buying ? g.buy(s.id) : g.sell(s.id);
      if (!r.ok) this.ghosts.delete(s.id);
      this.lastKey = '';
      this.render();
      if (r.ok) {
        this.app.markTrade();
        play('coin');
        this.app.toast(buying ? `Bought ${speciesName(s.species, true)} ${s.id} for ${fmt(price)}.` : `Sold ${speciesName(s.species, true)} ${s.id} for ${fmt(price)}.`, 'good');
      } else {
        play('blocked');
        this.app.toast(r.message, 'bad');
      }
    });
    const why = buying && btn.disabled ? h('span', { class: 'why' }, btn.title) : null;
    return h(
      'div',
      { class: 'row', 'data-id': s.id },
      h('div', { class: 'c-item' }, stoneIcon(s, 'sprite icon-2x'), h('div', { class: 'item-text' }, h('div', { class: 'item-name' }, speciesName(s.species, true)), h('div', { class: 'item-sub' }, ...sub))),
      h('div', { class: 'c-score' }, h('span', { class: 'num' }, String(q.score)), h('span', { class: gradeClass(q.grade) }, q.grade)),
      h('div', { class: 'c-price' }, coin(price)),
      h('div', { class: 'c-trade' }, btn, why),
      label(buying ? 'Buy' : 'Sell', 'mobile-only'),
    );
  }
}
