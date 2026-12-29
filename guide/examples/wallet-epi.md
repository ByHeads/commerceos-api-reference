# Wallet EPI Reference

A wallet integration is one kind of EPI (External Partner Interface) integration: your service holds the balance of gift cards, vouchers or bonus checks, and CommerceOS calls it when a card is issued, read, topped up or pays. This page is the contract of the kind. What every kind of integration shares is on [EPI Reference: What Every Integration Shares](epi.md).

The contract is also an OpenAPI 3.1 document: [`wallet-epi/epi-openapi.yaml`](wallet-epi/epi-openapi.yaml) holds every route your integration serves, every member and its meaning, and when CommerceOS makes each call. The calls your integration makes on CommerceOS are those of every kind: [`epi/commerceos-openapi.yaml`](epi/commerceos-openapi.yaml).

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

**Scopes.** The requests of this page to CommerceOS write and read the integration, its configuration and its wallet providers under `integrations`, and issue, read and change cards under `wallet:write`. Your integration's own client needs `me` to read its configuration at `/v1/context`.

> **See also:** [EPI Reference: What Every Integration Shares](epi.md) | [Payment EPI Reference](payment-epi/reference.md) | [Gift Cards and Vouchers](wallets.md) | [Examples Index](../examples.md)

---

## 1. What a Wallet Integration Is

A wallet integration is a payment integration with more. A card pays as any payment method does, through the routes of the payment contract, and seven routes more are for the cards themselves. Your service answers seventeen routes under the `baseUrl` of its record:

| Routes | Where they are described |
|---|---|
| `POST /install`, `POST /uninstall`, `GET /config-schema`, `POST /test` | [Lifecycle Endpoints](epi.md#3-lifecycle-endpoints) of the shared page |
| `GET /methods` | [section 2](#2-get-methods): a wallet integration answers an item of its own |
| `GET /terminals`, `GET /terminals/{terminalId}`, `PUT /payments/{paymentKey}`, `POST /payments/{paymentKey}/transactions`, `POST /payments/{cancellationToken}/cancel` | [Payment EPI Reference](payment-epi/reference.md), which owns them; what a card adds is in [section 4](#4-paying-with-a-wallet) |
| `POST /wallets`, `POST /wallets/{code}`, `POST /wallets/{code}/activate`, `POST /wallets/{code}/add-funds`, `POST /wallets/{code}/cancel`, `POST /wallets/{code}/repurchase`, `POST /wallets/{code}/redeem` | [section 3](#3-the-wallet-calls) |

The shared page has what holds for every kind: the two directions of calls, the context headers, the configuration and its schema, the error body, the calls back to CommerceOS and the steps that connect an integration to a tenant.

On the CommerceOS side the integration is a record on `/v1/wallet-integrations`. A native wallet integration, where CommerceOS keeps the balances itself, is not an EPI integration and calls no service: [Gift Cards and Vouchers](wallets.md) is its page.

## 2. `GET /methods`

**When.** An administrator runs `configure` on a configuration of your integration. CommerceOS first reads `GET /config-schema` again, then this route with the context of that configuration. The request has no body.

Your answer `200`:

```json
[
  {
    "methodId": "com.example.cards",
    "name": "Example Cards",
    "supports": { "incoming": true, "outgoing": true, "reversal": true },
    "requires": { "terminal": false, "specification": false },
    "wallet": {
      "requiresPin": false,
      "supportsIssue": true,
      "supportsActivate": true,
      "supportsAddFunds": true,
      "supportsDeferredRedemption": false,
      "supportsPartialRedemption": true,
      "barcodePattern": "^EXC(\\d{8})$",
      "codePrefix": "EXC"
    }
  }
]
```

For each item CommerceOS keeps a wallet provider and a payment method, both with the item's `methodId` ([section 5](#5-what-commerceos-keeps)).

| Member | Kept on | When absent |
|---|---|---|
| `methodId`, `name` | both | |
| `supports.incoming`, `supports.outgoing`, `supports.reversal` | both | `true` |
| `requires.terminal`, `requires.specification` | the payment method | `false` |
| `allows.availableInPos` | the payment method | `true` |
| `allows.openCashBoxOnUse`, `allows.openCashBoxOnReturn`, `allows.fullAmountFinishesReceipt` | the payment method | `false` |
| `wallet.requiresPin` | the provider | `false` |
| `wallet.supportsTwoPhaseCapture` | the provider | `true` |
| `wallet.supportsIssue`, `wallet.supportsActivate`, `wallet.supportsAddFunds` | the provider | `false` |
| `wallet.supportsDeferredRedemption` | CommerceOS, which answers it on no record | `false` |
| `wallet.supportsPartialRedemption` | the provider | `true` |
| `wallet.barcodePattern`, `wallet.codePrefix` | the provider | no value |

- An item needs `methodId` and `name` alone: the objects `supports`, `requires`, `allows` and `wallet` are optional, and so is each member of them. That differs from a payment integration, whose item must have `supports` and `requires`.
- Every configure writes every member again, with the value of the last column where your answer has none. A flag that an administrator changed on the provider is yours again after the next configure.
- A method that a later answer leaves out stays: its provider and its payment method are not removed.
- An answer outside 2xx fails the configure, as [Errors](epi.md#6-errors) says.

> **Current behavior.** An item without `name`, or without `methodId`, does not fail the configure: the answer is `200`, and a provider and a payment method are made without that member. It may change.

What each member of `wallet` does:

| Member | What it does |
|---|---|
| `supportsPartialRedemption` | Decides what the till takes of a scanned card that holds more than the sale ([section 4](#4-paying-with-a-wallet)) |
| `supportsDeferredRedemption` | With `true`, the till calls [`POST /wallets/{code}/redeem`](#post-walletscoderedeem) at the end of the sale |
| `barcodePattern` | Tells the till which scanned texts are cards of this method ([section 4](#4-paying-with-a-wallet)) |
| `codePrefix` | Kept on the provider beside the pattern |
| `supportsIssue`, `supportsAddFunds` | Kept on the provider. The actions `issue` and `addFunds` of the API reach your integration whatever the two say. The provider's page in the back office offers to issue cards where `supportsIssue` is `true` |
| `requiresPin`, `supportsTwoPhaseCapture`, `supportsActivate` | Kept on the provider, and read through the API |

## 3. The Wallet Calls

Each of the seven wallet calls carries the three [context headers](epi.md#4-context-headers) and `accept: application/json`. Each has a JSON body that arrives as `text/plain;charset=UTF-8`: parse it as JSON whatever the header says. A decimal is a string without trailing zeros: `"500"`, `"100.5"`.

`{code}` in a route is the card's code, percent-encoded. It is the `code` you answered when the card was issued, or what the cashier scanned or typed. [`POST /wallets/{code}/redeem`](#post-walletscoderedeem) is the exception.

A call you cannot carry out answers a non-2xx status with the error body of [Errors](epi.md#6-errors). The message that CommerceOS makes of it is `<code>: <message>`, and each section says where it goes.

| Action of a wallet in the API | Call |
|---|---|
| `issue` on `/v1/wallets` | `POST /wallets` |
| `checkBalance` | `POST /wallets/{code}` |
| `addFunds` | `POST /wallets/{code}/add-funds` |
| `cancel` | `POST /wallets/{code}/cancel` |
| `repurchase` | `POST /wallets/{code}/repurchase` |

[Gift Cards and Vouchers](wallets.md#top-up-cancel-buy-back) owns the actions. In each printed request below the hash is written `<hash>`, the request line has the route without the path of your `baseUrl`, and `X-EPI-Debug-Info` and the headers that every HTTP client sends (`host`, `content-length`, `user-agent` and the like) are left out. The hosts are those of this page's examples, `cards.example.com` for your integration and `example.app.heads.com` for CommerceOS. In a printed answer of CommerceOS a key is cut to its first eight characters.

### `POST /wallets`

**When.** A new card without a code is made:

- the action `issue` of `/v1/wallets` in the API, for a provider of your integration;
- at the till, when a sale is paid that holds a wallet product for which no card was scanned.

```http
POST /wallets HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: 1U_B
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"templateId":"default","amount":"500"}
```

| Member | Value |
|---|---|
| `templateId` | The kind of card: the template of the wallet product that was sold, `"default"` where the issue names no product |
| `amount` | The first balance |

Your answer `200`:

```json
{ "id": "W-5001", "code": "80000001", "transactionId": "ISS-my8lo25y-1" }
```

| Member | Required | What CommerceOS does with it |
|---|---|---|
| `id` | yes | Your id of the card. It becomes the wallet's `walletId` |
| `code` | yes | The code the customer pays with. It becomes the wallet's `code`, and is in the path of every later call for the card |
| `transactionId` | yes | Kept on the wallet as `issueTransactionId` |
| `validThru` | no | The end of the card's validity: the wallet's `validThru`. Without it the wallet has none |
| `pin` | no | Taken. No read of the wallet answers it |

The request that made this call, and its answer:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallets/issue" \
  -H "Content-Type: application/json" \
  -d '{"provider": {"identifiers": {"providerId": "com.example.cards"}}, "amount": "500.00"}'
```

Response `200`:

```json
{
  "@type": "wallet",
  "identifiers": { "@type": "wallet identifiers", "key": "85912004…", "walletId": "W-5001" },
  "walletId": "W-5001",
  "code": "80000001",
  "maskedCode": "****0001",
  "status": "active",
  "isIssued": true,
  "provider": {
    "@type": "wallet provider",
    "identifiers": { "@type": "wallet provider identifiers", "key": "99a79a18…", "providerId": "com.example.cards" },
    "providerId": "com.example.cards"
  },
  "balance": { "@type": "wallet balance", "available": "500", "status": "active" }
}
```

- An `issue` without `amount` is refused before any call: `400` `amount is required for wallet issuance`.
- An `issue` with `validThru` is refused before any call: `400` `Only a native wallet provider issues a wallet with a given validThru`. The validity of a card is yours to set, in your answer.
- At the till the call is made when the sale is paid, not when the product goes on the cart. A product with the template `7` and a price of 200 sends `{"templateId":"7","amount":"200"}`.

**A failure** makes no wallet.

> **Current behavior.** The action `issue` answers a failure of this call with `500`, and your message in `details`: `"details": "TemplateClosed: The template takes no new cards"`. It may change.

### `POST /wallets/{code}`

The state and the balance of one card. It is a `POST` and not a `GET`.

**When.**

- A card is scanned at the till's cart.
- A code is entered in the till's balance check, top-up or buy-back.
- A card with a code is sold at the till: at the scan, and before and after [`activate`](#post-walletscodeactivate).
- An order is paid by a wallet through the API.
- The action `checkBalance` of a wallet in the API.

```http
POST /wallets/80000001 HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: 1U_B
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{}
```

The body is `{}` in each of those calls.

Your answer `200`:

```json
{
  "id": "W-5001",
  "templateId": "default",
  "status": "active",
  "validityPeriod": { "from": "2026-01-01T00:00:00.000Z" },
  "securityDetails": { "pinRequired": false },
  "balanceDetails": { "available": "500", "reserved": "0", "captured": "0", "currency": "SEK" },
  "addFundsDetails": { "enabled": true, "minimum": "10", "maximum": "5000" }
}
```

| Member | Value |
|---|---|
| `id` | Your id of the card, the same as in the answer to `POST /wallets` |
| `templateId` | The kind of card, a string. A number is read as its digits: `7` is the template `"7"`. A card that is sold at the till goes on the cart as a wallet product with this template ([`activate`](#post-walletscodeactivate)) |
| `status` | `active`, `unactivated`, `closed`, `cancelled`, `expired` or `redeemed` |
| `validityPeriod` | `from` and `thru`, each optional. The till shows `thru` in its balance check, and a card that is sold takes it as the end of its validity. CommerceOS does not hold a card to it: a scanned card whose `thru` is past and whose `status` is `active` goes on the cart as a payment. Answer `expired` in `status` |
| `securityDetails` | `pinRequired`: whether this card has a PIN |
| `balanceDetails` | `available`, `reserved`, `captured`, and their `currency` |
| `addFundsDetails` | `enabled`, `minimum`, `maximum`: whether and by how much the card can be topped up |

What the till does with a card that is scanned at the cart:

| The answer | The till |
|---|---|
| `status` `active`, `available` above zero | Puts the card on the cart as a payment ([section 4](#4-paying-with-a-wallet)) |
| `status` `active`, `available` zero | Shows `Card has no balance` |
| `status` `cancelled`, `expired`, `closed` or `redeemed` | Shows `Card status: ` and the status, for example `Card status: closed`. The balance of the answer does not matter |
| `status` `unactivated` | Sells the card: [`activate`](#post-walletscodeactivate) |
| A failure | Shows your message in a dialog: `UnknownCard: No card 99999999` |

The till's balance check shows the provider's name, `status`, `available`, `validityPeriod.thru` as a date and `id`. For a card that CommerceOS holds no wallet for, it adds: `Example Cards recognises the card, but it was not sold or activated here, so there is no transaction history to show.`, with the name of your method. A failure shows your message there too: `UnknownCard: No card EXC77770001`.

`checkBalance` answers the balance from your answer and stores nothing:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallets/walletId=W-5001/actions/checkBalance" \
  -H "Content-Type: application/json" \
  -d 'true'
```

Response `200`:

```json
{ "balance": { "available": "500", "currency": "SEK", "status": "active" } }
```

Answer a code you do not know with a failure.

> **Current behavior.** `checkBalance` answers a failure of this call with `500`, and your message in `details`: `"details": "CardBlocked: The card is blocked"`. It may change.

> **Current behavior.** No call carries a PIN. With `wallet.requiresPin` `true`, and with `securityDetails.pinRequired` `true`, the till asks for none at a scan or in its balance check. The PIN that a cashier types in the payment dialog is sent neither here nor as `walletPin` of the payment: the payment's request has no `walletPin` member. It may change.

### `POST /wallets/{code}/activate`

**When.** The sale of a card that exists is paid at the till. The steps, for a card whose barcode the cashier scans at the cart:

1. `POST /wallets/{code}` at the scan. Your answer says `unactivated`, and the till puts a wallet product of your method on the cart: the one whose template is the answer's `templateId` and whose price is the answer's `balanceDetails.available`. Answer the value the card is sold for there, while it is unactivated. Where no product fits, the till shows `No matching wallet product found`. Each of the two alone is enough: a card of the template `99` that answers `"available": "200"`, where the product of 200 has the template `7`; and a card of the template `7` that answers `"available": "0"`, where the product costs 200.
2. When the sale is paid: `POST /wallets/{code}` once more, then this call, then `POST /wallets/{code}` a third time.

A cashier can also start from the product. A wallet product that goes on the cart opens a dialog with the amount and a field for the card's code:

- Without a code, the sale issues a new card: [`POST /wallets`](#post-wallets).
- With a code, the till calls `POST /wallets/{code}` when the cashier confirms. A text that `barcodePattern` matches is cut to the code as at the cart.
- Where the answer's `templateId` is not the product's template, the till refuses with `The card belongs to another product (99)`, where `99` is the answer's `templateId`. No `activate` follows.

```http
POST /wallets/55555555/activate HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: 1U_B
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"amount":"200"}
```

`amount` is the price of the product.

Your answer `200`:

```json
{ "transactionId": "ACT-my8mf2sd-7" }
```

CommerceOS then makes a wallet for the card, with the status `active`. Its `walletId` is `id` of the last `POST /wallets/{code}` answer, its `validThru` is `validityPeriod.thru` of that answer, and its `issueTransactionId` is `transactionId` of this call.

**A failure** makes no wallet. The cashier sees your message in a dialog, `Error: CardBlocked: The card is blocked`. The payment that the cashier took stays on the cart and the sale is not finished. When the cashier finishes it again, the till sends `POST /wallets/{code}` and this call once more. No action of the API makes this call.

### `POST /wallets/{code}/add-funds`

**When.**

- The action `addFunds` of a wallet in the API.
- At the till, when a sale is paid that holds a top-up. The till reads the card with `POST /wallets/{code}` when the top-up goes on the cart.

```http
POST /wallets/80000001/add-funds HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: 1U_B
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"amount":"100.5"}
```

Your answer `200`:

```json
{ "transactionId": "ADD-my8lo28h-2" }
```

CommerceOS adds the amount to the balance of its wallet and books a wallet transaction of the type `issuance` with the reason `top_up`. The request that made this call:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/wallets/walletId=W-5001" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"addFunds": {"amount": "100.50"}}}'
```

The answer is `200` with `"available": "600.5"` in `balance`.

The till tops up a card that CommerceOS holds a wallet for. For another code it shows `No wallet found for that code`, and makes no call.

**A failure** adds nothing to the wallet.

- At the till the cashier sees your message in a dialog, `Error: CardBlocked: The card is blocked`. The payment that the cashier took stays on the cart and the sale is not finished. When the cashier finishes it again, the till sends this call once more.

> **Current behavior.** The action `addFunds` answers a failure of this call with `500`, and your message in `details`. It may change.

### `POST /wallets/{code}/cancel`

**When.** The action `cancel` of a wallet in the API.

```http
POST /wallets/80000001/cancel HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: 1U_B
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"tags":{"reason":"cancellation"}}
```

`tags.reason` is `"cancellation"`, and `tags` has no other member.

Your answer `200`:

```json
{ "transactionId": "CAN-my8lo29m-3" }
```

> **Current behavior.** After a `cancel` that your integration answered with `200`, the wallet in CommerceOS reads as before: `status` `active`, the same balance, no new transaction. A second `cancel` reaches your integration again, and `addFunds` is still taken. Because of that, answer a `cancel` of a card that is cancelled already as your provider does. It may change.

**A failure** leaves the wallet as it was. No till makes this call.

> **Current behavior.** The action `cancel` answers a failure of this call with `500`, and your message in `details`. It may change.

### `POST /wallets/{code}/repurchase`

**When.**

- The action `repurchase` of a wallet in the API.
- At the till, at the end of a sale that holds a buy-back of a card. The till reads the card with `POST /wallets/{code}` when the buy-back goes on the cart.

```http
POST /wallets/80000001/repurchase HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: 1U_B
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{"tags":{"reason":"customer-request"}}
```

| Who calls | `tags.reason` |
|---|---|
| The API's action with a `reason` | That text |
| The API's action with `{}` | `"repurchase"` |
| The till | `"pos-repurchase"` |

Your answer `200`:

```json
{ "transactionId": "REP-my8lo2eu-6" }
```

After the API's action CommerceOS sets the balance of its wallet to zero and books a wallet transaction of the type `repurchase` with the reason.

> **Current behavior.** The wallet's `status` stays `active` after the buy-back. It may change.

> **Current behavior.** At the till a buy-back does not finish. After your `200` the cashier sees `AssertionError [ERR_ASSERTION]: Receipt did not balance.`, the refund stays on the cart, and the wallet in CommerceOS keeps its balance. Each new try sends this call again. Because of that, answer a second `repurchase` of the same card without paying twice. It may change.

**A failure** leaves the wallet as it was.

- At the till the cashier sees your message in a dialog, `Error: CardBlocked: The card is blocked`, and the refund stays on the cart.

> **Current behavior.** The action `repurchase` answers a failure of this call with `500`, and your message in `details`. It may change.

### `POST /wallets/{code}/redeem`

**When.** Your method has `wallet.supportsDeferredRedemption` `true`, and a sale that a card of the method paid is finished at the till. The call comes right after the payment's stream ended in `Complete`, once for each such payment.

`{code}` is here the `walletId` of the `Wallet` means that your payment answered: your id of the card, not the code that was scanned.

```http
POST /wallets/W-9002/redeem HTTP/1.1
accept: application/json
X-EPI-Context-Config-Id: 1U_B
X-EPI-Context-Config-Hash: <hash>
content-type: text/plain;charset=UTF-8

{}
```

Answer any 2xx. Nothing of the body is read, and an empty body is fine.

**A failure** takes the payment out of the sale:

- The cashier sees `Could not redeem bonus check W-5004.`, with the id of the path. Your message is not shown.
- The other payments of the sale stay, and the cashier pays the amount another way.

> **Current behavior.** CommerceOS sends no refund and no cancel for the payment it took out, and a wallet that it holds for the card keeps the redemption it booked. Because of that, what your `PUT /payments/{paymentKey}` took from the card is yours to give back when you refuse the `redeem`. It may change.

## 4. Paying with a Wallet

A redemption is a payment. Your method is a payment method of the till, and a card pays through `PUT /payments/{paymentKey}` as [Payment EPI Reference](payment-epi/reference.md) describes it. A wallet adds the card's code to the request and the `Wallet` means to your answer. Unlike the seven wallet calls, the request carries `accept: text/event-stream`, and your answer is the stream of steps.

### A Card Scanned at the Cart

The cashier scans the card with goods on the cart.

1. The till finds the method by `barcodePattern`, and calls `POST /wallets/{code}`.
2. The card goes on the cart as a payment. No payment call is made yet.
3. When the sale is paid, the till calls `PUT /payments/{paymentKey}` with `walletCode`, the code of step 1.
4. With `supportsDeferredRedemption`, `POST /wallets/{code}/redeem` follows.

The members of that payment's request that a card sets, for a card of 500 and a sale of 149.25:

```json
{
  "direction": "Payment",
  "methodId": "com.example.cards",
  "amount": "149.25",
  "currencyCode": "SEK",
  "walletCode": "22222222",
  "debitSynchronously": true,
  "isLocalTerminal": false
}
```

How much the payment takes, by the card's `balanceDetails.available`:

| The card holds | `supportsPartialRedemption` | `amount` of the payment |
|---|---|---|
| Less than the sale, or as much | either | The whole balance. The cashier takes the rest another way |
| More than the sale | `true` | The cashier chooses in a dialog. "Use cart amount": what is owed. "Use full balance": the whole balance |
| More than the sale | `false` | The whole balance, without a dialog |

Where the whole balance of a card is more than the sale, the till pays the difference out to the customer with another payment method. A card of 500 on a sale of 149.25 sends `"amount": "500"`, and 350.75 goes back to the customer.

A stream that ends in `Fail` shows the cashier `Payment failed: ` and your message, and the card stays on the cart. The next try has a new `paymentKey`.

### A Card Chosen in the Payment Dialog

The cashier opens the payment dialog, picks your method by its name and types or scans the code. The till calls `PUT /payments/{paymentKey}` with `walletCode`.

- For a card that CommerceOS holds a wallet for, `POST /wallets/{code}` comes first.
- For another card, the payment is the one call.

### Which Text Is the Code

`barcodePattern` is a regular expression. At the cart, a scanned text that it matches is a card of your method, and the code is the first group of the match, or the whole text where the expression has no group.

| `barcodePattern` | Scanned at the cart | The call |
|---|---|---|
| `^EXC(\d{8})$` | `EXC12345678` | `POST /wallets/12345678` |
| `^EXC(\d{8})$` | `ABC999` | None: the text is no card of the method |

The balance check, the top-up and the buy-back do not cut the text. The dialog of a wallet product does, as the cart does ([`activate`](#post-walletscodeactivate)).

| Dialog | A text the pattern matches, `EXC77770002` | A bare code, `80000003` |
|---|---|---|
| Balance check | `POST /wallets/EXC77770002`: the text as it was entered | `POST /wallets/80000003` where CommerceOS holds a wallet with the code. Else no call: `No wallet payment methods configured matching this code.` |
| Top-up, buy-back | No call: `No wallet found for that code` | `POST /wallets/80000003` where CommerceOS holds a wallet with the code. Else no call, and the same text |

Answer both forms in `POST /wallets/{code}` where your cards are printed with a prefix.

The API refuses a change of a `codePrefix` that is set on a wallet provider:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/wallet-providers/providerId=com.example.cards" \
  -H "Content-Type: application/json" \
  -d '{"codePrefix": "ZZZ"}'
```

Response `400`, shortened:

```json
{ "details": "Wallet provider codePrefix is sealed once set; cannot change from 'EXC' to 'ZZZ'." }
```

> **Current behavior.** A configure is not held to that: another `codePrefix` in your `GET /methods` answer replaces the prefix, an answer without the member clears it, and a prefix that another wallet provider of the tenant has is taken as well. Because of that, answer the same `codePrefix` at every configure. It may change.

### The `Wallet` Means

The transaction of your `Complete` step names the card in `means`:

```json
{
  "type": "Wallet",
  "walletId": "W-9002",
  "providerId": "com.example.cards",
  "provider": "Example Cards",
  "maskedCode": "****2222",
  "remainingBalance": "350.75",
  "refillable": true
}
```

`walletId` is the `id` of your `POST /wallets` and `POST /wallets/{code}` answers, and `providerId` is the `methodId`.

| The transaction | What CommerceOS books |
|---|---|
| A `Debit` with the means, for a card it holds a wallet for | A wallet transaction `redemption`, and the wallet's balance goes down by the amount |
| The same, with `refillable` `false` and `remainingBalance` `"0"` | As above, and the wallet's `status` becomes `redeemed` |
| A `Debit` with the means, for a card it holds no wallet for | The payment alone. No wallet is made |
| A `Debit` without `means` | The payment alone. Nothing is booked on a wallet, also where CommerceOS holds one for the card |
| A `Credit` (a refund) with the means | A wallet transaction `redemption_reversal` on the wallet that the means names, also where the `Debit` had no means |
| A `Credit` without `means`, on a payment whose `Debit` had the means | A wallet transaction `redemption_reversal` on the wallet the payment was made with |
| A `Credit` without `means`, on a payment whose `Debit` had none | The refund alone. Nothing is booked on a wallet |

- CommerceOS holds a wallet for a card that was issued or activated through it ([section 5](#5-what-commerceos-keeps)).
- A means without `providerId` is booked where one wallet alone has the `walletId`. Send `providerId`.
- A refund from the till arrives as `POST /payments/{paymentKey}/transactions` with `actions` `["Credit"]` and `reversalArgs`. It has `walletCode` where the `Debit` had the means, and not where it had none.

> **Current behavior.** Where wallets of two providers have the `walletId` and the means has no `providerId`, the payment is refused after your stream ended in `Complete`. The cashier sees `Error: Cannot resolve wallet: walletId W-7001 carries no providerId on the means and is ambiguous across providers.`, the sale stays unpaid, and CommerceOS sends no refund. Because of that, what your payment took from the card is yours to give back. It may change.
>
> The cashier's next try arrives as `PUT /payments/{paymentKey}` with the same `paymentKey`, a new `token`, and the `walletCode` of the card that is tried now, which can be another card. An integration that takes a known `paymentKey` as a resume and answers the transactions of the first try has the till refuse again: `AssertionError [ERR_ASSERTION]: The designated currency must be available for the given action.` One that pays with the card of the new request has the sale paid.
>
> The `token` is new on every try. After a stream that drops behind a `Create` step the next try has a new `paymentKey`; after an answer of `503` it has the same `paymentKey`.

### An Order Paid Through the API

> **Current behavior.** A payment of an order by a wallet through the API ([`createWalletPayment`](../../reference/working-with/orders.md#available-actions)) calls `POST /wallets/{code}` alone. CommerceOS refuses an amount above `balanceDetails.available` (`400` `Insufficient wallet balance (200 available).`), books the redemption on its own wallet and records the payment. No `PUT /payments/{paymentKey}` reaches your integration, so the card's balance at your provider is as before. It may change.

## 5. What CommerceOS Keeps

| Record | Root | What it holds |
|---|---|---|
| The integration | `/v1/wallet-integrations` | `name`, `baseUrl`, `status`, and in `providers` the wallet providers that configure made. `~with(methods)` adds `methods`, their payment methods |
| A wallet provider for each `methodId` | `/v1/wallet-providers` | The item's `name` and flags, and the totals of its cards |
| A payment method for each `methodId` | `/v1/payment-methods` | The item's `name`, `supports`, `requires` and `allows`. Allow it on a POS profile before a till offers it |
| A wallet for each card that was issued or activated through CommerceOS | `/v1/wallets` | Your `id` as `walletId`, the `code`, a balance and the transactions that CommerceOS booked |

The provider of the answer in section 2:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/wallet-providers/providerId=com.example.cards~withAll"
```

Response `200`, without the totals:

```json
{
  "@type": "wallet provider",
  "identifiers": { "@type": "wallet provider identifiers", "key": "99a79a18…", "providerId": "com.example.cards" },
  "providerId": "com.example.cards",
  "name": "Example Cards",
  "requiresPin": false,
  "supportsTwoPhaseCapture": true,
  "supportsIssue": true,
  "supportsActivate": true,
  "supportsAddFunds": true,
  "supportsEmailDelivery": false,
  "supportsIncoming": true,
  "supportsOutgoing": true,
  "supportsReversal": true,
  "supportsPartialRedemption": true,
  "codePrefix": "EXC",
  "barcodePattern": "^EXC(\\d{8})$"
}
```

- The balance of a wallet in CommerceOS is what CommerceOS booked: the issue, the top-ups, and the payments whose means named the card. Your provider holds the balance that pays. `checkBalance` reads yours.
- A card that was scanned or read, or that paid, and was never issued or activated through CommerceOS, has no wallet there.
- [Gift Cards and Vouchers](wallets.md) has the members of a wallet, its history and the liability records.

## 6. Set It Up

The steps are those of every kind: [Set Up an Integration in CommerceOS](epi.md#8-set-up-an-integration-in-commerceos). For a wallet integration:

- The root is `/v1/wallet-integrations`. `identifiers.name` and `baseUrl` are required.
- The integration's client needs the scope `me`, and `<name>:write` for its key-value store where it keeps state on CommerceOS.
- `configure` makes one wallet provider and one payment method for each item of `GET /methods`.
- Add the payment method to the POS profile of the tills that take the card: [Let the Tills Take It](wallets.md#step-2-let-the-tills-take-it).
- To sell cards at the till, make a wallet product for each template: [Cards Sold From a Product](wallets.md#cards-sold-from-a-product).

```bash
# The integration record
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/wallet-integrations" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"name": "Example Cards"}, "baseUrl": "https://cards.example.com/wallet"}'

# Install, once the integration's user has its one confidential client
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/wallet-integrations/name=Example%20Cards" \
  -H "Content-Type: application/json" \
  -d '{"install": true}'
```

The first answers `201` with `"status": "Inactive"` and `"providers": []`, the second `200` with `"status": "Active"`.

| A `POST` without | Response `400`, `details` |
|---|---|
| `identifiers.name` | `Missing name. Expected an identifiers object with a name property, containing the name of the wallet integration` |
| `baseUrl` | `Missing baseUrl for wallet integration` |

## 7. Checklist

- [ ] The ten routes of the payment contract answer as [Payment EPI Reference](payment-epi/reference.md) says, and `GET /methods` answers the item of section 2.
- [ ] Every body is parsed as JSON, whatever its `content-type`.
- [ ] `POST /wallets/{code}` answers a `POST` with the body `{}`, for the code as scanned and as typed.
- [ ] An unknown code is a non-2xx with an error body.
- [ ] `id` is the same in the answers to `POST /wallets` and `POST /wallets/{code}`, and in `walletId` of the `Wallet` means.
- [ ] Every transaction of a payment by a card has the `Wallet` means with `walletId` and `providerId`.
- [ ] `POST /wallets/{code}/redeem` finds the card by your `id`.
- [ ] A second `cancel` or `repurchase` of one card does no harm. This holds while a `cancel` leaves the wallet in CommerceOS as it was and a buy-back at the till does not finish.
- [ ] A payment that `redeem` refused is given back to the card by your integration. This holds while CommerceOS sends no refund for such a payment.

## Related

- [EPI Reference: What Every Integration Shares](epi.md): lifecycle, context headers, configuration, errors, the calls back
- [Payment EPI Reference](payment-epi/reference.md): the payment routes, the steps of a stream, refunds
- [Build a Payment Integration](payment-epi.md): a payment integration from the first route to the till
- [Gift Cards and Vouchers](wallets.md): wallets in the API, native card types, the actions of a wallet
- [EPI Integrations & Configurations](configuration.md#epi-integrations--configurations): the setup requests in full
