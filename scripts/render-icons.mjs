/**
 * Build the favicon and raster PWA icons from static/icon.svg.
 *
 * static/icon.svg is the square Phil-ament app icon. It keeps a
 * semi-transparent background and the filament stroke, unchanged.
 * Favicon SVG, home-screen "any" icons, and the favicon PNG/ICO use that
 * artwork full-bleed. Apple touch and maskable icons are the same artwork
 * flattened onto one solid color taken from the background rectangle, so
 * those launchers never show a transparent hole. The maskable icon scales
 * the artwork until its corners sit inside the safe circle (radius 40% of
 * the canvas). Replace static/icon.svg, then run `npm run icons`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(root, 'static/icon.svg');
const source = readFileSync(sourcePath, 'utf8');

const viewBox = source.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
if (!viewBox) throw new Error('static/icon.svg is missing a viewBox');
const vbW = Number(viewBox[1]);
const vbH = Number(viewBox[2]);

const inner = source
	.replace(/<\?xml[^?]*\?>\s*/, '')
	.replace(/<svg\b[^>]*>/, '')
	.replace(/<\/svg>\s*$/, '');

/**
 * Solid stand-in for the semi-transparent background rectangle (.st1).
 * Uses that paint's own color: a plain fill, or the gradient stop that is
 * the most opaque. The filament stroke and every other shape stay as drawn.
 */
function backgroundColor(svg) {
	const rule = svg.match(/\.st1\s*\{([^}]*)\}/);
	const fill = rule?.[1].match(/fill:\s*([^;]+)/)?.[1]?.trim();
	if (!fill) return '#6d6e70';
	if (fill.startsWith('#')) return fill;
	const id = fill.match(/url\(#([^)]+)\)/)?.[1];
	if (!id) return '#6d6e70';
	const gradient = svg.match(new RegExp(`id="${id}"[\\s\\S]*?</(?:linear|radial)Gradient>`));
	if (!gradient) return '#6d6e70';
	let chosen = '#6d6e70';
	let best = -1;
	for (const stop of gradient[0].matchAll(/<stop\b([^>]*)\/?>/g)) {
		const color = stop[1].match(/stop-color="([^"]+)"/)?.[1];
		const opacity = Number(stop[1].match(/stop-opacity="([^"]+)"/)?.[1] ?? '1');
		if (!color || opacity < best) continue;
		chosen = color;
		best = opacity;
	}
	return chosen;
}

const paper = backgroundColor(source);

function placed(size, boxW, boxH, opaque) {
	const x = (size - boxW) / 2;
	const y = (size - boxH) / 2;
	const backdrop = opaque
		? `<rect width="${size}" height="${size}" fill="${paper}"/>`
		: '';
	return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  ${backdrop}
  <svg x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${boxW.toFixed(2)}" height="${boxH.toFixed(2)}" viewBox="0 0 ${vbW} ${vbH}">
    ${inner.trim()}
  </svg>
</svg>
`;
}

/** Largest placement whose viewBox corners stay inside a circle of radius 0.4. */
function maskableBox(size) {
	const limit = 0.4 * size;
	const halfDiag = Math.hypot(vbW / 2, vbH / 2);
	const px = limit / halfDiag;
	return { w: vbW * px, h: vbH * px };
}

function fullBleedBox(size) {
	const scale = Math.min(size / vbW, size / vbH);
	return { w: vbW * scale, h: vbH * scale };
}

const iconsDir = resolve(root, 'static/icons');
mkdirSync(iconsDir, { recursive: true });
writeFileSync(resolve(root, 'static/favicon.svg'), source);

const outputs = [
	['static/icons/icon-192.png', 192, false, false],
	['static/icons/icon-512.png', 512, false, false],
	['static/icons/icon-maskable-512.png', 512, true, true],
	['static/icons/apple-touch-icon.png', 180, false, true],
	['static/favicon-32.png', 32, false, false],
	['favicon-16.png', 16, false, false],
	['favicon-48.png', 48, false, false]
];

const scratch = mkdtempSync(join(tmpdir(), 'philament-icons-'));
try {
	const rendered = new Map();
	for (const [name, size, maskable, opaque] of outputs) {
		const box = maskable ? maskableBox(size) : fullBleedBox(size);
		const fileName = name.split('/').pop();
		const svgPath = join(scratch, `${fileName}.svg`);
		const pngPath = name.startsWith('favicon-') ? join(scratch, fileName) : resolve(root, name);
		writeFileSync(svgPath, placed(size, box.w, box.h, opaque));
		execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), svgPath, '-o', pngPath]);
		rendered.set(fileName, pngPath);
	}
	execFileSync('convert', [
		rendered.get('favicon-16.png'),
		rendered.get('favicon-32.png'),
		rendered.get('favicon-48.png'),
		resolve(root, 'static/favicon.ico')
	]);
} finally {
	rmSync(scratch, { recursive: true, force: true });
}

console.log(`rendered icons from static/icon.svg on ${paper} for Apple touch and maskable`);
