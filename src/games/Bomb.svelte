<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'bomb-best', TIME = 45, LIVES = 3;

  let score = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let left = $state(TIME);
  let lives = $state(LIVES);
  let over = $state(false);
  let holes = $state(Array.from({ length: 9 }, () => ({ kind: '', hit: false })));
  let spawner, clock, timers = [];

  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); };

  function stop() { clearInterval(spawner); clearInterval(clock); timers.forEach(clearTimeout); timers = []; }

  function end() {
    stop(); over = true;
    holes.forEach((h) => (h.kind = ''));
    if (score > best) { best = score; localStorage.setItem(KEY, best); }
  }

  function reset() {
    stop();
    score = 0; left = TIME; lives = LIVES; over = false;
    holes.forEach((h) => { h.kind = ''; h.hit = false; });
    clock = setInterval(() => { if (--left <= 0) end(); }, 1000);
    schedule();
  }

  function schedule() {
    clearInterval(spawner);
    // 時間が進むほど速く・出る時間も短く
    const prog = 1 - left / TIME;
    spawner = setInterval(spawn, 750 - prog * 380);
  }

  function spawn() {
    const free = holes.map((h, i) => (h.kind ? -1 : i)).filter((i) => i >= 0);
    if (!free.length) return;
    const i = free[(Math.random() * free.length) | 0], h = holes[i];
    h.kind = Math.random() < 0.25 ? '💣' : '🐹'; h.hit = false;
    later(() => { if (h.kind && !h.hit) h.kind = ''; }, 1100 - (1 - left / TIME) * 450);
    schedule();
  }

  function whack(i) {
    const h = holes[i];
    if (over || !h.kind || h.hit) return;
    h.hit = true;
    if (h.kind === '🐹') score++;
    else if (--lives <= 0) { h.kind = '💥'; return end(); }
    else h.kind = '💥';
    later(() => { h.kind = ''; h.hit = false; }, 250);
  }

  onMount(() => { reset(); return stop; });
</script>

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">⏱ <b>{left}</b></span>
      <span class="pill">{'❤️'.repeat(lives) || '💀'}</span>
      <span class="pill"><b>{score}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      <div class="grid">
        {#each holes as h, i}
          <button class="hole" onpointerdown={() => whack(i)} aria-label="穴{i + 1}">
            {#if h.kind}<span class="mole" class:bomb={h.kind === '💣'}>{h.kind}</span>{/if}
          </button>
        {/each}
      </div>
      {#if over}
        <div class="over">
          <h2>{lives <= 0 ? 'ドカーン！' : 'タイムアップ'}</h2>
          <p>スコア {score}</p>
          <button class="btn" onclick={reset}>もう一度</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">🐹をタップ +1　💣はタップ厳禁（ライフ -1）</p>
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
  .stage { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .board { position: relative; width: min(100cqw, 100cqh); height: min(100cqw, 100cqh); }
  .grid {
    width: 100%; height: 100%; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: repeat(3, minmax(0, 1fr)); gap: var(--s-3);
    padding: var(--s-3); box-sizing: border-box; background: var(--surface); border-radius: var(--r-md);
    box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .hole {
    position: relative; overflow: hidden; display: grid; place-items: center; padding: 0;
    background: var(--bg-deep); border: 3px solid var(--line); border-radius: 50%; cursor: pointer;
    font-size: min(14cqw, 14cqh); touch-action: none;
  }
  .mole { line-height: 1; animation: pop .15s ease-out; }
  .mole.bomb { filter: drop-shadow(0 0 6px var(--danger)); }
  @keyframes pop { from { transform: translateY(100%) scale(.6); } to { transform: none; } }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
