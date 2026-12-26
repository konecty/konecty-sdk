# Referência da API do SDK e mapeamento para o CRM

Este documento descreve a API pública do Konecty SDK e o mapeamento de cada método para os endpoints REST do CRM Konecty. A implementação está em `src/sdk/Client.ts`, `src/sdk/Module.ts` e `src/sdk/FilesManager.ts`.

## Visão do fluxo

```mermaid
flowchart LR
  subgraph sdk [SDK]
    Client[KonectyClient]
    Module[KonectyModule]
    FM[FilesManager]
  end
  subgraph crm [CRM REST]
    rest_data["/rest/data/*"]
    rest_auth["/rest/auth/*"]
    rest_file["/rest/file/*"]
    rest_menu["/rest/menu/*"]
    rest_access["/rest/access/*"]
    api_meta["/api/*"]
  end
  Client --> rest_data
  Client --> rest_auth
  Client --> rest_menu
  Client --> rest_access
  Client --> api_meta
  Module --> Client
  FM --> rest_file
```

## Exportações principais

O pacote exporta: **KonectyClient** e opções/tipos de retorno (KonectyClientOptions, KonectyFindParams, KonectyFindResult, KonectyGetMetaResult, KonectyLoginResult, KonectyUserInfo, KonectyNextOnQueueResult, History); **KonectyModule** e tipos de módulo (ModuleConfig, KonectyDocument, Operator, Condition, filtros, ModuleActionResult, etc.); **FilesManager**; **User**, **Role**, **Group** (tipos e classes de módulo UserModule, RoleModule, GroupModule); **FieldOperators**; **CrossModuleQueryBuilder**, **CrossModuleRelationBuilder**, **createCrossModuleQuery**, **createCrossModuleRelation**; tipos em `types` e subpaths `types/metadata`, `types/access`, `types/filter`, `types/files`, `types/konectyReturn`, `types/crossModuleQuery` (CrossModuleQuery, CrossModuleRelation, CrossModuleAggregator, AggregatorName, etc.); **TypeUtils**.

## KonectyClient — mapeamento para o CRM

Cada método do KonectyClient utiliza o endpoint do CRM indicado. A base URL é a configurada em `endpoint` nas opções do cliente. O header `Authorization` é enviado com o valor de `accessKey` (token).

| Método do SDK | Método HTTP | Path no CRM |
|---------------|-------------|-------------|
| find | GET | /rest/data/:document/find |
| create | POST | /rest/data/:document |
| update | PUT | /rest/data/:document |
| delete | DELETE | /rest/data/:document |
| getHistory | GET | /rest/data/:document/:dataId/history |
| undoDreamItem | POST | /rest/dream-report/:activityId/items/:itemId/undo (só o dono do relatório do dream; devolve `{ success, data: { item } }` ou `{ success: false, errors }` com `code`) |
| login | POST | /rest/auth/login |
| logout | GET | /rest/auth/logout |
| info | GET | /rest/auth/info |
| getMenu | GET | /api/menu/:menu (main, user ou admin) |
| getListView | GET | /api/list-view/:document/:id |
| getDocumentNew | GET | /api/document/:name |
| getForm | GET | /api/form/:document/:id |
| getMetasByDocument | GET | /api/metas/:document |
| lookup | GET | /rest/data/:document/lookup/:field |
| getDocuments | GET | /rest/menu/documents |
| getDocument | GET | /rest/menu/documents/:name |
| getNextOnQueue | GET | /rest/data/Queue/queue/next/:queueId?active=&queueStatus=&exclude= (ver "Próximo da roleta" abaixo) |
| getAddressByZipCode | GET | /rest/dne/cep/:cep |
| getAccesses | GET | /rest/access/:document |
| getAccess | — | Derivado de getAccesses (filtra por nome do acesso). |
| updateAccess | PUT | /rest/access/:document/:accessName |
| findStream | GET | /rest/stream/:document/findStream |
| streamCount | GET | /rest/stream/:document/count |
| downloadFile | GET | /rest/file/:document/:code/:fieldName/:fileName |
| downloadImage | GET | /rest/image/:document/:recordId/:fieldName/:fileName ou /rest/image/:style/... (style: full, thumb, wm) |
| getKpi | GET | /rest/data/:document/kpi |
| exportList | GET | /rest/data/:document/list/:listName/:type (csv, xlsx, json) |
| getComments | GET | /rest/comment/:document/:dataId |
| createComment | POST | /rest/comment/:document/:dataId |
| updateComment | PUT | /rest/comment/:document/:dataId/:commentId |
| deleteComment | DELETE | /rest/comment/:document/:dataId/:commentId |
| searchCommentUsers | GET | /rest/comment/:document/:dataId/users/search |
| searchComments | GET | /rest/comment/:document/:dataId/search |
| getSubscriptionStatus | GET | /rest/subscriptions/:module/:dataId |
| subscribe | POST | /rest/subscriptions/:module/:dataId |
| unsubscribe | DELETE | /rest/subscriptions/:module/:dataId |
| listNotifications | GET | /rest/notifications |
| getUnreadNotificationCount | GET | /rest/notifications/unread-count |
| markNotificationRead | PUT | /rest/notifications/:id/read |
| markAllNotificationsRead | PUT | /rest/notifications/read-all |
| changeUserAdd, changeUserRemove, changeUserDefine, changeUserReplace, changeUserCountInactive, changeUserRemoveInactive, changeUserSetQueue | POST | /rest/changeUser/:document/:action |
| executeQueryJson | POST | /rest/query/json |
| executeQuerySql | POST | /rest/query/sql |
| listSavedQueries, getSavedQuery, createSavedQuery, updateSavedQuery, deleteSavedQuery, shareSavedQuery | GET/POST/PUT/DELETE/PATCH | /rest/query/saved, /rest/query/saved/:id, .../share |
| getGraph | GET | /rest/data/:document/graph |
| getPivot | GET | /rest/data/:document/pivot |
| createPivotJob | POST | /rest/pivot/jobs |
| getPivotJob | GET | /rest/pivot/jobs/:id |
| listPivotJobs | GET | /rest/pivot/jobs |
| getPivotJobResult | GET | /rest/pivot/jobs/:id/result |
| cancelPivotJob | DELETE | /rest/pivot/jobs/:id |
| runPivotJob | polling | POST /rest/pivot/jobs, GET /rest/pivot/jobs/:id, GET /rest/pivot/jobs/:id/result |
| impersonate | POST | /api/auth/impersonate |
| setCredential | PUT | /rest/data/:document/:id/credential/:field |
| removeCredential | DELETE | /rest/data/:document/:id/credential/:field |
| requestWithCredential | POST | /rest/data/:document/:id/credential/:field/request |
| rekeyCredentials | POST | /rest/credentials/rekey |
| createPat | POST | /rest/auth/pat |
| listPats | GET | /rest/auth/pat |
| revokePat | DELETE | /rest/auth/pat/:id |
| listAllPats | GET | /api/admin/pats |
| revokeUserPat | DELETE | /api/admin/pats/:userId/:patId |
| revokeLegacyToken | DELETE | /api/admin/legacy-tokens/:userId/:fingerprint |
| createServiceAccount | POST | /api/admin/service-accounts |
| listServiceAccounts | GET | /api/admin/service-accounts |
| updateServiceAccountAccess | PUT | /api/admin/service-accounts/:id/access |
| createServiceAccountPat | POST | /api/admin/service-accounts/:id/pats |
| checkAccess | POST | /api/access/check |

Parâmetros: find usa query string com filter, sort, limit, start, fields (serializados em JSON) e, opcionalmente, getTotal=false (ver "Busca sem contagem total" abaixo). findStream usa os mesmos parâmetros de find mais includeTotal (opcional); a resposta é NDJSON (uma linha JSON por registro); quando includeTotal é true, o total vem no header X-Total-Count. streamCount usa filter e opcionalmente displayName, displayType, sort, withDetailFields; retorna JSON com success e total. create envia o documento no body em JSON. update envia body com ids e data. delete envia body com ids. lookup usa query com search e opções de filtro/paginação. login envia user, password (hash MD5 e SHA256), geolocation e outros campos em application/x-www-form-urlencoded.

### Próximo da roleta

`getNextOnQueue(queueId, options?)` devolve o próximo corretor da roleta; o `_id` do User está em `result.user.user._id`. `options` é opcional e pula quem não passa, sem tirar a vez de ninguém:

- `active`: o `active` do corretor na roleta (QueueUser), não o do User;
- `queueStatus`: lista de `Available`, `Busy` e `Paused`;
- `exclude`: até 200 `_id` de **User**.

Lista vazia equivale a não filtrar. O método não lança: em falha devolve `{ success: false, errors }`, com o `code` do servidor. Quando ninguém passa nos filtros, `errors[0].code` é `QUEUE_NO_ELIGIBLE_USER`; os filtros exigem um Konecty que os conheça (um servidor anterior os ignora).

```ts
const next = await client.getNextOnQueue(queueId, { active: true, queueStatus: ['Available'], exclude: [userId] });
if (!next.success && next.errors?.[0].code === 'QUEUE_NO_ELIGIBLE_USER') { /* fallback */ }
```

## KonectyModule

A classe base KonectyModule (e as subclasses UserModule, RoleModule, GroupModule) delega ao KonectyClient. Os métodos e o endpoint correspondente:

- **findOne**: find com limit 1 → GET /rest/data/:document/find.
- **find**: find com opções → GET /rest/data/:document/find.
- **getHistory**: getHistory do client → GET /rest/data/:document/:dataId/history.
- **validate**: apenas local (validação de campos obrigatórios), não chama o CRM.
- **create**: create do client → POST /rest/data/:document.
- **update**: update do client → PUT /rest/data/:document. Aceita `{ checkUpdatedAt: true }` como terceiro argumento (ver "Conferência de conflito no update").
- **delete**: delete do client → DELETE /rest/data/:document.
- **lookup**: lookup do client → GET /rest/data/:document/lookup/:field.
- **filesManager**: retorna uma instância de FilesManager configurada para o módulo; não faz chamada direta.

O nome do documento usado nas rotas é o `name` do ModuleConfig (ex.: User, Role, Group).

### Conferência de conflito no update

Por padrão a última gravação vence: um `_updatedAt` antigo grava por cima do que outra pessoa gravou. Para recusar a
gravação quando o registro mudou depois da leitura, peça a conferência:

```ts
import { CONFLICT } from '@konecty/sdk';

const result = await client.update('Product', { credits: 9 }, [{ _id, _updatedAt }], { checkUpdatedAt: true });
const changed = result.errors?.filter(error => typeof error !== 'string' && error.code === CONFLICT); // cada um com recordId
```

- Um conflito e **nenhum** registro do pedido é gravado. Leia de novo e refaça a mudança sobre o valor atual.
- Para encadear, use o `_updatedAt` que volta em `data`.
- `code: INTERNAL_ERROR` e falha sem `code`, como a de rede, não dizem se a gravação aconteceu: leia o registro antes de repetir.
- Exige um Konecty com `data.update.checkUpdatedAt` em `GET /rest/features`. O anterior ignora a opção.

### Ordenação acima de 1000 registros

O Konecty recusa ordenação arbitrária quando `limit` passa de 1000 — e também no
caso sem limite (`limit: -1`). A resposta é HTTP 400 com o código
`SORT_ABOVE_MAX_PAGE_SIZE`. Antes de 2026-09 a API trocava o `sort` pedido por
`{_id: 1}` em silêncio e devolvia 200 com os dados fora de ordem.

O SDK levanta `KonectySortLimitError` (subclasse de `Error`, com `.code`), tanto
em `find`/`findOne` quanto nos caminhos de stream, preservando a mensagem do
servidor — que diz como corrigir a chamada:

```ts
import { KonectySortLimitError } from '@konecty/sdk/Client';

try {
    await module.find(filter, { sort: [{ property: 'name', direction: 'ASC' }], limit: 5000 });
} catch (error) {
    if (error instanceof KonectySortLimitError) {
        // ordene por _id (asc ou desc) e pagine por faixa de _id,
        // ou peça no máximo 1000 registros
    }
}
```

Ordenar por `_id` — ascendente **ou** descendente — é sempre aceito, em qualquer
volume, e é o caminho recomendado para leitura em volume. `sort` vazio (`[]`)
significa "sem ordenação" e não é recusado.

Equivalente Python: `KonectySortLimitError` em `KonectySdkPython.lib.exceptions`.

### Busca sem contagem total (`getTotal: false`)

Por padrão o Konecty conta quantos registros batem com o filtro e devolve o
número em `total` (em `KonectyModule.find`, `count`). Em coleções grandes essa
contagem é a parte cara da busca. Quando o total não é necessário — paginação
"carregar mais", rolagem infinita, "pegue os próximos N" — passe
`getTotal: false`: o servidor não conta e a resposta vem sem `total`.

```ts
// KonectyClient: `total` fica undefined
const page = await client.find('Contact', { filter, limit: 50, start: 100, getTotal: false });

// KonectyModule: o resultado não tem `count` (tipo FindResultWithoutCount)
const { data } = await contacts.find(filter, { limit: 50, start: 100, getTotal: false });
```

Só o desligamento vai para a rede: com `getTotal: false` o SDK acrescenta
`getTotal=false` à query; com `true` ou sem a opção nada é enviado e a URL é a
mesma de antes. Vale para `KonectyClient.find` e `KonectyModule.find`
(`findOne` não devolve total e segue inalterado).

Equivalente Python: `find(..., get_total=False)` / `find_sync(..., get_total=False)`.

## Filtro de busca por raio geográfico (`within_radius`)

Filtra registros cujo campo `address` esteja dentro de um raio, em **metros**, a
partir de um centro. O `term` é o campo `address` puro — o sufixo `.geolocation`
é acrescentado pelo servidor, não pelo cliente.

```ts
import { withinRadiusCondition } from '@konecty/sdk/Client';

// Porto Alegre, 5 km. As coordenadas vão NOMEADAS: não há ordem a errar.
const condition = withinRadiusCondition('address', { lat: -30.0346, lng: -51.2177, radius: 5000 });
// { term: 'address', operator: 'within_radius', value: { lat: -30.0346, lng: -51.2177, radius: 5000 } }

await module.find({ match: 'and', conditions: [condition] });
```

`lat` vai de -90 a 90 e `lng` de -180 a 180, ambos números finitos. A forma
antiga `{ center: [lng, lat], radius }` **deixou de existir**: o tipo não a
aceita, e o servidor recusa a chave `center` com `WITHIN_RADIUS_INVALID_VALUE`.

O centro também pode vir de outro registro — "perto do empreendimento X" — sem
uma ida e volta para descobrir as coordenadas antes:

```ts
withinRadiusCondition('address', {
    record: { document: 'Development', _id: '<id>', field: 'address' },
    radius: 2000,
});
```

O servidor lê o registro-centro sob controle de acesso completo. `field` é
obrigatório porque um documento pode ter mais de um campo `address`. As duas
formas — `lat`/`lng` e `record` — são mutuamente exclusivas.

### Distância (`_distance`) e ordenação por distância

Quando o filtro tem **exatamente um** `within_radius` habilitado no caminho AND
(fora de qualquer nó `or`), cada registro devolvido por `find` traz
`_distance`: a distância até o centro em **metros**, inteira. Com zero ou duas+
condições nessa posição, ou quando o usuário não pode ler o campo `address`, o
campo simplesmente não vem — não é erro. `_distance` é calculado, nunca gravado:
não o devolva num `update`.

```ts
import { DISTANCE_FIELD } from '@konecty/sdk/Client';

const { data } = await module.find(
    { match: 'and', conditions: [condition] },
    { sort: [{ property: DISTANCE_FIELD, direction: 'ASC' }] }, // mais perto primeiro
);
data[0]._distance; // 850
```

`DISTANCE_FIELD` é `'_distance'`, e o `sort` aceita esse `property` em qualquer
módulo. O `sort` vai ao servidor sem transformação; o empate é resolvido pelo
servidor por `_id`. Ordenar por distância segue o teto de página de qualquer
ordenação arbitrária (`SORT_ABOVE_MAX_PAGE_SIZE`).

### Códigos de erro

Chegam tipados, com a mensagem do servidor preservada — em HTTP 400 e também em
200 com `success: false` (servidores anteriores à mudança para 400):

| Código | Exceção | Quando |
| --- | --- | --- |
| `WITHIN_RADIUS_INVALID_VALUE` | `KonectyWithinRadiusValueError` | forma ou faixa do valor recusada (chave ausente ou desconhecida, `lat`/`lng` e `record` juntos, coordenada fora de faixa, string numérica, raio ≤ 0 ou acima do teto) |
| `WITHIN_RADIUS_CENTER_UNRESOLVED` | `KonectyWithinRadiusCenterError` | o registro-centro não existe, não é legível, ou não tem geolocalização |
| `DISTANCE_SORT_UNAVAILABLE` | `KonectyDistanceSortUnavailableError` | `sort` por `_distance` sem exatamente um `within_radius` no caminho AND, ou sem leitura (plena) do campo `address` |

O SDK **não** valida faixa nem teto de raio: quem decide é o servidor, e um
limite copiado aqui passaria a mentir assim que o backend mudasse.

#### `WITHIN_RADIUS_CENTER_UNRESOLVED`: o id de correlação é o caminho de suporte

Três causas produzem esse código — o registro-centro **não existe**, existe mas
**não é legível** para o usuário da requisição, ou é legível mas **não tem
geolocalização** gravada. A resposta não diz qual: distinguí-las transformaria o
filtro num oráculo, e quem não pode ler o registro descobriria se ele existe e
onde fica variando o raio até a resposta mudar.

A causa real fica no **log do servidor**, e a mensagem devolvida termina com o id
que aponta para a linha correspondente:

```
Could not resolve the center record for operator within_radius on term "address". Correlation id: 7b3f2a9c41d8
```

O id tem doze caracteres hexadecimais, ou 32 quando há tracing ativo (aí ele **é**
o `traceId` do span, e serve direto como chave de busca no log). O SDK entrega a
mensagem **inteira** em `error.message` — não a trunca nem a reescreve. Ao
reportar o problema, **mande o id**: sem ele não há como achar a linha, e o
suporte terá de pedir data, hora aproximada e namespace.

Nem toda mensagem com esse código traz um id. O mesmo código recusa também um
centro por referência que chega por um caminho que **não hidrata** — `update` e
`findById`, contra `find`, stream/export e lookup, que hidratam — e essa recusa
tem texto próprio, sem id:

```
Could not resolve the center record for operator within_radius on term "address". A center by record reference is resolved only on read paths (find, stream/export and lookup) and is not supported here.
```

Ou seja: ramifique pelo `.code`, e **mostre a mensagem** ao usuário em vez de
casar com o texto dela.

Equivalente Python: `within_radius_condition`, `DISTANCE_FIELD` e
`FilterOperator.WITHIN_RADIUS` em `KonectySdkPython.lib.filters`;
`KonectyWithinRadiusValueError`, `KonectyWithinRadiusCenterError` e
`KonectyDistanceSortUnavailableError` em `KonectySdkPython.lib.exceptions`.

## Stream (findStream e streamCount)

**findStream(module, options, includeTotal?)** — Retorna uma Promise que resolve em um objeto com **stream** (async generator de registros) e opcionalmente **total** (quando includeTotal é true, lido do header X-Total-Count). A resposta do CRM é NDJSON; cada linha é um registro. Reduz uso de memória em buscas grandes. O consumidor deve iterar com for await (const record of result.stream). Em caso de erro HTTP 4xx/5xx o método rejeita a Promise.

**streamCount(module, params)** — Retorna a contagem de registros que atendem ao filtro, sem trazer dados. Parâmetros: filter (obrigatório) e opcionalmente displayName, displayType, sort, withDetailFields. Retorno: { success: boolean, total: number }. Útil para paginação ou indicadores.

Caveats: não reutilizar o generator após consumo; em respostas muito longas o stream pode sofrer timeout no servidor.

## Download de arquivo e imagem

**downloadFile(document, recordCode, fieldName, fileName)** — GET /rest/file/:document/:code/:fieldName/:fileName. Retorna Promise\<ArrayBuffer\> com o conteúdo do arquivo. Em 4xx/5xx rejeita a Promise.

**downloadImage(document, recordId, fieldName, fileName, style?)** — Para imagem completa: GET /rest/image/:document/:recordId/:fieldName/:fileName. Com style (thumb ou wm): GET /rest/image/:style/... . style opcional: 'full' | 'thumb' | 'wm'. Retorna Promise\<ArrayBuffer\>. O consumidor pode gravar em arquivo ou converter para Blob/Data URL conforme o ambiente.

## KPI

**getKpi(module, kpiConfig, params?)** — GET /rest/data/:document/kpi. kpiConfig: { operation: 'count' | 'sum' | 'avg' | 'min' | 'max' | 'countDistinct', field?: string }. field é obrigatório para operações que não sejam count. params opcional: filter, sort, limit, start, fields, displayName, displayType, withDetailFields (mesmo padrão do find). Retorno: Promise\<{ success: true, value: number, count: number }\>. Em 4xx/5xx rejeita; 304 (Not Modified) rejeita com mensagem indicando uso de cache (ETag) pelo consumidor.

**exportList(module, listName, format, options?)** — GET /rest/data/:document/list/:listName/:type. format: 'csv' | 'xlsx' | 'json'. options: filter, sort, limit, start, fields, displayName, displayType, withDetailFields (opcional). Retorna Promise\<ArrayBuffer\> com o conteúdo do arquivo. 403 para permissão negada; 400 para tipo inválido.

## Query JSON (CrossModuleQuery) e builder tipado

**executeQueryJson(body)** — POST /rest/query/json. O body deve ser um **CrossModuleQuery** (documento primário, filter, fields, sort, limit, start, relations, groupBy, aggregators, includeTotal, includeMeta), alinhado ao schema do CRM Konecty.

Para construir a query de forma tipada e com IntelliSense, use o **CrossModuleQueryBuilder** e o **CrossModuleRelationBuilder**:

- **Tipos** (em `@konecty/sdk/types/crossModuleQuery` ou exportados pelo pacote): `CrossModuleQuery`, `CrossModuleRelation`, `CrossModuleAggregator`, `CrossModuleSortItem`, `CrossModuleJoinOn`, `AggregatorName`. Constantes: `MAX_RELATIONS`, `MAX_RELATION_LIMIT`, `DEFAULT_PRIMARY_LIMIT`, `DEFAULT_RELATION_LIMIT`.
- **CrossModuleQueryBuilder**: `createCrossModuleQuery(document?)` ou `new CrossModuleQueryBuilder(document?)`. Métodos fluentes: `document(name)`, `filter(f)`, `fields(s)`, `sort(s)`, `limit(n)`, `start(n)`, `groupBy(fields)`, `aggregator(alias, agg)`, `includeTotal(bool)`, `includeMeta(bool)`, `relation(rel)` ou `relation(document, lookup, configure?)`. `build()` retorna `CrossModuleQuery`.
- **CrossModuleRelationBuilder**: `createCrossModuleRelation(document, lookup)`. Métodos: `on(left, right)`, `filter(f)`, `fields(s)`, `sort(s)`, `limit(n)`, `start(n)`, `aggregator(alias, agg)` (obrigatório ao menos um), `relation(rel)` para aninhar relação já construída, `addNested(document, lookup, configure?)` para aninhar via callback. `build()` retorna `CrossModuleRelation`.

Aggregators: `aggregator` deve ser um de `'count' | 'countDistinct' | 'sum' | 'avg' | 'min' | 'max' | 'first' | 'last' | 'push' | 'addToSet'`; para sum/avg/min/max/countDistinct o campo pode ser indicado em `field`. Cada relação deve ter pelo menos um agregador. Limites: até `MAX_RELATIONS` (10) relações por nível; limit entre 1 e `MAX_RELATION_LIMIT`.

Exemplo com builder:

```ts
import { createCrossModuleQuery, KonectyClient } from '@konecty/sdk';

const query = createCrossModuleQuery('Contact')
  .filter({ match: 'and', conditions: [{ term: 'status', operator: 'equals', value: 'active' }] })
  .fields('name.full,code')
  .relation('Opportunity', 'contact', b => b.aggregator('count', { aggregator: 'count' }))
  .includeTotal(true)
  .build();

const client = new KonectyClient({ endpoint: '...', accessKey: '...' });
const { stream, total } = await client.executeQueryJson(query);
for await (const record of stream) { console.log(record); }
```

## Credenciais de conectores

O Konecty guarda o segredo que o servidor precisa usar (token OAuth com renovação, chave de API) de um campo do tipo `credential`, cifrado fora do registro (ADR-0031 do `konecty/Konecty`). O registro só mostra a presença `{ isSet, kind, updatedAt }`, e o segredo nunca volta ao chamador. Nenhum destes métodos lança: o chamador ramifica por `result.success`. A falha é `{ success: false, status, errors }`, com o `status` HTTP (`0` sem resposta) e o `errors[].code` de `CREDENTIAL_ERROR_CODES`, ou `failed` quando a resposta não traz um código dessa lista, o corpo não é JSON (o HTML de um gateway em 502/504) ou não houve resposta. A auditoria não gravada segue com `AUDIT_NOT_RECORDED`. Token OAuth (agente no `/mcp`) recebe `credential-oauth-forbidden`. Conflito com outra requisição (a credencial ou o registro mudou no meio) responde 409 `credential-conflict`: tente de novo. Resposta do servidor externo acima de 10 MB responde 502 `credential-response-too-large` (Hub #6709). Usar ou trocar a credencial exige poder editar o registro e o campo, com um acesso do próprio documento. A origem permitida é a de `allowedOrigins` ou, com `originFields`, a dos campos do registro (Hub #6557): se o conector do registro mudar, a chamada responde `credential-origin-not-allowed` até gravar a credencial de novo. Rede interna responde `credential-address-not-allowed`, e sessão de suporte, `IMPERSONATED_SESSION_FORBIDDEN`.

- **setCredential(document, recordId, field, input)** — PUT. `input` é `{ kind: 'apiKey', apiKey }` ou `{ kind: 'oauth2', accessToken, refreshToken?, expiresIn?, expiresAt?, tokenUrl?, clientId?, clientSecret? }`; `refreshToken` exige `tokenUrl` (numa origem permitida) e `clientId`. Retorna a presença.
- **removeCredential(document, recordId, field)** — DELETE. Apaga o segredo e limpa o campo.
- **requestWithCredential(document, recordId, field, { method?, url, headers?, body? })** — POST `.../request`. O Konecty chama o provedor (só origens permitidas, sem seguir redirect), renova o OAuth quando preciso e devolve `{ status, headers, body }` (`headers` traz `content-type`, `location` e os `responseHeaders` do campo), com qualquer valor do segredo trocado por `[redacted]`.
- **rekeyCredentials()** — POST /rest/credentials/rekey. Só admin. Recifra tudo com a chave atual e devolve `{ rekeyed, keyId }`.

## Personal Access Tokens e Service Accounts

Nenhum destes métodos lança em 4xx/5xx: o corpo de resposta do CRM já é um `{ success: true, data }` ou `{ success: false, errors: [{ message }] }`, então o chamador rami­fica por `result.success` em vez de capturar exceção.

**Self-service (própria conta, requer sessão/OAuth — nunca outro PAT):**

- **createPat(name, expiresAt?)** — POST /rest/auth/pat. `expiresAt` é uma string ISO opcional e deve estar no futuro. Retorna `{ success: true, data: { _id, token } }`; o `token` em claro só existe nesta resposta (show-once) — não é recuperável depois. Erros possíveis: nome inválido, papel do usuário fora do allowlist `mcpRoleIds` do Namespace, `expiresAt` no passado.
- **listPats()** — GET /rest/auth/pat. Retorna `{ success: true, data: PatEntry[] }`, cada entrada com `_id`, `name`, `createdAt`, `expiresAt`, `lastUsedAt` — nunca o `hashedToken`.
- **revokePat(id)** — DELETE /rest/auth/pat/:id. Escopado ao próprio usuário no CRM: um `id` de outro usuário sempre responde 404 (nunca revela se o PAT existe em outra conta).

**Admin (requer sessão de admin):**

- **listAllPats()** — GET /api/admin/pats. Retorna `{ success: true, data: { pats: PatSummary[], legacyTokens: LegacyTokenSummary[] } }` — todos os PATs e tokens perpétuos legados (`services.resume.loginTokens` sem `when`) do namespace. `LegacyTokenSummary` carrega um `fingerprint` estável, nunca o token em claro.
- **revokeUserPat(userId, patId)** — DELETE /api/admin/pats/:userId/:patId. Revoga o PAT de qualquer usuário. Chamado de `revokeUserPat` — não `revokePat` — porque esse nome já é o do método self-service acima, que opera sobre um recurso diferente (`id` escopado ao chamador, em vez de `userId` + `patId`). Nome alinhado ao `revoke_user_pat` do SDK Python.
- **revokeLegacyToken(userId, fingerprint)** — DELETE /api/admin/legacy-tokens/:userId/:fingerprint. `fingerprint` vem de `listAllPats`.
- **createServiceAccount(name, username, accessMap?, { capabilities?, group? })** — POST /api/admin/service-accounts. `accessMap` é `{ [document]: 'read' | 'readWrite' | { profile: '<nome>' } }`, em que `profile` é um perfil de acesso do próprio módulo (`<Documento>:access:<nome>`); `group` é `{ _id }` de um Group ativo e só entra na criação; antes de mandá-lo, confira se o `GET /rest/features` traz `admin.serviceAccounts.createWithGroup`, porque um CRM anterior ignora `group` sem erro. Perfil com `changePassword` é recusado (400), também quando vem do perfil próprio do módulo por `read` ou `readWrite`; documentos ausentes do mapa não têm acesso algum (o CRM aplica `{ defaults: false, ... }`). Retorna `{ success: true, data: { _id, username, role, group?, access, mcpRoleHint? } }` — `mcpRoleHint` aparece quando o papel ainda não está no allowlist `mcpRoleIds` do Namespace (acesso REST não é afetado).
- **listServiceAccounts()** — GET /api/admin/service-accounts. Retorna `{ success: true, data: ServiceAccountSummary[] }`, cada item com seus PATs (nunca `hashedToken`).
- **updateServiceAccountAccess(id, accessMap)** — PUT /api/admin/service-accounts/:id/access. Substitui o `access` inteiro — um documento removido do novo `accessMap` deixa de ter acesso, não fica obsoleto. Aceita `{ profile }` como na criação, mas o CRM recusa aqui o perfil que dá mais do que o `readWrite` naquele módulo (excluir, trocar o responsável, usar credencial, abrir campo que o `readWrite` fecha ou ter filtro diferente do dele numa ação que o perfil permite). Perfil que troca a senha de outra pessoa (`changePassword`) é recusado aqui como na criação, salvo o que a conta já tem naquele módulo. Erro 409: o mapa mudou durante a conferência; leia a conta de novo e repita.
- **createServiceAccountPat(id, name, expiresAt?)** — POST /api/admin/service-accounts/:id/pats. Cunha um PAT para uma service account em nome do admin; o CRM recusa se `id` não for uma service account (admin nunca cunha PAT para um usuário humano). Retorna `{ success: true, data: { _id, token } }` (show-once).

**Metadado com conferência de versão (sessão de admin):**

- **readMeta(document)** — GET /api/admin/meta/:document. Retorna `{ success: true, data, version }`; `version` é a do histórico (`0` sem histórico) e não vem com `METADATA_DIR` nem de servidor anterior.
- **upsertMeta(document, type, body, { expectedVersion? })** — PUT /api/admin/meta/:document/:type. Com `expectedVersion`, se o metadado mudou depois dessa versão nada é gravado, e `errors` traz `{ message, code: 'CONFLICT', recordId }`. Sem ela, a última gravação vence. `INTERNAL_ERROR` ou resposta perdida: leia antes de repetir, porque pode ter gravado. Um servidor anterior ignora a opção sem avisar; confira `admin.meta.upsert.expectedVersion` em `GET /rest/features`.

**Service account com a capacidade `checkAccess`:**

- **checkAccess({ userId, document, recordId, fields? })** — POST /api/access/check. Pergunta se outra pessoa pode ler e alterar um registro. Retorna `{ success: true, data: { canRead, canUpdate } }`. **Para autorizar uma ação, exija os dois valores e mande os `fields` dela**: um perfil pode alterar um registro que não lê, e sem `fields` o `canUpdate` só diz que há algum campo alterável. `success: false` é erro, não "não pode": 400, 401, 403, 404 (o registro não existe ou a conta não o lê) ou 500. A conta é criada com `createServiceAccount(name, username, accessMap, { capabilities: ['checkAccess'] })`.

## FilesManager

A classe FilesManager realiza upload e exclusão de arquivos. O reordenamento (reorder) é feito em memória no SDK; para persistir a nova ordem é necessário enviar os dados do registro ao CRM (update). Detalhes de uso em [FilesManager.md](FilesManager.md).

Mapeamento para o CRM:

| Ação | Método HTTP | Path no CRM (usado pelo SDK) |
|------|-------------|------------------------------|
| upload | POST | /rest/file/upload/ns/access/:document/:recordId ou :recordCode/:fieldName |
| delete | DELETE | /rest/file/delete/ns/access/:document/:recordId ou :recordCode/:fieldName/:fileName |

O SDK usa os literais `ns` e `access` como namespace e accessId. O CRM aceita outras variantes de path (com namespace e accessId explícitos ou omitidos); o SDK utiliza esta forma fixa. A base URL do FilesManager é `fileManager.providerUrl` das opções do cliente ou, se ausente, o `endpoint` do cliente.

## Endpoints do CRM não cobertos pelo SDK

A lista abaixo indica funcionalidades expostas pelo CRM que o SDK atualmente **não** implementa. Não assumir suporte a essas operações ao usar o SDK; para utilizá-las é necessário chamar a API do CRM diretamente ou estender o SDK.

- **Dados**: GET /rest/data/:document/:dataId (obter um registro por id); POST /rest/data/lead/save; POST /rest/data/:document/relations/:fieldName (e preview); GET /rest/data/:document/pivot, graph. Export list e KPI são cobertos por exportList e getKpi.
- **Stream**: GET /rest/stream/:document/find (find em modo stream; o SDK cobre findStream e count).
- **Processo**: POST /rest/process/submit.
- **Query**: POST /rest/query/json (consulta cross-module); POST /rest/query/sql; GET/POST/PUT/DELETE/PATCH /rest/query/saved e share; POST /rest/query/export/:format; GET /rest/query/explorer/modules.
- **Comentários, assinaturas, notificações, changeUser, query (JSON/SQL e saved), graph, pivot**: cobertos pelos métodos correspondentes do KonectyClient (getComments, createComment, …; getSubscriptionStatus, subscribe, unsubscribe; listNotifications, getUnreadNotificationCount, markNotificationRead, markAllNotificationsRead; changeUserAdd, …; executeQueryJson, executeQuerySql, listSavedQueries, …; getGraph, getPivot).
- **Auth**: POST /rest/auth/reset, setgeolocation; GET /rest/auth/setpassword/:userId/:password; POST /rest/auth/setRandomPasswordAndSendByEmail; GET /rest/auth/loginByUrl/:ns/:sessionId.
- **Arquivos**: API /rest/file2 (upload/delete com outro path). Download e image (GET) são cobertos por downloadFile e downloadImage.
- **DNE**: GET /rest/dne/BRA/:state/:city (e variantes com district, place, number, limit).
- **UI/Meta**: POST/DELETE /api/document/:id; GET /api/document/rebuild-references; GET/POST/PUT/DELETE /api/dashboards e rotas de widgets; GET /api/auth/login-options, POST request-otp, verify-otp; GET /api/info/logo; GET /api/translation/:lang.

Referência das rotas do CRM: repositório Konecty em `src/server/routes/rest/` e `src/server/routes/api/`.

## Auditoria de conta de serviço

O Konecty só faz a ação de uma conta de serviço depois de gravar a auditoria dela. Se não conseguir, responde HTTP 503 com o código `AUDIT_NOT_RECORDED`: nada foi gravado nem enviado, e o mesmo pedido pode ser repetido.

- `create`, `update`, `delete`, `updateAccess` e o `FilesManager` não lançam: o código vem em `errors[0].code`.
- Comentários, inscrições, notificações, troca de responsável, consultas salvas e jobs de pivot lançam `KonectyAuditNotRecordedError`, com `.code`.

```ts
import { AUDIT_NOT_RECORDED } from '@konecty/sdk/Client';

const result = await client.create('Contact', data);
const [error] = result.errors ?? [];
if (typeof error === 'object' && 'code' in error && error.code === AUDIT_NOT_RECORDED) { /* tente de novo */ }
```

O SDK não repete sozinho. O servidor anuncia a regra em `GET /rest/features` como `audit.serviceAccounts.blocking`. Equivalente Python: `KonectyAuditNotRecordedError` em `KonectySdkPython.lib.exceptions`.
