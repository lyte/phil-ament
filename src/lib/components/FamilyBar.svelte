<script lang="ts">
	import type { FamilyStock } from '$lib/stats';

	let { families, rolls }: { families: FamilyStock[]; rolls: number } = $props();

	const colors: Record<string, string> = {
		pla: '#38BDF8',
		petg: '#7DD3FC',
		tpu: '#F59E0B',
		abs: '#A78BFA',
		other: '#94A3B8'
	};
</script>

{#if families.length}
	<div class="family-bar" data-testid="family-bar">
		<div class="k">
			<span>Stock by material family</span>
			<span>{rolls} {rolls === 1 ? 'roll' : 'rolls'}</span>
		</div>
		<div class="bar">
			{#each families as family (family.family)}
				<div
					style:width="{rolls ? (family.rolls / rolls) * 100 : 0}%"
					style:background={colors[family.family]}
					style:box-shadow="0 0 10px {colors[family.family]}66"
				></div>
			{/each}
		</div>
		<div class="legend">
			{#each families as family (family.family)}
				<span>
					<i style:background={colors[family.family]}></i>
					{family.label} · {family.rolls}
				</span>
			{/each}
		</div>
	</div>
{/if}
