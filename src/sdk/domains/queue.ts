import type { SharedError } from './patShared';
import { request } from './patShared';
import { pathSegment } from './adminMeta';

export type QueueClientOptions = {
	endpoint: string;
	accessKey?: string;
};

export type QueueStatus = 'Available' | 'Busy' | 'Paused';

/**
 * Filtros da roleta. Quem não passa é pulado sem perder a vez. Filtro ausente ou lista vazia não vai
 * na URL; sem nenhum, a chamada é a de sempre.
 */
export type NextOnQueueOptions = {
	/** `QueueUser.active` (o do corretor na roleta, não o do User). */
	active?: boolean;
	queueStatus?: QueueStatus[];
	/** `_id` de User a pular (até 200). */
	exclude?: string[];
};

/** Código em `errors[].code` quando a roleta tem corretores e nenhum passa nos filtros. */
export const QUEUE_NO_ELIGIBLE_USER = 'QUEUE_NO_ELIGIBLE_USER';

export type NextOnQueueResponse = { success: boolean; user?: unknown; errors?: SharedError[] };

// O `yarl` do SDK Python devolve estes escapes ao caractere na query (medido); aqui também, para os
// dois SDKs porem os mesmos bytes na rede.
const queryValue = (value: string): string => encodeURIComponent(value).replace(/%(24|2C|2F|3A|3F|40)/g, decodeURIComponent);

/** Ordem fixa (`active`, `queueStatus`, `exclude`): a mesma do SDK Python. */
function queryString({ active, queueStatus = [], exclude = [] }: NextOnQueueOptions): string {
	const params = [
		...(active == null ? [] : [`active=${active}`]),
		...(queueStatus.length === 0 ? [] : [`queueStatus=${queryValue(queueStatus.join(','))}`]),
		...(exclude.length === 0 ? [] : [`exclude=${queryValue(exclude.join(','))}`]),
	];
	return params.length === 0 ? '' : `?${params.join('&')}`;
}

/** GET /rest/data/Queue/queue/next/:queueId — não lança: o erro vem em `errors`, com o `code` do servidor. */
export async function getNextOnQueue(opts: QueueClientOptions, queueId: string, options: NextOnQueueOptions = {}): Promise<NextOnQueueResponse> {
	return request<NextOnQueueResponse>(`${opts.endpoint}/rest/data/Queue/queue/next/${pathSegment(queueId)}${queryString(options)}`, {
		method: 'GET',
		headers: { Authorization: opts.accessKey ?? '' },
	});
}
