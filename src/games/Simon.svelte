<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'simon-best';
  const PADS = [
    { c: '#ff6b8b', f: 262 }, { c: '#5ee6a8', f: 330 },
    { c: '#ffd166', f: 392 }, { c: '#7cc4ff', f: 523 },
  ];
  let round = $state(0);
  let best = $state(+localStorage.getItem(KEY) || 0);
  let lit = $state(-1);
  let phase = $state('idle'); // idle | show | input | over
  let seq = [], pos = 0, timers = [], actx;

  const wait = (ms) => new Promise((r) => timers.push(setTimeout(r, ms)));

  function beep(f) {
    try {
      actx ??= new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.15, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.3);
      o.connect(g).connect(actx.destination);
      o.start(); o.stop(actx.currentTime + 0.3);
    } catch {}
  }

  async function flash(i, ms = 350) {
    lit = i; beep(PADS[i].f);
    await wait(ms);
    lit = -1;
  }

  async function play() {
    phase = 'show'; pos = 0;
    await wait(500);
    for (const i of seq) { await flash(i); await wait(150); }
    phase = 'input';
  }

  function start() {
    timers.forEach(clearTimeout); timers = [];
    seq = [(Math.random() * 4) | 0]; round = 1;
    play();
  }

  function tap(i) {
    if (phase !== 'input') return;
    flash(i, 200);
    if (i !== seq[pos]) {
      phase = 'over';
      const score = round - 1;
      if (score > best) { best = score; localStorage.setItem(KEY, best); }
      return;
    }
    if (++pos === seq.length) {
      seq.push((Math.random() * 4) | 0); round++;
      phase = 'show';
      timers.push(setTimeout(play, 300));
    }
  }

  onMount(() => () => { timers.forEach(clearTimeout); actx?.close(); });
</script>

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">ラウンド <b>{round}</b></span>
      <span class="pill">ベスト <b>{best}</b></span>
    </div>
  </div>
  <div class="stage">
    <div class="board">
      {#each PADS as p, i}
        <button class="pad" class:lit={lit === i} style="--c:{p.c}" onpointerdown={() => tap(i)} aria-label="パッド {i + 1}"></button>
      {/each}
      {#if phase === 'idle' || phase === 'over'}
        <div class="over">
          <h2>{phase === 'over' ? 'ゲームオーバー' : 'Simon'}</h2>
          {#if phase === 'over'}<p>到達ラウンド {round - 1}</p>{/if}
          <button class="btn" onclick={start}>{phase === 'over' ? 'もう一度' : 'スタート'}</button>
        </div>
      {/if}
    </div>
  </div>
  <p class="hint">{phase === 'show' ? '光る順番を覚えよう…' : phase === 'input' ? 'あなたの番！同じ順番でタップ' : '光った順番をタップで再現しよう'}</p>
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
  .board {
    position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; min-width: 0; min-height: 0;
    display: grid; grid-template: repeat(2, minmax(0, 1fr)) / repeat(2, minmax(0, 1fr)); gap: var(--s-3); padding: var(--s-3);
    background: var(--surface); border-radius: var(--r-md); box-shadow: var(--lift), 0 0 0 3px var(--line);
  }
  .pad {
    border: 0; border-radius: var(--r-md); cursor: pointer;
    background: color-mix(in srgb, var(--c) 35%, var(--surface-2)); transition: background .08s, box-shadow .08s;
  }
  .pad.lit { background: var(--c); box-shadow: 0 0 32px var(--c); }
  .over {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--s-3); text-align: center;
    background: rgba(15, 13, 43, .82); border-radius: var(--r-md);
  }
  .over h2 { font-size: var(--fs-xl); font-weight: 900; }
  .over p { color: var(--text-dim); }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
</style>
