import { CONFLICT, KonectyClient } from '@konecty/sdk/Client';
import { expect } from 'chai';
import { WebElementModule } from '../fixtures/types/WebElement';

import { rest } from 'msw';
import { server } from '../../__test__/setup-test';

const ENDPOINT = 'http://localhost:3000';

/** Paridade com o SDK Python: `tests/test_update_conflict.py` usa a MESMA entrada e espera a MESMA saída. */
const UPDATED_AT = '2026-12-24T12:00:00.123Z';
const IDS = ['p1', 'p2'].map(_id => ({ _id, _updatedAt: new Date(UPDATED_AT) }));
const SENT_IDS = ['p1', 'p2'].map(_id => ({ _id, _updatedAt: { $date: UPDATED_AT } }));
const CONFLICT_BODY = {
	success: false,
	errors: ['p1', 'p2'].map(recordId => ({
		message: `[Produto] Record ${recordId} was changed after the given _updatedAt`,
		code: 'CONFLICT',
		recordId,
	})),
};

describe('conferência de conflito no update', () => {
	const client = new KonectyClient({ endpoint: ENDPOINT, accessKey: 'fake-key' });
	let sent: unknown;

	const answer = (body: object) =>
		server.use(
			rest.put(`${ENDPOINT}/rest/data/:module`, async (req, res, ctx) => {
				sent = await req.json();
				return res(ctx.json(body));
			}),
		);

	it('manda checkUpdatedAt só quando pedido', async () => {
		answer({ success: true, data: [] });

		await client.update('Product', { credits: 9 }, IDS);
		expect(sent).to.deep.equal({ ids: SENT_IDS, data: { credits: 9 } });

		await client.update('Product', { credits: 9 }, IDS, { checkUpdatedAt: false });
		expect(sent).to.deep.equal({ ids: SENT_IDS, data: { credits: 9 } });

		await client.update('Product', { credits: 9 }, IDS, { checkUpdatedAt: true });
		expect(sent).to.deep.equal({ ids: SENT_IDS, data: { credits: 9 }, checkUpdatedAt: true });
	});

	it('devolve o código e o recordId de cada registro que mudou', async () => {
		answer(CONFLICT_BODY);

		const result = await client.update('Product', { credits: 9 }, IDS, { checkUpdatedAt: true });

		expect(result).to.deep.equal(CONFLICT_BODY);
		expect(CONFLICT).to.equal('CONFLICT');
	});

	it('Module.update repassa a opção', async () => {
		KonectyClient.defaults.endpoint = ENDPOINT;
		KonectyClient.defaults.accessKey = 'fake-key';
		answer(CONFLICT_BODY);

		const result = await new WebElementModule().update({ slug: 'x' }, IDS, { checkUpdatedAt: true });

		expect(sent).to.deep.equal({ ids: SENT_IDS, data: { slug: 'x' }, checkUpdatedAt: true });
		expect(result.success).to.equal(false);
	});
});
