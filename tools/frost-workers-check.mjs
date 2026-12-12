// 極寒キャンプ: 働き場（採掘場・木こり小屋など）が全章で資材を運び続けるかの確認
//
// 使い方:
//   npm run build && node tools/frost-workers-check.mjs [秒数=400]
//
// 第3章〜第10章それぞれについて、その章までに建てられる建物をすべて建てたセーブ（Lv1 / Lv最大 / Lv最大で仲間が働き場の数だけ）を作り、
// ゲームを早送りして、資材を運ぶ働き場ごとに「村の資材置き場へ運んだ数」を数える。
// 1つでも 0 の働き場があれば失敗（終了コード 1）。仲間が道に引っかかって近道した回数も表示する。
// 最後に、働き手を歩ける場所のあちこちに置いて荷を持たせ、資材置き場まで帰れるかも確かめる。
// （playwright が必要。Claude Code のクラウド環境には入っている）
// 本物のセーブには触らない（使い捨てのブラウザで、ローカルのビルドを開く）。
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright')); }

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECS = +process.argv[2] || 400;
const PORT = 4179;
const CH = [0, 0, 20, 37, 53, 66, 79, 92, 105, 118, 131, 144];
const JOB_RES = { lumber: 'wood', mine: 'coal', ironmine: 'iron', quarry: 'crystal', obsmine: 'obsidian', gearworks: 'gear', starhut: 'star' };

const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const url = `http://localhost:${PORT}/#/frost-camp`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function run(ch, lvl) {
  const pg = await browser.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto(url);
  await pg.waitForFunction(() => window.__frost);
  // その章の途中（ボスや仕事場のクエストが出ている所）までに建てられる物を全部建てたセーブ
  const save = await pg.evaluate(({ ch, lvl, CH }) => {
    const d = window.__frost.debug;
    const s = { v: 1, q: Math.min(CH[11] - 1, CH[ch] + 6), chSeen: ch, ch2: true, ch3: true, day: 30, time: 60, fuel: 500, everLit: true, built: {}, stock: {}, pop: 60 };
    for (let k = 0; k < 3; k++) for (const p of d.pads) {
      let ok = false;
      try { ok = !p.gate || p.gate(s); } catch {}
      if (ok) s.built[p.id] = p.kind === 'up' ? 1 : lvl === 1 ? 1 : p.levels.length;
    }
    // ボス: Lv最大では生きたまま（仲間のよろい Lv5 で働き場が回るか）、それ以外は今日たおしたことにする
    if (lvl === 'max') { if (s.built.up_guard) s.built.up_guard = 5; }
    else for (const b of ['bear', 'boar', 'elk', 'golem', 'fox', 'yeti', 'warden', 'king']) { s['k_' + b] = 1; s['d_' + b] = s.day; }
    // 'few': 建物は Lv最大、仲間は働き場の数だけ（足りないときも、どの働き場にも1人は入るか）
    if (lvl === 'few') s.pop = d.pads.filter((p) => s.built[p.id] && ['stoker', 'lumber', 'mine', 'ironmine', 'quarry', 'obsmine', 'gearworks', 'starhut', 'hunter'].includes(p.kind)).length;
    for (const t of ['wood', 'coal', 'meat', 'iron', 'crystal', 'obsidian', 'gear', 'star']) s.stock[t] = 50;
    return JSON.stringify(s);
  }, { ch, lvl, CH });
  await pg.addInitScript((v) => localStorage.setItem('frost-camp-v1', v), save);
  await pg.reload();
  await pg.waitForFunction(() => window.__frost);
  const r = await pg.evaluate(({ secs, JOB_RES }) => {
    const e = window.__frost, d = e.debug;
    e.start();
    for (let i = 0; i < secs * 20; i++) { d.S.fuel = Math.max(d.S.fuel, 300); d.step(0.05); }
    const sites = {};
    for (const o of d.people) if (o.job && JOB_RES[o.job.kind]) sites[o.job.pad.id] = (sites[o.job.pad.id] || 0) + 1;
    return { sites, delivered: { ...d.delivered }, stuck: d.stuckLog.slice() };
  }, { secs: SECS, JOB_RES });
  await pg.close();
  return { ch, lvl, errs, ...r };
}

let fail = 0;
const cases = [];
for (let ch = 3; ch <= 10; ch++) for (const lvl of [1, 'max', 'few']) cases.push([ch, lvl]);
const results = [];
for (let i = 0; i < cases.length; i += 4) results.push(...(await Promise.all(cases.slice(i, i + 4).map(([c, l]) => run(c, l)))));
for (const r of results) {
  const zero = Object.keys(r.sites).filter((id) => !(r.delivered[id] > 0));
  const bad = zero.length || r.errs.length;
  if (bad) fail++;
  const list = Object.keys(r.sites).map((id) => `${id}:${r.delivered[id] || 0}`).join(' ');
  console.log(`${bad ? 'NG' : 'OK'} 第${r.ch}章 ${{ 1: 'Lv1  ', max: 'Lv最大', few: '仲間少' }[r.lvl]}  ${list}${r.stuck.length ? `  近道${r.stuck.length}回` : ''}`);
  if (zero.length) console.log('   運べていない働き場:', zero.join(', '));
  for (const s of r.stuck) console.log('   近道:', JSON.stringify(s));
  for (const e of r.errs) console.log('   エラー:', e);
}

// 耐久: 第10章（全地方がひらいている）で、働き手を歩ける場所のあちこちに置いて荷を持たせ、資材置き場まで帰れるか
{
  const pg = await browser.newPage();
  await pg.goto(url);
  await pg.waitForFunction(() => window.__frost);
  const save = await pg.evaluate((CH) => {
    const d = window.__frost.debug;
    const s = { v: 1, q: CH[10] + 6, chSeen: 10, ch2: true, ch3: true, day: 30, time: 10, fuel: 500, everLit: true, built: {}, stock: {}, pop: 60 };
    for (let k = 0; k < 3; k++) for (const p of d.pads) { let ok = false; try { ok = !p.gate || p.gate(s); } catch {} if (ok) s.built[p.id] = 1; }
    return JSON.stringify(s);
  }, CH);
  await pg.addInitScript((v) => localStorage.setItem('frost-camp-v1', v), save);
  await pg.reload();
  await pg.waitForFunction(() => window.__frost);
  const r = await pg.evaluate((JOB_RES) => {
    const e = window.__frost, d = e.debug;
    e.start();
    for (let i = 0; i < 40; i++) d.step(0.05);
    const ws = d.people.filter((o) => o.job && JOB_RES[o.job.kind]);
    let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const res = [], n0 = d.stuckLog.length;
    for (let round = 0; round < 30; round++) {
      const st = ws.map((o) => {
        let x = 0, z = 0;
        for (let k = 0; k < 200; k++) { const a = rnd() * Math.PI * 2, rr = rnd() * 200; x = Math.cos(a) * rr; z = Math.sin(a) * rr; const q = { x, z }; d.pushOut(q); if (Math.hypot(q.x - x, q.z - z) < 0.01) break; }
        o.x = x; o.z = z; o.state = 'work'; o.stuck = null; o.carrier.clear();
        if (o.node) { o.node.res = null; o.node = null; }
        for (let k = 0; k < 4; k++) o.carrier.add(JOB_RES[o.job.kind]);
        o.task = 'return';
        return { o, from: [Math.round(x), Math.round(z)], t: null };
      });
      for (let i = 0; i < 20 * 240 && st.some((s) => s.t == null); i++) {
        d.S.fuel = Math.max(d.S.fuel, 300); if (d.S.time > 90) d.S.time = 10;
        d.step(0.05);
        for (const s of st) if (s.t == null && s.o.task === 'drop') s.t = i / 20;
      }
      for (const s of st) res.push([s.o.job.pad.id, s.from, s.t]);
    }
    return { n: res.length, fails: res.filter((x) => x[2] == null), stuck: d.stuckLog.slice(n0) };
  }, JOB_RES);
  await pg.close();
  if (r.fails.length) fail++;
  console.log(`${r.fails.length ? 'NG' : 'OK'} 耐久: ランダムな場所から ${r.n} 回帰らせて ${r.n - r.fails.length} 回とどいた${r.stuck.length ? `  近道${r.stuck.length}回` : ''}`);
  for (const f of r.fails) console.log('   とどかない:', JSON.stringify(f));
  for (const s of r.stuck) console.log('   近道:', JSON.stringify(s));
}
await browser.close();
await server.close();
console.log(fail ? `\n${fail} 件で資材が届いていません` : '\nすべての章・すべての働き場で資材が届きました');
process.exit(fail ? 1 : 0);
