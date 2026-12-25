import { KonectyClient, KonectyFieldNotReadableError, FIELD_NOT_READABLE, KonectySortLimitError } from '@konecty/sdk/Client';
import { UserModule } from '@konecty/sdk/User';
import { expect } from 'chai';
import { rest } from 'msw';

import { server } from '../../__test__/setup-test';

/** Os corpos são os do servidor. Os mesmos, com as mesmas operações, estão em `tests/test_field_not_readable.py` no SDK Python. */
const URL = 'http://localhost:3000';
const MESSAGE = "[Product] You don't have permission to filter or sort by: price";
const ERRORS = [{ message: MESSAGE, code: 'FIELD_NOT_READABLE' }];
const BODY = { success: false, errors: ERRORS };
/** A consulta cruzada responde NDJSON, com a recusa em `_meta`. */
const META_LINE = (errors: object[]) => `${JSON.stringify({ _meta: { success: false, errors } })}\n`;

const filter = { match: 'and', conditions: [{ term: 'price', operator: 'greater_than', value: 1 }] };
const pivotConfig = { rows: [{ field: 'status' }], values: [{ field: 'price', aggregator: 'sum' }] };
const graphConfig = { type: 'bar', xAxis: { field: 'status' }, yAxis: { field: 'price' } };

type Operation = [name: string, method: 'get' | 'post', path: string, status: number, run: (client: KonectyClient) => Promise<unknown>];

const JSON_OPERATIONS: Operation[] = [
	['findStream', 'get', '/rest/stream/Product/findStream', 400, client => client.findStream('Product', { filter } as never)],
	['streamCount', 'get', '/rest/stream/Product/count', 400, client => client.streamCount('Product', { filter } as never)],
	['getKpi', 'get', '/rest/data/Product/kpi', 400, client => client.getKpi('Product', { operation: 'count' }, { filter } as never)],
	['getGraph', 'get', '/rest/data/Product/graph', 400, client => client.getGraph('Product', graphConfig as never, { filter } as never)],
	['getPivot', 'get', '/rest/data/Product/pivot', 400, client => client.getPivot('Product', pivotConfig as never, { filter } as never)],
	['exportList', 'get', '/rest/data/Product/list/Default/csv', 500, client => client.exportList('Product', 'Default', 'csv', { filter } as never)],
];

const META_OPERATIONS: Operation[] = [
	['executeQueryJson', 'post', '/rest/query/json', 400, client => client.executeQueryJson({ document: 'Product', filter } as never)],
	['executeQuerySql', 'post', '/rest/query/sql', 400, client => client.executeQuerySql('SELECT code FROM Product WHERE price > 1')],
];

const failureOf = async (run: () => Promise<unknown>): Promise<Error & { code?: string }> => {
	try {
		await run();
	} catch (error) {
		return error as Error;
	}
	throw new Error('should have thrown');
};

describe('filtro ou ordenação por campo sem leitura', () => {
	const client = new KonectyClient({ endpoint: URL, accessKey: 'fake-key' });

	const answer = ([, method, path, status]: Operation, errors: object[], meta: boolean) =>
		server.use(
			rest[method](`${URL}${path}`, (_req, res, ctx) =>
				res(ctx.status(status), meta ? ctx.body(META_LINE(errors)) : ctx.json({ success: false, errors })),
			),
		);

	const cases = [...JSON_OPERATIONS.map(operation => ({ operation, meta: false })), ...META_OPERATIONS.map(operation => ({ operation, meta: true }))];

	it.each(cases.map(({ operation, meta }) => [operation[0], operation, meta] as const))('%s lança o erro próprio, com o código e a mensagem', async (_name, operation, meta) => {
		answer(operation, ERRORS, meta);

		const error = await failureOf(() => operation[4](client));

		expect(error).to.be.instanceOf(KonectyFieldNotReadableError);
		expect(error.code).to.equal(FIELD_NOT_READABLE);
		expect(error.message).to.equal(MESSAGE);
	});

	/* O mesmo caminho serve aos códigos que já tinham classe, e KPI e gráfico os descartavam */
	it.each(cases.map(({ operation, meta }) => [operation[0], operation, meta] as const))('%s lança também o erro de ordenação acima do teto', async (_name, operation, meta) => {
		answer(operation, [{ message: 'too many', code: 'SORT_ABOVE_MAX_PAGE_SIZE' }], meta);

		expect(await failureOf(() => operation[4](client))).to.be.instanceOf(KonectySortLimitError);
	});

	it.each(['getKpi', 'getGraph', 'getPivot', 'exportList', 'executeQueryJson', 'executeQuerySql'])('%s mantém o status na mensagem das outras falhas', async name => {
		const { operation, meta } = cases.find(({ operation: [operationName] }) => operationName === name)!;
		answer(operation, [{ message: 'no', code: 'FORBIDDEN' }], meta);

		const error = await failureOf(() => operation[4](client));

		expect(error).to.not.be.instanceOf(KonectyFieldNotReadableError);
		expect(error.message).to.include(String(operation[3]));
	});

	/* Os mesmos corpos de `test_unreadable_body_keeps_the_status_error` no SDK Python */
	it.each([
		['html', '<html>Bad Gateway</html>'],
		['list', '[]'],
		['null_meta', '{"_meta": null}'],
		['empty', ''],
		['code_not_text', '{"errors": [{"code": {}}]}'],
		['too_deep', '['.repeat(200_000)],
		['large', 'x'.repeat(5_000_000)],
	])('corpo sem erro legível (%s) mantém o status na mensagem', async (_name, body) => {
		server.use(rest.post(`${URL}/rest/query/json`, (_req, res, ctx) => res(ctx.status(502), ctx.body(body))));

		const error = await failureOf(() => client.executeQueryJson({ document: 'Product', filter } as never));

		expect(error.message).to.equal('502 - Bad Gateway');
	});

	it('lê os errors fora de _meta', async () => {
		server.use(
			rest.post(`${URL}/rest/query/json`, (_req, res, ctx) => res(ctx.status(400), ctx.json({ _meta: { success: false }, errors: ERRORS }))),
		);

		expect(await failureOf(() => client.executeQueryJson({ document: 'Product', filter } as never))).to.be.instanceOf(KonectyFieldNotReadableError);
	});

	it('find do client devolve o código em errors, e o do módulo lança', async () => {
		server.use(rest.get(`${URL}/rest/data/:document/find`, (_req, res, ctx) => res(ctx.status(400), ctx.json(BODY))));

		expect(await client.find('Product', { filter } as never)).to.deep.equal({ success: false, errors: ERRORS });

		const users = new UserModule({ endpoint: URL, accessKey: 'fake-key' });
		expect(await failureOf(() => users.find({ match: 'and', conditions: [] }))).to.be.instanceOf(KonectyFieldNotReadableError);
	});

	/* Lookup e pivô respondem a recusa em HTTP 200: o envelope chega inteiro a quem chama */
	it('lookup e getPivot devolvem o envelope que vem em HTTP 200', async () => {
		server.use(
			rest.get(`${URL}/rest/data/Product/lookup/contact`, (_req, res, ctx) => res(ctx.json(BODY))),
			rest.get(`${URL}/rest/data/Product/pivot`, (_req, res, ctx) => res(ctx.json(BODY))),
		);

		expect(await client.lookup('Product', 'contact', 'a')).to.deep.equal(BODY);
		expect(await client.getPivot('Product', pivotConfig as never)).to.deep.equal(BODY);
	});
});

describe('criação com chave que o módulo não tem', () => {
	it('devolve VALIDATION_ERROR e a mensagem do servidor', async () => {
		const errors = [{ message: '[Contact] Field agency._id does not exist', code: 'VALIDATION_ERROR' }];
		server.use(rest.post(`${URL}/rest/data/Contact`, (_req, res, ctx) => res(ctx.json({ success: false, errors }))));

		const client = new KonectyClient({ endpoint: URL, accessKey: 'fake-key' });

		expect(await client.create('Contact', { 'agency._id': 'a1' })).to.deep.equal({ success: false, errors });
	});
});
