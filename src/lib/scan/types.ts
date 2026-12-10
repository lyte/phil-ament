import type { LabelMatch } from '$lib/label-match';
import type { PixelBuffer } from '$lib/sample-colors';

export type ScanOutcome = {
	match: LabelMatch;
	pixels: PixelBuffer | null;
};
