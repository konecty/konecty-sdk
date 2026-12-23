/**
 * Envelope dos eventos que o Konecty manda às filas e webhooks das regras `events[]` do metadado
 * (Konecty #5991, `.specs/features/5991-envelope-do-evento/spec.md`). As chaves do envelope chegam ao
 * lado de `metaName`, `operation`, `data`, `original` e `full`. O webhook do Namespace leva o mesmo envelope
 * (Konecty #6340, `parseNamespaceWebhook`).
 *
 * Paridade com o SDK Python (`konecty-sdk-python`, `KonectySdkPython/lib/events.py`): a mesma
 * mensagem dá o mesmo evento — ver `src/__test__/events/parseKonectyEvent.test.ts` e
 * `tests/test_events.py`, com as mesmas entradas e saídas (o webhook do Namespace, em
 * `src/__test__/events/parseNamespaceWebhook.test.ts` e `tests/test_namespace_webhook.py`).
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

/** As chaves do envelope, comuns ao evento das regras `events[]` e ao webhook do Namespace. */
export type KonectyEventEnvelope = {
	/** Use-o para descartar repetidos. No evento: igual em todas as regras que a mesma mudança dispara, e no reenvio. */
	eventId: string | null;
	occurredAt: string | null;
	tenant: string | null;
	actor: KonectyEventActor | null;
	schemaVersion: number | null;
};

export type KonectyEvent = KonectyEventEnvelope & {
	metaName: string;
	operation: string;
	data: Record<string, unknown>;
	original: Record<string, unknown> | null;
	full: Record<string, unknown> | null;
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
	const message = decode(raw);
	if (!isObject(message) || typeof message.metaName !== 'string' || typeof message.operation !== 'string') {
		throw new Error('Not a Konecty event: metaName and operation are required');
	}
	return {
		metaName: message.metaName,
		operation: message.operation,
		data: isObject(message.data) ? message.data : {},
		original: isObject(message.original) ? message.original : null,
		full: isObject(message.full) ? message.full : null,
		...parseEnvelope(message),
	};
}

/**
 * Corpo do webhook do Namespace (`onCreate`, `onUpdate`, `onDelete`), Konecty #6340
 * (`.specs/features/6340-envelope-webhook-namespace/spec.md`). O envelope é o mesmo do evento, com uma
 * diferença: o `eventId` é um por operação (um update em massa é um POST com os registros juntos em `data`),
 * o mesmo em todas as URLs, e não é o `eventId` das regras `events[]` da mesma mudança.
 */
export type NamespaceWebhook = KonectyEventEnvelope & {
	action: 'create' | 'update' | 'delete';
	/** O `ns` do Namespace; igual a `tenant` quando o envelope veio. */
	ns: string;
	documentName: string;
	/** Recorte do usuário que gravou (`_id`, `name`, `username`…), como sempre veio. Prefira `actor`. */
	user: Raw | null;
	/** Os registros da operação: lidos depois do create e do update, como estavam antes do delete. */
	data: Raw[];
};

const NAMESPACE_ACTIONS: ReadonlyArray<NamespaceWebhook['action']> = ['create', 'update', 'delete'];

/**
 * Lê o corpo cru do webhook do Namespace (texto JSON, `Buffer` ou objeto já decodificado). Um corpo de antes do
 * envelope volta com `eventId`, `occurredAt`, `tenant`, `actor` e `schemaVersion` em `null`.
 */
export function parseNamespaceWebhook(raw: string | Uint8Array | Raw): NamespaceWebhook {
	const body = decode(raw);
	if (
		!isObject(body) ||
		!NAMESPACE_ACTIONS.includes(body.action as NamespaceWebhook['action']) ||
		typeof body.ns !== 'string' ||
		typeof body.documentName !== 'string'
	) {
		throw new Error('Not a Konecty Namespace webhook: action, ns and documentName are required');
	}
	return {
		action: body.action as NamespaceWebhook['action'],
		ns: body.ns,
		documentName: body.documentName,
		user: isObject(body.user) ? body.user : null,
		data: Array.isArray(body.data) ? body.data.filter(isObject) : [],
		...parseEnvelope(body),
	};
}

function decode(raw: string | Uint8Array | Raw): unknown {
	return typeof raw === 'string' ? JSON.parse(raw) : raw instanceof Uint8Array ? JSON.parse(new TextDecoder().decode(raw)) : raw;
}

function parseEnvelope(message: Raw): KonectyEventEnvelope {
	return {
		eventId: textOrNull(message.eventId),
		occurredAt: textOrNull(message.occurredAt),
		tenant: textOrNull(message.tenant),
		actor: parseActor(message.actor),
		schemaVersion: typeof message.schemaVersion === 'number' ? message.schemaVersion : null,
	};
}
