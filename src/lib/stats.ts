import { isLow } from './format';
import type { InventoryItem, MaterialFamily } from './types';

export type InventoryStats = {
	rolls: number;
	items: number;
	brands: number;
	low: number;
	kg: number;
};

export type FamilyStock = {
	family: MaterialFamily | 'other';
	label: string;
	rolls: number;
};

const FAMILY_LABEL: Record<MaterialFamily, string> = {
	pla: 'PLA',
	petg: 'PETG',
	tpu: 'TPU',
	abs: 'ABS',
	other: 'Other'
};

export function inventoryStats(
	items: Pick<InventoryItem, 'rollCount' | 'brandName' | 'lowStockTracking'>[]
): InventoryStats {
	const brands = new Set(items.map((item) => item.brandName));
	const rolls = items.reduce((sum, item) => sum + item.rollCount, 0);
	return {
		rolls,
		items: items.length,
		brands: brands.size,
		low: items.filter((item) => isLow(item)).length,
		kg: rolls
	};
}

export function stockByFamily(
	items: Pick<InventoryItem, 'rollCount' | 'materialFamily'>[]
): FamilyStock[] {
	const totals = new Map<MaterialFamily, number>();
	for (const item of items) {
		totals.set(item.materialFamily, (totals.get(item.materialFamily) ?? 0) + item.rollCount);
	}
	return (['pla', 'petg', 'tpu', 'abs', 'other'] as MaterialFamily[])
		.filter((family) => (totals.get(family) ?? 0) > 0)
		.map((family) => ({
			family,
			label: FAMILY_LABEL[family],
			rolls: totals.get(family) ?? 0
		}));
}

export function padCount(value: number, width = 2) {
	return String(Math.max(0, Math.floor(value))).padStart(width, '0');
}
