import { isBrowser, isNode } from 'browser-or-node';
import crypto from 'crypto';
import fetch from 'isomorphic-fetch';
import Cookies from 'js-cookie';
import get from 'lodash/get';
import qs from 'qs';

import { errorFromResponseBody, errorItemsFromResponseBody, errorsReturned, KonectyErrorItem } from './errors';
import { UserGroupType } from './User';

import { PickFromPath, UnionToIntersection } from '@konecty/sdk/TypeUtils';
import logger from '../lib/logger';
import { deserializeDates, serializeDates } from '../utils/dateSerialization';
import getGeolocation from '../utils/getGeolocation';
import * as adminCredentialsDomain from './domains/adminCredentials';
import * as adminMcpAccessDomain from './domains/adminMcpAccess';
import * as adminMetaDomain from './domains/adminMeta';
import * as adminMetaBulkDomain from './domains/adminMetaBulk';
import * as adminServiceAccountsDomain from './domains/adminServiceAccounts';
import * as authDomain from './domains/auth';
import * as changeUserDomain from './domains/changeUser';
import * as checkAccessDomain from './domains/checkAccess';
import * as commentsDomain from './domains/comments';
import * as credentialsDomain from './domains/credentials';
import * as dreamReportDomain from './domains/dreamReport';
import * as exportDomain from './domains/export';
import * as fileDownloadDomain from './domains/fileDownload';
import * as graphDomain from './domains/graph';
import * as kpiDomain from './domains/kpi';
import * as notificationsDomain from './domains/notifications';
import * as mcpStatusDomain from './domains/mcpStatus';
import * as patDomain from './domains/pat';
import * as pivotDomain from './domains/pivot';
import * as pivotJobsDomain from './domains/pivotJobs';
import * as queryDomain from './domains/query';
import * as queueDomain from './domains/queue';
import * as streamDomain from './domains/stream';
import * as subscriptionsDomain from './domains/subscriptions';
import { KonectyDocument } from './Module';
import { User } from './User';
import { DocumentTranslation, List, Menu, ZipCodeEntry } from './types';
import { MetaAccess, UpdateAccessPayload } from './types/access';
import type { CrossModuleQuery } from './types/crossModuleQuery';
import type { Computed } from './types/derived';
import type { KpiConfig, KpiResult } from './types/query';

export interface KonectyClientOptions {
	credentialsFile?: string;
	endpoint?: string;
	accessKey?: string;
	fileManager?: {
		providerUrl?: string;
		origin?: string;
	};
}

export type KonectyFindParams = {
	filter: object;
	start?: number;
	limit?: number;
	sort?: Array<object>;
	fields?: Array<string | number | symbol>;
	/**
	 * `false` pede ao servidor para não contar o total (a resposta vem sem `total`),
	 * o que acelera listagens grandes quando o total não é necessário. `true` ou
	 * ausente mantém o comportamento padrão e não envia nada na query.
	 */
	getTotal?: boolean;
	/**
	 * Campos derivados (ADR-0025): `{ alias: { op, args } }`, calculados no servidor e
	 * devolvidos em todo registro; o alias vale em `filter` e `sort`. Vai na query
	 * string como JSON, igual a `filter`/`sort`. Ver `types/derived.ts`.
	 */
	computed?: Computed;
};

export type History = {
	_id: number;
	type: 'create' | 'update';
	createdAt: Date;
	createdBy: {
		group: UserGroupType;
		name: string;
		_id: string;
	};
	dataId: string;
	diffs: {
		[key: string]: {
			to: any;
		};
	};
};

export type KonectyFindResult<T = object> = {
	success: boolean;
	total?: number;
	data?: Array<T>;
	// `code` é opcional e aditivo: carrega o código legível por máquina da API
	// (ex.: SORT_ABOVE_MAX_PAGE_SIZE) até quem chama, sem quebrar quem lê só `message`.
	errors?: string[] | KonectyErrorItem[];
};

export type KonectyGetMetaResult<T> = {
	success: boolean;
	data?: T;
	errors?: string[] | { message: string }[];
};

export type KonectyLoginResult = {
	success: boolean;
	authId?: string;
	user?: UnionToIntersection<
		PickFromPath<User, 'access' | 'admin' | 'email' | 'group' | 'locale' | 'login' | 'name' | 'role' | '_id'>
	>;
	/** `true` com `Namespace.authCookieHttpOnly`: o servidor já gravou o cookie com `HttpOnly`, e nada no navegador deve gravar outro. */
	authCookieHttpOnly?: boolean;
	errors?: string[];
};

export type KonectyUserInfo = {
	logged: boolean;
	/** `true` com `Namespace.authCookieHttpOnly`: o servidor já gravou o cookie com `HttpOnly`, e nada no navegador deve gravar outro. */
	authCookieHttpOnly?: boolean;
	// `redirectURL` é a página para onde levar o usuário ao abrir a interface; `null`
	// quando a ficha não define uma (konecty/Konecty, `src/imports/auth/info/index.ts`).
	user?: User & {
		redirectURL?: string | null;
		// Só em sessão de suporte (`POST /api/auth/impersonate`): o admin que a emitiu e o
		// instante (ISO 8601) em que ela vence (konecty/Konecty, `src/imports/auth/info/index.ts`).
		impersonatedBy?: { _id: string; name?: string };
		impersonationExpiresAt?: string;
	};
	/**
	 * Com `logged: false`, diz que não deu para saber da sessão (servidor em falha, gateway, rede): ela pode seguir viva,
	 * então não apague cookie. Sem `errors`, não há sessão.
	 */
	errors?: string[] | KonectyErrorItem[];
};

export type KonectyNextOnQueueResult = {
	success: boolean;
	user?: {
		_id: string;
		user: UnionToIntersection<PickFromPath<User, '_id' | 'director' | 'group' | 'emails' | 'name' | 'code'>>;
		queue: {
			_id: string;
			name: string;
		};
		count: number;
		order: number;
		_user: Array<UnionToIntersection<PickFromPath<User, '_id' | 'group' | 'name'>>>;
		_createdAt: Date;
		_updatedAt: Date;
		_createdBy: Array<UnionToIntersection<PickFromPath<User, '_id' | 'group' | 'name'>>>;
		_updatedBy: Array<UnionToIntersection<PickFromPath<User, '_id' | 'group' | 'name'>>>;
	};
	errors?: queueDomain.NextOnQueueResponse['errors'];
};
export type KonectyUpdateOptions = { checkUpdatedAt?: boolean };

export class KonectyClient {
	static defaults: KonectyClientOptions = {};
	#options: KonectyClientOptions;

	constructor(options?: KonectyClientOptions) {
		this.#options = Object.assign({}, KonectyClient.defaults, options);

		if (isNode && this.#options.credentialsFile != null) {
		}
	}

	get options() {
		return this.#options;
	}

	// #region CRUD
	async find<T = KonectyDocument>(module: string, options: KonectyFindParams): Promise<KonectyFindResult<T & KonectyDocument>> {
		try {
			const params = new URLSearchParams();
			Object.keys(options).forEach(key => {
				if (key === 'getTotal') {
					return;
				}
				if (key === 'fields') {
					params.set(key, (options.fields ?? []).map(String).join(','));
				} else {
					params.set(key, JSON.stringify(serializeDates(get(options, key))));
				}
			});
			// Só o desligamento explícito vai para a rede: quem não usa a opção (ou passa
			// `true`) continua montando a mesma URL de antes, byte a byte.
			if (options.getTotal === false) {
				params.set('getTotal', 'false');
			}
			const result = await fetch(`${this.#options.endpoint}/rest/data/${module}/find?${params.toString()}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});
			if (result.status >= 400) {
				// O corpo traz `errors[0].code`; descartá-lo fazia um 400 por sort acima do
				// teto chegar como "400 - Bad Request", sem código e sem a instrução de
				// como corrigir a chamada. `Client` não lança — devolve o resultado de erro.
				return { success: false, errors: errorItemsFromResponseBody(result.status, result.statusText, await result.text()) };
			}

			const body = await result.json();

			return deserializeDates(body) as KonectyFindResult<T & KonectyDocument>;
		} catch (err) {
			logger.error(err);

			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async create<T = KonectyDocument>(module: string, data: object): Promise<KonectyFindResult<T & KonectyDocument>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/data/${module}`, {
				method: 'POST',
				headers: {
					Authorization: this.#options.accessKey ?? '',
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(serializeDates(data)),
			});
			if (result.status >= 400) {
				throw errorFromResponseBody(result.status, result.statusText, await result.text());
			}

			const body = await result.json();

			return deserializeDates(body) as KonectyFindResult<T & KonectyDocument>;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: errorsReturned(err),
			};
		}
	}

	/**
	 * Por padrão a última gravação vence, mesmo com `_updatedAt` antigo. Com `checkUpdatedAt: true`, se algum registro
	 * mudou depois do `_updatedAt` enviado, nada é gravado e `errors` traz `code: CONFLICT` e o `recordId` de cada um.
	 * Servidor sem `data.update.checkUpdatedAt` em `GET /rest/features` ignora a opção.
	 */
	async update<T = KonectyDocument>(
		module: string,
		data: object,
		ids: object[],
		options: KonectyUpdateOptions = {},
	): Promise<KonectyFindResult<T & KonectyDocument>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/data/${module}`, {
				method: 'PUT',
				headers: {
					Authorization: this.#options.accessKey ?? '',
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(serializeDates({ ids, data, ...(options.checkUpdatedAt && { checkUpdatedAt: true }) })),
			});
			if (result.status >= 400) {
				throw errorFromResponseBody(result.status, result.statusText, await result.text());
			}

			const body = await result.json();

			return deserializeDates(body) as KonectyFindResult<T & KonectyDocument>;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: errorsReturned(err),
			};
		}
	}

	async delete(module: string, ids: object[]): Promise<KonectyFindResult> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/data/${module}`, {
				method: 'DELETE',
				headers: {
					Authorization: this.#options.accessKey ?? '',
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(serializeDates({ ids })),
			});
			if (result.status >= 400) {
				throw errorFromResponseBody(result.status, result.statusText, await result.text());
			}

			const body = await result.json();

			return deserializeDates(body) as KonectyFindResult;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: errorsReturned(err),
			};
		}
	}

	// #endregion

	async findStream<T = KonectyDocument>(
		module: string,
		options: KonectyFindParams,
		includeTotal?: boolean,
	): Promise<{ stream: AsyncGenerator<T & KonectyDocument>; total?: number }> {
		return streamDomain.findStream(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			options as streamDomain.StreamFindParams,
			includeTotal,
		) as Promise<{ stream: AsyncGenerator<T & KonectyDocument>; total?: number }>;
	}

	async streamCount(
		module: string,
		params: Pick<KonectyFindParams, 'filter'> & {
			displayName?: string;
			displayType?: string;
			sort?: Array<object>;
			withDetailFields?: boolean;
		},
	): Promise<{ success: boolean; total: number }> {
		return streamDomain.streamCount(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			params,
		);
	}

	async downloadFile(
		document: string,
		recordCode: string,
		fieldName: string,
		fileName: string,
	): Promise<ArrayBuffer> {
		return fileDownloadDomain.downloadFile(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			document,
			recordCode,
			fieldName,
			fileName,
		);
	}

	async downloadImage(
		document: string,
		recordId: string,
		fieldName: string,
		fileName: string,
		style?: 'full' | 'thumb' | 'wm',
	): Promise<ArrayBuffer> {
		return fileDownloadDomain.downloadImage(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			document,
			recordId,
			fieldName,
			fileName,
			style,
		);
	}

	async getKpi(module: string, kpiConfig: KpiConfig, params?: Partial<KonectyFindParams>): Promise<KpiResult> {
		return kpiDomain.getKpi(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			kpiConfig,
			params as Partial<streamDomain.StreamFindParams>,
		);
	}

	async exportList(
		module: string,
		listName: string,
		format: 'csv' | 'xlsx' | 'json',
		options?: KonectyFindParams,
	): Promise<ArrayBuffer> {
		return exportDomain.exportList(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			listName,
			format,
			options as Partial<streamDomain.StreamFindParams>,
		);
	}

	async getComments<T = unknown>(document: string, dataId: string): Promise<T> {
		return commentsDomain.getComments(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			document,
			dataId,
		);
	}

	async createComment<T = unknown>(
		document: string,
		dataId: string,
		text: string,
		parentId?: string,
	): Promise<T> {
		return commentsDomain.createComment(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			document,
			dataId,
			text,
			parentId,
		);
	}

	async updateComment<T = unknown>(
		document: string,
		dataId: string,
		commentId: string,
		text: string,
	): Promise<T> {
		return commentsDomain.updateComment(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			document,
			dataId,
			commentId,
			text,
		);
	}

	async deleteComment<T = unknown>(
		document: string,
		dataId: string,
		commentId: string,
	): Promise<T> {
		return commentsDomain.deleteComment(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			document,
			dataId,
			commentId,
		);
	}

	async searchCommentUsers<T = unknown>(
		document: string,
		dataId: string,
		query: string,
	): Promise<T> {
		return commentsDomain.searchCommentUsers(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			document,
			dataId,
			query,
		);
	}

	async searchComments<T = unknown>(
		document: string,
		dataId: string,
		params?: commentsDomain.SearchCommentsParams,
	): Promise<T> {
		return commentsDomain.searchComments(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			document,
			dataId,
			params,
		);
	}

	async getSubscriptionStatus<T = unknown>(module: string, dataId: string): Promise<T> {
		return subscriptionsDomain.getSubscriptionStatus(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			dataId,
		);
	}

	async subscribe<T = unknown>(module: string, dataId: string): Promise<T> {
		return subscriptionsDomain.subscribe(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			dataId,
		);
	}

	async unsubscribe<T = unknown>(module: string, dataId: string): Promise<T> {
		return subscriptionsDomain.unsubscribe(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			dataId,
		);
	}

	async listNotifications<T = unknown>(params?: {
		read?: boolean;
		page?: number;
		limit?: number;
	}): Promise<T> {
		return notificationsDomain.listNotifications(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			params,
		);
	}

	async getUnreadNotificationCount<T = unknown>(): Promise<T> {
		return notificationsDomain.getUnreadNotificationCount({
			endpoint: this.#options.endpoint!,
			accessKey: this.#options.accessKey,
		});
	}

	async markNotificationRead<T = unknown>(notificationId: string): Promise<T> {
		return notificationsDomain.markNotificationRead(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			notificationId,
		);
	}

	async markAllNotificationsRead<T = unknown>(): Promise<T> {
		return notificationsDomain.markAllNotificationsRead({
			endpoint: this.#options.endpoint!,
			accessKey: this.#options.accessKey,
		});
	}

	async changeUserAdd<T = unknown>(
		module: string,
		ids: unknown[],
		data?: unknown,
	): Promise<T> {
		return changeUserDomain.changeUserAdd(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			ids,
			data,
		);
	}

	async changeUserRemove<T = unknown>(
		module: string,
		ids: unknown[],
		data?: unknown,
	): Promise<T> {
		return changeUserDomain.changeUserRemove(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			ids,
			data,
		);
	}

	async changeUserDefine<T = unknown>(
		module: string,
		ids: unknown[],
		data?: unknown,
	): Promise<T> {
		return changeUserDomain.changeUserDefine(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			ids,
			data,
		);
	}

	async changeUserReplace<T = unknown>(
		module: string,
		ids: unknown[],
		data: { from?: string; to?: string },
	): Promise<T> {
		return changeUserDomain.changeUserReplace(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			ids,
			data,
		);
	}

	async changeUserCountInactive<T = unknown>(module: string, ids: unknown[]): Promise<T> {
		return changeUserDomain.changeUserCountInactive(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			ids,
		);
	}

	async changeUserRemoveInactive<T = unknown>(module: string, ids: unknown[]): Promise<T> {
		return changeUserDomain.changeUserRemoveInactive(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			ids,
		);
	}

	async changeUserSetQueue<T = unknown>(
		module: string,
		ids: unknown[],
		data?: unknown,
	): Promise<T> {
		return changeUserDomain.changeUserSetQueue(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			ids,
			data,
		);
	}

	async executeQueryJson<T = object>(
		body: CrossModuleQuery,
	): Promise<{ stream: AsyncGenerator<T>; total?: number }> {
		return queryDomain.executeQueryJson(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			body,
		);
	}

	async executeQuerySql<T = object>(
		sql: string,
		options?: { includeTotal?: boolean; includeMeta?: boolean },
	): Promise<{ stream: AsyncGenerator<T>; total?: number }> {
		return queryDomain.executeQuerySql(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			sql,
			options,
		);
	}

	async listSavedQueries<T = unknown>(): Promise<T> {
		return queryDomain.listSavedQueries({
			endpoint: this.#options.endpoint!,
			accessKey: this.#options.accessKey,
		});
	}

	async getSavedQuery<T = unknown>(id: string): Promise<T> {
		return queryDomain.getSavedQuery(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			id,
		);
	}

	async createSavedQuery<T = unknown>(payload: {
		name: string;
		description?: string;
		query: Record<string, unknown>;
	}): Promise<T> {
		return queryDomain.createSavedQuery(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			payload,
		);
	}

	async updateSavedQuery<T = unknown>(
		id: string,
		payload: { name?: string; description?: string; query?: Record<string, unknown> },
	): Promise<T> {
		return queryDomain.updateSavedQuery(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			id,
			payload,
		);
	}

	async deleteSavedQuery<T = unknown>(id: string): Promise<T> {
		return queryDomain.deleteSavedQuery(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			id,
		);
	}

	async shareSavedQuery<T = unknown>(id: string, payload: Record<string, unknown>): Promise<T> {
		return queryDomain.shareSavedQuery(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			id,
			payload,
		);
	}

	async getGraph(
		module: string,
		graphConfig: import('./types/graph').GraphConfig,
		params?: Partial<KonectyFindParams>,
	): Promise<string> {
		return graphDomain.getGraph(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			graphConfig,
			params as Partial<streamDomain.StreamFindParams>,
		);
	}

	async getPivot<T = unknown>(
		module: string,
		pivotConfig: import('./types/pivot').PivotConfig,
		params?: Partial<KonectyFindParams>,
	): Promise<T> {
		return pivotDomain.getPivot(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			module,
			pivotConfig,
			params as Partial<streamDomain.StreamFindParams>,
		);
	}

	#pivotJobsOpts() {
		return { endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey };
	}

	async createPivotJob(params: import('./types/pivot').CreatePivotJobParams): Promise<import('./types/pivot').PivotJob> {
		return pivotJobsDomain.createPivotJob(this.#pivotJobsOpts(), params);
	}

	async getPivotJob(id: string): Promise<import('./types/pivot').PivotJob> {
		return pivotJobsDomain.getPivotJob(this.#pivotJobsOpts(), id);
	}

	async listPivotJobs(): Promise<Array<import('./types/pivot').PivotJob>> {
		return pivotJobsDomain.listPivotJobs(this.#pivotJobsOpts());
	}

	async getPivotJobResult<T = unknown>(id: string): Promise<import('./types/pivot').PivotJobResult<T>> {
		return pivotJobsDomain.getPivotJobResult<T>(this.#pivotJobsOpts(), id);
	}

	async cancelPivotJob(id: string): Promise<import('./types/pivot').PivotJob> {
		return pivotJobsDomain.cancelPivotJob(this.#pivotJobsOpts(), id);
	}

	async runPivotJob<T = unknown>(
		params: import('./types/pivot').CreatePivotJobParams,
		options?: import('./types/pivot').RunPivotJobOptions,
	): Promise<{ job: import('./types/pivot').PivotJob; result: import('./types/pivot').PivotJobResult<T> }> {
		return pivotJobsDomain.runPivotJob<T>(this.#pivotJobsOpts(), params, options);
	}

	/** Desfaz um item do relatório do dream; só o dono do relatório. Ver `domains/dreamReport.ts`. */
	async undoDreamItem(activityId: string, itemId: string): Promise<dreamReportDomain.UndoDreamItemResult> {
		return dreamReportDomain.undoDreamItem(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			activityId,
			itemId,
		);
	}

	async getHistory(module: string, _id: string): Promise<KonectyFindResult<History>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/data/${module}/${_id}/history`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});

			if (result.status >= 400) {
				// Mesmo tratamento de `find`: o `code` do corpo (FORBIDDEN, NOT_FOUND) chega a quem chama.
				return { success: false, errors: errorItemsFromResponseBody(result.status, result.statusText, await result.text()) };
			}

			const body = await result.json();

			const deserializedDates = deserializeDates(body) as KonectyFindResult<History>;

			// O backend nega o histórico com HTTP 200 e `success: false` (FORBIDDEN; NOT_FOUND com
			// o registro fora do readFilter). Montar o sucesso sem olhar `success` virava lista vazia.
			if (deserializedDates.success === false) {
				return { success: false, errors: deserializedDates.errors };
			}

			return {
				success: true,
				data: deserializedDates.data,
				total: deserializedDates.data?.length ?? 0,
			};
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async login(
		user: string,
		password: string,
		extraData?: {
			geolocation?: { longitude: number; latitude: number };
			resolution?: { width: number; height: number };
			source?: string;
			disableSetCookie?: boolean;
		},
	): Promise<KonectyLoginResult> {
		try {
			if (isBrowser && extraData?.geolocation == null) {
				const geo = await getGeolocation();
				extraData = Object.assign({}, extraData ?? {}, { geolocation: geo });
			}

			const loginPayload = Object.assign(
				{
					user,

					password: crypto.createHash('md5').update(password).digest('hex'),
					password_SHA256: crypto.createHash('sha256').update(password).digest('hex'),
				},
				extraData ?? {},
			);
			const result = await fetch(`${this.#options.endpoint}/rest/auth/login`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
				},
				body: qs.stringify(loginPayload),
			});
			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = (await result.json()) as KonectyLoginResult;

			if (body.success) {
				this.#options.accessKey = body.authId;

				if (isBrowser && extraData?.disableSetCookie !== true && body.authCookieHttpOnly !== true) {
					Cookies.set('_authTokenId', body.authId as string);
				}
			}

			return body;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	/**
	 * Builds the absolute URL of the Konecty-hosted Google login start endpoint.
	 * Pure: no network request is made — send the browser to the returned URL.
	 */
	getGoogleLoginUrl(params: authDomain.GoogleLoginUrlParams): string {
		return authDomain.getGoogleLoginUrl({ endpoint: this.#options.endpoint! }, params);
	}

	/**
	 * Exchanges the single-use code from the app callback for a session and adopts
	 * the returned `authId` on this client. On failure the authentication state is
	 * left untouched and the error from the server is thrown.
	 */
	async exchangeGoogleCode(code: string, extraData?: authDomain.GoogleSessionExtraData): Promise<authDomain.GoogleSession> {
		const session = await authDomain.exchangeGoogleCode(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			code,
			extraData,
		);

		this.#options.accessKey = session.authId;

		if (isBrowser && session.authCookieHttpOnly !== true) {
			Cookies.set('_authTokenId', session.authId);
		}

		return session;
	}

	async getLoginOptions(): Promise<authDomain.LoginOptions> {
		return authDomain.getLoginOptions({
			endpoint: this.#options.endpoint!,
			accessKey: this.#options.accessKey,
		});
	}

	/**
	 * POST /api/auth/impersonate — issues a support session (1 h) for another user,
	 * by `{ userId }` or `{ code }`. The calling client must hold an admin first-party
	 * session. The returned `authId` is NOT adopted by this client: the admin session
	 * stays intact. Throws `KonectyImpersonateError` (with `code`) on any failure.
	 */
	async impersonate(target: authDomain.ImpersonateTarget): Promise<authDomain.ImpersonateSession> {
		return authDomain.impersonate({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, target);
	}

	/**
	 * POST /rest/auth/pat — creates a Personal Access Token for the caller's
	 * own account (self-service, `auth.createPat` in `docs/features.json`).
	 */
	async createPat(name: string, expiresAt?: string): Promise<patDomain.CreatePatResult> {
		return patDomain.createPat(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			{ name, expiresAt },
		);
	}

	/**
	 * GET /rest/auth/pat — lists the caller's own Personal Access Tokens
	 * (self-service, `auth.listPats` in `docs/features.json`).
	 */
	async listPats(): Promise<patDomain.ListPatsResult> {
		return patDomain.listPats({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey });
	}

	/**
	 * DELETE /rest/auth/pat/:id — revokes one of the caller's own Personal
	 * Access Tokens (self-service, `auth.revokePat` in `docs/features.json`).
	 */
	async revokePat(id: string): Promise<patDomain.RevokePatResult> {
		return patDomain.revokePat({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, id);
	}

	/**
	 * PUT /rest/data/:document/:id/credential/:field — stores the connector credential of a
	 * record (`data.credential.set` in `docs/features.json`). Answers only the presence.
	 */
	async setCredential(
		document: string,
		recordId: string,
		field: string,
		input: credentialsDomain.CredentialInput,
	): Promise<credentialsDomain.SetCredentialResult> {
		return credentialsDomain.setCredential({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, document, recordId, field, input);
	}

	/**
	 * DELETE /rest/data/:document/:id/credential/:field — removes the connector credential
	 * (`data.credential.remove` in `docs/features.json`).
	 */
	async removeCredential(document: string, recordId: string, field: string): Promise<credentialsDomain.RemoveCredentialResult> {
		return credentialsDomain.removeCredential({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, document, recordId, field);
	}

	/**
	 * POST /rest/data/:document/:id/credential/:field/request — Konecty calls the provider with
	 * the record's credential and answers the provider response, redacted
	 * (`data.credential.request` in `docs/features.json`).
	 */
	async requestWithCredential(
		document: string,
		recordId: string,
		field: string,
		providerRequest: credentialsDomain.CredentialRequest,
	): Promise<credentialsDomain.RequestWithCredentialResult> {
		return credentialsDomain.requestWithCredential({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, document, recordId, field, providerRequest);
	}

	/**
	 * POST /rest/credentials/rekey — re-encrypts every credential with the current server key
	 * (`data.credential.rekey` in `docs/features.json`). Requires an admin.
	 */
	async rekeyCredentials(): Promise<credentialsDomain.RekeyCredentialsResult> {
		return credentialsDomain.rekeyCredentials({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey });
	}

	/**
	 * GET /rest/auth/mcp/status — the caller's MCP access level and the agents
	 * connected through OAuth (self-service, `auth.getMcpStatus` in `docs/features.json`).
	 */
	async getMcpStatus(): Promise<mcpStatusDomain.GetMcpStatusResult> {
		return mcpStatusDomain.getMcpStatus({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey });
	}

	/**
	 * DELETE /rest/auth/mcp/connections/:id — disconnects one of the caller's
	 * agents (self-service, `auth.revokeMcpConnection` in `docs/features.json`).
	 */
	async revokeMcpConnection(id: string): Promise<mcpStatusDomain.RevokeMcpConnectionResult> {
		return mcpStatusDomain.revokeMcpConnection({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, id);
	}

	/**
	 * POST /api/access/check — pergunta se outra pessoa pode ler e alterar um registro (`access.check` em
	 * `docs/features.json`). Exige o PAT de uma service account com a capacidade `checkAccess`. Para autorizar uma ação,
	 * exija `canRead` e `canUpdate` e mande os `fields` dela. Par do `check_access` no SDK Python.
	 */
	async checkAccess(question: checkAccessDomain.CheckAccessQuestion): Promise<checkAccessDomain.CheckAccessResult> {
		return checkAccessDomain.checkAccess({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, question);
	}

	/**
	 * GET /api/admin/pats — lists every Personal Access Token and legacy
	 * perpetual token across the namespace (`admin.listAllPats` in
	 * `docs/features.json`). Requires an admin session.
	 */
	async listAllPats(): Promise<adminCredentialsDomain.ListAllPatsResult> {
		return adminCredentialsDomain.listAllPats({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey });
	}

	/**
	 * DELETE /api/admin/pats/:userId/:patId — revokes a Personal Access Token
	 * belonging to any user (`admin.revokeUserPat` in `docs/features.json`).
	 * Named `revokeUserPat` here — not `revokePat` — because that flat name
	 * is already taken by the self-service method above, and the two act on
	 * different resources (`userId` + `patId` here vs. a caller-scoped `id`).
	 * Matches the Python SDK's `revoke_user_pat`. Requires an admin session.
	 */
	async revokeUserPat(userId: string, patId: string): Promise<adminCredentialsDomain.AdminRevokeResult> {
		return adminCredentialsDomain.revokePat({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, userId, patId);
	}

	/**
	 * DELETE /api/admin/legacy-tokens/:userId/:fingerprint — revokes a legacy
	 * perpetual token by the fingerprint returned from `listAllPats`
	 * (`admin.revokeLegacyToken` in `docs/features.json`). Requires an admin
	 * session.
	 */
	async revokeLegacyToken(userId: string, fingerprint: string): Promise<adminCredentialsDomain.AdminRevokeResult> {
		return adminCredentialsDomain.revokeLegacyToken({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, userId, fingerprint);
	}

	/**
	 * GET /api/admin/mcp-access — the roles allowed to reach the MCP, split
	 * into read and write (`admin.getMcpAccess` in `docs/features.json`).
	 * Requires an admin session. Matches the Python SDK's `get_mcp_access`.
	 */
	async getMcpAccess(): Promise<adminMcpAccessDomain.GetMcpAccessResult> {
		return adminMcpAccessDomain.getMcpAccess({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey });
	}

	/**
	 * PUT /api/admin/mcp-access — replaces both role lists
	 * (`admin.updateMcpAccess` in `docs/features.json`). Requires an admin
	 * session. Matches the Python SDK's `update_mcp_access`.
	 */
	async updateMcpAccess(body: adminMcpAccessDomain.UpdateMcpAccessBody): Promise<adminMcpAccessDomain.UpdateMcpAccessResult> {
		return adminMcpAccessDomain.updateMcpAccess({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, body);
	}

	/**
	 * POST /api/admin/service-accounts — creates a service account with a
	 * sovereign access map (`admin.createServiceAccount` in
	 * `docs/features.json`). Requires an admin session.
	 */
	async createServiceAccount(
		name: string,
		username: string,
		accessMap?: Record<string, adminServiceAccountsDomain.AccessGrant>,
		options: { capabilities?: adminServiceAccountsDomain.ServiceAccountCapability[]; group?: { _id: string } } = {},
	): Promise<adminServiceAccountsDomain.CreateServiceAccountResult> {
		return adminServiceAccountsDomain.createServiceAccount(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			{ name, username, accessMap, capabilities: options.capabilities, group: options.group },
		);
	}

	/**
	 * POST /api/document — aplica um lote de metadados numa transação
	 * (`admin.applyMetaBulk` em `docs/features.json`). Admin, ou service account criada com
	 * `capabilities: ['metaApply']`. `dryRun: true` devolve `data.plan` sem gravar. Nunca lança:
	 * erro volta como `{success: false, status, errors}`. Par do `apply_meta_bulk` no SDK Python.
	 */
	async applyMetaBulk(
		items: Record<string, unknown>[],
		options?: adminMetaBulkDomain.ApplyMetaBulkOptions,
	): Promise<adminMetaBulkDomain.ApplyMetaBulkResult> {
		return adminMetaBulkDomain.applyMetaBulk({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, items, options);
	}

	/**
	 * GET /api/admin/meta — os documentos de metadado do namespace
	 * (`admin.listMetaDocuments` em `docs/features.json`). Exige sessão de admin.
	 */
	async listMetaDocuments(): Promise<adminMetaDomain.ListMetaDocumentsResult> {
		return adminMetaDomain.listMetaDocuments({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey });
	}

	/**
	 * GET /api/admin/meta/:document — o metadado de um documento
	 * (`admin.readMeta` em `docs/features.json`). Exige sessão de admin.
	 */
	async readMeta(document: string): Promise<adminMetaDomain.ReadMetaResult> {
		return adminMetaDomain.readMeta({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, document);
	}

	/**
	 * PUT /api/admin/meta/:document/:type — grava o metadado singleton de um tipo
	 * (`admin.upsertMeta` em `docs/features.json`). Escrita idêntica ao atual não versiona.
	 *
	 * Campo de hook que o `body` omite é **preservado** do metadado já gravado e volta nomeado em
	 * `data.preservedHooks`; para remover um hook, envie `null` naquele campo.
	 *
	 * Com `options.expectedVersion` (a `version` de `readMeta`), nada é gravado se o metadado mudou depois dela: a
	 * resposta traz `code: 'CONFLICT'` e o `recordId`. Sem ela, a última gravação vence.
	 */
	async upsertMeta(
		document: string,
		type: string,
		body: Record<string, unknown>,
		options?: adminMetaDomain.UpsertMetaOptions,
	): Promise<adminMetaDomain.UpsertMetaCallResult> {
		return adminMetaDomain.upsertMeta({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, document, type, body, options);
	}

	/**
	 * DELETE /api/admin/meta/:document/:type — remove e versiona a remoção
	 * (`admin.deleteMeta` em `docs/features.json`). O Namespace não é deletável.
	 */
	async deleteMeta(document: string, type: string): Promise<adminMetaDomain.DeleteMetaCallResult> {
		return adminMetaDomain.deleteMeta({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, document, type);
	}

	/**
	 * GET /api/admin/meta/:metaId/history — versões, mais recentes primeiro
	 * (`admin.listMetaHistory` em `docs/features.json`). Meta sem histórico devolve lista vazia.
	 */
	async listMetaHistory(metaId: string, options?: adminMetaDomain.ListHistoryOptions): Promise<adminMetaDomain.ListMetaHistoryResult> {
		return adminMetaDomain.listMetaHistory({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, metaId, options);
	}

	/**
	 * POST /api/admin/meta/:metaId/rollback — restaura o conteúdo de uma versão anterior
	 * (`admin.rollbackMeta` em `docs/features.json`). Forward-only: cria versão nova.
	 */
	async rollbackMeta(metaId: string, version: number): Promise<adminMetaDomain.RollbackMetaResult> {
		return adminMetaDomain.rollbackMeta({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, metaId, version);
	}

	/**
	 * GET /api/admin/service-accounts — lists every service account and its
	 * Personal Access Tokens (`admin.listServiceAccounts` in
	 * `docs/features.json`). Requires an admin session.
	 */
	async listServiceAccounts(): Promise<adminServiceAccountsDomain.ListServiceAccountsResult> {
		return adminServiceAccountsDomain.listServiceAccounts({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey });
	}

	/**
	 * PUT /api/admin/service-accounts/:id/access — replaces a service
	 * account's whole access map (`admin.updateServiceAccountAccess` in
	 * `docs/features.json`). Requires an admin session.
	 */
	async updateServiceAccountAccess(
		id: string,
		accessMap: Record<string, adminServiceAccountsDomain.AccessGrant>,
	): Promise<adminServiceAccountsDomain.UpdateServiceAccountAccessResult> {
		return adminServiceAccountsDomain.updateServiceAccountAccess(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			id,
			{ accessMap },
		);
	}

	/**
	 * POST /api/admin/service-accounts/:id/pats — mints a Personal Access
	 * Token for a service account on the admin's behalf
	 * (`admin.createServiceAccountPat` in `docs/features.json`). Requires an
	 * admin session.
	 */
	async createServiceAccountPat(
		id: string,
		name: string,
		expiresAt?: string,
	): Promise<adminServiceAccountsDomain.CreateServiceAccountPatResult> {
		return adminServiceAccountsDomain.createServiceAccountPat(
			{ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey },
			id,
			{ name, expiresAt },
		);
	}

	async logout(): Promise<boolean> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/auth/logout`, {
				method: 'GET',
				credentials: 'include',
			});
			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = (await result.json()) as KonectyLoginResult;

			if (body.success) {
				if (isBrowser) {
					Cookies.remove('_authTokenId');
				}
				return true;
			}

			return false;
		} catch (err) {
			logger.error(err);
			return false;
		}
	}

	async getMenu(menu = 'main'): Promise<KonectyFindResult<Menu>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/api/menu/${menu}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});
			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return {
				success: true,
				data: deserializeDates(body),
			} as KonectyFindResult<Menu>;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async getListView(module: string, id = 'Default'): Promise<KonectyGetMetaResult<List>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/api/list-view/${module}/${id}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});

			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return {
				success: true,
				data: deserializeDates(body),
			} as KonectyGetMetaResult<List>;
		} catch (err) {
			logger.error(err);

			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async getDocumentNew(name: string): Promise<KonectyGetMetaResult<DocumentTranslation>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/api/document/${name}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});

			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return {
				success: true,
				data: deserializeDates(body),
			} as KonectyGetMetaResult<DocumentTranslation>;
		} catch (err) {
			logger.error(err);

			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async getForm(module: string, id = 'Default'): Promise<KonectyGetMetaResult<any>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/api/form/${module}/${id}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});

			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return {
				success: true,
				data: deserializeDates(body),
			};
		} catch (err) {
			logger.error(err);

			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async getMetasByDocument(document: string): Promise<KonectyGetMetaResult<any[]>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/api/metas/${document}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});

			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return {
				success: true,
				data: deserializeDates(body) as any[],
			};
		} catch (err) {
			logger.error(err);

			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async info(token?: string, disableSetCookie?: boolean): Promise<KonectyUserInfo> {
		try {
			const userToken = this.#getToken(token);

			// Sem token E fora do browser não há sessão possível: no Node o cookie
			// não existe, então perguntar ao servidor é uma requisição garantidamente
			// inútil. No browser é o oposto — o `_authTokenId` pode ser `HttpOnly`,
			// invisível para o JS e ainda assim enviado pelo navegador em toda
			// requisição de mesma origem. Quem sabe se há sessão é o servidor.
			if (userToken == null && !isBrowser) {
				return { logged: false };
			}

			const result = await fetch(`${this.#options.endpoint}/rest/auth/info`, {
				method: 'GET',
				headers: {
					Authorization: userToken ?? '',
				},
			});

			if (result.status === 401) {
				return { logged: false };
			}

			// Qualquer outro erro não diz nada sobre a sessão, que pode seguir viva: `errors` avisa (konecty/Konecty#6715).
			if (result.status >= 400) {
				return { logged: false, errors: errorItemsFromResponseBody(result.status, result.statusText, await result.text()) };
			}

			const body = (await result.json()) as KonectyUserInfo;

			// `userToken == null` é a sessão autenticada por cookie: não há token em
			// mãos para adotar como `accessKey` nem para regravar no cookie — e não
			// precisa haver, o navegador continua enviando o que já tem.
			if (body.logged && userToken != null) {
				this.#options.accessKey = userToken;

				if (isBrowser && disableSetCookie !== true && body.authCookieHttpOnly !== true) {
					Cookies.set('_authTokenId', userToken);
				}
			}

			return body;
		} catch (err) {
			logger.error(err);
			return {
				logged: false,
				errors: [(err as Error).message],
			};
		}
	}

	async lookup<T>(module: string, field: string, search: string, options?: KonectyFindParams): Promise<KonectyFindResult<T>> {
		try {
			const params = new URLSearchParams();
			params.set('search', search);
			params.set('page', '1');
			params.set('start', '0');
			params.set('limit', '100');

			if (options != null) {
				Object.keys(options).forEach(key => {
					params.set(key, JSON.stringify(serializeDates(get(options, key))));
				});
			}

			const result = await fetch(`${this.#options.endpoint}/rest/data/${module}/lookup/${field}?${params.toString()}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});
			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return deserializeDates(body) as KonectyFindResult<T>;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	/**
	 * Token explícito, senão o cookie legível por JS. Devolver `undefined` no
	 * browser é resultado esperado, não erro: sob `HttpOnly` o cookie existe e é
	 * enviado pelo navegador, apenas não é legível daqui. Quem chama trata a
	 * ausência pedindo ao servidor — nunca desistindo da requisição.
	 */
	#getToken(token?: string): string | null | undefined {
		if (token != null) {
			return token;
		}
		if (isBrowser) {
			return Cookies.get('_authTokenId');
		}
	}

	async getDocuments(): Promise<KonectyFindResult> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/menu/documents`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});
			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return {
				success: true,
				data: deserializeDates(body),
			} as KonectyFindResult;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async getDocument(name: string): Promise<KonectyFindResult> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/menu/documents/${name}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});
			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return {
				success: true,
				data: deserializeDates(body),
			} as KonectyFindResult;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	/**
	 * Próximo corretor da roleta (GET /rest/data/Queue/queue/next/:queueId). Chamadas simultâneas
	 * recebem giros distintos. Ninguém passa nos filtros: `success: false` com
	 * `errors[0].code === 'QUEUE_NO_ELIGIBLE_USER'`.
	 */
	async getNextOnQueue(queueId: string, options?: queueDomain.NextOnQueueOptions): Promise<KonectyNextOnQueueResult> {
		const result = await queueDomain.getNextOnQueue({ endpoint: this.#options.endpoint!, accessKey: this.#options.accessKey }, queueId, options);
		if (result.success !== true) {
			return { success: false, errors: result.errors };
		}
		return deserializeDates(result) as KonectyNextOnQueueResult;
	}

	async getAddressByZipCode(zipCode: string): Promise<KonectyFindResult<ZipCodeEntry>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/dne/cep/${zipCode}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});
			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return {
				success: true,
				data: deserializeDates(body),
			} as KonectyFindResult<ZipCodeEntry>;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async getAccesses(document: string): Promise<KonectyFindResult<MetaAccess>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/access/${document}`, {
				method: 'GET',
				headers: {
					Authorization: this.#options.accessKey ?? '',
				},
			});
			if (result.status >= 400) {
				throw new Error(`${result.status} - ${result.statusText}`);
			}

			const body = await result.json();

			return deserializeDates(body) as KonectyFindResult<MetaAccess>;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: [(err as Error).message],
			};
		}
	}

	async getAccess(document: string, accessName: string): Promise<KonectyGetMetaResult<MetaAccess>> {
		const allAccesses = await this.getAccesses(document);
		if (allAccesses.success) {
			const access = allAccesses.data?.find(a => a.name === accessName);

			return { success: access != null, data: access, errors: access == null ? ['Access not found'] : undefined };
		}

		return allAccesses as KonectyGetMetaResult<MetaAccess>;
	}

	async updateAccess(
		document: string,
		accessName: string,
		payload: UpdateAccessPayload,
	): Promise<KonectyGetMetaResult<MetaAccess>> {
		try {
			const result = await fetch(`${this.#options.endpoint}/rest/access/${document}/${accessName}`, {
				method: 'PUT',
				headers: {
					Authorization: this.#options.accessKey ?? '',
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(serializeDates(payload)),
			});
			if (result.status >= 400) {
				throw errorFromResponseBody(result.status, result.statusText, await result.text());
			}

			const body = await result.json();

			return deserializeDates(body) as KonectyGetMetaResult<MetaAccess>;
		} catch (err) {
			logger.error(err);
			return {
				success: false,
				errors: errorsReturned(err),
			};
		}
	}
}

export type { KpiConfig, KpiResult } from './types/query';
/**
 * Pure helpers of the Google flow, re-exported for callers that manage the
 * session themselves: unlike `KonectyClient.exchangeGoogleCode`, they do not
 * write the `_authTokenId` cookie — an app with its own cookie attributes
 * (domain, expiry) would otherwise end up with two cookies of the same name.
 */
export { exchangeGoogleCode, getGoogleLoginUrl, getLoginOptions, impersonate, KonectyGoogleSessionError, KonectyImpersonateError } from './domains/auth';
export { CONFLICT, KonectySortLimitError, SORT_ABOVE_MAX_PAGE_SIZE, MAX_SORTED_PAGE_SIZE, konectyErrorFromErrors } from './errors';
export type { KonectyErrorItem } from './errors';
export { AUDIT_NOT_RECORDED, KonectyAuditNotRecordedError } from './errors';
/**
 * Filtro de busca por raio geográfico: `{ lat, lng, radius }` ou
 * `{ record, radius }`, raio em metros; `_distance` (metros) em cada registro e
 * ordenação por ele. Espelhado no SDK Python (`KonectySdkPython.lib.filters` /
 * `.exceptions`).
 */
export {
	DISTANCE_FIELD,
	DISTANCE_SORT_UNAVAILABLE,
	KonectyDistanceSortUnavailableError,
	KonectyWithinRadiusCenterDepthError,
	KonectyWithinRadiusCenterError,
	KonectyWithinRadiusTooManyCentersError,
	KonectyWithinRadiusValueError,
	WITHIN_RADIUS,
	WITHIN_RADIUS_CENTER_DEPTH_EXCEEDED,
	WITHIN_RADIUS_CENTER_UNRESOLVED,
	WITHIN_RADIUS_INVALID_VALUE,
	WITHIN_RADIUS_TOO_MANY_CENTERS,
	withinRadiusCondition,
} from './filters/withinRadius';
export type { WithinRadiusCenterRef, WithinRadiusLiteralValue, WithinRadiusRecordValue, WithinRadiusValue } from './filters/withinRadius';
export type {
	AuthClientOptions,
	GoogleCallbackErrorCode,
	GoogleLoginUrlParams,
	GoogleSession,
	GoogleSessionErrorCode,
	GoogleSessionExtraData,
	GoogleSessionResponse,
	GoogleSessionUser,
	ImpersonateErrorCode,
	ImpersonateResponse,
	ImpersonateSession,
	ImpersonateTarget,
	ImpersonateUser,
	LoginOptions,
} from './domains/auth';
export type { CreatePatBody, CreatePatData, CreatePatResult, ListPatsResult, PatEntry, PatError, RevokePatResult } from './domains/pat';
export { CREDENTIAL_ERROR_CODES, credentialPath } from './domains/credentials';
export type {
	ApiKeyCredentialInput,
	CredentialErrorCode,
	CredentialFailure,
	CredentialInput,
	CredentialKind,
	CredentialPresence,
	CredentialProviderResponse,
	CredentialRequest,
	OAuth2CredentialInput,
	RekeyCredentialsResult,
	RemoveCredentialResult,
	RequestWithCredentialResult,
	SetCredentialResult,
} from './domains/credentials';
export type {
	AdminError,
	AdminRevokeResult,
	CredentialsOverview,
	LegacyTokenSummary,
	ListAllPatsResult,
	PatSummary,
} from './domains/adminCredentials';
export type { GetMcpAccessResult, McpAccessActiveUsersByRoleSet, McpAccessConfig, McpAccessRole, UpdateMcpAccessBody, UpdateMcpAccessResult } from './domains/adminMcpAccess';
export type {
	AccessLevel,
	CreateServiceAccountBody,
	CreateServiceAccountPatBody,
	CreateServiceAccountPatData,
	CreateServiceAccountPatResult,
	CreateServiceAccountResult,
	ListServiceAccountsResult,
	ServiceAccountCreated,
	ServiceAccountPatEntry,
	ServiceAccountRoleRef,
	ServiceAccountSummary,
	UpdateServiceAccountAccessBody,
	UpdateServiceAccountAccessResult,
} from './domains/adminServiceAccounts';
export type { CheckAccessData, CheckAccessQuestion, CheckAccessResult } from './domains/checkAccess';
export { QUEUE_NO_ELIGIBLE_USER } from './domains/queue';
export type { NextOnQueueOptions, NextOnQueueResponse, QueueStatus } from './domains/queue';
export { PivotJobError } from './domains/pivotJobs';
export type {
	CreatePivotJobParams,
	PivotJob,
	PivotJobErrorCode,
	PivotJobRequest,
	PivotJobResult,
	PivotJobStage,
	PivotJobStatus,
	RunPivotJobOptions,
} from './types/pivot';
