import { expect, it } from 'vitest';
import { requestIsHttps, sessionCookieOptions } from './auth';

function request(url: string, headers?: Record<string, string>) {
	return new Request(url, { headers });
}

it('leaves the session cookie unsecured on plain HTTP', () => {
	const options = sessionCookieOptions(request('http://192.168.1.20:7720/login'));
	expect(options.secure).toBe(false);
	expect(options.httpOnly).toBe(true);
	expect(options.sameSite).toBe('lax');
	expect(options.path).toBe('/');
});

it('does not trust an https URL when no proxy header was sent', () => {
	const plain = request('https://192.168.1.20:7720/login');
	expect(requestIsHttps(plain)).toBe(false);
	expect(sessionCookieOptions(plain).secure).toBe(false);
});

it('marks the cookie Secure only when X-Forwarded-Proto is https', () => {
	const https = request('http://philament.home/login', { 'x-forwarded-proto': 'HTTPS' });
	expect(sessionCookieOptions(https).secure).toBe(true);

	const http = request('https://philament.home/login', { 'x-forwarded-proto': 'http' });
	expect(sessionCookieOptions(http).secure).toBe(false);

	const first = request('http://philament.home/login', { 'x-forwarded-proto': 'https, http' });
	expect(requestIsHttps(first)).toBe(true);
});
