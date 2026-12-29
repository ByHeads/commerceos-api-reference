# Working with the Configuration Store: `/v1/context`

This guide covers how an integration reads the configuration an administrator keeps for it and the state it keeps for itself: config panels, key-value stores and EPI configurations, all reached through one root, `/v1/context`. The administrator's side — creating a panel with its schema, creating a store, granting the scopes — is in [Configuration examples](../../guide/examples/configuration.md#config-panels).

---

## Overview

Three kinds of configuration live behind `/v1/context`, and each has a name or an id that is its path segment under the root:

| Kind | What it is | Who writes the definition | Reached at |
|---|---|---|---|
| **Config panel** | A named configuration document an administrator keeps for an integration: a type schema and the values that fit it. The back office renders the schema as a form | The administrator, under `/v1/config-panels` with the `config` scope | `/v1/context/<panel>` — the values only |
| **Key-value store** | A named bag of keys with any JSON value and no schema: a sync cursor, a feature flag, the state an integration keeps between calls | The administrator creates the store under `/v1/key-value-stores`; the integration writes the keys | `/v1/context/kv/<store>/<key>` |
| **EPI configuration** | The configuration of an EPI integration for one node | The administrator, under `/v1/epi-configurations` with the `integrations` scope | `/v1/context/<contextConfigId>` |

A panel's name and a store's name are [namespaced keys](../primitives.md#namespaced-key) — exactly three dot-separated parts, no dash in the first, at most 128 characters — and **one name is a panel or a store, never both**. An EPI configuration's `contextConfigId` is four characters.

The tenant's own settings — the e-mail provider, the purchasing settings, the numbering serials and the like — are not behind `/v1/context`: they are documents under `/v1/config`, read and written under the `config` scope. Their table and the rules of a write are in [Configuration examples → Config API](../../guide/examples/configuration.md#config-api-system-settings).

The route an integration uses is decided by the scopes on its OAuth2 client or API key: `<name>:read` or `<name>:write` for a panel or a store of that name, `me` for the integration's own EPI configuration, and the two broad administrative scopes `admin:read` (everything, secrets masked) and `admin` (everything, in clear). `read:api` does **not** reach `/v1/context` at all. The full table is under [Scopes](#scopes).

---

## The Context Root

`GET /v1/context` answers an `agent context` for the calling credential:

```bash
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context"
```
```json
{
  "@type": "agent context",
  "client": { "@type": "http client info", "source": "203.0.113.7", "host": "example.app.heads.com" },
  "kv": { "@type": "context key value stores", "com.example.settings": {} }
}
```

| Member | What it is |
|---|---|
| `client` | The calling HTTP client: its source address and the host it called |
| `webhook` | The running sync webhook, present only while a webhook's request is being resolved. Its `lastStart`, `name`, `attempts` and the rest are what the `{api/v1/context/webhook/…}` template variables read — see [Sync Webhooks → URL Template Variables](../sync-webhooks.md#url-template-variables) |
| `kv` | The key-value stores the caller's scopes reach, by name, each as `{}` — this route does not list a store's keys ([Key-Value Stores](#key-value-stores)) |

Config panels and EPI configurations are addressed by name or id directly under the root (`/v1/context/<panel>`, `/v1/context/<contextConfigId>`); the root does not enumerate them. A name the caller's scopes do not reach is a `404` wherever it is asked for, so a missing grant shows up on the first request to the panel or store, not at the token endpoint — read the `scope` of the token response ([Scopes](#scopes)).

---

## Config Panel Values

`GET /v1/context/<panel>` answers **the values only** — the object that is the panel's `configuration` on the administrator's route — with no `@type`, `identifiers`, `title`, `schema`, `configurationType` or `configurationHash`. Secrets are in clear under the panel's own scopes (see [Secrets](#secrets)).

```bash
# The values
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier"
# → { "apiKey": "k-1", "defaultService": "standard", "sender": { "name": "Example AB", "city": "Stockholm" }, "parcels": [{ "weightKg": 2 }] }

# One value, at any depth
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier/defaultService"
# → "standard"

# An array member is read with the collection operators; ~first of an empty match is 404
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier/parcels~where(weightKg=2)~first/weightKg"
# → 2

# Projection applies to the values object like to any document
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier~just(defaultService)"
# → { "defaultService": "standard" }
```

Writes, under `<panel>:write` or `admin`:

```bash
# Write the values that change. The body is merged into the values the panel holds:
# a member left out is kept, and the answer is every value after the write
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier" \
  -H "Content-Type: application/json" \
  -d '{"defaultService": "express"}'
# → { "apiKey": "k-1", "defaultService": "express", "sender": { "name": "Example AB", "city": "Stockholm" }, "parcels": [{ "weightKg": 2 }] }

# An object written to a group is merged into the group
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier/sender" \
  -H "Content-Type: application/json" \
  -d '{"city": "Göteborg"}'
# → { "name": "Example AB", "city": "Göteborg" }

# Replace one value and leave its siblings alone
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier/defaultService" \
  -H "Content-Type: application/json" \
  -d '"pickup"'
# → "pickup"

# null removes a member
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier" \
  -H "Content-Type: application/json" \
  -d '{"since": null}'
```

**A write is merged.**

- `PUT` and `PATCH` do the same thing: the values in the body are **merged into the values the panel holds**. A member the body names is set, a member it leaves out is kept, and a body of `{}` changes nothing.
- An object for a group is merged into the group the same way, in a body and at the group's own path.
- `null` for a member removes it. A list replaces the list. A single value at a member's path replaces that value and keeps its siblings; `DELETE` at the path removes it.
- The schema is checked on the merged whole. `null` for a `requiredOnCreate` member is `400 Missing required config panel member '<member>'`, and a value outside its declared type is `400 failed coercion` naming the member.
- The answer is the values after the write: in clear on this route, masked on the administrator's.
- A write carrying `********` where a `secret` member is expected keeps the stored secret, so a client can read the values back and write them again without knowing the secret. Where the secret holds nothing, `********` stores nothing.
- The administrator empties a panel's values on the administrator's route: `{"configuration": null}` on the panel, or a `PUT` of `null` at `/v1/config-panels/<name>/configuration`, answers `200` and the values are `{}`. A panel with a `requiredOnCreate` member refuses both (`400 Missing required config panel member '<member>'`). At `/v1/context/<panel>` a `PUT` of `null` at the panel is `403` `forbidden` with `details` `Panel scopes cannot create or delete panels`, as a `DELETE` is, under `<panel>:write` and under `admin` alike; under `<panel>:read` or `admin:read` it is `403` `This config panel is read-only`. The values stay as they were.

**Typed members.** A member is read and written as the type its schema declares: `"7"` written to a `number?` is stored as `7`, and a `date-time?` is stored and read back in UTC whatever offset it was written with. `GET <path>~metadata` answers the declared type and description of a member, a secret included, and of the values as a whole with every member, groups nested:

```bash
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/com.example.carrier/defaultService~metadata"
# → { "type": "'standard' or 'express' or 'pickup'", "description": "The service booked when the order names none." }
```

**A group that holds nothing, and a key the schema does not take.** The two read differently, so a misspelt key does not pass for a value that is not set:

| Path below the values | `GET` | `PUT` of a value | `PUT` of `null` | `DELETE` |
|---|---|---|---|---|
| A member of a group the schema declares and the panel holds no value in | `200` `null` | `200` with the value; the group is there afterwards | `204` | `200` `{"deletedCount": 0, "info": "Nothing happened"}` |
| A key the schema does not declare, at the top or inside a group | `404` | `404` | `404` | `200`, no body |

`~metadata` answers at the first and is `404` at the second. In a body, a key the schema does not declare is `400 Unknown config panel member '<key>'`, and inside a group `400 Unknown member '<key>' of '<type>'`.

**Lists.** A `PUT` or a `PATCH` of a list at its own path stores the list and answers it. `PUT` of `null` and `DELETE` at the path remove it (`DELETE` answers `{"deletedCount": 1, "info": "Deleted 1 items"}`); where no list is held, `PUT` of `null` answers `204`. A single value written to a list member of scalars is stored as a list of that value: `"one"` written to a `string[]?` member answers `200` `["one"]`. An object written to a list of objects is refused: `{"weightKg": 5}` to a `carrier parcel[]?` member answers `400` `Unknown member 'weightKg' of 'carrier parcel[]'`. Send the list.

**A write envelope at the path of one value.** At the path of one value a body of `@if`, `@value` and `@resolveValue` is a [write envelope](../resource-patterns.md#write-envelopes-if-resolvevalue-and-value): `{"@value": 6}` writes `6`, `{"@if": "false", "@value": 9}` writes nothing and answers the value held, `{"@value": null}` removes the value, and `$this` in a condition is the value held. It holds for a number, a text inside a group, a list and a secret. So a secret is made once, [at random](../overview.md#random-text-v1random), and kept:

```bash
# webhookKey is a member the schema types secret?, and the panel holds none:
# one is made and stored. Sent again, nothing changes
curl -g -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/webhookKey" \
  -H "Content-Type: application/json" \
  -d '{"@if": "!$this", "@resolveValue": "api/v1/random([0-9A-F]{16})"}'
# → "********"   and the panel's own scope reads "webhookKey": "AF27ED73D6CCBBF2"
```

Inside a body of values no envelope is applied: the keys are refused as keys the schema does not take, `400 Unknown config panel member '@if'` at the top, `400 Unknown member '@value' of 'number'` at a member and `400 Unknown member '@if' of '<type>'` in a group. Write the one value at its own path. The body of the panel itself on the administrator's route is an envelope position as any element's is: `PUT /v1/config-panels/<name>` with `{"@if": "false", "configuration": {…}}` writes nothing.
- `schema`, `configurationType`, `title` and `documentationUrl` are the administrator's members and have no place on this route: a body that carries them is read as values and refused by the schema (`400`). The administrator's full element is at `/v1/config-panels/<name>` ([Configuration examples → Config Panels](../../guide/examples/configuration.md#config-panels)).
- `DELETE /v1/context/<panel>` is a `403`: the panel is the administrator's. Under `<panel>:write` or `admin` the answer is `403 Panel scopes cannot create or delete panels` (`authorizedScopes: ["config"]`). Under `<panel>:read` or `admin:read` it is `403 This config panel is read-only` (`authorizedScopes: ["<panel>:write"]`).
- A name no panel has is `404 No config panel is named <name>`. A store's name at the root answers the same: stores are under `kv` ([below](#key-value-stores)).
- A panel whose values have never been written answers `{}`.
- `com.heads.i18n` is the name of the panel that says which countries a tenant is used in and which languages in each ([below](#the-countries-and-languages-panel-comheadsi18n)). Not every tenant has it: on one that does not, `GET /v1/context/com.heads.i18n` answers `404` `No config panel is named com.heads.i18n` like any other name no panel has, and `GET /v1/config-panels/com.heads.i18n` answers `200` `null`.

### The countries and languages panel: `com.heads.i18n`

The panel's title is "Countries and languages". Its values are a map from a country to a language to `true`: a country key is a `lowercase country code` (the two letters of ISO 3166-1 alpha-2 in lower case, as `se`), a language key is a `language code` (ISO 639-1 in lower case, as `sv`), and the value is a `boolean`. The panel's type is `i18n countries`, and a country's languages are an `i18n languages`; `GET /v1/context/com.heads.i18n~metadata` answers both with their descriptions. The scopes are a panel's ([Scopes](#scopes)). Under `read:api` alone the route is `404`.

```bash
# A tenant that has the panel and has written no country
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/context/com.heads.i18n"
# → {}

curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/context/com.heads.i18n" \
  -H "Content-Type: application/json" \
  -d '{"se": {"sv": true}, "fi": {"fi": true, "sv": true}}'
# → { "se": { "sv": true }, "fi": { "fi": true, "sv": true } }

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/context/com.heads.i18n/fi/sv"
# → true
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/context/com.heads.i18n/dk"
# → null
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/context/com.heads.i18n~entries~count"
# → 2
curl -g -u ":banana" "https://example.app.heads.com/api/v1/context/com.heads.i18n/*sv~entries~count(value)"
# → 2
```

- **`{}` is not "no panel".** The values read `{}` while no country is written, `~entries~count` answers `0` and `~entries~any` answers `false`. A tenant without the panel answers `404`. Ask `~entries~any` for "is a country set".
- **What is not there reads `200` `null`**: a country, a language, a language below a country that is not there.
- **Writes are merged, as for any panel.** A body adds its countries and languages to those held, `null` for a country or a language removes it, and `PUT …/dk/da` with `true` makes the country with the language.
- **A country may hold no language.** `"no": {}` is stored and `…/no` reads `{}`, which is not `null`.
- **A language written as `false` is stored and reads `false`.** `{"is not": null}` holds for it in [an assertion](../assert.md), and `…/*sv~entries~count(value)` does not count it. Remove a language with `null`.
- **`/*<language>~entries` has an entry for every country.** `…/*da~entries~any` answers `true` once the panel holds any country, with `"value": null` where the country lacks the language. `…/*da~entries~any(value)` answers whether a country uses it.
- **Asserted** with [`PUT /v1/assert`](../assert.md): `"api/v1/context/com.heads.i18n~entries~any": {"is": true}` holds from the first country on, and `"api/v1/context/com.heads.i18n/se": {"is not": null}` fails with `"was": null` until Sweden is written.
- **A key that is no code is refused.** In a body it is `400` `failed coercion` and nothing of the write is stored. The path of the refused key carries a caret:

```json
{
  "@type": "failed coercion",
  "error": "Invalid data format. A value could not be coerced to the expected target type.",
  "targetType": "lowercase country code",
  "failedCoercions": [
    { "success": false, "path": "^SE", "targetType": "lowercase country code", "inputValue": "SE",
      "inputType": "string", "message": "The input value was not a valid lowercase country code" }
  ],
  "suggestion": "Check 'failedCoercions' above. Somewhere in your input data one or more values could not be converted to their expected target types."
}
```

A language key is refused the same way (`"path": "se/^SV"`, `The key 'SV' is not a valid language code`), and so is a value that is no boolean (`"path": "se/sv"`). By its own path a refused key is `404`: `GET` and `PUT /v1/context/com.heads.i18n/SE`.

---

## Key-Value Stores

A store holds keys with any JSON value, no schema, each key written and read apart from the others. The route is `/v1/context/kv/<store>/<key>`; sub-paths of a value are addressable.

```bash
# The stores the caller reaches
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv"
# → { "@type": "context key value stores", "com.example.settings": {} }

# This route does not list a store's keys: the administrator's route does (below)
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings"
# → {}

# Store a document. The answer echoes the body
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/cursor" \
  -H "Content-Type: application/json" \
  -d '{"since": "2026-10-16T00:00:00Z", "nested": {"a": "b"}}'

# Read it back, whole or one sub-path
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/cursor"
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/cursor/nested/a"
# → "b"

# A write replaces what is at the path — nothing merges. PATCH does the same as PUT
curl -X PATCH -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/cursor" \
  -H "Content-Type: application/json" \
  -d '{"m": 2}'
# → { "m": 2 }   and the document now is exactly that

# Delete: DELETE, or PUT with a body of null. A key never written, or deleted, reads 200 null
curl -X DELETE -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/cursor"
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/cursor"
# → null
```

- **A write replaces what is at the path.** To change one field, write that field's own leaf.
- **Keys are not listed on this route.** `GET /v1/context/kv/<store>` is `{}` whatever the store holds, and `/v1/context/kv/<store>/keys` is the entry named `keys`, like any other. The administrator's route lists them: `GET /v1/key-value-stores/<store>/keys` ([below](#the-administrators-route-v1key-value-stores)).
- **`/v1/context/<store>/…` is `404`.** A namespaced key directly under the root is a panel's name only; the answer is `No config panel is named <store>`.
- **A store scope cannot create or delete the store.** `DELETE /v1/context/kv/<store>` is `403 Store scopes cannot create or delete stores`; `PUT /v1/context/kv/<new-name>` is `404`; `/v1/key-value-stores` and `/v1/config-panels` are `404` for it. A store nobody has created yet is `404` on every key, whatever scope the client holds — the administrator creates it ([Configuration examples → Key-Value Stores](../../guide/examples/configuration.md#key-value-stores)), or an EPI install does, for each `<name>:write` scope the integration's client holds where no panel or store has the name.
- **A read scope cannot write.** `<store>:read` answers a write with `403 This key-value store is read-only`.
- **A document is stored as sent.** The document under a key is stored and read back as it was written. An `@type` in it is data: it is not checked against any type and no member is dropped or converted because of it. The write envelope keys `@value`, `@if` and `@resolveValue` inside a document, or as the document, are data too, not directives — see [Resource Patterns](../resource-patterns.md#not-envelope-positions). Any other key that begins with `@` is `400` `unknown directive`.
- **A key cannot begin with `@`.** `PUT /v1/context/kv/<store>/%40z` is `400 A key of a key-value store cannot begin with '@': '@z'`, on both routes, and a path inside a document that ends in such a key is `400` `unknown directive`. A document may hold keys named `get`, `relationInfo`, `constructor`, `toString` or `hasOwnProperty`: they are stored and read as sent.
- **Lists.** A `PUT` or a `PATCH` of a list under a key, or inside a document, stores the list and answers it; `DELETE` and `PUT` of `null` at its path remove it. A single value written over a list is stored as sent. `POST` to a key that holds a document or nothing is `405` `method not available` (`POST is restricted to array types, found dynamic`). To a key that holds a list it answers `201` with the body, and the key then holds a list of that one element: what the list held before is gone. Write a list whole, with `PUT`.

### The administrator's route: `/v1/key-value-stores`

Under the `config` scope the same stores are elements of `/v1/key-value-stores`, and a key is read and written at `/v1/key-value-stores/<store>/<key>` as on the context route. Two things are on this route only.

**`/keys` lists the keys.** `GET /v1/key-value-stores/<store>/keys` answers the keys as an array of strings in alphabetical order:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.settings/keys"
# → ["banner", "list", "rollout"]
```

| Member of `key value store` | Type | What it is |
|---|---|---|
| `keys` | array of strings | The keys of the store's entries. Read it at `/<name>/keys`, with `~with(keys)` or with `~just(keys)`; a plain `GET` and `~withAll` leave it out |

`~with(keys)` adds the keys to the store and `~just(keys)` answers them alone, in the list of stores too. The member is read-only: a write at `/keys`, or of `keys` in the store's body, answers `200` and changes nothing. A store nobody made answers `null`. Because `/keys` is the list here, an entry named `keys` is read and written on the context route only. The keys can be [asserted](../assert.md): `"api/v1/key-value-stores/com.example.settings/keys": {"is": ["banner", "list", "rollout"]}`.

**The body of a store is read as an element's body.** `PUT` and `PATCH /v1/key-value-stores/<store>`, and `POST` and `PUT /v1/key-value-stores` with a list of stores, take the keys of the store as the members of the body, and the [write envelope](../resource-patterns.md#write-envelopes-if-resolvevalue-and-value) keys act there: `@if` decides whether the store is written, `@value` holds its keys, `@resolveValue` answers the body from a selector, and `$this` is the store.

- A body with some keys keeps the store's other keys. `null` for a key removes the key. Keys beside `@value` are merged with it.
- `{"@if": "false", …}` writes nothing and makes no store: `200` `null` (in a list `[null]`; a `POST` of one object `201` `null`).
- `"@if": "!$this"` with `@value` makes the store and its keys the first time and changes nothing after that.
- A `@resolveValue` whose selector builds an object fills the store, so one write stores several values made [at random](../overview.md#random-text-v1random).
- `PUT` of `null` at the store drops it: `200` `null`.

```bash
# Made once: sent again with "k": 2, the answer is the same and k is still 1
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"name": "com.example.once"}, "@if": "!$this", "@value": {"k": 1}}]'
# → [{ "@type": "key value store", "identifiers": { "@type": "key value store identifiers", "name": "com.example.once" } }]
```

Refusals of a store's body, each `400`: `'@if' expects a selector string, got number.`; `Invalid type annotation 'config panel'. Type is not assignable to 'key value store'` (an `@type` that is not the store's); `A key-value store's name cannot change`; and `unknown directive` for any other key that begins with `@`. On `/v1/context/kv/<store>` a body is not read this way: a write of the store itself there is `403 Store scopes cannot create or delete stores`.

---

## EPI Configurations

An EPI integration of any kind reads its own configuration at `GET /v1/context/<contextConfigId>` with its own token (scope `me`), and an administrator's `admin` or `admin:read` credential reads any. The answer is the **EPI configuration element**. Under the integration's own token it carries `identifiers` (with `contextConfigId`), `schema`, `configurationType`, `configuration` and `configurationHash`. `configuration` is left out while the administrator has not saved values yet, so read it as optional. `integration` and `node` are relations into `/v1/epi-integrations` and `/v1/agents`, and appear only for a caller whose scopes reach those collections as well (an administrator's key).

```bash
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/Ab_9"
```
```json
{
  "@type": "EPI configuration",
  "identifiers": { "@type": "EPI configuration identifiers", "key": "…", "contextConfigId": "Ab_9" },
  "configuration": { "merchantId": "m-1", "apiKey": "k-1" },
  "configurationHash": "tEEJCjTFLcZGeeTO3nsYt_HPadK11elfulR-AOlRtfo",
  "schema": { "…": "…" },
  "configurationType": "piggy configuration"
}
```

- `configuration` is in clear for the integration that owns it and under `admin`; masked under `admin:read`; absent until the administrator has saved values (the sample reads it as `const { configuration = {} } = …`). `configurationHash` is in the default answer and is the value CommerceOS sends as `X-EPI-Context-Config-Hash`; compare the two before re-reading. It is the hash of the values in clear, also in a read that masks the secrets.
- **The route is a read-only view.** Every write of the values under `/v1/context/<contextConfigId>` is `403 This EPI configuration is read-only`, for the integration that owns it, for `admin` and for a key with every scope alike. An empty `PUT {}` of the element there answers `200` and changes nothing. The values are written on the administrator's routes ([below](#writing-an-epi-configurations-values)).
- Creating, deleting or reassigning a configuration on this route is `403 Context scopes cannot create, delete or reassign EPI configurations`; that stays with the `integrations` scope on `/v1/epi-configurations`.
- Another integration's id is `404`. `/v1/context/config` and `/v1/context/config/<id>` are `404`.

> **Current behavior.** The answer to a write that changes `configuration` carries the `configurationHash` of the values before the write. Read the configuration again for the new hash. It may change.

> **Current behavior.** The `node` of a configuration is stored only when the key that writes it also reads the organization, with `org:read` or `users:read` beside `integrations` for example. Under `integrations` alone a `POST /v1/epi-configurations` with a `node` answers `201` and stores none: the `configure` of that configuration then answers `500` `EPI configuration not found. Could not find any defined EPI configuration from the node '' and integration '<name>'.`, and the `test` method reports the node `""` as `fail`. Read `node` in the answer of the write. It may change.

### Writing an EPI configuration's values

One configuration has three addresses, and its values are at `/configuration[/<member>…]` of each:

| Address | Scope | Values |
|---|---|---|
| `/v1/epi-configurations/<identifier>` | `integrations` reads and writes; `integrations:read` reads the element without `configuration` | Secrets masked |
| `/v1/payment-integrations/<integration>/configurations/<contextConfigId>` | the same | Secrets masked |
| `/v1/context/<contextConfigId>` | `me` (own), `admin`, `admin:read` (masked) | Read only |

On the first two:

- **Values are merged**, as a panel's are: a body keeps what it leaves out, `{}` changes nothing, `null` removes a member, and an object for a group is merged into the group. `PUT` and `PATCH` do the same.
- **`{"configuration": null}`** on the element, and a `PUT` of `null` or a `DELETE` at `…/configuration`, empty the values.
- **One member is written at its own path**: `PUT …/configuration/limit` with `7` answers `200` `7`. A list is written whole and answered as written, `DELETE` of a member removes it, a secret reads `********` on these two addresses and keeps its value when `********` is written, and `~metadata` answers the type of a member below the values.
- **A key the integration's types do not declare is stored**, in a body and by its path, where a panel refuses one. It is typed from its name and its value ([Secrets](#secrets)), and a value that does not fit that type is `400 failed coercion` naming the member.
- **The values are an object.** `1`, a list or a text in their place is `400 Expected a configuration object`, and nothing is stored.
- **A write envelope acts at the path of one value**, as in a panel: `{"@value": 6}` at `…/configuration/limit` writes `6`, and `{"@if": "false", "@value": 9}` writes nothing and answers the value held. It holds for a member the integration declares and for a key the configuration holds already. The body of the element is an envelope position too: `PUT /v1/epi-configurations/<identifier>` with `{"@if": "false", "configuration": {…}}` writes nothing.

> **Do not put `@if`, `@value` or `@resolveValue` in a body of values.** Inside a body of values no envelope is applied, and an EPI configuration does not refuse the keys as a panel does: `{"@if": "false", "limit": 9}` writes `limit` and stores a key named `@if` beside it. Write the one value at its own path.

```bash
# The configuration holds merchantId, apiKey, limit, regions and the group endpoint
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations/contextConfigId=Ab_9/configuration" \
  -H "Content-Type: application/json" \
  -d '{"endpoint": {"timeout": 30}}'
# → { "merchantId": "m-1", "apiKey": "********", "limit": 5, "regions": ["north"],
#     "endpoint": { "url": "https://a.example", "timeout": 30, "password": "********" } }

# The same write on the context route, as the integration that owns the configuration
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/Ab_9/configuration" \
  -H "Content-Type: application/json" \
  -d '{"merchantId": "x"}'
```

The second request answers `403`:

```json
{
  "@type": "forbidden",
  "error": "You are not authorized to perform this action.",
  "details": "This EPI configuration is read-only",
  "suggestion": "Try expanding the set of authorized scopes.",
  "authorizedScopes": ["integrations"]
}
```

The lifecycle around it — the schema the integration declares, install, configure — is in [Build a Payment Integration](../../guide/examples/payment-epi.md).

---

## Scopes

| Scope | Reaches under `/v1/context` | Creates or deletes a panel or store |
|---|---|---|
| `<name>:read` | The panel or store named `<name>`, read-only. A panel's secrets in clear. A write is `403 This config panel is read-only` / `403 This key-value store is read-only` | No |
| `<name>:write` | The same, read and write. Reads in clear | No (`403 Panel scopes cannot create or delete panels`, `403 Store scopes cannot create or delete stores`) |
| `me` | The integration's own EPI configuration, in clear, read only | No |
| `admin:read` | Every panel and store, read-only, **secrets masked `********`**; every EPI configuration masked | No. `/v1/config-panels` and `/v1/key-value-stores` are `404` |
| `admin` (part of `write:api`) | Every panel and store, in clear, read and write; every EPI configuration in clear, read only | No — that stays with `config` |
| `config` | Nothing under `/v1/context` on its own; the administrator's routes `/v1/config-panels` and `/v1/key-value-stores` | Yes |
| `read:api` | **Nothing** — `/v1/context` is `404` | No |

`<name>` is the panel's or store's name: a namespaced key of exactly three dot-separated parts, no dash in the first, at most 128 characters. The scope names are listed by the token endpoint like any other, and an administrator grants them on the integration's OAuth2 client or API key ([Credentials](../credentials.md)).

**A client-credentials token carries only the scopes its client holds.** The token endpoint narrows the request to them and the response's `scope` says what was granted:

| `scope` in the token request | Answer |
|---|---|
| `me com.example.settings:write` on a client that holds both | `200`, `"scope": "me com.example.settings:write"` |
| `me com.example.other:write` — a scope the client lacks, or the scope of a panel or store nobody has made | `200`, `"scope": "me"` — dropped silently; the first request to the store is `404` |
| `com.example.other:write` only | `200`, `"scope": ""` — and the API answers `401` to that token |
| none | `200` with every scope the client holds |
| `me kv` | `400 invalid_scope`, `"error_details": "Check the \`kv\` scope(s)"` — there is no `kv` scope |
| a scope name that is no scope, as `nonsense` | `400 invalid_scope` naming it |

So read `scope` in the token response and treat a missing store or panel scope as a configuration error. There is no `/v1/kv` (`404`).

---

## Secrets

A panel member typed `secret`, and a member of an EPI configuration the schema types `secret`, is stored by CommerceOS and shown back according to the caller:

| Caller | Reads |
|---|---|
| `<panel>:read`, `<panel>:write`, `admin`; the integration that owns an EPI configuration | The value in clear |
| `admin:read` | `********` |
| The administrator's routes `/v1/config-panels` and `/v1/epi-configurations`, under any scope | `********` |

A write that sends `********` back keeps the stored secret, on every route, and stores nothing where the secret holds nothing. `null` removes a secret, in a body and at the member's own path; a `requiredOnCreate` secret cannot be removed, and a panel created with `********` for one is `400 Missing required config panel member '<member>'`. `GET <member>~metadata` answers `"type": "secret?"` for a secret, and [an assertion](../assert.md#asserting-a-secret) compares a secret as the caller reads it.

**An EPI configuration types a key the integration does not declare from its name and its value.** A key whose name holds `secret`, `password`, `token`, `apiKey`, `privateKey` or `certificate` is a secret: it reads `********` on the administrator's routes and under `admin:read`, and in clear for the integration that owns the configuration and under `admin`. Any other key is typed from its value (a text, a number, a boolean, a list, a group).

```bash
# The integration declares no types; the administrator saves three values
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations/contextConfigId=Ab_9/configuration" \
  -H "Content-Type: application/json" \
  -d '{"merchantId": "m-1", "apiKey": "k-1", "nextPageToken": "p-2"}'
# → { "merchantId": "m-1", "apiKey": "********", "nextPageToken": "********" }

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations/contextConfigId=Ab_9/configuration/nextPageToken~metadata"
# → { "type": "secret?", "description": "nextPageToken" }
```

So an integration that declares no types names its secrets so that the name says so, and does not name a public value `…Token…`, `…Secret…` or `…Password…`: it would read `********` on every route but the integration's own. A config panel is not affected: every member of a panel is declared by its schema.

A sync webhook that names a panel member as a credential must read the panel **in clear**: under `admin:read` alone the run stops with a configuration error instead of sending `********` — see [Sync Webhooks → Configuration for a webhook](../sync-webhooks.md#configuration-for-a-webhook-config-panels).

### What reads in clear, and what does not

A panel's secrets and an EPI configuration's secrets are the two kinds the API reads in clear. Every other secret reads `********` on every route and under every scope, `admin` included.

One panel, `com.example.freight`, with a text `accountId` and a secret `apiKey`, on its two routes:

```bash
# A key with admin, or with com.example.freight:read or com.example.freight:write
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/context/com.example.freight"
# → { "accountId": "A-1", "apiKey": "k-123" }

# A key with admin:read
curl -X GET -u ":<key with admin:read>" "https://example.app.heads.com/api/v1/context/com.example.freight"
# → { "accountId": "A-1", "apiKey": "********" }

# A key with config, on the administrator's route
curl -X GET -u ":<key with config>" "https://example.app.heads.com/api/v1/config-panels/com.example.freight/configuration"
# → { "accountId": "A-1", "apiKey": "********" }
```

`config` alone does not reach `/v1/context` (`404`), and `admin` alone does not reach `/v1/config-panels` (`404`). `read:api` reaches neither.

So a secret is carried from one installation to another as follows:

| Secret | Read on the first installation | Written on the second |
|---|---|---|
| A panel's secret member | In clear: `GET /v1/context/<panel>` under `admin`, `<panel>:read` or `<panel>:write` | As any value, at `/v1/context/<panel>` or at `/v1/config-panels/<panel>/configuration` |
| An EPI configuration's secret | In clear: `GET /v1/context/<contextConfigId>` under `admin`, in `configuration` of the answer | At `/v1/epi-configurations/<identifier>/configuration` under `integrations` ([Writing an EPI configuration's values](#writing-an-epi-configurations-values)) |
| A user's password | Not by the API | The stored form the operator of the installation supplies, as [`passwordHash`](../credentials.md#a-stored-password-passwordhash); or the user chooses a new one from an invitation or a reset |
| An API key (`apiKey`), an OAuth2 client's `secret` | Not by the API | The value itself, from where it was first written. Both are stored as written. A key that another record of the installation holds is `409` `Another API key already holds this value.` |
| A `pin`, a scan `token` | Not by the API | The value itself. A PIN that another record holds is `409` `Another PIN already holds this value.` |
| A secret of a `/v1/config` document | Not by the API | The value itself, at its member's path or in the document |
| A secret of a sync webhook ([What a read shows of a secret](../sync-webhooks.md#what-a-read-shows-of-a-secret)) | Not by the API | The value itself; or name a panel member in its place, which is carried as the first row |

**The mask carries nothing.** A body read from one installation holds `********` where a secret is. Written to an installation that holds no such secret, it stores nothing, and the answer does not say so:

```bash
# /v1/config/retail was never written here. The body is a read from another installation
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/retail" \
  -H "Content-Type: application/json" \
  -d '{"username": "cos-integration", "password": "********", "importKey": "********"}'
# → 200  { "@type": "retail config", "username": "cos-integration" }

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/retail/password"
# → null
```

A panel made from such a body has no secret either, and where the secret is `requiredOnCreate` the panel is refused with `400 Missing required config panel member '<member>'`. Write the value read in clear instead:

```bash
# The values read at /v1/context/com.example.freight under admin, written to the second installation
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.freight/configuration" \
  -H "Content-Type: application/json" \
  -d '{"accountId": "A-1", "apiKey": "k-123"}'
# → { "accountId": "A-1", "apiKey": "********" }
```

A secret reads `********` where it is set and `null` at its own path where it is not, so `{"is not": null}` in [an assertion](../assert.md#asserting-a-secret) says whether a secret arrived. Its value can be asserted only where it reads in clear: `"api/v1/context/com.example.freight/apiKey": {"is": "k-123"}` under `admin`.

---

## Placeholders

`{<panel>/<member>}` anywhere in a request path, an operator argument, a `/v1/new` template, a sync webhook URL template, body selector or `then.set` target reads the member under the caller's scopes and substitutes it before the URL is parsed. It is shorthand for `{api/v1/context/<panel>/<member>}` — the same path as the route. There is no `/configuration/` segment in it.

```bash
# As a value
curl -g -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/new~with(region:'{com.example.carrier/defaultService}')"
# → { "region": "standard" }

# The long form, the same
curl -g -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/new~with(region:'{api/v1/context/com.example.carrier/defaultService}')"

# Percent-encoded braces are accepted, which is what most URL libraries send
curl -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/new~with(region:'%7Bcom.example.carrier/defaultService%7D')"
```

| Case | Resolves to |
|---|---|
| The member exists and the scopes reach the panel | Its value |
| The member does not exist on a panel the scopes reach, or the scopes do not reach the panel | The text `null` — the request goes on |
| No panel has the name, under `admin` or `admin:read` | `404` `No config panel is named <name>`, strict or not, in the short form and the long, where the placeholder stands in the path of a request. In a selector of a mapped type the short form reads `null` and only the long form answers `404` ([Mapped Types](../mapped-types.md#6-context-references)); in a sync webhook the run fails ([Sync Webhooks](../sync-webhooks.md#configuration-for-a-webhook-config-panels)) |
| `{<panel>/<member>!}` — strict — and the member resolves to nothing | `400 Placeholder {<panel>/<member>} resolved to nothing (strict)` |
| A `secret` member under `admin:read` alone | `********` — a URL template still interpolates the mask |
| A `secret` member under the panel's own scope or `admin` | The value in clear |

A `receive` reference on a sync webhook (`pathToken`, `verification.secret`) and the credential members of `auth` keep the bare `<panel>/<member>` form without braces — see [Sync Webhooks](../sync-webhooks.md#configuration-for-a-webhook-config-panels).

---

## Refusals

| Request | Answer |
|---|---|
| `GET /v1/context` under `read:api` | `404` |
| `GET /v1/context/<name>`, no panel of that name | `404 No config panel is named <name>` — a store's name answers this too |
| `GET /v1/context/<panel>` under a scope that does not reach it | `404` |
| `GET /v1/context/kv/<store>/<key>`, a store the scopes do not reach or nobody created | `404` |
| A write under `<panel>:read` / `admin:read` | `403 This config panel is read-only`, `authorizedScopes: ["<panel>:write"]` |
| A write under `<store>:read` / `admin:read` | `403 This key-value store is read-only`, `authorizedScopes: ["<store>:write"]` |
| `DELETE /v1/context/<panel>` under `<panel>:write` or `admin` | `403 Panel scopes cannot create or delete panels`, `authorizedScopes: ["config"]` |
| `DELETE /v1/context/<panel>` under `<panel>:read` or `admin:read` | `403 This config panel is read-only`, `authorizedScopes: ["<panel>:write"]` |
| `DELETE /v1/context/kv/<store>` | `403 Store scopes cannot create or delete stores`, `authorizedScopes: ["config"]` |
| `PUT /v1/context/<panel>` with `null` for a required member | `400 Missing required config panel member '<member>'` — a member the body leaves out is kept, and the write answers `200` |
| `PUT /v1/context/<panel>/<member>` with a value outside its type | `400 failed coercion` naming the member |
| `PUT` of `null` at `/v1/context/<panel>` under `<panel>:write` or `admin` | `403 Panel scopes cannot create or delete panels`, `authorizedScopes: ["config"]` |
| `PUT` of `null` at `/v1/context/<panel>` under `<panel>:read` or `admin:read` | `403 This config panel is read-only`, `authorizedScopes: ["<panel>:write"]` |
| A `GET`, a `PUT` or a `PATCH` at `/v1/context/<panel>/<key>`, a key the schema does not declare | `404`. A `DELETE` there answers `200` with no body and removes nothing |
| A body of values with a key the schema does not declare | `400 Unknown config panel member '<key>'`; inside a group `400 Unknown member '<key>' of '<type>'` |
| A body of values that carries `@if`, `@value` or `@resolveValue` | `400 Unknown config panel member '@if'`; at a member `400 Unknown member '@value' of '<type>'` |
| `null` under `@value` or `@if` in a body of values | `400 Unknown member '@value'`, `400 Unknown member '@if'` |
| `PUT /v1/context/kv/<store>/%40z` | `400 A key of a key-value store cannot begin with '@': '@z'` |
| A document with a key that begins with `@` and is none of `@if`, `@value`, `@resolveValue` | `400` `unknown directive` |
| `POST /v1/context/kv/<store>/<key>`, a key that holds no list | `405 POST is restricted to array types, found dynamic` |
| A write to `/v1/context/<contextConfigId>/configuration` or below it, under any scope that reads the configuration there | `403 This EPI configuration is read-only`, `authorizedScopes: ["integrations"]` |
| `DELETE /v1/context/<contextConfigId>`, or a write of its `node` or `integration` | `403 Context scopes cannot create, delete or reassign EPI configurations` |
| `/v1/context/config/<id>`, `/v1/kv/…` | `404` |
| A token request naming `kv` | `400 invalid_scope` |

---

## Endpoint Matrix

| Need | Method | Path | Scope |
|---|---|---|---|
| The root | GET | `/v1/context` | any scope that reaches something under it |
| A panel's values | GET | `/v1/context/<panel>` | `<panel>:read`, `<panel>:write`, `admin:read` (masked), `admin` |
| One value | GET | `/v1/context/<panel>/<member>[/<path>]` | same |
| Merge values into the ones held | PUT, PATCH | `/v1/context/<panel>` | `<panel>:write`, `admin` |
| Replace or remove one value; merge into a group | PUT, PATCH, DELETE | `/v1/context/<panel>/<member>` | same |
| The type of a value | GET | `/v1/context/<panel>[/<member>]~metadata` | as a read |
| The stores reached | GET | `/v1/context/kv` | any store scope, `admin:read`, `admin` |
| A key | GET | `/v1/context/kv/<store>/<key>[/<path>]` | `<store>:read`, `<store>:write`, `admin:read`, `admin` |
| Write, delete a key | PUT, PATCH, DELETE | `/v1/context/kv/<store>/<key>[/<path>]` | `<store>:write`, `admin` |
| An EPI configuration | GET | `/v1/context/<contextConfigId>` | `me` (own), `admin:read` (masked), `admin` |
| Write its configuration | PUT, PATCH | `/v1/epi-configurations/<identifier>/configuration` — not under `/v1/context`, where every write is `403` | `integrations` |
| Write one member of it | PUT, PATCH, DELETE | `/v1/epi-configurations/<identifier>/configuration/<member>` | `integrations` |
| The keys of a store | GET | `/v1/key-value-stores/<store>/keys` — not under `/v1/context` | `config` |
| Create, delete a panel or store | — | — | Not here: `/v1/config-panels`, `/v1/key-value-stores` under `config` |

---

## Related Guides

- [Configuration as Files: Apply, Then Assert](../../guide/configuration-as-files.md) - A guide, request by request
- [Configuration examples → Config Panels](../../guide/examples/configuration.md#config-panels) - Config panels in curl
- [Configuration examples → Key-Value Stores](../../guide/examples/configuration.md#key-value-stores) - Key-value stores in curl
- [Sync Webhooks](../sync-webhooks.md) - Configuration for a webhook and its template variables
- [Build a Payment Integration](../../guide/examples/payment-epi.md) - The tutorial of a payment integration
- [Credentials → Scope Names](../credentials.md#scope-names) - Scopes
- [Overview → Scope map](../overview.md#scope-map-concepts-not-endpoints) - The areas of the API and their scopes
