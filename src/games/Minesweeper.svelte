<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const N = 9, M = 10, KEY = 'minesweeper-best';

  let cells = $state([]);
  let started = $state(false);
  let over = $state(false);
  let won = $state(false);
  let flagMode = $state(false);
  let time = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let timer, t0, pressTimer, longFired = false;

  let flags = $derived(cells.filter((c) => c.f).length);

  function reset() {
    cells = Array.from({ length: N * N }, () => ({ m: false, o: false, f: false, n: 0 }));
    started = over = won = false; time = 0;
    clearInterval(timer);
  }

  const near = (i) => {
    const x = i % N, y = (i / N) | 0, r = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = x + dx, b = y + dy;
      if ((dx || dy) && a >= 0 && b >= 0 && a < N && b < N) r.push(b * N + a);
    }
    return r;
  };

  function start(safe) {
    const ban = new Set([safe, ...near(safe)]);
    let k = 0;
    while (k < M) {
      const i = (Math.random() * N * N) | 0;
      if (!ban.has(i) && !cells[i].m) { cells[i].m = true; k++; }
    }
    cells.forEach((c, i) => (c.n = near(i).filter((j) => cells[j].m).length));
    started = true; t0 = Date.now();
    timer = setInterval(() => (time = Math.floor((Date.now() - t0) / 1000)), 250);
  }

  function open(i) {
    const st = [i];
    while (st.length) {
      const c = cells[st.pop()];
      if (c.o || c.f) continue;
      c.o = true;
      if (!c.n && !c.m) near(cells.indexOf(c)).forEach((j) => st.push(j));
    }
  }

  function finish(win) {
    over = true; won = win;
    clearInterval(timer);
    time = Math.floor((Date.now() - t0) / 1000);
    if (win) {
      cells.forEach((c) => c.m && (c.f = true));
      if (!best || time < best) { best = time; localStorage.setItem(KEY, best); }
    } else cells.forEach((c) => c.m && !c.f && (c.o = true));
  }

  function act(i, flag) {
    if (over) return;
    const c = cells[i];
    if (flag) { if (!c.o) c.f = !c.f; return; }
    if (c.f) return;
    if (c.o) {
      const ns = near(i);
      if (c.n && ns.filter((j) => cells[j].f).length === c.n) {
        ns.forEach((j) => { if (cells[j].m && !cells[j].f) return; open(j); });
        if (ns.some((j) => cells[j].m && !cells[j].f)) return finish(false);
      } else return;
    } else {
      if (!started) start(i);
      if (c.m) { c.o = true; return finish(false); }
      open(i);
    }
    if (cells.every((x) => x.m || x.o)) finish(true);
  }

  function down(i) {
    longFired = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { longFired = true; act(i, true); navigator.vibrate?.(20); }, 400);
  }
  function up(i) {
    clearTimeout(pressTimer);
    if (!longFired) act(i, flagMode);
  }

  onMount(() => { reset(); return () => { clearInterval(timer); clearTimeout(pressTimer); }; });
</script>

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">💣 <b>{M - flags}</b></span>
      <span class="pill">⏱ <b>{time}</b></span>
      <span class="pill">ベスト <b>{best ? best + '秒' : '-'}</b></span>
      <button class="btn btn--icon" class:on={flagMode} onclick={() => (flagMode = !flagMode)} aria-label="フラグモード">🚩</button>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <div class="grid">
        {#each cells as c, i}
          <button class="cell" class:open={c.o} class:boom={c.o && c.m}
            onpointerdown={() => down(i)} onpointerup={() => up(i)}
            onpointerleave={() => clearTimeout(pressTimer)} oncontextmenu={(e) => e.preventDefault()}>
            {#if c.f}🚩{:else if c.o && c.m}💣{:else if c.o && c.n}<span class="n n{c.n}">{c.n}</span>{/if}
          </button>
        {/each}
      </div>
      {#if over}
        <div class="over">
          <h2>{won ? 'クリア！' : 'ゲームオーバー'}</h2>
          <p>タイム {time}秒</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">タップで開く / 長押しか🚩モードでフラグ</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-4);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .score { display: flex; gap: var(--s-2); flex-wrap: wrap; justify-content: flex-end; }
  .score .pill { min-height: 44px; padding: 0 var(--s-3); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .on { background: var(--accent); color: var(--on-accent); }
  .stage { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .board { position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0; }
  .grid {
    width: 100%; height: 100%; display: grid; gap: 2px; padding: 2px;
    grid-template: repeat(9, minmax(0, 1fr)) / repeat(9, minmax(0, 1fr));
    background: var(--surface); border-radius: var(--r-md); box-shadow: 0 0 0 3px var(--line);
  }
  .cell {
    border: 0; padding: 0; border-radius: var(--r-sm, 6px); background: var(--surface-2);
    color: var(--text); font-size: clamp(12px, 5cqw, 28px); display: grid; place-items: center;
    touch-action: none; cursor: pointer;
  }
  .cell.open { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); }
  .cell.boom { background: var(--danger); }
  .n { font-weight: 900; }
  .n1 { color: #7cc4ff; } .n2 { color: #7dffb0; } .n3 { color: #ff7d7d; } .n4 { color: #c9a0ff; }
  .n5, .n6, .n7, .n8 { color: #ffd37d; }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
