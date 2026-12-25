# Discount Rules Examples

Curl examples for discount rules, manual discounts, and trade restrictions.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> `com.heads.id=ourcompany` stands for your own company. Read its identifiers with
> `GET /v1/company~just(identifiers,name)` and use one of them. The read takes `org:read` and answers
> the company the key is bound to. A key bound to a store, or to no organization, reads `null` there,
> and a store's key does not read its company at `GET /v1/store` either: the identifier then comes from
> whoever holds a key bound to the company.

> **See also:** [Examples Index](../examples.md) | [Discount Coupons](./discount-coupons.md) | [Orders & Fulfillment](./orders.md) | [Customer Groups](../../reference/working-with/customers.md#customer-groups) | [Reference Documentation](../../reference/)

---

## Discount Rule Anatomy

A discount rule defines **when** and **how** discounts apply. Key properties:

| Property | Purpose |
|----------|---------|
| `seller` / `buyer` | Scope the rule to specific sellers or buyer groups. The `buyer` condition accepts **customer group** identifiers (see [Customer Groups and Buyer Conditions](#customer-groups-and-buyer-conditions)). Use `include`/`exclude` arrays with identifier references. |
| `currency` | Restrict to specific currencies (e.g., `{"currencyCode": "SEK"}`). Name the currencies here, or set `includesAllCurrencies`; a rule with no currency condition applies in all. |
| `time` | Optional validity window with `start` and `end` dates (ISO format). Both bounds are optional; see [Updating a Rule's Validity Window](#updating-a-rules-validity-window) for the merge and validation rules when changing one. |
| `phase` | Determines evaluation order. Rules in lower-priority phases apply first; higher-priority phases can stack on top. Name a phase that exists by its identifier alone; a `name` or a `priority` in the rule's body writes the phase itself (see [Example 1](#example-1-employee-apparel-percentage-discount-category-based)). |
| `items` | A **named map** of item groups. Each key (e.g., `"phone"`, `"plan"`) defines a group with `include`/`exclude` arrays, optional `atLeast`/`atMost` quantity constraints, and optional `worthAtLeast`/`worthAtMost` value thresholds. The value thresholds are compared in the rule's own base: with `includesTax: false` against the net value, with `includesTax: true` against the gross value including VAT and surcharges (see [Example 10](#example-10-cart-value-threshold-spend-x-get-discount-on-y)). Set `includeAll: true` to match all products without listing specific groups (see [Using `includeAll` for Cart-Wide Rules](#using-includeall-for-cart-wide-rules)). |
| `where.equals` | Links item groups by matching property paths (e.g., ensuring a phone's IMEI matches a plan's phoneImei for bundle discounts). |
| `effects` | Array of effect objects. Each effect must include `@type`, which items it targets, and how it applies. |
| `effects[].@type` | Effect type: `"percentage discount rule effect"`, `"fixed reduction discount rule effect"` ([Example 15](#example-15-fixed-reduction-distributed-across-cart-items)), `"fixed price discount rule effect"` ([Example 18](#example-18-fixed-price-per-unit-each-item-for-799)), or `"package discount rule effect"` ([Example 19](#example-19-package-price-any-3-t-shirts-for-499)). |
| `effects[].items` | **Must reference keys from the `items` map** (e.g., `["phone"]` or `["item1", "item2"]`). |
| `effects[].multiplicity` | `"PerUnit"` (applies to each qualifying unit) or `"PerApplication"` (applies once per rule match). Two effect types constrain it: a **fixed price** effect supports `PerUnit` only (with `PerApplication` the rule is stored, reads an entry in `errors` and is skipped when a sale is priced — see [Example 18](#example-18-fixed-price-per-unit-each-item-for-799)); a **package** effect is always one application over the whole match, whatever is stored (see [Example 19](#example-19-package-price-any-3-t-shirts-for-499)). |
| `effects[].targeting` | `"All"` (affects all matching items), `"LowestValue"` (targets the cheapest), or `"HighestValue"` (targets the dearest). What the two pick depends on `multiplicity`: with `PerUnit` the single cheapest (dearest) unit of the match; with `PerApplication` every unit of the cheapest (dearest) of the groups the effect names. A 3-for-2 needs `PerUnit`: with `PerApplication` and one group all three units are free. |
| `effects[].minimumResultingPrice` | Floor price after discount (prevents negative prices). The lowest per-unit value the effect may leave, in the rule's own base. Works alongside the per-product cap `maxDiscountPercentage` — see [Discount Caps and Vouchers](#discount-caps-and-vouchers) and [Products → Maximum Discount Percentage](../../reference/working-with/products.md#maximum-discount-percentage-maxdiscountpercentage). |
| `includesTax` | Whether the discount applies to tax-inclusive prices (`true`) or pre-tax prices (`false`). The same flag exists on prices and on fixed surcharge rules, where it says whether `amount` is gross — see [Prices That Include VAT](../../reference/working-with/prices.md#prices-that-include-vat) and [Surcharge Rules](./surcharge-rules.md). |
| `status` | `Active`, `Inactive` or `Pending`. "The status decides whether or not the rule fires at price-evaluation time. Setting Active on a rule that was stored without a validity period gives it the open period, so that it applies; `time` then reads no bounds as before." A rule created without `status` is `Active`. See [Checking a Rule: `errors` and `warnings`](#checking-a-rule-errors-and-warnings). |
| `timeOfDay` | The hours of the day in which the rule is eligible: a list of `{"start", "end"}` windows in the server's time zone. An empty list means the whole day. See [Example 20](#example-20-a-rule-for-certain-hours-and-weekdays-happy-hour). |
| `daysOfWeek` | The weekdays on which the rule is eligible, `Monday` to `Sunday`. An empty list means every weekday. See [Example 20](#example-20-a-rule-for-certain-hours-and-weekdays-happy-hour). |
| `daysOfMonth` | The days of the month on which the rule is eligible, integers 1 to 31. An empty list means every day. See [Example 20](#example-20-a-rule-for-certain-hours-and-weekdays-happy-hour). |
| `includesAllCurrencies` | Boolean. "Whether the rule applies in every currency. When true, `currency.include` is not consulted; `currency.exclude` still applies." See [Example 21](#example-21-a-rule-in-every-currency). |
| `ageRestriction` | A reference to one of `/v1/age-restrictions`: "The age restriction the till checks on every line this rule discounts". A rule for seniors can carry its 65 years this way, without an age-restricted product in the cart. `null` clears it. Not in a plain read: `~with(ageRestriction)`, and reading it takes `products:read` beside `discounts.system:read`. |
| `errors` | Read-only list of sentences. "Why the pricing engine skips this rule, one sentence each. Empty when the rule can apply; a rule with an entry gives no discount." See [Checking a Rule: `errors` and `warnings`](#checking-a-rule-errors-and-warnings). |
| `warnings` | Read-only list of sentences. "Why this rule may match nothing or be reported wrongly, one sentence each. The rule still applies where it can." |
| `actions` | One action, `remove`: "Removes the rule with its conditions and effects, as Delete in the back office does. A DELETE of the rule sets it Inactive and keeps it." See [Removing a Rule](#removing-a-rule). |
| `ignoresProductMaxDiscount` | Boolean. If true, this rule is exempt from the product max discount cap (the rule's own minimum resulting price still applies). See [Discount Caps and Vouchers](#discount-caps-and-vouchers). |
| `coupon` | Optional precondition. When set, the rule fires only if the cart presents a code that resolves to one of the coupons in `coupon.include` (and not in `coupon.exclude`). Without this field, the rule is automatic — it fires whenever its other conditions match. See [Example 17: Coupon-Bound Rule](#example-17-coupon-bound-rule-activated-only-by-a-code) and [Discount Coupons](./discount-coupons.md) for full coupon mechanics. |
| `reason` | A reference to explain why the discount was applied (shown on receipts). |
| `identifiers` | External identifiers under your own namespaced key (`com.example.id`), like any other resource; the examples use them in every path. |
| `labels` | "The labels assigned to this discount rule." The same assigned-labels member as on orders, products and agents: inline on create, `/labels` as a sub-resource, `~where(labels/<scheme>=<id>)` to filter. See [Labels on a Rule](#labels-on-a-rule). |

```bash
# List all discount rules
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-rules"

# Get discount rule by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.heads.id=employee-discount"
```

---

## Updating a Rule's Validity Window

The `time` member is merged with what is already stored, then the **resulting** window is validated: a bound you omit keeps its stored value, a bound sent as `null` is cleared, and the resulting `end` must not be earlier than the resulting `start`.

**Move a window to a new period — send both bounds in one call:**

```bash
# Rule currently valid 2026-03-01 → 2026-05-31; move the whole window to the autumn
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.discountRuleId=spring-sale" \
  -H "Content-Type: application/json" \
  -d '{
    "time": {
      "start": "2026-09-01T00:00:00",
      "end": "2026-11-30T23:59:59"
    }
  }'
```

Both bounds are validated and applied together, so this works even though the new `start` (September) is later than the stored `end` (May). Staging the change as two calls — push `end` out first, then move `start` — is still valid but unnecessary.

**Extend an end date only:**

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.discountRuleId=spring-sale" \
  -H "Content-Type: application/json" \
  -d '{"time": {"end": "2026-06-30T23:59:59"}}'
```

The stored `start` is untouched.

**Make a rule open-ended — clear a bound with `null`:**

```bash
# Runs indefinitely from its existing start
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.discountRuleId=spring-sale" \
  -H "Content-Type: application/json" \
  -d '{"time": {"end": null}}'
```

**What fails:** a single-bound patch that inverts the window against the stored counterpart — e.g. setting `start` to September while the stored `end` is still May — is rejected with `400` and `The end date, if specified, must be greater than the start date.`, and the rule is left unchanged. Send both bounds together instead.

The same `time` semantics apply to [surcharge rules](./surcharge-rules.md#update-a-surcharge-rule). See [Resource Patterns → Validity Window (`time`)](../../reference/resource-patterns.md#validity-window-time).

---

## Labels on a Rule

A discount rule carries `labels`, the same member as orders, products and agents. A label applies to discount rules when its `applicableOnlyTo` names `DiscountRule` (or an ancestor type, `TraitInstance` included), or when the member was left out on create — such a label applies to everything; a label restricted to other types is refused on a rule, as on every other resource. Do not send `"applicableOnlyTo": []`: an empty list is stored and the label then applies to nothing.

```bash
# A label for discount rules
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.labelId": "campaign-ss26"}, "title": "SS26 campaign", "applicableOnlyTo": ["DiscountRule"]}'

# Inline on create
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "ss26-tees"},
    "name": "SS26 tees",
    "seller": {"include": [{"identifiers": {"com.example.id": "ourcompany"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "includesTax": true,
    "items": {"everything": {"includeAll": true}},
    "effects": [{"@type": "percentage discount rule effect", "items": ["everything"], "percentage": "10"}],
    "labels": [{"identifiers": {"com.example.labelId": "campaign-ss26"}}]
  }'

# Read, add, remove — the sub-resource pattern of every labelled resource
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=ss26-tees/labels"
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=ss26-tees/labels" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.labelId": "needs-review"}}'
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=ss26-tees/labels/com.example.labelId=needs-review"

# Every rule of the campaign
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-rules~where(labels/com.example.labelId=campaign-ss26)"
# One rule with its labels: `labels` is in the plain read of a rule, `[]` when it has none
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=ss26-tees"

# A label whose applicableOnlyTo does not cover discount rules — including one with an empty applicableOnlyTo — is refused, 400:
#   details: "Label 'Clearance product' is not applicable for objects of this type"
```

See [Labels](labels.md) for the label resource itself.

---

## Example 1: Employee Apparel Percentage Discount (Category-Based)

This rule gives employees 10% off apparel products:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "employee-discount"},
    "name": "Employee apparel 10%",
    "seller": {"include": [{"identifiers": {"com.heads.id": "ourcompany"}}]},
    "buyer": {"include": [{"identifiers": {"com.heads.id": "employee-customers"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.heads.id": "loyalty"}, "name": "Loyalty discounts", "priority": 300},
    "items": {
      "apparel": {
        "include": [{"identifiers": {"com.heads.id": "fashion-clothes"}}],
        "exclude": [],
        "atLeast": 1
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["apparel"],
      "percentage": "10",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "reason": {"identifiers": {"com.heads.id": "employee-discount-reason"}, "name": "Employee discount"},
    "includesTax": false
  }'
```

A `phase` written with a `name` or a `priority` writes the phase itself: every rule that names the phase follows the new priority. Name a phase that exists by its identifier alone.

---

## Example 2: Phone + Plan Subsidy with Bundle Link

This rule applies a fixed SEK 2,500 reduction when a phone and matching plan are purchased together. The `where.equals` ensures the phone's IMEI matches the plan's `phoneImei` property:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "phone-plan-subsidy"},
    "name": "Phone with plan subsidy",
    "seller": {"include": [{"identifiers": {"com.heads.id": "ourcompany"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.heads.id": "subsidy"}, "name": "Subsidy", "priority": 200},
    "includesTax": true,
    "time": {"start": "2025-04-11", "end": "2035-12-11"},
    "items": {
      "phone": {
        "include": [{"identifiers": {"com.heads.id": "mobile-telephone-group"}}],
        "atLeast": 1,
        "atMost": 1
      },
      "plan": {
        "include": [{"identifiers": {"com.heads.id": "mobile-plans-group"}}],
        "atLeast": 1,
        "atMost": 1
      }
    },
    "where": {
      "equals": [
        "phone.MobileDevice::imei",
        "plan.MobilePlan::phoneImei"
      ]
    },
    "effects": [{
      "@type": "fixed reduction discount rule effect",
      "items": ["phone"],
      "amount": "2500",
      "minimumResultingPrice": "1",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "reason": {"identifiers": {"com.heads.id": "phone-plan-subsidy"}, "name": "Phone with plan"}
  }'
```

An order whose plan names a `phoneImei` that no phone line before it carries is refused whole, with `400` `Error on order item nr 2: Invalid phone reference with IMEI <imei>. A mobile device order item with this IMEI must be included before the mobile plan referencing it`, so the rule is never asked about such a pair.

---

## Example 3: Pair Discount on Two Specific SKUs

This rule gives 25% off when two specific AirPods models are purchased together:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "buy-together"},
    "name": "AirPods pair discount",
    "seller": {"include": [{"identifiers": {"com.heads.id": "ourcompany"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.heads.id": "custom"}, "name": "Custom", "priority": 500},
    "time": {"start": "2025-04-11", "end": "2035-12-11"},
    "items": {
      "item1": {
        "include": [{"identifiers": {"com.heads.id": "apple-airpods-3gen"}}],
        "exclude": [],
        "atLeast": 1,
        "atMost": 1
      },
      "item2": {
        "include": [{"identifiers": {"com.heads.id": "apple-airpods-2gen"}}],
        "exclude": [],
        "atLeast": 1,
        "atMost": 1
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["item1", "item2"],
      "percentage": "25",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "reason": {"identifiers": {"com.heads.id": "pair-discount"}, "name": "Pair discount"}
  }'
```

---

## Example 4: Percentage Discount on Category (Campaign Promo)

A simple percentage-off campaign targeting all accessories:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "campaign-accessories-20"},
    "name": "Accessories 20% off",
    "seller": {"include": [{"identifiers": {"com.heads.id": "stockholm-store"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.heads.id": "promotions"}, "name": "Promotions", "priority": 400},
    "items": {
      "accessory": {
        "include": [{"identifiers": {"com.heads.id": "accessories"}}],
        "exclude": [],
        "atLeast": 1
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["accessory"],
      "percentage": "20",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "includesTax": false,
    "reason": {"identifiers": {"com.heads.id": "campaign"}, "name": "Campaign promo"}
  }'
```

---

## Example 5: Quantity Tier Discounts (Volume Breaks)

Two rules implement tiered pricing: 5% off at 3+ items, 10% off at 5+ items. Both rules are in the same phase, so they are evaluated together:

> **Note: How Overlapping Tier Rules Work**
>
> When multiple rules match the same instances (e.g., 5 items match both `atLeast: 3` and `atLeast: 5`), the discount engine evaluates possible outcomes and selects the one that **minimizes the total price** (maximizes the customer's discount). Rules within the same phase consume instances—once an instance is discounted by one rule, it's unavailable to other rules in that phase. This means:
>
> - **Overlapping tiers compete**, and each item can only be discounted once per phase.
> - The engine automatically picks the best outcome; with 5 items, it will apply the 10% tier (better discount) rather than the 5% tier.
> - **For deterministic tiers**, use explicit ranges: `atLeast: 3, atMost: 4` for tier 1 and `atLeast: 5` for tier 2—this ensures exactly one tier matches each quantity.
> - **To stack discounts**, place rules in separate phases with different priorities; each phase operates independently on all items.

```bash
# Tier 1: 5% off when buying 3+ items
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "tier-3plus-5pct"},
    "name": "Buy 3+, get 5%",
    "phase": {"identifiers": {"com.heads.id": "promotions"}, "name": "Promotions", "priority": 400},
    "items": {
      "cart": {
        "include": [{"identifiers": {"com.heads.id": "all-products"}}],
        "atLeast": 3
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["cart"],
      "percentage": "5",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "includesTax": true
  }'

# Tier 2: 10% off when buying 5+ items
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "tier-5plus-10pct"},
    "name": "Buy 5+, get 10%",
    "phase": {"identifiers": {"com.heads.id": "promotions"}, "name": "Promotions", "priority": 400},
    "items": {
      "cart": {
        "include": [{"identifiers": {"com.heads.id": "all-products"}}],
        "atLeast": 5
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["cart"],
      "percentage": "10",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "includesTax": true
  }'
```

---

## Example 6: Bundle Deal (3-for-2)

The cheapest item is free when buying 3 from a category. Use `targeting: "LowestValue"` with 100% off:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "bundle-3for2"},
    "name": "3 for 2 on cosmetics",
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.heads.id": "promotions"}, "name": "Promotions", "priority": 400},
    "items": {
      "bundle": {
        "include": [{"identifiers": {"com.heads.id": "cosmetics"}}],
        "atLeast": 3,
        "atMost": 3
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["bundle"],
      "percentage": "100",
      "multiplicity": "PerUnit",
      "targeting": "LowestValue"
    }],
    "includesTax": true,
    "reason": {"identifiers": {"com.heads.id": "bundle"}, "name": "3-for-2 bundle"}
  }'
```

---

## Example 7: Buy X Get Y Free

Buy 2 coffees, get a mug free. Two item groups with a 100% discount applied only to the reward item:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "coffee-mug-bogo"},
    "name": "Buy 2 coffees, get mug free",
    "phase": {"identifiers": {"com.heads.id": "promotions"}, "name": "Promotions", "priority": 400},
    "items": {
      "coffee": {
        "include": [{"identifiers": {"com.heads.id": "coffee-beans"}}],
        "atLeast": 2
      },
      "mug": {
        "include": [{"identifiers": {"com.heads.id": "ceramic-mug"}}],
        "atLeast": 1,
        "atMost": 1
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["mug"],
      "percentage": "100",
      "multiplicity": "PerApplication",
      "targeting": "LowestValue"
    }],
    "includesTax": true,
    "reason": {"identifiers": {"com.heads.id": "bogo"}, "name": "Buy X get Y"}
  }'
```

---

## Example 8: Store-Specific Discount

Clearance discount limited to a single store location using the `seller` scope:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "stockholm-clearance"},
    "name": "Stockholm clearance -15%",
    "seller": {"include": [{"identifiers": {"com.heads.id": "store-stockholm"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "items": {
      "clearance": {
        "include": [{"identifiers": {"com.heads.id": "clearance"}}],
        "atLeast": 1
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["clearance"],
      "percentage": "15",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "includesTax": true,
    "reason": {"identifiers": {"com.heads.id": "clearance"}, "name": "Store clearance"}
  }'
```

---

## Example 9: Staff Discount with Floor Price

Employee discount using `buyer` scope. The `minimumResultingPrice` ensures the price never drops below a floor:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "staff-apparel-30"},
    "name": "Staff apparel 30%",
    "buyer": {"include": [{"identifiers": {"com.heads.id": "employee-customers"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "items": {
      "apparel": {
        "include": [{"identifiers": {"com.heads.id": "fashion-clothes"}}],
        "atLeast": 1
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["apparel"],
      "percentage": "30",
      "multiplicity": "PerUnit",
      "targeting": "All",
      "minimumResultingPrice": "99"
    }],
    "includesTax": false,
    "reason": {"identifiers": {"com.heads.id": "staff"}, "name": "Staff discount"}
  }'
```

---

## Example 10: Cart Value Threshold (Spend X, Get Discount on Y)

When the total cart value reaches a monetary threshold, apply a discount on specific products. This uses two item groups:

- A **qualifier group** (`allTheThings`) with `includeAll: true` and `worthAtLeast` set to the monetary threshold
- A **target group** (`accessory`) with specific product includes that receives the discount effect

A unit counts in one group of a rule. The `worthAtLeast` of `allTheThings` is met by the units that `accessory` does not take: a cart of one 10,000 SEK product and one 250 SEK accessory meets a threshold of 10,000, and does not meet one of 10,200. A qualifier that names a broad product group in `include`, with the accessories inside that group, gives no discount in any cart: name the accessory group under the qualifier's `exclude` then.

> **Warning:** An empty `include` targets no products and the rule will never match. The qualifier group matches all products with `includeAll: true` (see [Using `includeAll` for Cart-Wide Rules](#using-includeall-for-cart-wide-rules)).

The `worthAtLeast` field is a **value-based** threshold (decimal), unlike `atLeast`/`atMost` which are quantity-based. It checks the total value of matched items accumulated up to the current phase, and that value is measured in the rule's own base — it follows the rule's `includesTax`:

- `includesTax: false` — the threshold is compared against the **net** value: list price minus discounts from earlier pre-tax phases, with no VAT and no surcharges.
- `includesTax: true` — the threshold is compared against the **gross** value: VAT, surcharges such as deposits, every discount from earlier phases, and discounts already applied by other rules of the same phase in the combination being evaluated.

| Field | Type | Description |
|-------|------|-------------|
| `worthAtLeast` | `decimal?` | Minimum total value (up to this phase, in the rule's `includesTax` base) of matched products |
| `worthAtMost` | `decimal?` | Maximum total value (up to this phase, in the rule's `includesTax` base) of matched products |

> **Note:** `worthAtLeast` evaluates the accumulated value of the matched items after earlier phases, and after any rule of the same phase that already applied. This means the threshold is based on the accumulated price after earlier discount phases have been applied, not the original list price. `worthAtMost` is the mirror image.

```bash
# When purchasing for at least 10,000 SEK, get 10% off all accessories
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "cart-threshold-accessory-discount"},
    "name": "10% off accessories when purchasing for 10 000 SEK or more",
    "seller": {"include": [{"identifiers": {"com.heads.id": "ourcompany"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.heads.id": "promotions"}, "name": "Promotions", "priority": 400},
    "items": {
      "allTheThings": {
        "includeAll": true,
        "exclude": [],
        "worthAtLeast": 10000
      },
      "accessory": {
        "include": [{"identifiers": {"com.heads.id": "mobile-accessories-group"}}],
        "exclude": [],
        "atLeast": 1
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["accessory"],
      "percentage": "10",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "includesTax": true,
    "reason": {"identifiers": {"com.heads.id": "cart-threshold-promo"}, "name": "Cart threshold promotion"}
  }'
```

### How It Works

1. The `allTheThings` group matches every product with `includeAll: true`, and holds the units that `accessory` does not take. The `worthAtLeast: 10000` threshold requires their total value to be at least 10,000 SEK — VAT-inclusive, since this rule has `includesTax: true`; a rule with `includesTax: false` would compare the net value instead.
2. The `accessory` group matches products from the accessories category with at least 1 item.
3. **Both groups must match** for the rule to fire — the cart must hold 10,000+ SEK of products beside the accessory that is discounted.
4. The effect targets only the `accessory` group (10% off), leaving qualifier items at full price.

### Simpler Variant: Whole-Cart Discount

For a straightforward "spend X, get Y% off everything" rule, use a single item group:

```bash
# 10% off everything when cart exceeds 1,500 SEK
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "cart-discount-1500"},
    "name": "10% off when purchasing for 1500 SEK or more",
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.heads.id": "promotions"}, "name": "Promotions", "priority": 400},
    "items": {
      "everything": {
        "include": [{"identifiers": {"com.heads.id": "all-products"}}],
        "exclude": [],
        "worthAtLeast": 1500
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["everything"],
      "percentage": "10",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "includesTax": true,
    "reason": {"identifiers": {"com.heads.id": "value-discount-reason"}, "name": "Cart value discount"}
  }'
```

---

## Using `includeAll` for Cart-Wide Rules

The `includeAll` field on a product condition (item group) makes it match **every product in the catalog** without requiring a specific product group in `include`. This is the simplest way to build cart-wide discount rules like "10% off entire purchase."

### How `includeAll` Works

| Field | Type | Description |
|-------|------|-------------|
| `includeAll` | `boolean` | When `true`, all products match this item group. Overrides `include` but respects `exclude`. |

Key behaviors:

- **Overrides `include`** — when `includeAll: true`, the `include` array is ignored entirely. You can omit it.
- **Respects `exclude`** — you can still exempt specific products or categories using the `exclude` array.
- **Thresholds still apply** — `atLeast`, `atMost`, `worthAtLeast`, and `worthAtMost` still constrain when the rule activates.

> **Tip:** Compare with Example 10's "Simpler Variant" above, which uses `include: [{"identifiers": {"com.heads.id": "all-products"}}]` to achieve a similar result. The difference: `include` requires a pre-existing top-level product group that encompasses all products. `includeAll: true` needs no such group — it's a built-in "match everything" flag.

### Example 11: Cart-Wide Percentage Discount with `includeAll`

10% off everything when the cart total exceeds 1,500 SEK. This is the canonical `includeAll` use case:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "cart-discount-1500"},
    "name": "10% off orders over 1500 SEK",
    "seller": {"include": [{"identifiers": {"com.example.id": "ourcompany"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.example.id": "cart-phase"}},
    "includesTax": true,
    "items": {
      "everything": {
        "includeAll": true,
        "worthAtLeast": 1500
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["everything"],
      "percentage": "10"
    }],
    "reason": {
      "identifiers": {"com.example.id": "value-discount"},
      "name": "Cart value discount"
    }
  }'
```

Notice the `items` map: the `"everything"` group has no `include` array at all. `includeAll: true` means every product in the catalog matches, and `worthAtLeast: 1500` ensures the rule only fires when those items' total value reaches 1,500 SEK.

---

### Example 12: `includeAll` with Exclusions

10% off everything except gift cards. The `exclude` array is the only way to exempt products when using `includeAll`:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "cart-discount-no-giftcards"},
    "name": "10% off everything (excl gift cards)",
    "includesTax": true,
    "items": {
      "everything": {
        "includeAll": true,
        "exclude": [
          {"@type": "product category", "identifiers": {"com.example.categoryId": "gift-cards"}}
        ]
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["everything"],
      "percentage": "10"
    }]
  }'
```

Products in the "gift-cards" category are exempt even though `includeAll` matches everything else.

---

### Example 13: Staff Discount on All Products

15% staff discount with no value or quantity threshold. The `buyer` condition scopes the rule to staff members; `includeAll` means the discount applies to everything they buy:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "staff-discount"},
    "name": "Staff discount 15%",
    "includesTax": false,
    "buyer": {"include": [{"identifiers": {"com.example.id": "staff-group"}}]},
    "items": {
      "allProducts": {
        "includeAll": true
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["allProducts"],
      "percentage": "15",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }]
  }'
```

No `worthAtLeast` or `atLeast` — the rule is unconditional for staff buyers. See [Customer Groups and Buyer Conditions](#customer-groups-and-buyer-conditions) for how to set up the `"staff-group"` buyer condition.

---

### Example 14: `includeAll` with Quantity Threshold

Rule activates when 5 or more items (of any kind) are in the cart:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "bulk-5-items"},
    "name": "5% off when buying 5+ items",
    "includesTax": true,
    "items": {
      "allItems": {
        "includeAll": true,
        "atLeast": 5
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["allItems"],
      "percentage": "5",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }]
  }'
```

Without `atLeast`, the rule would activate for any non-empty cart.

---

### `includeAll` vs Explicit `include` — When to Use Which

| Approach | When to use | Example scenario |
|----------|-------------|------------------|
| `include: [specific products/categories]` | Discount targets specific product groups | "20% off electronics" |
| `includeAll: true` | Discount applies to everything in the catalog | "10% off entire cart" |
| `includeAll: true` + `exclude: [...]` | Everything except specific exemptions | "10% off all except gift cards" |
| `includeAll: true` + `worthAtLeast` | Cart-value threshold on all products | "10% off when cart > 1500 SEK" |
| `includeAll: true` + `atLeast` | Item-count threshold on all products | "5% off when buying 5+ items" |

### Pitfalls

- **`includeAll` completely overrides `include`.** If you set both, `include` is ignored. Don't combine them expecting an additive effect.
- **`exclude` still works with `includeAll`** — this is the only way to exempt specific products from the "all products" match.
- **Don't confuse `includeAll` with `~withAll`.** `includeAll` is a product condition property (matches all products). `~withAll` is a query operator that adds every member of the object asked for. Completely different concepts.
- **Thresholds still constrain activation.** `includeAll` makes the item group match all products, but `atLeast`, `atMost`, `worthAtLeast`, and `worthAtMost` still determine whether the cart contents satisfy the rule's conditions.

---

## Example 15: Fixed Reduction Distributed Across Cart Items

A fixed monetary reduction (e.g., a coupon for "250 SEK off entire purchase") applied once and distributed proportionally across all items. This uses `fixed reduction discount rule effect` with `includeAll` to target the whole cart:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "cart-fixed-reduction-250"},
    "name": "250 SEK off entire purchase",
    "includesTax": true,
    "items": {
      "allItems": {
        "includeAll": true
      }
    },
    "effects": [{
      "@type": "fixed reduction discount rule effect",
      "items": ["allItems"],
      "amount": "250",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "reason": {
      "identifiers": {"com.example.id": "coupon"},
      "name": "Coupon discount"
    }
  }'
```

### How It Works

1. **`includeAll: true`** — the `"allItems"` group matches every product in the cart without listing specific product groups (see [Using `includeAll` for Cart-Wide Rules](#using-includeall-for-cart-wide-rules)).
2. **`amount: "250"`** — the reduction, in the currency of the sale. This rule names no currency, so it takes 250 off a cart in any currency: name SEK in `currency.include` for a rule that is meant for SEK alone (see [Example 21](#example-21-a-rule-in-every-currency)).
3. **`multiplicity: "PerApplication"`** — the 250 SEK reduction is applied **once** to the entire cart, not per individual item.
4. **`targeting: "All"`** — the reduction is distributed **proportionally** across all matched items based on their relative values. An item worth 60% of the cart total absorbs 60% of the 250 SEK reduction.
5. **`includesTax: true`** — the 250 SEK amount includes VAT. The system calculates the ex-VAT portion automatically based on each item's VAT rate.

### `PerApplication` vs `PerUnit` for Fixed Reductions

The `multiplicity` field changes the meaning of the reduction dramatically:

| Multiplicity | Behavior | Example (3 items in cart) |
|---|---|---|
| `PerApplication` | Total reduction applied once, distributed across items | 250 SEK off the whole cart |
| `PerUnit` | Reduction applied to each qualifying item individually | 250 SEK off **each** item (750 SEK total) |

For coupon-style "X SEK off entire purchase" scenarios, always use `PerApplication`. Use `PerUnit` for per-item reductions like "50 SEK off each drink."

### Variant: Fixed Reduction with Exclusions

Combine with `exclude` to exempt specific products from the coupon:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "cart-fixed-reduction-250-no-giftcards"},
    "name": "250 SEK off entire purchase (excl gift cards)",
    "includesTax": true,
    "items": {
      "allItems": {
        "includeAll": true,
        "exclude": [
          {"@type": "product category", "identifiers": {"com.example.categoryId": "gift-cards"}}
        ]
      }
    },
    "effects": [{
      "@type": "fixed reduction discount rule effect",
      "items": ["allItems"],
      "amount": "250",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "reason": {
      "identifiers": {"com.example.id": "coupon"},
      "name": "Coupon discount"
    }
  }'
```

Gift card items are excluded from both the match set and the proportional distribution of the reduction.

---

## Example 16: Product-Triggered Fixed Reduction Across Cart

A variant of [Example 15](#example-15-fixed-reduction-distributed-across-cart-items) where the discount is **conditional** — it only fires when a specific trigger product is present in the cart. For example: "Buy Trigger Product, get 250 SEK off the entire cart."

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "product-trigger-reduction"},
    "name": "Buy Trigger Product, 250 SEK off cart",
    "includesTax": true,
    "items": {
      "triggerItem": {
        "include": [{"identifiers": {"com.example.id": "trigger-product"}}],
        "atLeast": 1
      },
      "allItems": {
        "includeAll": true
      }
    },
    "effects": [{
      "@type": "fixed reduction discount rule effect",
      "items": ["allItems"],
      "amount": "250",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "reason": {
      "identifiers": {"com.example.id": "coupon"},
      "name": "Coupon discount"
    }
  }'
```

### How It Works

1. **Two named item groups** — the `items` map defines `"triggerItem"` (a specific product) and `"allItems"` (everything in the cart). Both are independent item groups of the rule, evaluated separately.
2. **`"triggerItem"` with `atLeast: 1`** — the rule only activates when at least one unit of the trigger product is in the cart. Without this condition, the discount would be unconditional (like [Example 15](#example-15-fixed-reduction-distributed-across-cart-items)).
3. **Effect targets `"allItems"`, not `"triggerItem"`** — the 250 SEK reduction is distributed across the rest of the cart, not just the trigger product. The trigger product merely gates whether the discount fires.
4. **The trigger unit takes no share** — the unit that fills `"triggerItem"` is not counted in `"allItems"`, so the 250 SEK is spread over the rest of the cart. With one trigger product at 500 and one shirt at 500, the shirt carries the whole 250. A second unit of the trigger product is an ordinary unit of `"allItems"`; add an `exclude` entry on `"allItems"` to keep every unit of it out.

### Conditional vs Unconditional: Key Difference

| Scenario | `items` map | When does the discount fire? |
|---|---|---|
| [Example 15](#example-15-fixed-reduction-distributed-across-cart-items) (unconditional) | `"allItems": { "includeAll": true }` only | Always, for any non-empty cart |
| Example 16 (product-triggered) | `"triggerItem": { "include": [...], "atLeast": 1 }` + `"allItems": { "includeAll": true }` | Only when trigger product is in cart |

The `"triggerItem"` group doesn't need to appear in `effects[].items` — its presence in the `items` map with `atLeast: 1` is enough to make it a required activation condition. The effect only references the groups it acts upon.

### Variant: Exclude Trigger Product from Reduction

If the reduction should apply to all items **except** every unit of the trigger product (the unit that fills `"triggerItem"` takes no share in either rule):

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "product-trigger-reduction-excl"},
    "name": "Buy Trigger Product, 250 SEK off other items",
    "includesTax": true,
    "items": {
      "triggerItem": {
        "include": [{"identifiers": {"com.example.id": "trigger-product"}}],
        "atLeast": 1
      },
      "otherItems": {
        "includeAll": true,
        "exclude": [{"identifiers": {"com.example.id": "trigger-product"}}]
      }
    },
    "effects": [{
      "@type": "fixed reduction discount rule effect",
      "items": ["otherItems"],
      "amount": "250",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "reason": {
      "identifiers": {"com.example.id": "coupon"},
      "name": "Coupon discount"
    }
  }'
```

Here, `"otherItems"` uses `includeAll: true` with `exclude` to match everything except the trigger product. The reduction is distributed only among the non-trigger items.

---

## Example 17: Coupon-Bound Rule (Activated Only by a Code)

By default, a discount rule is **automatic** — it fires whenever its `seller`, `currency`, `items`, etc. all match. Adding a `coupon` precondition makes the rule **gated**: it fires only when the cart also presents a code that resolves to a coupon listed in `coupon.include` (and not listed in `coupon.exclude`). The coupon does not change *what* the rule does; it only adds a condition for *whether* the rule fires.

Two pieces are needed:

1. A coupon (the token customers present), created via `/v1/discount-coupons` — see [Discount Coupons](./discount-coupons.md).
2. A rule that lists that coupon under `coupon.include`. Best practice is to put coupon-bound rules in their own [discount phase](./discount-coupons.md#where-coupon-rules-sit-in-the-discount-stack) so they don't compete with automatic promotions.

```bash
# The coupon
curl -X PUT -u ":banana" \
  "https://example.app.heads.com/api/v1/discount-coupons/com.heads.id=spring-launch" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "spring-launch"},
    "issuer": {"identifiers": {"com.heads.id": "ourcompany"}},
    "code": "SPRING2026",
    "pattern": false,
    "maxRedemptions": 500
  }'

# The rule that the coupon activates
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.heads.id": "spring-launch-rule"},
    "name": "Spring launch -10%",
    "seller": {"include": [{"identifiers": {"com.heads.id": "ourcompany"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.heads.id": "dc-phase"}, "name": "Discount Coupon", "priority": 500},
    "includesTax": true,
    "coupon": {
      "include": [{"identifiers": {"com.heads.id": "spring-launch"}}],
      "exclude": []
    },
    "items": {
      "everything": { "includeAll": true }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["everything"],
      "percentage": "10"
    }],
    "reason": {"identifiers": {"com.heads.id": "spring-launch-reason"}, "name": "Spring launch"}
  }'
```

### How `coupon.include` / `coupon.exclude` Work

| Field | Meaning |
|---|---|
| `coupon.include` | One or more coupon refs. The rule fires only when the cart presents a code that resolves to **at least one** of these coupons. |
| `coupon.exclude` | One or more coupon refs. The rule **does not** fire when the cart presents a code resolving to any of these — useful for narrowing a broadly-scoped rule away from specific tokens. |
| (no `coupon` field) | The rule is automatic and ignores any coupons in the cart. |

### Multiple Coupons, One Rule

A single rule can be activated by any of several coupons — list them all in `coupon.include`. This is convenient when several codes (for example, partner-specific variants of the same promotion) should grant the same effect. Each cart that presents any one of them activates the rule, and only the coupon actually presented has its `redemptions` counter incremented.

### One Coupon, Multiple Rules

A coupon can also appear in `coupon.include` of multiple rules — for example, a single launch code that activates both a percentage discount on accessories and a fixed reduction on a specific SKU. **If the coupon is `stackable: true`,** every rule whose conditions match fires; **if it is non-stackable (the default),** the coupon is consumed by the first matching rule per phase and other rules in that phase will not see it. Either way, the coupon counts as **one redemption per finalised order** regardless of how many rules fired.

### Combining `coupon` with Other Conditions

The `coupon` precondition stacks on top of every other condition (`seller`, `buyer`, `currency`, `time`, `items`, `where.equals`, `worthAtLeast`, etc.). All of them must hold for the rule to fire — a coupon code does **not** override an unmet `time` window or an unsatisfied `items` group. If a customer's code is accepted by the engine but no discount appears, check the rule's other conditions against the cart contents (see [Failure Modes](./discount-coupons.md#failure-modes-when-a-coupon-does-not-apply)).

---

## Example 18: Fixed Price per Unit (Each Item for 799)

The `fixed price discount rule effect` brings every matched unit **down to** a set unit price. Here a campaign sells Levis 501 at 799 SEK each until the end of the year:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "levis-501-799"},
    "name": "Levis 501 for 799",
    "status": "Active",
    "includesTax": true,
    "seller": {"include": [{"identifiers": {"com.example.id": "ourcompany"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.example.id": "promotions"}, "name": "Promotions", "priority": 300},
    "time": {"start": "2026-09-15T00:00:00Z", "end": "2026-12-31T23:59:59Z"},
    "items": {
      "jeans": {"include": [{"identifiers": {"com.example.id": "levis-501"}}], "atLeast": 1}
    },
    "effects": [{
      "@type": "fixed price discount rule effect",
      "items": ["jeans"],
      "amount": "799",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "reason": {"identifiers": {"com.example.id": "campaign-price"}, "name": "Campaign price"}
  }'
```

Read the rule back with `~with(effects)`. The effect echoes as sent — decimals come back as strings, and `minimumResultingPrice` reads `"0"` unless you set it:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=levis-501-799~with(effects)"
```

```json
"effects": [{
  "@type": "fixed price discount rule effect",
  "items": ["jeans"],
  "multiplicity": "PerUnit",
  "targeting": "All",
  "minimumResultingPrice": "0",
  "amount": "799"
}]
```

### How It Works

1. **`amount` is the unit price the matched units are brought down to.** The discount per unit is the unit's current value minus `amount`. A unit that already costs `amount` or less gets no discount — the effect never raises a price.
2. **The base follows `includesTax`.** "Current value" is the unit's value after the earlier phases: the list price, earlier discounts, discountable surcharges and, for a rule with `includesTax: true`, VAT. So `amount` is a VAT-inclusive price when `includesTax` is `true` and a net price when it is `false` — the same base as the rest of the rule.
3. **`multiplicity` must be `"PerUnit"`.** See the warning below.
4. **`targeting`** — `"All"` prices every matched unit at `amount`; `"LowestValue"` / `"HighestValue"` price only the single cheapest / dearest matched unit.
5. **Floors still apply.** The effect's own `minimumResultingPrice` and the product's `maxDiscountPercentage` cap are enforced after the fixed price: a fixed price below the floor is raised to the floor. See [Discount Caps and Vouchers](#discount-caps-and-vouchers).
6. **Every matched unit gets the price.** Three matched units are three units at 799 — "each item for 799". For "three for 499 in total" use the package effect in [Example 19](#example-19-package-price-any-3-t-shirts-for-499); the [comparison table](./product-packages.md#comparison-with-other-discount-effect-types) on the packages page lines the four effect types up side by side.

> **Warning: `PerApplication` is unsupported on a fixed price effect.** The API stores a rule with `"multiplicity": "PerApplication"` on this effect type without complaint, but the rule is skipped: a sale of a matching product is priced without it, and the rule says why in `errors`: `A fixed price effect only supports PerUnit multiplicity — the rule is invalid and will not apply until it is changed.` Always send `"PerUnit"`, and read `errors` in the answer of the write. See [Checking a Rule: `errors` and `warnings`](#checking-a-rule-errors-and-warnings).

The effect type also has a collection of its own, `GET /v1/fixed-price-rule-effects`. Note that the route name has no `discount` in it, unlike `/v1/package-discount-rule-effects` and `/v1/fixed-reduction-discount-rule-effects`. All three sit in the `discounts.system:write` scope together with `/v1/discount-rules`, and read-only under `discounts.system:read`.

---

## Example 19: Package Price (Any 3 T-shirts for 499)

The `package discount rule effect` sets a **total** price for everything one application of the rule matched. Here any three T-shirts go for 499 SEK:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "tshirts-3-for-499"},
    "name": "Any 3 T-shirts for 499",
    "status": "Active",
    "includesTax": true,
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.example.id": "promotions"}, "name": "Promotions", "priority": 300},
    "items": {
      "bundle": {
        "include": [{"identifiers": {"com.example.id": "t-shirts"}}],
        "exclude": [],
        "atLeast": 3,
        "atMost": 3
      }
    },
    "effects": [{
      "@type": "package discount rule effect",
      "items": ["bundle"],
      "amount": "499",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }],
    "reason": {"identifiers": {"com.example.id": "bundle"}, "name": "3 for 499"}
  }'
```

An effect can also name two groups, `"items": ["mainItem", "bundledItem"]`, in which case `amount` is the total for one set of *both* groups together. The packages page carries two examples of package prices — [protein bars 2 for 55 and the coupon-redeemed Loyalty Glass at 0](./product-packages.md#section-6-package-discount-rule-effects).

### How It Works

1. **`amount` is the total for one application** — the price of everything the effect's `items` groups matched. The discount booked is the regular total of those units minus `amount`; if the regular total is already at or below `amount`, nothing is booked.
2. **The package size is not on the effect.** It comes from the item group's `atLeast` / `atMost`: `atLeast: 3, atMost: 3` means exactly three units per application. **Omit `atMost` and one application swallows every matched unit** — "everything in the cart for 499" — because a group without an upper bound matches all eligible units at once.
3. **The rule repeats per package.** Six T-shirts are two applications (2 × 499); seven are two packages plus one at the regular price. See [How Many Times Can a Rule Fire?](#how-many-times-can-a-rule-fire).
4. **`multiplicity` and `targeting` are stored, not consulted.** They are saved as sent and read back, but a package effect is always one application over the whole match. Send `"PerApplication"` and `"All"` so the stored record says what actually happens.
5. **`includesTax: true`** makes `amount` the consumer price including VAT; `false` makes it a net price.
6. **The package price is split over the lines in proportion to value.** Each matched line gets its own discount row, proportional to the line's value. What each line pays is in minor units, and the lines sum exactly to the package price. The discount is rounded to minor units excluding VAT; its VAT-inclusive figures are that amount with VAT added, not rounded. Equal-priced units get equal shares. `minimumResultingPrice` and a product's `maxDiscountPercentage` can clamp a share.
7. **Where you see the split.** On receipts, each line's `items[].discounts[]` entry carries `amount`, `amountInclVat`, `amountExclVat` and `rule` ("The discount rule that caused the discount to be applied, if it was applied automatically by the system"), and the line's `unitAmountAfterDiscountInclVat` is what was actually paid per unit. `amountInclVat`, `amountExclVat` and `rule` are read only when asked for (`discounts~with(rule,amountInclVat,amountExclVat)`). To know what was paid per unit read `unitAmountAfterDiscountInclVat`; do not derive it from `unitAmountInclVat` − `amountInclVat` rounded. See [Receipt Discounts & Surcharges](./receipt-discounts-surcharges.md#expanding-discount-breakdown--per-rule-detail) and [Receipts → The net unit price](../../reference/receipts.md#the-net-unit-price-unitamountafterdiscountinclvat). On trade order items only the aggregate `discountAmountInclVat` (read-only) is exposed.

**Worked numbers** for a VAT-inclusive rule at 25 % VAT, three units at 200, 200 and 300 incl. VAT (160, 160 and 240 excl.) — regular total 700, package price 499. The figures are what the receipt reads:

| Unit | Regular price incl. VAT | Discount excl. VAT (`amount`, `amountExclVat`) | `amountInclVat` | Paid (`totalAmount`, `unitAmountAfterDiscountInclVat`) |
|---|---|---|---|---|
| T-shirt A | 200 | 45.94 | 57.425 | 142.57 |
| T-shirt B | 200 | 45.94 | 57.425 | 142.57 |
| T-shirt C | 300 | 68.91 | 86.1375 | 213.86 |
| **Total** | **700** | **160.79** | **200.9875** | **499** |

The receipt reads `totalAmount` `"499"`, `totalDiscountAmount` and `totalDiscountAmountExclVat` `"160.79"`, and `totalDiscountAmountInclVat` `"200.9875"`. The lines' `unitAmountInclVat` read `"199.995"`, `"199.995"` and `"299.9975"` beside `unitAmount` 160, 160 and 240. The order reads the same VAT-inclusive figures. No member reads 57.43, 86.14 or 201.

### What Happens on a Return

The split above is made **at sale time** and recorded on the receipt. A return does not re-run the pricing rules and does not claw anything back:

- A return refunds the returned line's **recorded** net price, pro-rated by the returned quantity. Returning T-shirt C from the sale above refunds 213.86; A and B stay at 142.57 each. The customer keeps the deal on what they kept.
- The same goes for other bundle shapes: on a 3-for-2 ([Example 6](#example-6-bundle-deal-3-for-2)) the free unit refunds 0 and a paid unit refunds its full price — the free one stays free.
- The platform does not re-price the remainder or reclaim the package discount. If a business wants that, it is a manual adjustment on the return.
- A partial return of a line with several units splits that line's discount rows proportionally. A one-cent discount split across units can round to nothing on one side.

The per-unit figure to credit is the line's `unitAmountAfterDiscountInclVat` — see [Receipts → The net unit price](../../reference/receipts.md#the-net-unit-price-unitamountafterdiscountinclvat).

---

## Example 20: A Rule for Certain Hours and Weekdays (Happy Hour)

`timeOfDay`, `daysOfWeek` and `daysOfMonth` are three more conditions beside `time`, `seller`, `buyer`, `currency` and `items`. The rule is eligible when all of them hold, and an empty list sets no limit. This rule takes 25 % off a latte between 15:00 and 18:00 from Monday to Friday:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "happy-hour"},
    "name": "Happy hour: 25% off coffee",
    "status": "Active",
    "includesTax": true,
    "seller": {"include": [{"identifiers": {"com.example.id": "store1"}}]},
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "phase": {"identifiers": {"com.example.id": "promotions"}, "name": "Promotions", "priority": 300},
    "timeOfDay": [{"start": "15:00", "end": "17:59:59"}],
    "daysOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    "items": {
      "coffee": {"include": [{"identifiers": {"com.example.id": "latte"}}], "atLeast": 1}
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["coffee"],
      "percentage": "25",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "reason": {"identifiers": {"com.example.id": "campaign-price"}}
  }'
```

`201`. The three members are in the answer, and in every plain read of the rule:

```json
"timeOfDay": [{"start": "15:00:00", "end": "17:59:59"}],
"daysOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
"daysOfMonth": [],
```

A latte priced at 40 SEK including VAT (`includesTax: true` on the price) sold inside a window reads `totalAmount` `"30"` and `totalDiscountAmountInclVat` `"10"` on the order; sold at another hour, or on a weekday that is not in the list, `"40"` and `"0"`.

### How It Works

| Member | What it takes |
|---|---|
| `timeOfDay` | "The windows of the day in which the rule is eligible, as wall-clock times in the server's time zone, both ends inclusive. The rule is eligible inside any one of them; an empty list means the whole day. Write `HH:MM` or `HH:MM:SS`; reads `HH:MM:SS`. Windows may not overlap, and a window that passes midnight is written as two. A write replaces the whole list." |
| `daysOfWeek` | "The weekdays on which the rule is eligible, Monday first. An empty list means every weekday. A write replaces the whole list." The names are `Monday` to `Sunday`, with the capital. |
| `daysOfMonth` | "The days of the month on which the rule is eligible, integers 1–31 in ascending order. An empty list means every day. A write replaces the whole list." |

1. **The time is the server's.** What is compared is the time of the sale on the server's clock, in the server's time zone: not the store's zone and not UTC.
2. **Both ends of a window count,** so two windows may not share a moment. End the first at `11:59:59` when the next starts at `12:00`.
3. **A window over midnight is two windows:** `{"start": "22:00", "end": "23:59:59"}` and `{"start": "00:00", "end": "02:00"}`.
4. **A write replaces the list,** in a `PATCH` of the rule and at the member's own address (`PUT …/daysOfMonth`). `[]` or `null` clears it.
5. **The lists read sorted, without doubles.** Windows read by their start, weekdays Monday first, days ascending; a number sent as a string is taken as the number.

```bash
# A pay-day rule: the 25th, and the first three days of the month, in the morning and the afternoon
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=happy-hour" \
  -H "Content-Type: application/json" \
  -d '{
    "timeOfDay": [{"start": "15:00", "end": "17:59:59"}, {"start": "08:00", "end": "11:59:59"}],
    "daysOfWeek": [],
    "daysOfMonth": [25, 1, 2, 3, 1]
  }'
```

`200`, with the lists in order:

```json
"timeOfDay": [{"start": "08:00:00", "end": "11:59:59"}, {"start": "15:00:00", "end": "17:59:59"}],
"daysOfWeek": [],
"daysOfMonth": [1, 2, 3, 25],
```

### Refusals

All answer `400`, and the rule holds what it held:

| Sent | `details` |
|---|---|
| a window with `start` only | `A time-of-day window needs both start and end.` |
| `{"start": "22:00", "end": "02:00"}`, or a window that ends where it starts | `A time-of-day window must end after it starts; send a window that passes midnight as two windows.` |
| two windows that overlap, or that share an end point (`12:00` and `12:00`) | `Time-of-day windows must not overlap.` |
| `"25:00"` | `Invalid hours in time of day: '25'.` |
| `"noon"` | `Invalid time of day format: 'noon'.` |
| a day `0`, `32` or `1.5` | `A day of the month is a whole number from 1 to 31, not '0'.` |
| `"Funday"`, or `"monday"` without the capital | `Invalid value 'Funday' for enum 'IsoDayOfWeek'. Expected 'Friday', 'Monday', 'Saturday', 'Sunday', 'Thursday', 'Tuesday' or 'Wednesday'.` |

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "A time-of-day window must end after it starts; send a window that passes midnight as two windows."
}
```

The three members are written under `discounts.system:write`. Under `discounts.system:read` a `PATCH` answers `200` and stores nothing.

---

## Example 21: A Rule in Every Currency

A rule applies in the currencies its `currency.include` names. A rule that names none (and excludes none) applies in every currency, exactly as one with `includesAllCurrencies: true`, although its `warnings` read `No currency selected — without one, the rule applies to no transactions.` Set `includesAllCurrencies` to `true` for a rule that applies whatever the currency of the sale:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "mugs-10"},
    "name": "10% off mugs, every currency",
    "status": "Active",
    "includesTax": true,
    "includesAllCurrencies": true,
    "phase": {"identifiers": {"com.example.id": "promotions"}},
    "items": {
      "mugs": {"include": [{"identifiers": {"com.example.id": "mug"}}], "atLeast": 1}
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["mugs"],
      "percentage": "10",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "reason": {"identifiers": {"com.example.id": "campaign-price"}}
  }'
```

`201`; the rule reads `"includesAllCurrencies": true` with an empty `currency.include`, and no warning about a missing currency. A mug priced at 100 SEK and at 10 EUR, both including VAT, is sold at 90 in an order in SEK and at 9 in an order in EUR.

"When true, `currency.include` is not consulted; `currency.exclude` still applies." Take one currency out again with `exclude`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=mugs-10" \
  -H "Content-Type: application/json" \
  -d '{"currency": {"exclude": [{"identifiers": {"currencyCode": "EUR"}}]}}'
```

`200`. The order in SEK still gets the 10 %; the order in EUR is priced at 10 with `totalDiscountAmountInclVat` `"0"`.

Every rule should either name its currencies in `currency.include` or set `includesAllCurrencies`: a rule with neither is not switched off; it applies whatever the currency. `null` writes `false`.

---

## Checking a Rule: `errors` and `warnings`

A rule says why it gives nothing. Both members are in the plain read of a rule and in the answer of every write of one, so read them after each write:

| Member | What it is |
|---|---|
| `errors` | "Why the pricing engine skips this rule, one sentence each. Empty when the rule can apply; a rule with an entry gives no discount." |
| `warnings` | "Why this rule may match nothing or be reported wrongly, one sentence each. The rule still applies where it can." |

```bash
# A fixed price effect with the multiplicity it does not support
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.id": "jeans-799"},
    "name": "Jeans for 799",
    "status": "Active",
    "includesTax": true,
    "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
    "items": {"jeans": {"include": [{"identifiers": {"com.example.id": "jeans"}}], "atLeast": 1}},
    "effects": [{
      "@type": "fixed price discount rule effect",
      "items": ["jeans"],
      "amount": "799",
      "multiplicity": "PerApplication",
      "targeting": "All"
    }]
  }'
```

`201`: the rule is stored, `Active`, and says that it will not apply:

```json
"status": "Active",
"errors": ["A fixed price effect only supports PerUnit multiplicity — the rule is invalid and will not apply until it is changed."],
"warnings": ["No reason selected — set one so the discount is attributed correctly in reports."],
```

An order of the jeans, priced at 1000 including VAT, answers `200` with `totalAmount` `"1000"` and `totalDiscountAmountInclVat` `"0"`. Write the effect again with `PerUnit`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=jeans-799" \
  -H "Content-Type: application/json" \
  -d '{"effects": [{"@type": "fixed price discount rule effect", "items": ["jeans"], "amount": "799", "multiplicity": "PerUnit", "targeting": "All"}]}'
```

`200` with `"errors": []`, and the next order of the jeans reads `totalAmount` `"799"` and `totalDiscountAmountInclVat` `"201"`.

```bash
# Every rule with what it says about itself
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-rules~just(name,errors,warnings)"
```

### The sentences

| In | Sentence |
|---|---|
| `errors` | `A fixed price effect only supports PerUnit multiplicity — the rule is invalid and will not apply until it is changed.` |
| `errors` | `An effect is not supported by the pricing engine — the rule is invalid and will not apply.` |
| `warnings` | `No patterns — this rule will not match anything.` |
| `warnings` | `No effects — this rule has nothing to apply.` |
| `warnings` | `Pattern "<name>" has no included products and isn't set to "matches all products" — it will match nothing.` |
| `warnings` | `An effect has no target patterns — it will silently apply to nothing.` |
| `warnings` | `Percentage effect value <n>% is outside the valid 0–100 range.` |
| `warnings` | `No currency selected — without one, the rule applies to no transactions.` (the rule applies all the same, in every currency) |
| `warnings` | `No validity period is stored — the rule does not apply. Activate it to apply it without a start or stop date, or set one.` |
| `warnings` | `No reason selected — set one so the discount is attributed correctly in reports.` |

The sentences are in English whatever the caller's language. A "pattern" is one entry of the rule's `items` map.

- **Both are worked out when the rule is read.** A `PATCH` that sends them answers `200` and stores nothing.
- **An empty list is not null,** so `~where(errors!=null)` selects every rule. Read `~just(name,errors,warnings)` and pick in the client.
- **A rule that the API creates applies at once.** A rule posted without `status` reads `Active` and `time` without bounds; `Inactive` stops it.
- **`No validity period is stored`** is read on a rule that was stored with no validity period at all, which the API itself does not make. Such a rule reads `time` without bounds, like a rule that always applies, but no sale takes it. `PATCH {"status": "Active"}` gives it the open period and it applies, also when it already read `Active`. `Inactive`, `Pending` and `null` leave the period alone.

---

## Removing a Rule

`DELETE` does not remove a discount rule. It sets the rule `Inactive` and keeps it:

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=spring-sale"
```

`200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

The rule then reads `"status": "Inactive"`. A second `DELETE` answers the same, and `PATCH {"status": "Active"}` brings the rule back.

To remove a rule for good, run its `remove` action: "Removes the rule with its conditions and effects, as Delete in the back office does."

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=spring-sale/actions/remove" \
  -H "Content-Type: application/json" \
  -d 'true'
```

`200` `null`. The rule is gone:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=spring-sale"
```

`200` `null`, and the identifier can be given to a new rule.

- The same action runs from a `PATCH` of the rule: `{"actions": {"remove": true}}`. Do not read the body that `PATCH` answers: the rule it describes is gone. `false` does nothing.
- An order that was approved with the rule's discount keeps it.
- A rule that is not there answers `404`:

```json
{"@type": "not found", "error": "The requested resource was not found.", "url": "/v1/discount-rules/com.example.id=spring-sale/actions/remove"}
```

- The scope is `discounts.system:write`. Under `discounts.system:read` the `POST` answers `204` and the `PATCH` form `200`; the rule stays.

### Deleting the rule's phase

`DELETE /v1/discount-phases/{id}` removes a phase that no discount rule and no manual discount names. A rule names its phase also while it is `Inactive`, so a `DELETE` of the rule does not free the phase: remove the rule, or point it at another phase, and the phase can go.

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/discount-phases/com.example.id=promotions"
```

While a rule names it, `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "A discount phase that discount rules or manual discounts name cannot be deleted."
}
```

After the rules are removed, `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, and a `GET` of the phase answers `200` `null`.

Every tenant has a Default phase (`name` `Default`, `priority` `0`). A rule or a manual discount that is made without a `phase` gets it, and it cannot be deleted: `409` `The Default discount phase cannot be deleted.` A phase that is not there answers `200` without a body. Under `discounts.system:read` the `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`.

---

## How Many Times Can a Rule Fire?

As many times as its item groups can be matched from units that its phase has not yet used. There is no "maximum applications" setting on a rule; what decides the count is `atMost`.

1. **With `atMost`, the rule fires once per package of units and repeats** while enough unused units remain. A 3-for-2 (`atLeast: 3, atMost: 3`, cheapest unit free) on seven units fires twice: two free units, one unit at full price.
2. **Without `atMost`, one application takes every eligible unit**, so the rule fires once. For a `PerUnit` / `All` percentage that is indistinguishable from repeating; for a `LowestValue` effect it is the difference between one free unit in total and one free unit per package.
3. **Within one phase a unit is consumed by at most one application** of one rule. When two rules in the same phase compete for the same units, the possible combinations are evaluated and the one with the lowest total is kept — the best outcome for the customer (see the note on [Example 5](#example-5-quantity-tier-discounts-volume-breaks)).
4. **Across phases everything is visible again.** The next phase sees all units at their value after the earlier phase; that is how discounts stack.
5. **All groups in a rule's `items` map must match** for one application, and `where.equals` is checked per application.
6. **Coupon-bound rules.** A presented coupon is matched like a unit: a non-`stackable` coupon is consumed by the first application that uses it, while `stackable: true` leaves it available for further applications and rules. See [Discount Coupons → Stackable](./discount-coupons.md#stackable).

---

## Customer Groups and Buyer Conditions

The `buyer` condition on a discount rule scopes the discount to specific customer groups. When a customer group is included in `buyer.include`, the discount applies only to orders where the buyer is a member of that group.

### How It Works

A customer group is an agent, so `buyer.include` takes a customer group's identifiers. The discount engine checks whether the trade order's customer belongs to any of the included customer groups (via their trade relationship's `groups` member).

### Setup Flow

To use customer groups with discount rules:

1. **Create a customer group** — owned by your company
2. **Create trade relationships** — between your company and each customer
3. **Assign customers to the group** — via the trade relationship's `groups` member
4. **Create a discount rule** — with `buyer.include` referencing the customer group

```bash
# 1. Create the customer group (the owner is named by an identifier of the company, or by its key)
POST /v1/customer-groups
{
  "identifiers": {"com.example.groupId": "employee-customers"},
  "name": "Employees",
  "memberMoniker": "Employee",
  "owner": {"identifiers": {"com.example.companyId": "our-company"}}
}

# 2. Create a trade relationship (embeds customer creation)
POST /v1/trade-relationships
{
  "identifiers": {"com.example.relId": "tr-pelle"},
  "customerAgent": {
    "@type": "person",
    "identifiers": {"com.example.customerId": "pelle"},
    "givenName": "Pelle",
    "familyName": "Personalsson",
    "contactMethods": {"email": "pelle@example.com", "mobilePhone": "+46712345678"}
  },
  "supplierAgent": {"identifiers": {"com.example.companyId": "our-company"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}}
}

# 3. Add the customer to the group
POST /v1/trade-relationships/com.example.relId=tr-pelle/groups
{"identifiers": {"com.example.groupId": "employee-customers"}}

# 4. Create the discount rule with buyer condition
#    (see Example 1 and Example 9 for full payloads)
```

### Buyer Condition Structure

The `buyer` field is an **agent condition** with `include` and `exclude` arrays:

```json
{
  "buyer": {
    "include": [
      {"identifiers": {"com.example.groupId": "employee-customers"}}
    ],
    "exclude": []
  }
}
```

- **`include`** — Customer groups (or individual agents) eligible for the discount
- **`exclude`** — Customer groups (or individual agents) excluded from the discount
- If `buyer` is omitted, the rule applies to **all buyers**

### Querying Group Membership

```bash
# Which groups does a customer belong to?
GET /v1/trade-relationships/com.example.relId=tr-pelle/groups

# Which customers are in a group?
GET /v1/customer-groups/com.example.groupId=employee-customers~with(members)

# Get trade relationships with groups expanded
GET /v1/trade-relationships~with(groups)~take(50)

# The trade relationships that are in one group: the filter runs on the server
GET /v1/trade-relationships~where(groups~any(identifiers/com.example.groupId=employee-customers))~with(groups)~take(50)
```

> For full customer group management documentation (creating groups, assigning members, querying membership), see [Working with Customers — Customer Groups](../../reference/working-with/customers.md#customer-groups).

---

## Manual Discounts (Ad-Hoc at POS)

Manual discounts are applied directly to trade orders, not through discount rules. A line names its discount in `manualDiscount` in the body that creates the order; the order's `manualDiscounts` takes discounts too, each element naming its lines in `discountedItems`, in the body that creates the order and on an order that exists. A line holds one manual discount.

```bash
# Create order with manual discount on an item
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.orderId": "ORD-001"},
    "supplier": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"identifiers": {"com.myapp.customerId": "CUST-001"}},
    "sellers": [{"identifiers": {"com.heads.id": "store1"}}],
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {
        "product": {"identifiers": {"com.heads.id": "iphone16"}},
        "quantity": 1,
        "manualDiscount": {"identifiers": {"com.heads.id": "loyalty-10pct"}}
      }
    ]
  }'

# Query order with manual discounts expanded
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.myapp.orderId=ORD-001~with(manualDiscounts)"
```

> **Note:** A line's `manualDiscount` is taken only in the body that creates the order. A later `PATCH` of the line with `manualDiscount` answers `200` and stores nothing: read the line's `discountAmountInclVat` back. To discount a line of an order that exists and is still `New`, write the order's `manualDiscounts`: a `PATCH` of the order with `{"manualDiscounts": [{"@type": "percentage manual discount", "identifiers": {…}, "percentage": "10", "discountedItems": [{"identifiers": {…}}]}]}` answers `200`, and a `POST` of one such element at `/v1/trade-orders/{id}/manualDiscounts` answers `201`; a line of 100 then reads `"totalAmount": "90"` and `"discountAmountInclVat": "10"`. The discount is written there with its own type and value: one that exists at `/v1/manual-discounts` cannot be named, `400` `failed indexing`. `discountable` is not in a line's plain read: ask with `~with(discountable)`.

### The range of a manual discount

A percentage discount takes a `percentage` from 0 to 100, both accepted; a `POST` without it makes 0. A fixed reduction and a fixed price take an `amount` of 0 or more. The check runs wherever the value is written: a `POST` or `PATCH` at `/v1/manual-discounts` or at one of its typed collections, and a discount that an order row brings with it. A refused row refuses the whole request, so no order is made.

| Sent | Answer |
|---|---|
| a `percentage` of `150` or `-1`, or `null` | `400` `Percentage must be in the range [0,100].` |
| a negative `amount` on a fixed reduction or a fixed price | `400` `Amount cannot be negative.` |

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.orderId": "ORD-002"},
    "supplier": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"identifiers": {"com.myapp.customerId": "CUST-001"}},
    "sellers": [{"identifiers": {"com.heads.id": "store1"}}],
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {
        "product": {"identifiers": {"com.heads.id": "iphone16"}},
        "quantity": 1,
        "manualDiscount": {"@type": "percentage manual discount", "identifiers": {"com.myapp.discountId": "MD-LINE"}, "percentage": "150"}
      }
    ]
  }'
```

`400`, and a `GET` of the order answers `200` `null`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Percentage must be in the range [0,100]."
}
```

---

## Trade Restrictions

A restriction on a supplier's factory, from the failed audit to the revoke, is in [Suppliers End to End](suppliers.md#step-8-a-trade-restriction-and-its-revoke).

```bash
# List trade restrictions
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-restrictions"

# List trade restriction reasons
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-restriction-reasons"

# Create trade restriction reason
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-restriction-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.reasonId": "AGE-RESTRICTED"},
    "name": "Age Restricted Product"
  }'
```

### Moving a restriction's validity window

A trade restriction is bounded by the flat `from` / `until` pair. Send both bounds in one call and they are validated and applied together, so a restriction can be moved to a period starting after its current end in a single request:

```bash
# Restriction currently in force 2026-02-01 → 2026-02-28; move it into June
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-restrictions/com.myapp.restrictionId=REST-001" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "2026-06-04T05:00:00Z",
    "until": "2026-06-16T21:59:00Z"
  }'

# Lift the end date; the restriction stays in force indefinitely
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-restrictions/com.myapp.restrictionId=REST-001" \
  -H "Content-Type: application/json" \
  -d '{"until": null}'
```

A bound you omit keeps its stored value; a bound sent as `null` is cleared. A **single-bound** patch that inverts the window against the stored counterpart — pushing `from` past the stored `until` — is rejected with `400` and `The end date, if specified, must be greater than the start date.`, leaving the restriction unchanged. See [Resource Patterns → Validity Windows](../../reference/resource-patterns.md#validity-windows) for the full rules, which are shared with prices, project references, and period windows.

### Notes, and who imposed and released a restriction

A trade restriction has `notes` ("Free-form notes about this trade restriction"; `null` clears it) and two read-only members: `imposer`, "The agent of the user who created this trade restriction", and `releaser`, "The agent of the user who revoked this trade restriction". Both are the agent of the key's user, not the user: a person where a person holds the user, and the company or store where one of those does. A restriction made by a key without a user has no `imposer`. Each of the three is in a plain `GET` when it holds a value and is left out when it holds none, and `actions` is there for a key that can write.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-restrictions" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.myapp.restrictionId": "REST-002"},
    "complyingParties": [{"identifiers": {"com.myapp.companyId": "CHAIN"}}],
    "restrictedParties": [{"identifiers": {"com.myapp.companyId": "ACME"}}],
    "restrictedActivities": ["Purchase"],
    "from": "2026-01-01T00:00:00Z",
    "notes": "Until the audit is done"
  }]'
```

Response `200`:

```json
[{
  "@type": "trade restriction",
  "identifiers": {"@type": "common identifiers", "key": "7ab7…", "com.myapp.restrictionId": "REST-002"},
  "complyingParties": [{"@type": "company", "identifiers": {…}, "name": "Chain AB"}],
  "restrictedParties": [{"@type": "company", "identifiers": {…}, "name": "Acme Supplies"}],
  "restrictedProducts": [],
  "restrictedActivities": ["Purchase"],
  "from": "2026-01-01T00:00:00.000Z",
  "until": "+275760-09-13T00:00:00.000Z",
  "notes": "Until the audit is done",
  "imposer": {"@type": "person", "identifiers": {…}},
  "actions": {"@type": "trade restriction actions"}
}]
```

An open end reads `+275760-09-13T00:00:00.000Z`, not `null`.

### Revoking and deleting a restriction

The action `revoke` "Ends the trade restriction now and records the caller's agent as its releaser. On a restriction that has ended, only the releaser changes." It needs `supply-chains:write`.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-restrictions/com.myapp.restrictionId=REST-002" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"revoke": true}}'
```

Response `200`, with `until` at the time of the request:

```json
{
  "@type": "trade restriction",
  "identifiers": {"@type": "common identifiers", "key": "7ab7…", "com.myapp.restrictionId": "REST-002"},
  "from": "2026-01-01T00:00:00.000Z",
  "until": "2026-12-22T02:13:21.867Z",
  "notes": "Until the audit is done",
  "imposer": {"@type": "person", "identifiers": {…}},
  "releaser": {"@type": "person", "identifiers": {…}},
  "actions": {"@type": "trade restriction actions"}
}
```

(The parties, products and activities are left out here.)

- `false` and `null` do nothing. A `POST` of `true` at `…/actions/revoke` answers `200` `null`: read the restriction to see the outcome.
- Revoked by a key without a user, `until` is set and `releaser` stays empty.
- A restriction is opened again by writing `"until": null`; the `releaser` stays.
- `"revoke": "yes"` is a `400` `failed coercion` at `/actions/revoke`, `The input value was not a valid boolean`. A restriction that is not there is a `404`.
- Under `supply-chains:read` a `revoke` answers `200` and does nothing.

`DELETE` removes the restriction:

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/trade-restrictions/com.myapp.restrictionId=REST-002"
```

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

A `GET` at the identifier then answers `200` `null`. The parties and products the restriction named stay. A restriction made again under the old identifier is a new object with a new key. A trade restriction reason is not removed by `DELETE`: the answer is `{"deletedCount": 0, "info": "Nothing happened"}`, and the reason stays.

Restrictions filter on these members: `~where(notes=…)`, `~where(imposer/identifiers/com.myapp.personId=BUYER)`.

---

## Discount Caps and Vouchers

Discounts are capped at two levels, per product and per effect, and a rule can be exempted from the product's cap. There is **no cap on the total discount amount** per rule or per order.

| Level | Member | Where it lives | What it does |
|---|---|---|---|
| Per product | `maxDiscountPercentage` | Product nodes | Caps the automatic discount on the product, as a percentage |
| Per rule | `ignoresProductMaxDiscount` | Discount rule | Exempts the rule from the product cap |
| Per effect | `minimumResultingPrice` | Discount rule effect | Floors the per-unit value the effect may leave |

### Per-Product Cap: `maxDiscountPercentage`

`maxDiscountPercentage` (decimal, optional) is set on a product node: "The maximum discount percentage allowed on this product node. When set, discounts exceeding this percentage are capped." It is inherited down the product hierarchy — a value on a product group or family applies to every product under it that does not set one of its own.

The cap applies to **automatic** discounts, i.e. to what discount rules do. Manual discounts entered at the till are not capped at recalculation — the cap is enforced where the discount is entered. A fixed price or package share that would take a product below its cap is raised to the cap, exactly as `minimumResultingPrice` raises it to the floor.

A manual discount reads whether the till lowered it, in `cappedByProductMaxDiscount` (boolean, read-only, in the plain read): "Whether the till lowered the entered discount to the product's maximum discount. Set by the till only." It reads `false` for a discount made through the API, and a `PATCH` of it answers `200` and stores nothing. The API itself does not cap a manual discount: an order row with a manual discount of 50 percent on a product whose `maxDiscountPercentage` is 20 takes 500 off 1000, and the flag reads `false`.

See [Products → Maximum Discount Percentage](../../reference/working-with/products.md#maximum-discount-percentage-maxdiscountpercentage) for setting it on a product or a group.

### Per-Rule Exemption: `ignoresProductMaxDiscount`

`ignoresProductMaxDiscount` (boolean) on a discount rule: "If true, this rule is exempt from the product max discount cap (the rule's own minimum resulting price still applies)". Use it for a rule that must be allowed to go deeper than the product cap — a clearance rule, say — without lifting the cap for every other rule.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-rules/com.example.id=stockholm-clearance" \
  -H "Content-Type: application/json" \
  -d '{"ignoresProductMaxDiscount": true}'
```

### Per-Effect Floor: `minimumResultingPrice`

`minimumResultingPrice` (decimal, optional) on an effect is the lowest per-unit value the effect may leave, in the rule's own base (`includesTax`). It is not affected by `ignoresProductMaxDiscount`. See [Example 9](#example-9-staff-discount-with-floor-price) and the [Discount Rule Anatomy](#discount-rule-anatomy) table.

### Vouchers

**Code-triggered vouchers exist.** A coupon created via `/v1/discount-coupons` and listed in a rule's `coupon.include` makes that rule fire only when the code is presented; `maxRedemptions`, `stackable`, `status` and `pattern` control how it may be used. See [Example 17](#example-17-coupon-bound-rule-activated-only-by-a-code) and [Discount Coupons](./discount-coupons.md).
