<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  // 桁数・口数（表示する数の個数）・1口あたりの秒数
  const LEVELS = [
    [1, 3, 1.0], [1, 5, 0.9], [1, 5, 0.7], [1, 10, 0.7], [1, 10, 0.5],
    [2, 3, 1.0], [2, 5, 0.8], [2, 5, 0.6], [2, 10, 0.8], [2, 10, 0.6], [2, 15, 0.6], [2, 15, 0.4],
    [3, 3, 1.0], [3, 5, 0.8], [3, 10, 0.8], [3, 10, 0.6], [3, 15, 0.5], [3, 15, 0.3],
  ].map(([digits, count, sec], i) => ({ n: i + 1, digits, count, sec }));

  const KEY = 'flash-anzan-best';

  let best = $state(+localStorage.getItem(KEY) || 0); // クリア済みの最高レベル
  let level = $state(Math.min(LEVELS.length, best + 1));
  let phase = $state('menu'); // menu | ready | flash | input | result
  let nums = $state([]);
  let shown = $state(null);   // 表示中の数（null は消灯）
  let countdown = $state(3);
  let input = $state('');
  let ok = $state(false);
  let timers = [];

  const L = $derived(LEVELS[level - 1]);
  const sum = $derived(nums.reduce((a, b) => a + b, 0));

  const rnd = (a, b) => a + ((Math.random() * (b - a + 1)) | 0);
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const clear = () => { timers.forEach(clearTimeout); timers = []; };

  function makeNums({ digits, count }) {
    const lo = digits === 1 ? 1 : 10 ** (digits - 1), hi = 10 ** digits - 1;
    const out = [];
    while (out.length < count) {
      const v = rnd(lo, hi);
      if (v !== out[out.length - 1]) out.push(v); // 同じ数の連続は見分けにくいので避ける
    }
    return out;
  }

  function start() {
    clear();
    nums = makeNums(L);
    input = ''; shown = null; countdown = 3; phase = 'ready';
    const tick = () => {
      if (--countdown > 0) return later(tick, 600);
      phase = 'flash';
      later(() => show(0), 400);
    };
    later(tick, 600);
  }

  function show(i) {
    if (i >= nums.length) { shown = null; phase = 'input'; return; }
    const ms = L.sec * 1000;
    shown = nums[i];
    later(() => { shown = null; }, ms * 0.72);
    later(() => show(i + 1), ms);
  }

  function submit() {
    if (phase !== 'input' || input === '') return;
    ok = +input === sum;
    if (ok && level > best) { best = level; localStorage.setItem(KEY, best); }
    phase = 'result';
  }

  function next() {
    if (ok && level < LEVELS.length) level++;
    start();
  }

  function press(k) {
    if (phase !== 'input') return;
    if (k === 'del') input = input.slice(0, -1);
    else if (k === 'ok') submit();
    else if (input.length < 6) input = input === '0' ? k : input + k;
  }

  function menu() { clear(); phase = 'menu'; shown = null; }

  function onkeydown(e) {
    if (phase === 'input') {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Enter') press('ok');
    } else if ((phase === 'menu' || phase === 'result') && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      phase === 'menu' ? start() : next();
    }
  }

  const fmt = (s) => `${s}秒`;

  onMount(() => clear);
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">Lv <b>{level}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>

  <div class="stage">
    <div class="spec">
      <span>{L.digits}桁</span><span>{L.count}口</span><span>{fmt(L.sec)}</span>
    </div>

    {#if phase === 'menu'}
      <div class="menu">
        <p class="dim">レベルを選んでスタート</p>
        <div class="lv">
          <button class="btn btn--icon" disabled={level <= 1} onclick={() => level--} aria-label="レベルを下げる">−</button>
          <div class="lvnum">Lv {level}</div>
          <button class="btn btn--icon" disabled={level >= Math.min(LEVELS.length, best + 1)}
            onclick={() => level++} aria-label="レベルを上げる">＋</button>
        </div>
        <p class="dim small">クリアすると次のレベルが解放されます（全{LEVELS.length}レベル）</p>
        <button class="btn" onclick={start}>スタート</button>
      </div>
    {:else if phase === 'ready'}
      <div class="display"><span class="cd">{countdown}</span></div>
    {:else if phase === 'flash'}
      <div class="display">
        {#if shown !== null}<span class="num" class:long={L.digits >= 3}>{shown}</span>{/if}
      </div>
    {:else if phase === 'input'}
      <div class="answer">
        <p class="dim">合計は？</p>
        <div class="field">{input}</div>
      </div>
      <div class="pad">
        {#each ['7', '8', '9', '4', '5', '6', '1', '2', '3', 'del', '0', 'ok'] as k}
          <button class="key" class:ok-key={k === 'ok'} onclick={() => press(k)} disabled={k === 'ok' && input === ''}>
            {k === 'del' ? '⌫' : k === 'ok' ? '答える' : k}
          </button>
        {/each}
      </div>
    {:else if phase === 'result'}
      <div class="result">
        <h2 class:good={ok} class:bad={!ok}>{ok ? '正解！' : '残念…'}</h2>
        <p>答え <b>{sum}</b>{#if !ok}（あなた: {input}）{/if}</p>
        <div class="list">{nums.join(' + ')}</div>
        <div class="row">
          <button class="btn sub" onclick={menu}>レベル選択</button>
          <button class="btn" onclick={next}>
            {ok ? (level < LEVELS.length ? '次のレベルへ' : 'もう一度') : 'もう一度'}
          </button>
        </div>
      </div>
    {/if}
  </div>
  <p class="hint">次々に表示される数を足して、合計を答えよう</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-4);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: manipulation; user-select: none; -webkit-user-select: none;
  }
  .stage {
    position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; gap: var(--s-4);
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
    padding: var(--s-4);
  }
  .spec { display: flex; justify-content: center; gap: var(--s-2); }
  .spec span {
    padding: var(--s-1) var(--s-3); border-radius: var(--r-pill); background: var(--surface-2);
    font-size: var(--fs-sm); font-weight: 700; color: var(--text-dim);
  }
  .score { display: flex; gap: var(--s-2); }
  .score .pill { min-height: 44px; padding: 0 var(--s-4); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }

  .menu, .result, .answer {
    flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: var(--s-4); text-align: center;
  }
  .answer { flex: 0 0 auto; gap: var(--s-2); padding-top: var(--s-2); }
  .dim { color: var(--text-dim); }
  .small { font-size: var(--fs-sm); }
  .lv { display: flex; align-items: center; gap: var(--s-4); }
  .lvnum { font-size: var(--fs-xl); font-weight: 900; min-width: 4.5em; }

  .display {
    flex: 1; display: grid; place-items: center; border-radius: var(--r-md);
    background: var(--bg-deep);
  }
  .num {
    font-size: clamp(5rem, 32vw, 11rem); font-weight: 900; color: var(--accent);
    font-variant-numeric: tabular-nums; line-height: 1;
  }
  .num.long { font-size: clamp(4rem, 24vw, 9rem); }
  .cd { font-size: 5rem; font-weight: 900; color: var(--text-dim); }

  .field {
    min-width: 6em; padding: var(--s-2) var(--s-4); border-radius: var(--r-md);
    background: var(--bg-deep); font-size: var(--fs-xl); font-weight: 900; line-height: 1.2;
    min-height: calc(1.2em + 2 * var(--s-2)); box-sizing: border-box;
    font-variant-numeric: tabular-nums; box-shadow: 0 0 0 2px var(--accent);
  }
  .pad { flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s-2); min-height: 0; }
  .key {
    border: 0; border-radius: var(--r-md); background: var(--surface-2); color: inherit; cursor: pointer;
    font-size: var(--fs-lg); font-weight: 900; min-height: var(--tap);
    box-shadow: var(--lift), 0 0 0 2px var(--line);
  }
  .key:active { transform: translateY(4px); }
  .key.ok-key { background: var(--accent); color: var(--on-accent); font-size: var(--fs-md); }
  .key:disabled { opacity: .5; }

  .result h2 { font-size: var(--fs-xl); font-weight: 900; }
  .result .good { color: var(--accent); }
  .result .bad { color: var(--danger); }
  .result b { font-size: var(--fs-lg); }
  .list {
    max-width: 100%; color: var(--text-dim); font-size: var(--fs-sm); line-height: 1.6;
    font-variant-numeric: tabular-nums; word-break: break-word;
  }
  .sub { background: var(--surface-2); color: var(--text); }
  .lv .btn:disabled { opacity: .35; }
  .row { display: flex; gap: var(--s-3); flex-wrap: wrap; justify-content: center; }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
