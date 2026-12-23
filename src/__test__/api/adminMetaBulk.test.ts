import { KonectyClient } from '@konecty/sdk/Client';
import { TENANT_CHANGED, type TenantChange } from '@konecty/sdk/domains/adminMetaBulk';
import type { MetaModule } from '@konecty/sdk/Client';
import { expect } from 'chai';

import { rest } from 'msw';
import { server } from '../../__test__/setup-test';

/**
 * `applyMetaBulk` (POST /api/document) e `capabilities` em `createServiceAccount`.
 *
 * Paridade: `tests/test_meta_bulk.py` no `konecty-sdk-python` roda a mesma tabela, com a mesma
 * entrada e a mesma saída esperada; o nome `CASE` de cada teste é o mesmo nos dois arquivos.
 */

const ENDPOINT = 'http://localhost:3000';
const ITEM = { _id: 'Product', type: 'document', name: 'Product' };

const MODULE = {
	name: 'modulo-demo',
	version: '1.0.0',
	migrations: [
		{
			id: '0001-indice-por-nivel',
			up: [{ op: 'createIndex' as const, document: 'DemoItem', keys: { level: 1 as const } }],
			down: [{ op: 'dropIndex' as const, document: 'DemoItem', name: 'level_1' }],
		},
	],
};

const client = () => new KonectyClient({ endpoint: ENDPOINT, accessKey: 'fake-admin-auth-id' });

describe('Konecty Admin Meta Bulk', () => {
	describe('applyMetaBulk', () => {
		// Python: tests/test_meta_bulk.py::test_dry_run_sends_only_given_options_and_returns_plan
		it('CASE dry-run: sends only items + dryRun and returns the route body', async () => {
			const plan = { created: ['Product'], updated: [], unchanged: 0, hooksRemoved: {} };
			const routeBody = { applied: 0, created: 0, updated: 0, deleted: 0, warnings: [], preservedHooks: {}, plan };
			let receivedUrl = '';
			let receivedAuthorization: string | null = null;
			let receivedBody: unknown = null;
			server.use(
				rest.post(`${ENDPOINT}/api/document`, async (req, res, ctx) => {
					receivedUrl = req.url.toString();
					receivedAuthorization = req.headers.get('Authorization');
					receivedBody = await req.json();
					return res.once(ctx.status(200), ctx.json(routeBody));
				}),
			);

			const result = await client().applyMetaBulk([ITEM], { dryRun: true });

			expect(receivedUrl).to.equal('http://localhost:3000/api/document');
			expect(receivedBody).to.deep.equal({ items: [ITEM], dryRun: true });
			expect(receivedAuthorization).to.equal('fake-admin-auth-id');
			expect(result).to.deep.equal({ success: true, data: routeBody });
		});

		// Python: tests/test_meta_bulk.py::test_dry_run_with_namespace_patch_returns_namespace_keys
		it('CASE dry-run-namespace: namespacePatch goes with dryRun and plan.namespace comes back', async () => {
			const patch = { metadataVersion: { cliente: 'auxiliadora', versaoCliente: 'v1.2.0' } };
			const plan = { created: [], updated: [], unchanged: 1, hooksRemoved: {}, namespace: { keys: ['metadataVersion'] } };
			let receivedBody: unknown = null;
			server.use(
				rest.post(`${ENDPOINT}/api/document`, async (req, res, ctx) => {
					receivedBody = await req.json();
					return res.once(
						ctx.status(200),
						ctx.json({ applied: 0, created: 0, updated: 0, deleted: 0, warnings: [], preservedHooks: {}, plan }),
					);
				}),
			);

			const result = await client().applyMetaBulk([ITEM], { dryRun: true, namespacePatch: patch });

			expect(receivedBody).to.deep.equal({ items: [ITEM], dryRun: true, namespacePatch: patch });
			expect(result.success).to.equal(true);
			if (result.success) {
				const keys: string[] | undefined = result.data.plan?.namespace?.keys;
				expect(keys).to.deep.equal(['metadataVersion']);
			}
		});

		// Python: tests/test_meta_bulk.py::test_options_map_to_camel_case_body
		it('CASE options: deleteRemoved, hookMode and namespacePatch go in the body', async () => {
			const patch = { metadataVersion: { cliente: 'auxiliadora', versaoCliente: 'v1.2.0' } };
			let receivedBody: unknown = null;
			server.use(
				rest.post(`${ENDPOINT}/api/document`, async (req, res, ctx) => {
					receivedBody = await req.json();
					return res.once(
						ctx.status(200),
						ctx.json({ applied: 1, created: 0, updated: 1, deleted: 0, warnings: [], preservedHooks: {} }),
					);
				}),
			);

			const result = await client().applyMetaBulk([ITEM], {
				deleteRemoved: false,
				hookMode: 'replace',
				namespacePatch: patch,
			});

			expect(receivedBody).to.deep.equal({ items: [ITEM], deleteRemoved: false, hookMode: 'replace', namespacePatch: patch });
			expect(result.success).to.equal(true);
			if (result.success) {
				expect(result.data.updated).to.equal(1);
				expect(result.data).to.not.have.property('plan');
			}
		});

		// Python: tests/test_meta_bulk.py::test_400_errors_list_is_kept
		it('CASE 400-errors: keeps the errors list as is', async () => {
			const errors = [{ index: 0, path: 'name', message: 'Required' }];
			server.use(rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(400), ctx.json({ errors }))));

			const result = await client().applyMetaBulk([ITEM]);

			expect(result).to.deep.equal({ success: false, status: 400, errors });
		});

		// Python: tests/test_meta_bulk.py::test_400_error_string_becomes_list
		it("CASE 400-error: {error: '...'} becomes [{message}]", async () => {
			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) =>
					res.once(ctx.status(400), ctx.json({ error: 'dryRun must be a boolean' })),
				),
			);

			const result = await client().applyMetaBulk([ITEM]);

			expect(result).to.deep.equal({ success: false, status: 400, errors: [{ message: 'dryRun must be a boolean' }] });
		});

		// Python: tests/test_meta_bulk.py::test_403_plain_text
		it('CASE 403-text: plain-text Forbidden, with surrounding whitespace, becomes [{message}]', async () => {
			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(403), ctx.text('  Forbidden\n'))),
			);

			const result = await client().applyMetaBulk([ITEM]);

			expect(result).to.deep.equal({ success: false, status: 403, errors: [{ message: 'Forbidden' }] });
		});

		// Python: tests/test_meta_bulk.py::test_413_fastify_body_keeps_message_and_code
		it('CASE 413-fastify: keeps message and code from the Fastify body', async () => {
			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) =>
					res.once(
						ctx.status(413),
						ctx.json({
							statusCode: 413,
							code: 'FST_ERR_CTP_BODY_TOO_LARGE',
							error: 'Payload Too Large',
							message: 'Request body is too large',
						}),
					),
				),
			);

			const result = await client().applyMetaBulk([ITEM]);

			expect(result).to.deep.equal({
				success: false,
				status: 413,
				errors: [{ message: 'Request body is too large', code: 'FST_ERR_CTP_BODY_TOO_LARGE' }],
			});
		});

		// Python: tests/test_meta_bulk.py::test_500_plain_text_is_a_konecty_api_error
		it('CASE 500-text: plain-text 5xx becomes [{message}]', async () => {
			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) =>
					res.once(ctx.status(500), ctx.text('Internal server error')),
				),
			);

			const result = await client().applyMetaBulk([ITEM]);

			expect(result).to.deep.equal({ success: false, status: 500, errors: [{ message: 'Internal server error' }] });
		});

		// Python: tests/test_meta_bulk.py::test_empty_error_body_uses_status
		it('CASE empty: with no body the message is the status', async () => {
			server.use(rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(502), ctx.text(''))));

			const result = await client().applyMetaBulk([ITEM]);

			expect(result).to.deep.equal({ success: false, status: 502, errors: [{ message: '502' }] });
		});

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE module-body: module goes in the body when given', async () => {
			let receivedBody: unknown = null;
			server.use(
				rest.post(`${ENDPOINT}/api/document`, async (req, res, ctx) => {
					receivedBody = await req.json();
					return res.once(
						ctx.status(200),
						ctx.json({ applied: 0, created: 0, updated: 0, deleted: 0, warnings: [], preservedHooks: {} }),
					);
				}),
			);

			await client().applyMetaBulk([ITEM], { module: MODULE });

			expect(receivedBody).to.deep.equal({ items: [ITEM], module: MODULE });
		});

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE module-absent: module is left out when not given', async () => {
			let receivedBody: Record<string, unknown> = {};
			server.use(
				rest.post(`${ENDPOINT}/api/document`, async (req, res, ctx) => {
					receivedBody = await req.json();
					return res.once(
						ctx.status(200),
						ctx.json({ applied: 0, created: 0, updated: 0, deleted: 0, warnings: [], preservedHooks: {} }),
					);
				}),
			);

			await client().applyMetaBulk([ITEM]);
			expect(receivedBody).to.not.have.property('module');

			await client().applyMetaBulk([ITEM], { module: undefined });
			expect(receivedBody).to.not.have.property('module');
		});

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE module-result: module result (real and dry-run) comes back untouched', async () => {
			const real = {
				name: 'modulo-demo',
				version: '1.0.0',
				previousVersion: null,
				migrations: [{ id: '0001-indice-por-nivel', direction: 'up' }],
			};
			const dry = { name: 'modulo-demo', version: '1.0.0', pending: ['0001-indice-por-nivel'], undo: [] };
			const base = { applied: 1, created: 1, updated: 0, deleted: 0, warnings: [], preservedHooks: {} };
			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) =>
					res.once(ctx.status(200), ctx.json({ ...base, module: real })),
				),
			);
			const first = await client().applyMetaBulk([ITEM], { module: MODULE });
			expect(first).to.deep.equal({ success: true, data: { ...base, module: real } });

			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) =>
					res.once(ctx.status(200), ctx.json({ ...base, module: dry })),
				),
			);
			const second = await client().applyMetaBulk([ITEM], { module: MODULE, dryRun: true });
			expect(second).to.deep.equal({ success: true, data: { ...base, module: dry } });
		});

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE module-400: invalid module error becomes [{message}]', async () => {
			const error = 'migração 0002-x: operação `dropCollection` não permitida';
			server.use(rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(400), ctx.json({ error }))));

			const result = await client().applyMetaBulk([ITEM], { module: MODULE });

			expect(result).to.deep.equal({ success: false, status: 400, errors: [{ message: error }] });
		});

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE module-409: module being applied by another pod becomes [{message}]', async () => {
			const error = 'modulo-demo está sendo aplicado por pod-a desde 2026-12-17T14:02:00.000Z; tente de novo';
			server.use(rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(409), ctx.json({ error }))));

			const result = await client().applyMetaBulk([ITEM], { module: MODULE });

			expect(result).to.deep.equal({ success: false, status: 409, errors: [{ message: error }] });
		});

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE module-422: failed migration keeps the error message and status 422', async () => {
			const body = {
				applied: 1,
				created: 0,
				updated: 1,
				deleted: 0,
				warnings: [],
				preservedHooks: {},
				error: 'metas aplicadas; migração 0004-codigo-unico falhou; detalhe no log do servidor',
				module: { name: 'modulo-demo', version: '1.0.1', previousVersion: '1.0.1', migrations: [] },
			};
			server.use(rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(422), ctx.json(body))));

			const result = await client().applyMetaBulk([ITEM], { module: MODULE });

			expect(result).to.deep.equal({
				success: false,
				status: 422,
				errors: [{ message: 'metas aplicadas; migração 0004-codigo-unico falhou; detalhe no log do servidor' }],
			});
		});

		// Python: tests/test_meta_bulk.py::test_422_down_failed
		it('CASE module-422-down: a failed down says the metadata was not applied', async () => {
			const error = 'metas não aplicadas; migração 0002-nivel falhou; detalhe no log do servidor';
			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) =>
					res.once(ctx.status(422), ctx.json({ error, module: { name: 'modulo-demo', version: '1.0.0', previousVersion: '1.1.0', migrations: [] } })),
				),
			);

			const result = await client().applyMetaBulk([ITEM], { module: MODULE });

			expect(result).to.deep.equal({ success: false, status: 422, errors: [{ message: error }] });
		});

		// Python: tests/test_meta_bulk.py::test_403_script_needs_admin
		it('CASE module-403-script: a script migration with a metaApply token becomes [{message}]', async () => {
			const error = 'migração 0002-nivel: passo script exige admin';
			server.use(rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(403), ctx.json({ error }))));

			const result = await client().applyMetaBulk([ITEM], { module: MODULE });

			expect(result).to.deep.equal({ success: false, status: 403, errors: [{ message: error }] });
		});

		// Python: tests/test_meta_bulk.py::test_migration_op_types_match_the_server
		it('CASE module-op-types: the operation types accept only what the server accepts', () => {
			const module: MetaModule = {
				name: 'modulo-demo',
				version: '1.0.0',
				migrations: [
					{ id: '0001-limpa', up: [{ op: 'updateMany', document: 'DemoItem', filter: {}, unset: ['legado'] }] },
					// @ts-expect-error o servidor recusa com 400 (`options` é estrito e não tem expireAfterSeconds)
					{ id: '0002-ttl', up: [{ op: 'createIndex', document: 'DemoItem', keys: { at: 1 }, options: { expireAfterSeconds: 60 } }] },
				],
			};

			expect(module.migrations).to.have.length(2);
		});
	});

	describe('applyMetaBulk and tenant changes (#6324)', () => {
		const TENANT_MESSAGE =
			'DemoItem: alterado no tenant desde a última aplicação (modulo-demo@1.1.0) em scriptAfterSave; envie overwrite ["DemoItem"] para sobrescrever';
		const EMPTY = { applied: 0, created: 0, updated: 0, deleted: 0, warnings: [], preservedHooks: {} };

		// Python: tests/test_meta_bulk.py::test_overwrite_goes_in_the_body_when_given
		it('CASE overwrite-body: overwrite goes in the body when given', async () => {
			let receivedBody: unknown = null;
			server.use(
				rest.post(`${ENDPOINT}/api/document`, async (req, res, ctx) => {
					receivedBody = await req.json();
					return res.once(ctx.status(200), ctx.json(EMPTY));
				}),
			);

			await client().applyMetaBulk([ITEM], { module: MODULE, overwrite: ['DemoItem'] });

			expect(receivedBody).to.deep.equal({ items: [ITEM], module: MODULE, overwrite: ['DemoItem'] });
		});

		// Python: tests/test_meta_bulk.py::test_overwrite_is_left_out_when_not_given
		it('CASE overwrite-absent: overwrite is left out when not given', async () => {
			let receivedBody: Record<string, unknown> = {};
			server.use(
				rest.post(`${ENDPOINT}/api/document`, async (req, res, ctx) => {
					receivedBody = await req.json();
					return res.once(ctx.status(200), ctx.json(EMPTY));
				}),
			);

			await client().applyMetaBulk([ITEM], { module: MODULE });

			expect(receivedBody).to.not.have.property('overwrite');
		});

		// Python: tests/test_meta_bulk.py::test_tenant_changed_409_keeps_the_code
		it('CASE tenant-changed-409: the 409 keeps code TENANT_CHANGED', async () => {
			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) =>
					res.once(ctx.status(409), ctx.json({ success: false, errors: [{ code: 'TENANT_CHANGED', message: TENANT_MESSAGE }] })),
				),
			);

			const result = await client().applyMetaBulk([ITEM], { module: MODULE });

			expect(result).to.deep.equal({ success: false, status: 409, errors: [{ code: 'TENANT_CHANGED', message: TENANT_MESSAGE }] });
			if (!result.success) {
				expect(result.errors[0].code).to.equal(TENANT_CHANGED);
			}
		});

		// Python: tests/test_meta_bulk.py::test_dry_run_plan_tenant_changed_comes_back
		it('CASE tenant-changed-plan: plan.tenantChanged comes back untouched', async () => {
			const tenantChanged = [{ _id: 'DemoItem', keys: ['scriptAfterSave'], since: 'modulo-demo@1.1.0' }];
			const plan = { created: [], updated: [{ _id: 'DemoItem', keys: ['scriptAfterSave'] }], unchanged: 0, hooksRemoved: {}, tenantChanged };
			server.use(rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(200), ctx.json({ ...EMPTY, plan }))));

			const result = await client().applyMetaBulk([ITEM], { module: MODULE, dryRun: true });

			expect(result.success).to.equal(true);
			if (result.success) {
				const changes: TenantChange[] | undefined = result.data.plan?.tenantChanged;
				expect(changes).to.deep.equal(tenantChanged);
			}
		});
	});

	describe('applyMetaBulk without a usable answer', () => {
		// Python: tests/test_meta_bulk.py::test_401_plain_text
		it('CASE 401-text: plain-text Unauthorized becomes [{message}]', async () => {
			server.use(
				rest.post(`${ENDPOINT}/api/document`, (_req, res, ctx) => res.once(ctx.status(401), ctx.text('Unauthorized'))),
			);

			const result = await client().applyMetaBulk([ITEM]);

			expect(result).to.deep.equal({ success: false, status: 401, errors: [{ message: 'Unauthorized' }] });
		});

		// Python: tests/test_meta_bulk.py::test_network_error_has_status_zero
		it('CASE network: no answer at all gives status 0 and a message', async () => {
			server.use(rest.post(`${ENDPOINT}/api/document`, (_req, res) => res.networkError('connection refused')));

			const result = await client().applyMetaBulk([ITEM]);

			expect(result.success).to.equal(false);
			if (!result.success) {
				expect(result.status).to.equal(0);
				expect(result.errors[0].message).to.not.equal('');
			}
		});
	});

	describe('listModules', () => {
		const records = [
			{
				name: 'core',
				version: '3.1.0',
				status: 'ok',
				metas: [],
				hooks: {},
				migrations: [
					{
						id: '0001-core',
						hash: null,
						direction: 'up',
						appliedAt: '2026-12-17T14:00:00.000Z',
						appliedBy: { _id: 'sys', name: 'sistema (boot pod-a)' },
					},
				],
				updatedAt: '2026-12-17T14:00:00.000Z',
			},
			{
				name: 'modulo-demo',
				version: null,
				status: 'falhou em 0004-codigo-unico',
				error: 'migração 0004-codigo-unico falhou; detalhe no log do servidor',
				metas: ['DemoItem'],
				hooks: {},
				migrations: [],
				updatedAt: '2026-12-17T14:05:00.000Z',
			},
		];

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE list-modules-ok: GET /api/modules returns the bare array as data', async () => {
			let receivedAuthorization: string | null = null;
			server.use(
				rest.get(`${ENDPOINT}/api/modules`, (req, res, ctx) => {
					receivedAuthorization = req.headers.get('Authorization');
					return res.once(ctx.status(200), ctx.json(records));
				}),
			);

			const result = await client().listModules();

			expect(receivedAuthorization).to.equal('fake-admin-auth-id');
			expect(result).to.deep.equal({ success: true, data: records });
		});

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE list-modules-403: plain-text Forbidden becomes [{message}]', async () => {
			server.use(rest.get(`${ENDPOINT}/api/modules`, (_req, res, ctx) => res.once(ctx.status(403), ctx.text('Forbidden'))));

			const result = await client().listModules();

			expect(result).to.deep.equal({ success: false, status: 403, errors: [{ message: 'Forbidden' }] });
		});

		// Python: tests/test_meta_bulk.py (konecty-sdk-python#31), mesmo CASE
		it('CASE list-modules-network: no answer at all gives status 0 and a message', async () => {
			server.use(rest.get(`${ENDPOINT}/api/modules`, (_req, res) => res.networkError('connection refused')));

			const result = await client().listModules();

			expect(result.success).to.equal(false);
			if (!result.success) {
				expect(result.status).to.equal(0);
				expect(result.errors[0].message).to.not.equal('');
			}
		});
	});

	describe('createServiceAccount capabilities', () => {
		const created = { success: true, data: { _id: 'sa-1', username: 'metas-aux', role: { _id: 'r', name: 'r' }, access: {} } };

		// Python: tests/test_meta_bulk.py::test_create_service_account_sends_capabilities
		it('CASE sa-capabilities: sends capabilities when given', async () => {
			let receivedBody: unknown = null;
			server.use(
				rest.post(`${ENDPOINT}/api/admin/service-accounts`, async (req, res, ctx) => {
					receivedBody = await req.json();
					return res.once(ctx.status(201), ctx.json(created));
				}),
			);

			await client().createServiceAccount('Metas Aux', 'metas-aux', undefined, { capabilities: ['metaApply'] });

			expect(receivedBody).to.deep.equal({ name: 'Metas Aux', username: 'metas-aux', capabilities: ['metaApply'] });
		});

		// Python: tests/test_meta_bulk.py::test_create_service_account_omits_capabilities_when_not_given
		it('CASE sa-no-capabilities: leaves capabilities out when not given', async () => {
			let receivedBody: Record<string, unknown> = {};
			server.use(
				rest.post(`${ENDPOINT}/api/admin/service-accounts`, async (req, res, ctx) => {
					receivedBody = await req.json();
					return res.once(ctx.status(201), ctx.json(created));
				}),
			);

			await client().createServiceAccount('X', 'x');

			expect(receivedBody).to.not.have.property('capabilities');
		});
	});
});
