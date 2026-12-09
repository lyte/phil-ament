import { parseDirection } from '$lib/colors';
import type { MultiColorDirection } from '$lib/types';

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 10000;

export const SPOOL_WEIGHT_RULE =
	'Each Spoolman spool counts as one 1 kg roll. Remaining weight is ignored, and archived spools are skipped.';

export const FILAMENT_WEIGHT_RULE =
	'A Spoolman filament export has no spool count, so each filament counts as one 1 kg roll.';

export class ImportError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ImportError';
	}
}

export type ImportSource = 'phil-ament' | 'spoolman-spools' | 'spoolman-filaments';

export type ImportCandidate = {
	row: number;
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
};

export type ImportSkip = { row: number; reason: string };

export type ParsedImport = {
	source: ImportSource;
	sourceLabel: string;
	weightRule: string | null;
	skipped: ImportSkip[];
	candidates: ImportCandidate[];
};

export type ImportPreview = {
	source: ImportSource;
	sourceLabel: string;
	weightRule: string | null;
	summary: {
		items: number;
		rolls: number;
		skipped: number;
		matched: number;
		custom: number;
		limited: boolean;
	};
	samples: Array<{
		brand: string;
		material: string;
		color: string;
		hex: string;
		multiColorDirection: MultiColorDirection | null;
		rollCount: number;
		notes: string;
		custom: boolean;
		lowStockTracking: boolean;
	}>;
	skipped: ImportSkip[];
};

type FlatRecord = { row: number; values: Record<string, string> | null };

const SOURCE_LABEL: Record<ImportSource, string> = {
	'phil-ament': 'Phil-ament export',
	'spoolman-spools': 'Spoolman spools',
	'spoolman-filaments': 'Spoolman filaments'
};

export function readImportFile(text: string, filename: string): ParsedImport {
	const name = filename.trim();
	if (!/\.(csv|json)$/i.test(name)) throw new ImportError('Import a .csv or .json file.');
	if (text.length === 0) throw new ImportError('That file is empty.');
	if (Buffer.byteLength(text) > MAX_IMPORT_BYTES) {
		throw new ImportError('That file is too large. Import files need to be 2 MB or smaller.');
	}
	if (text.includes('\u0000')) throw new ImportError('That file could not be read.');

	const json = /\.json$/i.test(name);
	const records = json ? recordsFromJson(text) : recordsFromCsv(text);
	if (records.length > MAX_IMPORT_ROWS) {
		throw new ImportError('That file has too many rows to import.');
	}
	const readable = records.filter((record): record is { row: number; values: Record<string, string> } => record.values != null);
	if (readable.length === 0) throw new ImportError('That file has no rows to import.');
	const keys = new Set<string>();
	for (const record of readable) {
		for (const key of Object.keys(record.values)) keys.add(key);
	}
	const source = detectSource(keys);
	const skipped: ImportSkip[] = [];
	const candidates: ImportCandidate[] = [];
	for (const record of records) {
		if (!record.values) {
			skipped.push({ row: record.row, reason: 'Could not read this row' });
			continue;
		}
		const mapped = mapRecord(source, record.row, record.values);
		if (mapped.skip) skipped.push({ row: record.row, reason: mapped.skip });
		else if (mapped.candidate) candidates.push(mapped.candidate);
	}
	if (candidates.length === 0 && skipped.length === 0) {
		throw new ImportError('That file has no rows to import.');
	}
	return {
		source,
		sourceLabel: SOURCE_LABEL[source],
		weightRule: source === 'spoolman-spools' ? SPOOL_WEIGHT_RULE : source === 'spoolman-filaments' ? FILAMENT_WEIGHT_RULE : null,
		skipped,
		candidates
	};
}

function detectSource(keys: Set<string>): ImportSource {
	const filamentPrefixed = [...keys].some((key) => key.startsWith('filament.'));
	// A Phil-ament export always has brand and roll_count. Extra columns are ignored,
	// and must not make the file look like a Spoolman spool export.
	if (keys.has('brand') && keys.has('roll_count') && !filamentPrefixed && !keys.has('color_hex')) {
		return 'phil-ament';
	}
	if (filamentPrefixed || keys.has('filament_id') || keys.has('used_weight')) return 'spoolman-spools';
	if (keys.has('brand') && (keys.has('color') || keys.has('hex') || keys.has('roll_weight_g'))) return 'phil-ament';
	if (
		keys.has('color_hex') ||
		keys.has('multi_color_hexes') ||
		keys.has('vendor.name') ||
		(keys.has('vendor') && keys.has('material'))
	) {
		return 'spoolman-filaments';
	}
	throw new ImportError('This file does not look like a Phil-ament or Spoolman export.');
}

function mapRecord(
	source: ImportSource,
	row: number,
	values: Record<string, string>
): { skip?: string; candidate?: ImportCandidate } {
	if (source === 'spoolman-spools' && isArchived(values.archived)) return { skip: 'Archived spool' };
	const brand = cleanName(field(values, 'filament.vendor.name', 'vendor.name', 'vendor', 'brand', 'manufacturer'));
	const material = cleanName(field(values, 'filament.material', 'material', 'type'));
	let color = cleanName(
		field(values, 'color', 'filament.color_name', 'color_name', 'filament.color', 'filament.name', 'name')
	);
	const hex = normalizeHex(field(values, 'hex', 'filament.multi_color_hexes', 'multi_color_hexes', 'filament.color_hex', 'color_hex'));
	const multiColorDirection = parseDirection(
		field(values, 'multi_color_direction', 'filament.multi_color_direction')
	);
	if (!brand) return { skip: 'Missing brand' };
	if (!material) return { skip: 'Missing material' };
	if (!color && !hex) return { skip: 'Missing color' };
	if (!color && hex) color = hex;

	let rollCount = 1;
	if (source === 'phil-ament') {
		const parsed = parseCount(field(values, 'roll_count'));
		if (parsed === 'missing') return { skip: 'Missing roll count' };
		if (parsed === 'bad') return { skip: 'Roll count must be a whole number' };
		if (parsed < 0 || parsed > 999) return { skip: 'Roll count must be between 0 and 999' };
		rollCount = parsed;
	}

	const temps = source === 'phil-ament' ? parseHotend(field(values, 'hotend')) : parseSpoolmanTemps(values);
	const notes = clip(source === 'phil-ament' ? field(values, 'notes') : spoolmanNotes(values), 2000);
	const updatedAt = source === 'phil-ament' ? parseTime(field(values, 'updated_at')) : null;
	return {
		candidate: {
			row,
			brand,
			material,
			color,
			hex,
			multiColorDirection,
			rollCount,
			notes,
			lowStockTracking: source === 'phil-ament' && isTruthy(field(values, 'low_stock_tracking')),
			extruderTemp: temps.temp,
			extruderTempMin: temps.min,
			extruderTempMax: temps.max,
			updatedAt
		}
	};
}

function spoolmanNotes(values: Record<string, string>) {
	const parts: string[] = [];
	const spoolComment = field(values, 'comment');
	const filamentComment = field(values, 'filament.comment');
	if (spoolComment) parts.push(spoolComment);
	if (filamentComment && filamentComment !== spoolComment) parts.push(filamentComment);
	const location = field(values, 'location');
	const lot = field(values, 'lot_nr');
	if (location) parts.push(`Location: ${location}`);
	if (lot) parts.push(`Lot: ${lot}`);
	return parts.join('\n');
}

function field(values: Record<string, string>, ...names: string[]) {
	for (const name of names) {
		const value = values[name];
		if (value != null && value.trim() !== '') return value.trim();
	}
	return '';
}

export function cleanName(value: string) {
	return value.trim().replace(/\s+/g, ' ').slice(0, 80);
}

export function normalizeHex(value: string): string | null {
	const parts = value
		.split(/[,|/]/)
		.map((part) => part.trim())
		.filter(Boolean);
	if (parts.length === 0) return null;
	const out: string[] = [];
	for (const part of parts) {
		let hex = part.replace(/^#/, '');
		if (/^[0-9a-fA-F]{3}$/.test(hex)) hex = hex.split('').map((char) => char + char).join('');
		if (/^[0-9a-fA-F]{8}$/.test(hex)) hex = hex.slice(0, 6);
		if (!/^[0-9a-fA-F]{6}$/.test(hex)) continue;
		out.push(`#${hex.toUpperCase()}`);
	}
	return out.length ? out.join(',') : null;
}

function parseCount(value: string): number | 'missing' | 'bad' {
	if (!value.trim()) return 'missing';
	if (!/^-?\d+$/.test(value.trim())) return 'bad';
	return Number(value.trim());
}

function parseTemp(value: string): number | null {
	const text = value.trim();
	if (!/^\d+(\.\d+)?$/.test(text)) return null;
	const temp = Math.round(Number(text));
	if (temp < 1 || temp > 500) return null;
	return temp;
}

function parseHotend(value: string) {
	const range = value.match(/(\d{2,3})\s*[–—-]\s*(\d{2,3})/);
	if (range) {
		const min = parseTemp(range[1]);
		const max = parseTemp(range[2]);
		if (min != null && max != null) return { temp: null, min, max };
	}
	const single = value.match(/(\d{2,3})/);
	if (single) {
		const temp = parseTemp(single[1]);
		if (temp != null) return { temp, min: null, max: null };
	}
	return { temp: null, min: null, max: null };
}

function parseSpoolmanTemps(values: Record<string, string>) {
	const min = parseTemp(field(values, 'filament.extruder_temp_min', 'extruder_temp_min', 'settings_extruder_temp_min'));
	const max = parseTemp(field(values, 'filament.extruder_temp_max', 'extruder_temp_max', 'settings_extruder_temp_max'));
	if (min != null && max != null) return { temp: null, min, max };
	const temp = parseTemp(
		field(values, 'filament.settings_extruder_temp', 'settings_extruder_temp', 'filament.extruder_temp', 'extruder_temp')
	);
	return { temp, min: null, max: null };
}

function parseTime(value: string): number | null {
	if (!value) return null;
	const ms = Date.parse(value);
	return Number.isNaN(ms) ? null : ms;
}

function isArchived(value: string | undefined) {
	return isTruthy(value ?? '');
}

function isTruthy(value: string) {
	const text = value.trim().toLowerCase();
	return text === 'true' || text === '1' || text === 'yes';
}

function clip(value: string, max: number) {
	const trimmed = value.trim();
	return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

function recordsFromJson(text: string): FlatRecord[] {
	let data: unknown;
	try {
		data = JSON.parse(text.replace(/^\uFEFF/, ''));
	} catch {
		throw new ImportError('That file is not valid JSON.');
	}
	const list = jsonList(data);
	return list.map((entry, index) => {
		if (entry == null || typeof entry !== 'object' || Array.isArray(entry)) {
			return { row: index + 1, values: null };
		}
		const values: Record<string, string> = {};
		flatten(entry, '', values);
		return { row: index + 1, values };
	});
}

function jsonList(data: unknown): unknown[] {
	if (Array.isArray(data)) return data;
	if (data && typeof data === 'object') {
		const record = data as Record<string, unknown>;
		for (const key of ['spools', 'spool', 'items', 'inventory', 'filaments', 'filament', 'data', 'rows']) {
			const value = record[key];
			if (Array.isArray(value)) return value;
		}
		if (looksLikeRow(record)) return [data];
	}
	throw new ImportError('This file does not look like a Phil-ament or Spoolman export.');
}

function looksLikeRow(record: Record<string, unknown>) {
	const keys = new Set(Object.keys(record).map((key) => key.toLowerCase()));
	return (
		keys.has('brand') ||
		keys.has('roll_count') ||
		keys.has('color_hex') ||
		keys.has('vendor') ||
		keys.has('filament') ||
		keys.has('material') ||
		[...keys].some((key) => key.startsWith('filament.'))
	);
}

function flatten(value: unknown, prefix: string, out: Record<string, string>) {
	if (Array.isArray(value)) {
		const key = prefix.replace(/\.$/, '').toLowerCase();
		if (!key || isUnsafeKey(key)) return;
		if (value.every((item) => item == null || typeof item !== 'object')) {
			out[key] = value
				.filter((item) => item != null && String(item).trim() !== '')
				.map((item) => String(item))
				.join(',');
		}
		return;
	}
	if (value != null && typeof value === 'object') {
		for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
			if (isUnsafeKey(key)) continue;
			const next = prefix ? `${prefix}${key}` : key;
			if (child != null && typeof child === 'object') flatten(child, `${next}.`, out);
			else out[next.toLowerCase()] = child == null ? '' : String(child);
		}
	}
}

function isUnsafeKey(key: string) {
	const name = key.toLowerCase();
	return name === '__proto__' || name === 'constructor' || name === 'prototype';
}

function recordsFromCsv(text: string): FlatRecord[] {
	let table: { line: number; cells: string[] }[];
	try {
		table = parseCsv(text);
	} catch (error) {
		if (error instanceof ImportError) throw error;
		throw new ImportError('That CSV file could not be read.');
	}
	if (table.length === 0) throw new ImportError('That file has no rows to import.');
	const header = table[0].cells.map((cell) => unescapeSpreadsheet(cell).trim().toLowerCase());
	if (header.every((cell) => cell === '')) throw new ImportError('That CSV file could not be read.');
	const records: FlatRecord[] = [];
	for (const record of table.slice(1)) {
		const values: Record<string, string> = {};
		let any = false;
		header.forEach((key, index) => {
			if (!key || values[key] != null) return;
			const cell = unescapeSpreadsheet(record.cells[index] ?? '').trim();
			values[key] = cell;
			if (cell) any = true;
		});
		if (!any) continue;
		records.push({ row: record.line, values });
	}
	return records;
}

/** RFC-style CSV. The line number is the spreadsheet row, with the header on line 1. */
export function parseCsv(text: string) {
	const src = text.replace(/^\uFEFF/, '');
	const records: { line: number; cells: string[] }[] = [];
	let cells: string[] = [];
	let field = '';
	let inQuotes = false;
	let line = 1;
	let start = 1;
	let i = 0;
	const pushRecord = () => {
		cells.push(field);
		field = '';
		records.push({ line: start, cells });
		cells = [];
		start = line;
	};
	while (i < src.length) {
		const char = src[i];
		if (inQuotes) {
			if (char === '"') {
				if (src[i + 1] === '"') {
					field += '"';
					i += 2;
					continue;
				}
				inQuotes = false;
				i++;
				continue;
			}
			if (char === '\r') {
				field += '\n';
				line++;
				i += src[i + 1] === '\n' ? 2 : 1;
				continue;
			}
			if (char === '\n') {
				field += '\n';
				line++;
				i++;
				continue;
			}
			field += char;
			i++;
			continue;
		}
		if (char === '"') {
			inQuotes = true;
			i++;
			continue;
		}
		if (char === ',') {
			cells.push(field);
			field = '';
			i++;
			continue;
		}
		if (char === '\n' || char === '\r') {
			if (char === '\r' && src[i + 1] === '\n') i++;
			line++;
			i++;
			pushRecord();
			continue;
		}
		field += char;
		i++;
	}
	if (inQuotes) throw new ImportError('That CSV file could not be read.');
	if (field.length > 0 || cells.length > 0) pushRecord();
	const last = records.at(-1);
	if (last && last.cells.every((cell) => cell === '')) records.pop();
	return records;
}

function unescapeSpreadsheet(value: string) {
	if (value.startsWith("'") && /^[=+\-@\t\r]/.test(value.slice(1))) return value.slice(1);
	return value;
}
