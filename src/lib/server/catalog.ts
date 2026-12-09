import { compareBrands } from '$lib/brands';
import { parseDirection } from '$lib/colors';
import { compareMaterials, isBasicFamily } from '$lib/materials';
import type { Brand, Color, Material, MaterialFamily } from '$lib/types';
import { getDb, getSqlite } from './db';

export type Catalog = {
	brands: Brand[];
	materials: Material[];
	colors: Color[];
};

type Cache = { path: string; catalog: Catalog };

let cache: Cache | null = null;

type ColorRow = {
	id: number;
	name: string;
	hex: string;
	brandId: number | null;
	materialId: number | null;
	extruderTemp: number | null;
	extruderTempMin: number | null;
	extruderTempMax: number | null;
	multiColorHexes: string | null;
	multiColorDirection: string | null;
	isCustom: number;
};

const COLOR_COLUMNS = `id, name, hex, brand_id as brandId, material_id as materialId,
	extruder_temp as extruderTemp, extruder_temp_min as extruderTempMin,
	extruder_temp_max as extruderTempMax,
	multi_color_hexes as multiColorHexes,
	multi_color_direction as multiColorDirection,
	is_custom as isCustom`;

export function mapColor(row: ColorRow): Color {
	return {
		id: row.id,
		name: row.name,
		hex: row.hex,
		brandId: row.brandId,
		materialId: row.materialId,
		extruderTemp: row.extruderTemp,
		extruderTempMin: row.extruderTempMin,
		extruderTempMax: row.extruderTempMax,
		multiColorHexes: row.multiColorHexes,
		multiColorDirection: parseDirection(row.multiColorDirection),
		isCustom: row.isCustom === 1
	};
}

export function getColor(id: number) {
	const row = getSqlite().prepare(`select ${COLOR_COLUMNS} from colors where id = ?`).get(id) as ColorRow | undefined;
	return row ? mapColor(row) : null;
}

export function queryCatalog(sqlite = getSqlite()): Catalog {
	const brands = (
		sqlite
			.prepare(
				'select id, name, website, is_custom as isCustom from brands'
			)
			.all() as { id: number; name: string; website: string | null; isCustom: number }[]
	)
		.map((row) => ({ ...row, isCustom: row.isCustom === 1 }))
		.sort((a, b) => compareBrands(a.name, b.name));

	const materials = (
		sqlite
			.prepare('select id, name, family, is_custom as isCustom from materials')
			.all() as { id: number; name: string; family: MaterialFamily; isCustom: number }[]
	)
		.map((row) => ({
			id: row.id,
			name: row.name,
			family: row.family,
			basic: isBasicFamily(row.family),
			isCustom: row.isCustom === 1
		}))
		.sort(compareMaterials);

	const colors = (
		sqlite
			.prepare(`select ${COLOR_COLUMNS} from colors order by name collate nocase`)
			.all() as ColorRow[]
	).map(mapColor);

	return { brands, materials, colors };
}

export function invalidateCatalog() {
	cache = null;
}

export function getCatalog(): Catalog {
	const { path, sqlite } = getDb();
	if (cache?.path === path) return cache.catalog;
	const catalog = queryCatalog(sqlite);
	cache = { path, catalog };
	return catalog;
}

export function colorsFor(brandId: number, materialId?: number) {
	return getCatalog().colors.filter((color) => {
		if (color.brandId !== brandId) return false;
		if (materialId == null) return true;
		return color.materialId == null || color.materialId === materialId;
	});
}

export function materialsForBrand(brandId: number, mode: 'basic' | 'full') {
	const catalog = getCatalog();
	const colors = catalog.colors.filter((color) => color.brandId === brandId);
	const universal = colors.some((color) => color.materialId == null);
	const allowed = catalog.materials.filter((material) => mode === 'full' || material.basic);
	if (universal) return allowed;
	const ids = new Set(colors.map((color) => color.materialId));
	return allowed.filter((material) => ids.has(material.id));
}
