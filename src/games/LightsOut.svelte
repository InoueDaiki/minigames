<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const N = 5, KEY = 'lights-out-best';

  let cells = $state([]);
  let moves = $state(0);
  let won = $state(false);
  let best = $state(+localStorage.getItem(KEY) || 0);

  function flip(a, i) {
    const x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = x + dx, q = y + dy;
      if (p >= 0 && q >= 0 && p < N && q < N) a[q * N + p] = !a[q * N + p];
    }
  }

  function reset() {
    let a;
    do {
      a = Array(N * N).fill(false);
      for (let i = 0; i < N * N; i++) if (Math.random() < 0.5) flip(a, i);
    } while (!a.some(Boolean));
    cells = a; moves = 0; won = false;
  }

  function tap(i) {
    if (won) return;
    flip(cells, i);
    moves++;
    if (!cells.some(Boolean)) {
      won = true;
      if (!best || moves < best) { best = moves; localStorage.setItem(KEY, best); }
    }
  }

  onMount(reset);
</script>

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">手数 <b>{moves}</b></span>
      <span class="pill">ベスト <b>{best || '-'}</b></span>
      <button class="btn btn--icon" onclick={reset} aria-label="新しい盤面">🔄</button>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <div class="grid">
        {#each cells as on, i}
          <button class="cell" class:on aria-label="ライト" onclick={() => tap(i)}></button>
        {/each}
      </div>
      {#if won}
        <div class="over">
          <h2>クリア！</h2>
          <p>{moves}手</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">タップで上下左右を反転、全部消そう</p>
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
  .board { position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0; }
  .grid {
    width: 100%; height: 100%; display: grid; gap: var(--s-2); padding: var(--s-2);
    grid-template: repeat(5, minmax(0, 1fr)) / repeat(5, minmax(0, 1fr));
    background: var(--surface); border-radius: var(--r-md); box-shadow: 0 0 0 3px var(--line);
  }
  .cell {
    border: 0; border-radius: var(--r-md); background: var(--surface-2); cursor: pointer;
    transition: background .15s, box-shadow .15s;
  }
  .cell.on { background: var(--accent); box-shadow: 0 0 18px var(--accent); }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
