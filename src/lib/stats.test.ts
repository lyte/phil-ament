import { describe, expect, it } from 'vitest';
import { inventoryStats, padCount, stockByFamily } from './stats';

describe('inventory stats', () => {
	const items = [
		{ rollCount: 4, brandName: 'Bambu Lab', materialFamily: 'pla' as const, lowStockTracking: false },
		{ rollCount: 1, brandName: 'Bambu Lab', materialFamily: 'petg' as const, lowStockTracking: true },
		{ rollCount: 3, brandName: 'Prusament', materialFamily: 'petg' as const, lowStockTracking: false }
	];

	it('counts rolls, items, brands, and Low stock from real inventory', () => {
		expect(inventoryStats(items)).toEqual({ rolls: 8, items: 3, brands: 2, low: 1, kg: 8 });
		expect(inventoryStats([])).toEqual({ rolls: 0, items: 0, brands: 0, low: 0, kg: 0 });
	});

	it('groups stock by material family', () => {
		expect(stockByFamily(items)).toEqual([
			{ family: 'pla', label: 'PLA', rolls: 4 },
			{ family: 'petg', label: 'PETG', rolls: 4 }
		]);
	});

	it('pads Low stock counts the way the telemetry strip does', () => {
		expect(padCount(2)).toBe('02');
		expect(padCount(12)).toBe('12');
	});
});
