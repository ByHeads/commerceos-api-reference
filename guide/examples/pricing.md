# Pricing Examples

Curl examples for prices (net or including VAT), currencies, and VAT classes.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> `com.heads.id=ourcompany` stands for your own company. Read its identifiers with
> `GET /v1/company~just(identifiers,name)` and use one of them. The read takes `org:read` and answers
> the company the key is bound to. A key bound to a store, or to no organization, reads `null` there,
> and a store's key does not read its company at `GET /v1/store` either: the identifier then comes from
> whoever holds a key bound to the company.

> **See also:** [Examples Index](../examples.md) | [Reference Documentation](../../reference/)

**Scopes.** What a key needs for the requests of this page:

| Collection | To read | To write |
|---|---|---|
| `/v1/prices` | `prices.sales:read`, `prices.purchase:read` or `prices:read` | `prices:write` |
| `/v1/price-change-reasons` | `prices:read` | `prices:write` |
| `/v1/products` | `products:read` | `products:write` |
| `/v1/trade-orders` | `orders.sales:read` | |
| `/v1/currencies` (and `/v1/countries`, `/v1/fx-pairs`, `/v1/fx-rates`) | `geo:write` | `geo:write` |
| `/v1/currency-denominations` | `pos:read` | `pos:write` |
| `/v1/vat-classes`, `/v1/vat-areas` and the other VAT collections (rules, rate defaults, registrations) | `products:read` | `products:write` |
| `/v1/company` | `org:read` | |

There is no `/v1/currencies` route under `geo:read`: a key needs `geo:write` also to list currencies.

A price keeps only the references the key reaches: `products:read` for its `products`, `geo:read` for its `currency`, and a scope that reaches the agents (`org:read` for your own company and stores, `customers:read` for customers and customer groups) for `sellers` and `buyers`. A reference the key does not reach is dropped, and the write still answers `201` or `200`: under `prices:write` alone a price is stored for no product, no seller and no buyer, in USD, so a price meant for one customer is a price for everybody. Read `sellers`, `buyers`, `currency` and `~with(products)` back after the first write under a new key.

---

## Prices

```bash
# List all prices
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices"

# Get prices for a product
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/prices"

# Get prices with currency info
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices~with(currency)~take(20)"

# Create a price
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/prices" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.priceId": "PRICE-001"},
    "products": [{"identifiers": {"com.example.sku": "SKU-001"}}],
    "sellers": [{"identifiers": {"com.heads.id": "ourcompany"}}],
    "amount": "199.00",
    "currency": {"identifiers": {"currencyCode": "SEK"}}
  }'

# A consumer price: 199 kr on the shelf, VAT included. The net is derived at sale time
# from the product's VAT rate, so the shelf price survives a rate change
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/prices" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.priceId": "PRICE-010"},
    "products": [{"identifiers": {"com.example.sku": "SKU-010"}}],
    "sellers": [{"identifiers": {"com.heads.id": "ourcompany"}}],
    "amount": "199.00",
    "includesTax": true,
    "currency": {"identifiers": {"currencyCode": "SEK"}}
  }'

# A net price (the default): 159.20 excl. VAT, 199.00 on the shelf at 25 %
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/prices" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.priceId": "PRICE-011"},
    "products": [{"identifiers": {"com.example.sku": "SKU-011"}}],
    "sellers": [{"identifiers": {"com.heads.id": "ourcompany"}}],
    "amount": "159.20",
    "currency": {"identifiers": {"currencyCode": "SEK"}}
  }'

# Switch an existing price to the gross basis: give the gross amount in the same request
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-011" \
  -H "Content-Type: application/json" \
  -d '{"amount": "199.00", "includesTax": true}'

# Every price in the gross basis
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices~where(includesTax=true)~with(products)~take(100)"

# Create price with validity period
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/prices" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.priceId": "PRICE-002"},
    "products": [{"identifiers": {"com.example.sku": "SKU-001"}}],
    "sellers": [{"identifiers": {"com.heads.id": "ourcompany"}}],
    "amount": "149.00",
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "from": "2024-12-01T00:00:00Z",
    "to": "2024-12-31T23:59:59Z"
  }'

# Create price with buyer restriction (individual customer)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/prices" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.priceId": "PRICE-003"},
    "products": [{"identifiers": {"com.example.sku": "SKU-001"}}],
    "sellers": [{"identifiers": {"com.heads.id": "ourcompany"}}],
    "buyers": [{"identifiers": {"com.example.customerId": "CUST-001"}}],
    "amount": "179.00",
    "currency": {"identifiers": {"currencyCode": "SEK"}}
  }'

# Create price for a customer group (serves every member of the group)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/prices" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.priceId": "PRICE-004"},
    "products": [{"identifiers": {"com.example.sku": "SKU-001"}}],
    "sellers": [{"identifiers": {"com.heads.id": "ourcompany"}}],
    "buyers": [{"identifiers": {"com.example.groupId": "wholesale-customers"}}],
    "amount": "150.00",
    "currency": {"identifiers": {"currencyCode": "SEK"}}
  }'

# List a "price list": every price whose buyer is the group. The identifier goes directly
# under buyers/ - buyers/identifiers/... matches nothing. Do not tag prices with a shared
# identifier value: every identifier value names exactly one price
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices~where(buyers/com.example.groupId=wholesale-customers)~with(products,buyers)~take(100)"

# Update price
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-001" \
  -H "Content-Type: application/json" \
  -d '{"amount": "189.00"}'

# Move a price's validity window (both bounds in one call, applied atomically)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-002" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-06-04T05:00:00Z",
    "to": "2026-06-16T21:59:00Z"
  }'

# Lift the expiry; the price stays valid indefinitely from its existing start
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-002" \
  -H "Content-Type: application/json" \
  -d '{"to": null}'

# End a price: a price that has started is ended, not removed (see "Ending and reopening a price" below)
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-001"
```

> **Net or gross.** A price is net unless `includesTax` is `true`; `includesTax` is in every price read and defaults to `false`. With it set, `amount` is the figure on the shelf and the net is derived from the product's VAT rate at sale time: a price of `125` with `includesTax: true` on a 25 % product reads `unitAmountExclVat: "100"`, `unitAmountInclVat: "125"` on the order line, the same as a net price of `100`. A gross amount sent without the flag is taxed again. See [Working with Prices → Prices That Include VAT](../../reference/working-with/prices.md#prices-that-include-vat).

> **Validity windows.** A bound you omit keeps its stored value; a bound sent as `null` is cleared. Send both bounds together when moving a window — the pair is validated as a whole, so the new `from` may be later than the stored `to`. A resulting window whose `to` is earlier than its `from` is rejected with `400` and `The end date, if specified, must be greater than the start date.`, leaving the price unchanged; a `to` equal to the `from` is accepted and gives a window of one instant. See [Working with Prices → Updating Validity](../../reference/working-with/prices.md#updating-validity).

---

## Which Price Applies

When several prices are eligible for a sale (active at the time, in the sale's currency, for this seller and this buyer or for nobody in particular, on the product or a node above it), the **most specific** one is taken, not the lowest. The prices are compared in this order: a fixed price before an open one, then the nearest product node, the nearest seller, the nearest buyer. A price with no `sellers` or no `buyers` is last for that criterion. The lowest amount excluding VAT decides only between prices that are equal on all four.

One product each, sold by a store to a customer in an order of one row; "taken" is the row's `unitAmountExclVat`:

| Prices on the product | Taken |
|---|---|
| no `sellers`, 100; `sellers` the store, 120 | 120 |
| no `buyers`, 100; `buyers` the customer, 150 | 150 |
| `sellers` the store, 120; `buyers` the customer, 90 | 120 |
| on the product, 100; on its product group, 80 | 100 |
| two prices without sellers or buyers, 100 and 90 | 90 |
| `sellers` another store, 70; no `sellers`, 100 | 100 |
| no `sellers`, 100; `sellers` the store, `open: true` | 100 |

```bash
# Read which price each row of an order took
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001/items~just(product,unitAmountExclVat,unitAmountInclVat)"
```

See [Working with Prices → Price Selection Logic](../../reference/working-with/prices.md#price-selection-logic).

A campaign's price is compared in the same way and has no rank of its own. For campaigns see [Resource Patterns → Periods, Seasons and Campaigns](../../reference/resource-patterns.md#periods-seasons-and-campaigns) and the guide [Run a Campaign](campaigns.md).

---

## Change a Price and Say Why

A change of a price can carry a reason from `/v1/price-change-reasons`. The reason is kept in the price's history, which is shown in the back office and is not read through the API.

```bash
# Create the reasons once. "active" is false unless you send true
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/price-change-reasons" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.reasonId": "SUPPLIER"}, "name": "Supplier price change", "active": true}]'

# List them
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/price-change-reasons"

# A new amount, with the reason beside it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-001" \
  -H "Content-Type: application/json" \
  -d '{"amount": "120", "changeReason": {"identifiers": {"com.example.reasonId": "SUPPLIER"}}}'

# A reason is not deleted (DELETE answers "Nothing happened"): switch it off
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/price-change-reasons/com.example.reasonId=SUPPLIER" \
  -H "Content-Type: application/json" \
  -d '{"active": false}'
```

The `POST` answers `200`:

```json
[{"@type": "price change reason", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.reasonId": "SUPPLIER"}, "name": "Supplier price change", "active": true}]
```

The `PATCH` of the price answers `200` with the price at `"amount": "120"`. `changeReason` is write-only: the answer does not echo it and `GET …/prices/com.example.priceId=PRICE-001/changeReason` answers `200` `null`.

> **Check the reason's identifier.** A `changeReason` whose identifier names no reason creates one, with no name and `active` `false`, so a typo in a reason code passes unseen. Read `/v1/price-change-reasons` first, or name the reason by `key`: an unknown `key` is refused with `400` `Found no matching 'price change reason' using this index. Check identifiers.` and nothing of the request is written.

The reason is optional for the API, whatever the back office is set to ask for. What is recorded is the price's creation and a change of its amount, currency, VAT basis, sellers or validity period. See [Working with Prices → Reasons for a Price Change](../../reference/working-with/prices.md#reasons-for-a-price-change).

---

## Ending and Reopening a Price

```bash
# End a price. A price that has started is kept, with "to" set to the time of the request
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-001"

# Read it: "from" and "to" are not in a plain read unless they are set
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-001~with(from,to)"

# Writing an ended price keeps its end: the amount changes, the price still applies to no sale
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-001" \
  -H "Content-Type: application/json" \
  -d '{"amount": "90"}'

# Reopen it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/prices/com.example.priceId=PRICE-001" \
  -H "Content-Type: application/json" \
  -d '{"to": null}'

# Every ended price
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices~where(to!=null)~with(from,to)"
```

The `DELETE` answers `200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

and the read after it `200`:

```json
{"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "PRICE-001"}, "sellers": [], "buyers": [], "amount": "100", "includesTax": false, "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}}, "from": null, "to": "2026-12-22T01:50:45.785Z"}
```

- The answer of the `DELETE` is the same whether the price was ended, removed or already ended. A price that is yet to start (`from` in the future), and a price that is bound to a period, is removed: a `GET` of it answers `200` `null`.
- An ended price stays in its product's `prices` for good. A price that `PUT /v1/products/{id}/prices` leaves out is ended in the same way, and `PUT … []` ends them all. A client that lists a product's prices must leave out those whose `to` has passed.
- Give every price in a product's list an identifier of your own: a list sent without identifiers makes new prices on every `PUT`.

See [Working with Prices → Ending and Deleting a Price](../../reference/working-with/prices.md#ending-and-deleting-a-price).

---

## Currencies

Exchange rates between currencies are on their own page: [Exchange Rates](../../reference/working-with/exchange-rates.md).

> **Note:** Currencies expose `identifiers.currencyCode` plus common identifiers (e.g. `identifiers.key` and namespaced IDs) — no `name`, `symbol`, or `decimalDigits` fields.

```bash
# List all currencies
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/currencies"

# Get currency by code
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/currencies/currencyCode=SEK"

# Create/update currency (identifiers.currencyCode plus other identifiers)
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/currencies/currencyCode=USD" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"currencyCode": "USD"}}'
```

---

## Currency Denominations

> **Note:** Denominations are a separate resource — NOT available via `~with(denominations)` on currency.

```bash
# List all currency denominations
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/currency-denominations"

# Get denominations for a specific currency (use ~where filter)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/currency-denominations~where(currency/identifiers/currencyCode=SEK)"

# Create a currency denomination
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/currency-denominations" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.denomId": "SEK-20"},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "name": "20 kr",
    "value": "20",
    "instanceType": "BankNote"
  }'
# → 201 {"@type": "currency denomination", "identifiers": {…, "com.example.denomId": "SEK-20"}, "currency": {…}, "name": "20 kr",
#        "value": "20", "divisible": false, "instanceType": "BankNote", "actions": {"@type": "currency denomination actions"}}

# Remove a denomination for good; a GET of it then answers 200 null
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/currency-denominations/com.example.denomId=SEK-20" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"remove": true}}'
```

| Member | Type | Meaning |
|---|---|---|
| `instanceType` | `Cash`, `BankNote` or `Coin` | "The kind of cash: 'BankNote', 'Coin', or 'Cash' when neither is stated." A denomination made without it reads `Cash`. It can be changed |
| `divisible` | boolean | "Whether the denomination is divisible." `false` unless set |
| `actions` | `remove` | "Removes the denomination. A DELETE keeps it." |

All three are in the plain GET. `instanceType` set to `null` answers `400` `A currency denomination needs an instance type: 'Cash', 'BankNote' or 'Coin'.`, and a value outside the three a `400` `failed coercion`.

**`DELETE` does not remove a denomination.** It answers `{"deletedCount": 1, "info": "Deleted 1 items"}`, and the denomination is still read and still listed. To be rid of one, send `actions.remove` (`pos:write`). Under `pos:read` the action answers `200` and removes nothing.

A cash register report is counted in denominations: see [Cash → Counting](../../reference/cash.md#counting).

---

## VAT Classes

A price carries no VAT rate. The rate comes from the product's **VAT class** (`vatClass`, own or inherited from its group) and the VAT rules of the area the sale is made in. The reference pack ships thirteen classes; install the Swedish area and they come with it.

```bash
# Install the Swedish VAT area with its classes, rules and rate defaults (idempotent)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/vat-areas" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.heads.cid": "vat-area-se"}}]'

# List the classes
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/vat-classes~with(supplyKind)"

# Put a product in the standard-rate class
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001" \
  -H "Content-Type: application/json" \
  -d '{"vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}}'

# The class in effect and the rate per area (neither is in the default read)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001~with(vatClass,vatRates)"
```

The model, the rules and a rate-change recipe are in [Working with VAT](../../reference/working-with/vat.md).

---

## Notes

- **Currencies**: `identifiers.currencyCode` plus common identifiers (e.g. `identifiers.key` and namespaced IDs) are supported — `name`, `symbol`, `decimalDigits` fields do NOT exist
- **Denominations**: Use `/v1/currency-denominations~where(currency/identifiers/currencyCode=X)` to filter by currency
- **VAT**: Not on the price. A product's `vatClass` and the VAT rules of the area of sale give the rate; a price says only whether its `amount` is net or gross (`includesTax`)
- **Buyer restrictions**: The `buyers` array accepts individual agents and [customer groups](../../reference/working-with/customers.md#customer-groups) alike; a group reference serves every member. A price that names the buyer is taken before a price without `buyers`, whatever the amounts, so a group price applies to the group's members whether it is lower or higher than the general price — see [Which Price Applies](#which-price-applies) and [Working with Prices → Customer Groups as Buyers](../../reference/working-with/prices.md#customer-groups-as-buyers-price-lists). For percentage or bundle deals scoped to a group, use [discount rules](./discount-rules.md#customer-groups-and-buyer-conditions) instead
