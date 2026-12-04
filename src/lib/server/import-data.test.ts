import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, expect, it } from 'vitest';

const dir = mkdtempSync(path.join(tmpdir(), 'philament-import-'));
process.env.DATABASE_PATH = path.join(dir, 'phil-ament.db');
process.env.PHILAMENT_RESET_AUTH = '0';

import { hotEndLabel } from '$lib/format';
import { MAX_IMPORT_BYTES, SPOOL_WEIGHT_RULE, FILAMENT_WEIGHT_RULE } from '$lib/import-file';
import { POST } from '../../routes/api/import/+server';
import { colorsFor, invalidateCatalog } from './catalog';
import { closeDb, getDb, getSqlite } from './db';
import { exportInventory } from './export-data';
import { HttpError } from './http';
import { _failImportForTests, commitImport, previewImport } from './import-data';
import { addInventory, listInventory } from './inventory';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

function fixture(name: string) {
	return readFileSync(path.join(fixtures, name), 'utf8');
}

beforeAll(() => {
	closeDb();
	getDb();
});

afterEach(() => {
	_failImportForTests(null);
	const sqlite = getSqlite();
	sqlite.prepare('delete from inventory_items').run();
	sqlite.prepare('delete from colors where is_custom = 1').run();
	sqlite.prepare('delete from materials where is_custom = 1').run();
	sqlite.prepare('delete from brands where is_custom = 1').run();
	invalidateCatalog();
});

function bambu() {
	const sqlite = getSqlite();
	const brand = sqlite.prepare(`select id, name from brands where name = 'Bambu Lab'`).get() as { id: number; name: string };
	const pla = sqlite.prepare(`select id, name from materials where name = 'PLA'`).get() as { id: number; name: string };
	const green = colorsFor(brand.id, pla.id).find((color) => color.name === 'Bambu Green' && color.materialId === pla.id);
	const beige = colorsFor(brand.id, pla.id).find((color) => color.name === 'Beige' && color.materialId === pla.id);
	if (!green || !beige) throw new Error('expected Bambu Lab PLA colors');
	return { brand, pla, green, beige };
}

function canon(body: string) {
	const rows = JSON.parse(body) as Record<string, unknown>[];
	return rows.sort(
		(a, b) =>
			String(a.brand).localeCompare(String(b.brand)) ||
			String(a.material).localeCompare(String(b.material)) ||
			String(a.color).localeCompare(String(b.color))
	);
}

function seedRoundTrip() {
	commitImport(
		JSON.stringify([
			{
				brand: 'Round Trip Mills',
				material: 'PLA',
				color: 'Signal Red',
				hex: '#C4102A',
				roll_weight_g: 1000,
				roll_count: 3,
				low_stock_tracking: true,
				notes: 'a, "b"',
				hotend: '190\u2013220°C',
				updated_at: '2024-05-01T12:00:00.000Z',
				favorite: true,
				unknown_column: 'leave this'
			}
		]),
		'phil-ament-inventory.json',
		'replace'
	);
	const { brand, pla, green } = bambu();
	addInventory({
		brandId: brand.id,
		materialId: pla.id,
		colorId: green.id,
		rollCount: 2,
		notes: 'shelf, "A"',
		lowStockTracking: true
	});
	return { json: exportInventory('json').body, csv: exportInventory('csv').body };
}

function wipeCustom() {
	const sqlite = getSqlite();
	sqlite.prepare('delete from inventory_items').run();
	sqlite.prepare('delete from colors where is_custom = 1').run();
	sqlite.prepare('delete from materials where is_custom = 1').run();
	sqlite.prepare('delete from brands where is_custom = 1').run();
	invalidateCatalog();
}

function expectSpoolPreview(name: 'spoolman-spools.json' | 'spoolman-spools.csv', archivedRow: number, missingRow: number) {
	const preview = previewImport(fixture(name), name);
	expect(preview.source).toBe('spoolman-spools');
	expect(preview.weightRule).toBe(SPOOL_WEIGHT_RULE);
	expect(preview.summary).toMatchObject({ items: 2, rolls: 3, skipped: 2, matched: 1, custom: 1, limited: false });
	expect(preview.samples[0]).toMatchObject({
		brand: 'Bambu Lab',
		material: 'PLA',
		color: 'Bambu Green',
		hex: '#00AE42',
		rollCount: 2,
		custom: false
	});
	expect(preview.samples[0].notes).toContain('dry box');
	expect(preview.samples[0].notes).toContain('Location: Shelf A');
	expect(preview.samples[0].notes).not.toContain('250');
	expect(preview.samples[1]).toMatchObject({
		brand: 'Shop Filament',
		material: 'Glow PLA',
		color: 'Mint',
		hex: '#11AA88',
		rollCount: 1,
		custom: true
	});
	expect(preview.skipped).toEqual([
		{ row: archivedRow, reason: 'Archived spool' },
		{ row: missingRow, reason: 'Missing material' }
	]);
	expect(listInventory()).toHaveLength(0);
	return preview;
}

it('round trips a Phil-ament CSV export', () => {
	const { json, csv } = seedRoundTrip();
	const { brand, pla, beige } = bambu();
	addInventory({ brandId: brand.id, materialId: pla.id, colorId: beige.id, rollCount: 9, notes: 'decoy' });
	commitImport(csv, 'phil-ament-inventory.csv', 'replace');
	expect(canon(exportInventory('json').body)).toEqual(canon(json));
	expect(listInventory().some((item) => item.colorName === 'Beige')).toBe(false);
	expect(exportInventory('csv').body.charCodeAt(0)).toBe(0xfeff);
});

it('round trips a Phil-ament JSON export and restores custom hot-end temperatures', () => {
	const { json } = seedRoundTrip();
	const baseline = canon(json);
	wipeCustom();
	expect(listInventory()).toHaveLength(0);
	commitImport(json, 'phil-ament-inventory.json', 'replace');
	expect(canon(exportInventory('json').body)).toEqual(baseline);
	const red = listInventory().find((item) => item.colorName === 'Signal Red');
	expect(red?.rollCount).toBe(3);
	expect(red?.notes).toBe('a, "b"');
	expect(red?.lowStockTracking).toBe(true);
	expect(hotEndLabel(red!)).toBe('190–220°C');
	const custom = getSqlite().prepare(`select is_custom as isCustom from brands where name = 'Round Trip Mills'`).get() as {
		isCustom: number;
	};
	expect(custom.isCustom).toBe(1);
	const green = listInventory().find((item) => item.colorName === 'Bambu Green');
	expect(green?.notes).toBe('shelf, "A"');
	expect(green?.lowStockTracking).toBe(true);
	expect(green?.rollWeightG).toBe(1000);
});

it('imports a Spoolman spool export from CSV and JSON', () => {
	expectSpoolPreview('spoolman-spools.json', 3, 5);
	expectSpoolPreview('spoolman-spools.csv', 4, 6);
	const result = commitImport(fixture('spoolman-spools.json'), 'spoolman-spools.json', 'add');
	expect(result).toMatchObject({ mode: 'add', items: 2, rolls: 3, skipped: 2 });
	const green = listInventory().find((item) => item.colorName === 'Bambu Green');
	const mint = listInventory().find((item) => item.colorName === 'Mint');
	expect(green?.rollCount).toBe(2);
	expect(green?.brandName).toBe('Bambu Lab');
	expect(hotEndLabel(green!)).toBe('220°C');
	expect(mint?.rollCount).toBe(1);
	expect(mint?.notes).toContain('gift');
	expect(mint?.notes).toContain('Location: Drawer');
	expect(hotEndLabel(mint!)).toBe('205°C');
	const sqlite = getSqlite();
	const shop = sqlite.prepare(`select is_custom as isCustom from brands where name = 'Shop Filament'`).get() as {
		isCustom: number;
	};
	const glow = sqlite.prepare(`select is_custom as isCustom from materials where name = 'Glow PLA'`).get() as {
		isCustom: number;
	};
	const bambuBrand = sqlite.prepare(`select is_custom as isCustom from brands where name = 'Bambu Lab'`).get() as {
		isCustom: number;
	};
	expect(shop.isCustom).toBe(1);
	expect(glow.isCustom).toBe(1);
	expect(bambuBrand.isCustom).toBe(0);
	expect(sqlite.prepare(`select name from brands where name = 'ignore-me'`).get()).toBeUndefined();
});

it('imports a Spoolman filament export and a nested spool', () => {
	for (const name of ['spoolman-filaments.json', 'spoolman-filaments.csv'] as const) {
		const preview = previewImport(fixture(name), name);
		expect(preview.source).toBe('spoolman-filaments');
		expect(preview.weightRule).toBe(FILAMENT_WEIGHT_RULE);
		expect(preview.summary).toMatchObject({ items: 2, rolls: 2, skipped: 1, matched: 1, custom: 1 });
		expect(preview.samples[0]).toMatchObject({
			brand: 'eSun',
			material: 'PLA',
			color: 'Basic Aqua',
			hex: '#42C3D7',
			rollCount: 1,
			custom: false
		});
		expect(preview.samples[1]).toMatchObject({
			brand: 'Harbor Filament',
			material: 'PETG',
			color: 'Ocean',
			rollCount: 1,
			custom: true
		});
		expect(preview.skipped.map((skip) => skip.reason)).toEqual(['Missing brand']);
	}
	const nested = JSON.stringify([
		{
			id: 9,
			archived: false,
			used_weight: 50,
			remaining_weight: 950,
			comment: 'nested',
			location: 'Rack',
			filament: {
				name: 'Basic Aqua',
				material: 'PLA',
				color_hex: '42C3D7',
				settings_extruder_temp: 220,
				weight: 1000,
				density: 1.24,
				diameter: 1.75,
				vendor: { name: 'eSun' }
			},
			extra_field: { nope: true }
		}
	]);
	const preview = previewImport(nested, 'spools.json');
	expect(preview.source).toBe('spoolman-spools');
	expect(preview.summary.rolls).toBe(1);
	expect(preview.samples[0]).toMatchObject({ brand: 'eSun', color: 'Basic Aqua', rollCount: 1, custom: false });
	expect(preview.samples[0].notes).toContain('nested');
	expect(preview.samples[0].notes).toContain('Location: Rack');
	expect(preview.samples[0].notes).not.toContain('950');
});

it('adds quantities for the same color and replace swaps the whole inventory', () => {
	const { brand, pla, green, beige } = bambu();
	addInventory({
		brandId: brand.id,
		materialId: pla.id,
		colorId: green.id,
		rollCount: 2,
		notes: 'keep me',
		lowStockTracking: true
	});
	addInventory({ brandId: brand.id, materialId: pla.id, colorId: beige.id, rollCount: 1, notes: 'stay' });
	const file = fixture('spoolman-spools.json');
	commitImport(file, 'spoolman-spools.json', 'add');
	const added = listInventory();
	expect(added.find((item) => item.colorName === 'Bambu Green')?.rollCount).toBe(4);
	expect(added.find((item) => item.colorName === 'Bambu Green')?.notes).toBe('keep me');
	expect(added.find((item) => item.colorName === 'Bambu Green')?.lowStockTracking).toBe(true);
	expect(added.find((item) => item.colorName === 'Beige')?.notes).toBe('stay');
	expect(added.find((item) => item.colorName === 'Mint')?.rollCount).toBe(1);

	commitImport(file, 'spoolman-spools.json', 'add');
	expect(listInventory().find((item) => item.colorName === 'Bambu Green')?.rollCount).toBe(6);
	expect(listInventory().find((item) => item.colorName === 'Mint')?.rollCount).toBe(2);

	commitImport(file, 'spoolman-spools.json', 'replace');
	const replaced = listInventory();
	expect(replaced.some((item) => item.colorName === 'Beige')).toBe(false);
	expect(replaced.find((item) => item.colorName === 'Bambu Green')?.rollCount).toBe(2);
	expect(replaced.find((item) => item.colorName === 'Bambu Green')?.notes).not.toBe('keep me');
	expect(replaced.find((item) => item.colorName === 'Bambu Green')?.lowStockTracking).toBe(false);
	expect(replaced.find((item) => item.colorName === 'Mint')?.rollCount).toBe(1);
	expect(replaced).toHaveLength(2);
});

it('keeps the current inventory when a replace fails', () => {
	const { brand, pla, green } = bambu();
	addInventory({ brandId: brand.id, materialId: pla.id, colorId: green.id, rollCount: 2, notes: 'stay' });
	_failImportForTests(() => {
		throw new Error('disk full');
	});
	expect(() => commitImport(fixture('spoolman-spools.json'), 'spoolman-spools.json', 'replace')).toThrow(/disk full/);
	const items = listInventory();
	expect(items).toHaveLength(1);
	expect(items[0].notes).toBe('stay');
	expect(items[0].rollCount).toBe(2);
	expect(getSqlite().prepare(`select id from brands where name = 'Shop Filament'`).get()).toBeUndefined();
});

it('matches catalog names without case and does not guess an ambiguous hex', () => {
	const preview = previewImport(
		JSON.stringify([
			{
				brand: 'bambu lab',
				material: 'pla',
				color: 'bambu green',
				hex: '#00ae42',
				roll_count: 2,
				notes: '',
				low_stock_tracking: false,
				favorite: true
			},
			{ brand: 'Bambu Lab', material: 'PLA', color: 'Black', hex: '#000000', roll_count: 1, notes: '' },
			{ brand: 'Bambu Lab', material: 'PLA', color: 'Midnight', hex: '#000000', roll_count: 1, notes: '' },
			{ brand: 'Bambu Lab', material: 'PLA', color: 'Beige', hex: '#F7E6DE', roll_count: 'nope', notes: '' }
		]),
		'inventory.json'
	);
	expect(preview.samples.map((sample) => [sample.color, sample.custom, sample.rollCount])).toEqual([
		['Bambu Green', false, 2],
		['Black', false, 1],
		['Midnight', true, 1]
	]);
	expect(preview.skipped).toEqual([{ row: 4, reason: 'Roll count must be a whole number' }]);
	commitImport(
		JSON.stringify([
			{ brand: 'Bambu Lab', material: 'PLA', color: 'Beige', hex: '#F7E6DE', roll_count: 1, notes: 'ok', extra: 'column' },
			{ brand: 'Bambu Lab', material: 'PLA', color: 'Bambu Green', hex: '#00AE42', roll_count: 'nope', notes: '' }
		]),
		'rows.json',
		'add'
	);
	expect(listInventory().map((item) => item.colorName)).toEqual(['Beige']);
});

it('rejects bad files with a friendly error', () => {
	expect(() => previewImport('hello', 'notes.txt')).toThrow(HttpError);
	expect(() => previewImport('hello', 'notes.txt')).toThrow(/\.csv or \.json file/);
	expect(() => previewImport('', 'empty.json')).toThrow(/empty/);
	expect(() => previewImport('{', 'broken.json')).toThrow(/not valid JSON/);
	expect(() => previewImport(fixture('bad-unknown.json'), 'bad-unknown.json')).toThrow(/does not look like/);
	expect(() => previewImport('[]', 'empty-list.json')).toThrow(/no rows/);
	expect(() => previewImport('foo,bar\n1,2\n', 'data.csv')).toThrow(/does not look like/);
	expect(() => previewImport('brand,material,color,hex,roll_count\n', 'header.csv')).toThrow(/no rows/);
	expect(() => previewImport('brand,roll_count\n"unterminated', 'broken.csv')).toThrow(/could not be read/);
	expect(() => previewImport('{"brand":"A"\u0000}', 'null.json')).toThrow(/could not be read/);
	const huge = 'x'.repeat(MAX_IMPORT_BYTES + 1);
	expect(() => previewImport(huge, 'big.json')).toThrow(/too large/);
	expect(listInventory()).toHaveLength(0);
});

it('checks the uploaded file before importing it', async () => {
	const bad = await postFile(new File(['nope'], 'notes.txt', { type: 'text/plain' }));
	expect(bad.status).toBe(400);
	expect(((await bad.json()) as { error: string }).error).toMatch(/\.csv or \.json/);

	const empty = await postFile(new File([], 'empty.json', { type: 'application/json' }));
	expect(empty.status).toBe(400);

	const unknown = await postFile(new File([fixture('bad-unknown.json')], 'bad-unknown.json', { type: 'application/json' }));
	expect(unknown.status).toBe(400);
	expect(((await unknown.json()) as { error: string }).error).toMatch(/does not look like/);

	const preview = await postFile(
		new File([fixture('spoolman-filaments.json')], 'spoolman-filaments.json', { type: 'application/json' })
	);
	expect(preview.status).toBe(200);
	const body = (await preview.json()) as { source: string; summary: { items: number } };
	expect(body.source).toBe('spoolman-filaments');
	expect(body.summary.items).toBe(2);
	expect(listInventory()).toHaveLength(0);

	const added = await postFile(
		new File([fixture('spoolman-filaments.json')], 'spoolman-filaments.json', { type: 'application/json' }),
		'add'
	);
	expect(added.status).toBe(200);
	expect(listInventory()).toHaveLength(2);
});

async function postFile(file: File, mode?: string) {
	const form = new FormData();
	form.set('file', file);
	if (mode) form.set('mode', mode);
	const request = new Request('http://localhost/api/import', { method: 'POST', body: form });
	return POST({ request } as Parameters<typeof POST>[0]);
}
