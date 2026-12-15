const SHARE_IMAGE_PATH = '/share-image.jpg';

function readPublicUrl() {
	// Read at request time. A build would otherwise bake in an empty value,
	// and the public name is only known when the container starts.
	return process.env['PUBLIC_URL'];
}

function firstHeader(request: Request, name: string) {
	const value = request.headers.get(name);
	if (!value) return '';
	return value.split(',')[0]?.trim() ?? '';
}

function httpOrigin(value: string) {
	const trimmed = value.trim();
	if (!trimmed) return '';
	try {
		const url = new URL(trimmed);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
		if (url.username || url.password) return '';
		return url.origin;
	} catch {
		return '';
	}
}

function forwardedOrigin(request: Request) {
	const protocol = firstHeader(request, 'x-forwarded-proto').toLowerCase();
	const host = firstHeader(request, 'x-forwarded-host');
	if (protocol !== 'http' && protocol !== 'https') return '';
	if (!host || host.length > 255 || /[\s/?#\\@]/.test(host)) return '';
	try {
		const url = new URL(`${protocol}://${host}`);
		if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return '';
		if (url.protocol !== `${protocol}:`) return '';
		return url.origin;
	} catch {
		return '';
	}
}

// The public name is not known when the image is built. Chat apps need an
// absolute picture address, so it is chosen per request: PUBLIC_URL when set,
// otherwise the proxy's X-Forwarded-Proto and X-Forwarded-Host, otherwise the
// request origin. adapter-node sets that origin from ORIGIN, or from
// PROTOCOL_HEADER / HOST_HEADER, and uses https when the proto header is absent.
export function publicOrigin(request: Request, url: URL) {
	const configured = httpOrigin(readPublicUrl() ?? '');
	if (configured) return configured;
	const forwarded = forwardedOrigin(request);
	if (forwarded) return forwarded;
	return url.origin;
}

export function shareLinks(request: Request, url: URL) {
	const origin = publicOrigin(request, url);
	return {
		pageUrl: new URL(url.pathname, origin).href,
		imageUrl: new URL(SHARE_IMAGE_PATH, origin).href
	};
}
