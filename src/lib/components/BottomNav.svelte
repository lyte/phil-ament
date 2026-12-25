<script lang="ts">
	import { page } from '$app/stores';

	const path = $derived($page.url.pathname);
	const onInventory = $derived(path === '/');
	const onSettings = $derived(path.startsWith('/settings') && $page.url.hash !== '#import-export');
	const onImport = $derived(path.startsWith('/settings') && $page.url.hash === '#import-export');
	const onAdd = $derived(path.startsWith('/add'));
</script>

<nav class="bottom-nav" aria-label="Primary">
	<a class="nv" class:on={onInventory} href="/" aria-current={onInventory ? 'page' : undefined}>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
			<path d="m22 12.5-9.17 4.16a2 2 0 0 1-1.66 0L2 12.5" />
			<path d="m22 17.5-9.17 4.16a2 2 0 0 1-1.66 0L2 17.5" />
		</svg>
		<span>Inventory</span>
	</a>
	<a class="nv" href="/add?scan=1">
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M3 7V5a2 2 0 0 1 2-2h2" />
			<path d="M17 3h2a2 2 0 0 1 2 2v2" />
			<path d="M21 17v2a2 2 0 0 1-2 2h-2" />
			<path d="M7 21H5a2 2 0 0 1-2-2v-2" />
			<path d="M7 8v8" />
			<path d="M10 8v8" />
			<path d="M13 8v8" />
			<path d="M17 8v8" />
		</svg>
		<span>Scan</span>
	</a>
	<a class="fab" href="/add" aria-label="Add filament" data-testid="add-filament" aria-current={onAdd ? 'page' : undefined}>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M5 12h14" />
			<path d="M12 5v14" />
		</svg>
	</a>
	<a class="nv" class:on={onImport} href="/settings#import-export" aria-current={onImport ? 'page' : undefined}>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
			<path d="m17 8-5-5-5 5" />
			<path d="M12 3v12" />
		</svg>
		<span>Import</span>
	</a>
	<a class="nv" class:on={onSettings} href="/settings" aria-current={onSettings ? 'page' : undefined}>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
			<circle cx="12" cy="12" r="3" />
		</svg>
		<span>Settings</span>
	</a>
</nav>
