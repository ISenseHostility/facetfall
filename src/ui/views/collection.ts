import { BALANCE } from '../../core/balance';
import { stepOf } from '../../core/forge';
import { castingPrice, cm3, metalLeft, oreSellPrice } from '../../core/metal';
import { slotDone, slotEmpty, slotOpen } from '../../core/setting';
import type { Ingot, OreLot, Piece, Stone } from '../../core/types';
import type { App, Layout, View } from '../app';
import { stoneIcon } from '../art';
import { clear, fmt, h } from '../dom';
import { castIcon, lotIcon, pieceIcon, settingText } from '../metalArt';
import { play } from '../sound';
import { button, coin, gradeClass, panel } from '../widgets';
import { BENCHES } from '../workshops';
import { facetSummary, ingotName, lotName, lumpText, metalName, originText, pieceName, shapeName, slotsText, speciesName, stoneName } from './names';

type Tab = App['collectionTab'];

/** One thing on the shelf, whatever kind it is. */
interface Exhibit {
  id: string;
  name: string;
  icon: (cls: string) => HTMLCanvasElement;
  /** Grade letter or number in the corner of its slot. */
  corner: { text: string; cls: string } | null;
  price: number;
  sell: () => { ok: true; coins: number } | { ok: false; message: string };
  details: () => HTMLElement;
  /** What else can be done with it, next to Sell. */
  action: () => HTMLButtonElement | null;
}

const row = (k: string, v: Node | string, cls = '') => h('div', { class: `kv ${cls}` }, h('span', { class: 'k' }, k), h('span', { class: 'v' }, v));

export class CollectionView implements View {
  readonly id = 'collection' as const;
  readonly el: HTMLElement;
  private chips = h('div', { class: 'chips' });
  private grid = h('div', { class: 'grid' });
  private count = h('span', { class: 'num count' });
  private pager = h('div', { class: 'pager' });
  private detail = h('div', { class: 'detail-body' });
  private page = 0;
  private lastKey = '';
  private mobile = false;
  /** what was just sold from here: its receipt holds the detail until another pick */
  private sold: { id: string; name: string; icon: HTMLCanvasElement; coins: number } | null = null;

  constructor(private app: App) {
    const gridPanel = panel('grid-panel', h('div', { class: 'grid-head' }, this.chips, this.count), this.grid, this.pager);
    this.el = h('section', { class: 'view view-collection' }, gridPanel, panel('detail-panel', this.detail));
  }

  private get tab(): Tab {
    return this.app.collectionTab;
  }

  mount(): void {
    this.lastKey = '';
    this.sold = null;
    this.toSelected();
  }
  unmount(): void {}
  layout(l: Layout): void {
    this.mobile = l.mobile;
    this.lastKey = '';
  }

  /** Turn to the page that shows the selected thing. */
  private toSelected(): void {
    const sel = this.items(this.tab).findIndex((s) => s.id === this.app.game.state.active.collection);
    this.page = sel >= 0 ? Math.floor(sel / BALANCE.collection.pageSize) : 0;
  }

  // ---------------------------------------------------------------- what is on the shelf

  private items(tab: Tab): Exhibit[] {
    const g = this.app.game;
    if (tab === 'gems') return g.collection().map((s) => this.gem(s));
    if (tab === 'jewellery') return g.forge.pieces().map((p) => this.jewel(p));
    if (tab === 'ingots') return g.forge.ingots().map((i) => this.ingot(i));
    return g.forge.lots().map((l) => this.ore(l));
  }

  private gem(s: Stone): Exhibit {
    const g = this.app.game;
    const q = g.quote(s);
    return {
      id: s.id,
      name: stoneName(s),
      icon: (cls) => stoneIcon(s, cls),
      corner: { text: q.grade, cls: gradeClass(q.grade) },
      price: q.sell,
      sell: () => g.sell(s.id),
      details: () => this.gemDetails(s),
      action: () => null,
    };
  }

  private jewel(p: Piece): Exhibit {
    const f = this.app.game.forge;
    const free = p.slots.filter((s) => !slotDone(s)).length;
    return {
      id: p.id,
      name: pieceName(p),
      icon: (cls) => pieceIcon(p, (s) => f.gemIn(s), cls),
      corner: free ? { text: `◇${free}`, cls: 'free-slots' } : null,
      price: f.piecePrice(p),
      sell: () => f.sellPiece(p.id),
      details: () => this.jewelDetails(p),
      action: () => (free ? this.setButton(p) : null),
    };
  }

  private ingot(i: Ingot): Exhibit {
    const f = this.app.game.forge;
    return {
      id: i.id,
      name: ingotName(i),
      icon: (cls) => castIcon(i.metal, 'ingot', cls),
      corner: { text: (i.volume / 1000).toFixed(2), cls: 'volume' },
      price: f.ingotPrice(i),
      sell: () => f.sellIngot(i.id),
      details: () => this.ingotDetails(i),
      action: () => this.meltButton(i),
    };
  }

  private ore(l: OreLot): Exhibit {
    return {
      id: l.id,
      name: lotName(l),
      icon: (cls) => lotIcon(l, cls),
      corner: { text: l.grade, cls: gradeClass(l.grade) },
      price: oreSellPrice(l),
      sell: () => this.app.game.forge.sellOre(l.id),
      details: () => this.oreDetails(l),
      action: () => this.workButton(l),
    };
  }

  // ---------------------------------------------------------------- shelf

  render(): void {
    const g = this.app.game;
    const tab = this.tab;
    const items = this.items(tab);
    const size = BALANCE.collection.pageSize;
    const pages = Math.max(1, Math.ceil(items.length / size));
    this.page = Math.min(this.page, pages - 1);
    const sel = this.sold ? null : (items.find((s) => s.id === g.state.active.collection) ?? items[0] ?? null);
    const key = `${tab}:${items.map((s) => `${s.id}${s.price}`).join(',')}:${sel?.id}:${this.page}:${this.mobile}:${g.state.coins}:${this.sold?.id}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    clear(this.chips);
    for (const [t, text] of [['gems', 'Gems'], ['jewellery', 'Jewellery'], ['ingots', 'Ingots'], ['ores', 'Ores']] as const) {
      const c = h('button', { class: `chip ${tab === t ? 'active' : ''}`, type: 'button', 'data-tab': t, 'aria-pressed': tab === t ? 'true' : 'false' }, text);
      c.addEventListener('click', () => {
        this.app.collectionTab = t;
        this.sold = null;
        this.toSelected();
        this.lastKey = '';
        this.render();
      });
      this.chips.appendChild(c);
    }
    this.count.textContent = tab === 'gems' ? `${items.length} / ${BALANCE.collection.capacity}` : String(items.length);
    clear(this.grid);
    const pageItems = items.slice(this.page * size, this.page * size + size);
    for (let i = 0; i < size; i++) {
      const s = pageItems[i];
      if (!s) {
        this.grid.appendChild(h('div', { class: 'slot empty', 'aria-hidden': 'true' }));
        continue;
      }
      const b = h(
        'button',
        { class: `slot ${sel && s.id === sel.id ? 'sel' : ''}`, type: 'button', 'data-id': s.id, 'aria-label': `${s.name}, worth ${fmt(s.price)}` },
        s.icon('sprite slot-sprite'),
        s.corner ? h('span', { class: `${s.corner.cls} slot-grade` }, s.corner.text) : null,
      );
      b.addEventListener('click', () => {
        this.sold = null;
        this.lastKey = '';
        g.setActive('collection', s.id);
        this.render();
      });
      this.grid.appendChild(b);
    }
    this.renderPager(pages);
    clear(this.detail);
    if (this.sold) this.detail.append(this.receipt(this.sold, items.length));
    else if (sel) this.detail.append(this.card(sel));
    else this.renderEmpty(tab);
  }

  private renderPager(pages: number): void {
    clear(this.pager);
    if (pages <= 1) return;
    const turn = (text: string, name: string, by: number) => {
      const b = button(text, {
        onClick: () => {
          this.page = Math.max(0, Math.min(pages - 1, this.page + by));
          this.lastKey = '';
          this.render();
        },
      });
      b.disabled = by < 0 ? this.page === 0 : this.page >= pages - 1;
      b.setAttribute('aria-label', name);
      return b;
    };
    this.pager.append(turn('◀', 'Previous page', -1), h('span', { class: 'num' }, `${this.page + 1} / ${pages}`), turn('▶', 'Next page', 1));
  }

  private renderEmpty(tab: Tab): void {
    const [title, text] = {
      gems: ['Your showcase is empty', 'Keep a polished gem, or buy one at the market. Kept gems show here with their full history.'],
      jewellery: ['No jewellery yet', 'Cast a ring, a necklace or a crown at the forge. Everything you make shows here.'],
      ingots: ['No ingots stored', 'Cast an ingot of any size at the forge. Sell it, or melt it back later.'],
      ores: ['No ore in the workshop', 'Buy raw ore at the market. It shows here until it is smelted, whatever bench it is at.'],
    }[tab] as [string, string];
    const buyOre = () => {
      this.app.marketTab = 'ore';
      this.app.go('market');
    };
    this.detail.append(
      h('h2', null, title),
      h('p', null, text),
      h(
        'div',
        { class: 'btn-row' },
        ...(tab === 'ores'
          ? [button('Buy ore', { kind: 'gold', onClick: buyOre })]
          : [
              tab === 'gems' ? button('Go polish', { kind: 'gold', onClick: () => this.app.go('polish') }) : button('Go cast', { kind: 'gold', onClick: () => this.app.go('cast') }),
              button('Market', { onClick: () => this.app.go('market') }),
            ]),
      ),
    );
  }

  private receipt(sold: NonNullable<CollectionView['sold']>, left: number): HTMLElement {
    return h(
      'div',
      { class: 'detail sold' },
      h('div', { class: 'detail-art slot' }, sold.icon),
      h(
        'div',
        { class: 'detail-text' },
        h('div', { class: 'detail-title' }, '✓ Sold'),
        h('div', { class: 'detail-sub' }, `${sold.name} went to the merchant.`),
        h('div', { class: 'detail-foot' }, coin(sold.coins, 'big'), h('button', { class: 'btn btn-dark', type: 'button', disabled: true }, '✓ Sold')),
        h('p', null, left ? 'Pick something else from the grid.' : 'Nothing left on this shelf.'),
      ),
    );
  }

  /** The selected thing up close: picture, its own details, price and Sell. */
  private card(s: Exhibit): HTMLElement {
    const sellBtn = button(`Sell ${fmt(s.price)}`, {});
    sellBtn.addEventListener('click', () => {
      if (sellBtn.disabled || !this.app.tradeReady()) return;
      sellBtn.disabled = true;
      const icon = s.icon('sprite detail-sprite'); // drawn before its gems are gone
      const r = s.sell();
      if (!r.ok) {
        sellBtn.disabled = false;
        this.app.toast(r.message, 'bad');
        return;
      }
      this.app.markTrade();
      this.sold = { id: s.id, name: s.name, icon, coins: r.coins };
      this.lastKey = '';
      this.render();
      play('coin');
      this.app.toast(`Sold ${s.name} for ${fmt(r.coins)}.`, 'good');
    });
    return h('div', { class: 'detail' }, h('div', { class: 'detail-art slot' }, s.icon('sprite detail-sprite')), s.details(), h('div', { class: 'detail-foot' }, coin(s.price, 'big'), s.action(), sellBtn));
  }

  private gemDetails(s: Stone): HTMLElement {
    const g = this.app.game;
    const q = g.quote(s);
    const bd = g.breakdown(s);
    const mined = s.origin === 'mined';
    const losses = (['smash', 'cut', 'polish'] as const)
      .filter((k) => bd.byStage[k] > 0)
      .map((k) => `${k} −${bd.byStage[k]}`)
      .join(' · ');
    return h(
      'div',
      { class: 'detail-text' },
      h('div', { class: 'detail-title' }, `${speciesName(s.species, true)} · ${shapeName(s.cut.shape)}`),
      h('div', { class: 'detail-sub' }, originText(s)),
      row('Score', h('span', null, h('b', { class: 'num' }, `${q.score}`), ` / ${s.maxScore} `, h('span', { class: gradeClass(q.grade) }, q.grade))),
      row('Mining potential', mined && s.miningTaps !== null ? `${s.miningTaps} live taps → ${s.maxScore}` : 'Unknown (bought)'),
      mined ? row('Losses', losses || 'none', losses ? 'bad' : '') : null,
      row('Facets', facetSummary(s.cut.facets)),
    );
  }

  private jewelDetails(p: Piece): HTMLElement {
    const f = this.app.game.forge;
    return h(
      'div',
      { class: 'detail-text' },
      h('div', { class: 'detail-title' }, pieceName(p)),
      h('div', { class: 'detail-sub' }, slotsText(p.slots)),
      row('Metal', h('span', null, `${cm3(p.volume)} · `, h('span', { class: 'num' }, fmt(castingPrice(p))))),
      ...p.slots.map((s, i) => {
        const gem = f.gemIn(s);
        if (slotEmpty(s) || !gem) return row(p.slots.length > 1 ? `Gem slot ${i + 1}` : 'Gem slot', 'empty');
        const name = speciesName(gem.species, true);
        if (slotOpen(s)) return row(name, 'half set', 'bad');
        const gain = settingText(s);
        return row(name, h('span', null, `${s.style === 'prong' ? 'Prongs' : 'Flush'} ${gain} · `, h('span', { class: 'num' }, fmt(f.slotPrice(s)))), gain.startsWith('−') ? 'bad' : '');
      }),
    );
  }

  private setButton(p: Piece): HTMLButtonElement {
    return button(p.slots.some(slotOpen) ? 'Finish setting' : 'Set gems', {
      kind: 'gold',
      cls: 'set-gems',
      onClick: () => {
        this.app.game.setActive('set', p.id);
        this.app.go('set');
      },
    });
  }

  private ingotDetails(i: Ingot): HTMLElement {
    const f = this.app.game.forge;
    return h(
      'div',
      { class: 'detail-text' },
      h('div', { class: 'detail-title' }, ingotName(i)),
      h('div', { class: 'detail-sub' }, 'Pure metal'),
      row('Volume', cm3(i.volume)),
      row('In the crucible', cm3(f.molten(i.metal))),
    );
  }

  private oreDetails(l: OreLot): HTMLElement {
    const left = metalLeft(l);
    const lost = l.metalIn - left;
    return h(
      'div',
      { class: 'detail-text' },
      h('div', { class: 'detail-title' }, lotName(l)),
      h('div', { class: 'detail-sub' }, lumpText(l)),
      row('Metal left', cm3(left)),
      row('Lost so far', lost ? cm3(lost) : 'none', lost ? 'bad' : ''),
      l.boughtFor === null ? null : row('You paid', h('span', { class: 'num' }, fmt(l.boughtFor))),
    );
  }

  /** On to the bench it is waiting at. */
  private workButton(l: OreLot): HTMLButtonElement {
    const step = stepOf(l);
    return button(`${BENCHES[step].label} it`, {
      kind: 'gold',
      cls: 'work-ore',
      onClick: () => {
        this.app.game.setActive(step, l.id);
        this.app.go(step);
      },
    });
  }

  private meltButton(i: Ingot): HTMLButtonElement {
    return button('Melt it', {
      kind: 'gold',
      cls: 'melt-ingot',
      onClick: () => {
        const r = this.app.game.forge.meltIngot(i.id);
        if (!r.ok) return;
        play('pour');
        this.app.toast(`${cm3(r.volume)} of ${metalName(r.metal)} melted. Ready to cast.`, 'good');
        this.app.go('cast');
      },
    });
  }
}
