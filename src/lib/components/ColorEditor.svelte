<script lang="ts">
	import { untrack } from 'svelte';
	import Swatch from '$lib/components/Swatch.svelte';
	import { directionForKind, storedColorFields, type ColorKind } from '$lib/colors';

	type Props = {
		mode: 'create' | 'edit';
		initialName: string;
		initialKind: ColorKind;
		initialStops: string[];
		saving: boolean;
		error: string;
		oncancel: () => void;
		onsave: (value: { name: string; kind: ColorKind; stops: string[] }) => void;
	};

	let { mode, initialName, initialKind, initialStops, saving, error, oncancel, onsave }: Props = $props();

	const palette = ['#E23B3B', '#F0B429', '#2F6FED', '#6B4C9A'];
	const hints: Record<ColorKind, string> = {
		solid: 'One flat color.',
		gradient: 'A smooth blend along the filament. Two to four stops.',
		multicolor: 'Coextruded colors with a hard split. Two to four stops.'
	};

	let name = $state(untrack(() => initialName));
	let kind = $state<ColorKind>(untrack(() => initialKind));
	let stops = $state(untrack(() => initialStops.map((stop) => stop.toUpperCase())));
	let drafts = $state(untrack(() => initialStops.map((stop) => stop.toUpperCase())));
	let localError = $state('');

	const previewHex = $derived(stops.join(','));
	const previewDirection = $derived(directionForKind(kind));
	const shownError = $derived(localError || error);

	function setKind(next: ColorKind) {
		localError = '';
		kind = next;
		if (next === 'solid') {
			stops = [stops[0] ?? palette[0]];
			drafts = [drafts[0] ?? stops[0]];
			return;
		}
		if (stops.length < 2) {
			const extra = palette[stops.length] ?? palette[1];
			stops = [...stops, extra];
			drafts = [...drafts, extra];
		}
	}

	function addStop() {
		if (kind === 'solid' || stops.length >= 4) return;
		localError = '';
		const extra = palette[stops.length] ?? '#888888';
		stops = [...stops, extra];
		drafts = [...drafts, extra];
	}

	function removeStop(index: number) {
		if (stops.length <= 2) return;
		localError = '';
		stops = stops.filter((_, stopIndex) => stopIndex !== index);
		drafts = drafts.filter((_, stopIndex) => stopIndex !== index);
	}

	function onPicker(index: number, value: string) {
		localError = '';
		const next = value.toUpperCase();
		stops = stops.map((stop, stopIndex) => (stopIndex === index ? next : stop));
		drafts = drafts.map((draft, stopIndex) => (stopIndex === index ? next : draft));
	}

	function onHex(index: number, raw: string) {
		localError = '';
		const body = raw.replace(/[^0-9a-fA-F]/g, '').slice(0, 6).toUpperCase();
		const next = `#${body}`;
		drafts = drafts.map((draft, stopIndex) => (stopIndex === index ? next : draft));
		if (/^#[0-9A-F]{6}$/.test(next)) {
			stops = stops.map((stop, stopIndex) => (stopIndex === index ? next : stop));
		}
	}

	function save() {
		localError = '';
		const parsed = storedColorFields({ name, kind, stops: drafts });
		if (!parsed.ok) {
			localError = parsed.error;
			return;
		}
		onsave({ name: parsed.value.name, kind, stops: parsed.value.hex.split(',') });
	}

	function onEnter(event: KeyboardEvent) {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		save();
	}
</script>

	<div
	class="color-editor stack"
	role="group"
	aria-label={mode === 'edit' ? 'Edit color' : 'Add color'}
	data-testid="color-editor"
	data-mode={mode}
>
	<label class="field">
		<span class="field-label">Name</span>
		<input
			class="text-input"
			data-testid="color-name"
			maxlength="80"
			autocomplete="off"
			bind:value={name}
			onkeydown={onEnter}
		/>
	</label>

	<div class="field">
		<span class="field-label">Color type</span>
		<div class="segmented color-kinds" role="radiogroup" aria-label="Color type">
			<button type="button" role="radio" data-testid="color-kind-solid" aria-checked={kind === 'solid'} onclick={() => setKind('solid')}>Solid</button>
			<button type="button" role="radio" data-testid="color-kind-gradient" aria-checked={kind === 'gradient'} onclick={() => setKind('gradient')}>Gradient</button>
			<button type="button" role="radio" data-testid="color-kind-multicolor" aria-checked={kind === 'multicolor'} onclick={() => setKind('multicolor')}>Multicolor</button>
		</div>
		<p class="hint">{hints[kind]}</p>
	</div>

	<div class="color-preview">
		<span data-testid="color-preview">
			<Swatch hex={previewHex} multiColorHexes={kind === 'solid' ? null : previewHex} multiColorDirection={previewDirection} size={72} />
		</span>
		{#if name.trim()}<span class="hint">{name.trim()}</span>{/if}
	</div>

	<div class="field">
		<span class="field-label">Stops</span>
		{#each drafts as draft, index (index)}
			<div class="stop-row">
				<label class="color-input-label">
					<span class="visually-hidden">Stop {index + 1} color</span>
					<input
						class="color-input"
						type="color"
						value={stops[index]?.toLowerCase() ?? '#888888'}
						oninput={(event) => onPicker(index, event.currentTarget.value)}
						onchange={(event) => onPicker(index, event.currentTarget.value)}
					/>
				</label>
				<input
					class="text-input"
					aria-label={`Stop ${index + 1} hex`}
					inputmode="text"
					autocapitalize="characters"
					autocomplete="off"
					spellcheck="false"
					maxlength="7"
					placeholder="#RRGGBB"
					value={draft}
					oninput={(event) => onHex(index, event.currentTarget.value)}
					onkeydown={onEnter}
				/>
				{#if kind !== 'solid'}
					<button
						type="button"
						class="stop-remove"
						aria-label={`Remove stop ${index + 1}`}
						disabled={stops.length <= 2}
						onclick={() => removeStop(index)}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M6 12 H18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
						</svg>
					</button>
				{/if}
			</div>
		{/each}
		{#if kind !== 'solid'}
			<button class="button secondary" type="button" data-testid="add-stop" disabled={stops.length >= 4} onclick={addStop}>
				Add stop
			</button>
		{/if}
	</div>

	{#if shownError}<p class="error">{shownError}</p>{/if}
	<div class="actions">
		<button class="button" type="button" data-testid="save-color" disabled={saving} onclick={save}>
			{saving ? 'Saving…' : 'Save color'}
		</button>
		<button class="button secondary" type="button" data-testid="cancel-color" disabled={saving} onclick={oncancel}>
			Cancel
		</button>
	</div>
</div>
