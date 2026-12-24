import { finishedMask, gemWidthPx } from '../../core/cut';
import { countLogged, LOGBOOK_SIZE } from '../../core/logbook';
import { toNativeF } from '../../core/masks';
import { canRub, isComplete, PADS, passProgressOf, regressionPenalty, RubTracker, shineOf } from '../../core/polish';
import type { Stone } from '../../core/types';
import { artScale, artStep, type App, type Layout, type View } from '../app';
import { assetUrl, ctx2d } from '../assets';
import { deliverTo, settingNote, wantedText } from '../deliver';
import { blit, renderPolish, stoneIcon } from '../art';
import { clear, fmt, h, replay, setText, withNums } from '../dom';
import { play } from '../sound';
import { TipCard } from '../tip';
import { Bar, button, coin, gradeClass, label, panel, ScoreLine } from '../widgets';
import { shapeName, speciesName, stoneName } from './names';

export class PolishView implements View {
  readonly id = 'polish' as const;
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private felt: HTMLImageElement;
  private padCursor: HTMLImageElement;
  private wrap: HTMLElement;
  private tip: TipCard;
  private pads = h('div', { class: 'pads' });
  private padNote = h('p', { class: 'pad-note' });
  private passBar = new Bar('green', 'pass-bar');
  private shineBar = new Bar('gold', 'shine-bar');
  private passText = h('span', { class: 'num' });
  private shineText = h('span', { class: 'num' });
  private passLabel = label('Pass');
  private name = h('div', { class: 'stone-name' });
  private sub = h('div', { class: 'stone-sub' });
  private icon = h('div', { class: 'side-icon' });
  private scoreLine = new ScoreLine();
  private value = h('div', { class: 'value-line' });
  private finish = h('div', { class: 'finish-panel panel', hidden: true });
  private queueRow = h('div', { class: 'queue-icons' });
  private empty = h('div', { class: 'empty-state panel', hidden: true });
  private bench: HTMLElement;
  private side: HTMLElement;
  private progress: HTMLElement;
  private progRows = h('div', { class: 'prog-rows' });
  private sideStone = h('div', { class: 'side-stone' });
  private hint = h('p', { class: 'hint outlined' });
  private tracker: RubTracker | null = null;
  private trackerKey = '';
  private pointer: number | null = null;
  private trail: { x: number; y: number; t: number }[] = [];
  private scale = 10;
  /** The gem on the felt: another one is put down with a little thud. */
  private onFelt: string | null = null;
  private lastKey = '';
  private dirty = true;
  private lastNag = 0;
  private flashT0 = -1;
  private decided = false;
  private mobile = false;

  constructor(private app: App) {
    this.canvas = h('canvas', { class: 'polish-canvas', 'aria-label': 'Gem on the felt: rub to polish' });
    this.canvas.width = 32;
    this.canvas.height = 32;
    this.ctx = ctx2d(this.canvas);
    this.felt = h('img', { class: 'felt', src: assetUrl('felt'), alt: '' });
    this.padCursor = h('img', { class: 'pad-cursor', src: assetUrl('pad_400'), alt: '', hidden: true });
    this.tip = new TipCard(app, 'polish', 'Rub to polish', 'Rub the gem back and forth or in circles. Taps do nothing.');
    this.wrap = h('div', { class: 'polish-wrap' }, this.felt, this.canvas, this.padCursor);
    this.progress = panel('polish-progress', this.progRows);
    this.progRows.append(
      h('div', { class: 'prog-row' }, this.passLabel, this.passBar.el, this.passText),
      h('div', { class: 'prog-row' }, label('Shine'), this.shineBar.el, this.shineText),
    );
    this.bench = h('div', { class: 'polish-bench' }, this.wrap, this.progress);
    this.side = panel(
      'polish-side side',
      label('On the felt'),
      this.sideStone,
      this.scoreLine.el,
      this.value,
      h('div', { class: 'divider' }),
      label('Abrasive pads'),
      this.pads,
      this.padNote,
      h('div', { class: 'divider' }),
      this.queueRow,
    );
    this.sideStone.append(this.icon, h('div', null, this.name, this.sub));
    this.el = h('section', { class: 'view view-polish' }, this.bench, this.side, this.finish, this.empty, this.hint);
  }

  private stone(): Stone | null {
    return this.app.game.current('polish');
  }

  mount(signal: AbortSignal): void {
    const w = this.wrap;
    w.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    w.addEventListener('pointermove', (e) => this.onMove(e), { signal });
    w.addEventListener('pointerup', (e) => this.onEnd(e.pointerId), { signal });
    w.addEventListener('pointercancel', (e) => this.onEnd(e.pointerId), { signal });
    w.addEventListener('lostpointercapture', (e) => this.onEnd(e.pointerId), { signal });
    w.addEventListener('pointerleave', () => {
      if (this.pointer === null) this.padCursor.hidden = true;
    }, { signal });
    w.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    this.pointer = null;
    this.trail = [];
    this.tip.mount();
    this.onFelt = null;
    this.dirty = true;
    this.decided = false;
  }

  unmount(): void {
    this.endStroke();
  }

  interrupt(): void {
    this.endStroke();
  }

  private endStroke(): void {
    this.pointer = null;
    this.tracker?.end();
    this.padCursor.hidden = true;
    this.app.game.flush();
  }

  layout(l: Layout): void {
    if (this.mobile !== l.mobile) this.lastKey = '';
    this.mobile = l.mobile;
    this.tip.place(l.mobile, this.el, this.wrap);
    // Phone: the progress bars join the side panel, whose note already says what to do
    // next, so the hint is left out and nothing covers the felt.
    this.hint.hidden = l.mobile;
    if (l.mobile) {
      this.side.insertBefore(this.progRows, this.scoreLine.el);
      this.progress.hidden = true;
    } else {
      this.progress.appendChild(this.progRows);
      this.progress.hidden = false;
    }
    const availW = l.artW - (l.mobile ? 8 : 460);
    const availH = l.stageH - (l.low ? 12 : l.mobile ? 360 : 150);
    // felt art is 80 px, shown at 4x (320) like the reference when it fits;
    // the gem frame is 32 px at `scale`
    this.applyFelt(Math.max(2, Math.min(4, artScale(Math.min(availW, availH) / 80, l.mobile))));
    this.dirty = true;
  }

  private feltScale = 4;

  shrink(): boolean {
    if (this.feltScale <= 2) return false;
    this.applyFelt(this.feltScale - artStep(this.mobile));
    return true;
  }

  private applyFelt(fs: number): void {
    this.feltScale = fs;
    this.scale = Math.max(4, Math.floor((80 * fs) / 32));
    this.felt.style.width = `${80 * fs}px`;
    this.felt.style.height = `${80 * fs}px`;
    this.wrap.style.width = `${80 * fs}px`;
    this.wrap.style.height = `${80 * fs}px`;
    this.canvas.style.width = `${32 * this.scale}px`;
    this.canvas.style.height = `${32 * this.scale}px`;
    const cs = Math.max(2, Math.round(fs * 0.75));
    this.padCursor.style.width = `${32 * cs}px`;
    this.padCursor.style.height = `${32 * cs}px`;
  }

  private ensureTracker(s: Stone): RubTracker {
    const shape = s.cut.shape ?? 'octagon';
    const key = `${s.id}:${s.cut.facets.length}`;
    if (!this.tracker || this.trackerKey !== key) {
      const mask = finishedMask(shape, s.cut.facets);
      // sub-pixel samples are tested against the displayed pixel grid
      this.tracker = new RubTracker(gemWidthPx(shape), (x, y) => {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        return xi >= 0 && yi >= 0 && xi < 32 && yi < 32 && mask[yi * 32 + xi]! > 0;
      });
      this.trackerKey = key;
    }
    return this.tracker;
  }

  private native(e: PointerEvent): { x: number; y: number } {
    return toNativeF(e.clientX, e.clientY, this.canvas.getBoundingClientRect(), 32, 32);
  }

  private onDown(e: PointerEvent): void {
    if (!e.isTrusted) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const s = this.stone();
    if (!s || isComplete(s.polish) || this.pointer !== null) return;
    e.preventDefault();
    this.pointer = e.pointerId;
    try {
      this.wrap.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.ensureTracker(s).start(this.native(e), e.timeStamp > 0 ? e.timeStamp : performance.now());
    this.moveCursor(e);
    this.app.tips.mark('polish');
  }

  private onMove(e: PointerEvent): void {
    this.moveCursor(e);
    if (this.pointer === null || e.pointerId !== this.pointer) return;
    const s = this.stone();
    if (!s) return;
    const tracker = this.ensureTracker(s);
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const list = events.length ? events : [e];
    let widths = 0;
    const samples: { x: number; y: number }[] = [];
    for (const ev of list) {
      const p = this.native(ev);
      const r = tracker.move(p, ev.timeStamp > 0 ? ev.timeStamp : performance.now());
      widths += r.widths;
      samples.push(...r.samples);
      if (r.samples.length) this.trail.push({ x: p.x, y: p.y, t: performance.now() });
    }
    if (this.trail.length > 24) this.trail.splice(0, this.trail.length - 24);
    if (widths <= 0) return;
    if (!canRub(s.polish)) {
      const now = performance.now();
      if (now - this.lastNag > 1500) {
        this.lastNag = now;
        const next = PADS[s.polish.pad + 1];
        this.app.toast(next ? `Pass done. Switch to ${next.grit} ${next.name}.` : 'Polish complete.', 'info');
      }
      return;
    }
    const before = s.polish.passes;
    const r = this.app.game.rub(s.id, widths, samples);
    if (r.passDone) {
      if (r.finished) {
        play('done');
        this.app.toast('Fully polished. Keep it or sell it.', 'good');
        const name = stoneName(s).toLowerCase();
        if (r.logged === 'new') this.app.toast(`New in your logbook: ${name} (${countLogged(this.app.game.state.logbook)} / ${LOGBOOK_SIZE}).`, 'good', 4000);
        else if (r.logged === 'better') this.app.toast(`Your best ${name} so far.`, 'good', 4000);
        this.endStroke();
      } else {
        play('pass');
        const next = PADS[before + 1]!;
        this.app.toast(`${PADS[before]!.grit} pass done. Select ${next.grit} ${next.name} next.`, 'good');
      }
    }
    this.dirty = true;
  }

  private onEnd(pointerId: number): void {
    if (pointerId !== this.pointer) return;
    this.endStroke();
  }

  private moveCursor(e: PointerEvent): void {
    const s = this.stone();
    if (!s || isComplete(s.polish)) {
      this.padCursor.hidden = true;
      return;
    }
    const r = this.wrap.getBoundingClientRect();
    const w = this.padCursor.getBoundingClientRect().width || 64;
    this.padCursor.hidden = false;
    this.padCursor.style.left = `${Math.round(e.clientX - r.left - w / 2)}px`;
    this.padCursor.style.top = `${Math.round(e.clientY - r.top - w * 0.55)}px`;
  }

  private selectPad(s: Stone, idx: number): void {
    const out = this.app.game.selectPad(s.id, idx);
    const pad = PADS[idx]!;
    switch (out.kind) {
      case 'blocked':
        play('blocked');
        this.app.toast(out.reason, 'info');
        break;
      case 'advance':
        play('pass');
        this.app.toast(`${pad.grit} ${pad.name} on. Finer grit, finer finish.`, 'good');
        break;
      case 'regress':
        play('reset');
        this.flashT0 = performance.now();
        this.app.toast(`Back to coarse: polish reset to dull 400. −${out.penalty}`, 'bad', 3600);
        break;
      default:
        break;
    }
    this.dirty = true;
  }

  render(): void {
    const g = this.app.game;
    const s = this.stone();
    this.empty.hidden = !!s;
    this.bench.hidden = !s;
    this.side.hidden = !s;
    if (!s) {
      this.finish.hidden = true;
      const cutQ = g.queue('cut').length;
      const key = `empty:${cutQ}`;
      if (key !== this.lastKey) {
        this.lastKey = key;
        clear(this.empty);
        this.empty.append(
          h('img', { src: assetUrl('i_sparkle'), class: 'sprite icon-4x', alt: '' }),
          h('h2', null, 'Nothing to polish'),
          h('p', null, cutQ ? `Finish cutting a gem first. ${cutQ} waiting at the cutting bench.` : 'Cut a gem first. Polishing turns a dull cut gem into a finished one.'),
          h('div', { class: 'btn-row' }, button(cutQ ? 'Go cut' : 'Go mine', { kind: 'gold', onClick: () => this.app.go(cutQ ? 'cut' : 'mine') })),
        );
      }
      this.tip.update(false);
      setText(this.hint, 'Nothing on the felt.');
      return;
    }
    if (s.id !== this.onFelt) {
      this.onFelt = s.id;
      replay(this.canvas, 'land');
    }
    const p = s.polish;
    const q = g.quote(s);
    const complete = isComplete(p);
    const key = `${s.id}:${p.pad}:${p.passes}:${p.regressions}:${s.stage}:${s.disposition}:${g.queue('polish').map((x) => x.id).join(',')}:${g.capacityLeft()}:${complete ? g.guild.ordersFor(s).map((o) => o.id).join() : ''}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.dirty = true;
      clear(this.icon);
      this.icon.appendChild(stoneIcon(s, 'sprite icon-2x'));
      setText(this.name, speciesName(s.species, true));
      setText(this.sub, `${shapeName(s.cut.shape)}, ${s.cut.facets.length} facets`);
      // pads
      clear(this.pads);
      PADS.forEach((pad, i) => {
        let state = '';
        let note = '';
        if (complete) {
          state = 'done';
          note = '✓';
        } else if (i === p.pad) {
          state = 'active';
          note = p.passes > p.pad ? '✓ done' : 'in use';
        } else if (i < p.pad) {
          state = 'coarser';
          note = this.mobile ? `⚠ −${regressionPenalty(p.regressions + 1)}` : `⚠ resets −${regressionPenalty(p.regressions + 1)}`;
        } else if (i === p.pad + 1 && p.passes > p.pad) {
          state = 'next';
          note = '▶ next';
        } else {
          state = 'locked';
          note = 'later';
        }
        const why =
          state === 'coarser'
            ? `Going back to ${pad.grit} resets all polish and costs ${regressionPenalty(p.regressions + 1)} points`
            : state === 'locked'
              ? 'Finish the current pass and the pads before it first'
              : `${pad.grit} ${pad.name}`;
        const b = h(
          'button',
          { class: `pad-btn ${state}`, type: 'button', title: why, 'aria-label': `${pad.grit} ${pad.name}: ${note}. ${why}`, 'aria-pressed': i === p.pad ? 'true' : 'false', disabled: complete },
          h('img', { src: assetUrl(`pad_${pad.grit}`), class: 'sprite pad-img', alt: '' }),
          h('span', { class: 'pad-grit num' }, String(pad.grit)),
          h('span', { class: 'pad-name' }, pad.name),
          h('span', { class: 'pad-note-s' }, note),
        );
        b.addEventListener('click', () => this.selectPad(s, i));
        this.pads.appendChild(b);
      });
      setText(
        this.padNote,
        complete
          ? 'Polish locked in.'
          : p.passes > p.pad
            ? `Pass done. Select ${PADS[p.pad + 1]!.grit} next. Higher number = finer grit.`
            : `Go 400 → 1000 → 3000. Higher number = finer grit. Going back resets the polish.`,
      );
      this.padCursor.src = assetUrl(`pad_${PADS[Math.min(2, p.pad)]!.grit}`);
      // queue
      clear(this.queueRow);
      const queue = g.queue('polish');
      if (queue.length > 1) {
        this.queueRow.append(label('Waiting'));
        for (const o of queue.slice(0, 6)) {
          const b = h('button', { class: `slot-btn ${o.id === s.id ? 'sel' : ''}`, type: 'button', title: stoneName(o), 'aria-label': stoneName(o) }, stoneIcon(o, 'sprite icon-1x'));
          b.addEventListener('click', () => {
            this.endStroke();
            g.setActive('polish', o.id);
          });
          this.queueRow.appendChild(b);
        }
        if (queue.length > 6) this.queueRow.append(h('span', { class: 'num' }, `+${queue.length - 6}`));
      }
      // finish panel
      clear(this.finish);
      if (complete) this.buildFinish(s);
    }
    this.finish.hidden = !complete;
    this.side.hidden = complete;
    this.scoreLine.set(q.score, s.maxScore);
    clear(this.value);
    this.value.append(label(complete ? 'Sells for' : 'Projected value'), coin(q.sell, 'value'));
    const pass = passProgressOf(p);
    setText(this.passLabel, complete ? 'Done' : `${PADS[p.pad]!.grit} pass`);
    this.passBar.set(pass);
    setText(this.passText, `${Math.floor(pass * 100)}%`);
    const shine = shineOf(p);
    this.shineBar.set(shine);
    setText(this.shineText, `${Math.floor(shine * 100)}%`);
    this.tip.update(!complete);
    setText(
      this.hint,
      complete
        ? 'Finished. Keep it in your collection or sell it now.'
        : p.passes > p.pad
          ? `Select the ${PADS[p.pad + 1]!.grit} pad to continue.`
          : 'Hold and rub over the gem to polish.',
    );
  }

  private buildFinish(s: Stone): void {
    const g = this.app.game;
    const bd = g.breakdown(s);
    const q = g.quote(s);
    const row = (name: string, v: string, cls = '') => h('div', { class: `bd-row ${cls}` }, h('span', null, name), h('span', { class: 'num' }, v));
    const keepBtn = button('Keep', { kind: 'gold' });
    const full = g.capacityLeft() <= 0;
    keepBtn.disabled = full;
    const order = g.guild.ordersFor(s)[0];
    const giveBtn = order ? button('Deliver', { kind: 'gold', cls: 'deliver' }) : null;
    // three buttons fill the row, and the value is right above them
    const sellBtn = button(order ? 'Sell' : `Sell ${fmt(q.sell)}`, {});
    const wanted = order ? wantedText(order) : settingNote(g.guild.settingsFor(s));
    const act = (fn: () => void) => () => {
      if (this.decided || !this.app.tradeReady()) return;
      this.decided = true;
      keepBtn.disabled = true;
      sellBtn.disabled = true;
      if (giveBtn) giveBtn.disabled = true;
      this.app.markTrade();
      fn();
      this.decided = false;
    };
    keepBtn.addEventListener(
      'click',
      act(() => {
        const r = g.keep(s.id);
        if (r.ok) {
          play('coin');
          this.app.toast(`${stoneName(s)} added to your collection.`, 'good');
        } else this.app.toast(r.message, 'bad');
      }),
    );
    sellBtn.addEventListener(
      'click',
      act(() => {
        const r = g.sell(s.id);
        if (r.ok) {
          play('coin');
          this.app.toast(`Sold ${stoneName(s)} for ${fmt(r.coins)}.`, 'good');
        } else this.app.toast(r.message, 'bad');
      }),
    );
    if (order) giveBtn!.addEventListener('click', act(() => deliverTo(this.app, order, s)));
    this.finish.append(
      h('div', { class: 'label' }, 'Finished gem'),
      h('div', { class: 'finish-title' }, `${speciesName(s.species, true)} · ${shapeName(s.cut.shape)}`, ' ', h('span', { class: gradeClass(bd.grade) }, bd.grade)),
      row('Mining ceiling', String(bd.ceiling)),
      row('Smash', bd.byStage.smash ? `−${bd.byStage.smash}` : '0', bd.byStage.smash ? 'bad' : ''),
      row('Cut', bd.byStage.cut ? `−${bd.byStage.cut}` : '0', bd.byStage.cut ? 'bad' : ''),
      row('Polish', bd.byStage.polish ? `−${bd.byStage.polish}` : '0', bd.byStage.polish ? 'bad' : ''),
      row('Final score', `${bd.final} / ${bd.ceiling}`, 'total'),
      h('div', { class: 'bd-row total' }, h('span', null, 'Value'), coin(q.sell)),
      full ? h('p', { class: 'warn' }, 'Collection full: sell something to keep this one.') : '',
      wanted ? h('p', { class: 'wanted' }, withNums(wanted)) : '',
      h('div', { class: `btn-row ${order ? 'three' : ''}` }, giveBtn, keepBtn, sellBtn),
    );
  }

  frame(now: number): void {
    const s = this.stone();
    if (!s) return;
    const complete = isComplete(s.polish);
    const trailLive = this.trail.length > 0;
    if (!this.dirty && !trailLive && !complete && !(this.flashT0 > 0 && now - this.flashT0 < 500)) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, 32, 32);
    blit(ctx, renderPolish(s, complete ? (now / 1400) % 1 : 0), 0, 0);
    if (this.flashT0 > 0 && now - this.flashT0 < 500) {
      ctx.globalAlpha = 0.45 * (1 - (now - this.flashT0) / 500);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = '#ff5060';
      ctx.fillRect(0, 0, 32, 32);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    // short teal trail
    this.trail = this.trail.filter((p) => now - p.t < 350);
    for (const p of this.trail) {
      ctx.globalAlpha = Math.max(0, 1 - (now - p.t) / 350);
      ctx.fillStyle = '#9cf0e4';
      ctx.fillRect(Math.floor(p.x), Math.floor(p.y), 1, 1);
    }
    ctx.globalAlpha = 1;
    this.dirty = false;
  }
}
