import fetch from 'isomorphic-fetch';

import logger from '../../lib/logger';
import { toBulkErrors } from './adminMetaBulk';
import type { AdminMetaBulkClientOptions, MetaBulkError, MigrationStep } from './adminMetaBulk';

/**
 * Módulos versionados (`GET /api/modules`). Admin, ou service account com `capabilities: ['metaApply']`.
 *
 * A resposta de sucesso é um array JSON puro, sem envelope. O módulo `core` também aparece (migração com
 * `hash` nulo e `appliedBy.name` como "sistema (boot pod-a)"). Erros 401/403 chegam como texto puro.
 *
 * Paridade: `list_modules` no SDK Python.
 */

export type ModuleMigrationRecord = {
	id: string;
	hash: string | null;
	direction: 'up' | 'down';
	appliedAt: string;
	appliedBy: { _id: string; name: string };
	down?: MigrationStep;
};

/** Índice de busca de um módulo, com o estado no mongot. */
export type ModuleSearchIndex = {
	document: string;
	name: string;
	/** `'search'` ou `'vectorSearch'`. */
	type: string;
	/** Estado do mongot (`BUILDING`, `READY`, ...), `DOES_NOT_EXIST` ou `indisponível`. */
	status: string;
	queryable: boolean;
};

export type ModuleRecord = {
	name: string;
	version: string | null;
	/**
	 * `'ok'`, `'em andamento em <id>'`, `'interrompido em <id>'` (o pod que aplicava morreu), `'falhou em <id>'`,
	 * `'falhou nas metas'` ou `'falhou no índice <Doc>.<nome>'`.
	 */
	status: string;
	/** Texto genérico montado do `status`; o detalhe fica só no log do servidor. */
	error?: string;
	metas: string[];
	hooks: Record<string, string[]>;
	migrations: ModuleMigrationRecord[];
	/** Ausente num servidor anterior à 6481. */
	searchIndexes?: ModuleSearchIndex[];
	updatedAt: string;
};

export type ListModulesResult =
	| { success: true; data: ModuleRecord[] }
	/** `status` é `0` quando a requisição nem chegou a ter resposta (erro de rede). */
	| { success: false; status: number; errors: MetaBulkError[] };

/** GET /api/modules — lista os módulos e suas migrações aplicadas. Nunca lança. */
export async function listModules(opts: AdminMetaBulkClientOptions): Promise<ListModulesResult> {
	try {
		const res = await fetch(`${opts.endpoint}/api/modules`, {
			method: 'GET',
			headers: { Authorization: opts.accessKey ?? '' },
		});
		const text = await res.text();
		if (res.status >= 400) {
			logger.error(`${res.status} ${res.statusText}`, { url: `${opts.endpoint}/api/modules` });
			return { success: false, status: res.status, errors: toBulkErrors(res.status, text) };
		}
		return { success: true, data: JSON.parse(text) as ModuleRecord[] };
	} catch (err) {
		logger.error(err);
		return { success: false, status: 0, errors: [{ message: (err as Error).message }] };
	}
}
