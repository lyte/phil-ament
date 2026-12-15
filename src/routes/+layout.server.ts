import { shareLinks } from '$lib/server/origin';
import { getPublicSettings } from '$lib/server/settings';
import { APP_VERSION } from '$lib/version';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ request, url }) => {
	return { ...getPublicSettings(), version: APP_VERSION, ...shareLinks(request, url) };
};
