import { MAX_IMPORT_BYTES } from '$lib/import-file';
import { commitImport, previewImport } from '$lib/server/import-data';
import { apiError, apiJson, HttpError } from '$lib/server/http';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	try {
		const contentType = request.headers.get('content-type') ?? '';
		if (!contentType.toLowerCase().includes('multipart/form-data')) {
			throw new HttpError(400, 'Choose a CSV or JSON file to import.');
		}
		let form: FormData;
		try {
			form = await request.formData();
		} catch {
			throw new HttpError(400, 'Choose a CSV or JSON file to import.');
		}
		const uploaded = form.get('file');
		if (!(uploaded instanceof File)) throw new HttpError(400, 'Choose a CSV or JSON file to import.');
		if (uploaded.size === 0) throw new HttpError(400, 'That file is empty.');
		if (uploaded.size > MAX_IMPORT_BYTES) {
			throw new HttpError(400, 'That file is too large. Import files need to be 2 MB or smaller.');
		}
		const filename = uploaded.name || '';
		if (!/\.(csv|json)$/i.test(filename)) throw new HttpError(400, 'Import a .csv or .json file.');
		const text = await uploaded.text();
		const mode = form.get('mode');
		if (mode === 'add' || mode === 'replace') return apiJson(commitImport(text, filename, mode));
		return apiJson(previewImport(text, filename));
	} catch (error) {
		return apiError(error);
	}
};
