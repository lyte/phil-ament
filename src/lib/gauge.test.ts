import { describe, expect, it } from 'vitest';
import {
	GAUGE_LOW,
	GAUGE_MAX_ROLLS,
	GAUGE_OK,
	gaugeFraction,
	gaugeStroke,
	rectPerimeter,
	squarePerimeter,
	squarePoint
} from './gauge';

describe('roll gauge math', () => {
	it('fills proportionally and is full at 6 rolls', () => {
		expect(GAUGE_MAX_ROLLS).toBe(6);
		expect(gaugeFraction(0)).toBe(0);
		expect(gaugeFraction(1)).toBeCloseTo(1 / 6);
		expect(gaugeFraction(3)).toBeCloseTo(0.5);
		expect(gaugeFraction(6)).toBe(1);
		expect(gaugeFraction(9)).toBe(1);
	});

	it('uses light grey for in-stock gauges and amber for Low', () => {
		expect(gaugeStroke(false)).toBe(GAUGE_OK);
		expect(gaugeStroke(false)).toBe('#C2CCD9');
		expect(gaugeStroke(true)).toBe(GAUGE_LOW);
		expect(gaugeStroke(true)).toBe('#F59E0B');
	});

	it('starts the square track at top centre and walks clockwise', () => {
		const [x, y] = squarePoint(0, 8, 112, 15);
		expect(x).toBeCloseTo(50);
		expect(y).toBeCloseTo(8);
		expect(squarePerimeter(8, 112, 15)).toBeGreaterThan(300);
		expect(rectPerimeter(10, 10, 340, 140, 18)).toBeGreaterThan(squarePerimeter(8, 112, 15));
	});
});
