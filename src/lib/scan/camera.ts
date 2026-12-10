export function cameraBlock(): 'insecure' | 'missing' | null {
	if (typeof window === 'undefined') return 'missing';
	if (!window.isSecureContext) return 'insecure';
	if (typeof navigator.mediaDevices?.getUserMedia !== 'function') return 'missing';
	return null;
}

export function errorName(error: unknown) {
	if (error && typeof error === 'object' && 'name' in error) return String(error.name);
	return '';
}

/** Call this from the tap that opens the scanner. iOS only allows the camera from that gesture. */
export async function openRearCamera() {
	const attempts: MediaStreamConstraints[] = [
		{
			audio: false,
			video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
		},
		{ audio: false, video: { facingMode: { ideal: 'environment' } } },
		{ audio: false, video: true }
	];
	let last: unknown;
	for (const constraints of attempts) {
		try {
			return await navigator.mediaDevices.getUserMedia(constraints);
		} catch (error) {
			last = error;
			const name = errorName(error);
			if (name === 'NotAllowedError' || name === 'SecurityError') throw error;
		}
	}
	throw last instanceof Error ? last : new Error('camera');
}

export function cameraUnavailable(error: unknown) {
	const name = errorName(error);
	if (name === 'NotAllowedError' || name === 'SecurityError') {
		return 'Camera permission was denied. Take or choose a photo instead.';
	}
	if (name === 'NotFoundError') return 'No camera was found. Take or choose a photo instead.';
	return 'The camera is unavailable. Take or choose a photo instead.';
}

type VideoTrackLike = { readyState: string };
type StoppableStream = { getTracks(): { stop(): void }[] };

/** A stream can be shown again only while a video track is still live. */
export function hasLiveVideoTrack(stream: { getVideoTracks(): VideoTrackLike[] } | null) {
	return !!stream?.getVideoTracks().some((track) => track.readyState === 'live');
}

export function stopMediaStream(stream: StoppableStream | null) {
	stream?.getTracks().forEach((track) => track.stop());
}

/** Hold `next` and stop `current` when it is a different stream, so a retry cannot leak a camera. */
export function claimCameraStream<T extends StoppableStream>(current: T | null, next: T) {
	if (current && current !== next) stopMediaStream(current);
	return next;
}
