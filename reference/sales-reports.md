# Sales Reports: Period Reports and Sales Statistics

Two ways to read what was sold without summing receipts yourself. A **period report** (`/v1/period-reports`) is a stored object that sums the receipts of one store over a span of days. The **sales statistics** (`/v1/sales-statistics`) are five methods that answer the figures of the back office's sales reports for any period, grouped by store, till, user, product, hour and more. The page ends with the **report configurations** the back office stores for its comparison report, its free analysis and its sales summary.

---

## Table of Contents

1. [Scopes](#scopes)
2. [Period Reports](#period-reports)
3. [Sales Statistics](#sales-statistics)
4. [`sales`](#sales)
5. [`timeSeries`](#timeseries)
6. [`productNodes`](#productnodes)
7. [`receipts`](#receipts)
8. [`dimensionValues`](#dimensionvalues)
9. [Comparison Report Configurations](#comparison-report-configurations)
10. [Free Report and Sales Summary Report Configurations](#free-report-and-sales-summary-report-configurations)
11. [Pitfalls](#pitfalls)
12. [Related](#related)

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/period-reports` | `retail:read`, `retail:write` | `retail:write` |
| `/v1/sales-statistics` and its five methods | `retail:read`, `retail:write` | nothing is written: a method is called with `PUT` under either scope |
| `/v1/comparison-report-configurations` | `pos:read`, `pos:write` | `pos:write` |
| `/v1/free-report-configurations`, `/v1/sales-summary-report-configurations` | `pos:read`, `pos:write` | `pos:write` |

`read:api` carries `retail:read` and `pos:read`. Under `pos:read` alone the period reports and the sales statistics answer `404`; under `retail:read` alone the three kinds of report configuration do.

**References follow the scopes of what they refer to.** The `store` of a period report is read and written under a scope that reaches stores, and the `user` of a row of `userSales` under a scope that reaches users. Under `retail:read` alone `store` reads `null` and the rows of `userSales` have no `user`.

**A write under the read scope is a silent `200`.** Under `retail:read` a `PATCH` of a period report answers `200` with the report unchanged; under `pos:read` a `PATCH` of a comparison report configuration does. See [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Period Reports

"The sales of a store in one currency over a span of days, summed from its receipts. The summary is summed again when the report is written as a whole and through actions/recalculate; a write to one member's own path leaves it as it was. A period report cannot be deleted."

| Member | Type | What it is |
|---|---|---|
| `identifiers` | `common identifiers` | "The identifiers of this period report" |
| `name` | `string?` | "The name of the report; a new report is named by a number of its own" (`PR0000000002`) |
| `created` | `date-time`, read-only | "When the report was made" |
| `store` | `store?` | "The store whose receipts are summed; a new report takes the caller's node, and a report without a store sums nothing. Read and written under a scope that reaches stores." A report made by a key bound to no store, with no `store` in its body, has no `store`: every figure of its `salesSummary` reads `0` and `userSales` is empty |
| `currencyCode` | `currency code?` | "The currency of the receipts summed; receipts in other currencies are left out" |
| `salesSpan` | `period report sales span?` | `start` and `end`: "The days whose receipts are summed; the end day is included whole. A new report sums today. Null for a bound empties the span, and a report without a span sums nothing; a bound written to a report without a span makes a span of that day" |
| `salesSummary` | `period report sales summary?`, read-only | "The figures of the period, for the store and for each user" |
| `actions` | `period report actions` | `recalculate`: "Sums the receipts of the period again into salesSummary" |

All of them are in the plain GET.

**The start of the span is an instant, and its days are the server's.** A `start` sent as a date, `"2026-10-06"`, is read as `2026-10-06T00:00:00Z`, and receipts are summed from that instant: on a server two hours east of UTC a receipt made at 01:30 local time that day, `2026-10-05T23:30:00Z`, is left out. The end day runs to the end of that day on the server's clock, 23:59:59 local time. For whole local days send `start` with the offset, `"2026-10-06T00:00:00+02:00"`: the same report then holds that receipt.

**A receipt counts whole on one side.** A return receipt (`type` `Return`) adds its amount to `returnAmount`, its VAT to `returnVat`, its units to `returnUnits` and 1 to `returnReceipts`, each with its sign turned, and nothing to the sales figures: the return figures read above zero. An exchange is two receipts of one checkout: for one item back and one item sold in the same cart the till writes a Return receipt and a Sale receipt that share a `checkoutId`, and the Return receipt counts on the return side and the Sale receipt on the sales side, whichever of the two amounts is the larger. See [Receipts of One Checkout](receipts.md#receipts-of-one-checkout-checkoutid-and-checkoutsiblings).

`salesSummary`, and each row of its `userSales`, holds:

| Figure | What it is |
|---|---|
| `salesAmount`, `returnAmount` | "The sales of the period, excluding VAT", "The returns of the period, excluding VAT" |
| `salesVat`, `returnVat` | "The VAT of the sales", "The VAT of the returns" |
| `salesUnits`, `returnUnits` | "The units sold", "The units returned" |
| `salesReceipts`, `returnReceipts` | "The number of sales receipts", "The number of return receipts" |
| `walletIssuanceCount`, `walletIssuanceAmount` | "The number of wallets issued, such as gift cards sold; never part of the sales", and their amount |
| `userSales` | On the summary only: "The same figures for each user who made a receipt", each row with its `user` |

Every figure is a decimal string.

### Making a report

Two days of a store with three receipts: 6 units for 1 800 with VAT.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/period-reports" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.periodReport": "DEC-20-21"},
    "name": "20 and 21 December",
    "store": {"identifiers": {"com.example.storeId": "STORE-1"}},
    "currencyCode": "SEK",
    "salesSpan": {"start": "2026-12-20", "end": "2026-12-21"}
  }]'
```

`200`:

```json
[
  {
    "@type": "period report",
    "identifiers": { "@type": "common identifiers", "key": "7a9153dd…", "com.example.periodReport": "DEC-20-21" },
    "name": "20 and 21 December",
    "created": "2026-12-22T01:54:15.988Z",
    "store": { "@type": "store", "identifiers": { "com.example.storeId": "STORE-1" }, "name": "Harbour Street" },
    "currencyCode": "SEK",
    "salesSpan": { "@type": "period report sales span", "start": "2026-12-20T00:00:00.000Z", "end": "2026-12-21T00:00:00.000Z" },
    "salesSummary": {
      "@type": "period report sales summary",
      "salesAmount": "1440",
      "returnAmount": "0",
      "salesVat": "360",
      "returnVat": "0",
      "salesUnits": "6",
      "returnUnits": "0",
      "salesReceipts": "3",
      "returnReceipts": "0",
      "walletIssuanceCount": "0",
      "walletIssuanceAmount": "0",
      "userSales": [
        {
          "@type": "period report user sales",
          "user": { "@type": "user", "identifiers": { "userId": "U00001" } },
          "salesAmount": "1440",
          "returnAmount": "0",
          "salesVat": "360",
          "returnVat": "0",
          "salesUnits": "6",
          "returnUnits": "0",
          "salesReceipts": "3",
          "returnReceipts": "0",
          "walletIssuanceCount": "0",
          "walletIssuanceAmount": "0"
        }
      ]
    },
    "actions": { "@type": "period report actions" }
  }
]
```

A `POST` of `[{}]` makes a report named by a number (`PR0000000002`), in the caller's currency, for today.

### When the summary is summed again

- **A write to the report sums it again.** A `PATCH` of `salesSpan` on the report answers the summary of the new span.
- **A write to one member's own address does not.** After `PUT …/salesSpan/end` the report reads the new end and the summary of the old span.
- **`actions.recalculate` does**, without changing a member:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/period-reports/com.example.periodReport=DEC-20-21" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"recalculate": true}}'
```

`200`, the report with its summary summed again.

### Refusals

| Request | Status | `details` |
|---|---|---|
| `DELETE` | `400` | `A period report cannot be deleted.` |
| A `salesSpan` whose end is before its start | `400` | `The end date, if specified, must be greater than the start date.` |
| A `store` that is not found: an identifier no store has, or a key without `org:read` | `400` | `Invalid store — must match exactly one existing store.` |
| A `store` under a key with `org:read` and a node that is not the store's company, or no node | `400` | `Found no matching 'store' using this index. Check identifiers.` |
| A `currencyCode` that is no currency | `400` | `Unknown currency code 'XYZ'.` |

An `end` equal to the `start` is accepted: a report of one day. It reads back one millisecond after the start, `"start": "2026-11-12T00:00:00.000Z", "end": "2026-11-12T00:00:00.001Z"`, and the day is summed whole. Do not compare the `end` that is read with the one that was sent.

The collection has no time-relative lists: `/v1/period-reports/after/{timestamp}` answers `404`.

---

## Sales Statistics

"Sales figures from the read model the sales reports use. The figures lag the receipts by the time the read model takes to load them. Dimension ids are the read model's own: read them with `dimensionValues`. Each method is called with a PUT of its parameters; it answers 409 when the read model has not been built on this server."

`GET /v1/sales-statistics` lists the five methods:

| Method | What it answers |
|---|---|
| [`sales`](#sales) | "The figures grouped by one to three dimensions, as the tables of the sales reports" |
| [`timeSeries`](#timeseries) | "The sales figures by day, week, month or quarter" |
| [`productNodes`](#productnodes) | "The sales figures rolled up the product tree, one level at a time" |
| [`receipts`](#receipts) | "The receipt count and the averages per receipt" |
| [`dimensionValues`](#dimensionvalues) | "The ids and names of a dimension" |

**A method is called with `PUT /v1/sales-statistics/{method}` and a JSON body.** `POST` works too. A `GET` of a method answers `200` `null`, and a `PUT` without a body answers `400` `PUT requests require a request body.` A list of bodies answers a list of answers, in the same order. See [Methods and Actions](methods-and-actions.md).

**Every body has a period**, except that of `dimensionValues`:

| Member | Type | What it is |
|---|---|---|
| `from` | `date-time` | "The start of the period, inclusive" |
| `to` | `date-time` | "The end of the period. Exclusive." |
| `currencyCode` | `currency code?` | "The currency of the sales to count; absent counts every currency" |

**The dimensions** are `store`, `pos`, `region`, `country`, `user`, `vat`, `product`, `hour`, `currency`, `payment_method`, `payment_means`, `discount_name` and `discount_rule`. "The id of a store is `store:` followed by the store's full name, or its name when it has none; hour is the local hour of the POS terminal the sale was made on." That holds for [`receipts`](#receipts); a `sales` read grouped by `hour` answers another hour ([below](#the-hour-of-sales)). The id of a product is its key. `payment_method` and `payment_means` are the payment dimensions, `discount_name` and `discount_rule` the discount dimensions; the others are the sales dimensions. `discount_name` is the name of the discount's reason, for a manual discount and for a rule's discount alike; a discount whose reason has no name (a rule without a reason) reads `Unknown`. `discount_rule` names the rule; a manual discount reads `--` there (`{"id": "", "name": "--"}`).

Figures are decimal strings. Purchase prices and margins are not answered.

**The figures lag the receipts.** A receipt is in the figures some seconds after it is made: an empty answer right after a sale is not the final one. Read again. A receipt imported with `POST /v1/receipts` is in the figures some seconds after the import.

**On a server where the read model has not been built, a well-formed call of any method answers `409`** `Sales statistics are not available: the sales read model has not been built on this server.` A faulty body answers its `400` first. The same `409` answers when the read model exists and cannot be read.

The examples below read one store with three receipts in December: 3 kettles and 3 mugs, 1 800 with VAT.

### Refusals common to the methods

| Request | Status | `details` |
|---|---|---|
| No `from` or no `to` | `400` | `from and to are required.` |
| `to` not later than `from` | `400` | `to must be later than from.` |
| A dimension that does not exist | `400` | `Unknown dimension: colour.` |

---

## `sales`

"Reads the figures grouped by one to three dimensions. Payment and discount dimensions read their own figures and cannot be combined in one read."

`groupBy` is a list of one to three objects, each with a `dimension` and optionally `values`: "The ids to keep; absent or empty keeps every id".

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/sales" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-12-01T00:00:00Z",
    "to": "2027-01-01T00:00:00Z",
    "currencyCode": "SEK",
    "groupBy": [
      {"dimension": "store", "values": ["store:Harbour Street"]},
      {"dimension": "product"}
    ]
  }'
```

`200`:

```json
{
  "@type": "sales statistics rows",
  "rows": [
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Harbour Street", "name": "Harbour Street" },
        "product": { "id": "dfd83217…", "name": "Kettle" }
      },
      "count": "3",
      "originalAmount": "1500",
      "discount": "0",
      "totalAmount": "1500",
      "vatAmount": "300",
      "netPrice": "1200",
      "returnCount": "0",
      "returnAmount": "0"
    },
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Harbour Street", "name": "Harbour Street" },
        "product": { "id": "b1ad0809…", "name": "Mug" }
      },
      "count": "3",
      "originalAmount": "300",
      "discount": "0",
      "totalAmount": "300",
      "vatAmount": "60",
      "netPrice": "240",
      "returnCount": "0",
      "returnAmount": "0"
    }
  ]
}
```

"The figures of each group, as the read model orders them." A period without sales answers `"rows": []`.

| Figure | What it is |
|---|---|
| `dimensions` | "The group: each dimension's id and name, by dimension" |
| `count` | "The units sold, or the payments or discounts in and out" |
| `originalAmount` | "The amount before discounts" |
| `discount` | "The discount given" |
| `totalAmount` | "The amount after discounts, VAT included" |
| `vatAmount` | "The VAT of the amount" |
| `netPrice` | "The amount without VAT" |
| `returnCount`, `returnAmount` | "The units returned", "The amount returned" |
| `countIn`, `countOut` | "The payments or discounts in", "The payments or discounts out" |
| `amountIn`, `amountOut`, `amount` | "The amount in", "The amount out", "The amount in less the amount out" |

"Sales dimensions answer the sales figures, payment and discount dimensions the movement figures": a read grouped by `payment_method` answers `count`, `countIn`, `countOut`, `amountIn`, `amountOut` and `amount` for each row, and none of the sales figures. A payment dimension can be grouped together with `store`, `pos`, `region` and `country`, and with the other payment dimension (`payment_method` and `store`). Together with `user`, `vat`, `product`, `hour` or `currency` the read fails with a server error: do not send it, and do not send it again.

**What a return does to the figures.** The amounts are net of returns: `originalAmount`, `discount`, `totalAmount`, `vatAmount` and `netPrice` hold the sales less the returns. `count` is not: it holds the units sold, and the units returned are in `returnCount` alone. `returnAmount` is the amount returned, above zero, VAT included; it is already taken off `totalAmount`, so do not subtract it again. A till that sold three bottles at 20 and took one back reads, for that product, `"count": "3"`, `"totalAmount": "40"`, `"returnCount": "1"` and `"returnAmount": "20"`. The two receipts of an exchange follow the same rule, each for its product: the line of the Sale receipt adds to `count` and to the amounts, the line of the Return receipt adds to `returnCount` and `returnAmount` and is taken off the amounts.

<a id="the-hour-of-sales"></a>

**The `hour` of `sales` is not the till's local hour, and is not to be relied on.** Where the server's clock is in the till's time zone it reads the UTC hour of the sale; elsewhere it reads another hour. Measured on a server and a till both in Stockholm: a sale made at 00:03 local time, `23:03Z`, reads `"hour": {"id": "23", "name": "23:00"}` in a `sales` read grouped by `hour`, at a store with a `timeZone` and at one without. For sales by local hour use [`receipts`](#receipts) grouped by `hour`: it reads the same receipt in the till's local hour, `"0"`.

| Request | Status | `details` |
|---|---|---|
| No dimension, or more than three | `400` | `Give one to three dimensions.` |
| A payment dimension and a discount dimension | `400` | `Payment and discount dimensions cannot be combined in one read.` |
| A dimension given as a string (`"groupBy": ["store"]`) | `400` | a `failed coercion`: each entry is an object with `dimension` |

---

## `timeSeries`

"Reads the sales figures by day, week, month or quarter."

| Member | Type | What it is |
|---|---|---|
| `bucket` | `day`, `week`, `month` or `quarter` | "The length of a bucket; a bucket starts on its calendar boundary". The boundary is cut in UTC |
| `filters` | list of `{dimension, values}`, optional | "Sales dimensions narrowed to some of their ids" |

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/timeSeries" \
  -H "Content-Type: application/json" \
  -d '{"from": "2026-12-01T00:00:00Z", "to": "2027-01-01T00:00:00Z", "bucket": "day"}'
```

`200`:

```json
{
  "@type": "sales statistics time series rows",
  "rows": [
    { "@type": "sales statistics time series row", "bucketStart": "2026-12-20", "count": "4", "originalAmount": "800", "discount": "0", "totalAmount": "800", "vatAmount": "160", "netPrice": "640", "returnCount": "0", "returnAmount": "0" },
    { "@type": "sales statistics time series row", "bucketStart": "2026-12-21", "count": "2", "originalAmount": "1000", "discount": "0", "totalAmount": "1000", "vatAmount": "200", "netPrice": "800", "returnCount": "0", "returnAmount": "0" }
  ]
}
```

"The buckets that hold sales, in time order": a day without sales has no row. `bucketStart` is "the first day of the bucket, as YYYY-MM-DD". With `"bucket": "month"` and `"filters": [{"dimension": "product", "values": ["b1ad0809…"]}]` the same period answers one row, `"bucketStart": "2026-12-01"`, with the 3 mugs.

**A bucket is a UTC day**, and a week, a month and a quarter are cut at UTC midnight too. A sale made at 01:30 on 6 October in Stockholm, `2026-10-05T23:30:00Z`, is in the bucket `2026-10-05`. For a store east or west of UTC the sales of the hours around local midnight are in the neighbouring bucket.

| Request | Status | `details` |
|---|---|---|
| No `bucket` | `400` | `bucket is one of day, week, month and quarter.` |
| A `bucket` outside the four | `400` | a `failed coercion` |
| A filter on a payment or discount dimension | `400` | `payment_method is not a sales dimension.` |

---

## `productNodes`

"Reads the sales figures of the product nodes under a parent, each with what its descendants sold; with `discount`, the discount figures of one discount."

| Member | Type | What it is |
|---|---|---|
| `parent` | `string?` | "The node whose children to read; absent or null reads the root nodes" |
| `store` | `string?` | "A store id of `dimensionValues` to narrow to" |
| `discount` | `{ruleId, discountName}`, optional | "Reads the discount figures of one discount instead of the sales figures". `ruleId`: "The rule; the empty string selects manual discounts". `discountName`: "The discount reason" |

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/productNodes" \
  -H "Content-Type: application/json" \
  -d '{"from": "2026-12-01T00:00:00Z", "to": "2027-01-01T00:00:00Z"}'
```

`200`, for two products that are in no group:

```json
{
  "@type": "sales statistics product node rows",
  "rows": [
    { "@type": "sales statistics product node row", "nodeId": "dfd83217…", "nodeName": "Kettle", "parentId": null, "nodeType": "product", "depth": 0, "hasChildren": false, "count": "3", "originalAmount": "1500", "discount": "0", "totalAmount": "1500", "vatAmount": "300", "netPrice": "1200", "returnCount": "0", "returnAmount": "0" },
    { "@type": "sales statistics product node row", "nodeId": "b1ad0809…", "nodeName": "Mug", "parentId": null, "nodeType": "product", "depth": 0, "hasChildren": false, "count": "3", "originalAmount": "300", "discount": "0", "totalAmount": "300", "vatAmount": "60", "netPrice": "240", "returnCount": "0", "returnAmount": "0" }
  ]
}
```

"The nodes under the parent, the largest first." Beside the figures of [`sales`](#sales), a row has:

| Member | What it is |
|---|---|
| `nodeId`, `nodeName` | "The node's id", "The node's name" |
| `parentId` | "The parent node's id; null for a root node" |
| `nodeType` | "category, subcategory, product_group or product". In figures summed from receipts a product group reads `group`, at the root and below another group, a product family reads `family`, and a product reads `product`: the description names neither `group` nor `family` |
| `depth` | "The depth in the tree; 0 for a root node" |
| `hasChildren` | "Whether the node has children". Send the `nodeId` of such a row as `parent` to read the level below |

A `parent` without children answers `"rows": []`.

A root node that sold nothing in the period is answered too, with `"0"` for every figure, after the nodes that sold. A node is listed when the read model holds it: one that has sold at some time. A group or category that never sold is not a root. With `store`, the rows are the same nodes with the figures of that store.

With `discount` a row holds the movement figures in place of the sales figures: `count`, `countIn`, `countOut`, `amountIn`, `amountOut` and `amount` beside the node's members, and only the nodes the discount was given on are answered.

---

## `receipts`

"Reads the receipt count and the averages per receipt, grouped or in total."

| Member | Type | What it is |
|---|---|---|
| `groupBy` | `string?` | "store, pos, user or hour: the dimension to group by; absent answers the totals" |
| `store` | `string?` | "A store id of `dimensionValues` to narrow to" |

Without `groupBy` the totals are in the answer itself:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/receipts" \
  -H "Content-Type: application/json" \
  -d '{"from": "2026-12-01T00:00:00Z", "to": "2027-01-01T00:00:00Z"}'
```

`200`:

```json
{
  "@type": "sales statistics receipt rows",
  "receiptCount": "3",
  "averageReceiptAmount": "600",
  "averageLinesPerReceipt": "1.3"
}
```

With `"groupBy": "pos"` there is a row for each group in `rows`, and no totals:

```json
{
  "@type": "sales statistics receipt rows",
  "rows": [
    {
      "@type": "sales statistics receipt row",
      "dimensions": {
        "pos": { "id": "pos:Till 1", "name": "Till 1" },
        "store": { "id": "store:Harbour Street", "name": "Harbour Street" }
      },
      "receiptCount": "3",
      "averageReceiptAmount": "600",
      "averageLinesPerReceipt": "1.3"
    }
  ]
}
```

| Figure | What it is |
|---|---|
| `receiptCount` | "The number of receipts". A return receipt is a receipt and is counted: an exchange, a Return receipt and a Sale receipt of one checkout, counts as two |
| `averageReceiptAmount` | "The average amount of a receipt", VAT included. A return receipt has an amount below zero and lowers the average |
| `averageLinesPerReceipt` | "The average number of lines of a receipt" |

A till whose six receipts, one of them a return of 20, sum to 487.75 reads `"receiptCount": "6"` and `"averageReceiptAmount": "81.29"`.

**The figures are before cash rounding.** `totalAmount` and `averageReceiptAmount` sum each receipt's `totalAmount`, so they differ from what was paid, and from a Z report's `totalSaleAmount` plus `totalReturnAmount`, by the receipts' `roundingAmount`. Two of that till's cash receipts were rounded down by 0.25 each: the customers paid 487.25, and the day's [Z report](pos-audit.md#x-and-z-reports) reads `"totalSaleAmount": "507.25"` and `"totalReturnAmount": "-20"`, 0.50 below the 487.75 of the statistics.

A row grouped by `pos` names the till and its store, as above. A row grouped by `user` or by `hour` holds the `id` alone, without a `name`: `"dimensions": {"user": {"id": "U00001"}}`, and `"dimensions": {"hour": {"id": "9"}}` for the receipts made from 09:00 to 10:00 in the till's local time.

A `groupBy` outside the four answers `400` `groupBy is one of store, pos, user and hour.`

---

## `dimensionValues`

"Reads the ids and names a dimension has in the read model. For product it answers the first 100 products by name; the id of a product is its key, so a product outside the list is named by its key."

The body is `{"dimension": "<name>"}`, without a period:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/dimensionValues" \
  -H "Content-Type: application/json" \
  -d '{"dimension": "store"}'
```

`200`:

```json
{
  "@type": "sales statistics dimension value list",
  "values": [
    { "@type": "sales statistics dimension value", "id": "store:Harbour Street", "name": "Harbour Street" }
  ]
}
```

The ids are what `values` of a `groupBy` or a filter, and `store` of `productNodes` and `receipts`, take. The id of a till is `pos:` followed by its name (`pos:Till 1`), of a user the user's number (`U00001`), of a currency its code, of a payment method the method's name (`Cash`), of an hour its number, `0` to `23`. A dimension without values answers `"values": []`.

An id built from a name is as unique as the name. Two stores with the same name have one id, `store:<name>`, and one row that sums both.

---

## Comparison Report Configurations

`/v1/comparison-report-configurations` holds the setups of the back office's comparison report: "A sales report configuration that compares periods side by side, with optional breakdown by a dimension." It stores a configuration; it computes nothing. The same configurations are also listed under `/v1/sales-report-configurations`. A configuration is addressed by `reportId`.

| Member | Type | What it is |
|---|---|---|
| `comparisonPeriods` | list | "The periods to compare, as `{id, name, startDate, endDate}` with YYYY-MM-DD dates; the first is the baseline for deltas." |
| `comparisonDimension` | `string?` | "The dimension to break the comparison down by; unset compares totals." |
| `comparisonDimensionValues` | list | "The ids of the dimension values included; empty includes all." |
| `comparisonMetrics` | list | "The keys of the metrics shown." |
| `comparisonActiveMetric` | `string?` | "The metric shown in the chart and table." |
| `comparisonChartType` | `string?` | "The totals chart: 'bar' or 'line'." |
| `comparisonChartMode` | `string?` | "'totals' (per dimension value) or 'timeline' (a series per period)." |
| `comparisonTimelineBucket` | `string?` | "The timeline's bucket: 'day', 'week', 'month' or 'quarter'." |
| `comparisonTimelineChartType` | `string?` | "The timeline chart: 'line' or 'bar'." |

A comparison report configuration also has the four members every report configuration has, `periodFrom`, `periodTo`, `periodPreset` and `selectedCurrency`: see [the table below](#free-report-and-sales-summary-report-configurations).

**A plain GET shows `identifiers`, and `periodPreset` when it is set.** Read the other members with `~withAll` or `~just(…)`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/comparison-report-configurations" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"reportId": "December against November"},
    "selectedCurrency": "SEK",
    "comparisonPeriods": [
      {"id": "p1", "name": "December", "startDate": "2026-12-01", "endDate": "2026-12-31"},
      {"id": "p2", "name": "November", "startDate": "2026-11-01", "endDate": "2026-11-30"}
    ],
    "comparisonDimension": "store",
    "comparisonMetrics": ["total_amount", "count"],
    "comparisonActiveMetric": "total_amount",
    "comparisonChartMode": "timeline",
    "comparisonTimelineBucket": "day",
    "comparisonTimelineChartType": "line"
  }]'
```

`200`, the configuration with every member that was sent. A `GET` of the collection then answers:

```json
[
  {
    "@type": "comparison report configuration",
    "identifiers": { "@type": "sales report configuration identifiers", "key": "127c2d4a…", "reportId": "December against November" }
  }
]
```

`comparisonPeriods`, `comparisonDimensionValues` and `comparisonMetrics` are lists: another value answers `400` `comparisonPeriods must be a list.`, and the same for the two others. `DELETE` removes the configuration.

---

## Free Report and Sales Summary Report Configurations

Two more kinds of configuration are stored the same way, each in a collection of its own and both also listed under `/v1/sales-report-configurations`. `/v1/free-report-configurations` holds the setups of the back office's free analysis: "A custom analysis sales report configuration with configurable dimensions and chart settings." `/v1/sales-summary-report-configurations` holds the setups of its sales summary: "A dashboard-style sales report configuration with per-section store filters and chart metric selections." Each stores a configuration and computes nothing, and each is addressed by `reportId`.

Both collections read under `pos:read` and `pos:write` and are written under `pos:write`. Under `retail:read` alone they answer `404`. A `PATCH` under `pos:read` alone answers `200` with the configuration unchanged.

Both kinds have these members:

| Member | Type | What it is |
|---|---|---|
| `identifiers.reportId` | `string` | "The unique ID of the sales report configuration" |
| `periodFrom` | `string?` | "The start of the report period (ISO date string)" |
| `periodTo` | `string?` | "The end of the report period (ISO date string)" |
| `periodPreset` | `string?` | "A preset time period (e.g., 'today', 'yesterday', 'thisWeek', 'thisMonth', 'thisYear')" |
| `selectedCurrency` | currency code | "The default currency for this report" |

A free report configuration has these beside them:

| Member | Type | What it is |
|---|---|---|
| `chartQueryMode` | `string?` | "Query mode: 'table' or 'chart'" |
| `analysisDimensionSlots` | any JSON value | "Dimension slot configuration for the analysis" |
| `analysisTimePeriods` | any JSON value | "Time period configuration for the analysis" |
| `analysisChartType` | `string?` | "The chart type for the analysis (e.g., bar, line, pie)" |
| `analysisChartXAxis` | `string?` | "The X axis dimension for the analysis chart" |
| `analysisChartYAxis` | `string?` | "The Y axis metric for the analysis chart" |
| `analysisChartGroupBy` | `string?` | "The group-by dimension for the analysis chart" |
| `analysisChartSortBy` | `string?` | "The sort-by configuration for the analysis chart" |

A sales summary report configuration has a store filter and a chart metric for each section of the summary:

| Member | Type | What it is |
|---|---|---|
| `productStoreFilter`, `vatStoreFilter`, `userStoreFilter`, `posStoreFilter`, `hourStoreFilter`, `paymentsStoreFilter`, `discountsStoreFilter`, `paymentMeansStoreFilter` | `string?` | "Store filter for the products section", and the same for the VAT, users, POS, hours, payments, discounts and payment means sections |
| `storeChartMetric`, `productChartMetric`, `vatChartMetric`, `userChartMetric`, `posChartMetric`, `hourChartMetric`, `paymentsChartMetric`, `paymentMeansChartMetric`, `discountsChartMetric` | `string?` | "Chart metric selection for the stores section", and the same for the eight other sections |

**A plain GET shows `identifiers`, and `periodPreset` when it is set.** Read the other members with `~withAll` or `~just(…)`.

**The texts are stored as sent.** `periodPreset`, `chartQueryMode` and the chart members take any text; `analysisDimensionSlots` and `analysisTimePeriods` take a list or an object and read back as written. `selectedCurrency` is checked: a text that is no currency code answers `400` `failed coercion`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/free-report-configurations" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"reportId": "Revenue by product"},
    "periodPreset": "thisMonth",
    "selectedCurrency": "SEK",
    "chartQueryMode": "chart",
    "analysisDimensionSlots": [{"dimension": "store"}],
    "analysisTimePeriods": {"bucket": "day"},
    "analysisChartType": "bar",
    "analysisChartXAxis": "product",
    "analysisChartYAxis": "revenue",
    "analysisChartGroupBy": "store",
    "analysisChartSortBy": "revenue:desc"
  }]'
```

`200`, the configuration with every member that was sent. A `GET` of the collection then answers:

```json
[
  {
    "@type": "free report configuration",
    "identifiers": { "@type": "sales report configuration identifiers", "key": "4ba35f03…", "reportId": "Revenue by product" },
    "periodPreset": "thisMonth"
  }
]
```

A sales summary report configuration is made, changed and read in the same way. A space in a `reportId` is written `%20` in the address:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/sales-summary-report-configurations" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"reportId": "December summary"},
    "periodFrom": "2026-12-01",
    "periodTo": "2026-12-31",
    "selectedCurrency": "SEK",
    "storeChartMetric": "revenue",
    "productChartMetric": "quantity"
  }]'

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sales-summary-report-configurations/reportId=December%20summary" \
  -H "Content-Type: application/json" \
  -d '{"periodPreset": "today", "vatChartMetric": "revenue"}'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sales-summary-report-configurations/reportId=December%20summary~just(periodPreset,periodFrom,vatChartMetric)"
```

```json
{ "@type": "sales summary report configuration", "periodPreset": "today", "periodFrom": "2026-12-01", "vatChartMetric": "revenue" }
```

`DELETE` removes a configuration of either kind: it answers `{"deletedCount": 1, "info": "Deleted 1 items"}`, and a `GET` of the configuration then answers `200` `null`.

---

## Pitfalls

- **The methods of the sales statistics are called with `PUT`, not `GET`.** A `GET` of a method answers `200` `null`.
- **An entry of `groupBy` in `sales` is an object** (`{"dimension": "store"}`); `groupBy` in `receipts` is one string.
- **The figures lag the receipts by seconds.** Wait and read again before an empty answer is taken as the answer.
- **A server without the sales read model answers `409`** to every well-formed call. A faulty body answers its `400` first.
- **A period report is not summed again by a write to one member's own address.** Send `actions.recalculate`.
- **A period report cannot be deleted.** Give each a name and an identifier that say what it is for.
- **Dimension ids are the read model's own.** A store is `store:<name>`, not the store's identifier: read the ids with `dimensionValues`.
- **Two stores with the same name are one store in the figures.** The id is built from the name, so their sales are summed in one row, `store:<name>`, and nothing in the answer tells them apart. Give every store of the tenant a name of its own. A till is `pos:<name>` in the same way, by its `posTerminalName`.
- **A comparison report configuration reads as `identifiers`, and `periodPreset` when it is set,** in a plain GET.

---

## Related

- [Sales Figures for a Dashboard](../guide/examples/sales-statistics.md) — a guide: the five methods on one month of two stores, and a period report
- [Receipts Data Guide](receipts.md) — the receipts the figures are summed from
- [POS Audit](pos-audit.md) — X and Z reports, the sums a till makes of its day
- [Cash](cash.md) — cash transfers and cash register reports
- [Methods and Actions](methods-and-actions.md) — how a method is called
- [Credentials → Scope Names](credentials.md#scope-names)
