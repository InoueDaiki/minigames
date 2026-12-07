<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const W = 400, H = 500, COLS = 8, ROWS = 5, BW = W / COLS, BH = 22, TOP = 50, PW = 70, PY = H - 30, R = 7, KEY = 'breakout-best';

  let canvas, root;
  let score = $state(0);
  let lives = $state(3);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);
  let won = $state(false);

  let bricks, px, ball, raf, ctx, colors, last;

  function reset() {
    bricks = Array.from({ length: ROWS * COLS }, () => true);
    score = 0; lives = 3; over = won = false;
    px = W / 2;
    stick();
  }

  function stick() { ball = { x: px, y: PY - R - 2, vx: 0, vy: 0, on: true }; }

  function launch() {
    if (over || !ball.on) return;
    const a = (Math.random() * 0.8 - 0.4);
    ball.vx = 260 * Math.sin(a); ball.vy = -260 * Math.cos(a); ball.on = false;
  }

  function finish(win) {
    over = true; won = win;
    if (score > best) { best = score; localStorage.setItem(KEY, best); }
  }

  function step(dt) {
    if (over) return;
    if (ball.on) { ball.x = px; return; }
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    if (ball.x < R) { ball.x = R; ball.vx = Math.abs(ball.vx); }
    if (ball.x > W - R) { ball.x = W - R; ball.vx = -Math.abs(ball.vx); }
    if (ball.y < R) { ball.y = R; ball.vy = Math.abs(ball.vy); }
    if (ball.vy > 0 && ball.y + R >= PY && ball.y < PY + 10 && Math.abs(ball.x - px) < PW / 2 + R) {
      const k = (ball.x - px) / (PW / 2), sp = Math.min(Math.hypot(ball.vx, ball.vy) * 1.02, 420);
      const a = k * 1.0;
      ball.vx = sp * Math.sin(a); ball.vy = -sp * Math.cos(a); ball.y = PY - R;
    }
    const c = Math.floor(ball.x / BW), r = Math.floor((ball.y - TOP) / BH);
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS && bricks[r * COLS + c]) {
      bricks[r * COLS + c] = false; score += 10; ball.vy = -ball.vy;
      if (!bricks.some(Boolean)) return finish(true);
    }
    if (ball.y > H + R) {
      if (--lives <= 0) return finish(false);
      stick();
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    bricks.forEach((b, i) => {
      if (!b) return;
      ctx.fillStyle = `hsl(${(i / COLS | 0) * 50 + 160} 85% 65%)`;
      ctx.beginPath(); ctx.roundRect((i % COLS) * BW + 2, TOP + (i / COLS | 0) * BH + 2, BW - 4, BH - 4, 5); ctx.fill();
    });
    ctx.fillStyle = colors.accent;
    ctx.beginPath(); ctx.roundRect(px - PW / 2, PY, PW, 12, 6); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, 7); ctx.fill();
  }

  function loop(t) {
    const dt = Math.min((t - (last || t)) / 1000, 0.03);
    last = t;
    step(dt); draw();
    raf = requestAnimationFrame(loop);
  }

  function move(x) {
    const rc = canvas.getBoundingClientRect();
    px = Math.max(PW / 2, Math.min(W - PW / 2, ((x - rc.left) / rc.width) * W));
  }

  const onpointermove = (e) => move(e.clientX);
  function onpointerdown(e) { move(e.clientX); launch(); }
  function onkeydown(e) {
    if (e.key === 'ArrowLeft') px = Math.max(PW / 2, px - 30);
    else if (e.key === 'ArrowRight') px = Math.min(W - PW / 2, px + 30);
    else if (e.key === ' ') over ? reset() : launch();
    else return;
    e.preventDefault();
  }

  onMount(() => {
    ctx = canvas.getContext('2d');
    colors = { accent: getComputedStyle(root).getPropertyValue('--accent').trim() };
    reset();
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
</script>

<svelte:window {onkeydown} />

<div class="game" bind:this={root} style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">❤️ <b>{lives}</b></span>
      <span class="pill">スコア <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <canvas bind:this={canvas} width={W} height={H} {onpointermove} {onpointerdown}></canvas>
      {#if over}
        <div class="over">
          <h2>{won ? 'クリア！' : 'ゲームオーバー'}</h2>
          <p>スコア {score}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">ドラッグでパドル移動 / タップで発射</p>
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
  .board { position: relative; width: min(100cqw, 80cqh); aspect-ratio: 4 / 5; min-width: 0; min-height: 0; }
</style>
