# Receipts Data Guide

This guide explains how to fetch, paginate, and interpret receipt data from the CommerceOS API for BI and analytics use cases.

---

## Table of Contents

1. [Overview](#overview)
2. [Creating (Importing) Receipts](#creating-importing-receipts)
3. [Fetching Receipts](#fetching-receipts)
4. [Pagination at Scale](#pagination-at-scale)
5. [BI Alignment: Stable Keys for Export](#bi-alignment-stable-keys-for-export)
6. [Item Unit Amounts (VAT-Explicit)](#item-unit-amounts-vat-explicit)
7. [Return Lines: `restock`](#return-lines-restock)
8. [Discounts](#discounts)
9. [Instances (IMEI/Serial Data)](#instances-imeiserial-data)
10. [Item-to-Receipt Navigation (the `receipt` backlink)](#item-to-receipt-navigation-the-receipt-backlink)
11. [Receipts of One Checkout (`checkoutId` and `checkoutSiblings`)](#receipts-of-one-checkout-checkoutid-and-checkoutsiblings)
12. [Item-to-Order Navigation (the `orderItems` member)](#item-to-order-navigation-the-orderitems-member)
13. [Names, Notes and Delivery (the Members the Back Office Shows)](#names-notes-and-delivery-the-members-the-back-office-shows)
14. [Finder and Relative Access](#finder-and-relative-access)
15. [A Receipt as Text](#a-receipt-as-text)
16. [Example: Complete BI Export Query](#example-complete-bi-export-query)
17. [Related Documentation](#related-documentation)

---

## Overview

Receipts are immutable records of completed sales at a point of sale. Each receipt captures what was bought, how much was paid, any discounts applied, and taxes charged. Unlike trade orders (which represent pending or in-progress transactions), receipts represent transactions that have already happened.

**Key characteristics:**
- **Immutable after creation:** What a receipt records of the sale cannot be changed once it is created. Two things can be written on a receipt afterwards, both under `receipts:write` and not under `retail:write`: its `labels` (`/v1/receipts/{id}/labels`, see [Labels](../guide/examples/labels.md)) and its dynamic properties. A key that writes receipts can also give a receipt an identifier of your own in `identifiers`: `PATCH /v1/receipts/{id}` with `{"identifiers": {"com.example.originalReceiptKey": "<value>"}}` answers `200`, and the receipt then reads the identifier and answers at `/v1/receipts/com.example.originalReceiptKey=<value>`. Under `retail:read` and `retail:write` a receipt's labels are read-only. Write the labels at `/v1/receipts/{id}/labels` (`PATCH /v1/receipts/{id}/labels` with `{"remove": [...]}` removes them); a `PATCH` of the receipt whose address projects into the list (`~just(labels~just(name))`) answers `200` and removes nothing ([Operators → Projections on a write](operators.md#projections-on-a-write))
- **Importable:** Receipts can be imported via `POST /v1/receipts` for migration or external system integration
- **Timestamped:** Every receipt has a `timestamp` field for chronological ordering
- **Complete:** Each receipt includes items, payments, VAT breakdowns, and optional discounts

---

## Creating (Importing) Receipts

Receipts can be imported into CommerceOS via `POST /v1/receipts`. This is typically used for:
- Migrating historical receipt data from legacy systems
- Importing receipts from external POS systems
- Integration scenarios where receipts are created outside CommerceOS

### Required Fields on Create

| Field | Type | Description |
|-------|------|-------------|
| `identifiers.receiptID` | string | Human-readable receipt ID (e.g., `"EXA00000000012"`) |
| `prefix` | string | Store/terminal prefix (e.g., `"EXA"`) |
| `ordinal` | decimal (string) | Sequential number within prefix (e.g., `"1"`) |
| `timestamp` | date-time | Transaction timestamp (read-only after creation) |
| `seller` | agent | Store or company that sold the products |
| `buyer` | agent | Customer or company that purchased |
| `posTerminal` | POS terminal | The POS terminal associated with the receipt |
| `currencyCode` | string | Currency code (e.g., `"SEK"`) |
| `items` | array | At least one receipt item (product, quantity, unitAmount; a line may also carry `discounts`, see below) |

### Optional Fields on Create

| Field | Type | Description |
|-------|------|-------------|
| `payments` | array | Payment records (not required; a POS receipt usually has at least one) |
| `user` | user | The cashier. Left out, it is the calling user |
| `device` | device | The receipt's device |
| `relationship` | trade relationship | The receipt's trade relationship |
| `items[].discounts` | array | Discounts of the line, each with a `reason` and an `amount`. Each is stored as a fixed-amount manual discount with that reason |

A line takes `product`, `quantity`, `unitAmount` and `discounts`. The `amount` of a line discount is taken per unit and including VAT, and the line reads it back as its discount amount excluding VAT: `"amount": "20"` on a line of `quantity` 2 at 25 % VAT is a discount of 40 including VAT, 32 excluding.

`payments[].method` names a payment method by its `methodId`. An id that no payment method has is not refused: the import creates a payment method with that id and no name. Create your payment methods first, or check `GET /v1/payment-methods/methodId=<id>`.

The import prices the lines as a sale made now: a discount rule that is active for the product and the seller is applied on top of the `unitAmount` sent, and shows as a line discount with `manual: false`. Import history with no rule in force for those products, or check `totalDiscountAmount` after the import.

An import also makes a fulfilled trade order for the receipt, which its lines read in `orderItems`: see [Cardinality and empty results](#cardinality-and-empty-results).

### Example Import

```bash
POST /v1/receipts
Content-Type: application/json

[
  {
    "identifiers": { "receiptID": "EXA00000000011" },
    "prefix": "EXA",
    "ordinal": "1",
    "seller": { "identifiers": { "com.example.storeId": "STORE-001" } },
    "buyer": { "identifiers": { "com.example.customerId": "CUST-001" } },
    "posTerminal": { "identifiers": { "com.example.posId": "POS-001" } },
    "currencyCode": "SEK",
    "timestamp": "2025-02-13T09:20:32.710Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "PHONE-001" } },
        "quantity": "1",
        "unitAmount": "5999.20"
      }
    ],
    "payments": [
      {
        "method": "com.heads.cash",
        "amount": "7499.00",
        "consumerPrintout": "CASH PAYMENT\nAmount: 7499.00 SEK",
        "merchantPrintout": "CASH PAYMENT\nAmount: 7499.00 SEK\nKeep this receipt"
      }
    ]
  }
]
```

The seller, the product and the POS terminal exist before the import, and the terminal is one of the seller's (its `associatedNode` is the selling store). A terminal reference that no terminal holds answers `400` `A posTerminalName name is required`: a terminal is created with `identifiers.posTerminalName`, and can carry a further identifier of your own beside it (`{"identifiers": {"posTerminalName": "Till 1", "com.example.posId": "POS-001"}, "associatedNode": {…the store…}}`). A terminal of another store refuses the import. A product that does not exist answers `400` `No VAT rate applies to Unnamed product; the line cannot be posted until a VAT rule covers it.` A buyer that does not exist is created as an agent with that identifier and no name. A body that is an array answers `200` with an array; a single object answers `201`.

### What an Import Refuses on a Line

An imported receipt is a sale: every line has a `quantity` above zero and a `unitAmount` of zero or more. A line with a negative value refuses the whole import with `400`, and no receipt is stored.

| Line | Answer |
|------|--------|
| `"quantity": "-1"` | `400` with `details` `Cannot observe a negative instance.` |
| `"unitAmount": "-100.00"` | `400` with `details` `Amount cannot be negative.` |

The values are refused as strings and as JSON numbers alike. A return receipt as a till writes it, with negative quantities on its lines, is therefore not a body to import. A negative `payments[].amount` is not refused: the payment reads `"paymentType": "REFUND"`, and the receipt is still a sale, with `"type": "Sale"` and a positive `totalAmount`.

---

## Fetching Receipts

### Base Collection

```bash
# Every receipt, in no time order: the whole collection in one answer. Add `~take(n)` or `?limit=n`
GET /v1/receipts

# Get a single receipt by database key
GET /v1/receipts/{key}

# Get a single receipt by receipt ID
GET /v1/receipts/receiptID=EXA00000000012
```

### Ordering by Timestamp

For BI and analytics, you typically want receipts in chronological order:

```bash
# Latest receipts first (most recent)
GET /v1/receipts~orderBy(timestamp:desc)~take(200)

# Oldest receipts first
GET /v1/receipts~orderBy(timestamp)~take(200)
```

### Using Receipt Identifiers

A receipt has two identifiers of the server's, `key` and `receiptID`, and is addressed by either, or by an identifier of your own once it has one:

| Identifier | Description | Example |
|------------|-------------|---------|
| `key` | Database key (internal, stable) | `6b401deb013d7b07ba8139933e7c9395` |
| `receiptID` | Human-readable ID printed on receipt | `EXA00000000012` |

```bash
# Lookup by receiptID
GET /v1/receipts/receiptID=EXA00000000012

# Lookup by database key
GET /v1/receipts/6b401deb013d7b07ba8139933e7c9395
```

`prefix` and `ordinal` are members of the receipt, outside its plain read: ask for them with `~with(prefix,ordinal)`, and filter on them with `~where(prefix=EXA)` or the finder. `/v1/receipts/prefix=EXA` answers `404`.

| Member | Description | Example |
|--------|-------------|---------|
| `prefix` | Store/terminal prefix | `EXA` |
| `ordinal` | Sequential number within prefix | `"2"` |

---

## Pagination at Scale

When exporting large volumes of receipt data, proper pagination is essential.

### Using Operators (Recommended for Complex Queries)

```bash
# Page 1: First 200 receipts
GET /v1/receipts~orderBy(timestamp:desc)~take(200)

# Page 2: Skip first 200, take next 200
GET /v1/receipts~orderBy(timestamp:desc)~skip(200)~take(200)

# Page 3: Skip first 400, take next 200
GET /v1/receipts~orderBy(timestamp:desc)~skip(400)~take(200)
```

### Using Query Parameters (Simple Cases)

```bash
# Page 1
GET /v1/receipts?orderby=timestamp:desc&limit=200

# Page 2
GET /v1/receipts?orderby=timestamp:desc&limit=200&offset=200

# Page 3
GET /v1/receipts?orderby=timestamp:desc&limit=200&offset=400
```

**Query Parameter Normalization**

Query parameters can be mixed with path operators. The path operators run first, in the order written; the query parameters are then added after them in this order:

```
format → where → orderBy → fields → skip → take → simpleJust
```

Among query parameters, sorting (orderBy) runs before pagination (skip/take), whatever their order in the URL. A `~take` in the path runs before an `?orderby=`. For example:

```bash
# These produce equivalent results:
GET /v1/receipts?orderby=timestamp:desc&limit=100&offset=50
GET /v1/receipts~orderBy(timestamp:desc)~skip(50)~take(100)
GET /v1/receipts~orderBy(timestamp:desc)?limit=100&offset=50
```

See the [Operators Reference](operators.md#query-parameter-normalization) for details.

### Incremental Pulls by Timestamp

For ongoing BI synchronization, pull a time window and page it to its end, sorted on `identifiers/key`:

```bash
# The receipts after the start of your last pull, less 60 seconds
GET /v1/receipts/after/2025-02-13T09:19:32.710Z?orderby=identifiers/key&limit=500
# → 200, X-Cursor-Next: <token>, X-Has-More: true while the window holds more than 500

# Next page: the same request with the token, until X-Has-More: false
GET /v1/receipts/after/2025-02-13T09:19:32.710Z?orderby=identifiers/key&limit=500&after=<token>
```

The route places a receipt by its `timestamp` member, the time of the sale given when the receipt is imported, not by the time it was written. A receipt imported late with an older sale time lands before the window of the pull that follows, and that pull does not read it.

Note the start of each pull before its first page, save it when the walk has ended, and write what you read by `identifiers/key`. Do not move the time in the path to the last `timestamp` read, and do not build on what the route answers for a receipt stamped exactly at the time: pull from a little before the last time seen and drop repeats by key. The whole loop is in [Pulling Changes Without Losing Any](../guide/pulling-changes.md); the first load of a history is in [BI Receipts Analytics → Full Historical Export](integration-templates/bi-receipts-analytics.md#full-historical-export).

---

## BI Alignment: Stable Keys for Export

When building BI exports, use these stable fields as keys:

### Receipt-Level Keys

| Field | Stability | Use Case |
|-------|-----------|----------|
| `identifiers.key` | Immutable | Primary key in data warehouse |
| `identifiers.receiptID` | Immutable | Human-readable identifier |
| `timestamp` | Immutable | Partitioning, incremental sync |
| `checkoutId` | Immutable; left out of the default body on receipts created before the member existed and on imported receipts — a strict consumer treats the key as optional, not only nullable; a path read or a projection answers `null` | Grouping the documents of one POS checkout — the Return and the Sale receipt of a return-and-purchase basket share it. See [Receipts of One Checkout](#receipts-of-one-checkout-checkoutid-and-checkoutsiblings) |

### Recommended Export Fields

```bash
# Every member of the receipt itself; each line in its plain read
GET /v1/receipts/{id}?fields=all

# Or using operators
GET /v1/receipts/{id}~withAll

# With the line members an export needs
GET /v1/receipts/{id}~withAll~with(items~with(discounts,instances,restock))
```

**Core fields for BI export:**

| Field | Type | Description |
|-------|------|-------------|
| `identifiers.key` | string | Database key |
| `identifiers.receiptID` | string | Printed receipt ID |
| `checkoutId` | string | The checkout that produced the receipt, shared by every document of one POS finalize. In the plain read of a receipt a till made; left out of the plain read of an imported receipt and of a till receipt written before receipts carried the member |
| `checkoutSiblings` | array | The other receipts of the same checkout (`~with(checkoutSiblings)`) |
| `seller` | agent | Store or company that sold |
| `buyer` | agent | Customer |
| `timestamp` | date-time | Transaction time |
| `currencyCode` | string | Currency code (e.g., "SEK") |
| `totalAmount` | decimal | Grand total including VAT |
| `totalTaxAmount` | decimal | Total VAT amount |
| `totalDiscountAmount` | decimal | Total discount applied (excluding VAT) |
| `roundingAmount` | decimal | Cash rounding adjustment |
| `totalPayableAmount` | decimal | Amount due |
| `totalPaidAmount` | decimal | Amount paid |
| `totalExternalSettlementsAmount` | decimal | Total amount settled outside POS |
| `vatGroups` | array | VAT breakdown by area, treatment, rate and exemption reason (`~with(vatGroups)`) |
| `payments` | array | Payment transactions |
| `externalSettlements` | array | External payments from webshop/invoice |
| `items` | array | Line items |

### VAT Groups Structure

A VAT group summarizes the lines that share an **area, treatment, percentage and exemption reason**:

```json
{
  "@type": "VAT group",
  "percentage": "25",
  "vatArea": "Sverige",
  "treatment": "Standard",
  "quantity": "1",
  "netAmount": "800",
  "grossAmount": "1000",
  "vatAmount": "200"
}
```

| Field | Description |
|-------|-------------|
| `percentage` | The rate |
| `vatArea` | The name of the VAT area the lines were taxed in |
| `treatment` | `Standard`, `ZeroRated`, `Exempt`, `ReverseCharge`, `IntraEuSupply`, `Export` or `OutsideScope` |
| `exemptionReason` | The VATEX code when the treatment carries one; omitted when empty |
| `quantity`, `netAmount`, `grossAmount`, `vatAmount` | The group's totals |

Two groups can share a percentage: a `ZeroRated` domestic line and an `Export` line both read `"percentage": "0"`. A consumer that keys by percentage alone must sum the groups; a consumer that reports by treatment can read it off the group. Each line also carries what it was taxed by, as the non-essential members `vatArea`, `vatTreatment`, `vatExemptionReason` and `supplyKind` on the receipt item (`~with(vatArea,vatTreatment,vatExemptionReason,supplyKind)`). See [Working with VAT → VAT in Receipts and Z Reports](working-with/vat.md#vat-in-receipts-and-z-reports).

### Payments Structure

Each payment records a transaction:

```json
{
  "identifiers": {
    "key": "abc123",
    "transactionId": "550e8400-e29b-41d4-a716-446655440000"
  },
  "paymentType": "PAYMENT",
  "method": "com.heads.card",
  "amount": "1000",
  "currencyCode": "SEK",
  "consumerPrintout": "CARD PAYMENT\nAmount: 1000.00 SEK\nCard: ****1234\nApproved",
  "merchantPrintout": "CARD PAYMENT\nAmount: 1000.00 SEK\nCard: ****1234\nApproved\nKeep this receipt"
}
```

**Required fields (on create):**
- `method`: Payment method identifier (string, e.g., `"com.heads.card"`)
- `amount`: Payment amount (positive for payments, negative for refunds)

**Optional fields (on create):**
- `consumerPrintout`: Text printed on customer receipt copy (recommended for display)
- `merchantPrintout`: Text printed on merchant receipt copy (recommended for display)

> **Note:** While `consumerPrintout` and `merchantPrintout` are not enforced by the importer, they are recommended for displaying payment details on receipts.

**Read-only fields (derived at runtime):**
- `paymentType`: Derived from payment direction—`"PAYMENT"` for positive amounts (incoming), `"REFUND"` for negative amounts (outgoing)
- `currencyCode`: Always matches the receipt's currency; derived from the payment record
- `transactionId`: Auto-generated UUID when importing receipts; read-only after creation

**The means of a payment.** `means` names what paid and is asked for with `~with(means)`: `GET /v1/receipts/{id}~just(payments~with(means))`. A payment made from a wallet (a gift card, a voucher, a store-credit wallet) reads it as a `wallet payment means`. A payment that no wallet made reads `"means": null`; that holds for the `com.heads.store-credit` payments by which the till settles a return-and-purchase basket too.

| Member of `means` | What it holds |
|---|---|
| `title` | A text for display, such as `Gift Card **** V8D8` |
| `walletId` | The wallet's serial number at its provider. Together with `providerId` it identifies the wallet |
| `providerId` | The id of the wallet's provider |
| `provider` | The display name recorded with the payment |
| `maskedCode` | The masked code of the wallet |
| `validThru` | The wallet's expiry as recorded with its first payment. The current one is `balance.validThru` on the wallet |

The answer in full, and the filters that find a wallet's payments, are in [Gift Cards & Vouchers → The receipt of the sale](../guide/examples/wallets.md#the-receipt-of-the-sale).

### External Settlements Structure

External settlements balance a receipt against payments that happened outside the POS system. Used when an order was partially or fully paid elsewhere—like through a webshop payment or an invoice—before being completed at the register.

```json
{
  "externalSettlements": [
    {
      "amount": "2500",
      "referencedPayment": {
        "@type": "payment order",
        "identifiers": {"key": "..."}
      }
    }
  ],
  "totalExternalSettlementsAmount": "2500"
}
```

**Fields:**
- `amount`: The settlement amount
- `referencedPayment`: Optional reference to the payment order this settlement corresponds to

**Accessing external settlements:**

```bash
# Get external settlements for a receipt
GET /v1/receipts/{id}/externalSettlements

# Get the total
GET /v1/receipts/{id}/totalExternalSettlementsAmount
```

---

## Item Unit Amounts (VAT-Explicit)

A receipt line carries its unit price in four forms. All four are read-only decimals — receipts are immutable records.

| Member | VAT | Discounts | Included by default | Value |
|--------|-----|-----------|---------------------|-------|
| `unitAmount` | excluding | before | **yes** (essential) | The unit price excluding VAT. On an imported receipt it is the `unitAmount` sent; a discount rule in force at the import is applied on top of it, as a line discount ([Optional Fields on Create](#optional-fields-on-create)) |
| `unitAmountExclVat` | excluding | before | no — request with `~with(...)` | The same number as `unitAmount` |
| `unitAmountInclVat` | including | before | no — request with `~with(...)` | The unit price including VAT |
| `unitAmountAfterDiscountInclVat` | including | **after** | no — request with `~with(...)` | The net unit price actually charged, including VAT |

`unitAmountExclVat` and `unitAmountInclVat` have the names of the pair on `trade order item`, so a consumer that reads both order lines and receipt lines can use one field name for each concept across both. The difference is writability: on an order line `unitAmountExclVat` can be set to override computed pricing (see [Manual Unit Amounts](working-with/orders.md#manual-unit-amounts)); on a receipt line it is read-only.

`unitAmountAfterDiscountInclVat` fills the one cell the other three miss — see [The net unit price](#the-net-unit-price-unitamountafterdiscountinclvat) below.

### Requesting them

All three VAT-explicit members are **non-essential** — the same treatment as `discountAmountInclVat` / `discountAmountExclVat` on the same type. They are absent from a default item payload; ask for them explicitly:

```bash
# One line, both VAT-explicit unit prices
GET /v1/receipts/receiptID=EXA00000000012/items~first~with(unitAmountExclVat,unitAmountInclVat)

# Every line on a receipt
GET /v1/receipts/receiptID=EXA00000000012~with(items~with(unitAmountExclVat,unitAmountInclVat))

# Or project exactly the columns an export needs
GET /v1/receipts/receiptID=EXA00000000012/items~just(description,quantity,unitAmountExclVat,unitAmountInclVat,vatPercentage)

# All four unit amounts on one line — list price and net price side by side
GET /v1/receipts/receiptID=EXA00000000012/items~first~with(unitAmountExclVat,unitAmountInclVat,unitAmountAfterDiscountInclVat)
```

The first of those returns a line like this — note that `unitAmountExclVat` repeats `unitAmount`, and that at 25% VAT `unitAmountInclVat` is the gross counterpart:

```json
{
  "description": "Smartphone X",
  "quantity": "1",
  "unitAmount": "5999.2",
  "unitAmountExclVat": "5999.2",
  "unitAmountInclVat": "7499",
  "vatPercentage": "25"
}
```

`~withAll` and `?fields=all` on the lines (`/v1/receipts/{id}/items~withAll`) include them as well; on the receipt they do not reach into the lines.

### `unitAmount` and `unitAmountExclVat` are one number

`unitAmount` is in the plain read and excludes VAT. `unitAmountExclVat` is the same number under a name that says so. Reach for the explicit pair when a downstream system tells net from gross and the name should carry it.

### The net unit price: `unitAmountAfterDiscountInclVat`

The other three unit amounts are all **list prices** — what one unit cost before the line's discounts were applied. The figures that reflect what was actually charged are the line *totals*, `salesAmount` (excluding VAT) and `totalAmount` (including VAT). That leaves one obvious cell empty: the price actually charged **per unit**, including VAT. `unitAmountAfterDiscountInclVat` is that cell:

```
unitAmountAfterDiscountInclVat = totalAmount ÷ quantity
```

It is the per-unit counterpart of `totalAmount`, exactly as `unitAmountInclVat` is the per-unit counterpart of the line's gross value.

**Reach for it when you are pricing part of a line.** Crediting or charging some — but not all — of the units on a discounted line is the case it exists for: a per-unit return credit, a partial refund, a partially-picked click-and-collect line. Multiply this field by the number of units involved rather than dividing a line total or scaling a pre-discount unit price by hand.

This is also what a return refunds: the line's recorded share, pro-rated by the returned quantity. Pricing rules are not re-run on a return, so a bundle or package discount recorded on the line at sale time is neither re-evaluated nor clawed back — see [Discount Rules → What Happens on a Return](../guide/examples/discount-rules.md#what-happens-on-a-return).

Because the value comes from dividing a recorded incl-VAT total, `unitAmountAfterDiscountInclVat × quantity` reconstructs `totalAmount` exactly. Deriving a net incl-VAT unit price yourself — by scaling a rounded excl-VAT unit price by the VAT rate — does not; rounding at the unit level puts the reconstructed line total a cent or two off the recorded one.

**Worked example.** A line of two units at a 5999.20 list price (excl. VAT, 25% VAT), discounted by 1998.40 excl. VAT:

```bash
GET /v1/receipts/receiptID=EXA00000000012/items~first~with(unitAmountInclVat,unitAmountAfterDiscountInclVat)
```

```json
{
  "description": "Smartphone X",
  "quantity": "2",
  "unitAmount": "5999.2",
  "unitAmountInclVat": "7499",
  "unitAmountAfterDiscountInclVat": "6250",
  "discountAmount": "1998.4",
  "salesAmount": "10000",
  "totalAmount": "12500",
  "vatPercentage": "25"
}
```

The customer paid 6250.00 per phone, not the 7499.00 list price; crediting one of the two phones is `6250.00 × 1`, and `6250.00 × 2` is the recorded `totalAmount`.

**Sign on returns is positive.** Like every other unit amount, this is a per-unit magnitude. On a return line both `totalAmount` and `quantity` are negative, so their quotient is positive — a return of one phone reports `6250`, not `-6250`. A credit note that needs a negative figure applies that sign itself; the line's `type` (or the sign of `quantity`) tells you which way it goes. Multiplying by the line's *signed* `quantity` recovers the signed `totalAmount`.

**It reflects surcharges too, not only discounts.** `totalAmount` includes any surcharge applied to the line, while `unitAmountInclVat` excludes surcharges. So the two members differ along two dimensions, and on a line where the surcharge outweighs the discount `unitAmountAfterDiscountInclVat` can be *higher* than `unitAmountInclVat`. Do not read the gap between them as a per-unit discount — for that, use `discountAmount` / `discountAmountInclVat` (see [Discounts](#discounts)).

Like the VAT-explicit pair, it is **non-essential** — request it explicitly:

```bash
GET /v1/receipts/receiptID=EXA00000000012/items~first~with(unitAmountAfterDiscountInclVat)
```

### Two things to watch

- **`unitAmount`, `unitAmountExclVat` and `unitAmountInclVat` are pre-discount unit prices.** All three describe the price of one unit before any line discount is applied. The post-discount figures on a line are the line *totals* — `salesAmount` (excluding VAT) and `totalAmount` (including VAT) — and, per unit, `unitAmountAfterDiscountInclVat`. Multiplying one of the first three by `quantity` gives the gross line value, not what the customer actually paid for that line.
- **A zero-quantity line reports zero.** All four members are derived per unit, and are reported as `0` when the line quantity is zero rather than failing on the division.

---

## Return Lines: `restock`

A return line says whether the returned units went back into stock. `restock` on `receipt item` is read-only, may be `null`, and is **non-essential** — ask for it on the lines: `…/items~with(restock)`, `…/items~withAll`, or `~with(items~with(restock))` on the receipt; `~withAll` on the receipt does not add it:

> Whether the returned units went back into stock, as chosen at the till (the return reason's default unless the cashier changed it); null when this receipt item is not a return

```bash
# Every line of a return receipt, with the restock flag
GET /v1/receipts/receiptID=EXA00000000012/items~with(restock)

# Receipt and lines in one request
GET /v1/receipts/receiptID=EXA00000000012~with(items~with(restock))
```

| Line | `restock` |
|---|---|
| a return the cashier put back into stock | `true` |
| a return the cashier kept aside (damaged, to the supplier, written off) | `false` |
| a sale line, on any receipt | `null` |

`~with(restock)` answers `"restock": null` on a sale line. Under `~withAll` on the lines (`/v1/receipts/{id}/items~withAll`) a sale line leaves the member out and a return line carries it: read a missing member as `null`.

The value is the cashier's choice at the till, defaulting to the return reason's `restock` directive; a POS profile can lock that choice. It is the same flag the order side records on a trade record's return item as `restock` (see [Trade Records](trade-records.md)); the receipt line is where a consumer that reads receipts only finds it. **A stock reconciliation built from receipts must skip the `restock: false` lines**: those units never re-entered stock, so counting them in from the negative quantity overstates the on-hand figure. The member is served under the read-only receipt scope as well.

---

## Discounts

> **Detailed guide:** See [Receipt Discounts & Surcharges — Extraction Guide](../guide/examples/receipt-discounts-surcharges.md) for comprehensive curl examples, nested expansion patterns, per-rule breakdowns, and ERP integration patterns.

Discounts are stored at the **item level**, not at the receipt level. Each receipt item can have multiple discounts, and discount amounts are reported excluding VAT.

### Where Discounts Live

```
receipt.items[].discounts[]
```

### Discount Structure

```json
{
  "reason": {
    "identifiers": {"key": "..."},
    "name": "Employee Discount",
    "active": true
  },
  "amount": "50"
}
```

### Extracting Per-Item Discounts

```bash
# Each line with its discounts, instances and manual notes
GET /v1/receipts/{id}~with(items~with(discounts,instances,manualNotes))
```

> **Note:** `~with(items)` answers each line without its `discounts`, `instances` and `manualNotes`: the request above gives them for every line at once. One line's array can also be read at the line's position (`/v1/receipts/{id}/items/0/discounts`); the answer is the same array the request above gives.

### Calculating Total Discounts

The receipt provides a pre-calculated total (excluding VAT):

```bash
GET /v1/receipts/{id}/totalDiscountAmount
```

Or calculate from items:

```json
{
  "items": [
    {
      "description": "Product A",
      "discountAmount": "25",
      "discounts": [
        {"reason": {"name": "Loyalty"}, "amount": "25"}
      ]
    },
    {
      "description": "Product B",
      "discountAmount": "50",
      "discounts": [
        {"reason": {"name": "Promo"}, "amount": "30"},
        {"reason": {"name": "Staff"}, "amount": "20"}
      ]
    }
  ],
  "totalDiscountAmount": "75"
}
```

### Coupon Uses on Receipts

When a discount on a receipt item was triggered by a coupon, the discount entry carries a `couponUses` array listing the coupon (or coupons) that activated it. This is the right place to look for *"which coupon was used to get this discount on this receipt"* — no second request is required.

**Where coupon uses live**

```
receipt.items[].discounts[].couponUses[]
```

**Fields**

| Field | Type | Description |
|-------|------|-------------|
| `coupon` | reference | The discount coupon that activated this discount. Resolves to the standard discount-coupon shape; expand with `~with(coupon)` for the full coupon record. |
| `enteredCode` | string | The literal code the customer entered or that was scanned at the POS. May differ from the coupon's canonical `code` (case, leading zeros, vendor-specific prefixes, etc.). May be absent for coupon uses that were not recorded with a customer-supplied code (e.g., programmatic application). |
| `amount` | decimal | The discount this use earned across the whole sale, excluding VAT. Read-only |
| `amountInclVat` | decimal | The same including VAT. Read-only |
| `reversed` | boolean | Whether the redemption this use caused has been given back. Read-only |

`couponUses` is populated whenever a coupon (or coupons) activated the discount — most commonly on automatic discounts (`manual: false`) whose rule requires a coupon. It is empty for cashier-applied manual discounts (`manual: true`) and for automatic discounts whose rule fires purely on conditions (no coupon required). If multiple coupons contributed to the same discount line, each is a separate entry in the array.

> **`enteredCode` vs the coupon's own `code`.** When reconciling receipt data against an external loyalty system or CRM, prefer `enteredCode` — that is the exact string the customer presented. The coupon's canonical `code` is whatever is stored on the coupon record (for [pattern coupons](../guide/examples/discount-coupons.md#literal-codes-vs-pattern-codes), a regular expression rather than the literal customer-supplied string).

**Expansion example**

Fetch a receipt with its items, discounts, and the coupon record behind each coupon use in a single request:

```bash
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/com.example.receiptId=REC-2026-001~with(items~with(discounts~with(rule~just(identifiers),couponUses~with(coupon))))"
```

**Sample response (truncated to the relevant slice)**

```jsonc
{
  "items": [{
    "discounts": [{
      "reason": { "name": "Summer 20%" },
      "amount": "50",
      "manual": false,
      "rule": { "identifiers": { "com.example.ruleId": "summer-20pct" } },
      "couponUses": [{
        "coupon": { "identifiers": { "com.example.couponId": "summer-launch" } },
        "enteredCode": "SUMMER20"
      }]
    }]
  }]
}
```

**Listing every coupon used on a receipt**

Flatten across `items[].discounts[].couponUses[]` and de-duplicate by coupon identifier:

```bash
curl -sS -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/com.example.receiptId=REC-2026-001~with(items~with(discounts~with(rule~just(identifiers),couponUses~with(coupon))))" \
  | jq '[ .items[].discounts[].couponUses[]?
          | { enteredCode,
              couponId: .coupon.identifiers."com.example.couponId" } ]
        | unique_by(.couponId)'
```

The same flatten with a `select(...)` filter answers *"did the customer use coupon X on this receipt?"*:

```bash
curl -sS -u ":banana" \
  "https://example.app.heads.com/api/v1/receipts/com.example.receiptId=REC-2026-001~with(items~with(discounts~with(rule~just(identifiers),couponUses~with(coupon))))" \
  | jq '[ .items[].discounts[].couponUses[]?
          | select(.coupon.identifiers."com.example.couponId" == "summer-launch") ]
        | length > 0'
```

For the broader picture — what a coupon entity looks like, how literal codes differ from pattern (regex) codes, redemption counting, and the operational surface — see [Discount Coupons](../guide/examples/discount-coupons.md).

---

## Instances (IMEI/Serial Data)

Instance tracking data (mobile device IMEI numbers) is stored at the item level. A line also carries `productInstances` (`~with(productInstances)`), the member the description of `instances` points to in its place: "The product instances that were involved in the trade (deprecated, use productInstances instead)".

### Where Instances Live

```
receipt.items[].instances[]
```

### Instance Structure

For mobile devices, instances contain IMEI data:

```json
{
  "items": [
    {
      "description": "Samsung Galaxy S24",
      "product": {"identifiers": {"key": "..."}},
      "instances": [
        {
          "@type": "mobile device",
          "identifiers": {"key": "..."},
          "imei": "123456789012345"
        }
      ]
    }
  ]
}
```

### Accessing Instance Data

To read instance data, ask for it on the lines:

```bash
# Each line with its instances, discounts and manual notes
GET /v1/receipts/{id}~with(items~with(discounts,instances,manualNotes))
```

> **Note:** `~with(items)` alone answers each line without the three arrays. A line can also be addressed by its position: `GET /v1/receipts/{id}/items/0` answers the first line, and `/items/0/instances`, `/items/0/discounts` and `/items/0/manualNotes` answer that line's array, the same as the request above gives it. A position the receipt does not have answers `200 null`: test for `null`, and do not build on the status.

### Instance Types

Instances can be of different types depending on the product, but only mobile devices are surfaced:
- **Mobile devices:** Include `imei` field
- **Other products:** `instances` holds one `null` for each unit of the line that is not a mobile device, so a line of an ordinary product reads `[null]`. Skip the nulls (`.instances[] | select(. != null)`).

---

## Item-to-Receipt Navigation (the `receipt` backlink)

Every receipt item carries a `receipt` member naming the receipt that **owns** that item — the receipt whose `items` array the line belongs to. It is read-only and **non-essential**: request it explicitly with `~with(receipt)`, or navigate through it in a path. Default item payloads do not include it.

```bash
# Expand the owning receipt on each line
GET /v1/receipts/receiptID=EXA00000000012/items~with(receipt)

# Or navigate straight through it
GET /v1/receipts/receiptID=EXA00000000012/items~first/receipt/timestamp
```

For a receipt's own `items`, the owner is simply the receipt you navigated from — the backlink is a convenience there, useful when a query starts at item level and needs receipt-level context (timestamp, POS terminal, cashier) without a second request.

### Owner semantics across `related`

Receipt items also expose `related`: the lines on **other** receipts that concern the same product instance — the same physical unit sold, returned, corrected, or re-sold. `related` recurses (a related line has its own `related`).

`receipt` always names the receipt owning the item it is read from, at **any** recursion depth:

| Item reached via | `receipt` resolves to |
|------------------|-----------------------|
| `…/items` | The receipt you navigated from |
| `…/items/related` (at any depth) | The receipt whose `items` contain *that related line* — not the receipt you started from |
| a related line recorded outside any receipt | `null` |

The last row covers lines that were never rung up on a POS — for example, a sale imported directly from an ERP. Treat `receipt` as nullable whenever you walk `related`.

### Recipe: from a return line to the sale receipt that owns it

This is the case the backlink exists for. When a product instance appears on more than one sale receipt — a mis-ring that was corrected, a unit that was returned and re-sold — a POS-return export has to name *which* sale is being reversed. Starting from the return receipt, one request answers it:

```bash
GET /v1/receipts/receiptID={return}/items~first/related~where(type=Sale,unitAmount!=0)~first/receipt/identifiers/receiptID
```

That yields the id of the **sale** receipt owning the matched line — not the return receipt you started from.

The property that makes this correct is **consistency**: the owning receipt and the matched line come from the *same* related pick.

```bash
# …~first/receipt/…      → the owning sale receipt
GET /v1/receipts/receiptID={return}/items~first/related~where(type=Sale,unitAmount!=0)~first/receipt/identifiers/receiptID

# …~first/identifiers/…  → the matched line, on that same receipt
GET /v1/receipts/receiptID={return}/items~first/related~where(type=Sale,unitAmount!=0)~first/identifiers/key
```

Both refer to the same line. Two *independent* picks — "earliest related receipt" plus "first non-zero related item", say — carry no such guarantee and start disagreeing as soon as a product instance has more than one sale in its history.

### Where the backlink works

- **Plain GETs** — as a path segment (`…/items~first/receipt/…`) or expanded with `~with(receipt)`.
- **Mapped types and sync-webhook mapping bodies** — a mapping that navigates `receipt` has the relation inlined for it automatically; no `~with` needed in the mapping's source query.
- **`~where` selector predicates over the path** on the receipts collection:

  ```bash
  GET /v1/receipts~where(type=Return,items~first/related~where(type=Sale,unitAmount!=0)~first/receipt/identifiers/receiptID=EXA00000000012)
  ```

- **Read-only receipt access** (clients limited to the `retail:read` scope) — items exposed there carry `receipt` as well.

---

## Receipts of One Checkout (`checkoutId` and `checkoutSiblings`)

One POS finalize can write more than one document. A return-and-purchase basket is never netted into a single receipt: the till writes a **Return receipt** and a **Sale receipt**, and a checkout that also prints slips writes those beside them. A period report counts the two apart, the Return receipt in its return figures and the Sale receipt in its sales figures ([Sales Reports → Period Reports](sales-reports.md#period-reports)). Every document of one finalize shares a `checkoutId`:

> `checkoutId`: The identifier of the checkout that produced this receipt: every document of one POS finalize shares it (the Return and the Sale receipt of a return-and-purchase basket, a receipt and its slips). Null on receipts created before the member existed and on imported receipts.

`checkoutId` is read-only. A plain `GET` of a receipt that has one carries it; a receipt without one (an imported receipt, or a till receipt written before receipts carried the member) leaves the key out of a plain `GET`, of `~withAll` and of `?fields=all`, and reads `"checkoutId": null` where the request names the member: `~with(checkoutId)`, `~just(identifiers,checkoutId)`, the path `…/checkoutId`, or a `~where` on it (`/v1/receipts~where(!checkoutId)` answers each receipt with the `null` key). The receipts themselves are one hop away through `checkoutSiblings`, which is read-only and **non-essential** — request it with `~with(checkoutSiblings)`, or navigate through it as a path segment:

> `checkoutSiblings`: The other receipts of the same checkout, for example the Return receipt beside the Sale receipt of a return-and-purchase basket. Empty when `checkoutId` is null. Not in the default body: reach it with `~with(checkoutSiblings)` or as a path segment.

```bash
# The checkout a receipt belongs to (in the default body; projected here for brevity)
GET /v1/receipts/receiptID=EXA00000000013~just(identifiers,type,checkoutId)

# The other receipts of the same checkout, inlined
GET /v1/receipts/receiptID=EXA00000000013~with(checkoutSiblings)
GET /v1/receipts/receiptID=EXA00000000013~just(identifiers,type,checkoutId,checkoutSiblings~just(identifiers,type,checkoutId))

# From the Sale receipt of a return-and-purchase basket: the Return receipt's payments, in one request
GET /v1/receipts/receiptID=EXA00000000013/checkoutSiblings~where(type=Return)~first/payments
```

The second projection answers, for a Sale receipt rung up together with a return:

```json
{
  "@type": "receipt",
  "identifiers": {"key": "6fd49a125b41b52109d248fd7cba615d", "receiptID": "EXA00000000013"},
  "type": "Sale",
  "checkoutId": "4d0eb5d7-a8fe-40c0-9126-79085e5be659",
  "checkoutSiblings": [
    {
      "@type": "receipt",
      "identifiers": {"key": "0fd2c710d26a472dba72917d94f6d84b", "receiptID": "EXA00000000012"},
      "type": "Return",
      "checkoutId": "4d0eb5d7-a8fe-40c0-9126-79085e5be659"
    }
  ]
}
```

and the last request answers the Return receipt's `payments`. They are the payments of the whole basket as the till settled it, not one refund of the returned amount: for a return of 20 beside a purchase of 149.25 the Return receipt reads a `PAYMENT` of `129.25` in the customer's tender and a `REFUND` of `-149.25` in `com.heads.store-credit` (sum −20, the receipt's `totalAmount`), and the Sale receipt reads a `PAYMENT` of `149.25` in `com.heads.store-credit`. Where the return is the larger, a return of 149.25 beside a purchase of 3.75, the Return receipt reads a `REFUND` of `-145.5` in the method of the payment it refunds and a `REFUND` of `-3.75` in `com.heads.store-credit` (sum −149.25), and the Sale receipt reads a `PAYMENT` of `3.75` in `com.heads.store-credit`. Either way the Sale receipt is paid in full in `com.heads.store-credit` and the Return receipt reads the same amount as a `REFUND` in that method, so the two sum to zero over the checkout. An export sums the payments of both receipts by method, and leaves `com.heads.store-credit` out to get what the customer paid.

What to expect at the edges:

| Receipt | `checkoutId` | `checkoutSiblings` | `…/checkoutSiblings~where(type=Return)~first/payments` |
|---|---|---|---|
| one of a return-and-purchase basket | the shared id | the other receipt(s) of the basket | the Return receipt's payments |
| a lone sale or a lone return | its own id | `[]` | `200 null` |
| created before the member existed, or imported with `POST /v1/receipts` | left out of the default body; `null` from `…/checkoutId` or `~just(identifiers,checkoutId)` | `[]` | `200 null` |

Neither member can be written: `POST /v1/receipts` stores no `checkoutId` for an imported receipt, and `PATCH` and `PUT` leave the member alone.

**Siblings are not `related`.** `checkoutSiblings` links the documents rung up *together*; the [`related`](#owner-semantics-across-related) lines on a receipt item link the documents that concern the *same product instance* over time. The Sale receipt beside a Return receipt is the purchase made in the same basket, not the sale the return reverses — for that, walk `related` from the return line. POS slips of the same finalize carry the same `checkoutId` (see [POS Slips](../guide/examples/pos.md#pos-slips)); with the profile setting `separateOrderCheckout` on, a checkout that puts lines on a customer order writes no sale receipt beside the order at all (see [POS Profiles](../guide/examples/pos.md#the-profiles-settings)).

---

## Item-to-Order Navigation (the `orderItems` member)

A receipt line records what was *rung up*; a trade order line records what was *ordered*. When a sale settles an order — click-and-collect, a webshop order handed over in store, a special order — the two are linked, and `orderItems` on a receipt item names the trade order items that line settles.

```bash
# Expand the related order lines on each receipt line
GET /v1/receipts/receiptID=EXA00000000012/items~with(orderItems)

# Or navigate straight through it
GET /v1/receipts/receiptID=EXA00000000012/items~first/orderItems~first/identifiers/key
```

It is a `trade order item[]`, **read-only**, and not included by default — request it with `~with(orderItems)`, or navigate through it in a path.

### Line level vs. receipt level

`orderItems` is the per-line counterpart of the receipt-level `orders` member:

| Member | Level | Answers |
|--------|-------|---------|
| `orders` on a receipt | Document | *Which trade orders does this receipt touch?* |
| `orderItems` on a receipt item | Line | *Which order lines does this particular line settle?* |

The receipt-level `orders` is effectively the union across every line, so it cannot tell you *which* line came from *which* order. That distinction matters on any receipt that mixes ordered and walk-in items, or that settles lines from more than one order — a common shape once click-and-collect and in-store pickup are in play. Reach for `orderItems` whenever the attribution has to be per line.

> **A prepayment receipt is of type `Other`.** When a cashier places a customer order and takes the payment up front, the receipt reads `type` `Other`, names the order line in `orderItems`, and carries the full amount in its `totalAmount`, in the line's `totalAmount` and in `payments`. It is the order's only receipt: when the goods are handed over (collect in store) the till writes a POS slip of kind `delivery-note` and no second receipt. An order paid at the hand-over gets one receipt then, of type `Sale`. See [Working with Orders → Orders Placed at the Till](working-with/orders.md#orders-placed-at-the-till-collect-in-store-and-ship-to-customer).

### Cardinality and empty results

`orderItems` is always an array. Under a key that does not read orders it is **empty** on every line:

| Receipt line | `orderItems` |
|--------------|--------------|
| An ordinary walk-in sale at a till, no order placed beforehand | One order item under a scope that reads orders: the till's cart is a trade order, and the line reads the line of that order (`Fulfilled`, without an order number). `[]` under a key that does not read orders |
| A line settling one order line | One order item |
| A line correlated with more than one order line | Several order items |
| A line of an imported receipt (`POST /v1/receipts`) | One order item, under a scope that reads orders; `[]` under `retail:read` |
| A line of a return receipt | One order item under a scope that reads orders: the return line of the till's cart, in the status `ReturnFulfilled` |

An empty array is not an error: it is what a key that does not read orders gets on every line. Treat it as such when building joins, and don't assume `orderItems~first` resolves.

An import makes a fulfilled trade order for the receipt: its lines read one order item each in `orderItems`, and `orders` reads that order, under a scope that reads orders. The order is `Fulfilled` and has no number.

The match is made on the correlation the platform records when a receipt line settles an order line. It is **not** inferred from product, quantity, or amount, so two lines for the same product on one receipt resolve independently, and a manually keyed line that happens to match an open order line is not falsely linked to it.

### Recipe: compare what was ordered with what was rung up

```bash
# The quantity on the order line behind the first receipt line
GET /v1/receipts/receiptID=EXA00000000012/items~first/orderItems~first/quantity

# The order line's own status — was the line fully settled by this sale?
GET /v1/receipts/receiptID=EXA00000000012/items~first/orderItems~first/status
```

Because both sides are reachable from the same line, the receipt figures (`quantity`, `unitAmount`, `totalAmount`) and the order line's figures always refer to the same product line — no re-matching by product code on the consumer side, and no ambiguity when the same product appears twice on one receipt.

### Where the member works

- **Plain GETs** — as a path segment (`…/items~first/orderItems/…`) or expanded with `~with(orderItems)`.
- **Mapped types and sync-webhook mapping bodies** — a mapping that navigates `orderItems` has the relation inlined for it automatically; no `~with` needed in the mapping's source query.
- **`~where` selector predicates over the path** on the receipts collection — the same shape that works for the `receipt` backlink:

  ```bash
  # Receipts whose first line settles a known order line
  GET /v1/receipts~where(items~first/orderItems~first/identifiers/key=<order-item-key>)
  ```

Combine it with the [`receipt` backlink](#item-to-receipt-navigation-the-receipt-backlink) to cross in both directions: from a return line to the sale line it reverses, and from that sale line to the order it originally settled.

---

## Names, Notes and Delivery (the Members the Back Office Shows)

A receipt keeps the names of its parties and its products as they were at the sale, and how it was handed to the customer. None of these members is in the plain GET: ask for them with `~with(…)` or `~just(…)`. They are read under `retail:read`, as the receipt is.

On a receipt:

| Member | Type | What it is |
|---|---|---|
| `siteName` | `string?` | "The name of the seller (`seller`) as it was when the receipt was posted" |
| `buyerName` | `string?` | "The name of the buyer (`buyer`) as it was when the receipt was posted" |
| `userName` | `string?` | "The name of the user who made the receipt, as it was when the receipt was posted" |
| `posTerminalName` | `string?` | "The name of the POS terminal the receipt was made on, as it was when the receipt was posted" |
| `deviceName` | `string?` | "The name of the device the receipt was made on, as it was when the receipt was posted" |
| `projectReference` | `string?` | "The project reference of the first of the receipt's orders that has one" |
| `manualNotes` | `string[]` | "The notes entered by hand on the receipt's sale" |
| `deliveryMediums` | `string[]` | "How the receipt was delivered: each of 'Physical', 'Email', 'SMS', 'Link', 'LoyaltyApp' and 'DigitalTrash' that it was delivered by, once, in that order" |
| `lastPrintError` | `string?` | "The error of the receipt's last failed print, such as 'OutOfPaper'; null when it has none or a later print succeeded" |
| `diningOption` | `string?` | "How the customer consumed what the receipt supplies, 'EatIn' or 'TakeAway', as the sale stood when it was finalized" |

On a receipt item (`/v1/receipts/{id}/items`):

| Member | Type | What it is |
|---|---|---|
| `productName` | `string?` | "The name of the product as it was when the receipt was posted" |
| `articleNumber` | `string?` | "The article number of the product as it was when the receipt was posted" |
| `discountReasonName` | `string?` | "The name of the discount reason of the item's automatic discount, as it was when the receipt was posted". `null` when the item has no discount reason |
| `manualDiscountReasonName` | `string?` | "The name of the reason of the item's manual discount, as it was when the receipt was posted" |
| `manualWeight` | `boolean` | "Whether the item's weight was entered by hand" |
| `returnInternalNotes` | `string?` | "The internal notes of the return, if a return" |
| `manualReturn` | `boolean?` | "Whether the return was made without the sale's receipt, if a return" |
| `parentItem` | `receipt item?` | "The receipt item this option line belongs to, e.g. the meal a side was sold with, by its identifiers; null for a line of its own" |
| `option` | `receipt item option?` | "The product option this line was sold as; null for a line of its own" |

```bash
# The names on an imported receipt
GET /v1/receipts/receiptID=EXA00000000011~just(siteName,buyerName,posTerminalName,manualNotes,deliveryMediums)
# 200 {"@type": "receipt", "siteName": "Harbour Street", "buyerName": "Maja Holm", "posTerminalName": "Till 1", "manualNotes": [], "deliveryMediums": []}

# The product names of its lines
GET /v1/receipts/receiptID=EXA00000000011/items~just(productName,articleNumber,manualWeight)
# 200 [{"@type": "receipt item", "productName": "Mug", "articleNumber": null, "manualWeight": false},
#      {"@type": "receipt item", "productName": "Kettle", "articleNumber": null, "manualWeight": false}]

# Filter on a name
GET /v1/receipts~where(siteName=Harbour Street)~just(identifiers,siteName)
```

All of them are read-only: a `PATCH` of `siteName` answers `200` and changes nothing.

---

## Finder and Relative Access

The receipts collection provides utility endpoints for time-based queries.

### Before/After Timestamps

```bash
# Receipts whose `timestamp` (the time of the sale) is before the time
GET /v1/receipts/before/2025-02-13T00:00:00.000Z

# Receipts whose `timestamp` is after the time: an imported receipt is placed by the `timestamp` it was sent with
GET /v1/receipts/after/2025-02-13T00:00:00.000Z
```

These return receipt collections that can be further filtered and paginated:

```bash
# Receipts after a timestamp, ordered and paginated
GET /v1/receipts/after/2025-02-13T00:00:00.000Z~take(100)
```

> **`/before/` and `/after/` are the recommended way to read receipts (and several other collections) by timestamp** — they are index-backed and stable across pagination, where `~where(timestamp...)` falls back to a predicate scan. The same pattern accepts an optional `(create)` or `(modify)` mode qualifier and is supported on trade orders, payment orders, stock adjustments, z-reports, and more — see [Operators → Time-relative queries](operators.md#time-relative-queries-before-and-after) for the full list.

### Receipt Finder

`PUT /v1/receipts/@find` takes a filter object and answers `{"@type": "receipt finder results", "results": [...]}`; `PUT /v1/receipts/@find/results` answers the list alone. `POST` answers as `PUT` does. The finder is under `retail:read`, `retail:write` and `receipts:write`, and it follows the rules of every finder ([Resource Patterns → Finders](resource-patterns.md#finders)): `{}` answers every receipt, a filter whose named members are all `null` answers none, a call without a body answers `400`.

| Member | Type | What it is |
|--------|------|------------|
| `timestampFrom` | date-time | Finds the receipts whose `timestamp` is later than this; a receipt at exactly this time is not answered. `{"timestampFrom": null}` answers every receipt |
| `seller` | agent | The agent that sold the goods or services: a reference by an identifier of the agent's own or by `identifiers.key`. A reference nobody has answers `[]` |
| `prefix` | text | The receipt's own `prefix` |
| `ordinal` | number | The receipt's own `ordinal`, written as a number: `{"ordinal": 2}` |

Some other members of the receipt are filters too, where the finder knows them by that name: `{"roundingAmount": 0}` answers the receipts whose rounding is zero. Not every member is: `totalAmount`, `timestamp` and `receiptID` are passed over, as a name no receipt has is, and the call answers every receipt. Count the answer of a filter outside the four before building on it.

Members given together all apply. Store `ST-A` has a receipt of 10 January and one of 10 February:

```bash
PUT /v1/receipts/@find/results~just(identifiers,timestamp)
{"seller": {"identifiers": {"com.example.storeId": "ST-A"}}, "timestampFrom": "2026-02-01T00:00:00Z"}
```

`200`:

```json
[
  {
    "@type": "receipt",
    "identifiers": { "@type": "receipt identifiers", "key": "94e23c159f8fd30daa3a1e081e7e7a7d", "receiptID": "EXA00000000002" },
    "timestamp": "2026-02-10T10:00:00.000Z"
  }
]
```

The `seller` filter looks the agent up, so the caller needs a scope that reaches agents beside the retail scope: `customers:read`, `suppliers:read` or `supply-chains:read`. Under `retail:read` alone the other members work, and each receipt is answered without `seller`, `buyer` and the `product` of its lines. The answer has no `modifiedTag`, and a `modifiedTag` in the filter is left out: `timestampFrom` is the member to pull by.

| Request body | Response |
|--------------|----------|
| `{"ordinal": "1"}`, `{"roundingAmount": "0"}`, `{"prefix": {"a": 1}}`, or a relation other than the seller, such as `{"buyer": {…}}` or `{"currency": "SEK"}` | `400` `The filter '<name>' cannot be used with this value.` |
| `{"seller": []}` | `400` `The filter 'seller' must be one agent.` |
| `{"seller": "<a text>"}` | `400 failed coercion`: `path` `find/seller`, `targetType` `agent`, `The input value was not a valid agent` |
| `{"timestampFrom": "not-a-date"}` | `400 failed coercion`: `path` `find/timestampFrom`, `targetType` `date-time` |
| `{"seller": {…}}` under `retail:read` alone | `400` `The filter 'seller' cannot be used: the caller's scopes reach no agents.` |
| No body | `400` `no request body` |

The finder has no upper bound on the timestamp and no filter on the receipt's ID. Read one receipt at `/v1/receipts/receiptID=<id>`, and bound a window with `/v1/receipts/before/<time>` or with `~where`:

```bash
# Using the after endpoint (recommended for incremental sync)
GET /v1/receipts/after/2025-02-13T00:00:00.000Z~take(100)

# Using the where operator
GET /v1/receipts~where(timestamp>2025-02-13T00:00:00.000Z)~orderBy(timestamp)~take(100)
```

---

## A Receipt as Text

`~renderTemplate(templateId=<id>)` renders a receipt with a [template](../guide/examples/configuration.md#templates) and answers the text. It is the way to hand a receipt to a customer app, an archive or another system in the layout the tenant has chosen. The operator's full entry is in the [Operators Catalog](operators-catalog.md#rendertemplateparameters).

**Scopes.** The operator is under `pos:read` and `pos:write`, as templates are, and the receipt must be within the caller's scopes too. `retail:read` with `pos:read` renders a receipt. Under `retail:read` alone the request answers `404`, and where the operator is written as a member (`~with(...)`, a mapping) it reads `null`.

**The template.** Its `domainType` must be `Receipt`. The examples use a `Receipt` template `receipt-line` of the MIME type `text/plain` whose text prints the selling store's name.

One receipt answers one text:

```bash
GET /v1/receipts/receiptID=EXA00000000001~renderTemplate(templateId=receipt-line)
# 200 "Sold by Harbour store"
```

With `Accept: text/plain` the body is the text itself, without the JSON quotes.

A collection answers a list, one text for each receipt, in the collection's order. An empty collection answers `[]`, and a receipt that is not there answers `200 null`:

```bash
GET /v1/receipts~orderBy(timestamp)~renderTemplate(templateId=receipt-line)
# 200 ["Sold by Harbour store","Sold by Hill store","Sold by Harbour store"]
```

As a member, the text rides along with each receipt. Write the `~just` first: a `~just` after the `~with` reads a member of the alias's name, which no receipt has, and answers it as `null`.

```bash
GET /v1/receipts~orderBy(timestamp)~just(identifiers)~with(receipt_string:~renderTemplate(templateId=receipt-line))
```

`200`:

```json
[
  {
    "@type": "receipt",
    "identifiers": { "@type": "receipt identifiers", "key": "94142c1920905d057b507820bab21db6", "receiptID": "EXA00000000001" },
    "receipt_string": "Sold by Harbour store"
  },
  {
    "@type": "receipt",
    "identifiers": { "@type": "receipt identifiers", "key": "8390bbd9db4f187712722eb6e005d927", "receiptID": "EXB00000000001" },
    "receipt_string": "Sold by Hill store"
  }
]
```

(the third receipt is left out here). A mapped type body may hold the same selector, `"text": "$this~renderTemplate(templateId=receipt-line)"`, so a [sync webhook](sync-webhooks.md) can send the text.

**Parameters.** They follow the template's identifier, with `;` between them:

| Parameter | What it does |
|-----------|--------------|
| `locale=<tag>` | A locale for the rendering, e.g. `sv-se`. Without it the user's preferred locale or the system default locale is used |
| `format=text` | Converts the rendered text to plain text in lines of fixed width, for a template that has a converter to it, such as a receipt template written for a receipt printer. Without it the text is answered as the template renders it, printer markup included. On a `text/plain` template it changes nothing |
| `rendition=electronic` | Renders the receipt that a customer reads on a screen, as the receipt link does: it is marked as a copy only when the original went out on paper. Without it the receipt renders as the till would print it at the time of the request, which marks every receipt that has been delivered as a copy |

```bash
GET /v1/receipts/receiptID=EXA00000000001~renderTemplate(templateId=receipt-line;locale=sv-se;format=text;rendition=electronic)
```

**Refusals:**

| Request | Response |
|---------|----------|
| `~renderTemplate` or `~renderTemplate()` | `400` `Operator 'renderTemplate' requires an argument — write '~renderTemplate(<render template parameters>)'.` |
| A template nobody has | `404` with `details` `No template found matching the provided identifiers.` |
| A template of another domain type, or a receipt template on another object | `400` `Cannot pipe objects of type 'person' into renderTemplate().` |
| A template without `domainType` | `400` `Template 'block' has no domain type, so it cannot be rendered on its own.` |
| A template in a language the server does not render | `400` `Template 'receipt-line' is written in 'handlebars', which cannot be rendered.` |
| `;format=pdf` | `400` `Unknown format 'pdf'. The formats are: text.` |
| `;rendition=paper` | `400` `Unknown rendition 'paper'. The renditions are: electronic.` |
| `;rendition=electronic` with a template that is not a receipt template | `400` `Template 'store-line' is not a receipt template, so it has no rendition 'electronic'.` |
| An argument that is no parameter (`~renderTemplate(nonsense)`) | `404` |

---

## Example: Complete BI Export Query

```bash
# Step 1: Get receipts for a date range: every member of the receipt, and the line members step 2 reads
GET /v1/receipts/after/2025-02-01T00:00:00.000Z~take(500)~withAll~with(items~with(discounts,instances,restock))

# Step 2: For each receipt, extract:
# - identifiers.key (primary key)
# - identifiers.receiptID (display key)
# - checkoutId (groups the Return and Sale receipt of one basket)
# - timestamp (partition key)
# - seller.identifiers (store ID)
# - buyer.identifiers (customer ID, if known)
# - totalAmount, totalTaxAmount, totalDiscountAmount
# - vatGroups[] (for tax reporting)
# - payments[] (for payment method analysis)
# - items[].discounts[] (for discount analysis)
# - items[].instances[] (for serial/IMEI tracking)
# - items[].restock (skip false lines in a stock reconciliation)
```

`~withAll` and `?fields=all` on a receipt add the receipt's own members; each line is still answered in its plain read, without `discounts`, `instances`, `surcharges`, `restock` and the VAT-explicit unit amounts. Ask for the members of the lines by name, as step 1 does, or apply the operator to the lines themselves: `GET /v1/receipts/{id}/items~withAll`.

### Streaming Large Exports

For large exports, use NDJSON with `;stream=true` — lines are built as the collection advances, so the first lines arrive when the first 200 receipts have been read instead of after the whole export has been assembled:

```bash
# Stream receipts as newline-delimited JSON
curl -X GET -u ":banana" -H "Accept: application/x-ndjson;stream=true" \
  "https://example.app.heads.com/api/v1/receipts/after/2026-01-01T00:00:00Z~take(10000)"
```

> **`~orderBy` cancels the head start.** Sorting has to see every receipt before it can emit the first one, so
> `/v1/receipts~orderBy(timestamp)~take(10000)` streams no earlier than it buffers. Receipts already come back in
> time order from the [time-relative endpoints](#finder-and-relative-access), so an explicit sort is usually
> unnecessary on an export.

Two things change when you add `;stream=true`: an empty result comes back as `200` with an empty body rather than `204`, and a failure part-way through arrives as a final `{"@type": "mid-stream error", ...}` line on an otherwise successful response. Check for that line before loading an export — see [Streaming](../features/streaming.md).

Or use CSV for tabular export. `;stream=true` works there too — the header row goes out first, then the rows a read batch (200) at a time:

```bash
# Export as CSV (flattened structure)
curl -X GET -u ":banana" -H "Accept: text/csv;stream=true" \
  "https://example.app.heads.com/api/v1/receipts~just(identifiers,timestamp,totalAmount,currencyCode)~take(10000)"
```

---

## Related Documentation

- [Operators Reference](operators.md) - Query operators and pagination patterns
- [Operators Catalog](operators-catalog.md) - Complete operator reference
- [Resource Patterns](resource-patterns.md) - POS and receipt resource patterns
- [POS Slips](../guide/examples/pos.md#pos-slips) - The till's record of what it did against orders, and the order line each action moved
- [Sales Reports](sales-reports.md) - Period reports and sales statistics: the figures summed from receipts
- [POS Audit](pos-audit.md) - The journal of the tills, the audit file of a till, X and Z reports
- [Cash](cash.md) - Cash transfers, cash float slips and cash register reports
- [Common Gotchas](common-gotchas.md) - Avoid common mistakes
