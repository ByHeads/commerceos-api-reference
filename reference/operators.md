# Query Operators

This reference documents CommerceOS API query operators.

> **Quick Reference:** See [`../guide/examples.md`](../guide/examples.md) for practical usage examples.
>
> **Full Catalog:** See [`operators-catalog.md`](operators-catalog.md) for a complete operator reference with detailed signatures and examples.

---

## Quick Reference

```
~with(...)     include non-essential fields
~just(...)     include only specified fields
~without(...)  exclude specified fields
~withAll       include all fields
~where(...)    filter by conditions (AND)
~either(...)   filter by conditions (OR)
~orderBy(...)  sort results
~take(n)       limit result count
~skip(n)       skip first n results
```

---

## Operator Syntax vs Query Parameters

CommerceOS supports two query syntaxes:

- **Query parameters:** `/v1/products?status=Active&limit=10`
- **Path operators:** `/v1/products~where(status=Active)~take(10)`

Query parameters and path operators **can be mixed** in the same request. The system normalizes query parameters into operators and appends them after any path operators in a canonical order.

| Syntax | Filtering | Pagination | Sorting | Expansion |
|--------|-----------|------------|---------|-----------|
| Query params | `?status=Active` | `?limit=10&offset=20` | `?orderby=name` | `?fields=all` |
| Operators | `~where(status=Active)` | `~take(10)~skip(20)` | `~orderBy(name)` | `~withAll` |

**Why two syntaxes?** Query parameters are familiar and work well for simple requests. Operators are chainable and expressive for complex queries like multi-field filtering, nested expansions, and mapped type transformations.

### Query Parameter Normalization

When query parameters are used, they are translated into operators and applied in a **canonical order** regardless of their position in the URL:

```
format → where → orderBy → fields → skip → take → simpleJust
```

This means:
- **Path operators** are applied first, in URL order (left-to-right)
- **Query parameters** are normalized and appended after path operators
- Sorting (`orderBy`) runs **before** pagination (`skip`, `take`) when using query params

**Example:** `/v1/products~with(prices)?orderby=name&limit=10` is equivalent to:
```
/v1/products~with(prices)~orderBy(name)~take(10)
```

**Best practice:** For predictable results, use either query parameters OR path operators for filtering/sorting/pagination—but not both. When mixing, understand that query params are appended after path operators.

**Path operator order:** When using path operators, they are applied in URL order (pipe semantics). See [Operator Application Order](#operator-application-order) below.

**Pagination guide:** See [`pagination.md`](pagination.md) for paging patterns, stable sorting, and performance tips.

### Operator Recipes

Common operator patterns for everyday tasks:

```bash
# Paginated list (page 3, 20 items per page)
GET /v1/products~take(20)~skip(40)

# Filtered search (valid members)
GET /v1/products~where(status=Active,hidden=false)

# Expanded view with pagination
GET /v1/products~with(prices,categories)~take(10)

# Sorted and filtered
GET /v1/products~where(status=Active)~orderBy(name)~take(20)

# Transformed export
GET /v1/products~map(com.example.export-format)~take(100)
```

---

## Operator Categories

### Projection
- `~with(selectors)` - Add/replace fields on each object.
- `~withAll` - Include all fields (expands all non-essential fields). It applies to the object or the collection it follows, not to the objects inside: an order's lines, a receipt's lines and a stock place's children are answered in their plain read. Name their members (`~with(items~with(discounts))`) or apply the operator at their path (`…/items~withAll`). `?fields=all` behaves the same.
- `~without(selectors)` - Remove fields.
- `~just(selectors)` - Keep only specified fields; clears existing subunits first. On an open object — an `identifiers` node, a config panel, a key-value document, a `localized text` — it answers only what it names: `identifiers~just(key)` leaves the external identifiers out. A named member without a value is `null` on a config panel, a key-value document and a `localized text`; on an `identifiers` node it is left out.
- `~simpleJust(names)` - Keep only given member names (no selector parsing, just property name matching).

**Expansion Examples:**

```bash
# Include prices and categories on products
GET /v1/products~with(prices,categories)

# Deep nesting - expand items, then product on each item, then prices on product
GET /v1/trade-orders~with(items~with(product~with(prices)))

# Whitelist: only return name and status
GET /v1/products~just(name,status)

# Leave members out of the answer
GET /v1/products~without(gtin,status)

# Alias a computed value; a selector may be a quoted string literal
GET /v1/products~with(slug:name/ld,source:'catalog'/upper)
```

> **String literals as selectors.** A single-quoted literal is a valid selector and can be continued with a `/` member chain or a `~` pipe, e.g. `~with(source:'catalog'/upper)`. A literal that holds `,` or `&` cannot be written inside `~with(…)`: the argument list is split at the character, bare or percent-encoded. Percent-encode a `?` (`%3F`) inside the quotes. See [String Literals as a Starting Point](primitives.md#string-literals-as-a-starting-point).

#### Projections on a write

A projection on the address of a `PATCH` or `PUT` shapes the answer. On a `PATCH` or `PUT`, do not project into the list the body writes (`~just(list~just(…))`, `~with(list~…)`). The write then answers `200` and stores nothing for `add`, `remove` and `replace`, and a bare array answers `400` `Found no matching '<type>' using this index.` for an element that exists. Project the list whole (`~just(list)`), project other members, or read the list in a second request. See [gotcha 227](common-gotchas.md#227-a-patch-whose-address-projects-into-the-list-it-writes-does-not-write-the-list).

### Filtering
- `~where(predicates)` - Filter by predicates (AND).
  - Predicate operators: `=`, `!=`, `>`, `<`, `>=`, `<=`, `=~` (includes), `!~` (not includes)
  - `<` and `>` may arrive percent-encoded, as a browser or `fetch` sends them: `%3C` and `%3E` (either letter case) read as `<` and `>`, also before `=` (`name%3E=N`) and before a date-time (`timestamp%3E2026-01-01T00:00:00.000Z`), in `~where(...)` and in the query-string form. Encode the comparator only, never the `=`: `name%3E%3DN` compares `name` with the text `=N`, and `~where(name%3DZinc anode)` is a `400` `Invalid where key 'name=Zinc anode': field not found`
  - A key that no type of the collection declares is refused with `400` `Invalid where key '<key>': field not found` ([what is admitted](operators-catalog.md#wherepredicates))
  - Truthy/falsy: `field` (truthy check) / `!field` (falsy check, matches null/undefined/false/0/empty string)
  - No path at all: an expression opening with a comparison operator compares the piped value — `~where(=Martin)` ([details](#a-predicate-may-open-with-its-operator))
  - A filter on a path of more than one step, such as an identifier path (`~where(seller/identifiers/com.example.storeId=S-1)`) or `~where(supplier/name=City)`, adds one member named after the path to each element of the answer (`"seller/identifiers/com.example.storeId": "S-1"`): add `~just(…)` after the `~where` or ignore it. A predicate with an operator in it does the same: `~where(labels~count>0)` adds `"labels~count": 1`, and `~where(prices~any(amount>500))` adds `"prices~any(amount>500)": true`
  - Predicate separators: `,` or `&` within `~where(...)` - both are AND
  - Multiple `~where` clauses: Each additional `~where` adds more AND conditions (they combine as AND)
  - **Value parsing rules:**
    - `null` and `undefined` are parsed as their literal values
    - `true` and `false` are parsed as booleans
    - Numbers (including decimals and negative) are parsed numerically
    - A long value written in digits is compared exactly, however long: `~where(name=224548634817670009)` matches that name and not `224548634817670018`, and `=~`, `>` and `<` follow. A short value in digits still compares as a number: `~where(name=19)` finds a product named `000000000000000019`
    - ISO 8601 dates (e.g., `2024-12-20T10:00:00Z`) are parsed as Date objects
    - Empty strings: use `field=` (nothing after `=`) to match empty string
    - Nested paths work as keys: `~where(addresses/main/countryCode=SE)`
    - A literal `~` in a value must be percent-encoded as `%7E` — a bare `~` ends the segment and starts an operator, except directly after `+ < - ~ = !` where it forms a two-character token (`=~`, `!~`, `+~`, …). See [Escaping a Tilde in an Operand](primitives.md#escaping-a-tilde-in-an-operand)
  - Date coercion: Date-time values on either side are compared as instants
- `~either(predicates)` - Filter by predicates (OR). See [`~either` below](#either-or-filtering) for details.

> **Tip:** for plain time-window reads (`timestamp > X`, `timestamp < X`, `timestamp >= X` with no other predicate), use [`/before/` or `/after/`](#time-relative-queries-before-and-after) instead. The path endpoints are index-backed; `~where` on a timestamp is a predicate scan.

**Filtering Examples:**

```bash
# Simple equality
GET /v1/products~where(status=Active)

# Not equals
GET /v1/products~where(status!=Discontinued)

# Includes: a part of a text, or an element of a list equal to the value
GET /v1/products~where(name=~Phone)
GET /v1/people~where(languages=~sv)          # languages=~s matches nothing

# A value in digits does not match a list of texts with =~ (gtin=~7312345000014 answers []),
# and = compares the whole list (gtin=7312345000014 matches only a gtin of ["7312345000014"]).
# To match one element, ask the list with ~any inside the predicate. Without a ~just(…) after it,
# each product in the answer carries one member more, "gtin~any(=7312345000014)": true:
GET /v1/products~where(gtin~any(=7312345000014))

# A list member that holds an element which meets a predicate (see ~any below)
GET /v1/products~where(labels~any(identifiers/com.example.labelId=sale))
GET /v1/products~where(prices~any(amount>500))

# Truthy check (field exists and is truthy)
GET /v1/products~where(hidden)

# Falsy check (Boolean false: null/undefined/false/0/empty string)
GET /v1/products~where(!hidden)

# Nested path filtering
GET /v1/people~where(addresses/main/countryCode=SE)

# Multiple conditions (AND)
GET /v1/products~where(status=Active,hidden=false)

# Chained where clauses (also AND)
GET /v1/products~where(status=Active)~where(hidden=false)
```

#### A predicate may open with its operator

A pipeline that has already narrowed to scalars has no member left to name. `/v1/people/*givenName` reads the member
from every element, so what reaches the filter is a collection of strings and `~where(givenName=Martin)` has nothing
to resolve. Write the comparison with nothing in front of it and it compares the value flowing into the operator:
`=Martin` is shorthand for `$this=Martin`, the long form.

```bash
# Every given name that is exactly "Martin"
GET /v1/people/*givenName~where(=Martin)

# Every one containing "Mar"
GET /v1/people/*givenName~where(=~Mar)

# Either spelling, each condition tested on its own
GET /v1/people/*givenName~either(=Jean,=Martin)

# How many of them are "Jean"
GET /v1/people/*givenName~count(=Jean)
```

Every comparison operator takes this form — `=`, `!=`, `>`, `<`, `>=`, `<=`, `=~` and `!~` — wherever a predicate is
accepted: `~where`, `~either`, `~count`, `~any`, `~first`, and the
[`while` expression](sync-webhooks.md#the-while-expression) of a sync webhook.

**On a collection of objects, keep naming the member.** `/v1/people~where(=Martin)` compares whole person objects
against a string, which nothing equals; `/v1/people~where(givenName=Martin)` is the request you want.

**Two edges.** `~where(=)` means "equals the empty string", the same reading `~where(name=)` has. A bare `!` is a
`400`: negation needs a path (`~where(!done)`), and `~where($this)` and `~where()` are the spellings for a truthiness
test on the piped value.

#### `~either` (OR filtering)

`~where(A,B,C)` keeps rows matching **all** predicates (AND). `~either(A,B,C)` keeps rows matching **any** predicate (OR). Both operators share the same predicate syntax — comparison operators (`=`, `!=`, `=~`, `!~`, `>`, `<`, `>=`, `<=`), truthy/falsy checks, nested paths, and value-parsing rules from [`~where`](#filtering) all apply identically.

**OR Filtering Examples:**

```bash
# Two-predicate OR on the same field (status in a set)
GET /v1/products~either(status=Active,status=Pending)

# OR across different fields (the case ~where cannot express)
GET /v1/products~either(status=Inactive,name=~Apple)

# Combined with ~where to express (A OR B) AND C
GET /v1/products~either(status=Inactive,name=~Apple)~where(name=~Pro)
```

**Precedence note.** When combining `~either` with `~where`, each operator is applied in URL order as an independent filter step. `~either(A,B)~where(C)` evaluates as `(A OR B) AND C` — **not** `A OR (B AND C)`. To express the latter, use two separate calls or restructure the predicates.

**Edge cases:**

- An empty predicate list (`~either()`) defaults to a truthy check on `$this` — keeps truthy values, drops falsy ones. Same default as `~where()`.
- On a single-unit target (not a collection), `~either` either lets the unit through or answers `null` (`200`), matching the pass/drop gate behaviour of `~where`.

**When to use which:**

| You want… | Use |
|---|---|
| All predicates must hold | `~where(A,B,C)` |
| Any predicate may hold (same or different fields) | `~either(A,B,C)` |
| Mixed: some AND, some OR | Chain them: `~either(A,B)~where(C)` for `(A OR B) AND C` |

#### `~any` (whether there is an element)

`~any` answers `true` where `~count` answers a number above zero, and `false` where it answers `0`. In parentheses it takes the predicates `~count` takes; several, separated by a comma, must all hold. `~any()` answers as `~any`.

```bash
GET /v1/products~any                              # true
GET /v1/products~any(name=nope)                   # false
GET /v1/products~any(status=Active,name=nope)     # false: both must hold
GET /v1/nope~any                                  # 404: no such collection

# On a list member of one element
GET /v1/products/com.example.sku=PHONE/prices~any
GET /v1/products/com.example.sku=PHONE/prices~any(amount>500)
GET /v1/products/com.example.sku=PHONE/gtin~any   # false on a product without a GTIN

# A predicate without a member name compares the element itself
GET /v1/products/com.example.sku=PHONE/gtin~any(=7312345000038)
```

**Inside `~where` it filters on a list member, on the server.** It stands where a count compared with zero stands:

| Filter | The same as | Selects |
|---|---|---|
| `~where(prices~any)` | `~where(prices~count>0)` | the products that have a price |
| `~where(!prices~any)` | `~where(prices~count=0)` | the products that have none |
| `~where(prices~any(amount>500))` | | the products that have a price above 500 |
| `~where(labels~any(identifiers/com.example.labelId=sale))` | | the products that carry the label |

```bash
GET /v1/products~where(labels~any(identifiers/com.example.labelId=sale))~just(name)
```

```json
[{"@type": "product", "name": "Phone Pro"}]
```

The same filter works on every list member: `~where(groups~any(…))` on trade relationships, `~where(sellers~any(…))` and `~where(buyers~any(…))` on prices, `~where(labels~any(…))` on people, companies and orders. Without a projection after it, each element of the answer carries one member more, named after the predicate (`"labels~any(identifiers/com.example.labelId=sale)": true`); `~just(…)` after the filter leaves it out.

Under an alias in `~just` it prints the boolean: `~just(fullName,hasLabel:labels~any)` answers `"hasLabel": true` or `false` for each person. The answer goes on as a boolean: `~any/str` is `"true"`.

**The predicate goes inside the parentheses.** `~where(gtin~any=7312345000038)` compares the boolean with the value and selects nothing (`[]`). Write `~where(gtin~any(=7312345000038))`.

**On one element `~any` is `true`, also for an element nobody has.** `GET /v1/products/com.example.sku=NOPE` answers `200` `null`, and one `null` is one thing: `…sku=NOPE~any` is `true` as `…sku=NOPE~count` is `1`. To ask whether an element is there, ask the collection: `GET /v1/products~any(identifiers/com.example.sku=NOPE)` answers `false`. With a predicate on one element it tells whether the element meets it: `<product>~any(status=Inactive)` is `false` for an active product.

**After `~entries` it tells whether an object holds a key.** An object is one thing, so `GET /v1/context/com.example.kiosk~any` is `true` for a panel without values as well; `GET /v1/context/com.example.kiosk~entries~any` is `false` for it.

A predicate on a member the type lacks is not refused: `~any(nosuch=1)` answers `false`, as `~count(nosuch=1)` answers `0`.

### Ordering & Pagination

> **Note:** the `/before/` and `/after/` time-relative endpoints return results in ascending `timestamp` order in mode `create`, so chaining `~orderBy(timestamp)` after them is redundant there: on the collections whose only mode is `create` (receipts, stock adjustments, the record collections), and on `/after(create)/` of the others. In mode `modify`, the default of trade orders and deliveries among others ([the mode table](#mode-parameter)), the answer is in order of the time each item was last modified, oldest change first. No member prints that time, and `timestamp` is the time of creation, so the list is not in `timestamp` order. Do not sort a feed of changes on `timestamp`: page it on `identifiers/key` as [Pulling Changes Without Losing Any](../guide/pulling-changes.md) does. For every other query — including `~where(timestamp...)` filters, plain collection listings, and any sort by a non-timestamp field — `~orderBy(...)` is still required when you want a specific order.

- `~orderBy(field)` or `~orderBy(field:desc)` - Order objects by selector value (single selector only; there is no compound sort, and a comma-separated multi-field sort key is a `400`). Any member the resource declares can be sorted on, including one that is empty on some or all items — see [what you can sort on](operators-catalog.md#orderbyselectordesc). The selector has to name a member: `$this` means the item itself, so `~orderBy($this)` is `~order` under another spelling and is a `400` over a collection of resources.
- `~order(asc)` / `~order(desc)` - Sort a collection of **scalars** by the items themselves — the operator for a string or number collection such as a person's `languages`, where there is no member to sort on. Over a collection of resources it is a `400` telling you to name one with `~orderBy` instead. `~order`, `~order()` and `~order(asc)` all mean the ascending default ([details](operators-catalog.md#orderascdesc)).
- `~take(N)` - Take first N items.
- `~skip(N)` - Skip first N items.
- `~first` - Return first item (reducer). Returns `null` if collection is empty.
- `~last` - Return last item (reducer). Returns `null` if collection is empty.
- `~count` - Return item count as number (reducer). Returns `0` for empty collections. The answer is the bare number (`156`), not an object. In `~just(name,assortment~count)`, without an alias, the number prints under the member's own name (`"assortment": 181`).
- `~any` - Return `true` where `~count` is above zero, else `false` (reducer). See [`~any`](#any-whether-there-is-an-element).

**Ordering Examples:**

```bash
# Ascending order (default)
GET /v1/products~orderBy(name)

# Descending order
GET /v1/products~orderBy(name:desc)

# Order by nested field
GET /v1/trade-orders~orderBy(customer/name)

# A collection of scalars has no member to sort on — use ~order, and keep the parentheses
GET /v1/people/{key}/languages~order(desc)     → ["sv","en"]

# Pagination: skip 20, take 10
GET /v1/products~skip(20)~take(10)
```

### Distinct
- `~distinct` - Deduplicate streams by value identity. Works on primitives (strings, numbers). For objects, use `~distinctBy`.
- `~distinctBy(selector)` - Deduplicate objects by selector value. Evaluates selector per item, drops subsequent duplicates.

**Distinct Examples:**

```bash
# Deduplicate objects by a field
GET /v1/products~distinctBy(status)

# Deduplicate objects by a nested field
GET /v1/trade-orders~distinctBy(customer/identifiers/key)
```

### Transformation
- `~map(mappedTypeName)` - Apply a registered mapped type by name.
  - **Mapped type lookup:** `~map(com.example.typeName)` looks up a mapped type with that exact name in `/mapped-types`. The name must match the `mappedTypeName` identifier.
  - **Field projection:** Use `~just(...)` for simple field selection, or create a mapped type when you need reshaping.
  - **Full guide:** See [Mapped Types](mapped-types.md) for body structure, selectors, aliasing, `$prior` aggregation, and X-Request-Map usage.
- `~flat` - Flatten nested arrays one level deep.
- `~entries` - Convert a keyed **object** to `{key, value}[]` entries. Add `~with(index)` for a 1-based position; a
  plain `~entries` carries no `index`. Over a *collection* it returns one empty wrapper per element and loses the data
  — see [`~entries`](operators-catalog.md#entries).
- `~array` - Build an array from the value piped into it **and/or** its arguments. A value gives `[value]`;
  nothing piped in (a directory such as the API root or `/v1`) gives `[]`; each argument — a resource selector
  or a single-quoted literal — contributes one more element in the order written. Spelled in full — there is no
  `~arr` alias: a misspelled operator is a `404` in the path of a request, and inside a selector it resolves
  silently to an empty value (see
  [gotcha 24](common-gotchas.md#24-a-misspelled-operator-is-a-404-in-the-path-of-a-request-and-silent-inside-a-selector)). See
  [`~array`](operators-catalog.md#array) for argument positioning and behaviour over a collection.
- `~typeless` - Set context flag to strip `@type` from output.
- `~join(separator)` - Join array elements to string; default separator is `,`. Inverse of the string split member `/={separator}`.
- `~toLower` - Convert string to lowercase; answers `null` for a value that is not a text.
- `~toUpper` - Convert string to uppercase; answers `null` for a value that is not a text.
- `~toString` - Convert a value to its text.
- `~repeat(N)` - Repeat input N times.

> **Operators also consume arrays produced by a path member.** Navigating to a string and splitting it with `/={separator}` yields a real `string[]`, so `~first`, `~last`, `~count`, `~take(N)`, `~skip(N)`, `~flat` and `~join(...)` all chain onto it — `name//=%20~last` keeps the part after the last space. Percent-encode a separator that the surrounding syntax already uses (`%2F` for `/`, `%3F` for `?`, `%20` for a space). An operator does not chain onto a separator that ends in `-`: write `~with(parts:name//=-)/parts~last`. See [Splitting a String into an Array](primitives.md#splitting-a-string-into-an-array).

---

## Star Segments

A path segment that begins with `*` reads the rest of the segment on each part of the value before it. `*<segment>` is written in a URL and in every selector: an operator argument, a mapped type's body. What the parts are depends on the value.

### On a list

The parts are the elements, and the answer is a list with one entry for each:

```bash
GET /v1/people~take(2)/*fullName
```

```json
["Carl Shade", "Jean Globe"]
```

An element the segment reads nothing on gives `null`: `/v1/people~take(2)/*nosuch` answers `[null, null]`. An operator after the segment applies to the list (`/v1/people/*givenName~where(=Martin)`, `~count(=Jean)`, `~any(=Martin)`). `/v1/trade-orders/*items~flat` collects a list member of every element into one list: without `~flat` the answer holds one list for each order.

A write through the segment writes each element. This sets the family name of every person the filter selects, and answers the values written:

```bash
PUT /v1/people~where(identifiers/com.example.personId)/*familyName
"Stone"
```

```json
["Stone", "Stone"]
```

### On an object

The parts are the members the object shows at that point. The answer is an object with the same names in the same order, without `@type`:

```bash
GET /v1/people/com.example.personId=anna/*length
```

```json
{"identifiers": null, "fullName": 9, "givenName": 4, "familyName": 4}
```

- **A member the segment reads nothing on is kept as `null`.** `length` of a text is its number of characters and of a list its count; of an object it is `null`, as for `identifiers` above.
- **The members are chosen before the star.** `~just(…)` names them and sets their order, `~with(…)` adds, `~without(…)` takes out, `~withAll` shows all:

  ```bash
  GET /v1/people/com.example.personId=anna~just(givenName,fullName)/*length
  ```

  ```json
  {"givenName": 4, "fullName": 9}
  ```

- **Under `identifiers` the members are the keys the object holds.** `GET /v1/people/com.example.personId=anna/identifiers/*length` answers `{"key": 32, "com.example.personId": 4}`.
- **On an object of objects it reads each of them.** `GET /v1/trade-relationships/com.example.relId=TR-1~just(supplierAgent,customerAgent)/*name` answers `{"supplierAgent": "Shade AB", "customerAgent": "Ryley Breitenberg"}`, and a star segment after it reads each value again (`/*identifiers/*key`).
- **What follows reads the answer as a whole.** A plain segment reads a member of it: `/*length/fullName` is `9`. An operator applies to the one object: `/*length~count` is `1`, `/*length~just(fullName)` is `{"fullName": 9}`, and `/*length~entries` lists the members as entries.
- **Every segment after a star on an object answers `200`.** `GET /v1/people/com.example.personId=anna/*nosuch` answers `{"identifiers": null, "fullName": null, "givenName": null, "familyName": null}`, not a `404`: look at the values. An object that shows no member answers `{}`.
- **It is read only.** `PUT`, `PATCH`, `POST` and `DELETE` through it answer `400` and change nothing:

  ```json
  {
    "@type": "bad request",
    "error": "The request was invalid and could not be processed.",
    "details": "A path that reads '*<segment>' on the members of an object is read only: '/v1/people/com.example.personId=anna/*length'"
  }
  ```

  In the return path of a write it is read: `PATCH /v1/people/com.example.personId=anna/@/*length` with `{"givenName": "Annie"}` writes the name and answers `{"identifiers": null, "fullName": 10, "givenName": 5, "familyName": 4}`.

On a config panel whose values are objects, the star reads one member of each, and `~entries~any` tells whether any of them has it. With a panel `com.example.kiosk` that holds `{"se": {"sv": "Hej", "en": "Hello"}, "no": {"en": "Hello"}}`:

```bash
GET /v1/context/com.example.kiosk/*sv                       # {"se": "Hej", "no": null}
GET /v1/context/com.example.kiosk/*sv~entries~any(value)    # true: one of them has "sv"
GET /v1/context/com.example.kiosk/*fi~entries~any(value)    # false
GET /v1/context/com.example.kiosk/*fi~entries~any           # true: "se" and "no" are kept, as null
```

### In an operator argument

`~with(lengths:*length)` adds the answer under the alias:

```bash
GET /v1/people/com.example.personId=anna~with(lengths:*length)
```

```json
{
  "@type": "person",
  "identifiers": {"@type": "common identifiers", "key": "…", "com.example.personId": "anna"},
  "fullName": "Anna Lind",
  "givenName": "Anna",
  "familyName": "Lind",
  "lengths": {"identifiers": null, "fullName": 9, "givenName": 4, "familyName": 4}
}
```

`~just(x:*length)` answers `"x": {}`: `~just` empties the selection first, so the star has no member left to read. Write `~with(x:*length)`.

### Where it is not there

- On a scalar: `GET /v1/people/com.example.personId=anna/fullName/*length` is `404`.
- On an element nobody has: `GET /v1/people/com.example.personId=nobody/*length` is `404`.
- On a directory: `GET /v1/*count` and `GET /v1/config/*count` are `404`.
- A bare `*` is no star segment on an object: `GET /v1/people/com.example.personId=anna/*` answers as the person does.

---

## Parameter Rules

**Argument-taking operators** — write them with an argument:
- `~where(...)`, `~either(...)`, `~with(...)`, `~without(...)`, `~just(...)`, `~simpleJust(...)`
- `~order(...)`, `~orderBy(...)`, `~distinctBy(...)`
- `~map(...)`, `~join(...)`, `~take(...)`, `~skip(...)`, `~repeat(...)`, `~array(...)`

**Parameterless operators** — write them bare:
- `~withAll`, `~first`, `~last`, `~count`, `~any`, `~distinct`
- `~flat`, `~entries`, `~typeless`
- `~toLower`, `~toUpper`, `~toString`, `~metadata`

What empty parentheses do depends on the operator and on what it is applied to:

| Operator | `()` on one value (an object or a text) | `()` on a collection |
|---|---|---|
| `~first()`, `~last()`, `~count()`, `~any()` | As the bare operator | As the bare operator |
| `~distinct()`, `~typeless()`, `~withAll()`, `~toLower()`, `~toUpper()`, `~toString()` | As the bare operator | `200 null` |
| `~metadata()` | As the bare operator | As the bare operator |
| `~entries()` | `200 null` | `200 null` |
| `~flat()` | `404` | `404` |

An argument in the parentheses of `~toLower`, `~toUpper`, `~toString` or `~metadata` indexes the answer: `name~toUpper(1)` answers `"N"` for "Anchor bolt", and `~metadata(type)` answers what `~metadata/type` answers. `<one object>~typeless(1)`, `~withAll(1)` and `~distinct(1)` are a `404`.

> **`~first`, `~last`, `~count` and `~any` do take one thing in parentheses: a predicate.** `~count(=Jean)` counts only the items
> matching it ([predicate syntax](#a-predicate-may-open-with-its-operator)), and `~last(name=Widget)` answers the last
> item with that name. `~first(1)` and `~last(1)` are therefore filters that match nothing, and answer `null`;
> `~any(1)` answers `false`.

> **The parentheses are not what decides anything in the first list — the argument is.** A bare operator and one with
> empty parentheses mean the same request, so `~where` and `~where()` are identical. Five of them refuse to run
> without an argument, and the message names the operator and the shape it wants:
>
> ```
> GET /v1/products~take        → 400  Operator 'take' requires an argument — write '~take(<number>)'.
> GET /v1/products~orderBy     → 400  Operator 'orderBy' requires an argument — write '~orderBy(<resource selector>)'.
> GET /v1/products~distinctBy  → 400  ... '~distinctBy(<resource selector>)'.
> GET /v1/products~map         → 400  ... '~map(<namespaced key>)'.
> GET /v1/receipts~first~renderTemplate → 400  Operator 'renderTemplate' requires an argument — write '~renderTemplate(<render template parameters>)'.
> ```
>
> **The rest answer `200` and run with no argument at all**, which for a filter or a projection means it does nothing
> — or, in the case of `~just`, removes everything:
>
> ```
> GET /v1/products~where~count    → 156   the whole collection, unfiltered
> GET /v1/products~just~take(2)   → [{"@type":"product"},{"@type":"product"}]
> ```
>
> So a missing argument is not something you can rely on the status code to catch. `~order`, `~join` and `~array` are
> the ones where the no-argument default is genuinely useful — `~order` sorts ascending, `~join` joins on `,`, and
> `~array` wraps the piped value. For the second list, where empty parentheses change the answer on some targets (the
> table above), see
> [gotcha 9](common-gotchas.md#9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error).

---

## Query Parameter Equivalents

Standard query parameters are translated to operators:

| Query Parameter | Operator Equivalent | Example |
|-----------------|---------------------|---------|
| `limit=N` | `~take(N)` | `?limit=10` → `~take(10)` |
| `offset=N` | `~skip(N)` | `?offset=20` → `~skip(20)` |
| `fields=a,b` | `~just(a,b)` + `~simpleJust(a,b)` | `?fields=prices,categories` → `~just(prices,categories)~simpleJust(prices,categories)` |
| `fields=all` | `~withAll` | `?fields=all` → `~withAll` |
| `orderby=field` | `~orderBy(field)` | `?orderby=name` → `~orderBy(name)` |
| `orderby=field:desc` | `~orderBy(field:desc)` | `?orderby=name:desc` → `~orderBy(name:desc)` |

**`orderby`, `limit`, `offset`, `after` and `format` may each be given once.** A request repeating one of them is a
`400` naming the parameter and the count. Repeated `fields` and repeated filters are unaffected and repeat — see [Repeated query parameters](pagination.md#repeated-query-parameters).

**`format=` is reserved and not implemented.** It is not a way to choose a response format, and no value works — `?format=json`, `ndjson`, `csv`, `txt`, `html` and anything else are all **404**. Being reserved is what makes it a 404 rather than a filter: an unrecognised parameter falls through to a `~where` clause (see below), while `format=` is rewritten to `~format(...)`, an operator that does not exist. The rewrite is visible in the 404's own `url` field, which is the only thing distinguishing it from any other unknown-operator 404:

```jsonc
GET /v1/products?format=csv&limit=1
→ 404 {"@type": "not found",
       "error": "The requested resource was not found.",
       "url": "/v1/products~format(csv)~take(1)"}   // ← the rewrite
```

Choose a response format with the `Accept` header instead — see [Response Formats](overview.md#response-formats-accept-header). A declared file extension on the last path segment selects one too (`/v1/products.csv`) — see [Format by path suffix](overview.md#format-by-path-suffix).

**Fields edge cases:** `fields=none` maps to `~just()` with empty args. `fields=all,extra` emits `~withAll` and `~with(extra)`. `fields=default` is a no-op.

**Multiple `where` clauses:** Each non-reserved query parameter becomes a `~where` clause. Repeating the same key (e.g., `?status=Active&status=Pending`) produces multiple `~where` clauses that combine as AND.

**A parameter that no type declares is refused.** A query parameter that is no operator is a filter, and a filter key that no type of the collection declares answers `400`, on a collection and on one object:

```jsonc
GET /v1/products?nosuchparam=1
GET /v1/products/com.example.sku=SKU-001?nosuchparam=1
→ 400 {"@type": "bad request",
       "error": "The request was invalid and could not be processed.",
       "details": "Invalid where key 'nosuchparam': field not found"}
```

A declared member filters: `?status=Inactive&fields=name`. The rules for what a filter key may be are in the [`~where` notes](operators-catalog.md#wherepredicates).

**Query parameter canonical order:** Query parameters are normalized into operators in a fixed order regardless of their position in the URL:

```
format → where → orderBy → fields → skip → take → simpleJust
```

Sorting (`orderBy`) is applied **before** pagination (`skip`, `take`), ensuring consistent page boundaries when sorting and paginating collections. This matches the recommended path operator order where sorting comes before pagination.

---

## Operator Application Order

Operators are applied in the order they appear in the URL. Think of `~` as a pipe operator: each step consumes the output of the previous step.

**Recommended sequence** (for predictable results):

1. **Filtering** (`~where`) — narrow down the result set
2. **Sorting** (`~orderBy`) — order the filtered results
3. **Field selection** (`~just`, `~without`, `~simpleJust`) — choose which fields to include
4. **Expansion** (`~with`, `~withAll`) — expand non-essential fields
5. **Pagination** (`~skip`, `~take`) — slice the final result set

This sequence is recommended because:
- Filtering before pagination ensures you get the right items
- Sorting before pagination ensures consistent page order
- Pagination at the end avoids unexpected results from filtered/sorted subsets

### Limiters stop the scan early

A chain is evaluated lazily: items are pulled through it one at a time, and a **limiter** — `~take(N)` or `~first` — stops pulling as soon as it has what it asked for. Everything upstream of the limiter, including the `~where` predicate and any per-element subqueries it evaluates, simply never runs against the rest of the collection.

```bash
# Stops at the tenth match, however large the collection is
GET /v1/products~where(status=Active)~take(10)

# Stops at the first match
GET /v1/products~where(gtin~any(=7312345678909))~first

# Stops after N + M items
GET /v1/products~skip(100)~take(50)
```

`limit=N` is normalized to `~take(N)` and behaves identically, and query parameters are always appended *after* path operators — so `/v1/products~where(status=Active)?limit=10` is the same chain as the first example above.

**Order is literal — put the filter first.** `~` is a pipe, and the pipeline does exactly what you wrote, in the order you wrote it. A limiter placed before the filter truncates the collection first and then filters the survivors, which is almost never what was meant:

```bash
# RIGHT - "the first active product"
GET /v1/products~where(status=Active)~take(1)

# WRONG - "take the first product, then check whether it happens to be active"
#         Returns [] whenever the very first product isn't active.
GET /v1/products~take(1)~where(status=Active)
```

**Draining operators still see everything.** `~count`, `~last` and `~orderBy` cannot answer their question without consuming the whole stream, so a limiter placed after one of them does not save any work:

- `~where(...)~count` counts every match — that is the point of the operator.
- `~orderBy(name)~take(10)` sorts the entire collection before slicing. You cannot know the alphabetically-first ten rows without looking at all of them. If you only need *some* ten rows rather than the *top* ten, drop the `~orderBy` and the request short-circuits.
- `~last` walks to the end of the stream. On a sorted collection, `~orderBy(field:desc)~first` answers the same question and stops at the first item.

### A skip is only cheap while nothing filters, sorts or projects before it

This is about cost only: the answers are the same.

**`~skip(N)` walks past the first N records without building them — but only when it is reading the collection itself.** Nothing may filter, sort or project in front of it:

```bash
# Cheap: the 1000 skipped records are stepped over, only the 10 returned ones are built
GET /v1/people~skip(1000)~take(10)

# Not cheap, and cannot be: skip counts positions among the *matches*
GET /v1/people~where(nationality=SE)~skip(1000)~take(10)

# Not cheap either: the sort has to see every record before it knows what sits at position 1000
GET /v1/people~orderBy(name)~skip(1000)~take(10)

# Not cheap: the projection is applied to every record it reaches, skipped ones included
GET /v1/people~just(name)~skip(1000)~take(10)
```

The first two exceptions are inherent, not incidental. `~skip` counts positions in whatever sequence reaches it, so after a `~where` it is counting *matches* — and establishing that an earlier record matches means reading that record. A `~orderBy` has to consume the whole collection before it can order it, which is the same [draining](#limiters-stop-the-scan-early) behaviour that stops a limiter after a sort from short-circuiting.

The third is a matter of where you write the projection, and it is the one that costs people the win by accident. `~just(...)` fans out over every element that reaches it, so a projection ahead of the skip is applied to the records you are throwing away. Written after the skip it is applied to the ten you keep:

```bash
# Cheap — project the page, not the collection
GET /v1/people~skip(1000)~take(10)~just(name)
```

**`?fields=` cannot express that order, so it always pays the full cost.** `?offset=1000&limit=10` on its own is the cheap shape — the two parameters normalize to `~skip(1000)~take(10)`. But `?fields=name` normalizes to a `~just(name)` placed *ahead* of the skip under the [canonical order](#query-parameter-normalization), and there is no query-parameter spelling that puts it after. `orderby=` and any filter parameter (`?status=Active`) sit ahead of the skip in that same order and cost the win too. If you want a projected page at offset cost, write the operators by hand:

| Request | Cost |
|---------|------|
| `?offset=1000&limit=10` | Cheap |
| `?fields=name&offset=1000&limit=10` | Full — `~just` runs ahead of the skip |
| `~skip(1000)~take(10)~just(name)` | Cheap — same response as the row above |

**It does not make deep offsets cheap — it makes the offsets you already use cheaper.** The request still asks the collection for N + M records either way; what dropped is how much work each skipped record costs. The cost of a page is still proportional to how far into the collection it starts, so the standing advice is unchanged: for a large export, page with a cursor or a time window rather than a growing offset ([pagination](pagination.md#choose-a-pagination-approach)). Treat this as a discount on the pattern you already have, not as a reason to move to it.

Two smaller points:

- **Member and relation collections skip just as cheaply.** `GET /v1/products/com.example.sku=ABC/categories~skip(2)` behaves like a top-level collection.
- **Skipping past the end is an empty result, not an error.** `~skip(5000)` on a collection of 300 returns an empty collection: `[]` in JSON, and no output at all in the line-oriented formats — `204 No Content` buffered, `200` with an empty body when [streamed](../features/streaming.md).

---

## Evaluation Notes

- Operators are applied in URL order (pipe semantics). The recommended sequence is filtering → sorting → field selection → expansion → pagination.
- `~where`, `~either`, `~orderBy`, `~distinctBy`, `~with`, `~just` evaluate selectors (same selector language as mapped types).
- `~map` resolves a mapped type by name and strips `@type` annotations from output.
- `~map` always returns one result per source item. For single-result aggregation from a collection, use an array-body mapped type ending with `"~first"` and reference the collection via `$prior`.

> **Note:** `"~first"` as the last step answers the first entry: one object where the answer would be a list. Without it the answer is a list with one entry for each element. See [Mapped Types → Array Body (Pipeline)](mapped-types.md#array-body-pipeline).
- Comparisons in `~where` and `~orderBy` use numeric comparison for numeric values.

---

## Time-relative queries (`/before/` and `/after/`)

**Recommended for any time-window query on these collections.** Several collections expose path-style time filters that are the canonical way to read items by timestamp. They are index-backed (single-pass on the time field with no offset growth between pages), where `~where(timestamp>...)` falls back to a generic predicate scan that becomes progressively more expensive as page offsets grow on large collections. Use `~where(timestamp...)` only when you need to combine the time predicate with a non-time condition the path endpoint cannot express. The pattern is:

```
/v1/{collection}/{before|after}[(create|modify)]/{timestamp}
```

`{timestamp}` is a date-time text; ISO 8601 (`2025-02-01T00:00:00.000Z`) is recommended. A time that does not parse answers `200 null` (`/v1/receipts/after/not-a-time`).

### Relative timestamps

Instead of an absolute timestamp you can write an offset from *now*: `-=` subtracts, `+=` adds.

**The leading number is hours.** The full form is `-=h[:m[:s[.ms]]]`, so every field you leave off defaults to zero:

| Written | Means |
|---|---|
| `-=1` | 1 hour ago |
| `-=24` | 24 hours ago |
| `-=168` | 1 week ago |
| `-=0:30` | 30 minutes ago |
| `-=0:0:30` | 30 seconds ago |
| `+=48` | 48 hours from now |

```bash
GET /v1/receipts/after/-=24
GET /v1/receipts/after/-=0:30~take(100)
```

> **Watch the magnitude.** Because the unit is hours, a number that looks like a day count is not one: `-=2000` is 2000 hours — about 83 days — not 2000 days and not 2000 minutes. This is a common source of accidentally enormous windows in a polling job. If you mean 30 days, write `-=720`.

### Polling efficiently

For an incremental sync, keep the **start time of each pull** in your own state store and ask for a **tight** window each time, rather than a fixed generous lookback:

```bash
# Good: the last pull started at 10:03:00.124Z — ask from that start minus a 60 s overlap,
# and page the window to its end (X-Cursor-Next until X-Has-More: false)
GET /v1/trade-orders/after/2025-02-01T10:02:00.124Z?orderby=identifiers/key&limit=100

# Wasteful: re-reads ~83 days of history on every poll, then throws almost all of it away
GET /v1/trade-orders/after/-=2000?orderby=identifiers/key&limit=100
```

A `~take(500)` on the end of the window is not a page: it cuts the window at 500 and gives no way on to the rest. The paged walk is in [Pulling Changes Without Losing Any → Page the window to its end](../guide/pulling-changes.md#step-3--page-the-window-to-its-end).

**Pull with an overlap, and deduplicate.** The timestamp a record carries is the start of the transaction that wrote it, not the moment the record became readable, and a record can be read only after that transaction has committed: a fraction of a second later on a quiet server, seconds under load. A pull that asks for the records after its own last start, or after the last record it saw, therefore misses, for good, every record whose transaction began before that point and committed after it. Ask from the last pull's start minus a margin that covers the server's longest transaction (60 s is a safe default), page the window with `?orderby=identifiers/key&limit=100` and `X-Cursor-Next` ([Cursor pagination](pagination.md#cursor-pagination)), and deduplicate by `identifiers/key`. Sort the walk on `identifiers/key` and not on `timestamp`: elements written in one request share a timestamp, and a page that ends between two of them answers `X-Has-More: true` without an `X-Cursor-Next`, so the rest of the window cannot be reached. The same window applies to a [sync webhook](sync-webhooks.md) whose `in` selection is keyed on `{api/v1/context/webhook/lastStart}`, the start of its last successful run. A receipt is placed differently: by its own `timestamp`, the time of the sale given when it is imported, not by when it was written: a receipt imported with a sale time older than the window is not in it, whatever the overlap.

The whole loop, request by request, is in [Pulling Changes Without Losing Any](../guide/pulling-changes.md).

A limiter such as `~take(500)` short-circuits the pipeline ([details](#limiters-stop-the-scan-early)), so an oversized window does not make the *response* larger — but the endpoint still has to walk the records that fall inside the window in order to return them in time order. The width of the window, not the size of the page, sets the floor on what the request costs. A five-minute poll should ask for roughly five minutes of data (plus whatever overlap you want for safety), not for the last three months.

### Mode parameter

The optional `(create)` or `(modify)` qualifier between the operator name and the slash selects which time field is filtered:

| Mode | What it filters on |
|---|---|
| `(create)` | The time the underlying event happened (when the order was placed, the receipt was rung up, the stock movement was recorded). |
| `(modify)` | The time the resource last changed. A trade order's modify time is moved by a line added, a line's price changed and a line removed, by `tryApprove`, `tryCancel` and `tryFulfill`, by `changeDeliveryAddress` and `changeInvoiceAddress`, and by `createPayment` on a `Committed` order. A write of the order's dates, its references, its notes or `supplierConfirmed` does not move it, and neither does a date or a note written on one of its lines ([gotcha 128](common-gotchas.md#128-a-write-of-an-orders-dates-or-references-alone-does-not-move-it-in-after)). On other collections, check for the members your integration follows that a write to them brings the resource back. |
| _(omitted)_ | The collection's default — `(modify)` for resources that record a last-modified time, `(create)` otherwise. |

The collections that support the pattern, and the modes each one accepts, are:

| Collection | Default | Also accepts |
|---|---|---|
| [`/v1/trade-orders`](../guide/examples/orders.md#time-relative-queries) | `modify` | `create` |
| [`/v1/trade-relationships`](../guide/examples/orders.md#trade-relationships--time-relative-queries) | `modify` | — |
| [`/v1/agents/{id}/customerRelations`](resource-patterns.md#time-relative-queries-on-agent-sub-collections) | `modify` | — |
| [`/v1/agents/{id}/supplierRelations`](resource-patterns.md#time-relative-queries-on-agent-sub-collections) | `modify` | — |
| [`/v1/shipment-orders`](../guide/examples/orders.md#shipment-orders--time-relative-queries) | `modify` | `create` |
| [`/v1/payment-orders`](../guide/examples/orders.md#payment-orders--time-relative-queries) | `modify` | `create` |
| [`/v1/stock-counts`](../guide/examples/inventory.md#stock-counts--time-relative-queries) | `modify` | `create` |
| `/v1/deliveries` | `modify` | `create` |
| `/v1/returns` | `modify` | `create` |
| [`/v1/stock-transfers`](../guide/examples/inventory.md#stock-transfers--time-relative-queries) | `create` | — |
| [`/v1/stock-adjustments`](../guide/examples/inventory.md#stock-adjustments--time-relative-queries) | `create` | — |
| [`/v1/trade-records`](trade-records.md#time-relative-queries) | `create` | — |
| [`/v1/receipts`](receipts.md#beforeafter-timestamps) | `create` | — |
| [`/v1/z-reports`](../guide/examples/pos.md#z-reports--time-relative-queries) | `create` | — |
| `/v1/x-reports` | `create` | — |
| `/v1/payment-records`, `/v1/shipment-records` | `create` | — |
| `/v1/picking-orders`, `/v1/picking-records` | `create` | — |
| `/v1/pos-slips`, [`/v1/pos-audit-events`](pos-audit.md#pos-audit-events) | `create` | — |
| `/v1/stock-transactions`, `/v1/stock-count-records`, `/v1/stock-transfer-records`, `/v1/stock-revaluations` | `create` | — |
| [`/v1/cash-float-slips`](cash.md#cash-float-slips), [`/v1/cash-transfers`](cash.md#reading-by-time) | `create` | — |
| `/v1/message-deliveries`, `/v1/notification-skipped-events` | `create` | — |
| `/v1/wallet-liability-records` | `create` | — |

Asking for a mode the collection does not accept returns a `404` whose `details` lists the modes that collection does accept — `Supported modes: create`, for instance. A collection that records no last-modified time accepts `create` and nothing else. `/v1/trade-records` is the exception to the `details`: its `after(modify)` and `before(modify)` answer a plain `404`. A collection without the routes answers a plain `404` (`/v1/products/after/<time>`).

```jsonc
GET /v1/receipts/after(modify)/2026-02-01T00:00:00Z
→ 404 {"@type": "not found",
       "error": "The requested resource was not found.",
       "details": "Supported modes: create"}
```

### Inclusivity and chaining

`/after/{timestamp}` answers the items after the time and `/before/{timestamp}` the items before it. Do not build on what happens to an item stamped exactly at the time, or within a few milliseconds of it: the boundary is not the same on every collection. Pull from a little before the last time seen, and drop repeats by `identifiers/key`.

What was measured, and is not promised: an item stamped at exactly the given time is in neither answer. In mode `modify`, a trade order and a stock count were left out of `/after/` and of `/before/` at their own modify time, and at no other. In mode `create`, a receipt, a Z report and a stock count were left out of both over a few milliseconds around their time: `/after/` left the item out from one millisecond before it, and `/before/` did not answer it until two milliseconds after it. So two windows that meet at one instant, `/before/T` and `/after/T`, can both miss an item stamped at or beside `T`: let the windows overlap.

Results are returned as an ordinary collection, so any operator can be chained: `~orderBy(...)`, `~take(N)`, `~skip(N)`, `~with(...)`, `~just(...)`, `~map(...)`. To page a window, see [`pagination.md`](pagination.md#cursor-pagination) for the `after` cursor token and [Pulling Changes Without Losing Any](../guide/pulling-changes.md) for the walk.

---

## Performance Considerations

- **Always prefer `/before/{ts}` and `/after/{ts}` over `~where(timestamp>{ts})` / `~where(timestamp<{ts})`** on any collection that supports them — see [Time-relative queries](#time-relative-queries-before-and-after) for the full list. The path endpoints use the collection's time index and stay linear in the number of returned rows; `~where` on a timestamp is a predicate scan and becomes the dominant cost on large datasets. Use `~where(timestamp...)` only when you must combine the time predicate with a non-time condition the path endpoint cannot express.
- **Put `~where` before `~take`/`~first`.** A limiter stops the scan as soon as it is satisfied, so `~where(...)~take(10)` costs ten matches rather than a whole collection — see [Limiters stop the scan early](#limiters-stop-the-scan-early). Written the other way round the query is also *wrong*, not just slow.
- Use `~with`/`~just` to limit output and avoid expanding expensive relations.
- `~orderBy` collects all items into memory before sorting—not suitable for very large collections, and it defeats the short-circuit above because a limiter after it still waits for the full sort.
- `~count` and `~last` also consume the entire stream by definition. Where a `~first` on a sorted collection answers the same question, prefer it.
