# `KonectyFieldNotReadableError` (2026-12-25)

O Konecty ganha o código `FIELD_NOT_READABLE`, da recusa do filtro ou da ordenação por um campo que o perfil não lê. O SDK
exporta a constante e a classe `KonectyFieldNotReadableError`. Quem recebe o erro em cada método está em
[api.md](../api.md#campo-que-o-perfil-não-lê).

- `getKpi`, `getGraph`, `getPivot`, `exportList`, `executeQueryJson` e `executeQuerySql` descartavam o corpo da falha. Agora
  lançam o erro próprio dos códigos que têm classe, também `KonectySortLimitError` e os de `within_radius`. As outras falhas
  seguem com `<status> - <texto>` na mensagem.
- Quem comparava a mensagem `400 - Bad Request` desses códigos passa a receber a do servidor: compare o `code`.
- A documentação avisa que o campo sem leitura não vem no `lookup`, e que `create` recusa chave com ponto.

Mudança equivalente no SDK Python, com os mesmos casos de teste.
