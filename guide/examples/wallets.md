# Gift Cards and Vouchers: Wallets With a Balance and a Code for the Till

Set up a gift card type, issue cards with a balance from your own system, hand out codes that a cashier scans or types at the till, and read each card's balance afterwards.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Point of Sale](./pos.md) | [Orders & Fulfillment](./orders.md) | [Credentials reference](../../reference/credentials.md)

---

## Table of Contents

1. [What a Wallet Is](#what-a-wallet-is)
2. [Wallet Anatomy](#wallet-anatomy)
3. [Before You Start](#before-you-start)
4. [Step 1: Create the Card Type](#step-1-create-the-card-type)
5. [Step 2: Let the Tills Take It](#step-2-let-the-tills-take-it)
6. [Step 3: Issue a Card](#step-3-issue-a-card)
7. [Issuing Many Cards](#issuing-many-cards)
8. [Cards Sold From a Product](#cards-sold-from-a-product)
9. [Step 4: Hand the Code to the Customer](#step-4-hand-the-code-to-the-customer)
10. [Step 5: At the Till](#step-5-at-the-till)
11. [Step 6: Follow the Balance](#step-6-follow-the-balance)
12. [Top Up, Cancel, Buy Back](#top-up-cancel-buy-back)
13. [The Books: Liability and Totals](#the-books-liability-and-totals)
14. [Cards the Customers Already Hold](#cards-the-customers-already-hold)
15. [When a Request Is Refused](#when-a-request-is-refused)
16. [Common Pitfalls](#common-pitfalls)
17. [Related](#related)

---

## What a Wallet Is

Your system decides who gets a card and for how much. CommerceOS holds the balance, and the store's tills take the card as payment. The API calls every such card a **wallet**. Three objects are involved, and you create two of them.

| Object | Collection | What it is | Who creates it |
|---|---|---|---|
| Native wallet integration | `/v1/native-wallet-integrations` | A card type: "Gift Card", "Bonus Check". Holds the settings: currency, validity, largest amount, form of the code | You, once ([step 1](#step-1-create-the-card-type)) |
| Wallet provider | `/v1/wallet-providers` | The card type as wallets and tills see it. Holds the provider id and the code prefix | CommerceOS, when you configure the integration |
| Wallet | `/v1/wallets` | One card: a code, a balance, a status, an expiry | You, one request per card ([step 3](#step-3-issue-a-card)) |

**The native wallet integration** is the card type. "Native" means that CommerceOS keeps the balances itself. An external wallet integration (`/v1/wallet-integrations`) forwards to another company's gift card system instead; this page is about native ones only.

**The wallet provider** is made when the integration is configured, together with a payment method of the same id. The id is `com.heads.` followed by what stands after `native://` in the integration's `baseUrl`: `native://gift-card` gives `com.heads.gift-card`. The `com.heads.` part is fixed and you choose the rest. The provider and the payment method take the integration's name, and that name is what the cashier sees in the till's list of payment methods.

**The wallet** is one card of that type. Issuing a card is not a sale: the amount is booked as owed to the holder, and the revenue comes when the card pays for goods.

```mermaid
flowchart LR
    I["native wallet integration<br/>Gift Card"] -->|configure| P["wallet provider<br/>com.heads.gift-card, prefix GFT"]
    I -->|configure| M["payment method<br/>com.heads.gift-card"]
    P -->|issue| W["wallet<br/>GFT-3GGL-L2DV-V8D8, 500 SEK"]
    M -->|allowed on| T["POS profile"]
    W -->|pays at| T
```

So you create an integration once, and then wallets.

---

## Wallet Anatomy

The answer to the issue request holds `identifiers`, `walletId`, `code`, `maskedCode`, `status`, `isIssued`, `provider` and `balance`. The other members come with `~with(…)` or `~withAll`.

| Member | Type | Written by you? | What it holds |
|---|---|---|---|
| `identifiers.key` | string | no | The wallet's key. The one safe way to name a wallet in a URL |
| `identifiers.walletId`, `walletId` | string | no | The serial number of the card at its provider: `10000001`, `10000002`, … Unique within one provider only |
| `code` | string | no | The whole code the customer presents, prefix included: `GFT-3GGL-L2DV-V8D8`. It is in the answer to the issue request; store it from there. A card issued under a number of your own has that number, without a prefix: `224548634817671001` |
| `maskedCode` | string | no | The code with all but the last four characters starred: `***-****-****-V8D8`. For display and receipts |
| `status` | string | no | `active` after issue. `unactivated` for a card issued with `activate: false` or from a product ([Cards Sold From a Product](#cards-sold-from-a-product)). Later `redeemed`, `expired`, `cancelled` or `closed` |
| `isIssued` | boolean | no | `true` for every wallet made by `wallets/issue` |
| `provider` | wallet provider | no | The card type. Reads only when the credential also has `integrations:read` (see [Before You Start](#before-you-start)) |
| `balance.available` | decimal string | no | What is left: `"500"`. Trailing zeros are not kept: `"500.00"` in, `"500"` out |
| `balance.currency` | string | no | The card type's `currencyCode` |
| `balance.validThru` | date-time | no | The expiry. Absent for a card that never expires |
| `balance.status` | string | no | The same value as `status` |
| `initialAmount` | decimal string | no | The amount the card was issued with |
| `validThru` | date-time | no | The same instant as `balance.validThru` |
| `recipientName`, `recipientEmail` | string | yes | Free text stored with the card. The issue request sends nothing to the address |
| `issuedAt` | date-time | no | When the card was issued: the time of its first liability record. `null` for a card never activated |
| `lastUsedAt` | date-time | no | When the balance last changed: the timestamp of the card's last transaction |
| `transactions` | wallet transaction[] | no | What has happened to the balance, oldest first ([The history of a card](#the-history-of-a-card)) |
| `templateId` | string | no | The provider's template the card was issued from, taken from its wallet product ([Cards Sold From a Product](#cards-sold-from-a-product)) |
| `issueTransactionId` | string | no | The provider's transaction id of the issue. A UUID for a card of a native card type |
| `actions` | object | write-only | `addFunds`, `cancel`, `repurchase` and `checkBalance`: [Top Up, Cancel, Buy Back](#top-up-cancel-buy-back) |

Do not write `initialAmount` or `identifiers.walletId`. A `PATCH` under `wallet:write` stores them: the card then answers at the new `walletId` only, and the card type's `totalIssued` follows `initialAmount` while the balance and `outstandingLiability` do not.

### Three Ways to Name a Wallet

| Name | Example | Unique | Use it for |
|---|---|---|---|
| `key` | `fc381395c6c70a4619c676b66f00d1d7` | everywhere | Every URL: `GET /v1/wallets/<key>` |
| `code` | `GFT-3GGL-L2DV-V8D8` | everywhere: no two cards have the same code | Finding a card from what the customer holds: `GET /v1/wallets~where(code=<code>)`. It is a filter, not an identifier: `GET /v1/wallets/code=<code>` answers `404`. For a card issued under a number of your own, use the key |
| `walletId` | `10000001` | within one provider | Display, and matching against a receipt's payment line together with `providerId` |

Store the `key` and the `code` from the issue answer, and use the key in URLs. Every provider counts its own `walletId`s from `10000001`, so two card types each have a wallet with the same `walletId`.

---

## Before You Start

| To do this | The credential needs |
|---|---|
| Create, install and configure the card type (step 1) | `integrations` |
| Tell a card type which numbers are cards (`barcodePattern` on its wallet provider) | `integrations`. With `integrations:read` alone the request answers `200` and stores nothing; see [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200) |
| Add the payment method to a POS profile (step 2) | `pos:write` together with `retail:read` (or `retail:write`). With `pos:write` alone the request answers `200` and adds nothing |
| Issue a card (step 3), and find a card by its code (step 6) | `wallet:write` |
| Issue a card from a product ([Cards Sold From a Product](#cards-sold-from-a-product)) | `wallet:write` together with a scope that reads products, such as `products:read`. Under `wallet:write` alone the product is not found: `400` |
| Top up, cancel or buy back a card ([Top Up, Cancel, Buy Back](#top-up-cancel-buy-back)) | `wallet:write` |
| Read cards and balances by key (step 6) | `wallet:read` is enough. Under it `code` is absent from every answer and `~where(code=…)` matches nothing. It does not issue; see [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200) |
| Read a card's history, and the liability records ([The Books](#the-books-liability-and-totals)) | `wallet:read` is enough |
| Read a card type's totals ([The Books](#the-books-liability-and-totals)) | `integrations:read` |
| See `provider` on a wallet, filter wallets by provider, and read `/v1/wallet-providers` | `integrations:read` beside the wallet scope. Without it `provider` is absent, a filter on `provider/…` matches nothing, and `/v1/wallet-providers` answers `404` |
| Read the receipt of a sale a card paid (step 6) | A scope that reads receipts, such as `retail:read`. The wallet scopes do not: `404` |
| Set the price of a card's product ([Cards Sold From a Product](#cards-sold-from-a-product)) | A scope that writes products |
| Read the payments of a card at `/v1/payment-records` | `payment-records:read`. With only the scopes above: `404` |
| Read the payments of a card type at `/v1/payment-means` | `payment-means:read`, or `retail:read` (or `retail:write`), which the receipt read of step 6 uses already. Without one of the three: `404` |

The card is booked on the node of the credential that issues it; it can be used at every store. A key whose node is the company issues for the company, and a key whose node is a store issues for that store.

---

## Step 1: Create the Card Type

Three requests, sent once per card type: create the integration, install it, configure it. Look first at what exists: `GET /v1/native-wallet-integrations` lists the card types with `status`, `providers` and `currencyCode`.

### 1a. Create the integration

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/native-wallet-integrations" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"name": "Gift Card", "com.example.integrationId": "gift-card"},
    "baseUrl": "native://gift-card",
    "currencyCode": "SEK",
    "validityDays": 730,
    "maxCardValue": 5000,
    "providerCodePrefix": "GFT"
  }'
```

The answer is `201`:

```json
{
  "@type": "native wallet integration",
  "identifiers": {
    "@type": "EPI integration identifiers",
    "key": "ac5723e9a0604d887dc17b70cc8c5202",
    "name": "Gift Card",
    "com.example.integrationId": "gift-card"
  },
  "status": "Inactive",
  "providers": [],
  "currencyCode": "SEK",
  "baseUrl": "native://gift-card",
  "validityDays": 730,
  "maxCardValue": 5000,
  "providerCodePrefix": "GFT"
}
```

The card type exists and is `Inactive`. It has no provider yet.

| Member | Required | What it sets |
|---|---|---|
| `identifiers.name` | yes | The card type's name. The cashier sees it as the payment method. `400 Missing name` without it |
| `baseUrl` | send it | `native://<slug>`. The slug becomes the provider id: `com.heads.<slug>`. Lower case, no spaces |
| `currencyCode` | send it | The currency of every card of this type |
| `validityDays` | no | Days from issue to expiry. Left out: the cards never expire |
| `maxCardValue` | no | The largest amount a card can be issued with. Left out: no limit. A top-up is not checked against it |
| `providerCodePrefix` | no | The prefix of the codes. Send three characters from A to Z and 2 to 9, without I and O, that no other card type has. Left out: CommerceOS picks one |
| `codeNumeric` | no | `true` for digit-only codes |
| `codeBodyLength` | no | Length of the code after the prefix. Default 12, or 16 with `codeNumeric`. With `codeNumeric` it is at least 12 |
| `pinThreshold` | no | Leave it out for cards issued through the API: the answer to the issue request carries no PIN, and the till asks for one |

Send `baseUrl` yourself: the provider id is made from it and cannot be chosen later.

### 1b. Install it

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/native-wallet-integrations/com.example.integrationId=gift-card" \
  -H "Content-Type: application/json" \
  -d '{"install": true}'
```

The answer is `200`:

```json
{
  "@type": "native wallet integration",
  "identifiers": {
    "@type": "EPI integration identifiers",
    "key": "ac5723e9a0604d887dc17b70cc8c5202",
    "name": "Gift Card",
    "com.example.integrationId": "gift-card"
  },
  "status": "Active",
  "providers": [],
  "currencyCode": "SEK"
}
```

The card type is `Active`. `providers` is still empty.

### 1c. Configure it for the company

This request makes the wallet provider and the payment method. `node` is the company, or the organization node the card type belongs to. Both `integration` and `node` can be named by any identifier.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.configId": "gift-card-config"},
    "integration": {"identifiers": {"com.example.integrationId": "gift-card"}},
    "node": {"identifiers": {"com.example.companyId": "C-1"}},
    "configure": true
  }'
```

The answer is `201`:

```json
{
  "@type": "EPI configuration",
  "identifiers": {
    "@type": "EPI configuration identifiers",
    "key": "07d9fa284e226da6d5d0a78bed979589",
    "contextConfigId": "HZZl",
    "com.example.configId": "gift-card-config"
  },
  "integration": {
    "@type": "native wallet integration",
    "identifiers": { "key": "ac5723e9a0604d887dc17b70cc8c5202", "name": "Gift Card", "com.example.integrationId": "gift-card" },
    "status": "Active",
    "providers": [
      {
        "@type": "wallet provider",
        "identifiers": { "key": "56961453415866638a0db6a10392b15e", "providerId": "com.heads.gift-card" },
        "providerId": "com.heads.gift-card"
      }
    ],
    "currencyCode": "SEK"
  },
  "node": { "@type": "company", "identifiers": { "key": "521f154f1d1dcd887d1c2866f575e792", "com.example.companyId": "C-1" }, "name": "Example AB" },
  "…": "…"
}
```

`providers` holds the wallet provider `com.heads.gift-card`. A native integration needs no user, no OAuth2 client and no `configuration` body, unlike a [payment integration](./payment-epi.md).

### Check the result

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallet-providers/providerId=com.heads.gift-card~withAll"
```

The answer is `200`:

```json
{
  "@type": "wallet provider",
  "identifiers": {
    "@type": "wallet provider identifiers",
    "key": "56961453415866638a0db6a10392b15e",
    "providerId": "com.heads.gift-card"
  },
  "providerId": "com.heads.gift-card",
  "name": "Gift Card",
  "requiresPin": false,
  "supportsTwoPhaseCapture": false,
  "supportsIssue": true,
  "supportsActivate": true,
  "supportsAddFunds": false,
  "supportsEmailDelivery": true,
  "supportsIncoming": true,
  "supportsOutgoing": true,
  "supportsReversal": true,
  "supportsPartialRedemption": true,
  "walletsIssued": 0,
  "totalIssued": "0",
  "totalDebited": "0",
  "totalCredited": "0",
  "outstandingLiability": "0",
  "codePrefix": "GFT"
}
```

Three members matter here. `providerId` is what you name the card type by when you issue. `name` is what the cashier sees. `codePrefix` is the prefix of every code of this type; it is fixed once set. Check that it is the prefix you asked for before you issue the first card. Before step 1c the same read answers `200` with `null`. `supportsAddFunds` decides whether a card of this type can be topped up ([Top Up, Cancel, Buy Back](#top-up-cancel-buy-back)), and the five members from `walletsIssued` to `outstandingLiability` are the card type's totals ([The Books](#the-books-liability-and-totals)).

Your card type has the provider id `com.heads.gift-card` and the prefix `GFT`.

---

## Step 2: Let the Tills Take It

A till offers a payment method only when the method is in `allowedPaymentMethods` of the till's POS profile: the payment methods the tills of this profile offer. The payment method of a card type is in no profile that was there before it until you add it. A profile created without `allowedPaymentMethods` starts with every payment method there is at that moment, the card types' among them.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=default" \
  -H "Content-Type: application/json" \
  -d '{"allowedPaymentMethods": {"add": [{"identifiers": {"methodId": "com.heads.gift-card"}}]}}'
```

The answer is `200`:

```json
{
  "@type": "POS profile",
  "identifiers": { "@type": "POS profile identifiers", "key": "d059130fa255739554cb10fa2ac59a19", "posProfileId": "default" },
  "name": "Default",
  "allowedPaymentMethods": [
    "…the methods the profile had…",
    { "@type": "payment method", "identifiers": { "key": "0ca7ce27de529c467ae3b2aea0312463", "methodId": "com.heads.gift-card" }, "name": "Gift Card" }
  ]
}
```

[`add`](../../reference/resource-patterns.md#array-write-operations) keeps the methods the profile has and adds the card type's method; the list does not read in the order the methods were added. Send the request for every profile whose tills are to take the card; `GET /v1/pos-profiles~just(identifiers,name)` lists them.

The tills of the default profile list Gift Card as a payment method.

---

## Step 3: Issue a Card

Cards are made by `wallets/issue` only.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallets/issue" \
  -H "Content-Type: application/json" \
  -d '{
    "provider": {"identifiers": {"providerId": "com.heads.gift-card"}},
    "amount": "500.00"
  }'
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "identifiers": {
    "@type": "wallet identifiers",
    "key": "fc381395c6c70a4619c676b66f00d1d7",
    "walletId": "10000001"
  },
  "walletId": "10000001",
  "code": "GFT-3GGL-L2DV-V8D8",
  "maskedCode": "***-****-****-V8D8",
  "status": "active",
  "isIssued": true,
  "provider": {
    "@type": "wallet provider",
    "identifiers": {
      "@type": "wallet provider identifiers",
      "key": "56961453415866638a0db6a10392b15e",
      "providerId": "com.heads.gift-card"
    },
    "providerId": "com.heads.gift-card"
  },
  "balance": {
    "@type": "wallet balance",
    "available": "500",
    "currency": "SEK",
    "validThru": "2028-11-25T10:39:41.318Z",
    "status": "active"
  }
}
```

The card exists with 500 SEK and expires 730 days after issue. Store `key` and `code` from this answer. The request is not idempotent: sent twice, it makes two cards. A request that names a `code` is the exception: the second send answers `400` and makes nothing ([Cards the Customers Already Hold](#cards-the-customers-already-hold)).

| Member | Required | What it does |
|---|---|---|
| `provider.identifiers.providerId` | yes | The card type. Only `providerId` names it here; the provider's `key` in its place is refused |
| `amount` | yes, except with a `walletProduct` that has a fixed price | The balance to start with, as a decimal string or a number (`"500.00"`, `125.5`). Above zero and at most the card type's `maxCardValue`. With a `walletProduct` that has a fixed price and no `amount`, the price is the amount |
| `code` | no | The number the card is issued under, as a string, for a card type whose `barcodePattern` accepts it: [Cards the Customers Already Hold](#cards-the-customers-already-hold). Left out: the card type makes the code |
| `validThru` | no | The instant the card expires, later than now. Left out: the card type's `validityDays` decides |
| `activate` | no | Whether the card is activated at once. Left out: `true`, and `false` with a `walletProduct`. `false` makes a card with `status` `unactivated` ([Cards Sold From a Product](#cards-sold-from-a-product)) |
| `walletProduct` | no | A product that is a wallet product of the card type, named by its identifiers. The card takes the product's template and is left unactivated until it is sold ([Cards Sold From a Product](#cards-sold-from-a-product)) |
| `recipientName`, `recipientEmail` | no | Stored on the card; read back with `~with(recipientName,recipientEmail)`. No message is sent |
| `personalMessage` | no | A text stored with the card. No member of the wallet reads it back |
| `reason` | no | A word stored with the issue: `sale` (the default), `store_credit` or `promotion` |

The card type decides the currency: `currency` in an issue request is ignored. It also makes the code and sets the expiry, unless the request names them ([Cards the Customers Already Hold](#cards-the-customers-already-hold)).

With a recipient and a reason:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallets/issue" \
  -H "Content-Type: application/json" \
  -d '{
    "provider": {"identifiers": {"providerId": "com.heads.gift-card"}},
    "amount": "250.00",
    "recipientName": "Alex Example",
    "recipientEmail": "alex@example.com",
    "reason": "promotion"
  }'
```

The answer has the same members as above, with `walletId` `10000002`, `code` `GFT-YFKX-FBV7-KSHK` and `available` `"250"`. Read the stored members back by key:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/c2643848b24bafb02395f46c2e176fdb~just(walletId,recipientName,recipientEmail,initialAmount,validThru)"
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "walletId": "10000002",
  "recipientName": "Alex Example",
  "recipientEmail": "alex@example.com",
  "initialAmount": "250",
  "validThru": "2028-11-25T10:39:41.403Z"
}
```

You hold a key and a code, and the card has 500 SEK.

---

## Issuing Many Cards

An array of issue arguments makes one card per element and answers an array in the same order.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallets/issue" \
  -H "Content-Type: application/json" \
  -d '[
    {"provider": {"identifiers": {"providerId": "com.heads.gift-card"}}, "amount": "100"},
    {"provider": {"identifiers": {"providerId": "com.heads.gift-card"}}, "amount": "100"}
  ]'
```

The answer is `200`:

```json
[
  { "@type": "wallet", "identifiers": { "key": "d7845c2573add2565ec7844cd5f90a47", "walletId": "10000004" }, "walletId": "10000004", "code": "GFT-RPFX-589V-8BE5", "maskedCode": "***-****-****-8BE5", "status": "active", "…": "…" },
  { "@type": "wallet", "identifiers": { "key": "…", "walletId": "10000005" }, "walletId": "10000005", "…": "…" }
]
```

Each element of the answer is a whole wallet, as in step 3. Store the `key` and the `code` of each.

---

## Cards Sold From a Product

A card that a store sells as an article is issued from a product. The card exists before the sale, with a code, and holds nothing: its `status` is `unactivated` until a till sells it. Three requests: make the product a wallet product, give it a price, issue.

### Make the product a wallet product

`walletProduct` on a product marks it as a card of one card type. The request needs a scope that writes products, such as `products:write`.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=CARD500" \
  -H "Content-Type: application/json" \
  -d '{
    "walletProduct": {
      "provider": {"identifiers": {"providerId": "com.heads.gift-card"}},
      "templateId": "tpl-500"
    }
  }'
```

The answer is `200`:

```json
{
  "@type": "product",
  "identifiers": {
    "@type": "common identifiers",
    "key": "8808d77cbc0f73c6cb4957fc0f6a6cf5",
    "com.example.sku": "CARD500"
  },
  "name": "Gift card 500",
  "gtin": [],
  "status": "Active",
  "walletProduct": {
    "provider": { "identifiers": { "providerId": "com.heads.gift-card" } },
    "isPhysicalCard": false,
    "templateId": "tpl-500"
  }
}
```

| Member of `walletProduct` | What it holds |
|---|---|
| `provider` | The card type, named by its `providerId` |
| `templateId` | A name of your choosing for the kind of card. Every card issued from the product reads it as `templateId` |
| `isPhysicalCard` | A boolean. `false` when the request leaves it out |

`walletProduct` is not in a plain read of the product: ask for it with `~with(walletProduct)`. `{"walletProduct": null}` makes the product an ordinary product again.

### Give the product a price

The card's amount is the product's fixed price.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=CARD500/prices" \
  -H "Content-Type: application/json" \
  -d '[{"amount": "500", "currency": {"identifiers": {"currencyCode": "SEK"}}}]'
```

The answer is `200` with the price. A product with an open price (`"open": true` on the price; see [Working with Prices → Open Prices](../../reference/working-with/prices.md#open-prices)), or with no price, is a card of any amount: every issue from it names an `amount`.

### Issue a card from the product

The request needs `wallet:write` together with a scope that reads products.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallets/issue" \
  -H "Content-Type: application/json" \
  -d '{
    "provider": {"identifiers": {"providerId": "com.heads.gift-card"}},
    "walletProduct": {"identifiers": {"com.example.sku": "CARD500"}}
  }'
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "identifiers": {
    "@type": "wallet identifiers",
    "key": "b6049c6c58cad7063da2ed4cc0a5def4",
    "walletId": "10000024"
  },
  "walletId": "10000024",
  "code": "GFT-UZ8Q-JGN4-GDBE",
  "maskedCode": "***-****-****-GDBE",
  "status": "unactivated",
  "isIssued": true,
  "provider": {
    "@type": "wallet provider",
    "identifiers": {
      "@type": "wallet provider identifiers",
      "key": "56961453415866638a0db6a10392b15e",
      "providerId": "com.heads.gift-card"
    },
    "providerId": "com.heads.gift-card"
  }
}
```

The answer has no `balance`. Read the card by its key:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/b6049c6c58cad7063da2ed4cc0a5def4~just(status,initialAmount,templateId,issuedAt,balance)"
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "status": "unactivated",
  "initialAmount": "500",
  "templateId": "tpl-500",
  "issuedAt": null,
  "balance": null
}
```

- `initialAmount` is the product's price. An `amount` in the request wins over the price: `"amount": "150"` beside the product gives a card of `"150"`.
- The card has no balance, no `issuedAt` and no transactions, and no liability record is made for it.
- The card becomes `active` when a till sells it. No request of the API activates it, and `addFunds`, `cancel` and `repurchase` refuse it with `400` `Wallet is not active (status: unactivated)`.
- `GET /v1/wallets~where(templateId=tpl-500)` lists the cards issued from the product's template.
- `"activate": false` in an issue request without a product makes an unactivated card of the `amount` sent. `"activate": true` beside a `walletProduct` is refused.

Each of these is a `400`:

| Request | `details` |
|---|---|
| `walletProduct` names no product, or the credential reads no products | `Invalid walletProduct — must match exactly one existing product.` |
| The product is not a wallet product, or is one of another card type | `The product is not a wallet product of this provider.` |
| The product has an open price and the request no `amount` | `amount is required for wallet issuance` |
| The product has no price, neither open nor fixed, and the request no `amount` | `This product requires a price rule with a fixed amount to be set up before issuing wallets.` |
| `walletProduct` with `"activate": true` | `A wallet linked to a product is always unactivated.` |

The card `GFT-UZ8Q-JGN4-GDBE` exists and holds nothing until a till sells it.

---

## Step 4: Hand the Code to the Customer

The customer needs the whole `code`, prefix and dashes included, as text or as a barcode of exactly that text. For a barcode that you print or show on a phone, use Code 128 of the whole code.

A code that the card type makes is its prefix, a dash and a body. The prefix is three characters (A to Z and 2 to 9, without I and O). Because of the prefix a till knows from the code alone which card type it is, and no code of one type can be taken for another's.

| Card type setting | Body | Example |
|---|---|---|
| Default | 12 characters in three groups of four | `GFT-3GGL-L2DV-V8D8` |
| `codeNumeric: true` | Digits only, no dashes, 16 by default | `X7W-5822657229637084` |

Numeric codes suit tills and web forms with a numeric keypad. `codeBodyLength` on the card type sets the length of the body.

Use `maskedCode` wherever a third party might see the text: an order confirmation to the buyer when the card goes to someone else, logs, support tools.

---

## Step 5: At the Till

The cashier takes the card in one of two ways. The labels below are the till's English texts; the till shows them in its own language.

**A. Scan the code at the basket.** With goods in the cart, the cashier scans a barcode of the whole code.

1. The till recognizes the code by its prefix. When the card holds more than what is owed, it opens the dialog "Redeem wallet" with two choices: "Use cart amount" and "Use full balance".
2. "Use cart amount" puts the card on the cart as a payment line for what is owed.
3. The cashier finishes the sale. The card's balance goes down at that moment: a card of 100 reads `"80"` after a sale of 20.

A card that holds as much as what is owed, or less, goes onto the cart with its whole balance, without the dialog.

**B. Choose the card type in the payment dialog and type the code.**

1. The cashier opens the payment dialog and picks the card type by its name, "Gift Card", in the list of payment methods.
2. The dialog shows the field "Scan or enter gift card code", with the card type's prefix above it (`Gift Card · GFT`).
3. The cashier types the code and presses "Pay". The card pays what is owed and the sale is finished: a card of 500 reads `"480"` after a sale of 20.

The field takes the whole code (`GFT-3GGL-L2DV-V8D8`) and the body alone without dashes (`YFKXFBV7KSHK` for the card `GFT-YFKX-FBV7-KSHK`).

**A card that holds less than what is owed** pays what it has, and the cashier takes the rest another way. With a card of 15 and a sale of 20, in way B:

1. The first "Pay" takes nothing: the dialog shows "Available Balance: 15 kr" and sets the amount to 15.
2. The second "Pay" takes 15 from the card. The cart shows the payment and 5 left to pay.
3. The cashier takes the rest with another payment method. The receipt has two payments.

After that sale the card reads `"status": "redeemed"` and `"available": "0"`. **A card that holds more than what is owed** keeps the rest: 500, then 480, and it stays `active`.

The cashier scanned or typed the code and the card paid.

---

## Step 6: Follow the Balance

The balances below are the ones after the sales of step 5.

### By key

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/fc381395c6c70a4619c676b66f00d1d7~just(walletId,maskedCode,status,balance)"
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "walletId": "10000001",
  "maskedCode": "***-****-****-V8D8",
  "status": "active",
  "balance": {
    "@type": "wallet balance",
    "available": "480",
    "currency": "SEK",
    "validThru": "2028-11-25T10:39:41.318Z",
    "status": "active"
  }
}
```

Only the balance:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/wallets/fc381395c6c70a4619c676b66f00d1d7/balance"
```

The answer is `200`:

```json
{
  "@type": "wallet balance",
  "available": "480",
  "currency": "SEK",
  "validThru": "2028-11-25T10:39:41.318Z",
  "status": "active"
}
```

Before the sale of 20 the same request answers `"available": "500"`.

### By code

For a code that the card type made, read out by the customer. A card issued under a number of your own is read by its key ([After the Move](#after-the-move)). The request needs `wallet:write` and answers an array, `[]` when no card has the code.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets~where(code=GFT-3GGL-L2DV-V8D8)~just(identifiers,status,balance)"
```

The answer is `200`:

```json
[
  {
    "@type": "wallet",
    "identifiers": {
      "@type": "wallet identifiers",
      "key": "fc381395c6c70a4619c676b66f00d1d7",
      "walletId": "10000001"
    },
    "status": "active",
    "balance": {
      "@type": "wallet balance",
      "available": "480",
      "currency": "SEK",
      "validThru": "2028-11-25T10:39:41.318Z",
      "status": "active"
    }
  }
]
```

Send the whole stored code, prefix and dashes included, in upper case. The body alone, the code without dashes and the code in lower case each match nothing; the shorter forms of step 5 are the till's own.

### Every card of one type

The request needs `integrations:read` beside the wallet scope. The answer below is from before the sales.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets~where(provider/providerId=com.heads.gift-card)~just(walletId,maskedCode,status,balance)"
```

The answer is `200`:

```json
[
  {
    "@type": "wallet",
    "walletId": "10000001",
    "maskedCode": "***-****-****-V8D8",
    "status": "active",
    "balance": { "@type": "wallet balance", "available": "500", "currency": "SEK", "validThru": "2028-11-25T10:39:41.318Z", "status": "active" }
  },
  {
    "@type": "wallet",
    "walletId": "10000002",
    "maskedCode": "***-****-****-KSHK",
    "status": "active",
    "balance": { "@type": "wallet balance", "available": "250", "currency": "SEK", "validThru": "2028-11-25T10:39:41.403Z", "status": "active" }
  }
]
```

To count instead, `GET /v1/wallets~where(status=active)~count` answers a number.

### An emptied card

The card of step 5 that paid 15 out of 15:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/c14d35557d6229dcaa335af0d5538f5a~just(walletId,status,balance)"
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "walletId": "10000009",
  "status": "redeemed",
  "balance": { "@type": "wallet balance", "available": "0", "currency": "SEK", "validThru": "2028-11-25T10:48:33.353Z", "status": "redeemed" }
}
```

### The history of a card

`transactions` lists what has happened to a card's balance, oldest first: the issue, top-ups, payments, refunds onto the card, a buy-back, a cancellation and the expiry. `wallet:read` is enough. The card below was issued with 500, topped up with 100, and paid 100 of an order.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/fe58b38bd4333faed12c6dbbd2b187b1/transactions"
```

The answer is `200`:

```json
[
  { "@type": "wallet transaction", "timestamp": "2026-12-22T02:14:27.245Z", "amount": "500", "type": "issuance", "reason": "sale" },
  { "@type": "wallet transaction", "timestamp": "2026-12-22T02:14:29.327Z", "amount": "100", "type": "issuance", "reason": "top_up" },
  { "@type": "wallet transaction", "timestamp": "2026-12-22T02:14:31.000Z", "amount": "-100", "type": "redemption", "reason": "redemption" }
]
```

| Member | What it holds |
|---|---|
| `timestamp` | When the transaction happened. An expiry is dated at the card's expiry, or at the card's last transaction when that is later |
| `amount` | The amount, in the card's currency. Positive when it adds to the balance, negative when it draws from it |
| `type` | `issuance` (sold, issued, activated or topped up), `redemption` (paid with), `redemption_reversal` (a payment refunded onto the card), `repurchase` (the balance bought back from the holder) or `breakage` (the balance cancelled or expired) |
| `reason` | The kind within the type, such as `sale`, `store_credit`, `promotion`, `activation`, `top_up`, `cancellation` or `expiration`. Other values occur |
| `receipt` | The receipt the transaction was made on, when it was made in a sale at a till. Ask for it with `~with(receipt)`. `null` for a transaction that was not made in a sale at a till |

What each request of this page adds to the list:

| Request | `type` | `reason` |
|---|---|---|
| `wallets/issue` | `issuance` | `sale`, or the `reason` of the issue request |
| `addFunds` | `issuance` | `top_up` |
| A payment of an order with the card ([`createWalletPayment`](../../reference/working-with/orders.md#available-actions)) | `redemption` | `redemption` |
| That payment refunded onto the card (`createWalletPayment` with `"action": "Credit"`) | `redemption_reversal` | `redemption_reversal` |
| `repurchase` | `repurchase` | The `reason` written to the action |
| `cancel` | `breakage` | `cancellation` |

A refund onto a card is of the whole payment: an `amount` below it answers `400` `Partial refund-to-wallet is not supported. Refund amount must equal the original wallet payment (100).`

The amounts add up to `balance.available`: 500 + 100 − 100 is the 500 the card holds.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/fe58b38bd4333faed12c6dbbd2b187b1~just(balance,issuedAt,lastUsedAt)"
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "balance": {
    "@type": "wallet balance",
    "available": "500",
    "currency": "SEK",
    "validThru": "2028-12-21T02:14:27.246Z",
    "status": "active"
  },
  "issuedAt": "2026-12-22T02:14:27.245Z",
  "lastUsedAt": "2026-12-22T02:14:31.000Z"
}
```

- `transactions`, `issuedAt` and `lastUsedAt` are not in a plain read of a wallet. Ask for them with `~with(transactions,issuedAt,lastUsedAt)`, or read the list at `/transactions`.
- The list takes filters: `GET /v1/wallets/<key>/transactions~where(type=redemption)` answers the payments alone. So does the collection: `GET /v1/wallets~where(lastUsedAt>2026-12-22T00:00:00Z)` lists the cards whose balance changed after that instant.
- The timestamp of a payment is the `timestamp` the payment was recorded with.
- An unactivated card reads `"issuedAt": null` and `"transactions": []`.
- The list is read-only: a `PATCH` of the wallet with `transactions` answers `200` and changes nothing.

### The receipt of the sale

A payment made with a card is a payment line on the receipt whose `method` is the card type's method id. Its `means` names the card and is asked for with `~with(means)`. The request needs a scope that reads receipts, such as `retail:read`.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/receiptID=EXA00000000001~just(identifiers,totalAmount,payments~with(means))"
```

The answer is `200`:

```json
{
  "@type": "receipt",
  "identifiers": {
    "@type": "receipt identifiers",
    "key": "d4b1fd5668a69d9c1ae31f9bef0c9e17",
    "receiptID": "EXA00000000001"
  },
  "totalAmount": "20",
  "payments": [
    {
      "@type": "payment",
      "identifiers": {
        "@type": "payment identifiers",
        "key": "34de2cd99520e31ebddb0c3d9a86f7a4",
        "transactionId": "af05c583-3c01-4f31-8d99-10c0f02e7d63"
      },
      "paymentType": "PAYMENT",
      "method": "com.heads.gift-card",
      "amount": "20",
      "currencyCode": "SEK",
      "means": {
        "@type": "wallet payment means",
        "identifiers": {
          "@type": "common identifiers",
          "key": "e4e13bf09a40130e6c1c5b7f10070a1d"
        },
        "title": "Gift Card **** V8D8",
        "walletId": "10000001",
        "providerId": "com.heads.gift-card",
        "provider": "Gift Card",
        "maskedCode": "***-****-****-V8D8",
        "validThru": "2028-11-25T10:39:41.318Z"
      }
    }
  ]
}
```

| Member of `means` | What it holds |
|---|---|
| `walletId` | The card's serial number at its provider. Together with `providerId` it identifies the card |
| `providerId` | The card type's provider id |
| `title` | A text for display: the card type's name and the last four characters of the code |
| `provider` | The display name recorded with the payment. For a gift card it is the name of the card type's integration, which can differ from the wallet provider's `name` |
| `maskedCode` | The masked code. Safe to show |
| `validThru` | The expiry as recorded when the card first paid. The card's current expiry is `balance.validThru` on the wallet |

A sale that a card and another method pay together has two payment lines: the card's, with its `means`, and the other method's.

The same `means` reads on a payment record and in `/v1/payment-means`, for a payment at a till and for a payment of an order through the API alike. Two filters find the payments of a card or of a card type:

```bash
# The payment records of one card
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/payment-records~where(means/walletId=10000021)"

# The means of every card of one card type that has paid
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/payment-means~where(providerId=com.heads.gift-card)"
```

The second answers `200`, one element per card that has paid:

```json
[
  {
    "@type": "wallet payment means",
    "identifiers": {
      "@type": "common identifiers",
      "key": "4df1969573ad32f033d3696feb617609"
    },
    "title": "Gift Card **** MBRK",
    "walletId": "10000021",
    "providerId": "com.heads.gift-card",
    "provider": "Gift Card",
    "maskedCode": "***-****-****-MBRK",
    "validThru": "2028-12-21T02:14:27.246Z"
  }
]
```

`walletId` is counted per card type: filter the payment records by `means/providerId` as well when you have more than one card type.

From a receipt's payment line to the wallet, filter by provider and then by `walletId`. The request needs `integrations:read` beside the wallet scope and answers an array with the one wallet:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets~where(provider/providerId=com.heads.gift-card)~where(walletId=10000001)"
```

You can read what is left, by key or by code.

---

## Top Up, Cancel, Buy Back

A wallet has four actions. Each is run by a `PATCH` of the wallet with `{"actions": {"<action>": <value>}}`, and each needs `wallet:write`.

| Action | Written as | What it does |
|---|---|---|
| `addFunds` | `{"amount": "100"}` | Adds the amount to the balance of an active card |
| `cancel` | `true` | Ends the card: `status` `cancelled`, balance `0`. What was left is written off |
| `repurchase` | `{"reason": "…"}` | Buys the card back: `status` `closed`, balance `0`. What was left is the holder's, and paying it out is yours to do |
| `checkBalance` | `true` | Asks the card's provider for the balance and stores nothing |

The answer to the `PATCH` is the wallet as it is after the action: `status` and `balance` are the ones a read made right after answers.

### Top up

A card type takes top-ups when its wallet provider reads `"supportsAddFunds": true`. A provider is made with `false`. Set it once, with the scope `integrations`:

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/wallet-providers/providerId=com.heads.gift-card" \
  -H "Content-Type: application/json" \
  -d '{"supportsAddFunds": true}'
```

The answer is `200` with `"supportsAddFunds": true`. Until then a top-up is not taken: the request fails with a server error, in a `PATCH` of the wallet and at the action's own address, and the card keeps its balance and its history. Do not send it again; set the member first.

The card of [The history of a card](#the-history-of-a-card), right after its issue with 500:

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/fe58b38bd4333faed12c6dbbd2b187b1" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"addFunds": {"amount": "100"}}}'
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "identifiers": {
    "@type": "wallet identifiers",
    "key": "fe58b38bd4333faed12c6dbbd2b187b1",
    "walletId": "10000021"
  },
  "walletId": "10000021",
  "code": "GFT-S987-UY5P-MBRK",
  "maskedCode": "***-****-****-MBRK",
  "status": "active",
  "isIssued": true,
  "provider": { "…": "…" },
  "balance": {
    "@type": "wallet balance",
    "available": "600",
    "currency": "SEK",
    "validThru": "2028-12-21T02:14:27.246Z",
    "status": "active"
  },
  "actions": { "@type": "wallet actions" }
}
```

The card holds 600. Its history has a new entry of `type` `issuance` and `reason` `top_up`, and the expiry is unchanged.

A top-up is not held to the card type's `maxCardValue`: the limit is checked when a card is issued. A card of 4900 on a card type with a limit of 5000 takes a top-up of 200 and holds 5100.

### Cancel

`cancel` is for a card that must not pay any longer: a lost card, a card issued by mistake. The card of this example was issued with 80.

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/1238dd80b0b80cc67fd28ed34b2bb31e" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"cancel": true}}'
```

The answer is `200`, here without `identifiers`, `code` and `provider`:

```json
{
  "@type": "wallet",
  "walletId": "10000023",
  "maskedCode": "***-****-****-Z793",
  "status": "cancelled",
  "isIssued": true,
  "balance": {
    "@type": "wallet balance",
    "available": "0",
    "currency": "SEK",
    "validThru": "2028-12-21T02:14:34.675Z",
    "status": "cancelled"
  },
  "actions": { "@type": "wallet actions" }
}
```

The history of the card ends with the amount written off:

```json
[
  { "@type": "wallet transaction", "timestamp": "2026-12-22T02:14:34.673Z", "amount": "80", "type": "issuance", "reason": "sale" },
  { "@type": "wallet transaction", "timestamp": "2026-12-22T02:14:35.731Z", "amount": "-80", "type": "breakage", "reason": "cancellation" }
]
```

### Buy back

`repurchase` is for a holder who gets the money back. The action closes the card and records the buy-back; it pays nothing out and makes no payment. Pay the holder yourself, and record that payment where your books need it. The card of this example is active and inside its validity, and was issued with 300.

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/9cd4cbb9106b98cec35d44ffb526efae" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"repurchase": {"reason": "customer-request"}}}'
```

The answer is `200`, here without `identifiers`, `code` and `provider`:

```json
{
  "@type": "wallet",
  "walletId": "10000022",
  "maskedCode": "***-****-****-E7J3",
  "status": "closed",
  "isIssued": true,
  "balance": {
    "@type": "wallet balance",
    "available": "0",
    "currency": "SEK",
    "validThru": "2028-12-21T02:14:32.553Z",
    "status": "closed"
  },
  "actions": { "@type": "wallet actions" }
}
```

The history of the card ends with the amount bought back, under the reason you sent:

```json
[
  { "@type": "wallet transaction", "timestamp": "2026-12-22T02:14:32.552Z", "amount": "300", "type": "issuance", "reason": "sale" },
  { "@type": "wallet transaction", "timestamp": "2026-12-22T02:14:33.610Z", "amount": "-300", "type": "repurchase", "reason": "customer-request" }
]
```

`cancel` and `repurchase` both end the card for good, and the card keeps its code. They differ in who keeps the money: after `cancel` it is yours (`breakage`), after `repurchase` it is the holder's.

### Check the balance

`checkBalance` answers the balance at its own address:

```bash
curl -X PUT -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/fe58b38bd4333faed12c6dbbd2b187b1/actions/checkBalance" \
  -H "Content-Type: application/json" \
  -d 'true'
```

The answer is `200`:

```json
{
  "balance": {
    "available": "500",
    "currency": "SEK",
    "validThru": "2028-12-21T02:14:27.246Z",
    "status": "active"
  }
}
```

Inside a `PATCH` of the wallet the action answers the whole wallet, and a `GET` of the address answers `null`. For a card of a native card type the answer is the stored balance, the same as `GET /v1/wallets/<key>/balance`.

### An action at its own address

Every action has an address, `/v1/wallets/<key>/actions/<action>`, that takes the action's value in a `PUT` or a `POST`. Here for a card of another card type, so that the books of the next section stay as they are:

```bash
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/4b1d0c7e9a3f52e86d7c1a0b9e8f2d35/actions/addFunds" \
  -H "Content-Type: application/json" \
  -d '{"amount": "25"}'
```

The answer is `204` without a body, and the card is topped up. The status of a call at an action's address is not the outcome: read the wallet afterwards. Use the `PATCH` of the wallet when you want the new balance in the answer.

### When an action is refused

Each of these is a `400` with the text in `details`, and the card is unchanged:

| Request | `details` |
|---|---|
| `addFunds` with an `amount` of `0` or below | `Amount must be greater than zero` |
| `addFunds` without an `amount` | `Amount is required for addFunds` |
| `addFunds`, `cancel` or `repurchase` on a card that is not active | `Wallet is not active (status: unactivated)`, with the card's status: `unactivated`, `closed` or `cancelled` |
| `addFunds` or `repurchase` on an active card past its `validThru` | `Wallet has expired` |

`cancel` on an active card past its `validThru` is not taken either: the request fails with a server error, and the card stays `active` with its balance and its history. Do not send it again.

You can top a card up, end it, and buy it back.

---

## The Books: Liability and Totals

The money on the cards is owed to their holders. Two reads follow it: the liability records list every movement, and the wallet provider holds the card type's totals. The numbers of this section are of a card type whose only cards are the four of the sections above:

| Card | What happened to it |
|---|---|
| `10000021` | Issued with 500, topped up with 100, paid 100 of an order |
| `10000022` | Issued with 300, bought back |
| `10000023` | Issued with 80, cancelled |
| `10000024` | Issued from the product at 500, not sold yet |

### The liability records

`/v1/wallet-liability-records` holds one record per issue, top-up, payment, refund onto a card, buy-back and write-off. CommerceOS makes the records; the collection takes no write. `wallet:read` reads it.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallet-liability-records~where(providerId=com.heads.gift-card)~orderBy(timestamp)~just(timestamp,totalIssued,totalRedeemed,totalRedemptionReversed,totalRepurchased,totalBreakage)"
```

The answer is `200`:

```json
[
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:27.245Z", "totalIssued": "500", "totalRedeemed": "0", "totalRedemptionReversed": "0", "totalRepurchased": "0", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:29.327Z", "totalIssued": "100", "totalRedeemed": "0", "totalRedemptionReversed": "0", "totalRepurchased": "0", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:31.000Z", "totalIssued": "0", "totalRedeemed": "100", "totalRedemptionReversed": "0", "totalRepurchased": "0", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:32.552Z", "totalIssued": "300", "totalRedeemed": "0", "totalRedemptionReversed": "0", "totalRepurchased": "0", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:33.610Z", "totalIssued": "0", "totalRedeemed": "0", "totalRedemptionReversed": "0", "totalRepurchased": "300", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:34.673Z", "totalIssued": "80", "totalRedeemed": "0", "totalRedemptionReversed": "0", "totalRepurchased": "0", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:35.731Z", "totalIssued": "0", "totalRedeemed": "0", "totalRedemptionReversed": "0", "totalRepurchased": "0", "totalBreakage": "80" }
]
```

Seven events made seven records. The unactivated card made none: it owes nothing until it is sold.

| Member | What it holds |
|---|---|
| `identifiers.key` | The record's key: `GET /v1/wallet-liability-records/<key>` |
| `timestamp` | When the record was made |
| `providerId` | The id of the wallet provider of the record's wallets |
| `currencyCode` | The currency of the record's amounts |
| `totalIssued` | The amount issued onto wallets. A top-up counts here |
| `totalRedeemed` | The amount paid with wallets |
| `totalRedemptionReversed` | The amount refunded back onto wallets |
| `totalRepurchased` | The amount of wallet balance bought back |
| `totalBreakage` | The amount of wallet balance written off, by expiration or cancellation |
| `provider` | The wallet provider. With `~with(provider)`; resolves only when the credential also has `integrations:read`, and is `null` otherwise |
| `counterparty` | The store or company on whose books the liability sits. With `~with(counterparty)`; resolves only when the credential also reads agents, and is `null` otherwise |
| `receiptId` | The receipt id of the receipt the record belongs to, when it was made at a till; `null` otherwise. With `~with(receiptId)` |
| `items` | One item per wallet event of the record. With `~with(items)` |

A plain read answers the members from `identifiers` to `totalBreakage`. The record of the payment, with its items:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallet-liability-records/69c0afbf82e90f2f8f92a99499eae921~with(items)"
```

The answer is `200`:

```json
{
  "@type": "wallet liability record",
  "identifiers": {
    "@type": "common identifiers",
    "key": "69c0afbf82e90f2f8f92a99499eae921"
  },
  "timestamp": "2026-12-22T02:14:31.000Z",
  "providerId": "com.heads.gift-card",
  "currencyCode": "SEK",
  "totalIssued": "0",
  "totalRedeemed": "100",
  "totalRedemptionReversed": "0",
  "totalRepurchased": "0",
  "totalBreakage": "0",
  "items": [
    {
      "@type": "wallet liability record item",
      "wallet": { "@type": "wallet", "identifiers": { "key": "fe58b38bd4333faed12c6dbbd2b187b1", "walletId": "10000021" }, "…": "…" },
      "walletId": "10000021",
      "providerId": "com.heads.gift-card",
      "maskedCode": "***-****-****-MBRK",
      "intent": "redemption",
      "reason": "redemption",
      "amount": "100",
      "paymentTransactionId": "PAY-7001"
    }
  ]
}
```

| Member of an item | What it holds |
|---|---|
| `wallet` | The wallet the event touches |
| `walletId` | The card's serial number at its provider. Unique only within `providerId` |
| `providerId` | The id of the wallet's provider |
| `maskedCode` | The masked code |
| `intent` | What the event did: `issuance`, `redemption`, `redemption_reversal`, `repurchase`, `breakage` or `unknown` |
| `reason` | Why, within the intent, such as `sale`, `top_up`, `expiration` or `cancellation` |
| `amount` | The amount the event moved. Not signed: the intent says which way |
| `externalTransactionId` | The provider's transaction id for the event, if any. An issue and a top-up carry one |
| `paymentTransactionId` | The transaction id of the payment record of a payment or of a refund onto a card: the id by which `/v1/payment-records` finds the payment |

**Read the records made after your last run** with `/after/<instant>`; `/before/<instant>` reads the older ones. Both leave out a record made at the instant itself.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallet-liability-records/after/2026-12-22T02:14:31Z~where(providerId=com.heads.gift-card)~just(timestamp,totalIssued,totalRedeemed,totalRepurchased,totalBreakage)"
```

The answer is `200`, the four records made after the payment:

```json
[
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:32.552Z", "totalIssued": "300", "totalRedeemed": "0", "totalRepurchased": "0", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:33.610Z", "totalIssued": "0", "totalRedeemed": "0", "totalRepurchased": "300", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:34.673Z", "totalIssued": "80", "totalRedeemed": "0", "totalRepurchased": "0", "totalBreakage": "0" },
  { "@type": "wallet liability record", "timestamp": "2026-12-22T02:14:35.731Z", "totalIssued": "0", "totalRedeemed": "0", "totalRepurchased": "0", "totalBreakage": "80" }
]
```

The collection is read-only. A `POST` makes no record, a `PATCH` of a record answers `200` and changes nothing, and a `DELETE` answers `200` with `"deletedCount": 0`.

### The card type's totals

The wallet provider holds five totals over every card of the card type, in every store. They are computed when they are read. The request needs `integrations:read`; under a wallet scope alone the provider answers `404`.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallet-providers/providerId=com.heads.gift-card~just(supportsPartialRedemption,walletsIssued,totalIssued,totalDebited,totalCredited,outstandingLiability)"
```

The answer is `200`:

```json
{
  "@type": "wallet provider",
  "supportsPartialRedemption": true,
  "walletsIssued": 4,
  "totalIssued": "1380",
  "totalDebited": "480",
  "totalCredited": "0",
  "outstandingLiability": "500"
}
```

| Member | What it holds | In the example |
|---|---|---|
| `walletsIssued` | The number of wallets of this provider that are issued | 4: an unactivated card counts |
| `totalIssued` | The sum of the initial amounts of the issued wallets | 500 + 300 + 80 + 500. The top-up of 100 is not in it, and the unactivated card's 500 is |
| `totalDebited` | Everything paid out of the balances: payments, buy-backs and write-offs | 100 + 300 + 80 |
| `totalCredited` | Everything refunded back onto the balances | 0 |
| `outstandingLiability` | The balance left on the cards | 500, on card `10000021` |
| `supportsPartialRedemption` | Whether a card of this type can pay less than its whole balance. When `false`, the till applies the whole balance at once | `true` |

None of the six is in a plain read of the provider. The five totals take no write: a `PATCH` that names one answers `200` and the total reads as before. `supportsPartialRedemption` is written with a `PATCH` under the scope `integrations`; a value that is no boolean is a `400` with `@type` `failed coercion`.

### Reconcile the two

`outstandingLiability` is what the liability records add up to: issued, less redeemed, plus refunded back, less bought back, less written off. In the example 980 − 100 + 0 − 300 − 80 = 500. It is not `totalIssued` less `totalDebited`: `totalIssued` leaves the top-ups out and counts cards that are not sold yet.

A finance integration that follows the liability reads the records made after its last run from `/after/<instant>`, books each by its five totals, and matches a payment to `/v1/payment-records` by the item's `paymentTransactionId`. One card's side of the same movements is its [history](#the-history-of-a-card).

You can follow what the card type owes, movement by movement and in total.

---

## Cards the Customers Already Hold

This section is for a move from another gift card system, and for cards that were printed with their numbers before they are issued. The customers hold those cards, so each card is issued under the number printed on it. The request is the one of [step 3](#step-3-issue-a-card) with two more members: `code` names the number, and `validThru` names the expiry when the card has one of its own.

The card type is made and allowed on the tills as in steps 1 and 2. The examples use the card type of this page, and cards with numbers of 18 digits.

### Tell the Card Type Which Numbers Are Cards

A card type takes a number of yours only when its wallet provider has a `barcodePattern` that accepts the number. The pattern is a regular expression. The request needs the scope `integrations`.

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/wallet-providers/providerId=com.heads.gift-card" \
  -H "Content-Type: application/json" \
  -d '{"barcodePattern": "^\\d{18}$"}'
```

The answer is `200`:

```json
{
  "@type": "wallet provider",
  "identifiers": {
    "@type": "wallet provider identifiers",
    "key": "56961453415866638a0db6a10392b15e",
    "providerId": "com.heads.gift-card"
  },
  "providerId": "com.heads.gift-card",
  "barcodePattern": "^\\d{18}$"
}
```

- The pattern is matched against the number in its stored form: upper case, without spaces and dashes ([How to Write the Number and the Date](#how-to-write-the-number-and-the-date)).
- Anchor the pattern at both ends, as here, so that it accepts numbers of exactly 18 digits.
- Check that the answer has `barcodePattern`. With `integrations:read` alone the request answers `200` and stores nothing ([gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)); under a wallet scope alone it answers `404`.
- A pattern that is no regular expression is refused with a `400`, and the provider keeps the pattern it had.
- `validThru` needs no pattern: a card type without one takes an expiry.

Before this request, an issue request with a `code` answers `400` `The provider's barcodePattern does not accept the code`.

Your card type takes numbers of 18 digits.

### Issue a Card Under Its Number

Send the number as a string, and the expiry as an instant with a zone. The request needs `wallet:write`, as every issue.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallets/issue" \
  -H "Content-Type: application/json" \
  -d '{
    "provider": {"identifiers": {"providerId": "com.heads.gift-card"}},
    "amount": "350.00",
    "code": "224548634817671001",
    "validThru": "2027-03-31T21:59:59Z"
  }'
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "identifiers": {
    "@type": "wallet identifiers",
    "key": "fa63dd6ac92dc6323737df4b40fbdb6c",
    "walletId": "10000015"
  },
  "walletId": "10000015",
  "code": "224548634817671001",
  "maskedCode": "**************1001",
  "status": "active",
  "isIssued": true,
  "provider": {
    "@type": "wallet provider",
    "identifiers": {
      "@type": "wallet provider identifiers",
      "key": "56961453415866638a0db6a10392b15e",
      "providerId": "com.heads.gift-card"
    },
    "providerId": "com.heads.gift-card"
  },
  "balance": {
    "@type": "wallet balance",
    "available": "350",
    "currency": "SEK",
    "validThru": "2027-03-31T21:59:59.000Z",
    "status": "active"
  }
}
```

- `code` is the number, without the card type's prefix. Check that it is the number you sent.
- `balance.validThru` is the expiry you sent. Without `validThru` in the request, the card type's `validityDays` decides, as for every other card.
- Store the `key` beside the number. The key is how you read the card later ([After the Move](#after-the-move)).
- `recipientName`, `recipientEmail` and `reason` work as in step 3.
- A card issued under a number has no PIN, whatever the card type's `pinThreshold`.

The same request sent again answers `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "The code belongs to another wallet"
}
```

No second card is made. A number that a card has is refused however it is written, and whatever card type the card is of.

The card `224548634817671001` exists with 350 SEK and expires on 31 March 2027.

### Many Cards in One Request

An array makes one card per element, in the order sent, as in [Issuing Many Cards](#issuing-many-cards).

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallets/issue" \
  -H "Content-Type: application/json" \
  -d '[
    {"provider": {"identifiers": {"providerId": "com.heads.gift-card"}}, "amount": "120.00", "code": "224548634817671019", "validThru": "2027-06-30T21:59:59Z"},
    {"provider": {"identifiers": {"providerId": "com.heads.gift-card"}}, "amount": "80.00", "code": "224548634817671027", "validThru": "2026-12-31T22:59:59Z"}
  ]'
```

The answer is `200`:

```json
[
  { "@type": "wallet", "identifiers": { "key": "a053eebb34738490f83a595e24ffb7fc", "walletId": "10000016" }, "walletId": "10000016", "code": "224548634817671019", "maskedCode": "**************1019", "status": "active", "balance": { "@type": "wallet balance", "available": "120", "currency": "SEK", "validThru": "2027-06-30T21:59:59.000Z", "status": "active" }, "…": "…" },
  { "@type": "wallet", "identifiers": { "key": "a606f41e55dfde6bcc7fa7b3805d0a8b", "walletId": "10000017" }, "walletId": "10000017", "code": "224548634817671027", "maskedCode": "**************1027", "status": "active", "balance": { "@type": "wallet balance", "available": "80", "currency": "SEK", "validThru": "2026-12-31T22:59:59.000Z", "status": "active" }, "…": "…" }
]
```

- One refused element refuses the whole request. An array whose second element names `224548634817671001`, the card issued above, answers `400` `The code belongs to another wallet`, and the card of its first element does not exist.
- The `400` does not say which element it was. To find the card, send the elements of the refused array one at a time.
- Send some hundreds of cards per request.
- An element without a `code` gets a code of the card type's making. Check that every row of your file has a number before you send it.

A request of many cards makes all of them or none.

### How to Write the Number and the Date

**The number.** `code` is a string. The card is stored under the number in upper case, without spaces, tabs, line ends and dashes, and without the card type's own prefix when the prefix is written with its dash. The pattern must accept that stored form, and the stored form is 8 to 256 characters long.

| Sent as `code` | The answer |
|---|---|
| `"224548634817671001"` | `200`, the card's `code` is `224548634817671001` |
| `"2245 4863 4817 6710 35"` | `200`, `224548634817671035` |
| `"2245-4863-4817-6700-27"` | `200`, `224548634817670027` |
| `"GFT-224548634817671043"` (the card type's prefix and its dash) | `200`, `224548634817671043` |
| `"gft-224548634817670045"` | `200`, `224548634817670045` |
| `"000000000000000019"` | `200`, `000000000000000019`: leading zeros are kept |
| `"GFT224548634817670036"` (the prefix without its dash), `"ZZZ-224548634817670072"` (another prefix) | `400` `The provider's barcodePattern does not accept the code` |
| `"22454863481767109"` (17 digits) | `400` `The provider's barcodePattern does not accept the code` |
| `224548634817671050` (a JSON number) | `400` `failed coercion` ([When a Request Is Refused](#when-a-request-is-refused)). A JSON number of 18 digits has lost its last digits before it arrives |
| left out, `null`, `""` | `200`, a code the card type makes: `GFT-P8TT-CA47-VEQP` |

**The date.** `validThru` is an instant, later than now. Send the last second the card is good, with a zone: a card good through 31 March 2027 in Sweden is `2027-03-31T23:59:59+02:00`.

| Sent as `validThru` | The answer |
|---|---|
| `"2027-03-31T21:59:59Z"` | `200`, the card's `validThru` is `2027-03-31T21:59:59.000Z` |
| `"2027-03-31T23:59:59+02:00"` | `200`, `2027-03-31T21:59:59.000Z` |
| `"2027-03-31"` (a date alone) | `200`, `2027-03-31T00:00:00.000Z`: the card ends as that day begins, in UTC |
| `"2099-12-31T22:00:00"` (no zone) | `200`, read in the zone of the server. Send a zone |
| `"2020-01-01T00:00:00Z"` (not later than now) | `400` `validThru must be later than now` |
| `"next year"` | `400` `failed coercion` ([When a Request Is Refused](#when-a-request-is-refused)) |
| left out, `null` | `200`, the card type's `validityDays` decides |

No value of `validThru` says "never". For a card that never expires, use a card type without `validityDays`, or send a far date: `"9999-12-31T23:59:59Z"` is stored as sent, and the card pays.

### At the Till

A card issued under its number is taken the two ways of [step 5](#step-5-at-the-till).

- **Scanned at the basket.** With goods in the cart, the cashier scans the card. The till opens the dialog "Redeem wallet" with "Use cart amount" and "Use full balance", and the card pays: a card of 350 reads `"330"` after a sale of 20.
- **Typed in the payment dialog.** The cashier picks "Gift Card", types the digits alone in "Scan or enter gift card code" and presses "Pay". The same card reads `"310"` after a second sale of 20.

**A number that no card has.** While the pattern is set, the till reads a scanned number that the pattern accepts as a pre-printed card that is about to be sold. It answers "Choose the gift card product first, then scan the card" and puts nothing on the cart or, where the stores sell this card type, offers the number for sale as a new card. So this message at a till means: no card has this number. The card was not moved, or the number was misread. Typed in the payment dialog, such a number answers "Payment declined: Card not found."

**Clearing the pattern after the move.** When every card is moved, you can clear the pattern:

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/wallet-providers/providerId=com.heads.gift-card" \
  -H "Content-Type: application/json" \
  -d '{"barcodePattern": null}'
```

The answer is `200`:

```json
{
  "@type": "wallet provider",
  "identifiers": {
    "@type": "wallet provider identifiers",
    "key": "56961453415866638a0db6a10392b15e",
    "providerId": "com.heads.gift-card"
  },
  "providerId": "com.heads.gift-card"
}
```

- The moved cards are taken as before, scanned and typed, and read as before.
- A scanned number that no card has answers as any unknown barcode: "224548634817679999 is not a valid product, mobile device, receipt or order."
- An issue request with a `code` answers `400` `The provider's barcodePattern does not accept the code` until the pattern is set again.
- Clear the pattern only if the cards scan as the stored number, as a barcode of digits does. A barcode that reads with spaces, dashes, lower-case letters or the card type's prefix finds its card only while the pattern is set.
- Leave the pattern in place if the stores sell pre-printed cards of this type.

The cashier scans or types the old card and it pays.

### After the Move

**A number is issued once.** A card that is cancelled or bought back keeps its number: an issue request with that number answers `400` `The code belongs to another wallet`.

**The number and the expiry stay as issued.** No request changes them, and no request removes a card. A `PATCH` of the wallet with `validThru` or `code` answers `200`, and the wallet reads as before. A new `validityDays` on the card type changes the cards issued after it, not the ones issued before. A card moved with a wrong number or a wrong date stays as it is, so try the move on a test instance first, and check a few cards at a till before the real one.

**Read a moved card by its key**, the one you stored from the issue answer:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/wallets/fa63dd6ac92dc6323737df4b40fbdb6c~just(walletId,maskedCode,status,initialAmount,validThru,balance)"
```

The answer is `200`:

```json
{
  "@type": "wallet",
  "walletId": "10000015",
  "maskedCode": "**************1001",
  "status": "active",
  "initialAmount": "350",
  "validThru": "2027-03-31T21:59:59.000Z",
  "balance": {
    "@type": "wallet balance",
    "available": "350",
    "currency": "SEK",
    "validThru": "2027-03-31T21:59:59.000Z",
    "status": "active"
  }
}
```

A card of 350 that has paid 20 twice at a till reads `"available": "310"` in the same read.

**To pay an order through the API with such a card** ([`createWalletPayment`](../../reference/working-with/orders.md#available-actions)), name the number as the issue answered it: the digits alone, without spaces and without a prefix. Pay an order that is `Reserved` or approved.

> **Current behavior.** On an order that is `New`, `Unreserved` or `Cancelled` the amount is taken off the card and nothing is settled on the order. It may change. See [Working with Orders → `createWalletPayment` and the order's status](../../reference/working-with/orders.md#createwalletpayment-and-the-orders-status).

You hold a key for every card you moved, and a number cannot be issued twice.

---

## When a Request Is Refused

Each of these is a `400` with the text below in `details`.

| Request | `details` |
|---|---|
| `wallets/issue` with neither `amount` nor `walletProduct`, or with a `walletProduct` that has an open price and no `amount` | `amount is required for wallet issuance` |
| `wallets/issue` with an `amount` of `0` or below, with or without a `walletProduct` | `Invalid amount. Must be a positive number.` |
| `wallets/issue` with a `walletProduct` that names no product, or under a credential that reads no products | `Invalid walletProduct — must match exactly one existing product.` |
| `wallets/issue` with a product that is not a wallet product of the card type | `The product is not a wallet product of this provider.` |
| `wallets/issue` with a `walletProduct` and `"activate": true` | `A wallet linked to a product is always unactivated.` |
| `wallets/issue` with a `walletProduct` that has no price, neither open nor fixed, and no `amount` | `This product requires a price rule with a fixed amount to be set up before issuing wallets.` |
| `wallets/issue` without `provider`, or with the provider named by anything but `providerId` | `A valid provider is required for wallet issuance` |
| `wallets/issue` with a `providerId` no provider has | `No wallet provider found with id 'com.example.nothing'` |
| `wallets/issue` with a `code` the card type's `barcodePattern` does not accept, or for a card type without a pattern | `The provider's barcodePattern does not accept the code` |
| `wallets/issue` with a `code` a card has, however it is written | `The code belongs to another wallet` |
| `wallets/issue` with a `validThru` that is not later than now | `validThru must be later than now` |
| `wallets/issue` with a `code`, for a card type of an external wallet integration | `Only a native wallet provider issues a wallet under a given code` |
| `wallets/issue` with a `validThru`, for such a card type | `Only a native wallet provider issues a wallet with a given validThru` |
| A `barcodePattern` that is no regular expression | `Wallet provider barcodePattern '^(\d{18}$' is not a valid regular expression.` |
| `native-wallet-integrations` without `identifiers.name` | `Missing name` |
| `native-wallet-integrations` with `codeNumeric` and a `codeBodyLength` below 12 | `codeBodyLength must be a whole number from 12 to 32` |
| A new `codePrefix` on a wallet provider that has one | `Wallet provider codePrefix is sealed once set; cannot change from 'GFT' to 'ABC'.` |
| `addFunds` with an `amount` of `0` or below | `Amount must be greater than zero` |
| `addFunds` without an `amount` | `Amount is required for addFunds` |
| `addFunds`, `cancel` or `repurchase` on a card that is not active | `Wallet is not active (status: unactivated)`, with the card's status |
| `addFunds` or `repurchase` on an active card past its `validThru` | `Wallet has expired` |

Three requests fail with a server error and not with a `400`: `wallets/issue` with an `amount` above the card type's `maxCardValue` (`details` `Amount exceeds maximum allowed value of 5000.`, with the card type's limit), `cancel` on an active card past its `validThru`, and `addFunds` on a card whose provider takes no top-ups. No card is made by the first, and the card is unchanged after the other two. Do not send them again.

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "No wallet provider found with id 'com.example.nothing'"
}
```

A refused request makes no card.

A card's number sent as a JSON number, and a `validThru` that is no date, are refused another way: `400` with `@type` `failed coercion`. That answer has no `details`; its `failedCoercions` names the value ([Overview → Error Types](../../reference/overview.md#error-types)). For `"code": 224548634817671050` an entry of `failedCoercions` reads:

```json
{
  "success": false,
  "path": "issue/code",
  "targetType": "strict string",
  "inputValue": 224548634817671040,
  "inputType": "number",
  "message": "The input value was not a valid strict string"
}
```

`inputValue` is not the number that was sent: 18 digits are more than a JSON number holds. For `"validThru": "next year"` the entry has `path` `issue/validThru`, `targetType` `date-time`, `inputType` `string` and `message` `The input value was not a valid date-time`.

---

## Common Pitfalls

1. **The till does not offer the card type.** A card type's payment method is in no POS profile that was there before the card type until you add it ([step 2](#step-2-let-the-tills-take-it)).
2. **A card type made after a POS profile is not in that profile.** Repeat step 2 for every profile, and for every card type you add later.
3. **Name a wallet by its `key` in URLs.** `walletId` is counted per card type, so two card types each have a wallet `10000001`.
4. **`code` is a filter, not an identifier in the path.** Use `~where(code=…)`.
5. **Issue requests are not idempotent.** Two sends are two cards. Only a `code` of your own stops the second.
6. **Finding a card by its code needs `wallet:write`.** Under `wallet:read` the filter matches nothing and no answer has a `code`.
7. **`provider` on a wallet, a filter by provider and `/v1/wallet-providers` need `integrations:read`.**
8. **`currency` in an issue request is ignored.** The card type decides it.
9. **Leave `pinThreshold` out** of a card type whose cards you issue through the API.
10. **Adding the payment method to a profile needs `pos:write` together with `retail:read`.**
11. **An emptied card reads `status` `redeemed` with `available` `"0"`.** A card with money left stays `active`.
12. **Send a card's number as a string.** A JSON number of 18 digits has lost its last digits before it arrives.
13. **A number is issued once.** A card that is cancelled or bought back keeps its number, and no request frees it or changes its expiry. Try a move on a test instance first.
14. **Send the expiry as an instant with a zone.** A date alone ends the card at 00:00 UTC that day.
15. **A card from a product, or with `activate: false`, is `unactivated`.** It has no balance, no `issuedAt` and no transactions, and `addFunds`, `cancel` and `repurchase` refuse it. It becomes active when a till sells it. Issue without both to get a card that pays at once ([Cards Sold From a Product](#cards-sold-from-a-product)).
16. **`repurchase` does not pay the customer.** It closes the card and records the buy-back. Pay the money out yourself.
17. **`cancel` writes the balance off; `repurchase` hands it back.** Both end the card for good. Pick by who keeps the money.
18. **`checkBalance` answers the balance only at its own address.** Inside a `PATCH` of the wallet it answers the whole wallet, and a `GET` of the address answers `null`. To read the balance, `GET /v1/wallets/<key>/balance` is enough.
19. **A top-up needs `supportsAddFunds` on the wallet provider.** A provider is made with `false` ([Top up](#top-up)).
20. **A liability record's `provider` needs `integrations:read` beside the wallet scope.** Under `wallet:read` alone it reads `null`; `providerId` reads under both. The card type's totals are on the wallet provider and need `integrations:read` too.
21. **`totalIssued` less `totalDebited` is not what is owed.** Read `outstandingLiability` ([Reconcile the two](#reconcile-the-two)).

---

<a id="see-also"></a>
## Related

- [Point of Sale](./pos.md#pos-profiles) — POS profiles and terminals.
- [Working with Orders → Available Actions](../../reference/working-with/orders.md#available-actions) — `createWalletPayment`, paying an order through the API with a card.
- [Methods and Actions](../../reference/methods-and-actions.md) — how an action is written, in a `PATCH` and at its own address.
- [Configuration → Installation Flow](./configuration.md#installation-flow) — the same install and configure requests for a payment integration.
- [Credentials](../../reference/credentials.md) — the scope table.
- [Resource Patterns → Array Write Operations](../../reference/resource-patterns.md#array-write-operations) — `add` and the other array operations.
- [Common Gotchas → 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200) — a write under a read-only scope.
