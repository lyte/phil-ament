<script lang="ts">
	import { padCount, type InventoryStats } from '$lib/stats';

	let { stats, desktop = false }: { stats: InventoryStats; desktop?: boolean } = $props();
</script>

<div class="stats" class:desktop data-testid="inventory-stats">
	<div class="stat">
		<div class="k">Rolls</div>
		<div class="v">{stats.rolls}<small>· {stats.kg} kg</small></div>
	</div>
	<div class="stat">
		<div class="k">Items</div>
		<div class="v">{stats.items}</div>
	</div>
	{#if desktop}
		<div class="stat">
			<div class="k">Brands</div>
			<div class="v">{stats.brands}</div>
		</div>
	{/if}
	<div class="stat amber">
		<div class="k">Low stock</div>
		<div class="v">{padCount(stats.low)}</div>
	</div>
</div>
