import { describe, expect, it } from 'vitest';
import {
	FAMILY_BAR_TONES,
	LOW_STOCK_AMBER,
	familyBarColor,
	inventoryStats,
	padCount,
	stockByFamily
} from './stats';

describe('inventory stats', () => {
	const items = [
		{
			rollCount: 4,
			brandName: 'Bambu Lab',
			materialFamily: 'pla' as const,
			materialName: 'PLA',
			lowStockTracking: false
		},
		{
			rollCount: 1,
			brandName: 'Bambu Lab',
			materialFamily: 'petg' as const,
			materialName: 'PETG',
			lowStockTracking: true
		},
		{
			rollCount: 3,
			brandName: 'Prusament',
			materialFamily: 'petg' as const,
			materialName: 'PETG',
			lowStockTracking: false
		}
	];

	it('counts rolls, items, brands, and Low stock from real inventory', () => {
		expect(inventoryStats(items)).toEqual({ rolls: 8, items: 3, brands: 2, low: 1, kg: 8 });
		expect(inventoryStats([])).toEqual({ rolls: 0, items: 0, brands: 0, low: 0, kg: 0 });
	});

	it('groups stock by material family', () => {
		expect(stockByFamily(items)).toEqual([
			{ family: 'pla', label: 'PLA', rolls: 4, tone: 'pla' },
			{ family: 'petg', label: 'PETG', rolls: 4, tone: 'petg' }
		]);
	});

	it('keeps PLA, PETG, and TPU on distinct non-amber bar colors', () => {
		expect(familyBarColor('pla')).toBe('#38BDF8');
		expect(familyBarColor('petg')).toBe('#34D399');
		expect(familyBarColor('tpu')).toBe('#A78BFA');
		expect(familyBarColor('abs')).toBe('#818CF8');
		expect(familyBarColor('other', 'ASA')).toBe('#67E8F9');
		expect(familyBarColor('other', 'PA6-CF')).toBe('#A5B4FC');
		expect(familyBarColor('other', 'PC')).toBe('#94A3B8');
		expect(Object.values(FAMILY_BAR_TONES)).not.toContain(LOW_STOCK_AMBER);
		expect(familyBarColor('tpu')).not.toBe(LOW_STOCK_AMBER);
	});

	it('pads Low stock counts the way the telemetry strip does', () => {
		expect(padCount(2)).toBe('02');
		expect(padCount(12)).toBe('12');
	});
});
