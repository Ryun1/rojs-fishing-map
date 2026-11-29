// Captures the legacy app's engine outputs (index.html under ?test) as JSON in tests/golden/.
// Run: node tools/golden.mjs
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8137;
const out = path.join(root, 'tests/golden');
mkdirSync(out, { recursive: true });

const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: root, stdio: 'ignore' });
const stop = () => { try { server.kill('SIGKILL'); } catch {} };
process.on('exit', stop);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stop(); process.exit(1); });

const WARN = [{ awarenessLevelID: 'yellow', awarenessTypeName: 'Agitação Marítima', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: '2026-11-26T00:00:00' }];
const FIXTURES = {
  calm: { wave: 0.2, waveDir: 315, per: 8, wind: 8, windDir: 90, gust: 12, sst: 19 },
  mid: { wave: 1.0, waveDir: 315, per: 9, wind: 30, windDir: 225, gust: 45, sst: 19 },
  rough: { wave: 2.5, waveDir: 315, per: 10, wind: 50, windDir: 0, gust: 70, sst: 19 },
  long: { wave: 1.6, waveDir: 315, per: 14, wind: 8, windDir: 90, gust: 12, sst: 19 },
  mid_warn: { base: 'mid', warn: WARN },
};
const TIMES = [[0, 30], [6, 0], [7, 45], [12, 0], [18, 30], [23, 30]].map(([h, m]) => Date.UTC(2026, 10, 24, h, m));
const FROZEN = Date.UTC(2026, 10, 24, 9);

async function waitServer() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://localhost:${PORT}/index.html`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

// Runs in the page. Returns everything for one fixture, plus the clock-change tides when asked.
function capture({ spec, times, withTide }) {
  const P = window.pico, st = P.state;
  const r6 = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  const fixSun = (k, v) => (k === 'sun' && v && typeof v === 'object' ? JSON.parse(JSON.stringify(v), (kk, vv) => r6(vv)) : v);
  const J = (o) => JSON.parse(JSON.stringify(o, fixSun)); // plain data; undefined dropped as JSON would
  const iso = (u) => new Date(u).toISOString().slice(0, 16) + 'Z';
  const norm = (id) => (document.getElementById(id).textContent || '').replace(/\s+/g, ' ').trim();
  const reset = () => { st.source = 'live'; st.warn = null; st.gps = null; st.tideAuto = true; st.fish = ''; st.len = 3; st.followNow = false; st.spot = 'madalena'; };
  const res = {};
  reset();
  if (withTide) {
    const tide = {};
    for (const [label, d0] of [['2026-10-25', Date.UTC(2026, 9, 25)], ['2027-03-28', Date.UTC(2027, 2, 28)]]) {
      P.SPOTS.forEach((sp, i) => {
        const rows = [];
        for (let k = 0; k < 48; k++) { const u = d0 + k * 1800000; rows.push({ utc: iso(u), local: P.whenAt(u).local, tide: J(P.spotCond(sp, i, P.whenAt(u)).tide) }); }
        tide[label + '|' + sp.id] = { tideLag: sp.tideLag === undefined ? null : sp.tideLag, rows };
      });
    }
    res.tide = tide;
    return res;
  }
  const v = spec;
  st.live = window.picoTest.liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => v);
  st.source = 'live';
  st.warn = spec.warn ? JSON.parse(JSON.stringify(spec.warn)) : null;
  const cond = {}, score = {}, summary = {}, best = {}, next = {}, rank = {}, timeline = {};
  for (const u of times) {
    const when = P.whenAt(u);
    document.getElementById('f-date').value = when.local.slice(0, 10);
    document.getElementById('f-time').value = when.local.slice(11, 16);
    const conds = P.SPOTS.map((sp, i) => P.spotCond(sp, i, when));
    P.SPOTS.forEach((sp, i) => {
      const key = iso(u) + '|' + sp.id, c = conds[i];
      cond[key] = J(c);
      if (c.rating) {
        const cx = P.ctxFor(when, c); // ctxFor reads rating, raw.sst, the tide and the form
        score[key] = { ctx: J(cx), species: {} };
        P.SPECIES.forEach((s) => { score[key].species[s.id] = J(P.scoreFor(s, sp, cx)); });
      } else { score[key] = null; }
      next[key] = P.nextStretch(sp, i, when);
    });
    // Summary and best-times render into the page, for each chosen spot and fish setting.
    for (const fish of ['', 'sargo']) {
      st.fish = fish;
      for (const sp of P.SPOTS) {
        st.spot = sp.id;
        P.renderSummary(when, conds);
        summary[iso(u) + '|' + sp.id + '|' + fish] = norm('summary');
        P.renderBest(when, sp, P.SPOTS.indexOf(sp));
        best[iso(u) + '|' + sp.id + '|' + fish] = norm('besttimes');
      }
    }
    reset(); st.warn = spec.warn ? JSON.parse(JSON.stringify(spec.warn)) : null;
    for (const len of [1, 3, 6]) for (const fish of ['', 'sargo', 'veja']) {
      // spot and sp objects replaced by their ids; everything else as produced
      rank[iso(u) + '|' + len + '|' + fish] = P.rankSpots(u, len, fish).map((r) => J(Object.assign({}, r, { spot: r.spot.id, sp: r.sp ? r.sp.id : null })));
    }
  }
  P.SPOTS.forEach((sp, i) => {
    for (const fish of ['', 'barracuda']) timeline['2026-11-24|' + sp.id + '|' + fish] = J(P.dayTimeline(sp, i, 2026, 11, 24, fish));
  });
  const week = J(P.weekData());
  // Nine-day fixture (2026-11-23 for 216 h) so weekData covers all seven days; mid (and mid_warn) vary the wave by day.
  const vary = spec.vary;
  st.live = window.picoTest.liveFixture(Date.UTC(2026, 10, 23, 0), 216, (s, h) => (vary ? Object.assign({}, v, { wave: 0.4 + 0.15 * ((h / 24) | 0) }) : v));
  const week7 = J(P.weekData()), next7 = {}, w7 = P.whenAt(Date.UTC(2026, 10, 27, 10));
  P.SPOTS.forEach((sp, i) => { next7['2026-11-27T10:00Z|' + sp.id] = P.nextStretch(sp, i, w7); });
  return { cond, score, forecast: { rankSpots: rank, dayTimeline: timeline, nextStretch: next, weekData: week, summary, besttimes: best, weekData7: week7, nextStretch7: next7 } };
}

const fmt = (o) => JSON.stringify(o, null, 1) + '\n';
let browser;
try {
  await waitServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ timezoneId: 'UTC', locale: 'en-GB' });
  await page.clock.setFixedTime(FROZEN); // before navigation, so the app's Date is frozen consistently
  await page.goto(`http://localhost:${PORT}/?test`);
  await page.waitForFunction(() => window.picoTestResult !== undefined, null, { timeout: 60000 });
  console.log('legacy tests:', JSON.stringify(await page.evaluate(() => window.picoTestResult)));

  const cond = {}, score = {}, forecast = {};
  for (const [name, f] of Object.entries(FIXTURES)) {
    const spec = f.base ? Object.assign({}, FIXTURES[f.base], { warn: f.warn, vary: f.base === 'mid' }) : Object.assign({}, f, { vary: name === 'mid' });
    const r = await page.evaluate(capture, { spec, times: TIMES, withTide: false });
    cond[name] = r.cond; score[name] = r.score; forecast[name] = r.forecast;
  }
  cond._tide = (await page.evaluate(capture, { spec: null, times: [], withTide: true })).tide;
  writeFileSync(path.join(out, 'cond.json'), fmt(cond));
  writeFileSync(path.join(out, 'score.json'), fmt(score));
  writeFileSync(path.join(out, 'forecast.json'), fmt(forecast));
  console.log('written', Object.keys(cond), Object.keys(score), Object.keys(forecast));
} finally {
  if (browser) await browser.close();
  stop();
}
