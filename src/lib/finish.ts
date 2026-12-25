export type Finish = 'satin' | 'matte' | 'silk' | 'gloss' | 'cf' | 'trans';

const CF = /(?:^|[^a-z])(?:cf|carbon(?:\s*fiber)?)(?:[^a-z]|$)/i;
const TRANS = /translucent|transparent|\bclear\b/i;
const SILK = /\bsilk\b/i;
const MATTE = /\bmatte\b|\bmatt\b/i;
const GLOSS = /\bgloss(?:y)?\b/i;

/** Infer a surface finish from the catalog material or color name. */
export function inferFinish(materialName = '', colorName = ''): Finish {
	const text = `${materialName} ${colorName}`.trim();
	if (!text) return 'satin';
	if (CF.test(text) || /(?:^|[\s-])cf(?:$|[\s-])/i.test(text) || /-cf\b/i.test(text)) return 'cf';
	if (TRANS.test(text)) return 'trans';
	if (SILK.test(text)) return 'silk';
	if (MATTE.test(text)) return 'matte';
	if (GLOSS.test(text)) return 'gloss';
	return 'satin';
}

export function luminance(hex: string) {
	const value = hex.replace('#', '').trim();
	const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
	if (!/^[0-9a-fA-F]{6}$/.test(full)) return 0.5;
	const r = parseInt(full.slice(0, 2), 16);
	const g = parseInt(full.slice(2, 4), 16);
	const b = parseInt(full.slice(4, 6), 16);
	return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function isDarkHex(hex: string) {
	return luminance(hex) < 0.12;
}

export function isLightHex(hex: string) {
	return luminance(hex) > 0.72;
}
