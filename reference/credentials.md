# Credentials

A **credential** is one way for a [user](users.md) to prove who they are. A user can hold any number of them, of any mix of types — the same account might sign in to the back office with an email and password, unlock a POS terminal with a PIN, and drive an integration with an API key.

There are ten credential types. They differ in what identifies the record and what secret (if any) the API stores.

> **Every write here needs the `admin` scope**, and the `node` of a key or a client is stored only when the key that writes it also reads agents ([Users → Scopes](users.md#scopes)). `users:read` grants read-only access to local, retail, Entra ID and generic OIDC credentials and nothing else. `admin:read` reads all nine credential collections and OAuth2 clients, secrets masked, and the links and codes of local credentials, sign-in attempts, lockouts, the audit log and system tasks, and cannot write any of them; see [The two restricted twins](#the-two-restricted-twins-integrationsread-and-adminread). Both scopes also reach every config panel and key-value store under `/v1/context` — `admin` in clear, `admin:read` masked; see [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes). There is no `users:write`. See [Users → Scopes](users.md#scopes).

---

## Secrets go in, they never come out

This one contract explains most of the surprising behaviour in this area, so it is worth reading before the type tables.

**A read never returns a secret.** Where a secret is set, the API returns the fixed placeholder `"********"` — not the value, not a hash of it, and not a value of the right length. Where no secret is set, the member is absent. So the response tells you *whether* a secret exists, and nothing else about it.

```bash
GET /v1/local-credentials/email=ada@example.com
```

```json
{
  "@type": "local credentials",
  "identifiers": { "email": "ada@example.com" },
  "password": "********"
}
```

This is the standard write-only-field contract, and it applies to five members: `password` (local), `pin` (PIN), `token` (scan token), `apiKey` (API key) and `secret` (OAuth2 client).

**One member is write-only in another way.** `passwordHash` of local credentials takes a password in its stored form and is in no answer at all: no read holds the name, under any scope, and its own path reads `null`. It writes a stored password; no request hands one out. See [A stored password: `passwordHash`](#a-stored-password-passwordhash).

**The placeholder written back changes nothing.** `"********"` is not a value: sent where a secret is expected, it leaves the secret as it is. That holds beside other members, for a whole record read and written back, and at the member's own path. Where the secret holds nothing, nothing is stored, and a record created with the placeholder has no secret.

```bash
# GET returned "password": "********". Sent back with the change, it keeps the password
PATCH /v1/local-credentials/email=ada@example.com
{ "identifiers": { "email": "ada@new.example.com" }, "password": "********" }
# → 200  { …, "identifiers": { …, "email": "ada@new.example.com" }, "password": "********" }

# The same change without the member: the password is kept as well
PATCH /v1/local-credentials/email=ada@example.com
{ "identifiers": { "email": "ada@new.example.com" } }

# An API key created with the placeholder holds no key: the member is left out
POST /v1/users/com.example.userId=U-1/apikeyCredentials
[{ "identifiers": { "com.example.keyId": "empty" }, "apiKey": "********", "scopes": ["products:read"] }]
# → 200  [{ …, "scopes": ["products:read"] }]
```

The ways to write a secret:

| Send | What happens |
|---|---|
| The text | The secret is set. The answer shows `"********"` |
| `"********"` | Nothing. A secret that is set is kept; one that is not stays empty |
| Nothing (the member left out) | The secret is kept |
| `null` | The secret is cleared, and the member is left out of the next read |
| An empty text | On the secret of a credential, each of the five members above: cleared, as `null`, in a body and at the member's own path. The member is left out of the next read, and an API key cleared this way no longer authenticates. On a config panel's secret an empty text is stored instead ([gotcha 120](common-gotchas.md#120--written-to-a-secret-stores-an-empty-text-and-only-null-removes-it)) |
| `PUT` of `null`, or `DELETE`, at the member's own path | The secret is cleared |

A value that is no text is `400` `failed coercion`, with `"targetType": "secret"` and `"message": "The input value was not a valid secret"` in its `failedCoercions` entry.

**Which members are secrets.** The members above are typed `secret`. `GET <member>~metadata` says so, and so does the OpenAPI document:

```bash
GET /v1/apikey-credentials/com.example.keyId=erp-integration/apiKey~metadata
# → 200  { "type": "secret?", "description": "The API key used with these credentials" }
```

The member's own path reads `"********"` where the secret is set and `null` where it is not. A failed assertion of [`PUT /v1/assert`](assert.md#asserting-a-secret) names the type too, so a tool can tell which member of a failed comparison was a secret.

**Where a secret reads in clear.** No read returns a credential's secret. Two kinds of configuration secret do read in clear, to the integration they are kept for: the values of a config panel at `/v1/context/<panel>` under the panel's own scope or `admin`, and the values of an EPI configuration at `/v1/context/<contextConfigId>` for the integration that owns it or `admin`. `admin:read` reads the mask there. See [Working with the Configuration Store → Secrets](working-with/configuration-store.md#secrets), and [What reads in clear, and what does not](working-with/configuration-store.md#what-reads-in-clear-and-what-does-not) for what can be carried from one installation to another.

See [gotcha 33](common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing).

**And: the value you send is the only copy.** Because no read returns it, a secret that is not captured at the moment you write it cannot be recovered from the API — the credential has to be replaced. That matters most for API keys and OAuth2 client secrets, where the value is typically generated once and handed to an integration.

To clear a secret without deleting the credential, set it to `null`:

```bash
PATCH /v1/local-credentials/email=ada@example.com
{ "password": null }
```

---

## Addressing a credential

Every credential type is reachable two ways:

| Form | Path | Use it to |
|---|---|---|
| Sub-collection of a user | `/v1/users/{userKey}/localCredentials` | Attach a credential to a user, or list that user's credentials |
| Root collection | `/v1/local-credentials/email=ada@example.com` | Address an existing record directly — read it, patch it, delete it |

```bash
# Attach
POST /v1/users/com.example.userId=U-1/localCredentials
[{ "identifiers": { "email": "ada@example.com" }, "password": "Secret1!" }]

# Address the same record afterwards
GET /v1/local-credentials/email=ada@example.com
```

**A credential is created under its user.** The user must exist. Credentials posted under an identifier that names no user are not refused: the user is made, without an agent, and holds them. Nothing signs in with such a user, and a link or code for its credentials is refused with `409` `The user of these credentials has no agent.` A `POST` or `PUT` that would make a new record at a root credential collection is refused with `400` `bad request`, and nothing is made. The `details` name the user's sub-collection to write to:

```bash
POST /v1/local-credentials
[{ "identifiers": { "email": "ada@example.com" }, "password": "Secret1!" }]
→ 400 { "@type": "bad request", "error": "The request was invalid and could not be processed.", "details": "Local credentials are created under their user: PUT /v1/users/<user>/localCredentials/<identifier>." }
```

The same refusal answers at `/v1/retail-credentials`, `/v1/pin-credentials`, `/v1/scan-token-credentials`, `/v1/bankid-credentials`, `/v1/mobile-credentials`, `/v1/entraid-credentials`, `/v1/oidc-generic-credentials` and `/v1/apikey-credentials`, each with its own label and sub-collection: `PIN credentials are created under their user: PUT /v1/users/<user>/pinCredentials/<identifier>.`, `API key credentials are created under their user: PUT /v1/users/<user>/apikeyCredentials/<identifier>.`, `OIDC generic credentials are created under their user: PUT /v1/users/<user>/oidcGenericCredentials/<identifier>.` A record that exists is read, changed and deleted at its root collection as before. `/v1/oauth2-clients` does not refuse: a new client written there is stored (`201` for one object, `200` for a list) and no user holds it ([Removing a credential](#removing-a-credential)).

---

## The ten types

| Sub-collection on a user | Root collection | Identified by | Other writable members |
|---|---|---|---|
| `localCredentials` | `/v1/local-credentials` | `email` and/or `username` | `password`, `passwordHash`, `passwordResetRequired` |
| `retailCredentials` | `/v1/retail-credentials` | `username` | *none* |
| `pinCredentials` | `/v1/pin-credentials` | *your own identifiers only* | `pin`, `userPrefix` |
| `scanTokenCredentials` | `/v1/scan-token-credentials` | *your own identifiers only* | `token` |
| `apikeyCredentials` | `/v1/apikey-credentials` | *your own identifiers only* | `name`, `apiKey`, `scopes`, `node` |
| `bankIDCredentials` | `/v1/bankid-credentials` | `personalNumber` | *none* |
| `mobileCredentials` | `/v1/mobile-credentials` | `phoneNumber` | *none* |
| `entraIdCredentials` | `/v1/entraid-credentials` | `subject`, `objectId` | `email`, `tenantId`, `issuer` |
| `oidcGenericCredentials` | `/v1/oidc-generic-credentials` | `subject` | `issuer`, `email` |
| `oauth2Clients` | `/v1/oauth2-clients` | `clientID` | `secret`, `redirectURIs`, `grants`, `scopes`, `isConfidential`, `accessTokenLifetimeSeconds`, `refreshTokenLifetimeSeconds`, `node` |

> **Watch the casing of the sub-collection names.** They are camelCase member paths, and two of them are irregular: `bankIDCredentials` (capital `ID`) and `entraIdCredentials` (capital `I`, lowercase `d`). The root collections are kebab-case and lowercase throughout: `/v1/bankid-credentials`, `/v1/entraid-credentials`.

"*Your own identifiers only*" means the type declares no login-principal identifier of its own: the record carries `identifiers.key` plus whatever namespaced identifiers you put on it, and you address it by one of those. Give every PIN, scan-token and API-key credential a namespaced identifier when you create it, or you will only be able to find it by database key.

---

### Local credentials

Email or username plus a password — the ordinary sign-in.

```bash
POST /v1/users/com.example.userId=U-1/localCredentials
[{
  "identifiers": { "email": "ada@example.com" },
  "password": "Secret1!"
}]
```

`email` and `username` are both login principals. Supply at least one; both may be present on the same record, in which case either one signs the user in.

```bash
# Username instead of email
POST /v1/users/com.example.userId=U-1/localCredentials
[{ "identifiers": { "username": "ada" }, "password": "Secret1!" }]

# Change a password on an existing record
PATCH /v1/local-credentials/email=ada@example.com
{ "password": "NewSecret2!" }
```

| Member | In a plain GET | Notes |
|---|---|---|
| `identifiers` | ✓ | `key`, `email`, `username`, plus your own namespaced identifiers |
| `password` | ✓ where one is set | The password. Reads `********` |
| `passwordHash` | — | Write-only. A password in its stored form. In no read. See [A stored password: `passwordHash`](#a-stored-password-passwordhash) |
| `passwordResetRequired` | ✓ | `true` sends the user to the password reset page at the next login, to choose a new password. See [A new password at the next login](#a-new-password-at-the-next-login) |
| `actions` | ✓ under `admin` | `sendInvitationEmail`, `sendResetEmail`, `revokeLinksAndCodes`. A read shows the member empty: `{"@type": "local credentials actions"}` |
| `issueInvitationCode`, `issueResetCode` | — | Two methods, each called at its own address. See [A code instead of a link](#a-code-instead-of-a-link) |
| `bindingGrants` | — | The links and codes issued for these credentials. Request with `~with(bindingGrants)`. See [The links and codes](#the-links-and-codes) |

You do not have to set a password yourself. Create the credentials without one and let the user choose it, through a link sent by e-mail or a code you hand over. Every write below needs `admin`.

#### Inviting a user by e-mail

`actions.sendInvitationEmail` set to `true` queues one e-mail to the credentials' `email` identifier, with a link for choosing a first password. The link is valid for seven days. The answer is `200` with the credentials:

```bash
PATCH /v1/local-credentials/email=ada@example.com
{ "actions": { "sendInvitationEmail": true } }
→ 200 { "@type": "local credentials", "identifiers": { "key": "2ec6e538…", "email": "ada@example.com" }, "passwordResetRequired": false, "actions": { "@type": "local credentials actions" } }
```

- **`200` means queued, not delivered.** Read the delivery in the [message log](operations.md#the-message-log) or from the `message` of the link's entry in [`bindingGrants`](#the-links-and-codes).
- The action runs in the same forms as any other [action](methods-and-actions.md#three-ways-to-run-one): in a `PATCH` of the credentials at `/v1/local-credentials/{id}` or `/v1/users/{user}/localCredentials/{id}`, with `PUT` or `POST` of `true` at `…/actions/sendInvitationEmail`, and in the body that creates the credentials under their user. `false` and `null` do nothing.
- **Every `true` sends a new e-mail with a new link, and the earlier link keeps working.** Both read `active: true` until one is used, revoked or expired. When an earlier e-mail went astray, [revoke](#revoking-links-and-codes) before you send again.
- Once the user has chosen a password the credentials read `"password": "********"`.
- The text of the e-mail is the tenant's invitation template, or a default text where there is none, in the preferred language of the calling key's user.

An invitation is for credentials that have an e-mail address and no password, held by one user that has an agent. The refusals are in [the table below](#refusals-on-local-credentials).

#### A reset link

`actions.sendResetEmail` set to `true` queues an e-mail with a link for choosing a new password. The link is valid for one hour. It is for credentials that have a password; the answer is `200` with the credentials, as for the invitation.

```bash
PATCH /v1/local-credentials/email=ada@example.com
{ "actions": { "sendResetEmail": true } }
→ 200 { "@type": "local credentials", "identifiers": { … }, "passwordResetRequired": false, "password": "********", "actions": { "@type": "local credentials actions" } }
```

As with invitations, a new reset link does not end an earlier one.

#### A code instead of a link

`issueInvitationCode` and `issueResetCode` answer a code of eight letters and digits that you give to the user by other means. The user types it on the sign-in page, under "Activate account" for an invitation and under "I forgot my password" for a reset. Each is called at its own address with the body `true`, by `POST` or `PUT`, and answers `200`:

```bash
POST /v1/local-credentials/email=ada@example.com/issueInvitationCode
true
→ 200 { "code": "XKCUG476" }
```

- **The code is in that answer only.** It is not stored and no later request reads it. Capture it; if it is lost, issue a new one.
- An invitation code is valid for 24 hours, a reset code for 8 hours.
- **A new code ends the earlier code of the same purpose**: the earlier one reads `active: false`.
- A code needs no e-mail address. Credentials that have a `username` only take an invitation code, where `sendInvitationEmail` is refused.
- A body of `false` issues nothing and answers `200` `null`.
- A code issuer named in a body of the credentials is refused with `400` and nothing of that request is stored. Named inside `actions` (`{"actions": {"issueInvitationCode": true}}`) it is not refused: the answer is `200` with the credentials, and no code is issued. Call it at its own address.

#### Revoking links and codes

`actions.revokeLinksAndCodes` set to `true` revokes every link and code of the credentials that has not been used. Each one then reads `active: false`, `revokedAt` and `revokedBy`, the agent of the calling key's user when the key belongs to a user. With nothing outstanding the answer is `200` and nothing changes.

```bash
PATCH /v1/local-credentials/email=ada@example.com
{ "actions": { "revokeLinksAndCodes": true } }
→ 200 { "@type": "local credentials", "identifiers": { … }, "passwordResetRequired": false, "actions": { "@type": "local credentials actions" } }
```

**Writing `password` revokes them too.** A `PATCH` that sets a password ends every outstanding link and code of those credentials: each reads `active: false` with `revokedAt` set.

#### A new password at the next login

While `passwordResetRequired` reads `true`, the right password does not sign the user in. The sign-in page opens its password reset page instead, which asks for the user name and offers to request a password reset or to type a reset code ([The links and codes](#the-links-and-codes)). With a reset code the user chooses the new password there; `passwordResetRequired` then reads `false`, and the new password signs in. The login that was sent to the reset page writes no row in `/v1/authn-attempts`; a wrong password is refused and written there as a failed attempt. It can be set on credentials that have a password, or that get one in the same request. `null` is stored as `false`.

```bash
PATCH /v1/local-credentials/email=ada@example.com
{ "password": "Password123!", "passwordResetRequired": true }
→ 200 { "@type": "local credentials", "identifiers": { … }, "passwordResetRequired": true, "password": "********", "actions": { "@type": "local credentials actions" } }
```

#### A stored password: `passwordHash`

`passwordHash` gives credentials a password without the password being sent. Its value is the password as an installation stores it: one text of three parts with a colon between each, the word `scrypt-16384-8-1-64`, a salt of 32 lower-case hex digits and a hash of 128 lower-case hex digits. Nothing stands before or after it. The operator of an installation can supply the text for a user's password; the API does not read it out.

The text below is the stored form of the password `correct horse battery staple`. The answer is `200` with the user, and the user signs in with that password:

```bash
PUT /v1/users/com.example.userId=U-1
{
  "agent": { "@type": "person", "identifiers": { "com.example.personId": "P-1" }, "givenName": "Ada", "familyName": "Berg" },
  "localCredentials": [{
    "identifiers": { "username": "ada" },
    "passwordHash": "scrypt-16384-8-1-64:000102030405060708090a0b0c0d0e0f:d7590aca2c9801cf06eeba772a69dc31ce3862591d96522ac4e6bba6ad1f31a52d6f736f2b85adaa6262335eb112e56f014f417a37d74be0def7669b2c51c29e"
  }]
}
→ 200 { "@type": "user", …, "localCredentials": [{ "@type": "local credentials", "identifiers": { "key": "7c1d09ab…", "username": "ada" }, "passwordResetRequired": false, "password": "********", "actions": { "@type": "local credentials actions" } }], … }
```

- **It is written under `admin`**, which `write:api` holds, as every write here. The body of the example also creates the person: that takes `supply-chains:write` beside `admin`. Under `admin` alone the answer is `200`, the user and its credentials are made, and the user has no `agent`: the person is not created. Under `users:read`, `admin:read` and `read:api` a `PATCH` with it answers `200`, a `PUT` at its own path answers `204`, and nothing is stored: the earlier password still signs in.
- **Where it is written.** In the body that creates the credentials (inside a new user, or `POST` or `PUT` under `/v1/users/{user}/localCredentials`), in a `PATCH` or `PUT` of credentials that exist, in a list, one text for each element, and at its own path, where `PUT /v1/local-credentials/username=ada/passwordHash` with the text answers `200` `null`. A path in [`PUT /v1/write`](write-and-read.md) writes it too.
- **No read answers the text.** A plain read, `~withAll` and `~with(passwordHash)` leave the name out, `~just(passwordHash)` answers `{"@type": "local credentials"}`, and `GET …/passwordHash` answers `200` `null`, under every scope. The answer to the write holds neither the salt nor the hash. What a read shows is `"password": "********"`: the credentials have a password.
- **A text other than the one stored acts as a written password.** Every link and code of the credentials that was not used is revoked (`active: false` with `revokedAt`), and the user is signed out. Beside `"actions": {"revokeLinksAndCodes": true}` in the same body, the revoked links and codes read the caller in `revokedBy`; without it they read no `revokedBy`.
- **The stored text written again changes nothing.** The answer is `200`, the user stays signed in and a code not yet used stays active.
- **`null` is no write.** `{"passwordHash": null}` answers `200` and the password is kept. To remove a password, write `"password": null`.
- **`passwordResetRequired` is taken beside it**, also when the credentials are made. A write of `passwordHash` alone leaves a `passwordResetRequired` that reads `true` as it is.
- **Credentials given a password this way have a password**: an invitation is refused with `409`, and `issueResetCode` answers a code.
- **It is not written beside `password`.** A body with both is `400`. `"password": "********"` beside it is not a password, and the write is taken.

`GET /v1/local-credentials/username=ada/passwordHash~metadata` answers the type `string?` and a description that begins "Write-only". The OpenAPI document types the member as a nullable string and says the same in its description; it carries no `writeOnly` mark.

The refusals are in [the table below](#refusals-on-local-credentials).

#### The links and codes

Every link and code is readable: as `bindingGrants` on the credentials (`~with(bindingGrants)`, or `GET …/bindingGrants`), and for the whole tenant at `/v1/local-credentials-binding-grants`. The collection is read under `admin` and `admin:read`, answers `404` under `users:read`, and is among no OpenAPI document's paths (the document's models hold its type, `local credentials binding grant`). Nothing in it can be written: a `PATCH` answers `200` and changes nothing, and a `DELETE` answers `{"deletedCount": 0, "info": "Nothing happened"}`.

| Member | Type | What it is |
|---|---|---|
| `identifiers` | `common identifiers` | The identifiers used to identify this grant |
| `purpose` | `Invitation`, `Registration` or `Reset` | What the grant is for: a first password (`Invitation`, `Registration`) or a new one (`Reset`) |
| `proofType` | `Token` or `Code` | How the grant is proven: by the token of a link (`Token`) or by a typed code (`Code`) |
| `credentials` | `local credentials?` | The credentials whose password the grant controls |
| `holder` | `agent?` | The agent of the user the grant was issued for |
| `issuer` | `agent?` | The agent that issued the grant, when it is known |
| `from` | `date-time?` | When the grant was issued |
| `until` | `date-time?` | When the grant expires |
| `completedAt` | `date-time?` | When a password was chosen with the grant |
| `revokedAt` | `date-time?` | When the grant was revoked |
| `revokedBy` | `agent?` | The agent that revoked the grant, when it is known |
| `message` | `message delivery?` | The sending of the e-mail that carried the link. `null` for a code, and for a key without the scope that reads [message deliveries](operations.md#the-message-log) |
| `active` | `boolean` | Whether the grant can still be used: it is neither used, revoked nor expired, and for a code no newer code of the same purpose has been issued |

A grant is written by the actions and code issuers above and by the sign-in page's "forgot password". It holds neither the link nor the code.

Two members depend on what else the key holds. `message` needs `supply-chains:read` or `supply-chains:write` beside the admin scope; under `admin` alone it reads `null`. `holder` and `issuer` are agents: a key with `admin` alone reads a grant without them. Under `users:read`, `bindingGrants` on the credentials reads `[]`.

The invitation link of the example above, read with a key that holds `admin` and `supply-chains:read`. The answer is `200`:

```bash
GET /v1/local-credentials-binding-grants
```

```json
[{
  "@type": "local credentials binding grant",
  "identifiers": { "@type": "common identifiers", "key": "0d486cc0…" },
  "purpose": "Invitation",
  "proofType": "Token",
  "credentials": { "@type": "local credentials", "identifiers": { "key": "2ec6e538…", "email": "ada@example.com" }, "passwordResetRequired": false, "actions": { "@type": "local credentials actions" } },
  "holder": { "@type": "person", "identifiers": { "key": "417e3359…", "com.example.personId": "P-1" }, "fullName": "Ada Lovelace", "givenName": "Ada", "familyName": "Lovelace" },
  "issuer": { "@type": "person", "identifiers": { "key": "0d82c6e4…" } },
  "from": "2026-12-22T01:26:18.727Z",
  "until": "2026-12-29T01:26:18.727Z",
  "message": {
    "@type": "message delivery",
    "identifiers": { "@type": "common identifiers", "key": "459b4176…" },
    "timestamp": "2026-12-22T01:26:18.727Z",
    "messageType": "EmailMessage",
    "status": "Pending",
    "subject": "…",
    "recipients": [{ "@type": "message recipient delivery", "recipient": { "@type": "person", "identifiers": { … }, "fullName": "Ada Lovelace" }, "address": "ada@example.com", "role": "to", "status": "Pending", "statusChangedAt": "2026-12-22T01:26:18.727Z" }]
  },
  "active": true
}]
```

`~where` goes by `purpose`, `proofType`, `active`, `revokedAt` and by a member of the credentials, written as a path: `~where(credentials/identifiers/username=ada)` or `~where(credentials/identifiers/email=ada@example.com)`. `credentials=<key>` matches nothing and answers `200` `[]`. `revokedAt` is filtered as set or not set: `~where(revokedAt)`, `~where(!revokedAt)`. `~orderBy` goes by `from` and `until`: `GET /v1/local-credentials-binding-grants~where(active=true)~orderBy(from:desc)` lists what can still be used, newest first.

#### Refusals on local credentials

Nothing of a refused request is stored.

| Status | `details` | When |
|---|---|---|
| `409` | `These credentials already have a password. An invitation is for credentials without one.` | `sendInvitationEmail` or `issueInvitationCode` on credentials with a password |
| `409` | `These credentials have no email address to send the invitation to.` | `sendInvitationEmail` on credentials with a `username` only |
| `409` | `These credentials have no password. A reset link is for credentials that have one.` | `sendResetEmail` on credentials without a password |
| `409` | `These credentials have no password. A reset code is for credentials that have one.` | `issueResetCode` on credentials without a password |
| `409` | `These credentials have no email address to send the reset link to.` | `sendResetEmail` on credentials with a `username` only |
| `409` | `A password and a reset link cannot be written in the same request.` | `password` beside `sendResetEmail`. Also a `passwordHash` other than the stored text beside it |
| `409` | `These credentials already have a password. An invitation is for credentials without one.` | `passwordHash` beside `sendInvitationEmail` |
| `400` | `password and passwordHash cannot be written in the same request.` | A body with `passwordHash` and a `password` that is not `********`. In a list, one such element refuses the whole request |
| `400` | `passwordHash takes scrypt-16384-8-1-64, a salt of 32 hex digits and a hash of 128, with a colon between each.` | A `passwordHash` that is no such text: `x`, an empty text, `********`, upper-case hex digits. In a body that creates the credentials, or their user, neither is made |
| `400` | `failed coercion`, with `"path": "/passwordHash"` and `"message": "The input value was not a valid string"` | A `passwordHash` that is no text |
| `409` | `A password reset can only be required for credentials that have a password.` | `passwordResetRequired: true` on credentials without a password |
| `400` | `A local credentials principal must be unique.` | An `email` or a `username` that other local credentials hold as either of the two: a `PATCH` that changes the `email` of credentials to that of another record, or new credentials whose `username` is another record's `email` |
| `409` | `The user of these credentials has no agent.` | An e-mail action or a code issuer, where the user has no `agent` |
| `409` | `These credentials are not held by exactly one user.` | An e-mail action or a code issuer on credentials no user holds, or several hold |
| `409` | `The invitation was not sent.`, `The reset link was not sent.`, `The code was not issued.` | The link or code could not be made |
| `400` | `issueInvitationCode is called at its own address: <credentials>/issueInvitationCode.` | A body of the credentials that names a code issuer. The same text with `issueResetCode`. Named inside `actions` it is not refused: `200`, and no code is issued |
| `404` | | An action or a code issuer of credentials that do not exist |

**A `POST` under a user with an `email` or a `username` that exists is not refused.** Current behaviour, and it may change: do not build on it. The write takes `admin`, as every write here does. It writes the record that holds the address: `POST /v1/users/com.example.userId=U-2/localCredentials` with `[{"identifiers": {"email": "jane.smith@example.com"}, "password": "…"}]`, where the credentials of that address belong to another user, answers `200`, puts those credentials on `U-2` as well and changes their password. A `username` that another user's credentials carry answers the same. While two users hold the credentials the sign-in page refuses them, with the new password and with the old. Read `/v1/local-credentials/email=<address>`, or `/v1/local-credentials/username=<name>`, before you create credentials, and write an address or a name to one user only. `DELETE /v1/users/<user>/localCredentials/email=<address>` takes the credentials off a user they were put on by mistake. It does not put the password back: the first user's password is the one the `POST` sent, until it is written again.

Under `admin:read` and `users:read` a read of the credentials carries no `actions`, and a write there is the silent answer of every read scope ([What a request under a read twin answers](#what-a-request-under-a-read-twin-answers)): a `PATCH` with an action answers `200` and sends nothing, a code issuer answers `204` and issues nothing, and a `PATCH` with `passwordHash` answers `200` and stores no password.

---

### Retail credentials

**Retail credentials carry no password.** The type has identifiers and nothing else. The record exists to *identify* a user to Heads Retail, which holds the secret and performs the authentication — so there is no password member to set.

```bash
POST /v1/users/com.example.userId=U-1/retailCredentials
[{ "identifiers": { "username": "cashier001" } }]
```

A `password` sent here is not an error — it is simply not a member of the type, and it is ignored. The request returns `200` and stores the username. If you came from the local-credentials example and expected a password to be required, this is why it is absent.

---

### PIN credentials

Used to unlock a POS terminal.

```bash
POST /v1/users/com.example.userId=U-1/pinCredentials
[{
  "identifiers": { "com.example.pinId": "cashier-01" },
  "pin": "1234",
  "userPrefix": "C01"
}]
```

| Member | Notes |
|---|---|
| `pin` | The PIN. Write-only — reads return `********` |
| `userPrefix` | Optional prefix used to identify the user when entering a PIN. Readable normally |

`pinCredentials` is **not** in the default user representation — read it with `~with(pinCredentials)`.

**One PIN, one record.** A PIN that other PIN credentials hold is refused with `409` `state conflict`, on `/v1/users/{user}/pinCredentials` and on `/v1/pin-credentials` alike, and the record is not made. Writing a record's own PIN again is a `200` no-op. The PIN is masked on every read, so `~where(pin=…)` cannot find the holder: pick another PIN.

```bash
POST /v1/users/com.example.userId=U-2/pinCredentials
[{ "identifiers": { "com.example.pinId": "cashier-02" }, "pin": "1234" }]
→ 409 { "@type": "state conflict", "error": "The request conflicts with the current state of the resource.", "details": "Another PIN already holds this value." }
```

---

### Scan-token credentials

The opaque token encoded on a QR card, scanned at a self-checkout terminal.

```bash
POST /v1/users/com.example.userId=U-1/scanTokenCredentials
[{
  "identifiers": { "com.example.cardId": "card-01" },
  "token": "ABCDEFGHJKMNPQRS"
}]
```

`token` is write-only. Like `pinCredentials`, `scanTokenCredentials` needs `~with(scanTokenCredentials)` to appear in a user read.

---

### API-key credentials

An API key is a credential on a user, not a free-standing object. That is why an API request is attributable to someone: the key resolves to its credentials record, the record resolves to the user, and the user's linked agent is who the request acts as.

```bash
POST /v1/users/com.example.userId=U-1/apikeyCredentials
[{
  "identifiers": { "com.example.keyId": "erp-integration" },
  "name": "ERP integration",
  "apiKey": "generate-a-long-random-value-here",
  "scopes": ["products:read", "products:write", "stock:read"],
  "node": { "@type": "store", "identifiers": { "com.example.storeId": "S-1" } }
}]
```

| Member | Notes |
|---|---|
| `name` | A text that tells the key apart from the user's other keys; the back office's user page shows it. Optional. In a plain read when it is set; `null` clears it |
| `apiKey` | The key value itself. **You supply it** — the API does not generate one. Write-only; no read ever returns it |
| `scopes` | The fine-grained scopes this key may use. An empty list means the key cannot authenticate at all |
| `node` | The organizational node the key acts within. Optional. Under a key that holds `admin` alone the write answers `200` and stores no `node`: read it in the answer. It also decides where new products land: a product created without an `assortmentOwners` array goes into the assortment of the owner of this node, and a key without a node puts it in none. See [The default owner on create](working-with/assortments.md#the-default-owner-on-create) |

**Capture the key value when you write it.** The API never hands it back, so if the value is lost the credential has to be replaced with a new one.

**One value, one record.** An API key value belongs to a single credentials record. Creating a key with a value another record holds, or changing a key to one, is a `409` `state conflict` with `details` `Another API key already holds this value.` — on `/v1/users/{user}/apikeyCredentials` and on `/v1/apikey-credentials` alike. Writing a record's own value again is a `200` no-op. The value is masked on every read, so `~where(apiKey=…)` cannot find the holder: pick a new value instead.

```bash
POST /v1/users/com.example.userId=U-2/apikeyCredentials
[{ "identifiers": { "com.example.keyId": "second" }, "apiKey": "a-value-another-record-holds", "scopes": ["products:read"] }]
→ 409 { "@type": "state conflict", "error": "The request conflicts with the current state of the resource.", "details": "Another API key already holds this value." }
```

**A key with no usable scope cannot authenticate.** The request fails as unauthorized rather than as forbidden, which reads like a bad key rather than a bad scope list — check `scopes` before you suspect the value.

**Unknown or malformed scope names on a key are dropped at use.** The record stores `scopes` as written, `GET /v1/scopes` under that key answers the names the API knows and nothing else, and a key whose list holds only unknown names is refused as unauthorized — the same `401` as a bad value. `["enrollment:read", "nonsense:read"]` reads back as written and answers `["enrollment:read"]` at `/v1/scopes`; `["nonsense:read"]` alone is a `401` on every request.

**A deactivated user's keys answer `401`.** The key stays on the record and works again when the user is reactivated — see [Users → Deactivating a user](users.md#deactivating-a-user).

#### Scope names

`scopes` takes fine-grained scope names. These are the ones an integration will want:

| Kind | Values |
|---|---|
| Read | `org:read`, `geo:read`, `suppliers:read`, `customers:read`, `supply-chains:read`, `users:read`, `products:read`, `prices:read`, `prices.sales:read`, `surcharges:read`, `pos:read`, `pos.carts:read`, `retail:read`, `logistics:read`, `trade-records:read`, `payment-means:read`, `labels:read`, `stock:read`, `media:read`, `wallet:read`, `deliveries:read`, `returns:read`, `orders.sales:read`, `orders.payments:read`, `discounts.system:read`, `discounts.manual:read`, `periods:read`, `payment-records:read`, `shipment-records:read`, `links:read`, `prices.purchase:read`, `integrations:read`, `admin:read`, `enrollment:read` |
| Write | `geo:write`, `calendars:write`, `supply-chains:write`, `products:write`, `prices:write`, `discounts.system:write`, `discounts.manual:write`, `surcharges:write`, `pos:write`, `pos.carts:write`, `pos.supervisor:write`, `retail:write`, `receipts:write`, `pos-slips:write`, `logistics:write`, `payment-records:write`, `shipment-records:write`, `trade-records:write`, `orders.sales:write`, `orders.payments:write`, `labels:write`, `stock:write`, `periods:write`, `media:write`, `wallet:write`, `links:write`, `deliveries:write`, `returns:write`, `enrollment:write` |
| Other | `me`, `advanced`, `config`, `elements`, `integrations`, `admin`; `<name>:read` and `<name>:write` for one config panel or key-value store by name |

`orders.sales:read` and `orders.payments:read` read trade orders, order items and payment orders without opening any write: see [Every write scope has a read twin](#every-write-scope-has-a-read-twin). `deliveries:*` and `returns:*` are not part of `logistics:*` or `read:api`.

`pos.carts:read`, `pos.carts:write` and `pos.supervisor:write` open a terminal's session, its active and parked carts and the supervisor's control of a self-checkout lane: see [Working with POS Carts → Scopes](working-with/pos-carts.md#scopes).

**`<name>:read` and `<name>:write` name one config panel or key-value store** by its namespaced name — `com.example.carrier:write`, `com.example.settings:read`: exactly three dot-separated parts, no dash in the first, at most 128 characters — and reach its values or keys under `/v1/context`. `:write` reads in clear and writes; `:read` reads only (`403 This config panel is read-only` / `403 This key-value store is read-only` on a write). Neither creates or deletes the panel or store; that stays with `config` on `/v1/config-panels` and `/v1/key-value-stores`. `admin:read` reads every panel and store under `/v1/context` with secrets masked, `admin` reads in clear and writes, and `read:api` does not reach `/v1/context` at all (`404`). There is no `kv` scope: a token request naming it is `400 invalid_scope`. See [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes).

**The scope set for a receiving integration** — one that books supplier deliveries against purchase orders — is `deliveries:write`, `orders.sales:read`, `suppliers:read`, `products:read` and `geo:read`. Take `orders.sales:write` instead of `orders.sales:read` when the integration also creates or approves the purchase orders. Add `stock:read` to verify stock, `returns:write` for supplier returns, and `config` to set up the numbering serials. The link between the two documents follows the order scope: without `orders.sales:read` or `orders.sales:write`, `orders` on a delivery reads `[]` and a create from an order fails to find it. The other way round, `deliveries` on an order takes `orders.sales:write` together with `deliveries:read`; under `orders.sales:read` an order has no `deliveries` member, so a read-only key reads the link from the delivery. See [Working with Purchasing → Scopes](working-with/purchasing.md#scopes).

A few `:write` scopes include their own read side rather than sitting beside it, so you do not need both halves. `trade-records:write` is one — it opens the same reads as `trade-records:read` plus a narrow writable surface on each record. See [Trade Records → Scopes](trade-records.md#scopes).

Two broad legacy scopes are also accepted, and they do not mean what their names suggest:

- **`read:api`** expands to a fixed set of read scopes — `org:read`, `geo:read`, `suppliers:read`, `supply-chains:read`, `users:read`, `products:read`, `prices:read`, `pos:read`, `retail:read`, `stock:read`, `media:read`, `surcharges:read` and `pos.carts:read`. It is not "every `:read` scope": `customers:read`, `prices.sales:read`, `logistics:read`, `trade-records:read`, `payment-means:read`, `labels:read` and `wallet:read` are **not** included, so those collections stay out of reach for a `read:api` key. Neither are `orders.sales:read`, `orders.payments:read`, `discounts.system:read`, `discounts.manual:read`, `periods:read`, `payment-records:read`, `shipment-records:read`, `links:read`, `prices.purchase:read`, `integrations:read` and `admin:read`. `GET /v1/trade-orders` under `read:api` is a `404`, and so is `/v1/context`. List them explicitly if you need them.
- **`write:api`** expands to **every** fine-grained scope, `admin` included. A key created with it can create users, set passwords and define roles, and it reads and writes every config panel and key-value store under `/v1/context`, secrets in clear.

Grant the narrowest set that works. A key that only reads the catalogue should carry `products:read` and nothing else.

**One thing a narrow set quietly takes away: registering dynamic properties.** `PATCH /v1/{collection}/properties/dynamic` needs that collection's `:write` scope, and two of them are not the scope the endpoint's name suggests — receipt properties need `receipts:write` rather than `retail:write`, and picking-order properties need `logistics:write` rather than `shipment-records:write`. A key that lacks the right one registers nothing and says `200`. If this key runs a deploy step that defines properties, list the write scopes for every collection it registers on. See [Dynamic Properties](resource-patterns.md#which-scope-registers-which-collection) and [gotcha 43](common-gotchas.md#43-registering-a-dynamic-property-under-a-read-scope-is-a-silent-200).

**Getting the set wrong is not an error you will see.** A scope this key does not hold does not make its resources refuse the request — it makes them absent, so a read or a write against one is a `404`, and a write that landed on a read-only twin is a `200` that persists nothing. There is no `403` anywhere in that list: the `403`s of the API are the write refusals under `/v1/context` ([Refusals](working-with/configuration-store.md#refusals)). See [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

**Ask the key what it holds rather than inferring it.** `GET /v1/scopes` returns this credential's fine-grained scopes, legacy groups already expanded, so you can check a new key in one request instead of exercising endpoints and reading statuses — which cannot tell a read-only resource from its writable twin anyway. See [Checking what a key can do](overview.md#checking-what-a-key-can-do-v1scopes).

#### Every write scope has a read twin

A `:write` scope has a `:read` twin that exposes the same collections read-only, with three exceptions in the table: `calendars:write` and `pos.supervisor:write` have no twin, and `geo:read` does not reach the time zones that `geo:write` lists.

| Write scope | Read twin | |
|---|---|---|
| `geo:write` | `geo:read` | references only, see [Listing and resolving](#a-read-scope-on-the-org-or-geo-side-resolves-it-does-not-list). Time zones are the exception: `/v1/time-zones` and an agent's `timeZone` read under `geo:write` only |
| `supply-chains:write` | `supply-chains:read` | agents, people, companies, stores and systems as references only. Both open `supplier-instructions`, `order-rules`, `replenishment-rules` and `order-proposals`; `/v1/order-proposal-recalculation` answers under `supply-chains:write` only. Every collection of the pair is in [What the broad read scopes cover](#what-the-broad-read-scopes-cover) |
| `calendars:write` | none | `calendars` and `calendar-rules` are read and written under it; see [Calendars and Supply Routes](working-with/calendars-and-supply-routes.md#scopes) |
| `products:write` | `products:read` | |
| `prices:write` | `prices:read` | `prices.sales:read` is the narrower choice; `prices.purchase:read` is the buyer-side counterpart. `/v1/price-change-reasons` reads under `prices:read` and is written under `prices:write`; under `prices.sales:read` or `prices.purchase:read` it answers `404` |
| `discounts.system:write` | `discounts.system:read` | |
| `discounts.manual:write` | `discounts.manual:read` | |
| `surcharges:write` | `surcharges:read` | |
| `pos:write` | `pos:read` | |
| `pos.carts:write` | `pos.carts:read` | `pos.carts:write` carries the read side itself |
| `pos.supervisor:write` | none | no collection of its own: the supervisor's control of a self-checkout lane, on `pos-terminals`; see [Working with POS Carts → Scopes](working-with/pos-carts.md#scopes) |
| `retail:write` | `retail:read` | |
| `receipts:write` | `retail:read` | receipts are read under `retail:read` |
| `pos-slips:write` | `retail:read` | |
| `trade-records:write` | `trade-records:read` | |
| `payment-records:write` | `payment-records:read` | |
| `shipment-records:write` | `shipment-records:read` | |
| `logistics:write` | `logistics:read` | `logistics:write` runs the actions of a picking row (`begin`, `finish`, `cancel`) and deletes `New` picking rows and `New` picking orders; under `logistics:read` those writes answer `200` and change nothing. `/v1/picking-records` reads under `logistics:read` and is a `404` under `logistics:write` alone. See [Purchasing → Picking Rows](working-with/purchasing.md#picking-rows) |
| `orders.sales:write` | `orders.sales:read` | |
| `orders.payments:write` | `orders.payments:read` | |
| `stock:write` | `stock:read` | |
| `periods:write` | `periods:read` | |
| `labels:write` | `labels:read` | |
| `media:write` | `media:read` | |
| `wallet:write` | `wallet:read` | see [Gift Cards & Vouchers → Before You Start](../guide/examples/wallets.md#before-you-start). Both also read `wallet-liability-records` ([The Books](../guide/examples/wallets.md#the-books-liability-and-totals)) |
| `links:write` | `links:read` | |
| `enrollment:write` | `enrollment:read` | "Read access to device enrollment token metadata. Secrets are never returned." |
| `<name>:write` | `<name>:read` | one config panel or key-value store under `/v1/context`; see [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes) |
| `me` | none | `/v1/me`, `/v1/us` and `/v1/context`; see [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes) |
| `advanced` | none | `mapped-types` and `sync-webhooks`; see [Mapped Types](mapped-types.md) and [Sync Webhooks](sync-webhooks.md) |
| `config` | none | `/v1/config`, `config-panels`, `key-value-stores` and `serials` |
| `elements` | none | `/v1/elements`: the `types`, `properties` and `methods` of the API. A property of products is defined under it; see [Defining a property of products](../guide/examples/products.md#defining-a-property-of-products) |
| `integrations` | `integrations:read` | restricted: see [below](#the-two-restricted-twins-integrationsread-and-adminread) |
| `admin` | `admin:read` | restricted: see [below](#the-two-restricted-twins-integrationsread-and-adminread). `admin` alone reaches `user-roles`, `user-permissions`, `user-role-assignments`, `authz-permissions`, `device-roles`, `device-permissions`, `device-role-assignments`, `auth-providers` and its four typed collections (`local-auth-providers`, `retail-auth-providers`, `entra-id-auth-providers`, `oidc-generic-auth-providers`), `sales-channels`, `/v1/root-organization` and `/v1/admin`. It also reaches `mobile-devices` and `mobile-plans`, as the retail scopes do |

`me`, `advanced`, `config`, `elements`, `pos.supervisor:write` and `calendars:write` have no read variant. `org:read`, `suppliers:read`, `customers:read`, `users:read` and `payment-means:read` are read-only families with no write scope of their own. `deliveries:*` and `returns:*` are pairs too; they are covered in [Working with Purchasing → Scopes](working-with/purchasing.md#scopes).

One thing a read twin never gets is the member of a write scope that is not a collection: `/v1/stock-reset` under `stock:write`. The [`~renderTemplate`](operators-catalog.md#rendertemplateparameters) operator is under `pos:read` and `pos:write` alike, as `templates` is. The object it renders must be within the caller's scopes too: `retail:read` with `pos:read` renders a receipt. Under `retail:read` alone the operator at the end of the path (`<receipt>~renderTemplate(...)`) answers `404`, and written as a member (`~with(text:~renderTemplate(...))`) it answers `200` with the member as `null`.

**A read twin reads the members its write scope reads.** Under the read scope of its collection each member below answers the stored value, as under the write scope:

| Read scope | Type: members |
|---|---|
| `orders.sales:read` | trade order: `supplierConfirmed`, `receiverNotes`, `suppliersReference`, `customersReference`, `diningOption`, `suppliersInternalNotes`, `suppliersExternalNotes`, `customersInternalNotes`, `customersExternalNotes`, `underdeliveryPolicy`, `overdeliveryPolicy`, `deliveryDiscrepancy`, `deliveries`, `returns` |
| `supply-chains:read` | trade relationship: `supplierIsManufacturer`. Payment term: `status` |
| `discounts.system:read` | discount coupon: `beneficiary`, `time`, `reversible`, `redeemedOn`, `lastRedeemedBy`. Discount rule: `labels` |
| `labels:read` | label: `requiredProperties` |
| `products:read` | product: `application`, `supplyRelations`, `walletProduct`, `stockEntries`. Product family, and `family` of a product: `application`, `supplyRelations`. Product package: `active`, `application`. Product node, product group node, product group, product category, product set, brand: `application`. Hazard class: `orderLimitMode` |
| `stock:read` | stock place: `entries`. Stock adjustment: `identifiers.transactionId` |
| `integrations:read` | EPI configuration, EPI configuration assignment: `configurationType` |

**A member that points into another area takes that area's scope as well.** Without it the request still answers `200`: a read shows `[]` or `null`, and a list written that way is stored empty, or not at all.

| Member | Its own scope | Also needed |
|---|---|---|
| `salesPrices` of a period, season or campaign; `period` of a price | `periods:*`; `prices:*` | `prices:read` to read the prices, `prices:write` to write them; `periods:read` to read a price's `period` |
| `responsibles` of a period, season or campaign | `periods:*` | a scope that reaches the agents, `users:read` to read them |
| `supplierPeriods`, `customerPeriods` of a trade order and its rows | `orders.sales:*` | `periods:read` |
| `ageRestriction` of a discount rule | `discounts.system:*` | `products:read` |
| `applicableProductGroups` of a discount reason | `discounts.system:*` or `discounts.manual:*` | `products:read`. A list written without it leaves the reason with no groups |

Under `retail:read` or `retail:write` a receipt row asked for `orderItems` answers the order lines when the caller also holds a scope that reads sales orders (`orders.sales:read` or `orders.sales:write`), and `[]` without one. Not read under a read scope: every `actions` member, the `configuration` of an EPI configuration and of its assignment, the `data` of a file and of an image, and the `code` of a wallet.

##### What each read twin opens

Each opens the collections below at their usual paths. The `find` methods work as under the write scope: `POST /v1/trade-orders/@find` and `POST /v1/payment-orders/@find` answer under the read twin.

| Scope | Collections |
|---|---|
| `orders.sales:read` | `trade-orders`, `trade-order-items`, and `manual-costs` and `notification-skipped-events`, which are read-only under `orders.sales:write` too |
| `orders.payments:read` | `payment-orders` |
| `discounts.system:read` | `discount-rules`, `discount-phases`, `discount-reasons`, `discount-coupons`, `discount-rule-effects`, `percentage-discount-rule-effects`, `fixed-reduction-discount-rule-effects`, `fixed-price-rule-effects`, `package-discount-rule-effects` |
| `discounts.manual:read` | `manual-discounts`, `percentage-manual-discounts`, `fixed-reduction-manual-discounts`, `fixed-price-manual-discounts`, `discount-reasons` |
| `periods:read` | `periods`, `seasons`, `campaigns` |
| `payment-records:read` | `payment-records` |
| `shipment-records:read` | `shipment-records` |
| `links:read` | `shortened-links` |
| `pos.carts:read` | No collection of its own. It opens the `session`, `cart`, `parkedCarts` and `resumableCarts` members of `pos-terminals`, read-only, and gives a key without a `pos:*` scope a read-only `pos-terminals`. Unlike the others in this table, `read:api` carries it |
| `prices.purchase:read` | `prices`, limited to the price rules that name the key's organization, or one above it, among the `buyers`. It is the buyer-side counterpart of `prices.sales:read`. A key without a `node` lists none |
| `integrations:read` | `payment-integrations`, `shipment-integrations`, `wallet-integrations`, `native-wallet-integrations`, `loyalty-integrations`, `loyalty-providers`, `epi-integrations`, `epi-configurations`, `wallet-providers` |
| `enrollment:read` | `enrollment-tokens`, each with the `orgNode` it belongs to, without the secret. `orgNode` is stored only when the key that makes the token reads the node (`supply-chains:read` or `org:read` beside `enrollment:write`); otherwise the token is made without it and the answer is still `200`. Read `orgNode` back |
| `admin:read` | `users`, `systems`, `oauth2-clients`, `local-credentials`, `retail-credentials`, `mobile-credentials`, `bankid-credentials`, `entraid-credentials`, `oidc-generic-credentials`, `pin-credentials`, `scan-token-credentials`, `apikey-credentials`, `local-credentials-binding-grants`, `authn-attempts`, `authn-lockouts`, `audit-log-entries`, `system-tasks`; and every config panel and key-value store under `/v1/context`, secrets masked (`/v1/config-panels` and `/v1/key-value-stores` stay `404`) |

The OpenAPI document groups the collections of these scopes under the name of the write twin: Sales Orders, Payment Orders, System Discounts, Manual Discounts, Trade Periods, Payment Records, Shipment Records, Links, Integrations.

##### What the broad read scopes cover

| Scope | Collections |
|---|---|
| `stock:read` | `stock-places`, `stock-transactions`, `stock-adjustments`, `stock-adjustment-items`, `stock-adjustment-reasons`, `stocks`, `stock-placement-rules`, `stock-entries`, `stock-counts`, `stock-count-items`, `stock-count-observations`, `stock-count-records`, `stock-count-record-items`, `stock-count-requests`, `stock-revaluations`, `stock-revaluation-items`, `stock-revaluation-reasons`, `stock-transfers`, `stock-transfer-items`, `stock-transfer-records`, `stock-transfer-record-items` |
| `logistics:read` | `picking-orders`, `picking-order-items`, `picking-records`, `shipment-orders`, `shipment-order-items`, `supply-routes`, `delivery-terms`, `incoterm-delivery-terms` and the eleven Incoterm code collections from `exw-delivery-terms` to `ddp-delivery-terms`. Under it alone a supply route's `sender`, `receiver`, `carrier` and four calendars read `null`, while its `cycles` and stage windows read: see [Calendars and Supply Routes → Scopes](working-with/calendars-and-supply-routes.md#scopes) |
| `products:read` | the catalogue (`products`, `product-nodes`, `product-families`, `product-groups`, `product-group-nodes`, `product-categories`, `product-sets`, `product-packages`), `product-package-classes`, `age-restrictions`, `age-restriction-overrides`, `hazard-classes`, `dangerous-goods`, `commodity-codes`, `hs-codes`, `cn-codes`, `taric-codes`, `hts-codes`, `brands`, `batches`, `gs1-series`, `product-copy-templates`, `fire-permits`, `dangerous-good-limit-overrides`, and the VAT collections `vat-areas`, `vat-classes`, `vat-codes`, `vat-rules`, `vat-rate-defaults` and `vat-registrations` |
| `pos:read` | terminals, profiles, functions, devices (`pos-terminals`, `pos-profiles`, `pos-functions`, `devices`), `pos-tiles`, `pos-tile-sets`, `pos-tile-set-placements`, `pos-function-tiles`, `pos-product-tiles`, `templates`, `printers` and the printer type collections (`esc-pos-usb-printers`, `esc-pos-serial-printers`, `serial-printers`, `system-printers`, `epson-epos-printers`, `epson-label-usb-printers`, `epson-label-serial-printers`, `star-webprnt-printers`, `star-bluetooth-printers`, `verifone-cloud-printers`, `verifone-psdk-printers`, `zebra-label-usb-printers`, `zebra-label-network-printers`), `barcode-scanners` and its five subtypes (`serial-`, `hid-`, `camera-`, `zebra-`, `dummy-barcode-scanners`), `usb-hid-pos-barcode-scanners`, `scales`, `serial-scales` and `dummy-scales`, `payment-terminals` and `serial-payment-terminals`, `currency-denominations`, the report configurations (`sales-report-configurations`, `sales-summary-report-configurations`, `free-report-configurations`, `comparison-report-configurations`), and the `~renderTemplate` operator. Each read twin declares the members its writable resource declares |
| `customers:read` | customers, and `customer-groups`: the groups of the key's own organization |
| `suppliers:read` | `suppliers` |
| `org:read` | `stores`, `/v1/company` and `/v1/store`; see [Listing and resolving](#a-read-scope-on-the-org-or-geo-side-resolves-it-does-not-list) |
| `users:read` | `users`, `local-credentials`, `retail-credentials`, `entraid-credentials`, `oidc-generic-credentials`; see [Users → Scopes](users.md#scopes) |
| `supply-chains:read` | `trade-relationships`, `buyer-sub-trade-relationships`, `contact-person-relationships`, `manufacturer-relationships`, `trade-restrictions`, `trade-restriction-reasons`, `payment-terms`, `delivery-terms`, `incoterm-delivery-terms`, `customer-groups`, `confirmation-attempts`, `certification-standards`, `certifications`, `site-audits`, `supplier-instructions`, `order-rules`, `replenishment-rules`, `order-proposals`, and `message-deliveries`, the [message log](operations.md#the-message-log), which is read-only under `supply-chains:write` too. `supply-chains:write` opens the same collections except `incoterm-delivery-terms`, which answers under `supply-chains:read` and the logistics scopes |
| `prices:read` | `prices` and `price-change-reasons`. `prices.sales:read` and `prices.purchase:read` open `prices` alone |
| `surcharges:read` | `surcharge-rules`, `surcharge-reasons` |
| `trade-records:read` | `trade-records`, `trade-record-items`; see [Trade Records → Scopes](trade-records.md#scopes) |
| `payment-means:read` | `payment-means`, `payment-cards`, `singleton-payment-means` |
| `deliveries:read` | `deliveries`, `delivery-items`; see [Working with Purchasing → Scopes](working-with/purchasing.md#scopes) |
| `returns:read` | `returns`, `return-items` |
| `wallet:read` | `wallets`, `wallet-liability-records` |
| `labels:read` | `labels` |
| `media:read` | `images` |
| `retail:read` | `receipts`, `pos-slips`, `payment-methods`, `payment-cards`, `payment-means`, `singleton-payment-means`, `return-reasons`, `mobile-devices`, `mobile-plans`, `x-reports`, `z-reports`, `cash-register-reports`, `cash-transfers`, `cash-float-slips`, `period-reports`, `pos-audit-events`, `pos-audit-reports`, and the methods of `sales-statistics`. `retail:write` writes cash transfers, period reports and a cash register report's notes, counts and actions, and makes POS audit reports: see [Cash](cash.md#scopes), [POS Audit](pos-audit.md#scopes) and [Sales Reports](sales-reports.md#scopes). The `description` of a POS audit event can name the customer and the cashier, and it is read under `retail:read`, so under `read:api` too |

##### What a request under a read twin answers

| Request | Answer | Effect |
|---|---|---|
| `GET` on any collection above | `200` | |
| `POST` | `400` `failed indexing`, `Found no matching '<type>' using this index. Check identifiers.` | nothing is created |
| `PATCH` | `200`, the object echoed | nothing changes |
| `DELETE` | `200` `{"deletedCount": 0, "info": "Nothing happened"}` | nothing is removed |
| `PUT …/actions/tryApprove` with `true` | `204` | the order stays `["New"]` |
| `PATCH …/actions {"tryApprove": true}` | `200` `null` | the order stays `["New"]` |

These are the three shapes of [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200), on every family. Actions are inert in the same way on a stock transfer under `stock:read` (`tryCommit`, `tryFulfill`) and on a shipment order under `logistics:read` (`release`). One shape is not a scope matter: a `POST` to an abstract collection such as `/v1/commodity-codes`, the base of `hs-codes`, `cn-codes` and the others, answers `200 [null]` under read and write scopes alike and creates nothing either way.

Four rules complete the picture:

- **References outside the key's scopes are absent.** Under `orders.sales:read` alone a trade order carries `identifiers`, `timestamp`, `status`, `totalAmount`, `balanceAmount`, the addresses and `items`, but no `supplier`, `customer` or `currency`, and its items have no `product`. [Reading orders without write access](../guide/examples/orders.md#reading-orders-without-write-access) shows which scope brings each back.
- **`read:api` does not carry them.** Of the scopes in [What each read twin opens](#what-each-read-twin-opens) it expands to `pos.carts:read` alone. `write:api` expands to every scope.
- **Scopes only add.** A read scope next to a write scope never narrows what the key can write: `supply-chains:write` with `logistics:read` still creates delivery terms. Where two read scopes carry the same collection at different widths the broader listing wins: `prices:read` with `prices.purchase:read` lists every price rule, `prices.sales:read` with `prices.purchase:read` lists the organization's sales and purchase prices together, and `customers:read` with `supply-chains:read` lists every customer group.
- **Registering a dynamic property still needs the `:write` scope.** Under any read twin it is the silent `200` of [gotcha 43](common-gotchas.md#43-registering-a-dynamic-property-under-a-read-scope-is-a-silent-200).

#### The two restricted twins: `integrations:read` and `admin:read`

**`integrations:read`** lists the nine integration collections. An integration reads its `identifiers`, `status`, `baseUrl`, `configurations`, `users`, and `methods`, `providers` or `assignedTerminals` where the type has them.

- **Configuration bodies are withheld.** The `configuration` member is absent on `/v1/epi-configurations/{id}` and on each entry of an integration's `configurations`. A key with `integrations` still reads them.
- **`configurationHash` is served in a plain read**, so a poller can tell that a configuration changed. `~with(configurationHash)` adds nothing.
- The action members `install`, `uninstall`, `test` and `configure` are absent, and writes change nothing: a `PATCH` with a new `baseUrl` and `"uninstall": true` answers `200` and the integration reads as before.
- Wallet providers read in full, `codePrefix` included.

```bash
GET /v1/epi-configurations~take(1)
# integrations:read  → identifiers, integration, configurationType, schema, configurationHash
# integrations       → the same plus configuration, where values are saved
```

**`admin:read`** lists users, systems, OAuth2 clients and all nine credential collections, the [links and codes](#the-links-and-codes) of local credentials, [sign-in attempts, lockouts and the audit log](sign-in-and-audit.md) and [system tasks](operations.md#system-tasks), and reads every config panel and key-value store under `/v1/context`. Its description: "Read access to users, systems, OAuth2 clients, credential sets, and every config panel and key-value store under /v1/context; secrets stay masked (restricted)." Its write twin's: "Administrative access to system management, and read and write access to every config panel and key-value store under /v1/context, secrets in clear; creating or deleting a panel or store needs config (restricted)."

- **Secrets are masked**, as on every read: an OAuth2 client's `secret` and an API key's `apiKey` read `"********"`, and so do `password`, `pin` and `token`.
- **`/v1/context` reads masked.** `GET /v1/context/<panel>` answers the panel's values with every `secret` member as `********`, `GET /v1/context/kv/<store>/<key>` the stored value; a write on either is `403` read-only. The administrator's routes `/v1/config-panels` and `/v1/key-value-stores` stay `404` — they belong to `config`. `admin` reads the same in clear and writes. See [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes).
- `scopes`, `grants`, `redirectURIs`, the lifetimes and `isConfidential` read normally, so an audit can list what every key and client may do.
- **Not opened:** roles, permissions, role assignments, their device-side mirrors, auth providers and `/v1/admin`. `GET /v1/user-roles`, `/v1/user-permissions`, `/v1/user-role-assignments`, `/v1/device-roles`, `/v1/device-permissions`, `/v1/device-role-assignments`, `/v1/auth-providers` and `/v1/admin` are a `404` under it, and so are `/v1/agents` and `/v1/people`.
- Writes change nothing: a `PATCH` of `scopes` on another key answers `200` with the credential echoed and the key's scopes are as they were; a `DELETE` answers `deletedCount: 0`.
- `users:read` remains the narrower choice: users plus local, retail, Entra ID and generic OIDC credentials. `admin:read` adds systems, OAuth2 clients and the other five credential collections.
- It is not part of `read:api`. The OpenAPI document names `admin` and `admin:read` in its scopes table, each with its description, and does not describe the collections that only they reach.

```bash
GET /v1/apikey-credentials~take(1)~just(identifiers,apiKey,scopes)
→ [{"identifiers": {…}, "apiKey": "********", "scopes": ["read:api", "write:api"]}]
```

#### A read scope on the org or geo side resolves, it does not list

`geo:read`, `supply-chains:read`, `suppliers:read`, `customers:read` and `users:read` make countries, currencies, agents, people, companies and stores readable where another resource refers to them: a product's `countryOfOrigin`, an order's `customer` and `sellers`, a payment terminal's `store`. They do not open the collections themselves. A time zone is not among them: an agent's `timeZone` reads `null` under `geo:read` and takes `geo:write` beside the scope that reaches the agent.

| Collection | Lists under |
|---|---|
| `/v1/agents`, `/v1/people`, `/v1/companies` | `supply-chains:write` |
| `/v1/systems` | `supply-chains:write`, `admin`, `admin:read` |
| `/v1/countries`, `/v1/currencies`, `/v1/cities`, `/v1/places`, `/v1/languages`, `/v1/time-zones` | `geo:write` |
| `/v1/fx-pairs`, `/v1/fx-rates` | `geo:write` only, for reading too: under `geo:read` both answer `404`. See [Exchange Rates](working-with/exchange-rates.md) |
| `/v1/stores` | `org:read`: the stores of the key's own organization. `supply-chains:write`: every store |
| `/v1/suppliers`, `/v1/customers` | `suppliers:read`, `customers:read` |

Under a read scope alone the other rows are a `404`: `GET /v1/countries` under `geo:read`, `GET /v1/agents` under `supply-chains:read`.

**`GET /v1/stores` lists the stores of the key's own organization, whatever else the key holds.**

A key whose `node` is a company lists that company's stores under `org:read`. Adding `supply-chains:read`, `suppliers:read`, `customers:read` or `users:read`, or using `read:api`, does not widen the listing: those scopes make any store resolvable as a reference and nothing more. A key on a store, or without a node, lists `[]`; a store key reads its own store at `/v1/store`. **A relation to a store of the key's own organization resolves under `org:read`**, beside the scope of the object that holds the relation: under `pos:read` and `org:read`, a key on the company reads `GET /v1/pos-terminals/posTerminalName=<name>/associatedNode/name` as the store's name for a terminal of one of its stores, and a key on a store reads it for a terminal of that store. A store outside the organization reads `null` there, and so does every store for a key without a node or without `org:read`. `GET /v1/stores/{id}` for a store outside the listing is `200 null`. A listing of every store takes `supply-chains:write`.

**The OpenAPI document names only the scopes under which a path answers.** An operation's `security` requirement and the Scopes table of each tag leave out the read scopes that only resolve references: `/v1/agents` names `supply-chains:write`, `/v1/countries` names `geo:write`, `/v1/stores` names `org:read` and `supply-chains:write`. A `:read` twin is named on the write operations of its collections as well, because the path answers under it. It does not mean the write lands.

---

### BankID and mobile credentials

Both are identifier-only: the record says which BankID personal number or which phone number belongs to this user, and the authentication happens elsewhere.

```bash
POST /v1/users/com.example.userId=U-1/bankIDCredentials
[{ "identifiers": { "personalNumber": "199001011234" } }]

POST /v1/users/com.example.userId=U-1/mobileCredentials
[{ "identifiers": { "phoneNumber": "+46701234567" } }]
```

---

### Entra ID credentials

Links a user to a Microsoft Entra ID (formerly Azure AD) principal.

```bash
POST /v1/users/com.example.userId=U-1/entraIdCredentials
[{
  "identifiers": {
    "subject": "00000000-0000-0000-0000-000000000001",
    "objectId": "22222222-2222-2222-2222-222222222222"
  },
  "email": "ada@contoso.onmicrosoft.com",
  "tenantId": "11111111-1111-1111-1111-111111111111",
  "issuer": "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0"
}]
```

| Member | Notes |
|---|---|
| `subject` (identifier) | The OIDC `sub` claim — the canonical login identifier. Per-application and stable across logins for that user |
| `objectId` (identifier) | The Entra `oid` claim — the directory-unique principal id within a tenant |
| `email` | The email known when the credentials were provisioned |
| `tenantId` | The directory these credentials belong to. **Not** a per-user value — everyone in the tenant shares it; it pairs with `objectId` to disambiguate across tenants |
| `issuer` | The OIDC issuer URL |

No secret is stored: Entra ID authenticates the user and CommerceOS matches the resulting token to this record.

---

### Generic OIDC credentials

The identity of a user at a generic OIDC provider (one configured at [`/v1/oidc-generic-auth-providers`](#auth-providers)). The first sign-in through the provider creates the record. Write it beforehand to bind the provider's identity to a user that already exists, so that the first sign-in lands on that account.

```bash
POST /v1/users/com.example.userId=U-1/oidcGenericCredentials
[{
  "identifiers": { "subject": "110169484474386276334" },
  "issuer": "https://idp.example.com",
  "email": "ada@example.com"
}]
→ 200 [{ "@type": "oidc generic credentials", "identifiers": { "@type": "oidc generic credentials identifiers", "key": "279f7b4c…", "subject": "110169484474386276334" }, "issuer": "https://idp.example.com", "email": "ada@example.com" }]
```

| Member | Notes |
|---|---|
| `subject` (identifier) | The OIDC `sub` claim, the provider's identifier of the person. Unique together with `issuer` |
| `issuer` | The OIDC issuer URL (`iss` claim). No other credentials hold the same `issuer` and `identifiers.subject` |
| `email` | The e-mail address the provider gave. Shown beside the user; not used to match a sign-in. It must be an e-mail address; `null` clears it |

- **A sign-in is matched on `issuer` and `identifiers.subject` together.** No secret is stored.
- Read under `users:read`, `admin:read` and `admin`; written under `admin`. The collection is in the OpenAPI document.
- `oidcGenericCredentials` is **not** in the default user representation — read it with `~with(oidcGenericCredentials)`.
- `DELETE /v1/users/{user}/oidcGenericCredentials/{id}` takes the record from the user and keeps it in the collection; `DELETE /v1/oidc-generic-credentials/{id}` removes it.

**The same subject under two issuers is two identities.** `identifiers.subject` as an index names the one record that holds the subject, so a second record cannot be created by naming a subject another record holds: the request addresses the first record. Create the second one with an identifier of your own and its issuer, and give it the subject in a later write:

```bash
POST /v1/users/com.example.userId=U-2/oidcGenericCredentials
[{ "identifiers": { "com.example.oidcId": "U-2-other-idp" }, "issuer": "https://other-idp.example.com" }]

PATCH /v1/oidc-generic-credentials/com.example.oidcId=U-2-other-idp
{ "identifiers": { "subject": "110169484474386276334" } }
→ 200 { "@type": "oidc generic credentials", "identifiers": { "key": "048fe068…", "subject": "110169484474386276334", "com.example.oidcId": "U-2-other-idp" }, "issuer": "https://other-idp.example.com" }
```

From then on the subject addresses neither record: `GET /v1/oidc-generic-credentials/subject=110169484474386276334` answers `400`. Address such a record by its key or by your own identifier.

| Status | `details` | When |
|---|---|---|
| `409` | `Other OIDC credentials already hold this issuer and subject.` | A write that would give two records the same `issuer` and `subject` |
| `409` | `These OIDC generic credentials belong to another user.` | A user's body names a record that another user holds |
| `400` | `Several OIDC credentials hold this subject: address one by its key.` | `subject=…` as an address, where records of several issuers hold the subject |
| `400` | `OIDC generic credentials are created under their user: PUT /v1/users/<user>/oidcGenericCredentials/<identifier>.` | A new record written at `/v1/oidc-generic-credentials` |
| `400` `failed coercion` | `The input value was not a valid email address` in `failedCoercions[].message` | An `email` that is no address |

---

### OAuth2 clients

An OAuth2 client is how an integration obtains a token instead of presenting a static key. It is attached to a user like any other credential. A client-credentials token acts as that user; a token of the authorization code flow acts as the user who signed in. What a client does with the record (the grants, the token endpoint, what the API checks) is in [OAuth2](oauth2.md).

```bash
POST /v1/users/com.example.userId=U-1/oauth2Clients
[{
  "identifiers": { "clientID": "erp-integration" },
  "secret": "generate-a-long-random-value-here",
  "grants": ["client_credentials"],
  "scopes": ["products:read", "trade-records:read"],
  "isConfidential": true,
  "accessTokenLifetimeSeconds": 3600
}]
```

| Member | Notes |
|---|---|
| `clientID` (identifier) | The `client_id` used in OAuth2 exchanges |
| `secret` | The client secret. Write-only — reads return `********`. It is used only when `isConfidential` is `true` |
| `grants` | The grant types the client may use: `client_credentials`, `authorization_code`, `refresh_token` |
| `scopes` | The scopes the client may request — same names as [API-key scopes](#scope-names). **A token is capped to them**: the token endpoint narrows the request to the scopes the client holds and the response's `scope` says what was granted; see [OAuth2 → Client Credentials](oauth2.md#client-credentials) |
| `redirectURIs` | The addresses `/authorize` may send a browser back to, for the authorization code flow. The list is written whole and reads back sorted; see [OAuth2 → The Authorization Code Flow](oauth2.md#the-authorization-code-flow) |
| `isConfidential` | `true`: the client authenticates with its `secret`. **Required for client credentials and for introspection.** Left out or `false`, the client is public: it authenticates with its id alone, gets no client-credentials token (`401 invalid_client`) and is refused when it sends a secret |
| `accessTokenLifetimeSeconds` / `refreshTokenLifetimeSeconds` | Token lifetimes. A client created without them mints access tokens of 3600 s and refresh tokens of 2592000 s; the members read back `0` until set. To take an access token lifetime back to the default, write `null`. A `0` written over a set access token lifetime is stored as a lifetime of 0 seconds: the member reads `0` as when unset, the token answers `expires_in` `0` or `-1` and every request with it is `401`. A `0` written where no access token lifetime is set changes nothing |
| `node` | The organizational node the client acts within. It decides where new products land, as for an [API key](#api-key-credentials); see [The default owner on create](working-with/assortments.md#the-default-owner-on-create). Under a key that holds `admin` alone the write answers `200` and stores no `node`: read it in the answer |

Using the resulting token is covered in [OAuth2](oauth2.md) and, in short, in [Overview → Authentication](overview.md#authentication). External Payment Integrations have their own client requirements — see [EPI Integrations & Configurations](../guide/examples/configuration.md#epi-integrations--configurations).

#### Tokens, scopes and introspection

The token endpoint, the table of `scope` against the answer, `expires_in` and introspection are in [OAuth2](oauth2.md): [Client Credentials](oauth2.md#client-credentials) for the token request and its scopes, [Introspection](oauth2.md#introspection) for who may ask and what reads `{"active": false}`, [Access Tokens](oauth2.md#access-tokens) for what the API checks at each request.

Three things of it decide how a client is written. A client-credentials token carries only the scopes its client holds, and a scope cut from the client is cut from the tokens it has issued at the next request. Only a confidential client that holds `client_credentials` may introspect, and it may ask about any token of the server. A client under a deactivated user gets no token — `401 invalid_client`, `"Client has been revoked or is invalid."` — and a token it issued before answers `401` and introspects `{"active": false}`; see [Users → Deactivating a user](users.md#deactivating-a-user).

---

## Removing a credential

`DELETE` on a credentials record **purges** it. This is the opposite of `DELETE` on a user, which merely deactivates.

```bash
DELETE /v1/local-credentials/email=ada@example.com
```

That is the way to stop one specific login working while leaving the account and its other credentials intact — revoking an API key, retiring a lost QR card, removing an ex-employee's PIN.

Under the user, a `DELETE` takes the record off the user and leaves it in the root collection. An OAuth2 client deleted at `/v1/users/{id}/oauth2Clients/clientID=…` answers `deletedCount: 1`, the user's list reads `[]`, and `/v1/oauth2-clients/clientID=…` still reads the client; `DELETE /v1/oauth2-clients/clientID=…` removes it. A client taken off its user this way still gets tokens from the token endpoint, and the API answers `401` to every one of them: see [OAuth2 → The Client Record](oauth2.md#the-client-record). An API key deleted under its user answers `401` from then on, and its record still reads at `/v1/apikey-credentials` until it is deleted there.

A record that was removed is made again under its user, not at the root collection: a new record written there is refused with `400`. OAuth2 clients are the exception: a new client written at `/v1/oauth2-clients` is stored (`201` for one object, `200` for a list), and no user holds it, so the API takes none of its tokens. Make a client under its user. See [Addressing a credential](#addressing-a-credential).

To swap a user's whole set of one type in a single call, use `replace` on the sub-collection:

```bash
PATCH /v1/users/com.example.userId=U-1
{ "apikeyCredentials": { "replace": [
  { "identifiers": { "com.example.keyId": "erp-integration" },
    "apiKey": "the-new-value",
    "scopes": ["products:read"] }
] } }
```

`replace` makes the collection exactly the supplied set — anything unlisted is dropped. A key dropped this way is taken off the user and not removed: it answers `401`, it still reads at `/v1/apikey-credentials/{identifier}`, and its value stays taken (`409` `Another API key already holds this value.` for a new key with that value). `DELETE /v1/apikey-credentials/{identifier}` removes it. To detach some without touching the rest, use `remove`; to attach without disturbing what is there, use `add`. See [Array Write Operations](resource-patterns.md#array-write-operations).

---

## Auth providers

Credentials say *who someone is*. **Auth providers** say *which sign-in methods the login screen offers* and how an external identity provider is reached. They are separate resources, all under the `admin` scope:

| Collection | Configures |
|---|---|
| `/v1/auth-providers` | The polymorphic set — every provider, whatever its kind |
| `/v1/local-auth-providers` | Username/password sign-in |
| `/v1/retail-auth-providers` | Heads Retail sign-in |
| `/v1/entra-id-auth-providers` | Microsoft Entra ID |
| `/v1/oidc-generic-auth-providers` | Any other OIDC provider |

Every provider carries `active` (whether it appears as a login option), `displayName` and `rank` (sort order, higher first). The OIDC-based ones add the usual connection settings — `issuer`, `clientId`, `clientSecret` or `thumbprint`/`privateKey`, and `scopes` — plus two mapping mechanisms that are worth knowing about because they provision access automatically:

- **`claimToRoleMapping`** maps an ID-token claim to a CommerceOS role, in the form `claim:value=role@org`. Entra ID providers additionally offer `entraIdRoleToCosRole` and `entraIdGroupToCosRole` (`roleTemplateId=cosRole@orgNode,…` and `groupId=cosRole@orgNode,…`), so directory group membership can grant a role without anyone assigning it through the API.
- **`userClaimMap`** projects ID-token claims onto the signed-in user. It is keyed by claim name; each value says where the claim goes — `{"target": "com.example.employeeId", "id": true}` stores it as an external identifier under that namespace, and `id: false` writes it to a pre-registered user property instead.

```bash
GET /v1/auth-providers
GET /v1/entra-id-auth-providers~withAll
```

---

## Anti-patterns

- **Don't copy a credentials record by its read.** Reads return `********` for every secret, and `********` written to a new record sets no secret: the copy has none, with a `200` and nothing in the answer but a missing member. Written back to the record it was read from, the placeholder changes nothing.
- **Don't expect to recover a key or secret.** Capture it when you write it. There is no read path that returns it.
- **Don't send a password to retail credentials.** The type has no password member; the value is ignored and the authentication still happens in Heads Retail.
- **Don't create credentials at the root collection.** A new record written there is refused with `400` `… are created under their user: PUT /v1/users/<user>/<sub-collection>/<identifier>.` Post to the user's sub-collection.
- **Don't send a second invitation to replace a lost one without revoking first.** A new link does not end the earlier one; `revokeLinksAndCodes` does.
- **Don't expect to read a code again.** `issueInvitationCode` and `issueResetCode` answer the code once.
- **Don't create PIN, scan-token or API-key credentials without a namespaced identifier.** Those types have no login principal to address them by, so without one you can only reach the record by database key.
- **Don't grant `write:api` to a key that only needs to read products.** It expands to every scope, `admin` included.
- **Don't reuse an API key value across records.** The second write is a `409`, and a value two records held anyway authenticates as neither.

---

## Related

- [Users](users.md) — the account the credentials hang off
- [Roles, Permissions and Assignments](user-roles.md) — what a signed-in user may do in the applications
- [Sign-in and Audit](sign-in-and-audit.md) — sign-in attempts, lockouts and the lockout policy, the audit log
- [Operations](operations.md) — system tasks and the message log, where an invitation's e-mail is followed
- [Provisioning Users and Access](../guide/provisioning-users.md) — the end-to-end walkthrough
- [Investigate a Sign-in Problem](../guide/investigating-sign-in.md) — a user's attempts, lockouts, links and codes, request by request
- [Users & Authentication Examples](../guide/examples/users.md) — runnable curl
- [Array Write Operations](resource-patterns.md#array-write-operations) — `add` / `replace` / `remove` on credential sub-collections
