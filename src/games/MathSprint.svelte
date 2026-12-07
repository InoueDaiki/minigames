<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'math-sprint-best', TIME = 60;

  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);
  let left = $state(TIME);
  let q = $state({ text: '', opts: [], ans: 0 });
  let flash = $state(null); // { i, ok }
  let timer, lock = false;

  const rnd = (a, b) => a + ((Math.random() * (b - a + 1)) | 0);

  function make() {
    const lv = Math.min(5, score / 5 | 0); // 5問正解ごとに難化
    const hi = 9 + lv * 8;
    let a = rnd(2, hi), b = rnd(2, hi), text, ans;
    const op = lv === 0 ? rnd(0, 1) : rnd(0, lv >= 2 ? 2 : 1);
    if (op === 0) { text = `${a} + ${b}`; ans = a + b; }
    else if (op === 1) { if (b > a) [a, b] = [b, a]; text = `${a} − ${b}`; ans = a - b; }
    else { a = rnd(2, 5 + lv * 2); b = rnd(2, 9); text = `${a} × ${b}`; ans = a * b; }
    const set = new Set([ans]);
    while (set.size < 4) {
      const d = rnd(1, 3 + lv) * (Math.random() < .5 ? -1 : 1);
      if (ans + d >= 0) set.add(ans + d);
    }
    q = { text, ans, opts: [...set].sort(() => Math.random() - .5) };
  }

  function end() {
    clearInterval(timer); over = true;
    if (score > best) { best = score; localStorage.setItem(KEY, best); }
  }

  function reset() {
    clearInterval(timer);
    score = 0; left = TIME; over = false; flash = null; lock = false;
    make();
    timer = setInterval(() => { if (--left <= 0) end(); }, 1000);
  }

  function pick(i) {
    if (over || lock) return;
    const ok = q.opts[i] === q.ans;
    if (ok) score++; else left = Math.max(0, left - 3);
    if (left <= 0) return end();
    flash = { i, ok }; lock = true;
    setTimeout(() => { if (over) return; flash = null; lock = false; make(); }, 150);
  }

  function onkeydown(e) {
    if (over) { if (e.key === ' ') reset(); return; }
    const i = +e.key - 1;
    if (i >= 0 && i < 4) pick(i);
  }

  onMount(() => { reset(); return () => clearInterval(timer); });
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">⏱ <b>{left}</b></span>
      <span class="pill">正解 <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="bar"><i style="width:{(left / TIME) * 100}%"></i></div>
    <div class="q">{q.text} = ?</div>
    <div class="opts">
      {#each q.opts as o, i}
        <button class="opt" class:ok={flash?.i === i && flash.ok} class:ng={flash?.i === i && !flash.ok}
          onclick={() => pick(i)}>{o}</button>
      {/each}
    </div>
    {#if over}
      <div class="over">
        <h2>タイムアップ</h2>
        <p>正解 {score} 問</p>
        <button class="btn" onclick={reset}>もう一度</button>
      </div>
    {/if}
  </div>
  <p class="hint">答えをタップ（キー 1〜4）。不正解は -3 秒</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-4);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .stage {
    position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; gap: var(--s-4);
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
    padding: var(--s-4);
  }
  .bar { height: 10px; background: var(--surface-2); border-radius: var(--r-pill); overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--accent); transition: width 1s linear; }
  .q { flex: 1; display: grid; place-items: center; font-size: 3rem; font-weight: 900; }
  .opts { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-3); }
  .opt {
    font-size: var(--fs-xl); font-weight: 900; padding: var(--s-5) 0; border: 0; cursor: pointer;
    border-radius: var(--r-md); background: var(--surface-2); color: inherit;
    box-shadow: var(--lift), 0 0 0 2px var(--line);
  }
  .opt:active { transform: translateY(4px); }
  .opt.ok { background: var(--accent); color: var(--on-accent); }
  .opt.ng { background: var(--danger); color: var(--on-accent); }
  .score { display: flex; gap: var(--s-2); }
  .score .pill { min-height: 44px; padding: 0 var(--s-4); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md); z-index: 2;
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
