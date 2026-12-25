/**
 * Envelope dos eventos que o Konecty manda às filas e webhooks das regras `events[]` do metadado
 * (Konecty #5991, `.specs/features/5991-envelope-do-evento/spec.md`). As chaves do envelope chegam ao
 * lado de `metaName`, `operation`, `data`, `original` e `full`.
 *
 * Paridade com o SDK Python (`konecty-sdk-python`, `KonectySdkPython/lib/events.py`): a mesma
 * mensagem dá o mesmo evento — ver `src/__test__/events/parseKonectyEvent.test.ts` e
 * `tests/test_events.py`, com as mesmas entradas e saídas.
 */

export type KonectyEventActor = {
	/** `user`, `serviceAccount` ou `system` (gravação sem usuário). */
	kind: 'user' | 'serviceAccount' | 'system';
	_id: string | null;
	name: string | null;
	/** Por onde a credencial entrou; `null` em `system` ou quando o Konecty não sabe. */
	via: 'session' | 'oauth' | 'pat' | null;
	/** O suporte que agiu em nome da pessoa (impersonate). */
	impersonatedBy: { _id: string | null; name: string | null } | null;
};

export type KonectyEvent = {
	metaName: string;
	operation: string;
	data: Record<string, unknown>;
	original: Record<string, unknown> | null;
	full: Record<string, unknown> | null;
	/** Igual em todas as regras que a mesma mudança dispara, e no reenvio: use-o para descartar repetidos. */
	eventId: string | null;
	occurredAt: string | null;
	tenant: string | null;
	actor: KonectyEventActor | null;
	schemaVersion: number | null;
};

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw => value != null && typeof value === 'object' && !Array.isArray(value);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function parseActor(value: unknown): KonectyEventActor | null {
	if (!isObject(value) || typeof value.kind !== 'string') {
		return null;
	}
	const impersonatedBy = isObject(value.impersonatedBy) ? { _id: textOrNull(value.impersonatedBy._id), name: textOrNull(value.impersonatedBy.name) } : null;
	return {
		kind: value.kind as KonectyEventActor['kind'],
		_id: textOrNull(value._id),
		name: textOrNull(value.name),
		via: (textOrNull(value.via) as KonectyEventActor['via']) ?? null,
		impersonatedBy,
	};
}

/**
 * Lê a mensagem crua de uma fila ou webhook (texto JSON, `Buffer` ou objeto já decodificado) e devolve o
 * evento tipado. Uma mensagem de antes do envelope volta com `eventId`, `occurredAt`, `tenant`, `actor` e
 * `schemaVersion` em `null`.
 */
export function parseKonectyEvent(raw: string | Uint8Array | Raw): KonectyEvent {
	const message: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw instanceof Uint8Array ? JSON.parse(new TextDecoder().decode(raw)) : raw;
	if (!isObject(message) || typeof message.metaName !== 'string' || typeof message.operation !== 'string') {
		throw new Error('Not a Konecty event: metaName and operation are required');
	}
	return {
		metaName: message.metaName,
		operation: message.operation,
		data: isObject(message.data) ? message.data : {},
		original: isObject(message.original) ? message.original : null,
		full: isObject(message.full) ? message.full : null,
		eventId: textOrNull(message.eventId),
		occurredAt: textOrNull(message.occurredAt),
		tenant: textOrNull(message.tenant),
		actor: parseActor(message.actor),
		schemaVersion: typeof message.schemaVersion === 'number' ? message.schemaVersion : null,
	};
}
