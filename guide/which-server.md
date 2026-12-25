# Which Server Am I Talking To

A client meets a tenant for the first time, or runs against several tenants that are not on the same release. This guide takes the first eight questions such a client asks, each with the request that answers it: is the server there, which release, which environment, what the build can do, what the key reaches, whether a member, an operator or an endpoint exists, and where the contract is as a document. At the end you have a short list of checks to run before relying on a feature. Every request reads.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [About the Server](../reference/about.md) | [Overview → Checking What a Key Can Do](../reference/overview.md#checking-what-a-key-can-do-v1scopes) | [Upgrading](../reference/upgrading-to-26-2-7.md) | [OpenAPI Extensions](../reference/openapi-extensions.md)

---

## Before You Start

**Scopes.** Any key will do. `/v1/about` and `/v1/scopes` need no scope of their own, and `~metadata` of a path needs the scope that reads the path. The key of this guide holds `products:read` and nothing else, so its answers show what a narrow key sees.

**What must exist.** Nothing.

---

## Step 1 — Is It There, and Am I Let In

Without a credential the server answers `401`:

```bash
curl "https://example.app.heads.com/api/v1/about"
```
```json
{
  "@type": "unauthorized",
  "error": "The request requires user authentication.",
  "details": "An authorization key or token is missing or invalid."
}
```

That answer says the API is there. A key the server does not know gets the same `401`. With a key it knows, the answer is `200` and an object:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/about~just(env,cos-base-version)"
```
```json
{
  "@type": "api version info",
  "env": "dev",
  "cos-base-version": "<release>"
}
```

`<release>` stands for the release number the server answered. `~just(…)` picks the members this guide uses; [About the Server](../reference/about.md#the-members) lists them all. `/v1/about` is open to every credential and answers the same to each.

---

## Step 2 — Which Release

Read `cos-base-version`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/about/cos-base-version"
```
```json
"<release>"
```

The member answers the release the code of the build is based on: numbers joined by dots, usually three. Every build that has the member answers it, a build made without a tag too. [Upgrading](../reference/upgrading-to-26-2-7.md) says which release brought what.

**Where the member is missing.** A name `/v1/about` does not have answers `404`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/about/nosuch"
```
```json
{
  "@type": "not found",
  "error": "The requested resource was not found.",
  "url": "/v1/about/nosuch"
}
```

A `404` for `cos-base-version` says the server is of a release before the member. Fall back to `cos-tag-version`, and expect `unknown` there on a build whose tag carries no version:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/about/cos-tag-version"
```
```json
"unknown"
```

**Compare number by number.** Split the version on its dots and compare the numbers from the left. As text a third number of `10` sorts before a third number of `7`, and it is the later release. The comparison must take versions of different length: where one ends and the other goes on, the longer one is the later, so `1.2.3.1` is after `1.2.3`.

---

## Step 3 — Which Environment

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/about/env"
```
```json
"dev"
```

`env` is `production`, `test` or `dev`. A client that loads test fixtures reads it first and writes nothing where it is `production`.

---

## Step 4 — What the Build Can Do

`feature-flags` names features of the build:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/about/feature-flags"
```
```json
["response:streaming", "cos-config-api"]
```

| Flag | Check it before |
|---|---|
| `response:streaming` | Sending `;stream=true` on `Accept` ([Streaming](../features/streaming.md)) |
| `cos-config-api` | Using config panels, `/v1/context` and `/v1/assert` ([Working with the Configuration Store](../reference/working-with/configuration-store.md), [Assert](../reference/assert.md)) |

One request asks for one flag, and answers `true` or `false`:

```bash
curl -g -u ":banana" "https://example.app.heads.com/api/v1/about/feature-flags~any(\$this=response:streaming)"
```
```json
true
```

Few features have a flag. For one that has none, try the feature itself ([step 6](#step-6--does-this-server-have-the-member-the-operator-the-endpoint)).

---

## Step 5 — What My Key Reaches

`GET /v1/scopes` answers the scopes of the key:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/scopes"
```
```json
["products:read"]
```

`GET /v1` lists the names the key reaches at the root: the operators, the utility endpoints and the collections. Each name has its type, and most a description:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1"
```
```jsonc
{
  …
  "about": { "type": "api version info" },
  "scopes": { "type": "available scopes" },
  …
  "products": { "type": "products", "description": "A set of products" },
  …
  "brands": { "type": "brands", "description": "A set of brands" },
  …
}
```

A collection the scopes do not cover is not in the list, and a request to it answers `404`: under this key `GET /v1/people~take(1)` does. The list does not say whether a collection can be written. `/v1/scopes` does ([Overview → Checking What a Key Can Do](../reference/overview.md#checking-what-a-key-can-do-v1scopes)).

---

## Step 6 — Does This Server Have the Member, the Operator, the Endpoint

**A member.** `~metadata` answers the type of a path, and for a collection or an object its members. Ask for the one member:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~metadata/members/gtin"
```
```json
{
  "type": "strict string[]",
  "description": "The [GTIN](https://en.wikipedia.org/wiki/Global_Trade_Item_Number)s (Global Trade Item Numbers) of the product node",
  "examples": ["0123456789012"]
}
```

A member the type does not have answers `200` with `null`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~metadata/members/nosuchmember"
```
```json
null
```

`…/members/maxDiscountPercentage/type` answers the type alone, `"decimal?"`. `~metadata` answers on an empty collection too. On a collection the key does not reach it is a `404`, as every request there is.

**An operator.** Send the smallest request that uses it. The server that has `~any` answers a boolean:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~any"
```
```json
true
```

A server answers `404` to an operator it does not have:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~nosuchop"
```
```json
{
  "@type": "not found",
  "error": "The requested resource was not found.",
  "url": "/v1/products~nosuchop"
}
```

**An endpoint.** A `GET` of an endpoint that takes its work by `PUT` answers `200` with `{}` where the endpoint exists, and writes and reads nothing. `GET /v1/read` and `GET /v1/write` both answer:

```json
{}
```

An empty assertion asks the same of `/v1/assert` and holds:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d '{}'
```
```json
null
```

A root the server does not have, or the key does not reach, answers `404` `not found`. So read the `404` together with step 5: a name missing for the key's scopes looks the same as a name missing from the build.

---

## Step 7 — The Contract as a Document

The OpenAPI document of the tenant is served from the root of the host, not below `/api/v1`, and asks for no credential:

```bash
curl -o spec.json "https://example.app.heads.com/openapi/spec.json"
```

It answers `200`, `application/json`, as a download named `commerceos-openapi-spec.json`. It is an OpenAPI `3.1.0` document of 10 MB and more. Its paths are written from `/api/v1`: `/about`, `/write`, `/read` and `/assert` are in it.

| Address | What it answers |
|---|---|
| `/openapi/spec.json` | The document |
| `/openapi/spec-annotated.json` | The same paths and schemas, with the annotations of the documentation page in the descriptions |
| `/api-docs` | The documentation page |

There is no document below `/api/v1`: `GET /v1/openapi.json` is a `404`. Some collections have no path in the document; [About the Server](../reference/about.md#where-the-openapi-documents-are-served) lists them.

---

## Step 8 — What to Check Before Relying on a Feature

A client that runs against tenants on different releases checks before it relies. Three kinds of check, from the steps above: the version (step 2), a flag (step 4), a trial request (step 6). [Upgrading](../reference/upgrading-to-26-2-7.md) says which release brought each feature.

| Feature | Check | The server has it when |
|---|---|---|
| `cos-base-version` and `env` of `/v1/about` | `GET /v1/about/cos-base-version` | `200`; `404` where it does not |
| `;stream=true` on `Accept` | Flag `response:streaming` | `GET /v1/about/feature-flags~any($this=response:streaming)` answers `true` |
| Config panels, `/v1/context` | Flag `cos-config-api` | `GET /v1/about/feature-flags~any($this=cos-config-api)` answers `true` |
| `PUT /v1/assert` | `PUT /v1/assert` with `{}` | `200` `null` |
| `PUT /v1/write`, `PUT /v1/read` | `GET /v1/write`, `GET /v1/read` | `200` `{}` |
| The operator `~any` | `GET /v1/products~any`, on a collection the key reads | `200` `true` or `false` |
| A member of a type | `GET /v1/<collection>~metadata/members/<member>` | An object with `type`; `null` where the type has no such member |

Run the checks once when the client starts, not before every request: the answers change when the server is upgraded, not between two requests.

---

## What This Leaves on the Tenant

Nothing. Every request of this guide reads, and the `PUT` to `/v1/assert` writes nothing.

---

## What Can Go Wrong

| Status | Message | Cause |
|---|---|---|
| `401` `unauthorized` | `An authorization key or token is missing or invalid.` | No credential, or one the server does not know. `/v1/about` needs a credential like every path under `/api` |
| `404` `not found` at `/v1/about/<member>` | `The requested resource was not found.` | The object has no member of that name on this build |
| `404` `not found` at a collection or an endpoint | `The requested resource was not found.` | The build does not have it, or the key's scopes do not reach it. Read `GET /v1/scopes` beside it |
| `404` `not found` at `<path>~<operator>` | `The requested resource was not found.` | The build has no operator of that name |
| `200` with `"unknown"` | | A member of `/v1/about` that the build cannot answer, such as `cos-tag-version` on a build whose tag carries no version. It is a value: do not parse it as a version |
| `200` with `null` from `~metadata/members/<member>` | | The type has no such member |

---

## Related

- [About the Server](../reference/about.md) — every member of `/v1/about`, the flags, where the OpenAPI documents are served
- [Overview → Checking What a Key Can Do](../reference/overview.md#checking-what-a-key-can-do-v1scopes) — `/v1/scopes` and what a scope does not tell
- [Upgrading](../reference/upgrading-to-26-2-7.md) — which release brought what
- [Assert](../reference/assert.md) — `PUT /v1/assert`
- [Streaming](../features/streaming.md) — `;stream=true`
- [OpenAPI Extensions](../reference/openapi-extensions.md) — the `x-*` properties of the document
