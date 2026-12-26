import { AUDIT_NOT_RECORDED } from '../errors';
import type { SharedError } from './patShared';
import { requestWithStatus } from './patShared';

/**
 * Connector credentials (Konecty ADR-0031, Hub #6111). The server keeps the secret encrypted
 * outside the record; the record only carries the presence `{ isSet, kind, updatedAt }`. The
 * secret is sent once, on `setCredential`, and never comes back: the provider is called through
 * `requestWithCredential`, and the server puts the credential in the request.
 *
 * Mirrors `KonectySdkPython/lib/services/credentials.py` — keep both in sync (same URLs, same bodies).
 */
export type CredentialsClientOptions = {
	endpoint: string;
	accessKey?: string;
};

export type CredentialError = SharedError;

export type CredentialKind = 'oauth2' | 'apiKey';

export type OAuth2CredentialInput = {
	kind: 'oauth2';
	accessToken: string;
	refreshToken?: string;
	/** Seconds until `accessToken` expires. */
	expiresIn?: number;
	/** ISO date when `accessToken` expires. */
	expiresAt?: string;
	/** Required with `refreshToken`; its origin must be allowed for the record (`allowedOrigins` or `originFields`). */
	tokenUrl?: string;
	/** Required with `refreshToken`. */
	clientId?: string;
	clientSecret?: string;
};

export type ApiKeyCredentialInput = { kind: 'apiKey'; apiKey: string };

export type CredentialInput = OAuth2CredentialInput | ApiKeyCredentialInput;

export type CredentialPresence = { isSet: true; kind: CredentialKind; updatedAt: string };

export type CredentialRequest = {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';
	/** Absolute URL whose origin is allowed for the record (`allowedOrigins` or `originFields` of the field). */
	url: string;
	/** `authorization`, `cookie` and the field's API key header are dropped by the server. */
	headers?: Record<string, string>;
	body?: unknown;
};

/** The provider's answer: status, the `content-type`/`location` headers plus the field's `responseHeaders` (lower case) and the body, with any secret value replaced by `[redacted]`. */
export type CredentialProviderResponse = { status: number; headers: Record<string, string>; body: unknown };

/**
 * `errors[].code` is one of `CREDENTIAL_ERROR_CODES` or `AUDIT_NOT_RECORDED`, and `failed` for the rest: an error
 * without a code from the list, a body that is not JSON (a gateway's HTML in a 502/504), or no answer at all. `status` is the HTTP status, `0` when there was no answer.
 * Mirrors `KonectyCredentialError` (`code`, `status`) in the Python SDK.
 */
export type CredentialFailure = { success: false; status: number; errors: CredentialError[] };

export type SetCredentialResult = { success: true; data: CredentialPresence } | CredentialFailure;
export type RemoveCredentialResult = { success: true } | CredentialFailure;
export type RequestWithCredentialResult =
	| { success: true; data: CredentialProviderResponse }
	| CredentialFailure;
export type RekeyCredentialsResult =
	| { success: true; data: { rekeyed: number; keyId: string } }
	| CredentialFailure;

/** Error codes the credential routes answer with, in `errors[].code`. */
export const CREDENTIAL_ERROR_CODES = [
	'credential-key-missing',
	'credential-decrypt-failed',
	'credential-oauth-forbidden',
	'credential-forbidden',
	'credential-conflict',
	'credential-not-found',
	'credential-field-not-found',
	'credential-invalid',
	'credential-origin-not-allowed',
	'credential-address-not-allowed',
	'credential-refresh-failed',
	'credential-request-failed',
	'credential-response-too-large',
	/** Impersonated (support) sessions never write or use a credential. */
	'IMPERSONATED_SESSION_FORBIDDEN',
] as const;

export type CredentialErrorCode = typeof CREDENTIAL_ERROR_CODES[number];

const headersOf = (opts: CredentialsClientOptions) => ({ Authorization: opts.accessKey ?? '' });

const KNOWN_CODES: readonly unknown[] = [...CREDENTIAL_ERROR_CODES, AUDIT_NOT_RECORDED];

async function credentialRequest<T extends { success: boolean }>(path: string, init: RequestInit): Promise<T> {
	const { status, statusText, result } = await requestWithStatus<T>(path, init);
	if (status > 0 && status < 400 && result.success !== false) {
		return result;
	}
	const { errors } = result as { errors?: CredentialError[] };
	const received = Array.isArray(errors) && errors.length > 0 ? errors : [{ message: `${status} - ${statusText}` }];
	return { success: false, status, errors: received.map(error => ({ ...error, code: KNOWN_CODES.includes(error.code) ? error.code : 'failed' })) } as unknown as T;
}

export const credentialPath = (document: string, recordId: string, field: string) =>
	`/rest/data/${encodeURIComponent(document)}/${encodeURIComponent(recordId)}/credential/${encodeURIComponent(field)}`;

/** PUT /rest/data/:document/:id/credential/:field — stores (or replaces) the credential. Never throws. */
export async function setCredential(
	opts: CredentialsClientOptions,
	document: string,
	recordId: string,
	field: string,
	input: CredentialInput,
): Promise<SetCredentialResult> {
	return credentialRequest<SetCredentialResult>(`${opts.endpoint}${credentialPath(document, recordId, field)}`, {
		method: 'PUT',
		headers: { ...headersOf(opts), 'Content-Type': 'application/json' },
		body: JSON.stringify(input),
	});
}

/** DELETE /rest/data/:document/:id/credential/:field — removes the secret and clears the field. Never throws. */
export async function removeCredential(
	opts: CredentialsClientOptions,
	document: string,
	recordId: string,
	field: string,
): Promise<RemoveCredentialResult> {
	return credentialRequest<RemoveCredentialResult>(`${opts.endpoint}${credentialPath(document, recordId, field)}`, {
		method: 'DELETE',
		headers: headersOf(opts),
	});
}

/** POST /rest/data/:document/:id/credential/:field/request — the server calls the provider with the credential. Never throws. */
export async function requestWithCredential(
	opts: CredentialsClientOptions,
	document: string,
	recordId: string,
	field: string,
	providerRequest: CredentialRequest,
): Promise<RequestWithCredentialResult> {
	return credentialRequest<RequestWithCredentialResult>(`${opts.endpoint}${credentialPath(document, recordId, field)}/request`, {
		method: 'POST',
		headers: { ...headersOf(opts), 'Content-Type': 'application/json' },
		body: JSON.stringify(providerRequest),
	});
}

/** POST /rest/credentials/rekey — re-encrypts every credential with the server's current key. Admin only. Never throws. */
export async function rekeyCredentials(opts: CredentialsClientOptions): Promise<RekeyCredentialsResult> {
	return credentialRequest<RekeyCredentialsResult>(`${opts.endpoint}/rest/credentials/rekey`, {
		method: 'POST',
		headers: { ...headersOf(opts), 'Content-Type': 'application/json' },
		body: '{}',
	});
}
