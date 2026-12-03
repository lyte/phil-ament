<script lang="ts">
	import { page } from '$app/stores';

	const path = $derived($page.url.pathname);
	const onHome = $derived(path === '/');
	const onLogin = $derived(path === '/login');
</script>

<header class="header">
	<div>
		{#if !onHome && !onLogin}
			<a class="icon-button" href="/" aria-label="Back">
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path
						d="M15 5 L8 12 L15 19"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
			</a>
		{/if}
	</div>
	<a class="logo-link" href="/" aria-label="Phil-ament home">
		<img class="logo logo-light" src="/logo-dark-on-light.svg" alt="" />
		<img class="logo logo-dark" src="/logo-white-on-dark.svg" alt="" />
	</a>
	<div>
		{#if !onLogin}
			<a
				class="icon-button"
				href="/settings"
				aria-label="Settings"
				aria-current={path.startsWith('/settings') ? 'page' : undefined}
			>
				<svg viewBox="0 0 110 115" aria-hidden="true">
					<path
						fill="currentColor"
						d="M102.18,48.77c-.29-1.53-1.42-2.75-2.91-3.15l-12.38-3.26c-2.13-.57-3.41-2.76-2.84-4.89,0,0,0-.02,0-.03l3.36-12.35c.4-1.49-.09-3.09-1.27-4.09-4.44-3.83-9.57-6.79-15.11-8.71-1.46-.52-3.08-.15-4.17.95l-9.02,9.07c-1.58,1.52-4.09,1.52-5.67,0l-9.02-9.09c-1.09-1.09-2.72-1.46-4.18-.94-5.54,1.93-10.67,4.88-15.11,8.72-1.17,1-1.66,2.59-1.26,4.09l3.36,12.34c.58,2.14-.68,4.33-2.81,4.91,0,0-.02,0-.03,0l-12.38,3.28c-1.49.39-2.63,1.62-2.91,3.14-1.1,5.77-1.1,11.69,0,17.45.28,1.52,1.42,2.75,2.91,3.15l12.37,3.26c2.14.56,3.41,2.75,2.85,4.89,0,0,0,.02,0,.02l-3.36,12.36c-.4,1.49.09,3.09,1.27,4.09,4.44,3.84,9.56,6.79,15.1,8.71,1.46.52,3.09.15,4.18-.96l9.01-9.04c1.59-1.53,4.09-1.53,5.68,0l9.02,9.08c1.09,1.1,2.71,1.47,4.18.95,5.54-1.93,10.67-4.89,15.1-8.72,1.19-1.01,1.68-2.61,1.27-4.11l-3.36-12.35c-.59-2.13.67-4.33,2.81-4.91,0,0,.02,0,.03,0l12.37-3.27c1.49-.4,2.63-1.62,2.91-3.15,1.1-5.76,1.1-11.68,0-17.44h0ZM55,71.49c-7.73,0-14-6.27-14-14s6.27-14,14-14,14,6.27,14,14S62.73,71.49,55,71.49Z"
					/>
				</svg>
			</a>
		{/if}
	</div>
</header>
