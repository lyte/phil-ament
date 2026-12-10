import { describe, expect, it } from 'vitest';
import catalogData from '$lib/server/catalog/catalog-data.json';
import { matchLabel, textFromBarcode, type MatchCatalog } from './label-match';

const fixture: MatchCatalog = {
	brands: [
		{ id: 1, name: 'Bambu Lab' },
		{ id: 2, name: 'eSun' },
		{ id: 3, name: 'Generic' }
	],
	materials: [
		{ id: 10, name: 'PLA' },
		{ id: 11, name: 'PLA Matte' },
		{ id: 12, name: 'PLA+' },
		{ id: 13, name: 'PETG' },
		{ id: 14, name: 'PETG-CF' }
	],
	colors: [
		{ id: 100, name: 'Jade White', brandId: 1, materialId: 10 },
		{ id: 101, name: 'White', brandId: 1, materialId: 10 },
		{ id: 102, name: 'Charcoal', brandId: 1, materialId: 11 },
		{ id: 103, name: 'Basic Fire Engine Red', brandId: 2, materialId: 12 },
		{ id: 104, name: 'Red', brandId: 2, materialId: 12 },
		{ id: 105, name: 'Grey', brandId: 3, materialId: null },
		{ id: 106, name: 'Galaxy Night', brandId: 1, materialId: 10, isCustom: true },
		{ id: 107, name: 'Black', brandId: 1, materialId: 10 },
		{ id: 108, name: 'Black', brandId: 2, materialId: 13 }
	]
};

function spoolmanCatalog(): MatchCatalog {
	const file = catalogData as {
		brands: string[];
		materials: string[];
		colors: { b: string; m: string; n: string }[];
	};
	const brands = file.brands.map((name, index) => ({ id: index + 1, name }));
	const materials = file.materials.map((name, index) => ({ id: index + 1, name }));
	const brandId = new Map(brands.map((brand) => [brand.name, brand.id]));
	const materialId = new Map(materials.map((material) => [material.name, material.id]));
	const colors = file.colors.map((color, index) => ({
		id: index + 1,
		name: color.n,
		brandId: brandId.get(color.b) ?? null,
		materialId: materialId.get(color.m) ?? null
	}));
	const genericId = 10001;
	brands.push({ id: genericId, name: 'Generic' });
	for (const [index, name] of ['White', 'Black', 'Grey', 'Red', 'Blue'].entries()) {
		colors.push({ id: 20000 + index, name, brandId: genericId, materialId: null });
	}
	return { brands, materials, colors };
}

const spoolman = spoolmanCatalog();

describe('textFromBarcode', () => {
	it('ignores a numeric product code', () => {
		expect(textFromBarcode('0123456789012')).toBeNull();
		expect(textFromBarcode('  5901234123457  ')).toBeNull();
	});

	it('keeps words from a product URL', () => {
		expect(textFromBarcode('https://us.store.bambulab.com/products/pla-jade-white')).toBe(
			'bambulab products pla jade white'
		);
	});

	it('keeps a code that already names the filament', () => {
		expect(textFromBarcode('eSun PLA+ Fire Engine Red')).toBe('eSun PLA+ Fire Engine Red');
	});
});

describe('matchLabel', () => {
	it('matches case, spacing, and line breaks', () => {
		const match = matchLabel('  BAMBU   LAB\nPLA\nJade   White ', fixture);
		expect(match.brand?.name).toBe('Bambu Lab');
		expect(match.material?.name).toBe('PLA');
		expect(match.color?.name).toBe('Jade White');
		expect(match.colorName).toBeNull();
	});

	it('matches noisy OCR strings', () => {
		const spaced = matchLabel('Bamb u Lab  P1A  Jode Wh1te', fixture);
		expect(spaced.brand?.name).toBe('Bambu Lab');
		expect(spaced.material?.name).toBe('PLA');
		expect(spaced.color?.name).toBe('Jade White');

		const digits = matchLabel('8ambu Lab P1A Black', fixture);
		expect(digits.brand?.name).toBe('Bambu Lab');
		expect(digits.material?.name).toBe('PLA');
		expect(digits.color?.name).toBe('Black');

		const petg = matchLabel('eSun PET6 Black', fixture);
		expect(petg.brand?.name).toBe('eSun');
		expect(petg.material?.name).toBe('PETG');
		expect(petg.color?.name).toBe('Black');
	});

	it('prefers the more specific material', () => {
		const matte = matchLabel('Bambu Lab PLA Matte Charcoal', fixture);
		expect(matte.material?.name).toBe('PLA Matte');
		expect(matte.color?.name).toBe('Charcoal');

		const plus = matchLabel('eSun pla + fire engine red', fixture);
		expect(plus.material?.name).toBe('PLA+');
		expect(plus.color?.name).toBe('Basic Fire Engine Red');
	});

	it('matches a custom color on that brand', () => {
		const match = matchLabel('Bambu Lab PLA Galaxy Night', fixture);
		expect(match.color).toMatchObject({ name: 'Galaxy Night', isCustom: true });
	});

	it('treats grey and gray as the same color', () => {
		const match = matchLabel('Generic PETG Gray', fixture);
		expect(match.brand?.name).toBe('Generic');
		expect(match.material?.name).toBe('PETG');
		expect(match.color?.name).toBe('Grey');
	});

	it('returns no match when the text is unrelated', () => {
		const match = matchLabel('hello there 12345', fixture);
		expect(match.brand).toBeNull();
		expect(match.material).toBeNull();
		expect(match.color).toBeNull();
	});

	it('leaves an unmatched color name when the brand and material match', () => {
		const match = matchLabel('Bambu Lab PLA Starlight Pink', fixture);
		expect(match.brand?.name).toBe('Bambu Lab');
		expect(match.material?.name).toBe('PLA');
		expect(match.color).toBeNull();
		expect(match.colorName).toBe('Starlight Pink');
	});
});

describe('matchLabel against SpoolmanDB', () => {
	it('matches noisy OCR for a real Bambu spool', () => {
		const match = matchLabel('8ambu  Lab   P1A   Jode   Wh1te', spoolman);
		expect(match.brand?.name).toBe('Bambu Lab');
		expect(match.material?.name).toBe('PLA');
		expect(match.color?.name).toBe('Jade White');
	});

	it('matches eSun PLA+ fire engine red without the basic prefix', () => {
		const match = matchLabel('ESUN    pla +    fire   engine   red', spoolman);
		expect(match.brand?.name).toBe('eSun');
		expect(match.material?.name).toBe('PLA+');
		expect(match.color?.name).toBe('Fire Engine Red');
	});

	it('reads a product URL as the same spool', () => {
		const text = textFromBarcode('https://us.store.bambulab.com/products/pla-jade-white');
		expect(text).toBeTruthy();
		const match = matchLabel(text ?? '', spoolman);
		expect(match.brand?.name).toBe('Bambu Lab');
		expect(match.material?.name).toBe('PLA');
		expect(match.color?.name).toBe('Jade White');
	});

	it('does not invent a color when only the brand and material are known', () => {
		const match = matchLabel('Bambu Lab PLA Starlight Pink', spoolman);
		expect(match.brand?.name).toBe('Bambu Lab');
		expect(match.material?.name).toBe('PLA');
		expect(match.color).toBeNull();
		expect(match.colorName).toBe('Starlight Pink');
	});
});
