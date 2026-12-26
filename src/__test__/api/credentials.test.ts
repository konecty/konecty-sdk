import { CREDENTIAL_ERROR_CODES, KonectyClient } from '@konecty/sdk/Client';
import { expect } from 'chai';

import { rest } from 'msw';
import { server } from '../../__test__/setup-test';

const ENDPOINT = 'http://localhost:3000';
const SLOT_URL = `${ENDPOINT}/rest/data/DemoConta/conta%201/credential/github`;

type Captured = { url: string; method: string; authorization: string | null; body: unknown };

/** Connector credentials (Konecty ADR-0031, Hub #6111). Same inputs and outputs as tests/test_credentials.py in konecty-sdk-python. */
describe('Konecty connector credentials', () => {
	const konecty = () => new KonectyClient({ endpoint: ENDPOINT, accessKey: 'fake-session-auth-id' });

	const capture = (method: 'put' | 'delete' | 'post', url: string, status: number, response: Record<string, unknown>) => {
		const captured: Captured = { url: '', method: '', authorization: null, body: undefined };
		server.use(
			rest[method](url, async (req, res, ctx) => {
				captured.url = req.url.toString();
				captured.method = req.method;
				captured.authorization = req.headers.get('authorization');
				const text = await req.text();
				captured.body = text === '' ? undefined : JSON.parse(text);
				return res.once(ctx.status(status), ctx.json(response));
			}),
		);
		return captured;
	};

	// Equivalent Python test: tests/test_credentials.py::test_set_credential_puts_the_input_and_returns_the_presence
	it('setCredential PUTs the input to the credential route and returns the presence', async () => {
		const presence = { isSet: true, kind: 'apiKey', updatedAt: '2026-12-21T00:00:00.000Z' };
		const captured = capture('put', SLOT_URL, 200, { success: true, data: presence });

		const result = await konecty().setCredential('DemoConta', 'conta 1', 'github', {
			kind: 'apiKey',
			apiKey: 'fake-api-key-value',
		});

		expect(captured.url).to.equal('http://localhost:3000/rest/data/DemoConta/conta%201/credential/github');
		expect(captured.method).to.equal('PUT');
		expect(captured.authorization).to.equal('fake-session-auth-id');
		expect(captured.body).to.deep.equal({ kind: 'apiKey', apiKey: 'fake-api-key-value' });
		expect(result).to.deep.equal({ success: true, data: presence });
	});

	// Equivalent Python test: tests/test_credentials.py::test_set_credential_sends_the_oauth2_input_as_given
	it('setCredential sends the oauth2 input as given', async () => {
		const captured = capture('put', SLOT_URL, 200, {
			success: true,
			data: { isSet: true, kind: 'oauth2', updatedAt: '2026-12-21T00:00:00.000Z' },
		});
		const input = {
			kind: 'oauth2' as const,
			accessToken: 'fake-access',
			refreshToken: 'fake-refresh',
			expiresIn: 3600,
			tokenUrl: 'https://provider.example/oauth/token',
			clientId: 'fake-client',
			clientSecret: 'fake-client-secret',
		};

		await konecty().setCredential('DemoConta', 'conta 1', 'github', input);

		expect(captured.body).to.deep.equal(input);
	});

	// Equivalent Python test: tests/test_credentials.py::test_remove_credential_deletes_the_credential_route
	it('removeCredential DELETEs the credential route', async () => {
		const captured = capture('delete', SLOT_URL, 200, { success: true });

		const result = await konecty().removeCredential('DemoConta', 'conta 1', 'github');

		expect(captured.url).to.equal('http://localhost:3000/rest/data/DemoConta/conta%201/credential/github');
		expect(captured.method).to.equal('DELETE');
		expect(captured.body).to.equal(undefined);
		expect(result).to.deep.equal({ success: true });
	});

	// Equivalent Python test: tests/test_credentials.py::test_request_with_credential_posts_the_provider_request
	it('requestWithCredential POSTs the provider request and returns the redacted answer', async () => {
		const answer = {
			status: 200,
			headers: { 'content-type': 'application/json' },
			body: { login: 'ana', echoed: 'Bearer [redacted]' },
		};
		const captured = capture('post', `${SLOT_URL}/request`, 200, { success: true, data: answer });

		const result = await konecty().requestWithCredential('DemoConta', 'conta 1', 'github', {
			method: 'POST',
			url: 'https://provider.example/me',
			headers: { accept: 'application/json' },
			body: { q: 1 },
		});

		expect(captured.url).to.equal('http://localhost:3000/rest/data/DemoConta/conta%201/credential/github/request');
		expect(captured.method).to.equal('POST');
		expect(captured.body).to.deep.equal({
			method: 'POST',
			url: 'https://provider.example/me',
			headers: { accept: 'application/json' },
			body: { q: 1 },
		});
		expect(result).to.deep.equal({ success: true, data: answer });
	});

	// Equivalent Python test: tests/test_credentials.py::test_rekey_credentials_posts_an_empty_body
	it('rekeyCredentials POSTs an empty body to /rest/credentials/rekey', async () => {
		const captured = capture('post', `${ENDPOINT}/rest/credentials/rekey`, 200, {
			success: true,
			data: { rekeyed: 2, keyId: 'k2' },
		});

		const result = await konecty().rekeyCredentials();

		expect(captured.url).to.equal('http://localhost:3000/rest/credentials/rekey');
		expect(captured.body).to.deep.equal({});
		expect(result).to.deep.equal({ success: true, data: { rekeyed: 2, keyId: 'k2' } });
	});

	// Equivalent Python test: tests/test_credentials.py::test_conflict_comes_back_as_credential_conflict
	it('returns a 409 credential-conflict when the credential changed in another request', async () => {
		const errors = [{ message: 'Credential was changed by another request; try again', code: 'credential-conflict' }];
		capture('put', SLOT_URL, 409, { success: false, errors });

		const result = await konecty().setCredential('DemoConta', 'conta 1', 'github', {
			kind: 'apiKey',
			apiKey: 'fake-api-key-value',
		});

		expect(result).to.deep.equal({ success: false, status: 409, errors });
		expect(CREDENTIAL_ERROR_CODES).to.include('credential-conflict');
	});

	// Equivalent Python test: tests/test_credentials.py::test_errors_come_back_with_the_server_code
	it('returns the server errors with their code (403 credential-oauth-forbidden)', async () => {
		const errors = [
			{ message: 'Credentials cannot be written or used with an OAuth token', code: 'credential-oauth-forbidden' },
		];
		capture('post', `${SLOT_URL}/request`, 403, { success: false, errors });

		const result = await konecty().requestWithCredential('DemoConta', 'conta 1', 'github', {
			url: 'https://provider.example/me',
		});

		expect(result).to.deep.equal({ success: false, status: 403, errors });
	});

	// Equivalent Python test: tests/test_credentials.py::test_proxy_refusals_come_back_with_their_code
	it.each([
		[403, 'credential-address-not-allowed', 'Address of mcp.internal is not reachable by credential calls on this server'],
		[403, 'IMPERSONATED_SESSION_FORBIDDEN', 'Impersonated support sessions cannot write or use credentials'],
		[502, 'credential-response-too-large', 'Response from https://mcp.internal is larger than the limit'],
	])('returns the %i %s and lists it as a credential code', async (status, code, message) => {
		capture('post', `${SLOT_URL}/request`, status, { success: false, errors: [{ message, code }] });

		const result = await konecty().requestWithCredential('DemoConta', 'conta 1', 'github', {
			url: 'https://mcp.internal/mcp',
		});

		expect(result).to.deep.equal({ success: false, status, errors: [{ message, code }] });
		expect(CREDENTIAL_ERROR_CODES).to.include(code);
	});

	// Equivalent Python test: tests/test_credentials.py::test_declared_response_headers_come_back
	it('requestWithCredential returns the response headers the field declares', async () => {
		const headers = { 'content-type': 'application/json', 'mcp-session-id': 'sessao-1' };
		capture('post', `${SLOT_URL}/request`, 200, { success: true, data: { status: 200, headers, body: {} } });

		const result = await konecty().requestWithCredential('DemoConta', 'conta 1', 'github', {
			url: 'https://provider.example/mcp',
		});

		expect(result).to.deep.equal({ success: true, data: { status: 200, headers, body: {} } });
	});

	const GATEWAY_HTML = '<html><body><h1>Gateway error</h1></body></html>';

	// Equivalent Python test: tests/test_credentials.py::test_answers_without_an_errors_list_become_failed_with_the_status
	it.each([
		[502, 'text/html', GATEWAY_HTML, '502 - Bad Gateway'],
		[504, 'text/html', GATEWAY_HTML, '504 - Gateway Timeout'],
		[502, 'application/json', GATEWAY_HTML, '502 - Bad Gateway'],
		[200, 'text/html', GATEWAY_HTML, '200 - OK'],
		[404, 'application/json', '{"statusCode": 404, "error": "Not Found"}', '404 - Not Found'],
	])('returns failed with the status for %i %s without an errors list', async (status, contentType, body, message) => {
		server.use(
			rest.post(`${SLOT_URL}/request`, (_req, res, ctx) =>
				res.once(ctx.status(status), ctx.set('Content-Type', contentType), ctx.body(body)),
			),
		);

		const result = await konecty().requestWithCredential('DemoConta', 'conta 1', 'github', {
			url: 'https://provider.example/me',
		});

		expect(result).to.deep.equal({ success: false, status, errors: [{ message, code: 'failed' }] });
	});

	// Equivalent Python test: tests/test_credentials.py::test_server_errors_carry_the_http_status
	it.each([
		[409, { message: 'changed', code: 'credential-conflict' }, 'credential-conflict'],
		[401, { message: 'Unauthorized' }, 'failed'],
		[200, { message: 'refused', code: 'credential-invalid' }, 'credential-invalid'],
	])('carries the HTTP status %i with the server errors', async (status, error, code) => {
		capture('delete', SLOT_URL, status, { success: false, errors: [error] });

		const result = await konecty().removeCredential('DemoConta', 'conta 1', 'github');

		expect(result).to.deep.equal({ success: false, status, errors: [{ message: error.message, code }] });
	});

	// Equivalent Python test: tests/test_credentials.py::test_unknown_error_code_becomes_failed
	it('turns a code outside CREDENTIAL_ERROR_CODES into failed', async () => {
		capture('delete', SLOT_URL, 500, { success: false, errors: [{ message: 'boom', code: 'something-else' }] });

		const result = await konecty().removeCredential('DemoConta', 'conta 1', 'github');

		expect(result).to.deep.equal({ success: false, status: 500, errors: [{ message: 'boom', code: 'failed' }] });
	});

	// Equivalent Python test: tests/test_credentials.py::test_audit_not_recorded_keeps_its_own_error
	it('keeps AUDIT_NOT_RECORDED, which says the same request can be repeated', async () => {
		const errors = [{ message: 'audit', code: 'AUDIT_NOT_RECORDED' }];
		capture('put', SLOT_URL, 503, { success: false, errors });

		const result = await konecty().setCredential('DemoConta', 'conta 1', 'github', {
			kind: 'apiKey',
			apiKey: 'fake-api-key-value',
		});

		expect(result).to.deep.equal({ success: false, status: 503, errors });
	});

	// Equivalent Python test: tests/test_credentials.py::test_no_answer_becomes_failed_with_status_zero
	it('returns failed with status 0 when there is no answer', async () => {
		server.use(rest.post(`${ENDPOINT}/rest/credentials/rekey`, (_req, res) => res.networkError('no answer')));

		const result = await konecty().rekeyCredentials();

		expect(result).to.deep.include({ success: false, status: 0 });
		expect(result).to.have.nested.property('errors[0].code', 'failed');
	});
});
