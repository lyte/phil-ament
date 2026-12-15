import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const dir = mkdtempSync(path.join(tmpdir(), 'philament-smoke-'));
const port = 4177;
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['build/index.js'], {
	env: {
		...process.env,
		PORT: String(port),
		HOST: '127.0.0.1',
		DATABASE_PATH: path.join(dir, 'phil-ament.db'),
		NODE_ENV: 'production',
		PHILAMENT_RESET_AUTH: '0',
		PHIL_DISABLE_LOGIN: '0',
		PUBLIC_URL: '',
		PROTOCOL_HEADER: 'x-forwarded-proto',
		HOST_HEADER: 'x-forwarded-host'
	},
	stdio: ['ignore', 'inherit', 'inherit']
});

let failed = false;
const fail = (message) => {
	console.error(message);
	failed = true;
};

async function waitForHealth() {
	const start = Date.now();
	while (Date.now() - start < 30000) {
		try {
			const response = await fetch(`${base}/api/health`);
			if (response.ok) return;
		} catch {
			// server still booting
		}
		await delay(250);
	}
	throw new Error('server did not become healthy');
}

function sessionCookie(response) {
	const header = response.headers.get('set-cookie') ?? '';
	const pair = header.split(';')[0] ?? '';
	if (!pair.startsWith('philament_session=')) return '';
	return pair;
}

function cookieIsSecure(response) {
	const header = response.headers.get('set-cookie') ?? '';
	return /(?:^|;)\s*secure(?:;|$)/i.test(header);
}

function metaContent(html, key) {
	const pattern = new RegExp(
		`<meta\\b(?=[^>]*\\b(?:property|name)=["']${key}["'])(?=[^>]*\\bcontent=["']([^"']*)["'])[^>]*>`,
		'i'
	);
	return html.match(pattern)?.[1] ?? '';
}

function assertShareTags(html, pageUrl, imageUrl, where) {
	const expected = {
		'og:title': 'Phil-ament',
		'og:description': 'Track your 3D printing filament inventory from your phone.',
		'og:type': 'website',
		'og:url': pageUrl,
		'og:image': imageUrl,
		'og:image:width': '1200',
		'og:image:height': '630',
		'og:image:type': 'image/jpeg',
		'og:image:alt': 'Phil-ament: track your 3D printing filament inventory from your phone',
		'twitter:card': 'summary_large_image',
		'twitter:image': imageUrl,
		'twitter:image:alt': 'Phil-ament: track your 3D printing filament inventory from your phone'
	};
	for (const [key, value] of Object.entries(expected)) {
		const actual = metaContent(html, key);
		if (actual !== value) fail(`${where} ${key}: expected ${value} got ${actual || '(missing)'}`);
	}
}

async function checkLogin(base) {
	const origin = base;
	const enabled = await fetch(`${base}/api/settings`, {
		method: 'PATCH',
		headers: { 'content-type': 'application/json', origin },
		body: JSON.stringify({ authEnabled: true, password: 'password1' })
	});
	if (!enabled.ok) fail(`enable login failed: ${enabled.status} ${await enabled.text()}`);
	if (!sessionCookie(enabled)) fail('enabling login did not set a session cookie');
	if (cookieIsSecure(enabled)) fail(`session cookie was Secure on plain HTTP: ${enabled.headers.get('set-cookie')}`);

	const wrong = await fetch(`${base}/login`, {
		method: 'POST',
		redirect: 'manual',
		headers: {
			origin,
			accept: 'text/html',
			'content-type': 'application/x-www-form-urlencoded'
		},
		body: new URLSearchParams({ password: 'wrongpass' })
	});
	const wrongHtml = await wrong.text();
	if (!wrongHtml.includes('Wrong password')) fail(`wrong password was accepted: ${wrong.status}`);
	if (sessionCookie(wrong)) fail('wrong password set a session cookie');

	const signedIn = await fetch(`${base}/login`, {
		method: 'POST',
		redirect: 'manual',
		headers: {
			origin,
			accept: 'text/html',
			'content-type': 'application/x-www-form-urlencoded'
		},
		body: new URLSearchParams({ password: 'password1' })
	});
	const token = sessionCookie(signedIn);
	if (signedIn.status !== 303 || !token) fail(`login failed: ${signedIn.status} cookie=${token}`);
	if (cookieIsSecure(signedIn)) fail(`login cookie was Secure on plain HTTP: ${signedIn.headers.get('set-cookie')}`);

	const page = await fetch(`${base}/`, { headers: { cookie: token }, redirect: 'manual' });
	const pageHtml = await page.text();
	if (page.status !== 200 || !pageHtml.includes('Add filament')) fail(`session was not accepted: ${page.status}`);

	const loggedOut = await fetch(`${base}/api/auth/logout`, {
		method: 'POST',
		headers: { origin, cookie: token }
	});
	if (!loggedOut.ok) fail(`logout failed: ${loggedOut.status}`);
	const cleared = loggedOut.headers.get('set-cookie') ?? '';
	if (!/max-age=0/i.test(cleared)) fail(`logout did not clear the cookie: ${cleared}`);
	if (cookieIsSecure(loggedOut)) fail(`logout cookie was Secure on plain HTTP: ${cleared}`);

	const after = await fetch(`${base}/`, { headers: { cookie: token }, redirect: 'manual' });
	if (after.status !== 303 || after.headers.get('location') !== '/login') {
		fail(`session still worked after logout: ${after.status}`);
	}

	const proxied = await fetch(`${base}/api/auth/login`, {
		method: 'POST',
		headers: {
			origin,
			'content-type': 'application/json',
			'x-forwarded-proto': 'https'
		},
		body: JSON.stringify({ password: 'password1' })
	});
	if (!proxied.ok || !cookieIsSecure(proxied)) {
		fail(`https proxy did not get a Secure cookie: ${proxied.status} ${proxied.headers.get('set-cookie')}`);
	}

	const lockedHome = await fetch(`${base}/`, { redirect: 'manual' });
	if (lockedHome.status !== 303 || lockedHome.headers.get('location') !== '/login') {
		fail(`home stayed open without a session: ${lockedHome.status}`);
	}
	const loginPage = await fetch(`${base}/login`, { redirect: 'manual' });
	const loginHtml = await loginPage.text();
	if (!loginPage.ok) fail(`login page was blocked: ${loginPage.status}`);
	const loginOrigin = `https://127.0.0.1:${port}`;
	assertShareTags(loginHtml, `${loginOrigin}/login`, `${loginOrigin}/share-image.jpg`, 'login');
	const lockedImage = await fetch(`${base}/share-image.jpg`, { redirect: 'manual' });
	if (lockedImage.status !== 200 || !lockedImage.headers.get('content-type')?.includes('image/jpeg')) {
		fail(`share image required auth: ${lockedImage.status}`);
	}
}

try {
	await waitForHealth();
	const catalog = await (await fetch(`${base}/api/catalog`)).json();
	if (catalog.brands[0]?.name !== 'Bambu Lab') fail(`unexpected first brand: ${catalog.brands[0]?.name}`);
	if (catalog.brands[6]?.name !== 'Generic') fail(`unexpected generic slot: ${catalog.brands[6]?.name}`);
	const bambu = catalog.brands.find((brand) => brand.name === 'Bambu Lab');
	const pla = catalog.materials.find((material) => material.name === 'PLA');
	const colors = await (
		await fetch(`${base}/api/catalog?brandId=${bambu.id}&materialId=${pla.id}`)
	).json();
	const color = colors.colors.find((entry) => entry.materialId === pla.id);
	if (!color) fail('no PLA color');

	const created = await fetch(`${base}/api/inventory`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ brandId: bambu.id, materialId: pla.id, colorId: color.id, rollCount: 2 })
	});
	if (created.status !== 201) fail(`create failed: ${created.status}`);
	const again = await (
		await fetch(`${base}/api/inventory`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ brandId: bambu.id, materialId: pla.id, colorId: color.id, rollCount: 1 })
		})
	).json();
	if (!again.merged || again.item.rollCount !== 3 || again.item.rollWeightG !== 1000) {
		fail(`merge failed: ${JSON.stringify(again)}`);
	}

	const list = await (await fetch(`${base}/api/inventory?q=bambu&material=pla`)).json();
	if (list.summary.rolls !== 3 || list.summary.items !== 1) fail(`list failed: ${JSON.stringify(list.summary)}`);

	const csv = await fetch(`${base}/api/export?format=csv`);
	if (!csv.ok || !csv.headers.get('content-type')?.includes('csv')) fail('csv export failed');

	const patched = await fetch(`${base}/api/inventory/${again.item.id}`, {
		method: 'PATCH',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ rollCount: 1, notes: 'smoke' })
	});
	if (!patched.ok) fail('patch failed');

	const removed = await fetch(`${base}/api/inventory/${again.item.id}`, { method: 'DELETE' });
	if (!removed.ok) fail('delete failed');

	const home = await fetch(base);
	const html = await home.text();
	if (!home.ok || !html.includes('Phil-ament') || !html.includes('Add filament')) fail('home page failed');
	const directOrigin = `https://127.0.0.1:${port}`;
	assertShareTags(html, `${directOrigin}/`, `${directOrigin}/share-image.jpg`, 'home');

	const forwarded = await fetch(base, {
		headers: {
			'x-forwarded-proto': 'https',
			'x-forwarded-host': 'filament.example.com'
		}
	});
	assertShareTags(
		await forwarded.text(),
		'https://filament.example.com/',
		'https://filament.example.com/share-image.jpg',
		'forwarded'
	);

	const image = await fetch(`${base}/share-image.jpg`);
	const imageBytes = new Uint8Array(await image.arrayBuffer());
	if (!image.ok || !image.headers.get('content-type')?.includes('image/jpeg')) {
		fail(`share image failed: ${image.status} ${image.headers.get('content-type')}`);
	}
	if (imageBytes[0] !== 0xff || imageBytes[1] !== 0xd8) fail('share image is not a jpeg');

	await checkLogin(base);
	console.log('smoke ok');
} catch (error) {
	console.error(error);
	failed = true;
} finally {
	child.kill('SIGTERM');
	await delay(400);
}

process.exit(failed ? 1 : 0);
