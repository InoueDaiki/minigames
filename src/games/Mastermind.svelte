<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'mastermind-best', LEN = 4, MAX = 10;
  const COLORS = ['#ff5d8f', '#ffd23f', '#5ee6a8', '#7cc4ff', '#b48cff', '#ff9a4d'];

  let secret = $state([]);
  let guesses = $state([]); // { code, hit, blow }
  let cur = $state([]);
  let state = $state('play'); // play | win | lose
  let best = $state(+localStorage.getItem(KEY) || 0);

  function reset() {
    secret = Array.from({ length: LEN }, () => (Math.random() * COLORS.length) | 0);
    guesses = []; cur = []; state = 'play';
  }

  function pick(c) { if (state === 'play' && cur.length < LEN) cur = [...cur, c]; }
  function undo() { cur = cur.slice(0, -1); }

  function submit() {
    if (state !== 'play' || cur.length < LEN) return;
    const hit = cur.filter((c, i) => c === secret[i]).length;
    let common = 0;
    for (let c = 0; c < COLORS.length; c++) common += Math.min(cur.filter((x) => x === c).length, secret.filter((x) => x === c).length);
    guesses = [...guesses, { code: cur, hit, blow: common - hit }];
    cur = [];
    if (hit === LEN) {
      state = 'win';
      if (!best || guesses.length < best) { best = guesses.length; localStorage.setItem(KEY, best); }
    } else if (guesses.length >= MAX) state = 'lose';
  }

  function onkeydown(e) {
    if (e.key >= '1' && e.key <= '6') pick(+e.key - 1);
    else if (e.key === 'Backspace') undo();
    else if (e.key === 'Enter') state === 'play' ? submit() : reset();
  }

  onMount(reset);
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">回数 <b>{guesses.length}/{MAX}</b></span>
      <span class="pill">ベスト <b>{best ? best + '回' : '-'}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      {#each Array(MAX) as _, r}
        {@const g = guesses[r]}
        <div class="row" class:now={r === guesses.length && state === 'play'}>
          <div class="code">
            {#each Array(LEN) as _, i}
              {@const c = g ? g.code[i] : r === guesses.length ? cur[i] : undefined}
              <span class="peg" style:background={c === undefined ? '' : COLORS[c]}></span>
            {/each}
          </div>
          <div class="fb">
            {#each Array(LEN) as _, i}
              <span class="dot" class:hit={g && i < g.hit} class:blow={g && i >= g.hit && i < g.hit + g.blow}></span>
            {/each}
          </div>
        </div>
      {/each}
      {#if state !== 'play'}
        <div class="over">
          <h2>{state === 'win' ? `${guesses.length}回でクリア！` : 'ざんねん…'}</h2>
          <div class="code">{#each secret as c}<span class="peg" style:background={COLORS[c]}></span>{/each}</div>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
    <div class="pal">
      {#each COLORS as c, i}<button class="peg pick" style:background={c} onclick={() => pick(i)} aria-label="色{i + 1}"></button>{/each}
      <button class="btn btn--icon" onclick={undo} aria-label="消す">⌫</button>
      <button class="btn" onclick={submit} disabled={cur.length < LEN}>決定</button>
    </div>
  </div>
  <p class="hint">4色を当てよう　● 位置も色も正解　○ 色だけ正解</p>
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
  .stage { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; gap: var(--s-3); }
  .board {
    position: relative; flex: 1; min-height: 0; width: 100%; max-width: 360px;
    display: flex; flex-direction: column; gap: var(--s-1); justify-content: space-between;
    background: var(--surface); border-radius: var(--r-md); padding: var(--s-2) var(--s-3);
    box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .row { display: flex; align-items: center; justify-content: space-between; padding: 2px var(--s-2); border-radius: var(--r-sm); }
  .row.now { background: var(--surface-2); outline: 2px solid var(--accent); }
  .code { display: flex; gap: var(--s-2); }
  .peg { width: clamp(20px, 4.5dvh, 34px); aspect-ratio: 1; border-radius: 50%; background: var(--bg-deep); border: 0; padding: 0; }
  .fb { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--line); box-sizing: border-box; }
  .dot.hit { background: var(--text); border-color: var(--text); }
  .dot.blow { border-color: var(--text); }
  .pal { display: flex; flex-wrap: wrap; gap: var(--s-2); justify-content: center; align-items: center; }
  .pick { width: 44px; cursor: pointer; box-shadow: var(--lift); }
  .pick:active { transform: translateY(3px); }
  button:disabled { opacity: .4; }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .85); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
