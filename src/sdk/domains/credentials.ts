import type { SharedError } from './patShared';
import { request } from './patShared';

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

export type SetCredentialResult = { success: true; data: CredentialPresence } | { success: false; errors: CredentialError[] };
export type RemoveCredentialResult = { success: true } | { success: false; errors: CredentialError[] };
export type RequestWithCredentialResult =
	| { success: true; data: CredentialProviderResponse }
	| { success: false; errors: CredentialError[] };
export type RekeyCredentialsResult =
	| { success: true; data: { rekeyed: number; keyId: string } }
	| { success: false; errors: CredentialError[] };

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
	return request<SetCredentialResult>(`${opts.endpoint}${credentialPath(document, recordId, field)}`, {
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
	return request<RemoveCredentialResult>(`${opts.endpoint}${credentialPath(document, recordId, field)}`, {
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
	return request<RequestWithCredentialResult>(`${opts.endpoint}${credentialPath(document, recordId, field)}/request`, {
		method: 'POST',
		headers: { ...headersOf(opts), 'Content-Type': 'application/json' },
		body: JSON.stringify(providerRequest),
	});
}

/** POST /rest/credentials/rekey — re-encrypts every credential with the server's current key. Admin only. Never throws. */
export async function rekeyCredentials(opts: CredentialsClientOptions): Promise<RekeyCredentialsResult> {
	return request<RekeyCredentialsResult>(`${opts.endpoint}/rest/credentials/rekey`, {
		method: 'POST',
		headers: { ...headersOf(opts), 'Content-Type': 'application/json' },
		body: '{}',
	});
}
