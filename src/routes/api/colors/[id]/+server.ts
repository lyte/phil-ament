import { deleteCustomColor, updateCustomColor } from '$lib/server/custom-colors';
import { apiError, apiJson, HttpError, readJson } from '$lib/server/http';
import type { RequestHandler } from './$types';

function idFrom(params: { id: string }) {
	const id = Number(params.id);
	if (!Number.isInteger(id)) throw new HttpError(404, 'That color was not found.');
	return id;
}

export const PATCH: RequestHandler = async ({ params, request }) => {
	try {
		const body = await readJson(request);
		return apiJson({ color: updateCustomColor(idFrom(params), body) });
	} catch (error) {
		return apiError(error);
	}
};

export const DELETE: RequestHandler = ({ params }) => {
	try {
		deleteCustomColor(idFrom(params));
		return apiJson({ ok: true });
	} catch (error) {
		return apiError(error);
	}
};
