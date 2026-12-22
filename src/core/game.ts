import { BALANCE } from './balance';
import { MiningWindow } from './mining';
import { mulberryStep, pick, pickWeighted } from './rng';
import { breakdownOf, ceilingFromTaps, gradeOf, scoreOf } from './score';
import { buildShell, classify, gemMask, SHELL_VARIANTS, type StrikeTarget } from './shell';
import { facetGrade, facetOutcome, facetPenalty, facetZone, finishedMask, SHAPE_INFO } from './cut';
import { canRub, decodeCoverage, encodeCoverage, isComplete, newPolish, padOutcome, stampCoverage, type PadOutcome, type Pt } from './polish';
import { buyPrice, sellPrice } from './market';
import { Forge } from './forge';
import { freshSave, loadSave, SAVE_KEY, writeSave, type StorageLike } from './save';
import { SHAPES, SPECIES, type ActiveKey, type DamageStage, type FacetResult, type SaveData, type Shape, type Species, type Stone } from './types';

export interface Clock {
  /** Monotonic milliseconds (performance.now / event.timeStamp). */
  now(): number;
  /** Wall-clock epoch milliseconds, for records only. */
  wall(): number;
}

export interface GameOptions {
  storage: StorageLike;
  clock: Clock;
  /** Seed for a brand-new save. Ignored when a save exists. */
  seed?: number;
}

export type WorkView = 'smash' | 'cut' | 'polish';

export type Fail<R extends string = string> = { ok: false; reason: R; message: string };

export type ExtractResult = { ok: true; stone: Stone; live: number } | Fail<'not-started' | 'too-early' | 'empty'>;

export type StrikeResult =
  | { ok: true; target: StrikeTarget; damage: number; finished: boolean; stone: Stone }
  | Fail<'missing' | 'done'>;

export type FacetCommit = { ok: true; facet: FacetResult; finished: boolean; stone: Stone } | Fail;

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
  readonly clock: Clock;
  /** Ore, metal and jewellery. */
  readonly forge: Forge;
  private listeners = new Set<() => void>();
  private dirty = false;
  saves = 0;

  constructor(opts: GameOptions) {
    this.storage = opts.storage;
    this.clock = opts.clock;
    const loaded = loadSave(opts.storage, opts.seed ?? 1);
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
    });
    this.restock();
    this.forge.restockOre();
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
    this.dirty = false;
    if (writeSave(this.storage, this.state)) this.saves++;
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
    this.storage.removeItem(SAVE_KEY);
    this.state = freshSave(seed);
    this.mining.clear();
    this.restock();
    this.forge.restockOre();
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
    const { id, serial } = this.newId('FF');
    const species: Species = pickWeighted(() => this.random(), SPECIES, BALANCE.rarity);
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
      maxScore: ceilingFromTaps(live),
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
    if (!this.state.active.smash || !this.stone(this.state.active.smash)) this.state.active.smash = id;
    this.commit();
    return { ok: true, stone, live };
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
      damage = BALANCE.smash.gemHitPenalty;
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
    return facetZone(stone.seed, stone.cut.facets.length);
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
    const facet = facetOutcome(i, s, facetZone(stone.seed, i));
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
   * pass. Sample points mark visual coverage.
   */
  rub(id: string, widths: number, samples: readonly Pt[] = []): { progressed: boolean; passDone: boolean; finished: boolean } {
    const none = { progressed: false, passDone: false, finished: false };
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
    p.progress += Math.min(widths, BALANCE.polish.maxSegment);
    if (p.progress + 1e-9 >= BALANCE.polish.passWidths) {
      p.passes += 1;
      p.progress = 0;
      p.coverage = '';
      if (isComplete(p)) {
        stone.stage = 'finished';
        stone.disposition = 'pending';
      }
      this.commit();
      return { progressed: true, passDone: true, finished: stone.stage === 'finished' };
    }
    this.markDirty();
    this.emit();
    return { progressed: true, passDone: false, finished: false };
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
    this.state.coins += coins;
    this.state.stats.sold += 1;
    this.log('sell', stone.id, coins);
    this.trimStock(stone.id);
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

  /** Keep a small merchant stock of finished gems. */
  restock(): void {
    const { stockMin, merchantScoreMin, merchantScoreMax } = BALANCE.market;
    let have = this.stock().length;
    while (have < stockMin + 2) {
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
      have++;
    }
  }

  /** Merchant shelf space is limited: oldest listings leave first (never the one just sold). */
  private trimStock(keepId: string): void {
    const stock = this.stock().filter((s) => s.id !== keepId);
    const over = stock.length + 1 - BALANCE.market.stockMax;
    if (over <= 0) return;
    stock
      .sort((a, b) => (a.listedAt ?? 0) - (b.listedAt ?? 0) || a.serial - b.serial)
      .slice(0, over)
      .forEach((s) => delete this.state.stones[s.id]);
  }

  setSound(on: boolean): void {
    this.state.settings.sound = on;
    this.commit();
  }
}
