# About the Server: `GET /v1/about`

`GET /v1/about` answers one object that says which build of the API a tenant runs: the release its code is based on, the kind of environment, and the features the build has. This page lists its members, and where the OpenAPI documents of a tenant are served.

---

## Table of Contents

1. [The Request](#the-request)
2. [The Members](#the-members)
3. [A Build Without a Tag](#a-build-without-a-tag)
4. [Feature Flags](#feature-flags)
5. [Writes](#writes)
6. [Where the OpenAPI Documents Are Served](#where-the-openapi-documents-are-served)
7. [Pitfalls](#pitfalls)

---

## The Request

```
GET /v1/about
GET /v1/about/<member>
```

- **Scope:** none of its own. Every credential reads it, whatever its scopes, and every credential reads the same object. A key that holds `products:read` alone gets what an administrator's key gets.
- **A credential is needed.** A request without one, or with a key the server does not know, answers `401`:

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

- **The answer** is one object with `"@type": "api version info"`.
- **Each member is read alone** at `/v1/about/<member>`. A name the object does not have answers `404` `not found`.
- **Operators work**: `~just(…)` on the object, `~where(…)`, `~any(…)` and `~count` on a list member.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/about~just(env,cos-base-version,feature-flags)"
```
```json
{
  "@type": "api version info",
  "env": "dev",
  "cos-base-version": "<release>",
  "feature-flags": ["response:streaming", "cos-config-api"]
}
```

`<release>` stands for the release number the server answered: numbers joined by dots, usually three. Which release brought what is on [Upgrading](upgrading-to-26-2-7.md).

---

## The Members

| Member | Type | What it holds |
|---|---|---|
| `env` | `'production'`, `'test'` or `'dev'` | The kind of environment the server runs as |
| `cos-tag` | string | The tag of the build, whole. `unknown` on a build without a tag |
| `cos-tag-build-date` | string, optional | The date of the build as ISO 8601, read from the tag. Left out of the object where the tag gives none; read alone it answers `null` |
| `cos-tag-version` | string | The version read from the tag. `unknown` on a build whose tag carries none |
| `cos-base-version` | string | The release the code of the build is based on: for a release build its own version, for any other build the newest release line in its code. `unknown` where the build cannot say |
| `cos-tag-hash` | string | The commit hash read from the tag, or `unknown` |
| `cos-version-label` | string | `v` followed by `cos-tag-version`, or `unknown` |
| `working-directory` | string | The directory the server process runs in, on the machine of the server, such as `/srv/commerceos`. A client has no use for it |
| `schema-version` | string | `1.1` |
| `openapi-metadata-version` | string | `1.2` |
| `api-versions` | string[] | `["1"]` |
| `feature-flags` | string[] | What the build can do ([Feature Flags](#feature-flags)) |
| `client-version` | string, optional | Never in the object. Read alone it answers `null` |

**`cos-base-version` is the member to branch on.** Every build answers it, where `cos-tag-version` is `unknown` on every build whose tag carries no version. A server that lacks the member answers `404` to `GET /v1/about/cos-base-version`, as to any name the object does not have, and its object has no such key. Compare versions number by number, not as text: a third number of `10` is after a third number of `7`, and as text it sorts before. Two versions need not have the same count of numbers: where one ends and the other goes on, the longer one is the later, so `1.2.3.1` is after `1.2.3`. Where the value is `unknown` there is no release to compare.

No member says whether a build is a release build.

---

## A Build Without a Tag

A build made without a tag, such as a local one, answers `unknown` for everything read from the tag and leaves the date out. Each member read alone, on such a build that runs as `dev`:

| Request | Answer |
|---|---|
| `GET /v1/about/env` | `"dev"` |
| `GET /v1/about/cos-tag` | `"unknown"` |
| `GET /v1/about/cos-tag-build-date` | `null` |
| `GET /v1/about/cos-tag-version` | `"unknown"` |
| `GET /v1/about/cos-base-version` | `"<release>"` |
| `GET /v1/about/cos-tag-hash` | `"unknown"` |
| `GET /v1/about/cos-version-label` | `"unknown"` |
| `GET /v1/about/working-directory` | `"/srv/commerceos"` |
| `GET /v1/about/schema-version` | `"1.1"` |
| `GET /v1/about/openapi-metadata-version` | `"1.2"` |
| `GET /v1/about/api-versions` | `["1"]` |
| `GET /v1/about/feature-flags` | `["response:streaming", "cos-config-api"]` |
| `GET /v1/about/client-version` | `null` |

`cos-base-version` is the one member about the release that such a build answers. The value of `working-directory` is an example: each server answers its own directory.

On a build with a tag, `cos-tag` holds the tag and `cos-tag-build-date`, `cos-tag-version`, `cos-tag-hash` and `cos-version-label` hold what the tag gives for each.

---

## Feature Flags

`feature-flags` lists features of the build by name.

| Flag | The build has |
|---|---|
| `response:streaming` | The `;stream=true` parameter of `Accept` ([Streaming](../features/streaming.md)) |
| `cos-config-api` | The configuration API: config panels, `/v1/context` and `/v1/assert` ([Working with the Configuration Store](working-with/configuration-store.md), [Assert](assert.md)) |

A server that does not list a flag lacks the feature, or has it and does not flag it. One request asks for one flag:

```bash
curl -g -u ":banana" "https://example.app.heads.com/api/v1/about/feature-flags~any(\$this=cos-config-api)"
```
```json
true
```

A name the list does not hold answers `false`. A feature without a flag is checked by a request that uses it: see [Which Server Am I Talking To](../guide/which-server.md#step-6--does-this-server-have-the-member-the-operator-the-endpoint).

---

## Writes

Nothing is written here, and a write is not refused for it:

- `PUT /v1/about/<member>` answers `204` with no body, and the member reads as before.
- `PATCH /v1/about` answers `200` with the object, unchanged.
- `DELETE /v1/about/<member>` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`.

---

## Where the OpenAPI Documents Are Served

The documents are served from the root of the host, not below `/api/v1`, and ask for no credential.

| Address | What it answers |
|---|---|
| `GET /openapi/spec.json` | The OpenAPI document, `application/json`, sent as a download (`Content-Disposition: attachment; filename="commerceos-openapi-spec.json"`) |
| `GET /openapi/spec-annotated.json` | The same paths and schemas, with the annotations the documentation page reads inside the descriptions. `application/json` |
| `GET /api-docs` | The documentation page (HTML), built on `spec-annotated.json` |
| `GET /api-client-install.sh` | The install script of the API client, `text/plain`, with the base URL of the tenant filled in |

```bash
curl -o spec.json "https://example.app.heads.com/openapi/spec.json"
```

- **There is no document below `/api/v1`.** `GET /v1/openapi.json` answers `404`.
- **Both are OpenAPI `3.1.0`.** Their `servers` entry is `/api/v1`, so a path of the document is written from there: `/about` is `GET /api/v1/about`.
- **A generator reads `spec.json`.** The annotated document is larger and its descriptions carry markup for the page.
- **The documents are large**: 10 MB and more.
- **Both hold `/about`, `/write`, `/read` and `/assert`.** `PUT /write` and `PUT /read` are declared with `200` and `400`, `PUT /assert` with `200` and `409`.
- **Not every collection is in them.** What no scope but `admin` reaches, or `admin` and `admin:read`, has no path in either. `/v1/apikey-credentials`, `/v1/mobile-credentials`, `/v1/bankid-credentials`, `/v1/pin-credentials`, `/v1/scan-token-credentials`, `/v1/auth-providers`, `/v1/oauth2-clients`, `/v1/user-roles`, `/v1/user-permissions`, `/v1/user-role-assignments`, `/v1/audit-log-entries`, `/v1/authn-attempts`, `/v1/authn-lockouts`, `/v1/system-tasks`, `/v1/local-credentials-binding-grants`, `/v1/sales-channels` and `/v1/root-organization` are among them; the list is not complete. Some addresses that other scopes reach have no path either: `/v1/me`, `/v1/company`, `/v1/store`, `/v1/us` and `/v1/sales-statistics`, and also `/v1/context`, `/v1/stock-reset` and `/v1/order-proposal-recalculation`. A path that is missing from the documents is no sign that the collection is missing from the server. This reference is the contract for them ([Users](users.md), [Credentials](credentials.md), [Sign-in and Audit](sign-in-and-audit.md), [Operations](operations.md), [Working with the Configuration Store](working-with/configuration-store.md)).
- **Every `$ref` resolves inside its document.** The vendor extensions are on [OpenAPI Extensions](openapi-extensions.md).

---

## Pitfalls

- **`cos-tag-version` is `unknown` on a build whose tag carries no version.** A client that parses it fails on such a server. Read `cos-base-version`.
- **A version compared as text orders wrongly.** Split on the dots and compare the numbers.
- **A version is not always three numbers.** A comparison takes versions of different length.
- **`unknown` is a value, not an error.** The status is `200`.
- **A `204` on a `PUT` here does not mean the value was stored.** Nothing is.
- **A missing flag does not prove a missing feature.** Try the feature.
- **Test data does not belong on a production server.** A client that loads test fixtures reads `env` first and writes nothing where it is `production`.
