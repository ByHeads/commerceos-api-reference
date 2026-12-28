# Loyalty EPI Reference

A loyalty integration is one kind of EPI (External Partner Interface) integration: CommerceOS calls *your* service when a cashier identifies a member, reserves a reward or completes a sale, and your service answers from the loyalty provider's data. This page is the contract of the kind. What every kind of integration shares is on [EPI Reference: What Every Integration Shares](epi.md), and this page points there for it.

The contract is also an OpenAPI 3.1 document: [`loyalty-epi/epi-openapi.yaml`](loyalty-epi/epi-openapi.yaml) holds every route your integration serves, every member and its meaning, and when CommerceOS makes each call. The calls your integration makes on CommerceOS are those of every kind: [`epi/commerceos-openapi.yaml`](epi/commerceos-openapi.yaml).

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

**Scopes.** The requests of this page to CommerceOS write under `integrations` and read under `integrations:read`. The scopes of your integration's own client are in [What Your Client Needs](#what-your-client-needs).

> **See also:** [EPI Reference: What Every Integration Shares](epi.md) | [Payment EPI Reference](payment-epi/reference.md) | [Examples Index](../examples.md)

---

## 1. What Is Shared with Every EPI Integration

| Topic | Where |
|---|---|
| The kinds of integration, and the two directions of calls | [The Kinds](epi.md#1-the-kinds), [The Two Directions](epi.md#2-the-two-directions) |
| The lifecycle routes `POST /install`, `POST /uninstall`, `GET /config-schema`, `POST /test`, each under your `baseUrl` | [Lifecycle Endpoints](epi.md#3-lifecycle-endpoints) |
| The three context headers on every call but `install`, `uninstall` and `config-schema`, `X-EPI-Context-Config-Id` first | [Context Headers](epi.md#4-context-headers) |
| The configuration schema and the administrator's configuration on an organization node | [Configuration](epi.md#5-configuration) |
| The error body `{ "errors": [ { "message", "code"?, "params"? } ] }` on a non-2xx | [Errors](epi.md#6-errors) |
| The calls your integration makes back: token, the configuration behind a context id, your key-value store | [Calls from Your Integration to CommerceOS](epi.md#7-calls-from-your-integration-to-commerceos) |
| The steps that connect an integration to a tenant | [Set Up an Integration in CommerceOS](epi.md#8-set-up-an-integration-in-commerceos) |

On the CommerceOS side the integration is a record on `/v1/loyalty-integrations` with the members every EPI integration has: `name`, `baseUrl`, `status`, `configurations`, and the actions `install`, `uninstall` and `test`. It lists the loyalty programs your service reported in `providers`, and `/v1/loyalty-providers` reads them with their capability flags ([What CommerceOS Keeps of Your `/methods` Answer](#what-commerceos-keeps-of-your-methods-answer)). The same record reads on `/v1/epi-integrations`, which lists the integrations of the kinds together. Setup follows [Set Up an Integration in CommerceOS](epi.md#8-set-up-an-integration-in-commerceos) with `loyalty-integrations` as the root. A loyalty integration has no payment method, so no POS profile needs to allow anything; what a till scans as a member code or a coupon is decided by the tiles of its POS profile.

```bash
# The integration record; identifiers.name and baseUrl are required
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/loyalty-integrations" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"name": "My loyalty", "com.example.integrationId": "loyalty"}, "baseUrl": "https://loyalty.example.com/loyalty"}]'

# Install, once the integration's user has its one confidential client; then configure one organization node
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/loyalty-integrations/com.example.integrationId=loyalty" \
  -H "Content-Type: application/json" -d '{"install": true}'
```

A record without `identifiers.name` is refused with `400` `Missing name. Expected an identifiers object with a name property, containing the name of the loyalty integration`, and one without `baseUrl` with `400` `Missing baseUrl`.

### One Active Integration

One loyalty integration is active in a tenant at a time. `install` does not check it: on a tenant that has an active loyalty integration, the install of a second one answers `200` and both read `"status": "Active"`. From then on no call reaches either of them. A cashier who scans a member code sees the till's text for a failed lookup, then `Only one loyalty integration may be active, but 2 are: <name>, <name>.`, in a dialog. Uninstall the other integration before you install yours, or right after:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/loyalty-integrations/name=<name of the other integration>" \
  -H "Content-Type: application/json" -d '{"uninstall": true}'
```

### What Your Client Needs

The scopes of your integration's OAuth2 client are those an administrator gave it ([Set Up an Integration in CommerceOS](epi.md#8-set-up-an-integration-in-commerceos)).

| Your integration does | Scope |
|---|---|
| reads the configuration behind a context id, `GET /v1/context/{configId}` | `me` |
| keeps state in its key-value store | `<name>:write`, with the name of the store |
| reads the customer of an `on-identify` call, `GET /v1/agents/key=<key>` | `supply-chains:write` |

Under `me` alone, and under the scopes the back office gives a new client, `GET /v1/agents/key=<key>` answers `404`. An integration that needs only `customerId` and `loyaltyKey` of `on-identify` needs no scope for it.

## 2. The Session Key

A member session at the till is identified by `{key}`, a UUID the POS application issues and owns. It appears in the path of the member routes, and the application also stores it on the order as the external id `com.loyalty.key`, so a receipt or order read through the API can be matched to the session your service saw. The same key runs from `identify` through `complete` or `cancel`; the reward routes under it refer to the same session.

- The key is always a UUID, so it holds no character that needs encoding in a path.
- Each lookup gets a new key. A lookup that fails leaves no session, and its key is not used again.
- A coupon scanned on a cart without a session starts one: `rewards/reserve` then carries a key that no `identify` has seen.
- A scan of a member code while the cart has a member makes no call.

## 3. The Calls CommerceOS Makes to Your Integration

Every call of this section carries the three [context headers](epi.md#4-context-headers) and `accept: application/json`. `?` marks an optional member; a decimal is a string.

The bodies of this section are JSON sent as `text/plain;charset=UTF-8`: parse them as JSON whatever the header says. That holds for every call with a body: `identify`, `member-search`, `on-identify`, `complete` and `rewards/reserve`. `cancel` has no body at all: it arrives with `content-length: 0` and no content type. CommerceOS sets no content type of its own on any call.

| Call | Body → answer | When |
|---|---|---|
| `GET /methods` | → an array of providers: `{ providerId, name, supports?: { tiers?, rewards?, search?, onIdentify? }, customerExternalIdNamespace, customerGroupExternalIdNamespace, storeExternalIdNamespace, terminalExternalIdNamespace }` | the `configure` action on a configuration |
| `POST /members/{key}/identify` | `{ memberIdentifier, identifierType? }` → `{ customerId, customerGroupExternalIds?, displayName? }`; an identifier that belongs to no member is a non-2xx with `errors[].code` `UnknownMember` | a code is scanned, a card tapped (`identifierType: "cardToken"`, the terminal's alias of the card) or text typed at the till. `memberIdentifier` is whatever was scanned, tapped or typed; `identifierType` is sent for a card alias only |
| `POST /member-search` | `{ name, limit? }` → `{ hits: [{ customerId, displayName?, email?, mobilePhone? }], total }`; a hit's `customerId` identifies through `identify`; `limit` defaults to 10 and your service caps it | announced with `supports.search`. No till calls it. |
| `POST /on-identify` | `{ customerKey, customerId?, loyaltyKey?, storeId, terminalId }` → any 2xx, body ignored | announced with `supports.onIdentify`; sent in the background whenever a customer is attached to a till order, however they were picked: identified, found in the till's customer search, created at the till, or picked in the order wizard. A failure is logged and never shown to the cashier; there is no retry |
| `POST /members/{key}/complete` | `{ receiptContext?: { storeId, terminalId, receiptId, timestamp } }` → any 2xx | after payment |
| `POST /members/{key}/cancel` | empty → any 2xx | the cart is discarded, parked carts included; an `identify` answer arrives for a cart that was already discarded; or the customer is taken off the cart and the provider does not declare `supports.rewards`. A provider with rewards keeps its session when the customer is removed. The API makes the call in one case: [`POST /members/{key}/cancel`](#post-memberskeycancel) |
| `POST /members/{key}/rewards/reserve` | `{ couponIdentifier, storeId }` → `{ couponDescription?, lineItemCodes?, member?, data? }` | a coupon is scanned |
| `POST /members/{key}/rewards/complete`, `POST /members/{key}/rewards/cancel` | empty → any 2xx | No till calls these two routes, nor `member-search`. The till calls `rewards/reserve` only. A reserved reward is settled by the session's `complete` and released by the session's `cancel` |

The members of `on-identify`:

| Member | Value |
|---|---|
| `customerKey` | the customer's CommerceOS agent key; `GET /v1/agents/key=<key>` reads the customer, under the scope of [What Your Client Needs](#what-your-client-needs) |
| `customerId` | the customer's external id in your `customerExternalIdNamespace`; absent when the customer carries none |
| `loyaltyKey` | the session key, when the customer came through `identify` or a reward; absent otherwise |
| `storeId`, `terminalId` | the external ids of the till's store and terminal in your `storeExternalIdNamespace` and `terminalExternalIdNamespace`; `""` when the node carries none |

The namespaces in the `GET /methods` answer are the external-id namespaces your provider uses for customers, customer groups, stores and terminals: CommerceOS reads the id under that namespace from the agent, group, store or terminal and sends it to you, and `identify`'s `customerId` and `customerGroupExternalIds` are matched against the same namespaces.

The sections below take the routes one at a time. In each printed request the context id, the hash and the keys stand for those of your tenant, and `X-EPI-Debug-Info` is left out.

### `GET /methods`

**When.** An administrator runs `configure` on a configuration of your integration. CommerceOS first reads `GET /config-schema` again, then this route with the context of that configuration. The request has no body.

Your answer `200`:

```json
[
  {
    "providerId": "com.example.club",
    "name": "Example Club",
    "supports": { "tiers": true, "rewards": true, "search": false, "onIdentify": true },
    "customerExternalIdNamespace": "com.example.customerId",
    "customerGroupExternalIdNamespace": "com.example.tier",
    "storeExternalIdNamespace": "com.example.storeId",
    "terminalExternalIdNamespace": "com.example.terminalId"
  }
]
```

| Member | What it is |
|---|---|
| `providerId` | Your id of the loyalty program. The payment and wallet kinds call the identifying member of their `GET /methods` items `methodId`; here it is `providerId` |
| `name` | The display name of the program |
| `supports` | The four flags of [Capability Flags](#4-capability-flags). Each is optional and `false` when absent, and `supports` itself may be absent: an item with `providerId` and `name` alone is kept with the four flags `false` and no namespace |
| the four namespaces | Under which identifier of a customer, a customer group, a store and a POS terminal CommerceOS finds your ids |

- Answer one program. The till works with the provider of the active integration, and with a second provider on the integration whose `supports.onIdentify` is `false`, `on-identify` is not sent for the first one either.

> **Current behavior.** An item without `providerId` is kept as a loyalty provider whose `providerId` reads `null`, and the `configure` answers `200`. It may change. Send `providerId` on every item.

> **Current behavior.** An answer that is no JSON array makes the `configure` action answer `500`. It may change.

What CommerceOS keeps of the answer, and how it reads through the API, is in [What CommerceOS Keeps of Your `/methods` Answer](#what-commerceos-keeps-of-your-methods-answer).

### `POST /members/{key}/identify`

**When.** A member code is scanned at the till, a card is tapped, or text is typed where the till looks members up. A scanned text reaches the route through a tile of the till's POS profile: the tile has a pattern, and `memberIdentifier` is what the pattern captures of the text. With the pattern `^MEMBER-(\d+)$`, the scan of `MEMBER-10001` arrives as:

```http
POST /members/4f2c1e9a-6c2b-4a5e-9d0e-1b7f3c8a2d10/identify HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: v5EX
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"memberIdentifier":"10001"}
```

A card tapped on the terminal arrives with the terminal's alias of the card: `{ "memberIdentifier": "tok_8f1…", "identifierType": "cardToken" }`.

Your answer `200`:

```json
{ "customerId": "100234", "customerGroupExternalIds": ["gold"], "displayName": "Anna Andersson" }
```

| Member | What CommerceOS does with it |
|---|---|
| `customerId` | Finds the customer that has this id under your `customerExternalIdNamespace`, or makes a person with it. The customer is attached to the cart, and the key becomes the cart's session |
| `customerGroupExternalIds` | Matched against the customer groups that have these ids under your `customerGroupExternalIdNamespace`. Leave the member out to keep the customer's groups as they are |
| `displayName` | The name of a person that CommerceOS makes |

**An identifier that no member has.** Answer a non-2xx with an error whose `code` is `UnknownMember`:

```json
{ "errors": [ { "code": "UnknownMember", "message": "No member has 10001" } ] }
```

That is no failure of the lookup. The cashier sees the till's text for a failed lookup followed by `Unknown member`, in a dialog closed with OK; your `message` is not shown. For a tapped card the cashier sees nothing, and with the POS profile's member lookup on a search miss the till offers to create the customer instead.

**Any other failure.** The cashier sees the till's text for a failed lookup, then a text made of your answer, in the same dialog:

| Your answer | The text after the till's own |
|---|---|
| `503` with `{ "errors": [ { "code": "ProviderDown", "message": "The loyalty provider does not answer" } ] }` | `ProviderDown: The loyalty provider does not answer` |
| `422` with `{ "errors": [ { "message": "A message without a code" } ] }` | `A message without a code` |
| `502` with a body that is no JSON | `Request failed: 502. Failed to parse error information: ` and the parser's message |

No customer is attached, the cart has no session, and no `cancel` follows.

### `POST /member-search`

CommerceOS does not call this route. The contract: a provider announces it with `supports.search`. The body is `{ name, limit? }`, where `name` is a first name, a last name or both in either order, and `limit` is the most hits to answer, 10 when absent. The answer is `{ hits, total }`: each hit has `customerId` and may have `displayName`, `email` and `mobilePhone`; `total` counts every member that matches, also when `hits` was capped. A hit's `customerId` is the `memberIdentifier` of a later `identify`.

### `POST /on-identify`

**When.** A customer is attached to a sale at the till and the provider has `supports.onIdentify`. The till sends it in the background, right after the answer of `identify` or of a reward that names a member, and also for a customer who was picked another way.

```http
POST /on-identify HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: v5EX
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"customerKey":"bb27ccb8…","customerId":"100234","loyaltyKey":"4f2c1e9a-6c2b-4a5e-9d0e-1b7f3c8a2d10","storeId":"STORE-1","terminalId":"TILL-1"}
```

Your answer: any 2xx. An empty `204` is fine, and a body is ignored.

`terminalId` arrives as `""` from a terminal that has no identifier in your `terminalExternalIdNamespace`, and `storeId` likewise.

**A failure.** A non-2xx answer is logged. The cashier sees nothing, the customer stays on the cart, and the call is not made again.

### `POST /members/{key}/complete`

**When.** After payment, once the receipt of the sale is written.

```http
POST /members/4f2c1e9a-6c2b-4a5e-9d0e-1b7f3c8a2d10/complete HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: v5EX
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"receiptContext":{"storeId":"STORE-1","terminalId":"TILL-1","receiptId":"EXA00000000001","timestamp":"2026-03-02T10:15:01.741Z"}}
```

| Member of `receiptContext` | Value |
|---|---|
| `storeId`, `terminalId` | as in `on-identify` |
| `receiptId` | the number of the receipt: `identifiers.receiptID` of the receipt in `/v1/receipts` |
| `timestamp` | when the call was made, a moment after the receipt's own `timestamp` |

Your answer: any 2xx, body ignored. The call settles the session and every reward reserved under it.

**A failure.** The sale stands: the receipt is written before the call. A non-2xx answer is logged, the cashier sees nothing, and the call is not made again. Let a session that hears neither `complete` nor `cancel` time out.

### `POST /members/{key}/cancel`

**When.** The session ends without a sale:

- the cashier clears or discards the cart of the session, a parked cart included;
- an `identify` answer arrives for a cart that was already discarded;
- the customer is taken off the cart and the provider does not declare `supports.rewards`. A provider with rewards keeps its session then, and hears `cancel` when the cart is cleared;
- a supervisor denies the age control of a self-checkout lane through the API, `{"denyAgeRestriction": true}` on the lane's `/supervisor/actions`, and the lane's POS profile has `cancelOnAgeDenial`: the cart is discarded with the denial, and the call follows once the request has answered. [Working with POS Carts](../../reference/working-with/pos-carts.md) has the action. Every other discard through the API is refused while the cart has a session.

```http
POST /members/4f2c1e9a-6c2b-4a5e-9d0e-1b7f3c8a2d10/cancel HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: v5EX
X-EPI-Context-Config-Hash: <hash>
content-length: 0
```

Your answer: any 2xx, body ignored. The call releases every reward reserved under the session.

**A failure.** A non-2xx answer is logged. The cart is gone all the same, the cashier sees nothing, and the call is not made again.

### `POST /members/{key}/rewards/reserve`

**When.** A coupon is scanned at the till. As with a member code, a tile of the POS profile has the pattern, and `couponIdentifier` is what the pattern captures. The key is the session's; a cart without a session gets one first.

```http
POST /members/4f2c1e9a-6c2b-4a5e-9d0e-1b7f3c8a2d10/rewards/reserve HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: v5EX
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"couponIdentifier":"COUPON-1","storeId":"STORE-1"}
```

Your answer `200`, one that names a member and one that names a product:

```json
{ "couponDescription": "Welcome gift", "member": { "customerId": "100234", "customerGroupExternalIds": ["gold"], "displayName": "Anna Andersson" }, "data": { "campaign": "welcome" } }
```

```json
{ "couponDescription": "A free item", "lineItemCodes": ["7350012000011"] }
```

| Member | What CommerceOS does with it |
|---|---|
| `couponDescription` | The till shows it when the reward is reserved |
| `lineItemCodes` | One piece of each product is added to the cart, at the product's price. A code is a GTIN, a PLU or another code that names one product |
| `member` | The member is attached to the cart as after `identify`, and `on-identify` follows where the provider has `supports.onIdentify` |
| `data` | Not read |

Every member is optional: `{}` reserves the reward and changes nothing in the cart.

**A failure.** A non-2xx answer shows the cashier `Coupon reserve failed: Error: ` and the text made of your error body, `<code>: <message>`, in a dialog closed with OK. For `404` with `{ "errors": [ { "code": "UnknownCoupon", "message": "No coupon has COUPON-X" } ] }` that is `Coupon reserve failed: Error: UnknownCoupon: No coupon has COUPON-X`. The session stays.

A code of `lineItemCodes` that names no product gives the same dialog, with `Coupon reserve failed: Error: No product found for PLU <code>`, although you answered `200`: your reservation stands until the session's `complete` or `cancel`.

### `POST /members/{key}/rewards/complete`

CommerceOS does not call this route. The contract: no body, any 2xx; it confirms that a reserved reward was used. At the till a reserved reward is settled by the session's `complete`.

### `POST /members/{key}/rewards/cancel`

CommerceOS does not call this route. The contract: no body, any 2xx; it releases one reserved reward. At the till a reserved reward is released by the session's `cancel`.

### What CommerceOS Keeps of Your `/methods` Answer

When a configuration is configured, CommerceOS calls `GET {baseUrl}/methods` and stores each provider of the answer as a **loyalty provider**. The integration lists them in `providers`, which is not in a plain read: ask for it with `~with(providers)`. The requests need `integrations:read`; under another scope, such as `pos:read`, they answer `404`.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/loyalty-integrations/com.example.integrationId=loyalty~with(providers)"
```

Response `200`:

```json
{
  "@type": "loyalty integration",
  "identifiers": {
    "@type": "EPI integration identifiers",
    "key": "e1e27abc…",
    "name": "My loyalty",
    "com.example.integrationId": "loyalty"
  },
  "status": "Active",
  "baseUrl": "https://loyalty.example.com/loyalty",
  "providers": [
    {
      "@type": "loyalty provider",
      "identifiers": {
        "@type": "loyalty provider identifiers",
        "key": "a1c5d239…",
        "providerId": "com.example.club"
      },
      "providerId": "com.example.club",
      "name": "Example Club",
      "supportsTiers": true,
      "supportsRewards": true,
      "supportsSearch": false,
      "supportsOnIdentify": true,
      "customerExternalIdNamespace": "com.example.customerId",
      "customerGroupExternalIdNamespace": "com.example.tier",
      "storeExternalIdNamespace": "com.example.storeId",
      "terminalExternalIdNamespace": "com.example.terminalId"
    }
  ]
}
```

| Member of a loyalty provider | From your `/methods` answer | What it holds |
|---|---|---|
| `providerId` | `providerId` | The id of the program. `GET /v1/loyalty-providers/providerId=<id>` reads one |
| `name` | `name` | The display name of the program |
| `supportsTiers` | `supports.tiers` | Whether the provider supports tier-based membership levels |
| `supportsRewards` | `supports.rewards` | Whether the provider supports rewards and coupons |
| `supportsSearch` | `supports.search` | Whether the provider answers a member search by name |
| `supportsOnIdentify` | `supports.onIdentify` | Whether the provider wants `POST /on-identify` when a customer is attached at the till |
| `customerExternalIdNamespace`, `customerGroupExternalIdNamespace`, `storeExternalIdNamespace`, `terminalExternalIdNamespace` | the same names | The four external-id namespaces |

`GET /v1/loyalty-providers` lists the providers of every loyalty integration, each with the same members.

- An integration that no configuration has been configured for lists `"providers": []`.
- A provider that your service stops reporting stays listed: a later `configure` whose `/methods` answer leaves it out removes nothing.
- A provider is kept by its `providerId`: two integrations that report the same id share one loyalty provider.
- The providers are read-only. A `POST` to `/v1/loyalty-providers` answers `400` `Found no matching 'loyalty provider' using this index. Check identifiers.`, a `PATCH` of a provider answers `200` and changes nothing, and a `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`. They change only through your `/methods` answer.

## 4. Capability Flags

`supports` in the `GET /methods` answer says what the till may call. `tiers` and `rewards` govern the reward routes and the member tier shown to the cashier; `rewards` also decides whether a session outlives the removal of its customer from the cart. `search` announces `POST /member-search`; `onIdentify` announces `POST /on-identify`, which the till then sends for every customer attached to an order, members or not. A flag left out is `false`.

## 5. Checklist

- [ ] Every route but `install`, `uninstall` and `config-schema` checks `X-EPI-Context-Config-Id` and refuses a call without it with `400` and an error body.
- [ ] `identify` answers an unknown identifier with a non-2xx and `errors[].code` `UnknownMember`. For `UnknownMember` the till shows its own "unknown member" text after its "lookup failed" text; nothing for a tapped card; or, with the POS profile's member lookup on search miss, the offer to create the customer. The integration's message is not shown. Any other error body shows as `<code>: <message>` after the till's "lookup failed" text.
- [ ] `on-identify` answers quickly and never depends on `customerId` or `loyaltyKey` being present.
- [ ] `complete` and `cancel` are idempotent on `{key}`: the till can repeat them.
- [ ] `cancel` is accepted without a body, and for a key that only `rewards/reserve` has seen.
- [ ] `member-search` caps `limit` and answers `total` for the whole match, not the page.
- [ ] `GET /methods` answers one program, with `providerId` on it.
- [ ] Provider credentials are typed `secret` in your configuration schema.
- [ ] No other loyalty integration is active in the tenant.

## Related

- [EPI Reference: What Every Integration Shares](epi.md): the lifecycle routes, the context headers, the configuration, the errors, the calls back, the setup
- [`loyalty-epi/epi-openapi.yaml`](loyalty-epi/epi-openapi.yaml): the OpenAPI 3.1 document of the routes of this page
- [Payment EPI Reference](payment-epi/reference.md): the contract of a payment integration
- [Working with POS Carts](../../reference/working-with/pos-carts.md): a cart's loyalty session in the API, and the supervisor's actions
- [Working with Customers](../../reference/working-with/customers.md): the customers and customer groups that a member becomes
