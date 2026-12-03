/**
 * Build the favicon and raster PWA icons from static/icon.svg.
 *
 * The source is the square Phil-ament app icon. Favicon, home-screen, and
 * "any" PWA icons use it full-bleed. The maskable icon scales that same
 * artwork so its corners stay inside the safe circle (radius 40% of the
 * canvas). Replace static/icon.svg, then run `npm run icons`.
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

function placed(size, boxW, boxH) {
	const x = (size - boxW) / 2;
	const y = (size - boxH) / 2;
	return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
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
	['icon-192.png', 192, false],
	['icon-512.png', 512, false],
	['icon-maskable-512.png', 512, true],
	['apple-touch-icon.png', 180, false]
];

const scratch = mkdtempSync(join(tmpdir(), 'philament-icons-'));
try {
	for (const [name, size, maskable] of outputs) {
		const box = maskable ? maskableBox(size) : fullBleedBox(size);
		const svgPath = join(scratch, `${name}.svg`);
		const pngPath = resolve(iconsDir, name);
		writeFileSync(svgPath, placed(size, box.w, box.h));
		execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), svgPath, '-o', pngPath]);
	}
} finally {
	rmSync(scratch, { recursive: true, force: true });
}

console.log(`rendered ${outputs.length} icons from static/icon.svg`);
