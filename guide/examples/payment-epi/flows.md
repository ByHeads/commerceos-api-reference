# Payment EPI: four more flows

The tutorial [Build a payment integration](../payment-epi.md) draws the sale that completes. These are the other
four outcomes that every payment integration meets, then a troubleshooting table. The Piggy Bank sample plays each one by its amount.

## 1. Decline (`10.01`)

```mermaid
sequenceDiagram
    participant Cashier
    participant POS
    participant CommerceOS
    participant Integration as Your integration
    participant Bank as Piggy Bank
    Cashier->>POS: Pay 10.01 with Piggy Bank
    POS->>CommerceOS: Start the payment
    CommerceOS->>Integration: PUT /payments/{key}
    Integration->>Bank: Open a session: insufficient funds
    Integration-->>CommerceOS: stream step Decline (reason InsufficientFunds, params)
    CommerceOS-->>POS: Declined
    POS-->>Cashier: "Payment declined: Insufficient funds. Available balance is SEK 0.00, requested amount is SEK 10.01."
```

A `Decline` is a normal negative outcome, not an error. The POS shows one sentence in the cashier's
language when the `reason` is in the translated list (reference, section 9), and `Payment declined: <your code>`
for any other code. `params` fill the `{0}`, `{1}` of that sentence: `InsufficientFunds` needs two.
The sale stays open on the till, and the cashier chooses another method or cancels the sale. No payment record is created.

## 2. Cancel from the till (`10.03`)

```mermaid
sequenceDiagram
    participant Cashier
    participant POS
    participant CommerceOS
    participant Integration as Your integration
    participant Bank as Piggy Bank
    Cashier->>POS: Pay 10.03 with Piggy Bank
    POS->>CommerceOS: Start the payment
    CommerceOS->>Integration: PUT /payments/{key}
    Integration->>Bank: Open a session
    Integration-->>CommerceOS: stream step Cancellable (cancellationToken)
    Integration-->>CommerceOS: stream step Wait ("Waiting for the bank")
    CommerceOS-->>POS: Waiting dialog with the Cancel button
    Cashier->>POS: Cancel
    POS->>CommerceOS: Cancel the payment
    CommerceOS->>Integration: POST /payments/{cancellationToken}/cancel (CancelDto)
    Integration-->>CommerceOS: 200
    Integration-->>CommerceOS: stream step Cancel
    CommerceOS-->>POS: Cancelled
    POS-->>Cashier: "Payment cancelled."
```

The Cancel button sits on the `Wait` dialog, so `Cancellable` alone shows the cashier nothing. The cancel
call runs in parallel with the stream; the button does not close the payment, your `Cancel` step does.
Answer 2xx for every known token, also when your provider can no longer cancel (the card is
already read): then end the stream with the real outcome, for example `Complete`. Do not answer
non-2xx to say "too late". A non-2xx answer to the cancel call shows the cashier
`Cancel failed: <code>: <message>` from your error body, with an OK button. The payment is not
cancelled: the waiting dialog and its cancel button stay, the stream keeps running, and the cashier
can press cancel again.
In self-checkout mode a `Cancel` step also locks the terminal for a supervisor, with one exception:
a `Cancel` step after a `ShowImage` returns the customer to the cart without locking the terminal.
On a self-checkout till, a payment that sent `Cancellable` and then `ShowImage` is cancelled by
CommerceOS after 60 seconds: your integration gets `POST /payments/{cancellationToken}/cancel` and
must end the stream with `Cancel`; the customer then sees "Payment timed out". A manned till sets no timeout.

## 3. Refund of a completed sale

```mermaid
sequenceDiagram
    participant Cashier
    participant POS
    participant CommerceOS
    participant Integration as Your integration
    participant Bank as Piggy Bank
    Note over Cashier,Bank: Earlier: the sale completed, the order is Debited, the receipt closed
    Cashier->>POS: Return the article, press Refund under the cart
    POS->>CommerceOS: Refund the payment
    CommerceOS->>Integration: POST /payments/{key}/transactions (actions ["Credit"], reversalArgs)
    Integration->>Bank: Credit the original session
    Integration-->>CommerceOS: TransactionDto
    CommerceOS->>CommerceOS: Payment record, order status ["Credited","Debited"]
    CommerceOS-->>POS: Refunded
    POS-->>Cashier: Receipt
```

A refund is one `TransactionInitDto` with `actions: ["Credit"]` and `reversalArgs` that name the
original transaction and its timestamp (reference, section 6). `amount` is positive. Answer a
`TransactionDto` with your own `transactionId`, and CommerceOS adds one payment record to the same order, so its status gains `Credited`.
What the *Refund* button does depends on how many payment orders the returned lines were paid with.
With one, it calls you at once for the net amount owed, with no dialog and no way to change the
amount. With two or more, a split tender for example, it first opens a confirmation dialog with one
row per payment order, each with an amount that the cashier can change, so a `Credit` for part of a
payment can reach you. One confirmation makes one Credit call per payment order, each with its own
`reversalArgs`. The dialog also opens for one payment order when the direct refund is not possible:
a refund larger than the order can still credit, or rounding on the amount. CommerceOS makes each
call once and does not retry: a non-2xx with an error body shows your `<code>: <message>` to the cashier, and the cashier starts the refund again by hand.

This flow runs only from the *Refund* action under the cart, and only for a method with
`supports.reversal`. For a method without it but with `supports.outgoing`, the same *Refund* action
starts the payout below. A cashier who returns the article, opens the pay screen and picks your method
for the negative balance also starts a **new payment**: `PUT /payments/{key}` with
`direction: "Payout"` and `debitSynchronously: true`, on a new key, and your integration answers it
like a sale, with `["Authorize","Debit"]`. The reference, section 6, gives the rule that chooses
between the two.

On the till, the *Refund* action is the button under the cart that replaces *Pay* once the cart holds
a return of a receipt that your method paid: *Kvitto*, then *Returnera allt* on the receipt's own row (there is no need to open it), pick a
reason in the *Orsak* list, *Skapa*, then the button reads `Återbetalning <your method> / −<amount>`. A non-2xx on the
transactions call shows `<code>: <message>` from your error body verbatim: unlike a `Fail` step, no
code is translated on this route.

Some providers do not allow every refund. A refund without the card, which is what the `Credit` call
asks for, can be switched off for a merchant by the acquirer: Softpay answers `403` with `errorCode 8004`
on its sandbox merchant. For such a merchant, declare `supports.reversal: false` and keep
`supports.outgoing: true`. The *Refund* action then starts a `Payout`, and your integration takes the refund
with the card. The cashier presses the same button and sees no refusal. Make the flag a configuration
value, so that `configure` sets it per organization node: turn it on only for a merchant whose provider
allows refunds without the card. Verified on a till with Softpay on 2026-09-29: the *Refund* action on a
Softpay receipt started a `Payout`, and the customer tapped the card. If your method keeps
`supports.reversal` and the provider refuses a `Credit`, answer an error body whose message tells the
cashier to refund from the pay screen: the cashier reads it as `<code>: <message>`.

## 4. Asynchronous completion

```mermaid
sequenceDiagram
    participant Cashier
    participant POS
    participant CommerceOS
    participant Integration as Your integration
    participant Bank as Piggy Bank
    Cashier->>POS: Pay 10.04 with Piggy Bank
    POS->>CommerceOS: Start the payment
    CommerceOS->>Integration: PUT /payments/{key}
    Integration->>Bank: Open a session
    Integration-->>CommerceOS: stream step Create (PaymentDto, no transactions yet)
    Integration-->>CommerceOS: stream step Wait ("Waiting for the customer's phone")
    Note over CommerceOS,Integration: The stream drops before a final step (network, or the runtime limit)
    POS-->>Cashier: Error dialog. The sale stays open
    Bank-->>Integration: Callback: session paid
    Integration->>CommerceOS: PATCH /api/v1/payment-orders/{key} { records: [ ... ] }
    CommerceOS-->>Integration: 200, status ["Debited"]
    Cashier->>POS: Pay again, same method
    POS->>CommerceOS: Start the payment (same key)
    CommerceOS-->>POS: The order is already Debited for this amount: attached, no second charge
    POS-->>Cashier: Receipt
```

Send `Create` before `Wait` when a payment can complete asynchronously: the payment order exists from
that step, and the completion is `PATCH /v1/payment-orders/{key}` (`commerceos-openapi.yaml` says what it
accepts and refuses). What CommerceOS does when the cashier pays again: reference, section 11. The
conformance tool accepts one `Create` before the final step in every scenario, so an integration can send it on
every payment. The `Complete` after it must carry the same `processorsId`: CommerceOS refuses a changed one
with "The payment processor ID of the payment has changed." A `Decline`, `Cancel` or `Fail` after `Create` is
allowed too. The payment order then exists with no records.

## What the cashier sees

Captures from a manned till with Piggy Bank installed: one line of 15.00, paid in part with the test amounts.

| Step | Capture |
|---|---|
| `Decline` (`10.01`) | ![Payment declined: Insufficient funds. Available balance is 0.00, requested amount is 10.01.](./images/pos-decline.png) The sample sent the amounts unformatted when this capture was made. It now formats them for the locale, so an `en-US` till shows `SEK 0.00` and `SEK 10.01`. |
| `Fail` (`10.02`) | ![Payment failed: The coin slot is jammed (amount ends in .02)](./images/pos-fail.png) |
| `Cancellable` then `Wait` (`10.03`) | ![Waiting for the bank. Cancel from the till to stop. With the Cancel button](./images/pos-cancellable.png) |
| `Cancel`, after the cashier pressed Cancel | ![Payment cancelled.](./images/pos-cancel.png) |
| `Wait` (`10.04`) | ![Waiting for the customer's phone](./images/pos-wait.png) |

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| The cashier sees `Payment failed: <text>` | A `Fail` step. Only `errors[0]` is shown, as `message` or the translation of its `code` | Put the sentence for the cashier in `errors[0].message` |
| The cashier sees `¿Error: Request failed: <status>.?` | Your integration answered a non-2xx on the stream route. CommerceOS discards the body there | Answer a 200 stream with one `Fail` step (reference, section 7) |
| The cashier sees nothing after picking your method, and the sale stays open | The stream closed with no final step | End every stream with a final step, also on an exception |
| The cashier sees `¿TypeError: terminated?` | The connection dropped before a final step | Keep the connection open until the final step, and send a `Wait` step at intervals while you wait |
| After every closed receipt: `Utskriftskonfigurationen är inte komplett.` (the printing configuration is incomplete) | The terminal has no receipt printer. A local test environment, not your integration | Ignore it, or give the terminal a printer |
| The cashier sees a raw transport error, not one of the payment texts | The stream dropped before a final step, or the call answered a non-2xx without an error body | End every stream with a final step, also on an exception. Answer an error body (reference, section 7) on a non-2xx |
| The cashier sees `Payment declined: MyCode` in English on a Swedish till | The `reason` is not in the translated list | Use a code from reference, section 9, or accept the generic text |
| The waiting dialog never ends | The stream sent no final step | Give every provider call a timeout, and end the stream with `Fail` on it |
| The stream stops after about five minutes | The HTTP runtime of CommerceOS closes a stream with no bytes for that long | Send a `Wait` step at intervals while you wait |
| A cancel on the provider's device, or a device fault, shows `Betalningen tog för lång tid` | Your integration maps every stop at the provider to `Decline` `Timeout` | Read the provider's reason and send `Cancel`, `Decline` or `Fail` per cause (reference, section 5, "When a real provider owns the outcome") |
| `Recovered an earlier unrecorded payment of <amount> and added it to the cart. Check the remaining balance and tender it separately.` | An earlier attempt on this sale was debited after its stream dropped, for example by your recovery after a restart. CommerceOS attached it and failed the current attempt | Expected. The cashier tenders the rest again. The text is English on every till |
| `POST /payments/{key}/transactions` answers 404 from your integration | Your integration lost the session behind `paymentKey` after a restart | Keep the session in your key-value store (reference, section 8) or your database, not only in memory |
| `PATCH /v1/payment-orders/{key}` answers `404` `not found` | No payment order has that key: the stream sent no `Create` or `Complete` step before it dropped | Send `Create` as the first step of an asynchronous payment |
| `PATCH /v1/payment-orders/{key}` answers 400 `Amount must agree with designated instance.` | A `Debit` or `Authorize` beyond what the order still allows, for example a completion posted twice with two ids | Post the completion once, with one `transactionId` |
| `GET /v1/payment-integrations/...` or `GET /v1/payment-terminals` fails with the token of your integration | The OAuth2 client of your integration cannot read payment integrations or payment terminals. Only an administrator key can | Read the record with your administrator key, or ask Heads when you have no environment. Your integration needs only the calls in reference section 8 |
