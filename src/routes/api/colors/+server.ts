import { createCustomColor } from '$lib/server/custom-colors';
import { apiError, apiJson, readJson } from '$lib/server/http';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await readJson(request);
		return apiJson({ color: createCustomColor(body) }, 201);
	} catch (error) {
		return apiError(error);
	}
};
