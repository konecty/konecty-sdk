# 2026-12-26: código das recusas do servidor (Konecty #6741)

- **`create`, `update`, `delete`, `updateAccess` e `FilesManager`**: a falha HTTP com `code` no corpo devolve os itens do servidor em `errors` (`{ message, code }`), o mesmo formato da recusa em HTTP 200. Antes vinha só `403 - Forbidden`.
- **Métodos que lançam** (troca de responsável, comentários, inscrições, notificações, consultas salvas, jobs de pivot): lançam `KonectyApiError`, com `code`, `errors` e `status`. A mensagem segue começando pelo status e agora termina com a do servidor: `403 - Forbidden: <mensagem>`.
- **Leituras de `KonectyModule`**: o erro lançado ganha `code` e `errors`; a mensagem não muda.
- **`impersonate`**: `session_required`, a recusa do token OAuth, chega em `code`. Antes virava `failed`.
- Sem `code` no corpo, nada muda.
- **Quem precisa agir:** quem comparava `errors[0]`, ou a mensagem inteira do erro lançado, com `403 - Forbidden` (ou outro status) numa resposta que traz `code` passa a comparar o `code`.
- Paridade: `src/__test__/api/refusalCodes.test.ts` e `tests/test_refusal_codes.py` do SDK Python usam a mesma entrada.
