# Payment EPI Reference

The payment EPI (External Partner Interface) is the contract between CommerceOS and a payment
integration: the HTTP service that you build so that CommerceOS can take, capture, release and
refund payments through your provider. The tutorial [Build a Payment Integration](../payment-epi.md) gets you started.

The contract is published as two OpenAPI 3.1 documents. They carry every route, every field and
its meaning, and when CommerceOS makes each call.

| Document | Direction | Holds |
|---|---|---|
| [`epi-openapi.yaml`](./epi-openapi.yaml) | CommerceOS calls your integration | the ten routes under your `baseUrl`, the context headers, the config-schema format, every step of the payment stream, every DTO |
| [`commerceos-openapi.yaml`](./commerceos-openapi.yaml) | your integration calls CommerceOS | the token endpoint, the configuration behind a context id, your key-value store, the payment-order completion, and the OAuth2 scope each call needs |

Open them in any OpenAPI viewer (`npx @redocly/cli preview-docs guide/examples/payment-epi/epi-openapi.yaml`),
or generate a server stub from the first and a client from the second.

This page holds what a schema cannot: the order of calls, what the cashier sees, the ledger effect
of each action, and what CommerceOS does when a stream drops. A JSON example under an HTML comment
is a fixture of the conformance tool `epi-check` that Heads runs against your endpoint; the comment
names its file in [`scenarios/`](./scenarios/), and `{{name}}` is filled at run time.

A payment integration is one kind of EPI integration. What every kind shares is on
[EPI Reference: What Every Integration Shares](../epi.md): sections 1 to 4, 7 and 8 of this page say
it in short and point there.

**Base URL of the CommerceOS API:** `https://example.app.heads.com/api/v1`. The calls in section 8
carry the bearer token of your integration's OAuth2 client.

## 1. The Two Directions

CommerceOS calls `{baseUrl}` plus a fixed path with JSON bodies, and one call answers with a
stream (section 5). Your integration calls `{cosBaseUrl}/api/v1/...` with the OAuth2 client that it
receives in the install payload. [The Two Directions](../epi.md#2-the-two-directions) has both in
full. Of the ten routes, four carry a body (`POST /install`, `PUT /payments/{paymentKey}`,
`POST /payments/{paymentKey}/transactions`, `POST /payments/{cancellationToken}/cancel`): each arrives
as JSON with `Content-Type: text/plain;charset=UTF-8`.

## 2. Lifecycle Endpoints

CommerceOS calls these endpoints outside a payment. *Bare* calls carry no context headers, because they run before any configuration exists. *Contextful* calls carry the headers of section 3. The first four are those of every kind: [Lifecycle Endpoints](../epi.md#3-lifecycle-endpoints) has the install payload, what a failed call does and what `POST /test` answers.

| Call | Headers | Request body | Response | When |
|---|---|---|---|---|
| `POST {baseUrl}/install` | bare | the install payload | any 2xx | the `install` action on the integration ([Lifecycle Endpoints](../epi.md#3-lifecycle-endpoints)) |
| `POST {baseUrl}/uninstall` | bare | empty | any 2xx | the `uninstall` action ([Lifecycle Endpoints](../epi.md#3-lifecycle-endpoints)) |
| `GET {baseUrl}/config-schema` | bare | none | your configuration schema, section 4 | every `install` and every `configure` ([Lifecycle Endpoints](../epi.md#3-lifecycle-endpoints)) |
| `POST {baseUrl}/test` | contextful | none | JSON `true` | the `test` method, once for each configuration ([Lifecycle Endpoints](../epi.md#3-lifecycle-endpoints)) |
| `GET {baseUrl}/methods` | contextful | none | `MethodDto[]` | the `configure` action on a configuration |
| `GET {baseUrl}/terminals` | contextful | none | `TerminalDto[]` | an administrator lists the terminals of a configuration |
| `GET {baseUrl}/terminals/{terminalId}` | contextful | none | `TerminalDto` | CommerceOS reads one terminal to create its own record of it |

The answer of `GET {baseUrl}/methods` for one method as the Piggy Bank sample sends it (`MethodDto` in `epi-openapi.yaml`), then the install payload:

```json
[ { "methodId": "com.example.piggy", "name": "Piggy Bank",
    "supports": { "incoming": true, "outgoing": true, "reversal": true },
    "requires": { "terminal": false, "specification": false } } ]
```
```json
{ "cosBaseUrl": "https://example.app.heads.com", "tokenUrl": "https://example.app.heads.com/oauth2/v1/token",
  "clientId": "epi-check", "clientSecret": "epi-check-secret", "scope": "me geo:read orders.sales:write orders.payments:write payment-records:write payment-means:read com.epicheck.state:write" }
```

`scope` is the scope list of the OAuth2 client. A client that
the back office creates for an integration has `me geo:read orders.sales:write orders.payments:write payment-records:write payment-means:read`,
and the administrator adds `<store>:write` when your integration keeps state in a key-value store (section 8).
What a payment integration needs is `me`, `orders.payments:write` with `payment-records:write`
(section 8), and its store scope.
Send the string, or that subset, as `scope` in the token request.

**The payment method record.** `configure` creates one payment method per item of your `GET /methods`
answer and, on every later `configure`, overwrites the fields of the DTO that this contract names: `name`, the three
`supports`, the two `requires`, and the four `allows`. The contract leaves out an optional
card-acquisition extension. An omitted `allows` block resets those four to
`true`, `false`, `false`, `false`. Everything else on the method is set by an administrator in the
back office, is never touched by `configure`, and your integration cannot read it. What it does to
your calls:

| Administrator setting | Effect on your integration |
|---|---|
| Requires customer | The POS refuses to start the payment until the sale has a customer. Your integration is not called |
| Requires credit approval | As above, and the customer must be approved for credit |
| Currency rules, *rounding increment* | A typed amount that is not a multiple is refused before your integration is called. A plain Pay rounds the balance, so the `amount` you receive is the rounded one |
| Currency rules, *maximum overpayment amount* | A tender that exceeds the balance by more than this is refused before your integration is called |
| Currency rules, *minimum and maximum payment amount*, *minimum overpayment* | Stored and shown, not enforced at pay time |
| A currency with no rule row | No limits. Nothing restricts which currencies reach you: check `currencyCode` yourself and answer `Fail` for one you do not take |
| Customer friendly title and description | Not read by the POS |
| Available in POS, and the POS profile | Both gate the button on the pay screen. `availableInPos` is yours; the profile's allowed methods are the administrator's |

**What goes wrong at setup, and what the administrator sees.** A `POST /install` that fails makes
the `install` action answer `409`. A `POST /test` that answers anything but `true` fails the test in
the back office, and the `test` method of the API reports `success` for any truthy JSON body:
[Lifecycle Endpoints](../epi.md#3-lifecycle-endpoints) has both. `configure` does not validate the
`GET /methods` answer: two items with the same `methodId` write the same record twice and the last
wins. An unknown id on `GET /terminals/{terminalId}` is answered with `404` and an error body.

> **Current behavior.** An item without `supports`, or without `requires.specification`, makes the whole `configure` answer `500`, and nothing is written: no method of the answer is created, the items before it included. A `GET /methods` that answers outside 2xx, or with a body that is not a list, makes it answer `500` as well ([Errors](../epi.md#6-errors)). It may change.

Two DTO flags have consequences the names do not show. `allows.fullAmountFinishesReceipt`: when the
cashier tenders more than the balance with your method, the POS pays the change back through a
second call to your integration, a `Payout` on the same method; set it only when `supports.outgoing`
is `true`. And the POS classifies methods as cash, card or mobile by a fixed list of `methodId`
values that Heads maintains, which steers refund and void handling; a new `methodId` is none of
the three until Heads adds it. Ask Heads if your method should count as one of them.

## 3. Context Headers

Seven of the ten routes carry the three context headers: `POST /test`, `GET /methods`, the two
terminals routes and the three payment routes. `POST /install`, `POST /uninstall` and
`GET /config-schema` carry none. Check at least `X-EPI-Context-Config-Id` and answer a call without it `400` with an error body (section 7).
[Context Headers](../epi.md#4-context-headers) has the three headers, their values and which configuration a call carries.

The conformance tool reads the same values from the EPI configuration
on your CommerceOS and sends them. `debugInfo` is the value of the third header:
```json
{ "configId": "v5EX", "configHash": "bjEusL05DLltlCH0iSqcWFAkurTdVlG7bHRMg9uaf0k",
  "debugInfo": { "nodeName": "Example AB", "baseUrl": "https://piggy.example.com/piggy", "name": "Piggy" } }
```


## 4. Configuration

`GET {baseUrl}/config-schema` answers your configuration schema: the members that an administrator
fills in for your integration on an organization node. [Configuration](../epi.md#5-configuration)
has the notation, the `type` strings, what happens with the values, and the hash. The formal shape
is `ConfigSchema` in [`epi-openapi.yaml`](./epi-openapi.yaml).

The Piggy Bank sample shows the whole round: its `/test` reads the configuration through the context
id, caches it by hash, and answers `422` with an error body that names the problem when `merchantId`
is empty or `environment` is not `TEST` or `LIVE`. The conformance tool plays the CommerceOS side of
that read, serving the configuration named in its profile. The Mock integration that Heads hosts
answers `"members": {}`: it needs no configuration.

## 5. The Payment Stream

A payment starts with `PUT {baseUrl}/payments/{paymentKey}` and a `PaymentInitDto` body. The `paymentKey`
is the key of the payment order that CommerceOS allocates before the call. The organization node of the call is the payee for `direction: "Payment"` and the payer for `Payout`.

<!-- fixture: scenarios/P1.json#/steps/0/args -->
```json
{ "methodId": "{{methodId}}", "amount": "{{amount}}", "currencyCode": "{{currencyCode}}",
  "direction": "Payment",
  "debitSynchronously": true, "payer": "{{payer}}", "payee": "{{payee}}",
  "token": "{{token}}", "locale": "{{locale}}", "specification": "{{specification}}" }
```

`debitSynchronously: true` is on every request a till sends, `Payment` and `Payout` alike. A
`Complete` under it must capture: `["Authorize","Debit"]` in one transaction, or a `Debit`
transaction after the `Authorize`. CommerceOS refuses an Authorize-only `Complete` under the flag,
so never answer a reservation on a till. The till is the only caller that starts a payment, so every
request carries the flag. The contract also allows a request without it: reserve first, then capture or
release through the transactions route. No CommerceOS flow uses that path. Scenarios `P2` and `P3`
test it so that your integration is ready when one does.

`token` names a set of the payment's money, not a request. A refund's token names part of the money
that the original payment debited, and CommerceOS picks that part the same way each time. So two
partial refunds of the same amount on the same line carry the same token and an identical body.
CommerceOS never retries a transactions call (section 11), so treat every call as a new
transaction: never answer a second call with the first call's transaction, or the customer is
refunded once instead of twice. Refuse a call that asks for more than the payment has left: answer a non-2xx
with an error body (section 7). Every non-2xx status is handled the same way, so `422` is only a convention.
On an error body, one error is shown as `<code>: <message>` (`<message>` alone when it has no code); several are
shown as `Multiple errors occurred: a; b`; `{"errors": []}` shows `Error occurred without any details.` Only a `Fail`
step shows its first error alone. The cashier sees the text in a dialog with a red icon and closes it with OK;
the refund is not recorded. A body without `errors` shows `Payment failed: Error: Request failed: 422.` instead.

A refund's request carries a token other than the sale's. Answer each transaction with the token of its
request. An integration that answers the sale's token on a partial refund has already paid the customer
when CommerceOS refuses the answer: the cashier sees
`Payment failed: AssertionError [ERR_ASSERTION]: The transaction amount must match the provided token.`,
no record is made, and the payment order stays `["Debited"]`.

CommerceOS sends one kind of transactions call: a refund from a till, `actions: ["Credit"]` with
`reversalArgs`, one call per payment that the refund pays back. It never sends `Authorize` there, and it never
sends more than one action in a call. `Debit` and `Annul` arrive only on the reservation path above.

Some fields arrive empty from a till, and your integration must accept them: `redirectUrls` are all
`https://heads.com`, a sale without a customer carries a `payer` of type `Person` with an empty
`fullName`, `specification[].identifier` can be `""`, and `reversalArgs.terminalId` is `""` for a method
that requires no terminal.

`specification` lists what the payment is for, and the total amounts sum to `amount`. When a tender
pays only part of a line, that line's `quantity` is prorated and fractional, for example `"0.012565"`
for 10.04 of a 799.00 line: read it as a decimal, never as an integer.
<!-- fixture: scenarios/fixtures.json#/specification -->
```json
[
  { "identifier": "ART-0001", "description": "Reference article A", "quantity": "1", "unit": "pcs",
    "totalAmount": "{{half}}", "vatPercentage": "25", "currencyCode": "{{currencyCode}}" },
  { "identifier": "ART-0002", "description": "Reference article B", "quantity": "1", "unit": "pcs",
    "totalAmount": "{{remainder}}", "vatPercentage": "25", "currencyCode": "{{currencyCode}}" }
]
```

The response has `Content-Type: text/event-stream`. Each step is one SSE message: a line
`event: <type>`, a line `data: <JSON>`, then a blank line. Write exactly one space after each colon:
CommerceOS strips a fixed number of characters. It splits messages at `\n\n`, joins several `data:`
lines with a newline, ignores `id:`, `retry:` and comment lines, and adds `type` from the `event:` line
unless the JSON carries its own `type`. A stream holds zero or more intermediate steps and exactly one final step.

| Step | Kind | Fields | Meaning |
|---|---|---|---|
| `Create` | intermediate | `result: PaymentDto` | a session exists at the provider. More steps follow. **Important for retry logic:** if the stream drops after `Create`, the next `PUT /payments/{paymentKey}` uses a *new* `paymentKey`, not the same one. A session that was still waiting at the provider cannot be resumed. Consider your retry and resumption strategy before sending `Create` |
| `Cancellable` | intermediate | `cancellationToken` | CommerceOS can now cancel (section 6). Send a `Wait` or `ShowImage` step after it: the cancel button sits on that dialog, and `Cancellable` alone shows nothing |
| `Wait` | intermediate | `message?`, `element?`, `translationKey?`, `params?` | show a waiting message. Use `message`, written in the request's `locale`: the documents publish no list of POS translation keys |
| `ShowImage` | intermediate | `url`, `audience?`, `appName?` | show an image, for example a QR code. The till writes the text beside it ("Scan the QR code to pay.", filled with `appName`, default the method's name) |
| `VisitPage` | intermediate | `url`, `audience?` | open a web page |
| `RenderView` | intermediate | `path`, `config`, `audience?` | render a view |
| `Complete` | final | `result: PaymentDto` | success. A wallet that the payment issued, a new gift card for example, goes in `result.issuedWalletKey`. Set `result.issuedWalletKey` only on a payment that issues a wallet: CommerceOS then creates no payment order and no payment records from the step, and adds the issued wallet to the cart instead. An integration that sets it on a normal sale gets no record of `result.transactions` and nothing to refund. CommerceOS ignores an `issuedWalletKey` beside `result`. Without `result.issuedWalletKey`, CommerceOS creates one payment record per `result.transactions[]` item. Amounts are positive for both directions. CommerceOS stores a `Payout` amount positive, and the API reads it positive: the order's payer and payee carry the direction. Only the till and the receipt show it with a minus |
| `Decline` | final | `reason`, `params?` | a normal negative outcome. `reason` is a code such as `InsufficientFunds` |
| `Cancel` | final | none | the payment was cancelled |
| `Fail` | final | `errors[]` | an error. The cashier sees `Payment failed: <text>` from `errors[0]` (section 7) |

The first final step wins: CommerceOS closes the stream on it and never reads a second one. A step
whose `type` is not in the table is ignored, and the POS keeps waiting for the next step.

`audience` is `merchant`, `customer` or `all`. A `Complete` result echoes `methodId`, `amount` and
`currencyCode`, and each transaction echoes the request `token` and `specification`. CommerceOS stores
the transaction's `specification` verbatim as the item rows of the payment record; a transaction without
it gives a record with no items in the back office.

### When a Real Provider Owns the Outcome

The sample decides its own outcomes. An integration in front of a real provider, a card terminal or a
SoftPOS phone for example, only reports what the provider decided. Map every provider outcome to exactly
one step, and never map two causes to one step: the cashier acts differently on each. One provider state
often carries several causes, so read the provider's reason code as well as its state. Softpay
is the example:

| Softpay reports | Cause | Step | The cashier sees (sv-SE till) |
|---|---|---|---|
| `COMPLETED` | approved | `Complete` | the payment line |
| `DECLINED`, `responseCode` `TIMEOUT` | the acquirer timed out | `Decline`, reason `Timeout` | `Betalningen tog för lång tid` |
| `DECLINED`, another `responseCode` | declined | `Decline`, a reason from section 9 when one fits | a translated decline, or the generic text |
| `ABORTED` after your cancel call | the cashier pressed cancel | `Cancel` | `Betalningen avbruten.` |
| `ABORTED`, `responseCode` `MANUAL_ABORTED` | the merchant cancelled on the phone | `Cancel` | `Betalningen avbruten.` |
| `ABORTED`, `responseCode` `TIMEOUT_ABORTED` | nobody tapped a card | `Decline`, reason `Timeout` | `Betalningen tog för lång tid` |
| `ABORTED`, `responseCode` `TECHNICAL_FAILURE` | a fault on the phone, NFC off for example | `Fail`, a `code` that is not in the section 9 list, and a `message` in the request's `locale` | `Betalningen misslyckades: ` and your message |

A first build that sent `Decline` `Timeout` for every `ABORTED` told the cashier "took too long" for a
cancel on the phone and for NFC off alike.

A provider that takes the card on a device needs the device to be named per till. A device id in the node
configuration sends the payments of every till under that node to one device. The per-till path is a
method with `requires.terminal: true` (`MethodDto` in `epi-openapi.yaml`): list the devices on
`GET /terminals` (section 2), and every payment then carries the `terminalId` of the till's payment
terminal.

## 6. Transactions, Cancel, and Reversal Arguments

A `paymentKey` whose stream ended in `Decline`, `Cancel` or `Fail` has no payment order: treat a new `PUT` for it as a new payment, and answer a transactions call for it with `404` and an error body. An administrator who reads `GET /v1/payment-orders/key=<key>` for such a key gets `200` with the body `null`, the same as for any unknown key of 32 characters, never a 404. A key of another length fails to parse and answers `404 not found`, so the tool's own keys (`pay-<runId>-P1`) read as 404. CommerceOS never sends such a key.

**When a refund reaches this route.** The POS makes the `Credit` call only from the *Refund*
action under the cart, on a return whose original sale your method paid, and only when your method
declares `supports.reversal` and the amount fits the original order. A method with `supports.reversal`
`false` and `supports.outgoing` `true` keeps the *Refund* action: it starts a `Payout` on a new key instead
of the `Credit` call. When the cashier instead opens
the pay screen and picks your method for the negative balance, the POS starts a new payment with
`direction: "Payout"` through `PUT {baseUrl}/payments/{paymentKey}` whenever `supports.outgoing` is
`true`, and tries the `Credit` path there only for a method with `supports.outgoing` `false`. A
method that declares both flags, as the sample does, is refunded by `Payout` from the pay screen
and by `Credit` from the *Refund* action. Nothing else in CommerceOS makes this call: no
back-office action and no API route.

**Refund call timing.** The `Credit` call is one synchronous HTTP request. CommerceOS waits for the
response and shows a waiting message to the cashier if the call takes more than a few seconds. The
call does not wait for a customer interaction: the refund either goes through immediately (for
example, with a card-not-present refund) or the integration answers an error. A refund that
requires the customer to tap their card (a card-present refund) is not an option on the `Credit`
route; use `Payout` instead if you need it.

Capture, release and refund go to `POST {baseUrl}/payments/{paymentKey}/transactions` with a
`TransactionInitDto`. The answer is a `TransactionDto`: the same fields plus `transactionId` and
`timestamp`. `amount` is always positive. A refund carries `reversalArgs`, so that the provider reverses the original transaction:

<!-- fixture: scenarios/P4.json#/steps/1/args -->
```json
{ "actions": ["Credit"], "token": "{{refundToken}}", "amount": "{{amount}}",
  "currencyCode": "{{currencyCode}}", "methodId": "{{methodId}}", "specification": "{{specification}}",
  "reversalArgs": { "originalTransactionId": "{{lastTransaction.transactionId}}",
                    "originalTimestamp": "{{lastTransaction.timestamp}}" } }
```

A cancel goes to `POST {baseUrl}/payments/{cancellationToken}/cancel` with a `CancelDto`, whose four
fields carry the local-terminal context so that a provider can route the cancel to the right terminal.
Answer any 2xx, then end the stream with `Cancel`. The cancel call runs beside the stream, so it can
arrive after the stream ended: answer 2xx and do nothing. It can also arrive before your provider can
cancel, for example while your start call to the provider is still open: retry the provider's cancel
for a few seconds before you give up. If your provider can no longer cancel, answer 2xx all the same
and end the stream with the real outcome. An unknown token is answered with `404` and an error body.
A non-2xx answer to the cancel call shows the cashier `Cancel failed: <code>: <message>` from your
error body, with an OK button. The payment is not cancelled: the waiting dialog and its cancel button
stay, the stream keeps running, and the cashier can press cancel again.
<!-- fixture: scenarios/fixtures.json#/cancel -->
```json
{ "isLocalTerminal": false }
```

**`means`: what paid.** Set it on every transaction; `TransactionDto.means` in the OpenAPI document says
what CommerceOS shows for it. Two warnings the schema has no room for: do not send `Card` without a
real card, because CommerceOS creates a card record per transaction and a `token` joins an index shared
by every provider; and a method of a wallet integration sends `Wallet` on every transaction of a
payment by a card, also for a card that CommerceOS holds no wallet for: the payment is then recorded
alone, and no wallet is made ([The `Wallet` Means](../wallet-epi.md#the-wallet-means)).

## 7. Errors

A failed call answers a non-2xx status with the body `{ "errors": [ ... ] }`.
[Errors](../epi.md#6-errors) has the body, the message CommerceOS makes of it, and the calls on which
it reads none: `POST /install`, `POST /uninstall` and `GET /config-schema`. What a cashier sees on
each payment route:

| Route | A non-2xx answer |
|---|---|
| `PUT /payments/{paymentKey}`, the stream | CommerceOS discards the body: the cashier sees the raw dialog `¿Error: Request failed: <status>.?`, the sale stays open, and the next attempt reuses the same `paymentKey` |
| `POST /payments/{paymentKey}/transactions` | the message of the error body, in a dialog that the cashier closes with OK; the refund is not recorded (section 5) |
| `POST /payments/{cancellationToken}/cancel` | `Cancel failed: ` and the message of the error body; the payment is not cancelled (section 6) |

After a final `Decline`, `Fail` or `Cancel` step the
next attempt carries a new `paymentKey`. So a request that your integration cannot take on the stream
route, an unknown `methodId` for example, is answered as a 200 stream with one `Fail` step. The one exception is a call without the three context headers: only a caller that is not CommerceOS sends it, and it gets a 400 (tutorial, section 3). The
conformance scenario `E2` checks the `Fail` step for an unknown `methodId`, and the tool fails any scenario in which the stream route
answered a non-2xx. Scenario `H1` checks the 400 without context headers, on `GET /methods`.

On a `Fail` step the POS shows the translation of an error's `code` when it has one (key
`ErrorCondition:<code>`), else its `message`, never both. On an error body the cashier sees
`<code>: <message>` verbatim.

## 8. Calls from Your Integration to CommerceOS

Every call goes to `{cosBaseUrl}/api{path}` with the bearer token of your integration's client.
The routes and their request and response shapes are in [`commerceos-openapi.yaml`](./commerceos-openapi.yaml).
The first three calls are those of every kind:
[Calls from Your Integration to CommerceOS](../epi.md#7-calls-from-your-integration-to-commerceos) has
them in full, with the token request and what a missing scope does. The fourth is the payment kind's own.

| Call | Scope | Use |
|---|---|---|
| `POST {tokenUrl}` | — | a client-credentials token ([in full](../epi.md#7-calls-from-your-integration-to-commerceos)) |
| `GET /v1/context/{configId}` | `me` | the configuration for a context id ([in full](../epi.md#7-calls-from-your-integration-to-commerceos)) |
| `GET`, `PUT`, `PATCH`, `DELETE /v1/context/kv/{store}/{key}` | `{store}:write` | your key-value store, for your own state, a provider session behind a `paymentKey` for example ([in full](../epi.md#7-calls-from-your-integration-to-commerceos)) |
| `PATCH /v1/payment-orders/{paymentKey}` with `{ "records": [ ... ] }` | `orders.payments:write` and `payment-records:write` | complete an asynchronous payment, for example from a callback of your provider. `payment-records:write` is what writes the record: with `orders.payments:write` alone the answer is `200` and nothing is stored, the order stays `New` and `records` stays empty; `payment-records:write` alone is a `404`. A key that no payment order has answers `404` `not found` |

Other resources, such as payment integrations and payment terminals, are not available to the client.

Complete an asynchronous payment. `paymentKey` is the key from `PUT {baseUrl}/payments/{paymentKey}`:

```bash
curl -X PATCH -H "Authorization: Bearer <access token>" "https://example.app.heads.com/api/v1/payment-orders/pay-P1" \
  -H "Content-Type: application/json" \
  -d '{ "records": [ {
        "identifiers": { "transactionId": { "method": { "identifiers": { "methodId": "com.example.card" } }, "id": "T-0001" } },
        "currency": { "identifiers": { "currencyCode": "SEK" } },
        "timestamp": "2026-09-18T09:00:00Z", "amount": "100.00",
        "actions": ["Authorize", "Debit"], "token": "tok-P1"
      } ] }'
```

The shape of the record, which members are required, and what CommerceOS does with a duplicate
`transactionId` are in [`commerceos-openapi.yaml`](./commerceos-openapi.yaml), `PaymentOrderRecord`.
Without `token`, CommerceOS takes the available money for the first action. Leave `specification` out of the record: a record that carries it answers `500` `Internal server error.` and writes nothing,
and the same record without it is accepted (`PaymentOrderRecord`). Send `means` so that the return dialog can show what paid: a record without it
shows the payment line with no card details. `means` must name a payment means that CommerceOS holds, and the
token must be able to read it (`payment-means:read`, in the client the back office creates): otherwise the record is
`400` `Could not establish an identity of type payment means from {...}` — also for a `payment card` that CommerceOS
does not hold.

## 9. Status, Actions and Decline Reasons

`status` on a payment order is a set of flags, recomputed from four running amounts whenever a record is added, so an order can carry several values. The order of the values carries no meaning.

| `status` value | Meaning |
|---|---|
| `New` | part of the order amount is not yet authorized, annulled, debited or credited |
| `Authorized` | an amount is reserved and not yet captured |
| `Annulled` | a reserved amount was released without capture |
| `Debited` | an amount was captured |
| `Credited` | a captured amount was refunded |

`actions` on a payment record lists what one transaction did. Most transactions carry one action. A
provider that does not separate authorization from capture answers `["Authorize","Debit"]`. The ledger
has three accounts: `source` is the payer's side, `destination` the payee's side, `transit` the payee's money that is reserved or in flight.

| `actions` value | Ledger move | Verb |
|---|---|---|
| `Authorize` | transit to destination | reserve |
| `Annul` | destination to transit | release, the cancel of a reservation |
| `Debit` | source to transit | capture |
| `Credit` | destination to source | refund |

Typical `status` sets on an order: a one-step sale `["Debited"]`, a reservation `["Authorized"]`,
a released reservation `["Annulled"]`, a refunded sale `["Credited","Debited"]`.

**Decline reasons the POS translates.** The `reason` of a `Decline` step selects a sentence in the cashier's language, and `params` fill `{0}`, `{1}`. English below; Swedish and Norwegian exist for the same codes.

| `reason` | Cashier text in English |
|---|---|
| `InsufficientFunds` | `Payment declined: Insufficient funds. Available balance is {0}, requested amount is {1}.` Send two `params`. They are inserted as text, so format them for the request's `locale`, for example `"0,00 kr"` for `sv-SE`, as `Intl.NumberFormat` writes it |
| `CardNotActive` | `Payment declined: Card is not active.` |
| `CardExpired` | `Payment declined: Card has expired.` |
| `CardNotFound` | `Payment declined: Card not found.` |
| `CardCancelled` | `Payment declined: Card has been cancelled.` |
| `CardFullyRedeemed` | `Payment declined: Card has been fully redeemed.` |
| `CardBlocked` | `Card blocked` |
| `InvalidPin` | `Payment declined: Invalid PIN.` |
| `InvalidCode` | `Payment declined: Invalid card code.` |
| `Timeout` | `Payment timed out` |
| any other code | `Payment declined: <your code>`, untranslated, in every language |

**`Fail` codes the POS translates.** A `Fail` step shows `Payment failed:` plus the translation of
`errors[0].code` when there is one, else `errors[0].message`. Translated codes, with the English text:
`Aborted` (Payment was aborted), `Busy` (Terminal is busy), `DeviceOut` (Terminal is out of order),
`InProgress` (A transaction is already in progress), `InsertedCard` (Please remove the card),
`InvalidCard` (The card is invalid), `LoggedOut` (Terminal is logged out), `MessageFormat`
(Communication error with the terminal), `NotAllowed` (This operation is not allowed), `NotFound`
(Transaction not found), `PaymentRestriction` (Payment is restricted), `Refusal` (Payment was
refused), `UnavailableDevice` (Terminal is unavailable), `UnavailableService` (Payment service is
unavailable), `UnreachableHost` (Cannot reach the payment service), `WrongPIN` (Incorrect PIN
entered), `NoResponse` (No response from the terminal), `TerminalRequired` (A payment terminal is
required), `UnknownState` (An unknown error occurred). Any other code shows `message` verbatim, after a prefix in the till's language, so write `message` in the request's `locale`, as for `Wait`.

## 10. Test Amounts

The cents of the amount select the outcome: [Build a Payment Integration](../payment-epi.md#6-test-amounts).

## 11. What CommerceOS Does on Your Side

| Situation | What CommerceOS does | What you must do |
|---|---|---|
| The stream sends no step for a long time | Sets no timeout of its own, with one exception: on a self-checkout till, a payment that sent `Cancellable` and then `ShowImage` is cancelled by CommerceOS after 60 seconds. Your integration gets `POST /payments/{cancellationToken}/cancel` and must end the stream with `Cancel`; the customer then sees "Payment timed out". A manned till sets no timeout. The HTTP runtime closes a stream with no bytes after about five minutes. That limit is the runtime's, not a contract value | Send a final step within minutes, or a `Wait` step at intervals while you wait for the provider. Every twenty to thirty seconds is well inside the limit |
| The stream closes cleanly with no final step | Shows nothing. No dialog, no payment line, the sale stays open | Never close a stream without a final step. On an exception, send `Fail` first |
| A `Complete` that CommerceOS refuses (an Authorize-only answer under `debitSynchronously`, or a transaction it cannot record) | The raw dialog `¿Error: Payment was requested to be synchronously debited, but it was not.?`, no payment order, and the next attempt reuses the same `paymentKey`, so a resume repeats the refused answer and the cashier is stuck | Never send such a `Complete`. The tool refuses a non-capturing `Complete` under the flag |
| The connection drops before a final step | Shows the raw dialog `¿TypeError: terminated?`. The payment order is not marked failed. On the cashier's next attempt with direction `Payment`: no order yet, same `paymentKey` again; an order `Debited` for the tender amount, attached without a new call; an order `Debited` for another amount, attached and the cashier told to tender the rest; a non-debited order, a fresh key | Treat a second `PUT` with a known `paymentKey` as a resume: answer the same `processorsId` and the same transactions, never a second charge. The conformance scenario `P10` checks it. When the session behind the key still waits for the customer, continue that session on the new stream, with `Wait` steps, and never open a second session. The new stream starts without a cancel button: if the customer can still cancel, send `Cancellable` again before the first `Wait`. A later `Wait` never hides the button |
| Your integration restarts while a payment waits at the provider | Shows `¿TypeError: terminated?`. The cashier's next attempt gets a fresh `paymentKey` while no order is debited, so CommerceOS never asks again about the old one. Once you debit the old order, the next pay attempt on that sale attaches it and shows `Recovered an earlier unrecorded payment of <amount> and added it to the cart. Check the remaining balance and tender it separately.`, in English on every till, and fails that attempt. The cashier tenders the rest again | Keep a list of the payments that have a provider session and no outcome, outside memory. Your key-value store cannot list keys (section 8), so keep the list yourself. On start, stop each open session at the provider, so that no later card tap charges a sale that no one waits for, and complete each charged one with `PATCH /v1/payment-orders/{key}` |
| A stream call or a transactions call fails (network error, non-2xx) | Makes no retry. The cashier sees the error and starts the payment again by hand. Data after a final step is ignored | On the stream route, treat a second `PUT` with a known `paymentKey` as a resume (see the row "The connection drops before a final step"), where its `walletCode` is that of the first attempt or it has none. The `token` of that `PUT` is new on every attempt. For a method of a wallet integration the `walletCode` can name another card than the first attempt's: such a `PUT` is a payment with the card of the request, not a resume, and the transactions of the first attempt are refused when answered again ([The `Wallet` Means](../wallet-epi.md#the-wallet-means)). On the transactions route, treat every call as new: CommerceOS never retries it, and two equal partial refunds arrive identical (section 6). Send exactly one final step, then close |
| A repeated `records` item in `PATCH /v1/payment-orders/{key}` (same `transactionId.id` on the same order) | A repeat of the identical record is a no-op. A record that reuses the id with any field changed is refused | Repeat a callback with the same body, or not at all. Give every distinct transaction its own id |
| A `records` item whose `transactionId.id` a record of another payment order of the same method carries | Refuses it, also when the record is identical: `400` `failed indexing`, `The used identifiers name an existing 'payment record' that is not in 'payment order records', and it cannot be added there.` Nothing is written | Number your transactions per method, not per payment |
| A `records` item after the order is `Debited` | Has no state guard. A late `Debit` or `Authorize` beyond the remaining amount answers 400 (`Amount must agree with designated instance.`, or with a `token`, `Designated instance must be a subset of available instance.`). A `Credit` up to the debited amount is accepted and adds `Credited` | Post the completion once. Do not post a `Debit` for a sale that the stream already completed |
| A `Complete` whose `processorsId` equals that of an earlier payment order of the same method | Refuses it. The cashier sees `Error: Payment order '<id>' already exists.` and no payment record is created | Make `processorsId` unique per method for all time. A counter that restarts with your process collides with the orders it created before the restart |
| The cashier presses cancel | Calls `POST /payments/{cancellationToken}/cancel` once per press. A non-2xx shows the cashier `Cancel failed: <code>: <message>` from your error body, with an OK button. The payment is not cancelled: the waiting dialog and its cancel button stay, the stream keeps running, and the cashier can press cancel again | Answer 2xx, then end the stream with `Cancel`, or with the real outcome if the provider can no longer cancel |

## 12. Where Every Field Is Defined

Every DTO, every step of the stream and every CommerceOS-side type is defined with a description
per field in the two OpenAPI documents named at the top of this page. `?` in this page marks an
optional field. A decimal is a string, never a JSON number; CommerceOS sends a whole amount as `"15"`, not `"15.00"`, so compare numerically. A timestamp is ISO 8601.
