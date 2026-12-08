<script>
  let { game } = $props();

  const KEY = 'hanoi-best';
  const LV = [3, 4, 5, 6];

  let n = $state(4);
  let pegs = $state([[], [], []]);
  let sel = $state(-1);
  let moves = $state(0);
  let won = $state(false);
  let bests = $state(JSON.parse(localStorage.getItem(KEY) || '{}'));
  let best = $derived(bests[n] || 0);
  const minMoves = $derived(2 ** n - 1);

  function reset(k = n) {
    n = k;
    pegs = [Array.from({ length: k }, (_, i) => k - i), [], []];
    sel = -1; moves = 0; won = false;
  }
  reset(4);

  function tap(p) {
    if (won) return;
    if (sel < 0) { if (pegs[p].length) sel = p; return; }
    if (sel === p) { sel = -1; return; }
    const d = pegs[sel].at(-1), top = pegs[p].at(-1);
    if (top && top < d) { sel = pegs[p].length ? p : -1; return; } // 置けない: 選び直し
    pegs[p].push(pegs[sel].pop());
    sel = -1; moves++;
    if (pegs[2].length === n) {
      won = true;
      if (!bests[n] || moves < bests[n]) {
        bests = { ...bests, [n]: moves };
        localStorage.setItem(KEY, JSON.stringify(bests));
      }
    }
  }

  function onkeydown(e) {
    const p = { '1': 0, '2': 1, '3': 2 }[e.key];
    if (p !== undefined) tap(p);
    else if (won && e.key === ' ') reset();
  }
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">手数 <b>{moves}</b></span>
      <span class="pill">ベスト <b>{best || '-'}</b></span>
    </div>
  </div>
  <div class="lv">
    {#each LV as k}
      <button class="pill" class:on={k === n} onclick={() => reset(k)}>{k}枚</button>
    {/each}
  </div>
  <div class="stage">
    {#each pegs as peg, p}
      <button class="peg" class:sel={sel === p} onclick={() => tap(p)} aria-label="柱{p + 1}">
        <span class="rod"></span>
        <span class="stack">
          {#each peg as d, i}
            <span class="disk" class:lift={sel === p && i === peg.length - 1}
              style="width:{20 + (d / n) * 70}%; --h:{(d / n) * 300}"></span>
          {/each}
        </span>
      </button>
    {/each}
    {#if won}
      <div class="over">
        <h2>クリア！</h2>
        <p>{moves} 手（最少 {minMoves} 手）</p>
        <button class="btn" onclick={() => reset()}>もう一度</button>
      </div>
    {/if}
  </div>
  <p class="hint">柱をタップして円盤を移動。小さい円盤の上にだけ置ける</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-4);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .lv { display: flex; justify-content: center; gap: var(--s-2); }
  .lv .pill { border: 0; cursor: pointer; color: inherit; min-height: 36px; padding: 0 var(--s-4); }
  .lv .pill.on { background: var(--accent); color: var(--on-accent); }
  .stage {
    position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--s-2); padding: var(--s-3);
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .peg {
    position: relative; display: flex; flex-direction: column; justify-content: flex-end; align-items: center;
    border: 0; border-radius: var(--r-sm); background: transparent; color: inherit; cursor: pointer;
    padding: 0 0 var(--s-2); border-bottom: 6px solid var(--line);
  }
  .peg.sel { background: var(--surface-2); }
  .rod { position: absolute; bottom: 0; top: 10%; width: 10px; background: var(--line); border-radius: 6px; }
  .stack { position: relative; width: 100%; display: flex; flex-direction: column-reverse; align-items: center; gap: 3px; }
  .disk {
    height: clamp(18px, 5dvh, 34px); border-radius: var(--r-sm);
    background: hsl(calc(var(--h) + 160) 80% 70%); box-shadow: 0 2px 0 var(--bg-deep);
    transition: transform .12s;
  }
  .disk.lift { transform: translateY(-14px); outline: 3px solid var(--text); }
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
