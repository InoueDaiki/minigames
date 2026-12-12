// 極寒キャンプ: 資材の収支（章ごとの必要量と、働き場の産出量）を数える
//   npm run build && node tools/frost-balance.mjs [秒数=600]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECS = +process.argv[2] || 600;
const PORT = 4181;
const CH = [0, 0, 20, 37, 53, 66, 79, 92, 105, 118, 131, 144];
const FMAX = (c) => (c === 1 ? 6 : c === 2 ? 10 : c === 3 ? 12 : 2 * c + 6);
const POP = { 1: 20, 2: 40, 3: 65, 4: 70, 5: 80, 6: 90, 7: 100, 8: 110, 9: 125, 10: 140 };
const RES = ['wood', 'coal', 'meat', 'iron', 'crystal', 'obsidian', 'gear', 'star'];
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const url = `http://localhost:${PORT}/#/frost-camp`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

// --- 必要量: 章ごとに新しく建てられる段階の費用 ---
const pg0 = await browser.newPage();
await pg0.goto(url); await pg0.waitForFunction(() => window.__frost);
const costs = await pg0.evaluate(({ CH, POP }) => {
  const d = window.__frost.debug, FMAX = (c) => (c === 1 ? 6 : c === 2 ? 10 : c === 3 ? 12 : 2 * c + 6);
  const out = {}; const seen = {};
  for (let c = 1; c <= 10; c++) {
    const s = { q: CH[c + 1] - 1, built: {}, pop: POP[c] };
    for (let k = 0; k < 4; k++) for (const p of d.pads) { let ok = false; try { ok = !p.gate || p.gate(s); } catch {} if (ok) s.built[p.id] = p.kind === 'up' ? 10 : (p.levels || []).length; }
    s.built.furnace = FMAX(c) - 1; s.built.up_coat = 10;
    const tot = {}, furn = {}, eq = {};
    for (const p of d.pads) {
      if (!s.built[p.id] || !p.levels) continue;
      p.levels.forEach((L, i) => {
        const key = p.id + ':' + i; if (seen[key]) return;
        if (L.flv && L.flv > FMAX(c)) return;
        if (p.kind === 'furnace' && i + 2 > FMAX(c)) return;
        if (Object.keys(L).some((r) => r !== 'flv' && { obsidian: 4, gear: 6, star: 7 }[r] > c)) return;
        seen[key] = 1;
        const tgt = p.kind === 'furnace' ? furn : tot;
        for (const r in L) if (r !== 'flv') tgt[r] = (tgt[r] || 0) + L[r];
      });
    }
    out[c] = { bld: tot, furn };
  }
  return out;
}, { CH, POP });
await pg0.close();
// 装備（斧を章のかまど Lv まで、コート・ブーツ Lv10、よろい）— ゲームの式を写したもの
const ironUp = (n) => { if (n <= 5) return {}; const c = { iron: 4 * (n - 5) }; if (n > 10) c.crystal = 6 * (n - 10); if (n > 12) c.obsidian = 4 * (n - 12); if (n > 16) c.gear = 4 * (n - 16); if (n > 20) c.star = 3 * (n - 20); return c; };
const UPS = { coat: (n) => ({ wood: 10 * n, meat: 8 * n, ...ironUp(n) }), axe: (n) => ({ wood: 10 * n, coal: 8 * n, ...ironUp(n) }), boots: (n) => ({ coal: 6 * n, meat: 6 * n, ...ironUp(n) }) };
const ARMOR = [{ wood: 120, meat: 60, iron: 30 }, { wood: 200, meat: 90, iron: 50, crystal: 15 }, { wood: 300, meat: 120, iron: 70, crystal: 25, obsidian: 15 }, { wood: 400, meat: 150, iron: 90, crystal: 35, obsidian: 25, gear: 15 }, { wood: 500, meat: 180, iron: 110, crystal: 45, obsidian: 35, gear: 25, star: 12 }];
const armorCh = [3, 3, 4, 6, 7];
let prevEq = { coat: 0, axe: 0, boots: 0 };
for (let c = 1; c <= 10; c++) {
  const eq = {}; const add = (o) => { for (const r in o) eq[r] = (eq[r] || 0) + o[r]; };
  const tgt = { coat: Math.min(10, FMAX(c)), boots: Math.min(10, FMAX(c)), axe: FMAX(c) };
  for (const k in tgt) { for (let n = prevEq[k] + 1; n <= tgt[k]; n++) add(UPS[k](n)); prevEq[k] = tgt[k]; }
  armorCh.forEach((ac, i) => { if (ac === c) add(ARMOR[i]); });
  costs[c].eq = eq;
}

// --- 産出: その章の終わりの村（全部 Lv最大）を早送りして、資材置き場の増減を数える ---
async function run(ch) {
  const pg = await browser.newPage();
  await pg.goto(url); await pg.waitForFunction(() => window.__frost);
  const save = await pg.evaluate(({ ch, CH, pop, fmax }) => {
    const d = window.__frost.debug;
    const s = { v: 1, q: Math.min(CH[11] - 1, CH[ch] + 6), chSeen: ch, ch2: true, ch3: true, day: 30, time: 0, fuel: 400, everLit: true, built: {}, stock: {}, pop };
    for (let k = 0; k < 3; k++) for (const p of d.pads) { let ok = false; try { ok = !p.gate || p.gate(s); } catch {} if (ok) s.built[p.id] = p.kind === 'up' ? 1 : p.levels.length; }
    s.built.furnace = fmax - 1;
    for (const t of ['wood', 'coal', 'meat', 'iron', 'crystal', 'obsidian', 'gear', 'star']) s.stock[t] = 5000;
    return JSON.stringify(s);
  }, { ch, CH, pop: POP[ch], fmax: FMAX(ch) });
  await pg.addInitScript((v) => localStorage.setItem('frost-camp-v1', v), save);
  await pg.reload(); await pg.waitForFunction(() => window.__frost);
  const r = await pg.evaluate(({ secs }) => {
    const e = window.__frost, d = e.debug; e.start();
    for (let i = 0; i < 240 * 20; i++) d.step(0.05); // 慣らし（かまどを満タンにする・働き手が持ち場に着く）
    const st0 = { ...d.S.stock }, dl0 = { ...d.delivered };
    const W = {}; for (const o of d.people) if (o.job) W[o.job.kind] = (W[o.job.kind] || 0) + 1;
    for (let i = 0; i < secs * 20; i++) d.step(0.05);
    for (const k in d.delivered) d.delivered[k] -= dl0[k] || 0;
    const delta = {}; for (const k in st0) delta[k] = d.S.stock[k] - st0[k];
    return { delta, delivered: { ...d.delivered }, workers: W, pop: d.S.pop };
  }, { secs: SECS });
  await pg.close();
  return { ch, ...r };
}
const prod = {};
const chs = [2, 3, 4, 5, 6, 7, 8, 9, 10];
for (let i = 0; i < chs.length; i += 3) for (const r of await Promise.all(chs.slice(i, i + 3).map(run))) prod[r.ch] = r;
console.log(JSON.stringify({ costs, prod }, null, 1));
await browser.close(); server.close();
