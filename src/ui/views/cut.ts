import { BALANCE } from '../../core/balance';
import { edgeDistance, facetGrade, facetPenalty, rotationFor, SHAPE_INFO, stepGrade, type FacetGrade, type Zone } from '../../core/cut';
import { HoldController } from '../../core/hold';
import { SHAPES, type FacetResult, type Shape, type Stone } from '../../core/types';
import { GEM_CENTER } from '../../generated/masks';
import { artScale, artStep, type App, type Layout, type View } from '../app';
import { assetUrl, ctx2d, img } from '../assets';
import { blit, renderPolish, renderWorkpiece, shapePreview } from '../art';
import { CutDialog } from '../cutDialog';
import { clear, h, setText } from '../dom';
import { play } from '../sound';
import { TipCard } from '../tip';
import { button, panel, ScoreLine } from '../widgets';
import { facetSummary, idTag, speciesName } from './names';

type Anim = { phase: 'result' | 'rotate'; t0: number; from: number; to: number; finished: boolean } | null;

/** Facet pip symbols: shape as well as colour tells them apart. */
const PIP: Record<FacetGrade, string> = { perfect: '✓', okay: '≈', rough: '✕' };
const PIP_CLASS: Record<FacetGrade, string> = { perfect: 'good', okay: 'okay', rough: 'bad' };

export class CutView implements View {
  readonly id = 'cut' as const;
  readonly el: HTMLElement;
  private work: HTMLCanvasElement;
  private wctx: CanvasRenderingContext2D;
  private workWrap: HTMLElement;
  private guide: HTMLElement;
  private bar: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private holdBtn: HTMLButtonElement;
  /** Never the touch target itself, and the button's node is never swapped mid-press. */
  private holdLabel = h('span', { class: 'hold-label' }, 'Hold to cut');
  private surface: HTMLElement;
  private facetText = h('span', { class: 'facet-text' });
  private facetPips = h('div', { class: 'facet-pips' });
  private shapeText = h('span', { class: 'shape-text' });
  /** Shows the chosen cut; opens the grid of all cuts. */
  private picker = h('button', { class: 'btn cut-choice', type: 'button', 'aria-haspopup': 'dialog' });
  private dialog = new CutDialog();
  /** Picker shown at the last layout: the workpiece gets the room back once it hides. */
  private pickerShown: boolean | null = null;
  private scoreLine = new ScoreLine();
  private lastText = h('div', { class: 'last-facet' });
  private done = h('div', { class: 'done-panel panel', hidden: true });
  private empty = h('div', { class: 'empty-state panel', hidden: true });
  private bench: HTMLElement;
  private hint = h('p', { class: 'hint outlined' });
  private tip: TipCard;
  private hold = new HoldController();
  private anim: Anim = null;
  private rotation = 0;
  private lastFacet: FacetResult | null = null;
  private resultZone: Zone | null = null;
  private flashT0 = -1;
  private finishedId: string | null = null;
  private stoneId: string | null = null;
  private wW = 44;
  private wH = 32;
  private ox = 6;
  private oy = 0;
  private wScale = 10;
  private mobile = false;
  private cellW = 5;
  private dirty = true;
  private lastKey = '';

  constructor(private app: App) {
    this.work = h('canvas', { class: 'work-canvas', 'aria-label': 'Workpiece' });
    this.wctx = ctx2d(this.work);
    this.guide = h('div', { class: 'cut-guide' }, h('span', { class: 'guide-label outlined' }, 'Cut line'));
    this.tip = new TipCard(
      app,
      'cut',
      'Hold the button',
      'The marker sweeps while you hold. Let go on green.',
    );
    this.workWrap = h('div', { class: 'work-wrap' }, this.work, this.guide);
    this.bar = h('canvas', { class: 'cut-bar' });
    this.bctx = ctx2d(this.bar);
    this.holdBtn = h('button', { class: 'btn btn-gold hold-btn', type: 'button' }, this.holdLabel);
    this.surface = h('div', { class: 'hold-surface' }, this.bar, this.holdBtn);
    const facetPanel = panel('facet-panel', h('div', { class: 'facet-row' }, this.facetText, this.facetPips), this.shapeText);
    this.bench = h(
      'div',
      { class: 'cut-bench' },
      facetPanel,
      this.picker,
      this.workWrap,
      this.surface,
      panel('cut-info', this.scoreLine.el, this.lastText),
    );
    this.picker.addEventListener('click', () => this.openPicker());
    this.el = h('section', { class: 'view view-cut' }, this.bench, this.done, this.empty, this.hint, this.dialog.el);
  }

  private stone(): Stone | null {
    const g = this.app.game;
    if (this.finishedId) {
      const s = g.stone(this.finishedId);
      if (s && s.owner === 'player' && s.stage === 'cut') return s;
      this.finishedId = null;
    }
    return g.current('cut');
  }

  mount(signal: AbortSignal): void {
    const s = this.surface;
    s.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    // The release counts wherever it lands, so it is heard on the window. Relying on
    // pointer capture here broke holds that started on the button on some phones.
    window.addEventListener('pointerup', (e) => this.onUp(e.pointerId, e.timeStamp), { signal, capture: true });
    window.addEventListener('pointercancel', (e) => this.onCancel(e.pointerId), { signal, capture: true });
    // Without this a phone treats the hold as its own long press (text selection,
    // callout, vibration) and takes the finger away from the button.
    s.addEventListener('touchstart', (e) => e.cancelable && e.preventDefault(), { signal, passive: false });
    s.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    this.holdBtn.addEventListener(
      'keydown',
      (e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          this.start(-1, performance.now());
        }
      },
      { signal },
    );
    this.holdBtn.addEventListener(
      'keyup',
      (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          this.onUp(-1, performance.now());
        }
      },
      { signal },
    );
    this.tip.mount();
    this.resetBench();
  }

  /** Nothing held, nothing animating: ready for whichever stone is up. */
  private resetBench(): void {
    this.hold.reset();
    this.holdBtn.classList.remove('held');
    this.anim = null;
    this.lastFacet = null;
    this.flashT0 = -1;
    this.finishedId = null;
    this.lastKey = '';
    this.syncRotation();
    this.dirty = true;
  }

  unmount(): void {
    // An uncommitted hold is dropped; a committed facet is already saved.
    this.resetBench();
    this.dialog.close();
  }

  interrupt(): void {
    if (!this.hold.cancel()) return;
    this.holdBtn.classList.remove('held');
    this.render();
    this.app.toast('Cut cancelled. Nothing was cut.', 'info');
  }

  layout(l: Layout): void {
    this.pickerShown = !this.picker.hidden;
    this.mobile = l.mobile;
    this.tip.place(l.mobile, this.el, this.workWrap);
    this.wW = l.mobile ? 36 : 44;
    this.wH = 32;
    this.ox = (this.wW - 32) / 2;
    this.oy = 0;
    this.work.width = this.wW;
    this.work.height = this.wH;
    this.wctx = ctx2d(this.work);
    const availW = l.stageW - (l.mobile ? 8 : 80);
    const availH = l.stageH - (l.mobile ? 330 : 330);
    this.applyScale(Math.max(3, Math.min(14, artScale(Math.min(availW / this.wW, availH / this.wH), l.mobile))));
    this.cellW = l.mobile || l.stageW < 760 ? 3 : 5;
    const steps = BALANCE.cut.steps;
    this.bar.width = steps * this.cellW + 4;
    this.bar.height = 18;
    this.bctx = ctx2d(this.bar);
    const bs = Math.max(2, Math.min(4, Math.floor((l.stageW - 12) / this.bar.width)));
    this.bar.style.width = `${this.bar.width * bs}px`;
    this.bar.style.height = `${this.bar.height * bs}px`;
    this.dirty = true;
    this.placeGuide();
  }

  private applyScale(s: number): void {
    this.wScale = s;
    this.work.style.width = `${this.wW * s}px`;
    this.work.style.height = `${this.wH * s}px`;
    this.placeGuide();
  }

  shrink(): boolean {
    if (this.wScale <= 3) return false;
    if (!this.mobile) {
      // the workpiece sits beside the picker and score: once it is no taller than
      // they are, a smaller workpiece no longer makes the bench any shorter
      const side = this.picker.getBoundingClientRect().height + this.bench.querySelector('.cut-info')!.getBoundingClientRect().height;
      if (this.work.getBoundingClientRect().height <= side) return false;
    }
    this.applyScale(this.wScale - artStep(this.mobile));
    return true;
  }

  private placeGuide(): void {
    const s = this.stone();
    const shape = s?.cut.shape;
    if (!s || !shape || s.stage === 'cut') {
      this.guide.hidden = true;
      return;
    }
    // first kept row of the upcoming cut (rotated to the top), in canvas pixels
    const row = Math.ceil(this.oy + GEM_CENTER.y - edgeDistance(shape, s.cut.facets.length));
    this.guide.hidden = false;
    this.guide.style.top = `${row * this.wScale}px`;
  }

  /** Marker step of the hold in progress (what the bar shows), or null. */
  get liveStep(): number | null {
    return this.hold.stepNow(performance.now());
  }

  private canCut(s: Stone | null): boolean {
    return !!s && !!s.cut.shape && (s.stage === 'rough' || s.stage === 'cutting');
  }

  private onDown(e: PointerEvent): void {
    if (!e.isTrusted) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.start(e.pointerId, e.timeStamp > 0 ? e.timeStamp : performance.now())) {
      e.preventDefault();
      // a finger always reports back to the page; a mouse let go outside the window needs capture
      if (e.pointerType !== 'mouse') return;
      try {
        this.surface.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
    }
  }

  private start(pointerId: number, t: number): boolean {
    const s = this.stone();
    if (!s || !this.canCut(s)) {
      if (s && !s.cut.shape) {
        this.app.toast('Choose a cut first.', 'info');
        play('blocked');
      }
      return false;
    }
    if (this.anim) return false;
    if (!this.hold.down(pointerId, t)) return false;
    this.stoneId = s.id;
    this.app.tips.mark('cut');
    this.holdBtn.classList.add('held');
    setText(this.holdLabel, 'Release on green');
    return true;
  }

  private onUp(pointerId: number, ts: number): void {
    const t = ts > 0 ? ts : performance.now();
    const step = this.hold.up(pointerId, t);
    if (step === null) return;
    this.holdBtn.classList.remove('held');
    const s = this.app.game.stone(this.stoneId);
    if (!s) {
      this.hold.reset();
      return;
    }
    const zone = this.app.game.zoneFor(s);
    const r = this.app.game.commitFacet(s.id, step);
    if (!r.ok) {
      this.hold.reset();
      this.app.toast(r.message, 'bad');
      return;
    }
    const now = performance.now();
    this.lastFacet = r.facet;
    this.resultZone = zone;
    this.flashT0 = now;
    const grade = facetGrade(r.facet);
    play(grade === 'perfect' ? 'green' : grade === 'okay' ? 'okay' : 'red');
    const box = this.work.getBoundingClientRect();
    this.app.pop(
      grade === 'perfect' ? '✓ Perfect facet' : `${PIP[grade]} ${grade === 'okay' ? 'Okay' : 'Rough'} facet −${facetPenalty(grade)}`,
      box.left + box.width / 2,
      box.top + box.height * 0.2,
      grade === 'perfect' ? 'good' : grade === 'okay' ? 'okay' : 'bad',
    );
    const shape = r.stone.cut.shape!;
    const n = r.stone.cut.facets.length;
    const from = this.rotation;
    const to = r.finished ? 0 : rotationFor(shape, n);
    this.anim = { phase: 'result', t0: now, from, to, finished: r.finished };
    if (r.finished) {
      // commitFacet() already re-rendered without this gem; show it again
      this.finishedId = r.stone.id;
      this.lastKey = '';
      this.render();
    }
    this.dirty = true;
  }

  private onCancel(pointerId: number): void {
    if (this.hold.phase === 'holding' && this.hold.activePointer === pointerId) {
      this.hold.cancel();
      this.holdBtn.classList.remove('held');
      this.render();
    }
  }

  private syncRotation(): void {
    const s = this.stone();
    if (!s || !s.cut.shape || s.stage === 'cut') this.rotation = 0;
    else this.rotation = rotationFor(s.cut.shape, s.cut.facets.length);
  }

  render(): void {
    const g = this.app.game;
    const s = this.stone();
    this.empty.hidden = !!s;
    this.bench.hidden = !s;
    if (!s) {
      this.done.hidden = true;
      const sealed = g.queue('smash').length;
      const key = `empty:${sealed}`;
      if (key !== this.lastKey) {
        this.lastKey = key;
        clear(this.empty);
        this.empty.append(
          h('img', { src: assetUrl('i_cut'), class: 'sprite icon-4x', alt: '' }),
          h('h2', null, 'No rough gems'),
          h('p', null, sealed ? `Smash a geode to free its gem. You have ${sealed} waiting.` : 'Mine a stone, then smash it open to get a rough gem.'),
          h('div', { class: 'btn-row' }, sealed ? button('Go smash', { kind: 'gold', onClick: () => this.app.go('smash') }) : button('Go mine', { kind: 'gold', onClick: () => this.app.go('mine') })),
        );
      }
      this.tip.update(false);
      setText(this.hint, 'Nothing to cut yet.');
      return;
    }
    const shape = s.cut.shape;
    const n = shape ? SHAPE_INFO[shape].facets : 0;
    const locked = s.cut.facets.length > 0;
    const finished = s.stage === 'cut';
    const key = `${s.id}:${shape}:${s.cut.facets.length}:${finished}:${g.queue('cut').length}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.dirty = true;
      if (!this.anim) this.syncRotation();
      this.placeGuide();
      // facet counter
      setText(this.facetText, shape ? `Facet ${Math.min(n, s.cut.facets.length + (finished ? 0 : 1))} / ${n}` : 'Choose a cut');
      clear(this.facetPips);
      for (let i = 0; i < n; i++) {
        const f = s.cut.facets[i];
        const fg = f ? facetGrade(f) : null;
        const cls = fg ? `pip ${PIP_CLASS[fg]}` : i === s.cut.facets.length ? 'pip current' : 'pip';
        this.facetPips.appendChild(h('span', { class: cls, title: fg ?? '' }, fg ? PIP[fg] : ''));
      }
      clear(this.shapeText);
      this.shapeText.append(`${speciesName(s.species, true)} · ${shape && locked ? `${SHAPE_INFO[shape].label} · ` : ''}`, idTag(s.id));
      // the chosen cut, or an invitation to pick one
      this.picker.hidden = locked;
      this.picker.classList.toggle('btn-gold', !shape);
      this.picker.classList.toggle('btn-dark', !!shape);
      if (!locked) {
        clear(this.picker);
        if (shape) {
          const info = SHAPE_INFO[shape];
          this.picker.append(
            shapePreview(s.species, shape, 'sprite choice-icon'),
            h('span', { class: 'choice-text' }, h('span', { class: 'choice-name' }, info.label), h('span', { class: 'choice-note' }, `${info.facets} facets. ${info.blurb}`)),
            h('span', { class: 'choice-act' }, 'Change'),
          );
        } else {
          this.picker.append(
            h('span', { class: 'choice-text' }, h('span', { class: 'choice-name' }, 'Choose a cut'), h('span', { class: 'choice-note' }, `${SHAPES.length} cuts. Locks on the first facet.`)),
          );
        }
      }
      if (this.pickerShown !== null && this.pickerShown !== !locked) queueMicrotask(() => this.app.relayout());
      this.pickerShown = !locked;
      this.scoreLine.set(g.score(s), s.maxScore);
      const tally = { perfect: 0, okay: 0, rough: 0 };
      for (const f of s.cut.facets) tally[facetGrade(f)]++;
      const lost = tally.okay * BALANCE.cut.okayPenalty + tally.rough * BALANCE.cut.redPenalty;
      setText(
        this.lastText,
        s.cut.facets.length === 0
          ? `Green is perfect, orange −${BALANCE.cut.okayPenalty}, red −${BALANCE.cut.redPenalty}.`
          : `${facetSummary(s.cut.facets)}${lost ? ` (−${lost})` : ''}`,
      );
      // completion panel
      this.done.hidden = !finished;
      this.surface.hidden = finished;
      clear(this.done);
      if (finished) {
        const more = g.queue('cut').length;
        this.done.append(
          h('div', { class: 'label' }, 'Cut complete'),
          h('p', null, `${SHAPE_INFO[shape!].label} ${speciesName(s.species, true).toLowerCase()} with ${tally.perfect} perfect, ${tally.okay} okay and ${tally.rough} rough facets. It is dull until polished.`),
          h(
            'div',
            { class: 'btn-row' },
            button('Polish', { kind: 'gold', onClick: () => { g.setActive('polish', s.id); this.finishedId = null; this.app.go('polish'); } }),
            more ? button(`Next rough (${more})`, { onClick: () => { this.resetBench(); this.render(); } }) : null,
          ),
        );
      }
    }
    const busy = this.hold.phase !== 'idle' || !!this.anim;
    this.holdBtn.disabled = !shape || finished;
    if (!busy) setText(this.holdLabel, shape ? 'Hold to cut' : 'Choose a cut first');
    this.tip.update(!!shape && !finished);
    setText(
      this.hint,
      finished
        ? 'Cut done. Take it to Polish.'
        : !shape
          ? 'Choose a cut to start.'
          : this.hold.phase === 'holding'
            ? 'Let go when the marker is on green.'
            : 'Hold the button, let go on green.',
    );
  }

  private openPicker(): void {
    const s = this.stone();
    if (!s || s.cut.facets.length > 0 || this.anim || this.hold.phase !== 'idle') return;
    this.dialog.open(s.species, s.cut.shape, (sh) => this.choose(s, sh));
  }

  private choose(s: Stone, sh: Shape): void {
    const r = this.app.game.chooseShape(s.id, sh);
    if (!r.ok) this.app.toast(r.message, 'bad');
  }

  frame(now: number): void {
    const s = this.stone();
    if (!s) return;
    // result display, then rotate to the next edge in discrete frames
    if (this.anim) {
      const a = this.anim;
      if (a.phase === 'result' && now - a.t0 >= BALANCE.cut.resultMs) {
        a.phase = 'rotate';
        a.t0 = now;
      }
      if (a.phase === 'rotate') {
        const p = Math.min(1, (now - a.t0) / BALANCE.cut.rotateMs);
        let delta = a.to - a.from;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        const frames = this.app.reducedMotion ? 1 : 8;
        this.rotation = a.from + (delta * Math.floor(p * frames)) / frames;
        this.dirty = true;
        if (p >= 1) {
          this.rotation = a.to;
          this.anim = null;
          this.hold.ready();
          this.lastKey = '';
          this.render();
        }
      }
    }
    this.drawBar(s, now);
    if (this.dirty || (this.flashT0 > 0 && now - this.flashT0 < 600)) this.drawWork(s, now);
  }

  private drawWork(s: Stone, now: number): void {
    const ctx = this.wctx;
    ctx.clearRect(0, 0, this.wW, this.wH);
    const showFinal = s.stage === 'cut' && !this.anim;
    if (showFinal) {
      // finished cut: the shape's final art (dull until polished), flaws included
      blit(ctx, renderPolish(s, 0), this.ox, this.oy);
    } else {
      const facets = this.anim ? s.cut.facets : s.cut.facets;
      const nextEdge = s.cut.shape && !this.anim && s.stage !== 'cut' ? s.cut.facets.length : null;
      const ft = this.flashT0 > 0 ? Math.max(0, 1 - (now - this.flashT0) / 600) : 0;
      const data = renderWorkpiece({
        species: s.species,
        shape: s.cut.shape,
        facets,
        rotation: this.rotation,
        nextEdge,
        w: this.wW,
        h: this.wH,
        ox: this.ox,
        oy: this.oy,
        flash: this.lastFacet && ft > 0 ? { edge: this.lastFacet.edge, grade: facetGrade(this.lastFacet), t: ft } : null,
      });
      ctx.putImageData(data, 0, 0);
    }
    this.dirty = false;
  }

  private drawBar(s: Stone, now: number): void {
    const ctx = this.bctx;
    const steps = BALANCE.cut.steps;
    ctx.clearRect(0, 0, this.bar.width, this.bar.height);
    const zone = this.anim && this.resultZone ? this.resultZone : s.cut.shape && s.stage !== 'cut' ? this.app.game.zoneFor(s) : null;
    const tiles: Record<FacetGrade, HTMLImageElement> = {
      rough: img('ui_seg_red'),
      okay: img('ui_seg_orange'),
      perfect: img('ui_seg_green'),
    };
    const cw = this.cellW;
    for (let k = 0; k < steps; k++) {
      const grade = zone ? stepGrade(k, zone) : 'rough';
      const tile = tiles[grade];
      const x = 2 + k * cw;
      ctx.drawImage(tile, 0, 0, cw - 1, 10, x, 4, cw - 1, 10);
      ctx.drawImage(tile, 7, 0, 1, 10, x + cw - 1, 4, 1, 10);
      // a cue that does not rely on colour: solid underline under green, dotted under orange
      if (grade === 'perfect') {
        ctx.fillStyle = '#c6ffcc';
        ctx.fillRect(x, 15, cw, 2);
      } else if (grade === 'okay') {
        ctx.fillStyle = '#ffd29a';
        for (let px = x; px < x + cw; px++) if (px % 2 === 0) ctx.fillRect(px, 15, 1, 2);
      }
    }
    let step: number | null = this.hold.stepNow(now);
    if (step === null && this.anim && this.lastFacet) step = this.lastFacet.step;
    if (step === null) step = 0;
    const mx = 2 + step * cw + Math.floor(cw / 2) - 2;
    if (!zone) ctx.globalAlpha = 0.5;
    ctx.drawImage(img('ui_marker'), mx, 0);
    ctx.globalAlpha = 1;
  }
}
