# Working with Prices

This guide is the definitive playbook for pricing in CommerceOS. It covers the price domain end-to-end: price creation, validity periods, seller/buyer scoping, currency handling, open prices, and integration patterns.

---

## Table of Contents

1. [Overview](#overview)
2. [Glossary](#glossary)
3. [Scopes](#scopes)
4. [Field Reference](#field-reference)
5. [Net vs Gross: The Core Concept](#net-vs-gross-the-core-concept)
6. [Creating Prices](#creating-prices)
7. [Price Scoping](#price-scoping)
8. [Validity Periods](#validity-periods)
9. [Open Prices](#open-prices)
10. [Currency Management](#currency-management)
11. [Price Selection Logic](#price-selection-logic)
12. [Product-Price Relationships](#product-price-relationships)
13. [Ending and Deleting a Price](#ending-and-deleting-a-price)
14. [Reasons for a Price Change](#reasons-for-a-price-change)
15. [The Period of a Price](#the-period-of-a-price)
16. [Endpoint Matrix](#endpoint-matrix)
17. [Finder and Query Patterns](#finder-and-query-patterns)
18. [Error Handling and Validation](#error-handling-and-validation)
19. [Integration Playbook: Price Sync](#integration-playbook-price-sync)
20. [Case Study: Multi-Store Seasonal Pricing](#case-study-multi-store-seasonal-pricing)
21. [Business Rules and Pitfalls](#business-rules-and-pitfalls)
22. [Related Guides](#related-guides)

---

## Overview

A price in CommerceOS is **net** (VAT excluded) unless `includesTax` is `true`, in which case `amount` is the gross price the customer sees. Either way, VAT is applied at transaction time from the product's VAT class and the VAT area of the sale, so one price list serves every store in an area and a rate change is handled for you. See [Prices That Include VAT](#prices-that-include-vat).

**Key Characteristics:**
- A price is net unless `includesTax` is true; VAT is applied at transaction time either way
- Prices are scoped by seller, optionally by buyer, and optionally by time period
- Multiple prices for the same product support different contexts (wholesale vs retail, seasonal, customer-specific)
- Currency defaults to USD if omitted (recommended to always set explicitly)
- Prices are linked to products: a product can have many prices, and one price can name several products

**Domain Relationships:**
```
Prices  ↔  Products (prices apply to one or more products)
    ↔  Sellers (agents: stores, companies that sell at this price)
    ↔  Buyers (agents: customers who get this price)
    ↔  Currency (every price has a currency)
    ↔  VAT classes (tax applied via the product's vatClass and the VAT area of the sale)
    ↔  Orders (order items use applicable prices)
    ↔  Receipts (final transaction records)
```

---

## Glossary

| Term | Description |
|------|-------------|
| **Net Amount** | Price excluding VAT (what `amount` is when `includesTax` is false) |
| **Gross Amount** | Price including VAT (what `amount` is when `includesTax` is true; otherwise derived at transaction time) |
| **`includesTax`** | Boolean on the price, default `false`: says which of the two `amount` is |
| **Seller** | Agent (store, company) authorized to sell at this price |
| **Buyer** | Agent (customer) eligible for this price |
| **Validity Period** | Time range during which price is active (`from`/`to`) |
| **Open Price** | Price determined at sale time (e.g., custom orders) |
| **Currency** | ISO 4217 currency (SEK, EUR, USD, etc.) |
| **Price Scoping** | Restricting price applicability by seller/buyer/time |

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/prices` | `prices:read`, `prices:write`; `prices.sales:read` and `prices.purchase:read` are the narrower choices | `prices:write` |
| `/v1/price-change-reasons` | `prices:read`, `prices:write` | `prices:write` |
| `/v1/products`, `/v1/product-nodes` | `products:read`, `products:write` | `products:write` |
| `/v1/currencies` | `geo:write` | `geo:write` |
| `/v1/stores` | `org:read` (the stores of the key's own organization), `supply-chains:write` (every store) | `supply-chains:write` |

**A price names products, sellers, buyers and a currency, and each takes its own scope beside `prices:write`:** `products:read` for the products, a scope that reaches the agents for the sellers and buyers (`supply-chains:read`, for one) and `geo:read` for the currency. Under `prices:write` alone a `POST` answers `201`, and the price is stored without its products and sellers and not in the currency the request names. Read a price back after the first write of a new key.

Reading the `period` of a price takes `periods:read` beside the price scope: see [The Period of a Price](#the-period-of-a-price). Under `prices.sales:read` or `prices.purchase:read` `/v1/price-change-reasons` answers `404`.

A write under a read scope does not land, and most answer `200`: see [Credentials → What a request under a read twin answers](../credentials.md#what-a-request-under-a-read-twin-answers). The names of all scopes are in [Credentials → Scope names](../credentials.md#scope-names).

---

## Field Reference

### Core Fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `identifiers` | object | — | Namespaced external IDs |
| `amount` | string (decimal) | `"0"` | The unit price: net unless `includesTax` is true. Defaults to zero if omitted. |
| `includesTax` | boolean | `false` | `true` makes `amount` the gross price, VAT included. Essential: in every price read. See [Prices That Include VAT](#prices-that-include-vat). |
| `currency` | reference | `USD` | Currency reference. Defaults to USD if omitted. |
| `products` | array | `[]` | Products this price applies to. Can be omitted or empty. |

> **Recommendation:** Always explicitly set `amount`, `currency`, and `products` for clarity. Relying on defaults can lead to unexpected behavior in production integrations.

### Optional Fields

| Field | Type | Description |
|-------|------|-------------|
| `sellers` | array | Agents eligible to sell at this price. **Empty array = all sellers** (no restriction). |
| `buyers` | array | Agents eligible to buy at this price — individual customers or [customer groups](#customer-groups-as-buyers-price-lists). **Empty array = all buyers** (no restriction). |
| `from` | datetime | Valid from date/time (inclusive) |
| `to` | datetime | Valid until date/time (exclusive — the instant the price stops applying). A price that has ended keeps its end when it is written again, unless the request sets `to`; `null` reopens it. See [Ending and Deleting a Price](#ending-and-deleting-a-price). |
| `open` | boolean | If true, amount is entered at sale time |
| `changeReason` | reference | **Write-only.** "The reason for what this request changes of the price, kept in its price history. Reads as empty". A reference to one of `/v1/price-change-reasons`. See [Reasons for a Price Change](#reasons-for-a-price-change). |

`from` and `to` are not in a plain read unless they are set: ask with `~with(from,to)`.

### Read-Only Fields

| Field | Description |
|-------|-------------|
| `identifiers.key` | System-generated UUID |
| `period` | "The period whose window the price is valid in; null for a price with a validity period of its own. A price is bound to a period through the period's `salesPrices`". Not in a plain read: `~with(period)` or `GET /v1/prices/{id}/period`. See [The Period of a Price](#the-period-of-a-price). |

---

## Net vs Gross: The Core Concept

A price is net unless `includesTax` is `true`. You choose the basis per price, and you do not have to convert.

### Prices That Include VAT

Send the shelf price with `includesTax: true`:

```bash
# A consumer price: 199 kr on the shelf, VAT included
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PRICE-010"},
  "products": [{"identifiers": {"com.example.sku": "SKU-010"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "amount": "199.00",
  "includesTax": true,
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}

# A net price (the default): 159.20 excl. VAT, 199.00 on the shelf at 25 %
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PRICE-011"},
  "products": [{"identifiers": {"com.example.sku": "SKU-011"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "amount": "159.20",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}

# Switch an existing price to the gross basis: give the gross amount in the same request
PATCH /v1/prices/com.example.priceId=PRICE-011
{"amount": "199.00", "includesTax": true}

# Every price in the gross basis
GET /v1/prices~where(includesTax=true)~with(products)~take(100)
```

With `includesTax: true`, `amount` is the **gross** unit price. The till and the order engine derive the net at sale time from the product's rate in the VAT area of the sale, so:

- the consumer price is what you typed, not a rounded `0.892857`;
- a rate change leaves the consumer price alone and moves the net. A 112 kr loaf priced gross stays 112 kr on the shelf when the food rate goes from 12 % to 6 %; a 100 kr net loaf goes from 112 kr to 106 kr.

Read from an order line on a 25 % product (`~with(unitAmountExclVat,unitAmountInclVat,vatPercentage)`):

| Price | `unitAmountExclVat` | `unitAmountInclVat` | `vatPercentage` |
|-------|---------------------|---------------------|-----------------|
| `"amount": "125", "includesTax": true` | `100` | `125` | `25` |
| `"amount": "100"` | `100` | `125` | `25` |

Existing prices read `includesTax: false`. Where the amount decides between two prices, they are compared on their net whatever basis each is in (see [Price Selection Logic](#price-selection-logic)). The same flag exists on a fixed [surcharge rule](../../guide/examples/surcharge-rules.md). The worked table for packages, surcharges, 0 % products and manual prices is in [Working with VAT → Prices That Include VAT](vat.md#prices-that-include-vat).

### Conversion Formulas

If you want to check the numbers yourself:

```
VAT Amount = Net Amount × (VAT Rate / 100)
Gross Amount = Net Amount + VAT Amount
Net Amount = Gross Amount / (1 + VAT Rate / 100)
```

### Worked Examples

**25% VAT (standard rate):**
```
Net:   199.00 SEK
VAT:    49.75 SEK (199.00 × 0.25)
Gross: 248.75 SEK
```

**12% VAT (food/restaurant):**
```
Net:    89.00 SEK
VAT:    10.68 SEK (89.00 × 0.12)
Gross:  99.68 SEK
```

**0% VAT (exports/exempt):**
```
Net:   500.00 SEK
VAT:     0.00 SEK
Gross: 500.00 SEK
```

### Converting VAT-Inclusive Prices

You do not have to: send the gross amount with `includesTax: true`. If you prefer to keep a net price list, the conversion is:

```
Net = Gross / (1 + VAT Rate / 100)

Example (25% VAT):
Gross: 249.00 SEK
Net:   249.00 / 1.25 = 199.20 SEK

Example (12% VAT):
Gross: 112.00 SEK
Net:   112.00 / 1.12 = 100.00 SEK
```

A net price list has to be recomputed when a rate changes; a gross one does not. Either way the product needs a VAT class (`vatClass`, own or inherited) for the rate to come from; see [Working with VAT](vat.md#assigning-vat-to-products).

---

## Creating Prices

### Basic Price

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PRICE-001"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

> **Note:** The `sellers` and `buyers` arrays are optional. Omit them or use empty arrays (`[]`) for global pricing. See [Price Scoping](#price-scoping) for details.

### Price with Validity Period

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PRICE-SUMMER"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "amount": "149.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-06-01T00:00:00Z",
  "to": "2024-08-31T23:59:59Z"
}
```

### Buyer-Specific Price (Wholesale)

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PRICE-WHOLESALE"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "buyers": [{"identifiers": {"com.example.customerId": "WHOLESALE-CUST"}}],
  "amount": "150.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Multiple Products, Single Price

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PRICE-BUNDLE"},
  "products": [
    {"identifiers": {"com.example.sku": "PROD-001"}},
    {"identifiers": {"com.example.sku": "PROD-002"}},
    {"identifiers": {"com.example.sku": "PROD-003"}}
  ],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "amount": "99.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Using PUT for Upsert

```bash
# Creates if not exists, updates if exists
PUT /v1/prices/com.example.priceId=PRICE-001
{
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

---

## Price Scoping

Prices can be scoped by seller, buyer, and time to create flexible pricing structures.

### Default Scoping (Global Prices)

When `sellers` or `buyers` arrays are **empty or omitted**, the price applies universally on that dimension:

| `sellers` | `buyers` | Meaning |
|-----------|----------|---------|
| `[]` or omitted | `[]` or omitted | **Global price** — all sellers, all buyers |
| `[]` or omitted | `[{...}]` | Buyer-specific — any seller, specific buyers |
| `[{...}]` | `[]` or omitted | Seller-specific — specific sellers, any buyer |
| `[{...}]` | `[{...}]` | Fully scoped — specific sellers AND specific buyers |

**Global price example (applies everywhere):**

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-GLOBAL"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [],
  "buyers": [],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

This price applies to all sellers and all buyers — useful for company-wide standard pricing.

> **Note:** Empty arrays mean "no restriction" (applies to all), not "no one can use this price."

### By Seller (Store-Specific Pricing)

Different stores can have different prices:

```bash
# Store A price
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-STORE-A"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-A"}}],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}

# Store B price (different amount)
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-STORE-B"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-B"}}],
  "amount": "189.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Multi-Store (Single Price for Multiple Sellers)

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-ALL-STORES"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [
    {"identifiers": {"com.example.storeId": "STORE-A"}},
    {"identifiers": {"com.example.storeId": "STORE-B"}},
    {"identifiers": {"com.example.storeId": "STORE-C"}}
  ],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### By Buyer (Customer-Specific Pricing)

```bash
# VIP customer price
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-VIP"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "buyers": [{"identifiers": {"com.example.customerId": "VIP-CUSTOMER"}}],
  "amount": "179.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}

# Wholesale customer price
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-WHOLESALE"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "buyers": [{"identifiers": {"com.example.companyId": "WHOLESALE-CO"}}],
  "amount": "150.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Customer Groups as Buyers (Price Lists)

A [customer group](customers.md#customer-groups) reference in `buyers` works exactly like a single customer and serves **every member** of the group — transitively, so members of a group nested inside it qualify too. Membership is managed on the customer's trade relationship's `groups` member (see [Customers → Customer Groups](customers.md#customer-groups)).

```bash
# B2B price list: one price per product, all with the same group as buyer
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-B2B"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "buyers": [{"identifiers": {"com.example.groupId": "wholesale-customers"}}],
  "amount": "150.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

**There is no price-list object, and no tag field on a price.** A "price list" is the set of prices that share a buyer. Every identifier value names exactly one price, so do not give several prices one shared value such as a list name or a season. What the second write does depends on its form: an array body (`POST`, `PUT` or `PATCH /v1/prices [ … ]`) resolves to the first price and overwrites it, its own identifier and amount included (`200`; two writes end as **one** price); a single-object `POST` is refused with `409` `This resource, or a resource with these identifiers, already exists.`; a `PUT /v1/prices/<the new price's own identifier>` creates a second price that carries the value too, and from then on a read or write by that value answers `409` `failed indexing`: `More than one 'price' carries the used identifier, so it names none of them.` where a body names the price, and the same text with `'PriceRule'` for the type at the price's address (`GET`, `PATCH` or `DELETE /v1/prices/<value>`). List a price list through the buyer instead:

```bash
# Every price whose buyer is the wholesale group
GET /v1/prices~where(buyers/com.example.groupId=wholesale-customers)~with(products,buyers)~take(100)
```

Put the identifier directly under the relation name — `buyers/com.example.groupId=…`, or `buyers/key=…` for a database key. The form `buyers/identifiers/com.example.groupId=…` answers `200 []` and matches nothing (see [gotcha 56](../common-gotchas.md#56-a-filter-through-an-array-relation-takes-the-identifier-directly-under-the-relation-name)). To replace a list at a season change, give each price a `from`/`to` window ([Validity Periods](#validity-periods)) and list it with the buyer filter; there is no other grouping mechanism, and prices have no `labels` member.

**Which price wins.** A price that names the buyer is taken before a price without `buyers`, whatever the two amounts are (see [Price Selection Logic](#price-selection-logic)). A group price therefore applies to the group's members also when it is *higher* than the general price: "group X pays more than everyone else" is a price with the group in `buyers`. The seller is compared before the buyer, so a store's own price for anybody is taken before a general price for the group.

---

## Validity Periods

Prices can have start and end dates for seasonal or promotional pricing.

### Time-Bounded Price

```bash
# Holiday sale price (active Dec 20-26)
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-XMAS"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "amount": "99.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-12-20T00:00:00Z",
  "to": "2024-12-26T23:59:59Z"
}
```

### Open-Ended Start (No End Date)

```bash
# Price valid from a date, no end
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-NEW"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "amount": "219.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2025-01-01T00:00:00Z"
}
```

### Updating Validity

```bash
PATCH /v1/prices/com.example.priceId=PROD-001-XMAS
{
  "from": "2024-12-18T00:00:00Z",
  "to": "2024-12-28T23:59:59Z"
}
```

The payload is merged over the stored window, and the **resulting** window is validated as a whole:

| In the payload | Result |
|----------------|--------|
| Bound present with a value | Set to that value |
| Bound absent | Keeps its stored value |
| Bound present as `null` | Cleared — open-ended in that direction |

**Send both bounds together when moving a window.** Because the pair is applied atomically, a price can be moved to a period lying entirely after its current one in a single call:

```bash
# Price currently valid 2026-02-01 → 2026-02-28; move the whole window into June
PATCH /v1/prices/com.example.priceId=PROD-001-PROMO
{
  "from": "2026-06-04T05:00:00Z",
  "to": "2026-06-16T21:59:00Z"
}
```

The new `from` (June) is later than the stored `to` (February), but that pairing is never the resulting window, so the request succeeds. Patching `to` first and `from` second, in two requests, works too. A `from` sent alone that is later than the stored `to` is a `400` `The end date, if specified, must be greater than the start date.`

**Clearing a bound:**

```bash
# Drop the expiry; the price stays valid indefinitely from its existing start
PATCH /v1/prices/com.example.priceId=PROD-001-XMAS
{"to": null}
```

**Invalid windows** — a resulting window whose `to` is earlier than its `from` is rejected with `400` and the message `The end date, if specified, must be greater than the start date.`, leaving the stored window untouched. This includes the single-bound case: patching only `from` to a date after the stored `to` inverts the window and fails. A `to` equal to the `from` is accepted and gives a window of one instant: the `to` reads back one millisecond after the `from`.

The same merge-then-validate model applies to every start/end pair in the API — see [Resource Patterns → Validity Windows](../resource-patterns.md#validity-windows).

### Validity Rules

| Scenario | `from` | `to` | Meaning |
|----------|--------|------|---------|
| Always valid | null | null | Active indefinitely |
| Future price | date | null | Active from date, no end |
| Past price | null | date | Was active until date |
| Window | date | date | Active within range |

---

## Open Prices

For products where price is determined at sale time (custom orders, weight-based, negotiated):

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "CUSTOM-ITEM-PRICE"},
  "products": [{"identifiers": {"com.example.sku": "CUSTOM-ITEM"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "open": true,
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

When `open: true`:
- The `amount` field is ignored (can be omitted)
- The actual price is entered at the point of sale
- Currency defaults to USD if omitted; set it explicitly to avoid unintended USD pricing

### Use Cases for Open Prices

- Custom fabrication or made-to-order items
- Weight-based produce
- Negotiated B2B pricing
- Services quoted per project

---

## Currency Management

`/v1/currencies` is read and written under `geo:write`. There is no `/v1/currencies` route under `geo:read`, so a key needs `geo:write` also to list currencies.

### Available Currencies

```bash
# List all currencies
GET /v1/currencies

# Get currency by code
GET /v1/currencies/currencyCode=SEK

```

### Currency Fields

| Field | Description |
|-------|-------------|
| `identifiers.currencyCode` | ISO 4217 code (SEK, EUR, USD) |

> **Note:** Currency objects expose `identifiers.currencyCode` plus common identifiers (e.g., `identifiers.key` and namespaced IDs). Fields like `name`, `symbol`, and `decimalDigits` are not available on the currency schema, and there is no `denominations` member on the currency object (denominations are separate resources).

### Creating/Updating Currencies

```bash
PUT /v1/currencies/currencyCode=EUR
{
  "identifiers": {"currencyCode": "EUR"}
}
```

### Multi-Currency Pricing

Same product, different currencies:

```bash
# SEK price
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-SEK"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-SE"}}],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}

# EUR price
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-EUR"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-DE"}}],
  "amount": "18.50",
  "currency": {"identifiers": {"currencyCode": "EUR"}}
}
```

---

## Price Selection Logic

When several prices exist for a product, CommerceOS filters to the eligible prices and takes the **most specific** one, not the lowest. The amount decides only between prices that are equally specific. The rule is the same wherever a price is looked up: an order line, a POS cart line, the till.

### Eligibility checks

1. **Currency match** - Price currency must match the transaction currency.
2. **Time validity** - Current date must be within `from`/`to` range (or null for open-ended)
3. **Seller match** - Price seller must match transaction seller, OR sellers array is empty (global)
4. **Buyer match** - Price buyer must match transaction buyer, OR buyers array is empty (all buyers)

### Empty Array Matching

| Price `sellers` | Transaction seller | Match? |
|-----------------|-------------------|--------|
| `[]` (empty) | Any seller | **Yes** — global price |
| `[Store-A]` | Store-A | Yes — specific match |
| `[Store-A]` | Store-B | No — seller not in list |

| Price `buyers` | Transaction buyer | Match? |
|----------------|------------------|--------|
| `[]` (empty) | Any buyer | **Yes** — open to all |
| `[VIP-Cust]` | VIP-Cust | Yes — specific match |
| `[VIP-Cust]` | Regular-Cust | No — buyer not in list |

### Selection outcome

The eligible prices are compared on four criteria, in this order. The first criterion on which two prices differ decides between them:

| # | Criterion | Taken first |
|---|-----------|-------------|
| 1 | Fixed before open | A price with an `amount`, before a price with `open: true` |
| 2 | The nearest product node | A price on the product, before a price on its product group, and so on upwards |
| 3 | The nearest seller | A price that names the selling store, before a price that names an organization above the store, before a price without `sellers` |
| 4 | The nearest buyer | A price that names the customer, before a price for a customer group the customer is in, before a price without `buyers` |

- A price with no `sellers` is last on the seller criterion, and a price with no `buyers` is last on the buyer criterion.
- The seller is compared before the buyer: a store's price for anybody is taken before a general price for this customer.
- **The lowest amount excluding VAT decides only between prices that are equal on all four criteria.** A cheaper price without sellers or buyers does not undercut a price for the store or for the customer.
- A price with `includesTax: true` is compared on the net derived from the product's rate, so mixed-basis prices compare correctly: between two prices that tie on the four criteria, `100` gross on a 25 % product (80 net) is taken before `90` net, and the line is priced at `80` net, `100` gross.
- A price that names another store, or another customer, is not eligible at all (see [Eligibility checks](#eligibility-checks)).
- A [customer-group price](#customer-groups-as-buyers-price-lists) is taken before the general price whether it is lower or higher.

One product each, sold by a store to a customer in an order of one row; "taken" is the row's `unitAmountExclVat`:

| Prices on the product | Taken | Decided by |
|---|---|---|
| no `sellers`, 100; `sellers` the store, 120 | 120 | the seller |
| no `buyers`, 100; `buyers` the customer, 150 | 150 | the buyer |
| `sellers` the store, 120; `buyers` the customer, 90 | 120 | the seller, compared before the buyer |
| on the product, 100; on its product group, 80 | 100 | the product node |
| two prices without sellers or buyers, 100 and 90 | 90 | the amount: the two tie on all four |
| `sellers` another store, 70; no `sellers`, 100 | 100 | the 70 is not eligible |
| no `sellers`, 100; `sellers` the store, `open: true` | 100 | fixed before open |

A price that is valid in a period (see [The Period of a Price](#the-period-of-a-price)) has no rank of its own: a campaign price is taken over the ordinary price only when it is more specific, or equally specific and lower.

### Example Scenario

Product has these prices:
- Price A: Seller=Store1, Amount=199 (general)
- Price B: Seller=Store1, Buyer=VIP-Cust, Amount=179 (VIP)
- Price C: Seller=Store1, From=Dec 20, To=Dec 26, Amount=149 (holiday sale)
- Price D: Seller=Store1, Buyer=VIP-Cust, From=Dec 20, To=Dec 26, Amount=129 (VIP holiday)

Transaction at Store1 on Dec 22:
- Regular customer → Price C (149)
- VIP customer → Price D (129)

Transaction at Store1 on Jan 15:
- Regular customer → Price A (199)
- VIP customer → Price B (179)

---

## Product-Price Relationships

Prices can be managed two ways:

### Via Product's `prices` Sub-collection

```bash
# Get product's prices
GET /v1/products/com.example.sku=PROD-001/prices

# Get product with prices expanded
GET /v1/products/com.example.sku=PROD-001~with(prices)

# Send the product's whole price list: the prices left out are ended
PUT /v1/products/com.example.sku=PROD-001/prices
[
  {
    "identifiers": {"com.example.priceId": "PRICE-A"},
    "sellers": [{"identifiers": {"com.example.companyId": "..."}}],
    "amount": "199.00",
    "currency": {"identifiers": {"currencyCode": "SEK"}}
  }
]
```

> **Warning:** A list written through the product is the product's whole list. A price that the new list leaves out is **ended**: it stays in the product's `prices` with `to` set to the time of the request, and no sale takes it from then on. `PUT … []` ends every price of the product. A client that shows or sums a product's prices must leave out those whose `to` has passed. See [A product's price list](#a-products-price-list).

### Via Standalone `/prices` Collection

```bash
# Create price independently (ADDITIVE)
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PRICE-B"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [...],
  "amount": "...",
  "currency": {...}
}

# Update independently
PATCH /v1/prices/com.example.priceId=PRICE-B
{"amount": "189.00"}

# End it independently: a price that has started is ended and kept, see "Ending and Deleting a Price"
DELETE /v1/prices/com.example.priceId=PRICE-B
```

### Recommendation

Use the standalone `/prices` collection for integration scenarios. It's additive and gives you fine-grained control over individual prices.

---

## Ending and Deleting a Price

A price has a history once its creation or a change of it has been recorded (see [What is recorded](#what-is-recorded)). A price made through `/v1/prices` has one from the start. What a `DELETE` does depends on it:

| The price | `DELETE /v1/prices/{id}` |
|---|---|
| has a history and has started | **Ends it.** `to` is set to the time of the request. The price stays readable at its address, stays in `/v1/prices` and in its product's `prices`, and no sale takes it from then on |
| is yet to start (`from` in the future) | Removes it. A `GET` of it answers `200` `null` |
| is bound to a period (see [The Period of a Price](#the-period-of-a-price)) | Removes it, started or not, and it leaves the period's `salesPrices` |

The answer is `200` and the same in all three cases, so it does not say which happened. Read the price to know: `null` means removed. `DELETE /v1/products/{id}/prices/{price}` does the same to one price of a product, for a key that holds `prices:write` beside `products:write`. Under one of the two alone it answers `200` and the price stays as it was: `deletedCount: 0` under `products:write`, an empty body under `prices:write`. `DELETE /v1/prices/{price}` takes `prices:write` alone.

```bash
DELETE /v1/prices/com.example.priceId=PRICE-B
```

`200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

```bash
GET /v1/prices/com.example.priceId=PRICE-B~with(from,to)
```

`200`, the price with its end:

```json
{"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "PRICE-B"}, "sellers": [], "buyers": [], "amount": "100", "includesTax": false, "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}}, "from": null, "to": "2026-12-22T01:50:45.785Z"}
```

A second `DELETE` answers the same and changes nothing: `to` stays where the first one set it.

### Writing an ended price, and reopening it

An ended price keeps its end when it is written again. A `PATCH` of its `amount`, and a `PUT` of the whole price without `to`, both leave `to` as it was:

```bash
PATCH /v1/prices/com.example.priceId=PRICE-B
{"amount": "90"}
```

`200`; the price reads `"amount": "90"` and the same `to`, and still applies to no sale.

Send `"to": null` to reopen it:

```bash
PATCH /v1/prices/com.example.priceId=PRICE-B
{"to": null}
```

`200`; the price reads `"to": null` and applies again. The identifier of an ended price is not free: a `PUT` at it writes the ended price and makes no new one.

Ended prices are found with a filter on `to`:

```bash
GET /v1/prices~where(to!=null)~with(from,to)
```

### A product's price list

`PUT /v1/products/{id}/prices`, and `prices` in a product's `PATCH` or `PUT` body, take the product's whole list.

- **A price that the new list leaves out is ended, not removed,** when it has a history: it stays in the list with `to` set. The answer of the `PUT` lists only the prices that were sent; a `GET` of the list right after shows the ended one too.
- **Naming an ended price again does not reopen it.** Its amount is written and its end stays. Send `"to": null` on that element to reopen it.
- **`PUT … []` ends every price of the product.** The answer and the list hold them all, each with `to` set.
- **Give every element an identifier of your own.** A price in the list is recorded, and so kept, only when the request gives it an external identifier. A list sent without identifiers is removed and made again on every send, with new keys.

```bash
# The product has two prices, LA and LB. Send a list with LA only
PUT /v1/products/com.example.sku=SHIRT/prices
[{"identifiers": {"com.example.priceId": "LA"}, "amount": "100", "currency": {"identifiers": {"currencyCode": "SEK"}}}]
```

`200`, the price `LA` alone. The list then holds both:

```bash
GET /v1/products/com.example.sku=SHIRT/prices~just(identifiers,amount,to)
```

`200`:

```json
[
  {"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "LA"}, "amount": "100", "to": null},
  {"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "LB"}, "amount": "80", "to": "2026-12-22T01:50:55.840Z"}
]
```

An ended price is in the list for good. Read `to` and leave out the prices whose `to` has passed.

---

## Reasons for a Price Change

A change of a price can carry a reason. The reasons are a collection of their own, `/v1/price-change-reasons`, and a price takes one in the write-only member `changeReason`.

### The reasons

| Member | Type | What it is |
|---|---|---|
| `identifiers` | object | Namespaced external IDs |
| `name` | string | The name of the reason |
| `active` | boolean | `false` unless the request says `true` |

```bash
POST /v1/price-change-reasons
[{"identifiers": {"com.example.reasonId": "SUPPLIER"}, "name": "Supplier's price change", "active": true}]
```

`200`:

```json
[{"@type": "price change reason", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.reasonId": "SUPPLIER"}, "name": "Supplier's price change", "active": true}]
```

A reason cannot be deleted: `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the reason stays. Set `active` to `false` instead.

`prices:read` reads the reasons and `prices:write` writes them. Under `prices.sales:read` or `prices.purchase:read` the collection answers `404`.

### Saying why

Send `changeReason` beside the change: in a `PATCH` or `PUT` of the price, in the `POST` that makes it, or on an element of a product's `prices`.

```bash
PATCH /v1/prices/com.example.priceId=PRICE-001
{"amount": "120", "changeReason": {"identifiers": {"com.example.reasonId": "SUPPLIER"}}}
```

`200`, the price with its new amount and without the reason:

```json
{"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "PRICE-001"}, "sellers": [], "buyers": [], "amount": "120", "includesTax": false, "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}}}
```

`changeReason` is write-only. No answer echoes it, `~just(changeReason)` leaves it out, and its own address reads empty:

```bash
GET /v1/prices/com.example.priceId=PRICE-001/changeReason
```

`200` `null`.

- **The reason is optional.** The back office has a setting that makes it ask for a reason; that setting does not bind the API. A request without `changeReason`, with `null`, or with a reason whose `active` is `false` is accepted.
- **A reference by an identifier that names no reason creates one**, as references do elsewhere: the new reason has the identifier, no name and `active` `false`. A typo in a reason code therefore passes unseen. Read `/v1/price-change-reasons` first, or name the reason by its `key`.
- **A reason named by a `key` that no reason has is refused** with `400`, `@type` `failed indexing`, `Found no matching 'price change reason' using this index. Check identifiers.` Nothing of the request is written, the new amount included.

### What is recorded

A price's history records its creation, and a change of its amount, currency, VAT basis (`includesTax`), sellers or validity period. A change of its buyers or products alone is not recorded.

The history of a price is not read through the API: no member and no collection returns it. It is shown in the back office.

---

## The Period of a Price

A period, a season or a campaign lists the prices that are valid while its sales window is, in its member `salesPrices` (see [Resource Patterns → Periods, seasons and campaigns](../resource-patterns.md#periods-seasons-and-campaigns); the guide [Run a Campaign](../../guide/examples/campaigns.md) takes one campaign from its first request to its end). A price in that list has no validity period of its own:

- It reads the window's `start` and `end` as its `from` and `to`, and the period in `period`. When the window is moved, the price's `from` and `to` move with it.
- `period` is read-only. A price is bound through the period's `salesPrices`, not by a write to the price: a `PATCH` of `period` answers `200` and stores nothing.
- A bound price is **removed**, not ended, when it is deleted or leaves the period's `salesPrices`. Keep the amount elsewhere if it is needed later.
- Reading `period` takes `periods:read` beside the price scope; under `prices:read` alone it reads `null`.

```bash
GET /v1/prices/com.example.priceId=WINTER-BOOT/period
```

`200`, the campaign:

```json
{"@type": "campaign", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.periodId": "WINTER"}, "name": "Winter sale", "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "STORE-001"}, "name": "City store"}, "purchaseWindow": {"@type": "period purchase window", "identifiers": {"@type": "common identifiers", "key": "<key>"}}, "salesWindow": {"@type": "period sales window", "identifiers": {"@type": "common identifiers", "key": "<key>"}, "start": "2026-12-15T00:00:00.000Z", "end": "2027-01-15T00:00:00.000Z"}}
```

```bash
# The prices of one period, and the prices that are in none
GET /v1/prices~where(period/identifiers/com.example.periodId=WINTER)~with(from,to)
GET /v1/prices~where(period=null)
```

Which price a sale takes is decided as for every price (see [Price Selection Logic](#price-selection-logic)). With an ordinary price of 999 and a campaign price of 799 that both name the store, a sale inside the window takes 799, because the two tie and the lower amount decides; outside the window it takes 999.

---

## Endpoint Matrix

### When to Use What

| Goal | Method | Endpoint | Notes |
|------|--------|----------|-------|
| List all prices | GET | `/v1/prices~take(50)` | Paginate with `~skip` |
| Get single price | GET | `/v1/prices/{id}` | By identifier |
| Get with expansions | GET | `/v1/prices/{id}~with(products,sellers)` | Expand references |
| Create price | POST | `/v1/prices` | Returns created price |
| Create or update | PUT | `/v1/prices/{id}` | Upsert by identifier |
| Update price | PATCH | `/v1/prices/{id}` | Partial update |
| End or delete price | DELETE | `/v1/prices/{id}` | Ends a price that has started (`to` is set, the price is kept); removes one that is yet to start or is bound to a period. See [Ending and Deleting a Price](#ending-and-deleting-a-price) |
| Reopen an ended price | PATCH | `/v1/prices/{id}` | `{"to": null}` |
| Price change reasons | GET, POST, PATCH | `/v1/price-change-reasons` | See [Reasons for a Price Change](#reasons-for-a-price-change) |
| Product's prices | GET | `/v1/products/{id}/prices` | Prices for product |
| Product with prices | GET | `/v1/products/{id}~with(prices)` | Inline expansion |

---

## Finder and Query Patterns

### Pagination with Operators

```bash
# First page
GET /v1/prices~orderBy(amount)~take(100)

# Next page
GET /v1/prices~orderBy(amount)~skip(100)~take(100)

# Count total
GET /v1/prices~count
```

### Pagination with Query Parameters

```bash
# First page
GET /v1/prices?orderby=amount&limit=100

# Next page
GET /v1/prices?orderby=amount&offset=100&limit=100
```

> **Note:** You can mix operators and query parameters. The path operators run first, in the order written; the query parameters are then added after them in this order: `format` -> `where` -> `orderBy` -> `fields` -> `skip` -> `take` -> `simpleJust`. So `~take(2)?orderby=name` takes two and then sorts them; to sort first, write the sort in the path or the limit as `?limit=`.

### Projections

```bash
# Include related data
GET /v1/prices~with(products,sellers,buyers,currency)

# All fields
GET /v1/prices/com.example.priceId=PRICE-001~withAll

# Just specific fields
GET /v1/prices~just(identifiers,amount,currency)
```

### Filtering

```bash
# Prices with sellers expanded
GET /v1/prices~with(sellers)~take(50)

# The prices of one seller: the filter runs on the server
GET /v1/prices~where(sellers~any(identifiers/com.example.storeId=STORE-001))~with(sellers)~take(50)

# Prices in a specific currency
GET /v1/prices~with(currency)~where(currency/identifiers/currencyCode=SEK)~take(50)
```

---

## Error Handling and Validation

### Common 4xx Errors

| Status | Cause | Resolution |
|--------|-------|------------|
| 400 | Invalid amount format | Use string decimal (e.g., "199.00") |
| 400 | Invalid identifier format | Use `com.example.<name>` |
| 200 `null` | No price has that identifier | Check the identifier |
| 409 | A `POST` of one object whose identifier exists | Send it in a list, or `PUT` it at its address ([one object or a list](../overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates)) |

### Field Defaults

The API applies these defaults when fields are omitted:

| Field | Default | Notes |
|-------|---------|-------|
| `currency` | `USD` | Defaults to USD if not specified |
| `amount` | `"0"` | Defaults to zero if not specified |
| `products` | `[]` | Empty array; price applies to no products |

> **The currency of a price is the member `currency`.** Write it as `"currency": {"identifiers": {"currencyCode": "SEK"}}`. A price has no member `currencyCode`: sent beside `amount`, `"currencyCode": "SEK"` is not refused and not stored, the answer is `201`, and the price reads `USD`. See [gotcha 202](../common-gotchas.md#202-a-prices-currency-is-the-member-currency-not-currencycode).
>
> **Recommendation:** Always explicitly set `currency`, `amount`, and `products`. Relying on defaults can cause unexpected behavior (e.g., a price silently defaulting to USD instead of your intended currency).

### Validation Rules

1. **Currency recommendation:**
   ```bash
   # Always include for clarity (defaults to USD if omitted)
   "currency": {"identifiers": {"currencyCode": "SEK"}}
   ```

2. **Amount precision:**
   ```bash
   # Use string for decimal precision
   "amount": "199.99"  # Correct
   "amount": 199.99    # May lose precision
   ```

3. **Products recommendation:**
   ```bash
   # Include products for the price to be useful (defaults to empty if omitted)
   "products": [{"identifiers": {...}}]
   ```

4. **Sellers and buyers are optional:**
   ```bash
   # Empty or omitted = no restriction (applies to all)
   "sellers": [],  # All sellers can use this price
   "buyers": []    # All buyers can use this price
   ```

5. **Namespaced identifiers:**
   ```bash
   # WRONG
   {"identifiers": {"priceId": "..."}}

   # RIGHT
   {"identifiers": {"com.example.priceId": "..."}}
   ```

### Preconditions

Create products, sellers, buyers and currencies before the prices that name them, and check the identifiers.

A reference is resolved when the price is written. What the write answers depends on how the reference names its target:

- **By an identifier that nobody holds.** The reference is not refused: the price is created (`201`) and so is the missing record, as a placeholder. For a product it is a `product node` named `Unnamed product node`, which is not listed under `/v1/products` (`GET /v1/products/com.example.sku=NO-SUCH` answers `null`, `GET /v1/product-nodes/com.example.sku=NO-SUCH` answers the node). For a seller or a buyer it is an `agent` with no name. For a currency it is a currency with only its code, which cannot be deleted through the API (`DELETE /v1/currencies/currencyCode=XXQ` answers `200` with `deletedCount: 0` and the currency stays). A mistyped identifier or currency code therefore gives a price that never applies and a stray record.
- **By a `key` that names nothing.** The write is refused with `400` `failed indexing`.

**Create the product before its prices.** A price that names a product identifier nobody holds is stored (`201`) on a placeholder `product node`. A product created later under that identifier (`POST`, single or array, or `PUT /v1/products/<identifier>`) is a different record. It has no prices: `~with(prices)` reads `"prices": []`, and a sale of it is priced 0. From then on a price cannot name the product by that identifier at all: the write answers `409` `More than one 'product node' carries the used identifier, so it names none of them.`, because two records carry it. Name the product by `key`:

```bash
# Put the product on the price
PATCH /v1/prices/com.example.priceId=PROD-001-SEK
{"products": [{"identifiers": {"key": "<the product's key>"}}]}
```

The price then names the product beside the placeholder (`products` reads both). A new order of the product is priced by that price.

If a price has to be written before its product, write the reference with its type: `"products": [{"@type": "product", "identifiers": {"com.example.sku": "PROD-001"}}]`. The later `PUT /v1/products/com.example.sku=PROD-001` fills the placeholder: one record, with the price.

---

## Integration Playbook: Price Sync

This section provides a phased approach to building a pricing integration.

### Phase 1: Prerequisites

**Checkpoint:** Products, sellers, and currencies exist

```bash
# Verify product exists
GET /v1/products/com.example.sku=PROD-001

# Verify seller exists
GET /v1/stores/com.example.storeId=STORE-001

# Verify currency exists
GET /v1/currencies/currencyCode=SEK
```

### Phase 2: Price Creation

**Checkpoint:** Prices created with proper scoping

```bash
# Use PUT for idempotent sync
PUT /v1/prices/com.example.priceId=PROD-001-STORE-001
{
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "amount": "199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Phase 3: Handling Source Data Formats

**Send each price list in its own basis.** A consumer price list is gross: set `includesTax: true` and send the amounts as they are. A net price list is the default:

```bash
# Consumer price list: amounts as printed on the shelf
PUT /v1/prices/com.example.priceId=PROD-001-SHELF
{
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "amount": "249.00",
  "includesTax": true,
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}

# Net price list: amounts excluding VAT
PUT /v1/prices/com.example.priceId=PROD-001-NET
{
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "amount": "199.20",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

Do not run a gross list through a conversion and then send it without the flag: the two representations are equivalent today, but only the gross one keeps its shelf price through a rate change.

### Phase 4: Bulk Price Sync

```bash
# Sync multiple prices in sequence
PUT /v1/prices/com.example.priceId=PROD-001-PRICE
{"amount": "199.00", "products": [...], "sellers": [...], "currency": {...}}

PUT /v1/prices/com.example.priceId=PROD-002-PRICE
{"amount": "299.00", "products": [...], "sellers": [...], "currency": {...}}

# Or use bulk POST for new prices
POST /v1/prices
[
  {"identifiers": {...}, "amount": "199.00", ...},
  {"identifiers": {...}, "amount": "299.00", ...}
]
```

> **A bulk price write commits in chunks of 200.** If one item fails, that chunk rolls back and every chunk before it stays committed — so an error status can still leave part of the new price list live. A price list that must not go live half-updated is exactly the case for `X-Transaction-Count: all`, which puts the whole array in one transaction:
>
> ```bash
> POST /v1/prices -H "X-Transaction-Count: all" -d '[ ... ]'
> ```
>
> Otherwise, make the sync idempotent and replay the whole array after fixing the bad item. See [Transaction chunking](../../features/streaming.md#3-transaction-chunking).

### Phase 5: Verification

```bash
# Verify prices are created
GET /v1/products/com.example.sku=PROD-001~with(prices)

# Check price details
GET /v1/prices/com.example.priceId=PROD-001-PRICE~with(products,sellers)
```

---

## Case Study: Multi-Store Seasonal Pricing

This case study demonstrates a realistic pricing scenario with multiple stores and seasonal pricing.

### Scenario

- 3 stores (Stockholm, Gothenburg, Malmö)
- 1 product (Winter Jacket)
- Regular price, summer sale price, VIP customer price

### Step 1: Create Base Product

```bash
PUT /v1/products/com.example.sku=JACKET-001
{
  "name": "Premium Winter Jacket",
  "status": "Active",
  "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
}
```

### Step 2: Create Regular Prices (All Stores)

```bash
# Single price for all stores
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "JACKET-001-REGULAR"},
  "products": [{"identifiers": {"com.example.sku": "JACKET-001"}}],
  "sellers": [
    {"identifiers": {"com.example.storeId": "STORE-STOCKHOLM"}},
    {"identifiers": {"com.example.storeId": "STORE-GOTHENBURG"}},
    {"identifiers": {"com.example.storeId": "STORE-MALMO"}}
  ],
  "amount": "2399.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Step 3: Create Summer Sale Price

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "JACKET-001-SUMMER-SALE"},
  "products": [{"identifiers": {"com.example.sku": "JACKET-001"}}],
  "sellers": [
    {"identifiers": {"com.example.storeId": "STORE-STOCKHOLM"}},
    {"identifiers": {"com.example.storeId": "STORE-GOTHENBURG"}},
    {"identifiers": {"com.example.storeId": "STORE-MALMO"}}
  ],
  "amount": "1499.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-06-01T00:00:00Z",
  "to": "2024-08-31T23:59:59Z"
}
```

### Step 4: Create VIP Customer Price

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "JACKET-001-VIP"},
  "products": [{"identifiers": {"com.example.sku": "JACKET-001"}}],
  "sellers": [
    {"identifiers": {"com.example.storeId": "STORE-STOCKHOLM"}},
    {"identifiers": {"com.example.storeId": "STORE-GOTHENBURG"}},
    {"identifiers": {"com.example.storeId": "STORE-MALMO"}}
  ],
  "buyers": [{"identifiers": {"com.example.customerId": "VIP-CUST-001"}}],
  "amount": "1999.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Step 5: Create VIP Summer Sale Price

```bash
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "JACKET-001-VIP-SUMMER"},
  "products": [{"identifiers": {"com.example.sku": "JACKET-001"}}],
  "sellers": [
    {"identifiers": {"com.example.storeId": "STORE-STOCKHOLM"}},
    {"identifiers": {"com.example.storeId": "STORE-GOTHENBURG"}},
    {"identifiers": {"com.example.storeId": "STORE-MALMO"}}
  ],
  "buyers": [{"identifiers": {"com.example.customerId": "VIP-CUST-001"}}],
  "amount": "1199.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-06-01T00:00:00Z",
  "to": "2024-08-31T23:59:59Z"
}
```

### Result Matrix

| Date | Customer | Applicable Price | Amount |
|------|----------|------------------|--------|
| Jan 15 | Regular | JACKET-001-REGULAR | 2399.00 SEK |
| Jan 15 | VIP | JACKET-001-VIP | 1999.00 SEK |
| Jul 15 | Regular | JACKET-001-SUMMER-SALE | 1499.00 SEK |
| Jul 15 | VIP | JACKET-001-VIP-SUMMER | 1199.00 SEK |

### Gross Calculation (25% VAT)

| Net Price | VAT (25%) | Gross Price |
|-----------|-----------|-------------|
| 2399.00 | 599.75 | 2998.75 SEK |
| 1999.00 | 499.75 | 2498.75 SEK |
| 1499.00 | 374.75 | 1873.75 SEK |
| 1199.00 | 299.75 | 1498.75 SEK |

---

## Business Rules and Pitfalls

### Critical Rules

1. **Say which basis a price is in:**
   ```
   A price is net unless includesTax is true. Send a shelf price with
   "includesTax": true; VAT is applied at transaction time either way.
   ```

2. **Currency defaults to USD:**
   ```bash
   # Always include currency explicitly (defaults to USD if omitted)
   "currency": {"identifiers": {"currencyCode": "SEK"}}
   ```

3. **Amount as string for precision:**
   ```bash
   # Use string
   "amount": "199.99"

   # Avoid floating point issues
   "amount": 199.99  # May cause rounding issues
   ```

4. **Query parameter and operator mixing:**
   ```bash
   # Both styles work and can be mixed
   GET /v1/prices~orderBy(amount)~take(10)
   GET /v1/prices?orderby=amount&limit=10
   GET /v1/prices~orderBy(amount)?limit=10
   ```
   When mixed, the path operators run first and the query parameters are added after them: see the note under [Pagination with Query Parameters](#pagination-with-query-parameters).

5. **Namespaced identifiers required:**
   ```bash
   # WRONG
   {"identifiers": {"priceId": "..."}}

   # RIGHT
   {"identifiers": {"com.example.priceId": "..."}}
   ```

6. **Validity period semantics:**
   - `from` is inclusive (price starts applying), `to` is exclusive (the instant the price stops applying)
   - Use full timestamps with timezone
   - Null means no boundary

### Common Mistakes

| Mistake | Result | Fix |
|---------|--------|-----|
| A gross amount sent without `includesTax: true` | Taxed again | Set the flag |
| Omitting currency | Defaults to USD unexpectedly | Always include currency reference explicitly |
| Number instead of string for amount | Precision loss | Use `"199.00"` not `199.00` |
| Wrong validity range | Price not applied | Check `from`/`to` timestamps |
| Expecting sellers=[] to restrict | Price applies to ALL sellers | Use specific seller refs to restrict |
| Expecting the lowest price to win | The most specific price is taken: a store's 120 before a general 100 | Compare the prices on the four criteria of [Selection outcome](#selection-outcome) |
| Listing or summing a product's `prices` without reading `to` | Ended prices are counted: they stay in the list for good | Read `~with(from,to)` and leave out the prices whose `to` has passed |
| Reading `deletedCount: 1` as "the price is gone" | The answer is the same whether the price was ended, removed or already ended | Read the price: `null` means removed |
| Sending a product's price list without identifiers | New prices with new keys on every `PUT` | Give every element an identifier of your own |
| A typo in a `changeReason` identifier | A reason with no name and `active` `false` is created | Read `/v1/price-change-reasons` first, or name the reason by `key` |
| Taking a price out of a period to keep it for later | A bound price is removed, not ended | Keep the amount elsewhere |

### Currency Considerations

- Prices are currency-specific (no automatic conversion)
- Orders must use one currency
- Multi-currency requires separate prices per currency

---

## Related Guides

- [Products](products.md) - Product catalog management
- [VAT](vat.md) - VAT classes, areas and rules; prices that include VAT; net/gross formulas
- [Orders](orders.md) - Using prices in trade orders
- [Exchange Rates](exchange-rates.md) - Currency pairs, maintained rates, the rate of an order
- [Customers](customers.md) - Buyer-specific pricing
- [Stock](stock.md) - Inventory that prices apply to
