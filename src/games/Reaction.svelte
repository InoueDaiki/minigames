<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'reaction-best', ROUNDS = 5;

  let best = $state(+localStorage.getItem(KEY) || 0); // 最小 ms
  let phase = $state('idle'); // idle | wait | go | early | result | done
  let times = $state([]);
  let last = $state(0);

  let timer, t0;
  const avg = () => Math.round(times.reduce((a, b) => a + b, 0) / times.length);

  function arm() {
    phase = 'wait';
    clearTimeout(timer);
    timer = setTimeout(() => { phase = 'go'; t0 = performance.now(); }, 1000 + Math.random() * 3000);
  }

  function restart() { times = []; arm(); }

  function press() {
    if (phase === 'idle' || phase === 'done') restart();
    else if (phase === 'wait') { clearTimeout(timer); phase = 'early'; }
    else if (phase === 'go') {
      last = Math.round(performance.now() - t0);
      times = [...times, last];
      if (!best || last < best) { best = last; localStorage.setItem(KEY, best); }
      phase = times.length >= ROUNDS ? 'done' : 'result';
    } else if (phase === 'early' || phase === 'result') arm();
  }

  function onkeydown(e) {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); press(); }
  }

  onMount(() => () => clearTimeout(timer));
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">回数 <b>{times.length}/{ROUNDS}</b></span>
      <span class="pill">ベスト <b>{best ? best + 'ms' : '-'}</b></span>
    </div>
  </div>
  <div class="stage">
    <button class="pad {phase}" onpointerdown={(e) => { e.preventDefault(); press(); }}>
      {#if phase === 'idle'}
        <h2>Reaction Test</h2><p>タップして開始</p>
      {:else if phase === 'wait'}
        <h2>待って…</h2><p>色が変わったらタップ</p>
      {:else if phase === 'go'}
        <h2>今！</h2>
      {:else if phase === 'early'}
        <h2>早すぎ！</h2><p>失敗。タップでやり直し</p>
      {:else if phase === 'result'}
        <h2>{last} ms</h2><p>タップで次へ</p>
      {:else}
        <h2>平均 {avg()} ms</h2>
        <p>{times.join(' / ')} ms</p>
        <p>タップでもう一度</p>
      {/if}
    </button>
  </div>
  <p class="hint">色が変わった瞬間にタップ（スペースキーも可）</p>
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
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
  .pad {
    width: 100cqw; height: 100cqh; border: 0; border-radius: var(--r-md);
    background: var(--surface); color: var(--text, #fff); box-shadow: 0 0 0 3px var(--line);
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: var(--s-2); text-align: center; cursor: pointer; font: inherit;
  }
  .pad h2 { font-size: var(--fs-xl); font-weight: 900; }
  .pad p { color: var(--text-dim); }
  .pad.wait { background: var(--danger); }
  .pad.wait p { color: inherit; }
  .pad.go { background: var(--accent); color: var(--on-accent); }
  .pad.go p { color: inherit; }
</style>
