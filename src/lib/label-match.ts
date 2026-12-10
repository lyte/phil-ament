export type MatchBrand = { id: number; name: string };
export type MatchMaterial = { id: number; name: string };
export type MatchColor = {
	id: number;
	name: string;
	brandId: number | null;
	materialId: number | null;
	isCustom?: boolean;
};

export type MatchCatalog = {
	brands: MatchBrand[];
	materials: MatchMaterial[];
	colors: MatchColor[];
};

export type LabelMatch = {
	text: string;
	brand: MatchBrand | null;
	material: MatchMaterial | null;
	color: MatchColor | null;
	/** Name to offer when the scanned color is not in the catalog. */
	colorName: string | null;
};

type Token = { raw: string; forms: string[] };

const FILLER = new Set([
	'basic',
	'support',
	'for',
	'the',
	'and',
	'with',
	'series',
	'filament',
	'spool',
	'roll',
	'rolls',
	'kg',
	'net',
	'weight',
	'diameter',
	'mm',
	'product',
	'products',
	'store',
	'www',
	'premium',
	'color',
	'colour',
	'type',
	'material',
	'brand',
	'ref',
	'sku',
	'item',
	'new',
	'pack',
	'https',
	'http',
	'com',
	'label',
	'print',
	'printing'
]);

const COLOR_STOP = new Set(['basic', 'support', 'for', 'the', 'and', 'with', 'series']);

const POLYMER_REST = /^(pla\+?|petg|abs\+?|asa|tpu|pet|hips|pc|pp|pa|pva|nylon)$/;

const HOST_NOISE = new Set(['www', 'store', 'shop', 'com', 'net', 'org', 'io', 'co', 'uk', 'us', 'eu']);

const DIGIT_ALTS: Record<string, string[]> = {
	'0': ['o'],
	'1': ['i', 'l'],
	'2': ['z'],
	'5': ['s'],
	'6': ['g'],
	'8': ['b']
};

/** Collapse a barcode or QR payload into words worth matching. Numeric product codes are ignored. */
export function textFromBarcode(raw: string): string | null {
	const trimmed = raw.trim();
	if (!trimmed || /^[\d\s-]{6,}$/.test(trimmed)) return null;

	let text = trimmed;
	try {
		const url = new URL(trimmed);
		if (url.protocol === 'http:' || url.protocol === 'https:') {
			const host = url.hostname
				.replace(/^www\d?\./, '')
				.split('.')
				.filter((part) => part && !HOST_NOISE.has(part.toLowerCase()) && !/^\d+$/.test(part));
			const path = decodeURIComponent(`${url.pathname} ${url.search}`).replace(/[+#?=&.\-_/%]+/g, ' ');
			text = `${host.join(' ')} ${path}`;
		}
	} catch {
		// Not a URL. Match the code text itself.
	}

	const collapsed = text.replace(/\s+/g, ' ').trim();
	if (collapsed.replace(/[^a-z]/gi, '').length < 3) return null;
	return collapsed;
}

/** Tesseract output, with blank symbol lines removed. */
export function cleanRecognizedText(raw: string) {
	return raw
		.replace(/\r/g, '\n')
		.replace(/[|]/g, 'I')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => /[a-z0-9]/i.test(line))
		.join(' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 500);
}

export function matchLabel(text: string, catalog: MatchCatalog): LabelMatch {
	const shown = text.replace(/\s+/g, ' ').trim().slice(0, 500);
	const empty: LabelMatch = { text: shown, brand: null, material: null, color: null, colorName: null };
	const tokens = tokenize(shown);
	if (!tokens.length) return empty;

	const brandHit = bestBrand(tokens, catalog.brands);
	let brand = brandHit?.brand ?? null;
	let materialHit = bestMaterial(tokens, catalog.materials);
	let material = materialHit?.material ?? null;
	const used = new Set<number>([...(brandHit?.used ?? []), ...(materialHit?.used ?? [])]);
	const remaining = remainingTokens(tokens, used);
	const remainingIndex = new Set(remaining.map((token) => token.index));

	let color: MatchColor | null = null;
	if (remaining.length) {
		if (brand) {
			const brandColors = catalog.colors.filter((entry) => entry.brandId === brand!.id);
			color = pickColor(brandColors, tokens, remainingIndex, material?.id ?? null);
			if (!color && material) {
				const elsewhere = pickColor(brandColors, tokens, remainingIndex, null);
				const colorMaterial = elsewhere?.materialId
					? catalog.materials.find((entry) => entry.id === elsewhere.materialId)
					: null;
				if (elsewhere && colorMaterial && materialCompatible(material.name, colorMaterial.name)) {
					color = elsewhere;
					material = colorMaterial;
				}
			}
		} else {
			const inferred = inferFromColors(catalog, tokens, remainingIndex);
			if (inferred) {
				brand = inferred.brand;
				color = inferred.color;
				if (!material && inferred.color.materialId != null) {
					material = catalog.materials.find((entry) => entry.id === inferred.color.materialId) ?? null;
				}
			}
		}
	}

	return {
		text: shown,
		brand,
		material,
		color,
		colorName: color ? null : colorNameFrom(remaining)
	};
}

function inferFromColors(catalog: MatchCatalog, tokens: Token[], remaining: Set<number>) {
	let top = 0;
	const hits: { color: MatchColor; score: number }[] = [];
	for (const color of catalog.colors) {
		const score = scoreColor(color.name, tokens, remaining);
		if (score <= 0) continue;
		hits.push({ color, score });
		if (score > top) top = score;
	}
	const contenders = hits.filter((hit) => Math.abs(hit.score - top) < 1e-9);
	const brandIds = new Set(contenders.map((hit) => hit.color.brandId));
	if (brandIds.size !== 1) return null;
	const color = preferColor(contenders).color;
	const brand = catalog.brands.find((entry) => entry.id === color.brandId) ?? null;
	if (!brand) return null;
	return { brand, color };
}

function bestBrand(tokens: Token[], brands: MatchBrand[]) {
	let best: { brand: MatchBrand; score: number; used: number[] } | null = null;
	for (const brand of brands) {
		const hit = scoreBrand(brand.name, tokens);
		if (hit.score < 0.8) continue;
		if (
			!best ||
			hit.score > best.score + 1e-9 ||
			(Math.abs(hit.score - best.score) < 1e-9 &&
				(hit.used.length < best.used.length ||
					(hit.used.length === best.used.length && brand.name.length > best.brand.name.length)))
		) {
			best = { brand, score: hit.score, used: hit.used };
		}
	}
	return best;
}

function bestMaterial(tokens: Token[], materials: MatchMaterial[]) {
	let best: { material: MatchMaterial; score: number; used: number[]; parts: number } | null = null;
	for (const material of materials) {
		const hit = scorePhrase(partsOf(material.name), tokens, true);
		if (hit.score <= 0) continue;
		const parts = partsOf(material.name).length;
		if (!best || hit.score > best.score || (hit.score === best.score && parts > best.parts)) {
			best = { material, score: hit.score, used: hit.used, parts };
		}
	}
	return best;
}

function pickColor(colors: MatchColor[], tokens: Token[], remaining: Set<number>, materialId: number | null) {
	const hits: { color: MatchColor; score: number }[] = [];
	for (const color of colors) {
		if (materialId != null && color.materialId != null && color.materialId !== materialId) continue;
		const score = scoreColor(color.name, tokens, remaining);
		if (score > 0) hits.push({ color, score });
	}
	if (!hits.length) return null;
	return preferColor(hits).color;
}

function preferColor(hits: { color: MatchColor; score: number }[]) {
	return hits.reduce((best, hit) => {
		if (hit.score > best.score + 1e-9) return hit;
		if (hit.score < best.score - 1e-9) return best;
		if (Boolean(hit.color.isCustom) !== Boolean(best.color.isCustom)) {
			return hit.color.isCustom ? hit : best;
		}
		if (hit.color.name.length !== best.color.name.length) {
			return hit.color.name.length > best.color.name.length ? hit : best;
		}
		return hit.color.id < best.color.id ? hit : best;
	});
}

function scoreColor(name: string, tokens: Token[], remaining: Set<number>) {
	const parts = colorParts(name);
	if (!parts.length || !remaining.size) return 0;
	let from = 0;
	let score = 0;
	const explained = new Set<number>();
	for (const part of parts) {
		const found = findToken(tokens, part, from);
		if (!found) return 0;
		if (remaining.has(found.index)) explained.add(found.index);
		from = found.index + 1;
		score += part.length * found.hit;
	}
	for (const index of remaining) {
		if (!explained.has(index)) return 0;
	}
	return score;
}

function scoreBrand(name: string, tokens: Token[]) {
	const parts = partsOf(name);
	const target = canon(parts.join(''));
	let best = { score: 0, used: [] as number[] };
	const consider = (score: number, used: number[]) => {
		if (score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && score > 0 && used.length < best.used.length)) {
			best = { score, used };
		}
	};

	for (let index = 0; index < tokens.length; index++) {
		for (const form of tokens[index].forms) {
			let score = similarity(form, target);
			if (form.startsWith(target) && form.length > target.length && POLYMER_REST.test(form.slice(target.length))) {
				score = Math.max(score, 0.98);
			}
			consider(score, [index]);
		}
	}

	if (parts.length >= 2 && target.length >= 5) {
		for (let extra = 0; extra <= 2; extra++) {
			const width = parts.length + extra;
			if (width > tokens.length) continue;
			for (let start = 0; start <= tokens.length - width; start++) {
				const slice = tokens.slice(start, start + width);
				if (extra > 0 && slice.filter((token) => token.raw.length <= 2).length < extra) continue;
				consider(
					bestJoinScore(slice, target),
					slice.map((_, offset) => start + offset)
				);
			}
		}
	}
	return best;
}

function scorePhrase(parts: string[], tokens: Token[], weighted: boolean) {
	if (!parts.length) return { score: 0, used: [] as number[] };
	const used: number[] = [];
	let from = 0;
	let score = 0;
	for (const part of parts) {
		const found = findToken(tokens, part, from);
		if (!found) return { score: 0, used: [] as number[] };
		used.push(found.index);
		from = found.index + 1;
		score += weighted ? part.length * found.hit : found.hit;
	}
	return { score, used };
}

function findToken(tokens: Token[], part: string, from: number) {
	const need = part.length <= 3 ? 1 : 0.75;
	for (let index = from; index < tokens.length; index++) {
		const hit = tokenHit(tokens[index], part);
		if (hit >= need) return { index, hit };
	}
	return null;
}

function bestJoinScore(tokens: Token[], target: string) {
	const lists = tokens.map((token) => token.forms.slice(0, 4));
	let best = 0;
	const walk = (index: number, acc: string) => {
		if (best === 1) return;
		if (index === lists.length) {
			const score = similarity(acc, target);
			if (score > best) best = score;
			return;
		}
		for (const form of lists[index]) walk(index + 1, acc + form);
	};
	walk(0, '');
	return best;
}

function remainingTokens(tokens: Token[], used: Set<number>) {
	return tokens
		.map((token, index) => ({ ...token, index }))
		.filter((token) => !used.has(token.index) && !isNoise(token.forms[0] ?? ''));
}

function colorNameFrom(tokens: { raw: string }[]) {
	if (!tokens.length) return null;
	const text = tokens
		.map((token) => token.raw)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(' ')
		.slice(0, 80);
	return text || null;
}

function colorParts(name: string) {
	const parts = partsOf(name).map(canon);
	const kept = parts.filter((part) => !COLOR_STOP.has(part));
	return kept.length ? kept : parts;
}

function materialCompatible(detected: string, other: string) {
	const a = partsOf(detected).join(' ');
	const b = partsOf(other).join(' ');
	return a === b || b.startsWith(`${a} `) || a.startsWith(`${b} `);
}

function partsOf(value: string) {
	return normalizeLabel(value).split(' ').filter(Boolean);
}

function tokenize(text: string): Token[] {
	return partsOf(text).map((raw) => ({ raw, forms: formsOf(raw) }));
}

export function normalizeLabel(value: string) {
	const folded = value
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[’']/g, '')
		.replace(/[_/|]+/g, ' ')
		.replace(/-/g, ' ')
		.replace(/\+/g, ' + ')
		.replace(/[^a-z0-9+ ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	const merged: string[] = [];
	for (const part of folded.split(' ').filter(Boolean)) {
		if ((part === '+' || part === 'plus') && merged.length && /^(pla|petg|abs|asa|tpu|pet|pa|pc|pp)$/.test(merged[merged.length - 1])) {
			merged[merged.length - 1] = `${merged[merged.length - 1]}+`;
			continue;
		}
		if (part === '+') continue;
		merged.push(part);
	}
	return merged.join(' ');
}

function formsOf(raw: string) {
	const base = canon(raw);
	const forms = new Set<string>([base]);
	const positions: { index: number; alts: string[] }[] = [];
	for (let index = 0; index < base.length; index++) {
		const alts = DIGIT_ALTS[base[index]];
		if (alts) positions.push({ index, alts });
	}
	for (const position of positions.slice(0, 4)) {
		for (const alt of position.alts) {
			forms.add(base.slice(0, position.index) + alt + base.slice(position.index + 1));
		}
	}
	if (positions.length >= 2 && positions.length <= 3) {
		for (let a = 0; a < positions.length; a++) {
			for (let b = a + 1; b < positions.length; b++) {
				for (const altA of positions[a].alts) {
					for (const altB of positions[b].alts) {
						const chars = base.split('');
						chars[positions[a].index] = altA;
						chars[positions[b].index] = altB;
						forms.add(chars.join(''));
					}
				}
			}
		}
	}
	return [...forms].slice(0, 8);
}

function tokenHit(token: Token, target: string) {
	const goal = canon(target);
	for (const form of token.forms) {
		if (form === goal) return 1;
	}
	if (goal.length <= 3) return 0;
	let best = 0;
	for (const form of token.forms) {
		if (Math.abs(form.length - goal.length) > 1) continue;
		if (form.startsWith(goal) || goal.startsWith(form)) continue;
		if (levenshtein(form, goal, 1) !== 1) continue;
		const ratio = 1 - 1 / Math.max(form.length, goal.length);
		if (ratio > best) best = ratio;
	}
	return best >= 0.75 ? best : 0;
}

function similarity(a: string, b: string) {
	if (a === b) return 1;
	const max = Math.max(a.length, b.length);
	if (max < 5) return 0;
	const limit = max >= 8 ? 2 : 1;
	const distance = levenshtein(a, b, limit);
	if (distance < 0) return 0;
	const score = 1 - distance / max;
	return score >= 0.8 ? score : 0;
}

function levenshtein(a: string, b: string, limit: number) {
	if (Math.abs(a.length - b.length) > limit) return -1;
	const previous = new Array<number>(b.length + 1);
	const current = new Array<number>(b.length + 1);
	for (let column = 0; column <= b.length; column++) previous[column] = column;
	for (let row = 1; row <= a.length; row++) {
		current[0] = row;
		let rowMin = current[0];
		for (let column = 1; column <= b.length; column++) {
			const cost = a[row - 1] === b[column - 1] ? 0 : 1;
			current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost);
			if (current[column] < rowMin) rowMin = current[column];
		}
		if (rowMin > limit) return -1;
		for (let column = 0; column <= b.length; column++) previous[column] = current[column];
	}
	return previous[b.length] <= limit ? previous[b.length] : -1;
}

function canon(value: string) {
	return value.replace(/grey/g, 'gray').replace(/colour/g, 'color');
}

function isNoise(form: string) {
	if (!form || FILLER.has(form) || form.length <= 1) return true;
	const digits = form.replace(/\D/g, '').length;
	if (digits === form.length) return true;
	return digits > 0 && digits >= form.length - 1 && form.length <= 4;
}
