import { BALANCE } from './balance';
import { MiningWindow } from './mining';
import { mulberryStep, pick, pickWeighted } from './rng';
import { breakdownOf, ceilingFromTaps, gradeOf, scoreOf } from './score';
import { buildShell, classify, gemMask, SHELL_VARIANTS, type StrikeTarget } from './shell';
import { facetGrade, facetOutcome, facetPenalty, facetZone, finishedMask, SHAPE_INFO } from './cut';
import { canRub, decodeCoverage, encodeCoverage, isComplete, newPolish, padOutcome, stampCoverage, type PadOutcome, type Pt } from './polish';
import { buyPrice, sellPrice } from './market';
import { Forge } from './forge';
import { Guild } from './guild';
import { logGem } from './logbook';
import { ODDS } from './shafts';
import { toolOf } from './tools';
import { freshSave, loadSave, MemoryStorage, TAB_KEY, writeSave, type StorageLike } from './save';
import { SHAPES, SPECIES, type ActiveKey, type DamageStage, type FacetResult, type SaveData, type Shaft, type Shape, type Species, type Stone } from './types';

export interface Clock {
  /** Monotonic milliseconds (performance.now / event.timeStamp). */
  now(): number;
  /** Wall-clock epoch milliseconds, for records only. */
  wall(): number;
}

export interface GameOptions {
  /** Null where the browser blocks it: the game can be played, but nothing is kept. */
  storage: StorageLike | null;
  clock: Clock;
  /** Seed for a brand-new save. Ignored when a save exists. */
  seed?: number;
  /** Id of this browser tab. The tab that opened the workshop last is the only one that saves. */
  tab?: string;
}

/**
 * ok       every change is saved
 * failed   the last save did not go through (storage full); it is tried again every second
 * blocked  the browser gives the game no storage at all
 * moved    another tab has opened the workshop: this one must not save over it any more
 */
export type SaveState = 'ok' | 'failed' | 'blocked' | 'moved';

export type WorkView = 'smash' | 'cut' | 'polish';

export type Fail<R extends string = string> = { ok: false; reason: R; message: string };

/** `second`: what blasting powder brought up as well. */
export type ExtractResult = { ok: true; stone: Stone; live: number; second: Stone | null } | Fail<'not-started' | 'too-early' | 'empty'>;

export type StrikeResult =
  | { ok: true; target: StrikeTarget; damage: number; finished: boolean; stone: Stone }
  | Fail<'missing' | 'done'>;

export type FacetCommit = { ok: true; facet: FacetResult; finished: boolean; stone: Stone } | Fail;

export interface RubResult {
  progressed: boolean;
  passDone: boolean;
  finished: boolean;
  /** What a finished gem did for the logbook: a cut it did not have, or a better score. */
  logged: 'new' | 'better' | null;
}

export type TradeResult = { ok: true; coins: number; stone: Stone } | Fail;

const STAGES_FOR: Record<WorkView, readonly Stone['stage'][]> = {
  smash: ['opening', 'sealed'],
  cut: ['cutting', 'rough'],
  polish: ['polishing', 'cut', 'finished'],
};

export class Game {
  state: SaveData;
  readonly mining = new MiningWindow();
  readonly notice: string | null;
  private readonly storage: StorageLike;
  private tab: string | null;
  saveState: SaveState;
  readonly clock: Clock;
  /** Ore, metal and jewellery. */
  readonly forge: Forge;
  /** Orders, ranks, tools and shafts. */
  readonly guild: Guild;
  private listeners = new Set<() => void>();
  private dirty = false;
  saves = 0;

  constructor(opts: GameOptions) {
    this.storage = opts.storage ?? new MemoryStorage();
    this.saveState = opts.storage ? 'ok' : 'blocked';
    this.clock = opts.clock;
    this.tab = opts.tab ?? null;
    // before the save is read: from here on no other tab can change it
    if (this.tab !== null) {
      try {
        this.storage.setItem(TAB_KEY, this.tab);
      } catch {
        this.tab = null; // storage is full: there is no way to tell the tabs apart
      }
    }
    const loaded = loadSave(this.storage, opts.seed ?? 1);
    this.state = loaded.data;
    this.notice = loaded.notice;
    this.forge = new Forge({
      state: () => this.state,
      wall: () => this.clock.wall(),
      random: () => this.random(),
      newId: (prefix) => this.newId(prefix),
      commit: () => this.commit(),
      markDirty: () => this.markDirty(),
      emit: () => this.emit(),
      log: (kind, id, coins) => this.log(kind, id, coins),
      smelted: () => this.guild.fill(),
    });
    this.guild = new Guild({
      state: () => this.state,
      commit: () => this.commit(),
      log: (kind, id, coins) => this.log(kind, id, coins),
      stone: (id) => this.stone(id),
      looseGems: () => this.forge.looseGems(),
      pieces: () => this.forge.pieces(),
      gemPrice: (s) => this.quote(s).sell,
      piecePrice: (p) => this.forge.piecePrice(p),
      gemGone: () => {
        this.state.stats.sold += 1;
        this.restock(BALANCE.market.turnover);
      },
    });
    this.restock();
    this.forge.restockOre();
    this.guild.open();
    this.persist();
  }

  // ---------------------------------------------------------------- plumbing

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  /** Write the save now. Called after every committed change. */
  persist(): void {
    if (this.checkTab()) return;
    const ok = writeSave(this.storage, this.state);
    if (ok) this.saves++;
    this.dirty = !ok; // the next flush tries again
    if (this.saveState !== 'blocked') this.setSaveState(ok ? 'ok' : 'failed');
  }

  /** Has another tab opened the workshop since? Then this one is out of it for good. */
  checkTab(): boolean {
    if (this.saveState === 'moved') return true;
    if (this.tab === null) return false;
    const now = this.storage.getItem(TAB_KEY);
    if (now === null || now === this.tab) return false;
    this.setSaveState('moved');
    return true;
  }

  private setSaveState(to: SaveState): void {
    if (this.saveState === to) return;
    this.saveState = to;
    this.emit();
  }

  /** Mark cheap, frequent changes (rubbing, tap counters) for a flush soon. */
  markDirty(): void {
    this.dirty = true;
  }

  flush(): void {
    if (this.dirty) this.persist();
  }

  private commit(): void {
    this.persist();
    this.emit();
  }

  private random(): number {
    const [v, next] = mulberryStep(this.state.rng);
    this.state.rng = next;
    return v;
  }

  private newId(prefix: string): { id: string; serial: number } {
    this.state.serial += 1;
    const serial = this.state.serial;
    let tag = '';
    for (let i = 0; i < 4; i++) tag += 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(this.random() * 32)];
    return { id: `${prefix}-${String(serial).padStart(4, '0')}-${tag}`, serial };
  }

  resetSave(seed: number): void {
    this.replaceSave(freshSave(seed));
  }

  /** Carry on from another save. The sound setting belongs to the device, so that one stays. */
  replaceSave(data: SaveData): void {
    data.settings = this.state.settings;
    this.state = data;
    this.mining.clear();
    this.restock();
    this.forge.restockOre();
    this.guild.open();
    this.commit();
  }

  // ---------------------------------------------------------------- queries

  stone(id: string | null | undefined): Stone | null {
    if (!id) return null;
    return this.state.stones[id] ?? null;
  }

  private sorted(filter: (s: Stone) => boolean): Stone[] {
    return Object.values(this.state.stones)
      .filter(filter)
      .sort((a, b) => a.serial - b.serial);
  }

  queue(view: WorkView): Stone[] {
    const stages = STAGES_FOR[view];
    const list = this.sorted(
      (s) =>
        s.owner === 'player' &&
        stages.includes(s.stage) &&
        (s.stage !== 'finished' || s.disposition === 'pending'),
    );
    // Work in progress first, then waiting stones, then (polish) pending finishes.
    return list.sort((a, b) => stages.indexOf(a.stage) - stages.indexOf(b.stage) || a.serial - b.serial);
  }

  /** Stone on the bench for a workshop view. */
  current(view: WorkView): Stone | null {
    const q = this.queue(view);
    const chosen = q.find((s) => s.id === this.state.active[view]);
    return chosen ?? q[0] ?? null;
  }

  setActive(view: ActiveKey, id: string | null): void {
    if (this.state.active[view] === id) return;
    this.state.active[view] = id;
    this.commit();
  }

  collection(): Stone[] {
    return this.sorted((s) => s.owner === 'player' && s.stage === 'finished' && s.disposition === 'kept');
  }

  pending(): Stone[] {
    return this.sorted((s) => s.owner === 'player' && s.stage === 'finished' && s.disposition === 'pending');
  }

  sellable(): Stone[] {
    return [...this.pending(), ...this.collection()];
  }

  stock(): Stone[] {
    return this.sorted((s) => s.owner === 'merchant');
  }

  score(stone: Stone): number {
    return scoreOf(stone);
  }

  quote(stone: Stone): { sell: number; buy: number; score: number; grade: string } {
    const score = scoreOf(stone);
    return { sell: sellPrice(stone.species, score), buy: buyPrice(stone.species, score), score, grade: gradeOf(score) };
  }

  breakdown(stone: Stone) {
    return breakdownOf(stone);
  }

  /** Species stays secret until the first shell patch is gone. */
  speciesKnown(stone: Stone): boolean {
    return stone.origin === 'merchant' || stone.stage !== 'sealed';
  }

  capacityLeft(): number {
    return BALANCE.collection.capacity - this.collection().length;
  }

  depthMetres(): number {
    return Math.floor(this.state.stats.totalTaps * BALANCE.mining.metresPerTap);
  }

  // ---------------------------------------------------------------- mining

  /** Live taps that fill the meter with this pickaxe. */
  get fullMeterTaps(): number {
    return toolOf(this.state, 'pick');
  }

  /** The mining attempt right now. */
  miningNow(t: number) {
    return this.mining.snapshot(t, this.fullMeterTaps);
  }

  /** Dig somewhere else. An attempt that was under way is over. */
  digIn(shaft: Shaft): boolean {
    if (!this.guild.isOpen(shaft)) return false;
    if (this.state.shaft === shaft) return true;
    this.mining.clear();
    this.state.shaft = shaft;
    this.commit();
    return true;
  }

  /** One physical press on rock at monotonic time t. */
  mineTap(t: number): void {
    this.mining.tap(t);
    this.state.stats.totalTaps += 1;
    this.markDirty();
    this.emit();
  }

  cancelMining(): void {
    if (!this.mining.started) return;
    this.mining.clear();
    this.flush();
    this.emit();
  }

  extract(t: number): ExtractResult {
    const check = this.mining.canExtract(t);
    if (!check.ok) {
      const message =
        check.reason === 'not-started'
          ? 'Tap the wall to start digging.'
          : check.reason === 'too-early'
            ? 'Keep tapping. Extract unlocks after 10 seconds.'
            : 'No taps in the last 10 seconds. Tap the wall first.';
      return { ok: false, reason: check.reason, message };
    }
    const live = check.live;
    // The window is cleared before anything else so no tap can earn a second stone.
    this.mining.clear();
    const stone = this.dig(live);
    const luck = toolOf(this.state, 'powder');
    const second = luck > 0 && this.random() < luck ? this.dig(live) : null;
    if (!this.state.active.smash || !this.stone(this.state.active.smash)) this.state.active.smash = stone.id;
    this.guild.fill();
    this.commit();
    return { ok: true, stone, live, second };
  }

  /** A sealed stone out of the shaft that is being worked. */
  private dig(live: number): Stone {
    const { id, serial } = this.newId('FF');
    const species: Species = pickWeighted(() => this.random(), SPECIES, ODDS[this.state.shaft]);
    const stone: Stone = {
      id,
      serial,
      seed: Math.floor(this.random() * 2 ** 31),
      species,
      origin: 'mined',
      owner: 'player',
      stage: 'sealed',
      createdAt: this.clock.wall(),
      miningTaps: live,
      maxScore: ceilingFromTaps(live, this.fullMeterTaps),
      damage: [],
      shell: { variant: Math.floor(this.random() * SHELL_VARIANTS), removed: [] },
      cut: { shape: null, facets: [] },
      polish: newPolish(),
      disposition: null,
      listedAt: null,
      boughtFor: null,
    };
    this.state.stones[id] = stone;
    this.state.stats.extracted += 1;
    return stone;
  }

  // ---------------------------------------------------------------- smash

  private addDamage(stone: Stone, stage: DamageStage, amount: number, note: string): void {
    stone.damage.push({ stage, amount, note, at: this.clock.wall() });
  }

  strike(id: string, x: number, y: number): StrikeResult {
    const stone = this.stone(id);
    if (!stone || stone.owner !== 'player') return { ok: false, reason: 'missing', message: 'That stone is not on the bench.' };
    if (stone.stage !== 'sealed' && stone.stage !== 'opening')
      return { ok: false, reason: 'done', message: 'This shell is already open.' };
    const layout = buildShell(stone.seed, stone.shell.variant);
    const removed = new Set(stone.shell.removed);
    // Classify from the state before the blow lands.
    const target = classify(layout, gemMask(stone.species), removed, x, y);
    let damage = 0;
    if (target.kind === 'rock') {
      stone.shell.removed.push(target.patch);
      stone.stage = stone.shell.removed.length >= layout.count ? 'rough' : 'opening';
      if (stone.stage === 'rough') this.state.active.cut = this.state.active.cut ?? stone.id;
    } else if (target.kind === 'gem') {
      damage = toolOf(this.state, 'chisel');
      this.addDamage(stone, 'smash', damage, `Gem hit −${damage}`);
    } else {
      return { ok: true, target, damage: 0, finished: false, stone };
    }
    this.commit();
    return { ok: true, target, damage, finished: stone.stage === 'rough', stone };
  }

  // ---------------------------------------------------------------- cut

  chooseShape(id: string, shape: Shape): { ok: boolean; message: string } {
    const stone = this.stone(id);
    if (!stone || stone.owner !== 'player') return { ok: false, message: 'No gem on the bench.' };
    if (!SHAPES.includes(shape)) return { ok: false, message: 'Unknown shape.' };
    if (stone.stage !== 'rough' || stone.cut.facets.length > 0)
      return { ok: false, message: 'The shape is locked after the first facet.' };
    if (stone.cut.shape === shape) return { ok: true, message: '' };
    stone.cut.shape = shape;
    this.commit();
    return { ok: true, message: '' };
  }

  zoneFor(stone: Stone) {
    return facetZone(stone.seed, stone.cut.facets.length, toolOf(this.state, 'wheel'));
  }

  commitFacet(id: string, step: number): FacetCommit {
    const stone = this.stone(id);
    if (!stone || stone.owner !== 'player') return { ok: false, reason: 'missing', message: 'No gem on the bench.' };
    if (stone.stage !== 'rough' && stone.stage !== 'cutting')
      return { ok: false, reason: 'stage', message: 'This gem is not ready for cutting.' };
    const shape = stone.cut.shape;
    if (!shape) return { ok: false, reason: 'shape', message: 'Pick a shape first.' };
    const n = SHAPE_INFO[shape].facets;
    const i = stone.cut.facets.length;
    if (i >= n) return { ok: false, reason: 'done', message: 'Every facet is cut.' };
    const s = Math.max(0, Math.min(BALANCE.cut.steps - 1, Math.floor(step)));
    const facet = facetOutcome(i, s, this.zoneFor(stone));
    stone.cut.facets.push(facet);
    const grade = facetGrade(facet);
    const cost = facetPenalty(grade);
    if (cost > 0) this.addDamage(stone, 'cut', cost, `${grade === 'rough' ? 'Rough' : 'Okay'} facet −${cost}`);
    stone.stage = stone.cut.facets.length >= n ? 'cut' : 'cutting';
    if (stone.stage === 'cut') this.state.active.polish = this.state.active.polish ?? stone.id;
    this.commit();
    return { ok: true, facet, finished: stone.stage === 'cut', stone };
  }

  // ---------------------------------------------------------------- polish

  selectPad(id: string, idx: number): PadOutcome {
    const stone = this.stone(id);
    if (!stone || stone.owner !== 'player' || (stone.stage !== 'cut' && stone.stage !== 'polishing'))
      return { kind: 'locked' };
    const out = padOutcome(stone.polish, idx);
    if (out.kind === 'advance') {
      stone.polish.pad = idx;
      stone.polish.progress = 0;
      stone.polish.coverage = '';
      stone.stage = 'polishing';
      this.commit();
    } else if (out.kind === 'regress') {
      const p = stone.polish;
      p.regressions += 1;
      p.pad = 0;
      p.passes = 0;
      p.progress = 0;
      p.coverage = '';
      stone.stage = 'polishing';
      this.addDamage(stone, 'polish', out.penalty, `Back to coarse grit −${out.penalty}`);
      this.commit();
    }
    return out;
  }

  /**
   * Add rubbed distance (gem widths, already filtered by RubTracker) to the active
   * pass. Sample points mark visual coverage. A finished gem goes in the logbook.
   */
  rub(id: string, widths: number, samples: readonly Pt[] = []): RubResult {
    const none: RubResult = { progressed: false, passDone: false, finished: false, logged: null };
    const stone = this.stone(id);
    if (!stone || stone.owner !== 'player' || (stone.stage !== 'cut' && stone.stage !== 'polishing')) return none;
    const p = stone.polish;
    if (!canRub(p) || !(widths > 0)) return none;
    if (samples.length) {
      const bits = decodeCoverage(p.coverage);
      const mask = finishedMask(stone.cut.shape ?? 'octagon', stone.cut.facets);
      for (const s of samples) stampCoverage(bits, mask, s.x, s.y, BALANCE.polish.brushRadius);
      p.coverage = encodeCoverage(bits);
    }
    stone.stage = 'polishing';
    p.progress += Math.min(widths, BALANCE.polish.maxSegment) * toolOf(this.state, 'paste');
    if (p.progress + 1e-9 >= BALANCE.polish.passWidths) {
      p.passes += 1;
      p.progress = 0;
      p.coverage = '';
      let logged: RubResult['logged'] = null;
      if (isComplete(p)) {
        stone.stage = 'finished';
        stone.disposition = 'pending';
        logged = logGem(this.state.logbook, stone);
      }
      this.commit();
      return { progressed: true, passDone: true, finished: stone.stage === 'finished', logged };
    }
    this.markDirty();
    this.emit();
    return { ...none, progressed: true };
  }

  // ---------------------------------------------------------------- trade

  keep(id: string): TradeResult {
    const stone = this.stone(id);
    if (!stone || stone.owner !== 'player' || stone.stage !== 'finished' || stone.disposition !== 'pending')
      return { ok: false, reason: 'not-pending', message: 'Nothing waiting to be kept.' };
    if (this.capacityLeft() <= 0)
      return { ok: false, reason: 'full', message: 'Collection is full. Sell something first.' };
    stone.disposition = 'kept';
    this.state.active.collection = stone.id;
    this.commit();
    return { ok: true, coins: 0, stone };
  }

  sell(id: string): TradeResult {
    const stone = this.stone(id);
    if (!stone || stone.owner !== 'player')
      return { ok: false, reason: 'not-owned', message: 'You do not own that gem.' };
    if (stone.disposition === 'set') return { ok: false, reason: 'set', message: 'That gem is set. Sell the piece it is in.' };
    if (stone.stage !== 'finished' || (stone.disposition !== 'pending' && stone.disposition !== 'kept'))
      return { ok: false, reason: 'unfinished', message: 'Only finished gems can be sold.' };
    const coins = sellPrice(stone.species, scoreOf(stone));
    // Item and coins move together, once.
    stone.owner = 'merchant';
    stone.disposition = null;
    stone.listedAt = this.clock.wall();
    stone.boughtFor = null;
    stone.resold = true;
    this.state.coins += coins;
    this.state.stats.sold += 1;
    this.log('sell', stone.id, coins);
    this.restock(BALANCE.market.turnover);
    this.commit();
    return { ok: true, coins, stone };
  }

  buy(id: string): TradeResult {
    const stone = this.stone(id);
    if (!stone || stone.owner !== 'merchant')
      return { ok: false, reason: 'not-listed', message: 'The merchant no longer has that gem.' };
    const price = buyPrice(stone.species, scoreOf(stone));
    if (this.state.coins < price)
      return { ok: false, reason: 'funds', message: `Not enough coins: need ${price}, have ${this.state.coins}.` };
    if (this.capacityLeft() <= 0)
      return { ok: false, reason: 'full', message: 'Collection is full. Sell something first.' };
    this.state.coins -= price;
    stone.owner = 'player';
    stone.disposition = 'kept';
    stone.listedAt = null;
    stone.boughtFor = price;
    this.state.stats.bought += 1;
    this.state.active.collection = stone.id;
    this.log('buy', stone.id, -price);
    this.restock();
    this.commit();
    return { ok: true, coins: -price, stone };
  }

  private log(kind: 'sell' | 'buy', stoneId: string, coins: number): void {
    this.state.ledger.push({ kind, stoneId, coins, balance: this.state.coins, at: this.clock.wall() });
    if (this.state.ledger.length > 50) this.state.ledger.splice(0, this.state.ledger.length - 50);
  }

  /**
   * Fill the merchant's shelf with gems of their own. The last few the player sold lie next to
   * them, so they never take the place of new ones. `turnover` of the oldest make way first.
   */
  restock(turnover = 0): void {
    const { stock, buyBack, merchantScoreMin, merchantScoreMax } = BALANCE.market;
    const shelf = this.stock().sort((a, b) => (a.listedAt ?? 0) - (b.listedAt ?? 0) || a.serial - b.serial);
    // a mined gem can only have come from the player, also in saves that do not say so
    const own = (s: Stone) => s.resold === true || s.origin === 'mined';
    const sold = shelf.filter(own);
    const wares = shelf.filter((s) => !own(s));
    for (const s of [...sold.slice(0, Math.max(0, sold.length - buyBack)), ...wares.splice(0, turnover)]) delete this.state.stones[s.id];
    for (let have = wares.length; have < stock; have++) {
      const { id, serial } = this.newId('MK');
      const species = pickWeighted(() => this.random(), SPECIES, BALANCE.rarity);
      const shape = pick(() => this.random(), SHAPES);
      const score = merchantScoreMin + Math.floor(this.random() * (merchantScoreMax - merchantScoreMin + 1));
      const n = SHAPE_INFO[shape].facets;
      const facets: FacetResult[] = Array.from({ length: n }, (_, edge) => ({
        edge,
        step: -1,
        zoneStart: -1,
        zoneEnd: -1,
        green: true,
        okay: false,
        tilt: 0,
        depth: 0,
      }));
      this.state.stones[id] = {
        id,
        serial,
        seed: Math.floor(this.random() * 2 ** 31),
        species,
        origin: 'merchant',
        owner: 'merchant',
        stage: 'finished',
        createdAt: this.clock.wall(),
        miningTaps: null,
        maxScore: score,
        damage: [],
        shell: { variant: 0, removed: [] },
        cut: { shape, facets },
        polish: { pad: 2, passes: 3, progress: 0, regressions: 0, coverage: '' },
        disposition: null,
        listedAt: this.clock.wall(),
        boughtFor: null,
      };
    }
  }

  setSound(on: boolean): void {
    this.state.settings.sound = on;
    this.commit();
  }
}
