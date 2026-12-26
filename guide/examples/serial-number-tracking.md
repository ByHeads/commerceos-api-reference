# Serial Number Tracking

Track individual units by serial number across stock, orders, and receipts.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **Full guide:** [Product Instances & Tracking Guide](./product-instances-tracking.md) covers all instance types, batch tracking, integration patterns, and field references.

**Scopes.** What a key needs for the requests of this page:

| Collection | To read | To write |
|---|---|---|
| `/v1/products` | `products:read` | `products:write` |
| `/v1/stock-adjustments` | `stock:read` | `stock:write` |
| `/v1/trade-orders` | `orders.sales:read` | `orders.sales:write` |
| `/v1/receipts` | `retail:read` | |

A stock adjustment and an order name products, places and agents: the key needs a scope that reads each (`products:read`, `geo:read`, and `supply-chains:read` for one that reaches the agents) beside the scope it writes under.

---

## How It Works

1. **Configure the product** with an instance type and serial number tracking
2. **Include `productInstances`** with a `serialNumber` on each transaction (stock adjustments, orders, etc.)
3. **Read back** the units on the document: a stock adjustment row carries `productInstances` in a plain read, an order line and a receipt line with `~with(productInstances)`

Stock adjustments, trade orders, and receipts use `productInstances` to carry per-unit detail. Stock transfers and stock count observations use `instances`; stock count items split the data across `expectedInstances`/`countedInstances`/`overageInstances`/`shortageInstances`. Stock transfer record item actions also expose `instances` for audit-trail visibility (read-only). The per-entry structure is the same in every case. When serial number tracking is enabled, send one entry per unit, each with its `serialNumber`. The API does not refuse a unit without one: the row or line is booked as sent, and the stock then holds units with an empty serial number. On a receipt the list is read-only. See the [full guide](./product-instances-tracking.md#part-4-working-with-product-instances-in-transactions) for transfer and count examples.

---

## 1. Enable Serial Number Tracking on a Product

**What must exist** before the requests of this page:

- a store with an address (here `com.example.storeId=oslo`);
- a stock place of that store (`com.example.id=oslo-store`);
- the stock adjustment reason named in the row (`restock`);
- the customer named on the order (`com.example.customerId=CUST-050`);
- a VAT class on the product, as in the body below. Without a VAT class the order is created and cannot be approved.

Set `instanceType` and `tracking` when creating or updating the product:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.sku": "ROUTER-AX6000" },
    "name": "WiFi Router AX6000",
    "instanceType": "Artifact",
    "tracking": {
      "serialNumberRegistration": ["IncomingTransactions", "OutgoingTransactions"],
      "serialNumberProperty": "Artifact::serialNumber"
    },
    "vatClass": { "identifiers": { "com.heads.cid": "vat-class-standard" } }
  }'
```

- **`instanceType`** — a plain string: `"Artifact"` for generic serial tracking, `"MobileDevice"` for phones/tablets (uses IMEI as serial number)
- **`serialNumberRegistration`** — an array of transaction scenarios where the till and the back office ask for the serial number: `"IncomingTransactions"` (stock receipts), `"OutgoingTransactions"` (sales), `"InternalTransactions"` (transfers, counts)
- **`serialNumberProperty`** — the qualified property name that holds the serial number: `"Artifact::serialNumber"` for Artifact, `"MobileDevice::imei"` for MobileDevice

> **See also:** [Setting Up Instance Types](./product-instances-tracking.md#part-2-setting-up-instance-types) for all instance types and configuration options.

---

## 2. Receive Stock with Serial Numbers

Each serial-tracked unit has `quantity: 1` and its own `serialNumber`. `oslo-store` is a stock place of the store, created beforehand; a store's identifier does not name a place.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.id": "recv-routers-001" },
    "timestamp": "2026-03-25T10:00:00Z",
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "ROUTER-AX6000" } },
        "place": { "identifiers": { "com.example.id": "oslo-store" } },
        "reason": { "identifiers": { "com.example.id": "restock" } },
        "productInstances": [
          { "quantity": 1, "serialNumber": "SN-AX6K-00001" },
          { "quantity": 1, "serialNumber": "SN-AX6K-00002" },
          { "quantity": 1, "serialNumber": "SN-AX6K-00003" }
        ]
      }
    ]
  }'
```

> **See also:** [Stock Adjustments with Serial-Tracked Instances](./product-instances-tracking.md#41-stock-adjustments-with-serial-tracked-instances)

---

## 3. Sell a Specific Unit by Serial Number

Reference the serial number in the order's `productInstances`:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "com.example.orderId": "ORD-2026-100" },
    "supplier": { "identifiers": { "com.example.storeId": "oslo" } },
    "customer": { "identifiers": { "com.example.customerId": "CUST-050" } },
    "sellers": [{ "identifiers": { "com.example.storeId": "oslo" } }],
    "currency": { "identifiers": { "currencyCode": "SEK" } },
    "items": [
      {
        "product": { "identifiers": { "com.example.sku": "ROUTER-AX6000" } },
        "productInstances": [{ "serialNumber": "SN-AX6K-00001" }]
      }
    ]
  }'
```

> **See also:** [Trade Orders with Serial-Tracked Items](./product-instances-tracking.md#43-trade-orders-with-serial-tracked-items)

To cancel one unit of a serialized line after approval, name it: `{"cancelItems": {"items": [{"identifiers": {…}, "productInstance": {"serialNumber": "SN-AX6K-00001"}}]}}` cancels that instance if it is `Committed` and leaves the rest of the line alone — see [Working with Orders → Cancel Items](../../reference/working-with/orders.md#cancel-items-cancelitems).

---

## 4. Read Back Instance Data

Read the units on the document: a stock adjustment row carries `productInstances` in a plain read, an order line and a receipt line with `~with(productInstances)`.

```bash
# On a stock adjustment: the units are in a plain read
GET /v1/stock-adjustments/com.example.id=recv-routers-001

# On a receipt
GET /v1/receipts/{receipt-key}~with(items~with(productInstances))

# On a trade order
GET /v1/trade-orders/com.example.orderId=ORD-2026-100~with(items~with(productInstances))
```

> **See also:** [Reading Instance Data](./product-instances-tracking.md#part-5-reading-instance-data)

---

## The `serialNumber` Field

`serialNumber` is a universal accessor that works across all instance types. You don't need to know whether the underlying property is `imei`, `Artifact::serialNumber`, or something else — `serialNumber` always maps to the right field.

| Instance Type | Underlying Property | `serialNumber` Maps To |
|---------------|--------------------|-----------------------|
| `Artifact` | `Artifact::serialNumber` | The artifact's serial number |
| `MobileDevice` | `MobileDevice::imei` | The device's IMEI |

> **See also:** [The serialNumber Field — A Universal Accessor](./product-instances-tracking.md#part-3-the-serialnumber-field--a-universal-accessor)

---

<a id="next-steps"></a>
## Related

- **[Batch tracking](./product-instances-tracking.md#23-configuring-batch-tracking)** — group units by production batch instead of (or in addition to) serial numbers
- **[MobileDevice + MobilePlan bundling](./product-instances-tracking.md#44-mobiledevice--mobileplan-bundling)** — sell phones with linked cellular plans
- **[Stock transfers with instances](./product-instances-tracking.md#45-stock-transfers-with-instances)** — move specific serial-tracked units between stocks
- **[Integration patterns](./product-instances-tracking.md#part-6-integration-patterns)** — WMS sync, e-commerce fulfillment, recall workflows
