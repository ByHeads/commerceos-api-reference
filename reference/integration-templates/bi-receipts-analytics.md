# BI Integration Guide: Receipts and Sales Analytics

**Scopes:** `retail:read` (receipts, payment methods), `customers:read` (a receipt's `seller` and `buyer`), `advanced` (mapped types, sync webhooks), `admin` (the OAuth2 client of the webhooks, and naming it on a webhook), `geo:write` (exchange rates), `products:read` (products), `supply-chains:write` (the lists of stores, people and companies); the tables are in [Credentials](../credentials.md#scope-names).

This guide provides a comprehensive template for integrating CommerceOS receipt and sales data with Business Intelligence (BI) and analytics systems. It covers incremental data extraction, data shaping for analytics, handling returns, currency normalization, late-arriving data, and streaming options.

---

## Executive Summary

Sales analytics drives business decisions. When your BI system has access to accurate, timely receipt data from CommerceOS, you unlock:

- **Real-time visibility** — Sales dashboards update within minutes
- **Accurate reporting** — Returns and discounts are properly accounted
- **Trend analysis** — Historical data enables forecasting and planning
- **Store performance** — Compare locations, terminals, and staff
- **Customer insights** — Purchase patterns tied to customer segments

This guide provides a production-ready integration template with copy-paste queries, data modeling guidance, and operational patterns.

---

## Table of Contents

1. [Business Value and ROI](#business-value-and-roi)
2. [Data Model Overview](#data-model-overview)
3. [Integration Architecture](#integration-architecture)
4. [Phase 1: Initial Data Export](#phase-1-initial-data-export)
5. [Phase 2: Incremental Sync](#phase-2-incremental-sync)
6. [Phase 3: Data Transformation](#phase-3-data-transformation)
7. [Handling Returns](#handling-returns)
8. [Currency and VAT Normalization](#currency-and-vat-normalization)
9. [Late-Arriving Data Patterns](#late-arriving-data-patterns)
10. [Webhook and Streaming Options](#webhook-and-streaming-options)
11. [Data Warehouse Schema Design](#data-warehouse-schema-design)
12. [Production Checklist](#production-checklist)
13. [Copy-Paste Query Reference](#copy-paste-query-reference)

---

## Business Value and ROI

### Quantifiable Benefits

| Benefit | How CommerceOS Enables It |
|---------|---------------------------|
| **Faster reporting** | Real-time receipt data via API |
| **Accurate financials** | Complete transaction records |
| **Inventory insights** | Sales velocity data for forecasting |
| **Staff performance** | Per-terminal and per-staff metrics |
| **Customer analytics** | Purchase history for segmentation |

### Integration Cost vs Value

The investment in BI integration pays off through:

1. **Decision velocity** — Real-time data enables faster responses
2. **Forecasting accuracy** — Historical trends improve predictions
3. **Operational efficiency** — Identify underperforming stores/products
4. **Financial compliance** — Audit-ready transaction records

---

## Data Model Overview

### Receipt Entity Structure

```
Receipt
  ├── identifiers ────────────────── key, receiptID
  ├── checkoutId ─────────────────── The POS checkout the receipt came out of (left out on imported receipts and on till receipts from before the member)
  ├── seller (Agent) ─────────────── Store/company
  ├── buyer (Agent) ──────────────── Customer (if known)
  ├── posTerminal (POSTerminal) ──── Terminal that created receipt
  ├── timestamp ──────────────────── Transaction date/time
  ├── type ───────────────────────── Sale, Return, Mixed or Other (non-essential)
  ├── currencyCode ───────────────── Transaction currency
  ├── items (ReceiptItem[]) ──────── Line items
  │     ├── product (Product) ────── Product reference
  │     ├── description ──────────── Receipt line text
  │     ├── quantity ─────────────── Units sold
  │     ├── unitAmount ───────────── Price per unit (excl. VAT)
  │     ├── unitAmountExclVat ────── Same as unitAmount, explicit name (non-essential)
  │     ├── unitAmountInclVat ────── Price per unit (incl. VAT), pre-discount (non-essential)
  │     ├── unitAmountAfterDiscountInclVat ── Net price per unit (incl. VAT) (non-essential)
  │     ├── salesAmount ─────────────── Sales amount (excl. VAT)
  │     ├── taxAmount ───────────────── Tax amount
  │     ├── totalAmount ─────────────── Line total (incl. VAT)
  │     ├── discountAmount ───────── Discount amount
  │     ├── discounts[] ──────────── Discount breakdown
  │     ├── vatPercentage ────────── Tax rate
  │     ├── vatArea ──────────────── Name of the VAT area the line was taxed in (non-essential)
  │     ├── vatTreatment ─────────── Standard, ZeroRated, Exempt, ReverseCharge, IntraEuSupply, Export, OutsideScope (non-essential)
  │     ├── vatExemptionReason ───── VATEX code when the treatment carries one, else null (non-essential)
  │     ├── supplyKind ───────────── Goods or Services (non-essential)
  │     ├── restock ──────────────── Return line: did the units go back into stock? null on sale lines (non-essential)
  │     └── instances[] ──────────── IMEI/serial data
  ├── payments (Payment[]) ───────── Payment transactions
  │     ├── method ───────────────── Payment method id (a string)
  │     ├── amount ───────────────── Amount paid
  │     └── paymentType ──────────── PAYMENT or REFUND
  ├── vatGroups (VATGroup[]) ─────── Tax summary by area, treatment, rate and exemption reason
  ├── totalAmount ────────────────── Grand total (incl. VAT)
  ├── totalTaxAmount ─────────────── Total VAT
  ├── totalDiscountAmount ────────── Total discounts (excl. VAT)
  ├── roundingAmount ─────────────── Cash rounding adjustment
  ├── totalPayableAmount ─────────── Amount due
  └── totalPaidAmount ────────────── Amount received
```

### Key Fields for Analytics

| Field | Type | BI Use Case |
|-------|------|-------------|
| `identifiers.key` | string | Primary key, dedup |
| `identifiers.receiptID` | string | Human-readable ID, display |
| `checkoutId` | string | Grouping the Return and Sale receipt of one basket |
| `timestamp` | datetime | Time dimensions, partitioning |
| `type` | string | `Sale`, `Return`, `Mixed` or `Other`: telling returns from sales (`~with(type)`) |
| `seller.identifiers` | object | Store/location analysis |
| `buyer.identifiers` | object | Customer analysis |
| `totalAmount` | decimal | Revenue reporting |
| `totalTaxAmount` | decimal | Tax reporting |
| `totalDiscountAmount` | decimal | Discount analysis |
| `items[].product` | reference | Product performance |
| `items[].quantity` | decimal | Units sold |
| `items[].restock` | boolean, nullable | Stock reconciliation: a return line with `false` never re-entered stock (`~with(items~with(restock))`) |
| `payments[].method` | string | Payment method mix: the method's id, such as `com.heads.card`. The payment method itself is `methodInfo`, asked for with `~with(methodInfo)` |

### Receipt vs Trade Order

| Aspect | Receipt | Trade Order |
|--------|---------|-------------|
| **Nature** | A record of a finished transaction | Editable order |
| **Creation** | Made by a till at checkout, or imported with `POST /v1/receipts` | Created by API/POS |
| **Mutability** | What it records of the sale cannot be changed; labels, dynamic properties and an identifier of your own can be written afterwards | Editable until fulfilled |
| **Use case** | Historical analysis | Order management |
| **Returns** | Separate return receipt | Order status change |

#### Joining the two for omnichannel attribution

The two entities are linked, so a warehouse doesn't have to re-match them by product code:

| Member | Level | Answers |
|--------|-------|---------|
| `orders` on a receipt | Document | *Which trade orders does this receipt touch?* |
| `orderItems` on a receipt item | Line | *Which order lines does this particular line settle?* |

Both are read-only and non-essential — request them with `~with(...)`:

```bash
# Per-line attribution: what each receipt line settled
GET /v1/receipts/receiptID=EXA00000000012/items~with(orderItems)
```

Use `orderItems` rather than the receipt-level `orders` whenever the fact table needs per-line attribution — a receipt that mixes walk-in items with a click-and-collect pickup, or that settles lines from two orders, is indistinguishable at document level.

> **Do not read a walk-in sale from an empty `orderItems`.** Under a scope that reads orders every line of a till receipt reads one order item: the till's cart is a trade order, so a walk-in line reads the line of that order (`Fulfilled`, without an order number). Under a key that does not read orders, `orderItems` and `orders` read `[]` on every line. To tell an order placed beforehand from a walk-in sale, read the order (`orders~just(identifiers,orderNumber,status)`: the till's own order has no number). Model the join as a left join and keep the lines without an order item.

See [Receipts → Item-to-Order Navigation](../receipts.md#item-to-order-navigation-the-orderitems-member) for the full semantics.

---

## Integration Architecture

### Data Flow Pattern

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           CommerceOS                                     │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                  │
│  │   Receipts   │  │  Products    │  │   Stores     │                  │
│  │              │  │              │  │              │                  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘                  │
└─────────┼─────────────────┼─────────────────┼───────────────────────────┘
          │                 │                 │
          │ GET /receipts   │ GET /products   │ GET /stores
          │ (incremental)   │ (dimension)     │ (dimension)
          ▼                 ▼                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      Integration Layer (ETL)                             │
│  ┌────────────────┐  ┌────────────────┐  ┌──────────────────────────┐  │
│  │ Extract        │  │ Transform      │  │ Load                     │  │
│  │ (API calls)    │  │ (flatten,      │  │ (insert to DW)           │  │
│  │                │  │  normalize)    │  │                          │  │
│  └───────┬────────┘  └───────┬────────┘  └───────────┬──────────────┘  │
└──────────┼───────────────────┼───────────────────────┼─────────────────┘
           │                   │                       │
           ▼                   ▼                       ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      Data Warehouse / BI Platform                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                  │
│  │ fact_sales   │  │ dim_product  │  │ dim_store    │                  │
│  │              │  │              │  │              │                  │
│  └──────────────┘  └──────────────┘  └──────────────┘                  │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │                    BI Dashboards & Reports                        │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Sync Strategy Options

| Strategy | Description | Latency | Complexity |
|----------|-------------|---------|------------|
| **Polling** | Periodic API queries | 5-60 minutes | Low |
| **Webhook** | Push on receipt creation | 1-5 minutes | Medium |
| **Streaming** | A streamed NDJSON read of a window | As the poll that starts it | Higher |

### Recommended: Incremental Polling with Webhook Trigger

```
Primary:    Incremental polling every 5-15 minutes
Secondary:  Webhook triggers immediate sync for urgent updates
Fallback:   Full reconciliation weekly
```

---

## Phase 1: Initial Data Export

### Full Historical Export

For initial data warehouse load, export all historical receipts:

```bash
# Get receipt count to estimate export scope
GET /v1/receipts~count

# Response: 125000   (the bare number, not an object)
```

### Paginated Full Export

Cut the history into closed windows, a day or a month each, and walk each window to its end on `identifiers/key`, as in [Cursor-Based Pagination](#cursor-based-pagination). Every page sorts its whole window again, so a walk of the whole history in one window costs more with every page; a window of a day does not.

```bash
# One window: the receipts of 1 December 2024
GET /v1/receipts/after/2024-12-01T00:00:00.000Z~where(timestamp<2024-12-02T00:00:00.000Z)?orderby=identifiers/key&limit=500&fields=all

# Next page: the same request with &after=<X-Cursor-Next>, until X-Has-More: false
# Then the next window
```

`fields=all` (as `~withAll`) reaches the receipt's own members only: the line members of the [checklist](#export-fields-checklist) that are outside a line's plain read (`unitAmountInclVat`, `unitAmountAfterDiscountInclVat`, `restock`, `discounts`, `instances`) need `~with(items~with(…))` beside it.

The filter and the cursor work together: every page carries the `~where`, the walk answers each receipt of the window once, and none stamped at or after its end.

Start each window a little before the end of the one before it and write what you read by `identifiers/key`: a receipt stamped at the boundary of two windows is then in one of them, and a receipt read twice is stored once.

### Streaming Export (Large Datasets)

For very large datasets, use NDJSON streaming. The `;stream=true` parameter is what makes it incremental — lines are built as the collection advances, so the first lines arrive when the first 200 receipts have been read, and a warehouse loader can begin writing rows without waiting for the full export to be assembled:

```bash
curl -X GET -u ":banana" -H "Accept: application/x-ndjson;stream=true" \
  "https://example.app.heads.com/api/v1/receipts/after/2026-01-01T00:00:00Z~take(10000)"
```

`;stream=true` works on every collection format, so a loader that wants one well-formed JSON document can use `Accept: application/json;stream=true` and get the same head start — but NDJSON stays the better choice here, because a JSON array only parses once the whole thing has landed, while NDJSON parses a line at a time.

Five things to build into the loader:

- **Check the status code before parsing lines.** An error response to an NDJSON request is itself one newline-terminated JSON line, so a loader that parses every line and inserts it will happily insert the error object as a row. It carries no receipt fields, so it usually surfaces as a mystery record of nulls rather than as a failure. Reject on a non-`2xx` status; a line-level `@type` check catches it too.

- **Check the last line.** A failure part-way through a streamed export cannot change the status code — it arrives as `{"@type": "mid-stream error", ...}` on an otherwise `200` response. Treating a truncated export as complete is how a warehouse silently ends up short a day's receipts. Reject the batch and re-run it. On a streamed `application/json` export the marker is the **last array element** instead, and the body still parses cleanly — so "it parsed" is not a completeness check. Test `@type` and nothing else: `processedCount` is JSON-only, so a check keyed on it silently passes on every NDJSON export. Log `innerError` — it is the ordinary error body the failure would have produced as an HTTP error response, `@type` included, identical on both formats, so whatever you already log error responses with covers it.
- **Decide whether the export needs a snapshot.** A streamed response is read in batches across separate transactions, so a receipt written mid-export can be visible to the tail of the body and invisible to the head. For a nightly incremental load over a closed time window that is a non-issue; for anything that reconciles two rows against each other, run it buffered.
- **Don't branch on `204`.** An empty streamed result is `200` with an empty body, where the buffered form returns `204`. (Streamed JSON is the exception: it returns `[]`.)
- **Drop `~orderBy` if you can.** Sorting reads the whole collection before the first line can be emitted, which removes the entire benefit. The [time-relative endpoints](#phase-2-incremental-sync) already return receipts in time order.

See [Streaming](../../features/streaming.md) for the full contract.

### CSV Export (Flat Structure)

For simple tabular export:

```bash
curl -X GET -u ":banana" -H "Accept: text/csv" \
  "https://example.app.heads.com/api/v1/receipts~just(identifiers,timestamp,totalAmount,currencyCode)~take(10000)"
```

Two things to settle before this feeds a warehouse loader. **An array-valued member is always quoted and its elements are joined with `[+]`** — a flat projection like the one above has none, but widen it and `gtin` or `labels` arrive as one field rather than several, with `;arrayDelimiter=` deciding the separator inside it. And **a semicolon delimiter has to be quoted**: `;delimiter=";"` is semicolon-separated CSV, while the plain `;delimiter=;` answers `400` `Invalid content type parameter '=', which takes string`, and `;delimiter=,` answers `200` with every field run together, which a CSV reader loads as a single column rather than rejecting. Count the columns of the first row you load. See [CSV serializer parameters](../../reference/overview.md#csv-serializer-parameters) and [Gotcha 45](../../reference/common-gotchas.md#45-three-csv-delimiters-must-be-quoted-in-an-accept-header).

### Export Fields Checklist

**Receipt Level:**
- [ ] `identifiers.key` — Primary key
- [ ] `identifiers.receiptID` — Display ID
- [ ] `checkoutId` — The checkout the receipt came out of; the Return and the Sale receipt of one basket share it; an imported receipt, or a till receipt written before receipts carried the member, has no such key in the export (`?fields=all` and `~withAll` leave it out): load the column as optional
- [ ] `timestamp` — Transaction time
- [ ] `type` — `Sale`, `Return`, `Mixed` or `Other` — non-essential, needs `~with(type)`
- [ ] `seller.identifiers` — Store reference
- [ ] `buyer.identifiers` — Customer reference
- [ ] `posTerminal.identifiers` — Terminal reference
- [ ] `currencyCode` — Currency
- [ ] `totalAmount` — Grand total
- [ ] `totalTaxAmount` — VAT total
- [ ] `totalDiscountAmount` — Discount total
- [ ] `roundingAmount` — Rounding adjustment
- [ ] `vatGroups` — Tax breakdown

**Item Level:**
- [ ] `items[].product.identifiers` — Product reference
- [ ] `items[].description` — Line description
- [ ] `items[].quantity` — Units
- [ ] `items[].unitAmount` — Unit price (excl. VAT)
- [ ] `items[].unitAmountInclVat` — Unit price (incl. VAT), pre-discount — non-essential, needs `~with(items~with(unitAmountInclVat))`
- [ ] `items[].unitAmountAfterDiscountInclVat` — Net unit price (incl. VAT) — non-essential, needs `~with(items~with(unitAmountAfterDiscountInclVat))`
- [ ] `items[].salesAmount` — Sales amount (excl. VAT)
- [ ] `items[].taxAmount` — Tax amount for line
- [ ] `items[].totalAmount` — Line total (incl. VAT)
- [ ] `items[].discountAmount` — Discount amount
- [ ] `items[].vatPercentage` — Tax rate
- [ ] `items[].restock` — Return line: `true` went back into stock, `false` kept aside, `null` not a return — non-essential, needs `~with(items~with(restock))`

> **Note:** An export reads `discounts` and `instances` with `~with(items~with(discounts,instances))`, every line in one read. `~with(items)` alone answers each line without them. One line's array can also be read at its position, `/v1/receipts/{id}/items/0/discounts`. `fields=all` and `~withAll` on the receipt do not add the non-essential members of the lines.

Note on unit prices: `unitAmount` is VAT-exclusive and present by default. If the warehouse wants a
gross unit price column too, request `unitAmountInclVat` explicitly — it is non-essential, as is its
VAT-exclusive twin `unitAmountExclVat` (which carries the same number as `unitAmount`, so there is no
reason to pull both). All three are **pre-discount**; keep them in a separate column from the
post-discount line totals `salesAmount` / `totalAmount` rather than deriving one from the other. See
[Receipts → Item Unit Amounts](../receipts.md#item-unit-amounts-vat-explicit).

For a **net** unit-price column — what the customer actually paid per unit — pull
`unitAmountAfterDiscountInclVat` rather than computing `totalAmount / quantity` in the warehouse.
The API divides the recorded incl-VAT total, so `unitAmountAfterDiscountInclVat × quantity`
reconstructs `totalAmount` to the cent, whereas a gross unit price scaled down by a discount
percentage will not. Two caveats when modelling it: the value is a **positive magnitude even on
return lines** (both `totalAmount` and `quantity` are negative there), so apply the credit sign from
the line's `type` or the sign of `quantity`; and it reflects line **surcharges** as well as
discounts, so `unitAmountInclVat − unitAmountAfterDiscountInclVat` is not a clean per-unit discount
column — use `discountAmount` for that. See
[Receipts → The net unit price](../receipts.md#the-net-unit-price-unitamountafterdiscountinclvat).

```bash
# Item-level export with a gross unit-price column
GET /v1/receipts/after/{startDate}~with(items~with(unitAmountInclVat))~take(1000)

# List price and net price per unit, for a price-realization / discount-depth model
GET /v1/receipts/after/{startDate}~with(items~with(unitAmountInclVat,unitAmountAfterDiscountInclVat))~take(1000)
```

**Payment Level:**
- [ ] `payments[].method` — Payment method ID (string, e.g., `com.heads.card`)
- [ ] `payments[].amount` — Amount
- [ ] `payments[].paymentType` — PAYMENT or REFUND
- [ ] `payments[].identifiers.transactionId` — Payment reference
- [ ] `payments[].consumerPrintout` — Consumer receipt text
- [ ] `payments[].merchantPrintout` — Merchant receipt text

---

## Phase 2: Incremental Sync

### Time-Based Incremental Pull

Keep the start time of the last pull and fetch the receipts after it, less a margin ([Incremental Sync Algorithm](#incremental-sync-algorithm)):

```bash
# Start of the last pull, less 60 seconds: 2024-12-15T10:00:00.000Z

# The window after that time, paged as under Cursor-Based Pagination below
GET /v1/receipts/after/2024-12-15T10:00:00.000Z?orderby=identifiers/key&limit=500&fields=all

# Or use the finder: the receipts after that time, optionally of one seller.
# A receipt stamped at exactly timestampFrom is not answered
POST /v1/receipts/@find
{
  "timestampFrom": "2024-12-15T10:00:00.000Z",
  "seller": { "identifiers": { "com.acme.store-id": "STORE-001" } }
}
```

The finder answers `{"@type": "receipt finder results", "results": [...]}`. Leave a member out when it has no value. A body of `{"seller": null}` alone answers no receipts, where `{}` answers them all; beside `timestampFrom`, a `seller` of `null` is not a filter and the answer is the same as without it. See [Receipts → Receipt Finder](../receipts.md#receipt-finder).

### Cursor-Based Pagination

For large incremental pulls, page the window with `limit` and `orderby`, sorted on `identifiers/key`, and follow the cursor the server hands back:

```bash
# First page of the window
GET /v1/receipts/after/2024-12-15T10:00:00.000Z?orderby=identifiers/key&limit=500

# 200, with the headers, while the window holds more than 500
#   X-Cursor-Next: <token>
#   X-Has-More: true

# Next page: the same request with the token as the `after` query parameter
GET /v1/receipts/after/2024-12-15T10:00:00.000Z?orderby=identifiers/key&limit=500&after=<token>

# Continue until a page answers X-Has-More: false
```

The pages come in key order, not time order, so load the whole window before you move the saved time.

**Do not page by moving the time in the path to the last `timestamp` you read.** `/v1/receipts/after/<time>` leaves out the receipts whose `timestamp` is `<time>`, so the receipts that share the last timestamp of a page and did not fit in it are in neither page. Two receipts of `14:30:00.000Z`: `/after/…T14:29:59Z~take(1)` answers the first, and `/after/…T14:30:00.000Z~take(1)` answers the next receipt after both. A walk sorted on `timestamp` has the same weakness in another form: its page answers `X-Has-More: true` without an `X-Cursor-Next` when the page ends inside a run of equal timestamps. See [Pulling Changes Without Losing Any → Page the window to its end](../../guide/pulling-changes.md#step-3--page-the-window-to-its-end) and [Pagination → Walking a collection](../pagination.md#walking-a-collection).

### Incremental Sync Algorithm

```python
# Pseudocode for incremental sync
def sync_receipts():
    last_start = get_last_sync_timestamp()  # From state store
    this_start = api.get("/now")            # Noted before the first page

    window = f"/receipts/after/{last_start}?orderby=identifiers/key&limit=500&fields=all"
    cursor = None

    while True:
        page = api.get(window + (f"&after={cursor}" if cursor else ""))

        for receipt in page.body:
            transform_and_load(receipt)     # Upsert on identifiers.key

        if page.headers["X-Has-More"] != "true":
            break                           # End of the window
        cursor = page.headers.get("X-Cursor-Next")
        if not cursor:
            raise StalledWalk()             # More, and no way on: save nothing

    # Saved only when the whole window is loaded
    save_last_sync_timestamp(this_start)
    return this_start
```

The saved value is the time the pull started, not the timestamp of the last receipt it read. A pull that fails half way saves nothing, and the next pull reads the same window again.

### Handling Gaps and Retries

```python
# With retry and gap handling
def sync_with_recovery():
    try:
        last_sync = get_last_sync_timestamp()

        # Overlap by 1 minute to catch any timing issues
        safe_start = last_sync - timedelta(minutes=1)

        sync_from(safe_start)

    except NetworkError:
        # Retry with exponential backoff
        for attempt in range(5):
            sleep(2 ** attempt)
            try:
                sync_from(safe_start)
                break
            except NetworkError:
                continue
```

### Keeping the Poll Window Tight

Every pull above is a `/after/{timestamp}` window walked on `identifiers/key`. Each page sorts the whole window before it is cut, and the next page sorts it again: a page costs the window, not the page. Window width is what a poll costs, so keep the window narrow, and cut a backfill into closed windows ([Paginated Full Export](#paginated-full-export)).

That makes the start time in your state store the thing to get right:

```bash
# Good: ask from the start of the previous run, less the safety margin
GET /v1/receipts/after/2024-12-15T10:04:32.123Z?orderby=identifiers/key&limit=500&fields=all

# Wasteful: a fixed lookback re-reads the same history on every poll and
# discards nearly all of it. -= is in HOURS, so this is ~83 days.
GET /v1/receipts/after/-=2000?orderby=identifiers/key&limit=500&fields=all
```

Two things to watch:

- **Relative offsets are hours** (`-=h[:m[:s]]`), so `-=24` is a day and `-=720` is 30 days. A number chosen as if it were days or minutes silently produces a window orders of magnitude off.
- **Overlap deliberately, not accidentally.** The safety margin in [Handling Gaps and Retries](#handling-gaps-and-retries) is a minute or so before the saved start — that is cheap. Replacing the saved start with a blanket "last 90 days" lookback is not, and it grows with the tenant.

### Sync Frequency Recommendations

| Use Case | Frequency | Rationale |
|----------|-----------|-----------|
| Real-time dashboards | 1-5 minutes | Near-real-time visibility |
| Daily reporting | 15-60 minutes | Balance load and freshness |
| Batch analytics | Daily/nightly | Full reconciliation |
| Compliance/audit | Weekly full sync | Catch any missed records |

---

## Phase 3: Data Transformation

### Flattening Receipt Data

Transform nested receipt JSON into flat fact tables:

**Source Receipt:**
```json
{
  "identifiers": {"key": "abc123", "receiptID": "EXA00000001"},
  "timestamp": "2024-12-15T14:30:00.000Z",
  "seller": {"identifiers": {"key": "store1"}},
  "buyer": {"identifiers": {"com.acme.customer-id": "CUST-001"}},
  "currencyCode": "SEK",
  "totalAmount": "1250",
  "totalTaxAmount": "250",
  "totalDiscountAmount": "0",
  "items": [
    {
      "product": {"identifiers": {"com.acme.sku": "PROD-001"}},
      "description": "Widget",
      "quantity": "2",
      "unitAmount": "400",
      "salesAmount": "800",
      "taxAmount": "200",
      "totalAmount": "1000",
      "discountAmount": "0",
      "vatPercentage": "25"
    },
    {
      "product": {"identifiers": {"com.acme.sku": "PROD-002"}},
      "description": "Gadget",
      "quantity": "1",
      "unitAmount": "200",
      "salesAmount": "200",
      "taxAmount": "50",
      "totalAmount": "250",
      "discountAmount": "0",
      "vatPercentage": "25"
    }
  ],
  "payments": [
    {
      "paymentType": "PAYMENT",
      "method": "com.heads.card",
      "amount": "1250",
      "currencyCode": "SEK",
      "consumerPrintout": "Card Payment\nAmount: 1250.00 SEK",
      "merchantPrintout": "VISA ****1234\nApproved"
    }
  ]
}
```

The receipt is trimmed to the members the tables below use. Amounts and quantities are decimal strings without trailing zeros (`"1250"`, not `"1250.00"`): parse them as decimals and let the warehouse column set the scale. `currencyCode`, `totalTaxAmount` and `totalDiscountAmount` are not in a plain read of a receipt: ask for them with `~with(currencyCode,totalTaxAmount,totalDiscountAmount)` or `~withAll`.

**Target: fact_receipt_header:**
| receipt_key | receipt_id | timestamp | store_key | customer_key | currency_code | total_amount | total_tax_amount | total_discount_amount |
|-------------|------------|-----------|-----------|--------------|---------------|--------------|------------------|-----------------------|
| abc123 | EXA00000001 | 2024-12-15T14:30:00Z | store1 | CUST-001 | SEK | 1250.00 | 250.00 | 0.00 |

**Target: fact_receipt_item:**
| receipt_key | line_number | product_key | description | quantity | unit_price | line_total | discount_amount | vat_percentage |
|-------------|-------------|-------------|-------------|----------|------------|------------|-----------------|----------------|
| abc123 | 1 | PROD-001 | Widget | 2 | 400.00 | 1000.00 | 0.00 | 25 |
| abc123 | 2 | PROD-002 | Gadget | 1 | 200.00 | 250.00 | 0.00 | 25 |

**Target: fact_receipt_payment:**
| receipt_key | payment_number | payment_method_key | amount | payment_type |
|-------------|----------------|--------------------|--------|--------------|
| abc123 | 1 | com.heads.card | 1250.00 | PAYMENT |

### Mapped Type for Transformation

Use CommerceOS mapped types for server-side transformation:

```bash
# Create mapped type for BI export (must be active for webhook use)
PUT /v1/mapped-types/mappedTypeName=com.acme.receipt-bi-export
{
  "identifiers": {"mappedTypeName": "com.acme.receipt-bi-export"},
  "active": true,
  "body": {
    "receipt_key": "identifiers/key",
    "receipt_id": "identifiers/receiptID",
    "timestamp": "timestamp",
    "store_key": "seller/identifiers/key",
    "customer_key": "buyer/identifiers/com.acme.customer-id",
    "currency_code": "currencyCode",
    "total_amount": "totalAmount",
    "total_tax_amount": "totalTaxAmount",
    "total_discount_amount": "totalDiscountAmount"
  }
}

# Use mapped type in query
GET /v1/receipts/after/2024-12-15T00:00:00Z~map(com.acme.receipt-bi-export)~take(500)
```

The `PUT` answers `200` with the mapped type. The query answers `200`, one flat object per receipt:

```json
[
  {
    "receipt_key": "abc123",
    "receipt_id": "EXA00000001",
    "timestamp": "2024-12-15T14:30:00.000Z",
    "store_key": "store1",
    "customer_key": "CUST-001",
    "currency_code": "SEK",
    "total_amount": "1250",
    "total_tax_amount": "250",
    "total_discount_amount": "0"
  }
]
```

The mapped type is addressed by its name as an identifier: `PUT /v1/mapped-types/mappedTypeName=<name>`; a `PUT` to `/v1/mapped-types/<name>` answers `404`. Give the name a reverse-domain prefix of your own, as the identifiers you add have. `store_key` and `customer_key` are `null` under a key without `customers:read`: the receipt is then read without `seller` and `buyer`, and `org:read` does not bring them back. The `~map` read takes the scopes of the receipts; the `PUT` of the mapped type takes `advanced`, and answers `404` without it.

### Extracting Item-Level Data

```bash
# Get receipt: a plain read holds the items, each with its product
GET /v1/receipts/{receipt-key}

# Or use just() for specific fields
GET /v1/receipts/{receipt-key}~with(items~just(product,quantity,unitAmount,totalAmount,discountAmount,vatPercentage))
```

---

<a id="handling-returns-and-voids"></a>
## Handling Returns

### Return Receipts

Returns create separate receipts with negative amounts. The body below is what a return receipt of a till reads, not a body to post: `POST /v1/receipts` refuses a line with a negative `quantity` or a negative `unitAmount` with `400` (see [Receipts → What an Import Refuses on a Line](../receipts.md#what-an-import-refuses-on-a-line)).

```json
{
  "identifiers": {
    "key": "return123",
    "receiptID": "EXA00000002"
  },
  "timestamp": "2024-12-16T09:00:00Z",
  "totalAmount": "-500",
  "items": [
    {
      "product": {"identifiers": {"com.acme.sku": "PROD-001"}},
      "description": "Widget - RETURN",
      "quantity": "-1",
      "unitAmount": "400",
      "salesAmount": "-400",
      "taxAmount": "-100",
      "totalAmount": "-500"
    }
  ],
  "payments": [
    {
      "paymentType": "REFUND",
      "method": "com.heads.card",
      "amount": "-500",
      "currencyCode": "SEK",
      "consumerPrintout": "Refund\nAmount: -500.00 SEK",
      "merchantPrintout": "VISA ****1234\nRefund Approved"
    }
  ]
}
```

> **Note:** The schema has no `originalReceipt` field. To link a return to its sale in your own terms, give the return receipt an identifier of your own: `PATCH /v1/receipts/{id}` with `{"identifiers": {"com.acme.originalReceiptKey": "<key of the sale>"}}` answers `200`; the receipt then reads the identifier and answers at `/v1/receipts/com.acme.originalReceiptKey=<value>`. An imported receipt can carry it in `identifiers` from the start. Or walk the return line's `related` array to the sale that owns the matched line (below). A Return receipt and a Sale receipt rung up in the *same* basket share a `checkoutId` and list each other as `checkoutSiblings`; that is the purchase made alongside the return, not the sale it reverses. See [Receipts of One Checkout](../receipts.md#receipts-of-one-checkout-checkoutid-and-checkoutsiblings).

### Identifying Returns in Analytics

A receipt reads what it is in `type`: `Sale`, `Return`, `Mixed` or `Other`. It is not in a plain read: ask with `~with(type)`, and load it as `transaction_type`. `GET /v1/receipts~where(type=Return)` answers the return receipts. Do not read it from the payments: a sale receipt can carry a `REFUND` payment (money handed back on a sale), and a return receipt can carry a `PAYMENT` beside its `REFUND`.

```sql
SELECT
  receipt_key,
  transaction_type,
  total_amount
FROM fact_receipt_header
WHERE transaction_type = 'Return'
```

### Net Sales Calculation

```sql
-- Net sales = Sales - Returns
SELECT
  date_trunc('day', timestamp) as sales_date,
  store_key,
  SUM(CASE WHEN transaction_type = 'Sale' THEN total_amount ELSE 0 END) as gross_sales,
  SUM(CASE WHEN transaction_type = 'Return' THEN -total_amount ELSE 0 END) as returns,
  SUM(total_amount) as net_sales
FROM fact_receipt_header
GROUP BY 1, 2
ORDER BY 1 DESC
```

The two sums go by `transaction_type`, not by the sign of the total. An exchange at a till, one item back and one item sold in the same cart, is two receipts of one checkout, a `Return` and a `Sale`, and each goes to its own sum: the till writes no `Mixed` receipt for it. A receipt of type `Other` or `Mixed` is in `net_sales` only. A customer order paid up front at a till has one receipt, of type `Other`, with the order's full amount in `totalAmount`, and gets no second receipt when the goods are handed over: its amount is in `net_sales` and not in `gross_sales`.

### Analyzing Return Receipts

Return receipts are identified by their `type`, `Return`. To analyze returns, fetch return receipts with their items:

```bash
# Get return receipts with items
GET /v1/receipts~where(type=Return)~with(type,items~with(product))~take(100)
```

```sql
-- Return analysis by product
SELECT
  product_key,
  COUNT(*) as return_count,
  SUM(ABS(line_total)) as return_value
FROM fact_receipt_item
WHERE line_total < 0
GROUP BY product_key
ORDER BY return_value DESC
```

> **Note:** A return line of a receipt carries `returnReasonName` (read-only: the reason's name), `returnReason` (the return reason itself) and `returnNotes`; also `returnInternalNotes` and `manualReturn`. None is in the item's default read: ask with `~with(items~with(returnReason,returnReasonName,returnNotes))`. Fill `return_reason_key` of `fact_receipt_item` from `returnReason`.

**Stock reconciliation from receipts: skip the lines that were not restocked**

A return line carries `restock` — whether the returned units went back into stock, as chosen at the till (the return reason's default unless the cashier changed it); `null` when the line is not a return. It is non-essential, so ask for it:

```bash
# Return receipts with the restock flag on every line
GET /v1/receipts~where(type=Return)~with(items~with(product,restock))~take(100)
```

A returned unit with `restock: false` — damaged, sent back to the supplier, written off — never re-entered stock. A reconciliation that derives on-hand movements from receipt quantities must leave those lines out, or it credits stock the store does not have:

```sql
-- Units that actually moved on the shelf: sales out, restocked returns back in
SELECT
  product_key,
  SUM(CASE WHEN quantity > 0 THEN quantity ELSE 0 END)                        AS units_sold,
  SUM(CASE WHEN quantity < 0 AND restock = TRUE THEN ABS(quantity) ELSE 0 END) AS units_restocked,
  SUM(CASE WHEN quantity < 0 AND restock = FALSE THEN ABS(quantity) ELSE 0 END) AS units_returned_not_restocked
FROM fact_receipt_item
GROUP BY product_key
```

See [Receipts → Return Lines: `restock`](../receipts.md#return-lines-restock).

**Linking a return line back to the sale it reverses**

A return line's `related` array holds the lines on other receipts that concern the same product instance, and each of those lines carries a `receipt` backlink naming the receipt that **owns** it. That is how you name the original sale when a product instance has been sold more than once (mis-ring corrections, resold units):

```bash
# The sale receipt owning the matched line
GET /v1/receipts/receiptID={return}/items~first/related~where(type=Sale,unitAmount!=0)~first/receipt/identifiers/receiptID
```

Derive the sale receipt id and the matched line id from the *same* related pick — they are then guaranteed to refer to the same line, which two independent picks are not. `receipt` is `null` for related lines recorded outside any receipt (an ERP-imported sale, for example), so handle nulls when building the fact table. See [Receipts → Item → Receipt Navigation](../receipts.md#item-to-receipt-navigation-the-receipt-backlink).

---

## Currency and VAT Normalization

### Multi-Currency Handling

If you have stores in multiple currencies:

```sql
-- Create currency dimension
CREATE TABLE dim_currency (
  currency_code VARCHAR(3) PRIMARY KEY,
  currency_name VARCHAR(50),
  symbol VARCHAR(5),
  decimal_places INT
);

-- Store exchange rates
CREATE TABLE fact_exchange_rate (
  rate_date DATE,
  from_currency VARCHAR(3),
  to_currency VARCHAR(3),
  rate DECIMAL(18,6),
  PRIMARY KEY (rate_date, from_currency, to_currency)
);

-- Normalize to reporting currency (e.g., SEK)
SELECT
  r.receipt_key,
  r.timestamp,
  r.total_amount as local_amount,
  r.currency_code,
  r.total_amount * COALESCE(fx.rate, 1) as normalized_amount_sek
FROM fact_receipt_header r
LEFT JOIN fact_exchange_rate fx
  ON DATE(r.timestamp) = fx.rate_date
  AND r.currency_code = fx.from_currency
  AND fx.to_currency = 'SEK'
```

### Fetch Exchange Rates from CommerceOS

```bash
# The rates of one currency pair, oldest first
GET /v1/fx-rates~where(pair/identifiers/com.acme.fx-id=EUR-SEK)~orderBy(effectiveFrom)~just(identifiers,rate,effectiveFrom)
```

`200`, the rates of the pair; `[]` when no rate names it. A rate is quote-currency units per one base-currency unit and applies from its `effectiveFrom` until a later rate of the same pair. The rates are the ones your organization maintains under `/v1/fx-rates`, read under `geo:write`; `/v1/spot-exchange-rates` answers `404`. See [Exchange Rates](../working-with/exchange-rates.md).

### VAT Normalization

Receipts include a VAT breakdown keyed by **area, treatment, percentage and exemption reason** (`~with(vatGroups)`):

```json
{
  "vatGroups": [
    {"@type": "VAT group", "percentage": "6",  "vatArea": "Sverige", "treatment": "Standard", "quantity": "3", "netAmount": "250", "grossAmount": "265",  "vatAmount": "15"},
    {"@type": "VAT group", "percentage": "25", "vatArea": "Sverige", "treatment": "Standard", "quantity": "1", "netAmount": "800", "grossAmount": "1000", "vatAmount": "200"}
  ]
}
```

`exemptionReason` appears on a group whose treatment carries a VATEX code and is omitted otherwise. Two groups can share a percentage (a `ZeroRated` domestic line and an `Export` line are both `"0"`), so load all four key columns and sum when you report by rate alone. Each receipt item also carries `vatArea`, `vatTreatment`, `vatExemptionReason` and `supplyKind` (non-essential; `~with(items~with(vatArea,vatTreatment,vatExemptionReason,supplyKind))`) for a line-level fact table. See [Working with VAT → VAT in Receipts and Z Reports](../working-with/vat.md#vat-in-receipts-and-z-reports).

**VAT Analysis Query:**
```sql
SELECT
  vat_area,
  vat_treatment,
  vat_rate,
  SUM(net_amount) as net_sales,
  SUM(vat_amount) as vat_collected,
  SUM(gross_amount) as gross_sales
FROM fact_receipt_vat
GROUP BY vat_area, vat_treatment, vat_rate
ORDER BY vat_area, vat_rate DESC
```

### Net vs Gross Calculations

```sql
-- Calculate net from gross (for 25% VAT)
SELECT
  line_total,
  line_total / 1.25 as net_amount,
  line_total - (line_total / 1.25) as vat_amount
FROM fact_receipt_item
WHERE vat_percentage = 25
```

---

## Late-Arriving Data Patterns

### Understanding Late Data

Late-arriving data occurs when:
- Offline POS syncs after reconnecting
- Time zone differences in processing
- System delays or retries
- Receipts are imported with the time of the sale (`POST /v1/receipts`)

`/v1/receipts/after/<time>` compares the receipt's own `timestamp`, the time of the sale, and `create` is its only mode. A receipt that reaches the server today with a `timestamp` of two days ago is therefore in no window that starts after that timestamp, however soon you pull. The overlap of [Handling Gaps and Retries](#handling-gaps-and-retries) covers seconds; receipts that arrive hours or days late are found by the reconciliation below, read over a window as wide as the delay you must cover.

### Detection Strategy

```sql
-- Detect late arrivals (receipt timestamp vs sync timestamp)
SELECT
  receipt_key,
  timestamp as receipt_time,
  loaded_at as sync_time,
  DATEDIFF(hour, timestamp, loaded_at) as hours_late
FROM fact_receipt_header
WHERE DATEDIFF(hour, timestamp, loaded_at) > 1
```

### Handling Late Data

**Option 1: Upsert Pattern**
```python
# Always upsert, never insert
def load_receipt(receipt):
    execute("""
        INSERT INTO fact_receipt_header (receipt_key, ...)
        VALUES (%(key)s, ...)
        ON CONFLICT (receipt_key)
        DO UPDATE SET ...
    """, receipt)
```

**Option 2: Partition by Sync Date**
```sql
-- Partition by sync date, not receipt date
CREATE TABLE fact_receipt_header (
    receipt_key VARCHAR(64),
    timestamp TIMESTAMP,
    loaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ...
) PARTITION BY RANGE (loaded_at);
```

**Option 3: Separate Late Table**
```sql
-- Move late arrivals to separate table for reprocessing
INSERT INTO fact_receipt_late
SELECT * FROM staging_receipt
WHERE timestamp < DATEADD(day, -1, CURRENT_DATE);
```

### Reconciliation Pattern

```sql
-- Weekly reconciliation: compare source vs DW counts
WITH source_counts AS (
  -- From incremental sync log
  SELECT date_trunc('day', receipt_time) as day, COUNT(*) as source_count
  FROM sync_log
  WHERE sync_date = CURRENT_DATE
  GROUP BY 1
),
dw_counts AS (
  SELECT date_trunc('day', timestamp) as day, COUNT(*) as dw_count
  FROM fact_receipt_header
  WHERE timestamp >= DATEADD(day, -7, CURRENT_DATE)
  GROUP BY 1
)
SELECT
  COALESCE(s.day, d.day) as day,
  COALESCE(s.source_count, 0) as source,
  COALESCE(d.dw_count, 0) as dw,
  COALESCE(s.source_count, 0) - COALESCE(d.dw_count, 0) as diff
FROM source_counts s
FULL OUTER JOIN dw_counts d ON s.day = d.day
WHERE COALESCE(s.source_count, 0) != COALESCE(d.dw_count, 0)
```

---

## Webhook and Streaming Options

### Before the Webhooks

The webhooks below read as the OAuth2 client `bi-receipt-export`, and no other step of this guide makes it. A webhook asks the token endpoint for nothing and holds no token: each run reads the client's record, and takes from it the `scopes`, the `node` and the user that holds the client. Create the client on the integration's user, here `com.acme.user-id=U-1`, a user with an `agent`, made as in [Provisioning Users and Access → Step 2](../../guide/provisioning-users.md#step-2--the-user-account). Name a user that exists: a path that names no user makes one, with no person. The request takes the `admin` scope, and a scope that reads the company beside it, such as `supply-chains:read`, for the `node` to be stored: under `admin` alone the answer is `200` and the client has no `node` ([gotcha 180](../common-gotchas.md#180-an-oauth2-client-written-under-admin-alone-has-no-node)). Under a key without `admin` the answer is `404`. `retail:read` reads the receipts and `customers:read` reaches the agents a receipt names as `seller` and `buyer`.

```bash
POST /v1/users/com.acme.user-id=U-1/oauth2Clients
[{
  "identifiers": {"clientID": "bi-receipt-export"},
  "scopes": ["retail:read", "customers:read"],
  "node": {"identifiers": {"com.heads.id": "ourcompany"}}
}]
```

`200`, with the client: the `scopes` are sorted, the `node` is the company, `grants` reads `[]` and `isConfidential` `false`. `GET /v1/users/com.acme.user-id=U-1/oauth2Clients` reads it back.

> `com.heads.id=ourcompany` stands for your own company. Read its identifiers with
> `GET /v1/companies~just(identifiers,name)` and use one of them. The request takes
> `supply-chains:write`, and the list holds every company the tenant knows, suppliers and
> customers among them: pick your own by its `name`.

A webhook takes four things from its client:

- **`identifiers.clientID`**, the name the webhook's `oauth2Client` gives.
- **`scopes`**, which are all the webhook may read and write.
- **`node`**, the company or store the webhook acts within. Without it no run starts: the webhook stops with `when` `"never"` and the `error` `Webhook's oauth2Client has no node (tenant) set.`
- **The user that holds it.** A client that no user holds, because it was written at `/v1/oauth2-clients` or deleted under its user, stops the webhook the same way, with `Webhook's oauth2Client is not bound to a user. The OAuth2 client needs an owning user.`

`secret`, `grants` and `isConfidential` are for the token endpoint, and a webhook uses none of them, so this client has none. A client that also asks for tokens of its own gets all three, with a secret that is kept: [OAuth2](../oauth2.md) says how such a client is made.

### Webhook: Receipt Created

Configure CommerceOS to push receipts to your endpoint:

```bash
PUT /v1/sync-webhooks/com.acme.sync-id=receipt-to-bi
{
  "identifiers": {"com.acme.sync-id": "receipt-to-bi"},
  "name": "Receipt BI Export",
  "description": "Push receipts to BI system",
  "when": "api/v1/now/+=0:5:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/receipts~orderBy(timestamp:desc)~take(100)~withAll"
  },
  "map": {
    "identifiers": {"mappedTypeName": "com.acme.receipt-bi-export"}
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-bi-system.example.com/api/receipts",
      "auth": {
        "clientCredentials": {
          "tokenUrl": "https://your-bi-system.example.com/oauth/token",
          "client_id": "YOUR_CLIENT_ID",
          "client_secret": "YOUR_CLIENT_SECRET",
          "scope": "receipts.write"
        }
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "bi-receipt-export"}},
  "verboseLogging": false
}
```

`200`. Each receipt of the selection is mapped and sent as one `POST` of its own, with the flat object of [Mapped Type for Transformation](#mapped-type-for-transformation) as its body. Before you rely on it:

- **`oauth2Client` is what the webhook reads as.** Give the client `retail:read` and `customers:read`: without `customers:read` the receipts are read without `seller` and `buyer`, and `store_key` and `customer_key` arrive as `null` (`org:read` in its place does not change this). The client belongs to a user and has a `node`. The key that writes the webhook holds `admin` or `admin:read` beside `advanced`: under a key without either the write answers `200` and the webhook reads back with `oauth2Client` `null`, so read `oauth2Client` back after the write. A webhook whose client does not reach the collection of `in.url` runs, reports success and sends nothing. Without a client the webhook is saved and paused, with `when` `"never"` and an `error` that starts `Cannot schedule`; a run started by hand ends with the `error` `Webhook has no oauth2Client. Set one (with a node and at least one scope) to enable execution.` The member `authorizedScopes` does not set this, and a value sent for it is not kept. See [Sync Webhooks → Authorized Scopes](../sync-webhooks.md#authorized-scopes).
- **The target is written inside `out.http`.** A target written flat (`"out": {"method": …, "url": …}`) is answered `200` and not stored: the webhook reads back `"out": {"@type": "webhook output"}`, its runs succeed, and nothing is sent.
- **`in.url` and `when` start with `api/v1/`.**
- **This selection is the latest hundred receipts on every run.** For a webhook that sends what is new after its last run, select on `/after/{api/v1/context/webhook/lastStart}`, with a client that also holds `me`, `admin:read`, `admin`, or the scope of a config panel or of a key-value store: see [Pulling Changes Without Losing Any → The same pull as a sync webhook](../../guide/pulling-changes.md#step-7--the-same-pull-as-a-sync-webhook). Keep the receiver an upsert on `receipt_key` either way.

### Streaming: NDJSON

For a streamed read into a data pipeline:

```bash
# Stream receipts as newline-delimited JSON
curl -N -u ":banana" -H "Accept: application/x-ndjson;stream=true" \
  "https://example.app.heads.com/api/v1/receipts/after/2026-01-01T00:00:00Z~take(10000)"
```

### Integration with Common BI Platforms

**Apache Kafka:**
```python
# Produce receipts to Kafka topic
from kafka import KafkaProducer

producer = KafkaProducer(bootstrap_servers='kafka:9092')

def sync_receipt_to_kafka(receipt):
    producer.send('receipts',
                  key=receipt['identifiers']['key'].encode(),
                  value=json.dumps(receipt).encode())
```

**AWS Kinesis:**
```python
import boto3

kinesis = boto3.client('kinesis')

def sync_receipt_to_kinesis(receipt):
    kinesis.put_record(
        StreamName='receipts-stream',
        Data=json.dumps(receipt),
        PartitionKey=receipt['identifiers']['key']
    )
```

**Google BigQuery:**
```python
from google.cloud import bigquery

client = bigquery.Client()

def load_receipt_to_bq(receipts):
    table_ref = client.dataset('sales').table('fact_receipt_header')
    errors = client.insert_rows_json(table_ref, receipts)
    if errors:
        raise Exception(f"BigQuery insert errors: {errors}")
```

---

## Data Warehouse Schema Design

### Star Schema Design

```
                          ┌──────────────┐
                          │ dim_date     │
                          │              │
                          │ date_key (PK)│
                          │ date         │
                          │ day_of_week  │
                          │ week         │
                          │ month        │
                          │ quarter      │
                          │ year         │
                          └──────┬───────┘
                                 │
┌──────────────┐   ┌─────────────┴─────────────┐   ┌──────────────┐
│ dim_store    │   │    fact_receipt_header    │   │ dim_product  │
│              │   │                           │   │              │
│ store_key    │───│ receipt_key (PK)          │───│ product_key  │
│ store_id     │   │ date_key (FK)             │   │ product_sku  │
│ store_name   │   │ store_key (FK)            │   │ product_name │
│ region       │   │ customer_key (FK)         │   │ category     │
│ city         │   │ timestamp                 │   │ brand        │
│ country      │   │ total_amount              │   │ vat_rate     │
└──────────────┘   │ total_tax_amount          │   └──────────────┘
                   │ total_discount_amount     │
┌──────────────┐   │ currency_code             │   ┌──────────────┐
│ dim_customer │───│                           │───│ dim_payment  │
│              │   └───────────────────────────┘   │ _method      │
│ customer_key │                 │                 │              │
│ customer_id  │                 │                 │ method_key   │
│ customer_name│                 │                 │ method_id    │
│ segment      │                 │                 │ method_name  │
│ vip_flag     │                 │                 │ type         │
└──────────────┘                 │                 └──────────────┘
                                 │
                   ┌─────────────┴─────────────┐
                   │    fact_receipt_item      │
                   │                           │
                   │ receipt_key (FK)          │
                   │ line_number               │
                   │ product_key (FK)          │
                   │ quantity                  │
                   │ unit_price                │
                   │ line_total                │
                   │ discount_amount           │
                   │ vat_percentage            │
                   └───────────────────────────┘
```

### DDL: Fact Tables

```sql
-- Fact: Receipt Header
CREATE TABLE fact_receipt_header (
    receipt_key VARCHAR(64) PRIMARY KEY,
    receipt_id VARCHAR(50),
    date_key INT REFERENCES dim_date(date_key),
    store_key VARCHAR(64) REFERENCES dim_store(store_key),
    customer_key VARCHAR(64) REFERENCES dim_customer(customer_key),
    pos_terminal_key VARCHAR(64),
    timestamp TIMESTAMP NOT NULL,
    currency_code VARCHAR(3),
    total_amount DECIMAL(18,2),
    total_tax_amount DECIMAL(18,2),
    total_discount_amount DECIMAL(18,2),
    rounding_amount DECIMAL(18,2),
    total_payable_amount DECIMAL(18,2),
    total_paid_amount DECIMAL(18,2),
    transaction_type VARCHAR(10), -- the receipt's type: Sale, Return, Mixed, Other
    checkout_id VARCHAR(36), -- shared by the Return and Sale receipt of one basket; NULL on imported receipts and on till receipts from before the member
    loaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Fact: Receipt Items
CREATE TABLE fact_receipt_item (
    receipt_key VARCHAR(64) REFERENCES fact_receipt_header(receipt_key),
    line_number INT,
    product_key VARCHAR(64) REFERENCES dim_product(product_key),
    description VARCHAR(255),
    quantity DECIMAL(18,4),
    unit_price DECIMAL(18,4),
    line_total DECIMAL(18,2),
    discount_amount DECIMAL(18,2),
    vat_percentage DECIMAL(5,2),
    return_reason_key VARCHAR(64), -- return lines only: from the line's returnReason
    restock BOOLEAN, -- return lines only: FALSE never re-entered stock; NULL on sale lines
    PRIMARY KEY (receipt_key, line_number)
);

-- Fact: Receipt Payments
CREATE TABLE fact_receipt_payment (
    receipt_key VARCHAR(64) REFERENCES fact_receipt_header(receipt_key),
    payment_number INT,
    payment_method_key VARCHAR(64) REFERENCES dim_payment_method(method_key),
    amount DECIMAL(18,2),
    payment_type VARCHAR(10), -- PAYMENT or REFUND
    transaction_id VARCHAR(100),
    PRIMARY KEY (receipt_key, payment_number)
);

-- Fact: Receipt VAT Groups
CREATE TABLE fact_receipt_vat (
    receipt_key VARCHAR(64) REFERENCES fact_receipt_header(receipt_key),
    vat_area VARCHAR(100),
    vat_treatment VARCHAR(50),
    vat_rate DECIMAL(5,2),
    vat_exemption_reason VARCHAR(50) NOT NULL DEFAULT '', -- '' when the group has no exemptionReason
    quantity DECIMAL(18,4),
    net_amount DECIMAL(18,2),
    gross_amount DECIMAL(18,2),
    vat_amount DECIMAL(18,2),
    PRIMARY KEY (receipt_key, vat_area, vat_treatment, vat_rate, vat_exemption_reason)
);
```

### DDL: Dimension Tables

```sql
-- Dimension: Date
CREATE TABLE dim_date (
    date_key INT PRIMARY KEY,
    date DATE NOT NULL,
    day_of_week INT,
    day_name VARCHAR(10),
    week_of_year INT,
    month INT,
    month_name VARCHAR(10),
    quarter INT,
    year INT,
    is_weekend BOOLEAN,
    is_holiday BOOLEAN
);

-- Dimension: Store
CREATE TABLE dim_store (
    store_key VARCHAR(64) PRIMARY KEY,
    store_id VARCHAR(50),
    store_name VARCHAR(100),
    address_line1 VARCHAR(200),
    city VARCHAR(100),
    region VARCHAR(100),
    country VARCHAR(100),
    country_code VARCHAR(2),
    store_type VARCHAR(50),
    opening_date DATE,
    valid_from TIMESTAMP,
    valid_to TIMESTAMP
);

-- Dimension: Product
CREATE TABLE dim_product (
    product_key VARCHAR(64) PRIMARY KEY,
    product_sku VARCHAR(50),
    product_name VARCHAR(200),
    gtin VARCHAR(14),
    category_l1 VARCHAR(100),
    category_l2 VARCHAR(100),
    category_l3 VARCHAR(100),
    brand VARCHAR(100),
    supplier VARCHAR(100),
    default_vat_rate DECIMAL(5,2),
    status VARCHAR(20),
    valid_from TIMESTAMP,
    valid_to TIMESTAMP
);

-- Dimension: Customer
CREATE TABLE dim_customer (
    customer_key VARCHAR(64) PRIMARY KEY,
    customer_id VARCHAR(50),
    customer_name VARCHAR(200),
    customer_type VARCHAR(20), -- PERSON, COMPANY
    segment VARCHAR(50),
    vip_flag BOOLEAN,
    country VARCHAR(100),
    city VARCHAR(100),
    valid_from TIMESTAMP,
    valid_to TIMESTAMP
);

-- Dimension: Payment Method
CREATE TABLE dim_payment_method (
    method_key VARCHAR(64) PRIMARY KEY,
    method_id VARCHAR(50),
    method_name VARCHAR(100),
    method_type VARCHAR(50), -- CARD, CASH, DIGITAL
    provider VARCHAR(100)
);
```

---

## Production Checklist

### Pre-Launch

- [ ] **Schema design** — Create fact and dimension tables
- [ ] **Field mapping** — Document CommerceOS → DW field mapping
- [ ] **Historical load** — Plan initial data migration
- [ ] **Incremental strategy** — Define sync frequency and method

### Integration Setup

- [ ] **Scopes** — the scope line at the top: `retail:read` for receipts and payment methods, `customers:read` for `seller` and `buyer`, `advanced` and `admin` for the mapped type, the webhooks and their client, `geo:write` to read exchange rates, `products:read` and `supply-chains:write` for the dimension lists. `GET /v1/scopes` lists what a key holds
- [ ] **Test environment** — Validate extraction in staging
- [ ] **Error handling** — Implement retry and dead letter logic
- [ ] **Late data handling** — Define policy for late arrivals

### Data Quality

- [ ] **Deduplication** — Ensure receipt_key uniqueness
- [ ] **Referential integrity** — Dimension lookups work
- [ ] **Null handling** — Handle missing customer/product refs
- [ ] **Data type validation** — Amounts, dates, quantities valid

### Go-Live

- [ ] **Monitoring** — Sync status dashboards
- [ ] **Alerting** — Alerts for sync failures and data gaps
- [ ] **Reconciliation** — Weekly source vs DW comparison
- [ ] **Performance** — Query performance meets SLA

### Post-Launch

- [ ] **Data freshness** — Monitor sync latency
- [ ] **Growth planning** — Monitor table growth
- [ ] **Query optimization** — Index tuning as needed

---

## Copy-Paste Query Reference

### Basic Receipt Queries

```bash
# Get recent receipts
GET /v1/receipts~orderBy(timestamp:desc)~take(100)

# Get receipts with every member of the receipt (the lines stay in their plain read: ask for their members by name,
# `~withAll~with(items~with(discounts,instances,restock))`; see the note under Export Fields Checklist)
GET /v1/receipts~orderBy(timestamp:desc)~take(100)~withAll

# Get receipts for specific store. A filter on a path of more than one step, such as an identifier
# path, adds one member named after the path to each receipt ("seller/identifiers/com.acme.store-id": "STORE-001"):
# add ~just(…) after the ~where or let the loader ignore it
GET /v1/receipts~where(seller/identifiers/com.acme.store-id=STORE-001)~orderBy(timestamp:desc)~take(100)

# Get the receipts of one day, a page at a time (follow X-Cursor-Next until X-Has-More: false)
GET /v1/receipts/after/2024-12-01T00:00:00.000Z~where(timestamp<2024-12-02T00:00:00.000Z)?orderby=identifiers/key&limit=500

# Get receipts before a date
GET /v1/receipts/before/2024-12-31T23:59:59Z~take(500)

# Get single receipt by ID (every member of the receipt; the lines in their plain read)
GET /v1/receipts/receiptID=EXA00000001~withAll

# Get single receipt by key
GET /v1/receipts/abc123def456~withAll
```

### Incremental Sync Queries

```bash
# First page of the window
GET /v1/receipts/after/2024-12-15T10:00:00.000Z?orderby=identifiers/key&limit=500

# Next page: the same request with the token of X-Cursor-Next, until X-Has-More: false
GET /v1/receipts/after/2024-12-15T10:00:00.000Z?orderby=identifiers/key&limit=500&after=<token>

# Using finder with timestampFrom
POST /v1/receipts/@find
{
  "timestampFrom": "2024-12-15T10:00:00.000Z"
}
```

### Analytics Queries

```bash
# Count receipts by date range (use ~where for range filtering)
# Note: Chaining /after/{ts}/before/{ts} is NOT supported; use ~where operators instead
GET /v1/receipts~where(timestamp>2024-12-01T00:00:00Z)~where(timestamp<2024-12-31T23:59:59Z)~count

# Get receipt with items, payments and VAT groups (a plain read holds items and payments)
GET /v1/receipts/{id}~with(vatGroups)

# Get receipts with customer info
GET /v1/receipts~with(buyer~with(name))~orderBy(timestamp:desc)~take(100)

# Get return receipts only
GET /v1/receipts~where(type=Return)~orderBy(timestamp:desc)~take(100)

# Get receipts by payment method
GET /v1/receipts~where(payments~where(method=com.heads.card)~count)~orderBy(timestamp:desc)~take(500)
```

### Streaming Queries

```bash
# NDJSON stream for large exports
curl -X GET -u ":banana" -H "Accept: application/x-ndjson;stream=true" \
  "https://example.app.heads.com/api/v1/receipts/after/2026-01-01T00:00:00Z~take(10000)"

# CSV export for flat data
curl -X GET -u ":banana" -H "Accept: text/csv" \
  "https://example.app.heads.com/api/v1/receipts~just(identifiers,timestamp,totalAmount,currencyCode)~take(10000)"
```

### Webhook Configuration

```bash
# Create BI sync webhook
PUT /v1/sync-webhooks/com.acme.sync-id=bi-receipt-sync
{
  "identifiers": {"com.acme.sync-id": "bi-receipt-sync"},
  "name": "BI Receipt Sync",
  "description": "Push receipts to BI system every 5 minutes",
  "when": "api/v1/now/+=0:5:0",
  "repeat": true,
  "maxAttempts": 5,
  "in": {
    "url": "api/v1/receipts~orderBy(timestamp:desc)~take(100)~withAll"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-bi-system.example.com/api/receipts/ingest",
      "auth": {
        "authorizationHeader": "Bearer YOUR_API_KEY"
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "bi-receipt-export"}},
  "verboseLogging": true
}

# Check webhook status
GET /v1/sync-webhooks/com.acme.sync-id=bi-receipt-sync~just(error,attempts,last,next,when)

# Reset failed webhook
PATCH /v1/sync-webhooks/com.acme.sync-id=bi-receipt-sync
{
  "attempts": 0,
  "when": "api/v1/now/+=0:0:30"
}
```

### Dimension Loading

```bash
# Load stores for dim_store
GET /v1/stores~with(addresses,owner)~take(500)

# Load products for dim_product
GET /v1/products~with(vatClass,vatRates,categories)~take(1000)

# Load customers for dim_customer (people)
GET /v1/people~with(addresses)~take(1000)

# Load customers for dim_customer (companies)
GET /v1/companies~with(addresses)~take(500)

# A customer's groups, for the segment column: from its trade relationship.
# customerGroups of a person or a company lists the groups that agent owns, not the ones it is a member of
GET /v1/trade-relationships/{id}/groups

# Load payment methods
GET /v1/payment-methods~take(100)
```

---

## Related Documentation

- [Receipts Data Guide](../receipts.md) — Receipt field reference
- [Pulling Changes Without Losing Any](../../guide/pulling-changes.md) — The incremental pull, step by step, and the same pull as a sync webhook
- [Sales Reports](../sales-reports.md) and [Sales Figures for a Dashboard](../../guide/examples/sales-statistics.md) — Totals the server computes, for a dashboard that does not need every receipt
- [POS Audit](../pos-audit.md) and [Cash](../cash.md) — What a till records beside its receipts
- [Working with VAT](../working-with/vat.md) — VAT classes, areas and the groups on a receipt
- [Exchange Rates](../working-with/exchange-rates.md) — Currency pairs and maintained rates
- [Pagination](../pagination.md) — Large result set handling
- [Sync Webhooks](../sync-webhooks.md) — Webhook configuration
- [Mapped Types](../mapped-types.md) — Data transformation
- [Operators Catalog](../operators-catalog.md) — Query operators reference
