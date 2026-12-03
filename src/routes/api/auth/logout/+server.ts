import { revokeSession, SESSION_COOKIE, sessionCookieOptions } from '$lib/server/auth';
import { apiJson } from '$lib/server/http';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ request, cookies }) => {
	revokeSession(cookies.get(SESSION_COOKIE));
	cookies.delete(SESSION_COOKIE, sessionCookieOptions(request));
	return apiJson({ ok: true });
};
