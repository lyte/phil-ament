<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import FamilyBar from '$lib/components/FamilyBar.svelte';
	import RollGauge from '$lib/components/RollGauge.svelte';
	import StatsBar from '$lib/components/StatsBar.svelte';
	import Stepper from '$lib/components/Stepper.svelte';
	import Swatch from '$lib/components/Swatch.svelte';
	import { isLow } from '$lib/format';
	import { matchesChip, matchesSearch, materialChips } from '$lib/filters';
	import { inventoryStats, stockByFamily } from '$lib/stats';
	import type { InventoryItem } from '$lib/types';

	let { data } = $props();
	let items = $state<InventoryItem[]>(data.items.map((item) => ({ ...item })));
	let query = $state('');
	let chip = $state('all');
	let error = $state('');
	let searchEl = $state<HTMLInputElement | null>(null);

	$effect(() => {
		items = data.items.map((item) => ({ ...item }));
	});

	const chips = $derived(materialChips(items));
	const visible = $derived(
		items.filter((item) => matchesChip(item, chip) && matchesSearch(item, query))
	);
	const stats = $derived(inventoryStats(visible));
	const families = $derived(stockByFamily(visible));

	$effect(() => {
		if (!chips.some((entry) => entry.id === chip)) chip = 'all';
	});

	onMount(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
			event.preventDefault();
			searchEl?.focus();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	const desired = new Map<number, number>();
	const inflight = new Set<number>();

	async function pump(id: number) {
		if (inflight.has(id)) return;
		inflight.add(id);
		try {
			while (desired.has(id)) {
				const target = desired.get(id)!;
				desired.delete(id);
				const response = await fetch(`/api/inventory/${id}`, {
					method: 'PATCH',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ rollCount: target })
				});
				if (!response.ok) throw new Error('update failed');
				const body = await response.json();
				if (!desired.has(id)) {
					items = items.map((item) => (item.id === id ? body.item : item));
				}
			}
			error = '';
		} catch {
			error = 'Could not update the count.';
			await invalidateAll();
		} finally {
			inflight.delete(id);
			if (desired.has(id)) pump(id);
		}
	}

	function setCount(item: InventoryItem, next: number) {
		items = items.map((row) => (row.id === item.id ? { ...row, rollCount: next } : row));
		desired.set(item.id, next);
		pump(item.id);
	}
</script>

<svelte:head>
	<title>Phil-ament</title>
</svelte:head>

<main class="main">
	<div class="inventory-tools">
		<label class="search-wrap">
			<span class="visually-hidden">Search brand, type, or color</span>
			<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8">
				<circle cx="11" cy="11" r="7" />
				<path d="m20 20-3.5-3.5" />
			</svg>
			<input
				class="search"
				type="search"
				placeholder="Search brand, type, or color"
				bind:value={query}
				bind:this={searchEl}
			/>
		</label>
		<a class="add-inline" href="/add" data-testid="add-filament-desktop">+ Add filament</a>
	</div>
	<div class="chips" role="toolbar" aria-label="Material">
		{#each chips as entry (entry.id)}
			<button
				type="button"
				class="chip"
				class:lowf={entry.id === 'low'}
				aria-pressed={chip === entry.id}
				onclick={() => (chip = entry.id)}
			>
				{entry.label}
				<small>{entry.count}</small>
			</button>
		{/each}
	</div>
	<div class="mobile-only">
		<StatsBar {stats} />
	</div>
	<div class="desktop-only">
		<StatsBar {stats} desktop />
		<FamilyBar {families} rolls={stats.rolls} />
	</div>
	{#if error}<p class="error">{error}</p>{/if}
	{#if visible.length === 0}
		<p class="empty">
			{items.length === 0 ? 'No filament yet. Add a roll to start counting.' : 'Nothing matches that search.'}
		</p>
	{:else}
		<ul class="rows mobile-only">
			{#each visible as item (item.id)}
				<li class="row" id="item-{item.id}">
					<a class="row-link" href="/item/{item.id}">
						<RollGauge rolls={item.rollCount} low={isLow(item)} size={74}>
							<Swatch
								hex={item.hex}
								multiColorHexes={item.multiColorHexes}
								multiColorDirection={item.multiColorDirection}
								materialName={item.materialName}
								colorName={item.colorName}
								size={48}
							/>
						</RollGauge>
						<span class="row-text">
							<span class="row-title">
								{item.colorName}
								{#if isLow(item)}<span class="low">Low</span>{/if}
							</span>
							<span class="row-meta">{item.brandName} · {item.materialName}</span>
						</span>
					</a>
					<Stepper value={item.rollCount} onchange={(next) => setCount(item, next)} />
				</li>
			{/each}
		</ul>
		<div class="desk-grid desktop-only">
			{#each visible as item (item.id)}
				<a class="desk-card" href="/item/{item.id}" id="desk-item-{item.id}">
					{#if isLow(item)}<span class="tag low">Low</span>{/if}
					<RollGauge rolls={item.rollCount} low={isLow(item)} size={92}>
						<Swatch
							hex={item.hex}
							multiColorHexes={item.multiColorHexes}
							multiColorDirection={item.multiColorDirection}
							materialName={item.materialName}
							colorName={item.colorName}
							size={60}
						/>
					</RollGauge>
					<div class="n">{item.colorName}</div>
					<div class="m">{item.brandName} · {item.materialName}</div>
					<div class="c">×{item.rollCount} · {item.rollCount} kg</div>
				</a>
			{/each}
		</div>
	{/if}
</main>
