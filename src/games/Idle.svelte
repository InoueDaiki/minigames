<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  const KEY = 'idle-best', SAVE = 'idle-save';
  const UPS = [
    { name: 'おばあちゃん', emoji: '👵', base: 15, cps: 0.2 },
    { name: 'オーブン', emoji: '🔥', base: 100, cps: 1 },
    { name: 'こうじょう', emoji: '🏭', base: 1100, cps: 8 },
    { name: 'ロケット', emoji: '🚀', base: 12000, cps: 47 },
  ];
  const cost = (u, n) => Math.ceil(u.base * 1.15 ** n);
  const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'K' : Math.floor(n).toString());

  let cookies = $state(0);
  let total = $state(0);
  let owned = $state(UPS.map(() => 0));
  let pops = $state([]);
  let welcome = $state('');
  let best = $state(+localStorage.getItem(KEY) || 0);
  const cps = $derived(owned.reduce((s, n, i) => s + n * UPS[i].cps, 0));

  function gain(n) {
    cookies += n; total += n;
    if (total > best) best = Math.floor(total);
  }

  function save() {
    localStorage.setItem(SAVE, JSON.stringify({ cookies, total, owned, t: Date.now() }));
    localStorage.setItem(KEY, best);
  }

  function tap(e) {
    gain(1);
    const r = e.currentTarget.getBoundingClientRect();
    const id = Math.random();
    pops = [...pops, { id, x: (e.clientX || r.left + r.width / 2) - r.left, y: (e.clientY || r.top + r.height / 2) - r.top }];
    setTimeout(() => (pops = pops.filter((p) => p.id !== id)), 700);
  }

  function buy(i) {
    const c = cost(UPS[i], owned[i]);
    if (cookies < c) return;
    cookies -= c; owned[i]++;
    save();
  }

  function reset() {
    if (!confirm('進行をリセットしますか？（ベストは残ります）')) return;
    cookies = 0; total = 0; owned = UPS.map(() => 0); save();
  }

  onMount(() => {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE));
      if (s) {
        cookies = s.cookies; total = s.total;
        owned = UPS.map((_, i) => s.owned?.[i] || 0);
        const sec = Math.min((Date.now() - s.t) / 1000, 86400);
        const add = Math.floor(sec * owned.reduce((a, n, i) => a + n * UPS[i].cps, 0));
        if (add > 0) { gain(add); welcome = `おかえり！ 放置中に 🍪${fmt(add)} 焼けたよ`; }
      }
    } catch {}
    let last = performance.now();
    const tick = setInterval(() => {
      const now = performance.now();
      gain(cps * (now - last) / 1000);
      last = now;
    }, 100);
    const sv = setInterval(save, 3000);
    addEventListener('pagehide', save);
    return () => { clearInterval(tick); clearInterval(sv); removeEventListener('pagehide', save); save(); };
  });
</script>

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">🍪 <b>{fmt(cookies)}</b></span>
      <span class="pill">累計 <b>{fmt(best)}</b></span>
    </div>
  </div>
  <div class="stage">
    {#if welcome}<button class="welcome" onclick={() => (welcome = '')}>{welcome}</button>{/if}
    <p class="cps">毎秒 {cps.toFixed(1)}</p>
    <button class="cookie" onpointerdown={tap} aria-label="クッキーを焼く">
      🍪
      {#each pops as p (p.id)}<span class="pop" style="left:{p.x}px;top:{p.y}px">+1</span>{/each}
    </button>
    <div class="ups">
      {#each UPS as u, i}
        {@const c = cost(u, owned[i])}
        <button class="up" disabled={cookies < c} onclick={() => buy(i)}>
          <span class="e">{u.emoji}</span>
          <span class="n">{u.name} <small>x{owned[i]}</small><br><small>毎秒 +{u.cps}</small></span>
          <span class="c">🍪{fmt(c)}</span>
        </button>
      {/each}
    </div>
  </div>
  <p class="hint">クッキーをタップ！ 買い足すと放置でも増えるよ <button class="rst" onclick={reset}>リセット</button></p>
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
  .stage { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; gap: var(--s-3); position: relative; }
  .cps { color: var(--text-dim); font-size: var(--fs-sm); }
  .cookie {
    position: relative; font-size: min(34vw, 150px); line-height: 1; padding: var(--s-4);
    background: var(--surface); border: 3px solid var(--accent); border-radius: 50%;
    box-shadow: var(--lift); cursor: pointer; touch-action: manipulation;
  }
  .cookie:active { transform: scale(.94); }
  .pop {
    position: absolute; color: var(--accent); font-weight: 900; font-size: var(--fs-lg);
    pointer-events: none; animation: up .7s ease-out forwards;
  }
  @keyframes up { to { transform: translateY(-60px); opacity: 0; } }
  .ups { width: 100%; max-width: 420px; display: flex; flex-direction: column; gap: var(--s-2); overflow-y: auto; touch-action: pan-y; }
  .up {
    display: flex; align-items: center; gap: var(--s-3); padding: var(--s-2) var(--s-4);
    min-height: var(--tap); background: var(--surface-2); color: var(--text);
    border: 2px solid var(--line); border-radius: var(--r-sm); text-align: left; cursor: pointer; font: inherit;
  }
  .up:disabled { opacity: .45; cursor: default; }
  .up:not(:disabled) { border-color: var(--accent); }
  .e { font-size: 1.6rem; }
  .n { flex: 1; font-weight: 800; }
  .n small { color: var(--text-dim); font-weight: 400; }
  .c { font-weight: 900; }
  .welcome {
    position: absolute; top: 0; z-index: 2; background: var(--accent); color: var(--on-accent);
    border: 0; border-radius: var(--r-sm); padding: var(--s-2) var(--s-4); font: inherit; font-weight: 800;
  }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }
  .rst { background: none; border: 0; color: var(--text-dim); text-decoration: underline; font: inherit; cursor: pointer; }
</style>
