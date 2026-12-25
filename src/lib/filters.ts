import { isLow } from './format';
import type { InventoryItem } from './types';

export type Chip = { id: string; label: string; count: number };

const FAMILY_CHIPS: { id: string; label: string }[] = [
	{ id: 'pla', label: 'PLA' },
	{ id: 'petg', label: 'PETG' },
	{ id: 'tpu', label: 'TPU' },
	{ id: 'abs', label: 'ABS' }
];

type ChipItem = Pick<
	InventoryItem,
	'materialName' | 'materialFamily' | 'rollCount' | 'lowStockTracking'
>;

export function materialChips(items: ChipItem[]): Chip[] {
	const chips: Chip[] = [{ id: 'all', label: 'All', count: items.length }];
	for (const family of FAMILY_CHIPS) {
		const count = items.filter((item) => item.materialFamily === family.id).length;
		if (count > 0) chips.push({ ...family, count });
	}
	const others = new Map<string, number>();
	for (const item of items) {
		if (item.materialFamily === 'other') {
			others.set(item.materialName, (others.get(item.materialName) ?? 0) + 1);
		}
	}
	for (const name of [...others.keys()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))) {
		chips.push({ id: `name:${name}`, label: name, count: others.get(name) ?? 0 });
	}
	if (items.length > 0) {
		chips.push({ id: 'low', label: 'Low', count: items.filter((item) => isLow(item)).length });
	}
	return chips;
}

export function matchesChip(item: ChipItem, chipId: string) {
	if (!chipId || chipId === 'all') return true;
	if (chipId === 'low') return isLow(item);
	if (chipId.startsWith('name:')) return item.materialName === chipId.slice(5);
	return item.materialFamily === chipId;
}

export function matchesSearch(
	item: Pick<InventoryItem, 'brandName' | 'materialName' | 'colorName'>,
	query: string
) {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return [item.brandName, item.materialName, item.colorName].some((value) =>
		value.toLowerCase().includes(needle)
	);
}

export function matchesColorName(name: string, query: string) {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return name.toLowerCase().includes(needle);
}
