<script lang="ts">
  // Barre de test, en développement seulement : rejouer un seul curseur sur une page vide.
  import { browser } from '$app/environment';
  import { Button } from '$lib/client/components/ui/button';
  import { options } from './hero-intro';

  const { playing, busy, play }: { playing: boolean; busy: boolean; play: (name: string) => void } =
    $props();

  let now = $state({ ...options });
  function pick(change: Partial<typeof options>) {
    Object.assign(options, change);
    now = { ...options };
  }

  const OPEN_KEY = 'hub-intro-menu-test';
  let open = $state(browser && localStorage.getItem(OPEN_KEY) === '1');
  function toggle() {
    open = !open;
    localStorage.setItem(OPEN_KEY, open ? '1' : '0');
  }

  const cursors = [
    { name: 'ChatGPT', task: 'titre' },
    { name: 'Fable', task: 'logo et menu' },
    { name: 'Sol', task: 'diagonale' },
    { name: 'Gemini', task: 'barre, à droite' },
    { name: 'Astra', task: 'photo et légende' },
    { name: 'Opus', task: 'paragraphe' },
    { name: 'Haiku', task: 'boutons' },
    { name: 'Claude', task: 'correction finale' },
  ];
  let current = $state('');
</script>

<Button
  variant="outline"
  aria-pressed={open}
  onclick={toggle}
  class="menu-toggle fixed bottom-5 right-48 z-10 xl:left-48 xl:right-auto"
>
  Menu de test
</Button>

<div
  role="group"
  aria-label="Tester un curseur"
  class:invisible={busy || !open}
  class="fixed bottom-20 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap justify-center gap-1 rounded-lg border bg-white p-1.5 shadow-lg xl:max-w-[calc(100vw-2rem)]"
>
  {#each cursors as { name, task } (name)}
    {@const active = playing && current === name}
    <button
      type="button"
      aria-pressed={active}
      class="rounded-md px-3 py-1.5 text-left text-sm font-medium leading-tight {active
        ? 'bg-primary text-primary-foreground'
        : 'hover:bg-accent'}"
      onclick={() => {
        current = name;
        play(name);
      }}
    >
      {name}
      <span class="block text-xs font-normal opacity-75">{task}</span>
    </button>
  {/each}
  <div
    class="flex w-full flex-wrap items-center justify-center gap-x-6 gap-y-1 border-t pt-1.5 text-sm"
  >
    <span class="flex items-center gap-1">
      Textes :
      {@render choice('zone de texte', now.texts === 'boite', { texts: 'boite' })}
      {@render choice('en diagonale', now.texts === 'diagonale', { texts: 'diagonale' })}
      {@render choice('mot à mot', now.texts === 'mots', { texts: 'mots' })}
    </span>
    <span class="flex items-center gap-1">
      Logos :
      {@render choice('ensemble', now.logos === 'ensemble', { logos: 'ensemble' })}
      {@render choice('un par un', now.logos === 'un', { logos: 'un' })}
    </span>
    <span class="flex items-center gap-1">
      Bulle de Claude :
      {@render choice('oui', now.note, { note: true })}
      {@render choice('non', !now.note, { note: false })}
    </span>
    <span class="flex items-center gap-1">
      Entrée par les bords :
      {@render choice('oui', now.edges, { edges: true })}
      {@render choice('non', !now.edges, { edges: false })}
    </span>
  </div>
</div>

{#snippet choice(label: string, active: boolean, change: Partial<typeof options>)}
  <button
    type="button"
    aria-pressed={active}
    class="rounded-md px-2.5 py-1 font-medium {active
      ? 'bg-primary text-primary-foreground'
      : 'hover:bg-accent'}"
    onclick={() => pick(change)}>{label}</button
  >
{/snippet}

<style>
  :global(html.intro-scrolled .menu-toggle) {
    visibility: hidden;
  }
</style>
