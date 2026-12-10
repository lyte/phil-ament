import { describe, expect, it, vi } from 'vitest';
import { claimCameraStream, hasLiveVideoTrack, stopMediaStream } from './camera';

function stream(states: string[]) {
	const tracks = states.map((readyState) => ({ readyState, stop: vi.fn() }));
	return {
		tracks,
		getVideoTracks: () => tracks,
		getTracks: () => tracks
	};
}

describe('camera streams', () => {
	it('reuses a stream only while a video track is live', () => {
		expect(hasLiveVideoTrack(null)).toBe(false);
		expect(hasLiveVideoTrack(stream([]))).toBe(false);
		expect(hasLiveVideoTrack(stream(['ended']))).toBe(false);
		expect(hasLiveVideoTrack(stream(['ended', 'live']))).toBe(true);
	});

	it('stops every track and ignores a missing stream', () => {
		stopMediaStream(null);
		const ended = stream(['ended']);
		stopMediaStream(ended);
		expect(ended.tracks[0].stop).toHaveBeenCalledOnce();
	});

	it('stops the previous stream when a retry opens a new one', () => {
		const previous = stream(['ended']);
		const next = stream(['live']);
		expect(claimCameraStream(null, next)).toBe(next);
		expect(claimCameraStream(previous, next)).toBe(next);
		expect(previous.tracks[0].stop).toHaveBeenCalledOnce();
		expect(next.tracks[0].stop).not.toHaveBeenCalled();
	});

	it('does not stop a stream that is claimed again', () => {
		const current = stream(['live']);
		expect(claimCameraStream(current, current)).toBe(current);
		expect(current.tracks[0].stop).not.toHaveBeenCalled();
	});
});
