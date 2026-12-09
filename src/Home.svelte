<script>
  import { pwa, forceUpdate } from './pwa.svelte.js';
  import { games, genres } from './games/index.js';

  const originals = games.filter((g) => g.original);
  const classics = games.filter((g) => !g.original);
  const sections = genres
    .map((gn) => ({ ...gn, items: classics.filter((g) => g.genre === gn.id) }))
    .filter((sec) => sec.items.length);
  // 定番ゲームは通常折りたたみ（開閉状態はセッション中のみ保持）
  let showClassics = $state(sessionStorage.getItem('home-classics') === '1');
  $effect(() => sessionStorage.setItem('home-classics', showClassics ? '1' : '0'));
  let filter = $state(sessionStorage.getItem('home-genre') ?? 'all');
  $effect(() => sessionStorage.setItem('home-genre', filter));
  const shown = $derived(filter === 'all' ? sections : sections.filter((sec) => sec.id === filter));

  // 最新版に更新: 誤タップ防止のため2回タップで実行
  let upd = $state('idle'); // idle | confirm | busy | offline
  let updTimer;
  async function onUpdate() {
    clearTimeout(updTimer);
    if (upd === 'confirm') {
      upd = 'busy';
      if (!(await forceUpdate())) upd = 'offline';
    } else if (upd !== 'busy') {
      upd = navigator.onLine ? 'confirm' : 'offline';
    }
    if (upd !== 'busy') updTimer = setTimeout(() => (upd = 'idle'), 3000);
  }
  const updLabel = $derived({ idle: '↻ 最新版に更新', confirm: 'もう一度タップで更新', busy: '更新中…', offline: 'オフラインです' }[upd]);
</script>

<main class="wrap">
  <div class="topbar">
    {#if pwa.offlineReady}<span class="pill pill--ok">オフラインで遊べます</span>{/if}
    <button class="pill upd" class:is-on={upd === 'confirm'} onclick={onUpdate} disabled={upd === 'busy'}>{updLabel}</button>
  </div>
  <header class="head">
    <h1>Mini Games</h1>
    <p>暇つぶし用の自作ミニゲーム集</p>
  </header>
{#snippet cart(g)}
  <a class="cart" href="#/{g.id}" style="--accent:{g.color}">
    <div class="cart__art" aria-hidden="true">{g.emoji}</div>
    <div class="cart__body">
      <h3 class="cart__title">{g.title}</h3>
      <p class="cart__desc">{g.desc}</p>
    </div>
  </a>
{/snippet}
  <section class="genre">
    <h2 class="genre__title"><span aria-hidden="true">⭐</span> オリジナル</h2>
    <div class="list">
      {#each originals as g (g.id)}{@render cart(g)}{/each}
    </div>
  </section>
  <button class="more" aria-expanded={showClassics} onclick={() => (showClassics = !showClassics)}>
    {showClassics ? '▲ 定番ゲームを隠す' : '▼ 定番ゲームを表示'} <small>{classics.length}</small>
  </button>
  {#if showClassics}
    <nav class="chips" aria-label="ジャンル">
      <button class="chip" class:is-on={filter === 'all'} onclick={() => (filter = 'all')}>すべて <small>{classics.length}</small></button>
      {#each sections as sec (sec.id)}
        <button class="chip" class:is-on={filter === sec.id} onclick={() => (filter = sec.id)}>{sec.emoji} {sec.label} <small>{sec.items.length}</small></button>
      {/each}
    </nav>
    {#each shown as sec (sec.id)}
      <section class="genre">
        <h2 class="genre__title"><span aria-hidden="true">{sec.emoji}</span> {sec.label}</h2>
        <div class="list">
          {#each sec.items as g (g.id)}{@render cart(g)}{/each}
        </div>
      </section>
    {/each}
  {/if}
  <footer><a href="#/design">デザインシステム</a></footer>
</main>

<style>
  .wrap { max-width: 720px; margin: 0 auto; }
  .topbar { min-height: 32px; display: flex; align-items: center; justify-content: space-between; gap: var(--s-2); }
  .upd { margin-left: auto; border: 0; font-family: inherit; cursor: pointer; }
  .upd.is-on { background: var(--accent); color: var(--on-accent); }
  .head { padding: var(--s-6) 0 var(--s-5); }
  .head h1 { font-size: var(--fs-xl); font-weight: 900; line-height: 1.1; letter-spacing: -.01em; }
  .head p { margin-top: var(--s-2); color: var(--text-dim); }
  .chips { display: flex; gap: var(--s-2); overflow-x: auto; padding: var(--s-1) 0 var(--s-3); margin-bottom: var(--s-2);
    position: sticky; top: 0; z-index: 2; background: var(--bg); scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chip { flex: none; min-height: 40px; padding: 0 var(--s-4); border: 2px solid var(--line); border-radius: var(--r-pill);
    background: var(--surface); color: var(--text-dim); font: inherit; font-size: var(--fs-sm); font-weight: 700; cursor: pointer; white-space: nowrap; }
  .chip small { margin-left: 2px; font-size: var(--fs-xs); opacity: .7; }
  .chip.is-on { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .more { display: block; width: 100%; min-height: 48px; margin: var(--s-6) 0 var(--s-4); border: 2px dashed var(--line);
    border-radius: var(--r-pill); background: transparent; color: var(--text-dim); font: inherit; font-size: var(--fs-sm); font-weight: 700; cursor: pointer; }
  .more small { margin-left: 2px; font-size: var(--fs-xs); opacity: .7; }
  .genre + .genre { margin-top: var(--s-6); }
  .genre__title { font-size: var(--fs-lg); font-weight: 900; margin-bottom: var(--s-3); }
  .list { display: grid; gap: var(--s-4); grid-template-columns: 1fr; }
  @media (min-width: 600px) { .list { grid-template-columns: 1fr 1fr; } }
  footer { margin-top: var(--s-6); font-size: var(--fs-sm); }
  footer a { color: var(--text-dim); }
</style>
