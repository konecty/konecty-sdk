import { errorFromResponseBody, hasCode, KonectyErrorItem, konectyErrorFromErrors } from '@konecty/sdk/errors';
import { KonectyResult } from '@konecty/sdk/types/konectyReturn';

export default async function verifyResponseStatus<ResponseType extends Partial<KonectyResult>>(response: Response) {
	if (response.status >= 400) {
		throw errorFromResponseBody(response.status, response.statusText, await response.text());
	}

	const responseData = (await response.json()) as ResponseType;
	if (responseData.success === false) {
		// A recusa da camada de dados, e a auditoria que falha na volta do servidor de arquivos, vêm em HTTP 200.
		if (responseData.errors?.some(hasCode)) {
			throw konectyErrorFromErrors(responseData.errors as KonectyErrorItem[]);
		}
		throw new Error(responseData.errors?.map(error => error.message).join(', '));
	}

	return responseData;
}
