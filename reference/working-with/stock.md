# Working with Stock and Shipments

This guide covers inventory management in CommerceOS: stock places, stock entries, adjustments, reservations, shipments, and the complete inventory lifecycle from receiving to fulfillment.

---

## Table of Contents

1. [Overview](#overview)
2. [Glossary](#glossary)
3. [Scopes](#scopes)
4. [Stock Place Hierarchy](#stock-place-hierarchy)
5. [Field Reference](#field-reference)
6. [Creating Stock Places](#creating-stock-places)
7. [Stock Entries](#stock-entries)
8. [Stock Adjustments](#stock-adjustments) (with [Draft Adjustments](#draft-adjustments))
   - [Stock Revaluations](#stock-revaluations)
   - [Logical Stocks and the Default Stock](#logical-stocks-and-the-default-stock)
9. [Stock Reservations](#stock-reservations)
10. [Stock Reset](#stock-reset)
11. [Agent Stock Roots](#agent-stock-roots)
12. [Shipment Orders](#shipment-orders)
13. [Shipment Lifecycle](#shipment-lifecycle)
14. [Delivery Terms](#delivery-terms)
15. [Endpoint Matrix](#endpoint-matrix)
16. [Finder and Indexing Patterns](#finder-and-indexing-patterns)
17. [Error Handling and Validation](#error-handling-and-validation)
18. [Integration Playbook](#integration-playbook)
19. [Case Study: Warehouse-to-Customer Fulfillment](#case-study-warehouse-to-customer-fulfillment)
20. [Business Rules and Pitfalls](#business-rules-and-pitfalls)
21. [Related Guides](#related-guides)

---

## Overview

Stock management in CommerceOS uses hierarchical stock places to track inventory across physical and logical locations. The system maintains real-time visibility into:

- **Physical quantity:** Total units at a location
- **Available quantity:** What can be sold: the total less what is reserved, and 0 for the owner's transport stock
- **Reserved quantity:** Units held for pending orders

```
Stock Place (warehouse, stockroom, shelf)
  ├── entries (current stock levels by product)
  ├── transactions (adjustment history)
  └── children (nested locations)
```

**Key characteristics:**

- Stock places can be nested (warehouse → zone → shelf)
- Entries track physical and available quantities at a location
- Adjustments record changes with reasons for audit trail
- Reservations hold stock for pending orders
- A sale is fulfilled on its order: `tryFulfill` takes the units out of the seller's stock and makes no shipment order
- Stock adjustments are read as the transactions of a place

**Stock flow overview:**

```
Receiving          In-Stock            Reserved           Fulfilled
┌─────────┐      ┌─────────┐        ┌─────────┐       ┌────────────┐
│ Adjust  │ ───► │ Physical│ ─────► │ Order   │ ────► │ Order      │
│ (+qty)  │      │ Stock   │        │ Reserve │       │ tryFulfill │
└─────────┘      └─────────┘        └─────────┘       └────────────┘
                      │
                      ▼
               ┌─────────────┐
               │  Available  │
               │ = Total-Res │
               └─────────────┘
```

---

## Glossary

| Term | Definition |
|------|------------|
| **Stock Place** | A physical or logical storage location (warehouse, zone, shelf) |
| **Stock Entry** | Current inventory level for a product at a specific location |
| **Physical Quantity** | Total units present at a location |
| **Available Quantity** | What can be sold: the total less what is reserved, and 0 for the owner's transport stock |
| **Reserved Quantity** | Units held for pending orders |
| **Stock Adjustment** | A transaction recording inventory changes with reasons |
| **Adjustment Reason** | Categorization of why inventory changed (received, damaged, etc.) |
| **Stock Root** | The place at the top of an agent's stock places. A party that sells or receives has exactly one |
| **Shipment Order** | Record of product delivery from source to destination |
| **Carrier** | Transport service provider |
| **Incoterm** | International shipping terms defining responsibility transfer |

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/stock-places`, `/v1/stocks`, `/v1/stock-entries`, `/v1/stock-adjustments`, `/v1/stock-adjustment-items`, `/v1/stock-adjustment-reasons`, `/v1/stock-revaluations`, `/v1/stock-revaluation-items`, `/v1/stock-revaluation-reasons`, `/v1/stock-counts`, `/v1/stock-count-items`, `/v1/stock-count-requests`, `/v1/stock-count-observations` | `stock:read`, `stock:write` | `stock:write` |
| `/v1/stock-reset` | | `stock:write` |
| `/v1/shipment-orders`, and the delivery term collections (`/v1/incoterm-delivery-terms`, `/v1/cfr-delivery-terms` and the other Incoterm codes) | `logistics:read`, `logistics:write` | `logistics:write` |
| `/v1/shipment-records` | `shipment-records:read`, `shipment-records:write` | `shipment-records:write` |
| `/v1/places` | `geo:write` | `geo:write` |
| `stockRoots` of a company or a store | `supply-chains:write` | `supply-chains:write` |
| `stockLevels` of a product | `products:read`, `products:write` | |

**A stock adjustment names an owner, products and places, and each takes its own scope beside `stock:write`:**

| Member | Scope beside `stock:write` | Without it |
|---|---|---|
| `product` of a line | `products:read` | `400` `Could not establish an identity of type product from the data included in the "product" member of the input object` |
| `place` of a line | `geo:read` | `400`, the same message for `place` |
| `owner` | one that reaches the agent: `supply-chains:read`, `suppliers:read` or `customers:read`, or `org:read` for the key's own organization | |

A stock entry submission takes `products:read` and `geo:read` beside `stock:write` in the same way.

A write under `stock:read` does not land, and most answer `200`: see [Credentials → What a Request Under a Read Twin Answers](../credentials.md#what-a-request-under-a-read-twin-answers). The names of all scopes are in [Credentials → Scope Names](../credentials.md#scope-names).

---

## Stock Place Ownership Model

### How `owner` Works

The `owner` field on a stock place is a **computed property**, not a stored field. It is derived from the nearest stock root: the system finds the agent whose `stockRoots` collection includes this place or one of its parents.

**When you set `owner` on a stock place:**
- The system removes the place from the old owner's `stockRoots` (if any)
- The system adds the place to the new owner's `stockRoots`

The canonical relationship is: **`agent.stockRoots → stock place`**, not `stock place.owner → agent`.

### Recommended Setup Flow

1. **Create stock place(s)** without specifying an owner
2. **Add to agent's stockRoots** via `POST /v1/companies/{id}/stockRoots` or `POST /v1/stores/{id}/stockRoots`
3. **Create adjustment reasons** for tracking why inventory changes
4. **Create stock adjustments** to record inventory changes

```bash
# Step 1: Create stock place (owner is optional)
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "WH-001"},
  "name": "Main Warehouse"
}

# Step 2: Add to agent's stockRoots (preferred approach)
POST /v1/companies/com.example.companyId=OUR-COMPANY/stockRoots
{"identifiers": {"com.example.stockPlaceId": "WH-001"}}
```

**Alternative (shorthand):** Set `owner` directly on the stock place — this manipulates `stockRoots` behind the scenes:

```bash
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "WH-001"},
  "name": "Main Warehouse",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}}
}
```

### stockRoots vs assortmentRoots

These are separate agent members that are often confused:

| Member | Purpose | What it contains |
|--------|---------|------------------|
| `stockRoots` | Defines where an agent's **inventory** is managed (for stock adjustments/entries) | Stock places (warehouses, stockrooms) |
| `assortmentRoots` | Lists an agent's **product catalog/assortment** | Every product node with its own entry in the assortment |

- Use `stockRoots` for stock adjustments and inventory tracking
- Read `assortmentRoots` for what has its own entry in the assortment. Assign products from the product side, not through `assortmentRoots`; see [Working with Assortments](assortments.md)
- They are managed independently and serve different purposes

---

## Stock Place Hierarchy

Stock places form a hierarchy enabling granular inventory tracking:

```
Company: one stock root
└── Warehouse-Central
    ├── Zone-A (Electronics)
    │   ├── Shelf-A1
    │   ├── Shelf-A2
    │   └── Shelf-A3
    ├── Zone-B (Accessories)
    │   ├── Shelf-B1
    │   └── Shelf-B2
    └── Receiving-Dock

Store North: one stock root
└── Store-North
    ├── Backroom
    └── Sales-Floor

Store South: one stock root
└── Store-South
    ├── Backroom
    └── Sales-Floor
```

Each party has one stock root, and its further places are below it: see [Agent Stock Roots](#agent-stock-roots).

### Hierarchy Benefits

| Feature | Description |
|---------|-------------|
| **Granular Tracking** | Track down to shelf/bin level |
| **Location Transfers** | Move between sibling locations |
| **Multi-Site** | Manage multiple warehouses/stores |

> **Note:** Stock entries are stored at the specific stock place where adjustments occur. Querying a parent stock place does not automatically aggregate quantities from children; you must query each child location individually or build aggregation logic in your integration.

---

## Field Reference

### Stock Place Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `identifiers` | object | No | Namespaced identifiers. A place posted without one has only its `key`: give one so that the place can be found again |
| `name` | string | No | Location display name |
| `owner` | AgentRef | No | Agent owning the stock place (**computed**, not stored; see note below). Not in a plain `GET`: ask with `~with(owner)`. It filters without being asked for: `~where(owner/identifiers/com.example.storeId=STORE-NORTH)` |
| `parent` | StockPlaceRef | No | Parent location in hierarchy |
| `placeType` | string | No | What kind of place this is, by the name of its type: `Aisle`, `Bin`, `Rack`, `Shelf`, `StorageZone` or `Building` for the parts of a warehouse. `null` until set, and not in a plain `GET`. See [The Type of a Stock Place](#the-type-of-a-stock-place) |

> **Note:** Stock places can be created without an `owner`. The `owner` field is a **computed property** derived from the nearest stock root — the agent whose `stockRoots` includes this place or a parent.
>
> **Setting `owner`:** When you set `owner` on a stock place, the system manipulates the agent's `stockRoots` collection (removes from old owner, adds to new owner). The canonical relationship is `agent.stockRoots → stock place`.
>
> **Preferred approach:** Create the stock place without `owner`, then add it to the agent's `stockRoots` via `POST /v1/companies/{id}/stockRoots` or `POST /v1/stores/{id}/stockRoots`.
>
> **Stock adjustments:** Adjustments can omit `owner` if it can be inferred from the place's stock root. An adjustment without `owner` against a place that belongs to no organization fails with `400` `Could not determine owner for stock adjustment, please specify an owner manually or use a root place.`

A place posted without a parent and without an owner belongs to no organization, and is not deleted: `409` `Only a stock place of an organization can be deleted.`

### Stock Place Fields (Expandable)

| Field | Type | Description |
|-------|------|-------------|
| `children` | StockPlace[] | Nested sub-locations (read-only) |
| `entries` | StockEntry[] | Current stock levels. Set a level with `POST /v1/stock-entries`, which books a stock adjustment. A write of `entries` on the place changes the level and leaves no transaction: see [Stock Entries](../stock-entries.md#when-to-use-it) |
| `transactions` | Transaction[] | Adjustment history (read-only) |
| `effectiveAddress` | Address | Computed address from hierarchy (read-only) |

### Stock Entry Fields

| Field | Type | Description |
|-------|------|-------------|
| `product` | ProductRef | Product reference |
| `physicalQuantity` | decimal | Total units at this specific location |
| `availableQuantity` | decimal | Units available for sale (**owner-level**, not per-location) |

> **Important:** On `/v1/stock-places/{id}/entries`, `availableQuantity` is computed at the **owner level** (aggregate across all stock roots owned by the agent), not per stock place. When an owner has multiple stock places, `physicalQuantity` reflects the specific location while `availableQuantity` reflects the owner's total availability for that product.
>
> A stock entry has no reserved quantity, and `physicalQuantity - availableQuantity` is not one. `availableQuantity` is the owner's figure and reads the same at every place of the owner; `physicalQuantity` is what lies at the one place. A store with a stock root and two places below it, 49 units at one of them and nothing reserved, reads `0` / `49` at the root, `0` / `49` at the empty place and `49` / `49` at the third. The reserved quantity reads on the product, as `reservedQuantity` on each row of its `stockAccounts`: see [A Product's Stock per Stock and per Place](#a-products-stock-per-stock-and-per-place).

### Stock Adjustment Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `identifiers` | object | No | Optional adjustment identifier |
| `timestamp` | datetime | Yes, except on a draft | When adjustment occurred. A draft has none; `actions.post` sets it |
| `owner` | AgentRef | No | Agent owning the stock (inferred from stock place stock root if omitted; fails for unowned places) |
| `stock` | StockRef | No | The logical stock that is adjusted, one of the owner's; the owner's default stock when left out. It can be changed until the adjustment is posted. Name a stock of the adjustment's owner: only a draft refuses another agent's stock, see [Draft Adjustments](#draft-adjustments) |
| `items` | AdjustmentItem[] | Yes, except on a draft | Items being adjusted |
| `posted` | boolean | No | Read-only. "Whether the adjustment has been posted to stock." On create, `false` makes a draft, which is posted with `actions.post`; without it, or with `true`, the adjustment is posted at once and needs a timestamp and items. See [Draft Adjustments](#draft-adjustments) |
| `createdBy` | AgentRef | No | The user who created the adjustment in the back office; empty for one created through the API |
| `actions` | object | No | `post`: posts a draft |

### Adjustment Item Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `product` | ProductRef | Yes | Product being adjusted |
| `place` | StockPlaceRef | Yes | Location of adjustment |
| `reason` | ReasonRef | Yes | Why inventory changed |
| `quantity` | decimal (string) | No | Amount to adjust; defaults to `"1"`. May be signed. The applied magnitude is always `\|quantity\|`, moved in the resolved direction — see [Direction and Sign Rules](#direction-and-sign-rules) |
| `direction` | string | No | `Increase` or `Decrease`. Overrides the reason's own `direction` for this item. It is in a plain read of a row; no `~with` is needed. On a row of a draft it can be changed while the row's reason has no direction of its own. On a posted row a change answers `409` |
| `instance` | Instance | No | Specific serialized instance. The legacy single-unit form: it takes no write envelope (`400` `'instance' takes no directive.`) and writes text members only |
| `productInstances` | Instance[] | No | The units of the row: `quantity`, `serialNumber`, `batch`, `domain`. On a draft, a `replace` sets the row to the units given. `domain` and its members take a write envelope. See [Replacing a Row's Units](../../guide/examples/product-instances-tracking.md#48-replacing-a-rows-units) and [Directives in domain](../../guide/examples/product-instances-tracking.md#54-directives-in-domain-and-what-a-member-takes) |
| `manualNotes` | string | No | "A note on this stock adjustment item. It can be changed until the adjustment is posted." |

> **Note:** If `owner` is omitted from the adjustment, it is inferred from the stock place's nearest stock root. Errors occur when the owner cannot be inferred (for example, the place is unowned and not under a stock root).

### Adjustment Reason Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `identifiers` | object | No | Namespaced identifier. Give both it and `name`: a reason cannot be deleted |
| `name` | string | No | Display name. Give both it and `identifiers`: a reason cannot be deleted |
| `active` | boolean | No | Whether reason is in use |
| `direction` | string | No | Default: `Increase` or `Decrease` |

### Shipment Order Fields

`tryFulfill` creates no shipment order, and `POST /v1/shipment-orders` creates only an identifier shell. Over the API they are **read** — see [Shipment Orders](#shipment-orders). The following fields are exposed:

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | object | Namespaced identifiers |
| `timestamp` | datetime | The time of the shipment order |
| `sender` | AgentRef | Shipping agent (read-only after creation) |
| `receiver` | AgentRef | Receiving agent (read-only after creation) |
| `source` | StockPlaceRef | Origin location (read-only after creation) |
| `destination` | StockPlaceRef | Delivery stock place (read-only after creation) |
| `orders` | OrderRef[] | Assigned trade orders (read-only) |
| `items` | ShipmentItem[] | Items being shipped |
| `carrier` | AgentRef | Transport carrier (read-only after creation) |
| `status` | string[] | A list (read-only). `["Acquired"]` on a shipment order made when a store transfer is received, `[]` on one made by a `POST`. The schema declares a list of strings and names no values |
| `records` | Record[] | Event log (read-only) |
| `carriersTrackingUrl` | string | Carrier tracking URL (read-only) |
| `labels` | Label[] | Labels on the shipment order |
| `actions` | object | The actions of a shipment order, such as `release` |

A plain read of a shipment order has `identifiers`, `timestamp`, `sender`, `receiver`, `carrier`, `source`, `destination`, `status` and `carriersTrackingUrl`. `orders`, `items` and `records` need `~with`.

> **Note:** `status` is an **array**, not a string: `["Acquired"]` or `[]`. See [Shipment Lifecycle](#shipment-lifecycle).

---

## Creating Stock Places

### Recommended Approach (Preferred)

Create the stock place without owner, then add it to the agent's `stockRoots`:

```bash
# Step 1: Create stock place (no owner)
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"},
  "name": "Main Warehouse"
}

# Step 2: Add to agent's stockRoots (establishes ownership)
POST /v1/companies/com.example.companyId=OUR-COMPANY/stockRoots
{"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}}
```

### Alternative: Owner Shorthand

You can set `owner` directly on the stock place — this is shorthand that manipulates the agent's `stockRoots` behind the scenes:

```bash
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"},
  "name": "Main Warehouse",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}}
}
```

> **Note:** While setting `owner` directly works, it hides the true relationship. The canonical path is `agent.stockRoots → stock place`.

### Idempotent Creation (PUT)

```bash
PUT /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001
{
  "name": "Main Warehouse"
}

# Then add to stockRoots
POST /v1/companies/com.example.companyId=OUR-COMPANY/stockRoots
{"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}}
```

The `PUT` can be sent again. The `POST` to `stockRoots` cannot: for a place that is already a stock root of the agent it answers `409` `This resource, or a resource with these identifiers, already exists.` Treat that `409` as done.

### Hierarchical Stock Places

Create parent first, then children. Add the root to `stockRoots` — children inherit ownership through the hierarchy:

```bash
# 1. Create warehouse (root) — no owner needed
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"},
  "name": "Central Warehouse"
}

# 2. Add root to agent's stockRoots (establishes ownership for entire subtree)
POST /v1/companies/com.example.companyId=OUR-COMPANY/stockRoots
{"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}}

# 3. Create zone within warehouse (inherits ownership from parent's stock root)
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001-ZONE-A"},
  "name": "Zone A - Electronics",
  "parent": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}}
}

# 4. Create shelf within zone (also inherits ownership)
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001-ZONE-A-SHELF-01"},
  "name": "Shelf A-01",
  "parent": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001-ZONE-A"}}
}
```

> **Note:** When you add a parent stock place to an agent's `stockRoots`, all child places inherit ownership from the nearest stock root. You don't need to set `owner` on each child — the system walks up the parent chain to find the nearest stock root.

### Store Stock Locations

```bash
# 1. Create store root stock place
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "STORE-NORTH-MAIN"},
  "name": "Store North"
}

# 2. Add root to store's stockRoots
POST /v1/stores/com.example.storeId=STORE-NORTH/stockRoots
{"identifiers": {"com.example.stockPlaceId": "STORE-NORTH-MAIN"}}

# 3. Create child locations (inherit ownership from parent's stock root)
POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "STORE-NORTH-BACKROOM"},
  "name": "Backroom",
  "parent": {"identifiers": {"com.example.stockPlaceId": "STORE-NORTH-MAIN"}}
}

POST /v1/stock-places
{
  "identifiers": {"com.example.stockPlaceId": "STORE-NORTH-SALESFLOOR"},
  "name": "Sales Floor",
  "parent": {"identifiers": {"com.example.stockPlaceId": "STORE-NORTH-MAIN"}}
}
```

### The Type of a Stock Place

A stock place of an organization takes a `placeType`: `Aisle`, `Bin`, `Rack`, `Shelf`, `StorageZone` or `Building` for the parts of a warehouse. The member is written with `stock:write`, as any member of a stock place; a `GET`, `PUT` or `PATCH` of `/v1/stock-places` answers `404` under `geo:write` alone.

```bash
PATCH /v1/stock-places/com.example.stockPlaceId=WH-001-A1
{"placeType": "Shelf"}

# 200
{"@type": "stock place", "identifiers": {"key": "<key>", "com.example.stockPlaceId": "WH-001-A1"}, "name": "Shelf A1",
 "parent": {"@type": "stock place", "identifiers": {"key": "<key>", "com.example.stockPlaceId": "WAREHOUSE-001"}, "name": "Main Warehouse"},
 "placeType": "Shelf"}
```

`placeType` reads `null` until it is set and is not in a plain `GET`; ask with `~with(placeType)` or `~just(placeType)`. It filters: `GET /v1/stock-places~where(placeType=Shelf)`.

| Request | Answer |
|---------|--------|
| A name that is no place type: `{"placeType": "Sofa"}`, and also `"StockPlace"` | `400` `Type 'Sofa' is not a place type.` |
| `{"placeType": null}` on a place that has a type | `400` `The type of a place cannot be cleared.` |
| A type on a stock place that belongs to no organization | `409` `Only a stock place of an organization can be given a type.` |

### Deleting a Stock Place

`DELETE /v1/stock-places/{id}` removes a stock place of an organization that is not in use. It takes `stock:write`. Under `geo:write` alone the `DELETE` answers `200` with an empty body and the place stays, where a `GET`, `PUT` or `PATCH` answers `404`: read the place after a `DELETE`. A stock place is also a place: it is reached, and deleted, through `/v1/places` under `geo:write`, where `DELETE /v1/places/{id of the stock place}` answers `"deletedCount": 1` and the stock place is gone. The two `409` refusals below answer on that route too.

```bash
DELETE /v1/stock-places/com.example.stockPlaceId=WH-001-A3

# 200
{"deletedCount": 1, "info": "Deleted 1 items"}

GET /v1/stock-places/com.example.stockPlaceId=WH-001-A3
# 200  null
```

| Place | Answer |
|-------|--------|
| Holds stock, has places below it, or is named by an unfinished stock count or a draft stock adjustment | `409` `A stock place that holds stock, has places below it, or is named by an unfinished stock count or a draft stock adjustment cannot be deleted.` |
| Belongs to no organization | `409` `Only a stock place of an organization can be deleted.` |

Under a read scope the `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the place stays.

### Querying Stock Places

```bash
# List all stock places
GET /v1/stock-places~take(50)

# Get with children
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001~with(children)

# Get with entries
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001~with(entries)

# Every member of the place; its children in their plain read (no `children` or `entries` of their own)
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001~withAll

# Two levels with entries
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001~with(entries,children~with(entries,children))
```

---

## Stock Entries

Stock entries represent current inventory levels per product at each location.

### Entry Structure

```json
{
  "product": {
    "@type": "product",
    "identifiers": {"com.example.sku": "PHONE-001"}
  },
  "physicalQuantity": "100",
  "availableQuantity": "95"
}
```

### Quantity Relationships

```
physicalQuantity: 100  # What's physically there
availableQuantity: 95  # Can be sold

# A stock entry has no reserved quantity:
# read reservedQuantity on the product's stockAccounts
```

The reserved quantity is returned on the product instead: each row of its `stockAccounts` reads `reservedQuantity` for one logical stock. See [A Product's Stock per Stock and per Place](#a-products-stock-per-stock-and-per-place).

### Reading Stock Levels

```bash
# Stock entries at a location
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/entries

# Response. The quantities are an illustration
[
  {
    "product": {"@type": "product", "identifiers": {"com.example.sku": "PHONE-001"}},
    "physicalQuantity": "100",
    "availableQuantity": "95"
  },
  {
    "product": {"@type": "product", "identifiers": {"com.example.sku": "CASE-001"}},
    "physicalQuantity": "250",
    "availableQuantity": "250"
  }
]
```

### Product Stock Across Locations

The `stockLevels` projection has one row for every store of the tenant, also where the quantities are zero, and none for a company: read `stockAccounts` for a company. A row reads the store's default stock: `availableQuantity` is what a sale of the store can take from it, `reservedQuantity` is what orders hold that are reserved and not yet approved (`reservedUntil`), and the units of an approved store transfer order that have not left the sending store. `totalQuantity` is the two together plus what is in the store's transport stock. The units of any other approved order are in none of the three until they leave: read `totalQuantity` and `reservedQuantity` of `stockAccounts` for what lies in a stock. Goods in any other stock of the store are in no row: read `stockAccounts` for each stock. Each row has `location`, `totalQuantity`, `reservedQuantity` and `availableQuantity`, all decimal strings.

```bash
# Get product with stock levels
GET /v1/products/com.example.sku=PHONE-001~with(stockLevels)

# Response. The quantities are an illustration: 20 units at one store, 2 of them held by a reserved order, and 15 at another
{
  "identifiers": {"com.example.sku": "PHONE-001"},
  "name": "Smartphone X",
  "stockLevels": [
    {
      "location": {"@type": "store", "identifiers": {"com.example.storeId": "STORE-NORTH"}},
      "totalQuantity": "20",
      "reservedQuantity": "2",
      "availableQuantity": "18"
    },
    {
      "location": {"@type": "store", "identifiers": {"com.example.storeId": "STORE-SOUTH"}},
      "totalQuantity": "15",
      "reservedQuantity": "0",
      "availableQuantity": "15"
    }
  ]
}
```

### A Product's Stock per Stock and per Place

A product reads its stock along both dimensions. `stockAccounts` has a row for each logical stock that has an account for the product: "what is there, reserved, available and on supplier orders, when it was last counted and what it is carried at". `stockPlaceAccounts` has a row for each place. Both are read-only and neither is in a plain `GET` of the product: ask with `~with(stockAccounts,stockPlaceAccounts)`, or read the member at its own address. A single row is addressed by the stock's or the place's identifier. The first stock of an owner, `Main`, has no identifier but its `key`.

```bash
GET /v1/products/com.example.sku=PHONE-001/stockAccounts/key=<key>~with(totalStockValue,unitStockValue)

# 200
{
  "@type": "product stock account",
  "stock": {"@type": "stock", "identifiers": {"key": "<key>"}, "name": "Main"},
  "owner": {"@type": "store", "identifiers": {"key": "<key>", "com.example.storeId": "STORE-NORTH"}, "name": "Store North"},
  "totalQuantity": "10",
  "reservedQuantity": "0",
  "availableQuantity": "10",
  "supplierOrderQuantity": "0",
  "totalStockValue": "150",
  "unitStockValue": "15"
}
```

| Member of a `stockAccounts` row | Type | Description |
|---|---|---|
| `stock` | StockRef | The stock |
| `owner` | AgentRef | The owner of the stock |
| `totalQuantity` | decimal | "The quantity of the product in the stock: what is available and what is reserved" |
| `reservedQuantity` | decimal | "The quantity reserved or committed to customer orders from the stock" |
| `availableQuantity` | decimal | "The quantity available in the stock. 0 for the owner's transport stock" |
| `supplierOrderQuantity` | decimal | "The quantity committed on supplier orders and not yet received into the stock" |
| `lastCountedAt` | datetime | "When the product was last counted in the stock: the time of the approved stock count." Left out of a plain `GET` until the product has been counted; named in `~with` or `~just` it reads `null` until then |
| `totalStockValue` | decimal | `~with`. "What the stock carries the product at, net of VAT, in the functional currency of the stock's owner. Null when the owner has no functional currency." |
| `unitStockValue` | decimal | `~with`. "What the stock carries one unit of the product at, as totalStockValue values it; 0 when the balance is zero." |
| `productInstances` | Instance[] | `~with`. "The individually tracked units of the product in the stock" |

```bash
GET /v1/products/com.example.sku=PHONE-001/stockPlaceAccounts~with(stockCountRequests)

# 200
[
  {
    "@type": "product stock place account",
    "place": {"@type": "stock place", "identifiers": {"key": "<key>", "com.example.stockPlaceId": "WH-001-A1"}, "name": "Shelf A1"},
    "owner": {"@type": "store", "identifiers": {"key": "<key>", "com.example.storeId": "STORE-NORTH"}, "name": "Store North"},
    "physicalQuantity": "11",
    "lastCountedAt": "2026-03-02T09:40:12.612Z",
    "stockCountRequests": [
      {"@type": "stock count request", "identifiers": {"key": "<key>", "com.example.requestId": "R-4"}, "status": ["Queued"], "timestamp": "2026-03-02T10:05:31.646Z"}
    ]
  }
]
```

| Member of a `stockPlaceAccounts` row | Type | Description |
|---|---|---|
| `place` | PlaceRef | The place |
| `owner` | AgentRef | "The owner of the nearest stock root above the place" |
| `physicalQuantity` | decimal | "The physical quantity of the product at the place" |
| `lastCountedAt` | datetime | "When the product was last counted at the place: the time of the approved stock count." Left out of a plain `GET` until the product has been counted there; named in `~with` or `~just` it reads `null` until then |
| `stockCountRequests` | StockCountRequest[] | `~with`. "The open stock count requests for the product at the place: those queued and those on a stock count" |

**Scopes.** The rows read under `products:read`. `totalStockValue` and `unitStockValue` need `stock:read` or `stock:write` beside it and read `null` without; `stock` is left out for a key without `stock:read` or `stock:write`, `owner` for a key without a scope that reads the agent: `suppliers:read`, `customers:read` and `supply-chains:read` read the owner of every row, `org:read` the owner of the rows of the key's own organization; and `place` for a key without `geo:read`.

**The seller's side shows too.** After a supplier's delivery the rows include the supplier's own: a supplier that delivered 10 units reads a row of `-10`. Each row names its `owner`.

**The next expected delivery.** `nextArrival` on a product (`~with`, or at its own address) is "the next expected delivery of the product to the caller's organization: the earliest committed order with an expected arrival after now on which the organization, or a node under it, buys the product. Null when there is none".

```bash
GET /v1/products/com.example.sku=PHONE-001/nextArrival

# 200
{
  "@type": "product next arrival",
  "order": {"@type": "trade order", "identifiers": {"key": "<key>", "com.example.orderId": "PO-2"}, "status": ["Committed"]},
  "expectedArrivalTime": "2027-01-11T08:00:00.000Z",
  "quantity": "5"
}
```

`order` is "the order the delivery is expected on" and is left out for a key without an orders scope; `quantity` is "the units of the product still committed on the order". A key bound to no organization reads `null`.

### Filtering Entries

```bash
# Entries for specific product
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/entries~where(product/identifiers/com.example.sku=PHONE-001)

# Entries with fewer than 10 available. The figure is the owner's; for what lies at the place filter on physicalQuantity
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/entries~where(availableQuantity<10)
```

---

## Stock Adjustments

Stock adjustments record inventory changes with reasons for audit trail.

> **Compared to `/v1/stock-entries`:** `/v1/stock-adjustments` is **delta-based** — callers say "increase by 5". `/v1/stock-entries` is **target-based** — callers say "land at 42, regardless of where we are now". The target-based resource computes the deltas server-side and writes them as a regular stock-adjustment record under the hood, so the same data shows up in both reads. Reach for `/v1/stock-entries` when you have a known target inventory (e.g. a reconciled count or an upstream truth); reach for `/v1/stock-adjustments` when you have a known movement (received, damaged, transferred). See the [Stock Entries reference](../stock-entries.md).

### Creating an Adjustment

```bash
POST /v1/stock-adjustments
{
  "identifiers": {"com.example.adjustmentId": "ADJ-2024-001"},
  "timestamp": "2024-12-15T10:00:00Z",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}},
      "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
      "quantity": 50
    }
  ]
}
```

### Multi-Item Adjustment

```bash
POST /v1/stock-adjustments
{
  "identifiers": {"com.example.adjustmentId": "ADJ-RECEIPT-001"},
  "timestamp": "2024-12-15T14:00:00Z",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "RECEIVING-DOCK"}},
      "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
      "quantity": 50
    },
    {
      "product": {"identifiers": {"com.example.sku": "CASE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "RECEIVING-DOCK"}},
      "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
      "quantity": 200
    },
    {
      "product": {"identifiers": {"com.example.sku": "CHARGER-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "RECEIVING-DOCK"}},
      "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
      "quantity": 100
    }
  ]
}
```

### Stock Decrease

```bash
POST /v1/stock-adjustments
{
  "timestamp": "2024-12-15T16:00:00Z",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}},
      "reason": {"identifiers": {"com.example.reasonId": "DAMAGED"}},
      "quantity": 2
    }
  ]
}
```

> The `DAMAGED` reason has `direction: "Decrease"`, so the quantity is subtracted from stock.

### Direction and Sign Rules

Every adjustment item moves stock in one direction — `Increase` or `Decrease` — by the magnitude `|quantity|`. Three inputs can decide that direction, and they are consulted in this order (highest precedence first):

| # | Source | Wins over |
|---|--------|-----------|
| 1 | The item's own `direction` (`"Increase"` / `"Decrease"`) | everything below |
| 2 | The `direction` on the item's `reason` | the sign of `quantity` |
| 3 | The sign of `quantity` — positive ⇒ `Increase`, negative ⇒ `Decrease` | — |

So a reason with no `direction` (a bidirectional reason such as `COUNT`) lets each item decide for itself, either by setting `direction` explicitly or by signing the quantity:

```bash
POST /v1/stock-adjustments
{
  "timestamp": "2024-12-15T10:00:00Z",
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}},
      "reason": {"identifiers": {"com.example.reasonId": "COUNT"}},
      "quantity": 3,
      "direction": "Decrease"
    },
    {
      "product": {"identifiers": {"com.example.sku": "CASE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}},
      "reason": {"identifiers": {"com.example.reasonId": "COUNT"}},
      "quantity": -2
    }
  ]
}
```

The first item decreases `PHONE-001` by 3 (explicit `direction` beats the positive sign); the second decreases `CASE-001` by 2 (no explicit direction, no reason direction, so the negative sign decides).

**Magnitude is always `|quantity|`.** A `quantity` of `-5` with a `Decrease` direction decreases by 5, not by −5 — the sign is only ever read as a direction hint, never applied twice.

**A positive `quantity` with a `Decrease` reason or direction is allowed** and means "decrease by N".

**A negative `quantity` combined with an `Increase` direction is rejected with `400`** — whether the `Increase` came from the item's `direction` or from the reason. A negative quantity can only ever decrease, so the combination is contradictory rather than resolvable:

```bash
# 400 — negative quantity cannot increase stock
{
  "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},  # direction: Increase
  "quantity": -5
}
```

Reading `direction` back: `direction` is in a plain read of a row; no `~with` is needed. On a row of a draft it can be changed while the row's reason has no direction of its own. On a posted row a change answers `409`.

```bash
GET /v1/stock-adjustments/com.example.adjustmentId=ADJ-001/items
```

> **`/v1/stock-entries` has no direction concept.** The target-based resource takes an absolute level, not a movement, so there is nothing to resolve: it computes the signed delta itself against the current stock. A `direction` on an entry is ignored, and the `reason`'s direction is recorded for audit but does **not** steer the movement — a `Decrease` reason used to raise a level from 4 to 8 simply increases to 8. See [Stock Entries](../stock-entries.md#no-direction-on-stock-entries).

### Instance-Specific Adjustment

For serialized products:

```bash
POST /v1/stock-adjustments
{
  "timestamp": "2024-12-15T10:00:00Z",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}},
      "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
      "quantity": 1,
      "instance": {"imei": "359876543210123"}
    }
  ]
}
```

### Stock Adjustment Reasons

#### Creating Reasons

```bash
# Increase reason
POST /v1/stock-adjustment-reasons
{
  "identifiers": {"com.example.reasonId": "RECEIVED"},
  "name": "Goods Received",
  "active": true,
  "direction": "Increase"
}

# Decrease reason
POST /v1/stock-adjustment-reasons
{
  "identifiers": {"com.example.reasonId": "DAMAGED"},
  "name": "Damaged Goods",
  "active": true,
  "direction": "Decrease"
}

# Bidirectional reason
POST /v1/stock-adjustment-reasons
{
  "identifiers": {"com.example.reasonId": "COUNT"},
  "name": "Inventory Count",
  "active": true
}
```

A row that names a reason that does not exist creates it, with no name and no direction; the row then goes by the sign of `quantity`. A reason cannot be deleted (`DELETE` answers `deletedCount: 0`), only set `"active": false`. Create your reasons first and check the spelling.

#### Common Adjustment Reasons

| Reason | Direction | Use Case |
|--------|-----------|----------|
| `RECEIVED` | Increase | Goods received from supplier |
| `RETURNED` | Increase | Customer returns |
| `FOUND` | Increase | Found during inventory count |
| `TRANSFER-IN` | Increase | Received from another location |
| `SOLD` | Decrease | POS sales (if not via orders) |
| `DAMAGED` | Decrease | Damaged goods written off |
| `LOST` | Decrease | Inventory shrinkage |
| `STOLEN` | Decrease | Theft |
| `TRANSFER-OUT` | Decrease | Sent to another location |
| `COUNT` | Both | Physical inventory count corrections |
| `INITIAL` | Increase | Initial stock load |
| `SYNC` | Both | External system synchronization |

#### Listing Reasons

```bash
# All reasons
GET /v1/stock-adjustment-reasons~take(50)

# Active reasons only
GET /v1/stock-adjustment-reasons~where(active=true)
```

### Inter-Location Transfer

Transfer between locations using paired adjustments. The `TRANSFER-OUT` reason has `direction: "Decrease"` and `TRANSFER-IN` has `direction: "Increase"`:

```bash
POST /v1/stock-adjustments
{
  "identifiers": {"com.example.adjustmentId": "TRANSFER-001"},
  "timestamp": "2024-12-15T11:00:00Z",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}},
      "reason": {"identifiers": {"com.example.reasonId": "TRANSFER-OUT"}},
      "quantity": 10
    },
    {
      "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001-ZONE-A"}},
      "reason": {"identifiers": {"com.example.reasonId": "TRANSFER-IN"}},
      "quantity": 10
    }
  ]
}
```

Both places must belong to the adjustment's owner. A row at a place of another owner, or at a place that does not exist, answers `400` `All items in a stock adjustment must be owned by the same owner. Expected '<owner>', found '<other owner>' on item.` (the second name is empty for a place nobody made) and nothing is booked. Goods move between two owners with a store transfer order.

### Draft Adjustments

An adjustment is posted when it is created, unless the body says `"posted": false`. That body makes a **draft**: it books nothing, needs neither `timestamp` nor `items`, and is edited row by row until `actions.post` posts it. `stock` defaults to the owner's default stock. `owner` defaults to the owner of the place of the first row; a draft that names neither belongs to the organization the key is bound to. An adjustment that is posted at once does not fall back on the key: without `owner`, and with a first row at a place that belongs to no organization, it answers `400`.

```bash
POST /v1/stock-adjustments
[{"identifiers": {"com.example.adjustmentId": "ADJ-7"},
  "owner": {"identifiers": {"com.example.storeId": "STORE-NORTH"}},
  "posted": false}]

# 200
[{"@type": "stock adjustment", "identifiers": {"key": "<key>", "com.example.adjustmentId": "ADJ-7"},
  "owner": {"@type": "store", "identifiers": {"key": "<key>", "com.example.storeId": "STORE-NORTH"}, "name": "Store North"},
  "posted": false,
  "stock": {"@type": "stock", "identifiers": {"key": "<key>"}, "name": "Main"},
  "items": []}]
```

Rows are added under the draft, and changed or deleted at `/v1/stock-adjustment-items/{id}`:

```bash
POST /v1/stock-adjustments/com.example.adjustmentId=ADJ-7/items
[{"identifiers": {"com.example.rowId": "ADJ-7-1"},
  "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
  "place": {"identifiers": {"com.example.stockPlaceId": "WH-001-A1"}},
  "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
  "quantity": 2,
  "manualNotes": "Box behind the shelf"}]
# 200  the row, with "direction": "Increase" from the reason and "quantity": "2"

PATCH /v1/stock-adjustment-items/com.example.rowId=ADJ-7-1
{"quantity": 3, "manualNotes": "Two boxes"}
# 200  the row, with "quantity": "3"

DELETE /v1/stock-adjustment-items/com.example.rowId=ADJ-7-2
# 200  {"deletedCount": 1, "info": "Deleted 1 items"}
```

A row's `product`, `place`, `reason`, `direction`, `quantity` and `manualNotes` can be changed until the adjustment is posted. `actions.post` then books every row on its place and sets the timestamp:

```bash
PATCH /v1/stock-adjustments/com.example.adjustmentId=ADJ-7
{"actions": {"post": true}}

# 200
{"@type": "stock adjustment", "timestamp": "2026-03-27T08:51:41.853Z",
 "identifiers": {"key": "<key>", "com.example.adjustmentId": "ADJ-7"},
 "owner": {...}, "posted": true, "stock": {...},
 "items": [{"@type": "stock adjustment item", "identifiers": {"key": "<key>", "com.example.rowId": "ADJ-7-1"},
            "product": {...}, "place": {...}, "reason": {...},
            "direction": "Increase", "quantity": "3", "manualNotes": "Two boxes"}]}
```

- `posted` is read-only: `PATCH {"posted": true}` answers `200` and the draft stays a draft. A second `post` answers `200` and changes nothing.
- `GET /v1/stock-adjustments~where(posted=false)` lists the drafts. A draft has no `timestamp` in a plain read; named in `~just` or `~with` it reads `null`.
- A draft written again with a list of rows needs an identifier on each row: rows with identifiers are updated in place, a row without one is refused and the draft keeps its rows.
- Once posted, the rows are closed: a `PATCH` or `DELETE` of a row and a new row answer `409`.
- Under `stock:read`, `actions.post` answers `200` and posts nothing.

| Request | Answer |
|---------|--------|
| `actions.post` on a draft without rows | `400` `A stock adjustment without rows cannot be posted.` |
| `actions.post` on a draft with a row whose units were emptied (`{"productInstances": {"replace": []}}`, or `PUT …/productInstances []`) | `400` `Row 1: enter a quantity.`, with the row's number, and `info.problems` `[{"row": 1, "missing": "quantity"}]`. The draft stays a draft |
| A `replace` of `productInstances` on a row of a posted adjustment, empty or not | `409` `Cannot change a posted stock adjustment.` |
| A draft, or a `PATCH` of one, with a `stock` of another owner | `400` `The stock of a stock adjustment must be one of the stocks of its owner.` |
| `PATCH {"stock": null}` on a draft | `400` `A stock adjustment needs a stock.` |
| A draft without `owner`, from a key bound to no organization | `400` `A stock adjustment needs an owner: name one in "owner", or call with a credential bound to an organization.` |
| An adjustment posted at once without `owner`, its first row at a place that belongs to no organization | `400` `Could not determine owner for stock adjustment, please specify an owner manually or use a root place.` |
| A row at a place of another owner | `400` `All items in a stock adjustment must be owned by the same owner. Expected 'Store North', found 'Store South' on item.` |
| A list of rows without identifiers written to a draft | `400` `A row without identifiers would be added again each time this body is sent: give the row an identifier, or add it once with POST /v1/stock-adjustments/{id}/items.` |
| A new row with `"quantity": 0` | `400` `A stock adjustment row needs a quantity other than zero.` |
| `PATCH {"quantity": 0}` on a row | `400` `The quantity of a stock adjustment row must be greater than zero.` |
| `PATCH {"direction": …}` on a row whose reason has a direction | `409` `The direction of a stock adjustment row follows its reason.` |
| `PATCH {"product": null}` on a row | `400` `A stock adjustment row needs a product.` |
| `POST /v1/stock-adjustment-items` without a parent | `400` `A stock adjustment item must be created under a stock adjustment (POST /v1/stock-adjustments/{id}/items) or reference its parent.` |
| `POST …/items` on a posted adjustment | `409` `Rows can only be added to a stock adjustment that is not posted.` |
| `PATCH` or `DELETE` of a row of a posted adjustment | `409` `Cannot change a posted stock adjustment.` |
| A body without `"posted": false` and without `timestamp` | `400` `Timestamp is required` |
| A body without `"posted": false` and without `items` | `400` `Items are required` |

**Name a stock of the adjustment's owner.** Only a draft adjustment, a stock count and a stock revaluation refuse another agent's stock; an adjustment posted at once and a stock transfer take it and book the goods there. An adjustment with `owner` store A, a place of store A and `stock` a stock of store B, posted at once, answers `201`, and `stockAccounts` of the product then shows the unit on store B's stock, with owner store B. The same body with `"posted": false` answers `400` `The stock of a stock adjustment must be one of the stocks of its owner.` and makes nothing. A stock with no owner (made with `POST /v1/stocks`) is taken by a posted adjustment the same way, and the units then sit on a stock that no agent owns.

### Viewing Transactions

```bash
# Transactions at a location
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/transactions~orderBy(timestamp:desc)~take(50)

# All adjustments
GET /v1/stock-adjustments~orderBy(timestamp:desc)~take(50)

# Specific adjustment
GET /v1/stock-adjustments/com.example.adjustmentId=ADJ-001
```

---

## Stock Revaluations

A stock revaluation is "a change of the value that stock is carried at, with no change of its quantity". It is posted when it is created, at that moment: a body names no timestamp, and there is no draft. A posted revaluation is not changed or deleted.

`/v1/stock-revaluations` and `/v1/stock-revaluation-items` read under `stock:read` and are written under `stock:write`. A `POST` that names its `owner` needs a scope that reads that agent, and `products:read`, beside `stock:write`. For a store of the key's own organization `org:read` reads it, and so do `suppliers:read`, `customers:read` and `supply-chains:read`. Without one of them it answers `400` `Invalid owner match. Must match exactly one existing owner.`, and without `products:read` `Invalid product match. Must match exactly one existing product.` A body without `owner` needs none of them: the owner is the organization the key is bound to. The reasons are at `/v1/stock-revaluation-reasons`. A row's `reason` must be one that exists there; unlike a stock adjustment, a revaluation does not create a reason it does not find. A reason is made with `POST /v1/stock-revaluation-reasons {"identifiers": {"com.example.reasonId": "NRV"}, "name": "Net realisable value", "active": true}` (`201`); without `active` it reads `"active": false`.

The owner, or an organization above it, must have a `preferredCurrency`: the stock is valued in it. The reason `NRV` was made first.

```bash
# 10 units carried at 20 each are written down to 15 each
POST /v1/stock-revaluations
[{"identifiers": {"com.example.revaluationId": "RV-1"},
  "owner": {"identifiers": {"com.example.storeId": "STORE-NORTH"}},
  "items": [{"product": {"identifiers": {"com.example.sku": "PHONE-001"}},
             "unitAfterValue": "15",
             "reason": {"identifiers": {"com.example.reasonId": "NRV"}},
             "manualNotes": "Season end"}]}]

# 200
[{"@type": "stock revaluation", "timestamp": "2026-03-31T16:51:10.067Z",
  "identifiers": {"key": "<key>"}, "posted": true,
  "owner": {"@type": "store", "identifiers": {"key": "<key>", "com.example.storeId": "STORE-NORTH"}, "name": "Store North"},
  "stock": {"@type": "stock", "identifiers": {"key": "<key>"}, "name": "Main"},
  "currency": {"@type": "currency", "identifiers": {"key": "<key>", "currencyCode": "SEK"}},
  "items": [{"@type": "stock revaluation item", "identifiers": {"key": "<key>"},
             "product": {...}, "quantity": "10", "productInstances": [...], "reason": {...},
             "totalBeforeValue": "200", "unitBeforeValue": "20",
             "totalDeltaValue": "-50", "unitDeltaValue": "-5",
             "totalAfterValue": "150", "unitAfterValue": "15",
             "manualNotes": "Season end"}]}]
```

The answer to the `POST` holds the `key` and, but for the first revaluation written under a new identifier name, the identifier of the body; a `GET` reads both. The product's row for the stock then reads `"totalStockValue": "150"`, `"unitStockValue": "15"` (see [A Product's Stock per Stock and per Place](#a-products-stock-per-stock-and-per-place)).

### Stock Revaluation Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `identifiers` | object | No | The identifiers of the revaluation |
| `timestamp` | datetime | No | Read-only. The moment the revaluation was posted |
| `transactionId` | string | No | Read-only. "A unique identifier for the stock revaluation transaction" |
| `posted` | boolean | No | Read-only. "Whether the revaluation has been posted to stock" |
| `owner` | AgentRef | No | "The organization whose stock is revalued. Optional on create: when omitted, the organization the caller is bound to." |
| `stock` | StockRef | No | "The logical stock that is revalued, one of the owner's. Optional on create: when omitted, the owner's default stock." |
| `currency` | CurrencyRef | No | "The currency of the values. Optional on create: when omitted, the preferred currency of the owner, or of the nearest organization above it that has one." |
| `items` | RevaluationItem[] | Yes | "The rows of this stock revaluation, one for each revalued product" |

### Revaluation Item Fields

State exactly one of `totalDeltaValue`, `unitDeltaValue`, `totalAfterValue` and `unitAfterValue` on a row. The row reads all of them back, with the two values before.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `product` | ProductRef | Yes | "The product that is revalued" |
| `quantity` | decimal | No | "The quantity that is revalued, in base units. Optional on create: when omitted, what the stock holds of the product." |
| `totalDeltaValue` | decimal | One of four | "The change of the value of the quantity: negative for a write-down" |
| `unitDeltaValue` | decimal | One of four | "The change of the value of a base unit" |
| `totalAfterValue` | decimal | One of four | "The value of the quantity after the revaluation. It cannot be below zero." |
| `unitAfterValue` | decimal | One of four | "The value of a base unit after the revaluation" |
| `totalBeforeValue` | decimal | No | Read-only. "The value of the quantity before the revaluation, as it was when the revaluation was posted" |
| `unitBeforeValue` | decimal | No | Read-only. "The value of a base unit before the revaluation" |
| `reason` | ReasonRef | No | "The reason for the revaluation", one that exists at `/v1/stock-revaluation-reasons`; a reason that is not found is not created |
| `manualNotes` | string | No | "A note on the row" |
| `package` | PackageRef | No | "The package the row is presented in. Quantities and unit values are in base units also when a package is set." |
| `productInstances` | Instance[] | No | "The units that are revalued, for a product that is tracked by serial number or batch" |

A revaluation also gives a first value to stock that is carried at nothing, such as stock brought in by a stock adjustment: 10 units at `0` with `"unitAfterValue": "20"` read `"totalBeforeValue": "0"`, `"totalDeltaValue": "200"`, `"totalAfterValue": "200"`.

**A row that names units of a batch revalues the stock of that batch.** A stock of 4 units of batch `B1` bought at 20 and 8 of batch `B2` bought at 30 is carried at 320. A row for 4 units of `B2`:

```bash
POST /v1/stock-revaluations
[{"identifiers": {"com.example.revaluationId": "RV-2"},
  "owner": {"identifiers": {"com.example.storeId": "STORE-NORTH"}},
  "items": [{"product": {"identifiers": {"com.example.sku": "MILK-1L"}},
             "productInstances": [{"quantity": "4", "batch": {"identifiers": {"com.example.batchId": "B2"}}}],
             "unitAfterValue": "25"}]}]

# 200, the row:
{"@type": "stock revaluation item", "product": {...}, "quantity": "4",
 "productInstances": [{"@type": "product instance", "quantity": "4", "batch": {"@type": "batch", "identifiers": {"key": "<key>", "com.example.batchId": "B2"}, "batchNumber": "B2", ...}, "domain": {}}],
 "totalBeforeValue": "120", "unitBeforeValue": "30",
 "totalDeltaValue": "-20", "unitDeltaValue": "-5",
 "totalAfterValue": "100", "unitAfterValue": "25"}
```

The row takes its quantity from the units it names, and the values before are those of batch `B2`: 30 a unit. The product's row for the stock then reads `"totalStockValue": "300"`. The same row for 4 units of `B1` reads `"totalBeforeValue": "80"`, `"unitBeforeValue": "20"`.

**A part of a purchase is carried at its share of the cost.** Of 6 units bought for 180, a row with `"quantity": "4"` reads `"totalBeforeValue": "120"`, `"unitBeforeValue": "30"`, and when 4 of the 6 leave the stock, the product's row for the stock reads `"totalStockValue": "60"`.

A `PATCH` of a posted revaluation answers `200` and changes nothing. `GET /v1/stock-revaluations/after/{timestamp}` lists the revaluations made after a time.

### What a Revaluation Refuses

| Request | Answer |
|---------|--------|
| A body with `timestamp` | `400` `The time of a stock revaluation is the moment it is posted.` |
| A body with `"posted": false` | `400` `A stock revaluation is posted when it is made.` |
| A row with two of the four values | `400` `State one of totalDeltaValue, unitDeltaValue, totalAfterValue and unitAfterValue on a row.` |
| A row with none of them | `400` `A stock revaluation row needs one of totalDeltaValue, unitDeltaValue, totalAfterValue and unitAfterValue.` |
| No `items`, or an empty list | `400` `A stock revaluation needs at least one row.` |
| A change that takes the value below zero | `400` `Could not post the stock revaluation: Revaluation would take the carrying value below zero.` |
| A `stock` of another owner | `400` `The stock of a stock revaluation must be one of the stocks of its owner.` |
| No `currency`, and no preferred currency on the owner or above it | `400` `A stock revaluation needs a currency: name one in "currency", or give the owner a preferred currency.` |
| A `currency` in the body, and no preferred currency on the owner or above it | `400` `Could not post the stock revaluation: <owner> has no functional (preferred) currency configured.` |
| A row whose `reason` matches no revaluation reason | `400` `Invalid stock revaluation reason match. Must match exactly one existing stock revaluation reason.` |
| No `owner`, from a key bound to no organization | `400` `A stock revaluation needs an owner: name one in "owner", or call with a credential bound to an organization.` |
| `DELETE` of a revaluation | `409` `A posted stock revaluation cannot be deleted.` |
| `POST /v1/stock-revaluation-items` | `409` `A stock revaluation row is created with its stock revaluation.` |
| A `POST` under `stock:read` alone | `400` `Found no matching 'stock revaluation' using this index. Check identifiers.` Nothing is made |

---

## Logical Stocks and the Default Stock

A logical stock (`/v1/stocks`) says whose the goods are and in what capacity; a stock place says where they are. The stocks of an agent are listed at `/v1/stores/{id}/stocks`, and a stock posted there belongs to that store. An owner has one default stock, and its first stock is its default. A stock adjustment, a stock count or a stock revaluation that names no `stock` uses the default stock of its owner.

```bash
POST /v1/stores/com.example.storeId=STORE-NORTH/stocks
[{"identifiers": {"com.example.stockId": "CONSIGNMENT"}, "name": "Consignment"}]
# 200  [{"@type": "stock", "identifiers": {"key": "<key>", "com.example.stockId": "CONSIGNMENT"}, "name": "Consignment"}]
```

`default` on a stock is writable under `stock:write`: `true` makes the stock its owner's default in place of the other.

```bash
PATCH /v1/stocks/com.example.stockId=CONSIGNMENT
{"default": true}
# 200  {"@type": "stock", "identifiers": {"key": "<key>", "com.example.stockId": "CONSIGNMENT"}, "name": "Consignment", "default": true}

GET /v1/stores/com.example.storeId=STORE-NORTH/stocks~just(identifiers,name,default)
# 200
[{"@type": "stock", "identifiers": {"key": "<key>"}, "name": "Main", "default": false},
 {"@type": "stock", "identifiers": {"key": "<key>", "com.example.stockId": "CONSIGNMENT"}, "name": "Consignment", "default": true}]
```

`default` is not in a plain `GET` of a stock: ask with `~with(default)` or `~just(default)`.

| Request | Answer |
|---------|--------|
| `{"default": false}` on the default stock | `409` `The default stock of an owner cannot be unset; make another of its stocks the default.` |
| `{"default": true}` on a stock that belongs to no owner | `400` `A stock without an owner cannot be the default stock; add it to an agent's stocks first.` |

A list of stocks written with `PUT /v1/stocks` is judged as a whole: unsetting the default on one stock and setting it on another stock of the same owner in the same list passes. Read the stocks again after such a request and take the default from that read. Under `stock:read` a `PATCH` of `default` answers `200` and changes nothing.

---

## Stock Reservations

Reservations hold stock for pending orders, reducing available quantity without changing physical quantity.

### Reservation Flow

```
Order created (New)
     │
     ▼
┌───────────────┐
│ Nothing held  │ ──► no change
└───────────────┘
     │
     ▼
Order created with reservedUntil (Reserved), or approved (Committed)
     │
     ▼
┌───────────────┐
│ Reserve Stock │ ──► availableQuantity -= orderQty
└───────────────┘
     │
     ▼
Order fulfilled
     │
     ▼
┌───────────────┐
│ Goods leave   │ ──► physicalQuantity -= orderQty
└───────────────┘

Order cancelled (tryCancel on a Committed order)
     │
     ▼
┌───────────────┐
│ Release Stock │ ──► availableQuantity += orderQty
└───────────────┘
```

- Order created (`New`): nothing is held.
- Order created with `reservedUntil` (`Reserved`), or approved (`Committed`): `availableQuantity -= orderQty`.
- Order fulfilled: `physicalQuantity -= orderQty`.
- Order cancelled (`tryCancel` on a `Committed` order): `availableQuantity += orderQty`. `tryCancel` on an order that is `Reserved` or `New` answers `400` `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.` and the reservation stays.

Which member shows the held units depends on the read. In the store's row of the product's `stockLevels` a `Reserved` order counts in `reservedQuantity` and stays in `totalQuantity`; an approval takes the units out of `totalQuantity` as well, and `reservedQuantity` reads without them. In the product's `stockAccounts` row for the stock the units of a `Reserved` and of a `Committed` order both count in `reservedQuantity` and stay in `totalQuantity` until the order is fulfilled. A product with 8 units at a store and 1 of them on a `Committed` order reads `totalQuantity` `"7"`, `reservedQuantity` `"0"`, `availableQuantity` `"7"` in `stockLevels`, and `"8"`, `"1"`, `"7"` in `stockAccounts`.

### Automatic Reservations

An order holds stock when it is approved, or when it is created with `reservedUntil`:

```bash
# Create and approve the order ("actions": {"tryApprove": true}), or create it with reservedUntil
POST /v1/trade-orders
{
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {"product": {"identifiers": {"com.example.sku": "PHONE-001"}}, "quantity": 2}
  ],
  "actions": {"tryApprove": true}
}

# Check stock after order
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/entries

# physicalQuantity: 100 (unchanged)
# availableQuantity: 98 (decreased by order qty)
```

The stock is the seller's: the entry to read is the one at the seller's stock root. Without `supplier` the order is refused: `400` `Invalid supplier match. All suppliers must match exactly one existing agent`.

> **Note:** The `/entries` endpoint exposes `product`, `physicalQuantity`, and `availableQuantity` only. There is no `reservedQuantity` field or `reservations` expansion on an entry. Read `reservedQuantity` per logical stock on the product's `stockAccounts` (see [A Product's Stock per Stock and per Place](#a-products-stock-per-stock-and-per-place)).

---

## Stock Reset

Stock reset is a method endpoint (`POST /v1/stock-reset`). A stock reset posts one stock adjustment in the owner's default stock, with a row for each product (or for the one named in `product`) at each place under the owner's stock roots: a `Decrease` of what is there, an `Increase` of a negative balance, each with the reason `StockReset`. Afterwards every entry of the owner reads `"physicalQuantity": "0"`. Nothing is specified beyond the owner and the product; `stockPlace` and `quantity` in the body are ignored and the answer is still `200`.

> **Current behavior.** `availableQuantity` reads `0` as well only where all the goods were in the default stock and no open order holds units of the product. Goods in another stock of the owner stay in that stock, and the default stock ends below zero by them. Units on an order that is `Reserved` or `Committed` are not written off either: a product with 3 units on such orders reads `"physicalQuantity": "0"`, `"availableQuantity": "-3"` after the reset, and a second reset leaves it so. It may change.

Fulfill or cancel the owner's open orders and move the goods of its other stocks to the default stock before a reset, and read `stockAccounts` after it.

> **Note:** PATCH is also accepted for this endpoint.

### Reset All Stock for Owner

```bash
# Takes the physicalQuantity of every product at the owner's places to zero
POST /v1/stock-reset
{
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}}
}
```

### Reset Specific Product

```bash
# Takes the physicalQuantity of one product at the owner's places to zero
POST /v1/stock-reset
{
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "product": {"identifiers": {"com.example.sku": "PHONE-001"}}
}
```

> **Note:** Stock reset **requires** `owner` and takes an optional `product`. `stockPlace` and `quantity` in the body are ignored: the reset works on all stock places under the owner's stock roots (or on the one `product` there) and books a row for each balance that takes it to zero. It deletes no transaction.

**Error responses:**

| Error | Cause |
|-------|-------|
| `Missing argument: owner` | Owner not provided |
| `Stock owner not found` | The referenced agent does not exist |
| `Product not found` | Referenced product doesn't exist |

A reset for an agent without stock roots answers `200` `{"@type": "stock reset results", "success": true}` and nothing is reset.

> **Warning:** A reset of an owner whose stock is already zero answers `200` and makes a posted adjustment without rows. Use carefully, typically only during initial setup or major system migrations.

---

## Agent Stock Roots

An agent (a company, a store) owns its stock places through its stock root.

### Setting Stock Roots

```bash
# Add stock root to company
POST /v1/companies/com.example.companyId=OUR-COMPANY/stockRoots
{"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}}

# Add stock root to store
POST /v1/stores/com.example.storeId=STORE-NORTH/stockRoots
{"identifiers": {"com.example.stockPlaceId": "STORE-NORTH-MAIN"}}
```

A party that sells or receives has exactly one stock root; further places are children of it (`parent`). An order of a party with more than one stock root is refused when it is created, with `400` `Could not create order: <name> has several stock roots; a trade needs exactly one.`

### Querying Stock Roots

```bash
# Company's stock roots
GET /v1/companies/com.example.companyId=OUR-COMPANY~with(stockRoots)

# Store's stock roots
GET /v1/stores/com.example.storeId=STORE-NORTH~with(stockRoots)

# Response
{
  "identifiers": {"com.example.companyId": "OUR-COMPANY"},
  "stockRoots": [
    {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-001"}}
  ]
}
```

### Stock Roots Usage

Stock roots determine where an agent's inventory is managed:

| Agent Type | Typical Stock Roots |
|------------|---------------------|
| Company | The central warehouse; its zones and shelves are places below it |
| Store | The store; backroom and sales floor are places below it |
| Supplier | The supplier's warehouse |

---

## Shipment Orders

A shipment order records goods moved from a source place to a destination place. The platform makes one when a store transfer is received; over the API they are read. `status` is a list.

### Where Shipment Orders Come From

The writes that look as if they made a shipment order make none:

- **`tryFulfill` does not create one.** It fulfills the order directly: the order reads `Fulfilled`, the sold units leave the seller's stock and its stock root's place, and the order's `shipments` stay empty. `physicalQuantity` at the seller's place goes down by the fulfilled quantity for every buyer — a person with no address included, since a buyer without a stock root or an address gets a stock root made for it — see [gotcha 57](../common-gotchas.md#57-tryfulfill-moves-physicalquantity-from-the-sellers-place-to-the-buyers).
- **`POST /v1/shipment-orders` does not build a shipment from your body.** Posting explicit fields (`sender`, `receiver`, `source`, `items`, …) creates an identifier shell only — the body is dropped, and the resulting resource carries none of the values you sent.
- **`createShipment` is not a trade order action.** Sending `{"createShipment": true}` is dropped: `200`, no shipment order. Outbound goods are booked as a delivery on `/v1/deliveries`.

**The receipt of a store transfer makes one.** `receiveInternal` on the transfer's order, sent by the receiving store, makes a shipment order for the units received, one for each call. The approval of the receiving store's delivery with a counted quantity, for units that `receiveInternal` has not received, makes one too. Its `sender` and `receiver` are both the receiving store, `source` is the transport place and `destination` the receiving store's stock root, `status` reads `["Acquired"]`, `items` holds the product with the quantity received, `records` holds a `Release` and an `Acquire`, and `orders` is `[]`. The transfer order's `shipments` stay `[]`. The pick, the send, and a receiving delivery approved with nothing counted make none, and neither do a sale and the receipt of a purchase order. See [Purchasing → Store Transfers](purchasing.md#store-transfers).

Such a shipment order has no identifier but its `key`, and since its `orders` are empty, `~where(orders/…)` finds none of them. Its two records have the same time. There is nothing left to release. Find them with the [finder](#shipment-finder-incremental-sync) or by status, and read one by its `key`:

```bash
GET /v1/shipment-orders~where(status=Acquired)

GET /v1/shipment-orders/<key>
```

See [Shipment Actions](#shipment-actions) for the release action and [Shipment Lifecycle](#shipment-lifecycle) for what `status` reads.

### Querying Shipments

```bash
# Get a shipment order by its key; orders and items need ~with
GET /v1/shipment-orders/<key>~with(orders,items)

# Response: the shipment order of a received store transfer of 4 units
{
  "@type": "shipment order",
  "identifiers": {"key": "<key>"},
  "timestamp": "2026-03-02T10:05:31.646Z",
  "sender": {"@type": "store", "identifiers": {"key": "<key>", "com.example.storeId": "STORE-NORTH"}, "name": "Store North"},
  "receiver": {"@type": "store", "identifiers": {"key": "<key>", "com.example.storeId": "STORE-NORTH"}, "name": "Store North"},
  "source": {"@type": "stock place", "identifiers": {"key": "<key>", "com.example.stockPlaceId": "TO-STORE-NORTH"}, "name": "On the road to Store North"},
  "destination": {"@type": "stock place", "identifiers": {"key": "<key>", "com.example.stockPlaceId": "STORE-NORTH-MAIN"}, "name": "Store North"},
  "status": ["Acquired"],
  "orders": [],
  "items": [
    {
      "@type": "shipment order item",
      "identifiers": {"key": "<key>"},
      "product": {...},
      "quantity": "4",
      "status": ["Acquired"]
    }
  ]
}
```

### Shipment Items

```bash
# Get shipment items; statusDetails needs ~with
GET /v1/shipment-orders/<key>/items~with(statusDetails)

# Response
[
  {
    "@type": "shipment order item",
    "identifiers": {"key": "<key>"},
    "product": {...},
    "quantity": "4",
    "status": ["Acquired"],
    "statusDetails": [
      {"@type": "shipment order status detail", "quantity": "4", "status": "Acquired"}
    ]
  }
]
```

> **Note:** Item `status` is an array (`["Acquired"]`). Quantities are returned as decimal strings.

### Shipment Records

Records log shipment events via `actions`, a list of strings. A record with no action reads `[]`: it is what a `release` on a shipment order made by a `POST` leaves, and it belongs to no shipment order's `records`. There is no record of a creation.

```bash
GET /v1/shipment-records~take(1)

# Response
[
  {
    "@type": "shipment record",
    "timestamp": "2026-03-02T10:05:31.646Z",
    "identifiers": {"@type": "common identifiers", "key": "<key>"},
    "actions": []
  }
]
```

---

## Shipment Lifecycle

`status` is a list. A shipment order that CommerceOS makes when a store transfer is received reads `["Acquired"]` at once and holds two records, `["Release"]` and `["Acquire"]`. A shipment order made by a `POST` reads `[]`, and `release` on it answers `200` and leaves it `[]`. There is no `Cancelled` and no `Completed` status.

### Shipment Actions

Shipment orders support only the `release` action.

```bash
# Release shipment
PATCH /v1/shipment-orders/{id}/actions
{"release": true}
```

`release` on a shipment order made by a `POST` answers `200`: `status` stays `[]` and the shipment order's `records` stay empty. Each such call leaves a shipment record with `"actions": []` in `/v1/shipment-records`.

> **Note:** Only `actions.release` is available on the shipment order resource. Actions like `ship`, `deliver`, and `cancel` are not supported. Release is also the only write a shipment order takes — no write to `/v1/shipment-orders` creates the shipment's content: a `POST` to `/v1/shipment-orders` makes an identifier shell with nothing of the body, and the fulfillment of an order with `tryFulfill` makes no shipment order.

### Stock Impact

| Action | Stock Effect |
|--------|--------------|
| A shipment order is made (`receiveInternal`, or a counted approval of the receiving delivery) | The units received leave the transport place and reach the receiving store's stock root |

---

## Delivery Terms

### Incoterms

International Commercial Terms define when responsibility transfers. Delivery terms are managed as separate resources and are not wired into shipment creation at all.

> **Note:** There is no way to pass a delivery term, `source` or `items` into the creation of a shipment order — a `POST` to `/v1/shipment-orders` makes an identifier shell with nothing of the body, and the fulfillment of an order with `tryFulfill` makes no shipment order. A delivery term is named on a trade order and on its rows as `deliveryTerm`, and on a trade relationship as `defaultDeliveryTerm`. A new order takes its term from its trade relationship, and a row from its order.

### The Eleven Codes, and a Collection for Each

Each Incoterm code has a collection of its own, alongside two broader ones. All thirteen are under `logistics:write`, and readable under `logistics:read`. `supply-chains:read` reads only the two broad collections, `/v1/delivery-terms` and `/v1/incoterm-delivery-terms`; the eleven code collections are a `404` under it. `/v1/delivery-terms` is also written under `supply-chains:write`; none of the other twelve collections is.

| Code | Name | Responsibility transfer | Collection |
|------|------|------------------------|------------|
| `EXW` | Ex Works | At the seller's premises | `/v1/exw-delivery-terms` |
| `FCA` | Free Carrier | At handover to the first carrier | `/v1/fca-delivery-terms` |
| `FAS` | Free Alongside Ship | Alongside the vessel at the named port | `/v1/fas-delivery-terms` |
| `FOB` | Free On Board | Once loaded onto the vessel | `/v1/fob-delivery-terms` |
| `CFR` | Cost and Freight | Once loaded; the seller pays freight to the destination port | `/v1/cfr-delivery-terms` |
| `CIF` | Cost, Insurance and Freight | Once loaded; the seller pays freight and insurance | `/v1/cif-delivery-terms` |
| `CPT` | Carriage Paid To | At handover to the first carrier; the seller pays carriage | `/v1/cpt-delivery-terms` |
| `CIP` | Carriage and Insurance Paid To | At handover to the first carrier; the seller pays carriage and insurance | `/v1/cip-delivery-terms` |
| `DAP` | Delivered At Place | At the named destination, before unloading | `/v1/dap-delivery-terms` |
| `DPU` | Delivered at Place Unloaded | At the named destination, after unloading | `/v1/dpu-delivery-terms` |
| `DDP` | Delivered Duty Paid | At the buyer's premises, duties paid | `/v1/ddp-delivery-terms` |

`/v1/incoterm-delivery-terms` holds all eleven kinds; `/v1/delivery-terms` holds those plus terms that carry no Incoterm code at all. A term created in a code-specific collection appears in both of the broader ones. A term with an Incoterm code has a `location` member, a place; a term of `/v1/delivery-terms` that carries no code has `identifiers` alone.

### The Status of a Code

Each of the eleven code collections has a `status`: "The status of the FOB Incoterm, as the list of Incoterms in the back office shows and sets it. Reads `Active` when none is set." It is one value for the whole code, `Active`, `Inactive` or `Pending`; a term has no status of its own. It is read under `logistics:read` and written under `logistics:write`. `/v1/delivery-terms/status` and `/v1/incoterm-delivery-terms/status` are `404`.

```bash
GET /v1/fob-delivery-terms/status
# 200  "Active"

PATCH /v1/fob-delivery-terms/status
"Inactive"
# 200  "Inactive"
```

- A `PATCH` or a `PUT` of a JSON string at the member answers the new value. A `PATCH` of the collection with `{"status": "Pending"}` sets it too, and answers `[]`.
- `null`, or a `DELETE` at the member (`{"deletedCount": 1, "info": "Deleted 1 items"}`), puts it back: it reads `Active` again.
- A value outside the set (`"Closed"`) is a `400` `failed coercion`, target type `'Active' or 'Inactive' or 'Pending'`.
- The status changes nothing else in the API: terms are created under an `Inactive` code, and the list of terms is the same.

### `incotermCode` Is the Type, Not a Label

A term's code is not a string stored beside it — it is what the record **is**. Creating through a code-specific collection therefore needs no code at all:

```bash
# RIGHT - the collection already fixes the code
POST /v1/cfr-delivery-terms
[{"identifiers": {"com.example.termId": "CFR-ROTTERDAM"}}]

# 200  {"@type": "cfr delivery term", ..., "incotermCode": "CFR"}
```

Sending a *different* code does not mislabel the record — it converts it, and the record leaves the collection you created it in:

```bash
# WRONG - posted to the CFR collection, carrying another code
POST /v1/cfr-delivery-terms
[{"identifiers": {"com.example.termId": "T-1"}, "incotermCode": "DDP"}]

# 200  {"@type": "ddp delivery term", ..., "incotermCode": "DDP"}   <- not a cfr delivery term

GET /v1/cfr-delivery-terms/com.example.termId=T-1
# null                                            <- not there

GET /v1/ddp-delivery-terms/com.example.termId=T-1
# {"@type": "ddp delivery term", ..., "incotermCode": "DDP"}
```

**The response names the term you got rather than the collection you addressed**, so a conversion shows up in the write's own answer: a `@type` that is not the one the collection implies means the record has moved. The `GET` back through that collection, answering `null`, is the same fact from the other side and is worth doing once while you are getting the payload right. A `PATCH` behaves the same way — setting `incotermCode` on an existing term moves it, and the `PATCH` response names the type it became.

Setting the code a term already has is accepted and changes nothing, so a read-modify-write that echoes `incotermCode` back unchanged is safe.

### Creating Through the Broader Collections

On `/v1/incoterm-delivery-terms` the code is what selects the subtype, so **send one**. The response names the subtype it selected, so there is nothing to confirm with a second request:

```bash
POST /v1/incoterm-delivery-terms
[{"identifiers": {"com.example.termId": "FOB-GBG"}, "incotermCode": "FOB"}]

# 200  {"@type": "fob delivery term", ..., "incotermCode": "FOB"}
```

Omit the code there and you get a term that belongs to none of the eleven: it stays an `incoterm delivery term`, and `incotermCode` reads `null` — the member is absent from the response rather than carrying a placeholder, so a body read from one term and posted as another does not carry a code it should not have. Such a term appears in `/v1/incoterm-delivery-terms` and `/v1/delivery-terms` and in no code-specific collection; setting a code later moves it into one.

`/v1/delivery-terms` has no `incotermCode` member, so a code sent there is dropped in silence and the term is created with none — the ordinary unrecognized-member behavior ([gotcha 46](../common-gotchas.md#46-deprecated-does-not-tell-you-whether-a-member-still-works)).

### An Unusable Code Is a `400`

The eleven codes are a closed vocabulary, and a value outside it is refused rather than stored. The `details` string says which way it failed:

```
"incotermCode": "NOTACODE"   400  details: Malformed Incoterm code: NOTACODE.
"incotermCode": "Cfr"        400  details: Malformed Incoterm code: Cfr.
"incotermCode": "ABC"        400  details: Incoterm code not found: ABC.
```

**Malformed** covers anything that is not exactly three uppercase letters, so a case slip of a real code lands there rather than in the not-found branch — `cfr`, `Cfr` and `CFr` are all malformed. **Not found** covers a well-formed code naming no Incoterm.

A non-string value never reaches the vocabulary at all. It is refused one step earlier, with the generic coercion *message*, which names neither the member nor the eleven codes:

```
"incotermCode": 123          400  error: Invalid data format. A value could not be coerced to the expected target type.
```

Note the label: the three refusals above carry their message in `details`, and this one carries it in `error` — it is a `failed coercion` and has no `details` member at all. The member is named in the body instead: it carries a `failedCoercions` list whose `path` is `:0/incotermCode`, the index of the term in the body first, also when the body is a single object ([Error Types](../overview.md#error-types)).

**A refused write leaves the term exactly as it was.** A `PATCH` carrying a bad code changes nothing, and a `POST` carrying one creates nothing — there is no half-written term to clean up.

### The Code Cannot Be Cleared

Because the code *is* the term's type, a term that has one cannot lose it — so every ordinary way of clearing the member is refused, with a message of its own:

```
DELETE /v1/cfr-delivery-terms/com.example.termId=T-1/incotermCode
PATCH  /v1/cfr-delivery-terms/com.example.termId=T-1   {"incotermCode": null}
PATCH  /v1/cfr-delivery-terms/com.example.termId=T-1   {"incotermCode": ""}

# 400  details: An Incoterm code is required; it cannot be cleared.
```

This is an exception to what a `DELETE` on a member ordinarily does, which is clear the value and report `{"deletedCount": 1, ...}` ([What a `DELETE` reports](../overview.md#what-a-delete-reports)). There is no spelling that turns one of the eleven back into a plain delivery term, and `DELETE` on the term itself answers `{"deletedCount": 0, "info": "Nothing happened"}` and leaves it in place. To move a term to a different Incoterm, set the new code — see [`incotermCode` Is the Type, Not a Label](#incotermcode-is-the-type-not-a-label).

**A term that carries no code is the other half of the same rule, and it answers `200`.** A term created through `/v1/incoterm-delivery-terms` with no code has nothing to lose, so the refusal never arises — and because there is also nothing to write, the count says so:

```
DELETE /v1/incoterm-delivery-terms/com.example.termId=T-BARE/incotermCode
# 200  {"deletedCount": 0, "info": "Nothing happened"}

PATCH  /v1/incoterm-delivery-terms/com.example.termId=T-BARE   {"incotermCode": null}
# 200  the term, unchanged and still carrying no code
```

Read the two together rather than the status alone: the `200` says the request was fine and the `0` says it did nothing, and neither on its own is the answer. The rule both routes keep is that a term cannot *lose* an Incoterm — and a term with none loses nothing.

None of this applies on `/v1/delivery-terms`, whose type has no `incotermCode` member at all: a `null` there is dropped in silence and a `DELETE` of the leaf is the ordinary `200` with no body.

Related: [gotcha 48](../common-gotchas.md#48-a-member-write-can-move-a-record-to-another-collection).

### Carrier References

Shipment orders reference a carrier as an `agent` (typically a company). There is no `/v1/carriers` resource; carrier configuration and integrations are managed via shipment integrations.

```bash
# Shipment with carrier reference
{
  "carrier": {
    "@type": "company",
    "identifiers": {"com.example.carrierId": "DHL"}
  }
}
```

---

## Endpoint Matrix

### Stock Places

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List places | GET | `/v1/stock-places~take(50)` | Browse locations |
| Get place | GET | `/v1/stock-places/{id}` | Single location |
| Create place | POST | `/v1/stock-places` | New location |
| Upsert place | PUT | `/v1/stock-places/{id}` | Idempotent create |
| Set the type | PATCH | `/v1/stock-places/{id}` + `{"placeType": "Shelf"}` | Say what kind of place it is |
| Delete place | DELETE | `/v1/stock-places/{id}` | Remove a place that is not in use |
| Get entries | GET | `/v1/stock-places/{id}/entries` | Stock levels |
| Get transactions | GET | `/v1/stock-places/{id}/transactions` | Audit trail |
| Get children | GET | `/v1/stock-places/{id}/children` | Sub-locations |

### Stock Adjustments

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List adjustments | GET | `/v1/stock-adjustments~take(50)` | Browse adjustments |
| Get adjustment | GET | `/v1/stock-adjustments/{id}` | Single adjustment |
| Create adjustment | POST | `/v1/stock-adjustments` | Record stock change |
| Create draft | POST | `/v1/stock-adjustments` + `"posted": false` | An adjustment that books nothing yet |
| List drafts | GET | `/v1/stock-adjustments~where(posted=false)` | Drafts waiting to be posted |
| Add row to draft | POST | `/v1/stock-adjustments/{id}/items` | One more row |
| Change row of draft | PATCH | `/v1/stock-adjustment-items/{id}` | Product, place, reason, direction, quantity, notes |
| Delete row of draft | DELETE | `/v1/stock-adjustment-items/{id}` | Take a row out |
| Post draft | PATCH | `/v1/stock-adjustments/{id}` + `{"actions": {"post": true}}` | Book the rows |
| Reset stock | POST | `/v1/stock-reset` | Take the `physicalQuantity` of all stock of an owner, or of its stock of one product, to zero (PATCH also accepted) |

### Stock Revaluations

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List revaluations | GET | `/v1/stock-revaluations~take(50)` | Browse revaluations |
| Revaluations after a time | GET | `/v1/stock-revaluations/after/{timestamp}` | Incremental read |
| Get revaluation | GET | `/v1/stock-revaluations/{id}` | Single revaluation with its rows |
| Create revaluation | POST | `/v1/stock-revaluations` | Change what stock is carried at; posted at once |
| List rows | GET | `/v1/stock-revaluation-items` | Rows across revaluations |
| List reasons | GET | `/v1/stock-revaluation-reasons` | Browse reasons |

### Logical Stocks

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List stocks | GET | `/v1/stocks` | Every logical stock |
| A store's stocks | GET | `/v1/stores/{id}/stocks` | The stocks of one owner |
| Add a stock to a store | POST | `/v1/stores/{id}/stocks` | New logical stock of the store |
| Move the default | PATCH | `/v1/stocks/{id}` + `{"default": true}` | Make a stock its owner's default |

### Stock Counts

Stock counts are worked through in the [Stock & Inventory Guide, Part 4](../../guide/examples/stock-inventory-guide.md#part-4-stock-counts--physical-inventory): creating a count, adding lines, observations, recounts, tolerance, settling the uncounted lines, approval and cancellation, with every refusal. One count from a queue entry to its record, request by request, is in [A Stock Count from Queue to Approval](../../guide/examples/stock-counts.md).

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List counts | GET | `/v1/stock-counts~where(status=Ongoing)` | Counts in progress |
| Get count | GET | `/v1/stock-counts/{id}~with(items)` | One count with its lines |
| Create count | POST | `/v1/stock-counts` | A count in `New`, with its lines |
| Add line | POST | `/v1/stock-counts/{id}/items` | One more product and place |
| Add lines by a scope | POST | `/v1/stock-counts/{id}/actions/addProducts` | Assortment, group, category, label, supplier or place |
| Move line | PATCH | `/v1/stock-count-items/{id}` | Another `place` or `product` |
| Delete line | DELETE | `/v1/stock-count-items/{id}` | Remove an uncounted line |
| Record observation | POST | `/v1/stock-count-items/{id}/observations` | Count a line |
| Delete observation | DELETE | `/v1/stock-count-observations/{id}` | Take a count back |
| Line actions | PATCH | `/v1/stock-count-items/{id}` + `{"actions": {…}}` | `reset`, `requestRecount`, `withdrawRecount`, `sendToQueue` |
| Count actions | PATCH | `/v1/stock-counts/{id}` + `{"actions": {…}}` | `resume`, `complete`, `zeroUncountedItems`, `excludeUncountedItems`, `submitForReview`, `approve`, `approveOutOfTolerance`, `cancel` |
| Get records | GET | `/v1/stock-counts/{id}/records` | What approval booked |

### Stock Count Queue

The queue is described in the [Stock & Inventory Guide, The Count Queue](../../guide/examples/stock-inventory-guide.md#the-count-queue).

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List entries | GET | `/v1/stock-count-requests~where(status=Queued)` | What waits to be counted |
| Queue a product | POST | `/v1/stock-count-requests` | A product at a place, with a note |
| Put on a count | PATCH | `/v1/stock-count-requests/{id}` + `{"actions": {"createStockCount": {}}}` | A new count, or an open one named in `stockCount` |
| Take off the queue | DELETE | `/v1/stock-count-requests/{id}` | A queued entry then reads `Removed` |

### Adjustment Reasons

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List reasons | GET | `/v1/stock-adjustment-reasons` | Browse reasons |
| Get reason | GET | `/v1/stock-adjustment-reasons/{id}` | Single reason |
| Create reason | POST | `/v1/stock-adjustment-reasons` | New reason |

### Shipment Orders

| Operation | Method | Endpoint | Use Case |
|-----------|--------|----------|----------|
| List shipments | GET | `/v1/shipment-orders~take(50)` | Browse shipments |
| Get shipment | GET | `/v1/shipment-orders/{id}` | Single shipment |
| Release shipment | PATCH | `/v1/shipment-orders/{id}/actions` + `{"release": true}` | The one action; it changes nothing on a shipment order that reads `["Acquired"]` or `[]` |
| Get items | GET | `/v1/shipment-orders/{id}/items` | Line items |
| Get records | GET | `/v1/shipment-orders/{id}/records` | Event log |
| Find shipments | POST | `/v1/shipment-orders/@find` | Incremental sync (modifiedTag only) |

> **There is no create row.** A `POST` to `/v1/shipment-orders` makes an identifier shell with nothing of the body, and the fulfillment of an order with `tryFulfill` makes no shipment order — see [Where Shipment Orders Come From](#where-shipment-orders-come-from).

---

## Finder and Indexing Patterns

### Stock Place Queries

```bash
# All places
GET /v1/stock-places~take(50)

# By owner
GET /v1/stock-places~where(owner/identifiers/com.example.companyId=OUR-COMPANY)~take(50)

# Root places (no parent)
GET /v1/stock-places~where(parent=null)~take(50)

# With children
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001~with(children)
```

### Stock Entry Queries

```bash
# All entries at location
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/entries

# Paginated
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/entries~take(100)

# Count entries
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/entries~count
```

### Transaction Queries

```bash
# Recent transactions
GET /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-001/transactions~orderBy(timestamp:desc)~take(50)

# All adjustments
GET /v1/stock-adjustments~orderBy(timestamp:desc)~take(50)
```

### Shipment Queries

```bash
# All shipments
GET /v1/shipment-orders~take(50)

# Recent shipments
GET /v1/shipment-orders~orderBy(timestamp:desc)~take(50)

# By status (status is an array; match one value)
GET /v1/shipment-orders~where(status=Acquired)~take(50)
```

> **Note:** Since `status` is an array, the filter names one value: `~where(status=Acquired)` answers the shipment orders that read `["Acquired"]`. A value that no shipment order holds answers `200` with `[]`.

### Shipment Finder (Incremental Sync)

```bash
POST /v1/shipment-orders/@find
{
  "modifiedTag": "2026-03-02T10:05:31.646Z"
}

# Response format
{
  "@type": "shipment order finder results",
  "modifiedTag": "2026-03-02T10:05:31.647Z",
  "results": [...]
}
```

> **Note:** Shipment finder only supports `modifiedTag` for incremental sync. Filters such as `sender`, `receiver`, and `carrier` are not supported and will return a 400 error.

The finder answers under `logistics:read`. `modifiedTag` is a date-time written as a text, the one the last answer held; an object (`{"modifiedTag": {"tag": "…"}}`) answers `400 failed coercion`. Sent back, it answers the shipment orders modified after it. `{}` answers every shipment order, a call without a body answers `400`, and an answer with no results has no `modifiedTag` member: keep the one you have. A shipment order posted to the collection has no modify time: `{}` answers it and a call with a tag does not. The rules every finder follows are in [Resource Patterns → Finders](../resource-patterns.md#finders).

---

## Error Handling and Validation

The refusals of a stock write are listed, with their texts, where the write is described:

- Stock adjustments, drafts and their rows: the table under [Draft Adjustments](#draft-adjustments).
- Stock revaluations: [What a Revaluation Refuses](#what-a-revaluation-refuses).

The shape of an error is in [Error Types](../overview.md#error-types): an error has `@type`, `error` and `details`. It has no `code` and no `message`.

A decrease below zero is booked and leaves a negative balance; no adjustment is refused for the balance it gives.

---

## Integration Playbook

### Phase 1: Stock Place Setup

**Goal:** Establish location hierarchy.

1. **Create warehouse structure (without owner):**
   ```bash
   # Root warehouse
   PUT /v1/stock-places/com.example.stockPlaceId=WAREHOUSE-CENTRAL
   {
     "name": "Central Warehouse"
   }

   # Zones (children inherit ownership from parent's stock root)
   PUT /v1/stock-places/com.example.stockPlaceId=WH-CENTRAL-RECEIVING
   {
     "name": "Receiving Dock",
     "parent": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-CENTRAL"}}
   }

   PUT /v1/stock-places/com.example.stockPlaceId=WH-CENTRAL-STORAGE
   {
     "name": "Main Storage",
     "parent": {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-CENTRAL"}}
   }
   ```

2. **Link stock roots to agents (establishes ownership):**
   ```bash
   POST /v1/companies/com.example.companyId=OUR-COMPANY/stockRoots
   {"identifiers": {"com.example.stockPlaceId": "WAREHOUSE-CENTRAL"}}
   ```

3. **Create store locations:**
   ```bash
   PUT /v1/stock-places/com.example.stockPlaceId=STORE-001-MAIN
   {
     "name": "Store Stockholm"
   }

   POST /v1/stores/com.example.storeId=STORE-001/stockRoots
   {"identifiers": {"com.example.stockPlaceId": "STORE-001-MAIN"}}
   ```

**Checkpoint:** Location hierarchy visible and linked to agents via stockRoots.

### Phase 2: Adjustment Reasons

**Goal:** Establish audit categories.

1. **Create standard reasons:**
   ```bash
   PUT /v1/stock-adjustment-reasons/com.example.reasonId=RECEIVED
   {"name": "Goods Received", "direction": "Increase", "active": true}

   PUT /v1/stock-adjustment-reasons/com.example.reasonId=RETURNED
   {"name": "Customer Return", "direction": "Increase", "active": true}

   PUT /v1/stock-adjustment-reasons/com.example.reasonId=DAMAGED
   {"name": "Damaged Goods", "direction": "Decrease", "active": true}

   PUT /v1/stock-adjustment-reasons/com.example.reasonId=SOLD
   {"name": "Sold", "direction": "Decrease", "active": true}

   PUT /v1/stock-adjustment-reasons/com.example.reasonId=COUNT
   {"name": "Inventory Count", "active": true}

   PUT /v1/stock-adjustment-reasons/com.example.reasonId=TRANSFER-OUT
   {"name": "Transfer Out", "direction": "Decrease", "active": true}

   PUT /v1/stock-adjustment-reasons/com.example.reasonId=TRANSFER-IN
   {"name": "Transfer In", "direction": "Increase", "active": true}

   PUT /v1/stock-adjustment-reasons/com.example.reasonId=INITIAL
   {"name": "Initial Stock Load", "direction": "Increase", "active": true}
   ```

Create your reasons first and check the spelling: a row that names a reason that does not exist creates it, see [Creating Reasons](#creating-reasons).

**Checkpoint:** All adjustment reasons available for use.

### Phase 3: Initial Stock Load

**Goal:** Populate initial inventory.

1. **Load initial stock per product/location:**
   ```bash
   POST /v1/stock-adjustments
   {
     "identifiers": {"com.example.adjustmentId": "INITIAL-LOAD-001"},
     "timestamp": "2024-12-01T00:00:00Z",
     "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
     "items": [
       {
         "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
         "place": {"identifiers": {"com.example.stockPlaceId": "WH-CENTRAL-STORAGE"}},
         "reason": {"identifiers": {"com.example.reasonId": "INITIAL"}},
         "quantity": 100
       },
       {
         "product": {"identifiers": {"com.example.sku": "CASE-001"}},
         "place": {"identifiers": {"com.example.stockPlaceId": "WH-CENTRAL-STORAGE"}},
         "reason": {"identifiers": {"com.example.reasonId": "INITIAL"}},
         "quantity": 500
       }
     ]
   }
   ```

2. **Verify stock levels:**
   ```bash
   GET /v1/stock-places/com.example.stockPlaceId=WH-CENTRAL-STORAGE/entries
   ```

**Checkpoint:** Initial inventory visible and correct.

### Phase 4: Operational Flows

**Goal:** Implement receiving, transfers, and fulfillment.

1. **Receiving workflow:**
   ```bash
   # Record goods receipt (owner inferred from stock place's stock root)
   POST /v1/stock-adjustments
   {
     "timestamp": "2024-12-15T09:00:00Z",
     "items": [
       {
         "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
         "place": {"identifiers": {"com.example.stockPlaceId": "WH-CENTRAL-RECEIVING"}},
         "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
         "quantity": 50
       }
     ]
   }
   ```

   > **Note:** `owner` is optional when the stock place is owned via `stockRoots`. The system infers the owner from the nearest stock root above the place.

2. **Transfer to storage:**
   ```bash
   POST /v1/stock-adjustments
   {
     "timestamp": "2024-12-15T10:00:00Z",
     "items": [
       {
         "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
         "place": {"identifiers": {"com.example.stockPlaceId": "WH-CENTRAL-RECEIVING"}},
         "reason": {"identifiers": {"com.example.reasonId": "TRANSFER-OUT"}},
         "quantity": 50
       },
       {
         "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
         "place": {"identifiers": {"com.example.stockPlaceId": "WH-CENTRAL-STORAGE"}},
         "reason": {"identifiers": {"com.example.reasonId": "TRANSFER-IN"}},
         "quantity": 50
       }
     ]
   }
   ```

**Checkpoint:** Receiving and transfer flows operational.

### Phase 5: Shipment Integration

**Goal:** Read the shipment orders the platform makes. It makes one when a store transfer is received, and it reads `["Acquired"]` at once: there is nothing to release. See [Where Shipment Orders Come From](#where-shipment-orders-come-from).

1. **Sync incrementally:**
   ```bash
   POST /v1/shipment-orders/@find
   {"modifiedTag": "<tag from the previous call>"}
   ```

2. **Read one by its key:**
   ```bash
   GET /v1/shipment-orders/<key>~with(orders,items,records)
   ```

**Checkpoint:** the shipment orders of received store transfers are read, each `["Acquired"]`, and the `modifiedTag` of the last answer is kept.

---

## Case Study: Warehouse-to-Customer Fulfillment

This case study demonstrates complete fulfillment flow from receiving goods through customer delivery.

### Scenario

- Receive 50 smartphones from supplier
- Transfer to storage
- Fulfill customer order
- Ship to customer

> **Prerequisite:** The party that sells is the store `STORE-ONLINE`, the one named in `sellers` of the order. The store has one stock root (see [Agent Stock Roots](#agent-stock-roots)), and `WH-RECEIVING` and `WH-STORAGE` are children of it. The reasons `RECEIVED`, `TRANSFER-OUT` (direction `Decrease`) and `TRANSFER-IN` (direction `Increase`) exist. With the stock root set up, `owner` is optional on adjustments (inferred from the stock place's stock root).
>
> The product `IPHONE-15-PRO` has `"instanceType": "MobileDevice"` (an order line that names an `imei` is refused for any other type with `400` `Error on order item nr 1: Invalid product instance type. The product is not a mobile device and cannot be instantiated with imei`).
>
> The store has an address with a `countryCode`, and the product a `vatClass` that has a rate in that country; without them `tryApprove` answers `400` `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.` The line takes its VAT when the order is created: an order created before the product had its VAT class is still refused after the class is set. Create a new order.

### Step 1: Receive Goods from Supplier

```bash
# owner is optional here - inferred from WH-RECEIVING's stock root
POST /v1/stock-adjustments
{
  "identifiers": {"com.example.adjustmentId": "RECEIPT-2024-001"},
  "timestamp": "2024-12-15T08:00:00Z",
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "IPHONE-15-PRO"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WH-RECEIVING"}},
      "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
      "quantity": 50
    }
  ]
}
```

**Stock after receipt:**
```
WH-RECEIVING: physicalQuantity=50, availableQuantity=50
```

### Step 2: Transfer to Main Storage

```bash
POST /v1/stock-adjustments
{
  "identifiers": {"com.example.adjustmentId": "TRANSFER-2024-001"},
  "timestamp": "2024-12-15T09:00:00Z",
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "IPHONE-15-PRO"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WH-RECEIVING"}},
      "reason": {"identifiers": {"com.example.reasonId": "TRANSFER-OUT"}},
      "quantity": 50
    },
    {
      "product": {"identifiers": {"com.example.sku": "IPHONE-15-PRO"}},
      "place": {"identifiers": {"com.example.stockPlaceId": "WH-STORAGE"}},
      "reason": {"identifiers": {"com.example.reasonId": "TRANSFER-IN"}},
      "quantity": 50
    }
  ]
}
```

**Stock after transfer:**
```
WH-RECEIVING: physicalQuantity=0,  availableQuantity=50
WH-STORAGE:   physicalQuantity=50, availableQuantity=50
```

`availableQuantity` is what the store can sell, the same figure at each of its places. An entry has no reserved quantity: the store's `reservedQuantity` reads `0` on the product's `stockAccounts`.

### Step 3: Customer Places Order

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-CUST-2024-001"},
  "supplier": {"identifiers": {"com.example.companyId": "TELECOM-AB"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-ONLINE"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "IPHONE-15-PRO"}},
      "instances": [{"imei": "359876543210123"}]
    }
  ]
}
```

### Step 4: Approve Order (Stock Reserved)

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-CUST-2024-001/actions
{"tryApprove": true}
```

**Stock after approval:** the approval holds one unit in the store's stock; no place's `physicalQuantity` changes.
```
The store's stock (GET /v1/products/com.example.sku=IPHONE-15-PRO/stockAccounts):
  totalQuantity=50, reservedQuantity=1, availableQuantity=49
WH-STORAGE (entry):   physicalQuantity=50, availableQuantity=49
WH-RECEIVING (entry): physicalQuantity=0,  availableQuantity=49
```

`availableQuantity` of an entry is the store's figure and reads the same at every place of the store; an entry has no reserved quantity.

<a id="step-5-fulfil-the-order"></a>

### Step 5: Fulfill the Order

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-CUST-2024-001/actions
{"tryFulfill": true}
```

> **Note:** `tryFulfill` debits the seller's stock at fulfillment and creates no shipment order. There is no `createShipment`, and `POST /v1/shipment-orders` with explicit fields creates an identifier shell with the body dropped — see [Where Shipment Orders Come From](#where-shipment-orders-come-from).

**Stock after fulfillment:** the fulfillment takes the unit out of the store's stock and books it on the store's stock root, not on the child place the goods lie at.
```
The store's stock (stockAccounts): totalQuantity=49, reservedQuantity=0, availableQuantity=49
Stock root (entry):   physicalQuantity=-1, availableQuantity=49
WH-STORAGE (entry):   physicalQuantity=50, availableQuantity=49
```

Book the pick with an adjustment of your own: one row `TRANSFER-OUT` of 1 at `WH-STORAGE` and one row `TRANSFER-IN` of 1 at the stock root. The root then reads `physicalQuantity` 0 and `WH-STORAGE` 49. A store that keeps the goods it sells on its stock root needs no such row: there the entry reads 50 / 49 after the approval and 49 / 49 after the fulfillment.

> **Note:** A sale's delivery is booked as a delivery on `/v1/deliveries`.

### Step 6: Verify Final State

```bash
# Check the order
GET /v1/trade-orders/com.example.orderId=ORD-CUST-2024-001~just(identifiers,status,shipments)

# Response
{
  "@type": "trade order",
  "identifiers": {"key": "<key>", "com.example.orderId": "ORD-CUST-2024-001"},
  "status": ["Fulfilled"],
  "shipments": []
}

# Check final stock
GET /v1/stock-places/com.example.stockPlaceId=WH-STORAGE/entries

# Response, after the pick row of step 5. Without that row it reads "50" / "49"
[
  {
    "@type": "stock entry",
    "product": {...},
    "physicalQuantity": "49",
    "availableQuantity": "49"
  }
]
```

---

## Business Rules and Pitfalls

### Critical Rules

1. **Stock places can be created without owner:**
   ```bash
   # Owner is optional on creation
   POST /v1/stock-places
   {"identifiers": {"com.example.stockPlaceId": "WH-001"}, "name": "Warehouse"}

   # Stock adjustments can omit owner if it can be inferred from a stock root
   # Unowned places (or places without a stock-root path) will fail
   "owner": {"identifiers": {"com.example.companyId": "..."}}
   ```

2. **Use hierarchy for organization:**
   ```bash
   # Parent/child for zones, shelves
   "parent": {"identifiers": {"com.example.stockPlaceId": "..."}}
   ```

3. **Adjustments need reasons:**
   ```bash
   # Always include adjustment reason
   "reason": {"identifiers": {"com.example.reasonId": "..."}}
   ```

4. **Quantity is a decimal string, defaulting to `"1"` if omitted. Direction resolves from the item's `direction`, then the reason's `direction`, then the sign of the quantity** (see [Direction and Sign Rules](#direction-and-sign-rules)):
   ```bash
   # Increase (reason with direction: "Increase")
   "quantity": "50"

   # Decrease (reason with direction: "Decrease")
   "quantity": "10"

   # Decrease, overriding a bidirectional reason on this item only
   "quantity": "10", "direction": "Decrease"

   # Decrease by 2, direction taken from the sign (no reason/item direction)
   "quantity": "-2"

   # 400 — a negative quantity cannot increase
   "quantity": "-2", "direction": "Increase"
   ```

5. **Namespaced identifiers required:**
   ```bash
   # WRONG
   {"identifiers": {"stockPlaceId": "..."}}

   # RIGHT
   {"identifiers": {"com.example.stockPlaceId": "..."}}
   ```

6. **Path operators apply as written:**
   Path operators apply left to right, as written: `~orderBy(name)~take(10)` gives the first ten by name, `~take(10)~orderBy(name)` sorts the first ten. Only the query parameters (`?orderby=…&limit=…`) are applied in a fixed order.
   ```bash
   GET /v1/stock-places~orderBy(name)~take(10)  # The first ten by name
   GET /v1/stock-places~take(10)~orderBy(name)  # The first ten, sorted by name
   ```

### Common Mistakes

| Mistake | Problem | Solution |
|---------|---------|----------|
| Missing owner on adjustment for an unowned place | Adjustment fails | Specify owner or use a stock place with a stock root |
| Bare identifiers | `400` `failed coercion`: `The key 'stockPlaceId' is not a valid namespaced key` | Use `com.example.*` namespace |
| A row names a reason that does not exist | The reason is created, with no name and no direction | Create the reasons first and check the spelling |
| Parent before child | Order dependency | Create hierarchy top-down |
| Decrease below zero | A decrease below zero is booked and leaves a negative balance; no adjustment is refused for the balance it gives | Check the quantity before adjusting |

### Stock Calculation Rules

```
# A stock entry has no reserved quantity: read reservedQuantity on the product's stockAccounts rows.

# A decrease below zero is booked and leaves a negative balance;
# no adjustment is refused for the balance it gives.
```

### Transfer Atomicity

Transfers should be atomic to prevent stock discrepancies:

```bash
# GOOD: Single adjustment with paired items. A and B are two places below the store's stock root
POST /v1/stock-adjustments
{
  "timestamp": "2026-12-01T08:00:00.000Z",
  "owner": {"identifiers": {"com.example.storeId": "STORE-NORTH"}},
  "items": [
    {"product": {"identifiers": {"com.example.sku": "SKU-1"}},
     "place": {"identifiers": {"com.example.stockPlaceId": "A"}},
     "reason": {"identifiers": {"com.example.reasonId": "TRANSFER-OUT"}},
     "quantity": "10"},
    {"product": {"identifiers": {"com.example.sku": "SKU-1"}},
     "place": {"identifiers": {"com.example.stockPlaceId": "B"}},
     "reason": {"identifiers": {"com.example.reasonId": "TRANSFER-IN"}},
     "quantity": "10"}
  ]
}
```

`201`: both rows are booked together. `TRANSFER-OUT` is a reason with `direction` `Decrease` and `TRANSFER-IN` one with `Increase`. Two adjustments, one for each place, are two requests: the second can fail after the first is booked.

### Shipment Timing

| Sequence | Correct Order |
|----------|---------------|
| 1 | Create trade order |
| 2 | Approve order (takes its units out of `availableQuantity` and `totalQuantity`) |
| 3 | Fulfill the order (`{"tryFulfill": true}`); there is no `createShipment`. This is where `physicalQuantity` goes down |

`tryFulfill` fulfills the order without a shipment order: the seller's stock and its stock root's place are debited at fulfillment, the units land on the buyer's place, and there is nothing to release — see [gotcha 57](../common-gotchas.md#57-tryfulfill-moves-physicalquantity-from-the-sellers-place-to-the-buyers) and [Where Shipment Orders Come From](#where-shipment-orders-come-from). A delivery's `approve` and a return's `fulfill` move the physical units the same way, so a stock entry or a stocktake after a goods receipt books nothing: the place quantity follows fulfillments and returns.

### Instance Tracking

For serialized products, adjustments should include instance:

```bash
# Receiving specific device
{
  "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
  "quantity": 1,
  "instance": {"imei": "359876543210123"}
}
```

---

## Related Guides

- [Products](products.md) - Product stock levels via `stockLevels` projection
- [Orders](orders.md) - Order fulfillment and stock reservation
- [Customers](customers.md) - Agent stock roots
- [Receipts](../receipts.md) - Completed transaction records
