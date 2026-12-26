# Run a Campaign

A campaign pushed from a merchandising system, from its first request to its end. At the end the campaign has its store, its sales window and its products; a person in charge; two prices that are valid while the window is and follow it when it moves; and you have read which price each sale took and which orders fell in the campaign.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Periods, Seasons and Campaigns](../../reference/resource-patterns.md#periods-seasons-and-campaigns) | [Working with Prices](../../reference/working-with/prices.md) | [Pricing examples](pricing.md) | [Examples Index](../examples.md)

---

## Before You Start

**The key.** Every request on this page was sent with one key that holds these scopes (see [API-Key Credentials](../../reference/credentials.md#api-key-credentials)):

| Scope | What it is for here |
|---|---|
| `periods:write` | The campaign, its window, its products and its lists (steps 1 to 8). It also shows an order's periods (step 6) |
| `prices:write` | The prices in the campaign's `salesPrices` (steps 3, 4 and 7). Without it a write of that list answers `200` and stores nothing |
| `users:read` | The people in `responsibles` (step 2). The period scopes do not reach the agents: without a scope that does, a write of the list answers `200` and stores nothing, and a read answers `[]` |
| `products:read` | The products that the campaign, the prices and the order lines name |
| `orders.sales:write` | The sales of steps 4, 7 and 8. An integration that only reads the orders of a campaign takes `orders.sales:read` |
| `geo:read` | The currency that a price and a sale name |
| a scope that reaches the store (here `customers:read`) | The store in a price's `sellers`, the customer of a sale |

A list that points into another area needs that area's scope as well, and a request without it is not refused: it answers `200`. Read back after the first write of each list under a new key.

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| The store | `com.example.storeId=CITY`, City store | An address with its `countryCode` (`SE` here), for the VAT rate of a sale |
| Two products | `com.example.sku=BOOT`, `GLOVE` | A VAT class, here `com.heads.cid=vat-class-standard`: 25 % (see [VAT](../../reference/working-with/vat.md)) |
| Their ordinary prices | `com.example.priceId=BOOT-STD`, 999 SEK, and `GLOVE-STD`, 399 SEK | Both name the store in `sellers`, without VAT (`includesTax` `false`) and without a validity period |
| The person in charge | `com.example.personId=ANNA`, Anna Berg | A user: see [Provisioning Users](../provisioning-users.md) |
| A customer | `com.example.customerId=CUST-001` | Nothing more |

The requests were sent on 22 December 2026, a day inside the campaign's window.

---

## Step 1: Create the Campaign

Create the campaign at `/v1/campaigns` with the store it belongs to (`node`), its sales window and its products. Do not create it at `/v1/periods`: a `POST` there stores neither `node` nor the bounds of a window.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/campaigns" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.periodId": "WINTER"},
    "name": "Winter sale",
    "node": {"identifiers": {"com.example.storeId": "CITY"}},
    "salesWindow": {"start": "2026-12-15T00:00:00Z", "end": "2027-01-15T00:00:00Z"},
    "products": [
      {"identifiers": {"com.example.sku": "BOOT"}},
      {"identifiers": {"com.example.sku": "GLOVE"}}
    ]
  }]'
```

Response `200`. The campaign has both of its windows; the purchase window, which the request did not send, has no bounds:

```json
[{
  "@type": "campaign",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.periodId": "WINTER"},
  "name": "Winter sale",
  "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "CITY"}, "name": "City store"},
  "purchaseWindow": {"@type": "period purchase window", "identifiers": {"@type": "common identifiers", "key": "<key>"}},
  "salesWindow": {"@type": "period sales window", "identifiers": {"@type": "common identifiers", "key": "<key>"}, "start": "2026-12-15T00:00:00.000Z", "end": "2027-01-15T00:00:00.000Z"},
  "products": [
    {"@type": "product", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.sku": "BOOT"}, "name": "Winter boot", "gtin": [], "status": "Active"},
    {"@type": "product", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.sku": "GLOVE"}, "name": "Leather glove", "gtin": [], "status": "Active"}
  ]
}]
```

A plain `GET` of the campaign holds `identifiers`, `name`, `node` and the two windows. The lists are read with `~with(…)` or at their own address:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/campaigns/com.example.periodId=WINTER/products~just(identifiers,name)"
```

Response `200`:

```json
[
  {"@type": "product", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.sku": "BOOT"}, "name": "Winter boot"},
  {"@type": "product", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.sku": "GLOVE"}, "name": "Leather glove"}
]
```

The `node` and the `products` matter beyond the campaign itself: they decide which orders fall in it ([step 6](#step-6-the-orders-that-fell-in-the-campaign)).

---

## Step 2: Name the People in Charge

`responsibles` is a list of references to agents. Write it with a `PATCH` of the campaign:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/campaigns/com.example.periodId=WINTER" \
  -H "Content-Type: application/json" \
  -d '{"responsibles": [{"identifiers": {"com.example.personId": "ANNA"}}]}'
```

Response `200`, the campaign with the list. Read it back at its own address:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/campaigns/com.example.periodId=WINTER/responsibles"
```

Response `200`:

```json
[{
  "@type": "person",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.personId": "ANNA"},
  "fullName": "Anna Berg",
  "givenName": "Anna",
  "familyName": "Berg"
}]
```

Each responsible must be an agent that holds a user. The same `PATCH` naming the customer of this guide, a person without a user, is refused with `400` and the list stays as it was:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "A responsible of a period must be an agent that holds a user."
}
```

A `PATCH` adds to the list; `{"responsibles": {"remove": [{"identifiers": {…}}]}}` takes one out. See [A period's responsibles](../../reference/resource-patterns.md#a-periods-responsibles).

---

## Step 3: Post the Campaign's Prices

A price posted to the campaign's `salesPrices` is made and bound to the campaign in one request. Send it without `from` and `to`: a price in this list has no validity period of its own.

Two prices go in: the boot at 799 for the store, and the glove at 299 as the merchandising system sent it, without `sellers`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/campaigns/com.example.periodId=WINTER/salesPrices" \
  -H "Content-Type: application/json" \
  -d '[
    {
      "identifiers": {"com.example.priceId": "BOOT-WINTER"},
      "products": [{"identifiers": {"com.example.sku": "BOOT"}}],
      "sellers": [{"identifiers": {"com.example.storeId": "CITY"}}],
      "amount": "799",
      "currency": {"identifiers": {"currencyCode": "SEK"}}
    },
    {
      "identifiers": {"com.example.priceId": "GLOVE-WINTER"},
      "products": [{"identifiers": {"com.example.sku": "GLOVE"}}],
      "amount": "299",
      "currency": {"identifiers": {"currencyCode": "SEK"}}
    }
  ]'
```

Response `200`. Each price reads the window's `start` and `end` as its `from` and `to`:

```json
[
  {
    "@type": "price",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "BOOT-WINTER"},
    "sellers": [{"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "CITY"}, "name": "City store"}],
    "buyers": [],
    "amount": "799",
    "includesTax": false,
    "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}},
    "from": "2026-12-15T00:00:00.000Z",
    "to": "2027-01-15T00:00:00.000Z"
  },
  {
    "@type": "price",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "GLOVE-WINTER"},
    "sellers": [],
    "buyers": [],
    "amount": "299",
    "includesTax": false,
    "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}},
    "from": "2026-12-15T00:00:00.000Z",
    "to": "2027-01-15T00:00:00.000Z"
  }
]
```

**Look at the answer.** Under a key without `prices:write` the request answers `200` with no price in it and stores nothing. The key must also reach what the price names. A product, a seller or a currency it does not reach is dropped with `200`: the price is then stored for no product and no seller, in USD, the currency of a price that names none. Read `sellers`, `currency` and `~with(products)` of each price back after the first write under a new key: `products` is not in a plain read of a price.

A bound price reads its campaign in `period`, and the prices of one campaign are found through it:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=BOOT-WINTER/period"
```

Response `200`, the campaign as a plain read gives it:

```json
{
  "@type": "campaign",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.periodId": "WINTER"},
  "name": "Winter sale",
  "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "CITY"}, "name": "City store"},
  "purchaseWindow": {"@type": "period purchase window", "identifiers": {"@type": "common identifiers", "key": "<key>"}},
  "salesWindow": {"@type": "period sales window", "identifiers": {"@type": "common identifiers", "key": "<key>"}, "start": "2026-12-15T00:00:00.000Z", "end": "2027-01-15T00:00:00.000Z"}
}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices~where(period/identifiers/com.example.periodId=WINTER)~just(identifiers,amount,from,to)"
```

Response `200`:

```json
[
  {"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "BOOT-WINTER"}, "amount": "799", "from": "2026-12-15T00:00:00.000Z", "to": "2027-01-15T00:00:00.000Z"},
  {"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "GLOVE-WINTER"}, "amount": "299", "from": "2026-12-15T00:00:00.000Z", "to": "2027-01-15T00:00:00.000Z"}
]
```

A price that exists already is bound by reference instead (`PATCH` of the campaign with `{"salesPrices": [{"identifiers": {…}}]}`); it loses its own `from` and `to`. `purchasePrices` is read-only. Both are in [A period's prices](../../reference/resource-patterns.md#a-periods-prices).

---

## Step 4: Make Sure the Campaign's Price Wins

A campaign's price has no rank of its own. A sale takes the **most specific** eligible price, not the lowest: a fixed price before an open one, then the nearest product node, the nearest seller, the nearest buyer; the amount decides only between prices that are equal on all four (see [Selection outcome](../../reference/working-with/prices.md#selection-outcome)). So a campaign price is taken over the ordinary price only when it is more specific, or equally specific and lower.

Make one sale to see it. The order names the store as `supplier` and sole seller, and carries no amounts: each line takes its price. **Send `currency`**: an order without it is refused with `400` `Missing or invalid member 'currency' of the input object. Expected object of type currency` and is not created.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.orderId": "SALE-1"},
    "supplier": {"identifiers": {"com.example.storeId": "CITY"}},
    "sellers": [{"identifiers": {"com.example.storeId": "CITY"}}],
    "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {"identifiers": {"com.example.itemId": "SALE-1-1"}, "product": {"identifiers": {"com.example.sku": "BOOT"}}, "quantity": "1"},
      {"identifiers": {"com.example.itemId": "SALE-1-2"}, "product": {"identifiers": {"com.example.sku": "GLOVE"}}, "quantity": "1"}
    ]
  }]'
```

Response `200`, the order in status `["New"]`. Read the price each row took:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=SALE-1/items~just(identifiers,unitAmountExclVat,unitAmountInclVat)"
```

Response `200`:

```json
[
  {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "SALE-1-1"}, "unitAmountExclVat": "799", "unitAmountInclVat": "998.75"},
  {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "SALE-1-2"}, "unitAmountExclVat": "399", "unitAmountInclVat": "498.75"}
]
```

| Product | Ordinary price | Campaign price | Taken | Why |
|---|---|---|---|---|
| `BOOT` | 999, `sellers` the store | 799, `sellers` the store | 799 | The two tie on all four criteria, so the lower amount decides |
| `GLOVE` | 399, `sellers` the store | 299, no `sellers` | 399 | The ordinary price names the store and is nearer on the seller. The lower amount does not count |

The glove's campaign price loses although it is lower. Give it the same `sellers` as the ordinary price it has to beat:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=GLOVE-WINTER" \
  -H "Content-Type: application/json" \
  -d '{"sellers": [{"identifiers": {"com.example.storeId": "CITY"}}]}'
```

Response `200`, the price with the store in `sellers` and the window's `from` and `to` unchanged. A second sale, `SALE-2`, with the same two lines reads:

```json
[
  {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "SALE-2-1"}, "unitAmountExclVat": "799", "unitAmountInclVat": "998.75"},
  {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "SALE-2-2"}, "unitAmountExclVat": "299", "unitAmountInclVat": "373.75"}
]
```

The rule for your integration: post each campaign price with the `sellers`, the `buyers` and the product node of the ordinary price it replaces. `SALE-1` keeps the 399 it took: a change of a price does not reprice an order that exists.

---

## Step 5: Move the Window

The campaign is extended to the end of January. Send both bounds of the window in one `PATCH` (a single bound can invert the window: [gotcha 27](../../reference/common-gotchas.md#27-patching-one-validity-window-bound-can-invert-the-window)):

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/campaigns/com.example.periodId=WINTER" \
  -H "Content-Type: application/json" \
  -d '{"salesWindow": {"start": "2026-12-15T00:00:00Z", "end": "2027-01-31T00:00:00Z"}}'
```

Response `200`, the campaign with `"end": "2027-01-31T00:00:00.000Z"` in its `salesWindow`. The prices were not written, and they follow:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices~where(period/identifiers/com.example.periodId=WINTER)~just(identifiers,amount,from,to)"
```

Response `200`:

```json
[
  {"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "BOOT-WINTER"}, "amount": "799", "from": "2026-12-15T00:00:00.000Z", "to": "2027-01-31T00:00:00.000Z"},
  {"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "GLOVE-WINTER"}, "amount": "299", "from": "2026-12-15T00:00:00.000Z", "to": "2027-01-31T00:00:00.000Z"}
]
```

A window whose `end` is before its `start` is refused with `400` and nothing moves:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "The end date, if specified, must be greater than the start date."
}
```

---

## Step 6: The Orders That Fell in the Campaign

An order and each of its rows read the periods they fall in, in `supplierPeriods`. A row falls in the campaign when the campaign lists the row's product in `products`, or a product group the product is in, belongs to the seller or to an organization above it (its `node`: a campaign of a company holds for the company's stores), and its sales window covers the time of the order. This is decided when the row is made, against the windows as they were then; moving a window later changes no order. Neither member is in a plain read:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=SALE-2~just(supplierPeriods,customerPeriods)"
```

Response `200`:

```json
{
  "@type": "trade order",
  "supplierPeriods": [{
    "@type": "campaign",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.periodId": "WINTER"},
    "name": "Winter sale",
    "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "CITY"}, "name": "City store"},
    "purchaseWindow": {"@type": "period purchase window", "identifiers": {"@type": "common identifiers", "key": "<key>"}},
    "salesWindow": {"@type": "period sales window", "identifiers": {"@type": "common identifiers", "key": "<key>"}, "start": "2026-12-15T00:00:00.000Z", "end": "2027-01-31T00:00:00.000Z"}
  }],
  "customerPeriods": []
}
```

`customerPeriods` is the buyer's side: the periods of the buyer whose purchase window covers the order. It is empty for a sale to a customer. The rows read the same campaign each (`…/items~just(identifiers,supplierPeriods)`).

The orders of the campaign, oldest first:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(supplierPeriods/com.example.periodId=WINTER)~orderBy(timestamp)~just(identifiers,timestamp,totalAmount)"
```

Response `200`:

```json
[
  {"@type": "trade order", "identifiers": {"@type": "trade order identifiers", "key": "<key>", "com.example.orderId": "SALE-1"}, "timestamp": "<time>", "totalAmount": "1497.5"},
  {"@type": "trade order", "identifiers": {"@type": "trade order identifiers", "key": "<key>", "com.example.orderId": "SALE-2"}, "timestamp": "<time>", "totalAmount": "1372.5"}
]
```

Falling in the campaign and taking its price are two things. `SALE-1` is in the list with its glove at the ordinary 399: the row's product is in the campaign's `products` and the order was made in the window, whichever price the row took.

Seeing the periods takes `periods:read` beside the order's scope. Under `orders.sales:read` alone both lists read `[]`, and the filter finds nothing. See [The periods of an order](../../reference/resource-patterns.md#the-periods-of-an-order).

---

## Step 7: Take a Price Out

The glove leaves the campaign's prices before the campaign ends. Remove its price from `salesPrices`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/campaigns/com.example.periodId=WINTER" \
  -H "Content-Type: application/json" \
  -d '{"salesPrices": {"remove": [{"identifiers": {"com.example.priceId": "GLOVE-WINTER"}}]}}'
```

Response `200`, the campaign with the one price that is left in `salesPrices`. The price that left the list is removed altogether:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=GLOVE-WINTER"
```

Response `200`:

```json
null
```

**Keep the amount in your own system if you need it later.** A price that is bound to a campaign is removed, not ended, when it leaves `salesPrices`; a `DELETE` of it at `/v1/prices/{id}` removes it too, and so does a `PUT` of `…/salesPrices` that leaves it out. The history of a price's changes is not read through the API.

A third sale, `SALE-3`, takes 799 for the boot and the ordinary 399 for the glove:

```json
[
  {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "SALE-3-1"}, "unitAmountExclVat": "799", "unitAmountInclVat": "998.75"},
  {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "SALE-3-2"}, "unitAmountExclVat": "399", "unitAmountInclVat": "498.75"}
]
```

The glove is still in the campaign's `products`, so `SALE-3` and both of its rows read the campaign in `supplierPeriods`.

---

## Step 8: End the Campaign

A campaign ends when its sales window does: nothing has to be sent on the day. To end it early, move the end of the window to a time that has passed:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/campaigns/com.example.periodId=WINTER" \
  -H "Content-Type: application/json" \
  -d '{"salesWindow": {"start": "2026-12-15T00:00:00Z", "end": "2026-12-22T03:00:00Z"}}'
```

Response `200`. The campaign's price follows, and a price whose `to` has passed is not eligible:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=BOOT-WINTER~just(amount,from,to)"
```

Response `200`:

```json
{"@type": "price", "amount": "799", "from": "2026-12-15T00:00:00.000Z", "to": "2026-12-22T03:00:00.000Z"}
```

A fourth sale, `SALE-4`, takes the ordinary prices:

```json
[
  {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "SALE-4-1"}, "unitAmountExclVat": "999", "unitAmountInclVat": "1248.75"},
  {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "SALE-4-2"}, "unitAmountExclVat": "399", "unitAmountInclVat": "498.75"}
]
```

and falls in no campaign:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=SALE-4~just(supplierPeriods,customerPeriods)"
```

Response `200`:

```json
{"@type": "trade order", "supplierPeriods": [], "customerPeriods": []}
```

The three sales made while the window was open still read the campaign: whether a row falls in a campaign is decided when the row is made, against the windows as they were then, and moving a window later changes no order. The request of step 6 answers `SALE-1`, `SALE-2` and `SALE-3` after the window was closed. The new end is before the time of all three.

The campaign itself stays. A period cannot be deleted: `DELETE /v1/campaigns/com.example.periodId=WINTER` answers `200` and removes nothing:

```json
{"deletedCount": 0, "info": "Nothing happened"}
```

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The campaign `WINTER`, with its `products` and its sales window, ended | Cannot be removed through the API: the `DELETE` of step 8 |
| Anna Berg in the campaign's `responsibles` | `PATCH /v1/campaigns/com.example.periodId=WINTER` with `{"responsibles": {"remove": [{"identifiers": {"com.example.personId": "ANNA"}}]}}` (step 2) |
| The price `BOOT-WINTER` | `DELETE /v1/prices/com.example.priceId=BOOT-WINTER`, or the `PATCH` of step 7 with its identifier. A price that is bound to a campaign is removed, not ended (step 7) |
| The price `GLOVE-WINTER` | Step 7 removed it |
| The orders `SALE-1` to `SALE-4` | Cannot be removed through the API. An order is not deletable, and on an order that reads `["New"]` every cancel action answers `400`: see [What the Cancel Actions Answer](../../reference/working-with/orders.md#what-the-cancel-actions-answer) |
| The campaign in `supplierPeriods` of `SALE-1`, `SALE-2` and `SALE-3` | Cannot be removed through the API: moving a window later changes no order (step 6) |

---

## What Can Go Wrong

| Step | Status | Message | Cause |
|---|---|---|---|
| 1 | `200` | (none) | The campaign was posted to `/v1/periods`: it is stored without `node` and without the bounds of its windows. Post to `/v1/campaigns` |
| 2 | `400` | `A responsible of a period must be an agent that holds a user.` | `responsibles` names an agent without a user: a customer, a store |
| 2 | `200` | (none) | `responsibles` written by a key that does not reach the agents is not stored, and reads `[]` under such a key. Add `users:read` |
| 3 | `200` | (none) | `salesPrices` written without `prices:write` beside `periods:write`: no price is made. Under `periods:read` without `prices:read` the list reads `[]` |
| 3 | `200` | (none) | A price in `salesPrices` names a product, a seller or a currency that the key does not reach: the price is stored for no product and no seller, in USD, the currency of a price that names none. Give the key the scopes that reach them and read `sellers`, `currency` and `~with(products)` back |
| 3 | `400` | `The purchase prices of a period are read-only.` | A write to `purchasePrices` |
| 4 | `400` | `Missing or invalid member 'currency' of the input object. Expected object of type currency` | A new order without `currency` |
| 4 | `200` | (none) | The sale takes the ordinary price: the campaign price is less specific than it (no `sellers`, no `buyers`, or a node above the product), or the window does not cover the time of the sale |
| 5, 8 | `400` | `The end date, if specified, must be greater than the start date.` | A window whose `end` is before its `start` |
| 6 | `200` | (none) | `supplierPeriods` reads `[]`: the key holds no `periods` scope, the order was made outside the window, neither the row's product nor a group above it is in the campaign's `products`, or the campaign's `node` is neither the seller nor an organization above it |
| 7 | `200` | `null` | A read of a price that left `salesPrices` or was deleted: a bound price is removed, not ended |

A write under a read scope answers `200` and stores nothing, on campaigns and on prices alike: see [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Related

- [Resource Patterns → Periods, Seasons and Campaigns](../../reference/resource-patterns.md#periods-seasons-and-campaigns) — the members of a period, [its prices](../../reference/resource-patterns.md#a-periods-prices), [its responsibles](../../reference/resource-patterns.md#a-periods-responsibles) and [the periods of an order](../../reference/resource-patterns.md#the-periods-of-an-order)
- [Resource Patterns → Validity Windows](../../reference/resource-patterns.md#validity-windows) — how a window is written and merged
- [Working with Prices → Price Selection Logic](../../reference/working-with/prices.md#price-selection-logic) — the eligibility checks and the four criteria
- [Working with Prices → The Period of a Price](../../reference/working-with/prices.md#the-period-of-a-price) and [Ending and Deleting a Price](../../reference/working-with/prices.md#ending-and-deleting-a-price)
- [Pricing examples → Which Price Applies](pricing.md#which-price-applies)
- [Working with Orders](../../reference/working-with/orders.md) — the order of a sale in full
- [Credentials → Scopes](../../reference/credentials.md#scope-names)
