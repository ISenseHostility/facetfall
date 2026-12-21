import '@fontsource/silkscreen/400.css';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/600.css';
import './styles.css';
import { Game } from './core/game';
import { SAVE_KEY, type StorageLike } from './core/save';
import { buildShell, classify, gemMask } from './core/shell';
import { finishedMask } from './core/cut';
import { App, NAV, type ViewId } from './ui/app';
import { loadAssets } from './ui/assets';
import { CollectionView } from './ui/views/collection';
import { CutView } from './ui/views/cut';
import { MarketView } from './ui/views/market';
import { MineView } from './ui/views/mine';
import { PolishView } from './ui/views/polish';
import { SmashView } from './ui/views/smash';

function storage(): StorageLike {
  try {
    const k = '__facetfall_probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    const mem = new Map<string, string>();
    return {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
    };
  }
}

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! | 0;
}

async function boot(): Promise<void> {
  const root = document.getElementById('app')!;
  root.innerHTML = '<div class="boot">Loading workshop…</div>';
  const params = new URLSearchParams(location.search);
  const store = storage();
  if (params.has('reset')) {
    store.removeItem(SAVE_KEY);
    history.replaceState(null, '', location.pathname + location.hash);
  }
  await loadAssets();
  try {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  } catch {
    /* fonts are optional */
  }
  const game = new Game({
    storage: store,
    clock: { now: () => performance.now(), wall: () => Date.now() },
    seed: randomSeed(),
  });
  root.innerHTML = '';
  const app = new App(game, root);
  app.register(new MineView(app));
  app.register(new SmashView(app));
  app.register(new CutView(app));
  app.register(new PolishView(app));
  app.register(new MarketView(app));
  app.register(new CollectionView(app));
  const start = location.hash.slice(1) as ViewId;
  app.go(NAV.some((n) => n.id === start) ? start : 'mine');
  if (game.notice) app.toast(game.notice, 'bad', 7000);
  // Handle for debugging and automated browser checks. The probe only reads:
  // it answers what a native pixel shows, using the same functions as the game.
  const probe = {
    classify(id: string, x: number, y: number) {
      const s = game.stone(id);
      if (!s) return null;
      return classify(buildShell(s.seed, s.shell.variant), gemMask(s.species), new Set(s.shell.removed), x, y);
    },
    gemUnder(id: string, x: number, y: number): boolean {
      const s = game.stone(id);
      if (!s || x < 0 || y < 0 || x >= 32 || y >= 32) return false;
      return gemMask(s.species).data[y * 32 + x] === 1;
    },
    patchCount(id: string) {
      const s = game.stone(id);
      return s ? buildShell(s.seed, s.shell.variant).count : 0;
    },
    cutStep(): number | null {
      return (app.view('cut') as CutView | undefined)?.liveStep ?? null;
    },
    finishedMask(id: string) {
      const s = game.stone(id);
      return s && s.cut.shape ? Array.from(finishedMask(s.cut.shape, s.cut.facets)) : null;
    },
  };
  (window as unknown as { facetfall: unknown }).facetfall = { game, app, probe };
}

boot().catch((err: unknown) => {
  const root = document.getElementById('app');
  if (root) root.innerHTML = `<div class="boot">Could not start: ${String((err as Error)?.message ?? err)}</div>`;
  console.error(err);
});
