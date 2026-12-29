# Provisioning Users and Access

How to create an account someone (or something) can sign in with, and give it the access it needs — from the person record through to the role assignment.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Users](../reference/users.md) | [Credentials](../reference/credentials.md) | [Roles, Permissions and Assignments](../reference/user-roles.md) | [Curl examples](examples/users.md)

---

## Before You Start

**You need the `admin` scope, and `supply-chains:write` beside it to create the person.** There is no `users:write`. A `users:read` key can read users and their local, retail, Entra ID and generic OIDC credentials; everything else on this page — creating a user, attaching credentials, setting a password, sending an invitation, defining a role, assigning it — requires `admin`.

`admin` alone does not make a user that can sign in:

| The write | Scopes on the key |
|---|---|
| The person ([step 1](#step-1--the-person), or a person inside the user's body) | `admin` and `supply-chains:write` |
| Anything that names an agent that exists: a user's `agent` ([step 2](#step-2--the-user-account)), the `node` of a key, a client or an assignment ([step 6](#step-6--the-assignment)) | `admin` and a scope that reads agents, such as `users:read`, `admin:read` or `supply-chains:read` (`supply-chains:write` reads them as well) |

- With a key that holds `admin` alone, `POST /v1/agents` with a person answers `404` `{"@type": "not found", "error": "The requested resource was not found.", "url": "/v1/agents"}`.
- With a key that holds `admin` alone, `POST /v1/users` with an `agent` is not refused (`201` for one object, `200` for a list), and the user in the answer has no `agent` member. The user is stored without an agent, whether the person named exists or not. Nothing in the answer says so but the missing member: **read `agent` in the answer.**
- A user without an agent cannot sign in, and its API keys and tokens answer `401`.
- With `admin` and `users:read`, `POST /v1/users` with an `agent` that exists answers `200` with the agent, and it is stored; `POST /v1/agents` is still `404`.
- With `admin` and `supply-chains:write`, `POST /v1/agents` answers `200` with the person, and the user written with that `agent` has it.

That is worth checking first, because the answer does not name the scope, and it is easy to spend a while debugging a request body that was never the problem. Under a key without `admin`, `POST /v1/users` answers `404`, as for a collection that is not there, when the key holds no scope of the area; under `users:read` or `admin:read` it answers `400` `Found no matching 'user' using this index. Check identifiers.` The broad legacy `write:api` scope expands to every fine-grained scope including `admin`, so a key holding it will work too.

> **The OpenAPI document has part of these endpoints.** Your tenant's `/api-docs` describes `/v1/users` and four credential collections (`/v1/local-credentials`, `/v1/retail-credentials`, `/v1/entraid-credentials`, `/v1/oidc-generic-credentials`), each with its `GET`, `POST`, `PUT` and `PATCH`. It does not have the other credential collections, roles, permissions or role assignments: this documentation is the contract for them.

---

## The Shape of the Model

Six objects, in the order you create them:

```
person (agent)          who they are in the real world
    ↑
user                    the account — has no name of its own
    ↑
credentials             how they sign in (ten types; a user can hold several)

user permission         a named capability
    ↑
user role               a bundle of permissions
    ↑
user role assignment    gives this user that role, optionally at one store
```

The single most common mistake is treating the user *as* the person. It is not: the user holds the login, and the linked **agent** holds the name and contact details. Users have no `name` member at all.

---

## Step 1 — The Person

Create the agent the account will represent, or find the one that already exists. Creating a person takes `supply-chains:write` beside `admin`: under `admin` alone this request answers `404`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/agents" \
  -H "Content-Type: application/json" \
  -d '[{
    "@type": "person",
    "identifiers": {"com.example.personId": "P-1"},
    "givenName": "Ada",
    "familyName": "Lovelace"
  }]'
```

For a service account — an ERP integration, a self-checkout terminal — a store or company is a legitimate holder instead of a person.

---

## Step 2 — The User Account

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.userId": "U-1"},
    "agent": {"identifiers": {"com.example.personId": "P-1"}}
  }]'
```

**Read `agent` in the answer.** The key needs a scope that reads agents beside `admin`, such as `users:read`, `admin:read` or `supply-chains:read` (`supply-chains:write` reads them as well). A user without an `agent` cannot sign in, and its API keys and tokens answer `401`.

> **Current behavior.** Under `admin` alone the answer is `200` and the user has no `agent`. It may change.

The server gives every user an `identifiers.userId` (`U00001`, `U00002`, …) unless the body that makes the user names one as the first identifier in `identifiers`. On a user that exists it cannot be changed: a `userId` in the body answers `200` and changes nothing. The answer to the `POST` does not carry it: read the user to see it. You can address the user by it ([when a `userId` in the body is stored](../features/config-import-export.md#users-and-their-credentials)). Use your own namespaced identifier as the handle your integration stores.

---

## Step 3 — Credentials

Credentials are attached as a sub-collection of the user. Pick the type that matches how this account will actually sign in; a user can hold several.

**Email and password**, for someone using the back office:

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1/localCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"email": "ada@example.com"},
    "password": "Secret1!"
  }]'
```

**Or no password at all.** Leave `password` out and let the user choose it, through a link sent by e-mail or a code you hand over: see [Invite a User and Let Them Choose a Password](#invite-a-user-and-let-them-choose-a-password).

**A PIN**, for someone unlocking a POS terminal:

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1/pinCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.pinId": "cashier-01"},
    "pin": "1234",
    "userPrefix": "C01"
  }]'
```

**An API key**, for an integration:

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1/apikeyCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.keyId": "erp-integration"},
    "apiKey": "generate-a-long-random-value-here",
    "scopes": ["products:read", "products:write", "stock:read"]
  }]'
```

The value of an API key belongs to one record: a value that another key already holds is refused with `409` and `details` `Another API key already holds this value.`, on the user's sub-collection and on `/v1/apikey-credentials` alike. Generate a fresh value per key. A PIN is held by one record in the same way: `409` `Another PIN already holds this value.`

**Credentials are created here, under the user.** A new record posted to a root collection such as `/v1/local-credentials` or `/v1/apikey-credentials` is refused with `400`; the root collection is for a record that exists. An OAuth2 client is the exception: a new one written at `/v1/oauth2-clients` is stored (`201` for one object, `200` for a list) under no user, and the API takes none of its tokens ([Credentials → Removing a Credential](../reference/credentials.md#removing-a-credential)).

The full set of ten types, and what identifies each one, is in the [Credentials reference](../reference/credentials.md#the-ten-types).

### Two Things to Get Right the First Time

**Secrets go in and never come out.** A read returns the fixed placeholder `"********"` where a secret is set, and omits the member where none is. There is no read path that returns the real value — so **capture an API key or client secret at the moment you write it**, because if it is lost the credential has to be replaced.

**The placeholder is not a value.** Fetch a credentials record, edit a field, send the whole object back, and the `********` you read changes nothing: the password stays as it is. The same placeholder in a new record sets no password, so a record copied by its read arrives without one. A patch of what you are changing is still the shortest request:

```bash
# Change the email; the password is kept, with or without "password": "********" in the body
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"email": "ada@new.example.com"}}'
```

The requests further down keep `ada@example.com`: if you run this change, address them at `ada@new.example.com`. At the old address they answer `404`.

---

## Step 4 — Permissions

A permission is a named capability. **The applications make their permissions when the server starts** (`cos.heads`, `cos.administrator`, `cos.login.backoffice` and the rest), so the list is not empty on an instance that has started. Read it and pick from it; a permission of your own is made beside them.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/user-permissions"
```

A permission of your own is read by no application. The two made here stand for permissions of an application of yours: the "Cashier" role of steps 5 and 6 opens nothing in the back office or at the till until it holds permissions from the list, such as `cos.login.backoffice` or `cos.products.edit`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/user-permissions" \
  -H "Content-Type: application/json" \
  -d '[
    {"identifiers": {"permissionName": "com.example.pos.operate"}},
    {"identifiers": {"permissionName": "com.example.receipts.view"}}
  ]'
```

> **Permissions govern the applications, not the API.** They decide which POS functions a signed-in user sees and what the back office exposes. What an API request may reach is decided by the `scopes` on the credential that made it. Giving a user a narrow role does not narrow what their API key can do.

---

## Step 5 — The Role

A role bundles permissions under a name.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/user-roles" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"userRoleID": "cashier"},
    "name": "Cashier",
    "permissions": [
      {"identifiers": {"permissionName": "com.example.pos.operate"}},
      {"identifiers": {"permissionName": "com.example.receipts.view"}}
    ]
  }]'
```

`permissions` holds **objects, not strings** — each element is a user-permission reference. A role has `name` and nothing else human-readable; there is no `description`.

---

## Step 6 — The Assignment

The assignment joins the user to the role, and `node` scopes it to a part of the organization.

In the example the store `S-1` exists: an assignment that names one that does not creates it.

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1/roleAssignments" \
  -H "Content-Type: application/json" \
  -d '[{
    "role": {"identifiers": {"userRoleID": "cashier"}},
    "node": {"identifiers": {"com.example.storeId": "S-1"}}
  }]'
```

`node` names an agent, so the key that writes it needs a scope that reads agents beside `admin`, as for the user's `agent` in [step 2](#step-2--the-user-account). Read `node` in the answer.

A `role` or a `node` that names nothing is not refused. An assignment whose `role` names no role makes a role with that `userRoleID`, no name and no permissions, and the user holds that empty role. A `node` that names no agent makes one, an object of type `agent` when the reference carries no `@type`. The answer is `201` for one object and `200` for a list either way: read the role and the store before you assign.

Omit `node` and the role is not tied to a particular store or company. The same user can hold several assignments — Manager at one store, Cashier at another.

---

## Verify What You Built

```bash
# Everything on the account, including roles and PIN credentials
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1~withAll"

# Just the roles
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1~with(roleAssignments)"
```

**Check a new API key by asking it what it holds**, rather than by exercising an endpoint — a `GET` succeeds under a read-only scope and under its writable twin alike, so it cannot tell you whether the key may write:

```bash
# Run this with the NEW key, not the provisioning key
curl -X GET -u ":generate-a-long-random-value-here" \
  "https://example.app.heads.com/api/v1/scopes"
# → ["products:read", "products:write", "stock:read"]
```

See [Checking what a key can do](../reference/overview.md#checking-what-a-key-can-do-v1scopes). A scope you left off is not an error the integration will ever see — its collections are simply absent, and a write that lands on a read-only twin is a `200` that persists nothing ([gotcha 41](../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)).

**Use `~withAll` or `~with(roleAssignments)` — a plain `GET` will not show you the roles.** The default user representation carries the identifiers, the agent and seven of the ten credential collections, and nothing about roles. Checking a plain `GET` will tell you the user has no roles when it has several. Nine members are absent from it: `roleAssignments`, `pinCredentials`, `scanTokenCredentials`, `oidcGenericCredentials`, `inactive`, `hidden`, `labels`, `config`, `posMode`.

---

## Invite a User and Let Them Choose a Password

An account for a person should not start with a password that you chose and had to pass on. Create the local credentials without one and send an invitation: the user gets an e-mail with a link, valid for seven days, and chooses the password on the sign-in page.

### One Request

The person, the user, the credentials and the invitation can go in one `POST`. This is for an account that does not exist yet: it is another way than steps 1 to 3, not a continuation of them. Sent for the user of those steps while its credentials are at that address and have a password, it answers `409` `These credentials already have a password. An invitation is for credentials without one.`; after the e-mail change of step 3 it is not refused and adds second credentials, without a password, at the old address. The key needs `supply-chains:write` beside `admin` to create the person in the same request. For a person that exists, `agent` is the reference of [Step 2](#step-2--the-user-account).

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.userId": "U-1"},
    "agent": {
      "@type": "person",
      "identifiers": {"com.example.personId": "P-1"},
      "givenName": "Ada",
      "familyName": "Lovelace"
    },
    "localCredentials": [{
      "identifiers": {"email": "ada@example.com"},
      "actions": {"sendInvitationEmail": true}
    }]
  }]'
```

`200`. The credentials have no `password` member yet:

```json
[{
  "@type": "user",
  "identifiers": { "@type": "user identifiers", "key": "f0d5fdab…", "com.example.userId": "U-1" },
  "agent": { "@type": "person", "identifiers": { "key": "0dbf2c7a…", "com.example.personId": "P-1" }, "fullName": "Ada Lovelace", "givenName": "Ada", "familyName": "Lovelace" },
  "localCredentials": [{
    "@type": "local credentials",
    "identifiers": { "@type": "local credentials identifiers", "key": "dc0de526…", "email": "ada@example.com" },
    "passwordResetRequired": false,
    "actions": { "@type": "local credentials actions" }
  }],
  "retailCredentials": [], "bankIDCredentials": [], "mobileCredentials": [], "entraIdCredentials": [], "oauth2Clients": [], "apikeyCredentials": []
}]
```

For credentials that exist, the invitation is a `PATCH`:

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"sendInvitationEmail": true}}'
```

An invitation is for credentials that have an e-mail address and no password. With a password in place the answer is `409` `These credentials already have a password. An invitation is for credentials without one.`; that is a [reset](#let-the-user-choose-a-new-password).

### Was It Sent?

**`200` means the e-mail was queued, not that it arrived.** The sending is in the message log, `/v1/message-deliveries`, which is under `supply-chains:read` and not under `admin`. Read it with a key that holds both and you get the delivery straight from the link:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com/bindingGrants~just(purpose,active,message)"
```

`200`:

```json
[{
  "@type": "local credentials binding grant",
  "purpose": "Invitation",
  "active": true,
  "message": {
    "@type": "message delivery",
    "identifiers": { "@type": "common identifiers", "key": "2b0cf671…" },
    "timestamp": "2026-12-22T01:28:52.696Z",
    "messageType": "EmailMessage",
    "status": "Pending",
    "subject": "…",
    "recipients": [{ "@type": "message recipient delivery", "recipient": { "@type": "person", "identifiers": { … }, "fullName": "Ada Lovelace" }, "address": "ada@example.com", "role": "to", "status": "Pending", "statusChangedAt": "2026-12-22T01:28:52.696Z" }]
  }
}]
```

`status` goes from `Pending` to `Delivered` or `Failed`, by way of `Retrying` after a failed attempt. A key with `admin` alone reads `"message": null` here and `404` at `/v1/message-deliveries`. See [Operations → The message log](../reference/operations.md#the-message-log).

### Has the User Chosen a Password?

Each link is one entry of `bindingGrants` on the credentials. While the link can be used it reads `active: true`; once the user has chosen a password with it, it reads `completedAt` and `active: false`, and the credentials read `"password": "********"`.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com/bindingGrants~just(purpose,proofType,from,until,active,completedAt)"
# 200 [{"@type":"local credentials binding grant","purpose":"Invitation","proofType":"Token","from":"2026-12-22T01:28:52.696Z","until":"2026-12-29T01:28:52.696Z","active":true,"completedAt":null}]
```

### Send Again, or Take It Back

**A new invitation does not end the earlier link.** Every `sendInvitationEmail` sends a new e-mail with a new link, and both links work until one is used, revoked or expired. When the first e-mail went to the wrong place, revoke before you send again:

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"revokeLinksAndCodes": true}}'
```

`200`, and every link and code of the credentials that was not used reads `active: false` with `revokedAt`. Correct the address with a `PATCH` of `identifiers.email`, then send the invitation again.

### A User Without E-mail: A Code

Staff who sign in with a `username` have no address to send a link to: `sendInvitationEmail` answers `409` `These credentials have no email address to send the invitation to.` Issue a code instead and hand it over yourself. The user types it on the sign-in page under "Activate account".

Make the user first, with its agent, as in [Step 2](#step-2--the-user-account); the example calls it `com.example.userId=U-2`, the user of a second person. Credentials posted under an identifier that names no user are not refused: the answer is `200`, a user without an agent is made, and the code issuer then answers `409` `The user of these credentials has no agent.`

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-2/localCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"username": "cashier001"}}]'

curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/username=cashier001/issueInvitationCode" \
  -H "Content-Type: application/json" \
  -d 'true'
# 200 {"code":"6374H33M"}
```

- **The code is in this answer and nowhere else.** No later request reads it. If it is lost, issue a new one.
- It is valid for 24 hours.
- A new code ends the earlier one. A code issuer is called at its own address, as above: named in a body of the credentials it is refused with `400`. Named inside `actions` (`{"actions": {"issueInvitationCode": true}}`) it is not refused: the answer is `200` with the credentials, and no code is issued.
- A code works for credentials with an e-mail address too, when you would rather not send a link.

---

## Binding an External Identity Provider Before the First Sign-In

When staff sign in through your organization's OIDC provider, the first sign-in of a person creates their OIDC credentials. To have that first sign-in land on an account you provisioned (with its roles in place), write the provider's identity on the user beforehand: the provider's `issuer` and the person's `subject` there. A sign-in is matched on the two together.

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1/oidcGenericCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"subject": "110169484474386276334"},
    "issuer": "https://idp.example.com",
    "email": "ada@example.com"
  }]'
```

`200`:

```json
[{
  "@type": "oidc generic credentials",
  "identifiers": { "@type": "oidc generic credentials identifiers", "key": "279f7b4c…", "subject": "110169484474386276334" },
  "issuer": "https://idp.example.com",
  "email": "ada@example.com"
}]
```

- `issuer` is the provider's issuer URL, the `iss` claim of its tokens, and `subject` the `sub` claim: the provider's own identifier of the person, not their e-mail address. `email` is shown beside the user and plays no part in the match.
- The provider itself is configured at `/v1/oidc-generic-auth-providers`: see [Credentials → Auth Providers](../reference/credentials.md#auth-providers).
- No two records hold the same `issuer` and `subject`: `409` `Other OIDC credentials already hold this issuer and subject.` A record that another user holds cannot be put on this one: `409` `These OIDC generic credentials belong to another user.`
- `oidcGenericCredentials` is not in a plain `GET` of the user: ask with `~with(oidcGenericCredentials)`.
- With two providers, one person can have the same subject under both issuers. That takes two writes, and the subject then addresses neither record: see [Credentials → Generic OIDC Credentials](../reference/credentials.md#generic-oidc-credentials).

---

## Day-Two Operations

**Reset a password:**

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com" \
  -H "Content-Type: application/json" \
  -d '{"password": "NewSecret2!"}'
```

Setting a password this way also revokes every invitation or reset link and code of those credentials that was not used.

### Let the User Choose a New Password

Three ways, from the least to the most hands-on. All are for credentials that have a password.

```bash
# 1. At the next login: the password does not sign the user in; the sign-in page sends
#    the user to its password reset page (see below)
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com" \
  -H "Content-Type: application/json" \
  -d '{"passwordResetRequired": true}'

# 2. A reset link by e-mail, valid for one hour
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"sendResetEmail": true}}'

# 3. A reset code, valid for 8 hours, that the user types under "I forgot my password"
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com/issueResetCode" \
  -H "Content-Type: application/json" \
  -d 'true'
# 200 {"code":"WQSR5BVJ"}
```

**What `passwordResetRequired` does at the login.** While it reads `true`, the right password does not sign the user in: the sign-in page opens its password reset page, which asks for the user name and offers to request a password reset or to type a reset code. With a code of the third form the user chooses the new password there. After that `passwordResetRequired` reads `false` and the new password signs in. The login that was sent to the reset page writes no row in `/v1/authn-attempts`; a wrong password is refused and recorded as usual. So the flag alone does not give the user a way in: send a reset link or hand over a reset code as well.

A temporary password is the first form with a password in the same request: `{"password": "Temp-4711!", "passwordResetRequired": true}` answers `200`, and the user replaces it through the reset page at the first login. A password and a reset link in one request are refused: `409` `A password and a reset link cannot be written in the same request.`

The reset e-mail is followed as the invitation is ([Was It Sent?](#was-it-sent)), and `revokeLinksAndCodes` takes back a reset link or code as well. Every refusal is in [Credentials → Refusals on Local Credentials](../reference/credentials.md#refusals-on-local-credentials).

### A User Made with a Stored Password

A user moved from another installation can keep the password they had. The operator of that installation supplies the password in its stored form, one text that begins `scrypt-16384-8-1-64:`, and `passwordHash` writes it. The password itself is never sent, and no request reads the text back. The user and the credentials are made in one request:

```bash
curl -X PUT -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-4" \
  -H "Content-Type: application/json" \
  -d '{
    "agent": {"@type": "person", "identifiers": {"com.example.personId": "P-4"}, "givenName": "Bo", "familyName": "Ek"},
    "localCredentials": [{
      "identifiers": {"username": "bo"},
      "passwordHash": "scrypt-16384-8-1-64:000102030405060708090a0b0c0d0e0f:d7590aca2c9801cf06eeba772a69dc31ce3862591d96522ac4e6bba6ad1f31a52d6f736f2b85adaa6262335eb112e56f014f417a37d74be0def7669b2c51c29e"
    }]
  }'
# 200 {"@type":"user", …, "localCredentials":[{"@type":"local credentials","identifiers":{…,"username":"bo"},"passwordResetRequired":false,"password":"********","actions":{"@type":"local credentials actions"}}], …}
```

The text of the example is the stored form of the password `correct horse battery staple`, and the user signs in with it. The credentials read `"password": "********"` as any that have a password.

Write it when the user is made, before any invitation. On credentials that exist, a text other than the one stored acts as a new password:

- every invitation or reset link and code that was not used is revoked;
- the user is signed out;
- an invitation is refused afterwards with `409`: the credentials have a password. A reset link or code is the way from there.

The same text written a second time changes nothing: the user stays signed in and a code not yet used stays active. `{"passwordHash": null}` changes nothing either, and does not remove the password.

It needs `admin`, as every write on this page, and `supply-chains:write` beside it for the person in the body. Under a read scope the request answers `200` and stores no password, so check with a key that writes. A text that was cut or changed on the way is `400` `passwordHash takes scrypt-16384-8-1-64, a salt of 32 hex digits and a hash of 128, with a colon between each.`, and neither the user nor the credentials are made. `passwordHash` beside `password` in one body is `400`. See [Credentials → A stored password](../reference/credentials.md#a-stored-password-passwordhash).

**Revoke one API key, leaving the account and its other logins intact.** `DELETE` on a credentials record purges it:

```bash
curl -X DELETE -u ":banana" \
  "https://example.app.heads.com/api/v1/apikey-credentials/com.example.keyId=erp-integration"
```

**Re-scope a key** — narrow what an integration may reach, without reissuing the key:

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/apikey-credentials/com.example.keyId=erp-integration" \
  -H "Content-Type: application/json" \
  -d '{"scopes": ["products:read"]}'
```

**Deactivate someone who has left.** Write `inactive`: the record stays and a `GET` still reads it. A `DELETE` of the user does the same (`{"deletedCount": 1, …}`, and the user reads `inactive: true`); neither purges.

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/users/com.example.userId=U-1" \
  -H "Content-Type: application/json" \
  -d '{"inactive": true}'
```

A deactivated user still appears in `/v1/users` and still counts in `~count`. Filter for active users yourself — and use the falsy check, because `inactive` is *absent* rather than `false` on an active account:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/users~where(!inactive)~take(100)"
```

Deactivating refuses every credential of the account at once without removing any of them: an API key answers `401`, the token endpoint answers `401 invalid_client` for the user's OAuth2 clients, and a token issued before the deactivation answers `401`, introspects `{"active": false}` and is not refreshed. `{"inactive": false}` brings them all back. To stop one login for good while the account stays active, delete that credentials record.

---

## Doing It in Fewer Requests

A user and its credentials can be created or updated in one `PATCH` against the collection — matched on identifiers, so it works as an upsert and is safe to re-run.

In the example the company `C-1` exists; a key whose `node` names one that does not creates it:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/users" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.userId": "U-1"},
    "agent": {"identifiers": {"com.example.personId": "P-1"}},
    "apikeyCredentials": {
      "replace": [{
        "identifiers": {"com.example.keyId": "erp-integration"},
        "apiKey": "generate-a-long-random-value-here",
        "scopes": ["products:read", "stock:read"],
        "node": {"@type": "company", "identifiers": {"com.example.companyId": "C-1"}}
      }]
    }
  }]'
```

The body names two agents, the user's `agent` and the key's `node`: the key that sends it needs a scope that reads agents beside `admin`. Read both members in the answer. A `node` that names no agent is not refused: an agent without a name is made, and the key is bound to it. An `agent` that names no agent makes one too under `admin` with `users:read` or `supply-chains:write`, and answers `400` under `admin` with another scope that reads agents ([Users](../reference/users.md)).

`replace` makes that credential collection exactly the supplied set, dropping anything unlisted — which is what makes the call idempotent. A key dropped this way is taken off the user and not removed: it answers `401`, it still reads at `/v1/apikey-credentials/{identifier}`, and its value stays taken (`409` `Another API key already holds this value.` for a new key with that value). `DELETE /v1/apikey-credentials/{identifier}` removes it. Use `add` to attach without disturbing what is there, and `remove` to detach specific entries. See [Array Write Operations](../reference/resource-patterns.md#array-write-operations).

---

## Checklist

- [ ] The key you are provisioning *with* has `admin` and `supply-chains:write`; or, when the person exists, `admin` and a scope that reads agents, such as `users:read`, `admin:read` or `supply-chains:read` (or the broad `write:api`)
- [ ] The answer to the user's write carries `agent`
- [ ] The person or other agent exists before the user
- [ ] The user's `agent` is set — an account with no holder cannot be used to authenticate
- [ ] Any generated API key or client secret is stored on your side; the API will not give it back
- [ ] No secret member was sent unless it was meant to be set
- [ ] The permissions the role references exist
- [ ] The assignment's `node` is right — or deliberately omitted
- [ ] Verified with `~withAll`, not a plain `GET`

---

## Related

- [Users](../reference/users.md) — the account object, lifecycle, and the scope story in full
- [Credentials](../reference/credentials.md) — the ten types, the write-only-secret contract, invitations and resets, auth providers
- [Operations](../reference/operations.md) — the message log, where an invitation's e-mail is followed
- [Sign-in and Audit](../reference/sign-in-and-audit.md) — sign-in attempts and lockouts, for the user who cannot get in
- [Roles, Permissions and Assignments](../reference/user-roles.md) — the authorization objects
- [Users & Authentication Examples](examples/users.md) — runnable curl for every operation here
- [Overview → Authentication](../reference/overview.md#authentication) — how a request authenticates in the first place
