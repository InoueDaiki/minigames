<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'tic-tac-toe-best', SKEY = 'tic-tac-toe-stats';
  const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

  let stats = $state(JSON.parse(localStorage.getItem(SKEY) || '{"w":0,"d":0,"l":0}'));
  let best = $state(+localStorage.getItem(KEY) || 0);
  let board = $state(Array(9).fill(''));
  let result = $state(''); // '', 'X'(勝ち), 'O'(負け), 'D'(引き分け)
  let winLine = $state([]);
  let round = 0, timer;

  function winner(b) {
    for (const l of LINES) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return l;
    return null;
  }

  // ミニマックス: O視点 (+10 O勝ち / -10 X勝ち)
  function minimax(b, turn, depth) {
    const w = winner(b);
    if (w) return b[w[0]] === 'O' ? 10 - depth : depth - 10;
    if (b.every(Boolean)) return 0;
    let bestV = turn === 'O' ? -99 : 99;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = turn;
      const v = minimax(b, turn === 'O' ? 'X' : 'O', depth + 1);
      b[i] = '';
      bestV = turn === 'O' ? Math.max(bestV, v) : Math.min(bestV, v);
    }
    return bestV;
  }

  function cpuMove() {
    const b = [...board];
    let bi = -1, bv = -99;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = 'O';
      const v = minimax(b, 'X', 1);
      b[i] = '';
      if (v > bv) { bv = v; bi = i; }
    }
    board[bi] = 'O';
    check();
  }

  function check() {
    const w = winner(board);
    if (w) { winLine = w; finish(board[w[0]]); }
    else if (board.every(Boolean)) finish('D');
  }

  function finish(r) {
    result = r;
    if (r === 'X') stats.w++; else if (r === 'O') stats.l++; else stats.d++;
    localStorage.setItem(SKEY, JSON.stringify(stats));
    if (stats.w > best) { best = stats.w; localStorage.setItem(KEY, best); }
  }

  function play(i) {
    if (board[i] || result || timer) return;
    board[i] = 'X';
    check();
    if (!result) timer = setTimeout(() => { timer = 0; cpuMove(); }, 300);
  }

  function reset() {
    clearTimeout(timer); timer = 0;
    board = Array(9).fill(''); result = ''; winLine = [];
    // 先攻を交互に
    if (round++ % 2 === 1) timer = setTimeout(() => { timer = 0; cpuMove(); }, 300);
  }

  function onkeydown(e) {
    if (e.key >= '1' && e.key <= '9') play(+e.key - 1);
    else if (result && e.key === ' ') reset();
  }

  onMount(() => { reset(); return () => clearTimeout(timer); });
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">勝 <b>{stats.w}</b></span>
      <span class="pill">分 <b>{stats.d}</b></span>
      <span class="pill">負 <b>{stats.l}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <div class="grid">
        {#each board as c, i}
          <button class="cell" class:x={c === 'X'} class:o={c === 'O'} class:win={winLine.includes(i)}
            onclick={() => play(i)} aria-label="マス {i + 1}">{c === 'X' ? '✕' : c === 'O' ? '◯' : ''}</button>
        {/each}
      </div>
      {#if result}
        <div class="over">
          <h2>{result === 'X' ? 'あなたの勝ち!' : result === 'O' ? 'CPUの勝ち' : '引き分け'}</h2>
          <p>通算 {stats.w}勝 {stats.d}分 {stats.l}敗</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">マスをタップ（あなた ✕ / CPU ◯・先攻は交互）</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-4);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .score { display: flex; gap: var(--s-2); }
  .score .pill { min-height: 44px; padding: 0 var(--s-3); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .stage { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .board { position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0; }
  .grid {
    width: 100%; height: 100%; display: grid; grid-template: repeat(3, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr));
    gap: var(--s-2); padding: var(--s-2); box-sizing: border-box;
    background: var(--surface); border-radius: var(--r-md); box-shadow: 0 0 0 3px var(--line);
  }
  .cell {
    border: 0; border-radius: var(--r-sm, 12px); background: var(--surface-2); color: var(--text-dim);
    font-size: 15cqmin; font-weight: 900; cursor: pointer; padding: 0;
  }
  .cell.x { color: var(--accent); }
  .cell.o { color: var(--text); }
  .cell.win { box-shadow: inset 0 0 0 3px var(--accent); }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
