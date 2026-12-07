<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const W = 300, H = 500, KEY = 'dodge-best';

  let canvas, root;
  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);

  const PW = 40, PY = 450;
  let ctx, raf, last, px, t, rocks, spawnIn, keys = {};

  function reset() {
    px = W / 2; t = 0; rocks = []; spawnIn = 0.5; score = 0; over = false;
    cancelAnimationFrame(raf);
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!over) step(dt);
    draw();
    raf = requestAnimationFrame(loop);
  }

  function step(dt) {
    t += dt; score = +t.toFixed(1);
    px += ((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0)) * 320 * dt;
    px = Math.max(PW / 2, Math.min(W - PW / 2, px));
    spawnIn -= dt;
    if (spawnIn <= 0) {
      const s = 20 + Math.random() * 30;
      rocks.push({ x: Math.random() * (W - s), y: -s, s, v: 140 + t * 6 + Math.random() * 60 });
      spawnIn = Math.max(0.2, 0.7 - t * 0.01);
    }
    for (const r of rocks) {
      r.y += r.v * dt;
      if (r.x < px + PW / 2 - 6 && r.x + r.s > px - PW / 2 + 6 && r.y < PY + 14 && r.y + r.s > PY - 14) {
        over = true;
        if (score > best) { best = score; localStorage.setItem(KEY, best); }
      }
    }
    rocks = rocks.filter((r) => r.y < H);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#ff5d8f';
    for (const r of rocks) { ctx.beginPath(); ctx.roundRect(r.x, r.y, r.s, r.s, 8); ctx.fill(); }
    ctx.font = '36px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🚀', px, PY);
  }

  function drag(e) {
    if (over || (e.pointerType === 'mouse' && !e.buttons && e.type !== 'pointermove')) return;
    const b = canvas.getBoundingClientRect();
    px = Math.max(PW / 2, Math.min(W - PW / 2, ((e.clientX - b.left) / b.width) * W));
  }

  function onkeydown(e) {
    if (e.key.startsWith('Arrow')) { keys[e.key] = true; e.preventDefault(); }
    else if (over && e.key === ' ') reset();
  }
  const onkeyup = (e) => (keys[e.key] = false);

  onMount(() => {
    ctx = canvas.getContext('2d');
    reset();
    return () => cancelAnimationFrame(raf);
  });
</script>

<svelte:window {onkeydown} {onkeyup} />

<div class="game" bind:this={root} style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">秒 <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <canvas bind:this={canvas} width="300" height="500" onpointerdown={drag} onpointermove={drag}></canvas>
      {#if over}
        <div class="over">
          <h2>ゲームオーバー</h2>
          <p>生存 {score} 秒</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">指でドラッグ / 矢印キーで左右に移動</p>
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
