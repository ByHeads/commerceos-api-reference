# Working with Purchasing: Purchase Orders, Deliveries and Returns

This guide covers the buying side of a trade order end to end: placing a **purchase order** with a supplier, booking the goods that arrive with `/v1/deliveries`, and sending goods back with `/v1/returns`. The two documents are records in their own right — they carry the supplier's paperwork numbers, they can be counted and corrected before they are posted, and posting them is what moves stock.

---

## Table of Contents

1. [Overview](#overview)
2. [Terminology](#terminology)
3. [Scopes](#scopes)
4. [Purchase Orders](#purchase-orders)
5. [The Recipe: Receive a Purchase Order](#the-recipe-receive-a-purchase-order)
6. [Deliveries](#deliveries)
7. [Returns](#returns)
8. [Order Rules and Supplier Instructions](#order-rules-and-supplier-instructions)
9. [Purchasing Fields on Trade Orders](#purchasing-fields-on-trade-orders)
10. [Endpoint Matrix](#endpoint-matrix)
11. [Related Guides](#related-guides)

---

## Overview

A [purchase order](#purchase-orders) says what you asked a supplier for. A **delivery** says what arrived, line by line, against that order — and, once approved, puts those units into the receiving store's stock and marks the order lines fulfilled. A **return** says what went back to the supplier, with a reason per line, and moves the units out again when it is executed.

**Key characteristics:**

- A purchase order is an ordinary trade order with the supplier as `supplier` and your **store** as `customer`; there is no separate resource for it
- A new order takes values from the [order rules](#order-rules) that match its seller and buyer, and a supplier instruction from its trade relationship; see [What a New Purchase Order Takes, and from Where](#what-a-new-purchase-order-takes-and-from-where)
- An order placed from order proposals with `POST /v1/order-proposals/placeOrders` is an ordinary purchase order too, in status `["New"]`; see [Replenishment and Order Proposals](replenishment.md#placing-the-orders)
- A delivery is created *from* an order (or from selected order lines), or bare with an explicit `sender` and `receiver`
- Every delivery line carries `expectedQuantity` (ordered) and `quantity` (received); the difference is summarised as a `discrepancy`
- Nothing moves until the delivery is approved; until then lines can be counted, added and removed
- A return is created from a delivery, from an order, from selected lines of either, or bare; each line needs a `reason` before it can be committed
- The order's `underdeliveryPolicy` and `overdeliveryPolicy` decide what an approval does with a shortfall or a surplus
- Both documents can carry the supplier's own numbers (`sendersId`, `returneesId`) and can be issued a number of your own (`receiversId`, `returnersId`) automatically

**How it sits beside its neighbours:**

| Resource | What it holds |
|---|---|
| [Trade order](orders.md) | What was ordered — lines, quantities, prices, current status |
| **Delivery** | What the supplier delivered against the order, and what of it you accepted into stock |
| **Return** | What you sent back to the supplier, and why |
| [Trade record](../trade-records.md) | The ledger's log of each move these documents caused on the order |

---

## Terminology

The back office and the API name the same three things differently:

| In the back office | In the API |
|---|---|
| Supplier order | A trade order (`/v1/trade-orders`) where your store is the `customer` |
| Supplier delivery (goods receipt) | A delivery (`/v1/deliveries`) where your store is the `receiver` |
| Supplier return | A return (`/v1/returns`) where your store is the `returner` |

There is no separate supplier order resource, and none is planned: a supplier order is the same trade order, seen from the buying side.

---

## Scopes

| Scope | What it opens |
|---|---|
| `deliveries:read` | Read `/v1/deliveries` and `/v1/delivery-items`. |
| `deliveries:write` | The same, plus create, edit and the `actions` member on a delivery. |
| `returns:read` | Read `/v1/returns` and `/v1/return-items`. |
| `returns:write` | The same, plus create, edit and the `actions` member on a return. |

These are deliberately **not** part of `logistics:read` / `logistics:write`: `approve` on a delivery and `commit`/`fulfill`/`execute` on a return move stock, and an existing logistics key should not gain that silently. The broad legacy `write:api` expands to every fine-grained scope and therefore covers all four; the broad `read:api` does **not** include `deliveries:read` or `returns:read`, so list them explicitly on a read-only key. See [Credentials → Scopes](../credentials.md#scope-names).

**A write under a read scope is a silent `200`, as everywhere.** Under `deliveries:read` alone, `PATCH /v1/deliveries/{id}/actions { "approve": true }` answers `200` with a `null` body and the delivery stays `["New"]` with stock untouched; `PATCH /v1/delivery-items/{key} { "quantity": "3" }` answers `200` and the line still reads `"0"`. A `POST /v1/deliveries` for a document that does not exist yet is a `400` — `"Found no matching 'delivery' using this index. Check identifiers."` — the same lookup failure any create under a read scope reports. None of this is a `403`; read the value back after a write whose scope you are unsure of. See [gotcha 41](../common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

### The Scope Set for a Receiving Integration

A delivery refers to agents, products, a currency and trade orders, and each of those members is filled only when the key also reaches that collection. The same delivery, created from a purchase order, read under different scope sets:

| Scope set | What you get |
|---|---|
| `deliveries:write`, `orders.sales:write`, `suppliers:read`, `products:read`, `geo:read` | Create the order, approve it, create the delivery from it, count, approve: all `200`. A read shows `sender`, `receiver`, `currency`, every line's `product` and `orders`. |
| `deliveries:read`, `suppliers:read`, `products:read`, `geo:read` | Read `200` with `sender`, `receiver`, `currency` and `product` — but **`orders: []`**, although the delivery has an order. |
| `deliveries:read` alone | Read `200`, but `sender`, `receiver`, `currency` and every line's `product` are **absent**, and `orders: []`. |
| `read:api` + `deliveries:read` | `sender`, `receiver`, `currency` present; `orders: []`. |
| `deliveries:write` alone | `POST /v1/deliveries` from an order → `400` `"Invalid trade order match. Must match exactly one existing trade order."` — the key cannot see the order it names. |
| `read:api` alone | `GET /v1/deliveries` → `404`. |
| `deliveries:write`, `orders.sales:read`, `suppliers:read`, `products:read`, `geo:read` | Create the delivery from an existing order, count, approve: all `200`, and approval moves the order line on (`["Committed", "Fulfilled"]`). A read shows the same members, `orders` included. The key cannot create or approve the order itself. |
| `deliveries:read`, `orders.sales:read` | Read `200` with `orders` filled. |
| `orders.sales:write` alone | `GET /v1/trade-orders/{id}~just(status,deliveries,deliveryDiscrepancy)` → `200` with **`deliveries: []`** on an order that has one; `deliveryDiscrepancy` reads normally. Add `deliveries:read` and the same read lists the delivery. |
| `orders.sales:read`, with or without `deliveries:read` | The same read → `200` with **`deliveries: null`** and **`deliveryDiscrepancy: null`**: the read-only order does not carry the purchasing members. |

**Grant a receiving integration** `deliveries:write`, `orders.sales:read`, `suppliers:read`, `products:read` and `geo:read` when it books deliveries against orders that already exist, and `orders.sales:write` in place of `orders.sales:read` when it also creates or approves the purchase orders. Add `stock:read` when it verifies stock levels, `returns:write` for supplier returns, and `config` when it sets up the numbering serials (`/v1/serials`, `/v1/config/root-order`). `supply-chains:read` fills the agent members as well as `suppliers:read` does.

Two consequences worth knowing before you size a key:

- **The delivery needs an order scope to see its order.** `orders.sales:read` is enough: it fills `orders` on a delivery and lets a create find the order it names. Without `orders.sales:read` or `orders.sales:write`, `orders` reads `[]` and the create is the `400` above.
- **The link is one-directional per scope.** `orders` on a delivery takes an order scope next to the delivery scope. `deliveries` on an order takes `deliveries:read` next to `orders.sales:write`.
- **A read-only key reads the link from the delivery.** Under `orders.sales:read` an order answers `null` for `deliveries` and `deliveryDiscrepancy`, and `~withAll` leaves out `underdeliveryPolicy`, `overdeliveryPolicy`, `supplierConfirmed` and `returns` as well. Read `GET /v1/deliveries~just(identifiers,status,discrepancy,orders)` instead, or grant `orders.sales:write`.

---

## Purchase Orders

A purchase order is a trade order created with the supplier as `supplier` and sole seller and your receiving store as `customer`. Everything on [Working with Orders](orders.md) applies to it; this section covers what is specific to buying.

### The Receiving Store Is the `customer`

**Make the store that receives the goods the `customer`. One purchase order per receiving store.**

With a **store** as `customer`, an approved delivery raises that store's stock level (`stockLevels[].totalQuantity` 0 → 10). With a **company** as `customer` and `receiver`, the whole flow still completes — delivery `["Delivered"]`, order `["Fulfilled"]`, `deliveryDiscrepancy: ["None"]` — but every store's stock level still reads `0` afterwards:

```bash
GET /v1/products/com.example.sku=WIDGET~just(stockLevels)
# DOWNTOWN   totalQuantity "0"
# WAREHOUSE  totalQuantity "0"
```

The company has no stock of its own for the units to land in. `buyers` on the order reads the customer (`[{ "@type": "company", … }]`) and is read-only, so the customer is the only way to say where the goods go.

### Purchase Price per Line: `unitAmountExclVat`

Put your agreed purchase price on each line as `unitAmountExclVat`, and give each line an identifier of your own. Purchase prices are written net: `unitAmountExclVat` is always excluding VAT.

```json
POST /v1/trade-orders
[{
  "identifiers": { "com.example.orderId": "PO-1" },
  "supplier": { "identifiers": { "com.example.companyId": "ACME-SUPPLIES" } },
  "customer": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
  "sellers": [{ "identifiers": { "com.example.companyId": "ACME-SUPPLIES" } }],
  "currency": { "identifiers": { "currencyCode": "SEK" } },
  "requestedArrivalTime": "2026-10-01T08:00:00.000Z",
  "customersReference": "Autumn campaign",
  "customersExternalNotes": "Deliver to the back door.",
  "receiverNotes": "Fragile - count on arrival",
  "items": [
    { "identifiers": { "com.example.itemId": "PO-1-1" }, "product": { "identifiers": { "com.example.sku": "WIDGET" } }, "quantity": "10", "unitAmountExclVat": "40.00" },
    { "identifiers": { "com.example.itemId": "PO-1-2" }, "product": { "identifiers": { "com.example.sku": "GADGET" } }, "quantity": "5",  "unitAmountExclVat": "120.50" }
  ]
}]
```

Response `200`, and the amounts read back (no VAT configured in this example, so net equals gross):

| | `unitAmountExclVat` | `unitAmountInclVat` | `totalAmount` |
|---|---|---|---|
| WIDGET × 10 | `"40"` | `"40"` | `"400"` |
| GADGET × 5 | `"120.5"` | `"120.5"` | `"602.5"` |
| order | | | `"1002.5"` |

- **A line without a price is still accepted.** With no `unitAmountExclVat` and no price configured for the product, the line reads `unitAmountInclVat: "0"` and `totalAmount: "0"`; the order can still be approved and received.
- **Agree price and quantity before `tryApprove`.** While the order is `New`, `PATCH /v1/trade-order-items/com.example.itemId=PO-1-1 { "unitAmountExclVat": "35.00" }` → `200`, line total `"350"`, order total `"952.5"`. After approval the same `PATCH` answers `200` and changes nothing (read back: still `"40"`). A `quantity` `PATCH` answers `200` and changes nothing at any status — `200`, still `"10"`: to change a quantity while the order is unapproved, remove the line and add another. This is the ordinary silent write of a read-only member; the `200` is not evidence that it landed.
- **Lines are added and removed while the order is unapproved.** `POST /v1/trade-orders/{id}/items` adds a line, `DELETE /v1/trade-orders/{id}/items/{line}` removes one that is `New`, and a `PUT` of the list replaces it. See [Working with Orders → Adding, Replacing and Removing Lines](orders.md#adding-replacing-and-removing-lines).
- **Line identifiers make lines addressable.** `com.example.itemId` above is what `/v1/trade-order-items/com.example.itemId=PO-1-1` resolves, and what a delivery's `orderItems` / `orderItem` references take. Without one the only handle on a line is its `key`.
- **`package` on an order line is not stored.** A line sent with `"package": { "identifiers": {…} }` naming an existing product package is accepted (`200`) and reads `"package": null` afterwards — and so does the delivery line created from it. `quantity` is in base units throughout; see [Product Packages](../../guide/examples/product-packages.md#section-5-packages-on-trade-order-items).

The purchasing members in the example (`requestedArrivalTime`, `customersReference`, `customersExternalNotes`, `receiverNotes`) are described in [Purchasing Fields on Trade Orders](#purchasing-fields-on-trade-orders). `requestedArrivalTime` is one of an order's four dates: the other three are `confirmedArrivalTime`, `expectedDepartureTime` and `expectedArrivalTime`.

### Your Purchase Order Number: `identifiers.customersId`

`identifiers.customersId` is **the customer's number for the order — your purchase order number.** It is issued on creation from the `incomingTradeOrderSerial` on `/v1/config/root-order` when the customer sits under the root organization node, the same condition that governs `receiversId` on a delivery. "Incoming" is from the goods' point of view: an order whose goods come in to you.

```json
POST /v1/serials
[{ "identifiers": { "com.example.serialId": "PO-SERIAL" }, "prefix": "PO-", "nextOrdinal": 1, "length": 5 }]

PATCH /v1/config/root-order
{ "incomingTradeOrderSerial": { "identifiers": { "com.example.serialId": "PO-SERIAL" } } }
```

The next purchase order then reads:

```json
GET /v1/trade-orders/com.example.orderId=PO-1~just(identifiers,customersId,suppliersId)
{ "@type": "trade order",
  "identifiers": { "key": "…", "customersId": "PO-00001", "com.example.orderId": "PO-1" },
  "customersId": { "@type": "trade order local id", "owner": { "@type": "store", "name": "Downtown Store", … }, "id": "PO-00001" },
  "suppliersId": { "@type": "trade order local id", "owner": { "@type": "company", "name": "Acme Supplies", … } } }
```

- **It is an index.** `GET /v1/trade-orders/customersId=PO-00001` → `200`, the order.
- **`identifiers.suppliersId` is the supplier's number.** It is issued from `outgoingTradeOrderSerial` when the *supplier* is one of your own agents — a sales order, an internal order. For an external supplier it stays absent.
- **Inside `identifiers` they are read-only; set them through the top-level member.** `PATCH { "identifiers": { "customersId": "MY-PO-7" } }`, and the same for `suppliersId`, answer `200` and change nothing. Your own number goes in `customersId.id`, on create or on `PATCH` — "Set suppliersId.id or customersId.id when creating or updating an order; owner is derived from the order's supplier or customer. An id given on create is kept, and the owner's order serial issues one only for an order created without." An order created with its own number keeps it and draws none from the serial; without the member, the serial numbers the order. Re-sending the same id with the same body at any status, an approved order included, is `200` and changes nothing:

  ```bash
  POST /v1/trade-orders
  [{ "identifiers": { "com.example.orderId": "PO-1" }, …, "customersId": { "id": "MY-PO-7" }, "suppliersId": { "id": "SUP-4711" } }]

  PATCH /v1/trade-orders/com.example.orderId=PO-1
  { "customersId": { "id": "MY-PO-8" } }
  ```

  The member and the identifier are one value: after the `PATCH`, `identifiers.customersId` reads `"MY-PO-8"`, `customersId.owner` is still the receiving store, `GET /v1/trade-orders/customersId=MY-PO-8` finds the order and the old number no longer does (`200 null`). The supplier's confirmation number can go in `suppliersId.id` the same way — the owner is then the supplier — or in `suppliersReference` (free text). A non-string `id` is a coercion `400` and neither id changes.
- The top-level `customersId` / `suppliersId` members carry the number together with its `owner`. They are non-essential; `identifiers` is the place to read the number from, and `~just(identifiers,customersId,suppliersId)` reads both.

**The three serials** that number purchasing documents all sit on `/v1/config/root-order`:

| Serial on `/v1/config/root-order` | Numbers | Lands in |
|---|---|---|
| `incomingTradeOrderSerial` | purchase orders | `trade order.identifiers.customersId` |
| `supplierDeliverySerial` | goods receipts | `delivery.identifiers.receiversId` |
| `supplierReturnSerial` | supplier returns | `return.identifiers.returnersId` |

Setting them needs the `config` scope. Curl versions are in [Configuration Examples → Order Numbering Serials](../../guide/examples/configuration.md#order-numbering-serials-v1configroot-order).

### Lifecycle of a Purchase Order

| Step | Request | Order `status` | Store stock |
|---|---|---|---|
| Create | `POST /v1/trade-orders` | `["New"]` | 0 |
| Approve | `PATCH …/actions { "tryApprove": true }` | `["Committed"]` | 0 |
| Receive 8 of 10 WIDGET (GADGET not yet) | a delivery approved | `["Committed", "Fulfilled"]`, `deliveryDiscrepancy: ["Underdelivery", "ZeroDelivery"]` | WIDGET 8 |
| Receive the rest | a second delivery approved | `["Fulfilled"]`, `deliveryDiscrepancy: ["None"]` | WIDGET 10, GADGET 5 |

- **Approving a purchase order moves no stock and needs none.** Nothing about the expected goods shows in `stockLevels` — `totalQuantity`, `reservedQuantity` and `availableQuantity` all stay `"0"`. There is no "on order" quantity in the API; what is on its way is read from the open orders ([Finding Purchase Orders](#finding-purchase-orders)).
- **Progress per line** is `statusDetails` on the order item (non-essential):

  ```json
  GET /v1/trade-orders/com.example.orderId=PO-1/items~just(product,quantity,status,statusDetails)
  [ { "product": { … "WIDGET" }, "quantity": "10", "status": ["Committed", "Fulfilled"],
      "statusDetails": [ { "quantity": "8", "status": "Fulfilled" }, { "quantity": "2", "status": "Committed" } ] },
    { "product": { … "GADGET" }, "quantity": "5", "status": ["Committed"],
      "statusDetails": [ { "quantity": "5", "status": "Committed" } ] } ]
  ```

- **The purchasing members stay writable after approval.** `PATCH { "supplierConfirmed": true, "suppliersReference": "SO-88213", "requestedArrivalTime": "2026-10-03T08:00:00.000Z" }` on a `Committed` order → `200`, all three read back changed. So do the other three dates (`confirmedArrivalTime`, `expectedDepartureTime`, `expectedArrivalTime`), the two delivery policies and a row's notes. Lines do not (see above).
- **`supplierConfirmed` is a flag for people.** The back office shows it and lets the receiver accept a confirmed order wholesale. Through the API it changes nothing about receiving — a delivery still starts at `0` received per line.

### What a Fresh Order Reads

An order created without any of the purchasing members, between a supplier and a store whose trade relationship names no defaults, reads under `~just(…)`:

```json
{ "supplierConfirmed": false, "receiverNotes": null,
  "requestedArrivalTime": null, "confirmedArrivalTime": null, "expectedDepartureTime": null, "expectedArrivalTime": null,
  "customersReference": null, "suppliersReference": null,
  "customersInternalNotes": null, "customersExternalNotes": null,
  "suppliersInternalNotes": null, "suppliersExternalNotes": null,
  "underdeliveryPolicy": "LeaveOpen", "overdeliveryPolicy": "Accept",
  "deliveryDiscrepancy": ["None"], "deliveries": [], "returns": [] }
```

(`null` under `~just(…)`; absent from a default read, as usual.) The two policies default to `LeaveOpen` and `Accept`.

**A new order takes from its trade relationship.** The relationship between the supplier and the customer carries `underdeliveryPolicy`, `overdeliveryPolicy`, `defaultPaymentTerm`, `defaultDeliveryTerm` and `primarySupplierContact` (read with `~just(…)`, written under `supply-chains:write`). An order created afterwards takes all five, and so does each of its rows for the policies and the terms:

```json
PATCH /v1/trade-relationships/com.example.relId=STORE-1-SUPPLIER
{ "underdeliveryPolicy": "Cancel", "overdeliveryPolicy": "Reject",
  "defaultPaymentTerm": { "identifiers": { "com.example.termId": "net-30" } },
  "defaultDeliveryTerm": { "identifiers": { "com.example.termId": "door" } },
  "primarySupplierContact": { "identifiers": { "com.example.personId": "olle-ek" } } }

POST /v1/trade-orders   [{ … the supplier, the store as customer, a currency and two lines … }]

GET /v1/trade-orders/com.example.orderId=PO-1~just(underdeliveryPolicy,overdeliveryPolicy,paymentTerm,supplierContactPerson,customerContactPerson,carrier,items~just(underdeliveryPolicy,overdeliveryPolicy,paymentTerm))
200
{ "@type": "trade order",
  "underdeliveryPolicy": "Cancel", "overdeliveryPolicy": "Reject",
  "paymentTerm": { "@type": "payment term", "identifiers": { … }, "name": "Net 30", "status": "Active" },
  "supplierContactPerson": { "@type": "person", "identifiers": { … }, "fullName": "Olle Ek", "givenName": "Olle", "familyName": "Ek" },
  "customerContactPerson": null, "carrier": null,
  "items": [ { "@type": "trade order item", "underdeliveryPolicy": "Cancel", "overdeliveryPolicy": "Reject", "paymentTerm": { … "name": "Net 30" … } },
             { "@type": "trade order item", "underdeliveryPolicy": "Cancel", "overdeliveryPolicy": "Reject", "paymentTerm": { … "name": "Net 30" … } } ] }
```

An order created with a policy of its own keeps it over the relationship's. A relationship that has project references valid today also requires one of them on a new order: see [Project References on a Purchase Order](#project-references-on-a-purchase-order). The terms, the contacts and the carrier need `supply-chains:read` beside the order scopes to read and to be stored. How a row's own date, policy or term stands against the order's is in [Working with Orders → The Four Dates](orders.md#the-four-dates) and [Policies, Terms and Contacts](orders.md#policies-terms-and-contacts).

A fresh order is not empty of terms, then. Its payment term, delivery term, delivery address, contacts and `supplierInstruction` come from the order rules that match it and from its trade relationship, unless the request gives them itself: see [What a New Purchase Order Takes, and from Where](#what-a-new-purchase-order-takes-and-from-where).

An unknown policy value is the ordinary coercion `400`:

```json
PATCH /v1/trade-orders/com.example.orderId=PO-1   { "overdeliveryPolicy": "Refuse" }
400 { "error": "Invalid data format. A value could not be coerced to the expected target type.",
      "targetType": "trade order",
      "failedCoercions": [ { "path": "/overdeliveryPolicy", "targetType": "'Accept'", "inputValue": "Refuse", … },
                           { … "'Warn'" … }, { … "'Reject'" … } ], … }
```

### Project References on a Purchase Order

An order names one of its trade relationship's project references in `projectReference`, the number as a string: "The number of the order's project reference, one of those of its trade relationship. Another number is a 400. A relationship that has references valid today requires one of them on a new order." The references themselves, with their windows, are on the relationship: see [Customers → Project References](customers.md#project-references).

```json
POST /v1/trade-orders
[{ "identifiers": { "com.example.orderId": "PO-2" }, … the supplier, the store as customer, a currency and the lines …, "projectReference": "REQ-1" }]
200

GET /v1/trade-orders/com.example.orderId=PO-2~just(projectReference)
200
{ "@type": "trade order", "projectReference": "REQ-1" }
```

| Request, for a relationship with `REQ-1` valid today and `OLD-1` passed | Answer |
|---|---|
| A new order with `"projectReference": "REQ-1"` | `200` |
| A new order without `projectReference` | `400`, and the order is not created |
| A new order with `"projectReference": "OLD-1"` | `400`, and the order is not created |
| A new order, or a `PATCH`, with a number the relationship lacks | `400` `The trade relationship has no project reference "NOPE".` |
| `PATCH { "projectReference": null }` | `200`, and the member reads `null` |

A relationship whose only reference has passed requires none. The member reads under `orders.sales:read` and is written under `orders.sales:write`. An order keeps the number it was given when the reference is renamed on the relationship.

### Finding Purchase Orders

Four orders for the same supplier and store — `PO-OPEN` `["Committed"]`, `PO-PART` `["Committed", "Fulfilled"]`, `PO-DONE` `["Fulfilled"]`, `PO-NEW` `["New"]`:

| Request | Returns |
|---|---|
| `POST /v1/trade-orders/find { "supplier": {…ACME…} }` | all four |
| `POST /v1/trade-orders/find { "customer": {…DOWNTOWN…} }` (likewise `buyer`, and `seller` with the supplier) | all four |
| `POST /v1/trade-orders/find { "supplier": {…ACME…}, "customer": {…WAREHOUSE…} }` | none — the parameters combine with AND |
| `GET /v1/trade-orders~where(status=Committed)` | `PO-OPEN` only |
| `GET /v1/trade-orders~where(status=~Committed)` | `PO-OPEN`, `PO-PART` |
| `GET /v1/trade-orders~where(deliveryDiscrepancy=Underdelivery)` | `PO-PART` |
| `GET /v1/trade-orders~where(requestedArrivalTime<2026-10-15T00:00:00.000Z)` | the orders wanted before then. `confirmedArrivalTime`, `expectedDepartureTime` and `expectedArrivalTime` filter the same way, and an order that has no value in the date is not matched |
| `GET /v1/trade-orders~where(supplier/identifiers/com.example.companyId=ACME-SUPPLIES)` | all four |

**`status` is an array, and `=` compares the whole value**, so `status=Committed` matches only an order whose single status is `Committed`. **`=~` (includes) is the filter for "still expecting goods"** — it is what catches a partly received order. The recipe for an open-orders list:

```
GET /v1/trade-orders~where(customer/identifiers/com.example.storeId=DOWNTOWN,status=~Committed)~just(identifiers,supplier,requestedArrivalTime,confirmedArrivalTime,expectedArrivalTime,status,deliveryDiscrepancy)
```

The three dates in it are when the goods are wanted, the arrival date the supplier commits to and when they are expected to arrive. The fourth, `expectedDepartureTime`, is when they are planned to leave the supplier.

The finder returns `{ "modifiedTag": …, "results": […] }` like every finder; pass the tag back to get only what changed since. See [gotcha 55](../common-gotchas.md#55-status-on-a-trade-order-compares-the-whole-array-use--for-still-open).

### Cancelling, and Closing the Rest of a Partly Received Order

`tryCancel` acts only on an order whose one status is `Committed`:

| Order `status` | `{ "tryCancel": true }` | Afterwards |
|---|---|---|
| `["Committed"]`, nothing received | `200` | `["Cancelled"]`; a delivery from it is then `400` `"The order has no committed items to deliver."` |
| `["Committed", "Fulfilled"]` (partly received) | `400` | **unchanged** — still `["Committed", "Fulfilled"]`, the open units still `Committed` |
| `["New"]` | `400` | unchanged |
| `["Fulfilled"]`, `["Cancelled"]`, `["Cancelled", "Fulfilled"]` | `400` | unchanged |

The refusal reads `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.` A retry after a lost answer is refused although the first call cancelled: read `status` first.

`DELETE /v1/trade-orders/{id}` answers `200 { "deletedCount": 0, "info": "Nothing happened" }` on a `New` and on a `Committed` order alike; orders are not deletable.

**Closing the remainder** of a partly received order is `cancelRemainder` — "Cancels the committed, not yet fulfilled part of every item, e.g. the outstanding remainder of a partly received purchase order. Refused (400) while the order is in a POS checkout; 400 when nothing is outstanding or the delivery history is inconsistent.":

```
# PO-1: 10 + 5 ordered, 8 of the first line received and approved. status ["Committed", "Fulfilled"]
PATCH /v1/trade-orders/com.example.orderId=PO-1/actions   { "cancelRemainder": true }   → 200 { "@type": "trade order actions" }
```

Result: order `status: ["Cancelled", "Fulfilled"]`, `deliveryDiscrepancy: ["None"]`, the first line's `statusDetails` `[{ "quantity": "2", "status": "Cancelled" }, { "quantity": "8", "status": "Fulfilled" }]`, the untouched second line `Cancelled`, store stock still 8, one new trade record with a `Cancel` action per line, and a further `POST /v1/deliveries` from the order is `400` `"The order has no committed items to deliver."` A repeat call, and a call on a `New` order, answer `400` `Cannot cancel remainder: There are no undelivered committed units to cancel.` and post no record. Money paid towards the cancelled units is credited back on its payments, and the action is refused when that refund has to be made in the POS — the [refund gate](orders.md#cancel-order-trycancel); a purchase order paid through the API is not affected. To cancel the open units of one line only, use [`cancelItems`](orders.md#cancel-items-cancelitems) with the line and a `cancelledQuantity`.

The underdelivery policy still closes a remainder as a side effect of receiving: with `underdeliveryPolicy: "Cancel"` on the order, approving a short delivery cancels what it did not bring (`"Cancel"` set at order creation gives the same end state on the first short delivery). Use the policy when the shortfall is known at receipt time; use `cancelRemainder` when the decision comes later. See [gotcha 54](../common-gotchas.md#54-trycancel-on-a-partly-received-order-is-refused-with-400).

### Receive Everything Without a Document: `tryFulfill`

`PATCH /v1/trade-orders/com.example.orderId=PO-1/actions { "tryFulfill": true }` on a `Committed` purchase order → `200`; the order reads `["Fulfilled"]`, `deliveryDiscrepancy: ["None"]`, `deliveries: []`, and the store's stock goes 0 → 10 — the stock level and the `physicalQuantity` at the store's stock root alike, so a stock entry echoing the shelf afterwards writes nothing. A later `POST /v1/deliveries` from it is `400` `"The order has no committed items to deliver."`

It is the shortcut for goods that arrived exactly as ordered and need no paperwork:

| | `tryFulfill` on the order | A delivery |
|---|---|---|
| Quantities | everything ordered, as ordered | what was counted, line by line |
| Document, delivery-note number, goods-receipt number, discrepancy | none | yes |

---

## The Recipe: Receive a Purchase Order

Five requests take a purchase order from approved to received, and a sixth sends something back.

**1. Approve the purchase order.** Create it as in [Purchase Orders](#purchase-orders) — your store as `customer`, the supplier as `supplier` and sole seller — and approve it so its lines are `Committed`:

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1/actions
{"tryApprove": true}
```

A product with `autoGtin` in effect and no GTIN gets one from your own GS1 series at this step; the approval is refused when the series cannot cover the demand (see [Working with Orders → Approve Order](orders.md#approve-order-tryapprove)).

**2. Create a delivery from the order.** One delivery item is created per committed line, with `expectedQuantity` equal to the quantity ordered and `quantity` (received) at `0`:

```bash
POST /v1/deliveries
[{ "identifiers": { "com.example.deliveryId": "GR-1" },
   "order": { "identifiers": { "com.example.orderId": "PO-1" } } }]
```

The new delivery reads `status: ["New"]` and `discrepancy: ["ZeroDelivery"]` — nothing has been counted yet.

**3. Count what arrived.** Set the received quantity on each line. This is allowed only while the delivery is `New`:

```bash
PATCH /v1/delivery-items/{key}
{ "quantity": "8" }
```

**4. Approve the delivery.** This posts the received quantities:

```bash
PATCH /v1/deliveries/com.example.deliveryId=GR-1/actions
{ "approve": true }
```

The delivery's status becomes `["Delivered"]`, `actualArrivalTime` is stamped (the receiver is your own store), and the 8 units land in the receiver's stock and on its stock root's place (`GET /v1/products/com.example.sku=WIDGET~with(stockLevels)` shows `totalQuantity "8"`, `GET /v1/stock-places/{root}~with(entries)` `physicalQuantity "8"`); the order line becomes 8 `Fulfilled` and keeps the remaining 2 `Committed`, because the default `underdeliveryPolicy` is `"LeaveOpen"`. A second `POST /v1/deliveries` from the same order picks up only what is still committed, and is refused while this one is still open (see [Safe Receiving](#safe-receiving)).

**5. Return something.** Create a return from the delivered delivery (or from the fulfilled order), give each line a `quantity` and a `reason`, then execute it:

```bash
POST /v1/returns
[{ "identifiers": { "com.example.returnId": "RET-1" },
   "delivery": { "identifiers": { "com.example.deliveryId": "GR-1" } } }]

PATCH /v1/return-items/{key}
{ "quantity": "2", "reason": { "identifiers": { "com.example.reasonId": "DEFECTIVE" } } }

PATCH /v1/returns/com.example.returnId=RET-1/actions
{ "execute": true }
```

An integration that already knows the counted quantities can collapse steps 2–4 into [one request](#a-receipt-in-one-request).

---

## Deliveries

### Creating a Delivery

Bodies are arrays, as on every collection, and `identifiers` takes your own namespace as usual. There are three shapes.

**From an order** — one line per committed order line:

```bash
POST /v1/deliveries
[{ "identifiers": { "com.example.deliveryId": "GR-1" },
   "order": { "identifiers": { "com.example.orderId": "PO-1" } } }]
```

**From selected order lines:**

```bash
POST /v1/deliveries
[{ "identifiers": { "com.example.deliveryId": "GR-1" },
   "orderItems": [{ "identifiers": { "com.example.itemId": "PO-1-1" } }] }]
```

Any identifier of the order line works — your own, as here, or its `key`.

**Bare** — no order; `sender`, `receiver`, `currency` and `items` are given explicitly:

```bash
POST /v1/deliveries
[{ "identifiers": { "com.example.deliveryId": "GR-BARE" },
   "sender":   { "identifiers": { "com.example.companyId": "ACME-SUPPLIES" } },
   "receiver": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
   "currency": { "identifiers": { "currencyCode": "SEK" } },
   "items": [{ "product": { "identifiers": { "com.example.sku": "WIDGET" } }, "quantity": "5" }] }]
```

`order`, `orderItems`, `sender`, `receiver` and `currency` are **create-only inputs**: they shape the document and are never echoed back. What you read afterwards is the resolved `sender`/`receiver`/`currency` and the `orders` backlink.

**Extra items on the order shapes.** `items` may be mixed into either order-based shape. An item is one of:

| Item form | Meaning |
|---|---|
| `{ "orderItem": { "identifiers": {...} } }` | A line delivering against that order line — `expectedQuantity` is its committed quantity, `quantity` starts at `0` |
| `{ "product": { "identifiers": {...} }, "quantity": "n" }` | An unreferenced line — nothing was ordered, so `expectedQuantity` is `0` and the line reads `discrepancy: ["Overdelivery"]` |

Extra `items` are for lines the shape did **not** bring in: unreferenced products, or lines of another order. A line in `items` that names an order line the `order` / `orderItems` shape already brought in is **added again** — `{ "order": PO-1, "items": [{ "orderItem": <WIDGET line>, "quantity": "8" }] }` produces two WIDGET lines, one `0` of 10 and one `8` of 10. To create a delivery with the counts already filled in, use the bare shape ([A Receipt in One Request](#a-receipt-in-one-request)).

**Create errors** — all `400` with `error: "The request was invalid and could not be processed."` and these `details`:

| Request | `details` |
|---|---|
| `order` with no committed lines (new, cancelled or fully received) | `The order has no committed items to deliver.` (`info.invalidItem` names the order) |
| `order` that matches nothing | `Invalid trade order match. Must match exactly one existing trade order.` |
| `orderItems` naming a line that is not committed | `Could not create delivery from order items: The source item has no product instance in an eligible status.` |
| `orderItems: []` | `orderItems must contain at least one trade order item.` |
| Bare, no `items` | `A delivery must have at least one item, or be created from an order.` |
| Bare, no `receiver` (same pattern for `sender`) | `A receiver is required.` |
| A line with neither `product` nor `orderItem` | `A delivery item must reference a product or an order item.` |
| A negative `quantity` | rejected |
| Bare, a party with several stock roots | `Could not add delivery item: <name> has several stock roots; a trade needs exactly one.` — the goods need one place to land on |

**One open delivery per order row.** `POST /v1/deliveries` with `order` or `orderItems`, and `POST /v1/deliveries/{key}/items` with `orderItem`, are **refused** while the committed order row already sits on a delivery that is not yet approved; the body's `details` names the open delivery by its number (`receiversId`):

```json
{ "@type": "internal error", "error": "Internal server error.",
  "details": "Order row Widget is already on open delivery #GR-1." }
```

With `order`, the whole request is refused if **any** committed row of the order is on an open delivery — pick the free rows with `orderItems` instead: with WIDGET on open `GR-1`, `{ "order": PO-1 }` is refused and `{ "orderItems": [the GADGET line] }` is `200`. Once the first delivery is approved, the remainder of a partly received row goes on a new delivery, expecting ordered − delivered. Rows cannot be added to a delivery once any of its rows is approved — `409` `Items can only be added while the delivery is New.`

### A Receipt in One Request

The bare shape accepts order-referencing lines with a received quantity, and `actions` in the create body runs after the lines exist. So an integration that already knows the counted quantities — a WMS, an EDI despatch advice that has been checked — books a receipt in one request:

```json
POST /v1/deliveries
[{
  "identifiers": { "com.example.deliveryId": "GR-ONE", "sendersId": "DN-1" },
  "sender":   { "identifiers": { "com.example.companyId": "ACME-SUPPLIES" } },
  "receiver": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
  "currency": { "identifiers": { "currencyCode": "SEK" } },
  "items": [
    { "orderItem": { "identifiers": { "com.example.itemId": "PO-1-1" } }, "quantity": "8" },
    { "orderItem": { "identifiers": { "com.example.itemId": "PO-1-2" } }, "quantity": "5" }
  ],
  "actions": { "approve": true }
}]
```

`200`. Read back: delivery `status: ["Delivered"]`, `discrepancy: ["Underdelivery"]`; the WIDGET line `quantity "8"`, `expectedQuantity "10"`, `remainingQuantity "2"`, `["Delivered"]`, `["Underdelivery"]`; the GADGET line `"5"` / `"5"` / `"0"`, `["None"]`; `orders` lists `PO-1`; the order `["Committed", "Fulfilled"]` with `deliveryDiscrepancy: ["Underdelivery"]`; stock WIDGET 8, GADGET 5.

`sender`, `receiver` and `currency` are required here even though every line names an order — only the `order` / `orderItems` shapes derive them. The [five-request recipe](#the-recipe-receive-a-purchase-order) stays the one for counting inside CommerceOS, or step by step.

### Safe Receiving

**Always send your own identifier.** A `POST` is an upsert. A retry with the same identifier is harmless **for the `order` and `orderItems` shapes**, which carry no lines of their own: the replay resolves to the existing delivery and applies the body to it. A body with inline `items` is different — the lines carry no identifier of their own, so every replay adds them again while the delivery is `New`, and is refused once it is `Delivered`. Without an identifier, every retry is a new document:

| Request | Deliveries afterwards |
|---|---|
| `POST [{ "identifiers": { "com.example.deliveryId": "GR-1" }, "order": {…PO-1…} }]` twice | one — the second `POST` is an update of `GR-1` and adds no lines |
| `POST [{ "identifiers": { "com.example.deliveryId": "GR-1" }, "sender", "receiver", "currency", "items": [{ "orderItem": …, "quantity": "8" }] }]` twice while `GR-1` is `New` | one — with the line **a second time**: `200`, the same delivery, two lines of 8 |
| the one-request receipt, same body with `"actions": { "approve": true }`, twice | one, `Delivered` — the replay is `400` `Items can only be added while the delivery is New.` and changes nothing; the `approve` in the body is a no-op on a `Delivered` delivery |
| `POST [{ "order": {…PO-1…} }]` once more, without identifiers, while `GR-1` is `New` | still one — refused, `details` `Order row Widget is already on open delivery #GR-1.` |

After a timeout on a body with inline `items`, read the delivery before you resend:

```bash
GET /v1/deliveries/com.example.deliveryId=GR-1~with(items)
```

Compare `status` and the number of lines with what you sent, and resend only what is missing.

A delivery created without an identifier of your own cannot be retried safely, and the duplicate it leaves behind is exactly the situation the warning below is about.

> **One `New` delivery per order line — the API enforces it.** A second delivery that names an order row already on an open delivery is refused with `Order row <product> is already on open delivery #<number>.` (see [Creating a Delivery](#creating-a-delivery)), so two open deliveries can no longer expect the same units. Approve a delivery before creating the next one from the same order; the next one then expects only what is still open. A `POST [{ "order": {…PO-1…} }]` without an identifier of your own is refused for the same reason while `GR-1` is open, instead of creating a duplicate.
>
> If a delivery was created by mistake, empty it while it is `New` — its lines can be removed (see [What Can Be Changed, and When](#what-can-be-changed-and-when)) — and the rows are free for the next one. See [gotcha 52](../common-gotchas.md#52-a-second-open-delivery-on-an-order-row-is-refused).

**Count first. `approve` is final for the document, whatever the counts are.**

- A delivery with one line counted (WIDGET 10 of 10) and one left at `0` (GADGET 0 of 5): `approve` → delivery `["Delivered"]`, `discrepancy: ["ZeroDelivery"]`; the GADGET line reads `quantity "0"`, `status: ["Delivered"]`, `discrepancy: ["ZeroDelivery"]`; the order keeps GADGET `Committed` (`["Committed", "Fulfilled"]`, `deliveryDiscrepancy: ["ZeroDelivery"]`). A second delivery picks GADGET up.
- A delivery where **nothing** was counted: `approve` → `200`, delivery `["Delivered"]` / `["ZeroDelivery"]`, order unchanged (`["Committed"]`), stock unchanged. The same happens when `"actions": { "approve": true }` is sent in a create body that has `order` / `orderItems` and no counted lines. The document is spent: its lines can no longer be edited (`409`) and it cannot be deleted.
- Under `underdeliveryPolicy: "Cancel"` an uncounted approval cancels everything it expected. That is the mechanism [closing a remainder](#cancelling-and-closing-the-rest-of-a-partly-received-order) uses on purpose; by accident it cancels the order's open lines. See [gotcha 53](../common-gotchas.md#53-approve-on-an-uncounted-delivery-posts-nothing-and-spends-the-document).

**Cancelling an order does not void its open deliveries.** An order approved, a delivery created from it and counted (10), the order then cancelled with `tryCancel` (`["Cancelled"]`): the delivery still reads `["New"]`, `discrepancy: ["None"]`. Approving it is a `200` — the delivery becomes `["Delivered"]`, **store stock goes 0 → 10**, and the order stays `["Cancelled"]` with every unit `Cancelled`. Empty, or leave unapproved, any `New` delivery of an order you cancel — unless the goods did arrive, in which case approving it receives them.

### Reading a Delivery

```bash
GET /v1/deliveries/com.example.deliveryId=GR-1~with(items,orders)
```

```json
{ "@type": "delivery",
  "identifiers": { "key": "…", "com.example.deliveryId": "GR-1", "sendersId": "DN-4711", "receiversId": "GR-0001" },
  "sender":   { "@type": "company", "identifiers": { "com.example.companyId": "ACME-SUPPLIES" }, "name": "Acme Supplies" },
  "receiver": { "@type": "store",   "identifiers": { "com.example.storeId": "DOWNTOWN" }, "name": "Downtown Store" },
  "currency": { "@type": "currency", "identifiers": { "currencyCode": "SEK" } },
  "status": ["New"], "discrepancy": ["Underdelivery"],
  "items": [{ "@type": "delivery item", "identifiers": { "key": "…" },
              "product": { "identifiers": { "com.example.sku": "WIDGET" }, "name": "Widget", "status": "Active" },
              "quantity": "8", "expectedQuantity": "10", "remainingQuantity": "2",
              "status": ["New"], "discrepancy": ["Underdelivery"] }],
  "orders": [{ "@type": "trade order", "identifiers": { "com.example.orderId": "PO-1" } }] }
```

The essential members are `identifiers`, `timestamp`, `sender`, `receiver`, `currency`, `status`, `discrepancy` and `items`. `orders` is non-essential. Which of `sender`, `receiver`, `currency`, `product` and `orders` are actually present depends on the key's scopes — see [The Scope Set for a Receiving Integration](#the-scope-set-for-a-receiving-integration).

**Non-essential members** (fetch with `~with(...)`):

| Member | Type | Notes |
|---|---|---|
| `destinationAddress` | address | Read/write, at any time. |
| `carrier` | agent | Read/write, at any time. |
| `estimatedDepartureTime`, `estimatedArrivalTime` | date-time | Read/write, at any time. |
| `actualDepartureTime`, `actualArrivalTime` | date-time | Read-only — stamped by `registerDeparture` / `registerArrival`, or by `approve` (see [Delivery Actions](#delivery-actions)): "The actual time the goods arrived (ATA); stamped via the registerArrival action, or on approval when the receiver is in the organization hierarchy under the root organization." and "The actual time the goods departed (ATD); stamped via the registerDeparture action, or on approval when the sender, but not the receiver, is in the organization hierarchy under the root organization." |
| `labels` | label[] | As on trade orders — see [Labels](orders.md#labels). |
| `orders` | trade order[] | The orders this delivery delivers against. |

**The two document numbers** live in `identifiers`:

- `identifiers.sendersId` is the **supplier's delivery-note number**. It is writable — before and after approval, since the note often arrives after the goods — and it is an index, so a delivery can be fetched by it:

  ```bash
  GET /v1/deliveries/sendersId=DN-4711
  ```

- `identifiers.receiversId` is **your goods-receipt number**. It is writable too, and it is issued automatically on creation when `/v1/config/root-order` has a `supplierDeliverySerial` **and** the receiver sits under the root organization node. A receiver outside that node gets no number unless you set one.

### Delivery Items

A line's essentials are `identifiers`, `product`, `quantity` (received), `expectedQuantity` (ordered), `remainingQuantity`, `status` and `discrepancy`. Non-essential:

| Member | Type | Notes |
|---|---|---|
| `delivery` | delivery | The owning document. |
| `orderItem` | trade order item | The order line this line delivers against. Absent on an unreferenced line. |
| `package` | package | Read-only. |
| `productInstances` | product instance[] | The received serial- or batch-tracked units. See the note below. |
| `totalAmount` | decimal | `quantity` × the order line's unit price — see [What an Overdelivery Is Worth](#what-an-overdelivery-is-worth). |

> **Serial and batch capture at receipt does not work end to end on the first builds of the purchasing loop.** A delivery line accepts `productInstances`, but the received units are not counted against the order line, and a replacement while the line is `New` answers `200` without storing anything. Receive tracked products by `quantity` on those builds: a serial- or batch-tracked product is accepted on a plain count and the order line is fulfilled as usual.

### Status and Discrepancy Values

| Member | Values | Notes |
|---|---|---|
| `status` | `New` \| `Delivered` | On the item and on the document. An array, as on trade orders — but a delivery has one status at a time, so `~where(status=Delivered)` is enough. |
| `discrepancy` | `ZeroDelivery` \| `Underdelivery` \| `Overdelivery` \| `None` | On the item and on the document. The document aggregates every non-`None` value its lines carry, so a delivery with one short line and one surplus line reads `["Underdelivery", "Overdelivery"]`. |

### What Can Be Changed, and When

While the delivery is `New`, lines can be counted, added and removed:

```bash
# Count a line
PATCH /v1/delivery-items/{key}
{ "quantity": "8" }

# Add a line to the document
POST /v1/deliveries/com.example.deliveryId=GR-1/items
[{ "product": { "identifiers": { "com.example.sku": "WIDGET" } }, "quantity": "3" }]

# The same, addressed through the items collection
POST /v1/delivery-items
[{ "delivery": { "identifiers": { "com.example.deliveryId": "GR-1" } },
   "product": { "identifiers": { "com.example.sku": "WIDGET" } }, "quantity": "3" }]

# Remove a line
DELETE /v1/deliveries/com.example.deliveryId=GR-1/items/{key}

# The header, before or after approval
PATCH /v1/deliveries/com.example.deliveryId=GR-1
{ "identifiers": { "sendersId": "DN-4712" }, "estimatedArrivalTime": "2026-10-02T09:00:00.000Z" }
```

What each write answers:

| Write | While `New` | After approval |
|---|---|---|
| `identifiers.sendersId`, `identifiers.receiversId`, `estimatedDepartureTime`, `estimatedArrivalTime`, `carrier`, `destinationAddress` (`PATCH /v1/deliveries/{id}`) | `200` | `200` — still writable and read back changed |
| `registerArrival` / `registerDeparture` | `200` | `200` |
| Line `quantity` | `200` | `409` |
| Add a line (`POST …/items`) | `200` | `409`, `details` `"Items can only be added while the delivery is New."`, `info: { "status": ["Delivered"], "expected": "New" }` |
| Remove a line (`DELETE …/items/{key}`) | `200 { "deletedCount": 1, "info": "Deleted 1 items" }` — for counted, uncounted and unreferenced lines alike | `400`, `details` `"Could not remove delivery item: Cannot remove this item in its current state."` |
| `DELETE /v1/deliveries/{id}` | `200 { "deletedCount": 0, "info": "Nothing happened" }` — still there | the same |
| `{ "approve": false }` | `200`, nothing happens | the same |
| `registerArrival: "yesterday"` | ordinary coercion `400` (`path: "actions/registerArrival"`, tried `boolean` and `date-time`) | the same |

Two things to spell out:

- **A delivery cannot be deleted.** The `DELETE` answers `200` with `deletedCount: 0` (see [What a `DELETE` reports](../overview.md#what-a-delete-reports)). An unwanted `New` delivery is neutralised by removing its lines: it then reads `items: []`, `orders: []`, cannot be approved (`400` `"Cannot approve a delivery without items."`), and the next delivery from the order expects the full open quantities again. It keeps reading its old `discrepancy`.
- **The delivery-note number often arrives after the goods.** `sendersId` can be set after approval, as can the carrier, the addresses and the estimated times.

### Delivery Actions

```bash
PATCH /v1/deliveries/{identifier}/actions
{action: payload}
```

| Action | Payload | Effect | Errors |
|---|---|---|---|
| `approve` | `true` | Posts the received quantities: the units move into the receiver's stock **and onto the receiver's place** (its stock root), and status becomes `["Delivered"]`; a stock count or a stock entry afterwards finds them there, so an echo of the shelf count writes nothing. Unless already registered, stamps `actualArrivalTime` when the receiver is in the organization hierarchy under the root organization, otherwise `actualDepartureTime` when the sender is; neither when no party is. Idempotent once `Delivered`. What happens to a shortfall is the order's `underdeliveryPolicy`: `"Cancel"` auto-cancels the undelivered remainder (the order then reads `["Fulfilled", "Cancelled"]`); `"LeaveOpen"` (default) leaves it `Committed` for a later delivery. | `409` when a line received more than was ordered and the order's `overdeliveryPolicy` is `"Reject"` — nothing moves and status stays `["New"]`. `409` on a mixed status. `400` on a delivery with no items. |
| `registerArrival` | `true` or an ISO 8601 timestamp | Stamps `actualArrivalTime` (`true` means now). No stock effect. | `400` on an unparsable timestamp |
| `registerDeparture` | `true` or an ISO 8601 timestamp | Stamps `actualDepartureTime`. No stock effect. | `400` on an unparsable timestamp |

`actions` may also be sent in the create body; it runs after the lines exist ([A Receipt in One Request](#a-receipt-in-one-request)).

The overdelivery refusal is a `409` whose `@type` is `state conflict` and whose `details` reads, exactly:

```
This delivery overdelivers and the order's overdelivery policy rejects it.
```

With the default `overdeliveryPolicy: "Accept"` the surplus is simply received — 12 counted against 10 ordered puts 12 into stock. Through the API `"Warn"` behaves exactly as `"Accept"` (`200`, `["Delivered"]`, stock 12); it exists for the back office, which warns the person approving. The policies are set on the trade order; see [Purchasing Fields on Trade Orders](#purchasing-fields-on-trade-orders).

**Each `approve` adds exactly one trade record to the order** (a `"Cancel"` policy adds a second one for the cancelled remainder). The records do not name the delivery. See [Trade Records](../trade-records.md).

### What an Overdelivery Is Worth

WIDGET ordered 10 at 40, counted 12, `overdeliveryPolicy` `Accept`:

| Where | Reads |
|---|---|
| Delivery line | `quantity "12"`, `expectedQuantity "10"`, `remainingQuantity "0"`, `["Overdelivery"]`, `totalAmount "480"` (before and after approval) |
| Order | `["Fulfilled"]`, `deliveryDiscrepancy: ["Overdelivery"]`, `totalAmount` unchanged `"1002.5"`; the line still `quantity "10"`, `totalAmount "400"` |
| The order's trade records (`GET …/records`) | one record for the approval, WIDGET as two items: `Fulfill` `quantity "10"`, `amount "400"` and `Fulfill` `quantity "2"`, `amount "0"` |
| Store stock | 12 |

The surplus is received into stock at no value; the order's quantities and totals do not change. The delivery line's own `totalAmount` values all 12 at the order price, so **do not sum delivery lines to reconcile an invoice — use the order.**

### One Delivery for Several Orders

`orderItems` may name lines of different orders: one line of `PO-1` and one of `PO-2` (same supplier, same store) → one delivery, two lines, `orders` lists both. After counting and `approve` both orders read `["Fulfilled"]`, each order's `deliveries` lists the delivery, and `POST /v1/deliveries/find { "order": {…PO-2…} }` finds it.

The delivery takes its `sender`, `receiver` and `currency` from the **first** line's order and does not check the others. Combine only orders with the same supplier, receiving store and currency.

### Deliveries Are Direction-Agnostic

The same resource documents goods going **out**; `sender` and `receiver` say which way. A sales order — your store as `supplier` and sole seller, a company as `customer`, 4 WIDGET, approved — gives `POST /v1/deliveries { "order": … }` a delivery whose `sender` is the store and whose `receiver` is the customer, with one line expecting 4. Count 4 and `approve` → delivery `["Delivered"]` / `["None"]`, order `["Fulfilled"]`. The store's stock had already dropped from 10 to 6 when the order was approved and stays 6.

On an outbound delivery `identifiers.sendersId` is **your** number — issued from `customerDeliverySerial` on `/v1/config/root-order` under the same root-organization condition — and `receiversId` is the customer's.

### Querying Deliveries

```bash
# Filter by any of sender, receiver, order, modifiedTag
POST /v1/deliveries/find
{ "receiver": { "identifiers": { "com.example.storeId": "DOWNTOWN" } } }
```

The response is `{ "modifiedTag": "2026-09-18T10:10:11.730Z", "results": [...] }`, the same shape as the other finders. **Incremental reads** pass the tag back:

```bash
POST /v1/deliveries/find
{ "receiver": { "identifiers": { "com.example.storeId": "DOWNTOWN" } }, "modifiedTag": "2026-09-18T10:10:11.730Z" }
# → { "results": [] }   no modifiedTag member when nothing matched — keep the previous one
```

Leave a member out when it has no value. A filter whose named members are all `null` (`{ "sender": null, "receiver": null }`) answers nothing, `{}` answers every delivery, and a call without a body answers `400` `no request body`. See [Resource Patterns → Finders](../resource-patterns.md#finders).

Counting a line moves the delivery's tag, and approving moves it again, so a poll on the tag sees drafts being counted as well as approvals. Filter on `status` for approvals only:

```bash
# Approved deliveries only — a delivery has one status, so = is enough here
GET /v1/deliveries~where(status=Delivered)
GET /v1/deliveries~where(status=New)

# By sender
GET /v1/deliveries~where(sender/identifiers/com.example.companyId=ACME-SUPPLIES)

# Time-relative reads, with the same (create)/(modify) modes as trade orders; the default is modify
GET /v1/deliveries/after/2026-01-01T00:00:00.000Z~take(100)
GET /v1/deliveries/after(create)/2026-01-01T00:00:00.000Z~take(100)
GET /v1/deliveries/before/2026-02-01T00:00:00.000Z~take(100)

# By the supplier's delivery-note number
GET /v1/deliveries/sendersId=DN-4711

# From the order side: its deliveries and the summarised discrepancy
GET /v1/trade-orders/com.example.orderId=PO-1~with(deliveries,deliveryDiscrepancy)
```

---

## Returns

### Creating a Return

Five shapes. The first four derive the lines from an existing document; the last spells them out:

| Shape | Lines created |
|---|---|
| `{ "delivery": {...} }` | Every delivered line of that delivery |
| `{ "deliveryItems": [...] }` | The named delivery lines |
| `{ "order": {...} }` | Every fulfilled line of that order |
| `{ "orderItems": [...] }` | The named order lines |
| Bare — `returner`, `returnee`, `items` | Exactly the `items` given |

```bash
POST /v1/returns
[{ "identifiers": { "com.example.returnId": "RET-1" },
   "returner": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
   "returnee": { "identifiers": { "com.example.companyId": "ACME-SUPPLIES" } },
   "items": [{ "deliveryItem": { "identifiers": { "key": "<delivery item key>" } },
               "quantity": "2",
               "reason": { "identifiers": { "com.example.reasonId": "DEFECTIVE" } } }] }]
```

An item is `{ "deliveryItem": {...} }`, `{ "orderItem": {...} }` or `{ "product": {...}, "quantity": "n" }`. On the first two, `quantity` may be lowered to return part of the line; the item keeps its link to the source line either way.

**Create errors:**

| Request | Response |
|---|---|
| `order` with nothing fulfilled | `400` with `details` `"The order has no fulfilled items to return."` |
| Bare shape without `items` | `400` |
| An item with `quantity` `0` | `400` |
| `delivery` where the delivery contains a zero-delivery line | `400` — the zero line has nothing to return, so the document cannot be returned wholesale. Name the lines with `deliveryItems` instead. |

### Reading a Return

```bash
GET /v1/returns/com.example.returnId=RET-1~with(orders)
```

Essential members:

| Member | Type | Notes |
|---|---|---|
| `identifiers` | common identifiers | `returnersId` is your return number — issued automatically on creation when `/v1/config/root-order` has a `supplierReturnSerial` and the returner sits under the root organization node. `returneesId` is the supplier's number for the return. Both are writable. |
| `timestamp` | date-time | |
| `returner` | agent | Who sends the goods back. |
| `returnee` | agent | Who receives them. |
| `currency` | currency | |
| `status` | string[] | `New` \| `Committed` \| `Fulfilled` \| `Cancelled` |
| `items` | return item[] | Each with `product`, `quantity`, `reason` and `status`. |

Non-essential: `orders` (backlink) and `labels`, as on deliveries. On an item, `orderItem` and `deliveryItem` (the provenance of the line — whichever it was created from), `productInstances` (the returned serial- or batch-tracked units) and `totalAmount`.

> **Serial and batch capture on a return line does not work end to end on the first builds of the purchasing loop**, as on a delivery line: the line accepts `productInstances`, but a replacement while the line is `New` answers `200` without storing anything. Return tracked products by `quantity` on those builds.

### Editing Return Items

While the return is `New`:

```bash
PATCH /v1/return-items/{key}
{ "quantity": "2", "reason": { "identifiers": { "com.example.reasonId": "DEFECTIVE" } } }
```

`quantity` and `reason` are the writable members. Setting a reason also adopts the reason's `restock` directive, which is what decides whether `fulfill` puts the units into the returnee's stock (see below). After `commit` or `execute`, a write to either is a `409`.

### Return Actions

```bash
PATCH /v1/returns/{identifier}/actions
{action: payload}
```

| Action | Payload | Transition | Effect |
|---|---|---|---|
| `commit` | `true` | `New → Committed` | The units leave the returner's stock. |
| `fulfill` | `true` | `Committed → Fulfilled` | Completes the return. With a restocking reason the units enter the returnee's stock — a store-to-warehouse return, for example. |
| `execute` | `true` | `New → Fulfilled` | `commit` and `fulfill` in one request. The one-shot for an ERP that already knows the goods have gone. |
| `cancel` | `true` | `Committed → Cancelled` | Calls the return off; the units go back to the returner's stock. |

- `commit` and `execute` need a `reason` on **every** item. Missing one, the action answers `400` and its `details` lists the keys of the items without a reason.
- An action from the wrong state is a `409`.
- Each action is idempotent when the return is already in its target state.

**Restock behaviour**, with the returner holding 10 units before the return:

| Reason | `restock` | Returner after | Returnee after |
|---|---|---|---|
| `DEFECTIVE`, 2 units | `false` | 10 → 8 | untouched |
| `WRONG-ITEM`, 3 units | `true` | 10 → 7 | 0 → 3 |

> **Note:** This is the document for **supplier** returns. A record-level customer return — the POS-style flow with no document, no return number and restocking into a single stock root — is still the trade order's `commitReturn` / `fulfillReturn` / `cancelReturn` actions. See [Returns and Refunds](orders.md#returns-and-refunds).

---

## Order Rules and Supplier Instructions

Two collections give a new order values that the request does not send: **order rules** (`/v1/order-rules`) and **supplier instructions** (`/v1/supplier-instructions`). Both read under `supply-chains:read`, and so under `read:api`, and write under `supply-chains:write`. Both are a `404` under `suppliers:read`. Under `supply-chains:read` a `PATCH` answers `200` and stores nothing.

### What a New Purchase Order Takes, and from Where

An order takes each value from the first of three places that has it:

| From | What |
|---|---|
| The request | Whatever the body of `POST /v1/trade-orders` gives. "Values the request gives itself replace what the rules set" |
| The order rules that match its seller and buyer | The payment term, the delivery term, the delivery address, the contacts and the supplier instruction. "Each value comes from the highest-priority rule that sets it" |
| The trade relationship between the order's supplier and its customer | What no rule sets, among them the relationship's `defaultSupplierInstruction` |

"Every order consults the rules when it is created, when its supplier or customer changes and when an item is added or its product changes, an order created through the API included". A tenant with no order rule and no supplier instruction gets none of this.

The same order, `POST /v1/trade-orders` with the supplier, the store as `customer`, a `currency` and one line, created five times as the setup grows. Each row adds to the one above:

| Setup | `paymentTerm` | `deliveryAddresses` | `supplierInstruction` |
|---|---|---|---|
| The relationship between the supplier and the store's **company** names a default instruction; the store's own relationship with the supplier names none | `null` | `[]` | `null` |
| The **store's** relationship with the supplier names `Standard delivery instruction` as its default | `null` | `[]` | `Standard delivery instruction` |
| The store's relationship is changed to name `Pallets only`. An order rule at priority 20, with the company as buyer, sets `Net 60`, an address and `Standard delivery instruction` | `Net 60` | the rule's address | `Standard delivery instruction` |
| A second rule at priority 30, with the store as buyer, sets `Net 30` and nothing else | `Net 30` | the first rule's address | `Standard delivery instruction` |
| The request sends `paymentTerm` `Net 60` and a `deliveryAddresses` of its own | `Net 60` | the request's address | `Standard delivery instruction` |

```json
GET /v1/trade-orders/com.example.orderId=PO-3~just(paymentTerm,supplierInstruction,deliveryAddresses)
200
{ "@type": "trade order",
  "paymentTerm": { "@type": "payment term", "identifiers": { … }, "name": "Net 30", "status": "Active" },
  "supplierInstruction": { "@type": "supplier instruction", "identifiers": { … }, "name": "Standard delivery instruction",
                           "instructions": "Mark every parcel with our order number. Deliveries on weekdays 07-15.",
                           "link": "https://example.com/supplier-manual.pdf", "active": true,
                           "issuer": { "@type": "company", … }, "isDefaultForNewSuppliers": false },
  "deliveryAddresses": [{ "@type": "address", "line1": "Danska vägen 13", "postalCode": "41274", "cityName": "Göteborg", "countryCode": "SE" }] }
```

What the table shows:

- **A store's order takes from the store's own relationship with the supplier.** An order whose `customer` is a store is placed under a trade relationship between the supplier and that store, which the order makes when there is none. It takes `defaultSupplierInstruction` from that relationship and nothing from a relationship between the supplier and the store's company. This is how an order behaves when no supplier owner is set on `/v1/config/root-trade-relationship`; see [Relationships Created Implicitly by a Trade Order](../resource-patterns.md#relationships-created-implicitly-by-a-trade-order).
- **An order rule with the company as buyer does reach the store.** A `buyer` that includes the company matches the company's stores.
- **A rule's instruction replaces the relationship's.**
- **The rules are combined value by value.** The order took the payment term of the rule at priority 30 and the address and the instruction of the rule at priority 20.
- **The rows read the same.** Each order row reads `supplierInstruction` and `paymentTerm` as the order does.
- **Send `currency` in the request.** The orders above were created with one.

### Order Rules

"Values an order takes when its seller, buyer and, for an item, product match the rule." "A rule without a product condition sets the order's values; one with a product condition sets the payment and delivery term of the items of those products."

A plain `GET` holds `identifiers`, `name`, `status`, `priority`, `seller`, `buyer`, `product`, `validFrom`, `validTo` and the values that are set. `organisation` and `supplierInstruction` are read with `~with(…)`.

| Member | Type | Description |
|---|---|---|
| `name` | string | "The name of the order rule" |
| `status` | `"Active"` \| `"Inactive"` | "Whether the rule is consulted. Defaults to Active" |
| `priority` | decimal | "The order in which rules are consulted, highest first: a whole number from 1 to 999999999, unique among all order rules. Left out on create, it is the highest priority plus 10". It reads as a string: `"20"` |
| `seller` | agent condition | `include` and `exclude`. "The sellers the rule applies to, matched through the organisation tree and groups; no included sellers means every seller, and an excluded seller is never matched" |
| `buyer` | agent condition | "The buyers the rule applies to, matched like the sellers" |
| `product` | product condition | `include` and `exclude`. "The products whose items the rule applies to; empty for the order itself" |
| `validFrom` | string | "The first day the rule applies, YYYY-MM-DD, in the buyer's time zone; empty for no start" |
| `validTo` | string | "The last day the rule applies, inclusive, YYYY-MM-DD; empty for no end" |
| `organisation` | agent, read-only | The organisation that owns the rule: that of the caller's key |
| `currency` | currency | "The currency of the order" |
| `paymentTerm` | payment term | "The payment term of the order, or of the items of the rule's products" |
| `deliveryTerm` | delivery term | "The delivery term of the order, or of the items of the rule's products" |
| `deliveryAddress` | address | "The address the order is delivered to" |
| `supplierContact` | person | The supplier's contact person on the order; skipped while the person is not a contact person of the seller |
| `customerContact` | person | "Our contact person on the order; skipped while the person has no active user" |
| `supplierInstruction` | supplier instruction | "The instruction to the supplier on the order. Set by a rule without a product condition only." |

A rule is for one kind of order by its parties: "a rule for supplier orders has its buyers inside its organisation and excludes the organisation from its sellers. A rule without such conditions applies to orders of every kind." The values are named by reference to records that exist; a rule creates none.

```json
POST /v1/order-rules
[{
  "identifiers": { "com.example.ruleId": "supplier-net-60" }, "name": "Supplier AB, net 60", "priority": 20,
  "validFrom": "2026-11-01", "validTo": "2027-12-31",
  "seller": { "include": [{ "identifiers": { "com.example.companyId": "SUPPLIER" } }],
              "exclude": [{ "identifiers": { "com.heads.id": "ourcompany" } }] },
  "buyer": { "include": [{ "identifiers": { "com.heads.id": "ourcompany" } }] },
  "paymentTerm": { "identifiers": { "com.example.termId": "net-60" } },
  "deliveryAddress": { "line1": "Danska vägen 13", "postalCode": "41274", "cityName": "Göteborg", "countryCode": "SE" },
  "supplierInstruction": { "identifiers": { "com.example.instructionId": "standard" } }
}]
```

Response `200`: the rule with `"status": "Active"`, `"priority": "20"`, an empty `product` condition and each reference embedded.

An `Inactive` rule is not consulted. `DELETE /v1/order-rules/{id}` removes a rule: `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, and a `GET` of it then answers `200` `null`.

Refusals, each a `400` with the text in `details` unless said:

| Request | `details` |
|---|---|
| A `priority` another rule holds | `Priority 20 is taken by another order rule.` |
| `"priority": 0` | `Priority 0 is not a whole number from 1 to 999999999.` |
| A payment term that does not exist, or one sent inline with a name | `The payment term was not found; pass a reference to an existing one, e.g. { "identifiers": { "key": "…" } }.` |
| A seller or buyer that does not exist | `400` `failed indexing`, `Found no matching 'agent' using this index. Check identifiers.` |
| `supplierInstruction` on a rule with a product condition | `A rule with a product condition does not set the supplier instruction.` |
| A supplier instruction that does not exist | `The supplier instruction was not found; pass a reference to an existing one, e.g. { "identifiers": { "key": "…" } }.` |
| A `status` outside its two values | `400` `failed coercion` |

### Supplier Instructions

"Instructions a customer gives its suppliers: requirements on packaging, labelling, delivery and invoicing, as free text with an optional link to a document. A trade relationship can name one as the default for its purchase orders."

| Member | Type | Description |
|---|---|---|
| `name` | string | "The name of the supplier instruction" |
| `instructions` | string | "The instructions to the supplier, as free text" |
| `link` | text | "A link to a document with more detailed instructions" |
| `active` | boolean | "Whether the instruction is in use. Defaults to true on creation; set it to false to retire the instruction without deleting it. An inactive instruction is not offered on supplier cards and cannot be the default for new suppliers." |
| `issuer` | agent | "The organization that issues the instruction." For a key bound to a company it defaults to the company; a key without an organization names the issuer in the body |
| `isDefaultForNewSuppliers` | boolean | "Whether this instruction is pre-selected on supplier relationships created in the back office. At most one instruction carries it: setting it on one clears it on the others. Only an active instruction can carry it." |

```json
POST /v1/supplier-instructions
[{ "identifiers": { "com.example.instructionId": "standard" }, "name": "Standard delivery instruction",
   "instructions": "Mark every parcel with our order number. Deliveries on weekdays 07-15.",
   "link": "https://example.com/supplier-manual.pdf" }]
```

Response `200`, for a key bound to the company:

```json
[{ "@type": "supplier instruction", "identifiers": { …, "com.example.instructionId": "standard" },
   "name": "Standard delivery instruction",
   "instructions": "Mark every parcel with our order number. Deliveries on weekdays 07-15.",
   "link": "https://example.com/supplier-manual.pdf",
   "active": true, "issuer": { "@type": "company", "identifiers": { … } }, "isDefaultForNewSuppliers": false }]
```

A trade relationship names its default in `defaultSupplierInstruction`: "The supplier instruction pre-selected on new purchase orders in the trade relationship". It is set by reference when the relationship is made or later, `null` clears it, and it is read with `~with(defaultSupplierInstruction)`:

```json
PATCH /v1/trade-relationships/com.example.relId=STORE-1-SUPPLIER
{ "defaultSupplierInstruction": { "identifiers": { "com.example.instructionId": "standard" } } }
```

An order created afterwards for the two parties reads the instruction in `supplierInstruction`, as the example above shows. The member is read-only on the order: a `PATCH` of it answers `200` and changes nothing, and a later change of the relationship's default leaves the order as it is.

- **Inactivating the instruction that carries `isDefaultForNewSuppliers` clears the mark.**
- **`DELETE` retires an instruction and does not remove it.** `DELETE /v1/supplier-instructions/{id}` answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`; the instruction still reads afterwards, with `"active": false`, and a relationship that names it keeps naming it. A second `DELETE` answers the same.

| Request | Answer |
|---|---|
| A key without an organization, and no `issuer` in the body | `400` `A supplier instruction needs an issuer: name one in "issuer", or call with a credential bound to an organization.` |
| `PATCH {"issuer": null}` | `400` `A supplier instruction needs an issuer.` |
| `"isDefaultForNewSuppliers": true` on an inactive instruction | `400` `An inactive supplier instruction cannot be the default for new suppliers.` |
| `active` as text | `400` `failed coercion`, path `/active` |

---

## Purchasing Fields on Trade Orders

A trade order carries a set of purchasing members. All are non-essential — fetch them with `~with(...)` — and the writable ones can be set on create and via `PATCH`, before and after approval:

| Field | Type | Description |
|---|---|---|
| `supplierConfirmed` | boolean | The supplier has confirmed the order. A flag for people; it changes nothing about receiving through the API |
| `receiverNotes` | string | Notes for whoever receives the goods |
| `requestedArrivalTime` | date-time | When the goods are wanted. Filterable: `~where(requestedArrivalTime<…)` |
| `confirmedArrivalTime`, `expectedDepartureTime`, `expectedArrivalTime` | date-time | The arrival date the supplier commits to, when the goods are planned to leave the supplier, and when they are expected to arrive. All four dates are on the order and on each row, and filter and sort alike: see [Working with Orders → The Four Dates](orders.md#the-four-dates) |
| `paymentTerm`, `deliveryTerm` | term reference | The order's terms, also on each row. Taken from the trade relationship or an order rule |
| `supplierContactPerson`, `customerContactPerson` | person reference | The two contact persons for the order |
| `carrier` | agent reference | The freight carrier that is to ship the order |
| `projectReference` | string | The number of one of the trade relationship's project references: see [Project References on a Purchase Order](#project-references-on-a-purchase-order) |
| `exchangeRate`, `fixedExchangeRate` | decimal, boolean | The calling organization's exchange rate for an order in another currency: see [Working with Orders → The Exchange Rate of an Order](orders.md#the-exchange-rate-of-an-order) |
| `suppliersReference`, `customersReference` | string | Each party's reference for the order — `suppliersReference` is where the supplier's order confirmation number goes |
| `suppliersInternalNotes`, `suppliersExternalNotes` | string | The supplier's notes, private and shared |
| `customersInternalNotes`, `customersExternalNotes` | string | The customer's notes, private and shared |
| `underdeliveryPolicy` | `"LeaveOpen"` \| `"Cancel"` | What approving a short delivery does with the remainder. Reads `"LeaveOpen"` when never set |
| `overdeliveryPolicy` | `"Accept"` \| `"Warn"` \| `"Reject"` | What approving a surplus delivery does with it. Reads `"Accept"` when never set; `"Warn"` behaves as `"Accept"` through the API |

Read-only: `deliveryDiscrepancy` (`string[]`, the same values as a delivery's `discrepancy`; filterable), `deliveries` and `returns` (the documents raised against the order), and `supplierInstruction` (the [supplier instruction](#supplier-instructions) the order took when it was created, on the order and on each of its rows; `~with(supplierInstruction)`). Also read-only: `costs`, `totalFreightAmount` and `totalDutyAmount` (the freight and duty entered with the order's cost actions: see [Working with Orders → Freight and Duty](orders.md#freight-and-duty)) and the sums `totalAmountExclVat`, `totalDiscountAmountInclVat`, `totalDiscountAmountExclVat`, `totalSurchargeAmountInclVat` and `totalSurchargeAmountExclVat`. An unknown policy value is a coercion `400`. The trade relationship between supplier and customer carries defaults for the two policies (`underdeliveryPolicy` and `overdeliveryPolicy` on `/v1/trade-relationships`), a new order takes them, and each row has its own; an order whose relationship names none reads `LeaveOpen` / `Accept`. See [What a Fresh Order Reads](#what-a-fresh-order-reads).

**On a row.** Beside the dates, the policies and the terms, a row carries four notes of its own (`suppliersInternalNotes`, `suppliersExternalNotes`, `customersInternalNotes`, `customersExternalNotes`) and `manufacturer`, all written at `/v1/trade-order-items/{line}`: see [Working with Orders → Order Item Fields (Writable)](orders.md#order-item-fields-writable).

**Manufacturers.** The trade relationship does carry `supplierIsManufacturer` (`boolean`, non-essential — `~with(supplierIsManufacturer)`): "Indicates if the supplier manufactures for the customer, e.g. a factory that a supplier uses. Such a supplier is listed among the customer's manufacturers (Fabriker), and changes to the link are logged in the activity history of both." `PATCH /v1/trade-relationships/{key} { "supplierIsManufacturer": true }` → `200`, and the flag reads `true`. Which factory a supplier makes a given product at is `primarySupplier` on the product's assortment context owned by that supplier: there it is the supplier the owner buys the product from, and when the owner is one of your suppliers it is the factory, proposed as the manufacturer on new purchase order rows to that supplier. Writing it on a supplier-owned context is how an integration sets a supplier's factory for a product; the factory must be a supplier of that supplier (`supplierIsManufacturer`) and among your manufacturer relationships. It is not in the context's default projection — `~with(assortmentContexts~with(primarySupplier))`. The order row's manufacturer is `manufacturer` on the row: "The manufacturer that the supplier is to use for the row. A new row takes the primary supplier of its product in the seller's assortment, if it has one." See [Assortments](assortments.md).

The full order field reference is in [Working with Orders → Field Reference](orders.md#field-reference).

---

## Endpoint Matrix

### Purchase Orders

| Operation | Method | Endpoint | Use Case |
|---|---|---|---|
| Create purchase order | POST | `/v1/trade-orders` | Store as `customer`, `unitAmountExclVat` and your own `identifiers` on each line |
| Get by your PO number | GET | `/v1/trade-orders/customersId={no}` | Issued from `incomingTradeOrderSerial` |
| Open purchase orders | GET | `/v1/trade-orders~where(status=~Committed)` | `=~`, not `=` — catches partly received orders |
| Change a line's price | PATCH | `/v1/trade-order-items/{id}` | While `New` only; a silent `200` afterwards. A quantity is not changed: remove the line and add another |
| Add a line | POST | `/v1/trade-orders/{id}/items` | While the order is unapproved; `409` afterwards |
| Remove a line | DELETE | `/v1/trade-orders/{id}/items/{line}` | While the line is `New`; `409` afterwards |
| Set purchasing members | PATCH | `/v1/trade-orders/{id}` | References, notes, policies, the four dates — at any time |
| Set a row's dates, policies, terms, notes, manufacturer | PATCH | `/v1/trade-order-items/{id}` | At any time |
| Enter freight and duty | PATCH | `/v1/trade-orders/{id}` | `{"actions": {"addManualFreight": {…}}}`, `addManualDuty`, `removeManualCost` |
| E-mail the order to the supplier | PATCH | `/v1/trade-orders/{id}/actions` | `sendDocumentEmail` with a template |
| Approve | PATCH | `/v1/trade-orders/{id}/actions` | `tryApprove` — moves no stock |
| Receive everything, no document | PATCH | `/v1/trade-orders/{id}/actions` | `tryFulfill` |
| Cancel | PATCH | `/v1/trade-orders/{id}/actions` | `tryCancel` — only when nothing has been received; `400` on any order that is not wholly `Committed` |
| Close the rest of a partly received order | PATCH | `/v1/trade-orders/{id}/actions` | `cancelRemainder`; `400` when nothing is outstanding |
| Close a partly received order | PATCH + POST | `underdeliveryPolicy: "Cancel"`, then an uncounted delivery approved | The remainder is cancelled |
| Place orders from proposals | POST | `/v1/order-proposals/placeOrders` | One order for each store and supplier; see [Replenishment](replenishment.md#placing-the-orders) |

### Order Rules and Supplier Instructions

| Operation | Method | Endpoint | Use Case |
|---|---|---|---|
| List order rules | GET | `/v1/order-rules` | `~with(organisation,supplierInstruction)` for the two members a plain read leaves out |
| Create an order rule | POST | `/v1/order-rules` | Values by reference to records that exist |
| Switch a rule off | PATCH | `/v1/order-rules/{id}` | `{"status": "Inactive"}` |
| Delete an order rule | DELETE | `/v1/order-rules/{id}` | Removed |
| List supplier instructions | GET | `/v1/supplier-instructions` | |
| Create a supplier instruction | POST | `/v1/supplier-instructions` | |
| Retire a supplier instruction | DELETE | `/v1/supplier-instructions/{id}` | Reads `"active": false` afterwards; not removed |
| Set a relationship's default | PATCH | `/v1/trade-relationships/{id}` | `defaultSupplierInstruction`, a reference; `null` clears it |
| Read an order's instruction | GET | `/v1/trade-orders/{id}~just(supplierInstruction)` | Read-only |

### Deliveries

| Operation | Method | Endpoint | Use Case |
|---|---|---|---|
| List deliveries | GET | `/v1/deliveries~take(50)` | Browse |
| Get delivery | GET | `/v1/deliveries/{id}` | Single document |
| Get by supplier's number | GET | `/v1/deliveries/sendersId={no}` | Match a delivery note |
| Create delivery | POST | `/v1/deliveries` | From `order`, `orderItems`, or bare — the bare shape with `orderItem` lines and `actions` is a receipt in one request |
| Edit the header | PATCH | `/v1/deliveries/{id}` | `sendersId`, `receiversId`, `carrier`, `destinationAddress`, estimated times — at any time |
| Get items | GET | `/v1/deliveries/{id}/items` | Lines |
| Add item | POST | `/v1/deliveries/{id}/items` | While `New` |
| Remove item | DELETE | `/v1/deliveries/{id}/items/{key}` | While `New` |
| Count a line | PATCH | `/v1/delivery-items/{key}` | `quantity`, while `New` |
| Delivery actions | PATCH | `/v1/deliveries/{id}/actions` | `approve`, `registerArrival`, `registerDeparture` |
| Find deliveries | POST | `/v1/deliveries/find` | `sender`, `receiver`, `order`, `modifiedTag` |
| Time window | GET | `/v1/deliveries/after/{ts}`, `/before/{ts}` | Incremental reads |
| Delete delivery | DELETE | `/v1/deliveries/{id}` | Not supported — `200` with `deletedCount: 0`. Empty a `New` delivery instead |

### Returns

| Operation | Method | Endpoint | Use Case |
|---|---|---|---|
| List returns | GET | `/v1/returns~take(50)` | Browse |
| Get return | GET | `/v1/returns/{id}` | Single document |
| Create return | POST | `/v1/returns` | From `delivery`, `deliveryItems`, `order`, `orderItems`, or bare |
| Get items | GET | `/v1/returns/{id}/items` | Lines |
| Edit a line | PATCH | `/v1/return-items/{key}` | `quantity`, `reason`, while `New` |
| Return actions | PATCH | `/v1/returns/{id}/actions` | `commit`, `fulfill`, `execute`, `cancel` |

---

## Related Guides

- [Orders](orders.md) — the trade order itself, the purchasing fields, and the record-level return actions
- [Replenishment and Order Proposals](replenishment.md) — replenishment rules, the order proposals computed from them, and the purchase orders placed from a buyer's decisions
- [Calendars and Supply Routes](calendars-and-supply-routes.md) — time zones, calendars, and the schedule of a supply route
- [Stock](stock.md) — where the received units land, and stock levels
- [Assortments](assortments.md) — suppliers as assortment owners, the supplier's article number and `primarySupplier` on an assortment context
- [Trade Records](../trade-records.md) — the ledger's log of each move a delivery or return caused on the order; one record per `approve`, and the records do not name the delivery
- [Configuration Examples → Order Numbering Serials](../../guide/examples/configuration.md#order-numbering-serials-v1configroot-order) — the serials that number purchase orders, goods receipts and returns
- [Credentials → Scopes](../credentials.md#scope-names)
- [Common Gotchas 52–55](../common-gotchas.md#52-a-second-open-delivery-on-an-order-row-is-refused) — the four purchasing pitfalls
