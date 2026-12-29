# EPI Reference: What Every Integration Shares

An EPI integration is an HTTP service that you build so that CommerceOS can work with a system of
yours: take a payment, read the balance of a gift card, identify a member. EPI is the External
Partner Interface: the Heads specification of the HTTP calls between CommerceOS and such a service.

Each kind of integration has a contract of its own, on a page of its own. This page holds what the
kinds share: the two directions, the four lifecycle endpoints, the context headers, the
configuration, the error body, the calls your integration may make on CommerceOS, and how an
integration is set up in CommerceOS.

The calls of section 7 are published as an OpenAPI 3.1 document:
[`epi/commerceos-openapi.yaml`](./epi/commerceos-openapi.yaml). The lifecycle endpoints, the context
headers, the configuration schema and the error body are in the document of each kind (section 1).

**Scopes.** The requests an administrator sends on this page need `integrations`: the integration,
its configurations, and `install`, `uninstall`, `configure` and `test` (`integrations:read` reads the
records). The `node` of a configuration is stored when the key also reads the organization, with
`org:read` for example
([Working with the Configuration Store](../../reference/working-with/configuration-store.md#epi-configurations)).
The integration's user and its OAuth2 client are written under `admin` with a
scope that reads the integration, `users:read` for example ([Users](../../reference/users.md#scopes)).
`org:read` reads a company and a store and not an integration: under `admin` and `org:read` without
`users:read`, the `POST /v1/users` that names the integration as its `agent` answers `400`
`Found no matching 'agent' using this index. Check identifiers.` and makes no user. The
calls of section 7 carry the token of the integration's own client, with the scope named beside each.

> **Current behavior.** A write that names an agent is not refused where the key reads no agent at all. Under `admin` with no scope that reads an agent, with `integrations` or without it, `POST /v1/users` answers `201` and makes the user without its `agent`: the install then answers `409` `Could not install integration '<name>'. No associated OAuth2 client found.` Under `integrations` alone, `POST /v1/epi-configurations` answers `201` and stores no `node`. Read `agent` and `node` in the answer of the write. It may change.

In the printed requests and answers of this page the host, the context id and the hash stand for
those of your tenant, and a key is shortened.

## 1. The Kinds

| Kind | What the integration does for the tenant | Root of its record | Reference | OpenAPI document |
|---|---|---|---|---|
| Payment | Takes a payment for a till: a card terminal, a phone wallet, an invoice | `/v1/payment-integrations` | [Payment EPI Reference](./payment-epi/reference.md) | [`payment-epi/epi-openapi.yaml`](./payment-epi/epi-openapi.yaml) |
| Wallet | Holds the balance of gift cards, vouchers and bonus checks in a system of another company | `/v1/wallet-integrations` | [Wallet EPI Reference](./wallet-epi.md) | [`wallet-epi/epi-openapi.yaml`](./wallet-epi/epi-openapi.yaml) |
| Loyalty | Identifies members, reserves their rewards and is told of their sales | `/v1/loyalty-integrations` | [Loyalty EPI Reference](./loyalty-epi.md) | [`loyalty-epi/epi-openapi.yaml`](./loyalty-epi/epi-openapi.yaml) |

An integration of any kind also reads at `/v1/epi-integrations`, as the same record. `install`,
`uninstall` and `test` work on both paths. Create an integration at the root of its kind, and use
`/v1/epi-integrations` to list the kinds together.

A new integration needs `identifiers.name` and `baseUrl`. Without the name a `POST` at the root of a
kind answers `400` `Missing name. Expected an identifiers object with a name property, containing the name of the payment integration`
(the last words name the kind), and without the address `400` `Missing baseUrl`, or
`Missing baseUrl for wallet integration` at the root of the wallet kind.

## 2. The Two Directions

**CommerceOS calls your integration.** Each call goes to the `baseUrl` of the integration's record
plus a fixed path. The calls carry no credential. Every call but three carries the context headers
of section 4, and nothing else says who calls: protect the endpoint at the network level. Give an
absolute `https` address that CommerceOS reaches as `baseUrl`. CommerceOS does not check the scheme:
it takes an `http` address and calls it.

A body that CommerceOS sends is JSON, and the request carries `Content-Type: text/plain;charset=UTF-8`:
parse the body as JSON whatever the header says. A JSON body parser that acts only on
`application/json` reads an empty body. A call with the context headers carries
`accept: application/json`, except the payment stream `PUT /payments/{paymentKey}`, which carries
`accept: text/event-stream`. The three calls without the context headers carry `accept: */*`.

**Your integration calls CommerceOS.** It calls `{cosBaseUrl}/api/v1/...` with the OAuth2 client that
it receives in the install payload (section 3). That client is the only credential of your
integration: it holds no API key. Section 7 has the calls every kind may make.

## 3. Lifecycle Endpoints

An integration of every kind serves these four. The first three carry no context headers, because
they run before any configuration exists.

| Call | Context headers | Request body | Answer | When |
|---|---|---|---|---|
| `POST {baseUrl}/install` | no | the install payload, below | any 2xx | the `install` action on the integration. On success the status becomes `Active`. A later install usually sends the same client again, and it can carry a new one: always store the client it sends, and drop any cached token |
| `POST {baseUrl}/uninstall` | no | empty | any 2xx | the `uninstall` action. The status becomes `Inactive`, also when the call fails |
| `GET {baseUrl}/config-schema` | no | none | your configuration schema, section 5 | every `install`, after `/install` answers 2xx, and again before every `configure`. CommerceOS stores the declaration |
| `POST {baseUrl}/test` | yes | none | JSON `true` | the `test` method of the integration, once for each configuration |

At `configure`, CommerceOS also makes one or more reads that are the kind's own, with the context of
the configuration. The page of each kind names them.

**The install payload.**

```json
{ "cosBaseUrl": "https://example.app.heads.com", "tokenUrl": "https://example.app.heads.com/oauth2/v1/token",
  "clientId": "partner-integration-client", "clientSecret": "<the client's secret>", "scope": "com.example.partner:write me" }
```

`scope` is the scope list of the integration's OAuth2 client, joined by spaces. The order of the
scopes in the string is not fixed: read it as a set. An install changes none of the client's scopes.
It creates the key-value store named by each `<name>:write` scope the client holds, where the tenant
has no config panel and no store of that name.

**When `POST /install` fails.** CommerceOS reads the status of the answer alone, not its body. The
`install` action answers `409`, and the integration stays as it was:

| Your integration | The `install` action answers `409` with |
|---|---|
| does not answer | `Could not install integration '<name>'. No answer from '<baseUrl>'. Check the URL and ensure that the integration is running.` |
| answers outside 2xx | `Could not install integration '<name>'. '<baseUrl>' answered <status>.`, with the status text of the answer after the status where the answer has one |

The integration's page in the back office shows the same message after its words for an install
error, `Install error:` on an English back office. The `install` action is also refused before
any call when the integration's user and its OAuth2 client are not in place:
[EPI Integrations & Configurations](./configuration.md#oauth2-client-prerequisites) has those refusals.

**When `GET /config-schema` fails.** Nothing fails: the `install` and the `configure` go through. An
answer outside 2xx, or one without a schema, leaves CommerceOS without a declaration of yours, and
a configuration then reads with a schema that CommerceOS makes from the stored values (section 5).

**What `POST /test` answers.** Answer the JSON literal `true`. The `test` method of the API
(section 8) reports `success` for any truthy JSON body (`"ok"`, `{}`, `1`, `[]`) and `fail` for
`false`, `null`, `0`, `""`, an empty body, a body that is not JSON, an answer outside 2xx and a call
that fails. The back office accepts only `true`. The page of the configuration in the back office
shows why a test failed, after `Test failed: `:

| Your answer to `POST /test` | The back office shows |
|---|---|
| 2xx with any other JSON (`false`, `null`, `0`, `""`, `"ok"`, `"true"`, `{}`, `1`, `[]`), or with an empty body | `The integration did not accept the configuration.` |
| 2xx with a body that is not JSON | the reason the body did not parse, `Unexpected token 'y', "yes" is not valid JSON` for the body `yes` |
| outside 2xx | the message of section 6, `InvalidKey: The API key is not valid` for the error body there |
| none: the call fails | `fetch failed` |

When the test fails for a reason you can name, an invalid value for example, answer
a non-2xx with an error body (section 6). The page of the integration shows `Failed` for the node, without
the reason. The `test` method of the API answers only `success` or `fail`
for each node, with no reason. Answer `false` only when you have nothing to say.

## 4. Context Headers

Every call but `POST /install`, `POST /uninstall` and `GET /config-schema` carries three headers,
and CommerceOS always sends all three. Check at least `X-EPI-Context-Config-Id`, and answer a call
without it `400` with an error body (section 6): only a caller that is not CommerceOS sends such a
call.

| Header | Value | Use |
|---|---|---|
| `X-EPI-Context-Config-Id` | the four-character id of the configuration | look the configuration up (section 7) |
| `X-EPI-Context-Config-Hash` | a SHA-256 of the configuration's values, URL-safe base64, 43 characters: the `configurationHash` that your read of the configuration answers (section 7) | cache key. A changed configuration has a new value |
| `X-EPI-Debug-Info` | JSON with `nodeName`, `baseUrl` and `name` | logging only. `nodeName` is the node of the call, for example the store of the till, and `name` the name of the integration |

The headers of one call:

```http
X-EPI-Context-Config-Id: v5EX
X-EPI-Context-Config-Hash: bjEusL05DLltlCH0iSqcWFAkurTdVlG7bHRMg9uaf0k
X-EPI-Debug-Info: {"nodeName":"Example Store","baseUrl":"https://partner.example.com/epi","name":"Partner"}
```

These are the headers of the `POST /test` for a store whose own configuration has no values: the id
and the hash are those of the company's configuration.

CommerceOS finds the configuration for the organization node of the call: the one on the node
itself, else the nearest one on a node above it. A configuration without values is passed over. So a
call for a store whose own configuration has no values, the `test` of that configuration included,
carries the id and the hash of the company's configuration, and `nodeName` still names the store.

## 5. Configuration

`GET {baseUrl}/config-schema` answers your *configuration schema*: the members that an administrator
fills in for your integration on an organization node, for example a merchant id and an
environment. It is not a JSON Schema. It is written in the notation of the type declarations of
the CommerceOS API: `schema` is a map of types by name, each with a `description` and `members`,
and `configurationType` names the type that the administrator's configuration is an instance of.
Each member has a `type` written as a short string. The formal shape is `ConfigSchema` in the
OpenAPI document of each kind (section 1).

```json
{ "schema": {
    "piggy configuration": {
      "description": { "en-US": "Merchant account at Piggy Bank", "sv-SE": "Handlarkonto hos Piggy Bank" },
      "members": {
        "merchantId":     { "type": "string", "title": { "en-US": "Merchant id", "sv-SE": "Handlar-id" } },
        "environment":    { "type": "'TEST' or 'LIVE'", "title": { "en-US": "Environment" }, "description": { "en-US": "TEST until go-live" } },
        "apiKey":         { "type": "secret", "title": { "en-US": "API key" } },
        "timeoutSeconds": { "type": "number?", "description": "Timeout in seconds" },
        "terminal":       { "type": "piggy terminal?", "title": { "en-US": "Terminal" } },
        "certificate":    { "type": "string?", "title": { "en-US": "Client certificate" }, "multiline": true } } },
    "piggy terminal": {
      "description": "A terminal",
      "members": { "host": { "type": "string", "description": "Host" }, "port": { "type": "number?", "description": "Port" } } } },
  "configurationType": "piggy configuration" }
```

`configurationType` must name one of the types. A type's `description` is optional: CommerceOS
fills in the type name. A nested group of members is a member whose `type` is another type of the
schema, `terminal` above; a list of groups is `piggy terminal[]`. A member has no `members` of its
own. A type name may contain spaces, and must not be the name of a type of the CommerceOS API
(`secret`, `string`, `product`): such a schema is refused.

**The `type` string.** One base and an optional `?`.

| Write | Meaning | The administrator gets |
|---|---|---|
| `string`, `number`, `boolean` | a scalar | a text input, a number input, a checkbox |
| `secret` | a string that CommerceOS masks outside your integration: `********` in the back office and on the administrative API, in clear on your read of section 7 | a password input. The stored value never reaches the browser, and saving the form with the input untouched keeps it |
| `'TEST' or 'LIVE'` | one of the quoted values. Two or more, joined by ` or ` only; `'fast' or 'slow' or null` for an optional one | a drop-down |
| `piggy terminal` | an instance of another type of the schema | a card with that type's members |
| `piggy terminal[]` | a list of them | a card with an *Add* button, one numbered card per row with a remove button |
| `string[]`, `number[]` | a list of scalars | one input per row, with add and remove |
| `object`, `object[]` | free-form JSON | a JSON text area |
| any of the above plus a trailing `?` | optional. Without `?` (or `or null`) the member is required: the form shows *Required* until it has a value. The API does not enforce the declaration: it stores a configuration without a required member, and a number for a `string` member, so check the values in `POST /test` | |

Nothing else: no `(read-only)`, no ` and `, and neither `|` nor `,` separates the values of a
union. The CommerceOS API uses the same notation in its own type declarations with a larger
grammar; a configuration schema uses this subset.

**Texts.** A type's `description` and a member's `title` and `description` are a string or a map
from locale to string, for example `{ "en-US": "The API key", "sv-SE": "API-nyckeln" }`. CommerceOS
keeps them as you declare them, and the back office shows the administrator's language: the exact
locale, then the same language, then `en-US`, then another English locale, then the first value.
The label of an input is `title`,
else `description`, else the member name. An input whose member has a `title` has an info icon beside
the label: pointing at it shows the `description`, or the title again where the member declares none.
A member whose type is another type of the schema is a card with the title as its heading, and has no
icon.

> **Current behavior.** An empty string is picked like any other value: an empty text for the administrator's locale gives an empty label, also where another locale has a text. Leave a locale out of the map where you have no text for it. It may change.

**`multiline`** on a `string` member makes the input a block of text, for a PEM certificate. A
`secret` is always a single-line password input, so a multi-line secret, a PEM private key for
example, has its line breaks turned into spaces when pasted, and is stored so: accept a single-line form of it, or type it `string`
with `multiline` when administrators may see it.

Answer `"members": {}` on the configuration type when your integration needs no configuration: the
back office then shows "The integration needs no configuration." instead of a form.

**What happens with the values.** They are stored as an *EPI configuration* on the organization node,
as a plain object keyed like the members of your configuration type. Your integration reads them at
`/v1/context/{configId}` (section 7) and cannot write them: a write of the values on that route is
`403` `This EPI configuration is read-only`, and the administrator changes them under
`/v1/epi-configurations`. Your read answers the values in clear, `secret` members included, with
`configurationType` and the `schema` as CommerceOS holds it. In that schema a stored value that your
declaration leaves out gets a member that CommerceOS makes from its name and its value (`string?`,
`number?`, `boolean?`, `string[]?`, or `secret?` when the name contains `secret`, `password`,
`token`, `apiKey`, `privateKey` or `certificate`, in any case). Where CommerceOS holds no
declaration of yours, the whole schema is made that way, as one type named `configuration`.

**The hash.** `configurationHash` in your read is the value of `X-EPI-Context-Config-Hash`: cache
the values by it. It is the hash of the values in clear, and a read that masks the `secret` members
answers the same hash.

Validate the values in `POST /test`: that is the administrator's check that the configuration works
against your system. Type your credentials `secret`. CommerceOS stores them, masks them for
administrators in the back office and on the administrative API, and shows them to your integration
alone. A credential that must never be stored by CommerceOS stays in your integration's environment.

> **See also:** [Working with the Configuration Store](../../reference/working-with/configuration-store.md#epi-configurations) owns the EPI configuration as a resource: its members, its scopes and its secrets.

## 6. Errors

A call that your integration cannot carry out answers a non-2xx status with this body:

```json
{ "errors": [ { "code": "InvalidKey", "message": "The API key is not valid" } ] }
```

| Member | Required | Meaning |
|---|---|---|
| `message` | yes | a human-readable description |
| `code` | no | a code of your own |
| `params` | no | positional parameters for a translated message |

CommerceOS reads every status outside 2xx the same way, so the choice of status is yours. It makes
one message of the body:

| The body of the answer | The message |
|---|---|
| `errors` with one item that has a `code` | `<code>: <message>` |
| `errors` with one item without a `code` | `<message>` |
| `errors` with several items | `Multiple errors occurred: ` and each item as above, joined with `; ` |
| `errors`, an empty list | `Error occurred without any details.` |
| JSON without `errors` | `Request failed: <status>.` |
| not JSON | `Request failed: <status>. Failed to parse error information: ` and the reason the body did not parse |

Where the message goes, to a cashier or into the answer of an API request, differs by kind and by
call: the page of each kind says it for its calls.

Four calls are exceptions:

- `POST /install`: the status alone is read (section 3).
- `POST /uninstall` and `GET /config-schema`: nothing of a failed answer is read (section 3).
- `POST /test`: the `test` method of the API reports any failure as `fail`, without the message. The
  back office shows the message on the page of the configuration (section 3).

An answer with a 2xx status and an empty body is taken as no value. Any other body of a 2xx answer
must be JSON.

> **Current behavior.** A read at `configure` that answers outside 2xx makes the `configure` action answer `500` with the message above in `details`. A read that answers 2xx with a body that is not the JSON the kind's page names, or that gets no answer, makes it answer `500` too, with a `details` that does not name the cause. For the `GET /methods` of a payment integration it is `(intermediate value) is not iterable` for an empty body, for a `204` and for the JSON bodies `{"a":1}`, `null` and `7`, `Cannot read properties of undefined (reading 'incoming')` for a JSON string such as `"text"`, the reason the body did not parse for a body that is not JSON, and `fetch failed` for a call without an answer. It may change.

## 7. Calls from Your Integration to CommerceOS

Every call goes to `{cosBaseUrl}/api{path}` with `Authorization: Bearer <token>`,
`content-type: application/json` and `accept: application/json`. `cosBaseUrl`, `tokenUrl`,
`clientId` and `clientSecret` come from the install payload (section 3). The token is a
client-credentials token for that client, and the scopes of the client bound what it can do. The
routes and the shapes of their requests and answers are in
[`epi/commerceos-openapi.yaml`](./epi/commerceos-openapi.yaml).

| Call | Scope | Use |
|---|---|---|
| `POST {tokenUrl}` | — | a client-credentials token. Cache it until `expires_in` |
| `GET /v1/context/{configId}` | `me` | the configuration for a context id (section 5), as the `EPI configuration` element: `identifiers` with `contextConfigId`, `configuration` in clear (left out until the administrator has saved values: read it as optional), `configurationHash`, `configurationType` and `schema`. An id that is not a configuration of yours answers `404`. The route is read-only |
| `GET`, `PUT`, `PATCH`, `DELETE /v1/context/kv/{store}/{key}` | `{store}:write` (`{store}:read` reads only) | your key-value store, for your own state. `store` is its name, three dot-separated parts such as `com.example.partner`. The administrator who creates your client puts the scope on it, and the install creates the store (section 3); a store that your client has no scope for answers `404`. A write replaces what is at the path, `PATCH` included; a body of `null` deletes; a key never written reads `200` `null`. This route does not list the keys: `GET /v1/context/kv/{store}` answers `{}` whatever the store holds, so keep your own index |

What a kind calls beyond these three is on the page of the kind. Other resources, the integration's
own record among them, are not available to the client unless an administrator gave it a scope for
them.

The token:

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&client_id=partner-integration-client&client_secret=<client secret>&scope=me%20com.example.partner:write"
```

Response `200`, shortened:

```jsonc
{ "token_type": "Bearer", "expires_in": 3599, "access_token": "eyJhbGciOiJF…", "scope": "me com.example.partner:write" }
```

The configuration for the context id of an incoming call:

```bash
curl -X GET -H "Authorization: Bearer <access token>" "https://example.app.heads.com/api/v1/context/v5EX"
```

Response `200`:

```json
{ "@type": "EPI configuration",
  "identifiers": { "@type": "EPI configuration identifiers", "key": "d1fb8732…", "contextConfigId": "v5EX", "com.example.configId": "partner-company" },
  "schema": { "@type": "type schema",
    "partner configuration": { "description": "Account at Partner", "members": {
      "merchantId": { "type": "string", "description": "Merchant id", "title": "Merchant id" },
      "apiKey": { "type": "secret", "description": "API key", "title": "API key" } } } },
  "configurationType": "partner configuration",
  "configuration": { "merchantId": "M-1001", "apiKey": "sk-test-1001" },
  "configurationHash": "bjEusL05DLltlCH0iSqcWFAkurTdVlG7bHRMg9uaf0k" }
```

Your key-value store. A write answers what it stored:

```bash
curl -X PUT -H "Authorization: Bearer <access token>" "https://example.app.heads.com/api/v1/context/kv/com.example.partner/session-1" \
  -H "Content-Type: application/json" \
  -d '{ "providerSessionId": "S-123", "state": "pending" }'
```

Response `200`:

```json
{ "providerSessionId": "S-123", "state": "pending" }
```

A read answers the same body with `200`:

```bash
curl -X GET -H "Authorization: Bearer <access token>" "https://example.app.heads.com/api/v1/context/kv/com.example.partner/session-1"
```

And the delete:

```bash
curl -X DELETE -H "Authorization: Bearer <access token>" "https://example.app.heads.com/api/v1/context/kv/com.example.partner/session-1"
```

Response `200`:

```json
{ "deletedCount": 1, "info": "Deleted 1 items" }
```

Read the configuration with nothing after its id: the id of an older configuration can end in `-`, and `-~` is read as part of the id, so `/v1/context/ab1-~just(configuration)` is a `404` ([gotcha 102](../../reference/common-gotchas.md#102-an-epi-configuration-id-ending-in---takes-no-path-operator)).

Read `scope` in the token answer. A requested scope that your client lacks is left out without an
error, so a missing store scope shows up as a `404` on the first state call, not at the token. A
request without `scope` gets every scope the client holds. A request naming a scope that does not
exist fails whole with `400` `invalid_scope`.

> **See also:** [Working with the Configuration Store](../../reference/working-with/configuration-store.md#key-value-stores) owns the key-value store, and has the administrator's route that lists its keys.

## 8. Set Up an Integration in CommerceOS

An administrator, or you on a test tenant, takes the same steps for every kind. In short:

1. **The record.** `POST` the integration at the root of its kind, with `identifiers.name` and `baseUrl` (section 1).
2. **The user and the client.** Create a user whose `agent` is the integration, with exactly one confidential OAuth2 client. The client's scopes are what your integration may do on CommerceOS (the table below).
3. **Install.** `PATCH` the integration with `{"install": true}`. CommerceOS calls `POST {baseUrl}/install` and `GET {baseUrl}/config-schema` (section 3).
4. **The configuration.** `POST /v1/epi-configurations` with the integration, an organization node and the values.
5. **Configure.** `PATCH` the configuration with `{"configure": true}`. CommerceOS reads `GET {baseUrl}/config-schema` again, then makes the kind's own reads and makes records of them (the table below).
6. **Test.** `POST` `true` to the `test` method of the integration. CommerceOS calls `POST {baseUrl}/test` once for each configuration, and answers `success` or `fail` for each node.

The test and its answer:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-integrations/name=Partner/test" \
  -H "Content-Type: application/json" \
  -d 'true'
```

Response `200`:

```json
{ "integrationName": "Partner", "configurationTests": { "Example AB": "success", "Example Store": "success" } }
```

The answer is keyed by node name. Two configured nodes with the same name share one entry, and the
one tested last wins. A node without a name is keyed `""`. The `test` method works on an integration
that is `Inactive` too. Sent `false` instead of `true`, it answers `200` `null` and calls nothing.

What differs by kind:

| Kind | Root | The scopes its client needs | What `configure` makes |
|---|---|---|---|
| Payment | `/v1/payment-integrations` | `me`, `orders.payments:write` with `payment-records:write`; `payment-means:read` where it sends `means` with a payment record | one payment method for each item of `GET /methods` |
| Wallet | `/v1/wallet-integrations` | `me` | one wallet provider and one payment method for each item of `GET /methods` |
| Loyalty | `/v1/loyalty-integrations` | `me`; `supply-chains:write` where it reads the customer of an `on-identify` call | one loyalty provider for each item of `GET /methods` |

An integration of any kind that keeps state on CommerceOS also needs `<name>:write` for its
key-value store (section 7).

> **See also:** [EPI Integrations & Configurations](./configuration.md#epi-integrations--configurations) owns these steps: each request in full, the client an integration needs, and what refuses an install. [Build a Payment Integration](./payment-epi.md#5-connect-it-to-commerceos) walks them for a payment integration, with the steps that put a method on a till.

## Related

- [Payment EPI Reference](./payment-epi/reference.md), [Build a Payment Integration](./payment-epi.md)
- [Wallet EPI Reference](./wallet-epi.md)
- [Loyalty EPI Reference](./loyalty-epi.md)
- [EPI Integrations & Configurations](./configuration.md#epi-integrations--configurations): the administrator's requests
- [Working with the Configuration Store](../../reference/working-with/configuration-store.md): EPI configurations and key-value stores as resources
- [Credentials](../../reference/credentials.md): OAuth2 clients and scopes
