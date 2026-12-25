# Working with Labels

Labels are lightweight, colored tags you can attach to entities across the API for organization, filtering, and workflow purposes. One label can be applied to many entities, and each entity can have many labels.

**Use cases:**
- Marking orders as "urgent" or "high-value"
- Tagging products as "seasonal" or "clearance"
- Categorizing customers by segment ("VIP", "wholesale")
- Flagging devices for maintenance
- Tracking integration sync state ("pending-sync", "synced-to-erp")

**Scopes.** Labels are read under `labels:read` and written under `labels:write`. Putting a label on an object, and reading the labels of an object, takes the scope of that object beside the label scope: `products:write` for a product, `orders.sales:write` for a trade order. Under the object's scope alone its `labels` reads `[]`.

---

## Table of Contents

1. [Label Fields](#label-fields)
2. [Creating and Managing Labels](#creating-and-managing-labels)
3. [Supported Entity Types](#supported-entity-types)
4. [Assigning Labels to Entities](#assigning-labels-to-entities)
5. [Filtering and Querying by Labels](#filtering-and-querying-by-labels)
6. [Type Restrictions with `applicableOnlyTo`](#type-restrictions-with-applicableonlyto)
7. [Integration Patterns](#integration-patterns)
8. [Tips and Best Practices](#tips-and-best-practices)

---

## Label Fields

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | common identifiers | External identifiers (e.g., `com.example.labelId`) plus `identifiers.key` (database key) |
| `title` | string | Display title of the label |
| `description` | string (optional) | Longer description of the label's purpose |
| `color` | string (optional) | Color value — any CSS-parsable string (e.g., `#FF0000`, `red`) |
| `applicableOnlyTo` | string[] (optional) | Restricts which entity types the label can be applied to. Left out: the label applies to every entity type. **Do not send `[]`** — see [Type Restrictions](#type-restrictions-with-applicableonlyto) |
| `appliedToCount` | number (read-only) | Number of entities currently using this label |
| `requiredProperties` | string[] | Element ids `Type::property` that a subject must hold a value for before the label may be applied; otherwise `400` `Label '<title>' cannot be applied without a value for: <Type::property, …>` |

Every member of a label is in the default body: a plain `GET /v1/labels` answers `applicableOnlyTo`, `appliedToCount` and `requiredProperties` too.

A label has no `owner`: a write that sends one answers `200` and stores nothing. A label whose `applicableOnlyTo` names a type that does not exist is refused with `400` `Type <name> does not exist`. A label whose `requiredProperties` names a property that does not exist is refused with `400` `Property <name> does not exist`.

---

## Creating and Managing Labels

### Create a Label

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.labelId": "urgent"},
    "title": "Urgent",
    "description": "High priority items requiring immediate attention",
    "color": "#FF0000"
  }'
```

### Upsert a Label by External Identifier

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=urgent" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.labelId": "urgent"},
    "title": "Urgent",
    "color": "#FF0000"
  }'
```

### Create a Type-Restricted Label

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.labelId": "order-flagged"},
    "title": "Flagged for Review",
    "color": "#FFA500",
    "applicableOnlyTo": ["TradeOrder"]
  }'
```

### List All Labels

```bash
# Basic list
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/labels"

# With pagination and ordering
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/labels~orderBy(title)~skip(20)~take(20)"
```

The type restrictions (`applicableOnlyTo`) and the applied count (`appliedToCount`) are in the plain list: no `~with(…)` is needed.

### Get a Single Label

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=urgent"
```

### Update a Label

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=urgent" \
  -H "Content-Type: application/json" \
  -d '{"color": "#CC0000", "description": "Updated description"}'
```

### Delete a Label

```bash
# Check usage before deleting: appliedToCount is in the plain read
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=urgent"

# Delete
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=urgent"
```

> Deleting a label removes it from all entities it was applied to.

---

## Supported Entity Types

Labels use the **same pattern** across all entity types — only the base URL changes.

| Resource | Collection endpoint | Labels on entity | Typical use cases |
|----------|-------------------|------------------|-------------------|
| Trade orders | `/v1/trade-orders` | `/v1/trade-orders/{id}/labels` | Priority, fulfillment channel, origin |
| Receipts | `/v1/receipts` | `/v1/receipts/{id}/labels` | Audit flags, return tracking |
| Discount rules | `/v1/discount-rules` | `/v1/discount-rules/{id}/labels` | Campaign, owner team, review state — see [Discount Rules → Labels on a Rule](discount-rules.md#labels-on-a-rule) |
| Shipment orders | `/v1/shipment-orders` | `/v1/shipment-orders/{id}/labels` | Carrier, urgency, warehouse zone |
| People | `/v1/people` | `/v1/people/{id}/labels` | VIP, lead status, customer segment |
| Companies | `/v1/companies` | `/v1/companies/{id}/labels` | Preferred supplier, partner tier |
| Stores | `/v1/stores` | `/v1/stores/{id}/labels` | Region, format, pilot program |
| Users | `/v1/users` | `/v1/users/{id}/labels` | Department, team, role tagging |
| Products | `/v1/products` | `/v1/products/{id}/labels` | Seasonal, clearance, new arrival |
| Product categories | `/v1/product-categories` | `/v1/product-categories/{id}/labels` | Category flags |
| Product families | `/v1/product-families` | `/v1/product-families/{id}/labels` | Family-level flags |
| POS terminals | `/v1/pos-terminals` | `/v1/pos-terminals/{id}/labels` | Lane type, express, self-checkout |
| Devices | `/v1/devices` | `/v1/devices/{id}/labels` | Maintenance needed, firmware group |
| Places | `/v1/places` | `/v1/places/{id}/labels` | Geographic tagging |
| Stock places | `/v1/stock-places` | `/v1/stock-places/{id}/labels` | Warehouse zone, temperature class |
| Countries | `/v1/countries` | `/v1/countries/{id}/labels` | Market region |
| Cities | `/v1/cities` | `/v1/cities/{id}/labels` | Metropolitan area |
| Deliveries | `/v1/deliveries` | `/v1/deliveries/{id}/labels` | Receiving state, carrier |
| Returns | `/v1/returns` | `/v1/returns/{id}/labels` | Claim state, reason group |
| Trade relationships | `/v1/trade-relationships` | `/v1/trade-relationships/{id}/labels` | Supplier tier, review state |
| Manufacturer relationships | `/v1/manufacturer-relationships` | `/v1/manufacturer-relationships/{id}/labels` | Audit state |
| Product groups | `/v1/product-groups` | `/v1/product-groups/{id}/labels` | Group-level flags |
| Product packages | `/v1/product-packages` | `/v1/product-packages/{id}/labels` | Package flags |
| Product sets | `/v1/product-sets` | `/v1/product-sets/{id}/labels` | Bundle flags |

`/v1/me` reads the `labels` of the key's agent; they are read-only there.

> **Note:** On most entities `labels` is not in a plain read: ask with `~with(labels)`. A discount rule and a manufacturer relationship answer `labels` in a plain read too.

---

## Assigning Labels to Entities

All entity types use the same pattern for label operations:

```bash
# Read labels on an entity
GET /v1/{resource}/{entityId}/labels

# Include labels in collection responses
GET /v1/{resource}~with(labels)

# Remove a label (by external ID)
DELETE /v1/{resource}/{entityId}/labels/com.example.labelId=my-label
```

`POST /v1/{resource}/{entityId}/labels` assigns a label that exists, and leaves the labels already on the entity in place. A single label object answers `201`, an array `200`; both answer with the labels assigned, and the entity's `~with(labels)` then shows them with `appliedToCount` counted up. `labels` in a creation payload (`POST /v1/products`, `POST /v1/trade-orders`) assigns them as the entity is created.

```bash
# Assign a label to a product
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/labels" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.labelId": "seasonal"}}'
```

### Reading Labels

```bash
# Get order labels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels"

# Get product labels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/labels"

# Get orders with labels expanded
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~with(labels)~take(50)"
```

### Removing Labels

Single label, by external ID:

```bash
# Remove label from an order
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels/com.example.labelId=urgent"

# Remove label from a product
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/labels/com.example.labelId=seasonal"
```

Several labels at once, with `PATCH` + `remove`:

```bash
# Detach two labels, leave every other label on the order untouched
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels" \
  -H "Content-Type: application/json" \
  -d '{"remove": [
        {"identifiers": {"com.example.labelId": "urgent"}},
        {"identifiers": {"com.example.labelId": "high-value"}}
      ]}'

# A single label can be passed as an object instead of a one-element array
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels" \
  -H "Content-Type: application/json" \
  -d '{"remove": {"identifiers": {"com.example.labelId": "urgent"}}}'

# Equivalent explicit sub-path form
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels/remove" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.labelId": "urgent"}}]'
```

`remove` is **idempotent** — removing a label that is not currently on the entity (wrong identifier, or already removed) returns `200` and changes nothing. Safe to retry, safe to send twice.

See [Array Write Operations](../../reference/resource-patterns.md#array-write-operations) for how `add`, `replace`, and `remove` relate.

### Swapping Labels in One Call

`add` and `remove` can be combined in a single `PATCH` body and are applied together in one transaction — the natural way to move an entity from one state label to another:

```bash
# Mark as synced and drop the pending flag, atomically
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels" \
  -H "Content-Type: application/json" \
  -d '{
        "add":    [{"identifiers": {"com.example.sync": "synced"}}],
        "remove": [{"identifiers": {"com.example.sync": "pending"}}]
      }'
```

> If the same label appears in both `add` and `remove`, it ends up **present** — `add` wins, regardless of key order.
>
> `replace` **cannot** be combined with `add` or `remove`; a body mixing them is rejected with `400` and the labels are left unchanged. Send `replace` on its own.
>
> This is the `PATCH` envelope form. A `POST` to `/v1/{resource}/{id}/labels` only adds ([Assigning Labels to Entities](#assigning-labels-to-entities)).

### Clearing All Labels

Use `PUT` with an empty array or `PATCH` with `replace`:

```bash
# Clear all labels from an order
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels" \
  -H "Content-Type: application/json" \
  -d '[]'

# Or via PATCH replace
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels" \
  -H "Content-Type: application/json" \
  -d '{"replace": []}'
```

---

## Filtering and Querying by Labels

`~where(labels~any(…))` filters on the server: it selects the entities that carry a label which meets the predicate. It works on every entity that takes labels.

```bash
# The orders that carry the label "urgent"
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders~where(labels~any(identifiers/com.example.labelId=urgent))~with(labels)~take(50)"

# The same on products, people and companies
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/products~where(labels~any(identifiers/com.example.labelId=seasonal))~just(name)"
# → [{"@type": "product", "name": "Winter Jacket"}]
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/people~where(labels~any(identifiers/com.example.labelId=urgent))~just(fullName)"
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/companies~where(labels~any(identifiers/com.example.labelId=urgent))~just(name)"

# By any member of the label, here its title
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/products~where(labels~any(title=Seasonal))~just(name)"

# Everything that carries a label at all, and everything that carries none
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(labels~any)~just(name)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(!labels~any)~just(name)"

# Whether one product carries the label: true or false
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/labels~any(identifiers/com.example.labelId=seasonal)"
```

A label nobody carries answers `[]`. Without a `~just(…)` after the filter, each entity in the answer has one member more, named after the predicate (`"labels~any(identifiers/com.example.labelId=seasonal)": true`). `~where(labels~any)` selects what `~where(labels~count>0)` selects. See [`~any`](../../reference/operators.md#any-whether-there-is-an-element).

To read the labels of many entities without filtering, expand them:

```bash
# Get orders with labels expanded
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders~with(labels)~take(50)"

# Get products with labels expanded
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/products~with(labels,prices)~take(50)"

# Get people with labels expanded
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/people~with(labels)~take(50)"

# Get companies with labels expanded
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/companies~with(labels)~take(20)"
```

### Reading Labels on a Single Entity

```bash
# Get labels for a specific order
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels"

# Get labels for a specific product
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/labels"
```

---

## Type Restrictions with `applicableOnlyTo`

Labels can be restricted to specific entity types using `applicableOnlyTo`. When set, the API rejects attempts to assign the label to unsupported types.

### How It Works

- **Set to type names:** Only entities of those types (or subtypes) can receive the label
- **Absent:** The label applies to **every** entity type — a label created without the member reads `["TraitInstance"]`, the root type every entity descends from; naming `TraitInstance` yourself means the same
- **An explicit `[]`:** stored as given, and the label then applies to **nothing**. Do not send an empty list; leave the member out instead
- **Error on mismatch:** `"Label 'X' is not applicable for objects of this type"`

### Type Names

`applicableOnlyTo` takes these type names:

| Entity | Type name |
|--------|-----------|
| Trade orders | `TradeOrder` |
| Shipment orders | `ShipmentOrder` |
| Receipts | `Receipt` |
| Discount rules | `DiscountRule` |
| People | `Person` |
| Companies | `Company` |
| Stores | `Store` |
| Products | `Product` |
| Product families | `ProductFamily` |
| Product categories | `ProductCategory` |
| Users | `User` |
| POS terminals | `PosTerminal` |
| Devices | `Device` |

These are the type names under `/v1/elements/types`, not the `@type` of the resource. A name that is no such type answers `400` `Type <name> does not exist` and no label is made.

> Type checking follows the hierarchy of types — if an instance's type or any ancestor type matches a value in `applicableOnlyTo`, the label is applicable.

### Examples

```bash
# Create a label restricted to orders only
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.labelId": "fulfillment-hold"},
    "title": "Fulfillment Hold",
    "color": "#FF6600",
    "applicableOnlyTo": ["TradeOrder"]
  }'

# This succeeds — trade orders are in the allowed types
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.labelId": "fulfillment-hold"}}'

# This fails — products are not in the allowed types
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/labels" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.labelId": "fulfillment-hold"}}'
# → 400: Label 'Fulfillment Hold' is not applicable for objects of this type
```

### Managing Type Restrictions After Creation

`applicableOnlyTo` is an add/remove array. Add or remove type restrictions individually with `PATCH` and `add` or `remove`:

```bash
# Add a type to an existing label's restrictions: the list then holds the types it held and the new one
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=fulfillment-hold/applicableOnlyTo" \
  -H "Content-Type: application/json" \
  -d '{"add": ["ShipmentOrder"]}'

# Remove a type from restrictions
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=fulfillment-hold/applicableOnlyTo" \
  -H "Content-Type: application/json" \
  -d '{"remove": ["TradeOrder"]}'

# Replace all restrictions
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=fulfillment-hold/applicableOnlyTo" \
  -H "Content-Type: application/json" \
  -d '["TradeOrder", "ShipmentOrder"]'
```

A `POST` to `…/applicableOnlyTo` does not add: with `"ShipmentOrder"` it answers `204` and the list reads `["ShipmentOrder"]` alone; with `["Product"]` it answers `200` and the list reads `["Product"]` alone. A label that was restricted to trade orders is then refused on a trade order (`400` `Label '<title>' is not applicable for objects of this type`). `DELETE /v1/labels/{id}/applicableOnlyTo/TradeOrder` answers `200` with an empty body and the list is unchanged.

`applicableOnlyTo` is a plain `string[]`, so the `remove` operation takes the string values themselves rather than identifier objects:

```bash
# Drop two types in one call, keeping the rest
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=fulfillment-hold/applicableOnlyTo" \
  -H "Content-Type: application/json" \
  -d '{"remove": ["Product", "ProductCategory"]}'
```

> An explicit **empty** `applicableOnlyTo` makes the label applicable to nothing. If `remove` would empty the list, `PUT` the full intended set — or `PUT ["TraitInstance"]` to lift the restriction and apply the label to everything — rather than leaving it empty.

---

## Integration Patterns

### Order Routing

Assign labels based on business rules, then let downstream systems poll for orders with specific labels:

```bash
# Downstream: poll for the orders that carry "high-value"
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders~where(labels~any(identifiers/com.example.labelId=high-value))~with(labels)~take(100)"
```

### Sync Status Tracking

Track integration sync state using labels — assign "pending-sync" on creation, replace with "synced" or "sync-failed":

```bash
# After successful sync — remove pending and add synced in one transaction
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels" \
  -H "Content-Type: application/json" \
  -d '{
        "add":    [{"identifiers": {"com.example.sync": "synced"}}],
        "remove": [{"identifiers": {"com.example.sync": "pending"}}]
      }'

# Or just detach the pending flag
curl -X DELETE -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/labels/com.example.sync=pending"

# The orders whose sync failed
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-orders~where(labels~any(identifiers/com.example.sync=sync-failed))~with(labels)~take(100)"
```

### Data Segmentation for Exports

Label entities for targeted exports, then combine with `~map()` for custom formats:

```bash
# Export the products that carry "export-ready": filter first, then map
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/products~where(labels~any(identifiers/com.example.labelId=export-ready))~with(labels)~map(com.example.product-export)~take(100)"
```

### Webhook-Based Workflows

When configuring sync webhooks with `~with(labels)` expansion, downstream systems receive label data in the payload without re-querying:

```bash
# Webhook configured to push orders with labels
# The webhook source query includes ~with(labels):
#   GET /v1/trade-orders~with(labels,items)~where(...)
# Downstream receives labels in each order payload
```

---

## Tips and Best Practices

1. **Namespace your identifiers** — Use reverse-domain notation (`com.example.<name>`) for stable cross-system references. Avoid generic keys that might collide.

2. **Establish a color system** — Pick consistent colors across your label set: red = urgent/blocked, green = approved/synced, yellow = pending/review, blue = informational.

3. **Use `applicableOnlyTo` in multi-team environments** — Prevent accidental cross-entity labeling by restricting labels to their intended entity types.

4. **Check `appliedToCount` before deleting** — Understand the blast radius before removing a label:
   ```bash
   GET /v1/labels/com.example.labelId=old-label
   ```

5. **Labels are lightweight** — Prefer many specific labels over few overloaded generic ones. "sync-pending" + "sync-complete" + "sync-failed" is better than a single "sync-status" label.

6. **Single-label-per-state pattern** — For state tracking, drop the old state label as you add the new one. A single `PATCH` with both `add` and `remove` does this in one transaction, so the entity is never observed with two state labels or none (see [Swapping Labels in One Call](#swapping-labels-in-one-call)).

7. **Prefer `remove` over `replace` for partial detach** — `replace` sets the whole array, so it silently drops any label added by another system between your read and your write. `remove` only touches the labels you name, and is idempotent if they are already gone.

8. **Ask for labels** — on most entities they are not in a plain `GET`; `~with(labels)` returns them everywhere.

---

<a id="see-also"></a>
## Related

- [Product label examples](products.md#labels) — Creating and assigning labels to products
- [Order label examples](../../reference/working-with/orders.md#labels) — Labeling trade orders
- [Discount rule label examples](discount-rules.md#labels-on-a-rule) — Labeling discount rules
- [Customer/supplier label examples](../../reference/working-with/customers.md#labels) — Labeling people and companies
- [Resource patterns](../../reference/resource-patterns.md) — Label add/remove semantics on all resources
