# Common API Gotchas

Known pitfalls and their solutions when working with the CommerceOS API. This is mainly for AI agents who tend do make mistakes with these things, but us humans can benefit too :)

---

## 1. No GTIN/PLU Indexer on Products

Products cannot be indexed by GTIN or PLU directly.

```bash
# WRONG - No GTIN indexer exists
GET /products/gtin=7312345678909

# RIGHT - Use ~where() to filter by GTIN
GET /products~where(gtin~any(=7312345678909))~first

# The same for a PLU
GET /products~where(plu~any(=4011))~first
```

`gtin` and `plu` are lists, and `~any(=<code>)` asks whether one element is the code. Without a `~just(…)` after the lookup, the product in the answer carries one member more, named after the predicate (`"gtin~any(=7312345678909)": true`). `~where(gtin=7312345678909)` compares the whole list and finds a product only while it has one GTIN: see [gotcha 144](#144-on-a-list--matches-a-whole-element-and-gtin-finds-only-a-product-with-one-gtin).

---

## 2. Nested Paths Use camelCase

Top-level collections use kebab-case, but nested member paths use camelCase:

```bash
# RIGHT - camelCase for member paths
GET /agents/{key}/customerRelations
GET /product-categories/{key}/childCategories

# WRONG - kebab-case for member paths
GET /agents/{key}/customer-relations  # Will not work
```

---

## 3. ~reverse() Doesn't Exist

```bash
# WRONG - ~reverse() doesn't exist: 404 not found
GET /v1/products~orderBy(name)~reverse()

# RIGHT - Use :desc suffix
GET /v1/products~orderBy(name:desc)
```

---

## 4. Store Uses `owner`, Not `parent`

Stores use `owner` to reference the owning company:

```bash
# RIGHT
POST /stores '{"owner": {"identifiers": {...}}, ...}'

# WRONG
POST /stores '{"parent": {"identifiers": {...}}, ...}'
```

---

## 5. POS Terminal Uses `associatedNode`, Not `store`

```bash
# RIGHT
POST /pos-terminals '{"associatedNode": {"identifiers": {...}}, ...}'

# WRONG
POST /pos-terminals '{"store": {"identifiers": {...}}, ...}'
```

---

## 6. Trade Relationship Uses `supplierAgent`/`customerAgent`

```bash
# RIGHT
POST /trade-relationships '{
  "supplierAgent": {"identifiers": {...}},
  "customerAgent": {"identifiers": {...}}
}'

# WRONG - supplier/customer without "Agent" suffix
POST /trade-relationships '{"supplier": {...}, "customer": {...}}'
```

---

## 7. Currency Must Be Referenced by Identifier

```bash
# WRONG
POST /prices '{"currency": "SEK", ...}'

# RIGHT
POST /prices '{"currency": {"identifiers": {"currencyCode": "SEK"}}, ...}'
```

---

## 8. Agent References Require Nested identifiers

Agent references require the `identifiers` wrapper object. The `@type` is optional—include it when you want to be explicit or when creating the agent itself.

```bash
# WRONG - identifiers must be nested under identifiers
POST /stores '{"owner": {"com.myapp.id": "123"}}'

# RIGHT - identifiers only (no @type needed for references)
POST /stores '{"owner": {"identifiers": {"com.myapp.id": "123"}}}'

# ALSO OK - explicit @type
POST /stores '{"owner": {"@type": "company", "identifiers": {"com.myapp.id": "123"}}}'
```

> **When to include @type:** Use `@type` when creating the referenced entity itself (e.g., `POST /companies`), or when referencing a polymorphic type where the system cannot infer the subtype. For simple owner/customer/supplier references to existing entities, identifiers alone are sufficient.

---

<a id="9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error"></a>

## 9. Empty Parentheses Do Not Belong on a Parameterless Operator, and a Missing Argument Is Not Always an Error

Two mistakes, pointing in opposite directions, and neither reliably announces itself. Adding empty parentheses to an
operator that takes no arguments can change what it answers. Leaving the argument off an operator that takes one
usually does *not* break it — it quietly runs the operator with nothing to work on.

**Empty parentheses on a parameterless operator do not mean one thing.** What they do depends on the operator and on
what you applied it to. `~flat()` fails loudly whatever you applied it to.

`~first`, `~last`, `~count` and `~any` are not parameterless: each takes an optional list of predicates
(`~count(status=Active)`). Their empty parentheses are an empty list, so `~first()`, `~last()`, `~count()` and
`~any()` answer as the bare operator, on a collection, on one object and on a text:

```bash
# WRONG - a failure you will see
GET /products~flat()    # 404

# RIGHT - No parentheses
GET /products~first
GET /products~count
GET /v1/people/{key}/languages~distinct   # ["en","sv"]
```

Six depend on the target: `~distinct()`, `~typeless()`, `~withAll()`, `~toLower()`, `~toUpper()` and `~toString()`.
On **one value** (an object or a text) they answer as the bare operator: `products/{id}~typeless()` is the product
without `@type`, and `products/{id}/name~toUpper()` is the name in capitals. Over a **collection** they are a silent
`200 null`:

```bash
# WRONG - 200, and the body is null
GET /products~distinct()    # 200 null
GET /products~typeless()    # 200 null
GET /products~withAll()     # 200 null
GET /products~toLower()     # 200 null
```

`~entries()` is the one that never answers anything: it is a `200 null` on a collection, on a single object and on a
string alike, so there is no target you can retry it against to surface the mistake.

An argument in the parentheses is not ignored either. On `~toLower`, `~toUpper` and `~toString` it indexes the answer
(`name~toUpper(1)` answers `"N"` for "Anchor bolt"); on `~first` it is a predicate, so `products~first(1)` answers `null` (on one object or a text the predicate is not applied, and `name~first(1)` answers the name); on
`~typeless`, `~withAll` and `~distinct` over one object it is a `404`.

That `null` then flows downstream and takes the rest of the chain with it: `products~distinct()~count` answers `1` —
the count of one null, not of your products — and `products~typeless()~take(2)` answers `{"@type":"take"}`, an object
naming an operator you wrote correctly. Neither response points back at the parentheses, so when a chain answers with
a plausible-looking `1` or with a `{"@type":"<some operator>"}` object, read it from the left for a parameterless
operator carrying empty parentheses.

> **`~array()` is not on either list, and is not a mistake.** `~array` takes arguments, so its empty parentheses are
> an empty argument list rather than a typo: `products~first/name~array()` and `products~first/name~array` are the
> same request and both answer `["Anchor bolt"]`. If you are carrying the habit of reading `~array()` as a mistake, it is on
> the other side of this line — see [`~array`](operators-catalog.md#array) and the half of the rule below.

**An argument-taking operator with its parentheses left off is read as that operator with no arguments**, and the
bare and empty-parens spellings mean exactly the same request. Five operators cannot do anything without an argument
and say so, naming themselves and the shape they want:

```bash
# WRONG - 400, and the message tells you what to write
GET /v1/products~take        # "Operator 'take' requires an argument — write '~take(<number>)'."
GET /v1/products~orderBy     # "Operator 'orderBy' requires an argument — write '~orderBy(<resource selector>)'."
GET /v1/products~distinctBy  # "Operator 'distinctBy' requires an argument — write '~distinctBy(<resource selector>)'."
GET /v1/products~map         # "Operator 'map' requires an argument — write '~map(<namespaced key>)'."
GET /v1/receipts~first~renderTemplate  # "Operator 'renderTemplate' requires an argument — write '~renderTemplate(<render template parameters>)'."
```

**Every other argument-taking operator answers `200` and applies its no-argument default**, which is where the quiet
failures live. For some that default is the thing you wanted — `~order` sorts ascending, `~join` joins on `,`,
`~array` wraps. For the filtering and projection family it is a filter that does not filter and a projection with
nothing in it:

```bash
# WRONG - 200, and nothing was filtered
GET /v1/products~where~count                 # the count of the whole collection, no predicate applied
GET /v1/products~where(hidden=true)~count    # the count of the hidden products: what you meant to ask

# WRONG - 200, and every member is gone
GET /v1/products~just~take(2)                # [{"@type":"product"},{"@type":"product"}]
GET /v1/products~just(name)~take(2)          # what you meant to ask
```

`~either` behaves like `~where`, `~simpleJust` like `~just`, and `~with`, `~without` and `~skip` add, remove and skip
nothing. None of them errors, so a bare projection or predicate is only visible in the body — an unfiltered count, or
items stripped to their `@type`.

`~order` is the one most often typed bare, and it is on the harmless side: `languages~order`, `languages~order()`
and `languages~order(asc)` all answer `["en","sv"]`. The argument is strict in the other direction — `asc` and `desc`
are the only two values, and a case slip (`~order(ASC)`) is a `404`. See
[`~order`](operators-catalog.md#orderascdesc), and [Parameter Rules](operators.md#parameter-rules) for which
operators fall on which side of the line.

---

## 10. Products Belong to Groups via `parentGroup`

To add a product to a group, set the product's `parentGroup`:

```bash
# WRONG - This doesn't persist
POST /product-groups/{key}/members '{"identifiers": {...}}'

# RIGHT - Set parentGroup on the product
PATCH /products/{key} '{"parentGroup": {"identifiers": {...}}}'
```

---

## 11. Companies Don't Have `stores` Member

Companies do NOT have a `stores` array. Use trade-relationships or query stores:

```bash
# WRONG
GET /companies~with(stores)

# RIGHT - Query stores by owner
GET /stores~where(owner/identifiers/key=COMPANY_KEY)
```

---

## 12. Agents Don't Have `tradeOrders` or `stockTransactions`

Stores and other agents don't have direct order/transaction members:

```bash
# WRONG
GET /stores~with(tradeOrders)

# RIGHT - Query orders directly
GET /trade-orders~where(sellers/key=STORE_KEY)
```

---

## 13. ~distinct Only Works on Primitives

```bash
# WRONG - No effect on object streams
GET /products~distinct

# RIGHT - Use ~distinctBy for objects
GET /products~distinctBy(status)

# ~distinct is for a collection that already holds scalars
GET /v1/people/{key}/languages~distinct   # ["en","sv"]
```

**There is no operator that turns a collection of resources into a stream of one of their members**, so there is
nothing to convert before applying `~distinct`. `products/status` is a `404` — a member path applies to one object,
not across a collection — and so is `products~map(status)`, because [`~map`](operators-catalog.md#maptypename)
applies a registered mapped type by name rather than projecting a member. `~just(status)` keeps the objects, so
`products~just(status)~distinct` dedupes nothing and returns every product. `~distinctBy(status)` is the operator that
answers "one per distinct value", and `~distinctBy(status)~just(status)` renders just the values.

---

## 14. Use `contactMethods`, Not `contactPoints`

Agent contact information is under `contactMethods`:

```bash
# RIGHT
GET /people/com.example.id=123~with(contactMethods)
PATCH /people/com.example.id=123 '{"contactMethods": {"email": "new@example.com"}}'

# WRONG - contactPoints doesn't exist
GET /people/com.example.id=123~with(contactPoints)
```

Slots: `landlinePhone`, `mobilePhone`, `workPhone`, `email`

---

<a id="15-sql-serializers-require-mapped-types"></a>
## 15. `application/sql` Requires a Mapped Type

SQL statements are available via `Accept: application/sql`, which **only works with mapped types** that emit SQL statement objects (`INSERT INTO`, `DELETE FROM`, …). `Accept: application/vnd.ms-sqlserver.csv` needs no mapped type: it prints any flat rows. A direct query under `Accept: application/sql` is a `400` `bad request`: `SQL output expects data in the SQL intermediate format, not ordinary API resources. Convert the resource data with a type mapping first, then request SQL from the mapped result (for example, /v1/people~map(<sql-mapped-type>).sql).` The answer is a JSON error document ([gotcha 36](#36-an-error-response-is-json-whatever-format-you-asked-for)). It does not depend on what the items hold: `GET /v1/products~take(1)~just(name)` answers the same `400`. On an empty collection the same request is `204`, not `400`.

```bash
# WRONG - Direct queries don't produce SQL
GET /receipts~take(10)
Accept: application/sql
# 400 bad request: SQL output expects data in the SQL intermediate format, not ordinary API resources. …

# RIGHT - Use a mapped type that emits SQL statement objects
GET /receipts~take(10)~map(com.example.receipt-sql-export)
Accept: application/sql
# Returns: INSERT INTO receipts (...) VALUES (...);
```

**Key behaviors:**
- A value inside a statement that is an array or a nested object is **rejected** by the SQL serializer unless your mapped type flattens it first
- Use `batchSize` parameter for streaming: `Accept: application/sql;batchSize=100`
- SQL Server CSV (`application/vnd.ms-sqlserver.csv`) uses BCP-compatible escaping

See [SQL Export](../features/sql-export.md) for mapped type examples and value conversion rules.

---

## 16. Body Indicator Navigation Patterns

The `@` marker in a URL path targets the request body to a specific endpoint. Path segments after `@` navigate through the result.

```bash
# Basic pattern: @target/navigation
PUT /agents/@find/results           # Send body to /agents/find, navigate to results

# Navigate into results by index
PUT /agents/@find/results/0         # First match
PUT /agents/@find/results/0/name    # Name of first match

# Operators work after navigation
PUT /agents/@find/results~take(5)~just(name,identifiers)
```

**Common finder endpoints:**
- `/agents/@find` - Agent lookup by email, phone, nationalId, or name filtering
- `/trade-orders/@find` - Order lookup by modifiedTag, customer, supplier, buyer, seller

**A projection after the method is applied, also on the whole answer.** `PUT /agents/@find~with(results~just(identifiers))` answers each result as `@type` and `identifiers`; `@find~just(results)` drops `modifiedTag`.

**A list of bodies answers a list.** With an array as the body and a path after `@find`, the finder is called once for each body and the path is read on each answer: `PUT /receipts/@find/results~just(identifiers)` with two filters answers two lists, in the order of the bodies. See [Finders](resource-patterns.md#finders).

---

## 17. Single-Result Aggregation with `$prior` + `"~first"`

To aggregate collection data into a single result (e.g., bundling all receipts with items/payments), use an array-body mapped type with `$prior` and `"~first"` as its last step:

```json
// Mapped type body - aggregates collection into single bundle
[
  {
    "receipts": "$prior",
    "items": "$prior/*items~flat",
    "payments": "$prior/*payments~flat"
  },
  "~first"
]
```

```bash
# Returns a single object (not an array)
GET /receipts~map(com.example.receipt-bundle)
# → {"receipts": [...], "items": [...], "payments": [...]}
```

**Key points:**
- `$prior` references the entire source collection within the mapped type body
- `$prior` is the collection before a `~where` or a `~take` in the path: `GET /receipts~take(2)~map(com.example.receipt-bundle)` bundles every receipt. Write `$root` in the template (`"receipts": "$root"`, `"items": "$root/*items~flat"`) for the receipts that reached the `~map`
- `"~first"` as the last step answers the first entry: one object where the answer would be a list
- Without `"~first"`, `~map` returns one result per source item (array output)
- Over an empty collection a body that ends in `"~first"` answers `404` `not found`, not an empty object

The step is `"~first"`, not `"$first"`: see [gotcha 146](#146-first-in-an-array-body-is-not-read-the-step-is-first).

---

<a id="18-ternary-conditions-in-mapped-types-test-existence"></a>
## 18. A Ternary Condition Is a Selector: a Bare Member Tests for a Value, a Comparison Compares

The condition of a ternary in a mapped type is a selector:

```json
{
  "result": "someField ? 'has value' : 'empty'"
}
```

A bare member (`someField ? 'has value' : 'empty'`) is true when the member holds a truthy value; a member without a value, and a name the type does not have, take the else branch. A comparison is a condition too: `status=Active ? 'yes' : 'no'` answers `"yes"` on an active product and `"no"` on an inactive one, `status!=Active` the reverse, and `amount>100 ? 'big' : 'small'` compares the number.

---

## 19. Query Parameter Normalization Order

Query parameters (`?limit=…&orderby=…`) are translated to operators in a **fixed canonical order**, regardless of how they appear in the URL:

```
format → where → orderBy → fields → skip → take → simpleJust
```

This means sorting (`orderBy`) always runs **before** pagination (`skip`/`take`) when using query params—ensuring consistent page boundaries.

**Examples:**

```bash
# Query params: orderBy applied BEFORE skip/take
GET /products?offset=2&limit=3&orderby=name
# → Sorts all by name, then skips 2, then takes 3

# Operators: explicit left-to-right chaining (same result)
GET /products~orderBy(name)~skip(2)~take(3)
# → Sorts all, then skips 2, then takes 3

# Query params can be mixed with path operators
GET /products~where(status=Active)?orderby=name&limit=10
# → Filters active, sorts by name, takes 10
```

**Best practice:** Query parameters and path operators can be mixed. The path operators run first, in the order written; the query parameters are then applied after them, in the canonical order. `GET /products~take(2)?orderby=name:desc` sorts the two products the `~take` kept, not the collection. For the last two names write `?orderby=name:desc&limit=2` or `~orderBy(name:desc)~take(2)`.

---

## 20. Product Identifiers Require Fully Qualified Namespace

Product references in trade orders (and elsewhere) require a **fully qualified namespace** on identifiers. A bare key is not always refused: `sku`, `gtin`, `name` and `key` answer `400`; `id`, `url` and `code` answer `200`, the identifier is dropped, and each repeat makes one more product with no identifier.

```bash
# WRONG - bare "sku" key is not a valid identifier
{
  "items": [
    {"product": {"identifiers": {"sku": "PHONE-001"}}, "quantity": 1}
  ]
}

# RIGHT - use reverse-domain namespace
{
  "items": [
    {"product": {"identifiers": {"com.example.sku": "PHONE-001"}}, "quantity": 1}
  ]
}
```

Always use a namespaced key like `com.yourcompany.sku`, `com.myapp.productId`, etc.

---

## 21. Instance-Tracked Items: Order and Type Requirements

When a plan is bound to a phone with `instances`, the item order matters:

```bash
# WRONG - MobilePlan before MobileDevice: 400, no order is made
{
  "items": [
    {"product": {"identifiers": {"com.example.sku": "PLAN-001"}}, "instances": [{"phoneImei": "123456789012345"}]},
    {"product": {"identifiers": {"com.example.sku": "PHONE-001"}}, "instances": [{"imei": "123456789012345"}]}
  ]
}

# RIGHT - MobileDevice before MobilePlan
{
  "items": [
    {"product": {"identifiers": {"com.example.sku": "PHONE-001"}}, "instances": [{"imei": "123456789012345"}]},
    {"product": {"identifiers": {"com.example.sku": "PLAN-001"}}, "instances": [{"phoneImei": "123456789012345"}]}
  ]
}
```

The `phoneImei` must reference an `imei` from an item that appears **earlier** in the items array. A plan line that comes first, or that names an IMEI no earlier line carries, is refused with `400` `Error on order item nr 1: Invalid phone reference with IMEI 123456789012345. A mobile device order item with this IMEI must be included before the mobile plan referencing it` (the number is the line's position, counted from 1). `instances` is the older member of a line; the schema describes it as "(deprecated, use productInstances instead)". On `productInstances` there is no such rule: `domain.phoneImei` on a new plan unit is accepted and stored without a line for the phone before it, and it does not bind the plan to the phone; `domain.device.serialNumber` does. See [Product Instances & Tracking](../guide/examples/product-instances-tracking.md).

> **Tip:** Products with instance tracking need the correct `instanceType` set during product creation (`"MobileDevice"` for devices, `"MobilePlan"` for plans). This is a product setup requirement, not something you specify on the order.

---

## 22. Clearing Array Properties

To remove all items from an array property (`stockRoots`, `labels`, `categories`, etc.), use `PUT` with an empty array or `PATCH` with `replace: []`:

```bash
# Clear all stock roots from a store
PUT /v1/stores/{key}/stockRoots
[]

# Or equivalently via PATCH
PATCH /v1/stores/{key}/stockRoots
{"replace": []}

# WRONG - DELETE on the collection path removes nothing
DELETE /v1/stores/{key}/stockRoots  # 200 {"deletedCount": 0, "info": "Nothing happened"}
```

This works for a list member of references: `stockRoots`, `assortmentOwners`, `categories`, `labels`, etc. On `assortmentOwners` it removes the product from every assortment, suppliers' included.

**`prices`, `customerGroups`, an agent's `users`, a delivery's `items` and the read-only lists (`contactPersons`, `subRelationships`) are not emptied this way.** `PUT /v1/deliveries/{key}/items` with `[]` answers `200` with the lines and removes none ([gotcha 52](#52-an-order-row-takes-one-open-delivery-and-a-second-one-fails)). `PUT []` and `PATCH {"replace": []}` at a product's `prices` answer `200` with the prices in the body: each price is ended (its `to` is set to the time of the request) and the list keeps them, so `prices~count` is what it was. At an agent's `customerGroups` (the groups the agent owns) and at an agent's `users` the same two writes answer `200` with the entries in the body and change nothing.

**`assortmentRoots` is the exception.** Clearing it empties the lists the API and the back office show, and the till keeps selling everything that was in them. Do not write `assortmentRoots`; see [gotcha 64](#64-a-write-to-assortmentroots-changes-the-lists-not-what-the-till-sells).

**`DELETE` addresses one element, so a collection path has nothing to address.** It leaves the array exactly as it was and says so in the response — a product carrying two labels still carries two after `DELETE /v1/products/{key}/labels`. The zero is the tell; it is not a partial clear.

> **Note:** Individual items can be removed with `DELETE /v1/{collection}/{key}/{member}/{itemKey}`, and a specific subset with `PATCH {"remove": [...]}` — see gotcha 23 below and [Array Write Operations](resource-patterns.md#array-write-operations). What the count in a `DELETE` response does and does not promise is in [What a `DELETE` reports](overview.md#what-a-delete-reports).

---

## 23. `replace` Can't Be Mixed with `add` or `remove`

`add` and `remove` may be sent together in one `PATCH` body — they are applied in a single transaction, and an element listed in both ends up **present** (`add` wins). `replace` sets the whole array, so it cannot be combined with either:

```bash
# RIGHT - add and remove together, one transaction
PATCH /v1/trade-orders/{key}/labels
{"add":    [{"identifiers": {"com.example.labelId": "vip"}}],
 "remove": [{"identifiers": {"com.example.labelId": "pending"}}]}

# RIGHT - replace on its own
PATCH /v1/trade-orders/{key}/labels
{"replace": [{"identifiers": {"com.example.labelId": "vip"}}]}

# WRONG - 400 Bad Request, and the array is left unchanged
PATCH /v1/trade-orders/{key}/labels
{"replace": [...], "remove": [...]}
```

Two more things that surprise people about `remove`:

- **It is idempotent.** Removing an element that isn't there — wrong identifier, or already removed — is a silent no-op: `200`, nothing changed, no error. Don't use the status code to detect "was it actually attached?"; read the array back if you need to know.
- **It matches by any identifier, not just the primary key.** `{"remove": [{"identifiers": {"com.example.labelId": "sync-pending"}}]}` resolves the element the same way `replace` does, so any namespaced identifier on the element works. Scalar `string[]` arrays (e.g. a label's `applicableOnlyTo`) take the raw values instead: `{"remove": ["Product"]}`.

---

<a id="24-misspelled-operators-fail-silently"></a>
## 24. A Misspelled Operator Is a `404` in the Path of a Request and Silent Inside a Selector

In the path of a request an operator the API does not know is a `404 not found`: `GET /v1/products~arr`, `GET /v1/products~len`, `GET /v1/products~first/name~arr` and `GET /v1/products~take(1)~just(name)~arr` all answer `404`. Inside a selector (a `~with` or `~just` argument, a mapped type body, a webhook's selectors and side-effect writes) it is **not** an error: it resolves to an empty value with a `200`, and everything after it receives nothing. `GET /v1/products~take(1)~with(x:$this~arr)` answers `200` with `"x": null`. There is no diagnostic in the response, and — inside a sync webhook — no entry in the run log.

There are also **no operator aliases**: every operator must be spelled in full. `~array` is not `~arr`, `~first` is not `~one`, `~count` is not `~len`.

```bash
# WRONG - ~arr is not an operator; the payload silently becomes empty
"api/v1/stock-entries": "$this~map(com.example.entry)~arr"

# RIGHT
"api/v1/stock-entries": "$this~map(com.example.entry)~array"
```

This is a frequent cause of "the sync webhook reports success but no records were written" — the delivery succeeded, it just delivered nothing. When a mapped type or a webhook side-effect write produces an unexpectedly empty result, check the operator spelling against [`operators-catalog.md`](operators-catalog.md) before looking anywhere else.

Related: [gotcha 9](#9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error) — a parameterless operator written with empty parentheses is a different mistake that lands on both sides of this line. `~flat()` is a `404` you will see; `~distinct()` and `~typeless()` answer `200 null` over a collection, which is the same silence as a misspelling.

---

## 25. Stock Direction Works Differently on Adjustments and Entries

The two stock-writing resources take opposite kinds of input, and only one of them has a direction.

**`/v1/stock-adjustments` is delta-based and resolves a direction** from three inputs, highest precedence first:

1. the item's own `direction` (`"Increase"` / `"Decrease"`),
2. the `direction` on the item's `reason`,
3. the sign of `quantity` (positive ⇒ increase, negative ⇒ decrease).

The applied magnitude is always `|quantity|` — the sign is only ever read as a direction hint, never applied twice. A positive quantity with a `Decrease` reason means "decrease by N" and is perfectly valid. A **negative** quantity with an **`Increase`** direction — from the item or from the reason — is rejected with `400`, because a negative quantity can only decrease.

```bash
# RIGHT - explicit override on a bidirectional reason
{"reason": {...}, "quantity": 3, "direction": "Decrease"}   # removes 3

# RIGHT - sign decides when nothing above it does
{"reason": {...}, "quantity": -2}                            # removes 2

# WRONG - 400 Bad Request
{"reason": {...}, "quantity": -5, "direction": "Increase"}
```

**`/v1/stock-entries` is target-based and has no direction at all.** `physicalQuantity` is an absolute level; the server computes the signed delta against current stock. Sending a `direction` on an entry does nothing, and the submission's `reason` is audit metadata whose `direction` does **not** steer the movement — a `Decrease` reason used to raise a level from 4 to 8 simply increases to 8. `physicalQuantity` may itself be negative (negative balances are permitted): `-5` drives the level to −5, and a later `5` recovers it to 5. It is not a "decrease by 5" instruction.

Full rules: [Working with Stock → Direction and Sign Rules](working-with/stock.md#direction-and-sign-rules) and [Stock Entries → No direction on stock entries](stock-entries.md#no-direction-on-stock-entries).

---

## 26. Cursor Pagination Stops Early on a Non-Unique Sort Field

A cursor walk asks for the next page with a strict `field > lastValue` filter and no secondary tiebreaker, so it
cannot resume *inside* a run of items sharing a value. Rather than skip that run, the walk stops: a page whose last
item shares its sort value with the item that would follow it mints no token and reports `X-Has-More: true`. On a
low-cardinality member that is usually the first page, so the export is a fraction of the collection.

```bash
# WRONG - hundreds of products share each status value, so the walk stops on page one
GET /v1/products?limit=50&orderby=status

# RIGHT - unique per resource
GET /v1/products?limit=50&orderby=identifiers/key
```

The stop is loud — it is the same no-cursor-with-more state described three paragraphs down, so a walk that tests for
the cursor catches it. Do not retry: nothing about the request will change. And note that only the pagination headers
are withheld; the page itself is untouched, so `limit` and `orderby` with `offset`, or `limit` on its own, keep
working on any sort field.

`name` is not a safe substitute either: the same name can exist per currency or per store. Compound sorting is not a
workaround — there is no compound sort, and an `orderby` listing more than one field is a `400`
([why, and the one shape that answers `200`](pagination.md#requirements-and-notes)).

**A sort field holding more than one value is refused outright, and that one is not silent.** A cursor carries your
position as a single value, so a member that renders as a list, an object or a boolean is a `400` on the *first*
request. A list and an object are refused by the sort itself, in every spelling (`orderby=`, `~orderBy(…)`, with or
without `limit`): `orderBy cannot sort key 'gtin': it resolves to a list, and a sort key has to be one value per item —
sort on a scalar member of the item, or on one member of the list`, and `orderBy cannot sort key 'identifiers': at
least one resolved value is an object; sort values must be scalars, Numeric values, dates, null or undefined`. The
object case is the easy mistake: sort on `identifiers/key`, not on `identifiers`. A boolean is refused by the cursor,
and only on a request shaped as a page: `Cursor pagination requires a sort field holding a single text or numeric
value: 'hidden' holds a boolean`. That refusal needs the sort value to have been resolved, so on a member outside
the resource's default representation you see it only once the request carries a `fields=` parameter; without one it
stalls silently instead, as above. The refusals fire on every page, including a `limit` bigger than the whole
collection, so such a sort field cannot appear to work until the data outgrows one page.

**A sort field that is sometimes empty fails a second way, and it is worth checking for explicitly.** When the last
item on a page has no value for the sort field, no next cursor can be minted, so the response carries
`X-Has-More: true` with **no** `X-Cursor-Next`. A walk written as "repeat while `X-Has-More` is true" spins on a
request it cannot advance; one written as "repeat while a cursor is present" stops mid-collection and reports success.
Test for the cursor, and treat its absence while `X-Has-More` is `true` as an error. `identifiers/key` is unique *and*
always populated, which is why it is the recommendation for both failures.

**Sorting `:desc` on such a field is a case a cursor test does not catch.** Descending, the items holding no value sort last — but the resume request filters on the sort field
(`field < lastValue`), and an item holding no value does not pass that filter, so the walk never reaches them. It ends
on the last item that has a value and reports `X-Has-More: false`, which looks exactly like a complete walk.
`GET /v1/stores?limit=2&orderby=organizationNumber:desc&fields=none` returns four of five stores this way; the one
store with no `organizationNumber` never appears. Ascending is safe from it, because those items sort first and are
read before there is any boundary to resume past.

**A sort value of digits only is the other silent one.** A cursor that stands on a value of digits only is compared as a number, and an item whose value is not digits only does not pass that comparison, ascending or descending. The walk skips such items or ends before them with `X-Has-More: false`. When the sort member can hold a value of digits only (an organization number, an order number), check a finished walk against `~count`. See [Pagination](pagination.md#cursor-pagination).

**A `~just(...)` projection can land you in that same no-cursor state on the first request, where a `fields=` one
cannot — and the `fields=` parameter is the whole of the difference.** The sort value is fetched under a name of its
own and removed again only for a request that carries a `fields=` list, so such a list can be as narrow as you like
whatever you sort on: `fields=name` alongside `orderby=identifiers/key` walks to the end of the collection, and so does
`fields=none`. With no `fields=` the cursor is minted only if the `orderby` selector can be read from whatever the rest
of the request rendered. `~just(name)` with `orderby=identifiers/key` never starts the walk; adding `&fields=name` to
that exact request starts it and returns the same items, and `~just(name,identifiers)` starts it too at the cost of an
extra object per item. Widening has to reach the selector's own path — an alias does not count
(`~just(name,k:identifiers/key)` carries the value under a different name and still stalls). Prefer `fields=` on a
request you intend to walk. See [Cursor pagination](pagination.md#requirements-and-notes).

Three related surprises in the same feature:

- **`limit` is required to start a walk — it does not default to 100 on the first request.** With `orderby` alone you
  get a `200` carrying the *whole* collection and no pagination headers at all, so there is no first page and nothing
  to follow. The 100 default applies only once an `after` token is present. Send the same `limit` on every request.
- **Streaming turns the walk off — and so does an export format.** With `Accept: application/json;stream=true` the body
  starts before the pagination headers could be computed, so `Link` / `X-Cursor-Next` / `X-Has-More` are never sent. The
  line-oriented formats (NDJSON, CSV, SQL) do not carry them either, streamed or buffered. An `after` token is still
  honored in every format, so the request succeeds and returns at most `limit` items — it just gives you nothing to
  continue from. Walk the pages with buffered JSON.
- **A stored token cannot outlive a change of sort.** Replaying a token minted under `orderby=name` with
  `orderby=price` — or with `:desc` flipped — is a `400`, not a silently wrong page. The natural client bug is exactly
  this: a token kept in state and re-sent after the user changed the sort control.

Full rules: [Pagination → Cursor pagination](pagination.md#cursor-pagination).

---

## 27. Patching One Validity-Window Bound Can Invert the Window

A validity window is merged before it is validated: a bound you don't send keeps its stored value, and the check runs against the **resulting** window. So patching a single bound past its stored counterpart produces an inverted window and is rejected with `400` — `The end date, if specified, must be greater than the start date.` — leaving the stored window untouched.

```bash
# Rule currently valid 2026-03-01 → 2026-05-31

# WRONG - resulting window is 2026-09-01 → 2026-05-31; 400, nothing changes
PATCH /v1/discount-rules/com.example.discountRuleId=spring-sale
{"time": {"start": "2026-09-01T00:00:00"}}

# RIGHT - both bounds in one payload, validated and applied as a whole
PATCH /v1/discount-rules/com.example.discountRuleId=spring-sale
{"time": {"start": "2026-09-01T00:00:00", "end": "2026-11-30T23:59:59"}}
```

Sending both bounds together works no matter how far the window moves — there is no need to stage the change as "push `end` out first, then move `start`". (That two-step sequence is still valid; it is just extra round trips.)

**The same applies to every other start/end pair in the API**, even though the members are named differently and sit flat on the resource rather than inside a `time` object:

| Resource | Members |
|----------|---------|
| Price (`/v1/prices`) | `from` / `to` |
| Trade restriction (`/v1/trade-restrictions`) | `from` / `until` |
| Project reference (`/v1/trade-relationships/{key}/projectReferences`) | `validFrom` / `validTo` |
| Period window (`/v1/seasons`, `/v1/campaigns`) | `purchaseWindow.start` / `.end`, `salesWindow.start` / `.end` |

```bash
# Price valid 2026-02-01 → 2026-02-28, moved into June in one call
PATCH /v1/prices/com.example.priceId=PROD-001-PROMO
{"from": "2026-06-04T05:00:00Z", "to": "2026-06-16T21:59:00Z"}
```

One related detail: sending a bound as `null` **clears** it rather than leaving it alone, making the window open-ended in that direction.

A period window that is not there reads `null`: `GET /v1/campaigns/{id}/salesWindow` below a campaign that does not exist answers `200` `null`. See [Resource Patterns → Periods, Seasons and Campaigns](resource-patterns.md#periods-seasons-and-campaigns).

Full rules: [Resource Patterns → Validity Windows](resource-patterns.md#validity-windows), and [Validity Window (`time`)](resource-patterns.md#validity-window-time) for the trade-rule form.

---

## 28. Commas Inside String Literals Split Operator Arguments

A single-quoted [string literal](primitives.md#string-literals-as-a-starting-point) can be used as a selector and continued with members (`'catalog'/upper`). But the URL is parsed before the literal is: a `,` or an `&` inside the quotes still ends the current `~with(...)` argument, bare or percent-encoded, and a bare `?` still starts the query string.

```bash
# WRONG - the comma splits the argument list; 'Melk' is read as a second selector
GET /v1/new~with(label:'Brød, Melk'/upper)

# No better - the encoded comma splits the list as well
GET /v1/new~with(label:'Brød%2C Melk'/upper)
```

A literal that holds `,` or `&` cannot be written inside `~with(…)`. Write it in a mapped type body, which is not part of a URL: `"label": "'Brød, Melk'/upper"` there answers `"BRØD, MELK"`.

Same for `?` in a ternary — write `%3F`:

```bash
GET /v1/products~with(tag:status %3F 'active'/upper : 'none')
```

Two related surprises:

- **A misspelled member on a literal resolves to `null`, not an error** — the same silent behaviour as [misspelled operators inside a selector](#24-a-misspelled-operator-is-a-404-in-the-path-of-a-request-and-silent-inside-a-selector). `'hello'/uppr` yields `null`.
- **`+` concatenation splits before members are applied**, so `'PRE'/lower+name` is `"pre"` concatenated with `name` — the `/lower` does not reach `name`.

---

## 29. A Limiter Before the Filter Truncates the Wrong Thing

`~` is a pipe and the chain runs exactly in the order you wrote it — there is no query planner that reorders it for you. Put `~take` or `~first` ahead of `~where` and the collection is cut down *first*, then filtered, so the answer is whatever survives from an arbitrary handful of rows.

```bash
# WRONG - "take the first product, then check whether it happens to be active"
#         Returns [] whenever the very first product isn't active.
GET /v1/products~take(1)~where(status=Active)

# RIGHT - "the first active product"
GET /v1/products~where(status=Active)~take(1)
```

The failure is quiet: the request succeeds with `200` and an empty (or short) collection, which reads exactly like "nothing matched". On a small test tenant, where the first few rows often *do* match, the wrong order can even appear to work.

Written the right way round it is also the faster form. A limiter stops pulling items through the chain once it is satisfied, so `~where(...)~take(10)` costs ten matches rather than a full scan, no matter how large the collection is. Four things to know about that:

- **`~orderBy` between the filter and the limiter cancels it.** `~where(...)~orderBy(name)~take(10)` has to sort every match before it can slice the first ten. That is unavoidable if you genuinely want the alphabetically-first ten; if any ten will do, drop the sort.
- **`~count` and `~last` never short-circuit** — both have to reach the end of the stream. To ask "does anything match?" without counting everything, use `~where(...)~take(1)~count`: it stops at the first match and answers `1`, or reaches the end and answers `0`.
- **A filter or a sort in front of a `~skip` costs it the same way.** `~skip(N)~take(M)` on its own steps over the N skipped records without building them; `~where(...)~skip(N)~take(M)` cannot, because the skip is then counting matches and the earlier records have to be read to be counted ([details](operators.md#a-skip-is-only-cheap-while-nothing-filters-sorts-or-projects-before-it)). Order the filter first anyway — it is still the only order that answers the right question.
- **A *projection* in front of a `~skip` costs it too, and here the order is free to change.** `~just(name)~skip(1000)~take(10)` applies the projection to all 1010 records; `~skip(1000)~take(10)~just(name)` returns the same thing and applies it to ten. Watch for this with `?fields=`, which is always normalized ahead of the skip — `?fields=name&offset=1000&limit=10` pays the full cost and cannot be rewritten to avoid it without switching to path operators.

Full rules: [Operators → Limiters stop the scan early](operators.md#limiters-stop-the-scan-early).

---

## 30. An Outer Member Beats the Same Member Inside `@value`

A write body may use the `@value` envelope to separate identification from writing: the outer object says which element to write to, `@value` says what to apply. The two halves are merged before the write, and **the outer object wins** any member they both carry — which is the opposite of what the nesting suggests.

```bash
# WRONG - the envelope looks more specific, so it "should" win. It doesn't.
#         The title ends up "Outer".
PUT /v1/labels
[{"identifiers": {"com.example.labelId": "vip"}, "title": "Outer", "@value": {"title": "Inner"}}]

# RIGHT - each member appears in exactly one of the two halves
PUT /v1/labels
[{"identifiers": {"com.example.labelId": "vip"}, "@value": {"title": "Inner"}}]
```

The failure is quiet — `200`, and a stored value that came from the half you weren't looking at. It bites hardest in generated payloads, where a client that copies a source record into the outer object *and* into `@value` silently ignores everything the envelope was meant to apply.

Two related points about the same envelope:

- **`identifiers` inside `@value` are written, not matched.** That is the feature, not a trap: `{"identifiers": {"com.example.labelId": "old"}, "@value": {"identifiers": {"com.example.campaignId": "new"}}}` finds the object by the old identifier and **adds** the new one. It adds — it never removes the outer one. An element with no `identifiers` beside `@value` is matched on the ones inside: see [Identifiers inside `@value` only](resource-patterns.md#identifiers-inside-value-only).
- **`"@value": null` removes the identified element.** `PUT /v1/labels` with `[{"identifiers": {"com.example.labelId": "obsolete"}, "@value": null}]` answers `200` with the label emptied, and the label is gone, as after a `DELETE`. Only the `DELETE` says whether something was removed (`deletedCount`).

Full rules: [Resource Patterns → The `@value` Write Envelope](resource-patterns.md#the-value-write-envelope).

---

## 31. A Split Separator the URL Syntax Eats

`/={separator}` [splits a string into an array](primitives.md#splitting-a-string-into-an-array) — written `//=` in a path, because the member follows the usual `/`. The array operators chain onto the result, so `//=%20~last` keeps the part after the last space.

Some separators cannot be written bare, because the surrounding syntax consumes them before the separator is read:

```bash
# WRONG - the "/" ends the segment, so this splits on nothing (an empty
#         separator) and then treats "~last" as the next path step
GET /v1/products/com.example.sku=ABC/name//=/~last

# RIGHT - encode it
GET /v1/products/com.example.sku=ABC/name//=%2F~last
```

| Separator | Write it as | Otherwise it is read as |
|-----------|-------------|-------------------------|
| `/` | `%2F` | The start of the next path step |
| space | `%20` | Expression syntax |
| `?` | `%3F` | The start of the query string |

Inside an operator's argument list, `:` needs `%3A` as well. A `-` is written bare, and no operator chains onto it: `//=-` splits, and `//=-~last` answers the whole string in a one-element array, because `-~` is read as a member token. Park the split in an alias and navigate to it: `~with(parts:name//=-)/parts~last`.

**Why it is quiet:** a separator that never occurs in the string is not an error — the split returns a **one-element array holding the whole, unsplit string**, with a `200`. A mis-encoded separator therefore produces a well-formed array that looks like a successful split until you notice it has exactly one element. If a split "worked" but handed back the original value, suspect the separator before the data.

Two related points:

- **A literal `~` in a *member* operand needs `%7E`** — `name/+=%7Ev2` appends `~v2`.
- **`/=` divides numbers and splits strings.** One token, two behaviours, chosen by the type of the value it lands on: `price/amount//=2` halves a price, `name//=-` splits a name.

Full rules: [Primitives → Splitting a String into an Array](primitives.md#splitting-a-string-into-an-array).

---

## 32. An Empty Streamed Collection Is `200`, Not `204`

`Accept: application/x-ndjson;stream=true` returns exactly the lines the buffered form returns, in the same order — but the response *envelope* differs in two ways, and both surface only after you switch an existing call over.

A buffered response with an empty body is `204 No Content`. A streamed one has already sent its status before it discovers there is nothing to send, so it is `200` with a zero-length body.

```bash
# 204 No Content
GET /v1/products~where(status=Nonexistent)
Accept: application/x-ndjson

# 200 OK, empty body — same query
GET /v1/products~where(status=Nonexistent)
Accept: application/x-ndjson;stream=true
```

A client that branches on `204` to mean "no results" reads the streamed `200` as a success carrying data, and then fails parsing an empty body. **Test for an empty body, not for a status code.** The same applies to `text/csv` and `application/sql`. JSON is the exception either way — an empty collection serializes to `[]`, which is not an empty body.

The second difference is JSON-only: **a buffered `application/json` body ends with a newline, a streamed one does not** (`[{...}]\n` vs `[{...}]`). A buffered answer to a request with `orderby` and `limit` ends without the newline too when it carries `X-Has-More: true`, or when its `fields` list does not name the member it orders by ([Streaming](../features/streaming.md#two-response-differences-when-you-switch-to-streamtrue)). NDJSON, CSV and SQL rows already end in a newline, so for those three the buffered and streamed bodies are byte-identical and an exact-comparison client can diff raw bytes across the switch.

Five related points:

- **A mid-stream failure does not change the status code.** A request whose first record cannot be built answers an ordinary error status. A failure on any later record answers `200` with the records before it and the marker, so the collection is silently short. A streaming client must check for it before treating an export as complete. A buffered request fails cleanly with a proper error status instead.
- **Where that marker lands depends on the content type.** On the line-delimited formats (`application/x-ndjson`, `text/csv`, `application/sql`) it is one more line at the end. On `application/json` the array closes itself and the marker is its **last element** — so the body still parses, and a client that only checks "did `JSON.parse` succeed?" will load a truncated export as if it were complete. Check `.[-1]["@type"]`.
- **Key detection on `@type`, not on the other fields.** Both streamed markers carry `@type`, `error` and `innerError`, but `processedCount` is `application/json`-only and `failedAtIndex` is **reserved** — it is declared on the model, so a generated client and a schema browser both show it, but no response carries it on any content type. So `if (last.processedCount !== undefined)` never fires on an NDJSON, CSV or SQL export, and a check on `failedAtIndex` never fires anywhere — either one waves a truncated export through as complete. Test `"@type": "mid-stream error"` and read `innerError` for the cause ([field matrix](../features/streaming.md#which-fields-each-form-carries)).
- **`innerError` is an ordinary error body** — `@type` discriminator included, identical on every format to what the same failure would have returned as an HTTP error response. Whatever handler you already have for error bodies reads it unchanged.
- **A streamed response is not a point-in-time snapshot.** Batches are read in separate transactions, so a concurrent write can be invisible to the rows already sent and visible to the rows still to come. Run an export buffered when two records in the same file will be compared against each other.

Full rules: [Streaming](../features/streaming.md#two-response-differences-when-you-switch-to-streamtrue).

---

## 33. The Mask Written Back to a Secret Changes Nothing

A secret reads as the fixed placeholder `"********"` where one is set, and the member is left out where none is. The placeholder written back is not a value: it changes nothing. A secret that holds a value keeps it, a secret that holds nothing stays empty, and an object created with the placeholder has no secret.

```bash
# The key holds a value. The mask beside other members keeps it:
# the key still authenticates after this request
PATCH /v1/apikey-credentials/com.example.keyId=erp-integration
{"apiKey": "********", "scopes": ["products:read", "stock:read"]}
# → 200  { …, "apiKey": "********", "scopes": ["products:read", "stock:read"] }

# Created with the mask: the key has no value, and the member is left out
POST /v1/users/com.example.userId=U-1/apikeyCredentials
[{"identifiers": {"com.example.keyId": "empty"}, "apiKey": "********", "scopes": ["products:read"]}]
# → 200  [{ …, "scopes": ["products:read"] }]
```

So a client can read an element and write it back whole. What does not work is the other reading of the mask: `"********"` never sets a secret, so an object that is copied from one place to another by its read arrives without its secrets, with a `200` each time.

The members typed `secret` behave this way: `password` (local credentials), `pin` (PIN credentials), `token` (scan token credentials), `apiKey` (API key), `secret` (OAuth2 client), the secrets of the `/v1/config/*` documents, of an auth provider and of a sync webhook's connection, and a member a config panel's schema types `secret`. `GET <member>~metadata` answers `"type": "secret?"` for one.

Three related points:

- **The value you send is the only copy.** No read returns a credential's secret, so an API key or client secret that was not captured when it was written cannot be recovered — the credential has to be replaced.
- **`null` clears, the placeholder does not.** `{"pin": null}` removes the secret, and so does a `DELETE` or a `PUT` of `null` at the member's own path; `{"pin": "********"}` leaves it as it is.
- **On a sync webhook `null` keeps the credential, as the mask does.** `"authorizationHeader": null` or `"password": null` inside `out.http.auth` answers `200` and the member still reads `"********"`; a `PUT` of `null` at the member's own path answers `204` and a `DELETE` there answers `deletedCount` `0`, and the credential stays. A credential is removed by writing `auth` without it, or `"auth": null`. `out` is written whole: a `PATCH` that holds only `auth` drops `url` and `method`, so send them with it.

Full rules: [Credentials → Secrets go in, they never come out](credentials.md#secrets-go-in-they-never-come-out).

---

## 34. `roleAssignments` Is Missing From the Default User Representation

A plain `GET` on a user returns its identifiers, its `agent`, and seven of the ten credential collections. It says **nothing about roles** — so a check for "what access does this user have?" reports none for a user who has several.

```bash
# WRONG - roleAssignments is not in the response, whatever the user has
GET /v1/users/com.example.userId=U-1

# RIGHT
GET /v1/users/com.example.userId=U-1~with(roleAssignments)
GET /v1/users/com.example.userId=U-1~withAll
```

Nine members are absent from the default view: `roleAssignments`, `pinCredentials`, `scanTokenCredentials`, `oidcGenericCredentials`, `inactive`, `hidden`, `labels`, `config`, `posMode`. The three credential collections are the other half of the trap — an audit that lists "every credential on this account" from a plain `GET` misses PINs, QR cards and generic OIDC credentials entirely.

Two related points about reading users:

- **`inactive` is not in a plain `GET`, on a deactivated user either.** Ask for it: `~with(inactive)` or `~withAll` reads `"inactive": true` on a deactivated user. On an active user `~with(inactive)` reads `null` and `~withAll` leaves the member out: it is never `false`. Filter with the falsy check — `~where(!inactive)` — because `~where(inactive=false)` compares against a member that is not there.
- **A deactivated user is still in the collection.** `DELETE` on a user deactivates rather than purges, and the record keeps appearing in `/v1/users` and counting in `~count`.

Full rules: [Users → Members](users.md#members).

---

## 35. A Misspelled `Accept` Parameter Name Is Silent; a Bad Value Is Not

The two ways of getting an `Accept` parameter wrong fail in opposite directions, and only one of them tells you. A parameter **name** the format does not recognize is absorbed and ignored — no error, full body, and the setting you meant to apply simply is not applied. A bad **value** on a name it does recognize is a `400` naming the parameter.

```bash
# SILENT - 200 with the whole collection, and nothing streaming
Accept: application/x-ndjson;strem=true

# LOUD - 400, and the `details` names the parameter and what it would have taken
Accept: application/json;skipNulls=1      # ...'skipNulls=1', which takes boolean?
Accept: application/json;stream=truex     # ...'stream=truex', which takes boolean?
Accept: application/sql;mode=upsert       # ...'mode=upsert', which takes 'insert' or 'sync' or 'merge' or null

# RIGHT
Accept: application/x-ndjson;stream=true
Accept: application/json;skipNulls=false
Accept: application/sql;mode=merge
```

Booleans must be spelled `true` or `false` — `1`, `0`, `yes` and `on` are all rejected. The two enums accept their named values plus the literal token `null`: `mode` takes `insert`, `sync`, `merge`, `null`, and `numberHandling` takes `string`, `number`, `null`.

**So a setting that appears to do nothing is a name problem, and there is no status code that will tell you.** A stream that never streams, a `skipNulls` that keeps skipping, a `delimiter` that stays a comma — check the spelling of the name before concluding the parameter is unsupported. (A `delimiter` that comes back as *nothing* is the opposite problem: the name landed and the value was a separator written without its quotes — see [gotcha 45](#45-three-csv-delimiters-must-be-quoted-in-an-accept-header).) Unknown names are ignored deliberately, so that `;charset=utf-8` and `;q=0.9` work on every collection format.

Two related points:

- **A parameter declared as nullable takes the literal `null`; a merely optional one does not.** `;mode=null` and `;numberHandling=null` mean "use the default". `;skipNulls=null` is a `400` — `boolean?` accepts the flag or nothing, never the token — and on a string-valued parameter the token is just text, so `;nullValue=null` sets the six characters as the placeholder rather than unsetting anything.
- **A bad value is never an empty body on a success status.** On a `GET` of a collection in a line-delimited format, a `204` means the collection was empty ([gotcha 32](#32-an-empty-streamed-collection-is-200-not-204)).

Full rules: [Accept parameter tolerance](overview.md#accept-parameter-tolerance).

---

## 36. An Error Response Is JSON, Whatever Format You Asked For

`Accept` selects the format of a **successful** response. An error is always a JSON document — only its framing follows the header. So a failing CSV export does not answer with a header row and an error row; it answers with a JSON object.

```bash
# Asked for CSV. On failure the body is JSON, not CSV — a CSV parser chokes,
# or worse, reads the first line of the indented object as a header row.
curl -sS ".../v1/products~where(nosuchfield=1)" -H "Accept: text/csv" -u ":banana" -o products.csv
```

**Check the status code before handing a response to a format-specific parser.** The `Content-Type` on the response says which framing you got, so it works as the check too.

NDJSON is the case that looks fine and is not. An error there arrives as **one newline-terminated line**, which is exactly what a line-oriented reader expects — so a loader that parses every line and treats it as a record will parse the error object into its dataset without complaint:

```json
{"@type":"bad request","error":"The request was invalid and could not be processed.","details":"Malformed cursor token: invalid base64url or JSON"}
```

That framing is deliberate and it is what you want (an indented multi-line document would corrupt an `.ndjson` file outright), but it means **the line parsing successfully is not evidence the request succeeded**. Test the status code, or test the line for `@type`.

Two related points:

- **This is not the mid-stream error.** A `"@type": "mid-stream error"` element appears inside an otherwise successful `200` body when a failure strikes after the headers are sent — see [gotcha 32](#32-an-empty-streamed-collection-is-200-not-204). What is described here is the ordinary error response, where the status code is real. Both are one line on NDJSON, so the status code is what distinguishes them.
- **The document does not change with the format.** Same `@type`, same `error`, same `details`, same `Error-Info` header, whatever you accepted. Only the indentation and the `Content-Type` differ, so one error handler covers every export format you use.

Full rules: [Error response framing](overview.md#error-response-framing).

---

## 37. A Trade Order Can Attach Its Relationship to an Agent You Did Not Name

Posting a trade order establishes the trade relationship between its `customer` and `supplier` if none exists. Where an agent is configured to trade under a parent — a chain store buying on its company's account — **the relationship is attached to that parent**, not to the agent named on the order.

```bash
# Order posted for the store...
POST /v1/trade-orders
{ "customer": {"identifiers": {"com.example.storeId": "STORE-01"}},
  "supplier": {"identifiers": {"com.example.supplierId": "SUPPLIER-A"}}, "...": "..." }

# WRONG - looking for the relationship under the agent you sent
GET /v1/stores/com.example.storeId=STORE-01/supplierRelations      # empty

# RIGHT - it belongs to the store's owner
GET /v1/companies/com.example.companyId=COMPANY/supplierRelations
```

The failure is quiet: both requests answer `200`, and an empty collection reads exactly like "this store has no suppliers yet". On a flat setup with no owners configured the two agents *are* used verbatim, so a test tenant can make the wrong assumption look correct.

Two related points:

- **Explicit creation does not resolve owners.** `POST /v1/trade-relationships` uses exactly the two agents in the payload. Create one against the store and a trade order will neither find nor use it — you end up with a relationship nobody trades on. Name the owner instead.
- **The child never gets its own row.** `customerRelations` / `supplierRelations` list established relationships only, so a store trading under its parent shows an empty list, not a missing one.

Full rules: [Resource Patterns → Relationships created implicitly by a trade order](resource-patterns.md#relationships-created-implicitly-by-a-trade-order).

---

## 38. A Failed Array Write Has Usually Written Part of the Array

A `POST`, `PATCH` or `PUT` with an array body is committed in chunks of **200 items**, not as one transaction. A failure on item 401 rolls back items 401–500 and leaves items 1–400 committed — and the response is an ordinary error status, which reads exactly like nothing happened.

```bash
# WRONG - treating the error as "the write did not land"
POST /v1/prices  [ ...500 prices... ]     # 400 → assume nothing changed, move on
                                          # 400 prices are live at their new amounts

# RIGHT - either replay the whole array after fixing the bad item...
PUT /v1/prices  [ ...500 corrected prices... ]   # PUT upserts, so re-applying is harmless

# ...or refuse the partial write in the first place
POST /v1/prices -H "X-Transaction-Count: all"  [ ...500 prices... ]
```

The error body will not tell you how far it got: there is no `failedAtIndex` and no per-item counter on it. What you can rely on is the chunk boundary, not an item index — so recovery is either an idempotent replay of the whole array or a read-back, never an attempt to resume from the failure point.

Two related points:

- **`X-Transaction-Count: all` costs more the larger the array**, because one transaction stays open for the whole request. Use it where atomicity is the actual requirement — a price list that must not go live half-updated — not as a default for every import.
- **It does nothing to a `GET`.** Streamed reads batch 200 at a time as well, but that is a separate mechanism with a fixed size that no header changes.

Full rules: [Transaction chunking](../features/streaming.md#3-transaction-chunking).

---

## 39. A `null` in a Response Does Not Prove the Field Exists

`~with(X)` and `~just(...,X)` **add** `X` to the output, and for a name the resource does not declare they add `null` rather than failing. So both report `"X": null` whether or not `X` is a member of that resource — which is also exactly what a declared member the record happens to leave empty reports. A filter does fail: `~where(X=null)` on a name no type of the collection declares is a `400` `Invalid where key 'X': field not found`.

```bash
# organizationNumber proves itself real on row 2; on row 1 it is indistinguishable from a member
# that does not exist on this resource at all
GET /v1/stores~just(name,organizationNumber,hidden)~take(2)
→ [{"@type":"store","name":"Shade Stockholm","organizationNumber":null,"hidden":null},
   {"@type":"store","name":"Shade Göteborg","organizationNumber":"5560000001","hidden":null}]
```

`organizationNumber` is declared on `store` — the second row proves it. `hidden` belongs to `product` and does not exist on a store at all, so it is `null` on every row, and nothing in the first row distinguishes the two.

Not every operator that names a member projects it: [`~orderBy`](operators-catalog.md#orderbyselectordesc) reads its selector without adding it to the output, [`~without`](operators-catalog.md#withoutselectors) removes, and [`~simpleJust`](operators-catalog.md#simplejustnames) filters the object it was already given. Of the operators named here, the two above are the ones that add.

**`fields=all` does not settle it either** — it omits a declared member the record leaves empty, so an absence is a property of that record rather than of the type. One request over the store collection shows both halves at once:

```bash
GET /v1/stores?fields=all
→ Shade Stockholm   … no organizationNumber key at all
  Shade Göteborg    … "organizationNumber": "5560000001"
```

**The sort is the test, and so is the filter.** `~orderBy(X)~take(1)` against a collection with rows in it is a `400` if and only if the resource does not declare `X` (or, for an identifier namespace or a dynamic property, no item holds a value), whatever any individual record holds of a declared member, and `~where(X)` is a `400` when no type of the collection declares `X`:

```bash
# RIGHT - ask the sort or the filter, not the body
GET /v1/stores~orderBy(organizationNumber)~take(1)   # 200 - declared, though the first store has none
GET /v1/stores~orderBy(hidden)~take(1)               # 400 Invalid sort key 'hidden': field not found
GET /v1/stores~where(hidden=null)~take(1)            # 400 Invalid where key 'hidden': field not found
```

The filter's check is the wider one: on a collection of several types it admits a member that any of them declares (`/v1/agents~where(givenName=~J)`), it checks only the head of a path, and it does not run after a `~map(...)`, where `~where(nosuch=1)` answers `[]`.

Two related points:

- **Ask over a collection that has rows in it.** With nothing to sort, the check short-circuits and any key passes: `products~where(status=__nope__)~orderBy(nosuchfieldxyz)~take(1)` is a `200` with an empty body.
- **For `identifiers/<namespace>` it answers for the data, not for the type.** That namespace is open, so an identifier namespace (and a dynamic property) is admitted as a sort key when at least one item of the collection holds a value under it. One that no item holds is a `400`: `GET /v1/products~orderBy(identifiers/com.example.nope)~take(1)` answers `Invalid sort key 'identifiers/com.example.nope': field not found`, and so does a case slip inside a namespace you own. A malformed key, such as `identifiers/nope` or `identifiers/com.example.orders.id`, is a `400` with the same text. So the `400` there tests "no item of this collection holds it", not the key's shape, and its text cannot tell a malformed key from a well-formed one nobody holds.

Full rules: [What you can sort on](operators-catalog.md#orderbyselectordesc).

---

## 40. A Malformed Identifier Key Fails the Whole Request

An identifier key that is not a namespaced key ([exactly three dot-separated segments](overview.md#external-identifiers), no dash in the first, at most 128 characters) is refused on every write path, nested references included. The request is a `400 failed coercion` whose `path` names the key, and nothing from that request is stored:

```bash
# WRONG - four segments
POST /v1/products
[{"identifiers": {"com.example.orders.id": "ORD-1"}, "name": "Widget"}]
→ 400  {"@type": "failed coercion", "failedCoercions": [{"path": ":0/identifiers/^com.example.orders.id", …}]}

# a malformed key on a reference inside the record fails the same way
POST /v1/products
[{"identifiers": {"com.example.sku": "W-1"}, "brand": {"identifiers": {"com.example": "B-1"}}}]
→ 400  {"@type": "failed coercion", "failedCoercions": [{"path": ":0/brand/identifiers/^com.example", …}]}

# RIGHT - three segments
POST /v1/products
[{"identifiers": {"com.example.orderId": "ORD-1"}, "name": "Widget"}]
→ 200  {"identifiers": {"key": "3550a3df…", "com.example.orderId": "ORD-1"}, "name": "Widget", …}
```

**The refusal is the safe outcome.** An upsert recognises an incoming record by its identifiers; a key that was silently dropped would leave nothing to match on, and every retry would create another record. Because the whole request fails instead, a retry with the corrected key creates exactly one.

Two related points:

- **Four segments is the likely mistake, not one.** It is what you get by nesting a namespace a level deeper (`com.acme.orders.id`), and it reads as more than satisfying a "reverse domain notation" rule rather than less. It is also what reversing a `co.uk` or `com.au` domain gives you before you have named anything: `uk.co.acme.customerId`.
- **In an array body the `path` starts with the element's index** (`:0/identifiers/^…`), so a bulk request names the offending record. Fix the one record; the others were not stored either.

Related: [gotcha 39](#39-a-null-in-a-response-does-not-prove-the-field-exists) (a `null` is not proof a field exists), [gotcha 49](#49-identifiers-that-name-two-different-objects-are-refused) (a well-formed key that another record already owns is refused with `failed indexing`), [External Identifiers](overview.md#external-identifiers), [A Malformed Identifier Key Is Refused](overview.md#a-malformed-identifier-key-is-refused).

---

## 41. A Write Under a Read-Only Scope Is a Silent `200`

Every resource family comes as a pair: a read-only collection under `<area>:read` and a writable twin under `<area>:write`, both mounted at the same path. Which one a request lands on is decided by the scopes the token holds — and **being on the wrong one is not an error**. See [Credentials → Every write scope has a read twin](credentials.md#every-write-scope-has-a-read-twin).

```bash
# The token holds trade-records:read only
PATCH /v1/trade-records/{key}   {"com.example.synced": true}
→ 200

GET /v1/trade-records/{key}~with(com.example.synced)
→ {"@type": "trade record", …}          # the marker is not there
```

The endpoint is in the read scope's graph, so the request routes normally; it just arrives at members that take no write there, and a write with nowhere to go is discarded rather than refused.

**A scope problem on a collection answers `200` or `404`.** No collection raises a `forbidden` error, and there is nowhere for it to: scopes decide which resources are in a token's graph at all, so a request the scopes do not cover never reaches a permission check that could refuse it. Four situations, and no permission error among them:

| The token's scopes… | Result |
|---|---|
| cover the resource, writable | `200`, and the change persists |
| cover it read-only | `200`, and **nothing persists** — the request routes onto members that take no write |
| cover it read-only, and the write is a `POST` whose identifiers name no existing record | `400`, reported as a lookup failure against your own identifiers |
| do not cover it at all | `404` — in every path spelling, on every method but `DELETE` |

A `403` carries `"@type": "forbidden"` and `authorizedScopes`. It comes from the configuration store under `/v1/context`, config panels, key-value stores, EPI configurations and the personal data export: see [Refusals](working-with/configuration-store.md#refusals) and [Answering a GDPR Access Request](../guide/gdpr-access-request.md). Everywhere else a missing scope is a `404`, and on a `DELETE` a `200` that removes nothing.

**The `400` is the expensive one**, because it is the status an integrator reads as "my payload is wrong" and never as "my token is wrong" — and this one goes further and blames a specific field. A `POST` for a product that does not exist yet, from a token holding `products:read`:

```bash
POST /v1/products   [{"identifiers": {"com.example.sku": "NEW-1"}, "name": "New"}]
→ 400 {"@type": "failed indexing",
       "error": "Found no matching 'product' using this index. Check identifiers.",
       "usedIndex": {"com.example.sku": "NEW-1"},
       "indexerOwner": "products", "indexType": "…", "suggestion": "…"}
```

The identifiers are correct. A `POST` of a list is an upsert ([one object or a list](overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates)), so it looks the record up first: the lookup runs against the read-only collection and finds nothing, and there is no writable collection behind it to create with — so the only failure it can report is the lookup. Send that same `POST` for a product that *does* exist and it is a plain `200` that changes nothing, the ordinary read-only-twin outcome; the existing product sent as one object, not in a list, answers `409`. **If a write answers `failed indexing` and the identifiers look right, check the token's scopes before you start rewriting the payload.** Read the message first, though: the same error type saying the identifiers *belong to more than one existing* record is [gotcha 49](#49-identifiers-that-name-two-different-objects-are-refused) and has nothing to do with scopes.

**`DELETE` sits outside all of this, and it is the one method whose response answers the question.** It never answers `404` — not for a path the token cannot reach, not for a key that does not exist, not even for a collection no scope declares:

```bash
DELETE /v1/no-such-collection/anything    → 200, empty body
```

But where it does route, the body **is** evidence, and this is the one place a scope gap reports itself. A `DELETE` that removes nothing reports zero, so a target the token cannot write reports zero rather than claiming a deletion. The sharpest case is a token that reaches the parent but not the member hanging off it — nothing in the status distinguishes these three:

```bash
DELETE /v1/products/{sku}/prices/{key}
# products:read                  → {"deletedCount": 0, "info": "Nothing happened"}   2 prices, still 2
# products:write                 → {"deletedCount": 0, "info": "Nothing happened"}   2 prices, still 2
# products:write + prices:write  → {"deletedCount": 1, "info": "Deleted 1 items"}    2 prices, still 2: the price is ended, its "to" is set
```

A price that has started is ended by a `DELETE`, not removed: it stays in the product's `prices` with `to` at the time of the request. See [Prices → Ending and Deleting a Price](working-with/prices.md#ending-and-deleting-a-price).

`products:write` reaches the product and not the price, so the removal is a genuine no-op and the count says so. A response with **no body at all** means the same thing as a zero — nothing was removed. See [What a `DELETE` reports](overview.md#what-a-delete-reports) for the full contract, including why a count of `1` does not say that a record is gone.

So the status code cannot distinguish "written" from "silently dropped", and a scope problem never looks like a permission problem. **Read the value back after any write whose target might be read-only** — that round-trip, not the `200`, is the confirmation. It matters most for an exactly-once sync marker: a dedup that trusts the `200` re-sends the same records on every run, forever, with no error anywhere to show for it. A `DELETE` that answers `0` or no body needs no read: nothing was removed. One that answers `1` does ([gotcha 105](#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which)).

**What no status can tell you, [`/v1/scopes`](overview.md#checking-what-a-key-can-do-v1scopes) can.** A read-only resource and its writable twin sit at the same path and answer a `GET` identically, so probing an endpoint cannot answer "may this key write products?". Asking directly can, in one request and without touching data:

```bash
GET /v1/scopes                                # every fine-grained scope this key holds
GET /v1/scopes~where($this=products:write)    # ["products:write"] when granted, [] when not
```

Worth doing at start-up in anything that syncs: it is the difference between finding out now and finding out from a month of markers that never landed.

Five related points:

- **An action under a read-only twin is inert too.** `PUT /v1/trade-orders/{key}/actions/tryApprove` with `true` under `orders.sales:read` answers `204`, a `POST` at the action's address answers `204` too, `PATCH …/actions {"tryApprove": true}` answers `200 null` and a `DELETE` at the action answers `Nothing happened`; the order stays `["New"]` either way. `actions` never appears in a read, so the only confirmation is the `status` you read back.
- **A write to a read-only *member* behaves the same way**, even when the token holds the write scope. `PATCH /v1/trade-records/{key} {"items": []}` is a `200` that changes nothing, as is a member the type does not declare at all. Only the writable members of the resource you landed on take a value; everything else in the payload is quietly ignored.
- **A marker sent alongside a rejected member still lands.** The payload is not rejected as a whole, so a mixed body applies its writable half — see [gotcha 30](#30-an-outer-member-beats-the-same-member-inside-value) for the other way a payload's halves can disagree.
- **A `403` without the `@type` error body did not come from the API.** A `403` from the API carries `"@type": "forbidden"` and `authorizedScopes`. It comes from the configuration store under `/v1/context`, config panels, key-value stores, EPI configurations and the personal data export ([Refusals](working-with/configuration-store.md#refusals)); a `403` without that body came from whatever sits in front of the API — a gateway, proxy or load balancer. See [Error Types](overview.md#error-types).
- **Scopes are not the only cause of this symptom.** A member retained as a deprecated stub swallows a write the same way, for every token — see [gotcha 46](#46-deprecated-does-not-tell-you-whether-a-member-still-works).

Related: [`/v1/scopes`](overview.md#checking-what-a-key-can-do-v1scopes), [Trade Records → Scopes](trade-records.md#scopes), [gotcha 39](#39-a-null-in-a-response-does-not-prove-the-field-exists), [Credentials → Scopes](credentials.md#scope-names).

---

## 42. A Positional Index on a Keyed Collection Is a `404`

`/{collection}/0` reads as "the element whose key is `0`", not "the first element". On a collection whose elements are addressed by database key or common identifiers — a trade order's `items`, and every collection you reach an element of as `/items/{itemKey}` — no element has that key, so the request is a `404`.

```bash
# WRONG - 0 is not a key
GET /v1/trade-orders/{id}/items/0/statusDetails

# RIGHT - reach the element with an operator
GET /v1/trade-orders/{id}/items~first/statusDetails

# RIGHT - or name the element
GET /v1/trade-orders/{id}/items/{itemKey}/statusDetails
```

**A plain array of scalars does take an index**, which is why the mistake is easy to make: `GET /v1/products/{id}/gtin/0` returns the first GTIN, and `/gtin/-1` the last. The two kinds of collection look identical in a response — both render as a JSON array — so nothing about the output tells you which rule applies.

The reliable move is not to work out which kind you are on. `~first`, `~last`, `~take(n)` and `~skip(n)` work on both, so use them whenever you are not naming a specific element, and the distinction stops mattering.

**In `~just` and in a mapped type a position is not an address to rely on.** On a trade order `~just(items/0/quantity)` and a mapped type member `"items/0/quantity"` answer `200` with `null`; on a receipt the same selector reads the first line's quantity. Write `items~first/quantity`, which reads the first line on both.

**Positional indexing inside a nested array still works.** The rule is about the collection you are indexing, not about how deep you are: `.../items~first/statusDetails/1` returns the second status row, because `statusDetails` is an ordinary array even though `items` is not.

Related: [Array Index Access](resource-patterns.md#array-index-access), [Accessing Order Items](working-with/orders.md#accessing-order-items).

---

## 43. Registering a Dynamic Property Under a Read Scope Is a Silent `200`

`PATCH /v1/{collection}/properties/dynamic` needs that collection's **write** scope. Under a read scope the registry is get-only, and the refusal is indistinguishable from success:

```bash
# the token holds products:read
PATCH /v1/products/properties/dynamic
{"com.example.tracking": {"propertyType": "string", "description": "Carrier tracking id"}}
→ 200 {"@type": "dynamic properties"}          # registered nothing
```

Everything downstream then fails quietly too. An unregistered key is not a member of the type, so writing its value on a record is another silent `200` and the value never appears on a readback. A deploy that registers its properties and then starts syncing reports success end to end and stores nothing.

**Check the response body, not the status.** A `PATCH` on the registry answers with the registry as it stands, so the property is in the response if it registered and absent if it did not — a deploy script can assert on that without a second request.

**Two endpoints do not need the write scope their name suggests**, and they fail in different ways:

| Registry | Needs | The scope you would guess |
|---|---|---|
| `/v1/receipts/properties/dynamic` | `receipts:write` | `retail:write` → silent `200`, registers nothing |
| `/v1/picking-orders/properties/dynamic` | `logistics:write` | `shipment-records:write` → `404`, that scope does not reach the collection at all |

A key that holds only the guessed scope registers nothing, and only one of the two failures has a status code to catch.

Two related points:

- **`.../description` and `.../requiredOnCreate` answer `204`** when the write is dropped, which makes them the one part of this surface where the status alone tells you. Every other refusal here is a `200`.
- **Some concepts cannot be registered on at all.** `z-reports`, `x-reports`, `payment-cards`, `payment-means`, `singleton-payment-means`, `picking-records` and `trade-record-items` have no writable collection anywhere, so a registration there is a `200` that registers nothing, even under `write:api`. A registration on `cash-register-reports` is the same `200` that registers nothing, although the reports themselves are written under `retail:write`: their notes, their counts and their actions ([Cash → Cash Register Reports](cash.md#cash-register-reports)).

Related: [Dynamic Properties](resource-patterns.md#dynamic-properties), [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200), [gotcha 44](#44-retyping-a-dynamic-property-blanks-it-on-every-record), [Credentials → Scope names](credentials.md#scope-names).

---

## 44. Retyping a Dynamic Property Blanks It on Every Record

Re-registering an existing dynamic property with a different `propertyType` — or removing it — makes its stored values stop reading. Every record of the concept answers `null`, from one `PATCH`, with a `200`:

```bash
# com.example.tracking is registered as a string, and set on the whole catalogue
PATCH /v1/products/properties/dynamic
{"com.example.tracking": {"propertyType": "number", "description": "Carrier tracking id"}}
→ 200

GET /v1/products/com.example.sku=WIDGET-001~with(com.example.tracking)
→ {"@type": "product", …, "com.example.tracking": null}
```

**And the `null` says nothing about what happened.** It is the same answer you get for a property that was never registered and for a record that simply has no value — see [gotcha 39](#39-a-null-in-a-response-does-not-prove-the-field-exists). Nothing in the response distinguishes "this was blanked by a retype" from "this was never set", so before concluding the data was never written, read the registry and check the property's current `propertyType` against the one your integration writes.

**Re-registering with the same `propertyType` is safe for the values** — they keep reading, so correcting a description costs no data. It is not free for the definition, though: a registration replaces rather than merges, so a body that leaves `requiredOnCreate` out sets it back to `false`. Change a description through its own leaf instead, `PATCH /v1/products/properties/dynamic/com.example.tracking/description`, which is the operation that means what it says and touches nothing else. A `PATCH` at the property URL itself is a full re-registration and needs the whole definition; a partial body there is a `400` about the missing `propertyType`.

**Naming one property does not disturb the others.** The registry body is applied key by key, so this is a hazard for the property you name and for nothing else.

**It is a disappearance, not a deletion.** A stored value is read through whatever `propertyType` is registered at the time, so putting the original type back under the same name makes the values readable again. The one condition: there is a single value slot per property, so anything written while the wrong type was registered has replaced what was there. Restore the type before the next sync run writes to the property, not after.

Related: [Dynamic Properties](resource-patterns.md#re-registering-and-what-it-costs), [gotcha 43](#43-registering-a-dynamic-property-under-a-read-scope-is-a-silent-200).

---

## 45. Three CSV Delimiters Must Be Quoted in an `Accept` Header

A comma, a semicolon and whitespace are separators in the header itself, so a `delimiter` of one of them written plainly never reaches the serializer — and they are the three an integrator is most likely to want. The comma separates the media types, the semicolon separates the parameters, and an all-whitespace value is trimmed away before it is read. Wrap the value in double quotes and it arrives intact.

```bash
# WRONG - semicolon-separated CSV, the Excel default across most of Europe
Accept: text/csv;delimiter=;                    # 400 - the only one of the three that ever says so

# WRONG - the same thing with a parameter after it, and now it is silent
Accept: text/csv;delimiter=;arrayDelimiter=/    # 200, and the fields run together

# WRONG - the documented default, written out
Accept: text/csv;delimiter=,                    # 200, and the fields run together

# WRONG - tab-separated, or any all-whitespace value: it is trimmed to nothing
Accept: text/csv;delimiter=<a literal tab>      # 200, and the fields run together

# WRONG - percent-encoding does not help; nothing decodes a parameter value
Accept: text/csv;delimiter=%3B                  # 200, and the delimiter is the literal text %3B

# RIGHT - the same three, quoted
Accept: text/csv;delimiter=";"                  # 200, semicolon-separated
Accept: text/csv;delimiter=","                  # 200, comma-separated
Accept: text/csv;delimiter="<a literal tab>"    # 200, tab-separated

# RIGHT - any other string needs no quotes, at any length
Accept: text/csv;delimiter=|
```

**The quotes are the RFC 2045 quoted-string form**, and they are not specific to `delimiter`: every parameter takes them, on `Accept` and `Content-Type` alike, so `;arrayDelimiter=","` and `;nullValue=";"` work the same way. A backslash inside them escapes the next character, so a delimiter of `"` is `;delimiter="\""`.

**The semicolon is the one that can tell you when you forget, and only when nothing follows it.** `;delimiter=;` leaves an empty parameter behind the semicolon and is rejected; `;delimiter=;` with another parameter after it leaves nothing empty to reject, so it answers `200` with the delimiter gone. A comma or whitespace is quiet either way.

**The failure is not a broken file, it is a plausible one.** With an empty delimiter every field is quoted, the quotes run together, and a CSV reader takes the whole line as a single column:

```
"@type""name""gtin""unit"
"product""Shirt, Blue""7312345678909[+]7312345678916"
```

That parses cleanly as one column named `@type"name"gtin"unit`. There is no error to catch and nothing in the body says the delimiter was dropped — **count the columns of the first row you load.**

The one loud spelling does not name the parameter you wrote, so the message is no help in finding it — `;delimiter=;` reports the empty parameter behind the semicolon rather than the delimiter:

```
Accept: text/csv;delimiter=;      → 400  Invalid content type parameter '=', which takes string
```

Four related points:

- **Unquoted, a comma also swallows every parameter after it**, because the two are lost at different stages: a semicolon reaches the parameters and ends one assignment, while a comma never reaches them at all — the header is a comma-separated list of media types and is cut there first. So `;delimiter=;arrayDelimiter=/` loses the delimiter and keeps the array delimiter, and `;delimiter=,;quoteChar=~~` loses both. Quoted, neither cut happens and `;delimiter=",";quoteChar=~~` keeps both.
- **`arrayDelimiter` has the same three holes and the same fix**, and unquoted it fails more quietly. `;arrayDelimiter=,` joins an array's elements with nothing at all — `["7312345678909", "7312345678916"]` comes back as `"73123456789097312345678916"`, with no boundary left to recover. `;arrayDelimiter=","` joins them on a comma.
- **Quoting has to close to count.** An unbalanced or early-closing quote is ordinary text, so `;delimiter="` is the one character `"`, and `;delimiter=a"b` is the three characters `a"b`. If a quoted delimiter appears not to have applied, check that the closing quote is there before suspecting anything else.
- **This is not the same thing as a misspelled parameter name.** A name the format does not recognize is ignored and the default applies, so `delimiter` silently stays a comma — see [gotcha 35](#35-a-misspelled-accept-parameter-name-is-silent-a-bad-value-is-not). Here the name is right and the *value* is the problem, and in the quiet cases the delimiter does not stay a comma: it becomes nothing at all. The two produce different bodies, so the column count tells you which one you hit. Note that a space *before* the `=` makes it a name problem rather than a value one — `;delimiter = ";"` names a parameter called `delimiter ` and is ignored in silence.

It applies to a CSV **upload** as well, since `Content-Type` is parsed the same way, and to `application/vnd.ms-sqlserver.csv`, which takes a `delimiter` of its own.

Full rules: [CSV serializer parameters](overview.md#csv-serializer-parameters).

---

## 46. `DEPRECATED` Does Not Tell You Whether a Member Still Works

A member marked `[DEPRECATED]` in the schema may still do exactly what it says, or it may be an inert stub that reads empty and discards what you write. Nothing in the marking, the response shape or the status code distinguishes the two — and both are shipped, documented and reachable through a generated client.

The two in the reference land on opposite sides of that line:

| Member | Marked | Actually |
|---|---|---|
| [`product package.manifest`](../guide/examples/product-packages.md#the-deprecated-manifest) | deprecated in favour of `product` and `size` | **works** — a one-entry facade; writing an entry writes the pair |
| [`POS profile.functions`](../guide/examples/pos.md#pos-profiles) | deprecated in favour of `tileSets` | **inert** — always reads `[]`, and a write is accepted and discarded |

The inert one is the expensive shape, because a configuration written through it is a `200` that lands nowhere:

```bash
POST /v1/pos-profiles   [{"identifiers": {"posProfileId": "standard"},
                          "functions": [{"identifiers": {"posFunctionId": "lock-fn"}}]}]
→ 200

GET /v1/pos-profiles/posProfileId=standard/functions
→ []                                    # and it reads [] under every configuration
```

**The check is the same one that catches a [read-only scope](#41-a-write-under-a-read-only-scope-is-a-silent-200): read the member back and compare it against what you sent.** That round-trip, not the `200`, is what tells you a deprecated member is still carrying data — and it is worth doing once, at integration time, rather than discovering it from a terminal that shows no buttons.

Three related points:

- **This is not a scope problem, so `/v1/scopes` will not find it.** The member is inert for every token, including one holding `write:api`. Gotcha 41's symptom, a different cause.
- **A member the type does not declare has the same shape, and `~just()` cannot tell you.** A write naming a member the schema does not have is a `200` that stores nothing, and `~just(member)` answers `{"@type": "POS profile", "member": null}` — the same body a declared-but-unset member gives, so a read-back check that looks only at the member you named passes. The one read that tells the two apart is `~withAll`: a declared member is a key in that body, an undeclared one is absent. The settings a back-office POS profile editor shows are on the API, with two exceptions: `benchTiles`, the tile editor's pool of unassigned tiles (never rendered, so never on the wire), and a device permission as a tile's `requiredPermission` (the API takes user permissions only). Before concluding a setting is missing, check the OpenAPI document's `POS profile` schema or the `~withAll` body rather than a `~just()` of the name. See [The profile's settings](../guide/examples/pos.md#the-profiles-settings).
- **A `DELETE` on the inert member does report the truth.** `DELETE /v1/pos-profiles/{id}/functions` answers `{"deletedCount": 0}`, because a `DELETE` that removes nothing reports `0` — see [What a `DELETE` reports](overview.md#what-a-delete-reports). It is the one response on this member that is not a flat `200`.

Related: [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200), [gotcha 47](#47-a-declared-type-key-is-not-always-one-you-can-write) — the same "the schema says it exists" trap one level up, on a type rather than a member, [POS profiles](../guide/examples/pos.md#the-profiles-settings), [POS tile sets](../guide/examples/pos.md#pos-tile-sets), [The deprecated `manifest`](../guide/examples/product-packages.md#the-deprecated-manifest).

---

## 47. A Declared Type Key Is Not Always One You Can Write

Sending an object into a polymorphic collection means choosing a subtype with `@type`. The check is **structural**: any type whose members fit the target's is accepted, and the object is then built with only the members the target declares. The collection's own abstract element type always fits, and it declares no value:

```bash
# WRONG — `discount rule effect` is the abstract type the collection is declared on.
# It fits, and it has no `percentage` to keep.
POST /v1/discount-rule-effects
[{"@type": "discount rule effect", "identifiers": {"com.example.effectId": "E-1"}, "percentage": "10"}]
→ 200  {"@type": "discount rule effect", "items": [], "minimumResultingPrice": "0", "identifiers": {...}}   ← `percentage` is gone

# RIGHT — a real subtype, and the value lands
POST /v1/discount-rule-effects
[{"@type": "percentage discount rule effect", "identifiers": {"com.example.effectId": "E-2"}, "percentage": "10"}]
→ 200  {"@type": "percentage discount rule effect", "items": [], "multiplicity": "PerUnit", "targeting": "All", "minimumResultingPrice": "0", "percentage": "10", "identifiers": {...}}
```

**What makes it expensive is that the object is still there.** The effect is created, carries the identifier you gave it, and lists like any other; it simply has no value to apply. Nothing is missing to count, and nothing failed to report.

Everything that does *not* fit is refused — including a key the schema does not define at all — and the message names what it was measured against:

```
"@type": "product"             → 400  Invalid type annotation 'product'.
                                      Type is not assignable to parent relation return type 'discount rule effect'
"@type": "no such effect"      → 400  The provided type key 'no such effect' is not defined in the current type schema

# the same check on a narrower collection: a sibling that declares a different value does not fit
POST /v1/percentage-discount-rule-effects   with "@type": "fixed reduction discount rule effect"
                               → 400  Invalid type annotation 'fixed reduction discount rule effect'.
                                      Type is not assignable to parent relation return type 'percentage discount rule effect'
```

**A `@type` names one type, not a type expression.** A decoration, or two names combined — a trailing `?`, an `[]`, a `(read-only)`, two names joined by `or` or by a comma, two joined by `and` — is refused whatever it wraps, and the message names what to write instead:

```
"@type": "percentage discount rule effect?"
  → 400  Invalid type annotation 'percentage discount rule effect?'.
         A type annotation names one type exactly; write 'percentage discount rule effect'.

"@type": "percentage discount rule effect or fixed reduction discount rule effect"
  → 400  Invalid type annotation 'percentage discount rule effect or fixed reduction discount rule effect'.
         A type annotation names one type exactly;
         write 'percentage discount rule effect' or 'fixed reduction discount rule effect'.
```

**And it has to be written as a string.** A JSON array, number, object or `true` in the `@type` slot is refused before any name is looked up — a value that is not a name cannot be resolved into one — and the message quotes back what was sent, naming the string to write when there is one to name:

```
"@type": ["product"]
  → 400  Invalid type annotation ["product"]. A type annotation names one type,
         written as a string. Write 'product'.

"@type": []
  → 400  Invalid type annotation []. A type annotation names one type, written as a string.
```

`null`, `""`, `0` and `false` are the exception, and they are not errors: each is read as no discriminator at all, so a body carrying one is built as the target type exactly as a body with no `@type` is.

Unlike assignability, neither of these is positional: the spelling is checked the same way wherever the object is written, so a nested array element and an `add` payload are refused exactly as a collection `POST` is.

**The route to a decorated spelling is the spec, not an example.** No example in the document carries one — but a *member's declared type* does, and that is what an integrator is reading when they go looking for a type name. `x-pillow-type.typeKey` gives `strict string?`, `agent?`, `product node[]?` and `number (read-only)`, and several hundred of the type keys in the document are decorated that way. They describe a member; they are not `@type` spellings. See [`x-pillow-type`](openapi-extensions.md#x-pillow-type).

**A typo carrying a decoration is still reported as a typo.** The name is resolved before the spelling is checked, so `"@type": "no such effect?"` is reported as `'no such effect'` — the root, with the decoration stripped — and a combination reports its leftmost name (`"no such effect or another missing"` is also reported as `'no such effect'`). Worth knowing if you are matching the message against your payload and cannot find the string it names.

**Read that message rather than assuming which types are safe, because the thing being measured against is where you are writing, not what you are writing.** The same effect sent into a discount rule's own `effects` array is checked against that array's element type instead of the collection's. An array write is measured the same way: `add`, `replace` and `remove` are checked against the element type of the array you are patching, so a `@type` one collection takes can be a `400` on another — see [The Element Type Is Implied](resource-patterns.md#the-element-type-is-implied).

Omitting `@type` altogether lands in the same place as a type that merely fits — the object is built as the target type and the extra members go — so the two mistakes are indistinguishable from the response. `"dynamic"` and `"void"` are two more spellings of it: both are accepted, neither narrows anything, and a write carrying either is identical to one carrying no `@type` at all. Those two and the abstract name are the quiet cases.

The check is the one [gotcha 46](#46-deprecated-does-not-tell-you-whether-a-member-still-works) and [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200) prescribe, with one addition: **read the object back and compare the `@type` you got against the `@type` you sent**, not just the members. A downgraded write keeps every member the target declares, so a comparison that only checks the fields it can see will pass.

Two related points:

- **A generated client cannot warn you either.** `discount rule effect` is a real type with real members, so it is in the spec exactly like the ones that work. What the document does not record is that a write naming it keeps no value — assignability is worked out from the members rather than written down anywhere. It does name the right *element* type for `add`/`replace`/`remove`, which is a narrower promise than it looks: the type is correct, which types are assignable to it still is not written down.
- **This is not the same as a missing `@type`.** Omitting the discriminator entirely leaves the object as the target type for the same reason, so the symptom matches, but the cause is the one the [POS tile sets](../guide/examples/pos.md#pos-tile-sets) note already covers. Either way the fix is the same: send the subtype the resource actually builds, and verify by reading it back.

Related: [gotcha 48](#48-a-member-write-can-move-a-record-to-another-collection) — the same downgrade caused by an ordinary member rather than by `@type`, [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200), [gotcha 46](#46-deprecated-does-not-tell-you-whether-a-member-still-works), [POS tile sets](../guide/examples/pos.md#pos-tile-sets).

---

## 48. A Member Write Can Move a Record to Another Collection

[Gotcha 47](#47-a-declared-type-key-is-not-always-one-you-can-write) is about the `@type` you send. This is the same symptom from the other direction: an ordinary member whose value *is* the record's type, so writing it converts the record — and the record is then not in the collection you wrote to.

Incoterm delivery terms are where this shows up. `incotermCode` is not a label stored beside the term; it is what the term is.

```bash
# WRONG — created in the CFR collection, carrying a different code
POST /v1/cfr-delivery-terms
[{"identifiers": {"com.example.termId": "T-1"}, "incotermCode": "DDP"}]
→ 200  {"@type": "ddp delivery term", ..., "incotermCode": "DDP"}   ← not a cfr delivery term

GET /v1/cfr-delivery-terms/com.example.termId=T-1    → null
GET /v1/ddp-delivery-terms/com.example.termId=T-1    → the term, as a `ddp delivery term`

# RIGHT — the collection already fixes the code, so leave it out
POST /v1/cfr-delivery-terms
[{"identifiers": {"com.example.termId": "T-2"}}]
→ 200  {"@type": "cfr delivery term", ..., "incotermCode": "CFR"}
```

**The response names the record you got, not the collection you addressed**, so the write's own answer says a conversion happened. A `PATCH` moves an existing term the same way and reports the new type the same way.

The check is gotcha 47's, and here it is the response that carries it: **compare the `@type` you got against the one the collection implies.** A `@type` that is not the collection's own means the record has moved, and a `GET` back through that collection then answers `null`.

Two related points:

- **This is not the same as a rejected value.** A code that is not three uppercase letters, or that is not one of the eleven, is a `400` naming the value — `Malformed Incoterm code: NOTACODE.` or `Incoterm code not found: ABC.` — and the term is left exactly as it was. It is only a *valid* code for a *different* term that is accepted, and converts the record.
- **Writing back the value a record already has is safe.** Setting `incotermCode` to the code the term already reads changes nothing, so echoing the member back in a read-modify-write does not move anything.

Related: [gotcha 47](#47-a-declared-type-key-is-not-always-one-you-can-write), [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200), [Incoterms](working-with/stock.md#incotermcode-is-the-type-not-a-label).

---

## 49. Identifiers That Name Two Different Objects Are Refused

Every identifier in one `identifiers` object has to refer to the **same** object. Send two that are already owned by two different records and the request is refused with `400 failed indexing`, the error a reference that resolves to nothing answers, and the transaction chunk that holds the offending element is rolled back — 200 items by default — while chunks before it stay committed. Send `X-Transaction-Count: all` when the whole request must stand or fall together. See [transaction chunking](../features/streaming.md#3-transaction-chunking).

```bash
# Two people already exist: X carries com.example.customerNo=12345, Y carries com.example.memberId=M-9
PUT /v1/people
[{"identifiers": {"com.example.customerNo": "12345", "com.example.memberId": "M-9"}}]

→ 400 {
  "@type": "failed indexing",
  "error": "The used identifiers belong to more than one existing 'person'. Writing them would introduce a duplicate.",
  "usedIndex": { "com.example.customerNo": "12345", "com.example.memberId": "M-9" },
  "indexerOwner": "people",
  "indexType": "'COS database key' or 'common identifiers'",
  "suggestion": "Check 'usedIndex' above. Every identifier must refer to the same instance of 'person'. In this case, some other 'person' already uses one of them."
}
```

`usedIndex` echoes the identifiers exactly as sent; the type name is in the message rather than in a field of its own. For comparison, identifiers that resolve to *nothing* answer `Found no matching 'person' using this index. Check identifiers.`, so the two cases are told apart by the message, not by the status or the `@type`. For an existing object named in a list that takes no new elements (an order's `sellers`, for one), `failed indexing` has a third message, and there `usedIndex` also holds the `key` of the object named: see [Resource Patterns → An Existing Object Named in a List That Takes No New Elements](resource-patterns.md#an-existing-object-named-in-a-list-that-takes-no-new-elements).

**One identifier value that two objects carry is a `409`, not this `400`.** When two records already hold the same value of one identifier, the identifier names neither: a read by it, a write at that address and a body that names the object by it answer `409 failed indexing` with `More than one '<type>' carries the used identifier, so it names none of them.` The type is written without spaces at an address (`'TradeOrder'`) and as the type's own name in a write whose body names the object (`'trade order'`), so match on the status and on `@type`, not on the text. Find the carriers with `GET /v1/people~where(identifiers/com.example.memberId=M-9)~just(identifiers)`, reach each by its `key`, and take the identifier off one of them. See [An Identifier Value That Two Objects Carry Names Neither](overview.md#an-identifier-value-that-two-objects-carry-names-neither).

**A write that gives an object a value another object carries is not refused.** It answers `200` and makes the duplicate: a `PUT /v1/products` whose `@value` gives product B the `com.example.supplierSku` value that product A carries is stored, and from then on `GET /v1/products/com.example.supplierSku=…` answers `409 failed indexing` with `More than one 'Product' carries the used identifier, so it names none of them.` Read by the value before you write it to another object.

**A collection body with a value no object carries beside a value one object carries is a write to that object.** It answers `200` with the carrier's key, and the carrier's value of the first identifier is replaced. Product A carries `com.example.sku` `A` and `com.example.supplierSku` `S-1`: a `PUT /v1/products` with `[{"identifiers": {"com.example.sku": "B", "com.example.supplierSku": "S-1"}, …}]` makes no product B. It updates product A, whose `com.example.sku` now reads `B`. A body meant as a new product that reuses another product's supplier number renames that product. Read by each value you do not own before the write; a `POST` of one object answers `409` instead.

**Where it applies.** Top-level collections (`POST`, `PUT` and `PATCH` with array bodies), nested references (`owner`, `customerAgent`, `product` on an order item, …) and path lookups on a `;`-separated segment, `GET /v1/people/com.example.a=1;com.example.b=2`. `identifiers.key` takes part like any other identifier: the key of X together with an identifier owned by Y is refused. A **single-object `POST`** whose identifier is already taken answers `409 conflict`.

**Some nested references are resolved by the parent resource** instead of by the collection, and those answer the parent's usual `400 bad request` with the reason in `details`:

```
Could not establish an identity of type agent from the data included in the "customerAgent" member
of the input object: the index refers to more than one object
```

To find out which objects a pair of identifiers actually refers to, ask about each one on its own:

```bash
GET /v1/people~where(identifiers/com.example.memberId=M-9)~just(identifiers)
```

**The legitimate case is unaffected.** One identifier that resolves, alongside one no object owns yet, still resolves to that object and *assigns* the new identifier to it — a `200`, the same `identifiers.key` as before, one identifier richer. That is how an external ID is adopted, and it is the point of the [identifier-rewrite form of the `@value` envelope](resource-patterns.md#rewriting-identifiers). What is refused is only the case where the second identifier already belongs to somebody else.

Related: [gotcha 40](#40-a-malformed-identifier-key-fails-the-whole-request), [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200), [External Identifiers](overview.md#external-identifiers).

---

## 50. A Typo in a Directive Key Is a `400`, Not a Silent Unconditional Write

A [write envelope](resource-patterns.md#write-envelopes-if-resolvevalue-and-value) makes a write conditional. Its keys are matched **case-sensitively** against exactly three names, and anything else that starts with `@` — other than the `@type` and `@self` annotations — is refused:

```bash
# WRONG - capital I. The write is not conditional on anything; it is refused.
POST /v1/people   {"givenName": "x", "familyName": "y", "@If": "!$this"}

→ 400 {"@type": "unknown directive",
       "error": "Unknown directive key '@If' in a write envelope. Registered directive keys are '@if', '@resolveValue', '@value'.",
       "keys": ["@If"],
       "registeredKeys": ["@if", "@resolveValue", "@value"],
       "suggestion": "…"}
```

`@ref` is an unknown key like any other — there is no document-local reference directive. So is `@expect` inside `identifiers`: for "write only an object that is there" send `"@if": "$this"` on the element, and for "only one that is not" `"@if": "!$this"`.

The rule holds in stored JSON documents too. A key-value store document stores the three directive keys and `@type` as written and refuses any other key that begins with `@`, at its top and below it; a key of the store itself cannot begin with `@`; and a mapped type whose `body` holds such a key is refused when it is written.

Two more ways to write a condition that is not one:

- **`@this` is not a keyword.** A leading `@` makes a string literal, so `"@if": "@this"` tests the text `this`, which is always truthy, and the write always proceeds. Write `$this`.
- **A stored decimal zero is truthy.** `{"@if": "!$this", "@value": "1"}` on a price or balance holding `0` is **skipped** — set-if-unset does not overwrite a stored zero. So are `[]` and `{}`; only `null`, an unresolvable selector, `false`, `0` and `""` are falsy, and a JSON `0` in the body follows the ordinary rule. Test an array for emptiness with `!$this~count`.

Full rules: [Resource Patterns → Write Envelopes](resource-patterns.md#write-envelopes-if-resolvevalue-and-value).

---

## 51. Echoing `@type` on a Nested Element (retired)

Retired. The number is kept so that the gotchas after it keep theirs.

---

<a id="52-a-second-open-delivery-on-an-order-row-is-refused"></a>

## 52. An Order Row Takes One Open Delivery, and a Second One Fails

An order row sits on at most one delivery that is not yet approved. `POST /v1/deliveries` with `order` or `orderItems`, and `POST /v1/deliveries/{key}/items` with `orderItem`, do not take a committed row that is already on an open delivery. The request fails with a server error and nothing is stored; sent again it fails again, so do not retry it:

```bash
# PO-1: 10 WIDGET ordered and approved
POST /v1/deliveries  [{"identifiers": {"com.example.deliveryId": "GR-1"}, "order": {…PO-1…}}]   # 200, expects 10
POST /v1/deliveries  [{"identifiers": {"com.example.deliveryId": "GR-2"}, "order": {…PO-1…}}]   # fails
GET /v1/deliveries/com.example.deliveryId=GR-2
→ 200  null
```

With `order`, the whole request fails if any committed row of the order is on an open delivery — pick the free rows with `orderItems`. After `GR-1` is approved, the remainder of a partly received row goes on a new delivery, expecting ordered − delivered. A retried `POST` without an identifier of your own fails the same way and creates no duplicate. If a delivery was created by mistake, delete it while it is `New`: `DELETE /v1/deliveries/{id}` answers `200` with `deletedCount: 1`, and the rows are then free again. Removing its lines frees them too; an emptied delivery reads `discrepancy: ["None"]`.

**The refusal holds only across deliveries.** `POST /v1/deliveries/{key}/items` with an `orderItem` that is already on that same delivery answers `200` and adds a second line for the same order row, with `expectedQuantity "0"`; on another open delivery the same request fails as above. `PUT /v1/deliveries/{key}/items` with `[]` answers `200` with the lines and removes none, so take a line out with a `DELETE` at the line.

Related: [Working with Purchasing → Creating a Delivery](working-with/purchasing.md#creating-a-delivery), [Safe Receiving](working-with/purchasing.md#safe-receiving), [gotcha 53](#53-approve-on-an-uncounted-delivery-posts-nothing-and-spends-the-document).

---

## 53. `approve` on an Uncounted Delivery Posts Nothing and Spends the Document

A delivery created from an order starts with every line at `quantity "0"`. `approve` does not check that anything was counted — it posts what is there, and what is there is nothing:

```bash
POST /v1/deliveries  [{"identifiers": {"com.example.deliveryId": "GR-1"}, "order": {…PO-1…}}]
PATCH /v1/deliveries/com.example.deliveryId=GR-1/actions  {"approve": true}
→ 200   delivery ["Delivered"] / discrepancy ["ZeroDelivery"]; order still ["Committed"]; stock unchanged
```

The same happens when `"actions": {"approve": true}` rides in a create body that has `order` / `orderItems` and no counted lines. Either way the document is spent: its lines can no longer be edited (`409`), it cannot be deleted (the `DELETE` answers `409` `Approved deliveries cannot be removed.`), and a fresh delivery has to be created for the goods. A line left at `0` on an otherwise counted delivery is posted as a `ZeroDelivery` for that line and the order keeps it `Committed`.

The expensive variant is an order with `underdeliveryPolicy: "Cancel"`: an uncounted approval **cancels every unit it expected**. That is the mechanism for closing the remainder of a partly received order on purpose; by accident it cancels the order's open lines.

**Count first. `approve` is final for the document, whatever the counts are.** An integration that already knows the counts sends them in the create body with `sender`, `receiver`, `currency` and `orderItem` lines — see [A Receipt in One Request](working-with/purchasing.md#a-receipt-in-one-request).

Related: [Working with Purchasing → Safe Receiving](working-with/purchasing.md#safe-receiving), [gotcha 52](#52-a-second-open-delivery-on-an-order-row-is-refused).

---

## 54. `tryCancel` on a Partly Received Order Is Refused with `400`

`tryCancel` acts only on an order whose one status is `Committed`. Once anything has been received against it, the order reads `["Committed", "Fulfilled"]` and the action answers `400` and changes nothing:

```bash
# PO-1: 10 ordered, 8 received. status ["Committed", "Fulfilled"]
PATCH /v1/trade-orders/com.example.orderId=PO-1/actions  {"tryCancel": true}
→ 400  "Cannot cancel order: Only a wholly committed order can be cancelled as a whole."
GET /v1/trade-orders/com.example.orderId=PO-1~just(status)
→ ["Committed", "Fulfilled"]     # 2 units still Committed
```

The same `400` answers a `New`, a `Reserved`, a `Fulfilled` and an already cancelled order, so a retry after a lost answer is refused although the first call cancelled: read `status` first. `DELETE /v1/trade-orders/{id}` is a `200` with `deletedCount: 0` on any order; orders are not deletable.

**Close the remainder with `cancelRemainder` instead:** `PATCH /v1/trade-orders/com.example.orderId=PO-1/actions {"cancelRemainder": true}` cancels the committed, not yet fulfilled part of every line. The order then reads `["Cancelled", "Fulfilled"]` — 8 fulfilled, 2 cancelled — with one new trade record, and a further delivery from it is refused with `"The order has no committed items to deliver."` A repeat is a `400` `Cannot cancel remainder: There are no undelivered committed units to cancel.` that posts nothing. One line at a time is `cancelItems` with a `cancelledQuantity` target. The underdelivery policy (`"Cancel"` on the order, then approve a short delivery) still closes the remainder as a side effect of receiving.

Related: [Working with Purchasing → Cancelling, and Closing the Rest of a Partly Received Order](working-with/purchasing.md#cancelling-and-closing-the-rest-of-a-partly-received-order), [Orders → Cancel Order](working-with/orders.md#cancel-order-trycancel), [Orders → Cancel the Remainder](working-with/orders.md#cancel-the-remainder-cancelremainder).

---

## 55. `status=` on a Trade Order Compares the Whole Array, Use `=~` for Still Open

A trade order's `status` is an array, and `=` in a `~where` compares the whole value. So `status=Committed` matches only an order whose single status is `Committed` — and a partly received purchase order, which reads `["Committed", "Fulfilled"]`, is not among them:

```bash
# WRONG for "orders still expecting goods" - misses every partly received order
GET /v1/trade-orders~where(status=Committed)

# RIGHT - =~ is "includes": at least one of the order's statuses is Committed
GET /v1/trade-orders~where(status=~Committed)

# The open purchase orders for one store, with what an integrator needs to see
GET /v1/trade-orders~where(customer/identifiers/com.example.storeId=DOWNTOWN,status=~Committed)~just(identifiers,supplier,requestedArrivalTime,confirmedArrivalTime,expectedArrivalTime,status,deliveryDiscrepancy)
```

Measured on four orders for one supplier and store — `["Committed"]`, `["Committed", "Fulfilled"]`, `["Fulfilled"]`, `["New"]`: `status=Committed` returns the first only; `status=~Committed` returns the first two. Neither form says how much of an order is where; for that read `items~with(statusDetails)`.

A delivery's `status` is also an array. A delivery approved through the API is approved whole and reads one status. In the back office its rows can be approved one by one, and until the last one is approved the delivery reads both statuses, `["Delivered", "New"]`: `~where(status=Delivered)` finds the deliveries that are approved whole, `~where(status=~New)` those with a row still to approve.

Related: [Orders → Status Behavior](working-with/orders.md#status-behavior), [Working with Purchasing → Finding Purchase Orders](working-with/purchasing.md#finding-purchase-orders), [Operators → `~where`](operators-catalog.md#wherepredicates).

---

## 56. A Filter Through an Array Relation Takes the Identifier Directly Under the Relation Name

Filtering through a **single** reference goes through `identifiers/`: `~where(currency/identifiers/currencyCode=SEK)`, `~where(customer/identifiers/com.example.customerId=CUST-001)`. Filtering through an **array** relation — `buyers`, `sellers`, `products` on a price, `sellers` on a trade order, `categories` on a product — does not: the identifier sits directly under the relation name, and the `identifiers/` form is a `200 []` that matches nothing, with no complaint. The rule holds on every collection.

The separator is `/`. A dot does not separate, and a dotted path fails in one of two ways. One that ends in a namespaced identifier (`customer.identifiers.com.example.customerId`), or that has two parts (`currency.currencyCode`, `buyers.key`), answers `400` `Invalid where key 'customer.identifiers.com.example.customerId': field not found`. One of the form `<relation>.identifiers.<name without a dot>` (`currency.identifiers.currencyCode`, `customer.identifiers.key`) answers `200` and matches nothing.

```bash
# RIGHT - array relation: identifier directly under the relation name
GET /v1/prices~where(buyers/com.example.groupId=wholesale-customers)~take(100)
GET /v1/prices~where(products/com.example.sku=PROD-001)~take(100)
GET /v1/prices~where(buyers/key=<database key>)~take(100)

GET /v1/trade-orders~where(sellers/com.example.storeId=STORE-001)~take(50)

# WRONG - 200 [] with nothing matched
GET /v1/prices~where(buyers/identifiers/com.example.groupId=wholesale-customers)~take(100)

# WRONG - 400, field not found
GET /v1/trade-orders~where(customer.identifiers.com.example.customerId=CUST-001)~take(50)
GET /v1/prices~where(currency.currencyCode=SEK)~take(100)

# WRONG - 200 with nothing matched, where the / form matches
GET /v1/prices~where(currency.identifiers.currencyCode=SEK)~take(100)

# Single reference: the identifiers/ segment is the form that works
GET /v1/prices~where(currency/identifiers/currencyCode=SEK)~take(100)     # matches
GET /v1/prices~where(currency/currencyCode=SEK)~take(100)                 # 200 []
```

Measured on `/v1/prices`, `/v1/trade-orders`, `/v1/products` and `/v1/stock-places`: `buyers/…`, `sellers/…`, `products/…` and `categories/…` match with the identifier directly under the name and return `[]` with `identifiers/`; the single references `currency`, `customer` and `owner` match with `identifiers/` and return `[]` without it; a dotted spelling answers `400` or matches nothing, as above. An empty result from a filter through a relation is therefore not proof that nothing matches — check which of the two forms the relation takes before trusting it. On a trade order the filter is on the order-level `sellers` only; there is no line-level seller filter (see [gotcha 60](#60-sellersid-filters-on-a-trade-order-take-the-identifier-directly-and-there-is-no-line-level-seller-filter)).

Related: [Prices → Customer Groups as Buyers](working-with/prices.md#customer-groups-as-buyers-price-lists), [Operators → `~where`](operators-catalog.md#wherepredicates).

---

## 57. `tryFulfill` Moves `physicalQuantity` From the Seller's Place to the Buyer's

`tryFulfill` moves the sold units from the item's source place — the seller's stock root — to the item's destination: the buyer's stock root, else the place of the buyer's main or delivery address, else a stock root made for the buyer on the spot. That holds for every buyer, a person with no address included, so `physicalQuantity` at the seller's place goes down by the fulfilled quantity on every sale. Do not count the units out with a stock adjustment or echo the shelf with a stock entry afterwards: the place already reflects the sale, and an echo writes nothing (see [Stock Entries](stock-entries.md#what-physicalquantity-is-measured-against)). A delivery's `approve` and a return's `fulfill` move the goods the same way.

```bash
GET /v1/stock-places/{key}~with(entries)                    # physicalQuantity 7, availableQuantity 7
PATCH /v1/trade-orders/{id}/actions  {"tryApprove": true}   # 2 sold to a person with no address: 7 / 5
PATCH /v1/trade-orders/{id}/actions  {"tryFulfill": true}
GET /v1/stock-places/{key}~with(entries)                    # physicalQuantity 5, availableQuantity 5
```

Related: [Orders → Fulfill Order](working-with/orders.md#fulfill-order-tryfulfill), [Orders → Where Shipment Orders Come From](working-with/orders.md#where-shipment-orders-come-from), [Stock → Where Shipment Orders Come From](working-with/stock.md#where-shipment-orders-come-from), [Stock → Shipment Timing](working-with/stock.md#shipment-timing).

---

## 58. The Order-Level `deliveryAddresses` Is a Union, Not the Delivery Mode

A trade order's `deliveryAddresses` reads the order's own delivery address together with every address set on a line. The order's own address is the customer's address on file, so an order the till placed as **collect in store** lists an address at order level while its only line reads `[]`. The delivery mode is on the **line**: `deliveryAddresses: []` on an item means it is collected in the item's `seller` store; one address means it ships there.

```bash
# WRONG - the order-level list is a union; an address here does not mean "ship"
GET /v1/trade-orders/com.example.orderId=O-1~just(deliveryAddresses)
# [{"line1": "Example Street 7", ...}]             <- the customer's address on file

# RIGHT - read the line; the members are non-essential, so name them
GET /v1/trade-orders/com.example.orderId=O-1~just(items~just(deliveryAddresses,seller~just(name)))
# [{"deliveryAddresses": [], "seller": {"name": "Shade Stockholm"}}]   <- collected in Shade Stockholm
```

Measured on a collect-in-store and a ship-to-customer order from the same till: both list one address at order level; only the shipped one carries it on the line. Same on an API-created order after a line's `deliveryAddresses` is set: the order-level list then reads two addresses.

Related: [Orders → Orders Placed at the Till](working-with/orders.md#orders-placed-at-the-till-collect-in-store-and-ship-to-customer), [Orders → Order Addresses](working-with/orders.md#order-addresses).

---

## 59. Every Open POS Cart Is a `New` Trade Order Without a Number

Each open cart at a till owns a draft trade order, and it is served like any other: by `/v1/trade-orders`, by `/v1/trade-orders/after/…` and by `~where(status=~New)`. It reads `status ["New"]`, no `suppliersId`, `items []` (or the lines still in the cart), `timestamp` = when the cart was opened, `totalAmount "0"`. A poller that treats every `New` order as "order received" acts on carts. With one till in use, a test system listed two of them beside its numbered orders.

Filter on the order number. Every completed till order has one, and so does an order created through the API, even one still `New`, when its supplier is one of your own agents under the [root organization](../guide/examples/organization.md#the-root-organization). An order whose supplier is outside it reads no `suppliersId`, and the filter drops it with the carts: give such an order a number of your own (`suppliersId.id`) or tell it from a cart by your own identifier.

```bash
# RIGHT
GET /v1/trade-orders~where(identifiers/suppliersId)~take(50)
GET /v1/trade-orders/after/2026-09-23T16:00:00Z~where(identifiers/suppliersId)~take(100)

# The carts themselves
GET /v1/trade-orders~where(!identifiers/suppliersId)~take(50)

# NOT what you want
GET /v1/trade-orders~where(status!=New)~take(50)    # also hides API-created orders that are still New
GET /v1/trade-orders~where(suppliersId)~take(50)    # matches everything - the member is under identifiers/
GET /v1/trade-orders~where(items~count)~take(50)    # a cart with lines in it has items
```

The cart behind such an order is at `/v1/pos-terminals/{id}/cart`, and the order is its `draftOrder`: see [Working with POS Carts](working-with/pos-carts.md).

Related: [Orders → Finding and polling till orders](working-with/orders.md#finding-and-polling-till-orders), [Orders integration → Status Mapping](integration-templates/orders-integration.md#status-mapping-to-external-system).

---

## 60. `sellers/<id>=` Filters on a Trade Order Take the Identifier Directly, and There Is No Line-Level Seller Filter

The store that has to hand over or ship a trade order is on each line's `seller`, and the order-level `sellers` is the set of those. The only filter is the order-level one, and it takes the form [gotcha 56](#56-a-filter-through-an-array-relation-takes-the-identifier-directly-under-the-relation-name) describes for array relations — the identifier directly under `sellers/`:

```bash
# RIGHT
GET /v1/trade-orders~where(sellers/com.example.storeId=STORE-001)~take(50)
GET /v1/trade-orders~where(sellers/key=4b47ad1b1f1fd5cb9d59283b11ee2c7f)~take(50)
POST /v1/trade-orders/find   {"seller": {"identifiers": {"key": "4b47ad1b1f1fd5cb9d59283b11ee2c7f"}}}

# WRONG - 200 [] with nothing matched
GET /v1/trade-orders~where(sellers/identifiers/com.example.storeId=STORE-001)~take(50)
GET /v1/trade-orders~where(items/seller/com.example.storeId=STORE-001)~take(50)      # no line-level form
```

Measured on three till orders for one store: the two `sellers/` forms and the finder return all three; the `identifiers/` form and the `items/seller/` form return `[]`. Where lines went to different stores, filter on `sellers/` and read each line's `seller` from the result.

Related: [Orders → Finding and polling till orders](working-with/orders.md#finding-and-polling-till-orders).

---

## 61. Flat `items/deliveryAddresses…` Filters Match Nothing (or Everything When Negated)

To find trade orders by how their lines are delivered, filter **through** the lines with a nested `~where` or reach one line with `~first`. A flat path through `items/deliveryAddresses` looks like a filter, answers `200`, and matches nothing — or, negated, every order:

```bash
# RIGHT - at least one line shipped to the customer / collected in store
GET /v1/trade-orders~where(items~where(deliveryAddresses~first/line1)~count)~take(50)
GET /v1/trade-orders~where(items~where(!deliveryAddresses~first/line1)~count)~take(50)

# RIGHT for single-line orders - combine with the order-number filter, or ~count=1 matches carts too
GET /v1/trade-orders~where(identifiers/suppliersId,items~first/deliveryAddresses~count=0)~take(50)
GET /v1/trade-orders~where(identifiers/suppliersId,items~first/deliveryAddresses~count=1)~take(50)

# WRONG
GET /v1/trade-orders~where(items/deliveryAddresses~count=0)           # 200 []
GET /v1/trade-orders~where(items/deliveryAddresses/count=0)           # 200 []
GET /v1/trade-orders~where(items/deliveryAddresses~first/line1)       # 200 []
GET /v1/trade-orders~where(!items/deliveryAddresses~first/line1)      # every order, carts included
```

Measured on three till orders (two collected, one shipped): the nested forms split them correctly; every flat form returned `[]` or all of them. For anything but a quick count, project `items~just(deliveryAddresses,seller,statusDetails)` and classify each line in the client.

Related: [Orders → Finding and polling till orders](working-with/orders.md#finding-and-polling-till-orders), [gotcha 56](#56-a-filter-through-an-array-relation-takes-the-identifier-directly-under-the-relation-name), [gotcha 59](#59-every-open-pos-cart-is-a-new-trade-order-without-a-number).

---

## 62. A Product Created Through the API Can Land in No Assortment

A new product node whose body has no `assortmentOwners` array is put into the assortment of the owner of the key's node. A key without a node gives no default, and `"assortmentOwners": []` switches the default off, so either way the product is in no assortment: it is missing from the back-office product list and the till refuses it. This is the likely cause of "I created it through the API and cannot find it". The opposite surprise: `assortmentContexts` alone does **not** switch the default off, so the product lands in the named assortments **and** the default one.

```bash
# Key whose node uses NORTH's assortment
POST /v1/products  [{"identifiers": {…}, "name": "A"}]                                   # lands in NORTH
POST /v1/products  [{…, "assortmentContexts": [{"owner": {SOUTH}, "articleNumber": "S-1"}]}]   # NORTH and SOUTH
POST /v1/products  [{…, "assortmentOwners": []}]                                         # none
POST /v1/products  [{…, "assortmentOwners": [], "assortmentContexts": [{"owner": {SOUTH}, …}]}] # SOUTH only

# Find the products nobody sees
GET /v1/products~where(assortmentOwners~count=0)~just(name)
```

The default applies only when the request creates the node (`POST`, `PUT`). A later `PATCH` adds nothing. Measured with a key on a company: the four bodies above landed as commented.

Related: [Assortments → The default owner on create](working-with/assortments.md#the-default-owner-on-create), [Credentials → API-key credentials](credentials.md#api-key-credentials).

---

## 63. A Product Covered by Its Group Is Listed but Does Not Sell

When a group, family, category or brand is assigned to an owner, the nodes under it at that time get their own entry. A node created or moved under it **later** is only covered: it is listed in the owner's `assortment`, and a context for the owner appears on it, but the owner is not in its `assortmentOwners`, the back-office product list does not show it, and the till refuses it. A product also has to be `Active`, not `hidden` and not `hiddenInPos` to sell.

```bash
# own entry: the owner object; covered or absent: null (200)
GET /v1/products/com.example.sku=P1/assortmentOwners/com.example.companyId=NORTH

# an assortment with a marker per row: "own" is absent on a covered node
GET /v1/companies/{owner}/assortment~just(name,own:assortmentOwners/com.example.companyId=NORTH/name)

# give a covered product its own entry
POST /v1/products/com.example.sku=P1/assortmentOwners  [{"identifiers": {"com.example.companyId": "NORTH"}}]
```

Assign each new product explicitly, also when its group is already in the assortment.

Related: [Assortments → What Makes a Product Show Up and Sell](working-with/assortments.md#what-makes-a-product-show-up-and-sell).

---

## 64. A Write to `assortmentRoots` Changes the Lists, Not What the Till Sells

`POST`, `DELETE` and `PUT` on an agent's `assortmentRoots` are accepted. They change what the API and the back office list, and not what the till accepts. Current behaviour; it may change.

```bash
# WRONG - listed everywhere afterwards, and the till refuses it
POST /v1/companies/{owner}/assortmentRoots  [{"identifiers": {"com.example.sku": "P1"}}]

# WRONG - gone from every list afterwards, and the till still sells it
DELETE /v1/companies/{owner}/assortmentRoots/com.example.sku=P1
PUT /v1/companies/{owner}/assortmentRoots  []

# RIGHT - assign and remove from the product side
POST   /v1/products/com.example.sku=P1/assortmentOwners  [{"identifiers": {"com.example.companyId": "NORTH"}}]
DELETE /v1/products/com.example.sku=P1/assortmentOwners/com.example.companyId=NORTH
```

No read can tell a product added through `assortmentRoots` from an assigned one, and the product-side removals no longer work on it. Repairs: for "listed, refused by the till", `PATCH /v1/products/{id}/assortmentContexts/{owner}` with any field; for "not listed, still sold", `POST` the node to `assortmentRoots` again and then remove it from the product side. Writes on `/assortment` itself answer `500` `Property 'assortment' is readonly.`

Related: [Assortments → Do not write `assortmentRoots`](working-with/assortments.md#do-not-write-assortmentroots), [gotcha 22](#22-clearing-array-properties).

---

## 65. `/stores/{id}/assortment` Is Not the Assortment the Store Uses

`/stores/{id}/assortment` lists the store's **own** entries. A store that uses its company's assortment, which is the usual setup, has none, so the request answers `[]` while the tills of that store sell the company's whole assortment.

```bash
# WRONG for a store that follows another owner - 200 []
GET /v1/stores/com.example.storeId=N1/assortment

# RIGHT - read the owner, then the owner's assortment
GET /v1/stores/com.example.storeId=N1~with(assortmentOwner)
GET /v1/stores/com.example.storeId=N1/assortmentOwner/assortment     # assortmentOwner is an agent
GET /v1/stores/com.example.storeId=N1/assortment                     # assortmentOwner is null: the store uses its own
```

`/stores/{id}/assortmentOwner/assortment` answers `200 null` for a store that uses its own. A store that once had its own assortment and now follows another owner still lists its old entries under `/assortment`; they are out of use. Changing the owner a store follows moves no products.

Related: [Assortments → The assortment a store actually uses](working-with/assortments.md#the-assortment-a-store-actually-uses).

---

<a id="66-assortmentowner-null-means-itself-and-delete-on-it-clears-nothing"></a>
## 66. `assortmentOwner: null` Means "Itself", and `DELETE` on It Does the Same

On a store or company, `null` is a setting: "this agent uses its own assortment". It is not "inherit from the level above", and there is no request that clears a setting on an agent. A `DELETE` on a store that names an owner clears that owner (`deletedCount` `1`): `assortmentOwner` then reads `null`, the store uses its own assortment, and a product created by a key on the store lands there. Only on a store already at `null` does it clear nothing.

```bash
PATCH /v1/stores/com.example.storeId=N2  {"assortmentOwner": null}     # N2 now uses its own, whatever is set above

# WRONG - does not go back to following the company
DELETE /v1/stores/com.example.storeId=N2/assortmentOwner              # 200 {"deletedCount": 1, …}: N2 now uses its own, as with null

# RIGHT - to follow the level above again, name the same owner explicitly
PATCH /v1/stores/com.example.storeId=N2  {"assortmentOwner": {"identifiers": {"com.example.companyId": "NORTH"}}}
```

The exception is the tenant-wide default on `/v1/config/root-trade-relationship`: there `{"assortmentOwner": null}` does clear it. A company without `parent` and a store without `owner` are outside the organization, so the tenant-wide default never reaches them.

Related: [Assortments → Setting the owner](working-with/assortments.md#setting-the-owner).

---

## 67. An Owner That Follows Another Owner Passes On What Is Assigned to It

Resolution stops at the owner it finds: a store set to `SOUTH` uses `SOUTH`'s assortment even when `SOUTH` itself follows `GROUP`. But a product assigned to `SOUTH` is written to the owner `SOUTH` follows, so it lands on `GROUP` and the store never gets it.

```bash
GET /v1/stores/com.example.storeId=S1/assortmentOwner~just(name)        # South
GET /v1/companies/com.example.companyId=SOUTH/assortmentOwner~just(name) # Group   <- the problem

POST /v1/products/com.example.sku=P1/assortmentOwners  [{"identifiers": {"com.example.companyId": "SOUTH"}}]
GET  /v1/products/com.example.sku=P1/assortmentOwners~just(name)        # [Group], not South

# RIGHT - an owner must use its own assortment: set it to itself first
PATCH /v1/companies/com.example.companyId=SOUTH  {"assortmentOwner": {"identifiers": {"com.example.companyId": "SOUTH"}}}
```

The usual way in: a tenant-wide default is set, and a store is pointed at its company without the company being set to itself. Measured with a company under a tenant default: a product assigned to the company read back with the default owner in `assortmentOwners`.

Related: [Assortments → An owner must use its own assortment](working-with/assortments.md#an-owner-must-use-its-own-assortment), [gotcha 37](#37-a-trade-order-can-attach-its-relationship-to-an-agent-you-did-not-name).

---

## 68. A Misspelt Owner Identifier Creates a Nameless Agent

An owner reference is not validated. An identifier that matches nothing, in `assortmentOwner` on a store or company, in `owner` of an assortment context, or in `parent` / `owner` when building the organization, creates an agent without a name and uses it. The write answers `200`.

```bash
PATCH /v1/stores/com.example.storeId=N1  {"assortmentOwner": {"identifiers": {"com.example.companyId": "NORHT"}}}   # 200

GET /v1/stores/com.example.storeId=N1/assortmentOwner
{"@type": "agent", "identifiers": {"key": "…", "com.example.companyId": "NORHT"}}
# "@type": "agent" and no name: a new, empty agent, not the company you meant
```

Read the owner back after the write, or `GET` it first. An identifier key that is not exactly three segments does not get there: the write is refused with `400 failed coercion` ([gotcha 40](#40-a-malformed-identifier-key-fails-the-whole-request)). With a key that cannot create agents, an unknown owner in `assortmentOwners` is a `400` `Found no matching 'agent' using this index.` instead. Current behaviour; it may change.

Related: [Assortments → Naming the owners](working-with/assortments.md#naming-the-owners).

---

## 69. A Context Addressed by a Store's Id Reads One Record and Writes Another

A write that names a store which uses another owner's assortment goes to that owner. A read on the same address does not.

```bash
# N1 uses NORTH's assortment
POST /v1/products/com.example.sku=P1/assortmentContexts
[{"owner": {"identifiers": {"com.example.storeId": "N1"}}, "articleNumber": "A-1"}]
# 200 - the response shows the store as owner and no articleNumber

GET /v1/products/com.example.sku=P1/assortmentContexts/com.example.storeId=N1       # 200 null
GET /v1/products/com.example.sku=P1/assortmentContexts/com.example.companyId=NORTH  # "articleNumber": "A-1"
```

Always address contexts by the id of the owner the store uses, never the store's. `GET /v1/products/{id}/assortmentContexts/{owner}` answers `200 null` for an owner that does not have the product, a removed one included; `articleNumber` and `primarySupplier` are kept and read again when the owner is added back, and `discontinued` starts at `false`. To test membership read `assortmentOwners`, or `GET /v1/companies/{owner}/assortment/{product}`.

Related: [Assortments → Naming the owners](working-with/assortments.md#naming-the-owners), [Testing membership](working-with/assortments.md#testing-membership).

---

## 70. Nothing on `assortmentContexts` Removes, and `PUT …/assortmentOwners` Drops Suppliers Too

A product leaves an assortment through `assortmentOwners` only. Every removal form on `assortmentContexts` answers success and changes nothing.

```bash
# WRONG - all four leave the product in the assortment
DELETE /v1/products/{id}/assortmentContexts/{owner}                # 200 {"deletedCount": 0, "info": "Nothing happened"}
PATCH  /v1/products/{id}/assortmentContexts  {"remove": [ … ]}     # 200, the unchanged list
PUT    /v1/products/{id}/assortmentContexts/{owner}  null          # 204
PUT    /v1/products/{id}/assortmentContexts  [ … ]                 # 200 [null], not even an update

# RIGHT
DELETE /v1/products/{id}/assortmentOwners/{owner}                  # 200 {"deletedCount": 1, "info": "Deleted 1 items"}
PATCH  /v1/products/{id}/assortmentOwners  {"remove": [{"identifiers": {…}}]}
```

`PUT …/assortmentOwners` replaces the whole list, and the list includes suppliers and manufacturers. A `PUT` naming only your own companies takes the product out of the supplier's assortment as well. `assortmentOwners` and `assortmentContexts` in a product `PUT` or `PATCH` body only add, so leaving an owner out of a later write removes nothing either. Other list members of a product follow their own rule: a `gtin` list that is sent replaces the stored one, an `images` list in the product body adds and is replaced only at its own path (`PUT …/images`), and `prices` is the whole list (see [Resource Patterns](resource-patterns.md), the product's member table).

Related: [Assortments → Removing a Product from an Assortment](working-with/assortments.md#removing-a-product-from-an-assortment).

---

## 71. Filters Through `assortmentOwners` and `assortmentContexts` Match Only by Identifier

Both are keyed by the owner. A filter reaches an owner by its identifier directly under the member name, as in [gotcha 56](#56-a-filter-through-an-array-relation-takes-the-identifier-directly-under-the-relation-name). Any other path through them answers `200 []`, and a negation through them answers `400`.

```bash
# RIGHT
GET /v1/products~where(assortmentOwners/com.example.companyId=NORTH)
GET /v1/products~where(assortmentContexts/com.example.companyId=NORTH/articleNumber=N-3)
GET /v1/products~where(assortmentContexts/com.example.companyId=NORTH/discontinued=true)
GET /v1/products~where(assortmentContexts~where(articleNumber=S-3)~count>0)      # any owner

# WRONG - 200 [] with nothing matched
GET /v1/products~where(assortmentOwners/identifiers/com.example.companyId=NORTH)
GET /v1/products~where(assortmentOwners/name=North)
GET /v1/products~where(assortmentContexts/articleNumber=S-900)
GET /v1/products~where(assortmentContexts/discontinued=true)
GET /v1/companies/{owner}/assortment~where(@type=product)      # use ~where(status)

# WRONG - 400 Invalid where key '…': field not found
GET /v1/products~where(!assortmentOwners/com.example.companyId=NORTH)
GET /v1/products~where(!assortmentContexts/com.example.companyId=NORTH/discontinued)
GET /v1/products~where(discontinued)                 # discontinued is on the context, not the product

# WRONG - matches every product that has a context for the owner, a covered one included
GET /v1/products~where(assortmentContexts/com.example.companyId=NORTH/owner)
```

`assortmentOwner` on a store or company is a single reference and takes the other form: `~where(assortmentOwner/identifiers/com.example.companyId=NORTH)`, `~where(assortmentOwner/name=North)` and `~where(!assortmentOwner)` all work.

Related: [Assortments → Forms that match nothing](working-with/assortments.md#forms-that-match-nothing).

---

## 72. Too Narrow a Key Makes an Assortment Read as Empty

Several assortment reads answer `200` with less than is there when the key lacks a scope, and nothing in the response says so.

| Key | Request | What comes back |
|---|---|---|
| `products:read` alone | a product's contexts | contexts without `owner`, `assortmentOwners` `[]` |
| `org:read` alone, or `me` alone, key on a store | `assortmentOwner` | `null`, although the store follows a company |
| `supply-chains:write` alone | `GET /v1/companies/{id}/assortment` | `[]`, although the assortment has nodes |
| `products:write` alone | create with `assortmentOwners: [SOUTH]` | created, in no assortment |
| `products:write` alone | create with `assortmentContexts` | created, and each context is stored with its owner. The answer shows the contexts without `owner` |

So "uses its own assortment" and "owner not visible to this key" look the same, and so do an empty assortment and "no products scope". Reading contexts with their owners needs `products:read` plus `supply-chains:read` or `suppliers:read`; writing them needs `products:write` plus a scope that reaches the owner. Check the key with [`/v1/scopes`](overview.md#checking-what-a-key-can-do-v1scopes) before trusting an empty answer.

Related: [Assortments → Scopes](working-with/assortments.md#scopes), [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200), [gotcha 39](#39-a-null-in-a-response-does-not-prove-the-field-exists).

---

## 73. A `POST` to a Cart's `items` Does Not Necessarily Create the Line It Answers

The answer is the line the units landed on. The same product and package merge into the last line, so the second `POST` answers `201` with the **same key** and a higher `quantity`. A product sold one line per unit comes back as the **last** of several new lines: `quantity: 3` answers one line with `quantity: "1"`, and the cart has three more.

```bash
POST …/cart/items  {"product": {…WIDGET…}, "quantity": 2}   # 201, key f1e3…, quantity "2"
POST …/cart/items  {"product": {…WIDGET…}, "quantity": 1}   # 201, key f1e3… again, quantity "3"
GET  …/cart/items~count                                    # 1
```

Count the cart's lines, not your `POST`s. A line with a note, a manual price or a discount does not take a merge, and a fractional quantity never merges: it starts its own line.

Related: [POS Carts → What a POST answers](working-with/pos-carts.md#what-a-post-answers-the-line-the-units-landed-on).

---

## 74. A Priced Add That Would Merge Is a `409`, Not a Silently Dropped Price

A `POST` with `unitAmountInclVat` whose units would merge into the last line is refused, and nothing changes: `409`, `info.mergedInto` names the line. The line keeps its price.

```bash
# RIGHT - change the line's price
PATCH …/cart/items/{mergedInto}   {"unitAmountInclVat": "149.00"}

# RIGHT - or stop the merge first, then add at the price
PATCH …/cart/items/{mergedInto}   {"manualNotes": "first batch"}
POST  …/cart/items                {"product": {…}, "quantity": 1, "unitAmountInclVat": "149.00"}
```

Related: [POS Carts → What a POST answers](working-with/pos-carts.md#what-a-post-answers-the-line-the-units-landed-on).

---

## 75. An Array Body to a Cart's `items` Answers `200` with an Array; a Single Object Answers `201`

`POST …/cart/items` with `[ {…} ]` answers `200` and an array of the lines the units landed on. The same line as a single object answers `201` and the line. A client that treats only `201` as "added" misses every array write.

Related: [POS Carts → What a POST answers](working-with/pos-carts.md#what-a-post-answers-the-line-the-units-landed-on).

---

## 76. A Parked Cart Is Read-Only, and Every Write to It Is a `409`

`PATCH …/parkedCarts/{key}`, `POST …/parkedCarts/{key}/items`, and `PATCH` and `DELETE` on its lines all answer `409` `The cart is parked; resume it at a terminal before changing it.` with `info.state: "Parked"`. Resume the cart at a terminal with `{"resumeCart": {…}}`, change it there as that terminal's `cart`, and park it again.

Related: [POS Carts → A parked cart is read-only](working-with/pos-carts.md#a-parked-cart-is-read-only).

---

## 77. `parkCart: true` on a Cart That Never Had a Visibility Parks It for That Terminal Only

`true` parks with the cart's current visibility. A cart that never had one is parked without any, and the store's other terminals do not list it under `resumableCarts`. They cannot resume it either (`409`).

A resumed cart has lost its visibility too. A cart parked with `"This store"` and resumed at another terminal reads `visibility: null`; `parkCart: true` then stores no visibility, and the first terminal reads `resumableCarts: []`. Give the visibility again when you park a cart that was resumed.

```bash
# WRONG when another till must pick it up
PATCH …/session/actions   {"parkCart": true}

# RIGHT
PATCH …/session/actions   {"parkCart": "This store"}
```

Related: [POS Carts → Park](working-with/pos-carts.md#park).

---

## 78. The POS `actions` Objects Read Back Empty

A `PATCH` to `…/session/actions` or `…/supervisor/actions` answers `200 {"@type": "POS session actions"}` or `{"@type": "POS supervisor actions"}` and nothing else. A `GET` on them answers the same. The `200` does not say what happened: read `…/session` or `…/cart` afterwards.

Related: [POS Carts → Routes](working-with/pos-carts.md#routes).

---

## 79. A Missing POS Cart Scope Is a `200 null`, Never a `403`

Without `pos.carts:read` a terminal's `session` and `cart` read `null` and its `parkedCarts` `[]`. Without `pos.carts:write` a `PATCH` to `…/session/actions` answers `200 null` and nothing happens, and a `POST` to `…/cart/items` answers `400` `failed indexing`. Without `pos.supervisor:write`, `…/supervisor` reads `null` and its actions answer `200 null`.

So "no cart" and "no scope" look the same on a read. Check the key with [`/v1/scopes`](overview.md#checking-what-a-key-can-do-v1scopes).

Related: [POS Carts → Scopes](working-with/pos-carts.md#scopes), [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## 80. Adding a Cart Line Needs `products:read` Beside `pos.carts:write`

A key with only the two cart scopes cannot resolve the product, and every `POST` answers `400` `Invalid product match. Must match exactly one existing product.` although the product exists.

| To do this | The key also needs |
|---|---|
| add a line | `products:read` |
| attach a customer | `customers:read` |
| give a manual discount | `discounts.manual:read` |
| read `draftOrder` | `orders.sales:read` |

The read twins are enough; none of the write scopes is needed.

Related: [POS Carts → Scopes](working-with/pos-carts.md#scopes).

---

## 81. The Till's Refusal Texts Come in the API User's Language

Where the till words a `409`, `details` and `info.reasons` carry the text in the API user's preferred language. "Cart is empty" arrives as `"Varukorgen är tom"` under a Swedish user. Match on the status and on the keys of `info` (`reasons`, `mergedInto`, `state`, `status`, `lockReason`, `mode`), not on the wording.

Related: [POS Carts → Refusals](working-with/pos-carts.md#refusals).

---

## 82. `lock` Takes Three Reasons, and a Second `lock: true` Overwrites the First

`lock` takes `true` (= `manual`), `"manual"`, `"spot-check"` or `"cancelled"`. The lane sets `age-restriction` and `printer-error` itself; sending either is a `400`. And locking a lane that is already locked `spot-check` with `{"lock": true}` answers `200` and changes the reason to `manual`. Read `session.lockReason` before locking if the reason matters.

`lock` applies to self-checkout terminals only: on a manned terminal it is a `409`.

Related: [POS Carts → Supervisor Control](working-with/pos-carts.md#supervisor-control).

---

## 83. `unlock` and `confirmAgeRestriction` Do Not Resume the Payment the Lock Interrupted

Both answer `200` and clear the lock or the age control. The payment that was under way when the lane locked does not continue: the customer presses Pay again at the lane. Do not wait for a receipt after an `unlock`.

Related: [POS Carts → Age control](working-with/pos-carts.md#age-control).

---

## 84. The API Never Opens or Completes a Sale

No request creates a cart. The first **accepted** line opens it; a refused first line opens nothing, and `PATCH …/cart` on a terminal without a cart is a `200 null` that changes nothing. Payment is the till's: after Pay, `cart` reads `null` and the sale is under `/v1/receipts`.

Related: [POS Carts → Overview](working-with/pos-carts.md#overview), [Receipts](receipts.md).

---

## 85. A Supervisor Lock Freezes the Cart's Contents, Not Its Lifecycle

While a self-checkout lane is locked, adding, changing and removing lines and changing the cart's customer or note answer `409` `The terminal is locked by a supervisor.` But `parkCart`, `resumeCart`, `discardCart` and `resetSession` go through. A lock is therefore not a guarantee that the cart is still there when you unlock.

Related: [POS Carts → What a lock blocks](working-with/pos-carts.md#what-a-lock-blocks).

---

## 86. `false` on a POS Action Is a Silent `200`

`{"parkCart": false}`, `{"discardCart": false}` and any action sent as `null` answer `200` and do nothing. So does an action whose state already holds: `unlock` on an unlocked lane, `confirmAgeRestriction` with nothing pending. Only a string outside the allowed values is a `400`. A `200` from an action is not evidence that anything changed.

The same holds for every boolean action, not only on the POS: `false` and `null` written to an order's `tryApprove` answer `200` and run nothing. No body at all is different: a `PUT`, `PATCH` or `POST` without a body is a `400` `no request body`. See [Methods and Actions → What Does Not Run a Boolean Action](methods-and-actions.md#what-does-not-run-a-boolean-action).

Related: [POS Carts → Routes](working-with/pos-carts.md#routes).

---

## 87. A Product with No VAT Class Cannot Be Sold

A product's VAT comes from its **VAT class** — its own `vatClass`, else the nearest ancestor group's — and the VAT rule for that class in the selling store's VAT area. A product with no class, own or inherited, is created with a `200` like any other, reads `"vatClass": null` and `"vatRates": []`, and sits in an order with `vatPercentage: "0"`. It fails at the point of sale:

```bash
PATCH /v1/trade-orders/com.example.orderId=O-1/actions
{"tryApprove": true}
→ 400  Could not approve order. No VAT rate applies to <product name>; the line cannot be posted until a VAT rule covers it.

POST /v1/receipts
[{..., "items": [{"product": {"identifiers": {"com.example.sku": "NOCLASS-1"}}, "quantity": "1", "unitAmount": "100"}], ...}]
→ 400  No VAT rate applies to <product name>; the line cannot be posted until a VAT rule covers it.
```

`tryFulfill` answers the same text after `Could not fulfill order.`. The same refusal meets a product whose class has no rule in the seller's area — a class of your own before you gave it a rule, or a tenant that has not installed a VAT area yet.

**The fix is a class on the group, once:** `PATCH /v1/product-groups/{id}` with `{"vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}}`, and every product under it inherits. That mends the receipt and every order created from then on; an order that already holds the line keeps its VAT when it is sent again, so create a new order under a new identifier. Installing the Swedish area with its rules is `POST /v1/vat-areas` with `[{"identifiers": {"com.heads.cid": "vat-area-se"}}]`. To find the products at risk before the till does:

```bash
GET /v1/products~where(vatClass=null)~just(identifiers,name)
```

Two things make this one easy to miss. `vatClass` is **not in the default read** of a product or group — ask with `~with(vatClass)`, and it then reads the class in effect, inherited or own. And a product that *looks* classed because its group is, loses the class when it is moved to an unclassed group.

Related: [Working with VAT → Assigning VAT to Products](working-with/vat.md#assigning-vat-to-products), [Working with VAT → VAT Areas and the Reference Pack](working-with/vat.md#vat-areas-and-the-reference-pack), [gotcha 10](#10-products-belong-to-groups-via-parentgroup).

---

## 88. `GET /v1/context/<name>` Is a `404` for a Key-Value Store

A namespaced name directly under `/v1/context` is a config panel's name and nothing else. A key-value store of that name lives under `/v1/context/kv/<store>`, so `GET /v1/context/com.example.state` answers `404` with `No config panel is named com.example.state` even when the store exists and the token holds `com.example.state:write`:

```bash
GET /v1/context/com.example.state               → 404  No config panel is named com.example.state
GET /v1/context/kv/com.example.state            → 200  {}        # this route does not list the keys: /v1/key-value-stores/<name>/keys does
GET /v1/context/kv/com.example.state/cursor     → 200  the value, or null when the key was never written
GET /v1/context/kv                              → 200  the stores this token reaches, by name
```

Related: [Working with the Configuration Store → Key-Value Stores](working-with/configuration-store.md#key-value-stores), [Configuration → Key-Value Stores](../guide/examples/configuration.md#key-value-stores).

---

## 89. A `read:api` Key Does Not Reach `/v1/context`, and `admin:read` Reads It Masked

`read:api` expands to the read twins of the resource families and nothing under `/v1/context`: every route there is a `404` to such a key. `admin:read` reaches every panel and store, with every `secret` member masked as `********`. Only the panel's own `<name>:read` / `<name>:write` and `admin` read a secret in clear. The consequence for a sync webhook: one whose client reaches its panel only through `admin:read` stops with a configuration error naming the scopes that read in clear, instead of sending `********` as a credential. Give the webhook's client the panel's own scope.

Related: [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes), [Sync Webhooks → Configuration for a webhook](sync-webhooks.md#configuration-for-a-webhook-config-panels).

---

## 90. `secrets` and `variables` on a Sync Webhook Are a Silent `200`

A sync webhook has no `secrets` or `variables` members. A write naming them answers `200` and stores nothing — the protocol writes a typed node member by member and drops what the type does not declare — and `~with(secrets,variables)` reads `null`; the sub-resources `/secrets` and `/variables` are `404`. The values belong in a config panel the webhook's client reads in clear, referenced as `<panel>/<member>` from `auth` and `sign`, and as `{<panel>/<member>}` from URL templates and body selectors.

Related: [Sync Webhooks → Configuration for a webhook](sync-webhooks.md#configuration-for-a-webhook-config-panels), [gotcha 46](#46-deprecated-does-not-tell-you-whether-a-member-still-works) (the same silent `200` on any undeclared member).

---

## 91. A Client-Credentials Token Never Carries a Scope Its Client Does Not Hold

The token endpoint narrows the request to the scopes the client holds. The response's `scope` says what was granted; a request naming only scopes the client lacks is still a `200` with an access token, and that token — `"scope": ""` — is `401` on every route, `/v1/me` included. A request without `scope` gets every scope the client holds. A name outside the catalogue (`kv`, a typo) is `400 invalid_scope`, with `error_details` naming it:

```bash
POST /oauth2/v1/token   grant_type=client_credentials&scope=me%20products:write     # client holds me products:read
→ 200  {"access_token": "…", "scope": "me"}
POST /oauth2/v1/token   grant_type=client_credentials&scope=products:write
→ 200  {"access_token": "…", "scope": ""}        # usable nowhere
POST /oauth2/v1/token   grant_type=client_credentials&scope=me%20kv
→ 400  {"error": "invalid_scope", "error_details": "Check the `kv` scope(s)"}
```

Read `scope` in the token response before using the token. A scope cut from the client is cut from the tokens it has issued, at their next request, and from its next token. A client that itself holds a name outside the catalogue gets `400 invalid_scope` for a request with no `scope`. `/authorize` drops a scope the client lacks in the same way, without an error: the `scope` of the token answer after the exchange says what was granted.

Related: [Credentials → OAuth2 clients](credentials.md#oauth2-clients), [Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes).

---

## 92. A Cancellation That Would Refund a Till, Integration or Wallet Payment Is a `400`

`tryCancel`, `cancelRemainder`, `cancelItems` and `fulfillReturn` refund the money paid towards the released units themselves, by recording a Credit on each of their payments. When that money has to be refunded where the payment was taken, the action is refused and nothing is cancelled:

```
400  The cancellation would refund a payment taken in a till (<method>); do it in the POS, where the refund is documented.
400  The cancellation would refund a payment processed by a payment integration (<method>); do it in the POS, where the refund goes through the integration.
400  The cancellation would refund a wallet payment (<method>); refund it onto the wallet first, with createWalletPayment and action Credit.
```

(`return` replaces `cancellation` for `fulfillReturn`.) The gate looks only at the payments behind the released units: cancelling unpaid units credits nothing and is not refused, and a payment recorded from outside is credited whatever its method's flags say. Cancel such an order in the POS, or credit the wallet first with `createWalletPayment` and action `Credit` and then cancel. `cancelReturn` is not gated.

Related: [Orders → Cancel Order](working-with/orders.md#cancel-order-trycancel), [Orders → Cancel Items](working-with/orders.md#cancel-items-cancelitems).

---

## 93. `createPayment` Without `amount` Pays What Is Owed, Not the Line's Amount

`amount` defaults to what is still owed on the listed items, or on the whole order — after earlier payments, credits and cancellations. A second bare call finds nothing owed and is refused; so is an amount beyond what is owed, since the surplus could be settled against nothing:

```bash
PATCH /v1/trade-orders/{id}/actions  {"createPayment": {"method": {…}, "transactionId": "T-1"}}   → 200   pays the open balance
PATCH /v1/trade-orders/{id}/actions  {"createPayment": {"method": {…}, "transactionId": "T-2"}}   → 400   Nothing to pay: nothing is owed on the listed items.
PATCH /v1/trade-orders/{id}/actions  {"createPayment": {"method": {…}, "amount": "999", …}}      → 400   Amount exceeds the unpaid amount (125).
```

These are the answers on an approved order. On an order that is still `New` the two bare calls answer `200`, each leaving a payment order that is not settled against the order, and the third is still `400`: read `payments` back.

A repeat with the same `transactionId` under the same method is a silent no-op, so a retry is safe. A refund that is not tied to a cancelled or returned unit is `reversePayment`, not a negative `createPayment`.

Related: [Orders → Create Payment](working-with/orders.md#create-payment), [Orders → Reverse a Payment](working-with/orders.md#reverse-a-payment-reversepayment).

---

## 94. A Stock Entry After an Approved Delivery Writes Nothing

Approval of a delivery moves the received units into the receiver's stock **and** onto the receiver's place, and `tryFulfill` moves sold units off the seller's place. A stock entry or a stocktake that then reports the shelf as it is finds the place already at that figure, and books nothing: the submission answers with `items: []`. Do not re-enter received goods to "make the count match" — it already does. A stock entry is for what the ledger does not know about: shrinkage, found goods, a recount that differs.

Related: [Stock Entries → What `physicalQuantity` is measured against](stock-entries.md#what-physicalquantity-is-measured-against), [gotcha 57](#57-tryfulfill-moves-physicalquantity-from-the-sellers-place-to-the-buyers), [Working with Purchasing → Safe Receiving](working-with/purchasing.md#safe-receiving).

---

## 95. A Settled Stock Count Line Reads `counted: true`

A line nobody counted can be settled to zero, and such a line reads `counted: true` with `countedQuantity "0"` — the same as a line someone looked at and found empty. What settles a line depends on whether it expects stock:

| Action | An uncounted line that expects nothing | An uncounted line that expects stock |
|---|---|---|
| `approve` alone | is settled to zero | refuses the approval |
| `zeroUncountedItems` | is settled to zero | is settled to zero: a write-off |
| `excludeUncountedItems` | is settled to zero, not excluded | is excluded, and its stock stays |

Approval alone never writes stock off. On a count with one uncounted line that expects stock, `approve` answers `409` `Stock count has 1 uncounted item(s); zero or exclude them before approving.`, and the count stays `Completed` until one of the two settle actions has run.

Two read-only members tell the zeros apart: `settled` (the zero was posted by settlement rather than counted by someone) and `excluded` (the line was excluded from the count, so approval left its stock untouched). A settled line with `expectedQuantity` 0 was never looked at and changed nothing; a settled line with a non-zero `expectedQuantity` is a write-off whose stock was adjusted to zero. Filter before trusting a zero:

```bash
GET /v1/stock-counts/{key}/items~where(counted=true,!excluded)~either(!settled,expectedQuantity!=0)
```

Related: [A Stock Count from Queue to Approval → Settle the Lines Nobody Counted](../guide/examples/stock-counts.md#step-9-settle-the-lines-nobody-counted), [Stock and Inventory Guide → Approving a Stock Count](../guide/examples/stock-inventory-guide.md#44-approving-a-stock-count).

---

## 96. `checkoutId` Is Left Out of Imported Receipts and of Receipts From Before the Member Existed

Every document of one POS finalize shares a `checkoutId`, and a receipt's `checkoutSiblings` lists the other receipts of that checkout. Two kinds of receipt have none: a receipt imported with `POST /v1/receipts` (the import stores no `checkoutId`, and `PATCH`/`PUT` cannot set one — the member is read-only) and a receipt created before the member existed. On both, the `checkoutId` key is left out of the default body — a path read (`…/checkoutId`) or a projection (`~just(identifiers,checkoutId)`) answers `null` — `checkoutSiblings` is `[]`, and `…/checkoutSiblings~where(type=Return)~first/payments` is `200 null`. Treat the key as optional, not only nullable, in a feed that mixes till receipts with imported history, and do not read an empty `checkoutSiblings` as "a lone sale" — it is also what every imported receipt answers.

Related: [Receipts → Receipts of One Checkout](receipts.md#receipts-of-one-checkout-checkoutid-and-checkoutsiblings).

---

## 97. `~just` and `fields=` on `identifiers` Leave the External Ids Out Unless Named

On an open object — a config panel's values, a key-value document, an `identifiers` node — a projection answers only what it names: an unnamed key is left out. A named key that holds no value reads `null` on a key-value document and is left out of an `identifiers` node: `GET /v1/products/{key}/identifiers~just(key,com.example.other)` answers the key alone on a product without a `com.example.other`. So `GET /v1/products/{key}/identifiers~just(key)` answers the key alone, with no `com.example.sku`; name the external id to get it (`~just(key,com.example.sku)`), or read the node without a projection. On a typed element a projection answers the named members.

Related: [Operators → `~just`](operators-catalog.md), [Resource Patterns → Dynamic Properties](resource-patterns.md#dynamic-properties).

---

<a id="98-a-malformed-identifier-key-fails-the-whole-request"></a>
## 98. A Malformed Identifier Key Fails the Whole Request (retired)

Retired. The number is kept so that the gotchas after it keep theirs. See [gotcha 40](#40-a-malformed-identifier-key-fails-the-whole-request).

---

## 99. A `file` Is Reachable Only Through Its Holder

A file (a datasheet, a certificate, a contract) has no collection of its own. It is reached as `files` on a product node or `attachments` on an agent, and it is created there. Removing a file from its last holder deletes it, whatever identifiers it has, an external identifier of its own included: a later write that names that identifier makes a new file, with a new key and without the name and the content of the first. A deleted file's `contentUrl` stops serving: a `GET` of it answers `500`, as does any `/files/{key}` that names no file. An image is not deleted the same way: `…/images/remove` and `DELETE …/images/{id}` only unlink it, the image and its identifier stay, and a later add with the same identifier links the same image again. Receipts, exports and shipping labels are never reachable as files.

Related: [Working with Products → Files](working-with/products.md#files), [Working with Products → Images](working-with/products.md#images).

---

## 100. Writes Through the API Leave No Activity History

The back office's activity history shows changes made on a page before it is saved. A write through the API, a sync webhook or the till leaves no history event: a record changed by an integration shows no entry for the change. Keep your own log of what you wrote and when; the API does not keep one for you.

Related: [Platform Takeaways](platform-takeaways.md).

---

<a id="101-without-mediawrite-an-image-or-file-write-under-a-product-is-a-silent-200"></a>
## 101. Without `media:write`, an Image or File Write Under a Product Is Not Refused and Stores Nothing

`POST /v1/products/{key}/images`, `POST /v1/products/{key}/files` and `POST /v1/agents/{key}/attachments` need `media:write` beside the product's or agent's own write scope. Without it the write is not refused and stores nothing: one object answers `204` with no body, a list answers `200` `[[]]` — the same shape as [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200). Read the sub-collection back after the write. An inline image or file is at most 20 MiB; a proxy in front of a hosted tenant may cap the request body lower, so keep each one well under and send fewer per request.

Related: [Working with Products → Images](working-with/products.md#images), [Working with Products → Files](working-with/products.md#files).

---

## 102. An EPI Configuration Id Ending in `-` Takes No Path Operator

`-~` is a string member in the path grammar, so `GET /v1/context/ab1-~just(configuration)` reads the id as `ab1-~just` and answers `404`. An id that the server issues for a new EPI configuration never ends in `-`; the id of an older configuration can. Read such a configuration without an operator after the id and pick the member client-side:

```bash
GET /v1/context/ab1-~just(configuration)   → 404   # the id is read as "ab1-~just"
GET /v1/context/ab1-                        → 200   # the whole element; take configuration from it
```

Related: [Working with the Configuration Store](working-with/configuration-store.md), [Payment EPI reference § 8](../guide/examples/payment-epi/reference.md#8-calls-from-your-integration-to-commerceos).

---

## 103. An Existing Object Named in a List That Takes No New Elements Is Refused

An order's `sellers`, `buyers`, `shipments` and `payments`, a delivery's `items` and other lists of this kind hold objects that live in a collection of their own. An element the list holds can be written through it; an object that exists elsewhere cannot be put there by naming it. The request answers `400` `failed indexing`, and nothing of it is written, the members beside the refused element included.

The request that meets this is an order sent again: an integration that writes `sellers` from its own store id on every send gets the `400` for the whole order on the day the store differs.

```bash
PUT /v1/trade-orders/com.example.orderId=ORDER-1
{ …the order as it was created…, "sellers": [{"identifiers": {"com.example.storeId": "STORE-OTHER"}}] }
→ 400  The used identifiers name an existing 'agent' that is not in 'trade order agents', and it cannot be added there.
```

`usedIndex` in the answer holds the identifiers as sent and the `key` of the object named. Leave `sellers` and `buyers` out of an order that is sent again, or send them as the order holds them.

Related: [Resource Patterns → An Existing Object Named in a List That Takes No New Elements](resource-patterns.md#an-existing-object-named-in-a-list-that-takes-no-new-elements), [gotcha 49](#49-identifiers-that-name-two-different-objects-are-refused).

---

## 104. A `DELETE` at a Boolean Action or a Finder Answers `Deleted 1 items` and Runs Nothing

A finder and a boolean action are called by a write with a body. A `DELETE` at their address calls nothing and removes nothing, and the answer says otherwise:

```bash
DELETE /v1/agents/find
→ 200  {"deletedCount": 1, "info": "Deleted 1 items"}

DELETE /v1/trade-orders/com.example.orderId=PO-1/actions/tryCancel
→ 200  {"deletedCount": 1, "info": "Deleted 1 items"}

GET /v1/trade-orders/com.example.orderId=PO-1~just(status)
→ 200  {"@type": "trade order", "status": ["New"]}        # not cancelled
```

A client that maps "cancel" to `DELETE` reads a success and has cancelled nothing. Run an action with `PUT`, `PATCH` or `POST` and a body of `true` or the action's parameters, and send no `DELETE` to the address of an action.

Related: [Methods and Actions → What Does Not Run a Boolean Action](methods-and-actions.md#what-does-not-run-a-boolean-action), [API Overview → What a `DELETE` Reports](overview.md#what-a-delete-reports).

---

## 105. What a `DELETE` Does Differs by Resource, and `deletedCount` Does Not Say Which

`DELETE` answers `200` for nearly every address. `{"deletedCount": 0, "info": "Nothing happened"}` and an answer without a body both mean that nothing was removed. `{"deletedCount": 1, "info": "Deleted 1 items"}` says only that the resource took the `DELETE`; what it did, if anything, is the resource's own:

| `DELETE` of | Answer | Afterwards |
|---|---|---|
| a calendar, a calendar rule, a replenishment rule, an order rule, a delivery that is `New` | `deletedCount` 1 | Removed |
| a trade restriction, an exchange rate, a discount phase that nothing names, a user role, a role assignment, a device role, a payment terminal | `deletedCount` 1 | Removed. A user role goes with every assignment of it |
| a stock place | `deletedCount` 1, `409`, or `200` without a body | Removed when it belongs to an organization and is not in use. `409` and unchanged while it is in use (stock, places below it, an unfinished count or a draft adjustment that names it), and when it belongs to no organization. Under `geo:write` alone, no body and unchanged at `/v1/stock-places`, and removed at `/v1/places` ([Deleting a Stock Place](working-with/stock.md#deleting-a-stock-place)) |
| a GS1 series, a barcode scanner, an Epson ePOS printer | `deletedCount` 1 | Removed, also while in use. The products keep the GTINs the series issued, and a device or a till that named the scanner or the printer reads `null` there |
| a stock | `deletedCount` 1 | Removed, also when it is the store's transport stock or its default stock and holds goods. The store's `transportStock` then reads `null` |
| `transportStock` of a store, `transportPlace` of a stock | `deletedCount` 1 | The member reads `null`. The stock and the place it named stay |
| a product family, a product group, a product category | `deletedCount` 1 | Kept and unchanged. The same for a family that has variants and a group that has a family in it |
| a price | `deletedCount` 1 | Ended, or removed when it had not started or is bound to a period. The answer is the same for a price that had ended already |
| a supplier instruction | `deletedCount` 1 | Kept, with `"active": false` |
| a denomination | `deletedCount` 1 | Kept and listed. `actions.remove` removes it |
| a user | `deletedCount` 1 | Deactivated |
| a discount rule | `deletedCount` 1 | Kept, with `"status": "Inactive"`. `actions.remove` removes it ([Removing a Rule](../guide/examples/discount-rules.md#removing-a-rule)) |
| a `/v1/config` document | `deletedCount` 1 | Unchanged: the document reads as before ([gotcha 117](#117-delete-and-put-null-on-a-v1config-document-change-nothing-and-the-first-write-is-a-put)) |
| a count queue entry that is on a count | `deletedCount` 1 | Kept, reads `["Counted"]`, and its line stays on the count |
| a product, a person, a supply route, a time zone, a relation in `imageRelations` | `deletedCount` 0 | Unchanged |
| a store, a company, a brand, a campaign, a trade order, a supply relation of a product | `deletedCount` 0 | Unchanged |
| a stock adjustment, posted or draft, a stock adjustment reason, a stock count that is `New`, `Cancelled` or `Approved`, a stock count record | `deletedCount` 0 | Unchanged |
| a device, a POS terminal, a device permission | `deletedCount` 0 | Unchanged |
| any record under a read scope alone, or one that is not there | `deletedCount` 0, or no body | Unchanged |
| an order proposal, a fire permit | `400` | Unchanged |
| a delivery that is approved, a delivery that receives a sent delivery | `409` | Unchanged |
| a trade relationship whose supplier is not a manufacturer | `409` | Unchanged |
| a count queue entry that reads `["Counted"]` or `["Removed"]` | `409` | Unchanged |

The table is not complete: a resource's own page says what its `DELETE` does and which records it refuses with `409`. After a `DELETE` that matters, read the record: `200` `null` says it is gone.

Related: [API Overview → What a `DELETE` Reports](overview.md#what-a-delete-reports), [Calendars and Supply Routes → Pitfalls](working-with/calendars-and-supply-routes.md#pitfalls), [Working with Purchasing → Supplier Instructions](working-with/purchasing.md#supplier-instructions), [Replenishment → What Is Not Written](working-with/replenishment.md#what-is-not-written), [A Stock Count from Queue to Approval → The queue entry](../guide/examples/stock-counts.md#4b-the-queue-entry).

---

## 106. The Status of a Call at an Action's Address Is Not the Outcome

An action that ran and an action that decided to do nothing both answer `200`. The body does not tell either: at the action's own address it is `null` (some actions answer `204` without a body there), and in the actions object it is the empty actions object.

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-2/actions
{"createPayment": {"method": {…}, "transactionId": "T-1", "timestamp": "<time>", "amount": "9999", "currency": {…}}}
→ 200  {"@type": "trade order actions"}
```

The same holds where the answer has a body of its own. `placeOrders` on order proposals answers `200` with `"orders": [], "ordered": 0` when nothing was ordered, and an action that sends an e-mail answers `200` or `204` when the message is queued ([gotcha 124](#124-a-200-from-an-action-that-sends-an-e-mail-means-queued-and-admin-does-not-read-the-message-log)). Read the element after the call (an order's `status`, a proposal's `status`, the counters of the answer), or run the action in the body of the element, `PATCH <element> {"actions": {…}}`, which answers the element.

Related: [Methods and Actions → What an Action Answers](methods-and-actions.md#what-an-action-answers), [Replenishment → Placing the Orders](working-with/replenishment.md#placing-the-orders), [gotcha 86](#86-false-on-a-pos-action-is-a-silent-200).

---

## 107. A Create-Only Write That Is Skipped Answers `200`, as One That Wrote

An element sent with `"@if": "!$this"` is written when the object is not there and skipped when it is. Both answer `200`, and the skipped one answers the object as it stands. The status does not tell "created" from "was there". Compare the answer with what was sent: a skipped write answers the values the object had before the request.

Related: [Writes That Are Safe to Send Twice → Step 3](../guide/idempotent-writes.md#step-3--create-only-if-this).

---

## 108. A `POST` That Answers `201` `null` or `200` `[null]` Made Nothing

Some collections are filled by the platform and take no new element: `/v1/cash-register-reports`, `/v1/x-reports`, `/v1/cash-float-slips`, `/v1/pos-audit-events`, `/v1/wallet-liability-records`, `/v1/dangerous-good-limit-overrides`. A `POST` there makes nothing, and it is refused only for some bodies that name an identifier:

```bash
POST /v1/cash-register-reports    {}                                             → 201  null
POST /v1/cash-register-reports    [{}]                                           → 200  [null]
POST /v1/wallet-liability-records [{}]                                           → 200  [null]
POST /v1/pos-audit-events         [{"identifiers": {"com.example.eventId": "E1"}}]   → 200  [null]
POST /v1/x-reports                [{"identifiers": {"com.example.reportId": "X1"}}]  → 400  Found no matching 'x report' using this index. Check identifiers.
```

A `null` where the answer should hold an object means that nothing was made, whatever the status. Two more requests answer that way: a `POST /v1/manual-costs` without identifiers (`201` `null`, and no cost is listed), and an element whose identifier value is the text `"null"`, which names nothing: `PUT /v1/labels` with `[{"identifiers": {"com.example.labelId": "null"}, "title": "…"}]` answers `200` `[null]` and creates no label. Check each element of a list answer for `null` before counting it as written.

Related: [Cash](cash.md), [The Audit File of a Till](../guide/examples/pos-audit-reports.md), [Writes That Are Safe to Send Twice → What can go wrong](../guide/idempotent-writes.md#what-can-go-wrong).

---

## 109. A Reference by an Identifier That Names Nothing Creates a Bare Object

A reference by an external identifier is also a create: when no object carries the identifier, one is made with the identifier and nothing else, and the request answers as if the reference had been found. A typo in a code makes a record.

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-1
{"paymentTerm": {"identifiers": {"com.example.termId": "NET-3O"}}}          # NET-3O, not NET-30
→ 200

GET /v1/payment-terms/com.example.termId=NET-3O
→ 200  {"@type": "payment term", "identifiers": {"key": "…", "com.example.termId": "NET-3O"}, "status": "Active"}
```

| Reference | What a mistyped identifier makes |
|---|---|
| `product` of an order line | a product named `Unnamed product` |
| `paymentTerm` of an order | a payment term with no name, `Active` |
| `changeReason` of a price | a price change reason with no name, `active` `false` |
| a product group in a reason's `applicableProductGroups` | a product group |
| `PUT /v1/products/{id}/categories/<identifier>` with `{"name": "Two"}` | a category named `Unnamed product category`: the body is the assignment's, not the category's |
| `owner` of an assortment | an agent with no name ([gotcha 68](#68-a-misspelt-owner-identifier-creates-a-nameless-agent)) |

Read back what the request names, or name the object by `key`: a `key` that names nothing is refused with `400` `Found no matching '<type>' using this index. Check identifiers.` and nothing of the request is written. Load reference data (terms, reasons, groups) before the records that name it.

Related: [Writes That Are Safe to Send Twice](../guide/idempotent-writes.md), [Orders → Adding, Replacing and Removing Lines](working-with/orders.md#adding-replacing-and-removing-lines), [Pricing examples](../guide/examples/pricing.md).

---

## 110. A Missing Scope Can Answer `400` About an Identifier, Not `403`

A key that cannot see an object cannot find it, and the refusal then reads as a wrong identifier. Check the key's scopes before the identifiers when one of these arrives for an object that exists:

| Request | Key | Answer |
|---|---|---|
| `POST` of a new record to a collection | the read scope and not the write scope (`supply-chains:read`, `stock:read`, `retail:read`) | `400` `Found no matching '<type>' using this index. Check identifiers.` |
| `POST /v1/deliveries` from an order, and `addItemsFromOrder` | `deliveries:write` and no order scope | `400` `Invalid trade order match. Must match exactly one existing trade order.` |
| a cash transfer that names a till or a store | `retail:write` and no scope that reads the till | `400` `Invalid sourcePosTerminal — must match exactly one existing POS terminal.` |
| a line added to a POS cart | the cart scopes and not `products:read` | `400` `Invalid product match. Must match exactly one existing product.` ([gotcha 80](#80-adding-a-cart-line-needs-productsread-beside-poscartswrite)) |

Under the same read scope a `PATCH` of a record that exists is not refused at all: it answers `200` and stores nothing ([gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200)).

Related: [Supplier Compliance → Scopes](working-with/supplier-compliance.md#scopes), [Working with Purchasing → The Scope Set for a Receiving Integration](working-with/purchasing.md#the-scope-set-for-a-receiving-integration), [Cash → Pitfalls](cash.md#pitfalls).

---

## 111. A Reference Outside the Key's Scopes Is Dropped With a `200`, and a List Is Stored Empty

A member that points into another area takes that area's scope beside the scope of the record. Without it the write is not refused. It answers `200` with the record, the reference is not stored, and a read under the same key shows `null` or `[]` either way, so the key that wrote cannot see what it lost.

| Written | Under | Needs beside it | What is stored |
|---|---|---|---|
| a supply route's calendars, `sender`, `receiver`, `carrier` | `logistics:write` | `calendars:write` and a scope that reaches the agents | nothing |
| an agent's `timeZone` | a scope that reaches the agent | `geo:write` | nothing |
| an order's payment term, delivery term, contact persons, carrier | `orders.sales:write` | `supply-chains:read` | nothing |
| a trade relationship's `defaultCurrency` | `supply-chains:write` | `geo:read` | nothing |
| a return's `carrier` | `returns:write` | `suppliers:read` | nothing |
| a product group's `receiptReturnDefaultReason` | `products:write` | `retail:read` | nothing |
| a payment method on a POS profile | `pos:write` | `retail:read` | nothing |
| `applicableProductGroups` of a discount reason or a return reason | the discount scopes, `retail:write` | `products:read` | **the reason with no groups**: it then applies to every product |
| `salesPrices` of a period, season or campaign | `periods:write` | `prices:write` | no price |

The list case is the costly one: a reason that was limited to two product groups is written by a narrower key and comes back limited to none. After the first write of each such member under a new key, read it back with a key that reaches both sides.

Related: [Credentials → Every write scope has a read twin](credentials.md#every-write-scope-has-a-read-twin) (the table of members that point into another area), [Calendars and Supply Routes → Pitfalls](working-with/calendars-and-supply-routes.md#pitfalls), [Run a Campaign → Before You Start](../guide/examples/campaigns.md#before-you-start), [gotcha 101](#101-without-mediawrite-an-image-or-file-write-under-a-product-is-a-silent-200).

---

## 112. An Order's Own Body Adds No Line, and a Line's `quantity` and `product` Are Not Written

Three writes to an order answer `200` and change nothing.

```bash
# A new line in the order's own body
PATCH /v1/trade-orders/com.example.orderId=PO-1
{"items": [{"identifiers": {"com.example.itemId": "PO-1-2"}, "product": {…}, "quantity": "5", "unitAmountExclVat": "120"}]}
→ 200

GET /v1/trade-orders/com.example.orderId=PO-1/items~just(identifiers,quantity)
→ 200  [{"@type": "trade order item", "identifiers": {…, "com.example.itemId": "PO-1-1"}, "quantity": "10"}]      # one line, as before

# Another quantity and another product on a line the order has
PATCH /v1/trade-order-items/com.example.itemId=PO-1-1
{"quantity": "99", "product": {"identifiers": {"com.example.sku": "GADGET"}}}
→ 200

GET /v1/trade-order-items/com.example.itemId=PO-1-1~just(quantity,product)
→ 200  {"@type": "trade order item", "quantity": "10", "product": {…, "name": "Widget"}}
```

The third is a price written on a line that is `Committed`: `200`, and the line is unchanged. Add a line with `POST /v1/trade-orders/{id}/items`. To change a quantity or a product, remove the line while it is `New` and add another. An order that is sent again whole with one more line gains nothing either: an integration that replays its order document must post the new lines to `/items`.

Related: [Orders → Adding, Replacing and Removing Lines](working-with/orders.md#adding-replacing-and-removing-lines), [Order examples](../guide/examples/orders.md).

---

## 113. A Long Write Can Answer `500` `Unexpected error: -2` With Nothing Written

A single write that runs for a long time, an order of very many lines for one, can answer `500` with `"details": "Unexpected error: -2"` when other writes are committed while it runs. Nothing of the request is written. It is not a fault in the body: send the same request again. Send very large orders in parts, the order first and its lines in batches to `/items`, and give every element an identifier of your own so that a part sent twice writes once.

Related: [Writes That Are Safe to Send Twice](../guide/idempotent-writes.md), [Orders → Adding, Replacing and Removing Lines](working-with/orders.md#adding-replacing-and-removing-lines).

---

## 114. A `PATCH` of a Trade Relationship Does Not Move It in `/after/`

`/v1/trade-relationships/after/<time>` lists a relationship when it is made. A later `PATCH` of its members answers `200`, is stored, and does not bring the relationship back into the list:

```bash
PATCH /v1/trade-relationships/{key}
{"customerId": "CUST-77", "supplierStatus": "Inactive"}
→ 200

GET /v1/trade-relationships/{key}~just(customerId,supplierStatus)
→ 200  {"@type": "trade relationship", "customerId": "CUST-77", "supplierStatus": "Inactive"}

GET /v1/trade-relationships/after/<a time before the PATCH>~just(identifiers)
→ 200  []
```

A sync that pulls relationships by time never learns that a supplier was set `Inactive` or that a `customerId` changed. Pull the relationships you keep whole on a schedule, paged on `identifiers/key`, and compare them with your copy.

Related: [Working with Customers → Trade Relationships](working-with/customers.md#trade-relationships), [Pulling Changes Without Losing Any](../guide/pulling-changes.md).

---

## 115. A Payment With an `amount` on an Unpriced Line Is Not in the Order's `payments`

`createPayment` with an explicit `amount` on an order whose lines are not priced is not capped by anything, and the payment it records does not show on the order:

```bash
PATCH /v1/trade-orders/com.example.orderId=PO-2/actions          # one line, no unit amount: totalAmount "0"
{"createPayment": {"method": {…}, "transactionId": "T-1", "timestamp": "<time>", "amount": "9999", "currency": {…}}}
→ 200  {"@type": "trade order actions"}

GET /v1/trade-orders/com.example.orderId=PO-2~just(totalAmount,balanceAmount,payments)
→ 200  {"@type": "trade order", "totalAmount": "0", "balanceAmount": "0", "payments": []}
```

A payment order of `limitAmount` `"9999"`, status `["Debited"]`, exists in `/v1/payment-orders`, and nothing on the order leads to it. Without `amount` the same call is refused with `400` `Nothing to pay: the listed items are not priced yet.` Price the lines first (`unitAmountExclVat`), then record the payment.

Related: [Orders → Create Payment](working-with/orders.md#create-payment), [gotcha 93](#93-createpayment-without-amount-pays-what-is-owed-not-the-lines-amount).

---

## 116. A Tile Set Placement in a Slot Its Surface Lacks Blocks Every Write of the Profile

A slot is checked against its surface when a profile is written with its placements and when a placement is written at `/v1/pos-tile-set-placements`. It is not checked on a `PUT` or a `POST` to the profile's `tileSetPlacements`. The bad placement is stored, and from then on the profile refuses every write, whatever the write names:

```bash
PUT /v1/pos-profiles/posProfileId=till/tileSetPlacements
[{"identifiers": {"com.example.placementId": "X1"}, "surface": "Manned desktop", "slot": "home", "tileSet": {"identifiers": {"tileId": "products"}}, "order": 0}]
→ 200  [{"@type": "POS tile set placement", "surface": "Manned desktop", "slot": "home", …}]

PATCH /v1/pos-profiles/posProfileId=till
{"name": "Till 2"}
→ 400  Slot 'home' is not a slot of surface 'Manned desktop'; expected one of: section.
```

Repair the placement where it lives, and the profile takes writes again:

```bash
PATCH /v1/pos-tile-set-placements/com.example.placementId=X1
{"slot": "section"}
→ 200
```

The `PUT` also replaces the list. Every placement the list held is removed, and only the placements that are new to the list are stored: a placement the list already held is removed even when the `PUT` names it, and the answer still shows it. On a list that holds `D1` and `D2`, a `PUT` of `D1` alone answers `200` with `D1`, and the list then reads `[]`. A `POST` there adds the placements it names and keeps the others.

Write placements in the profile's own `PATCH` or at `/v1/pos-tile-set-placements`, where a slot the surface lacks is refused and nothing is stored. The slots are `section` on `Manned desktop`, `home` and `cart` on `Manned mobile`, `tab` on `Self-checkout`.

Related: [POS examples → Lay out the till's screens: tile set placements](../guide/examples/pos.md#lay-out-the-tills-screens-tile-set-placements).

---

## 117. `DELETE` and `PUT null` on a `/v1/config` Document Change Nothing, and the First Write Is a `PUT`

A settings document under `/v1/config` is not removed and not emptied by a request on the document. Both attempts answer `200`:

```bash
GET    /v1/config/retail             → 200  {"@type": "retail config", "username": "cos-integration"}
DELETE /v1/config/retail             → 200  {"deletedCount": 1, "info": "Deleted 1 items"}
PUT    /v1/config/retail   null      → 200  {"@type": "retail config", "username": "cos-integration"}
PUT    /v1/config/retail   {}        → 200  {"@type": "retail config", "username": "cos-integration"}
PATCH  /v1/config/retail   {"username": null}   → 200  {"@type": "retail config"}
```

A `PUT` keeps what it leaves out, as a `PATCH` does. A member is cleared by sending it as `null`, one member at a time.

The status differs from one document to the next and says nothing: `/v1/config/click-and-collect` answers `204` to `PUT null` and `{"deletedCount": 0, "info": "Nothing happened"}` to `DELETE`, and keeps its values as well. And `PUT null` on a document that was never written makes it: the document reads as an object from then on, where it read `null`.

The other end of a document's life has its own trap: a document nobody has written reads `200` `null`, defaults included, and a `PATCH` of it answers `404` `The requested resource was not found.` The first write is a `PUT`, of the document (`{}` is enough) or of one member at its path. A deployment script that patches settings works on the tenant it was written against and fails on a new one.

Related: [Configuration examples → Config API (System Settings)](../guide/examples/configuration.md#config-api-system-settings), [Configuration as Files → A tenant setting](../guide/configuration-as-files.md#step-7--a-tenant-setting).

---

## 118. A Partial Body Keeps the Rest in a Config Panel and Drops It in a Key-Value Document

The same request shape means two things under `/v1/context`. In a config panel's values, and in an EPI configuration's, a body is merged: a member it leaves out is kept, `{}` changes nothing, and `null` removes a member. Under a key of a key-value store nothing merges: `PUT` and `PATCH` both replace the document at the path.

```bash
PUT   /v1/context/kv/com.example.state/settings   {"batch": 100, "cursor": "A"}   → 200  {"batch": 100, "cursor": "A"}
PATCH /v1/context/kv/com.example.state/settings   {"cursor": "B"}                 → 200  {"cursor": "B"}
GET   /v1/context/kv/com.example.state/settings                                   → 200  {"cursor": "B"}        # batch is gone
```

To change one member of a key-value document, write that member at its own path, `PUT …/settings/cursor` with `"B"`. A document is stored as sent: `@if`, `@value` and `@resolveValue` inside it are data, not directives.

Related: [Working with the Configuration Store → Config Panel Values](working-with/configuration-store.md#config-panel-values), [Working with the Configuration Store → Key-Value Stores](working-with/configuration-store.md#key-value-stores), [Configuration examples → Key-Value Stores](../guide/examples/configuration.md#key-value-stores).

---

## 119. In an EPI Configuration a Key Is a Secret by Its Name, and `@if` and `@value` Are Stored as Keys

An EPI configuration stores a key its integration does not declare, where a config panel refuses one. Two things follow.

**The key is typed from its name and its value.** A name that holds `secret`, `password`, `token`, `apiKey`, `privateKey` or `certificate`, in any letter case, makes the key a secret: it reads `********` on the administrator's routes and under `admin:read`, and in clear for the integration that owns the configuration and under `admin`. A paging cursor kept under a name such as `nextPageToken` is therefore masked for the administrator who looks for it. Name a value that is not a secret without those words, or declare it.

**A body of values is not read for directives.** `@if`, `@value` and `@resolveValue` in a body of values are stored as keys beside the others, and the write answers `200`. A panel answers `400` for the same body. To write one value under a condition, write it at its own path, where the three keys are a write envelope.

Related: [Working with the Configuration Store → Secrets](working-with/configuration-store.md#secrets), [Working with the Configuration Store → Writing an EPI configuration's values](working-with/configuration-store.md#writing-an-epi-configurations-values).

---

## 120. `""` Written to a Secret Stores an Empty Text, and Only `null` Removes It

An empty text is a value. `""` written to a secret member of a config panel answers `200` `"********"` on the administrator's route and `200` `""` at `/v1/context/<panel>`, in a body and at the member's own path. The integration then reads `""`, and the secret counts as set: an assertion `"is not": null` holds for it. A deployment pipeline whose secret variable is empty therefore replaces a working credential with an empty one and reports success. Stop the pipeline before the request when the variable is empty, and send `null` when the secret is to be removed: after `null` the member is left out on both routes and its own path reads `null`.

This is the secret of a config panel. The secret of a credential behaves the other way: `""` written to a `password`, a `pin`, a `token`, an `apiKey` or an OAuth2 client's `secret` clears it, as `null` does, and the member is left out of the next read. See [Credentials → Secrets go in, they never come out](credentials.md#secrets-go-in-they-never-come-out).

Related: [Configuration as Files → A secret written once, and the mask after](../guide/configuration-as-files.md#step-4--a-secret-written-once-and-the-mask-after), [gotcha 33](#33-the-mask-written-back-to-a-secret-changes-nothing).

---

## 121. A Plain List in a Body Replaces Some Lists, Adds to Others, and Is Ignored by a Few

There is no one rule for a list sent as a plain JSON array in the body of its element. Know which kind a list is before a client sends "the one new entry":

| A plain list replaces the whole list: what is left out is gone | A plain list adds and updates: what is left out stays | A plain list changes nothing |
|---|---|---|
| `applicableProductGroups` of a discount reason and of a return reason | `tileSetPlacements` in a POS profile's `PATCH` | `items` in the body of an order ([gotcha 112](#112-an-orders-own-body-adds-no-line-and-a-lines-quantity-and-product-are-not-written)) |
| `prefixes` of a barcode scanner | `salesChannelRelations` in the body of a product or a product family | `contactPersons` of a company or a store, and `subRelationships` of a trade relationship: read-only, and `[]` removes nothing |
| `optionGroups` of a product node, `propertyBindings` of a product group | `imageRelations` (updates the relations it names; `[]` changes nothing) | |
| `emailAddresses`, `phoneNumbers`, `postalAddresses` of an agent | `assortmentOwners` in a product's `PATCH` or `PUT` | |
| `timeOfDay` of a discount rule | | |

Where the list is a writable array member, say what is meant instead of relying on the plain form: `{"add": […]}`, `{"remove": […]}` or `{"replace": […]}`.

Related: [Resource Patterns → Array Write Operations](resource-patterns.md#array-write-operations), [gotcha 22](#22-clearing-array-properties), [gotcha 23](#23-replace-cant-be-mixed-with-add-or-remove), [gotcha 70](#70-nothing-on-assortmentcontexts-removes-and-put-assortmentowners-drops-suppliers-too).

---

## 122. A Pull That Starts Where the Last One Ended Loses Records

A pull of `/after/<time>` that takes the time of the last record read, or the start of the last pull, as its next start answers `200` every time and misses records for good: a record committed while the earlier pull ran can carry a time before that start. Note the start time before the pull, begin the next pull 60 seconds before the last start, and write what is read by `identifiers/key`, so that a record read twice is stored once.

Two more ways the same pull goes quiet without an error. A walk sorted on a value two records share, `timestamp` for one, stops with `X-Has-More: true` and no `X-Cursor-Next` ([gotcha 26](#26-cursor-pagination-stops-early-on-a-non-unique-sort-field)). And a sync webhook whose client holds none of `me`, `admin:read`, `admin` and the scope of a config panel or of a key-value store resolves its `lastStart` placeholder to the text `null`: the runs succeed, `error` reads `null`, and nothing is sent.

Related: [Pulling Changes Without Losing Any](../guide/pulling-changes.md#step-5--the-next-pull-starts-60-seconds-before-the-last-start), [Pulling Changes Without Losing Any → What can go wrong](../guide/pulling-changes.md#what-can-go-wrong), [gotcha 114](#114-a-patch-of-a-trade-relationship-does-not-move-it-in-after).

---

## 123. `~with(alias:…)~just(alias)` Answers the Alias as `null`

A `~just` after a `~with` that adds an alias reads a member of that name from the object, finds none, and answers `null` with a `200`:

```bash
GET /v1/products/com.example.sku=WIDGET~with(label:name)~just(label)
→ 200  {"@type": "product", "label": null}

GET /v1/products/com.example.sku=WIDGET~just(identifiers)~with(label:name)
→ 200  {"@type": "product", "identifiers": {…}, "label": "Widget"}
```

Write the `~just` first and the `~with` after it. The same holds for a rendered text: `~just(identifiers)~with(receipt_string:~renderTemplate(templateId=…))`.

Related: [Operators Catalog](operators-catalog.md), [gotcha 39](#39-a-null-in-a-response-does-not-prove-the-field-exists).

---

## 124. A `200` From an Action That Sends an E-mail Means Queued, and `admin` Does Not Read the Message Log

`sendInvitationEmail`, `sendResetEmail` and `sendDocumentEmail` on an order, a delivery or a return answer when the message is queued: `200` in the actions object, `204` for `sendDocumentEmail` at its own address. Whether it was sent is the `status` of its delivery in `/v1/message-deliveries`: `Pending`, then `Delivered` or `Failed`, by way of `Retrying`.

That collection is under the supply chain scopes, not under `admin` and not under the order scopes. A key that sends with `admin` or with `orders.sales:write` alone gets `404` at `/v1/message-deliveries` and cannot read what it queued; it needs `supply-chains:read` beside its own scope. `Retrying` is not always "will be tried again": ask for `queued` (`~with(queued)`), and treat `Pending` or `Retrying` with `"queued": false` as a failure.

Related: [Operations → The Message Log](operations.md#the-message-log), [Provisioning Users and Access](../guide/provisioning-users.md), [Orders → E-mailing an Order](working-with/orders.md#e-mailing-an-order).

---

## 125. Some Writes Need a User With a Permission, and an API Key Without a User Gets `409`

A scope opens the route. A few writes also ask who the caller is, and a key that is bound to no user is refused whatever its scopes, `write:api` included:

| Write | Refusal |
|---|---|
| `approve` and `revise` of a cash register report | `409`; the permission comes from a role assignment of the key's user at the key's `node` or at the root organization above it. A key without a `node`, or an assignment without one, is refused too |
| `retryNow`, `unschedule` and `DELETE` of a system task | `409`; the user needs the Heads permission |
| `version` of `/v1/config/desktop-client` | `409` `Only a user with the Heads permission can change the desktop client version.` |
| `macosPath` or `windowsPath` of a local app function | `409` `Only a user with the Heads permission can change the path of a local app function.` |

The status is `409`, not `403`, so it reads as a conflict with the record's state. Give the key a user and the user a role that carries the permission, or leave these writes to the back office. For `approve` and `revise` of a cash register report that is not enough: the key also needs a `node`, and the user's role assignment must be at that node or at the root organization above it.

Related: [Cash → Report, Approve, Revise](cash.md#report-approve-revise), [Operations → Changing a task](operations.md#changing-a-task), [User Roles → Role assignments](user-roles.md#role-assignments).

---

## 126. An Open End Reads `+275760-09-13T00:00:00.000Z`, Not `null`

A period without an end does not read `null` on every type. `intervalEnd` of a trade relationship, `until` of a trade restriction and `to` in a person's GDPR export read the far end of the calendar:

```bash
GET /v1/trade-relationships/{key}~just(intervalStart,intervalEnd)
→ 200  {"@type": "trade relationship", "intervalStart": "<time>", "intervalEnd": "+275760-09-13T00:00:00.000Z"}
```

The value is a valid extended ISO 8601 date-time with a six-digit year, and many date parsers and most database date columns refuse it. Compare the text with `+275760-09-13T00:00:00.000Z` before parsing, and store an open end as your own "none".

Related: [Working with Customers → Trade Relationships](working-with/customers.md#trade-relationships), [Answering a GDPR Access Request](../guide/gdpr-access-request.md).

---

## 127. A Time Is in One of Four Clocks, and No Member Says Which

A time without an offset is not always UTC, and a UTC instant is not always what was written.

| Member | Its clock |
|---|---|
| `intervals` of a calendar | civil time without a zone, from 00:00 of today's date in UTC. The calendar does not know where its owner is; the route that uses it does |
| `cycles` and the windows of a supply route | UTC instants, from the moment of the read |
| `orderDay` of an order proposal | a date at the store |
| `timeOfDay` of a discount rule | wall-clock time in the server's time zone: not the store's zone and not UTC |

A happy hour written as `16:00` to `18:00` for a store in another zone than the server runs at the server's 16:00. A window over midnight is written as two, and two windows may not share a moment: end the first at `11:59:59` when the next starts at `12:00`.

Related: [Calendars and Supply Routes → Pitfalls](working-with/calendars-and-supply-routes.md#pitfalls), [Discount rules → Example 20](../guide/examples/discount-rules.md#example-20-a-rule-for-certain-hours-and-weekdays-happy-hour).

---

## 128. A Write of an Order's Dates or References Alone Does Not Move It in `/after/`

`/v1/trade-orders/after/<time>` and the `modifiedTag` of the trade order finder follow an order's modify time. That time is moved by a line added, a line's price changed and a line removed; by `tryApprove`, `tryCancel` and `tryFulfill`; by `changeDeliveryAddress` and `changeInvoiceAddress`; and by `createPayment` on a `Committed` order. A write of the order's dates, its references, its notes or `supplierConfirmed` answers `200`, is stored, and does not move it. Neither does a date or a note written on one of its lines (`PATCH /v1/trade-order-items/{key}` with `confirmedArrivalTime` or `customersExternalNotes`):

```bash
PATCH /v1/trade-orders/{key}
{"supplierConfirmed": true, "suppliersReference": "SO-88213", "confirmedArrivalTime": "2027-01-12T07:00:00.000Z"}
→ 200

GET /v1/trade-orders/after/<a time before the PATCH>~just(identifiers)
→ 200  []
```

A system that follows purchase orders by time never learns that the supplier confirmed or moved a date. Do not build on it: a pull that needs these members reads the open orders in full at an interval, paged on `identifiers/key`, and compares them with its copy.

Related: [Pulling Changes Without Losing Any → Pick the route and its mode](../guide/pulling-changes.md#step-1--pick-the-route-and-its-mode), [Operators → Mode parameter](operators.md#mode-parameter), [gotcha 114](#114-a-patch-of-a-trade-relationship-does-not-move-it-in-after).

---

<a id="129-a-rule-written-at-v1configaudit-log-rules-answers-200-and-makes-no-rule"></a>
## 129. A Rule Written at `/v1/config/audit-log-rules` Without Its Kind Answers `201` or `200` and Makes No Rule

`/v1/config/audit-log-rules` is a list of the audit log rules of both kinds. A `POST` there whose body has no `@type` answers `201` with the rule's members, and a `PUT` answers `200`. The rule is in no list afterwards and audits nothing:

```bash
# WRONG - 201 with "@type": "audit log rule", and GET /v1/config/audit-log-rules still answers what it did before
POST /v1/config/audit-log-rules
{"identifiers": {"com.example.ruleId": "orders-lifecycle"}, "targetType": "TradeOrder"}

# RIGHT - a rule is made in the collection of its kind: 201, and both lists show it
POST /v1/config/lifecycle-audit-log-rules
{"identifiers": {"com.example.ruleId": "orders-lifecycle"}, "targetType": "TradeOrder"}

POST /v1/config/mutation-audit-log-rules
{"identifiers": {"com.example.ruleId": "orders-labels"}, "targetType": "TradeOrder", "path": "appliedLabels"}
```

What the wrong write made cannot be taken back: its key reads `200` `null` at the list and at both collections, and a `DELETE` of it answers `{"deletedCount": 0, "info": "Nothing happened"}`. Read the list after a write of a rule, and do not take the `201` or the `200` for it.

Related: [Sign-In Attempts and the Audit Log → Audit log rules](sign-in-and-audit.md#audit-log-rules).

---

## 130. A `DELETE` of a Stock Removes It With Its Goods, the Default Stock Included

`DELETE /v1/stocks/{id}` removes the stock the address names, whatever it holds and whatever its role at the store. A `DELETE` sent to the store's default stock removes it, and the units stay in their places with no stock to count them:

```bash
DELETE /v1/stocks/com.example.stockId=STORE-1-SALES          # the default stock of STORE-1, 5 units of WIDGET on hand
→ 200  {"deletedCount": 1, "info": "Deleted 1 items"}

GET /v1/stores/com.example.storeId=STORE-1/stocks
→ 200  []

GET /v1/stock-places/com.example.placeId=STORE-1-ROOT/entries~just(product~just(name),physicalQuantity,availableQuantity)
→ 200  [{"@type": "stock entry", "product": {"@type": "product", "name": "Widget"}, "physicalQuantity": "5", "availableQuantity": "0"}]

GET /v1/products/com.example.sku=WIDGET/stockLevels~where(location/identifiers/com.example.storeId=STORE-1)~just(totalQuantity,availableQuantity)
→ 200  [{"@type": "stock level assignment", "totalQuantity": "0", "availableQuantity": "0"}]
```

A new stock posted to the store becomes its default and does not bring the units back: the place still reads `"availableQuantity": "0"` and the level `"0"`. Before a `DELETE`, read the store's stocks with `GET /v1/stores/{id}/stocks~with(default)` and check which stock the address names.

Related: [Working with Stock → Logical Stocks and the Default Stock](working-with/stock.md#logical-stocks-and-the-default-stock), [gotcha 105](#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

---

## 131. `PUT null` at a Config Panel Removes the Panel, and at Its `configuration` Empties the Values

Two requests one path step apart do different things on the administrator's route:

```bash
PUT /v1/config-panels/com.example.carrier/configuration   null
→ 200  {}                                                    # the values are emptied, the panel stays

PUT /v1/config-panels/com.example.carrier   null
→ 200  {"@type": "config panel", "identifiers": {"@type": "config panel identifiers", "key": "…"}, "configurationHash": "…"}

GET /v1/config-panels/com.example.carrier
→ 200  null

GET /v1/context/com.example.carrier
→ 404  No config panel is named com.example.carrier
```

The second answers `200` with a panel that has no name, and the panel is gone with its schema and its values. A `/v1/config` document is the other way round: a `PUT` of `null` there changes nothing ([gotcha 117](#117-delete-and-put-null-on-a-v1config-document-change-nothing-and-the-first-write-is-a-put)). To empty a panel's values, send `null` to `…/configuration`. To remove a panel, send `DELETE /v1/config-panels/<name>`.

A `PUT` of `null` at a name no panel has answers `200` too, with a `config panel` that has a key and a `configurationHash` and no name. That panel is not stored: `GET /v1/config-panels` lists nothing new afterwards.

Related: [Working with the Configuration Store → Config Panel Values](working-with/configuration-store.md#config-panel-values), [Configuration as Files](../guide/configuration-as-files.md).

---

## 132. A Sign-In Refused by a Lockout Leaves No Attempt

While a lockout is active the sign-in page refuses the right password too, and that refusal is not recorded: `/v1/authn-attempts` ends at the failure that imposed the lockout. Under a policy of `"maxFailedAttempts": 2`, two wrong passwords and then the right one, all before the lockout's `until`, leave two attempts, both `"successful": false`. After the lockout is lifted, the next sign-in is the next attempt.

A report built from the attempts does not show a user who was kept out by a lockout and kept trying. Read `GET /v1/authn-lockouts~where(active=true)` for the logins that are blocked, and `from` and `until` of each lockout for how long.

Related: [Sign-in and Audit → Sign-in Lockouts](sign-in-and-audit.md#sign-in-lockouts), [Sign-in and Audit → Sign-in Attempts](sign-in-and-audit.md#sign-in-attempts), [Investigating Sign-In](../guide/investigating-sign-in.md).

---

## 133. A Dangerous Good's `hazardClass` Reads `null` After It Is Written

```bash
POST /v1/dangerous-goods
[{"identifiers": {"unNumber": "1263", "com.example.dgId": "paint"}, "properShippingName": "PAINT", "packingGroup": "II",
  "hazardClass": {"identifiers": {"com.example.hazardId": "class-3"}}}]
→ 200  [{"@type": "dangerous good", "identifiers": {…}, "properShippingName": "PAINT", "packingGroup": "II", "limitedQuantityThreshold": "0"}]

GET /v1/dangerous-goods/unNumber=1263~just(hazardClass)
→ 200  {"@type": "dangerous good", "hazardClass": null}
```

The class is stored: a purchase order that takes a product of this dangerous good past its ceiling is refused by the class's `Hard` limit ([gotcha 135](#135-every-new-order-counts-against-a-hard-limit-a-refused-one-included)). A filter on `hazardClass` matches nothing either. A sync that compares what it wrote with what it reads finds a difference on every run, and writing the class again changes nothing. Keep the class of each dangerous good on your side and leave `hazardClass` out of the comparison.

Related: [Working with Dangerous Goods → The Order Limit of a Hazard Class](working-with/dangerous-goods.md#the-order-limit-of-a-hazard-class).

---

## 134. An Order's `relationship` Is Found When It Is Read

A trade order's `relationship` is found at each read, from the order's supplier and customer and the supplier owner on `/v1/config/root-trade-relationship` as they are then. A change of the supplier owner changes what the orders already placed read:

```bash
GET /v1/trade-orders/com.example.orderId=PO-3~just(relationship,deliveryAddresses,underdeliveryPolicy,overdeliveryPolicy)
→ 200  {"@type": "trade order", "relationship": {"@type": "trade relationship", "identifiers": {…, "com.example.relId": "SUP-NH"}, …},
        "deliveryAddresses": [{"@type": "address", "line1": "Lagergatan 4", …}], "underdeliveryPolicy": "Cancel", "overdeliveryPolicy": "Reject"}

PATCH /v1/config/root-trade-relationship
{"supplierOwner": null}
→ 200

GET /v1/trade-orders/com.example.orderId=PO-3~just(relationship,deliveryAddresses,underdeliveryPolicy,overdeliveryPolicy)
→ 200  {"@type": "trade order", "relationship": null,
        "deliveryAddresses": [{"@type": "address", "line1": "Lagergatan 4", …}], "underdeliveryPolicy": "Cancel", "overdeliveryPolicy": "Reject"}
```

Once the store has a relationship of its own with the supplier, the same order reads that one. What the order took when it was made stays: its `supplierInstruction`, its `deliveryAddresses` and its two delivery policies. Read `relationship` when the order is made and keep its key, and take the terms of an order from the order's own members.

Related: [Working with Purchasing → What a New Purchase Order Takes, and from Where](working-with/purchasing.md#what-a-new-purchase-order-takes-and-from-where).

---

## 135. Every `New` Order Counts Against a Hard Limit, a Refused One Included

A `Hard` ceiling is held against the stock on hand plus the units on open orders. An order that is `New` is open, also after its approval was refused, so the next order is refused because of it:

```bash
# Ceiling 20 for PAINT at STORE-1, nothing on hand
PATCH /v1/trade-orders/com.example.orderId=PO-1/actions   {"tryApprove": true}     # 16 units
→ 200                                                                               # ["Committed"]
PATCH /v1/trade-orders/com.example.orderId=PO-2/actions   {"tryApprove": true}     # 10 units
→ 400  Exceeding the allowed maximum order point is not possible: Wall paint white 1 l   # stays ["New"]
PATCH /v1/trade-orders/com.example.orderId=PO-3/actions   {"tryApprove": true}     # 4 units: 16 + 4 is the ceiling
→ 400  Exceeding the allowed maximum order point is not possible: Wall paint white 1 l   # PO-2 counts

DELETE /v1/trade-order-items/com.example.itemId=PO-2-1
→ 200  {"deletedCount": 1, "info": "Deleted 1 items"}

PATCH /v1/trade-orders/com.example.orderId=PO-3/actions   {"tryApprove": true}
→ 200
GET /v1/trade-orders/com.example.orderId=PO-3~just(status)
→ 200  {"@type": "trade order", "status": ["Committed"]}
```

A refused order cannot be cancelled while it is `New`, and a `DELETE` of the order removes nothing ([gotcha 105](#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which)). Remove its lines, and its units stop counting.

Related: [Working with Dangerous Goods → The Order Limit of a Hazard Class](working-with/dangerous-goods.md#the-order-limit-of-a-hazard-class), [gotcha 133](#133-a-dangerous-goods-hazardclass-reads-null-after-it-is-written).

---

## 136. The Recalculation's Counts Can Differ From One `GET` to the Next

Two identical requests one second apart can answer the counts of two different whole runs:

```bash
GET /v1/order-proposal-recalculation
→ 200  {"@type": "order proposal recalculation", "holdings": 19, "forecasted": 3, "skipped": 16, "failed": 0, "proposals": 0, "computed": 0, "withoutPolicy": 0}

GET /v1/order-proposal-recalculation
→ 200  {"@type": "order proposal recalculation", "holdings": 26, "forecasted": 3, "skipped": 23, "failed": 0, "proposals": 0, "computed": 0, "withoutPolicy": 0}
```

Two requests can be answered by two server processes, and each keeps the counts of the whole runs it ran itself, so the counts of one answer need not cover a run that another request started. A `GET` after a run has ended can also answer the counts of the run before it, or all `0` with `"unavailable": "no recalculation has run on this server"`. `unavailable` has one more value, `a recalculation is already running`: it is read after a `POST {}` that met a run in flight. That `POST` answered `200` `[]` at once and started nothing, and the `GET` reads the counts of the run in flight when it ends. A client that waits for the counts to change after its `POST`, or reads `unavailable` as "never ran", is misled. Read `/v1/order-proposals` for what a run made.

Related: [Replenishment → The Recalculation](working-with/replenishment.md#the-recalculation).

---

## 137. An OAuth2 Client Deleted Under Its User Stays in `/v1/oauth2-clients`

```bash
DELETE /v1/users/com.example.userId=U-1/oauth2Clients/clientID=erp-integration
→ 200  {"deletedCount": 1, "info": "Deleted 1 items"}

GET /v1/users/com.example.userId=U-1/oauth2Clients
→ 200  []

GET /v1/oauth2-clients/clientID=erp-integration~just(identifiers,scopes)
→ 200  {"@type": "oauth2 client", "identifiers": {"@type": "oauth2 client identifiers", "key": "…", "clientID": "erp-integration"}, "scopes": ["me", "products:read"]}
```

The client is taken off the user and is not removed. It is not stopped either: the token endpoint still answers `200` to it, and the API answers `401` to its tokens, those issued before the `DELETE` included. A sync webhook that names it stops with `Webhook's oauth2Client is not bound to a user. …`. Delete it at `/v1/oauth2-clients/clientID=…`, and read that address afterwards: `200` `null` says it is gone. To keep it, name it in a `POST` under a user (`[{"identifiers": {"clientID": "erp-integration"}}]`): its tokens work again.

Related: [Credentials → Removing a credential](credentials.md#removing-a-credential), [OAuth2 → The Client Record](oauth2.md#the-client-record).

---

## 138. A Webhook Whose Client Cannot Read `in.url` Reports Success and Sends Nothing

A sync webhook reads its `in.url` as its `oauth2Client`. When the client's scopes do not reach that collection, the run finds nothing and ends as a successful run:

```bash
# in.url api/v1/products~where(identifiers/com.example.sku=WIDGET); the client holds stock:read
PATCH /v1/sync-webhooks/com.example.hookId=products
{"runOnce": true}

GET /v1/sync-webhooks/com.example.hookId=products~just(when,error,lastSuccess,lastFailed,idleRuns)
→ 200  {"@type": "sync webhook", "when": "never", "error": null, "lastSuccess": "<time>", "lastFailed": null, "idleRuns": 1}
```

The target received nothing. With `products:read` on the client the same run posts the product. Send the `in.url` selection once with an API key that holds the client's scopes: under `stock:read` alone `GET /v1/products~where(…)` is a `404`, and a `404` there is a run that sends nothing. Give the client the read scope of the collection.

Related: [Sync Webhooks → Authorized Scopes](sync-webhooks.md#authorized-scopes), [gotcha 122](#122-a-pull-that-starts-where-the-last-one-ended-loses-records).

---

## 139. A Webhook Loses Its Client to a Write Without `admin` and to a Deleted Client

Two writes leave a sync webhook with `"oauth2Client": null`, and neither is refused.

A webhook written under a key that holds neither `admin` nor `admin:read` is stored without its client:

```bash
PUT /v1/sync-webhooks/com.example.hookId=products          # key: advanced
{…, "oauth2Client": {"identifiers": {"clientID": "product-feed"}}, "when": "api/v1/now/+=900:0:0"}
→ 200  {"@type": "sync webhook", …, "in": {…}, "out": {…}}       # no oauth2Client

GET /v1/sync-webhooks/com.example.hookId=products~just(oauth2Client,when)
→ 200  {"@type": "sync webhook", "oauth2Client": null, "when": "api/v1/now/+=900:0:0"}
```

Seconds later the webhook is paused: `when` reads `"never"` and `error` `Cannot schedule 'WebHook '<name>'' — webhook has no oauth2Client. … Webhook paused.` The same `PUT` under a key with `advanced` and `admin:read` keeps the client.

A client deleted at `/v1/oauth2-clients` is taken off every webhook that named it: each reads `"oauth2Client": null` afterwards.

Write webhooks with a key that holds `admin` or `admin:read` beside `advanced`, and read `oauth2Client` back after the write. After a client is deleted, write `oauth2Client` and `when` again on each webhook that used it.

Related: [Sync Webhooks → Authorization Check](sync-webhooks.md#authorization-check), [gotcha 111](#111-a-reference-outside-the-keys-scopes-is-dropped-with-a-200-and-a-list-is-stored-empty), [gotcha 137](#137-an-oauth2-client-deleted-under-its-user-stays-in-v1oauth2-clients).

---

## 140. `org:read` on a Key Without a `node` Reaches No Store

`org:read` reaches the organization of the key's `node`. A key without a node reaches none, and the answers read like an empty tenant:

```bash
GET /v1/stores~where(identifiers/com.example.storeId=STORE-1)~just(name)      # key: org:read, stock:write, no node
→ 200  []

GET /v1/stores/com.example.storeId=STORE-1~just(name)
→ 200  null

POST /v1/stock-places
[{"identifiers": {"com.example.placeId": "STORE-1-BACK"}, "name": "Backroom", "owner": {"identifiers": {"com.example.storeId": "STORE-1"}}}]
→ 400  Found no matching 'agent' using this index. Check identifiers.
```

With the store's company as its `node`, the same key reads the store, and the same `POST` answers `200` with the store as the place's owner. `supply-chains:read`, `suppliers:read` or `customers:read` beside `stock:write` resolve the owner without a node, though `GET /v1/stores` is a `404` under `supply-chains:read`. Give a key that holds `org:read` a node, or name owners under one of those scopes. The node is the company: a key whose node is the root organization reads no store either.

Related: [Organization Examples → The Root Organization](../guide/examples/organization.md#the-root-organization), [Credentials → A read scope on the org or geo side resolves, it does not list](credentials.md#a-read-scope-on-the-org-or-geo-side-resolves-it-does-not-list), [gotcha 110](#110-a-missing-scope-can-answer-400-about-an-identifier-not-403).

---

## 141. An API Key or a Token of a User Without an `agent` Answers `401`

The credential is made and reads back, and every request made with it is refused as if the key were wrong. The same holds for an OAuth2 client of such a user: the token endpoint answers `200` with a token, the API answers `401` to it, introspection reads `{"active": false}` and `/userinfo` answers `401`. With an `agent` on the user the same token works.

```bash
POST /v1/users/com.example.userId=U-1/apikeyCredentials       # U-1 has no agent
[{"identifiers": {"com.example.keyId": "erp-integration"}, "apiKey": "generate-a-long-random-value-here", "scopes": ["products:read"]}]
→ 200  [{"@type": "apikey credentials", "identifiers": {…}, "apiKey": "********", "scopes": ["products:read"]}]

GET /v1/scopes                                                # with that key
→ 401  An authorization key or token is missing or invalid.

PATCH /v1/users/com.example.userId=U-1
{"agent": {"identifiers": {"com.example.personId": "P-1"}}}
→ 200

GET /v1/scopes                                                # with the same key
→ 200  ["products:read"]
```

Create the person first and the user with its `agent`. When a new key or a new token answers `401`, read the user's `agent` before the key.

The token endpoint does not check what the API checks, so a `200` there is not a token the API takes. Two more tokens are issued and then refused: the token of a client that no user holds ([gotcha 137](#137-an-oauth2-client-deleted-under-its-user-stays-in-v1oauth2-clients)), and a token whose request named only scopes the client lacks ([gotcha 91](#91-a-client-credentials-token-never-carries-a-scope-its-client-does-not-hold)). Read `scope` in the token answer, and call `GET /v1/scopes` once with a new token.

Related: [Provisioning Users and Access](../guide/provisioning-users.md), [Users → Creating a user](users.md#creating-a-user), [OAuth2 → Access Tokens](oauth2.md#access-tokens).

---

## 142. The First `POST` With a New Identifier Name Answers Without It

The answer to the first `POST` that uses an identifier name no object of the type has carried leaves that identifier out. It is stored: a `GET` has it, and the next `POST` answers with it. A `PATCH` that gives an object an identifier of a new name answers without it in the same way.

```bash
POST /v1/users
[{"identifiers": {"com.example.userId": "U-1"}}]              # the first user with com.example.userId
→ 200  [{"@type": "user", "identifiers": {"@type": "user identifiers", "key": "5c1e…"}, …}]

GET /v1/users/com.example.userId=U-1~just(identifiers)
→ 200  {"@type": "user", "identifiers": {"@type": "user identifiers", "key": "5c1e…", "userId": "U00018", "com.example.userId": "U-1"}}

POST /v1/users
[{"identifiers": {"com.example.userId": "U-2"}}]
→ 200  [{"@type": "user", "identifiers": {"@type": "user identifiers", "key": "a0d7…", "com.example.userId": "U-2"}, …}]
```

It happens on users, trade orders, deliveries, cash transfers, payment terminals, stock places, hazard classes, dangerous goods, native wallet integrations and EPI configurations; the list is not complete. For a dangerous good the answer leaves out `unNumber` as well as the identifier of your own. A product and a store answer with the new identifier. A client that pairs its own ids with keys from the answer finds no id the first time: read the objects back by your identifier after the first write of a new identifier name.

Related: [API Overview → External Identifiers](overview.md#external-identifiers), [Writes That Are Safe to Send Twice](../guide/idempotent-writes.md).

---

## 143. A Cash Transfer's Owner Must Be Under the Root Organization

An owner in a cash transfer is an organization node: a company or a store whose parents end at `GET /v1/root-organization`. A store whose company reads `"parent": null` exists and is named right, and it is refused with a message that reads like a wrong identifier:

```bash
POST /v1/cash-transfers                                       # NORDIC-HOME reads "parent": null
[{"identifiers": {"com.example.transferId": "CT-2"}, "currencyCode": "SEK", "amount": "200",
  "sourceOwner": {"identifiers": {"com.example.storeId": "STORE-1"}},
  "destinationOwner": {"identifiers": {"com.example.companyId": "NORDIC-HOME"}}}]
→ 400  Invalid sourceOwner — must match exactly one existing organization node.

PATCH /v1/companies/com.example.companyId=NORDIC-HOME
{"parent": {"identifiers": {"key": "<key of GET /v1/root-organization>"}}}
→ 200

POST /v1/cash-transfers                                       # the same body
→ 200  [{"@type": "cash transfer", "identifiers": {…}, "status": "New", "currencyCode": "SEK", "amount": "200", "sourceOwner": {…}, "destinationOwner": {…}}]
```

A company whose `parent` is a company that reads `"parent": null` is refused the same way. Read the `parent` of the company before the first transfer (`~with(parent)`: it is not in a plain read), and set it to the root organization.

Related: [Organization Examples → The Root Organization](../guide/examples/organization.md#the-root-organization), [Cash → Cash Transfers](cash.md#cash-transfers), [gotcha 110](#110-a-missing-scope-can-answer-400-about-an-identifier-not-403).

---

## 144. On a List `=~` Matches a Whole Element, and `gtin=` Finds Only a Product With One GTIN

On a text `=~` finds a part of the text. On a list it matches an element equal to the value, and a value in digits matches nothing on a list of texts. `=` compares the whole list:

```bash
GET /v1/people~where(identifiers/com.example.personId=P-1,languages=~sv)~just(fullName,languages)
→ 200  [{"@type": "person", "fullName": "Jane Smith", "languages": ["en", "sv"]}]
GET /v1/people~where(identifiers/com.example.personId=P-1,languages=~s)~just(fullName,languages)
→ 200  []
GET /v1/people~where(identifiers/com.example.personId=P-1,languages=sv)~just(fullName,languages)
→ 200  []

# PHONE has gtin ["7312345000021"]
GET /v1/products~where(identifiers/com.example.sku=PHONE,gtin=7312345000021)~just(name,gtin)
→ 200  [{"@type": "product", "name": "Phone", "gtin": ["7312345000021"]}]
GET /v1/products~where(identifiers/com.example.sku=PHONE,gtin=~7312345000021)~just(name,gtin)
→ 200  []

# PHONE has gtin ["7312345000021", "7312345000038"]
GET /v1/products~where(identifiers/com.example.sku=PHONE,gtin=7312345000021)~just(name,gtin)
→ 200  []
GET /v1/products~where(identifiers/com.example.sku=PHONE,gtin=7312345000038)~just(name,gtin)
→ 200  []
GET /v1/products~where(identifiers/com.example.sku=PHONE,gtin=~7312345000038)~just(name,gtin)
→ 200  []
```

`~where(gtin=<code>)` finds a product only while it has one GTIN. A product with several, a unit code and a pack code, is found by none of them, and the filter answers as for a code nobody has. Ask the list with `~any` inside the predicate instead, which is the lookup of [gotcha 1](#1-no-gtinplu-indexer-on-products) and matches a product that has the code among its GTINs:

```bash
# PHONE has gtin ["7312345000021", "7312345000038"]
GET /v1/products~where(gtin~any(=7312345000038))~first~just(name,gtin)
→ 200  {"@type": "product", "name": "Phone", "gtin": ["7312345000021", "7312345000038"]}
GET /v1/products~where(gtin~any(=7312345000038))~first
→ 200  {"@type": "product", "identifiers": {…}, "name": "Phone", "gtin": ["7312345000021", "7312345000038"], "status": "Active", "gtin~any(=7312345000038)": true}
```

Without a projection the answer carries one member more, named after the predicate; `~just(…)` after the lookup leaves it out. `~where(gtin~any=7312345000038)`, with the predicate outside the parentheses, answers `[]`. `~where(gtin~where(=7312345000038))~first` finds the same product, but prints its `gtin` cut down to the matching code (`"gtin": ["7312345000038"]`): do not use it for the lookup.

See [Products → GTIN Lookup Patterns](working-with/products.md#gtin-lookup-patterns).

Related: [Operators → Filtering](operators.md#filtering).

---

## 145. A `~where` After a `~just` Reads the Projection and Adds to It

A projected path is answered under its first step, and a filter after the projection reads that value. A filter after a projection also adds the member it reads to each element:

```bash
GET /v1/stores~where(identifiers/com.example.storeId=STORE-R)~just(name,owner/name)
→ 200  [{"@type": "store", "name": "Store R", "owner": "Rooted AB"}]

GET /v1/stores~where(identifiers/com.example.storeId=STORE-R)~just(name,owner/name)~where(owner/name=Rooted%20AB)
→ 200  []

GET /v1/stores~just(name)~where(owner/identifiers/com.example.companyId=ROOTED)
→ 200  [{"@type": "store", "name": "Store R", "owner/identifiers/com.example.companyId": "ROOTED"}]

GET /v1/stores~where(owner/identifiers/com.example.companyId=ROOTED)~just(name)
→ 200  [{"@type": "store", "name": "Store R"}]
```

Filter first and project last, `~where(…)~just(…)`: the filter then reads the objects as they are stored, and the `~just` decides the members of the answer.

Related: [Operators → Operator Application Order](operators.md#operator-application-order), [gotcha 123](#123-withaliasjustalias-answers-the-alias-as-null).

---

## 146. `"$first"` in an Array Body Is Not Read; the Step Is `"~first"`

```bash
# com.example.first-name: [{"name": "name"}, "$first"]
GET /v1/products~where(identifiers/com.example.sku=WIDGET)~map(com.example.first-name)
→ 200  null
GET /v1/products~where(identifiers/com.example.sku=WIDGET)~map(com.example.first-name)~first
→ 200  null

# com.example.names: [{"name": "name"}]
GET /v1/products~where(identifiers/com.example.sku=WIDGET)~map(com.example.names)
→ 200  [{"name": "Widget"}]
GET /v1/products~where(identifiers/com.example.sku=WIDGET)~map(com.example.names)~first
→ 200  {"name": "Widget"}
```

`"$first"` is not read as a step of an array body: the map answers `null` with `200`. The simplest body answers `null`, and so does a body that aggregates with `$prior` and ends in `"$first"`. `POST /v1/mapped-types/dry-run` with such a mapping answers `200` without `resolved`. Over one element, `GET /v1/products/com.example.sku=WIDGET~map(com.example.first-name)`, the answer is `404`. The step is `"~first"`: write it as the last step of the body, or leave the step out and take `~first` after the `~map`. A body that ends in `"~first"` answers `404`, not `[]`, when the collection it maps is empty.

Related: [Mapped Types → Array Body (Pipeline)](mapped-types.md#array-body-pipeline), [Mapped Types Dry Run](mapped-types-dry-run.md).

---

## 147. `~just(…,@type)` Adds `"type": "type"`

`@type` is in every answer. Named in a `~just`, it adds a member `type` that holds the text `type`, on the element and inside a nested projection:

```bash
GET /v1/stores/com.example.storeId=STORE-R~just(name,@type)
→ 200  {"@type": "store", "name": "Store R", "type": "type"}

GET /v1/stores/com.example.storeId=STORE-R~just(name)
→ 200  {"@type": "store", "name": "Store R"}

GET /v1/stores/com.example.storeId=STORE-R~just(name,owner~just(name,@type))
→ 200  {"@type": "store", "name": "Store R", "owner": {"@type": "company", "name": "Rooted AB", "type": "type"}}
```

A client that reads `type` as the kind of the object reads `"type"`. Leave `@type` out of a `~just`: the answer has it without being asked.

Related: [Advanced Queries](../guide/advanced-queries.md), [Operators → Projection](operators.md#projection).

---

## 148. `PATCH /v1` With a Map of Paths Answers `200` and Stores Nothing

```bash
PATCH /v1
{"api/v1/people/com.example.personId=anna/givenName": "Annie"}
→ 200  {"count": {…}, "first": {…}, "last": {…}, …}          # the directory of /v1

GET /v1/people/com.example.personId=anna/givenName
→ 200  "Anna"
```

`PATCH /v1` takes an object keyed by the names of root collections (`people`, `config-panels`). A key that is no such name is passed over, as a mistyped root name is, and the answer is the directory with `200`. A map of paths goes to `PUT /v1/write`, which refuses, by name, each path that a `PUT` of its own would refuse: a member the type does not have, a value outside the type. A path whose `PUT` alone is accepted and stores nothing is not refused there either ([gotcha 149](#149-in-v1write-a-value-that-nothing-takes-is-not-refused)).

Related: [Write and Read → Beside `PATCH /v1` and `/v1/new`](write-and-read.md#beside-patch-v1-and-v1new), [Resource Patterns → Several roots in one body](resource-patterns.md#several-roots-in-one-body-patch-v1).

---

## 149. In `/v1/write` a Value That Nothing Takes Is Not Refused

```bash
PUT /v1/write
{"api/v1/about/cos-tag": "x", "api/v1/people/com.example.personId=anna/givenName": "Anna"}
→ 200  {"api/v1/about/cos-tag": null, "api/v1/people/com.example.personId=anna/givenName": "Anna"}

GET /v1/about/cos-tag
→ 200  "unknown"                # as before the write: this build has no tag
```

A path whose value nothing takes answers `null`, and nothing is stored for it: a member of `/v1/about`, a panel's `configurationHash`, a `~count`. The request is not refused for it, and its other paths are written. Compare each value of the answer with what was sent.

Related: [Write and Read → Limits and Pitfalls](write-and-read.md#limits-and-pitfalls).

---

## 150. A Key After `/v1/@write/` or `/v1/@read/` That Is Not Fully Percent-Encoded Answers `null`

```bash
PUT /v1/@read/api%2Fv1%2Fpeople%2Fcom.example.personId%3Danna~just(givenName)
["api/v1/people/com.example.personId=anna~just(givenName)"]
→ 200  null

PUT /v1/@read/api%2Fv1%2Fpeople%2Fcom.example.personId%3Danna%7Ejust%28givenName%29
["api/v1/people/com.example.personId=anna~just(givenName)"]
→ 200  {"@type": "person", "givenName": "Anna"}
```

Where the keys of the answer are paths, a key after the method is one segment of the address: `/` is `%2F`, `=` is `%3D`, `~` is `%7E`, `(` and `)` are `%28` and `%29`. `encodeURIComponent` leaves `~`, `(` and `)` as they are, and a key with one of them left matches nothing: `200` `null`. After `/v1/@write/` the paths of the body are still written. Encode the three as well. A key with its slashes left plain is not looked up in the answer at all: the rest of the address is read as a path from the API root and answers what that path holds (`PUT /v1/@read/api/v1/products~count` answers the count of products).

Related: [Write and Read → A Path After the Method](write-and-read.md#a-path-after-the-method).

---

## 151. A Format Suffix After an Identifier in a `/v1/read` Path Is Part of the Identifier

```bash
PUT /v1/read
["api/v1/people/com.example.personId=anna.csv", "api/v1/people/com.example.personId=anna/givenName"]
→ 200  {"api/v1/people/com.example.personId=anna.csv": null, "api/v1/people/com.example.personId=anna/givenName": "Anna"}
```

The first path is the person whose identifier is `anna.csv`. Nobody has it, an element nobody has reads `null`, and the request is not refused. After a key written bare the suffix is not read that way: `api/v1/people/<key>.csv` is `not found`, and one such path refuses the whole read with `400` `refused paths`, `1 of 2 paths was refused. Nothing is answered.` A read answers JSON: leave the suffix off the path.

Related: [Write and Read → Limits and Pitfalls](write-and-read.md#limits-and-pitfalls).

---

## 152. `~any` on an Element Nobody Has Answers `true`

```bash
GET /v1/products/com.example.sku=NOPE
→ 200  null
GET /v1/products/com.example.sku=NOPE~any
→ 200  true
GET /v1/products~any(identifiers/com.example.sku=NOPE)
→ 200  false
```

An element nobody has reads `200` `null`, and one `null` is one thing: `~any` after it is `true`, as `~count` after it is `1`. To ask whether an element is there, ask the collection with the identifier as the predicate.

Related: [Operators → `~any`](operators.md#any-whether-there-is-an-element).

---

## 153. Every Segment After a Star on an Object Answers `200`

```bash
GET /v1/people/com.example.personId=anna/*nosuch
→ 200  {"identifiers": null, "fullName": null, "givenName": null, "familyName": null}
```

A star segment on an object reads the segment on each member the object shows, and keeps a member it reads nothing on as `null`. A name no member has is no `404`: the answer is an object of `null`s. Look at the values, not at the status.

Related: [Operators → Star Segments, On an object](operators.md#on-an-object).

---

## 154. `~just(x:*length)` Answers `"x": {}`

```bash
GET /v1/people/com.example.personId=anna~just(x:*length)
→ 200  {"@type": "person", "x": {}}

GET /v1/people/com.example.personId=anna~with(x:*length)
→ 200  {"@type": "person", "identifiers": {…}, "fullName": "Anna Lind", "givenName": "Anna", "familyName": "Lind",
        "x": {"identifiers": null, "fullName": 9, "givenName": 4, "familyName": 4}}
```

`~just` empties the selection first, so the star has no member left to read. Write `~with(x:*length)`.

Related: [Operators → Star Segments, In an operator argument](operators.md#in-an-operator-argument).

---

## 155. A Path Written Alone in `/v1/assert` Holds for a Decimal Zero and for `{}`, and Fails for `[]`

```bash
GET /v1/products/com.example.sku=A/maxDiscountPercentage
→ 200  "0"
PUT /v1/assert
"api/v1/products/com.example.sku=A/maxDiscountPercentage"
→ 200  null

PUT /v1/assert
"api/v1/context/com.example.kiosk"                    # the panel holds no value: {}
→ 200  null

PUT /v1/assert
"api/v1/products/com.example.sku=A/gtin"              # the product has no GTIN: []
→ 409  {"@type": "failed assertion", …, "failures": {"api/v1/products/com.example.sku=A/gtin": {"was": [], "expected": "truthy", "type": "strict string[]"}}}
```

A path alone asserts a truthy value. A decimal prints as text, so a zero prints `"0"` and holds; a number that is zero prints `0` and fails. An empty object holds and an empty array fails. Where zero must fail, assert `{"is not in": ["0", null]}`. Where an empty list is fine, do not write the path alone.

Related: [Assert → A Path Written Alone](assert.md#a-path-written-alone).

---

## 156. A `default` in an Assertion Is Not Checked, and Its Selectors Are Not Read While the Assertion Holds

```bash
PUT /v1/assert                                        # familyName is "Lind"
{"api/v1/people/com.example.personId=anna/familyName": {"is not": "Lind", "default": 5}}
→ 409  {…, "failures": {"…/familyName": {"was": "Lind", "expected": {"is not": "Lind"}, "default": 5, "type": "strict string?"}}}

PUT /v1/assert
{"api/v1/people/com.example.personId=anna/familyName":
  {"is not": "Berg", "default": {"@resolveValue": "api/v1/people/com.example.personId=nobody/nosuch/x"}}}
→ 200  null

PUT /v1/assert                                        # the same default, and an assertion that fails
{"api/v1/people/com.example.personId=anna/familyName":
  {"is not": "Lind", "default": {"@resolveValue": "api/v1/people/com.example.personId=nobody/nosuch/x"}}}
→ 400  The 'default' of '…/familyName' could not be resolved: the '@resolveValue' selector '…/nosuch/x' addresses nothing.
```

A `default` is not compared with its assertion or with the type of the path: a number is handed back for a text. A selector in it is read only when the assertion fails, so a selector that addresses nothing shows on the day the assertion fails, as a `400` for the whole request, the assertions that hold included. An unknown `@` key in a default is `400` at once. A `PUT` of the default to the path is what checks it: try each default once.

Related: [Assert → A Default](assert.md#a-default), [Assert → Pitfalls](assert.md#pitfalls).

---

## 157. `[null]` Empties a List Only Where the Write Replaces the List

```bash
# the product has one label
PATCH /v1/products/com.example.sku=A
{"labels": [null]}
→ 200  {…, "labels": [{"@type": "label", …}]}

POST /v1/products/com.example.sku=A/labels
[null]
→ 200  [null]
GET /v1/products/com.example.sku=A/labels~count
→ 200  1

PUT /v1/products/com.example.sku=A/labels
[null]
→ 200  [null]
GET /v1/products/com.example.sku=A/labels~count
→ 200  0
```

In a `PUT` of the list and under `replace` (`{"labels": {"replace": [null]}}`), `[null]` is an empty list. In a `POST` or a `PATCH` of the list, and as a plain list in a `PATCH` of the parent, it changes nothing. The answer is `200` both ways: read the list.

Related: [Resource Patterns → Elements That Name Nothing](resource-patterns.md#elements-that-name-nothing).

---

## 158. A `PUT` of Units at a Row's `productInstances` Stores Nothing

```bash
# a delivery row that is New, quantity 5
PUT /v1/delivery-items/{key}/productInstances
[{"quantity": "4"}, {"quantity": "6"}]
→ 200  [null]                   # the row still reads "quantity": "5"

PATCH /v1/delivery-items/{key}
{"productInstances": {"replace": [{"quantity": "4"}, {"quantity": "6"}]}}
→ 200                           # the row reads "quantity": "10"
```

A `PUT` of units at the list's own address answers `200` and the row keeps what it had. A plain list in a `PATCH` of the row (`{"productInstances": [ … ]}`) changes nothing either. Send the units under `replace` in a `PATCH` of the row. A `PUT` of `[]` at the list does empty the row.

Related: [Product Instances → Replacing a Row's Units](../guide/examples/product-instances-tracking.md#48-replacing-a-rows-units).

---

## 159. Units Written to a Second Delivery Row of One Order Row Are Not Stored

```bash
# GR-1 has two rows for the order row PO-1-1; GR-1-B is the second, 0 of 0
PATCH /v1/delivery-items/com.example.deliveryItemId=GR-1-B
{"productInstances": [{"quantity": 6}]}
→ 200                           # the row reads "quantity": "0", "productInstances": []

PATCH /v1/delivery-items/com.example.deliveryItemId=GR-1-B
{"quantity": "6"}
→ 200                           # the row reads 6 of 6, and the first row expects 4

PATCH /v1/delivery-items/com.example.deliveryItemId=GR-1-B
{"productInstances": {"replace": [{"quantity": 6}]}}
→ 200                           # the row reads "quantity": "6", with one unit of 6
```

The rows of one order row share its units. A plain list of `productInstances` on such a row answers `200`, stores nothing and moves no unit; `{"replace": […]}` or `quantity` does, as [gotcha 158](#158-a-put-of-units-at-a-rows-productinstances-stores-nothing) says for a first row.

Related: [Working with Purchasing → Several Rows for One Order Row](working-with/purchasing.md#several-rows-for-one-order-row).

---

## 160. A Delivery Body Whose Inline Rows Carry No Identifier Receives Twice When Sent Twice

```bash
POST /v1/deliveries                                   # the order row PO-1-1 is 10 of WIDGET
[{"identifiers": {"com.example.deliveryId": "GR-1"}, "order": {"identifiers": {"com.example.orderId": "PO-1"}},
  "items": [{"orderItem": {"identifiers": {"com.example.itemId": "PO-1-1"}}, "quantity": "8"}]}]
→ 200                           # rows for WIDGET: 0 of 2 and 8 of 8

POST /v1/deliveries                                   # the same body, after a lost answer
→ 200                           # rows for WIDGET: 0 of 0, 8 of 8 and 8 of 2
```

The delivery is found by its identifier and is not made twice. Its inline row has no identifier, so the second send adds the row again: approved on an order that accepts an overdelivery, the delivery puts 16 units into stock for 10 ordered. Give each inline row an identifier of its own: the second send then changes nothing.

Related: [Working with Purchasing → Several Rows for One Order Row](working-with/purchasing.md#several-rows-for-one-order-row), [Writes That Are Safe to Send Twice](../guide/idempotent-writes.md).

---

## 161. `DELETE` of a Mapped Type Removes Nothing

```bash
DELETE /v1/mapped-types/mappedTypeName=com.example.counted
→ 200  {"deletedCount": 0, "info": "Nothing happened"}

GET /v1/products~where(identifiers/com.example.sku=A)~map(com.example.counted)
→ 200  [{"name": "Widget", …}]                        # the map still answers

PATCH /v1/mapped-types/mappedTypeName=com.example.counted
{"body": null}
→ 200  {"@type": "mapped type", "identifiers": {…}, "active": false}

GET /v1/products~where(identifiers/com.example.sku=A)~map(com.example.counted)
→ 404  There is no active mapped type with name 'com.example.counted'
```

A mapped type stays at its address after a `DELETE`, by its name and by its key. What stops it is its `body` written as `null`. `active` does not: a mapped type created without the member reads `"active": false` and maps, and `{"active": false}` in a `PATCH` leaves it mapping.

Related: [Mapped Types](mapped-types.md).

---

## 162. `$prior` in a Mapped Type Reads the Collection Before a `~where` or a `~take`

```bash
# com.example.counted: {"name": "name", "prior": "$prior~count", "root": "$root~count"}
GET /v1/products~where(identifiers/com.example.sku=A)~map(com.example.counted)
→ 200  [{"name": "Widget", "prior": 402, "root": 1}]
```

`$prior` is the collection the element stands in, as it was before the path filtered or cut it: the tenant's 402 products here. A body that sums, counts or bundles with `$prior` covers the whole collection whatever the request selected. `$root` is what the `~map` was applied to. Write `$root` in a body that is used after a `~where` or a `~take`.

Related: [Mapped Types → `$root`: the input of the `~map`](mapped-types.md#root-the-input-of-the-map).

---

## 163. An Array Body Whose Elements Are SQL Statements Answers Only the Last

A mapped type body written as a list of statements, `[{"--": …}, {"DELETE FROM": …}, {"INSERT INTO": …}, {"GO": true}]`, answers `200` with the last one alone: the `GO`. The elements of an array body are steps, each applied to the result of the one before, and the answer is the last step's. No statement before it is in the answer, and nothing says so.

For several statements for each record, write two steps: a template with the statements in a list, then a step that flattens the lists.

```json
[
  { "statements": [
      { "DELETE FROM": "'dbo.Products'", "WHERE": { "SKU": ["identifiers/com.example.sku"] } },
      { "INSERT INTO": "'dbo.Products'", "VALUES": [{ "SKU": "identifiers/com.example.sku", "Name": "name" }] },
      { "GO": true }
  ]},
  "*statements~flat"
]
```

Related: [SQL Export → Delete-then-Insert Pattern](../features/sql-export.md#33-delete-then-insert-pattern), [Mapped Types → Array Body (Pipeline)](mapped-types.md#array-body-pipeline).

---

## 164. A Write Envelope as the Value of an Identifier Is Not a Form to Send

```bash
PUT /v1/labels
[{"identifiers": {"com.example.labelId": {"@if": "true", "@value": "L3"}}, "title": "Sale"}]
→ 200

PUT /v1/labels                                        # the same body again
→ 200

GET /v1/labels/com.example.labelId=L3
→ 409  More than one 'Label' carries the used identifier, so it names none of them.
```

An element is found by the identifiers it is sent with, and an identifier whose value is a write envelope finds nothing: each send makes one more object with the same identifier, and a read by it then answers `409`. Write the value of an identifier as plain text. A condition goes on the element (`"@if"` beside `identifiers`), not inside an identifier.

Related: [Resource Patterns → Write Envelopes](resource-patterns.md#write-envelopes-if-resolvevalue-and-value), [Overview → An Identifier Value That Two Objects Carry Names Neither](overview.md#an-identifier-value-that-two-objects-carry-names-neither).

---

## 165. A Write of `passwordHash` Under a Read Scope Answers `200` or `204` and Stores Nothing

```bash
PATCH /v1/local-credentials/username=anna             # key: users:read
{"passwordHash": "scrypt-16384-8-1-64:a1b2…:e94d…"}
→ 200  {"@type": "local credentials", "identifiers": {…}, "passwordResetRequired": false, "password": "********"}

PUT /v1/local-credentials/username=anna/passwordHash  # the same key
"scrypt-16384-8-1-64:a1b2…:e94d…"
→ 204
```

Under `users:read`, `admin:read` and `read:api` both writes answer as a write that worked, and neither stores a password: the old password still signs in, and a reset code issued before stays active. No read shows `passwordHash`, so the answer cannot be checked against the value. Write it with a key that holds `admin` or `write:api`, and call `GET /v1/scopes` once with the key that a provisioning script runs under.

Related: [Credentials → A stored password: `passwordHash`](credentials.md#a-stored-password-passwordhash).

---

## 166. `"passwordHash": null` Is No Write

```bash
PATCH /v1/local-credentials/username=anna
{"passwordHash": null}
→ 200  {"@type": "local credentials", …, "password": "********", …}

GET /v1/local-credentials/username=anna/password
→ 200  "********"
```

`null` on `passwordHash` changes nothing: the credentials keep their password, and no link or code is revoked. To remove a password, write `{"password": null}`.

Related: [Credentials → A stored password: `passwordHash`](credentials.md#a-stored-password-passwordhash), [gotcha 33](#33-the-mask-written-back-to-a-secret-changes-nothing).

---

## 167. A `passwordHash` Other Than the Stored One Signs the User Out and Revokes the Unused Links and Codes

```bash
# the credentials hold the password of H1, and one reset code is active
PATCH /v1/local-credentials/username=anna
{"passwordHash": "<H1>"}
→ 200
GET /v1/local-credentials/username=anna/bindingGrants~just(active,purpose)
→ 200  [{"@type": "local credentials binding grant", "active": true, "purpose": "Reset"}]

PATCH /v1/local-credentials/username=anna
{"passwordHash": "<H2>"}
→ 200
GET /v1/local-credentials/username=anna/bindingGrants~just(active,purpose)
→ 200  [{"@type": "local credentials binding grant", "active": false, "purpose": "Reset"}]
```

A stored password that differs from the one held is a new password: the user's sessions end, and the invitations, reset links and codes not yet used are revoked. The text that is already stored changes nothing. So a script that writes a stored password to a user who was already invited takes the invitation away, and a script that "puts the password back" twice signs the user out once. Write `passwordHash` before the user is invited, not after.

Related: [Credentials → A stored password: `passwordHash`](credentials.md#a-stored-password-passwordhash), [Credentials → Revoking links and codes](credentials.md#revoking-links-and-codes).

---

## 168. A VAT Pack Id Under Any Key but `com.heads.cid` Makes an Empty Area

```bash
POST /v1/vat-areas
[{"identifiers": {"com.example.areaId": "vat-area-fi"}}]
→ 200  [{"@type": "VAT area", "identifiers": {"@type": "common identifiers", "key": "46a1…", "com.example.areaId": "vat-area-fi"}}]

GET /v1/vat-rules~where(vatArea/identifiers/com.example.areaId=vat-area-fi)~count
→ 200  0
```

The pack is found by `com.heads.cid` and by nothing else. The same id under another key is an area of your own: no name, no country, no rule, and `/v1/config/tax-reference` does not list it as installed. Nothing in the answer says the pack was not used. Send `[{"identifiers": {"com.heads.cid": "vat-area-fi"}}]`, and read the area's name in the answer.

Related: [Working with VAT → Installing a Pack Area](working-with/vat.md#installing-a-pack-area-one-request).

---

## 169. `/v1/config/click-and-collect` Is Written at the Organization of the Caller's Key

```bash
PATCH /v1/config/click-and-collect                    # key: config, node STORE-B
{"orderPickedSmsTemplate": {"identifiers": {"templateId": "store-b-sms"}}}
→ 200

GET /v1/config/click-and-collect                      # the same key: the store's SMS template, the root's e-mail template
GET /v1/config/click-and-collect                      # a key of STORE-C, or a key with no node: the root's two templates
```

The document a key reads and writes is that of the key's `node`. A key bound to a store changes that store only. The same request under a key bound to nothing changes the root, and every store that has no template of its own reads the change. Run a deployment script under a key whose `node` is the organization it means to change, and read the document back under a key of another store.

Related: [Configuration Examples → Click and collect](../guide/examples/configuration.md#click-and-collect-v1configclick-and-collect-v1configroot-click-and-collect).

---

## 170. `PUT null` and `DELETE` on the Map `projectReferences` Remove Nothing

```bash
PUT /v1/trade-relationships/com.example.relId=TR-1/projectReferences      # the map holds REQ-1 and REQ-2
null
→ 204

DELETE /v1/trade-relationships/com.example.relId=TR-1/projectReferences
→ 200  {"deletedCount": 0, "info": "Nothing happened"}

PATCH /v1/trade-relationships/com.example.relId=TR-1
{"projectReferences": {"REQ-1": null}}
→ 200                           # REQ-1 is gone, REQ-2 stays
```

No request empties the map at once, and the `204` reads like one that did. Remove number by number: `null` for each number in a write of the map, or a `DELETE` at `…/projectReferences/<number>`.

Related: [Working with Customers → Project References](working-with/customers.md#project-references).

---

## 171. `addProjectReference` Inside `actions` in a `PATCH` Answers `200` and Does Nothing

```bash
PATCH /v1/trade-relationships/com.example.relId=TR-1
{"actions": {"addProjectReference": {"number": "REQ-3", …}}}
→ 200  {…, "actions": {"@type": "trade relationship actions"}}             # no REQ-3 in projectReferences
```

`addProjectReference` and `removeProjectReference` are not actions of a trade relationship. At their own address a `POST` answers `404`; named inside `actions` they are passed over, and the map is as it was. Write the map: `{"projectReferences": {"REQ-3": {"validFrom": "…", "validTo": "…"}}}` adds a number and `{"REQ-3": null}` removes it.

Related: [Working with Customers → Project References](working-with/customers.md#project-references).

---

## 172. An Age Restriction Override Is Deleted Below Its Restriction Only

```bash
DELETE /v1/age-restriction-overrides/com.example.overrideId=alcohol-dk
→ 200  {"deletedCount": 0, "info": "Nothing happened"}
GET /v1/age-restrictions/com.example.restrictionId=alcohol/overrides~count
→ 200  1

DELETE /v1/age-restrictions/com.example.restrictionId=alcohol/overrides/com.example.overrideId=alcohol-dk
→ 200  {"deletedCount": 1, "info": "Deleted 1 items"}
GET /v1/age-restrictions/com.example.restrictionId=alcohol/overrides~count
→ 200  0
```

An override is read and changed at both addresses, and deleted at one. After the `DELETE` below the restriction, the restriction has no such override, and `GET /v1/age-restriction-overrides/com.example.overrideId=alcohol-dk` still answers it: read the restriction's `overrides` for what applies, not the root collection.

Related: [Working with Products → Age Restrictions](working-with/products.md#age-restrictions).

---

## 173. An Integration's `status` Is Stored as Written

```bash
# Example Pay exists. For a name no integration has, the body needs baseUrl too: without it, 400 Missing baseUrl
PUT /v1/payment-integrations
[{"identifiers": {"name": "Example Pay"}, "status": "Active"}]
→ 200                           # reads "status": "Active"; nothing was installed
```

`install` is what makes an integration active. A `status` in a body is taken as written, so an integration copied from another installation with its read arrives `Active` before any install was sent to it. Leave `status` out of a body, or write `Inactive` and send the install.

Related: [Config Import/Export → Import Flow](../features/config-import-export.md#import-flow), [Build a Payment Integration → Connect it to CommerceOS](../guide/examples/payment-epi.md#5-connect-it-to-commerceos).

---

## 174. A `users` Element in an Integration Body Makes a User With No `agent`

```bash
PUT /v1/payment-integrations
[{"identifiers": {"name": "Example Pay"},
  "users": [{"identifiers": {"com.example.userId": "U-PAY"}, "oauth2Clients": [{"identifiers": {"clientID": "example-pay"}, …}]}]}]
→ 200  [{…, "users": []}]

GET /v1/payment-integrations/name=Example%20Pay/users
→ 200  []
GET /v1/users/com.example.userId=U-PAY
→ 200  {"@type": "user", …}       # a user with no agent, holding the client
```

The user is made and is not the integration's: it has no `agent`, so its client's tokens answer `401` ([gotcha 141](#141-an-api-key-or-a-token-of-a-user-without-an-agent-answers-401)), and the integration's `users` stays empty. Write the user at `/v1/users` with the integration as its `agent`.

Related: [Build a Payment Integration → Connect it to CommerceOS](../guide/examples/payment-epi.md#5-connect-it-to-commerceos).

---

## 175. A Refresh Token Introspects Inactive Without `token_type_hint=refresh_token`

```bash
POST /oauth2/v1/introspect      token=<refresh token>
→ 200  {"active": false}

POST /oauth2/v1/introspect      token=<refresh token>&token_type_hint=refresh_token
→ 200  {"client_id": "web-shop", "access_token_id": "…", "refresh_token_id": "…", "scope": "email me openid profile", "user_id": "…", "expire_time": 1800561580, "active": true, "token_type": "refresh_token"}
```

Without the hint the value is looked up as an access token, and a live refresh token reads as dead. Send the hint whenever the token may be a refresh token.

Related: [OAuth2 → Introspection](oauth2.md#introspection).

---

## 176. Revocation With a `Bearer` Header Ignores the Body

```bash
# A is an access token that was revoked, B a live one
POST /oauth2/v1/revoke          Authorization: Bearer <A>      token=<B>
→ 200

GET /v1/scopes                  Authorization: Bearer <B>
→ 200  ["me", "products:read"]
```

A request with a `Bearer` header revokes the token of the header, and its body is not read. When the header's token is no live access token, the answer is `200` and nothing is revoked, the token named in the body included. To revoke a token by naming it, send the standard form: `token` with the client's authentication, and no `Bearer` header.

Related: [OAuth2 → Revocation](oauth2.md#revocation).

---

## 177. A `200` From `/revoke` Does Not Say a Token Was Revoked

```bash
POST /oauth2/v1/revoke          -u "erp-integration:<secret>"   token=not-a-token
→ 200                           # an empty body
```

The answer is `200` with an empty body for a value that is no token, for a token already revoked and for a token that the request did revoke. A `200` does not say a token was revoked. Introspect the token afterwards, or call the API with it.

Two answers of the standard form are not `200`, and neither revokes anything:

```bash
POST /oauth2/v1/revoke          -u "erp-integration:<secret>"   token=<a token of another client>
→ 400  { "error": "invalid_grant", …, "error_details": "Token is not linked to client" }

POST /oauth2/v1/revoke          -u "erp-integration:<wrong secret>"   token=<its own token>
→ 401  { "error": "invalid_client", "error_description": "Client authentication failed" }
```

The token of another client still works after the `400`, and the `400` is the answer for such a token that is already revoked too. An unknown client is the same `401`. A request with no client at all is `400` `invalid_request`, and one with no token `401` `unauthorized`.

Related: [OAuth2 → Revocation](oauth2.md#revocation).

---

## 178. The Login Scopes Open Nothing on the API

```bash
POST /oauth2/v1/token           grant_type=client_credentials&scope=openid%20profile     # the client holds both
→ 200  {"token_type": "Bearer", "expires_in": 3599, "access_token": "eyJ…", "scope": "openid profile"}

GET /v1/scopes                  Authorization: Bearer eyJ…
→ 401  An authorization key or token is missing or invalid.

GET /oauth2/v1/userinfo         Authorization: Bearer eyJ…
→ 200  {"iss": "…", "sub": "…", "aud": "erp-integration", "name": "Anna Lind", "given_name": "Anna", "family_name": "Lind"}
```

`openid`, `profile`, `email`, `phone`, `address` and `identity` say what `/userinfo` and the ID token carry. None of them is an API scope, and the API answers `401` to a token that has no other. A login for `openid profile` signs the person in and gives a token the API refuses. Ask for `me` or another API scope beside them, and give the client that scope.

Related: [OAuth2 → Access Tokens](oauth2.md#access-tokens).

---

## 179. An OAuth2 Client That Is Not Marked Confidential Is Public

```bash
POST /v1/users/com.example.userId=U-1/oauth2Clients
[{"identifiers": {"clientID": "erp-integration"}, "secret": "<secret>", "grants": ["client_credentials"], "scopes": ["me"]}]
→ 200  [{"@type": "oauth2 client", …, "secret": "********", …}]             # no isConfidential: it reads false

POST /oauth2/v1/token           -u "erp-integration:<secret>"   grant_type=client_credentials
→ 401  {"error": "invalid_client", "error_description": "Client authentication failed", "error_details": "Client has been revoked or is invalid."}
```

A stored secret does not make a client confidential: `isConfidential: true` does. Without it the client is public whatever secret it holds, a public client that sends a secret is refused, and client credentials need a confidential client. The error reads like a wrong secret. Write `{"isConfidential": true}` on the client.

Related: [OAuth2 → How a Client Authenticates](oauth2.md#how-a-client-authenticates), [OAuth2 → Client Credentials](oauth2.md#client-credentials).

---

## 180. An OAuth2 Client Written Under `admin` Alone Has No `node`

```bash
PATCH /v1/oauth2-clients/clientID=erp-integration     # key: admin
{"node": {"identifiers": {"com.example.companyId": "C-1"}}}
→ 200  {"@type": "oauth2 client", "identifiers": {…}, …, "scopes": ["me"]}               # no node

GET /v1/oauth2-clients/clientID=erp-integration~just(node)
→ 200  {"@type": "oauth2 client", "node": null}
```

`admin` writes the client and does not read the agent, so the reference is dropped with a `200`. A sync webhook that names a client without a `node` stops with `Webhook's oauth2Client has no node (tenant) set.`, and its `when` is set to `"never"`: once the client has its `node`, write the webhook's `when` again, since the `node` alone does not start it. Write `node` under a key that reads the company or store, such as `supply-chains:read` beside `admin`, and read `node` in the answer.

Related: [OAuth2 → The Client Record](oauth2.md#the-client-record), [gotcha 111](#111-a-reference-outside-the-keys-scopes-is-dropped-with-a-200-and-a-list-is-stored-empty).

---

## 181. A `POST` Naming an Existing `clientID` Under a Second User Puts the Client on Both Users

```bash
POST /v1/users/com.example.userId=U-2/oauth2Clients   # erp-integration is a client of U-1
[{"identifiers": {"clientID": "erp-integration"}}]
→ 200

GET /v1/me~just(fullName)                             # with a token of the client
→ 200  {"@type": "person", "fullName": "Anna Lind, Bo Ek"}
```

A `clientID` names one client in the tenant. A `POST` that names one that exists writes that client, and under another user it puts the same client on that user too: no `409`, and no second client. Give each client its own `clientID`, and read `/v1/oauth2-clients/clientID=<id>` before creating one.

Related: [OAuth2 → The Client Record](oauth2.md#the-client-record).

---

## 182. Introspection Is Active for a Token With No API Scope Left

```bash
# the token was issued with "scope": "me products:read"; the client's scopes were then cut to ["openid"]
POST /oauth2/v1/introspect      token=eyJ…
→ 200  {"iss": "…", "cid": "erp-integration", "scope": "", …, "active": true, "client_id": "erp-integration", "token_type": "access_token"}

GET /v1/scopes                  Authorization: Bearer eyJ…
→ 401  An authorization key or token is missing or invalid.
```

Introspection answers `"active": true` exactly when the API would take the token, with this one exception. A service that lets a token in on `active` alone lets in a token that can do nothing. Read `scope` beside `active`.

Related: [OAuth2 → Introspection](oauth2.md#introspection).

---

## 183. A Webhook Does Not Use Its Client's Secret

A sync webhook runs with the `scopes`, the user and the `node` of its `oauth2Client`, read from the client record at each run. It asks the token endpoint for nothing: a client with no `secret`, no `grants` and `isConfidential` `false` runs a webhook. So changing or removing the secret of a client does not stop the webhooks that name it. Cutting a scope does, at the next run: a webhook whose client cannot read its `in.url` finds nothing ([gotcha 138](#138-a-webhook-whose-client-cannot-read-inurl-reports-success-and-sends-nothing)), and a client with no scope, or with no `node`, pauses its webhooks. The pause is the webhook's own `when` set to `"never"`, with the reason in `error` and the schedule it had in `lastWhen`. Putting the scope or the `node` back on the client does not start the webhook again: write its `when` again, or call `reactivate`. To stop a webhook, write its `when` as `"never"`.

Related: [OAuth2 → Sync Webhooks and OAuth2 Clients](oauth2.md#sync-webhooks-and-oauth2-clients), [Sync Webhooks → Authorized Scopes](sync-webhooks.md#authorized-scopes).

---

## 184. The `redirect_uri` of the Exchange Is the Text of the Authorization Request

```bash
# registered: https://app.example.com/cb
GET /oauth2/v1/authorize?response_type=code&client_id=web-shop&redirect_uri=https%3A%2F%2FAPP.example.com%2Fcb&…
→ 302                           # accepted: the host is compared without its case

POST /oauth2/v1/token           grant_type=authorization_code&code=eyJ…&redirect_uri=https://app.example.com/cb
→ 400  {"error": "invalid_request", …, "error_details": "Invalid redirect URI"}
```

`/authorize` compares the address with the registered one as a parsed URL. The exchange compares it with the text that was sent to `/authorize`, character for character: a host sent in another case, or a loopback address sent with a port, is sent the same way at the exchange. Keep the string the authorization request was built with, and send that.

Related: [OAuth2 → Step 2: the code and its exchange](oauth2.md#step-2-the-code-and-its-exchange).

---

## 185. A Login With No `redirect_uri` Still Needs One at the Exchange

```bash
GET /oauth2/v1/authorize?response_type=code&client_id=web-shop&scope=openid%20me&state=af0ifjsldkj      # no redirect_uri
→ 302                           # the code comes back at the client's first address

POST /oauth2/v1/token           grant_type=authorization_code&code=eyJ…
→ 400  {"error": "invalid_request", …, "error_details": "Check the `redirect_uri` parameter"}
```

Without a `redirect_uri` the authorization request uses the client's first address, and the exchange must name that address. "First" is first as `redirectURIs` reads: the list reads back sorted, so the first address may not be the one written first. Read the client's `redirectURIs` and send its first element, or name the address in both requests.

Related: [OAuth2 → Step 2: the code and its exchange](oauth2.md#step-2-the-code-and-its-exchange), [OAuth2 → The Client Record](oauth2.md#the-client-record).

---

## 186. A Refresh Ends the Old Access Token at Once

```bash
POST /oauth2/v1/token           grant_type=refresh_token&refresh_token=<R1>
→ 200  {"token_type": "Bearer", "expires_in": 3600, "access_token": "<A2>", "refresh_token": "<R2>", "scope": "…"}

GET /v1/me                      Authorization: Bearer <A1>      # the access token from before the refresh
→ 401  An authorization key or token is missing or invalid.

POST /oauth2/v1/token           grant_type=refresh_token&refresh_token=<R1>
→ 400  {"error": "invalid_request", …, "error_details": "Token has been revoked"}
```

A refresh rotates both tokens: the old access token stops working at that moment, whatever time it had left, and the old refresh token is refused from then on. Two workers that share one refresh token cannot both refresh, and the one that did not gets `401` on its next API request. Keep one refresher for a session, and store both new tokens before using either.

Related: [OAuth2 → Refresh](oauth2.md#refresh).

---

## 187. A Used Code and a Dead Refresh Token Answer `invalid_request`, Not `invalid_grant`

```bash
POST /oauth2/v1/token           grant_type=authorization_code&code=<a code used before>&redirect_uri=…
→ 400  {"error": "invalid_request", …, "error_details": "Authorization code is expired or revoked"}

POST /oauth2/v1/token           grant_type=refresh_token&refresh_token=<rotated out>
→ 400  {"error": "invalid_request", …, "error_details": "Token has been revoked"}
```

A client that waits for `invalid_grant` to send the person back to the sign-in never sees it for these two. Tell them from a malformed request by `error_details`. `invalid_grant` is the answer to a wrong `code_verifier`.

Related: [OAuth2 → Errors](oauth2.md#errors).

---

## 188. `/v1/config/oauth2` Is `404` Under `admin`

```bash
GET /v1/config/oauth2           # key: admin
→ 404  {"@type": "not found", "error": "The requested resource was not found.", "url": "/v1/config/oauth2"}
```

OAuth2 clients are read and written under `admin`. The server's configuration is a `/v1/config` document and needs the scope `config`: under `admin` or `admin:read` without it the path is `404`, which reads like a server that was never set up. A key that sets the server up and makes its clients holds both scopes.

Related: [OAuth2 → Setting the Server Up](oauth2.md#setting-the-server-up).

---

## 189. A Client Secret With a Colon Is Refused Under HTTP Basic

```bash
POST /oauth2/v1/token           -u "erp-integration:pa:ss"      grant_type=client_credentials
→ 401  {"error": "invalid_client", "error_description": "Client authentication failed", "error_details": "Client has been revoked or is invalid."}

POST /oauth2/v1/token           grant_type=client_credentials&client_id=erp-integration&client_secret=pa%3Ass
→ 200  {"token_type": "Bearer", "expires_in": 3600, "access_token": "eyJ…", "scope": "me"}
```

The secret is stored as written and works in the body. Under a Basic header `/token` and `/introspect` answer `401` to it. Generate secrets without a colon, or send the secret in the body.

Related: [OAuth2 → How a Client Authenticates](oauth2.md#how-a-client-authenticates).

---

## 190. `redirectURIs` of an OAuth2 Client Takes No `add`

```bash
PATCH /v1/oauth2-clients/clientID=web-shop
{"redirectURIs": {"add": ["https://app.example.com/cb"]}}
→ 400  {"@type": "failed coercion", …, "failedCoercions": [{"path": "redirectURIs:0", "targetType": "string", …, "message": "The input value was not a valid string"}]}
```

The list is written whole: read it, add the address and send every address. A list sent replaces the one stored, so an address left out is refused at `/authorize` from then on.

Related: [OAuth2 → The Client Record](oauth2.md#the-client-record).

---

## 191. `PUT /v1/read` With a Write Body Is Refused With a Text About the Value

```bash
PUT /v1/read
{"api/v1/people/com.example.personId=anna/givenName": "Anna"}
→ 400  The path 'Anna' must start at the base: 'api/…'.
```

A read body is a list of paths, or an object of name to path. In a body of path to value, the value is read as the path, and the refusal names it. When the text quotes a value of yours, the body went to the wrong one of the two endpoints.

Related: [Write and Read → Refusals](write-and-read.md#refusals).

---

## 192. `/v1/read` Answers a Collection Whole

A path of a read that names a collection is answered with every element of it, in the one document: `{"all": "api/v1/products"}` holds the whole catalogue. No limit is applied for the caller. Take a part in the path, `api/v1/products~take(100)`, or name the members (`~just(…)`), as in a `GET`.

Related: [Write and Read → Limits and Pitfalls](write-and-read.md#limits-and-pitfalls), [Pagination](pagination.md).

---

## 193. `cos-tag-version` Is `unknown` on a Build Whose Tag Carries No Version

```bash
GET /v1/about/cos-tag-version
→ 200  "unknown"
GET /v1/about/cos-base-version
→ 200  "<release>"
```

`unknown` is a value with `200`, not an error, and a client that parses `cos-tag-version` as a version fails on such a server. Every build answers `cos-base-version`: branch on that, and compare it number by number. It can read `"unknown"` too, where the build cannot say which release its code is based on: take that as no release known, not as a version.

Related: [About → The Members](about.md#the-members), [Which Server Am I Talking To](../guide/which-server.md).

---

## 194. A Node Client Loses an Error Answer Whose `Error-Info` Header Passes 16 kB

An error answer carries its document in the `Error-Info` response header too, with the value that was refused in it. A `400` for a value of 20,000 characters has a header of more than 20,000 characters, and Node's HTTP client refuses response headers past about 16 kB: `fetch` throws `TypeError: fetch failed` with the cause `UND_ERR_HEADERS_OVERFLOW`, and `node:http` reports `HPE_HEADER_OVERFLOW`. The client sees no status and no body, for a request the server answered.

Start Node with a larger limit, `node --max-http-header-size=1000000`: the same request then reads `400` and its body.

Related: [Overview → Error Types](overview.md#error-types).

---

## 195. One Record Without an Identifier a Column Reads Fails the Whole SQL Export

```bash
# com.example.product-insert: {"INSERT INTO": "'dbo.Products'", "VALUES": [{"SKU": "identifiers/com.example.sku", "Name": "name"}]}
GET /v1/products~map(com.example.product-insert)      Accept: application/sql
→ 400  SQL serialization error: Cannot serialize Symbol values in column 'SKU'
```

A column that reads an identifier is `NULL`-safe for a member that is not set, and not for an identifier a record does not carry: one product without `com.example.sku` refuses the export of all of them. Filter on the identifier first: `GET /v1/products~where(identifiers/com.example.sku)~map(…)`.

Related: [SQL Export → Validation Errors](../features/sql-export.md#91-validation-errors).

---

## 196. In `application/sql` the Mid-Stream Marker Is a Comment Line

With `;stream=true` a failure after the first batch cannot change the status: the answer is `200`, and the failure is the last line of the body, written as a SQL comment:

```sql
-- {"@type":"mid-stream error","error":"An error occured while streaming the response body. The status code and headers might still indicate success.","innerError":{"@type":"bad request",…}}
```

A script that pipes the body into a database runs the statements before the marker and skips the marker as a comment: a half export loads without an error. Look at the last line of a streamed SQL body before running it.

Related: [SQL Export → Mid-Stream Errors](../features/sql-export.md#92-mid-stream-errors), [Streaming → Mid-Stream Errors on a Streamed Export](../features/streaming.md#mid-stream-errors-on-a-streamed-export).

---

## 197. `'a' or 'b'?` in a Panel Schema Fails the Whole Schema

```bash
PUT /v1/config-panels/com.example.kiosk
{"configurationType": "kiosk settings",
 "schema": {"kiosk settings": {"description": "Kiosk", "members": {"service": {"type": "'standard' or 'express'?", "description": "Service"}}}}}
→ 400  Unknown type ''standard' or 'express'?' for 'kiosk settings/service'
```

A quoted literal takes no `?`, and one type the schema cannot resolve refuses the schema whole: the panel is not made. A choice that may be absent is written `'standard' or 'express' or null`.

Related: [Configuration Examples → Config Panels](../guide/examples/configuration.md#config-panels).

---

## 198. `addFunds` Is Not Taken on a Card Whose Provider Takes No Top-Ups

A wallet provider says whether its cards can be topped up, in `supportsAddFunds`. On a card of a provider where the member is `false`, `addFunds` is not taken, in a `PATCH` of the wallet and at the action's own address: the request fails with a server error and not with a `400`, the card keeps its balance and no transaction is recorded. Do not send it again. Read `supportsAddFunds` of the card's provider before offering a top-up. With `true` on the provider the same request tops the card up.

Related: [Wallets → Top up](../guide/examples/wallets.md#top-up).

---

## 199. An Integration Is Not Addressed by Its Bare Name, an EPI Configuration Is by Its Bare `contextConfigId`

```bash
PUT /v1/payment-integrations/Example%20Pay/install
{"install": true}
→ 404  {"@type": "not found", "error": "The requested resource was not found.", "url": "/v1/payment-integrations/Example%20Pay/install"}

GET /v1/payment-integrations/name=Example%20Pay
→ 200
GET /v1/epi-configurations/EPI1
→ 200
```

An integration is addressed by its key or as `name=<name>`. An EPI configuration is addressed by its `contextConfigId` written bare, and by its key as `key=<key>`: its key written bare is read as a `contextConfigId`, and `GET /v1/epi-configurations/<key>` answers `200` `null`, as for any `contextConfigId` no configuration has. A script that builds both addresses the same way fails on one of them. By bare name the integration is `404`, and it stays as it was. By bare key the configuration reads `200` `null` and nothing is addressed: `PUT /v1/epi-configurations/<key>/configure` answers `404`, where `key=<key>` answers `204`.

Related: [Config Import/Export → What the import sends](../features/config-import-export.md#what-the-import-sends).

---

## 200. Writing a Key Pair to `/v1/config/oauth2` Is Not Rotating: It Ends Every Token

```bash
PATCH /v1/config/oauth2
{"privateKeyPem": "-----BEGIN PRIVATE KEY-----\n…", "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n…"}
→ 200

# a token from before, at the next request
GET /v1/scopes                      → 401
POST /oauth2/v1/introspect          → 200  {"active": false}
POST /oauth2/v1/token  (refresh)    → 400  {"error": "invalid_request", …, "error_details": "Cannot decrypt the refresh token"}
```

A `PATCH` of `privateKeyPem`, with or without `publicKeyPem`, answers `200` and ends every access token, refresh token and authorization code the tenant has issued, at the next request. Every integration then has to ask for a token again, and every signed-in user to sign in again. To change the signing key and keep the tokens, write `{"actions": {"rotateKeyPair": true}}`: the old public key stays in the key list and tokens signed under it keep working. The old pair written back makes its unexpired tokens work again.

Related: [OAuth2 → Signing Keys](oauth2.md#signing-keys).

---

## 201. `publicURL` of `/v1/config/oauth2` Names the Issuer, Not Where the Server Answers

```bash
PATCH /v1/config/oauth2
{"publicURL": "https://other.example.com"}
→ 200

GET /oauth2/v1/.well-known/openid-configuration
→ 200  `issuer`, `token_endpoint` and `jwks_uri` name https://other.example.com
```

The write applies at the next request. Discovery then names the new host in `issuer` and in every endpoint address, and a new token carries it in `iss`, while the routes still answer where they did. A client that follows discovery asks the host discovery names: read discovery back after the write. The API takes tokens of both issuers, the ones from before the write and the ones after.

Related: [OAuth2 → Setting the Server Up](oauth2.md#setting-the-server-up).

---

## 202. A Price's Currency Is the Member `currency`, Not `currencyCode`

```bash
# WRONG - a price has no member "currencyCode": the answer is 201 and the price is in USD
POST /v1/prices
{"identifiers": {"com.example.priceId": "PRICE-020"}, "amount": "79.00", "currencyCode": "SEK",
  "products": [{"identifiers": {"com.example.sku": "SKU-020"}}]}
→ 201  {"@type": "price", …, "amount": "79", "currency": {"@type": "currency", "identifiers": {…, "currencyCode": "USD"}}, …}

# RIGHT
POST /v1/prices
{"identifiers": {"com.example.priceId": "PRICE-020"}, "amount": "79.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "products": [{"identifiers": {"com.example.sku": "SKU-020"}}]}
```

`currencyCode` is the identifier of a currency, not a member of a price. Sent beside `amount` it is not refused and not stored, and a price created without a `currency` is in `USD`. Read `currency` back after the first write of a new integration. A cash transfer is the other way round: its currency is the top-level `currencyCode`.

Related: [Prices → Field Defaults](working-with/prices.md#field-defaults).

---

## 203. A Custom Header Read and Written Back Gains a Header Named `@type`

`auth.customHeader` and `auth.customSignin.headers` of a sync webhook take every name as a header. Written as they read, `{"@type": "custom header", "X-Api-Key": "********"}`, the answer is `200` and the member then holds a header named `@type`. No run can send (`@type is not a legal HTTP header name`), and an armed webhook fails every minute. Take `@type` out of both members before a write. A request's own `headers` are not affected.

Related: [Sync Webhooks](sync-webhooks.md).

---

<a id="204-only-the-auth-members-of-a-sync-webhook-are-masked"></a>
## 204. A Sync Webhook Read Masks by Member Name, and a Key Under Another Name Reads in Clear

A read prints `********` for the secrets under `auth`, and for a member named `password`, `client_secret` or `authorizationHeader` wherever it stands in `in` or `out`. A key under any other name in a request's `headers` or `body`, or in its `url`, reads in clear and travels with a copy of the webhook; a `body` member of a masked name is lost in a copy. When a call fails, the URL is printed with its key in `error` and in `errorDetails`, every config panel placeholder in it resolved (a token written as `{<panel>/<member>}` in a `signinUrl` reads in clear there while the address cannot be reached), and the headers that were sent are printed in `errorDetails.requestHeaders`, a header written from `auth.customHeader` included: a header whose name holds `authorization`, `password`, `secret`, `token`, `apikey` or `api_key` reads `[redacted]` there, and any other name reads in clear. `Authorization` and `X-Token` read `[redacted]`; `X-Api-Key` reads in clear, with the key a config panel reference resolved to. Every key with the `advanced` scope reads `errorDetails`. Put a key under `auth`, in `authorizationHeader` where the receiver takes it, or under a header name that is redacted.

Related: [Sync Webhooks → What a read shows of a secret](sync-webhooks.md#what-a-read-shows-of-a-secret).

---

## 205. An ID Token Passes a Signature Check

An ID token is signed with the key of the access tokens and carries the same `kid` and `iss`, and an `exp`. Its `aud` is the client id, and it has no `jti`, no `cid` and no `scope`. A service that verifies tokens itself refuses a token without `jti` or `cid`. The API answers `401` to an ID token, and introspection `{"active": false}`.

Related: [OAuth2](oauth2.md), [Connect With OAuth2](../guide/oauth2.md).

---

## 206. PKCE Is Enforced Only Where `requirePKCE` Is `true`

Where `requirePKCE` of `/v1/config/oauth2` is `false`, a public client that sends no `code_challenge` gets a code, and the code is exchanged with the `client_id` alone. A client that does send a challenge must send its verifier. Write `"requirePKCE": true` on a tenant that has a public client. Every client of the tenant, confidential ones too, must then send a `code_challenge`.

Related: [OAuth2](oauth2.md).

---

## 207. Not Every Failed Sign-in Is in `/v1/authn-attempts`

A deactivated user with the right password, a sign-in refused by a lockout, credentials that must be reset first, and a sign-in at the OAuth2 server's sign-in page leave no attempt. `[]` under a name does not say nobody tried.

Related: [Sign-in and Audit](sign-in-and-audit.md), [Investigating Sign-in](../guide/investigating-sign-in.md).

---

<a id="208-a-post-of-local-credentials-with-an-address-that-exists-writes-the-existing-record"></a>
## 208. A `POST` of Local Credentials With an Address or a Name That Exists Writes the Existing Record

`POST /v1/users/<another user>/localCredentials` with an `email` or a `username` that credentials of the tenant already hold answers `200`, puts those credentials on that user too and changes their password. The write takes `admin`. While two users hold them, nobody signs in with them. Read `/v1/local-credentials/email=<address>`, or `/v1/local-credentials/username=<name>`, before the `POST`. A `DELETE` of the credentials under the second user takes them off that user and does not put the first user's password back. Current behaviour, and it may change: do not build on it. A `username` equal to another record's `email`, and a `PATCH` of an `email` to another record's, are refused with `400` `A local credentials principal must be unique.`

Related: [Credentials](credentials.md).

---

## 209. `aud` of an Access Token Is the Caller's Word

`aud` or `audience` in a token request is copied into the access token unchecked, and introspection answers it. A service that verifies tokens does not decide anything by `aud`: it goes by `cid`, `scope` and `iss`.

Related: [OAuth2](oauth2.md).

---

## 210. A `/v1/write` Under a Read Scope Answers `200` and Stores Nothing

A path the key reads and cannot write is not refused. The answer holds the value the path had, not the value sent. Compare each value of the answer with what was sent.

Related: [Write and Read → A Path the Key Reads and Cannot Write](write-and-read.md#a-path-the-key-reads-and-cannot-write), [gotcha 148](#148-patch-v1-with-a-map-of-paths-answers-200-and-stores-nothing).

---

## 211. A Receipt Finder Filter It Does Not Know Answers Every Receipt

`{"totalAmount": 250}` answers all receipts, as `{}` does: `totalAmount`, `timestamp` and `receiptID` are passed over. `prefix`, `ordinal`, `seller`, `timestampFrom` and `roundingAmount` filter. Count the answer before building on a filter, or filter with `~where`.

Related: [Receipts → Receipt Finder](receipts.md#receipt-finder).

---

## 212. An Order Rule's `currency` Replaces the Request's

The API describes order rules with "Values the request gives itself replace what the rules set". For the currency the server answers otherwise: an order that matches an active order rule with a `currency` reads the rule's currency, whatever `currency` the body of `POST /v1/trade-orders` named, and a `PATCH` of `currency` answers `200` and leaves it. The body names a `currency` all the same: without one the `POST` is `400`. Read `currency` in the answer, do not build on either.

Related: [Working with Purchasing → Order Rules and Supplier Instructions](working-with/purchasing.md#order-rules-and-supplier-instructions).

---

## 213. A Replenishment Rule Written Without `products:read` Covers Every Product

Under `supply-chains:write` alone a write of `product.include` answers `200` and stores nothing: the rule reads `"product": {"include": [], "exclude": []}` and gives its policy to every product at every site it covers. An exception is refused with `400` `An override names exactly one product and one site and excludes none.` Hold `products:read` beside the scope, and read `product` in the answer.

Related: [Replenishment and Order Proposals](working-with/replenishment.md).

---

## 214. A Hazard Class Needs a `code` of Its Own

A hazard class is created without a `code`, or with a `code` another class has, with `200`. A dangerous good that names a class without a `code` fails with a server error. One that names a class whose `code` is shared is written, and gets no order limit when the classes of that code carry different modes in `orderLimitMode`: `Hard` beside `None` approves every order. Any number of classes that carry one and the same mode, `Soft` or `Hard`, give that limit, and a class with no mode set does not count: two classes `Hard`, or one `Hard` beside one without a mode, refuse an order past the ceiling. Give the class a `code` of its own and write `hazardClass` on the dangerous good again.

Related: [Dangerous Goods](working-with/dangerous-goods.md).

---

## 215. The Counters of `placeOrders` Overlap

A decision cut to less by a hard limit, and not to nothing, counts under `ordered` and under `capped`. The counters need not sum to the number of proposals named.

Related: [Replenishment and Order Proposals](working-with/replenishment.md).

---

## 216. A Family's Supply Relations Are Under `/v1/product-families`

`PUT /v1/products/{a family's identifier}/supplyRelations/{trade relationship}` answers `200`, creates a product named `Unnamed product` with that identifier and stores the relation on it. The family's `supplyRelations` stays as it was, and what is left is a product that cannot be deleted and shares the family's identifier. Address a family at `/v1/product-families/{id}/supplyRelations/{trade relationship}`.

Related: [Product Packages](../guide/examples/product-packages.md).

---

## 217. A Variant Made Through a Family's `variants` Gets No GTIN

Whatever `autoGtin` says, a variant created by an entry of `variants` reads `"gtin": []`. `ensureVariants` gives a new variant its GTIN at once where `autoGtin` is in effect and the assortment owner of the key's `node` owns a GTIN-13 series: the variant takes the next code of that series. The assortment owner is the node itself when it uses its own assortment, else the owner it follows, so a key on a store that follows the company that owns the series issues from it. Under a key without a `node`, or a key whose `node` is a store or a company that uses its own assortment and owns no series, the call answers `200` all the same and the variant reads `"gtin": []`. For a variant made through `variants`, issue one with `actions.issueTo` on the GS1 series.

Related: [Working with Products](working-with/products.md), [From a Family to Its Variants](../guide/examples/product-variants.md).

---

## 218. `cancel` Is Not Taken on an Active Card Past Its `validThru`

`addFunds` and `repurchase` on such a card are refused with `400` `Wallet has expired`. `cancel` is not refused that way: the request fails with a server error, in a `PATCH` of the wallet and at the action's own address, and the card stays `active` with its balance. Do not send it again.

Related: [Wallets](../guide/examples/wallets.md).

---

<a id="219-a-cash-transfer-completed-after-the-tills-end-of-day-is-in-no-reports-figures"></a>

## 219. A Cash Transfer Completed After a Report Turned `pending` and Before the Till's Next Start of Day Is in No Report's Figures

The pending cash register report lists the transfer in `outgoingCashTransfers`. `outgoingTransfer` and `expected` stay as they were when the report turned `pending`, after `report` too, and the next report, started later, does not count it. A transfer completed after the till's next start of day belongs to the next report, which counts it when it turns `pending`. Complete the day's transfers before the end of day.

Related: [Cash](cash.md), [Closing the Till](../guide/examples/closing-the-till.md).

---

## 220. A Period Report's `start` Is an Instant

`"2026-12-23"` is `2026-12-23T00:00:00Z`. On a server east of UTC the receipts of the first local hours of a day are in no report of whole dates. Send the start with the local offset.

Related: [Sales Reports](sales-reports.md).

---

<a id="221-the-buckets-of-timeseries-and-the-hour-of-sales-are-utc"></a>

## 221. The Buckets of `timeSeries` Are UTC, and the `hour` of `sales` Is Not the Till's Local Hour

A receipt at 23:30 UTC is in that UTC day, whatever the till's local date; weeks, months and quarters are cut at UTC midnight too. The `hour` of `sales` is not the till's local hour and is not to be relied on: where the server's clock is in the till's time zone it reads the UTC hour (a sale at 00:03 in Stockholm in winter reads `23`), elsewhere another hour. For sales by local hour use `receipts` grouped by `hour`, which reads `0` for that sale.

Related: [Sales Reports](sales-reports.md), [Sales Statistics](../guide/examples/sales-statistics.md).

---

## 222. Stores With the Same Name Are One Row in the Sales Statistics

Grouped by `store`, two stores named alike answer one row that sums both. Give each store a name of its own.

Related: [Sales Reports](sales-reports.md).

---

## 223. An Audit Report Holds the Events That Existed When It Was Made

An event written later, inside the report's period, is in the journal and not in the report's `events` or in its file. Make the report after the period has ended.

Related: [POS Audit](pos-audit.md).

---

## 224. A Product Is on One Open Stock Count in the Whole Tenant

A line for a product that another store has on a `New` or `Ongoing` count answers `409` `The product is already on another open stock count.` The product is free again when that count is completed, approved or cancelled.

Related: [A Stock Count from Queue to Approval](../guide/examples/stock-counts.md).

---

## 225. A Posted Stock Adjustment Without `owner` Belongs to the Owner of Its First Row's Place

Only a draft falls back on the key's organization. A posted adjustment takes its owner from the place of its first row, and where that place has no owner the request answers `400` `Could not determine owner for stock adjustment, please specify an owner manually or use a root place.` Name `owner` in the body.

Related: [Working with Stock](working-with/stock.md).

---

## 226. `verified` Written Under `media:read` Answers `200` and Stores Nothing

Writing `verified` on an attachment takes `media:write` beside the scope that writes its owner. Under `media:read` in place of it the `PATCH` answers `200` with `"verified": false` in the file, and nothing is stored: no `verifiedAt`, no `verifiedBy`. With no media scope the address answers `404`. Read `verified` in the answer, not the status.

Related: [Supplier Compliance → Who Verified a Document](working-with/supplier-compliance.md#who-verified-a-document), [gotcha 41](#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## 227. A `PATCH` Whose Address Projects Into the List It Writes Does Not Write the List

On a `PATCH` or `PUT`, do not project into the list the body writes (`~just(list~just(…))`, `~with(list~…)`). The write then answers `200` and stores nothing for `add`, `remove` and `replace`, and a bare array answers `400` `Found no matching '<type>' using this index.` for an element that exists. Project the list whole (`~just(list)`), project other members, or read the list in a second request.

```bash
# 200, "collectInStoreStores": [], and nothing is stored
PATCH /v1/pos-functions/posFunctionId=order~just(collectInStoreStores~just(name))
{"collectInStoreStores": {"add": [{"identifiers": {"com.example.storeId": "STORE-001"}}]}}

# Stored: the list projected whole, another member projected, or no projection
PATCH /v1/pos-functions/posFunctionId=order~just(collectInStoreStores)
{"collectInStoreStores": {"add": [{"identifiers": {"com.example.storeId": "STORE-001"}}]}}
```

The same holds on other lists: `tileSetPlacements` of a POS profile, `labels` of a receipt (write them at `/v1/receipts/{id}/labels`), `productInstances` of a delivery row (a `quantity` sent in the same body is stored, the units are not), `applicableProductGroups` of a return reason, and `optionGroups`, `salesChannelRelations` and `imageRelations` of a product.

Related: [Operators → Projections on a write](operators.md#projections-on-a-write).

---

## API Response Behaviors

### Empty Collection Results

| Operation | Empty Result |
|-----------|--------------|
| `~count` | `0` |
| `~first` | `null` |
| `~take(N)` | `[]` |

### Person Name Fields

Person entities expose both computed and raw name fields:

| API Field | Description | Default? |
|-----------|-------------|----------|
| `givenName` | First/given name | ✓ Included |
| `familyName` | Last/family name | ✓ Included |
| `fullName` | Combined name (from givenName + familyName) | ✓ Included |
| `name` | Alias for fullName (via agent inheritance) | ✗ Use `~with(name)` |

**Key points:**
- `fullName` is included by default in person responses
- `name` (inherited from agent) requires `~with(name)` to include
- Both `name` and `fullName` can be used for sorting and filtering
- Setting name values directly is supported; computed values derive from givenName/familyName

```bash
# fullName is included by default
GET /v1/people/com.example.id=123
# → {"givenName": "John", "familyName": "Doe", "fullName": "John Doe", ...}

# name requires explicit inclusion (agent-level alias)
GET /v1/people~orderBy(name)~with(name)~take(10)

# Or use fullName directly (already included)
GET /v1/people~orderBy(fullName)~take(10)
```

> **A name member sorts, but it is not a dependable key for walking a collection.** A person with neither a
> `givenName` nor a `familyName` has no `fullName` either, and two people can share one — so a paginated walk sorted on
> a name can **stop at a page boundary** or stall on one that has none, reporting `X-Has-More: true` with no next
> cursor rather than coming back short. Sort a full walk on `identifiers/key`, which is unique and populated on every
> record, and keep name sorts for the case where the alphabetical order is itself the point.
> See [cursor requirements](pagination.md#requirements-and-notes).
