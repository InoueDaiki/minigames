<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'high-low-best';
  const SUITS = ['♠', '♥', '♦', '♣'];
  const LABEL = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let over = $state(false);
  let cur = $state(null), nxt = $state(null);
  let revealed = $state(false), lock = false;
  let timer;

  const draw = () => ({ rank: 1 + ((Math.random() * 13) | 0), suit: SUITS[(Math.random() * 4) | 0] });
  const label = (c) => LABEL[c.rank] ?? c.rank;
  const red = (c) => c.suit === '♥' || c.suit === '♦';

  function reset() {
    clearTimeout(timer);
    score = 0; over = false; revealed = false; lock = false;
    cur = draw(); nxt = draw();
  }

  function guess(high) {
    if (lock || over) return;
    lock = true; revealed = true;
    const ok = nxt.rank === cur.rank || (nxt.rank > cur.rank) === high; // 同値は正解扱い
    timer = setTimeout(() => {
      if (ok) {
        score++;
        cur = nxt; nxt = draw(); revealed = false; lock = false;
      } else {
        over = true;
        if (score > best) { best = score; localStorage.setItem(KEY, best); }
      }
    }, 900);
  }

  function onkeydown(e) {
    if (e.key === 'ArrowUp') { guess(true); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { guess(false); e.preventDefault(); }
    else if (over && e.key === ' ') reset();
  }

  onMount(() => { reset(); return () => clearTimeout(timer); });
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">連続 <b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <div class="cards">
        {#if cur}
          <div class="card" class:red={red(cur)}>
            <i>{label(cur)}</i><b>{cur.suit}</b>
          </div>
          <div class="card" class:back={!revealed} class:red={revealed && red(nxt)}>
            {#if revealed}<i>{label(nxt)}</i><b>{nxt.suit}</b>{:else}<b>?</b>{/if}
          </div>
        {/if}
      </div>
      <div class="btns">
        <button class="btn" onclick={() => guess(true)}>▲ ハイ</button>
        <button class="btn" onclick={() => guess(false)}>▼ ロー</button>
      </div>
      {#if over}
        <div class="over">
          <h2>ゲームオーバー</h2>
          <p>連続正解 {score}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">次のカードは今より高い？低い？（同じ数字は正解 / A=1, K=13）</p>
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
  .stage { flex: 1; min-height: 0; display: grid; place-items: center; }
  .board {
    position: relative; width: min(100%, 420px); display: flex; flex-direction: column; gap: var(--s-5);
    padding: var(--s-4); box-sizing: border-box;
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .cards { display: flex; justify-content: center; gap: var(--s-4); }
  .card {
    width: 38%; aspect-ratio: 5 / 7; border-radius: var(--r-sm, 12px); background: #fff; color: #1b1b2f;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    box-shadow: 0 4px 0 rgba(0, 0, 0, .25);
  }
  .card.red { color: #e0314f; }
  .card.back { background: var(--accent); color: #0f0d2b; }
  .card i { font-style: normal; font-size: var(--fs-xl); font-weight: 900; }
  .card b { font-size: 2.2rem; line-height: 1; }
  .btns { display: flex; gap: var(--s-3); }
  .btns .btn { flex: 1; min-height: 56px; }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .85); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
