import type { Game, SaveState } from '../core/game';
import { RANKS } from '../core/guild';
import { countLogged } from '../core/logbook';
import { readSave, TAB_KEY } from '../core/save';
import type { SaveData } from '../core/types';
import { assetUrl, installCssImages } from './assets';
import { append, clear, closeOnBackdrop, fmt, h, prefersReducedMotion, replay, setText } from './dom';
import { Sign } from './sign';
import { play, setSoundEnabled, unlockAudio } from './sound';
import { button, coin, setBadge } from './widgets';
import { benchCounts, benchToOpen, isWorkshop, NAV, sceneOf, workshopOf, WORKSHOPS, type BenchId, type NavId, type ViewId, type WorkshopId } from './workshops';

export interface Layout {
  mobile: boolean;
  /** A phone on its side: the phone's compact panels, but next to the art instead of under it. */
  low: boolean;
  vw: number;
  vh: number;
  /** Room for the view: the stage without the sign that hangs in it. */
  stageW: number;
  stageH: number;
  /** Width for the art: all of the stage, or what the panel beside it leaves on a low screen. */
  artW: number;
}

/** Panel beside the art on a low screen, with the gaps around it. Same as --side in the styles. */
const LOW_SIDE = 300 + 24;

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
  layoutInfo: Layout = { mobile: false, low: false, vw: 1280, vh: 800, stageW: 1280, stageH: 712, artW: 1280 };
  private views = new Map<ViewId, View>();
  private active: View | null = null;
  private activeId: ViewId = 'mine';
  private ac: AbortController | null = null;
  private coinsEl: HTMLElement;
  private titleEl: HTMLElement;
  private badges = new Map<NavId, HTMLElement[]>();
  /** Which list the market, the guild and the collection open with. */
  marketTab: 'gems' | 'ore' | 'sell' = 'gems';
  guildTab: 'orders' | 'upgrades' | 'ranks' = 'orders';
  collectionTab: 'gems' | 'jewellery' | 'ingots' | 'ores' | 'logbook' = 'gems';
  private lastBench: Record<WorkshopId, BenchId> = { lapidary: 'smash', forge: 'crush' };
  private signs: Record<WorkshopId, Sign>;
  private toastBox: HTMLElement;
  private header: HTMLElement;
  private menu: HTMLDialogElement;
  private menuBtn: HTMLButtonElement;
  private shownCoins = -1;
  private shownSaveState: SaveState = 'ok';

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
    const sign = (shop: WorkshopId) => new Sign(shop, (id) => this.go(id));
    this.signs = { lapidary: sign('lapidary'), forge: sign('forge') };
    this.menu = h('dialog', { class: 'menu panel', 'aria-label': 'Settings' });
    closeOnBackdrop(this.menu);
    this.menuBtn = h('button', { class: 'menu-btn', type: 'button', 'aria-label': 'Settings', 'aria-haspopup': 'dialog', onclick: () => this.openMenu() }, '≡');
    this.header = h('header', { class: 'topbar' }, tabs, this.titleEl, h('div', { class: 'topbar-right' }, this.coinsEl, this.menuBtn));
    this.stage = h('main', { class: 'stage' });
    this.toastBox = h('div', { class: 'toasts', 'aria-live': 'polite' });
    this.root = h('div', { class: 'app' }, this.header, this.stage, tabbar, this.toastBox, this.menu);
    mountPoint.appendChild(this.root);

    window.addEventListener('resize', () => this.relayout());
    window.visualViewport?.addEventListener('resize', () => this.relayout());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.active?.interrupt?.();
        game.cancelMining();
        game.flush();
      } else game.checkTab();
    });
    // another tab opened the workshop; a page that comes out of the browser's cache missed the news
    window.addEventListener('storage', (e) => {
      if (e.key === TAB_KEY) game.checkTab();
    });
    window.addEventListener('pageshow', () => game.checkTab());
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

  /** The workshop that is open, if any. */
  private get shop(): WorkshopId | null {
    return workshopOf(this.activeId);
  }

  /** Open a view, or a workshop at the bench where there is work. */
  go(to: ViewId | WorkshopId): void {
    if (this.active && this.shop === to) return; // already in there
    const id = isWorkshop(to) ? benchToOpen(this.game, to, this.lastBench[to]) : to;
    if (this.active && this.activeId === id) return;
    this.closeMenu();
    if (this.active) {
      this.active.unmount();
      this.ac?.abort();
    }
    const view = this.views.get(id);
    if (!view) return;
    this.activeId = id;
    this.active = view;
    this.ac = new AbortController();
    this.stage.dataset.view = id;
    this.root.dataset.view = id;
    const shop = this.shop;
    const sign = shop && this.signs[shop];
    // the sign stays up while the player goes from bench to bench
    for (const el of [...this.stage.children]) if (el !== sign?.el) el.remove();
    if (shop && sign) {
      this.lastBench[shop] = id as BenchId;
      sign.select(id as BenchId);
      if (sign.el.isConnected) sign.sway();
      else this.stage.appendChild(sign.el);
    }
    this.stage.appendChild(view.el);
    this.relayout();
    view.mount(this.ac.signal);
    view.render();
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.tab')) {
      const on = b.dataset.view === (shop ?? id);
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    setText(this.titleEl, sceneOf(id).label);
    try {
      history.replaceState(null, '', `#${id}`);
    } catch {
      /* ignore */
    }
    this.refresh();
  }

  view(id: ViewId): View | undefined {
    return this.views.get(id);
  }

  get current(): ViewId {
    return this.activeId;
  }

  relayout(): void {
    if (this.game.saveState === 'moved') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const low = vw > vh && vh < 500;
    const mobile = low || vw <= 760 || vw / vh < 0.85;
    this.root.classList.toggle('mobile', mobile);
    this.root.classList.toggle('low', low);
    this.root.classList.toggle('desktop', !mobile);
    const rect = this.stage.getBoundingClientRect();
    const stageW = Math.max(1, Math.round(rect.width));
    const fullH = Math.max(1, Math.round(rect.height));
    // phone with the browser's own bars showing: slimmer panels, no repeated hints
    this.root.classList.toggle('short', mobile && fullH < 620);
    // on a low screen the header lies over the top of the stage, and the sign hangs in that same strip
    const top = low ? this.header.offsetHeight : this.shop ? this.signs[this.shop].el.offsetHeight : 0;
    const stageH = Math.max(1, fullH - top);
    this.layoutInfo = { mobile, low, vw, vh, stageW, stageH, artW: low ? stageW - LOW_SIDE : stageW };
    // Scene art at the largest whole-number scale that covers the stage.
    const tall = mobile && !low;
    const [aw, ah] = tall ? [98, 174] : [320, 178];
    const s = Math.max(1, Math.ceil(Math.max(stageW / aw, fullH / ah)));
    this.stage.style.backgroundImage = `url("${assetUrl(`${tall ? 'bgm' : 'bg'}_${sceneOf(this.activeId).bg}`)}")`;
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

  /** Header balance, and what is waiting in every workshop and at every bench. */
  refresh(): void {
    const g = this.game;
    if (g.saveState !== this.shownSaveState) this.showSaveState();
    if (g.saveState === 'moved') return;
    if (g.state.coins !== this.shownCoins) {
      const up = this.shownCoins >= 0 && g.state.coins > this.shownCoins;
      this.shownCoins = g.state.coins;
      setText(this.coinsEl.querySelector('.num')!, fmt(g.state.coins));
      if (up) replay(this.coinsEl, 'bump');
    }
    const waiting = benchCounts(g);
    if (this.shop) this.signs[this.shop].update(waiting);
    const counts: Partial<Record<NavId, number>> = {
      lapidary: WORKSHOPS.lapidary.reduce((n, id) => n + waiting[id], 0),
      forge: g.forge.lots().length,
      guild: g.guild.waiting(),
    };
    for (const [id, els] of this.badges) for (const el of els) setBadge(el, counts[id] ?? 0);
    this.active?.render();
    this.fit();
  }

  /** Say so when progress is not being saved, and for as long as that lasts. */
  private showSaveState(): void {
    const now = this.game.saveState;
    this.shownSaveState = now;
    if (now === 'moved') {
      this.leave();
      return;
    }
    this.menuBtn.classList.toggle('alarm', now !== 'ok');
    this.menuBtn.setAttribute('aria-label', now === 'ok' ? 'Settings' : 'Settings. Progress is not being saved');
    if (now === 'ok') this.toast('Saving works again.', 'good');
    else this.toast(`${NOT_SAVED[now]} You can export your save from the menu.`, 'bad', 8000);
  }

  /** The workshop is open in another tab now. This page stops, so it cannot save over what happens there. */
  private leave(): void {
    this.closeMenu();
    this.active?.unmount();
    this.ac?.abort();
    this.active = null;
    const back = button('Play here', { kind: 'gold', onClick: () => location.reload() });
    this.root.replaceChildren(
      h(
        'div',
        { class: 'moved panel', role: 'alertdialog', 'aria-label': 'Open in another tab' },
        h('h2', null, 'Open in another tab'),
        h('p', null, 'Your workshop is open in another tab or window, so this one has stopped. Nothing is lost.'),
        back,
      ),
    );
    this.root.classList.add('left');
    back.focus();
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

  private closeMenu(): void {
    if (this.menu.open) this.menu.close();
  }

  private openMenu(): void {
    const g = this.game;
    const soundText = () => (g.state.settings.sound ? 'Sound: on' : 'Sound: off');
    const sound = button(soundText(), {
      onClick: () => {
        g.setSound(!g.state.settings.sound);
        setSoundEnabled(g.state.settings.sound);
        unlockAudio();
        play('coin');
        setText(sound, soundText());
      },
    });
    // one box for everything that has to be confirmed or explained
    const box = h('div', { class: 'confirm', hidden: true, 'aria-live': 'polite' });
    const say = (text: string, yes?: { label: string; act: () => void }) => {
      clear(box);
      append(box, [
        h('p', null, text),
        yes && button(yes.label, { kind: 'gold', onClick: yes.act }),
        yes && button('Cancel', { onClick: () => (box.hidden = true) }),
      ]);
      box.hidden = false;
      box.scrollIntoView({ block: 'nearest' });
    };
    /** Another save is on now: begin at the front door. */
    const startOver = (text: string) => {
      this.lastBench = { lapidary: 'smash', forge: 'crush' };
      this.guildTab = 'orders';
      this.closeMenu();
      this.go('mine');
      this.toast(text, 'good');
    };
    const reset = () =>
      say('Erase every stone, gem, metal and coin, your rank, your tools and your logbook, and start over?', {
        label: 'Yes, reset',
        act: () => {
          g.resetSave(Math.floor(Math.random() * 2 ** 31));
          this.tips.reset();
          startOver('New workshop started.');
        },
      });
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Save file' });
    file.addEventListener('change', async () => {
      const picked = file.files?.[0];
      file.value = ''; // so that the same file can be picked again
      if (!picked) return;
      // a full workshop is well under 1 MB
      const r = readSave(picked.size < 10e6 ? await picked.text().catch(() => '') : '');
      if (!r.ok) {
        say(r.reason === 'newer' ? 'That save is from a newer version of the game. Reload the page and try again.' : 'That is not a Facetfall save.');
        return;
      }
      const left = r.lost ? ` Damaged and left out: ${r.lost}.` : '';
      say(`Replace this workshop with the one in the file? It has ${saveSummary(r.data)}.${left}`, {
        label: 'Yes, replace',
        act: () => {
          g.replaceSave(r.data);
          startOver('Save imported.');
        },
      });
    });
    clear(this.menu);
    append(this.menu, [
      h('div', { class: 'menu-title label' }, 'Workshop'),
      g.saveState === 'failed' || g.saveState === 'blocked' ? h('p', { class: 'warn' }, NOT_SAVED[g.saveState]) : null,
      h(
        'p',
        { class: 'menu-stats' },
        `Stones mined: ${g.state.stats.extracted} · Ores smelted: ${g.state.stats.smelted} · Cast: ${g.state.stats.cast} · Sold: ${g.state.stats.sold} · Bought: ${g.state.stats.bought} · Orders filled: ${g.state.guild.filled}`,
      ),
      sound,
      button('Show tips again', {
        onClick: () => {
          this.tips.reset();
          this.closeMenu();
          this.refresh();
        },
      }),
      h('p', null, 'Your save is only in this browser, and browsers can clear it. Export a copy now and then.'),
      h(
        'div',
        { class: 'menu-row' },
        button('Export', { cls: 'export-save', onClick: () => say(`Look for ${downloadSave(g)} in your downloads. You can import it here or on another device.`) }),
        button('Import', { cls: 'import-save', onClick: () => file.click() }),
      ),
      file,
      button('Reset save', { onClick: reset }),
      box,
      button('Close', { onClick: () => this.closeMenu() }),
    ]);
    if (!this.menu.open) this.menu.showModal();
  }
}

const NOT_SAVED: Record<'failed' | 'blocked', string> = {
  failed: 'Progress is not being saved: the storage of this browser is full.',
  blocked: 'Progress is not being saved: this browser blocks storage.',
};

/** "1,245 coins, 12 gems and stones, …": enough to tell one save from another. */
function saveSummary(d: SaveData): string {
  const n = (count: number, one: string, many = `${one}s`) => `${fmt(count)} ${count === 1 ? one : many}`;
  return [
    `the rank of ${RANKS[d.guild.rank]!.toLowerCase()}`,
    n(d.coins, 'coin'),
    n(Object.values(d.stones).filter((s) => s.owner === 'player').length, 'gem'),
    `${n(Object.keys(d.pieces).length, 'piece')} of jewellery`,
    `${n(countLogged(d.logbook), 'cut')} in the logbook`,
  ].join(', ');
}

/** Hand the save to the player as a file. Returns its name. */
function downloadSave(game: Game): string {
  const name = `facetfall-${new Date().toLocaleDateString('sv-SE')}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(game.state)], { type: 'application/json' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return name;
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
