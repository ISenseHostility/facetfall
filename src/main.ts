import '@fontsource/silkscreen/400.css';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/600.css';
import './styles.css';
import { Game } from './core/game';
import { SAVE_KEY, type StorageLike } from './core/save';
import { buildOre, buildShell, classify, gemMask } from './core/shell';
import { finishedMask } from './core/cut';
import { App } from './ui/app';
import { loadAssets } from './ui/assets';
import { CastView } from './ui/views/cast';
import { CollectionView } from './ui/views/collection';
import { CrushView } from './ui/views/crush';
import { CutView } from './ui/views/cut';
import { GrindView } from './ui/views/grind';
import { GuildView } from './ui/views/guild';
import { MarketView } from './ui/views/market';
import { MineView } from './ui/views/mine';
import { PolishView } from './ui/views/polish';
import { SeparateView } from './ui/views/separate';
import { SetView } from './ui/views/set';
import { SieveView } from './ui/views/sieve';
import { SmashView } from './ui/views/smash';
import { SmeltView } from './ui/views/smelt';
import { isPlace } from './ui/workshops';

/** The browser's storage, or null where it is blocked. A full one will do: the save in it can still be read. */
function storage(): StorageLike | null {
  try {
    localStorage.getItem(SAVE_KEY);
    return localStorage;
  } catch {
    return null;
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
    store?.removeItem(SAVE_KEY);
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
    tab: randomSeed().toString(16).padStart(9, '0'),
  });
  root.innerHTML = '';
  const app = new App(game, root);
  for (const V of [MineView, SmashView, CutView, PolishView, CrushView, GrindView, SieveView, SeparateView, SmeltView, CastView, SetView, MarketView, GuildView, CollectionView])
    app.register(new V(app));
  const start = location.hash.slice(1);
  app.go(isPlace(start) ? start : 'mine');
  // a font is only fetched for text that uses it, and lines break elsewhere once it is there
  document.fonts.addEventListener('loadingdone', () => app.relayout());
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
    setStep(): number | null {
      return (app.view('set') as SetView | undefined)?.liveStep ?? null;
    },
    /** Area of an ore lump under a native pixel: its number, or -1. */
    orePatch(id: string, x: number, y: number): number {
      const l = game.forge.lot(id);
      return l && x >= 0 && y >= 0 && x < 32 && y < 32 ? buildOre(l.seed, l.crush.variant).patch[y * 32 + x]! : -1;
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
