# Orders Integration Guide: Trade Orders from External Systems

This guide provides a comprehensive template for integrating CommerceOS with order-placing systems (e-commerce platforms, EDI systems, B2B portals). It covers order creation, payment attachment, shipment handling, status tracking, webhooks, idempotency patterns, and production operations.

**Scopes:** `orders.sales:read`, `orders.sales:write`, `orders.payments:read` and `orders.payments:write` for orders and payments, `customers:read` for the supplier, customer and seller an order names, `products:read` for the products of its lines, `geo:read` for its currency, `deliveries:write` for receipts, `logistics:write` for shipment orders, `retail:read` for payment methods and the method of each payment, and `retail:write` for the key that creates the integration's own payment method (`POST /v1/payment-methods`), `advanced` for mapped types and sync webhooks, and `admin` for the OAuth2 clients of the webhooks and for naming a client on a webhook ([Before the Webhooks](#before-the-webhooks)). The tables are in [Credentials → Scope names](../credentials.md#scope-names).

---

## Executive Summary

Order integration is where commerce comes to life. When external order systems connect seamlessly with CommerceOS, you unlock:

- **Omnichannel fulfillment** — Orders from webshop, app, and B2B flow through one system
- **Stock that is visible** — an order created with `reservedUntil` reserves its units; no order is refused for lack of stock, so read `stockLevels` before you promise a delivery
- **Unified operations** — Warehouse staff see all orders in one place
- **Accurate financials** — Payment and order data stay synchronized
- **Customer visibility** — Order status flows back to customers

This guide provides a production-ready integration template with copy-paste payloads, sequence diagrams, and operational patterns.

---

## Table of Contents

1. [Business Value and ROI](#business-value-and-roi)
2. [Data Model Overview](#data-model-overview)
3. [Identifier Strategy](#identifier-strategy)
4. [Integration Architecture](#integration-architecture)
5. [Phase 1: Order Creation](#phase-1-order-creation)
6. [Phase 2: Payment Handling](#phase-2-payment-handling)
7. [Phase 3: Shipment Management](#phase-3-shipment-management)
8. [Phase 4: Status Synchronization](#phase-4-status-synchronization)
9. [Idempotency and Error Recovery](#idempotency-and-error-recovery)
10. [Webhook Configuration](#webhook-configuration)
11. [Batch Sizes, Peak Traffic and Monitoring](#sla-and-throughput-guidance)
12. [Production Checklist](#production-checklist)
13. [Copy-Paste Payload Reference](#copy-paste-payload-reference)

---

## Business Value and ROI

### Quantifiable Benefits

| Benefit | How CommerceOS Enables It |
|---------|---------------------------|
| **Reservations** | An order created with `reservedUntil` reserves its units until that time. The orders of this guide carry none |
| **Faster fulfillment** | Unified order queue, with fulfilment read on the trade order's `status` |
| **Payment accuracy** | Payment records linked to orders |
| **Customer satisfaction** | Status webhooks enable proactive updates |
| **Operational visibility** | Status progression and event timestamps |

### Integration Cost vs Value

The investment in proper order integration pays off through:

1. **Stock accuracy** — every order moves the stock it sells from
2. **Operational efficiency** — Staff work from one system
3. **Customer trust** — Reliable delivery promises
4. **Financial integrity** — Orders and payments reconcile automatically

---

## Data Model Overview

### Order Entity Relationships

```
Trade Order
  ├── supplier (Agent) ─────────── Company providing goods
  ├── customer (Agent) ─────────── Company/person receiving goods
  ├── sellers (Agent[]) ────────── The store fulfilling the order (exactly one)
  ├── currency (Currency) ──────── Transaction currency
  ├── items (OrderItem[]) ──────── Line items
  │     ├── product (Product) ──── Product reference
  │     ├── quantity / instances ── Count or serialized units
  │     └── amounts (calculated) ── Unit and line totals
  ├── payments (Payment[]) ──────── Payment records
  ├── shipments (Shipment[]) ────── Shipment orders; `[]` on an order fulfilled with `tryFulfill`
  ├── deliveryAddresses ─────────── Shipping addresses
  └── invoiceAddresses ──────────── Billing addresses
```

### Order Status Lifecycle

Trade order status is a read-only string array that reflects the current state of the order. Common statuses include `New` and `Committed`. Item-level status details track fulfillment progress per item.

```
┌───────────┐
│    New    │   Order created
└─────┬─────┘
      │
      │ tryApprove
      ▼
┌───────────┐   tryCancel    ┌───────────┐
│ Committed │ ──────────────►│ Cancelled │
└─────┬─────┘                └───────────┘
      │
      └─── tryFulfill ─────────────────► ┌───────────┐
                                         │ Fulfilled │  units leave the seller's stock and place; no shipment order
                                         └───────────┘
```

**Note:** Stock reservation is controlled via the `reservedUntil` field on orders or items. Setting `reservedUntil` reserves stock until the specified time **and** moves the order/item status to `Reserved`. Give it when the order is created (see [Click-and-Collect Order](../working-with/orders.md#click-and-collect-order)): a `PATCH` of `reservedUntil` on an order that exists answers `200` and the order stays `New` with `reservedUntil` `null`. `tryFulfill` fulfils the order directly and creates no shipment order. A shipment order is a separate resource with its own `status`, a list (`["Acquired"]` on one made when a store transfer is received, `[]` on one made by a `POST`), and one action, `release`; no trade order action creates one. See [Shipment Orders](#shipment-orders).

### Status Reference

| Status | Description | Actions Available |
|--------|-------------|-------------------|
| `New` | Just created, awaiting approval | `tryApprove`, `tryFulfill`, `changeDeliveryAddress`, `changeInvoiceAddress` |
| `Reserved` | Stock reserved (via `reservedUntil`) | `tryApprove`, `tryFulfill`, `createPayment`, `createWalletPayment`, `changeDeliveryAddress`, `changeInvoiceAddress` |
| `Committed` | Approved, ready for fulfillment | `tryFulfill`, `createPayment`, `createWalletPayment`, `tryCancel`, `cancelRemainder`, `cancelItems`, `reversePayment` |
| `Cancelled` | Order cancelled | (terminal state) |
| `Unreserved` | Reservation released: a reservation that ran out, or a pay-later order cancelled at the till | `tryFulfill` |
| `Fulfilled` | Delivered | `commitReturn` |
| `ReturnCommitted`, `ReturnFulfilled`, `ReturnCancelled` | A return of fulfilled units: see [Working with Orders → Status Reference](../working-with/orders.md#status-reference) | `fulfillReturn`, `cancelReturn` on `ReturnCommitted` |

> **Note:** `tryCancel` only works on an order that is wholly `Committed`; a partly fulfilled order takes `cancelRemainder` (the open rest of every line) or `cancelItems` (a target per line). A cancel action that cannot cancel answers `400`: `tryCancel` on any order that is not wholly `Committed`, `cancelRemainder` when nothing is approved and not yet delivered, `cancelItems` when the target asks for more and no unit is left. Read `status` before a retry. See [What the Cancel Actions Answer](../working-with/orders.md#what-the-cancel-actions-answer). Address changes are only allowed on `New` or `Reserved` orders: on a `Committed` order the action answers `200` and the address stays as it was, so read it back.
>
> **Record payments on an approved or a reserved order.** On a `Reserved` order `createPayment` and `createWalletPayment` are settled against the order: the payment is in `payments`, `balanceAmount` goes to `"0"`, and both read the same after `tryApprove`. On a `New` order neither is. `createPayment` answers `200` and records a payment order, the order's `payments` stays `[]`, and after approval `balanceAmount` reads the full amount as owed. `createWalletPayment` answers `200` and takes the amount off the wallet, and the order's `payments` stays `[]` all the same: the customer's card is charged and the order is not paid. Approve first, then pay. See [Phase 2: Payment Handling](#phase-2-payment-handling).

**Item-Level Status:**
Each item has `statusDetails`, one row per phase the line is split across, each carrying the quantity in that phase — so a line of 3 with 2 delivered reads `[{"quantity":"2","status":"Fulfilled"},{"quantity":"1","status":"Committed"}]`. This is what makes partial fulfilment measurable rather than just visible: the order-level `status` array tells you *which* phases are in play, and only `statusDetails` tells you how much is in each. See [Per-Line Status Breakdown](../working-with/orders.md#per-line-status-breakdown-statusdetails).

**Actions Reference:**

| Action | Description |
|--------|-------------|
| `tryApprove` | Approve the order (New → Committed) |
| `tryFulfill` | Fulfills all eligible items (committing `New`, `Reserved` and `Unreserved` items first as needed) and moves the physical units from each item's source place to its destination place |
| `tryCancel` | Cancel the order; the money paid towards the cancelled units is credited back on its payments, or the call is refused when that refund belongs in the POS |
| `cancelRemainder` | Cancel the committed, not yet fulfilled part of every item |
| `cancelItems` | Cancel part of an approved order, per item, to a target `cancelledQuantity` |
| `createPayment` | Record a payment against the order; `amount` defaults to what is still owed |
| `reversePayment` | Refund part of a payment, referenced to that payment, for units released without a credit |
| `createWalletPayment` | Create a payment using a wallet (gift card, store credit, voucher) |
| `commitReturn` | Commit a customer return for one or more items |
| `fulfillReturn` | Fulfill a previously-committed return |
| `cancelReturn` | Cancel a previously-committed return |
| `changeInvoiceAddress` | Update invoice address |
| `changeDeliveryAddress` | Update delivery address |

### Required Fields for Order Creation

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `identifiers` | object | No | Namespaced external IDs. Without one the order has only its `key`, and a retry of the create makes a second order: send your own identifier |
| `supplier` | AgentRef | Yes | Company selling the goods |
| `customer` | AgentRef | Yes | Customer receiving the goods |
| `sellers` | AgentRef[] | Yes | The store fulfilling the order (exactly one) |
| `currency` | CurrencyRef | Yes | Transaction currency |
| `items` | OrderItem[] | Yes | Line items (non-empty) |

---

## Identifier Strategy

### Recommended: Source System Identifier

Use your order system's native order ID:

```json
{
  "identifiers": {
    "com.acme.order-id": "WEB-2024-123456"
  }
}
```

Every entry of `identifiers` names one order. A value that several orders share, such as a channel, is not an identifier. A `PUT` at the order's own address, as this guide creates its orders, still creates each order that carries such a value, but a write to the collection does not: when one order carries the value, `POST /v1/trade-orders` with one object carrying it answers `409` `This resource, or a resource with these identifiers, already exists.` and creates nothing, and the same object in a list answers `200` and overwrites that order, which takes the new order identifier and no longer answers under its own. When two orders carry the value, the `POST` answers `409` `More than one 'trade order' carries the used identifier, so it names none of them.` Carry the channel in a label ([Working with Orders → Labels](../working-with/orders.md#labels)) or in the prefix of the order identifier, and select by that.

### Namespace Convention

| System | Namespace | Example |
|--------|-----------|---------|
| Webshop | `com.acme.webshop-order` | `WEB-2024-123456` |
| B2B Portal | `com.acme.b2b-order` | `B2B-PO-98765` |
| EDI | `com.acme.edi-order` | `EDI-850-2024-001` |
| Mobile App | `com.acme.app-order` | `APP-2024-789012` |

### Idempotency via Identifier

The order identifier is your idempotency key:

```bash
# First request creates the order
PUT /v1/trade-orders/com.acme.order-id=WEB-2024-123456
{ ... order payload ... }

# Retry (network failure recovery) — same identifier, same result
PUT /v1/trade-orders/com.acme.order-id=WEB-2024-123456
{ ... order payload ... }
```

Both answer `200` with the order under the same `key`, and the retry adds no line. See [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md) for the pattern on every kind of write.

---

## Integration Architecture

### Data Flow Pattern

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        Order Source Systems                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐                │
│  │ Webshop  │  │ B2B      │  │  EDI     │  │ Mobile   │                │
│  │          │  │ Portal   │  │          │  │  App     │                │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘                │
└───────┼─────────────┼─────────────┼─────────────┼──────────────────────┘
        │             │             │             │
        └─────────────┼─────────────┼─────────────┘
                      │             │
                      ▼             ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      Integration Layer                                   │
│  ┌────────────────┐  ┌────────────────┐  ┌──────────────────────────┐  │
│  │ Order Mapping  │  │ Idempotency    │  │ Status Callbacks         │  │
│  └───────┬────────┘  └───────┬────────┘  └───────────┬──────────────┘  │
└──────────┼───────────────────┼───────────────────────┼─────────────────┘
           │                   │                       │
           ▼                   ▼                       ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         CommerceOS                                       │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐ │
│  │ Trade Orders │  │   Payments   │  │  Shipments   │  │   Stock     │ │
│  └──────────────┘  └──────────────┘  └──────────────┘  └─────────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
```

### Typical Order Flow

```
External System                    CommerceOS
      │                                │
      │  1. PUT /trade-orders/{id}     │
      │ ───────────────────────────────►
      │                                │ Create order (status: New)
      │  2. Response: order created    │
      │ ◄───────────────────────────────
      │                                │
      │  3. PATCH /actions             │
      │     {tryApprove: true}         │
      │ ───────────────────────────────►
      │                                │ Approve → Committed
      │  4. Response: approved         │
      │ ◄───────────────────────────────
      │                                │
      │  5. PATCH /actions             │
      │     {createPayment: {...}}     │
      │ ───────────────────────────────►
      │                                │ Record payment
      │  6. Response: payment recorded │
      │ ◄───────────────────────────────
      │                                │
      │                                │ (Warehouse picks & ships)
      │                                │
      │  7. PATCH /actions             │
      │     {tryFulfill: true}         │
      │ ───────────────────────────────►
      │                                │ Fulfil → Fulfilled
      │  8. Webhook: order status      │
      │ ◄───────────────────────────────
```

Track fulfilment on the trade order: its `status` and `statusDetails`, its trade records, or the status webhook selected by time. A shipment webhook applies only where shipment orders exist: an order fulfilled with `tryFulfill` reads `shipments` `[]`, and a `POST` to `/v1/shipment-orders` makes an identifier shell with nothing of the body. See [Working with Orders → Where Shipment Orders Come From](../working-with/orders.md#where-shipment-orders-come-from).

---

## Phase 1: Order Creation

### Basic Order

```bash
PUT /v1/trade-orders/com.acme.order-id=WEB-2024-123456
Content-Type: application/json

{
  "identifiers": {
    "com.acme.order-id": "WEB-2024-123456"
  },
  "supplier": {"identifiers": {"com.acme.company-id": "ACME-RETAIL"}},
  "customer": {"identifiers": {"com.acme.customer-id": "CUST-001"}},
  "sellers": [{"identifiers": {"com.acme.store-id": "WAREHOUSE-MAIN"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.acme.sku": "WIDGET-001"}},
      "quantity": 2
    }
  ]
}
```

The answer is `200` with the order, `status` `["New"]`. The examples of this guide assume what a tenant needs before its first order: the supplier company, the seller store with that company as its `owner`, the customer, and products with a VAT class and a price (see [Working with Products](../working-with/products.md), [Working with Prices](../working-with/prices.md) and [Working with VAT](../working-with/vat.md)). Their amounts assume `WIDGET-001` at 199.00 and `GADGET-002` at 99.50 including VAT, so this order totals 398.00 and the next one 497.50. `currency` is required: an order without it is refused with `400`.

### Order with Full Details

> **Note:** `deliveryAddresses` and `invoiceAddresses` each take a list of at most one address, in the create body and in a `PATCH` or `PUT` of the order while it is `New` or `Reserved`. The address is applied to the order and to all its lines; on any later status the write is ignored, and two addresses are refused with `400` `A trade order supports at most one delivery address.` The `changeDeliveryAddress` / `changeInvoiceAddress` actions do the same for one address and are shown below as the alternative. An order created without them reads the customer's main address as its delivery address when the customer has one, and no invoice address.

```bash
# Create the order with its addresses
PUT /v1/trade-orders/com.acme.order-id=WEB-2024-123457
Content-Type: application/json

{
  "identifiers": {
    "com.acme.order-id": "WEB-2024-123457"
  },
  "supplier": {"identifiers": {"com.acme.company-id": "ACME-RETAIL"}},
  "customer": {"identifiers": {"com.acme.customer-id": "CUST-002"}},
  "sellers": [{"identifiers": {"com.acme.store-id": "WAREHOUSE-MAIN"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "deliveryAddresses": [
    {"line1": "Delivery Street 123", "line2": "Apt 4B", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}
  ],
  "invoiceAddresses": [
    {"line1": "Invoice Street 456", "postalCode": "11133", "cityName": "Stockholm", "countryCode": "SE"}
  ],
  "items": [
    {
      "identifiers": {"com.acme.line-id": "WEB-2024-123457-1"},
      "product": {"identifiers": {"com.acme.sku": "WIDGET-001"}},
      "quantity": 2
    },
    {
      "identifiers": {"com.acme.line-id": "WEB-2024-123457-2"},
      "product": {"identifiers": {"com.acme.sku": "GADGET-002"}},
      "quantity": 1
    }
  ]
}
```

```bash
# Alternative: set the delivery address via action
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123457/actions
{
  "changeDeliveryAddress": {
    "line1": "Delivery Street 123",
    "line2": "Apt 4B",
    "postalCode": "11122",
    "cityName": "Stockholm",
    "countryCode": "SE"
  }
}
```

```bash
# Alternative: set the invoice address via action
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123457/actions
{
  "changeInvoiceAddress": {
    "line1": "Invoice Street 456",
    "postalCode": "11133",
    "cityName": "Stockholm",
    "countryCode": "SE"
  }
}
```

Each action answers `200` with `{"@type": "trade order actions"}`; read the addresses back with `~just(deliveryAddresses,invoiceAddresses)`.

### Order with Instance Tracking (Mobile Devices)

For serialized products, use `instances` instead of `quantity`. The products carry an `instanceType` (`MobileDevice`, `MobilePlan`); see [Working with Orders → Instance Tracking Rules](../working-with/orders.md#instance-tracking-rules):

```bash
PUT /v1/trade-orders/com.acme.order-id=WEB-2024-MOBILE-001
Content-Type: application/json

{
  "identifiers": {"com.acme.order-id": "WEB-2024-MOBILE-001"},
  "supplier": {"identifiers": {"com.acme.company-id": "ACME-MOBILE"}},
  "customer": {"identifiers": {"com.acme.customer-id": "CUST-003"}},
  "sellers": [{"identifiers": {"com.acme.store-id": "STORE-CENTRAL"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.acme.sku": "IPHONE-16-PRO"}},
      "instances": [{"imei": "359876543210123"}]
    },
    {
      "product": {"identifiers": {"com.acme.sku": "PLAN-UNLIMITED"}},
      "instances": [{"phoneImei": "359876543210123"}]
    },
    {
      "product": {"identifiers": {"com.acme.sku": "CASE-IPHONE-16"}},
      "quantity": 1
    }
  ]
}
```

**Critical: Instance Order Rule**
MobileDevice items must appear **before** MobilePlan items that reference them via `phoneImei`.

### Multi-Seller Order

An order has exactly one seller. When items ship from different locations, create one order per store:

```bash
PUT /v1/trade-orders/com.acme.order-id=WEB-2024-MULTI-001-NORTH
Content-Type: application/json

{
  "identifiers": {"com.acme.order-id": "WEB-2024-MULTI-001-NORTH"},
  "supplier": {"identifiers": {"com.acme.company-id": "ACME-RETAIL"}},
  "customer": {"identifiers": {"com.acme.customer-id": "CUST-004"}},
  "sellers": [
    {"identifiers": {"com.acme.store-id": "WAREHOUSE-NORTH"}}
  ],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.acme.sku": "BULKY-ITEM"}},
      "quantity": 1
    }
  ]
}
```

Send the second order (`WEB-2024-MULTI-001-SOUTH`, seller `WAREHOUSE-SOUTH`, the `SMALL-ITEM` line) the same way. One order naming both stores in `sellers` is refused with `400` and nothing is created:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Could not create order: Several parties given; a trade needs exactly one."
}
```

See [Working with Orders → Order with Multiple Sellers](../working-with/orders.md#order-with-multiple-sellers).

### B2B Order (Purchase Order)

For purchase orders where you are the buyer. **The store that receives the goods is the `customer`** — a company as customer completes the flow but puts nothing into any store's stock. `unitAmountExclVat` is your purchase price, and each line carries an identifier of your own so the receipt can name it:

```bash
PUT /v1/trade-orders/com.acme.order-id=PO-2024-001
Content-Type: application/json

{
  "identifiers": {"com.acme.order-id": "PO-2024-001"},
  "supplier": {"identifiers": {"com.acme.supplier-id": "SUPPLIER-XYZ"}},
  "customer": {"identifiers": {"com.acme.store-id": "STORE-NORTH"}},
  "sellers": [{"identifiers": {"com.acme.supplier-id": "SUPPLIER-XYZ"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "requestedArrivalTime": "2026-10-01T08:00:00.000Z",
  "items": [
    {
      "identifiers": {"com.acme.order-line": "PO-2024-001-1"},
      "product": {"identifiers": {"com.acme.sku": "RAW-MATERIAL-001"}},
      "quantity": "1000",
      "unitAmountExclVat": "12.50"
    }
  ]
}
```

Approve it with `tryApprove` as for any order; approving a purchase order moves no stock. A receipt against an order that is not approved is refused with `400` `Could not add delivery item from order item: The source item has no product instance in an eligible status.` A line's price is settable only while the line is `New`; lines are added and removed while the order is unapproved, and a quantity is changed by removing the line and adding another.

`requestedArrivalTime` is one of four dates on an order and on each of its rows. The other three are `confirmedArrivalTime` (the arrival date the supplier commits to), `expectedDepartureTime` and `expectedArrivalTime`. A date written on the order is set on every row, a row may be given its own, and the order then reads the earliest of its rows' dates. Write the supplier's confirmation into `confirmedArrivalTime` and the date you plan with into `expectedArrivalTime`. See [Working with Orders → The Four Dates](../working-with/orders.md#the-four-dates).

**Receiving.** When the goods arrive, book the receipt as a delivery. An integration that already knows the counted quantities (a WMS, a checked despatch advice) does it in one request — the bare delivery shape with lines naming the order lines, and `approve` in the same body:

```bash
POST /v1/deliveries
Content-Type: application/json

[{
  "identifiers": {"com.acme.receipt-id": "GR-2024-001", "sendersId": "DN-88213"},
  "sender": {"identifiers": {"com.acme.supplier-id": "SUPPLIER-XYZ"}},
  "receiver": {"identifiers": {"com.acme.store-id": "STORE-NORTH"}},
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {"orderItem": {"identifiers": {"com.acme.order-line": "PO-2024-001-1"}}, "quantity": "980"}
  ],
  "actions": {"approve": true}
}]
```

The 980 units land in the store's stock; the order reads `["Committed", "Fulfilled"]` with `deliveryDiscrepancy: ["Underdelivery"]` and 20 still `Committed` for a later delivery. Always send your own identifier on the delivery — a retry without one creates a second document expecting the same goods. See [Working with Purchasing → A Receipt in One Request](../working-with/purchasing.md#a-receipt-in-one-request) and [Safe Receiving](../working-with/purchasing.md#safe-receiving).

---

## Phase 2: Payment Handling

### Payment via Order Action

Record payments using the order actions endpoint, on an order that is approved ([Approve Order](#approve-order-commit-stock)) or reserved: a payment recorded while the order is `New` is not settled against it.

```bash
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123456/actions
Content-Type: application/json

{
  "createPayment": {
    "transactionId": "STRIPE-PI-abc123xyz",
    "timestamp": "2024-12-15T14:32:00Z",
    "method": {"identifiers": {"methodId": "com.acme.card"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "amount": 398.00
  }
}
```

The answer is `200` with `{"@type": "trade order actions"}`; the order then reads the payment in `payments` and `balanceAmount` `"0"`. An `amount` beyond what is owed is refused with `400` `Amount exceeds the unpaid amount (398).`, and nothing is recorded. Without `amount` the payment is what is still owed. See [Working with Orders → Create Payment](../working-with/orders.md#create-payment).

### Split Payment (Multiple Methods)

On the approved order of [Order with Full Details](#order-with-full-details) (`tryApprove` first, as for one payment):

```bash
# First payment: store credit, for the order's last line
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123457/actions
{
  "createPayment": {
    "transactionId": "CREDIT-SC-001",
    "timestamp": "2024-12-15T14:32:00Z",
    "method": {"identifiers": {"methodId": "com.heads.store-credit"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [{"identifiers": {"com.acme.line-id": "WEB-2024-123457-2"}}]
  }
}

# Second payment: card, what is still owed
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123457/actions
{
  "createPayment": {
    "transactionId": "STRIPE-PI-def456",
    "timestamp": "2024-12-15T14:32:30Z",
    "method": {"identifiers": {"methodId": "com.acme.card"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}}
  }
}
```

The first payment names the order's last line in `items` and the second is bare; without `amount` a payment is what is still owed on its lines, or on the whole order. Paid this way the order reads `balanceAmount` `"0"` after the second payment, and a third call answers `400` `Nothing to pay: nothing is owed on the listed items.`

> **A second payment on an order may not be counted in `balanceAmount`.** The order then keeps reading an amount owed and takes payments beyond its total, and a cancellation credits less than was debited. After a split payment read `payments` and add up `debitedAmount`; do not rely on `Nothing to pay`. After `tryCancel` read each payment order's `creditedAmount`.

A split by `amount` is not counted: an order of one line and a total of 497.50, paid by `amount` 100 and then `amount` 397.50 without `items`, answers `200` twice and records both payments, and then reads `balanceAmount` `"-100"`. Nor is a split whose first payment covers the first line. See [Working with Orders → Split Payments](../working-with/orders.md#split-payments).

### Payment Methods

Payment method identifiers are namespaced. Query `/v1/payment-methods` to get the valid method IDs for your installation: a tenant holds the methods that were created on it, and a method is created with `POST /v1/payment-methods` (see [Configuration Examples → Payment Methods](../../guide/examples/configuration.md#payment-methods)). Name a method that exists in every `createPayment`: a `methodId` that no method has is not refused: with a key that may write payment methods the action answers `200` and creates a payment method with that id and no name. A method that belongs to a payment integration (`com.heads.swish`, `com.heads.klarna.ecommerce`, `com.heads.mock`, `com.heads.voucher` and the terminal methods) is refused with `400` `createPayment is not supported for payment methods associated with an integration.` `com.acme.card` in the examples of this guide is a method the integration creates first, with a key that holds `retail:write`. Under `retail:read` alone the `POST` answers `400` `Found no matching 'payment method' using this index. Check identifiers.` and no method is made. Examples of method IDs:

| Method ID | Description |
|-----------|-------------|
| `com.acme.card` | A card payment taken by the webshop; created with `POST /v1/payment-methods` |
| `com.heads.cash` | Cash payment |
| `com.heads.store-credit` | Store credit |
| `com.heads.wolt` | Wolt payment |
| `com.heads.klarna.ecommerce` | Klarna e-commerce; belongs to a payment integration, so `createPayment` refuses it |

> **Note:** Always query `GET /v1/payment-methods` to discover available payment methods and their configuration.

### Payment Orders

A payment order is what the trade order `createPayment` action records: one payment order per payment, with the order's customer as `payer`, the seller as `payee`, the amount as `limitAmount` and `status` `["Debited"]`.

```bash
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123456/actions
{
  "createPayment": {
    "transactionId": "STRIPE-PI-abc123xyz",
    "timestamp": "2024-12-15T14:32:00Z",
    "method": {"identifiers": {"methodId": "com.acme.card"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "amount": 398.00
  }
}
```

A payment is recorded with the `createPayment` action. `POST /v1/payment-orders` does not record one against an order.

To query payment orders associated with an order:

```bash
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123456~with(payments)
```

### Verify Payment Status

```bash
# Get order with payments
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123457~just(status,totalAmount,balanceAmount,payments~just(limitAmount,debitedAmount,creditedAmount,status))
```

The answer holds `totalAmount`, `balanceAmount` and one payment order per payment, each with its `limitAmount`, its `debitedAmount` and `"status": ["Debited"]`; decimals read as strings. The order is paid when the payments' `debitedAmount` add up to `totalAmount`. Do not conclude it from `balanceAmount` alone after a split payment: see [Split Payment](#split-payment-multiple-methods).

---

## Phase 3: Shipment Management

<a id="approve-order-commit-stock"></a>
### Approve Order

Approve the order before it is paid and fulfilled:

```bash
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123456/actions
{
  "tryApprove": true
}
```

**Effects of tryApprove:**
- Status changes to `Committed`
- Order is ready for fulfillment

**Preconditions:**
- Order must be in `New` or `Reserved` status
- A price is not a precondition: a line without a price reads `0` and is approved at 0. Read `totalAmount` before `tryApprove`
- Every line needs a VAT rate: the product carries a VAT class, and the addresses a `countryCode` whose VAT area has a rule for that class (see [Working with VAT](../working-with/vat.md))

The answer is `200` with `{"@type": "trade order actions"}`, and the order reads `status` `["Committed"]` and a negative `balanceAmount`, the amount owed, until it is paid. Approval does not wait for stock: an order for a product with none on hand is approved and fulfilled, and the store's stock level goes below zero. Read `stockLevels` before you promise a delivery.

**Note:** Stock reservation is controlled via `reservedUntil`. Setting `reservedUntil` reserves stock **and** moves status to `Reserved`. You can approve directly from either `New` or `Reserved` status.

### Fulfill the Order

```bash
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123456/actions
{
  "tryFulfill": true
}
```

`tryFulfill` fulfills every eligible item — committing `New`, `Reserved` and `Unreserved` items first as needed — and, for physical product instances, moves the units from each item's source place to its destination place: the sold units leave the seller's stock and its stock root's place and land on the buyer's place (its stock root, else the place of its main or delivery address, else a stock root made for the buyer). A web customer with no address is no exception: `physicalQuantity` at the seller's stock root goes down by the fulfilled quantity.

### Shipment Orders

`tryFulfill` fulfils the order directly and raises no shipment order, and `POST /v1/shipment-orders` does not create a usable shipment: a body carrying `sender`, `receiver`, `items` and the rest is **dropped**, and what comes back is an identifier shell with none of the members you sent. `createShipment` is not a trade order action: sending `{"createShipment": true}` is dropped — `200`, no shipment order. Outbound goods are booked as a delivery on `/v1/deliveries`.

A shipment order that CommerceOS makes when a store transfer is received has `sender` and `receiver` (both the receiving store), `source` and `destination` (stock places), `items` and two records, reads `["Acquired"]` at once, and names no order: its `orders` is `[]`, and `GET /v1/trade-orders/{id}/shipments` answers `[]`.

### Query Shipment Details

```bash
# Get shipments for an order
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123456~with(shipments)

# Get shipment with full details
GET /v1/shipment-orders/{shipment-key}~with(items,orders,status,records)
```

### Release Shipment

`release` is the only action a shipment order takes. On a shipment order made by a `POST` it answers `200` and changes nothing: `status` stays `[]` and no record is made.

```bash
PATCH /v1/shipment-orders/{shipment-key}/actions
{
  "release": true
}
```

### Partial Fulfillment

An order whose lines are in different phases, for example a purchase order received in part, reads every phase in `status` (`["Committed", "Fulfilled"]`). Track item-level status via the trade order's item status details:

```bash
# Get order with item-level fulfillment status
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123456~with(items~with(statusDetails,shipmentItems))

# One line's breakdown - reach the line with ~first; items/0 is a 404
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123456/items~first/statusDetails
```

For *why* each move happened — which action, when, and against which quantity — read the order's [trade records](../trade-records.md), which are the ledger's own log of the same events.

### Query Order Shipments

```bash
# Get order shipments
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123456/shipments

# Get order with shipments expanded
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123456~with(shipments)
```

---

## Phase 4: Status Synchronization

### Poll Order Status

```bash
# Get order status
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123456

# Response after Fulfill the Order (trimmed)
{
  "identifiers": {"com.acme.order-id": "WEB-2024-123456", …},
  …
  "status": ["Fulfilled"]
}
```

### Batch Status Check

```bash
# Get the orders of one channel with their status: the channel is a label on each order
GET /v1/trade-orders~where(labels~any(identifiers/com.acme.label-id=webshop))~take(100)
```

### Before the Webhooks

Each sync webhook of this guide names an `oauth2Client`, and reads and writes with the scopes of that client. A webhook asks the token endpoint for nothing and holds no token: each run reads the client's record, and takes from it the `scopes`, the `node` and the user that holds the client. Create the three clients before the first webhook, on the integration's user, a user with an `agent` ([Provisioning Users and Access](../../guide/provisioning-users.md) makes one; here it carries the identifier `com.acme.user-id=ORDER-SYNC`). The request takes the `admin` scope: under a key without it the answer is `404`.

```bash
POST /v1/users/com.acme.user-id=ORDER-SYNC/oauth2Clients
Content-Type: application/json

[
  {
    "identifiers": {"clientID": "order-status-push"},
    "scopes": ["orders.sales:write"],
    "node": {"identifiers": {"com.acme.company-id": "ACME-RETAIL"}}
  },
  {
    "identifiers": {"clientID": "order-created-webhook"},
    "scopes": ["geo:read", "orders.sales:read", "customers:read", "products:read"],
    "node": {"identifiers": {"com.acme.company-id": "ACME-RETAIL"}}
  },
  {
    "identifiers": {"clientID": "shipment-completed-webhook"},
    "scopes": ["logistics:write", "orders.sales:read"],
    "node": {"identifiers": {"com.acme.company-id": "ACME-RETAIL"}}
  }
]
```

`ACME-RETAIL` is the company the orders of this guide name as `supplier`; name your own company, which must exist before the request: a `node` whose identifier no company carries binds the client to a new agent and to no company ([What a write creates](../../guide/idempotent-writes.md#what-a-write-creates)). The answer is `200` with the three clients, each with its `scopes` list sorted, its `node` the company, `grants` `[]` and `isConfidential` `false`.

A webhook takes four things from its client:

- **`identifiers.clientID`**, the name the webhook's `oauth2Client` gives.
- **`scopes`**, which are all the webhook may read and write: the table below.
- **`node`**, the company or store the webhook acts within. Without it no run starts: the webhook stops with `when` `"never"` and the `error` `Webhook's oauth2Client has no node (tenant) set.`
- **The user that holds it.** A client that no user holds, because it was written at `/v1/oauth2-clients` or deleted under its user, stops the webhook the same way, with `Webhook's oauth2Client is not bound to a user. The OAuth2 client needs an owning user.`

`secret`, `grants` and `isConfidential` are for the token endpoint, and a webhook uses none of them, so these clients have none. A client that also asks for tokens of its own gets all three, with a secret that is kept: [OAuth2](../oauth2.md) says how such a client is made.

| Client | Scopes | What each scope is for |
|--------|--------|------------------------|
| `order-status-push` | `orders.sales:write` | Reads the trade orders and writes the `then.set` marker on each |
| `order-created-webhook` | `orders.sales:read`, `customers:read`, `products:read`, `geo:read` | `orders.sales:read` reads the trade orders and their items. `customers:read` reads the `customer` of each order, `products:read` the `product` of each item. `geo:read` reads the `currency` of each order: without it the orders are sent without `currency` |
| `shipment-completed-webhook` | `logistics:write`, `orders.sales:read` | `logistics:write` reads the shipment orders and writes the `then.set` marker on each. `orders.sales:read` reads the `orders` of each shipment order |

Under `orders.sales:read` alone, `order-status-push` sends the orders, reports success and writes no marker, so every run sends them again; `shipment-completed-webhook` does the same under `logistics:read`. A webhook keeps the client it names only when the key that writes it holds `admin` or `admin:read` beside `advanced`: under a key with `advanced` alone the write answers `200` and the webhook reads back with `oauth2Client` `null`. Read `oauth2Client` back after the write.

None of these selections uses `{api/v1/context/webhook/lastStart}`. A webhook that does needs a client that also holds `me`, `admin:read`, `admin`, or the scope of a config panel or of a key-value store: see [Sync Webhooks → Authorized Scopes](../sync-webhooks.md#authorized-scopes). The scope tables are in [Credentials → Scope names](../credentials.md#scope-names).

### Status Webhook (Push Model)

Configure CommerceOS to push status changes. First, create a mapped type for the transformation:

```bash
# Step 1: Create the mapped type
# Note: identifiers.mappedTypeName is the name field (no top-level "name")
PUT /v1/mapped-types/com.acme.mapped-type=order-status-map
{
  "identifiers": {
    "mappedTypeName": "com.acme.order-status-map",
    "com.acme.mapped-type": "order-status-map"
  },
  "active": true,
  "body": {
    "orderId": "identifiers/com.acme.order-id",
    "status": "status",
    "timestamp": "timestamp"
  }
}
```

```bash
# Step 2: Retrieve the mapped type's database key
GET /v1/mapped-types/com.acme.mapped-type=order-status-map~just(identifiers)
# Response includes: { "identifiers": { "key": "...", ... } }
```

```bash
# Step 3: Create the sync webhook referencing the mapped type by database key
PUT /v1/sync-webhooks/com.acme.sync-id=order-status-push
{
  "identifiers": {"com.acme.sync-id": "order-status-push"},
  "name": "Order Status Push",
  "description": "Push order status changes to webshop",
  "when": "api/v1/now/+=0:1:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/trade-orders~where(status=Committed,identifiers/com.acme.status-synced=null)~take(50)"
  },
  "map": {
    "identifiers": {"key": "<mapped-type-db-key>"}
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-webshop.example.com/api/orders/status",
      "auth": {
        "authorizationHeader": "Bearer YOUR_WEBHOOK_SECRET"
      }
    }
  },
  "then": {
    "set": {
      "identifiers": {
        "com.acme.status-synced": "'true'"
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "order-status-push"}},
  "verboseLogging": false
}
```

Each order is sent as its own `POST` with the mapped body, `{"orderId": "WEB-2024-123457", "status": ["Committed"], "timestamp": "…"}`, and after the `2xx` the order carries the identifier `com.acme.status-synced`, so the next run does not select it again.

> **Important:** Sync webhooks require referencing an existing **active** mapped type. The reference may name it by its database key (`identifiers.key`) or by an identifier of your own (`{"identifiers": {"com.acme.mapped-type": "order-status-map"}}`); the webhook reads back with the mapped type in `map`. Send the reference alone: a `body` inside the webhook's `map` is written to the mapped type it names.
>
> Four things decide whether this webhook sends anything; see [Sync Webhooks](../sync-webhooks.md):
>
> - **`out` is written as `{"http": {…}}`.** A request written flat, `"out": {"method": …, "url": …}`, is answered `200` and not stored: the webhook reads back `"out": {"@type": "webhook output"}` and has no target.
> - **The webhook needs an `oauth2Client`**, whose scopes are what it may read and write. [Before the Webhooks](#before-the-webhooks) creates the client. A webhook whose client does not reach the collection of `in.url` runs, reports success and sends nothing.
> - **A value in `then.set` is a selector, read from the receiver's answer.** A fixed text is written in single quotes inside the string, `"'true'"`. Written `"true"`, the run sends the order and then fails with `Error while executing: Type mismatch`; a bare word such as `"yes"` resolves to nothing, the identifier is not written, and every run sends the same orders again.
> - **The selection leaves out what was sent**, with `identifiers/com.acme.status-synced=null`. This webhook sends an order once, when it is wholly `Committed`. For a feed of the changes that move an order, select by time instead: [Pulling Changes Without Losing Any](../../guide/pulling-changes.md); [step 1](../../guide/pulling-changes.md#step-1--pick-the-route-and-its-mode) says which writes move it.

### Status Mapping to External System

| CommerceOS Status | Webshop Status | Customer Message |
|-------------------|----------------|------------------|
| New | pending | Order received |
| Reserved | confirmed | Order confirmed, awaiting pickup (placed at the till, pay later) |
| Committed | confirmed | Order confirmed, preparing |
| Fulfilled | delivered | Order delivered |
| Cancelled | cancelled | Order cancelled |
| Unreserved | cancelled | Order cancelled (at the till) |

`status` is a list: a partly fulfilled order reads `["Committed", "Fulfilled"]`, and an order with a return carries `ReturnCommitted`, `ReturnFulfilled` or `ReturnCancelled` beside or in place of `Fulfilled`. Map the list, not one value.

Two of those rows come from the till rather than from the API. A customer order the cashier places with **pay later** is `Reserved` — no expiry, no payment yet, `balanceAmount` negative — until the customer collects it at the line's `seller` store, when the till takes the payment and the order goes `Fulfilled`. The same order cancelled at the till reads `Unreserved`, not `Cancelled`; `tryCancel` from the API leaves a `Reserved` order untouched. On an `Unreserved` order `tryApprove` answers `200` and changes nothing, while `tryFulfill` commits and fulfils it in one call: an integration that treats `Unreserved` as cancelled must not send `tryFulfill` for it. Read the delivery mode off each line's `deliveryAddresses` (`[]` = collect in store, one address = ship to customer), and only `tryFulfill` the shipped ones. Every open cart at a till is also a `New` order, without a `suppliersId` — filter with `~where(identifiers/suppliersId)` before mapping `New` to "pending". See [Working with Orders → Orders Placed at the Till](../working-with/orders.md#orders-placed-at-the-till-collect-in-store-and-ship-to-customer).

**Shipment-Based Status Mapping:**

This mapping applies only where shipment orders exist. An order made and fulfilled as this guide shows reads `shipments` `[]`: for it, map the trade order's status above. See [Working with Orders → Where Shipment Orders Come From](../working-with/orders.md#where-shipment-orders-come-from). Where an installation has shipment orders, query those associated with the trade order:

| Shipment Status | Webshop Status | Customer Message |
|-----------------|----------------|------------------|
| `Acquired` | delivered | Order delivered |

> **Note:** `status` is a list. A shipment order made when a store transfer is received reads `["Acquired"]`; one made by a `POST` reads `[]`. Only the `release` action is exposed via the API; there are no `ship` or `deliver` actions.

---

## Idempotency and Error Recovery

### Idempotent Order Creation

Use PUT with the order identifier for safe retries:

```bash
# Request 1: Creates order
PUT /v1/trade-orders/com.acme.order-id=WEB-2024-123456
{ ... order payload ... }

# Response: 200 OK, the order with status ["New"]

# Request 2 (retry after network timeout): Updates existing order
PUT /v1/trade-orders/com.acme.order-id=WEB-2024-123456
{ ... same payload ... }

# Response: 200 OK (same key, same lines: order unchanged if payload identical)
```

The status does not tell a create from a retry: both are `200`. See [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md).

### Check Before Create Pattern

For POST operations or when you need to verify:

```bash
# Check if order exists
GET /v1/trade-orders/com.acme.order-id=WEB-2024-123456

# If 200 with the body null: no order has the identifier, create it
# If 200 with an order: it already exists, check status
```

An identifier that names no order is not a `404`: the answer is `200` and the body is `null`.

### Payment Idempotency

`createPayment` is idempotent on the pair (`method`, `transactionId`). A retry with the same `transactionId` under the same payment method is a **silent no-op** — no duplicate payment, no error, no side effects:

```bash
# First attempt
PATCH /v1/trade-orders/com.acme.order-id=WEB-2024-123456/actions
{
  "createPayment": {
    "transactionId": "STRIPE-PI-abc123xyz",
    "timestamp": "2024-12-15T14:32:00Z",
    "method": {"identifiers": {"methodId": "com.acme.card"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "amount": 398.00
  }
}

# Retry after network blip — same transactionId + same method = no-op
# Other args (amount, items, currency, timestamp, ...) are NOT compared.
# If you need to detect a clash, look up the existing payment yourself:
#   GET /v1/payment-orders~where(identifiers/processorsId/id=STRIPE-PI-abc123xyz)
```

**Notes:**
- The idempotency key is the pair (`method`, `transactionId`). The same `transactionId` under two different methods produces two distinct payments.
- A payment sent while the order was still `New` uses up its `transactionId`: the same `transactionId` sent again after approval is the no-op, and the order stays unpaid. Send the payment on the approved order under a `transactionId` that is not used yet.
- The transaction ID is read on the payment order as `identifiers.processorsId.id`; `~where(transactionId=…)` on `/v1/payment-orders` is `400` `Invalid where key 'transactionId': field not found`.
- A request without `transactionId` is still rejected (`"Payment transaction ID is required."`) and cannot benefit from idempotent retry.
- Integration-backed payment methods are still rejected even on retry — the integration check runs before the idempotency check.
- The sibling `createWalletPayment` action has its own semantics and is not covered by this contract.

See [Retry and idempotency](../working-with/orders.md#create-payment) on the canonical reference for the full contract.

### Error Recovery Matrix

| Scenario | Detection | Recovery |
|----------|-----------|----------|
| Network timeout on order create | No response | Retry PUT (idempotent) |
| Network timeout on payment | No response | Retry with same transactionId |
| Order rejected (400) | Error response | Fix payload, retry |
| Item out of stock | Not refused: read the product's `stockLevels` | Cancel order, notify customer |
| Cancel action refused (400) | `details` says why | Read `status`, then `cancelRemainder` or `cancelItems` |
| Payment failed | Payment provider error | Retry or request new payment |

### Retry Strategy

```
Retry 1: Immediate
Retry 2: 1 second delay
Retry 3: 2 seconds delay
Retry 4: 5 seconds delay
Retry 5: 10 seconds delay
After 5 retries: Send to dead letter queue
```

### Dead Letter Handling

For orders that fail after all retries:

1. Log full request/response
2. Store in dead letter table
3. Alert operations team
4. Manual review and resolution
5. Replay after fix

---

## Webhook Configuration

### Order Created → External System

```bash
PUT /v1/sync-webhooks/com.acme.sync-id=order-created-webhook
{
  "identifiers": {"com.acme.sync-id": "order-created-webhook"},
  "name": "New Order Notification",
  "description": "Notify external systems of new orders",
  "when": "api/v1/now/+=0:1:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/trade-orders~where(status=New)~take(50)"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-system.example.com/webhooks/orders/new",
      "auth": {
        "clientCredentials": {
          "tokenUrl": "https://your-system.example.com/oauth/token",
          "client_id": "YOUR_CLIENT_ID",
          "client_secret": "YOUR_CLIENT_SECRET",
          "scope": "orders.write"
        }
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "order-created-webhook"}},
  "verboseLogging": false
}
```

`out` is written as `{"http": {…}}` and the webhook runs as its `oauth2Client`, as in [Status Webhook (Push Model)](#status-webhook-push-model). This selection carries no marker, so every run sends the first 50 `New` orders again, open till carts among them: add a `then.set` marker and its filter as the status webhook does, or select by time ([Pulling Changes Without Losing Any](../../guide/pulling-changes.md)).

### Shipment Completed → Update External System

Track fulfilment on the trade order: its `status` and `statusDetails`, its trade records, or the status webhook selected by time ([Status Webhook (Push Model)](#status-webhook-push-model)).

The webhook of this section applies only where shipment orders exist. `tryFulfill` creates none: an order made and fulfilled as this guide shows has `shipments` `[]`, and this webhook selects nothing for it. See [Working with Orders → Where Shipment Orders Come From](../working-with/orders.md#where-shipment-orders-come-from). Where the installation has shipment orders, first create a mapped type:

```bash
# Step 1: Create the mapped type for shipment data
PUT /v1/mapped-types/com.acme.mapped-type=shipment-completed-map
{
  "identifiers": {
    "mappedTypeName": "com.acme.shipment-completed-map",
    "com.acme.mapped-type": "shipment-completed-map"
  },
  "active": true,
  "body": {
    "shipmentId": "identifiers/key",
    "orderId": "orders~first/identifiers/com.acme.order-id",
    "status": "status",
    "trackingUrl": "carriersTrackingUrl"
  }
}
```

`orderId` reaches the shipment's first order with `~first`. A position, as in `orders/0/…`, reads `null` in a mapped type.

```bash
# Step 2: Retrieve the mapped type's database key
GET /v1/mapped-types/com.acme.mapped-type=shipment-completed-map~just(identifiers)
# Response includes: { "identifiers": { "key": "...", ... } }
```

```bash
# Step 3: Create the sync webhook referencing the mapped type by database key
PUT /v1/sync-webhooks/com.acme.sync-id=shipment-completed-webhook
{
  "identifiers": {"com.acme.sync-id": "shipment-completed-webhook"},
  "name": "Shipment Completed Notification",
  "description": "Notify when shipments are completed",
  "when": "api/v1/now/+=0:2:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/shipment-orders~where(identifiers/com.acme.shipped-notified=null)~with(orders,status)~take(50)"
  },
  "map": {
    "identifiers": {"key": "<mapped-type-db-key>"}
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-webshop.example.com/webhooks/shipments/completed",
      "auth": {
        "authorizationHeader": "Bearer WEBHOOK_SECRET"
      }
    }
  },
  "then": {
    "set": {
      "identifiers": {
        "com.acme.shipped-notified": "'true'"
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "shipment-completed-webhook"}},
  "verboseLogging": false
}
```

The selection takes every shipment order that does not carry the marker, whatever its status: the receiver reads `status` in the body. After the `2xx` the shipment order carries `com.acme.shipped-notified` and the next run leaves it out.

### Webhook Security Best Practices

1. **Use HTTPS** — Always use secure endpoints
2. **Authenticate** — Use OAuth 2.0 or Bearer tokens
3. **Verify payloads** — Validate incoming webhook data
4. **Idempotent receivers** — Handle duplicate deliveries
5. **Respond quickly** — answer `2xx` as soon as the body is stored, and do the work afterwards

---

<a id="sla-and-throughput-guidance"></a>
## Batch Sizes, Peak Traffic and Monitoring

### Batch Sizes

A starting point, not a limit of the server:

| Operation | Batch Size |
|-----------|------------|
| Order queries | 50-100 per page |
| Bulk status updates | 100-500 per batch |
| NDJSON streaming | 1000+ items |

### Peak Traffic Handling

For high-traffic events (flash sales, Black Friday):

1. **Pre-create products and prices** before the event
2. **Use PUT for idempotency** — safe retries
3. **Batch status checks** instead of individual queries
4. **Configure webhooks** to push status updates

### Monitoring Recommendations

| Metric | Threshold | Action |
|--------|-----------|--------|
| Error rate | > 1% | Alert |
| Queue depth | > 1000 orders | Scale |
| Payment success rate | < 95% | Review payment provider |

---

## Production Checklist

### Pre-Launch

- [ ] **Identifier namespace** — Confirm namespace (e.g., `com.acme.order-id`), and that every key is **exactly three** dot-separated segments — a malformed key is refused with `400 failed coercion`; nothing is stored, so a retry creates no duplicate ([why](../overview.md#a-malformed-identifier-key-is-refused))
- [ ] **Field mapping** — Document external → CommerceOS mapping
- [ ] **Product setup** — All products exist with prices
- [ ] **Customer setup** — Customer records exist or create on first order
- [ ] **Payment methods** — Payment method identifiers configured

### Integration Setup

- [ ] **OAuth scopes** — Obtain scopes: `orders.sales:read`, `orders.sales:write`, `orders.payments:read`, `orders.payments:write`, `customers:read`, `products:read`, `geo:read`, `deliveries:write` when you book receipts, `logistics:write`, `retail:read`, `retail:write` for the key that creates the payment method, `advanced` and `admin`, as listed under the title. `GET /v1/scopes` lists what a key holds ([Checking what a key can do](../overview.md#checking-what-a-key-can-do-v1scopes))
- [ ] **Test environment** — Validate integration in staging
- [ ] **Idempotency** — Verify retry logic works correctly
- [ ] **Error handling** — Implement retry and dead letter logic

### Order Flow Validation

- [ ] **Create order** — Basic order creation works
- [ ] **Approve order** — Status transitions correctly
- [ ] **Add payment** — Payment recording works
- [ ] **Fulfil order** — `tryFulfill` fulfils eligible items; the sold units leave the seller's stock and its stock root's place
- [ ] **Cancel order** — Cancellation works

### Go-Live

- [ ] **Webhook endpoints** — External endpoints ready
- [ ] **Monitoring** — Order processing dashboards configured
- [ ] **Alerting** — Alerts for failures and delays
- [ ] **Runbook** — Document manual intervention procedures

### Post-Launch

- [ ] **Performance** — Monitor latency against your own baseline
- [ ] **Error rates** — Track and investigate failures
- [ ] **Reconciliation** — Verify order counts match between systems

---

## Copy-Paste Payload Reference

### Complete Order Creation

> **Note:** The addresses are set here with the actions, one request each. They can be sent in the create body instead, as `deliveryAddresses` and `invoiceAddresses` with one address each: see [Order with Full Details](#order-with-full-details).

```bash
# Step 1: Create the order
PUT /v1/trade-orders/com.acme.order-id=COMPLETE-ORDER-001
Content-Type: application/json

{
  "identifiers": {
    "com.acme.order-id": "COMPLETE-ORDER-001"
  },
  "supplier": {"identifiers": {"com.acme.company-id": "ACME-RETAIL"}},
  "customer": {"identifiers": {"com.acme.customer-id": "CUST-VIP-001"}},
  "sellers": [{"identifiers": {"com.acme.store-id": "WAREHOUSE-MAIN"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.acme.sku": "PREMIUM-WIDGET"}},
      "quantity": 2
    },
    {
      "product": {"identifiers": {"com.acme.sku": "ACCESSORY-PACK"}},
      "quantity": 1
    },
    {
      "product": {"identifiers": {"com.acme.sku": "EXTENDED-WARRANTY"}},
      "quantity": 1
    }
  ]
}
```

```bash
# Step 2: Set delivery address
PATCH /v1/trade-orders/com.acme.order-id=COMPLETE-ORDER-001/actions
{
  "changeDeliveryAddress": {
    "line1": "Storgatan 123",
    "line2": "Apt 4B",
    "postalCode": "11456",
    "cityName": "Stockholm",
    "regionName": "Stockholm",
    "countryCode": "SE"
  }
}
```

```bash
# Step 3: Set invoice address
PATCH /v1/trade-orders/com.acme.order-id=COMPLETE-ORDER-001/actions
{
  "changeInvoiceAddress": {
    "line1": "Fakturagatan 456",
    "postalCode": "11457",
    "cityName": "Stockholm",
    "countryCode": "SE"
  }
}
```

### Complete Payment Flow

```bash
# Step 1: Create order
PUT /v1/trade-orders/com.acme.order-id=PAYMENT-FLOW-001
{
  "identifiers": {"com.acme.order-id": "PAYMENT-FLOW-001"},
  "supplier": {"identifiers": {"com.acme.company-id": "ACME-RETAIL"}},
  "customer": {"identifiers": {"com.acme.customer-id": "CUST-002"}},
  "sellers": [{"identifiers": {"com.acme.store-id": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {"product": {"identifiers": {"com.acme.sku": "ITEM-001"}}, "quantity": 1}
  ]
}

# Step 2: Approve order
PATCH /v1/trade-orders/com.acme.order-id=PAYMENT-FLOW-001/actions
{
  "tryApprove": true
}

# Step 3: Record payment (ITEM-001 at 299.00 including VAT; an amount beyond what is owed is a 400)
PATCH /v1/trade-orders/com.acme.order-id=PAYMENT-FLOW-001/actions
{
  "createPayment": {
    "transactionId": "STRIPE-PI-complete123",
    "timestamp": "2024-12-15T14:35:00Z",
    "method": {"identifiers": {"methodId": "com.acme.card"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "amount": 299.00
  }
}
```

After step 3 the order reads `status` `["Committed"]`, one payment in `payments` and `balanceAmount` `"0"`.

### Complete Fulfillment Flow

```bash
# Fulfill the order: eligible lines are fulfilled, the units leave the seller's stock and its place. No shipment order is created
PATCH /v1/trade-orders/com.acme.order-id=PAYMENT-FLOW-001/actions
{
  "tryFulfill": true
}
```

> **Note:** `release` is the only action a shipment order takes. On a shipment order made by a `POST` it answers `200` and changes nothing: `status` stays `[]` and no record is made. `POST /v1/shipment-orders` creates only an identifier shell. There is no `createShipment` — sending it is dropped — and outbound goods are booked as a delivery on `/v1/deliveries`.

### Verification Queries

```bash
# Get order with full details
GET /v1/trade-orders/com.acme.order-id=COMPLETE-ORDER-001~with(payments,shipments)

# Get orders by channel: the channel is a label on each order
GET /v1/trade-orders~where(labels~any(identifiers/com.acme.label-id=webshop))~orderBy(timestamp:desc)~take(50)

# Get orders by status
GET /v1/trade-orders~where(status=Committed)~take(100)

# Get orders for customer
GET /v1/trade-orders~where(customer/identifiers/com.acme.customer-id=CUST-VIP-001)~take(50)

# Count orders by status
GET /v1/trade-orders~where(status=New)~count

# Get order payments
GET /v1/trade-orders/com.acme.order-id=COMPLETE-ORDER-001/payments

# Get order shipments
GET /v1/trade-orders/com.acme.order-id=COMPLETE-ORDER-001/shipments
```

### Cancel Order

A cancellation credits the money paid towards the cancelled units back on each of their payments by itself. It is refused with `400`, cancelling nothing, when such a payment was taken in a till, goes through a payment integration or came from a wallet — the refund is then made in the POS, or onto the wallet first (see [the refund gate](../working-with/orders.md#cancel-order-trycancel)).

```bash
# The whole order, while it is wholly Committed
PATCH /v1/trade-orders/com.acme.order-id=CANCEL-THIS-ORDER/actions
{
  "tryCancel": true
}

# The open rest of a partly fulfilled order
PATCH /v1/trade-orders/com.acme.order-id=PARTLY-SHIPPED/actions
{
  "cancelRemainder": true
}

# One line, to a target: at least 1 of this line Cancelled afterwards (idempotent — send the cumulative count on every poll)
# The line is named by its own identifier, given when the order was created
PATCH /v1/trade-orders/com.acme.order-id=PARTLY-SHIPPED/actions
{
  "cancelItems": {
    "items": [{ "identifiers": {"com.acme.line-id": "PARTLY-SHIPPED-2"}, "cancelledQuantity": "1" }]
  }
}
```

### Refund Payment

Units released without a credit — cancelled or returned through another channel — are refunded with `reversePayment`, referenced to the payment and idempotent on the refund's own `transactionId`; `amount` defaults to everything reversible on that payment:

```bash
PATCH /v1/trade-orders/com.acme.order-id=REFUND-ORDER/actions
{
  "reversePayment": {
    "payment": {"identifiers": {"processorsId": {"method": {"identifiers": {"methodId": "com.acme.card"}}, "id": "TXN-001"}}},
    "transactionId": "REFUND-001",
    "timestamp": "2024-12-16T10:00:00Z"
  }
}
```

A bare `reversePayment` after a cancellation that already credited the units is `400` `Nothing to reverse: no unit paid by this payment has been cancelled or returned.` A negative `createPayment` is an unreferenced payout that does not settle against the order; it is not a refund of a recorded payment. See [Refund Processing](../working-with/orders.md#refund-processing).

---

## Related Documentation

- [Working with Orders](../working-with/orders.md) — Detailed order field reference
- [Working with Purchasing](../working-with/purchasing.md) — Receiving a purchase order with deliveries, and returning to a supplier
- [Working with Products](../working-with/products.md) — Product setup for orders
- [Working with Prices](../working-with/prices.md) — Pricing configuration
- [Working with Stock](../working-with/stock.md) — Inventory management
- [Working with VAT](../working-with/vat.md) — VAT classes, areas and the rate an approval needs
- [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md) — Retries on every kind of write
- [Pulling Changes Without Losing Any](../../guide/pulling-changes.md) — A feed of changed orders, by request or as a sync webhook
- [Sync Webhooks](../sync-webhooks.md) — Webhook configuration
- [Pagination](../pagination.md) — Large result set handling
