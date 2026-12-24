# 2026-12-24: conferência de conflito no `update`

- **`client.update(module, data, ids, { checkUpdatedAt: true })`** e **`module.update(data, ids, { checkUpdatedAt: true })`**: se um registro mudou depois do `_updatedAt` enviado, nada é gravado. `errors` traz `code: CONFLICT` e `recordId`.
- Sem a opção, o corpo enviado e o comportamento não mudam: a última gravação vence.
- Exige um Konecty com `data.update.checkUpdatedAt` em `GET /rest/features`.
- Paridade: `src/__test__/api/updateConflict.test.ts` e `tests/test_update_conflict.py` do SDK Python usam a mesma entrada.
