<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  let canvas, wrap;
  let api = null;
  let loading = $state(true);
  let error = $state('');
  let credits = $state(0);
  let best = $state(0);
  let won = $state(0);
  let over = $state(false);
  let muted = $state(store.get('medal-muted') === '1');
  let bumping = $state(false);
  let banner = $state(null);
  let bannerKey = $state(0);
  let holding = $state(false);
  let dbg = $state(false);
  let bannerTimer, bumpTimer;

  const ui = {
    update(s) { credits = s.credits; best = s.best; won = s.won; over = s.over; },
    bump() { bumping = true; clearTimeout(bumpTimer); bumpTimer = setTimeout(() => (bumping = false), 120); },
    banner(title, kind, sub = '') {
      banner = { title, kind, sub }; bannerKey++;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => (banner = null), kind === 'big' ? 2600 : 1800);
    },
  };

  onMount(() => {
    let ro, dead = false;
    import('./medal/engine.js')
      .then(({ createGame }) => createGame(canvas, ui))
      .then((g) => {
        if (dead) return g.dispose();
        api = g;
        api.setMuted(muted);
        const r = wrap.getBoundingClientRect();
        api.resize(r.width, r.height);
        ro = new ResizeObserver(([e]) => api.resize(e.contentRect.width, e.contentRect.height));
        ro.observe(wrap);
        if (new URLSearchParams(location.search).has('debug')) window.__medal = api;
        loading = false;
      })
      .catch((e) => { console.error(e); error = String(e?.message || e); loading = false; });
    return () => { dead = true; ro?.disconnect(); api?.dispose(); clearTimeout(bannerTimer); };
  });

  function press(e) {
    e.preventDefault();
    holding = true;
    api?.drop();
    api?.setHold(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function release() { holding = false; api?.setHold(false); }
  function toggleMute() { muted = !muted; store.set('medal-muted', muted ? '1' : '0'); api?.setMuted(muted); }

  function onkeydown(e) {
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) { api?.drop(); api?.setHold(true); holding = true; }
    }
  }
  function onkeyup(e) { if (e.code === 'Space' || e.key === 'Enter') release(); }
</script>

<svelte:window {onkeydown} {onkeyup} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill credits" class:bump={bumping}>🪙 <b>{credits}</b></span>
      <span class="pill">最高 <b>{best}</b></span>
    </div>
    <button class="btn btn--icon" class:on={dbg} onclick={() => (dbg = !dbg)} aria-label="デバッグ">🛠</button>
    <button class="btn btn--icon" onclick={toggleMute} aria-label={muted ? '音を出す' : 'ミュート'}>{muted ? '🔇' : '🔊'}</button>
  </div>

  <div class="stage" bind:this={wrap}>
    <canvas bind:this={canvas}></canvas>
    {#if loading}<div class="cover"><p>筐体を組み立て中…</p></div>{/if}
    {#if error}<div class="cover"><p>読み込みに失敗しました<br /><small>{error}</small></p></div>{/if}
    {#if dbg}
      <div class="debug">
        <button onclick={() => api?.debug.tower()}>タワー</button>
        <button onclick={() => api?.debug.ball(true)}>BIGボール</button>
        <button onclick={() => api?.debug.ball(false)}>ボール</button>
        <button onclick={() => api?.debug.reward(false)}>ボーナス</button>
        <button onclick={() => api?.debug.reward(true)}>JACKPOT</button>
        <button onclick={() => api?.debug.bonus(50)}>コイン×50</button>
        <button onclick={() => api?.debug.credits(100)}>+100枚</button>
      </div>
    {/if}
    {#if banner}
      {#key bannerKey}
        <div class="banner {banner.kind}">
          <strong>{banner.title}</strong>
          {#if banner.sub}<span>{banner.sub}</span>{/if}
        </div>
      {/key}
    {/if}
    {#if over}
      <div class="cover">
        <h2>メダルがなくなった</h2>
        <p>今回の払い出し {won} 枚 ／ 最高 {best} 枚</p>
        <button class="btn" onclick={() => api?.restart()}>50枚で再開</button>
      </div>
    {/if}
  </div>

  <div class="controls">
    <button
      class="btn drop" class:holding
      disabled={loading || !!error}
      onpointerdown={press} onpointerup={release} onpointercancel={release} onlostpointercapture={release}
      oncontextmenu={(e) => e.preventDefault()}
    >メダル投入</button>
    <p class="hint">押しっぱなしで連続投入 ／ バーの振れに合わせて狙おう（Space でも可）</p>
  </div>
</div>

<style>
  .game {
    --on-accent: #17143a;
    display: flex; flex-direction: column; gap: var(--s-3);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .score { display: flex; gap: var(--s-2); }
  .score .pill { min-height: 44px; padding: 0 var(--s-4); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .credits { transition: transform .12s; }
  .credits.bump { transform: scale(1.12); }
  .credits.bump b { color: var(--accent); }
  .stage {
    position: relative; flex: 1; min-height: 0;
    border-radius: var(--r-md); overflow: hidden;
    background: var(--bg-deep); box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .debug {
    position: absolute; top: 8px; left: 8px; right: 8px; z-index: 2;
    display: flex; flex-wrap: wrap; gap: 6px; pointer-events: none;
  }
  .debug button {
    pointer-events: auto; font: inherit; font-size: var(--fs-xs); font-weight: 800;
    padding: 6px 10px; border-radius: var(--r-pill); border: 2px solid var(--accent);
    background: rgba(15, 13, 43, .82); color: #fff; cursor: pointer;
  }
  .debug button:active { transform: translateY(2px); }
  .on { filter: brightness(1.3); box-shadow: 0 0 0 2px var(--accent); }
  .cover {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center; padding: var(--s-4);
    background: rgba(15, 13, 43, .8); color: var(--text-dim);
  }
  .cover h2 { font-size: var(--fs-xl); font-weight: 900; color: var(--text); }
  .banner {
    position: absolute; left: 50%; top: 30%; transform: translate(-50%, -50%);
    display: flex; flex-direction: column; align-items: center; gap: var(--s-1);
    pointer-events: none; text-align: center; white-space: nowrap;
    animation: pop 1.8s ease-out forwards;
  }
  .banner strong {
    font-size: clamp(2rem, 9vw, 3.5rem); font-weight: 900; letter-spacing: .04em;
    color: #fff; -webkit-text-stroke: 2px #17143a;
    text-shadow: 0 0 18px var(--glow), 0 4px 0 #17143a;
  }
  .banner span { font-weight: 800; font-size: var(--fs-md); color: #fff; background: rgba(15,13,43,.7); padding: 2px 12px; border-radius: var(--r-pill); }
  .banner.small { --glow: #5fe1ff; }
  .banner.big { --glow: #ff5d8f; animation-duration: 2.6s; }
  .banner.big strong { color: #ffd23f; font-size: clamp(2.4rem, 12vw, 4.5rem); }
  @keyframes pop {
    0% { transform: translate(-50%, -50%) scale(.3); opacity: 0; }
    12% { transform: translate(-50%, -50%) scale(1.15); opacity: 1; }
    20% { transform: translate(-50%, -50%) scale(1); }
    80% { opacity: 1; }
    100% { transform: translate(-50%, -70%) scale(1); opacity: 0; }
  }
  .controls { display: flex; flex-direction: column; align-items: center; gap: var(--s-2); }
  .drop {
    width: min(100%, 360px); min-height: 64px; font-size: var(--fs-lg);
    touch-action: none;
  }
  .drop.holding { transform: translateY(4px); box-shadow: 0 0 0 var(--bg-deep); filter: brightness(1.1); }
  .drop:disabled { opacity: .5; }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-xs); }
</style>
