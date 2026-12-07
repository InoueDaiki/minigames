<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'memory-best', EMOJI = ['🍎', '🐱', '🚀', '🎈', '🍣', '🌵', '⚽', '🎸'];
  let cards = $state([]);   // { e, open, done }
  let moves = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let won = $state(false);
  let picked = [], lock = false, timer;

  function reset() {
    clearTimeout(timer);
    const a = [...EMOJI, ...EMOJI].map((e) => ({ e, open: false, done: false }));
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    cards = a; moves = 0; won = false; picked = []; lock = false;
  }

  function flip(i) {
    const c = cards[i];
    if (lock || c.open || c.done) return;
    c.open = true;
    picked.push(i);
    if (picked.length < 2) return;
    moves++;
    const [a, b] = picked;
    picked = [];
    if (cards[a].e === cards[b].e) {
      cards[a].done = cards[b].done = true;
      if (cards.every((x) => x.done)) {
        won = true;
        if (!best || moves < best) { best = moves; localStorage.setItem(KEY, best); }
      }
    } else {
      lock = true;
      timer = setTimeout(() => { cards[a].open = cards[b].open = false; lock = false; }, 700);
    }
  }

  onMount(() => { reset(); return () => clearTimeout(timer); });
</script>

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">手数 <b>{moves}</b></span>
      <span class="pill">ベスト <b>{best || '-'}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      {#each cards as c, i}
        <button class="card" class:open={c.open || c.done} class:done={c.done} onclick={() => flip(i)} aria-label="カード">
          {c.open || c.done ? c.e : ''}
        </button>
      {/each}
      {#if won}
        <div class="over">
          <h2>クリア！</h2>
          <p>{moves} 手</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">カードをタップして同じ絵文字のペアを探そう</p>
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
  .board {
    position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0;
    display: grid; grid-template: repeat(4, minmax(0, 1fr)) / repeat(4, minmax(0, 1fr)); gap: var(--s-2); padding: var(--s-2);
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .card {
    border: 0; border-radius: var(--r-sm, 8px); background: var(--surface-2); cursor: pointer;
    font-size: clamp(24px, 12cqmin, 56px); display: grid; place-items: center;
    box-shadow: inset 0 0 0 2px var(--line); transition: background .15s;
  }
  .card.open { background: color-mix(in srgb, var(--accent) 35%, var(--surface-2)); }
  .card.done { background: color-mix(in srgb, var(--accent) 60%, var(--surface-2)); }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
