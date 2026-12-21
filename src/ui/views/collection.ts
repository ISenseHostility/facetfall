import { BALANCE } from '../../core/balance';
import type { Stone } from '../../core/types';
import type { App, Layout, View } from '../app';
import { stoneIcon } from '../art';
import { clear, fmt, h } from '../dom';
import { play } from '../sound';
import { button, coin, gradeClass, label, panel } from '../widgets';
import { idTag, originText, shapeName, speciesName } from './names';

export class CollectionView implements View {
  readonly id = 'collection' as const;
  readonly el: HTMLElement;
  private grid = h('div', { class: 'grid' });
  private count = h('span', { class: 'num count' });
  private pager = h('div', { class: 'pager' });
  private detail = h('div', { class: 'detail-body' });
  private detailPanel: HTMLElement;
  private page = 0;
  private lastKey = '';
  private mobile = false;
  /** the gem just sold from here: its receipt holds the detail until another pick */
  private sold: { stone: Stone; coins: number } | null = null;

  constructor(private app: App) {
    const gridPanel = panel('grid-panel', h('div', { class: 'grid-head' }, label('Kept gems'), this.count), this.grid, this.pager);
    this.detailPanel = panel('detail-panel', this.detail);
    this.el = h('section', { class: 'view view-collection' }, gridPanel, this.detailPanel);
  }

  mount(): void {
    this.lastKey = '';
    this.sold = null;
    const items = this.app.game.collection();
    const sel = items.findIndex((s) => s.id === this.app.game.state.active.collection);
    if (sel >= 0) this.page = Math.floor(sel / BALANCE.collection.pageSize);
  }
  unmount(): void {}
  layout(l: Layout): void {
    this.mobile = l.mobile;
    this.lastKey = '';
  }

  private selected(items: Stone[]): Stone | null {
    const id = this.app.game.state.active.collection;
    return items.find((s) => s.id === id) ?? items[0] ?? null;
  }

  render(): void {
    const g = this.app.game;
    const items = g.collection();
    const size = BALANCE.collection.pageSize;
    const pages = Math.max(1, Math.ceil(items.length / size));
    this.page = Math.min(this.page, pages - 1);
    const sel = this.sold ? null : this.selected(items);
    const key = `${items.map((s) => s.id).join(',')}:${sel?.id}:${this.page}:${this.mobile}:${g.state.coins}:${this.sold?.stone.id}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.count.textContent = `${items.length} / ${BALANCE.collection.capacity}`;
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
        { class: `slot ${sel && s.id === sel.id ? 'sel' : ''}`, type: 'button', 'aria-label': `${speciesName(s.species, true)} ${s.id}` },
        stoneIcon(s, 'sprite slot-sprite'),
        h('span', { class: `${gradeClass(g.quote(s).grade)} slot-grade` }, g.quote(s).grade),
      );
      b.addEventListener('click', () => {
        this.sold = null;
        this.lastKey = '';
        g.setActive('collection', s.id);
        this.render();
      });
      this.grid.appendChild(b);
    }
    clear(this.pager);
    if (pages > 1) {
      const prev = button('◀', { onClick: () => { this.page = Math.max(0, this.page - 1); this.lastKey = ''; this.render(); } });
      const next = button('▶', { onClick: () => { this.page = Math.min(pages - 1, this.page + 1); this.lastKey = ''; this.render(); } });
      prev.disabled = this.page === 0;
      next.disabled = this.page >= pages - 1;
      prev.setAttribute('aria-label', 'Previous page');
      next.setAttribute('aria-label', 'Next page');
      this.pager.append(prev, h('span', { class: 'num' }, `${this.page + 1} / ${pages}`), next);
    }
    clear(this.detail);
    if (this.sold) {
      const { stone, coins } = this.sold;
      this.detail.append(
        h(
          'div',
          { class: 'detail' },
          h('div', { class: 'detail-art slot' }, stoneIcon(stone, 'sprite detail-sprite')),
          h(
            'div',
            { class: 'detail-text' },
            h('div', { class: 'detail-title' }, `✓ Sold · ${speciesName(stone.species, true)}`),
            h('div', { class: 'detail-sub' }, idTag(stone.id), ' went to the merchant.'),
            h('div', { class: 'detail-foot' }, coin(coins, 'big'), h('button', { class: 'btn btn-dark', type: 'button', disabled: true }, '✓ Sold')),
            h('p', null, items.length ? 'Pick another gem from the grid.' : 'Your showcase is empty now.'),
          ),
        ),
      );
      return;
    }
    if (!sel) {
      this.detail.append(
        h('h2', null, 'Your showcase is empty'),
        h('p', null, 'Keep a polished gem, or buy one at the market. Kept gems show here with their full history.'),
        h('div', { class: 'btn-row' }, button('Go polish', { kind: 'gold', onClick: () => this.app.go('polish') }), button('Market', { onClick: () => this.app.go('market') })),
      );
      return;
    }
    this.detail.append(this.details(sel));
  }

  private details(s: Stone): HTMLElement {
    const g = this.app.game;
    const q = g.quote(s);
    const bd = g.breakdown(s);
    const row = (k: string, v: Node | string, cls = '') => h('div', { class: `kv ${cls}` }, h('span', { class: 'k' }, k), h('span', { class: 'v' }, v));
    const sellBtn = button(`Sell ${fmt(q.sell)}`, {});
    sellBtn.addEventListener('click', () => {
      if (sellBtn.disabled || !this.app.tradeReady()) return;
      sellBtn.disabled = true;
      const snapshot = structuredClone(s);
      const r = g.sell(s.id);
      if (r.ok) {
        this.app.markTrade();
        this.sold = { stone: snapshot, coins: r.coins };
        this.lastKey = '';
        this.render();
        play('coin');
        this.app.toast(`Sold ${speciesName(s.species, true)} ${s.id} for ${fmt(r.coins)}.`, 'good');
      } else this.app.toast(r.message, 'bad');
    });
    const mined = s.origin === 'mined';
    const losses = (['smash', 'cut', 'polish'] as const)
      .filter((k) => bd.byStage[k] > 0)
      .map((k) => `${k} −${bd.byStage[k]}`)
      .join(' · ');
    return h(
      'div',
      { class: 'detail' },
      h('div', { class: 'detail-art slot' }, stoneIcon(s, 'sprite detail-sprite')),
      h('div', { class: 'detail-text' },
        h('div', { class: 'detail-title' }, `${speciesName(s.species, true)} · ${shapeName(s.cut.shape)}`),
        h('div', { class: 'detail-sub' }, idTag(s.id), ` · ${originText(s)}`),
        row('Score', h('span', null, h('b', { class: 'num' }, `${q.score}`), ` / ${s.maxScore} `, h('span', { class: gradeClass(q.grade) }, q.grade))),
        row('Mining potential', mined && s.miningTaps !== null ? `${s.miningTaps} live taps → ${s.maxScore}` : 'Unknown (bought)'),
        mined ? row('Losses', losses || 'none', losses ? 'bad' : '') : null,
        row('Facets', `${s.cut.facets.filter((f) => f.green).length} clean of ${s.cut.facets.length}`),
        h('div', { class: 'detail-foot' }, coin(q.sell, 'big'), sellBtn),
      ),
    );
  }
}
