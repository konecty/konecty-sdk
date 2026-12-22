import { KonectyClient } from '@konecty/sdk/Client';
import { NextOnQueueOptions, QUEUE_NO_ELIGIBLE_USER } from '@konecty/sdk/domains/queue';
import { expect } from 'chai';
import { rest } from 'msw';
import { server } from '../setup-test';

const ENDPOINT = 'http://localhost:3000';
const NEXT = '/rest/data/Queue/queue/next/';

/**
 * Vetor compartilhado com o SDK Python: as mesmas entradas e as mesmas URLs estão em
 * `tests/test_queue.py` (`NEXT_ON_QUEUE_URL_CASES`). Mudou aqui, muda lá.
 */
const NEXT_ON_QUEUE_URL_CASES: Array<[string, NextOnQueueOptions | undefined, string]> = [
	['fila1', undefined, 'fila1'],
	['fila1', {}, 'fila1'],
	['fila1', { queueStatus: [], exclude: [] }, 'fila1'],
	['fila1', { active: true }, 'fila1?active=true'],
	['fila1', { active: false }, 'fila1?active=false'],
	['fila1', { queueStatus: ['Available', 'Busy'] }, 'fila1?queueStatus=Available,Busy'],
	['fila1', { exclude: ['u1', 'u2'] }, 'fila1?exclude=u1,u2'],
	['fila1', { exclude: ['u1'], queueStatus: ['Available'], active: true }, 'fila1?active=true&queueStatus=Available&exclude=u1'],
	['fila da zona/sul', { exclude: ['a b', 'c+d', 'e&f', 'g/h', 'i:j@k$l', 'ç', 'm=n'] }, 'fila%20da%20zona%2Fsul?exclude=a%20b,c%2Bd,e%26f,g/h,i:j@k$l,%C3%A7,m%3Dn'],
];

const respondWith = (status: number, body: unknown, seen: string[] = []) =>
	server.use(
		rest.get(`${ENDPOINT}${NEXT}*`, (req, res, ctx) => {
			seen.push(req.url.href.replace(`${ENDPOINT}${NEXT}`, ''));
			return res(ctx.status(status), ctx.json(body as Record<string, unknown>));
		}),
	);

describe('getNextOnQueue', () => {
	const client = new KonectyClient({ endpoint: ENDPOINT, accessKey: 'fake-token' });

	// Equivalent Python test: tests/test_queue.py::test_next_on_queue_url_matches_the_typescript_sdk
	it('Should put on the wire the same URL as the Python SDK', async () => {
		const seen: string[] = [];
		respondWith(200, { success: true, user: { _id: 'qu1', user: { _id: 'u1' } } }, seen);

		for (const [queueId, options] of NEXT_ON_QUEUE_URL_CASES) {
			await client.getNextOnQueue(queueId, options);
		}

		expect(seen).to.deep.equal(NEXT_ON_QUEUE_URL_CASES.map(([, , url]) => url));
	});

	// Equivalent Python test: tests/test_queue.py::test_next_on_queue_returns_the_queue_user
	it('Should return the QueueUser in `user`, with the User id in `user.user._id`', async () => {
		respondWith(200, { success: true, user: { _id: 'qu1', user: { _id: 'u1' } } });

		const result = await client.getNextOnQueue('fila1', { active: true });

		expect(result.success).to.equal(true);
		expect(result.user?._id).to.equal('qu1');
		expect(result.user?.user._id).to.equal('u1');
	});

	// Equivalent Python test: tests/test_queue.py::test_next_on_queue_keeps_the_error_code
	it.each([200, 404])('Should keep errors[].code when nobody matches (HTTP %s)', async status => {
		const errors = [{ code: QUEUE_NO_ELIGIBLE_USER, message: 'roleta POA Venda: nenhum corretor passa nos filtros' }];
		respondWith(status, { success: false, errors });

		const result = await client.getNextOnQueue('fila1', { queueStatus: ['Available'] });

		expect(result).to.deep.equal({ success: false, errors });
	});
});
