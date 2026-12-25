<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		gaugeFraction,
		rectPath,
		rectPerimeter,
		rectPoint,
		squarePath,
		squarePerimeter,
		squarePoint
	} from '$lib/gauge';

	let {
		rolls,
		low = false,
		size = 74,
		wide = false,
		children
	}: {
		rolls: number;
		low?: boolean;
		size?: number;
		wide?: boolean;
		children: Snippet;
	} = $props();

	const uid = $props.id();
	const frac = $derived(gaugeFraction(rolls));
	const full = $derived(frac >= 0.999);
	const stroke = $derived(low ? 'var(--low-amber)' : 'var(--gauge)');

	const square = $derived.by(() => {
		const a = 8;
		const b = 112;
		const r = 15;
		const path = squarePath(a, b, r);
		const perimeter = squarePerimeter(a, b, r);
		const ticks = Array.from({ length: 48 }, (_, i) => {
			const [x, y, nx, ny] = squarePoint(i / 48, a, b, r);
			const long = i % 6 === 0;
			const t1 = long ? 2.6 : 3.6;
			const t2 = 5.4;
			return {
				x1: x + nx * t1,
				y1: y + ny * t1,
				x2: x + nx * t2,
				y2: y + ny * t2,
				long
			};
		});
		const [ex, ey] = squarePoint(frac, a, b, r);
		return { path, perimeter, ticks, ex, ey };
	});

	const banner = $derived.by(() => {
		const W = 360;
		const H = 150;
		const k = H / 120;
		const m = 8 * k;
		const r = 15 * k;
		const x0 = m;
		const y0 = m;
		const x1 = W - m;
		const y1 = H - m;
		const path = rectPath(x0, y0, x1, y1, r);
		const perimeter = rectPerimeter(x0, y0, x1, y1, r);
		const spacing = (120 / 48) * k;
		const n = Math.max(24, Math.round(perimeter / spacing));
		const ticks = Array.from({ length: n }, (_, i) => {
			const [x, y, nx, ny] = rectPoint(i / n, x0, y0, x1, y1, r);
			const long = i % 6 === 0;
			const t1 = (long ? 2.6 : 3.6) * k;
			const t2 = 5.4 * k;
			return {
				x1: x + nx * t1,
				y1: y + ny * t1,
				x2: x + nx * t2,
				y2: y + ny * t2,
				long,
				k
			};
		});
		const [ex, ey] = rectPoint(frac, x0, y0, x1, y1, r);
		return { W, H, k, path, perimeter, ticks, ex, ey, e: 3.2 * k, kk: 5.5 * k, br: 2 * k };
	});
</script>

<div
	class="roll-gauge"
	class:wide
	class:low
	style:width={wide ? '100%' : `${size}px`}
	style:height={wide ? 'auto' : `${size}px`}
	style:aspect-ratio={wide ? '360 / 150' : undefined}
	aria-hidden="true"
>
	{#if wide}
		<svg class="gauge-svg" viewBox="0 0 {banner.W} {banner.H}">
			<defs>
				<filter id="{uid}-b" x="-50%" y="-50%" width="200%" height="200%">
					<feGaussianBlur stdDeviation={2.2 * banner.k} />
				</filter>
			</defs>
			{#each banner.ticks as tick, index (index)}
				<line
					x1={tick.x1}
					y1={tick.y1}
					x2={tick.x2}
					y2={tick.y2}
					stroke="rgba(148,180,220,{tick.long ? 0.42 : 0.26})"
					stroke-width={(tick.long ? 1 : 0.6) * banner.k}
				/>
			{/each}
			<g fill="none" stroke="rgba(120,170,230,0.38)" stroke-width={1.1 * banner.k} stroke-linecap="round">
				<path d="M{banner.e} {banner.e + banner.kk} V{banner.e + banner.br} A{banner.br} {banner.br} 0 0 1 {banner.e + banner.br} {banner.e} H{banner.e + banner.kk}" />
				<path d="M{banner.W - banner.e - banner.kk} {banner.e} H{banner.W - banner.e - banner.br} A{banner.br} {banner.br} 0 0 1 {banner.W - banner.e} {banner.e + banner.br} V{banner.e + banner.kk}" />
				<path d="M{banner.W - banner.e} {banner.H - banner.e - banner.kk} V{banner.H - banner.e - banner.br} A{banner.br} {banner.br} 0 0 1 {banner.W - banner.e - banner.br} {banner.H - banner.e} H{banner.W - banner.e - banner.kk}" />
				<path d="M{banner.e + banner.kk} {banner.H - banner.e} H{banner.e + banner.br} A{banner.br} {banner.br} 0 0 1 {banner.e} {banner.H - banner.e - banner.br} V{banner.H - banner.e - banner.kk}" />
			</g>
			<path d={banner.path} fill="none" stroke="rgba(148,180,220,0.16)" stroke-width={2.4 * banner.k} stroke-linejoin="round" />
			{#if frac > 0.001}
				<path
					class="gauge-glow"
					d={banner.path}
					fill="none"
					stroke={stroke}
					stroke-width={5 * banner.k}
					stroke-linejoin="round"
					stroke-dasharray="{banner.perimeter * frac} {banner.perimeter * 2}"
					opacity="0.45"
					filter="url(#{uid}-b)"
				/>
				<path
					d={banner.path}
					fill="none"
					stroke={stroke}
					stroke-width={2.4 * banner.k}
					stroke-linejoin="round"
					stroke-dasharray={full ? undefined : `${banner.perimeter * frac} ${banner.perimeter * 2}`}
				/>
			{/if}
			{#if frac > 0.001 && !full}
				<rect
					x={banner.ex - 2.5 * banner.k}
					y={banner.ey - 2.5 * banner.k}
					width={5 * banner.k}
					height={5 * banner.k}
					rx={banner.k}
					fill={stroke}
				/>
			{/if}
		</svg>
	{:else}
		<svg class="gauge-svg" viewBox="0 0 120 120">
			<defs>
				<filter id="{uid}-b" x="-50%" y="-50%" width="200%" height="200%">
					<feGaussianBlur stdDeviation="2.2" />
				</filter>
			</defs>
			{#each square.ticks as tick, index (index)}
				<line
					x1={tick.x1}
					y1={tick.y1}
					x2={tick.x2}
					y2={tick.y2}
					stroke="rgba(148,180,220,{tick.long ? 0.42 : 0.26})"
					stroke-width={tick.long ? 1 : 0.6}
				/>
			{/each}
			<g fill="none" stroke="rgba(120,170,230,0.38)" stroke-width="1.1" stroke-linecap="round">
				<path d="M3.2 8.7 V5.2 A2 2 0 0 1 5.2 3.2 H8.7" />
				<path d="M111.3 3.2 H114.8 A2 2 0 0 1 116.8 5.2 V8.7" />
				<path d="M116.8 111.3 V114.8 A2 2 0 0 1 114.8 116.8 H111.3" />
				<path d="M8.7 116.8 H5.2 A2 2 0 0 1 3.2 114.8 V111.3" />
			</g>
			<path d={square.path} fill="none" stroke="rgba(148,180,220,0.16)" stroke-width="2.4" stroke-linejoin="round" />
			{#if frac > 0.001}
				<path
					class="gauge-glow"
					d={square.path}
					fill="none"
					stroke={stroke}
					stroke-width="5"
					stroke-linejoin="round"
					stroke-dasharray="{square.perimeter * frac} {square.perimeter * 2}"
					opacity="0.45"
					filter="url(#{uid}-b)"
				/>
				<path
					d={square.path}
					fill="none"
					stroke={stroke}
					stroke-width="2.4"
					stroke-linejoin="round"
					stroke-dasharray={full ? undefined : `${square.perimeter * frac} ${square.perimeter * 2}`}
				/>
			{/if}
			{#if frac > 0.001 && !full}
				<rect x={square.ex - 2.5} y={square.ey - 2.5} width="5" height="5" rx="1" fill={stroke} />
			{/if}
		</svg>
	{/if}
	<div class="gauge-swatch">
		{@render children()}
	</div>
</div>
