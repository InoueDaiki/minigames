<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const N = 3, KEY = 'sliding-best';

  let tiles = $state([]); // 0 = blank
  let moves = $state(0);
  let won = $state(false);
  let best = $state(+localStorage.getItem(KEY) || 0);

  const solved = (a) => a.every((v, i) => v === (i + 1) % (N * N));

  function inversions(a) {
    const b = a.filter(Boolean);
    let n = 0;
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i] > b[j]) n++;
    return n;
  }

  function reset() {
    let a;
    do {
      a = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      for (let i = a.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        [a[i], a[j]] = [a[j], a[i]];
      }
    } while (inversions(a) % 2 || solved(a)); // odd width: even inversions = solvable
    tiles = a; moves = 0; won = false;
  }

  function tap(i) {
    if (won) return;
    const z = tiles.indexOf(0);
    if (Math.abs((i % N) - (z % N)) + Math.abs(((i / N) | 0) - ((z / N) | 0)) !== 1) return;
    [tiles[i], tiles[z]] = [0, tiles[i]];
    moves++;
    if (solved(tiles)) {
      won = true;
      if (!best || moves < best) { best = moves; localStorage.setItem(KEY, best); }
    }
  }

  function onkeydown(e) {
    const d = { ArrowUp: N, ArrowDown: -N, ArrowLeft: 1, ArrowRight: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const z = tiles.indexOf(0), i = z + d;
    if (i >= 0 && i < N * N && !((d === 1 && z % N === N - 1) || (d === -1 && z % N === 0))) tap(i);
  }

  onMount(reset);
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">手数 <b>{moves}</b></span>
      <span class="pill">ベスト <b>{best || '-'}</b></span>
      <button class="btn btn--icon" onclick={reset} aria-label="シャッフル">🔄</button>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <div class="grid">
        {#each tiles as v, i}
          {#if v}
            <button class="tile" style="grid-area:{((i / N) | 0) + 1}/{(i % N) + 1}" onclick={() => tap(i)}>{v}</button>
          {/if}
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
  <p class="hint">空きマスの隣をタップして 1〜8 を順に並べよう</p>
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
    grid-template: repeat(3, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr));
    background: var(--surface); border-radius: var(--r-md); box-shadow: 0 0 0 3px var(--line);
  }
  .tile {
    border: 0; border-radius: var(--r-md); background: var(--accent); color: var(--on-accent);
    font-size: clamp(24px, 14cqw, 64px); font-weight: 900; cursor: pointer;
  }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
