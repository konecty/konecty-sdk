import { KonectyApiError, KonectyClient } from '@konecty/sdk/Client';
import { FilesManager } from '@konecty/sdk/FilesManager';
import { KonectyModule } from '@konecty/sdk/Module';
import { expect } from 'chai';
import NodeFormData from 'form-data';
import { rest } from 'msw';

import { server } from '../../__test__/setup-test';

/** Os corpos são os do servidor. Os mesmos, com as mesmas operações, estão em `tests/test_refusal_codes.py` no SDK Python. */
const REFUSALS: Array<[string, number, string]> = [
	['insufficient_scope', 403, 'The OAuth token does not have the scope this operation requires: write'],
	['session_required', 403, 'This route requires a user session; an OAuth token cannot be used'],
	['oauth_not_supported', 403, 'This route does not accept OAuth tokens'],
	['MALFORMED_REQUEST', 400, 'ids must be a list'],
	['A_CODE_THE_SDK_DOES_NOT_KNOW', 403, 'no'],
];
const UNCODED = { success: false, errors: [{ message: 'no' }] };
const CODE_NOT_TEXT = { success: false, errors: [{ message: 'no', code: {} }] };
const URL = 'http://localhost:3000';
const DATA = '/rest/data/Product';
const UPLOAD = '/rest/file/upload/ns/access/Product/p1/pictures';
const DELETE_FILE = '/rest/file/delete/ns/access/Product/p1/pictures/a.txt';

type Method = 'get' | 'post' | 'put' | 'delete';

const bodyOf = (code: string, message: string) => ({ success: false, error: code, error_description: message, errors: [{ message, code }] });

const answer = (method: Method, path: string, status: number, body: object | string) =>
	server.use(rest[method](`${URL}${path}`, (_req, res, ctx) => res(ctx.status(status), typeof body === 'string' ? ctx.text(body) : ctx.json(body))));

const caught = (run: () => Promise<unknown>): Promise<unknown> =>
	run().then(
		() => undefined,
		(error: unknown) => error,
	);

describe('código das recusas de gravação (Konecty #6741)', () => {
	const options = { endpoint: URL, accessKey: 'fake-key' };
	const client = new KonectyClient(options);
	const ids = [{ _id: 'p1', _updatedAt: new Date(0) }];
	const files = () => new FilesManager({ ...options }, { metaObject: 'Product', recordId: 'p1', fieldName: 'pictures', files: [] } as never);
	const upload = () => {
		const form = new NodeFormData();
		form.append('file', 'x', 'a.txt');
		return files().upload(form);
	};

	const returning: Array<[string, Method, string, () => Promise<unknown>]> = [
		['create', 'post', DATA, () => client.create('Product', { name: 'a' })],
		['update', 'put', DATA, () => client.update('Product', { name: 'a' }, ids)],
		['delete', 'delete', DATA, () => client.delete('Product', ids)],
		['updateAccess', 'put', '/rest/access/Product/Default', () => client.updateAccess('Product', 'Default', {} as never)],
	];
	const fileWrites: typeof returning = [
		['upload', 'post', UPLOAD, upload],
		['deleteFile', 'delete', DELETE_FILE, () => files().deleteFile('a.txt')],
	];
	const throwing: typeof returning = [
		['changeUserAdd', 'post', '/rest/changeUser/Product/add', () => client.changeUserAdd('Product', [], [])],
		['createComment', 'post', '/rest/comment/Product/p1', () => client.createComment('Product', 'p1', 'oi')],
		['subscribe', 'post', '/rest/subscriptions/Product/p1', () => client.subscribe('Product', 'p1')],
	];

	describe.each(REFUSALS)('%s', (code, status, message) => {
		it.each([...returning, ...fileWrites])('%s devolve o código e a mensagem do servidor', async (_name, method, path, run) => {
			answer(method, path, status, bodyOf(code, message));
			expect(await run()).to.deep.equal({ success: false, errors: [{ message, code }] });
		});

		it.each(throwing)('%s lança com o código, a mensagem e o status', async (_name, method, path, run) => {
			answer(method, path, status, bodyOf(code, message));
			const error = await caught(run);
			expect(error).to.be.instanceOf(KonectyApiError);
			expect(error).to.include({ name: 'KonectyApiError', code, status });
			expect((error as Error).message).to.equal(`${status} - ${status === 400 ? 'Bad Request' : 'Forbidden'}: ${message}`);
			expect((error as KonectyApiError).errors).to.deep.equal([{ message, code }]);
		});

		it('KonectyModule devolve na gravação e lança na leitura, com o código', async () => {
			const module = new KonectyModule({ name: 'Product', collection: 'data.Product', label: {}, plurals: {} } as never, options);
			answer('post', DATA, status, bodyOf(code, message));
			expect(await module.create({} as never)).to.deep.equal({ success: false, errors: [{ message, code }] });
			answer('get', `${DATA}/find`, status, bodyOf(code, message));
			expect(await caught(() => module.find({} as never))).to.include({ code, message });
		});
	});

	it.each([...returning, ...fileWrites])('%s: a recusa em HTTP 200 traz o mesmo erro', async (_name, method, path, run) => {
		answer(method, path, 200, bodyOf('insufficient_scope', 'no'));
		expect(await run()).to.deep.include({ success: false, errors: [{ message: 'no', code: 'insufficient_scope' }] });
	});

	it('todos os itens da resposta chegam, com os campos deles', async () => {
		const errors = [{ message: 'a' }, { message: 'b', code: 'CONFLICT', recordId: 'p1' }];
		answer('put', DATA, 409, { success: false, errors });
		expect(await client.update('Product', {}, ids)).to.deep.equal({ success: false, errors });
	});

	it.each(returning)('%s: sem código, segue o texto com o status', async (_name, method, path, run) => {
		for (const body of [UNCODED, CODE_NOT_TEXT, 'x', { success: false }]) {
			answer(method, path, 403, body);
			expect(await run()).to.deep.equal({ success: false, errors: ['403 - Forbidden'] });
		}
	});

	it.each(fileWrites)('%s: sem código, segue a mensagem com o status', async (_name, method, path, run) => {
		answer(method, path, 403, UNCODED);
		expect(await run()).to.deep.equal({ success: false, errors: [{ message: '403 - Forbidden' }] });
	});

	it.each(throwing)('%s: sem código, segue o Error com o status', async (_name, method, path, run) => {
		answer(method, path, 403, UNCODED);
		const error = await caught(run);
		expect(error).not.to.be.instanceOf(KonectyApiError);
		expect((error as Error).message).to.equal('403 - Forbidden');
	});

	it('o erro de rede segue em texto', async () => {
		server.use(rest.post(`${URL}${DATA}`, (_req, res) => res.networkError('down')));
		const { errors } = await client.create('Product', {});
		expect(errors?.[0]).to.be.a('string').and.to.contain('down');
	});

	it('sem mensagem do servidor, o erro traz o código', async () => {
		answer('post', '/rest/subscriptions/Product/p1', 403, { success: false, errors: [{ code: 'insufficient_scope' }] });
		expect(await caught(() => client.subscribe('Product', 'p1'))).to.include({ code: 'insufficient_scope', message: '403 - Forbidden: insufficient_scope' });
	});
});
