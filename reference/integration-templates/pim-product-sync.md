# PIM Integration Guide: Product Catalog Synchronization

**Scopes:** `products:write` (products, families, groups, categories, VAT areas), `prices:write` (prices), `media:write` (images and files), `labels:write` (labels), `elements` (properties of products), `supply-chains:write` (companies, stores), `geo:write` (currencies), `advanced` (the sync webhook), `admin` (the webhook's OAuth2 client, and naming it on the webhook); the tables are in [Credentials](../credentials.md#scope-names).

This guide provides a comprehensive template for integrating CommerceOS with a Product Information Management (PIM) system. It covers full and incremental catalog sync, category hierarchies, pricing, media handling, multi-channel assortments, and operational patterns for production deployments.

---

## Executive Summary

Product catalog synchronization is the foundation of retail operations. When your PIM and CommerceOS share accurate, up-to-date product information, you unlock:

- **Consistent customer experience** — Same product info across POS, webshop, and mobile
- **Operational efficiency** — Single source of truth eliminates manual data entry
- **Dynamic pricing** — Time-based and channel-specific pricing flows from PIM
- **Inventory accuracy** — Stock levels tied to correct products
- **Compliance** — VAT classes and regulatory info flow through the entire stack

This guide provides a production-ready integration template with copy-paste payloads, sync patterns, and operational guidance.

---

## Table of Contents

1. [Business Value and ROI](#business-value-and-roi)
2. [Data Model Overview](#data-model-overview)
3. [Identifier Strategy](#identifier-strategy)
4. [Integration Architecture](#integration-architecture)
5. [Phase 1: Foundation Setup](#phase-1-foundation-setup)
6. [Phase 2: Full Catalog Sync](#phase-2-full-catalog-sync)
7. [Phase 3: Incremental Updates](#phase-3-incremental-updates)
8. [Phase 4: Pricing Synchronization](#phase-4-pricing-synchronization)
9. [Phase 5: Multi-Channel Assortments](#phase-5-multi-channel-assortments)
10. [Media and Asset Handling](#media-and-asset-handling)
11. [VAT and Currency Configuration](#vat-and-currency-configuration)
12. [Error Handling and Recovery](#error-handling-and-recovery)
13. [Backfill and Replay Patterns](#backfill-and-replay-patterns)
14. [Production Checklist](#production-checklist)
15. [Copy-Paste Payload Reference](#copy-paste-payload-reference)

---

## Business Value and ROI

### Quantifiable Benefits

| Benefit | Impact | How CommerceOS Enables It |
|---------|--------|---------------------------|
| **Reduced time-to-shelf** | 60-80% faster product launches | Bulk upsert via NDJSON, one object per line |
| **Price accuracy** | Near-zero pricing errors | Validity-windowed prices with seller/currency scoping |
| **Channel consistency** | Same data across all touchpoints | Assortment contexts per owner/channel |
| **Stock-product alignment** | Eliminated "ghost inventory" | Product identifiers link to stock places |
| **Tax compliance** | Correct VAT on every transaction | VAT classes are inherited from product groups |

### Integration Cost vs Value

The investment in proper PIM integration pays off through:

1. **Launch velocity** — New products reach POS in minutes, not days
2. **Error reduction** — Automated sync eliminates manual keying errors
3. **Pricing agility** — Flash sales and promotions activate instantly
4. **Audit trail** — Clear identifier linkage for compliance

---

## Data Model Overview

### Product Node Hierarchy

CommerceOS organizes catalog data in a flexible hierarchy:

```
Product Node (base type)
  ├── Product (sellable items) ────────────► /v1/products
  ├── Product Family (variant containers) ──► /v1/product-families
  ├── Product Group (hierarchical) ─────────► /v1/product-groups
  ├── Product Set (bundles) ────────────────► /v1/product-sets
  └── Product Category (browsing) ──────────► /v1/product-categories
```

### Key Entities for PIM Sync

| Entity | Collection | Description | PIM Equivalent |
|--------|------------|-------------|----------------|
| Product | `/v1/products` | Sellable SKU | SKU, Item |
| Product Family | `/v1/product-families` | Variant container | Style, Base Product |
| Product Group | `/v1/product-groups` | Organizational hierarchy | Collection, Line |
| Product Category | `/v1/product-categories` | Browsing structure | Category, Department |
| Price | `/v1/prices` | Amount (net, or gross with `includesTax`) + validity | Price List Entry |
| VAT class | `/v1/vat-classes` | Product classification the VAT rules key on | Tax Class |
| Label | `/v1/labels` | Custom tags | Attribute, Tag |

### Product Fields

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | object | Namespaced external IDs |
| `name` | string | Product display name |
| `status` | string | `Active`, `Inactive`, `Pending` |
| `gtin` | string[] | Barcode numbers (EAN, UPC) |
| `plu` | string[] | Price look-up codes |
| `instanceType` | string | The first of the product's instance types (e.g., `MobileDevice`); a product sent without one reads `PhysicalObject` |
| `instanceProperties` | object | The properties of the product's instance type, written by qualified name (e.g., `MobileDevice::storage`, `MobileDevice::color`) |
| `attributes` | object | The product's values for the properties defined on products, by qualified name (e.g., `Product::xSize`, `Product::xColour`); `~with(attributes)` |
| `vatClass` | reference | The product's VAT class, own or inherited; not in the default read (`~with(vatClass)`) |
| `vatRates` | array (read-only) | Treatment and rate per VAT area, `~with(vatRates)` |
| `parentGroup` | reference | Parent product group |
| `promotionTitle` | localized | Customer-facing title |
| `promotionDescription` | localized | Marketing description |
| `receiptText` | localized | Receipt line text |
| `keywords` | string | Search keywords. Read back as the distinct words in alphabetical order |

### Product Status Lifecycle

```
[New Product] → Pending → Active → Inactive
                   ↑         ↓
                   └─────────┘ (can reactivate)
```

A product sent without `status` is `Active`; send `"status": "Pending"` for a product that is to wait.

| Status | Description | Visibility |
|--------|-------------|------------|
| `Pending` | Draft, not yet published | Hidden from POS/webshop |
| `Active` | Available for sale | Visible and sellable |
| `Inactive` | Discontinued | Hidden, preserved for history |

---

## Identifier Strategy

### Recommended: Multi-Identifier Approach

Store PIM ID, GTIN, and any other business identifiers:

```json
{
  "identifiers": {
    "com.acme.pim-id": "PIM-PROD-00012345",
    "com.acme.sku": "SKU-WIDGET-BLU-M",
    "com.acme.gtin": "7312345678909"
  }
}
```

### Namespace Convention

Use reverse-domain notation based on your actual domain:

| Your Domain | Namespace Prefix | Example |
|-------------|------------------|---------|
| `acme.com` | `com.acme.` | `com.acme.pim-id` |
| `retailcorp.se` | `se.retailcorp.` | `se.retailcorp.item-code` |

> **Check the segment count before you commit to a namespace — this one is expensive to get wrong.** A key is recognised only if it is **exactly three** dot-separated segments, so `com.acme.pim-id` works and `com.acme.pim.id` does not. Two shapes reach four segments without looking wrong: nesting a namespace a level deeper (`com.acme.products.id`), and reversing a country-code domain, where the domain alone spends all three (`acme.co.uk` → `uk.co.acme.` leaves nothing to name the identifier with — use `uk.co-acme.pimId` or `com.acme.pimId`).
>
> A key outside that shape is **refused with `400 failed coercion`**; nothing is stored, so a retry creates no duplicate. The body names the key: `"failedCoercions": [{"path": ":0/identifiers/^com.acme.pim.id", "message": "The key 'com.acme.pim.id' is not a valid namespaced key", …}]`. Treat that `400` as a configuration error, not a transient one — it will not pass on retry. Full rules: [A Malformed Identifier Key Is Refused](../overview.md#a-malformed-identifier-key-is-refused).

### Identifier Key Naming

| PIM Entity | Recommended Key | Notes |
|------------|-----------------|-------|
| Product ID | `com.acme.pim-id` | Primary PIM identifier |
| SKU | `com.acme.sku` | If different from PIM ID |
| GTIN/EAN | `com.acme.gtin` | Store in both `identifiers` and `gtin[]` |
| Supplier code | `com.acme.supplier-sku` | Supplier's article number |
| Style/Family | `com.acme.style-id` | For variant grouping |

### Looking Up by Identifier

```bash
# Direct access by PIM ID
GET /v1/products/com.acme.pim-id=PIM-PROD-00012345

# Direct access by SKU
GET /v1/products/com.acme.sku=SKU-WIDGET-BLU-M

# Find by GTIN (use ~where, not direct indexer)
GET /v1/products~where(gtin~any(=7312345678909))~first
```

### Adding an Identifier to Products Already in the Catalog

Adopting a second identifier later — a new PIM namespace, a supplier code, a migration off a legacy key — means writing an identifier onto products you can currently only *find* by the old one. A flat payload can't do both: identifiers sitting next to the payload select the product, so they are not available to be written. Wrap the new identifier in a `@value` envelope:

```bash
# Stamp the new PIM id onto a product currently known only by its legacy SKU
PUT /v1/products
[{
  "identifiers": {"com.acme.legacy-sku": "OLD-00012345"},
  "@value": {"identifiers": {"com.acme.pim-id": "PIM-PROD-00012345"}}
}]
```

The product is afterwards reachable by both keys, and nothing else about it changes. The array form takes as many elements as the migration batch needs, so the whole catalogue can be re-keyed in bulk rather than one read-then-write round trip per product.

Two properties worth planning the migration around:

- **It adds; it never removes.** The legacy identifier stays. Old integrations keep resolving throughout the cutover, which is what makes this safe to run ahead of switching consumers over.
- **Only the identifier is written.** Members absent from the payload keep their stored values, so a re-keying pass cannot accidentally revert names, prices, or status.
- **Check that the new identifier is free first.** A write that gives a product an identifier another product carries answers `200`, and the identifier then names neither: a read by it answers `409` `failed indexing` `More than one 'Product' carries the used identifier, so it names none of them.`

See [Resource Patterns → The `@value` Write Envelope](../resource-patterns.md#the-value-write-envelope) for the full semantics.

---

## Integration Architecture

### Data Flow Pattern

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           PIM System                                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
│  │ Products │  │Categories│  │  Prices  │  │  Media   │  │  VAT     │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  │
└───────┼─────────────┼─────────────┼─────────────┼─────────────┼────────┘
        │             │             │             │             │
        ▼             ▼             ▼             ▼             ▼
┌────────────────────────────────────────────────────────────────────────┐
│                      Integration Layer                                  │
│  ┌─────────────────┐  ┌─────────────────┐  ┌──────────────────────┐   │
│  │ Transform/Map   │  │ Batch/Stream    │  │ Error Handling       │   │
│  └────────┬────────┘  └────────┬────────┘  └───────────┬──────────┘   │
└───────────┼────────────────────┼───────────────────────┼──────────────┘
            │                    │                       │
            ▼                    ▼                       ▼
┌────────────────────────────────────────────────────────────────────────┐
│                         CommerceOS                                      │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐ │
│  │ Products │  │Categories│  │  Prices  │  │  Images  │  │VAT class │ │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘  └──────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

### Sync Patterns

| Pattern | Description | Best For |
|---------|-------------|----------|
| **Full Sync** | Export entire catalog, upsert all | Initial load, reconciliation |
| **Incremental** | Export changes since last sync | Ongoing updates |
| **Event-Driven** | Push on PIM save/publish | Near-real-time updates |

### Recommended: Incremental with Periodic Full Sync

```
Daily:      Incremental sync (changed products only)
Weekly:     Full catalog reconciliation
On-Demand:  Event-driven for urgent updates (price changes, recalls)
```

---

## Phase 1: Foundation Setup

Before syncing products, establish the foundational data.

### Step 1: Install the VAT area and map your tax classes

A **VAT area** is a territory with one set of VAT rules (Sweden, Norway). Installing the reference pack's area for a country is one request, and it is idempotent: run it on every deploy if you like.

```bash
# Sweden: creates the area "Sverige" with the thirteen VAT classes, the Swedish rules and the rate defaults
POST /v1/vat-areas
[{"identifiers": {"com.heads.cid": "vat-area-se"}}]
```

Pack areas: `vat-area-se`, `vat-area-no`, `vat-area-dk`, `vat-area-fi`, `vat-area-ax`. Install one per country you sell in. You never write VAT rules for a pack area yourself.

A **VAT class** is a country-neutral classification of products (Food, Books, Standard rate); the rules in each area say how a class is taxed there. Products reference a class by its `com.heads.cid` identifier, so the sync only needs a mapping from your PIM's tax classes:

| PIM tax class | CommerceOS VAT class (`com.heads.cid`) |
|---------------|-------------------------------------------|
| Standard | `vat-class-standard` |
| Food | `vat-class-food` |
| Books | `vat-class-books` |
| Zero-rated | `vat-class-zero-rated` |

```bash
# List the classes the area brought with it
GET /v1/vat-classes
```

The full set of classes and the rule model are in [Working with VAT](../working-with/vat.md#vat-classes); the pack areas are described under [VAT areas and the reference pack](../working-with/vat.md#vat-areas-and-the-reference-pack).

### Step 2: Create Currencies

Currencies are identified by their ISO 4217 currency code. `currencyCode` is the canonical identifier, but currencies also accept common identifiers (e.g., `identifiers.key` and namespaced IDs).

```bash
# Create or verify currencies
PUT /v1/currencies/currencyCode=SEK
{
  "identifiers": {"currencyCode": "SEK"}
}

PUT /v1/currencies/currencyCode=EUR
{
  "identifiers": {"currencyCode": "EUR"}
}
```

> **Note:** Currencies accept `identifiers.currencyCode` plus common identifiers (e.g., `identifiers.key`, namespaced IDs). Other fields like `name`, `symbol`, and `decimalDigits` are not persisted.

### Step 3: Create Category Hierarchy

Categories form a tree via the `childCategories` member. Create parent categories first, then add children.

```bash
# Root category
PUT /v1/product-categories/com.acme.cat-id=ROOT
{
  "identifiers": {"com.acme.cat-id": "ROOT"},
  "name": "All Products"
}

# Level 1 categories
PUT /v1/product-categories/com.acme.cat-id=ELECTRONICS
{
  "identifiers": {"com.acme.cat-id": "ELECTRONICS"},
  "name": "Electronics"
}

PUT /v1/product-categories/com.acme.cat-id=APPAREL
{
  "identifiers": {"com.acme.cat-id": "APPAREL"},
  "name": "Apparel"
}

# Add Level 1 as children of ROOT
POST /v1/product-categories/com.acme.cat-id=ROOT/childCategories
{
  "identifiers": {"com.acme.cat-id": "ELECTRONICS"}
}

POST /v1/product-categories/com.acme.cat-id=ROOT/childCategories
{
  "identifiers": {"com.acme.cat-id": "APPAREL"}
}

# Level 2 categories
PUT /v1/product-categories/com.acme.cat-id=PHONES
{
  "identifiers": {"com.acme.cat-id": "PHONES"},
  "name": "Smartphones"
}

PUT /v1/product-categories/com.acme.cat-id=ACCESSORIES
{
  "identifiers": {"com.acme.cat-id": "ACCESSORIES"},
  "name": "Accessories"
}

PUT /v1/product-categories/com.acme.cat-id=TSHIRTS
{
  "identifiers": {"com.acme.cat-id": "TSHIRTS"},
  "name": "T-Shirts"
}

# Add Level 2 as children of their parents
POST /v1/product-categories/com.acme.cat-id=ELECTRONICS/childCategories
{
  "identifiers": {"com.acme.cat-id": "PHONES"}
}

POST /v1/product-categories/com.acme.cat-id=ELECTRONICS/childCategories
{
  "identifiers": {"com.acme.cat-id": "ACCESSORIES"}
}

POST /v1/product-categories/com.acme.cat-id=APPAREL/childCategories
{
  "identifiers": {"com.acme.cat-id": "TSHIRTS"}
}
```

> **Note:** Product categories use `childCategories` for hierarchy, not a `parent` field. Create categories first, then establish parent-child relationships.
>
> Each link above answers `201` the first time. The same single-object `POST` sent again answers `409` `This resource, or a resource with these identifiers, already exists.`; a sync that runs again sends the child in an array body (`POST …/childCategories` with `[{"identifiers": {…}}]`), which answers `200` whether the link was there or not.

### Step 4: Create Product Groups (for VAT Inheritance)

Product groups enable VAT class inheritance across multiple products: a product with no `vatClass` of its own uses its group's.

```bash
# Create product group with a VAT class
POST /v1/product-groups
{
  "identifiers": {"com.acme.group-id": "STANDARD-VAT-PRODUCTS"},
  "name": "Standard VAT Products",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}

POST /v1/product-groups
{
  "identifiers": {"com.acme.group-id": "FOOD-PRODUCTS"},
  "name": "Food Products",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-food"}}
}
```

Both answer `201`. A group that exists answers `409` to the same `POST`; the `PUT /v1/product-groups/com.acme.group-id=…` form under [Setting VAT via Product Group](#setting-vat-via-product-group) creates or updates and is the one to use in a step that runs on every deploy.

### Step 5: Create Labels (Tags)

```bash
# Create labels for product filtering
PUT /v1/labels/com.acme.label-id=new-arrival
{
  "identifiers": {"com.acme.label-id": "new-arrival"},
  "title": "New Arrival",
  "color": "#00FF00"
}

PUT /v1/labels/com.acme.label-id=sale
{
  "identifiers": {"com.acme.label-id": "sale"},
  "title": "On Sale",
  "color": "#FF0000"
}

PUT /v1/labels/com.acme.label-id=limited-edition
{
  "identifiers": {"com.acme.label-id": "limited-edition"},
  "title": "Limited Edition",
  "color": "#FFD700"
}
```

---

### Step 6: Register Dynamic Properties (Optional)

If the sync keeps PIM-side state on each product — a source revision, a last-exported timestamp, a "needs review" flag — define those properties once here rather than trying to write them ad hoc. An unregistered namespaced key is not a member of the type, so writing it on a product is a `200` that stores nothing.

```bash
PATCH /v1/products/properties/dynamic
{
  "com.acme.pimRevision": {"propertyType": "string",    "description": "PIM revision this product was synced from"},
  "com.acme.lastExported": {"propertyType": "date-time", "description": "When the PIM last pushed this product"}
}
```

Then set them as top-level keys on any product write, and read them back with `~with(com.acme.pimRevision)`.

**Three things to build into the deploy step:**

- **It needs `products:write`.** Under `products:read` the request is a `200` that registers nothing, with no error anywhere. The `PATCH` answers with the registry as it stands, so assert that your properties are in that response body rather than trusting the status.
- **Re-running the step is safe as long as the `propertyType` does not change.** Registering the same name with the same type again is a no-op for stored values. Changing a property's type — or removing it — makes it stop reading on every product in the catalogue at once.
- **`~withAll` and `fields=all` do not include dynamic property values.** A reconciliation query that dumps "everything" about a product will not show them; name them.

Full rules in [Dynamic Properties](../resource-patterns.md#dynamic-properties).

---

## Phase 2: Full Catalog Sync

### Step 1: Create Products

```bash
# Basic product
PUT /v1/products/com.acme.pim-id=PIM-PROD-00001
{
  "identifiers": {
    "com.acme.pim-id": "PIM-PROD-00001",
    "com.acme.sku": "WIDGET-001"
  },
  "name": "Premium Widget",
  "status": "Active",
  "gtin": ["7312345678909"],
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

### Step 2: Product with Full Details

```bash
PUT /v1/products/com.acme.pim-id=PIM-PROD-00002
{
  "identifiers": {
    "com.acme.pim-id": "PIM-PROD-00002",
    "com.acme.sku": "PHONE-GALAXY-S24",
    "com.acme.gtin": "8806095070568"
  },
  "name": "Samsung Galaxy S24",
  "status": "Active",
  "gtin": ["8806095070568"],
  "plu": ["1001"],
  "instanceType": "MobileDevice",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}},
  "parentGroup": {"identifiers": {"com.acme.group-id": "STANDARD-VAT-PRODUCTS"}},
  "promotionTitle": {
    "en-US": "Latest Samsung Flagship",
    "sv-SE": "Senaste Samsung-flaggskeppet"
  },
  "promotionBanner": {
    "en-US": "Experience the future of mobile",
    "sv-SE": "Upplev framtidens mobil"
  },
  "promotionDescription": {
    "en-US": "The Galaxy S24 features cutting-edge AI capabilities, an advanced camera system, and all-day battery life.",
    "sv-SE": "Galaxy S24 har banbrytande AI-funktioner, ett avancerat kamerasystem och batteri som räcker hela dagen."
  },
  "receiptText": {
    "en-US": "Galaxy S24",
    "sv-SE": "Galaxy S24"
  },
  "keywords": "samsung galaxy s24 android smartphone 5g ai camera"
}
```

### Step 3: Product Variants (Family + Products)

A variant is a product in a product family. The family names the dimensions its variants differ in, and a dimension is a property of products that takes its values from a list. Define each dimension once, before the first family that uses it:

```bash
# The dimensions: properties of products with a list of values
PUT /v1/elements/properties/Product::xSize
{"objectType": "UserDefinedEnum", "values": ["S", "M", "L"], "title": {"en-US": "Size"}}

PUT /v1/elements/properties/Product::xColour
{"objectType": "UserDefinedEnum", "values": ["Black", "White"], "title": {"en-US": "Colour"}}
```

Both answer `200`. The id is `Product::x<Name>`. A property that exists answers `200` to the same `PUT` again, and refuses a `PUT` whose `values` differ from its list with `400` `The values of a property's list are written on its type, /v1/elements/types/<name>Enum.`, so keep this out of the part of the sync that repeats; see [Working with Products → Defining a property](../working-with/products.md#defining-a-property).

```bash
# Create product family
PUT /v1/product-families/com.acme.family-id=TSHIRT-PREMIUM
{
  "identifiers": {"com.acme.family-id": "TSHIRT-PREMIUM"},
  "name": "Premium T-Shirt",
  "promotionTitle": {"en-US": "Premium Cotton T-Shirt"},
  "promotionDescription": {"en-US": "Soft, breathable cotton tee available in multiple sizes and colors."},
  "variantDimensions": "Product::xSize, Product::xColour",
  "variantValues": {"Product::xSize": ["S", "M", "L"], "Product::xColour": ["Black", "White"]}
}

# Create variant products
PUT /v1/products/com.acme.pim-id=TSHIRT-PREMIUM-S-BLK
{
  "identifiers": {
    "com.acme.pim-id": "TSHIRT-PREMIUM-S-BLK",
    "com.acme.sku": "TSH-PREM-S-BLK"
  },
  "name": "Premium T-Shirt - Small - Black",
  "status": "Active",
  "gtin": ["7312345678015"],
  "attributes": {
    "Product::xSize": "S",
    "Product::xColour": "Black"
  },
  "parentGroup": {"identifiers": {"com.acme.family-id": "TSHIRT-PREMIUM"}},
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}

PUT /v1/products/com.acme.pim-id=TSHIRT-PREMIUM-M-BLK
{
  "identifiers": {
    "com.acme.pim-id": "TSHIRT-PREMIUM-M-BLK",
    "com.acme.sku": "TSH-PREM-M-BLK"
  },
  "name": "Premium T-Shirt - Medium - Black",
  "status": "Active",
  "gtin": ["7312345678022"],
  "attributes": {
    "Product::xSize": "M",
    "Product::xColour": "Black"
  },
  "parentGroup": {"identifiers": {"com.acme.family-id": "TSHIRT-PREMIUM"}},
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}

PUT /v1/products/com.acme.pim-id=TSHIRT-PREMIUM-L-WHT
{
  "identifiers": {
    "com.acme.pim-id": "TSHIRT-PREMIUM-L-WHT",
    "com.acme.sku": "TSH-PREM-L-WHT"
  },
  "name": "Premium T-Shirt - Large - White",
  "status": "Active",
  "gtin": ["7312345678039"],
  "attributes": {
    "Product::xSize": "L",
    "Product::xColour": "White"
  },
  "parentGroup": {"identifiers": {"com.acme.family-id": "TSHIRT-PREMIUM"}},
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

Each `PUT` answers `200` with the product, its `parentGroup` the family and its `attributes` as sent, and `GET /v1/product-families/com.acme.family-id=TSHIRT-PREMIUM/variants` lists the three.

> **Note:** A key of `attributes` must name a property defined on products: `400` `Attribute 'Product::xCut' not found.` otherwise. `instanceProperties` is a different member: it holds the properties of the product's instance type (`MobileDevice::storage`), and a name no such property has answers `400` `Property '<name>' not found.`; an `instanceType` that names no type answers `400` `Type '<name>' not found.`
>
> This template creates each variant itself, because the PIM owns the SKUs. A family can also make its variants from its dimensions and values, named and numbered; [From a Family to Its Variants](../../guide/examples/product-variants.md) walks through that from the properties to the GTINs.

**Sizes, colours and attributes the PIM owns.** The properties are defined once; their values are not. Two members take a value key the list does not have yet and add it to the list as a new value:

- `variantValues` on the family (and on a group, for the families under it): which values the variants take in each dimension whose property takes its values from a list, as arrays of value keys — `{"Product::xSize": ["S", "M", "L", "XL"], "Product::xColour": ["Black", "White"]}`. Read, the lists in effect (its own, else the nearest group's); `null` or `[]` clears the family's own list for a dimension. A free-text dimension is refused: `400` `Property '<name>' does not take its values from a list.`
- `attributes` on the product: the product's values for the tenant-defined attributes of products, by qualified name — `{"Product::xSeason": "SS26", "Product::xMaterial": "cotton"}`. A text, number or boolean attribute takes a value of that kind; a list attribute takes a value key. `null` clears one, attributes left out are untouched. Refused, `400`: `Attribute '<name>' not found.`; a non-numeric string in a number attribute is a `failed coercion` without `details`, where `failedCoercions[0]` has `path` the attribute's name and `message` `The input value was not a valid number`.

```bash
# The family's value lists, from the PIM's own vocabulary: XL is added to the size list
PATCH /v1/product-families/com.acme.family-id=TSHIRT-PREMIUM
{"variantValues": {"Product::xSize": ["S", "M", "L", "XL"], "Product::xColour": ["Black", "White"]}}

# The product's attributes, in the same sync pass as its other fields
# (Product::xSeason is a list property, Product::xMaterial a free-text one, both defined as the dimensions were)
PATCH /v1/products/com.acme.pim-id=TSHIRT-PREMIUM-S-BLK
{"attributes": {"Product::xSeason": "SS26", "Product::xMaterial": "cotton"}}
```

Neither is in a product's default body; read them with `~with(variantValues)` and `~with(attributes)`. See [Working with Products → Tenant-Defined Attributes](../working-with/products.md#tenant-defined-attributes).

### Step 4: Assign Products to Categories

Category assignments accept an optional `weight`; it is not stored and plays no part in ordering.

```bash
# Assign phone to categories (weight is optional and not stored)
POST /v1/products/com.acme.pim-id=PIM-PROD-00002/categories
{
  "category": {"identifiers": {"com.acme.cat-id": "PHONES"}},
  "weight": "0"
}

# Assign T-shirts to category
POST /v1/products/com.acme.pim-id=TSHIRT-PREMIUM-S-BLK/categories
{
  "category": {"identifiers": {"com.acme.cat-id": "TSHIRTS"}},
  "weight": "0"
}

POST /v1/products/com.acme.pim-id=TSHIRT-PREMIUM-M-BLK/categories
{
  "category": {"identifiers": {"com.acme.cat-id": "TSHIRTS"}},
  "weight": "1"
}

POST /v1/products/com.acme.pim-id=TSHIRT-PREMIUM-L-WHT/categories
{
  "category": {"identifiers": {"com.acme.cat-id": "TSHIRTS"}},
  "weight": "2"
}
```

> **Note:** Each assignment answers `201` with the assignment and its `category`; `weight` is not in the answer and is not stored. The same assignment sent again answers `201` too and leaves the product in the category once.

### Step 5: Apply Labels

```bash
# Apply "new-arrival" label
POST /v1/products/com.acme.pim-id=PIM-PROD-00002/labels
{
  "identifiers": {"com.acme.label-id": "new-arrival"}
}
```

`201` the first time. A label the product already has answers `409` to this `POST`; `PATCH …/labels` with `[{"identifiers": {"com.acme.label-id": "new-arrival"}}]` answers `200` either way.

### Bulk Loading with NDJSON

For large catalogs, send the products as NDJSON, one object per line:

```bash
PUT /v1/products
Content-Type: application/x-ndjson

{"identifiers":{"com.acme.pim-id":"PIM-001"},"name":"Product 1","status":"Active","gtin":["7312345670019"],"vatClass":{"identifiers":{"com.heads.cid":"vat-class-standard"}}}
{"identifiers":{"com.acme.pim-id":"PIM-002"},"name":"Product 2","status":"Active","gtin":["7312345670002"],"vatClass":{"identifiers":{"com.heads.cid":"vat-class-standard"}}}
{"identifiers":{"com.acme.pim-id":"PIM-003"},"name":"Product 3","status":"Active","gtin":["7312345670033"],"vatClass":{"identifiers":{"com.heads.cid":"vat-class-standard"}}}
```

**A bulk load commits in chunks of 200 products, not as one transaction.** If product 401 fails, that chunk rolls back and products 1–400 are already in the catalog — and the response is an ordinary error status that looks like nothing landed. Plan the loader around that:

- **Replay the whole file, do not resume.** `PUT` upserts by identifier, so re-sending the full array after fixing the bad row re-applies the committed products harmlessly. The `path` of a failed coercion begins with the element's place in the part that failed (`:0/name` is the first element of that part), not its place in the file, so it gives no place to resume from.
- **`X-Transaction-Count: all`** puts the entire array in one transaction — either every product lands or none does. Worth it for a cutover that must not leave a half-migrated catalog; the cost grows with the array, so it is not the setting for a routine nightly load.
See [Transaction chunking](../../features/streaming.md#3-transaction-chunking).

---

## Phase 3: Incremental Updates

### Delta Sync Strategy

Track changes in your PIM and push only modified products:

```bash
# PIM exports products modified since last sync timestamp
# Integration layer transforms and pushes to CommerceOS

PUT /v1/products/com.acme.pim-id=PIM-PROD-00001
{
  "identifiers": {"com.acme.pim-id": "PIM-PROD-00001"},
  "name": "Premium Widget - Updated Name",
  "status": "Active",
  "gtin": ["7312345678909"],
  "promotionTitle": {"en-US": "Now with 20% more features!"},
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

### Status Updates (Discontinue Product)

```bash
# Mark product as inactive
PATCH /v1/products/com.acme.pim-id=PIM-PROD-00001
{
  "status": "Inactive"
}

# Reactivate product
PATCH /v1/products/com.acme.pim-id=PIM-PROD-00001
{
  "status": "Active"
}
```

### Field-Level Updates

```bash
# Update only specific fields
PATCH /v1/products/com.acme.pim-id=PIM-PROD-00002
{
  "promotionTitle": {"en-US": "Limited Time Offer!"},
  "keywords": "samsung galaxy s24 android smartphone 5g ai camera sale discount"
}
```

### Before the Webhook

The webhook below writes as the OAuth2 client `pim-product-pull`, and no other step of this guide makes it. A webhook asks the token endpoint for nothing and holds no token: each run reads the client's record, and takes from it the `scopes`, the `node` and the user that holds the client. Create the client on the integration's user, here `com.acme.user-id=U-1`, a user with an `agent`, made as in [Provisioning Users and Access → Step 2](../../guide/provisioning-users.md#step-2--the-user-account). Name a user that exists: a path that names no user makes one, with no person. The request takes the `admin` scope, and a scope that reads the company beside it, such as `supply-chains:read`, for the `node` to be stored: under `admin` alone the answer is `200` and the client has no `node` ([gotcha 180](../common-gotchas.md#180-an-oauth2-client-written-under-admin-alone-has-no-node)). Under a key without `admin` the answer is `404`. `products:write` is for the `PUT` of the products the webhook sends to `api/v1/products`.

```bash
POST /v1/users/com.acme.user-id=U-1/oauth2Clients
[{
  "identifiers": {"clientID": "pim-product-pull"},
  "scopes": ["products:write"],
  "node": {"identifiers": {"com.acme.company-id": "COMPANY-STOCKHOLM"}}
}]
```

`COMPANY-STOCKHOLM` is one of the companies of [Phase 5](#phase-5-multi-channel-assortments); name your own company. The company must exist before this request: create it first, as [Phase 5](#create-product-with-assortment-contexts) describes. A `node` whose identifier no company carries is accepted with `200`, and the client is bound to a new agent with that identifier, no type and no name ([What a write creates](../../guide/idempotent-writes.md#what-a-write-creates)): a client bound to such an agent is bound to no company. The answer is `200` with the client, its `node` the company, `grants` `[]` and `isConfidential` `false`. A product the webhook creates goes into the assortment of that company.

A webhook takes four things from its client:

- **`identifiers.clientID`**, the name the webhook's `oauth2Client` gives.
- **`scopes`**, which are all the webhook may read and write.
- **`node`**, the company or store the webhook acts within. Without it no run starts: the webhook stops with `when` `"never"` and the `error` `Webhook's oauth2Client has no node (tenant) set.`
- **The user that holds it.** A client that no user holds, because it was written at `/v1/oauth2-clients` or deleted under its user, stops the webhook the same way, with `Webhook's oauth2Client is not bound to a user. The OAuth2 client needs an owning user.`

`secret`, `grants` and `isConfidential` are for the token endpoint, and a webhook uses none of them, so this client has none. A client that also asks for tokens of its own gets all three, with a secret that is kept: [OAuth2](../oauth2.md) says how such a client is made.

### Sync Webhook for PIM → CommerceOS

Configure CommerceOS to pull changes from your PIM:

```bash
PUT /v1/sync-webhooks/com.acme.sync-id=pim-product-pull
{
  "identifiers": {"com.acme.sync-id": "pim-product-pull"},
  "name": "PIM Product Pull",
  "description": "Pull product changes from PIM every 15 minutes",
  "when": "api/v1/now/+=0:15:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "https://your-pim.example.com/api/products/changes"
  },
  "out": {
    "http": {
      "method": "PUT",
      "url": "api/v1/products",
      "wrapBody": "array"
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "pim-product-pull"}}
}
```

The answer is `200` with the webhook, its `out` read back as `{"@type": "webhook output", "http": {…}}`. Three things make it run:

- **`out` is written as `{"http": {…}}`.** Written flat (`"out": {"method": …, "url": …}`), the answer is `200` and `out` reads back empty.
- **`wrapBody: "array"`.** The PIM answers a JSON array of products, and the webhook sends each element to `out` on its own. `PUT /v1/products` takes an array, so an element sent bare is refused and the run fails with `Internal request to api/v1/products with item 1 failed with status 400`, kept in the webhook's `error`. See [Request Body Wrapping](../sync-webhooks.md#request-body-wrapping).
- **`oauth2Client`** names the client the webhook writes as, here one holding `products:write`. What the webhook may do is set by that client's scopes; see [Security & Logging](../sync-webhooks.md#security--logging). Under a client with `products:read` alone the run fails with `Internal request to api/v1/products with item 1 failed with status 400: {"error":"Found no matching 'product' using this index. Check identifiers.", …}`. The webhook keeps the client only when the key that writes the webhook holds `admin` or `admin:read` beside `advanced`; under a key with `advanced` alone it reads back with `oauth2Client` `null`. Read `oauth2Client` back after the write.

`PATCH` the webhook with `{"runOnce": true}` to try it without waiting for the schedule, then read `error` and `lastSuccess`.

---

## Phase 4: Pricing Synchronization

### Net or gross: say which with `includesTax`

A price is net unless `includesTax` is `true`. Send your PIM's price as it is: `includesTax: true` for a consumer price list, `false` (or omitted) for a net one; there is nothing to convert. With `includesTax: true`, `amount` is the gross unit price, the figure on the shelf, and the net is derived at sale time from the product's rate in the VAT area of the sale, so a rate change leaves the consumer price alone.

```bash
# Consumer price list: the amount is what the shelf says
POST /v1/prices
{
  "identifiers": {"com.acme.price-id": "PRICE-PIM-001-GROSS"},
  "products": [{"identifiers": {"com.acme.pim-id": "PIM-PROD-00001"}}],
  "sellers": [],
  "buyers": [],
  "amount": "199.00",
  "includesTax": true,
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}

# Net price list: the same product at the same consumer price, stated net
POST /v1/prices
{
  "identifiers": {"com.acme.price-id": "PRICE-PIM-001-NET"},
  "products": [{"identifiers": {"com.acme.pim-id": "PIM-PROD-00001"}}],
  "sellers": [],
  "buyers": [],
  "amount": "159.20",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}
```

If you want to check the numbers yourself:

```
Net = Gross / (1 + VAT Rate / 100)

Example (25% VAT):
Gross: 199.00 SEK
Net:   199.00 / 1.25 = 159.20 SEK
```

See [Prices that include VAT](../working-with/prices.md#prices-that-include-vat).

### How VAT is Applied

VAT is calculated when orders and receipts are created:

1. The product's `vatClass` (own or inherited) picks the VAT rule in the VAT area of the selling store at the time of sale
2. The rule's rate is applied to the price: on top of a net `amount`, or backed out of a gross one (`includesTax: true`)
3. Order lines and receipt items then show the line both ways: `unitAmountExclVat` and `unitAmountInclVat`

```
Product: Widget (vatClass = vat-class-standard, 25% in Sverige)
Price:   amount = 199.00, includesTax = true

On the order line:
  unitAmountExclVat:  159.20 SEK
  unitAmountInclVat:  199.00 SEK
```

> **Important:** A gross amount sent without `includesTax: true` is taxed again. Set the flag.

### Create Basic Price

Price essential fields are `identifiers`, `sellers`, `buyers`, `amount`, `includesTax`, `currency`, `from`, and `to`.

```bash
POST /v1/prices
{
  "identifiers": {"com.acme.price-id": "PRICE-PIM-001-ALL"},
  "products": [{"identifiers": {"com.acme.pim-id": "PIM-PROD-00001"}}],
  "sellers": [],
  "buyers": [],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}
```

> **Note:** When `sellers` is empty, the price applies to all sellers. When `buyers` is empty, the price applies to all buyers. The `from`/`to` fields define the validity window (use far-future dates for "always valid" prices).

### Store-Specific Pricing

The stores named as sellers exist before the prices are written; `PUT /v1/stores/com.acme.store-id=STORE-STOCKHOLM` with `identifiers` and a `name` creates one.

```bash
# Price for Stockholm store
POST /v1/prices
{
  "identifiers": {"com.acme.price-id": "PRICE-PIM-001-STHLM"},
  "products": [{"identifiers": {"com.acme.pim-id": "PIM-PROD-00001"}}],
  "sellers": [{"identifiers": {"com.acme.store-id": "STORE-STOCKHOLM"}}],
  "buyers": [],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}

# Price for Gothenburg store (different price)
POST /v1/prices
{
  "identifiers": {"com.acme.price-id": "PRICE-PIM-001-GBG"},
  "products": [{"identifiers": {"com.acme.pim-id": "PIM-PROD-00001"}}],
  "sellers": [{"identifiers": {"com.acme.store-id": "STORE-GOTHENBURG"}}],
  "buyers": [],
  "amount": "189.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}
```

### Time-Windowed Pricing (Promotions)

```bash
# Summer sale price (June 1 - August 31)
POST /v1/prices
{
  "identifiers": {"com.acme.price-id": "PRICE-PIM-001-SUMMER"},
  "products": [{"identifiers": {"com.acme.pim-id": "PIM-PROD-00001"}}],
  "sellers": [],
  "buyers": [],
  "amount": "149.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-06-01T00:00:00Z",
  "to": "2024-08-31T23:59:59Z"
}
```

### Multi-Currency Pricing

```bash
# SEK price
POST /v1/prices
{
  "identifiers": {"com.acme.price-id": "PRICE-PIM-001-SEK"},
  "products": [{"identifiers": {"com.acme.pim-id": "PIM-PROD-00001"}}],
  "sellers": [],
  "buyers": [],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}

# EUR price (for EU stores)
POST /v1/prices
{
  "identifiers": {"com.acme.price-id": "PRICE-PIM-001-EUR"},
  "products": [{"identifiers": {"com.acme.pim-id": "PIM-PROD-00001"}}],
  "sellers": [{"identifiers": {"com.acme.store-id": "STORE-EU"}}],
  "buyers": [],
  "amount": "18.50",
  "currency": {"identifiers": {"currencyCode": "EUR"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}
```

### Bulk Price Sync

```bash
PUT /v1/prices
Content-Type: application/json

[
  {
    "identifiers": {"com.acme.price-id": "PRICE-001"},
    "products": [{"identifiers": {"com.acme.pim-id": "PIM-001"}}],
    "sellers": [],
    "buyers": [],
    "amount": "99.00",
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "from": "2024-01-01T00:00:00Z",
    "to": "2099-12-31T23:59:59Z"
  },
  {
    "identifiers": {"com.acme.price-id": "PRICE-002"},
    "products": [{"identifiers": {"com.acme.pim-id": "PIM-002"}}],
    "sellers": [],
    "buyers": [],
    "amount": "149.00",
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "from": "2024-01-01T00:00:00Z",
    "to": "2099-12-31T23:59:59Z"
  },
  {
    "identifiers": {"com.acme.price-id": "PRICE-003"},
    "products": [{"identifiers": {"com.acme.pim-id": "PIM-003"}}],
    "sellers": [],
    "buyers": [],
    "amount": "299.00",
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "from": "2024-01-01T00:00:00Z",
    "to": "2099-12-31T23:59:59Z"
  }
]
```

---

## Phase 5: Multi-Channel Assortments

Assortment contexts allow different organizations to have their own article numbers and settings for shared products. [Working with Assortments](../working-with/assortments.md) has the full model: which assortment a store uses, where a new product lands, and what makes it sell.

### Understanding Assortment Contexts

| Field | Description |
|-------|-------------|
| `owner` | Company/store owning this context |
| `articleNumber` | Owner-specific SKU/article number |
| `primarySupplier` | Preferred supplier for restocking |
| `discontinued` | Discontinued flag for this owner |

`minimumOrderQuantity` is not a member of the context. A write is accepted and dropped.

### Create Product with Assortment Contexts

The three companies and the supplier exist before this request (`PUT /v1/companies/com.acme.company-id=COMPANY-STOCKHOLM` with `identifiers`, a `name` and, for a company of your own, the root organization as `parent` creates one: see [The Root Organization](../../guide/examples/organization.md#the-root-organization)). An owner that is not there is created as an agent without a name.

```bash
PUT /v1/products/com.acme.pim-id=SHARED-PRODUCT
{
  "identifiers": {
    "com.acme.pim-id": "SHARED-PRODUCT",
    "com.acme.gtin": "7312345670101"
  },
  "name": "Shared Catalog Product",
  "status": "Active",
  "gtin": ["7312345670101"],
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}},
  "assortmentOwners": [],
  "assortmentContexts": [
    {
      "owner": {"identifiers": {"com.acme.company-id": "COMPANY-STOCKHOLM"}},
      "articleNumber": "ART-STH-001"
    },
    {
      "owner": {"identifiers": {"com.acme.company-id": "COMPANY-GOTHENBURG"}},
      "articleNumber": "ART-GBG-001",
      "primarySupplier": {"identifiers": {"com.acme.supplier-id": "SUPPLIER-WEST"}}
    },
    {
      "owner": {"identifiers": {"com.acme.company-id": "COMPANY-MALMO"}},
      "articleNumber": "ART-MLM-001"
    }
  ]
}
```

`"assortmentOwners": []` is what keeps the product in the three named assortments only. Without it, a request that **creates** the product also puts it into the assortment of the owner of the key's node; `assortmentContexts` alone does not switch that default off. See [The default owner on create](../working-with/assortments.md#the-default-owner-on-create).

Each company named here must use its own assortment (`assortmentOwner` reads `null` on it). A company that follows another owner passes what is assigned to it on to that owner; see [An owner must use its own assortment](../working-with/assortments.md#an-owner-must-use-its-own-assortment).

### Query Assortment by Owner

```bash
# Get products in a specific company's assortment
GET /v1/companies/com.acme.company-id=COMPANY-STOCKHOLM/assortment~take(100)

# Get product's assortment contexts
GET /v1/products/com.acme.pim-id=SHARED-PRODUCT/assortmentContexts

# Get specific owner's context
GET /v1/products/com.acme.pim-id=SHARED-PRODUCT/assortmentContexts/com.acme.company-id=COMPANY-STOCKHOLM
```

A context reads `owner` and `articleNumber` by default. `primarySupplier` and `discontinued` are stored and come with `~with(primarySupplier,discontinued)` on the context.

### Update Assortment Context

```bash
PATCH /v1/products/com.acme.pim-id=SHARED-PRODUCT/assortmentContexts/com.acme.company-id=COMPANY-STOCKHOLM
{
  "articleNumber": "ART-STH-001-NEW",
  "discontinued": false
}
```

### Channel Availability Matrix

| Product | Stockholm | Gothenburg | Malmö | Webshop |
|---------|-----------|------------|-------|---------|
| PROD-001 | ✓ | ✓ | ✓ | ✓ |
| PROD-002 | ✓ | ✓ | ✗ | ✓ |
| PROD-003 | ✗ | ✓ | ✓ | ✗ |

Implement it in both directions:

- **Make available:** write an assortment context for each channel the product should be in, and send `"assortmentOwners": []` on the create so that the default owner is not added on top
- **Make unavailable:** remove the owner through `assortmentOwners`. Leaving a context out of a later write removes nothing, and nothing on `assortmentContexts` removes

```bash
# PROD-003 leaves Stockholm
DELETE /v1/products/com.acme.pim-id=PROD-003/assortmentOwners/com.acme.company-id=COMPANY-STOCKHOLM
```

A product also has to be `Active`, not `hidden` and not `hiddenInPos` to sell at a till; see [What Makes a Product Show Up and Sell](../working-with/assortments.md#what-makes-a-product-show-up-and-sell).

---

## Media and Asset Handling

### Adding Images to Products

An image either refers to a URL (`identifiers.url`, fetched by CommerceOS when shown) or carries its content, sent as `data` under your own identifier. Writes need `media:write` beside `products:write`: without it the `POST` is not refused and stores nothing. One object answers `204` with no body, a list answers `200` `[[]]`.

```bash
# Add primary image by URL
POST /v1/products/com.acme.pim-id=PIM-PROD-00001/images
{
  "identifiers": {"url": "https://cdn.example.com/products/pim-001-main.jpg"}
}

# Or send the content: a data: URL or bare base64, JPEG/PNG/WebP/GIF/AVIF/TIFF/SVG, at most 20 MiB.
# CommerceOS stores it and serves it at contentUrl; mediaType, width and height come from the content
POST /v1/products/com.acme.pim-id=PIM-PROD-00001/images
[{"identifiers": {"com.acme.asset-id": "ASSET-001-MAIN"}, "name": "pim-001-main.jpg", "data": "data:image/jpeg;base64,/9j/4AAQ…"}]
# -> [{"@type": "image", "identifiers": {…}, "name": "pim-001-main.jpg",
#      "contentUrl": "https://example.app.heads.com/images/<key>.jpeg"}]
# contentUrl is absolute when the API's configuration has a public base URL, else a path (/images/<key>.jpeg). contentUrl?w=400 resizes; .webp converts; fit=cover|contain|fill|inside|outside

# Add additional images
POST /v1/products/com.acme.pim-id=PIM-PROD-00001/images
{
  "identifiers": {"url": "https://cdn.example.com/products/pim-001-side.jpg"}
}

POST /v1/products/com.acme.pim-id=PIM-PROD-00001/images
{
  "identifiers": {"url": "https://cdn.example.com/products/pim-001-detail.jpg"}
}
```

> **Note:** Fields like `altText` and `sortOrder` are not persisted. The list reads back in the order the images were added. The API does not sort by `rank`: sort the product's `imageRelations` by `rank` yourself, see [Images: Rank and Sales Channels](../working-with/products.md#images-rank-and-sales-channels). Sending `data` again replaces the content; it is never returned. A single-object `POST` of an image the product already has answers `409`.

### Datasheets and Other Documents

Documents go under `files` on the product (a datasheet, a manual, a safety sheet), not under `images`. A file carries `name`, `mediaType` (from the `data:` URL, else the member, else the name's extension, else the content), write-only `data`, `accessControl` (`Public` by default; `Signed` for a link that expires after a day; `Private` for no link), read-only `contentUrl`, and `expiresAt` / `verified` / `verifiedAt`. There is no `/v1/files` collection, and a file that no product or agent holds any more is deleted.

```bash
POST /v1/products/com.acme.pim-id=PIM-PROD-00001/files
[{"identifiers": {"com.acme.asset-id": "ASSET-001-DATASHEET"}, "name": "datasheet.pdf", "data": "JVBERi0xLjQK…"}]

GET /v1/products/com.acme.pim-id=PIM-PROD-00001/files~withAll
DELETE /v1/products/com.acme.pim-id=PIM-PROD-00001/files/com.acme.asset-id=ASSET-001-DATASHEET
```

### Query Product Images

```bash
# Get product with images
GET /v1/products/com.acme.pim-id=PIM-PROD-00001~with(images)

# Get just images
GET /v1/products/com.acme.pim-id=PIM-PROD-00001/images
```

### Image Best Practices

| Aspect | Recommendation |
|--------|----------------|
| **URL or content** | Send `identifiers.url` when your CDN is the source of truth; send `data` when CommerceOS should serve the file itself (`contentUrl` then resizes and converts on request) |
| **URL stability** | Use CDN URLs that won't change |
| **Format** | JPEG for photos, PNG for graphics |
| **Size** | Optimize for web (< 500KB); inline content is capped at 20 MiB per image, and a hosted environment may cap the request body at the proxy — keep each image well under, or send fewer per request |
| **Ordering** | Write a `rank` for each image in `imageRelations` and sort by it yourself: `images` and `imageRelations` read back in the order the images were added, not by `rank` |

### Replacing Images

```bash
# Access image by URL
GET /v1/products/com.acme.pim-id=PIM-PROD-00001/images/url=https%3A%2F%2Fcdn.example.com%2Fproducts%2Fpim-001-main.jpg

# Replace all images (full replacement)
PUT /v1/products/com.acme.pim-id=PIM-PROD-00001/images
[
  {"identifiers": {"url": "https://cdn.example.com/products/pim-001-new-main.jpg"}}
]
```

---

## VAT and Currency Configuration

### VAT Inheritance

Products inherit the VAT class of their parent group if none is set directly. A product's own class beats its group's:

```
Product Group (vatClass: vat-class-food)
  └── Product A (no class of its own)          → inherits vat-class-food
  └── Product B (vatClass: vat-class-standard) → uses its own
```

Read the class in effect with `~with(vatClass)`; it is not in the default read. Writing `"vatClass": null` clears the node's own class so that it inherits again. `~with(vatRates)` lists treatment and rate per VAT area whose rules cover the product's class right now.

> **A product with no class, own or inherited, cannot be sold.** `POST /v1/receipts` answers `400 No VAT rate applies to <product name>; the line cannot be posted until a VAT rule covers it.`, and `tryApprove`/`tryFulfill` on an order answer `400 Could not approve order. No VAT rate applies to …`. See [Assigning VAT to products](../working-with/vat.md#assigning-vat-to-products).

### Setting VAT on Product

```bash
# Direct VAT class assignment
PUT /v1/products/com.acme.pim-id=FOOD-PRODUCT
{
  "identifiers": {"com.acme.pim-id": "FOOD-PRODUCT"},
  "name": "Organic Snack",
  "status": "Active",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-food"}}
}
```

### Setting VAT via Product Group

```bash
# Create product group with a VAT class
PUT /v1/product-groups/com.acme.group-id=FOOD-ITEMS
{
  "identifiers": {"com.acme.group-id": "FOOD-ITEMS"},
  "name": "Food Items",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-food"}}
}

# Product inherits the VAT class from its group
PUT /v1/products/com.acme.pim-id=ANOTHER-FOOD
{
  "identifiers": {"com.acme.pim-id": "ANOTHER-FOOD"},
  "name": "Another Food Item",
  "status": "Active",
  "parentGroup": {"identifiers": {"com.acme.group-id": "FOOD-ITEMS"}}
}
```

### Multi-Currency Setup

1. **Create currencies** (if not already present)
2. **Create separate prices** per currency
3. **Scope prices by seller** if different stores use different currencies

```bash
# EUR store with EUR prices
PUT /v1/stores/com.acme.store-id=STORE-EU
{
  "identifiers": {"com.acme.store-id": "STORE-EU"},
  "name": "EU Store",
  "preferredCurrency": {"identifiers": {"currencyCode": "EUR"}}
}
```

---

## Error Handling and Recovery

### Common Validation Errors

| Error | Cause | Resolution |
|-------|-------|------------|
| `400` `failed coercion`, `The key 'pim-id' is not a valid namespaced key` | An identifier key that is not three dot-separated segments | Use `com.acme.pim-id` format |
| `400` `failed coercion`, `The input value was not a valid 'Active'` (and `'Inactive'`, `'Pending'`) | A `status` that is none of the three | Map the PIM's states to `Active`, `Inactive`, `Pending` |
| `400` `Type '<name>' not found.` / `Property '<name>' not found.` / `Attribute '<name>' not found.` | `instanceType`, a key of `instanceProperties` or a key of `attributes` names nothing | Define the property first, or correct the name |
| `400` `Value for property 'MobileDevice::storage' must be a numeric string or a number.` | Text in a number property | Send `"256"`, not `"256GB"` |
| `400 No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.` | The product has no VAT class, own or inherited | Set `vatClass` on the product or its group |
| `404` `The requested resource was not found.` | A `PATCH` at an identifier no product has | Create with `PUT` |
| `409` `This resource, or a resource with these identifiers, already exists.` | A single-object `POST` whose identifiers an object already carries | The first send arrived. Write it again with `PUT` or an array body |

**Three things answer `200` and are not errors, so look for them after a load:**

- **A reference to an identifier nothing holds creates the object it names.** A product whose `parentGroup` names a group that was never loaded gets a group called `Unnamed product group node`; an assortment context whose `owner` names a company that is not there gets an agent with that identifier and no name; a price in a `currencyCode` that does not exist creates the currency. Load in the order of this guide, or search for the unnamed objects afterwards. See [What a write creates](../../guide/idempotent-writes.md#what-a-write-creates).
- **A GTIN that another product already has is accepted.** Both products then carry it. Check with `GET /v1/products~where(gtin~any(=…))` before the write if the PIM does not guarantee uniqueness.
- **A `GET` at an identifier nothing holds answers `200` with `null`**, not `404`.

### Retry Strategy

| Error Type | Retry? | Strategy |
|------------|--------|----------|
| 400 Bad Request | No | Fix payload |
| 404 Not Found | No | A `PATCH` at an address nothing holds: create with `PUT` |
| 409 Conflict | No | A single-object `POST` of an object that is there (`conflict`): write it again with `PUT` or an array body. An identifier value that two products carry (`failed indexing`): find the two and repair one; a repeat answers the same. Any other `409` names its reason in `details` |
| 5xx Server Error | Yes | Retry with backoff |

### Idempotent Operations

Use PUT for safe retries:

```bash
# Safe to retry - creates or updates
PUT /v1/products/com.acme.pim-id=PIM-PROD-00001
{
  "name": "Premium Widget",
  "status": "Active",
  ...
}
```

A `PUT` at the product's address changes the members it sends and keeps the others: a body without `gtin` or `vatClass` leaves both as they were. [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md) covers the forms that can be repeated and the ones that cannot.

### Error Response Handling

A refusal names its kind in `@type`. A value that does not fit is a `failed coercion`, `400`, with one entry per value in `failedCoercions`:

```json
{
  "@type": "failed coercion",
  "error": "Invalid data format. A value could not be coerced to the expected target type.",
  "targetType": "product",
  "failedCoercions": [
    {
      "success": false,
      "path": "/identifiers/^pim-id",
      "targetType": "namespaced key",
      "inputValue": "pim-id",
      "message": "The key 'pim-id' is not a valid namespaced key",
      "inputType": "string"
    }
  ],
  "suggestion": "Check 'failedCoercions' above. Somewhere in your input data one or more values could not be converted to their expected target types."
}
```

A rule of the catalogue that the request breaks is a `bad request`, `400`, with the reason in `details`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Attribute 'Product::xCut' not found."
}
```

---

## Backfill and Replay Patterns

### Full Catalog Backfill

When you need to resync the entire catalog:

```bash
# Step 1: Export all products from PIM

# Step 2: Send to CommerceOS as NDJSON, one object per line
PUT /v1/products
Content-Type: application/x-ndjson

# Each line is a complete product JSON

# Step 3: Verify count
GET /v1/products~count
```

### Selective Replay

Re-sync specific products after a failed batch:

```bash
# Get list of failed product IDs from error log
# Re-PUT each failed product

PUT /v1/products/com.acme.pim-id=FAILED-PROD-001
{ ... corrected payload ... }

PUT /v1/products/com.acme.pim-id=FAILED-PROD-002
{ ... corrected payload ... }
```

### Category Hierarchy Replay

If categories get out of sync:

```bash
# Step 1: List current categories
GET /v1/product-categories~take(500)

# Step 2: Compare with PIM category tree

# Step 3: Create missing categories
PUT /v1/product-categories/com.acme.cat-id=MISSING-CAT
{
  "identifiers": {"com.acme.cat-id": "MISSING-CAT"},
  "name": "Missing Category"
}

# Step 4: Link to parent via childCategories
POST /v1/product-categories/com.acme.cat-id=PARENT-CAT/childCategories
{
  "identifiers": {"com.acme.cat-id": "MISSING-CAT"}
}
```

### Price Reconciliation

```bash
# Get all prices for verification
GET /v1/prices~with(products)~take(1000)

# Compare with PIM price list

# Update discrepancies
PUT /v1/prices/com.acme.price-id=PRICE-MISMATCH
{
  "amount": "199.00",
  ...
}
```

---

## Production Checklist

### Pre-Launch

- [ ] **Identifier namespace** — Confirm reverse-domain namespace (e.g., `com.acme.pim-id`), and that every key is **exactly three** dot-separated segments — a malformed key is refused with `400 failed coercion`; nothing is stored, so a retry creates no duplicate ([why](../overview.md#a-malformed-identifier-key-is-refused))
- [ ] **Field mapping** — Document PIM → CommerceOS field mapping
- [ ] **VAT mapping** — Map PIM tax classes to CommerceOS VAT classes (`com.heads.cid` values)
- [ ] **Category mapping** — Map PIM categories to CommerceOS categories
- [ ] **Price basis** — Decide per price list whether amounts are gross (`includesTax: true`) or net

### Foundation Setup

- [ ] **VAT area** — Install the pack area for each country you sell in
- [ ] **Currencies** — Create all needed currencies
- [ ] **Categories** — Create category hierarchy
- [ ] **Product groups** — Create groups for VAT inheritance
- [ ] **Labels** — Create product labels/tags

### Integration Setup

- [ ] **OAuth scopes** — The writes of this guide take `products:write` (products, families, groups, categories, VAT areas), `prices:write` (prices), `media:write` beside `products:write` (images and files), `labels:write` (labels), `elements` (the properties under `/v1/elements`), `supply-chains:write` (companies and stores), `geo:write` (currencies), `advanced` (the sync webhook) and `admin` (the webhook's OAuth2 client, and naming it on the webhook); a key that only reads takes `products:read` and `prices:read`. `GET /v1/scopes` lists what a key holds
- [ ] **Test environment** — Validate integration in staging
- [ ] **Batch sizing** — Determine optimal batch size (100-500 products)
- [ ] **Error handling** — Implement retry logic and dead letter queue

### Data Migration

- [ ] **Initial load** — Run full catalog export/import
- [ ] **Price load** — Sync all prices
- [ ] **Category assignments** — Assign products to categories
- [ ] **Verification** — Spot-check random products

### Go-Live

- [ ] **Incremental sync** — Configure ongoing sync schedule, run the webhook once by hand, then read `error`, `lastSuccess` and a product it wrote: a client without `products:write` fails the run with the `400` kept in `error`, and a webhook that was saved without its client does not run at all
- [ ] **Monitoring** — Set up sync status dashboards
- [ ] **Alerting** — Configure alerts for sync failures
- [ ] **Runbook** — Document manual intervention procedures

---

## Copy-Paste Payload Reference

### Complete Product with All Fields

```bash
PUT /v1/products/com.acme.pim-id=COMPLETE-PRODUCT
Content-Type: application/json

{
  "identifiers": {
    "com.acme.pim-id": "COMPLETE-PRODUCT",
    "com.acme.sku": "SKU-COMPLETE-001",
    "com.acme.gtin": "7312345670996"
  },
  "name": "Complete Example Product",
  "status": "Active",
  "gtin": ["7312345670996"],
  "plu": ["9999"],
  "instanceType": "MobileDevice",
  "instanceProperties": {
    "MobileDevice::storage": "256",
    "MobileDevice::color": "Black"
  },
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}},
  "parentGroup": {"identifiers": {"com.acme.group-id": "STANDARD-VAT-PRODUCTS"}},
  "promotionTitle": {
    "en-US": "Amazing Product",
    "sv-SE": "Fantastisk produkt"
  },
  "promotionBanner": {
    "en-US": "Limited time offer",
    "sv-SE": "Tidsbegränsat erbjudande"
  },
  "promotionDescription": {
    "en-US": "This is the most amazing product you've ever seen. Features include advanced technology, premium materials, and exceptional performance.",
    "sv-SE": "Detta är den mest fantastiska produkten du någonsin sett. Funktioner inkluderar avancerad teknik, premiummaterial och exceptionell prestanda."
  },
  "receiptText": {
    "en-US": "Complete Product",
    "sv-SE": "Komplett produkt"
  },
  "signText": {
    "en-US": "BEST SELLER",
    "sv-SE": "BÄSTSÄLJARE"
  },
  "keywords": "complete example product amazing best seller premium",
  "notesForPicking": "Handle with care - fragile electronics",
  "assortmentContexts": [
    {
      "owner": {"identifiers": {"com.acme.company-id": "COMPANY-STOCKHOLM"}},
      "articleNumber": "ART-STH-999"
    }
  ]
}
```

`200`. `MobileDevice::storage` is a number property (`"256GB"` answers `400` `Value for property 'MobileDevice::storage' must be a numeric string or a number.`), and `instanceProperties` reads back with plain keys: `{"color": "Black", "storage": 256, …}`. The group and the company are the ones of [Phase 1](#step-4-create-product-groups-for-vat-inheritance) and [Phase 5](#create-product-with-assortment-contexts). Without `"assortmentOwners": []` the product is also in the assortment of the owner of the key's node, as described there.

### Complete Price with All Options

```bash
POST /v1/prices
Content-Type: application/json

{
  "identifiers": {"com.acme.price-id": "PRICE-COMPLETE"},
  "products": [{"identifiers": {"com.acme.pim-id": "COMPLETE-PRODUCT"}}],
  "sellers": [
    {"identifiers": {"com.acme.store-id": "STORE-STOCKHOLM"}},
    {"identifiers": {"com.acme.store-id": "STORE-GOTHENBURG"}}
  ],
  "buyers": [
    {"@type": "company", "identifiers": {"com.acme.company-id": "WHOLESALE-PARTNER-001"}}
  ],
  "amount": "799.00",
  "includesTax": false,
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2024-12-31T23:59:59Z"
}
```

`WHOLESALE-PARTNER-001` is a company that exists; a buyer that names none is created as a company without a name.

### Complete Category Hierarchy

Create categories first, then establish parent-child relationships via `childCategories`. The links are written with array bodies here, so the whole block can be sent again: a single-object `POST` of a link that is there answers `409`.

```bash
# Create all categories
PUT /v1/product-categories/com.acme.cat-id=ROOT
{"identifiers":{"com.acme.cat-id":"ROOT"},"name":"All Products"}

PUT /v1/product-categories/com.acme.cat-id=ELECTRONICS
{"identifiers":{"com.acme.cat-id":"ELECTRONICS"},"name":"Electronics"}

PUT /v1/product-categories/com.acme.cat-id=APPAREL
{"identifiers":{"com.acme.cat-id":"APPAREL"},"name":"Apparel"}

PUT /v1/product-categories/com.acme.cat-id=HOME
{"identifiers":{"com.acme.cat-id":"HOME"},"name":"Home & Garden"}

PUT /v1/product-categories/com.acme.cat-id=PHONES
{"identifiers":{"com.acme.cat-id":"PHONES"},"name":"Smartphones"}

PUT /v1/product-categories/com.acme.cat-id=TABLETS
{"identifiers":{"com.acme.cat-id":"TABLETS"},"name":"Tablets"}

PUT /v1/product-categories/com.acme.cat-id=ACCESSORIES
{"identifiers":{"com.acme.cat-id":"ACCESSORIES"},"name":"Accessories"}

# Link Level 1 to ROOT
POST /v1/product-categories/com.acme.cat-id=ROOT/childCategories
[{"identifiers":{"com.acme.cat-id":"ELECTRONICS"}},
 {"identifiers":{"com.acme.cat-id":"APPAREL"}},
 {"identifiers":{"com.acme.cat-id":"HOME"}}]

# Link Level 2 to ELECTRONICS
POST /v1/product-categories/com.acme.cat-id=ELECTRONICS/childCategories
[{"identifiers":{"com.acme.cat-id":"PHONES"}},
 {"identifiers":{"com.acme.cat-id":"TABLETS"}},
 {"identifiers":{"com.acme.cat-id":"ACCESSORIES"}}]
```

### Verification Queries

```bash
# Get product with full expansion
GET /v1/products/com.acme.pim-id=COMPLETE-PRODUCT~with(prices,categories,labels,images,assortmentContexts,stockLevels)

# Get products with labels expanded
GET /v1/products~with(labels)~take(100)

# The products that carry one label: the filter runs on the server
GET /v1/products~where(labels~any(identifiers/com.acme.label-id=new-arrival))~with(labels)~take(100)

# Get products by GTIN
GET /v1/products~where(gtin~any(=7312345670996))~first

# Get category tree
GET /v1/product-categories/com.acme.cat-id=ROOT~with(childCategories~with(childCategories))

# Count the members of a category (its products and its child categories)
GET /v1/product-categories/com.acme.cat-id=PHONES/members~count

# List prices with products
GET /v1/prices~with(products,sellers,currency)~take(100)
```

---

## Related Documentation

- [Working with Products](../working-with/products.md) — Detailed product field reference
- [Working with Prices](../working-with/prices.md) — Pricing patterns and validation
- [Working with VAT](../working-with/vat.md) — VAT classes, areas, rules and prices that include VAT
- [From a Family to Its Variants](../../guide/examples/product-variants.md) — dimensions, value codes, variants a family makes, GTINs
- [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md) — which writes can be repeated, and what a reference creates
- [Sync Webhooks](../sync-webhooks.md) — Automated sync configuration
- [Mapped Types](../mapped-types.md) — Data transformation
- [Pagination](../pagination.md) — Large dataset handling
