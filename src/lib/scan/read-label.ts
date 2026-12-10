import { cleanRecognizedText, textFromBarcode } from '$lib/label-match';
import type { PixelBuffer } from '$lib/sample-colors';

const OCR_WORKER = '/ocr/worker.min.js';
const OCR_CORE = '/ocr/tesseract-core-lstm.js';
const OCR_LANG = '/ocr';

export async function canvasFromFile(file: File) {
	try {
		const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
		const canvas = drawSource(bitmap, bitmap.width, bitmap.height, 1600, true);
		bitmap.close();
		return canvas;
	} catch {
		return null;
	}
}

export function frameFromVideo(video: HTMLVideoElement, maxWidth: number) {
	return drawSource(video, video.videoWidth, video.videoHeight, maxWidth, true);
}

export function spoolPixels(canvas: HTMLCanvasElement): PixelBuffer | null {
	const sample = drawSource(canvas, canvas.width, canvas.height, 180, false);
	if (!sample) return null;
	const context = sample.getContext('2d', { willReadFrequently: true });
	if (!context) return null;
	const image = context.getImageData(0, 0, sample.width, sample.height);
	return { width: sample.width, height: sample.height, data: image.data };
}

/** Barcode or QR first. Printed text only when the code is missing or not useful. */
export async function readStill(canvas: HTMLCanvasElement): Promise<string | null> {
	const raw = await decodeBarcode(canvas, true);
	const useful = raw ? textFromBarcode(raw) : null;
	if (useful) return useful;
	const text = await recognizeText(canvas);
	if (!text || text.replace(/[^a-z]/gi, '').length < 3) return null;
	return text;
}

export async function decodeBarcode(canvas: HTMLCanvasElement, hard: boolean): Promise<string | null> {
	const zxing = await loadZxing();
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) return null;
	const image = context.getImageData(0, 0, canvas.width, canvas.height);
	const gray = new Uint8ClampedArray(canvas.width * canvas.height);
	for (let index = 0, pixel = 0; index < image.data.length; index += 4, pixel++) {
		const alpha = image.data[index + 3];
		gray[pixel] =
			alpha === 0
				? 0xff
				: (image.data[index] * 0.299 + image.data[index + 1] * 0.587 + image.data[index + 2] * 0.114) | 0;
	}
	const source = new zxing.RGBLuminanceSource(gray, canvas.width, canvas.height);
	const reader = new zxing.MultiFormatReader();
	if (hard) {
		reader.setHints(new Map([[zxing.DecodeHintType.TRY_HARDER, true]]));
	}
	try {
		return reader.decode(new zxing.BinaryBitmap(new zxing.HybridBinarizer(source))).getText();
	} catch {
		try {
			const inverted = new zxing.InvertedLuminanceSource(source);
			return reader.decode(new zxing.BinaryBitmap(new zxing.HybridBinarizer(inverted))).getText();
		} catch {
			return null;
		}
	} finally {
		reader.reset();
	}
}

type OcrWorker = {
	recognize: (
		image: HTMLCanvasElement,
		options?: object,
		output?: { text: boolean; blocks: boolean; hocr: boolean; tsv: boolean }
	) => Promise<{ data: { text: string } }>;
	terminate: () => Promise<unknown>;
};

let workerPromise: Promise<OcrWorker> | null = null;

async function recognizeText(canvas: HTMLCanvasElement) {
	const worker = await getWorker();
	const result = await worker.recognize(canvas, {}, { text: true, blocks: false, hocr: false, tsv: false });
	return cleanRecognizedText(result.data.text);
}

function getWorker() {
	if (!workerPromise) {
		workerPromise = createOcrWorker().catch((error) => {
			workerPromise = null;
			throw error;
		});
	}
	return workerPromise;
}

async function createOcrWorker(): Promise<OcrWorker> {
	const tesseract = await import('tesseract.js');
	const worker = await tesseract.createWorker('eng', tesseract.OEM.LSTM_ONLY, {
		workerPath: OCR_WORKER,
		corePath: OCR_CORE,
		langPath: OCR_LANG,
		gzip: true,
		workerBlobURL: false,
		cacheMethod: 'write'
	});
	await worker.setParameters({
		tessedit_pageseg_mode: tesseract.PSM.SPARSE_TEXT,
		preserve_interword_spaces: '1'
	});
	return worker;
}

let zxingPromise: Promise<typeof import('@zxing/library')> | null = null;

function loadZxing() {
	zxingPromise ??= import('@zxing/library');
	return zxingPromise;
}

function drawSource(
	source: CanvasImageSource,
	sourceWidth: number,
	sourceHeight: number,
	maxWidth: number,
	smooth: boolean
) {
	if (!sourceWidth || !sourceHeight) return null;
	const scale = Math.min(1, maxWidth / sourceWidth);
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(sourceWidth * scale));
	canvas.height = Math.max(1, Math.round(sourceHeight * scale));
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) return null;
	context.imageSmoothingEnabled = smooth;
	context.drawImage(source, 0, 0, canvas.width, canvas.height);
	return canvas;
}
