# Trade Orders & Fulfillment Examples

Curl examples for trade orders, trade relationships, shipments, and payments.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Discount Rules](./discount-rules.md) | [Reference Documentation](../../reference/)

---

## Table of Contents

1. [Trade Orders](#trade-orders)
2. [Changing an Order Before It Is Approved](#changing-an-order-before-it-is-approved)
3. [The Three Cancel Actions](#the-three-cancel-actions)
4. [Trade Records](#trade-records)
5. [Reading Orders Without Write Access](#reading-orders-without-write-access)
6. [Trade Relationships](#trade-relationships)
7. [Shipment Orders](#shipment-orders)
8. [Picking Orders](#picking-orders)
9. [Payment Orders](#payment-orders)
10. [Returns](#returns)
11. [Manual Unit Amounts](#manual-unit-amounts)
12. [Mobile Trade-in & Mobilpant Examples](#mobile-trade-in--mobilpant-examples)
13. [Click-and-Collect Orders](#click-and-collect-orders)
14. [Orders Placed at the Till: Collect in Store and Ship to Customer](#orders-placed-at-the-till-collect-in-store-and-ship-to-customer)
15. [Notes](#notes)

---

## Trade Orders

> **Important Notes:**
> - `sellers` is **required** on create (determines stock source)
> - Item amounts like `unitAmountInclVat` are **read-only** (calculated from prices), unless `unitAmountExclVat` is set
> - Item mutations: lines are added, re-priced, replaced and removed at `/v1/trade-orders/{id}/items` while the order is unapproved. See [Changing an Order Before It Is Approved](#changing-an-order-before-it-is-approved)
> - Use `tryApprove`/`tryCancel` actions (not `confirm`/`cancel`)

```bash
# List all trade orders
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders"

# Get trade order by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001"

# The plain read holds identifiers, timestamp, supplier, customer, currency, the two address lists,
# items, status, totalAmount and balanceAmount; ~with(…) adds the others, for example ~with(sellers,payments)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001~with(sellers,payments)"

# Get trade order items
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/items"

# Get trade order payments
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/payments"

# Get trade order shipments
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/shipments"

# Create a sales order (sellers REQUIRED, amounts are read-only)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.orderId": "ORD-2024-001"},
    "supplier": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
    "sellers": [{"identifiers": {"com.heads.id": "store1"}}],
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {
        "identifiers": {"com.example.itemId": "ORD-2024-001-1"},
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "quantity": 2
      }
    ]
  }'

# Create purchase order - the RECEIVING STORE is the customer (a company as customer
# completes the flow but puts nothing into any store's stock), the supplier is supplier and
# sole seller, unitAmountExclVat is your purchase price, and each line gets your own identifier
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.orderId": "PO-2024-001"},
    "supplier": {"identifiers": {"com.example.supplierId": "SUPP-001"}},
    "customer": {"identifiers": {"com.heads.id": "store1"}},
    "sellers": [{"identifiers": {"com.example.supplierId": "SUPP-001"}}],
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "requestedArrivalTime": "2026-10-01T08:00:00.000Z",
    "expectedArrivalTime": "2026-10-02T08:00:00.000Z",
    "customersReference": "Autumn campaign",
    "items": [
      {
        "identifiers": {"com.example.itemId": "PO-2024-001-1"},
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "quantity": "100",
        "unitAmountExclVat": "40.00"
      }
    ]
  }'

# Your purchase order number, issued from incomingTradeOrderSerial on /v1/config/root-order,
# lands in identifiers.customersId (read-only) and is an index
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/customersId=PO-00001"

# Purchase orders still expecting goods for one store: =~ (includes), not = - a partly
# received order reads ["Committed","Fulfilled"] and = would miss it
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(customer/identifiers/com.heads.id=store1,status=~Committed)~just(identifiers,supplier,requestedArrivalTime,confirmedArrivalTime,expectedDepartureTime,expectedArrivalTime,status,deliveryDiscrepancy)"

# The supplier confirms another day: write it on the order (it is set on every row), or on one
# row of its own; the order then reads the earliest of its rows' dates
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-2024-001" \
  -H "Content-Type: application/json" \
  -d '{"confirmedArrivalTime": "2026-10-03T08:00:00.000Z", "expectedArrivalTime": "2026-10-03T08:00:00.000Z"}'

# Approve first: a receipt is booked against the order's Committed units; on a New order it is a 400
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{"tryApprove": true}'

# Book a receipt in one request: bare delivery shape, lines naming the order lines with the
# counted quantity, and approve in the same body. sender, receiver and currency are required.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/deliveries" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.deliveryId": "GR-2024-001", "sendersId": "DN-1"},
    "sender": {"identifiers": {"com.example.supplierId": "SUPP-001"}},
    "receiver": {"identifiers": {"com.heads.id": "store1"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {"orderItem": {"identifiers": {"com.example.itemId": "PO-2024-001-1"}}, "quantity": "80"}
    ],
    "actions": {"approve": true}
  }]'
```

> **Receiving a purchase order.** What arrives against a purchase order is booked as a delivery on `/v1/deliveries`, and what goes back to the supplier as a return on `/v1/returns` — both documents with their own numbers and their own approval step. A purchase order can also carry references, notes and under/overdelivery policies. The one-request receipt above is for an integration that already knows the counted quantities; the step-by-step recipe, the "one open delivery per order line" warning and the rest are in [Working with Purchasing](../../reference/working-with/purchasing.md).

Each request below stands alone; they are not steps of one run: after `tryCancel` the order is `Cancelled`, and an action sent to it then either changes nothing (`tryApprove`, `tryFulfill`: `200`) or is refused (`400`).

```bash
# Order actions - approve order (use tryApprove, not confirm)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{"tryApprove": true}'

# Order actions - cancel order (use tryCancel, not cancel). Only a wholly Committed order is
# cancelled; on any other order, a partly fulfilled one included, this is a 400. The money paid towards the
# cancelled units is credited back on its payments; 400 when that refund has to be made in the POS
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{"tryCancel": true}'

# Order actions - cancel the open rest of a partly fulfilled or partly received order
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{"cancelRemainder": true}'

# Order actions - cancel one line to a target: at least 1 unit of this line is Cancelled afterwards.
# Idempotent and monotone; the same body again changes nothing
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{"cancelItems": {"items": [{"identifiers": {"com.example.itemId": "ORD-2024-001-1"}, "cancelledQuantity": "1"}]}}'

# Order actions - fulfill the order (commits eligible items first, then moves the goods off the
# seller's stock and its place and onto the buyer's)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{"tryFulfill": true}'

# Order actions - create payment, on an order that is approved (requires currency and methodId from /v1/payment-methods).
# Without amount it pays what is still owed on the order. On an order that is still New it answers 200
# and the order gets no payment. The same body again answers 200 and records
# nothing: the call is idempotent on method and transactionId. A bare call with another transactionId
# on a paid order is 400 "Nothing to pay: nothing is owed on the listed items."
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "createPayment": {
      "timestamp": "2024-01-15T10:30:00Z",
      "transactionId": "TXN-001",
      "currency": {"identifiers": {"currencyCode": "SEK"}},
      "method": {"identifiers": {"methodId": "com.heads.cash"}}
    }
  }'

# Order actions - reverse part of a payment, for units cancelled or returned without a credit.
# Referenced to the payment by method + transactionId; amount defaults to everything reversible
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "reversePayment": {
      "payment": {"identifiers": {"processorsId": {"method": {"identifiers": {"methodId": "com.heads.cash"}}, "id": "TXN-001"}}},
      "transactionId": "REFUND-001",
      "timestamp": "2024-01-20T10:30:00Z"
    }
  }'

# Delete order: an order is not deleted. This answers 200 {"deletedCount": 0, "info": "Nothing happened"} and
# the order reads as before, whether it is New, Reserved, Committed, Fulfilled or Cancelled, and also when
# its picking order is Completed. To call an order off, cancel it with tryCancel or cancelRemainder, above
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001"
```

### Time-relative queries

Trade orders expose `/before/` and `/after/` for time-sliced reads — useful for incremental sync between an external order system and CommerceOS. See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after) for the shared mechanics.

```bash
# Default mode: orders modified after the given ISO timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after/2025-02-01T00:00:00.000Z~take(100)"

# Explicit creation-time filter: orders placed after the given timestamp
# (useful when you want to ignore later edits and look at when the order itself happened)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after(create)/2025-02-01T00:00:00.000Z~take(100)"

# Orders modified before a cutoff
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/before/2025-03-01T00:00:00.000Z~take(100)"
```

> **Default:** `modify` — the request returns orders whose **last edit** falls in the range. Add `(create)` when you specifically want **placement time** instead. For incremental sync (re-fetching everything that changed since your last poll), the default is what you want; for daily aggregations of orders placed each day, use `(create)`.
>
> **Recommended:** use `/after/` and `/before/` for any time-windowed read of trade orders — they are index-backed and the canonical pattern. To combine a time with another predicate, put the predicate after the time path: `/v1/trade-orders/after/<time>~where(…)`.

### Per-line status breakdown

```bash
# The status of every line, split by phase
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001~with(items~with(statusDetails))"

# One line's breakdown - reach the line with ~first, not with /0
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/items~first/statusDetails"
# [{"@type":"trade order status detail","quantity":"2","status":"Fulfilled"},
#  {"@type":"trade order status detail","quantity":"1","status":"Committed"}]

# A single row, by position - statusDetails is an ordinary array, so /1 works here
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/items~first/statusDetails/1"
```

> **`items/0` is a `404`.** Order items are keyed by database key or common identifiers, so a number matches no element. Use `~first`, `~last` or the item's own key. See [Working with Orders → Per-Line Status Breakdown](../../reference/working-with/orders.md#per-line-status-breakdown-statusdetails).

---

## Changing an Order Before It Is Approved

The lines of an order are written through the order while it is unapproved: added, re-priced, replaced and removed. The key needs `orders.sales:write` and, to add a line, a scope that reads products (`products:read`). The order here was created with one line, `ORD-2024-003-1`, of one unit at 100 without VAT, and the VAT rate is 25 %.

```bash
# 1. Add a line. One object answers 201 and the line; an array answers 200 and the lines added
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-003/items" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.itemId": "ORD-2024-003-2"},
    "product": {"identifiers": {"com.example.sku": "SKU-002"}},
    "quantity": "2",
    "unitAmountExclVat": "50"
  }'
# 201 {"@type":"trade order item","identifiers":{"@type":"common identifiers","key":"22e9d420121bafb36207c2815e63cdfe","com.example.itemId":"ORD-2024-003-2"},
#      "product":{"@type":"product", … ,"name":"Product 2","gtin":[],"status":"Active"},"quantity":"2","classification":"Goods",
#      "totalAmount":"125","unitAmountInclVat":"62.5","discountAmountInclVat":"0","vatPercentage":"25"}

# 2. Re-price the first line and add a third in one request: an element that names a line
#    writes it, an element without identifiers is a new line
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-003/items" \
  -H "Content-Type: application/json" \
  -d '[
    {"identifiers": {"com.example.itemId": "ORD-2024-003-1"}, "unitAmountExclVat": "70"},
    {"product": {"identifiers": {"com.example.sku": "SKU-002"}}, "quantity": "2", "unitAmountExclVat": "20"}
  ]'
# 200, the two lines: the first with totalAmount "87.5", the second new with totalAmount "50"

# 3. Replace the list: the line it names stays, the new element is added, the other lines are removed
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-003/items" \
  -H "Content-Type: application/json" \
  -d '[
    {"identifiers": {"com.example.itemId": "ORD-2024-003-1"}},
    {"identifiers": {"com.example.itemId": "ORD-2024-003-4"}, "product": {"identifiers": {"com.example.sku": "SKU-003"}}, "quantity": "4", "unitAmountExclVat": "10"}
  ]'
# 200. The order has lines 1 and 4 and reads totalAmount "137.5"

# 4. Remove a line
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-003/items/com.example.itemId=ORD-2024-003-4"
# 200 {"deletedCount": 1, "info": "Deleted 1 items"}

# 5. Read the order back
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-003~just(status,totalAmount,items~just(identifiers,quantity,totalAmount))"
```

What changes as the order moves on:

| The line or the order is | Add a line | Write a line's price | Remove a line |
|---|---|---|---|
| `New` | `201` | `200` | `200` |
| `Reserved` (the line has a `reservedUntil`) | `201`, a line beside it | `409`, unless it is the price the line reads | `409` `A line can only be removed while it is New.` |
| `Committed` (the order is approved) | `409` `Lines can only be added while the order is unapproved.` | `200`, and the line is unchanged | `409` `A line can only be removed while it is New.` |

- **Add lines at `/items`, not in the order's own body.** `PATCH /v1/trade-orders/{id} {"items": [<a new element>]}` answers `200` and adds nothing.
- **One object `POST`ed that names a line the order has is a `409`.** To write a line that exists, `PATCH` the list with an array or write the line at `/v1/trade-order-items/{line}`.
- **A line's `quantity` and `product` are not written.** A `PATCH` with them answers `200` and the line is unchanged: remove the line and add another.
- **`POST /v1/trade-order-items` is a `400`** `An order line is created under its order: POST /v1/trade-orders/{id}/items.`
- **A manual discount shared by lines is taken off all of them when one of them is removed.** Read the amounts back and enter the discount again.
- **A product identifier that names nothing creates a product** named `Unnamed product`. Read back what the line names.

The reference, with every refusal, is [Working with Orders → Adding, Replacing and Removing Lines](../../reference/working-with/orders.md#adding-replacing-and-removing-lines).

---

## The Three Cancel Actions

`tryCancel` cancels a whole order, `cancelRemainder` what is approved and not yet delivered on every line, and `cancelItems` a number of units on the lines it names. An action that cannot cancel answers `400` and moves nothing.

```bash
# A Committed order with two lines: ORD-2024-004-1 of one unit, ORD-2024-004-2 of four

# 1. Cancel one unit of the second line. cancelledQuantity is a target for the line
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-004/actions" \
  -H "Content-Type: application/json" \
  -d '{"cancelItems": {"items": [{"identifiers": {"com.example.itemId": "ORD-2024-004-2"}, "cancelledQuantity": "1"}]}}'
# 200 {"@type":"trade order actions"}; the line: Cancelled 1, Committed 3; the order ["Cancelled","Committed"]
# The same request again: 200, nothing moves

# 2. A target out of reach is clamped: 9 on a line of four cancels the three that are left
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-004/actions" \
  -H "Content-Type: application/json" \
  -d '{"cancelItems": {"items": [{"identifiers": {"com.example.itemId": "ORD-2024-004-2"}, "cancelledQuantity": "9"}]}}'
# 200; the line: Cancelled 4
# The same request again:
# 400 {"@type":"bad request","error":"The request was invalid and could not be processed.",
#      "details":"There are no undelivered committed units to cancel."}

# 3. The order is partly cancelled, so tryCancel refuses it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-004/actions" \
  -H "Content-Type: application/json" \
  -d '{"tryCancel": true}'
# 400 {"@type":"bad request","error":"The request was invalid and could not be processed.",
#      "details":"Cannot cancel order: Only a wholly committed order can be cancelled as a whole."}

# 4. cancelRemainder cancels what is left: the first line
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-004/actions" \
  -H "Content-Type: application/json" \
  -d '{"cancelRemainder": true}'
# 200; the order ["Cancelled"]
# The same request again:
# 400 {"@type":"bad request","error":"The request was invalid and could not be processed.",
#      "details":"Cannot cancel remainder: There are no undelivered committed units to cancel."}
```

`200` and `400` by what the order reads in `status`:

| Order `status` | `tryCancel: true` | `cancelRemainder: true` | `cancelItems` with a higher target |
|---|---|---|---|
| `["New"]` | `400` | `400` | `400` |
| `["Reserved"]` | `400` | `400` | `400` |
| `["Committed"]` | `200` | `200` | `200` |
| `["Committed", "Fulfilled"]` (partly delivered) | `400` | `200` | `200` on a line with open units |
| `["Cancelled", "Committed"]` (partly cancelled) | `400` | `200` | `200` on a line with open units |
| `["Fulfilled"]` | `400` | `400` | `400` |
| `["Cancelled"]` | `400` | `400` | `400` |

- **Read `status` before a retry.** After a lost answer the second call is a `400` although the first one cancelled.
- **`false` does nothing:** `{"tryCancel": false}` and `{"cancelRemainder": false}` answer `200`.
- **A `cancelItems` target the line has reached, or a lower one, is a `200`** that moves nothing.
- **A fulfilled order is not cancelled.** Use the return actions: see [Returns](#returns).
- **Under `orders.sales:read` the three actions answer `200` and do nothing.**

The reference is [Working with Orders → What the Cancel Actions Answer](../../reference/working-with/orders.md#what-the-cancel-actions-answer).

---

## Trade Records

The ledger's log of what was actually done to an order. See [Trade Records](../../reference/trade-records.md) for the full resource, the scopes, and the writable marker surface.

```bash
# What the ledger did to one order
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001~with(records)"

# Every action on the most recent record
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-records~orderBy(timestamp:desc)~first~with(items~with(actions))"

# Records created in the last 48 hours - creation time is the only mode
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-records/after/-=48~take(500)"

# Only the deliveries of the most recent record, counted
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-records~orderBy(timestamp:desc)~first~with(items/*actions~flat~where(type=Fulfill)~count)"
```

Under `trade-records:write` a record takes an external identifier and any registered dynamic property — enough for an exactly-once sync marker, and nothing else:

```bash
# 1. Register the marker on the type, once, at deploy time
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-records/properties/dynamic" \
  -H "Content-Type: application/json" \
  -d '{"com.example.synced": {"propertyType": "boolean", "description": "Pushed to the finance system"}}'

# 2. Ask for the records still to push
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-records~where(!com.example.synced)~take(100)"

# 3. Mark one as done, and stamp your own ID on it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-records/{key}" \
  -H "Content-Type: application/json" \
  -d '{"com.example.synced": true, "identifiers": {"com.example.recordId": "TR-X1"}}'

# 4. Verify by reading it back - the 200 above does not prove the write landed
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-records/{key}~with(com.example.synced)"
```

> **Check the readback, not the status.** A token holding only `trade-records:read` answers `200` and persists nothing; a token holding neither trade-record scope answers `404`. Neither looks like a permission error. See [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200). **Step 1 has the same exposure:** registering the marker needs `trade-records:write` as well, and under the read scope it is a `200` that registers nothing — so check that `com.example.synced` is in that `PATCH`'s response body, which is the registry as it stands. See [Dynamic Properties](../../reference/resource-patterns.md#dynamic-properties) and [gotcha 43](../../reference/common-gotchas.md#43-registering-a-dynamic-property-under-a-read-scope-is-a-silent-200).

---

## Reading Orders Without Write Access

`orders.sales:read` reads trade orders and their items and opens no write. `orders.payments:read` does the same for payment orders. An order refers to agents, products and a currency, and each of those comes back only when the key can read it:

| The key holds | The order reads | Each item reads |
|---|---|---|
| `orders.sales:read` alone | `identifiers`, `timestamp`, `status`, `totalAmount`, `balanceAmount`, `invoiceAddresses`, `deliveryAddresses`, `items` | `identifiers`, `quantity`, `classification`, `totalAmount`, `unitAmountInclVat`, `discountAmountInclVat`, `vatPercentage` |
| plus `customers:read`, `suppliers:read` or `supply-chains:read` | plus `supplier` and `customer` | the same |
| plus `products:read` and `geo:read` | plus `currency` | plus `product` |

With all of them this read is the same as under `write:api`. So the scope set for a read-only order feed is `orders.sales:read`, one of the three agent scopes, `products:read` and `geo:read`, with `orders.payments:read` for the payments and `trade-records:read` for the ledger. `read:api` carries `products:read`, `geo:read`, `suppliers:read` and `supply-chains:read`, but none of the order scopes and not `trade-records:read`: grant those by name.

The purchasing members read as under `orders.sales:write`. Under `orders.sales:read` an order reads `deliveries` as `[]`, and lists them with `deliveries:read` beside it; `deliveryDiscrepancy`, `underdeliveryPolicy`, `overdeliveryPolicy`, `supplierConfirmed` and `returns` are in its `~withAll`. From the delivery's side, `deliveries:read` with `orders.sales:read` fills `orders`: see [Working with Purchasing → The Scope Set for a Receiving Integration](../../reference/working-with/purchasing.md#the-scope-set-for-a-receiving-integration).

```bash
# What the key holds
curl -X GET -u ":readonly-key" "https://example.app.heads.com/api/v1/scopes"
# ["geo:read","customers:read","products:read","orders.sales:read"]

# Orders with their lines
curl -X GET -u ":readonly-key" "https://example.app.heads.com/api/v1/trade-orders~with(items)~take(100)"

# The finder works under the read scope as well
curl -X PUT -u ":readonly-key" "https://example.app.heads.com/api/v1/trade-orders/@find/results" \
  -H "Content-Type: application/json" \
  -d '{}'
```

`{}` answers every order the key reaches. A member sent as `null` (`{"customer": null}`) answers nothing, and a call without a body answers `400` `no request body`: see [Finders](../../reference/resource-patterns.md#finders).

Every write under the read scope is refused or does nothing, which is the point of granting it:

```bash
# Create: refused, nothing created
curl -X POST -u ":readonly-key" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.orderId": "ORD-NEW"}}]'
# 400 {"@type": "failed indexing", "error": "Found no matching 'trade order' using this index. Check identifiers.", ...}

# Approve: 204, and the order stays ["New"]
curl -X PUT -u ":readonly-key" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions/tryApprove" \
  -H "Content-Type: application/json" \
  -d 'true'

# Update: 200 with the order echoed, and nothing changed
curl -X PATCH -u ":readonly-key" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001" \
  -H "Content-Type: application/json" \
  -d '{"customerNotifications": false}'

# Delete: 200 {"deletedCount": 0, "info": "Nothing happened"}
curl -X DELETE -u ":readonly-key" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001"

# A collection outside the key's scopes: 404 (payment orders take orders.payments:read)
curl -X GET -u ":readonly-key" "https://example.app.heads.com/api/v1/payment-orders"
```

> **Read the value before you conclude anything from a `PATCH`.** `supplierNotifications` and `customerNotifications` are `true` on a new order, so a `PATCH` that sets one to `true` looks as if it landed under any scope. None of these answers is a permission error; see [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200) and [Credentials → Every Write Scope Has a Read Twin](../../reference/credentials.md#every-write-scope-has-a-read-twin).

---

## Trade Relationships

```bash
# List all trade relationships
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships"

# Get trade relationship by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.heads.id=rel-001"

# The plain read holds identifiers, supplierAgent and customerAgent; ~with(defaultCurrency,creditAllowed) adds the terms
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.heads.id=rel-001~with(defaultCurrency,creditAllowed)"

# Create a trade relationship (supplier-customer)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.relId": "REL-001"},
    "supplierAgent": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customerAgent": {"identifiers": {"com.example.customerId": "CUST-001"}},
    "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}}
  }'

# Create relationship with credit allowed
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.relId": "REL-002"},
    "supplierAgent": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customerAgent": {"identifiers": {"com.example.companyId": "COMP-001"}},
    "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}},
    "creditAllowed": true
  }'

# Update relationship
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=REL-001" \
  -H "Content-Type: application/json" \
  -d '{"creditAllowed": true}'
```

### Trade Relationships — Time-relative queries

Trade relationships (the long-lived supplier/customer linkage between two agents, created as above) support `/before/` and `/after/` for picking up newly added relationships during a CRM sync. `/v1/trade-relationships/after/<time>` lists a relationship when it is made. A later `PATCH` of its members answers `200`, is stored, and does not bring the relationship back into the list: see [gotcha 114](../../reference/common-gotchas.md#114-a-patch-of-a-trade-relationship-does-not-move-it-in-after). To learn of changed relationships, pull the relationships you keep whole on a schedule, paged on `identifiers/key`, and compare them with your copy.

```bash
# Default mode: relationships made after the given ISO timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/after/2025-02-01T00:00:00.000Z~take(200)"

# Relationships made before a cutoff
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/before/2025-03-01T00:00:00.000Z~take(200)"
```

> **Default:** `modify` — and it is the **only** supported mode for trade relationships. Asking for `(create)` returns a 404 because trade relationships are not modeled as discrete events. See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after).
>
> **Recommended:** use `/after/` and `/before/` for any time-windowed read of trade relationships — they are index-backed and the canonical pattern. A trade relationship has no `timestamp` member. To combine a time with another predicate, put the predicate after the time path: `/v1/trade-relationships/after/<time>~where(…)`.

#### Agent-scoped variants

The same `/before/` and `/after/` filters are available on an agent's `customerRelations` and `supplierRelations` sub-collections, scoped to that agent's role:

```bash
# Our customers (this company is the supplier) added since the last sync
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=OUR-COMPANY/customerRelations/after/2025-02-01T00:00:00.000Z~take(200)"

# Our suppliers (this company is the customer) added before a window end
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=OUR-COMPANY/supplierRelations/before/2025-03-01T00:00:00.000Z~take(200)"
```

The mode-parameter rules are identical to the global endpoint (`modify` only; `(create)` returns 404). See [Resource Patterns → Trade Relationships → Time-Relative Queries](../../reference/resource-patterns.md#time-relative-queries-on-agent-sub-collections) for the full contract.

---

## Shipment Orders

> **Note:** `POST /v1/shipment-orders` creates only an identifier shell — the body is dropped. There is no `createShipment` action (sending it is dropped); outbound goods are booked as a delivery on `/v1/deliveries`. `tryFulfill` never creates one. Read them; `release` is the one action. A shipment order that CommerceOS makes carries no identifier of yours: read its `identifiers.key` from the list and address it by that. `<key>` below stands for it.

```bash
# List all shipment orders
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders"

# Get shipment order by its key
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders/<key>"

# Get shipment with items
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders/<key>~with(items)"

# Get shipment's related trade orders
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders/<key>/orders"

# Get shipment records
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders/<key>/records"

# The shipment orders of a trade order ([] on an order fulfilled with tryFulfill)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/shipments"

# Shipment finder (only modifiedTag filter is supported; {} answers every shipment order, no body answers 400)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders/@find" \
  -H "Content-Type: application/json" \
  -d '{"modifiedTag": "abc123"}'

# Release shipment order (only available action)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders/<key>/actions" \
  -H "Content-Type: application/json" \
  -d '{"release": true}'
```

### Shipment Orders — Time-relative queries

```bash
# Default mode: shipment orders modified after the given ISO timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders/after/2025-02-01T00:00:00.000Z~take(100)"

# Explicit creation-time filter: shipment orders created after the given timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/shipment-orders/after(create)/2025-02-01T00:00:00.000Z~take(100)"
```

> **Default:** `modify`. A shipment order that CommerceOS makes when a store transfer is received reads `["Acquired"]` from the start and is answered by both forms. A shipment order made by a `POST` has `"timestamp": null` and is answered by neither: read it by its identifier. See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after).
>
> **Recommended:** use `/after/` and `/before/` for any time-windowed read of shipment orders — they are index-backed and the canonical pattern.

---

## Picking Orders

> **Note:** Picking orders are created by the platform, for an order a store has to hand over and for a store transfer. Their rows take the actions `begin`, `finish` and `cancel`, and a `New` row can be deleted, under `logistics:write`.

```bash
# List all picking orders
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/picking-orders"

# The picking orders of one trade order, with their rows (takes an order scope)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-005/pickingOrders"
```

A picking order has a number of its own and no key: it reads `"identifiers": {"@type": "picking order identifiers", "pickingOrderId": "1000003"}`, and its address is `/v1/picking-orders/pickingOrderId=1000003`. The bare number (`/v1/picking-orders/1000003`) answers `404`. The number comes from the issuing store's place under the [root organization](organization.md#the-root-organization), as an order's `suppliersId` does. A picking order issued by a store that is not under it is the exception: it reads `"identifiers": {"@type": "picking order identifiers"}`, without a number, and has no address. Its rows have keys. Reach the rows through the order, as above, or at `/v1/picking-order-items`.

### Picking Rows From an App of Your Own

A picking app lists the rows to pick, begins a row when the picker takes it, and finishes it when the goods are on the shelf for the customer. The order `ORD-2024-005` has two lines, four units of one product and one of another, and the store has both in stock.

```bash
# 1. The rows of the order's picking order. Each row has a key, a quantity, a status and its actions
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-005/pickingOrders"
# [{"@type":"picking order","identifiers":{"@type":"picking order identifiers","pickingOrderId":"1000003"},
#   "issuer":{"@type":"store", … ,"name":"Downtown Store"},"status":["New"],
#   "items":[{"@type":"picking order item","identifiers":{"@type":"common identifiers","key":"0061eda69ff79298c52826b0819b5c68"},
#             "product":{"@type":"product", … ,"name":"Widget"},"quantity":"4",
#             "source":{"@type":"stock place", … ,"name":"Downtown stockroom"},"destination":{"@type":"stock place", … ,"name":"Downtown stockroom"},
#             "status":["New"],"actions":{"@type":"picking order item actions"}},
#            {"@type":"picking order item","identifiers":{"@type":"common identifiers","key":"0a1a0e6809131b6fa459df2f2883f436"},
#             "product":{"@type":"product", … ,"name":"Gadget"},"quantity":"1", … ,"status":["New"],"actions":{"@type":"picking order item actions"}}],
#   "tradeOrders":[{"@type":"trade order", … }]}]

# Every row that is left to pick, across orders. Under logistics:read or logistics:write alone a row
# reads its key, quantity, status and actions, without product, source and destination
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/picking-order-items~where(status=New)"

# 2. Begin the first row. The PATCH answers the row with its status after the action
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/picking-order-items/0061eda69ff79298c52826b0819b5c68" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"begin": true}}'
# 200 {"@type":"picking order item","identifiers":{"@type":"common identifiers","key":"0061eda69ff79298c52826b0819b5c68"}, … ,
#      "quantity":"4","status":["Ongoing"],"actions":{"@type":"picking order item actions"}}
# The same request again:
# 409 {"@type":"state conflict","error":"The request conflicts with the current state of the resource.",
#      "details":"The picking row is not New."}

# 3. Finish it, at the action's own address. The answer is 200 null: read the row for the outcome
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/picking-order-items/0061eda69ff79298c52826b0819b5c68/actions/finish" \
  -H "Content-Type: application/json" \
  -d 'true'
# 200 null
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/picking-order-items/0061eda69ff79298c52826b0819b5c68~just(quantity,status)"
# {"@type":"picking order item","quantity":"4","status":["Completed"]}

# 4. Each action left a picking record (read under logistics:read). The list is not in time order:
# find the records by their actions and quantity. The two of this row:
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/picking-records"
# {"@type":"picking record","identifiers":{"@type":"common identifiers","key":"d90bd768e9394d74bcaf05ecd8e0c81e"},
#  "actions":[{"@type":"picking record action","type":"Begin","quantity":"4"}]}
# {"@type":"picking record","identifiers":{"@type":"common identifiers","key":"19ad96cef3070194165f9ebc50e85f36"},
#  "actions":[{"@type":"picking record action","type":"Finish","quantity":"4"}]}

# 5. A row that will not be picked is deleted while it is New
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/picking-order-items/0a1a0e6809131b6fa459df2f2883f436"
# 200 {"deletedCount": 1, "info": "Deleted 1 items"}
# The order's picking order then reads status ["Completed"] with the one row that was picked.
```

What to know before you build on it:

- **A row is begun, finished and cancelled whole.** `{"actions": {"begin": {"quantity": "2"}}}` on a row of an ordinary order answers `400` `A quantity can be given for an internal order's picking row only.` A quantity is for the rows of a store transfer.
- **`finish` and `cancel` take an `Ongoing` row.** On a `New` row they answer `409` `The picking row is not Ongoing.` `cancel` leaves the row `Cancelled`, and a cancelled row is not begun again.
- **Only a `New` row is deleted.** A row that is begun answers `409` `Only New picking order items can be removed.`, and so does a `Completed` one.
- **A picking order is deleted while it is `New`.** `DELETE /v1/picking-orders/pickingOrderId=1000004` answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`: the picking order then reads `200` `null`, the order's `pickingOrders` is `[]`, and the order stays `["Committed"]`. On a `Completed` picking order the answer is `409` `Only New picking orders can be removed.`
- **A write under `logistics:read` is a silent `200`.** An action answers `200` and the row is unchanged; a `DELETE` answers `200 {"deletedCount": 0, "info": "Nothing happened"}`.
- **`/v1/picking-records` is read under `logistics:read`.** Under `logistics:write` alone it answers `404`: a picking app that reads the records holds both scopes.

The actions' descriptions, the rows of a store transfer and every refusal are in [Working with Purchasing → Picking Rows](../../reference/working-with/purchasing.md#picking-rows). The rows of a store transfer picked in parts are in [A Store Transfer from Setup to Receipt](store-transfers.md#step-7-a-transfer-sent-in-parts).

---

## Payment Orders

> **Note:** A payment is recorded with the trade order action `createPayment` (or `createWalletPayment`). `POST /v1/payment-orders` records none: it answers `201` with an identifier shell, `limitAmount "0"` and `status []`, with no payer, payee, method or currency; `amount` is no member of a payment order, and a `payer` reference that matches nobody leaves a bare agent behind. See [Payment Order Creation](../../reference/working-with/orders.md#payment-order-creation).

```bash
# List all payment orders
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-orders"

# Get payment order by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-orders/com.example.paymentOrderId=PAY-001"

# Get payment orders for a trade order
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/payments"
```

### Payment Orders — Time-relative queries

```bash
# Default mode: payment orders modified after the given ISO timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-orders/after/2025-02-01T00:00:00.000Z~take(100)"

# Explicit creation-time filter: payment orders created after the given timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-orders/after(create)/2025-02-01T00:00:00.000Z~take(100)"
```

> **Default:** `modify` — captures status changes (`Authorized`, `Debited`, `Annulled`, `Credited`) along with creation, which is what reconciliation jobs typically need. Use `(create)` to enumerate payments by when they were first booked. See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after).
>
> **Recommended:** use `/after/` and `/before/` for any time-windowed read of payment orders — they are index-backed and the canonical pattern.

---

## Returns

Three actions drive a trade-order line through its return lifecycle: `commitReturn` (Fulfilled/New → ReturnCommitted), `fulfillReturn` (ReturnCommitted → ReturnFulfilled, with optional restock), and `cancelReturn` (ReturnCommitted → ReturnCancelled; those units cannot be returned again). `fulfillReturn` credits the returned units' money back on their payments by itself; `reversePayment` refunds units released without a credit — see [Refund Processing](../../reference/working-with/orders.md#refund-processing).

```bash
# 1. Commit a return on one line item of a fulfilled order
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "commitReturn": {
      "items": [{
        "identifiers": { "key": "{trade-order-item-key}" },
        "returnParameters": {
          "reason": { "identifiers": { "com.example.id": "defective" } },
          "restock": true,
          "receiptNotes": "Returned per 30-day policy"
        }
      }]
    }
  }'

# 2. Fulfill the committed return (restocks if restock=true at commit time)
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "fulfillReturn": {
      "items": [{ "identifiers": { "key": "{trade-order-item-key}" } }]
    }
  }'

# 3. Or, cancel the committed return (customer changed mind, item rejected at receiving, etc.)
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "cancelReturn": {
      "items": [{ "identifiers": { "key": "{trade-order-item-key}" } }]
    }
  }'
```

### Returning a Part of a Line

`returnedQuantity` on an item of `commitReturn` and of `fulfillReturn` returns part of a line. It is a target for the line: the number of units that must be returned after the call, counting what was returned before. A target beyond the units that can be returned is a `400` and nothing moves.

The order here has one fulfilled line of three at 125 including VAT and is not paid, so it reads `balanceAmount "-375"`.

```bash
# 1. Commit the return of one unit of the three
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-002/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "commitReturn": {
      "items": [{
        "identifiers": { "com.example.itemId": "ORD-2024-002-1" },
        "returnParameters": { "reason": { "identifiers": { "com.example.id": "defective" } }, "restock": false },
        "returnedQuantity": "1"
      }]
    }
  }'
# 200 {"@type":"trade order actions"}
# The line: ReturnCommitted 1, Fulfilled 2. The same request again: 200, nothing moves.

# 2. Fulfil that part
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-002/actions" \
  -H "Content-Type: application/json" \
  -d '{"fulfillReturn": {"items": [{ "identifiers": { "com.example.itemId": "ORD-2024-002-1" }, "returnedQuantity": "1" }]}}'

# 3. Read the line and the balance
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-002~just(status,balanceAmount,items~just(statusDetails))"
# {"@type":"trade order","status":["Fulfilled","ReturnFulfilled"],"balanceAmount":"-250",
#  "items":[{"@type":"trade order item","statusDetails":[
#    {"@type":"trade order status detail","quantity":"1","status":"ReturnFulfilled"},
#    {"@type":"trade order status detail","quantity":"2","status":"Fulfilled"}]}]}

# 4. A second unit comes back: the target is 2, not 1, and the return parameters are those of the first part
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-002/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "commitReturn": {
      "items": [{
        "identifiers": { "com.example.itemId": "ORD-2024-002-1" },
        "returnParameters": { "reason": { "identifiers": { "com.example.id": "defective" } }, "restock": false },
        "returnedQuantity": "2"
      }]
    }
  }'
# 200. The line: ReturnFulfilled 1, ReturnCommitted 1, Fulfilled 1
```

What the same line refuses, each a `400` with nothing moved:

| Request | `details` |
|---|---|
| `"restock": true` on the second part | `Return parameters cannot be changed after part of the line has been returned.` |
| The whole line, without `returnedQuantity` | `Cannot commit return — item (or specified instance) is not in Fulfilled or New state.` |
| `"returnedQuantity": "9"` on `commitReturn`, with two units left | `Cannot commit return — only 2 units are returnable.` |
| `"returnedQuantity": "3"` on `fulfillReturn`, with nothing committed | `Cannot fulfill return — only 0 units are returnable.` |
| `returnedQuantity` beside `productInstance` | `returnedQuantity and productInstance cannot be combined.` |
| `returnedQuantity` on `cancelReturn` | `cancelReturn takes no returnedQuantity.` |

`cancelReturn` moves the committed part to `ReturnCancelled`. Those units cannot be returned again and do not count towards a later target; the line's other `Fulfilled` units can still be returned. The reference is [Working with Orders → Returning a Part of a Line](../../reference/working-with/orders.md#returning-a-part-of-a-line).

### Returning a Specific IMEI From a Multi-Unit Line

To return one unit of a line that holds named units, name it in the optional `productInstance`. `serialNumber` finds a unit on a line of a product with serial number registration (`tracking.serialNumberRegistration` and `tracking.serialNumberProperty`), where each unit reads a `serialNumber`: a device's IMEI, an artifact's serial number. On a line of two such units, `"productInstance": {"serialNumber": "<one of them>"}` returns that one, and the line reads `ReturnCommitted` 1 and `Fulfilled` 1. A unit of a product without serial number registration reads no `serialNumber` and is not found by one, also not by its IMEI: `400` `Invalid productInstance — could not resolve to an instance on this item.`, the answer for any serial number no unit of the line has. Such a unit is named by its key, read with `GET /v1/trade-orders/{id}/items~with(instances)`: `"productInstance": {"identifiers": {"key": "{product-instance-key}"}}`. Omit `productInstance` to return the whole line, or give `returnedQuantity` to return a part of a line that is not serialized (see [Returning a Part of a Line](#returning-a-part-of-a-line)).

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "commitReturn": {
      "items": [{
        "identifiers": { "key": "{trade-order-item-key}" },
        "returnParameters": {
          "reason": { "identifiers": { "com.example.id": "defective" } }
        },
        "productInstance": { "serialNumber": "987654321098765" }
      }]
    }
  }'
```

### Exchange: Commit a Return with a Replacement Product

`returnParameters.replacement` records that the customer is exchanging for a different SKU. The replacement reference is captured at commit-time alongside the rest of the return parameters.

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/actions" \
  -H "Content-Type: application/json" \
  -d '{
    "commitReturn": {
      "items": [{
        "identifiers": { "key": "{trade-order-item-key}" },
        "returnParameters": {
          "reason": { "identifiers": { "com.example.id": "wrong-size" } },
          "restock": true,
          "replacement": { "identifiers": { "com.example.sku": "SHIRT-L" } }
        }
      }]
    }
  }'
```

> **See also:** [Returns and Refunds reference](../../reference/working-with/orders.md#returns-and-refunds) for the full per-field breakdown, preconditions, and validation behavior.

---

## Manual Unit Amounts

Override computed pricing with manual unit amounts (excluding VAT):

```bash
# Create order with manual unit amount
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.orderId": "ORD-MANUAL-001"},
    "supplier": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
    "sellers": [{"identifiers": {"com.heads.id": "store1"}}],
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "SERVICE-INSTALL"}},
        "quantity": 1,
        "unitAmountExclVat": "129.00"
      }
    ]
  }'

# Update item unit amount (PATCH to item)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-MANUAL-001/items/{trade-order-item-key}" \
  -H "Content-Type: application/json" \
  -d '{"unitAmountExclVat": "149.50"}'

# Free promotional item (zero amount)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.orderId": "ORD-PROMO-001"},
    "supplier": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
    "sellers": [{"identifiers": {"com.heads.id": "store1"}}],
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
  }'
```

---

## Mobile Trade-in & Mobilpant Examples

Examples for IMEI device sales, phone-plan linkage, trade-in (mobilbytte) payments, mobilpant discounts, and combined payment methods.

> **Key concepts:**
> - **IMEI tracking**: Device items use `instances: [{ "imei": "..." }]` to track the physical device
> - **Phone-plan linkage**: Plan items use `instances: [{ "phoneImei": "..." }]` to link a subscription to a device IMEI
> - **`discountable: false`**: Set on trade-in device items to prevent automatic discount rules from applying to them
> - **Payment method IDs**: `com.example.mobilbytte` (trade-in credit) and `com.example.mobilpant` (installment plan). Neither is on a default installation: create both first, as below. A `methodId` that no method has is not refused by `createPayment`: with a key that may write payment methods it answers `200` and creates a payment method with that id and no name

```bash
# The two payment methods the examples pay with
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-methods" \
  -H "Content-Type: application/json" \
  -d '[
    {"identifiers": {"methodId": "com.example.mobilbytte"}, "name": "Mobilbytte"},
    {"identifiers": {"methodId": "com.example.mobilpant"}, "name": "Mobilpant"}
  ]'
```

### IMEI device + phone plan order

Create an order with a device (tracked by IMEI) and a linked phone plan:

```bash
# Device sale with linked phone plan
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.heads.id": "example-ord-001" },
    "supplier": { "@type": "company", "identifiers": { "com.heads.id": "ourcompany" } },
    "customer": { "@type": "person", "identifiers": { "com.heads.id": "sarah-connor" }, "fullName": "Sarah Connor" },
    "currency": { "@type": "currency", "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "product": { "identifiers": { "com.heads.id": "iphone15-128-Black-New" } },
        "instances": [{ "imei": "123456789012345" }]
      },
      {
        "product": { "identifiers": { "com.heads.id": "ubegrensetpluss" } },
        "instances": [{ "phoneImei": "123456789012345" }]
      }
    ],
    "sellers": [{ "@type": "store", "identifiers": { "com.heads.id": "shadestockholm" } }],
    "actions": { "tryApprove": true }
  }'
```

> The phone plan's `phoneImei` matches the device's `imei`, creating an explicit linkage.

### Mobilbytte payment (trade-in)

Trade-in order where the old device's value is applied as a mobilbytte payment. The device item is marked `discountable: false` so discount rules don't apply to it:

```bash
# Trade-in order with mobilbytte payment
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.heads.id": "example-ord-002" },
    "supplier": { "@type": "company", "identifiers": { "com.heads.id": "ourcompany" } },
    "customer": { "@type": "person", "identifiers": { "com.heads.id": "john-mcclane" }, "fullName": "John McClane" },
    "currency": { "@type": "currency", "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "identifiers": { "com.heads.id": "imei-002" },
        "product": { "identifiers": { "com.heads.id": "iphone15-128-Black-New" } },
        "instances": [{ "imei": "123456789012346" }],
        "discountable": false
      },
      {
        "product": { "identifiers": { "com.heads.id": "ubegrensetpluss" } },
        "instances": [{ "phoneImei": "123456789012346" }]
      }
    ],
    "sellers": [{ "@type": "store", "identifiers": { "com.heads.id": "shadestockholm" } }],
    "actions": {
      "tryApprove": true,
      "createPayment": {
        "transactionId": "payment1-example-002",
        "timestamp": "2025-01-01T12:00:00Z",
        "method": { "identifiers": { "methodId": "com.example.mobilbytte" } },
        "currency": { "identifiers": { "currencyCode": "SEK" } },
        "items": [{ "identifiers": { "com.heads.id": "imei-002" } }]
      }
    }
  }'
```

> `createPayment.items` names the order line the payment is for; without `amount` the payment is what is still owed on that line.

### Mobilpant manual discounts

Mobilpant uses a manual discount (voucher-style) applied across multiple items: a `fixed reduction manual discount` with `multiplicity: "PerApplication"` and `includesTax: true`. A line carries one manual discount. When two elements of `manualDiscounts` name the same line, the later one replaces the earlier on that line: read `manualDiscounts` and the lines' `discountAmountInclVat` back.

```bash
# Order with one mobilpant manual discount across multiple items
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.heads.id": "example-ord-003" },
    "supplier": { "@type": "company", "identifiers": { "com.heads.id": "ourcompany" } },
    "customer": { "@type": "person", "identifiers": { "com.heads.id": "ellen-ripley" }, "fullName": "Ellen Ripley" },
    "currency": { "@type": "currency", "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "identifiers": { "com.heads.id": "imei-003-1" },
        "product": { "identifiers": { "com.heads.id": "iphone15-128-Black-New" } },
        "instances": [{ "imei": "123456789012347" }]
      },
      {
        "identifiers": { "com.heads.id": "imei-003-2" },
        "product": { "identifiers": { "com.heads.id": "ubegrensetpluss" } },
        "instances": [{ "phoneImei": "123456789012347" }]
      },
      {
        "identifiers": { "com.heads.id": "imei-003-3" },
        "product": { "identifiers": { "com.heads.id": "anker-soundcore-p40i" } },
        "quantity": "1"
      },
      {
        "identifiers": { "com.heads.id": "imei-003-4" },
        "product": { "identifiers": { "com.heads.id": "Holdit-MagSafe-Case-iPhone-15-14-13" } },
        "quantity": "1"
      }
    ],
    "sellers": [{ "@type": "store", "identifiers": { "com.heads.id": "shadestockholm" } }],
    "manualDiscounts": [
      {
        "@type": "fixed reduction manual discount",
        "amount": "1500",
        "multiplicity": "PerApplication",
        "includesTax": true,
        "reason": { "identifiers": { "com.heads.id": "mobilpant" }, "name": "Mobilpant" },
        "notes": "Voucher #123456",
        "discountedItems": [
          { "identifiers": { "com.heads.id": "imei-003-1" } },
          { "identifiers": { "com.heads.id": "imei-003-2" } },
          { "identifiers": { "com.heads.id": "imei-003-3" } },
          { "identifiers": { "com.heads.id": "imei-003-4" } }
        ]
      }
    ],
    "actions": { "tryApprove": true }
  }'
```

> **Manual discount fields:**
> - `@type`: `"fixed reduction manual discount"` (fixed amount off), `"percentage manual discount"`, or `"fixed price manual discount"`
> - `multiplicity`: `"PerApplication"` (discount applied once across items) or `"PerUnit"` (per unit)
> - `includesTax`: whether the discount amount includes tax
> - `discountedItems`: references to the order items the discount applies to (by identifiers)

### Mobilpant payment

A mobilpant payment with an explicit amount, applied to a specific item:

```bash
# Order with mobilpant payment
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.heads.id": "example-ord-004" },
    "supplier": { "@type": "company", "identifiers": { "com.heads.id": "ourcompany" } },
    "customer": { "@type": "person", "identifiers": { "com.heads.id": "john-rambo" }, "fullName": "John Rambo" },
    "currency": { "@type": "currency", "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "identifiers": { "com.heads.id": "imei-004" },
        "product": { "identifiers": { "com.heads.id": "iphone15-128-Black-New" } },
        "instances": [{ "imei": "123456789012348" }]
      },
      {
        "product": { "identifiers": { "com.heads.id": "ubegrensetpluss" } },
        "instances": [{ "phoneImei": "123456789012348" }]
      }
    ],
    "sellers": [{ "@type": "store", "identifiers": { "com.heads.id": "shadestockholm" } }],
    "actions": {
      "tryApprove": true,
      "createPayment": {
        "transactionId": "payment1-example-004",
        "timestamp": "2025-01-01T12:00:00Z",
        "method": { "identifiers": { "methodId": "com.example.mobilpant" } },
        "currency": { "identifiers": { "currencyCode": "SEK" } },
        "items": [{ "identifiers": { "com.heads.id": "imei-004" } }],
        "amount": "3000"
      }
    }
  }'
```

### Combined mobilbytte + mobilpant payments

Split payment across both trade-in (mobilbytte) and installment (mobilpant) methods. Use an array for `createPayment` to create multiple payments in one action:

```bash
# Combined trade-in + installment payment
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.heads.id": "example-ord-005" },
    "supplier": { "@type": "company", "identifiers": { "com.heads.id": "ourcompany" } },
    "customer": { "@type": "person", "identifiers": { "com.heads.id": "imperator-furiosa" }, "fullName": "Imperator Furiosa" },
    "currency": { "@type": "currency", "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "identifiers": { "com.heads.id": "imei-005" },
        "product": { "identifiers": { "com.heads.id": "iphone15-128-Black-New" } },
        "instances": [{ "imei": "123456789012349" }],
        "discountable": false
      },
      {
        "product": { "identifiers": { "com.heads.id": "ubegrensetpluss" } },
        "instances": [{ "phoneImei": "123456789012349" }]
      }
    ],
    "sellers": [{ "@type": "store", "identifiers": { "com.heads.id": "shadestockholm" } }],
    "actions": {
      "tryApprove": true,
      "createPayment": [
        {
          "transactionId": "payment1-example-005",
          "timestamp": "2025-01-01T12:00:00Z",
          "method": { "identifiers": { "methodId": "com.example.mobilbytte" } },
          "currency": { "identifiers": { "currencyCode": "SEK" } },
          "items": [{ "identifiers": { "com.heads.id": "imei-005" } }],
          "amount": "8000"
        },
        {
          "transactionId": "payment2-example-005",
          "timestamp": "2025-01-01T12:00:00Z",
          "method": { "identifiers": { "methodId": "com.example.mobilpant" } },
          "currency": { "identifiers": { "currencyCode": "SEK" } },
          "items": [{ "identifiers": { "com.heads.id": "imei-005" } }],
          "amount": "3000"
        }
      ]
    }
  }'
```

> **Split payments:** When `createPayment` is an array, each entry creates a separate payment order. Each payment needs its own `transactionId`, `timestamp`, `method`, and `currency`. The `items` and `amount` fields scope the payment to specific order items and values.
>
> **A second payment on an order may not be counted in `balanceAmount`.** The order then keeps reading an amount owed and takes payments beyond its total, and a cancellation credits less than was debited. After a split payment read `payments` and add up `debitedAmount`; do not rely on `Nothing to pay`. After `tryCancel` read each payment order's `creditedAmount`. The two payments above are for the same line, so check them this way. The form that is counted, the last line paid first and named in `items`, then a bare payment for what is still owed, is in [Working with Orders → Split Payments](../../reference/working-with/orders.md#split-payments).

---

## Click-and-Collect Orders

Click-and-collect orders use the `reservedUntil` field to reserve stock for in-store pickup.

**How it works:**
- Create the order via `POST /v1/trade-orders` with a `reservedUntil` timestamp
- When `reservedUntil` lies in the future, the system reserves stock and moves the order to `Reserved` status
- A picking order is created once the seller has every line of the order in stock: at the reservation, or at a later stock move. An order approved in the creating request gets one the same way, at the next stock move of its product at the seller
- A release task is scheduled to automatically unreserve stock when `reservedUntil` expires
- Item-level `reservedUntil` is also supported for per-item reservation expiry
- `reservedUntil` is write-only: the order and its lines read `"reservedUntil": null` afterwards, so keep the time on your side

```bash
# Create a click-and-collect order with stock reservation
# reservedUntil must lie in the future: a time that has passed answers 201 and reserves nothing
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.orderId": "CC-2024-001"},
    "supplier": {"@type": "company", "identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"@type": "person", "identifiers": {"com.example.customerId": "CUST-001"}},
    "currency": {"@type": "currency", "identifiers": {"currencyCode": "SEK"}},
    "sellers": [{"@type": "store", "identifiers": {"com.heads.id": "store-stockholm"}}],
    "reservedUntil": "<a time in the future, ISO 8601>",
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "CASE-IPHONE-15"}},
        "quantity": "1"
      },
      {
        "product": {"identifiers": {"com.example.sku": "IPHONE-15-128-BLACK"}},
        "quantity": "1"
      }
    ],
    "labels": [{"identifiers": {"com.example.labelId": "click-and-collect"}}]
  }'
```

**Differences from other orders:**
- The `reservedUntil` field triggers stock reservation and moves status to `Reserved`
- A picking order is created automatically for in-store pickup when the seller has every line of the order in stock: at the reservation, or later when a stock move brings the stock in. An order approved in the creating request has none at that moment and gets one at the next stock move of its product at the seller
- When `reservedUntil` expires, a scheduled task releases the reservation and moves items back to `Unreserved`

**Typical workflow:**
1. Customer places order online → `POST /v1/trade-orders` with `reservedUntil`
2. Store prepares order for pickup → picking order created automatically
3. Customer picks up order in the POS
4. If customer doesn't pick up → reservation expires automatically

---

## Orders Placed at the Till: Collect in Store and Ship to Customer

A cashier's "Add to order" turns cart lines into a customer order that is **collected in a store** or **shipped to the customer**, from a store the cashier picks, **paid now** or **paid later**. It is an ordinary trade order; the delivery mode is on the **line**, in `deliveryAddresses` (`[]` = collected in the line's `seller` store; one address = shipped there), and the order-level `deliveryAddresses` is a union that cannot tell the two apart. See [Working with Orders → Orders Placed at the Till](../../reference/working-with/orders.md#orders-placed-at-the-till-collect-in-store-and-ship-to-customer).

```bash
# Every completed till order has an order number, and every API-created order whose supplier is under the
# root organization; the till's open carts do not
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(identifiers/suppliersId)~take(50)"

# One order by its number
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/suppliersId=1000000"

# The line members that say how each line is delivered and by which store — non-essential, so name them
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/suppliersId=1000000~just(status,reservedUntil,deliveryAddresses,items~just(identifiers/key,deliveryAddresses,seller~just(name,identifiers/key),statusDetails))"
# (@type left out)
# {"status":["Reserved"],"reservedUntil":null,
#  "deliveryAddresses":[{"line1":"Delivery Street 123", ...}],         <- the customer's address on file (union)
#  "items":[{"identifiers":"{itemKey}","deliveryAddresses":[],        <- [] = collected in the seller store
#            "seller":{"name":"Store 001","identifiers":"{storeKey}"},
#            "statusDetails":[{"quantity":"1","status":"Reserved"}]}]}

# Same members through the items collection, or on the line itself
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/suppliersId=1000000/items?fields=all"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-order-items/{itemKey}~with(seller,buyer,deliveryAddresses,statusDetails)"

# Everything an integration needs to route till orders, in one call - classify each line in the client
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(identifiers/suppliersId)~just(identifiers/suppliersId,status,balanceAmount,items~just(product/name,quantity,statusDetails,seller~just(identifiers/key,name),deliveryAddresses))~take(50)"

# Orders a given store has to hand over or ship - identifier directly under sellers/, not sellers/identifiers/
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(sellers/com.heads.id=store-stockholm)~take(50)"
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/find" \
  -H "Content-Type: application/json" \
  -d '{"seller": {"identifiers": {"com.heads.id": "store-stockholm"}}}'

# Awaiting pickup: pay later, not yet handed over
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(status=~Reserved)~take(50)"

# Incremental polling, carts filtered out (a cart is a New order without a number)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after/2025-03-01T16:00:00Z~where(identifiers/suppliersId)~take(100)"

# Collect from ship, server-side: nested per-line filters (the flat items/deliveryAddresses… forms match nothing)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(items~where(deliveryAddresses~first/line1)~count)~take(50)"    # at least one shipped line
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(items~where(!deliveryAddresses~first/line1)~count)~take(50)"   # at least one collected line

# A pay-now order: the prepayment receipt is of type Other and carries the full amount and the payment
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~where(orders~any(identifiers/suppliersId=1000001))~first~just(identifiers,type,totalAmount,items~just(product/name,totalAmount,orderItems~just(identifiers/key)),payments~just(amount),orders~just(identifiers/suppliersId,status))"
# (@type left out)
# {"identifiers":{"key":"…","receiptID":"EXA00000000001"},"type":"Other","totalAmount":"2190",
#  "items":[{"product":"Product 2","totalAmount":"2190","orderItems":[{"identifiers":"{itemKey}"}]}],
#  "payments":[{"amount":"2190"}],"orders":[{"identifiers":"1000001","status":["Committed"]}]}

# Ship to customer: after the goods have left the seller store, fulfil the order (no shipment order is raised)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/suppliersId=1000001/actions" \
  -H "Content-Type: application/json" \
  -d '{"tryFulfill": true}'

# Set a line's delivery mode through the API while it is New or Reserved: [] = collect in store, one address = ship
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-order-items/{itemKey}" \
  -H "Content-Type: application/json" \
  -d '{"deliveryAddresses": []}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-order-items/{itemKey}" \
  -H "Content-Type: application/json" \
  -d '{"deliveryAddresses": [{"line1": "Testgatan 1", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}]}'
# Two addresses: 400 "A trade order item supports at most one delivery address."  Once Committed: 200, unchanged.
```

**What the till does afterwards:**
- **Collect in store** — the customer picks up at the line's `seller` store; the till takes the remaining payment, the order goes `Fulfilled`, the picking order disappears from the order. An order paid at the hand-over gets a receipt of type `Sale` with the full amount; one paid up front gets a `delivery-note` POS slip and no second receipt. Nothing for the integration to write; do not `tryFulfill` it from the API.
- **Ship to customer** — the integration ships from the `seller` store to `deliveryAddresses[0]` on the line and sends `tryFulfill`; outbound goods are booked as a delivery on `/v1/deliveries`.
- **Cancel** — `tryCancel` on a `Reserved` (pay-later) till order is a `400` `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.`; the till cancels it, and the order then reads `Unreserved`.

The stores the cashier may pick and the labels the tile applies are configured on the tile's order function — see [POS → The order function](pos.md#the-order-function-collect-in-store-and-ship-to-customer).

---

## Notes

- **sellers required**: Every trade order must have `sellers` — this determines where stock is picked from
- **Read-only amounts**: Item amounts (`unitAmountInclVat`, `totalAmount`, etc.) are calculated from prices, unless `unitAmountExclVat` is set
- **Manual unit amounts**: Set `unitAmountExclVat` to override computed pricing; the value is not negative; a string (`"129.00"`) or a number is taken, and the answer reads a string without trailing zeros (`"129"`)
- **Item mutations**: Lines are added (`POST`), written (`PATCH`), replaced (`PUT`) and removed (`DELETE`) at `/v1/trade-orders/{id}/items` while the order is unapproved; a line is removed only while it is `New`. `unitAmountExclVat` can be PATCHed on a `New` line; a line's `quantity` and `product` are not changed, remove the line and add another. See [Changing an Order Before It Is Approved](#changing-an-order-before-it-is-approved)
- **Cancel actions**: A cancel action that cannot cancel answers `400`: read `status` before a retry. See [The Three Cancel Actions](#the-three-cancel-actions)
- **Partial returns**: `returnedQuantity` on an item of `commitReturn` and `fulfillReturn` is a target for the line, as `cancelledQuantity` is for `cancelItems`. See [Returning a Part of a Line](#returning-a-part-of-a-line)
- **The four dates**: `requestedArrivalTime`, `confirmedArrivalTime`, `expectedDepartureTime` and `expectedArrivalTime` are on an order and on each row; a date written on the order is set on every row. See [The Four Dates](../../reference/working-with/orders.md#the-four-dates)
- **Action names**: Use `tryApprove`/`tryCancel`, not `confirm`/`cancel`
- **Payments**: Recorded with the trade order actions `createPayment` / `createWalletPayment`. `POST /v1/payment-orders` records no payment: it answers `201` with an identifier shell (`limitAmount "0"`, `status []`)
- **Shipments**: `POST /v1/shipment-orders` returns an identifier shell with the body dropped. There is no `createShipment` trade order action. `tryFulfill` never creates one. `release` is the only write a shipment order takes
- **Purchasing**: Receiving against a purchase order and returning to a supplier are separate documents — see [Working with Purchasing](../../reference/working-with/purchasing.md)
- **createPayment requires currency**: The `createPayment` action requires a `currency` field; omitting it throws "Currency not found."
- **createPayment pays what is owed**: Without `amount` the payment is what is still owed on the listed `items` or on the whole order; an `amount` beyond that is `400` "Amount exceeds the unpaid amount (<n>)." and a bare call with another `transactionId` on a paid order is `400` "Nothing to pay: nothing is owed on the listed items." The same body again answers `200` and records nothing: the call is idempotent on `method` and `transactionId`
- **Refunds**: a cancellation (`tryCancel`, `cancelRemainder`, `cancelItems`) or a `fulfillReturn` credits the released units' money back on their payments by itself, and is `400` when that payment was taken in a till, through a payment integration or from a wallet. `reversePayment` refunds units released without such a credit. A negative `createPayment` is an unreferenced payout that does not settle against the order — see [Refund Processing](../../reference/working-with/orders.md#refund-processing)
- **One seller per order**: `sellers` with two stores is `400` "Several parties given; a trade needs exactly one." — create one order per selling store. A seller with several stock roots is refused the same way
- **Logical stocks on a line**: `sellerStock` / `buyerStock` on an item pick which of the seller's or buyer's stocks the line is sold from or received into (`"sellerStock": {"identifiers": {…}}` in the create body; `null` = the default stock); `~with(sellerStock,buyerStock)` to read them, `409` to change one once the line is no longer `New` — see [Which logical stock a line uses](../../reference/working-with/orders.md#which-logical-stock-a-line-uses-sellerstock-and-buyerstock)
- **Till orders**: the delivery mode of an order placed at the till is on the line's `deliveryAddresses` (`[]` = collect in the line's `seller` store, one address = ship there), never on the order-level list, which is a union. The till's open carts are `New` orders without a `suppliersId` — filter with `~where(identifiers/suppliersId)`
- **Payment methods**: Use `methodId` from `/v1/payment-methods` (e.g., `methodId: "com.heads.cash"`, `methodId: "com.heads.store-credit"`). A method that belongs to a payment integration (`com.heads.swish`, the terminal methods) is refused by `createPayment` with `400` `createPayment is not supported for payment methods associated with an integration.`; a `methodId` that no method has is not refused: with a key that may write payment methods, a payment method with that id and no name is created
- **Click-and-collect**: Use `POST /v1/trade-orders` with `reservedUntil` for in-store pickup orders. The system reserves stock, creates a picking order once the seller has every line in stock, and schedules automatic release.
- **reservedUntil**: A future ISO 8601 timestamp; a time in the past answers `201` and reserves nothing (the order reads `["New"]`). Available at both order level and item level. Reservation expires automatically via a scheduled task, and the order then reads `["Unreserved"]`. The member is write-only: it reads `null` on the order and its lines.
