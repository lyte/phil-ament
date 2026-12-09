import { ROLL_WEIGHT_G } from '$lib/format';
import {
	type ImportCandidate,
	type ImportPreview,
	type ParsedImport,
	readImportFile,
	ImportError,
	normalizeHex
} from '$lib/import-file';
import { familyOf, isBasicFamily } from '$lib/materials';
import type { Color, MultiColorDirection } from '$lib/types';
import type { Catalog } from './catalog';
import { invalidateCatalog, queryCatalog } from './catalog';
import { getSqlite } from './db';
import { HttpError } from './http';

const FALLBACK_HEX = '#8E8E8E';

export type ImportMode = 'add' | 'replace';

export type ImportResult = {
	mode: ImportMode;
	items: number;
	rolls: number;
	skipped: number;
};

type Match = {
	brandId: number | null;
	materialId: number | null;
	colorId: number | null;
	brandName: string;
	materialName: string;
	colorName: string;
	hex: string;
	multiColorDirection: MultiColorDirection | null;
	custom: boolean;
};

type Combined = {
	brand: string;
	material: string;
	color: string;
	hex: string | null;
	multiColorDirection: MultiColorDirection | null;
	rollCount: number;
	notes: string;
	lowStockTracking: boolean;
	extruderTemp: number | null;
	extruderTempMin: number | null;
	extruderTempMax: number | null;
	updatedAt: number | null;
	display: Match;
	limited: boolean;
};

let failImportForTests: (() => void) | null = null;

/** Test hook. Throws inside the replace/add transaction so a failure rolls back. */
export function _failImportForTests(fail: (() => void) | null) {
	failImportForTests = fail;
}

export function previewImport(text: string, filename: string): ImportPreview {
	const { parsed, combined } = plan(text, filename);
	return toPreview(parsed, combined);
}

export function commitImport(text: string, filename: string, mode: ImportMode): ImportResult {
	const { parsed, combined } = plan(text, filename);
	if (combined.length === 0) throw new HttpError(400, 'Nothing to import. Every row was skipped.');
	const sqlite = getSqlite();
	const run = sqlite.transaction(() => {
		if (mode === 'replace') sqlite.prepare('delete from inventory_items').run();
		failImportForTests?.();
		const snap = queryCatalog(sqlite);
		for (const row of combined) saveRow(sqlite, snap, row, mode);
	});
	try {
		run();
	} catch (error) {
		if (error instanceof ImportError) throw new HttpError(400, error.message);
		throw error;
	}
	invalidateCatalog();
	return {
		mode,
		items: combined.length,
		rolls: combined.reduce((sum, row) => sum + row.rollCount, 0),
		skipped: parsed.skipped.length
	};
}

function plan(text: string, filename: string) {
	let parsed: ParsedImport;
	try {
		parsed = readImportFile(text, filename);
	} catch (error) {
		if (error instanceof ImportError) throw new HttpError(400, error.message);
		throw error;
	}
	const combined = combine(parsed.candidates, queryCatalog());
	return { parsed, combined };
}

function toPreview(parsed: ParsedImport, combined: Combined[]): ImportPreview {
	return {
		source: parsed.source,
		sourceLabel: parsed.sourceLabel,
		weightRule: parsed.weightRule,
		summary: {
			items: combined.length,
			rolls: combined.reduce((sum, row) => sum + row.rollCount, 0),
			skipped: parsed.skipped.length,
			matched: combined.filter((row) => !row.display.custom).length,
			custom: combined.filter((row) => row.display.custom).length,
			limited: combined.some((row) => row.limited)
		},
		samples: combined.slice(0, 5).map((row) => ({
			brand: row.display.brandName,
			material: row.display.materialName,
			color: row.display.colorName,
			hex: row.display.hex,
			multiColorDirection: row.display.multiColorDirection,
			rollCount: row.rollCount,
			notes: row.notes,
			custom: row.display.custom,
			lowStockTracking: row.lowStockTracking
		})),
		skipped: parsed.skipped.slice(0, 50)
	};
}

function combine(candidates: ImportCandidate[], catalog: Catalog) {
	const groups = new Map<string, Combined>();
	for (const candidate of candidates) {
		const display = matchCandidate(candidate, catalog);
		const key = groupKey(display);
		const existing = groups.get(key);
		if (!existing) {
			groups.set(key, {
				brand: candidate.brand,
				material: candidate.material,
				color: candidate.color,
				hex: candidate.hex,
				multiColorDirection: candidate.multiColorDirection,
				rollCount: candidate.rollCount,
				notes: candidate.notes,
				lowStockTracking: candidate.lowStockTracking,
				extruderTemp: candidate.extruderTemp,
				extruderTempMin: candidate.extruderTempMin,
				extruderTempMax: candidate.extruderTempMax,
				updatedAt: candidate.updatedAt,
				display,
				limited: false
			});
			continue;
		}
		const next = existing.rollCount + candidate.rollCount;
		if (next > 999) existing.limited = true;
		existing.rollCount = Math.min(999, next);
		existing.notes = mergeNotes(existing.notes, candidate.notes);
		existing.lowStockTracking = existing.lowStockTracking || candidate.lowStockTracking;
		if (existing.extruderTemp == null && existing.extruderTempMin == null) {
			existing.extruderTemp = candidate.extruderTemp;
			existing.extruderTempMin = candidate.extruderTempMin;
			existing.extruderTempMax = candidate.extruderTempMax;
		}
		if (candidate.updatedAt != null && (existing.updatedAt == null || candidate.updatedAt > existing.updatedAt)) {
			existing.updatedAt = candidate.updatedAt;
		}
	}
	return [...groups.values()];
}

function groupKey(match: Match) {
	if (match.brandId != null && match.materialId != null && match.colorId != null) {
		return `id:${match.brandId}:${match.materialId}:${match.colorId}`;
	}
	return `new:${compactName(match.brandName)}|${compactName(match.materialName)}|${compactName(match.colorName)}|${match.hex}`;
}

function saveRow(sqlite: ReturnType<typeof getSqlite>, snap: Catalog, row: Combined, mode: ImportMode) {
	const ids = ensureIds(sqlite, snap, row);
	const now = Date.now();
	const existing = sqlite
		.prepare(
			`select id, roll_count as rollCount, notes, low_stock_tracking as lowStockTracking
			 from inventory_items
			 where brand_id = ? and material_id = ? and color_id = ? and roll_weight_g = ?`
		)
		.get(ids.brandId, ids.materialId, ids.colorId, ROLL_WEIGHT_G) as
		| { id: number; rollCount: number; notes: string; lowStockTracking: number }
		| undefined;
	if (existing) {
		const rollCount = Math.min(999, existing.rollCount + row.rollCount);
		const notes = existing.notes.trim() ? existing.notes : row.notes;
		const low = existing.lowStockTracking === 1 || row.lowStockTracking;
		sqlite
			.prepare(
				`update inventory_items
				 set roll_count = ?, notes = ?, low_stock_tracking = ?, updated_at = ?
				 where id = ?`
			)
			.run(rollCount, notes, low ? 1 : 0, now, existing.id);
		return;
	}
	const stamp = mode === 'replace' && row.updatedAt != null ? row.updatedAt : now;
	sqlite
		.prepare(
			`insert into inventory_items
				(brand_id, material_id, color_id, roll_weight_g, roll_count, low_stock_tracking, notes, created_at, updated_at)
			 values (?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(
			ids.brandId,
			ids.materialId,
			ids.colorId,
			ROLL_WEIGHT_G,
			row.rollCount,
			row.lowStockTracking ? 1 : 0,
			row.notes,
			stamp,
			stamp
		);
}

function ensureIds(sqlite: ReturnType<typeof getSqlite>, snap: Catalog, row: Combined) {
	let match = matchCandidate(
		{
			brand: row.brand,
			material: row.material,
			color: row.color,
			hex: row.hex,
			multiColorDirection: row.multiColorDirection
		},
		snap
	);
	if (match.brandId == null) match = { ...match, brandId: insertBrand(sqlite, snap, match.brandName) };
	if (match.materialId == null) {
		match = { ...match, materialId: insertMaterial(sqlite, snap, match.materialName) };
	}
	if (match.colorId == null) match = { ...match, colorId: insertColor(sqlite, snap, match, row) };
	if (match.brandId == null || match.materialId == null || match.colorId == null) {
		throw new ImportError('That file could not be imported.');
	}
	return { brandId: match.brandId, materialId: match.materialId, colorId: match.colorId };
}

function insertBrand(sqlite: ReturnType<typeof getSqlite>, snap: Catalog, name: string) {
	try {
		const info = sqlite.prepare('insert into brands (name, website, is_custom) values (?, null, 1)').run(name);
		const brand = { id: Number(info.lastInsertRowid), name, website: null, isCustom: true };
		snap.brands.push(brand);
		return brand.id;
	} catch (error) {
		const found = sqlite
			.prepare('select id, name, website, is_custom as isCustom from brands where lower(name) = lower(?)')
			.get(name) as { id: number; name: string; website: string | null; isCustom: number } | undefined;
		if (!found) throw error;
		const brand = { id: found.id, name: found.name, website: found.website, isCustom: found.isCustom === 1 };
		if (!snap.brands.some((entry) => entry.id === brand.id)) snap.brands.push(brand);
		return brand.id;
	}
}

function insertMaterial(sqlite: ReturnType<typeof getSqlite>, snap: Catalog, name: string) {
	const family = familyOf(name);
	try {
		const info = sqlite.prepare('insert into materials (name, family, is_custom) values (?, ?, 1)').run(name, family);
		const material = {
			id: Number(info.lastInsertRowid),
			name,
			family,
			basic: isBasicFamily(family),
			isCustom: true
		};
		snap.materials.push(material);
		return material.id;
	} catch (error) {
		const found = findByName(snap.materials, name) ?? findByName(queryCatalog(sqlite).materials, name);
		if (!found) throw error;
		if (!snap.materials.some((entry) => entry.id === found.id)) snap.materials.push(found);
		return found.id;
	}
}

function insertColor(
	sqlite: ReturnType<typeof getSqlite>,
	snap: Catalog,
	match: Match,
	row: Combined
) {
	const multiHexes = match.hex.includes(',') ? match.hex : null;
	const direction = multiHexes ? match.multiColorDirection : null;
	const info = sqlite
		.prepare(
			`insert into colors
				(name, hex, brand_id, material_id, extruder_temp, extruder_temp_min, extruder_temp_max, is_custom, multi_color_hexes, multi_color_direction)
			 values (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
		)
		.run(
			match.colorName,
			match.hex,
			match.brandId,
			match.materialId,
			row.extruderTemp,
			row.extruderTempMin,
			row.extruderTempMax,
			multiHexes,
			direction
		);
	const color: Color = {
		id: Number(info.lastInsertRowid),
		name: match.colorName,
		hex: match.hex,
		brandId: match.brandId,
		materialId: match.materialId,
		extruderTemp: row.extruderTemp,
		extruderTempMin: row.extruderTempMin,
		extruderTempMax: row.extruderTempMax,
		multiColorHexes: multiHexes,
		multiColorDirection: direction,
		isCustom: true
	};
	snap.colors.push(color);
	return color.id;
}

function matchCandidate(
	candidate: Pick<ImportCandidate, 'brand' | 'material' | 'color' | 'hex' | 'multiColorDirection'>,
	catalog: Catalog
): Match {
	const brand = findByName(catalog.brands, candidate.brand);
	const material = findByName(catalog.materials, candidate.material);
	const color = brand && material ? findColor(catalog.colors, brand.id, material.id, candidate.color, candidate.hex) : null;
	const hex = color ? (normalizeHex(color.hex) ?? color.hex) : (candidate.hex ?? FALLBACK_HEX);
	return {
		brandId: brand?.id ?? null,
		materialId: material?.id ?? null,
		colorId: color?.id ?? null,
		brandName: brand?.name ?? candidate.brand,
		materialName: material?.name ?? candidate.material,
		colorName: color?.name ?? candidate.color,
		hex,
		multiColorDirection: color
			? color.multiColorDirection
			: hex.includes(',')
				? candidate.multiColorDirection
				: null,
		custom: !brand || !material || !color
	};
}

function findColor(colors: Color[], brandId: number, materialId: number, colorName: string, hex: string | null) {
	const pool = colors.filter((color) => color.brandId === brandId && (color.materialId == null || color.materialId === materialId));
	const wanted = normName(colorName);
	const named = pool.filter((color) => normName(color.name) === wanted);
	const namedHex = hex ? named.filter((color) => sameHex(color.hex, hex)) : [];
	if (namedHex.length) return preferMaterial(namedHex, materialId);
	if (named.length === 1) return named[0];
	if (named.length > 1) return preferMaterial(named, materialId);
	if (!hex) return null;
	const hexHits = pool.filter((color) => sameHex(color.hex, hex));
	if (hexHits.length === 1) return hexHits[0];
	if (hexHits.length > 1) {
		const inside = hexHits.filter((color) => {
			const name = normName(color.name);
			return name.length >= 3 && wanted.includes(name);
		});
		if (inside.length) {
			const longest = Math.max(...inside.map((color) => normName(color.name).length));
			const top = inside.filter((color) => normName(color.name).length === longest);
			if (top.length === 1) return top[0];
		}
	}
	return null;
}

function preferMaterial(colors: Color[], materialId: number) {
	return colors.find((color) => color.materialId === materialId) ?? colors[0];
}

function sameHex(catalogHex: string, hex: string) {
	return normalizeHex(catalogHex) === hex;
}

function findByName<T extends { name: string }>(rows: T[], name: string) {
	const wanted = normName(name);
	const exact = rows.find((row) => normName(row.name) === wanted);
	if (exact) return exact;
	const compact = compactName(name);
	if (!compact) return null;
	const hits = rows.filter((row) => compactName(row.name) === compact);
	return hits.length === 1 ? hits[0] : null;
}

function normName(value: string) {
	return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function compactName(value: string) {
	return normName(value).replace(/[\s_-]/g, '');
}

function mergeNotes(current: string, extra: string) {
	const next = extra.trim();
	if (!next) return current;
	if (!current) return next;
	if (current.includes(next)) return current;
	const joined = `${current}\n${next}`;
	return joined.length > 2000 ? joined.slice(0, 2000) : joined;
}
