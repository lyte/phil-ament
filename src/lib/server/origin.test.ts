import { afterEach, expect, it } from 'vitest';
import { publicOrigin, shareLinks } from './origin';

const previous = process.env.PUBLIC_URL;

afterEach(() => {
	if (previous === undefined) delete process.env.PUBLIC_URL;
	else process.env.PUBLIC_URL = previous;
});

function request(url: string, headers?: Record<string, string>) {
	return { request: new Request(url, { headers }), url: new URL(url) };
}

it('uses PUBLIC_URL when it is set', () => {
	process.env.PUBLIC_URL = 'https://filament.example.com/ignored/';
	const { request: req, url } = request('http://127.0.0.1:7730/', {
		'x-forwarded-proto': 'http',
		'x-forwarded-host': 'other.example'
	});
	expect(publicOrigin(req, url)).toBe('https://filament.example.com');
});

it('ignores a PUBLIC_URL that is not an http(s) address', () => {
	process.env.PUBLIC_URL = 'filament.example.com';
	const { request: req, url } = request('http://127.0.0.1:7730/', {
		'x-forwarded-proto': 'https',
		'x-forwarded-host': 'tunnel.example'
	});
	expect(publicOrigin(req, url)).toBe('https://tunnel.example');
});

it('builds the origin from the first forwarded proto and host', () => {
	delete process.env.PUBLIC_URL;
	const { request: req, url } = request('https://127.0.0.1:7730/login', {
		'x-forwarded-proto': 'HTTPS, http',
		'x-forwarded-host': 'filament.example.com, internal'
	});
	const links = shareLinks(req, url);
	expect(links.pageUrl).toBe('https://filament.example.com/login');
	expect(links.imageUrl).toBe('https://filament.example.com/share-image.jpg');
});

it('drops a default port on the forwarded host', () => {
	delete process.env.PUBLIC_URL;
	const { request: req, url } = request('http://127.0.0.1:7730/');
	req.headers.set('x-forwarded-proto', 'https');
	req.headers.set('x-forwarded-host', 'filament.example.com:443');
	expect(publicOrigin(req, url)).toBe('https://filament.example.com');
});

it('falls back to the request origin when a forwarded header is missing or unsafe', () => {
	delete process.env.PUBLIC_URL;
	const plain = request('http://192.168.1.20:7720/');
	expect(publicOrigin(plain.request, plain.url)).toBe('http://192.168.1.20:7720');

	const protoOnly = request('https://192.168.1.20:7720/', { 'x-forwarded-proto': 'https' });
	expect(publicOrigin(protoOnly.request, protoOnly.url)).toBe('https://192.168.1.20:7720');

	const badHost = request('http://192.168.1.20:7720/', {
		'x-forwarded-proto': 'https',
		'x-forwarded-host': 'evil.example/share-image.jpg'
	});
	expect(publicOrigin(badHost.request, badHost.url)).toBe('http://192.168.1.20:7720');
});
