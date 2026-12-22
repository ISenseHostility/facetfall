import { ORE_STEPS } from '../core/forge';
import type { Game } from '../core/game';
import { ITEM_INFO } from '../core/metal';
import { METALS } from '../core/types';
import { assetUrl, installCssImages } from './assets';
import { clear, fmt, h, prefersReducedMotion, setText } from './dom';
import { play, setSoundEnabled, unlockAudio } from './sound';
import { button, coin } from './widgets';

/** The benches behind the Forge tab, in working order. */
export const FORGE_VIEWS = [...ORE_STEPS, 'cast', 'set'] as const;
export type ForgeView = (typeof FORGE_VIEWS)[number];
export type ViewId = 'mine' | 'smash' | 'cut' | 'polish' | 'market' | 'collection' | ForgeView;
export type NavId = Exclude<ViewId, ForgeView> | 'forge';

export interface Layout {
  mobile: boolean;
  vw: number;
  vh: number;
  stageW: number;
  stageH: number;
}

/**
 * How far one step of art scale goes. Desktop art stays on whole numbers. Phones
 * have at least two screen pixels per CSS pixel, so half steps are just as crisp
 * there, and on a small screen a whole step is a lot.
 */
export function artScale(max: number, mobile: boolean): number {
  const step = artStep(mobile);
  return Math.floor(max / step) * step;
}
export const artStep = (mobile: boolean): number => (mobile ? 0.5 : 1);

export interface View {
  readonly id: ViewId;
  readonly el: HTMLElement;
  /** Attach listeners (all registered with `signal`, so leaving removes them). */
  mount(signal: AbortSignal): void;
  /** Leaving the view: cancel anything uncommitted. */
  unmount(): void;
  layout(l: Layout): void;
  render(): void;
  frame?(now: number): void;
  /** Page hidden or window lost focus mid-action. */
  interrupt?(): void;
  /** Content overflows the stage: draw the art one scale smaller. False at the minimum. */
  shrink?(): boolean;
}

export const NAV: { id: NavId; label: string; icon: string; bg: string }[] = [
  { id: 'mine', label: 'Mine', icon: 'i_pick', bg: 'mine' },
  { id: 'smash', label: 'Smash', icon: 'i_hammer', bg: 'smash' },
  { id: 'cut', label: 'Cut', icon: 'i_cut', bg: 'cut' },
  { id: 'polish', label: 'Polish', icon: 'i_sparkle', bg: 'polish' },
  { id: 'forge', label: 'Forge', icon: 'i_forge', bg: 'furnace' },
  { id: 'market', label: 'Market', icon: 'i_coin', bg: 'market' },
  { id: 'collection', label: 'Collection', icon: 'i_chest', bg: 'collection' },
];

export const FORGE_NAV: Record<ForgeView, { label: string; icon: string; bg: string }> = {
  crush: { label: 'Crush', icon: 'i_hammer', bg: 'mill' },
  grind: { label: 'Grind', icon: 'i_grind', bg: 'mill' },
  sieve: { label: 'Sieve', icon: 'i_sieve', bg: 'mill' },
  separate: { label: 'Separate', icon: 'i_separate', bg: 'mill' },
  smelt: { label: 'Smelt', icon: 'i_smelt', bg: 'furnace' },
  cast: { label: 'Cast', icon: 'i_cast', bg: 'furnace' },
  set: { label: 'Set', icon: 'i_set', bg: 'cut' },
};

const isForge = (id: ViewId): id is ForgeView => (FORGE_VIEWS as readonly string[]).includes(id);
export const isView = (id: string): id is ViewId | 'forge' => id === 'forge' || NAV.some((n) => n.id === id) || (FORGE_VIEWS as readonly string[]).includes(id);

/** What is waiting at every bench of the forge: lots, metals in the crucible, pieces with room for a gem. */
export function forgeCounts(g: Game): Record<ForgeView, number> {
  const f = g.forge;
  const n = Object.fromEntries(ORE_STEPS.map((s) => [s, f.queue(s).length])) as Record<ForgeView, number>;
  n.cast = METALS.filter((m) => f.molten(m) > 0).length;
  n.set = f.settable().length;
  return n;
}

const TIP_KEY = 'facetfall.tips';

export class Tips {
  private seen: Set<string>;
  constructor() {
    let list: string[] = [];
    try {
      list = JSON.parse(localStorage.getItem(TIP_KEY) ?? '[]') as string[];
    } catch {
      list = [];
    }
    this.seen = new Set(Array.isArray(list) ? list : []);
  }
  has(k: string): boolean {
    return this.seen.has(k);
  }
  mark(k: string): void {
    if (this.seen.has(k)) return;
    this.seen.add(k);
    try {
      localStorage.setItem(TIP_KEY, JSON.stringify([...this.seen]));
    } catch {
      /* ignore */
    }
  }
  reset(): void {
    this.seen.clear();
    try {
      localStorage.removeItem(TIP_KEY);
    } catch {
      /* ignore */
    }
  }
}

export class App {
  readonly root: HTMLElement;
  readonly stage: HTMLElement;
  readonly tips = new Tips();
  reducedMotion = prefersReducedMotion();
  layoutInfo: Layout = { mobile: false, vw: 1280, vh: 800, stageW: 1280, stageH: 712 };
  private views = new Map<ViewId, View>();
  private active: View | null = null;
  private activeId: ViewId = 'mine';
  private ac: AbortController | null = null;
  private coinsEl: HTMLElement;
  private titleEl: HTMLElement;
  private badges = new Map<NavId, HTMLElement[]>();
  /** Which list the market and the collection open with. */
  marketTab: 'gems' | 'ore' | 'sell' = 'gems';
  collectionTab: 'gems' | 'jewellery' | 'ingots' = 'gems';
  private lastForge: ForgeView = 'crush';
  private toastBox: HTMLElement;
  private menu: HTMLElement;
  private shownCoins = -1;

  constructor(
    readonly game: Game,
    mountPoint: HTMLElement,
  ) {
    installCssImages(document.documentElement);
    this.coinsEl = coin(game.state.coins, 'wallet');
    this.coinsEl.setAttribute('aria-label', 'Coin balance');
    this.titleEl = h('h1', { class: 'view-title outlined' }, 'Mine');
    const tabs = h('nav', { class: 'tabs', 'aria-label': 'Views' });
    const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Views' });
    for (const n of NAV) {
      const b1 = h(
        'button',
        { class: 'tab', type: 'button', 'data-view': n.id, 'aria-label': n.label, onclick: () => this.go(n.id) },
        h('img', { src: assetUrl(n.icon), alt: '', class: 'nav-icon' }),
        h('span', { class: 'tab-label' }, n.label),
        h('span', { class: 'badge', hidden: true }),
      );
      const b2 = h(
        'button',
        { class: 'tab', type: 'button', 'data-view': n.id, 'aria-label': n.label, onclick: () => this.go(n.id) },
        h('img', { src: assetUrl(n.icon), alt: '', class: 'nav-icon' }),
        h('span', { class: 'badge', hidden: true }),
      );
      tabs.appendChild(b1);
      tabbar.appendChild(b2);
      this.badges.set(n.id, [b1.querySelector('.badge')!, b2.querySelector('.badge')!]);
    }
    this.menu = h('div', { class: 'menu panel', hidden: true, role: 'dialog', 'aria-label': 'Settings' });
    const menuBtn = h('button', { class: 'menu-btn', type: 'button', 'aria-label': 'Settings', onclick: () => this.toggleMenu() }, '≡');
    const header = h('header', { class: 'topbar' }, tabs, this.titleEl, h('div', { class: 'topbar-right' }, this.coinsEl, menuBtn));
    this.stage = h('main', { class: 'stage' });
    this.toastBox = h('div', { class: 'toasts', 'aria-live': 'polite' });
    this.root = h('div', { class: 'app' }, header, this.stage, tabbar, this.toastBox, this.menu);
    mountPoint.appendChild(this.root);

    window.addEventListener('resize', () => this.relayout());
    window.visualViewport?.addEventListener('resize', () => this.relayout());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.active?.interrupt?.();
        game.cancelMining();
        game.flush();
      }
    });
    window.addEventListener('blur', () => this.active?.interrupt?.());
    window.addEventListener('pagehide', () => game.flush());
    // Audio can only start inside a gesture.
    window.addEventListener('pointerdown', () => unlockAudio(), { capture: true });
    installOneFinger();
    installTouchTaps();
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', (e) => {
      this.reducedMotion = e.matches;
      this.root.classList.toggle('reduced', e.matches);
    });
    this.root.classList.toggle('reduced', this.reducedMotion);
    setSoundEnabled(game.state.settings.sound);
    game.subscribe(() => this.refresh());
    setInterval(() => game.flush(), 1000);
    const loop = (t: number) => {
      this.active?.frame?.(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  register(view: View): void {
    this.views.set(view.id, view);
  }

  /** The bench to open from the Forge tab: the last one if there is work on it, else the lot that is furthest along. */
  private forgeBench(): ForgeView {
    if (isForge(this.activeId)) return this.activeId;
    const n = forgeCounts(this.game);
    if (n[this.lastForge]) return this.lastForge;
    const step = [...ORE_STEPS].reverse().find((s) => n[s] > 0);
    if (step) return step;
    const smallest = Math.min(...Object.values(ITEM_INFO).map((i) => i.volume));
    if (METALS.some((m) => this.game.forge.molten(m) >= smallest)) return 'cast';
    return n.set ? 'set' : 'crush';
  }

  go(to: ViewId | 'forge'): void {
    const id = to === 'forge' ? this.forgeBench() : to;
    if (this.active && this.activeId === id) return;
    this.closeMenu();
    if (this.active) {
      this.active.unmount();
      this.ac?.abort();
      this.active.el.remove();
    }
    const view = this.views.get(id);
    if (!view) return;
    this.activeId = id;
    if (isForge(id)) this.lastForge = id;
    this.active = view;
    this.ac = new AbortController();
    this.stage.dataset.view = id;
    this.root.dataset.view = id;
    clear(this.stage);
    this.stage.appendChild(view.el);
    this.relayout();
    view.mount(this.ac.signal);
    view.render();
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.tab')) {
      const on = b.dataset.view === (isForge(id) ? 'forge' : id);
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    setText(this.titleEl, this.scene().label);
    try {
      history.replaceState(null, '', `#${id}`);
    } catch {
      /* ignore */
    }
    this.refresh();
  }

  private scene(): { label: string; bg: string } {
    const id = this.activeId;
    return isForge(id) ? FORGE_NAV[id] : NAV.find((n) => n.id === id)!;
  }

  view(id: ViewId): View | undefined {
    return this.views.get(id);
  }

  get current(): ViewId {
    return this.activeId;
  }

  relayout(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw <= 760 || vw / vh < 0.85;
    this.root.classList.toggle('mobile', mobile);
    this.root.classList.toggle('desktop', !mobile);
    const rect = this.stage.getBoundingClientRect();
    const stageW = Math.max(1, Math.round(rect.width));
    const stageH = Math.max(1, Math.round(rect.height));
    this.layoutInfo = { mobile, vw, vh, stageW, stageH };
    // phone with the browser's own bars showing: slimmer panels, no repeated hints
    this.root.classList.toggle('short', mobile && stageH < 620);
    // Scene art at the largest whole-number scale that covers the stage.
    const [aw, ah] = mobile ? [98, 174] : [320, 178];
    const s = Math.max(1, Math.ceil(Math.max(stageW / aw, stageH / ah)));
    this.stage.style.backgroundImage = `url("${assetUrl(`${mobile ? 'bgm' : 'bg'}_${this.scene().bg}`)}")`;
    this.stage.style.backgroundSize = `${aw * s}px ${ah * s}px`;
    this.active?.layout(this.layoutInfo);
    this.fit();
  }

  /** Shrink the active view's art until its content fits the stage (never grows). */
  private fit(): void {
    const v = this.active;
    if (!v?.shrink) return;
    for (let i = 0; i < 32 && v.el.scrollHeight > v.el.clientHeight + 1; i++) if (!v.shrink()) break;
  }

  /** Header balance and nav badges. */
  refresh(): void {
    const g = this.game;
    if (g.state.coins !== this.shownCoins) {
      const up = this.shownCoins >= 0 && g.state.coins > this.shownCoins;
      this.shownCoins = g.state.coins;
      setText(this.coinsEl.querySelector('.num')!, fmt(g.state.coins));
      if (up) {
        this.coinsEl.classList.remove('bump');
        void this.coinsEl.offsetWidth;
        this.coinsEl.classList.add('bump');
      }
    }
    const counts: Partial<Record<NavId, number>> = {
      smash: g.queue('smash').length,
      cut: g.queue('cut').length,
      polish: g.queue('polish').length,
      forge: g.forge.lots().length,
    };
    for (const [id, els] of this.badges) {
      const n = counts[id] ?? 0;
      for (const el of els) {
        el.hidden = n === 0;
        setText(el, String(n));
      }
    }
    this.active?.render();
    this.fit();
  }

  private lastTrade = -Infinity;

  /**
   * One trade per press: after a keep, buy or sell, the list under the pointer
   * changes, so a fast second press must not land on a different gem.
   */
  tradeReady(): boolean {
    return performance.now() - this.lastTrade > 400;
  }

  markTrade(): void {
    this.lastTrade = performance.now();
  }

  toast(text: string, kind: 'info' | 'good' | 'bad' = 'info', ms = 2600): void {
    const sym = kind === 'good' ? '✓ ' : kind === 'bad' ? '✕ ' : '';
    const el = h('div', { class: `toast toast-${kind}`, role: kind === 'bad' ? 'alert' : 'status' }, sym + text);
    this.toastBox.appendChild(el);
    while (this.toastBox.children.length > (this.layoutInfo?.mobile ? 2 : 3)) this.toastBox.firstChild?.remove();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 300);
    }, ms);
  }

  /** Floating feedback text at a client position (e.g. "✕ Gem hit −5"). */
  pop(text: string, clientX: number, clientY: number, kind: 'good' | 'bad' | 'info' | 'rare' | 'okay' = 'info'): void {
    const r = this.stage.getBoundingClientRect();
    const el = h('div', { class: `pop pop-${kind} outlined` }, text);
    el.style.top = `${Math.round(clientY - r.top)}px`;
    this.stage.appendChild(el);
    // centred on the tap, but kept fully on screen
    const half = el.offsetWidth / 2;
    const x = Math.max(half + 4, Math.min(r.width - half - 4, clientX - r.left));
    el.style.left = `${Math.round(x)}px`;
    setTimeout(() => el.remove(), 1100);
  }

  private toggleMenu(): void {
    if (this.menu.hidden) this.openMenu();
    else this.closeMenu();
  }

  private closeMenu(): void {
    this.menu.hidden = true;
  }

  private openMenu(): void {
    const g = this.game;
    clear(this.menu);
    const sound = button(g.state.settings.sound ? 'Sound: on' : 'Sound: off', {
      onClick: () => {
        g.setSound(!g.state.settings.sound);
        setSoundEnabled(g.state.settings.sound);
        unlockAudio();
        play('coin');
        this.openMenu();
      },
    });
    const confirmBox = h('div', { class: 'confirm', hidden: true });
    const reset = button('Reset save', {
      onClick: () => {
        confirmBox.hidden = false;
      },
    });
    confirmBox.append(
      h('p', null, 'Erase every stone, gem, metal and coin and start over?'),
      button('Yes, reset', {
        kind: 'gold',
        onClick: () => {
          g.resetSave(Math.floor(Math.random() * 2 ** 31));
          this.tips.reset();
          this.lastForge = 'crush';
          this.closeMenu();
          this.go('mine');
          this.toast('New workshop started.', 'good');
        },
      }),
      button('Cancel', { onClick: () => (confirmBox.hidden = true) }),
    );
    this.menu.append(
      h('div', { class: 'menu-title label' }, 'Workshop'),
      h(
        'p',
        { class: 'menu-stats' },
        `Stones mined: ${g.state.stats.extracted} · Ores smelted: ${g.state.stats.smelted} · Cast: ${g.state.stats.cast} · Sold: ${g.state.stats.sold} · Bought: ${g.state.stats.bought}`,
      ),
      sound,
      button('Show tips again', {
        onClick: () => {
          this.tips.reset();
          this.closeMenu();
          this.refresh();
        },
      }),
      reset,
      confirmBox,
      button('Close', { onClick: () => this.closeMenu() }),
    );
    this.menu.hidden = false;
  }
}

/**
 * One finger at a time. While a finger is on the screen every further one is
 * ignored, everywhere: it cannot dig, strike, rub or press a button until all
 * fingers are lifted. Runs before any other listener (window, capture phase).
 */
function installOneFinger(): void {
  const block = (e: PointerEvent): void => {
    if (e.isPrimary) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) window.addEventListener(t, block, { capture: true });
  // no click, pinch or two-finger tap may come out of the extra finger either
  window.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length > 1 && e.cancelable) e.preventDefault();
    },
    { capture: true, passive: false },
  );
}

/**
 * Touch and pen taps activate buttons on pointerup. Browsers sometimes drop the
 * click that should follow a touch (a little finger slop, a quick tap right after
 * a drag), which made pads and trade buttons feel dead. A press that starts and
 * ends on the same enabled button is a press; the click that may still follow
 * is swallowed so nothing fires twice. Mouse and keyboard keep native clicks.
 */
function installTouchTaps(): void {
  let down: { id: number; btn: HTMLButtonElement; x: number; y: number } | null = null;
  let fired: { btn: HTMLButtonElement; t: number; x: number; y: number } | null = null;
  const buttonAt = (t: EventTarget | null): HTMLButtonElement | null =>
    t instanceof Element ? t.closest('button') : null;
  document.addEventListener(
    'pointerdown',
    (e) => {
      const b = e.pointerType !== 'mouse' && e.isPrimary ? buttonAt(e.target) : null;
      down = b ? { id: e.pointerId, btn: b, x: e.clientX, y: e.clientY } : null;
    },
    true,
  );
  document.addEventListener('pointercancel', () => (down = null), true);
  document.addEventListener(
    'pointerup',
    (e) => {
      const d = down;
      down = null;
      if (!d || e.pointerId !== d.id) return;
      // pointer capture can retarget the event: ask what is under the finger
      const b = buttonAt(document.elementFromPoint(e.clientX, e.clientY));
      if (b !== d.btn || b.disabled || !b.isConnected) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) return;
      fired = { btn: b, t: performance.now(), x: e.clientX, y: e.clientY };
      b.click();
    },
    true,
  );
  document.addEventListener(
    'click',
    (e) => {
      if (!e.isTrusted || !fired) return;
      const recent = performance.now() - fired.t < 800;
      // The late click of a press lands on whatever is there by now: the pressed button is
      // gone (removed, or in a dialog that just closed), or a dialog has opened on top of it.
      const same = buttonAt(e.target) === fired.btn || fired.btn.offsetParent === null || Math.hypot(e.clientX - fired.x, e.clientY - fired.y) < 14;
      fired = null;
      if (recent && same) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
}
