# Sales Figures for a Dashboard

A reporting integration reads what a chain sold in a month without summing receipts itself. At the end you have the figures per store, per product and per till, a series by day, the rows of the product tree, the receipt counts with their averages, the card takings per store, and a period report that holds one store's sums as a stored object.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Sales Reports](../../reference/sales-reports.md) | [Receipts Data Guide](../../reference/receipts.md) | [Methods and Actions](../../reference/methods-and-actions.md) | [Examples Index](../examples.md)

---

## Before You Start

**The key.** These scopes (see [Credentials → Scope names](../../reference/credentials.md#scope-names)):

| Scope | What it is for here |
|---|---|
| `retail:read` | The sales statistics, steps 1 to 9. Nothing is written: each method is called with a `PUT` of its parameters |
| `retail:write` | The period report of step 10. A dashboard that stores no period report does not need it |
| `org:read` | The store that the period report of step 10 names. The key's node is the company of the store: see [A read scope on the org or geo side resolves, it does not list](../../reference/credentials.md#a-read-scope-on-the-org-or-geo-side-resolves-it-does-not-list) |

`read:api` carries `retail:read` and `org:read`.

**What must exist.** Sales. The figures of this guide come from twelve receipts of two stores of one company, Market Square with two tills and Station Road with one, on three days of November. Four products in two product groups, all at 25 % VAT: a watering can for 250 and a seed packet for 40 in the group Garden, a hammer for 200 and a screwdriver set for 300 in the group Tools.

| Day | Time (UTC) | Till | Sold | With VAT | Paid by |
|---|---|---|---|---|---|
| 12 November | 08:15 | Market Square 1 | 1 watering can, 2 seed packets | 330 | cash |
| | 09:30 | Station Road 1 | 3 seed packets | 120 | cash |
| | 11:40 | Market Square 1 | 1 hammer | 200 | card |
| | 14:05 | Market Square 2 | 1 screwdriver set, 1 hammer | 500 | card |
| 13 November | 08:50 | Market Square 1 | 2 watering cans | 500 | card |
| | 11:10 | Market Square 2 | 1 seed packet | 40 | cash |
| | 12:20 | Station Road 1 | 1 hammer, 1 seed packet | 240 | card |
| | 15:45 | Station Road 1 | 1 screwdriver set | 300 | card |
| 14 November | 09:05 | Market Square 1 | 1 hammer, 1 watering can | 450 | card |
| | 10:10 | Station Road 1 | 1 watering can | 250 | cash |
| | 14:30 | Market Square 2 | 4 seed packets | 160 | cash |
| | 14:55 | Station Road 1 | 2 screwdriver sets | 600 | card |

Twelve receipts, 24 units, 3 690 SEK with VAT. The figures are summed from the receipts. The receipts of this guide were imported with `POST /v1/receipts`: see [Creating (Importing) Receipts](../../reference/receipts.md#creating-importing-receipts).

**The payment methods exist before the import, each with a name.** `payments[].method` names a payment method by its `methodId`. An id that no payment method has is not refused: the import creates a payment method with that id and no name. Create your payment methods first, or check `GET /v1/payment-methods/methodId=<id>`. The receipts of this guide send `"method": "com.heads.card"` and `"method": "com.heads.cash"`: a tenant may have neither. Make the missing one with a `POST /v1/payment-methods` that gives it a name before the first receipt is imported. A method the import made itself has no name, and its payments read `Unknown` in the payment dimensions: see step 6.

**The figures lag the receipts by seconds.** A receipt is in the figures some seconds after it is made. An empty answer right after a sale is not yet the answer: wait and read again.

---

## Step 1: The Five Methods

`GET /v1/sales-statistics` lists what can be asked:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics"
```

Response `200`:

```json
{
  "sales": {
    "type": "sales statistics query",
    "description": "Reads the figures grouped by one to three dimensions. Payment and discount dimensions read their own figures and cannot be combined in one read."
  },
  "timeSeries": {
    "type": "sales statistics time series",
    "description": "Reads the sales figures by day, week, month or quarter."
  },
  "productNodes": {
    "type": "sales statistics product nodes",
    "description": "Reads the sales figures of the product nodes under a parent, each with what its descendants sold; with `discount`, the discount figures of one discount."
  },
  "receipts": {
    "type": "sales statistics receipts",
    "description": "Reads the receipt count and the averages per receipt, grouped or in total."
  },
  "dimensionValues": {
    "type": "sales statistics dimension values",
    "description": "Reads the ids and names a dimension has in the read model. For product it answers the first 100 products by name; the id of a product is its key, so a product outside the list is named by its key."
  }
}
```

Each is called with `PUT /v1/sales-statistics/{method}` and a JSON body. A `GET` of a method answers `200` `null`, and a `PUT` without a body answers `400` `PUT requests require a request body.`

The figures are grouped and narrowed by **dimensions**: `store`, `pos`, `region`, `country`, `user`, `vat`, `product`, `hour`, `currency`, and the payment and discount dimensions `payment_method`, `payment_means`, `discount_name` and `discount_rule`. See [Sales Reports → Sales Statistics](../../reference/sales-reports.md#sales-statistics).

---

## Step 2: The Ids of a Dimension

A dimension's values have ids of their own, and a request names a store, a till or a product by that id. `dimensionValues` answers them. Its body has no period:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/dimensionValues" \
  -H "Content-Type: application/json" \
  -d '{"dimension": "store"}'
```

Response `200`:

```json
{
  "@type": "sales statistics dimension value list",
  "values": [
    { "@type": "sales statistics dimension value", "id": "store:Market Square", "name": "Market Square" },
    { "@type": "sales statistics dimension value", "id": "store:Station Road", "name": "Station Road" }
  ]
}
```

The id of a store is `store:` and its name, not an identifier of the store. Stores that share a name share the id, and their figures are one row. With `{"dimension": "pos"}` the same request answers the tills, `pos:` and the name of the terminal:

```json
{
  "@type": "sales statistics dimension value list",
  "values": [
    { "@type": "sales statistics dimension value", "id": "pos:Market Square 1", "name": "Market Square 1" },
    { "@type": "sales statistics dimension value", "id": "pos:Market Square 2", "name": "Market Square 2" },
    { "@type": "sales statistics dimension value", "id": "pos:Station Road 1", "name": "Station Road 1" }
  ]
}
```

And with `{"dimension": "product"}` the products, each with its key as id:

```json
{
  "@type": "sales statistics dimension value list",
  "values": [
    { "@type": "sales statistics dimension value", "id": "577a2032…", "name": "Hammer" },
    { "@type": "sales statistics dimension value", "id": "d8c557ac…", "name": "Screwdriver set" },
    { "@type": "sales statistics dimension value", "id": "7047e27b…", "name": "Seed packet" },
    { "@type": "sales statistics dimension value", "id": "50da9b04…", "name": "Watering can" }
  ]
}
```

The list of products stops at 100, by name. A product outside it is still named by its key, which `GET /v1/products/{id}` answers in `identifiers.key` to a key that reads products.

---

## Step 3: The Figures per Store

`sales` groups the figures by one to three dimensions. Every body has a period: `from` is included, `to` is not. `currencyCode` keeps the sales of one currency; without it every currency is counted. November by store:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/sales" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-11-01T00:00:00Z",
    "to": "2026-12-01T00:00:00Z",
    "currencyCode": "SEK",
    "groupBy": [{"dimension": "store"}]
  }'
```

Response `200`:

```json
{
  "@type": "sales statistics rows",
  "rows": [
    {
      "@type": "sales statistics row",
      "dimensions": { "store": { "id": "store:Market Square", "name": "Market Square" } },
      "count": "15",
      "originalAmount": "2180",
      "discount": "0",
      "totalAmount": "2180",
      "vatAmount": "436",
      "netPrice": "1744",
      "returnCount": "0",
      "returnAmount": "0"
    },
    {
      "@type": "sales statistics row",
      "dimensions": { "store": { "id": "store:Station Road", "name": "Station Road" } },
      "count": "9",
      "originalAmount": "1510",
      "discount": "0",
      "totalAmount": "1510",
      "vatAmount": "302",
      "netPrice": "1208",
      "returnCount": "0",
      "returnAmount": "0"
    }
  ]
}
```

`count` is the units sold, `totalAmount` the amount after discounts with VAT, `netPrice` the amount without VAT. Every figure is a decimal string. The figures are explained in [Sales Reports → `sales`](../../reference/sales-reports.md#sales).

An entry of `groupBy` is an object. `"groupBy": ["store"]` answers `400`, a `failed coercion` with the `path` `sales/groupBy:0`. A period without sales answers `"rows": []`.

---

## Step 4: Two Dimensions, One Store

A second dimension splits each group, and `values` on a dimension keeps some of its ids. What Market Square sold of each product:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/sales" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-11-01T00:00:00Z",
    "to": "2026-12-01T00:00:00Z",
    "currencyCode": "SEK",
    "groupBy": [
      {"dimension": "store", "values": ["store:Market Square"]},
      {"dimension": "product"}
    ]
  }'
```

Response `200`:

```json
{
  "@type": "sales statistics rows",
  "rows": [
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Market Square", "name": "Market Square" },
        "product": { "id": "50da9b04…", "name": "Watering can" }
      },
      "count": "4",
      "originalAmount": "1000",
      "discount": "0",
      "totalAmount": "1000",
      "vatAmount": "200",
      "netPrice": "800",
      "returnCount": "0",
      "returnAmount": "0"
    },
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Market Square", "name": "Market Square" },
        "product": { "id": "577a2032…", "name": "Hammer" }
      },
      "count": "3",
      "originalAmount": "600",
      "discount": "0",
      "totalAmount": "600",
      "vatAmount": "120",
      "netPrice": "480",
      "returnCount": "0",
      "returnAmount": "0"
    },
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Market Square", "name": "Market Square" },
        "product": { "id": "d8c557ac…", "name": "Screwdriver set" }
      },
      "count": "1",
      "originalAmount": "300",
      "discount": "0",
      "totalAmount": "300",
      "vatAmount": "60",
      "netPrice": "240",
      "returnCount": "0",
      "returnAmount": "0"
    },
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Market Square", "name": "Market Square" },
        "product": { "id": "7047e27b…", "name": "Seed packet" }
      },
      "count": "7",
      "originalAmount": "280",
      "discount": "0",
      "totalAmount": "280",
      "vatAmount": "56",
      "netPrice": "224",
      "returnCount": "0",
      "returnAmount": "0"
    }
  ]
}
```

The four rows sum to the store's row of step 3: 15 units, 2 180.

---

## Step 5: Three Dimensions

Three is the most. Where the seed packets were sold, by store and till, with the product's id from step 2 or step 4 in `values`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/sales" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-11-01T00:00:00Z",
    "to": "2026-12-01T00:00:00Z",
    "currencyCode": "SEK",
    "groupBy": [
      {"dimension": "store"},
      {"dimension": "pos"},
      {"dimension": "product", "values": ["7047e27b…"]}
    ]
  }'
```

Response `200`, each row cut to its group, `count` and `totalAmount`:

```json
{
  "@type": "sales statistics rows",
  "rows": [
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Market Square", "name": "Market Square" },
        "pos": { "id": "pos:Market Square 2", "name": "Market Square 2" },
        "product": { "id": "7047e27b…", "name": "Seed packet" }
      },
      "count": "5",
      "totalAmount": "200"
    },
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Station Road", "name": "Station Road" },
        "pos": { "id": "pos:Station Road 1", "name": "Station Road 1" },
        "product": { "id": "7047e27b…", "name": "Seed packet" }
      },
      "count": "4",
      "totalAmount": "160"
    },
    {
      "@type": "sales statistics row",
      "dimensions": {
        "store": { "id": "store:Market Square", "name": "Market Square" },
        "pos": { "id": "pos:Market Square 1", "name": "Market Square 1" },
        "product": { "id": "7047e27b…", "name": "Seed packet" }
      },
      "count": "2",
      "totalAmount": "80"
    }
  ]
}
```

A fourth dimension, or none, answers `400` `Give one to three dimensions.` A name that is no dimension answers `400` `Unknown dimension: colour.`

---

## Step 6: The Card Takings per Store

A payment dimension reads the payments, not the sales: its rows hold the movement figures `count`, `countIn`, `countOut`, `amountIn`, `amountOut` and `amount`. It can be grouped together with `store`, `pos`, `region` and `country`, and with the other payment dimension; with another sales dimension, such as `product` or `hour`, the read fails with a server error. The id of the card method in these figures is `Card`: read the ids of `payment_method` with `dimensionValues`, as in step 2. What each store took by card:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/sales" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-11-01T00:00:00Z",
    "to": "2026-12-01T00:00:00Z",
    "currencyCode": "SEK",
    "groupBy": [
      {"dimension": "payment_method", "values": ["Card"]},
      {"dimension": "store"}
    ]
  }'
```

Response `200`:

```json
{
  "@type": "sales statistics rows",
  "rows": [
    {
      "@type": "sales statistics row",
      "dimensions": {
        "payment_method": { "id": "Card", "name": "Card" },
        "store": { "id": "store:Market Square", "name": "Market Square" }
      },
      "count": "4",
      "countIn": "4",
      "countOut": "0",
      "amountIn": "1650",
      "amountOut": "0",
      "amount": "1650"
    },
    {
      "@type": "sales statistics row",
      "dimensions": {
        "payment_method": { "id": "Card", "name": "Card" },
        "store": { "id": "store:Station Road", "name": "Station Road" }
      },
      "count": "3",
      "countIn": "3",
      "countOut": "0",
      "amountIn": "1140",
      "amountOut": "0",
      "amount": "1140"
    }
  ]
}
```

`count` is the number of payments: seven card payments for 2 790. `amount` is the amount in less the amount out.

The value `Card` is there only when the payment method `com.heads.card` existed with that name before the receipts were imported. Where the import made the method itself, the method has no name: the filter `"values": ["Card"]` answers `"rows": []`, and without the filter the card payments are the rows of `{"id": "Unknown", "name": "Unknown"}`, with the same figures (`4` / `1650` and `3` / `1140`) when the cash method has a name; where the import made both methods, the card and the cash payments share the `Unknown` rows. Read the values of `payment_method` with `dimensionValues` before you filter on one.

A payment dimension and a discount dimension in one read answer `400` `Payment and discount dimensions cannot be combined in one read.`

---

## Step 7: A Series by Day

`timeSeries` answers the sales figures in buckets of a `day`, a `week`, a `month` or a `quarter`. The chart of the month by day:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/timeSeries" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-11-01T00:00:00Z",
    "to": "2026-12-01T00:00:00Z",
    "currencyCode": "SEK",
    "bucket": "day"
  }'
```

Response `200`:

```json
{
  "@type": "sales statistics time series rows",
  "rows": [
    { "@type": "sales statistics time series row", "bucketStart": "2026-11-12", "count": "9", "originalAmount": "1150", "discount": "0", "totalAmount": "1150", "vatAmount": "230", "netPrice": "920", "returnCount": "0", "returnAmount": "0" },
    { "@type": "sales statistics time series row", "bucketStart": "2026-11-13", "count": "6", "originalAmount": "1080", "discount": "0", "totalAmount": "1080", "vatAmount": "216", "netPrice": "864", "returnCount": "0", "returnAmount": "0" },
    { "@type": "sales statistics time series row", "bucketStart": "2026-11-14", "count": "9", "originalAmount": "1460", "discount": "0", "totalAmount": "1460", "vatAmount": "292", "netPrice": "1168", "returnCount": "0", "returnAmount": "0" }
  ]
}
```

**A day without sales has no row.** The answer holds three rows for a month of thirty days: fill the other days with zeros in the dashboard.

`filters` narrows the series to some ids of sales dimensions. One store by day:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/timeSeries" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-11-01T00:00:00Z",
    "to": "2026-12-01T00:00:00Z",
    "currencyCode": "SEK",
    "bucket": "day",
    "filters": [{"dimension": "store", "values": ["store:Market Square"]}]
  }'
```

Response `200`, each row cut to `bucketStart`, `count` and `totalAmount`:

```json
{
  "@type": "sales statistics time series rows",
  "rows": [
    { "@type": "sales statistics time series row", "bucketStart": "2026-11-12", "count": "6", "totalAmount": "1030" },
    { "@type": "sales statistics time series row", "bucketStart": "2026-11-13", "count": "3", "totalAmount": "540" },
    { "@type": "sales statistics time series row", "bucketStart": "2026-11-14", "count": "6", "totalAmount": "610" }
  ]
}
```

**A day is a UTC day.** A sale made in Stockholm at 00:30 on 13 November, `2026-11-12T23:30:00Z`, is in the row of 12 November. Weeks, months and quarters are cut at UTC midnight too. The `hour` dimension of `sales` is not the till's local hour and is not to be relied on: where the server's clock is in the till's time zone it reads the UTC hour, `23` for this sale, and where the server's clock is in another zone it reads another hour ([Sales Reports](../../reference/sales-reports.md#the-hour-of-sales)). For sales by local hour use `receipts` grouped by `hour` (step 9), which reads `0`.

A bucket starts on its calendar boundary. With `"bucket": "week"` and the filter on `store:Station Road` the month answers one row, `"bucketStart": "2026-11-09"`, the Monday of the week, with the store's 9 units for 1 510.

A body without `bucket` answers `400` `bucket is one of day, week, month and quarter.` A filter on a payment or discount dimension answers `400` `payment_method is not a sales dimension.`

---

## Step 8: The Product Rows

`productNodes` answers the figures up the product tree, one level at a time. Without `parent` it reads the root nodes:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/productNodes" \
  -H "Content-Type: application/json" \
  -d '{"from": "2026-11-01T00:00:00Z", "to": "2026-12-01T00:00:00Z", "currencyCode": "SEK"}'
```

Response `200`:

```json
{
  "@type": "sales statistics product node rows",
  "rows": [
    { "@type": "sales statistics product node row", "nodeId": "a7f42eb2…", "nodeName": "Tools", "parentId": null, "nodeType": "group", "depth": 0, "hasChildren": true, "count": "8", "originalAmount": "2000", "discount": "0", "totalAmount": "2000", "vatAmount": "400", "netPrice": "1600", "returnCount": "0", "returnAmount": "0" },
    { "@type": "sales statistics product node row", "nodeId": "5f4e747c…", "nodeName": "Garden", "parentId": null, "nodeType": "group", "depth": 0, "hasChildren": true, "count": "16", "originalAmount": "1690", "discount": "0", "totalAmount": "1690", "vatAmount": "338", "netPrice": "1352", "returnCount": "0", "returnAmount": "0" }
  ]
}
```

Each group holds what its products sold. A root node that sold nothing in the period is answered too, with `"0"` for every figure.

A row with `"hasChildren": true` opens: send its `nodeId` as `parent`. The products of Garden, narrowed to one store with `store`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/productNodes" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-11-01T00:00:00Z",
    "to": "2026-12-01T00:00:00Z",
    "currencyCode": "SEK",
    "parent": "5f4e747c…",
    "store": "store:Market Square"
  }'
```

Response `200`:

```json
{
  "@type": "sales statistics product node rows",
  "rows": [
    { "@type": "sales statistics product node row", "nodeId": "50da9b04…", "nodeName": "Watering can", "parentId": "5f4e747c…", "nodeType": "product", "depth": 1, "hasChildren": false, "count": "4", "originalAmount": "1000", "discount": "0", "totalAmount": "1000", "vatAmount": "200", "netPrice": "800", "returnCount": "0", "returnAmount": "0" },
    { "@type": "sales statistics product node row", "nodeId": "7047e27b…", "nodeName": "Seed packet", "parentId": "5f4e747c…", "nodeType": "product", "depth": 1, "hasChildren": false, "count": "7", "originalAmount": "280", "discount": "0", "totalAmount": "280", "vatAmount": "56", "netPrice": "224", "returnCount": "0", "returnAmount": "0" }
  ]
}
```

Without `store` the same request answers the two products for both stores: 5 watering cans for 1 250 and 11 seed packets for 440. A `parent` without children, such as a product, answers `"rows": []`.

---

## Step 9: Receipt Counts and Averages

`receipts` counts receipts where the other methods count units. Without `groupBy` the totals are in the answer itself:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/receipts" \
  -H "Content-Type: application/json" \
  -d '{"from": "2026-11-01T00:00:00Z", "to": "2026-12-01T00:00:00Z", "currencyCode": "SEK"}'
```

Response `200`:

```json
{
  "@type": "sales statistics receipt rows",
  "receiptCount": "12",
  "averageReceiptAmount": "307.5",
  "averageLinesPerReceipt": "1.3"
}
```

3 690 over twelve receipts is 307.5, and sixteen lines over twelve receipts read `1.3`.

`groupBy` here is one string, `store`, `pos`, `user` or `hour`, and `store` narrows to one store. The tills of Market Square:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sales-statistics/receipts" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-11-01T00:00:00Z",
    "to": "2026-12-01T00:00:00Z",
    "currencyCode": "SEK",
    "groupBy": "pos",
    "store": "store:Market Square"
  }'
```

Response `200`:

```json
{
  "@type": "sales statistics receipt rows",
  "rows": [
    {
      "@type": "sales statistics receipt row",
      "dimensions": {
        "pos": { "id": "pos:Market Square 1", "name": "Market Square 1" },
        "store": { "id": "store:Market Square", "name": "Market Square" }
      },
      "receiptCount": "4",
      "averageReceiptAmount": "370",
      "averageLinesPerReceipt": "1.5"
    },
    {
      "@type": "sales statistics receipt row",
      "dimensions": {
        "pos": { "id": "pos:Market Square 2", "name": "Market Square 2" },
        "store": { "id": "store:Market Square", "name": "Market Square" }
      },
      "receiptCount": "3",
      "averageReceiptAmount": "233.33",
      "averageLinesPerReceipt": "1.3"
    }
  ]
}
```

With `groupBy` there is a row for each group and no totals. A row of a till also names its store. The rows come in no order to rely on: sort them in the dashboard.

**Several reads go in one request.** A list of bodies answers a list of answers in the same order. The receipts of 12 and of 13 November, `PUT` to `…/receipts` as `[{"from": "2026-11-12T00:00:00Z", "to": "2026-11-13T00:00:00Z"}, {"from": "2026-11-13T00:00:00Z", "to": "2026-11-14T00:00:00Z"}]`, answer `200`:

```json
[
  { "@type": "sales statistics receipt rows", "receiptCount": "4", "averageReceiptAmount": "287.5", "averageLinesPerReceipt": "1.5" },
  { "@type": "sales statistics receipt rows", "receiptCount": "4", "averageReceiptAmount": "270", "averageLinesPerReceipt": "1.3" }
]
```

A `groupBy` outside the four answers `400` `groupBy is one of store, pos, user and hour.`

---

## Step 10: A Period Report for One Store

The statistics are computed when they are asked for. A **period report** is a stored object: the sums of one store's receipts in one currency over a span of days, with a name, an identifier of your own and the figures per user. Make one for a period that someone signs off. This step needs `retail:write`, and `org:read` for the store.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/period-reports" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.periodReport": "MARKET-SQUARE-NOV-12-14"},
    "name": "Market Square, 12 to 14 November",
    "store": {"identifiers": {"com.example.storeId": "MARKET-SQUARE"}},
    "currencyCode": "SEK",
    "salesSpan": {"start": "2026-11-12", "end": "2026-11-14"}
  }]'
```

Response `200`:

```json
[
  {
    "@type": "period report",
    "identifiers": { "@type": "common identifiers", "key": "eab56cf2…", "com.example.periodReport": "MARKET-SQUARE-NOV-12-14" },
    "name": "Market Square, 12 to 14 November",
    "created": "2026-12-22T03:19:57.388Z",
    "store": { "@type": "store", "identifiers": { "@type": "common identifiers", "key": "1123978b…", "com.example.storeId": "MARKET-SQUARE" }, "name": "Market Square" },
    "currencyCode": "SEK",
    "salesSpan": { "@type": "period report sales span", "start": "2026-11-12T00:00:00.000Z", "end": "2026-11-14T00:00:00.000Z" },
    "salesSummary": {
      "@type": "period report sales summary",
      "salesAmount": "1744",
      "returnAmount": "0",
      "salesVat": "436",
      "returnVat": "0",
      "salesUnits": "15",
      "returnUnits": "0",
      "salesReceipts": "7",
      "returnReceipts": "0",
      "walletIssuanceCount": "0",
      "walletIssuanceAmount": "0",
      "userSales": [
        {
          "@type": "period report user sales",
          "salesAmount": "1744",
          "returnAmount": "0",
          "salesVat": "436",
          "returnVat": "0",
          "salesUnits": "15",
          "returnUnits": "0",
          "salesReceipts": "7",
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

Compare with the store's row of step 3. `salesAmount` is without VAT, the row's `netPrice`: 1 744. `salesVat` is its `vatAmount`, `salesUnits` its `count`, and `salesReceipts` the seven receipts of the store. The end day of `salesSpan` is included whole, to the end of that day on the server's clock. The start is an instant: `"2026-11-12"` is `2026-11-12T00:00:00Z`, which in Stockholm is 01:00, so a receipt of the first hour of that local day is left out. Send `"start": "2026-11-12T00:00:00+01:00"` to sum whole local days.

A row of `userSales` names its `user` to a key that reads users; this key does not, so the row holds the figures only.

**Name the store.** A report without a store sums nothing. A body with no `store`, sent by a key bound to no store, makes a report with no `store` member: every figure of its `salesSummary` reads `0` and `userSales` is empty, whatever was sold on those days.

**The summary is a stored sum.** A receipt that arrives later for those days is not in it: the report reads the old figures until `actions.recalculate` is sent:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/period-reports/com.example.periodReport=MARKET-SQUARE-NOV-12-14" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"recalculate": true}}'
```

Response `200`, the report with its summary summed again: here the same figures.

**A period report cannot be deleted.** A `DELETE` answers `400` `A period report cannot be deleted.` Give each a name and an identifier that say what it is for.

---

## What This Leaves on the Tenant

Steps 1 to 9 store nothing. Step 10 does:

| What | How to remove it |
|---|---|
| The period report `MARKET-SQUARE-NOV-12-14` of step 10, with the summary that `actions.recalculate` summed again | Cannot be removed through the API. `DELETE /v1/period-reports/com.example.periodReport=MARKET-SQUARE-NOV-12-14` answers `400` `A period report cannot be deleted.` |

---

## What Can Go Wrong

| Step | Status | `details` or body | Cause |
|---|---|---|---|
| 1 to 10 | `404` | | The key has neither `retail:read` nor `retail:write`: under `pos:read` alone the sales statistics and the period reports are not found |
| 1 to 9 | `409` | `Sales statistics are not available: the sales read model has not been built on this server.` | A server without the sales read model, or one whose read model cannot be read: every well-formed call answers it. A faulty body answers its `400` first |
| 1 to 9 | `200` | `null` | A `GET` of a method. Call it with `PUT` |
| 1 to 9 | `400` | `PUT requests require a request body.` | A `PUT` without a body |
| 3 to 9 | `200` | `"rows": []` | No sales in the period, or the receipts are not in the figures yet: read again after some seconds |
| 3 to 9 | `400` | `from and to are required.` | A body without `from` or `to` (all but `dimensionValues`) |
| 3 to 9 | `400` | `to must be later than from.` | |
| 3 to 6 | `400` | `Give one to three dimensions.` | `sales` without `groupBy`, or with more than three entries |
| 3 to 6 | `400` | a `failed coercion`, `path` `sales/groupBy:0` | An entry of `groupBy` sent as a string. It is an object: `{"dimension": "store"}` |
| 3 to 6 | `400` | `Unknown dimension: colour.` | A name that is no dimension |
| 6 | `400` | `Payment and discount dimensions cannot be combined in one read.` | |
| 7 | `400` | `bucket is one of day, week, month and quarter.` | `timeSeries` without `bucket` |
| 7 | `400` | `payment_method is not a sales dimension.` | A filter of `timeSeries` on a payment or discount dimension |
| 9 | `400` | `groupBy is one of store, pos, user and hour.` | `receipts` grouped by another dimension |
| 10 | `400` | `Found no matching 'period report' using this index. Check identifiers.` | A `POST` of a period report under `retail:read` and not `retail:write` |
| 10 | `400` | `Invalid store — must match exactly one existing store.` | An identifier no store has, or a key that does not read the store: no `org:read`. With `org:read` and a node that is not the store's company (or no node) the answer is `400` `Found no matching 'store' using this index. Check identifiers.` |
| 10 | `400` | `A period report cannot be deleted.` | `DELETE` |

Two more things to know:

- **A store or a till is named by its name in the figures.** `store:Market Square` is the store's name, not its identifier. Read the ids with `dimensionValues` (step 2) and do not build them. Two stores with the same name have one id and one row that sums both: give every store of the tenant a name of its own.
- **A `PATCH` of a period report under `retail:read` answers `200`** with the report unchanged. See [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Related

- [Sales Reports](../../reference/sales-reports.md) — every member of the five methods and of a period report, the figures explained, every refusal
- [Sales Reports → `productNodes`](../../reference/sales-reports.md#productnodes) — the discount figures of one discount
- [Sales Reports → Comparison Report Configurations](../../reference/sales-reports.md#comparison-report-configurations) — the stored setups of the back office's comparison report
- [Receipts Data Guide](../../reference/receipts.md) — the receipts the figures are summed from, line by line
- [The Audit File of a Till](pos-audit-reports.md) — the journal of a till and its X reports
- [POS Audit → X and Z Reports](../../reference/pos-audit.md#x-and-z-reports) — the sums a till makes of its day
- [Methods and Actions](../../reference/methods-and-actions.md) — how a method is called
- [Credentials → Scope names](../../reference/credentials.md#scope-names)
