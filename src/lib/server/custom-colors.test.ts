import Database from 'better-sqlite3';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { swatchBackground } from '$lib/colors';
import { colorsFor, getCatalog, invalidateCatalog, materialsForBrand } from './catalog';
import { createCustomColor, deleteCustomColor, updateCustomColor } from './custom-colors';
import { closeDb, getDb, getSqlite } from './db';
import { exportInventory } from './export-data';
import { HttpError } from './http';
import { commitImport } from './import-data';
import { addInventory, deleteInventory, listInventory } from './inventory';
import { backfillCatalogColors } from './seed';

const dir = mkdtempSync(path.join(tmpdir(), 'philament-colors-'));
process.env.DATABASE_PATH = path.join(dir, 'phil-ament.db');
process.env.PHILAMENT_RESET_AUTH = '0';

beforeAll(() => {
	closeDb();
	getDb();
});

afterEach(() => {
	const sqlite = getSqlite();
	sqlite.prepare('delete from inventory_items').run();
	sqlite.prepare('delete from colors where is_custom = 1').run();
	invalidateCatalog();
});

function bambu() {
	const catalog = getCatalog();
	const brand = catalog.brands.find((entry) => entry.name === 'Bambu Lab');
	const pla = catalog.materials.find((entry) => entry.name === 'PLA');
	const petg = catalog.materials.find((entry) => entry.name === 'PETG');
	if (!brand || !pla || !petg) throw new Error('expected Bambu Lab PLA and PETG');
	const builtIn = colorsFor(brand.id, pla.id).find((color) => !color.isCustom);
	if (!builtIn) throw new Error('expected a built-in Bambu color');
	return { brand, pla, petg, builtIn };
}

function execMigration(sqlite: Database.Database, file: string) {
	for (const statement of readFileSync(file, 'utf8').split('--> statement-breakpoint')) {
		const sql = statement.trim();
		if (sql) sqlite.exec(sql);
	}
}

it('keeps SpoolmanDB multi-color direction and renders both kinds', () => {
	const colors = getCatalog().colors;
	const gradient = colors.find((color) => color.multiColorDirection === 'longitudinal');
	const split = colors.find((color) => color.multiColorDirection === 'coaxial');
	expect(gradient?.isCustom).toBe(false);
	expect(split?.isCustom).toBe(false);
	expect(gradient?.multiColorHexes).toBe(gradient?.hex);
	expect(gradient && gradient.hex.includes(',')).toBe(true);
	const smooth = swatchBackground(gradient!.hex, gradient!.multiColorDirection);
	expect(smooth).toBe(`linear-gradient(135deg, ${gradient!.hex.split(',').join(', ')})`);
	expect(smooth.includes('%')).toBe(false);
	expect(swatchBackground(split!.hex, split!.multiColorDirection)).toContain('%');
	const columns = getSqlite().prepare('pragma table_info(colors)').all() as { name: string }[];
	expect(columns.map((column) => column.name)).toEqual(
		expect.arrayContaining(['multi_color_hexes', 'multi_color_direction'])
	);
});

it('stores a custom gradient on the brand and material, then edits it', () => {
	const { brand, pla, petg, builtIn } = bambu();
	const before = materialsForBrand(brand.id, 'full').map((material) => material.id);
	const created = createCustomColor({
		brandId: brand.id,
		materialId: pla.id,
		name: '  Sunset   Gradient ',
		kind: 'gradient',
		stops: ['#e23b3b', '#F0B429', '#2f6fed']
	});
	expect(created.isCustom).toBe(true);
	expect(created.materialId).toBe(pla.id);
	expect(created.hex).toBe('#E23B3B,#F0B429,#2F6FED');
	expect(created.multiColorHexes).toBe(created.hex);
	expect(created.multiColorDirection).toBe('longitudinal');
	expect(colorsFor(brand.id, pla.id).some((color) => color.id === created.id)).toBe(true);
	expect(colorsFor(brand.id, petg.id).some((color) => color.id === created.id)).toBe(false);
	expect(materialsForBrand(brand.id, 'full').map((material) => material.id)).toEqual(before);

	const added = addInventory({
		brandId: brand.id,
		materialId: pla.id,
		colorId: created.id,
		rollCount: 2
	});
	expect(added.item.multiColorDirection).toBe('longitudinal');
	expect(added.item.multiColorHexes).toBe('#E23B3B,#F0B429,#2F6FED');
	expect(swatchBackground(added.item.hex, added.item.multiColorDirection)).toBe(
		'linear-gradient(135deg, #E23B3B, #F0B429, #2F6FED)'
	);

	const updated = updateCustomColor(created.id, {
		name: 'sunset gradient',
		kind: 'multicolor',
		stops: ['#111111', '#EEEEEE']
	});
	expect(updated.name).toBe('sunset gradient');
	expect(updated.multiColorDirection).toBe('coaxial');
	expect(listInventory()[0]?.multiColorDirection).toBe('coaxial');
	expect(swatchBackground(listInventory()[0]!.hex, 'coaxial')).toContain('%');

	expect(() =>
		updateCustomColor(builtIn.id, { name: 'Nope', kind: 'solid', stops: ['#112233'] })
	).toThrow(/custom color/);
	expect(() => deleteCustomColor(builtIn.id)).toThrow(/custom color/);
	expect(() => deleteCustomColor(created.id)).toThrow(/inventory/);
	deleteInventory(added.item.id);
	deleteCustomColor(created.id);
	expect(colorsFor(brand.id, pla.id).some((color) => color.id === created.id)).toBe(false);
});

it('rejects bad custom colors and duplicate names', () => {
	const { brand, pla } = bambu();
	createCustomColor({ brandId: brand.id, materialId: pla.id, name: 'Mint', kind: 'solid', stops: ['#11aa88'] });
	expect(() =>
		createCustomColor({ brandId: brand.id, materialId: pla.id, name: 'mint', kind: 'solid', stops: ['#000000'] })
	).toThrow(HttpError);
	expect(() =>
		createCustomColor({ brandId: brand.id, materialId: pla.id, name: 'Short', kind: 'gradient', stops: ['#112233'] })
	).toThrow(/2 to 4/);
	expect(() =>
		createCustomColor({ brandId: brand.id, materialId: pla.id, name: 'Bad', kind: 'solid', stops: ['red'] })
	).toThrow(/hex/);
	expect(() => createCustomColor({ brandId: 0, materialId: pla.id, name: 'Ghost', kind: 'solid', stops: ['#112233'] })).toThrow(
		/brand/i
	);
});

it('round-trips a gradient through export and import', () => {
	const { brand, pla } = bambu();
	const created = createCustomColor({
		brandId: brand.id,
		materialId: pla.id,
		name: 'Import Gradient',
		kind: 'gradient',
		stops: ['#112233', '#AABBCC', '#00FF00']
	});
	const added = addInventory({
		brandId: brand.id,
		materialId: pla.id,
		colorId: created.id,
		rollCount: 1,
		notes: 'shelf'
	});
	const exported = exportInventory('json').body;
	expect(exported).toContain('"multi_color_direction": "longitudinal"');
	deleteInventory(added.item.id);
	deleteCustomColor(created.id);
	commitImport(exported, 'phil-ament-inventory.json', 'replace');
	const item = listInventory().find((entry) => entry.colorName === 'Import Gradient');
	expect(item?.multiColorDirection).toBe('longitudinal');
	expect(item?.hex).toBe('#112233,#AABBCC,#00FF00');
	expect(swatchBackground(item!.hex, item!.multiColorDirection)).toBe(
		'linear-gradient(135deg, #112233, #AABBCC, #00FF00)'
	);
});

it('fills direction on catalog colors that were stored before the column existed', () => {
	const gradient = getCatalog().colors.find((color) => color.multiColorDirection === 'longitudinal');
	if (!gradient) throw new Error('expected a longitudinal catalog color');
	const sqlite = getSqlite();
	sqlite.prepare('update colors set multi_color_direction = null where id = ?').run(gradient.id);
	invalidateCatalog();
	expect(backfillCatalogColors(sqlite)).toBeGreaterThan(0);
	invalidateCatalog();
	expect(getCatalog().colors.find((color) => color.id === gradient.id)?.multiColorDirection).toBe('longitudinal');

	const { brand, pla } = bambu();
	const custom = createCustomColor({
		brandId: brand.id,
		materialId: pla.id,
		name: 'Leave Me',
		kind: 'gradient',
		stops: ['#111111', '#EEEEEE']
	});
	sqlite.prepare('update colors set multi_color_direction = null where id = ?').run(custom.id);
	backfillCatalogColors(sqlite);
	invalidateCatalog();
	expect(getCatalog().colors.find((color) => color.id === custom.id)?.multiColorDirection).toBeNull();
});

it('migrates an existing database without dropping colors or inventory', () => {
	const file = path.join(dir, 'legacy.db');
	const sqlite = new Database(file);
	sqlite.pragma('foreign_keys = ON');
	execMigration(sqlite, 'drizzle/0000_init.sql');
	execMigration(sqlite, 'drizzle/0001_low_stock_tracking.sql');
	sqlite.prepare('insert into brands (name, is_custom) values (?, 0)').run('Old Mill');
	sqlite.prepare('insert into materials (name, family, is_custom) values (?, ?, 0)').run('PLA', 'pla');
	sqlite
		.prepare('insert into colors (name, hex, brand_id, material_id, is_custom) values (?, ?, 1, 1, 0)')
		.run('Flame', '#DF6360,#F69875');
	sqlite
		.prepare('insert into colors (name, hex, brand_id, material_id, is_custom) values (?, ?, 1, 1, 0)')
		.run('Red', '#AA0000');
	sqlite
		.prepare(
			'insert into inventory_items (brand_id, material_id, color_id, roll_count, created_at, updated_at) values (1, 1, 1, 3, 0, 0)'
		)
		.run();
	execMigration(sqlite, 'drizzle/0002_custom_colors.sql');
	const flame = sqlite.prepare(`select hex, multi_color_hexes as multi, multi_color_direction as direction from colors where name = 'Flame'`).get() as {
		hex: string;
		multi: string;
		direction: string | null;
	};
	const red = sqlite.prepare(`select multi_color_hexes as multi from colors where name = 'Red'`).get() as { multi: string | null };
	const item = sqlite.prepare('select roll_count as rollCount from inventory_items').get() as { rollCount: number };
	expect(flame.hex).toBe('#DF6360,#F69875');
	expect(flame.multi).toBe('#DF6360,#F69875');
	expect(flame.direction).toBeNull();
	expect(red.multi).toBeNull();
	expect(item.rollCount).toBe(3);
	sqlite.close();
});
