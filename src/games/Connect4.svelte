<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const W = 7, H = 6, DEPTH = 4, KEY = 'connect4-best';
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

  let wins = $state(+localStorage.getItem(KEY + '-wins') || 0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let board = $state(Array(W * H).fill(0)); // index = row*W+col, row 0 が上。1=あなた 2=CPU
  let result = $state(''); // '', 'P', 'C', 'D'
  let busy = $state(false);
  let timer;

  const at = (b, c, r) => (c < 0 || c >= W || r < 0 || r >= H ? -1 : b[r * W + c]);
  const dropRow = (b, c) => { for (let r = H - 1; r >= 0; r--) if (!b[r * W + c]) return r; return -1; };

  // 直近の手で4つ揃ったか
  function wonAt(b, c, r) {
    const p = b[r * W + c];
    return DIRS.some(([dx, dy]) => {
      let n = 1;
      for (const s of [1, -1]) for (let k = 1; at(b, c + dx * k * s, r + dy * k * s) === p; k++) n++;
      return n >= 4;
    });
  }

  // 4マス窓の評価（CPU視点）
  function evaluate(b) {
    let s = 0;
    for (let r = 0; r < H; r++) s += (at(b, 3, r) === 2 ? 3 : at(b, 3, r) === 1 ? -3 : 0);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) for (const [dx, dy] of DIRS) {
      let a = 0, p = 0, ok = true;
      for (let k = 0; k < 4; k++) {
        const v = at(b, c + dx * k, r + dy * k);
        if (v < 0) { ok = false; break; }
        v === 2 ? a++ : v === 1 && p++;
      }
      if (!ok || (a && p)) continue;
      s += a === 3 ? 5 : a === 2 ? 2 : 0;
      s -= p === 3 ? 6 : p === 2 ? 2 : 0;
    }
    return s;
  }

  const ORDER = [3, 2, 4, 1, 5, 0, 6];
  function search(b, depth, alpha, beta, turn) {
    let moved = false, bestV = turn === 2 ? -1e6 : 1e6;
    for (const c of ORDER) {
      const r = dropRow(b, c);
      if (r < 0) continue;
      moved = true;
      b[r * W + c] = turn;
      const v = wonAt(b, c, r) ? (turn === 2 ? 1e4 + depth : -1e4 - depth)
        : depth === 0 ? evaluate(b) : search(b, depth - 1, alpha, beta, 3 - turn);
      b[r * W + c] = 0;
      if (turn === 2) { bestV = Math.max(bestV, v); alpha = Math.max(alpha, v); }
      else { bestV = Math.min(bestV, v); beta = Math.min(beta, v); }
      if (alpha >= beta) break;
    }
    return moved ? bestV : 0;
  }

  function cpuMove() {
    const b = [...board];
    let bc = -1, bv = -1e9;
    for (const c of ORDER) {
      const r = dropRow(b, c);
      if (r < 0) continue;
      b[r * W + c] = 2;
      const v = wonAt(b, c, r) ? 1e5 : search(b, DEPTH - 1, -1e6, 1e6, 1);
      b[r * W + c] = 0;
      if (v > bv) { bv = v; bc = c; }
    }
    place(bc, 2);
    busy = false;
  }

  function place(c, p) {
    const r = dropRow(board, c);
    board[r * W + c] = p;
    if (wonAt(board, c, r)) {
      result = p === 1 ? 'P' : 'C';
      if (p === 1) {
        wins++; localStorage.setItem(KEY + '-wins', wins);
        if (wins > best) { best = wins; localStorage.setItem(KEY, best); }
      }
    } else if (board.every(Boolean)) result = 'D';
  }

  function play(c) {
    if (busy || result || dropRow(board, c) < 0) return;
    place(c, 1);
    if (result) return;
    busy = true;
    timer = setTimeout(cpuMove, 350);
  }

  function reset() {
    clearTimeout(timer);
    board = Array(W * H).fill(0); result = ''; busy = false;
  }

  function onkeydown(e) {
    if (e.key >= '1' && e.key <= '7') play(+e.key - 1);
    else if (result && e.key === ' ') reset();
  }

  onMount(() => () => clearTimeout(timer));
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">勝ち <b>{wins}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <div class="grid">
        {#each Array(W) as _, c}
          <button class="col" onclick={() => play(c)} aria-label="{c + 1}列目に落とす">
            {#each Array(H) as _, r}
              {@const v = board[r * W + c]}
              <span class="disc" class:p={v === 1} class:c={v === 2}></span>
            {/each}
          </button>
        {/each}
      </div>
      {#if result}
        <div class="over">
          <h2>{result === 'P' ? 'あなたの勝ち!' : result === 'C' ? 'CPUの勝ち' : '引き分け'}</h2>
          <p>通算 {wins} 勝</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">列をタップ / 1〜7キーでコマを落とす（あなた＝色付き）</p>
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
  .board { position: relative; width: min(100cqw, calc(100cqh * 7 / 6)); aspect-ratio: 7 / 6; min-width: 0; min-height: 0; }
  .grid {
    width: 100%; height: 100%; display: grid; grid-template: minmax(0, 1fr) / repeat(7, minmax(0, 1fr));
    gap: 2px; padding: var(--s-2); box-sizing: border-box;
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .col {
    display: grid; grid-template-rows: repeat(6, minmax(0, 1fr)); gap: 4px; padding: 2px;
    border: 0; border-radius: var(--r-sm, 12px); background: transparent; cursor: pointer;
  }
  .col:hover { background: var(--surface-2); }
  .disc { border-radius: 50%; background: var(--surface-2); aspect-ratio: 1; width: 100%; place-self: center; }
  .disc.p { background: var(--accent); }
  .disc.c { background: var(--text); }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
