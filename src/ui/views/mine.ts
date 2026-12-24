import { BALANCE } from '../../core/balance';
import { decodeMask, maskAt, toNative } from '../../core/masks';
import { gradeOf } from '../../core/score';
import { chanceIn, LODE_OF } from '../../core/shafts';
import type { Shaft } from '../../core/types';
import { WALL } from '../../generated/masks';
import { artScale, artStep, type App, type Layout, type View } from '../app';
import { assetUrl, ctx2d, img } from '../assets';
import { stoneIcon } from '../art';
import { clear, h, setText } from '../dom';
import { PickDialog } from '../pickDialog';
import { play } from '../sound';
import { stoneName } from './names';
import { TipCard } from '../tip';
import { familyName, SHAFT_INFO } from '../wants';
import { Bar, button, gradeClass, label, panel } from '../widgets';

interface Impact {
  x: number;
  y: number;
  t0: number;
  cracks: [number, number][];
  dust: { x: number; y: number; vx: number; vy: number; c: string }[];
}

const PICK_TIP = { x: 26, y: 25 };

export class MineView implements View {
  readonly id = 'mine' as const;
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private wallWrap: HTMLElement;
  private tip: TipCard;
  private reward: HTMLElement;
  private live = h('span', { class: 'num big' }, '0');
  private ceiling = h('span', { class: 'num big' }, '0');
  private grade = h('span', { class: 'grade' }, 'F');
  private meter = new Bar('violet', 'meter');
  private timer = h('span', { class: 'timer' }, '');
  private extractBtn: HTMLButtonElement;
  private foundIcons = h('div', { class: 'found-icons' });
  private foundText = h('div', { class: 'found-text' });
  private depth = h('span', { class: 'num' }, '0 m');
  private smashBtn: HTMLButtonElement;
  private hint = h('p', { class: 'hint outlined' }, 'Tap the wall to dig. Tap fast: speed sets potential.');
  private status: HTMLElement;
  private found: HTMLElement;
  private trayRow = h('div', { class: 'status-row tray-row' });
  private meterLabel = label('');
  private shaftName = h('span', null);
  /** Another place to dig, once there is one. It is out of the way while the pick swings. */
  private shaftBtn = h('button', { class: 'btn btn-dark shaft-btn', type: 'button', 'aria-haspopup': 'dialog', hidden: true }, this.shaftName, h('span', { class: 'choice-act' }, 'Change'));
  private shafts = new PickDialog('Where to dig?', 'Open more shafts at the guild. The percentage is how many gems are of that colour.', 'shaft', 'shaft-dialog');
  private mobile = false;
  private margin = 12;
  private impacts: Impact[] = [];
  private dirty = true;
  private lastFoundKey = '';
  /** Stones that were in the tray before: a new one drops in. */
  private inTray = new Set<string>();

  constructor(private app: App) {
    this.canvas = h('canvas', { class: 'wall-canvas', 'aria-label': 'Rock wall: tap to dig' });
    this.ctx = ctx2d(this.canvas);
    this.tip = new TipCard(
      app,
      'mine',
      'Tap the rock fast',
      `Only the last ${BALANCE.mining.windowMs / 1000} seconds of taps count. ${app.game.fullMeterTaps} fill the meter.`,
    );
    this.reward = h('div', { class: 'reward panel', hidden: true });
    this.shaftBtn.addEventListener('click', () => this.pickShaft());
    this.wallWrap = h('div', { class: 'wall-wrap' }, this.canvas, this.shaftBtn, this.reward);
    this.extractBtn = button('Extract', { kind: 'gold', cls: 'extract', onClick: () => this.extract() });
    this.smashBtn = button('Smash', { kind: 'gold', onClick: () => this.app.go('smash') });
    this.status = panel(
      'mine-status',
      h(
        'div',
        { class: 'status-row' },
        h('div', { class: 'stat' }, label('Live taps'), this.live),
        h('div', { class: 'stat meter-wrap' }, this.meterLabel, this.meter.el),
        h('div', { class: 'stat' }, label('Ceiling'), h('span', { class: 'ceiling-wrap' }, this.ceiling, this.grade)),
      ),
      h('div', { class: 'status-row' }, this.timer, this.extractBtn),
    );
    this.found = panel(
      'found',
      h('div', { class: 'found-head' }, label('Found'), h('span', { class: 'depth' }, label('Depth'), this.depth)),
      this.foundIcons,
      this.foundText,
      this.smashBtn,
    );
    this.el = h('section', { class: 'view view-mine' }, h('div', { class: 'mine-left' }, this.wallWrap, this.status), this.found, this.hint, this.shafts.el);
  }

  mount(signal: AbortSignal): void {
    this.canvas.addEventListener('pointerdown', (e) => this.onPress(e), { signal });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    this.reward.hidden = true;
    this.inTray = new Set(this.app.game.queue('smash').map((s) => s.id));
    this.tip.mount();
    this.dirty = true;
  }

  unmount(): void {
    // Leaving Mine cancels an unclaimed attempt. Earned stones are already saved.
    this.app.game.cancelMining();
    this.impacts = [];
    this.shafts.close();
  }

  interrupt(): void {
    this.app.game.cancelMining();
  }

  layout(l: Layout): void {
    this.mobile = l.mobile;
    this.margin = l.mobile ? 0 : 4;
    this.tip.place(l.mobile, this.el, this.wallWrap);
    // Phone: the found tray joins the status panel, whose timer line already says
    // what to do, so the hint is left out and nothing covers the wall.
    this.hint.hidden = l.mobile;
    if (l.mobile) {
      this.trayRow.append(this.foundIcons, this.foundText, this.smashBtn);
      this.status.appendChild(this.trayRow);
      this.found.hidden = true;
    } else {
      this.found.append(this.foundIcons, this.foundText, this.smashBtn);
      this.trayRow.remove();
      this.found.hidden = false;
    }
    this.lastFoundKey = '';
    const cw = WALL.w + this.margin * 2;
    const ch = WALL.h + this.margin * 2;
    this.canvas.width = cw;
    this.canvas.height = ch;
    this.ctx = ctx2d(this.canvas);
    // largest scale that fits beside/above the panels
    const availW = l.low ? l.stageW - 280 : l.mobile ? l.stageW - 8 : l.stageW - 380;
    const availH = l.stageH - (l.low ? 12 : 200);
    this.applyScale(Math.max(1, Math.min(l.mobile ? 6 : 8, artScale(Math.min(availW / cw, availH / ch), l.mobile))));
    this.dirty = true;
  }

  private scale = 4;

  private applyScale(s: number): void {
    this.scale = s;
    this.canvas.style.width = `${this.canvas.width * s}px`;
    this.canvas.style.height = `${this.canvas.height * s}px`;
    this.el.style.setProperty('--wall-scale', String(s));
  }

  shrink(): boolean {
    if (this.scale <= 1) return false;
    this.applyScale(this.scale - artStep(this.mobile));
    return true;
  }

  private onPress(e: PointerEvent): void {
    if (!e.isTrusted) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (!this.reward.hidden) return;
    const p = toNative(e.clientX, e.clientY, this.canvas.getBoundingClientRect(), this.canvas.width, this.canvas.height);
    if (!p) return;
    if (!maskAt(decodeMask(WALL), p.x - this.margin, p.y - this.margin)) return; // off the rock: nothing
    const t = e.timeStamp > 0 ? e.timeStamp : performance.now();
    this.app.game.mineTap(t);
    this.app.tips.mark('mine');
    play('pick');
    this.addImpact(p.x, p.y, performance.now());
  }

  private addImpact(x: number, y: number, now: number): void {
    const cracks: [number, number][] = [[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
    const n = 4 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      let a = (k / n) * Math.PI * 2 + Math.random() * 0.6;
      let cx = x;
      let cy = y;
      const len = 2 + Math.floor(Math.random() * 3);
      for (let j = 0; j < len; j++) {
        a += (Math.random() - 0.5) * 0.8;
        cx += Math.cos(a) * 1.3;
        cy += Math.sin(a) * 1.3;
        cracks.push([Math.round(cx), Math.round(cy)]);
      }
    }
    const dusts = SHAFT_INFO[this.app.game.state.shaft].dust;
    const dust = this.app.reducedMotion
      ? []
      : Array.from({ length: 7 }, () => ({
          x,
          y,
          vx: (Math.random() - 0.5) * 40,
          vy: -15 - Math.random() * 30,
          c: dusts[Math.floor(Math.random() * dusts.length)]!,
        }));
    this.impacts.push({ x, y, t0: now, cracks, dust });
    if (this.impacts.length > 12) this.impacts.shift();
    this.dirty = true;
  }

  private extract(): void {
    const r = this.app.game.extract(performance.now());
    if (!r.ok) {
      this.app.toast(r.message, 'bad');
      play('blocked');
      return;
    }
    play('extract');
    const s = r.stone;
    clear(this.reward);
    this.reward.append(
      h('div', { class: 'reward-title label' }, r.second ? `+2 ${stoneName(s)}s` : `+1 ${stoneName(s)}`),
      h('div', { class: 'reward-icons' }, stoneIcon(s, 'sprite reward-icon'), r.second && stoneIcon(r.second, 'sprite reward-icon')),
      h('div', { class: 'reward-line' }, `${r.live} live taps → ceiling `, h('b', { class: 'num' }, String(s.maxScore)), ' ', h('span', { class: gradeClass(gradeOf(s.maxScore)) }, gradeOf(s.maxScore))),
      h(
        'div',
        { class: 'btn-row' },
        button('Mine again', {
          onClick: () => {
            this.reward.hidden = true;
          },
        }),
        button('Smash', { kind: 'gold', onClick: () => this.app.go('smash') }),
      ),
    );
    this.reward.hidden = false;
    this.impacts = [];
    this.dirty = true;
  }

  private pickShaft(): void {
    const g = this.app.game;
    this.shafts.open(
      g.state.shafts.map((id) => {
        const { name, icon } = SHAFT_INFO[id];
        const lode = LODE_OF[id];
        const share = lode ? `${Math.round(chanceIn(id, lode) * 100)}% ${familyName(lode)}` : 'A bit of all';
        return { key: id, art: h('img', { src: assetUrl(icon), alt: '', class: 'sprite shape-icon' }), name, note: share, label: `${name}: ${share}`, sel: id === g.state.shaft };
      }),
      (id) => {
        g.digIn(id as Shaft);
        this.dirty = true;
      },
    );
  }

  render(): void {
    const g = this.app.game;
    const secs = BALANCE.mining.windowMs / 1000;
    setText(this.meterLabel, this.mobile ? `Last ${secs} s` : `Last ${secs} s · full at ${g.fullMeterTaps}`);
    setText(this.shaftName, SHAFT_INFO[g.state.shaft].name);
    const q = g.queue('smash');
    const key = q.map((s) => s.id + s.stage).join(',');
    if (key !== this.lastFoundKey) {
      this.lastFoundKey = key;
      clear(this.foundIcons);
      for (const s of q.slice(0, this.mobile ? 3 : 6)) this.foundIcons.appendChild(stoneIcon(s, `sprite icon-2x ${this.inTray.has(s.id) ? '' : 'land'}`));
      this.inTray = new Set(q.map((s) => s.id));
      if (!this.mobile && q.length > 6) this.foundIcons.appendChild(h('span', { class: 'more num' }, `+${q.length - 6}`));
      if (q.length === 0 && !this.mobile) this.foundIcons.appendChild(h('span', { class: 'empty-note' }, 'Nothing yet'));
    }
    setText(
      this.foundText,
      this.mobile
        ? q.length === 0
          ? 'Geodes you find appear here.'
          : `×${q.length} to smash`
        : q.length === 0
          ? 'Extract a geode to fill this tray.'
          : `${q.length} geode${q.length === 1 ? '' : 's'} to smash`,
    );
    this.smashBtn.disabled = q.length === 0;
    setText(this.depth, `${g.depthMetres()} m`);
    this.tip.update(this.reward.hidden);
  }

  frame(now: number): void {
    const g = this.app.game;
    const snap = g.miningNow(now);
    setText(this.live, String(snap.live));
    setText(this.ceiling, String(snap.ceiling));
    setText(this.grade, snap.grade);
    this.grade.className = gradeClass(snap.grade);
    this.meter.set(snap.meter);
    const ready = snap.started && snap.msUntilReady === 0;
    let timer: string;
    if (!snap.started) timer = 'Tap the wall to start';
    else if (!ready) timer = `Extract in ${(snap.msUntilReady! / 1000).toFixed(1)} s`;
    else if (snap.live === 0) timer = 'No live taps: tap again';
    else timer = 'Extract when ready';
    setText(this.timer, timer);
    const can = ready && snap.live > 0 && this.reward.hidden;
    if (this.extractBtn.disabled === can) this.extractBtn.disabled = !can;
    const hint = !this.reward.hidden
      ? 'Geode saved. Mine again or take it to Smash.'
      : snap.started
        ? 'Keep tapping. Extract when your last 10 seconds look good.'
        : 'Tap the wall to dig. Tap fast: speed sets potential.';
    setText(this.hint, hint);
    const still = g.state.shafts.length > 1 && !snap.started && this.reward.hidden;
    if (this.shaftBtn.hidden === still) this.shaftBtn.hidden = !still;
    if (this.impacts.length || this.dirty) this.draw(now);
  }

  private draw(now: number): void {
    const ctx = this.ctx;
    const { width: w, height: hh } = this.canvas;
    ctx.clearRect(0, 0, w, hh);
    ctx.drawImage(img(SHAFT_INFO[this.app.game.state.shaft].wall), this.margin, this.margin);
    const pick = img('pick');
    this.impacts = this.impacts.filter((im) => now - im.t0 < 650);
    for (const im of this.impacts) {
      const age = now - im.t0;
      // cracks fade out; the rock heals so the wall always reads as unbroken rock
      ctx.globalAlpha = Math.max(0, 1 - age / 500);
      ctx.fillStyle = '#07050c';
      for (const [x, y] of im.cracks) ctx.fillRect(x, y, 1, 1);
      ctx.globalAlpha = 1;
      if (age < 120) {
        ctx.fillStyle = '#fff6cc';
        for (const [dx, dy] of [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2], [-1, 0], [1, 0], [0, -1], [0, 1]] as const)
          ctx.fillRect(im.x + dx - 4, im.y + dy - 4, 1, 1);
      }
      const ts = age / 1000;
      for (const d of im.dust) {
        const x = Math.round(d.x + d.vx * ts);
        const y = Math.round(d.y + d.vy * ts + 90 * ts * ts);
        ctx.globalAlpha = Math.max(0, 1 - age / 600);
        ctx.fillStyle = d.c;
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    const last = this.impacts[this.impacts.length - 1];
    if (last) {
      const age = now - last.t0;
      if (age < 320) {
        const lift = this.app.reducedMotion ? 0 : Math.max(0, 1 - age / 60) * 4;
        ctx.globalAlpha = age > 220 ? Math.max(0, 1 - (age - 220) / 100) : 1;
        ctx.drawImage(pick, Math.round(last.x - PICK_TIP.x + lift), Math.round(last.y - PICK_TIP.y - lift));
        ctx.globalAlpha = 1;
      }
    }
    this.dirty = false;
  }
}
