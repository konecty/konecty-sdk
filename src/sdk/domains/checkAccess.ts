import type { SharedError } from './patShared';
import { request } from './patShared';

export type CheckAccessClientOptions = {
	endpoint: string;
	accessKey?: string;
};

export type CheckAccessQuestion = {
	/** `_id` da pessoa sobre quem se pergunta. */
	userId: string;
	document: string;
	recordId: string;
	/** Campos da ação, tudo ou nada: um campo negado nega a resposta. Fora do corpo quando ausente. */
	fields?: string[];
};

/** Valores independentes: um perfil pode alterar um registro que não lê. Quem autoriza uma ação exige os dois. */
export type CheckAccessData = { canRead: boolean; canUpdate: boolean };

export type CheckAccessResult = { success: true; data: CheckAccessData } | { success: false; errors: SharedError[] };

/**
 * POST /api/access/check — pergunta se outra pessoa pode ler e alterar um registro. Exige o PAT de uma service account
 * criada com `capabilities: ['checkAccess']`. Nunca lança em 4xx/5xx: olhe `result.success`, porque erro não é "não pode".
 */
export async function checkAccess(opts: CheckAccessClientOptions, question: CheckAccessQuestion): Promise<CheckAccessResult> {
	return request<CheckAccessResult>(`${opts.endpoint}/api/access/check`, {
		method: 'POST',
		headers: { Authorization: opts.accessKey ?? '', 'Content-Type': 'application/json' },
		body: JSON.stringify(question),
	});
}
