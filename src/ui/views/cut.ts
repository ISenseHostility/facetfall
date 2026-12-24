import { BALANCE } from '../../core/balance';
import { edgeDistance, facetGrade, facetPenalty, rotationFor, SHAPE_INFO, stepGrade, type FacetGrade, type Zone } from '../../core/cut';
import { HoldController } from '../../core/hold';
import { SHAPES, type FacetResult, type Shape, type Stone } from '../../core/types';
import { GEM_CENTER } from '../../generated/masks';
import { artScale, artStep, type App, type Layout, type View } from '../app';
import { assetUrl, ctx2d } from '../assets';
import { blit, renderPolish, renderWorkpiece, shapePreview } from '../art';
import { CutDialog } from '../cutDialog';
import { clear, h, replay, setText } from '../dom';
import { HoldSurface } from '../holdSurface';
import { play } from '../sound';
import { TimingBar } from '../timingBar';
import { TipCard } from '../tip';
import { button, panel, ScoreLine } from '../widgets';
import { facetSummary, stoneName } from './names';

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
  private bar = new TimingBar();
  private surface: HoldSurface;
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
  private low = false;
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
      'Let go when the marker is on green.',
    );
    this.workWrap = h('div', { class: 'work-wrap' }, this.work, this.guide);
    this.surface = new HoldSurface(
      'Hold to cut',
      { down: (id, t) => this.start(id, t), up: (id, t) => this.onUp(id, t), cancel: (id) => this.onCancel(id) },
      this.bar.el,
    );
    const facetPanel = panel('facet-panel', h('div', { class: 'facet-row' }, this.facetText, this.facetPips), this.shapeText);
    this.bench = h(
      'div',
      { class: 'cut-bench' },
      facetPanel,
      this.picker,
      this.workWrap,
      this.surface.el,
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
    this.surface.mount(signal);
    this.tip.mount();
    this.resetBench();
  }

  /** Nothing held, nothing animating: ready for whichever stone is up. */
  private resetBench(): void {
    this.hold.reset();
    this.surface.held(false);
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
    this.surface.held(false);
    this.render();
    this.app.toast('Cut cancelled. Nothing was cut.', 'info');
  }

  layout(l: Layout): void {
    this.pickerShown = !this.picker.hidden;
    this.mobile = l.mobile;
    this.low = l.low;
    this.tip.place(l.mobile, this.el, this.workWrap);
    this.wW = l.mobile ? 36 : 44;
    this.wH = 32;
    this.ox = (this.wW - 32) / 2;
    this.oy = 0;
    this.work.width = this.wW;
    this.work.height = this.wH;
    this.wctx = ctx2d(this.work);
    const availW = l.artW - (l.mobile ? 8 : 80);
    const availH = l.stageH - (l.low ? 16 : 330);
    this.applyScale(Math.max(3, Math.min(14, artScale(Math.min(availW / this.wW, availH / this.wH), l.mobile))));
    if (l.low) this.bar.layoutLow(BALANCE.cut.steps, l.stageW - l.artW - 24);
    else this.bar.layout(BALANCE.cut.steps, l.mobile || l.stageW < 760 ? 3 : 5, l.stageW - 12);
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
    if (this.low) {
      // same here, with everything you touch beside it
      const side = [...this.bench.children].reduce((sum, e) => {
        const height = e === this.workWrap ? 0 : e.getBoundingClientRect().height;
        return height ? sum + height + 4 : sum;
      }, 0);
      if (this.work.getBoundingClientRect().height <= side) return false;
    } else if (!this.mobile) {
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
    this.surface.held(true);
    this.surface.text('Release on green');
    return true;
  }

  private onUp(pointerId: number, t: number): void {
    const step = this.hold.up(pointerId, t);
    if (step === null) return;
    this.surface.held(false);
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
    replay(this.facetPips.children[n - 1] as HTMLElement, 'stamp');
    this.dirty = true;
  }

  private onCancel(pointerId: number): void {
    if (this.hold.phase === 'holding' && this.hold.activePointer === pointerId) {
      this.hold.cancel();
      this.surface.held(false);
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
      setText(this.shapeText, stoneName(s));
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
            h('span', { class: 'choice-text' }, h('span', { class: 'choice-name' }, info.label), h('span', { class: 'choice-note' }, `${info.facets} facets.`, h('span', { class: 'blurb' }, ` ${info.blurb}`))),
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
      this.surface.el.hidden = finished;
      clear(this.done);
      if (finished) {
        const more = g.queue('cut').length;
        this.done.append(
          h('div', { class: 'label' }, 'Cut complete'),
          h('p', null, `${stoneName(s)} with ${tally.perfect} perfect, ${tally.okay} okay and ${tally.rough} rough facets. It is dull until polished.`),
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
    this.surface.btn.disabled = !shape || finished;
    if (!busy) this.surface.text(shape ? 'Hold to cut' : 'Choose a cut first');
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
    this.dialog.open(s.species, s.cut.shape, this.app.game.state.logbook, this.app.game.guild.cutsFor(s), (sh) => this.choose(s, sh));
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
    const zone = this.anim && this.resultZone ? this.resultZone : s.cut.shape && s.stage !== 'cut' ? this.app.game.zoneFor(s) : null;
    const step = this.hold.stepNow(now) ?? (this.anim && this.lastFacet ? this.lastFacet.step : 0);
    this.bar.draw((k) => (zone ? stepGrade(k, zone) : 'rough'), step, !!zone);
  }
}
