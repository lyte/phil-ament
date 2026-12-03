import { get } from 'svelte/store';
import { afterEach, expect, it, vi } from 'vitest';
import {
	_setUndoRefreshForTests,
	clearUndo,
	offerUndo,
	pauseUndoExpiry,
	resumeUndoExpiry,
	undoStore,
	type UndoPayload
} from './undo';

const payload: UndoPayload = {
	brandId: 1,
	materialId: 2,
	colorId: 3,
	rollCount: 4,
	notes: 'shelf',
	lowStockTracking: true
};

afterEach(() => {
	clearUndo();
	vi.useRealTimers();
});

it('refreshes after the undo window when the delete is left in place', async () => {
	vi.useFakeTimers();
	const refresh = vi.fn(async () => {});
	_setUndoRefreshForTests(refresh);
	offerUndo(payload);
	await vi.advanceTimersByTimeAsync(5999);
	expect(refresh).not.toHaveBeenCalled();
	expect(get(undoStore)).toEqual(payload);
	await vi.advanceTimersByTimeAsync(1);
	expect(refresh).toHaveBeenCalledOnce();
	expect(get(undoStore)).toBeNull();
});

it('does not refresh when the delete is undone before the window ends', async () => {
	vi.useFakeTimers();
	const refresh = vi.fn(async () => {});
	_setUndoRefreshForTests(refresh);
	offerUndo(payload);
	await vi.advanceTimersByTimeAsync(2000);
	pauseUndoExpiry();
	clearUndo();
	await vi.advanceTimersByTimeAsync(10000);
	expect(refresh).not.toHaveBeenCalled();
	expect(get(undoStore)).toBeNull();
});

it('still refreshes if undo fails and the window has already ended', async () => {
	vi.useFakeTimers();
	const refresh = vi.fn(async () => {});
	_setUndoRefreshForTests(refresh);
	offerUndo(payload);
	await vi.advanceTimersByTimeAsync(2000);
	pauseUndoExpiry();
	await vi.advanceTimersByTimeAsync(10000);
	expect(refresh).not.toHaveBeenCalled();
	resumeUndoExpiry(payload, 0);
	expect(refresh).toHaveBeenCalledOnce();
	expect(get(undoStore)).toBeNull();
});

it('keeps the window running when undo fails with time left', async () => {
	vi.useFakeTimers();
	const refresh = vi.fn(async () => {});
	_setUndoRefreshForTests(refresh);
	offerUndo(payload);
	await vi.advanceTimersByTimeAsync(1000);
	const remaining = pauseUndoExpiry();
	expect(remaining).toBeGreaterThan(0);
	resumeUndoExpiry(payload, remaining);
	expect(refresh).not.toHaveBeenCalled();
	expect(get(undoStore)).toEqual(payload);
	await vi.advanceTimersByTimeAsync(remaining);
	expect(refresh).toHaveBeenCalledOnce();
});
