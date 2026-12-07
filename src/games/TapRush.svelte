<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'tap-rush-best', TOTAL = 30;

  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let left = $state(TOTAL);
  let lit = $state(-1);
  let phase = $state('idle'); // idle | play | over
  let bad = $state(-1);

  let tick, hide, t0;

  function start() {
    score = 0; left = TOTAL; phase = 'play'; t0 = performance.now();
    clearInterval(tick);
    tick = setInterval(() => {
      left = Math.max(0, TOTAL - (performance.now() - t0) / 1000);
      if (left <= 0) finish();
    }, 100);
    next();
  }

  function next() {
    clearTimeout(hide);
    let i;
    do { i = (Math.random() * 9) | 0; } while (i === lit);
    lit = i;
    const p = (TOTAL - left) / TOTAL; // 0..1 だんだん速く
    hide = setTimeout(next, 1100 - 700 * p);
  }

  function finish() {
    clearInterval(tick); clearTimeout(hide);
    phase = 'over'; lit = -1;
    if (score > best) { best = score; localStorage.setItem(KEY, best); }
  }

  function tap(i) {
    if (phase !== 'play') return;
    if (i === lit) { score++; next(); }
    else { score--; bad = i; setTimeout(() => (bad = -1), 150); }
  }

  const keys = 'qweasdzxc';
  function onkeydown(e) {
    const i = keys.indexOf(e.key.toLowerCase());
    if (i >= 0) tap(i);
    else if (e.key === ' ' && phase !== 'play') start();
  }

  onMount(() => () => { clearInterval(tick); clearTimeout(hide); });
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">残り <b>{Math.ceil(left)}</b></span>
      <span class="pill">スコア <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <div class="grid">
        {#each Array(9) as _, i}
          <button class="cell" class:lit={i === lit} class:bad={i === bad}
            aria-label="マス {i + 1}" onpointerdown={(e) => { e.preventDefault(); tap(i); }}></button>
        {/each}
      </div>
      {#if phase !== 'play'}
        <div class="over">
          {#if phase === 'over'}
            <h2>タイムアップ</h2>
            <p>スコア {score}</p>
          {:else}
            <h2>Tap Rush</h2>
            <p>光ったマスをタップ。ミスは -1</p>
          {/if}
          <button class="btn" onclick={start}>{phase === 'over' ? 'もう一度' : 'スタート'}</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">光ったマスをタップ（キー: QWE/ASD/ZXC）</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-4);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .score { display: flex; gap: var(--s-2); }
  .score .pill { min-height: 44px; padding: 0 var(--s-4); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .stage { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
  .board { position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0; }
  .grid { display: grid; grid-template: repeat(3, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr)); gap: var(--s-3); width: 100%; height: 100%; }
  .cell {
    border: 0; border-radius: var(--r-md); background: var(--surface);
    box-shadow: 0 0 0 3px var(--line); cursor: pointer; transition: background .08s;
  }
  .cell.lit { background: var(--accent); box-shadow: 0 0 24px var(--accent); }
  .cell.bad { background: var(--danger); }
</style>
