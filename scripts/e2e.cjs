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
};
/** Coin amounts as the UI shows them (thousands separator). */
const coinText = (n) => Math.round(n).toLocaleString('en-US');
const SPECIES_NAME = /ruby|sapphire|emerald|amethyst|diamond|topaz|garnet|aquamarine|opal|turquoise|agate|lapis/i;
const CUT_COUNT = 15;
const sellPrice = (sp, score) => Math.round(BASE_COINS[sp] * (0.25 + 1.75 * (score / 100) ** 2));

async function go(page, input, view, mobile) {
  const sel = mobile ? `.tabbar .tab[data-view="${view}"]` : `.tabs .tab[data-view="${view}"]`;
  const box = await page.locator(sel).boundingBox();
  await input.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction((v) => window.facetfall.app.current === v, view);
  await sleep(120);
}

async function tapLocator(page, input, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('element not visible');
  await input.tap(box.x + box.width / 2, box.y + box.height / 2);
}

async function shot(page, name) {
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
  const pick = (i) => pts.on[(i * 7919) % pts.on.length];
  // off-wall and UI presses do nothing
  if (pts.off.length) {
    const p = await wallClient(page, pts.off[0]);
    await input.tap(p.x, p.y);
  }
  await tapLocator(page, input, page.locator('.mine-status'));
  let st = await page.evaluate(() => window.facetfall.game.mining.snapshot(performance.now()));
  check(!st.started && st.live === 0, 'off-wall and UI presses do not start an attempt');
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
    const veryRare = sp === 'ruby' || sp === 'diamond';
    const tag = page.locator('.smash-side .rare-tag');
    check((await tag.isVisible()) === veryRare, `"Very rare" tag ${veryRare ? 'shown' : 'hidden'} for ${sp}`);
    if (veryRare) check(/very rare/i.test(await tag.textContent()), 'tag reads Very rare');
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
    for (const el of document.querySelectorAll('.stage button, .stage canvas, .stage .bar, .stage .rows, .stage .shape-picker')) {
      if (el.closest('.rows') && !el.classList.contains('rows')) continue; // scrolls inside the list
      if (el.closest('.shape-picker') && !el.classList.contains('shape-picker')) continue; // the phone's cut strip scrolls sideways
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      if (r.left < stage.left - 1 || r.right > stage.right + 1 || r.top < stage.top - 1 || r.bottom > stage.bottom + 1)
        out.push(`${el.className || el.tagName} [${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}]`);
    }
    return out;
  });
  const prev = section;
  section = 'layout';
  check(bad.length === 0, `${what}: controls inside the stage ${bad.length ? JSON.stringify(bad) : ''}`);
  section = prev;
}

async function cut(page, input, id, { label, shape, plan, mobile }) {
  section = `${label} cut`;
  await sleep(150);
  check((await page.locator('.shape-card').count()) === CUT_COUNT, `${CUT_COUNT} cut previews offered`);
  await shot(page, `${label}-cut-pick`);
  // pressing before a shape is chosen does nothing
  let hb = await holdButton(page);
  await input.hold(hb.x, hb.y, 100);
  check((await stoneOf(page, id)).cut.facets.length === 0, 'no facet without a shape');
  const card = page.locator(`.shape-card[data-shape="${shape}"]`);
  await tapLocator(page, input, card);
  await sleep(100);
  let s = await stoneOf(page, id);
  const n = Number(/(\d+) facets/.exec((await card.getAttribute('aria-label')) ?? '')?.[1]);
  check(s.cut.shape === shape && n >= 4, `shape chosen: ${s.cut.shape} (${n} facets)`);
  check((await card.getAttribute('aria-pressed')) === 'true', 'the chosen cut is marked pressed');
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
    if (kind === 'instant') {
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
  await tapLocator(page, input, page.locator('.chip').first());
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
    await tapLocator(page, input, page.locator('.chip').nth(1));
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
  const finishSell = await page.locator('.finish-panel button', { hasText: 'Sell' }).textContent();
  check(finishSell.includes(coinText(1245)), `finish panel offers ${finishSell.trim()}`);
  check((await page.locator('.finish-panel').textContent()).includes('Value') && (await page.locator('.finish-panel .bd-row.total').last().textContent()).includes(coinText(1245)), 'finish card value 1245');
  await go(page, input, 'market', false);
  await tapLocator(page, input, page.locator('.chip').nth(1));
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
  await tapLocator(page, input, page.locator('.chip').first());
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
    await shot(page, `${label}-empty-${v}`);
  }
  section = 'desktop reset';
  await tapLocator(page, input, page.locator('.menu-btn'));
  await page.waitForSelector('.menu:not([hidden])');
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

async function reducedMotionRun(browser) {
  section = 'reduced motion';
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
  const id = await mine(page, input, { taps: 45, mobile: true, label });
  await tapLocator(page, input, page.locator('.reward button', { hasText: 'Smash' }));
  await smash(page, input, id, { mobile: true, label, gemHits: 1, retapSame: true });
  await cut(page, input, id, { label, shape: 'pear', mobile: true, plan: ['green', 'two-finger', 'off-button', 'leave-then-green', 'okay'] });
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
  check(/mined/i.test(detail), 'collection marks the origin');
  await shot(page, `${label}-collection`);
  await go(page, input, 'market', true);
  await tapLocator(page, input, page.locator('.chip').nth(1));
  await sleep(100);
  const row = page.locator(`.rows .row[data-id="${id}"]`);
  check((await row.locator('.trade-btn').textContent()).includes(coinText(sp)), 'market quotes the same price as the collection');
  await shot(page, `${label}-market-sell`);
  await marketChecks(page, input, { label, mobile: true });
  for (const v of ['mine', 'smash', 'cut', 'polish']) {
    await go(page, input, v, true);
    await shot(page, `${label}-empty-${v}`);
  }
  section = 'mobile';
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
