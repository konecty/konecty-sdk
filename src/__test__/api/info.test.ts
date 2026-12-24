import { KonectyClient } from '@konecty/sdk/Client';

import { expect } from 'chai';
import Cookie from 'js-cookie';

import { rest } from 'msw';
import { server } from '../../__test__/setup-test';

jest.mock('js-cookie');

const mockedCookie = Cookie as jest.Mocked<typeof Cookie>;

import userInfoResponse from '../fixtures/konecty/user-info.json';

const mockIsBrowserGetter = jest.fn();
jest.mock('browser-or-node', () => ({
	...jest.requireActual('browser-or-node'),
	get isBrowser() {
		return mockIsBrowserGetter();
	},
}));

describe('Konecty User Infos', () => {
	it('Should return false to not logged user', async () => {
		// Arrange
		const konecty = new KonectyClient({ endpoint: 'http://localhost:3000' });

		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) => {
				return res.once(ctx.status(401), ctx.text(''));
			}),
		);

		// Act
		const { logged } = await konecty.info();

		// Assert
		expect(logged).to.be.false;
	});

	it('Should return login info for user in cookie', async () => {
		// Arrange

		// eslint-disable-next-line @typescript-eslint/ban-ts-comment
		// @ts-ignore
		mockedCookie.get.mockReturnValue('fake-key');
		mockIsBrowserGetter.mockReturnValue(true);

		const konecty = new KonectyClient({ endpoint: 'http://localhost:3000' });

		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) => {
				return res.once(ctx.status(200), ctx.json(userInfoResponse));
			}),
		);

		// Act

		const { logged, user } = await konecty.info();

		// Assert
		expect(logged).to.be.true;
		expect(user).to.be.deep.equals(userInfoResponse.user);
	});
});

/**
 * Regressão da Hub #4838: sob `HttpOnly` o `_authTokenId` some do `document.cookie`
 * mas continua sendo enviado pelo navegador. O cliente desistia antes de perguntar
 * ao servidor — e, quando perguntava, mandava a string `"undefined"` no header, que
 * o Konecty aceita como token válido e nunca chega a olhar o cookie
 * (`konecty/Konecty`, `src/imports/utils/sessionUtils.ts:4-38`).
 */
describe('Konecty User Infos — sessão por cookie HttpOnly', () => {
	it('Should ask the server when the browser cannot read the cookie', async () => {
		// Arrange — browser, cookie existe mas é HttpOnly: `Cookies.get` não o enxerga
		// eslint-disable-next-line @typescript-eslint/ban-ts-comment
		// @ts-ignore
		mockedCookie.get.mockReturnValue(undefined);
		mockIsBrowserGetter.mockReturnValue(true);

		const konecty = new KonectyClient({ endpoint: 'http://localhost:3000' });

		let authorization: string | null = 'REQUISICAO-NAO-FEITA';
		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) => {
				authorization = req.headers.get('authorization');
				return res.once(ctx.status(200), ctx.json(userInfoResponse));
			}),
		);

		// Act
		const { logged, user } = await konecty.info();

		// Assert — a requisição saiu e a sessão foi adotada
		expect(logged).to.be.true;
		expect(user).to.be.deep.equals(userInfoResponse.user);

		// ...e o header não envenenou o fallback de cookie do servidor
		expect(authorization).to.not.equal('undefined');
		expect(authorization ?? '').to.equal('');
	});

	it('Should not write a cookie it never read', async () => {
		// Arrange
		// eslint-disable-next-line @typescript-eslint/ban-ts-comment
		// @ts-ignore
		mockedCookie.get.mockReturnValue(undefined);
		mockIsBrowserGetter.mockReturnValue(true);

		const konecty = new KonectyClient({ endpoint: 'http://localhost:3000' });

		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) => {
				return res.once(ctx.status(200), ctx.json(userInfoResponse));
			}),
		);

		// Act
		await konecty.info();

		// Assert — sem token em mãos não há o que gravar; o navegador já tem o cookie
		expect((mockedCookie.set as jest.Mock).mock.calls.length).to.equal(0);
		expect(konecty.options.accessKey).to.be.undefined;
	});

	it('Should still short-circuit in Node, where there is no ambient cookie', async () => {
		// Arrange
		mockIsBrowserGetter.mockReturnValue(false);

		const handler = jest.fn();
		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) => {
				handler();
				return res.once(ctx.status(200), ctx.json(userInfoResponse));
			}),
		);

		const konecty = new KonectyClient({ endpoint: 'http://localhost:3000' });

		// Act
		const { logged } = await konecty.info();

		// Assert — nenhuma requisição inútil no caminho Node
		expect(logged).to.be.false;
		expect(handler.mock.calls.length).to.equal(0);
	});

	it('Should keep using an explicitly passed token', async () => {
		// Arrange
		mockIsBrowserGetter.mockReturnValue(true);

		const konecty = new KonectyClient({ endpoint: 'http://localhost:3000' });

		let authorization: string | null = null;
		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) => {
				authorization = req.headers.get('authorization');
				return res.once(ctx.status(200), ctx.json(userInfoResponse));
			}),
		);

		// Act
		const { logged } = await konecty.info('token-explicito', true);

		// Assert
		expect(logged).to.be.true;
		expect(authorization).to.equal('token-explicito');
		expect(konecty.options.accessKey).to.equal('token-explicito');
	});
});

/**
 * `user.redirectURL` (string ou null) entra no payload de `GET /rest/auth/info`
 * desde konecty/Konecty#426 (`src/imports/auth/info/index.ts`). A UI nova leva o
 * usuário até ele ao abrir a interface (konecty/Konecty#759).
 *
 * Paridade: `tests/test_user_info.py` no `konecty/konecty-sdk-python` usa a mesma
 * entrada e espera a mesma saída.
 */
describe('Konecty User Infos — redirectURL', () => {
	it.each([
		['/ui/Contact/view/abc123', '/ui/Contact/view/abc123'],
		[null, null],
	])('Should expose user.redirectURL = %p from the server payload', async (wire, expected) => {
		// Arrange
		mockIsBrowserGetter.mockReturnValue(false);

		const konecty = new KonectyClient({ endpoint: 'http://localhost:3000' });

		let authorization: string | null = null;
		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) => {
				authorization = req.headers.get('authorization');
				return res.once(ctx.status(200), ctx.json({ logged: true, user: { _id: 'user-1', name: 'Ana', redirectURL: wire } }));
			}),
		);

		// Act
		const { logged, user } = await konecty.info('fake-auth-id-not-a-real-token', true);

		// Assert — lido pelo tipo, não por `any`: sem o campo declarado o ts-jest reprova
		const redirectURL: string | null | undefined = user?.redirectURL;
		expect(logged).to.be.true;
		expect(authorization).to.equal('fake-auth-id-not-a-real-token');
		expect(redirectURL).to.equal(expected);
	});
});

/**
 * Sessão de suporte (`POST /api/auth/impersonate`): `user.impersonatedBy` e
 * `user.impersonationExpiresAt` entram no payload de `GET /rest/auth/info` e o SDK os repassa
 * sem alterar. Equivalente Python: tests/test_auth_impersonate.py::test_info_exposes_impersonation_fields
 */
describe('Konecty info (support session fields)', () => {
	it('Should return impersonatedBy and impersonationExpiresAt untouched', async () => {
		// Arrange
		const konecty = new KonectyClient({ endpoint: 'http://localhost:3000' });
		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) =>
				res.once(
					ctx.status(200),
					ctx.json({
						logged: true,
						user: {
							_id: 'fake-target-id',
							impersonatedBy: { _id: 'fake-admin-id', name: 'Admin Fake' },
							impersonationExpiresAt: '2099-01-01T01:00:00.000Z',
						},
					}),
				),
			),
		);

		// Act
		const info = await konecty.info('fake-support-auth-id');

		// Assert
		expect(info.user?.impersonatedBy).to.deep.equal({ _id: 'fake-admin-id', name: 'Admin Fake' });
		expect(info.user?.impersonationExpiresAt).to.equal('2099-01-01T01:00:00.000Z');
	});
});

/**
 * Hub #6715: `logged: false` sozinho é "não há sessão"; com `errors`, é "não deu para saber", e a sessão pode seguir
 * viva. Mesma entrada e mesma saída em `tests/test_user_info.py::test_info_tells_no_session_from_unknown` (SDK Python).
 */
describe('Konecty info (sem sessão ou não deu para saber)', () => {
	const down = { success: false, errors: [{ message: 'Internal server error', code: 'INTERNAL_ERROR' }] };

	it.each([
		['200 com logged: false', 200, JSON.stringify({ logged: false, user: null }), { logged: false, user: null }],
		['401 sem corpo', 401, '', { logged: false }],
		['401 com corpo', 401, JSON.stringify({ errors: [{ message: 'Unauthorized', code: 'UNAUTHORIZED' }] }), { logged: false }],
		['500 do Konecty com o banco fora', 500, JSON.stringify(down), { logged: false, errors: down.errors }],
		['502 do gateway, em HTML', 502, '<html></html>', { logged: false, errors: [{ message: '502 - Bad Gateway' }] }],
		[
			'502 que diz ser JSON e não é',
			502,
			'{upstream error',
			{ logged: false, errors: [{ message: '502 - Bad Gateway' }] },
		],
		[
			'429 sem código',
			429,
			JSON.stringify({ message: 'slow down' }),
			{ logged: false, errors: [{ message: '429 - Too Many Requests' }] },
		],
	])('%s', async (_case, status, body, expected) => {
		mockIsBrowserGetter.mockReturnValue(false);
		server.use(
			rest.get('http://localhost:3000/rest/auth/info', (req, res, ctx) =>
				res.once(
					ctx.status(status),
					ctx.set('Content-Type', body.startsWith('{') ? 'application/json' : 'text/html'),
					ctx.body(body),
				),
			),
		);

		const info = await new KonectyClient({ endpoint: 'http://localhost:3000' }).info('fake-auth-id');

		expect(info).to.deep.equal(expected);
	});
});
