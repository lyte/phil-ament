import { describe, expect, it } from 'vitest';
import {
	colorBackground,
	colorStops,
	colorKind,
	kindOfColor,
	normalizeStop,
	parseDirection,
	storedColorFields,
	swatchBackground
} from './colors';

describe('swatch backgrounds', () => {
	it('keeps a single hex flat, even when a direction is set', () => {
		expect(swatchBackground('#112233')).toBe('#112233');
		expect(swatchBackground('#112233', 'longitudinal')).toBe('#112233');
		expect(swatchBackground('')).toBe('#888888');
	});

	it('paints multicolor and unspecified multi-hex colors as hard segments', () => {
		const hard = 'linear-gradient(135deg, #112233 0% 50%, #AABBCC 50% 100%)';
		expect(swatchBackground('#112233,#AABBCC')).toBe(hard);
		expect(swatchBackground('#112233,#AABBCC', 'coaxial')).toBe(hard);
		expect(swatchBackground(' #112233 , #AABBCC ', null)).toBe(hard);
		expect(swatchBackground('#111111,#222222,#333333', 'coaxial')).toContain('0%');
		expect(swatchBackground('#111111,#222222,#333333', 'coaxial')).toContain('%');
		expect(swatchBackground('#111111,#222222,#333333', 'coaxial')).not.toBe(
			'linear-gradient(135deg, #111111, #222222, #333333)'
		);
	});

	it('paints a longitudinal gradient as a smooth blend', () => {
		expect(swatchBackground('#112233,#AABBCC', 'longitudinal')).toBe('linear-gradient(135deg, #112233, #AABBCC)');
		expect(swatchBackground('#112233,#AABBCC,#00FF00', 'longitudinal')).toBe(
			'linear-gradient(135deg, #112233, #AABBCC, #00FF00)'
		);
	});

	it('prefers the stored hex list when a color has one', () => {
		expect(
			colorBackground({
				hex: '#111111',
				multiColorHexes: '#111111,#222222',
				multiColorDirection: 'longitudinal'
			})
		).toBe('linear-gradient(135deg, #111111, #222222)');
	});

	it('reads every stop for square and banner swatches', () => {
		expect(colorStops({ hex: '#CBC6B8' })).toEqual(['#CBC6B8']);
		expect(colorStops({ hex: '#111111', multiColorHexes: '#E23B3B,#F0B429,#2F6FED' })).toEqual([
			'#E23B3B',
			'#F0B429',
			'#2F6FED'
		]);
	});
});

describe('custom color fields', () => {
	it('stores solid, gradient, and multicolor the way Spoolman does', () => {
		expect(storedColorFields({ name: '  Signal   Red ', kind: 'solid', stops: ['#c10'] })).toEqual({
			ok: true,
			value: {
				name: 'Signal Red',
				hex: '#CC1100',
				multiColorHexes: null,
				multiColorDirection: null
			}
		});
		expect(
			storedColorFields({
				name: 'Sunset',
				kind: 'gradient',
				stops: ['#E23B3B', '#F0B429', '#2F6FED']
			})
		).toEqual({
			ok: true,
			value: {
				name: 'Sunset',
				hex: '#E23B3B,#F0B429,#2F6FED',
				multiColorHexes: '#E23B3B,#F0B429,#2F6FED',
				multiColorDirection: 'longitudinal'
			}
		});
		expect(storedColorFields({ name: 'Split', kind: 'multicolor', stops: ['#111111', 'eeeeee'] })).toMatchObject({
			ok: true,
			value: { multiColorDirection: 'coaxial', hex: '#111111,#EEEEEE' }
		});
	});

	it('rejects a missing name, a bad hex, and the wrong number of stops', () => {
		expect(storedColorFields({ name: '   ', kind: 'solid', stops: ['#112233'] })).toMatchObject({
			ok: false,
			error: 'Enter a name.'
		});
		expect(storedColorFields({ name: 'Nope', kind: 'solid', stops: ['#12'] })).toMatchObject({ ok: false });
		expect(storedColorFields({ name: 'Nope', kind: 'gradient', stops: ['#112233'] }).ok).toBe(false);
		expect(storedColorFields({ name: 'Nope', kind: 'solid', stops: ['#112233', '#AABBCC'] }).ok).toBe(false);
		expect(
			storedColorFields({
				name: 'Nope',
				kind: 'multicolor',
				stops: ['#111111', '#222222', '#333333', '#444444', '#555555']
			}).ok
		).toBe(false);
		expect(normalizeStop('#abc')).toBe('#AABBCC');
		expect(parseDirection(' Longitudinal ')).toBe('longitudinal');
		expect(parseDirection('radial')).toBeNull();
	});

	it('reads a stored color back as solid, gradient, or multicolor', () => {
		expect(kindOfColor({ hex: '#112233', multiColorDirection: null })).toBe('solid');
		expect(kindOfColor({ hex: '#112233,#AABBCC', multiColorDirection: 'longitudinal' })).toBe('gradient');
		expect(kindOfColor({ hex: '#112233,#AABBCC', multiColorDirection: 'coaxial' })).toBe('multicolor');
		expect(kindOfColor({ hex: '#112233,#AABBCC', multiColorDirection: null })).toBe('multicolor');
		expect(colorKind(['#112233', '#AABBCC', '#00FF00', '#445566'], 'longitudinal')).toBe('gradient');
	});
});
