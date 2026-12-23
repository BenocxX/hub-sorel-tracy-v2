<script>
  import HeroSection from '$lib/client/components/structure/pages/landing/hero-section.svelte';
  import BentoSection from '$lib/client/components/structure/pages/landing/bento-section.svelte';
  import TeacherSection from '$lib/client/components/structure/pages/landing/teacher-section.svelte';
  import SponsorSection from '$lib/client/components/structure/pages/landing/sponsor-section.svelte';
</script>

<HeroSection />
<!-- Caché pendant l'intro, comme le pied de page (hero-intro.css) -->
<div data-intro-rest class="contents">
  <BentoSection />
  <TeacherSection />
  <SponsorSection />
</div>
