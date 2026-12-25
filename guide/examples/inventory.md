# Stock & Inventory Examples

Curl examples for stock places, stock adjustments, and stock resets.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Stock & Inventory Guide (comprehensive)](./stock-inventory-guide.md) | [Product Instances & Tracking](./product-instances-tracking.md) | [Examples Index](../examples.md) | [Reference Documentation](../../reference/)

**Scopes.** What a key needs for the requests of this page:

| Collection | To read | To write |
|---|---|---|
| `/v1/stock-places`, `/v1/stock-adjustments`, `/v1/stock-adjustment-reasons`, `/v1/stock-entries`, `/v1/stock-transfers`, `/v1/stock-counts` | `stock:read` | `stock:write` |
| `/v1/stock-reset` | | `stock:write` |
| `/v1/companies`, `/v1/stores` (their `stockRoots`) | `supply-chains:write` | `supply-chains:write` |
| `/v1/products` | `products:read` | `products:write` |

A stock adjustment and a stock entry submission name products and places: the key needs `products:read` and `geo:read` beside `stock:write`, and for the `owner` of an adjustment a scope that reaches that agent (`supply-chains:read` or `supply-chains:write`).

---

## Quick Start: Recommended Setup Order

1. **Create stock place(s)** without specifying an owner
2. **Add to agent's stockRoots** via `POST /v1/companies/{id}/stockRoots` or `POST /v1/stores/{id}/stockRoots`
3. **Create adjustment reasons** for tracking why inventory changes
4. **Create stock adjustments** to record inventory changes

```bash
# Step 1: Create stock place (owner is optional)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.stockPlaceId": "WH-001"},
    "name": "Main Warehouse"
  }'

# Step 2: Add to agent's stockRoots (preferred approach)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/stockRoots" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.stockPlaceId": "WH-001"}}'

# Step 3: Create adjustment reason
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.reasonId": "RESTOCK"},
    "name": "Restock",
    "active": true,
    "direction": "Increase"
  }'

# Step 4: Create stock adjustment (owner inferred from stock root)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.adjustmentId": "ADJ-001"},
    "timestamp": "2024-03-15T10:30:00Z",
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "reason": {"identifiers": {"com.example.reasonId": "RESTOCK"}},
        "quantity": 100
      }
    ]
  }'
```

---

## Stock Place Ownership Model

> **Important: How `owner` works on stock places**
>
> The `owner` field on a stock place is a **computed property**, not a stored field. It's derived from the nearest stock root — the agent whose `stockRoots` collection includes this place (or a parent).
>
> **When you set `owner` on a stock place:**
> - The system removes the place from the old owner's `stockRoots` (if any)
> - The system adds the place to the new owner's `stockRoots`
>
> **The canonical relationship is:** `agent.stockRoots → stock place`, not `stock place.owner → agent`.
>
> **Preferred approach:** Create the stock place without `owner`, then add it to the agent's `stockRoots` collection:
> ```bash
> POST /v1/companies/{id}/stockRoots
> {"identifiers": {"com.example.stockPlaceId": "WH-001"}}
> ```
>
> **Also works (shorthand):** Set `owner` directly on the stock place — this manipulates `stockRoots` behind the scenes:
> ```bash
> POST /v1/stock-places
> {"identifiers": {...}, "name": "...", "owner": {"identifiers": {"com.example.companyId": "..."}}}
> ```

### stockRoots vs assortmentRoots

These are separate concepts that are often confused:

| Member | Purpose | What it contains |
|--------|---------|------------------|
| `stockRoots` | Defines where an agent's **inventory** is managed | Stock places (warehouses, stockrooms) |
| `assortmentRoots` | Lists an agent's **product catalog** | Every product node with its own entry in the assortment |

- Use `stockRoots` for stock adjustments and inventory tracking
- Read `assortmentRoots` for what has its own entry in the assortment. Assign products from the product side, not through `assortmentRoots`; see [Working with Assortments](../../reference/working-with/assortments.md)

### Clearing stockRoots

To remove all stock roots from an agent, use `PUT` with an empty array:

```bash
# Remove all stock roots from a company
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/stockRoots" \
  -H "Content-Type: application/json" \
  -d '[]'

# Or using PATCH replace
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/stockRoots" \
  -H "Content-Type: application/json" \
  -d '{"replace": []}'
```

This applies to list members of references (e.g., `stockRoots`, `labels`, `categories`). It does not empty `prices`, `customerGroups`, an agent's `users`, a delivery's `items` or the read-only lists (`contactPersons`, `subRelationships`); see [gotcha 22](../../reference/common-gotchas.md#22-clearing-array-properties). Do not clear `assortmentRoots` this way; see [Working with Assortments](../../reference/working-with/assortments.md#do-not-write-assortmentroots).

---

## Stock Places

```bash
# List all stock places
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places"

# Get stock place by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.heads.id=warehouse1"

# Get stock place with children (sub-locations)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.heads.id=warehouse1~with(children)"

# Get stock place entries (current stock levels)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.heads.id=warehouse1/entries"

# Get stock transactions
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.heads.id=warehouse1/transactions"

# Create a stock place (warehouse) - without owner (preferred)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.stockPlaceId": "WH-001"},
    "name": "Main Warehouse"
  }'

# Then add to agent's stockRoots (establishes ownership)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/stockRoots" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.stockPlaceId": "WH-001"}}'

# Alternative: Create with owner shorthand (manipulates stockRoots behind the scenes).
# This gives the company a second stock root. An owner with two stock roots cannot sell or receive:
# its orders are refused with 400 "Could not create order: <name> has several stock roots; a trade needs exactly one."
# For a second place of an owner that trades, make it a child of the first ("parent"), as below.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.stockPlaceId": "WH-002"},
    "name": "Secondary Warehouse",
    "owner": {"identifiers": {"com.heads.id": "ourcompany"}}
  }'

# Create child stock place (zone within warehouse)
# The parent is named by an external identifier of its own, or by its key (identifiers.key).
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.stockPlaceId": "WH-001-A"},
    "name": "Zone A",
    "parent": {"identifiers": {"com.example.stockPlaceId": "WH-001"}}
  }'

# Update stock place
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.stockPlaceId=WH-001" \
  -H "Content-Type: application/json" \
  -d '{"name": "Central Distribution Warehouse"}'
```

> The `parent` of a stock place takes a reference by external identifier (like `com.example.stockPlaceId`) or by key (`identifiers.key`), in a `POST` and in a `PATCH`. The answer prints the `parent` it stored.

---

## Stock Entries (set target stock)

Stock entries are the **target-based** counterpart to stock adjustments. Submit a desired physical quantity at one or more `(product, place)` pairs, and the server reads the current level, computes the delta, and writes a stock-adjustment record under the hood. Use this when you have a known *target* inventory (e.g. a reconciled count or an upstream source-of-truth) rather than a known *movement*. See the [Stock Entries reference](../../reference/stock-entries.md) for the full field list and error matrix.

```bash
# Drive a single (product, place) to a target — owner inferred from the place's stock root
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-entries" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.id": "ENT-001"},
    "timestamp": "2024-03-15T10:30:00Z",
    "entries": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place":   {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "physicalQuantity": 100
      }
    ]
  }]'
# If physical at (SKU-001, WH-001) is 73, the underlying stock-adjustment carries one item with quantity +27.
# If it's already 100, no items are emitted — the submission still succeeds.

# Multi-pair submission — all places must share the same owner
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-entries" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.id": "ENT-002"},
    "timestamp": "2024-03-15T10:31:00Z",
    "entries": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place":   {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "physicalQuantity": 100
      },
      {
        "product": {"identifiers": {"com.example.sku": "SKU-002"}},
        "place":   {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "physicalQuantity": 50
      }
    ]
  }]'

# Duplicate (product, place) entries are NOT deduped — each one becomes a separate adjustment item.
# Each delta is computed against the same pre-submission current physical, not against an intermediate
# post-first-entry state, so the resulting final level is the sum of every delta applied (not "last wins").
# Dedupe client-side: same (product, place) twice yields two adjustment items, not one.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-entries" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.id": "ENT-DUP-001"},
    "timestamp": "2024-03-15T10:32:00Z",
    "entries": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place":   {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "physicalQuantity": 100
      },
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place":   {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "physicalQuantity": 90
      }
    ]
  }]'

# Product-scoped variant — product is implicit (taken from the URL)
# Useful for drift-correction across many places for one SKU. Body `product` values are silently
# dropped — no 400, no diagnostic — so validate URL/body parity client-side if you need to catch
# misrouted clients.
# A unit with a serialNumber is taken only for a product that has serial number registration
# (instanceType and tracking.serialNumberRegistration, see serial-number-tracking.md); PHONE-001 is one.
# For a product without it the request answers 500 "Serial number registration is not enabled for this product."
# and nothing is written.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=PHONE-001/stockEntries" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.id": "ENT-PROD-001"},
    "timestamp": "2024-03-15T10:30:00Z",
    "entries": [
      {
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "physicalQuantity": 100,
        "productInstances": [
          {"quantity": 1, "serialNumber": "IMEI-AAA-111"},
          {"quantity": 1, "serialNumber": "IMEI-AAA-112"}
        ]
      }
    ]
  }]'

# Read back a submission. A plain read holds identifiers, timestamp, owner, stock and the computed
# adjustment items, each with its productInstances; transactionId is read when it is named.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-entries/com.example.id=ENT-001~with(transactionId)"

# The same record is also readable via the stock-adjustments resource by the same identifiers
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/com.example.id=ENT-001"
```

> **Heads up:**
>
> - A `product` reference that matches no product does not fail: the server creates a product with that identifier, named `Unnamed product`, and books the target on it; the answer is `200`. Check the product identifiers before you post.
> - All entries in a submission must resolve to the same owner. Mixing places across owners fails atomically with `"All entries in a stock entry submission must be owned by the same owner. ..."`.
> - **`physicalQuantity` is measured against the quantity that is both at the entry's `place` *and* in the submission's `stock`.** With one stock per place that is the place's level and nothing changes. With several logical stocks at one place, the place's total is the sum over the stocks living there and each stock is addressed by its own submission — two submissions targeting the same place with different `stock` values do **not** correct each other. Units held on open customer orders **count as present**: they have left `availableQuantity` but are still on the shelf, so a store holding 7 with 2 committed on an open order reads 7 and an echo of 7 writes nothing. Units on a committed supplier order do not count. And an omitted `stock` **silently targets the owner's default stock** — no error — so name `stock` explicitly as soon as an owner has more than one. See [What `physicalQuantity` Is Measured Against](../../reference/stock-entries.md#what-physicalquantity-is-measured-against).
> - Two entries that resolve to the same `(product, place)` pair are **not deduped** — each computes its delta against the pre-submission current physical and lands as a separate adjustment item, so the final level is the sum of every delta applied (not "last entry wins"). Dedupe client-side.
> - On the product-scoped endpoint (`/v1/products/<key>/stockEntries`), body `product` values that disagree with the URL are silently dropped — there is no 400 and no diagnostic. Validate URL/body parity client-side if you need to catch misrouted clients.
> - There is **no direction concept here**. A per-entry `direction` is ignored, and the submission's `reason` is recorded for audit without steering the movement — a `Decrease` reason used to raise a level from 4 to 8 simply increases to 8. `physicalQuantity` may also be **negative**: it's a signed absolute level, so `-5` drives the level to −5 (not "decrease by 5") and a later `5` recovers it. Direction only applies to the delta-based `/v1/stock-adjustments`.
> - `availableQuantity` on an entry is accepted for back-compat parity with the legacy `PATCH /v1/stock-places/<key>` nested-array shape but is **informational only** — it does not steer effective stock separately from `physicalQuantity`.
> - Every `/v1/stock-entries` POST emits a stock-adjustment record. Don't double-bookkeep against `/v1/stock-adjustments` or you'll count the same movement twice.
> - **Goods received on an approved delivery, and goods sold with `tryFulfill`, are already on the place.** Approval and fulfillment write the place ledger themselves, so an echo of the shelf count after a goods receipt (8 received, 8 echoed) lands as a submission with `items: []` and changes nothing. Send stock entries for what the shelf shows, not for what a trade just moved — see [Stock Entries → What `physicalQuantity` Is Measured Against](../../reference/stock-entries.md#what-physicalquantity-is-measured-against).

---

## Stock Adjustments

Stock adjustments use an `items[]` array to adjust one or more products in a single transaction. Each item specifies a `product`, `place`, `reason`, and optional `quantity` (defaults to 1).

```bash
# List all stock adjustments
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments"

# List stock adjustment reasons
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons"

# Create stock adjustment reason
# NOTE: Only identifiers, name, active, and direction are supported - no description field.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.reasonId": "DAMAGED"},
    "name": "Damaged Goods",
    "active": true,
    "direction": "Decrease"
  }'

# Create another adjustment reason (increase direction)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.reasonId": "RESTOCK"},
    "name": "Restock",
    "active": true,
    "direction": "Increase"
  }'

# Create stock adjustment (increase) - single item
# Required fields: timestamp, items[] (each with product, place, reason)
# Optional: owner (auto-inferred from place if omitted), items[].quantity (defaults to 1)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.adjustmentId": "ADJ-001"},
    "timestamp": "2024-03-15T10:30:00Z",
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "reason": {"identifiers": {"com.example.reasonId": "RESTOCK"}},
        "quantity": 100
      }
    ]
  }'

# Create stock adjustment (decrease) - reason with direction: "Decrease"
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.adjustmentId": "ADJ-002"},
    "timestamp": "2024-03-15T14:00:00Z",
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "reason": {"identifiers": {"com.example.reasonId": "DAMAGED"}},
        "quantity": 5
      }
    ]
  }'

# Create stock adjustment with multiple items (bulk adjustment)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.adjustmentId": "ADJ-003"},
    "timestamp": "2024-03-16T09:00:00Z",
    "owner": {"identifiers": {"com.heads.id": "ourcompany"}},
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "reason": {"identifiers": {"com.example.reasonId": "RESTOCK"}},
        "quantity": 50
      },
      {
        "product": {"identifiers": {"com.example.sku": "SKU-002"}},
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "reason": {"identifiers": {"com.example.reasonId": "RESTOCK"}},
        "quantity": 25
      }
    ]
  }'

# Create stock adjustment with instance data (serialized/IMEI-tracked product)
# NOTE: `instance` is a single object, NOT an array
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.adjustmentId": "ADJ-004"},
    "timestamp": "2024-03-17T11:00:00Z",
    "items": [
      {
        "product": {"identifiers": {"com.heads.id": "iphone15-128-Black-New"}},
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "reason": {"identifiers": {"com.example.reasonId": "RESTOCK"}},
        "quantity": 1,
        "instance": {"imei": "123456789012345"}
      }
    ]
  }'

# Create a reason without a direction, for the example below.
# (An adjustment that names a reason nobody created still answers 201: the server makes a reason
# with that identifier and no name.)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.reasonId": "COUNT"},
    "name": "Inventory Count",
    "active": true
  }'

# Create stock adjustment with an explicit per-item direction
# Direction precedence: item `direction` > reason `direction` > sign of `quantity`.
# "COUNT" here is a reason created without a direction, so each item decides for itself.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.adjustmentId": "ADJ-005"},
    "timestamp": "2024-03-18T08:00:00Z",
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "reason": {"identifiers": {"com.example.reasonId": "COUNT"}},
        "quantity": 3,
        "direction": "Decrease"
      },
      {
        "product": {"identifiers": {"com.example.sku": "SKU-002"}},
        "place": {"identifiers": {"com.example.stockPlaceId": "WH-001"}},
        "reason": {"identifiers": {"com.example.reasonId": "COUNT"}},
        "quantity": -2
      }
    ]
  }'
# SKU-001 decreases by 3 (explicit direction beats the positive sign);
# SKU-002 decreases by 2 (the negative sign decides, nothing above it did).

# Get stock adjustment items (they are in a plain read of the adjustment; no ~with is needed)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/com.example.adjustmentId=ADJ-001"

# Read back the resolved direction of each item (it is in a plain read of a row; no ~with is needed)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/com.example.adjustmentId=ADJ-005/items"
```

### Stock Adjustments — Time-relative queries

A posted stock adjustment is immutable, and `/after/` and `/before/` read it by time. The time is the adjustment's `timestamp`: for an adjustment posted at once the one the body gives, for a draft the moment it was posted. An adjustment written today with yesterday's `timestamp` is not in `/after/<this morning>`. A delta poll by `/after/` finds every adjustment only if every writer sends the current time; otherwise page through `/v1/stock-adjustments` or keep the keys. See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after) for shared mechanics. A draft ([3.7 Draft Adjustments](./stock-inventory-guide.md#37-draft-adjustments)) has no `timestamp` in a plain read (named in `~just` or `~with` it reads `null`) and is in neither `/after/` nor `/before/`, whatever time is given: read the drafts with `GET /v1/stock-adjustments~where(posted=false)`.

```bash
# Default mode: adjustments whose timestamp is after the given ISO timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/after/2025-02-01T00:00:00.000Z~take(200)"

# Adjustments whose timestamp is before a cutoff, oldest first
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments/before/2025-03-01T00:00:00.000Z~take(200)"
```

> **Default:** `create` — and it is the **only** supported mode. Stock adjustments do not record a separate "last modified" time, so `(modify)` returns a 404. The time it goes by is the adjustment's `timestamp`, which the writer sets, not when the adjustment was written.
>
> **Recommended:** use `/after/` and `/before/` for any time-windowed read of stock adjustments — they are index-backed and the canonical pattern. Use `~where(timestamp...)` only when you need to combine the time filter with a non-time predicate.

> **Stock Adjustment Fields:**
> - `timestamp` (required, except on a draft): The time of the adjustment (ISO 8601)
> - `items[]` (required, except on a [draft](./stock-inventory-guide.md#37-draft-adjustments)): Array of adjustment items, each containing:
>   - `product` (required): Product reference
>   - `place` (required): Stock place reference
>   - `reason` (required): Stock adjustment reason reference — supplies the default direction
>   - `quantity` (optional, defaults to 1): The change, signed or unsigned. The applied magnitude is always `|quantity|`
>   - `direction` (optional): `"Increase"` or `"Decrease"` — per-item override. It is in a plain read of a row; no `~with` is needed. On a row of a draft it can be changed while the row's reason has no direction of its own; on a posted row a change answers `409`
>   - `instance` (optional): Instance data for serialized products
> - `owner` (optional): Auto-inferred from the first item's place if omitted
>
> **Direction precedence** (highest first): the item's `direction` → the reason's `direction` → the sign of `quantity` (positive ⇒ increase, negative ⇒ decrease). A positive quantity with a `Decrease` reason means "decrease by N"; a negative quantity with an `Increase` direction is rejected with `400`. See [Working with Stock → Direction and Sign Rules](../../reference/working-with/stock.md#direction-and-sign-rules).
>
> **Not applicable to `/v1/stock-entries`:** that resource takes an absolute target level and computes the delta itself — a per-entry `direction` is ignored, and the reason's `direction` is audit metadata only.

---

## Stock Resets

Stock reset is a method endpoint (`POST /v1/stock-reset`). A stock reset posts one stock adjustment in the owner's default stock, with a row for each product (or for the one named in `product`) at each place under the owner's stock roots, child places included: a `Decrease` of what is there, an `Increase` of a negative balance, each with the reason `StockReset`. Afterwards every entry of the owner reads `"physicalQuantity": "0"`. Nothing is deleted: the earlier adjustments stay, and the reset's own adjustment is read at `/v1/stock-adjustments`.

> **Current behavior.** `availableQuantity` reads `0` as well only where all the goods were in the default stock and no open order holds units of the product: goods in another stock of the owner stay in that stock, and the default stock ends below zero by them; units on an order that is `Reserved` or `Committed` are not written off, and `availableQuantity` ends below zero by them. It may change.

> **Note:** PATCH is also accepted for this endpoint.

```bash
# Reset all stock for an owner (every product at every place under the owner's stock roots reads physicalQuantity 0 afterwards)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-reset" \
  -H "Content-Type: application/json" \
  -d '{
    "owner": {"identifiers": {"com.heads.id": "ourcompany"}}
  }'

# Reset stock for a specific product only
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-reset" \
  -H "Content-Type: application/json" \
  -d '{
    "owner": {"identifiers": {"com.heads.id": "ourcompany"}},
    "product": {"identifiers": {"com.example.sku": "SKU-001"}}
  }'
```

> **Stock Reset Fields:**
> - `owner` (required): The agent whose stock is to be reset
> - `product` (optional): Limit reset to a specific product; if omitted, all products are reset
>
> Returns `{ "success": true }` on completion.
>
> **Note:** Stock reset does NOT accept `stockPlace` or `quantity` parameters. It operates on all stock places under the owner's stock roots (optionally limited to `product`) and posts adjustment rows, each a `Decrease`, or an `Increase` where the balance was negative, with the reason `StockReset`, that take every `physicalQuantity` to `0`. It deletes no transaction.
>
> **Error responses:**
> - `400` with `"Missing argument: owner"` if owner is not provided
> - `400` with `"Stock owner not found"` if the specified owner does not exist. An agent without stock roots answers `200` and nothing is reset
> - `400` with `"Product not found"` if the specified product does not exist

---

## Stock Counts — Time-relative queries

Stock counts (physical inventory counts — see the [Stock & Inventory Guide](./stock-inventory-guide.md#part-4-stock-counts--physical-inventory) for the full lifecycle) support `/before/` and `/after/` for picking up newly created or recently amended counts.

```bash
# Default mode: counts modified after the given ISO timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/after/2025-02-01T00:00:00.000Z~take(100)"

# Explicit creation-time filter: counts opened after the given timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/after(create)/2025-02-01T00:00:00.000Z~take(100)"
```

> **Default:** `modify` — captures status transitions (`Ongoing`, `Completed`, `Approved`) along with creation. Use `(create)` to enumerate counts by when they were opened. See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after).
>
> **Recommended:** use `/after/` and `/before/` for any time-windowed read of stock counts — they are index-backed and the canonical pattern. A stock count has no `timestamp` member. To combine a time with another predicate, put the predicate after the time path: `/v1/stock-counts/after/<time>~where(status=Approved)`.

---

## Stock Transfers — Time-relative queries

Stock transfers (movements between logical stocks — see the [Stock & Inventory Guide](./stock-inventory-guide.md#part-5-stock-transfers--moving-stock-between-logical-stocks) for the full lifecycle) support `/before/` and `/after/`.

> **Heads up — two rules on create.** `POST /v1/stock-transfers` rejects a transfer whose `receiver` is a different agent from `sender` (`400`, `"details": "Stock transfers between different agents are not supported."`) and a transfer whose `senderStock` and `receiverStock` resolve to the same stock (`400`, `"details": "A stock transfer must be between two different stocks."`). The second also rules out omitting both stocks, since both then default to the agent's default stock — every create needs at least one of `senderStock` / `receiverStock` set to a non-default stock. See [5.1 Creating a Stock Transfer](./stock-inventory-guide.md#51-creating-a-stock-transfer).

```bash
# Default mode: transfers created after the given ISO timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/after/2025-02-01T00:00:00.000Z~take(100)"

# Transfers created before a cutoff, oldest first
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-transfers/before/2025-03-01T00:00:00.000Z~take(100)"
```

> **Default:** `create` — and it is the **only** supported mode. Stock transfers do not record a separate "last modified" time, so `(modify)` returns a 404. The default is what you want for delta syncs. See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after).
>
> **Recommended:** use `/after/` and `/before/` for any time-windowed read of stock transfers — they are index-backed and the canonical pattern. A stock transfer has no `timestamp` member. As on stock counts, another predicate goes after the time path: `/v1/stock-transfers/after/<time>~where(status=Fulfilled)`.
