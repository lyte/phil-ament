import type { ColorKind } from './colors';

export type PixelBuffer = {
	width: number;
	height: number;
	data: Uint8ClampedArray | Uint8Array;
};

export type SampledStops = {
	kind: ColorKind;
	stops: string[];
};

type RGB = { r: number; g: number; b: number };

const PAPER_LIGHT = 0.92;
const PAPER_SAT = 0.14;
const SPLIT_DISTANCE = 42;

/** Dominant colors in the center of a label photo, where the spool usually sits. */
export function sampleSpoolColors(buffer: PixelBuffer): SampledStops {
	const { width, height, data } = buffer;
	if (width < 2 || height < 2 || data.length < width * height * 4) {
		return { kind: 'solid', stops: ['#888888'] };
	}

	const x0 = Math.floor(width * 0.08);
	const x1 = Math.max(x0 + 1, Math.ceil(width * 0.92));
	const y0 = Math.floor(height * 0.15);
	const y1 = Math.max(y0 + 1, Math.ceil(height * 0.85));
	const regionWidth = x1 - x0;
	const third = Math.max(1, Math.floor(regionWidth / 3));

	const pixels: { rgb: RGB; band: number; dark: boolean }[] = [];
	let darkCount = 0;
	for (let y = y0; y < y1; y++) {
		for (let x = x0; x < x1; x++) {
			const index = (y * width + x) * 4;
			const rgb = { r: data[index], g: data[index + 1], b: data[index + 2] };
			if (data[index + 3] < 128 || isPaper(rgb)) continue;
			const dark = rgb.r < 26 && rgb.g < 26 && rgb.b < 26;
			if (dark) darkCount++;
			pixels.push({ rgb, band: Math.min(2, Math.floor((x - x0) / third)), dark });
		}
	}

	const dropDark = pixels.length > 0 && darkCount / pixels.length < 0.3;
	const usable = dropDark ? pixels.filter((pixel) => !pixel.dark) : pixels;
	if (usable.length < 12) return { kind: 'solid', stops: ['#888888'] };

	const bands = [0, 1, 2].map((band) => dominant(usable.filter((pixel) => pixel.band === band).map((pixel) => pixel.rgb)));
	const overall = dominant(usable.map((pixel) => pixel.rgb));
	const left = bands[0];
	const right = bands[2];
	if (!overall || !left || !right || dist(left, right) < SPLIT_DISTANCE) {
		return { kind: 'solid', stops: [hex(overall ?? left ?? right ?? { r: 136, g: 136, b: 136 })] };
	}

	const blend = mix(left, right);
	let hard = 0;
	let soft = 0;
	for (const pixel of usable) {
		if (pixel.band !== 1) continue;
		const toLeft = dist(pixel.rgb, left);
		const toRight = dist(pixel.rgb, right);
		const toBlend = dist(pixel.rgb, blend);
		if (toBlend + 16 < Math.min(toLeft, toRight)) soft++;
		else if (Math.min(toLeft, toRight) + 16 < toBlend) hard++;
	}

	const leftHex = hex(left);
	const rightHex = hex(right);
	if (leftHex === rightHex) return { kind: 'solid', stops: [hex(overall)] };

	if (hard > soft * 1.25 && hard > 8) {
		return { kind: 'multicolor', stops: [leftHex, rightHex] };
	}

	const stops = [leftHex];
	const mid = bands[1];
	if (mid && dist(mid, blend) > 36 && dist(mid, left) > 36 && dist(mid, right) > 36) {
		const midHex = hex(mid);
		if (midHex !== leftHex && midHex !== rightHex) stops.push(midHex);
	}
	stops.push(rightHex);
	return { kind: 'gradient', stops };
}

function isPaper(rgb: RGB) {
	const max = Math.max(rgb.r, rgb.g, rgb.b);
	const min = Math.min(rgb.r, rgb.g, rgb.b);
	const light = (max + min) / 2 / 255;
	const sat = max === 0 ? 0 : (max - min) / max;
	return sat < PAPER_SAT && light > PAPER_LIGHT;
}

function dominant(pixels: RGB[]): RGB | null {
	if (!pixels.length) return null;
	const cells = new Map<number, { count: number; r: number; g: number; b: number }>();
	for (const pixel of pixels) {
		const key = ((pixel.r >> 4) << 8) | ((pixel.g >> 4) << 4) | (pixel.b >> 4);
		const cell = cells.get(key);
		if (cell) {
			cell.count++;
			cell.r += pixel.r;
			cell.g += pixel.g;
			cell.b += pixel.b;
		} else {
			cells.set(key, { count: 1, r: pixel.r, g: pixel.g, b: pixel.b });
		}
	}
	let best: { count: number; r: number; g: number; b: number } | null = null;
	for (const cell of cells.values()) {
		if (!best || cell.count > best.count) best = cell;
	}
	if (!best) return null;
	return { r: best.r / best.count, g: best.g / best.count, b: best.b / best.count };
}

function mix(a: RGB, b: RGB): RGB {
	return { r: (a.r + b.r) / 2, g: (a.g + b.g) / 2, b: (a.b + b.b) / 2 };
}

function dist(a: RGB, b: RGB) {
	const dr = a.r - b.r;
	const dg = a.g - b.g;
	const db = a.b - b.b;
	return Math.sqrt(dr * dr + dg * dg + db * db);
}

function hex(rgb: RGB) {
	const byte = (value: number) =>
		Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0').toUpperCase();
	return `#${byte(rgb.r)}${byte(rgb.g)}${byte(rgb.b)}`;
}
