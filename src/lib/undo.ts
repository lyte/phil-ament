import { writable } from 'svelte/store';

export type UndoPayload = {
	brandId: number;
	materialId: number;
	colorId: number;
	rollCount: number;
	notes: string;
	lowStockTracking: boolean;
};

export const undoStore = writable<UndoPayload | null>(null);

const UNDO_WINDOW_MS = 6000;

let timer: ReturnType<typeof setTimeout> | undefined;
let epoch = 0;
let expiresAt = 0;
let refreshAfterExpiry: () => Promise<void> = refreshFromServer;

async function refreshFromServer() {
	try {
		const { invalidateAll } = await import('$app/navigation');
		await invalidateAll();
	} catch {
		if (typeof location !== 'undefined') location.reload();
	}
}

function arm(payload: UndoPayload, ms: number) {
	if (timer) clearTimeout(timer);
	const token = ++epoch;
	expiresAt = Date.now() + ms;
	undoStore.set(payload);
	timer = setTimeout(() => {
		if (token !== epoch) return;
		timer = undefined;
		undoStore.set(null);
		void refreshAfterExpiry();
	}, ms);
}

export function offerUndo(payload: UndoPayload) {
	arm(payload, UNDO_WINDOW_MS);
}

/** Stop the expiry refresh without dismissing the toast. Returns time left. */
export function pauseUndoExpiry() {
	const remaining = Math.max(0, expiresAt - Date.now());
	epoch++;
	if (timer) clearTimeout(timer);
	timer = undefined;
	return remaining;
}

/** Start the window again after a failed undo. Refreshes immediately if it already ended. */
export function resumeUndoExpiry(payload: UndoPayload, remaining: number) {
	if (remaining <= 0) {
		epoch++;
		if (timer) clearTimeout(timer);
		timer = undefined;
		undoStore.set(null);
		void refreshAfterExpiry();
		return;
	}
	arm(payload, remaining);
}

export function clearUndo() {
	epoch++;
	if (timer) clearTimeout(timer);
	timer = undefined;
	undoStore.set(null);
}

export function _setUndoRefreshForTests(refresh: () => Promise<void>) {
	refreshAfterExpiry = refresh;
}
