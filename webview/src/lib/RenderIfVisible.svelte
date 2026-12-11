<!--
  Renders its children only while near the viewport. When content scrolls far
  away it is replaced by a placeholder of the same height, so scrolling stays
  stable and heavy widgets (editors, big responses) cost nothing off-screen.
  keepAlive keeps the content mounted (e.g. while the user is editing it).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    rootMargin = '400px',
    keepAlive = false,
    minHeight = 48,
  }: { children: Snippet; rootMargin?: string; keepAlive?: boolean; minHeight?: number } = $props();

  let el: HTMLDivElement | undefined = $state();
  let visible = $state(false);
  let height = $state(0);

  $effect(() => {
    if (!el) return;
    const node = el;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          visible = true;
        } else if (visible && !keepAlive) {
          height = node.offsetHeight;
          visible = false;
        }
      },
      { rootMargin },
    );
    io.observe(node);
    return () => io.disconnect();
  });
</script>

<div bind:this={el} class="riv" style:min-height={visible ? undefined : `${height || minHeight}px`}>
  {#if visible || keepAlive}
    {@render children()}
  {/if}
</div>

<style>
  .riv {
    contain: layout style;
  }
</style>
