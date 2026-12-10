import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'static', 'ocr');

function packageDir(name) {
	return dirname(require.resolve(`${name}/package.json`));
}

const files = [
	[
		join(packageDir('tesseract.js'), 'dist', 'worker.min.js'),
		'worker.min.js'
	],
	[
		join(packageDir('tesseract.js'), 'LICENSE.md'),
		'tesseract.js.LICENSE.md'
	],
	[
		join(packageDir('tesseract.js-core'), 'tesseract-core-lstm.js'),
		'tesseract-core-lstm.js'
	],
	[
		join(packageDir('tesseract.js-core'), 'tesseract-core-lstm.wasm'),
		'tesseract-core-lstm.wasm'
	],
	[
		join(packageDir('tesseract.js-core'), 'LICENSE'),
		'tesseract.js-core.LICENSE'
	],
	[
		join(packageDir('@tesseract.js-data/eng'), '4.0.0_best_int', 'eng.traineddata.gz'),
		'eng.traineddata.gz'
	]
];

mkdirSync(out, { recursive: true });
for (const [from, name] of files) {
	copyFileSync(from, join(out, name));
}
