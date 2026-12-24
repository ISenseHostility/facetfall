import { BALANCE } from './balance';
import { gemWillDo, gemFits, MASTERPIECES, newOrder, pieceWillDo } from './orders';
import { mulberryStep } from './rng';
import { nextLevel, toolOf } from './tools';
import type { GuildState, Order, Piece, SaveData, Shaft, Shape, Stone, Tool, Want } from './types';
import type { Fail } from './game';

/** Ranks in order. The last one is what the whole game works towards. */
export const RANKS = ['Apprentice', 'Artisan', 'Jeweller', 'Master', 'Grand master', 'Royal jeweller'] as const;
export const TOP_RANK = RANKS.length - 1;

export function newGuild(seed: number): GuildState {
  return { rank: 0, stars: 0, filled: 0, made: 0, rng: (seed ^ 0x6a11d) | 0, orders: [], trophies: [] };
}

/** What the guild needs from the game. */
export interface GuildHost {
  state(): SaveData;
  commit(): void;
  log(kind: 'sell' | 'buy', id: string, coins: number): void;
  stone(id: string): Stone | null;
  looseGems(): Stone[];
  pieces(): Piece[];
  /** What the market pays. */
  gemPrice(s: Stone): number;
  piecePrice(p: Piece): number;
  /** A gem has left the workshop: the merchant puts out a new one, as after a sale. */
  gemGone(): void;
}

/** Something in the workshop that will do for an order. */
export type Candidate = { id: string; worth: number } & ({ stone: Stone; piece: null } | { stone: null; piece: Piece });

export type Delivery = { ok: true; coins: number; stars: number; order: Order } | Fail;
export type Promotion = { ok: true; rank: number; coins: number } | Fail;
export type Purchase = { ok: true; coins: number } | Fail;

const fail = (reason: string, message: string): Fail => ({ ok: false, reason, message });

/** Orders, stars and ranks, and everything coins can make better. */
export class Guild {
  constructor(private readonly host: GuildHost) {}

  private get state(): SaveData {
    return this.host.state();
  }

  private get book(): GuildState {
    return this.state.guild;
  }

  // ---------------------------------------------------------------- orders

  orders(): readonly Order[] {
    return this.book.orders;
  }

  order(id: string): Order | null {
    return this.book.orders.find((o) => o.id === id) ?? null;
  }

  get boardSize(): number {
    return toolOf(this.state, 'board');
  }

  private random = (): number => {
    const [v, next] = mulberryStep(this.book.rng);
    this.book.rng = next;
    return v;
  };

  /** Clients come in until the board is full. The caller saves. */
  fill(): void {
    const b = this.book;
    while (b.orders.length < this.boardSize) {
      const o = newOrder({ rank: b.rank, open: this.state.shafts, board: b.orders, made: b.made, random: this.random });
      b.made += 1;
      b.orders.push({ id: `OD-${b.made}`, ...o });
    }
  }

  /** The very first clients. Later ones come in when something has been mined, smelted or delivered. */
  open(): void {
    if (this.book.made === 0) this.fill();
  }

  /** Everything in the workshop that will do, cheapest first. */
  candidates(want: Want): Candidate[] {
    const { host } = this;
    const found: Candidate[] =
      want.item === null
        ? host.looseGems().filter((s) => gemWillDo(s, want)).map((stone) => ({ id: stone.id, worth: host.gemPrice(stone), stone, piece: null }))
        : host.pieces().filter((p) => pieceWillDo(p, want, (id) => host.stone(id))).map((piece) => ({ id: piece.id, worth: host.piecePrice(piece), stone: null, piece }));
    return found.sort((a, b) => a.worth - b.worth);
  }

  /** Orders a gem or a piece will do for, best paid first. */
  ordersFor(thing: Stone | Piece): Order[] {
    const will = 'species' in thing ? (w: Want) => gemWillDo(thing, w) : (w: Want) => pieceWillDo(thing, w, (id) => this.host.stone(id));
    return this.book.orders.filter((o) => will(o.want)).sort((a, b) => b.bonus - a.bonus || b.stars - a.stars);
  }

  /** Pieces somebody wants this gem set in: an order, or the masterpiece (null). */
  settingsFor(stone: Stone): (Order | null)[] {
    const good = (w: Want | null) => !!w && w.item !== null && w.gems.some((g) => gemFits(stone, g));
    return [...(good(this.masterpiece()) ? [null] : []), ...this.book.orders.filter((o) => good(o.want))];
  }

  /** Cuts somebody would take this gem in, while it is still good enough for them. */
  cutsFor(stone: Stone): Set<Shape> {
    const wants = this.book.orders.flatMap((o) => (o.want.item === null ? o.want.gems : []));
    return new Set(wants.flatMap((g) => (g.shape && gemFits(stone, { ...g, shape: null }) ? g.shape : [])));
  }

  /** Hand something over. It is gone, and pays the market price and the bonus. */
  deliver(orderId: string, thingId: string): Delivery {
    const order = this.order(orderId);
    if (!order) return fail('missing', 'That order is no longer on the board.');
    const what = this.candidates(order.want).find((c) => c.id === thingId);
    if (!what) return fail('unfit', 'That is not what they asked for.');
    const b = this.book;
    this.take(what);
    b.orders = b.orders.filter((o) => o !== order);
    b.stars += order.stars;
    b.filled += 1;
    const coins = this.earn(what, order.bonus);
    this.fill();
    this.host.commit();
    return { ok: true, coins, stars: order.stars, order };
  }

  /** Send a client away. Somebody else comes in after the next stone, smelt or delivery. */
  pass(orderId: string): boolean {
    const b = this.book;
    const rest = b.orders.filter((o) => o.id !== orderId);
    if (rest.length === b.orders.length) return false;
    b.orders = rest;
    this.host.commit();
    return true;
  }

  /** Out of the workshop, gems and all. */
  private take(c: Candidate): Stone[] {
    const s = this.state;
    const stones = c.stone ? [c.stone] : c.piece.slots.flatMap((slot) => (slot.stoneId && s.stones[slot.stoneId]) || []);
    for (const x of stones) delete s.stones[x.id];
    if (c.piece) delete s.pieces[c.id];
    if (s.active.collection === c.id) s.active.collection = null;
    if (c.stone) this.host.gemGone();
    return stones;
  }

  private earn(c: Candidate, extra: number): number {
    const coins = c.worth + extra;
    this.state.coins += coins;
    this.host.log('sell', c.id, coins);
    return coins;
  }

  // ---------------------------------------------------------------- ranks

  get rank(): number {
    return this.book.rank;
  }

  /** Stars towards the next masterpiece, and how many it takes. Null at the top. */
  progress(): { have: number; need: number } | null {
    const { rank, stars } = this.book;
    const goal = BALANCE.guild.ranks[rank];
    if (!goal) return null;
    const from = rank > 0 ? BALANCE.guild.ranks[rank - 1]!.stars : 0;
    return { have: Math.max(0, Math.min(goal.stars, stars) - from), need: goal.stars - from };
  }

  /** What has to be made for the next rank. Null at the top. */
  masterpiece(): Want | null {
    return MASTERPIECES[this.book.rank] ?? null;
  }

  /** The guild wants to see it: enough stars. */
  get called(): boolean {
    const p = this.progress();
    return !!p && p.have >= p.need;
  }

  /** Show the masterpiece. The guild keeps it, pays for it and gives the next rank. */
  present(thingId: string): Promotion {
    const want = this.masterpiece();
    if (!want) return fail('top', 'There is no higher rank.');
    if (!this.called) return fail('stars', 'Fill more orders first.');
    const what = this.candidates(want).find((c) => c.id === thingId);
    if (!what) return fail('unfit', 'That is not what the guild asked for.');
    const b = this.book;
    b.trophies = [...b.trophies.filter((t) => t.rank !== b.rank), { rank: b.rank, piece: what.piece, stones: this.take(what) }];
    const coins = this.earn(what, BALANCE.guild.ranks[b.rank]!.prize);
    b.rank += 1;
    this.fill();
    this.host.commit();
    return { ok: true, rank: b.rank, coins };
  }

  // ---------------------------------------------------------------- tools and shafts

  private pay(id: string, price: number, rank: number): Fail | null {
    if (this.book.rank < rank) return fail('rank', `You have to be ${/^[AEIOU]/.test(RANKS[rank]!) ? 'an' : 'a'} ${RANKS[rank]!.toLowerCase()} for that.`);
    if (this.state.coins < price) return fail('funds', `Not enough coins: need ${price}, have ${this.state.coins}.`);
    this.state.coins -= price;
    this.host.log('buy', id, -price);
    return null;
  }

  buyTool(tool: Tool): Purchase {
    const next = nextLevel(this.state, tool);
    if (!next) return fail('max', 'It does not get any better than this.');
    const no = this.pay(`tool-${tool}`, next.price, next.rank);
    if (no) return no;
    this.state.tools[tool] = next.level;
    if (tool === 'board') this.fill();
    this.host.commit();
    return { ok: true, coins: -next.price };
  }

  isOpen(shaft: Shaft): boolean {
    return this.state.shafts.includes(shaft);
  }

  /** Open a shaft, and go and dig in it. */
  buyShaft(shaft: Exclude<Shaft, 'hill'>): Purchase {
    if (this.isOpen(shaft)) return fail('open', 'That shaft is open already.');
    const { price, rank } = BALANCE.shafts[shaft];
    const no = this.pay(`shaft-${shaft}`, price, rank);
    if (no) return no;
    this.state.shafts.push(shaft);
    this.state.shaft = shaft;
    this.host.commit();
    return { ok: true, coins: -price };
  }

  // ---------------------------------------------------------------- what needs attention

  /** Orders that can be delivered right now, and the masterpiece when it is time for it. */
  waiting(): number {
    const want = this.called ? this.masterpiece() : null;
    return this.book.orders.filter((o) => this.candidates(o.want).length > 0).length + (want && this.candidates(want).length ? 1 : 0);
  }
}
