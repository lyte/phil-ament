<script lang="ts">
	import { colorStops } from '$lib/colors';
	import { inferFinish, isDarkHex, isLightHex, type Finish } from '$lib/finish';

	let {
		hex,
		multiColorHexes = null,
		multiColorDirection = null,
		materialName = '',
		colorName = '',
		finish,
		size = 44,
		wide = false,
		label = ''
	}: {
		hex: string;
		multiColorHexes?: string | null;
		multiColorDirection?: string | null;
		materialName?: string;
		colorName?: string;
		finish?: Finish;
		size?: number;
		wide?: boolean;
		label?: string;
	} = $props();

	const uid = $props.id();
	const stops = $derived(colorStops({ hex, multiColorHexes }));
	const surface = $derived(finish ?? inferFinish(materialName, colorName));
	const primary = $derived(stops[0] ?? '#888888');
	const dark = $derived(stops.every((stop) => isDarkHex(stop)));
	const light = $derived(stops.length === 1 && isLightHex(primary));
	const vbW = $derived(wide ? 300 : 100);
	const vbH = $derived(wide ? 100 : 100);
	const rx = $derived(wide ? 8 : size >= 90 ? 6 : size >= 60 ? 5 : 8);
	const sheen = $derived(
		surface === 'silk' ? 0.42 : surface === 'gloss' ? 0.34 : surface === 'matte' ? 0.07 : surface === 'trans' ? 0.3 : 0.18
	);
	const edge = $derived(
		dark ? 'rgba(186,210,240,0.55)' : light ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.28)'
	);
	const glow = $derived(`${primary}55`);
	const coaxial = $derived(stops.length > 1 && multiColorDirection !== 'longitudinal');
	const gradient = $derived(stops.length > 1 && multiColorDirection === 'longitudinal');
	const cfLines = $derived.by(() => {
		if (surface !== 'cf') return [];
		const lines: { x1: number; y1: number; x2: number; y2: number; light: boolean }[] = [];
		for (let k = -vbH; k < vbW + vbH; k += 9) {
			lines.push({ x1: k, y1: 0, x2: k + vbH, y2: vbH, light: true });
			lines.push({ x1: k + vbH, y1: 0, x2: k, y2: vbH, light: false });
		}
		return lines;
	});
</script>

<svg
	class="swatch-tile"
	class:wide
	width={wide ? '100%' : size}
	height={wide ? '100%' : size}
	viewBox="0 0 {vbW} {vbH}"
	role={label ? 'img' : 'presentation'}
	aria-label={label || undefined}
	style:filter="drop-shadow(0 0 {wide || size >= 90 ? 10 : 5}px {glow}) drop-shadow(0 {wide || size >= 90 ? 6 : 3}px {wide || size >= 90 ? 10 : 5}px rgba(0,0,0,.45))"
>
	<defs>
		{#if gradient}
			<linearGradient id="{uid}-g" x1="0" y1="0" x2="1" y2="1">
				{#each stops as stop, index (index)}
					<stop offset={stops.length === 1 ? 0 : index / (stops.length - 1)} stop-color={stop} />
				{/each}
			</linearGradient>
		{/if}
		<linearGradient id="{uid}-d" x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" stop-color="#fff" stop-opacity={sheen} />
			<stop offset="0.42" stop-color="#fff" stop-opacity="0.02" />
			<stop offset="0.62" stop-color="#000" stop-opacity="0" />
			<stop offset="1" stop-color="#000" stop-opacity={surface === 'matte' ? 0.22 : 0.34} />
		</linearGradient>
		<linearGradient id="{uid}-b" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#fff" stop-opacity="0.55" />
			<stop offset="0.5" stop-color="#fff" stop-opacity="0.08" />
			<stop offset="1" stop-color="#000" stop-opacity="0.35" />
		</linearGradient>
		<clipPath id="{uid}-c">
			<rect x="0" y="0" width={vbW} height={vbH} rx={rx} />
		</clipPath>
	</defs>
	{#if coaxial}
		<g clip-path="url(#{uid}-c)">
			{#each stops as stop, index (index)}
				<rect
					x={(index * vbW) / stops.length}
					y="0"
					width={vbW / stops.length + 0.4}
					height={vbH}
					fill={stop}
				/>
			{/each}
		</g>
	{:else}
		<rect x="0" y="0" width={vbW} height={vbH} rx={rx} fill={gradient ? `url(#${uid}-g)` : primary} />
	{/if}
	<g clip-path="url(#{uid}-c)">
		{#if surface === 'silk'}
			<path d="M{vbW * 0.18} {vbH} L{vbW} {vbH * 0.18} L{vbW} {vbH * 0.4} L{vbW * 0.4} {vbH} Z" fill="#fff" opacity="0.13" />
			<path d="M{vbW * 0.44} {vbH} L{vbW} {vbH * 0.44} L{vbW} {vbH * 0.52} L{vbW * 0.52} {vbH} Z" fill="#fff" opacity="0.10" />
		{:else if surface === 'gloss'}
			<ellipse
				cx={vbW * 0.32}
				cy={vbH * 0.2}
				rx={vbW * 0.22}
				ry={vbH * 0.08}
				fill="#fff"
				opacity="0.30"
				transform="rotate(-18 {vbW * 0.32} {vbH * 0.2})"
			/>
		{:else if surface === 'cf'}
			{#each cfLines as line, index (index)}
				<path
					d="M{line.x1} {line.y1} L{line.x2} {line.y2}"
					stroke={line.light ? '#fff' : '#000'}
					stroke-width="2.2"
					opacity={line.light ? 0.07 : 0.16}
				/>
			{/each}
		{:else if surface === 'trans'}
			<rect x="0" y="0" width={vbW} height={vbH} fill="#fff" opacity="0.16" />
		{/if}
		<rect x="0" y="0" width={vbW} height={vbH} fill="url(#{uid}-d)" />
	</g>
	<rect
		x={wide ? 4 : 3.2}
		y={wide ? 4 : 3.2}
		width={vbW - (wide ? 8 : 6.4)}
		height={vbH - (wide ? 8 : 6.4)}
		rx={Math.max(rx - 2.5, 1.5)}
		fill="none"
		stroke="url(#{uid}-b)"
		stroke-width="1.1"
		opacity={dark ? 0.45 : 0.6}
	/>
	<rect
		x="0.9"
		y="0.9"
		width={vbW - 1.8}
		height={vbH - 1.8}
		rx={Math.max(rx - 0.6, 1)}
		fill="none"
		stroke={edge}
		stroke-width={wide ? 1.6 : 1.8}
	/>
</svg>
