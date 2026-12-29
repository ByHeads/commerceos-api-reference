# Users

A **user** is an account that can sign in. It holds credentials (email/password, PIN, API key, …) and role assignments, and it points at an **agent** — the person, company, or store that the account represents in the real world. When someone operates a POS terminal or creates an order, their user account is recorded as the one responsible.

> **A user is not a person.** The account and the human are two separate objects: the user carries the login, the linked `agent` carries the name and contact details. Users have no `name` member at all — to change a display name you update the linked person. Create (or find) the person first, then create the user pointing at it.

---

## Access Requirements

Read the [scope story](#scopes) before you start — it determines what a given API key can do here, and it is the first thing that goes wrong.

| You want to | Scope you need |
|---|---|
| Read users, and read local / retail / Entra ID / generic OIDC credentials | `users:read` |
| Read users, systems, OAuth2 clients and every credential collection, secrets masked; the links and codes of local credentials, sign-in attempts, lockouts, the audit log and system tasks | `admin:read` |
| Anything else in this area — create a user, attach credentials, set a password, define a role, assign a role | `admin` |
| Write a member that names an agent that exists: a user's `agent`, the `node` of a key, a client or an assignment | `admin` and a scope that reads that agent. `users:read`, `admin:read` and `supply-chains:read` read every agent (`supply-chains:write` reads them as well); `org:read` reads a company or a store, and no person or integration |
| Create the person a user points at, on its own or inside the user's body | `admin` and `supply-chains:write` |

**`admin` alone does not make a user that can sign in.** The key must read the agent that the user points at. See [Creating a User](#creating-a-user).

> **Current behavior.** Under a key that holds `admin` and no scope that reads any agent, a `POST /v1/users` with an `agent` is not refused (`201` for one object, `200` for a list) and the user is stored without the agent. It may change.

Under a key that reads some agents and not the one named, the write is refused and no user is made: with `admin` and `org:read`, an `agent` that is a person or an integration answers `400` `Found no matching 'agent' using this index. Check identifiers.`, and an `agent` that is a company or a store is stored.

An `agent` whose identifier no agent has is refused under some keys and makes an agent under others. Under `admin` with `users:read` or `supply-chains:write` the write answers `201`: an agent without a name is made, an object of type `agent` that holds the identifier, and the user points at it. Under `admin` with another scope that reads agents (`admin:read`, `supply-chains:read` and `org:read` among them) it answers `400` `Found no matching 'agent' using this index. Check identifiers.` and no user is made. Name an agent that exists.

**There is no `users:write` scope.** User provisioning is an administrative operation, not something an ordinary integration key can do. A key scoped to `products:write` and `orders.sales:write` cannot create a user: its `POST /v1/users` answers `404`, as for a collection that is not there. Under `users:read` or `admin:read` the `POST` answers `400` `Found no matching 'user' using this index. Check identifiers.` Neither is a validation error — check the scope before you debug the request body.

---

## The User Object

```bash
GET /v1/users/com.example.userId=U-1
```

```json
{
  "@type": "user",
  "identifiers": {
    "@type": "user identifiers",
    "key": "6a76af1c…",
    "userId": "U00001",
    "com.example.userId": "U-1"
  },
  "agent": { "@type": "person", "identifiers": { "…": "…" } },
  "localCredentials": [ … ],
  "retailCredentials": [],
  "bankIDCredentials": [],
  "mobileCredentials": [],
  "entraIdCredentials": [],
  "oauth2Clients": [],
  "apikeyCredentials": []
}
```

### Members

| Member | Type | In the default representation | Notes |
|---|---|---|---|
| `identifiers` | `user identifiers` | ✓ | `key`, `userId` ([who gives it](#who-gives-identifiersuserid)), plus your own namespaced identifiers. `userId` reads under every scope that reads users: `users:read`, `admin:read` and `admin` |
| `agent` | `agent?` | ✓ | The person/company/store this account represents. Settable |
| `localCredentials` | `local credentials[]` | ✓ | Email or username + password. A password is written as itself (`password`) or in its stored form ([`passwordHash`](credentials.md#a-stored-password-passwordhash)) |
| `retailCredentials` | `retail credentials[]` | ✓ | Username known to Heads Retail |
| `bankIDCredentials` | `bankid credentials[]` | ✓ | |
| `mobileCredentials` | `mobile credentials[]` | ✓ | |
| `entraIdCredentials` | `entraid credentials[]` | ✓ | Microsoft Entra ID (formerly Azure AD) |
| `oauth2Clients` | `oauth2 client[]` | ✓ | |
| `apikeyCredentials` | `apikey credentials[]` | ✓ | |
| `pinCredentials` | `PIN credentials[]` | — | Request with `~with(pinCredentials)` |
| `scanTokenCredentials` | `scan token credentials[]` | — | QR-card credentials |
| `oidcGenericCredentials` | `oidc generic credentials[]` | — | The user's identity at a generic OIDC provider. Request with `~with(oidcGenericCredentials)` |
| `roleAssignments` | `user role assignment[]` | — | **Not** in the default representation — see below |
| `inactive` | `boolean?` | — | Not in a plain `GET`; `true` under `~with(inactive)` or `~withAll` on a deactivated user, never `false` |
| `hidden` | `boolean?` | — | Advisory flag; collection reads do not filter on it |
| `labels` | `label[]` | — | |
| `config` | `user config?` | — | `darkModeActive`, `preferredLocale`, a locale tag such as `sv-se` or `en-US`; a tag that is not one (`sv_SE`) is `400`; and `favorites`, the user's favorite menu destinations in the back office. Stored on create and on a `PATCH` of a user that has none — see [Updating a User](#updating-a-user) |
| `posMode` | `boolean` | — | Whether the account is in POS mode |

Every credential member is documented in [Credentials](credentials.md).

> **`roleAssignments` is not in the default representation.** A plain `GET /v1/users/{id}` returns the identifiers, the agent and seven of the ten credential collections — and nothing about roles. Checking "what roles does this user have?" against the default view will tell you "none" for a user who has several. Ask for it explicitly:
>
> ```bash
> GET /v1/users/com.example.userId=U-1~with(roleAssignments)
> GET /v1/users/com.example.userId=U-1~withAll
> ```
>
> The same applies to `pinCredentials`, `scanTokenCredentials`, `oidcGenericCredentials`, `inactive`, `hidden`, `labels`, `config` and `posMode`. See [gotcha 34](common-gotchas.md#34-roleassignments-is-missing-from-the-default-user-representation).

---

## Creating a User

Two requests: the agent, then the account that points at it.

```bash
# 1. The person the account represents
POST /v1/agents
[{
  "@type": "person",
  "identifiers": { "com.example.personId": "P-1" },
  "givenName": "Ada",
  "familyName": "Lovelace"
}]

# 2. The user account
POST /v1/users
[{
  "identifiers": { "com.example.userId": "U-1" },
  "agent": { "identifiers": { "com.example.personId": "P-1" } }
}]
```

**The two requests need more than `admin`.**

- The first needs `supply-chains:write` beside `admin`. Under `admin` alone it answers `404` `{"@type": "not found", "error": "The requested resource was not found.", "url": "/v1/agents"}`, and it is still `404` with `users:read` beside `admin`.
- The second needs a scope that reads the person beside `admin`, such as `users:read`, `admin:read` or `supply-chains:read` (`supply-chains:write` reads them as well). Read `agent` in the answer.

  > **Current behavior.** Under `admin` alone the second request answers `200` (`201` for a body of one object), the user in the answer has no `agent` member, and the user is stored without an agent, whether the person named exists or not. Nothing in the answer says so but the missing member. It may change.

- Under `admin` and `org:read`, which reads companies and stores and no person, the second request answers `400` `Found no matching 'agent' using this index. Check identifiers.` and makes no user.
- A user without an agent cannot sign in, and its API keys and tokens answer `401` ([Anti-Patterns](#anti-patterns)).
- With `admin` and `users:read`, the second request answers `200` with the agent, and it is stored. With `admin` and `supply-chains:write`, the first answers `200` with the person, and the user written with that `agent` has it.
- The same rule holds for every member that names an agent: the `node` of an API key, an OAuth2 client or a role assignment.

`agent` accepts any agent, not just a person — a store or a company is legitimate for a service account. The reference is resolved by identifier like every other agent reference; see [Agent References Require Nested identifiers](common-gotchas.md#8-agent-references-require-nested-identifiers).

The account's preferences go in the same request when you have them: `"config": { "preferredLocale": "sv-se", "darkModeActive": true }` on the user object is stored on create, exactly as a later `PATCH` stores it.

Credentials and role assignments are attached afterwards, as sub-collections of the user. The whole flow end to end — person, user, credentials, role, permissions, assignment — is walked through in [Provisioning Users and Access](../guide/provisioning-users.md).

<a id="identifiersuserid-is-assigned-by-the-system"></a>

### Who Gives `identifiers.userId`

The server gives every user a `userId` (`U00001`, `U00002`, …) unless the body that makes the user names one as the first identifier in `identifiers`. On a user that exists it cannot be changed: a `userId` in the body answers `200` and changes nothing. A `POST` or a `PUT` at `/v1/users` that makes a user stores a `userId` named first, or alone, in `identifiers`; named after another identifier it is not stored, and the user gets the server's next number. The answer of the write that makes the user does not show the `userId`; a read of the user does, and the user answers at `/v1/users/userId=<userId>` ([Config Import and Export](../features/config-import-export.md#users-and-their-credentials)). Every scope that reads users reads it: a user read under `users:read` or `admin:read` carries `identifiers.userId` as one read under `admin` does.

```bash
GET /v1/users/userId=U00001
```

Use your own namespaced identifier (`com.example.userId`) as the stable handle for an integration — that is the one you control, and the one that is the same on every installation you write it to. See [External Identifiers](overview.md#external-identifiers).

---

## Updating a User

```bash
# Re-point the account at a different person
PATCH /v1/users/com.example.userId=U-1
{ "agent": { "identifiers": { "com.example.personId": "P-2" } } }

# Put the account in POS mode
PATCH /v1/users/com.example.userId=U-1
{ "posMode": true }

# User preferences
PATCH /v1/users/com.example.userId=U-1
{ "config": { "preferredLocale": "sv-se", "darkModeActive": true } }
```

To change a display name, patch the linked person — not the user.

`preferredLocale` is a locale tag: "The locale tag for the language that the user prefers, e.g. 'en-us' or 'sv-se'. A tag Intl.Locale rejects (such as 'sv_SE') is refused." The refusal is a `400 failed coercion` whose `failedCoercions[].path` is `/config/preferredLocale` (`:0/config/preferredLocale` in an array body), `targetType` `locale`, and nothing is stored. A `PATCH` of `config` on a user that has none stores it, as above — there is no member to create first.

`config.favorites` is the user's favorite menu destinations, as back-office paths in the order the side menu shows them. It is written under `admin` and read under every scope that reads users. A list replaces the stored one, and `[]` or `null` clears it; a read then holds `"favorites": []`. A `PATCH` of `config` writes the members it names and keeps the others.

```bash
PATCH /v1/users/com.example.userId=U-1
{ "config": { "favorites": ["/cos/products", "/cos/supplier-orders"] } }

GET /v1/users/com.example.userId=U-1~just(config)
→ 200 { "@type": "user", "config": { "@type": "user config", "darkModeActive": true, "preferredLocale": "sv-se", "favorites": ["/cos/products", "/cos/supplier-orders"] } }
```

`PUT /v1/users/{id}/config/favorites` with a list writes the same member and answers the list. Send the whole list: `{"add": […]}` on `favorites` is a `400 failed coercion`.

---

## Deactivating a User

`DELETE` on a user **deactivates** it. The record is not purged, and a subsequent `GET` by the same key still resolves.

```bash
DELETE /v1/users/com.example.userId=U-1

# Equivalent, and more explicit about what it does
PATCH /v1/users/com.example.userId=U-1
{ "inactive": true }

# Reactivate
PATCH /v1/users/com.example.userId=U-1
{ "inactive": false }
```

Two consequences worth planning around:

- **A deactivated user still appears in `/v1/users` and still counts in `~count`.** If your integration needs an active-users list, filter for it yourself.
- **`inactive` is not in a plain `GET`, and it is never `false`.** `~with(inactive)` or `~withAll` reads `true` on a deactivated user; on an active user `~with(inactive)` reads `null` and `~withAll` leaves the member out. Use the falsy check, which matches an absent member; a predicate written as `inactive=false` compares against a value that is not there.

```bash
# Active users only
GET /v1/users~where(!inactive)~take(100)

# Deactivated users only
GET /v1/users~where(inactive)~take(100)
```

**A deactivated user's credentials stop working at once, and they are not removed.** Its API keys answer `401`; the token endpoint answers `401 invalid_client` (`"Client authentication failed"`, `"Client has been revoked or is invalid."`) for its OAuth2 clients; and a token issued before the deactivation answers `401` on every request, introspects `{"active": false}` and is not refreshed (`400`, `Token has been revoked`). The user cannot sign in through the authorization code flow, and a code issued before the deactivation is refused at the exchange; see [OAuth2](oauth2.md). Setting `inactive` back to `false` brings all of them back, since the records are still there. `hidden` changes nothing about credentials. To stop one login for good while the account stays active, delete that credentials record — see [Credentials → Removing a Credential](credentials.md#removing-a-credential).

---

## Scopes

The API authorizes a request from the **scopes carried by the credential that made it** — the `scopes` array on an API key, or the scopes granted to an OAuth2 client. Two things follow that are easy to conflate:

- **User roles and permissions do not govern API access.** They govern what a signed-in user can do inside the CommerceOS applications (which POS functions appear, what the back office exposes). An API key's reach is set by its scope list and nothing else. See [Roles, Permissions and Assignments](user-roles.md).
- **The `admin` scope is what gates this whole area.** The broad legacy `write:api` scope expands to every fine-grained scope, `admin` included, so a key holding `write:api` can provision users. A key holding `read:api` cannot: that expands to the `:read` scopes only, of which `users:read` is one.

| Scope on the credential | What it can reach here |
|---|---|
| `users:read` | `GET` on `/v1/users`, `/v1/local-credentials`, `/v1/retail-credentials`, `/v1/entraid-credentials`, `/v1/oidc-generic-credentials`. The `agent` of a user reads inside the user; `/v1/agents`, `/v1/people`, `/v1/companies` and `/v1/stores` answer `404` |
| `admin:read` | `GET` on `/v1/users`, `/v1/systems`, `/v1/oauth2-clients` and all nine credential collections, secrets masked; on `/v1/local-credentials-binding-grants`, `/v1/authn-attempts`, `/v1/authn-lockouts`, `/v1/audit-log-entries` and `/v1/system-tasks`; and every config panel and key-value store under `/v1/context`, secrets masked `********`. No roles, permissions, role assignments or auth providers, and no writes. The OpenAPI description: "Read access to users, systems, OAuth2 clients, credential sets, and every config panel and key-value store under /v1/context; secrets stay masked (restricted)." See [Credentials → The two restricted twins](credentials.md#the-two-restricted-twins-integrationsread-and-adminread) and [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes) |
| `admin` | Everything in this area, read and write, except that a member naming an agent (`agent`, `node`) is stored only when the key also holds a scope that reads that agent, and a person is created only with `supply-chains:write` beside it ([Creating a User](#creating-a-user)); and every config panel and key-value store under `/v1/context`, in clear and writable — "Administrative access to system management, and read and write access to every config panel and key-value store under /v1/context, secrets in clear; creating or deleting a panel or store needs config (restricted)." Current behavior: under a key that reads no agent, a write of a member that names an agent is not refused and the member is left out. It may change. |
| `read:api` (legacy, broad) | Expands to a fixed set of read scopes, `users:read` among them — but not `admin:read`, and it does not reach `/v1/context` at all |
| `write:api` (legacy, broad) | Expands to every fine-grained scope, `admin` included |

> **The OpenAPI document has part of this area.** `/openapi/spec.json` and your tenant's `/api-docs` describe `/v1/users` and the four credential collections a `users:read` key reads (`/v1/local-credentials`, `/v1/retail-credentials`, `/v1/entraid-credentials`, `/v1/oidc-generic-credentials`), each with its `GET`, `POST`, `PUT` and `PATCH`. They do not have the other credential collections, `/v1/oauth2-clients`, roles, permissions, role assignments or auth providers: this documentation is the contract for them. Five more collections are among no OpenAPI document's paths, so a generated client has no operation for them (the document's models hold their types): `/v1/local-credentials-binding-grants` ([Credentials → The Links and Codes](credentials.md#the-links-and-codes)), `/v1/authn-attempts`, `/v1/authn-lockouts` and `/v1/audit-log-entries` ([Sign-in and Audit](sign-in-and-audit.md)) and `/v1/system-tasks` ([Operations](operations.md#system-tasks)).

---

## Anti-Patterns

- **Don't create a user without an agent.** The account has no name of its own; a user with an empty `agent` cannot be displayed sensibly, and authorization rejects a credential whose user has no holder: its API key answers `401`, and so does a token of its OAuth2 client, which the token endpoint still issues with `200`. See [OAuth2 → Access Tokens](oauth2.md#access-tokens).
- **Don't expect a copied user to carry its secrets.** Credential secrets read back as a `********` placeholder, and that placeholder written back changes nothing: a secret that is set stays as it is, and one created with the placeholder is empty. So a user read and written back whole keeps its secrets, and a user copied elsewhere by its read has none — see [gotcha 33](common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing).
- **Don't treat `DELETE` as a purge.** It deactivates. The user, its identifiers and its credentials all remain (refused while the account is inactive, working again when it is reactivated) — and the response is `{"deletedCount": 1, "info": "Deleted 1 items"}` either way, because the count does not say that a record is gone ([What a `DELETE` reports](overview.md#what-a-delete-reports)).
- **Don't assume the default representation is complete.** Roles, PIN and scan-token credentials, `inactive`, labels and config all need `~with(...)` or `~withAll`.
- **Don't expect a user's roles to constrain an API key.** Attaching a narrow role to a user does not narrow what its API key can reach; the key's `scopes` array does that.

---

## Related

- [Credentials](credentials.md) — the ten credential types and the write-only-secret contract
- [Sign-in and Audit](sign-in-and-audit.md) — sign-in attempts, lockouts and the lockout policy, the audit log
- [Operations](operations.md) — system tasks and the message log
- [Roles, Permissions and Assignments](user-roles.md) — `user-roles`, `user-permissions`, `user-role-assignments`
- [Provisioning Users and Access](../guide/provisioning-users.md) — the end-to-end walkthrough
- [Investigate a Sign-in Problem](../guide/investigating-sign-in.md) — a user's attempts, lockouts, links and codes, request by request
- [Users & Authentication Examples](../guide/examples/users.md) — runnable curl
- [Overview → Authentication](overview.md#authentication) — how a request is authenticated in the first place
