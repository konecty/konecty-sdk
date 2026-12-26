import {
	DISTANCE_SORT_UNAVAILABLE,
	KonectyDistanceSortUnavailableError,
	KonectyWithinRadiusCenterDepthError,
	KonectyWithinRadiusCenterError,
	KonectyWithinRadiusTooManyCentersError,
	KonectyWithinRadiusValueError,
	WITHIN_RADIUS_CENTER_DEPTH_EXCEEDED,
	WITHIN_RADIUS_CENTER_UNRESOLVED,
	WITHIN_RADIUS_INVALID_VALUE,
	WITHIN_RADIUS_TOO_MANY_CENTERS,
} from '@konecty/sdk/filters/withinRadius';

/**
 * Código devolvido pelo Konecty quando a requisição pede ordenação arbitrária
 * acima do teto de página. Acima de `MAX_SORTED_PAGE_SIZE` registros — e no caso
 * sem limite (`limit: -1`) — o `$sort` teria de terminar antes de o primeiro
 * documento sair do cursor, então a API recusa em vez de trocar a ordenação em
 * silêncio, como fazia antes.
 *
 * Espelha `SORT_ABOVE_MAX_PAGE_SIZE` no SDK Python — manter os dois em sincronia.
 */
export const SORT_ABOVE_MAX_PAGE_SIZE = 'SORT_ABOVE_MAX_PAGE_SIZE';

/** Teto do servidor. Informativo: quem decide é a API, este valor só evita adivinhação. */
export const MAX_SORTED_PAGE_SIZE = 1000;

/**
 * Código da recusa do `update` com `checkUpdatedAt`: o registro mudou depois do `_updatedAt` enviado, e nada foi
 * gravado. Cada item de `errors` traz o `recordId` de um registro que mudou.
 *
 * Espelha `CONFLICT` no SDK Python — manter os dois em sincronia.
 */
export const CONFLICT = 'CONFLICT';

export type KonectyErrorItem = { message: string; code?: string; recordId?: string };

/**
 * Lançado quando a ordenação pedida excede o teto. Carrega o `code` para o
 * chamador poder ramificar sem inspecionar a mensagem — mesmo contrato do
 * `KonectyGoogleSessionError`. Como estende `Error`, quem só lê `.message`
 * continua funcionando.
 *
 * A saída é ordenar por `_id` (ascendente ou descendente) e paginar por faixa de
 * `_id`, ou pedir no máximo `MAX_SORTED_PAGE_SIZE` registros.
 *
 * Espelha `KonectySortLimitError` no SDK Python — manter os dois em sincronia.
 */
export class KonectySortLimitError extends Error {
	code: typeof SORT_ABOVE_MAX_PAGE_SIZE;

	constructor(message?: string) {
		super(message ?? 'Sorting above the maximum sorted page size is not supported');
		this.name = 'KonectySortLimitError';
		this.code = SORT_ABOVE_MAX_PAGE_SIZE;
	}
}

/**
 * A ação de uma conta de serviço não foi feita porque o Konecty não conseguiu gravar a auditoria dela (HTTP 503). Nada
 * foi gravado nem enviado: repita o mesmo pedido. O servidor anuncia a regra em `GET /rest/features` como
 * `audit.serviceAccounts.blocking`.
 *
 * `create`, `update`, `delete` e `updateAccess` não lançam: o código vem em `errors[0].code`. Os métodos que lançam (comentários,
 * inscrições, notificações, troca de responsável e consultas salvas) lançam `KonectyAuditNotRecordedError`.
 *
 * Espelha `AUDIT_NOT_RECORDED` no SDK Python — manter os dois em sincronia.
 */
export const AUDIT_NOT_RECORDED = 'AUDIT_NOT_RECORDED';

/** Espelha `KonectyAuditNotRecordedError` no SDK Python — manter os dois em sincronia. */
export class KonectyAuditNotRecordedError extends Error {
	code: typeof AUDIT_NOT_RECORDED;

	constructor(message?: string) {
		super(message ?? 'The action was not performed because its audit record could not be saved');
		this.name = 'KonectyAuditNotRecordedError';
		this.code = AUDIT_NOT_RECORDED;
	}
}

function parseErrorItems(raw: string): KonectyErrorItem[] | null {
	try {
		const body = JSON.parse(raw) as { errors?: KonectyErrorItem[] };
		const errors = body?.errors;
		return Array.isArray(errors) && errors.length > 0 ? errors : null;
	} catch {
		return null;
	}
}

/**
 * Traduz um corpo de resposta com falha no formato de erro do SDK, preservando o
 * `code`.
 *
 * Existe porque os caminhos de find e stream descartavam o corpo e reportavam
 * `${status} - ${statusText}`: quem levava um 400 por causa do sort via só
 * "400 - Bad Request", sem o código e sem a instrução de como corrigir a chamada.
 */
export function errorItemsFromResponseBody(status: number, statusText: string, raw: string): KonectyErrorItem[] {
	const items = parseErrorItems(raw);

	// Só os erros que trazem `code` passam a vir do corpo. Para todo o resto o
	// formato antigo (`${status} - ${statusText}`) é mantido de propósito: trocar a
	// mensagem de TODOS os erros seria mudança de contrato bem além do que este
	// código de erro exige, e há consumidor (e teste) que casa com o status.
	if (items?.some(error => error?.code != null) === true) {
		return items;
	}

	return [{ message: `${status} - ${statusText}` }];
}

/** O erro que os métodos que lançam usam: só a auditoria não gravada tem classe própria; o resto segue com o status. */
export function errorFromResponseBody(status: number, statusText: string, raw: string): Error {
	const refusal = parseErrorItems(raw)?.find(error => error?.code === AUDIT_NOT_RECORDED);
	return refusal != null ? new KonectyAuditNotRecordedError(refusal.message) : new Error(`${status} - ${statusText}`);
}

/** Os `errors` dos métodos que devolvem a falha em vez de lançar: a auditoria não gravada leva o `code`; o resto segue em texto. */
export function errorsReturned(error: unknown): string[] | KonectyErrorItem[] {
	return error instanceof KonectyAuditNotRecordedError ? [{ message: error.message, code: error.code }] : [(error as Error).message];
}

/**
 * Códigos que o SDK promove a exceção própria. A tabela existe para que um
 * código novo seja UMA linha aqui em vez de mais um `if` no meio do fluxo — e
 * para que a lista de códigos suportados seja legível de uma vez, ao lado da
 * lista equivalente no SDK Python (`_ERROR_BY_CODE` em `exceptions.py`).
 *
 * Todo código ausente daqui continua virando `Error` genérico, com a mensagem
 * do servidor preservada.
 */
const ERROR_BY_CODE: Record<string, new (message?: string) => Error> = {
	[AUDIT_NOT_RECORDED]: KonectyAuditNotRecordedError,
	[SORT_ABOVE_MAX_PAGE_SIZE]: KonectySortLimitError,
	[WITHIN_RADIUS_INVALID_VALUE]: KonectyWithinRadiusValueError,
	[WITHIN_RADIUS_CENTER_UNRESOLVED]: KonectyWithinRadiusCenterError,
	[WITHIN_RADIUS_CENTER_DEPTH_EXCEEDED]: KonectyWithinRadiusCenterDepthError,
	[WITHIN_RADIUS_TOO_MANY_CENTERS]: KonectyWithinRadiusTooManyCentersError,
	[DISTANCE_SORT_UNAVAILABLE]: KonectyDistanceSortUnavailableError,
};

/**
 * Converte a lista de erros da API na exceção mais específica que der. É o que os
 * métodos de `Module` lançam, no lugar de um `Error` genérico.
 */
export function konectyErrorFromErrors(errors: string[] | KonectyErrorItem[] | undefined): Error {
	const items: KonectyErrorItem[] = (errors ?? [{ message: 'Unknown error' }]).map(error =>
		typeof error === 'string' ? { message: error } : error,
	);

	const typed = items.find(error => error?.code != null && ERROR_BY_CODE[error.code] != null);
	if (typed != null) {
		const TypedError = ERROR_BY_CODE[typed.code as string];
		return new TypedError(typed.message);
	}

	return new Error(items.map(error => error?.message).filter(Boolean).join('\n'));
}
