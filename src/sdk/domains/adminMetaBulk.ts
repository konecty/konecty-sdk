import fetch from 'isomorphic-fetch';

import logger from '../../lib/logger';

/**
 * Lote de metadados por HTTP (`POST /api/document`, MBD-06..08 no core).
 *
 * Aplica `items` numa transação. Aceita sessão ou PAT de admin, ou PAT de service account criada com
 * `capabilities: ['metaApply']`, que escreve metadado sem acesso a dados.
 *
 * A resposta de sucesso **não** tem envelope `{success, data}`: o corpo é o resultado do lote. Os
 * erros chegam em quatro formas e todas viram `errors: [{message, code?}]`, com `status`:
 * `{errors: [...]}`, o corpo do Fastify no 413, `{error: '...'}` e texto puro (`Forbidden`).
 *
 * Com `module`, o lote também versiona o módulo e roda migrações. Erros novos, todos `{error}`: 400 (módulo
 * inválido), 403 (migração com `script` sem token de admin; nada foi gravado), 409 (módulo em aplicação por outro
 * pod, migração já aplicada editada, downgrade sem `down`; ou a trava perdida no meio do apply, quando parte pode ter
 * sido gravada: confira em `listModules`) e 422 (uma migração falhou; o `error` vira a mensagem e diz se as metas
 * entraram: `metas aplicadas; …` quando falha um `up`, `metas não aplicadas; …` quando falha um `down` da volta).
 *
 * Também com `module`, o servidor compara cada meta com o que a última aplicação do módulo deixou (VM2, #6324).
 * O `dryRun` traz `plan.tenantChanged`; o apply real recusa com 409 no corpo `{errors: [{code: 'TENANT_CHANGED',
 * message}]}` até receber `overwrite` com os `_id` dessas metas. O `code` chega intacto em `errors[0].code`, e é
 * ele que separa esse 409 dos outros (trava e versão), que chegam como `{error}`, sem `code`.
 *
 * Paridade: `apply_meta_bulk` no SDK Python, mesma tabela de casos em `tests/test_meta_bulk.py`.
 */

export type AdminMetaBulkClientOptions = {
	endpoint: string;
	accessKey?: string;
};

export type HookMode = 'preserve' | 'replace';

export type HookFieldName = 'scriptBeforeValidation' | 'validationScript' | 'scriptAfterSave' | 'validationData';

/** Operação declarativa de migração; o servidor recusa qualquer outra (`dropCollection`, por exemplo). */
export type MigrationOp =
	| {
			op: 'createIndex';
			document: string;
			keys: Record<string, 1 | -1 | string>;
			options?: {
				name?: string;
				unique?: boolean;
				sparse?: boolean;
				partialFilterExpression?: Record<string, unknown>;
			};
	  }
	| { op: 'dropIndex'; document: string; name: string }
	| { op: 'updateMany'; document: string; filter: Record<string, unknown>; set?: Record<string, unknown>; unset?: string[] }
	| { op: 'renameField'; document: string; from: string; to: string };

/**
 * Lista de operações, ou um script que roda no servidor como o `scriptAfterSave` (com `Models`, `console` e `moment`).
 * O servidor só roda script com token de admin; com `metaApply`, responde 403.
 */
export type MigrationStep = MigrationOp[] | { script: string };

export type MetaModuleMigration = {
	/** `NNNN-kebab`, por exemplo `0001-indice-por-nivel`. */
	id: string;
	up: MigrationStep;
	down?: MigrationStep;
};

export type MetaModule = {
	/** `^[a-z][a-z0-9-]*$`; `core` e `seed` são reservados. */
	name: string;
	/** semver `x.y.z`. */
	version: string;
	migrations?: MetaModuleMigration[];
};

/** Código do 409 de meta alterada no tenant desde a última aplicação do módulo; vem em `errors[n].code`. */
export const TENANT_CHANGED = 'TENANT_CHANGED';

/** Meta que o tenant alterou desde a última aplicação do módulo e que o lote mudaria. */
export type TenantChange = {
	_id: string;
	/** Chaves de topo alteradas no tenant que o lote sobrescreveria, em ordem. */
	keys: string[];
	/** A última aplicação do módulo, `<módulo>@<versão>`. */
	since: string;
};

export type ApplyMetaBulkOptions = {
	/** Módulo versionado do lote: o servidor registra a versão e roda as migrações pendentes (ou as `down`, num downgrade). */
	module?: MetaModule;
	/** Remove do banco todo metadado que não está em `items`. O servidor recusa junto com `dryRun` ou `namespacePatch`. */
	deleteRemoved?: boolean;
	/** Devolve `plan` e não grava nada. */
	dryRun?: boolean;
	/** `'preserve'` (padrão do servidor) mantém o hook que o item omite; `'replace'` o remove. */
	hookMode?: HookMode;
	/** Chaves de topo gravadas no `Namespace` na mesma transação, por exemplo a versão aplicada. */
	namespacePatch?: Record<string, unknown>;
	/** Com `module`: `_id` das metas alteradas no tenant que o lote pode sobrescrever (ver `plan.tenantChanged`). */
	overwrite?: string[];
};

export type ApplyMetaBulkPlan = {
	created: string[];
	updated: { _id: string; keys: string[] }[];
	unchanged: number;
	/** Por `_id`, os hooks gravados que o lote removeria. Só entradas não vazias. */
	hooksRemoved: Record<string, HookFieldName[]>;
	/**
	 * Só quando o `dryRun` recebe `namespacePatch`: as chaves do patch cujo valor difere do Namespace
	 * gravado, em ordem. `[]` quer dizer que o patch não muda nada. Um PAT não lê o Namespace; é assim
	 * que ele sabe se a escrita do Namespace é necessária.
	 */
	namespace?: { keys: string[] };
	/** Só quando o lote leva `module`: as metas alteradas no tenant desde a última aplicação, por `_id`. `[]` quando nenhuma. */
	tenantChanged?: TenantChange[];
};

export type ApplyMetaBulkModuleResult =
	/** Aplicação real. */
	| { name: string; version: string; previousVersion: string | null; migrations: { id: string; direction: 'up' | 'down' }[] }
	/** Com `dryRun`. */
	| { name: string; version: string; pending: string[]; undo: string[] };

export type ApplyMetaBulkData = {
	applied: number;
	created: number;
	updated: number;
	deleted: number;
	warnings: string[];
	/** Por `_id`, os hooks que o item omitiu e vieram do banco. Só entradas não vazias. */
	preservedHooks: Record<string, HookFieldName[]>;
	/** Só na resposta de um `dryRun`. */
	plan?: ApplyMetaBulkPlan;
	/** Só quando o lote levou `module`. */
	module?: ApplyMetaBulkModuleResult;
};

export type MetaBulkError = { message: string; code?: string } & Record<string, unknown>;

export type ApplyMetaBulkResult =
	| { success: true; data: ApplyMetaBulkData }
	/** `status` é `0` quando a requisição nem chegou a ter resposta (erro de rede). */
	| { success: false; status: number; errors: MetaBulkError[] };

/**
 * Normaliza o corpo de erro numa lista `[{message, code?}]`.
 *
 * A ordem é a mesma de `_meta_bulk_errors` no SDK Python: `errors` primeiro, depois `message` (o 413
 * do Fastify traz `error` **e** `message`, e o útil é o `message` com o `code`), depois `error`, depois
 * o texto cru, e por fim o status.
 */
export function toBulkErrors(status: number, text: string): MetaBulkError[] {
	let body: unknown = null;
	try {
		body = text ? JSON.parse(text) : null;
	} catch {
		body = null;
	}

	if (body != null && typeof body === 'object' && !Array.isArray(body)) {
		const record = body as Record<string, unknown>;
		if (Array.isArray(record.errors) && record.errors.length > 0) {
			return record.errors as MetaBulkError[];
		}
		if (typeof record.message === 'string' && record.message !== '') {
			return [{ message: record.message, ...(typeof record.code === 'string' && { code: record.code }) }];
		}
		if (typeof record.error === 'string' && record.error !== '') {
			return [{ message: record.error }];
		}
	}

	if (body == null && text.trim() !== '') {
		return [{ message: text.trim() }];
	}
	return [{ message: String(status) }];
}

/** POST /api/document — aplica um lote de metadados numa transação. Nunca lança. */
export async function applyMetaBulk(
	opts: AdminMetaBulkClientOptions,
	items: Record<string, unknown>[],
	options: ApplyMetaBulkOptions = {},
): Promise<ApplyMetaBulkResult> {
	const body = {
		items,
		...(options.deleteRemoved != null && { deleteRemoved: options.deleteRemoved }),
		...(options.dryRun != null && { dryRun: options.dryRun }),
		...(options.hookMode != null && { hookMode: options.hookMode }),
		...(options.namespacePatch != null && { namespacePatch: options.namespacePatch }),
		...(options.module != null && { module: options.module }),
		...(options.overwrite != null && { overwrite: options.overwrite }),
	};

	try {
		const res = await fetch(`${opts.endpoint}/api/document`, {
			method: 'POST',
			headers: { Authorization: opts.accessKey ?? '', 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		});
		const text = await res.text();
		if (res.status >= 400) {
			logger.error(`${res.status} ${res.statusText}`, { url: `${opts.endpoint}/api/document` });
			return { success: false, status: res.status, errors: toBulkErrors(res.status, text) };
		}
		return { success: true, data: JSON.parse(text) as ApplyMetaBulkData };
	} catch (err) {
		logger.error(err);
		return { success: false, status: 0, errors: [{ message: (err as Error).message }] };
	}
}
