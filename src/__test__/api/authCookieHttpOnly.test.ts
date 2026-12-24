import { expect } from 'chai';
import Cookies from 'js-cookie';
import { rest } from 'msw';

import { KonectyClient } from '@konecty/sdk/Client';

import { server } from '../../__test__/setup-test';

/**
 * Konecty/Konecty#6627. Com `Namespace.authCookieHttpOnly`, o servidor grava o cookie de sessão e
 * avisa na resposta. O SDK no navegador gravava uma cópia legível, que desfaz a proteção.
 * O SDK Python cobre as mesmas respostas em `tests/test_auth_cookie_http_only.py`.
 */
jest.mock('browser-or-node', () => ({ isBrowser: true, isNode: false }));

const ENDPOINT = 'http://localhost:3000';
const AUTH_ID = 'not-a-real-auth-id';
const USER = { _id: 'fake-user-id', name: 'Jane Doe' };

const PATHS = {
	login: {
		handler: (extra: object) =>
			rest.post(`${ENDPOINT}/rest/auth/login`, (_req, res, ctx) =>
				res.once(ctx.json({ success: true, logged: true, authId: AUTH_ID, user: USER, ...extra })),
			),
		call: (konecty: KonectyClient) => konecty.login('jane', 'secret', { geolocation: { longitude: -46.63, latitude: -23.55 } }),
	},
	info: {
		handler: (extra: object) =>
			rest.get(`${ENDPOINT}/rest/auth/info`, (_req, res, ctx) => res.once(ctx.json({ logged: true, user: USER, ...extra }))),
		call: (konecty: KonectyClient) => konecty.info(AUTH_ID),
	},
	exchangeGoogleCode: {
		handler: (extra: object) =>
			rest.post(`${ENDPOINT}/api/auth/google/session`, (_req, res, ctx) =>
				res.once(ctx.json({ success: true, logged: true, authId: AUTH_ID, user: USER, ...extra })),
			),
		call: (konecty: KonectyClient) => konecty.exchangeGoogleCode('fake-code'),
	},
};

describe('authCookieHttpOnly no navegador', () => {
	let set: jest.SpyInstance;

	beforeEach(() => {
		set = jest.spyOn(Cookies, 'set').mockImplementation(() => undefined);
	});

	afterEach(() => set.mockRestore());

	(Object.keys(PATHS) as Array<keyof typeof PATHS>).forEach(path => {
		it(`Should not write the cookie on ${path} when the server owns it`, async () => {
			server.use(PATHS[path].handler({ authCookieHttpOnly: true }));
			const konecty = new KonectyClient({ endpoint: ENDPOINT });

			const result = await PATHS[path].call(konecty);

			expect(result.authCookieHttpOnly).to.equal(true);
			expect(konecty.options.accessKey).to.equal(AUTH_ID);
			expect(set.mock.calls).to.deep.equal([]);
		});

		it(`Should keep writing the cookie on ${path} without the option`, async () => {
			server.use(PATHS[path].handler({}));

			const result = await PATHS[path].call(new KonectyClient({ endpoint: ENDPOINT }));

			expect(result).to.not.have.property('authCookieHttpOnly');
			expect(set.mock.calls).to.deep.equal([['_authTokenId', AUTH_ID]]);
		});
	});
});
