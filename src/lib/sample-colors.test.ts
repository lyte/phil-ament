import { describe, expect, it } from 'vitest';
import { sampleSpoolColors, type PixelBuffer } from './sample-colors';

function image(width: number, height: number, paint: (x: number, y: number) => [number, number, number]): PixelBuffer {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const [r, g, b] = paint(x, y);
			const index = (y * width + x) * 4;
			data[index] = r;
			data[index + 1] = g;
			data[index + 2] = b;
			data[index + 3] = 255;
		}
	}
	return { width, height, data };
}

describe('sampleSpoolColors', () => {
	it('reads one solid color and ignores a white label border', () => {
		const buffer = image(80, 80, (x, y) => (x >= 24 && x < 56 && y >= 24 && y < 56 ? [255, 0, 0] : [255, 255, 255]));
		expect(sampleSpoolColors(buffer)).toEqual({ kind: 'solid', stops: ['#FF0000'] });
	});

	it('keeps a black spool instead of treating it as text', () => {
		const buffer = image(40, 40, () => [17, 17, 17]);
		expect(sampleSpoolColors(buffer)).toEqual({ kind: 'solid', stops: ['#111111'] });
	});

	it('suggests a gradient when the spool blends from one side to the other', () => {
		const buffer = image(120, 40, (x) => {
			if (x < 43) return [255, 0, 0];
			if (x < 77) return [128, 0, 128];
			return [0, 0, 255];
		});
		expect(sampleSpoolColors(buffer)).toEqual({ kind: 'gradient', stops: ['#FF0000', '#0000FF'] });
	});

	it('suggests a hard split when the two halves do not blend', () => {
		const buffer = image(120, 40, (x) => (x < 60 ? [255, 0, 0] : [0, 0, 255]));
		expect(sampleSpoolColors(buffer)).toEqual({ kind: 'multicolor', stops: ['#FF0000', '#0000FF'] });
	});
});
