<script lang="ts">
	import { goto } from '$app/navigation';
	import RollGauge from '$lib/components/RollGauge.svelte';
	import Stepper from '$lib/components/Stepper.svelte';
	import Swatch from '$lib/components/Swatch.svelte';
	import { colorStops } from '$lib/colors';
	import { hotEndLabel, isLow } from '$lib/format';
	import { offerUndo } from '$lib/undo';

	let { data } = $props();
	let rollCount = $state(data.item.rollCount);
	let notes = $state(data.item.notes);
	let lowStockTracking = $state(data.item.lowStockTracking);
	let confirming = $state(false);
	let saving = $state(false);
	let error = $state('');

	$effect(() => {
		rollCount = data.item.rollCount;
		notes = data.item.notes;
		lowStockTracking = data.item.lowStockTracking;
	});

	const hotEnd = $derived(hotEndLabel(data.item));
	const low = $derived(isLow({ rollCount, lowStockTracking }));
	const stops = $derived(colorStops(data.item));
	const hexLabel = $derived(stops.length === 1 ? stops[0] : stops.join(' '));
	const kg = $derived((rollCount * (data.item.rollWeightG / 1000)).toFixed(1));

	async function save() {
		saving = true;
		error = '';
		const response = await fetch(`/api/inventory/${data.item.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ rollCount, notes, lowStockTracking })
		});
		saving = false;
		if (!response.ok) {
			error = 'Could not save.';
			return;
		}
		await goto(`/#item-${data.item.id}`);
	}

	async function remove() {
		saving = true;
		error = '';
		const response = await fetch(`/api/inventory/${data.item.id}`, { method: 'DELETE' });
		saving = false;
		if (!response.ok) {
			error = 'Could not delete.';
			return;
		}
		offerUndo({
			brandId: data.item.brandId,
			materialId: data.item.materialId,
			colorId: data.item.colorId,
			rollCount: data.item.rollCount,
			notes: data.item.notes,
			lowStockTracking: data.item.lowStockTracking
		});
		await goto('/');
	}
</script>

<svelte:head>
	<title>{data.item.colorName} · Phil-ament</title>
</svelte:head>

<main class="main plain">
	<div class="hero">
		<RollGauge wide rolls={rollCount} {low}>
			<Swatch
				wide
				hex={data.item.hex}
				multiColorHexes={data.item.multiColorHexes}
				multiColorDirection={data.item.multiColorDirection}
				materialName={data.item.materialName}
				colorName={data.item.colorName}
				label={data.item.colorName}
			/>
		</RollGauge>
		<h1>{data.item.colorName}</h1>
		<p class="sub">
			{data.item.brandName} · {data.item.materialName} · 1 kg rolls
		</p>
		<div class="hero-tags">
			<span class="pill cyan"><i></i>IN STOCK · {rollCount} {rollCount === 1 ? 'ROLL' : 'ROLLS'}</span>
			{#if lowStockTracking}
				<span class="pill amber"><i></i>LOW AT ≤ 1</span>
			{/if}
		</div>
	</div>

	<div class="specs">
		<div class="tile">
			<div class="k">Hot end</div>
			<div class="v" data-testid="hot-end">{hotEnd ?? '—'}{#if hotEnd}<small></small>{/if}</div>
		</div>
		<div class="tile">
			<div class="k">Color</div>
			<div class="v">
				<span class="color-chip">
					<Swatch
						hex={data.item.hex}
						multiColorHexes={data.item.multiColorHexes}
						multiColorDirection={data.item.multiColorDirection}
						materialName={data.item.materialName}
						colorName={data.item.colorName}
						size={16}
					/>
				</span>
				{hexLabel}
			</div>
		</div>
		<div class="tile">
			<div class="k">Total on hand</div>
			<div class="v">{kg}<small>kg</small></div>
		</div>
	</div>

	<form
		class="stack"
		onsubmit={(event) => {
			event.preventDefault();
			save();
		}}
	>
		<div class="panel rolls-panel">
			<div>
				<div class="k">Rolls on hand</div>
				<p class="hint">Whole 1 kg rolls</p>
			</div>
			<Stepper size="lg" value={rollCount} onchange={(next) => (rollCount = next)} />
		</div>
		<div class="panel switch-panel">
			<div>
				<span class="lbl2">Low inventory tracking</span>
				<p class="hint">Show Low on the list when this filament is down to 1 roll.</p>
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
		<label class="panel field">
			<span class="lbl2">Notes</span>
			<textarea class="notes" bind:value={notes} maxlength="2000" placeholder="Optional notes"></textarea>
		</label>
		{#if error}<p class="error">{error}</p>{/if}
		{#if confirming}
			<div class="confirm">
				<p>Delete this filament? You can undo it for a few seconds.</p>
				<div class="actions">
					<button class="button" type="button" disabled={saving} onclick={remove}>Delete</button>
					<button class="button secondary" type="button" onclick={() => (confirming = false)}>Cancel</button>
				</div>
			</div>
		{:else}
			<div class="save-row">
				<button class="button with-icon" type="submit" data-testid="save-item" disabled={saving}>
					{#if !saving}
						<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<path d="M20 6 9 17l-5-5" />
						</svg>
					{/if}
					{saving ? 'Saving…' : 'Save'}
				</button>
				<button class="icon-danger" type="button" aria-label="Delete item" onclick={() => (confirming = true)}>
					<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
						<path d="M3 6h18" />
						<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
						<path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
					</svg>
				</button>
			</div>
		{/if}
	</form>
</main>
