import { KonectyClient } from '@konecty/sdk/Client';
import { expect } from 'chai';

import { rest } from 'msw';
import { server } from '../../__test__/setup-test';

const ENDPOINT = 'http://localhost:3000';

const client = () => new KonectyClient({ endpoint: ENDPOINT, accessKey: 'kpat_fake' });

describe('Konecty checkAccess', () => {
	// Equivalent Python test: tests/test_check_access.py::test_check_access_posts_question_and_returns_answer
	it('Should POST /api/access/check with the question and return canRead and canUpdate', async () => {
		let received: unknown = null;
		server.use(
			rest.post(`${ENDPOINT}/api/access/check`, async (req, res, ctx) => {
				received = { url: req.url.toString(), authorization: req.headers.get('authorization'), body: await req.json() };
				return res.once(ctx.status(200), ctx.json({ success: true, data: { canRead: true, canUpdate: false } }));
			}),
		);

		const result = await client().checkAccess({
			userId: 'user-1',
			document: 'Contact',
			recordId: 'contact-1',
			fields: ['notes', 'cpf'],
		});

		expect(received).to.deep.equal({
			url: 'http://localhost:3000/api/access/check',
			authorization: 'kpat_fake',
			body: { userId: 'user-1', document: 'Contact', recordId: 'contact-1', fields: ['notes', 'cpf'] },
		});
		expect(result).to.deep.equal({ success: true, data: { canRead: true, canUpdate: false } });
	});

	// Equivalent Python test: tests/test_check_access.py::test_check_access_omits_fields_when_not_given
	it('Should omit fields from the body when not given', async () => {
		let body: unknown = null;
		server.use(
			rest.post(`${ENDPOINT}/api/access/check`, async (req, res, ctx) => {
				body = await req.json();
				return res.once(ctx.status(200), ctx.json({ success: true, data: { canRead: false, canUpdate: true } }));
			}),
		);

		const result = await client().checkAccess({ userId: 'user-1', document: 'Contact', recordId: 'contact-1' });

		expect(body).to.deep.equal({ userId: 'user-1', document: 'Contact', recordId: 'contact-1' });
		expect(result).to.deep.equal({ success: true, data: { canRead: false, canUpdate: true } });
	});

	// Equivalent Python test: tests/test_check_access.py::test_check_access_forwards_errors
	it.each([
		[400, '[Contato] Unknown field: xpto', 'VALIDATION_ERROR'],
		[401, 'Unauthorized', 'UNAUTHORIZED'],
		[403, "Service account with the 'checkAccess' capability required", 'FORBIDDEN'],
		[404, '[Contato] Record not found', 'NOT_FOUND'],
		[500, 'Internal server error', 'INTERNAL_ERROR'],
	])('Should return the %d body as an error, never as a denied access', async (status, message, code) => {
		const errorBody = { success: false, errors: [{ message, code }] };
		server.use(
			rest.post(`${ENDPOINT}/api/access/check`, (_req, res, ctx) => res.once(ctx.status(status), ctx.json(errorBody))),
		);

		const result = await client().checkAccess({ userId: 'user-1', document: 'Contact', recordId: 'contact-1' });

		expect(result).to.deep.equal(errorBody);
	});
});
