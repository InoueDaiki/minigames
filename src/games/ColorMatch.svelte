<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'color-match-best', TOTAL = 60;
  const COLORS = [
    { name: 'あか', c: '#ff5d6c' }, { name: 'あお', c: '#5aa9ff' },
    { name: 'きいろ', c: '#ffd84a' }, { name: 'みどり', c: '#4fe08a' },
  ];

  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let left = $state(TOTAL);
  let phase = $state('idle'); // idle | play | over
  let q = $state({ word: COLORS[0], ink: COLORS[0] });
  let flash = $state('');

  let tick, t0, ft;

  function ask() {
    const word = COLORS[(Math.random() * 4) | 0];
    const ink = Math.random() < 0.5 ? word : COLORS[(Math.random() * 4) | 0];
    q = { word, ink };
  }

  function start() {
    score = 0; left = TOTAL; phase = 'play'; t0 = performance.now();
    clearInterval(tick);
    tick = setInterval(() => {
      left = Math.max(0, TOTAL - (performance.now() - t0) / 1000);
      if (left <= 0) finish();
    }, 100);
    ask();
  }

  function finish() {
    clearInterval(tick);
    phase = 'over';
    if (score > best) { best = score; localStorage.setItem(KEY, best); }
  }

  function answer(yes) {
    if (phase !== 'play') return;
    const ok = yes === (q.word === q.ink);
    score = ok ? score + 1 : Math.max(0, score - 1);
    flash = ok ? 'ok' : 'ng';
    clearTimeout(ft); ft = setTimeout(() => (flash = ''), 200);
    ask();
  }

  function onkeydown(e) {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'o') answer(true);
    else if (k === 'arrowright' || k === 'x') answer(false);
    else if (k === ' ' && phase !== 'play') start();
  }

  onMount(() => () => { clearInterval(tick); clearTimeout(ft); });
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
    <div class="board {flash}">
      <div class="word" style="color:{q.ink.c}">{phase === 'play' ? q.word.name : '？'}</div>
      <p class="ask">文字の意味と色は一致している？</p>
      <div class="btns">
        <button class="ans" onpointerdown={(e) => { e.preventDefault(); answer(true); }} aria-label="一致">◯</button>
        <button class="ans" onpointerdown={(e) => { e.preventDefault(); answer(false); }} aria-label="不一致">✕</button>
      </div>
      {#if phase !== 'play'}
        <div class="over">
          {#if phase === 'over'}
            <h2>タイムアップ</h2><p>スコア {score}</p>
          {:else}
            <h2>Color Match</h2><p>60秒。ミスは -1</p>
          {/if}
          <button class="btn" onclick={start}>{phase === 'over' ? 'もう一度' : 'スタート'}</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">意味と色が同じなら◯、違えば✕（← → / O X キー）</p>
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
  .board {
    position: relative; width: min(100cqw, 28rem); height: min(100cqh, 32rem);
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    padding: var(--s-5); background: var(--surface); border-radius: var(--r-md);
    box-shadow: 0 0 0 3px var(--line); transition: box-shadow .1s;
  }
  .board.ok { box-shadow: 0 0 0 3px var(--accent); }
  .board.ng { box-shadow: 0 0 0 3px var(--danger); }
  .word { flex: 1; display: grid; place-items: center; font-size: 4.5rem; font-weight: 900; }
  .ask { color: var(--text-dim); font-size: var(--fs-sm); margin-bottom: var(--s-3); }
  .btns { display: flex; gap: var(--s-4); width: 100%; }
  .ans {
    flex: 1; height: 5rem; border: 0; border-radius: var(--r-md); font-size: 2.5rem; font-weight: 900;
    background: var(--surface-2); color: var(--accent); cursor: pointer;
  }
  .ans:last-child { color: var(--danger); }
  .ans:active { background: var(--line); }
</style>
