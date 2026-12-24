import { BALANCE } from '../../core/balance';
import { RANKS, TOP_RANK, type Candidate } from '../../core/guild';
import { countLogged, LOGBOOK_SIZE } from '../../core/logbook';
import { MASTERPIECES } from '../../core/orders';
import { gradeOf, scoreOf } from '../../core/score';
import { chanceIn, LODE_OF } from '../../core/shafts';
import { MAX_LEVEL, nextLevel, toolAt } from '../../core/tools';
import { SHAFTS, TOOLS, type Order, type Shaft, type Tool, type Trophy, type Want } from '../../core/types';
import type { App, Layout, View } from '../app';
import { assetUrl } from '../assets';
import { deliverTo } from '../deliver';
import { append, clear, fmt, h, withNums } from '../dom';
import { castIcon } from '../metalArt';
import { PickDialog } from '../pickDialog';
import { play } from '../sound';
import { CLIENT_LIST, familyList, familyName, SHAFT_INFO, thingIcon, thingName, TOOL_INFO, wantGrade, wantHelp, wantIcon, wantTitle } from '../wants';
import { Bar, button, coin, gradeClass, label, panel } from '../widgets';

type Tab = App['guildTab'];
type Side = Exclude<Shaft, 'hill'>;
const SIDE = SHAFTS.filter((s): s is Side => s !== 'hill');

const NOTES: Record<Tab, string> = {
  orders: 'You get the market price and the bonus. Loose gems have to be your own work: mined, cut and polished here.',
  upgrades: 'Shafts decide which gems you find. Tools make the work faster and more forgiving.',
  ranks: 'Fill orders to earn stars. With enough of them, show the guild a masterpiece to go up a rank.',
};

const star = (on = true): HTMLImageElement => h('img', { src: assetUrl(on ? 'star8' : 'star8_off'), alt: '', class: 'sprite star' });
const stars = (n: number): HTMLElement => h('span', { class: 'stars', role: 'img', 'aria-label': `${n} ${n === 1 ? 'star' : 'stars'}` }, ...Array.from({ length: n }, () => star()));
const icon = (name: string): HTMLImageElement => h('img', { src: assetUrl(name), alt: '', class: 'sprite icon-2x' });
const aRank = (n: number): string => `${/^[AEIOU]/.test(RANKS[n]!) ? 'an' : 'a'} ${RANKS[n]!.toLowerCase()}`;

interface Row {
  cls?: string;
  data?: Record<string, string>;
  icon: HTMLElement;
  name: string;
  /** Lines under the name. */
  sub: (Node | string | null)[];
  measure: (Node | string | null)[];
  pay: (Node | string | null)[];
  act: (Node | string | null)[];
}

export class GuildView implements View {
  readonly id = 'guild' as const;
  readonly el: HTMLElement;
  private chips = h('div', { class: 'chips' });
  private note = h('p', { class: 'market-note' });
  private rows = h('div', { class: 'rows' });
  private rankName = h('span', { class: 'rank-name' });
  private bar = new Bar('gold', 'rank-bar');
  private count = h('span', { class: 'num rank-count' });
  private strip = h('div', { class: 'rank-strip' }, h('img', { src: assetUrl('i_guild'), alt: '', class: 'sprite icon-1x' }), this.rankName, this.bar.el, this.count);
  private picker = new PickDialog('Which one?', 'Cheapest first. You get its price and the bonus.', 'thing', 'thing-dialog');
  private news = h('dialog', { class: 'promotion panel', 'aria-label': 'New rank' });
  private lastKey = '';
  /** Orders that were on the board before: a new one drops in. */
  private seen: Set<string> | null = null;

  constructor(private app: App) {
    const head = h('div', { class: 'market-head' }, this.chips, this.strip, this.note);
    this.el = h('section', { class: 'view view-guild' }, panel('market-panel guild-panel', head, this.rows), this.picker.el, this.news);
  }

  private get tab(): Tab {
    return this.app.guildTab;
  }

  mount(): void {
    this.lastKey = '';
    this.seen = null;
    this.rows.scrollTop = 0;
  }

  unmount(): void {
    this.picker.close();
    if (this.news.open) this.news.close();
  }

  layout(_l: Layout): void {
    this.lastKey = '';
  }

  private show(tab: Tab): void {
    this.app.guildTab = tab;
    this.lastKey = '';
    this.rows.scrollTop = 0;
    this.render();
  }

  // ---------------------------------------------------------------- render

  render(): void {
    const g = this.app.game;
    const s = g.state;
    const { guild } = g;
    const { tab } = this;
    const orders = guild.orders();
    const fits = new Map(orders.map((o) => [o.id, guild.candidates(o.want)]));
    const want = guild.masterpiece();
    const master = want ? guild.candidates(want) : [];
    const key = JSON.stringify([
      tab, guild.rank, s.guild.stars, s.guild.filled, s.tools, s.shafts, s.shaft, tab === 'upgrades' ? s.coins : 0,
      orders.map((o) => [o.id, fits.get(o.id)!.map((c) => c.id + c.worth)]), master.map((c) => c.id + c.worth),
    ]);
    if (key === this.lastKey) return;
    this.lastKey = key;
    clear(this.chips);
    const can = SIDE.filter((x) => this.shaftPrice(x) !== null).length + TOOLS.filter((t) => this.affordable(t)).length;
    const counts: Record<Tab, number> = { orders: guild.waiting(), upgrades: can, ranks: 0 };
    for (const [t, text] of [['orders', 'Orders'], ['upgrades', 'Upgrades'], ['ranks', 'Ranks']] as const) {
      const n = counts[t];
      const c = h('button', { class: `chip ${tab === t ? 'active' : ''}`, type: 'button', 'data-tab': t, 'aria-pressed': tab === t ? 'true' : 'false' }, n ? `${text} (${n})` : text);
      c.addEventListener('click', () => this.show(t));
      this.chips.appendChild(c);
    }
    const p = guild.progress();
    this.rankName.textContent = RANKS[guild.rank]!;
    this.bar.el.hidden = !p;
    if (p) this.bar.set(p.have / p.need);
    clear(this.count);
    append(this.count, p ? [`${p.have}/${p.need} `, star()] : [`${s.guild.filled} orders filled`]);
    this.strip.setAttribute('aria-label', p ? `${RANKS[guild.rank]}, ${p.have} of ${p.need} stars` : RANKS[guild.rank]!);
    this.note.textContent = NOTES[tab];
    const top = this.rows.scrollTop;
    clear(this.rows);
    const list = tab === 'orders' ? this.orderRows(orders, fits, want, master) : tab === 'upgrades' ? this.upgradeRows() : this.rankRows();
    for (const r of list) this.rows.appendChild(typeof r === 'string' ? h('div', { class: 'label row-group' }, r) : this.row(r));
    this.rows.scrollTop = top;
    if (tab === 'orders') this.seen = new Set(orders.map((o) => o.id));
  }

  private row(r: Row): HTMLElement {
    const el = h(
      'div',
      { class: `row ${r.cls ?? ''}` },
      h('div', { class: 'c-item' }, r.icon, h('div', { class: 'item-text' }, h('div', { class: 'item-name' }, r.name), ...r.sub.map((x) => x && h('div', { class: 'item-sub' }, x)))),
      h('div', { class: 'c-score' }, ...r.measure),
      h('div', { class: 'c-price' }, ...r.pay),
      h('div', { class: 'c-trade' }, ...r.act),
    );
    for (const [k, v] of Object.entries(r.data ?? {})) el.dataset[k] = v;
    return el;
  }

  private grade(w: Want): (Node | null)[] {
    const g = wantGrade(w);
    return g ? [h('span', { class: 'better narrow' }, 'min'), h('span', { class: gradeClass(g) }, g), h('span', { class: 'better wide' }, 'or better')] : [];
  }

  // ---------------------------------------------------------------- orders

  private orderRows(orders: readonly Order[], fits: Map<string, Candidate[]>, want: Want | null, master: Candidate[]): (Row | string)[] {
    return [...(want ? [this.masterRow(want, master)] : []), ...orders.map((o) => this.orderRow(o, fits.get(o.id)!))];
  }

  private masterRow(want: Want, fit: Candidate[]): Row {
    const { guild } = this.app.game;
    const { have, need } = guild.progress()!;
    const short = need - have;
    const show = button('Show it', { kind: 'gold', cls: 'trade-btn show-master' });
    show.disabled = short > 0 || !fit.length;
    show.addEventListener('click', () => this.choose(fit, BALANCE.guild.ranks[guild.rank]!.prize, (id) => this.present(id)));
    const why = short > 0 ? `${short} more ${short === 1 ? 'star' : 'stars'} first` : fit.length ? null : 'Not made yet';
    return {
      cls: 'master',
      icon: wantIcon(want, 'sprite icon-2x'),
      name: `Masterpiece: ${wantTitle(want).replace(/^./, (c) => c.toLowerCase())}`,
      sub: [wantHelp(want), h('span', { class: 'says' }, `The guild keeps it and makes you ${aRank(guild.rank + 1)}.`)],
      measure: this.grade(want),
      pay: [coin(`+${fmt(BALANCE.guild.ranks[guild.rank]!.prize)}`)],
      act: [show, why && h('span', { class: `why ${short > 0 ? 'soon' : ''}` }, why)],
    };
  }

  private orderRow(o: Order, fit: Candidate[]): Row {
    const who = CLIENT_LIST[o.client]!;
    const go = button(fit.length > 1 ? `Deliver (${fit.length})` : 'Deliver', { kind: 'gold', cls: 'trade-btn deliver' });
    go.disabled = !fit.length;
    go.addEventListener('click', () => this.choose(fit, o.bonus, (id) => this.deliver(o, id)));
    const pass = button('Pass', { cls: 'pass-order', title: 'Send this client away. Somebody else comes in after your next stone, smelt or delivery.' });
    pass.setAttribute('aria-label', `Pass on ${wantTitle(o.want)}`);
    pass.addEventListener('click', () => {
      if (!this.app.tradeReady()) return;
      this.app.markTrade();
      this.app.game.guild.pass(o.id);
      this.app.toast(`${who.name} leaves. Somebody else comes in after your next stone, smelt or delivery.`, 'info', 4000);
    });
    return {
      cls: fit.length ? 'ready' : '',
      data: { id: o.id },
      icon: wantIcon(o.want, `sprite icon-2x ${this.seen && !this.seen.has(o.id) ? 'land' : ''}`),
      name: wantTitle(o.want),
      sub: [wantHelp(o.want), h('span', null, who.name, h('span', { class: 'says' }, `: “${who.says}”`))],
      measure: this.grade(o.want),
      pay: [coin(`+${fmt(o.bonus)}`), stars(o.stars)],
      act: [h('div', { class: 'act-row' }, pass, go), fit.length === 1 ? h('span', { class: 'why fits' }, thingName(fit[0]!)) : null],
    };
  }

  /** One thing goes straight over the counter. With more, the player picks. */
  private choose(fit: Candidate[], extra: number, act: (id: string) => void): void {
    if (!this.app.tradeReady()) return;
    if (fit.length === 1) {
      act(fit[0]!.id);
      return;
    }
    const f = this.app.game.forge;
    this.picker.open(
      fit.map((c) => ({
        key: c.id,
        art: thingIcon(c, (s) => f.gemIn(s), 'sprite shape-icon'),
        name: thingName(c).replace(/, score .*/, ''),
        corner: c.stone ? gradeOf(scoreOf(c.stone)) : undefined,
        note: fmt(c.worth + extra),
        label: `${thingName(c)}, pays ${fmt(c.worth + extra)}`,
      })),
      act,
    );
  }

  private deliver(o: Order, id: string): void {
    const what = this.app.game.guild.candidates(o.want).find((c) => c.id === id);
    if (what) deliverTo(this.app, o, what.stone ?? what.piece);
  }

  // ---------------------------------------------------------------- upgrades

  private affordable(t: Tool): boolean {
    const g = this.app.game;
    const next = nextLevel(g.state, t);
    return !!next && next.rank <= g.guild.rank && next.price <= g.state.coins;
  }

  /** What a shaft costs, if it can be opened now. */
  private shaftPrice(s: Side): number | null {
    const g = this.app.game;
    const { price, rank } = BALANCE.shafts[s];
    return !g.guild.isOpen(s) && rank <= g.guild.rank && price <= g.state.coins ? price : null;
  }

  private blocked(price: number, rank: number): string | null {
    const g = this.app.game;
    if (g.guild.rank < rank) return `Rank: ${RANKS[rank]!}`;
    return g.state.coins < price ? `Need ${fmt(price - g.state.coins)} more coins` : null;
  }

  private buyButton(text: string, price: number, rank: number, buy: () => { ok: true } | { ok: false; message: string }, done: string): (Node | null)[] {
    const no = this.blocked(price, rank);
    const b = button(`${text} ${fmt(price)}`, { kind: 'gold', cls: 'trade-btn buy-upgrade' });
    b.disabled = !!no;
    b.addEventListener('click', () => {
      if (b.disabled || !this.app.tradeReady()) return;
      const r = buy();
      this.app.markTrade();
      play(r.ok ? 'done' : 'blocked');
      this.app.toast(r.ok ? done : r.message, r.ok ? 'good' : 'bad', 3600);
    });
    return [b, no ? h('span', { class: `why ${this.app.game.guild.rank < rank ? 'soon' : ''}` }, no) : null];
  }

  private upgradeRows(): (Row | string)[] {
    const g = this.app.game;
    const shaft = (s: Side): Row => {
      const { price, rank } = BALANCE.shafts[s];
      const info = SHAFT_INFO[s];
      const lode = LODE_OF[s]!;
      const open = g.guild.isOpen(s);
      const here = g.state.shaft === s;
      const dig = button(here ? 'Go dig' : 'Dig here', {
        onClick: () => {
          // it takes the place of "Open": a double press there should not walk off
          if (!this.app.tradeReady()) return;
          g.digIn(s);
          this.app.go('mine');
        },
        cls: 'trade-btn',
      });
      return {
        data: { shaft: s },
        icon: icon(info.icon),
        name: info.name,
        sub: [withNums(`${Math.round(chanceIn(s, lode) * 100)}% ${familyName(lode)} gems`), familyList(lode, 'and').replace(/^./, (c) => c.toUpperCase())],
        measure: open ? [h('span', { class: 'owned' }, here ? '✓ Digging here' : '✓ Open')] : [],
        pay: open ? [] : [coin(price)],
        act: open ? [dig] : this.buyButton('Open', price, rank, () => g.guild.buyShaft(s), `${info.name} is open.`),
      };
    };
    const tool = (t: Tool): Row => {
      const info = TOOL_INFO[t];
      const level = g.state.tools[t];
      const next = nextLevel(g.state, t);
      return {
        data: { tool: t },
        icon: icon(info.icon),
        name: info.name,
        sub: [withNums(`Now: ${info.does(toolAt(t, level))}`), next && h('span', { class: 'next-level' }, withNums(`Next: ${info.does(toolAt(t, next.level))}`))],
        measure: [
          h('span', { class: 'levels', role: 'img', 'aria-label': `Level ${level} of ${MAX_LEVEL}` }, ...Array.from({ length: MAX_LEVEL }, (_, i) => h('span', { class: `level ${i < level ? 'on' : ''}` }))),
        ],
        pay: next ? [coin(next.price)] : [],
        act: next ? this.buyButton('Buy', next.price, next.rank, () => g.guild.buyTool(t), `${info.name}: ${info.does(toolAt(t, next.level))}.`) : [h('span', { class: 'owned' }, '✓ The best there is')],
      };
    };
    return ['Shafts', ...SIDE.map(shaft), 'Tools', ...TOOLS.map(tool)];
  }

  // ---------------------------------------------------------------- ranks

  /** What a rank gives you that the one before did not. */
  private opens(rank: number): string[] {
    const news = SIDE.filter((s) => BALANCE.shafts[s].rank === rank).map((s) => `the ${SHAFT_INFO[s].name.replace(/^./, (c) => c.toLowerCase())}`);
    const level = (BALANCE.tools.ranks as readonly number[]).indexOf(rank);
    if (level > 0) news.push(`level ${level + 1} tools`);
    return news;
  }

  private trophyIcon(t: Trophy): HTMLElement {
    const gem = (id: string | null) => t.stones.find((s) => s.id === id) ?? null;
    return thingIcon({ stone: t.piece ? null : (t.stones[0] ?? null), piece: t.piece } as Pick<Candidate, 'stone' | 'piece'>, (s) => gem(s.stoneId), 'sprite icon-2x');
  }

  private rankRows(): Row[] {
    const { guild, state } = this.app.game;
    return MASTERPIECES.map((w, i) => {
      const rank = i + 1;
      const trophy = state.guild.trophies.find((t) => t.rank === i);
      const has = guild.rank >= rank;
      const now = guild.rank === i;
      const p = guild.progress();
      const from = i ? BALANCE.guild.ranks[i - 1]!.stars : 0;
      const need = BALANCE.guild.ranks[i]!.stars - from;
      const opens = this.opens(rank);
      const shown = trophy && (trophy.piece ?? trophy.stones[0]);
      return {
        cls: `rank ${has ? 'has' : now ? 'master' : 'later'}`,
        data: { rank: String(rank) },
        icon: shown ? this.trophyIcon(trophy) : wantIcon(w, 'sprite icon-2x'),
        name: `${has ? '✓ ' : ''}${RANKS[rank]!}`,
        sub: [
          shown
            ? withNums(`Your masterpiece: ${thingName({ stone: trophy.piece ? null : trophy.stones[0]!, piece: trophy.piece } as Candidate).toLowerCase()}`)
            : h('span', null, `Masterpiece: ${wantTitle(w).replace(/^./, (c) => c.toLowerCase())}, `, h('span', { class: 'num' }, wantGrade(w)), ' or better'),
          opens.length ? `${has ? 'Opened' : 'Opens'} ${opens.join(' and ')}` : rank === TOP_RANK ? 'The highest there is' : null,
        ],
        measure: has ? [] : [h('span', { class: 'num' }, now ? `${p!.have}/${need}` : String(need)), star(now)],
        pay: has ? [] : [coin(`+${fmt(BALANCE.guild.ranks[i]!.prize)}`)],
        act: [],
      };
    });
  }

  // ---------------------------------------------------------------- a new rank

  private present(id: string): void {
    const { guild } = this.app.game;
    const r = guild.present(id);
    this.app.markTrade();
    if (!r.ok) {
      play('blocked');
      this.app.toast(r.message, 'bad');
      return;
    }
    play('rare');
    this.celebrate(r.rank, r.coins);
  }

  private celebrate(rank: number, coins: number): void {
    const s = this.app.game.state;
    const top = rank === TOP_RANK;
    const trophy = s.guild.trophies.find((t) => t.rank === rank - 1);
    const art = trophy ? this.trophyIcon(trophy) : castIcon('gold', 'crown', 'sprite icon-2x');
    art.className = 'sprite promo-art';
    const opens = this.opens(rank);
    // the second half of a double press on "Show it" lands somewhere in here
    const close = (): boolean => {
      if (this.app.tradeReady()) this.news.close();
      return !this.news.open;
    };
    clear(this.news);
    append(this.news, [
      label(top ? 'The top of the guild' : 'You go up a rank'),
      art,
      h('h2', null, RANKS[rank]!),
      h('p', null, top ? 'The crown is carried to the palace, and your name goes over the door.' : 'Your masterpiece gets a place in the hall.'),
      coin(`+${fmt(coins)}`, 'big'),
      top
        ? h('p', null, `${fmt(s.stats.extracted)} stones mined, ${fmt(s.guild.filled)} orders filled, ${fmt(s.stats.cast)} pieces cast. Your logbook has ${countLogged(s.logbook)} of ${LOGBOOK_SIZE} cuts, if you want something to do next.`)
        : h('p', null, `${opens.length ? `Now for sale: ${opens.join(' and ')}. ` : ''}Clients ask for more, and pay more.`),
      h(
        'div',
        { class: 'btn-row' },
        opens.length
          ? button('See upgrades', {
              onClick: () => {
                if (close()) this.show('upgrades');
              },
            })
          : null,
        button(top ? 'Keep going' : 'Carry on', { kind: 'gold', onClick: close }),
      ),
    ]);
    this.news.showModal();
  }
}
