# Working with Purchasing: Purchase Orders, Deliveries and Returns

This guide covers the buying side of a trade order end to end: placing a **purchase order** with a supplier, booking the goods that arrive with `/v1/deliveries`, and sending goods back with `/v1/returns`. The two documents are records in their own right — they carry the supplier's paperwork numbers, they can be counted and corrected before they are posted, and posting them is what moves stock.

---

## Table of Contents

1. [Overview](#overview)
2. [Glossary](#glossary)
3. [Scopes](#scopes)
4. [Purchase Orders](#purchase-orders)
5. [The Recipe: Receive a Purchase Order](#the-recipe-receive-a-purchase-order)
6. [Deliveries](#deliveries)
7. [Returns](#returns)
8. [Store Transfers](#store-transfers)
9. [Order Rules and Supplier Instructions](#order-rules-and-supplier-instructions)
10. [Purchasing Fields on Trade Orders](#purchasing-fields-on-trade-orders)
11. [Endpoint Matrix](#endpoint-matrix)
12. [Related Guides](#related-guides)

---

## Overview

A [purchase order](#purchase-orders) says what you asked a supplier for. A **delivery** says what arrived, line by line, against that order — and, once approved, puts those units into the receiving store's stock and marks the order lines fulfilled. A **return** says what went back to the supplier, with a reason per line, and moves the units out again when it is executed.

**Key characteristics:**

- A purchase order is an ordinary trade order with the supplier as `supplier` and your **store** as `customer`; there is no separate resource for it
- A new order takes values from the [order rules](#order-rules) that match its seller and buyer, and a supplier instruction from its trade relationship; see [What a New Purchase Order Takes, and from Where](#what-a-new-purchase-order-takes-and-from-where)
- An order placed from order proposals with `POST /v1/order-proposals/placeOrders` is an ordinary purchase order too, in status `["New"]`; see [Replenishment and Order Proposals](replenishment.md#placing-the-orders)
- A delivery is created *from* an order (or from selected order lines), from whole orders added to it (`receiver` with `actions.addItemsFromOrder`), or bare with an explicit `sender` and `receiver`
- Every delivery line carries `expectedQuantity` (ordered) and `quantity` (received); the difference is summarised as a `discrepancy`
- Nothing moves until the delivery is approved; until then lines can be counted, added and removed, and the delivery can be deleted
- Goods moving between two stores of one organization are a [store transfer](#store-transfers): an order, a pick, a delivery that sends and a receipt at the other store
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

<a id="terminology"></a>
## Glossary

The back office and the API name the same three things differently:

| In the back office | In the API |
|---|---|
| Supplier order | A trade order (`/v1/trade-orders`) where your store is the `customer` |
| Supplier delivery (goods receipt) | A delivery (`/v1/deliveries`) where your store is the `receiver` |
| Supplier return | A return (`/v1/returns`) where your store is the `returner` |

There is no separate supplier order resource: a supplier order is the same trade order, seen from the buying side.

---

## Scopes

| Scope | What it opens |
|---|---|
| `deliveries:read` | Read `/v1/deliveries` and `/v1/delivery-items`. |
| `deliveries:write` | The same, plus create, edit and the `actions` member on a delivery: approving, stamping arrival and departure, adding whole orders, entering freight and duty and e-mailing the delivery. It also deletes a `New` delivery and writes the purchase price on a line. |
| `returns:read` | Read `/v1/returns` and `/v1/return-items`. |
| `returns:write` | The same, plus create, edit and the `actions` member on a return, e-mailing the return included. |

A delivery's freight and duty are read through the delivery (`costs`, `/v1/deliveries/{id}/costs`) under either delivery scope.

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
| `orders.sales:read` alone | The same read → `200` with **`deliveries: []`**; `deliveryDiscrepancy` reads normally. Add `deliveries:read` and the same read lists the delivery, as under `orders.sales:write`. |

**Grant a receiving integration** `deliveries:write`, `orders.sales:read`, `suppliers:read`, `products:read` and `geo:read` when it books deliveries against orders that already exist, and `orders.sales:write` in place of `orders.sales:read` when it also creates or approves the purchase orders. Add `stock:read` when it verifies stock levels, `returns:write` for supplier returns, and `config` when it sets up the numbering serials (`/v1/serials`, `/v1/config/root-order`). `supply-chains:read` fills the agent members as well as `suppliers:read` does.

Four consequences worth knowing before you size a key:

- **The delivery needs an order scope to see its order.** `orders.sales:read` is enough: it fills `orders` on a delivery and lets a create find the order it names. Without `orders.sales:read` or `orders.sales:write`, `orders` reads `[]` and the create is the `400` above. The same holds for `addItemsFromOrder`, which answers that `400` for an order the key cannot see, and for `awaitingCustomerOrders`, which reads `[]` without an order scope while `awaitedProducts` still reads (see [The Customer Orders That Wait for a Delivery](#the-customer-orders-that-wait-for-a-delivery)).
- **The purchase price on a line needs a key bound to the buying organization.** `deliveries:write` is the scope; a key bound to no organization answers `400`. See [The Purchase Price on a Delivery Line](#the-purchase-price-on-a-delivery-line).
- **The link is one-directional per scope.** `orders` on a delivery takes an order scope next to the delivery scope. `deliveries` on an order takes `deliveries:read` next to the order scope.
- **A read-only key reads the link from both sides.** Under `orders.sales:read` with `deliveries:read` an order lists its `deliveries` and a delivery its `orders`. `deliveryDiscrepancy`, `underdeliveryPolicy`, `overdeliveryPolicy`, `supplierConfirmed` and `returns` are in the order's `~withAll` under `orders.sales:read` as under `orders.sales:write`.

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

**Where a line's VAT rate comes from.** A purchase order line takes its rate when the order is created: the rate of the product's VAT class in the VAT area of the supplier's country, read from the supplier's `main` address. When the supplier has no address, or its country belongs to no VAT area, the line takes the rate of the country of the order's delivery address. An order has a delivery address when its body gives `deliveryAddresses`, or when its `customer` is a company, a person or a store without a stock root and has a `main` address, which the order copies. A store with a stock root gives the order no delivery address, whatever its own address. Where neither gives a rate the line reads `"vatPercentage": "0"`, and `tryApprove` answers `400` `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.` The rate is not taken again: an address written on the supplier afterwards, or `changeDeliveryAddress` on the order, leaves the line at `"0"` and the approval refused. Make a new order. So give the supplier an address with a `countryCode`.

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

Response `200`, and the amounts read back, at the 25 % of the supplier's country:

| | `unitAmountExclVat` | `unitAmountInclVat` | `totalAmount` |
|---|---|---|---|
| WIDGET × 10 | `"40"` | `"50"` | `"500"` |
| GADGET × 5 | `"120.5"` | `"150.626"` | `"753.13"` |
| order | | | `"1253.13"` |

The order's `totalAmountExclVat` reads `"1002.5"`.

- **A line without a price is still accepted.** With no `unitAmountExclVat` and no price configured for the product, the line reads `unitAmountInclVat: "0"` and `totalAmount: "0"`; the order can still be approved and received.
- **Agree price and quantity before `tryApprove`.** While the order is `New`, `PATCH /v1/trade-order-items/com.example.itemId=PO-1-1 { "unitAmountExclVat": "35.00" }` → `200`, line total `"437.5"`, order total `"1190.63"` (`totalAmountExclVat` `"952.5"`). After approval the same `PATCH` answers `200` and changes nothing (read back: still `"40"`). A `quantity` `PATCH` answers `200` and changes nothing at any status — `200`, still `"10"`: to change a quantity while the order is unapproved, remove the line and add another. This is the ordinary silent write of a read-only member; the `200` is not evidence that it landed.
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

**The purchasing setting `exportOnApproval`** sits beside the serials: "Whether approving a supplier order or a supplier return in the back office opens its export dialog. True when not set. The back office reads it at the buyer of the order." It governs the back office only; an approval through the API opens no dialog. The setting is kept for each organization node. `/v1/config/order` reads and writes it at the caller's organization, the node the key or token is bound to and the root for a caller bound to none: a read answers the node's own value, else the nearest ancestor's, else `true`; a write is stored at that node; `null` removes the node's own value. `/v1/config/root-order` reads and writes the root's value, whoever calls. Both are under `config`.

```json
PATCH /v1/config/order                    (a key bound to a store)
{ "exportOnApproval": false }

{ "@type": "order config", "exportOnApproval": false }
```

Another store still reads `true`, and so does `GET /v1/config/root-order~just(exportOnApproval)`. The requests are in [Configuration Examples → Purchasing settings](../../guide/examples/configuration.md#purchasing-settings-v1configorder).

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

The finder answers under `orders.sales:read`. Its filters by an agent need a scope that reaches agents beside it (`suppliers:read`, `customers:read` or `supply-chains:read`): under `orders.sales:read` alone `{ "supplier": {…} }` answers `200` with no results. `keywords` finds an order by the value of an identifier of the order, by the name of an agent on it and by the name of a product on its lines.

The finder returns `{ "modifiedTag": …, "results": […] }`; pass the tag back to get the orders whose tag has moved since: a new order, an order that got a line, an order that was approved. When none has, `results` is empty and the answer has no `modifiedTag`. A trade order's modify time is moved by a line added, a line's price changed or a line removed, by `tryApprove`, `tryCancel` and `tryFulfill`, by `changeDeliveryAddress` and `changeInvoiceAddress`, and by `createPayment` on a `Committed` order. A write of the order's dates, references, notes or `supplierConfirmed` does not move it, nor does a date or a note written on one of its lines ([Pulling Changes, step 1](../../guide/pulling-changes.md#step-1--pick-the-route-and-its-mode)), so a supplier's confirmation written as dates and a reference is not in a pull by tag or by `/after/`. Read the open orders in full at an interval for those members ([gotcha 128](../common-gotchas.md#128-a-write-of-an-orders-dates-or-references-alone-does-not-move-it-in-after)). See [gotcha 55](../common-gotchas.md#55-status-on-a-trade-order-compares-the-whole-array-use--for-still-open).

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

Result: order `status: ["Cancelled", "Fulfilled"]`, the first line's `statusDetails` `[{ "quantity": "2", "status": "Cancelled" }, { "quantity": "8", "status": "Fulfilled" }]`, the untouched second line `Cancelled`, store stock still 8, one new trade record with a `Cancel` action per line, and a further `POST /v1/deliveries` from the order is `400` `"The order has no committed items to deliver."` A repeat call, and a call on a `New` order, answer `400` `Cannot cancel remainder: There are no undelivered committed units to cancel.` and post no record. Money paid towards the cancelled units is credited back on its payments, and the action is refused when that refund has to be made in the POS — the [refund gate](orders.md#cancel-order-trycancel); a purchase order paid through the API is not affected. To cancel the open units of one line only, use [`cancelItems`](orders.md#cancel-items-cancelitems) with the line and a `cancelledQuantity`.

**A cancelled shortfall stays an underdelivery on the order.** After the `cancelRemainder` above, where the approved delivery had a row for the first line only, the order reads:

```json
GET /v1/trade-orders/com.example.orderId=PO-1~just(status,deliveryDiscrepancy)
200
{ "@type": "trade order", "status": ["Cancelled", "Fulfilled"], "deliveryDiscrepancy": ["Underdelivery"] }
```

Each row has one value and the order reads the set of them. Units that an approved delivery expected and that were cancelled instead of received keep the row at `Underdelivery`, or at `ZeroDelivery` when nothing of the row was received. Units cancelled that no approved delivery expected count as not ordered.

| The order, 10 + 5 ordered | `deliveryDiscrepancy` |
|---|---|
| A delivery with a row for the first line only, 8 counted, approved | `["Underdelivery"]` |
| Then `cancelRemainder` | `["Underdelivery"]`, `status` `["Cancelled", "Fulfilled"]` |
| A delivery with a row for each line, 8 and 0 counted, approved | `["Underdelivery", "ZeroDelivery"]` |
| Then `cancelRemainder`, or `cancelItems` for the 2 and the 5 open units | `["Underdelivery", "ZeroDelivery"]`, `status` `["Cancelled", "Fulfilled"]` |
| The first line cut to 8 and the second to 0 with `cancelItems` before any delivery, then a delivery of 8, approved | `["None"]`, `status` `["Cancelled", "Fulfilled"]` |
| Received in full over two deliveries, 8 and then 2 and 5 | `["None"]`, `status` `["Fulfilled"]` |

So `["None"]` on a closed order says that every unit a delivery expected arrived, and a value other than `None` stays after the order is closed. For what was cancelled read `status` and the rows' `statusDetails`. `~where(deliveryDiscrepancy=Underdelivery)` compares the whole list and matches the orders that read `["Underdelivery"]` alone; `deliveryDiscrepancy=~Underdelivery` also matches `["Underdelivery", "ZeroDelivery"]`.

**Approve the open delivery first.** `cancelRemainder` run while a delivery of the order is still `New` makes that delivery's approval answer `409` — `2 row(s) were changed or cancelled on their order. Remove them.` for a delivery of two rows — for the units it has counted too. Approve the delivery, then close the remainder. A delivery caught the other way round is deleted, or its rows are removed: see [Safe Receiving](#safe-receiving).

The underdelivery policy still closes a remainder as a side effect of receiving: with `underdeliveryPolicy: "Cancel"` on the order, approving a short delivery cancels what it did not bring (`"Cancel"` set at order creation gives the same end state on the first short delivery). It cancels the open units of the rows that are on the delivery: a line the delivery has no row for stays `Committed`. The order reads `deliveryDiscrepancy` as after `cancelRemainder`: `["Underdelivery", "ZeroDelivery"]` and `status` `["Cancelled", "Fulfilled"]` for a delivery with a row for each line, 8 of 10 and 0 of 5 counted. Use the policy when the shortfall is known at receipt time; use `cancelRemainder` when the decision comes later. See [gotcha 54](../common-gotchas.md#54-trycancel-on-a-partly-received-order-is-refused-with-400).

### Receive Everything Without a Document: `tryFulfill`

`PATCH /v1/trade-orders/com.example.orderId=PO-1/actions { "tryFulfill": true }` on a `Committed` purchase order → `200`; the order reads `["Fulfilled"]`, `deliveryDiscrepancy: ["None"]`, `deliveries: []`, and the store's stock goes 0 → 10 — the stock level and the `physicalQuantity` at the store's stock root alike, so a stock entry echoing the shelf afterwards writes nothing. A later `POST /v1/deliveries` from it is `400` `"The order has no committed items to deliver."`

It is the shortcut for goods that arrived exactly as ordered and need no paperwork:

| | `tryFulfill` on the order | A delivery |
|---|---|---|
| Quantities | everything ordered, as ordered | what was counted, line by line |
| Document, delivery-note number, goods-receipt number, discrepancy | none | yes |

---

## The Recipe: Receive a Purchase Order

Four requests take a purchase order from created to received, with one count for each line, and three more send something back.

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

The delivery's status becomes `["Delivered"]`; `actualArrivalTime` is stamped when the receiving store is under the root organization (see [Delivery Actions](#delivery-actions)), and for a store outside it the member stays `null` unless `registerArrival` was run. The 8 units land in the receiver's stock and on its stock root's place (`GET /v1/products/com.example.sku=WIDGET~with(stockLevels)` shows `totalQuantity "8"`, `GET /v1/stock-places/{root}~with(entries)` `physicalQuantity "8"`); the order line becomes 8 `Fulfilled` and keeps the remaining 2 `Committed`, because the default `underdeliveryPolicy` is `"LeaveOpen"`. A second `POST /v1/deliveries` from the same order picks up only what is still committed, and is refused while this one is still open (see [Safe Receiving](#safe-receiving)).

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

A return made from a delivery has a line for each line of the delivery, a line that received nothing included. Give every line a `reason`, or remove the lines that are not going back (`DELETE /v1/returns/{id}/items/{key}`, `200` `{"deletedCount": 1, …}`), before `execute`: with a line that has no reason `execute` answers `400` `Every return item must have a reason before the return can be committed.`, and `info.items` names the lines.

An integration that already knows the counted quantities can collapse steps 2–4 into [one request](#a-receipt-in-one-request).

---

## Deliveries

### Creating a Delivery

Bodies are arrays, as on every collection, and `identifiers` takes your own namespace as usual. There are four shapes.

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

A bare line may carry its purchase price: `"unitAmountExclVat": "12"` on the line above makes it read `"12"` without and `"15"` with 25 % VAT, and the delivery `totalAmount "75"`, `totalAmountExclVat "60"`.

**From whole orders** — `receiver` with `actions.addItemsFromOrder`, and no `order`, `orderItems` or `items`. The delivery takes its sender and currency from the orders, and every order is checked against them:

```bash
POST /v1/deliveries
[{ "identifiers": { "com.example.deliveryId": "GR-7" },
   "receiver": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
   "actions": { "addItemsFromOrder": [
     { "order": { "identifiers": { "com.example.orderId": "PO-4" } } },
     { "order": { "identifiers": { "com.example.orderId": "PO-5" } } } ] } }]
```

See [One Delivery for Several Orders](#one-delivery-for-several-orders).

`actions` in a create body may also enter freight and duty (`addManualFreight`, `addManualDuty`): see [Freight and Duty on a Delivery](#freight-and-duty-on-a-delivery).

`order`, `orderItems`, `sender`, `receiver` and `currency` are **create-only inputs**: they shape the document and are never echoed back. What you read afterwards is the resolved `sender`/`receiver`/`currency` and the `orders` backlink.

**Extra items on the order shapes.** `items` may be mixed into either order-based shape. An item is one of:

| Item form | Meaning |
|---|---|
| `{ "orderItem": { "identifiers": {...} } }` | A line delivering against that order line — `expectedQuantity` is its committed quantity, `quantity` starts at `0`. A second line for an order line the delivery already has a line for expects what the other lines leave: see [Several Rows for One Order Row](#several-rows-for-one-order-row) |
| `{ "product": { "identifiers": {...} }, "quantity": "n" }` | An unreferenced line — nothing was ordered, so `expectedQuantity` is `0` and the line reads `discrepancy: ["Overdelivery"]` |

Extra `items` are for lines the shape did **not** bring in: unreferenced products, or lines of another order. A line in `items` that names an order line the `order` / `orderItems` shape already brought in is a second line for that order line, and the two share the order line's units — `{ "order": PO-1, "items": [{ "orderItem": <WIDGET line>, "quantity": "8" }] }` produces two WIDGET lines, one `8` of 8 and one `0` of 2 ([Several Rows for One Order Row](#several-rows-for-one-order-row)). To create a delivery with the counts already filled in, use the bare shape ([A Receipt in One Request](#a-receipt-in-one-request)).

**Create errors** — all `400` with `error: "The request was invalid and could not be processed."` and these `details`:

| Request | `details` |
|---|---|
| `order` with no committed lines (new, cancelled or fully received) | `The order has no committed items to deliver.` (`info.invalidItem` names the order) |
| `order` that matches nothing | `Invalid trade order match. Must match exactly one existing trade order.` |
| `orderItems` naming a line that is not committed | `Could not create delivery from order items: The source item has no product instance in an eligible status.` |
| `orderItems` naming lines of orders in two currencies | `Could not create delivery from order items: The document's currency does not match the item's currency.` |
| `orderItems: []` | `orderItems must contain at least one trade order item.` |
| Bare, no `items` | `A delivery must have at least one item, or be created from an order.` |
| Bare, no `receiver` (same pattern for `sender`) | `A receiver is required.` |
| A line with neither `product` nor `orderItem` | `A delivery item must reference a product or an order item.` |
| A negative `quantity` | rejected |
| Bare, a party with several stock roots | `Could not add delivery item: <name> has several stock roots; a trade needs exactly one.` — the goods need one place to land on |

**One open delivery per order row.** `POST /v1/deliveries` with `order` or `orderItems`, and `POST /v1/deliveries/{key}/items` with `orderItem`, do not take an order row that already sits on another delivery that is not yet approved (a second row on the same delivery is a split: see [Several Rows for One Order Row](#several-rows-for-one-order-row)). The request fails with a server error and nothing is stored: no delivery is made, and no row is added. `details` names the row and the delivery that holds it: `Order row Widget is already on open delivery <delivery>.` Do not retry the request: it fails the same way while the first delivery is open.

With `order`, the whole request fails if **any** committed row of the order is on an open delivery — pick the free rows with `orderItems` instead: with WIDGET on open `GR-1`, `{ "order": PO-1 }` fails and `{ "orderItems": [the GADGET line] }` is `200`. Once the first delivery is approved, the remainder of a partly received row goes on a new delivery, expecting ordered − delivered. Rows cannot be added to a delivery once any of its rows is approved — `409` `Items can only be added while the delivery is New.`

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

`sender`, `receiver` and `currency` are required here even though every line names an order — only the `order` / `orderItems` shapes derive them. The [recipe](#the-recipe-receive-a-purchase-order) stays the one for counting inside CommerceOS, or step by step.

### Safe Receiving

**Always send your own identifier.** A `POST` of a list is an upsert ([one object or a list](../overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates)). A retry with the same identifier is harmless **for the `order` and `orderItems` shapes**, which carry no lines of their own: the replay resolves to the existing delivery and applies the body to it. A body with inline `items` is different — the lines carry no identifier of their own, so every replay adds them again while the delivery is `New`, and is refused once it is `Delivered`. Give each inline line an `identifiers` of its own and the replay changes nothing: the delivery keeps its lines as they were. Without an identifier, every retry is a new document:

| Request | Deliveries afterwards |
|---|---|
| `POST [{ "identifiers": { "com.example.deliveryId": "GR-1" }, "order": {…PO-1…} }]` twice | one — the second `POST` is an update of `GR-1` and adds no lines |
| `POST [{ "identifiers": { "com.example.deliveryId": "GR-1" }, "sender", "receiver", "currency", "items": [{ "orderItem": …, "quantity": "8" }] }]` twice while `GR-1` is `New` | one — with the line **a second time**: `200`, the same delivery, two lines of 8 |
| the one-request receipt, same body with `"actions": { "approve": true }`, twice | one, `Delivered` — the replay is `409` `Items can only be added while the delivery is New.` and changes nothing; the `approve` in the body is a no-op on a `Delivered` delivery |
| `POST [{ "order": {…PO-1…} }]` once more, without identifiers, while `GR-1` is `New` | still one — the request fails and nothing is stored |

After a timeout on a body with inline `items`, read the delivery before you resend:

```bash
GET /v1/deliveries/com.example.deliveryId=GR-1~with(items)
```

Compare `status` and the number of lines with what you sent, and resend only what is missing.

A delivery created without an identifier of your own cannot be retried safely, and the duplicate it leaves behind is exactly the situation the warning below is about.

> **One `New` delivery per order line — the API enforces it.** A second delivery that names an order row already on an open delivery is not made: the request fails and nothing is stored (see [Creating a Delivery](#creating-a-delivery)), so two open deliveries do not expect the same units. Approve a delivery before creating the next one from the same order; the next one then expects only what is still open. A `POST [{ "order": {…PO-1…} }]` without an identifier of your own fails for the same reason while `GR-1` is open, and creates no duplicate.
>
> If a delivery was created by mistake, delete it while it is `New` — `DELETE /v1/deliveries/{id}` answers `deletedCount: 1` (see [What Can Be Changed, and When](#what-can-be-changed-and-when)) — and the rows are free for the next one. Removing its lines frees them too. See [gotcha 52](../common-gotchas.md#52-a-second-open-delivery-on-an-order-row-is-refused).

**Count first. `approve` is final for the document, whatever the counts are.**

- A delivery with one line counted (WIDGET 10 of 10) and one left at `0` (GADGET 0 of 5): `approve` → delivery `["Delivered"]`, `discrepancy: ["ZeroDelivery"]`; the GADGET line reads `quantity "0"`, `status: ["Delivered"]`, `discrepancy: ["ZeroDelivery"]`; the order keeps GADGET `Committed` (`["Committed", "Fulfilled"]`, `deliveryDiscrepancy: ["ZeroDelivery"]`). A second delivery picks GADGET up.
- A delivery where **nothing** was counted: `approve` → `200`, delivery `["Delivered"]` / `["ZeroDelivery"]`, order unchanged (`["Committed"]`), stock unchanged. The same happens when `"actions": { "approve": true }` is sent in a create body that has `order` / `orderItems` and no counted lines. The document is spent: its lines can no longer be edited (`409`) and it cannot be deleted — the `DELETE` answers `409` `Approved deliveries cannot be removed.`
- Under `underdeliveryPolicy: "Cancel"` an uncounted approval cancels everything it expected. That is the mechanism [closing a remainder](#cancelling-and-closing-the-rest-of-a-partly-received-order) uses on purpose; by accident it cancels the order's open lines. See [gotcha 53](../common-gotchas.md#53-approve-on-an-uncounted-delivery-posts-nothing-and-spends-the-document).

**Cancelling an order does not void its open deliveries.** An order approved, a delivery created from it and counted (10), the order then cancelled with `tryCancel` (`["Cancelled"]`): the delivery still reads `["New"]`. Approving it is refused, and nothing moves:

```json
PATCH /v1/deliveries/com.example.deliveryId=GR-1/actions
{ "approve": true }

409
{ "@type": "state conflict", "error": "The request conflicts with the current state of the resource.",
  "details": "1 row(s) were changed or cancelled on their order. Remove them." }
```

The number counts the delivery's rows, not units, and the answer names no row. Delete any `New` delivery of an order you cancel (`DELETE /v1/deliveries/{id}`), or remove its rows. Goods that did arrive are received as rows without an order row: remove the refused rows, add `POST /v1/deliveries/{id}/items [{ "product": {…}, "quantity": "10" }]`, and `approve` answers `200` and puts the units into the store's stock. The other refusals of an approval are in [Delivery Actions](#delivery-actions).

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
| `approvalTime` | date-time | Read-only. "When the delivery was approved: the time its last item was approved; empty while an item is still New" |
| `isArrivalRegistered` | boolean | Read-only. "Whether the arrival of the delivery is registered and one of its items is not yet approved". `true` after `registerArrival` while the delivery is `New`, `false` again once it is approved. |
| `isPicked` | boolean | Read-only. "Whether the delivery waits to be sent and the picking of its units is completed". For the delivery that sends a [store transfer](#store-transfers). |
| `totalAmount`, `totalAmountExclVat` | decimal | Read-only. "The total amount of the delivery including VAT" and "The total amount of the delivery without VAT": the sum of the lines as counted, `"0"` while nothing is counted. |
| `costs` | manual cost[] | Read-only. "The freight and duty costs entered on the delivery. They are entered and removed through its actions." See [Freight and Duty on a Delivery](#freight-and-duty-on-a-delivery). |
| `totalFreightAmount`, `totalDutyAmount` | decimal | Read-only. "The sum of the freight costs spread over the rows of the delivery, without VAT", and the same for duty. |
| `awaitingCustomerOrders`, `awaitedProducts` | trade order[], awaited product[] | Read-only. See [The Customer Orders That Wait for a Delivery](#the-customer-orders-that-wait-for-a-delivery). |

None of these is in a plain `GET`. A delivery that has arrived and is counted but not yet approved:

```json
GET /v1/deliveries/com.example.deliveryId=GR-1~just(status,actualArrivalTime,isArrivalRegistered,approvalTime,totalAmount,totalAmountExclVat)
200
{ "@type": "delivery", "status": ["New"], "actualArrivalTime": "2026-12-21T09:00:00.000Z",
  "isArrivalRegistered": true, "approvalTime": null, "totalAmount": "500", "totalAmountExclVat": "400" }
```

Once approved it reads `"isArrivalRegistered": false` and a time in `approvalTime`.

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
| `package` | product package | The package of the order line the delivery line came from; `null` on the lines of the examples here (see [Purchase Price per Line](#purchase-price-per-line-unitamountexclvat)). |
| `productInstances` | product instance[] | The received serial- or batch-tracked units. See the note below. |
| `unitAmountExclVat` | decimal | "The unit amount of the delivery item without VAT. While nothing is received it reads the amount written on the item, else that of the source order item, else the price list's unit price. It can be written while the item is New, on a delivery bought from outside the caller's organization; null restores the amount of the order." See [The Purchase Price on a Delivery Line](#the-purchase-price-on-a-delivery-line). |
| `unitAmountInclVat` | decimal | Read-only. The unit amount with VAT added. |
| `discountAmountInclVat` | decimal | Read-only. The line's discount, including VAT. |
| `vatPercentage` | decimal | Read-only. The line's VAT percentage. |
| `totalAmount` | decimal | Read-only. `quantity` × the line's unit amount including VAT. The unit amount is the order line's unless one was written on the delivery line. See [What an Overdelivery Is Worth](#what-an-overdelivery-is-worth). |

> **Serial and batch capture at receipt does not work end to end.** A delivery line accepts `productInstances`, but the received units are not counted against the order line. Receive tracked products by `quantity`: a serial- or batch-tracked product is accepted on a plain count and the order line is fulfilled as usual.
>
> What a line does with the units: `PATCH /v1/delivery-items/{key}` with `{ "productInstances": { "replace": [ { "quantity": "4", "batch": {…} }, { "quantity": "6", "batch": {…} } ] } }` sets the line to every unit of the body, so it reads `quantity "10"`, and an empty `replace` empties it to `"0"`. On a line made from an order line of 10 the line then reads `remainingQuantity "10"` and `discrepancy: ["Overdelivery", "Underdelivery"]`; `approve` puts the 4 and the 6 into the receiver's stock, each under its batch, and the order stays `["Committed"]` with `deliveryDiscrepancy: ["Underdelivery"]`. Once the line is `Delivered` a `replace` answers `409` `Product instances can only be changed while the delivery item is New.` See [Product Instances → Replacing a Row's Units](../../guide/examples/product-instances-tracking.md#48-replacing-a-rows-units); the `domain` of a unit takes a write envelope, [Directives in domain](../../guide/examples/product-instances-tracking.md#54-directives-in-domain-and-what-a-member-takes).

#### The Purchase Price on a Delivery Line

A line reads its amounts with `~with(…)` or `~just(…)`; a plain `GET` of a line does not hold them. The receiving organization can correct the purchase price on a line while the line is `New`, with a key bound to the store that receives or to its company:

```json
PATCH /v1/delivery-items/{key}
{ "unitAmountExclVat": "30" }
```

Response `200`, the line. A delivery of an order for 10 at 20 and 5 at 40 without VAT, at 25 % VAT, counted in full with the first line's price corrected to 30, reads:

```json
GET /v1/deliveries/com.example.deliveryId=GR-1/items~just(quantity,unitAmountExclVat,unitAmountInclVat,vatPercentage,totalAmount)
200
[ { "@type": "delivery item", "quantity": "10", "unitAmountExclVat": "30", "unitAmountInclVat": "37.5", "vatPercentage": "25", "totalAmount": "375" },
  { "@type": "delivery item", "quantity": "5", "unitAmountExclVat": "40", "unitAmountInclVat": "50", "vatPercentage": "25", "totalAmount": "250" } ]

GET /v1/deliveries/com.example.deliveryId=GR-1~just(totalAmount,totalAmountExclVat)
200
{ "@type": "delivery", "totalAmount": "625", "totalAmountExclVat": "500" }
```

- **`null` restores the order's amount**, and so does `DELETE /v1/delivery-items/{key}/unitAmountExclVat`: the line reads `"20"` again and the delivery `"500"` and `"400"`. The member is also written with `PUT` at that address.
- **A line of a delivery made without an order takes the amount in the `POST`.** A line of 5 with `"unitAmountExclVat": "12"` reads `"12"` and `"15"`, and the delivery `"75"` and `"60"`.

| Request | Answer |
|---|---|
| A key bound to no organization | `400` `The unit price is set from the perspective of an organization; this credential is bound to none.` |
| A negative amount | `400` `A unit price cannot be negative.` |
| The caller's organization is the seller | `409` `The unit price of this delivery item follows its order.` |
| A line that is approved | `409` `The unit price can only be changed while the delivery item is New.` |
| Under `deliveries:read`, or a write of `unitAmountInclVat`, `totalAmount` or a total of the delivery | `200`, and nothing is stored |

### Status and Discrepancy Values

| Member | Values | Notes |
|---|---|---|
| `status` | `New` \| `Delivered` | On the item and on the document. An array, as on trade orders. A delivery approved through the API is approved whole and reads one status. In the back office its rows can be approved one by one, and until the last one is approved the delivery reads both statuses, `["Delivered", "New"]`: `~where(status=Delivered)` finds the deliveries that are approved whole, `~where(status=~New)` those with a row still to approve. `~where(status=New)` does not find a delivery that reads both. |
| `discrepancy` | `ZeroDelivery` \| `Underdelivery` \| `Overdelivery` \| `None` | On the item and on the document. The document aggregates every non-`None` value its lines carry, so a delivery with one short line and one surplus line reads `["Overdelivery", "Underdelivery"]`. A delivery whose lines were all removed reads `["None"]`. |

### Several Rows for One Order Row

A delivery can hold more than one row for the same order row: two pallets of one product, counted apart. The rows share the order row's units. `expectedQuantity` on a delivery item is "The quantity the item expects of its order item. The items of one order item on a delivery share the order item's quantity."

A second row comes from `POST /v1/deliveries/{id}/items` with an `orderItem` the delivery already has a row for, from `POST /v1/delivery-items` with the `delivery` and that `orderItem`, and from a `POST /v1/deliveries` that names one order row twice: twice in `orderItems`, in two `items`, or in `items` beside the `order` or `orderItems` that brought it in.

```json
# GR-1 has one row for PO-1-1: 0 of 10
POST /v1/deliveries/com.example.deliveryId=GR-1/items
[{ "identifiers": { "com.example.deliveryItemId": "GR-1-B" }, "orderItem": { "identifiers": { "com.example.itemId": "PO-1-1" } } }]
200
[{ "@type": "delivery item", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.deliveryItemId": "GR-1-B" },
   "product": { … "WIDGET" … }, "quantity": "0", "expectedQuantity": "0", "remainingQuantity": "0", "status": ["New"], "discrepancy": ["None"] }]
```

The new row expects the committed units that no other row of the delivery expects: beside a first row of 10 it reads `expectedQuantity "0"`. "An item that expects nothing and received nothing reads None." A write of `quantity` sets the rows apart:

| Request | First row | Second row |
|---|---|---|
| The `POST` above | `0` of `10`, `["ZeroDelivery"]` | `0` of `0`, `["None"]` |
| `PATCH /v1/delivery-items/com.example.deliveryItemId=GR-1-B { "quantity": "6" }` | `0` of `4`, `remainingQuantity "4"` | `6` of `6`, `["None"]` |
| `PATCH /v1/delivery-items/{first row} { "quantity": "4" }` | `4` of `4`, `["None"]` | `6` of `6`, `["None"]` |
| `approve` | `["Delivered"]` | `["Delivered"]` |

After the approval the order row reads 10 `Fulfilled` and the order `deliveryDiscrepancy: ["None"]`.

- **Give the rows identifiers.** A body with inline `items` that carry no identifier of their own, sent twice, counts twice. `{ "order": PO-1, "items": [{ "orderItem": <WIDGET line>, "quantity": "8" }] }` sent a second time adds a fourth row: the delivery then reads `8` of `8`, `8` of `2` with `["Overdelivery"]`, and `0` of `0`, and on an order that accepts overdelivery its approval puts 16 in stock for the 10 ordered. The same body with an `identifiers` on each inline row is sent again without a change
- **Only `quantity` moves units between the rows.** `productInstances` written on a row of a split answers `200` and does not change what the rows expect
- **A product that takes serial numbers or batches is not split.** A second row for an order row of such a product is not made: the request fails, and the delivery stays as it was
- **An order row with nothing committed left takes no row.** `POST /v1/deliveries/{id}/items` with an `orderItem` that is received in full answers `400` `Could not add delivery item from order item: The source item has no product instance in an eligible status.`
- No action of the API splits a row or receives everything at once: the rows are made and counted with the requests above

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
| `DELETE /v1/deliveries/{id}` | `200 { "deletedCount": 1, "info": "Deleted 1 items" }` — the delivery is gone, with its lines | `409` `Approved deliveries cannot be removed.` |
| A line's `unitAmountExclVat` | `200` | `409` `The unit price can only be changed while the delivery item is New.` |
| `addManualFreight`, `addManualDuty` | `200` | `409` `Costs cannot be added to an approved delivery.` |
| `removeManualCost` | `200` | `409` `Costs cannot be removed from an approved delivery.` |
| `addItemsFromOrder` | `200` | `409` `Rows cannot be added to a delivery that has been approved.` |
| `{ "approve": false }` | `200`, nothing happens | the same |
| `registerArrival: "yesterday"` | ordinary coercion `400` (`path: "actions/registerArrival"`, tried `boolean` and `date-time`) | the same |

To spell out:

- **A delivery is deleted while it is `New`.** "A DELETE removes a delivery while it is New." `DELETE /v1/deliveries/{id}`, or `DELETE /v1/trade-orders/{order}/deliveries/{key}` through the order, removes it with its lines, counted or not:

  ```json
  DELETE /v1/deliveries/com.example.deliveryId=GR-1
  200
  { "deletedCount": 1, "info": "Deleted 1 items" }

  GET /v1/deliveries/com.example.deliveryId=GR-1
  200
  null
  ```

  The order reads as before the delivery was made: `status` unchanged, `deliveries: []`, and the next delivery from it expects the full open quantities. Nothing is posted and no stock moves. An approved delivery answers `409` `Approved deliveries cannot be removed.`, and the delivery with which a store receives a [store transfer](#store-transfers) answers `409` `A delivery that receives a sent delivery cannot be removed.`
- **Read `deletedCount`, not the status.** Under `deliveries:read` the `DELETE` answers `200 { "deletedCount": 0, "info": "Nothing happened" }` and the delivery stays, and a `DELETE` of a delivery that is not there answers `200` without a body. See [What a `DELETE` reports](../overview.md#what-a-delete-reports).
- **Emptying a delivery still works.** A `New` delivery whose lines are all removed reads `items: []`, `orders: []` and `discrepancy: ["None"]`, cannot be approved (`400` `"Cannot approve a delivery without items."`), and can be deleted. The order's rows are free for the next delivery.
- **The delivery-note number often arrives after the goods.** `sendersId` can be set after approval, as can the carrier, the addresses and the estimated times.

### Delivery Actions

```bash
PATCH /v1/deliveries/{identifier}/actions
{action: payload}
```

| Action | Payload | Effect | Errors |
|---|---|---|---|
| `approve` | `true` | Posts the received quantities: the units move into the receiver's stock **and onto the receiver's place** (its stock root), and status becomes `["Delivered"]`; a stock count or a stock entry afterwards finds them there, so an echo of the shelf count writes nothing. Unless already registered, stamps `actualArrivalTime` when the receiver is in the organization hierarchy under the root organization, otherwise `actualDepartureTime` when the sender is; neither when no party is. Idempotent once `Delivered`. What happens to a shortfall is the order's `underdeliveryPolicy`: `"Cancel"` auto-cancels the undelivered remainder (the order then reads `["Cancelled", "Fulfilled"]`); `"LeaveOpen"` (default) leaves it `Committed` for a later delivery. | `409` when a line received more than was ordered and the order's `overdeliveryPolicy` is `"Reject"` — nothing moves and status stays `["New"]`. `409` `Only a delivery in status New can be approved.` on a delivery that has rows in both statuses (`["Delivered", "New"]`). `400` on a delivery with no items. |
| `registerArrival` | `true` or an ISO 8601 timestamp | Stamps `actualArrivalTime` (`true` means now). No stock effect. | `400` on an unparsable timestamp |
| `registerDeparture` | `true` or an ISO 8601 timestamp | Stamps `actualDepartureTime`. No stock effect. | `400` on an unparsable timestamp |
| `addItemsFromOrder` | `{ "order": {…} }`, or a list of them | Adds every committed row of the named order. See [One Delivery for Several Orders](#one-delivery-for-several-orders). | Listed there |
| `addManualFreight`, `addManualDuty`, `removeManualCost` | A cost, or a cost reference | Enter and remove freight and duty. See [Freight and Duty on a Delivery](#freight-and-duty-on-a-delivery). | `409` on an approved delivery |
| `sendDocumentEmail` | An e-mail object | E-mails the delivery, rendered with a template. See [E-mailing a Delivery or a Return](#e-mailing-a-delivery-or-a-return). | Listed there |

`actions` may also be sent in the create body; it runs after the lines exist ([A Receipt in One Request](#a-receipt-in-one-request)).

**Each action has an address of its own.** `POST /v1/deliveries/{id}/actions/{name}` takes the action's value as its body: `POST …/actions/approve` with `true`, `POST …/actions/registerDeparture` with `true` or a time, `POST …/actions/addManualDuty` with the cost. It answers `200` with `null` where the `PATCH` answers `{ "@type": "delivery actions" }`; the status of such a call is not the outcome, so read the delivery. The general rule is in [Methods and Actions → Three Ways to Run One](../methods-and-actions.md#three-ways-to-run-one).

**The two time actions.** "Stamps a time on a delivery. It is run by writing `true` to it, for the current time, or the time to stamp." `false` answers `200` and stamps nothing. A second run replaces the time, and both still stamp after the approval. They can stand beside `approve` in one request: `{ "registerDeparture": true, "approve": true }`.

**What an approval refuses.** Before anything is posted, `approve` looks at every unapproved row that came from an order row: "Refused with 409 while a row's order row is on another open delivery, was already received on another delivery, or was changed or cancelled on its order; remove such rows first." The answer is a `409` `state conflict`, nothing is posted, and `details` holds one sentence for each cause, joined by a space:

| Cause | Sentence in `details` |
|---|---|
| The row's order row is on another open delivery | `N row(s) already on open delivery #<number>.` |
| The row's order row was received on another delivery | `N row(s) were already received on another delivery.` |
| The order row was cancelled on its order: `tryCancel`, or `cancelRemainder` while the delivery was open | `N row(s) were changed or cancelled on their order. Remove them.` |

`N` counts rows of the delivery, not units, and no row is named. Remove the rows (`DELETE /v1/deliveries/{id}/items/{key}`) or delete the delivery; the example is in [Safe Receiving](#safe-receiving).

The overdelivery refusal is a `409` whose `@type` is `state conflict` and whose `details` reads, exactly:

```
This delivery overdelivers and the order's overdelivery policy rejects it.
```

With the default `overdeliveryPolicy: "Accept"` the surplus is simply received — 12 counted against 10 ordered puts 12 into stock. Through the API `"Warn"` behaves exactly as `"Accept"` (`200`, `["Delivered"]`, stock 12); it exists for the back office, which warns the person approving. The policies are set on the trade order; see [Purchasing Fields on Trade Orders](#purchasing-fields-on-trade-orders).

**Each `approve` adds exactly one trade record to the order** (a `"Cancel"` policy adds a second one for the cancelled remainder). The records do not name the delivery. See [Trade Records](../trade-records.md).

### Freight and Duty on a Delivery

A delivery takes the three cost actions of an order: `addManualFreight`, `addManualDuty` and `removeManualCost`. Their arguments, the kinds of cost and their refusals are in [Working with Orders → Freight and Duty](orders.md#freight-and-duty); this section says what a delivery adds. The actions run under `deliveries:write` while the delivery is `New`, and the costs read under `deliveries:read`.

```json
PATCH /v1/deliveries/com.example.deliveryId=GR-1/actions
{ "addManualFreight": { "identifiers": { "com.example.costId": "F1" }, "amount": "100", "distribution": "ByQuantity" } }
200
{ "@type": "delivery actions" }

POST /v1/deliveries/com.example.deliveryId=GR-1/actions/addManualDuty
{ "identifiers": { "com.example.costId": "D1" }, "percentage": "5" }
200

GET /v1/deliveries/com.example.deliveryId=GR-1/costs
200
[ { "@type": "fixed manual freight", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.costId": "F1" },
    "affectedItems": [], "amount": "100", "distribution": "ByQuantity" },
  { "@type": "manual duty", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.costId": "D1" },
    "affectedItems": [], "percentage": "5", "distribution": "ByPrice" } ]

GET /v1/deliveries/com.example.deliveryId=GR-1~just(totalFreightAmount,totalDutyAmount,totalAmount,totalAmountExclVat)
200
{ "@type": "delivery", "totalFreightAmount": "100", "totalDutyAmount": "20", "totalAmount": "500", "totalAmountExclVat": "400" }
```

- **The costs are not part of `totalAmount` and `totalAmountExclVat`.** The delivery above is counted to 400 without VAT; the duty of 5 % reads `"20"` beside it.
- **The cost totals follow the count.** Entered with nothing counted they read `"0"`; with one line's count halved, so that the delivery is worth 300, the duty reads `"15"`.
- **A delivery's cost is its own.** The order's `costs` stay empty, and `affectedItems` of a delivery's cost reads `[]`.
- **Read the costs through the delivery.** `/v1/manual-costs` answers `404` under the delivery scopes.
- **The same identifiers a second time** answer `200` and enter nothing. A cost can be entered in the `actions` of the `POST` that creates the delivery.

| Request | Answer |
|---|---|
| `addManualFreight` or `addManualDuty` on an approved delivery | `409` `Costs cannot be added to an approved delivery.` |
| `removeManualCost` on an approved delivery | `409` `Costs cannot be removed from an approved delivery.` |
| Any of the three under `deliveries:read` | `200`, and nothing is entered |

### The Customer Orders That Wait for a Delivery

A delivery to one of your own stores says which customer orders wait for its goods. Both members are read-only, computed when read, and absent from a plain `GET`: ask for them on one delivery, not on a list.

| Member | Type | What it is |
|---|---|---|
| `awaitingCustomerOrders` | trade order[] | "The receiver's customer orders that wait for goods on this delivery: open orders its stock does not cover while the delivery is open, and the orders the received goods were bound to once it is approved. Empty when the receiver is not one of our own organization's nodes. Computed on read." |
| `awaitedProducts` | awaited product[] | "Per product, how many base units of this delivery go to those customer orders, at most what the delivery brings. The back office shows them as the goods to put on the pick-up shelf." Each element has `product`, the product's key and identifiers, and `quantity`. |

A store with no LAMP in stock, a customer order `SO-3` for 6 of them and an incoming delivery of 4:

```json
GET /v1/deliveries/com.example.deliveryId=GR-3~just(awaitingCustomerOrders,awaitedProducts)
200
{ "@type": "delivery",
  "awaitingCustomerOrders": [ { "@type": "trade order", "identifiers": { "@type": "trade order identifiers", "key": "…", "com.example.orderId": "SO-3" },
                                "timestamp": "…", "supplier": { … }, "customer": { … }, "items": [ … ], "status": ["Committed"], … } ],
  "awaitedProducts": [ { "product": { "@type": "reference identifiers", "key": "…", "com.example.sku": "LAMP" }, "quantity": "4" } ] }
```

After the approval the delivery reads the same order and the same `"4"`.

- **`awaitingCustomerOrders` needs an order scope.** Under `deliveries:read` alone it reads `[]`, while `awaitedProducts` still reads. An empty list does not say that nobody waits; `awaitedProducts` does. Add `orders.sales:read` to list the orders.
- **`awaitedProducts` names the product without `products:read`.** `product` is a reference: the key and the identifiers.
- **The receiver must be under the root organization.** A delivery to a store whose company has no place under the root organization reads `[]` for both. See [Assortments](assortments.md) for how a company is placed there.
- The same read, seen from the customer's orders, is in [Customers → Orders That Wait for Incoming Goods](customers.md#orders-that-wait-for-incoming-goods).

### E-mailing a Delivery or a Return

A delivery and a return take `sendDocumentEmail`, the action that e-mails an order: "E-mails the document, rendered with a template, as the back office's Export dialog does. The message is queued; read how it went from `/v1/message-deliveries`." The arguments (`templateId`, `to`, `subject`, `body`), what is queued and the refusals are in [Working with Orders → E-mailing an Order](orders.md#e-mailing-an-order). What differs:

- **The scope is the document's.** `deliveries:write` sends a delivery and `returns:write` a return, as `PATCH /v1/deliveries/{id}/actions { "sendDocumentEmail": {…} }` or `POST /v1/deliveries/{id}/actions/sendDocumentEmail {…}`, and the same under `/v1/returns/{id}`. Under the read scope the action answers `200` `null` and queues nothing. The queued message is read in [the message log](../operations.md#the-message-log) under `supply-chains:read`.
- **The template's `domainType` is the document's type as the caller's organization sees it:** `SupplierDelivery` for a goods receipt from a supplier and `SupplierReturn` for a return to a supplier. A template of another type is refused: `400` `Template 'RET-SHEET' is for SupplierReturn documents, not for this document.` on a delivery, `400` `Template 'GR-SHEET' is for SupplierDelivery documents, not for this document.` on a return.
- **The queued message** reads `regardingType` `"Delivery"` or `"Return"` and the document's identifiers in `regarding`.

```json
PATCH /v1/deliveries/com.example.deliveryId=GR-1/actions
{ "sendDocumentEmail": { "templateId": "GR-SHEET", "to": "orders@acme.example", "body": "The goods receipt." } }
```

### What an Overdelivery Is Worth

WIDGET ordered 10 at 40, counted 12, `overdeliveryPolicy` `Accept`:

| Where | Reads |
|---|---|
| Delivery line | `quantity "12"`, `expectedQuantity "10"`, `remainingQuantity "0"`, `["Overdelivery"]`, `totalAmount "600"` (before and after approval) |
| Order | `["Fulfilled"]`, `deliveryDiscrepancy: ["Overdelivery"]`, `totalAmount` unchanged `"1253.13"` (`totalAmountExclVat` `"1002.5"`); the line still `quantity "10"`, `totalAmount "500"` |
| The order's trade records (`GET …/records`) | one record for the approval, WIDGET as two items: `Fulfill` `quantity "10"`, `amount "500"` and `Fulfill` `quantity "2"`, `amount "0"` |
| Store stock | 12 |

The surplus is received into stock at no value; the order's quantities and totals do not change. The delivery line's own `totalAmount` values all 12 at the line's unit amount including VAT — the order line's price, unless one was written on the delivery line — so **do not sum delivery lines to reconcile an invoice — use the order.** What the delivery itself is worth as counted is in its `totalAmount` and `totalAmountExclVat`, and its freight and duty in `totalFreightAmount` and `totalDutyAmount`: see [Reading a Delivery](#reading-a-delivery).

### One Delivery for Several Orders

`orderItems` may name lines of different orders: one line of `PO-1` and one of `PO-2` (same supplier, same store) → one delivery, two lines, `orders` lists both. After counting and `approve` both orders read `["Fulfilled"]`, each order's `deliveries` lists the delivery, and `POST /v1/deliveries/find { "order": {…PO-2…} }` finds it.

The delivery takes its `receiver` and `currency` from the **first** line's order. The currency of the other lines is checked: a line of an order in another currency refuses the request with `400` `Could not create delivery from order items: The document's currency does not match the item's currency.`, and no delivery is made. The supplier and the receiving store of the other lines are not checked: lines of orders to two suppliers make one delivery, whose `sender` reads an agent named for both suppliers and is neither of them. Combine only orders with the same supplier and receiving store — or use `addItemsFromOrder`, which checks all three.

**`addItemsFromOrder` puts whole orders on one delivery and checks them.** "Adds every committed row of the named order that is not on this delivery yet, each expecting its committed quantity with nothing received, as the back office's "Add from order" does. The order must have the delivery's receiver, and its sender and currency once the delivery has them. A delivery without a sender or a destination address takes the order's. A row that another open delivery holds refuses the call with 409 unless `skipRowsOnOpenDeliveries` is true. In a POST that names `receiver` and no `order`, `orderItems` or `items`, the delivery is created from the listed orders."

The action takes one object or a list of them, each with `order` and, optionally, `skipRowsOnOpenDeliveries`: "Leave out the rows another open delivery holds and add the others. The call is still refused when no row can be added." It runs in the `POST` that creates the delivery, in a `PATCH` of `actions`, and at `POST /v1/deliveries/{id}/actions/addItemsFromOrder`. It needs `deliveries:write` with a scope that reads the orders (`orders.sales:read` or `orders.sales:write`).

```json
POST /v1/deliveries
[{ "identifiers": { "com.example.deliveryId": "GR-7" },
   "receiver": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
   "actions": { "addItemsFromOrder": [
     { "order": { "identifiers": { "com.example.orderId": "PO-4" } } },
     { "order": { "identifiers": { "com.example.orderId": "PO-5" } } } ] } }]

200
[{ "@type": "delivery", "identifiers": { "@type": "delivery identifiers", "key": "…", "com.example.deliveryId": "GR-7" },
   "sender": { "@type": "company", … "name": "Acme Supplies" }, "receiver": { "@type": "store", … "name": "Downtown Store" },
   "currency": { … "currencyCode": "SEK" }, "status": ["New"], "discrepancy": ["ZeroDelivery"],
   "items": [ … four lines, each "quantity": "0" … ], "actions": { "@type": "delivery actions" } }]

PATCH /v1/deliveries/com.example.deliveryId=GR-7/actions
{ "addItemsFromOrder": { "order": { "identifiers": { "com.example.orderId": "PO-7" } } } }

200
{ "@type": "delivery actions" }
```

The delivery then holds the rows of all three orders, and `orders` lists them. Counted and approved, it moves each order on as a delivery of its own would.

Refusals. `<order>` is the order's own number, or its key when it has none. `<delivery>` is an open delivery's number as `#<number>`, or its key, without the `#`, when it has none:

| Request | Answer |
|---|---|
| An order that is on the delivery already | `409` `Order <order> is already on this delivery.` |
| An order with no committed rows left | `409` `Order <order> has nothing left to deliver.` |
| A row of the order is on another open delivery | `409` `1 row(s) of order <order> are already on open delivery <delivery>.` With `"skipRowsOnOpenDeliveries": true` the free rows are added. |
| An approved delivery | `409` `Rows cannot be added to a delivery that has been approved.` |
| An order from another supplier | `400` `Order <order> is from Nordic Freight, not from this delivery's sender.` |
| An order for another receiver | `400` `Order <order> is for another receiver than this delivery's.` |
| An order in another currency | `400` `Order <order> uses EUR and needs a separate delivery.` |
| A `POST` without `receiver` | `400` `A receiver is required.` |
| `"addItemsFromOrder": []` | `400` `addItemsFromOrder needs at least one order.` |
| `"addItemsFromOrder": [{}]` | `400` `Each addItemsFromOrder entry must name an order.` |
| An order that is not there, or that the key's scopes do not reach | `400` `Invalid trade order match. Must match exactly one existing trade order.` |
| Under `deliveries:read` | `200`, and nothing is added |

### Deliveries Are Direction-Agnostic

The same resource documents goods going **out**; `sender` and `receiver` say which way. A sales order — your store as `supplier` and sole seller, a company as `customer`, 4 WIDGET, approved — gives `POST /v1/deliveries { "order": … }` a delivery whose `sender` is the store and whose `receiver` is the customer, with one line expecting 4. Count 4 and `approve` → delivery `["Delivered"]` / `["None"]`, order `["Fulfilled"]`. The store's stock had already dropped from 10 to 6 when the order was approved and stays 6.

On an outbound delivery `identifiers.sendersId` is **your** number — issued from `customerDeliverySerial` on `/v1/config/root-order` under the same root-organization condition — and `receiversId` is the customer's.

A [store transfer](#store-transfers) has a delivery at each end: one with which the sending store sends the picked units, and one with which the receiving store takes them in.

### Querying Deliveries

```bash
# Filter by any of sender, receiver, order, modifiedTag
POST /v1/deliveries/find
{ "receiver": { "identifiers": { "com.example.storeId": "DOWNTOWN" } } }
```

The finder answers under `deliveries:read`. `sender` and `receiver` need a scope that reaches agents beside it (`suppliers:read`, `customers:read` or `supply-chains:read`), and `order` needs `orders.sales:read`: without it the filter answers `200` with no results. Under `deliveries:read` alone a delivery is answered without `sender`, `receiver`, `currency` and the `product` of its lines.

The response is `{ "modifiedTag": "2026-09-18T10:10:11.730Z", "results": [...] }`, the same shape as the trade order finder's. **Incremental reads** pass the tag back:

```bash
POST /v1/deliveries/find
{ "receiver": { "identifiers": { "com.example.storeId": "DOWNTOWN" } }, "modifiedTag": "2026-09-18T10:10:11.730Z" }
# → { "results": [] }   no modifiedTag member when nothing matched — keep the previous one
```

Leave a member out when it has no value. A filter whose named members are all `null` (`{ "sender": null, "receiver": null }`) answers nothing, `{}` answers every delivery, and a call without a body answers `400` `no request body`. See [Resource Patterns → Finders](../resource-patterns.md#finders).

Counting a line moves the delivery's tag, `registerArrival` moves it, and approving moves it again, so a poll on the tag sees drafts being counted as well as approvals. A write of `sendersId` alone does not move it. Filter on `status` for approvals only:

```bash
# Deliveries that are approved whole
GET /v1/deliveries~where(status=Delivered)
# Deliveries of which nothing is approved
GET /v1/deliveries~where(status=New)
# Deliveries with a row still to approve: a delivery whose rows were approved
# one by one in the back office reads ["Delivered", "New"] until the last one is
GET /v1/deliveries~where(status=~New)

# By sender
GET /v1/deliveries~where(sender/identifiers/com.example.companyId=ACME-SUPPLIES)

# Arrived and not yet received
GET /v1/deliveries~where(isArrivalRegistered=true)

# Worth 500 or more including VAT, as counted
GET /v1/deliveries~where(totalAmount>=500)

# Transfer deliveries whose counted units are picked and wait to be sent
GET /v1/deliveries~where(isPicked=true)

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
| `delivery` where the delivery contains a line received with `0` | `200`. The return is made with a line for every line of the delivery, and the line that was received with `0` reads `"quantity": "0.000001"`. Name the lines with `deliveryItems` instead, or read the lines of the new return before you commit it. |

### Reading a Return

```bash
GET /v1/returns/com.example.returnId=RET-1~with(orders)
```

Essential members:

| Member | Type | Notes |
|---|---|---|
| `identifiers` | return identifiers | `returnersId` is your return number — issued automatically on creation when `/v1/config/root-order` has a `supplierReturnSerial` and the returner sits under the root organization node. `returneesId` is the supplier's number for the return. Both are writable. |
| `timestamp` | date-time | |
| `returner` | agent | Who sends the goods back. |
| `returnee` | agent | Who receives them. |
| `currency` | currency | |
| `status` | string[] | `New` \| `Committed` \| `Fulfilled` \| `Cancelled` |
| `items` | return item[] | Each with `product`, `quantity`, `reason` and `status`. |

Non-essential: `orders` (backlink) and `labels`, as on deliveries. On an item, `orderItem` and `deliveryItem` (the provenance of the line — whichever it was created from), `productInstances` (the returned serial- or batch-tracked units), `return` (the return the item belongs to), `package` and `totalAmount`.

A return and its items read their money with `~with(…)` or `~just(…)`; a plain `GET` does not hold these members:

| Member | On | What it is |
|---|---|---|
| `totalAmount`, `totalAmountExclVat` | return | Read-only. "The total amount of the return including VAT" and "The total amount of the return without VAT": the sum of the items as they stand. They filter and sort: `~where(totalAmount>0)`, `~orderBy(totalAmount:desc)`. |
| `carrier` | return | "The freight carrier transporting the goods, if any". Written as a reference to an agent. |
| `exchangeRate` | return | The calling organization's exchange rate for a return in another currency: see [Exchange Rates → The Exchange Rate of a Return](exchange-rates.md#the-exchange-rate-of-a-return). |
| `unitAmountExclVat`, `unitAmountInclVat`, `discountAmountInclVat`, `vatPercentage` | item | Read-only. The amounts of the item's source, the delivery line or order line it returns against. An item with no source reads `"0"` for the three amounts and the product's VAT percentage. |

A return made from a delivery of 10 at 20 and 5 at 40 without VAT, 25 % VAT:

```json
GET /v1/returns/com.example.returnId=RET-1~just(status,totalAmount,totalAmountExclVat,carrier,exchangeRate)
200
{ "@type": "return", "status": ["New"], "totalAmount": "500", "totalAmountExclVat": "400", "carrier": null, "exchangeRate": null }

GET /v1/returns/com.example.returnId=RET-1/items~just(quantity,unitAmountExclVat,unitAmountInclVat,discountAmountInclVat,vatPercentage,totalAmount)
200
[ { "@type": "return item", "quantity": "10", "unitAmountExclVat": "20", "unitAmountInclVat": "25", "discountAmountInclVat": "0", "vatPercentage": "25", "totalAmount": "250" },
  { "@type": "return item", "quantity": "5", "unitAmountExclVat": "40", "unitAmountInclVat": "50", "discountAmountInclVat": "0", "vatPercentage": "25", "totalAmount": "250" } ]
```

With the first item lowered to 4 the return reads `"350"` and `"280"`.

> **Serial and batch capture on a return line does not work end to end**, as on a delivery line. A return line accepts `productInstances`. Return tracked products by `quantity`. A `replace` of a line's `productInstances` sets the line to every unit of the body while the line is `New` (`1` and `2` read `quantity "3"`); on a `Fulfilled` line it answers `409` `Product instances can only be changed while the return item is New.`

### Editing Return Items

While the return is `New`:

```bash
PATCH /v1/return-items/{key}
{ "quantity": "2", "reason": { "identifiers": { "com.example.reasonId": "DEFECTIVE" } } }
```

`quantity` and `reason` are the writable members. Setting a reason also adopts the reason's `restock` directive, which is what decides whether `fulfill` puts the units into the returnee's stock (see below). After `commit` or `execute`, a write to either is a `409`. An item's amounts and the return's totals are read-only: a write of them answers `200` and stores nothing.

An item's units are replaced with `{ "productInstances": { "replace": [ { "quantity": "1" } ] } }` while the item is `New`; `quantity` then reads the sum of the units listed.

| Request | Response |
|---|---|
| A `replace` that leaves the item without units: `{ "replace": [] }`, or `{ "replace": [ { "quantity": "0" } ] }` | `400` with `details` `A return item must have a quantity greater than zero.` The item keeps its units and its `quantity`. |
| A `replace` on an item that is not `New` | `409` with `details` `Product instances can only be changed while the return item is New.` |

On the return itself, `carrier` and `exchangeRate` are written with `PATCH /v1/returns/{id}`:

```json
PATCH /v1/returns/com.example.returnId=RET-1
{ "carrier": { "identifiers": { "com.example.companyId": "NORDIC-FREIGHT" } } }

GET /v1/returns/com.example.returnId=RET-1~just(carrier)
200
{ "@type": "return", "carrier": { "@type": "company", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.companyId": "NORDIC-FREIGHT" }, "name": "Nordic Freight" } }
```

- **`null` clears the carrier**, and so does `DELETE /v1/returns/{id}/carrier`, which answers `200 { "deletedCount": 1, "info": "Deleted 1 items" }`. The agent itself stays. The member is also read and written at `/v1/returns/{id}/carrier`.
- **The carrier is an agent, so the key must reach it.** Under `returns:write` alone the `PATCH` answers `200` and no carrier is stored; with `suppliers:read` beside it the carrier is stored. Under `returns:read` alone a stored carrier reads `null`. Read it back after you write it.
- **`exchangeRate`** is written by a key bound to an organization and has refusals of its own: see [Exchange Rates → The Exchange Rate of a Return](exchange-rates.md#the-exchange-rate-of-a-return).
- **A return cannot be deleted.** `DELETE /v1/returns/{id}` answers `200 { "deletedCount": 0, "info": "Nothing happened" }` for a `New` and for a `Fulfilled` return.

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
| `sendDocumentEmail` | An e-mail object | none | E-mails the return, rendered with a template. See [E-mailing a Delivery or a Return](#e-mailing-a-delivery-or-a-return). |

Each action has an address of its own: `POST /v1/returns/{id}/actions/commit` with `true` commits and answers `200` with `null`. Read the return for the outcome.

- `commit` and `execute` need a `reason` on **every** item. Missing one, the action answers `400` with `details` `Every return item must have a reason before the return can be committed.`, and `info.items` lists the items without a reason by `identifiers.key`.
- An action from the wrong state is a `409`, such as `Cannot fulfill a return unless its status is Committed.` on a `New` return.
- Each action answers `200` and changes nothing when the return is already in its target state or past it: `commit` on a `Committed` and on a `Fulfilled` return, `fulfill` and `execute` on a `Fulfilled` one, `cancel` on a `Cancelled` one. `execute` on a `Committed` return and `cancel` on a `New` or a `Fulfilled` one answer `409`.

**Restock behaviour**, with the returner holding 10 units before the return:

| Reason | `restock` | Returner after | Returnee after |
|---|---|---|---|
| `DEFECTIVE`, 2 units | `false` | 10 → 8 | untouched |
| `WRONG-ITEM`, 3 units | `true` | 10 → 7 | 0 → 3 |

> **Note:** This is the document for **supplier** returns. A record-level customer return — the POS-style flow with no document, no return number and restocking into a single stock root — is still the trade order's `commitReturn` / `fulfillReturn` / `cancelReturn` actions. See [Returns and Refunds](orders.md#returns-and-refunds).

---

## Store Transfers

A store transfer moves goods from one store to another store of the same organization and keeps the goods that are on the way apart from what can be sold. It is a trade order with `storeTransfer: true`, the sending store as `supplier` and sole seller and the receiving store as `customer`. The sending store picks the units and sends them with a delivery; the receiving store takes them in. Between the send and the receipt the units are in a **transport stock** of the receiving store: they count in its `totalQuantity` and not in its `availableQuantity`.

| Step | Who | Request |
|---|---|---|
| Set up, once for each receiving store | a key that writes stores and stocks | A transport stock on the store, a transport place on that stock |
| Order | a key with `orders.sales:write` | `POST /v1/trade-orders` with `storeTransfer: true`, then `tryApprove` |
| Pick | the sending store | `pickInternal` on the order, or `begin` and `finish` on the [picking rows](#picking-rows) |
| Send | the sending store | A delivery created from the order, counted and approved |
| Receive | the receiving store | `receiveInternal` on the order, or the receiving store's own delivery, counted and approved |

"The sending store" and "the receiving store" are meant literally: the pick and the receipt are refused for a key that is not bound to that store. [A Store Transfer from Setup to Receipt](../../guide/examples/store-transfers.md) runs the five steps in order, with the three keys and every answer.

### Setting Up the Stores

`tryApprove` on a transfer order asks for all of this:

- two different stores with the same `owner`;
- a stock root on each store (`POST /v1/stores/{id}/stockRoots`);
- on the receiving store a transport stock of its own that is not its default stock. `transportStock` on a store: "The receiving store's designated transport stock. It must belong to the store and cannot be its default stock." A store's first stock is its default (`"default": true`), so the transport stock is a second one;
- on that stock a transport place. `transportPlace` on a stock: "The physical destination for goods in this transport stock, outside the stores' stock roots."

```json
POST /v1/stores/com.example.storeId=DOWNTOWN/stockRoots
[{ "identifiers": { "com.example.placeId": "DT-ROOT" }, "name": "Downtown stockroom" }]

POST /v1/stores/com.example.storeId=WAREHOUSE/stockRoots
[{ "identifiers": { "com.example.placeId": "WH-ROOT" }, "name": "Warehouse floor" }]

POST /v1/stores/com.example.storeId=WAREHOUSE/stocks
[{ "identifiers": { "com.example.stockId": "WH-TRANSIT" }, "name": "Warehouse, in transit" }]

POST /v1/stock-places
[{ "identifiers": { "com.example.placeId": "ON-THE-ROAD" }, "name": "On the road to the warehouse" }]

PUT /v1/stores/com.example.storeId=WAREHOUSE/transportStock
{ "identifiers": { "com.example.stockId": "WH-TRANSIT" } }
200
{ "@type": "stock", "identifiers": { "@type": "common identifiers", "key": "…", "com.example.stockId": "WH-TRANSIT" }, "name": "Warehouse, in transit" }

PATCH /v1/stocks/com.example.stockId=WH-TRANSIT
{ "transportPlace": { "identifiers": { "com.example.placeId": "ON-THE-ROAD" } } }
200
{ "@type": "stock", "identifiers": { … }, "name": "Warehouse, in transit",
  "transportPlace": { "@type": "stock place", "identifiers": { "@type": "place identifiers", "key": "…", "com.example.placeId": "ON-THE-ROAD" }, "name": "On the road to the warehouse" } }
```

`transportStock` is also written with `PATCH /v1/stores/{id} { "transportStock": {…} }`. Neither member is in a plain `GET`: read them with `~just(transportStock)` on the store and `~with(transportPlace)` on the stock.

**Set the stores up before the order is made.** An order takes its stocks when `storeTransfer` is set on it. An order made while the setup was incomplete is still refused once the setup is complete; writing `storeTransfer` `false` and then `true` on it makes it take the stocks again.

What `tryApprove` answers while something is missing, each a `400` with the sentence after `Could not approve order. ` in `details`:

| Missing | `details` |
|---|---|
| The receiving store has no transport stock | `Could not approve order. The receiving store requires one transport stock of its own, separate from its default stock.` |
| The transport stock has no transport place, or a store has no stock root | `Could not approve order. The transport place must be one place outside both stores' stock roots.` |
| The order was made before the setup was complete | `Could not approve order. Every internal order row must use the sending sales stock and the receiving transport stock and place.` |
| The two parties are not two stores, or not of one organization | See [Working with Orders → Dining Option and Store Transfer](orders.md#dining-option-and-store-transfer) |

### The Transfer Order

```json
POST /v1/trade-orders
[{ "identifiers": { "com.example.orderId": "IO-1" },
   "supplier": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
   "sellers": [{ "identifiers": { "com.example.storeId": "DOWNTOWN" } }],
   "customer": { "identifiers": { "com.example.storeId": "WAREHOUSE" } },
   "currency": { "identifiers": { "currencyCode": "SEK" } },
   "storeTransfer": true,
   "items": [{ "identifiers": { "com.example.itemId": "IO-1-1" }, "product": { "identifiers": { "com.example.sku": "WIDGET" } }, "quantity": "5" }],
   "actions": { "tryApprove": true } }]
```

Response `200`. The order reads `["Committed"]` and has one picking order, issued by the sending store, with a `New` row for each order row (read under `admin`: a row's `source` and `destination` are not read under a store's scopes, see [Picking Rows](#picking-rows)):

```json
GET /v1/trade-orders/com.example.orderId=IO-1~just(status,storeTransfer,pickingOrders)
200
{ "@type": "trade order", "status": ["Committed"], "storeTransfer": true,
  "pickingOrders": [{ "@type": "picking order", "identifiers": { "@type": "picking order identifiers" },
                      "issuer": { "@type": "store", … "name": "Downtown Store" }, "status": ["New"],
                      "items": [{ "@type": "picking order item", "identifiers": { "@type": "common identifiers", "key": "0fe2…" },
                                  "product": { … "com.example.sku": "WIDGET" … }, "quantity": "5",
                                  "source": { "@type": "stock place", … "name": "Downtown stockroom" },
                                  "destination": { "@type": "stock place", … "name": "Downtown stockroom" },
                                  "status": ["New"], "actions": { "@type": "picking order item actions" } }], … }] }
```

From the approval on the ordered units are reserved at the sending store. Read with a key of the stores' organization, its level goes from 19 total / 0 reserved / 19 available to 19 / 5 / 14: `reservedQuantity` rises and `availableQuantity` falls by the ordered units, and `totalQuantity` falls when the delivery is sent ([A Store Transfer from Setup to Receipt, step 2](../../guide/examples/store-transfers.md#step-2-the-transfer-order)). A committed transfer order on which nothing was picked is cancelled with `tryCancel`, and the units are back.

### Picking and Sending

**`pickInternal` picks at the sending store**: "Picks units of an internal order at the sending store: makes the picking order for units that have none and records the pick as finished. Send the delivery afterwards by creating it from the picked rows. Requires a committed internal order and its sending store as the calling node (409 otherwise). Refuses (400) a row of another order, a tracked product and a quantity that is not a positive whole number or exceeds the units that can still be picked: the row's committed units that no picking order holds or that a picking order of the sending store holds as New or Ongoing, none while the row is on an open delivery."

It runs under `orders.sales:write` with a key bound to the sending store, as `PATCH /v1/trade-orders/{id}/actions { "pickInternal": {…} }` or `POST /v1/trade-orders/{id}/actions/pickInternal {…}`. Each element of `items` names an order row by any of its identifiers and gives a `quantity`: "Positive whole quantity, no more than the row's units that can still be picked."

```json
PATCH /v1/trade-orders/com.example.orderId=IO-1/actions
{ "pickInternal": { "items": [{ "identifiers": { "com.example.itemId": "IO-1-1" }, "quantity": "5" }] } }
200
{ "@type": "trade order actions" }
```

The picking row then reads `status ["Completed"]`. After a pick of 3 of the 5 it reads `quantity "5"`, `status ["Completed", "New"]`. A picking app that follows the pick step by step uses the row actions instead: see [Picking Rows](#picking-rows).

**The send is a delivery**, created from the order by the sending store under `deliveries:write` with a scope that reads the order. Its row expects the units picked so far:

```json
POST /v1/deliveries
[{ "identifiers": { "com.example.deliveryId": "TR-1" }, "order": { "identifiers": { "com.example.orderId": "IO-1" } } }]
200
[{ "@type": "delivery", "identifiers": { … "com.example.deliveryId": "TR-1" }, "sender": { … "name": "Downtown Store" }, "receiver": { … "name": "Warehouse" },
   "status": ["New"], "discrepancy": ["ZeroDelivery"],
   "items": [{ "@type": "delivery item", "identifiers": { … "key": "3bc8…" }, … "quantity": "0", "expectedQuantity": "5", … }] }]

PATCH /v1/delivery-items/3bc8…
{ "quantity": "5" }
200

GET /v1/deliveries/com.example.deliveryId=TR-1~just(isPicked)
200
{ "@type": "delivery", "isPicked": true }

PATCH /v1/deliveries/com.example.deliveryId=TR-1/actions
{ "registerDeparture": true, "approve": true }
200
{ "@type": "delivery actions" }
```

The delivery reads `["Delivered"]`, `isPicked` `false` again, and the order `["Fulfilled"]`, or `["Committed", "Fulfilled"]` when a part was sent. The units are in the receiving store's transport stock:

```json
GET /v1/products/com.example.sku=WIDGET~just(stockLevels)
200
{ "@type": "product", "stockLevels": [
  { "@type": "stock level assignment", "location": { "@type": "store", … "name": "Downtown Store" }, "totalQuantity": "14", "reservedQuantity": "0", "availableQuantity": "14" },
  { "@type": "stock level assignment", "location": { "@type": "store", … "name": "Warehouse" }, "totalQuantity": "5", "reservedQuantity": "0", "availableQuantity": "0" } ] }
```

- **`isPicked`** is `false` while nothing is counted, `true` when the counted units are picked ones, and `false` again once the delivery is sent. `GET /v1/deliveries~where(isPicked=true)` lists the transfer deliveries that are ready to go.
- **Make the delivery after the pick.** A delivery made before anything is picked expects `0` and cannot send. Delete it and make a new one after the pick.
- **A transfer can be sent in parts**: pick 3, make a delivery, count and approve it; pick 2, and the same again. While a delivery that carries picked units of a row is open, a further pick of that row is refused; after the send it passes.

Refusals of `pickInternal`:

| Request | Answer |
|---|---|
| A key bound to the receiving store, or to no store | `409` `Only the sending store may pick an internal order.` |
| An order that is not a committed transfer order | `409` `Only a committed internal order can be picked.` |
| More than can still be picked, or a row that is on an open delivery | `400` `Could not pick internal order: No more ordered units remain to pick for this product.` |
| A quantity that is no whole number | `400` `Could not pick internal order: An internal order is picked in whole units.` |
| `"items": []` | `400` `pickInternal requires at least one item.` |
| An element without `quantity` | `400` `Each pick row needs a quantity.` |
| Under `orders.sales:read` | `200`, and nothing is picked |

Refusals of the send. Both are a `400` whose `details` reads only `Could not approve delivery.`; the reason is in `info.errorMessage`:

| Request | `info.errorMessage` |
|---|---|
| The receiving store approves the sending delivery | `Only the sending store may dispatch an internal order.` |
| More is counted than is picked | `Only completed, undispatched picks may be delivered for an internal order.` |

### Receiving

There are two ways to take the units in. Use one of them for a transfer, not both.

**`receiveInternal` on the order**: "Receives the listed quantities of this internal order's sent units into the receiving store's sales stock and physical stock root. Requires that store as the calling node; leaves unreceived units in transit. Refuses foreign units, duplicate quantities beyond the remainder, and nonpositive or fractional quantities." It runs under `orders.sales:write` with a key bound to the receiving store, as a `PATCH` of `actions` or at `POST /v1/trade-orders/{id}/actions/receiveInternal`. An element of `items` names the order row and gives `quantity` ("Positive whole quantity from the row's remaining sent units.") or `productInstance` ("Exact sent units instead of quantity; must still be in this order's transport stock.").

```json
PATCH /v1/trade-orders/com.example.orderId=IO-1/actions
{ "receiveInternal": { "items": [{ "identifiers": { "com.example.itemId": "IO-1-1" }, "quantity": "2" }] } }
200
{ "@type": "trade order actions" }
```

The receiving store's stock level then reads `totalQuantity "5"`, `availableQuantity "2"`: two units can be sold and three are still on the way. A later call receives the rest.

| Request | Answer |
|---|---|
| A key bound to the sending store | `400` `Could not receive internal order: Only the receiving store may receive an internal order.` |
| `"quantity": "0"` | `400` `Could not receive internal order: Receipt quantity must be a positive whole number.` |
| More than is on the way | `400` `Could not receive internal order: Receipt units must be the order's own remaining sent units.` |
| `"items": []` | `400` `Could not receive internal order: A receipt requires at least one row.` |

**The receiving store's own delivery.** Each send makes a `New` delivery for the receiving store, with the same sender and receiver, no identifier of yours, a row that expects what was sent and the transfer order in `orders`. Find it with `GET /v1/deliveries~where(status=New)~with(orders)` or the [finder](#querying-deliveries). The receiving store counts on its row and approves, under `deliveries:write`:

```json
PATCH /v1/delivery-items/3ea8…
{ "quantity": "2" }
200

PATCH /v1/deliveries/bb0f…/actions
{ "registerArrival": true, "approve": true }
200
{ "@type": "delivery actions" }
```

With 3 sent and 2 counted, the delivery reads `["Delivered"]`, `discrepancy ["Underdelivery"]`, the two units are available at the receiving store, and a new `New` delivery expects the one that is left.

| Request | Answer |
|---|---|
| The sending store approves the receiving delivery | `400` `Could not approve delivery.`, with `info.errorMessage` `Only the receiving store may receive an internal order.` |
| `DELETE` of the receiving delivery | `409` `A delivery that receives a sent delivery cannot be removed.` |

- **The two ways do not know of each other.** `receiveInternal` leaves the receiving store's delivery `New`, still expecting the units it received. Approve such a delivery with nothing counted to close it: it then reads `["Delivered"]` with `0` received and `approvalTime` `null`, and moves nothing. Counted with units that `receiveInternal` has received, its approval answers `400` `Could not approve delivery.` with `info.errorMessage` `Receipt units must be the order's own remaining sent units.`, and the delivery stays `New`. A new delivery is made only when units still wait.

### Picking Rows

A picking order has rows, and each row is addressed at `/v1/picking-order-items/{key}`. A row reads its `identifiers` and `actions` in a plain `GET`, beside `product`, `quantity`, `source`, `destination` and `status`. A row reads `source` and `destination` under `admin`. Under `orders.sales:write`, `logistics:read`, `logistics:write`, `products:read`, `stock:read` or `stock:write`, and `supply-chains:read` together, a row reads `product` and neither of the two, and `~just(source,destination)` answers both as `null`. `logistics:read` reads picking orders, their rows and `/v1/picking-records`; `logistics:write` reads the picking orders and rows too, runs the actions and deletes. `/v1/picking-records` answers `404` under `logistics:write` alone: hold `logistics:read` beside it to read the records. Under the logistics scopes alone a row reads without `product` as well, and the order's `pickingOrders` is out of reach: `/v1/trade-orders` takes an order scope.

| Action | What it does |
|---|---|
| `begin` | "Begins picking the row's New units. A row of an internal order is picked by its sending store only (409 otherwise) and may take a quantity; any other row is begun whole and only when all of it is New (409 otherwise)." |
| `finish` | "Finishes picking the row's Ongoing units. A row of an internal order is picked by its sending store only (409 otherwise) and may take a quantity; any other row is finished whole and only when all of it is Ongoing (409 otherwise)." |
| `cancel` | "Cancels picking the row's Ongoing units. A row of an internal order is picked by its sending store only (409 otherwise) and may take a quantity; any other row is cancelled whole and only when all of it is Ongoing (409 otherwise)." |

Each is run by writing `true` to it, or `{ "quantity": "2" }` on a row of a transfer order: "For a picking row of an internal order only: how many whole units of the row to act on. Without it the whole row." The action is sent as `PATCH /v1/picking-order-items/{key} { "actions": {…} }`, which answers the row with its status after the action, or as `POST /v1/picking-order-items/{key}/actions/{name}`, which answers `200` with `null`.

The answer below was read under `admin`; under a store's scopes it has no `source` and no `destination`.

```json
PATCH /v1/picking-order-items/0061…
{ "actions": { "begin": true } }
200
{ "@type": "picking order item", "identifiers": { "@type": "common identifiers", "key": "0061…" }, "product": { … }, "quantity": "4",
  "source": { "@type": "stock place", … }, "destination": { "@type": "stock place", … }, "status": ["Ongoing"], "actions": { "@type": "picking order item actions" } }

PATCH /v1/picking-order-items/0061…
{ "actions": { "begin": true } }
409
{ "@type": "state conflict", "error": "The request conflicts with the current state of the resource.", "details": "The picking row is not New." }
```

- **A row goes `New`, `Ongoing`, `Completed`.** `cancel` on an `Ongoing` row leaves it `Cancelled`, and a cancelled row is not begun again.
- **A row of a transfer order acted on in part reads one `quantity` and several statuses.** A row of 5 with 2 begun reads `quantity "5"`, `status ["New", "Ongoing"]`; one of the two finished, `["Completed", "New", "Ongoing"]`; the other cancelled, `["Cancelled", "Completed", "New"]`. The row does not say how many units are in each status.
- **Each action leaves a picking record.** `GET /v1/picking-records` lists them, each with `actions` such as `[{ "@type": "picking record action", "type": "Begin", "quantity": "4" }]`; the types are `Begin`, `Finish` and `Cancel`.
- **A `New` row is deleted** with `DELETE /v1/picking-order-items/{key}`: `200 { "deletedCount": 1, "info": "Deleted 1 items" }`. Under `logistics:read` the `DELETE` answers `200 { "deletedCount": 0, "info": "Nothing happened" }`.
- **A picking order has a number and no key, and the number is its address.** The number is issued at the issuing store's place in the organization, as an order's `suppliersId` is, so a picking order has one where the store that issues it is under the [root organization](../../guide/examples/organization.md#the-root-organization). There it reads `"identifiers": { "@type": "picking order identifiers", "pickingOrderId": "1000005" }` and is addressed at `/v1/picking-orders/pickingOrderId=1000005`, for a transfer order as for a customer's order: see [Order Examples → Picking Orders](../../guide/examples/orders.md#picking-orders). The picking order of a store that is not under the root organization reads `"identifiers": { "@type": "picking order identifiers" }`, as in the example under [Store Transfers](#store-transfers), before the pick and after it: it has no address, and `GET /v1/picking-orders` lists it the same way. Its rows have keys in both cases; reach them through the order's `pickingOrders` or through `/v1/picking-order-items`.

| Request | Answer |
|---|---|
| On a row of an ordinary order: `begin` on a row that is not `New` | `409` `The picking row is not New.` |
| On a row of an ordinary order: `finish` or `cancel` on a row that is not `Ongoing` | `409` `The picking row is not Ongoing.` |
| A `quantity` on a row of an order that is no transfer | `400` `A quantity can be given for an internal order's picking row only.` |
| A row of a transfer order, by a key that is not bound to the sending store | `409` `Only the sending store may pick an internal order.` |
| A row of a transfer order: more than the units the action can take, or an action the row's state does not allow (`finish` on a row that is `New`) | `400` `The quantity exceeds the units available to pick.` |
| A row of a transfer order, a quantity that is no whole number | `400` `An internal order is picked in whole units.` |
| `DELETE` of a row that is not `New` | `409` `Only New picking order items can be removed.` |
| An action under `logistics:read` | `200`, and the row is unchanged |

A worked run is in [Trade Orders & Fulfillment Examples → Picking Orders](../../guide/examples/orders.md#picking-orders).

---

## Order Rules and Supplier Instructions

Two collections give a new order values that the request does not send: **order rules** (`/v1/order-rules`) and **supplier instructions** (`/v1/supplier-instructions`). Both read under `supply-chains:read`, and so under `read:api`, and write under `supply-chains:write`. Both are a `404` under `suppliers:read`. Under `supply-chains:read` a `PATCH` answers `200` and stores nothing.

### What a New Purchase Order Takes, and from Where

An order takes each value, the currency apart, from the first of three places that has it:

| From | What |
|---|---|
| The request | Whatever the body of `POST /v1/trade-orders` gives. "Values the request gives itself replace what the rules set". The `currency` is the exception: see "Send `currency` in the request" below |
| The order rules that match its seller and buyer | The currency, the payment term, the delivery term, the delivery address, the contacts and the supplier instruction. "Each value comes from the highest-priority rule that sets it" |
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

- **A store's order takes from the store's own relationship with the supplier.** An order whose `customer` is a store is placed under a trade relationship between the supplier and that store, which the order makes when there is none. It takes `defaultSupplierInstruction` from that relationship and nothing from a relationship between the supplier and the store's company. This is how an order behaves when no supplier owner reaches the store; see [Relationships Created Implicitly by a Trade Order](../resource-patterns.md#relationships-created-implicitly-by-a-trade-order).
- **A supplier owner reaches a store whose parents end at the root organization.** `supplierOwner` on `/v1/config/root-trade-relationship` names one agent that is the customer towards suppliers for every store and company under the root organization. A store is under it when its `owner` company, that company's `parent`, and so on upwards end at the agent of `GET /v1/root-organization`; a store whose company reads `"parent": null` is not. The order of a store that is reached is placed under the relationship between the supplier and the owner, and makes none for the store. It reads that relationship in `relationship` and the store in `buyers`, takes the relationship's `defaultSupplierInstruction` and its two delivery policies, and reads in `deliveryAddresses` the `deliveryAddress` of the store's [buyer sub trade relationship](customers.md#buyer-sub-trade-relationships) under that relationship, or `[]` when the store has none. A store that has a relationship of its own with the supplier is reached all the same. The setup is run request by request in [Suppliers End to End, step 12](../../guide/examples/suppliers.md#a-stores-order-under-the-companys-relationship).
- **An order finds its `relationship` when it is read.** After the supplier owner is cleared, an order placed under the owner's relationship reads `"relationship": null`, or the store's own relationship with the supplier once the store has one. The instruction, the delivery address and the policies it took stay on the order.
- **An order rule with the company as buyer does reach the store.** A `buyer` that includes the company matches the company's stores.
- **A rule's instruction replaces the relationship's.**
- **The rules are combined value by value.** The order took the payment term of the rule at priority 30 and the address and the instruction of the rule at priority 20.
- **The rows read the same.** Each order row reads `supplierInstruction` and `paymentTerm` as the order does.
- **Send `currency` in the request.** An order without `currency` is refused with `400`, also when a rule that matches it carries a `currency`, or its relationship a `defaultCurrency`: the body of a `POST` must name one. For the currency, the description and the answer differ. The description says "Values the request gives itself replace what the rules set". The server answers otherwise: an order that matches an active rule with a `currency` reads the rule's currency, whatever the body named, and a `PATCH` of `currency` on the order answers `200` and leaves it, while a payment term the same request names does replace the rule's. Read `currency` in the answer, do not build on either. An order placed from proposals takes the relationship's `defaultCurrency`.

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
| `organisation` | agent, read-only | The organisation that owns the rule: the supplier owner of the organization of the key that created it. Where no supplier owner reaches that organization it is the key's own node, a store for a store's key; a rule created by a key without an organization reads `null` |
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
| `link` | url | "A link to a document with more detailed instructions" |
| `active` | boolean | "Whether the instruction is in use. Defaults to true on creation; set it to false to retire the instruction without deleting it. An inactive instruction is not offered on supplier cards and cannot be the default for new suppliers." |
| `issuer` | agent | "The organization that issues the instruction." Left out on create, it is the supplier owner of the key's organization: the company that `supplierOwner` on `/v1/config/root-trade-relationship` names, for a key on that company or on a store under it. Where no supplier owner reaches the key's organization it is the key's own node: the company for a company's key, the store for a store's key. A key without an organization names the issuer in the body |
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

A reference that names no supplier instruction creates one. Written to a relationship's `defaultSupplierInstruction` or sent as an order's `supplierInstruction`, an identifier that matches nothing answers `200` and makes a supplier instruction with that identifier, no `name`, `"active": true` and the `issuer` that an instruction gets when none is sent; the relationship then names it as its default. Create the instruction before you name it.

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

A `DELETE` ends a trade relationship whose supplier is a manufacturer: one that carries `supplierIsManufacturer: true`, or one whose supplier is the `manufacturer` of a manufacturer relationship. `DELETE /v1/trade-relationships/{id}` answers `{"deletedCount": 1, "info": "Deleted 1 items"}` for it, and `409` `Only a trade relationship with a manufacturer can be deleted.` for any other. See [Working with Customers → Deleting a Trade Relationship](customers.md#deleting-a-trade-relationship). The record of a manufacturer that your organization monitors is a manufacturer relationship (`/v1/manufacturer-relationships`), with `monitorsDescription` and `labels` of its own; a supplier's or a manufacturer's certifications and site audits are at `/v1/certifications` and `/v1/site-audits`. All three are in [Supplier Compliance](supplier-compliance.md).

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
| Create delivery | POST | `/v1/deliveries` | From `order`, `orderItems`, whole orders (`receiver` with `actions.addItemsFromOrder`), or bare — the bare shape with `orderItem` lines and `actions` is a receipt in one request |
| Edit the header | PATCH | `/v1/deliveries/{id}` | `sendersId`, `receiversId`, `carrier`, `destinationAddress`, estimated times — at any time |
| Get items | GET | `/v1/deliveries/{id}/items` | Lines |
| Add item | POST | `/v1/deliveries/{id}/items` | While `New` |
| Remove item | DELETE | `/v1/deliveries/{id}/items/{key}` | While `New` |
| Count a line | PATCH | `/v1/delivery-items/{key}` | `quantity`, while `New` |
| Delivery actions | PATCH | `/v1/deliveries/{id}/actions` | `approve`, `registerArrival`, `registerDeparture`, `addItemsFromOrder`, `addManualFreight`, `addManualDuty`, `removeManualCost`, `sendDocumentEmail` |
| Read the totals and the costs | GET | `/v1/deliveries/{id}~just(totalAmount,totalAmountExclVat,costs,totalFreightAmount,totalDutyAmount)` | Not in a plain read |
| Read who waits for the goods | GET | `/v1/deliveries/{id}~just(awaitingCustomerOrders,awaitedProducts)` | One delivery at a time |
| Find deliveries | POST | `/v1/deliveries/find` | `sender`, `receiver`, `order`, `modifiedTag` |
| Time window | GET | `/v1/deliveries/after/{ts}`, `/before/{ts}` | Incremental reads |
| Delete delivery | DELETE | `/v1/deliveries/{id}` | While `New`: `deletedCount: 1`. `409` once approved |
| Correct a line's purchase price | PATCH | `/v1/delivery-items/{key}` | `unitAmountExclVat`, while `New`, by the receiving organization; `null` restores the order's |
| Enter freight and duty | PATCH | `/v1/deliveries/{id}/actions` | `addManualFreight`, `addManualDuty`, `removeManualCost`, while `New` |
| Add whole orders | PATCH | `/v1/deliveries/{id}/actions` | `addItemsFromOrder`, while `New`; also in the `POST` that creates the delivery |
| E-mail the delivery | PATCH | `/v1/deliveries/{id}/actions` | `sendDocumentEmail` with a template |
| Run one action | POST | `/v1/deliveries/{id}/actions/{name}` | The action's value as the body: `true`, a time, or the action's object |

### Returns

| Operation | Method | Endpoint | Use Case |
|---|---|---|---|
| List returns | GET | `/v1/returns~take(50)` | Browse |
| Get return | GET | `/v1/returns/{id}` | Single document |
| Create return | POST | `/v1/returns` | From `delivery`, `deliveryItems`, `order`, `orderItems`, or bare |
| Get items | GET | `/v1/returns/{id}/items` | Lines |
| Edit a line | PATCH | `/v1/return-items/{key}` | `quantity`, `reason`, while `New` |
| Return actions | PATCH | `/v1/returns/{id}/actions` | `commit`, `fulfill`, `execute`, `cancel`, `sendDocumentEmail` |
| Run one action | POST | `/v1/returns/{id}/actions/{name}` | The action's value as the body |
| Set the carrier or the exchange rate | PATCH | `/v1/returns/{id}` | `carrier`, a reference to an agent; `exchangeRate`, see [Exchange Rates](exchange-rates.md#the-exchange-rate-of-a-return) |
| Read the totals | GET | `/v1/returns/{id}~just(totalAmount,totalAmountExclVat)` | Not in a plain read |
| Time window | GET | `/v1/returns/after/{ts}`, `/before/{ts}` | Incremental reads |

Returns have no finder: filter the collection with `~where(…)`, or read a time window.

### Store Transfers and Picking Rows

| Operation | Method | Endpoint | Use Case |
|---|---|---|---|
| Name a store's transport stock | PUT | `/v1/stores/{id}/transportStock` | A stock of the store that is not its default |
| Name a transport stock's place | PATCH | `/v1/stocks/{id}` | `transportPlace`, a place outside both stores' stock roots |
| Create a transfer order | POST | `/v1/trade-orders` | `storeTransfer: true`, sending store as `supplier` and seller, receiving store as `customer` |
| Pick | PATCH | `/v1/trade-orders/{id}/actions` | `pickInternal`, by the sending store |
| Send | POST + PATCH | `/v1/deliveries`, `/v1/deliveries/{id}/actions` | A delivery from the order, counted, `approve` |
| Receive | PATCH | `/v1/trade-orders/{id}/actions` | `receiveInternal`, by the receiving store; or count and approve the receiving store's delivery |
| List picking rows | GET | `/v1/picking-order-items` | `~where(status=New)` for what is left to pick |
| Begin, finish, cancel a row | PATCH | `/v1/picking-order-items/{key}` | `{"actions": {"begin": true}}`; also `POST …/actions/{name}` |
| Delete a `New` row | DELETE | `/v1/picking-order-items/{key}` | `409` once begun |
| Read the picking records | GET | `/v1/picking-records` | `logistics:read` |

---

## Related Guides

- [Orders](orders.md) — the trade order itself, the purchasing fields, and the record-level return actions
- [A Purchase Order from Draft to Goods Receipt](../../guide/examples/purchase-orders.md) — one story, request by request: two orders, the supplier's dates, freight, duty, a fixed exchange rate, one delivery for both orders and its approval
- [A Store Transfer from Setup to Receipt](../../guide/examples/store-transfers.md) — one story, request by request: the receiving store set up, a transfer ordered, picked, sent and received through the order, and a second one sent in parts and received on the receiving store's deliveries
- [Replenishment and Order Proposals](replenishment.md) — replenishment rules, the order proposals computed from them, and the purchase orders placed from a buyer's decisions
- [From Replenishment Rule to Purchase Order](../../guide/examples/replenishment.md) — one story, request by request: a product's supplier and route, the rules, the proposals, the decision and the placed order
- [Calendars and Supply Routes](calendars-and-supply-routes.md) — time zones, calendars, and the schedule of a supply route
- [Stock](stock.md) — where the received units land, and stock levels
- [Exchange Rates](exchange-rates.md) — the rate that an order and a return read in another currency
- [Methods and Actions](../methods-and-actions.md) — the three ways to run an action, and what a call at an action's own address answers
- [Assortments](assortments.md) — suppliers as assortment owners, the supplier's article number and `primarySupplier` on an assortment context
- [Supplier Compliance](supplier-compliance.md) — manufacturer relationships, certification standards, certifications and site audits
- [Suppliers End to End](../../guide/examples/suppliers.md) — one story, request by request: the supplier, its contact person, the trade relationship, the factory and its compliance records, the first purchase orders, and the stores under the company's relationship
- [Trade Records](../trade-records.md) — the ledger's log of each move a delivery or return caused on the order; one record per `approve`, and the records do not name the delivery
- [Configuration Examples → Order Numbering Serials](../../guide/examples/configuration.md#order-numbering-serials-v1configroot-order) — the serials that number purchase orders, goods receipts and returns
- [Credentials → Scopes](../credentials.md#scope-names)
- [Common Gotchas 52–55](../common-gotchas.md#52-a-second-open-delivery-on-an-order-row-is-refused) — the four purchasing pitfalls
