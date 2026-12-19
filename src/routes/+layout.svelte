<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { initConnectivity } from '#lib/api.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	onMount(() => initConnectivity());
</script>

<svelte:head>
	<title>Cesta — lista de compras</title>
</svelte:head>

<div class="app">{@render children()}</div>
