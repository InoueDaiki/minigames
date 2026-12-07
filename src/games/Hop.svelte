<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const W = 300, H = 500, KEY = 'hop-best';

  let canvas, root;
  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);

  const BX = 80, R = 12, GAP = 140, SP = 130, SPACE = 190, PW = 50;
  let ctx, raf, last, y, vy, pipes, started, dist;

  function reset() {
    y = H / 2; vy = 0; pipes = []; dist = SPACE; started = false;
    score = 0; over = false;
    cancelAnimationFrame(raf);
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  function flap() {
    if (over) return;
    started = true; vy = -330;
  }

  function die() {
    over = true;
    if (score > best) { best = score; localStorage.setItem(KEY, best); }
  }

  function step(dt) {
    vy += 1100 * dt; y += vy * dt;
    dist += SP * dt;
    if (dist >= SPACE) { dist = 0; pipes.push({ x: W, gy: 110 + Math.random() * (H - 220), ok: false }); }
    for (const p of pipes) {
      p.x -= SP * dt;
      if (!p.ok && p.x + PW < BX - R) { p.ok = true; score++; }
      if (BX + R > p.x && BX - R < p.x + PW && Math.abs(y - p.gy) > GAP / 2 - R + 2) return die();
    }
    pipes = pipes.filter((p) => p.x > -PW);
    if (y < R || y > H - R) die();
  }

  function loop(t) {
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    if (!over && started) step(dt);
    else if (!over) y = H / 2 + Math.sin(t / 200) * 8;
    draw();
    raf = requestAnimationFrame(loop);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#7bd88f';
    for (const p of pipes) {
      ctx.beginPath(); ctx.roundRect(p.x, -10, PW, p.gy - GAP / 2 + 10, 6); ctx.fill();
      ctx.beginPath(); ctx.roundRect(p.x, p.gy + GAP / 2, PW, H, 6); ctx.fill();
    }
    ctx.save();
    ctx.translate(BX, y); ctx.rotate(Math.max(-0.5, Math.min(1, vy / 500)));
    ctx.font = '28px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🐥', 0, 0);
    ctx.restore();
  }

  function onkeydown(e) {
    if (e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); over ? reset() : flap(); }
  }

  onMount(() => {
    ctx = canvas.getContext('2d');
    reset();
    return () => cancelAnimationFrame(raf);
  });
</script>

<svelte:window {onkeydown} />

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
      <canvas bind:this={canvas} width="300" height="500" onpointerdown={flap}></canvas>
      {#if over}
        <div class="over">
          <h2>ゲームオーバー</h2>
          <p>スコア {score}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">タップで羽ばたく / スペースキーでも可</p>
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
  .board { position: relative; height: min(100cqh, 100cqw * 5 / 3); aspect-ratio: 3 / 5; min-width: 0; min-height: 0; }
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
