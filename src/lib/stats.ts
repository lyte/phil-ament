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
	family: string;
	label: string;
	rolls: number;
	tone: string;
};

export const FAMILY_BAR_TONES = {
	pla: '#38BDF8',
	petg: '#34D399',
	tpu: '#A78BFA',
	abs: '#818CF8',
	asa: '#67E8F9',
	pa: '#A5B4FC',
	pc: '#94A3B8',
	other: '#64748B'
} as const;

export const LOW_STOCK_AMBER = '#F59E0B';

export function familyBarTone(family: string, materialName = '') {
	const key = family === 'other' ? otherToneKey(materialName) : family;
	if (key === 'pla' || key === 'petg' || key === 'tpu' || key === 'abs' || key === 'asa' || key === 'pa' || key === 'pc') {
		return key;
	}
	return 'other';
}

export function familyBarColor(family: string, materialName = '') {
	return FAMILY_BAR_TONES[familyBarTone(family, materialName)];
}

function otherToneKey(materialName: string) {
	const normalized = materialName.toUpperCase().replace(/[^A-Z0-9+]/g, '');
	if (normalized.startsWith('ASA')) return 'asa';
	if (normalized.startsWith('PA') || normalized.includes('NYLON')) return 'pa';
	if (normalized.startsWith('PC')) return 'pc';
	return 'other';
}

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
	items: Pick<InventoryItem, 'rollCount' | 'materialFamily' | 'materialName'>[]
): FamilyStock[] {
	const totals = new Map<string, { label: string; rolls: number; tone: string }>();
	for (const item of items) {
		const tone = familyBarTone(item.materialFamily, item.materialName);
		const key = item.materialFamily === 'other' ? `other:${tone}:${item.materialName}` : item.materialFamily;
		const label =
			item.materialFamily === 'other'
				? item.materialName
				: FAMILY_LABEL[item.materialFamily];
		const current = totals.get(key);
		totals.set(key, {
			label,
			tone,
			rolls: (current?.rolls ?? 0) + item.rollCount
		});
	}
	const order = ['pla', 'petg', 'tpu', 'abs'];
	return [...totals.entries()]
		.sort((a, b) => {
			const ai = order.indexOf(a[0]);
			const bi = order.indexOf(b[0]);
			if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
			return a[1].label.localeCompare(b[1].label, undefined, { sensitivity: 'base' });
		})
		.map(([family, value]) => ({
			family,
			label: value.label,
			rolls: value.rolls,
			tone: value.tone
		}));
}

export function padCount(value: number, width = 2) {
	return String(Math.max(0, Math.floor(value))).padStart(width, '0');
}
