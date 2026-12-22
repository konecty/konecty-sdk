/**
 * Confere a assinatura que o Konecty põe no webhook das regras `events[]` com `secret` (Konecty #6341):
 * `X-Konecty-Signature: sha256=<HMAC-SHA256 do corpo, em hexadecimal>`.
 *
 * Paridade com o SDK Python (`konecty-sdk-python`, `KonectySdkPython/lib/webhook_signature.py`): as mesmas
 * entradas dão o mesmo resultado — ver `src/__test__/events/verifyWebhookSignature.test.ts` e
 * `tests/test_webhook_signature.py`.
 */
import crypto from 'crypto';

/** Cabeçalho em que o Konecty manda a assinatura. */
export const KONECTY_SIGNATURE_HEADER = 'X-Konecty-Signature';

/**
 * `true` quando `signature` é a assinatura de `rawBody` com `secret`. Passe o corpo **cru**, os bytes que
 * chegaram: o JSON decodificado e serializado de novo pode mudar a ordem ou os espaços e não confere.
 * Assinatura ausente, vazia ou de outro formato dá `false`. A comparação leva o mesmo tempo para qualquer
 * assinatura do mesmo tamanho.
 */
export function verifyWebhookSignature(secret: string, rawBody: string | Uint8Array, signature: string | null | undefined): boolean {
	if (!secret || typeof signature !== 'string') {
		return false;
	}
	const expected = Buffer.from(`sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`);
	const received = Buffer.from(signature.trim().toLowerCase());
	return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}
