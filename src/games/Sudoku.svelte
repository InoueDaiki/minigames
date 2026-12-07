<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const SAVE = 'sudoku-save', BEST = 'sudoku-best';
  const LEVELS = [
    { id: 'easy', label: 'かんたん', holes: 36 },
    { id: 'normal', label: 'ふつう', holes: 46 },
    { id: 'hard', label: 'むずかしい', holes: 54 },
  ];

  let level = $state('easy');
  let puzzle = $state([]);   // 0 = 空き
  let solution = $state([]);
  let board = $state([]);
  let notes = $state([]);    // 各マスの候補（9bitマスク）
  let sel = $state(-1);
  let memo = $state(false);
  let mistakes = $state(0);
  let time = $state(0);
  let won = $state(false);
  let best = $state(JSON.parse(localStorage.getItem(BEST) || '{}'));
  let timer;

  const row = (i) => (i / 9) | 0, col = (i) => i % 9;
  const box = (i) => ((row(i) / 3) | 0) * 3 + ((col(i) / 3) | 0);
  const peers = (i, j) => i !== j && (row(i) === row(j) || col(i) === col(j) || box(i) === box(j));

  // 解の数を数える（limit で打ち切り）
  function count(a, limit = 2) {
    let i = a.indexOf(0);
    if (i < 0) return 1;
    // 候補が最小のマスを選ぶ
    let bestI = -1, bestC = null;
    for (i = 0; i < 81; i++) {
      if (a[i]) continue;
      const c = cands(a, i);
      if (!bestC || c.length < bestC.length) { bestI = i; bestC = c; if (c.length <= 1) break; }
    }
    let n = 0;
    for (const v of bestC) {
      a[bestI] = v;
      n += count(a, limit - n);
      if (n >= limit) break;
    }
    a[bestI] = 0;
    return n;
  }

  function cands(a, i) {
    const used = new Set();
    for (let j = 0; j < 81; j++) if (a[j] && peers(i, j)) used.add(a[j]);
    const r = [];
    for (let v = 1; v <= 9; v++) if (!used.has(v)) r.push(v);
    return r;
  }

  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function fill(a) {
    const i = a.indexOf(0);
    if (i < 0) return true;
    for (const v of shuffle(cands(a, i))) {
      a[i] = v;
      if (fill(a)) return true;
    }
    a[i] = 0;
    return false;
  }

  function generate(holes) {
    const sol = Array(81).fill(0);
    fill(sol);
    const p = sol.slice();
    let removed = 0;
    for (const i of shuffle([...Array(81).keys()])) {
      if (removed >= holes) break;
      const v = p[i];
      p[i] = 0;
      if (count(p.slice()) !== 1) p[i] = v; else removed++;
    }
    return { p, sol };
  }

  function newGame(lv = level) {
    level = lv;
    const { p, sol } = generate(LEVELS.find((l) => l.id === lv).holes);
    puzzle = p; solution = sol; board = p.slice();
    notes = Array(81).fill(0);
    sel = -1; mistakes = 0; time = 0; won = false; memo = false;
    save();
  }

  function save() {
    if (won) return localStorage.removeItem(SAVE);
    localStorage.setItem(SAVE, JSON.stringify({ level, puzzle, solution, board, notes, mistakes, time }));
  }

  function input(v) {
    if (won || sel < 0 || puzzle[sel]) return;
    if (memo) {
      if (board[sel]) return;
      notes[sel] ^= 1 << v;
    } else {
      if (board[sel] === v) return;
      board[sel] = v;
      notes[sel] = 0;
      if (v !== solution[sel]) { mistakes++; navigator.vibrate?.(30); }
      else for (let j = 0; j < 81; j++) if (peers(sel, j)) notes[j] &= ~(1 << v);
      if (board.every((x, i) => x === solution[i])) {
        won = true;
        const b = best[level];
        if (!b || time < b) { best = { ...best, [level]: time }; localStorage.setItem(BEST, JSON.stringify(best)); }
      }
    }
    save();
  }

  function erase() {
    if (won || sel < 0 || puzzle[sel]) return;
    board[sel] = 0; notes[sel] = 0;
    save();
  }

  function onKey(e) {
    if (e.key >= '1' && e.key <= '9') input(+e.key);
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') erase();
    else if (e.key === 'm') memo = !memo;
    else if (e.key.startsWith('Arrow')) {
      if (sel < 0) { sel = 0; return; }
      const d = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      const n = sel + d;
      if (n >= 0 && n < 81 && (Math.abs(d) === 9 || row(n) === row(sel))) sel = n;
      e.preventDefault();
    }
  }

  // 残り個数（正しく置かれた数）
  let left = $derived.by(() => {
    const c = Array(10).fill(9);
    board.forEach((v, i) => { if (v && v === solution[i]) c[v]--; });
    return c;
  });
  let selVal = $derived(sel >= 0 ? board[sel] : 0);
  const fmt = (s) => `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`;

  onMount(() => {
    const s = JSON.parse(localStorage.getItem(SAVE) || 'null');
    if (s?.puzzle?.length === 81) ({ level, puzzle, solution, board, notes, mistakes, time } = s);
    else newGame('easy');
    timer = setInterval(() => {
      if (!won && !document.hidden) { time++; if (time % 5 === 0) save(); }
    }, 1000);
    return () => { clearInterval(timer); save(); };
  });
</script>

<svelte:window onkeydown={onKey} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">⏱ <b>{fmt(time)}</b></span>
      <span class="pill">ミス <b>{mistakes}</b></span>
      <span class="pill">ベスト <b>{best[level] ? fmt(best[level]) : '-'}</b></span>
    </div>
  </div>

  <div class="levels">
    {#each LEVELS as l}
      <button class="lv" class:on={level === l.id} onclick={() => newGame(l.id)}>{l.label}</button>
    {/each}
  </div>

  <div class="stage">
    <div class="board">
      <div class="grid">
        {#each board as v, i}
          {@const wrong = v && v !== solution[i]}
          <button class="cell"
            class:given={puzzle[i]}
            class:sel={sel === i}
            class:peer={sel >= 0 && peers(sel, i)}
            class:same={v && v === selVal}
            class:wrong
            class:br={col(i) % 3 === 2 && col(i) < 8}
            class:bb={row(i) % 3 === 2 && row(i) < 8}
            aria-label="{row(i) + 1}行{col(i) + 1}列"
            onclick={() => (sel = i)}>
            {#if v}{v}{:else if notes[i]}
              <span class="notes">
                {#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as n}<span>{notes[i] & (1 << n) ? n : ''}</span>{/each}
              </span>
            {/if}
          </button>
        {/each}
      </div>
      {#if won}
        <div class="over">
          <h2>クリア！</h2>
          <p>{LEVELS.find((l) => l.id === level).label}・{fmt(time)}・ミス{mistakes}</p>
          <button class="btn" onclick={() => newGame()}>次の問題</button>
        </div>
      {/if}
    </div>
  </div>

  <div class="pad">
    {#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as n}
      <button class="key" disabled={!left[n]} onclick={() => input(n)}>
        {n}<small>{left[n] || ''}</small>
      </button>
    {/each}
  </div>
  <div class="tools">
    <button class="btn" class:on={memo} onclick={() => (memo = !memo)}>✏️ メモ{memo ? ' ON' : ''}</button>
    <button class="btn" onclick={erase}>⌫ 消す</button>
    <button class="btn" onclick={() => newGame()}>🔄 新しい問題</button>
  </div>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-3);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    user-select: none; -webkit-user-select: none;
  }
  .score { display: flex; gap: var(--s-2); flex-wrap: wrap; justify-content: flex-end; }
  .score .pill { min-height: 44px; padding: 0 var(--s-3); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .on { background: var(--accent) !important; color: var(--on-accent) !important; }

  .levels { display: flex; gap: var(--s-2); justify-content: center; }
  .lv {
    flex: 1; max-width: 140px; min-height: 36px; border: 0; border-radius: var(--r-pill);
    background: var(--surface); color: var(--text-dim); font: inherit; font-weight: 800; font-size: var(--fs-sm);
  }

  .stage { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .board { position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0; }
  .grid {
    width: 100%; height: 100%; display: grid; grid-template: repeat(9, minmax(0, 1fr)) / repeat(9, minmax(0, 1fr));
    gap: 1px; padding: 3px; background: var(--bg-deep); border-radius: var(--r-sm); overflow: hidden;
  }
  .cell {
    border: 0; padding: 0; margin: 0; min-width: 0; min-height: 0;
    background: var(--surface-2); color: var(--accent);
    font: inherit; font-weight: 800; font-size: min(5.5cqw, 5.5cqh);
    display: grid; place-items: center; cursor: pointer;
  }
  .cell.br { margin-right: 2px; }
  .cell.bb { margin-bottom: 2px; }
  .cell.given { color: var(--text); font-weight: 900; }
  .cell.peer { background: #39347e; }
  .cell.same { background: #4a4596; }
  .cell.sel { background: color-mix(in srgb, var(--accent) 40%, var(--surface-2)); }
  .cell.wrong { color: var(--danger); }
  .notes {
    width: 100%; height: 100%; display: grid; grid-template: repeat(3, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr));
    font-size: min(2.8cqw, 2.8cqh); font-weight: 700; color: var(--text-dim); line-height: 1;
  }
  .notes span { display: grid; place-items: center; }

  .pad { display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: var(--s-1); }
  .key {
    position: relative; min-height: 52px; border: 0; border-radius: var(--r-sm);
    background: var(--surface); color: var(--text); font: inherit; font-size: var(--fs-lg); font-weight: 900;
    box-shadow: var(--lift); display: grid; place-items: center;
  }
  .key:active { transform: translateY(4px); box-shadow: none; }
  .key:disabled { opacity: .25; }
  .key small { position: absolute; top: 3px; right: 5px; font-size: 10px; color: var(--text-dim); font-weight: 700; }
  .tools { display: flex; gap: var(--s-2); }
  .tools .btn { flex: 1; padding-inline: var(--s-2); font-size: var(--fs-sm); }

  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .85); border-radius: var(--r-sm);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
</style>
