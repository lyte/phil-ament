<script lang="ts">
	import { page } from '$app/stores';

	const path = $derived($page.url.pathname);
	const onHome = $derived(path === '/');
	const onLogin = $derived(path === '/login');
	const onItem = $derived(path.startsWith('/item/'));
	const itemId = $derived(onItem ? path.split('/')[2] : '');
	const itemLabel = $derived(itemId ? `Item · ${itemId.padStart(2, '0')}` : '');
</script>

<header class="header" class:home={onHome}>
	<div class="header-side">
		{#if !onHome && !onLogin}
			<a class="icon-button framed" href="/" aria-label="Back">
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
	{#if onItem}
		<p class="ah-title">{itemLabel}</p>
	{:else}
		<a class="logo-link" href="/" aria-label="Phil-ament home">
			<img class="logo logo-light" src="/logo-dark-on-light.svg" alt="" />
			<img class="logo logo-dark" src="/logo-white-on-dark.svg" alt="" />
		</a>
	{/if}
	<div class="header-side end">
		{#if !onLogin}
			<a
				class="icon-button framed"
				href="/settings"
				aria-label="Settings"
				aria-current={path.startsWith('/settings') ? 'page' : undefined}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
					<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
					<circle cx="12" cy="12" r="3" />
				</svg>
			</a>
		{/if}
	</div>
</header>
