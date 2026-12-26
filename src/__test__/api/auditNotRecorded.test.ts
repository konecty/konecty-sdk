import { AUDIT_NOT_RECORDED, KonectyAuditNotRecordedError, KonectyClient, konectyErrorFromErrors } from '@konecty/sdk/Client';
import { FilesManager } from '@konecty/sdk/FilesManager';
import { expect } from 'chai';
import NodeFormData from 'form-data';
import { rest } from 'msw';

import { server } from '../../__test__/setup-test';

/** O corpo é o do servidor. O mesmo, com as mesmas operações, está em `tests/test_audit_not_recorded.py` no SDK Python. */
const MESSAGE = 'The action was not performed because its audit record could not be saved. Nothing was changed; try again.';
const BODY = { success: false, errors: [{ message: MESSAGE, code: 'AUDIT_NOT_RECORDED' }] };
const URL = 'http://localhost:3000';

describe('auditoria não gravada (Hub #6105)', () => {
	const client = new KonectyClient({ endpoint: URL, accessKey: 'fake-key' });
	const ids = [{ _id: 'p1', _updatedAt: new Date(0) }];
	const answer = (method: 'post' | 'put' | 'delete', path: string, status = 503, body: object | string = BODY) =>
		server.use(
			rest[method](`${URL}${path}`, (_req, res, ctx) =>
				res(ctx.status(status), typeof body === 'string' ? ctx.text(body) : ctx.json(body)),
			),
		);

	const writes: Array<[string, 'post' | 'put' | 'delete', () => Promise<unknown>]> = [
		['create', 'post', () => client.create('Product', { name: 'a' })],
		['update', 'put', () => client.update('Product', { name: 'a' }, ids)],
		['delete', 'delete', () => client.delete('Product', ids)],
	];
	it.each(writes)('%s devolve o código e a mensagem do servidor', async (_name, method, run) => {
		answer(method, '/rest/data/Product');
		expect(await run()).to.deep.equal({ success: false, errors: [{ message: MESSAGE, code: AUDIT_NOT_RECORDED }] });
	});

	const throwing: Array<[string, 'post' | 'delete', string, () => Promise<unknown>]> = [
		['createComment', 'post', '/rest/comment/Product/p1', () => client.createComment('Product', 'p1', { text: 'oi' } as never)],
		['changeUserAdd', 'post', '/rest/changeUser/Product/add', () => client.changeUserAdd('Product', [] as never, [] as never)],
		['createSavedQuery', 'post', '/rest/query/saved', () => client.createSavedQuery({ name: 'q', query: {} })],
		['subscribe', 'post', '/rest/subscriptions/Product/p1', () => client.subscribe('Product', 'p1')],
	];
	it.each(throwing)('%s lança o erro próprio', async (_name, method, path, run) => {
		answer(method, path);
		const error = await run().then(
			() => undefined,
			(e: unknown) => e,
		);
		expect(error).to.be.instanceOf(KonectyAuditNotRecordedError);
		expect(error).to.include({ code: AUDIT_NOT_RECORDED, message: MESSAGE });
	});

	it.each([
		['503', 503],
		['200, na volta do servidor de arquivos', 200],
	])('envio e exclusão de arquivo devolvem o código com HTTP %s', async (_name, status) => {
		const files = new FilesManager({ endpoint: URL, accessKey: 'fake-key' }, {
			metaObject: 'Product',
			recordId: 'p1',
			fieldName: 'pictures',
			files: [],
		} as never);
		answer('post', '/rest/file/upload/ns/access/Product/p1/pictures', status);
		answer('delete', '/rest/file/delete/ns/access/Product/p1/pictures/a.txt', status);
		const form = new NodeFormData();
		form.append('file', 'x', 'a.txt');
		const refused = { success: false, errors: [{ message: MESSAGE, code: AUDIT_NOT_RECORDED }] };
		expect(await files.upload(form)).to.deep.equal(refused);
		expect(await files.deleteFile('a.txt')).to.deep.equal(refused);
	});

	it.each([
		...writes,
		['updateAccess', 'put', () => client.updateAccess('Product', 'Default', {} as never)] as typeof writes[number],
	])('%s: qualquer outra falha HTTP segue em texto, com o status', async (name, method, run) => {
		const path = name === 'updateAccess' ? '/rest/access/Product/Default' : '/rest/data/Product';
		answer(method, path, 503, 'x');
		expect(await run()).to.deep.equal({ success: false, errors: ['503 - Service Unavailable'] });
		answer(method, path, 403, { success: false, errors: [{ message: 'no', code: 'FORBIDDEN' }] });
		expect(await run()).to.deep.equal({ success: false, errors: ['403 - Forbidden'] });
	});

	it('updateAccess devolve o código', async () => {
		answer('put', '/rest/access/Product/Default');
		expect(await client.updateAccess('Product', 'Default', {} as never)).to.deep.equal({
			success: false,
			errors: [{ message: MESSAGE, code: AUDIT_NOT_RECORDED }],
		});
	});

	it('quem lança, sem o código, segue com o status', async () => {
		answer('post', '/rest/subscriptions/Product/p1', 503, 'x');
		const error = await client.subscribe('Product', 'p1').catch((e: Error) => e);
		expect(error).not.to.be.instanceOf(KonectyAuditNotRecordedError);
		expect((error as Error).message).to.equal('503 - Service Unavailable');
	});

	it('sem mensagem do servidor, o erro traz a dele', () => {
		expect(konectyErrorFromErrors([{ code: AUDIT_NOT_RECORDED } as never])).to.include({
			name: 'KonectyAuditNotRecordedError',
			message: 'The action was not performed because its audit record could not be saved',
		});
	});
});
