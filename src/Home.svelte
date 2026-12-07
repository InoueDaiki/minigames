<script>
  import { registerSW } from 'virtual:pwa-register';
  import { games } from './games/index.js';

  let offlineReady = $state(false);
  registerSW({ onOfflineReady: () => (offlineReady = true) });
</script>

<main class="wrap">
  <div class="topbar">
    {#if offlineReady}<span class="pill pill--ok">オフラインで遊べます</span>{/if}
  </div>
  <header class="head">
    <h1>Mini Games</h1>
    <p>暇つぶし用の自作ミニゲーム集</p>
  </header>
  <div class="list">
    {#each games as g (g.id)}
      <a class="cart" href="#/{g.id}" style="--accent:{g.color}">
        <div class="cart__art" aria-hidden="true">{g.emoji}</div>
        <div class="cart__body">
          <h2 class="cart__title">{g.title}</h2>
          <p class="cart__desc">{g.desc}</p>
        </div>
      </a>
    {/each}
  </div>
  <footer><a href="#/design">デザインシステム</a></footer>
</main>

<style>
  .wrap { max-width: 720px; margin: 0 auto; }
  .topbar { min-height: 32px; }
  .head { padding: var(--s-6) 0 var(--s-5); }
  .head h1 { font-size: var(--fs-xl); font-weight: 900; line-height: 1.1; letter-spacing: -.01em; }
  .head p { margin-top: var(--s-2); color: var(--text-dim); }
  .list { display: grid; gap: var(--s-4); grid-template-columns: 1fr; }
  @media (min-width: 600px) { .list { grid-template-columns: 1fr 1fr; } }
  footer { margin-top: var(--s-6); font-size: var(--fs-sm); }
  footer a { color: var(--text-dim); }
</style>
