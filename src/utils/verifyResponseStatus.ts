import { AUDIT_NOT_RECORDED, errorFromResponseBody, KonectyAuditNotRecordedError } from '@konecty/sdk/errors';
import { KonectyResult } from '@konecty/sdk/types/konectyReturn';

export default async function verifyResponseStatus<ResponseType extends Partial<KonectyResult>>(response: Response) {
	if (response.status >= 400) {
		throw errorFromResponseBody(response.status, response.statusText, await response.text());
	}

	const responseData = (await response.json()) as ResponseType;
	if (responseData.success === false) {
		// Com o storage `server`, a auditoria que falha na volta do servidor de arquivos vem em HTTP 200.
		const refusal = responseData.errors?.find(error => error.code === AUDIT_NOT_RECORDED);
		if (refusal != null) {
			throw new KonectyAuditNotRecordedError(refusal.message);
		}
		throw new Error(responseData.errors?.map(error => error.message).join(', '));
	}

	return responseData;
}
