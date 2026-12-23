# From Replenishment Rule to Purchase Order

Run a store's purchasing from your own system: say who supplies a product and by which route, write the rules that keep it in stock, let CommerceOS compute what to order, decide, and place the purchase order. At the end Store 1 has one purchase order to Supplier AB with a row for each product you decided on, and every proposal says where it stands.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Replenishment and Order Proposals reference](../../reference/working-with/replenishment.md) | [Calendars and Supply Route Schedules](./calendars-and-supply-routes.md) | [Purchasing reference](../../reference/working-with/purchasing.md)

---

## Before You Start

| To do this | The credential needs |
|---|---|
| Put a product into an assortment and name its supplier; write a supply relation (steps 1 and 2) | `products:write`, with a scope that reaches agents beside it, such as `supply-chains:write` |
| Create the route (step 3) | `logistics:write`, with a scope that reaches agents beside it |
| Write the rules (steps 4 and 5) | `supply-chains:write` and `products:read`. Under `supply-chains:write` alone the rule of step 4 answers `200` without its `product` condition and covers every product, and the exception of step 5 is refused with `400` `An override names exactly one product and one site and excludes none.` |
| Read what resolved (step 6) | `products:read`, with `supply-chains:read` or `supply-chains:write` beside it for `sources`, `matchedRules` and `override` |
| Recalculate, read proposals, decide, place orders; write a supplier instruction and a trade relationship (steps 7 to 12) | `supply-chains:write` |
| Recalculate one holding (step 7) | `products:read` beside `supply-chains:write`: under `supply-chains:write` alone the product is not found |
| Read a proposal's `product` and `package`, and its `route` | `products:read`, `logistics:read`. Without them the members read `null` |
| Read the orders in the answer of `placeOrders`, and the order afterwards (steps 11 and 12) | a scope that reaches orders, such as `orders.sales:read`. Without one the orders are placed and the list reads `[]` |
| Read the tenant's supplier owner (below) | `config`. Without it the address answers `404` |

An integration that only works with proposals (steps 7 to 9, 11 and 12) needs `supply-chains:write`, `products:read`, `logistics:read` and `orders.sales:read`. `write:api` carries everything on this page. See [Replenishment → Scopes](../../reference/working-with/replenishment.md#scopes).

**What must exist:**

| What | In the examples |
|---|---|
| The store, with a time zone, a default stock and a stock place | Store 1, `com.example.storeId=STORE-1`, in `Europe/Stockholm`. A proposal's days are dates at the store: see [Calendars and Supply Route Schedules, step 1](./calendars-and-supply-routes.md#step-1-set-the-two-time-zones). Stocks are in [Working with Stock](../../reference/working-with/stock.md) |
| The supplier, a company | Supplier AB, `com.example.companyId=SUPPLIER` |
| The trade relationship between the supplier and the store, with a `defaultCurrency` | `com.example.relationshipId=SUPPLIER-STORE-1`, in SEK. The order of step 11 takes its currency from here |
| The products, in a category, each with a package | Milk 1 l (`com.example.sku=MILK-1L`, carton of 6), Butter 500 g (`BUTTER`, carton of 10) and Cheese 1 kg (`CHEESE`, carton of 4), all in the category Dairy (`com.example.catId=DAIRY`). Packages are in [Product Packages](./product-packages.md) |
| Stock | 4 milk, 3 butter and 2 cheese on Store 1's default stock |

**Whose relationship the store orders under.** In this guide no supplier owner reaches Store 1: the store is its own customer towards suppliers, and everything below goes by the trade relationship between the supplier and the store. Read `GET /v1/config/root-trade-relationship~just(supplierOwner)` first. The read takes the scope `config`. A key without it reads the same from a purchase order the store has placed, with `GET /v1/trade-orders/{order}~just(relationship~just(customerAgent))`: the `customerAgent` is the company where a supplier owner reaches the store, and the store where none does. That read takes a scope that reads the order and `supply-chains:read`. Without `supply-chains:read` it answers `"relationship": null`, as it does for an order that has no relationship, so `null` says nothing about a supplier owner. A store that has placed no order has nothing to read here. Where the configuration names a company and the store's parents end at the root organization, the store orders under that company's relationship with the supplier, and three things move with it:

| What | Where it is then |
|---|---|
| The supply relation of step 2 | Under the company's relationship. With the package on the store's relationship alone, the three proposals of step 8 read 44, 27 and 28 with `"package": null` instead of 42, 20 and 28 |
| The currency and the supplier instruction of step 10 | The `defaultCurrency` and `defaultSupplierInstruction` of the company's relationship |
| The order of steps 11 and 12 | `"customer"` is the company, the store reads in `buyers`, and `relationship` is the company's. `invoiceAddresses` still holds the store's invoice address, or its main address when it has none |

See [A store's order under the company's relationship](./suppliers.md#a-stores-order-under-the-companys-relationship).

The answers below were read on Tuesday 22 December 2026, at about 02:50 UTC.

---

## How a Proposal Comes About

An order proposal is for one product at one store. Four things must be in place before it proposes an order, and each is a step below:

| What | Where it is written | Without it |
|---|---|---|
| The product is in the assortment the store uses, and its `primarySupplier` there names the supplier | the product's assortment context ([step 1](#step-1-name-the-supplier-of-each-product)) | The proposal has no `supplier` and no ordering occasion: `NothingDue` |
| A supply route from that supplier to the store that can be scheduled | `/v1/supply-routes` ([step 3](#step-3-the-route-from-the-supplier-to-the-store)) | The proposal has a `supplier` and no ordering occasion: `NothingDue` |
| A replenishment rule that gives the product a policy at the store | `/v1/replenishment-rules` ([steps 4 and 5](#step-4-a-rule-for-the-category)) | No proposal at all |
| A recalculation | `/v1/order-proposal-recalculation` ([step 7](#step-7-recalculate)) | Nothing moves: rules and stock change no proposal by themselves |

The package of [step 2](#step-2-the-terms-the-supplier-sells-on) is not needed for a proposal. It puts the proposal, and every decision on it, in whole packages.

---

## Step 1: Name the Supplier of Each Product

The plan orders a product from the `primarySupplier` of its assortment context, in the assortment the store uses. First see whose assortment that is:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=STORE-1/assortmentOwner"
```

Response `200` `null`: Store 1 uses its own assortment, so the store is the owner to write to. An answer that names a company means the store uses that company's assortment, and the context to write is the company's.

Put the product into that assortment, then name the supplier on the context:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=MILK-1L/assortmentOwners" \
  -H "Content-Type: application/json" \
  -d '[{ "identifiers": { "com.example.storeId": "STORE-1" } }]'

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=MILK-1L/assortmentContexts/com.example.storeId=STORE-1" \
  -H "Content-Type: application/json" \
  -d '{ "primarySupplier": { "identifiers": { "com.example.companyId": "SUPPLIER" } } }'
```

Response `200` to the second request:

```json
{ "@type": "assortment context",
  "owner": { "@type": "store", "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.storeId": "STORE-1" },
             "name": "Store 1" },
  "primarySupplier": { "@type": "company",
                       "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.companyId": "SUPPLIER" },
                       "name": "Supplier AB" } }
```

The same two requests go out for `BUTTER` and `CHEESE`.

The `PATCH` answers `404` `The requested resource was not found.` while the product is not in the owner's assortment: send the `POST` first. More on owners and contexts is in [Working with Assortments](../../reference/working-with/assortments.md#editing-a-context).

---

## Step 2: The Terms the Supplier Sells On

A supply relation holds the terms of one product in one trade relationship: the package it is ordered in and the smallest order. It is addressed under the product, by the trade relationship.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=MILK-1L/supplyRelations/com.example.relationshipId=SUPPLIER-STORE-1" \
  -H "Content-Type: application/json" \
  -d '{ "moq": "12", "package": { "identifiers": { "com.example.packageId": "MILK-1L-CARTON" } } }'
```

Response `200`: the relation, with the trade relationship and the package embedded.

```json
{ "@type": "supply relation",
  "relationship": { "@type": "trade relationship", "identifiers": { …, "com.example.relationshipId": "SUPPLIER-STORE-1" },
                    "supplierAgent": { …, "name": "Supplier AB" }, "customerAgent": { …, "name": "Store 1" } },
  "moq": "12",
  "package": { "@type": "product package", "identifiers": { …, "com.example.packageId": "MILK-1L-CARTON" }, …,
               "name": "Carton of 6", …, "size": "6", … } }
```

Butter gets `"moq": "10"` with its carton of 10, cheese `"moq": "4"` with its carton of 4. With a package on the relation, a proposal is in whole packages and so is every decision.

---

## Step 3: The Route from the Supplier to the Store

The route says when an order can be placed and when its goods arrive. This one has a transit time and no calendars, so it takes an order at any hour and delivers two days later:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/supply-routes" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.routeId": "SUPPLIER-STORE-1" },
    "name": "Supplier AB to Store 1",
    "sender":   { "identifiers": { "com.example.companyId": "SUPPLIER" } },
    "receiver": { "identifiers": { "com.example.storeId": "STORE-1" } },
    "transitTime": "P2D"
  }]'
```

Response `200`:

```json
[{ "@type": "supply route",
   "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.routeId": "SUPPLIER-STORE-1" },
   "name": "Supplier AB to Store 1",
   "sender": { "@type": "company", "identifiers": { … }, "name": "Supplier AB" },
   "receiver": { "@type": "store", "identifiers": { … }, "name": "Store 1" },
   "products": [],
   "transitTime": "P2D" }]
```

`GET <route>~just(cyclesUnavailable)` reads `null` for it: the route can be scheduled. A route without `transitTime` cannot, and gives a proposal no ordering occasion.

A supplier that takes orders on certain days has an `orderingCalendar` on its route, and that changes which day a proposal is due: see [the end of step 8](#on-a-day-the-route-takes-no-orders). Calendars, cycles and transit over a weekend are the subject of [Calendars and Supply Route Schedules](./calendars-and-supply-routes.md).

---

## Step 4: A Rule for the Category

A replenishment rule states a policy for the products and sites it covers. This one keeps every product of the category Dairy between 10 and 30 units, at every store, and forecasts from last week's sales:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/replenishment-rules" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.ruleId": "dairy-minmax" },
    "name": "Dairy, min/max",
    "product": { "include": [{ "@type": "product category", "identifiers": { "com.example.catId": "DAIRY" } }] },
    "policy": { "method": "MinMax", "minStockQty": 10, "maxStockQty": 30 },
    "forecast": { "method": "Legacy", "basis": "DayByDayLastWeek", "zeroSalesFill": "Zero" }
  }]'
```

Response `200`:

```json
[{ "@type": "replenishment rule",
   "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.ruleId": "dairy-minmax" },
   "name": "Dairy, min/max",
   "organisation": { "@type": "company", "identifiers": { … } },
   "override": false,
   "priority": 10,
   "site": { "@type": "agent condition", "include": [], "exclude": [] },
   "product": { "@type": "replenishment rule product condition",
                "include": [{ "@type": "product category", "identifiers": { … }, "name": "Dairy" }], "exclude": [] },
   "policy": { "method": "MinMax", "minStockQty": 10, "maxStockQty": 30 },
   "forecast": { "method": "Legacy", "basis": "DayByDayLastWeek", "zeroSalesFill": "Zero" },
   "profileScaling": "Verbatim", "adjustments": [] }]
```

- `organisation` is the supplier owner of the key's organisation: the organisation itself where no supplier owner reaches it. For a key bound to a store that a supplier owner reaches, the rule and its priority belong to the company, not the store. A key without an organisation names it in the body.
- `priority` was left out and reads 10: the organisation's highest plus 10, and this is its first rule. A number that another rule of the organisation holds is refused: `400` `Priority 10 is already used by Dairy, min/max.`
- `site` has no `include`: the rule holds at every store. A rule without a `product` condition holds for every product in the same way: do not leave the condition out by accident.
- **Read `product` in the answer.** If `include` reads `[]` although you sent the category, the key does not reach products: the request answered `200`, the condition was not stored, and the rule gives its policy to every product at every store. Delete the rule and send it again with a key that holds `products:read` beside `supply-chains:write`.

The policies, the forecast methods and every other member are in [Replenishment Rules](../../reference/working-with/replenishment.md#replenishment-rules).

---

## Step 5: An Exception for One Product at One Store

Store 1 sells more milk than the category's rule allows for. An exception is a rule with `"override": true`, exactly one product and exactly one site. It states only what differs:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/replenishment-rules" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.ruleId": "milk-at-store-1" },
    "override": true,
    "product": { "include": [{ "identifiers": { "com.example.sku": "MILK-1L" } }] },
    "site": { "include": [{ "identifiers": { "com.example.storeId": "STORE-1" } }] },
    "policy": { "method": "MinMax", "minStockQty": 20, "maxStockQty": 48 }
  }]'
```

Response `200`. It was sent without a name and is named after its product and site, and it has no `priority`: an exception is consulted before every other rule.

```json
[{ "@type": "replenishment rule",
   "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.ruleId": "milk-at-store-1" },
   "name": "Milk 1 l @ Store 1",
   "organisation": { "@type": "company", "identifiers": { … } },
   "override": true,
   "site": { "@type": "agent condition", "include": [{ "@type": "store", "identifiers": { … }, "name": "Store 1" }], "exclude": [] },
   "product": { "@type": "replenishment rule product condition",
                "include": [{ "@type": "product", "identifiers": { … }, "name": "Milk 1 l", "gtin": [], "status": "Active" }],
                "exclude": [] },
   "policy": { "method": "MinMax", "minStockQty": 20, "maxStockQty": 48 },
   "profileScaling": "Verbatim", "adjustments": [] }]
```

There is one exception for each product and site. A second one for the milk at Store 1 answers `400` `The product already has an override at the site.`; change the first with a `PATCH` instead, and send `policy` whole when you do.

---

## Step 6: Check What Resolved

Before you recalculate, read what the rules add up to for the product at the store. Each value comes from the highest rule that states it.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=MILK-1L/replenishment/com.example.storeId=STORE-1"
```

Response `200`. Each rule is embedded whole; here each is shortened to its name:

```json
{ "@type": "product replenishment",
  "site": { "@type": "store", "identifiers": { … }, "name": "Store 1" },
  "policy": { "method": "MinMax", "minStockQty": 20, "maxStockQty": 48 },
  "forecast": { "method": "Legacy", "basis": "DayByDayLastWeek", "zeroSalesFill": "Zero" },
  "adjustments": [],
  "sources": { "@type": "product replenishment sources",
               "policy": { … "Milk 1 l @ Store 1" },
               "forecast": { … "Dairy, min/max" } },
  "matchedRules": [ { … "Milk 1 l @ Store 1" }, { … "Dairy, min/max" } ],
  "override": { … "Milk 1 l @ Store 1" } }
```

The policy is the exception's, the forecast still the category's. The butter at the same store reads `"policy": {"method": "MinMax", "minStockQty": 10, "maxStockQty": 30}`, both `sources` from `Dairy, min/max`, and no `override`.

**An answer without `policy` means no proposal.** If a product you expect to be covered reads `"sources": {}` and `"matchedRules": []`, no rule reaches it: check the product's category and the rule's conditions.

---

## Step 7: Recalculate

Proposals are made, recomputed and removed by the recalculation only. A job runs it for every holding once a day. To see the effect of the rules without waiting, recalculate one holding: one product at one store.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/order-proposal-recalculation" \
  -H "Content-Type: application/json" \
  -d '{ "product": { "identifiers": { "com.example.sku": "MILK-1L" } },
        "site": { "identifiers": { "com.example.storeId": "STORE-1" } } }'
```

Response `200` `[]`. The answer carries no result: the proposal is what to read. Send the same for `BUTTER` and `CHEESE`.

Before these requests `GET /v1/order-proposals` held no proposal for Store 1. Afterwards it holds three.

| Request | Answer |
|---|---|
| A `product` that does not exist | `400` `The product was not found; pass a reference to an existing one.` |
| `product` without `site` | `400` `Name both "product" and "site", or neither.` |

`POST /v1/order-proposal-recalculation` with `{}` is the daily run itself. It recalculates every holding of the tenant, makes the proposal of each product in a store's assortment that the rules give a policy, and removes the proposals of products whose rules give none any more. It also removes the proposal of a product that is not in the assortment the store uses, or is discontinued there. A run of one holding makes a proposal for a product that is not in the assortment, and it lasts until the next whole run. For a product that is discontinued in the assortment a run of one holding makes none: the answer is `200` `[]` and no proposal; a proposal that existed before the product was discontinued stays until the next whole run. Leave the whole run to the job unless you mean all of that. A second one sent while one runs starts nothing and answers `200` `[]` at once.

---

## Step 8: Read the Proposals That Need Attention

`needsAttention` is `true` for a proposal that awaits the buyer. Filter on it, and on the store:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/order-proposals~where(site/identifiers/com.example.storeId=STORE-1)~where(needsAttention=true)~just(identifiers,product~just(name),supplier~just(name),status,proposedQty,orderDay)"
```

Response `200`:

```json
[
  { "@type": "order proposal", "identifiers": { "@type": "common identifiers", "key": "<butter>" },
    "product": { "@type": "product", "name": "Butter 500 g" },
    "supplier": { "@type": "company", "name": "Supplier AB" },
    "status": "Proposed", "proposedQty": "20", "orderDay": "2026-12-22" },
  { "@type": "order proposal", "identifiers": { "@type": "common identifiers", "key": "<milk>" },
    "product": { "@type": "product", "name": "Milk 1 l" },
    "supplier": { "@type": "company", "name": "Supplier AB" },
    "status": "Proposed", "proposedQty": "42", "orderDay": "2026-12-22" },
  { "@type": "order proposal", "identifiers": { "@type": "common identifiers", "key": "<cheese>" },
    "product": { "@type": "product", "name": "Cheese 1 kg" },
    "supplier": { "@type": "company", "name": "Supplier AB" },
    "status": "Proposed", "proposedQty": "28", "orderDay": "2026-12-22" }
]
```

Each number is in whole cartons: 42 milk are seven cartons of 6, 20 butter two cartons of 10, 28 cheese seven cartons of 4. The list comes in no particular order; sort with `~orderBy(…)` if you show it. A proposal is addressed by its `key`: keep it.

One proposal in full:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/<milk>"
```

Response `200`:

```json
{ "@type": "order proposal",
  "identifiers": { "@type": "common identifiers", "key": "<milk>" },
  "product": { "@type": "product", "identifiers": { …, "com.example.sku": "MILK-1L" }, "name": "Milk 1 l", "gtin": [], "status": "Active" },
  "site": { "@type": "store", "identifiers": { …, "com.example.storeId": "STORE-1" }, "name": "Store 1" },
  "supplier": { "@type": "company", "identifiers": { …, "com.example.companyId": "SUPPLIER" }, "name": "Supplier AB" },
  "route": { "@type": "supply route", "identifiers": { …, "com.example.routeId": "SUPPLIER-STORE-1" },
             "name": "Supplier AB to Store 1", …, "transitTime": "P2D" },
  "status": "Proposed",
  "proposedQty": "42",
  "orderDay": "2026-12-22" }
```

The rest comes with `~just(…)` or `~with(…)`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/<milk>~just(package~just(name,size),policyRule~just(name),stockQty,supplierOrderQty,customerOrderQty,warningSummary,needsAttention)"
```

Response `200`:

```json
{ "@type": "order proposal",
  "package": { "@type": "product package", "name": "Carton of 6", "size": "6" },
  "policyRule": { "@type": "replenishment rule", "name": "Milk 1 l @ Store 1" },
  "stockQty": "4", "supplierOrderQty": "0", "customerOrderQty": "0",
  "warningSummary": null,
  "needsAttention": true }
```

`policyRule` is the rule whose policy the plan follows: the exception of step 5. The ordering occasions behind the numbers are `entries`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/<milk>/entries"
```

Response `200`, one occasion; the supplier, the route and the package are embedded whole and shortened here:

```json
[{ "@type": "order proposal entry",
   "supplier": { …, "name": "Supplier AB" },
   "route": { …, "name": "Supplier AB to Store 1" },
   "package": { …, "name": "Carton of 6" },
   "orderingAt": "2026-12-22T02:49:29.128Z",
   "arriveTime": "2026-12-24T02:49:29.128Z",
   "qty": "42" }]
```

The route takes an order at any hour, so the occasion is ordered at the moment of the recalculation and arrives two days later. The first open occasion gives the proposal its `orderDay`, `supplier`, `route` and `package`. A proposal's quantities are strings; a rule's are numbers.

**A proposal that reads `NothingDue` with `"entries": []`** found no occasion to order on. Without a `supplier` on it, [step 1](#step-1-name-the-supplier-of-each-product) is missing for the assortment the store uses. With a `supplier`, there is no route from that supplier to the store that is valid today and can be scheduled: read the route's `fromDate`, `untilDate` and `cyclesUnavailable`.

### On a day the route takes no orders

A proposal is due on the day its first open occasion is ordered. With an `orderingCalendar` on the route that is open on Monday and Thursday mornings, the same recalculation for the cheese on this Tuesday reads:

```json
{ "@type": "order proposal",
  "status": "NothingDue", "proposedQty": "0",
  "orderDay": "2026-12-24", "nextOrderDay": "2026-12-24", "nextProposedQty": "28",
  "needsAttention": false }
```

Nothing is due today, and the 28 are planned for Thursday: `orderDay` and `nextProposedQty` say what comes next. The proposal does not show under `~where(needsAttention=true)` while it reads so.

---

## Step 9: Decide

A proposal is ordered only once the buyer has decided. The decision is `decidedQty`, and there are two plain ways to make it.

**Write a quantity of your own.** The buyer wants eight cartons of milk instead of seven. A quantity that is no whole number of cartons is refused:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/<milk>" \
  -H "Content-Type: application/json" \
  -d '{ "decidedQty": "40" }'
```

Response `400`:

```json
{ "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "A decision of 40 is not whole packages of 6." }
```

A negative quantity answers `400` `A decision is zero or more; null withdraws it.` With eight cartons:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/<milk>" \
  -H "Content-Type: application/json" \
  -d '{ "decidedQty": "48" }'
```

Response `200`, the proposal:

```json
{ "@type": "order proposal", …,
  "status": "Decided", "proposedQty": "42", "decidedQty": "48", "orderDay": "2026-12-22" }
```

`proposedQty` stays what the plan computed. `decidedQty` stands in its place from here on. `{"decidedQty": null}` withdraws the decision and the status is `Proposed` again.

**Take the proposal as it is.** For the butter the buyer agrees with the plan. The action `applyProposal` takes `true`:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/<butter>/actions/applyProposal" \
  -H "Content-Type: application/json" \
  -d 'true'
```

Response `200` `null`. The answer of a call at an action's address is not the outcome; read the proposal:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/<butter>~just(status,proposedQty,decidedQty)"
```

Response `200`:

```json
{ "@type": "order proposal", "status": "Decided", "proposedQty": "20", "decidedQty": "20" }
```

| Request | Answer |
|---|---|
| The `POST` without a body | `400` `POST requests require a request body.` |
| `applyProposal` a second time, on a proposal that is decided | `409` `state conflict`, `The proposal cannot be applied: it is already ordered or decided, or nothing has been computed for it.` |

The cheese is left undecided. All three proposals still read `"needsAttention": true`: a decided proposal awaits the buyer until it is ordered.

A third way, `actions/decide` with a `reason`, is for a decision past an order limit; see [Deciding](../../reference/working-with/replenishment.md#deciding).

---

## Step 10: Say What the Order Is to Take

The purchase order of the next step is an ordinary one, and it takes values as any new order does: its currency and its supplier instruction from the trade relationship between the supplier and the store. The currency is there. Add an instruction to the supplier:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/supplier-instructions" \
  -H "Content-Type: application/json" \
  -d '[{ "identifiers": { "com.example.instructionId": "standard" },
         "name": "Standard delivery instruction",
         "instructions": "Mark every parcel with our order number. Deliveries on weekdays 07-15." }]'
```

Response `200`. `issuer` is the supplier owner of the key's organisation, the organisation itself where no supplier owner reaches it:

```json
[{ "@type": "supplier instruction",
   "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.instructionId": "standard" },
   "name": "Standard delivery instruction",
   "instructions": "Mark every parcel with our order number. Deliveries on weekdays 07-15.",
   "active": true,
   "issuer": { "@type": "company", "identifiers": { … } },
   "isDefaultForNewSuppliers": false }]
```

Make it the default of the relationship, and read back what an order will take:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relationshipId=SUPPLIER-STORE-1" \
  -H "Content-Type: application/json" \
  -d '{ "defaultSupplierInstruction": { "identifiers": { "com.example.instructionId": "standard" } } }'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relationshipId=SUPPLIER-STORE-1~just(defaultCurrency,defaultSupplierInstruction~just(name))"
```

Response `200` to the read:

```json
{ "@type": "trade relationship",
  "defaultCurrency": { "@type": "currency", "identifiers": { "@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK" } },
  "defaultSupplierInstruction": { "@type": "supplier instruction", "name": "Standard delivery instruction" } }
```

Do this before you place the order: an order keeps the instruction it took when it was created. Payment terms, a delivery address and contacts come from order rules in the same way; see [What a New Purchase Order Takes, and from Where](../../reference/working-with/purchasing.md#what-a-new-purchase-order-takes-and-from-where).

---

## Step 11: Place the Orders

`placeOrders` takes a list of proposals and places one purchase order for each store and supplier among them, with a row for each proposal that has a decision of today above zero. Name all three:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/placeOrders" \
  -H "Content-Type: application/json" \
  -d '{ "proposals": [ { "identifiers": { "key": "<milk>" } },
                       { "identifiers": { "key": "<butter>" } },
                       { "identifiers": { "key": "<cheese>" } } ] }'
```

Response `200`:

```json
{ "@type": "order proposal place orders results",
  "orders": [
    { "@type": "trade order",
      "identifiers": { "@type": "trade order identifiers", "key": "<order>" },
      "timestamp": "2026-12-22T02:50:17.425Z",
      "supplier": { "@type": "company", "identifiers": { … }, "name": "Supplier AB" },
      "customer": { "@type": "store", "identifiers": { … }, "name": "Store 1" },
      "currency": { "@type": "currency", "identifiers": { "@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK" } },
      "invoiceAddresses": [{ "@type": "address", "line1": "Storgatan 1", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE" }],
      "deliveryAddresses": [],
      "items": [
        { "@type": "trade order item", "identifiers": { … }, "product": { …, "name": "Butter 500 g", … },
          "quantity": "20", "classification": "Goods", "totalAmount": "0", "unitAmountInclVat": "0",
          "discountAmountInclVat": "0", "vatPercentage": "25" },
        { "@type": "trade order item", "identifiers": { … }, "product": { …, "name": "Milk 1 l", … },
          "quantity": "48", "classification": "Goods", "totalAmount": "0", "unitAmountInclVat": "0",
          "discountAmountInclVat": "0", "vatPercentage": "25" }
      ],
      "status": ["New"], "totalAmount": "0", "balanceAmount": "0" }
  ],
  "ordered": 2, "capped": 0, "blocked": 0, "alreadyOrdered": 0, "withoutDecision": 1,
  "earlierDecision": 0, "withoutOccasion": 0, "withoutSupplier": 0, "withoutArrival": 0 }
```

**Read the counters, not the status.** Two proposals were ordered, and the cheese is under `withoutDecision`. A request that orders nothing answers `200` as well. The counters need not add up to the number of proposals named: a decision that an order limit cut to less counts under `ordered` and under `capped`. The other counters are explained in [Placing the Orders](../../reference/working-with/replenishment.md#placing-the-orders).

The request is safe to send twice. The same body again answers:

```json
{ "@type": "order proposal place orders results",
  "orders": [],
  "ordered": 0, "capped": 0, "blocked": 0, "alreadyOrdered": 2, "withoutDecision": 1,
  "earlierDecision": 0, "withoutOccasion": 0, "withoutSupplier": 0, "withoutArrival": 0 }
```

| Request | Answer |
|---|---|
| `{"proposals": []}`, or no `proposals` | `400` `Name the proposals to order in "proposals".` |
| A reference that matches no proposal | `400` `Every proposal in "proposals" must match exactly one existing order proposal.` with `"info": {"invalidItem": {"identifiers": {"key": "…"}}}`. Nothing is ordered |

---

## Step 12: The Order, and the Proposals Afterwards

The order is in status `["New"]`, as if a buyer had typed it. Read what it took:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/<order>~just(status,supplier~just(name),customer~just(name),currency~just(identifiers),supplierInstruction~just(name),items~just(product~just(name),quantity,package~just(name,size),expectedArrivalTime))"
```

Response `200`:

```json
{ "@type": "trade order",
  "status": ["New"],
  "supplier": { "@type": "company", "name": "Supplier AB" },
  "customer": { "@type": "store", "name": "Store 1" },
  "currency": { "@type": "currency", "identifiers": { "@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK" } },
  "supplierInstruction": { "@type": "supplier instruction", "name": "Standard delivery instruction" },
  "items": [
    { "@type": "trade order item", "product": { "@type": "product", "name": "Butter 500 g" }, "quantity": "20",
      "package": { "@type": "product package", "name": "Carton of 10", "size": "10" },
      "expectedArrivalTime": "2026-12-24T02:49:39.264Z" },
    { "@type": "trade order item", "product": { "@type": "product", "name": "Milk 1 l" }, "quantity": "48",
      "package": { "@type": "product package", "name": "Carton of 6", "size": "6" },
      "expectedArrivalTime": "2026-12-24T02:49:29.128Z" }
  ] }
```

- The store is the `customer` here, and the currency and the instruction are those of step 10. On a tenant whose supplier owner reaches the store, the `customer` is that company and the store reads in `buyers`: see [Before You Start](#before-you-start).
- Each row has the decided quantity, the package of its proposal, and the `arriveTime` of the proposal's occasion as its `expectedArrivalTime`.
- The amounts read `"0"`. The example has no purchase prices.

From here it is a purchase order like any other: approve it, receive it, return on it. See [Working with Purchasing](../../reference/working-with/purchasing.md).

The proposals show where they stand:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/order-proposals~where(site/identifiers/com.example.storeId=STORE-1)~just(product~just(name),status,proposedQty,decidedQty,supplierOrderQty,needsAttention)"
```

Response `200`:

```json
[
  { "@type": "order proposal", "product": { "@type": "product", "name": "Butter 500 g" },
    "status": "Ordered", "proposedQty": "20", "decidedQty": "20", "supplierOrderQty": "20", "needsAttention": false },
  { "@type": "order proposal", "product": { "@type": "product", "name": "Milk 1 l" },
    "status": "Ordered", "proposedQty": "42", "decidedQty": "48", "supplierOrderQty": "48", "needsAttention": false },
  { "@type": "order proposal", "product": { "@type": "product", "name": "Cheese 1 kg" },
    "status": "Proposed", "proposedQty": "28", "decidedQty": null, "supplierOrderQty": "0", "needsAttention": true }
]
```

`supplierOrderQty` is what is on open purchase orders to the store. The occasion that was ordered points at its order row:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/order-proposals/<milk>/entries/0~just(orderingAt,arriveTime,qty,orderItem~just(identifiers,quantity))"
```

Response `200`:

```json
{ "@type": "order proposal entry",
  "orderingAt": null,
  "arriveTime": "2026-12-24T02:49:29.128Z",
  "qty": "0",
  "orderItem": { "@type": "trade order item", "identifiers": { "@type": "common identifiers", "key": "<key>" }, "quantity": "48" } }
```

**An ordered proposal is closed for the day.** A new decision on the milk answers `409` `state conflict`:

```json
{ "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Orders were placed for this proposal today; the decision opens again tomorrow." }
```

A proposal is not deleted either: `DELETE /v1/order-proposals/<cheese>` answers `400` `An order proposal cannot be deleted; the recalculation removes the proposals of holdings that are no longer replenished.` Delete the rule, and the next daily run removes the proposal.

**A decision holds for the day it was made.** A decision that was not ordered on its day is withdrawn by the next recalculation (the daily run, a whole run or a run of that holding). Until that run it reads `Decided` and counts under `earlierDecision`; after it the proposal is undecided again and counts under `withoutDecision`. Decide and place the orders on the same day. See [Deciding](../../reference/working-with/replenishment.md#deciding).

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The three products in Store 1's assortment (step 1) | `DELETE /v1/products/com.example.sku=MILK-1L/assortmentOwners/com.example.storeId=STORE-1`, and the same for `BUTTER` and `CHEESE`: see [Removing a Product from an Assortment](../../reference/working-with/assortments.md#removing-a-product-from-an-assortment). The context keeps its values: a product that is added again reads its `primarySupplier` again |
| `primarySupplier` on each of the three contexts (step 1) | `PATCH /v1/products/com.example.sku=MILK-1L/assortmentContexts/com.example.storeId=STORE-1` with `{"primarySupplier": null}`, before the product is taken out of the assortment. `null` clears the member: see [Editing a Context](../../reference/working-with/assortments.md#editing-a-context) |
| The supply relation of each product (step 2) | Cannot be removed through the API. `DELETE /v1/products/com.example.sku=MILK-1L/supplyRelations/com.example.relationshipId=SUPPLIER-STORE-1` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the relation is unchanged. A `PATCH` at the same address with `{"moq": null, "package": null}` clears its terms, and the same for `BUTTER` and `CHEESE` |
| The route `SUPPLIER-STORE-1` (step 3) | Cannot be removed through the API. `PATCH /v1/supply-routes/com.example.routeId=SUPPLIER-STORE-1` with `{"untilDate": "<date>"}` ends it: see [Supply Routes → Refusals, and `DELETE`](../../reference/working-with/calendars-and-supply-routes.md#refusals-and-delete) |
| The two rules `dairy-minmax` and `milk-at-store-1` (steps 4 and 5) | `DELETE /v1/replenishment-rules/com.example.ruleId=dairy-minmax` and `DELETE /v1/replenishment-rules/com.example.ruleId=milk-at-store-1`. The rule is removed: see [Replenishment Rules](../../reference/working-with/replenishment.md#replenishment-rules) |
| The three order proposals (step 7) | Cannot be removed through the API. With the rules deleted, the next daily run removes them, the ordered ones included ([step 12](#step-12-the-order-and-the-proposals-afterwards)) |
| The decisions on the milk and the butter (step 9) | Both were ordered in step 11, and an ordered proposal takes no decision that day. A decision that is not ordered is withdrawn with `PATCH /v1/order-proposals/<key>` and `{"decidedQty": null}` ([step 9](#step-9-decide)) |
| The supplier instruction `standard` (step 10) | Cannot be removed through the API. `DELETE /v1/supplier-instructions/com.example.instructionId=standard` keeps it, with `"active": false`: see [Supplier Instructions](../../reference/working-with/purchasing.md#supplier-instructions) |
| `defaultSupplierInstruction` on the trade relationship (step 10) | `PATCH /v1/trade-relationships/com.example.relationshipId=SUPPLIER-STORE-1` with `{"defaultSupplierInstruction": null}`. `null` clears it: see [Supplier Instructions](../../reference/working-with/purchasing.md#supplier-instructions) |
| The purchase order of step 11 | Cannot be removed through the API: see [Cancelling, and Closing the Rest of a Partly Received Order](../../reference/working-with/purchasing.md#cancelling-and-closing-the-rest-of-a-partly-received-order) |

A `DELETE` answers `200` for nearly every address, whatever it did: see [gotcha 105](../../reference/common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

---

## What Can Go Wrong

| Status | Message | Cause |
|---|---|---|
| `404` | `The requested resource was not found.` | A `PATCH` of an assortment context for an owner that does not have the product. Add the owner to `assortmentOwners` first (step 1) |
| `400` | `Priority 10 is already used by Dairy, min/max.` | A rule sent with a `priority` that another rule of the organisation holds. Leave `priority` out, or pick a free one |
| `400` | `The product already has an override at the site.` | A second exception for one product at one store |
| `400` | `An override names exactly one product and one site and excludes none.` | The exception names more or less than one product and one site, or the key does not reach products and its one product was dropped. Hold `products:read` beside `supply-chains:write` (step 5) |
| `200`, the rule reads `"product": {"include": [], …}` | none | The key does not reach products. The rule covers every product: delete it and send it with `products:read` (step 4) |
| `200`, no proposal after the recalculation | none | The rules give the product no policy at the store. Read `<product>/replenishment/<site>` (step 6) |
| `400` | `The product was not found; pass a reference to an existing one.` | The recalculation names a product that does not exist, or the key lacks a scope that reaches products |
| `400` | `Name both "product" and "site", or neither.` | A recalculation with one of the two |
| `200`, the proposal reads `NothingDue`, no `supplier`, `"entries": []` | none | The product has no `primarySupplier` in the assortment the store uses (step 1) |
| `200`, the proposal reads `NothingDue`, a `supplier`, `"entries": []` | none | No route from the supplier to the store is valid today and can be scheduled (step 3) |
| `200`, the proposal reads `NothingDue` with an `orderDay` ahead | none | The route takes no orders today. The proposal is due on `orderDay` |
| `400` | `A decision of 40 is not whole packages of 6.` | `decidedQty` is not a multiple of the proposal's package |
| `400` | `A decision is zero or more; null withdraws it.` | A negative `decidedQty` |
| `400` | `POST requests require a request body.` | A `POST` to an action without a body. `applyProposal` takes `true` |
| `409` `state conflict` | `The proposal cannot be applied: it is already ordered or decided, or nothing has been computed for it.` | `applyProposal` on a proposal that has a decision. Withdraw it with `{"decidedQty": null}` first |
| `400` | `Name the proposals to order in "proposals".` | `placeOrders` without proposals |
| `400` | `Every proposal in "proposals" must match exactly one existing order proposal.` | A key in `proposals` that names no proposal. Nothing is ordered |
| `200`, `"ordered": 0` | a counter says why | `withoutDecision`: no decision above zero. `alreadyOrdered`: ordered today. `earlierDecision`: decided on an earlier day and not recalculated since; after the next recalculation the decision is withdrawn and the proposal counts under `withoutDecision` |
| `200`, `"orders": []` with `ordered` above zero | none | The key reaches no orders. The orders are placed; read them with a scope such as `orders.sales:read` |
| `409` `state conflict` | `Orders were placed for this proposal today; the decision opens again tomorrow.` | A decision on a proposal that was ordered today |
| `400` | `An order proposal cannot be deleted; the recalculation removes the proposals of holdings that are no longer replenished.` | `DELETE` of a proposal |

A proposal can also carry a warning. `warningSummary` reads `Blocking`, `Informing` or `NoneOutstanding`, and `null` without one, as in every answer above. While it is `Blocking`, the decision cannot be changed and no order is placed. A warning's kind and its figures are not read through the API, and a `Blocking` proposal is released in the back office, where the warning is acknowledged.

---

## Related

- [Replenishment and Order Proposals](../../reference/working-with/replenishment.md): every member of a rule and a proposal, the stock progression, order limits, the counters of `placeOrders`
- [Calendars and Supply Route Schedules](./calendars-and-supply-routes.md): time zones, calendars and the cycles of a route
- [Purchasing → Order Rules and Supplier Instructions](../../reference/working-with/purchasing.md#order-rules-and-supplier-instructions): what a new purchase order takes
- [Working with Purchasing](../../reference/working-with/purchasing.md): the purchase order from approval to goods receipt
- [Working with Assortments](../../reference/working-with/assortments.md): owners, contexts and `primarySupplier`
- [Product Packages → Supply Relations](./product-packages.md#section-4-supply-relations--linking-packages-to-trade-terms): packages, `moq` and `orderInterval`
- [Methods and Actions](../../reference/methods-and-actions.md): how a call to an action is made and what it answers
