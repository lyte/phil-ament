import type { MultiColorDirection } from './types';

export type ColorKind = 'solid' | 'gradient' | 'multicolor';

export type ColorDraft = {
	name: string;
	kind: ColorKind;
	stops: string[];
};

export type StoredColor = {
	name: string;
	hex: string;
	multiColorHexes: string | null;
	multiColorDirection: MultiColorDirection | null;
};

const KINDS: ColorKind[] = ['solid', 'gradient', 'multicolor'];

export function parseDirection(value: string | null | undefined): MultiColorDirection | null {
	const text = value?.trim().toLowerCase();
	if (text === 'coaxial' || text === 'longitudinal') return text;
	return null;
}

export function parseHexList(value: string | null | undefined) {
	if (!value) return [];
	return value
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);
}

/** Spoolman multi_color_direction. Longitudinal runs along the filament; coaxial is a side-by-side split. */
export function directionForKind(kind: ColorKind): MultiColorDirection | null {
	if (kind === 'gradient') return 'longitudinal';
	if (kind === 'multicolor') return 'coaxial';
	return null;
}

export function colorKind(hexes: string[], direction: string | null | undefined): ColorKind {
	if (hexes.length <= 1) return 'solid';
	if (direction === 'longitudinal') return 'gradient';
	return 'multicolor';
}

export function kindOfColor(color: {
	hex: string;
	multiColorHexes?: string | null;
	multiColorDirection?: string | null;
}): ColorKind {
	const listed = color.multiColorHexes?.trim();
	return colorKind(parseHexList(listed || color.hex), color.multiColorDirection);
}

export function normalizeStop(value: string): string | null {
	let hex = value.trim().replace(/^#/, '');
	if (/^[0-9a-fA-F]{3}$/.test(hex)) hex = hex.split('').map((char) => char + char).join('');
	if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
	return `#${hex.toUpperCase()}`;
}

/**
 * One hex, a smooth blend, or hard segments.
 * A missing direction keeps the hard split used for SpoolmanDB multi-hex colors.
 */
export function swatchBackground(hex: string, direction?: string | null) {
	const parts = parseHexList(hex);
	if (parts.length <= 1) return parts[0] ?? '#888888';
	if (direction === 'longitudinal') return `linear-gradient(135deg, ${parts.join(', ')})`;
	const step = 100 / parts.length;
	const stops = parts
		.map((color, index) => `${color} ${index * step}% ${(index + 1) * step}%`)
		.join(', ');
	return `linear-gradient(135deg, ${stops})`;
}

export function colorStops(color: {
	hex: string;
	multiColorHexes?: string | null;
}) {
	const listed = color.multiColorHexes?.trim();
	const stops = parseHexList(listed || color.hex);
	return stops.length ? stops : ['#888888'];
}

export function colorBackground(color: {
	hex: string;
	multiColorHexes?: string | null;
	multiColorDirection?: string | null;
}) {
	const listed = color.multiColorHexes?.trim();
	return swatchBackground(listed || color.hex, color.multiColorDirection);
}

export function storedColorFields(draft: ColorDraft): { ok: true; value: StoredColor } | { ok: false; error: string } {
	const name = draft.name.trim().replace(/\s+/g, ' ');
	if (!name) return { ok: false, error: 'Enter a name.' };
	if (name.length > 80) return { ok: false, error: 'Name is too long.' };
	if (!KINDS.includes(draft.kind)) return { ok: false, error: 'Choose solid, gradient, or multicolor.' };
	if (!Array.isArray(draft.stops)) return { ok: false, error: 'Enter a hex color like #AABBCC.' };
	const stops: string[] = [];
	for (const stop of draft.stops) {
		const hex = normalizeStop(stop);
		if (!hex) return { ok: false, error: 'Enter a hex color like #AABBCC.' };
		stops.push(hex);
	}
	const min = draft.kind === 'solid' ? 1 : 2;
	const max = draft.kind === 'solid' ? 1 : 4;
	if (stops.length < min || stops.length > max) {
		return { ok: false, error: draft.kind === 'solid' ? 'Solid colors use one color.' : 'Use 2 to 4 colors.' };
	}
	const hex = stops.join(',');
	return {
		ok: true,
		value: {
			name,
			hex,
			multiColorHexes: stops.length > 1 ? hex : null,
			multiColorDirection: directionForKind(draft.kind)
		}
	};
}
