<script lang="ts">
	import { goto } from '$app/navigation';
	import { tick } from 'svelte';
	import ColorEditor from '$lib/components/ColorEditor.svelte';
	import Stepper from '$lib/components/Stepper.svelte';
	import { colorBackground, kindOfColor, parseHexList, type ColorKind } from '$lib/colors';
	import { matchesColorName } from '$lib/filters';
	import type { Color, Material } from '$lib/types';

	let { data } = $props();
	let brandId = $state<number | null>(data.brandId);
	let materialId = $state<number | null>(data.materialId);
	let materials = $state<Material[]>(data.materials);
	let colors = $state<Color[]>(data.colors);
	let colorQuery = $state('');
	let colorId = $state<number | null>(null);
	let rollCount = $state(1);
	let lowStockTracking = $state(false);
	let loading = $state(false);
	let saving = $state(false);
	let savingColor = $state(false);
	let deleting = $state(false);
	let error = $state('');
	let deleteError = $state('');
	let pendingDelete = $state<Color | null>(null);
	let editor = $state<{
		key: string;
		id: number | null;
		name: string;
		kind: ColorKind;
		stops: string[];
	} | null>(null);

	$effect(() => {
		brandId = data.brandId;
		materialId = data.materialId;
		materials = data.materials;
		colors = data.colors;
	});

	async function loadBrand(nextBrand: number, preferredMaterial?: number | null) {
		loading = true;
		error = '';
		const response = await fetch(`/api/catalog?brandId=${nextBrand}`);
		loading = false;
		if (!response.ok) {
			error = 'Could not load colors.';
			return;
		}
		const body = await response.json();
		const mode = data.materialsMode;
		const brandColors = body.colors as Color[];
		const universal = brandColors.some((color) => color.materialId == null);
		const materialIds = new Set(brandColors.map((color) => color.materialId));
		const nextMaterials = (body.materials as Material[]).filter((material) => {
			if (mode === 'basic' && !material.basic) return false;
			return universal || materialIds.has(material.id);
		});
		materials = nextMaterials;
		const stillThere = nextMaterials.some((material) => material.id === preferredMaterial);
		materialId = stillThere ? (preferredMaterial ?? null) : (nextMaterials[0]?.id ?? null);
		colors = brandColors.filter(
			(color) => color.materialId == null || color.materialId === materialId
		);
		colorId = null;
	}

	const visibleColors = $derived(
		[...colors.filter((color) => matchesColorName(color.name, colorQuery))].sort(
			(a, b) => Number(b.isCustom) - Number(a.isCustom)
		)
	);
	const selectedCustom = $derived(colors.find((color) => color.id === colorId && color.isCustom) ?? null);

	function closeEditor() {
		editor = null;
		error = '';
	}

	function onBrand(next: number) {
		brandId = next;
		colorQuery = '';
		pendingDelete = null;
		closeEditor();
		loadBrand(next, materialId);
	}

	function onMaterial(next: number) {
		materialId = next;
		colorId = null;
		colorQuery = '';
		pendingDelete = null;
		closeEditor();
		if (brandId == null) return;
		loading = true;
		fetch(`/api/catalog?brandId=${brandId}&materialId=${next}`)
			.then((response) => response.json())
			.then((body) => {
				colors = body.colors;
			})
			.catch(() => {
				error = 'Could not load colors.';
			})
			.finally(() => {
				loading = false;
			});
	}

	async function refreshColors() {
		if (brandId == null) return;
		const material = materialId == null ? '' : `&materialId=${materialId}`;
		const response = await fetch(`/api/catalog?brandId=${brandId}${material}`);
		if (!response.ok) {
			error = 'Could not load colors.';
			return;
		}
		const body = await response.json();
		colors = body.colors;
	}

	function startAdd() {
		if (brandId == null || materialId == null) return;
		pendingDelete = null;
		error = '';
		editor = { key: `new-${Date.now()}`, id: null, name: '', kind: 'solid', stops: ['#E23B3B'] };
	}

	function startEdit() {
		if (!selectedCustom) return;
		const stops = parseHexList(selectedCustom.multiColorHexes || selectedCustom.hex);
		pendingDelete = null;
		error = '';
		editor = {
			key: `edit-${selectedCustom.id}`,
			id: selectedCustom.id,
			name: selectedCustom.name,
			kind: kindOfColor(selectedCustom),
			stops: stops.length ? stops : ['#888888']
		};
	}

	async function saveColor(value: { name: string; kind: ColorKind; stops: string[] }) {
		if (brandId == null || materialId == null || !editor) return;
		savingColor = true;
		error = '';
		const response = await fetch(editor.id ? `/api/colors/${editor.id}` : '/api/colors', {
			method: editor.id ? 'PATCH' : 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ brandId, materialId, name: value.name, kind: value.kind, stops: value.stops })
		});
		savingColor = false;
		if (!response.ok) {
			const body = await response.json().catch(() => ({}));
			error = body.error ?? 'Could not save that color.';
			return;
		}
		const body = await response.json();
		editor = null;
		colorQuery = '';
		await refreshColors();
		colorId = body.color.id;
		await tick();
		document.querySelector(`[data-color-id="${body.color.id}"]`)?.scrollIntoView({ block: 'nearest' });
	}

	async function removeColor() {
		if (!pendingDelete) return;
		deleting = true;
		deleteError = '';
		const id = pendingDelete.id;
		const response = await fetch(`/api/colors/${id}`, { method: 'DELETE' });
		deleting = false;
		if (!response.ok) {
			const body = await response.json().catch(() => ({}));
			deleteError = body.error ?? 'Could not delete that color.';
			return;
		}
		if (colorId === id) colorId = null;
		pendingDelete = null;
		await refreshColors();
	}

	async function add() {
		if (editor || brandId == null || materialId == null || colorId == null) return;
		saving = true;
		error = '';
		const response = await fetch('/api/inventory', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ brandId, materialId, colorId, rollCount, lowStockTracking })
		});
		saving = false;
		if (!response.ok) {
			const body = await response.json().catch(() => ({}));
			error = body.error ?? 'Could not add that filament.';
			return;
		}
		const body = await response.json();
		await goto(`/#item-${body.item.id}`);
	}
</script>

<svelte:head>
	<title>Add filament · Phil-ament</title>
</svelte:head>

<main class="main" class:plain={editor != null}>
	<form
		class="stack"
		onsubmit={(event) => {
			event.preventDefault();
			add();
		}}
	>
		<label class="field">
			<span class="field-label">Brand</span>
			<span class="select-wrap">
				<select class="select" value={brandId ?? ''} onchange={(event) => onBrand(Number(event.currentTarget.value))}>
					{#each data.brands as brand (brand.id)}
						<option value={brand.id}>{brand.name}</option>
					{/each}
				</select>
			</span>
		</label>

		<label class="field">
			<span class="field-label">Type</span>
			{#if materials.length === 0}
				<p class="hint">No materials for this brand in the current Materials setting.</p>
			{:else}
				<span class="select-wrap">
					<select
						class="select"
						value={materialId ?? ''}
						onchange={(event) => onMaterial(Number(event.currentTarget.value))}
					>
						{#each materials as material (material.id)}
							<option value={material.id}>{material.name}</option>
						{/each}
					</select>
				</span>
			{/if}
		</label>

		<div class="field">
			<div class="field-head">
				<span class="field-label">{editor ? (editor.id ? 'Edit color' : 'Add color') : 'Color'}</span>
				{#if !editor}
					<span class="field-actions">
						{#if selectedCustom && !pendingDelete}
							<button type="button" class="linkish" data-testid="edit-color" onclick={startEdit}>Edit</button>
							<button
								type="button"
								class="linkish danger-text"
								data-testid="delete-color"
								onclick={() => {
									pendingDelete = selectedCustom;
									deleteError = '';
								}}
							>
								Delete
							</button>
						{/if}
						<button
							type="button"
							class="linkish"
							data-testid="add-color"
							disabled={brandId == null || materialId == null}
							onclick={startAdd}
						>
							Add color
						</button>
					</span>
				{/if}
			</div>
			{#if editor}
				{#key editor.key}
					<ColorEditor
						mode={editor.id ? 'edit' : 'create'}
						initialName={editor.name}
						initialKind={editor.kind}
						initialStops={editor.stops}
						saving={savingColor}
						{error}
						oncancel={closeEditor}
						onsave={saveColor}
					/>
				{/key}
			{:else}
				<div class="color-search">
					<input
						class="search"
						type="search"
						data-testid="color-search"
						placeholder="Search colors"
						aria-label="Search colors"
						autocomplete="off"
						autocorrect="off"
						spellcheck="false"
						bind:value={colorQuery}
						onkeydown={(event) => {
							if (event.key === 'Enter') event.preventDefault();
						}}
					/>
					<button
						type="button"
						class="color-search-clear"
						aria-label="Clear color search"
						hidden={colorQuery.length === 0}
						onclick={() => (colorQuery = '')}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path
								d="M6 6 L18 18 M18 6 L6 18"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
							/>
						</svg>
					</button>
				</div>
				<div class="color-results">
					{#if loading}
						<p class="hint">Loading colors…</p>
					{:else if colors.length === 0}
						<p class="hint">No colors for this brand and type.</p>
					{:else if visibleColors.length === 0}
						<p class="hint" data-testid="color-empty">No colors match</p>
					{:else}
						<div class="swatch-grid" data-testid="swatch-grid">
							{#each visibleColors as color (color.id)}
								<button
									type="button"
									class="swatch"
									data-testid="color-option"
									data-color-id={color.id}
									data-custom={color.isCustom ? 'true' : 'false'}
									data-direction={color.multiColorDirection ?? ''}
									aria-pressed={colorId === color.id}
									title={color.isCustom ? `${color.name} (custom)` : color.name}
									onclick={() => {
										colorId = color.id;
										pendingDelete = null;
									}}
								>
									<span class="dot dot-lg" style:background={colorBackground(color)}></span>
									<span class="swatch-name">{color.name}</span>
									{#if color.isCustom}<span class="swatch-tag">Custom</span>{/if}
								</button>
							{/each}
						</div>
					{/if}
				</div>
				{#if pendingDelete}
					<div class="confirm" data-testid="delete-color-confirm">
						<p>Delete {pendingDelete.name}?</p>
						{#if deleteError}<p class="error">{deleteError}</p>{/if}
						<div class="actions">
							<button class="button" type="button" data-testid="confirm-delete-color" disabled={deleting} onclick={removeColor}>
								{deleting ? 'Deleting…' : 'Delete'}
							</button>
							<button class="button secondary" type="button" disabled={deleting} onclick={() => (pendingDelete = null)}>
								Cancel
							</button>
						</div>
					</div>
				{/if}
				{#if error}<p class="error">{error}</p>{/if}
			{/if}
		</div>

		<div class="field">
			<span class="field-label">Rolls</span>
			<Stepper size="lg" min={1} value={rollCount} onchange={(next) => (rollCount = next)} />
		</div>

		<div class="switch-row">
			<div>
				<span class="field-label">Low inventory tracking</span>
				<p class="hint">Flag this filament at 1 roll or fewer.</p>
			</div>
			<button
				type="button"
				class="switch"
				role="switch"
				data-testid="low-tracking"
				aria-checked={lowStockTracking}
				aria-label="Low inventory tracking"
				onclick={() => (lowStockTracking = !lowStockTracking)}
			>
				<span></span>
			</button>
		</div>
	</form>
</main>

{#if !editor}
	<div class="dock">
		<button
			class="button"
			type="button"
			data-testid="add-submit"
			disabled={saving || colorId == null}
			onclick={add}
		>
			{saving ? 'Adding…' : colorId == null ? 'Choose a color' : 'Add to inventory'}
		</button>
		<p class="hint">If this filament is already in your inventory, the new rolls are added to its count.</p>
	</div>
{/if}
