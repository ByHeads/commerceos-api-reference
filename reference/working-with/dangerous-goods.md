# Working with Dangerous Goods

This guide covers what the API holds about dangerous goods: hazard classes and how each enforces a stock ceiling, dangerous goods by UN number, what a product carries (its dangerous good, its net content, its fire category), the fire permit of a site, and the journal of confirmed limit overrides.

---

## Table of Contents

1. [Overview](#overview)
2. [Scopes](#scopes)
3. [Hazard Classes](#hazard-classes)
4. [Dangerous Goods](#dangerous-goods)
5. [Dangerous Goods on a Product](#dangerous-goods-on-a-product)
6. [The Order Limit of a Hazard Class](#the-order-limit-of-a-hazard-class)
7. [Fire Permits](#fire-permits)
8. [The Journal of Confirmed Limit Overrides](#the-journal-of-confirmed-limit-overrides)
9. [Endpoint Matrix](#endpoint-matrix)
10. [Pitfalls](#pitfalls)
11. [Related Guides](#related-guides)

---

## Overview

| Collection | What it holds | Written |
|---|---|---|
| `/v1/hazard-classes` | The classes of dangerous goods, each with its `orderLimitMode` | yes |
| `/v1/dangerous-goods` | Dangerous goods by UN number | yes |
| `/v1/products` | A product's `dangerousGood`, `netVolume`, `netMass`, `fireCategory` | yes |
| `/v1/fire-permits` | One permit per site: the litres the site may hold in each fire category | yes, never deleted |
| `/v1/dangerous-good-limit-overrides` | A buyer's confirmations of orders past a soft limit | no |

---

## Scopes

All five are read under `products:read` and written under `products:write`. References to agents and orders need more: a permit's `site` and `responsible` and an override's `confirmedBy` and `site` are read only with a scope that reads agents (`supply-chains:read` or `org:read`), and an override's `order` with one that reads orders.

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/hazard-classes`, `/v1/dangerous-goods`, `/v1/products`, `/v1/fire-permits` | `products:read`, `products:write` | `products:write` |
| `/v1/dangerous-good-limit-overrides` | `products:read`, `products:write` | |
| `/v1/trade-orders` | `orders.sales:read`, `orders.sales:write` | `orders.sales:write` |
| `/v1/replenishment-rules`, `/v1/order-proposals` | `supply-chains:read`, `supply-chains:write` | `supply-chains:write` |

The names of all scopes are in [Credentials → Scope names](../credentials.md#scope-names).

---

## Hazard Classes

| Member | Type | Description |
|---|---|---|
| `identifiers` | object | `key`, `code` and external identifiers |
| `name` | string | "Human-readable name (e.g., 'Flammable liquids')" |
| `code` | string | "Division code (e.g., '3', '6.1', '1.1D')" |
| `flammable`, `corrosive`, `oxidizing`, `toxic`, `explosive` | boolean | Whether the class involves such substances |
| `adr` | boolean | "Whether this class is in scope for the European ADR road-transport agreement" |
| `orderLimitMode` | `None`, `Soft` or `Hard` | "How the stock ceiling is enforced when an article of this class is ordered past it: not at all, with a confirmation, or by capping the order" |

```bash
POST /v1/hazard-classes
[{"identifiers": {"com.example.hazardId": "class-3"}, "name": "Flammable liquids", "code": "3",
  "flammable": true, "orderLimitMode": "Hard"}]

# A class is addressed by the identifier you gave it, or by key=<key>
GET /v1/hazard-classes/com.example.hazardId=class-3
# -> {"@type": "hazard class", "identifiers": {"key": "3988…", "code": "3", "com.example.hazardId": "class-3"},
#     "name": "Flammable liquids", "code": "3", "flammable": true, "corrosive": false, "oxidizing": false,
#     "toxic": false, "explosive": false, "adr": false, "orderLimitMode": "Hard"}

GET /v1/hazard-classes~where(orderLimitMode=Hard)~just(name,code)
# -> [{"@type": "hazard class", "name": "Flammable liquids", "code": "3"}]
```

`code` shows in `identifiers` and is no address: `GET /v1/hazard-classes/code=3` answers `200` `null`. Read a class by its code with `GET /v1/hazard-classes~where(code=3)`.

`orderLimitMode` reads `null` until it is set, and is in a plain `GET` once it is. A mode that is none of the three is a coercion `400` (`Invalid data format. A value could not be coerced to the expected target type.`).

---

## Dangerous Goods

| Member | Type | Description |
|---|---|---|
| `identifiers` | object | `key`, `unNumber` ("The four-digit UN number identifying this dangerous good (e.g., '1090', '1203')") and external identifiers |
| `properShippingName` | string | "The proper shipping name for this dangerous good" |
| `hazardClass` | reference | "The hazard class for this dangerous good". Written as a reference to a class by its `key` or by an identifier you gave it. The class needs a `code` that no other class has. The class is stored and its order limit applies, but the member reads `null`: see [The Order Limit of a Hazard Class](#the-order-limit-of-a-hazard-class) |
| `packingGroup` | `I`, `II` or `III` | "The packing group for this dangerous good (I, II, or III)" |
| `limitedQuantityThreshold` | decimal | "Maximum quantity per inner packaging for limited quantity exemptions" |
| `limitedQuantityUnit` | `Liter`, `Milliliter`, `Kilogram` or `Gram` | "Unit for the limited quantity threshold" |

```bash
POST /v1/dangerous-goods
[{"identifiers": {"unNumber": "1263", "com.example.dgId": "paint"}, "properShippingName": "PAINT",
  "packingGroup": "II", "limitedQuantityThreshold": "5", "limitedQuantityUnit": "Liter"}]

# Addressed by its UN number
GET /v1/dangerous-goods/unNumber=1263
# -> {"@type": "dangerous good", "identifiers": {"key": "35df…", "unNumber": "1263", "com.example.dgId": "paint"},
#     "properShippingName": "PAINT", "packingGroup": "II", "limitedQuantityThreshold": "5", "limitedQuantityUnit": "Liter"}
```

---

## Dangerous Goods on a Product

| Member | On | Description |
|---|---|---|
| `dangerousGood` | product, family | "Dangerous goods classification for this product/family". A variant with none of its own reads its family's |
| `netVolume` | product | "The net volume of one unit of the product, the content marked on the container, in volumeUnit. Counted by dangerous-goods stock totals; not the outer volume." |
| `volumeUnit` | product | `Liter`, `Milliliter`, `CubicCentimeter`, `CubicMeter`, `FluidOunce` or `Gallon`: "The unit netVolume is given in. Litres when unset. Applied before netVolume in the same request." |
| `netMass` | product | "The net mass of one unit of the product, the content marked on the container, in massUnit. Counted by dangerous-goods stock totals for goods measured by mass; not the packaged mass." |
| `massUnit` | product | `Kilogram`, `Gram`, `Milligram`, `MetricTon`, `Ounce`, `Pound` or `Stone`: "The unit netMass is given in. Kilograms when unset. Applied before netMass in the same request." |
| `fireCategory` | product, family | `FlammableGas`, `Aerosol`, `FlammableLiquid`, `CombustibleLiquid` or `Other` |

None of them is in the default body of a product: ask with `~with(…)` or `~just(…)`.

```bash
PATCH /v1/products/com.example.sku=PAINT-WHITE-1L
{"dangerousGood": {"identifiers": {"unNumber": "1263"}}, "fireCategory": "FlammableLiquid"}

GET /v1/products/com.example.sku=PAINT-WHITE-1L~just(dangerousGood,fireCategory)
# -> {"@type": "product",
#     "dangerousGood": {"@type": "dangerous good", "identifiers": {"key": "35df…", "unNumber": "1263", "com.example.dgId": "paint"},
#                       "properShippingName": "PAINT", "packingGroup": "II", "limitedQuantityThreshold": "5", "limitedQuantityUnit": "Liter"},
#     "fireCategory": "FlammableLiquid"}

# Every product of one dangerous good
GET /v1/products~where(dangerousGood/identifiers/unNumber=1263)~just(name)
# -> [{"@type": "product", "name": "Wall paint white 1 l"}]
```

### Net content of a product

The net content is what one unit holds: 750 ml of paint, 1.2 kg of gas. The content is what is stored, so a change of the unit alone converts the number that is read.

```bash
PATCH /v1/products/com.example.sku=PAINT-WHITE-1L
{"netVolume": "750", "volumeUnit": "Milliliter"}
GET /v1/products/com.example.sku=PAINT-WHITE-1L~just(volumeUnit,netVolume)
# -> {"@type": "product", "volumeUnit": "Milliliter", "netVolume": "750"}

# The unit alone: the same content, read in litres
PATCH /v1/products/com.example.sku=PAINT-WHITE-1L
{"volumeUnit": "Liter"}
GET /v1/products/com.example.sku=PAINT-WHITE-1L~just(volumeUnit,netVolume)
# -> {"@type": "product", "volumeUnit": "Liter", "netVolume": "0.75"}

# By mass
PATCH /v1/products/com.example.sku=PAINT-WHITE-1L
{"netMass": "1200", "massUnit": "Gram"}
GET /v1/products/com.example.sku=PAINT-WHITE-1L~just(massUnit,netMass)
# -> {"@type": "product", "massUnit": "Gram", "netMass": "1200"}
```

- `null` clears a member. A number written without a unit is in litres, or kilograms, and the unit then reads `null`
- A product family has none of the four: a write of them there answers `200` and stores nothing
- A unit that is none of its values is a coercion `400`

### Fire category

`fireCategory` is "the fire-permit category the article counts in when its dangerous good does not decide it, such as a liquid with a flash point above 60 °C, which carries no UN number; empty means derived from the dangerous good". A product and a family each have their own: a variant does not read its family's, though it reads its family's `dangerousGood`. A product joins a family through `parentGroup`; a product has no `family` member, and a body with `"family": {…}` answers `200` and leaves the product outside the family. A category that is none of the five is a coercion `400`.

---

## The Order Limit of a Hazard Class

`orderLimitMode` says how a stock ceiling is enforced when an article of the class is ordered past it. The class is the `hazardClass` of the product's dangerous good. The ceiling is that of the replenishment rule in effect for the product at the buying site (`ceilingQty`), and it is held against the site's stock position: what is on hand plus what is on open supplier orders.

| Mode | Through the API |
|---|---|
| `None` | No limit |
| `Soft` | A decision on an order proposal that takes the product past its ceiling needs a reason. Without one, by `decidedQty` or by `actions/decide`, it is refused with `400` `The decision exceeds the allowed maximum order point; confirm it with a reason through actions/decide.` and `"info": {"ceilingQty": …, "headroom": …}`. `POST <proposal>/actions/decide` with `{"quantity": …, "reason": …}` answers `200`, and the proposal reads the reason in `limitOverrideReason`. See [Replenishment → Order Limits](replenishment.md#order-limits). The journal of confirmations is [below](#the-journal-of-confirmed-limit-overrides). The approval of a purchase order is not held to a soft limit: `tryApprove` on an order past the ceiling answers `200`, the order reads `["Committed"]`, no reason is asked and nothing is written to the journal |
| `Hard` | The commit of a purchase order whose lines take a product past its ceiling is refused with `400` `Exceeding the allowed maximum order point is not possible: <product names>`. A decision on an order proposal above the ceiling is refused too, with or without a `reason`: `400` `Exceeding the allowed maximum order point is not possible.` ([Replenishment → Refusals](replenishment.md#refusals)) |

The chain is built with four writes: the class, the dangerous good with its class, the product with its dangerous good, and a replenishment rule with a `ceilingQty` for the product at the store.

```bash
PATCH /v1/dangerous-goods/unNumber=1263
{"hazardClass": {"identifiers": {"com.example.hazardId": "class-3"}}}
# -> 200. The class is stored, and the member does not read it:
GET /v1/dangerous-goods/unNumber=1263~just(hazardClass)
# -> {"@type": "dangerous good", "hazardClass": null}

POST /v1/replenishment-rules
[{"identifiers": {"com.example.ruleId": "paint-ceiling"}, "name": "Paint ceiling",
  "site": {"include": [{"identifiers": {"com.example.storeId": "STORE-STOCKHOLM"}}]},
  "product": {"include": [{"identifiers": {"com.example.sku": "PAINT-WHITE-1L"}}]},
  "ceilingQty": 20}]

# The class is Hard, the store holds none of the product and has no other order for it.
# A purchase order for 50 is made and reads ["New"]. Its approval:
PATCH /v1/trade-orders/com.example.orderId=PO-7/actions
{"tryApprove": true}
# -> 400
# {"@type": "bad request", "error": "The request was invalid and could not be processed.",
#  "details": "Exceeding the allowed maximum order point is not possible: Wall paint white 1 l",
#  "info": {"breaches": [{"product": {"identifiers": {"key": "9c1e…"}}, "ceilingQty": "20", "headroom": "0"}]}}
```

- The order stays `["New"]`. `PATCH <order> {"actions": {"tryApprove": true}}` and `POST <order>/actions/tryApprove` answer the same `400`.
- An order that reaches the ceiling is approved: with a ceiling of 20, orders of 16 and 4 are both committed, and an order of 1 after them is refused.
- **A refused order keeps counting while it is `New`.** With 16 units on committed orders and a refused order of 10 left `New`, an order of 4 is refused too. A refused order cannot be cancelled or deleted: `tryCancel` answers `400` `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.`, and a `DELETE` of the order answers `200` with `deletedCount` `0` and leaves it. Delete its lines (`DELETE /v1/trade-orders/{id}/items/{item}`) or lower their quantity to free the ceiling.
- **The class is written by `key` or by an identifier of yours**, when the dangerous good is created or by `PATCH`. A reference by `{"identifiers": {"code": "…"}}` answers `400` `failed indexing`, and nothing is stored.
- **Give every class a `code` of its own before a dangerous good names it.** A class is created without a `code`, and with a `code` another class has, with `200` both times. A dangerous good that names a class without a `code` fails with a server error and is not written; do not send it again. A dangerous good that names a class whose `code` another class shares is written with `200`, and its order limit goes by all the classes of that code. Where the classes that have an `orderLimitMode` set carry one and the same mode, `Soft` or `Hard`, whatever their number, that limit holds: with two classes `Hard` and a ceiling of 20, an order of 50 is refused, and with two classes `Soft` a decision of 28 without a reason is refused. A class with no mode set does not count: one class `Hard` beside one without a mode refuses the order of 50 too. Where the set modes differ, there is no order limit: with one class `Hard`, the other `None` and a ceiling of 20, orders of 50 and of 1 are both approved. Give the class a `code` of its own, write `hazardClass` on the dangerous good again, and the next order past the ceiling is refused. A class is not deleted through the API: `DELETE /v1/hazard-classes/{id}` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`.
- **`hazardClass` reads `null` whatever was written**, in a plain read, with `~just(hazardClass)` and at `/v1/dangerous-goods/{id}/hazardClass`, and a filter on it matches nothing. The order limit is the one way to see that the class is in place.
- A product whose dangerous good has no class, and a product with no dangerous good, are approved past the ceiling.

---

## Fire Permits

A fire permit is "a site's permit for flammable goods: the litres it may hold in each fire category, with the permit's reference, its last day and the person responsible for it. A site has one permit: creating one for a site that has a permit writes that permit. A permit cannot be deleted."

| Member | Type | Description |
|---|---|---|
| `identifiers` | object | `key` and external identifiers |
| `site` | reference | "The site the permit is for. On creation it defaults to the organization the credential is bound to. It cannot be changed afterwards." |
| `reference` | string | "The permit's number or reference at the issuing authority" |
| `validUntil` | string | "The last day the permit is valid, as a date (YYYY-MM-DD)" |
| `responsible` | reference | "The person answering for the permit at the site" |
| `warningPercentage` | number | "The share of a permitted quantity, in percent, at which a category counts as near its limit". `null` when unset, and 90 is then counted |
| `flammableGasLitres` | decimal | "Litres of flammable gas the permit allows. Null or a quantity that is not positive sets no limit." |
| `aerosolLitres` | decimal | Litres of aerosols the permit allows |
| `flammableLiquidLitres` | decimal | Litres of flammable liquids, flash point up to 60 °C, the permit allows |
| `combustibleLiquidLitres` | decimal | Litres of combustible liquids, flash point above 60 °C, the permit allows |

```bash
POST /v1/fire-permits
[{"identifiers": {"com.example.permitId": "permit-stockholm"},
  "site": {"identifiers": {"com.example.storeId": "STORE-STOCKHOLM"}},
  "reference": "BF-2026-014", "validUntil": "2027-06-30",
  "responsible": {"identifiers": {"com.example.personId": "anna"}},
  "warningPercentage": 85, "flammableGasLitres": "60", "aerosolLitres": "100",
  "flammableLiquidLitres": "500", "combustibleLiquidLitres": "1000"}]
# -> 200

GET /v1/fire-permits/com.example.permitId=permit-stockholm
# -> {"@type": "fire permit", "identifiers": {"key": "eb8e…", "com.example.permitId": "permit-stockholm"},
#     "site": {"@type": "store", "identifiers": {…}, "name": "Store Stockholm"},
#     "reference": "BF-2026-014", "validUntil": "2027-06-30",
#     "responsible": {"@type": "person", "identifiers": {…}, "fullName": "Anna Berg", "givenName": "Anna", "familyName": "Berg"},
#     "warningPercentage": 85, "flammableGasLitres": "60", "aerosolLitres": "100",
#     "flammableLiquidLitres": "500", "combustibleLiquidLitres": "1000"}

# A second create for the same site writes the site's permit
POST /v1/fire-permits
[{"identifiers": {"com.example.otherId": "second"},
  "site": {"identifiers": {"com.example.storeId": "STORE-STOCKHOLM"}}, "validUntil": "2028-01-31"}]
# -> 200, the same permit:
#    "identifiers": {"key": "eb8e…", "com.example.permitId": "permit-stockholm", "com.example.otherId": "second"}, …, "validUntil": "2028-01-31"

# The permit of one site
GET /v1/fire-permits~where(site/identifiers/com.example.storeId=STORE-STOCKHOLM)~just(reference,validUntil)
# -> [{"@type": "fire permit", "reference": "BF-2026-014", "validUntil": "2028-01-31"}]

DELETE /v1/fire-permits/com.example.permitId=permit-stockholm
# -> 400 "A fire permit cannot be deleted."
```

- A plain `GET` holds every member that has a value
- `site` defaults to the organization the key is bound to, also when it is sent as `null`. It cannot change afterwards; the same site sent again is accepted
- **A second create for a site writes that site's permit.** An identifier in a new namespace is added to the permit. An identifier in a namespace the permit already has replaces the old value, which then reads `null`: keep one identifier for each site
- The API holds the permit. The litres on hand in each category, counted against it, are shown in the back office: no route answers them

| Request | Answer |
|---|---|
| No `site`, with a key that is bound to no organization | `400` `A fire permit needs a site: name one in "site", or call with a credential bound to an organization.` |
| Another site, or `null`, on an existing permit | `400` `The site of a fire permit cannot be changed.` |
| A `DELETE` | `400` `A fire permit cannot be deleted.` |
| `validUntil` that is no date, or a date with a time | `400` `Invalid date format: '<text>'.` |

---

## The Journal of Confirmed Limit Overrides

`/v1/dangerous-good-limit-overrides` holds "a buyer's confirmation of an order past a soft dangerous goods limit: who confirmed what quantity, at which site, against which ceiling, and why. The system records one when an order proposal is approved into an order and when a supplier order is committed. It cannot be created or changed." It is read under `products:read` and `products:write` alike.

| Member | Type | Description |
|---|---|---|
| `timestamp` | datetime | "When the buyer confirmed" |
| `confirmedBy` | reference | "The person who confirmed" |
| `site` | reference | "The site whose ceiling was passed" |
| `product` | reference | "The dangerous goods article" |
| `order` | reference | "The supplier order the confirmation committed, when it was one" |
| `quantity` | decimal | "The quantity the buyer confirmed" |
| `ceilingQty` | decimal | "The ceiling on the site's stock position at the time" |
| `position` | decimal | "The site's stock position at the time: on hand plus on order" |
| `reason` | string | "The buyer's reason for going past the limit" |
| `source` | `Proposal` or `Order` | "Where the confirmation was given: 'Proposal' in the order proposals, 'Order' at the commit of a supplier order" |

```bash
GET /v1/dangerous-good-limit-overrides
# -> []        (nothing confirmed yet)
```

Through the API one request writes the journal: `POST /v1/order-proposals/placeOrders`, for each proposal it orders past a soft limit. The row has `"source": "Proposal"`, the reason given with `actions/decide`, and the placed order in `order`. With a ceiling of 20, 2 units on hand and a decision of 28:

```bash
GET /v1/dangerous-good-limit-overrides~just(timestamp,confirmedBy~just(fullName),site~just(name),product~just(name),quantity,ceilingQty,position,reason,source)
# -> [{"@type": "dangerous good limit override", "timestamp": "2026-12-22T23:01:13.470Z",
#      "confirmedBy": {"@type": "person", "fullName": "Anna Berg"}, "site": {"@type": "store", "name": "Store Stockholm"},
#      "product": {"@type": "product", "name": "Wall paint white 1 l"},
#      "quantity": "28", "ceilingQty": "20", "position": "2", "reason": "Campaign week 53", "source": "Proposal"}]
```

A purchase order approved through the API past a soft ceiling writes no row: after `tryApprove` on such an order, `GET /v1/dangerous-good-limit-overrides~where(source=Order)~count` answers `0`. The approval through the API asks for no confirmation and records none.

---

## Endpoint Matrix

| Goal | Method | Endpoint |
|---|---|---|
| List hazard classes | GET | `/v1/hazard-classes` |
| Set a class's order limit | PATCH | `/v1/hazard-classes/{id}` with `{"orderLimitMode": "Hard"}` |
| A dangerous good by UN number | GET | `/v1/dangerous-goods/unNumber={number}` |
| Classify a product | PATCH | `/v1/products/{id}` with `{"dangerousGood": {…}}` |
| A product's net content | GET | `/v1/products/{id}~just(netVolume,volumeUnit,netMass,massUnit)` |
| Create or write a site's permit | POST | `/v1/fire-permits` |
| Change a permit | PATCH | `/v1/fire-permits/{id}` |
| A site's permit | GET | `/v1/fire-permits~where(site/identifiers/{namespace}={value})~just(reference,validUntil)` |
| The override journal | GET | `/v1/dangerous-good-limit-overrides` |

---

## Pitfalls

1. **A change of `volumeUnit` or `massUnit` alone converts the number read; the content stays.** Send the unit with the number.
2. **A site has one fire permit.** A second create for the site writes that permit, and an identifier in a namespace the permit already has replaces the old one: keep one identifier for each site.
3. **A fire permit is never deleted.** `DELETE` answers `400`. Change the permit instead.
4. **A soft limit needs a reason.** A decision on an order proposal above a soft limit is `400` without a `reason` and `200` with one, through `actions/decide` ([Replenishment → Order Limits](replenishment.md#order-limits)). A hard limit takes no reason.
5. **The net content is on the product, not on the family.** A write of `netVolume` to a family answers `200` and stores nothing.
6. **A dangerous good's `hazardClass` reads `null` after it is written.** The class is stored and its order limit applies: see [The Order Limit of a Hazard Class](#the-order-limit-of-a-hazard-class).
7. **An order refused by a hard limit stays `New` and keeps counting against the ceiling.** It cannot be cancelled or deleted: delete its lines (`DELETE /v1/trade-orders/{id}/items/{item}`) or lower their quantity to free the ceiling.

---

## Related Guides

- [Products](products.md) - The product members around these: groups, families, instance types
- [Purchasing](purchasing.md) - Purchase orders, whose commit a hard limit can refuse
- [Stock](stock.md) - Stock on hand at a site
