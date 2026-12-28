# A Store Transfer from Setup to Receipt

Goods moved from one store of a chain to another, from the first request to stock on the receiving store's shelf. At the end the receiving store is set up to take transfers, one transfer has been ordered, picked, sent whole and received through the order, and a second one has been sent in two parts and received by counting on the receiving store's deliveries. On the way the goods that are between the stores read apart from what can be sold.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Keys:** `banana`, `banana-downtown` and `banana-harbour` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Purchasing → Store Transfers](../../reference/working-with/purchasing.md#store-transfers) | [Purchasing → Picking Rows](../../reference/working-with/purchasing.md#picking-rows) | [Working with Orders](../../reference/working-with/orders.md) | [Examples Index](../examples.md)

---

## Before You Start

**Three keys.** A transfer looks at the store of the key: the pick and the send are for the sending store, the receipt is for the receiving store, and a key bound to another store or to none is refused. The requests on this page were sent with three keys, each with a `node` (see [API-Key Credentials](../../reference/credentials.md#api-key-credentials)):

| Key | `node` | Scopes | What it does here |
|---|---|---|---|
| `banana` | The company | `supply-chains:write`, `stock:write`, `orders.sales:write`, `products:read`, `geo:read` | Sets up the receiving store (step 1) and makes the transfer orders (steps 2 and 7). `geo:read` reaches the currency that an order names |
| `banana-downtown` | The sending store | `orders.sales:write`, `deliveries:write`, `logistics:write`, `products:read`, `stock:read`, `supply-chains:read` | Picks (`orders.sales:write` for `pickInternal`, `logistics:write` for the picking rows) and sends (steps 3, 4 and 7) |
| `banana-harbour` | The receiving store | `orders.sales:write`, `deliveries:write`, `products:read`, `stock:read`, `supply-chains:read` | Reads the goods on the way and receives them (steps 5, 6 and 8) |

`supply-chains:read` lets a store's key read the two stores. Without it a delivery reads without `sender` and `receiver`, and a stock level without its `location`.

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| Your company | `com.example.companyId=NORDIC-HOME`, Nordic Home AB | Here it has `preferredCurrency` `SEK` (see [Organization examples](organization.md)) |
| The sending store | `com.example.storeId=DOWNTOWN`, Downtown Store | The company as `owner`, a stock root (`com.example.placeId=DT-ROOT`) and a stock, its sales stock. An address with a `countryCode` in which the products' VAT class has a rate; without it `tryApprove` answers `400` `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.` |
| The receiving store | `com.example.storeId=HARBOUR`, Harbour Store | The same company as `owner`, a stock root (`HB-ROOT`) and a stock, its sales stock (`com.example.stockId=HB-SALES`). Here it has an address as the sending store; the order is approved with the address on the sending store alone |
| Two products | `com.example.sku=WIDGET`, `GADGET` | A VAT class, and stock at the sending store: 20 widgets and 10 gadgets in `DT-ROOT` |

A stock root is made with `POST /v1/stores/{id}/stockRoots` and a stock with `POST /v1/stores/{id}/stocks`: see [Purchasing → Setting Up the Stores](../../reference/working-with/purchasing.md#setting-up-the-stores). A store's first stock is its default stock, the one it sells from. The opening stock of this guide was written with [stock entries](../../reference/stock-entries.md).

Before the first transfer the two products read this, under any of the three keys:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=WIDGET~just(stockLevels)"
```

```json
{"@type": "product", "stockLevels": [
  {"@type": "stock level assignment", "location": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "DOWNTOWN"}, "name": "Downtown Store"}, "totalQuantity": "20", "reservedQuantity": "0", "availableQuantity": "20"},
  {"@type": "stock level assignment", "location": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"}, "totalQuantity": "0", "reservedQuantity": "0", "availableQuantity": "0"}
]}
```

`GADGET` reads `"10"`, `"0"`, `"10"` at Downtown and zeros at Harbour. The rest of this page prints the three figures of a level as total / reserved / available.

---

## Step 1: Set Up the Receiving Store

Goods on the way to a store are kept in a **transport stock** of that store, at a **transport place** that is in neither store's stockroom. Both are set up once for each store that receives transfers. A store that only sends needs neither.

### 1a. A second stock for goods on the way

The transport stock must be a stock of the receiving store and not its default stock. Harbour has one stock, and it is the default:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=HARBOUR/stocks~with(default)"
```

```json
[{"@type": "stock", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.stockId": "HB-SALES"}, "name": "Harbour sales stock", "default": true}]
```

So make a second one:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=HARBOUR/stocks" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.stockId": "HB-TRANSIT"}, "name": "Harbour, goods on the way"}]'
```

Response `200`:

```json
[{"@type": "stock", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.stockId": "HB-TRANSIT"}, "name": "Harbour, goods on the way"}]
```

### 1b. A place outside both stockrooms

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.placeId": "TO-HARBOUR"}, "name": "On the road to Harbour"}]'
```

Response `200`:

```json
[{"@type": "stock place", "identifiers": {"@type": "place identifiers", "key": "<key>", "com.example.placeId": "TO-HARBOUR"}, "name": "On the road to Harbour"}]
```

The place is created at `/v1/stock-places`, not under a store's `stockRoots`: a place under either store's stock root is refused when an order is approved.

### 1c. Name the stock on the store and the place on the stock

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=HARBOUR/transportStock" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.stockId": "HB-TRANSIT"}}'
```

Response `200`, the stock:

```json
{"@type": "stock", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.stockId": "HB-TRANSIT"}, "name": "Harbour, goods on the way"}
```

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stocks/com.example.stockId=HB-TRANSIT" \
  -H "Content-Type: application/json" \
  -d '{"transportPlace": {"identifiers": {"com.example.placeId": "TO-HARBOUR"}}}'
```

Response `200`:

```json
{
  "@type": "stock",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.stockId": "HB-TRANSIT"},
  "name": "Harbour, goods on the way",
  "transportPlace": {"@type": "stock place", "identifiers": {"@type": "place identifiers", "key": "<key>", "com.example.placeId": "TO-HARBOUR"}, "name": "On the road to Harbour"}
}
```

### Check the result

Neither member is in a plain read, and neither is checked when it is written: the check comes when an order is approved. Read both back before the first order.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=HARBOUR~just(transportStock)"
```

```json
{"@type": "store", "transportStock": {"@type": "stock", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.stockId": "HB-TRANSIT"}, "name": "Harbour, goods on the way"}}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stocks/com.example.stockId=HB-TRANSIT~with(transportPlace,default)"
```

```json
{
  "@type": "stock",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.stockId": "HB-TRANSIT"},
  "name": "Harbour, goods on the way",
  "transportPlace": {"@type": "stock place", "identifiers": {"@type": "place identifiers", "key": "<key>", "com.example.placeId": "TO-HARBOUR"}, "name": "On the road to Harbour"},
  "default": false
}
```

---

## Step 2: The Transfer Order

A transfer is a trade order with `storeTransfer: true`, the sending store as `supplier` and only seller, and the receiving store as `customer`. The API's messages call a transfer order an internal order. Harbour asks Downtown for five widgets and two gadgets. `tryApprove` goes in the same request:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.orderId": "TR-1001"},
    "supplier": {"identifiers": {"com.example.storeId": "DOWNTOWN"}},
    "sellers": [{"identifiers": {"com.example.storeId": "DOWNTOWN"}}],
    "customer": {"identifiers": {"com.example.storeId": "HARBOUR"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "storeTransfer": true,
    "items": [
      {"identifiers": {"com.example.itemId": "TR-1001-1"}, "product": {"identifiers": {"com.example.sku": "WIDGET"}}, "quantity": "5"},
      {"identifiers": {"com.example.itemId": "TR-1001-2"}, "product": {"identifiers": {"com.example.sku": "GADGET"}}, "quantity": "2"}
    ],
    "actions": {"tryApprove": true}
  }]'
```

Response `200`. The order is `Committed`:

```jsonc
[{
  "@type": "trade order",
  "identifiers": {"@type": "trade order identifiers", "key": "<key>", "com.example.orderId": "TR-1001"},
  "timestamp": "<time of the order>",
  "supplier": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "DOWNTOWN"}, "name": "Downtown Store"},
  "customer": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"},
  "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}},
  "items": [
    {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "TR-1001-1"}, "product": { … "com.example.sku": "WIDGET" … }, "quantity": "5", … },
    {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.itemId": "TR-1001-2"}, "product": { … "com.example.sku": "GADGET" … }, "quantity": "2", … }
  ],
  "status": ["Committed"],
  "storeTransfer": true,
  "sellers": [{"@type": "store", … "name": "Downtown Store"}],
  …
}]
```

Give each line an identifier of your own: the pick and the receipt name the lines by it.

The ordered units are reserved at the sending store. The widgets read 20 / 5 / 15 at Downtown and the gadgets 10 / 2 / 8; Harbour still reads zeros.

**Two refusals at this step.** A new order without `currency` answers `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Missing or invalid member 'currency' of the input object. Expected object of type currency"
}
```

And the same request sent before step 1 answers `400`, and no order is made:

```jsonc
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Could not approve order. The receiving store requires one transport stock of its own, separate from its default stock.",
  …
}
```

A sending store without an address with a `countryCode` in which the products' VAT class has a rate answers `400` too, with `details` `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.`, and no order is made. An order of a store without such an address fails at `tryFulfill` in the same way on an ordinary sale: `400` `Could not fulfill order. No VAT rate applies to …`.

The other sentences that can follow `Could not approve order. ` are in [Purchasing → Setting Up the Stores](../../reference/working-with/purchasing.md#setting-up-the-stores) and [Orders → Dining Option and Store Transfer](../../reference/working-with/orders.md#dining-option-and-store-transfer). An order takes its stocks when `storeTransfer` is set on it, so finish step 1 before you make the first order to a store.

---

## Step 3: The Pick

The approval made a picking order at the sending store, with a row for each order line. It is read through the order, with a key that holds a logistics scope; under `banana`, which holds none, the order's `pickingOrders` reads `[]`.

```bash
curl -X GET -u ":banana-downtown" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=TR-1001/pickingOrders"
```

```json
[{
  "@type": "picking order",
  "identifiers": {"@type": "picking order identifiers"},
  "issuer": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "DOWNTOWN"}, "name": "Downtown Store"},
  "status": ["New"],
  "items": [
    {"@type": "picking order item", "identifiers": {"@type": "common identifiers", "key": "<widget row>"}, "product": { … "com.example.sku": "WIDGET" … }, "quantity": "5", "status": ["New"], "actions": {"@type": "picking order item actions"}},
    {"@type": "picking order item", "identifiers": {"@type": "common identifiers", "key": "<gadget row>"}, "product": { … "com.example.sku": "GADGET" … }, "quantity": "2", "status": ["New"], "actions": {"@type": "picking order item actions"}}
  ],
  "tradeOrders": [{"@type": "trade order", … "com.example.orderId": "TR-1001" … }]
}]
```

Its rows have keys. The picking order itself reads no identifier here, because the company of this guide is not under the root organization: such a picking order has no address of its own, and `GET /v1/picking-orders` lists it with the same empty `identifiers`. Where the sending store is under the root organization, the picking order of a transfer reads a number, `"identifiers": {"@type": "picking order identifiers", "pickingOrderId": "1000005"}`, and is addressed at `/v1/picking-orders/pickingOrderId=1000005`, as in [Order Examples → Picking Orders](orders.md#picking-orders); the transfer order then reads a `suppliersId` and a `customersId` too.

When the goods are off the shelf, the sending store records the pick on the order with `pickInternal`. Each element names an order line and says how many units were picked:

```bash
curl -X PATCH -u ":banana-downtown" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=TR-1001/actions" \
  -H "Content-Type: application/json" \
  -d '{"pickInternal": {"items": [
    {"identifiers": {"com.example.itemId": "TR-1001-1"}, "quantity": "5"},
    {"identifiers": {"com.example.itemId": "TR-1001-2"}, "quantity": "2"}
  ]}}'
```

Response `200`:

```json
{"@type": "trade order actions"}
```

The same read of `pickingOrders` then answers `"status": ["Completed"]` on the picking order and on both rows.

The same request under `banana-harbour`, or under `banana`, answers `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Only the sending store may pick an internal order."
}
```

A picking app that follows the pick row by row uses the rows' own actions in place of `pickInternal`; step 7 does so.

---

## Step 4: The Delivery, the Count and the Send

The send is a delivery that the sending store makes from the order. **Make it after the pick**: its lines expect the units picked so far.

```bash
curl -X POST -u ":banana-downtown" "https://example.app.heads.com/api/v1/deliveries" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.deliveryId": "SHIP-1001"}, "order": {"identifiers": {"com.example.orderId": "TR-1001"}}}]'
```

Response `200`:

```json
[{
  "@type": "delivery",
  "identifiers": {"@type": "delivery identifiers", "key": "<key>", "com.example.deliveryId": "SHIP-1001"},
  "timestamp": "<time of the request>",
  "sender": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "DOWNTOWN"}, "name": "Downtown Store"},
  "receiver": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"},
  "status": ["New"],
  "discrepancy": ["ZeroDelivery"],
  "items": [
    {"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<widget line>"}, "product": { … "com.example.sku": "WIDGET" … }, "quantity": "0", "expectedQuantity": "5", "remainingQuantity": "5", "status": ["New"], "discrepancy": ["ZeroDelivery"]},
    {"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<gadget line>"}, "product": { … "com.example.sku": "GADGET" … }, "quantity": "0", "expectedQuantity": "2", "remainingQuantity": "2", "status": ["New"], "discrepancy": ["ZeroDelivery"]}
  ]
}]
```

Write on each line what goes on the lorry, by the line's key:

```bash
curl -X PATCH -u ":banana-downtown" "https://example.app.heads.com/api/v1/delivery-items/<widget line>" \
  -H "Content-Type: application/json" \
  -d '{"quantity": "5"}'
```

Response `200`, the line:

```json
{
  "@type": "delivery item",
  "identifiers": {"@type": "common identifiers", "key": "<widget line>"},
  "product": {"@type": "product", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.sku": "WIDGET"}, "name": "Widget", "gtin": [], "status": "Active"},
  "quantity": "5",
  "expectedQuantity": "5",
  "remainingQuantity": "0",
  "status": ["New"],
  "discrepancy": ["None"]
}
```

The same `PATCH` with `{"quantity": "2"}` on the gadget line answers `200`. The delivery is then ready to go, and `isPicked` says so:

```bash
curl -X GET -u ":banana-downtown" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=SHIP-1001~just(status,discrepancy,isPicked)"
```

```json
{"@type": "delivery", "status": ["New"], "discrepancy": ["None"], "isPicked": true}
```

`GET /v1/deliveries~where(isPicked=true)~just(identifiers,isPicked)` lists the transfer deliveries that wait to be sent; here it answers this one.

The lorry leaves. `registerDeparture` stamps the time and `approve` sends:

```bash
curl -X PATCH -u ":banana-downtown" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=SHIP-1001/actions" \
  -H "Content-Type: application/json" \
  -d '{"registerDeparture": true, "approve": true}'
```

Response `200`:

```json
{"@type": "delivery actions"}
```

```bash
curl -X GET -u ":banana-downtown" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=SHIP-1001~just(status,discrepancy,isPicked,actualDepartureTime,approvalTime)"
```

```json
{"@type": "delivery", "status": ["Delivered"], "discrepancy": ["None"], "isPicked": false, "actualDepartureTime": "<time of the send>", "approvalTime": "<time of the send>"}
```

The order reads `"status": ["Fulfilled"]`: everything it ordered has left the sending store.

The same `approve` under `banana-harbour` answers `400`. The reason is in `info.errorMessage`; `details` says only that the approval failed:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Could not approve delivery.",
  "info": {
    "errorMessage": "Only the sending store may dispatch an internal order."
  }
}
```

---

## Step 5: Goods on the Way

Between the send and the receipt the units are in the receiving store's transport stock. They count in its `totalQuantity` and not in its `availableQuantity`:

```bash
curl -X GET -u ":banana-harbour" "https://example.app.heads.com/api/v1/products/com.example.sku=WIDGET~just(stockLevels)"
```

```json
{"@type": "product", "stockLevels": [
  {"@type": "stock level assignment", "location": { … "com.example.storeId": "DOWNTOWN" … }, "totalQuantity": "15", "reservedQuantity": "0", "availableQuantity": "15"},
  {"@type": "stock level assignment", "location": { … "com.example.storeId": "HARBOUR" … }, "totalQuantity": "5", "reservedQuantity": "0", "availableQuantity": "0"}
]}
```

The gadgets read 8 / 0 / 8 at Downtown and 2 / 0 / 0 at Harbour. `totalQuantity` minus `availableQuantity` at the receiving store is what is on the way to it, as long as nothing there is reserved.

The send also made a delivery for the receiving store. It has the same sender and receiver, no identifier of yours, lines that expect what was sent, and the transfer order in `orders`. A store's key lists the deliveries of every store, so name the receiver in the filter. A sending delivery that is still `New` has the same receiver and is in the list too: the receiving store's delivery is the one without an identifier of yours.

```bash
curl -X GET -u ":banana-harbour" "https://example.app.heads.com/api/v1/deliveries~where(status=New,receiver/identifiers/com.example.storeId=HARBOUR)~with(orders)"
```

```json
[{
  "@type": "delivery",
  "identifiers": {"@type": "delivery identifiers", "key": "<receiving delivery>"},
  "timestamp": "<time of the send>",
  "sender": {"@type": "store", … "name": "Downtown Store"},
  "receiver": {"@type": "store", … "name": "Harbour Store"},
  "status": ["New"],
  "discrepancy": ["ZeroDelivery"],
  "items": [
    {"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<key>"}, "product": { … "com.example.sku": "WIDGET" … }, "quantity": "0", "expectedQuantity": "5", "remainingQuantity": "5", "status": ["New"], "discrepancy": ["ZeroDelivery"]},
    {"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<key>"}, "product": { … "com.example.sku": "GADGET" … }, "quantity": "0", "expectedQuantity": "2", "remainingQuantity": "2", "status": ["New"], "discrepancy": ["ZeroDelivery"]}
  ],
  "receiver/identifiers/com.example.storeId": "HARBOUR",
  "orders": [{"@type": "trade order", "identifiers": {"@type": "trade order identifiers", "key": "<key>", "com.example.orderId": "TR-1001"}, … }]
}]
```

There are two ways to take the goods in: through the order (step 6) or on this delivery (step 8). **Use one of them for a transfer, never both.** This transfer is received through the order.

---

## Step 6: Receive Through the Order

`receiveInternal` on the order moves sent units from the transport stock into the receiving store's sales stock. It names order lines, as the pick did, and it can take a part: the widgets are unpacked first.

```bash
curl -X PATCH -u ":banana-harbour" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=TR-1001/actions" \
  -H "Content-Type: application/json" \
  -d '{"receiveInternal": {"items": [{"identifiers": {"com.example.itemId": "TR-1001-1"}, "quantity": "5"}]}}'
```

Response `200`:

```json
{"@type": "trade order actions"}
```

The widgets read 5 / 0 / 5 at Harbour: they can be sold. The gadgets still read 2 / 0 / 0, on the way. A second call takes them in:

```bash
curl -X PATCH -u ":banana-harbour" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=TR-1001/actions" \
  -H "Content-Type: application/json" \
  -d '{"receiveInternal": {"items": [{"identifiers": {"com.example.itemId": "TR-1001-2"}, "quantity": "2"}]}}'
```

Response `200`, and the gadgets read 2 / 0 / 2 at Harbour.

Two refusals, both `400`. The first call under `banana-downtown`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Could not receive internal order: Only the receiving store may receive an internal order."
}
```

And `"quantity": "3"` for the gadgets, of which two were sent:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Could not receive internal order: Receipt units must be the order's own remaining sent units."
}
```

### Close the receiving store's delivery

`receiveInternal` does not touch the delivery of step 5. It still reads `New` and expects the seven units. Approve it with nothing counted, and it is closed:

```bash
curl -X PATCH -u ":banana-harbour" "https://example.app.heads.com/api/v1/deliveries/<receiving delivery>/actions" \
  -H "Content-Type: application/json" \
  -d '{"approve": true}'
```

Response `200`:

```json
{"@type": "delivery actions"}
```

```bash
curl -X GET -u ":banana-harbour" "https://example.app.heads.com/api/v1/deliveries/<receiving delivery>~just(status,discrepancy,approvalTime)"
```

```json
{"@type": "delivery", "status": ["Delivered"], "discrepancy": ["ZeroDelivery"], "approvalTime": null}
```

Nothing moves: the stock levels read as before, and `GET /v1/deliveries~where(status=New,receiver/identifiers/com.example.storeId=HARBOUR)` answers `[]`. Do not count on this delivery after a receipt through the order.

---

## Step 7: A Transfer Sent in Parts

Harbour asks for six more widgets. Four go today and two tomorrow. The order is made as in step 2:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.orderId": "TR-1002"},
    "supplier": {"identifiers": {"com.example.storeId": "DOWNTOWN"}},
    "sellers": [{"identifiers": {"com.example.storeId": "DOWNTOWN"}}],
    "customer": {"identifiers": {"com.example.storeId": "HARBOUR"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "storeTransfer": true,
    "items": [{"identifiers": {"com.example.itemId": "TR-1002-1"}, "product": {"identifiers": {"com.example.sku": "WIDGET"}}, "quantity": "6"}],
    "actions": {"tryApprove": true}
  }]'
```

Response `200`, the order with `"status": ["Committed"]`.

### 7a. The first part

Pick four of the six:

```bash
curl -X PATCH -u ":banana-downtown" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=TR-1002/actions" \
  -H "Content-Type: application/json" \
  -d '{"pickInternal": {"items": [{"identifiers": {"com.example.itemId": "TR-1002-1"}, "quantity": "4"}]}}'
```

Response `200`. The picking row then reads the whole quantity and two statuses; it does not say how many units are in each:

```bash
curl -X GET -u ":banana-downtown" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=TR-1002/pickingOrders"
```

```json
[{
  "@type": "picking order",
  "identifiers": {"@type": "picking order identifiers"},
  "issuer": {"@type": "store", … "name": "Downtown Store"},
  "status": ["Completed", "New"],
  "items": [{"@type": "picking order item", "identifiers": {"@type": "common identifiers", "key": "<picking row>"}, "product": { … "com.example.sku": "WIDGET" … }, "quantity": "6", "status": ["Completed", "New"], "actions": {"@type": "picking order item actions"}}],
  "tradeOrders": [{"@type": "trade order", … "com.example.orderId": "TR-1002" … }]
}]
```

A delivery made at this point expects the four:

```bash
curl -X POST -u ":banana-downtown" "https://example.app.heads.com/api/v1/deliveries" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.deliveryId": "SHIP-1002A"}, "order": {"identifiers": {"com.example.orderId": "TR-1002"}}}]'
```

Response `200`:

```jsonc
[{
  "@type": "delivery",
  "identifiers": {"@type": "delivery identifiers", "key": "<key>", "com.example.deliveryId": "SHIP-1002A"},
  "sender": {"@type": "store", … "name": "Downtown Store"},
  "receiver": {"@type": "store", … "name": "Harbour Store"},
  "status": ["New"],
  "discrepancy": ["ZeroDelivery"],
  "items": [{"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<line A>"}, "product": { … "com.example.sku": "WIDGET" … }, "quantity": "0", "expectedQuantity": "4", "remainingQuantity": "4", "status": ["New"], "discrepancy": ["ZeroDelivery"]}],
  …
}]
```

Count and send it as in step 4: `PATCH /v1/delivery-items/<line A>` with `{"quantity": "4"}`, then `PATCH /v1/deliveries/com.example.deliveryId=SHIP-1002A/actions` with `{"registerDeparture": true, "approve": true}`. Both answer `200`.

The order then reads two statuses, because a part of it has left:

```bash
curl -X GET -u ":banana-downtown" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=TR-1002~just(status)"
```

```json
{"@type": "trade order", "status": ["Committed", "Fulfilled"]}
```

The widgets read 11 / 2 / 9 at Downtown, with the two that are still to go reserved, and 9 / 0 / 5 at Harbour, with four on the way.

**Send a part before you pick the next.** While `SHIP-1002A` is open, a pick of the other two units answers `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Could not pick internal order: No more ordered units remain to pick for this product."
}
```

After the send the next pick passes, as 7b shows.

### 7b. The second part, picked on the picking row

The second pick is recorded the way a picking app does it: `begin` when the picker takes the row, `finish` when the goods are packed. On a row of a transfer order each action takes a quantity. The row is addressed by its key, read in 7a, and the `PATCH` answers the row with its status after the action:

```bash
curl -X PATCH -u ":banana-downtown" "https://example.app.heads.com/api/v1/picking-order-items/<picking row>" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"begin": {"quantity": "2"}}}'
```

Response `200`:

```json
{
  "@type": "picking order item",
  "identifiers": {"@type": "common identifiers", "key": "<picking row>"},
  "product": {"@type": "product", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.sku": "WIDGET"}, "name": "Widget", "gtin": [], "status": "Active"},
  "quantity": "6",
  "status": ["Completed", "Ongoing"],
  "actions": {"@type": "picking order item actions"}
}
```

```bash
curl -X PATCH -u ":banana-downtown" "https://example.app.heads.com/api/v1/picking-order-items/<picking row>" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"finish": {"quantity": "2"}}}'
```

Response `200`, the row with `"quantity": "6"` and `"status": ["Completed"]`.

The second delivery expects the two:

```bash
curl -X POST -u ":banana-downtown" "https://example.app.heads.com/api/v1/deliveries" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.deliveryId": "SHIP-1002B"}, "order": {"identifiers": {"com.example.orderId": "TR-1002"}}}]'
```

Response `200`, a delivery with one line: `"quantity": "0"`, `"expectedQuantity": "2"`. Count the two on the line and send with `{"registerDeparture": true, "approve": true}`, as before. The order reads `"status": ["Fulfilled"]`, and the widgets read 9 / 0 / 9 at Downtown and 11 / 0 / 5 at Harbour: six on the way.

The row actions with their refusals are in [Purchasing → Picking Rows](../../reference/working-with/purchasing.md#picking-rows); a picking app from the first row to the last is in [Picking Rows From an App of Your Own](orders.md#picking-rows-from-an-app-of-your-own).

---

## Step 8: Receive by Counting on the Receiving Store's Deliveries

This transfer is received the other way: the receiving store counts on its own deliveries. Each send made one. A store's key lists the deliveries of every store, so name the receiver in the filter. A sending delivery that is still `New` has the same receiver and is in the list too: the receiving store's delivery is the one without an identifier of yours.

```bash
curl -X GET -u ":banana-harbour" "https://example.app.heads.com/api/v1/deliveries~where(status=New,receiver/identifiers/com.example.storeId=HARBOUR)~with(orders)"
```

```json
[
  {"@type": "delivery", "identifiers": {"@type": "delivery identifiers", "key": "<first delivery>"}, … "status": ["New"], "discrepancy": ["ZeroDelivery"],
   "items": [{"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<first line>"}, "product": { … "com.example.sku": "WIDGET" … }, "quantity": "0", "expectedQuantity": "4", "remainingQuantity": "4", "status": ["New"], "discrepancy": ["ZeroDelivery"]}],
   "receiver/identifiers/com.example.storeId": "HARBOUR",
   "orders": [{"@type": "trade order", … "com.example.orderId": "TR-1002" … }]},
  {"@type": "delivery", "identifiers": {"@type": "delivery identifiers", "key": "<second delivery>"}, … "status": ["New"], "discrepancy": ["ZeroDelivery"],
   "items": [{"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<second line>"}, "product": { … "com.example.sku": "WIDGET" … }, "quantity": "0", "expectedQuantity": "2", "remainingQuantity": "2", "status": ["New"], "discrepancy": ["ZeroDelivery"]}],
   "receiver/identifiers/com.example.storeId": "HARBOUR",
   "orders": [{"@type": "trade order", … "com.example.orderId": "TR-1002" … }]}
]
```

The first lorry is in. Count its four widgets on the line:

```bash
curl -X PATCH -u ":banana-harbour" "https://example.app.heads.com/api/v1/delivery-items/<first line>" \
  -H "Content-Type: application/json" \
  -d '{"quantity": "4"}'
```

Response `200`, the line with `"quantity": "4"`, `"expectedQuantity": "4"`, `"remainingQuantity": "0"`, `"discrepancy": ["None"]`.

Then approve. `registerArrival` beside it stamps the arrival:

```bash
curl -X PATCH -u ":banana-harbour" "https://example.app.heads.com/api/v1/deliveries/<first delivery>/actions" \
  -H "Content-Type: application/json" \
  -d '{"registerArrival": true, "approve": true}'
```

Response `200`:

```json
{"@type": "delivery actions"}
```

```bash
curl -X GET -u ":banana-harbour" "https://example.app.heads.com/api/v1/deliveries/<first delivery>~just(status,discrepancy,actualArrivalTime,approvalTime)"
```

```json
{"@type": "delivery", "status": ["Delivered"], "discrepancy": ["None"], "actualArrivalTime": "<time of the receipt>", "approvalTime": "<time of the receipt>"}
```

The widgets read 11 / 0 / 9 at Harbour: four more can be sold and two are still on the way. The second delivery is counted (`{"quantity": "2"}`) and approved the same way when its lorry is in. After it the widgets read 11 / 0 / 11 at Harbour, `GET /v1/deliveries~where(status=New,receiver/identifiers/com.example.storeId=HARBOUR)` answers `[]`, and the order still reads `"status": ["Fulfilled"]`.

Two refusals at this step. A receiving delivery is not deleted: `DELETE /v1/deliveries/<first delivery>` answers `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "A delivery that receives a sent delivery cannot be removed."
}
```

And the `approve` under `banana-downtown` answers `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Could not approve delivery.",
  "info": {
    "errorMessage": "Only the receiving store may receive an internal order."
  }
}
```

At the end of both transfers Downtown holds 9 widgets and 8 gadgets, and Harbour 11 widgets and 2 gadgets, all of them available.

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The transfer orders `TR-1001` and `TR-1002` | Cannot be removed through the API. `DELETE /v1/trade-orders/com.example.orderId=TR-1001` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the order is unchanged. Both read `["Fulfilled"]`, where every cancel action answers `400`: see [What the Cancel Actions Answer](../../reference/working-with/orders.md#what-the-cancel-actions-answer) |
| The two picking orders and their rows | Cannot be removed through the API. A picking order without a `pickingOrderId` has no address, so no request names it; one that has a number and is not `New` answers a `DELETE` with `409` `Only New picking orders can be removed.` A `DELETE` of a row that is not `New` answers `409` `Only New picking order items can be removed.`: see [Picking Rows](../../reference/working-with/purchasing.md#picking-rows) |
| The sending store's deliveries `SHIP-1001`, `SHIP-1002A` and `SHIP-1002B` | Cannot be removed through the API. Each reads `["Delivered"]`, and a `DELETE` of an approved delivery answers `409` `Approved deliveries cannot be removed.`: see [What Can Be Changed, and When](../../reference/working-with/purchasing.md#what-can-be-changed-and-when) |
| The receiving store's three deliveries | Cannot be removed through the API: the `409` of step 8 |
| The stock: 11 widgets and 2 gadgets fewer at Downtown, and as many more at Harbour | No request takes a transfer back. A transfer the other way moves the goods to Downtown again, and Downtown then needs the setup of step 1. A `POST /v1/stock-entries` sets a product at a place to a quantity you name: see [Stock Entries](../../reference/stock-entries.md) |
| `transportStock` on Harbour Store | `DELETE /v1/stores/com.example.storeId=HARBOUR/transportStock`. It answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, and the store then reads `"transportStock": null`. The stock `HB-TRANSIT` stays |
| `transportPlace` on the stock `HB-TRANSIT` | `DELETE /v1/stocks/com.example.stockId=HB-TRANSIT/transportPlace`. It answers `200` with `"deletedCount": 1`, and the stock then reads `"transportPlace": null`. The place `TO-HARBOUR` stays |
| The stock `HB-TRANSIT` | `DELETE /v1/stocks/com.example.stockId=HB-TRANSIT`. It answers `200` with `"deletedCount": 1` and the stock is removed: its address reads `null`, and `GET /v1/stores/com.example.storeId=HARBOUR/stocks` lists `HB-SALES` alone |
| The stock place `TO-HARBOUR` | Cannot be removed through the API. The place belongs to no organization, and `DELETE /v1/stock-places/com.example.placeId=TO-HARBOUR` answers `409` `Only a stock place of an organization can be deleted.`: see [Deleting a Stock Place](../../reference/working-with/stock.md#deleting-a-stock-place) |

Name the right stock in the `DELETE`: a `DELETE` of a stock removes it whichever stock it is, the store's default stock with goods in it too. What a `DELETE` does differs by resource ([gotcha 105](../../reference/common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which)).

---

## What Can Go Wrong

| Step | Status | Message | Cause |
|---|---|---|---|
| 2 | `400` | `Missing or invalid member 'currency' of the input object. Expected object of type currency` | A new order without `currency` |
| 2 | `400` | `Could not approve order. The receiving store requires one transport stock of its own, separate from its default stock.` | The receiving store has no `transportStock` (step 1). Sent with `tryApprove` in the `POST`, the order is not made |
| 2 | `400` | `Could not approve order. No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.` | The sending store has no address with a `countryCode` in which the products' VAT class has a rate. No order is made |
| 2 | `400` | `Could not approve order. ` and another sentence | The transport place, the stores' owner, or an order made before the setup was complete: [Setting Up the Stores](../../reference/working-with/purchasing.md#setting-up-the-stores) lists them |
| 3, 7 | `409` | `Only the sending store may pick an internal order.` | `pickInternal` by a key whose `node` is not the sending store |
| 7 | `400` | `Could not pick internal order: No more ordered units remain to pick for this product.` | A pick of a line while a delivery with picked units of it is open, or of more than the line has left |
| 4, 7 | `400` | `Could not approve delivery.`, with `info.errorMessage` `Only the sending store may dispatch an internal order.` | The sending delivery approved by a key whose `node` is not the sending store |
| 6 | `400` | `Could not receive internal order: Only the receiving store may receive an internal order.` | `receiveInternal` by a key whose `node` is not the receiving store |
| 6 | `400` | `Could not receive internal order: Receipt units must be the order's own remaining sent units.` | More than was sent and is not yet received |
| 8 | `409` | `A delivery that receives a sent delivery cannot be removed.` | `DELETE` of the receiving store's delivery |
| 8 | `400` | `Could not approve delivery.`, with `info.errorMessage` `Only the receiving store may receive an internal order.` | The receiving delivery approved by a key whose `node` is not the receiving store |

The other refusals of `pickInternal`, of the send and of `receiveInternal` are in [Purchasing → Picking and Sending](../../reference/working-with/purchasing.md#picking-and-sending) and [Receiving](../../reference/working-with/purchasing.md#receiving).

Three things answer `200` and still go wrong:

- **A delivery made before the pick** expects `0` and cannot send. Delete it and make a new one after the pick.
- **Both ways of receiving on one transfer.** After `receiveInternal` the receiving store's delivery still expects the units. Close it uncounted, as in step 6.
- **A write under a read scope** stores nothing, on orders and on deliveries alike: read back after a write whose scope you are unsure of. See [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Related

- [Purchasing → Store Transfers](../../reference/working-with/purchasing.md#store-transfers) — the setup, the order, `pickInternal`, the send and both ways of receiving, with every refusal
- [Purchasing → Picking Rows](../../reference/working-with/purchasing.md#picking-rows) — `begin`, `finish` and `cancel` on a picking row, and the picking records
- [Orders → Dining Option and Store Transfer](../../reference/working-with/orders.md#dining-option-and-store-transfer) — `storeTransfer` on a trade order
- [Trade Orders & Fulfillment Examples → Picking Rows From an App of Your Own](orders.md#picking-rows-from-an-app-of-your-own) — a picking app on the rows of an ordinary order
- [Stock → Product Stock Across Locations](../../reference/working-with/stock.md#product-stock-across-locations) — the three figures of a stock level; [Logical Stocks and the Default Stock](../../reference/working-with/stock.md#logical-stocks-and-the-default-stock) — stocks
- [Stock & Inventory Guide → Stock Transfers](stock-inventory-guide.md#part-5-stock-transfers--moving-stock-between-logical-stocks) — moving stock between two stocks of one store
- [A Purchase Order from Draft to Goods Receipt](purchase-orders.md) — goods that come from a supplier
- [Methods and Actions](../../reference/methods-and-actions.md) — the three ways to run an action
- [Credentials → Scopes](../../reference/credentials.md#scope-names)
