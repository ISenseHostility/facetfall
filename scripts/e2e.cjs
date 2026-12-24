#!/usr/bin/env node
/*
 * Browser play-through with real input (mouse on desktop, touch on a phone).
 *
 *   npm run build && npm run e2e
 *
 * Needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`
 * if your machine does not have it). Starts `vite preview` on E2E_PORT (default 4179)
 * unless E2E_URL points at a running server. Screenshots go to E2E_OUT (default
 * ./e2e-shots). E2E_DSF sets the device scale factor of the screenshots (default 1).
 * E2E_ONLY runs one part: desktop, mobile, reduced, next, phones, low, saves, forge,
 * forge-mobile, ores, ores-mobile, forge-phones, forge-low, guild or guild-mobile ("low" is
 * a phone on its side).
 * Give each its own E2E_PORT and E2E_OUT to run several at once.
 *
 * The page exposes window.facetfall = { game, app, probe }. The script reads game
 * state to check results and uses probe.classify only to choose where to aim; every
 * action itself is a real pointer or touch event.
 */
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.E2E_PORT || 4179);
const BASE = process.env.E2E_URL || `http://localhost:${PORT}/`;
const OUT = path.resolve(process.env.E2E_OUT || path.join(ROOT, 'e2e-shots'));
const DSF = Number(process.env.E2E_DSF || 1);
const ONLY = process.env.E2E_ONLY || '';

let failures = 0;
let section = '';
function check(cond, msg) {
  console.log(`${cond ? '  ok  ' : '  FAIL'} ${section}: ${msg}`);
  if (!cond) failures++;
  return cond;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ server

async function reachable(url) {
  try {
    const r = await fetch(url);
    return r.ok;
  } catch {
    return false;
  }
}

async function startServer() {
  if (process.env.E2E_URL) return null;
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('Run `npm run build` first.');
  const vite = path.join(ROOT, 'node_modules', '.bin', 'vite');
  // --bypass-lock: Vite otherwise refuses while another preview of this project runs
  const proc = spawn(vite, ['preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 100; i++) {
    if (await reachable(BASE)) return proc;
    await sleep(100);
  }
  proc.kill();
  throw new Error(`preview server did not start on ${BASE}`);
}

// ------------------------------------------------------------------ input

class Input {
  constructor(page, touch, cdp) {
    this.page = page;
    this.touch = touch;
    this.cdp = cdp;
  }
  async touchEvent(type, points) {
    await this.cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 4, radiusY: 4, force: 1 })),
    });
  }
  async tap(x, y) {
    if (this.touch) {
      await this.touchEvent('touchStart', [{ x, y }]);
      await this.touchEvent('touchEnd', []);
    } else {
      await this.page.mouse.click(x, y);
    }
  }
  async down(x, y) {
    if (this.touch) await this.touchEvent('touchStart', [{ x, y }]);
    else {
      await this.page.mouse.move(x, y);
      await this.page.mouse.down();
    }
  }
  async move(x, y) {
    if (this.touch) await this.touchEvent('touchMove', [{ x, y }]);
    else await this.page.mouse.move(x, y);
  }
  async up() {
    if (this.touch) await this.touchEvent('touchEnd', []);
    else await this.page.mouse.up();
  }
  /** Press, wait `ms`, optionally slide to `off`, release. */
  async hold(x, y, ms, off) {
    await this.down(x, y);
    if (ms > 0) await sleep(ms);
    if (off) await this.move(off.x, off.y);
    await this.up();
  }
}

// ------------------------------------------------------------------ helpers

const S = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.facetfall.game.state)));
const stoneOf = async (page, id) => (await S(page)).stones[id];
const scoreOf = (stone) => Math.max(0, Math.min(stone.maxScore, stone.maxScore - stone.damage.reduce((a, d) => a + d.amount, 0)));
const gradeOf = (s) => (s >= 95 ? 'S' : s >= 85 ? 'A' : s >= 70 ? 'B' : s >= 55 ? 'C' : s >= 40 ? 'D' : 'F');
const BASE_COINS = {
  agate: 15, lapis: 20, turquoise: 35, amethyst: 55, garnet: 75, topaz: 125,
  opal: 180, aquamarine: 250, sapphire: 700, emerald: 850, ruby: 1100, diamond: 1600,
  labradorite: 25, citrine: 50, moonstone: 65, peridot: 130, tourmaline: 220, moissanite: 340, tanzanite: 390,
  pinkdiamond: 9000,
};
const RARE_TAG = { ruby: 'Very rare', diamond: 'Very rare', pinkdiamond: 'Ultra rare' };
/** Coin amounts as the UI shows them (thousands separator). */
const coinText = (n) => Math.round(n).toLocaleString('en-US');
const SPECIES_NAME = /ruby|sapphire|emerald|amethyst|diamond|topaz|garnet|aquamarine|opal|turquoise|agate|lapis|moonstone|labradorite|tourmaline|citrine|peridot|tanzanite|moissanite/i;
const CUT_COUNT = 20;
const sellPrice = (sp, score) => Math.round(BASE_COINS[sp] * (0.25 + 1.75 * (score / 100) ** 2));

const BENCHES = { lapidary: ['smash', 'cut', 'polish'], forge: ['crush', 'grind', 'sieve', 'separate', 'smelt', 'cast', 'set'] };

/** To a screen the way a player goes there: its tab, and for a bench then its place on the sign. */
async function go(page, input, view, mobile) {
  const shop = Object.keys(BENCHES).find((k) => BENCHES[k].includes(view)) ?? null;
  const sel = `${mobile ? '.tabbar' : '.tabs'} .tab[data-view="${shop ?? view}"]`;
  const press = async (box) => input.tap(box.x + box.width / 2, box.y + box.height / 2);
  await press(await page.locator(sel).boundingBox());
  // a workshop opens the bench where work is waiting
  await page.waitForFunction((v) => v.includes(window.facetfall.app.current), BENCHES[shop ?? view] ?? [view]);
  if (shop && (await page.evaluate(() => window.facetfall.app.current)) !== view) {
    await sleep(700); // the sign has come to rest
    await press(await page.locator(`.sign-step[data-step="${view}"]`).boundingBox());
    await page.waitForFunction((v) => window.facetfall.app.current === v, view);
  }
  await sleep(120);
}

/** The sign of a workshop: all its benches in order, on chains from the ceiling, clear of the bench below. */
async function signCheck(page, shop, view) {
  await sleep(700);
  const r = await page.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    const stage = box('.stage');
    const board = box('.sign-board');
    const steps = [...document.querySelectorAll('.sign-step')];
    return {
      steps: steps.map((e) => e.dataset.step),
      on: steps.filter((e) => e.getAttribute('aria-current')).map((e) => e.dataset.step),
      hangs: board.top - stage.top,
      chains: [...document.querySelectorAll('.sign-chain')].map((e) => e.getBoundingClientRect()).filter((c) => c.height && c.top <= stage.top && c.bottom >= board.top - 4).length,
      inside: board.left >= 0 && board.right <= innerWidth,
      clear: box('.view').top - board.bottom,
      small: steps.filter((e) => e.getBoundingClientRect().width < 40 || e.getBoundingClientRect().height < 44).length,
    };
  });
  check(JSON.stringify(r.steps) === JSON.stringify(BENCHES[shop]) && r.on.join() === view, `the ${shop} sign shows its benches, ${view} lit (${r.steps.join(' ')})`);
  const low = await page.evaluate(() => !!document.querySelector('.app.low')); // there it stands in the header strip
  check((low ? r.chains === 0 : r.chains === 2 && r.hangs > 0) && r.inside && r.clear >= -1 && !r.small, `the sign hangs from the ceiling on two chains (${JSON.stringify({ ...r, steps: undefined })})`);
}

/** What just turned up has landed: from here on it is where it is measured. */
async function atRest(page) {
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity && !a.effect.target.matches('.pop, .hammer')));
}

async function tapLocator(page, input, locator) {
  await locator.scrollIntoViewIfNeeded();
  await atRest(page);
  const box = await locator.boundingBox();
  if (!box) throw new Error('element not visible');
  await input.tap(box.x + box.width / 2, box.y + box.height / 2);
}

async function shot(page, name) {
  await atRest(page);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  await layoutCheck(page, name);
}

async function seedForSpecies(page, species) {
  return page.evaluate((species) => {
    const g = window.facetfall.game;
    for (let seed = 1; seed < 2000; seed++) {
      g.resetSave(seed);
      g.mineTap(0);
      g.mineTap(5000);
      const r = g.extract(10000);
      if (r.ok && r.stone.species === species) {
        g.resetSave(seed);
        return seed;
      }
    }
    return null;
  }, species);
}

// ------------------------------------------------------------------ mine

async function wallPoints(page) {
  // opaque wall pixels (in canvas px) with opaque neighbours, read before any effect is drawn
  return page.evaluate(() => {
    const c = document.querySelector('.wall-canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const a = (x, y) => (x < 0 || y < 0 || x >= c.width || y >= c.height ? 0 : d[(y * c.width + x) * 4 + 3]);
    const on = [];
    const off = [];
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        if (a(x, y) === 255 && a(x - 2, y) && a(x + 2, y) && a(x, y - 2) && a(x, y + 2)) on.push([x, y]);
        else if (a(x, y) === 0 && a(x - 1, y) === 0 && a(x + 1, y) === 0) off.push([x, y]);
      }
    return { w: c.width, on, off };
  });
}

async function wallClient(page, pt) {
  const r = await page.locator('.wall-canvas').boundingBox();
  const s = r.width / (await page.evaluate(() => document.querySelector('.wall-canvas').width));
  return { x: r.x + (pt[0] + 0.5) * s, y: r.y + (pt[1] + 0.5) * s };
}

async function mine(page, input, { taps, mobile, label }) {
  section = `${label} mine`;
  const pts = await wallPoints(page);
  check(pts.on.length > 1000, `wall has rock pixels to tap (${pts.on.length})`);
  const face = await page.evaluate(() => [document.querySelector('.wall-canvas').width, document.querySelector('.wall-canvas').height]);
  check(face[0] - face[1] === 152 - 104, `the wall lies on its long side, on every screen (${face.join('x')})`);
  const pick = (i) => pts.on[(i * 7919) % pts.on.length];
  // off-wall and UI presses do nothing
  if (pts.off.length) {
    const p = await wallClient(page, pts.off[0]);
    await input.tap(p.x, p.y);
  }
  await tapLocator(page, input, page.locator('.mine-status'));
  let st = await page.evaluate(() => window.facetfall.game.mining.snapshot(performance.now()));
  check(!st.started && st.live === 0, 'off-wall and UI presses do not start an attempt');
  if (mobile) await tipCheck(page, `${label} mine`, '.wall-canvas');
  const wall0 = await boxOf(page, '.wall-canvas');
  // first press: a long drag still counts once
  const a = await wallClient(page, pick(1));
  await input.down(a.x, a.y);
  for (let i = 1; i <= 6; i++) {
    await input.move(a.x + i * 6, a.y + i * 3);
    await sleep(25);
  }
  await input.up();
  st = await page.evaluate(() => window.facetfall.game.mining.snapshot(performance.now()));
  check(st.started && st.live === 1, `one press (held and dragged) counts once (live=${st.live})`);
  if (mobile) check((await boxOf(page, '.wall-canvas')) === wall0, 'the wall does not move when the digging starts');
  const t0 = Date.now();
  await sleep(300);
  // spread the taps over ~7 s by the clock (touch dispatch is slower than mouse)
  const t1 = Date.now();
  for (let i = 0; i < taps; i++) {
    const due = t1 + (i * 7000) / taps;
    if (Date.now() < due) await sleep(due - Date.now());
    const p = await wallClient(page, pick(i + 2));
    await input.tap(p.x, p.y);
  }
  await sleep(80); // the counter redraws on the next animation frame
  const live = Number(await page.locator('.mine-status .num.big').first().textContent());
  check(live === taps + 1, `live counter shows every tap (${live} = ${taps + 1})`);
  check(await page.locator('.extract').isDisabled(), `Extract is locked before 10 s (${Date.now() - t0 + 300} ms in)`);
  if (mobile) await shot(page, `${label}-mine`);
  else await shot(page, `${label}-mine`);
  await page.waitForFunction(() => !document.querySelector('.extract').disabled, null, { polling: 'raf', timeout: 15000 });
  const before = Object.keys((await S(page)).stones).length;
  await tapLocator(page, input, page.locator('.extract'));
  await page.waitForSelector('.reward:not([hidden])');
  const s = await S(page);
  const ids = Object.keys(s.stones);
  check(ids.length === before + 1, 'exactly one stone extracted');
  const stone = s.stones[s.active.smash];
  const expect = Math.min(100, Math.round((100 * taps) / 70));
  check(stone.miningTaps === taps, `the starting press expired at 10 s; ${taps} live taps stored (got ${stone.miningTaps})`);
  check(stone.maxScore === expect, `maxScore ${stone.maxScore} = ${expect}`);
  const snap = await page.evaluate(() => window.facetfall.game.mining.snapshot(performance.now()));
  check(!snap.started && snap.live === 0, 'window cleared after extraction');
  // a second extract cannot reuse the taps
  const again = await page.evaluate(() => window.facetfall.game.extract(performance.now()));
  check(!again.ok, `a second extraction is refused (${again.reason})`);
  await shot(page, `${label}-mine-reward`);
  return stone.id;
}

// ------------------------------------------------------------------ smash

async function smashGeom(page) {
  await atRest(page);
  const r = await page.locator('.stone-canvas').boundingBox();
  const n = await page.evaluate(() => document.querySelector('.stone-canvas').width);
  const s = r.width / n;
  const m = (n - 32) / 2;
  return { at: (x, y) => ({ x: r.x + (x + m + 0.5) * s, y: r.y + (y + m + 0.5) * s }), scale: s, m };
}

async function classifyAll(page, id) {
  return page.evaluate((id) => {
    const out = [];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) out.push(window.facetfall.probe.classify(id, x, y));
    return out;
  }, id);
}

function patchTargets(cls) {
  // per patch: the rock pixel deepest inside it (farthest from any other kind)
  const byPatch = new Map();
  for (let i = 0; i < cls.length; i++) {
    const c = cls[i];
    if (c.kind !== 'rock') continue;
    const x = i % 32;
    const y = Math.floor(i / 32);
    let d = 0;
    for (let r = 1; r < 6; r++) {
      let ok = true;
      for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
        const xx = x + dx;
        const yy = y + dy;
        const o = xx < 0 || yy < 0 || xx >= 32 || yy >= 32 ? null : cls[yy * 32 + xx];
        if (!o || o.kind !== 'rock' || o.patch !== c.patch) ok = false;
      }
      if (!ok) break;
      d = r;
    }
    const best = byPatch.get(c.patch);
    if (!best || d > best.d) byPatch.set(c.patch, { x, y, d });
  }
  return byPatch;
}

async function smash(page, input, id, { mobile, label, gemHits, retapSame }) {
  section = `${label} smash`;
  await page.waitForFunction((id) => window.facetfall.app.current === 'smash' && window.facetfall.game.state.active.smash === id, id);
  await sleep(150);
  let cls = await classifyAll(page, id);
  check(cls.filter((c) => c.kind === 'gem').length === 0, 'no crystal is visible before the first hit');
  check(!(await page.locator('.stone-name').textContent()).match(SPECIES_NAME), 'species is hidden while sealed');
  await shot(page, `${label}-smash-sealed`);
  if (mobile) await tipCheck(page, `${label} smash`, '.stone-canvas');
  const count = await page.evaluate((id) => window.facetfall.probe.patchCount(id), id);
  check(count >= 8 && count <= 12, `shell has about 10 patches (${count})`);
  const geom = await smashGeom(page);
  check(geom.scale >= 6, `stone drawn large enough to hit (${geom.scale}x)`);
  // transparent pixel: nothing happens
  const emptyIdx = cls.findIndex((c) => c.kind === 'empty');
  const e = geom.at(emptyIdx % 32, Math.floor(emptyIdx / 32));
  let before = await stoneOf(page, id);
  await input.tap(e.x, e.y);
  await sleep(60);
  let after = await stoneOf(page, id);
  check(after.shell.removed.length === 0 && after.damage.length === before.damage.length, 'tap on empty space does nothing');
  // rock patch covering the most gem: one tap removes the whole patch
  const gemPix = new Set();
  for (let i = 0; i < 1024; i++) if (cls[i].kind === 'rock') gemPix.add(i);
  const targets = patchTargets(cls);
  let first = [...targets.keys()][0];
  let t = targets.get(first);
  if (retapSame) {
    // strike where the gem lies underneath, so the same spot is gem right after
    const under = await page.evaluate(({ id, cls }) => {
      for (let i = 0; i < 1024; i++) {
        const c = cls[i];
        const x = i % 32;
        const y = Math.floor(i / 32);
        if (c.kind !== 'rock' || !window.facetfall.probe.gemUnder(id, x, y)) continue;
        let deep = true;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const o = cls[(y + dy) * 32 + x + dx];
          if (!o || o.kind !== 'rock' || o.patch !== c.patch) deep = false;
        }
        if (deep) return { x, y, patch: c.patch };
      }
      return null;
    }, { id, cls });
    if (check(!!under, 'found rock with gem underneath')) {
      first = under.patch;
      t = { x: under.x, y: under.y };
      targets.set(first, t);
    }
  }
  const p = geom.at(t.x, t.y);
  const score0 = scoreOf(after);
  await input.tap(p.x, p.y);
  await sleep(80);
  after = await stoneOf(page, id);
  check(after.shell.removed.length === 1 && after.shell.removed[0] === first, `one rock tap removes exactly that patch (${after.shell.removed})`);
  check(scoreOf(after) === score0, 'rock tap costs nothing');
  cls = await classifyAll(page, id);
  check((await page.locator('.stone-name').textContent()).match(SPECIES_NAME), 'species revealed once the shell opens');
  {
    const sp = (await stoneOf(page, id)).species;
    const want = RARE_TAG[sp];
    const tag = page.locator('.smash-side .rare-tag');
    check((await tag.isVisible()) === !!want, `rare tag ${want ? 'shown' : 'hidden'} for ${sp}`);
    if (want) check((await tag.textContent()) === want, `tag reads ${want}`);
  }
  if (retapSame) {
    // the pixel just exposed under the strike, if it is gem, must now hurt
    const c = await page.evaluate(({ id, x, y }) => window.facetfall.probe.classify(id, x, y), { id, x: t.x, y: t.y });
    if (c.kind === 'gem') {
      await input.tap(p.x, p.y);
      await sleep(80);
      const s2 = await stoneOf(page, id);
      check(scoreOf(s2) === score0 - 5 && s2.shell.removed.length === 1, 're-tapping the newly exposed gem pixel costs 5 and clears nothing');
      gemHits -= 1;
    } else check(false, `strike pixel should be gem after the patch fell (${c.kind})`);
  }
  for (let k = 0; k < gemHits; k++) {
    const gi = cls.findIndex((c) => c.kind === 'gem');
    if (!check(gi >= 0, 'an exposed gem pixel exists')) break;
    const g = geom.at(gi % 32, Math.floor(gi / 32));
    const sBefore = scoreOf(await stoneOf(page, id));
    const removedBefore = (await stoneOf(page, id)).shell.removed.length;
    await input.tap(g.x, g.y);
    await sleep(80);
    const s3 = await stoneOf(page, id);
    check(scoreOf(s3) === sBefore - 5, `exposed gem hit costs 5 (${sBefore} → ${scoreOf(s3)})`);
    check(s3.shell.removed.length === removedBefore, 'gem hit clears no rock');
    check(s3.damage.at(-1).note.includes('−5'), `feedback note "${s3.damage.at(-1).note}"`);
  }
  // half the shell, then reload
  const order = [...targets.keys()].filter((k) => k !== first);
  const half = Math.floor(order.length / 2);
  for (let i = 0; i < half; i++) {
    const q = targets.get(order[i]);
    const pt = geom.at(q.x, q.y);
    await input.tap(pt.x, pt.y);
    await sleep(70);
  }
  const mid = await stoneOf(page, id);
  check(mid.shell.removed.length === half + 1, `${half + 1} patches removed by ${half + 1} rock taps`);
  await shot(page, `${label}-smash-open`);
  await page.reload();
  await page.waitForFunction(() => window.facetfall && window.facetfall.app.current === 'smash');
  await sleep(200);
  const re = await stoneOf(page, id);
  check(JSON.stringify(re.shell.removed) === JSON.stringify(mid.shell.removed) && re.species === mid.species && re.maxScore === mid.maxScore, 'half-open shell survives reload unchanged');
  check(scoreOf(re) === scoreOf(mid), 'score survives reload');
  // resize mid-action, then make sure one tap still lands exactly once
  const vp = page.viewportSize();
  await page.setViewportSize({ width: Math.round(vp.width * 0.8), height: Math.round(vp.height * 0.9) });
  await sleep(150);
  await page.setViewportSize(vp);
  await sleep(150);
  const geom2 = await smashGeom(page);
  for (let i = half; i < order.length; i++) {
    const q = targets.get(order[i]);
    const pt = geom2.at(q.x, q.y);
    const b = await stoneOf(page, id);
    await input.tap(pt.x, pt.y);
    await sleep(70);
    const a2 = await stoneOf(page, id);
    if (i === half) check(a2.shell.removed.length === b.shell.removed.length + 1 && a2.damage.length === b.damage.length, 'after resize one tap = one patch, no duplicate listener');
  }
  const done = await stoneOf(page, id);
  check(done.stage === 'rough' && done.shell.removed.length === count, `all ${count} patches gone; stage ${done.stage}`);
  const vis = await page.locator('.actions button', { hasText: 'Cut' }).count();
  check(vis === 1, 'Cut offered when the shell is gone');
  check((await page.locator('.actions button', { hasText: /Next geode|Mine more/ }).count()) === 1, 'Next geode / Mine more offered');
  // further taps do nothing
  const c0 = geom2.at(15, 16);
  await input.tap(c0.x, c0.y);
  await sleep(60);
  check(scoreOf(await stoneOf(page, id)) === scoreOf(done), 'hits are disabled after the shell is gone');
  await shot(page, `${label}-smash-done`);
  await tapLocator(page, input, page.locator('.actions button', { hasText: 'Cut' }));
  await page.waitForFunction(() => window.facetfall.app.current === 'cut');
  return scoreOf(done);
}

// ------------------------------------------------------------------ tips

/** Phone: the first-time tip is showing, and covers neither the art nor any control. */
async function tipCheck(page, what, art) {
  await atRest(page);
  const r = await page.evaluate((art) => {
    const tip = document.querySelector('.tip-card:not([hidden])');
    if (!tip) return null;
    const t = tip.getBoundingClientRect();
    const hit = [];
    for (const el of document.querySelectorAll(`${art}, .stage .panel, .stage .cut-bar, .stage .btn, .stage .hint, .topbar, .tabbar`)) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      if (t.left < b.right - 1 && b.left < t.right - 1 && t.top < b.bottom - 1 && b.top < t.bottom - 1) hit.push(el.className);
    }
    const a = document.querySelector(art).getBoundingClientRect();
    return { hit, art: Math.round(a.width), h: Math.round(t.height) };
  }, art);
  check(!!r && r.hit.length === 0, `${what}: the tip covers nothing ${JSON.stringify(r)}`);
  return r;
}

const boxOf = (page, sel) => page.locator(sel).first().evaluate((e) => JSON.stringify(e.getBoundingClientRect()));

// ------------------------------------------------------------------ cut

async function holdButton(page) {
  const b = await page.locator('.hold-btn').boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
}

async function waitReady(page, id, n) {
  // wait until the facet is stored and the rotation has finished
  await page.waitForFunction(({ id, n }) => window.facetfall.game.state.stones[id].cut.facets.length >= n, { id, n });
  await sleep(1250);
}

const msForStep = (step) => (step + 0.5) * 40;

/** Every visible control and canvas must sit inside the stage (nothing under the tab bar or off-screen). */
async function layoutCheck(page, what) {
  const bad = await page.evaluate(() => {
    const stage = document.querySelector('.stage').getBoundingClientRect();
    const out = [];
    for (const el of document.querySelectorAll('.stage button, .stage canvas, .stage .bar, .stage .rows')) {
      if (el.closest('.rows') && !el.classList.contains('rows')) continue; // scrolls inside the list
      if (el.closest('dialog')) continue; // on top of everything: see dialogCheck
      const shelf = el.closest('.low .grid-panel, .low .detail-panel'); // these scroll by themselves
      if (shelf && shelf !== el && shelf.scrollHeight > shelf.clientHeight + 1 && shelf.scrollWidth <= shelf.clientWidth) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      if (r.left < stage.left - 1 || r.right > stage.right + 1 || r.top < stage.top - 1 || r.bottom > stage.bottom + 1)
        out.push(`${el.className || el.tagName} [${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}]`);
    }
    return out;
  });
  // things go by their names: an ID in the text, a tooltip or a label is a slip
  const ids = await page.evaluate(() => {
    const text = [document.body.innerText, ...[...document.querySelectorAll('[title], [aria-label]')].flatMap((e) => [e.title, e.getAttribute('aria-label') ?? ''])];
    return text.flatMap((t) => t.match(/\b[A-Z]{2}-\d{3,}(-\w+)?/g) ?? []);
  });
  const prev = section;
  section = 'layout';
  if (ids.length) check(false, `${what}: no item IDs on screen ${JSON.stringify(ids)}`);
  check(bad.length === 0, `${what}: controls inside the stage ${bad.length ? JSON.stringify(bad) : ''}`);
  section = prev;
}

/** The open cut dialog: on screen as a whole, every card visible without scrolling, nothing overlapping. */
async function dialogCheck(page, what) {
  await atRest(page);
  const r = await page.evaluate(() => {
    const d = document.querySelector('.cut-dialog').getBoundingClientRect();
    const g = document.querySelector('.cut-grid');
    const gr = g.getBoundingClientRect();
    const cards = [...g.querySelectorAll('.shape-card')].map((c) => c.getBoundingClientRect());
    const out = cards.filter((c) => c.left < gr.left - 1 || c.right > gr.right + 1 || c.top < gr.top - 1 || c.bottom > gr.bottom + 1).length;
    const wide = [...g.querySelectorAll('.shape-name')].filter((n) => n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().width > cards[0].width + 1).length;
    return { inside: d.left >= 0 && d.top >= 0 && d.right <= innerWidth && d.bottom <= innerHeight, scroll: g.scrollHeight - g.clientHeight, out, wide, n: cards.length };
  });
  check(r.inside && r.n === CUT_COUNT, `${what}: the dialog with all ${r.n} cuts is on screen`);
  check(r.scroll <= 0 && r.out === 0 && r.wide === 0, `${what}: every cut is visible without scrolling (${JSON.stringify(r)})`);
}

/** Pick a cut the way a player does: open the grid, press the card. Returns the number of facets. */
async function pickCut(page, input, id, shape, onOpen) {
  await tapLocator(page, input, page.locator('.cut-choice'));
  await page.waitForSelector('.cut-dialog[open]');
  await atRest(page);
  if (onOpen) await onOpen();
  const card = page.locator(`.shape-card[data-shape="${shape}"]`);
  const [, label, n] = /^(.*), (\d+) facets/.exec(await card.getAttribute('aria-label'));
  await tapLocator(page, input, card);
  await sleep(150);
  check((await page.locator('.cut-dialog[open]').count()) === 0, 'picking a cut closes the dialog');
  const s = await stoneOf(page, id);
  check(s.cut.shape === shape && (await page.locator('.choice-name').textContent()) === label, `cut chosen: ${s.cut.shape} (${n} facets), shown on the bench as ${label}`);
  return Number(n);
}

async function cut(page, input, id, { label, shape, plan, mobile }) {
  section = `${label} cut`;
  await sleep(150);
  await shot(page, `${label}-cut-pick`);
  // pressing before a shape is chosen does nothing
  let hb = await holdButton(page);
  await input.hold(hb.x, hb.y, 100);
  check((await stoneOf(page, id)).cut.facets.length === 0, 'no facet without a shape');
  // change of mind: pick one, open the grid again, close it, then take the real one
  await pickCut(page, input, id, 'square', async () => {
    await dialogCheck(page, label);
    await page.screenshot({ path: path.join(OUT, `${label}-cut-dialog.png`) });
  });
  await tapLocator(page, input, page.locator('.cut-choice'));
  await page.waitForSelector('.cut-dialog[open]');
  check((await page.locator('.shape-card[aria-pressed="true"]').getAttribute('data-shape')) === 'square', 'the grid marks the current cut');
  await tapLocator(page, input, page.locator('.dialog-close'));
  await sleep(150);
  check((await page.locator('.cut-dialog[open]').count()) === 0 && (await stoneOf(page, id)).cut.shape === 'square', 'closing the grid keeps the current cut');
  // the other ways out: a press beside the dialog and, with a keyboard, Escape
  const ways = [['a press beside the grid', () => (mobile ? input.tap(2, 2) : page.mouse.click(4, 400))]];
  if (!mobile) ways.push(['Escape', () => page.keyboard.press('Escape')]);
  for (const [how, leave] of ways) {
    await tapLocator(page, input, page.locator('.cut-choice'));
    await page.waitForSelector('.cut-dialog[open]');
    await leave();
    await sleep(150);
    check((await page.locator('.cut-dialog[open]').count()) === 0 && (await stoneOf(page, id)).cut.shape === 'square', `${how} closes it too, and the cut stays`);
  }
  if (!mobile) {
    // Space picks the focused cut and must not start the marker behind the grid
    await tapLocator(page, input, page.locator('.cut-choice'));
    await page.waitForSelector('.cut-dialog[open]');
    await page.keyboard.down('Space');
    await sleep(80);
    const held = await page.evaluate(() => window.facetfall.probe.cutStep());
    await page.keyboard.up('Space');
    await sleep(150);
    const s0 = await stoneOf(page, id);
    check(held === null && s0.cut.facets.length === 0 && (await page.locator('.cut-dialog[open]').count()) === 0, 'Space in the grid picks a cut without cutting');
  }
  const n = await pickCut(page, input, id, shape);
  let s = await stoneOf(page, id);
  if (mobile) await tipCheck(page, `${label} cut`, '.work-canvas');
  check((await page.locator('.facet-pips > *').count()) === n, 'one pip per facet');
  const score0 = scoreOf(s);
  let reds = 0;
  let okays = 0;
  for (let i = 0; i < n; i++) {
    s = await stoneOf(page, id);
    const zone = await page.evaluate((id) => window.facetfall.game.zoneFor(window.facetfall.game.state.stones[id]), id);
    const kind = plan[i] ?? 'green';
    hb = await holdButton(page);
    // Release by watching the marker the player sees: wait for a step, then let go.
    // The release lands a step or two later (input latency), still inside the 6-step zone.
    const waitStep = (target) =>
      page.waitForFunction((t) => (window.facetfall.probe.cutStep() ?? -1) >= t, target, { polling: 'raf', timeout: 5000 });
    // aim at the first green (perfect) step: the release lands on it or a step later
    const green = zone.perfectStart;
    if (kind === 'button') {
      // the finger stays on the button for the whole hold; the phone's own long press must stay out of it
      await page.evaluate(() => {
        window.__hold = [];
        for (const t of ['touchstart', 'contextmenu', 'pointercancel', 'lostpointercapture', 'pointerup'])
          window.addEventListener(t, (e) => window.__hold.push(`${t}:${e.target.className}:${e.defaultPrevented}`), { once: t === 'touchstart' });
      });
      await input.down(hb.x, hb.y);
      await sleep(60);
      check((await page.locator('.hold-label').textContent()) === 'Release on green' && (await page.evaluate(() => window.facetfall.probe.cutStep())) !== null, 'pressing the button itself starts the marker');
      await waitStep(green);
      await input.up();
      const all = await page.evaluate(() => window.__hold);
      const ev = all.slice(0, all.findIndex((e) => e.startsWith('pointerup'))); // the release itself ends the capture
      check(ev.length === 1 && /^touchstart:.*hold-btn.*:true$/.test(ev[0]), `the hold on the button is never taken over by the browser (${ev.join(' ')})`);
    } else if (kind === 'instant') {
      await input.hold(hb.x, hb.y, 0);
    } else if (kind === 'early') {
      await input.down(hb.x, hb.y);
      await waitStep(Math.max(0, zone.start - 3));
      await input.up();
    } else if (kind === 'off-button') {
      await input.down(hb.x, hb.y);
      await input.move(hb.x, hb.y - 220); // slide well off the button
      await waitStep(green);
      await input.move(5, 5);
      await input.up();
    } else if (kind === 'cancel-then-green') {
      await input.down(hb.x, hb.y);
      await sleep(200);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await sleep(50);
      await input.up();
      await sleep(150);
      check((await stoneOf(page, id)).cut.facets.length === i, 'focus loss cancels the hold; the release commits nothing');
      await input.down(hb.x, hb.y);
      await waitStep(green);
      await input.up();
    } else if (kind === 'leave-then-green') {
      await input.down(hb.x, hb.y);
      await sleep(250);
      await page.evaluate(() => window.facetfall.app.go('polish'));
      await sleep(80);
      await input.up();
      await page.evaluate(() => window.facetfall.app.go('cut'));
      await sleep(200);
      check((await stoneOf(page, id)).cut.facets.length === i, 'leaving Cut mid-hold commits nothing and leaves no stuck hold');
      hb = await holdButton(page);
      await input.down(hb.x, hb.y);
      await waitStep(green);
      await input.up();
    } else if (kind === 'two-finger') {
      // Chromium's CDP: touchStart lists the points down, touchEnd the points lifted
      const f1 = { x: hb.x, y: hb.y, id: 1 };
      const f2 = { x: hb.x + 30, y: hb.y, id: 2 };
      await input.touchEvent('touchStart', [f1]);
      await sleep(40);
      await input.touchEvent('touchStart', [f1, f2]);
      await sleep(60);
      await input.touchEvent('touchEnd', [f2]); // second finger lifts first
      await sleep(60);
      check((await stoneOf(page, id)).cut.facets.length === i, 'a second finger lifting commits nothing');
      await waitStep(green);
      await input.touchEvent('touchEnd', []);
    } else if (kind === 'okay') {
      // release as soon as orange starts: lands in the orange (okay) half
      await input.down(hb.x, hb.y);
      await waitStep(zone.start);
      await input.up();
    } else {
      await input.down(hb.x, hb.y);
      await waitStep(green);
      await input.up();
    }
    // input during the result/rotation is ignored
    if (i === 1) {
      await sleep(30);
      await input.hold(hb.x, hb.y, 40);
    }
    await waitReady(page, id, i + 1);
    s = await stoneOf(page, id);
    check(s.cut.facets.length === i + 1, `facet ${i + 1}: exactly one facet per release (${s.cut.facets.length})`);
    const f = s.cut.facets[i];
    const want = kind === 'instant' || kind === 'early' ? 'rough' : kind === 'okay' ? 'okay' : 'perfect';
    const drawn = f.step < zone.start || f.step > zone.end ? 'rough' : f.step < zone.perfectStart ? 'okay' : 'perfect';
    const got = !f.green ? 'rough' : f.okay ? 'okay' : 'perfect';
    check(got === drawn, `facet ${i + 1}: scored on the drawn step ${f.step} (orange ${zone.start}-${zone.perfectStart - 1}, green ${zone.perfectStart}-${zone.end}) → ${got}`);
    check(got === want, `facet ${i + 1} (${kind}) came out ${want}`);
    const pip = page.locator('.facet-pips .pip').nth(i);
    check((await pip.textContent()) === { perfect: '✓', okay: '≈', rough: '✕' }[got], `facet ${i + 1} pip shows ${got}`);
    if (got === 'rough') reds++;
    if (got === 'okay') okays++;
    if (i === 0 && mobile === false) await shot(page, `${label}-cut-mid`);
  }
  s = await stoneOf(page, id);
  check(s.stage === 'cut' && s.cut.facets.length === n, `finished after exactly ${n} releases`);
  check(scoreOf(s) === score0 - 4 * reds - 2 * okays, `${reds} red facets cost ${4 * reds}, ${okays} orange cost ${2 * okays} (${score0} → ${scoreOf(s)})`);
  // more presses do nothing
  hb = await holdButton(page).catch(() => null);
  if (hb && (await page.locator('.hold-btn').isVisible())) {
    await input.hold(hb.x, hb.y, 300);
    check((await stoneOf(page, id)).cut.facets.length === n, 'no facet beyond N');
  }
  await shot(page, `${label}-cut-done`);
  await tapLocator(page, input, page.locator('.done-panel button', { hasText: 'Polish' }));
  await page.waitForFunction(() => window.facetfall.app.current === 'polish');
  return scoreOf(s);
}

// ------------------------------------------------------------------ polish

async function polishGeom(page, id) {
  await atRest(page);
  const r = await page.locator('.polish-canvas').boundingBox();
  const s = r.width / 32;
  const mask = await page.evaluate((id) => window.facetfall.probe.finishedMask(id), id);
  let minx = 99;
  let maxx = -1;
  for (let i = 0; i < 1024; i++)
    if (mask[i]) {
      minx = Math.min(minx, i % 32);
      maxx = Math.max(maxx, i % 32);
    }
  const width = maxx - minx + 1;
  return { at: (x, y) => ({ x: r.x + x * s, y: r.y + y * s }), scale: s, width, mask, box: r };
}

/** Circular rubbing inside the gem: `loops` turns of radius `rad` native px. */
async function rub(page, input, geom, loops, rad, opts = {}) {
  const cx = opts.cx ?? 15.5;
  const cy = opts.cy ?? 16.5;
  const per = 18;
  const start = geom.at(cx + rad, cy);
  await input.down(start.x, start.y);
  for (let k = 1; k <= loops * per; k++) {
    const a = (k / per) * Math.PI * 2;
    const p = geom.at(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    await input.move(p.x, p.y);
    await sleep(14);
  }
  await input.up();
}

async function rubUntil(page, input, _geom, id, cond, rad) {
  for (let i = 0; i < 12; i++) {
    const s = await stoneOf(page, id);
    if (cond(s)) return true;
    await rub(page, input, await polishGeom(page, id), 1, rad); // aim where the gem is now
  }
  const ok = cond(await stoneOf(page, id));
  if (!ok) {
    const dump = await page.evaluate(() => (window.__ev || []).slice(-40).join('\n'));
    console.log(`       state ${JSON.stringify((await stoneOf(page, id)).polish).slice(0, 90)}\n${dump}`);
  }
  return ok;
}

async function pad(page, input, i) {
  const loc = page.locator('.pad-btn').nth(i);
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  const hit = await page.evaluate(({ x, y }) => {
    const e = document.elementFromPoint(x, y);
    return e ? `${e.className} < ${e.parentElement && e.parentElement.className}` : 'none';
  }, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await input.tap(b.x + b.width / 2, b.y + b.height / 2);
  await sleep(120);
  if (process.env.E2E_DEBUG) console.log(`       pad ${i} at ${Math.round(b.x)},${Math.round(b.y)} hit ${hit} -> ${JSON.stringify(await page.evaluate(() => { const s = window.facetfall.game.current('polish'); return s && { pad: s.polish.pad, passes: s.polish.passes }; }))}`);
}

async function polish(page, input, id, { label, regressions }) {
  section = `${label} polish`;
  await sleep(200);
  await page.evaluate(() => {
    window.__ev = [];
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'click'])
      document.addEventListener(t, (e) => window.__ev.push(`${Math.round(e.timeStamp)} ${t} #${e.pointerId ?? ''} ${(e.target.className || e.target.tagName || '').toString().slice(0, 30)}`), true);
  });
  let s = await stoneOf(page, id);
  const score0 = scoreOf(s);
  check(s.polish.pad === 0 && s.polish.passes === 0, 'starts dull on the 400 pad');
  await shot(page, `${label}-polish-start`);
  if (label === 'mobile') await tipCheck(page, `${label} polish`, '.polish-canvas');
  const geom = await polishGeom(page, id);
  const feltW = geom.box.width;
  const rad = Math.max(2, geom.width * 0.22);
  const c = geom.at(15.5, 16.5);
  // taps and a stationary hold give nothing
  for (let i = 0; i < 4; i++) await input.tap(c.x, c.y);
  await input.hold(c.x, c.y, 900);
  s = await stoneOf(page, id);
  check(s.polish.progress === 0, `taps and a stationary hold give no polish (${s.polish.progress})`);
  // rubbing outside the silhouette gives nothing
  await rub(page, input, geom, 2, 2.5, { cx: 3.5, cy: 4.5 });
  s = await stoneOf(page, id);
  check(s.polish.progress === 0, 'rubbing on the felt outside the gem gives nothing');
  // skipping ahead is blocked
  await pad(page, input, 2);
  s = await stoneOf(page, id);
  check(s.polish.pad === 0, 'cannot skip to 3000 before 400 is done');
  await pad(page, input, 0);
  s = await stoneOf(page, id);
  check(s.polish.pad === 0 && s.polish.regressions === 0, 'selecting the same pad changes nothing');
  // one real pass
  await rub(page, input, geom, 1, rad);
  s = await stoneOf(page, id);
  check(s.polish.progress > 0 && s.polish.progress < 6 && s.polish.passes === 0, `one loop advances the 400 pass partly (${s.polish.progress.toFixed(2)} of 6 gem widths)`);
  await shot(page, `${label}-polish-mid`);
  check(await rubUntil(page, input, geom, id, (x) => x.polish.passes >= 1, rad), '400 pass completes after real rubbing');
  s = await stoneOf(page, id);
  const shine1 = s.polish.passes;
  await rub(page, input, geom, 2, rad);
  s = await stoneOf(page, id);
  check(s.polish.passes === shine1 && s.polish.pad === 0, 'no progress until the next grit is selected by hand');
  let regs = 0;
  if (regressions >= 1) {
    await pad(page, input, 1);
    check(await rubUntil(page, input, geom, id, (x) => x.polish.passes >= 2, rad), '1000 pass completes');
    await pad(page, input, 2);
    await rub(page, input, geom, 1, rad);
    // reload mid-pass keeps everything
    const pre = await stoneOf(page, id);
    await page.reload();
    await page.waitForFunction(() => window.facetfall && window.facetfall.app.current === 'polish');
    await sleep(200);
    const post = await stoneOf(page, id);
    check(JSON.stringify(pre.polish) === JSON.stringify(post.polish), 'polish state survives reload');
    // 3000 -> 1000: back to zero at 400, one mistake (-2)
    await pad(page, input, 1);
    s = await stoneOf(page, id);
    regs = 1;
    check(s.polish.pad === 0 && s.polish.passes === 0 && s.polish.progress === 0 && s.polish.regressions === 1, '3000→1000 resets all polish to 400 and counts one mistake');
    check(scoreOf(s) === score0 - 2, `first backward switch costs 2 (${scoreOf(s)})`);
    check(s.cut.facets.length === pre.cut.facets.length && s.cut.shape === pre.cut.shape, 'cut is kept');
    await shot(page, `${label}-polish-regressed`);
  }
  if (regressions >= 2) {
    check(await rubUntil(page, input, geom, id, (x) => x.polish.passes >= 1, rad), '400 again');
    await pad(page, input, 1);
    check(await rubUntil(page, input, geom, id, (x) => x.polish.passes >= 2, rad), '1000 again');
    await pad(page, input, 0);
    s = await stoneOf(page, id);
    regs = 2;
    check(s.polish.regressions === 2 && s.polish.pad === 0 && s.polish.passes === 0, 'second backward switch resets again');
    check(scoreOf(s) === score0 - 6, `second backward switch costs 4 more (${scoreOf(s)})`);
    await pad(page, input, 0);
    check(scoreOf(await stoneOf(page, id)) === score0 - 6, 'reselecting the same pad is not charged');
  }
  for (const [i, n] of [[0, 1], [1, 2], [2, 3]]) {
    s = await stoneOf(page, id);
    if (s.polish.passes >= n) continue;
    if (s.polish.pad !== i) await pad(page, input, i);
    check(await rubUntil(page, input, geom, id, (x) => x.polish.passes >= n, rad), `${[400, 1000, 3000][i]} pass completes`);
  }
  check((await page.locator('.polish-canvas').boundingBox()).width === feltW, `the felt kept its size the whole session (${feltW}px)`);
  s = await stoneOf(page, id);
  check(s.stage === 'finished' && s.disposition === 'pending', 'fully polished; awaiting keep or sell');
  const score = scoreOf(s);
  check(score === score0 - [0, 2, 6][regs], `polish costs only the regressions (${score0} → ${score})`);
  const said = await page.locator('.toasts').textContent();
  check((await S(page)).logbook[s.species][s.cut.shape] === score && /New in your logbook: .* \(1 \/ 400\)/.test(said), `the gem is in the logbook, and the player hears of it (${said})`);
  await page.waitForSelector('.finish-panel:not([hidden])');
  const finishText = await page.locator('.finish-panel').textContent();
  check(finishText.includes(String(score)) && finishText.includes(gradeOf(score)), `finish shows ${score} ${gradeOf(score)}`);
  // rubbing does nothing now
  await rub(page, input, geom, 1, rad);
  check(JSON.stringify((await stoneOf(page, id)).polish) === JSON.stringify(s.polish), 'gestures ignored after the polish locks');
  await shot(page, `${label}-polish-done`);
  return score;
}

// ------------------------------------------------------------------ market and collection

async function marketChecks(page, input, { label, mobile }) {
  section = `${label} market`;
  await go(page, input, 'market', mobile);
  await tapLocator(page, input, page.locator('.chip[data-tab="gems"]'));
  await sleep(100);
  let st = await S(page);
  const rows = page.locator('.rows .row');
  const nrows = await rows.count();
  check(nrows >= 4, `merchant shows finished gems (${nrows})`);
  // every row: correct price, disabled iff unaffordable
  let ok = true;
  for (let i = 0; i < nrows; i++) {
    const id = await rows.nth(i).getAttribute('data-id');
    const g = st.stones[id];
    const sc = scoreOf(g);
    const buy = Math.ceil(sellPrice(g.species, sc) * 1.2);
    const btn = rows.nth(i).locator('.trade-btn');
    const txt = await btn.textContent();
    const dis = await btn.isDisabled();
    if (!txt.includes(coinText(buy)) || dis !== buy > st.coins || g.stage !== 'finished') ok = false;
  }
  check(ok, 'every offer shows the exact buy price; unaffordable ones are disabled');
  // monotone prices per species
  const all = Object.values(st.stones).filter((g) => g.stage === 'finished');
  let mono = true;
  for (const a of all) for (const b of all) if (a.species === b.species && scoreOf(a) > scoreOf(b) && sellPrice(a.species, scoreOf(a)) < sellPrice(b.species, scoreOf(b))) mono = false;
  check(mono, 'higher score never sells for less within a species');
  // buy the cheapest affordable with a rapid double press
  let cheapest = null;
  for (let i = 0; i < nrows; i++) {
    const btn = rows.nth(i).locator('.trade-btn');
    if (await btn.isDisabled()) continue;
    const id = await rows.nth(i).getAttribute('data-id');
    const price = Math.ceil(sellPrice(st.stones[id].species, scoreOf(st.stones[id])) * 1.2);
    if (!cheapest || price < cheapest.price) cheapest = { id, price, i };
  }
  if (check(!!cheapest, 'something is affordable')) {
    const coins0 = st.coins;
    await rows.nth(cheapest.i).scrollIntoViewIfNeeded();
    await sleep(100);
    const box = await rows.nth(cheapest.i).locator('.trade-btn').boundingBox();
    await input.tap(box.x + box.width / 2, box.y + box.height / 2);
    await input.tap(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(200);
    st = await S(page);
    const g = st.stones[cheapest.id];
    check(st.coins === coins0 - cheapest.price, `double press bought once (${coins0} → ${st.coins}, price ${cheapest.price})`);
    check(g.owner === 'player' && g.stage === 'finished' && g.disposition === 'kept' && g.boughtFor === cheapest.price, `bought gem is ours and finished (${g.owner}, ${g.stage}, ${g.disposition}, paid ${g.boughtFor})`);
    check((await page.locator(`.rows .row.traded[data-id="${cheapest.id}"]`).count()) === 1, 'the bought row stays in place as a receipt');
    await layoutCheck(page, `${label} market after buy`);
    // sell it straight back: no profit
    await sleep(700);
    await tapLocator(page, input, page.locator('.chip[data-tab="sell"]'));
    await sleep(100);
    const row = page.locator(`.rows .row[data-id="${cheapest.id}"]`);
    await row.scrollIntoViewIfNeeded();
    await sleep(100);
    const sp = sellPrice(g.species, scoreOf(g));
    check((await row.locator('.trade-btn').textContent()).includes(coinText(sp)), `sell quote ${sp} shown`);
    const b2 = await row.locator('.trade-btn').boundingBox();
    await input.tap(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await input.tap(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await sleep(200);
    const st2 = await S(page);
    check(st2.coins === st.coins + sp && st2.coins < coins0, `sold once for ${sp}; buy-then-sell loses ${coins0 - st2.coins}`);
    check(!st2.stones[cheapest.id] || st2.stones[cheapest.id].owner === 'merchant', 'sold gem left the collection');
    const credits = st2.ledger.filter((l) => l.stoneId === cheapest.id && l.kind === 'sell').length;
    check(credits === 1, 'exactly one sale entry for it');
    await page.reload();
    await page.waitForFunction(() => window.facetfall && window.facetfall.app.current === 'market');
    const st3 = await S(page);
    check(st3.coins === st2.coins && st3.ledger.length === st2.ledger.length && Object.keys(st3.stones).length === Object.keys(st2.stones).length, 'trades survive reload without duplicates');
  }
  await shot(page, `${label}-market`);
}

// ------------------------------------------------------------------ runs

async function desktopRun(browser) {
  const label = 'desktop';
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: DSF });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const input = new Input(page, false, null);
  await page.goto(`${BASE}?reset`);
  await page.waitForFunction(() => !!window.facetfall);
  const seed = await seedForSpecies(page, 'ruby');
  section = 'desktop setup';
  check(seed !== null, `found a save seed whose first stone is a ruby (${seed})`);
  const rng0 = (await S(page)).rng;
  await page.goto(`${BASE}#mine`);
  await page.waitForFunction(() => !!window.facetfall);
  check((await S(page)).rng === rng0, 'loading a save does not reroll anything');
  await sleep(300);

  // Worked example: 63 taps -> 90/A
  const id = await mine(page, input, { taps: 63, mobile: false, label });
  section = 'desktop mine';
  const sRuby = await stoneOf(page, id);
  check(sRuby.species === 'ruby', `the stone is a ruby (${sRuby.species})`);
  check(sRuby.maxScore === 90 && gradeOf(sRuby.maxScore) === 'A', '63 taps → 90/A');
  // leaving Mine mid-attempt cancels it but keeps the stone
  await tapLocator(page, input, page.locator('.reward button', { hasText: 'Mine again' }));
  const pts = await wallPoints(page);
  for (let i = 0; i < 3; i++) {
    const p = await wallClient(page, pts.on[(i * 977) % pts.on.length]);
    await input.tap(p.x, p.y);
  }
  await go(page, input, 'collection', false);
  await go(page, input, 'mine', false);
  const snap = await page.evaluate(() => window.facetfall.game.mining.snapshot(performance.now()));
  check(!snap.started && snap.live === 0, 'leaving Mine cancels an unclaimed attempt');
  check((await S(page)).stones[id].stage === 'sealed', 'the earned stone is kept');
  // focus loss also cancels
  for (let i = 0; i < 2; i++) {
    const p = await wallClient(page, pts.on[(i * 31) % pts.on.length]);
    await input.tap(p.x, p.y);
  }
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const snap2 = await page.evaluate(() => window.facetfall.game.mining.snapshot(performance.now()));
  check(!snap2.started, 'losing focus cancels an unclaimed attempt');
  for (let i = 0; i < 2; i++) {
    const p = await wallClient(page, pts.on[(i * 53) % pts.on.length]);
    await input.tap(p.x, p.y);
  }
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  const snap3 = await page.evaluate(() => window.facetfall.game.mining.snapshot(performance.now()));
  check(!snap3.started && (await S(page)).stones[id].stage === 'sealed', 'hiding the page cancels an unclaimed attempt and keeps earned stones');

  await go(page, input, 'smash', false);
  const afterSmash = await smash(page, input, id, { mobile: false, label, gemHits: 1, retapSame: false });
  section = 'desktop smash';
  check(afterSmash === 85, `one exposed-gem hit → 85/A (${afterSmash})`);
  const afterCut = await cut(page, input, id, { label, shape: 'heart', mobile: false, plan: ['instant', 'off-button', 'cancel-then-green', 'early', 'green', 'green'] });
  section = 'desktop cut';
  check(afterCut === 77 && gradeOf(afterCut) === 'B', `two red facets → 77/B (${afterCut})`);
  const final = await polish(page, input, id, { label, regressions: 2 });
  section = 'desktop polish';
  check(final === 71 && gradeOf(final) === 'B', `two backward grit changes → 71/B, polish completes at 71/B (${final})`);

  // the same price everywhere, one credit
  section = 'desktop sale';
  // the first client at the guild takes any gem, so there are three ways to go, under the value
  const ways = (await page.locator('.finish-panel button').allTextContents()).map((t) => t.trim());
  check(ways.join() === 'Deliver,Keep,Sell', `finish panel offers ${ways.join(', ')}`);
  check((await page.locator('.finish-panel').textContent()).includes('Value') && (await page.locator('.finish-panel .bd-row.total').last().textContent()).includes(coinText(1245)), 'finish card value 1245');
  await go(page, input, 'market', false);
  await tapLocator(page, input, page.locator('.chip[data-tab="sell"]'));
  await sleep(100);
  const mrow = page.locator(`.rows .row[data-id="${id}"]`);
  check((await mrow.count()) === 1 && (await mrow.locator('.trade-btn').textContent()).includes(coinText(1245)), 'market sell tab quotes the pending ruby at 1245');
  await go(page, input, 'polish', false);
  const coins0 = (await S(page)).coins;
  const sb = await page.locator('.finish-panel button', { hasText: 'Sell' }).boundingBox();
  await input.tap(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await input.tap(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await sleep(250);
  let st = await S(page);
  check(st.coins === coins0 + 1245, `ruby sold for exactly 1245 once (${coins0} → ${st.coins})`);
  check(st.ledger.filter((l) => l.stoneId === id).length === 1, 'exactly one wallet credit');
  check(!st.stones[id] || st.stones[id].owner === 'merchant', 'sold gem passed to the merchant');
  await page.reload();
  await page.waitForFunction(() => !!window.facetfall);
  st = await S(page);
  check(st.coins === coins0 + 1245, 'credit survives reload');

  await marketChecks(page, input, { label, mobile: false });
  // buy one to keep, and look at it in the collection
  section = 'desktop collection';
  await sleep(700);
  await tapLocator(page, input, page.locator('.chip[data-tab="gems"]'));
  await sleep(100);
  const offers = page.locator('.rows .row:not(.traded)');
  let pickId = null;
  for (let i = 0; i < (await offers.count()); i++) {
    if (await offers.nth(i).locator('.trade-btn').isDisabled()) continue;
    pickId = await offers.nth(i).getAttribute('data-id');
    await tapLocator(page, input, offers.nth(i).locator('.trade-btn'));
    break;
  }
  await sleep(200);
  await go(page, input, 'collection', false);
  const bought = (await S(page)).stones[pickId];
  check(!!bought && bought.owner === 'player' && bought.disposition === 'kept', 'a bought gem is kept in the collection');
  const det = await page.locator('.detail-panel').textContent();
  check(/bought/i.test(det) && det.includes(coinText(sellPrice(bought.species, scoreOf(bought)))), 'collection detail marks it as bought and quotes the market price');
  await shot(page, `${label}-collection`);
  for (const v of ['mine', 'smash', 'cut', 'polish']) {
    await go(page, input, v, false);
    if (v !== 'mine') await signCheck(page, 'lapidary', v);
    await shot(page, `${label}-empty-${v}`);
  }
  section = 'desktop reset';
  await tapLocator(page, input, page.locator('.menu-btn'));
  await page.waitForSelector('.menu[open]');
  await shot(page, `${label}-menu`);
  await tapLocator(page, input, page.locator('.menu button', { hasText: 'Reset save' }));
  const kept = Object.keys((await S(page)).stones).length;
  check(kept > 0, 'reset asks before erasing (nothing erased yet)');
  await tapLocator(page, input, page.locator('.menu button', { hasText: 'Yes, reset' }));
  await sleep(200);
  let fresh = await S(page);
  check(fresh.coins === 500 && Object.values(fresh.stones).every((g) => g.owner === 'merchant') && fresh.ledger.length === 0, 'reset starts a fresh workshop (500 coins, only merchant stock)');
  await page.reload();
  await page.waitForFunction(() => !!window.facetfall);
  fresh = await S(page);
  check(fresh.coins === 500 && fresh.ledger.length === 0, 'the reset survives reload');
  section = 'desktop';
  check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ''}`);
  await ctx.close();
}

/** The names of the animations that start while the workshop is walked through: tab, sign, menu. */
async function motionOf(browser, reducedMotion) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.started = [];
    document.addEventListener('animationstart', (e) => window.started.push(e.animationName), true);
  });
  await page.goto(`${BASE}?reset#mine`);
  await page.waitForFunction(() => !!window.facetfall);
  const during = async (act) => {
    await page.evaluate(() => (window.started = []));
    await act();
    await sleep(700);
    return page.evaluate(() => [...new Set(window.started)].sort());
  };
  const seen = {
    tab: await during(() => page.locator('.tabs .tab[data-view="lapidary"]').click()),
    bench: await during(() => page.locator('.sign-step[data-step="cut"]').click()),
    menu: await during(() => page.locator('.topbar .menu-btn').click()),
  };
  await ctx.close();
  return seen;
}

async function reducedMotionRun(browser) {
  section = 'reduced motion';
  const [full, less] = await Promise.all([motionOf(browser, 'no-preference'), motionOf(browser, 'reduce')]);
  check(full.tab.includes('hang') && full.tab.includes('hop'), `a tab drops its sign in and hops (${full.tab})`);
  check(full.bench.includes('sway') && !full.bench.includes('hang'), `picking a bench swings the sign, and does not hang it again (${full.bench})`);
  check(full.menu.includes('let-down'), `the menu drops down (${full.menu})`);
  const moves = ['hang', 'sway', 'hop', 'let-down', 'lower', 'set-down', 'stamp', 'slide-in'];
  const still = Object.values(less).flat().filter((n) => moves.includes(n));
  check(!still.length, `nothing drops, hops or swings under reduced motion (${still})`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: DSF, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}?reset#cut`);
  await page.waitForFunction(() => !!window.facetfall);
  check(await page.evaluate(() => document.querySelector('.app').classList.contains('reduced')), 'reduced-motion preference is applied');
  // a rough gem via the rules API, then a real hold: the marker must still step
  await page.evaluate(() => {
    const { game: g, probe } = window.facetfall;
    g.mineTap(0);
    g.mineTap(5000);
    const id = g.extract(10000).stone.id;
    for (let i = 0; i < 1024 && g.stone(id).stage !== 'rough'; i++) {
      const c = probe.classify(id, i % 32, Math.floor(i / 32));
      if (c && c.kind === 'rock') g.strike(id, i % 32, Math.floor(i / 32));
    }
    g.chooseShape(id, 'octagon');
    g.setActive('cut', id);
  });
  await sleep(200);
  const hb = await holdButton(page);
  await page.mouse.move(hb.x, hb.y);
  await page.mouse.down();
  const steps = [];
  for (let i = 0; i < 6; i++) {
    await sleep(150);
    steps.push(await page.evaluate(() => window.facetfall.probe.cutStep()));
  }
  await shot(page, 'reduced-cut-hold');
  await page.mouse.up();
  check(steps.every((v, i) => i === 0 || v > steps[i - 1]), `the marker still steps under reduced motion (${steps.join(',')})`);
  check(errors.length === 0, 'no page errors');
  await ctx.close();
}

async function mobileRun(browser) {
  const label = 'mobile';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DSF, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const cdp = await ctx.newCDPSession(page);
  const input = new Input(page, true, cdp);
  await page.goto(`${BASE}?reset#mine`);
  await page.waitForFunction(() => !!window.facetfall);
  await sleep(300);
  await oneFinger(page, input);
  await page.evaluate(() => window.facetfall.app.tips.reset()); // a first visit again
  await page.goto(`${BASE}?reset#mine`);
  await page.waitForFunction(() => !!window.facetfall);
  await sleep(300);
  const id = await mine(page, input, { taps: 45, mobile: true, label });
  await tapLocator(page, input, page.locator('.reward button', { hasText: 'Smash' }));
  await smash(page, input, id, { mobile: true, label, gemHits: 1, retapSame: true });
  await cut(page, input, id, { label, shape: 'pear', mobile: true, plan: ['button', 'two-finger', 'off-button', 'leave-then-green', 'okay'] });
  const score = await polish(page, input, id, { label, regressions: 0 });
  section = 'mobile keep';
  await page.waitForSelector('.finish-panel:not([hidden])');
  const keep = page.locator('.finish-panel button', { hasText: 'Keep' });
  const kb = await keep.boundingBox();
  await input.tap(kb.x + kb.width / 2, kb.y + kb.height / 2);
  await input.tap(kb.x + kb.width / 2, kb.y + kb.height / 2);
  await sleep(200);
  let st = await S(page);
  check(st.stones[id].disposition === 'kept' && st.stones[id].owner === 'player', 'kept gem stays ours');
  check(st.ledger.filter((l) => l.stoneId === id).length <= 1 && st.coins === 500, 'keeping pays nothing and cannot also sell');
  await go(page, input, 'collection', true);
  await sleep(150);
  const detail = await page.locator('.detail-panel').textContent();
  const sp = sellPrice(st.stones[id].species, score);
  check(detail.includes(coinText(sp)) && detail.includes(String(st.stones[id].maxScore)), `collection detail shows value ${sp} and mining potential`);
  check(/Wanted: \+/.test(detail), 'and that somebody at the guild wants it');
  await shot(page, `${label}-collection`);
  await go(page, input, 'market', true);
  await tapLocator(page, input, page.locator('.chip[data-tab="sell"]'));
  await sleep(100);
  const row = page.locator(`.rows .row[data-id="${id}"]`);
  check((await row.locator('.trade-btn').textContent()).includes(coinText(sp)), 'market quotes the same price as the collection');
  await shot(page, `${label}-market-sell`);
  await marketChecks(page, input, { label, mobile: true });
  for (const v of ['mine', 'smash', 'cut', 'polish']) {
    await go(page, input, v, true);
    if (v !== 'mine') await signCheck(page, 'lapidary', v);
    await shot(page, `${label}-empty-${v}`);
  }
  section = 'mobile';
  check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ''}`);
  await ctx.close();
}

/** Phone: only the first finger on the screen counts, wherever the others land. */
async function oneFinger(page, input) {
  section = 'one finger';
  const pts = await wallPoints(page);
  const at = (i) => wallClient(page, pts.on[(i * 7919) % pts.on.length]);
  const live = () => page.evaluate(() => window.facetfall.game.mining.snapshot(performance.now()).live);
  const [a, b, c] = [await at(1), await at(2), await at(3)];
  const f1 = { ...a, id: 1 };
  await input.touchEvent('touchStart', [f1, { ...b, id: 2 }, { ...c, id: 3 }]);
  await input.touchEvent('touchEnd', []);
  await sleep(60);
  check((await live()) === 1, `three fingers at once dig once (${await live()})`);
  // one finger resting, a second one drumming
  await input.touchEvent('touchStart', [f1]);
  for (let i = 0; i < 5; i++) {
    const f2 = { ...(await at(i + 4)), id: 2 };
    await input.touchEvent('touchStart', [f1, f2]);
    await sleep(20);
    await input.touchEvent('touchEnd', [f2]);
    await sleep(20);
  }
  check((await live()) === 2, `a second finger drumming while the first rests adds nothing (${await live()})`);
  // the second finger cannot press buttons either
  const tab = await page.locator('.tabbar .tab[data-view="market"]').boundingBox();
  const f2 = { x: tab.x + tab.width / 2, y: tab.y + tab.height / 2, id: 2 };
  await input.touchEvent('touchStart', [f1, f2]);
  await sleep(30);
  await input.touchEvent('touchEnd', [f2]);
  await sleep(150);
  check((await page.evaluate(() => window.facetfall.app.current)) === 'mine', 'a second finger cannot press a button');
  await input.touchEvent('touchEnd', []);
  await sleep(30);
  for (let i = 0; i < 3; i++) {
    const p = await at(i + 20);
    await input.tap(p.x, p.y);
  }
  await sleep(60);
  check((await live()) === 5, `single taps count again as soon as all fingers are up (${await live()})`);
}

/** A stone with its shell off, made through the rules so the browser time goes to what is under test. */
const makeRough = (page) =>
  page.evaluate(() => {
    const { game: g, probe } = window.facetfall;
    const t = performance.now();
    g.mineTap(t - 10500);
    for (let i = 0; i < 70; i++) g.mineTap(t - 100);
    const id = g.extract(t).stone.id;
    for (let i = 0; i < 1024 && g.stone(id).stage !== 'rough'; i++) {
      const c = probe.classify(id, i % 32, Math.floor(i / 32));
      if (c && c.kind === 'rock') g.strike(id, i % 32, Math.floor(i / 32));
    }
    return id;
  });

/** One perfect facet with a real hold. */
async function perfectFacet(page, input, id) {
  const zone = await page.evaluate((id) => window.facetfall.game.zoneFor(window.facetfall.game.state.stones[id]), id);
  const n = (await stoneOf(page, id)).cut.facets.length;
  const hb = await holdButton(page);
  await input.down(hb.x, hb.y);
  await page.waitForFunction((t) => (window.facetfall.probe.cutStep() ?? -1) >= t, zone.perfectStart, { polling: 'raf', timeout: 5000 }).catch(() => {});
  await input.up();
  await sleep(60);
  return (await stoneOf(page, id)).cut.facets.length === n + 1;
}

/** Cut one gem, press "Next rough" and cut the next one without leaving the view. */
async function nextRoughRun(page, input, label) {
  section = `${label} next rough`;
  await page.goto(`${BASE}?reset#cut`);
  await page.waitForFunction(() => !!window.facetfall);
  const ids = [await makeRough(page), await makeRough(page), await makeRough(page)];
  // the second time, "Next rough" is pressed while the last facet is still being shown
  for (const [k, wait] of [[0, 1300], [1, 0]]) {
    const n = await pickCut(page, input, ids[k], 'baguette');
    for (let i = 0; i < n; i++) {
      check(await perfectFacet(page, input, ids[k]), `gem ${k + 1}: facet ${i + 1} cut`);
      if (i < n - 1) await sleep(1250);
    }
    await sleep(wait);
    await tapLocator(page, input, page.locator('.done-panel button', { hasText: 'Next rough' }));
    await sleep(150);
    check((await page.evaluate(() => window.facetfall.game.current('cut').id)) === ids[k + 1], `gem ${k + 2} is on the bench`);
  }
  await pickCut(page, input, ids[2], 'trillion');
  check(await perfectFacet(page, input, ids[2]), 'the next rough can be cut straight away');
}

const UPRIGHT = [[390, 664], [360, 640], [412, 732], [430, 932]];
/** On its side. The lowest ones are what is left when the browser keeps its bars on screen. */
const SIDEWAYS = [[932, 430], [844, 390], [667, 375], [740, 360], [844, 340], [667, 320], [740, 280]];

/** First visits on phones of several sizes: tips beside the art, controls on screen, the whole cut grid in view. */
async function phonesRun(browser, sizes) {
  await Promise.all(
    sizes.map(async ([width, height]) => {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: DSF, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      const name = `${width}x${height}`;
      const results = [];
      const note = async (what, art, scrolls = false) => {
        await sleep(200);
        await atRest(page);
        await page.screenshot({ path: path.join(OUT, `phone-${name}-${what}.png`) });
        const wide = await page.evaluate(() => document.querySelector('.app').scrollWidth - innerWidth);
        const down = await page.evaluate(() => ((v) => v.scrollHeight - v.clientHeight)(document.querySelector('.view')));
        results.push(() => check(wide <= 0 && (scrolls || down <= 1), `${name} ${what}: nothing sticks out sideways or below (${wide}px, ${down}px)`));
        if (!scrolls) await layoutCheck(page, `${name} ${what}`);
        if (art) await tipCheck(page, `${name} ${what}`, art);
      };
      section = 'phones';
      await page.goto(`${BASE}?reset#mine`);
      await page.waitForFunction(() => !!window.facetfall);
      await note('mine', '.wall-canvas');
      await page.evaluate(() => {
        const { game: g, app } = window.facetfall;
        g.mineTap(performance.now() - 10500);
        g.mineTap(performance.now() - 100);
        g.extract(performance.now());
        app.go('smash');
      });
      await note('smash', '.stone-canvas');
      await page.evaluate(() => {
        const { game: g, app } = window.facetfall;
        app.go('mine');
        g.mineTap(performance.now() - 10500);
        g.mineTap(performance.now() - 100);
        app.refresh();
      });
      await page.locator('.extract').tap();
      await note('mine-reward');
      const id = await makeRough(page);
      await page.evaluate((id) => {
        window.facetfall.game.setActive('cut', id);
        window.facetfall.app.go('cut');
      }, id);
      await note('cut-pick');
      // clients who want this gem in a cut of the first, the middle and the last row
      await page.evaluate((id) => {
        const { game: g, app } = window.facetfall;
        const of = g.stone(id).species;
        g.state.guild.orders = ['round', 'pear', 'octagon'].map((shape, client) => ({ id: `OD-90${client}`, client, want: { item: null, metal: null, gems: [{ of, shape, min: 40 }] }, stars: 2, bonus: 1250 }));
        app.refresh();
      }, id);
      await page.locator('.cut-choice').tap();
      check((await page.locator('.shape-note.want').count()) === 3, `${name}: the cuts that are asked for say so`);
      await dialogCheck(page, name);
      await page.screenshot({ path: path.join(OUT, `phone-${name}-cut-dialog.png`) });
      await page.locator('.shape-card[data-shape="round"]').tap();
      await note('cut', '.work-canvas');
      const hb = await page.locator('.hold-btn').boundingBox();
      const stage = await page.locator('.stage').boundingBox();
      check(hb.y + hb.height <= stage.y + stage.height && hb.x >= 0 && hb.x + hb.width <= width, `${name}: the hold button is fully in view without scrolling`);
      check(await perfectFacet(page, new Input(page, true, await ctx.newCDPSession(page)), id), `${name}: and it cuts a facet`);
      await page.evaluate((id) => {
        const { game: g, app } = window.facetfall;
        for (let i = 0; i < 12; i++) g.commitFacet(id, g.zoneFor(g.stone(id)).perfectStart);
        g.setActive('polish', id);
        app.go('polish');
      }, id);
      await note('polish', '.polish-canvas');
      await page.evaluate((id) => {
        const { game: g, app } = window.facetfall;
        for (let pad = 0; pad < 3; pad++) {
          g.selectPad(id, pad);
          for (let i = 0; i < 1000 && !g.rub(id, 5).passDone; i++);
        }
        app.refresh();
      }, id);
      await note('polish-done');
      await page.evaluate((id) => {
        window.facetfall.game.keep(id);
        window.facetfall.app.collectionTab = 'gems';
        window.facetfall.app.go('collection');
      }, id);
      await note('collection-gems', null, height > width); // held upright, the smallest phones scroll here
      await page.locator('.chip[data-tab="logbook"]').tap();
      await note('logbook', null, height > width);
      await page.evaluate(() => window.facetfall.app.go('market'));
      await note('market');
      // the guild: every list, a promotion, and the way to another shaft
      await page.evaluate(() => {
        const { game: g, app } = window.facetfall;
        Object.assign(g.state, { coins: 99999 });
        Object.assign(g.state.guild, { rank: 1, stars: 7 });
        for (const s of ['ember']) g.guild.buyShaft(s);
        app.go('guild');
      });
      await note('guild-orders');
      for (const tab of ['upgrades', 'ranks']) {
        await page.locator(`.chip[data-tab="${tab}"]`).tap();
        await note(`guild-${tab}`);
      }
      await page.evaluate(() => {
        const { game: g, app } = window.facetfall;
        Object.assign(g.state.guild, { rank: 0, stars: 5 });
        app.guildTab = 'orders';
        app.refresh();
      });
      await page.locator('.show-master').scrollIntoViewIfNeeded();
      await page.locator('.show-master').tap();
      await page.waitForSelector('.promotion[open]');
      await note('guild-promotion');
      const news = await page.evaluate(() => {
        const d = document.querySelector('.promotion');
        const r = d.getBoundingClientRect();
        return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, scroll: d.scrollHeight - d.clientHeight };
      });
      check(news.inside && news.scroll <= 1, `${name}: the news of a new rank is on screen as a whole (${JSON.stringify(news)})`);
      await page.locator('.promotion .btn-gold').tap();
      await page.evaluate(() => {
        const { game: g, app } = window.facetfall;
        g.state.shafts = ['hill', 'ember', 'gallery', 'fern', 'star'];
        app.go('mine');
      });
      await note('mine-shafts');
      await page.locator('.shaft-btn').tap();
      await page.waitForSelector('.shaft-dialog[open]');
      await pickDialogCheck(page, `${name} shafts`, 5);
      await page.screenshot({ path: path.join(OUT, `phone-${name}-shaft-dialog.png`) });
      for (const r of results) r();
      await ctx.close();
    }),
  );
}

async function nextRun(browser) {
  let ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DSF, hasTouch: true, isMobile: true });
  let page = await ctx.newPage();
  await nextRoughRun(page, new Input(page, true, await ctx.newCDPSession(page)), 'touch');
  await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: DSF });
  page = await ctx.newPage();
  await nextRoughRun(page, new Input(page, false, null), 'mouse');
  await ctx.close();
}

// ------------------------------------------------------------------ saves

/** Buy the cheapest gem on the shelf through the rules, and return its id. */
const buyGem = (page) =>
  page.evaluate(() => {
    const g = window.facetfall.game;
    const s = g.stock().sort((a, b) => g.quote(a).buy - g.quote(b).buy)[0];
    return g.buy(s.id).ok ? s.id : null;
  });

/** The settings menu, two tabs, storage that does not work, export and import, a damaged save, the logbook. */
async function savesRun(browser) {
  const errors = [];
  const visit = async (ctx, hash = '') => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${BASE}${hash}`);
    await page.waitForFunction(() => !!window.facetfall);
    return page;
  };
  const desk = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: DSF };
  const open = async (page) => {
    await page.locator('.menu-btn').first().click();
    await page.waitForSelector('.menu[open]');
    await atRest(page);
  };
  const isOpen = (page) => page.locator('.menu[open]').count();
  const toasts = (page) => page.locator('.toasts').textContent();
  const inMenu = (page, text) => page.locator('.menu button', { hasText: text });

  section = 'menu';
  let ctx = await browser.newContext(desk);
  let page = await visit(ctx, '?reset#mine');
  await open(page);
  check(await page.evaluate(() => document.querySelector('.menu').contains(document.activeElement)), 'the keyboard is in the menu');
  await page.keyboard.press('Escape');
  check(!(await isOpen(page)) && (await page.evaluate(() => document.activeElement.className)) === 'menu-btn', 'Escape closes it, and gives the keyboard back to its button');
  await open(page);
  await page.locator('.menu-title').click();
  check((await isOpen(page)) === 1, 'a press inside leaves it open');
  await page.mouse.click(300, 500);
  check(!(await isOpen(page)), 'a press next to it closes it');
  check((await page.evaluate(() => window.facetfall.game.mining.readyAt())) === null, 'and does nothing else: the rock behind it was not hit');
  await open(page);
  await inMenu(page, 'Sound: on').click();
  check((await isOpen(page)) === 1 && (await inMenu(page, 'Sound: off').count()) === 1, 'the sound button changes in place');
  await inMenu(page, 'Reset save').click();
  await inMenu(page, 'Yes, reset').click();
  await open(page);
  check((await S(page)).settings.sound === false && (await inMenu(page, 'Sound: off').count()) === 1, 'sound that was off is off after a reset, and the menu says so');
  await page.keyboard.press('Escape');

  section = 'two tabs';
  const second = await visit(ctx, '#market');
  await page.waitForSelector('.moved');
  check(/open in another tab/i.test(await page.locator('.moved').textContent()), 'the first tab says that the game went on in the second');
  await page.screenshot({ path: path.join(OUT, 'saves-moved.png') });
  const gem = await buyGem(second);
  await page.evaluate(() => {
    window.facetfall.game.setSound(true);
    window.facetfall.game.flush();
  });
  const saved = () => second.evaluate(() => JSON.parse(localStorage.getItem('facetfall.save')));
  check((await saved()).stones[gem]?.owner === 'player', 'what the first tab still does cannot overwrite the second');
  await page.locator('.moved .btn').click();
  await page.waitForFunction(() => !!window.facetfall && !document.querySelector('.moved'));
  check((await stoneOf(page, gem)).owner === 'player', '"Play here" brings the workshop back, with the gem bought in the other tab');
  await second.waitForSelector('.moved');
  check(true, 'and now the second tab stands still');

  section = 'export and import';
  await open(page);
  const [file] = await Promise.all([page.waitForEvent('download'), inMenu(page, 'Export').click()]);
  const at = path.join(OUT, 'export.json');
  await file.saveAs(at);
  const before = await S(page);
  check(/^facetfall-\d{4}-\d\d-\d\d\.json$/.test(file.suggestedFilename()), `the save is handed over as a file (${file.suggestedFilename()})`);
  check(JSON.stringify(JSON.parse(fs.readFileSync(at, 'utf8'))) === JSON.stringify(before), 'and the whole workshop is in it');
  await page.screenshot({ path: path.join(OUT, 'saves-menu.png') });
  await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 740, height: 360 }, deviceScaleFactor: DSF, hasTouch: true, isMobile: true });
  page = await visit(ctx, '#market');
  await open(page);
  const pick = async (f) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), inMenu(page, 'Import').click()]);
    await chooser.setFiles(f);
    await page.waitForSelector('.menu .confirm:not([hidden])');
    return page.locator('.menu .confirm').textContent();
  };
  const start = JSON.stringify(await S(page));
  check(/not a Facetfall save/.test(await pick({ name: 'photo.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') })), 'another file is turned down');
  const asks = await pick(at);
  check(asks.includes('1 gem,') && asks.includes(coinText(before.coins)), `before anything is replaced, it says what is in the file (${asks})`);
  await page.screenshot({ path: path.join(OUT, 'saves-import.png') });
  await page.locator('.menu .confirm button', { hasText: 'Cancel' }).click();
  check(JSON.stringify(await S(page)) === start, 'cancel leaves everything as it was');
  await pick(at);
  await inMenu(page, 'Yes, replace').click();
  const after = await S(page);
  check(after.coins === before.coins && JSON.stringify(after.stones[gem]) === JSON.stringify(before.stones[gem]), 'the workshop came over to the other device');
  await page.reload();
  await page.waitForFunction(() => !!window.facetfall);
  check((await S(page)).coins === before.coins, 'and is still there after a reload');
  await ctx.close();

  section = 'no storage';
  ctx = await browser.newContext(desk);
  await ctx.addInitScript(() => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('denied', 'SecurityError'); } }));
  page = await visit(ctx, '#mine');
  check(/not being saved: this browser blocks storage/.test(await toasts(page)), 'a browser that blocks storage: the player is told at once');
  check((await page.locator('.menu-btn.alarm').count()) === 1, 'and the menu button keeps showing it');
  await page.screenshot({ path: path.join(OUT, 'saves-blocked.png') });
  await open(page);
  check(/blocks storage/.test(await page.locator('.menu .warn').textContent()), 'the menu says it too, next to the way to export');
  await ctx.close();

  section = 'full storage';
  ctx = await browser.newContext(desk);
  await ctx.addInitScript(() => {
    const real = Storage.prototype.setItem;
    window.full = sessionStorage.getItem('full') === 'yes';
    Storage.prototype.setItem = function (k, v) {
      if (window.full && this === window.localStorage) throw new DOMException('full', 'QuotaExceededError');
      real.call(this, k, v);
    };
  });
  page = await visit(ctx, '#mine');
  const first = await buyGem(page);
  check(!!first && (await toasts(page)) === '', 'nothing to say while saving works');
  await page.evaluate(() => (window.full = true));
  await buyGem(page);
  check(/not being saved: the storage of this browser is full/.test(await toasts(page)), 'a save that fails is not silent');
  await page.evaluate(() => (window.full = false));
  await page.waitForFunction(() => /Saving works again/.test(document.querySelector('.toasts').textContent), null, { timeout: 3000 });
  check((await page.locator('.menu-btn.alarm').count()) === 0, 'it is tried again by itself, and the warning goes when it works');
  await page.evaluate(() => sessionStorage.setItem('full', 'yes'));
  await page.reload();
  await page.waitForFunction(() => !!window.facetfall);
  check((await stoneOf(page, first))?.owner === 'player', 'a full storage does not hide the save that is in it');
  await ctx.close();

  section = 'damaged save';
  const bad = JSON.parse(JSON.stringify(before));
  const broken = Object.keys(bad.stones).find((id) => id !== gem);
  bad.stones[broken].species = 'kryptonite';
  const text = JSON.stringify(bad);
  ctx = await browser.newContext({ ...desk, storageState: { cookies: [], origins: [{ origin: new URL(BASE).origin, localStorage: [{ name: 'facetfall.save', value: text }] }] } });
  page = await visit(ctx, '#mine');
  const got = await S(page);
  check(got.coins === bad.coins && got.stones[gem]?.owner === 'player' && !got.stones[broken], 'one damaged gem is left out, the rest is there');
  check(/Part of your save was damaged/.test(await toasts(page)), `the player is told (${await toasts(page)})`);
  check((await page.evaluate(() => localStorage.getItem('facetfall.save.corrupt'))) === text, 'the damaged save is kept');

  section = 'logbook';
  await page.evaluate(() => {
    const { game: g, app } = window.facetfall;
    g.state.logbook = { ruby: { round: 97, heart: 60 }, opal: { oval: 41 } };
    app.go('collection');
  });
  await page.locator('.chip[data-tab="logbook"]').click();
  check((await page.locator('.grid-head .count').textContent()) === '3 / 400', 'it counts every species in every cut');
  check((await page.locator('.log-cut').count()) === CUT_COUNT && (await page.locator('.log-cut .slot-grade').count()) === 2, 'the page of a species shows its cuts, with a grade on the two that were made');
  await page.locator('.log-cut[data-cut="heart"]').click();
  check(/Heart: best score 60, grade C/.test(await page.locator('.cut-about').textContent()), `a cut tells its best score (${await page.locator('.cut-about').textContent()})`);
  await page.locator('.log-cut[data-cut="pear"]').click();
  check(/Pear: not made yet/.test(await page.locator('.cut-about').textContent()), 'and one that was never made says that');
  await shot(page, 'logbook');
  await page.locator('.grid .slot[aria-label^="Opal"]').click();
  check(/Opal.*1 of 20 cuts/s.test(await page.locator('.log-page').textContent()), 'another species opens its own page');
  await page.locator('.pager button').last().click();
  check((await page.locator('.grid .slot:not(.empty)').count()) === 8, 'the other eight species are on the second page');
  const rough = await makeRough(page);
  await page.evaluate((id) => {
    const { game: g, app } = window.facetfall;
    g.state.logbook = { [g.stone(id).species]: { pear: 80 } };
    g.setActive('cut', id);
    app.go('cut');
  }, rough);
  await page.locator('.cut-choice').click();
  check((await page.locator('.shape-card:has(.shape-tick)').evaluateAll((l) => l.map((e) => e.dataset.shape))).join() === 'pear', 'the list of cuts ticks the ones in the logbook');
  await dialogCheck(page, 'desktop');
  check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ''}`);
  await ctx.close();
}

// ------------------------------------------------------------------ forge

/** The rules as the README tells them, written down again so the game cannot check itself. */
const METAL_COINS = { iron: 12, copper: 18, cobalt: 32, silver: 70, platinum: 320, gold: 420 };
const GRADE_SHARE = { S: 0.45, A: 0.35, B: 0.26, C: 0.18, D: 0.11 };
const METHOD_FOR = { gold: 'pan', platinum: 'pan', iron: 'magnet', cobalt: 'magnet', copper: 'froth', silver: 'froth' };
const MELTS = { copper: 1085, iron: 1538, cobalt: 1495, silver: 962, platinum: 1768, gold: 1064 };
const RING = { volume: 600, work: 25 };
const leftIn = (l) => Math.max(0, Math.round(l.metalIn - l.lost.crush - l.lost.sieve - l.lost.separate - l.lost.smelt));
const ingotCoins = (metal, mm3) => Math.max(1, Math.round((METAL_COINS[metal] * mm3) / 1000));
const cm3 = (v) => `${(Math.round(v / 10) / 100).toFixed(2)} cm³`;
const lotOf = async (page, id) => (await S(page)).ores[id];
const at = (box, fx, fy) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });

/** Buy a lump off the ore tab with a double press; returns its id. */
async function buyOre(page, input, { label, mobile }) {
  section = `${label} ore market`;
  await go(page, input, 'market', mobile);
  await tapLocator(page, input, page.locator('.chip[data-tab="ore"]'));
  await sleep(120);
  const rows = page.locator('.rows .row');
  const n = await rows.count();
  let st = await S(page);
  check(n === 8, `the merchant has raw ore (${n} lumps)`);
  let ok = true;
  let best = null;
  for (let i = 0; i < n; i++) {
    const id = await rows.nth(i).getAttribute('data-id');
    const l = st.ores[id];
    const price = Math.max(5, Math.ceil(((METAL_COINS[l.metal] * l.metalIn) / 1000) * 0.6));
    const text = await rows.nth(i).textContent();
    if (l.metalIn !== Math.round(l.size * GRADE_SHARE[l.grade]) || !text.includes(`Buy ${coinText(price)}`) || !text.includes(cm3(l.metalIn)) || !text.includes(l.grade)) ok = false;
    if ((await rows.nth(i).locator('.trade-btn').isDisabled()) !== price > st.coins) ok = false;
    // the most metal among those that can be paid for: it has to be enough for a ring
    if (price <= st.coins && (!best || l.metalIn > best.metalIn)) best = { ...l, price };
  }
  check(ok, 'each row names metal, grade, the metal its grade puts in the lump, and the price');
  await shot(page, `${label}-market-ore`);
  const btn = page.locator(`.rows .row[data-id="${best.id}"] .trade-btn`);
  await btn.scrollIntoViewIfNeeded();
  await sleep(80);
  const b = await btn.boundingBox();
  const c = at(b, 0.5, 0.5);
  await input.tap(c.x, c.y);
  await input.tap(c.x, c.y);
  await sleep(200);
  const st2 = await S(page);
  check(st2.coins === st.coins - best.price && st2.ores[best.id].owner === 'player', `a double press bought the lump once (${st.coins} → ${st2.coins})`);
  check((await page.evaluate(() => window.facetfall.app.current)) === 'market', 'the second press does not run off to the forge');
  await sleep(450);
  await tapLocator(page, input, page.locator('.to-forge'));
  await page.waitForFunction(() => window.facetfall.app.current === 'crush');
  await sleep(200);
  return best.id;
}

async function crushOre(page, input, id, { label, mobile }) {
  section = `${label} crush`;
  if (mobile) await tipCheck(page, section, '.crush-canvas');
  await shot(page, `${label}-crush`);
  const patches = await page.evaluate((id) => {
    const out = [];
    for (let i = 0; i < 1024; i++) out.push(window.facetfall.probe.orePatch(id, i % 32, i >> 5));
    return out;
  }, id);
  const targets = patchTargets(patches.map((p) => (p < 0 ? { kind: 'empty' } : { kind: 'rock', patch: p })));
  const geom = async () => {
    await atRest(page);
    const r = await page.locator('.crush-canvas').boundingBox();
    const n = await page.evaluate(() => document.querySelector('.crush-canvas').width);
    return (x, y) => ({ x: r.x + ((x + (n - 32) / 2 + 0.5) * r.width) / n, y: r.y + ((y + (n - 32) / 2 + 0.5) * r.height) / n });
  };
  let to = await geom();
  const corner = to(0, 0);
  await input.tap(corner.x, corner.y);
  await sleep(40);
  check((await lotOf(page, id)).crush.removed.length === 0, 'a tap beside the ore does nothing');
  const keys = [...targets.keys()];
  const hit = async (p) => {
    const q = targets.get(p);
    const c = to(q.x, q.y);
    await input.tap(c.x, c.y);
    await sleep(40);
    return lotOf(page, id);
  };
  let l = await hit(keys[0]);
  check(l.crush.removed.length === 1 && l.crush.removed[0] === keys[0] && leftIn(l) === l.metalIn, 'one tap turns exactly the tapped area into gravel, and loses nothing');
  await sleep(260);
  to = await geom();
  l = await hit(keys[0]);
  check(l.crush.removed.length === 1 && Math.abs(l.lost.crush - l.metalIn * 0.02) < 1, `hitting gravel again scatters 2% of the metal (${l.lost.crush.toFixed(1)} of ${l.metalIn})`);
  await shot(page, `${label}-crush-gravel`);
  for (const k of keys.slice(1)) l = await hit(k);
  await sleep(150);
  check(l.stage === 'gravel', `all ${keys.length} areas crushed: the ore is gravel (${l.stage})`);
  check(/scattered/.test(await page.locator('.bench-done').textContent()), 'the panel tells what was scattered');
  await shot(page, `${label}-crush-done`);
  await tapLocator(page, input, page.locator('.next-step'));
  await page.waitForFunction(() => window.facetfall.app.current === 'grind');
  await sleep(200);
}

async function grindOre(page, input, id, { label, mobile }) {
  section = `${label} grind`;
  if (mobile) await tipCheck(page, section, '.bench-canvas');
  await shot(page, `${label}-grind`);
  const box = await page.locator('.bench-canvas').boundingBox();
  const c = at(box, 0.5, 0.5);
  const r = box.width * 0.17;
  const before = leftIn(await lotOf(page, id));
  // moving without pressing does nothing with a mouse
  if (!mobile) {
    for (let i = 0; i < 8; i++) await input.move(c.x + Math.cos(i) * r, c.y + Math.sin(i) * r);
    check((await lotOf(page, id)).grind.passes === 0 && (await lotOf(page, id)).grind.progress === 0, 'moving over the bowl without pressing grinds nothing');
  }
  await input.down(c.x + r, c.y);
  let l = null;
  let half = false;
  for (let i = 1; i < 900; i++) {
    const a = i * 0.32;
    await input.move(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
    await sleep(8);
    if (i % 12) continue;
    l = await lotOf(page, id);
    if (l.grind.passes === 1 && !half) {
      half = true;
      await shot(page, `${label}-grind-grit`);
    }
    if (l.stage === 'dust') break;
  }
  await input.up();
  await sleep(150);
  check(half && l.stage === 'dust', `rubbing in circles turns gravel into grit and then dust (${l.stage})`);
  check(leftIn(l) === before, 'grinding loses no metal');
  await shot(page, `${label}-grind-done`);
  await tapLocator(page, input, page.locator('.next-step'));
  await page.waitForFunction(() => window.facetfall.app.current === 'sieve');
  await sleep(200);
}

/** Shake for `ms` at `hz` with an amplitude of `amp` sieve widths, or until the lot is sifted. */
async function shake(page, input, id, ms, hz, amp) {
  const g = await page.evaluate(() => {
    const c = document.querySelector('.bench-canvas');
    const r = c.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height * 0.25, unit: (r.width / c.width) * 48 };
  });
  await input.down(g.x, g.y);
  const t0 = Date.now();
  let k = 0;
  while (Date.now() - t0 < ms) {
    const t = (Date.now() - t0) / 1000;
    await input.move(g.x + Math.sin(t * hz * 2 * Math.PI) * amp * g.unit, g.y);
    await sleep(8);
    if (++k % 15 === 0 && (await lotOf(page, id)).stage !== 'dust') break;
  }
  await input.up();
  return lotOf(page, id);
}

async function siftOre(page, input, id, { label, mobile }) {
  section = `${label} sieve`;
  if (mobile) await tipCheck(page, section, '.bench-canvas');
  await shot(page, `${label}-sieve`);
  let l = await shake(page, input, id, 1200, 0.35, 0.22);
  check(l.sieve.progress < 1 && l.lost.sieve === 0, `shaking slowly hardly does a thing (${l.sieve.progress.toFixed(2)} of 18)`);
  const p0 = l.sieve.progress;
  l = await shake(page, input, id, 1100, 5, 0.28);
  const spilled = l.lost.sieve;
  check(spilled > 0, `shaking too hard throws metal off the sieve (−${spilled.toFixed(0)} mm³)`);
  await shot(page, `${label}-sieve-hard`);
  const p1 = l.sieve.progress;
  l = await shake(page, input, id, 1500, 1.9, 0.26);
  check(l.sieve.progress - p1 > 1.5 && l.sieve.progress > p0, `shaking at a good pace sifts it (${p1.toFixed(1)} → ${l.sieve.progress.toFixed(1)})`);
  l = await shake(page, input, id, 16000, 1.9, 0.26);
  await sleep(150);
  check(l.stage === 'sifted', `the lot is sifted (${l.stage})`);
  check(l.lost.sieve - spilled < l.metalIn * 0.04, `the good pace loses next to nothing (−${(l.lost.sieve - spilled).toFixed(1)} mm³)`);
  await shot(page, `${label}-sieve-done`);
  await tapLocator(page, input, page.locator('.next-step'));
  await page.waitForFunction(() => window.facetfall.app.current === 'separate');
  await sleep(200);
}

async function separateOre(page, input, id, { label, mobile, right }) {
  section = `${label} separate`;
  if (mobile && right) await tipCheck(page, section, '.bench-canvas');
  const l0 = await lotOf(page, id);
  const before = leftIn(l0);
  check(await page.locator('.use-method').isDisabled(), 'nothing happens before a method is picked');
  const fit = METHOD_FOR[l0.metal];
  const use = right ? fit : ['pan', 'magnet', 'froth'].find((m) => m !== fit);
  // looking at another method first is free
  await tapLocator(page, input, page.locator(`.method[data-method="${['pan', 'magnet', 'froth'].find((m) => m !== use)}"]`));
  await tapLocator(page, input, page.locator(`.method[data-method="${use}"]`));
  await sleep(80);
  check((await lotOf(page, id)).stage === 'sifted' && leftIn(await lotOf(page, id)) === before, 'looking at the methods costs nothing');
  const side = await page.locator('.bench-side').innerText();
  check(!/right|wrong method|needs/i.test(side.replace(/The wrong one/, '')), 'the panel does not say which method fits');
  await shot(page, `${label}-separate-${right ? 'right' : 'wrong'}`);
  await tapLocator(page, input, page.locator('.use-method'));
  await sleep(250);
  check((await page.locator('.metal-row .num').textContent()) === cm3(before), 'the result is not told before the method has run');
  await page.waitForFunction(() => !document.querySelector('.bench-done').hidden, null, { timeout: 5000 });
  const l = await lotOf(page, id);
  check(l.stage === 'concentrate' && l.method === use, `the dust is separated by ${use}`);
  if (right) check(leftIn(l) === before, `${use} is right for ${l.metal}: nothing lost`);
  else check(Math.abs(leftIn(l) - before * 0.25) <= 1, `${use} is wrong for ${l.metal}: 75% lost (${before} → ${leftIn(l)})`);
  const note = await page.locator('.bench-done').textContent();
  check(right ? /✓/.test(note) : /✕/.test(note) && /needs/.test(note), `the panel explains it: ${note}`);
  await shot(page, `${label}-separate-${right ? 'right' : 'wrong'}-done`);
  return l;
}

async function smeltOre(page, input, id, { label, mobile }) {
  section = `${label} smelt`;
  if (mobile) await tipCheck(page, section, '.bench-canvas');
  await shot(page, `${label}-smelt`);
  const l0 = await lotOf(page, id);
  const before = leftIn(l0);
  const zone = Math.ceil((MELTS[l0.metal] / 2200) * 30);
  let hb = await holdButton(page);
  const heat = () => page.evaluate((id) => {
    const l = window.facetfall.game.state.ores[id];
    return l ? { temp: l.smelt.temp, ms: l.smelt.ms, lit: l.smelt.lit, out: l.smelt.outMs } : null;
  }, id);
  await sleep(400);
  check((await heat()).temp === 0, 'the furnace waits for the first blow');
  let down = false;
  const set = async (want) => {
    if (want === down) return;
    down = want;
    if (want) await input.down(hb.x, hb.y);
    else await input.up();
  };
  let paused = false;
  let photo = false;
  let last = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const h = await heat();
    if (!h) break;
    last = h;
    // aim for the middle of the green and let go a little early: the air keeps coming
    await set(h.temp * 30 < zone + (down ? 1.5 : 2.1));
    if (h.ms > 3000 && !photo) {
      photo = true;
      await shot(page, `${label}-smelt-green`);
    }
    if (h.ms > 6000 && !paused) {
      paused = true;
      await set(false);
      await go(page, input, 'collection', mobile);
      const a = await heat();
      await sleep(700);
      const b = await heat();
      check(a.ms === b.ms && a.temp === b.temp, 'leaving the furnace pauses it');
      await go(page, input, 'forge', mobile);
      check((await page.evaluate(() => window.facetfall.app.current)) === 'smelt', 'Forge comes back to the bench that was left');
      await sleep(150);
      hb = await holdButton(page); // the tip is gone by now, so the button has moved
    }
    await sleep(25);
  }
  await set(false);
  await sleep(250);
  const st = await S(page);
  const got = st.crucible[l0.metal];
  check(!st.ores[id] && got > 0, `after 10 s the metal is in the crucible (${got} mm³ of ${before})`);
  check(!!last && Math.abs(got - before * (1 - 0.025 * (last.out / 1000))) <= before * 0.01, `only time outside the green burned metal off (${(last.out / 1000).toFixed(2)} s)`);
  check(got > before * 0.93, `steady hands keep at least 93% (${((100 * got) / before).toFixed(1)}%)`);
  await shot(page, `${label}-smelt-done`);
  await tapLocator(page, input, page.locator('.next-step'));
  await page.waitForFunction(() => window.facetfall.app.current === 'cast');
  await sleep(200);
  return { metal: l0.metal, got };
}

/** Hold the button until the mould is full. */
async function pour(page, input) {
  const hb = await holdButton(page);
  await input.down(hb.x, hb.y);
  await page.waitForSelector('.cast-result:not([hidden])', { timeout: 8000 });
  await input.up();
  await sleep(100);
}

async function castAll(page, input, { metal, got }, { label, mobile }) {
  section = `${label} cast`;
  if (mobile) await tipCheck(page, section, '.bench-canvas');
  await shot(page, `${label}-cast`);
  // drag the slider to about a third: any amount makes an ingot
  const sl = await page.locator('.amount').boundingBox();
  await input.down(sl.x + sl.width - 12, sl.y + sl.height / 2);
  for (let i = 1; i <= 8; i++) await input.move(sl.x + sl.width - 12 - (sl.width * 0.66 * i) / 8, sl.y + sl.height / 2);
  await input.up();
  await sleep(80);
  const size = Number(await page.locator('.amount').inputValue());
  check(size > got * 0.15 && size < got * 0.55, `the slider sets the size of the ingot (${size} of ${got} mm³)`);
  // letting go early only pauses the pour
  const text = () => page.locator('.hold-btn').textContent();
  const hb = await holdButton(page);
  await input.tap(hb.x, hb.y);
  await sleep(100);
  let st = await S(page);
  check(Object.keys(st.ingots).length === 0 && st.crucible[metal] === got, 'a tap casts nothing and costs nothing');
  await input.hold(hb.x, hb.y, 500);
  await sleep(1500);
  st = await S(page);
  check(Object.keys(st.ingots).length === 0 && st.crucible[metal] === got, `letting go half-way costs no metal (${st.crucible[metal]} of ${got})`);
  check(/continue/i.test(await text()), `the pour waits to go on ("${await text()}")`);
  await shot(page, `${label}-cast-paused`);
  // with the tip gone the button may have moved
  await pour(page, input);
  st = await S(page);
  const ingot = Object.values(st.ingots)[0];
  check(!!ingot && ingot.volume === size && st.crucible[metal] === got - size, `the ingot took exactly that much (${ingot && ingot.volume}, ${st.crucible[metal]} left)`);
  check((await page.locator('.cast-result').textContent()).includes(coinText(ingotCoins(metal, size))), 'the panel shows what the ingot sells for');
  await page.waitForTimeout(700);
  await shot(page, `${label}-cast-ingot`);
  await sleep(900);
  // melt it back
  await tapLocator(page, input, page.locator('.cast-result button', { hasText: 'Cast more' }));
  await sleep(120);
  await tapLocator(page, input, page.locator('.melt-btn'));
  await page.waitForSelector('.ingot-dialog[open]');
  await sleep(100);
  await shot(page, `${label}-melt-dialog`);
  await tapLocator(page, input, page.locator(`.shape-card[data-ingot="${ingot.id}"]`));
  await sleep(150);
  st = await S(page);
  check(Object.keys(st.ingots).length === 0 && st.crucible[metal] === got, 'melting the ingot gives all of its metal back');
  // jewellery: too little metal means it cannot be picked
  await tapLocator(page, input, page.locator('.item-choice'));
  await page.waitForSelector('.item-dialog[open]');
  await sleep(120);
  await shot(page, `${label}-item-dialog`);
  const cards = await page.locator('.item-dialog .shape-card').evaluateAll((els) => els.map((e) => ({ item: e.dataset.item, off: e.disabled, note: e.querySelector('.shape-note').textContent })));
  check(cards.length === 13, `ingot and 12 pieces to cast (${cards.length})`);
  check(cards.slice(1).every((c) => c.off === Number(c.note) * 1000 > got), 'a piece can be picked exactly when there is enough metal for it');
  await tapLocator(page, input, page.locator('.shape-card[data-item="ring"]'));
  await sleep(120);
  await pour(page, input);
  st = await S(page);
  const ring = Object.values(st.pieces)[0];
  check(!!ring && ring.item === 'ring' && ring.volume === RING.volume && st.crucible[metal] === got - RING.volume, `a ring takes 0.60 cm³ (${st.crucible[metal]} left)`);
  const worth = Math.round(((METAL_COINS[metal] * RING.volume) / 1000) * 1.6) + RING.work;
  check((await page.locator('.cast-result').textContent()).includes(coinText(worth)), `an empty ${metal} ring is worth ${worth}`);
  await sleep(1900);
  await shot(page, `${label}-cast-ring`);
  await tapLocator(page, input, page.locator('.cast-result button', { hasText: 'Set gems' }));
  await page.waitForFunction(() => window.facetfall.app.current === 'set');
  await sleep(200);
  return { ring: ring.id, worth };
}

/** Finished gems made through the rules: this run is about setting them. */
const makeGems = (page, n) =>
  page.evaluate((n) => {
    const { game: g, probe } = window.facetfall;
    const out = [];
    for (let k = 0; k < n; k++) {
      const t = performance.now();
      g.mineTap(t - 10500);
      for (let i = 0; i < 70; i++) g.mineTap(t - 100);
      const id = g.extract(t).stone.id;
      for (let i = 0; i < 1024 && g.stone(id).stage !== 'rough'; i++) {
        const c = probe.classify(id, i % 32, i >> 5);
        if (c && c.kind === 'rock') g.strike(id, i % 32, i >> 5);
      }
      g.chooseShape(id, ['round', 'pear', 'octagon'][k % 3]);
      while (g.stone(id).stage !== 'cut') g.commitFacet(id, g.zoneFor(g.stone(id)).perfectStart);
      for (let p = 0; p < 3; p++) {
        if (p) g.selectPad(id, p);
        while (g.stone(id).polish.passes === p) g.rub(id, 0.5);
      }
      g.keep(id);
      out.push(id);
    }
    return out;
  }, n);

/** Read the bar on screen: which steps are green, straight from its pixels. */
const greenSteps = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('.hold-surface canvas');
    const steps = 30;
    const cw = (c.width - 4) / steps;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const out = [];
    for (let k = 0; k < steps; k++) {
      const i = (6 * c.width + Math.floor(2 + (k + 0.5) * cw)) * 4;
      if (d[i + 1] > 150 && d[i] < 140) out.push(k);
    }
    return out;
  });

/** One bar with a real hold, let go on green. */
async function greenBar(page, input) {
  const green = await greenSteps(page);
  const hb = await holdButton(page);
  await input.down(hb.x, hb.y);
  await page.waitForFunction((t) => (window.facetfall.probe.setStep() ?? -1) >= t, green[0], { polling: 'raf', timeout: 5000 }).catch(() => {});
  await input.up();
  await sleep(80);
  return green.length;
}

async function setGems(page, input, { ring, worth }, { label, mobile }) {
  section = `${label} set`;
  check(/No gems/.test(await page.locator('.gem-choice').textContent()) && (await page.locator('.hold-btn').isDisabled()), 'without a finished gem there is nothing to set');
  await shot(page, `${label}-set-empty`);
  const [gem] = await makeGems(page, 1);
  await sleep(100);
  await tapLocator(page, input, page.locator('.gem-choice'));
  await page.waitForSelector('.gem-dialog[open]');
  await sleep(100);
  await shot(page, `${label}-gem-dialog`);
  await tapLocator(page, input, page.locator(`.shape-card[data-gem="${gem}"]`));
  await sleep(200);
  if (mobile) await tipCheck(page, section, '.seat-canvas');
  // both ways can be looked at before the first bar
  await tapLocator(page, input, page.locator('.style-btn[data-style="flush"]'));
  await sleep(120);
  const hard = await greenSteps(page);
  await tapLocator(page, input, page.locator('.style-btn[data-style="prong"]'));
  await sleep(120);
  const easy = await greenSteps(page);
  check(easy.length === 6 && hard.length === 2, `prongs have a wide green, flush hardly any (${easy.length} and ${hard.length} steps)`);
  await shot(page, `${label}-set-ready`);
  // a cancelled hold changes nothing
  const hb = await holdButton(page);
  await input.down(hb.x, hb.y);
  await sleep(120);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await input.up();
  await sleep(120);
  check((await S(page)).pieces[ring].slots[0].bars.length === 0, 'a hold that is broken off sets nothing');
  for (let i = 0; i < 4; i++) {
    await greenBar(page, input);
    const s = (await S(page)).pieces[ring].slots[0];
    check(s.stoneId === gem && s.style === 'prong' && s.bars.length === i + 1 && s.bars[i] === 'perfect', `prong ${i + 1} bent on green (${s.bars.join(', ')})`);
    if (i === 1) {
      await shot(page, `${label}-set-half`);
      check((await page.locator('.styles').isHidden()) && (await page.locator('.gem-choice').isHidden()), 'the first prong locks the gem and the setting');
      // half set, then away and back
      await go(page, input, 'market', mobile);
      await tapLocator(page, input, page.locator('.chip[data-tab="sell"]'));
      await sleep(100);
      check(await page.locator(`.rows .row[data-id="${ring}"] .trade-btn`).isDisabled(), 'a ring with a half-set gem cannot be sold');
      check((await page.locator(`.rows .row[data-id="${gem}"]`).count()) === 0, 'and its gem is no longer for sale by itself');
      await go(page, input, 'forge', mobile);
      await sleep(100);
    } else await sleep(800);
  }
  await sleep(200);
  const st = await S(page);
  const alone = sellPrice(st.stones[gem].species, scoreOf(st.stones[gem]));
  const total = worth + Math.round(alone * 1.24);
  check((await page.locator('.set-side .value-line').textContent()).includes(coinText(total)), `four good prongs add 24% to the gem: ${worth} + ${alone} × 1.24 = ${total}`);
  await shot(page, `${label}-set-done`);
  // sell it from the collection, once
  await tapLocator(page, input, page.locator('.set-side button', { hasText: 'See it' }));
  await page.waitForFunction(() => window.facetfall.app.current === 'collection');
  await sleep(150);
  const detail = await page.locator('.detail-panel').textContent();
  check(/ring/i.test(detail) && /Prongs \+24%/.test(detail) && detail.includes(coinText(total)), 'the collection shows the ring, its setting and its price');
  await shot(page, `${label}-collection-ring`);
  const sell = await page.locator('.detail-foot button').boundingBox();
  const c = at(sell, 0.5, 0.5);
  await input.tap(c.x, c.y);
  await input.tap(c.x, c.y);
  await sleep(250);
  const st2 = await S(page);
  const receipt = await page.locator('.detail-panel').textContent();
  check(/\w+ ring went to the merchant\./.test(receipt), `the receipt calls the ring by its name (${receipt.slice(0, 60)})`);
  check(st2.coins === st.coins + total && !st2.pieces[ring] && !(st2.stones[gem] && st2.stones[gem].owner === 'player'), `the ring sold once, gem and all, for ${total}`);
}

/** The rest of the forge: a wrong method, a flush setting that goes wrong, selling an ingot. */
async function forgeRest(page, input, { label, mobile }) {
  const ids = await page.evaluate(() => {
    const { game: g, app, probe } = window.facetfall;
    const f = g.forge;
    g.state.coins = 50000;
    const offer = f.offers()[0];
    f.buyOre(offer.id);
    const l = f.lot(offer.id);
    for (let i = 0; i < 1024 && l.stage === 'raw'; i++) if (!l.crush.removed.includes(probe.orePatch(l.id, i % 32, i >> 5))) f.crush(l.id, i % 32, i >> 5);
    while (l.stage === 'gravel') f.grind(l.id, 1);
    while (l.stage === 'dust') f.sift(l.id, { travel: 2, spill: 0 });
    g.setActive('separate', l.id);
    app.go('separate');
    return { lot: l.id };
  });
  await sleep(200);
  await separateOre(page, input, ids.lot, { label, mobile, right: false });
  section = `${label} flush`;
  const metal = (await lotOf(page, ids.lot)).metal;
  const [gem] = await makeGems(page, 1);
  const piece = await page.evaluate((metal) => {
    const { game: g, app } = window.facetfall;
    g.state.crucible[metal] = 3000;
    const p = g.forge.cast(metal, 'pendant').piece.id;
    g.forge.cast(metal, 'ingot', 1500);
    g.setActive('set', p);
    app.go('set');
    return p;
  }, metal);
  await sleep(200);
  await tapLocator(page, input, page.locator('.gem-choice'));
  await page.waitForSelector('.gem-dialog[open]');
  await tapLocator(page, input, page.locator(`.shape-card[data-gem="${gem}"]`));
  await sleep(100);
  await tapLocator(page, input, page.locator('.style-btn[data-style="flush"]'));
  await sleep(100);
  await shot(page, `${label}-flush`);
  const hb = await holdButton(page);
  await input.tap(hb.x, hb.y); // let go at once: always red
  await sleep(200);
  const st = await S(page);
  const s = st.pieces[piece].slots[0];
  check(s.style === 'flush' && s.bars.length === 1 && s.bars[0] === 'rough', 'flush takes one bar, and letting go at once is a miss');
  const alone = sellPrice(st.stones[gem].species, scoreOf(st.stones[gem]));
  const empty = Math.round(((METAL_COINS[metal] * 900) / 1000) * 1.6) + 38;
  check((await page.locator('.set-side .value-line').textContent()).includes(coinText(empty + Math.round(alone * 0.8))), 'a rough rim takes 20% off the gem');
  await sleep(800);
  await shot(page, `${label}-flush-rough`);
  section = `${label} ingot sale`;
  await go(page, input, 'collection', mobile);
  await tapLocator(page, input, page.locator('.chip[data-tab="ingots"]'));
  await sleep(100);
  await shot(page, `${label}-collection-ingots`);
  await go(page, input, 'market', mobile);
  await tapLocator(page, input, page.locator('.chip[data-tab="sell"]'));
  await sleep(100);
  const ingot = Object.values(st.ingots)[0];
  const btn = page.locator(`.rows .row[data-id="${ingot.id}"] .trade-btn`);
  await btn.scrollIntoViewIfNeeded();
  await sleep(100);
  const price = ingotCoins(metal, 1500);
  check((await btn.textContent()).includes(coinText(price)), `an ingot sells for its metal (${price})`);
  const c = at(await btn.boundingBox(), 0.5, 0.5);
  await input.tap(c.x, c.y);
  await input.tap(c.x, c.y);
  await sleep(200);
  const st2 = await S(page);
  check(st2.coins === st.coins + price && !st2.ingots[ingot.id], `sold once (${st.coins} → ${st2.coins})`);
  await shot(page, `${label}-market-metal`);
  await page.reload();
  await page.waitForFunction(() => !!window.facetfall);
  const st3 = await S(page);
  check(JSON.stringify([st3.coins, st3.ores, st3.crucible, st3.ingots, st3.pieces]) === JSON.stringify([st2.coins, st2.ores, st2.crucible, st2.ingots, st2.pieces]), 'ore, metal and jewellery survive a reload');
}

/** What the merchant gives for ore: 70% of the 60% they ask for the metal in it. */
const oreCoins = (l) => Math.max(1, Math.floor(((METAL_COINS[l.metal] * leftIn(l)) / 1000) * 0.6 * 0.7));

/** A pick dialog that is open: on screen as a whole, with every name inside its card. */
async function pickDialogCheck(page, what, n) {
  await atRest(page);
  const r = await page.evaluate(() => {
    const d = document.querySelector('dialog[open]').getBoundingClientRect();
    const cards = [...document.querySelectorAll('dialog[open] .shape-card')];
    const wide = cards.flatMap((c) => [...c.querySelectorAll('.shape-name, .shape-note')].filter((t) => t.getBoundingClientRect().width > c.clientWidth + 1).map((t) => t.textContent));
    return { n: cards.length, inside: d.left >= 0 && d.top >= 0 && d.right <= innerWidth && d.bottom <= innerHeight, wide };
  });
  check(r.n === n && r.inside && !r.wide.length, `${what}: the dialog shows all ${n} (${JSON.stringify(r)})`);
}

/** Nine lots at every bench: any of them can be picked, looked up in the collection, and sold. */
async function manyOres(page, input, { label, mobile }) {
  const waiting = await page.evaluate(() => {
    const { game: g, app, probe } = window.facetfall;
    const f = g.forge;
    for (const l of f.lots()) f.sellOre(l.id);
    const work = {
      crush: () => {},
      grind: (l) => {
        for (let i = 0; i < 1024 && l.stage === 'raw'; i++) if (!l.crush.removed.includes(probe.orePatch(l.id, i % 32, i >> 5))) f.crush(l.id, i % 32, i >> 5);
      },
      sieve: (l) => {
        while (l.stage === 'gravel') f.grind(l.id, 1);
      },
      separate: (l) => {
        while (l.stage === 'dust') f.sift(l.id, { travel: 2, spill: 0.1 });
      },
      smelt: (l) => f.separate(l.id, 'magnet'),
    };
    const steps = Object.keys(work);
    const out = {};
    steps.forEach((step, k) => {
      out[step] = [];
      for (let i = 0; i < 9; i++) {
        g.state.coins = 50000;
        const o = f.offers()[i % 8];
        f.buyOre(o.id);
        for (const s of steps.slice(0, k + 1)) work[s](f.lot(o.id));
        out[step].push(o.id);
      }
      app.tips.mark(step);
    });
    return out;
  });
  const onBench = (step) => page.evaluate((step) => window.facetfall.game.forge.current(step).id, step);
  for (const [step, ids] of Object.entries(waiting)) {
    section = `${label} choose at ${step}`;
    await go(page, input, step, mobile);
    const change = page.locator('.change-btn');
    check(/8 more/.test(await change.textContent()), 'the bench says how many more are waiting');
    await tapLocator(page, input, change);
    await page.waitForSelector('.ore-dialog[open]');
    await pickDialogCheck(page, step, 9);
    if (step === 'crush' || step === 'smelt') await shot(page, `${label}-choose-${step}`);
    const st = await S(page);
    const keys = await page.$$eval('.ore-dialog .shape-card', (l) => l.map((e) => e.dataset.ore));
    const worth = keys.map((k) => oreCoins(st.ores[k]));
    check([...keys].sort().join() === [...ids].sort().join() && worth.every((w, i) => !i || w <= worth[i - 1]), `everything at the bench is there, the dearest first (${worth.join(' ')})`);
    // closing it changes nothing, the last one is as easy to take as the first
    const before = await onBench(step);
    await tapLocator(page, input, page.locator('.ore-dialog .dialog-close'));
    await sleep(120);
    check((await page.locator('dialog[open]').count()) === 0 && (await onBench(step)) === before, 'closing the dialog keeps the ore on the bench');
    for (const pick of [keys.at(-1), keys[0]]) {
      await sleep(450);
      await tapLocator(page, input, page.locator('.change-btn'));
      await page.waitForSelector('.ore-dialog[open]');
      await tapLocator(page, input, page.locator(`.shape-card[data-ore="${pick}"]`));
      await sleep(120);
      const name = (await page.locator('.bench-side .stone-name').textContent()).toLowerCase();
      check((await onBench(step)) === pick && name.includes(st.ores[pick].metal) && (await page.locator('dialog[open]').count()) === 0, `the picked ore is on the bench (${name})`);
    }
  }
  section = `${label} choose at smelt`;
  const lit = await onBench('smelt');
  const hb = await holdButton(page);
  await input.down(hb.x, hb.y);
  await sleep(500);
  await input.up();
  check((await lotOf(page, lit)).smelt.temp > 0, 'the furnace is running');
  await tapLocator(page, input, page.locator('.change-btn'));
  await page.waitForSelector('.ore-dialog[open]');
  const s1 = (await lotOf(page, lit)).smelt;
  await sleep(400);
  const s2 = (await lotOf(page, lit)).smelt;
  check(s1.temp === s2.temp && s1.ms === s2.ms, 'and waits while the player chooses');
  await tapLocator(page, input, page.locator('.ore-dialog .dialog-close'));
  // done with one: the next is up to the player
  section = `${label} next ore`;
  const last = await page.evaluate(() => {
    const { game: g, app, probe } = window.facetfall;
    app.go('crush');
    const l = g.forge.current('crush');
    let left = new Set(Array.from({ length: 1024 }, (_, i) => probe.orePatch(l.id, i % 32, i >> 5)).filter((p) => p >= 0)).size - l.crush.removed.length;
    for (let i = 0; i < 1024 && left > 1; i++) {
      const p = probe.orePatch(l.id, i % 32, i >> 5);
      if (p < 0 || l.crush.removed.includes(p)) continue;
      g.forge.crush(l.id, i % 32, i >> 5);
      left--;
    }
    const at = Array.from({ length: 1024 }, (_, i) => i).filter((i) => probe.orePatch(l.id, i % 32, i >> 5) >= 0 && !l.crush.removed.includes(probe.orePatch(l.id, i % 32, i >> 5)));
    const i = at[at.length >> 1];
    return { id: l.id, x: i % 32, y: i >> 5 };
  });
  await sleep(200);
  await atRest(page);
  const lump = await page.locator('.crush-canvas').boundingBox();
  await input.tap(lump.x + ((last.x + 6.5) * lump.width) / 44, lump.y + ((last.y + 6.5) * lump.height) / 44);
  await sleep(300);
  check((await lotOf(page, last.id)).stage === 'gravel' && (await page.locator('.change-btn').isHidden()), 'the last blow finishes the lump');
  await tapLocator(page, input, page.locator('.next-ore'));
  await page.waitForSelector('.ore-dialog[open]');
  await pickDialogCheck(page, 'next ore', 8);
  const next = await page.locator('.ore-dialog .shape-card').nth(5).getAttribute('data-ore');
  await tapLocator(page, input, page.locator(`.shape-card[data-ore="${next}"]`));
  await sleep(120);
  check((await onBench('crush')) === next && (await page.locator('.bench-done').isHidden()), 'the next ore is the one that was picked');

  section = `${label} ores in the collection`;
  await go(page, input, 'collection', mobile);
  await tapLocator(page, input, page.locator('.chip[data-tab="ores"]'));
  await sleep(120);
  await tapLocator(page, input, page.locator('.pager button').last());
  await sleep(100);
  check(/2 \/ 4/.test(await page.locator('.pager').textContent()), 'all 45 ores are on four pages');
  await page.evaluate(() => (document.querySelector('.view').scrollTop = 0));
  const slot = page.locator('.grid .slot').nth(9);
  const id = await slot.getAttribute('data-id');
  await tapLocator(page, input, slot);
  await sleep(100);
  await page.evaluate(() => (document.querySelector('.view').scrollTop = 0));
  await shot(page, `${label}-collection-ores`);
  const l = await lotOf(page, id);
  const detail = await page.locator('.detail-panel').textContent();
  const pays = oreCoins(l);
  check(detail.includes(cm3(leftIn(l))) && detail.includes(coinText(l.boughtFor)) && detail.includes(`Sell ${coinText(pays)}`) && pays < l.boughtFor, `it shows the metal, what it cost (${l.boughtFor}) and what it sells for (${pays})`);
  const c0 = (await S(page)).coins;
  const sell = at(await page.locator('.detail-foot button').last().boundingBox(), 0.5, 0.5);
  await input.tap(sell.x, sell.y);
  await input.tap(sell.x, sell.y);
  await sleep(200);
  let st = await S(page);
  check(!st.ores[id] && st.coins === c0 + pays && Object.values(st.ores).filter((o) => o.owner === 'player').length === 44, `a double press sold it once (${c0} → ${st.coins})`);
  await sleep(450);
  // from the shelf to the bench it is waiting at
  const other = page.locator('.grid .slot').nth(1);
  const oid = await other.getAttribute('data-id');
  await tapLocator(page, input, other);
  await sleep(100);
  await tapLocator(page, input, page.locator('.work-ore'));
  await sleep(200);
  const where = await page.evaluate(() => window.facetfall.app.current);
  check(waiting[where].includes(oid) || oid === last.id, `the shelf leads to the right bench (${where})`);
  check((await onBench(where)) === oid, 'with that ore on it');

  section = `${label} ore sale`;
  await go(page, input, 'market', mobile);
  await tapLocator(page, input, page.locator('.chip[data-tab="sell"]'));
  await sleep(120);
  const row = page.locator(`.rows .row[data-id="${oid}"]`);
  await row.scrollIntoViewIfNeeded();
  await sleep(80);
  const price = oreCoins(st.ores[oid]);
  check((await row.textContent()).includes(`Sell ${coinText(price)}`), `ore is on the sell list for ${price}`);
  await shot(page, `${label}-market-sell-ore`);
  await tapLocator(page, input, row.locator('.trade-btn'));
  await sleep(150);
  const st2 = await S(page);
  check(!st2.ores[oid] && st2.coins === st.coins + price && /✓ Sold/.test(await row.textContent()), `sold, with a receipt (${st.coins} → ${st2.coins})`);

  section = `${label} choose a piece`;
  const pieces = await page.evaluate(() => {
    const { game: g, app } = window.facetfall;
    g.state.crucible.platinum = 30000;
    for (const p of g.forge.pieces()) g.forge.sellPiece(p.id);
    app.tips.mark('set');
    return ['ring', 'trilogy', 'earrings', 'pendant', 'brooch', 'bracelet', 'necklace', 'armband'].map((i) => g.forge.cast('platinum', i).piece.id);
  });
  await go(page, input, 'set', mobile);
  await tapLocator(page, input, page.locator('.change-btn'));
  await page.waitForSelector('.piece-dialog[open]');
  await pickDialogCheck(page, 'set', 8);
  await shot(page, `${label}-choose-piece`);
  await tapLocator(page, input, page.locator(`.shape-card[data-piece="${pieces[7]}"]`));
  await sleep(120);
  check(/platinum armband/i.test(await page.locator('.set-side .stone-name').textContent()), 'the eighth piece can be picked too');
}

/** The whole forge with real input: raw ore from the market to a ring with a gem, sold. With `ores`: a workshop full of ore instead. */
async function forgeRun(browser, mobile, ores = false) {
  const label = `${ores ? 'ores' : 'forge'}${mobile ? ' phone' : ''}`;
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: DSF, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: DSF });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const input = new Input(page, mobile, mobile ? await ctx.newCDPSession(page) : null);
  await page.goto(`${BASE}?reset#mine`);
  await page.waitForFunction(() => !!window.facetfall);
  await sleep(300);
  section = label;
  const o = { label, mobile };
  if (ores) {
    await manyOres(page, input, o);
    section = label;
    check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ''}`);
    await ctx.close();
    return;
  }
  await go(page, input, 'forge', mobile);
  check(/No ore/.test(await page.locator('.empty-state').textContent()), 'an empty forge says where to get ore');
  await signCheck(page, 'forge', 'crush');
  const id = await buyOre(page, input, o);
  await crushOre(page, input, id, o);
  await grindOre(page, input, id, o);
  await siftOre(page, input, id, o);
  await separateOre(page, input, id, { ...o, right: true });
  await tapLocator(page, input, page.locator('.next-step'));
  await page.waitForFunction(() => window.facetfall.app.current === 'smelt');
  await sleep(200);
  const metal = await smeltOre(page, input, id, o);
  await setGems(page, input, await castAll(page, input, metal, o), o);
  await forgeRest(page, input, o);
  section = label;
  check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ''}`);
  await ctx.close();
}

/** Every bench on phones of several sizes: all of it on screen, first visit with its tip and after. */
async function forgePhonesRun(browser, sizes) {
  await Promise.all(
    sizes.map(async ([width, height]) => {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: DSF, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      const input = new Input(page, true, await ctx.newCDPSession(page));
      const name = `${width}x${height}`;
      const look = async (what, art, scrolls = false) => {
        await sleep(220);
        await atRest(page);
        await page.screenshot({ path: path.join(OUT, `phone-${name}-${what}.png`) });
        section = 'forge phones';
        const r = await page.evaluate(() => {
          const v = document.querySelector('.view');
          const size = { wide: document.querySelector('.app').scrollWidth - innerWidth, down: v.scrollHeight - v.clientHeight, across: v.scrollWidth - v.clientWidth };
          // what sticks out below the end of the scroll range can never be seen
          v.scrollTop = 1e4;
          const lost = Math.max(...[...v.children].filter((e) => e.tagName !== 'DIALOG').map((e) => e.getBoundingClientRect().bottom)) - v.getBoundingClientRect().bottom;
          v.scrollTop = 0;
          return { ...size, lost: Math.round(lost) };
        });
        check(r.wide <= 0 && r.across <= 1 && r.lost <= 1 && (scrolls || r.down <= 1), `${name} ${what}: everything ${scrolls ? 'can be reached' : 'fits'} (${JSON.stringify(r)})`);
        await layoutCheck(page, `${name} ${what}`);
        section = 'forge phones';
        if (art) await tipCheck(page, `${name} ${what}`, art);
      };
      await page.goto(`${BASE}?reset#market`);
      await page.waitForFunction(() => !!window.facetfall);
      const gems = await makeGems(page, 3);
      await page.evaluate(() => {
        const { game: g, app, probe } = window.facetfall;
        const f = g.forge;
        g.state.coins = 99999;
        const lots = [0, 1, 2, 3].map(() => f.offers()[0]).map((o, i) => f.offers()[i]);
        for (const o of lots) f.buyOre(o.id);
        window.T = {
          lots,
          to(l, stage) {
            for (let i = 0; i < 1024 && l.stage === 'raw' && stage !== 'raw'; i++) if (!l.crush.removed.includes(probe.orePatch(l.id, i % 32, i >> 5))) f.crush(l.id, i % 32, i >> 5);
            while (l.stage === 'gravel' && stage !== 'gravel') f.grind(l.id, 1);
            while (l.stage === 'dust' && stage !== 'dust') f.sift(l.id, { travel: 2, spill: 0 });
            if (l.stage === 'sifted' && stage === 'concentrate') f.separate(l.id, 'pan');
          },
        };
        app.go('crush');
      });
      await look('crush', '.crush-canvas');
      await signCheck(page, 'forge', 'crush');
      for (const [view, stage] of [['grind', 'gravel'], ['sieve', 'dust'], ['separate', 'sifted'], ['smelt', 'concentrate']]) {
        await page.evaluate(({ view, stage }) => {
          for (const l of window.T.lots.slice(0, 3)) window.T.to(l, stage);
          window.facetfall.app.go(view);
        }, { view, stage });
        await look(view, '.bench-canvas');
        // the same bench on a later visit: no tip, and the way to the other ores in its place
        await page.evaluate((view) => {
          window.facetfall.app.tips.mark(view);
          window.facetfall.app.go('mine');
          window.facetfall.app.go(view);
        }, view);
        await look(`${view}-later`);
        await page.locator('.change-btn').tap();
        await page.waitForSelector('.ore-dialog[open]');
        await pickDialogCheck(page, `${name} ${view}`, 3);
        await page.locator('.ore-dialog .dialog-close').tap();
      }
      // three or four lots are at the furnace now: they are all on their shelf
      await page.evaluate(() => {
        const { app } = window.facetfall;
        app.collectionTab = 'ores';
        app.go('collection');
      });
      await look('collection-ores');
      // with more than a page of them, the last row and the page buttons can still be reached
      await page.evaluate(() => {
        const { game: g, app } = window.facetfall;
        for (let i = 0; i < 12; i++) g.forge.buyOre(g.forge.offers()[0].id);
        app.refresh();
      });
      await page.locator('.pager button').last().scrollIntoViewIfNeeded();
      const turn = await page.evaluate(() => {
        const b = document.querySelector('.pager button:last-child').getBoundingClientRect();
        const s = document.querySelector('.stage').getBoundingClientRect();
        return b.top >= s.top && b.bottom <= s.bottom;
      });
      check(turn, `${name}: the page buttons of a full shelf can be reached`);
      await page.evaluate(() => {
        const { game: g, app } = window.facetfall;
        g.state.crucible.gold = 20000;
        g.state.crucible.silver = 4000;
        app.go('cast');
        g.setActive('cast', 'gold');
      });
      await look('cast', '.bench-canvas');
      await page.locator('.item-choice').tap();
      await page.waitForSelector('.item-dialog[open]');
      await look('item-dialog');
      const d = await page.evaluate(() => {
        const r = document.querySelector('.item-dialog').getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
      });
      check(d, `${name}: the whole list of pieces is on screen`);
      await page.locator('.shape-card[data-item="necklace"]').tap();
      await look('cast-necklace');
      await page.evaluate(() => window.facetfall.game.forge.cast('silver', 'ingot', 900));
      await look('cast-with-ingot');
      await pour(page, input);
      await look('cast-done');
      await page.locator('.cast-result button', { hasText: 'Set gems' }).tap();
      await page.locator('.gem-choice').tap();
      await page.waitForSelector('.gem-dialog[open]');
      await page.locator(`.shape-card[data-gem="${gems[0]}"]`).tap();
      await look('set', '.seat-canvas');
      await page.evaluate((gem) => {
        const { game: g, app } = window.facetfall;
        app.tips.mark('set');
        app.go('mine');
        app.go('set');
        const p = g.forge.pieces()[0];
        for (let i = 0; i < 4; i++) g.forge.setBar(p.id, 0, gem, 'prong', 12);
      }, gems[0]);
      await look('set-second-slot');
      await page.locator('.gem-choice').tap();
      await page.waitForSelector('.gem-dialog[open]');
      await page.locator(`.shape-card[data-gem="${gems[1]}"]`).tap();
      await look('set-second-gem');
      await page.evaluate(() => {
        const { app } = window.facetfall;
        app.collectionTab = 'jewellery';
        app.go('collection');
      });
      await look('collection', null, true); // three gems with long names take more lines than the smallest phone has
      await page.evaluate(() => {
        const { app } = window.facetfall;
        app.marketTab = 'sell';
        app.go('market');
      });
      await look('market-sell');
      await ctx.close();
    }),
  );
}

// ------------------------------------------------------------------ the guild

/** Orders, tools, a promotion and a new shaft, with every press a real one. */
async function guildRun(browser, mobile) {
  const label = `guild${mobile ? ' phone' : ''}`;
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: DSF, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: DSF });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const input = new Input(page, mobile, mobile ? await ctx.newCDPSession(page) : null);
  const reload = async () => {
    await page.reload();
    await page.waitForFunction(() => !!window.facetfall);
    await sleep(200);
  };
  const twice = async (locator) => {
    await locator.scrollIntoViewIfNeeded();
    await atRest(page);
    const c = at(await locator.boundingBox(), 0.5, 0.5);
    await input.tap(c.x, c.y);
    await input.tap(c.x, c.y);
    await sleep(200);
  };
  const row = (o) => page.locator(`.rows .row[data-id="${o.id}"]`);
  const badge = () => page.locator(`${mobile ? '.tabbar' : '.tabs'} .tab[data-view="guild"] .badge`).evaluate((b) => (b.hidden || !b.offsetWidth ? '' : b.textContent));
  await page.goto(`${BASE}?reset#mine`);
  await page.waitForFunction(() => !!window.facetfall);
  await sleep(300);

  section = `${label} orders`;
  check((await page.locator('.shaft-btn').isVisible()) === false, 'with one shaft there is nothing to choose in the mine');
  await go(page, input, 'guild', mobile);
  let st = await S(page);
  check(st.guild.orders.length === 3 && (await page.locator('.rows .row[data-id]').count()) === 3, 'three clients are waiting');
  check((await page.locator('.rows .deliver:not([disabled])').count()) === 0 && (await page.locator('.show-master').isDisabled()), 'with nothing made there is nothing to deliver or to show');
  check((await badge()) === '', 'and no number on the tab');
  await shot(page, `${label}-start`);

  // passing on somebody: the place is free until there is a new stone
  const gone = st.guild.orders[1];
  await twice(row(gone).locator('.pass-order'));
  st = await S(page);
  check(st.guild.orders.length === 2 && !st.guild.orders.some((o) => o.id === gone.id), 'a double press on Pass sends one client away');
  const gems = await makeGems(page, 2);
  await sleep(300);
  st = await S(page);
  check(st.guild.orders.length === 3, 'somebody else came in after the next stone');

  // delivering: two gems fit, so there is a choice
  const first = st.guild.orders[0];
  check(Number(await badge()) >= 1, 'the tab says that an order can be filled');
  check(/\(2\)/.test(await row(first).locator('.deliver').textContent()), 'the button says how many gems would do');
  await tapLocator(page, input, row(first).locator('.deliver'));
  await page.waitForSelector('.thing-dialog[open]');
  await pickDialogCheck(page, label, 2);
  await shot(page, `${label}-choose`);
  const pays = sellPrice(st.stones[gems[0]].species, scoreOf(st.stones[gems[0]])) + first.bonus;
  check((await page.locator(`.shape-card[data-thing="${gems[0]}"]`).textContent()).includes(coinText(pays)), `the card says what it pays (${pays})`);
  await twice(page.locator(`.shape-card[data-thing="${gems[0]}"]`));
  let st2 = await S(page);
  check(st2.coins === st.coins + pays && !st2.stones[gems[0]] && !!st2.stones[gems[1]], `one gem delivered, once (${st.coins} → ${st2.coins})`);
  check(st2.guild.stars === first.stars && st2.guild.filled === 1 && st2.guild.orders.length === 3 && !st2.guild.orders.some((o) => o.id === first.id), 'it brings its star, and a new client');
  await reload();
  let st3 = await S(page);
  check(JSON.stringify([st3.coins, st3.guild]) === JSON.stringify([st2.coins, st2.guild]), 'orders and stars survive a reload');

  section = `${label} upgrades`;
  await page.evaluate(() => (window.facetfall.game.state.coins = 1000));
  await tapLocator(page, input, page.locator('.chip[data-tab="upgrades"]'));
  await sleep(100);
  await shot(page, `${label}-upgrades`);
  check(await page.locator('[data-shaft="ember"] .buy-upgrade').isDisabled(), 'an apprentice cannot open a shaft, coins or not');
  const pick = page.locator('[data-tool="pick"]');
  await twice(pick.locator('.buy-upgrade'));
  st = await S(page);
  check(st.tools.pick === 1 && st.coins === 800, `a double press buys one pickaxe (level ${st.tools.pick}, ${st.coins} coins left)`);
  check((await pick.locator('.level.on').count()) === 1 && (await pick.locator('.buy-upgrade').isDisabled()), 'the next level waits for a higher rank');

  section = `${label} promotion`;
  await page.evaluate(() => (window.facetfall.game.state.guild.stars = 5));
  await tapLocator(page, input, page.locator('.chip[data-tab="orders"]'));
  await sleep(100);
  st = await S(page);
  await twice(page.locator('.show-master'));
  await page.waitForSelector('.promotion[open]');
  st2 = await S(page);
  const worth = sellPrice(st.stones[gems[1]].species, scoreOf(st.stones[gems[1]]));
  check(st2.guild.rank === 1 && st2.coins === st.coins + worth + 300 && !st2.stones[gems[1]], `the masterpiece goes to the hall for its price and the prize (${st.coins} → ${st2.coins})`);
  check(/Artisan/i.test(await page.locator('.promotion h2').textContent()), 'and the news says what you are now');
  await shot(page, `${label}-promotion`);
  await tapLocator(page, input, page.locator('.promotion .btn-dark'));
  await sleep(100);
  check((await page.locator('.promotion[open]').count()) === 0 && (await page.locator('.chip.active[data-tab="upgrades"]').count()) === 1, 'from there it is one press to the upgrades');

  section = `${label} shafts`;
  await page.evaluate(() => (window.facetfall.game.state.coins = 5000));
  await page.evaluate(() => window.facetfall.app.refresh());
  await twice(page.locator('[data-shaft="ember"] .buy-upgrade'));
  st = await S(page);
  check(st.shafts.join() === 'hill,ember' && st.shaft === 'ember' && st.coins === 4400, `the ember shaft is open, paid once (${st.coins} left)`);
  await sleep(500);
  await tapLocator(page, input, page.locator('[data-shaft="ember"] .trade-btn'));
  await page.waitForFunction(() => window.facetfall.app.current === 'mine');
  await sleep(200);
  check(/Ember shaft/i.test(await page.locator('.shaft-btn').textContent()), 'the mine says where you dig');
  await shot(page, `${label}-ember`);
  await page.evaluate(() => {
    const g = window.facetfall.game;
    const t = performance.now();
    g.mineTap(t - 9000);
    for (let i = 0; i < 30; i++) g.mineTap(t - 100);
    window.facetfall.app.refresh();
  });
  await sleep(200);
  check((await page.locator('.shaft-btn').isVisible()) === false, 'there is no changing shafts halfway');
  await page.waitForFunction(() => !document.querySelector('.extract').disabled);
  await tapLocator(page, input, page.locator('.extract'));
  await page.waitForSelector('.reward:not([hidden])');
  await tapLocator(page, input, page.locator('.reward button', { hasText: 'Mine again' }));
  await page.waitForSelector('.shaft-btn', { state: 'visible' });
  await tapLocator(page, input, page.locator('.shaft-btn'));
  await page.waitForSelector('.shaft-dialog[open]');
  await pickDialogCheck(page, `${label} shafts`, 2);
  await tapLocator(page, input, page.locator('.shape-card[data-shaft="hill"]'));
  await sleep(200);
  check((await S(page)).shaft === 'hill' && /Hillside/i.test(await page.locator('.shaft-btn').textContent()), 'back to the hillside');
  st = await S(page);
  await reload();
  st3 = await S(page);
  check(JSON.stringify([st3.shafts, st3.shaft, st3.tools, st3.guild, st3.coins]) === JSON.stringify([st.shafts, st.shaft, st.tools, st.guild, st.coins]), 'rank, tools and shafts survive a reload');

  section = `${label} hints`;
  // a gem that somebody wants says so on the finish panel, and can go from there
  const [gem] = await makeGems(page, 1);
  await page.evaluate((id) => {
    const { game: g, app } = window.facetfall;
    const s = g.state.stones[id];
    s.disposition = 'pending';
    g.state.guild.orders = [{ id: 'OD-900', client: 0, want: { item: null, metal: null, gems: [{ of: s.species, shape: s.cut.shape, min: 40 }] }, stars: 2, bonus: 77 }];
    g.setActive('polish', id);
    app.go('polish');
    app.refresh();
  }, gem);
  await sleep(300);
  check(/Wanted: \+77 ★★ from /.test(await page.locator('.finish-panel .wanted').textContent()), 'the finish panel says who wants the gem');
  await shot(page, `${label}-finish`);
  st = await S(page);
  await twice(page.locator('.finish-panel .deliver'));
  st2 = await S(page);
  check(!st2.stones[gem] && st2.coins === st.coins + sellPrice(st.stones[gem].species, scoreOf(st.stones[gem])) + 77, `delivered from the bench, once (${st.coins} → ${st2.coins})`);

  section = label;
  check(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ''}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch();
  const t0 = Date.now();
  try {
    if (!ONLY || ONLY === 'desktop') await desktopRun(browser);
    if (!ONLY || ONLY === 'mobile') await mobileRun(browser);
    if (!ONLY || ONLY === 'reduced') await reducedMotionRun(browser);
    if (!ONLY || ONLY === 'next') await nextRun(browser);
    if (!ONLY || ONLY === 'phones') await phonesRun(browser, UPRIGHT);
    if (!ONLY || ONLY === 'low') await phonesRun(browser, SIDEWAYS);
    if (!ONLY || ONLY === 'saves') await savesRun(browser);
    if (!ONLY || ONLY === 'forge') await forgeRun(browser, false);
    if (!ONLY || ONLY === 'forge-mobile') await forgeRun(browser, true);
    if (!ONLY || ONLY === 'ores') await forgeRun(browser, false, true);
    if (!ONLY || ONLY === 'ores-mobile') await forgeRun(browser, true, true);
    if (!ONLY || ONLY === 'forge-phones') await forgePhonesRun(browser, UPRIGHT);
    if (!ONLY || ONLY === 'forge-low') await forgePhonesRun(browser, SIDEWAYS);
    if (!ONLY || ONLY === 'guild') await guildRun(browser, false);
    if (!ONLY || ONLY === 'guild-mobile') await guildRun(browser, true);
  } catch (e) {
    failures++;
    console.error(`  FAIL ${section}: ${e && e.stack ? e.stack : e}`);
  } finally {
    await browser.close();
    if (server) server.kill();
  }
  console.log(`\n${failures ? `${failures} check(s) failed` : 'all browser checks passed'} in ${((Date.now() - t0) / 1000).toFixed(1)} s; screenshots in ${OUT}`);
  process.exit(failures ? 1 : 0);
})();
