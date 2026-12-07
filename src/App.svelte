<script>
  import Home from './Home.svelte';
  import DesignSystem from './DesignSystem.svelte';
  import { games } from './games/index.js';

  let hash = $state(location.hash);
  const game = $derived(games.find((g) => hash === `#/${g.id}`));
</script>

<svelte:window onhashchange={() => (hash = location.hash)} />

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
