# Receipt Discounts & Surcharges — Extraction Guide

How to extract discount and surcharge data from receipts using field expansion. Covers per-item breakdowns, rule references, reason codes, and integration patterns for ERP/accounting systems.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Receipts Reference](../../reference/receipts.md) | [Discount Rules](./discount-rules.md) | [Surcharge Rules](./surcharge-rules.md) | [Operators Reference](../../reference/operators.md)

---

## Table of Contents

1. [Data Model](#data-model)
2. [Receipt Summary Fields](#receipt-summary-fields)
3. [Expanding Items — Per-Line Totals](#expanding-items--per-line-totals)
4. [Expanding Discount Breakdown — Per-Rule Detail](#expanding-discount-breakdown--per-rule-detail)
5. [Deep Expansion — Full Rule Details](#deep-expansion--full-rule-details)
6. [Expanding Surcharges](#expanding-surcharges)
7. [Receipt-Level Surcharges](#receipt-level-surcharges)
8. [Combining Expansions](#combining-expansions)
9. [Filtering and Projecting](#filtering-and-projecting)
10. [Manual vs Automatic Discounts](#manual-vs-automatic-discounts)
11. [Integration Pattern — Accounting Export](#integration-pattern--accounting-export)
12. [Expansion Operator Reference](#expansion-operator-reference)
13. [Pitfalls and Gotchas](#pitfalls-and-gotchas)

---

## Data Model

Receipts store discount and surcharge data at two levels: **receipt-level totals** and **per-item breakdowns**. Understanding this structure is essential for correct extraction.

Members marked `*` are in the default read of their object. Every other member is read only when asked for with `~with(…)` or `~just(…)`.

```
receipt
├── totalDiscountAmount          ← total discount across all items (excl VAT)
├── totalDiscountAmountInclVat   ← same, incl VAT
├── totalDiscountAmountExclVat   ← same, excl VAT
├── surcharges[]                 ← every line's surcharges in one array (the same entries as items[].surcharges[])
│   └── receipt item surcharge
│       ├── reason *  { identifiers, name, ... }       ← always inline
│       ├── amountExclVat *
│       ├── amountInclVat, vatAmount
│       ├── count
│       └── rule?                                      ← the surcharge rule
└── items[] *
    ├── discountAmount *         ← total discount on this line (excl VAT)
    ├── discountAmountInclVat
    ├── discountAmountExclVat
    ├── discountPercentage *
    ├── surchargeAmount *        ← total surcharge on this line (excl VAT)
    ├── surchargeAmountInclVat
    ├── surchargeAmountExclVat
    ├── totalAmountInclVatExclSurcharges
    ├── vatAmountExclSurcharges
    ├── vatAmount
    ├── discounts[]              ← per-rule discount breakdown
    │   └── receipt item discount
    │       ├── reason *      { identifiers, name, active }  ← always inline
    │       ├── amount *      ← excl VAT
    │       ├── couponUses *  ← the coupon uses that enabled the discount; [] when none
    │       ├── manual *      (boolean)
    │       ├── notes *       (string[])
    │       ├── amountInclVat, amountExclVat
    │       └── rule?                                  ← the discount rule
    └── surcharges[]             ← per-rule surcharge breakdown
        └── receipt item surcharge
            ├── reason *  { identifiers, name, ... }    ← always inline
            ├── amountExclVat *
            ├── amountInclVat, vatAmount
            ├── count
            └── rule?                                   ← the surcharge rule
```

A discount's default read is `reason`, `amount`, `couponUses`, `manual`, `notes`; a surcharge's is `reason`, `amountExclVat`. `rule` and the VAT-split amounts are read only when asked for:

```
~with(items~with(discounts~with(rule,amountInclVat,amountExclVat),surcharges~with(rule,amountInclVat,vatAmount,count)))
```

**Two levels of detail:**

- **Summary fields** (`discountAmount`, `surchargeAmount`) — a single number, the total across all applied rules. In the plain read of each item, without expanding `discounts[]` or `surcharges[]`.
- **Breakdown arrays** (`discounts[]`, `surcharges[]`) — per-rule detail showing which specific rule or manual action produced each discount/surcharge. Requires `~with(items~with(discounts))` or `~with(items~with(surcharges))` expansion.

---

## Receipt Summary Fields

Get discount totals without expanding per-item detail.

The plain read of a receipt holds no discount or surcharge total. Its members are `identifiers`, `checkoutId` (on a receipt a till made; an imported receipt, or a till receipt written before receipts carried the member, has no such key), `seller`, `buyer`, `timestamp`, `totalAmount`, `roundingAmount`, `items`, `payments` and `externalSettlements`. The receipt totals are read with `~with(totalDiscountAmount,totalDiscountAmountInclVat,totalDiscountAmountExclVat)` or `~just(…)`. The items, each with `discountAmount` and `surchargeAmount`, are in the plain read; they need no expansion.

```bash
# The plain read, with the three discount totals added
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/{key}~with(totalDiscountAmount,totalDiscountAmountInclVat,totalDiscountAmountExclVat)"
```

```bash
# Get just discount-related totals
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/{key}~just(identifiers,totalAmount,totalDiscountAmount,totalDiscountAmountInclVat)"
```

Response:

```json
{
  "@type": "receipt",
  "identifiers": { "key": "6b401deb013d7b07ba8139933e7c9395", "receiptID": "MPK00000000002" },
  "totalAmount": "169.25",
  "totalDiscountAmount": "39.8",
  "totalDiscountAmountInclVat": "49.75"
}
```

`totalDiscountAmount` is the aggregate across all items — a single number, not per-item detail.

---

## Expanding Items — Per-Line Totals

The items are in a receipt's plain read, each with `discountAmount`, `discountPercentage` and `surchargeAmount`: `~with(items)` adds nothing. The VAT-split members of a line (`discountAmountInclVat`, `discountAmountExclVat`, `surchargeAmountInclVat`, `surchargeAmountExclVat`, `totalAmountInclVatExclSurcharges`, `vatAmountExclSurcharges`, `vatAmount`) are outside the plain read; ask for the ones you need by name.

```bash
# The lines with their VAT-split discount and surcharge amounts
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(discountAmountInclVat,discountAmountExclVat,surchargeAmountInclVat,surchargeAmountExclVat,totalAmountInclVatExclSurcharges))"
```

Response (items excerpt; `receiptText` and `product` are left out). The first line is at 25 % VAT with a 25 % discount, the second at 12 % with a deposit of 1 that includes VAT:

```json
{
  "items": [
    {
      "@type": "receipt item",
      "description": "T-Shirt Summer Collection",
      "quantity": "1",
      "salesAmount": "119.4",
      "taxAmount": "29.85",
      "discountAmount": "39.8",
      "surchargeAmount": "0",
      "totalAmount": "149.25",
      "unitAmount": "159.2",
      "vatPercentage": "25",
      "discountPercentage": "25",
      "discountAmountInclVat": "49.75",
      "discountAmountExclVat": "39.8",
      "surchargeAmountInclVat": "0",
      "surchargeAmountExclVat": "0",
      "totalAmountInclVatExclSurcharges": "149.25"
    },
    {
      "@type": "receipt item",
      "description": "Soda 33cl",
      "quantity": "1",
      "salesAmount": "16.97",
      "taxAmount": "2.14",
      "discountAmount": "0",
      "surchargeAmount": "0.89",
      "totalAmount": "20",
      "unitAmount": "16.97",
      "vatPercentage": "12",
      "discountPercentage": "0",
      "discountAmountInclVat": "0",
      "discountAmountExclVat": "0",
      "surchargeAmountInclVat": "0.9968",
      "surchargeAmountExclVat": "0.89",
      "totalAmountInclVatExclSurcharges": "19.0032"
    }
  ]
}
```

`salesAmount` is the line's net after the discount (159.2 − 39.8). `totalAmount` is `salesAmount` plus `surchargeAmount` plus `taxAmount`; `taxAmount` holds the VAT of the surcharge too. On the second line 16.97 + 0.89 + 2.14 = 20. The deposit's net reads rounded to two decimals and `surchargeAmountInclVat` is worked back from it (`0.9968` for a deposit of 1); the line's `totalAmount` is what the customer pays.

This is what most integrations need for line-level totals. Each item has summary fields for discounts and surcharges without the per-rule breakdown.

---

## Expanding Discount Breakdown — Per-Rule Detail

Get the full per-rule discount breakdown for each item.

```bash
# Expand items with their discount breakdown: each discount in its default read
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(discounts))"

# The same, with the rule (its identifiers and name) and the VAT-split amounts of each discount
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(discounts~with(rule~just(identifiers,name),amountInclVat,amountExclVat)))"
```

Each item's `discounts[]` array contains individual discount entries. The answer of the second request (items excerpt):

```json
{
  "items": [
    {
      "description": "T-Shirt Summer Collection",
      "discountAmount": "39.8",
      "discounts": [
        {
          "@type": "receipt item discount",
          "reason": {
            "@type": "discount reason",
            "identifiers": { "com.example.id": "campaign-summer" },
            "name": "Summer Campaign",
            "active": true
          },
          "amount": "39.8",
          "couponUses": [],
          "manual": false,
          "notes": [],
          "rule": {
            "@type": "discount rule",
            "identifiers": { "com.example.id": "summer-promo-25pct" },
            "name": "Summer 25% off"
          },
          "amountInclVat": "49.75",
          "amountExclVat": "39.8"
        }
      ]
    }
  ]
}
```

The first request answers the same entry without `rule`, `amountInclVat` and `amountExclVat`.

### Receipt Item Discount Fields

| Field | Type | In the default read | Description |
|-------|------|---------------------|-------------|
| `reason` | object | yes | Discount reason — always embedded inline. Has `identifiers`, `name`, `active`. A discount whose rule has no reason reads a reason with the key `nil`, no name and `active` `false`: `{"@type": "discount reason", "identifiers": {"key": "nil"}, "active": false}`. |
| `amount` | decimal | yes | Discount amount (excl VAT) |
| `couponUses` | array | yes | "The discount coupon uses that enabled the discount, if any"; `[]` when none. A use has `coupon`, `enteredCode`, `amount`, `amountInclVat` and `reversed`. See [Discount Coupons → Inspecting Redemption History on Receipts](./discount-coupons.md#inspecting-redemption-history-on-receipts). |
| `manual` | boolean | yes | `true` = cashier-applied manual discount; `false` = automatic from a rule |
| `notes` | string[] | yes | Free-text notes added by cashier (for manual discounts) |
| `amountInclVat` | decimal | no, `~with(amountInclVat)` | Discount amount including VAT |
| `amountExclVat` | decimal | no, `~with(amountExclVat)` | Discount amount excluding VAT |
| `rule` | object? | no, `~with(rule)` | The discount rule. Present for automatic discounts, absent/null for manual. |

An export that groups discounts by `reason.name` must expect the `nil` reason, which has no `name`.

**The `manual` field:**
- `manual: false` → automatic discount from a rule. `rule` references the specific discount rule.
- `manual: true` → cashier-applied manual discount. `rule` will be absent or null. `notes` may contain the cashier's reason.

---

## Deep Expansion — Full Rule Details

Expand the `rule` reference on each discount entry to get the complete discount rule object.

```bash
# Triple-nested: receipt → items → discounts → rule details
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(discounts~with(rule)))"
```

With `rule` expanded, you get the full rule definition including phase, effects, and conditions (the rule is shortened here: its conditions and the rest of its members are left out):

```json
{
  "@type": "receipt item discount",
  "reason": {
    "@type": "discount reason",
    "identifiers": { "com.example.id": "campaign-summer" },
    "name": "Summer Campaign",
    "active": true
  },
  "amount": "39.8",
  "couponUses": [],
  "manual": false,
  "notes": [],
  "rule": {
    "@type": "discount rule",
    "identifiers": { "com.example.id": "summer-promo-25pct" },
    "name": "Summer 25% off",
    "effects": [
      {
        "@type": "percentage discount rule effect",
        "items": ["products"],
        "multiplicity": "PerUnit",
        "targeting": "All",
        "minimumResultingPrice": "0",
        "percentage": "25"
      }
    ],
    "status": "Active",
    "phase": {
      "@type": "discount phase",
      "identifiers": { "com.example.id": "promotions" },
      "name": "Promotions",
      "priority": 300
    },
    "includesTax": true
  }
}
```

### Expanded Discount Rule Fields

| Field | Type | Description |
|-------|------|-------------|
| `@type` | string | Always `"discount rule"` |
| `identifiers` | object | Rule identifiers |
| `name` | string | Rule name |
| `includesTax` | boolean | Whether discount applies to tax-inclusive (`true`) or pre-tax (`false`) prices |
| `reason` | object? | Discount reason reference |
| `phase` | object? | Discount phase with `identifiers`, `name`, `priority` — determines evaluation order |
| `effects` | array | Discount effects — how the discount is calculated |
| `seller` / `buyer` | object? | Scope conditions for the rule |
| `currency` | object? | Currency restriction |
| `items` | object | Item group definitions |
| `time` | object? | Validity window |

---

## Expanding Surcharges

Same expansion pattern applies to surcharges on items.

```bash
# Per-item surcharge breakdown: each surcharge in its default read (reason, amountExclVat)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(surcharges))"

# With the surcharge rule, the VAT split and the count
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(surcharges~with(rule,amountInclVat,vatAmount,count)))"
```

The answer of the second request, with a pant (bottle deposit) surcharge of 1 that includes VAT, on a line at 12 % (the rule is shortened to its own figures):

```json
{
  "items": [
    {
      "description": "Soda 33cl",
      "quantity": "1",
      "surchargeAmount": "0.89",
      "surcharges": [
        {
          "@type": "receipt item surcharge",
          "reason": {
            "@type": "surcharge reason",
            "identifiers": { "com.example.id": "pant" },
            "name": "Pant",
            "discountable": false
          },
          "amountExclVat": "0.89",
          "rule": {
            "@type": "surcharge rule",
            "identifiers": { "com.example.id": "pant-1kr" },
            "name": "Pant 1kr",
            "currency": { "@type": "currency", "identifiers": { "currencyCode": "SEK" } },
            "kind": "Fixed",
            "amount": "1",
            "includesTax": true
          },
          "amountInclVat": "0.9968",
          "vatAmount": "0.1068",
          "count": "1"
        }
      ]
    }
  ]
}
```

The first request answers the same entry with `reason` and `amountExclVat` only. The net is rounded to two decimals and `amountInclVat` is worked back from it, so a deposit of 1 reads `0.9968`; the line's `totalAmount` holds what the customer pays.

### Receipt Item Surcharge Fields

| Field | Type | In the default read | Description |
|-------|------|---------------------|-------------|
| `reason` | object | yes | Surcharge reason — always embedded inline. Has `identifiers`, `name` and `discountable` ("Whether surcharges with this reason are included in the discountable pool when discount rules are applied"). The reason's own `active` (`false` retires a reason without deleting it) is read on `/v1/surcharge-reasons`. See [Surcharge Rules → `active` and `discountable`](./surcharge-rules.md#active-and-discountable). |
| `amountExclVat` | decimal | yes | Surcharge amount excluding VAT |
| `amountInclVat` | decimal | no, `~with(amountInclVat)` | Surcharge amount including VAT |
| `vatAmount` | decimal | no, `~with(vatAmount)` | VAT portion of the surcharge |
| `count` | decimal | no, `~with(count)` | The line's quantity, negative on a return line |
| `rule` | object? | no, `~with(rule)` | The surcharge rule. |

---

## Receipt-Level Surcharges

`receipt.surcharges` lists every line's surcharges in one array. There is no surcharge that belongs to the receipt and to no line: the entries are the same ones as in `items[n].surcharges[]`.

```bash
# Every line's surcharges in one array
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/{key}~just(totalAmount,surcharges,items~just(surchargeAmount,surcharges))"
```

A receipt with two lines that each carry a deposit (the reasons are shortened to their names):

```json
{
  "@type": "receipt",
  "totalAmount": "263.6",
  "surcharges": [
    { "@type": "receipt item surcharge", "reason": { "name": "Pant" }, "amountExclVat": "1.6" },
    { "@type": "receipt item surcharge", "reason": { "name": "Pant" }, "amountExclVat": "0.94" }
  ],
  "items": [
    {
      "@type": "receipt item",
      "surchargeAmount": "1.6",
      "surcharges": [
        { "@type": "receipt item surcharge", "reason": { "name": "Pant" }, "amountExclVat": "1.6" }
      ]
    },
    {
      "@type": "receipt item",
      "surchargeAmount": "0.94",
      "surcharges": [
        { "@type": "receipt item surcharge", "reason": { "name": "Pant" }, "amountExclVat": "0.94" }
      ]
    }
  ]
}
```

**Receipt `surcharges[]` vs `items[n].surcharges[]`:**

| Array | Holds |
|-------|-------|
| `receipt.items[n].surcharges[]` | The surcharges of one line: pant/deposit, environmental fees, per-product fees |
| `receipt.surcharges[]` | The surcharges of all lines, the same entries in one list |

Both arrays contain `receipt item surcharge` entries with the same structure. An export that adds both counts each surcharge twice.

---

## Combining Expansions

Expand multiple fields at once using comma-separated names inside `~with()`.

```bash
# Full discount + surcharge detail in one query
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(discounts,surcharges),surcharges)"
```

This expands:
- `items` — with nested `discounts` and `surcharges` on each item
- `surcharges` — the receipt's list, which repeats every line's surcharges

To also read the `rule` and the VAT-split amounts of every discount and surcharge:

```bash
# Each line's discounts and surcharges with their rule and their VAT-split amounts
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(discounts~with(rule,amountInclVat,amountExclVat),surcharges~with(rule,amountInclVat,vatAmount,count)))"
```

`~with()` accepts comma-separated fields at each nesting level: `~with(discounts,surcharges)` expands both arrays on each item.

---

## Filtering and Projecting

Common query patterns for integrations.

```bash
# Get all receipts from today with discount totals
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/after/2026-03-25T00:00:00.000Z~just(identifiers,timestamp,totalAmount,totalDiscountAmount,totalDiscountAmountInclVat)"

# Get first 100 receipts with items and discounts
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts~with(items~with(discounts))~take(100)"

# Get a single receipt with every member of the receipt itself; the lines stay in their plain read
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/{key}~withAll"
```

### Expansion Operators Compared

| Operator | Behavior |
|----------|----------|
| `~with(field)` | Add specific non-essential fields to the default response |
| `~withAll` | Add every member of the receipt itself; the lines stay in their plain read. For the members of the lines, name them (`~withAll~with(items~with(discounts,surcharges))`) or apply the operator to the lines (`/receipts/{key}/items~withAll`). Can produce large payloads |
| `~just(a,b)` | Return ONLY the listed fields — nothing else |
| `~without(a)` | Exclude specific fields from the default response |
| `?fields=a,b` | Query parameter equivalent of `~just(a,b)` |
| `?fields=all` | Query parameter equivalent of `~withAll` |

---

## Manual vs Automatic Discounts

Receipts can contain both automatic (rule-based) and manual (cashier-applied) discounts on the same item.

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/{key}~with(items~with(discounts~with(rule~just(name),amountInclVat,amountExclVat)))"
```

The shape of the answer, shortened to the members that tell the two kinds apart (an illustration at 25 % VAT):

```json
{
  "items": [
    {
      "description": "Wireless Headphones",
      "discountAmount": "30",
      "discounts": [
        {
          "reason": { "name": "Summer Campaign" },
          "amount": "20",
          "couponUses": [],
          "manual": false,
          "notes": [],
          "rule": { "name": "Summer 20% off" },
          "amountInclVat": "25",
          "amountExclVat": "20"
        },
        {
          "reason": { "name": "Manager Override" },
          "amount": "10",
          "couponUses": [],
          "manual": true,
          "notes": ["Customer complaint - goodwill discount"],
          "rule": null,
          "amountInclVat": "12.5",
          "amountExclVat": "10"
        }
      ]
    }
  ]
}
```

**How to distinguish:**

| `manual` | `rule` | Meaning |
|----------|--------|---------|
| `false` | present | Automatic discount from a configured discount rule |
| `true` | absent/null | Cashier-applied manual discount |

- **`notes`** may contain free-text notes added by the cashier when applying manual discounts
- Multiple discounts can stack on a single item — both automatic and manual
- The item's `discountAmount` is the total across all discount entries

---

## Integration Pattern — Accounting Export

A complete walkthrough for exporting receipt data to an accounting system that needs per-line discount breakdowns with reason codes.

### Step 1: Query receipts for a date range

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/after/{startDate}~with(items~with(discounts~with(rule,amountInclVat,amountExclVat),surcharges~with(rule,amountInclVat,vatAmount,count)))~take(1000)"
```

`rule` and the VAT-split amounts are not in the default read of a discount or a surcharge. Without `~with(rule,…)` on `discounts`, step 3 finds no rule on any discount.

### Step 2: Extract per-item amounts

For each item in the receipt:

| Field | Meaning |
|-------|---------|
| `salesAmount` | The line's net after discounts, excluding VAT and surcharges |
| `discountAmount` | Total discount (excl VAT) |
| `surchargeAmount` | Total surcharge (excl VAT) |
| `totalAmount` | Final amount after everything |
| `discounts[]` | Breakdown by reason/rule |
| `surcharges[]` | Breakdown by reason/rule |

### Step 3: Map to accounting categories

- Group discounts by `reason.name` for reporting. A discount whose rule has no reason reads a reason with the key `nil` and no `name`: give it a group of its own
- Use `rule.identifiers` to match against ERP discount codes
- Use the `manual` flag to separate manual overrides from system-applied discounts

```
For each receipt:
  For each item:
    net_sales        = item.salesAmount   # after discounts, excluding VAT
    discount_total   = item.discountAmount
    surcharge_total  = item.surchargeAmount
    line_total       = item.totalAmount   # including VAT and surcharges

    For each discount in item.discounts:
      erp_code     = discount.rule?.identifiers["com.example.erpCode"]
      reason_name  = discount.reason.name
      is_manual    = discount.manual
      amount       = discount.amount
```

### Step 4: Count each surcharge once

Take the surcharges from the lines. `receipt.surcharges[]` repeats every line's surcharges in one array and holds nothing else: an export that adds both counts each surcharge twice.

---

## Expansion Operator Reference

Quick reference for field expansion operators used with receipts.

| Operator | Meaning | Example |
|----------|---------|---------|
| `~with(field)` | Add a member that is outside the plain read | `~with(surcharges)` |
| `~with(a,b)` | Add several | `~with(surcharges,totalDiscountAmount)` |
| `~with(a~with(b))` | Nested expansion | `~with(items~with(discounts))` |
| `~with(a~with(b~with(c)))` | Deep nesting | `~with(items~with(discounts~with(rule)))` |
| `~with(a~with(b,c))` | Multiple nested | `~with(items~with(discounts,surcharges))` |
| `~withAll` | Every member of the receipt itself; the lines stay in their plain read | `receipts/{key}~withAll` |
| `~just(a,b)` | Return ONLY these fields | `~just(identifiers,totalAmount)` |
| `~without(a)` | Exclude specific fields | `~without(items)` |
| `?fields=a,b` | Query param equivalent of `~just` | `?fields=identifiers,totalAmount` |
| `?fields=all` | Query param equivalent of `~withAll` | `?fields=all` |

---

## Pitfalls and Gotchas

<a id="direct-item-subpaths-dont-work-for-discounts"></a>

### A direct item subpath reads one line's discounts

A line's discounts can be read at the line's position:

```bash
# The discounts of the first line: an array, [] when the line has none
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/{id}/items/0/discounts"
```

To read the discounts of every line, expand the items in one read:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/{id}~with(items~with(discounts))"
```

### `reason` is inline, `rule` is asked for

The discount `reason` (name, active flag) is **always embedded** in the response — you don't need `~with()` for it. `rule` and the VAT-split amounts are outside the default read of a discount and of a surcharge (see [Data Model](#data-model)) and are read only when asked for: `~with(items~with(discounts~with(rule,amountInclVat,amountExclVat),surcharges~with(rule,amountInclVat,vatAmount,count)))`. `~with(rule)` answers the full rule, with effects, phase and conditions; `rule~just(identifiers,name)` keeps it short.

### A rule without a reason gives a `nil` reason

A discount whose rule has no reason reads `"reason": {"@type": "discount reason", "identifiers": {"key": "nil"}, "active": false}`: the key `nil`, no name, `active` `false`. An export that groups by `reason.name` must expect it.

### `discountAmount` vs `discounts[].amount`

The `discountAmount` on a receipt item is the **total** discount across all applied rules. Each `discounts[].amount` is the discount from **one specific** rule or manual discount. They won't match when multiple discounts are applied (an illustration):

```json
{
  "discountAmount": "45",
  "discounts": [
    { "reason": { "name": "Promo" }, "amount": "30" },
    { "reason": { "name": "Staff" }, "amount": "15" }
  ]
}
```

### Package and bundle discounts are split per line

A rule that prices several units together — "any 3 for 499", a 3-for-2 — is recorded as a **separate discount row on each matched line**, split in proportion to each line's value. There is no receipt-level "bundle" entry to look for; each line's `discounts[]` entry carries its own `amount` and, when asked for, `amountInclVat` / `amountExclVat` and the same `rule`. What each line pays is in minor units and the lines sum to the package price. The discount is rounded to minor units excluding VAT, and `amountInclVat` is that amount with VAT added, not rounded: three units at 200, 200 and 300 incl. VAT (25 %) sold for 499 read `amount` 45.94, 45.94, 68.91 (sum 160.79) and `amountInclVat` 57.425, 57.425, 86.1375. To know what was paid per unit read `unitAmountAfterDiscountInclVat`; do not derive it from `unitAmountInclVat` − `amountInclVat` rounded. A return refunds the returned line's recorded share, pro-rated by quantity — the pricing rules are not re-run. See [Discount Rules → Example 19](./discount-rules.md#example-19-package-price-any-3-t-shirts-for-499) and [What Happens on a Return](./discount-rules.md#what-happens-on-a-return).

### Surcharges don't have `manual` or `notes`

Unlike discounts, surcharges are always automatic — they're applied by surcharge rules. There is no manual surcharge mechanism, so surcharge entries have no `manual` or `notes` fields.

### `~withAll` can be expensive

`~withAll` on a receipt adds every member of the receipt itself, which returns a very large payload; the lines stay in their plain read, without `discounts` and `surcharges`. Use `~with()` with specific fields for production integrations.

### Surcharges have `count`, discounts don't

The `count` on a surcharge is the line's quantity, negative on a return line: a return of one bottle reads `"count": "-1"`. Discounts don't have an equivalent count field.

### Receipt-level vs item-level surcharges

`receipt.surcharges[]` repeats the entries of every `receipt.items[n].surcharges[]` in one array. There is no surcharge that belongs to the receipt and to no line. Count the surcharges from one of the two places, not both.

### A dotted name in `fields` reads nothing

`?fields=items.discounts,surcharges` answers `"items.discounts": null`: a dotted name in `fields` is read as one member name. Write `~just(items~with(discounts))`.
