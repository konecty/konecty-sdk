/**
 * Paridade com o SDK Python: `tests/test_events.py` (konecty-sdk-python) lê as mesmas mensagens e
 * espera os mesmos eventos, campo a campo.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { parseKonectyEvent } from '../../sdk/events';

const COM_ENVELOPE = {
	metaName: 'Contact',
	operation: 'update',
	data: { _id: 'c1', status: 'client' },
	original: { _id: 'c1', status: 'lead' },
	full: { _id: 'c1', status: 'client', name: { full: 'Paulo Lima' } },
	eventId: '6f1c2a3b-0d4e-4f5a-9b6c-7d8e9f0a1b2c',
	occurredAt: '2026-12-18T14:30:00.000Z',
	tenant: 'demo',
	schemaVersion: 1,
	actor: { _id: 'u1', name: 'Ana', kind: 'user', via: 'session', impersonatedBy: { _id: 's1', name: 'Suporte' } },
};

const ESPERADO_COM_ENVELOPE = {
	metaName: 'Contact',
	operation: 'update',
	data: { _id: 'c1', status: 'client' },
	original: { _id: 'c1', status: 'lead' },
	full: { _id: 'c1', status: 'client', name: { full: 'Paulo Lima' } },
	eventId: '6f1c2a3b-0d4e-4f5a-9b6c-7d8e9f0a1b2c',
	occurredAt: '2026-12-18T14:30:00.000Z',
	tenant: 'demo',
	schemaVersion: 1,
	actor: { kind: 'user', _id: 'u1', name: 'Ana', via: 'session', impersonatedBy: { _id: 's1', name: 'Suporte' } },
};

describe('parseKonectyEvent', () => {
	it('lê a mensagem com envelope (texto JSON)', () => {
		expect(parseKonectyEvent(JSON.stringify(COM_ENVELOPE))).toEqual(ESPERADO_COM_ENVELOPE);
	});

	it('lê o corpo cru de uma fila (Buffer)', () => {
		expect(parseKonectyEvent(Buffer.from(JSON.stringify(COM_ENVELOPE)))).toEqual(ESPERADO_COM_ENVELOPE);
	});

	it('lê o ator de uma conta de serviço por PAT, sem impersonate', () => {
		const evento = parseKonectyEvent({ ...COM_ENVELOPE, actor: { _id: 'sa1', name: 'Worker', kind: 'serviceAccount', via: 'pat' } });
		expect(evento.actor).toEqual({ kind: 'serviceAccount', _id: 'sa1', name: 'Worker', via: 'pat', impersonatedBy: null });
	});

	it('lê o ator do sistema, sem _id, nome nem via', () => {
		expect(parseKonectyEvent({ ...COM_ENVELOPE, actor: { kind: 'system' } }).actor).toEqual({ kind: 'system', _id: null, name: null, via: null, impersonatedBy: null });
	});

	it('impersonate incompleto mantém o que veio, com null no que falta', () => {
		const ator = { _id: 'u1', name: 'Ana', kind: 'user', via: 'session' };
		expect(parseKonectyEvent({ ...COM_ENVELOPE, actor: { ...ator, impersonatedBy: { _id: 's1' } } }).actor?.impersonatedBy).toEqual({ _id: 's1', name: null });
		expect(parseKonectyEvent({ ...COM_ENVELOPE, actor: { ...ator, impersonatedBy: {} } }).actor?.impersonatedBy).toEqual({ _id: null, name: null });
	});

	it('mensagem de antes do envelope volta com os campos novos em null', () => {
		expect(parseKonectyEvent({ metaName: 'Contact', operation: 'delete', data: { _id: 'c1' } })).toEqual({
			metaName: 'Contact',
			operation: 'delete',
			data: { _id: 'c1' },
			original: null,
			full: null,
			eventId: null,
			occurredAt: null,
			tenant: null,
			actor: null,
			schemaVersion: null,
		});
	});

	it('recusa o que não é evento do Konecty', () => {
		expect(() => parseKonectyEvent({ data: {} })).toThrow('Not a Konecty event: metaName and operation are required');
	});

	/**
	 * Passo 8 do roteiro do Konecty #5991: a mensagem que o passo 1 (`scripts/e2e/5991-envelope.mjs`)
	 * recebeu da fila, gravada byte a byte. O mesmo arquivo está em `tests/fixtures/` do SDK Python.
	 */
	it('lê a mensagem real que o Konecty mandou à fila no roteiro da demo', () => {
		const corpo = readFileSync(path.join(__dirname, 'fixtures', 'evento-passo-1.json'));
		const evento = parseKonectyEvent(corpo);
		expect(evento).toMatchObject({
			metaName: 'Contact',
			operation: 'update',
			eventId: '32ac89d6-b662-438f-bda9-44c5f0f97076',
			occurredAt: '2026-12-18T15:15:26.678Z',
			tenant: 'konecty',
			schemaVersion: 1,
			actor: { kind: 'user', _id: 'HgshHhoRvx3hH7oFY', name: 'Ana', via: 'session', impersonatedBy: null },
		});
		expect(evento.data).toEqual({ _id: '8q4DKyAHtHqJsarD7', phone: [{ countryCode: 55, phoneNumber: '5199990000' }] });
	});
	/**
	 * Passo 10 do roteiro do Konecty #6480 (`scripts/e2e/6480-regra-observa-documento.mjs`): a regra
	 * `events[]` da meta `Brain` de um módulo observa `User` (`document: "User"`), e a criação do Davi
	 * chega com `metaName` igual ao documento observado. O mesmo arquivo está em `tests/fixtures/` do
	 * SDK Python (`test_le_o_user_create_da_regra_que_observa_outro_documento`).
	 */
	it('lê o create de User que a regra de outro documento mandou à fila', () => {
		const corpo = readFileSync(path.join(__dirname, 'fixtures', 'evento-6480-user-create.json'));
		const evento = parseKonectyEvent(corpo);
		expect(evento).toMatchObject({
			metaName: 'User',
			operation: 'create',
			eventId: '1dee4cde-f031-4f5a-8ee5-b04ef8222ecf',
			occurredAt: '2026-12-22T17:48:36.918Z',
			tenant: 'konecty',
			schemaVersion: 1,
			actor: { kind: 'user', _id: 'r45oAH46qXE6LGamZ', name: 'Administrador', via: 'session', impersonatedBy: null },
		});
		expect(evento.full).toMatchObject({ _id: 'z3KS6ZbHbf9EmpphE', username: 'davi' });
		expect(evento.full).not.toHaveProperty('services');
	});
});

