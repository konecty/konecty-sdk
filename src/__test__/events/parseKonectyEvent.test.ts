/**
 * Paridade com o SDK Python: `tests/test_events.py` (konecty-sdk-python) lê as mesmas mensagens e
 * espera os mesmos eventos, campo a campo.
 */
import { parseKonectyEvent } from '../../sdk/events';

const COM_ENVELOPE = {
	metaName: 'Contact',
	operation: 'update',
	data: { _id: 'c1', status: 'client' },
	original: { _id: 'c1', status: 'lead' },
	full: { _id: 'c1', status: 'client', name: { full: 'Paulo Lima' } },
	eventId: '6f1c2a3b-0d4e-4f5a-9b6c-7d8e9f0a1b2c',
	occurredAt: '2026-12-18T14:30:00.000Z',
	tenant: 'foxter',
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
	tenant: 'foxter',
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
});
