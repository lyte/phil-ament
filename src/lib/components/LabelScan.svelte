<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { matchLabel, textFromBarcode } from '$lib/label-match';
	import type { PixelBuffer } from '$lib/sample-colors';
	import { cameraUnavailable, claimCameraStream, hasLiveVideoTrack, openRearCamera, stopMediaStream } from '$lib/scan/camera';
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
	let closed = false;
	// The preview keeps this stream. It can differ from the prop after Try again reopens the camera.
	let active: MediaStream | null = untrack(() => stream);

	function releaseCamera() {
		stopMediaStream(active);
		active = null;
		if (video) video.srcObject = null;
	}

	function startLoop() {
		const id = run;
		void watch(id);
	}

	async function watch(id: number) {
		const element = video;
		while (!closed && id === run && phase === 'ready' && mode === 'live' && element) {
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

	function bindPreview() {
		if (!video || !active) return;
		// Properties, not only attributes: iOS ignores a camera preview that is not inline and muted.
		video.muted = true;
		video.playsInline = true;
		if (video.srcObject !== active) video.srcObject = active;
		// Call play from the tap when this runs synchronously. A muted inline preview may also resume later.
		void video.play().catch(() => {});
	}

	async function attachStream() {
		if (!active) return;
		await tick();
		if (closed || !video || !active) return;
		bindPreview();
		startLoop();
	}

	async function resumeLiveLoop() {
		const id = run;
		await tick();
		if (closed || id !== run || phase !== 'ready' || mode !== 'live') return;
		bindPreview();
		startLoop();
	}

	async function adoptReopenedCamera(pending: Promise<MediaStream>) {
		const id = run;
		let next: MediaStream | null = null;
		try {
			next = await pending;
		} catch (error) {
			if (closed || id !== run) return;
			releaseCamera();
			mode = 'photo';
			phase = 'ready';
			status = cameraUnavailable(error);
			return;
		}
		if (closed || id !== run) {
			stopMediaStream(next);
			return;
		}
		active = claimCameraStream(active, next);
		await tick();
		if (closed || id !== run) {
			// A newer retry may already own a different stream. Stop only the one this attempt published.
			if (active === next) releaseCamera();
			return;
		}
		bindPreview();
		status = 'Point at the label. A code is read on its own.';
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
		run += 1;
		if (mode !== 'live') {
			phase = 'ready';
			status = unavailable || httpsMessage;
			return;
		}
		phase = 'ready';
		// The empty state used to destroy the <video>. Retry then started the loop on a
		// detached element, and the new one never received the stream, so the preview stayed black.
		// The same element stays mounted. Resume it from this tap when the track is still live.
		if (hasLiveVideoTrack(active)) {
			status = 'Point at the label. A code is read on its own.';
			bindPreview();
			void resumeLiveLoop();
			return;
		}
		// iOS ends the track when the preview is torn down, and only allows getUserMedia from the tap.
		// Stop the dead stream and start the new request before any await.
		stopMediaStream(active);
		if (video) video.srcObject = null;
		active = null;
		const pending = openRearCamera();
		status = 'Opening the camera…';
		void adoptReopenedCamera(pending);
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
			closed = true;
			run += 1;
			releaseCamera();
		};
	});
</script>

<div class="stack scan" data-testid="scan-panel" data-mode={mode} data-phase={phase}>
	<span class="field-label">Scan label</span>

	{#if mode === 'live'}
		<!-- Stays mounted while the error is showing. A new video element cannot display the existing stream on iOS. -->
		<div
			class="viewfinder"
			class:parked={phase === 'empty'}
			data-testid="scan-viewfinder"
			aria-hidden={phase === 'empty'}
		>
			<video bind:this={video} autoplay muted playsinline aria-label="Label camera"></video>
			<div class="viewfinder-frame"></div>
		</div>
	{/if}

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
		{#if mode !== 'live' && phase !== 'opening'}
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
