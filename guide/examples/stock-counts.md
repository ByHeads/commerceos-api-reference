# A Stock Count from Queue to Approval

One stock count at one store, taken from a product that someone queued for counting to the stock count record that books the difference. At the end the count is `Approved`: one line was counted twice and booked a shortage, one line that nobody counted was left out with its stock untouched, one was settled as nothing, and the queue entry that started it reads `Counted`.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Stock & Inventory Guide, Part 4](stock-inventory-guide.md#part-4-stock-counts--physical-inventory) | [The Count Queue](stock-inventory-guide.md#the-count-queue) | [Working with Stock](../../reference/working-with/stock.md#stock-counts) | [Examples Index](../examples.md)

---

## Before You Start

**The key.** A counting app needs these scopes (see [Credentials → Scopes](../../reference/credentials.md#scope-names)):

| Scope | What it is for here |
|---|---|
| `stock:write` | The queue, the count, its lines, the observations and every action (steps 2 to 10). It reads them too; a key that only follows a count takes `stock:read` |
| `org:read` | The store that the count and the queue entry name as `owner` |
| `products:read` | The products on the lines |
| `geo:read` | The stock places on the lines |
| `products:write` | The tolerance on the product group (step 1). A key that only counts does not need it |

Bind the key to the store or to its company (`node`): `org:read` reaches the stores of the key's own organization only, and a key bound to none answers `400` `Invalid owner match. Must match exactly one existing owner.` for the `owner` of the count.

Under `stock:read` alone a `POST` that creates (a queue entry, a count, an observation) answers `400`, and an action changes nothing: written in a `PATCH` it answers `200` with the count as it was, posted to its own address it answers `204` with no body for `complete` and `cancel`, and `200` `null` for `addProducts`: see [What Can Go Wrong](#what-can-go-wrong).

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| The store | `com.example.storeId=DOWNTOWN`, Downtown Store | A logical stock. A new store has none; its first stock count or stock adjustment makes one, named `Main`, which is its default, and the count uses it. A stock of your own is made with `POST /v1/stores/{id}/stocks`. See [Logical Stocks and the Default Stock](../../reference/working-with/stock.md#logical-stocks-and-the-default-stock) |
| Three stock places | `com.example.stockPlaceId=DOWNTOWN`, the store's root place, with `BACKROOM` and `SHOPFLOOR` below it | The root place has the store as `owner`. See [Creating Stock Places](stock-inventory-guide.md#22-creating-stock-places-physical-locations) |
| A product group | `com.example.groupId=APPAREL` | Nothing more |
| Five products | `com.example.sku=TSHIRT-RED-M`, `TSHIRT-BLUE-L`, `JEANS-BLACK-32`, `CAP-GREY`, `SCARF-BLUE` | `parentGroup` is the group, and each is in the store's assortment: adding lines by a scope (step 4) draws from it. See [Putting Products into Assortments](../../reference/working-with/assortments.md#putting-products-into-assortments) |
| Stock | 12 red and 7 blue T-shirts in the backroom, 4 jeans and 6 caps on the shop floor, no scarves | Brought in with a stock adjustment: see [Stock Adjustments](stock-inventory-guide.md#part-3-stock-adjustments--changing-inventory-levels) |

---

## Step 1: Say How Far a Line May Be Off

A tolerance decides whether a count can be approved as it is or needs a second approval (step 10). It is set on a product group, a product family or a product, and a product reads the value of the nearest node above it that has one. Here every product of the group may be 10 % short or 10 % over:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=APPAREL" \
  -H "Content-Type: application/json" \
  -d '{
    "stockCountShortageTolerancePercentage": "10",
    "stockCountOverageTolerancePercentage": "10"
  }'
```

Response `200`:

```json
{
  "@type": "product group",
  "identifiers": { "key": "<key>", "com.example.groupId": "APPAREL" },
  "name": "Apparel",
  "stockCountShortageTolerancePercentage": "10",
  "stockCountOverageTolerancePercentage": "10"
}
```

A product of the group reads the same two values:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M~just(stockCountShortageTolerancePercentage,stockCountOverageTolerancePercentage)"
```

```json
{ "@type": "product", "stockCountShortageTolerancePercentage": "10", "stockCountOverageTolerancePercentage": "10" }
```

The eight tolerance members, as a percentage, a quantity and a value, are in [Stock count tolerances](../../reference/working-with/products.md#stock-count-tolerances). With none set, no line is ever outside tolerance and step 10 is one action.

---

## Step 2: The Count Queue

The queue holds products that are to be counted later. Someone on the shop floor sees a thin shelf and queues the jeans there:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.requestId": "JEANS-SHELF" },
    "owner": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
    "product": { "identifiers": { "com.example.sku": "JEANS-BLACK-32" } },
    "place": { "identifiers": { "com.example.stockPlaceId": "SHOPFLOOR" } },
    "notes": "Shelf looks empty"
  }]'
```

Response `200`. The entry is `Queued`. The answer is cut here: it also holds `createdBy` (the person of the key's user) and `"actions": {"@type": "stock count request actions"}`, its `place` holds `parent`, and each `identifiers` object starts with its `"@type"` (`common identifiers`, `place identifiers` on a stock place), as in every answer printed on this page:

```json
[
  {
    "@type": "stock count request",
    "identifiers": { "key": "<key>", "com.example.requestId": "JEANS-SHELF" },
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "DOWNTOWN" }, "name": "Downtown Store" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "JEANS-BLACK-32" }, "name": "Jeans Black 32" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "SHOPFLOOR" }, "name": "Shop Floor" },
    "notes": "Shelf looks empty",
    "status": ["Queued"],
    "timestamp": "2026-12-21T08:02:48.495Z"
  }
]
```

Whoever plans the counting reads what waits at the store:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests~where(status=Queued,owner/identifiers/com.example.storeId=DOWNTOWN)~just(identifiers,product,place,notes,status)"
```

Response `200`, the one entry, with the same `product`, `place`, `notes` and `status` as above.

A second `POST` for the same product and place answers the open entry and makes no other. If it carries another identifier of yours, the entry takes that identifier in place of the first: the first then reads `null`. Send the same identifier, or none, when you queue a product that may be queued already. A `place` that is not one of the owner's stock places answers `400` `The place of a stock count request must be one of its owner's stock places.` The members of an entry are in [The Count Queue](stock-inventory-guide.md#the-count-queue).

---

## Step 3: Create the Count

The count is made with its first line. Name the owner: a count without `owner` belongs to the organization the key is bound to, not to a store of it.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-counts" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.countId": "DOWNTOWN-W51" },
    "owner": { "identifiers": { "com.example.storeId": "DOWNTOWN" } },
    "description": "Week 51 count",
    "items": [
      {
        "identifiers": { "com.example.lineId": "W51-TSHIRT-RED" },
        "product": { "identifiers": { "com.example.sku": "TSHIRT-RED-M" } },
        "place": { "identifiers": { "com.example.stockPlaceId": "BACKROOM" } }
      }
    ]
  }]'
```

Response `200`. The count is `New`, and the line reads what the stock holds at the place as `expectedQuantity`:

```json
[
  {
    "@type": "stock count",
    "identifiers": { "key": "<key>", "com.example.countId": "DOWNTOWN-W51" },
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "DOWNTOWN" }, "name": "Downtown Store" },
    "status": ["New"],
    "items": [
      {
        "@type": "stock count item",
        "identifiers": { "key": "<key>", "com.example.lineId": "W51-TSHIRT-RED" },
        "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-RED-M" }, "name": "T-Shirt Red M" },
        "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "BACKROOM" }, "name": "Backroom" },
        "counted": false,
        "settled": false,
        "excluded": false,
        "expectedQuantity": "12",
        "countedQuantity": "0",
        "overageQuantity": "0",
        "shortageQuantity": "12"
      }
    ],
    "description": "Week 51 count"
  }
]
```

Name the place of a line. A line without `place` lands at the place suggested for the product, which can be the store's root place, and then expects `"0"` while the goods lie on a shelf below it.

A product is on one open count at a time, whoever owns the count: a line for a product that is on another open count, of this store or of another, answers `409` `The product is already on another open stock count.` The other refusals of a create are in [What a create or a line refuses](stock-inventory-guide.md#what-a-create-or-a-line-refuses).

---

## Step 4: Add the Lines

Lines are added while the count is `New` or `Ongoing`. This count gets its lines in three ways.

### 4a. Everything that lies at a place

The action `addProducts` adds a line for each product in a scope that is on no other open count. With the scope `Place` it takes the products that lie at the place, each where it lies:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51/actions/addProducts" \
  -H "Content-Type: application/json" \
  -d '{ "scope": "Place", "place": { "identifiers": { "com.example.stockPlaceId": "BACKROOM" } } }'
```

Response `200` with the body `null`. An action posted to its own address answers `null` whatever it did: read the count to see the lines. Here the count has a second line, the blue T-shirts in the backroom with `"expectedQuantity": "7"`; the red ones were on the count already and are left alone.

### 4b. The queue entry

The action `createStockCount` on a queue entry puts it on a count. With `stockCount` it adds a line to an open count of the same owner; with `{}` it makes a new count for the entry alone.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests/com.example.requestId=JEANS-SHELF" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "createStockCount": { "stockCount": { "identifiers": { "com.example.countId": "DOWNTOWN-W51" } } } } }'
```

Response `200`. The entry is `OnCount` and reads its line (the answer is cut: the entry's `owner`, `product`, `place`, `createdBy` and `actions` are left out):

```json
{
  "@type": "stock count request",
  "identifiers": { "key": "<key>", "com.example.requestId": "JEANS-SHELF" },
  "notes": "Shelf looks empty",
  "status": ["OnCount"],
  "stockCountItem": {
    "@type": "stock count item",
    "identifiers": { "key": "<key>" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "JEANS-BLACK-32" }, "name": "Jeans Black 32" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "SHOPFLOOR" }, "name": "Shop Floor" },
    "counted": false,
    "settled": false,
    "excluded": false,
    "expectedQuantity": "4",
    "countedQuantity": "0",
    "overageQuantity": "0",
    "shortageQuantity": "4"
  },
  "timestamp": "2026-12-21T08:02:48.495Z"
}
```

Do not take an entry off a count with `DELETE`. A `DELETE` of an entry that is `OnCount` answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, the entry then reads `["Counted"]` although nothing was counted, and its line stays on the count. To take the product off the count, delete the uncounted line (`DELETE /v1/stock-count-items/{id}`) or send it back to the queue: see [Sending a line back to the queue](stock-inventory-guide.md#sending-a-line-back-to-the-queue).

### 4c. The rest of the shop floor, then the rest of the assortment

The same action written in a `PATCH` of the count answers the count:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "addProducts": { "scope": "Place", "place": { "identifiers": { "com.example.stockPlaceId": "SHOPFLOOR" } } } } }'
```

Response `200`, the count, still `New`, with four lines: the caps on the shop floor are added with `"expectedQuantity": "6"`, and the jeans keep the line they got from the queue.

The scope `Assortment` takes every product of the store's assortment that is not on the count yet:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51/actions/addProducts" \
  -H "Content-Type: application/json" \
  -d '{ "scope": "Assortment" }'
```

Response `200` `null`. One product was left, the scarves, which the store holds none of.

### 4d. The lines of the count

A line added by a scope or from the queue has no identifier of yours. Read the lines once and keep each `key`: the observations of step 5 are posted to it.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51/items~just(identifiers,product,place,expectedQuantity)"
```

Response `200`:

```json
[
  {
    "@type": "stock count item",
    "identifiers": { "key": "<key>", "com.example.lineId": "W51-TSHIRT-RED" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-RED-M" }, "name": "T-Shirt Red M" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "BACKROOM" }, "name": "Backroom" },
    "expectedQuantity": "12"
  },
  {
    "@type": "stock count item",
    "identifiers": { "key": "<blue line key>" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-BLUE-L" }, "name": "T-Shirt Blue L" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "BACKROOM" }, "name": "Backroom" },
    "expectedQuantity": "7"
  },
  {
    "@type": "stock count item",
    "identifiers": { "key": "<jeans line key>" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "JEANS-BLACK-32" }, "name": "Jeans Black 32" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "SHOPFLOOR" }, "name": "Shop Floor" },
    "expectedQuantity": "4"
  },
  {
    "@type": "stock count item",
    "identifiers": { "key": "<cap line key>" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "CAP-GREY" }, "name": "Cap Grey" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "SHOPFLOOR" }, "name": "Shop Floor" },
    "expectedQuantity": "6"
  },
  {
    "@type": "stock count item",
    "identifiers": { "key": "<scarf line key>" },
    "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "SCARF-BLUE" }, "name": "Scarf Blue" },
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "DOWNTOWN" }, "name": "Downtown Store" },
    "expectedQuantity": "0"
  }
]
```

The scarf line is at the store's root place and expects nothing. That is where the scope `Assortment` put it; a product that lies on a shelf gets its line at the shelf, with what the shelf holds, when the shelf's place is added first, as in 4a and 4c.

The members of `addProducts` and its refusals are in [Adding lines](stock-inventory-guide.md#adding-lines). Two of them meet a new setup: `400` `No products matched the scope.` when no product of the store's assortment is in the scope, and `400` `The place of a stock count row must be one of its owner's stock places.` for a place of another store.

---

## Step 5: Count

A count is an observation posted on a line. Three lines are counted: 9 red T-shirts, 7 blue ones and 4 jeans. Nobody gets to the caps or the scarves.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.lineId=W51-TSHIRT-RED/observations" \
  -H "Content-Type: application/json" \
  -d '[{ "identifiers": { "com.example.obsId": "W51-RED-1" }, "quantity": 9 }]'
```

Response `200` (cut: the instance also reads `"identifiers": {"@type": "product instance identifiers"}`):

```json
[
  {
    "@type": "stock count observation",
    "identifiers": { "key": "<key>", "com.example.obsId": "W51-RED-1" },
    "counter": { "@type": "person", "identifiers": { "key": "<key>" } },
    "quantity": "9",
    "instances": [
      { "@type": "product instance", "quantity": "9", "domain": {} }
    ],
    "timestamp": "2026-12-21T09:14:20.159Z"
  }
]
```

The other two go to their lines by key:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/key=<blue line key>/observations" \
  -H "Content-Type: application/json" \
  -d '[{ "quantity": 7 }]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/key=<jeans line key>/observations" \
  -H "Content-Type: application/json" \
  -d '[{ "quantity": 4 }]'
```

Both answer `200`. The first observation takes the count from `New` to `Ongoing`. A count changes status without an action of its own twice: here, and when a recount is asked for on a line of a `Completed` count (step 8):

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51~just(identifiers,status)"
```

```json
{ "@type": "stock count", "identifiers": { "key": "<key>", "com.example.countId": "DOWNTOWN-W51" }, "status": ["Ongoing"] }
```

`counter` names who counted; left out, it is the user of the key. An observation is taken back with `DELETE /v1/stock-count-observations/{id}` while the count is `New` or `Ongoing`, and tracked products are counted with `instances`: see [Recording Observations](stock-inventory-guide.md#42-recording-observations).

---

## Step 6: Read the Differences

`withinTolerance` and `varianceValue` are not in a plain `GET` of a line. Name them:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51/items~just(product,counted,settled,excluded,expectedQuantity,countedQuantity,overageQuantity,shortageQuantity,withinTolerance,varianceValue)"
```

Response `200` (each `product` cut to its name here):

```json
[
  { "@type": "stock count item", "product": { "name": "T-Shirt Red M" }, "counted": true, "settled": false, "excluded": false, "expectedQuantity": "12", "countedQuantity": "9", "overageQuantity": "0", "shortageQuantity": "3", "withinTolerance": false, "varianceValue": null },
  { "@type": "stock count item", "product": { "name": "T-Shirt Blue L" }, "counted": true, "settled": false, "excluded": false, "expectedQuantity": "7", "countedQuantity": "7", "overageQuantity": "0", "shortageQuantity": "0", "withinTolerance": true, "varianceValue": null },
  { "@type": "stock count item", "product": { "name": "Jeans Black 32" }, "counted": true, "settled": false, "excluded": false, "expectedQuantity": "4", "countedQuantity": "4", "overageQuantity": "0", "shortageQuantity": "0", "withinTolerance": true, "varianceValue": null },
  { "@type": "stock count item", "product": { "name": "Cap Grey" }, "counted": false, "settled": false, "excluded": false, "expectedQuantity": "6", "countedQuantity": "0", "overageQuantity": "0", "shortageQuantity": "6", "withinTolerance": null, "varianceValue": null },
  { "@type": "stock count item", "product": { "name": "Scarf Blue" }, "counted": false, "settled": false, "excluded": false, "expectedQuantity": "0", "countedQuantity": "0", "overageQuantity": "0", "shortageQuantity": "0", "withinTolerance": null, "varianceValue": null }
]
```

- **`withinTolerance`** is `null` on a line that is not counted. The red T-shirts are 3 short of 12, more than the 10 % of step 1: `false`.
- **`shortageQuantity`** of an uncounted line is the whole expected quantity. Look at `counted` before reading it as a loss.
- **`varianceValue`** is the difference times what the stock carries one unit at. It is `null` here because the stock of this guide came in by a stock adjustment and is carried at no value: see [Tolerance and the value of a difference](stock-inventory-guide.md#tolerance-and-the-value-of-a-difference).

---

## Step 7: End the Counting

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "complete": true } }'
```

Response `200`, the count with `"status": ["Completed"]`. `Completed` says that counting has ended, not that every line was counted. The action `resume` takes a `Completed` count back to `Ongoing` for more counting, and so does a recount.

---

## Step 8: A Recount

Whoever reviews the count does not trust the 9 red T-shirts and sends the line back:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.lineId=W51-TSHIRT-RED" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "requestRecount": { "reason": "Looks short" } } }'
```

Response `200`, the line. It waits for a recount and keeps its count in `quantityBeforeRecount`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.lineId=W51-TSHIRT-RED~just(awaitingRecount,quantityBeforeRecount,recountReason,recountRequestedAt,counted,countedQuantity)"
```

```json
{
  "@type": "stock count item",
  "awaitingRecount": true,
  "quantityBeforeRecount": "9",
  "recountReason": "Looks short",
  "recountRequestedAt": "2026-12-21T10:20:27.110Z",
  "counted": true,
  "countedQuantity": "9"
}
```

The request took the count back to `Ongoing`: the same read of `status` as in step 5 answers `["Ongoing"]`. The next observation on the line is the recount:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.lineId=W51-TSHIRT-RED/observations" \
  -H "Content-Type: application/json" \
  -d '[{ "quantity": 10 }]'
```

Response `200`. The recount's observation replaces the line's earlier observations: they are no longer read. The line then reads the new count, and the wait is over:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-items/com.example.lineId=W51-TSHIRT-RED~just(awaitingRecount,quantityBeforeRecount,counted,settled,excluded,expectedQuantity,countedQuantity,overageQuantity,shortageQuantity,withinTolerance,varianceValue)"
```

```json
{
  "@type": "stock count item",
  "awaitingRecount": false,
  "quantityBeforeRecount": "9",
  "counted": true,
  "settled": false,
  "excluded": false,
  "expectedQuantity": "12",
  "countedQuantity": "10",
  "overageQuantity": "0",
  "shortageQuantity": "2",
  "withinTolerance": false,
  "varianceValue": null
}
```

Two short of 12 is still outside the 10 %. The counting is ended again, this time at the action's own address:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51/actions/complete" \
  -H "Content-Type: application/json" \
  -d 'true'
```

Response `200` `null`; the count reads `["Completed"]`.

A recount is asked for on a counted line only, and `withdrawRecount` takes the request back so that the earlier count stands: see [Asking for a recount](stock-inventory-guide.md#asking-for-a-recount).

---

## Step 9: Settle the Lines Nobody Counted

Approval does not decide for you what happens to a line that expects stock and was not counted. It refuses:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "approve": true } }'
```

Response `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Stock count has 1 uncounted item(s); zero or exclude them before approving."
}
```

The one item is the caps, which expect 6. The scarf line is uncounted too, but it expects nothing and is not in the number. There are two answers, both actions on a `Completed` count:

| Action | What it does to an uncounted line that expects stock | Its stock at approval |
|---|---|---|
| `excludeUncountedItems` | Excludes it: `"excluded": true`, `"counted": false` | Untouched |
| `zeroUncountedItems` | Counts it as zero: `"counted": true`, `"settled": true`, `"countedQuantity": "0"` | Written off to zero |

Nobody looked at the caps, so they are left out:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "excludeUncountedItems": true } }'
```

Response `200`, the count, still `Completed`. Its lines read:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51/items~just(product,place,counted,settled,excluded,expectedQuantity,countedQuantity)"
```

Response `200` (each `product` and `place` cut to its name here):

```json
[
  { "@type": "stock count item", "product": { "name": "T-Shirt Red M" }, "place": { "name": "Backroom" }, "counted": true, "settled": false, "excluded": false, "expectedQuantity": "12", "countedQuantity": "10" },
  { "@type": "stock count item", "product": { "name": "T-Shirt Blue L" }, "place": { "name": "Backroom" }, "counted": true, "settled": false, "excluded": false, "expectedQuantity": "7", "countedQuantity": "7" },
  { "@type": "stock count item", "product": { "name": "Jeans Black 32" }, "place": { "name": "Shop Floor" }, "counted": true, "settled": false, "excluded": false, "expectedQuantity": "4", "countedQuantity": "4" },
  { "@type": "stock count item", "product": { "name": "Cap Grey" }, "place": { "name": "Shop Floor" }, "counted": false, "settled": false, "excluded": true, "expectedQuantity": "6", "countedQuantity": "0" },
  { "@type": "stock count item", "product": { "name": "Scarf Blue" }, "place": { "name": "Downtown Store" }, "counted": true, "settled": true, "excluded": false, "expectedQuantity": "0", "countedQuantity": "0" }
]
```

The caps are excluded. The scarf line, which expected nothing, is not excluded: it is counted as zero and reads `"counted": true, "settled": true`. `approve` does the same to such a line by itself, so a count whose only uncounted lines expect nothing needs neither settle action. `settled` is what tells this zero from a zero that someone counted: see [What settling does to the lines nobody counted](stock-inventory-guide.md#44-approving-a-stock-count).

A line written off with `zeroUncountedItems` is held against the tolerance of its product as any counted line is: six caps counted as zero read `"withinTolerance": false` under the 10 % of step 1, and the count then needs the second approval of step 10.

A line that should be counted in a later round is sent to the queue with `sendToQueue` on the line: it is excluded from this count and waits in the queue as a new entry.

---

## Step 10: Approve, or Submit for Review

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "approve": true } }'
```

A count with every counted line within tolerance, or with no tolerance set, answers `200` here and reads `["Approved"]`. This one has the red T-shirts outside tolerance. Response `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Stock count is outside tolerance on 1 count(s); elevated approval is required."
}
```

Such a count is parked for review, and approved from there by whoever may approve outside tolerance:

```bash
# Completed -> PendingReview
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "submitForReview": true } }'

# PendingReview -> Approved
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "approveOutOfTolerance": true } }'
```

Both answer `200` with the count: `"status": ["PendingReview"]` after the first, `"status": ["Approved"]` after the second. `approveOutOfTolerance` is also accepted on a `Completed` count, without the stop in `PendingReview`.

An `Approved` count is final: `cancel` answers `409` `An approved stock count cannot be cancelled.`, and a second `approve` answers `200` and changes nothing. A count that should book nothing is ended with `{ "actions": { "cancel": true } }` before it is approved.

---

## Step 11: The Records, the Stock and the Queue

The count is a working document. What the approval booked is in its stock count record:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-counts/com.example.countId=DOWNTOWN-W51/records~with(items)"
```

Response `200` (each `product` and `place` cut to its name here; each row also reads `"identifiers": {"@type": "common identifiers", "key": "<key>"}`, and each instance `"identifiers": {"@type": "product instance identifiers"}`):

```json
[
  {
    "@type": "stock count record",
    "timestamp": "2026-12-21T11:05:06.313Z",
    "identifiers": { "key": "<key>" },
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "DOWNTOWN" }, "name": "Downtown Store" },
    "stock": { "@type": "stock", "identifiers": { "key": "<key>" }, "name": "Main" },
    "items": [
      { "@type": "stock count record item", "product": { "name": "T-Shirt Red M" }, "place": { "name": "Backroom" }, "increaseQuantity": "0", "decreaseQuantity": "2",
        "increaseInstances": [], "decreaseInstances": [ { "@type": "product instance", "quantity": "2", "domain": {} } ] },
      { "@type": "stock count record item", "product": { "name": "T-Shirt Blue L" }, "place": { "name": "Backroom" }, "increaseQuantity": "0", "decreaseQuantity": "0", "increaseInstances": [], "decreaseInstances": [] },
      { "@type": "stock count record item", "product": { "name": "Jeans Black 32" }, "place": { "name": "Shop Floor" }, "increaseQuantity": "0", "decreaseQuantity": "0", "increaseInstances": [], "decreaseInstances": [] },
      { "@type": "stock count record item", "product": { "name": "Scarf Blue" }, "place": { "name": "Downtown Store" }, "increaseQuantity": "0", "decreaseQuantity": "0", "increaseInstances": [], "decreaseInstances": [] }
    ]
  }
]
```

One record, with a row for each line that was counted or settled: two red T-shirts fewer, nothing for the three others. The excluded caps have no row.

The stock places read the counted quantities, and the caps what they held before:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.stockPlaceId=BACKROOM/entries~just(product,physicalQuantity)"
```

```json
[
  { "@type": "stock entry", "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-RED-M" }, "name": "T-Shirt Red M" }, "physicalQuantity": "10" },
  { "@type": "stock entry", "product": { "@type": "product", "identifiers": { "key": "<key>", "com.example.sku": "TSHIRT-BLUE-L" }, "name": "T-Shirt Blue L" }, "physicalQuantity": "7" }
]
```

The same read of `SHOPFLOOR` answers `"4"` for the jeans and `"6"` for the caps. A product reads when it was last counted at a place:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=TSHIRT-RED-M/stockPlaceAccounts"
```

```json
[
  {
    "@type": "product stock place account",
    "place": { "@type": "stock place", "identifiers": { "key": "<key>", "com.example.stockPlaceId": "BACKROOM" }, "name": "Backroom" },
    "owner": { "@type": "store", "identifiers": { "key": "<key>", "com.example.storeId": "DOWNTOWN" }, "name": "Downtown Store" },
    "physicalQuantity": "10",
    "lastCountedAt": "2026-12-21T11:05:06.313Z"
  }
]
```

`lastCountedAt` is the time of the approval, the `timestamp` of the record. And the queue entry of step 2 is closed:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-count-requests/com.example.requestId=JEANS-SHELF~just(identifiers,status)"
```

```json
{ "@type": "stock count request", "identifiers": { "key": "<key>", "com.example.requestId": "JEANS-SHELF" }, "status": ["Counted"] }
```

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The two tolerances on the product group `APPAREL` | `PATCH /v1/product-groups/com.example.groupId=APPAREL` with `{"stockCountShortageTolerancePercentage": null, "stockCountOverageTolerancePercentage": null}`. A `null` clears the group's own value: see [Stock count tolerances](../../reference/working-with/products.md#stock-count-tolerances) |
| The queue entry `JEANS-SHELF`, `Counted` | Cannot be removed through the API. `DELETE /v1/stock-count-requests/com.example.requestId=JEANS-SHELF` answers `409` `The stock count request is no longer open.` and the entry stays, `["Counted"]`. A `DELETE` of an entry that is `Queued` or `OnCount` answers `200`, keeps the entry and changes its status: see [Taking an entry off the queue](stock-inventory-guide.md#taking-an-entry-off-the-queue) |
| The count `DOWNTOWN-W51`, `Approved` | Cannot be removed through the API. `DELETE /v1/stock-counts/com.example.countId=DOWNTOWN-W51` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the count is unchanged. A count that is `New` or `Cancelled` answers the same. An `Approved` count is final (step 10) |
| The five lines of the count | Cannot be removed through the API. A `DELETE` of a line of a count that is not `New` or `Ongoing` answers `409` `Rows can only be removed while the stock count is New or Ongoing.`: see [What a create or a line refuses](stock-inventory-guide.md#what-a-create-or-a-line-refuses) |
| The three observations | One for each counted line: the recount's observation replaced the first one of the red T-shirts, whose quantity stays in `quantityBeforeRecount`. Cannot be removed through the API. A `DELETE` of an observation of a count that is not `New` or `Ongoing` answers `409` `Observations cannot be removed in this state.`: see [Recording Observations](stock-inventory-guide.md#42-recording-observations) |
| The stock count record | Cannot be removed through the API. `/v1/stock-count-records` is read-only, and a `DELETE` of the record answers `200` with `"deletedCount": 0`: see [Stock Count Records](stock-inventory-guide.md#45-stock-count-records--the-source-of-truth) |
| The stock: two red T-shirts fewer in the backroom | A stock adjustment that brings two in at `BACKROOM`: see [Stock Adjustments](stock-inventory-guide.md#part-3-stock-adjustments--changing-inventory-levels) |
| `lastCountedAt` on the stock rows of the counted products | Cannot be removed through the API. `stockAccounts` and `stockPlaceAccounts` are read-only: see [A Product's Stock per Stock and per Place](../../reference/working-with/stock.md#a-products-stock-per-stock-and-per-place) |

---

## What Can Go Wrong

| Step | Status | Message | Cause |
|---|---|---|---|
| 2 | `400` | `The place of a stock count request must be one of its owner's stock places.` | The `place` belongs to another store |
| 2 | `400` | `A stock count request needs a product and a place.` | One of the two is left out |
| 2, 3 | `400` | `Found no matching 'stock count request' using this index. Check identifiers.` (or `'stock count'`) | A `POST` from a key with `stock:read` and not `stock:write`. Nothing is made |
| 3 | `400` | `The place of a stock count row must be one of its owner's stock places.` | A line at a place of another store. Nothing is made, the count neither |
| 3, 4 | `409` | `The product is already on another open stock count.` | A line, or a queue entry put on a count, for a product that is on another open count, whoever owns that count |
| 4 | `400` | `No products matched the scope.` | `addProducts` found nothing: the products at the place are not in the store's assortment, or the scope is empty |
| 4 | `409` | `Every product in scope is already on another open stock count.` | `addProducts` when other open counts, of any owner, hold them all |
| 4 | `409` | `Only a queued stock count request can be put on a stock count.` | `createStockCount` on an entry that is not `Queued` |
| 4 | `200` | (none) | `DELETE` of a queue entry that is `OnCount`: the entry reads `Counted` and its line stays on the count |
| 5 | `400` | `A stock count observation must have a quantity or instances specified.` | An observation with neither |
| 8 | `409` | `Only counted rows that are not excluded can be recounted.` | `requestRecount` on a line that is uncounted or excluded |
| 8 | `409` | `A cancelled stock count cannot be recounted.` | `requestRecount` on a line of a `Cancelled` count |
| 9 | `409` | `Uncounted rows can only be settled on a completed stock count.` | `zeroUncountedItems` or `excludeUncountedItems` before `complete` |
| 9, 10 | `409` | `Stock count must be completed before it can be approved.` | `approve` on a count that is `New` or `Ongoing` |
| 9, 10 | `409` | `Stock count has 1 uncounted item(s); zero or exclude them before approving.` | `approve` with uncounted lines that expect stock |
| 10 | `409` | `Stock count has 1 line(s) awaiting recount; count them again before approving.` | `approve` while a line waits for its recount. `complete` is accepted while a line waits, so a count can reach this state. Send `resume`, post the recount's observation and `complete` again, or send `withdrawRecount`. An observation on a count that is `Completed` answers `409` `Observations cannot be added in this state.` |
| 10 | `409` | `Stock count is outside tolerance on 1 count(s); elevated approval is required.` | `approve` with a line outside tolerance. Send `submitForReview`, then `approveOutOfTolerance` |
| 10 | `409` | `An approved stock count cannot be cancelled.` | `cancel` after the approval |

Three more things to know:

- **Several actions in one body are one write.** `{ "actions": { "complete": true, "approve": true } }` on an `Ongoing` count with an uncounted line that expects stock answers the `409` of step 9, and the count is still `Ongoing`: `complete` is not kept.
- **An action at its own address answers `null`.** `POST …/actions/<name>` answers `200` `null` when the action ran; a refusal is a `409` as in a `PATCH`. Read `status`, or the lines, to see what it did.
- **A write under a read scope is a `200`.** With `stock:read` and not `stock:write`, a `PATCH`, and an action written in it, answer `200` and change nothing; an action posted to its own address answers `204` with no body for `complete` and `cancel`, and `200` `null` for `addProducts`. See [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Related

- [Stock & Inventory Guide, Part 4](stock-inventory-guide.md#part-4-stock-counts--physical-inventory) — stock counts in full: every member of a count, a line and an observation, moving and removing lines, a count in one request, every refusal
- [The Count Queue](stock-inventory-guide.md#the-count-queue) — the members and states of a queue entry, sending a line back to the queue
- [Stock Count Records](stock-inventory-guide.md#45-stock-count-records--the-source-of-truth) — the record and its rows
- [Working with Stock → Stock Counts](../../reference/working-with/stock.md#stock-counts) — the endpoints of counts and of the queue
- [A Product's Stock per Stock and per Place](../../reference/working-with/stock.md#a-products-stock-per-stock-and-per-place) — `lastCountedAt` and the open queue entries of a product
- [Stock count tolerances](../../reference/working-with/products.md#stock-count-tolerances) — the eight tolerance members on a group, a family and a product
- [Tracking in Stock Counts](stock-inventory-guide.md#64-tracking-in-stock-counts) — counting serial numbers and batches
- [Credentials → Scopes](../../reference/credentials.md#scope-names)
