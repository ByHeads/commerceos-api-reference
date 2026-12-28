# Move an Installation

How to carry a tenant's settings, its users and the master data they stand on from one installation to another: to a new server, or to the same server built again. Every request to the old installation is a read. At the end the new installation holds a config panel with its secret, a key-value store, an EPI configuration under the id its integration knows, a tenant setting, a role, and a user who signs in with the password they had, and one request says whether all of it arrived.

**The two installations.** On this page the old one is `https://old.example.app.heads.com/api/v1` and the new one is `https://new.example.app.heads.com/api/v1`. Each has a key of its own. Both are printed as `banana` (Basic Auth with an empty username: `-u ":banana"`).

> **See also:** [Assert](../reference/assert.md) | [What reads in clear, and what does not](../reference/working-with/configuration-store.md#what-reads-in-clear-and-what-does-not) | [A Stored Password: `passwordHash`](../reference/credentials.md#a-stored-password-passwordhash) | [Configuration as Files](configuration-as-files.md)

---

## Before You Start

**The API does not carry everything.** Read this list first: it decides who you need beside you.

| What | Carried by the API alone | Where it comes from otherwise |
|---|---|---|
| A config panel's values, secrets included | Yes: they read in clear at `/v1/context/<panel>` ([step 3](#step-3--read-what-a-secret-holds-where-the-api-hands-it-out)) | |
| An EPI configuration's values, secrets included | Yes: they read in clear at `/v1/context/<contextConfigId>` | |
| A user's password | No. No request reads it, in any form | The operator of the old installation supplies its stored form, and `passwordHash` writes it ([step 7](#step-7--users-and-their-passwords)). Without that text the user chooses a new password |
| An API key, an OAuth2 client's secret, a PIN, a scan token | No: each reads `********` | The value itself, from where it was first written: your secret store, or the owner of the integration |
| A secret of a `/v1/config` document, a secret of a sync webhook | No: each reads `********` | The value itself, from your secret store |
| A sync webhook, and the mapped type and OAuth2 client it names | In part, and this guide has no step for it. A read of the webhook with its parts, written to the new installation, carries everything but its secrets: [Copying a webhook without its secrets](../reference/sync-webhooks.md#copying-a-webhook-without-its-secrets). The mapped type and the client are made there first | The secrets, from your secret store |

**Scopes.**

| Installation | Scopes of the key | Why |
|---|---|---|
| Old | `read:api`, `config`, `admin`, `integrations`, `supply-chains:write` | `config` reads the documents of `/v1/config`, the panels with their schemas and the stores. `admin` reads `/v1/context` with secrets in clear, the users and the auth providers. `integrations` reads the EPI configurations. `supply-chains:write` lists companies: under `read:api` alone `GET /v1/companies/<id>` answers `404` ([Listing and resolving](../reference/credentials.md#a-read-scope-on-the-org-or-geo-side-resolves-it-does-not-list)) |
| New | `write:api` | It holds every scope, `config`, `integrations` and `admin` among them. The key the installation was set up with has it |

`admin` and `supply-chains:write` are write scopes. This guide sends the old installation `GET` requests and one `PUT /v1/assert`, which writes nothing.

**The new installation is set up and holds no data of the tenant.** It has its root organization, its own API user with a company for it, the user permissions and the panel `com.heads.i18n`. It has no auth provider, no VAT area and no payment integration, and `GET /v1/config/retail` answers `null`.

**The story.** The old installation holds:

- a config panel `com.example.freight` with an account id, a default service and a required secret `apiKey`;
- a key-value store `com.example.freight-state` with the keys `cursor` and `rollout`;
- the settings of `/v1/config/retail`: a user name, an import host and a password;
- a company `com.example.companyId=C-1`, Nordic AB, below the root organization;
- a payment integration, Example Pay, and its EPI configuration for the company, which the integration knows as `Ab_9`;
- a role `dispatcher`, and a user `com.example.userId=U-1`, Ada Berg, with local credentials `ada`, an API key, an OAuth2 client and the role at the company;
- the five areas of the VAT reference pack.

Everything is addressed by identifiers of your own. Keys (`identifiers.key`) belong to one installation and are never carried ([step 6](#step-6--apply-in-an-order-that-works)).

---

## Step 1 — The Countries and Languages

The panel `com.heads.i18n` says which countries the tenant is used in and which languages in each. The new installation has it, with no values:

```bash
curl -X GET -u ":banana" "https://new.example.app.heads.com/api/v1/context/com.heads.i18n"
```
```json
{}
```

Where the old installation has the panel, its values are carried as any panel's are: `GET` the map on the old one and `PUT` that answer on the new one. The `PUT` answers `200` with the same map, and the panel's `configurationHash` then reads the same on both installations. The old installation of this guide has no such panel, and the same `GET` answers `404` there:

```json
{
  "@type": "not found",
  "error": "The requested resource was not found.",
  "details": "No config panel is named com.heads.i18n"
}
```

So there is nothing to carry, and the map is written on the new installation:

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/context/com.heads.i18n" \
  -H "Content-Type: application/json" \
  -d '{"se": {"sv": true}, "fi": {"fi": true, "sv": true}}'
```

The answer is `200` with the map. Where the new installation answers `404` too, it has no such panel and this step is left out. The panel is described in [Working with the Configuration Store → The countries and languages panel](../reference/working-with/configuration-store.md#the-countries-and-languages-panel-comheadsi18n).

---

## Step 2 — Read the Settings

All of this step is read on the old installation.

**The documents of `/v1/config`.** `GET /v1/config` answers the names with their types, and each document is read at its name:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/config"
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/config/retail~withAll"
```
```json
{ "@type": "retail config", "username": "cos-integration", "password": "********", "importHostnameFilter": "retail01.example.com" }
```

A document that reads `null` was never written and is not carried. Read [the table of documents](examples/configuration.md#config-api-system-settings) before you carry one: some switch something on for the whole tenant, the e-mail provider among them, and `/v1/config/tax-reference` is read-only.

**The panels**, each with its title, its schema and its values:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/config-panels/com.example.freight~withAll"
```
```json
{
  "@type": "config panel",
  "identifiers": { "@type": "config panel identifiers", "key": "…", "name": "com.example.freight" },
  "configuration": { "accountId": "A-1", "apiKey": "********", "defaultService": "express" },
  "configurationHash": "NbL_RExcqI2Einf9PItoRlR5Qjaz-SeLHLl6_Yv2-W4",
  "title": { "@type": "localized text", "en-US": "Freight" },
  "schema": {
    "freight configuration": {
      "description": "The settings of the freight integration.",
      "members": {
        "accountId": { "type": "string", "description": "The account at the carrier." },
        "apiKey": { "type": "secret", "description": "The key the integration sends to the carrier.", "requiredOnCreate": true },
        "defaultService": { "type": "'standard' or 'express'", "description": "The service booked when the order names none." }
      }
    }
  },
  "configurationType": "freight configuration"
}
```

`GET /v1/config-panels~withAll` answers every panel in this form. Keep `configurationHash`: it is a hash of the panel's name, its schema and type, and its values, the secret included, and [step 9](#step-9--assert-the-result) uses it.

**The key-value stores.** A store reads without its keys. `~with(keys)` lists them, and each key is read at its own address:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/key-value-stores/com.example.freight-state~with(keys)"
```
```json
{ "@type": "key value store", "identifiers": { "@type": "key value store identifiers", "name": "com.example.freight-state" }, "keys": ["cursor", "rollout"] }
```

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/key-value-stores/com.example.freight-state/cursor"
```
```json
{ "since": "2026-12-01T00:00:00Z" }
```

`…/rollout` answers `"all"`. `GET /v1/key-value-stores` lists the stores.

**The EPI configurations**, each with its integration, its node and its values:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/epi-configurations/com.example.configId=pay-config"
```
```json
{
  "@type": "EPI configuration",
  "identifiers": { "@type": "EPI configuration identifiers", "key": "…", "contextConfigId": "Ab_9", "com.example.configId": "pay-config" },
  "integration": { "@type": "payment integration", "identifiers": { "@type": "EPI integration identifiers", "key": "…", "name": "Example Pay", "com.example.integrationId": "pay" }, "status": "Inactive", "baseUrl": "https://pay.example.com", "methods": [] },
  "node": { "@type": "company", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.companyId": "C-1" }, "name": "Nordic AB" },
  "schema": { "…": "…" },
  "configurationType": "configuration",
  "configuration": { "merchantId": "m-1", "apiKey": "********" },
  "configurationHash": "a9cTpffQtqjq_JaNamHsdjsJ5r1-xKTEMxbyckHYT3U"
}
```

**The sign-in methods.** `GET /v1/auth-providers~withAll` answers what the login screen offers ([Auth Providers](../reference/credentials.md#auth-providers)):

```json
[{ "@type": "local auth provider", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.providerId": "local" }, "active": true, "displayName": "CommerceOS Login", "rank": 1 }]
```

Every secret in these answers reads `********`.

---

## Step 3 — Read What a Secret Holds, Where the API Hands It Out

Two kinds of secret read in clear under `admin`, on the context route.

A panel's values:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/context/com.example.freight"
```
```json
{ "accountId": "A-1", "apiKey": "k-123", "defaultService": "express" }
```

An EPI configuration's values, at the id the integration knows it by:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/context/Ab_9/configuration"
```
```json
{ "merchantId": "m-1", "apiKey": "pk-456" }
```

These answers hold secrets. Keep them out of the repository, and out of a pipeline's log.

---

## Step 4 — List the Secrets the API Does Not Hand Out

Every other secret reads `********` at its own address where it is set, and `null` where it is not, under `admin` as under any scope:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/config/retail/password"
# → "********"
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/local-credentials/username=ada/password"
# → "********"
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/local-credentials/username=ada/passwordHash"
# → null
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/apikey-credentials/com.example.keyId=erp/apiKey"
# → "********"
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/oauth2-clients/clientID=erp-client/secret"
# → "********"
```

The masks of step 2 are the list of what to fetch elsewhere. Here it has four lines:

| Secret | Comes from |
|---|---|
| `password` of `/v1/config/retail` | The secret store |
| Ada's password | The operator of the old installation, as the stored text ([step 7](#step-7--users-and-their-passwords)) |
| `apiKey` of `com.example.keyId=erp` | The secret store, or the owner of the ERP integration |
| `secret` of the client `erp-client` | The same |

`passwordHash` reads `null` for credentials that have a password too: it is written, never read. Which members of which `/v1/config` document are secrets is in [Config Import/Export → Masked Secrets Handling](../features/config-import-export.md#masked-secrets-handling), and a webhook's in [Sync Webhooks](../reference/sync-webhooks.md#what-a-read-shows-of-a-secret).

---

## Step 5 — Read the Master Data

Master data is read by the pages that own each kind: [organization](examples/organization.md), [products](../reference/working-with/products.md), [prices](../reference/working-with/prices.md), [customers](../reference/working-with/customers.md). This guide carries what its settings and its user refer to: one company, one role, one user.

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/companies/com.example.companyId=C-1"
```
```json
{ "@type": "company", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.companyId": "C-1" }, "name": "Nordic AB" }
```

`~with(parent)` adds the company's parent, here the root organization. `GET /v1/user-roles/userRoleID=dispatcher~withAll` answers the role with its permissions, and a user reads with the role assignments under `~with(roleAssignments)`:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/users/com.example.userId=U-1~with(roleAssignments)"
```
```json
{
  "@type": "user",
  "identifiers": { "@type": "user identifiers", "key": "…", "userId": "U00047", "com.example.userId": "U-1" },
  "agent": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.personId": "P-1" }, "fullName": "Ada Berg", "givenName": "Ada", "familyName": "Berg" },
  "localCredentials": [{ "@type": "local credentials", "identifiers": { "@type": "local credentials identifiers", "key": "…", "username": "ada" }, "passwordResetRequired": false, "password": "********", "actions": { "@type": "local credentials actions" } }],
  "oauth2Clients": [{ "@type": "oauth2 client", "identifiers": { "@type": "oauth2 client identifiers", "key": "…", "clientID": "erp-client" }, "secret": "********", "redirectURIs": [], "accessTokenLifetimeSeconds": 0, "refreshTokenLifetimeSeconds": 0, "grants": ["client_credentials"], "isConfidential": true, "scopes": ["products:read"] }],
  "apikeyCredentials": [{ "@type": "apikey credentials", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.keyId": "erp" }, "apiKey": "********", "scopes": ["products:read", "stock:read"] }],
  "roleAssignments": [{ "@type": "user role assignment", "identifiers": { "@type": "common identifiers", "key": "…" },
    "node": { "@type": "company", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.companyId": "C-1" }, "name": "Nordic AB" },
    "role": { "@type": "user role", "identifiers": { "@type": "user role identifiers", "key": "…", "userRoleID": "dispatcher" }, "name": "Dispatcher" } }],
  "…": "…"
}
```

**The VAT reference pack is not data to carry.** Its classes, rules and rate defaults are filled in by the installation. What is carried is the list of areas the tenant has:

```bash
curl -X GET -u ":banana" "https://old.example.app.heads.com/api/v1/config/tax-reference"
```
```json
{ "@type": "tax reference state", "packVersion": 3, "installedVersion": 3,
  "installedAreas": ["vat-area-se", "vat-area-no", "vat-area-dk", "vat-area-fi", "vat-area-ax"], "availableAreas": [] }
```

---

## Step 6 — Apply in an Order That Works

From here every request goes to the new installation. What a body refers to exists before the body, or is made in the same request. An order that works:

1. the documents of `/v1/config`;
2. the sign-in methods;
3. companies and stores, then user roles, then users with their credentials and role assignments ([step 7](#step-7--users-and-their-passwords));
4. VAT areas, then the VAT rules of the tenant's own;
5. integrations, then EPI configurations;
6. panels and key-value stores, which refer to nothing and can go anywhere in the order.

**A body is written without the keys of the old installation.** Take `identifiers.key` out of every object and every reference of a body made from a read, and address by your own identifiers. A body that carries a key the new installation does not have is `400`, and nothing is made:

```json
{
  "@type": "failed indexing",
  "error": "Found no matching 'user role' using this index. Check identifiers.",
  "usedIndex": { "key": "7c1e5a90b3d24f6e8a0d2b4c6e8f1a35", "userRoleID": "dispatcher" },
  "suggestion": "Check 'usedIndex' above. Ensure that those are the correct identifiers and that an object of type 'user role' exists with those identifiers.",
  "indexerOwner": "user roles",
  "indexType": "'COS database key' or 'user role identifiers'"
}
```

Other members the installation gives are left out too: a user's `userId` (the new installation gave Ada `U00003`), and every member that reads `********`. The answer of the write that makes a user does not show the `userId`; a `GET` of the user does. A `userId` sent in the `PUT` at a user's address, as [step 7](#step-7--users-and-their-passwords) writes it, answers `200` and is not stored: the installation gives the next number of its own. A `PUT` or `POST` of an array at `/v1/users`, or a `POST` of one object, that makes a user stores the `userId` it names only when `userId` is the first identifier in `identifiers`, or the only one: `{"userId": "U09005", "com.example.userId": "U-F"}` stores `U09005`, and `{"com.example.userId": "U-B", "userId": "U09002"}` does not: the user gets the installation's next number. Name `userId` first. On a user that exists a `userId` in the body changes nothing.

### A `/v1/config` Document

A document the new installation never held is written with `PUT`. A `PATCH` answers `404` `The requested resource was not found.` there. The body is the read of step 2, mask and all:

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/config/retail" \
  -H "Content-Type: application/json" \
  -d '{"@type": "retail config", "username": "cos-integration", "password": "********", "importHostnameFilter": "retail01.example.com"}'
```

The answer is `200`, and it has no `password`:

```json
{ "@type": "retail config", "username": "cos-integration", "importHostnameFilter": "retail01.example.com" }
```

**The mask carried nothing, and the answer does not say so.** `GET /v1/config/retail/password` answers `null`. The password is written in [step 8](#step-8--write-the-secrets-the-api-did-not-hand-out).

### The Sign-In Methods

The new installation has no auth provider: `GET /v1/auth-providers` answers `[]`, and its login screen shows no user name and no password field. Write what step 2 read:

```bash
curl -X POST -u ":banana" "https://new.example.app.heads.com/api/v1/local-auth-providers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.providerId": "local"}, "active": true, "displayName": "CommerceOS Login", "rank": 1}]'
```

The answer is `200` with the provider, and the login screen has its form.

### The Company

The top company's `parent` is the root organization ([The Root Organization](examples/organization.md#the-root-organization)). The root is the installation's own and the new one has another key, so read it there:

```bash
curl -X GET -u ":banana" "https://new.example.app.heads.com/api/v1/root-organization/identifiers/key"
# → "2f9a6c4d8e1b47a3b5c7d9e0f1a2b3c4"

curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/companies/com.example.companyId=C-1" \
  -H "Content-Type: application/json" \
  -d '{"name": "Nordic AB", "parent": {"identifiers": {"key": "2f9a6c4d8e1b47a3b5c7d9e0f1a2b3c4"}}}'
```
```json
{
  "@type": "company",
  "identifiers": { "@type": "common identifiers", "key": "…", "com.example.companyId": "C-1" },
  "name": "Nordic AB",
  "parent": { "@type": "agent", "identifiers": { "@type": "common identifiers", "key": "2f9a6c4d8e1b47a3b5c7d9e0f1a2b3c4" }, "name": "System" }
}
```

The body of the old read, sent as it is, names the old root by its key and is `400` `failed indexing` with `Found no matching 'agent' using this index. Check identifiers.`

### The Role

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/user-roles" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"userRoleID": "dispatcher"}, "name": "Dispatcher",
        "permissions": [{"identifiers": {"permissionName": "cos.login.backoffice"}}]}]'
```

The answer is `200` with the role and its permission. The permission was on the new installation already; one of your own is written to `/v1/user-permissions` first ([Provisioning Users → Permissions](provisioning-users.md#step-4--permissions)).

### The VAT Areas

An area of the pack is added by its id under `com.heads.cid`, and by nothing else:

```bash
curl -X POST -u ":banana" "https://new.example.app.heads.com/api/v1/vat-areas" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.heads.cid": "vat-area-se"}}, {"identifiers": {"com.heads.cid": "vat-area-no"}},
       {"identifiers": {"com.heads.cid": "vat-area-dk"}}, {"identifiers": {"com.heads.cid": "vat-area-fi"}},
       {"identifiers": {"com.heads.cid": "vat-area-ax"}}]'
```

The answer is `200` with the five areas, each with its name and country:

```json
[
  { "@type": "VAT area", "identifiers": { "@type": "common identifiers", "key": "…", "com.heads.cid": "vat-area-se" }, "name": "Sverige",
    "taxingCountry": { "@type": "country", "identifiers": { "@type": "country identifiers", "key": "…", "countryCode": "SE" }, "name": "Sweden" } },
  "…"
]
```

`GET /v1/config/tax-reference` then reads as on the old installation, and the classes and rules are there: `GET /v1/vat-rules~where(vatArea/identifiers/com.heads.cid=vat-area-se)~count` answers `15`. An id posted a second time answers `200` with the same area. See [VAT Areas and the Reference Pack](../reference/working-with/vat.md#vat-areas-and-the-reference-pack).

### The Integration and Its EPI Configuration

The integration first. This guide does not install it: an install calls the integration's own server ([Build a Payment Integration](examples/payment-epi.md)).

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/payment-integrations" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"name": "Example Pay", "com.example.integrationId": "pay"}, "baseUrl": "https://pay.example.com"}]'
```

The answer is `200` with the integration, `"status": "Inactive"`.

Then the configuration. **It is written with the `contextConfigId` it had**, and with the values of step 3 in clear:

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/epi-configurations" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"contextConfigId": "Ab_9", "com.example.configId": "pay-config"},
    "integration": {"identifiers": {"com.example.integrationId": "pay"}},
    "node": {"identifiers": {"com.example.companyId": "C-1"}},
    "configuration": {"merchantId": "m-1", "apiKey": "pk-456"}
  }]'
```

The answer is `200` with the configuration, its secret masked. The id was kept:

```bash
curl -X GET -u ":banana" "https://new.example.app.heads.com/api/v1/epi-configurations/com.example.configId=pay-config/identifiers"
```
```json
{ "@type": "EPI configuration identifiers", "key": "…", "contextConfigId": "Ab_9", "com.example.configId": "pay-config" }
```

So the integration reads its configuration at the address it knows, `GET /v1/context/Ab_9/configuration`, which answers `{"merchantId": "m-1", "apiKey": "pk-456"}` on the new installation as on the old. A configuration written without `contextConfigId` is given one by the installation.

### The Panel and the Store

A panel is written whole: title, schema, `configurationType` and the values. **The values are those of step 3, not those of step 2.** The read of step 2 has the mask where the secret is, and `apiKey` is a required member, so that body is `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Missing required config panel member 'apiKey'"
}
```

Where the secret is optional (`secret?`) the same body answers `200` and the panel has no secret. With the values in clear:

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/config-panels/com.example.freight" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"name": "com.example.freight"},
    "title": {"en-US": "Freight"},
    "schema": {
      "freight configuration": {
        "description": "The settings of the freight integration.",
        "members": {
          "accountId": {"type": "string", "description": "The account at the carrier."},
          "apiKey": {"type": "secret", "description": "The key the integration sends to the carrier.", "requiredOnCreate": true},
          "defaultService": {"type": "'\''standard'\'' or '\''express'\''", "description": "The service booked when the order names none."}
        }
      }
    },
    "configurationType": "freight configuration",
    "configuration": {"accountId": "A-1", "apiKey": "k-123", "defaultService": "express"}
  }'
```

The answer is `200`. The hash is the one the old installation read in step 2:

```json
{
  "@type": "config panel",
  "identifiers": { "@type": "config panel identifiers", "key": "…", "name": "com.example.freight" },
  "configuration": { "accountId": "A-1", "apiKey": "********", "defaultService": "express" },
  "configurationHash": "NbL_RExcqI2Einf9PItoRlR5Qjaz-SeLHLl6_Yv2-W4"
}
```

The store is made with its keys in one request:

```bash
curl -X POST -u ":banana" "https://new.example.app.heads.com/api/v1/key-value-stores" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"name": "com.example.freight-state"},
        "@if": "!$this",
        "@value": {"cursor": {"since": "2026-12-01T00:00:00Z"}, "rollout": "all"}}]'
```

The answer is `200` with the store, and `GET …/key-value-stores/com.example.freight-state/keys` answers `["cursor", "rollout"]`.

`"@if": "!$this"` holds only while the new installation has no such store, and it is what makes the request safe to send again. Without it every key in the body is written on every run: a `cursor` the integration has moved on since is set back to the value of the file, with `200`. Keys the body does not name are left alone either way.

---

## Step 7 — Users and Their Passwords

A user is written with its person and its credentials in one body. The password comes in one of three ways, by what you have:

- **The stored text.** The operator of the old installation supplies the password in its stored form, one text that begins `scrypt-16384-8-1-64:`. `passwordHash` writes it, and the user signs in with the password they had.
- **Nothing.** Make the credentials without a password and send an invitation ([Provisioning Users](provisioning-users.md#invite-a-user-and-let-them-choose-a-password)).
- **A temporary password** with `"passwordResetRequired": true`. The user is sent to the password reset page at the first login and needs a reset link or a reset code there ([Provisioning Users](provisioning-users.md#let-the-user-choose-a-new-password)).

An API key and a client's secret are written as the values they are. If you do not have them, write new ones and hand them out.

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/users/com.example.userId=U-1" \
  -H "Content-Type: application/json" \
  -d '{
    "agent": {"@type": "person", "identifiers": {"com.example.personId": "P-1"}, "givenName": "Ada", "familyName": "Berg"},
    "localCredentials": [{
      "identifiers": {"username": "ada"},
      "passwordHash": "scrypt-16384-8-1-64:000102030405060708090a0b0c0d0e0f:d7590aca2c9801cf06eeba772a69dc31ce3862591d96522ac4e6bba6ad1f31a52d6f736f2b85adaa6262335eb112e56f014f417a37d74be0def7669b2c51c29e"
    }],
    "apikeyCredentials": [{"identifiers": {"com.example.keyId": "erp"}, "apiKey": "erp-key-91c4", "scopes": ["products:read", "stock:read"]}],
    "oauth2Clients": [{"identifiers": {"clientID": "erp-client"}, "secret": "erp-client-secret-3e7",
                       "grants": ["client_credentials"], "isConfidential": true, "scopes": ["products:read"]}]
  }'
```

The answer is `200` with the user. The three secrets read `********`, and nothing in the answer holds the text:

```json
{
  "@type": "user",
  "identifiers": { "@type": "user identifiers", "key": "…", "com.example.userId": "U-1" },
  "agent": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.personId": "P-1" }, "fullName": "Ada Berg", "givenName": "Ada", "familyName": "Berg" },
  "localCredentials": [{ "@type": "local credentials", "identifiers": { "@type": "local credentials identifiers", "key": "…", "username": "ada" }, "passwordResetRequired": false, "password": "********", "actions": { "@type": "local credentials actions" } }],
  "oauth2Clients": [{ "@type": "oauth2 client", "identifiers": { "@type": "oauth2 client identifiers", "key": "…", "clientID": "erp-client" }, "secret": "********", "redirectURIs": [], "accessTokenLifetimeSeconds": 0, "refreshTokenLifetimeSeconds": 0, "grants": ["client_credentials"], "isConfidential": true, "scopes": ["products:read"] }],
  "apikeyCredentials": [{ "@type": "apikey credentials", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.keyId": "erp" }, "apiKey": "********", "scopes": ["products:read", "stock:read"] }],
  "…": "…"
}
```

The text of the example is the stored form of the password `correct horse battery staple`. Ada signs in on the new installation's login screen with it, and another password is refused there. The moved API key answers `GET /v1/scopes` with `["products:read", "stock:read"]`.

The moved client asks the new installation for a token with the secret it had. On a new installation whose OAuth2 server is set up:

```bash
curl -X POST "https://new.example.app.heads.com/oauth2/v1/token" \
  -u "erp-client:erp-client-secret-3e7" \
  -d "grant_type=client_credentials"
```
```json
{ "token_type": "Bearer", "expires_in": 3599, "access_token": "eyJ…", "scope": "products:read" }
```

That token answers `GET /v1/scopes` with `["products:read"]`. Before the user is written the same request answers `401` `invalid_client`, and a token the old installation issued to the client answers `401` on the new one. The new installation of this guide has no OAuth2 server set up (`GET /v1/config/oauth2` answers `null`), and while the server is off the token request answers `404` `not_found`: set the server up first ([OAuth2 → Setting the Server Up](../reference/oauth2.md#setting-the-server-up)).

Sent again, the request answers `200` and the user has one of each credential as before. The stored text written a second time changes nothing.

**The role assignments go in a request of their own, at the list's address.** A `PUT` there replaces the list, so it can be sent on every run:

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/users/com.example.userId=U-1/roleAssignments" \
  -H "Content-Type: application/json" \
  -d '[{"role": {"identifiers": {"userRoleID": "dispatcher"}}, "node": {"identifiers": {"com.example.companyId": "C-1"}}}]'
```
```json
[{
  "@type": "user role assignment",
  "identifiers": { "@type": "common identifiers", "key": "…" },
  "node": { "@type": "company", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.companyId": "C-1" }, "name": "Nordic AB" },
  "role": { "@type": "user role", "identifiers": { "@type": "user role identifiers", "key": "…", "userRoleID": "dispatcher" }, "name": "Dispatcher" }
}]
```

Inside the user's body the same assignment is added each time the body is sent: after two sends `…/roleAssignments~count` answers `2`. An assignment that carries an identifier of its own is written once however often the body is sent.

**Two refusals meet this step, and neither leaves half a user.** A stored text that was cut or changed on the way:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "passwordHash takes scrypt-16384-8-1-64, a salt of 32 hex digits and a hash of 128, with a colon between each."
}
```

An API key whose value another key of the new installation holds, the key you run the move with among them:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Another API key already holds this value."
}
```

After either, the user reads `null`: nothing of the request was stored. What a stored password does to credentials that exist is in [Provisioning Users → A User Made with a Stored Password](provisioning-users.md#a-user-made-with-a-stored-password).

---

## Step 8 — Write the Secrets the API Did Not Hand Out

Each secret of step 4 that was not written with its record is written from the secret store, at its member's own path:

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/config/retail/password" \
  -H "Content-Type: application/json" \
  -d '"<the password from the secret store>"'
```

The answer is `200` with the mask:

```json
"********"
```

`GET /v1/config/retail` then reads `"password": "********"` beside the user name and the host.

---

## Step 9 — Assert the Result

`PUT /v1/assert` says what the new installation holds. One file, an array with one object for each part of the move:

```json
[
  {
    "api/v1/context/com.heads.i18n~entries~any": {"description": "countries: at least one is set", "is": true},
    "api/v1/context/com.heads.i18n": {"description": "countries and languages", "is": {"se": {"sv": true}, "fi": {"fi": true, "sv": true}}},
    "api/v1/config/tax-reference/installedAreas": {"description": "VAT pack: the areas", "is": ["vat-area-se", "vat-area-no", "vat-area-dk", "vat-area-fi", "vat-area-ax"]}
  },
  {
    "api/v1/config/retail": {"description": "Heads Retail: the settings", "is": {"username": "cos-integration", "importHostnameFilter": "retail01.example.com"}},
    "api/v1/config/retail/password": {"description": "Heads Retail: the password is set", "is not": null}
  },
  {
    "api/v1/context/com.example.freight": {"description": "freight panel: every value, the key in clear", "is": {"accountId": "A-1", "apiKey": "k-123", "defaultService": "express"}},
    "api/v1/config-panels/com.example.freight/configurationHash": {"description": "freight panel: the hash the old installation read", "is": "NbL_RExcqI2Einf9PItoRlR5Qjaz-SeLHLl6_Yv2-W4"},
    "api/v1/key-value-stores/com.example.freight-state/keys": {"description": "freight state: the keys", "is": ["cursor", "rollout"]},
    "api/v1/key-value-stores/com.example.freight-state/cursor": {"description": "freight state: the cursor", "is": {"since": "2026-12-01T00:00:00Z"}},
    "api/v1/key-value-stores/com.example.freight-state/rollout": {"description": "freight state: the rollout", "is": "all"}
  },
  {
    "api/v1/epi-configurations/com.example.configId=pay-config/identifiers/contextConfigId": {"description": "payment configuration: the id the integration knows", "is": "Ab_9"},
    "api/v1/context/Ab_9/configuration": {"description": "payment configuration: every value, the key in clear", "is": {"merchantId": "m-1", "apiKey": "pk-456"}}
  },
  {
    "api/v1/user-roles/userRoleID=dispatcher/name": {"description": "the role", "is": "Dispatcher"},
    "api/v1/users/com.example.userId=U-1/roleAssignments~count": {"description": "Ada: one role assignment", "is": 1},
    "api/v1/local-credentials/username=ada/password": {"description": "Ada: a password is stored", "is not": null},
    "api/v1/apikey-credentials/com.example.keyId=erp/apiKey": {"description": "the ERP key is set", "is not": null},
    "api/v1/apikey-credentials/com.example.keyId=erp/scopes": {"description": "the ERP key's scopes", "is": ["products:read", "stock:read"]},
    "api/v1/oauth2-clients/clientID=erp-client/secret": {"description": "the ERP client's secret is set", "is not": null}
  }
]
```

A secret is asserted in the way it reads:

- **By its value where it reads in clear.** The two paths under `api/v1/context/` are read under `admin`, which the new key holds, so the panel's `apiKey` and the EPI configuration's are compared with `k-123` and `pk-456`.
- **By its panel's hash**, for a pipeline that must not hold the value. `configurationHash` reads under `config`, changes with every value of the panel, the secret included, and read the same on both installations. It also covers the panel's name and its schema: two panels with the same values and another name read two hashes, and a schema that differs in one description reads another hash. The hashes are equal only when the panel was written to the new installation with the name and the schema it had, as step 6 does. Where the schema was changed on the way, compare the values in clear.
- **With `"is not": null` where it reads masked.** It says that a value is stored, not which. That is all the API says of a `/v1/config` secret, an API key, a client's secret and a password. A password reads `********` where one is stored and `null` where none is.

This file holds two secrets. Keep it where the answers of step 3 are kept, or assert the panel by its hash alone.

```bash
curl -X PUT -u ":banana" "https://new.example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d @assert.json
```

Every assertion holds, and the answer is `200`:

```json
null
```

**Before step 8 the same request answers `409`**, and names what is missing:

```json
{
  "@type": "failed assertion",
  "error": "One or more assertions failed.",
  "details": "1 of 18 assertions failed.",
  "failures": [
    {},
    {
      "api/v1/config/retail/password": {
        "description": "Heads Retail: the password is set",
        "was": null,
        "expected": { "is not": null },
        "type": "secret?"
      }
    },
    {},
    {},
    {}
  ]
}
```

**The file can be proved on the old installation first.** The assert writes nothing, and sent there under the old key the same body answers `409` with `2 of 18 assertions failed.`: the two paths of `com.heads.i18n`, each with `"message": "The path could not be read."` and the `404` of step 1 in `error`. Every other assertion holds on both installations. The failure document is described in [Assert → The Failure Document](../reference/assert.md#the-failure-document), and what a secret compares as in [Assert → Asserting a Secret](../reference/assert.md#asserting-a-secret).

---

## What Is Not Carried

- **A stored password, by the API alone.** Without the operator's text the user chooses a new password.
- **The secrets of `/v1/config`, of webhooks and of credentials**, unless you hold their values.
- **Sync webhooks, their mapped types and their OAuth2 clients**, by the steps of this guide. Copy each as [Copying a webhook without its secrets](../reference/sync-webhooks.md#copying-a-webhook-without-its-secrets) says.
- **Keys.** Every object has a new `identifiers.key`, and the root organization is another object. Address by your own identifiers.
- **Numbers the installation gives**, a user's `userId` among them.
- **Sessions, and the tokens the old installation issued.** Every user signs in again, and every client asks the new installation for a token once its OAuth2 server is set up.
- **Invitation and reset links and codes not yet used.** Issue new ones on the new installation.
- **What the installation fills in itself**: the VAT pack's classes, rules and rate defaults.
- **Transactional data**: orders, receipts, stock, cash register reports, the audit log. This guide does not move them.

---

## What This Leaves on the Two Installations

**On the old installation: nothing.** Every request there was a `GET`, or the `PUT /v1/assert` of step 9, which writes nothing.

**On the new installation:**

| What | Written in |
|---|---|
| The values of `com.heads.i18n`: Sweden with Swedish, Finland with Finnish and Swedish | Step 1 |
| The document `/v1/config/retail` with `username`, `importHostnameFilter` and `password`. A document written once cannot be removed, only emptied member by member ([Configuration as Files](configuration-as-files.md#what-this-leaves-on-the-tenant)) | Steps 6 and 8 |
| The local auth provider `com.example.providerId=local` | Step 6 |
| The company `com.example.companyId=C-1` below the root organization | Step 6 |
| The role `dispatcher` | Step 6 |
| The five areas of the VAT reference pack, with the classes, rules and rate defaults the installation filled in | Step 6 |
| The payment integration Example Pay, not installed, and its EPI configuration `Ab_9` with two values | Step 6 |
| The config panel `com.example.freight` with its schema, two values and its secret | Step 6 |
| The key-value store `com.example.freight-state` with the keys `cursor` and `rollout` | Step 6 |
| The user `com.example.userId=U-1` with the person `com.example.personId=P-1`, the local credentials `ada`, the API key `com.example.keyId=erp`, the OAuth2 client `erp-client` and one role assignment | Step 7 |
| Two sign-in attempts of `ada` in `/v1/authn-attempts`, if you tried the password on the login screen | Step 7 |

The assert of step 9 leaves nothing.

---

## What Can Go Wrong

| Status | Message | Cause |
|---|---|---|
| `404` | `No config panel is named com.heads.i18n` | The installation has no countries and languages panel. There is nothing to read there, or to write |
| `404` | `The requested resource was not found.`, on `GET /v1/companies/<id>` | The old key lacks `supply-chains:write` |
| `404` | `The requested resource was not found.`, on a `PATCH` of a `/v1/config` document | The document was never written on this installation. The first write is a `PUT` |
| `200` | A `/v1/config` document without its secret | The body carried `********`. The mask stores nothing where no secret is held: write the value (step 8) |
| `400` | `failed indexing`, `Found no matching '<type>' using this index. Check identifiers.` | The body carries an `identifiers.key` of the old installation, on the object or on a reference. Take the keys out |
| `400` | `Missing required config panel member '<member>'` | A panel was written with the mask where a required secret is. Write the values read at `/v1/context/<panel>` |
| `400` | `passwordHash takes scrypt-16384-8-1-64, a salt of 32 hex digits and a hash of 128, with a colon between each.` | The stored text was cut or changed on the way. Neither the user nor the credentials are made |
| `409` | `Another API key already holds this value.` | An `apiKey` whose value another key of the new installation holds. Nothing of the request is stored |
| `200` | `…/roleAssignments~count` one higher after each run | The role assignments were sent inside the user's body. Write them at `…/roleAssignments` |
| `409` | `failed assertion`, an entry with `"was": null` and `"type": "secret?"` | A secret did not arrive. Write it from the secret store |
| `409` | `failed assertion`, an entry with `"was": "********"` and `"type": "secret?"` | A secret was asserted by its value where it reads masked. Assert `"is not": null` |

---

## Related

- [Assert](../reference/assert.md) — the expectations, the failure document, asserting a secret
- [Working with the Configuration Store → What reads in clear, and what does not](../reference/working-with/configuration-store.md#what-reads-in-clear-and-what-does-not) — every kind of secret and how it is carried
- [Credentials → A Stored Password: `passwordHash`](../reference/credentials.md#a-stored-password-passwordhash) — the form of the text, its rules and its refusals
- [Provisioning Users](provisioning-users.md) — people, users, credentials, roles and assignments, and inviting a user
- [Configuration examples](examples/configuration.md#config-api-system-settings) — the documents of `/v1/config`, panels, stores, EPI configurations
- [Configuration as Files](configuration-as-files.md) — keeping the moved configuration in a repository afterwards
- [Config Import/Export](../features/config-import-export.md) — the back office's tool for the same settings, and what it leaves out
- [Working with VAT → VAT Areas and the Reference Pack](../reference/working-with/vat.md#vat-areas-and-the-reference-pack) — the pack and its ids
