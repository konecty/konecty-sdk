# 2026-12-24: conferência de versão em `upsertMeta`

- **`readMeta`** devolve `version` ao lado de `data`, e **`upsertMeta(document, type, body, { expectedVersion })`** recusa a gravação se o metadado mudou depois dela: `errors` traz `code: CONFLICT` e `recordId`.
- Sem a opção, a URL e o comportamento não mudam: a última gravação vence.
- Exige um Konecty com `admin.meta.upsert.expectedVersion` em `GET /rest/features`.
- Paridade: `src/__test__/api/adminMeta.test.ts` e `tests/test_admin.py` do SDK Python conferem a mesma URL.
