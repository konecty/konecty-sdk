import fetch from 'isomorphic-fetch';

import logger from '../../lib/logger';
import { errorItemsFromResponseBody, KonectyErrorItem } from '../errors';

export type DreamReportClientOptions = {
	endpoint: string;
	accessKey?: string;
};

/** Um item do relatório do dream (Activity `type: "dreamReport"`, campo `dreamItems`). */
export type DreamItem = {
	id: string;
	phase?: string;
	kind?: 'mechanical' | 'judgment' | 'hypothesis';
	title?: string;
	reason?: string;
	target?: { document: string; _id: string };
	changes?: Record<string, { from: unknown; to: unknown }>;
	undoneAt?: string;
	undoneBy?: { _id: string; name?: string };
};

export type UndoDreamItemResult = {
	success: boolean;
	data?: { item: DreamItem };
	errors?: KonectyErrorItem[] | string[];
};

/**
 * Desfaz um item do relatório do dream: `POST /rest/dream-report/:activityId/items/:itemId/undo`.
 * Só o dono do relatório desfaz. O servidor recusa com `{ success: false, errors }` e o `code`
 * (NOT_FOUND, FORBIDDEN, VALIDATION_ERROR), em geral com HTTP 200; o envelope chega a quem chama
 * como veio. Espelha `undo_dream_item` do SDK Python.
 */
export async function undoDreamItem(
	opts: DreamReportClientOptions,
	activityId: string,
	itemId: string,
): Promise<UndoDreamItemResult> {
	const url = `${opts.endpoint}/rest/dream-report/${encodeURIComponent(activityId)}/items/${encodeURIComponent(itemId)}/undo`;
	try {
		const response = await fetch(url, { method: 'POST', headers: { Authorization: opts.accessKey ?? '' } });
		if (response.status >= 400) {
			return {
				success: false,
				errors: errorItemsFromResponseBody(response.status, response.statusText, await response.text()),
			};
		}

		const body = (await response.json()) as UndoDreamItemResult;
		return body.success === false ? { success: false, errors: body.errors } : { success: true, data: body.data };
	} catch (err) {
		logger.error(err);
		return { success: false, errors: [(err as Error).message] };
	}
}
