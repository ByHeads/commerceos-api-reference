# Product Instances & Serial Number Tracking Guide

A comprehensive guide to product instance management in CommerceOS — covering serial number tracking, batch tracking, instance types, and how tracking interacts with stock adjustments, orders, receipts, stock counts, and stock transfers.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Stock & Inventory Guide](./stock-inventory-guide.md) | [Products & Catalog](./products.md) | [Orders & Fulfillment](./orders.md) | [Examples Index](../examples.md) | [Common Gotchas](../../reference/common-gotchas.md)

**Scopes.** What a key needs for the requests of this page:

| Collection | To read | To write |
|---|---|---|
| `/v1/products`, `/v1/batches` | `products:read` | `products:write` |
| `/v1/stock-adjustments`, `/v1/stock-adjustment-items`, `/v1/stock-transfers`, `/v1/stock-counts`, `/v1/stocks`, `/v1/stock-places` | `stock:read` | `stock:write` |
| `/v1/trade-orders` | `orders.sales:read` | `orders.sales:write` |
| `/v1/delivery-items` | `deliveries:read` | `deliveries:write` |
| `/v1/receipts` | `retail:read` | `receipts:write` |
| `/v1/stores` | `org:read` (the stores of the key's own organization), `supply-chains:write` (every store) | |

A stock adjustment, a stock transfer and an order name products, places and agents: the key needs a scope that reads each (`products:read`, `geo:read`, and `supply-chains:read` for one that reaches the agents) beside the scope it writes under.

---

## Table of Contents

- [Part 1: What Are Product Instances?](#part-1-what-are-product-instances)
- [Part 2: Setting Up Instance Types](#part-2-setting-up-instance-types)
  - [2.1 Using Artifact for Generic Serial-Tracked Products](#21-using-artifact-for-generic-serial-tracked-products)
  - [2.2 Using MobileDevice for Phones and Tablets](#22-using-mobiledevice-for-phones-and-tablets)
  - [2.3 Configuring Batch Tracking](#23-configuring-batch-tracking)
  - [2.4 Creating Batches](#24-creating-batches)
  - [2.5 Combining Serial Number and Batch Tracking](#25-combining-serial-number-and-batch-tracking)
- [Part 3: The serialNumber Field — A Universal Accessor](#part-3-the-serialnumber-field--a-universal-accessor)
- [Part 4: Working with Product Instances in Transactions](#part-4-working-with-product-instances-in-transactions)
  - [4.1 Stock Adjustments with Serial-Tracked Instances](#41-stock-adjustments-with-serial-tracked-instances)
  - [4.2 Stock Adjustments with Batch-Tracked Instances](#42-stock-adjustments-with-batch-tracked-instances)
  - [4.3 Trade Orders with Serial-Tracked Items](#43-trade-orders-with-serial-tracked-items)
  - [4.4 MobileDevice + MobilePlan Bundling](#44-mobiledevice--mobileplan-bundling)
  - [4.5 Stock Transfers with Instances](#45-stock-transfers-with-instances)
  - [4.6 Stock Counts with Tracked Products](#46-stock-counts-with-tracked-products)
  - [4.7 Reading Instances on Receipts](#47-reading-instances-on-receipts)
  - [4.8 Replacing a Row's Units](#48-replacing-a-rows-units)
- [Part 5: Reading Instance Data](#part-5-reading-instance-data)
  - [5.1 Expanding Product Instances on Transactions](#51-expanding-product-instances-on-transactions)
  - [5.2 The domain Field — Type-Specific Properties](#52-the-domain-field--type-specific-properties)
  - [5.3 Reading Instance Data Across Multiple Items](#53-reading-instance-data-across-multiple-items)
  - [5.4 Directives in domain, and What a Member Takes](#54-directives-in-domain-and-what-a-member-takes)
- [Part 6: Integration Patterns](#part-6-integration-patterns)
  - [6.1 WMS Integration — Serial Number Sync](#61-wms-integration--serial-number-sync)
  - [6.2 E-Commerce — Serial Assignment at Fulfillment](#62-e-commerce--serial-assignment-at-fulfillment)
  - [6.3 Pharma / Food — Batch Tracking for Recalls](#63-pharma--food--batch-tracking-for-recalls)
- [Part 7: Field Reference Tables](#part-7-field-reference-tables)
- [Part 8: Pitfalls and Gotchas](#part-8-pitfalls-and-gotchas)

---

## Part 1: What Are Product Instances?

In CommerceOS, a **product** is a catalog entry — "iPhone 15 128GB" or "Organic Whole Milk 1L". A **product instance** is a specific physical unit (or batch of units) of that product, carrying tracking information that distinguishes it from other units.

There are two tracking flavors:

| Tracking Type | What it identifies | Example | Quantity per instance |
|---------------|-------------------|---------|----------------------|
| **Serial number** | A single, unique unit | IMEI `353456789012345` | Always **1** |
| **Batch** | A production run (many units share one batch) | `LOT-2026-0315` | Any positive number |

Products can have:
- **Serial number tracking only** — each unit gets a unique serial number (phones, electronics, luxury goods)
- **Batch tracking only** — units are grouped by production batch (food, pharmaceuticals, chemicals)
- **Both** — each unit has a serial number AND belongs to a batch (medical devices, high-value perishables)
- **Neither** — no tracking at all (generic retail, commodities)

Every inventory document carries instance data alongside quantities, but the field name varies by document type. Stock adjustments, trade orders, and receipts use `productInstances`; on a receipt the list is read-only (see [Section 4.7](#47-reading-instances-on-receipts)). Stock transfers and stock count observations use `instances`. Stock count items split the data across `expectedInstances`, `countedInstances`, `overageInstances`, and `shortageInstances`. Stock transfer record item actions also expose `instances` for audit-trail visibility (read-only). The structure inside is the same in every case — see [Section 4](#part-4-working-with-product-instances-in-transactions) for the per-document field name and [Pitfalls 11–12](#11-stock-transfer-instances-use-the-instances-field) for the full mapping. For tracked products, entries provide per-unit or per-batch detail (serial numbers, batches). For non-tracked products, expanded entries contain just `quantity` and `identifiers` — `serialNumber` and `batch` are omitted entirely, and `domain` is an empty object. An instance reads `"identifiers": { "@type": "product instance identifiers" }` plus the external identifiers it was given. It has no `key`.

Whether instance fields appear in default responses depends on the document type:

| Document type | Instance field | Default behaviour |
|---|---|---|
| Stock adjustment item | `productInstances` | Included by default |
| Stock transfer item | `instances` | Included by default |
| Stock count observation | `instances` | Included by default |
| Trade order item | `productInstances` | Non-essential — expand with `~with(productInstances)` |
| Receipt item | `productInstances` | Non-essential — expand with `~with(productInstances)` |
| Stock count item | `expectedInstances` / `countedInstances` / `overageInstances` / `shortageInstances` | Non-essential — expand with `~with(items~with(…))`, naming the lists wanted |
| Stock transfer record item action | `instances` | Non-essential — expand with `~with(instances)` |

### The productInstances Pattern

The `productInstances` field is the canonical instance carrier on stock adjustments, trade orders, and receipts. On a receipt it is read-only: an imported receipt carries no unit data (see [Section 4.7](#47-reading-instances-on-receipts)). Stock transfers and stock counts use document-specific field names (`instances`, `expectedInstances`, etc.) but accept the same per-entry structure.

A product instance has these fields:

```json
{
  "identifiers": { "com.example.id": "instance-001" },
  "quantity": 1,
  "serialNumber": "353456789012345",
  "batch": { "identifiers": { "com.example.id": "lot-2026-03" } },
  "domain": {
    "imei": "353456789012345",
    "color": "Black",
    "storage": 128
  }
}
```

- **`identifiers`**: External identifiers for the instance (optional on create, useful for round-trip tracking)
- **`quantity`**: How many units this instance represents. Always `1` for serial-tracked products. Can be any positive number for batch-tracked products.
- **`serialNumber`**: The universal serial number accessor (see [Part 3](#part-3-the-serialnumber-field--a-universal-accessor))
- **`batch`**: Reference to the batch this instance belongs to (for batch-tracked products)
- **`domain`**: Type-specific properties (IMEI, color, condition, etc.)
- **`product`**: The product this is an instance of (read-only). It is not in a plain read of a unit: ask for it with `~with(productInstances~with(product))` (on a receipt `~with(items~with(productInstances~with(product)))`). It reads on an order line, a receipt line and a stock count's expected, overage and shortage units, with a key that reads products. On a stock adjustment row it reads `null`; the row's own `product` names the product.
- **`serialNumberPropertyName`**: The name of the property that `serialNumber` stands for, for example `"serialNumber"` or `"imei"` (read-only). A unit of a product with serial number registration carries it in a plain read; a unit of a product without serial number registration has no such member.

---

## Part 2: Setting Up Instance Types

Before tracking can work, products need to be configured with an **instance type** and **tracking settings**. The instance type determines what properties each unit carries. The tracking settings say where the till and the back office ask for serial numbers and batches.

**What must exist** before the requests of this guide:

- a store with an address (here `com.example.storeId=stockholm`), and an address on the supplier of a delivery;
- a stock place of that store (`com.example.id=stockholm-store`);
- the store's stocks `com.example.id=default-stock` and `com.example.id=display-stock`, posted in that order before the first stock adjustment of 4.1: the first stock posted to a store is its default stock, and a stock adjustment made before it gives the store a default stock without an identifier of yours. Section 4.5 moves the units of 4.1 out of `default-stock`;
- the stock adjustment reasons named in the rows (`restock`, `damaged`, `purchase-receipt`, `sold`);
- a batch for every batch identifier a request names, each with its `batchNumber` and its product. Section 2.4 creates `batch-milk-2026-03`; `batch-milk-2026-02` (of `MILK-WHOLE-1L`), `batch-insulin-2026-03` (of `INSULIN-PEN-3ML`) and `batch-yogurt-2026-w12` are created the same way. A unit that names a batch that does not exist is refused with `400`;
- for 6.3, the product `YOGURT-VANILLA-200G` and a stock place for each of two stores (`com.example.id=store-stockholm`, `com.example.id=store-gothenburg`);
- for 4.6, a stock count `com.example.id=count-phones` with the row `com.example.id=count-item-phones`, and the user `com.example.userId=anna` who counts;
- for 4.7 and 5.1, a receipt `com.example.receiptId=RCP-2026-001` from a sale of tracked units;
- the customers named on the orders;
- a VAT class on each product, as in the bodies below. Without a VAT class the order is created and cannot be approved.

### 2.1 Using Artifact for Generic Serial-Tracked Products

`Artifact` is the general-purpose instance type for any product that needs serial number tracking without domain-specific properties. Use it for electronics, furniture, tools, appliances — anything that has a serial number but doesn't need specialized fields like IMEI.

```bash
# Create a serial-tracked product using Artifact
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.sku": "LAPTOP-PRO-15" },
    "name": "Laptop Pro 15-inch",
    "instanceType": "Artifact",
    "tracking": {
      "serialNumberRegistration": ["IncomingTransactions", "OutgoingTransactions"],
      "serialNumberProperty": "Artifact::serialNumber"
    },
    "vatClass": { "identifiers": { "com.heads.cid": "vat-class-standard" } },
    "status": "Active"
  }'
```

Key points:
- **`instanceType: "Artifact"`** — tells CommerceOS to use the Artifact type for product instances.
- **`serialNumberProperty: "Artifact::serialNumber"`** — the property on the Artifact type that carries the serial number. `Artifact` defines `serialNumber` as its own domain property, so the `domain` object for Artifact instances contains `serialNumber`.
- **`serialNumberRegistration`** — an array of transaction scenarios where the till and the back office ask for the serial number (see [Registration Scenarios](#registration-scenarios) below). The API does not refuse a unit without one.
- A product needs a VAT class before an order for it can be approved: without one the approval answers `400` `Could not approve order. No VAT rate applies to <name>; the line cannot be posted until a VAT rule covers it.` A VAT class set afterwards helps a new order, not the one already made.

### 2.2 Using MobileDevice for Phones and Tablets

`MobileDevice` is a specialized instance type for mobile devices. It extends `Artifact` and adds device-specific properties: IMEI, color, condition, storage capacity, and financing fields.

```bash
# Create a phone product using MobileDevice
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.sku": "IPHONE-15-128" },
    "name": "iPhone 15 128GB",
    "instanceType": "MobileDevice",
    "tracking": {
      "serialNumberRegistration": ["IncomingTransactions", "OutgoingTransactions", "InternalTransactions"],
      "serialNumberProperty": "MobileDevice::imei"
    },
    "vatClass": { "identifiers": { "com.heads.cid": "vat-class-standard" } },
    "status": "Active"
  }'
```

Key points:
- **`instanceType: "MobileDevice"`** — each unit is a MobileDevice instance.
- **`serialNumberProperty: "MobileDevice::imei"`** — the IMEI number serves as the serial number.
- The `domain` for MobileDevice instances includes: `imei`, `unverifiedImei`, `color`, `z_condition` (device condition), `storage`, `financingRate`, `financingPeriod`, `financing`.

#### MobilePlan — for cellular plans

`MobilePlan` is the instance type for voice/data plans. It's not a physical device — it represents a service subscription that can be linked to a MobileDevice.

```bash
# Create a plan product using MobilePlan
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.sku": "PLAN-UNLIMITED-12M" },
    "name": "Unlimited Plan 12 months",
    "instanceType": "MobilePlan",
    "vatClass": { "identifiers": { "com.heads.cid": "vat-class-standard" } },
    "status": "Active"
  }'
```

MobilePlan instances have:
- **`subscriber`** — the person subscribing to the plan
- **`device`** — reference to the MobileDevice this plan is bound to (set this on input via `domain.device.serialNumber`)
- **`phoneImei`** — the IMEI of the plan's phone. `domain.phoneImei` on a new plan unit is accepted and stored, without a line for the phone before it. It does not bind the plan to the phone unit of another line; `domain.device.serialNumber` does.

> **Important:** When selling a phone with a plan, the phone item (MobileDevice) must appear **before** the plan item (MobilePlan) in the items array. See [Section 4.4](#44-mobiledevice--mobileplan-bundling).

### 2.3 Configuring Batch Tracking

Batch tracking groups product instances by production batch. Unlike serial numbers, multiple units can share the same batch.

```bash
# Create a batch-tracked product (no serial numbers)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.sku": "MILK-WHOLE-1L" },
    "name": "Whole Milk 1L",
    "tracking": {
      "batchRegistration": ["IncomingTransactions", "OutgoingTransactions"]
    },
    "vatClass": { "identifiers": { "com.heads.cid": "vat-class-standard" } },
    "status": "Active"
  }'
```

- **`batchRegistration`** — says in which transaction scenarios the till and the back office ask for the batch. Same values as `serialNumberRegistration`.
- No `instanceType` is needed for batch-only tracking (the default instance type handles batches).
- No `serialNumberProperty` since there are no serial numbers.

### Registration Scenarios

Both `serialNumberRegistration` and `batchRegistration` accept an array of these values:

| Value | Meaning | Examples |
|-------|---------|---------|
| `"IncomingTransactions"` | The till and the back office ask for the number when receiving goods | Stock adjustments (increase), purchase orders |
| `"OutgoingTransactions"` | The till and the back office ask for the number when shipping/selling goods | Sales orders, stock adjustments (decrease) |
| `"InternalTransactions"` | The till and the back office ask for the number for internal movements | Stock transfers, stock counts |

`serialNumberRegistration` and `batchRegistration` say where the till and the back office ask for the number. The API does not refuse a unit without one: a stock adjustment row or an order line for such a product is booked as sent, and the stock then holds units with an empty serial number or no batch. Send one element per unit, each with its `serialNumber` (and `batch`).

Combine them as needed:

```jsonc
// Track serial numbers everywhere
"serialNumberRegistration": ["IncomingTransactions", "OutgoingTransactions", "InternalTransactions"]

// Track batches only on incoming goods (for expiration date management)
"batchRegistration": ["IncomingTransactions"]

// Track serial numbers only on outgoing goods (for warranty registration)
"serialNumberRegistration": ["OutgoingTransactions"]
```

### 2.4 Creating Batches

Before referencing a batch in stock operations, create it:

```bash
# Create a production batch
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/batches" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "batch-milk-2026-03" },
    "batchNumber": "LOT-2026-0315",
    "product": { "identifiers": { "com.example.sku": "MILK-WHOLE-1L" } },
    "productionDate": "2026-03-15",
    "expirationDate": "2026-04-15"
  }'
```

Response:

```json
{
  "@type": "batch",
  "identifiers": { "com.example.id": "batch-milk-2026-03" },
  "batchNumber": "LOT-2026-0315",
  "product": {
    "@type": "product",
    "identifiers": { "com.example.sku": "MILK-WHOLE-1L" },
    "name": "Whole Milk 1L"
  },
  "productionDate": "2026-03-15",
  "expirationDate": "2026-04-15"
}
```

Batch fields:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `identifiers` | common identifiers | No | External identifiers for the batch. A batch made without them has a key only |
| `batchNumber` | string | Yes | The batch/lot number (e.g., `LOT-2026-0315`). A create without it answers `400` `Batch number is required.` |
| `product` | product reference | Yes | The product this batch is associated with. A create without it answers `400` `Product is required.` |
| `countryOfOrigin` | country reference (`countryCode` or key) | No | The country of origin, written as `"countryOfOrigin": {"identifiers": {"countryCode": "SE"}}`; read in a plain read. `{"identifiers": {"key": "SE"}}` answers `400` `failed coercion` |
| `manufacturer` | agent reference | No | The manufacturer, if known |
| `productionDate` | string (ISO 8601) | No | When the batch was produced |
| `expirationDate` | string (ISO 8601) | No | When the batch expires |

```bash
# List all batches
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/batches"

# Get a specific batch
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/batches/com.example.id=batch-milk-2026-03"

# Find batches for a product
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/batches~where(product/identifiers/com.example.sku=MILK-WHOLE-1L)"
```

### 2.5 Combining Serial Number and Batch Tracking

A product can have both serial number and batch tracking enabled. Each unit gets a unique serial number AND belongs to a batch.

```bash
# Medical device: both serial and batch tracked
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.sku": "INSULIN-PEN-3ML" },
    "name": "Insulin Pen 3mL",
    "instanceType": "Artifact",
    "tracking": {
      "serialNumberRegistration": ["IncomingTransactions", "OutgoingTransactions", "InternalTransactions"],
      "serialNumberProperty": "Artifact::serialNumber",
      "batchRegistration": ["IncomingTransactions", "OutgoingTransactions"]
    },
    "vatClass": { "identifiers": { "com.heads.cid": "vat-class-standard" } },
    "status": "Active"
  }'
```

When both are enabled, send one `productInstances` entry per unit, each with its `serialNumber` and `batch`. The API does not refuse an entry without them: the stock then holds units with an empty serial number or no batch.

```json
{
  "productInstances": [
    {
      "quantity": 1,
      "serialNumber": "PEN-2026-00001",
      "batch": { "identifiers": { "com.example.id": "batch-insulin-2026-03" } }
    },
    {
      "quantity": 1,
      "serialNumber": "PEN-2026-00002",
      "batch": { "identifiers": { "com.example.id": "batch-insulin-2026-03" } }
    }
  ]
}
```

Each instance still has `quantity: 1` (because serial numbers are per-unit), but they share the same batch reference.

---

## Part 3: The serialNumber Field — A Universal Accessor

The `serialNumber` field on a product instance is a **universal accessor** — it reads and writes whichever property is configured as the serial number for that product, regardless of instance type.

This is a critical concept to understand:

| Instance Type | `serialNumberProperty` | `serialNumber` reads/writes... |
|---------------|----------------------|-------------------------------|
| `MobileDevice` | `MobileDevice::imei` | The `imei` field on the instance |
| `Artifact` | `Artifact::serialNumber` | The `serialNumber` field on the instance |
| Any custom type | `CustomType::someField` | The `someField` field on the instance |

### Why this matters

When creating instances, you can always use `serialNumber` regardless of the underlying type:

```json
{
  "productInstances": [
    {
      "quantity": 1,
      "serialNumber": "353456789012345"
    }
  ]
}
```

For a MobileDevice product (where `serialNumberProperty` is `MobileDevice::imei`), this sets the IMEI. For an Artifact product, this sets the generic serial number. The API handles the mapping transparently.

### Reading serial numbers

When reading instances back, the `serialNumber` field is always populated (if the product has serial number tracking). You don't need to know the underlying property name:

```json
{
  "productInstances": [
    {
      "identifiers": { "@type": "product instance identifiers" },
      "quantity": "1",
      "serialNumber": "353456789012345",
      "serialNumberPropertyName": "imei",
      "domain": {
        "color": "Black",
        "financing": false,
        "imei": "353456789012345",
        "storage": 128,
        "unverifiedImei": "",
        "z_condition": ""
      }
    }
  ]
}
```

Notice: `serialNumber` contains the same value as `domain.imei`. The `serialNumber` field is the universal way to access it; `domain.imei` is the type-specific way.

A MobileDevice unit reads `color`, `financing`, `imei`, `unverifiedImei` and `z_condition` whether or not they were written, empty where they were not; `storage`, `financingRate` and `financingPeriod` only when set.

### Cross-instance references via serial number

Some instance types reference other instances by serial number. The most important example is `MobilePlan`, which references its associated phone via the `device` property in its `domain`. Use the universal `serialNumber` accessor to identify the target device:

```json
{
  "@type": "product instance",
  "domain": {
    "device": { "serialNumber": "353456789012345" },
    "subscriber": { "name": "Jane Doe" }
  }
}
```

When you set `domain.device.serialNumber` on a MobilePlan instance, the API looks up the MobileDevice instance with that IMEI (within the same transaction) and binds it to the plan's `device` property. On the way out, the plan's domain also exposes `phoneImei`, the IMEI of that device, so responses may show either or both. A `domain.phoneImei` sent on a new plan unit is stored as sent and binds nothing.

This is why **item order matters** in orders — the MobileDevice must exist before the MobilePlan can reference it. See [Section 4.4](#44-mobiledevice--mobileplan-bundling).

---

## Part 4: Working with Product Instances in Transactions

Stock adjustments, trade orders, deliveries, returns and receipts carry the units in `productInstances`; stock transfers and stock count observations in `instances`; a stock count row in its four lists. This section covers each.

### 4.1 Stock Adjustments with Serial-Tracked Instances

When receiving serial-tracked products into stock, provide a `productInstances` array where each entry has `quantity: 1` and a `serialNumber`:

```bash
# Receive 3 iPhones with unique IMEIs
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-phones-001" },
    "timestamp": "2026-03-25T10:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "productInstances": [
          { "quantity": 1, "serialNumber": "353456789012345" },
          { "quantity": 1, "serialNumber": "353456789012346" },
          { "quantity": 1, "serialNumber": "353456789012347" }
        ]
      }
    ]
  }'
```

Key points:
- Each `productInstances` entry represents one physical unit with `quantity: 1`.
- The total quantity is inferred from the instances (3 instances = 3 units). You don't need to set `quantity` on the item separately.
- `serialNumber` is used to set the serial number, regardless of the underlying property (IMEI for MobileDevice, serialNumber for Artifact).

#### With domain properties

You can set type-specific properties via the `domain` field:

```bash
# Receive a phone with additional properties
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-phones-002" },
    "timestamp": "2026-03-25T10:30:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "productInstances": [
          {
            "quantity": 1,
            "serialNumber": "353456789012348",
            "domain": {
              "color": "Black",
              "storage": 128
            }
          }
        ]
      }
    ]
  }'
```

The `domain` field accepts any property defined on the instance type. For `MobileDevice`, that includes `color`, `z_condition`, `storage`, `financingRate`, `financingPeriod`, and `financing`. You don't need to include `imei` in `domain` if you've already set `serialNumber` — the system maps it automatically.

#### Decreasing stock with serial numbers

When removing serial-tracked items from stock (e.g., damaged, stolen), reference the specific instances:

```bash
# Remove a damaged iPhone by IMEI
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-damaged-001" },
    "timestamp": "2026-03-26T09:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "damaged" } },
        "direction": "Decrease",
        "productInstances": [
          { "quantity": 1, "serialNumber": "353456789012345" }
        ]
      }
    ]
  }'
```

A row without `direction` follows its reason's direction; when the reason has none it follows the sign of `quantity`, and a row with neither is an increase. A stock adjustment reason created with a `name` only has no direction: the body above without `"direction": "Decrease"` then answers `201`, the row reads `"direction": "Increase"`, and the stock holds one unit more, with the same serial number as the unit that was to leave.

The serial number of a decrease is not checked against the stock: a number that is not there is booked all the same, the quantity drops, and another unit of the product leaves the unit list. Read the units first (a stock count's `expectedInstances`) when the number comes from outside.

### 4.2 Stock Adjustments with Batch-Tracked Instances

For batch-tracked products, each `productInstances` entry can have `quantity` greater than 1, since multiple units share a batch:

```bash
# Receive 100 units of milk from a specific batch
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-milk-001" },
    "timestamp": "2026-03-25T08:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "MILK-WHOLE-1L" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "productInstances": [
          {
            "quantity": 100,
            "batch": { "identifiers": { "com.example.id": "batch-milk-2026-03" } }
          }
        ]
      }
    ]
  }'
```

#### Multiple batches in one adjustment

If a delivery includes units from different batches, include multiple entries:

```bash
# Receive milk from two different batches
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-milk-multi-batch" },
    "timestamp": "2026-03-25T08:30:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "MILK-WHOLE-1L" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "productInstances": [
          {
            "quantity": 100,
            "batch": { "identifiers": { "com.example.id": "batch-milk-2026-03" } }
          },
          {
            "quantity": 50,
            "batch": { "identifiers": { "com.example.id": "batch-milk-2026-02" } }
          }
        ]
      }
    ]
  }'
```

#### Both serial and batch

For products with both tracking types enabled (e.g., medical devices):

```bash
# Receive tracked medical devices with serial numbers AND batch
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-pens-001" },
    "timestamp": "2026-03-25T09:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "INSULIN-PEN-3ML" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "productInstances": [
          {
            "quantity": 1,
            "serialNumber": "PEN-2026-00001",
            "batch": { "identifiers": { "com.example.id": "batch-insulin-2026-03" } }
          },
          {
            "quantity": 1,
            "serialNumber": "PEN-2026-00002",
            "batch": { "identifiers": { "com.example.id": "batch-insulin-2026-03" } }
          },
          {
            "quantity": 1,
            "serialNumber": "PEN-2026-00003",
            "batch": { "identifiers": { "com.example.id": "batch-insulin-2026-03" } }
          }
        ]
      }
    ]
  }'
```

Each instance has `quantity: 1` (serial number = per-unit), and they all reference the same batch.

### 4.3 Trade Orders with Serial-Tracked Items

When creating orders for serial-tracked products, specify which instances are being sold:

```bash
# Create an order selling a specific iPhone by IMEI
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.orderId": "ORD-2026-001" },
    "supplier": { "identifiers": { "com.example.storeId": "stockholm" } },
    "customer": { "identifiers": { "com.example.customerId": "CUST-001" } },
    "sellers": [{ "identifiers": { "com.example.storeId": "stockholm" } }],
    "currency": { "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "identifiers": { "com.example.itemId": "item-phone" },
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "quantity": 1,
        "productInstances": [
          {
            "quantity": 1,
            "serialNumber": "353456789012346"
          }
        ]
      }
    ]
  }'
```

### 4.4 MobileDevice + MobilePlan Bundling

When selling a phone together with a cellular plan, the items must be in the correct order: **MobileDevice first, then MobilePlan**. The plan references the phone via the `device` property in its `domain`, using `serialNumber` to link to the device's IMEI.

```bash
# CORRECT: Phone before plan, plan links to phone via serialNumber
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.orderId": "ORD-2026-002" },
    "supplier": { "identifiers": { "com.example.storeId": "stockholm" } },
    "customer": { "identifiers": { "com.example.customerId": "CUST-002" } },
    "sellers": [{ "identifiers": { "com.example.storeId": "stockholm" } }],
    "currency": { "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "productInstances": [{ "serialNumber": "353456789012346" }]
      },
      {
        "product": { "identifiers": { "com.example.sku": "PLAN-UNLIMITED-12M" } },
        "productInstances": [{ "domain": { "device": { "serialNumber": "353456789012346" } } }]
      }
    ]
  }'
```

Key points:
- The **MobileDevice item** (phone) must appear **before** the **MobilePlan item** (plan) in the `items` array.
- The plan's `domain.device.serialNumber` must match the phone's `serialNumber` (which maps to `imei` for MobileDevice products).
- The device is looked up **within the same transaction** and bound to the plan.
- If the plan item appears before the phone item, the lookup fails because the phone instance doesn't exist yet: the request answers `400` `No product instance matches 'device'.` and no order is made.

Here's what **NOT** to do:

```bash
# WRONG: Plan before phone — device lookup cannot resolve
{
  "items": [
    {
      "product": { "identifiers": { "com.example.sku": "PLAN-UNLIMITED-12M" } },
      "productInstances": [{ "domain": { "device": { "serialNumber": "353456789012346" } } }]
    },
    {
      "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
      "productInstances": [{ "serialNumber": "353456789012346" }]
    }
  ]
}
```

> **See also:** [Common Gotchas — Rule 21: Instance-Tracked Items: Order and Type Requirements](../../reference/common-gotchas.md#21-instance-tracked-items-order-and-type-requirements)

### 4.5 Stock Transfers with Instances

When transferring serial-tracked products between logical stocks, specify which instances to transfer.

A transfer moves stock **between two different logical stocks of the same agent**, and both rules are checked on create:

- `receiver` must be the same agent as `sender`. A different agent is a `400` with `"details": "Stock transfers between different agents are not supported."`
- `senderStock` and `receiverStock` must resolve to different stocks. The same stock on both sides is a `400` with `"details": "A stock transfer must be between two different stocks."` Both default to the agent's default stock when omitted, so **omitting both fails** — name at least one non-default stock. List an agent's stocks with `GET /v1/stocks` or `GET /v1/stores/{id}/stocks`.

To move tracked units to a different agent, post a stock adjustment on each side; for supplier goods use [deliveries and returns](../../reference/working-with/purchasing.md). See the [Stock & Inventory Guide — 5.4 Inter-Store Transfers](./stock-inventory-guide.md#54-inter-store-transfers).

Both stocks must exist and carry these identifiers: create them first (see the [Stock & Inventory Guide, 2.1](./stock-inventory-guide.md#21-creating-stocks-logical-containers)), the store's default stock among them, since a store's own first stock has no identifier of yours. A stock transfer that names an identifier no stock has answers `201` and makes a stock with that identifier, without a name and without an owner; `tryFulfill` then takes the quantity out of that new stock.

```bash
# Transfer a specific iPhone from the default stock to the display stock
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "transfer-phone-display" },
    "sender": { "identifiers": { "com.example.storeId": "stockholm" } },
    "receiver": { "identifiers": { "com.example.storeId": "stockholm" } },
    "senderStock": { "identifiers": { "com.example.id": "default-stock" } },
    "receiverStock": { "identifiers": { "com.example.id": "display-stock" } },
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "quantity": 1,
        "instances": [
          { "quantity": 1, "serialNumber": "353456789012346" }
        ]
      }
    ]
  }'

# Fulfill the transfer
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-phone-display" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "tryFulfill": true } }'
```

With domain properties:

```bash
# Transfer with full instance metadata
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "transfer-phone-display-2" },
    "sender": { "identifiers": { "com.example.storeId": "stockholm" } },
    "receiver": { "identifiers": { "com.example.storeId": "stockholm" } },
    "senderStock": { "identifiers": { "com.example.id": "default-stock" } },
    "receiverStock": { "identifiers": { "com.example.id": "display-stock" } },
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "quantity": 1,
        "instances": [
          {
            "quantity": 1,
            "serialNumber": "353456789012347",
            "domain": {
              "color": "Blue",
              "storage": 256
            }
          }
        ]
      }
    ]
  }'
```

> **Note:** Stock transfers use the `instances` field on transfer items (not `productInstances`). This is the transfer-specific field name, but the structure and content is the same.

### 4.6 Stock Counts with Tracked Products

When counting serial-tracked products, stock count observations carry instance-level data, and the count items expose instance-level variance.

#### Recording observations with serial numbers

```bash
# Count observation: staff scanned 3 phones
# Observations are created via the nested resource path on the stock count item
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-phones/observations" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "obs-phones-anna" },
    "counter": { "identifiers": { "com.example.userId": "anna" } },
    "instances": [
      { "quantity": 1, "serialNumber": "353456789012345" },
      { "quantity": 1, "serialNumber": "353456789012346" },
      { "quantity": 1, "serialNumber": "353456789012999" }
    ]
  }'
```

The `POST` of one observation answers `201`, and a list of observations at the same address answers `200`. `…/observations/new` is no address for a `POST`: it answers `405` `POST is restricted to array types, found stock count observation`.

#### Reviewing instance-level variance

After observations are recorded, the stock count item shows both quantity-level and instance-level variance. `items` is already in a plain read of a stock count, so `~with(items)` adds nothing: the four instance lists are asked for by name inside it.

```bash
# Get the stock count, its items with instance details
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-phones~with(items~with(expectedInstances,countedInstances,overageInstances,shortageInstances))"
```

Response (excerpt: the stock count, with one of its items), an illustration: after sections 4.1 to 4.5 the place holds other units than these three.

```json
{
  "@type": "stock count",
  "identifiers": { "com.example.id": "count-phones" },
  "items": [
    {
      "@type": "stock count item",
      "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
      "counted": true,
      "expectedQuantity": "3",
      "countedQuantity": "3",
      "overageQuantity": "1",
      "shortageQuantity": "1",
      "expectedInstances": [
        { "serialNumber": "353456789012345", "quantity": "1" },
        { "serialNumber": "353456789012346", "quantity": "1" },
        { "serialNumber": "353456789012347", "quantity": "1" }
      ],
      "countedInstances": [
        { "serialNumber": "353456789012345", "quantity": "1" },
        { "serialNumber": "353456789012346", "quantity": "1" },
        { "serialNumber": "353456789012999", "quantity": "1" }
      ],
      "overageInstances": [
        { "serialNumber": "353456789012999", "quantity": "1" }
      ],
      "shortageInstances": [
        { "serialNumber": "353456789012347", "quantity": "1" }
      ]
    }
  ]
}
```

In this example, the total quantity is the same (3 expected, 3 counted), but at the instance level:
- **Overage**: IMEI `...999` was found but wasn't expected (possibly misplaced from another location)
- **Shortage**: IMEI `...347` was expected but wasn't found (possibly stolen, misplaced, or already sold)

> **See also:** [Stock & Inventory Guide — Part 4: Stock Counts](./stock-inventory-guide.md#part-4-stock-counts--physical-inventory) for the complete stock count lifecycle.

### 4.7 Reading Instances on Receipts

Receipts contain instance data for tracked products. Use `~with(items~with(productInstances))` to expand them, and `~with(items~with(productInstances~with(product)))` to read each unit's `product` as well:

```bash
# Get a receipt with product instance details and each unit's product
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/com.example.receiptId=RCP-2026-001~with(items~with(productInstances~with(product)))"
```

On a receipt `productInstances` and the legacy `instances` are read-only: a `POST /v1/receipts` whose line carries either is accepted (`201` for one object, `200` for a list) and stores nothing of them: the line reads one unit with an empty `serialNumber` and empty `domain` members. An imported receipt carries no unit data.

Response (excerpt):

```json
{
  "@type": "receipt",
  "identifiers": { "com.example.receiptId": "RCP-2026-001" },
  "items": [
    {
      "@type": "receipt item",
      "description": "iPhone 15 128GB",
      "quantity": "1",
      "productInstances": [
        {
          "identifiers": { "@type": "product instance identifiers" },
          "quantity": "1",
          "serialNumber": "353456789012346",
          "serialNumberPropertyName": "imei",
          "domain": {
            "color": "Black",
            "financing": false,
            "imei": "353456789012346",
            "storage": 128,
            "unverifiedImei": "",
            "z_condition": ""
          },
          "product": {
            "@type": "product",
            "identifiers": { "com.example.sku": "IPHONE-15-128" },
            "name": "iPhone 15 128GB"
          }
        }
      ]
    },
    {
      "@type": "receipt item",
      "description": "Unlimited Plan 12 months",
      "quantity": "1",
      "productInstances": [
        {
          "identifiers": { "@type": "product instance identifiers" },
          "quantity": "1",
          "domain": {
            "device": { "@type": "product instance", …, "serialNumber": "353456789012346", … },
            "phoneImei": "353456789012346"
          },
          "product": {
            "@type": "product",
            "identifiers": { "com.example.sku": "PLAN-UNLIMITED-12M" },
            "name": "Unlimited Plan 12 months"
          }
        }
      ]
    }
  ]
}
```

Notice:
- The phone's `productInstances` includes `serialNumber` (the universal accessor) and `domain.imei` (the type-specific field) — both contain the IMEI.
- The plan's `productInstances` shows `domain.device`, the unit of the plan's phone, and `domain.phoneImei`, the IMEI of that device. On input, the plan was created with `domain.device.serialNumber`; on read, `phoneImei` is exposed for compatibility. A `domain.phoneImei` sent on a new plan unit is accepted and stored too, but binds the plan to no phone unit.
- The `product` field on each instance is read-only and is not in a plain read of a unit: the request above asks for it with `~with(productInstances~with(product))`. With `~with(items~with(productInstances))` alone a unit reads `identifiers`, `quantity`, `domain` (and its serial number or batch) and no `product`. A key that reads no products gets `"product": null`.

#### Querying receipts with instance expansion for date ranges

```bash
# Get recent receipts with full instance data
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/after/2026-03-01T00:00:00.000Z~with(items~with(productInstances))~take(100)"
```

> **See also:** [Receipt Discounts & Surcharges Guide](./receipt-discounts-surcharges.md) for how to combine instance expansion with discount/surcharge expansion.

### 4.8 Replacing a Row's Units

Four lists are set to what they are given: `productInstances` of a delivery row, of a row of a draft stock adjustment and of a return row, and `countedInstances` of a stock count row. A `replace` of such a list is one request, and the row ends as every element of the body: a row sent `4` and `6` holds `10`.

```bash
# A delivery row that is New: 4 units of one batch and 6 of another
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/delivery-items/{key}~just(quantity,productInstances)" \
  -H "Content-Type: application/json" \
  -d '{
    "productInstances": { "replace": [
      { "quantity": "4", "batch": { "identifiers": { "com.example.id": "batch-milk-2026-03" } } },
      { "quantity": "6", "batch": { "identifiers": { "com.example.id": "batch-milk-2026-02" } } }
    ] }
  }'
```

Response `200`:

```json
{
  "@type": "delivery item",
  "quantity": "10",
  "productInstances": [
    { "@type": "product instance", "identifiers": { "@type": "product instance identifiers" }, "quantity": "4",
      "batch": { "@type": "batch", "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.id": "batch-milk-2026-03" }, "batchNumber": "LOT-2026-0315", "product": {…} },
      "domain": {} },
    { "@type": "product instance", "identifiers": { "@type": "product instance identifiers" }, "quantity": "6",
      "batch": { "@type": "batch", "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.id": "batch-milk-2026-02" }, "batchNumber": "LOT-2026-0215", "product": {…} },
      "domain": {} }
  ]
}
```

Approved, the delivery puts 4 units of the one batch and 6 of the other into the receiver's stock. On a product without tracking the same `replace` of `4` and `6` reads back as one entry of `"quantity": "10"`.

- **The list ends as the body, or stays as it was.** When one element is refused, such as a `batch` that does not exist (see [Pitfall 9](#9-batch-references-must-exist-before-use)), the answer is `400` and the row keeps the units it had.
- **`null` after a unit does not empty the row.** `{"replace": [{"quantity": "3", …}, null]}` leaves the row with the 3 units.
- **Send the units under `replace` in a `PATCH` of the row.** A `PUT` of units at the list's own address, `PUT /v1/delivery-items/{key}/productInstances [{"quantity": "4"}, {"quantity": "6"}]`, does not store them.
- **Do not project into the list on the write.** At `~just(quantity,productInstances~just(quantity))` or `~with(productInstances~with(product))` the `PATCH` answers `200` and the row's units are as before, while a `quantity` sent in the same body is stored. Project the list whole, as the request above does (`~just(quantity,productInstances)`), and read a unit's `product` in a second request: see [Operators → Projections on a write](../../reference/operators.md#projections-on-a-write).
- **A delivery row made from an order row** holds the units and books them into stock, and the order row is not fulfilled by them: see [Delivery Items](../../reference/working-with/purchasing.md#delivery-items).

**An empty list empties the row.** `{"productInstances": {"replace": []}}`, or `PUT /v1/delivery-items/{key}/productInstances` with `[]`, answers `200`, and the row reads `"quantity": "0"`, `"productInstances": []`.

| Row | An empty replace |
|---|---|
| A delivery row that is `New` | `200`; the row reads `"quantity": "0"` |
| A row of a draft stock adjustment | `200`; the row reads `"quantity": "0"`. The draft then answers its `actions.post` with `400` `Row 1: enter a quantity.` (the number is the row's), and `info.problems` reads `[{"row": 1, "missing": "quantity"}]` |
| A return row that is `New` | `400` `A return item must have a quantity greater than zero.` The row keeps its units |
| `countedInstances` of a row of a stock count that is `New` or `Ongoing` | `200`; the row is counted as none found: `"counted": true`, `"countedQuantity": "0"` |
| A delivery row that is `Delivered` | `409` `Product instances can only be changed while the delivery item is New.` |
| A return row that is `Fulfilled` | `409` `Product instances can only be changed while the return item is New.` |
| A row of a posted stock adjustment | `409` `Cannot change a posted stock adjustment.` |

The three `409` rows answer the same to a `replace` that holds units, and the row stays as it was.

---

## Part 5: Reading Instance Data

### 5.1 Expanding Product Instances on Transactions

On an order line and a receipt line the units are read with `~with(productInstances)`; a stock adjustment row, a stock transfer row and a stock count observation carry them in a plain read.

```bash
# Stock adjustment: the units are in a plain read
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/com.example.id=adj-phones-001"

# Trade order with instances expanded
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2026-001~with(items~with(productInstances))"

# Receipt with instances expanded
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/com.example.receiptId=RCP-2026-001~with(items~with(productInstances))"

# Stock count with instances on items
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-phones~with(items~with(expectedInstances,countedInstances,overageInstances,shortageInstances))"
```

For stock count items, the instance fields (`expectedInstances`, `countedInstances`, `overageInstances`, `shortageInstances`) are asked for by name inside `~with(items~with(…))`. `items` is already in a plain read of a stock count, so `~with(items)` adds nothing: each row then reads `identifiers`, `product`, `place`, `counted`, `settled`, `excluded` and its four quantities, and none of the four lists.

A unit's `product` is not in a plain read of the unit either: ask for it with `~with(productInstances~with(product))` (see [The productInstances Pattern](#the-productinstances-pattern) for what it reads on each document).

### 5.2 The domain Field — Type-Specific Properties

The `domain` field contains all properties specific to the instance type. It's a dynamic field — its structure depends on the product's `instanceType`.

**MobileDevice domain fields:**

| Field | Type | Description |
|-------|------|-------------|
| `imei` | string | The IMEI number (also accessible via `serialNumber`) |
| `unverifiedImei` | string | User-input IMEI that bypasses validation |
| `color` | string | Device color |
| `z_condition` | string | Device condition (e.g., "New", "Refurbished", "Used") |
| `storage` | number | Storage capacity (e.g., 128, 256) |
| `financingRate` | number | Financing interest rate |
| `financingPeriod` | number | Financing period (months) |
| `financing` | boolean | Whether financing is active |

**MobilePlan domain fields:**

| Field | Type | Description |
|-------|------|-------------|
| `phoneImei` | string | The IMEI of the plan's phone: that of the bound `device`, or the value sent on a new plan unit |
| `device` | MobileDevice reference | The phone this plan is bound to |
| `subscriber` | person reference | The plan subscriber |

**Artifact domain fields:**

| Field | Type | Description |
|-------|------|-------------|
| `serialNumber` | string | Manufacturer-assigned serial number for this artifact |

Artifact defines `serialNumber` as its own domain property. When you read instance data, the `domain` object contains `serialNumber`.

### 5.3 Reading Instance Data Across Multiple Items

When reading transaction items in bulk, expand instances across all items:

```bash
# Get all stock adjustment items with their instances
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-items~take(100)"

# Get the stock adjustment items of one product with their instances
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-items~where(product/identifiers/com.example.sku=IPHONE-15-128)~take(50)"
```

You can also use `~just()` to limit the response to only instance-related fields:

```bash
# Get just the product and instances for each adjustment item
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-items~just(product,productInstances)~take(100)"
```

### 5.4 Directives in domain, and What a Member Takes

A [write envelope](../../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value) (`@if`, `@resolveValue`, `@value`) in the `domain` of a unit, or in one member of it, is decided before the value is read. It holds for `productInstances[].domain` on an order line, a delivery row, a stock adjustment row and a stock entry, and for `instances[].domain` on a stock transfer row.

```bash
# A unit whose storage is written only when the condition holds
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/delivery-items/{key}~just(productInstances)" \
  -H "Content-Type: application/json" \
  -d '{
    "productInstances": { "replace": [
      { "quantity": "1", "domain": { "storage": { "@if": "false", "@value": 128 } } }
    ] }
  }'
```

Response `200`, the unit without `storage`:

```json
{
  "@type": "delivery item",
  "productInstances": [
    { "@type": "product instance", "identifiers": { "@type": "product instance identifiers" }, "quantity": "1",
      "serialNumberPropertyName": "imei",
      "domain": { "color": "", "financing": false, "imei": "", "unverifiedImei": "", "z_condition": "" } }
  ]
}
```

| `domain` of a MobileDevice unit | The unit reads |
|---|---|
| `{"storage": {"@if": "false", "@value": 128}}` | no `storage` |
| `{"storage": {"@value": "64"}}` | `"storage": 64` |
| `{"storage": {"@if": "!$this", "@value": 32}}` | `"storage": 32` |
| `{"color": {"@resolveValue": "$this ?? 'Fallback'"}}` | `"color": "Fallback"` |
| `{"@if": "false", "@value": {"storage": 256}}` | no `storage`: the whole `domain` is skipped |
| `{"@if": "true", "@value": {"storage": 256, "color": "Black"}}` | `"storage": 256`, `"color": "Black"` |

`$this` reads `null` in a unit's `domain` and in each member of it, and `$prior` reads nothing: `{"color": {"@if": "$prior", "@value": "Red"}}` is skipped. A key that begins with `@` and is no directive answers `400` `unknown directive`, as everywhere.

**A member that refers to another unit.** The `device` of a MobilePlan unit takes a directive around it and on its `serialNumber`:

```json
{ "domain": { "device": { "serialNumber": { "@if": "true", "@value": "353456789012346" } } } }
```

`{"device": {"@if": "false", "@value": {"serialNumber": "353456789012346"}}}` makes the plan's unit without a device. A directive key directly inside the `identifiers` of `device` answers `400` `'@if' is not allowed inside the identifying member 'identifiers': identification must be unconditional.`

A `device` that finds or names no unit is refused, and the order is not made:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "No product instance matches 'device'.",
  "info": { "invalidItem": { "serialNumber": "359999999999999" } }
}
```

The same `400` answers a `device` of `{}`, a `serialNumber` under a false `@if`, and a plan line that stands before the line of its phone (see [Section 4.4](#44-mobiledevice--mobileplan-bundling)). `'device'` in the text is the member.

**What a member takes.** A value of the wrong kind is refused with `400`, also where a directive decides to it. The text names the member, and `info.invalidItem` is the value sent:

| Member | Takes | Refused |
|---|---|---|
| A number, such as `storage` | A number, or a text that is all of one number: `128`, `"128"`, `" 128"`, `"12.5"`, `"-5"` | `'storage' takes a number.` for `"abc"`, `"128GB"`, `"12,5"`, `"1e3"`, `"0x10"`, `"1 000"`, `"1e999"`, `true`, `[128]`, and for `{"@value": "128GB"}` |
| A flag, such as `financing` | `true`, `false`, `"true"` | `'financing' takes true or false.` for `"yes"`, `1`, `[true]` |
| A text, such as `color` | A text | `'color' takes a text.` for `5` |

`0`, `false`, `null` and `""` for a number leave the member unset. Write `"0"` to store zero. A refused value writes nothing: the order, the delivery, the stock adjustment, the stock transfer or the stock entry of the request is not made.

```bash
# "128GB" is not a number
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{ …, "sellers": [{ "identifiers": { "com.example.storeId": "stockholm" } }], "currency": { "identifiers": { "currencyCode": "SEK" } },
        "items": [{ "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } }, "quantity": 1,
        "productInstances": [{ "quantity": 1, "domain": { "storage": "128GB" } }] }] }]'
```

Response `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "'storage' takes a number.",
  "info": { "invalidItem": "128GB" }
}
```

**The legacy fields.** In the legacy `instances` of an order line that has no `productInstances`, each element takes a directive, and so do its `imei` and `phoneImei`: `[{"imei": {"@if": "true", "@value": "353456789012346"}}]` and `[{"@if": "true", "@value": {"imei": "353456789012346"}}]` both make the unit. The legacy `instance` of a stock row takes none, on a stock adjustment and on a stock entry:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "'instance' takes no directive.",
  "info": { "invalidItem": { "@if": "true", "@value": { "imei": "353456789012345" } } }
}
```

The legacy `instance` writes text members only. Write a number member such as `storage` in `productInstances[].domain`.

---

## Part 6: Integration Patterns

### 6.1 WMS Integration — Serial Number Sync

**Scenario:** A Warehouse Management System (WMS) tracks serial-numbered electronics. You need to sync stock movements from the WMS into CommerceOS.

#### Step 1: Ensure products are configured for tracking

```bash
# Check if the product has tracking configured
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=IPHONE-15-128~just(identifiers,name,instanceType,tracking)"
```

Expected response:

```json
{
  "identifiers": { "com.example.sku": "IPHONE-15-128" },
  "name": "iPhone 15 128GB",
  "instanceType": "MobileDevice",
  "tracking": {
    "@type": "product tracking properties",
    "serialNumberRegistration": ["IncomingTransactions", "InternalTransactions", "OutgoingTransactions"],
    "serialNumberProperty": "MobileDevice::imei",
    "batchRegistration": []
  }
}
```

The two registration lists read in alphabetical order, whatever order they were written in, and a list that was never set reads `[]`.

#### Step 2: Receive goods with serial numbers

For each WMS goods-receipt event, create a stock adjustment with `productInstances`:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "wms-receipt-2026-0325-001" },
    "timestamp": "2026-03-25T10:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "purchase-receipt" } },
        "productInstances": [
          { "quantity": 1, "serialNumber": "353456789012345" },
          { "quantity": 1, "serialNumber": "353456789012346" },
          { "quantity": 1, "serialNumber": "353456789012347" }
        ]
      }
    ]
  }'
```

#### Step 3: Verify stock entries

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-store/entries"
```

#### Step 4: Handle outbound movements (sales, returns, damages)

For each WMS dispatch/return event, create a corresponding adjustment with the specific serial numbers:

```bash
# WMS reports a sale — decrease stock with specific IMEI
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "wms-dispatch-2026-0326-001" },
    "timestamp": "2026-03-26T14:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "sold" } },
        "direction": "Decrease",
        "productInstances": [
          { "quantity": 1, "serialNumber": "353456789012345" }
        ]
      }
    ]
  }'
```

A row without `direction` follows its reason's direction, and a row with neither a direction nor a negative `quantity` is an increase. The serial number of a decrease is not checked against the stock either: see [Decreasing stock with serial numbers](#decreasing-stock-with-serial-numbers).

### 6.2 E-Commerce — Serial Assignment at Fulfillment

**Scenario:** An e-commerce system takes orders without serial numbers (the customer doesn't choose a specific unit). The unit is known when the warehouse picks it. An order line made without units cannot be given them later (Step 2), so the line is made when the unit is known.

#### Step 1: An order made without instances

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.orderId": "WEB-ORD-2026-001" },
    "supplier": { "identifiers": { "com.example.storeId": "stockholm" } },
    "customer": { "identifiers": { "com.example.customerId": "CUST-WEB-001" } },
    "sellers": [{ "identifiers": { "com.example.storeId": "stockholm" } }],
    "currency": { "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "identifiers": { "com.example.itemId": "item-laptop" },
        "product": { "identifiers": { "com.example.sku": "LAPTOP-PRO-15" } },
        "quantity": 1
      }
    ]
  }'
```

#### Step 2: The unit cannot be assigned afterwards

A line's units are set when the line is made and cannot be written afterwards: a `PATCH` of `items[].productInstances` on an existing line answers `200` and changes nothing. A read with `~with(items~with(productInstances))` shows the line's unit with `"serialNumber": ""`, as before the `PATCH`.

Make the line with its `productInstances` when the unit is known: create the order when the warehouse has picked the unit, or add a new line at picking time. A new line has an identifier of its own: a body that names `item-laptop`, the line of Step 1, addresses that line, and its serial number is dropped with `200`. A `POST` to the order's `items` answers `201` and the new line reads its unit:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=WEB-ORD-2026-001/items" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.itemId": "item-laptop-picked" },
    "product": { "identifiers": { "com.example.sku": "LAPTOP-PRO-15" } },
    "quantity": 1,
    "productInstances": [
      {
        "quantity": 1,
        "serialNumber": "SN-LAPTOP-2026-00042"
      }
    ]
  }'
```

The line of Step 1 is still on the order. While it is `New`, a `DELETE` removes it (`200`, `"deletedCount": 1`):

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=WEB-ORD-2026-001/items/com.example.itemId=item-laptop"
```

### 6.3 Pharma / Food — Batch Tracking for Recalls

**Scenario:** A food distributor needs to track batches for recall capability. When a batch is recalled, they need to find all stock locations that still have units from that batch.

#### Step 1: Receive goods with batch tracking

All rows of an adjustment are at places of one owner; a delivery to two stores is two adjustments.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-yogurt-delivery-001" },
    "timestamp": "2026-03-20T07:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "YOGURT-VANILLA-200G" } },
        "place": { "identifiers": { "com.example.id": "store-stockholm" } },
        "reason": { "identifiers": { "com.example.id": "purchase-receipt" } },
        "productInstances": [
          {
            "quantity": 200,
            "batch": { "identifiers": { "com.example.id": "batch-yogurt-2026-w12" } }
          }
        ]
      }
    ]
  }'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-yogurt-delivery-002" },
    "timestamp": "2026-03-20T07:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "YOGURT-VANILLA-200G" } },
        "place": { "identifiers": { "com.example.id": "store-gothenburg" } },
        "reason": { "identifiers": { "com.example.id": "purchase-receipt" } },
        "productInstances": [
          {
            "quantity": 150,
            "batch": { "identifiers": { "com.example.id": "batch-yogurt-2026-w12" } }
          }
        ]
      }
    ]
  }'
```

#### Step 2: On recall, query adjustment history to find affected locations

```bash
# Find all adjustment rows for the recalled product
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-items~where(product/identifiers/com.example.sku=YOGURT-VANILLA-200G)"
```

Filter the rows, not the adjustments: `GET /v1/stock-adjustments~where(items/product/identifiers/…)` answers `200` `[]` although adjustments hold the product. Inspect the `place` and the `productInstances` of each row to identify which stock places received the recalled batch.

---

## Part 7: Field Reference Tables

### Product Instance

| Field | Type | On Create | Read-Only | Description |
|-------|------|-----------|-----------|-------------|
| `identifiers` | product instance identifiers | Optional | No | External identifiers for this instance. A unit has no `key` |
| `quantity` | decimal | Optional (defaults to 1) | No | Number of units. Always 1 for serial-tracked. |
| `serialNumber` | string | For serial-tracked | No | Universal serial number accessor |
| `batch` | batch reference | For batch-tracked | No | The batch this instance belongs to |
| `domain` | dynamic object | Optional | No | Type-specific properties (IMEI, color, etc.). It and each member of it take a write envelope, and a value of the wrong kind is `400`: see [Section 5.4](#54-directives-in-domain-and-what-a-member-takes) |
| `product` | product reference | — | Yes | The product this is an instance of. Not in a plain read of a unit: ask for it with `~with(productInstances~with(product))`. On a stock adjustment row it reads `null` |
| `serialNumberPropertyName` | string | — | Yes | The name of the property that `serialNumber` stands for, for example `"serialNumber"` or `"imei"`. In a plain read of a unit of a product with serial number registration; absent otherwise |

### Batch

| Field | Type | On Create | Read-Only | Description |
|-------|------|-----------|-----------|-------------|
| `identifiers` | common identifiers | Optional | No | External identifiers |
| `batchNumber` | string | Required | No | The batch/lot number |
| `product` | product reference | Required | No | Associated product |
| `countryOfOrigin` | country reference (`countryCode` or key) | Optional | No | Country of origin; read in a plain read |
| `manufacturer` | agent reference | Optional | No | Manufacturer, if known |
| `productionDate` | string (ISO 8601) | Optional | No | Production date |
| `expirationDate` | string (ISO 8601) | Optional | No | Expiration date |

### Product Tracking Configuration

| Field | Type | Description |
|-------|------|-------------|
| `tracking.serialNumberRegistration` | string[] | Transaction scenarios where the till and the back office ask for the serial number (the API does not refuse a unit without one): `"IncomingTransactions"`, `"OutgoingTransactions"`, `"InternalTransactions"` |
| `tracking.serialNumberProperty` | string | Qualified property name for serial number (e.g., `"MobileDevice::imei"`, `"Artifact::serialNumber"`) |
| `tracking.batchRegistration` | string[] | Transaction scenarios where the till and the back office ask for the batch (the API does not refuse a unit without one): `"IncomingTransactions"`, `"OutgoingTransactions"`, `"InternalTransactions"` |

### Instance Types

| Type | Use Case | Serial Number Property | Domain Fields |
|------|----------|----------------------|---------------|
| `Artifact` | Generic serial-tracked products | `Artifact::serialNumber` | `serialNumber` |
| `MobileDevice` | Phones, tablets | `MobileDevice::imei` | `imei`, `unverifiedImei`, `color`, `z_condition`, `storage`, `financingRate`, `financingPeriod`, `financing` |
| `MobilePlan` | Cellular plans | — | `phoneImei`, `device`, `subscriber` |

### Instance Fields on Transaction Types

| Transaction | Instance Field (Create) | Instance Field (Read) | Notes |
|-------------|------------------------|----------------------|-------|
| Stock adjustment item | `productInstances` | `productInstances` (default) | Included by default in responses |
| Trade order item | `productInstances` | `productInstances` (via `~with`) | Non-essential — expand to read |
| Receipt item | — | `productInstances` (via `~with`) | Read-only: units sent on an imported receipt line are not stored; non-essential — expand to read |
| Stock transfer item | `instances` | `instances` (default) | Transfer-specific field name; included by default |
| Stock count observation | `instances` | `instances` (default) | Count-specific field name; included by default |
| Stock count item | — | `expectedInstances`, `countedInstances`, `overageInstances`, `shortageInstances` | Non-essential — expand with `~with(items~with(…))`, naming the lists wanted |
| Stock transfer record item action | — | `instances` (via `~with`) | Read-only audit trail; non-essential — expand to read |

---

## Part 8: Pitfalls and Gotchas

### 1. MobileDevice must come before MobilePlan in order items

When selling a phone with a plan, the phone item **must** appear before the plan item in the `items` array. The plan's `domain.device.serialNumber` references the phone's IMEI, which must already exist in the transaction context. If the order is reversed, the device lookup fails.

### 2. Use productInstances, not the legacy instance / instances fields

The `productInstances` field is the current, supported way to provide instance data on stock adjustments and trade orders. On a receipt `productInstances` and the legacy `instances` are read-only: a receipt line imported with either reads one blank unit, and nothing is refused. Two legacy fields still parse for backwards compatibility:

- **`instance`** (singular dynamic on stock adjustment items) accepts raw domain properties like `{ "imei": "..." }`.
- **`instances`** (plural array on trade order items) accepts the older entries shaped like `[{ "imei": "..." }, { "phoneImei": "..." }]`. Integrations that send `phoneImei` directly on this field keep working. On `productInstances`, `domain.phoneImei` on a new plan unit is accepted and stored, without a line for the phone before it. It does not bind the plan to the phone unit of another line; `domain.device.serialNumber` does (see [Section 3](#part-3-the-serialnumber-field--a-universal-accessor)).

For new code, always use `productInstances` with the structured format (`quantity`, `serialNumber`, `batch`, `domain`). The legacy `instance` of a stock row takes no directive and writes text members only: see [Section 5.4](#54-directives-in-domain-and-what-a-member-takes).

### 3. Serial-tracked instances always have quantity 1

Each serial number identifies exactly one physical unit. Send a `productInstances` entry for a serial-tracked product with `quantity: 1`. To handle multiple serial-tracked units, include multiple entries in the `productInstances` array — one per unit. A `serialNumber` on an element whose `quantity` is above 1 is refused, with `500` `Serial number must be assigned to a single instance.`, and nothing is booked. A row for a serial-tracked product without `productInstances`, or with units that carry no `serialNumber`, is not refused: it is booked as sent, and the stock then holds units with an empty serial number.

### 4. serialNumber is a universal accessor

The `serialNumber` field reads/writes whichever property is configured as the serial number for the product. For MobileDevice, setting `serialNumber` sets `imei`. You don't need to set both `serialNumber` and `domain.imei` — one suffices.

### 5. Tracking is configured at product creation time

The `instanceType` and `tracking` fields should be set when the product is first created. While `tracking` registration settings can be updated via PATCH, changing `instanceType` after instances have been created can cause inconsistencies.

### 6. instanceProperties is for the product, not for tracking

Don't confuse `instanceProperties` (the values a product has for the properties of its instance types) with `productInstances` (used for tracked units in transactions). `instanceProperties` is written with qualified keys (`SecurityTagged::armed`) and read with `~with(instanceProperties)`, keyed by the plain property name: it reads the properties of every instance type the product has. `productInstances` is the per-transaction instance tracking data.

### 7. Use Artifact for generic serial tracking

If your product just needs a serial number without additional domain-specific fields (no IMEI, no color, no condition), use `Artifact` as the instance type with `serialNumberProperty: "Artifact::serialNumber"`. Artifact's domain contains `serialNumber` — when you read instance data back, you'll find it in `domain.serialNumber`. Don't use `MobileDevice` unless you actually need mobile-specific properties.

### 8. Instance identifiers round-trip

If you set `identifiers` on a product instance when creating it, those identifiers are preserved and returned when reading the instance back. This is useful for external system integration — you can send your WMS's ID as the unit's identifier and read it back on the row. A unit has no address of its own: it is read through the row that holds it.

### 9. Batch references must exist before use

When including a `batch` reference in `productInstances`, the batch must already exist in the system. A unit that names a batch that does not exist answers `400` `Batch number is required.`: the reference is taken as a batch to create, and it has no number. Create the batch first with `POST /v1/batches`, then reference it by identifiers.

### 10. Stock count instance variance can differ from quantity variance

A stock count item can show `expectedQuantity: 3` and `countedQuantity: 3` (no quantity variance) while still having `overageInstances` and `shortageInstances` at the instance level. This happens when the same number of units is found, but some are different units than expected (e.g., a phone was swapped).

### 11. Stock transfer instances use the instances field

Stock transfer items use `instances` (not `productInstances`) for instance data. This is a transfer-specific field name. The structure inside is the same: `{ "quantity": 1, "serialNumber": "...", "domain": { ... } }`.

### 12. Stock count observation instances use the instances field

Similarly, stock count observations use `instances` for the counted instance data. Each observation records what was physically found, with optional serial number or batch information on each entry.
