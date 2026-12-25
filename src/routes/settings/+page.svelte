<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import Swatch from '$lib/components/Swatch.svelte';
	import { summaryLine } from '$lib/format';
	import type { ImportPreview } from '$lib/import-file';
	import { applyAppearance } from '$lib/theme';
	import type { Appearance, MaterialsMode } from '$lib/types';

	let { data } = $props();
	let authDraft = $state(data.authEnabled);
	let password = $state('');
	let confirmPassword = $state('');
	let currentPassword = $state('');
	let newPassword = $state('');
	let message = $state('');
	let error = $state('');
	let busy = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);
	let pendingFile = $state<File | null>(null);
	let preview = $state<ImportPreview | null>(null);
	let importError = $state('');
	let importMessage = $state('');
	let importing = $state(false);
	let confirmingReplace = $state(false);

	const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

	$effect(() => {
		authDraft = data.authEnabled;
	});

	onMount(() => {
		if (location.hash === '#import-export') {
			document.getElementById('import-export')?.scrollIntoView({ block: 'start' });
		}
	});

	async function patch(body: Record<string, unknown>) {
		busy = true;
		error = '';
		message = '';
		const response = await fetch('/api/settings', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		const payload = await response.json().catch(() => ({}));
		busy = false;
		if (!response.ok) {
			error = payload.error ?? 'Could not save settings.';
			return false;
		}
		await invalidateAll();
		return true;
	}

	async function setAppearance(appearance: Appearance) {
		applyAppearance(appearance);
		await patch({ appearance });
	}

	async function setMaterials(materialsMode: MaterialsMode) {
		await patch({ materialsMode });
	}

	async function enableLogin() {
		if (password !== confirmPassword) {
			error = 'Those passwords do not match.';
			return;
		}
		const ok = await patch({ authEnabled: true, password });
		if (ok) {
			password = '';
			confirmPassword = '';
			message = 'Login is on.';
		}
	}

	async function disableLogin() {
		const ok = await patch({ authEnabled: false });
		if (ok) message = 'Login is off.';
	}

	async function updatePassword() {
		const ok = await patch({ currentPassword, newPassword });
		if (ok) {
			currentPassword = '';
			newPassword = '';
			message = 'Password updated.';
		}
	}

	function download(format: 'csv' | 'json') {
		window.location.href = `/api/export?format=${format}`;
	}

	async function onFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0] ?? null;
		input.value = '';
		preview = null;
		pendingFile = null;
		confirmingReplace = false;
		importError = '';
		importMessage = '';
		if (!file) return;
		if (!/\.(csv|json)$/i.test(file.name)) {
			importError = 'Import a .csv or .json file.';
			return;
		}
		if (file.size === 0) {
			importError = 'That file is empty.';
			return;
		}
		if (file.size > MAX_IMPORT_BYTES) {
			importError = 'That file is too large. Import files need to be 2 MB or smaller.';
			return;
		}
		importing = true;
		const form = new FormData();
		form.set('file', file);
		form.set('mode', 'preview');
		const response = await fetch('/api/import', { method: 'POST', body: form });
		const payload = await response.json().catch(() => ({}));
		importing = false;
		if (!response.ok) {
			importError = payload.error ?? 'That file could not be read.';
			return;
		}
		pendingFile = file;
		preview = payload as ImportPreview;
	}

	async function commitImport(mode: 'add' | 'replace') {
		if (!pendingFile || !preview || preview.summary.items === 0) return;
		importing = true;
		importError = '';
		const form = new FormData();
		form.set('file', pendingFile);
		form.set('mode', mode);
		const response = await fetch('/api/import', { method: 'POST', body: form });
		const payload = await response.json().catch(() => ({}));
		importing = false;
		if (!response.ok) {
			importError = payload.error ?? 'That file could not be imported.';
			confirmingReplace = false;
			return;
		}
		const summary = summaryLine(payload.rolls, payload.items);
		const skipped =
			payload.skipped === 1 ? ' 1 row was skipped.' : payload.skipped > 1 ? ` ${payload.skipped} rows were skipped.` : '';
		importMessage = mode === 'replace' ? `Replaced your inventory with ${summary}.${skipped}` : `Added ${summary}.${skipped}`;
		preview = null;
		pendingFile = null;
		confirmingReplace = false;
		await invalidateAll();
	}
</script>

<svelte:head>
	<title>Settings · Phil-ament</title>
</svelte:head>

<main class="main plain stack">
	<section class="panel">
		<h2>Appearance</h2>
		<div class="segmented" role="radiogroup" aria-label="Appearance">
			<button type="button" role="radio" data-testid="theme-system" aria-checked={data.appearance === 'system'} onclick={() => setAppearance('system')}>System</button>
			<button type="button" role="radio" data-testid="theme-light" aria-checked={data.appearance === 'light'} onclick={() => setAppearance('light')}>Light</button>
			<button type="button" role="radio" data-testid="theme-dark" aria-checked={data.appearance === 'dark'} onclick={() => setAppearance('dark')}>Dark</button>
		</div>
	</section>

	<section class="panel">
		<h2>Materials</h2>
		<div class="segmented" role="radiogroup" aria-label="Materials">
			<button type="button" role="radio" data-testid="materials-basic" aria-checked={data.materialsMode === 'basic'} onclick={() => setMaterials('basic')}>Basic</button>
			<button type="button" role="radio" data-testid="materials-full" aria-checked={data.materialsMode === 'full'} onclick={() => setMaterials('full')}>Full</button>
		</div>
		<p class="hint">
			Basic shows PLA, PETG, TPU, ABS, and their variants. Full shows every material in the catalog.
		</p>
	</section>

	<section class="panel">
		<h2>Login</h2>
		<div class="switch-row">
			<p class="hint" style="margin: 0;">
				{data.authEnabled
					? 'A password is required on this server.'
					: 'Off. Anyone on your network can open this app.'}
			</p>
			<button
				type="button"
				class="switch"
				role="switch"
				aria-checked={authDraft}
				aria-label="Require login"
				onclick={() => (authDraft = !authDraft)}
			>
				<span></span>
			</button>
		</div>
		{#if !data.authEnabled && authDraft}
			<label class="field" style="margin-top: 12px;">
				<span class="field-label">Password</span>
				<input class="text-input" type="password" autocomplete="new-password" bind:value={password} />
			</label>
			<label class="field">
				<span class="field-label">Confirm password</span>
				<input class="text-input" type="password" autocomplete="new-password" bind:value={confirmPassword} />
			</label>
			<button class="button" type="button" disabled={busy} onclick={enableLogin}>Turn on login</button>
			<p class="hint">The password is stored as a hash. At least 8 characters.</p>
		{/if}
		{#if data.authEnabled}
			<label class="field" style="margin-top: 12px;">
				<span class="field-label">Current password</span>
				<input class="text-input" type="password" autocomplete="current-password" bind:value={currentPassword} />
			</label>
			<label class="field">
				<span class="field-label">New password</span>
				<input class="text-input" type="password" autocomplete="new-password" bind:value={newPassword} />
			</label>
			<button class="button secondary" type="button" disabled={busy} onclick={updatePassword}>Update password</button>
			<button class="danger" type="button" disabled={busy} onclick={disableLogin}>Turn off login</button>
		{/if}
	</section>

	<section class="panel" id="import-export" data-testid="import-export">
		<h2>Import and export</h2>
		<p class="hint">Import a Phil-ament CSV or JSON file, or a Spoolman export of spools or filaments.</p>
		<div class="actions">
			<button class="button" type="button" data-testid="import-open" disabled={importing} onclick={() => fileInput?.click()}>
				{importing ? 'Working…' : 'Import'}
			</button>
			<input
				bind:this={fileInput}
				class="visually-hidden"
				type="file"
				accept=".csv,.json,text/csv,application/json"
				aria-label="Import CSV or JSON file"
				data-testid="import-file"
				onchange={onFile}
			/>
			<button class="button secondary" type="button" onclick={() => download('csv')}>Download CSV</button>
			<button class="button secondary" type="button" onclick={() => download('json')}>Download JSON</button>
		</div>
		{#if importError}<p class="error" data-testid="import-error">{importError}</p>{/if}
		{#if importMessage}<p class="hint" data-testid="import-message">{importMessage}</p>{/if}
		{#if preview}
			<div class="import-preview" data-testid="import-preview">
				<p data-testid="import-summary">
					{summaryLine(preview.summary.rolls, preview.summary.items)} · {preview.sourceLabel}
				</p>
				{#if preview.summary.items > 0}
					<p class="hint">
						{preview.summary.matched} from the catalog, {preview.summary.custom} custom.
					</p>
				{/if}
				{#if preview.weightRule}<p class="hint">{preview.weightRule}</p>{/if}
				{#if preview.summary.limited}
					<p class="hint">A color can hold at most 999 rolls. Extra rolls were not counted.</p>
				{/if}
				{#if preview.samples.length}
					<ul class="import-samples">
						{#each preview.samples as sample}
							<li class="import-sample">
								<Swatch hex={sample.hex} multiColorDirection={sample.multiColorDirection} materialName={sample.material} colorName={sample.color} size={28} />
								<span class="text">
									<span class="title">{sample.color}</span>
									<span class="row-meta">
										{sample.brand} · {sample.material}{sample.custom ? ' · Custom' : ''}
									</span>
									{#if sample.notes}<span class="note">{sample.notes.split('\n')[0]}</span>{/if}
								</span>
								<span class="import-count">{sample.rollCount}</span>
							</li>
						{/each}
					</ul>
					{#if preview.summary.items > preview.samples.length}
						<p class="hint">Showing {preview.samples.length} of {preview.summary.items}.</p>
					{/if}
				{/if}
				{#if preview.skipped.length}
					<div>
						<p class="field-label">Skipped</p>
						<ul class="import-skipped">
							{#each preview.skipped.slice(0, 6) as skip}
								<li>Row {skip.row}: {skip.reason}</li>
							{/each}
							{#if preview.summary.skipped > 6}
								<li>And {preview.summary.skipped - 6} more.</li>
							{/if}
						</ul>
					</div>
				{/if}
				{#if preview.summary.items === 0}
					<p class="hint">Nothing in this file can be imported.</p>
				{:else if confirmingReplace}
					<div class="confirm" data-testid="import-replace-dialog">
						<p>Replace your inventory with this file? The rolls you have now will be removed.</p>
						<div class="actions">
							<button class="button danger" type="button" data-testid="import-replace-confirm" disabled={importing} onclick={() => commitImport('replace')}>
								Replace inventory
							</button>
							<button class="button secondary" type="button" disabled={importing} onclick={() => (confirmingReplace = false)}>
								Cancel
							</button>
						</div>
					</div>
				{:else}
					<p class="hint">Add combines quantities for the same brand, material, and color.</p>
					<button class="button" type="button" data-testid="import-add" disabled={importing} onclick={() => commitImport('add')}>
						Add to my inventory
					</button>
					<button class="button danger" type="button" data-testid="import-replace" disabled={importing} onclick={() => (confirmingReplace = true)}>
						Replace my inventory
					</button>
				{/if}
			</div>
		{/if}
	</section>

	<section class="panel about">
		<h2>About</h2>
		<p>Phil-ament {data.version}</p>
		<p class="hint">by futuristicvlad</p>
		<p class="hint">
			Colors and hot-end temperatures are seeded from
			<a href="https://github.com/Donkie/SpoolmanDB">SpoolmanDB</a>
			by Donkie and contributors, under the MIT License.
		</p>
		<p><a href="https://github.com/lyte/phil-ament">GitHub</a></p>
	</section>

	{#if error}<p class="error">{error}</p>{/if}
	{#if message}<p class="hint">{message}</p>{/if}

	<section class="panel donate">
		<h2>Donate</h2>
		<p>
			If you like this project and want to donate click a link below. Regardless this is provided FREE to all and donating below will not unlock any hidden features but will gain my overwhelming appreciation and help support the continued maintenance and future development.
		</p>
		<div class="donate-links">
			<a
				class="button"
				href="https://www.paypal.com/paypalme/vladhernandez/5"
				target="_blank"
				rel="noopener noreferrer"
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path
						d="M4.5 9h11.2v5.2a3.6 3.6 0 0 1-3.6 3.6H8.1a3.6 3.6 0 0 1-3.6-3.6V9z"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linejoin="round"
					/>
					<path
						d="M15.7 10.2h1.2a2.2 2.2 0 0 1 0 4.4h-1.2"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
					<path
						d="M7.2 5.2v1.6M10.2 4.2v2.2M13.2 5.2v1.6"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linecap="round"
					/>
				</svg>
				Buy me a Coffee
			</a>
			<a
				class="button"
				href="https://www.paypal.com/paypalme/vladhernandez/20"
				target="_blank"
				rel="noopener noreferrer"
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path
						d="M4 10.2c0-3 3.6-5.2 8-5.2s8 2.2 8 5.2H4z"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linejoin="round"
					/>
					<circle cx="8" cy="7.2" r="0.65" fill="currentColor" />
					<circle cx="12" cy="6.3" r="0.65" fill="currentColor" />
					<circle cx="16" cy="7.2" r="0.65" fill="currentColor" />
					<path
						d="M3.6 12.6q1.4-1.2 2.8 0t2.8 0t2.8 0t2.8 0t2.8 0"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
					<path
						d="M4.2 15.5h15.6"
						fill="none"
						stroke="currentColor"
						stroke-width="2.2"
						stroke-linecap="round"
					/>
					<path
						d="M5 17.2h14c0 2-2.8 3.5-7 3.5s-7-1.5-7-3.5z"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linejoin="round"
					/>
				</svg>
				Buy me Lunch
			</a>
		</div>
	</section>
</main>
