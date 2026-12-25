# A Purchase Order from Draft to Goods Receipt

Two purchase orders to one supplier, taken from the first request to stock on the shelf. At the end the orders hold the terms, the delivery address and the instruction your setup gives them, the supplier's dates, freight, duty and a fixed exchange rate; one delivery has received both orders, with a corrected purchase price, and the goods are in the store's stock.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Working with Purchasing](../../reference/working-with/purchasing.md) | [Working with Orders](../../reference/working-with/orders.md) | [Exchange Rates](../../reference/working-with/exchange-rates.md) | [Examples Index](../examples.md)

---

## Before You Start

**The key.** Every request on this page was sent with one key that holds these scopes and has the receiving store as its `node` (see [API-key credentials](../../reference/credentials.md#api-key-credentials)):

| Scope | What it is for here |
|---|---|
| `orders.sales:write` | Create, change and approve the orders; freight, duty and the exchange rate (steps 2 to 7) |
| `deliveries:write` | Create, count and approve the delivery; the purchase price on a delivery line (steps 8 to 12) |
| `supply-chains:write` | The supplier instruction, the trade relationship and the order rule (step 1). It also reads the payment term on an order; a key that only places and receives orders takes `supply-chains:read` in its place |
| `suppliers:read`, `products:read` | The supplier and the products that the orders and the delivery name |
| `geo:write` | The currency that the orders name, and the currency pair and the rate (step 6). The two exchange rate collections are under `geo:write` for reading too; a key that places orders and keeps no rates takes `geo:read` |
| `stock:read` | The stock levels at the end (step 13) |

Two steps look at the organization of the key: fixing the exchange rate (step 6) and correcting a purchase price on a delivery line (step 11). A key without a `node` is refused in both. What a key reads of a delivery under a smaller scope set is in [The Scope Set for a Receiving Integration](../../reference/working-with/purchasing.md#the-scope-set-for-a-receiving-integration).

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| Your company | `com.example.companyId=OUR-COMPANY`, Nordic Home AB | `preferredCurrency` `SEK`: the currency it keeps its books in (see [Organization examples](organization.md)) |
| The receiving store | `com.example.storeId=DOWNTOWN` | The company as `owner` and one stock root |
| The supplier | `com.example.companyId=ACME-SUPPLIES`, a company in Denmark that invoices in DKK | A `main` address with its `countryCode`, Denmark here: the supplier's country gives each line its VAT rate |
| Three products | `com.example.sku=WIDGET`, `GADGET`, `LAMP` | A VAT class. The class and the supplier's country give each line its VAT rate, 25 % here: see [VAT](../../reference/working-with/vat.md) |
| Two payment terms | `com.example.termId=net-30`, `net-10` | A name |

No price list is involved: each order line carries its purchase price.

**No supplier owner reaches the store.** The guide rests on it: `supplierOwner` on `/v1/config/root-trade-relationship` is not set, or the company reads `"parent": null`. Reading that address takes the scope `config`; under the scopes of this guide it answers `404`. Under those scopes, read `GET /v1/trade-orders/{order}~just(relationship~just(customerAgent))` on a purchase order the store has placed: the `customerAgent` is the store where no supplier owner reaches it, and the company where one does. `"relationship": null` is an order without a relationship, or a key without `supply-chains:read`. A store that has placed no order has nothing to read here. With no supplier owner, the supplier instruction of 1a is issued by the store, and the orders are placed under the store's own relationship with the supplier, the one of 1b. Where a supplier owner reaches the store, the instruction a store's key creates is issued by the owner, and a store's order is placed under the relationship between the supplier and the owner and takes nothing from a relationship between the supplier and the store: make the relationship of 1b with the owner as `customerAgent`. See [What a New Purchase Order Takes, and from Where](../../reference/working-with/purchasing.md#what-a-new-purchase-order-takes-and-from-where).

---

## Step 1: What the Supplier's Orders Will Take

An order takes values that its request does not send from two places: the trade relationship between the supplier and the store, and the order rules that match its seller and buyer. Set both up once for a supplier. The rule of precedence is in [What a New Purchase Order Takes, and from Where](../../reference/working-with/purchasing.md#what-a-new-purchase-order-takes-and-from-where).

### 1a. A supplier instruction

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/supplier-instructions" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.instructionId": "standard"},
    "name": "Standard delivery instruction",
    "instructions": "Mark every parcel with our order number. Deliveries on weekdays 07-15.",
    "link": "https://example.com/supplier-manual.pdf"
  }]'
```

Response `200`. No `issuer` was sent, so it is the supplier owner of the key's organization. No supplier owner reaches this store, and the `issuer` is the node of the key, the store. A store's key under a company that is the supplier owner reads that company here:

```json
[{
  "@type": "supplier instruction",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.instructionId": "standard"},
  "name": "Standard delivery instruction",
  "instructions": "Mark every parcel with our order number. Deliveries on weekdays 07-15.",
  "link": "https://example.com/supplier-manual.pdf",
  "active": true,
  "issuer": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "DOWNTOWN"}, "name": "Downtown Store"},
  "isDefaultForNewSuppliers": false
}]
```

### 1b. The trade relationship between the supplier and the store

The relationship holds what the two parties have agreed: a payment term of 30 days, no more goods than ordered, and the instruction of 1a.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.relId": "DOWNTOWN-ACME"},
    "supplierAgent": {"identifiers": {"com.example.companyId": "ACME-SUPPLIES"}},
    "customerAgent": {"identifiers": {"com.example.storeId": "DOWNTOWN"}},
    "overdeliveryPolicy": "Reject",
    "defaultPaymentTerm": {"identifiers": {"com.example.termId": "net-30"}},
    "defaultSupplierInstruction": {"identifiers": {"com.example.instructionId": "standard"}}
  }]'
```

Response `200`, the relationship. The two delivery policies are not in a plain read. Ask for them:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=DOWNTOWN-ACME~just(underdeliveryPolicy,overdeliveryPolicy,defaultPaymentTerm,defaultSupplierInstruction)"
```

Response `200`. `underdeliveryPolicy` was not sent and reads its default:

```json
{
  "@type": "trade relationship",
  "underdeliveryPolicy": "LeaveOpen",
  "overdeliveryPolicy": "Reject",
  "defaultPaymentTerm": {"@type": "payment term", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.termId": "net-30"}, "name": "Net 30", "status": "Active"},
  "defaultSupplierInstruction": {"@type": "supplier instruction", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.instructionId": "standard"}, "name": "Standard delivery instruction", … }
}
```

What the policies do when the goods arrive is in step 12. The other members of a relationship are in [Customers → Trade Relationships](../../reference/working-with/customers.md#trade-relationships).

### 1c. An order rule

The goods of this supplier are to be delivered to the back door. An order rule with the supplier as seller and your company as buyer sets the delivery address; a rule whose buyer includes the company reaches the company's stores.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/order-rules" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.ruleId": "acme-goods-in"},
    "name": "Acme Supplies, goods in at the back door",
    "seller": {"include": [{"identifiers": {"com.example.companyId": "ACME-SUPPLIES"}}]},
    "buyer": {"include": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}]},
    "deliveryAddress": {"line1": "Kungsgatan 5, back door", "postalCode": "41119", "cityName": "Göteborg", "countryCode": "SE"}
  }]'
```

Response `200`. No `priority` was sent, and the rule is the tenant's first, so it reads `"10"`:

```json
[{
  "@type": "order rule",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.ruleId": "acme-goods-in"},
  "name": "Acme Supplies, goods in at the back door",
  "status": "Active",
  "priority": "10",
  "seller": {"@type": "agent condition", "include": [{"@type": "company", "identifiers": { … "com.example.companyId": "ACME-SUPPLIES"}, "name": "Acme Supplies"}], "exclude": []},
  "buyer": {"@type": "agent condition", "include": [{"@type": "company", "identifiers": { … "com.example.companyId": "OUR-COMPANY"}, "name": "Nordic Home AB"}], "exclude": []},
  "product": {"@type": "order rule product condition", "include": [], "exclude": []},
  "deliveryAddress": {"@type": "address", "line1": "Kungsgatan 5, back door", "postalCode": "41119", "cityName": "Göteborg", "countryCode": "SE"}
}]
```

The members of a rule and the refusals of a write, a `priority` that another rule holds among them, are in [Order Rules](../../reference/working-with/purchasing.md#order-rules).

---

## Step 2: Create the Orders

A purchase order is a trade order with the supplier as `supplier` and sole seller and the receiving store as `customer`. Two orders go to Acme Supplies: `PO-1` for widgets and gadgets, `PO-2` for lamps. Each line has an identifier of your own and its purchase price without VAT.

**Send `currency`.** An order without it is refused with `400` and is not created:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Missing or invalid member 'currency' of the input object. Expected object of type currency"
}
```

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.orderId": "PO-1"},
    "supplier": {"identifiers": {"com.example.companyId": "ACME-SUPPLIES"}},
    "sellers": [{"identifiers": {"com.example.companyId": "ACME-SUPPLIES"}}],
    "customer": {"identifiers": {"com.example.storeId": "DOWNTOWN"}},
    "currency": {"identifiers": {"currencyCode": "DKK"}},
    "requestedArrivalTime": "2027-01-11T07:00:00.000Z",
    "customersReference": "Spring range",
    "items": [
      {"identifiers": {"com.example.itemId": "PO-1-1"}, "product": {"identifiers": {"com.example.sku": "WIDGET"}}, "quantity": "10", "unitAmountExclVat": "40.00"},
      {"identifiers": {"com.example.itemId": "PO-1-2"}, "product": {"identifiers": {"com.example.sku": "GADGET"}}, "quantity": "5", "unitAmountExclVat": "120.00"}
    ]
  }]'
```

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.orderId": "PO-2"},
    "supplier": {"identifiers": {"com.example.companyId": "ACME-SUPPLIES"}},
    "sellers": [{"identifiers": {"com.example.companyId": "ACME-SUPPLIES"}}],
    "customer": {"identifiers": {"com.example.storeId": "DOWNTOWN"}},
    "currency": {"identifiers": {"currencyCode": "DKK"}},
    "requestedArrivalTime": "2027-01-11T07:00:00.000Z",
    "items": [
      {"identifiers": {"com.example.itemId": "PO-2-1"}, "product": {"identifiers": {"com.example.sku": "LAMP"}}, "quantity": "4", "unitAmountExclVat": "250.00"}
    ]
  }]'
```

Each answers `200` with the order in status `["New"]`. The answer of `PO-1`, shortened:

```json
[{
  "@type": "trade order",
  "identifiers": {"@type": "trade order identifiers", "key": "<key>", "com.example.orderId": "PO-1"},
  "timestamp": "<time>",
  "supplier": {"@type": "company", … "name": "Acme Supplies"},
  "customer": {"@type": "store", … "name": "Downtown Store"},
  "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "DKK"}},
  "invoiceAddresses": [],
  "deliveryAddresses": [{"@type": "address", "line1": "Kungsgatan 5, back door", "postalCode": "41119", "cityName": "Göteborg", "countryCode": "SE"}],
  "items": [
    {"@type": "trade order item", "identifiers": { … "com.example.itemId": "PO-1-1"}, "product": { … "name": "Widget" … }, "quantity": "10", "classification": "Goods", "totalAmount": "500", "unitAmountInclVat": "50", "discountAmountInclVat": "0", "vatPercentage": "25"},
    {"@type": "trade order item", "identifiers": { … "com.example.itemId": "PO-1-2"}, "product": { … "name": "Gadget" … }, "quantity": "5", "classification": "Goods", "totalAmount": "750", "unitAmountInclVat": "150", "discountAmountInclVat": "0", "vatPercentage": "25"}
  ],
  "status": ["New"],
  "totalAmount": "1250",
  "balanceAmount": "0",
  "requestedArrivalTime": "2027-01-11T07:00:00.000Z",
  "sellers": [{"@type": "company", … "name": "Acme Supplies"}],
  "customersReference": "Spring range"
}]
```

The delivery address is the order rule's. The terms and the policies are not in this answer; read what the order took:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1~just(status,paymentTerm,supplierInstruction,deliveryAddresses,underdeliveryPolicy,overdeliveryPolicy,requestedArrivalTime,totalAmount,totalAmountExclVat,items~just(identifiers,paymentTerm,overdeliveryPolicy,requestedArrivalTime))"
```

Response `200`:

```json
{
  "@type": "trade order",
  "status": ["New"],
  "paymentTerm": {"@type": "payment term", "identifiers": { … "com.example.termId": "net-30"}, "name": "Net 30", "status": "Active"},
  "supplierInstruction": {"@type": "supplier instruction", "identifiers": { … "com.example.instructionId": "standard"}, "name": "Standard delivery instruction", "instructions": "Mark every parcel with our order number. Deliveries on weekdays 07-15.", "link": "https://example.com/supplier-manual.pdf", "active": true, "issuer": { … }, "isDefaultForNewSuppliers": false},
  "deliveryAddresses": [{"@type": "address", "line1": "Kungsgatan 5, back door", "postalCode": "41119", "cityName": "Göteborg", "countryCode": "SE"}],
  "underdeliveryPolicy": "LeaveOpen",
  "overdeliveryPolicy": "Reject",
  "requestedArrivalTime": "2027-01-11T07:00:00.000Z",
  "totalAmount": "1250",
  "totalAmountExclVat": "1000",
  "items": [
    {"@type": "trade order item", "identifiers": { … "com.example.itemId": "PO-1-1"}, "paymentTerm": { … "name": "Net 30" … }, "overdeliveryPolicy": "Reject", "requestedArrivalTime": "2027-01-11T07:00:00.000Z"},
    {"@type": "trade order item", "identifiers": { … "com.example.itemId": "PO-1-2"}, "paymentTerm": { … "name": "Net 30" … }, "overdeliveryPolicy": "Reject", "requestedArrivalTime": "2027-01-11T07:00:00.000Z"}
  ]
}
```

| Value | Taken from |
|---|---|
| `paymentTerm` `Net 30`, `overdeliveryPolicy` `Reject`, `supplierInstruction` | The trade relationship (1b) |
| `deliveryAddresses` | The order rule (1c) |
| `requestedArrivalTime`, the prices | The request |

Each row reads the order's payment term, policy and date. `supplierInstruction` is read-only on the order. A relationship that has project references valid today also requires one of them on a new order: see [Project References on a Purchase Order](../../reference/working-with/purchasing.md#project-references-on-a-purchase-order).

---

## Step 3: The Supplier's Dates

The supplier confirms `PO-1` under its own number, for the day after the one you asked for. Write the confirmation on the order: `confirmedArrivalTime` is the date the supplier commits to, `expectedDepartureTime` when the goods leave the supplier and `expectedArrivalTime` when they are expected to arrive.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1" \
  -H "Content-Type: application/json" \
  -d '{
    "supplierConfirmed": true,
    "suppliersReference": "SO-88213",
    "confirmedArrivalTime": "2027-01-12T07:00:00.000Z",
    "expectedDepartureTime": "2027-01-08T12:00:00.000Z",
    "expectedArrivalTime": "2027-01-12T07:00:00.000Z"
  }'
```

Response `200`, the order. A date written on the order is set on every row. The gadgets are confirmed for a week later, so that row gets dates of its own:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-order-items/com.example.itemId=PO-1-2" \
  -H "Content-Type: application/json" \
  -d '{
    "confirmedArrivalTime": "2027-01-19T07:00:00.000Z",
    "expectedArrivalTime": "2027-01-19T07:00:00.000Z"
  }'
```

Response `200`, the row. Read the order and its rows:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1~just(supplierConfirmed,suppliersReference,requestedArrivalTime,confirmedArrivalTime,expectedDepartureTime,expectedArrivalTime,items~just(identifiers,requestedArrivalTime,confirmedArrivalTime,expectedDepartureTime,expectedArrivalTime))"
```

Response `200`. The order reads the earliest of its rows' dates:

```json
{
  "@type": "trade order",
  "supplierConfirmed": true,
  "suppliersReference": "SO-88213",
  "requestedArrivalTime": "2027-01-11T07:00:00.000Z",
  "confirmedArrivalTime": "2027-01-12T07:00:00.000Z",
  "expectedDepartureTime": "2027-01-08T12:00:00.000Z",
  "expectedArrivalTime": "2027-01-12T07:00:00.000Z",
  "items": [
    {"@type": "trade order item", "identifiers": { … "com.example.itemId": "PO-1-1"},
     "requestedArrivalTime": "2027-01-11T07:00:00.000Z", "confirmedArrivalTime": "2027-01-12T07:00:00.000Z",
     "expectedDepartureTime": "2027-01-08T12:00:00.000Z", "expectedArrivalTime": "2027-01-12T07:00:00.000Z"},
    {"@type": "trade order item", "identifiers": { … "com.example.itemId": "PO-1-2"},
     "requestedArrivalTime": "2027-01-11T07:00:00.000Z", "confirmedArrivalTime": "2027-01-19T07:00:00.000Z",
     "expectedDepartureTime": "2027-01-08T12:00:00.000Z", "expectedArrivalTime": "2027-01-19T07:00:00.000Z"}
  ]
}
```

A later write of a date on the order replaces the rows' own, so write the order first and the rows after it. The dates stay writable after the approval. `supplierConfirmed` records that the supplier has confirmed the order: "Whether the supplier has confirmed the order, letting the receiver accept the delivery wholesale instead of counting each item." The delivery of step 8 is made, counted and approved by the same requests for the confirmed order and for the other. A write of the order's dates, references, notes or `supplierConfirmed`, or of a date or a note on one of its lines, does not move the order in `/v1/trade-orders/after/<time>` or in the finder's `modifiedTag`: a system that follows orders by time does not see this step. Lines added, priced or removed, the status actions, the address actions and a payment move it; the list is in [Pulling Changes, step 1](../pulling-changes.md#step-1--pick-the-route-and-its-mode) ([gotcha 128](../../reference/common-gotchas.md#128-a-write-of-an-orders-dates-or-references-alone-does-not-move-it-in-after)). The rule in full, with the refusal for a value that is no date, is in [The Four Dates](../../reference/working-with/orders.md#the-four-dates).

---

## Step 4: A Payment Term for One Order

The lamps are bought at 10 days. A term written on the order replaces what the order took from the relationship:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-2" \
  -H "Content-Type: application/json" \
  -d '{"paymentTerm": {"identifiers": {"com.example.termId": "net-10"}}}'
```

Response `200`, the order. The row follows, because it held the order's previous term:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-2~just(paymentTerm,items~just(paymentTerm))"
```

```json
{
  "@type": "trade order",
  "paymentTerm": {"@type": "payment term", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.termId": "net-10"}, "name": "Net 10", "status": "Active"},
  "items": [
    {"@type": "trade order item", "paymentTerm": {"@type": "payment term", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.termId": "net-10"}, "name": "Net 10", "status": "Active"}}
  ]
}
```

Read back what the order names: a term reference that names nothing creates a term with nothing but the identifier, and under `orders.sales:write` without `supply-chains:read` the write answers `200` and is not stored. The delivery term, the two contact persons, the carrier and a policy on one row are written the same way: see [Policies, Terms and Contacts](../../reference/working-with/orders.md#policies-terms-and-contacts).

---

## Step 5: Freight and Duty

The supplier charges 300 DKK freight for `PO-1`, and the goods carry 5 % duty. Enter both when the lines are final: a cost is spread over the rows the order has at that moment. An identifier of your own on each cost makes the request safe to send twice.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1/actions" \
  -H "Content-Type: application/json" \
  -d '{"addManualFreight": {"identifiers": {"com.example.costId": "PO-1-FREIGHT"}, "amount": "300.00", "distribution": "ByQuantity"}}'
```

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1/actions" \
  -H "Content-Type: application/json" \
  -d '{"addManualDuty": {"identifiers": {"com.example.costId": "PO-1-DUTY"}, "percentage": "5"}}'
```

Each answers `200`:

```json
{"@type": "trade order actions"}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1~just(costs~just(identifiers,amount,percentage,distribution),totalFreightAmount,totalDutyAmount,totalAmount,totalAmountExclVat)"
```

Response `200`:

```json
{
  "@type": "trade order",
  "costs": [
    {"@type": "fixed manual freight", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.costId": "PO-1-FREIGHT"}, "amount": "300", "percentage": null, "distribution": "ByQuantity"},
    {"@type": "manual duty", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.costId": "PO-1-DUTY"}, "amount": null, "percentage": "5", "distribution": "ByPrice"}
  ],
  "totalFreightAmount": "300",
  "totalDutyAmount": "50",
  "totalAmount": "1250",
  "totalAmountExclVat": "1000"
}
```

The duty is 5 % of the 1000 without VAT. The costs stand beside the order's totals and are not part of them. The kinds of freight, `removeManualCost` and the refusals are in [Freight and Duty](../../reference/working-with/orders.md#freight-and-duty). Freight and duty that are known only when the goods arrive are entered on the delivery with the same actions: see [Freight and Duty on a Delivery](../../reference/working-with/purchasing.md#freight-and-duty-on-a-delivery).

---

## Step 6: The Exchange Rate

The orders are in DKK and the company keeps its books in SEK. An order reads the rate of the company's exchange rate journal, and a rate can be fixed on one order. While the journal holds no rate for the two currencies, an order reads none:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1~just(fixedExchangeRate,exchangeRate)"
```

```json
{"@type": "trade order", "fixedExchangeRate": false, "exchangeRate": null}
```

### 6a. The pair and a rate

A pair is made once for two currencies. Read `/v1/fx-pairs` first: a second pair for the same two currencies makes every write of an order's rate fail, and a pair cannot be deleted. Make the pair before you fix a rate on any order in the two currencies: fixing a rate where no pair exists makes one, and the pair you post afterwards is then the second.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/fx-pairs" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.fxId": "DKK-SEK"},
    "base": {"identifiers": {"currencyCode": "DKK"}},
    "quote": {"identifiers": {"currencyCode": "SEK"}}
  }]'
```

Response `200`:

```json
[{
  "@type": "fx pair",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.fxId": "DKK-SEK"},
  "base": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "DKK"}},
  "quote": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}}
}]
```

The rate is the company's: 1 DKK is 1.52 SEK from the first of December.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/fx-rates" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.fxId": "DKK-SEK-2026-12"},
    "pair": {"identifiers": {"com.example.fxId": "DKK-SEK"}},
    "entity": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
    "rate": "1.52",
    "effectiveFrom": "2026-12-01"
  }]'
```

Response `200`:

```json
[{
  "@type": "fx rate",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.fxId": "DKK-SEK-2026-12"},
  "pair": {"@type": "fx pair", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.fxId": "DKK-SEK"}},
  "entity": {"@type": "company", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.companyId": "OUR-COMPANY"}, "name": "Nordic Home AB"},
  "rate": "1.52",
  "effectiveFrom": "2026-12-01"
}]
```

The same read of the order then answers the journal's rate:

```json
{"@type": "trade order", "fixedExchangeRate": false, "exchangeRate": "1.52"}
```

### 6b. A rate fixed on one order

The currency for `PO-1` is bought ahead at 1.49. A number written to `exchangeRate` fixes it:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1" \
  -H "Content-Type: application/json" \
  -d '{"exchangeRate": "1.49"}'
```

Response `200`, the order. The two orders then read:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1~just(fixedExchangeRate,exchangeRate)"
```

```json
{"@type": "trade order", "fixedExchangeRate": true, "exchangeRate": "1.49"}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-2~just(fixedExchangeRate,exchangeRate)"
```

```json
{"@type": "trade order", "fixedExchangeRate": false, "exchangeRate": "1.52"}
```

`PO-2` follows the journal and reads a later rate when one takes effect; `PO-1` keeps `1.49` until `null` is written to it.

**The rate is that of the key's organization.** The store's key reads and writes the rate of its company. The same `PATCH` with a key that has no `node` is refused with `400`, and that key reads `null`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "The exchange rate is set from the perspective of an organization; this credential is bound to none."
}
```

The journal, a rate changed or removed, and the other refusals are in [Exchange Rates](../../reference/working-with/exchange-rates.md).

---

## Step 7: Approve the Orders

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1/actions" \
  -H "Content-Type: application/json" \
  -d '{"tryApprove": true}'
```

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-2/actions" \
  -H "Content-Type: application/json" \
  -d '{"tryApprove": true}'
```

Each answers `200`:

```json
{"@type": "trade order actions"}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1~just(status)"
```

```json
{"@type": "trade order", "status": ["Committed"]}
```

Approving a purchase order moves no stock. From here on the lines and their prices are fixed on the order; the dates, the delivery policies and the costs stay writable.

Sending the approved order to the supplier by e-mail is the action `sendDocumentEmail`, which renders the order with a template of your tenant: see [E-mailing an Order](../../reference/working-with/orders.md#e-mailing-an-order).

---

## Step 8: One Delivery for Both Orders

The lorry brings both orders on one delivery note, `DN-4711`. A delivery is made from whole orders with `receiver` and `actions.addItemsFromOrder`; it takes its sender and its currency from the orders. Send an identifier of your own, and the supplier's delivery note number as `sendersId`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/deliveries" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.deliveryId": "GR-1", "sendersId": "DN-4711"},
    "receiver": {"identifiers": {"com.example.storeId": "DOWNTOWN"}},
    "actions": {"addItemsFromOrder": [
      {"order": {"identifiers": {"com.example.orderId": "PO-1"}}},
      {"order": {"identifiers": {"com.example.orderId": "PO-2"}}}
    ]}
  }]'
```

Response `200`. One line for each committed order row, each expecting what was ordered, with nothing received:

```json
[{
  "@type": "delivery",
  "identifiers": {"@type": "delivery identifiers", "key": "<key>", "sendersId": "DN-4711", "com.example.deliveryId": "GR-1"},
  "timestamp": "<time>",
  "sender": {"@type": "company", … "name": "Acme Supplies"},
  "receiver": {"@type": "store", … "name": "Downtown Store"},
  "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "DKK"}},
  "status": ["New"],
  "discrepancy": ["ZeroDelivery"],
  "items": [
    {"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<widget line>"}, "product": { … "name": "Widget" … }, "quantity": "0", "expectedQuantity": "10", "remainingQuantity": "10", "status": ["New"], "discrepancy": ["ZeroDelivery"]},
    {"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<gadget line>"}, "product": { … "name": "Gadget" … }, "quantity": "0", "expectedQuantity": "5", "remainingQuantity": "5", "status": ["New"], "discrepancy": ["ZeroDelivery"]},
    {"@type": "delivery item", "identifiers": {"@type": "common identifiers", "key": "<lamp line>"}, "product": { … "name": "Lamp" … }, "quantity": "0", "expectedQuantity": "4", "remainingQuantity": "4", "status": ["New"], "discrepancy": ["ZeroDelivery"]}
  ],
  "actions": {"@type": "delivery actions"}
}]
```

Keep the `key` of each line: a line is counted by it. `orders` on the delivery lists both orders (`~with(orders)`).

Two refusals belong to this step:

- **An order that is not approved.** With `PO-2` still `New` the request answers `409`, and no delivery is created. The order is named by its own number, or by its key when it has none:

  ```json
  {
    "@type": "state conflict",
    "error": "The request conflicts with the current state of the resource.",
    "details": "Order <key of PO-2> has nothing left to deliver."
  }
  ```

- **A second delivery for the same rows.** An order row sits on one open delivery at a time. While `GR-1` is `New`, a `POST /v1/deliveries` with `"order"` naming `PO-1` fails with a server error whose `details` reads `Order row Widget is already on open delivery <delivery>.`, and creates nothing. Do not retry it: it fails the same way while `GR-1` is open. A delivery made by mistake is deleted while it is `New`: `DELETE /v1/deliveries/{id}` answers `200` with `"deletedCount": 1`.

The other refusals of `addItemsFromOrder`, an order of another supplier, receiver or currency among them, are in [One Delivery for Several Orders](../../reference/working-with/purchasing.md#one-delivery-for-several-orders).

---

## Step 9: The Arrival

The goods are at the back door and nobody has counted them yet. `registerArrival` stamps the time; `true` stamps the current time.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=GR-1/actions" \
  -H "Content-Type: application/json" \
  -d '{"registerArrival": "2027-01-12T07:40:00.000Z"}'
```

Response `200`:

```json
{"@type": "delivery actions"}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=GR-1~just(status,actualArrivalTime,isArrivalRegistered,approvalTime)"
```

```json
{"@type": "delivery", "status": ["New"], "actualArrivalTime": "2027-01-12T07:40:00.000Z", "isArrivalRegistered": true, "approvalTime": null}
```

Nothing has moved in stock. `GET /v1/deliveries~where(isArrivalRegistered=true)` lists the deliveries that have arrived and are not yet received.

---

## Step 10: The Count

Write the received quantity on each line, by the line's key. The count finds 12 widgets where 10 were ordered, and the gadgets came on the same lorry.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/delivery-items/<widget line>" \
  -H "Content-Type: application/json" \
  -d '{"quantity": "12"}'
```

Response `200`, the line:

```json
{
  "@type": "delivery item",
  "identifiers": {"@type": "common identifiers", "key": "<widget line>"},
  "product": {"@type": "product", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.sku": "WIDGET"}, "name": "Widget", "gtin": [], "status": "Active"},
  "quantity": "12",
  "expectedQuantity": "10",
  "remainingQuantity": "0",
  "status": ["New"],
  "discrepancy": ["Overdelivery"]
}
```

The same `PATCH` with `{"quantity": "5"}` on the gadget line and `{"quantity": "4"}` on the lamp line answers `200`, and both lines read `"discrepancy": ["None"]`. A count can be written again as long as the delivery is `New`. Quantities are in base units, and a serial- or batch-tracked product is received by `quantity` like any other.

---

## Step 11: A Corrected Purchase Price

The delivery note prices the lamps at 240, not the 250 of the order. The receiving organization writes the price on the delivery line while the line is `New`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/delivery-items/<lamp line>" \
  -H "Content-Type: application/json" \
  -d '{"unitAmountExclVat": "240"}'
```

Response `200`, the line with `"unitAmountExclVat": "240"`. The amounts of the lines are not in a plain read:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=GR-1/items~just(product~just(name),quantity,expectedQuantity,discrepancy,unitAmountExclVat,unitAmountInclVat,vatPercentage,totalAmount)"
```

Response `200`:

```json
[
  {"@type": "delivery item", "product": {"@type": "product", "name": "Widget"}, "quantity": "12", "expectedQuantity": "10", "discrepancy": ["Overdelivery"], "unitAmountExclVat": "40", "unitAmountInclVat": "50", "vatPercentage": "25", "totalAmount": "600"},
  {"@type": "delivery item", "product": {"@type": "product", "name": "Gadget"}, "quantity": "5", "expectedQuantity": "5", "discrepancy": ["None"], "unitAmountExclVat": "120", "unitAmountInclVat": "150", "vatPercentage": "25", "totalAmount": "750"},
  {"@type": "delivery item", "product": {"@type": "product", "name": "Lamp"}, "quantity": "4", "expectedQuantity": "4", "discrepancy": ["None"], "unitAmountExclVat": "240", "unitAmountInclVat": "300", "vatPercentage": "25", "totalAmount": "1200"}
]
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=GR-1~just(status,discrepancy,totalAmount,totalAmountExclVat)"
```

```json
{"@type": "delivery", "status": ["New"], "discrepancy": ["Overdelivery"], "totalAmount": "2550", "totalAmountExclVat": "2040"}
```

The totals are the lines as counted. `null` written to `unitAmountExclVat` restores the order's price. Two refusals, both `400`:

| Request | `details` |
|---|---|
| The write by a key that has no `node` | `The unit price is set from the perspective of an organization; this credential is bound to none.` |
| A negative amount | `A unit price cannot be negative.` |

The others are in [The Purchase Price on a Delivery Line](../../reference/working-with/purchasing.md#the-purchase-price-on-a-delivery-line).

---

## Step 12: Approve the Delivery

`approve` posts what was counted. Nothing moves before it, and it is final for the delivery.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=GR-1/actions" \
  -H "Content-Type: application/json" \
  -d '{"approve": true}'
```

Response `409`. The widget line holds 12 against 10 ordered, and the order took `overdeliveryPolicy` `Reject` from the trade relationship in step 2:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "This delivery overdelivers and the order's overdelivery policy rejects it."
}
```

Nothing was posted for any line, and the delivery still reads `"status": ["New"]`. There are two ways on. The surplus is accepted by writing `"overdeliveryPolicy": "Accept"` on the order: its rows take the policy, the same `approve` answers `200` and the 12 are in stock. Here the two extra widgets go back with the driver, so the count is corrected:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/delivery-items/<widget line>" \
  -H "Content-Type: application/json" \
  -d '{"quantity": "10"}'
```

Response `200`, the line with `"quantity": "10"` and `"discrepancy": ["None"]`. The same `approve` again answers `200`:

```json
{"@type": "delivery actions"}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/deliveries/com.example.deliveryId=GR-1~just(status,discrepancy,actualArrivalTime,isArrivalRegistered,approvalTime,totalAmount,totalAmountExclVat)"
```

Response `200`:

```json
{
  "@type": "delivery",
  "status": ["Delivered"],
  "discrepancy": ["None"],
  "actualArrivalTime": "2027-01-12T07:40:00.000Z",
  "isArrivalRegistered": false,
  "approvalTime": "<time of the approval>",
  "totalAmount": "2450",
  "totalAmountExclVat": "1960"
}
```

The arrival registered in step 9 is kept, and `isArrivalRegistered` reads `false` once the delivery is approved. An approved delivery takes no more counts: a `PATCH` of a line's `quantity` answers `409` with `The received quantity can only be changed while the delivery item is New.`

An approval is also refused with `409` when a row's order row was cancelled on its order, was received on another delivery or sits on another open delivery. The sentences, and what to do with such rows, are in [Delivery Actions](../../reference/working-with/purchasing.md#delivery-actions) and [Safe Receiving](../../reference/working-with/purchasing.md#safe-receiving).

---

## Step 13: What the Orders and the Stock Read

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1~just(status,deliveryDiscrepancy,deliveries~just(identifiers,status),items~just(identifiers,status,statusDetails))"
```

Response `200`:

```json
{
  "@type": "trade order",
  "status": ["Fulfilled"],
  "deliveryDiscrepancy": ["None"],
  "deliveries": [
    {"@type": "delivery", "identifiers": {"@type": "delivery identifiers", "key": "<key>", "sendersId": "DN-4711", "com.example.deliveryId": "GR-1"}, "status": ["Delivered"]}
  ],
  "items": [
    {"@type": "trade order item", "identifiers": { … "com.example.itemId": "PO-1-1"}, "status": ["Fulfilled"], "statusDetails": [{"@type": "trade order status detail", "quantity": "10", "status": "Fulfilled"}]},
    {"@type": "trade order item", "identifiers": { … "com.example.itemId": "PO-1-2"}, "status": ["Fulfilled"], "statusDetails": [{"@type": "trade order status detail", "quantity": "5", "status": "Fulfilled"}]}
  ]
}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-2~just(status,deliveryDiscrepancy,totalAmount,deliveries~just(identifiers,status))"
```

Response `200`. The price corrected in step 11 is on the delivery; the order keeps the total it was placed at, 4 × 312.50:

```json
{
  "@type": "trade order",
  "status": ["Fulfilled"],
  "deliveryDiscrepancy": ["None"],
  "totalAmount": "1250",
  "deliveries": [
    {"@type": "delivery", "identifiers": {"@type": "delivery identifiers", "key": "<key>", "sendersId": "DN-4711", "com.example.deliveryId": "GR-1"}, "status": ["Delivered"]}
  ]
}
```

The goods are in the store's stock. One product's level at the store:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=WIDGET/stockLevels~where(location/identifiers/com.example.storeId=DOWNTOWN)~just(totalQuantity,availableQuantity)"
```

```json
[{"@type": "stock level assignment", "totalQuantity": "10", "availableQuantity": "10"}]
```

The same read answers `"5"` and `"5"` for `GADGET`, and `"4"` and `"4"` for `LAMP`.

Goods that have to go back after the receipt are a return made from the delivery: see [Returns](../../reference/working-with/purchasing.md#returns).

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The supplier instruction `standard` (1a) | Cannot be removed through the API. `DELETE /v1/supplier-instructions/com.example.instructionId=standard` keeps it, with `"active": false`, and a relationship that names it keeps naming it: see [Supplier Instructions](../../reference/working-with/purchasing.md#supplier-instructions) |
| The trade relationship `DOWNTOWN-ACME` (1b) | Cannot be removed through the API. `DELETE /v1/trade-relationships/com.example.relId=DOWNTOWN-ACME` answers `409` unless the supplier is a manufacturer: see [Deleting a Trade Relationship](../../reference/working-with/customers.md#deleting-a-trade-relationship) |
| The order rule `acme-goods-in` (1c) | `DELETE /v1/order-rules/com.example.ruleId=acme-goods-in`. The rule is removed: see [Order Rules](../../reference/working-with/purchasing.md#order-rules) |
| The orders `PO-1` and `PO-2`, with their dates and terms (steps 2 to 4 and 7) | Cannot be removed through the API. `DELETE /v1/trade-orders/com.example.orderId=PO-1` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the order stays; on an order that is received whole `tryCancel` and `cancelRemainder` answer `400`: see [Cancelling, and Closing the Rest of a Partly Received Order](../../reference/working-with/purchasing.md#cancelling-and-closing-the-rest-of-a-partly-received-order) |
| The freight and the duty on `PO-1` (step 5) | `PATCH /v1/trade-orders/com.example.orderId=PO-1/actions` with `{"removeManualCost": {"identifiers": {"com.example.costId": "PO-1-FREIGHT"}}}`, and the same with `PO-1-DUTY`: see [Freight and Duty](../../reference/working-with/orders.md#freight-and-duty) |
| The currency pair `DKK-SEK` (6a) | Cannot be removed through the API. `DELETE /v1/fx-pairs/com.example.fxId=DKK-SEK` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the pair stays: see [Currency Pairs](../../reference/working-with/exchange-rates.md#currency-pairs) |
| The rate `DKK-SEK-2026-12` (6a) | `DELETE /v1/fx-rates/com.example.fxId=DKK-SEK-2026-12`. The rate is removed, and an order that followed it reads `"exchangeRate": null` again: see [Changing and Removing a Rate](../../reference/working-with/exchange-rates.md#changing-and-removing-a-rate) |
| The rate fixed on `PO-1` (6b) | `PATCH /v1/trade-orders/com.example.orderId=PO-1` with `{"exchangeRate": null}`. The order follows the journal again: see [The Exchange Rate of an Order](../../reference/working-with/exchange-rates.md#the-exchange-rate-of-an-order) |
| The delivery `GR-1`, approved (steps 8 to 12) | Cannot be removed through the API. `DELETE /v1/deliveries/com.example.deliveryId=GR-1` answers `409` `Approved deliveries cannot be removed.` A delivery is deleted while it is `New` only: see [What Can Be Changed, and When](../../reference/working-with/purchasing.md#what-can-be-changed-and-when) |
| 10 widgets, 5 gadgets and 4 lamps in the store's stock (step 12) | A return to the supplier, made from the delivery: `POST /v1/returns` with `[{"delivery": {"identifiers": {"com.example.deliveryId": "GR-1"}}}]` makes a `New` return with a line for each delivered line. A return takes `returns:write`, which the key of this guide does not hold. Each line then takes a `reason`, and `execute` on the return takes the units out of the store's stock; an order that is returned whole reads `["ReturnFulfilled"]`. The return itself stays. See [Returns](../../reference/working-with/purchasing.md#returns) for the return's own steps |

A `DELETE` answers `200` for nearly every address, whatever it did: see [gotcha 105](../../reference/common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

---

## What Can Go Wrong

| Step | Status | Message | Cause |
|---|---|---|---|
| 2 | `400` | `Missing or invalid member 'currency' of the input object. Expected object of type currency` | A new order without `currency` |
| 2 | `400` | `Could not establish an identity of type currency from the data included in the "currency" member of the input object` | The key holds no `geo` scope and does not reach the currency |
| 2 | `400` | (see the page linked) | The trade relationship has project references valid today and the order names none: [Project References on a Purchase Order](../../reference/working-with/purchasing.md#project-references-on-a-purchase-order) |
| 4 | `200` | (none) | A payment term written without `supply-chains:read` beside the order scope is not stored. Read it back |
| 6 | `400` | `The exchange rate is set from the perspective of an organization; this credential is bound to none.` | `exchangeRate` written by a key without a `node` |
| 6 | `400` | `Could not fix the exchange rate: Ambiguous FX pair.` | Two pairs exist for the two currencies: [Exchange Rates → Pitfalls](../../reference/working-with/exchange-rates.md#pitfalls) |
| 8 | `409` | `Order <order> has nothing left to deliver.` | `addItemsFromOrder` names an order that is not approved, or one that is received in full |
| 8 | `400` | `Invalid trade order match. Must match exactly one existing trade order.` | The order is not there, or the key holds no order scope: [One Delivery for Several Orders](../../reference/working-with/purchasing.md#one-delivery-for-several-orders) |
| 11 | `400` | `The unit price is set from the perspective of an organization; this credential is bound to none.` | The purchase price written by a key without a `node` |
| 11 | `400` | `A unit price cannot be negative.` | A negative `unitAmountExclVat` |
| 12 | `409` | `This delivery overdelivers and the order's overdelivery policy rejects it.` | A line counted above what was ordered, under `overdeliveryPolicy` `Reject` |
| 12 | `409` | `1 row(s) were changed or cancelled on their order. Remove them.` | The order was cancelled while its delivery was open. Delete the delivery, or remove the rows |
| 12 | `409` | `The received quantity can only be changed while the delivery item is New.` | A count written after the approval |

A write under a read scope answers `200` and stores nothing, on orders and on deliveries alike: read back after a write whose scope you are unsure of. See [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Related

- [Working with Purchasing](../../reference/working-with/purchasing.md) — purchase orders, deliveries and returns in full: the four shapes of a delivery, a receipt in one request, closing the rest of a partly received order
- [Order Rules and Supplier Instructions](../../reference/working-with/purchasing.md#order-rules-and-supplier-instructions) — the members and refusals of both collections
- [Working with Orders → The Four Dates](../../reference/working-with/orders.md#the-four-dates), [Policies, Terms and Contacts](../../reference/working-with/orders.md#policies-terms-and-contacts), [Freight and Duty](../../reference/working-with/orders.md#freight-and-duty), [E-mailing an Order](../../reference/working-with/orders.md#e-mailing-an-order)
- [Exchange Rates](../../reference/working-with/exchange-rates.md) — pairs, the journal of rates, the rate of an order and of a return
- [Replenishment and Order Proposals](../../reference/working-with/replenishment.md) — purchase orders placed from order proposals
- [Customers → Trade Relationships](../../reference/working-with/customers.md#trade-relationships) — the relationship's members, project references included
- [Credentials → Scopes](../../reference/credentials.md#scope-names)
- [Common Gotchas 52–55](../../reference/common-gotchas.md#52-a-second-open-delivery-on-an-order-row-is-refused) — the four purchasing pitfalls
