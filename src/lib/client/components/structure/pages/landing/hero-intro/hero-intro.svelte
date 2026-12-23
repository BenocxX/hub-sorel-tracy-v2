<script lang="ts">
  import { onMount } from 'svelte';
  import { dev } from '$app/environment';
  import { Button } from '$lib/client/components/ui/button';
  import { mountIntro, STORAGE_KEY } from './hero-intro';
  import HeroIntroTest from './hero-intro-test.svelte';

  let button = $state<HTMLElement | null>(null);
  let playing = $state(false);
  let busy = $state(false);
  let intro: ReturnType<typeof mountIntro> | undefined;

  onMount(() => {
    intro = mountIntro(button!, (...now) => ([playing, busy] = now));
    return intro.destroy;
  });

  // Avant le premier affichage : page blanche seulement si l'intro va jouer.
  // Si le reste du JavaScript ne charge pas en 4 secondes, la page normale revient.
  const headScript = `<script>
    window.hubIntro = 'checked';
    try {
      if (!location.hash && !localStorage.getItem('${STORAGE_KEY}') && !matchMedia('(prefers-reduced-motion:reduce)').matches)
        document.documentElement.classList.add('intro');
    } catch {}
    setTimeout(function () {
      if (window.hubIntro !== 'mounted') document.documentElement.classList.remove('intro');
    }, 4000);
  ${'<'}/script>`;
</script>

<svelte:head>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html headScript}
</svelte:head>

<Button bind:ref={button} id="intro-btn" variant="outline" onclick={() => intro?.toggle()}>
  {playing ? "Passer l'animation" : "Revoir l'animation"}
</Button>

{#if dev}
  <HeroIntroTest {playing} {busy} play={(name) => intro?.solo(name)} />
{/if}
