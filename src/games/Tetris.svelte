<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const COLS = 10, ROWS = 20, S = 24, KEY = 'tetris-best';
  const SHAPES = [
    [[1, 1, 1, 1]], [[1, 1], [1, 1]], [[0, 1, 0], [1, 1, 1]], [[0, 1, 1], [1, 1, 0]],
    [[1, 1, 0], [0, 1, 1]], [[1, 0, 0], [1, 1, 1]], [[0, 0, 1], [1, 1, 1]],
  ];
  const HUES = [190, 50, 280, 130, 0, 220, 30];

  let canvas;
  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);

  let grid, cur, timer, ctx, lines;

  const spawn = () => {
    const i = (Math.random() * 7) | 0;
    cur = { m: SHAPES[i], c: i + 1, x: ((COLS - SHAPES[i][0].length) / 2) | 0, y: 0 };
    if (!fits(cur.m, cur.x, cur.y)) end();
  };

  function fits(m, x, y) {
    return m.every((row, j) => row.every((v, i) => !v || (x + i >= 0 && x + i < COLS && y + j < ROWS && !grid[y + j]?.[x + i])));
  }

  function reset() {
    grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    score = 0; lines = 0; over = false;
    spawn(); schedule(); draw();
  }

  function schedule() {
    clearInterval(timer);
    timer = setInterval(() => down(), Math.max(120, 600 - lines * 25));
  }

  function end() {
    over = true; clearInterval(timer);
    if (score > best) { best = score; localStorage.setItem(KEY, best); }
  }

  function lock() {
    cur.m.forEach((row, j) => row.forEach((v, i) => v && (grid[cur.y + j][cur.x + i] = cur.c)));
    const kept = grid.filter((r) => r.some((v) => !v)), n = ROWS - kept.length;
    if (n) {
      grid = [...Array.from({ length: n }, () => Array(COLS).fill(0)), ...kept];
      score += [0, 100, 300, 500, 800][n]; lines += n; schedule();
    }
    spawn();
  }

  function down() {
    if (over) return;
    if (fits(cur.m, cur.x, cur.y + 1)) cur.y++; else lock();
    draw();
  }

  function shift(dx) { if (!over && fits(cur.m, cur.x + dx, cur.y)) { cur.x += dx; draw(); } }

  function rotate() {
    if (over) return;
    const m = cur.m[0].map((_, i) => cur.m.map((r) => r[i]).reverse());
    for (const k of [0, -1, 1, -2, 2]) if (fits(m, cur.x + k, cur.y)) { cur.m = m; cur.x += k; break; }
    draw();
  }

  function drop() {
    if (over) return;
    while (fits(cur.m, cur.x, cur.y + 1)) cur.y++;
    lock(); draw();
  }

  function cell(x, y, c, a = 1) {
    ctx.fillStyle = `hsl(${HUES[c - 1]} 85% 65% / ${a})`;
    ctx.beginPath(); ctx.roundRect(x * S + 1, y * S + 1, S - 2, S - 2, 4); ctx.fill();
  }

  function draw() {
    ctx.clearRect(0, 0, COLS * S, ROWS * S);
    grid.forEach((r, y) => r.forEach((c, x) => c && cell(x, y, c)));
    if (over) return;
    let gy = cur.y;
    while (fits(cur.m, cur.x, gy + 1)) gy++;
    cur.m.forEach((r, j) => r.forEach((v, i) => v && cell(cur.x + i, gy + j, cur.c, 0.25)));
    cur.m.forEach((r, j) => r.forEach((v, i) => v && cell(cur.x + i, cur.y + j, cur.c)));
  }

  function onkeydown(e) {
    const f = { ArrowLeft: () => shift(-1), ArrowRight: () => shift(1), ArrowDown: down, ArrowUp: rotate, ' ': () => (over ? reset() : drop()) }[e.key];
    if (f) { f(); e.preventDefault(); }
  }

  // タップ=回転 / 横ドラッグ=移動 / 下スワイプ=落下
  let p0, accX;
  function onpointerdown(e) { p0 = { x: e.clientX, y: e.clientY, t: Date.now() }; accX = 0; canvas.setPointerCapture(e.pointerId); }
  function onpointermove(e) {
    if (!p0) return;
    const cs = canvas.getBoundingClientRect().width / COLS, dx = e.clientX - p0.x - accX;
    if (Math.abs(dx) >= cs) { const n = Math.trunc(dx / cs); for (let k = 0; k < Math.abs(n); k++) shift(Math.sign(n)); accX += n * cs; }
  }
  function onpointerup(e) {
    if (!p0) return;
    const dx = e.clientX - p0.x, dy = e.clientY - p0.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && Date.now() - p0.t < 300) rotate();
    else if (dy > 60 && dy > Math.abs(dx) * 1.5) drop();
    p0 = null;
  }

  onMount(() => {
    ctx = canvas.getContext('2d');
    reset();
    return () => clearInterval(timer);
  });
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">スコア <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <canvas bind:this={canvas} width={COLS * S} height={ROWS * S} {onpointerdown} {onpointermove} {onpointerup}></canvas>
      {#if over}
        <div class="over">
          <h2>ゲームオーバー</h2>
          <p>スコア {score}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <div class="pad">
    <button class="btn" aria-label="左" onclick={() => shift(-1)}>←</button>
    <button class="btn" aria-label="回転" onclick={rotate}>⟳</button>
    <button class="btn" aria-label="下" onclick={down}>↓</button>
    <button class="btn" aria-label="右" onclick={() => shift(1)}>→</button>
  </div>
  <p class="hint">ボタン / タップで回転・ドラッグで移動・下スワイプで落下</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-3);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .score { display: flex; gap: var(--s-2); }
  .score .pill { min-height: 44px; padding: 0 var(--s-4); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .stage { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .board { position: relative; width: min(100cqw, 50cqh); aspect-ratio: 1 / 2; min-width: 0; min-height: 0; }
  canvas {
    width: 100%; height: 100%; display: block;
    background: var(--surface); border-radius: var(--r-md);
    box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .pad { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s-2); }
  .pad .btn { min-height: 52px; font-size: var(--fs-lg); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
