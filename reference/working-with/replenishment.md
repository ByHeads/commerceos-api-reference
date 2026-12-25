# Working with Replenishment and Order Proposals

This page covers the purchasing plan: **replenishment rules** that say how a product is kept in stock at a store, the **order proposals** the plan computes from them, the buyer's **decision** on a proposal, and the request that turns decisions into purchase orders.

---

## Table of Contents

1. [Overview](#overview)
2. [Scopes](#scopes)
3. [Replenishment Rules](#replenishment-rules)
4. [What Resolves for a Product at a Store](#what-resolves-for-a-product-at-a-store)
5. [The Stock Progression](#the-stock-progression)
6. [Order Proposals](#order-proposals)
7. [Deciding](#deciding)
8. [Placing the Orders](#placing-the-orders)
9. [The Recalculation](#the-recalculation)
10. [Endpoint Matrix](#endpoint-matrix)
11. [Pitfalls](#pitfalls)
12. [Related Guides](#related-guides)

---

## Overview

| Resource | What it holds |
|---|---|
| **Replenishment rule** (`/v1/replenishment-rules`) | A policy, a forecast method, a safety stock, a stock ceiling, a seasonal profile and adjustment curves, for the products and sites the rule covers |
| **Product replenishment** (`<product>/replenishment/<site>`) | What the rules resolve to for one product at one store today, and which rule each value comes from. Computed on each read |
| **Order proposal** (`/v1/order-proposals`) | "What to order of one product for one store: the quantity the plan proposes for the current period, the buyer's decision, and the planned ordering occasions. A period is one day at the store" |
| **Recalculation** (`/v1/order-proposal-recalculation`) | The run that makes, recomputes and removes the proposals |

**Key characteristics:**

- A rule states only what it changes. Each value comes from the highest-priority rule in force that states it.
- "A product that no rule gives a policy gets no order proposal."
- Proposals are made and removed by the recalculation only. A buyer writes a decision; nothing else on a proposal is written.
- `POST /v1/order-proposals/placeOrders` places one ordinary [purchase order](purchasing.md#purchase-orders) for each store and supplier.
- "A changed rule takes effect at the next order proposal recalculation": a changed rule moves no proposal until then.
- Numbers differ by type. A replenishment rule's quantities and `priority` are JSON numbers; a proposal's quantities are strings.

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/replenishment-rules` | `supply-chains:read`, `supply-chains:write` | `supply-chains:write` |
| `/v1/order-proposals`, its `actions` and `/placeOrders` | `supply-chains:read`, `supply-chains:write` | `supply-chains:write` |
| `/v1/order-proposal-recalculation` | `supply-chains:write` | `supply-chains:write` |
| `<product>/replenishment`, `…/progression` | `products:read` | read-only |

`read:api` carries `supply-chains:read` and `products:read`, so it reads the rules, the proposals and a product's replenishment. The recalculation is a `404` under `supply-chains:read` and `read:api`, for the `GET` too. The rules and the proposals are a `404` under `products:read`.

**A write under the read scope is a silent `200`, as everywhere.** Under `supply-chains:read`, a `PATCH` of a rule or of a proposal's `decidedQty` answers `200` and stores nothing, a `POST` to `placeOrders` answers `200` `null` and places nothing, and a proposal's `actions` reads `null`. See [gotcha 41](../common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

**References follow the scopes of what they refer to.** A member that refers outside the key's scopes reads `null`, or empty for a list:

| Member | Reads with |
|---|---|
| A proposal's `product` and `package` | a scope that reaches products, such as `products:read` |
| A proposal's `route`, an occasion's `route` | a scope that reaches supply routes, such as `logistics:read` |
| An occasion's `orderItem` | a scope that reaches order rows, such as `orders.sales:read` |
| `orders` in the answer of `placeOrders` | a scope that reaches orders, such as `orders.sales:read`. Without one the list is `[]`, though the orders are placed and `ordered` counts them |
| The product nodes of a rule's `product` condition | a scope that reaches products, such as `products:read`. Under `supply-chains:write` alone `include` reads empty, and a write of it is dropped: see below |
| `sources`, `matchedRules`, `override` and `site` of a product's replenishment | scopes that reach rules and agents, such as `supply-chains:read` beside `products:read`. Under `products:read` alone the values read, `sources` is empty, `matchedRules` is `[]` and `site` is absent |

Under `supply-chains:read` alone a proposal reads `site`, `supplier` and the numbers. Under `read:api` it reads the product too, and not the route.

**A rule's `product` condition is written with `products:read` beside `supply-chains:write`.** Under `supply-chains:write` alone a `POST` or `PATCH` that names products in `product.include` or `product.exclude` answers `200` and stores none of them. The answer reads `"product": {"include": [], "exclude": []}`, and a rule without an included product covers every product: a rule meant for one category then gives its policy to the whole catalogue, at every site it covers. A product that does not exist is not refused either. An exception sent under that key is refused, because its one product is dropped: `400` `An override names exactly one product and one site and excludes none.` Read `product` in the answer of every write of a rule.

**The scope set for an integration that runs purchasing from proposals** is `supply-chains:write`, `products:read`, `logistics:read` and `orders.sales:read`. One that writes the rules needs `supply-chains:write` and `products:read`. A recalculation of one holding needs scopes that reach the product and the store it names: under `supply-chains:write` alone the product is not found.

---

## Replenishment Rules

"What an order proposal is computed from for the products and sites the rule covers: a replenishment policy, a forecast method, a safety stock, a stock ceiling, a seasonal profile and adjustment curves. Each of these comes from the highest-priority rule in force that states it, so a rule states only what it changes. A product that no rule gives a policy gets no order proposal. The exception for one product at one site is a rule too, consulted before every other."

Every member is part of a plain `GET`; an unset one is left out.

| Member | Type | Description |
|---|---|---|
| `identifiers` | identifiers | The identifiers of the rule |
| `name` | string | "The name of the rule. A rule needs one; an exception created without one is named after its product and site" |
| `organisation` | agent | "The organisation that owns the rule; priorities are unique within it." It defaults on creation to the supplier owner of the caller's organisation: the organisation itself where no supplier owner reaches it. For a key bound to a store that a supplier owner reaches, the rule, and with it its priority, belongs to the company, not the store. For an exception it defaults to its site's company, and is not changed afterwards. A key without an organisation names it in the body |
| `override` | boolean | "Whether the rule is the exception for one product at one site … Set on creation only, with exactly one product and one site included and nothing excluded" |
| `priority` | number | "The order in which rules are consulted, highest first; unique within the organisation. Left out or null, it is the organisation's highest priority plus 10. An exception has none" |
| `validFrom` | string | "The first day the rule applies, YYYY-MM-DD, at the site; empty for no start" |
| `validTo` | string | "The last day the rule applies, inclusive, YYYY-MM-DD; empty for no end" |
| `site` | agent condition | `include` and `exclude`. "The sites the rule applies to, matched through the groups a site belongs to; no included site means every site, and an excluded site is never matched" |
| `product` | product condition | `include` and `exclude`. "The products the rule applies to, matched through their ancestors; no included product node means every product" |
| `policy` | replenishment policy | "The replenishment method with its parameters, written whole: a parameter left out is cleared. Null leaves the method to rules of lower priority" |
| `forecast` | forecast model | "The forecast method with its parameters, written whole. Null leaves it to rules of lower priority, and without any to the learned model" |
| `safetyStock` | number | "A floor on the stock position under MinMax, CoverDays and ServiceLevel, in the unit safetyStockUnit names" |
| `safetyStockUnit` | `"Units"` \| `"Days"` | "The unit of safetyStock; null means units" |
| `ceilingQty` | number | "Ceiling on the stock position, in units. For a product whose hazard class limits orders it is also the limit that approving a purchase order enforces" |
| `profile` | forecast curve | "The seasonal shape the rule's products are forecast with, in place of the learned one: a curve of kind Profile, written whole; its kind may be left out. Null removes it" |
| `profileScaling` | `"Verbatim"` \| `"ScaledToSeasonality"` | "How strongly the products follow the profile: as drawn, or scaled to each product's own seasonality. Read with a profile only" |
| `adjustments` | forecast curve[] | "Curves laid over the forecast, of kind Multiplier or Offset. The list is one value: a write replaces it and [] clears it" |

**A policy** is one value, `{"method": …}` with the parameters of that method:

| Member | Type | Description |
|---|---|---|
| `method` | `"MinMax"` \| `"CoverDays"` \| `"ServiceLevel"` \| `"Optimized"` | "MinMax reorders at a minimum up to a maximum. CoverDays lets each delivery cover a number of days of sales. ServiceLevel orders up to a demand quantile. Optimized leaves the quantity to the planner" |
| `minStockQty` | number | "MinMax: the reorder point, in units" |
| `maxStockQty` | number | "MinMax: the order-up-to level, in units. Left out, a delivery covers the demand until the next one" |
| `coverDays` | number | "CoverDays: the days of sales a delivery covers, counting its own day; 0 covers until the next delivery" |
| `serviceLevel` | number | "ServiceLevel: the demand quantile to order up to, above 0 and below 1; 0.95 is 95 %" |

**A forecast** is one value too:

| Member | Type | Description |
|---|---|---|
| `method` | `"Learned"` \| `"Legacy"` | "Learned is the forecaster's own model. Legacy is an average of recent sales" |
| `basis` | `"DayByDayLastWeek"` \| `"AverageLastXDays"` | "Legacy: last week's sales weekday by weekday, or the average of the last windowDays days. Defaults to DayByDayLastWeek" |
| `zeroSalesFill` | `"WeeklySalesPerStockDay"` \| `"WeeklySalesPerSellingDay"` \| `"WeekMax"` \| `"Zero"` | "Under DayByDayLastWeek, what a weekday that sold nothing last week is forecast at: the week's sales over its days in stock, over its days with sales, the week's best day, or nothing. Defaults to Zero" |
| `windowDays` | number | "Under AverageLastXDays, the number of days averaged: a whole number above zero" |

**A curve** (`profile`, and each element of `adjustments`) is "One value per slot of a cycle, laid over a forecast or giving it its seasonal shape":

| Member | Type | Description |
|---|---|---|
| `kind` | `"Profile"` \| `"Multiplier"` \| `"Offset"` | "What a value is: a share of the cycle, a factor where 1 is no change, or units where 0 is no change" |
| `cycle` | `"Weekday"` \| `"Monthday"` \| `"Month"` \| `"Isoweek"` | "What the values run over: 7 weekdays from Monday, 31 days of the month, 12 months from January, or 52 ISO weeks, where week 53 counts as week 52" |
| `interpolate` | boolean | "Draw straight lines between the values that are set, instead of leaving an unset one at no change. Not read on a Profile" |
| `name` | string | "A name for the curve" |
| `values` | (number \| null)[] | "One number or null per slot of the cycle; null is unset" |

### Creating a Rule

Min/max for every product of a category, at every site, by a key bound to the company:

```json
POST /v1/replenishment-rules
[{
  "identifiers": { "com.example.ruleId": "dairy-minmax" }, "name": "Dairy, min/max", "priority": 10,
  "product": { "include": [{ "@type": "product category", "identifiers": { "com.example.catId": "DAIRY" } }] },
  "policy": { "method": "MinMax", "minStockQty": 10, "maxStockQty": 30 },
  "forecast": { "method": "Legacy", "basis": "DayByDayLastWeek", "zeroSalesFill": "Zero" },
  "safetyStock": 2, "safetyStockUnit": "Days"
}]
```

Response `200`:

```json
[{ "@type": "replenishment rule", "identifiers": { …, "com.example.ruleId": "dairy-minmax" }, "name": "Dairy, min/max",
   "organisation": { "@type": "company", "identifiers": { … } },
   "override": false, "priority": 10,
   "site": { "@type": "agent condition", "include": [], "exclude": [] },
   "product": { "@type": "replenishment rule product condition",
                "include": [{ "@type": "product category", "identifiers": { … }, "name": "Dairy" }], "exclude": [] },
   "policy": { "method": "MinMax", "minStockQty": 10, "maxStockQty": 30 },
   "forecast": { "method": "Legacy", "basis": "DayByDayLastWeek", "zeroSalesFill": "Zero" },
   "safetyStock": 2, "safetyStockUnit": "Days", "profileScaling": "Verbatim", "adjustments": [] }]
```

A rule states only what it changes. This one sets a ceiling for the same category and nothing else; created without a `priority`, it reads `"priority": 20`:

```json
POST /v1/replenishment-rules
[{ "identifiers": { "com.example.ruleId": "ceiling" }, "name": "Ceiling",
   "product": { "include": [{ "@type": "product category", "identifiers": { "com.example.catId": "DAIRY" } }] },
   "ceilingQty": 100 }]
```

A rule for one store and one product, with the other members. The request:

```json
POST /v1/replenishment-rules
[{
  "identifiers": { "com.example.ruleId": "butter-cover" }, "name": "Butter, a week of cover", "priority": 30,
  "validFrom": "2026-01-01", "validTo": "2027-12-31",
  "site": { "include": [{ "identifiers": { "com.example.storeId": "STORE-1" } }] },
  "product": { "include": [{ "identifiers": { "com.example.sku": "BUTTER" } }] },
  "policy": { "method": "CoverDays", "coverDays": 7 },
  "forecast": { "method": "Legacy", "basis": "AverageLastXDays", "windowDays": 28 },
  "ceilingQty": 200,
  "profile": { "cycle": "Month", "values": [1, 1, 1, 1, 1, 2, 3, 3, 1, 1, 1, 2] },
  "profileScaling": "ScaledToSeasonality",
  "adjustments": [{ "kind": "Multiplier", "cycle": "Weekday", "name": "Weekend", "values": [null, null, null, null, 1.2, 1.5, 1.5] }]
}]
```

Response `200`. The curves read back with `kind` and `interpolate` filled in:

```json
"profile": { "kind": "Profile", "cycle": "Month", "interpolate": false, "values": [1, 1, 1, 1, 1, 2, 3, 3, 1, 1, 1, 2] },
"profileScaling": "ScaledToSeasonality",
"adjustments": [{ "kind": "Multiplier", "cycle": "Weekday", "interpolate": false, "name": "Weekend",
                  "values": [null, null, null, null, 1.2, 1.5, 1.5] }]
```

**`policy`, `forecast`, `profile` and `adjustments` are each written whole.** After `PATCH {"policy": {"method": "MinMax", "minStockQty": 4}}` the rule reads `"policy": {"method": "MinMax", "minStockQty": 4}`: what the request leaves out is cleared. Send every parameter each time.

### The Exception for One Product at One Store

An exception is a rule with `"override": true`, exactly one product and one site. It is consulted before every other rule and has no priority.

```json
POST /v1/replenishment-rules
[{ "identifiers": { "com.example.ruleId": "milk-at-store-1" }, "override": true,
   "product": { "include": [{ "identifiers": { "com.example.sku": "MILK-1L" } }] },
   "site": { "include": [{ "identifiers": { "com.example.storeId": "STORE-1" } }] },
   "safetyStock": 5 }]
```

Response `200`. Created without a name, it is named after its product and site, and it reads no `priority`:

```json
[{ "@type": "replenishment rule", "identifiers": { …, "com.example.ruleId": "milk-at-store-1" }, "name": "Milk 1 l @ Store 1",
   "organisation": { "@type": "company", … }, "override": true,
   "site": { "@type": "agent condition", "include": [{ "@type": "store", …, "name": "Store 1" }], "exclude": [] },
   "product": { "@type": "replenishment rule product condition", "include": [{ "@type": "product", …, "name": "Milk 1 l" }], "exclude": [] },
   "safetyStock": 5, "profileScaling": "Verbatim", "adjustments": [] }]
```

There is one exception for each product and site, and a rule is not turned into or out of one afterwards.

### Reading and Deleting

```
GET /v1/replenishment-rules~orderBy(priority:desc)~just(name,priority)
GET /v1/replenishment-rules~where(override=true)
```

Under `~just(priority)` an exception reads `"priority": null`. `DELETE /v1/replenishment-rules/{id}` removes a rule: `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`.

### Refusals

Each is a `400` `bad request` with the text in `details`, unless said.

| Request | `details` |
|---|---|
| A rule without a name | `A replenishment rule needs a name.` |
| A key without an organisation, and no `organisation` in the body | `A replenishment rule needs an organisation: name one in "organisation", or call with a credential bound to an organization.` |
| A `priority` another rule of the organisation holds | `Priority 10 is already used by Dairy, min/max.` |
| `PATCH {"organisation": {…}}` | `The organisation of a replenishment rule cannot be changed.` |
| A policy without `method` | `A policy states its "method": MinMax, CoverDays, ServiceLevel or Optimized.` |
| A policy with an unknown member | `"minStock" is not a member of a policy.` |
| A parameter of another method | `"coverDays" does not belong to the MinMax policy.` |
| `"serviceLevel": 1` | `The service level must be above 0 and below 1.` |
| A forecast without `method` | `A forecast states its "method": Learned or Legacy.` |
| `{"method": "Learned", "basis": …}` | `"basis" does not belong to the Learned forecast.` |
| `"windowDays": 0` | `The window must be a whole number of days above zero.` |
| `zeroSalesFill` under `AverageLastXDays` | `"zeroSalesFill" belongs to the basis DayByDayLastWeek.` |
| A curve with the wrong number of values | `Curve on cycle Weekday takes 7 slots, got 5` |
| A `Profile` curve among `adjustments` | `A Profile curve is not an adjustment` |
| A curve without `cycle` | `A curve states its "cycle": Weekday, Monthday, Month or Isoweek.` |
| A negative value in a `Multiplier` curve | `A Multiplier curve's slots are not negative` |
| `"override": true` without exactly one product and one site | `An override names exactly one product and one site and excludes none.` |
| A second exception for the same product and site | `The product already has an override at the site.` |
| An exception with a `priority` | `An override has no priority of its own.` |
| `PATCH {"override": true}` on a rule, or `false` on an exception | `A rule cannot be turned into or out of an override.` |
| A product node in a condition that does not exist | `400` `failed indexing`, `Found no matching 'product node' using this index. Check identifiers.` The reference creates no product |
| A `priority` or a quantity sent as text that is no number, such as `"ten"`; a `method`, `basis` or `safetyStockUnit` outside its values | `400` `failed coercion` |

Text that holds a number is taken as the number: `"priority": "55"` is stored and reads `"priority": 55`.

---

## What Resolves for a Product at a Store

"What the replenishment rules resolve to for a product at a site today. Each value comes from the highest-priority rule in force that covers the product and the site and states it; a value no rule states is absent."

```
GET /v1/products/{id}/replenishment/{site}          one store, by key or by identifier
GET /v1/products/{id}~with(replenishment)           one element for each store
GET /v1/products/{id}/replenishment~count
```

| Member | Type | Description |
|---|---|---|
| `site` | agent | "The site the values hold for" |
| `policy` | replenishment policy | "The replenishment method with its parameters. Absent when no rule gives one: the product then gets no order proposal at the site." |
| `forecast` | forecast model | "The forecast method with its parameters; absent when no rule states one, and the product is then forecast with the learned model" |
| `safetyStock`, `safetyStockUnit` | number, string | "The floor on the stock position, in the unit safetyStockUnit names"; the unit comes from the same rule |
| `ceilingQty` | number | "The ceiling on the stock position, in units" |
| `profile`, `profileScaling` | forecast curve, string | "The seasonal shape the product is forecast with at the site"; the scaling comes from the same rule |
| `adjustments` | forecast curve[] | "The curves laid over the forecast, all from one rule; [] when no rule states any" |
| `sources` | object | "The rule each value comes from": one member for each of `policy`, `forecast`, `safetyStock`, `ceilingQty`, `profile` and `adjustments`, absent for a value no rule states |
| `matchedRules` | replenishment rule[] | "Every rule in force that covers the product at the site, highest priority first, the ones whose values lose to a higher rule included." |
| `override` | replenishment rule | "The exception for the product at the site, written at /v1/replenishment-rules; absent when there is none" |

All of it is read-only: a write answers `200` and stores nothing.

With the three rules above (`Dairy, min/max` at priority 10, `Ceiling` at priority 20, and the exception for the milk at Store 1):

```json
GET /v1/products/com.example.sku=MILK-1L/replenishment/com.example.storeId=STORE-1
```

Response `200`. Each rule is embedded whole; here each is shortened to its name:

```json
{ "@type": "product replenishment",
  "site": { "@type": "store", …, "name": "Store 1" },
  "policy": { "method": "MinMax", "minStockQty": 10, "maxStockQty": 30 },
  "forecast": { "method": "Legacy", "basis": "DayByDayLastWeek", "zeroSalesFill": "Zero" },
  "safetyStock": 5, "safetyStockUnit": "Units", "ceilingQty": 100, "adjustments": [],
  "sources": { "@type": "product replenishment sources",
               "policy": { … "Dairy, min/max" }, "forecast": { … "Dairy, min/max" },
               "safetyStock": { … "Milk 1 l @ Store 1" }, "ceilingQty": { … "Ceiling" } },
  "matchedRules": [ { … "Milk 1 l @ Store 1" }, { … "Ceiling" }, { … "Dairy, min/max" } ],
  "override": { … "Milk 1 l @ Store 1" } }
```

The same product at a store without an exception reads `"safetyStock": 2, "safetyStockUnit": "Days"` from `Dairy, min/max`, and no `override`.

- A product that no rule covers reads `{"site": …, "adjustments": [], "sources": {}, "matchedRules": []}`.
- A site that does not exist reads `200` `null`.

---

## The Stock Progression

The progression "Reads the sales, the forecast and the stock level of a product at a site over a window, in buckets of an hour, a day, a week or a month. Stores nothing". It is run with a `POST` that has a body, `{}` at the least.

```json
POST /v1/products/com.example.sku=MILK-1L/replenishment/com.example.storeId=STORE-1/progression
{ "bucket": "day" }
```

| Parameter | Type | Description |
|---|---|---|
| `bucket` | `"hour"` \| `"day"` \| `"week"` \| `"month"` | "The length of a demand row, calendar-true in UTC with weeks from Monday; day when left out" |
| `from` | date-time | "The start of the window, exclusive, at most 730 days back. Left out, 24 hours, 35 days, 26 weeks or 12 months before the current bucket, by the bucket" |
| `to` | date-time | "The end of the window, inclusive, after from and at most 120 days ahead. Left out, the same span after the current bucket" |

Response `200`, for a product that was counted into the store's stock at 4 units and has sold nothing:

```json
{ "@type": "stock progression result",
  "asOf": "2026-12-22T01:41:11.211Z",
  "demand": [],
  "levels": [
    { "@type": "stock progression level", "time": "2026-11-17T00:00:00.000Z", "level": 0, "forecast": false },
    { "@type": "stock progression level", "time": "2026-12-22T01:40:00.000Z", "level": 4, "forecast": false },
    { "@type": "stock progression level", "time": "2027-01-27T00:00:00.000Z", "level": 4, "forecast": true }
  ] }
```

| Member | Description |
|---|---|
| `asOf` | "The moment the inventory read model is current to; a row or point after it is a forecast" |
| `unavailable` | "Why nothing is answered: the site has no single default stock, or the inventory projection cannot be read. demand and levels are then empty" |
| `demand` | "One row per bucket with a movement, earliest first". A row has `start`, `end`, `sales` ("The units sold, or on a forecast row the units forecast to sell"), `returns` ("The units returned or cancelled; 0 on a forecast row") and `forecast` ("Whether the bucket starts after asOf"). A forecast row can carry three more members, each left out when the forecast states none: `variance`, a number ("The variance of a forecast row's sales, where the forecast states one; variances of products add"), `quantiles`, an object ("On a forecast row with sales and a stated spread, the 10th, 50th and 90th percentile of its sales", under the keys `"10"`, `"50"` and `"90"`), and `contributions` ("On a forecast row whose holding stores the layers of its forecast, the share of each layer: a list of layerKey, origin and value") |
| `levels` | "The stock level after each movement, earliest first; the open occasions of the product's order proposal at the site are laid over the forecast". A point has `time`, `level` and `forecast` |

The quantities of open purchase orders to the store count in the forecast levels too. The progression reads a projection that lags a write by some seconds: read again before you take an empty answer for the answer.

A store without a default stock answers `200` with a reason and two empty lists:

```json
{ "@type": "stock progression result", "unavailable": "The site has no single default stock.", "demand": [], "levels": [] }
```

| Request | Answer |
|---|---|
| A `POST` without a body | `400` `POST requests require a request body.` |
| A `GET` of the address | `200` `null` |
| `"bucket": "fortnight"` | `400` `failed coercion` |
| A `from` more than 730 days back | `400` `The progression reaches 730 days back at most.` |
| A `to` more than 120 days ahead | `400` `The progression reaches 120 days ahead at most.` |
| A `to` before `from` | `400` `"to" must be after "from".` |

The progression runs under `products:read`. It is a `404` under `supply-chains:read` alone.

---

## Order Proposals

A proposal is for one product at one store. A plain `GET` holds `identifiers`, `product`, `site`, `supplier`, `route`, `status`, `proposedQty`, `orderDay`, `nextOrderDay`, `nextProposedQty`, and `decidedQty` once there is a decision; a member without a value is left out.

| Member | Type | Description |
|---|---|---|
| `product` | product, read-only | "The product to order." |
| `site` | agent, read-only | "The store the product is ordered for" |
| `supplier` | agent, read-only | "The supplier the plan orders from" |
| `route` | supply route, read-only | "The supply route the plan orders by." See [Supply Routes](calendars-and-supply-routes.md#supply-routes) |
| `status` | string, read-only | "The stage of the current period: NothingDue, Proposed, Decided or Ordered" |
| `proposedQty` | decimal, read-only | "What the plan proposes to order in the current period. Null until computed; zero when nothing is due" |
| `decidedQty` | decimal | "The buyer's decision for the current period, in units and in whole packages of package. Null withdraws it, a decision of an earlier period too. It stands in place of proposedQty and is what placeOrders orders." |
| `orderDay` | string, read-only | "The day the first open occasion is to be ordered, YYYY-MM-DD at the store" |
| `nextOrderDay` | string, read-only | "The day the occasion after the current period's is to be ordered, YYYY-MM-DD at the store" |
| `nextProposedQty` | decimal, read-only | "What the plan proposes to order on nextOrderDay" |

Asked for with `~with(…)`:

| Member | Type | Description |
|---|---|---|
| `package` | product package, read-only | "The package the first open occasion is ordered in." |
| `policyRule` | replenishment rule, read-only | "The replenishment rule whose policy the plan follows for the product at the store" |
| `stockQty` | decimal, read-only | "The units the store can commit: on hand less what is already promised" |
| `supplierOrderQty` | decimal, read-only | "The units on open purchase orders to the store" |
| `customerOrderQty` | decimal, read-only | "The units on open customer orders at the store" |
| `limitOverrideReason` | string, read-only | "The reason given with a decision past the allowed maximum order point" |
| `limitOverrideConfirmedBy` | agent, read-only | "Who confirmed a decision past the allowed maximum order point" |
| `warningSummary` | string, read-only | "How the warnings of the current period stand: Blocking, Informing or NoneOutstanding; null without a warning. While Blocking, the decision cannot be changed and no order is placed" |
| `needsAttention` | boolean, read-only | "Whether the proposal awaits the buyer: it is Proposed or Decided, or nothing is due and its warningSummary is Blocking or Informing" |
| `entries` | order proposal entry[], read-only | "The planned ordering occasions, earliest arrival first" |
| `actions` | object | `decide` and `applyProposal`; see [Deciding](#deciding). Reads under the write scope |

`status` is `Ordered` when the proposal was ordered in the period, else `Decided` when it holds a decision, else `Proposed` when `proposedQty` is above zero, else `NothingDue`. A proposal that was ordered keeps reading `Ordered`, with its `decidedQty` and without an `orderDay`, on the days after the order as well: `Ordered` alone does not say that the order was placed on the day of the read.

An occasion (an element of `entries`):

| Member | Type | Description |
|---|---|---|
| `supplier` | agent | "The supplier the occasion is ordered from" |
| `route` | supply route | "The supply route the occasion is ordered by." |
| `package` | product package | "The package the occasion is ordered in." |
| `orderingAt` | date-time | "The latest moment to place the order" |
| `arriveTime` | date-time | "When the goods arrive" |
| `qty` | decimal | "The planned quantity, in units" |
| `orderItem` | trade order item | "The purchase order row the occasion became; null while it is open." |

`orderingAt` is the moment the route accepts the order, whatever its description says: the opening of the ordering window the plan orders in. It is not a deadline. On a route whose `orderingCalendar` is open on Thursday from 08:00 to 12:00, an occasion reads `"orderingAt": "2026-12-24T08:00:00.000Z"`, and the window stays open until 12:00. The same holds for the `orderingAt` of a [route's cycle](calendars-and-supply-routes.md#supply-routes).

### Reading

A proposal with an order due:

```json
GET /v1/order-proposals/{key}
200
{ "@type": "order proposal", "identifiers": { "@type": "common identifiers", "key": "<key>" },
  "product": { "@type": "product", …, "name": "Milk 1 l", "gtin": [], "status": "Active" },
  "site": { "@type": "store", …, "name": "Store 1" },
  "supplier": { "@type": "company", …, "name": "Supplier AB" },
  "route": { "@type": "supply route", …, "name": "Supplier AB to Store 1", …, "transitTime": "P2D" },
  "status": "Proposed", "proposedQty": "42",
  "orderDay": "2026-12-22" }

GET /v1/order-proposals/{key}/entries/0
200
{ "@type": "order proposal entry", "supplier": { …, "name": "Supplier AB" },
  "route": { …, "name": "Supplier AB to Store 1" }, "package": { …, "name": "Carton of 6", "size": "6", … },
  "orderingAt": "2026-12-22T02:49:29.128Z", "arriveTime": "2026-12-24T02:49:29.128Z", "qty": "42" }
```

In this example it is 22 December 2026; the product has 4 units in stock, with a `MinMax` policy of 20 to 48, a carton of 6 and a route without calendars: the one occasion is ordered at the moment of the recalculation and arrives after the route's `transitTime`. `nextOrderDay` and `nextProposedQty` are left out when the plan holds no later occasion.

A proposal with nothing due and no planned occasion, read with `~with(policyRule,stockQty,supplierOrderQty,customerOrderQty,needsAttention,entries)`:

```json
{ "@type": "order proposal", "identifiers": { "@type": "common identifiers", "key": "<key>" },
  "product": { "@type": "product", …, "name": "Milk 1 l", "gtin": [], "status": "Active" },
  "site": { "@type": "store", …, "name": "Store 1" },
  "status": "NothingDue", "proposedQty": "0",
  "policyRule": { "@type": "replenishment rule", …, "name": "Dairy, min/max", … },
  "stockQty": "4", "supplierOrderQty": "0", "customerOrderQty": "0",
  "needsAttention": false, "entries": [] }
```

- The first open occasion gives the proposal its `orderDay`, `package`, `supplier` and `route`.
- A proposal is addressed by its key. It can be given an identifier of your own with `PATCH {"identifiers": {"com.example.proposalId": "milk-store-1"}}` and is then addressed by it too. An identifier of its product does not address it.
- Filters and order go by the scalar members:

```
GET /v1/order-proposals~where(status=Proposed)
GET /v1/order-proposals~where(needsAttention=true)
GET /v1/order-proposals~where(warningSummary=Blocking)
GET /v1/order-proposals~where(orderDay>=2026-12-05)
GET /v1/order-proposals~where(site/identifiers/com.example.storeId=STORE-1)~orderBy(proposedQty:desc)~just(identifiers,status,proposedQty,decidedQty,orderDay)
```

### When a Proposal Has an Order Due

A rule with a policy makes the proposal. Whether it proposes an order depends on three more things, and a recalculation after each change:

| What | Without it, the proposal reads |
|---|---|
| The product is in the assortment the store uses, and its assortment context there names a `primarySupplier`. A store whose `assortmentOwner` is `null` uses its own assortment, and the context to write is the store's; see [Assortments → Editing a Context](assortments.md#editing-a-context) | `"status": "NothingDue"`, `"proposedQty": "0"`, no `supplier`, `"entries": []`: the example above. A product that is in the assortment without a `primarySupplier` keeps this proposal through every run. A product that is not in the assortment has a proposal only when a run of one holding made it, and the next whole run removes it. For a product that is discontinued in the assortment a run of one holding makes none: the answer is `200` `[]` and no proposal. A proposal that existed before the product was discontinued stays until the next whole run. See [The Recalculation](#the-recalculation) |
| A [supply route](calendars-and-supply-routes.md#supply-routes) from that supplier to the store that is valid today and can be scheduled | `NothingDue` with the `supplier` and `"entries": []`. A route past its `untilDate` or without a `transitTime` gives no occasion |
| The route's first open occasion is ordered today | `NothingDue` with the occasion ahead |

The package of the product's supply relation with the supplier is not needed. With one, `proposedQty` is in whole packages.

The third row, for a route whose `orderingCalendar` is open on Monday and Thursday mornings, read on a Tuesday:

```json
{ "@type": "order proposal",
  "status": "NothingDue", "proposedQty": "0",
  "orderDay": "2026-12-24", "nextOrderDay": "2026-12-24", "nextProposedQty": "28",
  "needsAttention": false }
```

The proposal is due on its `orderDay`. The whole path, request by request, is in [From Replenishment Rule to Purchase Order](../../guide/examples/replenishment.md).

### What Is Not Written

Proposals are made and removed by [the recalculation](#the-recalculation): "none is created or deleted here".

| Request | Answer |
|---|---|
| `POST /v1/order-proposals` with a body without `identifiers` | `200` `[null]` for a list, `201` `null` for a single object, and none is made |
| `POST /v1/order-proposals` with `identifiers` that match no proposal | `400` `failed indexing`, `Found no matching 'order proposal' using this index. Check identifiers.` |
| `DELETE /v1/order-proposals/{key}` | `400` `An order proposal cannot be deleted; the recalculation removes the proposals of holdings that are no longer replenished.` |
| `DELETE /v1/order-proposals` | `200` `{"deletedCount": 0, "info": "Nothing happened"}` |
| `PUT` at an address that is no proposal | `404` |
| `PATCH {"proposedQty": "99", "status": "Ordered"}` | `200`, and neither changes |

---

## Deciding

A buyer's decision is `decidedQty`. There are three ways to write it:

| Request | What it does |
|---|---|
| `PATCH <proposal> {"decidedQty": "48"}`, `PUT <proposal>/decidedQty`, `DELETE <proposal>/decidedQty` | Writes or withdraws the decision |
| `POST <proposal>/actions/applyProposal` with `true` | "Takes proposedQty as the decision of the current period." `false` and `null` run nothing |
| `POST <proposal>/actions/decide` with `{"quantity": …, "reason": …}` | "Records the buyer's decision for the current period, also when decidedQty holds the same number from an earlier period, with the reason that confirms a decision past a soft order limit". `"quantity": null` withdraws |

The two actions can also be sent inside a `PATCH` of `actions`: `{"actions": {"applyProposal": true}}`.

```json
PATCH /v1/order-proposals/{key}
{ "decidedQty": "48" }
200
{ "@type": "order proposal", …, "status": "Decided", "proposedQty": "42", "decidedQty": "48", "orderDay": "2026-12-22" }
```

- A decision makes the status `Decided`. `null` withdraws it and the status is `Proposed` or `NothingDue` again. `0` is a decision.
- A decision is in whole packages of the proposal's `package`.
- The status of a call at an action's own address is not the outcome. Read the proposal afterwards: `status`, `decidedQty`. See [Methods and Actions](../methods-and-actions.md).
- A `POST` to an action needs a body: `true`, an object, or `{}`.

**A decision holds for the day it was made.** A decision that was not ordered on its day is withdrawn by the next recalculation (the daily run, a whole run or a run of that holding). Until that run it reads `Decided` and counts under `earlierDecision`; after it the proposal is undecided again and counts under `withoutDecision`. Decide and place the orders on the same day.

Between midnight at the store and that recalculation, the decision still reads in `decidedQty` with `"status": "Decided"`, and it is not ordered. Writing the same number to `decidedQty` changes nothing; `actions/decide` with that number makes it today's. After the recalculation the proposal has no `decidedQty` and reads `Proposed` or `NothingDue`: there is no number to repeat, so decide it anew.

### Order Limits

Where the product's hazard class limits orders, the `ceilingQty` of its replenishment is the allowed maximum order point, and stock on hand and on open supplier orders counts against it.

- A hard limit refuses the commit of a purchase order past it: `tryApprove` answers `400` `Exceeding the allowed maximum order point is not possible: <product name>` with `info.breaches[]` of `product`, `ceilingQty` and `headroom`. The request and its answer are in [Dangerous Goods → The Order Limit of a Hazard Class](dangerous-goods.md#the-order-limit-of-a-hazard-class).
- A hard limit refuses a decision past it too, with or without a `reason`: see [Refusals](#refusals).
- A soft limit takes a decision above it with a `reason` through `actions/decide`:

```json
POST /v1/order-proposals/{key}/actions/decide
{ "quantity": "28", "reason": "Campaign week 53" }
```

Response `200` `null`. The proposal then reads:

```json
{ "@type": "order proposal", "status": "Decided", "proposedQty": "16", "decidedQty": "28",
  "limitOverrideReason": "Campaign week 53",
  "limitOverrideConfirmedBy": { "@type": "person", "identifiers": { … } } }
```

`limitOverrideConfirmedBy` is the agent the caller acts for. Both members read until another decision within the limit or the order; `{"quantity": null}` withdraws the decision, and `limitOverrideReason` reads `null` again. In this example the class of the product has `"orderLimitMode": "Soft"`, the ceiling is 20 and 2 units are on hand: the plan proposes 16, and a decision of 28 without a `reason`, by `decidedQty` or by `actions/decide`, answers `400` with `"info": {"ceilingQty": "20", "headroom": "18"}`. The modes are in [Dangerous Goods → The Order Limit of a Hazard Class](dangerous-goods.md#the-order-limit-of-a-hazard-class).

### Warnings

`warningSummary` is `Blocking`, `Informing`, `NoneOutstanding` or `null`. "While Blocking, the decision cannot be changed and no order is placed". The API reads the summary only: a warning's kind and its figures are not read through the API, and a `Blocking` proposal is released in the back office, where the warning is acknowledged.

### Refusals

| Request | Answer |
|---|---|
| A decision that is not whole packages | `400` `A decision of 7 is not whole packages of 6.` |
| A negative decision | `400` `A decision is zero or more; null withdraws it.` |
| Text that is no number | `400` `failed coercion`, target type `decimal` |
| A decision by `decidedQty` on a proposal without a planned occasion, `"0"` included | `409` `state conflict`, `There is no planned occasion to carry an order; run the recalculation first.` |
| `applyProposal` on a proposal that reads `NothingDue` with `"proposedQty": "0"` and no planned occasion | `200` `null`; the proposal then reads `"status": "Decided"`, `"decidedQty": "0"`, `"needsAttention": true`. `placeOrders` counts it under `withoutDecision`. `{"decidedQty": null}` withdraws it |
| `applyProposal` on a proposal that is ordered or decided, or not computed | `409` `The proposal cannot be applied: it is already ordered or decided, or nothing has been computed for it.` |
| `decide` with `{}` | `400` `Name the quantity to decide in "quantity"; null withdraws the decision.` |
| A `POST` to an action without a body | `400` `POST requests require a request body.` |
| A decision on a proposal that was ordered today | `409` `Orders were placed for this proposal today; the decision opens again tomorrow.` |
| A decision while `warningSummary` is `Blocking` | `409` `A warning must be acknowledged before changing the decision.` |
| A decision above a hard limit, with or without a reason | `400` `Exceeding the allowed maximum order point is not possible.` with `"info": {"ceilingQty": "20", "headroom": "18"}`: a ceiling of 20 with 2 units on hand |
| A decision above a soft limit without a reason | `400` `The decision exceeds the allowed maximum order point; confirm it with a reason through actions/decide.` with the same `info` |

After either of the last two refusals the proposal reads as before. The refusal of a hard limit at the commit of a purchase order: see [Dangerous Goods → The Order Limit of a Hazard Class](dangerous-goods.md#the-order-limit-of-a-hazard-class).

---

## Placing the Orders

"Places purchase orders for the current period's decisions of the named order proposals: one order for each store and supplier, a row for each proposal, arriving when the proposal's first open occasion does. Only a decision above zero is ordered, and a proposal is ordered once in a period".

```json
POST /v1/order-proposals/placeOrders
{ "proposals": [ { "identifiers": { "key": "<milk>" } },
                 { "identifiers": { "key": "<butter>" } },
                 { "identifiers": { "key": "<cheese>" } } ] }
```

Response `200`, for three proposals of one store and supplier: the milk decided at 48, the butter decided at 20, the cheese undecided:

```json
{ "@type": "order proposal place orders results",
  "orders": [
    { "@type": "trade order", "identifiers": { "@type": "trade order identifiers", "key": "<key>" },
      "timestamp": "2026-12-22T02:50:17.425Z",
      "supplier": { "@type": "company", …, "name": "Supplier AB" },
      "customer": { "@type": "store", …, "name": "Store 1" },
      "currency": { "@type": "currency", "identifiers": { …, "currencyCode": "SEK" } },
      "invoiceAddresses": [ { "@type": "address", "line1": "Storgatan 1", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE" } ],
      "deliveryAddresses": [],
      "items": [ { "@type": "trade order item", "identifiers": { … }, "product": { …, "name": "Butter 500 g", … },
                   "quantity": "20", "classification": "Goods", "totalAmount": "0", "unitAmountInclVat": "0",
                   "discountAmountInclVat": "0", "vatPercentage": "25" },
                 { "@type": "trade order item", "identifiers": { … }, "product": { …, "name": "Milk 1 l", … },
                   "quantity": "48", "classification": "Goods", "totalAmount": "0", "unitAmountInclVat": "0",
                   "discountAmountInclVat": "0", "vatPercentage": "25" } ],
      "status": ["New"], "totalAmount": "0", "balanceAmount": "0" } ],
  "ordered": 2, "capped": 0, "blocked": 0, "alreadyOrdered": 0, "withoutDecision": 1,
  "earlierDecision": 0, "withoutOccasion": 0, "withoutSupplier": 0, "withoutArrival": 0 }
```

**The order's `customer` is the agent that is the customer towards suppliers for the store.** The store is always in `buyers`. In the example no supplier owner reaches Store 1, so the store is the `customer` and the order is placed under the trade relationship between the supplier and the store. Where the tenant's supplier owner reaches the store, the `customer` is that company: an order placed for a store of such a company reads `"customer": {"@type": "company", …}`, `"buyers": [{"@type": "store", …}]`, and in `relationship` the company's trade relationship with the supplier. See [A store's order under the company's relationship](../../guide/examples/suppliers.md#a-stores-order-under-the-companys-relationship).

The currency is the `defaultCurrency` of the trade relationship the order is placed under: the one between the supplier and the `customer`. `invoiceAddresses` holds the buying store's invoice address, or its main address when it has none, in both cases. An order placed for a relationship without a currency has none. The package of a proposal comes from the same relationship: a [supply relation](../../guide/examples/product-packages.md#section-4-supply-relations--linking-packages-to-trade-terms) written under the relationship between the supplier and the store is not read while the store orders under its company's.

The same request again answers `"orders": []`, `"ordered": 0`, `"alreadyOrdered": 2`, `"withoutDecision": 1`.

The answer counts every named proposal, and the counters need not add up to the number of proposals named. A proposal whose decision was cut to less, and not to nothing, counts under `ordered` and under `capped`:

| Member | Counts |
|---|---|
| `ordered` | "The proposals ordered" |
| `capped` | "The proposals whose decision was cut to the allowed maximum order point, those cut to nothing included" |
| `blocked` | "The proposals left unordered because a proposal of the same store and supplier has a warning that requires acknowledgement" |
| `alreadyOrdered` | "The proposals already ordered in the current period" |
| `withoutDecision` | "The proposals without a decision above zero" |
| `earlierDecision` | "The proposals whose decision was made in an earlier period" |
| `withoutOccasion` | "The proposals without an open occasion" |
| `withoutSupplier` | "The proposals whose first open occasion names no supplier" |
| `withoutArrival` | "The proposals whose first open occasion has no arrival time" |

- **`capped` overlaps `ordered`.** A decision of 18 under a hard limit of 20, made with 2 units on hand, is ordered as 10 when 10 units are on hand at the time of `placeOrders`: the proposal counts under both, and it then reads `"status": "Ordered"`, `"decidedQty": "18"`, `"supplierOrderQty": "10"`. That request named five proposals and answered `"ordered": 4, "capped": 1, "withoutDecision": 1`. Read the quantity of each row of the order.
- **`200` is not "ordered".** A request that orders nothing answers `200` too: read the counters. A proposal with nothing due and no decision answers `"orders": [], "ordered": 0, "withoutDecision": 1`.
- **The order is an ordinary purchase order** in status `["New"]`: the supplier, the `customer` (see above), the store in `buyers`, a row for each proposal with the decided quantity, and the occasion's `arriveTime` as the row's `expectedArrivalTime`. It takes its values as any new order does; see [What a New Purchase Order Takes, and from Where](purchasing.md#what-a-new-purchase-order-takes-and-from-where).
- Afterwards the proposal reads `"status": "Ordered"`, `supplierOrderQty` holds the quantity, `needsAttention` is `false`, and the occasion's `orderItem` is the order row.
- A proposal with a warning that requires acknowledgement holds back every named proposal of its store and supplier: they count under `blocked`.

| Request | Answer |
|---|---|
| No `proposals`, or an empty list | `400` `Name the proposals to order in "proposals".` |
| A reference that matches no proposal | `400` `Every proposal in "proposals" must match exactly one existing order proposal.` with `"info": {"invalidItem": {"identifiers": {"key": "…"}}}`. Nothing is ordered |

---

## The Recalculation

"Recalculates every order proposal as the daily job does: the forecast pass, and the recompute of every proposal from the new forecasts."

| Request | What it does |
|---|---|
| `POST /v1/order-proposal-recalculation` with `{}` | Recalculates every holding |
| `POST /v1/order-proposal-recalculation` with `{"product": <ref>, "site": <ref>}` | "recalculates this one holding instead of all: its forecast, then its proposal, which is created when the rules give the product a policy at the site and it has none." |
| `GET /v1/order-proposal-recalculation` | "the counts of the last run on this server" |

```json
POST /v1/order-proposal-recalculation
{ "product": { "identifiers": { "com.example.sku": "MILK-1L" } },
  "site": { "identifiers": { "com.example.storeId": "STORE-1" } } }
```

Response `200` `[]`. The proposal is there afterwards, and its `policyRule` names the rule. A holding whose rules give no policy gets no proposal. A run of one holding does not ask whether the product is in the store's assortment: it makes the proposal of a product outside it too, and that proposal lasts until the next whole run.

The `POST` answers `[]` for a whole run as well. The counts are read with the `GET`. Before any whole run:

```json
{ "@type": "order proposal recalculation", "holdings": 0, "forecasted": 0, "skipped": 0, "failed": 0,
  "proposals": 0, "computed": 0, "withoutPolicy": 0,
  "unavailable": "no recalculation has run on this server" }
```

After a whole run on a tenant where the rules give four products of one store a policy:

```json
{ "@type": "order proposal recalculation", "holdings": 7, "forecasted": 4, "skipped": 3, "failed": 0,
  "proposals": 4, "computed": 4, "withoutPolicy": 0 }
```

Three of the four proposals were there before the run, made by runs of one holding, and the run made the fourth.

The counts can read `0` while proposals exist. They are those of the last whole run: proposals made by a run of one holding are not in them, and a restart of the server empties them. Count the proposals with `GET /v1/order-proposals~count`.

A whole run removes the proposals that no rule covers any more, the ordered ones included: after the rules are deleted, the next whole run reads `"proposals": 0, "computed": 0` and the collection is empty. It also removes the proposal of a product that is not in the assortment the store uses, and of one whose assortment context there reads `"discontinued": true`, whatever the rules say. And it makes the proposal of every product in a store's assortment that the rules give a policy, also where no run of one holding was sent.

**One run at a time.** A `POST` with `{}` while a whole run is in flight, the daily one included, starts nothing. It answers `200` `[]` at once, and the counts then read zeros with the reason:

```json
{ "@type": "order proposal recalculation", "holdings": 0, "forecasted": 0, "skipped": 0, "failed": 0,
  "proposals": 0, "computed": 0, "withoutPolicy": 0,
  "unavailable": "a recalculation is already running" }
```

When the run in flight ends, the counts are its own.

Two requests can be answered by two server processes, and each process keeps the counts of the whole runs it ran itself. The counts of one answer need not cover a run that another request started: two `GET`s sent one after the other can answer the counts of two different runs, or `no recalculation has run on this server` after a run has ended. Read the counts as a rough sign that a run ended, and the collection for what it made.

| Member | Description |
|---|---|
| `holdings` | "The holdings the forecast pass considered" |
| `forecasted` | "The holdings given a stored forecast" |
| `skipped` | "The holdings with too little history to forecast" |
| `failed` | "The holdings whose forecast failed" |
| `proposals` | "The proposals considered" |
| `computed` | "The proposals given a number, a deliberate zero included" |
| `withoutPolicy` | "The proposals whose rules state no policy the planner runs" |
| `unavailable` | "Why the run stopped short; absent when it ran through". `no recalculation has run on this server` before any whole run, `a recalculation is already running` after a `POST` that met a run in flight |

The counts are those of the last whole run of the server process that answers the `GET`. A run of one holding leaves them as they were.

| Request | Answer |
|---|---|
| `product` without `site`, or `site` without `product` | `400` `Name both "product" and "site", or neither.` |
| A product that is not found | `400` `The product was not found; pass a reference to an existing one.` |
| A site that is not found | `400` `The site was not found; pass a reference to an existing one.` |

---

## Endpoint Matrix

| Operation | Method | Endpoint | Notes |
|---|---|---|---|
| List rules | GET | `/v1/replenishment-rules` | `~orderBy(priority:desc)`, `~where(override=true)` |
| Create a rule | POST | `/v1/replenishment-rules` | `"override": true` for the exception |
| Change a rule | PATCH | `/v1/replenishment-rules/{id}` | `policy`, `forecast`, `profile`, `adjustments` whole |
| Delete a rule | DELETE | `/v1/replenishment-rules/{id}` | |
| What resolves | GET | `/v1/products/{id}/replenishment/{site}` | `products:read` |
| Stock progression | POST | `/v1/products/{id}/replenishment/{site}/progression` | A body, `{}` at the least |
| List proposals | GET | `/v1/order-proposals` | `~where(needsAttention=true)` |
| Get a proposal | GET | `/v1/order-proposals/{key}` | `~with(entries,package,policyRule,…)` |
| Decide | PATCH | `/v1/order-proposals/{key}` | `{"decidedQty": …}`; `null` withdraws |
| Take the proposal | POST | `/v1/order-proposals/{key}/actions/applyProposal` | `true` |
| Decide with a reason | POST | `/v1/order-proposals/{key}/actions/decide` | `{"quantity": …, "reason": …}` |
| Place orders | POST | `/v1/order-proposals/placeOrders` | `{"proposals": [<references>]}` |
| Recalculate | POST | `/v1/order-proposal-recalculation` | `{}` or `{"product": …, "site": …}`; `supply-chains:write` |
| Counts of the last run | GET | `/v1/order-proposal-recalculation` | `supply-chains:write` |

---

## Pitfalls

- **`policy`, `forecast`, `profile` and `adjustments` of a rule are each written whole.** Send every parameter each time.
- **Numbers differ by type.** A rule's quantities and `priority` are JSON numbers; a proposal's quantities are strings. An [order rule's](purchasing.md#order-rules) `priority` is a string too.
- **A changed rule moves no proposal until the next recalculation.**
- **A decision that was not ordered on its day is withdrawn by the next recalculation** (the daily run, a whole run or a run of that holding). Until that run it reads `Decided`, is not ordered and counts under `earlierDecision`: `actions/decide` with the same number makes it today's; a write of the same number to `decidedQty` does not. After it the proposal is undecided again and counts under `withoutDecision`. Decide and place the orders on the same day.
- **`placeOrders` answers `200` also when nothing was ordered.** Read the counters. Under `supply-chains:write` alone it places the orders and lists none.
- **A `POST` to the recalculation answers `[]`.** The counts are a `GET`, and they are those of the last whole run of the server process that answers: a run that another request started can be missing from them.
- **A `POST` to an action or to the progression needs a body**: `true`, an object, or `{}`.
- **A proposal is not deleted through the API** (`400`), and a `POST` to the collection makes none.
- **A warning shows only as `warningSummary`.** One that is `Blocking` is acknowledged in the back office; the API does not release it.
- **A rule's products are written with `products:read` beside `supply-chains:write`.** Without it the write answers `200`, the `product` condition is dropped, and the rule covers every product. See [Scopes](#scopes).
- **`capped` overlaps `ordered`** in the answer of `placeOrders`: the counters need not add up to the proposals named.
- **A second whole recalculation while one runs starts nothing** and answers `200` `[]` at once.
- **A purchase order for a store takes from the trade relationship it is placed under**: the one between the supplier and the store, or the one between the supplier and the store's company where the tenant's supplier owner reaches the store. See [What a New Purchase Order Takes, and from Where](purchasing.md#what-a-new-purchase-order-takes-and-from-where).

---

## Related Guides

- [From Replenishment Rule to Purchase Order](../../guide/examples/replenishment.md): one story, request by request, from the supplier of a product to the placed order
- [Calendars and Supply Routes](calendars-and-supply-routes.md): the route a proposal orders by, its cycles and its calendars
- [Purchasing](purchasing.md): the purchase order that `placeOrders` makes, order rules and supplier instructions, deliveries and returns
- [Methods and Actions](../methods-and-actions.md): how a call to an action is made and what it answers
- [Credentials → Scopes](../credentials.md#scope-names)
