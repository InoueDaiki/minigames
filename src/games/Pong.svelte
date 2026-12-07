<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const W = 400, H = 500, PW = 80, PH = 12, R = 8, WIN = 7, KEY = 'pong-best';
  const stored = localStorage.getItem(KEY);

  let canvas, root;
  let me = $state(0);
  let cpu = $state(0);
  let best = $state(stored === null ? null : +stored);
  let over = $state(false);

  let px, cx, ball, raf, ctx, colors, last, wait;

  function reset() { me = cpu = 0; over = false; px = cx = W / 2; serve(1); }

  function serve(dir) {
    const a = Math.random() * 0.8 - 0.4;
    ball = { x: W / 2, y: H / 2, vx: 240 * Math.sin(a), vy: 240 * Math.cos(a) * dir };
    wait = 0.8;
  }

  function score(who) {
    who ? me++ : cpu++;
    if (me >= WIN || cpu >= WIN) {
      over = true;
      const d = me - cpu;
      if (best === null || d > best) { best = d; localStorage.setItem(KEY, d); }
    } else serve(who ? -1 : 1);
  }

  function step(dt) {
    if (over) return;
    const v = 190 * dt;
    cx += Math.max(-v, Math.min(v, ball.x - cx));
    cx = Math.max(PW / 2, Math.min(W - PW / 2, cx));
    if (wait > 0) { wait -= dt; return; }
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    if (ball.x < R) { ball.x = R; ball.vx = Math.abs(ball.vx); }
    if (ball.x > W - R) { ball.x = W - R; ball.vx = -Math.abs(ball.vx); }
    const hit = (x, y, d) => {
      if (Math.sign(ball.vy) !== d || Math.abs(ball.y - y) > R + PH / 2 || Math.abs(ball.x - x) > PW / 2 + R) return;
      const sp = Math.min(Math.hypot(ball.vx, ball.vy) * 1.05, 520), a = ((ball.x - x) / (PW / 2)) * 0.9;
      ball.vx = sp * Math.sin(a); ball.vy = -d * sp * Math.cos(a);
    };
    hit(px, H - 30, 1); hit(cx, 30, -1);
    if (ball.y > H + R) score(0);
    else if (ball.y < -R) score(1);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = colors.line;
    for (let x = 0; x < W; x += 30) ctx.fillRect(x + 5, H / 2 - 2, 16, 4);
    ctx.fillStyle = colors.text;
    ctx.beginPath(); ctx.roundRect(cx - PW / 2, 24, PW, PH, 6); ctx.fill();
    ctx.fillStyle = colors.accent;
    ctx.beginPath(); ctx.roundRect(px - PW / 2, H - 36, PW, PH, 6); ctx.fill();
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
  const onpointerdown = (e) => move(e.clientX);
  function onkeydown(e) {
    if (e.key === 'ArrowLeft') px = Math.max(PW / 2, px - 30);
    else if (e.key === 'ArrowRight') px = Math.min(W - PW / 2, px + 30);
    else if (e.key === ' ' && over) reset();
    else return;
    e.preventDefault();
  }

  onMount(() => {
    ctx = canvas.getContext('2d');
    const css = getComputedStyle(root);
    colors = { accent: css.getPropertyValue('--accent').trim(), line: css.getPropertyValue('--line').trim(), text: css.getPropertyValue('--text-dim').trim() };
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
      <span class="pill">あなた <b>{me}</b> - <b>{cpu}</b> CPU</span>
      <span class="pill">ベスト差 <b>{best === null ? '-' : best > 0 ? '+' + best : best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <canvas bind:this={canvas} width={W} height={H} {onpointermove} {onpointerdown}></canvas>
      {#if over}
        <div class="over">
          <h2>{me > cpu ? '勝利！' : '敗北…'}</h2>
          <p>{me} - {cpu}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">ドラッグでパドル移動 / 先に{WIN}点で勝ち</p>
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
