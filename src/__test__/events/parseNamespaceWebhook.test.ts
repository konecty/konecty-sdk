/**
 * Webhook do Namespace, Konecty #6340. Paridade com o SDK Python: `tests/test_namespace_webhook.py`
 * (konecty-sdk-python) lê os mesmos corpos e espera os mesmos resultados, campo a campo.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { parseNamespaceWebhook } from '../../sdk/events';

const COM_ENVELOPE = {
	action: 'update',
	ns: 'foxter',
	documentName: 'Contact',
	user: { _id: 'u1', name: 'Ana', username: 'ana' },
	data: [
		{ _id: 'c1', status: 'spam' },
		{ _id: 'c2', status: 'spam' },
	],
	eventId: '6f1c2a3b-0d4e-4f5a-9b6c-7d8e9f0a1b2c',
	occurredAt: '2026-12-21T23:30:00.000Z',
	tenant: 'foxter',
	schemaVersion: 1,
	actor: { _id: 'u1', name: 'Ana', kind: 'user', via: 'oauth' },
};

const ESPERADO_COM_ENVELOPE = {
	action: 'update',
	ns: 'foxter',
	documentName: 'Contact',
	user: { _id: 'u1', name: 'Ana', username: 'ana' },
	data: [
		{ _id: 'c1', status: 'spam' },
		{ _id: 'c2', status: 'spam' },
	],
	eventId: '6f1c2a3b-0d4e-4f5a-9b6c-7d8e9f0a1b2c',
	occurredAt: '2026-12-21T23:30:00.000Z',
	tenant: 'foxter',
	schemaVersion: 1,
	actor: { kind: 'user', _id: 'u1', name: 'Ana', via: 'oauth', impersonatedBy: null },
};

describe('parseNamespaceWebhook', () => {
	it('lê o corpo com envelope (texto JSON)', () => {
		expect(parseNamespaceWebhook(JSON.stringify(COM_ENVELOPE))).toEqual(ESPERADO_COM_ENVELOPE);
	});

	it('lê o corpo cru (Buffer)', () => {
		expect(parseNamespaceWebhook(Buffer.from(JSON.stringify(COM_ENVELOPE)))).toEqual(ESPERADO_COM_ENVELOPE);
	});

	it('lê o suporte em impersonate', () => {
		const corpo = { ...COM_ENVELOPE, actor: { _id: 'u1', name: 'Ana', kind: 'user', via: 'session', impersonatedBy: { _id: 's1', name: 'Suporte' } } };
		expect(parseNamespaceWebhook(corpo).actor).toEqual({ kind: 'user', _id: 'u1', name: 'Ana', via: 'session', impersonatedBy: { _id: 's1', name: 'Suporte' } });
	});

	it('corpo de antes do envelope volta com os campos novos em null', () => {
		expect(parseNamespaceWebhook({ action: 'delete', ns: 'foxter', documentName: 'Contact', user: { _id: 'u1' }, data: [{ _id: 'c1' }] })).toEqual({
			action: 'delete',
			ns: 'foxter',
			documentName: 'Contact',
			user: { _id: 'u1' },
			data: [{ _id: 'c1' }],
			eventId: null,
			occurredAt: null,
			tenant: null,
			actor: null,
			schemaVersion: null,
		});
	});

	it('sem data nem user, volta lista vazia e user null', () => {
		const corpo = parseNamespaceWebhook({ action: 'delete', ns: 'foxter', documentName: 'Contact' });
		expect(corpo.data).toEqual([]);
		expect(corpo.user).toBeNull();
	});

	it('recusa o que não é webhook do Namespace', () => {
		expect(() => parseNamespaceWebhook({ action: 'upsert', ns: 'foxter', documentName: 'Contact' })).toThrow(
			'Not a Konecty Namespace webhook: action, ns and documentName are required',
		);
		expect(() => parseNamespaceWebhook({ metaName: 'Contact', operation: 'update', data: {} })).toThrow(
			'Not a Konecty Namespace webhook: action, ns and documentName are required',
		);
	});

	/**
	 * O corpo que o passo 1 do roteiro do Konecty #6340 (`scripts/e2e/6340-webhook-namespace.mjs`)
	 * recebeu em `/update-a`, gravado como veio. O mesmo arquivo está em `tests/fixtures/` do SDK Python.
	 */
	it('lê o corpo real que o Konecty mandou no roteiro da demo', () => {
		const corpo = parseNamespaceWebhook(readFileSync(path.join(__dirname, 'fixtures', 'webhook-namespace-passo-1.json')));
		expect(corpo).toMatchObject({
			action: 'update',
			ns: 'konecty',
			documentName: 'Contact',
			eventId: 'ad537afe-45db-46f0-9064-f3c337d00e2d',
			occurredAt: '2026-12-21T22:46:13.064Z',
			tenant: 'konecty',
			schemaVersion: 1,
			actor: { kind: 'user', _id: 'w8kR3PqaPbruJa5Xo', name: 'Ana', via: 'session', impersonatedBy: null },
		});
		expect(corpo.user).toMatchObject({ _id: 'w8kR3PqaPbruJa5Xo', username: 'ana' });
		expect(corpo.data).toHaveLength(1);
		expect(corpo.data[0]).not.toHaveProperty('services');
	});
});
