<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const N = 20, C = 400 / N, STEP_MS = 120, KEY = 'snake-best';

  let canvas, root;
  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);

  let snake, dir, next, food, timer, ctx, colors;

  function reset() {
    snake = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }];
    dir = next = { x: 1, y: 0 };
    score = 0; over = false;
    place();
    clearInterval(timer);
    timer = setInterval(tick, STEP_MS);
    draw();
  }

  function place() {
    do { food = { x: (Math.random() * N) | 0, y: (Math.random() * N) | 0 }; }
    while (snake.some((p) => p.x === food.x && p.y === food.y));
  }

  function tick() {
    dir = next;
    const h = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (h.x < 0 || h.y < 0 || h.x >= N || h.y >= N || snake.some((p) => p.x === h.x && p.y === h.y)) {
      over = true;
      clearInterval(timer);
      if (score > best) { best = score; localStorage.setItem(KEY, best); }
      return draw();
    }
    snake.unshift(h);
    if (h.x === food.x && h.y === food.y) { score++; place(); } else snake.pop();
    draw();
  }

  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }

  function draw() {
    ctx.clearRect(0, 0, 400, 400);
    ctx.fillStyle = colors.checker;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if ((i + j) % 2 === 0) ctx.fillRect(i * C, j * C, C, C);
    ctx.fillStyle = colors.food;
    ctx.beginPath(); ctx.arc(food.x * C + C / 2, food.y * C + C / 2, C / 2 - 3, 0, 7); ctx.fill();
    snake.forEach((p, i) => {
      ctx.fillStyle = i ? colors.snake : '#fff';
      roundRect(p.x * C + 1, p.y * C + 1, C - 2, C - 2, i ? 6 : 8);
    });
  }

  function turn(x, y) { if (x !== -dir.x || y !== -dir.y) next = { x, y }; }

  function onkeydown(e) {
    const m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (m) { turn(...m); e.preventDefault(); }
    else if (over && e.key === ' ') reset();
  }

  let t0;
  const ontouchstart = (e) => (t0 = e.touches[0]);
  function ontouchend(e) {
    const t = e.changedTouches[0], dx = t.clientX - t0.clientX, dy = t.clientY - t0.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    Math.abs(dx) > Math.abs(dy) ? turn(Math.sign(dx), 0) : turn(0, Math.sign(dy));
  }

  onMount(() => {
    ctx = canvas.getContext('2d');
    const css = getComputedStyle(root);
    colors = {
      checker: css.getPropertyValue('--surface-2').trim(),
      food: css.getPropertyValue('--food').trim(),
      snake: css.getPropertyValue('--accent').trim(),
    };
    reset();
    return () => clearInterval(timer);
  });
</script>

<svelte:window {onkeydown} {ontouchstart} {ontouchend} />

<div class="game" bind:this={root} style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">スコア <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <canvas bind:this={canvas} width="400" height="400"></canvas>
      {#if over}
        <div class="over">
          <h2>ゲームオーバー</h2>
          <p>スコア {score}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">スワイプ / 矢印キーで操作</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b; --food: #ff5d8f;
    display: flex; flex-direction: column; gap: var(--s-4);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .score { display: flex; gap: var(--s-2); }
  .score .pill { min-height: 44px; padding: 0 var(--s-4); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .stage { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .board { position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0; }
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
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
