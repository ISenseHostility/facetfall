import { toNative } from '../../core/masks';
import { buildShell } from '../../core/shell';
import type { Stone } from '../../core/types';
import { artScale, artStep, type App, type Layout, type View } from '../app';
import { assetUrl, ctx2d } from '../assets';
import { blit, patchPixels, renderShell } from '../art';
import { stoneIcon } from '../art';
import { clear, h, replay, setText } from '../dom';
import { Hammer } from '../hammer';
import { play } from '../sound';
import { TipCard } from '../tip';
import { button, label, panel, ScoreLine } from '../widgets';
import { rareLabel, speciesName, stoneName } from './names';

export class SmashView implements View {
  readonly id = 'smash' as const;
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private wrap: HTMLElement;
  private hammer = new Hammer();
  private pedestal: HTMLImageElement;
  private tip: TipCard;
  private bench: HTMLElement;
  private empty: HTMLElement;
  private side: HTMLElement;
  private queueIcons = h('div', { class: 'queue-icons' });
  private queueText = h('span', { class: 'queue-text num' });
  private stoneName = h('span', { class: 'stone-name' });
  private rareTag = h('span', { class: 'rare-tag', hidden: true });
  private stoneSub = h('div', { class: 'stone-sub' });
  private scoreLine = new ScoreLine();
  private pips = h('div', { class: 'pips' });
  private rockText = h('span', { class: 'rock-text num' });
  private actions = h('div', { class: 'btn-row actions' });
  private hint = h('p', { class: 'hint outlined' });
  private m = 6;
  private scale = 8;
  private mobile = false;
  private flashT0 = -1;
  private dirty = true;
  /** Stone that just opened: stays on the pedestal until the player moves on. */
  private revealed: string | null = null;
  /** The stone on the pedestal: another one is put down with a little thud. */
  private onPedestal: string | null = null;
  private lastKey = '';
  private rockRow = h('div', { class: 'rock-left' });
  private rockPanel: HTMLElement;
  private sideRock = h('div', { class: 'side-rock' });

  constructor(private app: App) {
    this.canvas = h('canvas', { class: 'stone-canvas', 'aria-label': 'Geode: tap rock to break it' });
    this.ctx = ctx2d(this.canvas);
    this.pedestal = h('img', { class: 'pedestal', src: assetUrl('pedestal'), alt: '' });
    this.tip = new TipCard(app, 'smash', 'Break the shell', 'Tap rock to knock off a piece. Hitting the gem costs 5 points.');
    this.wrap = h('div', { class: 'stone-wrap' }, this.canvas, this.hammer.el);
    this.rockRow.append(label('Rock left'), this.pips, this.rockText);
    this.rockPanel = panel('rock-panel', this.rockRow);
    this.bench = h('div', { class: 'smash-bench' }, this.wrap, this.pedestal, this.rockPanel);
    this.empty = h('div', { class: 'empty-state panel', hidden: true });
    this.side = panel(
      'smash-side side',
      h('div', { class: 'side-head' }, label('Queue'), this.queueText),
      this.queueIcons,
      h('div', { class: 'divider' }),
      label('On the pedestal'),
      h('div', { class: 'name-row' }, this.stoneName, this.rareTag),
      this.stoneSub,
      this.scoreLine.el,
      this.sideRock,
      this.actions,
    );
    this.el = h('section', { class: 'view view-smash' }, this.bench, this.empty, this.side, this.hint);
  }

  private current(): Stone | null {
    const g = this.app.game;
    if (this.revealed) {
      const r = g.stone(this.revealed);
      if (r && r.owner === 'player' && r.stage === 'rough') return r;
      this.revealed = null;
    }
    return g.current('smash');
  }

  mount(signal: AbortSignal): void {
    this.canvas.addEventListener('pointerdown', (e) => this.onPress(e), { signal });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    this.tip.mount();
    this.onPedestal = null;
    this.dirty = true;
  }

  unmount(): void {
    this.revealed = null;
    this.hammer.clear();
  }

  layout(l: Layout): void {
    this.mobile = l.mobile;
    this.tip.place(l.mobile, this.el, this.wrap);
    // Phone: the rock counter moves into the side panel to save a panel frame.
    if (l.mobile) {
      this.sideRock.appendChild(this.rockRow);
      this.rockPanel.hidden = true;
    } else {
      this.rockPanel.appendChild(this.rockRow);
      this.rockPanel.hidden = false;
    }
    this.m = 6;
    const n = 32 + this.m * 2;
    this.canvas.width = n;
    this.canvas.height = n;
    this.ctx = ctx2d(this.canvas);
    const availW = l.mobile ? l.stageW - 16 : l.stageW - 420;
    const availH = l.mobile ? l.stageH - 270 : l.stageH - 230;
    this.applyScale(Math.max(2, Math.min(10, artScale(Math.min(availW / n, availH / n), l.mobile))));
    this.dirty = true;
  }

  shrink(): boolean {
    if (this.scale <= 2) return false;
    this.applyScale(this.scale - artStep(this.mobile));
    return true;
  }

  private applyScale(scale: number): void {
    this.scale = scale;
    const n = this.canvas.width;
    this.canvas.style.width = `${n * this.scale}px`;
    this.canvas.style.height = `${n * this.scale}px`;
    const ps = Math.max(2, Math.min(5, Math.round(this.scale / 2)));
    this.pedestal.style.width = `${60 * ps}px`;
    this.pedestal.style.height = `${24 * ps}px`;
    this.pedestal.style.marginTop = `${-(this.m + 3) * this.scale}px`;
    this.hammer.layout(ps);
  }

  private onPress(e: PointerEvent): void {
    if (!e.isTrusted) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const stone = this.current();
    if (!stone || stone.stage === 'rough') return; // finished: no more hits
    const p = toNative(e.clientX, e.clientY, this.canvas.getBoundingClientRect(), this.canvas.width, this.canvas.height);
    if (!p) return;
    const x = p.x - this.m;
    const y = p.y - this.m;
    const wasSealed = stone.stage === 'sealed';
    const r = this.app.game.strike(stone.id, x, y);
    if (!r.ok || r.target.kind === 'empty') return;
    this.app.tips.mark('smash');
    this.hammer.swing(e, this.wrap);
    const now = performance.now();
    if (r.target.kind === 'rock') {
      play('rock');
      if (!this.app.reducedMotion) this.hammer.scatter(patchPixels(stone, r.target.patch), now);
      this.hammer.crack(x, y, now);
      const rare = rareLabel(stone.species);
      if (wasSealed && rare) {
        this.app.pop(`${rare}! It's ${speciesName(stone.species)}!`, e.clientX, e.clientY - 30, 'rare');
        play('rare');
      } else if (wasSealed) this.app.pop(`It's ${speciesName(stone.species)}!`, e.clientX, e.clientY - 30, 'good');
      if (r.finished) {
        // strike() already re-rendered without this stone; show it again
        this.revealed = stone.id;
        this.lastKey = '';
        this.render();
        play('done');
        this.app.toast(`${rare ? `${rare}! ` : ''}${speciesName(stone.species, true)} revealed. Ready to cut.`, 'good');
      }
    } else {
      play('gemhit');
      this.flashT0 = now;
      this.app.pop(`✕ Gem hit −${r.damage}`, e.clientX, e.clientY, 'bad');
      if (!this.app.reducedMotion) replay(this.wrap, 'shake');
    }
    this.dirty = true;
  }

  render(): void {
    const g = this.app.game;
    const stone = this.current();
    const queue = g.queue('smash');
    this.empty.hidden = !!stone;
    this.bench.hidden = !stone;
    this.side.hidden = !stone;
    if (!stone) {
      const rough = g.queue('cut').length;
      const key = `empty:${rough}`;
      if (key !== this.lastKey) {
        this.lastKey = key;
        clear(this.empty);
        this.empty.append(
          h('img', { src: assetUrl('geode16'), class: 'sprite icon-4x', alt: '' }),
          h('h2', null, 'No geodes'),
          h('p', null, 'Mine the wall to find one. Every stone you extract waits here.'),
          h('div', { class: 'btn-row' },
            button('Go mine', { kind: 'gold', onClick: () => this.app.go('mine') }),
            rough ? button(`Cut (${rough})`, { onClick: () => this.app.go('cut') }) : null,
          ),
        );
      }
      this.tip.update(false);
      setText(this.hint, 'Nothing to smash yet.');
      return;
    }
    const key = `${stone.id}:${stone.stage}:${stone.shell.removed.length}:${stone.damage.length}:${queue.map((s) => s.id + s.stage).join(',')}`;
    if (stone.id !== this.onPedestal) {
      this.onPedestal = stone.id;
      replay(this.canvas, 'land');
    }
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.dirty = true;
      clear(this.queueIcons);
      for (const s of queue.slice(0, 8)) {
        const b = h('button', { class: `slot-btn ${s.id === stone.id ? 'sel' : ''}`, type: 'button', title: stoneName(s), 'aria-label': stoneName(s) }, stoneIcon(s, 'sprite icon-2x'));
        b.addEventListener('click', () => {
          if (this.revealed) this.revealed = null;
          g.setActive('smash', s.id);
        });
        this.queueIcons.appendChild(b);
      }
      if (queue.length === 0) this.queueIcons.appendChild(h('span', { class: 'empty-note' }, 'Queue empty'));
      setText(this.queueText, `${queue.length} left`);
      const known = g.speciesKnown(stone);
      setText(this.stoneName, stoneName(stone));
      const rare = known ? rareLabel(stone.species) : null;
      this.rareTag.hidden = !rare;
      setText(this.rareTag, rare ?? '');
      this.rareTag.classList.toggle('ultra', rare === 'Ultra rare');
      setText(this.stoneSub, !known ? 'Break the shell to see what is inside' : stone.stage === 'rough' ? 'Shell cleared, ready to cut' : 'Half open');
      this.scoreLine.set(g.score(stone), stone.maxScore);
      const layout = buildShell(stone.seed, stone.shell.variant);
      clear(this.pips);
      for (let p = 0; p < layout.count; p++) this.pips.appendChild(h('span', { class: `pip ${stone.shell.removed.includes(p) ? 'off' : 'on'}` }));
      setText(this.rockText, `${layout.count - stone.shell.removed.length} / ${layout.count}`);
      clear(this.actions);
      if (stone.stage === 'rough') {
        this.actions.append(
          button('Cut', { kind: 'gold', onClick: () => { g.setActive('cut', stone.id); this.app.go('cut'); } }),
          button(queue.length ? 'Next geode' : 'Mine more', {
            onClick: () => {
              this.revealed = null;
              if (!queue.length) this.app.go('mine');
              else this.render();
            },
          }),
        );
      }
    }
    this.tip.update(stone.stage !== 'rough');
    setText(
      this.hint,
      stone.stage === 'rough'
        ? 'Shell cleared. Take the rough gem to Cut, or open the next geode.'
        : stone.stage === 'sealed'
          ? 'Tap the rock to crack off a piece.'
          : 'Hit fresh rock. Tapping exposed gem costs 5.',
    );
  }

  frame(now: number): void {
    const stone = this.current();
    if (!stone) return;
    const animating = this.hammer.busy || (this.flashT0 > 0 && now - this.flashT0 < 320);
    if (!animating && !this.dirty) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const flash = this.flashT0 > 0 ? Math.max(0, 1 - (now - this.flashT0) / 320) : 0;
    const { data } = renderShell(stone, undefined, flash);
    blit(ctx, data, this.m, this.m);
    const layout = buildShell(stone.seed, stone.shell.variant);
    const removed = new Set(stone.shell.removed);
    this.hammer.draw(ctx, now, this.m, (x, y) => {
      const p = layout.patch[y * 32 + x]!;
      return p >= 0 && !removed.has(p);
    });
    if (flash <= 0) this.flashT0 = -1;
    this.dirty = false;
  }
}
