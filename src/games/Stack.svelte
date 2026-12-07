<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const W = 300, H = 500, KEY = 'stack-best';

  let canvas, root;
  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);

  const BH = 24;
  let ctx, colors, raf, last, tower, cur, cam;

  function spawn() {
    const w = tower.at(-1).w, left = tower.length % 2 === 0;
    cur = { x: left ? -w : W, w, dir: left ? 1 : -1, v: 120 + tower.length * 5 };
  }

  function reset() {
    tower = [{ x: 75, w: 150 }];
    cam = 0; score = 0; over = false;
    spawn();
    cancelAnimationFrame(raf);
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  function drop() {
    if (over) return;
    const p = tower.at(-1);
    let x = cur.x, w = cur.w;
    if (Math.abs(x - p.x) < 4) x = p.x;
    else {
      const l = Math.max(x, p.x), r = Math.min(x + w, p.x + p.w);
      x = l; w = r - l;
    }
    if (w <= 0) {
      over = true;
      if (score > best) { best = score; localStorage.setItem(KEY, best); }
      return;
    }
    tower.push({ x, w });
    score = tower.length - 1;
    spawn();
  }

  function loop(t) {
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    if (!over) {
      cur.x += cur.dir * cur.v * dt;
      if (cur.x < -cur.w) cur.dir = 1;
      if (cur.x > W) cur.dir = -1;
    }
    const target = Math.max(0, (tower.length + 1) * BH - 330);
    cam += (target - cam) * Math.min(1, dt * 6);
    draw();
    raf = requestAnimationFrame(loop);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const block = (b, i) => {
      ctx.fillStyle = `hsl(${(i * 14 + 190) % 360} 80% 68%)`;
      ctx.beginPath(); ctx.roundRect(b.x, H - 20 - (i + 1) * BH + cam, b.w, BH - 2, 4); ctx.fill();
    };
    tower.forEach(block);
    if (!over) block(cur, tower.length);
  }

  function onkeydown(e) {
    if (e.key === ' ') { e.preventDefault(); over ? reset() : drop(); }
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
      <span class="pill">高さ <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <canvas bind:this={canvas} width="300" height="500" onpointerdown={drop}></canvas>
      {#if over}
        <div class="over">
          <h2>ゲームオーバー</h2>
          <p>高さ {score}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">タップでブロックを止める / スペースキーでも可</p>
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
