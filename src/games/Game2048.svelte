<script>
  let { game } = $props();

  const N = 4, KEY = '2048-best';
  let grid = $state([]);
  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);

  function spawn(g) {
    const empty = [];
    g.forEach((v, i) => !v && empty.push(i));
    if (empty.length) g[empty[(Math.random() * empty.length) | 0]] = Math.random() < 0.9 ? 2 : 4;
  }

  function reset() {
    const g = Array(N * N).fill(0);
    spawn(g); spawn(g);
    grid = g; score = 0; over = false;
  }

  // 1行を左へ詰めて合体。戻り値は [新しい行, 加算スコア]
  function slide(line) {
    const a = line.filter(Boolean), out = [];
    let gain = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === a[i + 1]) { out.push(a[i] * 2); gain += a[i] * 2; i++; }
      else out.push(a[i]);
    }
    while (out.length < N) out.push(0);
    return [out, gain];
  }

  function lines(dx, dy) {
    // 進行方向の先頭から並ぶ index の配列を各ラインごとに返す
    const res = [];
    for (let k = 0; k < N; k++) {
      const l = [];
      for (let j = 0; j < N; j++) {
        const p = dx ? (dx < 0 ? j : N - 1 - j) : k, q = dy ? (dy < 0 ? j : N - 1 - j) : k;
        l.push(dx ? k * N + p : q * N + k);
      }
      res.push(l);
    }
    return res;
  }

  function move(dx, dy) {
    if (over) return;
    const g = grid.slice();
    let gain = 0, moved = false;
    for (const idx of lines(dx, dy)) {
      const [out, s] = slide(idx.map((i) => g[i]));
      gain += s;
      idx.forEach((i, j) => { if (g[i] !== out[j]) moved = true; g[i] = out[j]; });
    }
    if (!moved) return;
    spawn(g);
    grid = g; score += gain;
    if (score > best) { best = score; localStorage.setItem(KEY, best); }
    if (!canMove(g)) over = true;
  }

  function canMove(g) {
    return g.some((v, i) => !v || (i % N < N - 1 && v === g[i + 1]) || (i < N * (N - 1) && v === g[i + N]));
  }

  function onkeydown(e) {
    const m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (m) { move(...m); e.preventDefault(); }
  }

  let t0;
  const ontouchstart = (e) => (t0 = e.touches[0]);
  function ontouchend(e) {
    if (!t0) return;
    const t = e.changedTouches[0], dx = t.clientX - t0.clientX, dy = t.clientY - t0.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    Math.abs(dx) > Math.abs(dy) ? move(Math.sign(dx), 0) : move(0, Math.sign(dy));
  }

  reset();
</script>

<svelte:window {onkeydown} {ontouchstart} {ontouchend} />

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
      {#each grid as v}
        <div class="cell" class:has={v} style="--k:{v ? Math.min(Math.log2(v), 11) : 0}">{v || ''}</div>
      {/each}
      {#if over}
        <div class="over">
          <h2>ゲームオーバー</h2>
          <p>スコア {score}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">スワイプ / 矢印キーでタイルを動かす</p>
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
  .board {
    position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0;
    display: grid; grid-template: repeat(4, minmax(0, 1fr)) / repeat(4, minmax(0, 1fr)); gap: var(--s-2); padding: var(--s-2);
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .cell {
    display: grid; place-items: center; border-radius: var(--r-sm, 8px);
    background: var(--surface-2); font-weight: 900; font-size: clamp(18px, 8cqmin, 40px);
  }
  .cell.has {
    background: color-mix(in srgb, var(--accent) calc(var(--k) * 9%), var(--surface-2));
    color: var(--on-accent);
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
