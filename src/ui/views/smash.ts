import { toNative } from '../../core/masks';
import { buildShell } from '../../core/shell';
import type { Stone } from '../../core/types';
import { artScale, artStep, type App, type Layout, type View } from '../app';
import { assetUrl, ctx2d } from '../assets';
import { blit, patchPixels, renderShell } from '../art';
import { stoneIcon } from '../art';
import { clear, h, setText } from '../dom';
import { play } from '../sound';
import { TipCard } from '../tip';
import { button, label, panel, ScoreLine } from '../widgets';
import { idTag, rareLabel, speciesName } from './names';

interface Chip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  c: string;
}

const HAMMER_ANCHOR = { x: 20, y: 15 };

export class SmashView implements View {
  readonly id = 'smash' as const;
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private wrap: HTMLElement;
  private hammer: HTMLImageElement;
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
  private chips: { t0: number; list: Chip[] }[] = [];
  private cracks: { t0: number; pts: [number, number][] }[] = [];
  private flashT0 = -1;
  private dirty = true;
  /** Stone that just opened: stays on the pedestal until the player moves on. */
  private revealed: string | null = null;
  private lastKey = '';
  private rockRow = h('div', { class: 'rock-left' });
  private rockPanel: HTMLElement;
  private sideRock = h('div', { class: 'side-rock' });

  constructor(private app: App) {
    this.canvas = h('canvas', { class: 'stone-canvas', 'aria-label': 'Sealed stone: tap rock to break it' });
    this.ctx = ctx2d(this.canvas);
    this.hammer = h('img', { class: 'hammer', src: assetUrl('hammer'), alt: '', hidden: true });
    this.hammer.addEventListener('animationend', () => {
      this.hammer.hidden = true;
      this.hammer.classList.remove('swing');
    });
    this.pedestal = h('img', { class: 'pedestal', src: assetUrl('pedestal'), alt: '' });
    this.tip = new TipCard(app, 'smash', 'Break the shell', 'Tap rock to knock off a piece. Hitting the gem costs 5 points.');
    this.wrap = h('div', { class: 'stone-wrap' }, this.canvas, this.hammer);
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
    this.dirty = true;
  }

  unmount(): void {
    this.revealed = null;
    this.chips = [];
    this.cracks = [];
    this.hammer.hidden = true;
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
    const availH = l.mobile ? l.stageH - 330 : l.stageH - 230;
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
    this.hammer.style.width = `${32 * ps}px`;
    this.hammer.style.height = `${32 * ps}px`;
    this.el.style.setProperty('--tool-scale', String(ps));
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
    this.swingHammer(e);
    const now = performance.now();
    if (r.target.kind === 'rock') {
      play('rock');
      this.burst(stone, r.target.patch, x, y, now);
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
      if (!this.app.reducedMotion) {
        this.wrap.classList.remove('shake');
        void this.wrap.offsetWidth;
        this.wrap.classList.add('shake');
      }
    }
    this.dirty = true;
  }

  private swingHammer(e: PointerEvent): void {
    const r = this.wrap.getBoundingClientRect();
    const ps = Number(this.el.style.getPropertyValue('--tool-scale')) || 4;
    this.hammer.style.left = `${Math.round(e.clientX - r.left - HAMMER_ANCHOR.x * ps)}px`;
    this.hammer.style.top = `${Math.round(e.clientY - r.top - HAMMER_ANCHOR.y * ps)}px`;
    this.hammer.hidden = false;
    this.hammer.classList.remove('swing');
    void this.hammer.offsetWidth;
    this.hammer.classList.add('swing');
  }

  private burst(stone: Stone, patch: number, x: number, y: number, now: number): void {
    const pix = patchPixels(stone, patch);
    let sx = 0;
    for (const p of pix) sx += p.x;
    const cx = sx / pix.length;
    if (!this.app.reducedMotion) {
      const list: Chip[] = [];
      for (let k = 0; k < Math.min(14, pix.length); k++) {
        const p = pix[Math.floor((k / 14) * pix.length)]!;
        const ax = p.x - 15.5 + (p.x - cx) * 0.6;
        const ay = p.y - 16.5 - 6;
        const len = Math.hypot(ax, ay) || 1;
        const sp = 14 + Math.random() * 18;
        list.push({ x: p.x + this.m, y: p.y + this.m, vx: (ax / len) * sp, vy: (ay / len) * sp - 10, c: `rgb(${p.c.join(',')})` });
      }
      this.chips.push({ t0: now, list });
    }
    // jagged cracks running from the impact into the surrounding rock
    const pts: [number, number][] = [];
    for (let k = 0; k < 5; k++) {
      let a = (k / 5) * Math.PI * 2 + Math.random();
      let px = x + 0.5;
      let py = y + 0.5;
      for (let j = 0; j < 6; j++) {
        a += (Math.random() - 0.5) * 1.1;
        px += Math.cos(a);
        py += Math.sin(a);
        pts.push([Math.floor(px), Math.floor(py)]);
      }
    }
    this.cracks.push({ t0: now, pts });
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
          h('h2', null, 'No sealed stones'),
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
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.dirty = true;
      clear(this.queueIcons);
      for (const s of queue.slice(0, 8)) {
        const b = h('button', { class: `slot-btn ${s.id === stone.id ? 'sel' : ''}`, type: 'button', title: `Stone ${s.id}`, 'aria-label': `Stone ${s.id}` }, stoneIcon(s, 'sprite icon-2x'));
        b.addEventListener('click', () => {
          if (this.revealed) this.revealed = null;
          g.setActive('smash', s.id);
        });
        this.queueIcons.appendChild(b);
      }
      if (queue.length === 0) this.queueIcons.appendChild(h('span', { class: 'empty-note' }, 'Queue empty'));
      setText(this.queueText, `${queue.length} left`);
      const known = g.speciesKnown(stone);
      setText(this.stoneName, known ? speciesName(stone.species, true) : 'Sealed stone');
      const rare = known ? rareLabel(stone.species) : null;
      this.rareTag.hidden = !rare;
      setText(this.rareTag, rare ?? '');
      this.rareTag.classList.toggle('ultra', rare === 'Ultra rare');
      clear(this.stoneSub);
      this.stoneSub.append(idTag(stone.id), ` · ${known ? (stone.stage === 'rough' ? 'rough, ready to cut' : 'opening') : 'species unknown'}`);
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
    const animating = this.chips.length > 0 || this.cracks.length > 0 || (this.flashT0 > 0 && now - this.flashT0 < 320);
    if (!animating && !this.dirty) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const flash = this.flashT0 > 0 ? Math.max(0, 1 - (now - this.flashT0) / 320) : 0;
    const { data } = renderShell(stone, undefined, flash);
    blit(ctx, data, this.m, this.m);
    // cracks only show on rock that is still standing
    const layout = buildShell(stone.seed, stone.shell.variant);
    const removed = new Set(stone.shell.removed);
    this.cracks = this.cracks.filter((c) => now - c.t0 < 380);
    for (const c of this.cracks) {
      ctx.globalAlpha = Math.max(0, 1 - (now - c.t0) / 380);
      ctx.fillStyle = '#07050c';
      for (const [x, y] of c.pts) {
        if (x < 0 || y < 0 || x >= 32 || y >= 32) continue;
        const p = layout.patch[y * 32 + x]!;
        if (p >= 0 && !removed.has(p)) ctx.fillRect(x + this.m, y + this.m, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
    this.chips = this.chips.filter((b) => now - b.t0 < 700);
    for (const b of this.chips) {
      const t = (now - b.t0) / 1000;
      ctx.globalAlpha = Math.max(0, 1 - (now - b.t0) / 700);
      for (const c of b.list) {
        ctx.fillStyle = c.c;
        ctx.fillRect(Math.round(c.x + c.vx * t), Math.round(c.y + c.vy * t + 60 * t * t), 1, 1);
      }
    }
    ctx.globalAlpha = 1;
    if (flash <= 0) this.flashT0 = -1;
    this.dirty = false;
  }
}
