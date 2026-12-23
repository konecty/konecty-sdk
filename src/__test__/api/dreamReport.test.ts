// Desfazer um item do relatório do dream: POST /rest/dream-report/:activityId/items/:itemId/undo
// (konecty/Konecty, spec 6107). Mesma entrada e saída de `tests/test_dream_report.py` no SDK
// Python (konecty-sdk-python): o TS devolve o envelope `{ success, data | errors }`, o Python lança
// KonectyAPIError com os mesmos `errors`.
import { KonectyClient } from '@konecty/sdk/Client';
import { expect } from 'chai';
import { rest } from 'msw';
import { server } from '../../__test__/setup-test';

const ENDPOINT = 'http://localhost:3000';
const UNDO_URL = `${ENDPOINT}/rest/dream-report/act-1/items/nome/undo`;

const UNDONE_ITEM = {
	id: 'nome',
	kind: 'judgment',
	target: { document: 'Contact', _id: 'contato-1' },
	changes: { name: { from: 'Ana Cliente', to: 'Ana Cliente Silva' } },
	undoneAt: '2026-12-22T10:00:00.000Z',
	undoneBy: { _id: 'ana', name: 'Ana' },
};
const ALREADY_UNDONE = [{ message: '[Atividade] Dream item already undone', code: 'VALIDATION_ERROR' }];
const FORBIDDEN = [{ message: '[Atividade] Only the report owner can undo its items', code: 'FORBIDDEN' }];

const client = () => new KonectyClient({ endpoint: ENDPOINT, accessKey: 'fake-token' });

describe('undoDreamItem', () => {
	it('posts to the undo route with the session and returns the undone item', async () => {
		let seen: { method?: string; authorization?: string | null } = {};
		server.use(
			rest.post(UNDO_URL, (req, res, ctx) => {
				seen = { method: req.method, authorization: req.headers.get('authorization') };
				return res.once(ctx.status(200), ctx.json({ success: true, data: { item: UNDONE_ITEM } }));
			}),
		);

		const result = await client().undoDreamItem('act-1', 'nome');

		expect(result).to.be.deep.equal({ success: true, data: { item: UNDONE_ITEM } });
		expect(seen).to.be.deep.equal({ method: 'POST', authorization: 'fake-token' });
	});

	it('propagates success:false with HTTP 200 and keeps the code', async () => {
		server.use(
			rest.post(UNDO_URL, (req, res, ctx) => res.once(ctx.status(200), ctx.json({ success: false, errors: ALREADY_UNDONE }))),
		);

		const result = await client().undoDreamItem('act-1', 'nome');

		expect(result).to.be.deep.equal({ success: false, errors: ALREADY_UNDONE });
	});

	it('keeps the error code from a 4xx body (strict HTTP status)', async () => {
		server.use(
			rest.post(UNDO_URL, (req, res, ctx) => res.once(ctx.status(403), ctx.json({ success: false, errors: FORBIDDEN }))),
		);

		const result = await client().undoDreamItem('act-1', 'nome');

		expect(result).to.be.deep.equal({ success: false, errors: FORBIDDEN });
	});

	it('encodes the ids in the path', async () => {
		let path = '';
		server.use(
			rest.post(`${ENDPOINT}/rest/dream-report/:activityId/items/:itemId/undo`, (req, res, ctx) => {
				path = req.url.pathname;
				return res.once(ctx.status(200), ctx.json({ success: true, data: { item: UNDONE_ITEM } }));
			}),
		);

		await client().undoDreamItem('act 1', 'a/b');

		expect(path).to.be.equal('/rest/dream-report/act%201/items/a%2Fb/undo');
	});

	it('returns success:false with the message when the request fails', async () => {
		server.use(rest.post(UNDO_URL, (req, res) => res.networkError('connection refused')));

		const result = await client().undoDreamItem('act-1', 'nome');

		expect(result.success).to.be.equal(false);
		expect(result.errors).to.have.length(1);
	});

	it('sends no Authorization without a session, and the server decides', async () => {
		let authorization: string | null = null;
		server.use(
			rest.post(UNDO_URL, (req, res, ctx) => {
				authorization = req.headers.get('authorization');
				return res.once(
					ctx.status(200),
					ctx.json({ success: false, errors: [{ message: 'Unauthorized', code: 'UNAUTHORIZED' }] }),
				);
			}),
		);

		const result = await new KonectyClient({ endpoint: ENDPOINT }).undoDreamItem('act-1', 'nome');

		expect(authorization).to.be.equal(null);
		expect(result.errors).to.be.deep.equal([{ message: 'Unauthorized', code: 'UNAUTHORIZED' }]);
	});
});
