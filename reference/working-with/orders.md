# Working with Orders

This guide covers trade orders in CommerceOS: order creation, items, instance tracking (IMEI), discounts, payments, approvals, and the complete order-to-fulfillment lifecycle.

---

## Table of Contents

1. [Overview](#overview)
2. [Glossary](#glossary)
3. [Scopes](#scopes)
4. [Order Lifecycle](#order-lifecycle)
5. [Field Reference](#field-reference)
6. [Creating Orders](#creating-orders)
7. [Order Items](#order-items)
8. [Instance Tracking (IMEI/Serial)](#instance-tracking-imeiserial)
9. [Order Amounts and Totals](#order-amounts-and-totals)
10. [Manual Unit Amounts](#manual-unit-amounts)
11. [Discounts](#discounts)
12. [Order Actions](#order-actions)
13. [Payments](#payments)
14. [Shipments](#shipments)
15. [Order Addresses](#order-addresses)
16. [Labels](#labels)
17. [Returns and Refunds](#returns-and-refunds)
18. [Endpoint Matrix](#endpoint-matrix)
19. [Finder and Indexing Patterns](#finder-and-indexing-patterns)
20. [Error Handling and Validation](#error-handling-and-validation)
21. [Integration Playbook](#integration-playbook)
22. [Case Study: Mobile Device Bundle Sale](#case-study-mobile-device-bundle-sale)
23. [Business Rules and Pitfalls](#business-rules-and-pitfalls)
24. [Related Guides](#related-guides)

---

## Overview

Trade orders represent sales or purchase transactions between agents. Orders track their status as they progress through the fulfillment lifecycle, connecting customers, products, pricing, stock, and payments into a single transaction record.

**Key characteristics:**

- Orders require `items`, `sellers`, `supplier`, `customer`, and `currency`
- Items can track serialized instances (IMEI for mobile devices, phoneImei for plans)
- Orders take manual discounts in `manualDiscounts`; each element names its lines in `discountedItems`, and a line reads its discount in `manualDiscount`
- Status is read-only and reflects the order's lifecycle
- Lines are added, re-priced, replaced and removed through the order while it is unapproved (see [Adding, Replacing and Removing Lines](#adding-replacing-and-removing-lines))
- Amounts are VAT-inclusive and calculated from product prices

**Order types:**

| Type | Supplier | Customer | Use Case |
|------|----------|----------|----------|
| Sales Order | Your company | External customer | B2C/B2B sales |
| Purchase Order | External supplier | Your receiving store | Procurement — see [Working with Purchasing](purchasing.md#purchase-orders) |
| Internal Transfer | The sending store | The receiving store | A transfer between two stores of one organization, marked with `storeTransfer`: see [Dining Option and Store Transfer](#dining-option-and-store-transfer) |

---

## Glossary

| Term | Definition |
|------|------------|
| **Trade Order** | A transaction record representing a sale or purchase between agents |
| **Order Item** | A line item in an order, referencing a product with quantity or instances |
| **Instance** | A serialized unit of a product (e.g., a specific phone with IMEI) |
| **Seller** | The agent (typically a store) where items are picked/fulfilled from |
| **Supplier** | The agent providing goods/services (seller of goods) |
| **Customer** | The agent receiving goods/services (buyer of goods) |
| **Manual Discount** | A discount entered by hand. It is written in the order's `manualDiscounts` and names its lines in `discountedItems`; each line reads it in `manualDiscount` |
| **Payment** | A financial transaction settling part or all of an order |
| **Shipment** | A shipment order: goods moved from a source place to a destination place. An order fulfilled with `tryFulfill` has none |
| **Committed** | Order status of an approved order: its units are out of the seller's `availableQuantity` and `totalQuantity` |
| **Fulfilled** | Order status indicating delivery completion |
| **Trade Record** | The ledger's log of an action taken on an order — a reservation, delivery, return or cancellation, and the quantity it moved. See [Trade Records](../trade-records.md) |

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/trade-orders`, `/v1/trade-order-items` | `orders.sales:read`, `orders.sales:write` | `orders.sales:write` |
| `/v1/payment-orders` | `orders.payments:read`, `orders.payments:write` | `orders.payments:write` |
| `/v1/manual-costs`, `/v1/notification-skipped-events` | `orders.sales:read`, `orders.sales:write` | |
| `/v1/shipment-orders` | `logistics:read`, `logistics:write` | `logistics:write` |
| `/v1/deliveries`, `/v1/delivery-items` | `deliveries:read`, `deliveries:write` | `deliveries:write` |
| `/v1/message-deliveries` | `supply-chains:read`, `supply-chains:write` | |
| `/v1/payment-methods`, `/v1/return-reasons` | `retail:read`, `retail:write` | `retail:write` |
| `/v1/receipts` | `retail:read` | `receipts:write` |

**An order names things of other areas, and each takes its own scope beside the order scope:**

| Member | Scope beside `orders.sales:read` or `orders.sales:write` |
|---|---|
| `supplier`, `customer`, `sellers` | one that reaches agents: `customers:read`, `suppliers:read` or `supply-chains:read` |
| `product` of a line | `products:read` |
| `currency` | `geo:read` |
| the two terms, the two contact persons, the carrier | `supply-chains:read` |

Under `orders.sales:read` alone an order reads without these members: [Reading Orders Without Write Access](../../guide/examples/orders.md#reading-orders-without-write-access) shows which scope brings each back. A line added under `orders.sales:write` without `products:read` answers `400`: see [Adding, Replacing and Removing Lines](#adding-replacing-and-removing-lines).

`read:api` carries none of the order scopes: `GET /v1/trade-orders` under it answers `404`. A write under a read scope does not land, and most answer `200`: see [Credentials → What a Request Under a Read Twin Answers](../credentials.md#what-a-request-under-a-read-twin-answers). The names of all scopes are in [Credentials → Scope Names](../credentials.md#scope-names).

---

## Order Lifecycle

### Status Transitions

```
┌─────────┐      ┌──────────┐
│   New   │      │ Reserved │
└────┬────┘      └────┬─────┘
     │ tryApprove     │ tryApprove
     ├────────────────┘
     ▼
┌───────────┐  tryCancel / cancelRemainder  ┌───────────┐
│ Committed │ ─────── cancelItems ─────────►│ Cancelled │
└─────┬─────┘                               └───────────┘
      │
      │ tryFulfill
      ▼
┌───────────┐
│ Fulfilled │
└─────┬─────┘
      │ commitReturn
      ▼
┌─────────────────┐   cancelReturn   ┌─────────────────┐
│ ReturnCommitted │─────────────────►│ ReturnCancelled │
└────────┬────────┘                  └─────────────────┘
         │ fulfillReturn
         ▼
┌─────────────────┐
│ ReturnFulfilled │
└─────────────────┘
```

The diagram shows the usual path. `tryFulfill` also fulfills a `New`, `Reserved` or `Unreserved` order in one call, and `Unreserved` is in the table below.

### Status Reference

| Status | Description | Transitions To |
|--------|-------------|----------------|
| `New` | Just created, no reservations | Committed (via `tryApprove`), Fulfilled (via `tryFulfill`, which commits first), ReturnCommitted (via `commitReturn`) |
| `Reserved` | Created with `reservedUntil`, or placed at the till with pay later; stock reserved for the order | Committed, Fulfilled (via `tryFulfill`), Unreserved |
| `Unreserved` | Reservation released: a reservation that ran out, or a pay-later order cancelled at the till. `tryApprove` answers `200` and changes nothing; `tryFulfill` commits and fulfills the order in one call | Reserved, Fulfilled (via `tryFulfill`) |
| `Committed` | Approved via `tryApprove` | Fulfilled, Cancelled |
| `Fulfilled` | Fully delivered to customer | ReturnCommitted (via `commitReturn`) |
| `Cancelled` | Order cancelled | (terminal) |
| `ReturnCommitted` | Return committed | ReturnFulfilled (via `fulfillReturn`), ReturnCancelled (via `cancelReturn`) |
| `ReturnFulfilled` | Return completed | (terminal) |
| `ReturnCancelled` | Return called off; units in that state cannot be returned again, while the line's other `Fulfilled` units can | (terminal) |

An order is `Reserved` from its creation, when it is created with a `reservedUntil` in the future. A `PATCH` of `reservedUntil` on an order that exists answers `200` and the order stays `New`.

> **Note:** Orders can have multiple statuses simultaneously. For example, a partially fulfilled order may show both `Committed` and `Fulfilled` statuses for different line items.

### Status Behavior

**Partial Statuses:**

An order whose lines are in different phases carries all of their statuses at once:

```bash
GET /v1/trade-orders/com.example.orderId=ORD-001~with(status,items~with(statusDetails))
```

```json
{
  "status": ["Committed", "Fulfilled"],
  "items": [
    { "statusDetails": [ { "quantity": "1", "status": "Fulfilled" } ] },
    { "statusDetails": [ { "quantity": "1", "status": "Committed" } ] }
  ]
}
```

The order-level `status` is the union, so it cannot tell you *how much* of the order is where. `statusDetails` on each line can — see below.

**Filtering on `status` needs the right operator.** Because `status` is an array, `=` compares the **whole** value: `status=Committed` matches only an order whose single status is `Committed`, and the partly fulfilled order above matches neither `status=Committed` nor `status=Fulfilled`. `=~` (includes) matches when the value is **one of** the order's statuses, and that is the filter for "still has open lines":

```bash
# Only orders that are wholly Committed — a partly received order is not among them
GET /v1/trade-orders~where(status=Committed)

# Every order with at least one Committed line — the "still expecting goods" list
GET /v1/trade-orders~where(status=~Committed)
```

Neither form says *how much* of the order is where — the order-level `status` is a set with no counts. To answer that, read the lines: fetch `items~with(statusDetails)` and use the per-line breakdown below. See [gotcha 55](../common-gotchas.md#55-status-on-a-trade-order-compares-the-whole-array-use--for-still-open).

### Per-Line Status Breakdown (`statusDetails`)

A single line can itself be split across phases: order three, approve all three, deliver two, and that one line is now part `Fulfilled` and part `Committed`. `statusDetails` is one row per phase, each row carrying the quantity in that phase:

```bash
GET /v1/trade-orders/com.example.orderId=ORD-001/items~first/statusDetails
```

```json
[
  { "@type": "trade order status detail", "quantity": "2", "status": "Fulfilled" },
  { "@type": "trade order status detail", "quantity": "1", "status": "Committed" }
]
```

Rows come back in reverse causal order — the most recent phase first — and a line sitting wholly in one phase gives exactly one row. `quantity` is a decimal string, and each row's `status` is a single value rather than an array; the array is on the *order*, not on the row.

Both members are read-only. To see what produced each move — which action, when, and against which record — read the order's [trade records](../trade-records.md).

> **Reach a line with `~first`, not with `/0`.** `items` is keyed by database key or common identifiers, so a positional index on it is a `404`:
>
> ```bash
> GET /v1/trade-orders/{id}/items/0/statusDetails          # 404 — 0 is not a key
> GET /v1/trade-orders/{id}/items~first/statusDetails      # the first line
> GET /v1/trade-orders/{id}/items/{itemKey}/statusDetails  # a specific line
> ```
>
> Positional indexing works *within* `statusDetails`, which is an ordinary array: `.../items~first/statusDetails/1` returns the second row. See [Accessing Order Items](#accessing-order-items).

---

## Field Reference

### Order Fields (Essential)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `identifiers` | object | No | Namespaced identifiers for the order. Without one the order has only its `key`, and a retry of the create makes a second order: send your own identifier |
| `supplier` | AgentRef | Yes | Agent providing goods/services |
| `customer` | AgentRef | Yes | Agent receiving goods/services |
| `sellers` | AgentRef[] | Yes | Stores where items are picked (non-empty) |
| `currency` | CurrencyRef | Yes | Transaction currency |
| `items` | OrderItem[] | Yes | Line items (non-empty array) |

`sellers` is required on a write and is not in a plain `GET`: read it with `~with(sellers)`.

**Two numbers the platform puts into `identifiers`.** Besides your own namespaced identifiers, an order can carry `identifiers.customersId` — the customer's number for the order — and `identifiers.suppliersId` — the supplier's. Each is issued on creation when the party is one of your own agents under the root organization node and `/v1/config/root-order` names a serial for it: `incomingTradeOrderSerial` for `customersId` (your purchase order number), `outgoingTradeOrderSerial` for `suppliersId` (your sales order number). Both are indexes — `GET /v1/trade-orders/customersId=PO-00001`. Inside `identifiers` they are read-only: a `PATCH` on `identifiers.customersId` is a `200` that changes nothing. **To set or change one, write the top-level member** — `customersId.id` or `suppliersId.id` — on `POST` or `PATCH`: "Set suppliersId.id or customersId.id when creating or updating an order; owner is derived from the order's supplier or customer. An id given on create is kept, and the owner's order serial issues one only for an order created without." The member and the identifier are the same value: an order created with `"customersId": {"id": "PO-7"}` reads `identifiers.customersId "PO-7"` with the customer as `owner`; after `PATCH {"customersId": {"id": "PO-8"}}` the identifier reads `"PO-8"`, the owner is unchanged, and the old value no longer finds the order (`GET /v1/trade-orders/customersId=PO-7` → `200 null`). A non-string `id` is a coercion `400` (`targetType: "strict string"`) and neither id changes. The top-level members are non-essential; `~just(identifiers,customersId,suppliersId)` reads number and owner together.

**An order created with its own number keeps it, and the serial does not advance.** An integration that owns the order number — a web shop — sends `"suppliersId": {"id": "SHOP7052615876792"}` on create: the order keeps it, `identifiers/suppliersId` mirrors it, `GET /v1/trade-orders/suppliersId=SHOP7052615876792` finds it, and the supplier's outgoing serial is left where it was (`nextOrdinal` reads the same before and after). Without the member, the serial numbers the order. Re-sending the same id with the same body at any status, an approved order included, is `200` and changes nothing — the shape an inbound feed that re-`PUT`s every open order on every poll needs. See [Working with Purchasing → Your Purchase Order Number](purchasing.md#your-purchase-order-number-identifierscustomersid).

### Order Fields (Optional)

| Field | Type | Description |
|-------|------|-------------|
| `reservedUntil` | datetime | Stock reservation expiry (optional). Write-only: it reads `null` |
| `labels` | Label[] | Assigned labels (add/remove semantics) |

**Purchasing members.** A trade order used as a purchase order carries a further set of optional members. All are non-essential — fetch them with `~with(...)` — and all are settable on create and via `PATCH`.

| Field | Type | Description |
|-------|------|-------------|
| `supplierConfirmed` | boolean | The supplier has confirmed the order |
| `receiverNotes` | string | Notes for whoever receives the goods |
| `requestedArrivalTime`, `confirmedArrivalTime`, `expectedDepartureTime`, `expectedArrivalTime` | datetime | The date the buyer wants the goods, the date the seller commits to, when the goods are planned to leave the seller and when they are expected to arrive. On the order and on each row: see [The Four Dates](#the-four-dates) |
| `suppliersReference` | string | The supplier's own reference for the order |
| `customersReference` | string | The customer's own reference for the order |
| `suppliersInternalNotes` | string | The supplier's private notes |
| `suppliersExternalNotes` | string | The supplier's shared notes |
| `customersInternalNotes` | string | The customer's private notes |
| `customersExternalNotes` | string | The customer's shared notes |
| `underdeliveryPolicy` | `"LeaveOpen"` \| `"Cancel"` | What approving a short delivery does with the remainder. Reads `"LeaveOpen"` when never set |
| `overdeliveryPolicy` | `"Accept"` \| `"Warn"` \| `"Reject"` | What approving a surplus delivery does with it. Reads `"Accept"` when never set |
| `paymentTerm` | payment term reference | "The payment term. A new order takes it from its trade relationship, and a row from its order. Written on an order, it is also set on every row that held the order's previous term; a row that holds another term keeps it." One of `/v1/payment-terms` |
| `deliveryTerm` | delivery term reference | The delivery term, under the same rule: "The delivery term, of `/v1/delivery-terms` or of one of the Incoterm collections." |
| `supplierContactPerson` | person reference | "The supplier's contact person for the order. A new order takes the primary supplier contact of its trade relationship." |
| `customerContactPerson` | person reference | "The customer's contact person for the order. A new order takes the primary customer contact of its trade relationship." |
| `carrier` | agent reference | "The freight carrier that is to ship the order, if any" |
| `projectReference` | string | "The number of the order's project reference, one of those of its trade relationship. Another number is a 400. A relationship that has references valid today requires one of them on a new order." `null` clears it. See [Customers → Project References](customers.md#project-references) |
| `exchangeRate`, `fixedExchangeRate` | decimal, boolean | The exchange rate of the calling organization for the order, and whether it is fixed. See [The Exchange Rate of an Order](#the-exchange-rate-of-an-order) |
| `diningOption` | `"EatIn"` \| `"TakeAway"` | "How the customer consumes what the order supplies: 'EatIn' (a line whose VAT class names an `asService` class is taxed by that class) or 'TakeAway'; unset for plain retail. Setting it re-prices the lines. Any other value is a 400 naming these." See [Dining Option and Store Transfer](#dining-option-and-store-transfer) |
| `storeTransfer` | boolean | "Explicitly marks an internal store transfer. Approval requires two stores in one organization and the receiver's configured transport stock and place." Reads `false` when never set |

An unknown value for either policy is a coercion `400`. Both policies are on the order, on each of its rows and on the trade relationship (`underdeliveryPolicy` and `overdeliveryPolicy` on `/v1/trade-relationships`, written under `supply-chains:write`): see [Policies, Terms and Contacts](#policies-terms-and-contacts). What the policies do at receipt time is in [Working with Purchasing](purchasing.md#delivery-actions).

#### The Four Dates

`requestedArrivalTime`, `confirmedArrivalTime`, `expectedDepartureTime` and `expectedArrivalTime` are members of an order and of each of its rows. They read under `orders.sales:read` and are written under `orders.sales:write`, on create and by `PATCH`, on `Committed`, `Fulfilled` and `Cancelled` orders and rows too. None is in a plain `GET`. All four read `null` until written.

| Member | What it is |
|---|---|
| `requestedArrivalTime` | "The requested (desired) arrival date: when the buyer wants to take receipt of the goods." |
| `confirmedArrivalTime` | "The arrival date the seller commits to." |
| `expectedDepartureTime` | "When the goods are planned to leave the seller." |
| `expectedArrivalTime` | "When the goods are expected to arrive. The back office's next delivery of a product, its stock progression and the replenishment statistics read this date." |

One rule holds for each of them: "Written on an order, it is set on every row and replaces the rows' own, unless it is the date the order already reads. A row may be given its own afterwards, or in the same request; the order then reads the earliest of its rows' dates."

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1
{
  "requestedArrivalTime": "2027-01-10T08:00:00.000Z",
  "confirmedArrivalTime": "2027-01-11T08:00:00.000Z",
  "expectedDepartureTime": "2027-01-12T08:00:00.000Z",
  "expectedArrivalTime": "2027-01-13T08:00:00.000Z"
}
```

Response `200`. The order and both of its rows read the four dates. Then one row is given two dates of its own:

```bash
PATCH /v1/trade-order-items/com.example.itemId=PO-1-2
{"expectedArrivalTime": "2027-01-05T08:00:00.000Z", "requestedArrivalTime": "2027-01-20T08:00:00.000Z"}

GET /v1/trade-orders/com.example.orderId=PO-1~just(requestedArrivalTime,expectedArrivalTime,items~just(identifiers,requestedArrivalTime,expectedArrivalTime))
```

Response `200`. The order reads the earliest date of its rows:

```json
{
  "@type": "trade order",
  "requestedArrivalTime": "2027-01-10T08:00:00.000Z",
  "expectedArrivalTime": "2027-01-05T08:00:00.000Z",
  "items": [
    {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "c6b67fc7e90a83cd1373da75c4563dfa", "com.example.itemId": "PO-1-1"},
     "requestedArrivalTime": "2027-01-10T08:00:00.000Z", "expectedArrivalTime": "2027-01-13T08:00:00.000Z"},
    {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "450a2a9eb594c88beb8b43778d334fa2", "com.example.itemId": "PO-1-2"},
     "requestedArrivalTime": "2027-01-20T08:00:00.000Z", "expectedArrivalTime": "2027-01-05T08:00:00.000Z"}
  ]
}
```

A later `PATCH /v1/trade-orders/com.example.orderId=PO-1 {"expectedArrivalTime": "2027-01-15T08:00:00.000Z"}` sets that date on both rows; the second row keeps its own `requestedArrivalTime`.

- `null` on the order clears the date on every row.
- A line added later reads the order's dates. An order created with a date and a row with its own keeps the row's.
- A date without a time is taken as midnight UTC: `"2027-03-01"` reads `2027-03-01T00:00:00.000Z`.
- The dates filter and sort, on orders and on rows: `/v1/trade-orders~where(expectedArrivalTime>=2027-01-04)~orderBy(expectedArrivalTime:desc)`.
- A value that is no date, such as `"tomorrow"`, is a `400` `failed coercion` with path `/expectedArrivalTime`, target type `date-time` and the message `The input value was not a valid date-time`.
- Under `orders.sales:read` a `PATCH` answers `200` and writes nothing.

#### Policies, Terms and Contacts

A new order takes both delivery policies, the payment term, the delivery term and the supplier's contact person from its trade relationship (`underdeliveryPolicy`, `overdeliveryPolicy`, `defaultPaymentTerm`, `defaultDeliveryTerm` and `primarySupplierContact` there), unless the request gives them or an order rule sets them: see [What a New Purchase Order Takes, and from Where](purchasing.md#what-a-new-purchase-order-takes-and-from-where). Without a trade relationship that names them, an order and its rows read `LeaveOpen` and `Accept`, and the terms, the contacts and the carrier read `null`.

**Policies.** "Defaults from the trade relationship. Written on an order, it is set on every row and replaces the rows' own. A row may be given its own afterwards, or in the same request; an order whose rows differ reads Cancel." For `overdeliveryPolicy`, the order reads the first, in the order Accept, Reject, Warn, of its rows' policies and the policy last written on the order itself, which is `Accept` on an order never given one. An order never given a policy, whose rows were each written `Reject`, reads `Accept`; an order written `Reject` whose rows were then each written `Warn` reads `Reject`. Read the rows, not the order, to know what a delivery will meet.

```bash
PATCH /v1/trade-order-items/com.example.itemId=PO-1-2
{"overdeliveryPolicy": "Reject", "underdeliveryPolicy": "LeaveOpen"}

GET /v1/trade-orders/com.example.orderId=PO-1~just(underdeliveryPolicy,overdeliveryPolicy,items~just(underdeliveryPolicy,overdeliveryPolicy))
```

Response `200`, for an order written `Cancel` and `Warn`, whose second row was then written as above:

```json
{
  "@type": "trade order",
  "underdeliveryPolicy": "Cancel",
  "overdeliveryPolicy": "Reject",
  "items": [
    {"@type": "trade order item", "underdeliveryPolicy": "Cancel", "overdeliveryPolicy": "Warn"},
    {"@type": "trade order item", "underdeliveryPolicy": "LeaveOpen", "overdeliveryPolicy": "Reject"}
  ]
}
```

With rows `Accept` and `Reject` the order reads `Accept`. `null` on the order sets every row to `null`. The policies are written on `Committed`, `Fulfilled` and `Cancelled` orders too.

**Terms.** A term written on the order goes to the rows that held the order's previous term. A row that holds another term keeps it:

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1
{"paymentTerm": {"identifiers": {"com.example.termId": "net-10"}}}
```

Response `200`. The order and the first row, which held the order's `Net 30`, read `Net 10`; the second row keeps the `Net 60` it was given. `actions.applyHeaderTermsToItems` levels them: "Gives every row the order's own payment term and delivery term, replacing the terms rows hold from order rules or from a write on the row."

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1
{"actions": {"applyHeaderTermsToItems": true}}
```

Response `200`, and the second row reads `Net 10` too. `false` answers `200` and does nothing.

**Contacts and carrier.** Both contact persons and the carrier are written by reference:

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1
{
  "customerContactPerson": {"identifiers": {"com.example.personId": "anna-berg"}},
  "carrier": {"identifiers": {"com.example.companyId": "CARRIER"}}
}

GET /v1/trade-orders/com.example.orderId=PO-1~just(paymentTerm,carrier,supplierContactPerson,customerContactPerson)
```

Response `200`:

```json
{
  "@type": "trade order",
  "paymentTerm": {"@type": "payment term", "identifiers": {"@type": "common identifiers", "key": "77393d7b3eb16ebde7014f4f82a559bd", "com.example.termId": "net-10"}, "name": "Net 10", "status": "Active"},
  "carrier": {"@type": "company", "identifiers": {"@type": "common identifiers", "key": "1e0ef391825ee4bc7bcb441f81d345af", "com.example.companyId": "CARRIER"}, "name": "Carrier AB"},
  "supplierContactPerson": {"@type": "person", "identifiers": {"@type": "common identifiers", "key": "e63d175793f9e3ceae3e9497ae2d6da7", "com.example.personId": "olle-ek"}, "fullName": "Olle Ek", "givenName": "Olle", "familyName": "Ek"},
  "customerContactPerson": {"@type": "person", "identifiers": {"@type": "common identifiers", "key": "bea89fc6d17f0888609a9308ed04b19a", "com.example.personId": "anna-berg"}, "fullName": "Anna Berg", "givenName": "Anna", "familyName": "Berg"}
}
```

- **Hold `supply-chains:read` beside the order scopes.** The two terms, the two contact persons and the carrier are read under `orders.sales:read` and written under `orders.sales:write`, and both need `supply-chains:read` beside it. Under `orders.sales:read` alone all five read `null` on the order and on its rows, and a payment term written under `orders.sales:write` alone answers `200` and is not stored.
- **A payment term or a contact person that does not exist is created by the reference.** The answer is `200`, and the order then names a term or a person with nothing but the identifier. Read back what the order names.
- A `carrier` given as a string is a `400` `failed coercion` with path `/carrier`, target type `agent` and the message `The input value was not a valid agent`.

#### Dining Option and Store Transfer

`diningOption` is stored when the order is created and by `PATCH`, also on a `Committed` order; `null` clears it; `~where(diningOption=EatIn)` filters. Two refusals, both `400` `bad request`: `Invalid value 'Sofa' for enum 'DiningOption'. Expected 'EatIn' or 'TakeAway'.` for a value outside the two, and `The dining option of a fulfilled or cancelled order cannot be changed.` How an `asService` VAT class taxes an `EatIn` line is in [VAT](vat.md).

`storeTransfer: true` is stored on a `New` order, and the check comes at approval. `tryApprove` on such an order from a company to a person:

```json
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{"tryApprove": true}

400
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Could not approve order. An internal order requires two different stores."
}
```

Two stores of different organizations answer `400` `Could not approve order. The stores must belong to the same organization.` A write of the member on an approved order is `400` `Only an editable order can change its internal transport setup.` Picking and receiving an internal order are in [Working with Purchasing → Store Transfers](purchasing.md#store-transfers); a transfer from the setup of the stores to the receipt is in [A Store Transfer from Setup to Receipt](../../guide/examples/store-transfers.md).

### Order Fields (Writable While `New` or `Reserved`)

| Field | Type | Description |
|-------|------|-------------|
| `deliveryAddresses` | Address[] | Shipping address. A write takes a list of at most one address, in the create body or in a `PATCH` or `PUT` of the order, and applies it to the order and all its lines; ignored once the order is past `Reserved`. The `changeDeliveryAddress` action does the same |
| `invoiceAddresses` | Address[] | Billing address. Written as `deliveryAddresses` is; the `changeInvoiceAddress` action does the same |

See [Setting Addresses](#setting-addresses).

### Order Fields (Read-Only)

| Field | Type | Description |
|-------|------|-------------|
| `status` | string[] | Current order status(es) |
| `timestamp` | datetime | Order creation timestamp |
| `totalAmount` | decimal | Total order amount |
| `balanceAmount` | decimal | Remaining balance after payments |
| `payments` | Payment[] | Non-essential. The payment orders of the order |
| `shipments` | Shipment[] | Non-essential. The shipment orders of the order |
| `records` | TradeRecord[] | Non-essential — the ledger's log of what was actually done to this order. Use `~with(records)`; see [Trade Records](../trade-records.md) |
| `deliveryDiscrepancy` | string[] | Non-essential — the summarised difference between what was ordered and what arrived, with the same values as a delivery's `discrepancy` (`ZeroDelivery`, `Underdelivery`, `Overdelivery`, `None`). A shortfall that was cancelled stays in it: see [Cancelling, and Closing the Rest of a Partly Received Order](purchasing.md#cancelling-and-closing-the-rest-of-a-partly-received-order). See [Working with Purchasing](purchasing.md#status-and-discrepancy-values) |
| `deliveries` | Delivery[] | Non-essential — the goods receipts raised against this order. See [Working with Purchasing](purchasing.md#deliveries) |
| `returns` | Return[] | Non-essential — the supplier returns raised against this order. See [Working with Purchasing](purchasing.md#returns) |
| `totalAmountExclVat` | decimal | Non-essential. "The total amount of the trade order, excluding VAT" |
| `totalDiscountAmountInclVat`, `totalDiscountAmountExclVat` | decimal | Non-essential. "The sum of the discounts on the order's rows", including and excluding VAT |
| `totalSurchargeAmountInclVat`, `totalSurchargeAmountExclVat` | decimal | Non-essential. "The sum of the surcharges on the order's rows", including and excluding VAT |
| `matchingCustomerOrders` | TradeOrder[] | Non-essential. "The orders that the buyer of this order sells and that hold some of the same units." `[]` on an order without such a match |
| `matchingSupplierOrders` | TradeOrder[] | Non-essential. "The orders that the seller of this order buys and that hold some of the same units." `[]` on an order without such a match |
| `costs` | ManualCost[] | Non-essential. "The freight and duty costs entered on the order. They are entered and removed through its actions." See [Freight and Duty](#freight-and-duty) |
| `totalFreightAmount`, `totalDutyAmount` | decimal | Non-essential. The sums of the freight costs and of the duty costs "spread over the rows of the order, without VAT" |

The sums are decimals as strings. An order of two rows, 200 and 300 without VAT at 25 %, reads:

```json
GET /v1/trade-orders/com.example.orderId=PO-1~just(totalAmount,totalAmountExclVat,totalDiscountAmountInclVat,totalDiscountAmountExclVat,totalSurchargeAmountInclVat,totalSurchargeAmountExclVat)

200
{"@type": "trade order", "totalAmount": "625", "totalAmountExclVat": "500", "totalDiscountAmountInclVat": "0", "totalDiscountAmountExclVat": "0", "totalSurchargeAmountInclVat": "0", "totalSurchargeAmountExclVat": "0"}
```

A row has none of the five sums: they read `null` there. A write of any of these read-only members answers `200` and changes nothing.

An order and each of its rows also read the periods, seasons and campaigns they fall in, in the read-only, non-essential members `supplierPeriods` and `customerPeriods`: see [Resource Patterns → The periods of an order](../resource-patterns.md#the-periods-of-an-order).

### Order Item Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `product` | ProductRef | Yes | Product reference (namespaced) |
| `quantity` | decimal (string) | Conditional | Quantity ordered (use if not using instances) |
| `instances` | Instance[] | Conditional | Serialized instances (use if not using quantity) |

### Order Item Fields (Writable)

| Field | Type | Description |
|-------|------|-------------|
| `unitAmountExclVat` | decimal | Manual unit price excluding VAT (see [Manual Unit Amounts](#manual-unit-amounts)) |
| `deliveryAddresses` | Address[] (at most one) | Where this line ships to. `[]` means the line is collected in the `seller` store and lands on the buyer's own stock root; one address means it ships there. Inherits the order's delivery address unless set. Writable on `PATCH /v1/trade-order-items/{key}` while the line is `New` or `Reserved`; ignored once `Committed`; two addresses answer `400`. Non-essential — see [Orders placed at the till](#orders-placed-at-the-till-collect-in-store-and-ship-to-customer) |
| `sellerStock` | stock reference | The seller's logical stock the line is sold from. Defaults to the seller's default stock; `null` selects that default again. Must be one of the seller's stocks. Writable while the line is `New`; afterwards `409`. Non-essential — see [Which logical stock a line uses](#which-logical-stock-a-line-uses-sellerstock-and-buyerstock) |
| `buyerStock` | stock reference | The buyer's logical stock the line is received into, with the same rules as `sellerStock` applied to the `buyer`. A person has a default stock too (`Main`), so it is never empty on a sales order |
| `discountable` | boolean | Whether the line accepts discounts. Taken when the line is created only: see [Item Discountability](#item-discountability) |
| `reservedUntil` | datetime or null | Write-only. Written when the order is created, to reserve the line until that time. It reads `null`: on a pay-later order placed at the till, whose reservation does not expire, and also on an API click-and-collect order, whose reservation ends at the time that was sent (see [Click-and-Collect Order](#click-and-collect-order)) |
| `requestedArrivalTime`, `confirmedArrivalTime`, `expectedDepartureTime`, `expectedArrivalTime` | datetime | The row's own dates. Non-essential. A new row reads its order's: see [The Four Dates](#the-four-dates) |
| `underdeliveryPolicy`, `overdeliveryPolicy` | as on the order | The row's own delivery policies. Non-essential. See [Policies, Terms and Contacts](#policies-terms-and-contacts) |
| `paymentTerm`, `deliveryTerm` | term reference | The row's own terms. Non-essential. A new row takes its order's |
| `suppliersInternalNotes`, `suppliersExternalNotes` | string | "Free-text notes on the row attached by the supplier", for their own use and for the customer's. Non-essential |
| `customersInternalNotes`, `customersExternalNotes` | string | "Free-text notes on the row attached by the customer", for their own use and for the supplier's. Non-essential |
| `manufacturer` | agent reference | "The manufacturer that the supplier is to use for the row. A new row takes the primary supplier of its product in the seller's assortment, if it has one." Non-essential |

**Notes and a manufacturer on a row.** The four notes of a row are the row's own: the order's four notes of the same names are separate and are not touched. They and `manufacturer` are written at the line, also on rows of `Committed`, `Fulfilled` and `Cancelled` orders; `null` clears each.

```bash
PATCH /v1/trade-order-items/com.example.itemId=PO-1-2
{
  "suppliersInternalNotes": "Pack in pairs",
  "suppliersExternalNotes": "Mark each box",
  "customersInternalNotes": "For the spring window",
  "customersExternalNotes": "Call before delivery",
  "manufacturer": {"identifiers": {"com.example.companyId": "FACTORY"}}
}
```

Response `200`. The row reads the four notes and the manufacturer, the other row reads `null` for all five, and the order's own `customersExternalNotes` is still `null`. The notes filter: `/v1/trade-order-items~where(customersExternalNotes=Call before delivery)` finds the row. The notes read under `orders.sales:read`; `manufacturer` reads `null` there and needs a scope that reaches the agent. A note that is no string, `"suppliersInternalNotes": 5`, is a `400` `failed coercion` with path `/suppliersInternalNotes` and target type `strict string`.

### Order Item Fields (Read-Only)

| Field | Type | Description |
|-------|------|-------------|
| `totalAmount` | decimal | Line total (VAT-inclusive) |
| `unitAmountInclVat` | decimal | Unit price including VAT |
| `discountAmountInclVat` | decimal | Discount amount including VAT |
| `vatPercentage` | decimal | VAT percentage applied |
| `classification` | string | `Goods` or `Shipping`. The schema also lists `Services`; no line reads it |
| `statusDetails` | array | One row per phase the line is split across — `quantity` and `status` (see [Per-Line Status Breakdown](#per-line-status-breakdown-statusdetails)) |
| `seller` | agent reference | The store that sells and hands over this line. On an order placed at the till it is the store the cashier picked. The order-level `sellers` is the set of the lines' sellers |
| `buyer` | agent reference | The customer, per line |

`seller` and `buyer` of a line follow the order. A `seller` or `buyer` sent on a line, in the body that creates the order or in a `PATCH /v1/trade-order-items/{id}`, is not refused and changes nothing: the line reads the order's seller and customer.

> **`seller`, `buyer`, `deliveryAddresses`, `reservedUntil`, `sellerStock` and `buyerStock` are non-essential on a line.** None of them is in the order's `items` in the default form, with `?fields=all` on the order, or with `~with(items)`. Ask for them by name: `~with(items~with(seller,buyer,deliveryAddresses,statusDetails))`, a `~just(items~just(…))` projection, `GET /v1/trade-orders/{id}/items?fields=all`, or the line itself on `/v1/trade-order-items/{key}`.

#### Which logical stock a line uses: `sellerStock` and `buyerStock`

A store can keep several logical stocks (a sales stock, a demo stock, a consignment stock — see [Stock guide → Part 1](../../guide/examples/stock-inventory-guide.md#part-1-concepts--the-two-dimensional-inventory-model)). `sellerStock` names the one a line is sold from and `buyerStock` the one it is received into; without a choice they are the default stock of the line's `seller` and `buyer`. Set them per item in the create body, or on the line while it is `New`:

```bash
POST /v1/trade-orders
[{ …, "items": [{ "product": {"identifiers": {"com.example.sku": "PROD-001"}}, "quantity": "2",
                  "sellerStock": {"identifiers": {"com.example.warehouseCode": "DEMO"}} }] }]

PATCH /v1/trade-order-items/com.example.itemId=ORD-001-1
{"sellerStock": null}                                    # back to the seller's default stock

GET /v1/trade-order-items/com.example.itemId=ORD-001-1~with(sellerStock,buyerStock)
```

| Request | Answer |
|---|---|
| A stock of another store or company | `400`, `details` `The sellerStock of a trade order item must be one of the stocks of its seller.` (at creation prefixed with `Error on order item nr <n>: `) |
| A stock that does not exist, at creation | `400` `Invalid sellerStock match. The stock must match exactly one existing stock`; on an update the "must be one of the stocks" text, and no stock is created |
| A change once the line is no longer `New` (`Reserved`, `Committed`, …) | `409`, `@type` `state conflict`, `details` `The sellerStock of a trade order item can only be changed while the item is New.`, `info.status` the line's status. Sending the stock the line already has is `200` in any status |
| `"sellerStock": {"identifiers": {…}, "name": "New name"}` | selects the stock; the stock's own members are left alone |

`buyerStock` follows the same rules with "buyer". A reservation (`reservedUntil`) and an approval hold the units against the named stock, not the default one; the product's `stockLevels` still report per store. Filter lines by stock with `~where(sellerStock/identifiers/<key>=…)` or `~where(sellerStock/name=…)` — the short forms `sellerStock/<key>=…` and `sellerStock/key=…` match nothing, as for `seller`. The members read and write under the order scopes, but the stock resolves only when the key can also read stocks: without `stock:read` both read `null` and a write is a `200` that stores nothing.

---

## Creating Orders

### Basic Sales Order

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-001"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PROD-001"}},
      "quantity": 2
    }
  ]
}
```

Item amounts are derived from product prices; `unitAmountInclVat`, `totalAmount`, and other amount fields are read-only and VAT-inclusive.

### Required Fields Summary

| Field | Description |
|-------|-------------|
| `supplier` | Agent providing goods/services |
| `customer` | Agent receiving goods/services |
| `sellers` | Agents (stores) where items are picked |
| `currency` | Transaction currency |
| `items` | Order line items (at least 1 required) |

> **Important:** Both `items` and `sellers` must be non-empty arrays.

**The order establishes the trade relationship.** If no relationship exists between `customer` and `supplier`, posting the order creates one — you do not need to `POST /v1/trade-relationships` first, and a later order for the same pair reuses it.

Which agents the relationship ends up naming is not always the two you sent. Where an agent is configured to trade under a parent — a store buying on its company's account — the relationship is attached to that parent, so it is listed under the parent's `supplierRelations` and not the store's. See [Resource Patterns → Relationships created implicitly by a trade order](../resource-patterns.md#relationships-created-implicitly-by-a-trade-order) for the resolution rules and where the owners are configured.

### Purchase Order

In a purchase order the supplier is `supplier` and sole seller, and **the store that receives the goods is the `customer`** — one purchase order per receiving store. With a company as customer the order still completes, but no store's stock rises. Put your purchase price on each line as `unitAmountExclVat`, and give each line an identifier of your own so a delivery can name it:

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "PO-001"},
  "supplier": {"identifiers": {"com.example.supplierId": "SUPPLIER-001"}},
  "customer": {"identifiers": {"com.example.storeId": "STORE-001"}},
  "sellers": [{"identifiers": {"com.example.supplierId": "SUPPLIER-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "identifiers": {"com.example.itemId": "PO-001-1"},
      "product": {"identifiers": {"com.example.sku": "PROD-001"}},
      "quantity": "100",
      "unitAmountExclVat": "40.00"
    }
  ]
}
```

The price is settable while the line is `New`; after `tryApprove` a `PATCH` of it is a silent `200`. A line's quantity is not changed after creation: remove the line and add another (see [Adding, Replacing and Removing Lines](#adding-replacing-and-removing-lines)). Everything specific to buying — the purchase order number in `identifiers.customersId`, the lifecycle, finding open orders, closing a partly received one — is in [Working with Purchasing → Purchase Orders](purchasing.md#purchase-orders).

**Receiving and returning.** Once a purchase order is approved, what arrives against it is booked as a **delivery** and what goes back to the supplier as a **return** — both documents in their own right, with their own numbers, their own line counts and their own approval step. See [Working with Purchasing](purchasing.md). The purchasing members a purchase order can carry (references, notes, and the under/overdelivery policies that decide what a short or surplus receipt does to the order) are in [Order Fields (Optional)](#order-fields-optional).

### Order with Multiple Sellers

**One seller per order.** Every line of a trade order ships from one place — its seller's stock root — so `sellers` must name exactly one store. A `POST` with two sellers is refused before anything is created, whether or not the lines carry their own `seller`:

```bash
POST /v1/trade-orders
[{ "identifiers": {"com.example.orderId": "ORD-MULTI"},
   "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
   "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
   "sellers": [ {"identifiers": {"com.example.storeId": "STORE-NORTH"}},
                {"identifiers": {"com.example.storeId": "STORE-SOUTH"}} ],
   "currency": {"identifiers": {"currencyCode": "SEK"}},
   "items": [ … ] }]
```

```json
400 { "@type": "bad request", "error": "The request was invalid and could not be processed.",
      "details": "Could not create order: Several parties given; a trade needs exactly one." }
```

An order's `sellers` are fixed when the order is created: sending the order again with another store in `sellers` is refused with `400` `failed indexing`, and nothing of the request is written. See [Resource Patterns → An Existing Object Named in a List That Takes No New Elements](../resource-patterns.md#an-existing-object-named-in-a-list-that-takes-no-new-elements).

When items come from different stores, create one order per store. The same rule refuses a seller that has **several stock roots**: `400` `details` `Could not create order: <name> has several stock roots; a trade needs exactly one.` — give the selling store one stock root (see [Stock guide → Agent Stock Roots](stock.md#agent-stock-roots)). A multi-seller order can still exist — the till creates one when the cashier picks several stores (see [Orders placed at the till](#orders-placed-at-the-till-collect-in-store-and-ship-to-customer)) — and reads like any other.

### Setting Addresses

`deliveryAddresses` and `invoiceAddresses` each take a list of at most one address, in the create body and in a `PATCH` or `PUT` of the order while it is `New` or `Reserved`. The address is applied to the order and to all its lines. On any later status the write is ignored. Two addresses are refused with `400` `A trade order supports at most one delivery address.` The actions `changeDeliveryAddress` and `changeInvoiceAddress` do the same for one address.

```bash
# Create the order with its addresses
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-ADDR"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "deliveryAddresses": [
    {"line1": "Delivery Street 123", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}
  ],
  "invoiceAddresses": [
    {"line1": "Invoice Street 456", "postalCode": "11133", "cityName": "Stockholm", "countryCode": "SE"}
  ],
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PROD-001"}},
      "quantity": 1
    }
  ]
}

# Or set an address afterwards with the actions (New or Reserved orders; on a later status: 200, nothing changed)
PATCH /v1/trade-orders/com.example.orderId=ORD-ADDR/actions
{
  "changeDeliveryAddress": {
    "line1": "Delivery Street 123",
    "postalCode": "11122",
    "cityName": "Stockholm",
    "countryCode": "SE"
  }
}

PATCH /v1/trade-orders/com.example.orderId=ORD-ADDR/actions
{
  "changeInvoiceAddress": {
    "line1": "Invoice Street 456",
    "postalCode": "11133",
    "cityName": "Stockholm",
    "countryCode": "SE"
  }
}
```

### Click-and-Collect Order

A click-and-collect order is a trade order created with the `reservedUntil` field, which reserves stock for in-store customer pickup. It is posted to `/v1/trade-orders` as any order is; there is no path suffix for it, and `/v1/trade-orders~click-and-collect` answers `404`:

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "CC-001"},
  "supplier": {"@type": "company", "identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"@type": "person", "identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"@type": "store", "identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"@type": "currency", "identifiers": {"currencyCode": "SEK"}},
  "reservedUntil": "<a time in the future, ISO 8601>",
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PROD-001"}},
      "quantity": "1"
    }
  ]
}
```

**What `reservedUntil` triggers:**
1. Stock is reserved for the order items
2. Order status moves to `Reserved`
3. A picking order is created for in-store fulfillment when the seller has every line of the order in stock: at the reservation, or later when a stock move brings the stock in. While a line is out of stock the order has none (`"pickingOrders": []`)
4. When the time has passed the reservation is released: a minute after it the order and its line read `["Unreserved"]`, and the picking order is gone

With a `reservedUntil` in the future the answer is `201` with the order, `"status": ["Reserved"]`. With `"actions": {"tryApprove": true}` in the same request the order reads `["Committed"]` and has no picking order at that moment; it gets one at the next stock move of its product at the seller, when the seller then has every line in stock.

> **Note:** `reservedUntil` is a time in the future. A time in the past is not refused: the answer is `201`, the order reads `["New"]` and nothing is reserved. A `reservedUntil` on a line reserves that line in the same way. A quantity above what the store has available is not refused either: the answer is `201` and the order reads `["Reserved"]`.
>
> **`reservedUntil` is write-only.** It is taken on a write and not served on a read: the order and its lines read `"reservedUntil": null` from the moment the order is created, also with `~with(reservedUntil)` and on `/v1/trade-order-items/{id}`, and `~withAll` leaves the member out. Keep the time on your side; the order's `status` says whether the reservation still holds.

See the [Orders examples guide](../../guide/examples/orders.md#click-and-collect-orders) for the curl form and the workflow.

### Orders Placed at the Till: Collect in Store and Ship to Customer

A cashier can turn the lines in a cart into a customer order with the till's "Add to order" tile. The cashier picks a **delivery mode** — collect in store or ship to the customer — the **store** the goods come from, and a **payment mode** — pay now or pay later. The result is an ordinary trade order on `/v1/trade-orders`, so an order-management, warehouse or e-commerce integration reads it like any other. What differs is how you recognize one, how you tell the two delivery modes apart, which store hands the goods over, and what the till does to the order afterwards.

The cart itself, before the cashier completes it, is readable and changeable at `/v1/pos-terminals/{id}/cart`; its `draftOrder` is the numberless `New` order described under [Finding and polling till orders](#finding-and-polling-till-orders). See [Working with POS Carts](pos-carts.md).

This is a different thing from the [click-and-collect order](#click-and-collect-order) above, which an integration **creates** through the API with `reservedUntil`. A till order is created by the till, has no expiry, and is finished either at the till or by the integration, depending on its delivery mode.

Whether a till order can share its checkout with an ordinary sale is the POS profile's `separateOrderCheckout`: with it on, a cart that puts lines on an order cannot sell or return other lines in the same checkout, so the order and the sale never share a receipt, and a receipt feed never has to split a mixed basket from an order feed. See [POS Profiles → The Profile's Settings](../../guide/examples/pos.md#the-profiles-settings) and [Receipts of One Checkout](../receipts.md#receipts-of-one-checkout-checkoutid-and-checkoutsiblings).

#### What the till writes

- `identifiers.suppliersId` — the order number, assigned when the cart is completed. The till shows it as "Order #1000000". Every completed till order has one. An order created through the API has one when its supplier is one of your own agents under the [root organization](../../guide/examples/organization.md#the-root-organization) (see [the two numbers](#order-fields-essential)); one whose supplier is outside it reads none, as the till's open carts do (see [Finding and polling till orders](#finding-and-polling-till-orders)).
- `createdBy` — the cashier. `customer`, `buyers` and `relationship` — the customer attached to the cart. `supplier` — the company.
- `sellers` — the set of stores the cashier picked. Each line's own `seller` is the store that sells and hands over *that* line.
- `deliveryAddresses` **on each line** — `[]` for a collect-in-store line, the one address the cashier picked (prefilled from the customer's delivery or main address) for a ship-to-customer line.
- `labels` — whatever the tile's configuration applies by default plus what the cashier picked. Nothing configured, no labels. See [Configuring the "Add to order" tile](../../guide/examples/pos.md#the-order-function-collect-in-store-and-ship-to-customer).
- `reservedUntil` — `null`, on the order and on every line. A pay-later till order does not expire.

#### The delivery mode is on the line, not on the order

Read `deliveryAddresses` on the **item**. `[]` means the line is collected in its `seller` store; one address means it ships from the `seller` store to that address. Either way the line has a destination: a shipped line goes to that address as a place, a collected line goes to the buyer's own stock root, which is why a collected order moves `physicalQuantity` at the seller just as a shipped one does (see [Fulfill Order](#fulfill-order-tryfulfill)). The four members that matter are non-essential on a line, so name them:

```bash
GET /v1/trade-orders/suppliersId=1000000~just(status,reservedUntil,deliveryAddresses,items~just(identifiers/key,deliveryAddresses,seller~just(name,identifiers/key)))
```

A collect-in-store line:

```json
{
  "status": ["Reserved"],
  "reservedUntil": null,
  "deliveryAddresses": [
    { "line1": "Delivery Street 123", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE" }
  ],
  "items": [
    { "identifiers": "{itemKey}", "deliveryAddresses": [], "seller": { "name": "Store 001", "identifiers": "{storeKey}" } }
  ]
}
```

A ship-to-customer line:

```json
{
  "status": ["Committed"],
  "deliveryAddresses": [ { "line1": "Delivery Street 123", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE" } ],
  "items": [
    { "deliveryAddresses": [ { "line1": "Delivery Street 123", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE" } ],
      "seller": { "name": "Store 001" } }
  ]
}
```

**The order-level `deliveryAddresses` cannot tell them apart.** It is the union of the order's own delivery address and every line's address, and the order's own address is the customer's address on file. So the collect-in-store order above lists an address at order level while its only line reads `[]`. See [gotcha 58](../common-gotchas.md#58-the-order-level-deliveryaddresses-is-a-union-not-the-delivery-mode).

The line's `deliveryAddresses` is writable through the API as well, on `PATCH /v1/trade-order-items/{key}`, while the line is `New` or `Reserved`: `[]` marks it collected in store, one address makes it a shipped line, two addresses answer `400` with `"A trade order item supports at most one delivery address."` Once the line is `Committed` the write is a `200` that changes nothing. On an order created through the API, a line that has not been set inherits the order's delivery address.

#### Which store hands the goods over

The line's `seller`. The order-level `sellers` is the set of the lines' sellers — one store for a typical till order, but the cashier can send lines to different stores in separate confirmations, so treat `sellers` as a set and read the line. The picking order the till raises names the same store as its `issuer`.

#### What the order looks like right after the cart is completed

| | Pay later | Pay now |
|---|---|---|
| `status` | `["Reserved"]`; line `statusDetails` `[{"quantity": "1", "status": "Reserved"}]` | `["Committed"]`; line `statusDetails` Committed |
| `payments` | `[]` | One payment order, `status ["Debited"]`, `limitAmount` = the line total, `payer` the customer, `payee` the seller store |
| `balanceAmount` | Negative: the amount still owed (`"-2990"` on a `"2990"` order) | `"0"` |
| `records` | One trade record, action `Reserve` | One trade record, action `Commit` |
| `pickingOrders` | One, `status ["New"]`, `issuer` the seller store, its item's `source` and `destination` the store's stock place | Same — the till raises a picking order for **both** delivery modes |
| `shipments` | `[]` | `[]` |
| Stock level at the seller store | `reservedQuantity` up and `availableQuantity` down by the line quantity; `totalQuantity` and `physicalQuantity` unchanged | `availableQuantity` and `totalQuantity` down by the line quantity; `reservedQuantity` and `physicalQuantity` unchanged |
| POS slip | One, `slipKind "order"`, action `Reserve` with the product name and quantity, `paymentRecords []`. No receipt | No slip. One receipt, `type` `Other`, with the full amount |

Read `payments` and `balanceAmount` for whether an order is paid; do not infer it from `status`. A `Committed` order with `payments: []` and a negative `balanceAmount` is unpaid.

**The prepayment receipt is of type `Other`.** On a pay-now order the till writes one receipt when the cart is completed. Its `type` is `Other`, its line names the order line it settles (`orderItems`), and its `totalAmount`, the line's `totalAmount` and its `payments` all carry the full amount:

```bash
GET /v1/receipts~where(orders~any(identifiers/suppliersId=1000001))~first~just(identifiers,type,totalAmount,items~just(product/name,quantity,totalAmount,orderItems~just(identifiers/key)),payments~just(method~just(identifiers/methodId),amount),orders~just(identifiers/suppliersId,status))
```

```json
{ "identifiers": { "key": "…", "receiptID": "EXA00000000001" }, "type": "Other", "totalAmount": "2190",
  "items": [ { "product": "Product 2", "quantity": "1", "totalAmount": "2190",
               "orderItems": [ { "identifiers": "{itemKey}" } ] } ],
  "payments": [ { "method": "com.example.card", "amount": "2190" } ],
  "orders": [ { "identifiers": "1000001", "status": ["Committed"] } ] }
```

It is the only receipt the order gets: the hand-over of a pay-now order writes none, and the receipt's `orders` reads the order as `Fulfilled` once the goods are handed over. A period report does not count a receipt of type `Other` in `salesReceipts`, nor its amount in `salesAmount`. A receipts reader that books only receipts of type `Sale` as revenue misses the order: take its amount from this receipt, and match the receipt to the order through `orders` or the line's `orderItems`. See [Receipts → Item-to-Order Navigation](../receipts.md#item-to-order-navigation-the-orderitems-member). On a Norwegian profile the prepayment is documented on a `prepayment` slip instead of on a receipt.

#### What happens next, per delivery mode

**Collect in store — the till finishes it.** The customer comes to the line's `seller` store, the cashier opens the order by number, customer or scan and hands it over; the till only offers the hand-over at a till whose store is the line's `seller`. The remaining amount is paid in that sale. Afterwards the order reads:

- `status ["Fulfilled"]`, line `statusDetails` Fulfilled, `balanceAmount "0"`.
- `payments`: one payment order for the full amount, `Debited`.
- `records`: a second trade record. On a pay-later order its line carries three actions in this order — `Unreserve`, `Commit`, `Fulfill`; on a pay-now order it carries one, `Fulfill`.
- `pickingOrders []` — the picking order is gone once the line is fulfilled. `shipments []`.
- While the picking order is there, its rows can be begun, finished and cancelled through the API under `logistics:write`: see [Purchasing → Picking Rows](purchasing.md#picking-rows).
- Pay-later order: one receipt, `type` `Sale`, with the full `totalAmount`, its line's `orderItems` pointing at the order line and `orders` at the order, now `Fulfilled`. It is the order's only receipt. Pay-now order: no receipt; the order's only receipt stays the one of type `Other` written when the cart was completed.
- Stock level at the seller store, pay-later order: `totalQuantity` down by the line quantity, `reservedQuantity` back down, `availableQuantity` as it was. Pay-now order: the level stays as it read after the cart was completed. For both, `physicalQuantity` at the store's stock root is down by the line quantity.
- Pay-later order: no new POS slip. Pay-now order: one POS slip, `slipKind "delivery-note"`, with the order in `orders`, an action `Fulfill` with the product name and quantity, and `paymentRecords []`.

There is nothing for the integration to write. Do not send `tryFulfill` to a collect-in-store order from the API: the till is what hands the goods over and takes the payment. On a pay-later order that is still `Reserved` the action answers `200` and fulfills the order unpaid: it reads `["Fulfilled"]` with `payments` `[]` and `balanceAmount` still negative, a second trade record with `Unreserve`, `Commit` and `Fulfill`, and `pickingOrders` `[]`; the units leave the store's stock and its stock root, and no receipt and no POS slip is written.

**Ship to customer — the warehouse or the integration finishes it.** Ship from the line's `seller` store to the line's `deliveryAddresses[0]`, then tell CommerceOS the goods left:

```bash
PATCH /v1/trade-orders/suppliersId=1000001/actions
{"tryFulfill": true}
```

`200 {"@type": "trade order actions"}`. Read back: `status ["Fulfilled"]`, line Fulfilled, `balanceAmount "0"`, a second trade record with one `Fulfill` action, `pickingOrders []`, `shipments []` — `tryFulfill` raises no shipment order (see [Where Shipment Orders Come From](#where-shipment-orders-come-from)). The units leave the line's `seller` stock and its stock root's place and land at the line's delivery address as a place, as for any order (see [Fulfill Order](#fulfill-order-tryfulfill)). This holds when the customer was attached to the till cart after the order was opened and has since returned goods over the till: the return is booked out of the customer's stock, so the later sale to the same customer fulfills.

Booking a delivery on `/v1/deliveries` is the alternative, described under [Where Shipment Orders Come From](#where-shipment-orders-come-from), and an order the till made takes it as any order does. For a pay-now order of one line, `POST /v1/deliveries` with `[{"order": {"identifiers": {"suppliersId": "1000001"}}}]` answers `200` with a delivery that reads `["New"]`, the line's `seller` store as `sender`, the customer as `receiver`, and one row with `quantity` `"0"` and `expectedQuantity` `"1"`. After `PATCH /v1/delivery-items/{key}` with `{"quantity": "1"}` and `PATCH /v1/deliveries/{id}/actions` with `{"approve": true}`, both `200`, the delivery reads `["Delivered"]` and the order `["Fulfilled"]` with `balanceAmount` `"0"`, a second trade record with one `Fulfill` action, `pickingOrders` `[]` and `shipments` `[]`; `physicalQuantity` at the store's stock root is down by the quantity.

#### Cancelling a till order

| Who | Order state | Result |
|---|---|---|
| API `{"tryCancel": true}` | `Reserved` (pay later, not picked up) | **Refused**, `400` `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.` The order stays `Reserved` and the reservation is kept, as the [`tryCancel` preconditions](#cancel-order-trycancel) say |
| Till, cancel the order or a line | `Reserved` | `status ["Unreserved"]`, line `statusDetails` Unreserved, a second trade record with one `Unreserve` action, a POS slip (`slipKind "order"`, action `Unreserve`), the reservation released from the stock level, `balanceAmount "0"` while `totalAmount` stays |
| API `{"tryCancel": true}` | `Committed`, paid now, not yet shipped | **Refused**, `400`, nothing cancelled: the prepayment was taken in a till, and the refund has to be made where the payment was — `details` `The cancellation would refund a payment taken in a till (<method>); do it in the POS, where the refund is documented.` See [the refund gate](#cancel-order-trycancel) |
| Till | `Committed`, paid now | The till cancels with a refund, referenced to the original payment where the method supports it and otherwise paid out, documented on a receipt (Sweden) or a `prepayment-refund` slip (Norway) |

`Unreserved` is the status of a pay-later till order cancelled at the till. Map it to "cancelled" in an external system, alongside `Cancelled`. On an `Unreserved` order `tryApprove` answers `200` and changes nothing, while `tryFulfill` commits and fulfills it in one call: an integration that treats `Unreserved` as cancelled must not send `tryFulfill` for it. See [the orders integration template](../integration-templates/orders-integration.md#status-mapping-to-external-system).

#### Finding and polling till orders

**By the store that has to hand over or ship.** The identifier goes directly under `sellers/`, not under `sellers/identifiers/` ([gotcha 56](../common-gotchas.md#56-a-filter-through-an-array-relation-takes-the-identifier-directly-under-the-relation-name)), and there is no line-level seller filter:

```bash
GET /v1/trade-orders~where(sellers/com.example.storeId=STORE-001)              # matches
GET /v1/trade-orders~where(sellers/key={storeKey})                             # matches
GET /v1/trade-orders~where(sellers/identifiers/com.example.storeId=STORE-001)  # 200 []
GET /v1/trade-orders~where(items/seller/com.example.storeId=STORE-001)         # 200 [] — no line-level form

# The finder form, with a modifiedTag for polling
POST /v1/trade-orders/find
{"seller": {"identifiers": {"key": "{storeKey}"}}}
```

The finder answers under `orders.sales:read`, and `seller` needs a scope that reaches agents beside it (`customers:read`, `suppliers:read` or `supply-chains:read`): without one the answer is `200` with no results. Its scope, its tag and its members are in [Resource Patterns → Finders](../resource-patterns.md#each-finders-scope-tag-and-members).

**Awaiting pickup** — pay later, not yet handed over — is `~where(status=~Reserved)`. **Incremental polling** is `/after/{timestamp}` (last modification, the default) or `/after(create)/{timestamp}` (placement); those are the only two modes, and a `/after(status)/…` is a `404` — see [Time-relative queries](../../guide/examples/orders.md#time-relative-queries).

**Every open cart at a till is a `New` trade order without a number.** It is served by `/v1/trade-orders`, by `/after/…` and by `~where(status=~New)`: `status ["New"]`, no `suppliersId`, `items []` (or the lines still in the cart), `timestamp` = when the cart was opened, `totalAmount "0"`. A poller that treats every `New` order as "order received" acts on carts. Filter on the order number, which every completed till order has, and every API-created order whose supplier is under the [root organization](../../guide/examples/organization.md#the-root-organization):

```bash
GET /v1/trade-orders~where(identifiers/suppliersId)~take(50)
GET /v1/trade-orders/after/{timestamp}~where(identifiers/suppliersId)~take(50)

# Orders without a number: the open carts, and every API-created order whose supplier is outside the root organization.
# A cart is `New`; an order of the second kind can be in any status.
GET /v1/trade-orders~where(!identifiers/suppliersId)~take(50)
```

`~where(status!=New)` also hides them, but hides API-created orders that are still `New` too. `~where(suppliersId)` matches everything, and `~where(items~count)` does not help either — a cart with lines in it has items. See [gotcha 59](../common-gotchas.md#59-every-open-pos-cart-is-a-new-trade-order-without-a-number).

**Collect from ship, server-side.** Per line, with a nested filter; the flat spellings look like filters and are not:

```bash
# At least one line shipped to the customer
GET /v1/trade-orders~where(items~where(deliveryAddresses~first/line1)~count)~take(50)
# At least one line collected in store
GET /v1/trade-orders~where(items~where(!deliveryAddresses~first/line1)~count)~take(50)
# Single-line orders, by the first line — combine with the order-number filter, or the ~count=1 form matches carts too
GET /v1/trade-orders~where(identifiers/suppliersId,items~first/deliveryAddresses~count=0)~take(50)
GET /v1/trade-orders~where(identifiers/suppliersId,items~first/deliveryAddresses~count=1)~take(50)

# These are not filters
GET /v1/trade-orders~where(items/deliveryAddresses~count=0)            # 200 []
GET /v1/trade-orders~where(items/deliveryAddresses~first/line1)        # 200 []
GET /v1/trade-orders~where(!items/deliveryAddresses~first/line1)       # every order
```

For anything but a quick count, project the lines and classify each in the client — this one call gives everything an integration needs to route a till order:

```bash
GET /v1/trade-orders~where(identifiers/suppliersId)~just(identifiers/suppliersId,status,items~just(product/name,quantity,statusDetails,seller~just(identifiers/key,name),deliveryAddresses))~take(50)
```

```json
[
  { "identifiers": "1000000", "status": ["Fulfilled"],
    "items": [ { "product": "Product 1", "quantity": "1",
                 "statusDetails": [ { "quantity": "1", "status": "Fulfilled" } ],
                 "seller": { "identifiers": "{storeKey}", "name": "Store 001" },
                 "deliveryAddresses": [] } ] },
  { "identifiers": "1000001", "status": ["Fulfilled"],
    "items": [ { "product": "Product 2", "quantity": "1",
                 "statusDetails": [ { "quantity": "1", "status": "Fulfilled" } ],
                 "seller": { "identifiers": "{storeKey}", "name": "Store 001" },
                 "deliveryAddresses": [ { "line1": "Delivery Street 123", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE" } ] } ] },
  { "identifiers": "1000002", "status": ["Unreserved"],
    "items": [ { "product": "Product 1", "quantity": "1",
                 "statusDetails": [ { "quantity": "1", "status": "Unreserved" } ],
                 "seller": { "identifiers": "{storeKey}", "name": "Store 001" },
                 "deliveryAddresses": [] } ] }
]
```

See [gotcha 61](../common-gotchas.md#61-flat-itemsdeliveryaddresses-filters-match-nothing-or-everything-when-negated) for the flat forms.

The stores a cashier can pick from, and the labels the tile applies, are configured on the tile's order function — see [The order function](../../guide/examples/pos.md#the-order-function-collect-in-store-and-ship-to-customer). The curl form of everything above is in the [Orders examples guide](../../guide/examples/orders.md#orders-placed-at-the-till-collect-in-store-and-ship-to-customer).

### Idempotent Order Creation (PUT)

Use PUT for idempotent creation when the identifier is known:

```bash
PUT /v1/trade-orders/com.example.orderId=ORD-001
{
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PROD-001"}},
      "quantity": 2
    }
  ]
}
```

---

## Order Items

### Item Structure

Each order item represents a line in the order:

```json
{
  "product": {"identifiers": {"com.example.sku": "PHONE-X"}},
  "quantity": 2
}
```

Or with a serialized instance:

```json
{
  "product": {"identifiers": {"com.example.sku": "PHONE-X"}},
  "instances": [{"imei": "123456789012345"}]
}
```

### Adding, Replacing and Removing Lines

The lines of an order are written through the order while it is unapproved. The writes need `orders.sales:write`, and adding a line also needs a scope that reads products (`products:read`): without one the `POST` answers `400` `Could not establish an identity of type product from {"identifiers":{…}}`.

| Request | What it does |
|---|---|
| `POST /v1/trade-orders/{id}/items` with one object | Adds a line: `201` and the line |
| `POST /v1/trade-orders/{id}/items` with an array, or `POST /v1/trade-orders/{id}/items/add` with an array | Adds each element: `200` and the lines added |
| `PUT /v1/trade-orders/{id}/items/{identifier}={value}` at an identifier that names no line | Adds a line with that identifier: `200` and the line. The same `PUT` again adds none |
| `PATCH /v1/trade-orders/{id}/items` with an array | An element that names a line of the order writes it; an element without identifiers, or with identifiers no line of the order has, is a new line and needs a `product` and a `quantity`. `200` and the elements sent |
| `PATCH /v1/trade-orders/{id}/items` with `{"add": […], "remove": […]}` | Adds and removes by name: `200` and the whole list |
| `PUT /v1/trade-orders/{id}/items` with an array | Replaces the list: the lines it names stay, new elements are added, the rest are removed |
| `DELETE /v1/trade-orders/{id}/items/{line}` or `DELETE /v1/trade-order-items/{line}` | Removes the line: `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`. The same again answers `200` without a body |
| `PUT /v1/trade-orders/{id}/items/{line}` with `null` | Removes the line and answers it emptied (`quantity "0"`, no product). The same again answers `204` |

Add a line with a price of its own:

```bash
POST /v1/trade-orders/com.example.orderId=ORD-001/items
{
  "identifiers": {"com.example.itemId": "ORD-001-2"},
  "product": {"identifiers": {"com.example.sku": "PROD-002"}},
  "quantity": "2",
  "unitAmountExclVat": "50"
}
```

Response `201`:

```json
{
  "@type": "trade order item",
  "identifiers": {"@type": "common identifiers", "key": "22e9d420121bafb36207c2815e63cdfe", "com.example.itemId": "ORD-001-2"},
  "product": {"@type": "product", "identifiers": {"@type": "common identifiers", "key": "29df36a50172cdbbc1eb76932a526b60", "com.example.sku": "PROD-002"}, "name": "Product 2", "gtin": [], "status": "Active"},
  "quantity": "2",
  "classification": "Goods",
  "totalAmount": "125",
  "unitAmountInclVat": "62.5",
  "discountAmountInclVat": "0",
  "vatPercentage": "25"
}
```

Re-price one line and add another in one request. The order here has a line `ORD-001-1` of one unit. The first element names that line, the second has no identifiers and is new:

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/items
[
  {"identifiers": {"com.example.itemId": "ORD-001-1"}, "unitAmountExclVat": "70"},
  {"product": {"identifiers": {"com.example.sku": "PROD-002"}}, "quantity": "2", "unitAmountExclVat": "20"}
]
```

Response `200`: the two lines, the first with `totalAmount "87.5"`, the second new with `totalAmount "50"`.

What holds for every one of these writes:

- **A new line is `New`** and reads the order's dates (see [The Four Dates](#the-four-dates)). Given a `reservedUntil` it is `Reserved`, and the order then reads `["New", "Reserved"]`. `unitAmountExclVat` and `discountable` may be given with it.
- **The order's own body adds no line.** `PATCH /v1/trade-orders/{id} {"items": [<a new element>]}`, and the whole order sent again with one more line, answer `200` and add nothing. An element there that names a line of the order writes that line's price. Add lines at `/v1/trade-orders/{id}/items`.
- **A line's `quantity` and `product` are not changed after creation.** A `PATCH` with them answers `200` and the line is unchanged. Remove the line and add another.
- **Lines are added only while the order is unapproved, and a line is removed only while it is `New`.** A `Reserved` line stays where it is; a line can still be added beside it.
- **A product that does not exist is created.** A line whose `product` names an identifier no product has creates a product with the name `Unnamed product` and status `Active`, and the line's total is `0`. Read back what the line names.
- **A manual discount that names a removed line is taken off every line it named.** Two lines under one 10 % discount, one of them removed: the other goes back to its full amount, the order's `manualDiscounts` reads `[]` and the discount is gone. Read the amounts back and enter a discount again: `PATCH /v1/trade-orders/{id}` with `{"manualDiscounts": [{"@type": "percentage manual discount", "percentage": "10", "discountedItems": [{"identifiers": {…the line…}}]}]}`.
- **The answer shows each line as it stands when the request ends.** The order is priced once for each write of its lines, not once for each line.
- **Under `orders.sales:read` nothing is written:** a `POST` answers `400` `Found no matching 'trade order item' using this index. Check identifiers.` and a `DELETE` `200` `{"deletedCount": 0, "info": "Nothing happened"}`.

Refusals:

| Request | Answer |
|---|---|
| One object `POST`ed that names a line the order has | `409` `conflict`, `This resource, or a resource with these identifiers, already exists.`, with `suggestion` `Try PATCH with array body to modify array elements.` |
| Any way of adding a line, on an approved order | `409` `state conflict`, `details` `Lines can only be added while the order is unapproved.`, `info.status` `["Committed"]` or `["Fulfilled"]` |
| `DELETE` at either address, `PUT null`, or a `PUT` of the list that leaves the line out, for a line that is not `New` | `409` `state conflict`, `details` `A line can only be removed while it is New.`, `info.status` `["Reserved"]` or `["Committed"]` |
| A line with `quantity` `0` or none | `400` `Error on order item: All items must have a quantity greater than zero` |
| A line without a `product` | `400` `Missing or invalid member 'undefined' of the input object. Expected object of type product` |
| `POST` or `PATCH` of `/v1/trade-order-items` | `400` `An order line is created under its order: POST /v1/trade-orders/{id}/items.` |
| A line of another order named in a `PATCH` of the list, in the order's own body, or in the order sent again | `400` `Item does not belong to the order.` A `DELETE` of another order's line under this order's list answers `200` and removes nothing |
| A write of a line of the order that a till cart makes | `400` `A cart's lines are written through its terminal: /v1/pos-terminals/{id}/cart/items.` |
| Removing a line of an order that is open or parked in a POS checkout: an order made elsewhere and taken into a sale on a till | `409` `state conflict`, `Cannot remove a line that is in an active POS checkout (open or parked on a terminal). Complete or clear the sale first.` |

```json
DELETE /v1/trade-orders/com.example.orderId=ORD-002/items/com.example.itemId=ORD-002-2

409
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "A line can only be removed while it is New.",
  "info": {"status": ["Reserved"]}
}
```

A worked sequence with curl is in [Order Examples → Changing an Order Before It Is Approved](../../guide/examples/orders.md#changing-an-order-before-it-is-approved).

### Product Identifier Requirements

Product identifiers must use a **fully qualified namespace**:

```jsonc
// WRONG - bare key
{"product": {"identifiers": {"sku": "PROD-001"}}}

// RIGHT - namespaced key
{"product": {"identifiers": {"com.example.sku": "PROD-001"}}}
```

### Item Classification

Items are automatically classified based on the product:

| Classification | Description | Examples |
|----------------|-------------|----------|
| `Goods` | Physical products and services | Phones, accessories, plans, subscriptions |
| `Shipping` | Delivery charges | Freight, express delivery |

> **Note:** The API returns only `Goods` or `Shipping`. The schema allows `Services` as a value, but no line reads it: service products (like mobile plans) read `Goods`.

```bash
# View item classifications
GET /v1/trade-orders/com.example.orderId=ORD-001/items~with(classification)
```

### Accessing Order Items

```bash
# All items
GET /v1/trade-orders/com.example.orderId=ORD-001/items

# Specific item by identifier
GET /v1/trade-orders/com.example.orderId=ORD-001/items/{itemId}

# Item count
GET /v1/trade-orders/com.example.orderId=ORD-001/items/count

# Items with full details
GET /v1/trade-orders/com.example.orderId=ORD-001/items~withAll

# First item — use the operator, not a positional index
GET /v1/trade-orders/com.example.orderId=ORD-001/items~first
```

> **Note:** `items` is keyed by database key or common identifiers, so a **positional index does not resolve** — `/items/0` is a `404`, not the first line. Address a line by its key or identifier, or reach one with an operator: `~first`, `~last`, `~take(n)`, `~where(...)~first`. This applies to every collection whose elements you address by key; a plain scalar array such as `gtin` does take `/0`. See [Array Index Access](../resource-patterns.md#array-index-access).

---

## Instance Tracking (IMEI/Serial)

For serialized products (phones, devices), use `instances` instead of `quantity`. Instance tracking enables:

- Individual unit tracking through the supply chain
- IMEI/serial number association with sales
- Warranty and service history per unit
- Plan-to-device linking

A line's units are written and read in two members: `instances`, the short form this section uses (`imei`, `phoneImei`), and `productInstances`, the full form with `identifiers`, `serialNumber` and `domain`. The API's own description names `productInstances` as the member to use in place of `instances`: see [Product Instances](../../guide/examples/product-instances-tracking.md).

### Instance Types

| Instance Type | Instance Field | Description |
|---------------|----------------|-------------|
| `MobileDevice` | `imei` | Device IMEI number |
| `MobilePlan` | `phoneImei` | References device IMEI from earlier item |

### Mobile Device with IMEI

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-DEVICE"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "instances": [{"imei": "123456789012345"}]
    }
  ]
}
```

### Mobile Plan with Phone Reference

Mobile plans reference the device's IMEI via `phoneImei`:

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-BUNDLE"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "instances": [{"imei": "123456789012345"}]
    },
    {
      "product": {"identifiers": {"com.example.sku": "PLAN-001"}},
      "instances": [{"phoneImei": "123456789012345"}]
    }
  ]
}
```

### Multiple Devices in One Order

> **Important:** Each order item supports only **one** `imei`/`phoneImei` entry per item. When multiple entries are provided in a single item's `instances` array, only the first is used. To order multiple serialized devices or plans, create separate items—one per IMEI, or write the units in `productInstances` (see [Product Instances & Tracking](../../guide/examples/product-instances-tracking.md)).

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-MULTI-DEVICE"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "instances": [{"imei": "123456789012345"}]
    },
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "instances": [{"imei": "123456789012346"}]
    },
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "instances": [{"imei": "123456789012347"}]
    }
  ]
}
```

### Instance Tracking Rules

1. **Order matters:** A `MobilePlan` with `phoneImei` must appear **after** the `MobileDevice` item with the matching IMEI in the same order. The `phoneImei` field can only link to devices that appear **earlier** in the same order's item list.

2. **Product setup required:** Products need `instanceType` set during product creation:
   ```bash
   PUT /v1/products/com.example.sku=PHONE-001
   {"instanceType": "MobileDevice", ...}
   ```

3. **Quantity and the list.** A line written with `instances` and no `quantity` takes the length of the list as its quantity, except for `MobileDevice` and `MobilePlan`: there the line holds one unit, its `quantity` reads `"1"` whatever the length of the list, and only the first `imei` or `phoneImei` is taken. Use one line for each device or plan. For other instance types `instances` keeps no serial numbers: two elements read `"quantity": "2"` and one unit entry without a serial number. To put several named units on one line, write them in `productInstances` on a product with serial number registration: each element is one unit with its `serialNumber`, and the quantity is their number.

4. **IMEI uniqueness not enforced:** The API does not validate that an IMEI is unique within an order. Duplicate IMEIs in the same order will not trigger a validation error.

5. **Write envelopes on a unit:** In `instances`, each element and its `imei` and `phoneImei` take a write envelope (`[{"imei": {"@if": "true", "@value": "123456789012345"}}]`). On a line written with `productInstances`, the `domain` of a unit and each member of it take one, and a value of the wrong kind is refused: `"domain": {"storage": "128GB"}` answers `400` `'storage' takes a number.` and no order is made, while `"128"` is stored as `128`. A plan whose `domain.device` finds no unit answers `400` `No product instance matches 'device'.` See [Product Instances → Directives in domain, and What a Member Takes](../../guide/examples/product-instances-tracking.md#54-directives-in-domain-and-what-a-member-takes).

### Querying by Instance

```bash
# Find order containing a specific IMEI. The IMEI is in the unit's identifiers, and a filter
# does not reach through the two lists by a flat path: items/instances/imei=... answers null
GET /v1/trade-orders~where(items~where(instances~where(identifiers/imei=123456789012345)~count>0)~count>0)~first

# Get instances for an order item (by item identifier)
GET /v1/trade-orders/com.example.orderId=ORD-001/items/{itemId}/instances
```

---

## Order Amounts and Totals

### Amount Calculation

Order amounts are calculated automatically based on:

1. **Product price** (from price list matching seller/currency)
2. **VAT class** (the product's own or its group's) and the VAT rule for it in the selling store's VAT area
3. **Quantity or instance count**
4. **Discounts** (if any)

### Amount Fields

| Level | Field | Description |
|-------|-------|-------------|
| Order | `totalAmount` | Grand total order amount (VAT-inclusive) |
| Order | `balanceAmount` | Remaining balance after payments |
| Item | `unitAmountInclVat` | Unit price including VAT |
| Item | `totalAmount` | Line total (VAT-inclusive) |
| Item | `discountAmountInclVat` | Discount amount including VAT |
| Item | `vatPercentage` | VAT percentage applied |

### Amount Calculation Example

All amounts are VAT-inclusive:

```
Product: Widget
Price: 199.00 SEK (including 25% VAT)
VAT Percentage: 25%
Quantity: 3

unitAmountInclVat = 199.00
totalAmount (item) = 199.00 × 3 = 597.00
totalAmount (order) = 597.00
balanceAmount = -597.00 (Committed or Reserved, before payments)
```

`balanceAmount` is what is still owed, and it is **negative** while unpaid: `0` on a `New` order, `-597.00` once the lines are reserved or committed and nothing has been paid, `0` again once the payments cover the total. A cancelled or unreserved order reads `0` while its `totalAmount` stays.

### Fetching Amounts

```bash
# Order totals
GET /v1/trade-orders/com.example.orderId=ORD-001~with(totalAmount,balanceAmount)

# Item amounts
GET /v1/trade-orders/com.example.orderId=ORD-001/items~with(unitAmountInclVat,totalAmount,vatPercentage)
```

---

## Manual Unit Amounts

The `unitAmountExclVat` property allows you to set a manual unit price (excluding VAT) that overrides computed pricing. Once set, the item bypasses **price rules** but discounts still apply (unless `discountable=false` is also set on the item).

### When to Use Manual Unit Amounts

- **Custom pricing:** Override standard prices for special customers or negotiations
- **Promotional items:** Set items to zero cost for gifts or promotions
- **External pricing:** Apply prices from external systems (ERP, POS with embedded prices)
- **Price adjustments:** Correct pricing without creating new price list entries

### Setting Manual Unit Amounts

#### On Order Creation

Include `unitAmountExclVat` on items when creating the order:

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-MANUAL-001"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "SERVICE-INSTALL"}},
      "quantity": 1,
      "unitAmountExclVat": "129.00"
    }
  ]
}
```

#### Updating an Existing Item

Update the unit amount on an item that's still in an editable status (`New` only). The price is written at three addresses: at the line (`/v1/trade-order-items/{itemId}`), in the order's list (`PATCH /v1/trade-orders/{id}/items` with an array whose element names the line) and in the order's own `items` (`PATCH /v1/trade-orders/{id} {"items": [{"identifiers": {…}, "unitAmountExclVat": "…"}]}`):

```bash
PATCH /v1/trade-order-items/{itemId}
{
  "unitAmountExclVat": "129.00"
}
```

Or using the item's key directly:

```bash
PATCH /v1/trade-order-items/{trade-order-item-key}
{
  "unitAmountExclVat": "149.50"
}
```

### Constraints

| Constraint | Description |
|------------|-------------|
| **Non-negative** | Value must be ≥ 0; a negative amount is a `400` `The unitAmountExclVat of a trade order item cannot be negative.` |
| **Editable items only** | Written while the line is `New`, at all three addresses. On a `Reserved` line another price answers `409` `state conflict` at all three, `details` `The unitAmountExclVat of a trade order item can only be changed while the item is New.`, `info.status` `["Reserved"]`; the price the line already reads answers `200`. On a `Committed` line a price answers `200` and the line is unchanged |
| **Not cleared by `null`** | `"unitAmountExclVat": null` answers `200` and leaves the price |
| **Bypasses price rules** | Item no longer participates in price rules; discounts still apply unless `discountable=false` |
| **Decimal format** | A string (`"129.00"`) or a number (`129`) is taken; the answer reads a string without trailing zeros (`"129"`) |

### Related Fields

| Field | Access | Description |
|-------|--------|-------------|
| `unitAmountExclVat` | Read/Write | Manual unit amount excluding VAT |
| `unitAmountInclVat` | Read-only | Calculated from `unitAmountExclVat` + VAT |
| `totalAmount` | Read-only | Line total (quantity × unit amount including VAT) |
| `vatPercentage` | Read-only | VAT percentage applied to this item |

### Example: Free Promotional Item

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-PROMO-001"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "MAIN-PRODUCT"}},
      "quantity": 1
    },
    {
      "product": {"identifiers": {"com.example.sku": "FREE-GIFT"}},
      "quantity": 1,
      "unitAmountExclVat": "0.00"
    }
  ]
}
```

### Notes

- **Clearing manual amounts:** A manual unit amount is not cleared: `null` answers `200` and leaves it. To revert to computed pricing while the line is `New`, remove the line and add it again without the amount.
- **With a reservation:** An order can be created with a line that has both `reservedUntil` and `unitAmountExclVat`.
- **VAT calculation:** The VAT percentage comes from the product's VAT class (own or inherited) and the rule for it in the seller's VAT area. `unitAmountExclVat` is the net manual price you write; `unitAmountInclVat` is read-only and derived. See [VAT](vat.md#vat-areas-and-the-reference-pack).
- **Interaction with discounts:** If you also apply a `manualDiscount` to the item, the discount operates on top of the manual unit amount.
- **Order recalculation:** Setting `unitAmountExclVat` triggers automatic recalculation of all order totals.

---

## Discounts

### Discount Types

| `@type` | Member | Example |
|------|-------------|---------|
| `percentage manual discount` | `percentage`, from 0 to 100 | 10 % off |
| `fixed reduction manual discount` | `amount` | 50 SEK off |
| `fixed price manual discount` | `amount` | The line at 150 SEK |

### Manual Discounts

`manualDiscounts` is taken in the body that creates the order and, while the lines it names are `New`, in a `PATCH` of the order or a `POST` to `/v1/trade-orders/{id}/manualDiscounts`; each element names its lines in `discountedItems`. A line's `manualDiscount` names a discount by reference. Two discounts on one line are under [Discount Stacking](#discount-stacking).

```bash
# Get order with discounts
GET /v1/trade-orders/com.example.orderId=ORD-001~with(manualDiscounts)
```

### Applying Discounts

A manual discount is entered in the order's `manualDiscounts`, with its type, its percentage or amount, and the lines it applies to:

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-001"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "identifiers": {"com.example.itemId": "ORD-001-1"},
      "product": {"identifiers": {"com.example.sku": "PROD-001"}},
      "quantity": 2
    }
  ],
  "manualDiscounts": [
    {
      "@type": "percentage manual discount",
      "identifiers": {"com.example.discountId": "LOYALTY-10"},
      "percentage": "10",
      "discountedItems": [{"identifiers": {"com.example.itemId": "ORD-001-1"}}]
    }
  ]
}
```

> **Note:** A `manualDiscount` given on a line by an identifier that no manual discount has is not refused: the answer is `201`, a manual discount with that identifier and no amount or percentage is created and listed in the order's `manualDiscounts` with the line in `discountedItems`, and the line keeps its full amount. Read `discountAmountInclVat` and `totalAmount` back. There are no `applyDiscount` or `applyItemDiscount` order actions. On an existing order a discount is entered through the order's `manualDiscounts`; a `PATCH /v1/trade-order-items/{id}` with `manualDiscount` answers `200` and changes nothing. Once the lines are approved a discount is no longer taken.

### Item Discountability

Each item has a `discountable` flag indicating whether it accepts discounts:

```bash
# Check if items are discountable
GET /v1/trade-orders/com.example.orderId=ORD-001/items~with(discountable)
```

**Non-discountable items:**
- Shipping charges (often)
- Pre-discounted items
- Items with price matching

**`discountable: false` when the line is created.** The flag may be given on a line in a new order or on a line added later, and the line is then priced without discount rules from the start: 1000 where the same line under a 10 % rule reads 900. The flag is taken when the line is created only. A `PATCH` of it on an existing line answers `200` and the line reads what it read:

```bash
POST /v1/trade-orders/com.example.orderId=ORD-001/items
{"product": {"identifiers": {"com.example.sku": "PROD-002"}}, "quantity": "1", "discountable": false}
```

### Discount Stacking

A line holds one manual discount. When two elements of `manualDiscounts` name the same line, the later one replaces the earlier on that line. Read `manualDiscounts` and the lines' `discountAmountInclVat` back.

---

## Order Actions

Order actions modify order state through a dedicated actions endpoint:

```bash
PATCH /v1/trade-orders/{identifier}/actions
{action: payload}
```

### Available Actions

| Action | Payload | Effect |
|--------|---------|--------|
| `tryApprove` | `true` | Commits the order (takes its units out of the seller's `availableQuantity` and `totalQuantity`); assigns own GTINs where `autoGtin` asks for them |
| `tryFulfill` | `true` | Fulfills all eligible items (committing `New`, `Reserved` and `Unreserved` items first as needed) and moves the physical units from each item's source place to its destination place |
| `tryCancel` | `true` | Cancels a wholly `Committed` order and credits the money paid towards the cancelled units back on their payments; `400` on any other order, and when that refund has to be made elsewhere |
| `cancelRemainder` | `true` | Cancels the committed, not yet fulfilled part of every item — the open remainder of a partly received purchase order; `400` when nothing is outstanding; credits as `tryCancel` does |
| `cancelItems` | `{"items": [...]}` | Cancels part of an approved order, per item, to a target `cancelledQuantity`; `400` when no unit can be cancelled; credits as `tryCancel` does |
| `commitReturn` | Return commit object | Commits a return for one or more items, or with `returnedQuantity` for a part of a line (Fulfilled/New → ReturnCommitted) |
| `fulfillReturn` | Return ref object | Fulfills a previously-committed return, or with `returnedQuantity` a part of it (ReturnCommitted → ReturnFulfilled; restocks if `restock=true` at commit); credits the returned units' money on their payments |
| `cancelReturn` | Return ref object | Cancels a previously-committed return (ReturnCommitted → ReturnCancelled; units in that state cannot be returned again) |
| `addManualFreight` | Freight object | Enters a freight cost on the order and spreads it over its rows. See [Freight and Duty](#freight-and-duty) |
| `addManualDuty` | Duty object | Enters a duty cost on the order |
| `removeManualCost` | Cost reference | Removes a cost of the order, named by its key or by an identifier |
| `sendDocumentEmail` | E-mail object | E-mails the order, rendered with a template. See [E-mailing an Order](#e-mailing-an-order) |
| `applyHeaderTermsToItems` | `true` | Gives every row the order's own payment term and delivery term. See [Policies, Terms and Contacts](#policies-terms-and-contacts) |
| `createPayment` | Payment object | Records a payment against the order; `amount` defaults to what is still owed |
| `createWalletPayment` | Wallet payment object | Creates a payment using a wallet (gift card, store credit, voucher). See [Gift Cards & Vouchers](../../guide/examples/wallets.md) for how a wallet is created, and [`createWalletPayment` and the order's status](#createwalletpayment-and-the-orders-status) for what it does on each order status: on an order that is not `Reserved` or approved the wallet is debited and nothing is settled. |
| `reversePayment` | Reversal object | Refunds part of a payment recorded on the order, referenced to that payment, for units released without a credit |
| `changeDeliveryAddress` | Address object | Updates delivery address |
| `changeInvoiceAddress` | Address object | Updates invoice address |

### Approve Order (tryApprove)

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{"tryApprove": true}
```

**Effects:**
- Sets status to `Committed`
- Takes the units out of the seller's `availableQuantity` and `totalQuantity`; `reservedQuantity` does not move, and `physicalQuantity` at the stock root stays until the order is fulfilled. On a `Reserved` order the units are out of `availableQuantity` since the reservation: the approval takes them out of `totalQuantity` and `reservedQuantity`. These are the figures of the store's row in the product's `stockLevels`. The product's `stockAccounts` row for the stock counts the units of a `Reserved` and of a `Committed` order alike in `reservedQuantity` and keeps them in `totalQuantity` until the order is fulfilled: see [Stock → Stock Reservations](stock.md#stock-reservations)
- Triggers downstream workflows

**Preconditions:**
- Order must have status `New` **or** `Reserved` (only these statuses allow approval)
- A line without a price is approved at `0`: read `totalAmount` before approving
- Stock is not a precondition: an order for more units than the seller's stock holds is approved

> **Warning:** An approval is not refused for lack of stock. `tryApprove` on an order for 8 units of a product with 5 in stock answers `200` and the order reads `["Committed"]`; the store's level then reads `totalQuantity` `"-3"` and `availableQuantity` `"-3"`, with `physicalQuantity` still `"5"` at its stock root. `tryFulfill`, after the approval or straight on the `New` order, answers `200` as well: the order reads `["Fulfilled"]` and `physicalQuantity` reads `"-3"`. A product with no stock at all is approved and fulfilled the same way. Read `availableQuantity` before approving an order that must not oversell.

**Own GTINs on approval.** A product whose `autoGtin` is in effect (its own setting, else the nearest group's or family's) gets a GTIN from the buyer's own GS1 series when an order for it is approved: `tryApprove`, and `tryFulfill` on a `New`, `Reserved` or `Unreserved` order, assign the next codes of the buyer's assortment owner's GTIN-13 series to the flagged products on the rows being approved, skipping codes a product already carries; a cancelled row does not count. When the series cannot cover the demand the action is refused with `400` saying how many numbers the series are short, and nothing is approved. Approving a one-line purchase order for a product with `autoGtin: true` and no GTIN gives it the series' `nextCode` (read `~with(gtin)`), and the series moves on. See [Working with Products → GTIN and PLU Codes](products.md#gtin-and-plu-codes).

### Cancel Order (tryCancel)

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{"tryCancel": true}
```

> Cancels the entire wholly Committed order. A true request that cannot cancel it answers 400; false is inert. Refunds the money paid towards the cancelled units by recording a Credit on each of their payments, keyed by the cancellation's trade record (see `reversePayment`); refused (400), cancelling nothing, when such a payment was taken in a till, goes through a payment integration or came from a wallet, since the refund then has to be made where the payment was.

**Effects:**
- Sets status to `Cancelled`
- Puts the units back into the seller's `availableQuantity` and `totalQuantity`
- Credits the money paid towards the cancelled units back on each of their payments: a `Committed` order of two lines (125 and 375) paid in full with two `createPayment` calls, the first for the last line (`items`, 375) and the second bare (125), reads, after `tryCancel`, `status ["Cancelled"]`, `balanceAmount "0"`, and each payment order `creditedAmount` equal to its `limitAmount` with `status ["Credited", "Debited"]`. `creditedAmount` is not in a payment's default body — read `GET /v1/trade-orders/{id}/payments~withAll` or `~with(payments~with(creditedAmount))`. On an order whose second payment was not counted in `balanceAmount` (see [Split Payments](#split-payments)) the cancellation credits less than was debited: one line of 2 × 375 paid with `amount` 500 and then 250 reads, after `tryCancel`, `creditedAmount` 250 on the payment of 500 and 250 on the payment of 250. After `tryCancel` read each payment order's `creditedAmount`

**Preconditions:**
- Order must have status `Committed` (only committed orders can be cancelled via this action)
- Orders in `New` or `Reserved` status cannot be cancelled with this action — that includes a pay-later order placed at the till, which is `Reserved` until it is picked up; the till cancels it (see [Cancelling a till order](#cancelling-a-till-order))
- Orders in `Fulfilled` status cannot be cancelled (use return flow instead)
- A **partly fulfilled** order (`["Committed", "Fulfilled"]`) is not cancelled either. The open remainder is cancelled with [`cancelRemainder`](#cancel-the-remainder-cancelremainder); single lines with [`cancelItems`](#cancel-items-cancelitems)
- A partly cancelled order (`["Cancelled", "Committed"]`) and an order that is already `Cancelled` are not cancelled

In every "cannot" case above the answer is a `400`, whichever way the action is run: in `PATCH …/actions`, as `PUT …/actions/tryCancel` with the body `true`, or in `PATCH /v1/trade-orders/{id} {"actions": {…}}`:

```json
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{"tryCancel": true}

400
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Cannot cancel order: Only a wholly committed order can be cancelled as a whole."
}
```

`{"tryCancel": false}` answers `200` and does nothing. A retry after a lost answer is refused although the first call worked: read `status` before you send the action again. The three cancel actions by order status are tabled under [What the Cancel Actions Answer](#what-the-cancel-actions-answer). `DELETE /v1/trade-orders/{id}` answers `200` with `deletedCount: 0`; orders are not deletable.

**The refund gate.** `tryCancel`, `cancelRemainder`, `cancelItems` and `fulfillReturn` record a Credit on each payment for the money paid towards the released units. When that money has to be refunded where the payment was taken, the action is refused with `400` and moves nothing. The three texts — `<action>` is `cancellation` or `return`, `<method>` the payment method id:

```
The <action> would refund a payment taken in a till (<method>); do it in the POS, where the refund is documented.
The <action> would refund a payment processed by a payment integration (<method>); do it in the POS, where the refund goes through the integration.
The <action> would refund a wallet payment (<method>); refund it onto the wallet first, with createWalletPayment and action Credit.
```

The gate is about what can be recorded, not about the method's `supportsReversal` flag: a payment recorded from outside with every flag `false` is credited. Only the payments behind the released units are consulted — an order paid by a till payment and a cash-like one is refused only when the released units were paid by the till payment; cancelling unpaid units credits nothing and is not refused. A payment recorded before `tryApprove` is stranded on a `New` order and attached (and credited) on a `Reserved` one. A line is credited at its incl.-VAT amount, whatever its rate. A wallet-paid return is refused until `createWalletPayment` with action `Credit` has been recorded, and then fulfills without a second credit. `cancelReturn` and `commitReturn` move no money and are not gated.

### Cancel the Remainder (cancelRemainder)

> Cancels the committed, not yet fulfilled part of every item, e.g. the outstanding remainder of a partly received purchase order. Refused (400) while the order is in a POS checkout; 400 when nothing is outstanding or the delivery history is inconsistent. Refunds the money paid towards the cancelled units by recording a Credit on each of their payments, keyed by the cancellation's trade record (see `reversePayment`); refused (400), cancelling nothing, when such a payment was taken in a till, goes through a payment integration or came from a wallet, since the refund then has to be made where the payment was.

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1/actions
{"cancelRemainder": true}
```

The units it cancels are those that are approved and not yet delivered. When there are none, on a `New`, a `Reserved`, a `Fulfilled` or an already cancelled order and on a repeat call, the answer is `400` `Cannot cancel remainder: There are no undelivered committed units to cancel.` `{"cancelRemainder": false}` answers `200` and does nothing.

A purchase order of 10 + 5 with 8 of the first line received and approved reads `status ["Committed", "Fulfilled"]`. After `cancelRemainder`: `200`, `status ["Cancelled", "Fulfilled"]`, the first line's `statusDetails` `[{"status": "Cancelled", "quantity": "2"}, {"status": "Fulfilled", "quantity": "8"}]`, the second line `Cancelled 5`, store stock still 8. One trade record is added, with a `Cancel` action per line (`quantity` 2 and 5). A repeat call, and a call on a `New` order, answer `400` and post no record. A `POST /v1/deliveries` from the order afterwards is `400` `The order has no committed items to deliver.` Compare `tryCancel`, which acts only while the status is `Committed` alone and refuses a partly received order with `400`. The `PUT …/actions/cancelRemainder` form with body `true` follows the other actions' pattern. See [Working with Purchasing → Cancelling, and Closing the Rest of a Partly Received Order](purchasing.md#cancelling-and-closing-the-rest-of-a-partly-received-order).

### Cancel Items (cancelItems)

> Cancels part of an approved order, per item: ensures that at least `cancelledQuantity` units of each listed item are Cancelled, taking the shortfall from the item's Committed units and nothing else. Idempotent and monotone: a target at or below what is already cancelled is a no-op, and nothing is ever un-cancelled. Fulfilled, returned, New and Reserved units are never touched; an increase is clamped to the proven undelivered Committed units and answers 200 when at least one unit can be cancelled; a positive increase with no available units answers 400 (`returnedQuantity` on the return actions does not clamp: a target beyond the returnable units answers 400). Refused (400) while the order is in a POS checkout or its delivery history is inconsistent. Refunds the money paid towards the cancelled units by recording a Credit on each of their payments, keyed by the cancellation's trade record (see `reversePayment`); refused (400), cancelling nothing, when such a payment was taken in a till, goes through a payment integration or came from a wallet, since the refund then has to be made where the payment was.

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "cancelItems": {
    "items": [
      { "identifiers": {"com.example.itemId": "ORD-001-2"}, "cancelledQuantity": "1" }
    ]
  }
}
```

| Member of each item | Meaning |
|---|---|
| `identifiers` | The trade-order item |
| `cancelledQuantity` | **A target, not a delta:** the number of units of the item that must be `Cancelled` after the call, counting units cancelled earlier. Omitted, it is the item's quantity — cancel everything still `Committed`. A target beyond what can be cancelled is clamped to the units that are approved and not yet delivered, and the call answers `200` when at least one unit is cancelled. A target the line has reached, or a lower one, is a `200` that moves nothing. A higher target, or none, when no such unit is left is a `400`. A feed can send its cumulative count on every poll; nothing moves after the first |
| `productInstance` | Restricts the cancellation to one product instance of a serialised line, in the shape the return actions take (`{identifiers, serialNumber?}`); `cancelledQuantity` is then ignored. "This is an exact request: the instance must be undelivered, uncancelled and Committed on this item. Received, returned, cancelled or foreign identities answer 400 for the entire request, with no partial cancellation." |

Measured on a `Committed` three-unit line paid in full (unit 125 incl. VAT, cash 375):

| Call | Afterwards |
|---|---|
| `cancelledQuantity: "1"` | `200`; line `statusDetails` `[{"status": "Cancelled", "quantity": "1"}, {"status": "Committed", "quantity": "2"}]`, order `status ["Cancelled", "Committed"]`, one new trade record (`Cancel`, `quantity "1"`); the payment order reads `creditedAmount "125"`, `status ["Credited", "Debited"]`; `balanceAmount` stays `"0"` |
| the same body again | `200`, unchanged, no new trade record, no further credit |
| `{"identifiers": {…}}` with no target | `200`; the line `Cancelled 3`, the order `["Cancelled"]`, `creditedAmount "375"` |
| `{"identifiers": {…}}` with no target once more, or `cancelledQuantity: "9"` | `400` `There are no undelivered committed units to cancel.` |
| `tryCancel` on the cancelled order | `400` `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.` |

A target out of reach is clamped while a unit is left. On a `Committed` line of four with one unit cancelled, `cancelledQuantity: "9"` answers `200` and the line reads `Cancelled 4`; the same request again is the `400` above, and `cancelledQuantity: "2"`, a target the line has passed, is a `200` that moves nothing. The same line twice in one request, with targets 1 and 2, cancels 2. Any positive target on a `Fulfilled` or a `New` line is the same `400`.

Read the split back with `GET /v1/trade-orders/{key}~with(items~with(status,statusDetails))`. One trade record per call, none when nothing moves; the order's `status` is the union over its items. Refusals, all `400` with nothing moved — one bad entry fails the whole call:

| Body | `details` |
|---|---|
| `items: []` | `cancelItems requires at least one item.` |
| An item that matches nothing | `Invalid item match — each item must reference an existing trade-order item.` |
| Another order's item | `Item does not belong to the order.`, with the item in `info.invalidItem` |
| A negative target | `Quantity cannot be negative.` |
| No unit of the item is approved and not yet delivered, and the target asks for more | `There are no undelivered committed units to cancel.` |
| An instance not on the item | `Invalid productInstance — could not resolve to an instance on this item.` |
| An instance that is no undelivered, uncancelled `Committed` unit of the item | `Only undelivered, uncancelled committed units can be cancelled.` |
| The order is in a live or parked POS checkout | the checkout guard's own text |
| A refund that has to be made elsewhere | the [refund gate](#cancel-order-trycancel) texts |

### What the Cancel Actions Answer

A cancel action that cannot cancel answers `400` and moves nothing. By what the order reads in `status`:

| Order `status` | `tryCancel: true` | `cancelRemainder: true` | `cancelItems` with a higher target |
|---|---|---|---|
| `["New"]` | `400` | `400` | `400` |
| `["Reserved"]` | `400` | `400` | `400` |
| `["Committed"]` | `200`, the order `["Cancelled"]` | `200`, the order `["Cancelled"]` | `200`, the units cancelled |
| `["Committed", "Fulfilled"]` (partly delivered) | `400` | `200`, the open units cancelled | `200` on a line with open units |
| `["Cancelled", "Committed"]` (partly cancelled) | `400` | `200`, the open units cancelled | `200` on a line with open units |
| `["Fulfilled"]` | `400` | `400` | `400` |
| `["Cancelled"]` | `400` | `400` | `400` |

The `details` of the three refusals:

| Action | `details` |
|---|---|
| `tryCancel` | `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.` |
| `cancelRemainder` | `Cannot cancel remainder: There are no undelivered committed units to cancel.` |
| `cancelItems` | `There are no undelivered committed units to cancel.` |

- **`false` is inert** for `tryCancel` and `cancelRemainder`: `200`, nothing moves.
- **A `cancelItems` target the line has reached is a `200`** that moves nothing and makes no trade record.
- **Each cancellation that moves units makes one trade record.**
- **Under `orders.sales:read` the three actions answer `200` and do nothing,** also where the write scope is refused with `400`. A `200` under a read scope is no evidence.
- **Read `status` before a retry.** A second call after a lost answer is refused although the first one cancelled.

### Create Payment

Records a payment against the order.

> Creates a simplified payment for the order. `amount` defaults to what is still owed on the listed items, or on the whole order; an amount beyond that is refused (400), since the surplus could be settled against nothing. Idempotent on `transactionId` + `method`: if a payment with the same transaction ID already exists under the same payment method, the call is a silent no-op and the other args are ignored — safe to retry.

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "createPayment": {
    "transactionId": "TXN-001",
    "timestamp": "2024-12-15T10:30:00Z",
    "method": {"identifiers": {"methodId": "com.heads.cash"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "amount": 497.50
  }
}
```

**Required fields:**
- `transactionId` — Unique transaction identifier (string). Without it: `400` `Payment transaction ID is required.`
- `timestamp` — Payment timestamp (ISO 8601 datetime). Without it: `400` `Payment timestamp is required.`
- `method` — The payment method. Without it: `400` `Missing or invalid member 'method' of the input object. Expected object of type payment method`
- `currency` — The payment's currency; it does not default to the order's. Without it: `400` `Currency not found.`

**Constraints:**
- Order must have exactly **one seller** and **one buyer**
- Payment method must **not** have an associated integration: `400` `createPayment is not supported for payment methods associated with an integration.` (see [Payment Methods](#payment-methods))
- Amount cannot be **zero**
- Currency must exist
- Any items included in the payload must belong to the order
- The order must be approved or `Reserved` first. On a `Reserved` order (one created with `reservedUntil`) the payment is settled against the order as on an approved one: it is in `payments` with `["Debited"]`, `balanceAmount` goes from the amount owed to `"0"`, and both read the same after `tryApprove`. On an order that is still `New` the action answers `200` and records a payment order that is not settled against the order: the order's `payments` stays `[]`, `balanceAmount` reads `"0"` before and after it and the full amount as owed once the order is approved, and the payment order reads `"orders": []`. Read `payments` back after a payment, or approve first. A `tryApprove` that was refused leaves the order `New`, so a payment sent after it lands here.

<a id="createwalletpayment-and-the-orders-status"></a>
**`createWalletPayment` and the order's status.** `createWalletPayment` is checked against the wallet only (`400` `Payment amount cannot be zero.`, `400` `Insufficient wallet balance (<n> available).`), never against what the order owes. On an order that is `Reserved` or approved it is settled against the order as `createPayment` is: the payment is in `payments` and `balanceAmount` goes to `"0"`.

> **Current behavior.** On an order that is `New`, `Unreserved` or `Cancelled` `createWalletPayment` answers `200`, with or without `amount`, takes the amount off the wallet and settles nothing: the order's `payments` stays `[]`, `balanceAmount` reads `"0"`, the payment order reads `"orders": []`, and a `New` order that is approved afterwards reads the full amount as owed. An `amount` above what a reserved or an approved order still owes is taken off the wallet whole: an order that owes 125, paid with `"amount": "200"`, reads `balanceAmount` `"0"` and a payment order with `limitAmount` `"200"`, and the wallet holds 200 less. It may change.

Pay an order that is `Reserved` or approved, send no more than is owed, and read the order's `payments` and the wallet's `balance` back.

**Default amount: what is still owed.** Without `amount`, the payment is what is still owed on the listed `items`, or on the whole order when `items` is omitted — not the lines' amounts. On an order of two lines, 125 and then 375 incl. VAT (`balanceAmount "-500"`), with the first payment for the last line:

| Call | Answer |
|---|---|
| `createPayment` with `items: [the 375 line]` (the last line), no `amount` | `200`; the payment order's `limitAmount "375"`, `balanceAmount "-125"` |
| a bare `createPayment` (no `items`, no `amount`) | `200`; `limitAmount "125"`, `balanceAmount "0"` |
| a third bare `createPayment` | `400` `Nothing to pay: nothing is owed on the listed items.` |
| an explicit `amount` beyond what is owed (`"200"` against the 125 still open) | `400` `Amount exceeds the unpaid amount (125).`, nothing recorded |

**A second payment may not be counted.** The table holds only when the first payment is for the order's last line. With the lines the other way round (375 and then 50):

| Call | Answer |
|---|---|
| `createPayment` with `items: [the 375 line]` (the first line), no `amount` | `200`; `limitAmount "375"`, `balanceAmount "-50"` |
| a bare `createPayment` | `200`; `limitAmount "50"`, `balanceAmount` still `"-50"` |
| a third bare `createPayment` | `200`, and a third payment of 50 |

A second payment on an order may not be counted in `balanceAmount`: what follows from it, and what to read after a split payment, is under [Split Payments](#split-payments).

**A line that is not priced yet.** A line is unpriced when it has no unit amount and no price applies to it; it reads `totalAmount "0"`. On an order of one such line:

| Call | Answer |
|---|---|
| a bare `createPayment` (no `amount`) | `400` `Nothing to pay: the listed items are not priced yet.` |
| `createPayment` with `amount: "50"` | `200`, and a payment order of 50 that is not settled against the order: the order's `payments` stays `[]`, `balanceAmount` stays `"0"`, and the payment order reads `"orders": []` |
| `createPayment` with `amount: "9999"` | `200`, and a payment order of 9999: an `amount` on an unpriced line is not capped, and not settled against the order either |

Price the lines first (`unitAmountExclVat`): a payment taken while a line is unpriced does not attach to the order afterwards. Find it by `GET /v1/payment-orders~where(identifiers/processorsId/id=<transactionId>)`.

A negative `amount` is not capped: it records an **unreferenced payout** — a payment order of its own, `limitAmount "50"`, `status ["Debited"]` for `amount: "-50"` — that does not settle against the order: the order's `payments` and `balanceAmount` do not change, and the payout's payment order has no related trade orders. To refund money that was paid towards released units, use the cancel actions, `fulfillReturn` or [`reversePayment`](#reverse-a-payment-reversepayment) instead. Other refusals, all `400` with nothing recorded: `Currency not found.` for an unknown currency, `Order item not found.` for an unknown item (the same text in `createWalletPayment`).

**Retry and idempotency:**

`createPayment` is idempotent on the pair (`method`, `transactionId`). If a payment already exists under the same payment method with the same `transactionId`, the call is a **silent no-op** — no new payment order is recorded, no error is raised, and the response is the same shape as a fresh creation.

| Aspect | Behavior |
|--------|----------|
| Idempotency key | (`method`, `transactionId`). The same `transactionId` under two different methods is treated as two distinct payments. |
| Behavior on repeat | Silent no-op. No duplicate payment, no error, no side effects on order items or accounts. |
| Property comparison | None. The other fields (`amount`, `currency`, `items`, `means`, `timestamp`, `consumerPrintout`, `merchantPrintout`, `rawData`) are **not** compared against the existing payment. If you need to detect a clash, read the payment through the order (`GET /v1/trade-orders/{id}/payments`), or filter payment orders on `identifiers/processorsId/id`: `GET /v1/payment-orders~where(identifiers/processorsId/id=...)`. The `transactionId` given to `createPayment` is stored there; a payment order has no member `transactionId`, and `~where(transactionId=...)` answers `400` `Invalid where key 'transactionId': field not found`. |
| Missing `transactionId` | Still rejected with `"Payment transaction ID is required."` — only requests with a `transactionId` can benefit from idempotent retry. |
| Integration-backed methods | Still rejected with `"createPayment is not supported for payment methods associated with an integration."` The idempotency check runs **after** this validation, so retries on integration-backed methods do not silently pass either. |

This makes `createPayment` safe to retry after a network blip or partial-success response — resend the same `transactionId` (with the same args, or even different args) and you get exactly-once payment creation.

> **Note:** This `transactionId` contract covers `createPayment` only; `createWalletPayment` is not covered by it. What `createWalletPayment` does on each order status is under [`createWalletPayment` and the order's status](#createwalletpayment-and-the-orders-status).

### Reverse a Payment (reversePayment)

> Refunds part of a payment recorded on the order, referenced to that payment: records a Credit on the payment order, visible as its `creditedAmount` and a `Credited` status, and settles it against the order's ledger. What can be reversed is the part of the payment that paid for units no longer bound to goods — Cancelled, or returned and ReturnFulfilled — and not yet credited. The cancel actions and `fulfillReturn` credit their units' money themselves, so this is for units released without that credit. `amount` defaults to all of it. Idempotent on `transactionId` per payment. Refused (400) when nothing is reversible, when `amount` exceeds the reversible remainder, when the payment is not allocated to this order, when its method has a payment integration or is a wallet (reverse it where it was taken, or use `createWalletPayment` with `action: Credit`), and when the payment was taken in a till (reverse it there, so that the refund is documented). Declared last; a request that cancels or returns and also reverses answers 400 with nothing to reverse, and the cancellation is rolled back with it.

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "reversePayment": {
    "payment": {
      "identifiers": {
        "processorsId": { "method": {"identifiers": {"methodId": "com.heads.cash"}}, "id": "TXN-001" }
      }
    },
    "transactionId": "REFUND-001",
    "timestamp": "2024-12-20T14:00:00Z",
    "amount": "125"
  }
}
```

| Member | Meaning |
|---|---|
| `payment` | The payment to reverse: by `{"identifiers": {"key": "…"}}`, or by its processors id — the `method` and the `transactionId` it was created with |
| `transactionId` | The reversal's own id, unique per payment. A repeat with the same id is a no-op — a feed that sends its state on every poll must send the provider's refund id, not a fresh one |
| `timestamp` | When the reversal was made |
| `amount` | Positive; optional, defaults to everything reversible on the payment |

The Credit lands on the original payment order: its `creditedAmount` rises and its `status` gains `Credited`, readable on `/v1/payment-orders/{key}~with(creditedAmount)` and in the order's `payments` when the member is named: `GET /v1/trade-orders/{id}~just(payments~just(limitAmount,debitedAmount,creditedAmount,status))`, or `GET /v1/trade-orders/{id}/payments~withAll`. `~withAll` on the order answers each payment without `creditedAmount` and `debitedAmount`. On a unit released without a credit, a reversal of one 125-unit answers `200` and `creditedAmount "125"`; the same `transactionId` again leaves it unchanged; `amount "250"` with one unit released is `400` `Amount exceeds the reversible amount (125).` The effect is on the payment, not on the order: `balanceAmount` is `"0"` before and after a cancel-and-reverse.

Because `tryCancel`, `cancelRemainder`, `cancelItems` and `fulfillReturn` credit the released units' money themselves, a bare `reversePayment` after any of them is `400` `Nothing to reverse: no unit paid by this payment has been cancelled or returned.` — and `{"cancelItems": …, "reversePayment": …}` in one `PATCH` answers the same `400` with the cancellation rolled back. Refusals, all `400`, nothing moved:

| `details` | When |
|---|---|
| `Payment not found.` | `payment` matches nothing |
| `Payment is not allocated to this order.` | another order's payment, or one recorded while the order was `New`, which never attaches |
| `Nothing to reverse: no unit paid by this payment has been cancelled or returned.` | nothing is reversible |
| `Reversal amount must be positive.` | `amount` ≤ 0 |
| `Amount exceeds the reversible amount (<n>).` | `amount` beyond the reversible remainder |
| `Use createWalletPayment with action Credit to refund onto a wallet.` | the payment's method is a wallet: a payment made with a gift card, a voucher or store credit is refunded with `createWalletPayment` and `"action": "Credit"` |
| `reversePayment is not supported for payment methods associated with an integration; reverse the payment where it was taken.` | the method has a payment integration |
| `This payment was taken in a till; reverse it there so that the refund is documented.` | the payment was taken in a till |

The payment method's `supportsReversal` and `supportsOutgoing` flags do not gate: a payment recorded from outside with every flag `false` reverses.

### Fulfill Order (tryFulfill)

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{"tryFulfill": true}
```

**Effects:**
- Fulfills every eligible item on the order, committing `New`, `Reserved` and `Unreserved` items first as needed
- For physical product instances, moves the units from each item's source place to its destination place: the sold units leave the seller's stock **and its stock root's place**, and land on the buyer's place. Every line carries both places — an item inherits its order's `source` and `destination`, an item whose seller or buyer changes gets that party's place — and a party's place is its stock root, else the place of its main or delivery address, else a stock root created for it on the spot. A sale of 2 to a person with no address and no stock root therefore reads `physicalQuantity` 7 before and **5** after at the seller's stock root, and the person then has a stock root of their own. `availableQuantity` at the seller moves at approval (7 → 5 for the 2 units), `physicalQuantity` at fulfillment
- Lines that are not eligible are left where they are, so a partly fulfilled order keeps both statuses (see [Status Behavior](#status-behavior))
- `Cancelled`, `Fulfilled` and returned units are left as they are. After one unit of a `Committed` line of two is cancelled with `cancelItems`, `tryFulfill` answers `200`, the line reads `Cancelled 1` and `Fulfilled 1` and the order `["Cancelled", "Fulfilled"]`; the same call again answers `200` and moves nothing
- On a **purchase order** it receives everything ordered into the customer store's stock and onto its place with no delivery document — the shortcut for goods that arrived exactly as ordered. See [Working with Purchasing](purchasing.md#receive-everything-without-a-document-tryfulfill)
- No shipment order is created, and a stock entry that echoes the shelf count afterwards writes nothing — the place already reflects the sale (see [Stock Entries](../stock-entries.md#what-physicalquantity-is-measured-against))

```bash
GET /v1/stock-places/{key}~with(entries)                    # physicalQuantity 7, availableQuantity 7
PATCH /v1/trade-orders/{id}/actions  {"tryApprove": true}   # 2 sold to a person with no address: 7 / 5
PATCH /v1/trade-orders/{id}/actions  {"tryFulfill": true}
GET /v1/stock-places/{key}~with(entries)                    # physicalQuantity 5, availableQuantity 5
```

### Change Addresses

```bash
# Change delivery address
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "changeDeliveryAddress": {
    "line1": "New Street 123",
    "postalCode": "11122",
    "cityName": "Stockholm",
    "countryCode": "SE"
  }
}

# Change invoice address
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "changeInvoiceAddress": {
    "line1": "Billing Street 456",
    "postalCode": "11133",
    "cityName": "Stockholm",
    "countryCode": "SE"
  }
}
```

**Preconditions:**
- Order status must be `New` or `Reserved`. On any other status the action answers `200` and changes nothing; read the address back.
- `changeDeliveryAddress` on an order whose lines have different delivery addresses is refused: `400` `Cannot change the delivery address of a trade order that already has multiple delivery addresses.` Write `deliveryAddresses` on the lines instead. `changeInvoiceAddress` is not refused on such an order.

### Freight and Duty

Freight and duty are entered on an order with three actions and read as `costs`, `totalFreightAmount` and `totalDutyAmount`. The actions run under `orders.sales:write`, in `PATCH /v1/trade-orders/{id} {"actions": {…}}`, in `PATCH /v1/trade-orders/{id}/actions`, in the body of a new order, or at `/v1/trade-orders/{id}/actions/{action}`. The three members read under `orders.sales:read` and are not in a plain `GET`.

| Action | What it does |
|---|---|
| `addManualFreight` | "Enters a freight cost on the order and spreads it over the rows it has then. Nothing is entered when a cost of the order already has one of the given identifiers." |
| `addManualDuty` | Enters a duty cost on the order, a percentage, and spreads it over the rows the same way |
| `removeManualCost` | "Removes a cost of the order, named by its key or by an identifier." |

| Member of `addManualFreight` | What it is |
|---|---|
| `identifiers` | Optional. Your own identifier for the cost; it makes the action safe to repeat |
| `amount` | A fixed sum, or with `perUnit: true` a sum for each unit |
| `perUnit` | `true` for a sum for each unit. Takes an `amount` and no `distribution` |
| `percentage` | A percentage, in place of `amount` |
| `distribution` | `ByPrice` or `ByQuantity`, for the fixed and the percentage kind. "ByPrice when omitted" |

`addManualDuty` takes `identifiers`, `percentage` and `distribution`.

An order of 2 × 100 and 1 × 300 without VAT, given three freights and a duty:

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1
{"actions": {"addManualFreight": {"identifiers": {"com.example.costId": "F1"}, "amount": "250.00", "distribution": "ByQuantity"}}}

PATCH /v1/trade-orders/com.example.orderId=PO-1
{"actions": {"addManualFreight": {"identifiers": {"com.example.costId": "P1"}, "percentage": "10"}}}

PATCH /v1/trade-orders/com.example.orderId=PO-1
{"actions": {"addManualFreight": {"identifiers": {"com.example.costId": "U1"}, "amount": "1.20", "perUnit": true}}}

PATCH /v1/trade-orders/com.example.orderId=PO-1
{"actions": {"addManualDuty": {"identifiers": {"com.example.costId": "D1"}, "percentage": "5"}}}
```

Each answers `200`. Each kind reads as a type of its own in `costs`, with `affectedItems` (the rows it is spread over, each in its plain form) and its `amount` or `percentage`:

```json
GET /v1/trade-orders/com.example.orderId=PO-1~just(costs,totalFreightAmount,totalDutyAmount,totalAmount,totalAmountExclVat)

200
{
  "@type": "trade order",
  "costs": [
    {"@type": "percentage manual freight", "identifiers": {"@type": "common identifiers", "key": "ae624511cd97905d1d7c4d087a027580", "com.example.costId": "P1"}, "affectedItems": [ … ], "percentage": "10", "distribution": "ByPrice"},
    {"@type": "manual duty", "identifiers": {"@type": "common identifiers", "key": "4e9a2b371481301b3817df15fe146f30", "com.example.costId": "D1"}, "affectedItems": [ … ], "percentage": "5", "distribution": "ByPrice"},
    {"@type": "fixed manual freight", "identifiers": {"@type": "common identifiers", "key": "7dd4f5bad640f5fda6a92360a795add9", "com.example.costId": "F1"}, "affectedItems": [ … ], "amount": "250", "distribution": "ByQuantity"},
    {"@type": "per unit manual freight", "identifiers": {"@type": "common identifiers", "key": "a5d207d853077581649ce3bfbcc09876", "com.example.costId": "U1"}, "affectedItems": [ … ], "amount": "1.2"}
  ],
  "totalFreightAmount": "303.6",
  "totalDutyAmount": "25",
  "totalAmount": "625",
  "totalAmountExclVat": "500"
}
```

`totalFreightAmount` is 250 + 50 + 3.6. The order's `totalAmount`, `totalAmountExclVat` and the rows' amounts do not change.

- **The identifiers make the action safe to repeat.** The same identifiers on the same order again answer `200` and enter nothing. An order can be created with a cost in the `actions` of the same `POST`; the same body sent again as a `PUT` enters no second one.
- **A cost is spread over the rows the order has when it is entered.** A line added afterwards is not in its `affectedItems`. Enter costs when the lines are final.
- **Costs are entered and removed on `Committed` and `Fulfilled` orders too.**
- **At the action's own address** (`POST /v1/trade-orders/{id}/actions/addManualFreight`) the answer is `200` `null`; a list there enters one cost for each element.
- **Under `orders.sales:read` the actions answer `200` and do nothing.** A write of `costs` or of the two sums answers `200` and changes nothing.

`/v1/manual-costs` lists the costs: "The freight and duty costs entered on trade orders. The costs of a delivery are read through the delivery's `costs`." It reads under `orders.sales:read`, addresses a cost by key or identifier (`/v1/manual-costs/com.example.costId=D1`) and filters (`~where(distribution=ByQuantity)`). It does not write: a `PATCH` of a cost answers `200` and leaves it unchanged, and a `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`. Costs are entered and removed through the order's actions.

Refusals:

| Request | Answer |
|---|---|
| Identifiers that a cost of another order or delivery has | `409` `state conflict`, `The identifiers name a cost of another document.` |
| Both `amount` and `percentage`, or neither | `400` `State either percentage or amount.` |
| `perUnit: true` with a `distribution` | `400` `A per-unit freight takes an amount and no distribution.` |
| A negative amount | `400` `A cost cannot be negative.` |
| `addManualDuty` with an `amount` | `400` `A duty takes a percentage.` |
| A freight percentage outside 0 to 100 | `400` `Could not enter the freight: A freight percentage must be in the range [0,100].` |
| `removeManualCost` naming no cost of the order | `400` `The document has no such cost.` |
| A `distribution` outside its two values | `400` `failed coercion`, path `/actions/addManualFreight/distribution` |
| The action's own address on an order that is not there | `404` |

A delivery takes the same three actions: see [Working with Purchasing](purchasing.md#deliveries).

### The Exchange Rate of an Order

An order reads and fixes the exchange rate of the calling organization: `exchangeRate` and `fixedExchangeRate`, read under `orders.sales:read` and written under `orders.sales:write`. Neither is in a plain `GET`. The rates an order follows are those of the exchange rate journal: see [Exchange Rates](exchange-rates.md).

| Member | What it is |
|---|---|
| `exchangeRate` | The exchange rate of the caller's organization for the order: "units of its functional currency per one unit of the order's currency. A number fixes the rate; null or 0 lets the order follow the journal, whose rate of today is then read. Null when the order is in the functional currency or no rate is known." |
| `fixedExchangeRate` | "Whether the caller's organization has fixed the exchange rate of this order. True fixes the rate in effect; false lets the order follow the exchange rate journal again." |

For a company whose currency is SEK and an order in EUR, with a rate of 11.5 in the journal:

```json
GET /v1/trade-orders/com.example.orderId=PO-2~just(fixedExchangeRate,exchangeRate)

200
{"@type": "trade order", "fixedExchangeRate": false, "exchangeRate": "11.5"}
```

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-2
{"exchangeRate": "10.25"}
```

Response `200`, and the order reads `"fixedExchangeRate": true, "exchangeRate": "10.25"`. A later rate of 12 in the journal does not move it. `null` lets the order follow the journal again:

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-2
{"exchangeRate": null}
```

Response `200`, and the order reads `"fixedExchangeRate": false, "exchangeRate": "12"`.

- `"exchangeRate": "0"` does what `null` does. `"fixedExchangeRate": true` fixes the rate then in effect, and `false` follows the journal again.
- While no rate is known the order reads `false` and `null`.
- An order can be created with its rate: `"exchangeRate": "10.5"` in the body of the `POST`.
- **The rate is the calling organization's.** Another organization that reads the same order reads its own (`false`, `null`). A key bound to no organization reads `null` and cannot write.
- `~where(fixedExchangeRate=true)` filters.

Refusals, all `400`:

| Request | `details` |
|---|---|
| A rate that is negative | `Could not fix the exchange rate: The pinned rate must be positive.` |
| A rate that is no number (`"abc"`) | a `failed coercion` with path `/exchangeRate` |
| A write by a key bound to no organization | `The exchange rate is set from the perspective of an organization; this credential is bound to none.` |
| `"fixedExchangeRate": true` on an order in the organization's own currency, or while no rate is known | `There is no exchange rate to fix for this order.` |
| A rate on an order in the organization's own currency | `Could not fix the exchange rate: The trade currency is the entity's functional currency; there is no rate to pin.` |

### E-mailing an Order

`sendDocumentEmail` "E-mails the document, rendered with a template, as the back office's Export dialog does. The message is queued; read how it went from `/v1/message-deliveries`." It runs under `orders.sales:write`, as `PATCH /v1/trade-orders/{id}/actions {"sendDocumentEmail": {…}}`, which answers `200`, or as `POST /v1/trade-orders/{id}/actions/sendDocumentEmail {…}`, which answers `204`. One request sends one e-mail.

| Member | What it is |
|---|---|
| `templateId` | "A template whose `domainType` is the document's type, for example `SupplierOrder`, and that exports as PDF or Excel." A template for trade orders is taken for a purchase order too |
| `to` | "Defaults to the e-mail address of the counterparty's contact person on the order, else of the counterparty, when the caller is bound to an organization and that address is a single one." An address that no party of the order has goes out too |
| `subject` | "Defaults to the document type's title and the document's caption, in the caller's locale. An empty text is refused." |
| `body` | "The text of the e-mail. Required." |

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1/actions
{
  "sendDocumentEmail": {
    "templateId": "supplier-order-pdf",
    "to": "orders@acme.example",
    "subject": "Purchase order PO-1",
    "body": "Please confirm the delivery date."
  }
}
```

Response `200`:

```json
{"@type": "trade order actions"}
```

`200` means the e-mail was queued, not that it arrived. The queued delivery is in [the message log](../operations.md#the-message-log), with `messageType "EmailMessage"`, `status "Pending"`, the subject, `regardingType "TradeOrder"`, `regarding` (the order's identifiers), the sender (the caller's person), `recipients` and, with `~with(attachments,queued)`, the attachment's `name` and `mediaType` and `queued true`:

```bash
GET /v1/message-deliveries~orderBy(timestamp:desc)~take(1)~with(attachments,queued)
```

- **A key that sends cannot read what it queued.** `/v1/message-deliveries` is read under `supply-chains:read` and is a `404` under the order scopes. Hold `supply-chains:read` beside `orders.sales:write`.
- **Under `orders.sales:read` the action answers `200` and queues nothing.**
- A delivery and a return take the same action.

Refusals, all `400` unless said:

| Request | `details` |
|---|---|
| No `templateId` | `A template is required: name one in "templateId".` |
| A template nobody has | `No template has the id 'NOPE'.` |
| A template of another document type | `Template 'GR-SHEET' is for SupplierDelivery documents, not for this document.` |
| A template that does not export as PDF or Excel | `Template 'PO-TEXT' cannot be exported as PDF or Excel.` |
| A `to` that is no e-mail address | a `failed coercion` with path `actions/sendDocumentEmail/to` |
| No `body` | `A text is required: give one in "body".` |
| `"subject": ""` | `A subject cannot be empty: give one in "subject", or leave it out.` |
| A list of e-mails | `sendDocumentEmail sends one e-mail for each request: send one object.` |
| No `to`, and no address to default to | `An address is required: name one in "to".` |
| An order that is not there | `404` |

### Notifications That Were Not Sent

`/v1/notification-skipped-events` lists the customer notifications the system did not send, and why: "A record that a notification to the customer of an order was not sent, and why. Made by the system; nothing here can be written." It reads under `orders.sales:read` and is a `404` under `supply-chains:read`. An event is addressed by its key: `/v1/notification-skipped-events/{key}`.

| Member | What it is |
|---|---|
| `timestamp` | "When the notification was skipped" |
| `order` | "The order whose customer was not notified" |
| `kind` | "`OrderPickedSms`: the text message that tells a click and collect customer that the order is picked." |
| `reason` | A list. "`NoSmsTemplate`: the seller's organization node has no order-picked SMS template. `NoPhoneNumber`: the customer has no phone number. Both can apply." |

```json
GET /v1/notification-skipped-events

200
[
  {
    "@type": "notification skipped event",
    "identifiers": {"@type": "common identifiers", "key": "1376…"},
    "timestamp": "2026-12-05T14:14:48.042Z",
    "order": {"@type": "trade order", "identifiers": {"@type": "trade order identifiers", "key": "8658…", "com.example.orderId": "ORD-001"}, … },
    "kind": "OrderPickedSms",
    "reason": ["NoPhoneNumber", "NoSmsTemplate"]
  }
]
```

A tenant where nothing was skipped reads `[]`. The collection filters: `~where(order/identifiers/com.example.orderId=ORD-001)`, `~where(kind=OrderPickedSms)`. A client only reads here: no write changes anything.

### Action Error Handling

An action that is refused answers `400` with the reason in `details`, and moves nothing:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Cannot cancel order: Only a wholly committed order can be cancelled as a whole."
}
```

A `tryApprove` or `tryFulfill` on an order that is in no state for it (`tryApprove` on an order that is already `Committed`, `Fulfilled`, `Cancelled` or `Unreserved`; `tryFulfill` on one that is already `Fulfilled` or `Cancelled`) answers `200` and changes nothing — read `status` back (see each action above). An approval that is refused answers `400` with the reason after `Could not approve order.`: a line that no VAT rate covers, as when the seller is a store without an address (`No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.`); a `storeTransfer` order that is no transfer between two stores of one organization, or whose stores are not set up for it; `autoGtin` products that need more codes than the buyer's series hold; and a purchase order past a hard order limit of a hazard class. The texts are under [Action-Specific Errors](#action-specific-errors) below. Stock is no reason for either answer. A cancel action that cannot cancel answers `400`: see [What the Cancel Actions Answer](#what-the-cancel-actions-answer). At an action's own address (`PUT …/actions/tryFulfill` with the body `true`) the answer is `200` `null` or `204`; neither is the outcome, the order is. The refusal texts of `cancelItems`, `createPayment` and `reversePayment` are listed under their sections; the [refund gate](#cancel-order-trycancel) texts apply to every action that credits a payment. A `sellerStock` change on a line that is no longer `New` is a `409` `state conflict` with `info.status`.

---

## Payments

### Payment Models

A payment is recorded on the order, with the `createPayment` action (or `createWalletPayment` for a wallet). Each payment reads as a payment order, in the order's `payments` and at `/v1/payment-orders`. A `POST /v1/payment-orders` records no payment: see [Payment Order Creation](#payment-order-creation).

### Get Order Payments

```bash
# Via sub-resource
GET /v1/trade-orders/com.example.orderId=ORD-001/payments

# Via projection
GET /v1/trade-orders/com.example.orderId=ORD-001~with(payments)
```

### Create Payment via Order Action

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "createPayment": {
    "transactionId": "TXN-001",
    "timestamp": "2024-12-15T10:30:00Z",
    "method": {"identifiers": {"methodId": "com.heads.cash"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "amount": 497.50
  }
}
```

### Payment Order Creation

`POST /v1/payment-orders` answers `201` with an identifier shell: `limitAmount "0"`, `status []`, and no payer, payee, method or currency. `amount` is no member of a payment order. A `payer` reference that matches nobody leaves a bare agent behind. A payment is recorded with `createPayment` (or `createWalletPayment`) on the order.

```bash
POST /v1/payment-orders
{
  "identifiers": {"com.example.paymentOrderId": "PO-1"},
  "amount": "500.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "method": {"identifiers": {"methodId": "com.heads.cash"}},
  "payer": {"identifiers": {"com.example.customerId": "C-NEW"}},
  "payee": {"identifiers": {"com.example.storeId": "STORE-001"}}
}

# 201: a shell, nothing of the body but the identifier is stored
{"@type": "payment order", "identifiers": {…}, "limitAmount": "0", "status": []}
```

`GET /v1/payment-orders/com.example.paymentOrderId=PO-1~withAll` then reads `limitAmount "0"`, `status []`, `records []`, `orders []`, and no `method`, `currency`, `payer` or `payee`. `GET /v1/agents/com.example.customerId=C-NEW` answers an agent with identifiers only, which the `POST` created.

### Payment Methods

Payment methods use namespaced `methodId` values. Query available methods via:

```bash
GET /v1/payment-methods
```

Method ids of a default installation that `createPayment` takes:

| Method ID |
|-----------|
| `com.heads.cash` |
| `com.heads.store-credit` |
| `com.heads.wolt` |

A method that belongs to a payment integration (`com.heads.swish`, `com.heads.klarna.ecommerce`, `com.heads.mock`, `com.heads.voucher` and the terminal methods) is refused with `400` `createPayment is not supported for payment methods associated with an integration.`

A `methodId` that no method has is not refused: with a key that may write payment methods the action answers `200` and creates a payment method with that id and no name. Create the method first (`POST /v1/payment-methods`) and use ids that exist.

> **Note:** Always use `GET /v1/payment-methods` to retrieve valid payment method IDs for your environment. Method IDs are namespaced (e.g., `com.heads.cash`) and may vary by configuration.

**Two flags for the till.** A payment method carries two flags that are not in a plain `GET`, read under `retail:read` and written under `retail:write`:

| Member | What it is |
|---|---|
| `requiresCreditApproval` | "Whether a payment with the method needs the customer's credit to be approved" |
| `requiresProjectReference` | "Whether paying with the payment method requires one of the customer's valid project references (requisition numbers) on the order; a customer without any pays without one" |

```json
PATCH /v1/payment-methods/methodId=com.example.invoice
{"requiresCreditApproval": true, "requiresProjectReference": true}

200
{"@type": "payment method", "identifiers": {"@type": "payment method identifiers", "key": "78d6e5d0c895454c14864e3fbf11ee5e", "methodId": "com.example.invoice"}, "name": "Invoice", "requiresCreditApproval": true, "requiresProjectReference": true}
```

Both read `false` on a method never given them. They are the till's rules and are not checked by this API's payment action: `createPayment` on an order with a method that has both flags answers `200` and records the payment. A value that is no boolean, `"requiresProjectReference": "yes"`, is a `400` `failed coercion` with path `/requiresProjectReference` and target type `boolean`. The project references themselves are in [Customers → Project References](customers.md#project-references).

### Split Payments

An order can have several payments. Pay the last line first, named in `items`, and then what is still owed with a bare payment. The order here has two lines, `ORD-001-1` (125) and then `ORD-001-2` (375):

```bash
# First payment: the last line, 375
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "createPayment": {
    "transactionId": "TXN-001A",
    "timestamp": "2024-12-15T10:30:00Z",
    "method": {"identifiers": {"methodId": "com.heads.store-credit"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [{"identifiers": {"com.example.itemId": "ORD-001-2"}}]
  }
}

# Second payment: what is still owed, 125
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "createPayment": {
    "transactionId": "TXN-001B",
    "timestamp": "2024-12-15T10:31:00Z",
    "method": {"identifiers": {"methodId": "com.heads.cash"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}}
  }
}
```

The order reads `balanceAmount "-125"` after the first payment and `"0"` after the second, and a third call answers `400` `Nothing to pay: nothing is owed on the listed items.`

> **A second payment on an order may not be counted in `balanceAmount`.** The order then keeps reading an amount owed and takes payments beyond its total, and a cancellation credits less than was debited. After a split payment read `payments` and add up `debitedAmount`; do not rely on `Nothing to pay`. After `tryCancel` read each payment order's `creditedAmount`.

The split above is counted because the first payment is for the order's last line. A payment by `amount`, or a first payment that covers the first line, is not followed the same way:

| Order | Payments | `balanceAmount` after each |
|---|---|---|
| one line of 2 × 375 (750) | `amount` 500, then `amount` 250 | `"-250"`, `"-250"`; both payments `Debited` |
| the same order | a third payment of 250 and a fourth bare one | both `200`: four payments `Debited`, 1250 on an order of 750, and still `"-250"` |
| one line of 2 × 375 (750) | `amount` 100, `amount` 200, then a bare one | `"-650"`, `"-550"`, then `"-200"` (the bare payment takes `limitAmount "550"`); a fourth bare one is `200` again |
| lines of 250 and then 375 | `items` the first line (250), then a bare one (375) | `"-375"`, `"-250"` |
| lines of 250 and then 375 | `items` the second line (375), then a bare one (250) | `"-250"`, `"0"`; a third call is `400` `Nothing to pay: nothing is owed on the listed items.` |

Each order with an uncounted payment reads its total minus its largest payment. The same timestamp or another, one method or two, approval in the creating request or after it: no difference.

### Payment Status

```bash
# Check payment status
GET /v1/trade-orders/com.example.orderId=ORD-001~just(totalAmount,balanceAmount,payments~just(limitAmount,debitedAmount,creditedAmount,status))

# Response, after the two payments above
{
  "totalAmount": "500",
  "balanceAmount": "0",
  "payments": [
    {"@type": "payment order", "limitAmount": "375", "debitedAmount": "375", "creditedAmount": "0", "status": ["Debited"]},
    {"@type": "payment order", "limitAmount": "125", "debitedAmount": "125", "creditedAmount": "0", "status": ["Debited"]}
  ]
}
```

A payment order has `limitAmount`, not `amount`; its `method` is a payment method object; decimals read as strings. Add up the payments' `debitedAmount` and compare the sum with `totalAmount`: where a second payment was not counted, `balanceAmount` stays negative although the payments cover the total (an order of `"497.5"` paid by 100 and 397.5 without `items` reads `balanceAmount "-100"` with both payments `Debited`).

---

## Shipments

### Get Order Shipments

```bash
GET /v1/trade-orders/com.example.orderId=ORD-001/shipments
```

### Where Shipment Orders Come From

A shipment order is made by CommerceOS when a store transfer is received with `receiveInternal`. A sale, `tryFulfill` and the receipt of a purchase order make none, and a `POST` makes an identifier shell.

**`tryFulfill` fulfills the order directly and raises no shipment order** — the order reads `Fulfilled`, the sold units leave the seller's stock and its stock root's place, and `GET …/shipments` stays `[]` (see [gotcha 57](../common-gotchas.md#57-tryfulfill-moves-physicalquantity-from-the-sellers-place-to-the-buyers)) — and `POST /v1/shipment-orders` does not create a usable shipment: a body carrying `sender`, `receiver`, `items` and the rest is **dropped**, and what comes back is an identifier shell with none of the members you sent.

`createShipment` is not a trade order action: sending `{"createShipment": true}` is dropped — `200`, no shipment order. Outbound goods are booked as a delivery on `/v1/deliveries`. A shipment order is read; `release` is its one action.

### Releasing Shipments

`release` is the one action of a shipment order. On a shipment order made by a `POST` it answers `200`, `status` stays `[]`, and each call leaves a shipment record with `"actions": []` in `/v1/shipment-records`; a shipment order made when a store transfer is received already reads `["Acquired"]`, and `release` answers `200` and leaves it so. Such a shipment order carries no identifier of yours: address it by its `identifiers.key`.

```bash
PATCH /v1/shipment-orders/<key>/actions
{"release": true}
```

> **Note:** `release` is the only action available on shipment orders, and it is the only write a shipment order takes.

See the [Stock guide](stock.md) for detailed shipment management.

---

## Order Addresses

Orders have separate address collections for invoicing and delivery.

### Address Types

| Type | Purpose | Common Use |
|------|---------|------------|
| `deliveryAddresses` | Where to ship | Customer's home/office |
| `invoiceAddresses` | Where to bill | Customer's billing address |

> **The order-level `deliveryAddresses` is a union.** It reads the order's own delivery address together with every address set on a line, so it does not say where any particular line goes. On an order placed at the till a collect-in-store line reads `deliveryAddresses: []` while the order still lists the customer's address on file. Read the line — see [Orders placed at the till](#orders-placed-at-the-till-collect-in-store-and-ship-to-customer) and [gotcha 58](../common-gotchas.md#58-the-order-level-deliveryaddresses-is-a-union-not-the-delivery-mode).

### Get Addresses

```bash
# Get invoice addresses
GET /v1/trade-orders/com.example.orderId=ORD-001/invoiceAddresses

# Get delivery addresses
GET /v1/trade-orders/com.example.orderId=ORD-001/deliveryAddresses

# Both via projection
GET /v1/trade-orders/com.example.orderId=ORD-001~with(deliveryAddresses,invoiceAddresses)
```

### Address Structure

```json
{
  "line1": "Street Name 123",
  "line2": "Apartment 4B",
  "postalCode": "11122",
  "cityName": "Stockholm",
  "regionName": "Stockholm",
  "countryCode": "SE"
}
```

### Address Inheritance

If addresses aren't specified on the order, they may be inherited from the customer:

```bash
# Customer with default addresses
PUT /v1/people/com.example.customerId=CUST-001
{
  "givenName": "John",
  "familyName": "Doe",
  "addresses": {
    "home": {
      "line1": "Home Street 1",
      "postalCode": "11111",
      "cityName": "Stockholm",
      "countryCode": "SE"
    },
    "delivery": {
      "line1": "Delivery Street 2",
      "postalCode": "11112",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  }
}
```

---

## Labels

Assign labels to orders for categorization, filtering, and workflow management.

### Creating an Order Label

```bash
# Create a label restricted to trade orders
POST /v1/labels
{
  "identifiers": {"com.example.labelId": "urgent"},
  "title": "Urgent",
  "color": "#FF0000",
  "applicableOnlyTo": ["TradeOrder"]
}
```

> **Note:** `applicableOnlyTo` takes type names. For trade orders, use `"TradeOrder"` (PascalCase). A label created without `applicableOnlyTo` is applicable to all entity types. An empty array is not the same: the label is then applicable to nothing, and assigning it to an order answers `400` `Label '…' is not applicable for objects of this type` ([Labels → Type Restrictions](../../guide/examples/labels.md#type-restrictions-with-applicableonlyto)).

### Assigning Labels

```bash
# Assign label to an existing order
POST /v1/trade-orders/com.example.orderId=ORD-001/labels
{"identifiers": {"com.example.labelId": "urgent"}}

# Assign label during order creation
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-002"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [{"product": {"identifiers": {"com.example.sku": "PROD-001"}}, "quantity": 1}],
  "labels": [{"identifiers": {"com.example.labelId": "urgent"}}]
}
```

### Reading Labels

```bash
# Get an order's labels
GET /v1/trade-orders/com.example.orderId=ORD-001/labels

# Get order with labels expanded
GET /v1/trade-orders/com.example.orderId=ORD-001~with(labels)

# Get orders with labels expanded
GET /v1/trade-orders~with(labels)~take(50)

# The orders that carry the label: the filter runs on the server
GET /v1/trade-orders~where(labels~any(identifiers/com.example.labelId=urgent))~with(labels)~take(50)
```

See the [Labels guide](../../guide/examples/labels.md#filtering-and-querying-by-labels) for more examples.

### Removing Labels

```bash
# Remove label from an order
DELETE /v1/trade-orders/com.example.orderId=ORD-001/labels/com.example.labelId=urgent
```

> See the [Labels guide](../../guide/examples/labels.md) for the complete reference including type restrictions, filtering, and integration patterns.

---

## Returns and Refunds

Returns are driven by three actions on the trade-order item lifecycle (`commitReturn`, `fulfillReturn`, `cancelReturn`). `fulfillReturn` credits the returned units' money back on their payments itself; `reversePayment` covers units released without that credit — see [Refund Processing](#refund-processing) below.

> **Customer returns, not supplier returns.** These three actions are the tool for a record-level, POS-style **customer** return: no return document, no return number, and restocking into a single stock root. Sending goods back to a **supplier** is a document of its own — `/v1/returns`, with a reason per line, its own numbering and a commit/fulfill cycle that moves stock between the two parties. See [Working with Purchasing → Returns](purchasing.md#returns).

### Return Flow

```
Original Order (Fulfilled)
         │
         │ commitReturn
         ▼
┌─────────────────┐
│ ReturnCommitted │◄──────┐
└────────┬────────┘       │
         │                │
   ┌─────┴─────┐          │
   │           │          │
   │ fulfillReturn         │ cancelReturn
   ▼           ▼          │
┌─────────────────┐       │
│ ReturnFulfilled │  ┌────┴────────────┐
└─────────────────┘  │ ReturnCancelled │ (units in that state cannot be returned again)
                     └─────────────────┘
```

### Committing a Return

`commitReturn` is the entry point: it moves one or more items from `Fulfilled` (or `New`) into `ReturnCommitted`, captures the `returnParameters` (reason, restock, notes, optional replacement), and locks those parameters in for the lifetime of the return. Use it to initiate any return from outside POS — for example, when an integrator processes a return through a web channel.

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "commitReturn": {
    "items": [{
      "identifiers": { "key": "{trade-order-item-key}" },
      "returnParameters": {
        "reason": { "identifiers": { "com.example.id": "defective" } },
        "restock": true,
        "internalNotes": "Customer reported water damage on day 3",
        "receiptNotes": "Returned per 30-day policy"
      }
    }],
    "returnee": { "identifiers": { "com.example.storeId": "STORE-001" } },
    "returner": { "identifiers": { "com.example.customerId": "CUST-001" } }
  }
}
```

**Preconditions**
- Each referenced item must currently be in `Fulfilled` or `New`.
- Each item must belong to the order in the URL.
- Each item must carry a `returnParameters` object, and `returnParameters.reason` must reference an existing return reason (look up via `GET /v1/return-reasons`).

**`returnParameters` fields**

| Field | Type | Required | Description |
|---|---|---|---|
| `reason` | return-reason ref | yes | Reference to a return reason of `/v1/return-reasons`. |
| `complaint` | `boolean?` | no | Whether the return is a complaint (Swedish: *reklamation*). Not set by the caller: "A write is accepted and ignored." |
| `restock` | `boolean?` | no (default `true`) | Whether to restock the returnee's stock at fulfill-time. Only meaningful for units of physical goods. |
| `replacement` | product ref | no | Optional product issued as a replacement (exchange flows). |
| `manual` | `boolean?` | no (default `false`) | Whether parameters were chosen manually by a cashier. Integrations should leave this `false`. |
| `internalNotes` | `string?` | no | Stored in the system; not printed on the customer receipt. |
| `receiptNotes` | `string?` | no | Printed on the customer receipt. |

**Returnee and returner defaults**

Both `returnee` and `returner` are optional at the request level:
- `returnee` defaults to the item's original `seller`.
- `returner` defaults to the item's original `buyer`.

Overrides apply to all items in the batch. If different items need different returnees, make separate PATCH calls.

**Targeting a specific product instance**

Each item entry accepts an optional `productInstance` for a line that holds named units. Name the unit by its key (`{"identifiers": {"key": "…"}}`, read with `~with(instances)`), or by `serialNumber` on a line of a product with serial number registration; a unit of a product without it is not found by a serial number, also not by its IMEI (`400` `Invalid productInstance — could not resolve to an instance on this item.`). Other product-instance members (`quantity`, `batch`, `domain`) are accepted in the body but ignored. Omit `productInstance` to return the whole line, or give `returnedQuantity` to return a part of it (see [Returning a Part of a Line](#returning-a-part-of-a-line)).

```jsonc
{
  "commitReturn": {
    "items": [{
      "identifiers": { "key": "{trade-order-item-key}" },
      "returnParameters": {
        "reason": { "identifiers": { "com.example.id": "defective" } }
      },
      "productInstance": {
        "identifiers": { "key": "{product-instance-key}" }
      }
    }]
  }
}
```

### Fulfilling a Return

`fulfillReturn` is the completion step: items move from `ReturnCommitted` to `ReturnFulfilled`. If `returnParameters.restock` was `true` at commit-time and the unit is a physical one, stock is moved back into the returnee's place as part of the same transaction; a return that does not restock still hands the goods back, into an anonymous account rather than the returnee's place. The `returnParameters` themselves are not re-supplied here — they were locked in at commit-time. The action also refunds the money paid towards the returned units by recording a Credit on each of their payments, keyed by the return's trade record, and is refused (`400`, returning nothing) when such a payment was taken in a till, goes through a payment integration or came from a wallet — the [refund gate](#cancel-order-trycancel).

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "fulfillReturn": {
    "items": [{
      "identifiers": { "key": "{trade-order-item-key}" }
    }]
  }
}
```

**Preconditions**
- Each referenced item must currently be in `ReturnCommitted`.
- Each item must belong to the order in the URL.

The per-item shape supports the same optional `productInstance` selector as `commitReturn`, and `returnedQuantity` to fulfill a part of the committed return. `POST /v1/trade-orders/{id}/actions/fulfillReturn` answers `200` `null`.

### Returning a Part of a Line

`returnedQuantity` on an item of `commitReturn` or of `fulfillReturn` returns part of a line. It is a target for the line, not a count for the call.

| Action | `returnedQuantity` |
|---|---|
| `commitReturn` | "The number of units of the item that must be ReturnCommitted or ReturnFulfilled after the call, counting units returned earlier. The shortfall is taken from the item's Fulfilled units first, then New; a target beyond them answers 400 and nothing moves (unlike `cancelledQuantity`, which clamps). Cannot be combined with `productInstance`. Without it the whole item (or the given instance) must be Fulfilled or New. For a serialised line give `productInstance` instead: with `returnedQuantity` which units are taken is unspecified." |
| `fulfillReturn` | "the number of units that must be ReturnFulfilled after the call, counting units fulfilled earlier; the shortfall is taken from the item's ReturnCommitted units, a target beyond them answers 400." |

A fulfilled line of three at 125 including VAT, not paid, so the order reads `balanceAmount "-375"`. One unit is returned:

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "commitReturn": {
    "items": [{
      "identifiers": {"com.example.itemId": "ORD-001-1"},
      "returnParameters": {"reason": {"identifiers": {"com.example.id": "defective"}}, "restock": false},
      "returnedQuantity": "1"
    }]
  }
}
```

Response `200`. The line reads `ReturnCommitted 1` and `Fulfilled 2`, and the order `["Fulfilled", "ReturnCommitted"]`. The same request again answers `200` and moves nothing: the target is reached.

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{"fulfillReturn": {"items": [{"identifiers": {"com.example.itemId": "ORD-001-1"}, "returnedQuantity": "1"}]}}

GET /v1/trade-orders/com.example.orderId=ORD-001~just(status,balanceAmount,items~just(statusDetails))
```

Response `200`:

```json
{
  "@type": "trade order",
  "status": ["Fulfilled", "ReturnFulfilled"],
  "balanceAmount": "-250",
  "items": [
    {"@type": "trade order item", "statusDetails": [
      {"@type": "trade order status detail", "quantity": "1", "status": "ReturnFulfilled"},
      {"@type": "trade order status detail", "quantity": "2", "status": "Fulfilled"}
    ]}
  ]
}
```

- **A second return on the line is a higher target.** To return one more unit of a line that has one returned, send `"returnedQuantity": "2"`. A line is so returned in parts, and each part is settled when it is fulfilled.
- **The first part fixes the return parameters.** "A line with a committed or fulfilled return keeps its return parameters: a later commit on it must carry the same reason, restock, replacement and manual (400 otherwise); its notes stay as first committed."
- **Once part of a line is returned, the whole line is not returned without the member.** A `commitReturn` of it without `returnedQuantity` is a `400`.
- **A cancelled part does not count.** `cancelReturn` moves the line's `ReturnCommitted` units to `ReturnCancelled`, and those units cannot be returned again. The line's other `Fulfilled` units can: with one unit `ReturnFulfilled`, one `ReturnCancelled` and one `Fulfilled`, `"returnedQuantity": "2"` commits the last unit, and `"3"` is refused.
- **Under `orders.sales:read` the return actions answer `200` and move nothing.**

Refusals, all `400` `bad request` with nothing moved, most with the item in `info.invalidItem`:

| Request | `details` |
|---|---|
| Another `restock`, reason, replacement or `manual` on a later part | `Return parameters cannot be changed after part of the line has been returned.` |
| The whole line without `returnedQuantity`, once part of it is returned | `Cannot commit return — item (or specified instance) is not in Fulfilled or New state.` |
| A `commitReturn` target beyond the units that can be returned | `Cannot commit return — only 2 units are returnable.` |
| A `fulfillReturn` target beyond the committed units | `Cannot fulfill return — only 0 units are returnable.` |
| A negative target | `Quantity cannot be negative.` |
| `returnedQuantity` beside `productInstance` | `returnedQuantity and productInstance cannot be combined.` |
| `returnedQuantity` on `cancelReturn` | `cancelReturn takes no returnedQuantity.` |
| No reason | `returnParameters.reason is required.` |
| `items: []` | `commitReturn requires at least one item.` |

### Cancelling a Return

`cancelReturn` calls off a committed return: items move from `ReturnCommitted` to `ReturnCancelled`. Use it when the customer changes their mind before the return is fulfilled, or when the return is rejected at receiving (for example, the goods returned don't match what was committed).

> Cancels a previously-committed return: the item's ReturnCommitted units (or the given instance) move to ReturnCancelled. Units in that state cannot be returned again.

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "cancelReturn": {
    "items": [{
      "identifiers": { "key": "{trade-order-item-key}" }
    }]
  }
}
```

**Preconditions**
- Each referenced item must currently be in `ReturnCommitted`.
- Each item must belong to the order in the URL.

The per-item shape supports the same optional `productInstance` selector as `commitReturn`; it takes no `returnedQuantity`. After the return of a whole line of two is cancelled, the line reads `statusDetails [{"status": "ReturnCancelled", "quantity": "2"}]` and the order `status ["ReturnCancelled"]`; a second `commitReturn` on it is `400` `Cannot commit return — item (or specified instance) is not in Fulfilled or New state.` The seller's place is untouched: the units left it at fulfillment and a cancelled return does not bring them back. `cancelReturn` moves no money. A line with `Fulfilled` units left beside the cancelled ones can be returned further: see [Returning a Part of a Line](#returning-a-part-of-a-line).

<a id="validation-and-error-behaviour"></a>

### Validation and Error Behavior

All preflight checks happen before any state mutation. A bad item in a batch fails the whole call without partial commits. Common 400-class errors:

- `items` is empty.
- Item not found, or matches more than one item.
- Item belongs to a different order than the one in the URL.
- Item is not in the required precondition state.
- `commitReturn`: missing `returnParameters`, or missing `returnParameters.reason`.
- Invalid `returnee`, `returner`, `reason`, or `replacement` reference (must resolve to exactly one existing entity).
- `productInstance` does not resolve to exactly one instance on the line.
- `returnedQuantity`: a target beyond the units that can be returned, a negative target, the member beside `productInstance` or on `cancelReturn`, and other return parameters on a later part of a line. The texts are under [Returning a Part of a Line](#returning-a-part-of-a-line).

### Refund Processing

A cancellation (`tryCancel`, `cancelRemainder`, `cancelItems`) or a `fulfillReturn` refunds the released units' money itself: it records a Credit on each payment behind those units, keyed by its own trade record, and the payment order reads `creditedAmount` with `status ["Credited", "Debited"]`. When the payment was taken in a till, goes through a payment integration or came from a wallet, the action is refused instead and the refund has to be made where the payment was — see [the refund gate](#cancel-order-trycancel).

[`reversePayment`](#reverse-a-payment-reversepayment) is for units released **without** that credit — cancelled or returned through another channel. It credits the named payment for the part that paid for `Cancelled` or `ReturnFulfilled` units and is not yet credited:

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
{
  "reversePayment": {
    "payment": {"identifiers": {"processorsId": {"method": {"identifiers": {"methodId": "com.heads.cash"}}, "id": "TXN-001"}}},
    "transactionId": "REFUND-001",
    "timestamp": "2024-12-20T14:00:00Z"
  }
}
```

A negative `createPayment` is still accepted, but it is an **unreferenced payout**: a payment order of its own that does not settle against the order — the order's `payments` and `balanceAmount` do not change, and the payout's payment order has no related trade orders. Use it only for money that is not a refund of a recorded payment.

---

## Endpoint Matrix

### Trade Orders

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List orders | GET | `/v1/trade-orders~take(50)` | Browse orders |
| Get order | GET | `/v1/trade-orders/{id}` | Fetch single order |
| Create order | POST | `/v1/trade-orders` | New order (generates ID) |
| Upsert order | PUT | `/v1/trade-orders/{id}` | Idempotent create/update |
| Order actions | PATCH | `/v1/trade-orders/{id}/actions` | Approve, cancel, pay, return, enter freight and duty, e-mail the order |
| One action | POST or PUT | `/v1/trade-orders/{id}/actions/{action}` | The action's argument as the body |
| Get items | GET | `/v1/trade-orders/{id}/items` | List line items |
| Add a line | POST | `/v1/trade-orders/{id}/items` | One object (`201`) or an array (`200`), while the order is unapproved |
| Add a line under an identifier | PUT | `/v1/trade-orders/{id}/items/{identifier}={value}` | Safe to repeat |
| Write and add lines | PATCH | `/v1/trade-orders/{id}/items` | An array, or `{"add": […], "remove": […]}` |
| Replace the lines | PUT | `/v1/trade-orders/{id}/items` | Lines left out are removed, while they are `New` |
| Remove a line | DELETE | `/v1/trade-orders/{id}/items/{line}` or `/v1/trade-order-items/{line}` | While the line is `New` |
| Write a line | PATCH | `/v1/trade-order-items/{line}` | Price while `New`; dates, policies, terms, notes and `manufacturer` at any time |
| List freight and duty costs | GET | `/v1/manual-costs` | Read-only; entered through the order's actions |
| Notifications that were not sent | GET | `/v1/notification-skipped-events` | Read-only; see [Notifications That Were Not Sent](#notifications-that-were-not-sent) |
| Get payments | GET | `/v1/trade-orders/{id}/payments` | List payments |
| Get shipments | GET | `/v1/trade-orders/{id}/shipments` | List shipments |
| Get addresses | GET | `/v1/trade-orders/{id}/deliveryAddresses` | Delivery addresses |
| Set a line's delivery address | PATCH | `/v1/trade-order-items/{key}` | `{"deliveryAddresses": []}` or one address, while `New`/`Reserved` |
| Get labels | GET | `/v1/trade-orders/{id}/labels` | Order labels |
| Assign label | POST | `/v1/trade-orders/{id}/labels` | Add label to order |
| Remove label | DELETE | `/v1/trade-orders/{id}/labels/{labelId}` | Remove label from order |

### Payment Orders

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List payments | GET | `/v1/payment-orders~take(50)` | Browse payments |
| Get payment | GET | `/v1/payment-orders/{id}` | Fetch single payment |

> **Note:** A payment is recorded with the `createPayment` (or `createWalletPayment`) action on the trade order. `POST /v1/payment-orders` records none: it answers `201` with an identifier shell, `limitAmount "0"` and `status []`. See [Payment Order Creation](#payment-order-creation).

A payment order's `identifiers` hold two numbers beside `key` and `processorsId`:

| Member | What it holds |
|---|---|
| `identifiers.payersId` | The number the payer's series gave the payment order |
| `identifiers.payeesId` | The number the payee's series gave the payment order, by which the back office titles a customer payment |

- Each has a value only where the payer or the payee numbers its payment orders. A payment order without one shows neither member.
- Both name the payment order in a URL: `GET /v1/payment-orders/payeesId=<n>`. A number no payment order has answers `200` with `null`.
- Both are read-only: a `PATCH` with `{"identifiers": {"payeesId": "999"}}` answers `200` and stores nothing.

### Shipment Orders

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List shipments | GET | `/v1/shipment-orders~take(50)` | Browse shipments |
| Get shipment | GET | `/v1/shipment-orders/{id}` | Fetch single shipment |
| Get items | GET | `/v1/shipment-orders/{id}/items` | Line items |
| Release shipment | PATCH | `/v1/shipment-orders/{id}/actions` | `release`, the one action of a shipment order (`{"release": true}`) |

> **Note:** There is no create operation on this collection: `POST /v1/shipment-orders` returns an identifier shell with the body dropped. There is no `createShipment` action on a trade order, and `tryFulfill` never creates one — see [Where Shipment Orders Come From](#where-shipment-orders-come-from).

---

## Finder and Indexing Patterns

### Basic Queries

```bash
# List all orders
GET /v1/trade-orders~take(50)

# Order with items
GET /v1/trade-orders/com.example.orderId=ORD-001~with(items)

# Order with customer and supplier
GET /v1/trade-orders/com.example.orderId=ORD-001~with(customer,supplier)

# Every member of the order itself; lines and payments in their plain read (name line members with `~with(items~with(statusDetails,instances))`)
GET /v1/trade-orders/com.example.orderId=ORD-001~withAll
```

### Filtering

```bash
# Filter by status — = matches only orders whose single status is Committed
GET /v1/trade-orders~where(status=Committed)~take(50)

# Orders with at least one Committed line (still open) — =~ is "includes"
GET /v1/trade-orders~where(status=~Committed)~take(50)

# Filter by customer
GET /v1/trade-orders~where(customer/identifiers/com.example.customerId=CUST-001)~take(50)

# Filter by date range
GET /v1/trade-orders~where(timestamp>=2024-01-01)~where(timestamp<2024-02-01)~take(50)

# Filter by seller
GET /v1/trade-orders~where(sellers/com.example.storeId=STORE-001)~take(50)
```

### Sorting

```bash
# Newest first
GET /v1/trade-orders~orderBy(timestamp:desc)~take(50)

# Oldest first
GET /v1/trade-orders~orderBy(timestamp:asc)~take(50)

# By amount
GET /v1/trade-orders~orderBy(totalAmount:desc)~take(50)
```

### Pagination

```bash
# First page
GET /v1/trade-orders~orderBy(timestamp:desc)~take(50)

# Next page (using skip)
GET /v1/trade-orders~orderBy(timestamp:desc)~skip(50)~take(50)

# With explicit offset
GET /v1/trade-orders~orderBy(timestamp:desc)~skip(100)~take(50)
```

### Projections

```bash
# Minimal projection
GET /v1/trade-orders/com.example.orderId=ORD-001~just(status,totalAmount)

# Every member of the order itself; lines and payments in their plain read (name line members with `~with(items~with(statusDetails,instances))`)
GET /v1/trade-orders/com.example.orderId=ORD-001~withAll

# Items with amounts
GET /v1/trade-orders/com.example.orderId=ORD-001/items~with(unitAmountInclVat,totalAmount)
```

### Finding First Match

```bash
# First order for customer
GET /v1/trade-orders~where(customer/identifiers/com.example.customerId=CUST-001)~first

# First committed order
GET /v1/trade-orders~where(status=Committed)~orderBy(timestamp:asc)~first
```

### Counting

```bash
# Count all orders
GET /v1/trade-orders/count

# Count by status: after an operator the count is the operator ~count;
# the path form /count counts a whole collection only (/v1/trade-orders/count, …/items/count)
GET /v1/trade-orders~where(status=Committed)~count

# Count items in order
GET /v1/trade-orders/com.example.orderId=ORD-001/items/count
```

---

## Error Handling and Validation

### Common Validation Errors

A `POST /v1/trade-orders` that cannot make an order answers `400`, and nothing is created:

| Request | `details` |
|---------|-----------|
| No `customer` | `Missing or invalid member 'customer' of the input object. Expected object of type agent` |
| No `currency` | `Missing or invalid member 'currency' of the input object. Expected object of type currency` |
| No `supplier`, or a supplier given by identifiers that no agent has | `Invalid supplier match. All suppliers must match exactly one existing agent` |
| No `sellers`, or `"sellers": []` | `No included sellers. An order must have at least one seller` |
| No `items`, or `"items": []` | `No included items. An order must have at least one order item` |
| A bare identifier key (`{"sku": "…"}`) | A `failed coercion`: use a namespaced key (`com.example.sku`) |
| A `projectReference` the trade relationship lacks | `The trade relationship has no project reference "<number>".` |
| No `projectReference` where the trade relationship has references valid today, or one whose window has passed while a valid one exists | `400`, and the order is not created. See [Customers → Project References](customers.md#project-references) |

What is not refused: a product that does not exist is created with the name `Unnamed product`, and a line without a price reads `0`. The instance rules are under [Instance Tracking Rules](#instance-tracking-rules).

### Validation Error Response

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Missing or invalid member 'customer' of the input object. Expected object of type agent"
}
```

### Action-Specific Errors

All `400`, the text in `details`, nothing moved:

| Action | `details` | Cause |
|--------|-------|-------|
| `tryApprove` | `<n>` numbers short (the series cannot cover the demand) | `autoGtin` products need more codes than the buyer's GS1 series hold |
| `tryCancel`, `cancelRemainder`, `cancelItems`, `fulfillReturn` | `The <cancellation\|return> would refund a payment taken in a till (<method>); do it in the POS, where the refund is documented.` and the two sibling texts | The refund has to be made where the payment was ([refund gate](#cancel-order-trycancel)) |
| `tryCancel`, `cancelRemainder`, `cancelItems` | the POS checkout guard's text | The order is in a live or parked POS checkout |
| `cancelItems` | `cancelItems requires at least one item.`, `Item does not belong to the order.`, `Quantity cannot be negative.`, … | See [Cancel Items](#cancel-items-cancelitems) |
| `tryCancel` | `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.` | The order is not wholly `Committed` |
| `cancelRemainder` | `Cannot cancel remainder: There are no undelivered committed units to cancel.` | Nothing is approved and not yet delivered |
| `cancelItems` | `There are no undelivered committed units to cancel.` | A higher target, or none, on an item with no unit left to cancel |
| `commitReturn`, `fulfillReturn` | `Cannot commit return — only <n> units are returnable.`, `Cannot fulfill return — only <n> units are returnable.`, `Return parameters cannot be changed after part of the line has been returned.`, … | See [Returning a Part of a Line](#returning-a-part-of-a-line) |
| `addManualFreight`, `addManualDuty`, `removeManualCost` | `State either percentage or amount.`, `A duty takes a percentage.`, `The document has no such cost.`, … | See [Freight and Duty](#freight-and-duty) |
| `sendDocumentEmail` | `A template is required: name one in "templateId".`, `A text is required: give one in "body".`, … | See [E-mailing an Order](#e-mailing-an-order) |
| `tryApprove` | `Could not approve order. An internal order requires two different stores.`, `Could not approve order. The stores must belong to the same organization.` | `storeTransfer: true` on an order that is no transfer between two stores of one organization |
| `tryApprove` | `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.` | A line that no VAT rate covers |
| `tryApprove` | `Exceeding the allowed maximum order point is not possible: <product names>` | A purchase order past a `Hard` order limit of a hazard class ([Dangerous Goods](dangerous-goods.md#the-order-limit-of-a-hazard-class)) |
| `createPayment` | `Amount exceeds the unpaid amount (<n>).` | Explicit `amount` beyond what is still owed |
| `createPayment` | `Nothing to pay: nothing is owed on the listed items.` | A bare call on a fully paid order or lines |
| `createPayment` | `Nothing to pay: the listed items are not priced yet.` | A bare call when a listed line is not priced yet. With an `amount` the call answers `200` and leaves a payment order that is not settled against the order |
| `createPayment`, `createWalletPayment` | `Currency not found.`, `Order item not found.`, `Item does not belong to the order.` | Unknown currency, an item no lookup finds, or a line of another order. A `POST /v1/trade-orders` whose `actions.createPayment` names a line of the same body finds it. |
| `reversePayment` | `Nothing to reverse: …`, `Amount exceeds the reversible amount (<n>).`, … | See [Reverse a Payment](#reverse-a-payment-reversepayment) |
| `commitReturn` | `Cannot commit return — item (or specified instance) is not in Fulfilled or New state.` | The line is `ReturnCancelled`, `Committed`, …, or part of it is returned and the request has no `returnedQuantity` |
| `POST /v1/trade-orders` | `Could not create order: Several parties given; a trade needs exactly one.`, `Could not create order: <name> has several stock roots; a trade needs exactly one.` | Two sellers, or a seller with several stock roots |

### Handling Errors

```bash
# Check the amounts before approving
GET /v1/trade-orders/com.example.orderId=ORD-001/items~just(identifiers,unitAmountInclVat,totalAmount)

# A line without a price reads "unitAmountInclVat": "0" and "totalAmount": "0"
```

`tryApprove` does not refuse a line without a price: the order is approved at 0. Check the amounts before approving. What does stop an approval is a line with no VAT rate: `400` `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.`

A nested member is selected with `items~just(…)`. There is no dotted selector: `~with(status,items.unitAmountInclVat)` answers `200` with the default body and a member `"items.unitAmountInclVat": null` on the order, whatever its lines read.

---

## Integration Playbook

### Phase 1: Foundation

**Goal:** Establish basic order creation capability.

**Before the products: ensure the company and the store exist.**

```bash
PUT /v1/companies/com.example.companyId=OUR-COMPANY
{"name": "Our Company"}

PUT /v1/stores/com.example.storeId=STORE-001
{"name": "Store 001", "addresses": {"main": {"line1": "Storgatan 1", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}}}
```

The supplier and the selling store exist before the order, and the store has an address in a country where the products' VAT class has a rate. A price whose `sellers` names a store that does not exist answers `201` and leaves an agent with nothing but the identifier, which is no store. An order whose supplier does not exist answers `400` `Invalid supplier match. All suppliers must match exactly one existing agent`. An order whose seller has no address is created without VAT on its lines and `tryApprove` answers `400` `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.`

1. **Set up products with instance types:**
   ```bash
   PUT /v1/products/com.example.sku=PHONE-001
   {
     "name": "Smartphone X",
     "instanceType": "MobileDevice",
     "status": "Active",
     "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
   }
   ```

2. **Create prices for products:**
   ```bash
   POST /v1/prices
   {
     "products": [{"identifiers": {"com.example.sku": "PHONE-001"}}],
     "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
     "amount": "9990.00",
     "currency": {"identifiers": {"currencyCode": "SEK"}}
   }
   ```

3. **Create customers:**
   ```bash
   PUT /v1/people/com.example.customerId=CUST-001
   {
     "givenName": "Anna",
     "familyName": "Customer"
   }
   ```

4. **Create basic orders:**
   ```bash
   POST /v1/trade-orders
   {
     "identifiers": {"com.example.orderId": "ORD-001"},
     "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
     "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
     "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
     "currency": {"identifiers": {"currencyCode": "SEK"}},
     "items": [
       {
         "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
         "quantity": 1
       }
     ]
   }
   ```

**Checkpoint:** Orders create successfully with calculated amounts.

### Phase 2: Instance Tracking

**Goal:** Enable serialized product tracking.

1. **Configure products for instance tracking:**
   ```bash
   PUT /v1/products/com.example.sku=PLAN-MONTHLY
   {
     "name": "Monthly Plan",
     "instanceType": "MobilePlan",
     "status": "Active",
     "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
   }
   ```
   The plan is given a VAT class and a price as the phone was (`POST /v1/prices` with `PLAN-MONTHLY`); without the class the order cannot be approved.

2. **Create orders with instances:**
   ```bash
   POST /v1/trade-orders
   {
     "identifiers": {"com.example.orderId": "ORD-BUNDLE-001"},
     ...
     "items": [
       {
         "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
         "instances": [{"imei": "123456789012345"}]
       },
       {
         "product": {"identifiers": {"com.example.sku": "PLAN-MONTHLY"}},
         "instances": [{"phoneImei": "123456789012345"}]
       }
     ]
   }
   ```

3. **Validate instance tracking:**
   ```bash
   GET /v1/trade-orders/com.example.orderId=ORD-BUNDLE-001/items~with(instances)
   ```

**Checkpoint:** Device-plan bundles track correctly with linked IMEIs.

### Phase 3: Order Lifecycle

**Goal:** Implement full order workflow.

1. **Approve orders:**
   ```bash
   PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
   {"tryApprove": true}
   ```

2. **Process payments:**
   ```bash
   PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
   {
     "createPayment": {
       "transactionId": "TXN-001",
       "timestamp": "2024-12-15T10:30:00Z",
       "method": {"identifiers": {"methodId": "com.heads.cash"}},
       "currency": {"identifiers": {"currencyCode": "SEK"}},
       "amount": 12487.50
     }
   }
   ```

3. **Fulfill the order:**
   ```bash
   PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
   {"tryFulfill": true}
   ```
   The order reads `Fulfilled`, and the sold units leave the seller's stock and its stock root's place: `physicalQuantity` at the source goes down by the fulfilled quantity and the units land on the buyer's place (its stock root, else its main or delivery address, else a stock root made for the buyer). No shipment order is created by this action.

**Checkpoint:** Orders progress through Committed → Fulfilled.

### Phase 4: Refunds and Edge Cases

**Goal:** Handle refunds and complex scenarios.

> **Note:** Customer returns are driven by the `commitReturn`, `fulfillReturn` and `cancelReturn` actions — see [Returns and Refunds](#returns-and-refunds). Supplier returns are documents on `/v1/returns` — see [Working with Purchasing](purchasing.md#returns).

1. **Handle cancellations** — a cancellation credits the money paid towards the cancelled units back on their payments by itself; a partly fulfilled order takes `cancelRemainder` or `cancelItems`:
   ```bash
   PATCH /v1/trade-orders/com.example.orderId=ORD-002/actions
   {"tryCancel": true}

   PATCH /v1/trade-orders/com.example.orderId=ORD-003/actions
   {"cancelItems": {"items": [{"identifiers": {"com.example.itemId": "ORD-003-2"}, "cancelledQuantity": "1"}]}}
   ```
   Expect `400` with the [refund gate](#cancel-order-trycancel) text when the payment behind the cancelled units was taken in a till, through a payment integration or from a wallet — then the refund is made there.

2. **Refund units released without a credit** with `reversePayment`, referenced to the payment:
   ```bash
   PATCH /v1/trade-orders/com.example.orderId=ORD-001/actions
   {
     "reversePayment": {
       "payment": {"identifiers": {"processorsId": {"method": {"identifiers": {"methodId": "com.heads.cash"}}, "id": "TXN-001"}}},
       "transactionId": "REFUND-001",
       "timestamp": "2024-12-20T14:00:00Z"
     }
   }
   ```

**Checkpoint:** Refunds and cancellations operational.

### Phase 5: Production Optimization

**Goal:** Scale for production volumes.

1. **Implement batch queries:**
   ```bash
   # Every open cart at a till is a `New` order too: where your orders carry a number, add it to the filter
   GET /v1/trade-orders~where(status=New,identifiers/suppliersId)~orderBy(timestamp:asc)~take(100)
   ```

2. **Set up order monitoring:**
   ```bash
   # Orders pending approval. Every open cart at a till is a `New` order too: where your orders carry a number, add it to the filter
   GET /v1/trade-orders~where(status=New,identifiers/suppliersId)~orderBy(timestamp:asc)~take(50)

   # Orders awaiting payment
   GET /v1/trade-orders~where(status=Committed,balanceAmount<0)~with(payments)~take(50)
   ```
   See [Finding and polling till orders](#finding-and-polling-till-orders) for the carts. `balanceAmount` is negative while money is owed. Where a second payment was not counted (see [Split Payments](#split-payments)) it stays negative on a paid order: add up the payments' `debitedAmount`.

3. **Configure webhooks for order events** (if supported)

**Checkpoint:** System handles production load with monitoring.

---

## Case Study: Mobile Device Bundle Sale

This case study demonstrates a complete mobile device + plan bundle sale from order creation through fulfillment.

### Scenario

Customer purchases:
- iPhone 15 Pro (IMEI: 359876543210123)
- 24-month unlimited plan
- Phone case accessory

### Before the Steps: Ensure the Company and the Store Exist

```bash
PUT /v1/companies/com.example.companyId=TELECOM-AB
{"name": "Telecom AB"}

PUT /v1/stores/com.example.storeId=STORE-CENTRAL
{"name": "Store Central", "addresses": {"main": {"line1": "Storgatan 1", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}}}
```

The supplier and the selling store exist before the order, and the store has an address in a country where the products' VAT class has a rate. A price whose `sellers` names a store that does not exist answers `201` and leaves an agent with nothing but the identifier, which is no store. An order whose supplier does not exist answers `400` `Invalid supplier match. All suppliers must match exactly one existing agent`. An order whose seller has no address is created without VAT on its lines (a price of 399 reads `totalAmount "399"`, not 498.75) and `tryApprove` answers `400` `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.`

### Step 1: Ensure Products Exist

```bash
# Device product
PUT /v1/products/com.example.sku=IPHONE-15-PRO
{
  "name": "iPhone 15 Pro 256GB",
  "instanceType": "MobileDevice",
  "status": "Active",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}

# Plan product
PUT /v1/products/com.example.sku=PLAN-UNLIMITED-24
{
  "name": "Unlimited 24-Month Plan",
  "instanceType": "MobilePlan",
  "status": "Active",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}

# Accessory product
PUT /v1/products/com.example.sku=CASE-IPHONE-15
{
  "name": "iPhone 15 Protective Case",
  "status": "Active",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

### Step 2: Ensure Prices Exist

```bash
# Device price
POST /v1/prices
{
  "products": [{"identifiers": {"com.example.sku": "IPHONE-15-PRO"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-CENTRAL"}}],
  "amount": "14990.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}

# Plan price (monthly, shown as first payment)
POST /v1/prices
{
  "products": [{"identifiers": {"com.example.sku": "PLAN-UNLIMITED-24"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-CENTRAL"}}],
  "amount": "599.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}

# Case price
POST /v1/prices
{
  "products": [{"identifiers": {"com.example.sku": "CASE-IPHONE-15"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-CENTRAL"}}],
  "amount": "399.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Step 3: Ensure Customer Exists

```bash
PUT /v1/people/com.example.customerId=CUST-MOBILE-001
{
  "givenName": "Erik",
  "familyName": "Svensson",
  "addresses": {
    "home": {
      "line1": "Storgatan 15",
      "postalCode": "11456",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "erik.svensson@example.com",
    "mobilePhone": "+46701234567"
  }
}
```

### Step 4: Create the Order

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-MOBILE-2024-001"},
  "supplier": {"identifiers": {"com.example.companyId": "TELECOM-AB"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-MOBILE-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-CENTRAL"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "IPHONE-15-PRO"}},
      "instances": [{"imei": "359876543210123"}]
    },
    {
      "product": {"identifiers": {"com.example.sku": "PLAN-UNLIMITED-24"}},
      "instances": [{"phoneImei": "359876543210123"}]
    },
    {
      "product": {"identifiers": {"com.example.sku": "CASE-IPHONE-15"}},
      "quantity": 1
    }
  ]
}

# Set delivery address (only on New/Reserved orders)
PATCH /v1/trade-orders/com.example.orderId=ORD-MOBILE-2024-001/actions
{
  "changeDeliveryAddress": {
    "line1": "Storgatan 15",
    "postalCode": "11456",
    "cityName": "Stockholm",
    "countryCode": "SE"
  }
}
```

**Response:**
```json
{
  "identifiers": {"com.example.orderId": "ORD-MOBILE-2024-001"},
  "status": ["New"],
  "totalAmount": "19985",
  "balanceAmount": "0",
  "items": [
    {
      "product": {"name": "iPhone 15 Pro 256GB"},
      "unitAmountInclVat": "18737.5",
      "totalAmount": "18737.5",
      "classification": "Goods"
    },
    {
      "product": {"name": "Unlimited 24-Month Plan"},
      "unitAmountInclVat": "748.75",
      "totalAmount": "748.75",
      "classification": "Goods"
    },
    {
      "product": {"name": "iPhone 15 Protective Case"},
      "unitAmountInclVat": "498.75",
      "totalAmount": "498.75",
      "classification": "Goods"
    }
  ]
}
```

The body is trimmed to the members discussed here. Decimals read as strings. The prices of step 2 are written without `includesTax`, so they exclude VAT: at the 25 % of the VAT class each line reads its price × 1.25. `balanceAmount` is `"0"` on a `New` order and turns negative at approval. A line's `classification` is `Goods` or `Shipping`.

### Step 5: Approve the Order

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-MOBILE-2024-001/actions
{"tryApprove": true}
```

**Response:**
```json
{"@type": "trade order actions"}
```

The answer says nothing of the outcome. Read the order: `"status": ["Committed"]`, `"balanceAmount": "-19985"`.

### Step 6: Process Payment

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-MOBILE-2024-001/actions
{
  "createPayment": {
    "transactionId": "TXN-MOBILE-001",
    "timestamp": "2024-12-15T14:33:00Z",
    "method": {"identifiers": {"methodId": "com.heads.cash"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "amount": 19985.00
  }
}
```

**Response:**
```json
{"@type": "trade order actions"}
```

Read the order again: `"balanceAmount": "0"`, and one payment order in `payments`.

### Step 7: Fulfill

```bash
# Fulfill the order: eligible lines are fulfilled, the units leave the seller's stock and its place. No shipment order is created
PATCH /v1/trade-orders/com.example.orderId=ORD-MOBILE-2024-001/actions
{"tryFulfill": true}
```

> **Note:** There is no `createShipment` action: outbound goods are booked as a delivery on `/v1/deliveries` — see [Where Shipment Orders Come From](#where-shipment-orders-come-from). `release` is the only write a shipment order takes.

### Step 8: Verify Final State

```bash
GET /v1/trade-orders/com.example.orderId=ORD-MOBILE-2024-001~withAll
```

**Response:**
```json
{
  "identifiers": {"com.example.orderId": "ORD-MOBILE-2024-001"},
  "status": ["Fulfilled"],
  "totalAmount": "19985",
  "balanceAmount": "0",
  "payments": [
    {
      "@type": "payment order",
      "limitAmount": "19985",
      "method": {"identifiers": {"methodId": "com.heads.cash"}},
      "status": ["Debited"]
    }
  ],
  "shipments": []
}
```

The body is trimmed to the members discussed here. A wholly fulfilled order reads `["Fulfilled"]`. An entry of `payments` is a payment order: `limitAmount` as a string, a `method` object and a `status` list. `shipments` is empty: `tryFulfill` raises no shipment order.

---

## Business Rules and Pitfalls

### Critical Rules

1. **Both `items` and `sellers` are required (non-empty):**
   ```bash
   # Missing sellers will fail
   "sellers": []  # WRONG - must have at least one seller
   ```

2. **Product identifiers need namespace:**
   ```jsonc
   // WRONG
   {"product": {"identifiers": {"sku": "..."}}}

   // RIGHT
   {"product": {"identifiers": {"com.example.sku": "..."}}}
   ```

3. **Instance order matters (MobileDevice before MobilePlan):**
   ```bash
   "items": [
     {"product": {...}, "instances": [{"imei": "123..."}]},      # Device first
     {"product": {...}, "instances": [{"phoneImei": "123..."}]}  # Plan second
   ]
   ```

4. **`instanceType` is on the product, not the order:**
   ```bash
   # Set on product creation
   PUT /v1/products/...
   {"instanceType": "MobileDevice", ...}
   ```

5. **Path operators apply in the order written:**

   Path operators apply in the order written: filter and sort before `~skip` and `~take`. `~where(status=Fulfilled)~take(3)` answers three fulfilled orders; `~take(3)~where(status=Fulfilled)` filters the first three orders only. Only the legacy query parameters are put in a fixed order.

   ```bash
   # Filter, sort, then page
   GET /v1/trade-orders~where(status=Committed)~orderBy(timestamp:desc)~skip(10)~take(50)~with(items)
   ```

### Common Mistakes

| Mistake | Problem | Solution |
|---------|---------|----------|
| Empty or missing `sellers` | `400` `No included sellers. An order must have at least one seller` | Add one seller |
| Bare identifier keys | `400` `failed coercion`: `The key 'sku' is not a valid namespaced key`; nothing is stored | Use `com.example.sku` format |
| Plan before device | Invalid instance order | Place MobileDevice items first |
| Missing prices | The line reads `0` and the order still approves, at amount 0 | Create prices before orders, and read `totalAmount` before `tryApprove` |
| Adding a line in the order's own body | `200`, and no line is added | Add at `/v1/trade-orders/{id}/items` |
| Writing a line's `quantity` or `product` | `200`, and the line is unchanged | Remove the line and add another, while it is `New` |
| Sending `returnedQuantity` or `cancelledQuantity` as a count for the call | Both are targets for the line, counting what was returned or cancelled before | Send the cumulative number. A return target out of reach is a `400`; a cancel target out of reach is clamped |
| Retrying a cancel action after a lost answer | The second call is a `400` | Read `status` first |
| Reading terms, contacts or the carrier without `supply-chains:read` | They read `null`, and a term written answers `200` and is not stored | Hold `supply-chains:read` beside the order scopes |

### Changing an Order

Lines are added, re-priced, replaced and removed while the order is unapproved: see [Adding, Replacing and Removing Lines](#adding-replacing-and-removing-lines). After approval the lines are fixed, and what changes an order is an action: `cancelItems` or `cancelRemainder` for units that will not be delivered, the return actions for units that were.

- **A date or a policy written on the order replaces every row's; a term replaces it on the rows that held the order's previous term.** Write the order first and the rows that differ after it. When rows differ, the order reads the earliest date and `Cancel`; for `overdeliveryPolicy` it reads the first, in the order Accept, Reject, Warn, of its rows' policies and the policy last written on the order itself (`Accept` on an order never given one). Read the rows, not the order, to know what a delivery will meet.
- **A price** is written on a `New` line, refused with `409` on a `Reserved` one, answered `200` and ignored on a `Committed` one, and never cleared by `null`.
- **A write under a read scope does nothing.** Most answer `200`; adding a line answers `400` (see [Adding, Replacing and Removing Lines](#adding-replacing-and-removing-lines)). A `200` under a read scope is no evidence.

### Timing Considerations

1. **Create prices before orders:** Orders without matching prices have `0` amounts
2. **Create products before orders:** A line that names a product that does not exist creates one, named `Unnamed product`, and the line's total is `0`
3. **`tryFulfill` approves what is not approved:** it commits `New`, `Reserved` and `Unreserved` lines first and fulfills them in the same call. Do not send it to an order that must not ship unapproved.
4. **Pay an order that is approved or reserved:** a payment on an order that is still `New` is not settled against it

### Instance Tracking Edge Cases

1. **IMEI reuse across orders:** An IMEI sold, returned, and resold creates multiple order references
2. **Plan without device in same order:** Not valid—`phoneImei` must reference a device IMEI from an **earlier item in the same order**. You cannot reference devices from previous orders.
3. **Multiple plans per device:** Each plan needs unique instance entry with same `phoneImei`
4. **Duplicate IMEI:** The API does not check for duplicate IMEIs within an order. Ensure uniqueness in your application logic.

---

## Related Guides

- [Products](products.md) - Product setup and instanceType configuration
- [Prices](prices.md) - Pricing for order items
- [VAT](vat.md) - Tax calculation on orders
- [Customers](customers.md) - Customer/supplier agent management
- [Purchasing](purchasing.md) - Receiving a purchase order with deliveries, and sending goods back to a supplier with returns
- [A Purchase Order from Draft to Goods Receipt](../../guide/examples/purchase-orders.md) - A guide that takes two purchase orders from the first request to stock on the shelf
- [Stock](stock.md) - Inventory and shipment management
- [Receipts](../receipts.md) - Completed transaction records
- [Trade Records](../trade-records.md) - What the ledger actually did to an order, action by action
