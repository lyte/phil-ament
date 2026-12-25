<script lang="ts">
	import type { FamilyStock } from '$lib/stats';

	let { families, rolls }: { families: FamilyStock[]; rolls: number } = $props();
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
					style:background="var(--bar-{family.tone})"
					style:box-shadow="0 0 10px color-mix(in srgb, var(--bar-{family.tone}) 40%, transparent)"
				></div>
			{/each}
		</div>
		<div class="legend">
			{#each families as family (family.family)}
				<span>
					<i style:background="var(--bar-{family.tone})"></i>
					{family.label} · {family.rolls}
				</span>
			{/each}
		</div>
	</div>
{/if}
