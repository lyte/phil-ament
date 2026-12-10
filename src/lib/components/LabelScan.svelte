<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { matchLabel, textFromBarcode } from '$lib/label-match';
	import type { PixelBuffer } from '$lib/sample-colors';
	import { canvasFromFile, decodeBarcode, frameFromVideo, readStill, spoolPixels } from '$lib/scan/read-label';
	import type { ScanOutcome } from '$lib/scan/types';

	type Props = {
		stream: MediaStream | null;
		unavailable: string;
		onclose: () => void;
		onmatched: (outcome: ScanOutcome) => void | Promise<void>;
	};

	let { stream, unavailable, onclose, onmatched }: Props = $props();

	const httpsMessage =
		'The live camera needs HTTPS. This page is plain HTTP, so the browser will not open it. Take or choose a photo instead. A secure address, such as a Cloudflare tunnel, enables the live camera.';

	let mode = $state<'live' | 'photo'>(untrack(() => (stream ? 'live' : 'photo')));
	let phase = $state<'opening' | 'ready' | 'reading' | 'empty'>('ready');
	let status = $state(
		untrack(() => (stream ? 'Point at the label. A code is read on its own.' : unavailable))
	);
	let readPreview = $state('');
	let video = $state<HTMLVideoElement | null>(null);
	let fileInput = $state<HTMLInputElement | null>(null);
	let run = 0;
	let finishing = false;

	function stopStream() {
		stream?.getTracks().forEach((track) => track.stop());
		if (video) video.srcObject = null;
	}

	function startLoop() {
		const id = run;
		void watch(id);
	}

	async function watch(id: number) {
		const element = video;
		while (id === run && phase === 'ready' && mode === 'live' && element) {
			if (element.readyState >= 2 && element.videoWidth > 0) {
				const frame = frameFromVideo(element, 640);
				if (frame) {
					const raw = await decodeBarcode(frame, false);
					const useful = raw ? textFromBarcode(raw) : null;
					if (useful && id === run && !finishing) {
						await finishMatch(useful, spoolPixels(frame));
						return;
					}
				}
			}
			await sleep(400);
		}
	}

	async function attachStream() {
		if (!stream) return;
		await tick();
		if (!video) return;
		video.srcObject = stream;
		await video.play().catch(() => {});
		startLoop();
	}

	async function finishMatch(text: string, pixels: PixelBuffer | null) {
		if (finishing) return;
		finishing = true;
		run += 1;
		phase = 'reading';
		status = 'Reading the label…';
		try {
			const response = await fetch('/api/catalog');
			if (!response.ok) throw new Error('catalog');
			const body = (await response.json()) as {
				brands: { id: number; name: string }[];
				materials: { id: number; name: string }[];
				colors: { id: number; name: string; brandId: number | null; materialId: number | null; isCustom?: boolean }[];
			};
			const match = matchLabel(text, body);
			if (!match.brand && !match.color) {
				readPreview = match.text;
				status = 'Nothing on this label matched a brand, type, or color.';
				phase = 'empty';
				finishing = false;
				return;
			}
			await onmatched({ match, pixels });
		} catch {
			readPreview = text;
			status = 'Could not match that label. Try again.';
			phase = 'empty';
			finishing = false;
		}
	}

	async function readFrame() {
		if (!video || finishing || video.videoWidth === 0) return;
		run += 1;
		phase = 'reading';
		status = 'Reading the label…';
		const frame = frameFromVideo(video, 1600);
		if (!frame) {
			status = 'Nothing on this label could be read.';
			phase = 'empty';
			return;
		}
		try {
			const text = await readStill(frame);
			if (!text) {
				readPreview = '';
				status = 'Nothing on this label could be read.';
				phase = 'empty';
				return;
			}
			await finishMatch(text, spoolPixels(frame));
		} catch {
			readPreview = '';
			status = 'Could not read that label. Try again.';
			phase = 'empty';
		}
	}

	async function onFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || finishing) return;
		run += 1;
		phase = 'reading';
		status = 'Reading the label…';
		try {
			const canvas = await canvasFromFile(file);
			if (!canvas) {
				readPreview = '';
				status = 'Could not open that photo.';
				phase = 'empty';
				return;
			}
			const text = await readStill(canvas);
			if (!text) {
				readPreview = '';
				status = 'Nothing on this label could be read.';
				phase = 'empty';
				return;
			}
			await finishMatch(text, spoolPixels(canvas));
		} catch {
			readPreview = '';
			status = 'Could not read that photo. Try again.';
			phase = 'empty';
		}
	}

	function retry() {
		finishing = false;
		readPreview = '';
		phase = 'ready';
		run += 1;
		if (mode === 'live' && stream) {
			status = 'Point at the label. A code is read on its own.';
			startLoop();
			return;
		}
		status = unavailable || httpsMessage;
	}

	function choosePhoto() {
		fileInput?.click();
	}

	function sleep(ms: number) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	onMount(() => {
		void attachStream();
		return () => {
			run += 1;
			stopStream();
		};
	});
</script>

<div class="stack scan" data-testid="scan-panel" data-mode={mode} data-phase={phase}>
	<span class="field-label">Scan label</span>

	{#if phase === 'empty'}
		<div class="confirm" data-testid="scan-empty">
			<p>{status}</p>
			{#if readPreview}<p class="read-text">{readPreview}</p>{/if}
			<p class="hint">Try again, or enter the filament yourself.</p>
		</div>
		<div class="actions">
			<button class="button" type="button" data-testid="scan-retry" onclick={retry}>Try again</button>
			<button class="button secondary" type="button" data-testid="scan-manual" onclick={onclose}>Enter manually</button>
		</div>
	{:else}
		{#if mode === 'live'}
			<div class="viewfinder" data-testid="scan-viewfinder">
				<video bind:this={video} autoplay muted playsinline aria-label="Label camera"></video>
				<div class="viewfinder-frame"></div>
			</div>
		{:else if phase !== 'opening'}
			<div class="confirm" data-testid="scan-fallback">
				<p>{status}</p>
			</div>
		{/if}

		<p class="hint" aria-live="polite" data-testid="scan-status">
			{phase === 'reading'
				? 'Reading the label…'
				: mode === 'live' || phase === 'opening'
					? status
					: 'The photo is read on this phone. Nothing is sent away.'}
		</p>
		{#if phase === 'reading'}<p class="visually-hidden" data-testid="scan-reading">Reading the label…</p>{/if}

		<div class="actions">
			{#if mode === 'live'}
				<button class="button" type="button" data-testid="scan-shutter" disabled={phase === 'reading'} onclick={readFrame}>
					Read label
				</button>
				<button
					class="button secondary"
					type="button"
					data-testid="scan-photo"
					disabled={phase === 'reading'}
					onclick={choosePhoto}
				>
					Use a photo
				</button>
			{:else}
				<button
					class="button"
					type="button"
					data-testid="scan-photo"
					disabled={phase === 'opening' || phase === 'reading'}
					onclick={choosePhoto}
				>
					Take or choose a photo
				</button>
			{/if}
			<button class="button secondary" type="button" data-testid="scan-cancel" disabled={phase === 'reading'} onclick={onclose}>
				Cancel
			</button>
		</div>
	{/if}

	<input
		bind:this={fileInput}
		class="visually-hidden"
		type="file"
		accept="image/*"
		capture="environment"
		data-testid="scan-file"
		onchange={onFile}
	/>
</div>
