# OAuth2: clients, tokens and the server

An integration that does not send a static API key asks the OAuth2 server of its tenant for a token and sends that. This page says what the server answers: its routes, the client record, the three grants, what the API checks when a token arrives, revocation, introspection, userinfo, discovery and the signing keys.

Who writes a client, and how its secret reads, is in [Credentials → OAuth2 clients](credentials.md#oauth2-clients).

---

## Table of Contents

1. [The Server at a Glance](#the-server-at-a-glance)
2. [Setting the Server Up](#setting-the-server-up)
3. [The Client Record](#the-client-record)
4. [How a Client Authenticates](#how-a-client-authenticates)
5. [Client Credentials](#client-credentials)
6. [The Authorization Code Flow](#the-authorization-code-flow)
7. [Refresh](#refresh)
8. [Access Tokens](#access-tokens)
9. [Revocation](#revocation)
10. [Introspection](#introspection)
11. [Userinfo](#userinfo)
12. [Discovery and the Key List](#discovery-and-the-key-list)
13. [Signing Keys](#signing-keys)
14. [Errors](#errors)
15. [Sync Webhooks and OAuth2 Clients](#sync-webhooks-and-oauth2-clients)
16. [Pitfalls](#pitfalls)

---

## The Server at a Glance

The server answers beside the API, not under it. No API key reaches its routes; a client authenticates with its own id and secret.

| Route | Method | For |
|---|---|---|
| `https://example.app.heads.com/oauth2/v1/.well-known/openid-configuration` | `GET` | [Discovery](#discovery-and-the-key-list) |
| `https://example.app.heads.com/oauth2/v1/.well-known/jwks.json` | `GET` | [The key list](#discovery-and-the-key-list) |
| `https://example.app.heads.com/oauth2/v1/authorize` | `GET` | Start of [the authorization code flow](#the-authorization-code-flow) |
| `https://example.app.heads.com/oauth2/v1/token` | `POST` | Every grant |
| `https://example.app.heads.com/oauth2/v1/revoke` | `POST` | [Revocation](#revocation) |
| `https://example.app.heads.com/oauth2/v1/introspect` | `POST` | [Introspection](#introspection) |
| `https://example.app.heads.com/oauth2/v1/userinfo` | `GET`, `POST` | [The claims of a token's user](#userinfo) |

- **Three grants**: `client_credentials`, `authorization_code` (response type `code` only, PKCE by `S256` only) and `refresh_token`. Every other grant type is `400` `unsupported_grant_type`.
- **The issuer** is the `publicURL` of the server's configuration followed by `/oauth2/v1`. Discovery builds every address it names from the issuer, and every access token and ID token carries it as `iss`. The routes answer on the server's own address whatever `publicURL` says.
- **On and off.** The server is on when `/v1/config/oauth2` holds a private key, a public key and an algorithm, and the private key signs under that algorithm. A configuration without one of the three, a private key that is no key, and a key that does not fit the algorithm (`RS256` over an Ed25519 key) all leave it off. While it is off, every route answers `404` `not_found` and the API answers `401` to every bearer token; an API key works as before. The same tokens work again when the configuration is written back. Start with discovery: a `200` says the server is on and which issuer it names.
- **Errors** of the routes are JSON objects with `error` (the OAuth2 code), `error_description` (a general text) and, for most, `error_details` (the specific text). They are not the API's error documents and carry no `@type`. See [Errors](#errors).
- The routes are in no OpenAPI document. `GET` of `token`, `revoke` or `introspect`, and a path the server does not have, answer `404` with an empty body.
- The pages a person signs in on, between `/authorize` and the redirect back (sign-in by password, link, one-time code or BankID, and registration), and the back-office page of the server's settings are not part of this reference.

A route of a server that is off:

```
GET https://example.app.heads.com/oauth2/v1/.well-known/jwks.json
404  { "error": "not_found", "error_description": "The requested resource could not be found." }
```

---

## Setting the Server Up

The configuration is one document, `/v1/config/oauth2`. It needs the scope `config`: under `admin` or `admin:read` without `config` the path is `404`.

```bash
curl -u ":banana" "https://example.app.heads.com/api/v1/config/oauth2"
```
```json
{
  "@type": "oauth2 config",
  "publicURL": "https://example.app.heads.com",
  "privateKeyPem": "********",
  "publicKeyPem": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2Vw…\n-----END PUBLIC KEY-----\n",
  "algorithm": "EdDSA",
  "requirePKCE": false,
  "actions": { "@type": "oauth2 config actions" }
}
```

| Member | Type | What it decides |
|---|---|---|
| `publicURL` | string | The address of the server as clients reach it, with no path, such as `https://example.app.heads.com`. The issuer is built from it |
| `privateKeyPem` | secret, PEM | The key that signs. Reads `********` |
| `publicKeyPem` | string, PEM | Its public half. Reads in clear |
| `algorithm` | string | One of `RS256`, `RS384`, `RS512`, `ES256`, `ES384`, `ES512`, `EdDSA`, `PS256`, `PS384`, `PS512` |
| `requirePKCE` | boolean | `true`: `/authorize` refuses a request with no `code_challenge`, for confidential clients too. `false` leaves the challenge to the client: a client that sends none, a public client included, gets a code and exchanges it without a verifier. Write `true` on a tenant that has a public client |
| `actions.rotateKeyPair` | action | Written `true`, makes a new key pair of the stored algorithm and keeps the old public key for verification. See [Signing Keys](#signing-keys) |

- A configuration never written reads `null`, and its first write is a `PUT`: a `PATCH` of a `/v1/config` document that was never written answers `404` ([gotcha 117](common-gotchas.md#117-delete-and-put-null-on-a-v1config-document-change-nothing-and-the-first-write-is-a-put)). The `PATCH` examples of this page are sent to a server that is set up.
- A change of `publicURL`, `privateKeyPem`, `algorithm` or `requirePKCE` applies to the next request.
- A token carries the issuer of the moment it was signed. After a change of `publicURL` the API takes the tokens of the earlier issuer and of the new one.
- An `algorithm` outside the ten names is `400`. One of the ten that the stored key does not sign under is stored with `200`, and the server is off.
- With `publicURL` written and no key, `rotateKeyPair` makes the first pair, with `EdDSA` when no algorithm is stored. One `PUT` sets a server up.
- A key pair written by hand is a replacement, not a rotation: it ends every token. See [Signing Keys](#signing-keys).
- Write both halves of a key pair. A `privateKeyPem` written alone signs from the next request and the key list answers its public half, while `publicKeyPem` keeps the value it had.

On a configuration with a `publicURL` and no key:

```
PUT /v1/config/oauth2
{ "publicURL": "https://example.app.heads.com", "requirePKCE": true, "actions": { "rotateKeyPair": true } }

200  { "@type": "oauth2 config", "publicURL": "https://example.app.heads.com", "privateKeyPem": "********",
       "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n…", "algorithm": "EdDSA", "requirePKCE": true, … }
```

---

## The Client Record

A client is a credential on a user. It is created under the user and read, changed and deleted at `/v1/oauth2-clients/clientID=<id>`. `admin` writes and reads it; `admin:read` reads it. No other scope has `/v1/oauth2-clients`: it is `404`. Under `users:read` the member `oauth2Clients` of a user is there and reads `[]`, whatever clients the user holds.

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1/oauth2Clients" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"clientID": "erp-integration"},
    "isConfidential": true,
    "secret": "generate-a-long-random-value-here",
    "grants": ["client_credentials"],
    "scopes": ["me", "products:read"],
    "node": {"identifiers": {"com.example.companyId": "C-1"}}
  }]'
```
```json
[{
  "@type": "oauth2 client",
  "identifiers": { "@type": "oauth2 client identifiers", "key": "3f1bc1a1…", "clientID": "erp-integration" },
  "secret": "********",
  "redirectURIs": [],
  "accessTokenLifetimeSeconds": 0,
  "refreshTokenLifetimeSeconds": 0,
  "grants": ["client_credentials"],
  "isConfidential": true,
  "scopes": ["me", "products:read"],
  "node": { "@type": "company", "identifiers": { "@type": "common identifiers", "key": "870a3f1b…", "com.example.companyId": "C-1" }, "name": "Example AB" }
}]
```

| Member | Type | What it decides |
|---|---|---|
| `identifiers.clientID` | string | The `client_id` of every OAuth2 request. The record is addressed as `clientID=<id>` |
| `secret` | secret | The `client_secret`. Reads `********`, and is left out where none is stored. Used only when `isConfidential` is `true` |
| `isConfidential` | boolean | `true`: the client authenticates with its secret. Left out or `false` (it reads `false`): a public client, which authenticates with its id alone and sends no secret |
| `grants` | string[] | The grant types the client may use: `client_credentials`, `authorization_code`, `refresh_token`. A name the server does not have is stored and never usable |
| `scopes` | string[] | The scopes a token of the client can carry. Same names as [an API key's](credentials.md#scope-names), plus `openid`, `profile`, `email`, `phone`, `address` and `identity` for a login. The list reads back sorted |
| `redirectURIs` | string[] | The addresses `/authorize` may send a browser back to. The list reads back sorted, and the first as it reads is the default |
| `accessTokenLifetimeSeconds` | number | The life of an access token. Reads `0` until set, and the token then lives 3600 s. To go back to that, write `null`. A `0` written over a set lifetime is stored as a lifetime of 0 seconds: the member reads `0` as when unset, the token answers `expires_in` `0` or `-1` and every request with it is `401`. A `0` written where nothing is set changes nothing |
| `refreshTokenLifetimeSeconds` | number | The life of a refresh token. Reads `0` until set, and the token then lives 2592000 s (30 days) |
| `node` | agent | The company or store a token of the client acts within, whoever its user is |

**Which user a token acts as.**

- A client-credentials token acts as the client's user, at the client's `node`, with the scopes of the token. Nothing of the user caps the scopes: the client's `scopes` are the cap.
- A token of the authorization code flow acts as the user who signed in, at the client's `node`. The client's own user plays no part in what that token may do.
- The client's user must be able to authenticate for a client-credentials token to work: the user exists, has an `agent`, and is not `inactive`. See [Access Tokens](#access-tokens).

**Writing it.**

- **Write `node` under a key that reads the agent.** Under a key that holds `admin` alone the answer is `200` and the client has no `node`; with `supply-chains:read` beside `admin` the `node` is stored. Read `node` in the answer.
- **A list member is written whole.** `PATCH /v1/oauth2-clients/clientID=<id>` with `{"redirectURIs": ["https://app.example.com/cb", "http://127.0.0.1/cb"]}` replaces the list. `{"redirectURIs": {"add": […]}}` is `400` `failed coercion`.
- **A `POST` that names a `clientID` that exists writes that client**: under the same user it changes it, and under another user it puts the same client on that user too. Give each client its own `clientID`, and keep a client on one user.
- **`scopes` and `grants` take any string.** A scope outside the catalogue is stored, and a client-credentials request with no `scope` is then `400` `invalid_scope` naming it.
- **A scope cut from the client is cut from its issued tokens at the next request**, and from every later refresh:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/oauth2-clients/clientID=erp-integration" \
  -H "Content-Type: application/json" -d '{"scopes": ["me"]}'

# a token minted before, with "scope": "me products:read"
curl -H "Authorization: Bearer eyJ…" "https://example.app.heads.com/api/v1/scopes"
# → ["me"]
```

**A client that no user holds.** A new client written at `/v1/oauth2-clients` with no user is stored (`201` for one object, `200` for a list):

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/oauth2-clients" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"clientID": "orphan"}, "isConfidential": true, "secret": "<secret>",
        "grants": ["client_credentials"], "scopes": ["me", "products:read"]}]'
# → 200 [{ "@type": "oauth2 client", "identifiers": { "key": "14e00950…", "clientID": "orphan" }, "secret": "********", … }]
```

No user holds it. The token endpoint answers `200` to it, and nothing takes the token: the API answers `401`, introspection `{"active": false}` and `/userinfo` `401`. A client deleted under its user is in the same state. To put such a client on a user, name it in a `POST` under the user: `POST /v1/users/com.example.userId=U-1/oauth2Clients` with `[{"identifiers": {"clientID": "orphan"}}]`. Its tokens work from the next request.

**Removing it.**

- `DELETE /v1/oauth2-clients/clientID=<id>` removes the client. Its tokens stop at once (`401` on the API, `{"active": false}`), and a token request answers `401` `invalid_client`.
- `DELETE /v1/users/<user>/oauth2Clients/clientID=<id>` only takes the client off the user. `/v1/oauth2-clients/clientID=<id>` still reads it, the token endpoint still answers `200`, and the API answers `401` to its tokens, those issued before included.

---

## How a Client Authenticates

`token`, `introspect` and the standard form of `revoke` authenticate the client.

- **A confidential client** sends its id and secret in the body (`client_id`, `client_secret`) or in a Basic header (`Authorization: Basic base64(id:secret)`). Discovery calls them `client_secret_post` and `client_secret_basic`.
- **When both are sent, the body wins**: a `client_secret` in the body is the one compared, whatever the header holds.
- **A public client** sends its id alone: `client_id` in the body, or a Basic header with an empty secret (`id:`). A public client that sends a secret is refused.
- **A body is a form** (`Content-Type: application/x-www-form-urlencoded`) **or JSON** (`application/json`). Under any other content type, and under none, the body is not read: `/token` answers `400` `unsupported_grant_type`, `/introspect` `400` `invalid_request` (``Missing `token` parameter in request body``), `/revoke` `401`.
- **A secret with `+`, `/`, `=`, `&` or a space** works in a form body, url-encoded, and under Basic.
- **A secret with a colon works in the body only.** Under Basic, `/token` and `/introspect` answer `401` `invalid_client` to it. Generate secrets without a colon.
- **At `/token` and `/introspect` a client is refused when its user is `inactive` or it does not hold the grant.** A client that no user holds is not refused here.
- **At `/revoke` (standard form) only a wrong client id or secret is refused**: a client of an inactive user, or one that does not hold the grant, still revokes.

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -d "grant_type=client_credentials&client_id=nobody&client_secret=x"
```
```json
{
  "error": "invalid_client",
  "error_description": "Client authentication failed",
  "error_details": "Client has been revoked or is invalid."
}
```

| Status | `error` | `error_details` | When |
|---|---|---|---|
| `401` | `invalid_client` | `Client has been revoked or is invalid.` | An unknown `client_id`; a wrong secret; a public client that sends a secret; a confidential client with no stored secret, whatever it sends; at `/token` and `/introspect`, a client that does not hold the grant asked for and a client whose user is inactive; a deleted client |
| `401` | `invalid_client` | `Confidential clients require client_secret.` | A confidential client that sends no secret, or an empty one, in the body or under Basic |
| `400` | `invalid_request` | ``Check the `client_id` parameter`` | No client id at all, in the body or in a Basic header |
| `400` | `invalid_request` | none; `error_description` is `The body is not JSON.` | A JSON content type and a body that does not parse, or no body |

All of the `invalid_client` answers carry `"error_description": "Client authentication failed"`. At `/revoke` they carry no `error_details`.

---

## Client Credentials

The grant of an integration that acts for itself.

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -u "erp-integration:<secret>" \
  -d "grant_type=client_credentials&scope=products:read"
```
```json
{ "token_type": "Bearer", "expires_in": 3599, "access_token": "eyJ…", "scope": "products:read" }
```

- **The client** must be confidential (`isConfidential: true`), hold a stored secret and hold the grant `client_credentials`. A client without `isConfidential`, or with it and no secret, gets `401` `invalid_client`.
- **`scope`** is a space-separated list; in a JSON body it may also be an array. Left out, empty, only spaces, `[]` or `null`: the token carries every scope the client holds.
- **`scope` given**: the token carries the scopes named that the client holds. A name the client lacks is dropped without an error; the answer's `scope` says what was granted, so read it.
- **A name outside the catalogue refuses the whole request.** The catalogue is `scopes_supported` of [discovery](#discovery-and-the-key-list), plus the scope of a config panel or key-value store, `<name>:read` or `<name>:write`, such as `com.example.vendor:read`.
- **The answer** has `token_type` `"Bearer"`, `access_token`, `expires_in` and `scope`. There is no `refresh_token` and no `id_token`: when the token runs out, ask for a new one.
- **`expires_in`** is the seconds left when the answer is built, a whole number: the client's lifetime or one less (`3599` or `3600` for a client that states none). Cache by it; do not compare it.
- **`scope` in the answer** is in the catalogue's order, with the scopes of panels and stores last, not in the order asked for.
- With an `Origin` header the answer carries `Access-Control-Allow-Origin` with that origin.

| `scope` in the token request | Answer |
|---|---|
| `me products:read`, both held | `200`, `"scope": "me products:read"` |
| `products:read suppliers:read`, both held | `200`, `"scope": "suppliers:read products:read"`: the catalogue's order |
| `me stock:read`, `stock:read` not held | `200`, `"scope": "me"`: the scope the client lacks is dropped, and its collections are `404` for the token |
| `stock:read` only, not held | `200`, `"scope": ""`. The API answers `401` to that token on every request |
| none | `200` with every scope the client holds |
| none, and the client holds a name outside the catalogue | `400` `invalid_scope` naming it. A request that names scopes of the catalogue the client holds still answers `200` |
| `me kv` | `400` `invalid_scope`, ``"error_details": "Check the `kv` scope(s)"``: there is no `kv` scope, and the whole request is refused |

| Status | `error` | When |
|---|---|---|
| `401` | `invalid_client` | [How a Client Authenticates](#how-a-client-authenticates) |
| `400` | `invalid_scope` | `"error_description": "The requested scope is invalid, unknown, or malformed"`, with the name in `error_details` |
| `400` | `unsupported_grant_type` | `grant_type` `password`, `implicit` or any other the server does not have; no `grant_type`; an empty one. `"error_description": "Unsupported grant_type"` |
| `404` | `not_found` | The server is off |

**A token request can answer `200` for a token that nothing takes.** The token endpoint does not check what the API checks. The API answers `401` to the token when the client's user has no `agent`, when no user holds the client, and when the request named only scopes the client lacks. Read `scope` in the answer, and call `GET /v1/scopes` once with a new token.

---

## The Authorization Code Flow

The grant of an app that signs a person in. The client holds `authorization_code` (and `refresh_token`, to refresh), one or more `redirectURIs`, and the scopes it will ask for. A server-side app is confidential; a browser or desktop app is public and must use PKCE.

**PKCE is enforced only where `requirePKCE` is `true`.** Where it is `false`, the server checks a verifier when the authorization request had a `code_challenge` and asks for none when it had not: a public client that sends no challenge gets a code, and the code is exchanged with the `client_id` alone, by anyone who holds it. A public client has no secret, so the challenge is all that ties the exchange to the app that started the sign-in. Write `"requirePKCE": true` to [the configuration](#setting-the-server-up) of a tenant that has a public client.

### Step 1: `/authorize`

The app sends the browser to `GET /oauth2/v1/authorize` with the parameters in the query.

```
GET https://example.app.heads.com/oauth2/v1/authorize?response_type=code&client_id=web-shop
    &redirect_uri=https%3A%2F%2Fapp.example.com%2Fcb&scope=openid%20profile%20email%20me&state=af0ifjsldkj&nonce=n-1
    &code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256

302  Location: /auth/s/cmVzcG9uc2VfdHlwZT1jb2Rl…

    … the person signs in …

302  Location: https://app.example.com/cb?code=eyJ…&state=af0ifjsldkj
```

| Parameter | |
|---|---|
| `response_type` | `code`. The only one |
| `client_id` | The client |
| `redirect_uri` | One of the client's `redirectURIs`. Left out: the client's first address, as its `redirectURIs` read |
| `scope` | Space-separated. Left out: the tokens carry no scope, and the API refuses them |
| `state` | Returned unchanged with the code, and with an error that is sent to the redirect address |
| `code_challenge`, `code_challenge_method` | PKCE. The method is `S256` |
| `nonce` | Returned in the ID token |
| `prompt` | `login` is accepted. Any other value is `login_required` |
| `reg` | `true` sends the browser to the registration page, `/auth/r/…`, in place of the sign-in page |

- **A valid request answers `302`** to the sign-in page of the same server, `/auth/s/…`. The server keeps no session: every authorization request goes through the sign-in.
- **Send it by `GET`.** The route answers a `POST` too. A `POST` with the parameters in the query answers as the `GET` does. A `POST` with the parameters in a form body is checked and then sent to a sign-in page that carries no request (`Location: /auth/s/`), and no code comes of it.
- **No consent screen follows.** A person who has signed in is sent back at once, to the redirect address with `code` and `state` added to the query the address already has: a registered `https://app.example.com/q?x=1` comes back as `https://app.example.com/q?x=1&code=…&state=…`.
- **A scope the client does not hold is dropped without an error**; the token says what was granted. A scope outside the catalogue is an error.
- **A user who is `inactive` cannot sign in** and gets no code.

**Redirect addresses.** The address sent and the registered one are compared as parsed URLs:

| Sent, for a registered `https://app.example.com/cb` | |
|---|---|
| `https://APP.example.com/cb` (the host in another case) | Accepted |
| `https://app.example.com:443/cb` (the default port written out) | Accepted |
| `https://app.example.com/x/../cb` (a dot segment) | Accepted |
| `https://app.example.com/cb/`, `https://app.example.com:8443/cb`, `http://app.example.com/cb`, `https://app.example.com/cb?x=1`, `https://app.example.com/cb#f` | `401` `invalid_client`, `Invalid redirect_uri` |

For a registered `http` address on `localhost`, `127.0.0.1` or `[::1]` the port is not compared, so a desktop app can listen on any port: with `http://127.0.0.1/cb` registered, `http://127.0.0.1:51234/cb` is accepted. The path is still compared.

**Where an error goes.** When the request names a known client and a `redirect_uri` that is one of its registered addresses, the error is a `302` to that address as it was sent (a loopback address keeps its port), with `error`, `error_description`, `error_details` when there is one, and `state` added to its query. In every other case the error is the JSON error at the route.

```
GET …/authorize?response_type=code&client_id=web-shop&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcb&scope=openid%20nope&state=af0ifjsldkj

302  Location: https://app.example.com/cb?error=invalid_scope&error_description=The+requested+scope+is+invalid%2C+unknown%2C+or+malformed&error_details=Check+the+%60nope%60+scope%28s%29&state=af0ifjsldkj
```

| `error` | When | With a registered `redirect_uri` | Without |
|---|---|---|---|
| `invalid_client` | An unknown `client_id` (`Client has been revoked or is invalid.`); a `redirect_uri` that is not a registered one, or is no URL (`Invalid redirect_uri`) | | `401` JSON |
| `invalid_request` | No `client_id` (``Check the `client_id` parameter``) | | `400` JSON |
| `unauthorized_client` | The client does not hold `authorization_code` | Redirect | `401` JSON |
| `invalid_scope` | A scope outside the catalogue | Redirect | `400` JSON |
| `unsupported_response_type` | `response_type` `token`, `code id_token`, any other, or none | Redirect | `400` JSON |
| `login_required` | `prompt` with a value other than `login`, such as `none` | Redirect | `400` JSON |
| `invalid_request` | A `code_challenge` with `code_challenge_method` `plain` or none (``Must be `S256` ``) | Redirect | `400` JSON |
| `invalid_request` | No `code_challenge` where `requirePKCE` is `true`, from a public or a confidential client (`The authorization server requires public clients to use PKCE RFC-7636`) | Redirect | `400` JSON |
| `not_found` | The server is off | | `404` JSON |

### Step 2: the code and its exchange

The code is a signed text. It lives 60 seconds and is used once: exchange it at once.

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -u "web-shop:<secret>" \
  -d "grant_type=authorization_code&code=eyJ…" \
  --data-urlencode "redirect_uri=https://app.example.com/cb" \
  -d "code_verifier=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
```
```json
{
  "token_type": "Bearer",
  "expires_in": 3599,
  "access_token": "eyJ…",
  "refresh_token": "eyJ…",
  "scope": "me openid profile email",
  "id_token": "eyJ…"
}
```

- **The request**: `grant_type=authorization_code`, `code`, `redirect_uri`, the client's authentication (a confidential client its secret, a public client its `client_id` alone), and `code_verifier` when the authorization request had a `code_challenge`.
- **`redirect_uri` is the text sent to `/authorize`**, character for character, not the registered one: a host sent in another case, or a loopback address sent with a port, is sent the same way here. When the authorization request had none, send the client's first registered address.
- **`code_verifier`** is 43 to 128 characters of `A-Z`, `a-z`, `0-9`, `-`, `.`, `_`, `~`; the challenge is its SHA-256 in base64url.
- **The answer** has `token_type`, `access_token`, `refresh_token`, `expires_in`, `scope`, and `id_token` when the granted scopes hold `openid` and the agent of the user who signed in is a person ([The ID token](#the-id-token)). A client that does not hold the grant `refresh_token` gets a `refresh_token` all the same, and cannot use it.
- **The scopes** are those of the authorization request that the client holds, in the catalogue's order.
- **The tokens are for the user who signed in.** A user deactivated between the sign-in and the exchange gets none.
- **A refused exchange does not use the code up.** The same code, sent again correctly within its 60 seconds, is exchanged.

A public client sends its id and the verifier:

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -d "grant_type=authorization_code&client_id=desktop-app&code=eyJ…" \
  --data-urlencode "redirect_uri=http://127.0.0.1:51234/cb" \
  -d "code_verifier=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
```

All of these are `400` `invalid_request` unless the row says otherwise; the text is `error_details`:

| `error_details` | When |
|---|---|
| `Authorization code is expired or revoked` | A code used a second time; a code older than 60 seconds; a code whose user is inactive |
| `Authorization code was not issued to this client` | Sent by another client |
| `Invalid redirect URI` | A `redirect_uri` that is not the text of the authorization request: a trailing slash, another registered address, the registered form of an address that was sent in another |
| ``Check the `redirect_uri` parameter`` | No `redirect_uri` |
| ``Check the `code_verifier` parameter`` | The code has a challenge and the request no verifier |
| `Code verifier must follow the specifications of RFC-7636` | A verifier that is too short or has other characters |
| `Failed to verify code challenge.` | A wrong verifier. `error` is `invalid_grant` |
| ``Check the `code` parameter`` | No code, or an empty one |
| `Malformed auth code payload`; or none, with `"error_description": "malformed jwt"` | An access token sent as the code; a value that is no code |
| (`401` `invalid_client`) | [How a Client Authenticates](#how-a-client-authenticates): a confidential client with no secret, a public client that sends one, a client that does not hold `authorization_code` |

---

## Refresh

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -u "web-shop:<secret>" \
  -d "grant_type=refresh_token&refresh_token=eyJ…"
```
```json
{ "token_type": "Bearer", "expires_in": 3600, "access_token": "eyJ…", "refresh_token": "eyJ…", "scope": "me openid profile email" }
```

- **The request**: `grant_type=refresh_token`, `refresh_token`, the client's authentication, and `scope` if wanted. The client must hold the grant `refresh_token` and be the client the token was issued to.
- **Only the authorization code flow gives a refresh token.**
- **A refresh rotates.** The answer has a new `access_token` and a new `refresh_token`. The old access token stops working at once, and the old refresh token is refused from then on. Store both new tokens before using them, and keep one refresher per session: of two workers that share a refresh token, the second gets `400`, `Token has been revoked`.
- **The answer has no `id_token`.**
- **No `scope`, or an empty one**: the new tokens carry the scopes of the old.
- **A narrower `scope` narrows them**, and they stay narrowed for the refreshes after it: a scope left out once cannot be asked for again.
- **A scope the old token did not have** is `400` `invalid_scope` when the client holds it or it is outside the catalogue. A scope of the catalogue that the client does not hold is dropped without an error.
- **A refused refresh revokes nothing**: the session lives on with the tokens it had.
- **What ends it**: the refresh token's time has passed; the token or its access token was revoked; it was rotated out; the client is deleted or does not hold the grant. While the user is inactive the refresh is refused, and a user set active again refreshes with the token they had.

All of these are `400` `invalid_request` unless the row says otherwise; the text is `error_details`:

| `error_details` | When |
|---|---|
| `Token has been revoked` | Rotated out, revoked, or its user is inactive |
| `Token is not linked to client` | Sent by another client |
| ``Check the `refresh_token` parameter`` | No `refresh_token` |
| `Token has expired` | Past the client's `refreshTokenLifetimeSeconds` |
| `Cannot decrypt the refresh token`, `Token missing` | A value that is no token; an access token sent as one; a refresh token signed before the key pair was [replaced](#signing-keys) |
| ``Check the `<name>` scope(s)`` | `error` is `invalid_scope`: a `scope` wider than the token's |
| (`401` `invalid_client`) | [How a Client Authenticates](#how-a-client-authenticates); a client that does not hold `refresh_token` |

A used code and a dead refresh token answer `invalid_request`, not `invalid_grant`. Tell them from a malformed request by `error_details`.

---

## Access Tokens

```bash
curl -H "Authorization: Bearer eyJ…" "https://example.app.heads.com/api/v1/scopes"
# → ["me", "products:read"]
```

An access token is a JWT signed with the server's key. The header and the claims of the token above, decoded:

```json
{ "alg": "EdDSA", "kid": "kQ2x8Jw0…" }
{ "iss": "https://example.app.heads.com/oauth2/v1", "cid": "erp-integration", "scope": "me products:read",
  "exp": 1797973794, "nbf": 1797970194, "iat": 1797970194, "jti": "c20304a0…" }
```

| Claim | |
|---|---|
| `alg`, `kid` (header) | The configured algorithm, and the id of the key that signed ([The key list](#discovery-and-the-key-list)) |
| `iss` | The issuer |
| `cid` | The client's id |
| `scope` | Space-separated |
| `sub` | The key of the user, for a token of the code flow. A client-credentials token has none |
| `exp`, `nbf`, `iat`, `jti` | Expiry, not-before, issued-at, the token's id |
| `aud` | Only when the token request named one. The value of `aud` or `audience` in the request is copied into the token as it was sent, and nothing checks it |

**`aud` is the caller's word.** A client-credentials request with `aud=https://other.example.com` answers a token with `"aud": "https://other.example.com"`. The API takes that token as any other, and introspection answers the same `aud`. A service that receives tokens does not go by `aud` to decide whether a token was meant for it: it goes by `cid` and `scope`.

**The API does not go by the signature alone.** It reads the server's record of the token at each request, and takes the token only when all of these hold:

1. The signature verifies under the configured algorithm, with the current key or a retired key that still counts ([Signing Keys](#signing-keys)).
2. The server has the token on record, not revoked, not rotated out by a refresh and not past its time.
3. Its client still exists.
4. Its user can authenticate: the user exists, has an `agent`, and is not `inactive`. For the code flow that is the user who signed in; for client credentials the user of the client, so a client that no user holds has no token the API takes.
5. The token has one or more API scopes left.

- **The scopes in effect** are those of the token that its client still holds, expanded as an API key's are (`read:api` and `write:api` to the fine-grained names). `GET /v1/scopes` answers them; `GET /v1/me` answers the agent of the token's user.
- **`openid`, `profile`, `email`, `phone`, `address` and `identity` open nothing on the API.** A login for `openid profile` gives a token that is `401` on `/api/v1`: ask for `me` or another API scope too, and give the client that scope.
- **The `node`** is the client's.
- **It lives** `accessTokenLifetimeSeconds` of its client, 3600 s when the client states none.
- **A refusal is the API's `401`** and does not say why:

```json
{
  "@type": "unauthorized",
  "error": "The request requires user authentication.",
  "details": "An authorization key or token is missing or invalid."
}
```

- **The header is `Authorization: Bearer <token>`.** The API takes no token in a query.
- **What changes a token after it was issued** applies at the next request: a revocation, a refresh, the client deleted, a scope cut from the client, the user deactivated or given an `agent`. A user set active again has their tokens back, and so has a user given an `agent`:

```bash
# the user of the client has no agent
curl -X POST "https://example.app.heads.com/oauth2/v1/token" -u "erp-integration:<secret>" -d "grant_type=client_credentials"
# → 200 { "token_type": "Bearer", "expires_in": 3600, "access_token": "eyJ…", "scope": "me products:read" }

curl -H "Authorization: Bearer eyJ…" "https://example.app.heads.com/api/v1/scopes"
# → 401

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=U-2" \
  -H "Content-Type: application/json" \
  -d '{"agent": {"@type": "person", "identifiers": {"com.example.personId": "P-2"}, "givenName": "Bo", "familyName": "Ek"}}'

curl -H "Authorization: Bearer eyJ…" "https://example.app.heads.com/api/v1/scopes"      # the same token
# → 200 ["me", "products:read"]
```

The API answers `401` to: a token that is expired, revoked or rotated out by a refresh; an ID token or a refresh token sent as one; a token whose client is deleted; whose user is inactive or has no `agent`; a client-credentials token of a client that no user holds; a token with no API scope left.

### The ID token

The answer of a code exchange carries `id_token` when the granted scopes hold `openid` and the agent of the user who signed in is a person. Client credentials and a refresh never give one.

```json
{ "alg": "EdDSA", "kid": "kQ2x8Jw0…" }
{ "iss": "https://example.app.heads.com/oauth2/v1", "sub": "877c002c…", "aud": "web-shop",
  "name": "Anna Lind", "given_name": "Anna", "family_name": "Lind", "email": "anna@example.com",
  "auth_time": 1797970190, "exp": 1797973790, "iat": 1797970190, "nonce": "n-1" }
```

- `sub` is the user's key, `aud` the client's id, `nonce` that of the authorization request.
- With `profile`: `name`, `given_name`, `family_name`. With `email`: `email`.
- `exp` is one hour after `iat`, whatever the client's lifetimes.
- It is not an access token: the API and `/userinfo` answer `401` to it, and introspection `{"active": false}`.
- It is signed with the key of the access tokens and carries the same `kid` and `iss`, and an `exp`. Its header has nothing that sets it apart. It has no `jti`, no `cid`, no `scope` and no `nbf`: a service that verifies tokens itself tells the two apart by those ([What a client must do](#signing-keys)).

---

## Revocation

`POST /oauth2/v1/revoke`. A token and its partner are one record: revoking an access token ends its refresh token, and revoking a refresh token ends its access token.

```bash
# The standard form (RFC 7009): the token, and the client that it was issued to
curl -X POST "https://example.app.heads.com/oauth2/v1/revoke" \
  -u "web-shop:<secret>" -d "token=eyJ…"
# → 200, empty body

# The bearer form: the access token is the credential and what is revoked
curl -X POST "https://example.app.heads.com/oauth2/v1/revoke" -H "Authorization: Bearer eyJ…"
# → 200, empty body
```

- **The standard form**: a form or JSON body with `token` and the client's authentication (a public client its id alone). `token` is an access token or a refresh token, expired or not. `token_type_hint` may be sent and decides nothing. The client must be the one the token was issued to.
- **The bearer form**: `Authorization: Bearer <access token>` and no body, or a form body with `access_token` and no header. It revokes a live access token.
- **A request with a `Bearer` header is always the bearer form**: its body is not read, whatever it names. With a header whose token is no live access token, the answer is `200` and nothing is revoked, the token named in the body included.
- **The answer is `200` with an empty body, also when nothing was revoked**: a value that is no token, a token already revoked, an ID token in the header. A `200` does not say a token was revoked. Introspect, or call the API, to know.
- **A revoked token** is `401` on the API and `{"active": false}` at once, and its refresh token answers `400`, `Token has been revoked`.

| Status | `error` | When |
|---|---|---|
| `401` | `unauthorized` | No token at all: no `Bearer` header, no `token`, no `access_token` in a form. `access_token` in a JSON body does not count, and a body with no content type is not read. With `WWW-Authenticate: Bearer` and `"error_description": "The request requires user authentication."` |
| `400` | `invalid_request` | The standard form with no client id (``Check the `client_id` parameter``); a JSON content type with a body that is not JSON (`The body is not JSON.`) |
| `401` | `invalid_client` | The standard form with an unknown client or a wrong secret |
| `400` | `invalid_grant` | The standard form with a token of another client: `"error_details": "Token is not linked to client"`. The token still works |

---

## Introspection

`POST /oauth2/v1/introspect` (RFC 7662) says whether a token is active, for a service that receives tokens from others.

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/introspect" \
  -u "erp-integration:<secret>" -d "token=eyJ…"
```
```json
{
  "iss": "https://example.app.heads.com/oauth2/v1",
  "cid": "erp-integration",
  "scope": "me products:read",
  "exp": 1797973794,
  "nbf": 1797970194,
  "iat": 1797970194,
  "jti": "c20304a0…",
  "active": true,
  "client_id": "erp-integration",
  "token_type": "access_token"
}
```

- **The request**: a form or JSON body with `token`, the client's authentication, and `token_type_hint=refresh_token` for a refresh token.
- **Who may ask**: a confidential client that holds the grant `client_credentials`, with its secret. A public client, and a login client without that grant, get `401` `invalid_client`. Such a client may ask about any token of the server, not only its own.
- **An access token is active exactly when the API would take it** ([Access Tokens](#access-tokens)), with one exception: a token with no API scope left is still active, with `"scope": ""` or its login scopes alone, and the API refuses it.
- **An active access token** answers `active` `true`, `scope` (the scopes its client still holds, sorted by name), `client_id`, `token_type` `"access_token"`, and the token's claims: `iss`, `cid`, `exp`, `nbf`, `iat`, `jti`, and `sub` for a token of the code flow.
- **A refresh token is looked up only with `token_type_hint=refresh_token`.** Without the hint it reads `{"active": false}`. Active, it answers:

```json
{
  "client_id": "web-shop",
  "access_token_id": "f5391c11…",
  "refresh_token_id": "3ddac6f0…",
  "scope": "email me openid profile",
  "user_id": "877c002c…",
  "expire_time": 1800562191,
  "active": true,
  "token_type": "refresh_token"
}
```

- **Everything else answers `200` `{"active": false}`** and nothing more: an expired, revoked or rotated-out token, a token changed after it was signed, a value that is no token, an ID token, a token of a deleted client, of an inactive user, of a user with no `agent`, of a client that no user holds.

| Status | `error` | When |
|---|---|---|
| `400` | `invalid_request` | No `token` or an empty one (``Missing `token` parameter in request body``); no client (``Check the `client_id` parameter``) |
| `401` | `invalid_client` | [How a Client Authenticates](#how-a-client-authenticates); a public client; a client without `client_credentials` |
| `400` | `unsupported_token_type` | A `token_type_hint` other than `access_token`, `refresh_token`, `auth_code`. `"error_description": "Unsupported token_type_hint"` |

---

## Userinfo

`GET` or `POST /oauth2/v1/userinfo` answers the claims of a token's user. The answer below is for a token that carries all six login scopes.

```bash
curl -H "Authorization: Bearer eyJ…" "https://example.app.heads.com/oauth2/v1/userinfo"
```
```json
{
  "iss": "https://example.app.heads.com/oauth2/v1",
  "sub": "877c002c…",
  "aud": "web-shop",
  "name": "Anna Lind",
  "given_name": "Anna",
  "family_name": "Lind",
  "email": "anna@example.com",
  "email_verified": true,
  "phone_number": "+46701234567",
  "phone_number_verified": false,
  "address": {
    "street_address": "Kungsgatan 1",
    "locality": "Stockholm",
    "region": "Stockholms län",
    "postal_code": "11143",
    "country": "SE"
  },
  "identity_verified": true
}
```

- **The token** is that of a `Bearer` header, else `access_token` of a form body (by `POST`). Nothing else is read: not a JSON body, not a query.
- **A token is taken as the API takes it** ([Access Tokens](#access-tokens)), except that it needs no API scope: a token of `openid` alone answers `iss`, `sub` and `aud`.
- **The claims follow the scopes of the token that its client still holds.** `iss`, `sub` (the user's key) and `aud` (the client's id) always; `profile` gives `name`, `given_name`, `family_name`; `email` gives `email`, `email_verified`; `phone` gives `phone_number`, `phone_number_verified`; `address` gives `address` (`street_address`, `locality`, `region`, `postal_code`, `country`) when the person has a main address; `identity` gives `identity_verified`. The national id itself is never answered.
- A claim whose value the person does not have is left out: with `email` and no e-mail address, the answer has `email_verified` alone.
- **A client-credentials token** answers the claims of the client's user, when that user's agent is a person.

| Status | When |
|---|---|
| `401`, `WWW-Authenticate: Bearer` | No token: no header, a Basic header, `access_token` in a JSON body or in the query |
| `401`, `WWW-Authenticate: Bearer error="invalid_token"` | A token the API would not take for a reason other than its scopes: a value that is no token, an expired token, an ID token, the token of an inactive user, of a user with no `agent`, of a client that no user holds |
| `404` `not_found` | The agent of the token's user is no person; the server is off |

Both `401` answers have the body `{"error": "unauthorized", "error_description": "The request requires user authentication."}`.

---

## Discovery and the Key List

```bash
curl "https://example.app.heads.com/oauth2/v1/.well-known/openid-configuration"
```
```json
{
  "issuer": "https://example.app.heads.com/oauth2/v1",
  "authorization_endpoint": "https://example.app.heads.com/oauth2/v1/authorize",
  "token_endpoint": "https://example.app.heads.com/oauth2/v1/token",
  "userinfo_endpoint": "https://example.app.heads.com/oauth2/v1/userinfo",
  "jwks_uri": "https://example.app.heads.com/oauth2/v1/.well-known/jwks.json",
  "revocation_endpoint": "https://example.app.heads.com/oauth2/v1/revoke",
  "introspection_endpoint": "https://example.app.heads.com/oauth2/v1/introspect",
  "scopes_supported": ["read:api", "write:api", "me", "org:read", "…", "admin", "debug", "openid", "profile", "email", "phone", "address", "identity"],
  "response_types_supported": ["code"],
  "grant_types_supported": ["authorization_code", "refresh_token", "client_credentials"],
  "token_endpoint_auth_methods_supported": ["client_secret_basic", "client_secret_post", "none"],
  "subject_types_supported": ["public"],
  "id_token_signing_alg_values_supported": ["EdDSA"],
  "code_challenge_methods_supported": ["S256"]
}
```

- Every address is the issuer followed by the route. **Discovery follows `publicURL`**: a wrong `publicURL` gives a discovery document and an `iss` that name another host, while the routes answer where they are.
- `scopes_supported` is the whole catalogue: `read:api`, `write:api`, every fine-grained scope, and the six login scopes. The scopes of config panels and key-value stores (`<name>:read`, `<name>:write`) are valid and are not in it.
- `id_token_signing_alg_values_supported` is the one configured algorithm.

```bash
curl "https://example.app.heads.com/oauth2/v1/.well-known/jwks.json"
```
```json
{
  "keys": [
    { "kty": "OKP", "crv": "Ed25519", "x": "11qYAYKx…", "alg": "EdDSA", "use": "sig", "kid": "kQ2x8Jw0…" }
  ]
}
```

- Each key is a public JWK: `kty` and the members of its kind (`crv` and `x` for `EdDSA`), with `alg`, `use` `"sig"` and `kid`.
- The first key is the one that signs: the `kid` of a token just issued is `keys[0].kid`. The keys after it are retired keys that still verify.

---

## Signing Keys

A key is changed in one of two ways, and they differ in what happens to the tokens already issued.

**Rotation** is the action `rotateKeyPair` (scope `config`). It makes a new pair of the same algorithm and ends no token.

```
POST /v1/config/oauth2/actions/rotateKeyPair
true

200  null

GET https://example.app.heads.com/oauth2/v1/.well-known/jwks.json
200  { "keys": [ { …, "kid": "<new>" }, { …, "kid": "<old>" } ] }
```

- New access tokens, refresh tokens and ID tokens are signed with the new key and carry its `kid`. `publicKeyPem` of the configuration reads the new public key.
- The old public key stays in the key list, after the current one, and still verifies: a token from before the rotation works on the API and at `/userinfo`, introspects active and refreshes, and a code from before is exchanged. A refresh, and the exchange of such a code, give tokens signed with the new key.
- Several rotations stack: the key list holds the current key first, then the retired keys, the oldest first. A token signed two rotations back works as one signed one rotation back.
- At the action's path the answer is `200` `null`; in a `PATCH` of the configuration (`{"actions": {"rotateKeyPair": true}}`) it is the configuration with the new `publicKeyPem`. `false` answers the same and does nothing. A body at the action's path that is no boolean is `400` `failed coercion`.
- A retired key verifies until the time of the rotation plus the longest life any token can have: the longest access or refresh lifetime of any client, never less than an hour. With default lifetimes that is 30 days. After that it leaves the key list.

**Replacement** is a key pair written in any other way: `privateKeyPem` and `publicKeyPem` by `PUT` or `PATCH`, or a change of `algorithm` alone.

```
PATCH /v1/config/oauth2
{ "privateKeyPem": "-----BEGIN PRIVATE KEY-----\n…", "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n…" }

200  { "@type": "oauth2 config", …, "privateKeyPem": "********", "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n…" }
```

- After a key pair is written, every token signed before it stops at the next request, the tokens under the retired keys included, and the key list holds the new key alone.
- What a token from before answers: the API `401`; introspection `200` `{"active": false}`; `/userinfo` `401`; a refresh `400` `invalid_request`, `Cannot decrypt the refresh token`; the exchange of a code from before `400` `invalid_request` with `"error_description": "malformed jwt"`. `/revoke` answers `200` as it does for any token.
- A client gets `401` on the API and must ask for a new token: client credentials at once, a login by signing in again (its refresh token is dead too).
- A change of `algorithm` alone stops the tokens the current key signed under the old algorithm, and no others. With an RSA key under `RS256`, a `PATCH` of `{"algorithm": "RS384"}` answers `200` and keeps the key and its `kid`; the key reads `"alg": "RS384"` in the key list, and to the tokens it signed under `RS256` the API answers `401` and introspection `{"active": false}`. A token issued after the change works.
- After a change of `algorithm` alone the key list still holds the retired keys, each with the algorithm it was retired under. A token under a retired key verifies until that key's time is out: the API answers `200` to it and introspection `"active": true`.
- The tokens are refused for their signature. They are not removed: when the earlier key pair, or the earlier algorithm, is written back, the tokens signed under it that have not expired work again, and those signed in between stop.

**What a client must do.**

- A client that only sends its token to the API does nothing at a rotation.
- A client that verifies tokens itself picks the key by the token's `kid`. When the `kid` is not among the cached keys, it reads the key list again. It does not pin one key.
- A client that verifies tokens itself takes access tokens only. An ID token verifies under the same key, with the same `iss` and an `exp` that has not passed. An access token carries `jti`, `cid` and `scope`; an ID token carries none of them, and its `aud` is a client's id. Refuse a token that has no `jti` or no `cid`.
- Verifying a signature does not replace the API's answer: a revoked token still verifies.

Once a day expired tokens, expired codes and retired keys past their time are removed. No request answers differently for it.

---

## Errors

Every error of the routes is a JSON object:

```json
{
  "error": "invalid_scope",
  "error_description": "The requested scope is invalid, unknown, or malformed",
  "error_details": "Check the `kv` scope(s)"
}
```

| Status | `error` | Routes | Meaning |
|---|---|---|---|
| `400` | `invalid_request` | `token`, `revoke`, `introspect`, `authorize` | A parameter is missing or wrong; a body that is not JSON; a used or expired code; a dead refresh token. `error_details` says which |
| `400` | `invalid_grant` | `token`, `revoke` | A wrong `code_verifier`; a token of another client at `revoke` |
| `400` | `invalid_scope` | `token`, `authorize` | A scope outside the catalogue; a refresh that asks for more than the token had |
| `400` | `unsupported_grant_type` | `token` | A grant type the server does not have, or none; a body under a content type that is not read |
| `400` | `unsupported_token_type` | `introspect` | A `token_type_hint` the server does not have |
| `400` | `unsupported_response_type` | `authorize` | A response type other than `code` |
| `400` | `login_required` | `authorize` | `prompt` other than `login` |
| `401` | `invalid_client` | `token`, `revoke`, `introspect`, `authorize` | The client is unknown, sent a wrong secret or none; at `token` and `introspect` also a client that does not hold the grant or whose user is inactive; at `authorize` also an address that is not registered |
| `401` | `unauthorized_client` | `authorize` | The client does not hold `authorization_code` |
| `401` | `unauthorized` | `revoke`, `userinfo` | No token, or at `userinfo` one that is not taken. With a `WWW-Authenticate: Bearer` challenge |
| `404` | `not_found` | all | The server is off; at `userinfo` also a user whose agent is no person |

At `authorize`, the errors of a request with a registered `redirect_uri` are not answered with these statuses: they go to the redirect address as query parameters ([Where an error goes](#step-1-authorize)).

The API itself answers a token it does not take with its own `401` document ([Access Tokens](#access-tokens)), which has `@type` and no `error_details`.

---

## Sync Webhooks and OAuth2 Clients

A [sync webhook](sync-webhooks.md#authorized-scopes) names an OAuth2 client as its `oauth2Client` and runs with that client's `scopes`, user and `node`, read from the client record at each run. It asks the token endpoint for nothing and holds no token: the client's `secret`, `grants`, `isConfidential` and lifetimes play no part in a webhook. A webhook's client is made as [The Client Record](#the-client-record) says, under a user and with a `node`.

---

## Pitfalls

- **`200` from the token endpoint is not `200` from the API.** A token of a client whose user has no `agent`, of a client that no user holds, or with `"scope": ""`, is issued and then refused. Call `GET /v1/scopes` once with a new token.
- **`DELETE` of a client under its user does not stop the client.** It still gets tokens, and nothing takes them. Delete at `/v1/oauth2-clients/clientID=<id>`.
- **A client that is not marked confidential is public**, whatever secret it holds, and a public client that sends a secret is refused.
- **A scope the client lacks is dropped without an error**, at the token endpoint and at `/authorize`. The token's `scope` says what was granted.
- **The login scopes open nothing on the API.** Ask for `me` or another API scope beside `openid`.
- **A public client is held to PKCE only where `requirePKCE` is `true`.** Where it is `false`, a code asked for without a challenge is exchanged with the `client_id` alone.
- **An ID token passes a check of signature, `iss` and `exp`.** A service that verifies tokens itself refuses a token with no `jti` or no `cid`.
- **`aud` of an access token is what the token request sent.** Do not go by it.
- **A code lives 60 seconds.**
- **The `redirect_uri` of the exchange is the text of the authorization request**, and a login with no `redirect_uri` still needs one at the exchange: the client's first address as its `redirectURIs` read, which is sorted and may not be the one written first.
- **A refresh ends the old access token at once.**
- **A refresh token introspects inactive without `token_type_hint=refresh_token`.**
- **Revocation with a `Bearer` header ignores the body**, and a `200` from `/revoke` does not say a token was revoked. A token of another client is `400` there.
- **Introspection is active for a token with no API scope left**, and the API refuses that token.
- **Writing a key pair is not rotating.** A `PATCH` of `privateKeyPem` ends every token. Use `rotateKeyPair`.
- **`/v1/config/oauth2` is `404` under `admin`.** It needs `config`.
- **A client written under `admin` alone has no `node`.** The answer is `200`; read `node` in it.

---

## Related

- [Credentials → OAuth2 clients](credentials.md#oauth2-clients): the client among the ten credential types, and how its secret reads
- [Users → Deactivating a user](users.md#deactivating-a-user): what stops with the user
- [Sync Webhooks → Authorized Scopes](sync-webhooks.md#authorized-scopes): the client of a webhook
- [Overview → Authentication](overview.md#authentication): an API key and a bearer token side by side
