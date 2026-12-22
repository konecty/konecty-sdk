/**
 * Paridade com o SDK Python: `tests/test_webhook_signature.py` (konecty-sdk-python) usa as mesmas entradas e
 * espera os mesmos resultados. O vetor é o mesmo que `__test__/lib/EventManager.test.ts` do Konecty fixa para o
 * lado que assina (#6341).
 */
import { KONECTY_SIGNATURE_HEADER, verifyWebhookSignature } from '../../sdk/webhookSignature';

const SEGREDO = 'segredo-de-teste';
const CORPO = '{"metaName":"Contact","operation":"update","eventId":"6f1c2a3b-0d4e-4f5a-9b6c-7d8e9f0a1b2c"}';
const ASSINATURA = 'sha256=3f73fbbcc3fe7e810f776c0e84d8d74b644aafd5d2fb0854f543c86c296eaab0';

describe('verifyWebhookSignature', () => {
	it('confere a assinatura do corpo com o segredo', () => {
		expect(verifyWebhookSignature(SEGREDO, CORPO, ASSINATURA)).toBe(true);
	});

	it('confere o corpo em bytes', () => {
		expect(verifyWebhookSignature(SEGREDO, new TextEncoder().encode(CORPO), ASSINATURA)).toBe(true);
	});

	it('aceita o hexadecimal em maiúsculas e espaço nas pontas', () => {
		expect(verifyWebhookSignature(SEGREDO, CORPO, ` ${ASSINATURA.toUpperCase().replace('SHA256=', 'sha256=')} `)).toBe(true);
	});

	it('recusa outro segredo', () => {
		expect(verifyWebhookSignature('outro-segredo', CORPO, ASSINATURA)).toBe(false);
	});

	it('recusa o corpo reserializado com outro espaçamento', () => {
		expect(verifyWebhookSignature(SEGREDO, JSON.stringify(JSON.parse(CORPO), null, 1), ASSINATURA)).toBe(false);
	});

	it('recusa assinatura ausente, vazia, sem prefixo ou truncada', () => {
		expect(verifyWebhookSignature(SEGREDO, CORPO, undefined)).toBe(false);
		expect(verifyWebhookSignature(SEGREDO, CORPO, null)).toBe(false);
		expect(verifyWebhookSignature(SEGREDO, CORPO, '')).toBe(false);
		expect(verifyWebhookSignature(SEGREDO, CORPO, ASSINATURA.slice('sha256='.length))).toBe(false);
		expect(verifyWebhookSignature(SEGREDO, CORPO, ASSINATURA.slice(0, -1))).toBe(false);
	});

	it('recusa segredo vazio', () => {
		expect(verifyWebhookSignature('', CORPO, ASSINATURA)).toBe(false);
	});

	it('expõe o nome do cabeçalho', () => {
		expect(KONECTY_SIGNATURE_HEADER).toBe('X-Konecty-Signature');
	});
});
