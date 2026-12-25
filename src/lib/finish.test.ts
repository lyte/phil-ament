import { describe, expect, it } from 'vitest';
import { inferFinish, isDarkHex, isLightHex, luminance } from './finish';

describe('finish inference', () => {
	it('reads matte, silk, translucent, gloss, and carbon fiber from the type name', () => {
		expect(inferFinish('PLA Matte', 'Bone White')).toBe('matte');
		expect(inferFinish('PLA Silk', 'Gold')).toBe('silk');
		expect(inferFinish('PLA Silk+', 'Blue')).toBe('silk');
		expect(inferFinish('PLA Translucent', 'Teal')).toBe('trans');
		expect(inferFinish('PETG-CF', 'Black')).toBe('cf');
		expect(inferFinish('PLA-CF', 'Black')).toBe('cf');
		expect(inferFinish('PLA', 'Gloss Red')).toBe('gloss');
		expect(inferFinish('PLA', 'Blue')).toBe('satin');
	});

	it('treats Clear as translucent and ignores unrelated names', () => {
		expect(inferFinish('PLA', 'Clear')).toBe('trans');
		expect(inferFinish('', '')).toBe('satin');
	});

	it('flags dark and light hex values for swatch borders', () => {
		expect(isDarkHex('#000000')).toBe(true);
		expect(isDarkHex('#1A1A1A')).toBe(true);
		expect(isLightHex('#FFFFFF')).toBe(true);
		expect(isLightHex('#CBC6B8')).toBe(true);
		expect(luminance('#0A2989')).toBeLessThan(0.3);
	});
});
