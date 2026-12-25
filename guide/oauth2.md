# Connect with OAuth2

An integration that sends a static API key can send tokens instead, and an app can sign a person in and act as that person. This guide takes both from the first request to the last. An ERP integration gets a client, asks for a token with client credentials, calls the API with it and gives up its API key. Then a web shop signs a person in with the authorization code flow, refreshes the session, signs the person out, and a service checks a token it was handed. At the end you know what each refusal on the way means.

**Base URL:** `https://example.app.heads.com/api/v1`
**OAuth2 server:** `https://example.app.heads.com/oauth2/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [OAuth2: clients, tokens and the server](../reference/oauth2.md) is the contract for every request of this guide | [Credentials → OAuth2 clients](../reference/credentials.md#oauth2-clients) | [Provisioning Users and Access](provisioning-users.md)

---

## Before you start

**Scopes.**

| Scope | What the guide does under it |
|---|---|
| `admin` | Creates and deletes the two clients, and deletes the API key ([steps 1](#step-1--make-a-client), [5](#step-5--replace-the-api-key) and [6](#step-6--sign-a-person-in-the-authorization-code-flow)) |
| `supply-chains:read` | Beside `admin` on the key that writes a client, so that the client's `node` is stored ([The Client Record](../reference/oauth2.md#the-client-record)) |
| `config` | Only for the part on signing keys ([step 12](#step-12--when-the-signing-key-changes)) |
| `me`, `products:read` | The scopes of the integration's own client, for its API calls |

**What must exist.**

- **A user with an `agent`**, for the integration: here `com.example.userId=U-1`. [Provisioning Users and Access](provisioning-users.md#step-2--the-user-account) makes one. A client is a credential on a user, and a client-credentials token acts as that user.
- **The integration's API key, on that user**: identifier `com.example.keyId=erp-integration`, scopes `me` and `products:read`. [Step 5](#step-5--replace-the-api-key) deletes it. [Provisioning Users and Access](provisioning-users.md#step-3--credentials) makes a key of the same identifier with the scopes `products:read`, `products:write` and `stock:read`: this guide means a key with `me` and `products:read`, so write those scopes when you make it, or `PATCH` them onto the key. Without the key, the `DELETE` of step 5 answers an empty `200` and not the body printed there.
- **The company the clients act within**: here `com.example.companyId=C-1`, Example AB. A `node` that names no company is not refused: the client is bound to a new agent without a name.
- **The OAuth2 server, switched on.** [Step 0](#step-0--is-the-server-there) asks.
- **For steps 6 to 10: the sign-in pages of the tenant and a person who can sign in there** with an e-mail address and a password. The pages are not part of this reference.

The token endpoint takes no API key. The requests to `/oauth2/v1` carry the client's id and secret, or a token.

---

## Step 0 — Is the server there

```bash
curl "https://example.app.heads.com/oauth2/v1/.well-known/openid-configuration"
```

The answer is `200`:

```json
{
  "issuer": "https://example.app.heads.com/oauth2/v1",
  "authorization_endpoint": "https://example.app.heads.com/oauth2/v1/authorize",
  "token_endpoint": "https://example.app.heads.com/oauth2/v1/token",
  "userinfo_endpoint": "https://example.app.heads.com/oauth2/v1/userinfo",
  "jwks_uri": "https://example.app.heads.com/oauth2/v1/.well-known/jwks.json",
  "revocation_endpoint": "https://example.app.heads.com/oauth2/v1/revoke",
  "introspection_endpoint": "https://example.app.heads.com/oauth2/v1/introspect",
  "scopes_supported": ["read:api", "write:api", "me", "…"],
  "response_types_supported": ["code"],
  "grant_types_supported": ["authorization_code", "refresh_token", "client_credentials"],
  "token_endpoint_auth_methods_supported": ["client_secret_basic", "client_secret_post", "none"],
  "subject_types_supported": ["public"],
  "id_token_signing_alg_values_supported": ["EdDSA"],
  "code_challenge_methods_supported": ["S256"]
}
```

Read three members:

- `issuer`: the `iss` of every token the server signs. It follows the server's configuration, so check that it names the host you called.
- `token_endpoint`: where every grant is asked for.
- `grant_types_supported`: the three grants of this guide.

A `404` with `"error": "not_found"` says the tenant's server is off. An administrator sets it up with one write of `/v1/config/oauth2`: see [Setting the Server Up](../reference/oauth2.md#setting-the-server-up).

---

## Step 1 — Make a client

The integration gets a client of its own, on its user. Generate the secret on your side and keep it: no read returns it.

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

The answer is `200`:

```json
[{
  "@type": "oauth2 client",
  "identifiers": { "@type": "oauth2 client identifiers", "key": "5cd9ad9d…", "clientID": "erp-integration" },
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

- **`isConfidential: true` and a `secret`** are what client credentials need. A client without `isConfidential` is a public client, whatever secret it holds, and gets no client-credentials token.
- **`scopes`** is the cap: a token of the client never carries more.
- **`node`** is the company or store the tokens act within. Read it in the answer: under a key that cannot read the agent the answer is `200` and the client has no `node`.
- **The lifetimes read `0`** until set. An access token then lives 3600 seconds.
- **Generate the secret without a colon**: a secret with one does not work in a Basic header ([How a Client Authenticates](../reference/oauth2.md#how-a-client-authenticates)).

**Refusals met.**

- Under a key without `admin`, such as the integration's own key with `me` and `products:read`, the request answers `404` `not found` with `"url": "/v1/users/com.example.userId=U-1/oauth2Clients"`, and no client is made. `GET /v1/oauth2-clients/clientID=erp-integration` is a `404` under that key too.
- **An identifier that names no user is not refused.** `POST /v1/users/com.example.userId=U-9/oauth2Clients`, where no user carries `U-9`, answers `200`: it makes the client and a user `U-9` with no `agent`. The token endpoint then answers `200` to the client and the API answers `401` to every token of it, until the user is given an `agent` ([step 3](#step-3--call-the-api)). Read the user before you write below it.

---

## Step 2 — Get a token with client credentials

The client sends its id and secret in a Basic header:

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -u "erp-integration:generate-a-long-random-value-here" \
  -d "grant_type=client_credentials"
```

The answer is `200`:

```json
{ "token_type": "Bearer", "expires_in": 3599, "access_token": "eyJ…", "scope": "me products:read" }
```

- **`scope`** says what the token carries. With no `scope` in the request it is every scope the client holds. With `scope=products:read` in the request the answer reads `"scope": "products:read"`.
- **`expires_in`** is the seconds the token has left, `3599` or `3600` for a client that states no lifetime.
- **There is no `refresh_token`**: the answer has these four members.
- The answer carries `cache-control: no-store`. Do not log it.

**Refusals met.**

| Answer | When it was met |
|---|---|
| `401` `invalid_client`, `"error_details": "Client has been revoked or is invalid."` | A wrong secret. The client with `isConfidential` set to `false`. The client's user set `inactive` |
| `400` `invalid_scope`, ``"error_details": "Check the `nope` scope(s)"`` | `scope=me nope`: a name outside the catalogue refuses the whole request |

The three causes of the `401` read alike. The whole answer:

```json
{
  "error": "invalid_client",
  "error_description": "Client authentication failed",
  "error_details": "Client has been revoked or is invalid."
}
```

A scope of the catalogue that the client does not hold is not refused: it is dropped, and `scope` in the answer is shorter than what was asked for. See [Client Credentials](../reference/oauth2.md#client-credentials).

---

## Step 3 — Call the API

Send the token in the `Authorization` header. Ask first what it reaches:

```bash
curl -H "Authorization: Bearer eyJ…" "https://example.app.heads.com/api/v1/scopes"
# → 200 ["me","products:read"]
```

Then the real request:

```bash
curl -H "Authorization: Bearer eyJ…" \
  "https://example.app.heads.com/api/v1/products~take(1)~just(identifiers,name)"
# → 200 [{"@type":"product","identifiers":{"@type":"common identifiers","key":"0c9f98bd…","com.example.sku":"W-1"},"name":"Widget"}]
```

- `GET /v1/me` answers the agent of the client's user.
- A collection outside the token's scopes is a `404`, as for an API key: `GET /v1/stores~take(1)` answers `404` `not found` to this token.

The token is a signed JWT. Its header and claims, decoded:

```json
{ "alg": "EdDSA", "kid": "kQ2x8Jw0…" }
{ "iss": "https://example.app.heads.com/oauth2/v1", "cid": "erp-integration", "scope": "me products:read",
  "exp": 1797975110, "nbf": 1797971510, "iat": 1797971510, "jti": "3062a85c…" }
```

**A `401` from the API does not say why.** It is the same document for every cause:

```json
{
  "@type": "unauthorized",
  "error": "The request requires user authentication.",
  "details": "An authorization key or token is missing or invalid."
}
```

A `200` from the token endpoint is not a `200` from the API. When a new token is refused, check in this order:

1. **The user's `agent`.** `GET /v1/users/com.example.userId=U-1~just(identifiers,agent)`. A token of a client whose user has no `agent` is issued and then refused. Give the user an `agent` and the same token works at the next request: `GET /v1/scopes` answered `401` before the `PATCH` below and `200` `["me","products:read"]` after it.

    ```bash
    curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=U-1" \
      -H "Content-Type: application/json" \
      -d '{"agent": {"identifiers": {"com.example.personId": "P-1"}}}'
    ```

2. **`scope` in the token's answer.** A token with `"scope": ""` is refused on every request.
3. **The client.** A client deleted under its user, and a client that no user holds, get tokens that nothing takes.

The whole list is in [Access Tokens](../reference/oauth2.md#access-tokens).

---

## Step 4 — Keep the token

- **Reuse the token** until shortly before `expires_in` runs out, then ask for a new one as in step 2. Count from the moment the answer arrived.
- **There is no refresh for client credentials.** The next token is asked for with the id and secret again.
- **A new token does not end the one before it.** Two tokens of the client, asked for one after the other, both answered `200` on `GET /v1/scopes`. Workers that each ask for a token do not put one another out.
- **On a `401` from the API**, ask for a new token once and send the request again. If the second answer is a `401` too, stop and go through the list of step 3: asking again will not help.

---

## Step 5 — Replace the API key

Run both for a while. The integration's key and its token read the same data:

```bash
curl -X GET -u ":<the integration's key>" "https://example.app.heads.com/api/v1/products~take(1)~just(identifiers)"
curl -H "Authorization: Bearer eyJ…" "https://example.app.heads.com/api/v1/products~take(1)~just(identifiers)"
# → both 200, the same product
```

When every caller sends tokens, delete the key at `/v1/apikey-credentials`:

```bash
curl -X DELETE -u ":banana" \
  "https://example.app.heads.com/api/v1/apikey-credentials/com.example.keyId=erp-integration"
```

```json
{ "deletedCount": 1, "info": "Deleted 1 items" }
```

Afterwards the key's address reads `null`, the user's `apikeyCredentials` reads `[]`, a request under the key answers `401`, and the token still answers `200`. The key and the client are two credentials on one user: removing one leaves the other.

---

## Step 6 — Sign a person in: the authorization code flow

An app that signs a person in gets a client of its own.

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1/oauth2Clients" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"clientID": "web-shop"},
    "isConfidential": true,
    "secret": "generate-another-long-random-value",
    "grants": ["authorization_code", "refresh_token"],
    "redirectURIs": ["https://app.example.com/callback"],
    "scopes": ["openid", "profile", "email", "me"],
    "node": {"identifiers": {"com.example.companyId": "C-1"}}
  }]'
```

The answer is `200` with the client. Its `scopes` read back sorted: `["email", "me", "openid", "profile"]`.

- **`grants`**: `authorization_code` for the sign-in and `refresh_token` to refresh.
- **`redirectURIs`**: the addresses the server may send the browser back to.
- **`scopes`**: `openid` for an ID token, `profile` and `email` for the claims wanted, and one API scope. The login scopes open nothing on the API: without `me` or another API scope the access token is a `401` on `/api/v1`.
- **Confidential or public.** A server-side app keeps a secret and is confidential, as here. A browser or desktop app cannot keep one: make its client without `isConfidential` and without a `secret`. It sends its `client_id` alone and relies on PKCE ([The Authorization Code Flow](../reference/oauth2.md#the-authorization-code-flow)). The server holds a client to PKCE only where `requirePKCE` of the server's configuration is `true` ([Setting the Server Up](../reference/oauth2.md#setting-the-server-up)): where it is `false`, an authorization request with no `code_challenge` gets a code, and the code is exchanged with the `client_id` alone. Have `requirePKCE` set to `true` before you make a public client.
- The tokens of this flow act as the person who signs in, not as the client's user.

**Before the redirect**, the app makes three values and keeps them with the browser session:

```bash
STATE=$(openssl rand -hex 16)
VERIFIER=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')
CHALLENGE=$(printf '%s' "$VERIFIER" | openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')
```

- `state` comes back with the code. It ties the answer to the browser session that asked.
- `code_verifier` is 43 to 128 characters; the challenge is its SHA-256 in base64url. The verifier `dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk` gives the challenge `E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM`.

**Send the browser to `/authorize`:**

```
GET https://example.app.heads.com/oauth2/v1/authorize?response_type=code&client_id=web-shop
    &redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback&scope=openid%20profile%20email%20me
    &state=af0ifjsldkj&nonce=n-1
    &code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256

302  Location: /auth/s/cmVzcG9uc2VfdHlwZT1jb2Rl…

    … the person signs in with e-mail and password …

302  Location: https://app.example.com/callback?code=eyJ…&state=af0ifjsldkj
```

- The first `302` goes to the sign-in page of the same server. The server keeps no session: every authorization request goes through the sign-in.
- No consent screen follows the sign-in. The browser is sent to the redirect address with `code` and `state` in the query, and nothing else.
- **Compare `state`** with the value kept for the session before doing anything with the code. Drop the answer when they differ.

**Refusals met.** Where the request names a known client and one of its registered addresses, an error goes to that address as a redirect. In every other case it is a JSON answer at the route, and the browser stays on the server.

| Request | Answer |
|---|---|
| A `client_id` the server does not have | `401` JSON: `invalid_client`, `"error_details": "Client has been revoked or is invalid."` |
| A `redirect_uri` that is not registered (`https://app.example.com/other`) | `401` JSON: `invalid_client`, `"error_details": "Invalid redirect_uri"` |
| `scope=openid nope` | `302` to `https://app.example.com/callback?error=invalid_scope&error_description=The+requested+scope+is+invalid%2C+unknown%2C+or+malformed&error_details=Check+the+%60nope%60+scope%28s%29&state=af0ifjsldkj` |
| `prompt=none` | `302` to `https://app.example.com/callback?error=login_required&error_description=This+request+cannot+be+completed+without+user+login.&state=af0ifjsldkj` |

The callback handler reads `error` before it looks for `code`, and compares `state` in both cases.

---

## Step 7 — Exchange the code

The code lives 60 seconds and is used once. Exchange it at once, from the server side, with the same `redirect_uri` and the verifier:

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -u "web-shop:generate-another-long-random-value" \
  -d "grant_type=authorization_code&code=eyJ…" \
  --data-urlencode "redirect_uri=https://app.example.com/callback" \
  -d "code_verifier=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
```

The answer is `200`:

```json
{
  "token_type": "Bearer",
  "expires_in": 3600,
  "access_token": "eyJ…",
  "refresh_token": "eyJ…",
  "scope": "me openid profile email",
  "id_token": "eyJ…"
}
```

Keep `access_token` and `refresh_token` with the session. Who signed in is in the ID token, decoded:

```json
{ "alg": "EdDSA", "kid": "kQ2x8Jw0…" }
{ "iss": "https://example.app.heads.com/oauth2/v1", "sub": "877c002c…", "aud": "web-shop",
  "name": "Anna Lind", "given_name": "Anna", "family_name": "Lind", "email": "anna@example.com",
  "auth_time": 1797971551, "exp": 1797975151, "iat": 1797971551, "nonce": "n-1" }
```

- `sub` is the key of the user, `aud` the client, `nonce` the value of the authorization request: compare it.
- The same claims are answered by `/userinfo` for the access token:

```bash
curl -H "Authorization: Bearer eyJ…" "https://example.app.heads.com/oauth2/v1/userinfo"
# → 200 {"iss":"https://example.app.heads.com/oauth2/v1","sub":"877c002c…","aud":"web-shop","name":"Anna Lind",
#        "given_name":"Anna","family_name":"Lind","email":"anna@example.com","email_verified":true}
```

- On the API the access token acts as the person: `GET /v1/me~just(fullName)` answers `{"@type":"person","fullName":"Anna Lind"}` and `GET /v1/scopes` answers `["me"]`. The login scopes are in the token and not in that list.

**Refusals met.** Each is a `400`; the text is `error_details`.

| `error` | `error_details` | When it was met |
|---|---|---|
| `invalid_grant` | `Failed to verify code challenge.` | The verifier of another authorization request |
| `invalid_request` | ``Check the `code_verifier` parameter`` | No `code_verifier`, for a code that has a challenge |
| `invalid_request` | `Invalid redirect URI` | `redirect_uri` with a trailing slash added: it must be the text sent to `/authorize` |
| `invalid_request` | `Authorization code is expired or revoked` | The same code a second time, after its exchange. And a code exchanged 65 seconds after the redirect |

The three refusals above the last did not use the code up: sent correctly after them, within its 60 seconds, the code was exchanged. A used or expired code is `invalid_request`, not `invalid_grant`: tell it from a malformed request by `error_details`, and send the person through `/authorize` again.

---

## Step 8 — Refresh

Before the access token runs out, trade the refresh token for a new pair:

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -u "web-shop:generate-another-long-random-value" \
  -d "grant_type=refresh_token&refresh_token=eyJ…"
```

```json
{ "token_type": "Bearer", "expires_in": 3600, "access_token": "eyJ…", "refresh_token": "eyJ…", "scope": "me openid profile email" }
```

- **Both tokens are new**, and the answer has no `id_token`.
- **The old access token is dead at once**: `GET /v1/scopes` with it answered `401` right after the refresh, and `200` with the new one.
- **The old refresh token is refused** from then on.
- **Store both new tokens before using either.** A refresh whose answer is lost has ended the old pair all the same.
- **One refresher per session.** Of two workers that send the same refresh token, the second gets the refusal below.
- **A refused refresh ends nothing**: the access token of the session answered `200` after it.

**Refusals met.** Both are `400` `invalid_request`.

| `error_details` | When it was met | What to do |
|---|---|---|
| `Token has been revoked` | The refresh token of before the refresh, sent again. A refresh token after its session was revoked (step 9) | If another worker holds the new pair, use that. Otherwise the person signs in again |
| `Token has expired` | A refresh token past the client's `refreshTokenLifetimeSeconds` | The person signs in again |

A refresh token lives 30 days for a client that states no lifetime. Its access token outlives it when the lifetimes say so: with a refresh lifetime of 5 seconds, the access token still answered `200` after the refresh was refused.

---

## Step 9 — Sign out: revoke

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/revoke" \
  -u "web-shop:generate-another-long-random-value" \
  -d "token=<the refresh token>"
# → 200, empty body
```

Both tokens of the session are dead:

- the access token answers `401` on the API and introspects `{"active": false}`;
- the refresh token is refused with `Token has been revoked` and introspects `{"active": false}`.

**A `200` does not say that a token was revoked.** The same request a second time answers `200` with an empty body too. To know, call the API with the access token or introspect it. The other form of the request, and what it ignores, is in [Revocation](../reference/oauth2.md#revocation).

Revoking ends the tokens. It does not sign the person out of anything else: the server holds no session to end.

---

## Step 10 — Check a token: introspect

A service that receives tokens from others asks the server whether one is good. It asks as a client of its own: a confidential client that holds the grant `client_credentials`. The integration's client of step 1 is one.

```bash
curl -X POST "https://example.app.heads.com/oauth2/v1/introspect" \
  -u "erp-integration:generate-a-long-random-value-here" \
  -d "token=eyJ…"
```

Sign the person in again (steps 6 and 7): the session of step 9 is revoked, and its tokens introspect `{"active": false}`. For a live access token of the new session the answer is `200`. The values printed, here and for the refresh token below, are those of the first sign-in:

```json
{
  "iss": "https://example.app.heads.com/oauth2/v1",
  "cid": "web-shop",
  "scope": "email me openid profile",
  "sub": "877c002c…",
  "exp": 1797975151,
  "nbf": 1797971551,
  "iat": 1797971551,
  "jti": "7b2af69d…",
  "active": true,
  "client_id": "web-shop",
  "token_type": "access_token"
}
```

- **`active: true`** says the API would take the token, with one exception: a token with no API scope left is active and refused. Read `scope` too.
- **A client may ask about any token of the server**, not only its own: the token above is the web shop's.
- **Everything else is `200` `{"active": false}`** and nothing more: a value that is no token, a revoked token, a token rotated out by a refresh.
- **A refresh token needs `token_type_hint=refresh_token`.** Without the hint a live refresh token read `{"active": false}`. With it:

```json
{
  "client_id": "web-shop",
  "access_token_id": "7b2af69d…",
  "refresh_token_id": "c30279d3…",
  "scope": "email me openid profile",
  "user_id": "877c002c…",
  "expire_time": 1800563552,
  "active": true,
  "token_type": "refresh_token"
}
```

**Refusal met.** The web shop's client, which holds no `client_credentials`, asked with its right secret and got `401` `invalid_client`, `"error_details": "Client has been revoked or is invalid."` A login client cannot introspect.

---

## Step 11 — Verify a token yourself (optional)

A service can check a token's signature without a request per token.

1. Read `jwks_uri` from discovery and fetch the key list:

    ```bash
    curl "https://example.app.heads.com/oauth2/v1/.well-known/jwks.json"
    ```
    ```json
    { "keys": [ { "kty": "OKP", "crv": "Ed25519", "x": "11qYAYKx…", "alg": "EdDSA", "use": "sig", "kid": "kQ2x8Jw0…" } ] }
    ```

2. Pick the key whose `kid` is the `kid` of the token's header. The `kid` of a token just issued is that of the first key.
3. Verify the signature under `alg`, over the token's first two parts.
4. Check `iss` against the issuer of discovery, and `exp` and `nbf` against the clock.
5. Check that it is an access token: it carries `jti`, `cid` (the client's id) and `scope`. Refuse a token with no `jti` or no `cid`. The ID token of step 7 passes steps 2 to 4: it has the same `kid` and `iss`, an `exp` an hour ahead and no `nbf`. It has no `jti`, no `cid` and no `scope`, and its `aud` is the client's id.
6. When a token's `kid` is not among the keys you hold, fetch the list again. Do not pin one key.

Do not go by `aud` in an access token. It is there only when the token request sent `aud` or `audience`, and it is whatever the request sent ([Access Tokens](../reference/oauth2.md#access-tokens)).

**The API's answer is still the authority.** The signature says who signed the token and when it ends. It does not say the token is still good: the access token that the refresh of step 8 rotated out, and the one that step 9 revoked, both verified under the key of the list while the API answered `401` to them. Verify locally to turn away what is forged or expired, and introspect where a revoked token must not pass.

---

## Step 12 — When the signing key changes

An administrator changes the key in one of two ways, and a client meets them differently.

**A rotation** makes a new key pair and keeps the old public key in the key list.

```
POST /v1/config/oauth2/actions/rotateKeyPair
true

200  null

GET https://example.app.heads.com/oauth2/v1/.well-known/jwks.json
200  { "keys": [ { …, "kid": "<new>" }, { …, "kid": "<old>" } ] }
```

- A client that sends its tokens to the API does nothing. The tokens from before the rotation work, introspect active and refresh. The refresh answers tokens signed with the new key.
- A client that verifies tokens itself meets a `kid` it does not hold on the next new token, and reads the key list again (step 11). The token's key is the first of the list.
- The old key stays in the list, after the current one. It stays for the longest life a token can have: 30 days on a tenant with default lifetimes.

**A replacement** is a key pair written to the configuration in any other way. It ends every token.

- The API answers `401` to every token from before it, at the next request. Introspection answers `{"active": false}` for them, and the key list holds the new key alone.
- An integration asks for a new token with its id and secret (step 2). This is the retry of step 4.
- A signed-in person signs in again: the refresh token is dead too. The refresh answers `400` `invalid_request`, `"error_details": "Cannot decrypt the refresh token"`.

The contract of both is in [Signing Keys](../reference/oauth2.md#signing-keys).

---

## What each refusal means

The refusals of this guide in one table. The server's errors are JSON objects with `error`, `error_description` and, for most, `error_details`; the API's `401` is its own document.

| Where | Status, `error` | `error_details` | Cause | What to do |
|---|---|---|---|---|
| `POST …/oauth2Clients` | `404` `not found` | | The key holds no `admin` | Write the client under a key with `admin` |
| `token`, `introspect` | `401` `invalid_client` | `Client has been revoked or is invalid.` | A wrong secret; a client that is not confidential asking for client credentials; a client that does not hold the grant; a client whose user is `inactive`; a deleted client | Read the client at `/v1/oauth2-clients/clientID=<id>` and its user. Do not retry unchanged |
| `token` | `400` `invalid_scope` | ``Check the `<name>` scope(s)`` | A scope name outside the catalogue | Correct the name. `scopes_supported` of discovery lists them |
| `authorize` | `401` `invalid_client` | `Client has been revoked or is invalid.` | An unknown or deleted `client_id` | Correct the id |
| `authorize` | `401` `invalid_client` | `Invalid redirect_uri` | An address that is not one of the client's `redirectURIs` | Register the address, or send a registered one |
| `authorize`, by redirect | `invalid_scope` | ``Check the `<name>` scope(s)`` | A scope name outside the catalogue | Correct the name |
| `authorize`, by redirect | `login_required` | | `prompt` with a value other than `login` | Leave `prompt` out |
| `token`, code | `400` `invalid_request` | `Authorization code is expired or revoked` | The code was used, or is older than 60 seconds | Send the person through `/authorize` again |
| `token`, code | `400` `invalid_grant` | `Failed to verify code challenge.` | The verifier is not the one of the challenge | Send the verifier kept with the session. The code is not used up |
| `token`, code | `400` `invalid_request` | ``Check the `code_verifier` parameter`` | No verifier | Send it |
| `token`, code | `400` `invalid_request` | `Invalid redirect URI` | Not the text sent to `/authorize` | Send the same text |
| `token`, refresh | `400` `invalid_request` | `Token has been revoked` | Rotated out by a refresh, or revoked | Use the newest pair, or sign in again |
| `token`, refresh | `400` `invalid_request` | `Token has expired` | Past the refresh lifetime | Sign in again |
| `token`, refresh | `400` `invalid_request` | `Cannot decrypt the refresh token` | The server's key pair was replaced after the token was signed | Sign in again |
| the API | `401` `unauthorized` | | The token is expired, revoked or rotated out; its client is deleted; its user has no `agent` or is `inactive`; it has no API scope | Ask for a new token once (step 4). Then the list of step 3 |
| the API | `404` `not found` | | The token is good and does not hold the scope of the resource | Give the client the scope, and ask for a new token |

Every code and text of the server is in [Errors](../reference/oauth2.md#errors).

---

## What this leaves on the tenant

| What | How to remove it |
|---|---|
| The client `erp-integration` | `DELETE /v1/oauth2-clients/clientID=erp-integration`. It answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}` and the address reads `null`. Its tokens stop at once: the API answers `401` to a token issued before, and a token request answers `401` `invalid_client` |
| The client `web-shop` | `DELETE /v1/oauth2-clients/clientID=web-shop`, with the same answer. `/authorize` then answers `401` `invalid_client` for it |
| The tokens issued on the way | Nothing to remove. They ended with a refresh, with the revocation of step 9, or with their client |
| The integration's API key | Removed in step 5. If you skipped the `DELETE` there, the key still works |
| `/v1/config/oauth2` | Not written by this guide |

- **Delete a client at `/v1/oauth2-clients`, not under its user.** `DELETE /v1/users/com.example.userId=U-1/oauth2Clients/clientID=erp-integration` answers `{"deletedCount": 1, …}` too and only takes the client off the user: it stays in `/v1/oauth2-clients` and still gets tokens, which nothing takes. See [gotcha 137](../reference/common-gotchas.md#137-an-oauth2-client-deleted-under-its-user-stays-in-v1oauth2-clients).
- A `DELETE` of a client that is already gone answers `200` with an empty body.
- After both deletes the user's `oauth2Clients` reads `[]`. The user and its agent are those you came with: the guide made neither.

---

## Related

- [OAuth2: clients, tokens and the server](../reference/oauth2.md) — the routes, the client record, the three grants, what the API checks, every error
- [Credentials → OAuth2 clients](../reference/credentials.md#oauth2-clients) — the client among the credential types, and how its secret reads
- [Credentials → API-key credentials](../reference/credentials.md#api-key-credentials) — the key that step 5 removes
- [Provisioning Users and Access](provisioning-users.md) — the user and its agent
- [Users & Authentication Examples → OAuth2 Clients](examples/users.md#oauth2-clients) — the same requests as curl one-liners
- [Overview → Authentication](../reference/overview.md#authentication) — an API key and a bearer token side by side
