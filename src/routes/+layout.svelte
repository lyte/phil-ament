<script lang="ts">
	import { onMount } from 'svelte';
	import { applyAppearance } from '$lib/theme';
	import Header from '$lib/components/Header.svelte';
	import UndoToast from '$lib/components/UndoToast.svelte';
	import '../app.css';

	let { data, children } = $props();

	onMount(() => {
		applyAppearance(data.appearance);
		const media = window.matchMedia('(prefers-color-scheme: dark)');
		const onChange = () => {
			const stored = localStorage.getItem('philament-theme') || 'system';
			if (stored === 'system') applyAppearance('system');
		};
		media.addEventListener('change', onChange);
		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.register('/sw.js').catch(() => {});
		}
		return () => media.removeEventListener('change', onChange);
	});

	$effect(() => {
		if (typeof window === 'undefined') return;
		applyAppearance(data.appearance);
	});

	const shareAlt = 'Phil-ament: track your 3D printing filament inventory from your phone';
</script>

<svelte:head>
	<meta property="og:title" content="Phil-ament" />
	<meta property="og:description" content="Track your 3D printing filament inventory from your phone." />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={data.pageUrl} />
	<meta property="og:image" content={data.imageUrl} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:type" content="image/jpeg" />
	<meta property="og:image:alt" content={shareAlt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:image" content={data.imageUrl} />
	<meta name="twitter:image:alt" content={shareAlt} />
</svelte:head>

<div class="app">
	<Header />
	{@render children()}
	<UndoToast />
</div>
