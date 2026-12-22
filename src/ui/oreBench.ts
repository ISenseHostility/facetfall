import { BALANCE } from '../core/balance';
import { ORE_STEPS, type OreStep } from '../core/forge';
import { cm3, metalLeft } from '../core/metal';
import type { OreLot } from '../core/types';
import { artScale, artStep, FORGE_NAV, type App, type ForgeView, type Layout, type View } from './app';
import { assetUrl, ctx2d } from './assets';
import { clear, h, setText } from './dom';
import { lotIcon } from './metalArt';
import { StepRail } from './rail';
import { TipCard } from './tip';
import { Bar, button, gradeClass, label, panel } from './widgets';
import { idTag, lotName } from './views/names';

export interface BenchSpec {
  tip: [title: string, text: string];
  /** Art canvas in native pixels, and the room beside and below it on a desktop and a phone. */
  art: { w: number; h: number };
  room: { desktop: [w: number, h: number]; phone: [w: number, h: number] };
  /** Largest art scale. */
  max: number;
  /** Heading when there is no lot for this bench. */
  empty: string;
}

/**
 * One of the five benches that work on a lot of ore. It keeps the frame the same
 * everywhere: rail on top, art with the tip, and a panel with the lot, its metal,
 * what the bench adds, and where to go next.
 */
export abstract class OreBench implements View {
  readonly el: HTMLElement;
  protected readonly canvas: HTMLCanvasElement;
  protected ctx: CanvasRenderingContext2D;
  /** The canvas and everything on top of it. */
  protected readonly wrap: HTMLElement;
  protected readonly bench: HTMLElement;
  /** The bench's own rows in the side panel. */
  protected readonly rows = h('div', { class: 'bench-rows' });
  protected readonly tip: TipCard;
  protected scale = 4;
  protected mobile = false;
  protected dirty = true;
  /** The lot that was just finished here: it stays up until the player moves on. */
  protected finished: OreLot | null = null;
  protected lastKey = '';
  private readonly side: HTMLElement;
  private readonly rail: StepRail;
  private readonly empty = h('div', { class: 'empty-state panel', hidden: true });
  private readonly hint = h('p', { class: 'hint outlined' });
  private readonly name = h('div', { class: 'stone-name' });
  private readonly grade = h('span', { class: 'grade' });
  private readonly sub = h('div', { class: 'stone-sub' });
  private readonly metalBar = new Bar('gold', 'metal-bar');
  private readonly metalText = h('span', { class: 'num' });
  private readonly actions = h('div', { class: 'btn-row actions' });
  private readonly doneText = h('p', { class: 'bench-done', hidden: true });
  private readonly queueRow = h('div', { class: 'queue-icons' });

  constructor(
    protected readonly app: App,
    readonly id: OreStep,
    protected readonly spec: BenchSpec,
  ) {
    this.rail = new StepRail(app, id);
    this.tip = new TipCard(app, id, ...spec.tip);
    this.canvas = h('canvas', { class: 'bench-canvas' });
    this.canvas.width = spec.art.w;
    this.canvas.height = spec.art.h;
    this.ctx = ctx2d(this.canvas);
    this.wrap = h('div', { class: 'bench-wrap' }, this.canvas);
    this.bench = h('div', { class: 'bench' }, this.wrap);
    this.side = panel(
      'bench-side side',
      h('div', { class: 'name-row' }, this.name, this.grade),
      this.sub,
      h('div', { class: 'prog-row metal-row' }, label('Metal left'), this.metalBar.el, this.metalText),
      this.rows,
      this.doneText,
      this.actions,
      this.queueRow,
    );
    this.el = h('section', { class: `view view-forge view-ore view-${id}` }, this.rail.el, this.bench, this.side, this.empty, this.hint);
  }

  // ---- what a bench fills in

  /** Attach the bench's own input. */
  protected abstract listen(signal: AbortSignal): void;
  /** Redraw the art. Called every frame. */
  protected abstract draw(lot: OreLot, now: number): void;
  /** The bench's own rows, after a change. */
  protected abstract update(lot: OreLot, done: boolean): void;
  protected abstract hintText(lot: OreLot, done: boolean): string;
  protected abstract doneNote(lot: OreLot): string;
  /** Drop whatever is held or moving. */
  protected abstract release(): void;
  /** Extra things to scale with the art. */
  protected scaled(_scale: number): void {}
  /** Everything about the lot that changes the panel. */
  protected abstract key(lot: OreLot): string;
  /** The last action is still playing out: the panel must not give its result away yet. */
  protected get settling(): boolean {
    return false;
  }

  // ---- the frame

  protected lot(): OreLot | null {
    return this.finished ?? this.app.game.forge.current(this.id);
  }

  /** Call after the last action on a lot, before the panel is redrawn. */
  protected finish(lot: OreLot): void {
    this.finished = lot;
    this.lastKey = '';
    this.app.refresh(); // the panel grows: the art may have to give way
  }

  mount(signal: AbortSignal): void {
    this.listen(signal);
    this.tip.mount();
    this.dirty = true;
    this.lastKey = '';
  }

  unmount(): void {
    this.release();
    this.finished = null;
    this.app.game.flush();
  }

  interrupt(): void {
    this.release();
  }

  layout(l: Layout): void {
    this.mobile = l.mobile;
    this.tip.place(l.mobile, this.el, this.wrap);
    const [rw, rh] = l.mobile ? this.spec.room.phone : this.spec.room.desktop;
    const { w, h: ah } = this.spec.art;
    const max = Math.min((l.stageW - rw) / w, (l.stageH - rh) / ah);
    this.applyScale(Math.max(this.least, Math.min(this.spec.max, artScale(max, l.mobile))));
    this.dirty = true;
  }

  /** Smallest art scale. */
  private get least(): number {
    return this.mobile ? 1.5 : 2;
  }

  private applyScale(scale: number): void {
    this.scale = scale;
    this.canvas.style.width = `${this.canvas.width * scale}px`;
    this.canvas.style.height = `${this.canvas.height * scale}px`;
    this.scaled(scale);
  }

  shrink(): boolean {
    if (this.scale <= this.least) return false;
    this.applyScale(this.scale - artStep(this.mobile));
    return true;
  }

  frame(now: number): void {
    const lot = this.lot();
    if (lot) this.draw(lot, now);
  }

  render(): void {
    this.rail.update();
    const f = this.app.game.forge;
    const lot = this.lot();
    this.empty.hidden = !!lot;
    this.bench.hidden = !lot;
    this.side.hidden = !lot;
    if (!lot) {
      this.renderEmpty();
      return;
    }
    const done = lot === this.finished;
    if (this.settling) {
      this.update(lot, done);
      setText(this.hint, this.hintText(lot, done));
      return;
    }
    const queue = f.queue(this.id);
    const key = `${lot.id}:${done}:${metalLeft(lot)}:${queue.map((q) => q.id).join(',')}:${this.key(lot)}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.dirty = true;
      setText(this.name, lotName(lot));
      setText(this.grade, lot.grade);
      this.grade.className = gradeClass(lot.grade);
      this.grade.title = `Grade ${lot.grade}: ${Math.round(BALANCE.ore.gradeShare[lot.grade] * 100)}% metal`;
      clear(this.sub);
      this.sub.append(idTag(lot.id), ` · ${Math.round(BALANCE.ore.gradeShare[lot.grade] * 100)}% metal, ${cm3(lot.size)}`);
      this.metalBar.set(metalLeft(lot) / lot.metalIn);
      setText(this.metalText, cm3(metalLeft(lot)));
      this.doneText.hidden = !done;
      if (done) setText(this.doneText, this.doneNote(lot));
      clear(this.actions);
      if (done) this.renderActions(lot, queue.length);
      this.renderQueue(lot, queue);
      this.update(lot, done);
    }
    this.tip.update(!done);
    setText(this.hint, this.hintText(lot, done));
  }

  /** Where the lot goes from here. */
  protected nextStep(): ForgeView {
    return ORE_STEPS[ORE_STEPS.indexOf(this.id) + 1] ?? 'cast';
  }

  private renderActions(lot: OreLot, waiting: number): void {
    const next = this.nextStep();
    this.actions.append(
      button(FORGE_NAV[next].label, {
        kind: 'gold',
        cls: 'next-step',
        onClick: () => {
          if (next !== 'cast') this.app.game.setActive(next, lot.id);
          this.app.go(next);
        },
      }),
    );
    if (waiting)
      this.actions.append(
        button(`Next lot (${waiting})`, {
          onClick: () => {
            this.finished = null;
            this.lastKey = '';
            this.app.refresh();
          },
        }),
      );
    else if (this.id === 'crush')
      this.actions.append(
        button('Buy ore', {
          onClick: () => {
            this.app.marketTab = 'ore';
            this.app.go('market');
          },
        }),
      );
  }

  private renderQueue(lot: OreLot, queue: OreLot[]): void {
    clear(this.queueRow);
    this.queueRow.hidden = queue.length === 0 || (queue.length === 1 && queue[0] === lot);
    if (this.queueRow.hidden) return;
    this.queueRow.append(label('Waiting'));
    for (const q of queue.slice(0, 6)) {
      const b = h('button', { class: `slot-btn ${q === lot ? 'sel' : ''}`, type: 'button', title: `${lotName(q)} ${q.id}`, 'aria-label': `${lotName(q)} ${q.id}` }, lotIcon(q, 'sprite icon-1x'));
      b.addEventListener('click', () => {
        this.release();
        this.finished = null;
        this.lastKey = '';
        this.app.game.setActive(this.id, q.id);
        this.render();
      });
      this.queueRow.appendChild(b);
    }
    if (queue.length > 6) this.queueRow.append(h('span', { class: 'num' }, `+${queue.length - 6}`));
  }

  private renderEmpty(): void {
    const f = this.app.game.forge;
    const before = ORE_STEPS.slice(0, ORE_STEPS.indexOf(this.id)).reverse().find((s) => f.queue(s).length > 0);
    const key = `empty:${before}:${before ? f.queue(before).length : 0}`;
    this.tip.update(false);
    setText(this.hint, '');
    if (key === this.lastKey) return;
    this.lastKey = key;
    clear(this.empty);
    const n = before ? f.queue(before).length : 0;
    this.empty.append(
      h('img', { src: assetUrl(FORGE_NAV[this.id].icon), class: 'sprite icon-4x', alt: '' }),
      h('h2', null, this.spec.empty),
      h(
        'p',
        null,
        before
          ? `${n} lot${n > 1 ? 's' : ''} waiting at ${FORGE_NAV[before].label}. ${FORGE_NAV[this.id].label} comes after that.`
          : 'Buy raw ore at the market, then crush, grind, sieve, separate and smelt it.',
      ),
      h(
        'div',
        { class: 'btn-row' },
        before
          ? button(`Go to ${FORGE_NAV[before].label}`, { kind: 'gold', onClick: () => this.app.go(before) })
          : button('Buy ore', {
              kind: 'gold',
              onClick: () => {
                this.app.marketTab = 'ore';
                this.app.go('market');
              },
            }),
      ),
    );
  }
}
