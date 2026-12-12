<script>
  import { onMount } from 'svelte';
  import { createGame, SAVE_KEY, ICON, UNLOCK } from './frost/engine.js';
  const EXTRA = ['iron', 'crystal', 'obsidian', 'gear', 'star'];
  const ORDER = ['wood', 'coal', 'meat', 'iron', 'crystal', 'obsidian', 'gear', 'star'];
  const NAME = { wood: '薪', coal: '石炭', meat: '肉', iron: '鉄鉱石', crystal: '氷晶', obsidian: '黒曜石', gear: '歯車', star: '星のかけら' };

  let { game } = $props();

  let root, canvas, labelsEl, mapEl = $state(null);
  let engine;
  const ui = $state({
    toast: '', day: 1, best: 1, night: false, fuel: 0, lit: false, flv: 1, warmth: 100, hp: 5, hpMax: 5,
    bag: 0, cap: 8, carry: {}, canUnload: false, dyn: 0, dynOk: false, pop: 2, beds: 2, quest: '', qprog: '', qn: 1, qmax: 1, temp: -22, blizz: '', cold: 0,
    stock: { wood: 0, coal: 0, meat: 0, iron: 0, crystal: 0, obsidian: 0, gear: 0, star: 0 }, spring: false, sled: false, sledOff: false, riding: false, dogs: 0, meat: 0, hungry: false, workers: 0, hit: 0, faint: 0, questDone: 0, area: '', ch: 1, qlabel: '', chapter: null,
  });
  let started = $state(false);
  let hasSave = $state(false);
  let resetArm = $state(false);
  let joyUI = $state(null); // { ox, oy, kx, ky }
  let bagOpen = $state(false); // リュックの中身パネル
  let mapBig = $state(false); // ミニマップの拡大表示
  const carryList = $derived(ORDER.filter((t) => ui.carry[t] > 0).map((t) => ({ t, n: ui.carry[t] })));
  function bagKey(e) {
    if (!started || e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'e' || k === 'i') { bagOpen = !bagOpen; e.preventDefault(); }
    else if (k === 'm' && ui.ch >= 2) { mapBig = !mapBig; e.preventDefault(); }
    else if (k === 'escape' && mapBig) { mapBig = false; e.preventDefault(); }
    else if (k === 'escape' && bagOpen) { bagOpen = false; e.preventDefault(); }
  }

  const make = () => { engine = createGame({ canvas, root, labelsEl, ui, map: () => mapEl }); window.__frost = engine; };

  onMount(() => {
    try { hasSave = !!localStorage.getItem(SAVE_KEY); } catch {}
    make();
    return () => engine?.destroy();
  });

  function start(reset) {
    if (reset) { engine.destroy(true); make(); }
    engine.start();
    started = true;
  }

  // ---- 仮想スティック（画面のどこでもドラッグ） ----
  let jid = null;
  const R = 56;
  function pdown(e) {
    engine?.audio.unlock();
    if (!started || jid !== null) return;
    jid = e.pointerId;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    joyUI = { ox: e.clientX, oy: e.clientY, kx: 0, ky: 0 };
  }
  function pmove(e) {
    if (e.pointerId !== jid || !joyUI) return;
    let dx = e.clientX - joyUI.ox, dy = e.clientY - joyUI.oy;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      // 指についていく（離れすぎたら基点を引っぱる）
      joyUI.ox += (dx / d) * (d - R); joyUI.oy += (dy / d) * (d - R);
      dx = (dx / d) * R; dy = (dy / d) * R;
    }
    joyUI.kx = dx; joyUI.ky = dy;
    const m = Math.hypot(dx, dy) / R;
    const k = m < 0.12 ? 0 : 1; // 少しでも倒せば全速（広告ゲームらしい軽さ）
    engine.setJoy(k * dx / (Math.hypot(dx, dy) || 1), k * dy / (Math.hypot(dx, dy) || 1));
  }
  function pup(e) {
    if (e.pointerId !== jid) return;
    jid = null; joyUI = null; engine.setJoy(0, 0);
  }

  // 被弾・気絶の画面フラッシュ
  let hitFx = $state(false), faintFx = $state(false), doneFx = $state(false);
  let lastHit = 0, lastFaint = 0, lastDone = 0;
  $effect(() => {
    if (ui.hit !== lastHit) { lastHit = ui.hit; hitFx = false; requestAnimationFrame(() => (hitFx = true)); }
  });
  $effect(() => {
    if (ui.faint !== lastFaint) { lastFaint = ui.faint; faintFx = false; requestAnimationFrame(() => (faintFx = true)); }
  });
  $effect(() => {
    if (ui.questDone !== lastDone) { lastDone = ui.questDone; doneFx = false; requestAnimationFrame(() => (doneFx = true)); }
  });

  // 章が変わるときのタイトル演出（約5秒、操作はさまたげない）
  let chFx = $state(null), chTimer;
  let lastCh = 0;
  $effect(() => {
    const c = ui.chapter;
    if (!c || c.k === lastCh) return;
    lastCh = c.k; chFx = null; clearTimeout(chTimer);
    requestAnimationFrame(() => { chFx = { ...c }; chTimer = setTimeout(() => (chFx = null), 5600); });
  });
  const KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const CONF = Array.from({ length: 36 }, (_, i) => ({
    x: (i * 37) % 100, d: (i * 0.13) % 1.4, s: 0.8 + ((i * 7) % 5) * 0.15, c: ['#ffd24a', '#ff6a8a', '#7cf0ff', '#9dff7a', '#ffa04a', '#c89bff'][i % 6], r: (i * 53) % 360,
  }));

  const hearts = $derived(Array.from({ length: ui.hpMax }, (_, i) => i < ui.hp));
</script>

<svelte:window onkeydown={bagKey} />

<div class="game" bind:this={root} style="--accent:{game.color}"
  onpointerdown={pdown} onpointermove={pmove} onpointerup={pup} onpointercancel={pup}
  oncontextmenu={(e) => e.preventDefault()}>
  <canvas bind:this={canvas}></canvas>
  <div class="labels" bind:this={labelsEl}></div>

  <div class="frost" style="opacity:{ui.cold}"></div>
  {#if ui.blizz === 'on'}<div class="blizz"></div>{/if}
  <div class="hitfx" class:go={hitFx} onanimationend={() => (hitFx = false)}></div>
  <div class="faintfx" class:go={faintFx} onanimationend={() => (faintFx = false)}></div>

  {#if chFx}
    {#key chFx.k}
      <div class="chfx" class:spring={chFx.n > 10}>
        <div class="chdim"></div>
        <div class="chflash"></div>
        <div class="chrays"></div>
        <div class="chbar top"></div><div class="chbar bot"></div>
        {#each CONF as p}<i class="conf" style="left:{p.x}%;background:{p.c};animation-delay:{p.d}s;--s:{p.s};--r:{p.r}deg"></i>{/each}
        <div class="chbox">
          {#if chFx.clear}<div class="chclear">🏆 第{KANJI[chFx.clear]}章 クリア！</div>{/if}
          <div class="chicon">{chFx.icon}</div>
          <div class="chnum">{chFx.n > 10 ? 'ENDING' : `第${KANJI[chFx.n]}章`}</div>
          <div class="chname">{#each [...chFx.name] as ch, i}<span style="animation-delay:{1.15 + i * 0.07}s">{ch}</span>{/each}</div>
          <div class="chline"></div>
          <div class="chintro">{chFx.intro}</div>
        </div>
      </div>
    {/key}
  {/if}

  {#if started}
    <div class="hud">
      <div class="row">
        <a class="btn btn--icon back" href="#/" aria-label="一覧へ戻る" onpointerdown={(e) => e.stopPropagation()}>←</a>
        <span class="pill">{ui.night ? '🌙' : '☀️'}<b>{ui.day}</b>日目</span>
        <span class="pill">👥<b>{ui.pop}</b>/{ui.beds}</span>
        <span class="pill" class:warmtemp={ui.temp > 0}>🌡️<b>{ui.temp}</b>℃</span>
        {#if ui.area}<span class="pill area">{ui.area}</span>{/if}
      </div>
      <div class="bars">
        <div class="bar fuel" class:out={!ui.lit}>
          <span class="ic">🔥</span>
          <span class="lv">Lv{ui.flv}</span>
          <div class="track"><div class="fill" style="width:{ui.fuel}%"></div></div>
          {#if !ui.lit}<span class="warn">消えた!</span>{/if}
        </div>
        <div class="bar body" class:low={ui.warmth < 30}>
          <span class="ic">🧍</span>
          <div class="track"><div class="fill" style="width:{ui.warmth}%"></div></div>
          <span class="hearts">{#each hearts as h}<i class:off={!h}>♥</i>{/each}</span>
        </div>
      </div>
      <div class="quest" class:pop={doneFx} onanimationend={() => (doneFx = false)}>
        <span class="qn">{ui.qlabel}</span>
        <span class="qt">{ui.quest}</span>
        {#if ui.qprog}<b class="qp">{ui.qprog}</b>{/if}
      </div>
      {#if ui.blizz}<div class="alert" class:on={ui.blizz === 'on'}>{ui.blizz === 'on' ? '🌨️ 寒波 — 燃料と体温に注意' : '⚠️ 寒波接近'}</div>{/if}
      {#if ui.toast && !chFx}<div class="toast">{ui.toast}</div>{/if}
    </div>

    <div class="bottom" class:withmap={ui.ch >= 2}>
      {#if bagOpen}
        <div class="bagpanel" id="frost-bag" role="dialog" aria-label="手持ちの資材" onpointerdown={(e) => e.stopPropagation()}>
          <div class="baghead">
            <span>🎒 手持ちの資材 <b>{ui.bag}</b></span>
            <button class="bagclose" aria-label="閉じる" onclick={() => (bagOpen = false)}>✕</button>
          </div>
          {#if carryList.length}
            <ul class="baglist">
              {#each carryList as it (it.t)}<li><span class="bi">{ICON[it.t]}</span><span class="bn">{NAME[it.t]}</span><b>×{it.n}</b></li>{/each}
            </ul>
          {:else}
            <p class="bagempty">なにも持っていない</p>
          {/if}
        </div>
      {/if}
      <button class="pill bag bagbtn" class:open={bagOpen} aria-expanded={bagOpen} aria-controls="frost-bag" aria-label="手持ちの資材を見る（E）" onpointerdown={(e) => e.stopPropagation()} onclick={(e) => { bagOpen = !bagOpen; if (e.detail) e.currentTarget.blur(); }}>🎒<b>{ui.bag}</b></button>
      {#if ui.riding}
        <span class="pill sledpill" class:low={ui.meat <= 5}>🛷🐕×<b>{ui.dogs}</b> 🍖<b>{ui.meat}</b></span>
      {/if}
      {#if ui.sled}
        <button class="btn sledbtn" class:off={ui.sledOff} onpointerdown={(e) => { e.stopPropagation(); e.preventDefault(); engine.toggleSled(); }}>🛷 {ui.sledOff ? 'オフ' : 'オン'}</button>
      {/if}
      {#if ui.dyn > 0}
        <button class="btn dynbtn" class:off={!ui.dynOk} aria-label="ダイナマイトを投げる（F）" onpointerdown={(e) => { e.stopPropagation(); e.preventDefault(); engine.throwDyn(); }}>🧨 投げる <b>×{ui.dyn}</b></button>
      {/if}
      {#if ui.canUnload}
        <button class="btn dropbtn" onpointerdown={(e) => { e.stopPropagation(); e.preventDefault(); engine.dropAll(); }}>降ろす</button>
      {/if}
      {#if ui.stock.wood + ui.stock.coal + ui.stock.meat > 0 || ui.workers}
        <span class="pill small stockpill">📦 {ICON.wood}{ui.stock.wood} {ICON.coal}{ui.stock.coal} {ICON.meat}{ui.stock.meat}{#each EXTRA as t}{#if ui.ch >= UNLOCK[t] || ui.stock[t] > 0}&nbsp;{ICON[t]}{ui.stock[t]}{/if}{/each}</span>
      {/if}
    </div>
    {#if ui.ch >= 2}
      {#if mapBig}
        <div class="mapback" role="presentation" onpointerdown={(e) => { e.stopPropagation(); mapBig = false; }}></div>
        <button class="mapclose" aria-label="地図を閉じる（Esc）" onpointerdown={(e) => { e.stopPropagation(); e.preventDefault(); mapBig = false; }}>✕</button>
      {/if}
      <canvas class="minimap" class:big={mapBig} bind:this={mapEl} role="button" tabindex="-1" aria-label={mapBig ? '地図を閉じる' : '地図を拡大する（M）'}
        onpointerdown={(e) => { e.stopPropagation(); e.preventDefault(); mapBig = !mapBig; }}></canvas>
    {/if}
  {/if}

  {#if joyUI}
    <div class="joy" style="left:{joyUI.ox}px;top:{joyUI.oy}px">
      <div class="knob" style="transform:translate({joyUI.kx}px,{joyUI.ky}px)"></div>
    </div>
  {/if}

  {#if !started}
    <div class="title">
      <a class="btn btn--icon back tl" href="#/" aria-label="一覧へ戻る">←</a>
      <div class="logo">
        <div class="flame">🔥</div>
        <h1>極寒キャンプ</h1>
        <p>吹雪の荒野で、かまどの火を守りぬけ</p>
      </div>
      <div class="menu">
        {#if hasSave}
          <button class="btn go" onclick={() => start(false)}>つづきから</button>
          <button class="btn sub" class:danger={resetArm} onclick={() => { if (resetArm) start(true); else { resetArm = true; setTimeout(() => (resetArm = false), 3000); } }}>{resetArm ? 'もう一度押すとセーブを消して最初から' : 'はじめから'}</button>
        {:else}
          <button class="btn go" onclick={() => start(false)}>はじめる</button>
        {/if}
      </div>
      <ul class="how">
        <li>🕹️ ドラッグ（キーボードは WASD）で移動</li>
        <li>🪓 木や岩のそばに行くと自動で集める</li>
        <li>🔥 かまどに燃料を運んで、暖かい範囲を守ろう</li>
        <li>🏗️ 光るマスに資材を運ぶと建物が建つ</li>
        <li>🎒 リュック（キーは E）を押すと手持ちの資材が見られる</li>
        <li>🗺️ 右下の地図（キーは M）を押すと大きく見られる</li>
        <li>🎒 資材置き場の近くで「降ろす」（キーは Q）を押すと、背中の荷物を置き場に置ける</li>
      </ul>
    </div>
  {/if}
</div>

<style>
  .game {
    position: fixed; inset: 0; z-index: 10; background: #d3e1ee; overflow: hidden;
    touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
  .labels { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }

  /* ---- 3D上のラベル ---- */
  .labels :global(.lbl) {
    position: absolute; left: 0; top: 0; pointer-events: none; white-space: nowrap; will-change: transform;
    font: 800 12px/1.2 var(--font); color: #fff; text-align: center;
  }
  .labels :global(.lbl.pad) {
    background: rgba(15, 13, 43, .78); border-radius: 10px; padding: 4px 8px 5px;
    box-shadow: 0 3px 0 rgba(15, 13, 43, .35); transition: background .15s;
  }
  .labels :global(.lbl.pad.on) { background: rgba(30, 120, 70, .9); }
  .labels :global(.lbl.pad b) { display: block; font-size: 11px; color: #ffe9a8; }
  .labels :global(.lbl.pad .cost) { display: flex; gap: 6px; justify-content: center; font-size: 13px; margin-top: 1px; }
  .labels :global(.lbl.pad .cost .ok) { color: #7cf0a0; }
  .labels :global(.lbl.pile) { background: rgba(255, 255, 255, .85); color: #2a2440; border-radius: 8px; padding: 2px 7px; font-size: 13px; }
  .labels :global(.lbl.boss) {
    background: rgba(60, 10, 25, .85); border-radius: 10px; padding: 4px 9px 6px; font-size: 12px; color: #fff;
  }
  .labels :global(.lbl.boss i) { display: block; width: 90px; height: 6px; margin-top: 3px; background: rgba(255, 255, 255, .2); border-radius: 9px; overflow: hidden; }
  .labels :global(.lbl.boss s) { display: block; height: 100%; background: #ff3b5c; text-decoration: none; }
  .labels :global(.lbl.bubble) {
    background: #fff; color: #2a2440; border-radius: 12px; padding: 4px 9px; font-size: 12px;
    animation: bob 1s ease-in-out infinite alternate;
  }
  @keyframes bob { to { margin-top: -6px; } }

  /* ---- 画面効果 ---- */
  .frost {
    position: absolute; inset: 0; pointer-events: none; transition: opacity .4s;
    background: radial-gradient(ellipse at center, rgba(200, 230, 255, 0) 45%, rgba(200, 230, 255, .55) 75%, rgba(235, 248, 255, .95) 100%);
  }
  .blizz {
    position: absolute; inset: 0; pointer-events: none;
    background: repeating-linear-gradient(100deg, rgba(255, 255, 255, .0) 0 18px, rgba(255, 255, 255, .12) 18px 20px);
    animation: wind .35s linear infinite;
  }
  @keyframes wind { to { background-position: 60px 0; } }
  .hitfx, .faintfx { position: absolute; inset: 0; pointer-events: none; opacity: 0; }
  .hitfx { background: radial-gradient(ellipse at center, rgba(255, 0, 0, 0) 50%, rgba(255, 40, 60, .55)); }
  .hitfx.go { animation: flash .35s ease-out; }
  .faintfx { background: #fff; }
  .faintfx.go { animation: flash 1.2s ease-out; }
  @keyframes flash { from { opacity: 1; } to { opacity: 0; } }

  /* ---- 章の演出 ---- */
  .chfx { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 5; animation: chout 5.6s linear forwards; }
  @keyframes chout { 0%, 88% { opacity: 1; } 100% { opacity: 0; } }
  .chdim { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 45%, rgba(11, 10, 34, .55), rgba(11, 10, 34, .15) 70%); animation: rise .5s ease-out both; }
  .chflash { position: absolute; inset: 0; background: #fff; animation: chflash .9s ease-out forwards; }
  @keyframes chflash { 0% { opacity: .95; } 100% { opacity: 0; } }
  .chrays {
    position: absolute; left: 50%; top: 45%; width: 260vmax; height: 260vmax; margin: -130vmax 0 0 -130vmax;
    background: repeating-conic-gradient(from 0deg, rgba(255, 220, 140, .32) 0 6deg, rgba(255, 220, 140, 0) 6deg 15deg);
    -webkit-mask: radial-gradient(circle, #000 0, #000 8%, transparent 36%); mask: radial-gradient(circle, #000 0, #000 8%, transparent 36%);
    animation: chrays 5.6s linear forwards, chraysin .6s ease-out;
  }
  .spring .chrays { background: repeating-conic-gradient(from 0deg, rgba(255, 180, 210, .38) 0 6deg, rgba(255, 180, 210, 0) 6deg 15deg); }
  @keyframes chrays { to { transform: rotate(80deg); } }
  @keyframes chraysin { from { transform: scale(.2); opacity: 0; } }
  .chbar { position: absolute; left: 0; right: 0; height: 11vh; background: #0b0a22; animation: chbar 5.6s cubic-bezier(.2, .8, .2, 1) forwards; }
  .chbar.top { top: 0; transform-origin: top; }
  .chbar.bot { bottom: 0; transform-origin: bottom; }
  @keyframes chbar { 0% { transform: scaleY(0); } 8%, 86% { transform: scaleY(1); } 100% { transform: scaleY(0); } }
  .conf {
    position: absolute; top: -20px; width: 9px; height: 14px; border-radius: 2px; opacity: 0;
    animation: conf 3.4s cubic-bezier(.3, .6, .5, 1) forwards; transform: rotate(var(--r)) scale(var(--s));
  }
  @keyframes conf {
    0% { opacity: 1; transform: translate(0, 0) rotate(var(--r)) scale(var(--s)); }
    100% { opacity: 0; transform: translate(30px, 105vh) rotate(calc(var(--r) + 720deg)) scale(var(--s)); }
  }
  .chbox {
    position: absolute; left: 50%; top: 45%; transform: translate(-50%, -50%); width: min(92vw, 560px);
    display: flex; flex-direction: column; align-items: center; gap: 6px; color: #fff; text-align: center;
  }
  .chclear {
    font: 900 clamp(22px, 6vw, 34px)/1.1 var(--font); color: #ffe27a; letter-spacing: .04em;
    text-shadow: 0 3px 0 #8a3a10, 0 0 22px rgba(255, 180, 60, .9);
    animation: stamp .55s cubic-bezier(.2, 1.6, .4, 1) both;
  }
  @keyframes stamp { from { transform: scale(3.2) rotate(-8deg); opacity: 0; } to { transform: none; opacity: 1; } }
  .chicon { font-size: clamp(64px, 17vw, 96px); line-height: 1.1; filter: drop-shadow(0 0 20px rgba(255, 255, 255, .8)); animation: chicon .8s .55s cubic-bezier(.2, 1.7, .4, 1) both, bob2 1.4s 1.4s ease-in-out infinite alternate; }
  @keyframes chicon { from { transform: scale(0) rotate(-180deg); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes bob2 { to { transform: translateY(-8px) scale(1.05); } }
  .chnum {
    font: 900 14px/1 var(--font); letter-spacing: .4em; padding: 6px 8px 6px 14px; border-radius: 99px;
    background: rgba(255, 138, 58, .95); box-shadow: 0 3px 0 #a8461a; animation: rise .45s .95s ease-out both;
  }
  .chname { font: 900 clamp(30px, 9vw, 52px)/1.15 var(--font); letter-spacing: .06em; text-shadow: 0 4px 0 #1a2550, 0 0 26px rgba(120, 200, 255, .9); }
  .spring .chname { text-shadow: 0 4px 0 #7a2550, 0 0 26px rgba(255, 160, 200, .95); }
  .chname span { display: inline-block; animation: drop .5s cubic-bezier(.2, 1.6, .4, 1) both; }
  @keyframes drop { from { transform: translateY(-60px) scale(1.6); opacity: 0; } to { transform: none; opacity: 1; } }
  .chline { width: 0; height: 3px; border-radius: 3px; background: linear-gradient(90deg, transparent, #ffe27a, transparent); animation: line .6s 1.7s ease-out forwards; }
  @keyframes line { to { width: 80%; } }
  .chintro {
    font: 800 clamp(13px, 3.6vw, 16px)/1.45 var(--font); color: #e6efff; background: rgba(11, 10, 34, .6);
    padding: 7px 14px; border-radius: 12px; animation: rise .5s 1.9s ease-out both;
  }
  @keyframes rise { from { transform: translateY(14px); opacity: 0; } to { transform: none; opacity: 1; } }

  /* ---- HUD ---- */
  .hud {
    position: absolute; top: calc(var(--safe-t) + 8px); left: calc(var(--safe-l) + 8px); right: calc(var(--safe-r) + 8px);
    display: flex; flex-direction: column; gap: 6px; pointer-events: none; align-items: flex-start;
  }
  .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .row > *, .back { pointer-events: auto; }
  .back { width: 40px; min-height: 40px; }
  .pill {
    background: rgba(15, 13, 43, .72); color: #fff; min-height: 34px; padding: 0 11px; gap: 5px;
    white-space: nowrap; font-size: 12px;
  }
  .pill b { color: #fff; font-size: 16px; }
  .pill.warmtemp b { color: #ffb36b; }
  .bars { display: flex; flex-direction: column; gap: 5px; width: min(340px, 100%); }
  .bar {
    display: flex; align-items: center; gap: 6px; background: rgba(15, 13, 43, .72); border-radius: 999px;
    padding: 4px 10px 4px 8px; color: #fff; font: 800 12px/1 var(--font);
  }
  .bar .ic { font-size: 15px; }
  .track { flex: 1; height: 10px; background: rgba(255, 255, 255, .18); border-radius: 99px; overflow: hidden; }
  .fill { height: 100%; border-radius: 99px; transition: width .2s; }
  .fuel .fill { background: linear-gradient(90deg, #ff6a2a, #ffc24a); }
  .fuel.out { background: rgba(120, 20, 40, .85); animation: blink 1s steps(2) infinite; }
  .fuel .warn { color: #ffd0d0; }
  .body .fill { background: linear-gradient(90deg, #6ec3ff, #ffb36b); }
  .body.low .fill { background: #6ec3ff; }
  .body.low { animation: blink .8s steps(2) infinite; }
  @keyframes blink { 50% { filter: brightness(1.4); } }
  .hearts { letter-spacing: -1px; color: #ff5d7a; font-size: 13px; }
  .hearts i { font-style: normal; }
  .hearts .off { color: rgba(255, 255, 255, .25); }
  .lv { color: #ffd27a; }
  .quest {
    display: flex; align-items: center; gap: 8px; max-width: 100%;
    background: rgba(255, 250, 235, .95); color: #2a2440; border-radius: 14px; padding: 7px 12px;
    font: 800 13px/1.3 var(--font); box-shadow: 0 3px 0 rgba(15, 13, 43, .3);
  }
  .quest.pop { animation: qpop .5s ease-out; }
  @keyframes qpop { 0% { transform: scale(1); background: #7cf0a0; } 40% { transform: scale(1.06); } 100% { transform: scale(1); } }
  .qn { background: #ff8a3a; color: #fff; border-radius: 8px; padding: 2px 6px; font-size: 11px; }
  .qp { color: #d0531a; white-space: nowrap; }
  .alert {
    align-self: center; background: rgba(255, 200, 60, .95); color: #3a2000; font: 900 13px/1 var(--font);
    padding: 7px 14px; border-radius: 99px; animation: blink .6s steps(2) infinite;
  }
  .alert.on { background: rgba(120, 170, 255, .95); color: #08183a; }
  .toast {
    align-self: center; background: rgba(15, 13, 43, .85); color: #fff; padding: 8px 16px; border-radius: 14px;
    font-size: 13px; font-weight: 800; text-align: center; max-width: 100%;
  }
  .bottom {
    position: absolute; left: calc(var(--safe-l) + 8px); bottom: calc(var(--safe-b) + 10px);
    display: flex; gap: 6px; pointer-events: none; flex-wrap: wrap; align-items: flex-end;
  }
  .bottom.withmap { right: calc(var(--safe-r) + 124px); }
  .dropbtn { pointer-events: auto; min-height: 34px; padding: 0 14px; font-size: 13px; background: #fff; color: #2a2440; box-shadow: 0 3px 0 rgba(15, 13, 43, .35); }
  .sledbtn { pointer-events: auto; min-height: 34px; padding: 0 12px; font-size: 13px; background: #ffe7b8; color: #2a2440; box-shadow: 0 3px 0 rgba(15, 13, 43, .35); }
  .dynbtn { pointer-events: auto; min-height: 34px; padding: 0 12px; font-size: 13px; background: #ff7a5a; color: #fff; box-shadow: 0 3px 0 rgba(15, 13, 43, .35); }
  .dynbtn.off { background: #c9ced8; color: #555a66; }
  .sledbtn.off { background: #c9ced8; color: #555a66; }
  .sledpill.low b:last-child { color: #ff6a5a; animation: flash .6s ease-in-out infinite alternate; }
  .bagbtn { pointer-events: auto; border: 0; cursor: pointer; font-family: var(--font); font-weight: 800; box-shadow: 0 3px 0 rgba(15, 13, 43, .35); }
  .bagbtn.open { background: #ff8a3a; }
  .bagbtn:focus-visible, .bagclose:focus-visible { outline: 3px solid #ffd27a; outline-offset: 2px; }
  .bagpanel {
    flex-basis: 100%; max-width: 260px; pointer-events: auto; background: rgba(255, 250, 235, .96); color: #2a2440;
    border-radius: 14px; padding: 8px 10px 10px; font: 800 13px/1.3 var(--font); box-shadow: 0 3px 0 rgba(15, 13, 43, .3);
    animation: bagin .15s ease-out;
  }
  @keyframes bagin { from { transform: translateY(8px); opacity: 0; } }
  .baghead { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
  .baghead b { color: #d0531a; }
  .bagclose {
    width: 32px; height: 32px; border: 0; border-radius: 50%; background: rgba(15, 13, 43, .1); color: #2a2440;
    font: 900 14px/1 var(--font); cursor: pointer;
  }
  .baglist { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; }
  .baglist li { display: flex; align-items: center; gap: 5px; background: rgba(15, 13, 43, .06); border-radius: 8px; padding: 4px 7px; }
  .baglist .bi { font-size: 16px; }
  .baglist .bn { flex: 1; white-space: nowrap; }
  .baglist b { color: #d0531a; }
  .bagempty { margin: 2px 0; color: #6a6580; font-weight: 700; }
  .small { font-size: 12px; }
  .stockpill { white-space: normal; flex-wrap: wrap; padding: 4px 11px; line-height: 1.35; max-width: 100%; }
  .area { font-weight: 800; }
  .minimap {
    position: absolute; inset: auto; right: calc(var(--safe-r) + 8px); bottom: calc(var(--safe-b) + 10px);
    width: 108px; height: 108px; border-radius: 50%; pointer-events: auto; cursor: zoom-in; z-index: 3;
    box-shadow: 0 0 0 3px rgba(255, 255, 255, .7), 0 4px 10px rgba(0, 0, 0, .3);
  }
  .minimap.big {
    --mz: min(88vw, calc(100vh - var(--safe-t) - var(--safe-b) - 90px), 560px);
    width: var(--mz); height: var(--mz); right: calc(50% - var(--mz) / 2); bottom: calc(50% - var(--mz) / 2);
    cursor: zoom-out; z-index: 6; box-shadow: 0 0 0 4px rgba(255, 255, 255, .85), 0 8px 30px rgba(0, 0, 0, .45);
  }
  .mapback { position: absolute; inset: 0; z-index: 5; background: rgba(10, 16, 30, .45); }
  .mapclose {
    position: absolute; top: calc(var(--safe-t) + 12px); right: calc(var(--safe-r) + 12px); z-index: 7;
    width: 44px; height: 44px; border-radius: 50%; border: 0; background: #fff; color: #0f0d2b;
    font: 900 20px/1 var(--font); cursor: pointer; box-shadow: 0 3px 0 rgba(15, 13, 43, .3);
  }

  .joy {
    position: absolute; width: 112px; height: 112px; margin: -56px 0 0 -56px; border-radius: 50%;
    background: rgba(255, 255, 255, .18); border: 3px solid rgba(255, 255, 255, .55); pointer-events: none;
  }
  .knob {
    position: absolute; left: 50%; top: 50%; width: 50px; height: 50px; margin: -25px 0 0 -25px; border-radius: 50%;
    background: rgba(255, 255, 255, .85); box-shadow: 0 3px 0 rgba(15, 13, 43, .3);
  }

  /* ---- タイトル ---- */
  .title {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px;
    background: linear-gradient(180deg, rgba(20, 30, 60, .55), rgba(20, 30, 60, .82)); color: #fff; padding: 20px;
    text-align: center;
  }
  .tl { position: absolute; top: calc(var(--safe-t) + 8px); left: calc(var(--safe-l) + 8px); }
  .logo h1 { margin: 0; font: 900 40px/1.1 var(--font); letter-spacing: .06em; text-shadow: 0 4px 0 #1a2550, 0 0 24px rgba(255, 140, 60, .6); }
  .logo p { margin: 8px 0 0; color: #cfe0ff; font-weight: 700; }
  .flame { font-size: 64px; animation: flick 1.2s ease-in-out infinite alternate; filter: drop-shadow(0 0 18px rgba(255, 140, 40, .9)); }
  @keyframes flick { to { transform: scale(1.08) rotate(-3deg); } }
  .menu { display: flex; flex-direction: column; gap: 10px; width: min(260px, 80vw); }
  .go { background: linear-gradient(180deg, #ffb347, #ff7a2a); color: #fff; font-size: 20px; min-height: 56px; box-shadow: 0 5px 0 #a8461a; }
  .sub { background: rgba(255, 255, 255, .15); color: #fff; }
  .sub.danger { background: #d8455f; font-size: 13px; }
  .how { list-style: none; margin: 0; padding: 0; font-size: 13px; color: #dfe8ff; display: grid; gap: 4px; text-align: left; }
</style>
