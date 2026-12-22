# Credentials

A **credential** is one way for a [user](users.md) to prove who they are. A user can hold any number of them, of any mix of types — the same account might sign in to the back office with an email and password, unlock a POS terminal with a PIN, and drive an integration with an API key.

There are nine credential types. They differ in what identifies the record and what secret (if any) the API stores.

> **Every write here needs the `admin` scope.** `users:read` grants read-only access to local, retail and Entra ID credentials and nothing else. `admin:read` reads all eight credential collections and OAuth2 clients, secrets masked, and cannot write either; see [The two restricted twins](#the-two-restricted-twins-integrationsread-and-adminread). Both scopes also reach every config panel and key-value store under `/v1/context` — `admin` in clear, `admin:read` masked; see [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes). There is no `users:write`. See [Users → Scopes](users.md#scopes).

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
| `null`, or an empty text | The secret is cleared, and the member is left out of the next read |
| `PUT` of `null`, or `DELETE`, at the member's own path | The secret is cleared |

A value that is no text is `400` `failed coercion`, with `"targetType": "secret"` and `"message": "The input value was not a valid secret"` in its `failedCoercions` entry.

**Which members are secrets.** The members above are typed `secret`. `GET <member>~metadata` says so, and so does the OpenAPI document:

```bash
GET /v1/apikey-credentials/com.example.keyId=erp-integration/apiKey~metadata
# → 200  { "type": "secret?", "description": "The API key used with these credentials" }
```

The member's own path reads `"********"` where the secret is set and `null` where it is not. A failed assertion of [`PUT /v1/assert`](assert.md#asserting-a-secret) names the type too, so a tool can tell which member of a failed comparison was a secret.

**Where a secret reads in clear.** No read returns a credential's secret. Two kinds of configuration secret do read in clear, to the integration they are kept for: the values of a config panel at `/v1/context/<panel>` under the panel's own scope or `admin`, and the values of an EPI configuration at `/v1/context/<contextConfigId>` for the integration that owns it or `admin`. `admin:read` reads the mask there. See [Working with the Configuration Store → Secrets](working-with/configuration-store.md#secrets).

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

A credential created through the root collection is not attached to any user, and an unattached credential cannot sign anyone in. Create through the user's sub-collection unless you have a reason not to.

---

## The nine types

| Sub-collection on a user | Root collection | Identified by | Other writable members |
|---|---|---|---|
| `localCredentials` | `/v1/local-credentials` | `email` and/or `username` | `password` |
| `retailCredentials` | `/v1/retail-credentials` | `username` | *none* |
| `pinCredentials` | `/v1/pin-credentials` | *your own identifiers only* | `pin`, `userPrefix` |
| `scanTokenCredentials` | `/v1/scan-token-credentials` | *your own identifiers only* | `token` |
| `apikeyCredentials` | `/v1/apikey-credentials` | *your own identifiers only* | `apiKey`, `scopes`, `node` |
| `bankIDCredentials` | `/v1/bankid-credentials` | `personalNumber` | *none* |
| `mobileCredentials` | `/v1/mobile-credentials` | `phoneNumber` | *none* |
| `entraIdCredentials` | `/v1/entraid-credentials` | `subject`, `objectId` | `email`, `tenantId`, `issuer` |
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

---

### Retail credentials

**Retail credentials carry no password.** The type has identifiers and nothing else. The record exists to *identify* a user to Heads Retail, which holds the secret and performs the authentication — so there is no password member to set, by design.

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
  "apiKey": "generate-a-long-random-value-here",
  "scopes": ["products:read", "products:write", "stock:read"],
  "node": { "@type": "store", "identifiers": { "com.example.storeId": "S-1" } }
}]
```

| Member | Notes |
|---|---|
| `apiKey` | The key value itself. **You supply it** — the API does not generate one. Write-only; no read ever returns it |
| `scopes` | The fine-grained scopes this key may use. An empty list means the key cannot authenticate at all |
| `node` | The organizational node the key acts within. Optional. It also decides where new products land: a product created without an `assortmentOwners` array goes into the assortment of the owner of this node, and a key without a node puts it in none. See [The default owner on create](working-with/assortments.md#the-default-owner-on-create) |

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
| Write | `geo:write`, `supply-chains:write`, `products:write`, `prices:write`, `discounts.system:write`, `discounts.manual:write`, `surcharges:write`, `pos:write`, `pos.carts:write`, `pos.supervisor:write`, `retail:write`, `receipts:write`, `pos-slips:write`, `logistics:write`, `payment-records:write`, `shipment-records:write`, `trade-records:write`, `orders.sales:write`, `orders.payments:write`, `labels:write`, `stock:write`, `periods:write`, `media:write`, `wallet:write`, `links:write`, `deliveries:write`, `returns:write` |
| Other | `me`, `advanced`, `config`, `integrations`, `admin`; `<name>:read` and `<name>:write` for one config panel or key-value store by name |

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

Every `:write` scope has a `:read` twin that exposes the same collections read-only.

| Write scope | Read twin | |
|---|---|---|
| `geo:write` | `geo:read` | references only, see [Listing and resolving](#a-read-scope-on-the-org-or-geo-side-resolves-it-does-not-list) |
| `supply-chains:write` | `supply-chains:read` | agents, people, companies, stores and systems as references only |
| `products:write` | `products:read` | |
| `prices:write` | `prices:read` | `prices.sales:read` is the narrower choice; `prices.purchase:read` is the buyer-side counterpart |
| `discounts.system:write` | `discounts.system:read` | |
| `discounts.manual:write` | `discounts.manual:read` | |
| `surcharges:write` | `surcharges:read` | |
| `pos:write` | `pos:read` | |
| `pos.carts:write` | `pos.carts:read` | `pos.carts:write` carries the read side itself |
| `retail:write` | `retail:read` | |
| `receipts:write` | `retail:read` | receipts are read under `retail:read` |
| `pos-slips:write` | `retail:read` | |
| `trade-records:write` | `trade-records:read` | |
| `payment-records:write` | `payment-records:read` | |
| `shipment-records:write` | `shipment-records:read` | |
| `logistics:write` | `logistics:read` | |
| `orders.sales:write` | `orders.sales:read` | |
| `orders.payments:write` | `orders.payments:read` | |
| `stock:write` | `stock:read` | |
| `periods:write` | `periods:read` | |
| `labels:write` | `labels:read` | |
| `media:write` | `media:read` | |
| `wallet:write` | `wallet:read` | see [Gift Cards & Vouchers → Before You Start](../guide/examples/wallets.md#before-you-start) |
| `links:write` | `links:read` | |
| `enrollment:write` | `enrollment:read` | "Read access to device enrollment token metadata. Secrets are never returned." |
| `<name>:write` | `<name>:read` | one config panel or key-value store under `/v1/context`; see [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes) |
| `integrations` | `integrations:read` | restricted: see [below](#the-two-restricted-twins-integrationsread-and-adminread) |
| `admin` | `admin:read` | restricted: see [below](#the-two-restricted-twins-integrationsread-and-adminread) |

`me`, `advanced`, `config` and `pos.supervisor:write` have no read variant. `org:read`, `suppliers:read`, `customers:read`, `users:read` and `payment-means:read` are read-only families with no write scope of their own. `deliveries:*` and `returns:*` are pairs too; they are covered in [Working with Purchasing → Scopes](working-with/purchasing.md#scopes).

One thing a read twin never gets is the member of a write scope that is not a collection: `/v1/stock-reset` under `stock:write`. The [`~renderTemplate`](operators-catalog.md#rendertemplateparameters) operator is under `pos:read` and `pos:write` alike, as `templates` is. The object it renders must be within the caller's scopes too: `retail:read` with `pos:read` renders a receipt, and `retail:read` alone answers `404`.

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

Under `retail:read` or `retail:write` a receipt row asked for `orderItems` answers the order rows when the caller also holds `orders.sales:read`, and `[]` without it. Not read under a read scope: every `actions` member, the `configuration` of an EPI configuration and of its assignment, the `data` of a file and of an image, and the `code` of a wallet.

##### What each read twin opens

Each opens the collections below at their usual paths. The `find` methods work as under the write scope: `POST /v1/trade-orders/@find` and `POST /v1/payment-orders/@find` answer under the read twin.

| Scope | Collections |
|---|---|
| `orders.sales:read` | `trade-orders`, `trade-order-items` |
| `orders.payments:read` | `payment-orders` |
| `discounts.system:read` | `discount-rules`, `discount-phases`, `discount-reasons`, `discount-coupons`, `discount-rule-effects`, `percentage-discount-rule-effects`, `fixed-reduction-discount-rule-effects`, `fixed-price-rule-effects`, `package-discount-rule-effects` |
| `discounts.manual:read` | `manual-discounts`, `percentage-manual-discounts`, `fixed-reduction-manual-discounts`, `fixed-price-manual-discounts`, `discount-reasons` |
| `periods:read` | `periods`, `seasons`, `campaigns` |
| `payment-records:read` | `payment-records` |
| `shipment-records:read` | `shipment-records` |
| `links:read` | `shortened-links` |
| `pos.carts:read` | No collection of its own. It opens the `session`, `cart`, `parkedCarts` and `resumableCarts` members of `pos-terminals`, read-only, and gives a key without a `pos:*` scope a read-only `pos-terminals`. Unlike the others in this table, `read:api` carries it |
| `prices.purchase:read` | `prices`, limited to the price rules that name the key's organization, or one above it, among the `buyers`. It is the buyer-side counterpart of `prices.sales:read`. A key without a `node` lists none |
| `integrations:read` | `payment-integrations`, `shipment-integrations`, `wallet-integrations`, `native-wallet-integrations`, `loyalty-integrations`, `epi-integrations`, `epi-configurations`, `wallet-providers` |
| `enrollment:read` | `enrollment-tokens`, each with the `orgNode` it belongs to, without the secret |
| `admin:read` | `users`, `systems`, `oauth2-clients`, `local-credentials`, `retail-credentials`, `mobile-credentials`, `bankid-credentials`, `entraid-credentials`, `pin-credentials`, `scan-token-credentials`, `apikey-credentials`; and every config panel and key-value store under `/v1/context`, secrets masked (`/v1/config-panels` and `/v1/key-value-stores` stay `404`) |

In the back office's scope picker and in the OpenAPI scopes table each scope in this table carries the name of its write twin (Sales Orders, Payment Orders, System Discounts, Manual Discounts, Trade Periods, Payment Records, Shipment Records, Links, Integrations, Administration). `prices.purchase:read` is Purchase Pricing.

##### What the broad read scopes cover

| Scope | Collections |
|---|---|
| `stock:read` | `stock-places`, `stock-transactions`, `stock-adjustments`, `stock-adjustment-items`, `stock-adjustment-reasons`, `stocks`, `stock-placement-rules`, `stock-entries`, `stock-counts`, `stock-count-items`, `stock-count-observations`, `stock-count-records`, `stock-count-record-items`, `stock-transfers`, `stock-transfer-items`, `stock-transfer-records`, `stock-transfer-record-items` |
| `logistics:read` | `picking-orders`, `picking-order-items`, `picking-records`, `shipment-orders`, `shipment-order-items`, `supply-routes`, `delivery-terms`, `incoterm-delivery-terms` and the eleven Incoterm code collections from `exw-delivery-terms` to `ddp-delivery-terms` |
| `products:read` | the catalogue, `product-package-classes`, `age-restrictions`, `age-restriction-overrides`, `hazard-classes`, `dangerous-goods`, `commodity-codes`, `hs-codes`, `cn-codes`, `taric-codes`, `hts-codes`, `brands`, `batches`, `gs1-series` |
| `pos:read` | terminals, profiles, functions, devices, `pos-tiles`, `pos-tile-sets`, `pos-function-tiles`, `pos-product-tiles`, `templates`, `printers` and the printer type collections (`esc-pos-usb-printers`, `serial-printers`, `verifone-psdk-printers`, …), `barcode-scanners` and its five subtypes (`serial-`, `hid-`, `camera-`, `zebra-`, `dummy-barcode-scanners`), `payment-terminals` and `serial-payment-terminals`, `currency-denominations`, and the `~renderTemplate` operator. Each read twin declares the members its writable resource declares |
| `customers:read` | customers, and `customer-groups`: the groups of the key's own organization |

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
- **`read:api` does not carry them.** Of the scopes in the table above it expands to `pos.carts:read` alone. `write:api` expands to every scope.
- **Scopes only add.** A read scope next to a write scope never narrows what the key can write: `supply-chains:write` with `logistics:read` still creates delivery terms. Where two read scopes carry the same collection at different widths the broader listing wins: `prices:read` with `prices.purchase:read` lists every price rule, `prices.sales:read` with `prices.purchase:read` lists the organization's sales and purchase prices together, and `customers:read` with `supply-chains:read` lists every customer group.
- **Registering a dynamic property still needs the `:write` scope.** Under any read twin it is the silent `200` of [gotcha 43](common-gotchas.md#43-registering-a-dynamic-property-under-a-read-scope-is-a-silent-200).

#### The two restricted twins: `integrations:read` and `admin:read`

**`integrations:read`** lists the eight integration collections. An integration reads its `identifiers`, `status`, `baseUrl`, `configurations`, `users`, and `methods`, `providers` or `assignedTerminals` where the type has them.

- **Configuration bodies are withheld.** The `configuration` member is absent on `/v1/epi-configurations/{id}` and on each entry of an integration's `configurations`. A key with `integrations` still reads them.
- **`configurationHash` is served**, so a poller can tell that a configuration changed. It is outside the default projection: ask for it with `~with(configurationHash)`.
- The action members `install`, `uninstall`, `test` and `configure` are absent, and writes change nothing: a `PATCH` with a new `baseUrl` and `"uninstall": true` answers `200` and the integration reads as before.
- Wallet providers read in full, `codePrefix` included.

```bash
GET /v1/epi-configurations~take(1)~with(configurationHash)
# integrations:read  → integration, node, configurationHash
# integrations       → the same plus configuration
```

**`admin:read`** lists users, systems, OAuth2 clients and all eight credential collections, and reads every config panel and key-value store under `/v1/context`. Its description: "Read access to users, systems, OAuth2 clients, credential sets, and every config panel and key-value store under /v1/context; secrets stay masked (restricted)." Its write twin's: "Administrative access to system management, and read and write access to every config panel and key-value store under /v1/context, secrets in clear; creating or deleting a panel or store needs config (restricted)."

- **Secrets are masked**, as on every read: an OAuth2 client's `secret` and an API key's `apiKey` read `"********"`, and so do `password`, `pin` and `token`.
- **`/v1/context` reads masked.** `GET /v1/context/<panel>` answers the panel's values with every `secret` member as `********`, `GET /v1/context/kv/<store>/<key>` the stored value; a write on either is `403` read-only. The administrator's routes `/v1/config-panels` and `/v1/key-value-stores` stay `404` — they belong to `config`. `admin` reads the same in clear and writes. See [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes).
- `scopes`, `grants`, `redirectURIs`, the lifetimes and `isConfidential` read normally, so an audit can list what every key and client may do.
- **Not opened:** roles, permissions, role assignments, their device-side mirrors, auth providers and `/v1/admin`. `GET /v1/user-roles`, `/v1/user-permissions`, `/v1/user-role-assignments`, `/v1/device-roles`, `/v1/device-permissions`, `/v1/device-role-assignments`, `/v1/auth-providers` and `/v1/admin` are a `404` under it, and so are `/v1/agents` and `/v1/people`.
- Writes change nothing: a `PATCH` of `scopes` on another key answers `200` with the credential echoed and the key's scopes are as they were; a `DELETE` answers `deletedCount: 0`.
- `users:read` remains the narrower choice: users plus local, retail and Entra ID credentials. `admin:read` adds systems, OAuth2 clients and the other five credential collections.
- It is not part of `read:api`. Like `admin`, it is excluded from the published OpenAPI schema, so `/api-docs` does not describe the collections that only it reaches.

```bash
GET /v1/apikey-credentials~take(1)~just(identifiers,apiKey,scopes)
→ [{"identifiers": {…}, "apiKey": "********", "scopes": ["read:api", "write:api"]}]
```

#### A read scope on the org or geo side resolves, it does not list

`geo:read`, `supply-chains:read`, `suppliers:read`, `customers:read` and `users:read` make countries, currencies, agents, people, companies and stores readable where another resource refers to them: a product's `countryOfOrigin`, an order's `customer` and `sellers`, a payment terminal's `store`. They do not open the collections themselves.

| Collection | Lists under |
|---|---|
| `/v1/agents`, `/v1/people`, `/v1/companies` | `supply-chains:write` |
| `/v1/systems` | `supply-chains:write`, `admin`, `admin:read` |
| `/v1/countries`, `/v1/currencies`, `/v1/cities`, `/v1/places`, `/v1/languages` | `geo:write` |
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

### OAuth2 clients

An OAuth2 client is how an integration obtains a token instead of presenting a static key. It is attached to a user like any other credential, and the token it obtains acts as that user.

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
| `secret` | The client secret. Write-only — reads return `********` |
| `grants` | The grant types the client may use, e.g. `client_credentials` |
| `scopes` | The scopes the client may request — same names as [API-key scopes](#scope-names). **A token is capped to them**: the token endpoint narrows the request to the scopes the client holds and the response's `scope` says what was granted; see [Tokens, scopes and introspection](#tokens-scopes-and-introspection) |
| `redirectURIs` | Whitelisted redirect URIs, for flows that redirect |
| `isConfidential` | Whether the client is confidential |
| `accessTokenLifetimeSeconds` / `refreshTokenLifetimeSeconds` | Token lifetimes. A client created without them mints access tokens of 3600 s and refresh tokens of 2592000 s; the members read back `0` until set |
| `node` | The organizational node the client acts within. It decides where new products land, as for an [API key](#api-key-credentials); see [The default owner on create](working-with/assortments.md#the-default-owner-on-create) |

Using the resulting token is covered in [Overview → Authentication](overview.md#authentication). External Payment Integrations have their own client requirements — see [EPI Integrations & Configurations](../guide/examples/configuration.md#epi-integrations--configurations).

#### Tokens, scopes and introspection

```bash
# A client-credentials token
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&client_id=erp-integration&client_secret=<secret>&scope=products:read"
# → { "access_token": "…", "token_type": "Bearer", "expires_in": 3599, "scope": "products:read" }
```

`expires_in` is the seconds left of the lifetime when the answer is built — `3599` as a rule, not `3600`; cache by it, do not compare it.

**A client-credentials token carries only the scopes its client holds.** The token endpoint narrows the request to them (RFC 6749 § 3.3) and the response's `scope` says what was granted, so read it:

| `scope` in the token request | Answer |
|---|---|
| `me products:read`, both held | `200`, `"scope": "me products:read"` |
| `me products:write` — `products:write` not held | `200`, `"scope": "me"`: the unheld scope is dropped silently, and its collections are `404` for the token |
| `products:write` only, not held | `200`, `"scope": ""` — and the API answers `401` to that token on every request |
| none | `200` with every scope the client holds |
| `me kv` | `400 invalid_scope`, `"error_details": "Check the \`kv\` scope(s)"` — there is no `kv` scope |
| a name outside the catalogue | `400 invalid_scope` naming it; the whole request is refused |

A scope cut from the client disappears from the tokens it mints next. A client under a deactivated user mints nothing — `401 invalid_client`, `"Client has been revoked or is invalid."` — and a token it issued before answers `401`; see [Users → Deactivating a user](users.md#deactivating-a-user).

```bash
# Introspect a token (RFC 7662): client authentication plus the token
curl -X POST "https://example.app.heads.com/oauth2/v1/introspect" \
  -u "erp-integration:<secret>" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "token=<access token>"
# → { "active": true, "scope": "products:read", "client_id": "erp-integration", "token_type": "access_token",
#     "exp": 1792109041, "nbf": 1792105441, "iat": 1792105441, "jti": "…" }
# → { "active": false }   an expired token, or one this server did not issue
```

The client authenticates with HTTP Basic or with `client_id` and `client_secret` in the form; without either the answer is `400 invalid_request` (`"Check the \`client_id\` parameter"`), and a wrong secret or a deactivated user's client is `401 invalid_client`. Any client of the server can introspect any of its tokens. Send only what the token endpoint gave you: a value that is not a token at all is `500 server_error`, `"Invalid JWT"`, not `active: false`. Introspection reads the token's own claims and expiry — a token whose user has since been deactivated still introspects `active: true` while the API answers `401` to it, so the API's answer is the authority. The discovery document at `/oauth2/v1/.well-known/openid-configuration` names `token_endpoint` and `introspection_endpoint`.

---

## Removing a credential

`DELETE` on a credentials record **purges** it. This is the opposite of `DELETE` on a user, which merely deactivates.

```bash
DELETE /v1/local-credentials/email=ada@example.com
```

That is the way to stop one specific login working while leaving the account and its other credentials intact — revoking an API key, retiring a lost QR card, removing an ex-employee's PIN.

To swap a user's whole set of one type in a single call, use `replace` on the sub-collection:

```bash
PATCH /v1/users/com.example.userId=U-1
{ "apikeyCredentials": { "replace": [
  { "identifiers": { "com.example.keyId": "erp-integration" },
    "apiKey": "the-new-value",
    "scopes": ["products:read"] }
] } }
```

`replace` makes the collection exactly the supplied set — anything unlisted is dropped. To detach some without touching the rest, use `remove`; to attach without disturbing what is there, use `add`. See [Array Write Operations](resource-patterns.md#array-write-operations).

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
- **Don't create credentials at the root collection and expect someone to be able to sign in.** An unattached credential belongs to no user. Post to the user's sub-collection.
- **Don't create PIN, scan-token or API-key credentials without a namespaced identifier.** Those types have no login principal to address them by, so without one you can only reach the record by database key.
- **Don't grant `write:api` to a key that only needs to read products.** It expands to every scope, `admin` included.
- **Don't reuse an API key value across records.** The second write is a `409`, and a value two records held anyway authenticates as neither.

---

## Related

- [Users](users.md) — the account the credentials hang off
- [Roles, Permissions and Assignments](user-roles.md) — what a signed-in user may do in the applications
- [Provisioning Users and Access](../guide/provisioning-users.md) — the end-to-end walkthrough
- [Users & Authentication Examples](../guide/examples/users.md) — runnable curl
- [Array Write Operations](resource-patterns.md#array-write-operations) — `add` / `replace` / `remove` on credential sub-collections
