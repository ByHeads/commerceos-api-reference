# Working with Products

This guide is the definitive playbook for catalog management in CommerceOS. It covers the product domain end-to-end: creating and managing products, variants, categories, GTIN/PLU codes, assortment contexts, product families and groups, stock levels, and integration patterns.

---

## Table of Contents

1. [Overview](#overview)
2. [Glossary](#glossary)
3. [Scopes](#scopes)
4. [Product Lifecycle and States](#product-lifecycle-and-states)
5. [Field Reference](#field-reference)
6. [Product Node Hierarchy](#product-node-hierarchy)
7. [Creating Products](#creating-products)
8. [GTIN and PLU Codes](#gtin-and-plu-codes)
9. [Product Variants and Instance Types](#product-variants-and-instance-types)
10. [Categories](#categories)
11. [Assortment Contexts](#assortment-contexts)
12. [Product Families and Groups](#product-families-and-groups)
13. [Stock Levels](#stock-levels)
14. [Display and Marketing Fields](#display-and-marketing-fields)
15. [Labels and Images](#labels-and-images)
16. [Option Groups](#option-groups)
17. [Publishing to a Sales Channel](#publishing-to-a-sales-channel)
18. [Cross-References](#cross-references)
19. [Notes and Picking Instructions](#notes-and-picking-instructions)
20. [Copy Templates](#copy-templates)
21. [Age Restrictions](#age-restrictions)
22. [Dangerous Goods](#dangerous-goods)
23. [Endpoint Matrix](#endpoint-matrix)
24. [Finder and Indexing Patterns](#finder-and-indexing-patterns)
25. [Error Handling and Validation](#error-handling-and-validation)
26. [Integration Playbook: Catalog Sync](#integration-playbook-catalog-sync)
27. [Case Study: Full Product Lifecycle](#case-study-full-product-lifecycle)
28. [Business Rules and Pitfalls](#business-rules-and-pitfalls)
29. [Related Guides](#related-guides)

---

## Overview

Products are the core of your catalog in CommerceOS. Every item you sell, track, or report on starts as a product. Products exist within a hierarchical structure that enables flexible organization, variant management, and multi-tenant article numbering.

**Key Characteristics:**
- Products have a `status` lifecycle: `Active`, `Inactive`, or `Pending`
- Products support multiple barcodes (GTIN) and PLU codes
- Assortment contexts allow different article numbers per owner (multi-tenant support)
- A product's VAT class is its own or the nearest ancestor group's (`vatClass`)
- Instance types enable tracking of serialized goods (devices, plans, accessories)

**Domain Relationships:**
```
Products  ↔  Prices (which sellers can sell at what price)
    ↔  VAT classes (`vatClass`, inherited from product groups)
    ↔  Stock (inventory levels at stock places)
    ↔  Orders (products appear as order items)
    ↔  Receipts (proof of sale, downstream from orders)
    ↔  Categories (organizational structure)
    ↔  Assortment Contexts (multi-tenant article numbers)
```

---

## Glossary

| Term | Description |
|------|-------------|
| **Product** | A sellable item in your catalog with status, pricing, and inventory |
| **Product Node** | Base type for all catalog items (products, families, groups, sets) |
| **Product Family** | A container for variant products (e.g., "iPhone 16" family with size/color variants) |
| **Product Group** | Hierarchical container for organizing products and families (e.g., "Electronics") |
| **Category** | Organizational structure for browsing products |
| **GTIN** | Global Trade Item Number - barcode for POS scanning |
| **PLU** | Price Look-Up code - commonly used for produce and bulk items |
| **Assortment Context** | Per-owner settings including article number and supplier |
| **Instance Type** | Classification that determines tracking behavior (e.g., "MobileDevice" enables IMEI tracking) |
| **Instance Properties** | The product's values for the properties of its instance types (e.g. `storage` of a `MobileDevice`). A variant's size and color are `attributes` |
| **VAT Class** | Country-neutral classification (Food, Books, Standard rate) that the VAT rules of each area key on; set on the product or inherited from its group |
| **Stock Level** | Quantity of product at a specific location |

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| The catalog: `/v1/products`, `/v1/product-nodes`, `/v1/product-families`, `/v1/product-groups`, `/v1/product-group-nodes`, `/v1/product-categories` | `products:read`, `products:write` | `products:write` |
| `/v1/gs1-series`, `/v1/age-restrictions`, `/v1/age-restriction-overrides`, `/v1/product-copy-templates`, `/v1/vat-classes`, `/v1/vat-areas` | `products:read`, `products:write` | `products:write` |
| `/v1/elements` (a property of products) | `elements` | `elements` |
| `/v1/labels` | `labels:read`, `labels:write` | `labels:write` |
| The images and files of a product | `media:read` beside the product scope | `media:write` beside the product scope |
| `/v1/prices` | `prices:read`, `prices:write` | `prices:write` |

A write under `products:read` alone answers `200` and stores nothing ([gotcha 41](../common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)).

A member of a product that points into another area takes that area's scope as well: an option's `currency` reads with `geo:read`, a group's `receiptReturnDefaultReason` with `retail:read`, the `owner` of a copy template with a scope that reads companies. The sections below name each where it applies.

The stock adjustments and orders that the examples of this page name take the scopes of their own pages: [Stock → Scopes](stock.md#scopes), [Orders → Scopes](orders.md#scopes). The names of all scopes are in [Credentials → Scope names](../credentials.md#scope-names).

---

## Product Lifecycle and States

Products move through three states:

| Status | Description | Visibility |
|--------|-------------|------------|
| `Pending` | Draft state, not yet published | Hidden from POS/webshop |
| `Active` | Available for sale | Visible and sellable |
| `Inactive` | Discontinued or out of season | Hidden, preserved for history |

> **Note:** New products default to **Active** unless `status` is explicitly set to `Pending` or `Inactive` in the create payload.

### State Transitions

```
[New Product] → Active (default)
                   ↓
               Inactive
                   ↓
               Pending ← (can transition to any state)
```

Products can transition between any states, but new products start as `Active` by default:

```bash
# Query by status
GET /v1/products~where(status=Active)~take(50)

# Update status
PATCH /v1/products/com.example.sku=PROD-001
{"status": "Inactive"}

# Bulk query: pending products awaiting review
GET /v1/products~where(status=Pending)~orderBy(name)~take(100)
```

---

## Field Reference

### Essential Fields (Always Returned)

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | object | System keys and external IDs (namespaced) |
| `identifiers.key` | string | Internal 32-char hex UUID (read-only) |
| `name` | string | Product display name |
| `gtin` | string[] | Barcode numbers |
| `status` | string | `Active`, `Inactive`, or `Pending` |
| `@type` | string | Always `"product"` |

### Optional Fields (Require `~with` to Include)

| Field | Type | Description |
|-------|------|-------------|
| `promotionTitle` | localized | Customer-facing title |
| `promotionBanner` | localized | Brief one-sentence description |
| `promotionDescription` | localized | Full marketing description |
| `receiptText` | localized | Text printed on receipts |
| `signText` | localized | Text for signage/displays |
| `keywords` | string | Search keywords. Stored as its words in alphabetical order: `"samsung galaxy s24"` reads back `"galaxy s24 samsung"` |
| `plu` | string[] | Price look-up codes |
| `hidden` | boolean | Visibility flag. The till refuses a hidden product |
| `hiddenInPos` | boolean | On products and families: the till refuses the product while it is set. Not in the default response; ask with `~with(hiddenInPos)`. See [What Makes a Product Show Up and Sell](assortments.md#what-makes-a-product-show-up-and-sell) |
| `instanceType` | string | The first of the product's instance types, by name (e.g., "MobileDevice"). Writing another type than the one read replaces every type the product has — see [Instance Types](#instance-types) |
| `instanceTypes` | string[] | The instance types of the product, by type name, in order of name. A product takes its group's types when it is made in the group. Written, the list replaces the product's types; a product has at least one. `~with(instanceTypes)` |
| `instanceProperties` | object | The values of the properties of the product's instance types. Read keyed by the plain property name (`armed`), written with qualified keys (`SecurityTagged::armed`). `~with(instanceProperties)` |
| `vatClass` | reference | The product's VAT class, own or inherited. Not in the default read: `~with(vatClass)`. `null` clears the product's own class — see [Assigning VAT to products](vat.md#assigning-vat-to-products) |
| `vatRates` | array (read-only) | Treatment and rate per VAT area for the class in effect. `~with(vatRates)` |
| `maxDiscountPercentage` | decimal | Cap on automatic discounts for this node, inherited by the nodes under it — see [Maximum Discount Percentage](#maximum-discount-percentage-maxdiscountpercentage) |
| `parentGroup` | reference | Parent product group |
| `assortmentContexts` | array | Per-owner settings: the owner's article number, primary supplier, discontinued flag, `receiptPaper` and `primaryManufacturer`; see [Assortments](assortments.md) |
| `assortmentOwners` | array | The owners this product has been assigned to; see [Assortments](assortments.md) |
| `prices` | array | Associated price definitions |
| `stockLevels` | array | Inventory at locations |
| `stockEntries` | array | Target-based stock-update submissions for this product (see [Stock Entries](../stock-entries.md)). Listing this sub-collection returns submissions whose underlying stock-adjustment touched this product. Posting to it accepts the same body as `/v1/stock-entries`, but `product` on each entry is implicit (taken from the URL — body `product` values are ignored). |
| `categories` | array | Category assignments |
| `labels` | array | Custom tags |
| `images` | array | Product images, by URL or with content stored in CommerceOS — see [Images](#images) |
| `files` | array | Documents attached to the product, such as datasheets; content stored in CommerceOS — see [Files](#files) |
| `attributes` | object | The product's values for the tenant-defined attributes of products, by qualified name (`Product::xSeason`) — see [Tenant-Defined Attributes](#tenant-defined-attributes) |
| `autoGtin` | boolean | Whether the product gets a GTIN from the buyer's own GS1 series when an order for it is approved; read, the setting in effect (own or inherited). A variant that a family makes with `ensureVariants` gets its code when it is made, under a key whose `node` is the company that owns the GTIN-13 series and with `autoGtin` in effect for it — see [Getting a GTIN from your own series](#getting-a-gtin-from-your-own-series) |
| `createdAt`, `createdBy` | datetime, reference | Declared on every product node. Both read `null` on a product, a family, a group, a category and a package: the API records no creation stamp for product nodes, so they cannot be used to find new products |
| `notesForPicking` | string | Warehouse picking notes |
| `pickingInstructions` | string | On products and families: "Instructions for picking this product, the picking instructions the back office shows: read, the text in effect (its own, else its family's); written, the node's own text, cleared with null". Stored apart from `notesForPicking` — see [Notes and Picking Instructions](#notes-and-picking-instructions) |
| `globalNotes` | string | On every product node: "Free-text notes on this product node, the global notes of the back office" |
| `warning` | string | "A warning message associated with this product." Not in a plain `GET`. A product without one reads `"warning": null` where the member is named (`~with(warning)`, `~just(warning)`, `…/warning`) and has no `warning` in `~withAll`, under `products:read` as under `products:write`. `null` clears it |
| `optionGroups` | array | The choices offered when the product is sold, such as the side and the drink of a meal. Written as a whole list — see [Option Groups](#option-groups) |
| `xrefs` | object | Six lists of related product nodes: `compatibles`, `alternatives`, `upsales`, `accessories`, `spareParts`, `replacements` — see [Cross-References](#cross-references) |
| `imageRelations` | array | The rank and the sales channels of each of the product's images — see [Images: Rank and Sales Channels](#images-rank-and-sales-channels) |
| `salesChannelRelations` | array | On products and families: the sales channels the node is assigned to, each with its `publishingStatus` — see [Publishing to a Sales Channel](#publishing-to-a-sales-channel) |
| `vatClassSource` | reference (read-only) | The group, family or product whose own VAT class is the one in effect here; `null` when no class applies — see [Where the VAT class comes from](vat.md#where-the-class-comes-from-vatclasssource) |
| `vatClassInferred` | boolean (read-only) | Whether the VAT class in effect was inferred from a bare percentage instead of being named |
| `netVolume`, `volumeUnit` | decimal, string | The net volume of one unit, the content marked on the container, and its unit (litres when unset) — see [Dangerous Goods](dangerous-goods.md#net-content-of-a-product) |
| `netMass`, `massUnit` | decimal, string | The same for goods measured by mass (kilograms when unset) |
| `fireCategory` | string | On products and families: the fire-permit category the article counts in when its dangerous good does not decide it — see [Dangerous Goods](dangerous-goods.md#fire-category) |
| `dangerousGood` | reference | The dangerous good the product is classified as — see [Dangerous Goods](dangerous-goods.md) |
| `stockCountShortageTolerancePercentage`, `stockCountOverageTolerancePercentage`, `stockCountShortageToleranceQuantity`, `stockCountOverageToleranceQuantity`, `stockCountShortageToleranceValue`, `stockCountOverageToleranceValue`, `stockCountHitMissTolerancePercentage`, `stockCountHitMissToleranceQuantity` | decimal | How far a stock count line of the product may be off. Read, the value in effect (own, else the nearest ancestor's); written, the node's own — see [Stock count tolerances](#stock-count-tolerances) |

### Read-Only Computed Fields

| Field | Description |
|-------|-------------|
| `identifiers.key` | System-generated UUID |

---

## Product Node Hierarchy

Products exist within a hierarchical type system:

```
Product Node (base type)
  ├── Product (sellable items)
  ├── Product Family (variant containers)
  ├── Product Group (hierarchical organizers)
  ├── Product Set (bundles)
  └── Product Category (browsing structure)
```

All product nodes share common members:
- `identifiers`, `name`
- `gtin`, `plu`
- `promotionTitle`, `promotionBanner`, `promotionDescription`
- `hidden`, `labels`, `images`, `categories`
- `assortmentContexts`, `assortmentOwners`
- `createdBy`, `createdAt`
- `notesForPicking`, `globalNotes`
- `xrefs`, `imageRelations`

`maxDiscountPercentage` and `autoGtin` are not among them: they are members of a product group node (a product group, a product family and a product) only. On a product package, a product set or a product category a write of either answers `200` or `201` and stores nothing, and `~with(…)` prints `null` for it, as for any name that is no member.

### Product Group Nodes

A product group node is anything that can be placed in the group tree: a product group, a product family or a product. `/v1/product-group-nodes` lists the three kinds together, each with its own `@type`, and reads one of them by any of its identifiers. A product set and a product category are not among them: their identifiers answer `200` `null` here and are found at `/v1/product-nodes`. The collection answers under `products:read` and is written under `products:write`; a `PATCH` under `products:read` alone answers `200` and changes nothing. Beside the members of every product node, a product group node has these:

| Field | Type | Description |
|-------|------|-------------|
| `parentGroup` | reference | "The parent group or family of this node" |
| `members` | array | "The members of this product group node": the nodes that have it as `parentGroup` |
| `instanceTypes`, `instanceType` | array of strings, string | The classes the product's instances belong to, and the first of them — see [Instance Types](#instance-types) |
| `unit` | string | "The unit of measurement for this product group node" |
| `hsCode`, `cnCode`, `taricCode` | reference | The 6-digit HS code, the 8-digit CN code and the 10-digit TARIC code |
| `vatClass` | reference | "The VAT class of this group, family or product: read, the class in effect (its own, else the nearest ancestor's); written, the node's own class, cleared with null" |
| `vatClassSource` | reference (read-only) | "The group, family or product whose own VAT class is the one in effect here: this node or its nearest ancestor with a class; null when no class applies" |
| `vatClassInferred` | boolean (read-only) | "Whether the VAT class in effect was inferred from a percentage written to defaultVatCode" |
| `ageRestriction` | reference | "Age restriction for this node" |
| `maxDiscountPercentage` | decimal | See [Maximum Discount Percentage](#maximum-discount-percentage-maxdiscountpercentage) |
| `stockCountShortageTolerancePercentage` and the seven other `stockCount…Tolerance…` members | decimal | How far a stock count line of the product may be off; read, the value in effect (own or inherited) |
| `autoGtin` | boolean | See [Getting a GTIN from your own series](#getting-a-gtin-from-your-own-series) |
| `tracking` | object | "Properties related to product tracking (serial number and batch)" |

A plain `GET` shows `identifiers` and `name`, and for a product `gtin` and `status`; the members of the table are read with `~with(…)`, `~just(…)` or `~withAll`.

```bash
GET /v1/product-group-nodes~just(identifiers,name)
# -> [{"@type": "product group", "identifiers": {…, "com.example.groupId": "SUMMER-2024"}, "name": "Summer Collection 2024"},
#     {"@type": "product family", "identifiers": {…, "com.example.familyId": "TSHIRT"}, "name": "T-Shirt"},
#     {"@type": "product", "identifiers": {…, "com.example.sku": "PROD-001"}, "name": "Widget"}]

PATCH /v1/product-group-nodes/com.example.sku=PROD-001
{"parentGroup": {"identifiers": {"com.example.groupId": "SUMMER-2024"}}}
# -> 200 {"@type": "product", "identifiers": {…, "com.example.sku": "PROD-001"}, "name": "Widget", "gtin": [], "status": "Active", "parentGroup": {"@type": "product group", "identifiers": {…, "com.example.groupId": "SUMMER-2024"}, "name": "Summer Collection 2024"}}

GET /v1/product-group-nodes/com.example.sku=PROD-001~just(name,parentGroup)
# -> {"@type": "product", "name": "Widget", "parentGroup": {"@type": "product group", "identifiers": {…, "com.example.groupId": "SUMMER-2024"}, "name": "Summer Collection 2024"}}
```

Make a group, a family and a product at its own collection. A `POST` to `/v1/product-group-nodes` answers `201` with an element of `@type` `product group node`, which is none of the three. A `DELETE` here removes nothing: it answers `{"deletedCount": 1, "info": "Deleted 1 items"}` for a group or a family and `{"deletedCount": 0, "info": "Nothing happened"}` for a product, and a `GET` reads the node as before.

---

## Creating Products

### Basic Product

```bash
POST /v1/products
{
  "identifiers": {"com.example.sku": "PROD-001"},
  "name": "Basic T-Shirt",
  "status": "Active"
}
```

### Product with GTIN, PLU, and VAT

```bash
POST /v1/products
{
  "identifiers": {"com.example.sku": "PROD-002"},
  "name": "Premium Headphones",
  "gtin": ["7312345678909", "7312345678916"],
  "plu": ["1234"],
  "status": "Active",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

### Product with Marketing Content

```bash
POST /v1/products
{
  "identifiers": {"com.example.sku": "PROD-003"},
  "name": "Organic Coffee",
  "status": "Active",
  "promotionTitle": {"en-US": "Premium Organic Coffee", "sv-SE": "Ekologiskt Premiumkaffe"},
  "promotionDescription": {"en-US": "Ethically sourced, medium roast..."},
  "receiptText": {"en-US": "Coffee Organic"},
  "keywords": "organic fair-trade arabica medium-roast"
}
```

### Product with Instance Type (for Serialized Tracking)

```bash
POST /v1/products
{
  "identifiers": {"com.example.sku": "PHONE-001"},
  "name": "Smartphone Pro Max",
  "status": "Active",
  "instanceType": "MobileDevice",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

### Using PUT for Upsert

```bash
# Creates if not exists, updates if exists
PUT /v1/products/com.example.sku=PROD-001
{
  "name": "Updated Product Name",
  "status": "Active"
}
```

> **Important:** Use namespaced identifiers (e.g., `com.example.sku`) for all external IDs. A bare key is not always refused: `sku`, `gtin`, `name` and `key` answer `400`; `id`, `url` and `code` answer `200`, the identifier is dropped, and each repeat makes one more product with no identifier.

---

## GTIN and PLU Codes

### GTIN (Global Trade Item Numbers)

GTIN codes are barcodes used for scanning at POS. Products support multiple GTINs:

```bash
# Create product with multiple GTINs
POST /v1/products
{
  "identifiers": {"com.example.sku": "PROD-004"},
  "name": "Product Bundle",
  "gtin": ["7312345678923", "7312345678930", "7312345678947"]
}

# Add GTIN to existing product
PATCH /v1/products/com.example.sku=PROD-004
{
  "gtin": ["7312345678923", "7312345678930", "7312345678947", "7312345678954"]
}
```

### GTIN Lookup Patterns

```bash
# Find product by GTIN (use ~where, NOT direct indexer)
GET /v1/products~where(gtin~any(=7312345678909))~first

# Access first GTIN of a product
GET /v1/products/com.example.sku=PROD-004/gtin/0

# Access last GTIN
GET /v1/products/com.example.sku=PROD-004/gtin/-1

# Count GTINs
GET /v1/products/com.example.sku=PROD-004/gtin/count
```

`gtin` is a list. `gtin=7312345678909`, in a `~where` or as a query parameter, compares the whole list: it matches only a product whose one GTIN is that code, and a product with a unit code and a pack code is found by neither. `gtin~any(=7312345678909)` asks whether one element of the list is the code ([`~any`](../operators.md#any-whether-there-is-an-element)), and the product matches however many GTINs it has. The lookup answers `200` `null` when no product has the code. Write the code without quotes, and inside the parentheses: `~where(gtin~any=7312345678909)` answers `[]`. `plu` is a list too and is looked up the same way, with `plu~any(=4011)`.

Without a projection after it, the product in the answer carries one member more, named after the predicate. For a product `com.example.sku=PHONE` with the GTINs `7312345000021` and `7312345000038`:

```bash
GET /v1/products~where(gtin~any(=7312345000038))~first
```

```json
{
  "@type": "product",
  "identifiers": {"@type": "common identifiers", "key": "…", "com.example.sku": "PHONE"},
  "name": "Phone",
  "gtin": ["7312345000021", "7312345000038"],
  "status": "Active",
  "gtin~any(=7312345000038)": true
}
```

`~just(…)` after the lookup leaves the extra member out:

```bash
GET /v1/products~where(gtin~any(=7312345000038))~first~just(name,gtin)
```

```json
{"@type": "product", "name": "Phone", "gtin": ["7312345000021", "7312345000038"]}
```

The PLU lookup carries `"plu~any(=4011)": true` the same way, and prints `plu` only when a `~just(…)` or `~with(plu)` asks for it.

Do not write the lookup as `~where(gtin~where(=7312345000038))~first`: it finds the same product, but its answer prints the product's `gtin` cut down to the matching code (`"gtin": ["7312345000038"]`), which is not the list the product has.

### PLU (Price Look-Up Codes)

PLU codes are commonly used for produce and bulk items:

```bash
# Create product with PLU
POST /v1/products
{
  "identifiers": {"com.example.sku": "PRODUCE-001"},
  "name": "Organic Bananas",
  "plu": ["4011"],
  "status": "Active"
}

# Find product by PLU
GET /v1/products~where(plu~any(=4011))~first

# Get product with PLU expanded
GET /v1/products/com.example.sku=PRODUCE-001~with(plu)
```

> **Note:** GTIN is essential (returned by default), but PLU requires `~with(plu)` to include.

### Getting a GTIN from your own series

A tenant that owns a GS1 company prefix registers it as a GS1 series (`/v1/gs1-series`, `codeType` `GTIN13`). A product can then be given a code from that series automatically, the first time an order for it is approved, instead of being created with one. A variant that a family makes with [`ensureVariants`](#creating-variant-products) gets its code at once, when it is made, if `autoGtin` is in effect for it and the assortment owner of the key's `node` owns the series. The assortment owner of a node is the node itself when it uses its own assortment, else the owner it follows (see [Assortments → How a Store Finds Its Assortment](assortments.md#how-a-store-finds-its-assortment)): a key on a store that follows the company that owns the series acts as that company. A key without a `node`, and a key on a store or a company that uses its own assortment and owns no series, make the variant without a GTIN. Codes can also be taken on request: see [Codes on request](#codes-on-request). The switch is `autoGtin`, a member of every product group node (a product group, a product family and a product):

> Whether this product, or the products in this group or family, get a GTIN from the buyer's own GS1 series when an order for them is approved: read, the setting in effect (its own, else the nearest ancestor's; null when neither has one); written, the node's own setting, cleared with null.

```bash
# Switch it on for a whole family; the products under it inherit the setting
PATCH /v1/product-families/com.example.familyId=TSHIRT-FAMILY
{"autoGtin": true}

# Read the setting in effect on a product under it. Not in the default read
GET /v1/products/com.example.sku=TSHIRT-M-BLUE~with(autoGtin)
# -> "autoGtin": true          (inherited from the family)

# Opt one product out, and back in to the inherited setting
PATCH /v1/products/com.example.sku=TSHIRT-M-BLUE
{"autoGtin": false}
PATCH /v1/products/com.example.sku=TSHIRT-M-BLUE
{"autoGtin": null}

# What the series will issue next, without advancing it
GET /v1/gs1-series~with(nextCode)
```

What happens at approval: `tryApprove` (and `tryFulfill` on a `New`, `Reserved` or `Unreserved` order) takes the next codes from the GTIN-13 series of the buyer's assortment owner and adds one to `gtin` on each flagged product on the rows being approved. A product that already carries a code from the series is skipped, and so is a cancelled row. When the series cannot cover the demand the approval is refused with `400` saying how many numbers the series is short, and nothing is approved. `nextCode` on the series likewise skips codes a product already carries. The approval side is described under [Approve Order](orders.md#approve-order-tryapprove).

The member is not in the default product body: ask with `~with(autoGtin)` or `/autoGtin`. The answer of a `PATCH` that writes it carries it.

### Codes on request

Two calls hand out codes without an order, both under `products:write`. Under `products:read` both answer `200` and issue nothing: `null`, or the unchanged series for a `PATCH` of the series with `actions`.

**`/v1/gs1-series/issue`** takes the next codes of an owner's series and answers them. The codes are taken, so the series' `offset` moves on, and they are attached to nothing: the caller puts them where they belong.

| Member | Type | Description |
|---|---|---|
| `owner` | reference | The owner of the series to issue from. Left out, the assortment owner of the key's `node`: the node itself when it uses its own assortment, else the owner it follows. A key on a store that follows its company takes the company's codes; a key on a store that uses its own assortment issues from the store's own series. An `owner` that the body names is taken as it is |
| `codeType` | string | `GTIN12`, `GTIN13`, `GLN` or `SSCC`; `GTIN13` when omitted |
| `count` | number | How many codes to issue, 1 to 1000; 1 when omitted |

```bash
# Two codes from the GTIN-13 series of the assortment owner of the key's node
PATCH /v1/gs1-series/issue
{"count": 2}
# -> 200
# {"@type": "gs1 series issue results", "codes": ["7350014000019", "7350014000026"]}

# Codes of another owner's series
PATCH /v1/gs1-series/issue
{"owner": {"identifiers": {"com.example.companyId": "COMPANY-A"}}, "count": 5}
# -> 400 "The owner's series are 3 codes short of 5."
```

`POST` works as `PATCH` does. Refusals, all `400` with the text under `details`:

| Request | `details` |
|---|---|
| An owner that does not exist or that the key cannot read, or no `owner` under a key that is bound to no organization | `Owner not found.` |
| A `count` outside 1 to 1000 | `'count' must be a whole number from 1 to 1000.` |
| The owner's series of that type hold fewer codes than asked for, or the owner has no such series | `The owner's series are <n> codes short of <count>.` (`1 code short` when one is missing) |
| A `codeType` that is none of the four | `Unsupported GS1 code type: '<name>'.` |

**`actions.issueTo` on a series** gives the next GTIN of that series to each node it is handed that has none: a product, a product family or a product package.

| Member | Type | Description |
|---|---|---|
| `products` | array | "The products, product families and packages that get a GTIN each. Must be non-empty" |
| `skipExisting` | boolean | "Whether a product that has a GTIN is left out; true when omitted" |

```bash
# PEN and INK have no GTIN, NIB has one
PATCH /v1/gs1-series/com.example.seriesId=main-gtin13
{"actions": {"issueTo": {"products": [
  {"identifiers": {"com.example.sku": "PEN"}},
  {"identifiers": {"com.example.sku": "INK"}},
  {"identifiers": {"com.example.sku": "NIB"}}
]}}}
# -> 200, the series
# {"@type": "gs1 series", …, "offset": 4, "remaining": 2, "exhausted": false, "nextCode": "7350014000057", "actions": {"@type": "gs1 series actions"}}

GET /v1/products/com.example.sku=PEN~just(gtin)     # -> {"@type": "product", "gtin": ["7350014000033"]}
GET /v1/products/com.example.sku=INK~just(gtin)     # -> {"@type": "product", "gtin": ["7350014000040"]}
GET /v1/products/com.example.sku=NIB~just(gtin)     # -> {"@type": "product", "gtin": ["7350099000010"]}   (kept the one it had)

# The same call at the action's own address; skipExisting false gives NIB a second GTIN
POST /v1/gs1-series/com.example.seriesId=main-gtin13/actions/issueTo
{"products": [{"identifiers": {"com.example.sku": "NIB"}}], "skipExisting": false}
# -> 200 null
GET /v1/products/com.example.sku=NIB~just(gtin)     # -> {"@type": "product", "gtin": ["7350014000057", "7350099000010"]}
```

- A node that has a GTIN is skipped unless `skipExisting` is `false`; a node named twice gets one code; a repeated call issues nothing
- A `PATCH` of the series answers the series; a `POST` at the action's address answers `null`, so read the products to see the codes. `actions` is not in a `GET` of the series

| Request | Answer |
|---|---|
| An empty `products` | `400` `issueTo requires at least one product.` |
| An entry that names no existing product node | `400` `Each product must reference exactly one existing product node.` |
| A group or a category among `products` | `400` `A GTIN is issued to a product, a product family or a package: '<name>' is none of these.` |
| A series that is not a GTIN series | `400` `Only a GTIN series can issue product GTINs.` |
| More nodes than the series has codes left | `409` `The series has only <n> numbers left.` Nothing is issued |
| A series whose owner is not the assortment owner of the key's `node` | `409` `This GS1 series belongs to another organization.` The organization compared is the assortment owner of the key's `node`: a key on the company that owns the series, or on a store or a company that follows it, answers `200`; a key on a store or a company that uses its own assortment answers this `409`. A key without a `node` is not refused |
| A series that does not exist | `404` |

---

## Product Variants and Instance Types

### Instance Types

An instance type categorizes how products behave, especially for serialized tracking. A product group, a product family and a product each have a list of them, `instanceTypes`, by type name; `instanceType` is the first of the list. A product created through the API without one still gets the platform's default instance type, `PhysicalObject`, so no product is type-less: `productInstances` on a stock adjustment or an order line work for it as for any other product.

| Member | On | Description |
|---|---|---|
| `instanceTypes` | group, family, product | The node's instance types, in order of name: "the node's own, or those of the nearest group above that has any. A product takes its group's when it is placed in the group. Writing the list replaces the node's own." |
| `instanceType` | group, family, product | "The first of instanceTypes. Writing another class than the one read replaces every class the node has." |
| `instanceProperties` | product | The values of the properties of every instance type the product has. Read keyed by the plain property name, written with qualified keys (`Type::property`) |

Neither `instanceTypes` nor `instanceProperties` is in the default body: ask with `~with(…)` or `~just(…)`.

```bash
# A group whose products are security tagged
POST /v1/product-groups
[{"identifiers": {"com.example.groupId": "ALARMED"}, "name": "Alarmed goods",
  "instanceTypes": ["SecurityTagged", "PhysicalObject"]}]

GET /v1/product-groups/com.example.groupId=ALARMED~just(instanceTypes,instanceType)
# -> {"@type": "product group", "instanceTypes": ["PhysicalObject", "SecurityTagged"], "instanceType": "PhysicalObject"}

# A product made in the group takes the group's types and reads the properties of both
POST /v1/products
[{"identifiers": {"com.example.sku": "JACKET-M"}, "name": "Jacket M",
  "parentGroup": {"identifiers": {"com.example.groupId": "ALARMED"}}}]

GET /v1/products/com.example.sku=JACKET-M~just(instanceTypes,instanceProperties)
# -> {"@type": "product", "instanceTypes": ["PhysicalObject", "SecurityTagged"],
#     "instanceProperties": {"physicalUnit": {"discrete": false}, "areaUnit": {}, "lengthUnit": {},
#                            "massUnit": {}, "volumeUnit": {}, "armed": false, "instruction": ""}}

# Written with qualified keys, read back with plain ones
PATCH /v1/products/com.example.sku=JACKET-M
{"instanceProperties": {"SecurityTagged::armed": true, "SecurityTagged::instruction": "Remove the tag"}}

GET /v1/products/com.example.sku=JACKET-M~just(instanceProperties)
# -> {"@type": "product", "instanceProperties": {…, "armed": true, "instruction": "Remove the tag"}}
```

- **A group gives its types to the nodes below it.** A group or a family without types of its own reads those of the nearest group above; `[]` or `null` on a group or a family puts the types of the group above back
- **A product keeps the types it took.** A product made in a group takes the group's types as its own and keeps them when the group's list changes later
- **A written list replaces.** The types left out of `instanceTypes` go. Writing `instanceType` with the type it reads changes nothing; with another type it replaces the whole list, so write `instanceTypes` to keep several
- At the member's own address, `PATCH` or `PUT …/instanceTypes` with a list replaces the list

Refusals, all `400`:

| Request | `details` |
|---|---|
| A name no type has | `Type '<name>' not found.` |
| A type that is no instance type, such as `String` | `Type '<name>' is not an instance type.` |
| A `null` or empty entry in the list | `An instance type is named by its type name.` |
| `[]` or `null` on a product | `A product has at least one instance type.` |
| `instanceProperties` with a name no property has, or a name without its type prefix | `Property '<name>' not found.` |

A value that is not a list of texts is a coercion `400` (`Invalid data format. A value could not be coerced to the expected target type.`), and so is a `POST` of a list at `…/instanceTypes`.

Instance types that the examples of this reference use:

| Instance Type | Description | Tracking Field | Use Case |
|---------------|-------------|----------------|----------|
| `MobileDevice` | Phones, tablets | `imei` | Device serial tracking |
| `MobilePlan` | Service plans | `phoneImei` | Plan linked to device |

### Creating Variant Products

A product family makes its own variants. The whole job, from the properties to the GTINs, is walked through in [From a Family to Its Variants](../../guide/examples/product-variants.md). The family names its dimensions in `variantDimensions` and the values it comes in in `variantValues`; `ensureVariants` then makes one product for each combination of values, named, numbered and placed in the family's assortments. The call is `PATCH` or `POST /v1/product-families/{id}/ensureVariants` under `products:write`; under `products:read` it answers `200` `null` and makes nothing.

The body is `{}` or `{"variants": […]}`:

| Body | What it makes | What it answers |
|---|---|---|
| `{}` | A variant for every combination of the family's `variantValues` that has none yet | The variants it made: an empty list when all exist |
| `{"variants": […]}`, each entry a value for every dimension by the dimension's qualified name (a list value by its key) | A variant for each combination that has none yet | One variant for each combination, in the order sent, made by the call or there already |

```bash
# A family with two dimensions, an attribute for its variants and an article number
POST /v1/product-families
[{"identifiers": {"com.example.familyId": "TEE"}, "name": "Tee",
  "variantDimensions": "Product::xColour, Product::xSize",
  "variantValues": {"Product::xColour": ["White"], "Product::xSize": ["S", "M"]},
  "attributes": {"Product::xMaterial": "Cotton"},
  "assortmentOwners": [],
  "assortmentContexts": [{"owner": {"identifiers": {"com.example.companyId": "COMPANY-A"}}, "articleNumber": "TEE-1"}]}]

# Make every combination that is missing
PATCH /v1/product-families/com.example.familyId=TEE/ensureVariants
{}
# -> 200
# {"@type": "product family variant ensurer results", "variants": [
#   {"@type": "product", "identifiers": {"key": "3b41…"}, "name": "Tee White S", "gtin": [], "status": "Active"},
#   {"@type": "product", "identifiers": {"key": "54fc…"}, "name": "Tee White M", "gtin": [], "status": "Active"}]}

# What a made variant holds
GET /v1/product-families/com.example.familyId=TEE/variants~just(name,attributes,assortmentContexts~just(articleNumber))
# -> [{"@type": "product", "name": "Tee White S",
#      "attributes": {"Product::xColour": "White", "Product::xMaterial": "Cotton", "Product::xSize": "S"},
#      "assortmentContexts": [{"@type": "assortment context", "articleNumber": "TEE-1-WH-S"}]},
#     {"@type": "product", "name": "Tee White M", …, "assortmentContexts": [{…, "articleNumber": "TEE-1-WH-M"}]}]

# Name the combinations: the first is there already, the second is made
PATCH /v1/product-families/com.example.familyId=TEE/ensureVariants
{"variants": [{"Product::xColour": "White", "Product::xSize": "M"},
              {"Product::xColour": "Black", "Product::xSize": "L"}]}
# -> 200
# {"@type": "product family variant ensurer results", "variants": [
#   {"@type": "product", "identifiers": {"key": "54fc…"}, "name": "Tee White M", …},
#   {"@type": "product", "identifiers": {"key": "34ff…"}, "name": "Tee Black L", …}]}
```

A variant that the family makes:

- has `status` `Active`
- is named after the family and each of its values: the value's title in the language of the key's user (the user's preferred language, else the tenant's default), or the value's key when it has no title there (`Tee White S`)
- is in every assortment the family is in, with the family's article number followed by each value's code, or the value's key when it has no code (`TEE-1-WH-S`: the value `White` has the code `WH`, the value `S` has none). Codes and titles of a list's values are set on the list: see [Defining a property](#defining-a-property)
- starts with the family's `attributes`, and has its value for each dimension in `attributes` too
- gets a GTIN at once when `ensureVariants` makes it, `autoGtin` is in effect for it and the assortment owner of the key's `node` owns a GTIN-13 series: the node itself when it uses its own assortment, else the owner it follows. A key on a store that follows the company that owns the series issues from that series. A key without a `node`, and a key on a store or a company that uses its own assortment and owns no series, make the variant without a GTIN (`200`, `"gtin": []`), and so does an entry of the family's `variants` list (below)

A value that the dimension's list does not have yet is added to the list. The family's `variantValues` do not change by it: `Black` and `L` above are not among them afterwards. A second `{}` call answers `{"variants": []}`: send the combinations to get each one's variant.

**Variants by their values in the family's `variants` list.** In a `PATCH` of the family, or in the `POST` that creates it, an entry of `variants` that names a value for every dimension in `attributes` is the variant with those values. When the family has one and it has no external identifier yet, the entry writes that variant, which also takes the entry's identifiers. When that variant has an external identifier, in whatever namespace, an entry with another identifier is refused; an entry with the variant's own identifier writes it, and a second identifier is added by addressing the variant as a product (`PATCH /v1/products/{id}` with `identifiers`). Otherwise a new variant is made as above, except for the GTIN: a variant made through `variants` gets none, whatever `autoGtin` says. Give it one with `actions.issueTo` on the series, or make the variant with `ensureVariants` first. A `name` in the entry wins over the made name. An entry that does not name every dimension is an ordinary product placed in the family, with no article number.

```bash
PATCH /v1/product-families/com.example.familyId=TEE
{"variants": [
  {"identifiers": {"com.example.sku": "TEE-WHITE-S"},
   "attributes": {"Product::xColour": "White", "Product::xSize": "S"}},
  {"identifiers": {"com.example.sku": "TEE-GREEN-S"}, "name": "Green tee, small",
   "attributes": {"Product::xColour": "Green", "Product::xSize": "S"}}]}
# -> 200. "Tee White S" carries com.example.sku=TEE-WHITE-S after it;
#    "Green tee, small" is new, with the article number TEE-1-Green-S
```

Refusals of `ensureVariants` and of the `variants` list, `400` unless said:

| Request | `details` |
|---|---|
| A family without `variantDimensions` | `The family has no variant dimensions.` |
| `variants` that is not an array | `'variants' must be an array of combinations of values.` |
| A combination that lacks a dimension, or names one without its type prefix | `Each combination needs a value for '<dimension>', '<dimension>'.` |
| An empty value | `A value of property '<name>' must be a non-empty string.` |
| The GTIN series cannot cover the variants to make | `Could not make the variants. The GS1 series cannot issue that many codes.` Nothing is made |
| A `variants` entry with a new identifier for a combination whose variant already has an external identifier, in that namespace or another | `The family already has a variant with these values: '<name>'.` |
| A family that does not exist | `404` |

**A variant can also be posted as a product.** A product posted to `/v1/products` with `parentGroup` naming the family is a variant of it, named and numbered by the caller. Nothing checks its combination of values there: a second product with a combination the family already has is made.

```bash
POST /v1/products
[{"identifiers": {"com.example.sku": "TEE-BLUE-M"}, "name": "Tee Blue M",
  "attributes": {"Product::xColour": "Blue", "Product::xSize": "M"},
  "parentGroup": {"identifiers": {"com.example.familyId": "TEE"}}}]
```

### Tenant-Defined Attributes

A tenant defines its own attributes of products — a season, a material, a collection — in the back office or through the API (see [Defining a property](#defining-a-property)). `attributes` on a product carries the product's values for them, keyed by the attribute's qualified name:

The member holds the values this product has for the tenant-defined attributes of products, by the attribute's qualified name (for example `Product::xSeason`). A text, number or boolean attribute takes a value of that kind, and one that takes its values from a list takes the key of a value; a tenant-defined list gets a key it does not have yet as a new value. Null clears an attribute, and attributes left out are untouched.

```bash
# Write two attributes; the others the product has stay as they are
PATCH /v1/products/com.example.sku=TSHIRT-M-BLUE
{"attributes": {"Product::xSeason": "SS26", "Product::xWeightGrams": 180}}

# Clear one
PATCH /v1/products/com.example.sku=TSHIRT-M-BLUE
{"attributes": {"Product::xSeason": null}}

# Read them. Not in the default body
GET /v1/products/com.example.sku=TSHIRT-M-BLUE~with(attributes)
```

A list attribute takes the **key** of one of its values, and a key the list does not have yet is added to the list as a new value — a catalogue feed can write a season it has not registered first. The member is distinct from `instanceProperties`, which are the properties of the product's instance type (`MobileDevice::storage`), not attributes of the product.

Refusals, all `400`, with the text under `details` unless said:

| Request | Answer |
|---|---|
| A name no attribute has, or a name without the `Product::` prefix | `Attribute '<name>' not found.` |
| A non-numeric string for a number attribute | `400` `failed coercion`, no `details`: `failedCoercions[0]` has `path` the attribute's name and `message` `The input value was not a valid number` |

The read-only twin under `products:read` answers the same values; a write under that scope changes nothing.

A product family carries `attributes` too, for its variants (see [A family's attributes](#a-familys-attributes)), and a product group can give the products made in it a default value for a property (see [Property bindings](#property-bindings)).

### Defining a property

A property of products is defined with a `PUT` at `/v1/elements/properties/Product::x<Name>`, or with a `POST` to `/v1/elements/properties` that carries the id as `identifiers.elemId`. It is the same thing as a new property in the back office. The scope is `elements`. There is no read scope for elements: a key without `elements` gets `404` there, whatever product scopes it holds.

| Member | Description |
|---|---|
| `objectType` | The type of the property's value: `String`, `Numeral`, `Flag`, `UserDefinedEnum` (a list of values of its own) or `UserFacet`. Another value, or none, answers `400` `A new property needs an objectType: String, Numeral, Flag, UserDefinedEnum or UserFacet.` Written when the property is made; a later write of it is ignored |
| `values` | With `UserDefinedEnum`: the values of the list, at least one. Written when the property is made; reads `null` |
| `title`, `description` | Localized texts, optional |

The name is `x` followed by a capital letter, then letters and digits, as in `xColour`.

```bash
# A property whose values come from a list
PUT /v1/elements/properties/Product::xSize
{"objectType": "UserDefinedEnum", "values": ["S", "M", "L"], "title": {"en-US": "Size"}}
# -> 200

# Read it
GET /v1/elements/properties/Product::xSize~with(subjectType,objectType)
# -> {"@type": "property", "identifiers": {"elemId": "Product::xSize"}, "name": "xSize", "title": {"en-US": "Size"},
#     "published": true, "subjectType": "Product", "objectType": "xSizeEnum"}

# A free-text property, posted to the collection
POST /v1/elements/properties
[{"identifiers": {"elemId": "Product::xMaterial"}, "objectType": "String", "title": {"en-US": "Material"}}]
```

A property made with `UserDefinedEnum` gets a list of its own, the type `<name>Enum` (`xSizeEnum`), which `objectType` answers from then on. Products then carry values for the property in `attributes` under the key `Product::x<Name>`, a family can name it in `variantDimensions`, a group can bind it and a copy template can select it. Every property answers `subjectType` (the type it is declared on) and `objectType` (the type of its value), and every method `thisType` and `resultType`, each the id of an element under `/v1/elements/types/`. None of the four is in the default body.

A repeated `PUT` with the same body changes nothing. `DELETE /v1/elements/properties/Product::xSize` removes a property made this way (`{"deletedCount": 1, …}`), and its id then reads `null`.

Take a property out of every group's `propertyBindings` and every family's `variantDimensions` before deleting it. A group that still binds a deleted property answers `500` `Exactly one element required.` on `GET …/propertyBindings` and on `~withAll`, until `PATCH {"propertyBindings": []}` on the group puts it right. A family that still names it reads `"::"` in its place in `variantDimensions`, and `ensureVariants` there answers `500`; `PATCH {"variantDimensions": null}` clears it.

**The values of a list are written on the list's type**, `/v1/elements/types/<name>Enum`, not on the property:

| Member of the type | Description |
|---|---|
| `values` | The values in the order they are offered. Writing it sets the order, adds a new value and retires a value that is left out; a product that carries a retired value keeps it. `[]` or `null` retires all. Not in the default body |
| `enum` | A map of the values, each with its `title` per language and its `code` |
| `enum.<value>.code` | A short text used where identifiers are made from the value, such as the article number of a variant a family makes. Distinct within the list; cleared with `null` |

```bash
# Add a value, and give it a code and titles
PATCH /v1/elements/types/xColourEnum
{"values": ["Black", "White", "Red"],
 "enum": {"Red": {"code": "RD", "title": {"en-US": "Red", "sv-SE": "Röd"}}}}
# -> 200

GET /v1/elements/types/xColourEnum~just(values,enum)
# -> {"@type": "type", "values": ["Black", "White", "Red"],
#     "enum": {"Black": {"title": {}}, "Red": {"title": {"en-US": "Red", "sv-SE": "Röd"}, "code": "RD"}, "White": {"title": {}}}}

# One value's code at its own address
PUT /v1/elements/types/xColourEnum/enum/White/code
"WH"
# -> 200 "WH"
```

Values and codes are trimmed. Give a list's values their codes and titles before a family makes variants from them: the article number takes each value's code and the name its title, and the value's key stands in for either. The name takes the title in the language of the key's user (the user's preferred language, else the tenant's default), or the value's key when the value has no title there: with the titles above, a variant made under a key whose user reads `sv-SE` is named with `Röd`, one made under a key whose user reads `en-US` with `Red`.

Refusals, all `400` with the text under `details`, unless said:

| Request | Answer |
|---|---|
| A new property `<type>::x<Name>` on another type than `Product` | `A property can be defined on Product only.` |
| A name of another form than `x<Name>` | `The name of a new property is x followed by a capital letter, then letters and digits, as in xColour.` |
| No `objectType` | A text that begins `A new property needs an objectType:` |
| `UserDefinedEnum` without `values` | `A property whose value is a list needs at least one value in "values".` |
| `values` with another `objectType` | `Only a property whose objectType is UserDefinedEnum takes values.` |
| `values` sent to a property that exists | `The values of a property's list are written on its type, /v1/elements/types/<name>Enum.` |
| A `subjectType` other than `Product` when a property is defined | `The owning type of a property cannot be changed.` |
| Empty or repeated values in a type's `values` | `The values of a list are non-empty and distinct.` |
| `values` on a type that is not a tenant-defined list | `Only a tenant-defined list has values that can be set.` |
| A `code` on a value of such a type | `Only a value of a tenant-defined list has a code.` |
| A `code` another value of the list has | `Another value already has the code <code>.` |
| A `PATCH` at an id that names no property | `404`. Only `PUT` and `POST` define a property |

On a property that exists a `subjectType` in the body is ignored: `200`, and it still reads `Product`.

### Mobile Device Setup

```bash
# Create phone product with MobileDevice type
POST /v1/products
{
  "identifiers": {"com.example.sku": "IPHONE-16"},
  "name": "iPhone 16",
  "instanceType": "MobileDevice",
  "gtin": ["0194252123454"],
  "status": "Active",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}

# Create associated plan with MobilePlan type
POST /v1/products
{
  "identifiers": {"com.example.sku": "PLAN-UNLIMITED"},
  "name": "Unlimited Data Plan",
  "instanceType": "MobilePlan",
  "status": "Active",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

> **Critical for Orders:** When creating trade orders with instance-tracked items, the `MobileDevice` item must appear BEFORE the `MobilePlan` item. See the [Orders guide](orders.md) for details.

---

## Categories

Categories provide browsing structure for products.

### Creating Categories

Product categories do not have a `parent` property. Instead, use the parent category's `childCategories` collection to establish hierarchy.

```bash
# Create a root category
POST /v1/product-categories
{ "identifiers": {"com.example.catId": "ELECTRONICS"}, "name": "Electronics" }

# Create another category (not yet linked)
POST /v1/product-categories
{ "identifiers": {"com.example.catId": "PHONES"}, "name": "Smartphones" }

# Link PHONES as a child of ELECTRONICS via the parent's childCategories collection
POST /v1/product-categories/com.example.catId=ELECTRONICS/childCategories
{ "identifiers": {"com.example.catId": "PHONES"} }

# Create another category for nesting
POST /v1/product-categories
{ "identifiers": {"com.example.catId": "ANDROID-PHONES"}, "name": "Android Phones" }

# Link ANDROID-PHONES as a child of PHONES
POST /v1/product-categories/com.example.catId=PHONES/childCategories
{ "identifiers": {"com.example.catId": "ANDROID-PHONES"} }
```

### Assigning Products to Categories

```bash
# Assign product to category
POST /v1/products/com.example.sku=PROD-001/categories
{
  "category": {"identifiers": {"com.example.catId": "PHONES"}}
}

# FEATURED and SMARTPHONES are created like the categories above. An assignment that names a category
# nobody created answers 201 and makes a category called "Unnamed product category" with that identifier.
# Assign with weight - NOTE: weight is ignored
POST /v1/products/com.example.sku=PROD-001/categories
{
  "category": {"identifiers": {"com.example.catId": "FEATURED"}},
  "weight": 100
}
```

> **Important:** The `weight` field is accepted in the request and is **not stored**. Products in a category are returned in their default order, not by weight. If you need custom ordering, manage it in your application layer.

### Unassigning Products from Categories

```bash
# Detach one or more categories, leaving the product's other assignments intact
PATCH /v1/products/com.example.sku=PROD-001/categories
{"remove": [
  {"category": {"identifiers": {"com.example.catId": "PHONES"}}},
  {"category": {"identifiers": {"com.example.catId": "FEATURED"}}}
]}

# Re-categorize in one transaction: add the new, drop the old
PATCH /v1/products/com.example.sku=PROD-001/categories
{
  "add":    [{"category": {"identifiers": {"com.example.catId": "SMARTPHONES"}}}],
  "remove": [{"category": {"identifiers": {"com.example.catId": "PHONES"}}}]
}
```

`remove` is idempotent — removing a category the product is not in returns `200` and changes nothing. Unlike `replace`, it never disturbs assignments made by other systems. See [Array Write Operations](../resource-patterns.md#array-write-operations).

### Querying Categories

```bash
# List all categories
GET /v1/product-categories~take(50)

# Get category with children
GET /v1/product-categories/com.example.catId=ELECTRONICS~with(childCategories)

# Get category members: its products and its child categories
GET /v1/product-categories/com.example.catId=PHONES/members~take(50)

# Navigate product's categories
GET /v1/products/com.example.sku=PROD-001/categories

# Deep category tree
GET /v1/product-categories/com.example.catId=ELECTRONICS~with(childCategories~with(childCategories))
```

---

## Assortment Contexts

An assortment context is what one owner records about one product: its own article number, its primary supplier, and a discontinued flag. The same product can be in many assortments, with a different article number in each. The full model is in [Working with Assortments](assortments.md): how a store finds its assortment, where a new product lands, and what makes a product show up in the back office and sell at the till.

### Structure

| Field | Description |
|-------|-------------|
| `owner` | The agent (company, store, supplier) this context belongs to. The address of the context; cannot be changed |
| `articleNumber` | The owner's own article number |
| `primarySupplier` | The company this owner buys the product from |
| `discontinued` | A flag per owner |

`minimumOrderQuantity` is not a member of the context. A write is accepted and dropped.

### The Short Version

```bash
# Create a product in named assortments.
# "assortmentOwners": [] switches off the default owner; without it the product
# also lands in the assortment of the owner of the key's node.
POST /v1/products
[{
  "identifiers": {"com.example.sku": "SHARED-PROD"},
  "name": "Shared Product",
  "status": "Active",
  "assortmentOwners": [],
  "assortmentContexts": [
    {"owner": {"identifiers": {"com.example.companyId": "COMPANY-A"}}, "articleNumber": "ART-001"},
    {"owner": {"identifiers": {"com.example.companyId": "COMPANY-B"}}, "articleNumber": "SKU-999",
     "primarySupplier": {"identifiers": {"com.example.supplierId": "SUPP-001"}}}
  ]
}]

# A product's contexts, and one owner's context
GET /v1/products/com.example.sku=SHARED-PROD/assortmentContexts
GET /v1/products/com.example.sku=SHARED-PROD/assortmentContexts/com.example.companyId=COMPANY-A

# Update one owner's article number. A PATCH at the address of a context the product does not
# have answers 404 and adds nothing: make the context with a PUT at that address (it adds the
# product to that owner), or with assortmentContexts in a write of the product; a PATCH then changes it
PATCH /v1/products/com.example.sku=SHARED-PROD/assortmentContexts/com.example.companyId=COMPANY-A
{"articleNumber": "ART-001-NEW"}

# Remove the product from one owner. Nothing on assortmentContexts removes.
DELETE /v1/products/com.example.sku=SHARED-PROD/assortmentOwners/com.example.companyId=COMPANY-B

# An agent's assortment
GET /v1/companies/com.example.companyId=COMPANY-A/assortment~take(50)
```

- A product created without an `assortmentOwners` array lands in the assortment of the owner of the key's node; a key without a node puts it in none. See [The default owner on create](assortments.md#the-default-owner-on-create)
- A product sells in a store when it is `Active`, not `hidden`, not `hiddenInPos`, and assigned to the owner the store uses. See [What Makes a Product Show Up and Sell](assortments.md#what-makes-a-product-show-up-and-sell)

---

## Product Families and Groups

### Product Families (Variant Containers)

Families group products that are variants of each other (same product, different size/color/etc.):

```bash
# Create a product family
POST /v1/product-families
{
  "identifiers": {"com.example.familyId": "IPHONE-16"},
  "name": "iPhone 16 Family"
}

# Add variant dimensions
PATCH /v1/product-families/com.example.familyId=IPHONE-16
{
  "variantDimensions": "MobileDevice::storage, MobileDevice::color"
}

# Create variants within family (use qualified property keys)
POST /v1/products
{
  "identifiers": {"com.example.sku": "IPHONE-16-128-BLACK"},
  "name": "iPhone 16 128GB Black",
  "instanceType": "MobileDevice",
  "instanceProperties": {"MobileDevice::storage": 128, "MobileDevice::color": "Black"},
  "parentGroup": {"identifiers": {"com.example.familyId": "IPHONE-16"}},
  "status": "Active"
}

# Get family with all variants
GET /v1/product-families/com.example.familyId=IPHONE-16~with(variants)
```

**Which values the variants take.** For a dimension whose property takes its values from a list, `variantValues` on the family says which of the list's values this family's variants come in, as arrays of value keys by the dimension's qualified name. A group carries the same member for the families under it:

The member holds the values variants in this family take in each dimension that takes its values from a list, as arrays of value keys by the dimension's qualified name (for example `{ "Product::xSize": ["S", "M"] }`). Read, the lists in effect: its own, or else those of the nearest group above that lists any. Written, its own list for each dimension given; a list equal to the one it gets from the group above is not stored, and an empty array or null clears it. A tenant-defined list gets a key it does not have yet as a new value.

```bash
# The sizes and colours this family comes in. Product::xSize and Product::xColour are
# properties the tenant has defined (see Defining a property)
PATCH /v1/product-families/com.example.familyId=TSHIRT-FAMILY
{"variantValues": {"Product::xSize": ["S", "M", "L"], "Product::xColour": ["Black", "White"]}}

# A group's lists apply to every family under it that lists nothing of its own
PATCH /v1/product-groups/com.example.groupId=APPAREL
{"variantValues": {"Product::xSize": ["XS", "S", "M", "L", "XL"]}}

# Read the lists in effect. Not in the default body
GET /v1/product-families/com.example.familyId=TSHIRT-FAMILY~with(variantValues)
# The read lists a dimension only when it is one of the family's variantDimensions (its own or its
# group's): on a family without dimensions the write answers 200 and the read is "variantValues": null
# until the dimensions are set. A list reads in the order of the property's own list of values,
# whatever order was written.

# Back to the group's list
PATCH /v1/product-families/com.example.familyId=TSHIRT-FAMILY
{"variantValues": {"Product::xSize": null}}
```

A value key the list does not have yet is added to the list, so a feed can send a new size without defining it first. A dimension whose property is free text has no list: naming it is refused with `400` `Property '<name>' does not take its values from a list.`, and a name no property has, or one without its type prefix, is `400` as well. Both members have read-only twins under `products:read`.

**The family makes the variants.** With its dimensions and values in place, one call makes a product for every combination, names it after the family and its values, numbers it from the family's article number and puts it in the family's assortments. The whole of it, with the `variants` list that takes variants by their values, is under [Creating Variant Products](#creating-variant-products):

```bash
PATCH /v1/product-families/com.example.familyId=TEE/ensureVariants
{}
# -> {"@type": "product family variant ensurer results", "variants": [
#      {"@type": "product", "identifiers": {"key": "3b41…"}, "name": "Tee White S", "gtin": [], "status": "Active"}, …]}
```

#### A family's attributes

`attributes` on a family holds the values the family has for its variants, by the attribute's qualified name: the same shape as a product's `attributes`. It is read under `products:read` and written under `products:write`.

- A variant that the family makes starts with them
- A change is passed on to each variant that still has the family's former value, or none. A variant that has been given a value of its own keeps it
- `null` clears the family's value. A variant that still had it reads the default of its group for the property where a group binds one, and no value otherwise

```bash
# The family holds Cotton; "Green tee, small" has been given Linen of its own
PATCH /v1/product-families/com.example.familyId=TEE
{"attributes": {"Product::xMaterial": "Wool"}}

GET /v1/product-families/com.example.familyId=TEE/variants~just(name,attributes)
# -> [{"@type": "product", "name": "Tee White S", "attributes": {"Product::xColour": "White", "Product::xMaterial": "Wool", "Product::xSize": "S"}},
#     …,
#     {"@type": "product", "name": "Green tee, small", "attributes": {"Product::xColour": "Green", "Product::xMaterial": "Linen", "Product::xSize": "S"}}]

GET /v1/product-families/com.example.familyId=TEE/attributes
# -> {"Product::xMaterial": "Wool"}
```

A variant dimension of the family, or a name no attribute has, is refused with `400` `Attribute '<name>' not found.`

### Product Groups (Hierarchical)

Groups organize products in a tree structure:

```bash
# Create a group
POST /v1/product-groups
{
  "identifiers": {"com.example.groupId": "SUMMER-2024"},
  "name": "Summer Collection 2024"
}

# Create nested group
POST /v1/product-groups
{
  "identifiers": {"com.example.groupId": "SUMMER-2024-APPAREL"},
  "name": "Summer Apparel",
  "parentGroup": {"identifiers": {"com.example.groupId": "SUMMER-2024"}}
}

# Assign product to group
PATCH /v1/products/com.example.sku=PROD-001
{
  "parentGroup": {"identifiers": {"com.example.groupId": "SUMMER-2024-APPAREL"}}
}

# Get group's members
GET /v1/product-groups/com.example.groupId=SUMMER-2024~with(members)

# Set default VAT for entire group
PATCH /v1/product-groups/com.example.groupId=SUMMER-2024-APPAREL
{
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

### Setting Up a Product Group

A group carries settings for everything below it. Beside `vatClass`, `variantValues` and `maxDiscountPercentage`, a group has its instance types, its property bindings, the stock count tolerances and a default return reason. All are read under `products:read` and written under `products:write`, and none is in the default body of a group.

| Member | What it does | Passed down |
|---|---|---|
| `instanceTypes` | The instance types of the products in the group — see [Instance Types](#instance-types) | To the groups and families below that have none of their own; a product takes them when it is made in the group |
| `propertyBindings` | The properties bound for the products of the group, with a default value each | No: a group below reads `[]` |
| The eight `stockCount…Tolerance…` members | How far a stock count line may be off | Yes: each node reads the value of the nearest node above that has one |
| `receiptReturnDefaultReason` | The return reason preselected at a return | No: a group below does not read it |
| `vatClassSource`, `vatClassInferred` (read-only) | Which node the VAT class in effect comes from | — |

#### Property bindings

`propertyBindings` binds published properties of products for the products of the group.

| Member | Description |
|---|---|
| `property` | The qualified name of the bound property (for example `Product::xSeason`), a published property of products. A group binds a property once |
| `optionality` | `Optional` or `Mandatory`: "Whether a product of the group must have a value for the property. `Optional` when left out" |
| `defaultValue` | "The value the group gives the property by default: a text, number or boolean for a property of that kind, and the key of a value for a property that takes its values from a list. Null or left out when the group gives none" |

A product made in the group gets each default as its attribute.

```bash
PATCH /v1/product-groups/com.example.groupId=CLOTHING
{"propertyBindings": [
  {"property": "Product::xSeason", "optionality": "Mandatory", "defaultValue": "Spring"},
  {"property": "Product::xMaterial"}]}

GET /v1/product-groups/com.example.groupId=CLOTHING/propertyBindings
# -> [{"@type": "product group property binding", "property": "Product::xMaterial", "optionality": "Optional"},
#     {"@type": "product group property binding", "property": "Product::xSeason", "optionality": "Mandatory", "defaultValue": "Spring"}]

# A product made in the group starts with the default
POST /v1/products
[{"identifiers": {"com.example.sku": "SHIRT-1"}, "name": "Shirt", "status": "Active",
  "parentGroup": {"identifiers": {"com.example.groupId": "CLOTHING"}}}]
GET /v1/products/com.example.sku=SHIRT-1~just(attributes)
# -> {"@type": "product", "attributes": {"Product::xSeason": "Spring"}}

# One binding at its number, in the order the list reads: by property name
PATCH /v1/product-groups/com.example.groupId=CLOTHING/propertyBindings/1
{"defaultValue": "Autumn"}
# -> {"@type": "product group property binding", "property": "Product::xSeason", "optionality": "Mandatory", "defaultValue": "Autumn"}
```

- **The list is written whole.** A binding left out of a written list is removed; a binding is kept by its property. `null` or `[]` clears the list
- One binding is read, changed with `PATCH` and removed with `DELETE` at its number (`…/propertyBindings/1`)
- A default that names a value the property's list does not have adds the value to the list

Refusals, all `400` unless said:

| Request | `details` |
|---|---|
| A property bound twice in one list | `A property can be bound only once per product group.` |
| A name that is no property, such as a name without its type prefix or `Product::name` | `Property '<name>' not found.` A binding without `property` answers `Property 'undefined' not found.` |
| A property that is not published (`Product::receiptText`), or one of another type (`SecurityTagged::armed`) | `Property '<name>' is not a published property of products.` |
| Another `property` sent to a binding at its number | `A property binding keeps its property.` |
| A default of the wrong kind | `Value for the default of property '<name>' must be a string.`, and the like for a number or a boolean |
| An empty text as the default of a property that takes its values from a list | `A value of property '<name>' must be a non-empty string.` |
| A default for a property whose value is neither a text, a number, a boolean nor a value of a list (`UserFacet`) | `Property '<name>' takes no default value through the API.` Bind such a property without a default |
| An `optionality` that is neither value | The coercion text, `Invalid data format. A value could not be coerced to the expected target type.` |
| A number that names no binding | `404` |

#### Stock count tolerances

Eight members say how far a stock count line of a product may be off. They are on a product group, a product family and a product.

| Member | Description |
|---|---|
| `stockCountShortageTolerancePercentage` | "The shortage a stock count line of this product may show before the count needs elevated approval, as a percentage (0 to 100) of the expected quantity. Whichever of this and stockCountShortageToleranceQuantity allows more applies; with both empty there is no limit." |
| `stockCountOverageTolerancePercentage` | The same for an overage, beside `stockCountOverageToleranceQuantity` |
| `stockCountShortageToleranceQuantity` | "The shortage a stock count line of this product may always show, whatever the percentage works out to. Not negative." |
| `stockCountOverageToleranceQuantity` | The same for an overage |
| `stockCountShortageToleranceValue` | "The value of the shortage a stock count line of this product may show before the count needs elevated approval, in the owner's currency. It applies beside the quantity tolerance." |
| `stockCountOverageToleranceValue` | The same for an overage |
| `stockCountHitMissTolerancePercentage` | "How far a stock count line of this product may be off, either way, before it scores as a miscount, as a percentage (0 to 100) of the expected quantity. With this and stockCountHitMissToleranceQuantity empty the approval tolerances apply." |
| `stockCountHitMissToleranceQuantity` | The same as a quantity, "whatever the percentage works out to. Not negative." |

Each is a decimal. Read, it is the value in effect: the node's own, else that of the nearest node above that has one, `null` when none has. Written, it is the node's own; `null` clears the node's own and the value from above shows again. `~where` goes by the value in effect. What a tolerance does to a count is shown in [A Stock Count from Queue to Approval](../../guide/examples/stock-counts.md#step-10-approve-or-submit-for-review).

```bash
PATCH /v1/product-groups/com.example.groupId=TOOLS
{"stockCountShortageTolerancePercentage": "1.5", "stockCountShortageToleranceQuantity": "3.5"}

# A product two levels below the group reads the group's values
GET /v1/products/com.example.sku=HAMMER-500~just(stockCountShortageTolerancePercentage,stockCountShortageToleranceQuantity)
# -> {"@type": "product", "stockCountShortageTolerancePercentage": "1.5", "stockCountShortageToleranceQuantity": "3.5"}

GET /v1/products~where(stockCountShortageTolerancePercentage=1.5)~just(name)
# -> [{"@type": "product", "name": "Hammer 500 g"}]
```

| Request | Answer |
|---|---|
| A percentage outside 0 to 100 | `400` `<member> must be between 0 and 100.` |
| A negative quantity | `400` `<member> must not be negative.` |
| A value that is no number | `400`, the coercion text |

#### The default return reason

`receiptReturnDefaultReason` on a group: "The return reason preselected when a product of this group is returned against its receipt; null when the group names none." It names a return reason of `/v1/return-reasons`, which is under the retail scopes: a key without `retail:read` reads it as `null`, and a write of it under `products:write` alone answers `200` and stores nothing.

```bash
PATCH /v1/product-groups/com.example.groupId=CLOTHING
{"receiptReturnDefaultReason": {"identifiers": {"com.example.reasonId": "wrong-size"}}}

GET /v1/product-groups/com.example.groupId=CLOTHING~just(receiptReturnDefaultReason)
# -> {"@type": "product group", "receiptReturnDefaultReason": {"@type": "return reason", "identifiers": {…, "com.example.reasonId": "wrong-size"}, "name": "Wrong size", "active": true, …}}
```

An inactive reason is refused: `400` `An inactive return reason cannot be the default return reason of a product group.`

#### Where the VAT class comes from

`vatClass` on a group applies to everything below it that has no class of its own. `vatClassSource` on a group, a family or a product names the node whose own class is the one in effect, and `vatClassInferred` tells whether that class was inferred from a percentage. Both are read-only; see [Working with VAT](vat.md#where-the-class-comes-from-vatclasssource).

### Maximum Discount Percentage (`maxDiscountPercentage`)

`maxDiscountPercentage` (decimal, optional) is a member of every product group node: a product group, a product family and a product. A product category, a product set and a product package do not have it. "The maximum discount percentage allowed on this product node. When set, discounts exceeding this percentage are capped."

- **It is inherited down the hierarchy.** A value on a product group or family applies to every product under it that does not set one of its own, so one PATCH on a group caps a whole range.
- **It caps automatic discounts** — what [discount rules](../../guide/examples/discount-rules.md) do. A rule that would take the product deeper than the cap is clamped to it, unless the rule sets `ignoresProductMaxDiscount: true`.
- **Manual discounts entered at the till are exempt** at recalculation; the cap is enforced where the discount is entered.

```bash
# Cap automatic discounts on one product at 30%
PATCH /v1/products/com.example.sku=PROD-001
{
  "maxDiscountPercentage": "30"
}

# Cap a whole group — every product under it without a cap of its own inherits 20%
PATCH /v1/product-groups/com.example.groupId=SUMMER-2024-APPAREL
{
  "maxDiscountPercentage": "20"
}

# Read it back
GET /v1/products/com.example.sku=PROD-001~with(maxDiscountPercentage)
```

See [Discount Rules → Discount Caps and Vouchers](../../guide/examples/discount-rules.md#discount-caps-and-vouchers) for how the cap combines with a rule's `minimumResultingPrice` and `ignoresProductMaxDiscount`.

---

## Stock Levels

Products track stock at various locations:

```bash
# Get product with stock levels
GET /v1/products/com.example.sku=PROD-001~with(stockLevels)

# Response: one element for every store. The quantities are decimal strings, and here an illustration:
# 100 units at one store, 5 of them held by a reserved order, and 50 at another
{
  "identifiers": {...},
  "name": "Basic T-Shirt",
  "stockLevels": [
    {
      "@type": "stock level assignment",
      "location": {"@type": "store", "identifiers": {...}},
      "totalQuantity": "100",
      "reservedQuantity": "5",
      "availableQuantity": "95"
    },
    {
      "@type": "stock level assignment",
      "location": {"@type": "store", "identifiers": {...}},
      "totalQuantity": "50",
      "reservedQuantity": "0",
      "availableQuantity": "50"
    }
  ]
}

# Goods on their way to a store in a store transfer are in that store's totalQuantity and not in
# its availableQuantity. 5 units sent and not yet received read, at the receiving store:
#   "totalQuantity": "5", "reservedQuantity": "0", "availableQuantity": "0"
# See Purchasing -> Store Transfers (purchasing.md#store-transfers)
```

Each row is the store's default stock. Units moved to another stock of the store (a stock transfer, an adjustment that names the stock) leave the row: 10 in the default stock and 4 in a second stock read `"totalQuantity": "10"`.

See the [Stock guide](stock.md) for inventory management details.

---

## Display and Marketing Fields

Products support localized marketing content:

```bash
PATCH /v1/products/com.example.sku=PROD-001
{
  "promotionTitle": {
    "en-US": "Best Seller!",
    "sv-SE": "Storsäljare!"
  },
  "promotionBanner": {
    "en-US": "Limited time offer"
  },
  "promotionDescription": {
    "en-US": "Our most popular item with excellent reviews..."
  },
  "receiptText": {
    "en-US": "T-Shirt Basic",
    "sv-SE": "T-Shirt Bas"
  },
  "signText": {
    "en-US": "SALE"
  }
}

# Fetch with localized fields (require ~with)
GET /v1/products/com.example.sku=PROD-001~with(promotionTitle,promotionDescription,receiptText)

# All marketing fields at once
GET /v1/products/com.example.sku=PROD-001~with(promotionTitle,promotionBanner,promotionDescription,receiptText,signText)
```

### Webshop Properties

`application.webshop` has three members, `published`, `lowStockThreshold` and `quantityStep`. Each is written under `products:write` in the node's body and read with `~with(application)`. A write under `products:read` leaves them as they were. A product, a product family, a product group, a product category, a product set, a brand and a product package all take them.

```bash
# Create a product with its webshop members
POST /v1/products
[{"identifiers": {"com.example.sku": "WEB-001"}, "name": "Basic T-Shirt",
  "application": {"webshop": {"published": true, "lowStockThreshold": "3", "quantityStep": "2"}}}]

# Read webshop properties
GET /v1/products/com.example.sku=WEB-001~with(application)
```

---

## Labels and Images

### Labels

Labels are custom tags for filtering and organization:

```bash
# Create a label
POST /v1/labels
{
  "identifiers": {"com.example.labelId": "sale"},
  "title": "On Sale",
  "color": "#FF0000"
}

# Assign label to product
POST /v1/products/com.example.sku=PROD-001/labels
{"identifiers": {"com.example.labelId": "sale"}}

# Get product's labels
GET /v1/products/com.example.sku=PROD-001/labels

# Get products with labels expanded
GET /v1/products~with(labels)~take(20)

# The products that carry the label: the filter runs on the server
GET /v1/products~where(labels~any(identifiers/com.example.labelId=sale))~with(labels)~take(20)

# Remove label
DELETE /v1/products/com.example.sku=PROD-001/labels/com.example.labelId=sale
```

A label whose `applicableOnlyTo` names a type that does not exist is refused with `400` `Type <name> does not exist`, and one whose `requiredProperties` names a property that does not exist with `400` `Property <name> does not exist`.

### Images

An image either refers to a URL, from which CommerceOS fetches it when it is shown, or has content stored in CommerceOS, sent as `data`. An image is keyed by `identifiers.url` or by an external identifier. Properties like `altText` and `sortOrder` are not supported, and index-based updates (`/images/0`) are not available.

| Member | Access | Description |
|---|---|---|
| `identifiers` | read/write | `key`, external identifiers, and `url` for an image that refers to a URL |
| `name` | read/write, essential | The file name |
| `data` | write-only | The content, as a `data:` URL or as base64: a JPEG, PNG, WebP, GIF, AVIF, TIFF or SVG image of at most 20 MiB. Sets `mediaType`, `width` and `height` |
| `mediaType` | read-only | The media type, such as `image/jpeg`, from the content |
| `width`, `height` | read-only | The size in pixels, when known |
| `contentUrl` | read-only, essential | Where CommerceOS serves the image. The extension picks the format (`png`, `jpeg`, `webp`, `gif`); the `w` and `h` query parameters (at most 2000) resize it, and `fit` (`cover`, `contain`, `fill`, `inside`, `outside`) says how |

```bash
# Get product images
GET /v1/products/com.example.sku=PROD-001/images

# Add an image that refers to a URL
POST /v1/products/com.example.sku=PROD-001/images
{ "identifiers": { "url": "https://cdn.example.com/products/prod-001.jpg" } }

# Add an image with content, under your own identifier
POST /v1/products/com.example.sku=PROD-001/images
[{ "identifiers": { "com.example.imageId": "prod-001-front" }, "name": "front.png",
   "data": "data:image/png;base64,iVBORw0KGgo…" }]
# -> [{"@type": "image", "identifiers": {…, "com.example.imageId": "prod-001-front"}, "name": "front.png",
#      "contentUrl": "https://example.app.heads.com/images/7e267ff8f5517a12580a81900410f8ae.png"}]

# The size and media type come from the content
GET /v1/products/com.example.sku=PROD-001/images/com.example.imageId=prod-001-front~withAll
# -> …, "mediaType": "image/png", "width": 20, "height": 10

# Fetch it: the extension converts, w/h/fit resize
GET https://example.app.heads.com/images/7e267ff8f5517a12580a81900410f8ae.png?w=10        # a 10 x 5 PNG
GET https://example.app.heads.com/images/7e267ff8f5517a12580a81900410f8ae.webp?w=10&h=10&fit=contain

# Get product with images
GET /v1/products/com.example.sku=PROD-001~with(images)

# Take an image off the product, by URL or by your identifier (the image itself stays)
DELETE /v1/products/com.example.sku=PROD-001/images/url=https%3A%2F%2Fcdn.example.com%2Fproducts%2Fprod-001.jpg
DELETE /v1/products/com.example.sku=PROD-001/images/com.example.imageId=prod-001-front
```

- `data` is accepted as a `data:` URL or as bare base64. Sending it again replaces the content; it is never returned
- `contentUrl` is absolute when the API's configuration has a public base URL, else a path (`/images/<key>.png`). An image that refers to a URL gets one too; an image with neither content nor URL has none
- Content that is not one of the image types, is empty, or is above 20 MiB is refused with `400`, as is `data` that is neither a data URL nor base64
- **Removing an image unlinks it.** `DELETE …/images/{id}` and `images/remove` take the image off the product; the image and its identifier stay, and a later add with the same identifier links the same image again. A file is different: one that nothing holds any more is deleted — see [Files](#files)
- Images need the `media:read` / `media:write` scopes beside the product's own

### Images: Rank and Sales Channels

Every product node has one relation for each of its images, in `imageRelations`. A relation is made and removed with the image, through `images`; it carries how the image is shown on this node. A product that shares an image with another has its own relation to it.

| Member | Description |
|---|---|
| `image` | "The image, one of the node's `images`" |
| `rank` | The image's place among the node's images where CommerceOS shows them, lowest first. The API does not sort by it: `images` and `imageRelations` list the images in the order they were added, so sort `imageRelations` by `rank` yourself. A decimal; `null` when unset |
| `salesChannels` | "The sales channels the image is shown in; none means every sales channel" |

```bash
# Two images, with a rank each and a sales channel for the first
POST /v1/products
[{"identifiers": {"com.example.sku": "HIKING-BOOTS"}, "name": "Hiking boots", "status": "Active",
  "images": [{"identifiers": {"url": "https://example.com/boot-front.jpg"}},
             {"identifiers": {"url": "https://example.com/boot-side.jpg"}}],
  "imageRelations": [
    {"image": {"identifiers": {"url": "https://example.com/boot-front.jpg"}}, "rank": 1,
     "salesChannels": [{"identifiers": {"com.example.channelId": "webshop"}}]},
    {"image": {"identifiers": {"url": "https://example.com/boot-side.jpg"}}, "rank": "2.5"}]}]

GET /v1/products/com.example.sku=HIKING-BOOTS/imageRelations
# -> [{"@type": "product image relation",
#      "image": {"@type": "image", "identifiers": {"key": "4730…", "url": "https://example.com/boot-front.jpg"},
#                "name": "boot-front.jpg", "contentUrl": "https://example.app.heads.com/images/4730….jpeg"},
#      "rank": "1",
#      "salesChannels": [{"@type": "sales channel", "identifiers": {"key": "ddda…", "com.example.channelId": "webshop"}, "name": "Webshop"}]},
#     {"@type": "product image relation", "image": {…, "url": "https://example.com/boot-side.jpg", …}, "rank": "2.5", "salesChannels": []}]

# One relation, addressed by its image: by key, by an identifier, or by the URL, percent-encoded
PATCH /v1/products/com.example.sku=HIKING-BOOTS/imageRelations/url=https%3A%2F%2Fexample.com%2Fboot-side.jpg
{"rank": null, "salesChannels": [{"identifiers": {"com.example.channelId": "app"}}]}
# -> 200
```

- **Writing `imageRelations` updates the relations it names and leaves the others.** `[]` changes nothing, and a `DELETE` of a relation answers `deletedCount: 0`: take the image off the node to remove its relation
- **Scopes.** The list and `rank` are read under `products:read` and written under `products:write`. A relation's `image` shows only with `media:read` as well. Its `salesChannels` are read and written only under `admin` (or `write:api`): a key without it reads `salesChannels: []`, and its write of a sales channel answers `200` and stores no channel
- A relation to an image the node does not have: `400` `Found no matching 'product image relation' using this index. Check identifiers.` in a written list, `404` for a `PATCH` at the relation's address; a `GET` of it answers `200` `null`
- A rank that is no number is a coercion `400`

### Files

A file is a document — a datasheet, a certificate — attached to a product node or to an agent. It is reached only there: `files` on any product node (a product, a family, a group, a category, a set or a package) (`/v1/products/{key}/files`) and `attachments` on an agent (`/v1/agents/{key}/attachments`, see [Working with Customers](customers.md)). There is no `/v1/files` collection. A file either refers to a URL or has content stored in CommerceOS, sent as `data`.

| Member | Access | Description |
|---|---|---|
| `identifiers` | read/write | `key`, external identifiers, and `url` for a file that refers to a URL |
| `name` | read/write, essential | The file name |
| `mediaType` | read/write, essential | The media type, such as `application/pdf`. Sending `data` sets it to the one a `data:` URL or this member states, else the one the name's extension implies, else the one the content reveals |
| `data` | write-only | The content, as a `data:` URL or as base64, at most 20 MiB. CommerceOS stores it and serves it at `contentUrl` |
| `accessControl` | read/write | Who can fetch the content at `contentUrl`: `Public` (anyone), `Signed` (holders of a link that expires) or `Private` (nobody). `Public` unless set |
| `contentUrl` | read-only, essential | Where CommerceOS serves the stored content. A `Signed` file's link expires after a day; a `Private` file has none |
| `expiresAt` | read/write | When the document stops being valid, for example a certificate |
| `verified` | read/write | Whether the document has been checked. Setting it records `verifiedAt` |
| `verifiedAt` | read-only | When the document was last marked as verified |
| `verifiedBy` | read-only | "The user who last marked the document as verified; set by writing `verified`". Not in a plain read, and `null` without `users:read`. See [Supplier Compliance → Who Verified a Document](supplier-compliance.md#who-verified-a-document) |

```bash
# Attach a datasheet whose link expires
POST /v1/products/com.example.sku=PROD-001/files
[{ "identifiers": { "com.example.fileId": "prod-001-datasheet" }, "name": "datasheet.pdf",
   "data": "data:application/pdf;base64,JVBERi0xLjQK…", "accessControl": "Signed" }]
# -> 200
#    [{"@type": "file", "identifiers": {"@type": "file identifiers", "key": "4b7e1f0c9a2d48e6b3c5d7f8a1e09b62", "com.example.fileId": "prod-001-datasheet"},
#      "name": "datasheet.pdf", "mediaType": "application/pdf",
#      "contentUrl": "https://example.app.heads.com/files/4b7e1f0c9a2d48e6b3c5d7f8a1e09b62?exp=1798055830&sig=EaF0q2BX…"}]
# The link is the file's address, /files/{key} of the host and outside /api/v1, with two query
# parameters. exp is when it expires, in seconds since 1970, a day after the answer; sig is the
# signature. A file with accessControl Public has the same address without them, and a Private file
# has no contentUrl. A GET of the link needs no credential and
# answers the content with its media type. Without exp and sig, or with another sig, it answers 403.
# Each read of the file answers a link signed for a day from that read.

# The rest of the members
GET /v1/products/com.example.sku=PROD-001/files~withAll
# -> …, "accessControl": "Signed", "verified": false

# The product with its documents and images
GET /v1/products/com.example.sku=PROD-001~with(files,images)

# Take the file off the product
DELETE /v1/products/com.example.sku=PROD-001/files/com.example.fileId=prod-001-datasheet
POST /v1/products/com.example.sku=PROD-001/files/remove
[{ "identifiers": { "com.example.fileId": "prod-001-datasheet" } }]
```

- **A file that nothing holds any more is deleted.** Removing it from its last product or agent deletes it and its content; the old `contentUrl` stops serving (a `GET` of it answers `500`, as does any `/files/{key}` that names no file; a `Private` file's address answers `404`), `files` reads `[]`, and the identifier can be used again for a new file. A file still held elsewhere stays
- `files/add` adds, `files/remove` removes the ones listed, `files/replace` keeps the files it lists and removes the rest
- A `Signed` link without its signature, or after it expires, is refused; a `Private` file has no `contentUrl` at all. A file without stored content has none either
- Receipts, exports and shipping labels are not files; they are never reachable this way
- Files need the `media:read` / `media:write` scopes beside the product's own

---

## Option Groups

An option group is a choice offered when a product is sold: the side and the drink of a lunch menu. Each option is a product of its own, sold under the menu's line when chosen, at a price delta or at 0. `optionGroups` is a member of every product node, read under `products:read` and written under `products:write`. No route of the API sells with options yet: the API stores the groups.

A group:

| Member | Description |
|---|---|
| `name` | "The name shown above the options". Distinct among the node's groups |
| `min` | "The fewest options a line must carry; 0 or unset makes the group optional" |
| `max` | "The most options a line may carry; 1 or unset makes it a single choice" |
| `order` | "The group's position among the product's groups". The position in the written list, from 0, unless given |
| `options` | The options, in order |

An option:

| Member | Description |
|---|---|
| `product` | "The component sold when chosen; its name, receipt text, VAT class, stats and stock apply" |
| `default` | "Whether the option is chosen until the customer says otherwise". `false` unless given |
| `order` | "The option's position in the group". The position in the written list unless given |
| `amount` | "The price delta in `currency`; unset includes the option at 0" |
| `currency` | "The currency of `amount`" |
| `includesTax` | "Whether `amount` includes VAT". `false` unless given |

```bash
# A lunch menu with a mandatory side and an optional drink; the juice costs 10 more
PATCH /v1/products/com.example.sku=LUNCH-MENU
{"optionGroups": [
  {"name": "Side", "min": 1, "max": 1,
   "options": [{"product": {"identifiers": {"com.example.sku": "FRIES"}}, "default": true},
               {"product": {"identifiers": {"com.example.sku": "SALAD"}}}]},
  {"name": "Drink",
   "options": [{"product": {"identifiers": {"com.example.sku": "SODA"}}},
               {"product": {"identifiers": {"com.example.sku": "JUICE"}}, "amount": "10.00",
                "currency": {"identifiers": {"currencyCode": "SEK"}}, "includesTax": true}]}]}
# -> 200

GET /v1/products/com.example.sku=LUNCH-MENU~just(optionGroups)
# -> {"@type": "product", "optionGroups": [
#   {"@type": "product option group", "name": "Side", "min": "1", "max": "1", "order": "0", "options": [
#     {"@type": "product option",
#      "product": {"@type": "product", "identifiers": {"key": "b127…", "com.example.sku": "FRIES"}, "name": "Fries", "gtin": [], "status": "Active"},
#      "default": true, "order": "0", "includesTax": false},
#     {"@type": "product option", "product": {…, "name": "Salad", …}, "default": false, "order": "1", "includesTax": false}]},
#   {"@type": "product option group", "name": "Drink", "min": "0", "max": "1", "order": "1", "options": [
#     {"@type": "product option", "product": {…, "name": "Soda", …}, "default": false, "order": "0", "includesTax": false},
#     {"@type": "product option", "product": {…, "name": "Juice", …}, "default": false, "order": "1", "amount": "10",
#      "currency": {"@type": "currency", "identifiers": {"key": "e690…", "currencyCode": "SEK"}}, "includesTax": true}]}]}

# The products that have option groups
GET /v1/products~where(optionGroups/count>0)~just(name)
# -> [{"@type": "product", "name": "Lunch menu"}]
```

- **The list is written whole.** A written list replaces the stored one: a group is kept when its `name` matches, an option when its `product` matches, and what is left out is removed. `[]` clears the node's groups. Write the list on the node; a group and an option have no identifiers of their own
- **Not in the default body.** Ask with `~with(optionGroups)`, `~just(optionGroups)` or `GET …/optionGroups`. `~where(name=Drink)` works on the list
- Numbers are taken as numbers or as strings and read back as strings (`"1"`, `"10"`). An option without `amount` reads without `amount` and `currency`
- An option's `currency` is a currency reference: it is read only with a scope that reads currencies (`geo:read`), and a write that names one needs that scope too

Refusals, all `400` with the text under `details`. Several findings come in one text, separated by a space; a group without a name is called `Option group`.

| Request | `details` |
|---|---|
| Two groups of one name | `Option group names must be unique.` |
| `min` below 0, `max` below `min` or below 1, a `min` or `max` that is no whole number | `<name>: min must be 0 or more and max at least min and at least 1.` |
| One product as two options of a group | `<name>: an option is listed twice.` |
| `max` above the number of options | `<name>: allows <max> choices but has <n> options.` |
| The number of options with `default: true` is outside `min` to `max`, so a group with `min` 1 needs a default | `<name>: preselect between <min> and <max> options.` |
| An option without `product` | `Missing or invalid member 'undefined' of the input object. Expected object of type product` |
| An `amount` without `currency` | `Missing or invalid member 'undefined' of the input object. Expected object of type currency` |
| An option with a `currency`, under `products:write` without `geo:read` | `Could not establish an identity of type currency from {"identifiers":{"currencyCode":"SEK"}}` |

---

## Publishing to a Sales Channel

A product or a product family is assigned to sales channels, and in each it has a publishing status. `salesChannelRelations` holds one relation for each sales channel the node is assigned to:

| Member | Description |
|---|---|
| `salesChannel` | "The sales channel the product/family is assigned to" |
| `publishingStatus` | `Draft`, `Ready`, `Published` or `Unpublished` |

`products:read` reads the relations with each channel's identifiers and name, and `products:write` writes them, though `/v1/sales-channels` itself is under `admin`. One relation is addressed by its sales channel: `…/salesChannelRelations/{sales channel id}`. The list is not in the default body.

```bash
# Assign: a PUT of the relation. Draft unless the body says Ready or Published
PUT /v1/products/com.example.sku=HIKING-BOOTS/salesChannelRelations/com.example.channelId=webshop
{}
# -> 200
# {"@type": "product sales channel relation",
#  "salesChannel": {"@type": "sales channel", "identifiers": {"key": "ddda…", "com.example.channelId": "webshop"}, "name": "Webshop"},
#  "publishingStatus": "Draft"}

# A step the status does not take
PATCH /v1/products/com.example.sku=HIKING-BOOTS/salesChannelRelations/com.example.channelId=webshop
{"publishingStatus": "Unpublished"}
# -> 409 "The publishing status cannot change from Draft to Unpublished."

# Draft to Ready, at the member's own address; then Ready to Published
PUT /v1/products/com.example.sku=HIKING-BOOTS/salesChannelRelations/com.example.channelId=webshop/publishingStatus
"Ready"
# -> 200 "Ready"
PATCH /v1/products/com.example.sku=HIKING-BOOTS/salesChannelRelations/com.example.channelId=webshop
{"publishingStatus": "Published"}
# -> 200, "publishingStatus": "Published"

# Assign to a second channel through the list, as Ready
POST /v1/products/com.example.sku=HIKING-BOOTS/salesChannelRelations
[{"salesChannel": {"identifiers": {"com.example.channelId": "app"}}, "publishingStatus": "Ready"}]

# Unassign
DELETE /v1/products/com.example.sku=HIKING-BOOTS/salesChannelRelations/com.example.channelId=app
# -> {"deletedCount": 1, "info": "Deleted 1 items"}
```

**The seven steps.** A status moves from `Draft` to `Ready`, from `Draft` to `Published`, from `Ready` to `Published`, from `Published` to `Unpublished`, and from `Ready`, `Published` or `Unpublished` back to `Draft`. Every other step answers `409`. Writing the status a relation has answers `200`.

- A `PUT` of a relation assigns the node to the channel; a `DELETE` takes the assignment away. Both show in the `salesChannels` list of the node
- A `POST` to the list adds, and a relation named again keeps its status. `{"remove": [{"salesChannel": …}]}` unassigns. A list in the node's body adds and updates and removes nothing
- **An assignment made through `salesChannels` has no status.** Its relation reads without `publishingStatus`, and the only status it can be given is `Draft`
- **A family's relations are its own.** Its variants do not read them: write the relations on the node that is to be published

| Request | Answer |
|---|---|
| A step that is not one of the seven | `409` `The publishing status cannot change from <current> to <value>.` |
| Another status than `Draft` on an assignment without a status | `409` `A product without a publishing status in the sales channel can only be set to Draft.` |
| `null` as the status | `400` `The publishing status of an assigned product cannot be cleared.` |
| A status that is none of the four | `400`, the coercion text |
| A sales channel that does not exist | `404` for the `PUT` of the relation; `400` `Found no matching 'product sales channel relation' using this index. Check identifiers.` in a list. No sales channel is made |

A `GET` of a relation the node does not have answers `200` `null`. Which of a node's images show in which channel is on the image relation: see [Images: Rank and Sales Channels](#images-rank-and-sales-channels).

---

## Cross-References

`xrefs` on a product node holds six lists of related product nodes: `compatibles`, `alternatives`, `upsales`, `accessories`, `spareParts` and `replacements`. Each is written and read the same way: a list in the node's body adds, `{"remove": […]}` takes away, a `POST` to `…/xrefs/{kind}` adds one, and a `DELETE` of one element takes it away. The scopes are `products:read` and `products:write`.

```bash
PATCH /v1/products/com.example.sku=PAINT-WHITE-1L
{"xrefs": {
  "accessories": [{"identifiers": {"com.example.sku": "BRUSH"}}, {"identifiers": {"com.example.sku": "TAPE"}}],
  "spareParts": [{"identifiers": {"com.example.sku": "LID"}}],
  "replacements": [{"identifiers": {"com.example.sku": "PAINT-WHITE-1L-V2"}}]}}
# -> 200

GET /v1/products/com.example.sku=PAINT-WHITE-1L/xrefs
# -> {"@type": "product node xrefs", "compatibles": [], "alternatives": [], "upsales": [],
#     "accessories": [{"@type": "product", "identifiers": {…, "com.example.sku": "BRUSH"}, "name": "Brush", "gtin": [], "status": "Active"},
#                     {"@type": "product", …, "name": "Masking tape", …}],
#     "spareParts": [{"@type": "product", …, "name": "Lid", …}],
#     "replacements": [{"@type": "product", …, "name": "Wall paint white 1 l, new recipe", …}]}

# Take one away, and add one
DELETE /v1/products/com.example.sku=PAINT-WHITE-1L/xrefs/spareParts/com.example.sku=LID
# -> {"deletedCount": 1, "info": "Deleted 1 items"}
POST /v1/products/com.example.sku=PAINT-WHITE-1L/xrefs/spareParts
{"identifiers": {"com.example.sku": "LID"}}
# -> 201

PATCH /v1/products/com.example.sku=PAINT-WHITE-1L
{"xrefs": {"accessories": {"remove": [{"identifiers": {"com.example.sku": "TAPE"}}]}}}
```

A cross-reference has one direction: the node that is named gets none back, so `BRUSH` above reads six empty lists. Removing a cross-reference removes no product.

---

## Notes and Picking Instructions

Three texts on a product are easy to mix up. All are left out of the default body, and each takes a `PUT` and a `DELETE` at its own address.

| Member | On | What it is |
|---|---|---|
| `globalNotes` | every product node | "Free-text notes on this product node, the global notes of the back office" |
| `pickingInstructions` | product, family | The picking instructions the back office shows. Read, the text in effect: the node's own, else its family's. Written, the node's own; `null` clears it and the family's shows again |
| `notesForPicking` | every product node | Warehouse picking notes. Stored apart from `pickingInstructions`: writing one leaves the other unchanged |

```bash
# A family with picking instructions; a variant reads them
POST /v1/product-families
[{"identifiers": {"com.example.familyId": "WALL-PAINT"}, "name": "Wall paint", "pickingInstructions": "Keep upright."}]

GET /v1/products/com.example.sku=PAINT-WHITE-1L~just(pickingInstructions,notesForPicking)
# -> {"@type": "product", "pickingInstructions": "Keep upright.", "notesForPicking": null}

# The variant's own text, and back to the family's
PATCH /v1/products/com.example.sku=PAINT-WHITE-1L
{"pickingInstructions": "Top shelf."}
GET /v1/products/com.example.sku=PAINT-WHITE-1L~just(pickingInstructions)
# -> {"@type": "product", "pickingInstructions": "Top shelf."}
PATCH /v1/products/com.example.sku=PAINT-WHITE-1L
{"pickingInstructions": null}
GET /v1/products/com.example.sku=PAINT-WHITE-1L~just(pickingInstructions)
# -> {"@type": "product", "pickingInstructions": "Keep upright."}

PUT /v1/products/com.example.sku=PAINT-WHITE-1L/globalNotes
"Fragile lid."
# -> 200 "Fragile lid."
```

`~where` goes by the text in effect: `/v1/products~where(pickingInstructions=Keep upright.)` finds a variant by its family's text. A value that is no text is a coercion `400`. A product group has no `pickingInstructions`: a write of it there answers `200` and stores nothing.

---

## Copy Templates

A product copy template says what a copy of a product takes with it: "its suppliers, manufacturers, packages, images, identifiers, prices and property values. The back office offers the templates of the user's organization when a product is copied." The API stores the templates at `/v1/product-copy-templates`, read under `products:read` and written under `products:write`. Copying a product is a function of the back office: no route of the API copies one.

| Member | Values | Description |
|---|---|---|
| `name` | text | "The name of the template" |
| `owner` | reference | "The organization that owns the template. Defaults to the caller's organization on creation, and cannot be cleared". Read only with a scope that reads companies |
| `appliesTo` | reference | "The product node whose products the template is meant for; null for a template meant for any product" |
| `copySuppliers`, `copyManufacturers` | `All`, `PrimaryOnly`, `None` | Which of the product's suppliers, and manufacturers, the copy gets |
| `copyPackages`, `copyImages`, `copyIdentifiers` | `All`, `None` | Whether the copy gets the product's packages, images, identifiers |
| `copyPurchasePrices`, `copySalesPrices` | `All`, `Current`, `CurrentAndFuture`, `None` | Which of the product's purchase prices, and sales prices, the copy gets |
| `copyProductProperties` | `All`, `None`, `Select` | "Which values of the product's properties the copy gets; `Select` takes those of `selectedProductProperties`" |
| `copyInstanceProperties` | `All`, `None`, `Select` | The same for instance properties, with `selectedInstanceProperties` |
| `selectedProductProperties`, `selectedInstanceProperties` | list of qualified names | "Written as a whole list; null or an empty list clears it". Read sorted |

```bash
POST /v1/product-copy-templates
[{"identifiers": {"com.example.templateId": "standard-copy"}, "name": "Standard copy",
  "owner": {"identifiers": {"com.example.companyId": "COMPANY-A"}},
  "appliesTo": {"identifiers": {"com.example.groupId": "CLOTHING"}},
  "copySuppliers": "PrimaryOnly", "copyManufacturers": "All", "copyPackages": "None",
  "copyImages": "All", "copyIdentifiers": "None",
  "copyPurchasePrices": "Current", "copySalesPrices": "CurrentAndFuture",
  "copyProductProperties": "Select", "copyInstanceProperties": "None",
  "selectedProductProperties": ["Product::xSeason", "Product::xMaterial"]}]
# -> 200

GET /v1/product-copy-templates/com.example.templateId=standard-copy
# -> {"@type": "product copy template", "identifiers": {"key": "b9ba…", "com.example.templateId": "standard-copy"},
#     "name": "Standard copy",
#     "owner": {"@type": "company", "identifiers": {…}, "name": "Acme AB"},
#     "appliesTo": {"@type": "product group", "identifiers": {…}, "name": "Clothing"},
#     "copySuppliers": "PrimaryOnly", "copyManufacturers": "All", "copyPackages": "None", "copyImages": "All",
#     "copyIdentifiers": "None", "copyPurchasePrices": "Current", "copySalesPrices": "CurrentAndFuture",
#     "copyProductProperties": "Select", "copyInstanceProperties": "None",
#     "selectedProductProperties": ["Product::xMaterial", "Product::xSeason"], "selectedInstanceProperties": []}

# One owner's templates
GET /v1/product-copy-templates~where(owner/identifiers/com.example.companyId=COMPANY-A)~just(name)
# -> [{"@type": "product copy template", "name": "Standard copy"}]
```

A plain `GET` holds every member that has a value. `null` clears a mode. `DELETE` removes the template (`deletedCount: 1`), and its id then reads `null`.

| Request | Answer |
|---|---|
| No `owner`, with a key that is bound to no organization | `400` `A product copy template needs an owner: name one in "owner", or call with a credential bound to an organization.` |
| `owner` `null` | `400` `A product copy template needs an owner.` |
| A mode that is none of its values | `400`, the coercion text |
| A selected property that does not exist | `400` `Property '<name>' not found.` |
| A `null` entry in a selected list | `400` `A selected property is named by its qualified name.` |
| A `POST` at `…/selectedProductProperties` | `400`, the coercion text: write the list in the template's body |

---

## Age Restrictions

An age restriction is "Age restriction category for purchasing products (e.g., Alcohol, Tobacco). Defines default minimum/maximum ages that apply unless overridden for a specific jurisdiction." A product group node names one in `ageRestriction` ([Product Group Nodes](#product-group-nodes)); what a lane does with a restricted line is in [POS Carts → Age control](pos-carts.md#age-control). The restrictions are at `/v1/age-restrictions`, read under `products:read` and written under `products:write`.

| Member | Type | Description |
|---|---|---|
| `name` | string | "Name of the restriction category (e.g., 'Alcohol', 'Tobacco')" |
| `defaultMinimum` | decimal | "Default minimum age in years, used when no jurisdiction override exists." |
| `defaultMaximum` | decimal | "Default maximum age in years, used when no jurisdiction override exists." A restriction written without one reads `"0"` |
| `overrides` | age restriction override[] | "Jurisdiction-specific overrides for this restriction." In a plain `GET` |

An age restriction override is "Jurisdiction-specific override for an age restriction. When a product with an age restriction is sold, the system checks for an override matching the store's jurisdiction."

| Member | Type | Description |
|---|---|---|
| `jurisdiction` | country reference | "The country/jurisdiction where this override applies." Read and written only by a key that reads countries, such as one with `geo:read` |
| `minimum` | decimal | "Minimum age in years for this jurisdiction." |
| `maximum` | decimal | "Maximum age in years for this jurisdiction." An override written without one reads `"0"` |

```bash
# A restriction with one override
PUT /v1/age-restrictions/com.example.restrictionId=alcohol
{"name": "Alcohol", "defaultMinimum": "18",
 "overrides": [{"identifiers": {"com.example.overrideId": "alcohol-dk"},
                "jurisdiction": {"identifiers": {"countryCode": "DK"}}, "minimum": "16"}]}
# -> 200
# {"@type": "age restriction", "identifiers": {"@type": "common identifiers", "key": "…", "com.example.restrictionId": "alcohol"},
#  "name": "Alcohol", "defaultMinimum": "18", "defaultMaximum": "0",
#  "overrides": [{"@type": "age restriction override",
#                 "identifiers": {"@type": "common identifiers", "key": "…", "com.example.overrideId": "alcohol-dk"},
#                 "jurisdiction": {"@type": "country", "identifiers": {"@type": "country identifiers", "key": "…", "countryCode": "DK"}, "name": "Denmark"},
#                 "minimum": "16", "maximum": "0"}]}

GET /v1/age-restrictions/com.example.restrictionId=alcohol/overrides~count
# -> 200  1
```

The same `PUT` sent again answers `200` and the restriction still has one override; so does the body with `"@if": "$this"` in it.

**The overrides of a restriction** are in `overrides` of its read and listed at `/v1/age-restrictions/{id}/overrides`. One more is added with a `POST` to that list, or with `{"overrides": {"add": [ … ]}}` in a `PATCH` of the restriction.

**One override** is addressed by its key or by an identifier of yours, below its restriction or at `/v1/age-restriction-overrides`:

```bash
GET /v1/age-restrictions/com.example.restrictionId=alcohol/overrides/com.example.overrideId=alcohol-dk
GET /v1/age-restriction-overrides/com.example.overrideId=alcohol-dk
# -> 200, both
# {"@type": "age restriction override", "identifiers": {"@type": "common identifiers", "key": "…", "com.example.overrideId": "alcohol-dk"},
#  "jurisdiction": {"@type": "country", "identifiers": {"@type": "country identifiers", "key": "…", "countryCode": "DK"}, "name": "Denmark"},
#  "minimum": "16", "maximum": "0"}

PATCH /v1/age-restrictions/com.example.restrictionId=alcohol/overrides/com.example.overrideId=alcohol-dk
{"minimum": "17"}
# -> 200, the override with "minimum": "17"

DELETE /v1/age-restrictions/com.example.restrictionId=alcohol/overrides/com.example.overrideId=alcohol-dk
# -> 200 {"deletedCount": 1, "info": "Deleted 1 items"}
```

- **A `DELETE` below the restriction takes the override out of its list.** The restriction's `overrides` and the count are one shorter. The override still reads at `/v1/age-restriction-overrides/{id}`.
- **A `DELETE` at `/v1/age-restriction-overrides/{id}` removes nothing.** It answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the override stays in its restriction's list.
- **`jurisdiction` needs a key that reads countries.** Under `products:read` alone an override reads without `jurisdiction`: `{"@type": "age restriction override", "identifiers": {…}, "minimum": "16", "maximum": "0"}`. Under `products:write` alone a `PATCH` with `minimum` and `jurisdiction` answers `200` and stores `minimum` only.
- **A write under `products:read` alone answers `200` and stores nothing**, as on every read-only scope ([gotcha 41](../common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)).

---

## Dangerous Goods

A product's dangerous good, its net content (`netVolume`, `netMass`), its `fireCategory`, the hazard classes with their order limit and the fire permit of a site are described in [Working with Dangerous Goods](dangerous-goods.md).

---

## Endpoint Matrix

### When to Use What

| Goal | Method | Endpoint | Notes |
|------|--------|----------|-------|
| List products | GET | `/v1/products~take(50)` | Paginate with `~skip` |
| Get single product | GET | `/v1/products/{id}` | Use identifier |
| Get with expansions | GET | `/v1/products/{id}~with(prices,categories)` | Add needed fields |
| Create product | POST | `/v1/products` | Returns created product |
| Create or update | PUT | `/v1/products/{id}` | Upsert by identifier |
| Update product | PATCH | `/v1/products/{id}` | Partial update |
| Delete product | DELETE | `/v1/products/{id}` | **No-op**, and the response says so (`deletedCount: 0`) — use a status change instead |
| Retire product | PATCH | `/v1/products/{id}` | Use `{"status": "Inactive"}` to retire |
| Find by GTIN | GET | `/v1/products~where(gtin~any(=...))~first` | Use ~where, not indexer |
| Find by PLU | GET | `/v1/products~where(plu~any(=...))~first` | Use ~where |
| Get categories | GET | `/v1/products/{id}/categories` | Product's categories |
| Assign category | POST | `/v1/products/{id}/categories` | Add to category |
| Get stock levels | GET | `/v1/products/{id}~with(stockLevels)` | Inventory across locations |
| Get prices | GET | `/v1/products/{id}/prices` | Product's prices |

---

## Finder and Indexing Patterns

### Pagination with Operators

```bash
# First page
GET /v1/products~orderBy(name)~take(100)

# Next page
GET /v1/products~orderBy(name)~skip(100)~take(100)

# Count total
GET /v1/products~count

# First match
GET /v1/products~where(status=Active)~first
```

### Pagination with Query Parameters

```bash
# First page
GET /v1/products?orderby=name&limit=100

# Next page
GET /v1/products?orderby=name&offset=100&limit=100
```

> **Note:** You can mix operators and query parameters. The path operators run first, in the order written; the query parameters are then added after them in this order: `format` -> `where` -> `orderBy` -> `fields` -> `skip` -> `take` -> `simpleJust`. So `~take(2)?orderby=name` takes two and then sorts them; to sort first, write the sort in the path or the limit as `?limit=`. For example, `~orderBy(name)?limit=10` is valid and normalizes to `~orderBy(name)~take(10)`.

### Projections

```bash
# Include specific fields
GET /v1/products~with(prices,categories,stockLevels)

# Include all fields
GET /v1/products/com.example.sku=PROD-001~withAll

# Exclude fields
GET /v1/products~without(gtin,status)

# Only specific fields
GET /v1/products~just(identifiers,name,status)
```

### Deep Indexing

```bash
# Access by external identifier
GET /v1/products/com.example.sku=PROD-001

# Access nested property
GET /v1/products/com.example.sku=PROD-001/name

# Access array element
GET /v1/products/com.example.sku=PROD-001/gtin/0

# Access last element
GET /v1/products/com.example.sku=PROD-001/gtin/-1

# Sub-collection count
GET /v1/products/com.example.sku=PROD-001/categories/count
```

---

## Error Handling and Validation

### Common 4xx Errors

| Status | Cause | Resolution |
|--------|-------|------------|
| 400 | Invalid request body | Check JSON syntax and field types |
| 400 | Invalid identifier format | Use `com.example.<name>` format |
| 404 | A `PATCH` at an identifier no product has | Verify the identifier exists. A `GET` there answers `200` `null` |
| 409 | A `POST` of one object that carries an identifier a product already has | Nothing is changed. Send it in a list (`[{…}]`), or `PUT` it at its address: both answer `200` and update that product, and no duplicate is made. See [Overview → A `POST` of One Object Creates, a `POST` of a List Creates or Updates](../overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates) |

> **Warning:** No member is required: a `POST` of `{}` makes a product named `Unnamed product` with only a `key`. A product without `identifiers` can be found by its `key` only, and one without `name` is called `Unnamed product`.

### Validation Rules

1. **Identifiers must be namespaced:**
   ```bash
   # WRONG
   {"identifiers": {"sku": "..."}}

   # RIGHT
   {"identifiers": {"com.example.sku": "..."}}
   ```

2. **Status must be valid:**
   ```bash
   # Valid values: "Active", "Inactive", "Pending"
   {"status": "Active"}
   ```

3. **GTIN format:**
   ```bash
   # GTINs are strings, typically 8-14 digits
   {"gtin": ["7312345678909"]}
   ```

4. **VAT class reference:**
   ```bash
   # Reference by the pack's id, under com.heads.cid (the pack ships thirteen)
   {"vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}}
   ```
   A reference to an identifier that names no class does not fail: it creates an empty VAT class with that identifier and puts the product in it, where no VAT rule applies, so the product cannot be sold. Check the spelling against `GET /v1/vat-classes`.

### Preconditions

- `DELETE /v1/products/{id}` removes nothing. It answers `200 {"deletedCount": 0, "info": "Nothing happened"}` even from a token holding `write:api`, so the response confirms the no-op rather than leaving you to check — see [What a `DELETE` reports](../overview.md#what-a-delete-reports). To retire a product, use `PATCH` with `{"status": "Inactive"}` instead.
- Status changes to `Inactive` preserve historical data and keep the product available for order history/reporting
- A product with no VAT class, own or inherited, cannot be sold (400 `No VAT rate applies to …`) — see [VAT classes](vat.md#vat-classes)

---

## Integration Playbook: Catalog Sync

This section provides a phased approach to building a catalog integration.

### Phase 1: Foundation

**Checkpoint:** Categories exist and the VAT area is installed

```bash
# 1. Install the VAT area (one request, idempotent)
POST /v1/vat-areas
[{"identifiers": {"com.heads.cid": "vat-area-se"}}]
# the thirteen pack classes come with it; assign them with vatClass on groups or products

# 2. Create category structure
POST /v1/product-categories
{ "identifiers": {"com.example.catId": "ROOT"}, "name": "All Products" }

POST /v1/product-categories
{ "identifiers": {"com.example.catId": "ELECTRONICS"}, "name": "Electronics" }

# Link ELECTRONICS as child of ROOT via childCategories collection
POST /v1/product-categories/com.example.catId=ROOT/childCategories
{ "identifiers": {"com.example.catId": "ELECTRONICS"} }
```

### Phase 2: Products

**Checkpoint:** Products created with proper identifiers and VAT

```bash
# 3. Create products using PUT for upsert
PUT /v1/products/com.example.sku=PROD-001
{
  "name": "Product Name",
  "status": "Active",
  "gtin": ["7312345678909"],
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}

# 4. Assign to categories
POST /v1/products/com.example.sku=PROD-001/categories
{"category": {"identifiers": {"com.example.catId": "ELECTRONICS"}}}
```

### Phase 3: Pricing

**Checkpoint:** Products have prices for sellers

```bash
# 5. Create prices (see Prices guide for details)
# Set amount and currency; products names what the price is for, sellers who sells at it.
# buyers, from and to may be left out: see Prices
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-PRICE"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "buyers": [],
  "amount": "99.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}
```

### Phase 4: Stock

**Checkpoint:** Initial stock levels recorded

```bash
# 6. Record initial stock (see Stock guide)
POST /v1/stock-adjustments
{
  "timestamp": "2024-12-15T00:00:00Z",
  "owner": {"identifiers": {"com.example.storeId": "STORE-001"}},
  "items": [{
    "product": {"identifiers": {"com.example.sku": "PROD-001"}},
    "place": {"identifiers": {"com.example.stockPlaceId": "STORE-001-STOCK"}},
    "reason": {"identifiers": {"com.example.reasonId": "INITIAL"}},
    "quantity": 100
  }]
}
```

### Phase 5: Verification

```bash
# Verify product with all expansions
GET /v1/products/com.example.sku=PROD-001~with(prices,categories,stockLevels)

# Expected: the product with its price, its category and, under `stockLevels`, one row per store;
# the store of phase 4 reads 100
```

---

## Case Study: Full Product Lifecycle

This case study demonstrates creating a mobile device product end-to-end, from initial creation through stock and order.

### Step 1: Create the Device Product

```bash
POST /v1/products
{
  "identifiers": {"com.example.sku": "GALAXY-S24"},
  "name": "Samsung Galaxy S24",
  "status": "Active",
  "instanceType": "MobileDevice",
  "gtin": ["8806095070568"],
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}},
  "promotionTitle": {"en-US": "Latest Galaxy Flagship"},
  "keywords": "samsung galaxy s24 android smartphone"
}

# Response:
{
  "@type": "product",
  "identifiers": {
    "key": "abc123...",
    "com.example.sku": "GALAXY-S24"
  },
  "name": "Samsung Galaxy S24",
  "status": "Active",
  "gtin": ["8806095070568"],
  "promotionTitle": {"@type": "localized text", "en-US": "Latest Galaxy Flagship"},
  "instanceType": "MobileDevice",
  "vatClass": {…},
  "keywords": "android galaxy s24 samsung smartphone"
}
```

A create answers the members it was sent beside the essential ones. `keywords` is stored as its words in alphabetical order, and a later `~just(keywords)` reads the sorted text too.

### Step 2: Create Associated Plan

```bash
POST /v1/products
{
  "identifiers": {"com.example.sku": "PLAN-5G-UNLIMITED"},
  "name": "5G Unlimited Plan",
  "status": "Active",
  "instanceType": "MobilePlan",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

### Step 3: Set Up Pricing

```bash
# Device price
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "GALAXY-S24-PRICE"},
  "products": [{"identifiers": {"com.example.sku": "GALAXY-S24"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "buyers": [],
  "amount": "7999.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}

# Plan price
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PLAN-5G-PRICE"},
  "products": [{"identifiers": {"com.example.sku": "PLAN-5G-UNLIMITED"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "buyers": [],
  "amount": "399.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}
```

### Step 4: Stock the Device

The owner of an adjustment is the owner of the places its rows name, here the store.

```bash
POST /v1/stock-adjustments
{
  "timestamp": "2024-12-15T09:00:00Z",
  "owner": {"identifiers": {"com.example.storeId": "STORE-001"}},
  "items": [{
    "product": {"identifiers": {"com.example.sku": "GALAXY-S24"}},
    "place": {"identifiers": {"com.example.stockPlaceId": "STORE-001-STOCK"}},
    "reason": {"identifiers": {"com.example.reasonId": "RECEIVED"}},
    "quantity": 10
  }]
}
```

### Step 5: Create Order with IMEI Tracking

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-2024-001"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.personId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "GALAXY-S24"}},
      "productInstances": [{"serialNumber": "352916109123456"}]
    },
    {
      "product": {"identifiers": {"com.example.sku": "PLAN-5G-UNLIMITED"}},
      "productInstances": [{"domain": {"device": {"serialNumber": "352916109123456"}}}]
    }
  ]
}
```

### Step 6: Verify Final State

```bash
# Product with full context
GET /v1/products/com.example.sku=GALAXY-S24~with(prices,stockLevels)

# Order with items
GET /v1/trade-orders/com.example.orderId=ORD-2024-001~with(items)
```

---

## Business Rules and Pitfalls

### Critical Rules

1. **GTIN lookup uses `~where`, not direct indexer:**
   ```bash
   # WRONG - treats GTIN as identifier
   GET /v1/products/gtin=7312345678909

   # RIGHT - filters products by GTIN
   GET /v1/products~where(gtin~any(=7312345678909))~first
   ```

2. **Namespaced identifiers are required:**
   ```bash
   # WRONG - bare key
   {"identifiers": {"sku": "..."}}

   # RIGHT - namespaced key
   {"identifiers": {"com.example.sku": "..."}}
   ```

3. **Localized and extended fields require `~with`:**
   ```bash
   GET /v1/products/...~with(promotionTitle,plu,hidden)
   ```

4. **Query param and operator mixing is supported:**
   ```bash
   # Valid: the path operators run first, the query parameters are added after them
   GET /v1/products~orderBy(name)?limit=10

   # Order of the query parameters: format -> where -> orderBy -> fields -> skip -> take -> simpleJust
   # The above runs as: ~orderBy(name)~take(10)

   # Also valid
   GET /v1/products~orderBy(name)~take(10)
   GET /v1/products?orderby=name&limit=10
   ```

5. **VAT inheritance:**
   - `vatClass` reads the class in effect: the product's own, else the nearest ancestor's
   - Set it on the group once and let the products inherit; set it on a product to override
   - A product with no class, own or inherited, cannot be sold
   - `maxDiscountPercentage` is inherited the same way — see [Maximum Discount Percentage](#maximum-discount-percentage-maxdiscountpercentage)

6. **Instance type is on product, not order:**
   - Set `instanceType: "MobileDevice"` when creating the product
   - Order items reference the product; `imei` tracking depends on product's instanceType

### Common Mistakes

| Mistake | Result | Fix |
|---------|--------|-----|
| Bare identifier keys | `400` `failed coercion` for most bare keys; `id`, `url` and `code` answer `200`, drop the identifier and make a new object on every repeat | Use `com.example.<name>` format |
| Direct GTIN indexing | `404` | Use `~where(gtin~any(=...))~first` |
| Missing `~with` for PLU | No `plu` in the answer | Add `~with(plu)` |
| Wrong instance type | Order validation fails | Check product's instanceType |

---

## Related Guides

- [From a Family to Its Variants](../../guide/examples/product-variants.md) - Dimensions, a family, `ensureVariants`, SKUs and GTINs, step by step
- [Prices](prices.md) - Price creation, validity periods, seller/buyer scoping
- [VAT](vat.md) - VAT classes, areas and rules, prices including VAT, net/gross formulas
- [Orders](orders.md) - Using products in trade orders, IMEI tracking
- [Stock](stock.md) - Inventory management, stock places
- [Assortments](assortments.md) - Assortment owners, contexts, what makes a product show up and sell
- [Dangerous Goods](dangerous-goods.md) - Hazard classes, a product's net content and fire category, fire permits
- [Customers](customers.md) - Agent-product relationships
- [Receipts](../receipts.md) - Completed transactions with products
