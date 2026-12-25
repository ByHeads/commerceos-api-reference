# Stock & Inventory Guide

A comprehensive guide to managing inventory in CommerceOS — from zero knowledge to confidently operating all stock operations. Covers the two-dimensional inventory model, stock adjustments, stock counts, stock transfers, serial number and batch tracking, and integration patterns.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Inventory Quick-Start Examples](./inventory.md) | [Examples Index](../examples.md) | [Reference Documentation](../../reference/)

---

## Table of Contents

- [Part 1: Concepts — The Two-Dimensional Inventory Model](#part-1-concepts--the-two-dimensional-inventory-model)
- [Part 2: Setting Up Inventory Infrastructure](#part-2-setting-up-inventory-infrastructure)
  - [2.1 Creating Stocks (Logical Containers)](#21-creating-stocks-logical-containers)
  - [2.2 Creating Stock Places (Physical Locations)](#22-creating-stock-places-physical-locations)
  - [2.3 Creating Stock Adjustment Reasons](#23-creating-stock-adjustment-reasons)
- [Part 3: Stock Adjustments — Changing Inventory Levels](#part-3-stock-adjustments--changing-inventory-levels)
  - [3.1 Basic Stock Adjustment — Increasing Stock](#31-basic-stock-adjustment--increasing-stock)
  - [3.2 Decreasing Stock](#32-decreasing-stock)
  - [3.3 Multi-Item Adjustments](#33-multi-item-adjustments)
  - [3.4 Adjusting with a Specific Logical Stock](#34-adjusting-with-a-specific-logical-stock)
  - [3.5 Reading Stock Levels](#35-reading-stock-levels)
  - [3.6 Reading Adjustment History](#36-reading-adjustment-history)
  - [3.7 Draft Adjustments](#37-draft-adjustments)
- [Part 4: Stock Counts — Physical Inventory](#part-4-stock-counts--physical-inventory)
  - [4.1 Creating a Stock Count](#41-creating-a-stock-count)
  - [4.2 Recording Observations](#42-recording-observations)
  - [4.3 Reviewing Variances](#43-reviewing-variances)
  - [4.4 Approving a Stock Count](#44-approving-a-stock-count)
  - [4.5 Stock Count Records — The Source of Truth](#45-stock-count-records--the-source-of-truth)
- [The Count Queue](#the-count-queue)
- [Revaluing Stock](#revaluing-stock)
- [Part 5: Stock Transfers — Moving Stock Between Logical Stocks](#part-5-stock-transfers--moving-stock-between-logical-stocks)
  - [5.1 Creating a Stock Transfer](#51-creating-a-stock-transfer)
  - [5.2 Stock Transfer Lifecycle — Commit, Fulfill, Cancel](#52-stock-transfer-lifecycle--commit-fulfill-cancel)
  - [5.3 Stock Transfer Records — The Source of Truth](#53-stock-transfer-records--the-source-of-truth)
  - [5.4 Inter-Store Transfers](#54-inter-store-transfers)
- [Part 6: Tracking — Serial Numbers and Batches](#part-6-tracking--serial-numbers-and-batches)
  - [6.1 Configuring Tracking on Products](#61-configuring-tracking-on-products)
  - [6.2 Stock Adjustments with Serial Numbers](#62-stock-adjustments-with-serial-numbers)
  - [6.3 Stock Adjustments with Batches](#63-stock-adjustments-with-batches)
  - [6.4 Tracking in Stock Counts](#64-tracking-in-stock-counts)
  - [6.5 Tracking in Stock Transfers](#65-tracking-in-stock-transfers)
- [Part 7: Stock Resets — Emergency Reconciliation](#part-7-stock-resets--emergency-reconciliation)
- [Part 8: Integration Patterns](#part-8-integration-patterns)
  - [8.1 Initial Stock Import](#81-initial-stock-import)
  - [8.2 Ongoing Inventory Sync](#82-ongoing-inventory-sync)
  - [8.3 Reading Current Stock for E-Commerce](#83-reading-current-stock-for-e-commerce)
- [Part 9: Field Reference (Quick Reference Tables)](#part-9-field-reference-quick-reference-tables)
- [Part 10: Pitfalls and Gotchas](#part-10-pitfalls-and-gotchas)
- [Part 11: API Endpoint Reference](#part-11-api-endpoint-reference)

---

## Part 1: Concepts — The Two-Dimensional Inventory Model

CommerceOS tracks inventory in **two independent dimensions**: logical and physical.

- **Logical dimension** (`stock`): Concerned with _ownership_ and _classification_. Who owns the item? What is its status or purpose?
- **Physical dimension** (`stock place`): Concerned exclusively with _physical whereabouts_. Where, in the real world, is the item located?

These two dimensions are independent of each other. An item in "Stockholm Backroom" (physical) can belong to either the "Default Stock" or the "Consignment Stock" (logical). This separation is powerful because it accurately models real-world scenarios such as:

- Two items in the **same physical location** but with **different owners** — e.g., in a Third-Party Logistics (3PL) warehouse employed by multiple customers.
- Two items in the **same physical location** but with **different classifications** — e.g., one new item intended for sale, and a returned item in quality inspection hold.
- Items **owned by a customer** but **physically located elsewhere** — e.g., at a service center for repair.

### Concrete Example

Imagine a retail chain with two stores (Stockholm, Gothenburg) and a central warehouse. The Stockholm store also handles consignment items for a partner brand.

```
Logical (who owns it / what status)          Physical (where is it)
─────────────────────────────────────        ──────────────────────────────────
├── Stockholm Default Stock                  ├── Stockholm Store
│   ├── Product A: 50 pcs                    │   ├── Shop Floor
│   └── Product B: 20 pcs                    │   │   ├── Product A: 30 pcs
├── Stockholm Consignment Stock              │   │   └── Product B: 15 pcs
│   └── Product C: 10 pcs (owned by Partner) │   └── Backroom
├── Gothenburg Default Stock                 │       ├── Product A: 20 pcs
│   └── Product A: 30 pcs                   │       └── Product C: 10 pcs
└── Warehouse Default Stock                  ├── Gothenburg Store
    └── Product B: 5 pcs                     │   └── Product A: 30 pcs
                                             └── Central Warehouse
                                                 └── Zone A
                                                     └── Product B: 5 pcs
```

The logical side tells you _who owns what_ and _in what capacity_. The physical side tells you _where things are_. Together, they give a complete picture: "10 units of Product C are in the Stockholm Backroom, and they belong to the Consignment Stock (owned by the partner brand)."

### Key Concepts

| Concept | What it is | Analogy |
|---------|-----------|---------|
| **Stock** | A flat, logical subdivision of inventory (ownership/classification) | A ledger or account |
| **Stock Place** | A hierarchical physical location (warehouse → aisle → shelf → bin) | A location on a map |
| **Stock Adjustment** | A document that changes stock quantities (increase or decrease) | A journal entry |
| **Stock Count** | A document representing physical inventory counting | An audit worksheet |
| **Stock Count Record** | The immutable, posted result of an approved stock count | The posted audit adjustment |
| **Stock Transfer** | A document representing movement between logical stocks | A transfer order |
| **Stock Transfer Record** | The immutable, posted result of a stock transfer action | The posted transfer journal |

A trade order line names the logical stock it is sold from and received into: `sellerStock` and `buyerStock` on the item, defaulting to the seller's and the buyer's default stock. A demo unit sold from the demo stock, or a consignment unit received into the consignment stock, is a line with that stock set — see [Working with Orders → Which logical stock a line uses](../../reference/working-with/orders.md#which-logical-stock-a-line-uses-sellerstock-and-buyerstock). The physical side follows the trade on its own: fulfilling a sale takes the units off the seller's stock root, approving a delivery puts them onto the receiver's.

---

## Part 2: Setting Up Inventory Infrastructure

Before you can adjust stock, count inventory, or transfer items, you need the infrastructure in place: logical stocks, physical stock places, and reason codes for adjustments.

### 2.1 Creating Stocks (Logical Containers)

A store's **default stock** is the one used for sales, purchase and inventory transactions that name no stock. An owner's first stock is named `Main` and is made when it is first needed: a store that has booked nothing can read `[]` at `/v1/stores/{id}/stocks`. You only need to create additional stocks for special classifications.

```bash
# List existing stocks
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stocks"
```

Response:

```json
[
  {
    "@type": "stock",
    "identifiers": { "key": "abc123..." },
    "name": "Main"
  }
]
```

To create additional stocks for special classifications, post them to the store's `stocks`. A stock posted to a store's `stocks` belongs to the store; the store's first stock is its default.

A store that has not yet booked stock has no stock at all: `GET /v1/stores/{id}/stocks` answers `[]`. The first stock posted to it becomes its default, whatever it is named. Post the default stock first, with an identifier, so that it can be named, then the others.

```bash
# Create the default stock first, with an identifier of your own
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stocks" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "default-stock" },
    "name": "Default Stock"
  }'

# Create a consignment stock (items owned by a partner, sold at your store)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stocks" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "consignment-stock" },
    "name": "Consignment Stock"
  }'

# Create a returns stock (items pending quality inspection)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stocks" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "returns-stock" },
    "name": "Returns / QC Hold"
  }'

# Create a display stock (showroom items not ordinarily for sale)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stocks" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "display-stock" },
    "name": "Display Stock"
  }'
```

`POST /v1/stocks` makes a stock without an owner. It cannot be made a default stock, and it should not be named on an adjustment or a transfer: an adjustment posted at once and a stock transfer take such a stock and book the goods there, on a stock that no agent owns.

```bash
# Read a stock by identifier
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stocks/com.example.id=consignment-stock"

# Update a stock name
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stocks/com.example.id=consignment-stock" \
  -H "Content-Type: application/json" \
  -d '{ "name": "Partner Consignment Stock" }'
```

#### The default stock

An owner has one default stock, and `default` on a stock is writable: `true` makes the stock its owner's default in place of the other. The stocks of a store are listed at `/v1/stores/{id}/stocks`, and a stock posted there belongs to the store; an owner's first stock is its default.

```bash
# Make the consignment stock the default stock of its store
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stocks/com.example.id=consignment-stock" \
  -H "Content-Type: application/json" \
  -d '{ "default": true }'
```

Response `200`:

```json
{
  "@type": "stock",
  "identifiers": { "key": "<key>", "com.example.id": "consignment-stock" },
  "name": "Consignment Stock",
  "default": true
}
```

The store's stocks then read the move; the previous default reads `false`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stocks~just(identifiers,name,default)"
```

```json
[
  { "@type": "stock", "identifiers": { "key": "<key>", "com.example.id": "default-stock" }, "name": "Default Stock", "default": false },
  { "@type": "stock", "identifiers": { "key": "<key>", "com.example.id": "consignment-stock" }, "name": "Consignment Stock", "default": true }
]
```

The rest of this guide books in `default-stock` wherever a request names no `stock`, so make it the default again:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stocks/com.example.id=default-stock" \
  -H "Content-Type: application/json" \
  -d '{ "default": true }'
```

Response `200`, the stock with `"default": true`; the store's stocks then read `default-stock` with `"default": true` and `consignment-stock` with `"default": false`.

`default` is not in a plain `GET` of a stock: ask for it with `~just(default)` or `~with(default)`.

| Request | Answer |
|---|---|
| `{ "default": false }` on the default stock | `409` `The default stock of an owner cannot be unset; make another of its stocks the default.` |
| `{ "default": true }` on a stock that belongs to no owner | `400` `A stock without an owner cannot be the default stock; add it to an agent's stocks first.` |

A list of stocks (`PUT /v1/stocks`) is judged as a whole: a list that unsets the default on one stock and sets it on another stock of the same owner passes. Read the stocks again after such a request, and take the default from that read, not from the answer to the `PUT`.

A stock adjustment, a stock count or a stock revaluation that names no `stock` uses its owner's default stock.

> **Scope note:** `/v1/stocks` reads under `stock:read`; creating or changing a stock takes `stock:write`. Stock counts, stock transfers and their records read under `stock:read` as well. A write under `stock:read` is refused or silently dropped, see [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

### 2.2 Creating Stock Places (Physical Locations)

A `stock place` represents a hierarchical physical location: warehouse, zone, aisle, shelf, rack, bin, etc.

> **Important:** CommerceOS doesn't fully support having multiple stock places in a single store. We recommend creating **exactly one stock place per store** and designating it as the sole `stockRoot` of the store.

#### Step 1: Create a stock place

```bash
# Create a stock place without specifying an owner (preferred approach)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "stockholm-store" },
    "name": "Stockholm Store"
  }'
```

#### Step 2: Assign it to a store via `stockRoots`

This is the **preferred method** for establishing ownership. The `owner` field on a stock place is a **computed property** — it's derived from which agent's `stockRoots` collection includes this place.

```bash
# Add the stock place to the store's stockRoots (establishes ownership)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stockRoots" \
  -H "Content-Type: application/json" \
  -d '{ "identifiers": { "com.example.id": "stockholm-store" } }'
```

Alternatively, you can set `owner` directly on the stock place — this manipulates `stockRoots` behind the scenes:

```bash
# Alternative: Create with owner shorthand
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "gothenburg-store" },
    "name": "Gothenburg Store",
    "owner": { "identifiers": { "com.example.storeId": "gothenburg" } }
  }'
```

#### Creating child stock places (zones, aisles, shelves)

The `parent` is named by an external identifier of its own, or by its key (`identifiers.key`):

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "stockholm-backroom" },
    "name": "Backroom",
    "parent": { "identifiers": { "com.example.id": "stockholm-store" } }
  }'
```

```bash
# List all stock places
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places"

# Get a stock place with its children (sub-locations)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-store~with(children)"

# Update a stock place name
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-store" \
  -H "Content-Type: application/json" \
  -d '{ "name": "Stockholm Flagship Store" }'
```

#### The type of a stock place

A stock place of an organization takes a `placeType`, the name of what kind of place it is: `Aisle`, `Bin`, `Rack`, `Shelf`, `StorageZone` or `Building` for the parts of a warehouse.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-backroom" \
  -H "Content-Type: application/json" \
  -d '{ "placeType": "Shelf" }'
```

Response `200`:

```json
{
  "@type": "stock place",
  "identifiers": { "key": "<key>", "com.example.id": "stockholm-backroom" },
  "name": "Backroom",
  "parent": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.id": "stockholm-store" }, "name": "Stockholm Store" },
  "placeType": "Shelf"
}
```

`placeType` reads `null` until it is set, and it is not in a plain `GET`: ask for it with `~with(placeType)`. It filters as any member does:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places~where(placeType=Shelf)~just(identifiers,name,placeType)"
```

| Request | Answer |
|---|---|
| a name that is no place type, `{ "placeType": "Sofa" }` | `400` `Type 'Sofa' is not a place type.` |
| `{ "placeType": null }` on a place that has a type | `400` `The type of a place cannot be cleared.` |
| a type on a stock place that belongs to no organization | `409` `Only a stock place of an organization can be given a type.` |

#### Deleting a stock place

`DELETE` removes a stock place of an organization that is not in use, under `stock:write`:

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-shelf-a3"
```

Response `200`, and a `GET` of the place then answers `null`:

```json
{ "deletedCount": 1, "info": "Deleted 1 items" }
```

Under `geo:write` alone the same `DELETE` answers `200` with an empty body and the place stays, where a `GET`, `PUT` or `PATCH` of a stock place answers `404`: read the place after a `DELETE`. A stock place is also a place: `DELETE /v1/places/{id of the stock place}` under `geo:write` answers `"deletedCount": 1` and the stock place is gone. A place in use is refused on that route as on this one.

| Place | Answer |
|---|---|
| holds stock, has places below it, or is named by an unfinished stock count or a draft stock adjustment | `409` `A stock place that holds stock, has places below it, or is named by an unfinished stock count or a draft stock adjustment cannot be deleted.` |
| belongs to no organization | `409` `Only a stock place of an organization can be deleted.` |

#### `stockRoots` vs `assortmentRoots`

These are separate concepts that are often confused:

| Member | Purpose | What it contains |
|--------|---------|------------------|
| `stockRoots` | Defines where an agent's **inventory** is managed | Stock places (warehouses, stockrooms) |
| `assortmentRoots` | Lists an agent's **product catalog** | Every product node with its own entry in the assortment |

- Use `stockRoots` for stock adjustments and inventory tracking
- Read `assortmentRoots` for what has its own entry in the assortment. Assign products from the product side, not through `assortmentRoots`; see [Working with Assortments](../../reference/working-with/assortments.md)

#### Clearing stockRoots

To remove all stock roots from an agent, use `PUT` with an empty array:

```bash
# Remove all stock roots from a store
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stockRoots" \
  -H "Content-Type: application/json" \
  -d '[]'
```

### 2.3 Creating Stock Adjustment Reasons

Every stock adjustment requires a reason code that explains _why_ the change is happening. Each reason has a `direction` — either `Increase` or `Decrease` — which determines whether the adjustment adds or removes stock.

```bash
# Create an Increase reason: Restock
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "restock" },
    "name": "Restock",
    "active": true,
    "direction": "Increase"
  }'

# Create an Increase reason: Purchase Receipt
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "purchase-receipt" },
    "name": "Purchase Receipt",
    "active": true,
    "direction": "Increase"
  }'

# Create an Increase reason: Found (discovered during count)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "found" },
    "name": "Found",
    "active": true,
    "direction": "Increase"
  }'

# Create a Decrease reason: Damaged
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "damaged" },
    "name": "Damaged",
    "active": true,
    "direction": "Decrease"
  }'

# Create a Decrease reason: Stolen
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "stolen" },
    "name": "Stolen / Shrinkage",
    "active": true,
    "direction": "Decrease"
  }'

# Create a Decrease reason: Expired
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "expired" },
    "name": "Expired",
    "active": true,
    "direction": "Decrease"
  }'

# Create a reason without `direction`: each row decides
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "count" },
    "name": "Inventory Count",
    "active": true
  }'
```

```bash
# List all adjustment reasons
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons"

# Get a specific reason
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons/com.example.id=restock"

# Deactivate a reason (soft-disable, doesn't delete it)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons/com.example.id=stolen" \
  -H "Content-Type: application/json" \
  -d '{ "active": false }'
```

> **Stock Adjustment Reason Fields:**
>
> | Field | Type | Description |
> |-------|------|-------------|
> | `identifiers` | common identifiers | External identifiers for the reason |
> | `name` | string | Human-readable name |
> | `active` | boolean | Whether the reason is currently usable |
> | `direction` | `"Increase"` or `"Decrease"` | Determines whether adjustments with this reason add or remove stock |

---

## Part 3: Stock Adjustments — Changing Inventory Levels

A `stock adjustment` is the primary mechanism for changing stock quantities. Each adjustment pertains to exactly one store and stock, and contains one or more items. Each item moves stock by the magnitude of its `quantity` in a direction resolved from — in order — the item's own `direction` field, the **reason code**'s `direction`, and finally the sign of `quantity`. The common shape is a positive quantity plus a directional reason; see [3.2 Decreasing Stock](#32-decreasing-stock) for the full precedence.

### 3.1 Basic Stock Adjustment — Increasing Stock

```bash
# Restock 50 units of T-Shirt Red M at the Stockholm store
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-restock-001" },
    "timestamp": "2026-03-25T10:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 50
      }
    ]
  }'
```

Response `201` (cut: the answer also has `"posted": true`, the `stock` the adjustment was booked in, and `items` with each row's `direction`, `quantity` and `productInstances`):

```json
{
  "@type": "stock adjustment",
  "identifiers": {
    "key": "...",
    "com.example.id": "adj-restock-001"
  },
  "timestamp": "2026-03-25T10:00:00.000Z",
  "owner": {
    "@type": "store",
    "identifiers": { "com.example.storeId": "stockholm" },
    "name": "Stockholm Store"
  }
}
```

> **Note:** The `owner` is auto-inferred from the stock place's ownership (via `stockRoots`). You can also specify it explicitly.

### 3.2 Decreasing Stock

In the usual shape the direction comes from the **reason's `direction` field** and the quantity is a plain positive magnitude:

```bash
# Record 5 units damaged at the Stockholm store
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-damaged-001" },
    "timestamp": "2026-03-25T14:30:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "damaged" } },
        "quantity": 5
      }
    ]
  }'
```

After this, Stockholm has 45 units of TSHIRT-RED-M (50 restocked minus 5 damaged).

#### Direction precedence

Three inputs can decide an item's direction. They are consulted in this order:

1. **The item's own `direction`** (`"Increase"` or `"Decrease"`) — an optional per-item override that beats everything below.
2. **The reason's `direction`** — the usual source, and the reason a positive quantity can mean "remove 5 units".
3. **The sign of `quantity`** — positive ⇒ increase, negative ⇒ decrease. Only consulted when neither of the above says anything (i.e. a bidirectional reason such as an inventory-count reason with no `direction`).

The applied magnitude is always `|quantity|`; the sign is only ever a direction hint, never applied a second time.

```bash
# "count" here is a reason created without a `direction` (bidirectional), so each item decides for itself
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-count-001" },
    "timestamp": "2026-03-25T18:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "count" } },
        "quantity": 3,
        "direction": "Decrease"
      },
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-BLUE-L" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "count" } },
        "quantity": -2
      }
    ]
  }'
```

The first item removes 3 (explicit `direction` wins over the positive sign); the second removes 2 (the negative sign decides, since nothing above it did).

Two rules worth memorising:

- **A positive quantity with a `Decrease` reason or direction is fine**: it means "decrease by N".
- **A negative quantity with an `Increase` direction is rejected with `400`**, whether the `Increase` came from the item or from the reason. A negative quantity can only ever decrease, so the combination is contradictory rather than resolvable.

`direction` is in a plain read of a row; no `~with` is needed. On a row of a draft it can be changed while the row's reason has no direction of its own. On a posted row a change answers `409`.

```bash
# Read the resolved direction of each item
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/com.example.id=adj-count-001/items"
```

> **Note:** none of this applies to `/v1/stock-entries`, which takes an absolute target level instead of a movement and computes the delta itself. A `direction` on a stock entry is ignored, and the entry reason's `direction` does not steer the movement. See the [Stock Entries reference](../../reference/stock-entries.md#no-direction-on-stock-entries).

### 3.3 Multi-Item Adjustments

Adjust multiple products in a single request:

```bash
# Bulk restock: multiple products in one adjustment
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-bulk-restock-001" },
    "timestamp": "2026-03-26T09:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 100
      },
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-BLUE-L" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 75
      },
      {
        "product": { "identifiers": { "com.example.sku": "JEANS-BLACK-32" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 30
      }
    ]
  }'
```

All items in the same adjustment share the same `timestamp` and `owner`. Each item can reference a different product, stock place, and reason.

### 3.4 Adjusting with a Specific Logical Stock

By default, adjustments go against the store's **default stock**. To target a non-default stock (e.g., consignment), specify the `stock` field:

```bash
# Adjust consignment stock: 10 units received from partner brand
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-consignment-001" },
    "timestamp": "2026-03-26T11:00:00Z",
    "stock": { "identifiers": { "com.example.id": "consignment-stock" } },
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "PARTNER-HANDBAG-A" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 10
      }
    ]
  }'
```

Name a stock of the adjustment's owner. Only a draft adjustment, a stock count and a stock revaluation refuse another agent's stock; an adjustment posted at once takes it and books the goods there. An adjustment with `owner` store A, a place of store A and `stock` a stock of store B, posted at once, answers `201`, and `stockAccounts` of the product then shows the unit on store B's stock, with owner store B. The same body with `"posted": false` answers `400` `The stock of a stock adjustment must be one of the stocks of its owner.` and makes nothing. A stock with no owner (made with `POST /v1/stocks`) is taken the same way, and the units then sit on a stock that no agent owns.

### 3.5 Reading Stock Levels

After adjustments, you can read the current stock levels in several ways.

#### Per stock place: entries

```bash
# Get current stock levels at a stock place
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-store/entries"
```

Response:

```json
[
  {
    "@type": "stock entry",
    "product": {
      "@type": "product",
      "identifiers": { "com.example.sku": "TSHIRT-RED-M" },
      "name": "T-Shirt Red M"
    },
    "physicalQuantity": "142",
    "availableQuantity": "142"
  },
  {
    "@type": "stock entry",
    "product": {
      "@type": "product",
      "identifiers": { "com.example.sku": "TSHIRT-BLUE-L" },
      "name": "T-Shirt Blue L"
    },
    "physicalQuantity": "73",
    "availableQuantity": "73"
  },
  {
    "@type": "stock entry",
    "product": {
      "@type": "product",
      "identifiers": { "com.example.sku": "JEANS-BLACK-32" },
      "name": "Jeans Black 32"
    },
    "physicalQuantity": "30",
    "availableQuantity": "30"
  },
  {
    "@type": "stock entry",
    "product": {
      "@type": "product",
      "identifiers": { "com.example.sku": "PARTNER-HANDBAG-A" },
      "name": "Partner Handbag A"
    },
    "physicalQuantity": "10",
    "availableQuantity": "0"
  }
]
```

The handbags are in the consignment stock, so the default stock has none of them free.

- **`physicalQuantity`**: everything at the place, in every stock.
- **`availableQuantity`**: what the owner's default stock has free at it (goods in another stock of the owner are in the physical figure and not in the available one). It is what can be sold: the total less what is reserved, and 0 for the owner's transport stock.

`tryCommit` on a stock transfer takes the quantity out of the sender stock: its `totalQuantity` and `availableQuantity` (in `stockAccounts` and `stockLevels`) go down by it at once, and so does `availableQuantity` of the place's entry; `physicalQuantity` of the entry does not change. The receiver stock gets the quantity at `tryFulfill`.

#### Per product: stock levels

```bash
# Get stock levels for a specific product across all locations
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M/stockLevels"
```

Response:

```json
[
  {
    "location": {
      "@type": "store",
      "identifiers": { "com.example.storeId": "stockholm" },
      "name": "Stockholm Store"
    },
    "totalQuantity": "142",
    "reservedQuantity": "0",
    "availableQuantity": "142"
  },
  {
    "location": {
      "@type": "store",
      "identifiers": { "com.example.storeId": "gothenburg" },
      "name": "Gothenburg Store"
    },
    "totalQuantity": "30",
    "reservedQuantity": "0",
    "availableQuantity": "30"
  }
]
```

Each row reads the store's default stock:

- **`availableQuantity`**: what the store can sell from its default stock.
- **`reservedQuantity`**: what orders hold that are reserved and not yet approved (`reservedUntil`), and the units of an approved store transfer order that have not left the sending store. A stock transfer does not show here.
- **`totalQuantity`**: the two together plus the store's transport stock. `totalQuantity` is not the sum of the store's stocks.

Units on an approved order are in none of the three until they leave: read `totalQuantity` and `reservedQuantity` of `stockAccounts` for what lies in a stock. The units of a committed stock transfer are out of the sender stock in `stockAccounts` as well and reach the receiver stock at `tryFulfill`; until then only `physicalQuantity` of the place's entry counts them.

#### Per product: each logical stock and each place

A product reads its stock along both dimensions: `stockAccounts` has a row for each logical stock that has an account for the product, `stockPlaceAccounts` a row for each place. Neither is in a plain `GET` of the product: ask with `~with(stockAccounts,stockPlaceAccounts)`, or read the member at its own address. Both are read-only.

```bash
# The product in each logical stock, with what the stock carries it at
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M/stockAccounts~with(totalStockValue,unitStockValue)"

# One row, by the stock's identifier
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M/stockAccounts/com.example.id=default-stock~with(totalStockValue,unitStockValue)"
```

Response `200` to the second request:

```json
{
  "@type": "product stock account",
  "stock": { "@type": "stock", "identifiers": { "key": "<key>", "com.example.id": "default-stock" }, "name": "Default Stock" },
  "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "stockholm" }, "name": "Stockholm Store" },
  "totalQuantity": "10",
  "reservedQuantity": "0",
  "availableQuantity": "10",
  "supplierOrderQuantity": "0",
  "totalStockValue": "150",
  "unitStockValue": "15"
}
```

| Member | Type | What it is |
|---|---|---|
| `stock` | stock | "The stock" |
| `owner` | agent | "The owner of the stock" |
| `totalQuantity` | decimal | "The quantity of the product in the stock: what is available and what is reserved" |
| `reservedQuantity` | decimal | "The quantity reserved or committed to customer orders from the stock" |
| `availableQuantity` | decimal | "The quantity available in the stock. 0 for the owner's transport stock" |
| `supplierOrderQuantity` | decimal | "The quantity committed on supplier orders and not yet received into the stock" |
| `lastCountedAt` | date-time, read-only | "When the product was last counted in the stock: the time of the approved stock count." Left out of a plain `GET` until the product has been counted; named in `~with` or `~just` it reads `null` until then |
| `totalStockValue` | decimal, read-only, `~with` | "What the stock carries the product at, net of VAT, in the functional currency of the stock's owner. Null when the owner has no functional currency." |
| `unitStockValue` | decimal, read-only, `~with` | "What the stock carries one unit of the product at, as totalStockValue values it; 0 when the balance is zero. Null when the owner has no functional currency." |
| `productInstances` | product instances, `~with` | "The individually tracked units of the product in the stock" |

The rows read under `products:read`. The two values need `stock:read` or `stock:write` beside it and read `null` without; `stock` is left out for a key without `stock:read` or `stock:write`, and `owner` for a key without a scope that reads agents (`suppliers:read`, `customers:read`). A `stockPlaceAccounts` row leaves out its `place` for a key without `geo:read`. Stock brought in by a stock adjustment is carried at `0`; a [stock revaluation](#revaluing-stock) gives it a value.

```bash
# The product at each place, with the open count queue entries there
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M/stockPlaceAccounts~with(stockCountRequests)"
```

Response `200`:

```json
[
  {
    "@type": "product stock place account",
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.id": "stockholm-backroom" }, "name": "Backroom" },
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "stockholm" }, "name": "Stockholm Store" },
    "physicalQuantity": "11",
    "lastCountedAt": "2026-03-02T09:40:12.612Z",
    "stockCountRequests": [
      { "@type": "stock count request", "identifiers": { "key": "<key>", "com.example.id": "recount-tshirt-red" }, "status": ["Queued"], "timestamp": "2026-03-02T10:05:31.646Z" }
    ]
  }
]
```

| Member | Type | What it is |
|---|---|---|
| `place` | place | "The place" |
| `owner` | agent | "The owner of the nearest stock root above the place" |
| `physicalQuantity` | decimal | "The physical quantity of the product at the place" |
| `lastCountedAt` | date-time, read-only | "When the product was last counted at the place: the time of the approved stock count." Left out of a plain `GET` until the product has been counted there; named in `~with` or `~just` it reads `null` until then |
| `stockCountRequests` | stock count request[], `~with` | "The open stock count requests for the product at the place: those queued and those on a stock count" (see [The Count Queue](#the-count-queue)) |

After a supplier's delivery the rows include the seller's side as well: a supplier that delivered 10 units reads a row of `-10`. Each row names its `owner`.

#### Per product: the next expected delivery

`nextArrival` on a product is "the next expected delivery of the product to the caller's organization: the earliest committed order with an expected arrival after now on which the organization, or a node under it, buys the product. Null when there is none". It is not in a plain `GET` either.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=CAP-GREY/nextArrival"
```

Response `200`, with a purchase order of 5 units approved and expected on 11 January:

```json
{
  "@type": "product next arrival",
  "order": { "@type": "trade order", "identifiers": { "key": "<key>", "com.example.orderId": "PO-2" }, "status": ["Committed"] },
  "expectedArrivalTime": "2027-01-11T08:00:00.000Z",
  "quantity": "5"
}
```

| Member | Type | What it is |
|---|---|---|
| `order` | trade order | "The order the delivery is expected on". Left out for a key without an orders scope |
| `expectedArrivalTime` | date-time | "When the order is expected to arrive" |
| `quantity` | decimal | "The units of the product still committed on the order" |

The units of an approved (`Committed`) purchase order also read as `supplierOrderQuantity` on the product's stock row. A key that is bound to no organization reads `nextArrival: null`.

### 3.6 Reading Adjustment History

```bash
# List all stock adjustments
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments"

# Get a specific adjustment with its items expanded
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/com.example.id=adj-restock-001~with(items)"

# Get all stock transactions (adjustments) for a specific stock place
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-store/transactions"

# Get individual adjustment items for a specific stock place
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-store/transactionItems"
```

You can also list adjustment items globally:

```bash
# List all stock adjustment items across all adjustments
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-items"
```

### 3.7 Draft Adjustments

An adjustment made as in 3.1 is posted at once: it needs a `timestamp` and `items`, and it reads `"posted": true`. A body with `"posted": false` makes a **draft** instead. A draft books nothing, needs neither `timestamp` nor `items`, and is edited row by row until `actions.post` posts it. The stock defaults to the owner's default stock. The owner is `owner`, or else the owner of the place of the first row. A draft that names neither belongs to the organization the key is bound to. An adjustment that is posted at once does not fall back on the key: without `owner`, and with a first row at a place that belongs to no organization, it answers `400` `Could not determine owner for stock adjustment, please specify an owner manually or use a root place.`

```bash
# 1. Make the draft
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.id": "adj-7" },
    "owner": { "identifiers": { "com.example.storeId": "stockholm" } },
    "posted": false
  }]'
```

Response `200`:

```json
[
  {
    "@type": "stock adjustment",
    "identifiers": { "key": "<key>", "com.example.id": "adj-7" },
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "stockholm" }, "name": "Stockholm Store" },
    "posted": false,
    "stock": { "@type": "stock", "identifiers": { "key": "<key>", "com.example.id": "default-stock" }, "name": "Default Stock" },
    "items": []
  }
]
```

```bash
# 2. Add a row. Give it an identifier, so that it can be addressed afterwards
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/com.example.id=adj-7/items" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.id": "adj-7-1" },
    "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
    "place": { "identifiers": { "com.example.id": "stockholm-backroom" } },
    "reason": { "identifiers": { "com.example.id": "restock" } },
    "quantity": 2,
    "manualNotes": "Box behind the shelf"
  }]'

# 3. Change the row while the adjustment is a draft
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-items/com.example.id=adj-7-1" \
  -H "Content-Type: application/json" \
  -d '{ "quantity": 3, "manualNotes": "Two boxes" }'

# A row that should not be there is deleted: {"deletedCount": 1, "info": "Deleted 1 items"}
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-items/com.example.id=adj-7-2"
```

A row's `product`, `place`, `reason`, `direction`, `quantity` and `manualNotes` can be changed until the adjustment is posted. Stock is untouched so far: the product's stock row reads the quantity it read before the draft.

```bash
# 4. Post the draft
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/com.example.id=adj-7" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "post": true } }'
```

Response `200`. Posting books every row on its place and sets `timestamp` to the moment of the request:

```json
{
  "@type": "stock adjustment",
  "timestamp": "2026-03-27T08:51:41.853Z",
  "identifiers": { "key": "<key>", "com.example.id": "adj-7" },
  "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "stockholm" }, "name": "Stockholm Store" },
  "posted": true,
  "stock": { "@type": "stock", "identifiers": { "key": "<key>", "com.example.id": "default-stock" }, "name": "Default Stock" },
  "items": [
    {
      "@type": "stock adjustment item",
      "identifiers": { "key": "<key>", "com.example.id": "adj-7-1" },
      "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-RED-M" }, "name": "T-Shirt Red M" },
      "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.id": "stockholm-backroom" }, "name": "Backroom" },
      "reason": { "@type": "stock adjustment reason", "identifiers": { "key": "<key>", "com.example.id": "restock" }, "name": "Restock", "active": true, "direction": "Increase" },
      "direction": "Increase",
      "quantity": "3",
      "manualNotes": "Two boxes"
    }
  ]
}
```

What to know about drafts:

- **`posted` is read-only.** `PATCH { "posted": true }` answers `200` and leaves the draft a draft; only `actions.post` posts. A second `post` on a posted adjustment answers `200` and changes nothing.
- **The drafts are listed with a filter:** `GET /v1/stock-adjustments~where(posted=false)`. A draft has no `timestamp` in a plain read; named in `~just` or `~with` it reads `null`.
- **A posted adjustment is closed.** A change of its rows, a new row and a row's `DELETE` answer `409`.
- **A draft written again with a list of rows needs identifiers on the rows.** Rows with identifiers are updated in place; a row without one is refused, and the draft keeps its rows. Add a row without an identifier with `POST …/items`.
- **Under `stock:read`** `actions.post` answers `200` and posts nothing.

| Request | Answer |
|---|---|
| `actions.post` on a draft without rows | `400` `A stock adjustment without rows cannot be posted.` |
| `actions.post` on a draft with a row whose units were emptied by `{ "productInstances": { "replace": [] } }` | `400` `Row 1: enter a quantity.`, with the row's number. See [Replacing a Row's Units](./product-instances-tracking.md#48-replacing-a-rows-units) |
| a draft, or a `PATCH` of one, with a `stock` of another owner | `400` `The stock of a stock adjustment must be one of the stocks of its owner.` |
| `PATCH { "stock": null }` on a draft | `400` `A stock adjustment needs a stock.` |
| a draft without `owner`, from a key bound to no organization | `400` `A stock adjustment needs an owner: name one in "owner", or call with a credential bound to an organization.` |
| an adjustment posted at once without `owner`, its first row at a place that belongs to no organization | `400` `Could not determine owner for stock adjustment, please specify an owner manually or use a root place.` |
| a row at a place of another owner | `400` `All items in a stock adjustment must be owned by the same owner. Expected 'Stockholm Store', found 'Gothenburg Store' on item.` |
| a list of rows without identifiers written to a draft | `400` `A row without identifiers would be added again each time this body is sent: give the row an identifier, or add it once with POST /v1/stock-adjustments/{id}/items.` |
| a new row with `"quantity": 0` | `400` `A stock adjustment row needs a quantity other than zero.` |
| `PATCH { "quantity": 0 }` on a row | `400` `The quantity of a stock adjustment row must be greater than zero.` |
| `PATCH { "direction": … }` on a row whose reason has a direction | `409` `The direction of a stock adjustment row follows its reason.` |
| `PATCH { "product": null }` on a row | `400` `A stock adjustment row needs a product.` |
| `POST /v1/stock-adjustment-items` without a parent | `400` `A stock adjustment item must be created under a stock adjustment (POST /v1/stock-adjustments/{id}/items) or reference its parent.` |
| `POST …/items` on a posted adjustment | `409` `Rows can only be added to a stock adjustment that is not posted.` |
| `PATCH` or `DELETE` of a row of a posted adjustment | `409` `Cannot change a posted stock adjustment.` |
| a body without `"posted": false` and without `timestamp` | `400` `Timestamp is required` |
| a body without `"posted": false` and without `items` | `400` `Items are required` |

---

## Part 4: Stock Counts — Physical Inventory

A `stock count` represents the process of physically counting inventory. Unlike stock adjustments, stock counts do **not** directly change stock quantities. Instead, when approved, they generate **stock count records** which are the actual posted adjustments.

> **Critical:** You should **NEVER** use stock counts as a source of truth for stock quantity changes. **ALWAYS** consult the stock count records for this.

A count runs end to end through the API: `POST /v1/stock-counts` makes it, lines are added in the body, under `…/items` or by a scope, observations count the lines, and actions on the count move it on. Its `status` is one of:

| Status | Meaning | Reached by |
|--------|---------|------------|
| `New` | Made, nothing counted yet | `POST /v1/stock-counts` |
| `Ongoing` | At least one observation recorded | the first observation; `resume`; a recount asked for on a `Completed` count |
| `Completed` | Counting has ended, whether or not every line was counted | `actions.complete` |
| `PendingReview` | Parked for an approval outside tolerance | `actions.submitForReview` |
| `Approved` | Final; the counted quantities are booked and the stock count records made | `actions.approve`, `actions.approveOutOfTolerance` |
| `Cancelled` | Ended without booking anything | `actions.cancel` |

Only the step from `New` to `Ongoing` happens by itself. Every other step is an action, see [4.4](#44-approving-a-stock-count).

One count taken from a queue entry to its record, request by request, is in [A Stock Count from Queue to Approval](stock-counts.md).

Counts and their lines are written under `stock:write`. A reference to the owner needs `org:read` beside it, to a product `products:read`, to a place `geo:read`.

### 4.1 Creating a Stock Count

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-counts" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.id": "count-2026-q1" },
    "owner": { "identifiers": { "com.example.storeId": "stockholm" } },
    "description": "Spring count",
    "items": [
      {
        "identifiers": { "com.example.id": "count-item-tshirt-red" },
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "place": { "identifiers": { "com.example.id": "stockholm-backroom" } }
      }
    ]
  }]'
```

Response `200`. The count is saved in `New`, with a line for each element of `items`:

```json
[
  {
    "@type": "stock count",
    "identifiers": { "key": "<key>", "com.example.id": "count-2026-q1" },
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "stockholm" }, "name": "Stockholm Store" },
    "status": ["New"],
    "items": [
      {
        "@type": "stock count item",
        "identifiers": { "key": "<key>", "com.example.id": "count-item-tshirt-red" },
        "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-RED-M" }, "name": "T-Shirt Red M" },
        "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.id": "stockholm-backroom" }, "name": "Backroom" },
        "counted": false,
        "settled": false,
        "excluded": false,
        "expectedQuantity": "12",
        "countedQuantity": "0",
        "overageQuantity": "0",
        "shortageQuantity": "12"
      }
    ],
    "description": "Spring count"
  }
]
```

- **The owner** is `owner`, or else the organization the key is bound to.
- **The stock** is `stock`, or else the owner's default stock. It can be changed while the count is `New`, to another stock of the owner. `stock` is not in a plain `GET` of a count: ask with `~with(stock)`.
- **A line** names `product` and may name `place`, one of the owner's stock places. A line without a place lands at the place suggested for the product, which can be the store's root place: a product that lies on a shelf under the root then reads `expectedQuantity "0"` on its line. Name the place.
- **A product is on one open count at a time, whoever owns the count.** A line for a product that is on another open count is refused, also when that count belongs to another store.
- **`description`** can be changed until the count is `Approved` or `Cancelled`.

#### Adding lines

Lines are added while the count is `New` or `Ongoing`, one by one under the count:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1/items" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.id": "count-item-tshirt-blue" },
    "product": { "identifiers": { "com.example.sku": "TSHIRT-BLUE-L" } },
    "place": { "identifiers": { "com.example.id": "stockholm-backroom" } }
  }]'
```

Response `200`, the new line with `"expectedQuantity": "7"`.

Or by a scope, with the action `addProducts`. It adds a line for each product in the scope that is on no other open count, and leaves the products already on the count alone. The jeans are in the store's assortment (`POST /v1/products/com.example.sku=JEANS-BLACK-32/assortmentOwners` `{ "identifiers": { "com.example.storeId": "stockholm" } }`). A product made by a key of the organization is in the organization's assortment, not in that of a store that is its own assortment owner.

```bash
# Every product that lies on the shop floor, each at the place where it lies
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1/actions/addProducts" \
  -H "Content-Type: application/json" \
  -d '{ "scope": "Place", "place": { "identifiers": { "com.example.id": "stockholm-shopfloor" } } }'
```

Response `200` with the body `null`; the same action written as `PATCH /v1/stock-counts/{id} { "actions": { "addProducts": { … } } }` answers the count. The count then has a third line, JEANS-BLACK-32 at the shop floor with `"expectedQuantity": "4"`. A line added by a scope has no identifier of yours: address it by its `key`.

| Member of `addProducts` | What it is |
|---|---|
| `scope` | `Assortment`, `Group`, `Category`, `Label`, `Supplier` or `Place`. "What narrows the assortment: nothing, the member of the same name, or for Place the products placed or booked at the place and the places under it" |
| `group`, `category`, `label`, `supplier` | The product group, product category, label or supplier, for the scope of the same name |
| `place` | "One of the owner's stock places, for the scope Place. The rows are added at the places under it where the product is placed or booked." |
| `notCountedSince` | date-time. "Leaves out the products counted in the stock count's stock at or after this time" |

Every scope draws from "the active products of the owner's assortment that are not discontinued": a product that lies at the place but is not in the store's assortment is not added. The key needs the read scope of the group, category, label, supplier or place it names.

#### Moving and removing lines

```bash
# Move an uncounted line to another place of the owner; it then reads the expected quantity of that place
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-cap" \
  -H "Content-Type: application/json" \
  -d '{ "place": { "identifiers": { "com.example.id": "stockholm-shopfloor" } } }'

# Remove an uncounted line: {"deletedCount": 1, "info": "Deleted 1 items"}, and a GET of the line then answers null
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-cap"
```

A line's `product` and `place` can be changed while the count is `New` or `Ongoing`. A counted line is not deleted: send it to the [count queue](#the-count-queue) instead, or take it back to uncounted with `reset` (see [4.2](#42-recording-observations)).

#### What a create or a line refuses

| Request | Answer |
|---|---|
| no `owner`, from a key bound to no organization | `400` `A stock count needs an owner: name one in "owner", or call with a credential bound to an organization.` |
| a `stock` of another owner, on create or in a `PATCH` | `400` `The stock of a stock count must be one of the stocks of its owner.` |
| a `PATCH` of `stock` once the count is not `New` | `409` `The stock cannot be changed at this stage.` |
| a count that is left without a `stock` | `400` `A stock count needs a stock.` |
| a line, or a `PATCH` of one, at a place of another owner | `400` `The place of a stock count row must be one of its owner's stock places.` Nothing is made |
| a line for a product on another open count | `409` `The product is already on another open stock count.` |
| a line without `product` | `400` `A stock count row needs a product.` |
| a line for a product at a place the count already has a line for | `409` `The stock count already has a row for this product at this place.` |
| a `PATCH` of `product` or `place` of a line once the count is not `New` or `Ongoing` | `409` `The product and place of a line cannot be changed in this state.` |
| a line once the count is not `New` or `Ongoing` | `409` `Rows can only be added while the stock count is New or Ongoing.` |
| `POST /v1/stock-count-items` without a parent | `400` `A stock count item must be created under a stock count (POST /v1/stock-counts/{id}/items) or reference its parent.` |
| `DELETE` of a counted line | `409` `Counted rows are kept; send the row to the queue instead.` |
| `DELETE` of a line once the count is not `New` or `Ongoing` | `409` `Rows can only be removed while the stock count is New or Ongoing.` |
| `PATCH { "description": … }` on an `Approved` or `Cancelled` count | `409` `The description of an approved or cancelled stock count cannot be changed.` |
| `addProducts` without `scope` | `400` `A scope is required: Assortment, Group, Category, Label, Supplier or Place.` |
| `addProducts` with a scope and not its member, `{ "scope": "Group" }` | `400` `Scope Group needs "group".` |
| `addProducts` with a place of another owner | `400` `The place of a stock count row must be one of its owner's stock places.` |
| `addProducts` when nothing is in the scope | `400` `No products matched the scope.` |
| `addProducts` when every product in the scope is on another open count | `409` `Every product in scope is already on another open stock count.` |
| `addProducts` with a scope of more than about 2000 products | `400`; narrow the scope |
| `addProducts` once the count is not `New` or `Ongoing` | `409` `Products cannot be added in this state.` |

Under `stock:read` alone a `POST /v1/stock-counts` answers `400` `Found no matching 'stock count' using this index. Check identifiers.` and makes nothing, and an action answers `200` and changes nothing.

#### Finding counts

```bash
# The counts in progress at the Stockholm store, with their lines
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts~where(status=Ongoing,owner/identifiers/com.example.storeId=stockholm)~with(items)"

# One count and its lines
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1~with(items)"

# The lines of a count, with the product and place of each
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1/items~with(product,place)"
```

The examples below name the count `com.example.id=count-2026-q1` and its lines `com.example.id=count-item-…`. A count made in the back office has no identifier of yours: substitute the keys of the count you found.

### 4.2 Recording Observations

Observations are the actual counts made by staff. Multiple people can count the same item — each observation is recorded separately. An observation is posted on the line it belongs to, `POST /v1/stock-count-items/{key}/observations`; the line is the path, not a member of the body.

```bash
# 10 units of T-Shirt Red M counted in the backroom
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-tshirt-red/observations" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.id": "obs-tshirt-red-1" },
    "quantity": 10
  }]'
```

Response `200`:

```json
[
  {
    "@type": "stock count observation",
    "identifiers": { "key": "<key>", "com.example.id": "obs-tshirt-red-1" },
    "counter": { "@type": "person", "identifiers": { "key": "<key>" } },
    "quantity": "10",
    "instances": [
      { "@type": "product instance", "quantity": "10", "domain": {} }
    ],
    "timestamp": "2026-03-02T09:14:20.159Z"
  }
]
```

The first observation takes the count from `New` to `Ongoing`. An observation needs `quantity` or `instances`: a plain quantity for a product that is not tracked, `instances` for serial numbers and batches (see [6.4](#64-tracking-in-stock-counts)). `counter` is optional and names who counted: an existing person. An identifier that matches nobody is not refused: the observation answers `201` and its `counter` is a new agent with that identifier and no name. Without `counter` the observation reads the user of the key. `timestamp` is set by the server.

Each observation records:

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | common identifiers | External identifiers for the observation |
| `parent` | stock count item reference | The line the observation belongs to — the line in the path when it is posted |
| `counter` | agent reference | The user/agent who made the observation |
| `quantity` | decimal | The counted quantity |
| `instances` | product instances | The counted product instances (with quantity) |
| `timestamp` | date-time (read-only) | "When the observation was made" |

An observation is taken back with `DELETE /v1/stock-count-observations/{id}` while the count is `New` or `Ongoing`: the answer is `{"deletedCount": 1, "info": "Deleted 1 items"}`, and a line that loses its only observation reads `"counted": false` again. The action `reset` on a line removes every observation of it at once, under the same condition:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-tshirt-red" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "reset": true } }'
```

A line's `countedInstances` can be written in place of posting observations: `PATCH /v1/stock-count-items/{id}` with `{ "countedInstances": { "replace": [ { "quantity": "4" } ] } }` removes the line's observations and records one observation of the units listed. The line then reads `"countedQuantity": "4"`. An empty list counts the line as none found: `"counted": true`, `"countedQuantity": "0"`, and one observation of `"0"`. `reset` takes the count of the line back.

| Request | Answer |
|---|---|
| an observation with neither `quantity` nor `instances` | `400` `A stock count observation must have a quantity or instances specified.` |
| an observation on an excluded line | `400` `Observations cannot be added to an excluded stock count item.` |
| an observation once the count is not `New` or `Ongoing` | `409` `Observations cannot be added in this state.` The line and its observations stay as they were |
| a `replace` of `countedInstances` once the count is not `New` or `Ongoing` | `409` `Observations cannot be removed in this state.` The line stays as it was |
| `POST /v1/stock-count-observations` without a parent | `400` `A stock count observation must be created under a stock count item (POST /v1/stock-count-items/{id}/observations) or reference its parent.` |
| `DELETE` of an observation once the count is not `New` or `Ongoing` | `409` `Observations cannot be removed in this state.` |
| `reset` once the count is not `New` or `Ongoing` | `409` `A row can only be reset while the stock count is New or Ongoing.` |

A `Completed` count is taken back to `Ongoing` for more counting with the action `resume` (see [4.4](#44-approving-a-stock-count)).

### 4.3 Reviewing Variances

After observations are recorded, read back the count items to see computed variances:

```bash
# Get the stock count with items and their observations
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1~with(items~with(observations))"
```

Each stock count item has these computed fields. Two of them, `withinTolerance` and `varianceValue`, are not in a plain `GET`; name them:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1/items~just(product,counted,settled,excluded,expectedQuantity,countedQuantity,overageQuantity,shortageQuantity,withinTolerance,varianceValue)"
```

Response `200`, with 10 of 12 red T-shirts counted, the blue ones counted in full and the jeans not counted yet:

```json
[
  {
    "@type": "stock count item",
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "JEANS-BLACK-32" }, "name": "Jeans Black 32" },
    "counted": false,
    "settled": false,
    "excluded": false,
    "expectedQuantity": "4",
    "countedQuantity": "0",
    "overageQuantity": "0",
    "shortageQuantity": "4",
    "withinTolerance": null,
    "varianceValue": null
  },
  {
    "@type": "stock count item",
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-RED-M" }, "name": "T-Shirt Red M" },
    "counted": true,
    "settled": false,
    "excluded": false,
    "expectedQuantity": "12",
    "countedQuantity": "10",
    "overageQuantity": "0",
    "shortageQuantity": "2",
    "withinTolerance": false,
    "varianceValue": "-40"
  },
  {
    "@type": "stock count item",
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-BLUE-L" }, "name": "T-Shirt Blue L" },
    "counted": true,
    "settled": false,
    "excluded": false,
    "expectedQuantity": "7",
    "countedQuantity": "7",
    "overageQuantity": "0",
    "shortageQuantity": "0",
    "withinTolerance": null,
    "varianceValue": null
  }
]
```

| Field | Description |
|-------|-------------|
| `counted` | Whether any observations have been recorded — or whether approval settled the line (see `settled`) |
| `settled` | "Whether this line's zero was posted by approval settlement rather than counted by someone. `counted` is true on such a line. A settled line with `expectedQuantity` 0 was never looked at and left stock untouched; a settled line with a non-zero `expectedQuantity` is a write-off whose stock was adjusted to zero." |
| `excluded` | "Whether this line was excluded from the count, so approval left its stock untouched. The line and whatever was counted on it stay on the count." |
| `expectedQuantity` | System's stock level, captured as a snapshot at the time of the first count |
| `countedQuantity` | Total from the most recent observation(s) |
| `overageQuantity` | Positive variance (counted more than expected) |
| `shortageQuantity` | Negative variance (counted fewer than expected) |
| `withinTolerance` | "Whether the variance of this item is within the tolerance set for its product; absent when the item is uncounted or no tolerance is set" |
| `varianceValue` | "The signed variance valued at the item's unit cost, in the functional currency of the stock count's owner; absent when the item is uncounted, has no variance or its product carries no value" |

#### Tolerance and the value of a difference

`withinTolerance` is `null` until a tolerance applies to the product. In the example the red T-shirt has `stockCountShortageTolerancePercentage` `5`, and a shortage of 2 of 12 is outside it: the line reads `"withinTolerance": false`. A count with a line outside tolerance is refused by `approve` and goes through `submitForReview` and `approveOutOfTolerance` instead (see [4.4](#44-approving-a-stock-count)).

`varianceValue` is the difference times what the stock carries one unit at: 2 units short at 20 read `"-40"`. A product the stock carries at no value, such as stock brought in by a stock adjustment, reads `null`, before and after approval.

#### Asking for a recount

A counted line that looks wrong is sent back to be counted again:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-tshirt-red" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "requestRecount": { "reason": "Looks short" } } }'
```

Response `200`. The line waits for a recount and keeps its count in `quantityBeforeRecount`; a `Completed` count goes back to `Ongoing`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-tshirt-red~just(awaitingRecount,quantityBeforeRecount,recountReason,recountRequestedAt,counted,countedQuantity)"
```

```json
{
  "@type": "stock count item",
  "awaitingRecount": true,
  "quantityBeforeRecount": "10",
  "recountReason": "Looks short",
  "recountRequestedAt": "2026-03-02T09:20:27.110Z",
  "counted": true,
  "countedQuantity": "10"
}
```

The next observation on the line ends the wait. After an observation of 11 the same read answers `"awaitingRecount": false`, `"quantityBeforeRecount": "10"`, `"countedQuantity": "11"`, and the line's variance is the new one: `"shortageQuantity": "1"`, `"varianceValue": "-20"`.

| Member | Type | What it is |
|---|---|---|
| `awaitingRecount` | boolean, read-only | Whether a recount has been asked for and not yet made |
| `quantityBeforeRecount` | decimal, read-only | The counted quantity at the moment the recount was asked for |
| `recountReason` | string, read-only | "Why a recount of this item was asked for" |
| `recountRequestedBy` | agent, read-only | "The agent who asked for the latest recount of this item" |
| `recountRequestedAt` | date-time, read-only | "When the latest recount of this item was asked for" |

`reason` may be left out: `{ "requestRecount": {} }` asks without one. `{ "actions": { "withdrawRecount": true } }` withdraws the request, so that the earlier count stands. The five members read under `stock:read`; the two actions need `stock:write`.

| Request | Answer |
|---|---|
| `requestRecount` on a line that is uncounted or excluded | `409` `Only counted rows that are not excluded can be recounted.` |
| `withdrawRecount` on a line with no recount asked for | `409` `No recount is requested on this row.` |
| `requestRecount` on a line of a `Cancelled` count | `409` `A cancelled stock count cannot be recounted.` |
| `requestRecount` on a line of an `Approved` count | `409` `An approved stock count cannot be recounted.` |
| `withdrawRecount` on a line of an `Approved` count | `409` `An approved stock count cannot be changed.` |
| `withdrawRecount` on a line that awaits a recount, on a `Cancelled` count | `409` `A cancelled stock count cannot be changed.` |
| `approve` while a line waits | `409` `Stock count has 1 line(s) awaiting recount; count them again before approving.` |

> **Note:** `expectedQuantity` is a **snapshot** captured at the time of the first observation, not a live value. Later stock movements won't change it.

> **Note:** Even if `countedQuantity` equals `expectedQuantity`, a shortage or overage can still exist at the instance level when tracking is used — e.g., the right total quantity but wrong serial numbers.

### 4.4 Approving a Stock Count

A count is moved on by its actions. An action is written in a `PATCH` of the count, `{ "actions": { "<name>": true } }`, which answers the count, or posted to its own address, `POST /v1/stock-counts/{id}/actions/<name>` with the body `true`, which answers `null`: read the count's `status` to see what happened. Several actions in one body run in the order of this table.

| Action | What it does |
|---|---|
| `addProducts` | Adds lines by a scope, see [4.1](#41-creating-a-stock-count) |
| `resume` | "Reopens a Completed or PendingReview stock count for counting. Nothing happens on a New or Ongoing one; an Approved or Cancelled one is refused." |
| `complete` | "Completes the counting of a New or Ongoing stock count. Nothing happens once it is completed; an Approved or Cancelled one is refused." |
| `zeroUncountedItems` | "Counts every uncounted row as zero, so that approval writes its stock off. Only on a Completed or PendingReview stock count." |
| `excludeUncountedItems` | "Counts the uncounted rows that expect nothing as zero, then excludes every other uncounted row, so that approval leaves its stock untouched, and puts the queue entries behind the excluded rows back on the queue. Only on a Completed or PendingReview stock count." |
| `submitForReview` | "Parks a Completed stock count for approval outside tolerance. Nothing happens when it is PendingReview." |
| `approve` | "Approves a Completed or PendingReview stock count: its uncounted rows that expect nothing are counted as zero, the counted quantities are booked into stock and the queue entries behind the rows are closed. Refused when the stock count has no rows, while a row is uncounted or awaits a recount, and when a count is outside tolerance. Nothing happens when it is Approved." |
| `approveOutOfTolerance` | "Approves as approve does, also when a count is outside tolerance." |
| `cancel` | "Cancels the stock count and puts the queue entries behind its rows back on the queue. Nothing happens when it is Cancelled; an Approved one is refused." |

The example count has two lines counted and the jeans line uncounted. Counting is ended first:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "complete": true } }'
```

Response `200`, the count with `"status": ["Completed"]`. `Completed` says that counting has ended, not that every line was counted, and approval asks for a decision on the uncounted lines:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "approve": true } }'
```

Response `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Stock count has 1 uncounted item(s); zero or exclude them before approving."
}
```

The uncounted lines are settled in one of two ways. `excludeUncountedItems` leaves their stock as it is; `zeroUncountedItems` writes it off:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "excludeUncountedItems": true } }'
```

Response `200`. The jeans line then reads `"counted": false, "settled": false, "excluded": true`. The count is still not approved, because the red T-shirts are outside tolerance:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "approve": true } }'
```

Response `409` `Stock count is outside tolerance on 1 count(s); elevated approval is required.` Such a count is parked for review and approved from there:

```bash
# Completed -> PendingReview
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "submitForReview": true } }'

# PendingReview -> Approved
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "approveOutOfTolerance": true } }'
```

Both answer `200`; the count reads `["PendingReview"]` after the first and `["Approved"]` after the second. A count with every line within tolerance, or with no tolerance set, is approved by `approve` alone, and settling and approving fit in one body: `{ "actions": { "excludeUncountedItems": true, "approve": true } }`. A body whose last action is refused changes nothing: the earlier actions of the same body are not kept.

When a stock count is approved, it generates **stock count records** — the immutable, posted adjustments that actually change stock levels. The product's stock rows then read the counted quantity and the time of the approval as `lastCountedAt` (see [3.5](#35-reading-stock-levels)).

**A count in one request.** A body can make, count and approve a count in one go, with the observations inside the lines:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-counts" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.id": "count-backroom-blue" },
    "owner": { "identifiers": { "com.example.storeId": "stockholm" } },
    "description": "Backroom, blue T-shirts",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-BLUE-L" } },
        "place": { "identifiers": { "com.example.id": "stockholm-backroom" } },
        "observations": [ { "quantity": 6 } ]
      }
    ],
    "actions": { "complete": true, "approve": true }
  }]'
```

Response `200`: the count with `"status": ["Approved"]` and the line with `"expectedQuantity": "7"`, `"countedQuantity": "6"`, `"shortageQuantity": "1"`. The product then reads `"physicalQuantity": "6"` at the backroom.

**Cancelling.** `{ "actions": { "cancel": true } }` ends a count without booking anything; it reads `["Cancelled"]`. A second `cancel` answers `200`.

| Request | Answer |
|---|---|
| `approve` on a count that is not completed | `409` `Stock count must be completed before it can be approved.` |
| `approve` with uncounted lines that expect stock | `409` `Stock count has 1 uncounted item(s); zero or exclude them before approving.` |
| `approve` while a line awaits a recount | `409` `Stock count has 1 line(s) awaiting recount; count them again before approving.` |
| `approve` with a line outside tolerance | `409` `Stock count is outside tolerance on 1 count(s); elevated approval is required.` |
| `approve` on a count without lines | `409` `There are no rows to approve.` |
| `approve` with lines that have no product or no place | `409` `Stock count has 1 row(s) without product or place; fix or exclude them before approving.` |
| `approve` on a `Cancelled` count | `409` `A cancelled stock count cannot be approved.` |
| `cancel` on an `Approved` count | `409` `An approved stock count cannot be cancelled.` |
| `resume` on an `Approved` or `Cancelled` count | `409` `An approved or cancelled stock count cannot be resumed.` |
| `complete` on an `Approved` or `Cancelled` count | `409` `An approved or cancelled stock count cannot be completed.` |
| `zeroUncountedItems` or `excludeUncountedItems` on a count that is not completed | `409` `Uncounted rows can only be settled on a completed stock count.` |
| `submitForReview` on a count that is not completed | `409` `Only a completed stock count can be submitted for review.` |

`approve` on an `Approved` count answers `200` and changes nothing.

**What settling does to the lines nobody counted.** `approve` and `excludeUncountedItems` register every uncounted line that expects nothing as counted with zero, and `zeroUncountedItems` does the same to the uncounted lines that expect stock. Both then read `counted: true` and `countedQuantity "0"`; `settled` is the only member that tells either from a zero someone actually counted, and `expectedQuantity` tells the two settled cases apart. Both members are read-only, in the default body of a stock count item (`~with(items)` carries them; a new line reads `"settled": false, "excluded": false`), and present under the read-only stock scope too.

| Line | `counted` | `settled` | `excluded` | `expectedQuantity` | `countedQuantity` | Stock |
|---|---|---|---|---|---|---|
| Settled, nothing expected | `true` | `true` | `false` | `"0"` | `"0"` | untouched |
| Write-off | `true` | `true` | `false` | `"7"` | `"0"` | adjusted to zero |
| Hand-counted zero | `true` | `false` | `false` | `"0"` | `"0"` | adjusted if it differed |
| Excluded | as counted | — | `true` | — | as counted | untouched |

A consumer that sets absolute stock levels from a count keeps every line someone looked at and every write-off, and drops the settled no-stock lines and the excluded ones:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1/items~where(counted=true,!excluded)~either(!settled,expectedQuantity!=0)"
```

`~where(counted=true,!settled)` alone is not the recipe: it drops the write-offs and leaves the consumer at the old quantity while CommerceOS holds zero. An `excluded` line stays in `items` with its observations but never adjusts stock; a counted line can be excluded.

```bash
# Read the current status
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1~just(identifiers,status)"
```

### 4.5 Stock Count Records — The Source of Truth

> **Critical:** Stock counts are working documents. Stock count **records** are the source of truth for what actually changed. Always use stock count records when you need to know the actual posted stock quantity changes.

```bash
# List all stock count records
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-records"

# Get a specific stock count record with items
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-records/key=abc123~with(items)"

# Get stock count records for a specific stock count
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-2026-q1/records~with(items)"
```

Each stock count record item shows the actual posted change:

```json
{
  "@type": "stock count record item",
  "product": {
    "identifiers": { "com.example.sku": "TSHIRT-RED-M" },
    "name": "T-Shirt Red M"
  },
  "place": {
    "identifiers": { "com.example.id": "stockholm-backroom" }
  },
  "increaseQuantity": "0",
  "decreaseQuantity": "1"
}
```

| Field | Type | Description |
|-------|------|-------------|
| `product` | product reference | The product that was adjusted |
| `place` | place reference | The location of the adjustment |
| `increaseQuantity` | decimal (read-only) | How much stock was added |
| `decreaseQuantity` | decimal (read-only) | How much stock was removed |
| `increaseInstances` | product instances | Specific instances added (when tracking) |
| `decreaseInstances` | product instances | Specific instances removed (when tracking) |

---

## The Count Queue

The stock count queue, `/v1/stock-count-requests`, holds products that are to be counted later: a product at a place, with a note on why. Someone who sees an empty shelf queues it; whoever plans the counting puts the queued entries on a count. The collection reads under `stock:read` and is written under `stock:write`.

An entry's `status` is one of:

| Status | Meaning |
|---|---|
| `Queued` | Waiting to be put on a count |
| `OnCount` | On a line of an open stock count |
| `Counted` | Closed: the count it was on is approved |
| `Removed` | Taken off the queue with `DELETE` while it was `Queued` |

### Queueing a product

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.id": "recount-jeans" },
    "owner": { "identifiers": { "com.example.storeId": "stockholm" } },
    "product": { "identifiers": { "com.example.sku": "JEANS-BLACK-32" } },
    "place": { "identifiers": { "com.example.id": "stockholm-shopfloor" } },
    "notes": "Shelf looks empty"
  }]'
```

Response `200`:

```json
[
  {
    "@type": "stock count request",
    "identifiers": { "key": "<key>", "com.example.id": "recount-jeans" },
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "stockholm" }, "name": "Stockholm Store" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "JEANS-BLACK-32" }, "name": "Jeans Black 32" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.id": "stockholm-shopfloor" }, "name": "Shop Floor" },
    "notes": "Shelf looks empty",
    "status": ["Queued"],
    "timestamp": "2026-03-02T10:02:48.495Z"
  }
]
```

| Member | Type | What it is |
|---|---|---|
| `identifiers` | common identifiers | "The identifiers of the entry" |
| `owner` | agent | "The owner of the stock to count; the caller's organization when left out" |
| `product` | product, required on create | "The product to count" |
| `place` | place, required on create | "The stock place to count the product at, one of the owner's stock places" |
| `notes` | string | "A note on why the product is to be counted" |
| `status` | string[], read-only | "Queued, OnCount, Counted or Removed" |
| `sourceStockCount` | stock count, read-only | "The stock count that sent the row back to the queue". In a plain read when the entry has one, left out when it has none; named in `~just` or `~with` it then reads `null` |
| `stockCountItem` | stock count item, read-only | "The stock count row the entry is on" |
| `createdBy` | agent, read-only | "The agent of the user who queued the entry" |
| `timestamp` | date-time, read-only | "When the entry was queued" |
| `actions` | | `createStockCount`, see below |

"An owner has one open entry for each product and place; a POST for a product and place that already have one answers that entry." Such a `POST` makes no second entry, and the entry keeps its notes. The entry takes the identifier of the later body in place of the one it had under that name: address it by what the answer holds.

"Owner, product, place and notes are set when the entry is made and cannot be changed": a `PATCH` of them answers `200` and changes nothing.

The open entries for a product at a place also read on the product, as `stockCountRequests` of its `stockPlaceAccounts` row (see [3.5](#35-reading-stock-levels)).

### Putting an entry on a count

The action `createStockCount` puts a queued entry on a stock count. With `{}` it makes a new count in `New` for the entry's owner; with `stockCount` it adds a line to an open count of that owner:

```bash
# On a new count
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests/com.example.id=recount-jeans" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "createStockCount": {} } }'

# On a count that is New or Ongoing
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests/com.example.id=recount-tshirt-blue" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "createStockCount": { "stockCount": { "identifiers": { "com.example.id": "count-2026-q2" } } } } }'
```

Response `200` to the first, the entry with its line (the answer is cut: the entry's `owner`, `product`, `place`, `createdBy` and `actions` are left out):

```json
{
  "@type": "stock count request",
  "identifiers": { "key": "<key>", "com.example.id": "recount-jeans" },
  "notes": "Shelf looks empty",
  "status": ["OnCount"],
  "stockCountItem": {
    "@type": "stock count item",
    "identifiers": { "key": "<key>" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "JEANS-BLACK-32" }, "name": "Jeans Black 32" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.id": "stockholm-shopfloor" }, "name": "Shop Floor" },
    "counted": false,
    "settled": false,
    "excluded": false,
    "expectedQuantity": "4",
    "countedQuantity": "0",
    "overageQuantity": "0",
    "shortageQuantity": "4"
  },
  "timestamp": "2026-03-02T10:02:48.495Z"
}
```

The new count has no identifier of yours. Reach it through the entry, and count it as any other count (Part 4):

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests/com.example.id=recount-jeans/stockCountItem/parent~just(identifiers,status)"
```

```json
{ "@type": "stock count", "identifiers": { "key": "<key>" }, "status": ["New"] }
```

When the count is approved the entry reads `["Counted"]`. When the count is cancelled, or the entry's line is excluded with `excludeUncountedItems`, the entry goes back on the queue.

### Sending a line back to the queue

From the other side, a line of a count that cannot be counted in this round is sent to the queue with the action `sendToQueue` on the line. The line is excluded from its count, and its product and place are queued, with the count as `sourceStockCount`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-cap" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "sendToQueue": true } }'
```

Response `200`, the line with `"excluded": true`. The queue then has an entry for it:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests~where(status=Queued)~just(product,place,status,sourceStockCount)"
```

The entry reads `"status": ["Queued"]` and `"sourceStockCount"` with the count the line is on. An entry queued with a `POST` has no `sourceStockCount` in a plain read; named in `~just` or `~with`, as here, it reads `"sourceStockCount": null`. Nothing happens when the line is excluded already. In a state of the count where lines cannot be excluded, the action answers `409` `Items cannot be excluded in this state.`

### Taking an entry off the queue

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests/com.example.id=recount-cap"
```

Response `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`. The entry is not gone: a `Queued` entry reads `["Removed"]` afterwards and stays readable.

A `DELETE` of an entry that is `OnCount` also answers `200`, and the entry then reads `["Counted"]` although nothing was counted; its line stays on the count. To take a product off a count, delete the uncounted line or send it to the queue instead.

### What the queue refuses

| Request | Answer |
|---|---|
| an entry without `product` or without `place` | `400` `A stock count request needs a product and a place.` |
| a `place` of another owner | `400` `The place of a stock count request must be one of its owner's stock places.` |
| no `owner`, from a key bound to no organization | `400` `A stock count request needs an owner: name one in "owner", or call with a credential bound to an organization.` |
| `createStockCount` on an entry that is not `Queued` | `409` `Only a queued stock count request can be put on a stock count.` |
| `createStockCount` for a product that is on another open count | `409` `The product is already on another open stock count.` |
| `createStockCount` with a `stockCount` that is closed or of another owner | `409` `The stock count must be open and belong to the request's owner.` |
| `DELETE` of an entry that is `Removed` | `409` `The stock count request is no longer open.` |

Under `stock:read` alone a `POST` answers `400` `Found no matching 'stock count request' using this index. Check identifiers.`

---

## Revaluing Stock

A stock revaluation changes the value that stock is carried at, with no change of its quantity: a write-down at season end, a correction of a cost. It is made with `POST /v1/stock-revaluations` and is posted in the same moment; there is no draft. The collections `/v1/stock-revaluations` and `/v1/stock-revaluation-items` read under `stock:read` and are written under `stock:write`. The reasons are at `/v1/stock-revaluation-reasons`.

Two things are in place before the example. The store has a preferred currency (`PATCH /v1/stores/{id}` `{ "preferredCurrency": { "identifiers": { "currencyCode": "SEK" } } }`), or the body names `currency`. The reason exists: `POST /v1/stock-revaluation-reasons` `{ "identifiers": { "com.example.id": "nrv" }, "name": "Net realisable value", "active": true }`. Unlike a stock adjustment, a revaluation does not create a reason it is given: an identifier no reason has answers `400` `Invalid stock revaluation reason match. Must match exactly one existing stock revaluation reason.`

The Stockholm store holds 10 red T-shirts, carried at 20 each. They are written down to 15 each:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-revaluations" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.id": "reval-2026-03" },
    "owner": { "identifiers": { "com.example.storeId": "stockholm" } },
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "unitAfterValue": "15",
        "reason": { "identifiers": { "com.example.id": "nrv" } },
        "manualNotes": "Season end"
      }
    ]
  }]'
```

Response `200`. The row reads every value before, as the change and after, for the whole quantity and per unit:

```json
[
  {
    "@type": "stock revaluation",
    "timestamp": "2026-03-31T16:51:10.067Z",
    "identifiers": { "key": "<key>" },
    "posted": true,
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "stockholm" }, "name": "Stockholm Store" },
    "stock": { "@type": "stock", "identifiers": { "key": "<key>", "com.example.id": "default-stock" }, "name": "Default Stock" },
    "currency": { "@type": "currency", "identifiers": { "key": "<key>", "currencyCode": "SEK" } },
    "items": [
      {
        "@type": "stock revaluation item",
        "identifiers": { "key": "<key>" },
        "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-RED-M" }, "name": "T-Shirt Red M" },
        "quantity": "10",
        "reason": { "@type": "stock revaluation reason", "identifiers": { "key": "<key>", "com.example.id": "nrv" }, "name": "Net realisable value", "active": true },
        "totalBeforeValue": "200",
        "unitBeforeValue": "20",
        "totalDeltaValue": "-50",
        "unitDeltaValue": "-5",
        "totalAfterValue": "150",
        "unitAfterValue": "15",
        "manualNotes": "Season end"
      }
    ]
  }
]
```

(The answer is cut: each row also reads its `productInstances`.) The answer to the `POST` holds the `key` and, but for the first revaluation written under a new identifier name, the identifier of the body; a `GET` reads both. The revaluation is reached by the identifier of the body: `GET /v1/stock-revaluations/com.example.id=reval-2026-03`.

The product's stock row then reads the new value:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M/stockAccounts/com.example.id=default-stock~with(totalStockValue,unitStockValue)"
```

```json
{ "@type": "product stock account", "totalQuantity": "10", "totalStockValue": "150", "unitStockValue": "15" }
```

(The answer is cut to three members; the whole row is in [3.5](#35-reading-stock-levels).)

**The revaluation:**

| Member | Type | What it is |
|---|---|---|
| `identifiers` | stock revaluation identifiers | "The identifiers used to identify this stock revaluation" |
| `timestamp` | date-time, read-only | The moment the revaluation was posted. A body names no timestamp |
| `transactionId` | string, read-only | "A unique identifier for the stock revaluation transaction" |
| `posted` | boolean, read-only | "Whether the revaluation has been posted to stock" |
| `owner` | agent | "The organization whose stock is revalued. Optional on create: when omitted, the organization the caller is bound to." |
| `stock` | stock | "The logical stock that is revalued, one of the owner's. Optional on create: when omitted, the owner's default stock." |
| `currency` | currency | "The currency of the values. Optional on create: when omitted, the preferred currency of the owner, or of the nearest organization above it that has one." |
| `items` | stock revaluation item[], required on create | "The rows of this stock revaluation, one for each revalued product" |

**A row.** State exactly one of the four values; the server works out the others.

| Member | Type | What it is |
|---|---|---|
| `product` | product, required on create | "The product that is revalued" |
| `quantity` | decimal | "The quantity that is revalued, in base units. Optional on create: when omitted, what the stock holds of the product." |
| `totalDeltaValue` | decimal | "The change of the value of the quantity: negative for a write-down" |
| `unitDeltaValue` | decimal | "The change of the value of a base unit" |
| `totalAfterValue` | decimal | "The value of the quantity after the revaluation. It cannot be below zero." |
| `unitAfterValue` | decimal | "The value of a base unit after the revaluation" |
| `totalBeforeValue` | decimal, read-only | "The value of the quantity before the revaluation, as it was when the revaluation was posted" |
| `unitBeforeValue` | decimal, read-only | "The value of a base unit before the revaluation" |
| `reason` | stock revaluation reason | "The reason for the revaluation" |
| `manualNotes` | string | "A note on the row" |
| `package` | product package | "The package the row is presented in. Quantities and unit values are in base units also when a package is set." |
| `productInstances` | product instances | "The units that are revalued, for a product that is tracked by serial number or batch" |

A revaluation also gives a first value to stock that is carried at nothing, such as stock brought in by a stock adjustment: 10 units at `0` with `"unitAfterValue": "20"` read `"totalBeforeValue": "0"`, `"totalDeltaValue": "200"`, `"totalAfterValue": "200"`.

**A row that names units of a batch revalues the stock of that batch.** On a stock of 4 units of one batch bought at 20 and 8 of another bought at 30, a row with `"productInstances": [{ "quantity": "4", "batch": {…the second batch…} }]` and `"unitAfterValue": "25"` reads `"quantity": "4"`, `"totalBeforeValue": "120"`, `"unitBeforeValue": "30"`, `"totalDeltaValue": "-20"`, `"totalAfterValue": "100"`, and the stock's value goes from 320 to 300. The same row for the first batch reads `"totalBeforeValue": "80"`, `"unitBeforeValue": "20"`. The example is in [Working with Stock → Stock Revaluations](../../reference/working-with/stock.md#stock-revaluations).

**A part of a purchase is carried at its share of the cost.** Of 6 units bought for 180, a row with `"quantity": "4"` reads `"totalBeforeValue": "120"`, and when 4 of the 6 leave the stock the rest is carried at `"totalStockValue": "60"`.

**A posted revaluation is not changed or deleted.** A `PATCH` answers `200` and changes nothing; a mistake is corrected with another revaluation. The revaluations are listed by time as other records are: `GET /v1/stock-revaluations/after/2026-03-01T00:00:00Z`.

| Request | Answer |
|---|---|
| a body with `timestamp` | `400` `The time of a stock revaluation is the moment it is posted.` |
| a body with `"posted": false` | `400` `A stock revaluation is posted when it is made.` |
| a row with two of the four values | `400` `State one of totalDeltaValue, unitDeltaValue, totalAfterValue and unitAfterValue on a row.` |
| a row with none of them | `400` `A stock revaluation row needs one of totalDeltaValue, unitDeltaValue, totalAfterValue and unitAfterValue.` |
| no `items`, or an empty list | `400` `A stock revaluation needs at least one row.` |
| a change that takes the value below zero | `400` `Could not post the stock revaluation: Revaluation would take the carrying value below zero.` |
| a `stock` of another owner | `400` `The stock of a stock revaluation must be one of the stocks of its owner.` |
| no `currency`, and no preferred currency on the owner or above it | `400` `A stock revaluation needs a currency: name one in "currency", or give the owner a preferred currency.` |
| a row with a `reason` whose identifier no reason has | `400` `Invalid stock revaluation reason match. Must match exactly one existing stock revaluation reason.` Nothing is made |
| no `owner`, from a key bound to no organization | `400` `A stock revaluation needs an owner: name one in "owner", or call with a credential bound to an organization.` |
| `DELETE` of a revaluation | `409` `A posted stock revaluation cannot be deleted.` |
| `POST /v1/stock-revaluation-items` | `409` `A stock revaluation row is created with its stock revaluation.` |

Under `stock:read` alone a `POST` answers `400` `Found no matching 'stock revaluation' using this index. Check identifiers.` and makes nothing.

---

## Part 5: Stock Transfers — Moving Stock Between Logical Stocks

The API describes a `stock transfer` as:

> A logical instruction to move stock between two different logical stocks of the same agent, optionally backed by a shipment for physical movement. Transfers between agents are not supported yet

So a transfer stays **within one agent** and moves between **two different logical stocks** of that agent — default stock to consignment stock, sales stock to display stock, a warehouse's main stock to its returns stock. Both rules are enforced when the transfer is created; see [Two rules on create](#two-rules-on-create) below and [5.4 Inter-Store Transfers](#54-inter-store-transfers) for moving goods between agents.

Like stock counts, stock transfers do **not** directly post stock changes. Instead, they generate **stock transfer records** when actions are performed.

> **Critical:** You should **NEVER** use stock transfers as a source of truth for actual changes made. **ALWAYS** consult the stock transfer records for this.

### 5.1 Creating a Stock Transfer

Example: moving 10 units from the Stockholm store's default stock into its consignment stock.

Start by finding the agent's stocks, so you can name a non-default one:

```bash
# All logical stocks (stock:read is enough to list them)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stocks"

# Or just the ones belonging to this agent
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stocks"
```

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "transfer-001" },
    "sender": { "identifiers": { "com.example.storeId": "stockholm" } },
    "receiver": { "identifiers": { "com.example.storeId": "stockholm" } },
    "senderStock": { "identifiers": { "com.example.id": "default-stock" } },
    "receiverStock": { "identifiers": { "com.example.id": "consignment-stock" } },
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "quantity": 10
      }
    ]
  }'
```

A row's identifier in the create is not stored: read the rows' `key`s from the answer.

Name stocks of the transfer's agent in `senderStock` and `receiverStock`. A stock transfer does not refuse another agent's stock: a transfer with `sender` and `receiver` store A and `receiverStock` a stock of store B answers `201`, and after `tryFulfill` store A's default stock is down by the quantity and store B's stock up by it. A stock with no owner (made with `POST /v1/stocks`) is taken the same way.

`senderStock` and `receiverStock` must name stocks that exist. A stock transfer that names an identifier no stock has answers `201` and makes a stock with that identifier, without a name and without an owner; `tryFulfill` then takes the quantity out of that new stock, which goes negative, and adds it to the receiver stock. Read `GET /v1/stores/{id}/stocks` first and name what it lists, or leave `senderStock` out for the default stock.

Response `201` (abbreviated) — the transfer starts with status `"New"` and echoes both stocks:

```json
{
  "@type": "stock transfer",
  "identifiers": { "com.example.id": "transfer-001", "key": "<key>" },
  "sender": { "@type": "store", "identifiers": { "com.example.storeId": "stockholm" }, "name": "Stockholm" },
  "receiver": { "@type": "store", "identifiers": { "com.example.storeId": "stockholm" }, "name": "Stockholm" },
  "senderStock": { "@type": "stock", "identifiers": { "com.example.id": "default-stock" }, "name": "Default Stock" },
  "receiverStock": { "@type": "stock", "identifiers": { "com.example.id": "consignment-stock" }, "name": "Consignment Stock" },
  "status": ["New"]
}
```

#### Two rules on create

**Rule 1 — `receiver` must be the same agent as `sender`.** Transfers between different agents (store → store, warehouse → store, …) are refused:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers" \
  -H "Content-Type: application/json" \
  -d '{
    "sender": { "identifiers": { "com.example.storeId": "stockholm" } },
    "receiver": { "identifiers": { "com.example.storeId": "gothenburg" } },
    "items": [
      { "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } }, "quantity": 1 }
    ]
  }'
```

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Stock transfers between different agents are not supported."
}
```

`receiver` is still required on create; it just has to name the same agent as `sender`.

**Rule 2 — `senderStock` and `receiverStock` must differ.** A stock-to-itself transfer would be a no-op that still produced records for integrations, so it is refused:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers" \
  -H "Content-Type: application/json" \
  -d '{
    "sender": { "identifiers": { "com.example.storeId": "stockholm" } },
    "receiver": { "identifiers": { "com.example.storeId": "stockholm" } },
    "items": [
      { "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } }, "quantity": 1 }
    ]
  }'
```

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "A stock transfer must be between two different stocks."
}
```

> **Omitting both stocks is refused.** `senderStock` and `receiverStock` default to the agent's default stock when omitted, which on a same-agent transfer is the *same* stock on both sides. So **every create needs at least one of `senderStock` / `receiverStock` set to a non-default stock of the agent.** List the agent's stocks with `GET /v1/stocks` or `GET /v1/stores/{id}/stocks` and name one explicitly. The same `400` comes back when both stocks are given explicitly and resolve to the same stock.

The four field descriptions the API publishes:

| Field | Published description |
|-------|-----------------------|
| `stock transfer` | "A logical instruction to move stock between two different logical stocks of the same agent, optionally backed by a shipment for physical movement. Transfers between agents are not supported yet" |
| `receiver` | "The agent receiving the stock. Must be the same agent as the sender, since transfers between agents are not supported yet" |
| `senderStock` | "The sender's logical stock to transfer from, or their default stock if not provided. Must differ from receiverStock" |
| `receiverStock` | "The receiver's logical stock to transfer to, or their default stock if not provided. Must differ from senderStock" |

> **References need the `identifiers` wrapper.** Write `"sender": { "identifiers": { "com.example.storeId": "stockholm" } }`, never a bare `"sender": { "key": "…" }`. A bare `{ "key": … }` object is not a reference — it resolves to a new placeholder agent instead of the existing one, and the transfer is then refused as a cross-agent transfer even though you named the same store twice.

The rows of a transfer are given when it is created; none can be added afterwards. A `POST` to `/v1/stock-transfer-items` answers `201` and makes an item that belongs to no transfer and cannot be deleted: do not send it. A `POST` to `/v1/stock-transfers/{id}/items` answers `null` and makes nothing.

### 5.2 Stock Transfer Lifecycle — Commit, Fulfill, Cancel

Stock transfers have three actions that drive the lifecycle:

| Action | What it does | Status transition |
|--------|-------------|-------------------|
| `tryCommit` | Takes the quantity out of the sender stock: its `totalQuantity` and `availableQuantity` (in `stockAccounts` and `stockLevels`) go down by it at once, and so does `availableQuantity` of the place's entry; `physicalQuantity` of the entry does not change. `reservedQuantity` stays as it was. The receiver stock gets the quantity at `tryFulfill`. | New → Committed |
| `tryFulfill` | Completes the movement. Commits first if needed; the receiver stock then gets the quantity: its `totalQuantity` and `availableQuantity` go up by it. No place's `physicalQuantity` changes. | New/Committed → Fulfilled |
| `tryCancel` | Puts the committed quantity back in the sender stock. | Committed → Cancelled |

Actions are invoked via `PATCH` on the stock transfer:

```bash
# Commit: take the quantity out of the sender stock
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-001" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "tryCommit": true } }'

# Fulfill: complete the stock movement (commits first if not already committed)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-001" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "tryFulfill": true } }'

# Cancel: put the committed quantity back in the sender stock (only works on committed transfers)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-001" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "tryCancel": true } }'
```

> **Tip:** `tryFulfill` is the most common action. It commits and fulfills in one step. Use `tryCommit` separately if you need a two-phase process where the quantity leaves the sender's available stock before the physical movement happens. Nothing is reserved: `reservedQuantity` stays as it was.

After fulfillment, check the transfer status:

```bash
# Verify the transfer status
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-001~just(identifiers,status)"
```

```json
{ "@type": "stock transfer", "identifiers": { "key": "<key>", "com.example.id": "transfer-001" }, "status": ["Fulfilled"] }
```

Each item also has its own status array:

```bash
# Check individual item statuses
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-001~with(items)"
```

```json
{
  "@type": "stock transfer",
  "status": ["Fulfilled"],
  "items": [
    { "quantity": "10", "status": ["Fulfilled"] }
  ]
}
```

Each `PATCH` that acts writes one record under the transfer's `/records` collection. `tryCommit` and then `tryFulfill` leave two, the first with a `Commit` action, the second with a `Fulfill` action. `tryFulfill` alone on a `New` transfer leaves one record whose item has both actions, as in [5.3](#53-stock-transfer-records--the-source-of-truth). A commit and a cancel leave two, `Commit` and `Cancel`. A `tryCancel` on a `Fulfilled` or a `New` transfer answers `200` and changes nothing.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-001/records~count"
# 2
```

> **Edge — a transfer that is already in a now-invalid state.** A transfer that crosses agents or names the same stock twice, where one exists, is still readable. But `tryCommit` and `tryFulfill` answer `400` with `details` `Could not commit stock transfer: Stock transfers between different agents are not supported.` (`Could not fulfill stock transfer: …` for `tryFulfill`; for the same stock twice the text after the colon is `A stock transfer must be between two different stocks.`). `tryCancel` works on a committed one. Cancel such a transfer and re-create it within one agent between two different stocks.

### 5.3 Stock Transfer Records — The Source of Truth

Stock transfer records are the immutable audit trail of actual stock movements. Each record is created automatically when a transfer action (commit, fulfill, cancel) is performed.

```bash
# List all stock transfer records
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfer-records"

# Get a specific record with items and their actions
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfer-records/key=abc123~with(items~with(actions))"

# Get records for a specific transfer
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-001/records~with(items~with(actions))"
```

Each record item contains an `actions` array showing what happened. The item of a transfer fulfilled in one step, with `tryFulfill` alone:

```json
{
  "@type": "stock transfer record item",
  "product": {
    "identifiers": { "com.example.sku": "TSHIRT-RED-M" },
    "name": "T-Shirt Red M"
  },
  "actions": [
    {
      "type": "Commit",
      "quantity": "10"
    },
    {
      "type": "Fulfill",
      "quantity": "10"
    }
  ]
}
```

Action types:

| Action Type | Meaning |
|-------------|---------|
| `Commit` | The quantity was taken out of the sender stock: its `totalQuantity` and `availableQuantity` went down by it, and so did `availableQuantity` of the place's entry; `physicalQuantity` of the entry did not change |
| `Fulfill` | The receiver stock got the quantity: its `totalQuantity` and `availableQuantity` went up by it. No place's `physicalQuantity` changed: the goods lie where they lay, in another stock |
| `Cancel` | The committed quantity was put back in the sender stock |

### 5.4 Inter-Store Transfers

**Goods move between two stores of one organization as a store transfer**: a trade order with `storeTransfer: true` that the sending store picks and sends with a delivery and the receiving store takes in, with the goods on the way kept apart from what can be sold. [A Store Transfer from Setup to Receipt](store-transfers.md) walks through it request by request; the reference is [Purchasing → Store Transfers](../../reference/working-with/purchasing.md#store-transfers).

**A stock transfer is not the document for it.** A `POST /v1/stock-transfers` whose `receiver` names a different agent from `sender` — store to store, warehouse to store, store to warehouse — is refused:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Stock transfers between different agents are not supported."
}
```

A stock transfer moves **logical** stock inside one agent, between two of that agent's stocks (sales stock → display stock, a warehouse's main stock → its returns stock) — see [5.1 Creating a Stock Transfer](#51-creating-a-stock-transfer).

> **Note:** For goods moving to or from a supplier, use [deliveries and returns](../../reference/working-with/purchasing.md), which book the movement against the purchase order.

Where a store transfer does not fit — the two agents are not two stores of one organization — book the movement as a **stock adjustment on each side**:

1. Create a **decrease adjustment** at the sending store (reason: "Transfer Out")
2. Create an **increase adjustment** at the receiving store (reason: "Transfer In")
3. Use matching identifiers or notes to link them for audit purposes

Both items can go on a single stock adjustment when the two places share an owner, which makes the movement atomic; across owners, post one adjustment per owner.

> **Do not follow a cross-agent movement with a stock-entry echo of the receiving store's new balance.** A logical transfer puts nothing at the receiving agent's place, so the echo writes the full quantity in a second time. See [What `physicalQuantity` Is Measured Against](../../reference/stock-entries.md#what-physicalquantity-is-measured-against).

---

## Part 6: Tracking — Serial Numbers and Batches

Products can be configured to require **tracking information**: either a serial number (unique per unit) or a batch (shared across a production run). Every inventory document carries instance data alongside quantities, though the field name varies by document type — stock adjustments use `productInstances`, stock transfers and stock count observations use `instances`, and stock count items split the data across `expectedInstances`, `countedInstances`, `overageInstances`, and `shortageInstances`. Stock transfer record item actions also expose `instances` for audit-trail visibility (read-only). Whether the field appears by default depends on the type: stock adjustment items, stock transfer items, and stock count observations include the instance field in default responses; stock count items mark the four `*Instances` arrays as non-essential and require items to be expanded to read them; stock transfer record item actions require `~with(instances)` to expand. For non-tracked products, expanded entries contain just `quantity` and `identifiers` (`{ "@type": "product instance identifiers" }` plus the external identifiers the unit was given; a unit has no `key`); `serialNumber` and `batch` are omitted, and `domain` is empty.

`/v1/stock-adjustments` and `/v1/stock-entries` do not check the registration: a row for a tracked product without a serial number or batch is booked as it is, and a serial number that is already in stock is booked again. Send the numbers yourself and check them before you post. A unit that names a batch that does not exist answers `400` `Batch number is required.`: create the batch first.

### 6.1 Configuring Tracking on Products

#### Serial number tracking

A serial number is not a property in its own right — it's a _role_ assigned to a specific instance property. For example, mobile phones use IMEI as the serial number.

```bash
# Configure a product for serial number tracking
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=IPHONE-15-128" \
  -H "Content-Type: application/json" \
  -d '{
    "instanceType": "MobileDevice",
    "tracking": {
      "serialNumberRegistration": ["IncomingTransactions", "OutgoingTransactions", "InternalTransactions"],
      "serialNumberProperty": "MobileDevice::imei"
    }
  }'
```

- **`instanceType`**: `"MobileDevice"` or `"Artifact"`. The property must belong to the product's `instanceType`; a new product is a `PhysicalObject`, which has neither. Without `instanceType` the `PATCH` answers `500` with `details` `Property 'MobileDevice::imei' is not defined for type 'PhysicalObject'.` and nothing is stored. See [Serial Number Tracking](serial-number-tracking.md).
- **`serialNumberRegistration`**: An array of the transaction scenarios the product is registered for. Valid values: `"IncomingTransactions"`, `"OutgoingTransactions"`, `"InternalTransactions"`. A stock adjustment and a stock entry do not check it, see the start of this part.
- **`serialNumberProperty`**: Identifies the instance property that serves as the serial number. Common values:
  - `"MobileDevice::imei"` — for mobile devices (`instanceType` `MobileDevice`)
  - `"Artifact::serialNumber"` — a general-purpose serial number (`instanceType` `Artifact`)

#### Batch tracking

```bash
# Configure a product for batch tracking
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=MILK-WHOLE-1L" \
  -H "Content-Type: application/json" \
  -d '{
    "tracking": {
      "batchRegistration": ["IncomingTransactions", "OutgoingTransactions"]
    }
  }'
```

- **`batchRegistration`**: An array of the transaction scenarios the product is registered for by batch. A stock adjustment and a stock entry do not check it. Same valid values as `serialNumberRegistration`: `"IncomingTransactions"`, `"OutgoingTransactions"`, `"InternalTransactions"`.

#### Creating a batch

Before referencing a batch in stock operations, you need to create it:

```bash
# Create a batch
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

### 6.2 Stock Adjustments with Serial Numbers

For serial-number-tracked products, each adjustment item represents a single unit with its unique identifier. The `instance` field is a **single object** (not an array) containing the tracking property:

```bash
# Receive a single iPhone with IMEI tracking
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-iphone-001" },
    "timestamp": "2026-03-25T12:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 1,
        "instance": { "imei": "353456789012345" }
      }
    ]
  }'
```

To receive multiple serial-numbered units, include one item per unit. Send this in place of the first example, not after it: the adjustment does not check the number, and `…345` would be in stock twice.

```bash
# Receive 3 iPhones, each with a unique IMEI
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-iphone-batch-001" },
    "timestamp": "2026-03-25T12:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 1,
        "instance": { "imei": "353456789012345" }
      },
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 1,
        "instance": { "imei": "353456789012346" }
      },
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 1,
        "instance": { "imei": "353456789012347" }
      }
    ]
  }'
```

You can also use the `productInstances` field for more structured instance data:

```bash
# Using productInstances instead of instance
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-iphone-002" },
    "timestamp": "2026-03-25T13:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "place": { "identifiers": { "com.example.id": "stockholm-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "productInstances": [
          {
            "quantity": 1,
            "serialNumber": "353456789012348",
            "domain": { "imei": "353456789012348" }
          }
        ]
      }
    ]
  }'
```

> **Note:** `instance` holds one tracked unit; `productInstances` holds several, with full metadata. Both work; the API's description of `instance` reads "deprecated, use productInstances instead". `instance` takes no write envelope (`400` `'instance' takes no directive.`) and writes text members only; the `domain` of a unit in `productInstances` takes both an envelope and a number: see [Directives in domain, and What a Member Takes](./product-instances-tracking.md#54-directives-in-domain-and-what-a-member-takes).

### 6.3 Stock Adjustments with Batches

For batch-tracked products, reference the batch in the product instances:

```bash
# Receive 100 units of milk from a specific batch
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "adj-milk-batch-001" },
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

Multiple batches for the same product in one adjustment. Create the second batch as the first: `POST /v1/batches` `{ "identifiers": { "com.example.id": "batch-milk-2026-02" }, "batchNumber": "LOT-2026-0215", "product": { "identifiers": { "com.example.sku": "MILK-WHOLE-1L" } } }`. An adjustment that names a batch that does not exist answers `400` `Batch number is required.` and books nothing.

```bash
# Receive two batches of milk in one adjustment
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

### 6.4 Tracking in Stock Counts

When counting tracked products, stock count items expose instance-level variance data. A plain read of a count line has none of the four instance lists: ask for them.

```bash
# Get stock count items with instance details
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.id=count-phones/items~with(expectedInstances,countedInstances,overageInstances,shortageInstances)"
```

A count line for the three phones of the second example of [6.2](#62-stock-adjustments-with-serial-numbers) (one line of the list; each unit also reads `identifiers`, `serialNumberPropertyName` and `domain`):

```json
[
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
```

In this example, the total quantity is the same (3 expected, 3 counted), but at the instance level:
- **Overage**: IMEI `...999` was found but wasn't expected
- **Shortage**: IMEI `...347` was expected but wasn't found

To record observations with tracking data:

```bash
# Count observation with serial numbers
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.id=count-item-iphones/observations" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "obs-phones-counter1" },
    "counter": { "identifiers": { "com.example.userId": "anna" } },
    "instances": [
      { "quantity": 1, "serialNumber": "353456789012345" },
      { "quantity": 1, "serialNumber": "353456789012346" },
      { "quantity": 1, "serialNumber": "353456789012999" }
    ]
  }'
```

`counter` names an existing person. An identifier that matches nobody is not refused: the observation answers `201` and its `counter` is a new agent with that identifier and no name. Leave `counter` out (the observation then reads the user of the key) or create the person first.

### 6.5 Tracking in Stock Transfers

Stock transfer items support an `instances` field for tracked products. The create rules from [5.1](#51-creating-a-stock-transfer) apply here too: one agent on both sides, and two different stocks — so name at least one non-default stock.

```bash
# Transfer a specific iPhone (by IMEI) from the default stock to the display stock
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "transfer-phone-001" },
    "sender": { "identifiers": { "com.example.storeId": "stockholm" } },
    "receiver": { "identifiers": { "com.example.storeId": "stockholm" } },
    "senderStock": { "identifiers": { "com.example.id": "default-stock" } },
    "receiverStock": { "identifiers": { "com.example.id": "display-stock" } },
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "IPHONE-15-128" } },
        "quantity": 1,
        "instances": [
          { "quantity": 1, "serialNumber": "353456789012345" }
        ]
      }
    ]
  }'

# Fulfill the transfer
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-phone-001" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "tryFulfill": true } }'
```

The stock transfer record holds the instance data in its actions; ask for it with `~with(instances)` on the actions:

```bash
# Check the record shows which instances were transferred
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/com.example.id=transfer-phone-001/records~with(items~with(actions~with(instances)))"
```

---

## Part 7: Stock Resets — Emergency Reconciliation

Stock reset is a **method endpoint** that posts one offsetting adjustment for an owner, with a row for each product at every place under the owner's stock roots. Use it for:

- **Initial setup**: Zeroing out test data before going live
- **Catastrophic data issues**: When stock levels are fundamentally wrong
- **Testing**: Resetting to a clean state between test runs

```bash
# Takes all stock of the store to zero, at every place under its stock roots
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-reset" \
  -H "Content-Type: application/json" \
  -d '{
    "owner": { "identifiers": { "com.example.storeId": "stockholm" } }
  }'
```

> **Note:** PATCH is also accepted for this endpoint.

Response:

```json
{ "success": true }
```

```bash
# Reset stock for a specific product only
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-reset" \
  -H "Content-Type: application/json" \
  -d '{
    "owner": { "identifiers": { "com.example.storeId": "stockholm" } },
    "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } }
  }'
```

> **Warning:** Stock reset does **not** delete transaction history. It posts one stock adjustment in the owner's default stock, with a row for each product at each place under the owner's stock roots: a `Decrease` of what is there, an `Increase` of a negative balance, each with the reason `StockReset`. Afterwards every entry of the owner reads `"physicalQuantity": "0"`. The history before the reset stays.

> **Current behavior.** `availableQuantity` reads `0` as well only where all the goods were in the default stock and no open order holds units of the product. Goods in another stock of the owner stay in that stock, and the default stock ends below zero by them. Units on an order that is `Reserved` or `Committed` are not written off either: a product with 3 units on such orders reads `"physicalQuantity": "0"`, `"availableQuantity": "-3"` after the reset. It may change.

Read `stockAccounts` after a reset, not the place entries alone. Before a reset, move the goods of the owner's other stocks back to the default stock with a stock transfer, and fulfill or cancel the owner's open orders.

**Stock Reset Fields:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `owner` | agent reference | Yes | The agent whose stock is to be reset |
| `product` | product reference | No | Limit reset to a specific product; if omitted, all products are reset |

**Error responses:**

| Status | Message | Cause |
|--------|---------|-------|
| 400 | `"Missing argument: owner"` | Owner not provided |
| 400 | `"Stock owner not found"` | The specified owner doesn't exist |
| 400 | `"Product not found"` | The specified product doesn't exist |

A reset for an agent without stock roots answers `200` with `"success": true` and nothing is reset.

To verify the reset worked:

```bash
# Check stock entries are now zero (or corrected)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=stockholm-store/entries"

# And each logical stock of a product: the place entries alone do not show a stock left below zero
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M/stockAccounts"
```

---

## Part 8: Integration Patterns

### 8.1 Initial Stock Import

When integrating CommerceOS with an existing system, follow this sequence to set up inventory from scratch.

#### Step 1: Create stock places

```bash
# Create one stock place per store
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "store-stockholm" },
    "name": "Stockholm Store"
  }'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "store-gothenburg" },
    "name": "Gothenburg Store"
  }'
```

#### Step 2: Assign to stores via stockRoots

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=stockholm/stockRoots" \
  -H "Content-Type: application/json" \
  -d '{ "identifiers": { "com.example.id": "store-stockholm" } }'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=gothenburg/stockRoots" \
  -H "Content-Type: application/json" \
  -d '{ "identifiers": { "com.example.id": "store-gothenburg" } }'
```

#### Step 3: Create adjustment reasons

```bash
# At minimum, create an "Initial Import" increase reason
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "initial-import" },
    "name": "Initial Import",
    "active": true,
    "direction": "Increase"
  }'
```

#### Step 4: Create stock adjustments for initial quantities

```bash
# Import initial stock for the Stockholm store
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "initial-import-stockholm" },
    "timestamp": "2026-03-25T00:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "place": { "identifiers": { "com.example.id": "store-stockholm" } },
        "reason": { "identifiers": { "com.example.id": "initial-import" } },
        "quantity": 150
      },
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-BLUE-L" } },
        "place": { "identifiers": { "com.example.id": "store-stockholm" } },
        "reason": { "identifiers": { "com.example.id": "initial-import" } },
        "quantity": 80
      },
      {
        "product": { "identifiers": { "com.example.sku": "JEANS-BLACK-32" } },
        "place": { "identifiers": { "com.example.id": "store-stockholm" } },
        "reason": { "identifiers": { "com.example.id": "initial-import" } },
        "quantity": 45
      }
    ]
  }'
```

#### Step 5: Verify with stock entries

```bash
# Confirm the imported quantities
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=store-stockholm/entries"
```

### 8.2 Ongoing Inventory Sync

For keeping stock in sync with an external WMS (Warehouse Management System):

#### Pattern: Delta-based sync

The recommended approach is to compute deltas in your integration layer and create adjustments for the differences:

```bash
# Your integration detects that 10 units were received in the WMS
# Create an increase adjustment to match
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "wms-sync-20260325-001" },
    "timestamp": "2026-03-25T15:30:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "place": { "identifiers": { "com.example.id": "store-stockholm" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "quantity": 10
      }
    ]
  }'
```

Use **unique, deterministic identifiers** (e.g., based on the WMS event ID) so that a retry of the sync books nothing twice. A second `POST` of one adjustment with an identifier that is taken answers `409` `This resource, or a resource with these identifiers, already exists.` and books nothing: treat that `409` as "already booked", not as a failure to retry.

```bash
# The same identifier again: `409`, nothing booked twice
"identifiers": { "com.example.wmsEventId": "WMS-EVT-12345" }
```

#### Reading adjustment history for reconciliation

```bash
# Get all adjustments for a stock place to reconcile
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=store-stockholm/transactions~with(items)"

# Get individual adjustment items for detailed reconciliation
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=store-stockholm/transactionItems"
```

### 8.3 Reading Current Stock for E-Commerce

The most common integration pattern: querying available stock for display on an online store.

#### Single product lookup

```bash
# Get stock levels for a single product across all locations
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M/stockLevels"
```

Response:

```json
[
  {
    "location": {
      "@type": "store",
      "identifiers": { "com.example.storeId": "stockholm" },
      "name": "Stockholm Store"
    },
    "totalQuantity": "150",
    "reservedQuantity": "10",
    "availableQuantity": "140"
  }
]
```

For e-commerce display, use `availableQuantity`: what the store can sell from its default stock. It is the total less what is reserved, and 0 for the owner's transport stock. `reservedQuantity` is what orders hold that are reserved and not yet approved (`reservedUntil`), and the units of an approved store transfer order that have not left the sending store. `totalQuantity` is the two together plus the store's transport stock. What an approved order and a committed stock transfer do to the three is in [3.5 Reading Stock Levels](#35-reading-stock-levels).

#### Per-location lookup

```bash
# Get all stock at a specific location
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.id=store-stockholm/entries"
```

Where a product should lie is a stock placement rule (`/v1/stock-placement-rules`, readable under `stock:read`).

---

## Part 9: Field Reference (Quick Reference Tables)

### Stock

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | External identifiers. A stock without one is made, with a key and nothing else; give one so that the stock can be found again |
| `name` | string | No | No | Name of the stock (e.g., "Main"). A stock without a name is made; give one so that it can be found again |
| `default` | boolean | No | No | Whether this is the owner's default stock; `true` makes it the default in place of the other (see [2.1](#21-creating-stocks-logical-containers)). Not in a plain `GET` |

### Stock Place

Inherits from `place` (has `name`, `parent`, `children`).

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `owner` | agent reference | No | No (computed) | Owner; derived from `stockRoots` |
| `placeType` | string | No | No | The kind of place, by the name of its type: `Aisle`, `Bin`, `Rack`, `Shelf`, `StorageZone` or `Building`. `null` until set; cannot be cleared. Not in a plain `GET` (see [2.2](#22-creating-stock-places-physical-locations)) |
| `entries` | stock entry[] | — | No | Current stock levels at this location |
| `transactions` | stock adjustment[] | — | No | Adjustments that affected this place |
| `transactionItems` | stock adjustment item[] | — | No | Individual adjustment items for this place |

### Stock Entry

| Field | Type | Description |
|-------|------|-------------|
| `product` | product reference | The product |
| `physicalQuantity` | decimal | Everything at the place, in every stock |
| `availableQuantity` | decimal | What can be sold: the total less what is reserved, and 0 for the owner's transport stock. It reads the owner's default stock |

### Stock Adjustment

Inherits from `stock transaction` (has `timestamp`, `owner`).

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | stock adjustment identifiers | No | No | External identifiers; also supports `transactionId` |
| `transactionId` | string | — | Yes | System-generated unique transaction ID |
| `timestamp` | date-time | Yes, except on a draft | Write-once | When the adjustment occurred; required at creation, immutable after. A draft has none until `actions.post` sets it |
| `owner` | agent reference | No | No | Auto-inferred from place if omitted |
| `stock` | stock reference | No | No | Logical stock, one of the owner's; defaults to owner's default stock. It can be changed until the adjustment is posted |
| `items` | stock adjustment item[] | Yes, except on a draft | No | Items being adjusted |
| `posted` | boolean | No | Yes | Whether the adjustment has been posted to stock. On create, `false` makes a draft (see [3.7](#37-draft-adjustments)); without it the adjustment is posted at once |
| `createdBy` | agent reference | — | — | The user who created the adjustment in the back office; empty for one created through the API |
| `actions` | stock adjustment actions | No | No | `post`: posts a draft |

### Stock Adjustment Item

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | External identifiers |
| `product` | product reference | Yes | No | The product being adjusted |
| `place` | place reference | Yes | No | The stock place being adjusted |
| `reason` | stock adjustment reason reference | Yes | No | Reason code (supplies the default direction) |
| `quantity` | decimal | No (default: 1) | No | The change; may be signed. Applied magnitude is always `\|quantity\|` |
| `direction` | `"Increase"` or `"Decrease"` | No | No | Per-item direction override; beats the reason's direction and the sign of `quantity`. It is in a plain read of a row; no `~with` is needed. On a row of a draft it can be changed while the row's reason has no direction of its own. On a posted row a change answers `409` |
| `instance` | dynamic | No | No | Single instance data for tracked products |
| `productInstances` | product instance[] | No | No | Structured instance data |
| `manualNotes` | string | No | No | A note on the item. It can be changed until the adjustment is posted |

### Stock Adjustment Reason

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | External identifiers |
| `name` | string | No | No | Human-readable name |
| `active` | boolean | No | No | Whether the reason is currently usable |
| `direction` | `"Increase"` or `"Decrease"` | No | No | Adjustment direction |

### Stock Count

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | External identifiers |
| `id` | string | — | Yes | `null` on a count made through the API; not in a plain `GET` |
| `owner` | agent reference | No | Set on create | Store being counted; the organization the key is bound to when left out |
| `stock` | stock reference | No | No | "The logical stock being counted, one of the owner's stocks. It can be changed while the stock count is New." The owner's default stock when left out. Not in a plain `GET` |
| `description` | string | No | No | "A short description of what is being counted. It cannot be changed once the stock count is Approved or Cancelled." |
| `status` | string[] | — | Yes | Current status: New, Ongoing, Completed, PendingReview, Approved, Cancelled |
| `items` | stock count item[] | No | No | The lines; added on create, under `…/items` or with `actions.addProducts` |
| `createdBy` | agent reference | — | Yes | "The agent of the user who created the stock count". Not in a plain `GET` |
| `records` | stock count record[] | — | No | Generated records after approval |
| `actions` | stock count actions | No | No | `addProducts`, `resume`, `complete`, `zeroUncountedItems`, `excludeUncountedItems`, `submitForReview`, `approve`, `approveOutOfTolerance`, `cancel` (see [4.4](#44-approving-a-stock-count)) |

### Stock Count Item

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | External identifiers |
| `product` | product reference | Yes | No | "The product being counted. It can be changed while the stock count is New or Ongoing, to a product on no other open stock count." |
| `place` | place reference | No | No | "The specific location being counted, one of the owner's stock places. It can be changed while the stock count is New or Ongoing." |
| `counted` | boolean | — | Yes | Whether observations exist, or approval settled the line (computed) |
| `settled` | boolean | — | Yes | The line's zero was posted by approval settlement, not counted by someone (see [4.4](#44-approving-a-stock-count)) |
| `excluded` | boolean | — | Yes | The line was excluded from the count; approval left its stock untouched |
| `expectedQuantity` | decimal | — | Yes | System stock at first count (snapshot, computed) |
| `countedQuantity` | decimal | — | Yes | Total from observations (computed) |
| `overageQuantity` | decimal | — | Yes | Positive variance (computed) |
| `shortageQuantity` | decimal | — | Yes | Negative variance (computed) |
| `expectedInstances` | product instance[] | — | Yes | Expected tracked instances (computed) |
| `countedInstances` | product instance[] | — | No | "The specific product instances counted. A `replace` counts the item as the units listed, and an empty list as none found; `actions.reset` takes the count back" |
| `overageInstances` | product instance[] | — | Yes | Unexpected instances found (computed) |
| `shortageInstances` | product instance[] | — | Yes | Expected instances not found (computed) |
| `observations` | stock count observation[] | No | No | Individual counts by staff |
| `awaitingRecount` | boolean | — | Yes | Whether a recount has been asked for and not yet made (see [4.3](#43-reviewing-variances)) |
| `quantityBeforeRecount` | decimal | — | Yes | The counted quantity when the recount was asked for |
| `recountReason` | string | — | Yes | Why a recount of the line was asked for |
| `recountRequestedBy` | agent reference | — | Yes | The agent who asked for the latest recount |
| `recountRequestedAt` | date-time | — | Yes | When the latest recount was asked for |
| `withinTolerance` | boolean | — | Yes | Whether the variance is within the tolerance set for the product. Not in a plain `GET` |
| `varianceValue` | decimal | — | Yes | The signed variance valued at the line's unit cost. Not in a plain `GET` |
| `actions` | stock count item actions | No | No | `reset`, `requestRecount`, `withdrawRecount`, `sendToQueue` |

### Stock Count Observation

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | External identifiers |
| `counter` | agent reference | No | No | Who made the observation |
| `quantity` | decimal | One of the two | No | The counted quantity |
| `instances` | product instance[] | One of the two | No | Observed product instances |
| `timestamp` | date-time | — | Yes | When the observation was made |

### Stock Count Request

An entry of the [count queue](#the-count-queue), `/v1/stock-count-requests`.

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | External identifiers |
| `owner` | agent reference | No | Set on create | The owner of the stock to count; the caller's organization when left out |
| `product` | product reference | Yes | Set on create | The product to count |
| `place` | place reference | Yes | Set on create | The stock place to count the product at, one of the owner's |
| `notes` | string | No | Set on create | A note on why the product is to be counted |
| `status` | string[] | — | Yes | Queued, OnCount, Counted or Removed |
| `sourceStockCount` | stock count reference | — | Yes | The stock count that sent the line back to the queue |
| `stockCountItem` | stock count item reference | — | Yes | The stock count line the entry is on |
| `createdBy` | agent reference | — | Yes | The agent of the user who queued the entry |
| `timestamp` | date-time | — | Yes | When the entry was queued |
| `actions` | stock count request actions | No | No | `createStockCount` |

### Stock Count Record

| Field | Type | Read-Only | Description |
|-------|------|-----------|-------------|
| `identifiers` | common identifiers | No | External identifiers |
| `timestamp` | date-time | Yes | When the record was created |
| `owner` | agent reference | No | Store that was counted |
| `stock` | stock reference | No | Logical stock that was counted |
| `items` | stock count record item[] | No | Posted adjustment items |

### Stock Count Record Item

| Field | Type | Read-Only | Description |
|-------|------|-----------|-------------|
| `identifiers` | common identifiers | No | External identifiers |
| `product` | product reference | No | Product adjusted |
| `place` | place reference | No | Location adjusted |
| `increaseQuantity` | decimal | Yes | Amount added |
| `decreaseQuantity` | decimal | Yes | Amount removed |
| `increaseInstances` | product instance[] | No | Specific instances added |
| `decreaseInstances` | product instance[] | No | Specific instances removed |

### Stock Transfer

"A logical instruction to move stock between two different logical stocks of the same agent, optionally backed by a shipment for physical movement. Transfers between agents are not supported yet"

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | External identifiers. A transfer without one is made, with a key alone; give one so that the transfer can be found again |
| `id` | string | — | Yes | `null` on a transfer made through the API; not in a plain `GET` |
| `sender` | agent reference | Yes | No | Sending agent |
| `receiver` | agent reference | Yes | No | "The agent receiving the stock. Must be the same agent as the sender, since transfers between agents are not supported yet" — otherwise `400`, `"Stock transfers between different agents are not supported."` |
| `senderStock` | stock reference | No | No | "The sender's logical stock to transfer from, or their default stock if not provided. Must differ from receiverStock" — otherwise `400`, `"A stock transfer must be between two different stocks."` |
| `receiverStock` | stock reference | No | No | "The receiver's logical stock to transfer to, or their default stock if not provided. Must differ from senderStock" — otherwise `400`, `"A stock transfer must be between two different stocks."` |
| `status` | string[] | — | Yes | Current statuses |
| `items` | stock transfer item[] | Yes | No | Items being transferred. The rows are given when the transfer is created; none can be added afterwards |
| `records` | stock transfer record[] | — | No | Generated records |
| `actions` | stock transfer actions | No | No | Lifecycle actions |

### Stock Transfer Item

| Field | Type | Required on Create | Read-Only | Description |
|-------|------|--------------------|-----------|-------------|
| `identifiers` | common identifiers | No | No | Identifiers. A row's identifier in the create is not stored: read the rows' `key`s from the answer |
| `product` | product reference | Yes | No | Product being transferred |
| `quantity` | decimal | No | No | Quantity to transfer |
| `status` | string[] | — | Yes | Item-level statuses |
| `instances` | assigned product instances | No | No | Tracked instances being transferred |

### Stock Transfer Actions

| Field | Type | Description |
|-------|------|-------------|
| `tryCommit` | boolean (write-only) | Takes the quantity out of the sender stock: its `totalQuantity` and `availableQuantity` go down by it at once; `reservedQuantity` stays as it was |
| `tryFulfill` | boolean (write-only) | Completes the movement (commits first if needed) |
| `tryCancel` | boolean (write-only) | Puts the committed quantity back in the sender stock |

### Stock Transfer Record

| Field | Type | Read-Only | Description |
|-------|------|-----------|-------------|
| `identifiers` | common identifiers | No | External identifiers |
| `timestamp` | date-time | Yes | When the record was created |
| `sender` | agent reference | No | Sending agent |
| `receiver` | agent reference | No | Receiving agent |
| `senderStock` | stock reference | No | Source logical stock |
| `receiverStock` | stock reference | No | Destination logical stock |
| `items` | stock transfer record item[] | No | Record items |

### Stock Transfer Record Item

| Field | Type | Read-Only | Description |
|-------|------|-----------|-------------|
| `identifiers` | common identifiers | No | External identifiers |
| `product` | product reference | No | Product transferred |
| `actions` | stock transfer record item action[] | No | Recorded actions |

### Stock Transfer Record Item Action

| Field | Type | Read-Only | Description |
|-------|------|-----------|-------------|
| `type` | `"Commit"`, `"Fulfill"`, or `"Cancel"` | No | Action type |
| `quantity` | decimal | Yes | Quantity affected |
| `instances` | product instance[] | No | Tracked instances affected |

### Product Stock Fields

| Field | Type | Description |
|-------|------|-------------|
| `stockLevels` | stock level assignment[] | One row for every store: the store's default stock |
| `stockAccounts` | product stock account[] | The product's quantities in each logical stock: total, reserved, available, on supplier orders, last counted, carrying value. Read-only, `~with` (see [3.5](#35-reading-stock-levels)) |
| `stockPlaceAccounts` | product stock place account[] | The physical quantity at each place, last counted, and the open count queue entries there. Read-only, `~with` |
| `nextArrival` | product next arrival | The next expected delivery of the product to the caller's organization: `order`, `expectedArrivalTime`, `quantity`. Read-only, `~with` |
| `tracking.serialNumberRegistration` | string[] | Transaction scenarios the product is registered for by serial number (a stock adjustment and a stock entry do not check it): `"IncomingTransactions"`, `"OutgoingTransactions"`, `"InternalTransactions"` |
| `tracking.serialNumberProperty` | string | Instance property for serial number (e.g., `"MobileDevice::imei"`). It must belong to the product's `instanceType` |
| `tracking.batchRegistration` | string[] | Transaction scenarios the product is registered for by batch (a stock adjustment and a stock entry do not check it): `"IncomingTransactions"`, `"OutgoingTransactions"`, `"InternalTransactions"` |

### Stock Level Assignment (on product)

| Field | Type | Description |
|-------|------|-------------|
| `location` | agent reference | The store. Each row reads the store's default stock |
| `totalQuantity` | decimal | `availableQuantity` and `reservedQuantity` together plus the store's transport stock. It is not the sum of the store's stocks |
| `reservedQuantity` | decimal | What orders hold that are reserved and not yet approved (`reservedUntil`), and the units of an approved store transfer order that have not left the sending store |
| `availableQuantity` | decimal | What the store can sell from its default stock: the total less what is reserved, and 0 for the owner's transport stock |

What an approved order and a committed stock transfer do to the three is in [3.5 Reading Stock Levels](#35-reading-stock-levels).

### Product Instance

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | common identifiers | External identifiers |
| `quantity` | decimal | Quantity of this instance |
| `serialNumber` | string | Serial number (if tracked) |
| `serialNumberPropertyName` | string, read-only | The name of the property that `serialNumber` stands for (for example `"imei"`). In a plain read of a unit of a product with serial number registration; a unit of a product without it has no such member |
| `batch` | batch reference | Production batch (if tracked) |
| `domain` | dynamic | Type-specific properties (e.g., `{ "imei": "..." }`) |
| `product` | product reference (read-only) | The product this is an instance of |

### Batch

| Field | Type | Required on Create | Description |
|-------|------|--------------------|-------------|
| `identifiers` | common identifiers | No | External identifiers |
| `batchNumber` | string | Yes | Batch/lot number (e.g., "LOT-12345") |
| `product` | product reference | Yes | The product of the batch. A create without it answers `400` `Product is required.` |
| `manufacturer` | agent reference | No | Manufacturer, if known |
| `productionDate` | string (ISO 8601) | No | Production date |
| `expirationDate` | string (ISO 8601) | No | Expiration date |
| `countryOfOrigin` | country reference | No | Country of origin |

---

## Part 10: Pitfalls and Gotchas

- **Stock counts are NOT the source of truth.** Stock counts are working documents. When you need to know what actually changed, always consult the **stock count records**. Stock counts represent the counting _process_; stock count records represent the _posted adjustments_.

- **Stock transfers are NOT the source of truth.** Same principle. Stock transfers represent the transfer _request_; stock transfer records represent the _actual posted movement_. Always use stock transfer records for authoritative change data.

- **`owner` on stock places is computed.** It's derived from `stockRoots`, not stored directly. Use `POST /v1/stores/{id}/stockRoots` to establish ownership. Setting `owner` on the stock place is a shorthand that manipulates `stockRoots` behind the scenes.

- **The `parent` of a stock place is named by external identifier or by key.** `{ "parent": { "identifiers": { "com.example.id": "stockholm-store" } } }` and `{ "parent": { "identifiers": { "key": "..." } } }` both set it, in a `POST` and in a `PATCH`.

- **`instance` is a single object, not an array.** For tracked products in stock adjustments, the `instance` field is a single dynamic object (e.g., `{ "imei": "..." }`). For multiple instances, use `productInstances` (an array).

- **Stock reset doesn't delete transactions.** It posts one stock adjustment in the owner's default stock, with rows of the reason `StockReset` that take every entry of the owner to `physicalQuantity` `0`; `availableQuantity` ends below zero by goods in another stock of the owner and by units on open orders (current behavior; it may change). The full history — including all pre-reset adjustments — remains intact and queryable.

- **Adjustment direction has a precedence order, and the sign of `quantity` comes last.** The item's own `direction` wins, then the reason's `direction`, then the sign. A positive quantity with a `Decrease` reason decreases. A negative quantity with an `Increase` direction is a `400`. See [3.2 Decreasing Stock → Direction precedence](#32-decreasing-stock).

- **`/v1/stock-entries` ignores direction entirely.** It takes an absolute target level and computes the delta itself, so a per-entry `direction` is ignored and the reason's `direction` is audit metadata only. `physicalQuantity` may be negative — a signed target level, not a decrease instruction.

- **`stockRoots` vs `assortmentRoots` are different things.** `stockRoots` = inventory locations (stock places). `assortmentRoots` = product catalog (every product node with its own entry in the agent's assortment). Confusing them is a common mistake.

- **Multi-stock-place in a single store is not fully supported.** Create exactly one stock place per store and designate it as the sole `stockRoot`.

- **A stock transfer must stay within one agent and move between two *different* stocks.** A different agent as `receiver` is a `400` with `"Stock transfers between different agents are not supported."`; the same stock on both sides is a `400` with `"A stock transfer must be between two different stocks."` Since both stocks default to the agent's default stock, **omitting both is the second error** — always name at least one non-default stock. For movement between agents, use paired adjustments (decrease at source, increase at destination), or [deliveries and returns](../../reference/working-with/purchasing.md) for supplier goods. See [5.4 Inter-Store Transfers](#54-inter-store-transfers).

- **A bare `{ "key": "…" }` object is not a reference.** Anywhere you point at an existing item — `sender`, `receiver`, `senderStock`, `product`, `parent` — the reference must be `{ "identifiers": { "key": "…" } }` (or an external id inside `identifiers`). A bare `{ "key": … }` silently resolves to a *new* placeholder object instead of failing, which on a stock transfer surfaces as the puzzling "between different agents" `400` for what looks like the same store on both sides.

- **`expectedQuantity` on stock count items is a snapshot.** It's captured at the time of the first observation, not updated live. Subsequent stock movements won't change it.

- **A settled line reads `counted: true`.** Settling and approval register uncounted lines as counted with zero; filter on `settled` and `excluded` before trusting a zero — `~where(counted=true,!excluded)~either(!settled,expectedQuantity!=0)` keeps what someone looked at plus the write-offs. See [4.4](#44-approving-a-stock-count).

- **A stock count after a goods receipt or a sale finds the goods already moved.** Delivery approval and `tryFulfill` write the place ledger themselves, so the count's `expectedQuantity` already reflects them and a stock entry echoing the shelf writes nothing.

- **Even with matching quantities, instance-level variances can exist.** A stock count item might show `expectedQuantity: 3` and `countedQuantity: 3`, but still have shortage and overage instances if different serial numbers were found.

- **Name the place on a count line.** A line without `place` lands at the place suggested for the product, which may be the store's root place where the product does not lie; the line then expects `0`. See [4.1](#41-creating-a-stock-count).

- **`Completed` is not "everything counted".** `actions.complete` ends the counting with or without uncounted lines; `approve` then asks for them to be zeroed or excluded.

- **`excludeUncountedItems` settles the lines that expect nothing.** It counts them as zero, so they read `settled: true`, not `excluded: true`; only the uncounted lines that expect stock are excluded.

- **`addProducts` draws from the owner's assortment.** A product that lies at the place but is not in the store's assortment is not added, and a scope that matches nothing is a `400` `No products matched the scope.`

- **A call at an action's own address answers `null`.** `POST …/actions/<name>` answers `200` with `null`; the same action in a `PATCH` of the count, line or queue entry answers the object. Either way, read `status` to see the outcome.

- **A `DELETE` of a queue entry that is on a count reads `Counted`.** Nothing was counted and the line stays on the count. See [Taking an entry off the queue](#taking-an-entry-off-the-queue).

- **`varianceValue` is `null` for stock carried at no value**, such as stock brought in by a stock adjustment. A [revaluation](#revaluing-stock) gives it one.

- **After moving the default stock with `PUT /v1/stocks`, read the stocks again.** Take the default from that read.

- **A product's stock rows include the supplier's side.** After a delivery, `stockAccounts` and `stockPlaceAccounts` carry a negative row owned by the supplier beside your own.

---

## Part 11: API Endpoint Reference

| Endpoint | Methods | Description |
|----------|---------|-------------|
| `/v1/stocks` | GET, POST, PATCH, DELETE | Logical stock containers (`GET` under `stock:read`, writes under `stock:write`). A `DELETE` removes the stock whichever stock it is, the store's default stock with goods in it too: name the right stock |
| `/v1/stores/{id}/stocks` | GET, POST | The logical stocks of a store; the first is its default |
| `/v1/stock-places` | GET, POST, PATCH, DELETE | Physical locations; `DELETE` removes a place that is not in use |
| `/v1/stock-places/{id}/entries` | GET | Current stock levels at a location |
| `/v1/stock-places/{id}/transactions` | GET | Adjustments affecting a location |
| `/v1/stock-places/{id}/transactionItems` | GET | Individual adjustment items for a location |
| `/v1/stock-adjustments` | GET, POST, PATCH | Inventory corrections; `"posted": false` makes a draft, `actions.post` posts it |
| `/v1/stock-adjustments/{id}/items` | GET, POST | The items of an adjustment; `POST` adds one to a draft |
| `/v1/stock-adjustment-items` | GET, POST, PATCH, DELETE | Individual adjustment items; changed and deleted while the adjustment is a draft. A `POST` here must reference its parent |
| `/v1/stock-adjustment-reasons` | GET, POST, PATCH | Reason codes for adjustments |
| `/v1/stock-entries` | GET, POST | Set stock to a target quantity; the server writes the deltas. `GET` lists every stock adjustment in the submission's shape |
| `/v1/stock-placement-rules` | GET | Where a product should lie (readable under `stock:read`) |
| `/v1/stock-revaluations` | GET, POST | Changes of the value stock is carried at; posted when made |
| `/v1/stock-revaluation-items` | GET | The rows of the revaluations |
| `/v1/stock-revaluation-reasons` | GET, POST, PATCH | Reason codes for revaluations |
| `/v1/stock-counts` | GET, POST, PATCH | Physical inventory counts; moved on with `actions` |
| `/v1/stock-counts/{id}/items` | GET, POST | The lines of a count; `POST` adds one |
| `/v1/stock-counts/{id}/actions/{name}` | POST | One action of a count, e.g. `addProducts`, `complete`, `approve` |
| `/v1/stock-count-items` | GET, POST, PATCH, DELETE | Individual lines; `actions` for `reset`, `requestRecount`, `withdrawRecount`, `sendToQueue`. A `POST` here must reference its parent |
| `/v1/stock-count-items/{id}/observations` | GET, POST | Count observations by staff, on the line |
| `/v1/stock-count-observations` | GET, POST, DELETE | All observations; `DELETE` takes one back. A `POST` here must reference its parent |
| `/v1/stock-count-requests` | GET, POST, PATCH, DELETE | The count queue; `actions.createStockCount` puts an entry on a count |
| `/v1/stock-count-records` | GET | Immutable count audit trail (read-only) |
| `/v1/stock-counts/{id}/records` | GET | Records for a specific count |
| `/v1/stock-count-record-items` | GET | Count record items |
| `/v1/stock-transfers` | GET, POST, PATCH | Stock movements between two different logical stocks of the same agent |
| `/v1/stock-transfer-items` | GET, PATCH | Individual transfer items. The rows are given when the transfer is created |
| `/v1/stock-transfer-records` | GET | Immutable transfer audit trail (read-only) |
| `/v1/stock-transfers/{id}/records` | GET | Records for a specific transfer |
| `/v1/stock-transfer-record-items` | GET | Transfer record items |
| `/v1/stock-transactions` | GET | All stock transactions (read-only wrapper) |
| `/v1/stock-reset` | POST | Emergency reconciliation (PATCH also accepted) |
| `/v1/products/{id}/stockLevels` | GET | The product in the default stock of each store |
| `/v1/products/{id}/stockEntries` | GET | Every stock adjustment that names the product, in the stock entry submission's shape |
| `/v1/products/{id}/stockAccounts` | GET | The product in each logical stock |
| `/v1/products/{id}/stockPlaceAccounts` | GET | The product at each place |
| `/v1/products/{id}/nextArrival` | GET | The product's next expected delivery |
| `/v1/batches` | GET, POST, PATCH | Production batches for batch tracking |
