import type { ColorDraft, StoredColor } from '$lib/colors';
import { storedColorFields } from '$lib/colors';
import { getColor, invalidateCatalog } from './catalog';
import { getSqlite } from './db';
import { asInteger, HttpError } from './http';

export function createCustomColor(input: Record<string, unknown>) {
	const brandId = asInteger(input.brandId, 'Brand');
	const materialId = asInteger(input.materialId, 'Material');
	const stored = requireStored(input);
	const sqlite = getSqlite();
	if (!sqlite.prepare('select id from brands where id = ?').get(brandId)) {
		throw new HttpError(400, 'Unknown brand.');
	}
	if (!sqlite.prepare('select id from materials where id = ?').get(materialId)) {
		throw new HttpError(400, 'Unknown material.');
	}
	assertUniqueName(brandId, materialId, stored.name);
	const info = sqlite
		.prepare(
			`insert into colors
				(name, hex, brand_id, material_id, extruder_temp, extruder_temp_min, extruder_temp_max, is_custom, multi_color_hexes, multi_color_direction)
			 values (?, ?, ?, ?, null, null, null, 1, ?, ?)`
		)
		.run(stored.name, stored.hex, brandId, materialId, stored.multiColorHexes, stored.multiColorDirection);
	invalidateCatalog();
	const color = getColor(Number(info.lastInsertRowid));
	if (!color) throw new HttpError(500, 'Could not read that color.');
	return color;
}

export function updateCustomColor(id: number, input: Record<string, unknown>) {
	const current = requireCustom(id, 'Only a custom color can be changed.');
	if (current.brandId == null) throw new HttpError(400, 'Unknown brand.');
	const stored = requireStored(input);
	assertUniqueName(current.brandId, current.materialId, stored.name, id);
	getSqlite()
		.prepare(
			`update colors
			 set name = ?, hex = ?, multi_color_hexes = ?, multi_color_direction = ?
			 where id = ?`
		)
		.run(stored.name, stored.hex, stored.multiColorHexes, stored.multiColorDirection, id);
	invalidateCatalog();
	const color = getColor(id);
	if (!color) throw new HttpError(500, 'Could not read that color.');
	return color;
}

export function deleteCustomColor(id: number) {
	requireCustom(id, 'Only a custom color can be deleted.');
	const sqlite = getSqlite();
	const used = sqlite.prepare('select count(*) as n from inventory_items where color_id = ?').get(id) as { n: number };
	if (used.n > 0) {
		throw new HttpError(400, 'Remove this color from your inventory before deleting it.');
	}
	sqlite.prepare('delete from colors where id = ?').run(id);
	invalidateCatalog();
}

function requireCustom(id: number, customMessage: string) {
	if (!Number.isInteger(id)) throw new HttpError(404, 'That color was not found.');
	const color = getColor(id);
	if (!color) throw new HttpError(404, 'That color was not found.');
	if (!color.isCustom) throw new HttpError(400, customMessage);
	return color;
}

function requireStored(input: Record<string, unknown>): StoredColor {
	if (typeof input.name !== 'string') throw new HttpError(400, 'Enter a name.');
	const kind = input.kind;
	if (kind !== 'solid' && kind !== 'gradient' && kind !== 'multicolor') {
		throw new HttpError(400, 'Choose solid, gradient, or multicolor.');
	}
	if (!Array.isArray(input.stops) || input.stops.some((stop) => typeof stop !== 'string')) {
		throw new HttpError(400, 'Enter a hex color like #AABBCC.');
	}
	const draft: ColorDraft = { name: input.name, kind, stops: input.stops };
	const stored = storedColorFields(draft);
	if (!stored.ok) throw new HttpError(400, stored.error);
	return stored.value;
}

function assertUniqueName(brandId: number, materialId: number | null, name: string, exceptId?: number) {
	const rows = getSqlite()
		.prepare(
			`select id, material_id as materialId from colors
			 where brand_id = ? and name = ? collate nocase`
		)
		.all(brandId, name) as { id: number; materialId: number | null }[];
	const clash = rows.some((row) => {
		if (exceptId != null && row.id === exceptId) return false;
		if (materialId == null || row.materialId == null) return true;
		return row.materialId === materialId;
	});
	if (clash) throw new HttpError(400, 'This brand already has a color with that name.');
}
