<script>
  import Home from './Home.svelte';
  import DesignSystem from './DesignSystem.svelte';
  import { games } from './games/index.js';

  let hash = $state(location.hash);
  const game = $derived(games.find((g) => hash === `#/${g.id}`));

  // 画面切替時にスクロール位置を引き継がない（一覧を下までスクロールしてから開くと
  // 高さ固定のゲーム画面が上にずれて上部が隠れるため）。一覧へ戻ったら元の位置を復元。
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  let homeY = 0;
  function onhashchange() {
    const wasHome = !games.some((g) => hash === `#/${g.id}`) && hash !== '#/design';
    if (wasHome) homeY = window.scrollY;
    hash = location.hash;
    const toHome = !games.some((g) => hash === `#/${g.id}`) && hash !== '#/design';
    const y = toHome ? homeY : 0;
    window.scrollTo(0, y);
    requestAnimationFrame(() => window.scrollTo(0, y)); // 描画（非同期ロード）後にも念のため
  }
</script>

<svelte:window {onhashchange} />

{#if hash === '#/design'}
  <DesignSystem />
{:else if game}
  {#await game.load() then mod}
    {@const Game = mod.default}
    <Game {game} />
  {/await}
{:else}
  <Home />
{/if}
