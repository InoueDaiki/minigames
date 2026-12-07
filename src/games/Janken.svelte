<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'janken-best', HANDS = ['✊', '✌️', '✋'];

  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);
  let you = $state(null), cpu = $state(null), msg = $state('手を選んでね');
  let busy = $state(false), timer;

  function reset() {
    clearTimeout(timer);
    score = 0; over = false; you = cpu = null; busy = false; msg = '手を選んでね';
  }

  function pick(i) {
    if (busy || over) return;
    busy = true;
    you = i; cpu = (Math.random() * 3) | 0;
    const r = (i - cpu + 3) % 3; // 0: あいこ, 2: 勝ち（グー=0 が チョキ=1 に勝つ）, 1: 負け
    if (r === 0) msg = 'あいこ！';
    else if (r === 2) { score++; msg = '勝ち！'; }
    else {
      msg = '負け…';
      if (score > best) { best = score; localStorage.setItem(KEY, best); }
      timer = setTimeout(() => { over = true; }, 700);
      return;
    }
    timer = setTimeout(() => { busy = false; you = cpu = null; msg = '手を選んでね'; }, 600);
  }

  function onkeydown(e) {
    if (over) { if (e.key === ' ') reset(); return; }
    const i = { '1': 0, '2': 1, '3': 2, g: 0, c: 1, p: 2 }[e.key];
    if (i !== undefined) pick(i);
  }

  onMount(() => () => clearTimeout(timer));
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">連勝 <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="arena">
      <div class="side"><small>CPU</small><span class="hand">{cpu === null ? '❔' : HANDS[cpu]}</span></div>
      <p class="msg">{msg}</p>
      <div class="side"><span class="hand">{you === null ? '❔' : HANDS[you]}</span><small>あなた</small></div>
    </div>
    <div class="picks">
      {#each HANDS as h, i}
        <button class="pick" onclick={() => pick(i)} disabled={busy || over} aria-label={h}>{h}</button>
      {/each}
    </div>
    {#if over}
      <div class="over">
        <h2>ゲームオーバー</h2>
        <p>{score} 連勝</p>
        <button class="btn" onclick={reset}>もう一度</button>
      </div>
    {/if}
  </div>
  <p class="hint">✊✌️✋ をタップ（キー 1 2 3）。負けたら終了</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-4);
    height: calc(100dvh - var(--safe-t) - var(--safe-b) - var(--s-4) - var(--s-5));
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .stage {
    position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column;
    justify-content: space-between; gap: var(--s-4);
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
    padding: var(--s-4);
  }
  .arena { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: space-around; }
  .side { display: flex; flex-direction: column; align-items: center; gap: var(--s-2); }
  .side small { color: var(--text-dim); font-size: var(--fs-sm); }
  .hand { font-size: 5rem; line-height: 1; }
  .msg { font-size: var(--fs-xl); font-weight: 900; color: var(--accent); }
  .picks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s-3); }
  .pick {
    font-size: 3rem; padding: var(--s-4) 0; border: 0; border-radius: var(--r-md); cursor: pointer;
    background: var(--surface-2); box-shadow: var(--lift), 0 0 0 2px var(--line); color: inherit;
  }
  .pick:active:not(:disabled) { transform: translateY(4px); box-shadow: 0 0 0 2px var(--line); }
  .pick:disabled { opacity: .5; }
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
