# Operator Catalog

A complete reference of all CommerceOS API operators.

> **Quick Reference:** See [`operators.md`](operators.md) for usage patterns and recipes, or [`../guide/examples.md`](../guide/examples.md) for practical curl examples.

---

## Table of Contents

1. [Public Operators (URL-Pipeable)](#public-operators-url-pipeable)
2. [Query Parameter Equivalents Reference](#query-parameter-equivalents-reference)
3. [Query Parameter Normalization](#query-parameter-normalization)
4. [Related](#related)

---

## Public Operators (URL-Pipeable)

These operators can be used directly in URLs via the `~` syntax. Think of them as pipe operators: each step consumes the output of the previous step.

**Example:** `GET /v1/products~where(status=Active)~orderBy(name)~take(10)`

---

### Projection Operators

#### ~with(selectors)

Include additional non-essential fields on each object.

**Signature:** `~with(selector1,selector2,...)`

**Example:**
```
GET /v1/products~with(prices,categories)
```

**Query param equivalent:** `?fields=default,prices,categories`

**Notes:**
- Selectors support nested paths: `~with(items~with(product))`
- Multiple fields are comma-separated
- Use for expanding relations without fetching all fields
- **A name the resource does not declare comes back as `null` rather than as an error**, so `"X": null` is not evidence that `X` exists. Same for `~just`. A `~where` predicate on such a name is refused with `400`. To settle it, [sort on the name](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists)
- A selector may be a single-quoted **string literal**, optionally continued with a `/` member chain or a `~` pipe: `~with(source:'catalog'/upper)`. A literal that holds `,` or `&` cannot be written inside `~with(…)`: the argument list is split at the character, bare or percent-encoded. Percent-encode `?` as `%3F` inside the quotes. See [String Literals as a Starting Point](primitives.md#string-literals-as-a-starting-point)

---

#### ~withAll

Include all fields on each object (expands all non-essential fields). It applies to the object or the collection it follows, not to the objects inside: an order's lines, a receipt's lines and a stock place's children are answered in their plain read. Name their members (`~with(items~with(discounts))`) or apply the operator at their path (`…/items~withAll`). `?fields=all` behaves the same.

**Signature:** `~withAll` (no parameters)

**Example:**
```
GET /v1/products~withAll
```

**Query param equivalent:** `?fields=all`

**Notes:**
- May be expensive for resources with many relations
- Prefer `~with(...)` for targeted expansion
- **It is not a member list.** A declared member the object leaves empty is omitted rather than returned as `null`, so a member's absence here says something about that object, not about the resource ([why this matters](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists))

---

#### ~without(selectors)

Exclude specified fields from each object.

**Signature:** `~without(selector1,selector2,...)`

**Example:**
```
GET /v1/products~without(gtin,status)
```

**Notes:**
- Useful for leaving members out of the answer
- Works on default fields and expanded fields
- **A name the resource does not declare is a silent no-op**, so a typo ships the very field you meant to drop — for the example above, `status` is still in the response and nothing says so:
  ```
  GET /v1/products~without(status)~take(1)       # status is gone
  GET /v1/products~without(statuS)~take(1)       # status is still there; 200, no error
  GET /v1/products~without(nosuchfield)~take(1)  # unchanged
  ```
  [`~orderBy` is the test](#orderbyselectordesc) for whether the name exists; [`~where`](#wherepredicates) and [`~distinctBy`](#distinctbyselector) refuse an unknown name with `400` too
- **A nested path removes its first segment, not its leaf.** `~without(identifiers/com.example.sku)` drops the entire `identifiers` object — the primary `key` with it — and it does so whether or not that identifier exists. There is no *path* spelling that keeps part of a nested object: the projections all act on the root ([details](#orderbyselectordesc)), so `~just(name,identifiers/key)` does not give you a trimmed object either; it returns the key hoisted under the name `identifiers`
- **Nesting the operator does keep the rest.** Write `~without` inside the projection instead of writing a path, and it acts on the nested object rather than on its root:
  ```
  GET /v1/products~just(name,identifiers~without(com.heads.id))~take(1)
  → [{"@type":"product","name":"1 kr",
      "identifiers":{"@type":"common identifiers","key":"5347b808…"}}]
  ```
  One identifier dropped, the rest kept — primary `key` included. The same nesting works under `~with` (leaving the rest of the default representation intact), under an alias (`ids:identifiers~without(...)`), and composed with itself. It is not specific to `identifiers`: a `localized text` member trims the same way, so `~just(name,receiptText~without(sv-SE))` comes back carrying the `en-US` entry and nothing else
- **Put the nesting inside `fields=`, not alongside it.** A `fields=` list re-projects the member whole, so it undoes a narrowing written as a path operator — `~with(identifiers~without(com.heads.id))?fields=name,identifiers` brings `com.heads.id` back. That is [`fields=` deciding the response shape](#justselectors) working as documented, and it is silent. Write `?fields=name,identifiers~without(com.heads.id)` instead, or send no `fields=` at all
- **A nested name is no better validated than a top-level one**, and on the construction above that costs something concrete: `identifiers~without(com.heads.seedId)` — one character of case — is a `200` that ships the internal identifier you were stripping for a partner. An invented namespaced name, and a locale spelled with the wrong case, are the same silent no-op. The keep-only form is the safer one for a partner feed: `identifiers~just(key,com.example.partnerId)` ships nothing you did not name — see the [`~just` notes](#justselectors)

---

#### ~just(selectors)

Include only the specified fields; clears all other fields first.

**Signature:** `~just(selector1,selector2,...)`

**Example:**
```
GET /v1/products~just(name,status)
```

**Query param equivalent:** `?fields=name,status` (note: also applies `~simpleJust`)

**Notes:**
- Clears existing subunits before applying
- Use for strict whitelisting of fields
- `~just()` with empty args returns minimal object
- A name the resource does not declare is projected as `null` rather than rejected — see the [`~with` note](#withselectors)
- **On an open object it is exhaustive: it answers only what it names.** Nested inside another operator it behaves on an `identifiers` node, a `localized text`, a config panel or a key-value document as on an ordinary object — the keys you do not name are left out. A name the object does not carry comes back as `null` on a `localized text`, a config panel or a key-value document, and is left out on an `identifiers` node:
  ```
  GET /v1/products~with(identifiers~just(key))~take(1)
  → "identifiers":{"@type":"common identifiers","key":"5347b808…"}                                   # external identifiers left out
  GET /v1/products~with(identifiers~just(com.heads.id))~take(1)
  → "identifiers":{"@type":"common identifiers","com.heads.id":"1 SEK"}                           # key left out
  GET /v1/products/{key}/identifiers?fields=none
  → {"@type":"common identifiers"}
  GET /v1/config-panels/com.example.carrier/title~just(en-US)
  → {"@type":"localized text","en-US":"Configuration for Example Carrier"}                             # sv-SE left out
  GET /v1/context/kv/com.example.settings/doc~just(a,zz)
  → {"a":1,"zz":null}                                                                                 # zz was never written
  ```
  So `~just(key)` on `identifiers` is the way to read a record without its external identifiers, and `fields=none` on the node is `@type` alone. An unknown name under `identifiers` [leaves nothing behind](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists): `identifiers~just(com.heads.seedId)` — one character of case — answers `{"@type":"common identifiers"}`, the same answer as for a well-formed key no record carries: the identifier you meant is gone and no member says so. `receiptText~just(sv_SE)`, `~just(zz-ZZ)` and `~just(de-DE)` (a typo, no such locale, a real locale with no translation) all answer `200` with a `null` under the name echoed. `~with`, `~without` and `fields=all` are unchanged: [`~without`](#withoutselectors) drops the key you name and keeps the rest. A value that renders without a `@type` — `instanceProperties`, `{"currencyCode":"SEK","divisible":false,"faceValue":1}` — is not an open object in this sense, and no nested operator reaches into it: `~just`, `~without` and an invented name alike return it whole
- It is not interchangeable with `?fields=` on a [cursor walk](pagination.md#requirements-and-notes), because the sort
  value is fetched behind the scenes only for a request carrying a `fields=` list. Without one the cursor is minted
  only if the `orderby` selector can be read from what you projected: `~just(name)` alongside `orderby=identifiers/key`
  never starts the walk, while the same request with `&fields=name` does, and so does `~just(name,identifiers)` at the
  cost of an extra object per item. Send both and `fields=` decides the response shape

---

#### ~simpleJust(names)

Keep only the given property names (no selector parsing, just property name matching).

**Signature:** `~simpleJust(name1,name2,...)`

**Example:**
```
GET /v1/products~simpleJust(name,status,gtin)
```

**Query param equivalent:** Part of `?fields=a,b` (which maps to `~just(a,b)~simpleJust(a,b)`)

**Notes:**
- Unlike `~just`, does not resolve selectors or nested paths
- Faster for simple property name filtering
- Operates on the output object's property names directly
- A name that is not on the object is simply absent from the result — `~simpleJust(name,statuS)~take(1)` returns `name` and no `statuS`. It is not an error, but unlike [`~just`](#justselectors), which projects an unrecognized name as `null`, the mistake is at least visible

---

### Filtering Operators

#### ~where(predicates)

Filter objects by predicate conditions.

**Signature:** `~where(predicate1,predicate2,...)`

**Predicate operators:**
- `=` equals
- `!=` not equals
- `>` greater than
- `<` less than
- `>=` greater than or equals
- `<=` less than or equals
- `=~` includes: a part of a text, or an element of a list equal to the value (`languages=~sv`; a value in digits matches no list of texts)
- `!~` not includes

**Truthy/falsy checks:**
- `field` — truthy check (field exists and is truthy)
- `!field` — falsy check (field is null/undefined/false/empty)

**A predicate may open with its operator, naming no path:**

An expression starting with a comparison operator compares the value piped into the operator, so `~where(=Martin)` is
shorthand for `~where($this=Martin)`, the long form. It is the form for a
pipeline that has already narrowed to scalars, where no member is left to name: `/v1/people/*givenName` reads the
member from every element and yields strings. On a collection of objects, keep naming the member. Every comparison
operator takes the form, wherever predicates are accepted — `~where`, `~either`, `~count`, `~any`, `~first` and a sync
webhook's `while` clause. `~where(=)` compares against the empty string; a bare `!` is a `400`, because negation
needs a path. See
[A predicate may open with its operator](operators.md#a-predicate-may-open-with-its-operator).

**Examples:**
```
GET /v1/products~where(status=Active)
GET /v1/products~where(status!=Discontinued)
GET /v1/products~where(name=~Phone)
GET /v1/people~where(languages=~sv)
GET /v1/products~where(gtin~any(=7312345000014))
GET /v1/products~where(labels~any(identifiers/com.example.labelId=sale))
GET /v1/products~where(hidden)
GET /v1/products~where(!hidden)
GET /v1/people~where(addresses/main/countryCode=SE)
GET /v1/products~where(status=Active,hidden=false)
GET /v1/people/*givenName~where(=Martin)
GET /v1/people/*givenName~where(=~Mar)
```

**Query param equivalent:** `?field=value` (each param becomes a predicate)

**Notes:**
- Multiple predicates within `~where(...)` are AND-ed together
- Separators: `,` or `&` within the operator
- Multiple `~where` clauses also combine as AND
- Value parsing: `null`, `undefined`, `true`, `false` are parsed as literals; numbers and ISO dates are coerced
- Date-time values on either side are compared as instants
- For OR semantics across predicates, use [`~either(...)`](#eitherpredicates)
- **A key that no type of the collection declares is refused.** The filter answers `400` with the key named in `details`, whatever value you wrote against it:
  ```
  GET /v1/products~where(hidden=false)   # 200 - hidden is a product member
  GET /v1/stores~where(hidden=false)     # 400 - hidden is not a store member
  GET /v1/stores~where(hidden=null)      # 400 - the same
  ```
  ```json
  {
    "@type": "bad request",
    "error": "The request was invalid and could not be processed.",
    "details": "Invalid where key 'hidden': field not found"
  }
  ```
  `~either` and `~neither` refuse the same way, with `Invalid either key '<key>': field not found` and `Invalid neither key '<key>': field not found`, and so does the [query-string form](operators.md#query-parameter-equivalents): `?nosuchparam=1` answers `Invalid where key 'nosuchparam': field not found`, on a collection and on one object. A presence test is a key too: `~where(nmae)` and `~where(!nmae)` are refused. The key is checked on an empty collection as well.
  - **Admitted:** a member that any type the collection can hold declares (`/v1/agents~where(givenName=~J)` filters, because a person has `givenName`; `/v1/companies~where(givenName=~J)` is refused), a namespaced key (`~where(com.example.anything=1)` answers `[]`), a key headed by `$this/`, and an aliased key (`~where(n:name=~Zinc)`).
  - **Of a path only the head is checked.** `~where(name/length>11)` filters; `~where(name/nosuch=1)` and `~where(identifiers/nosuch=x)` answer `[]`.
  - **A name every object has is not a member.** `~where(toString=1)` is refused, and so are `hasOwnProperty`, `constructor`, `valueOf` and `__proto__`.
  - **After a method the key is judged by the type the method returns:** `PUT /v1/agents/@find/results~where(givenName=Ada)` filters the results.
  - **After `~map(...)` no key is refused.** The mapped rows have no declared type, so `...~map(com.example.plain-row)~where(nosuch=1)` answers `[]`, and a filter on a member the mapping made works.

  So a typo in a filter key fails where it is written, as a typo in a sort key does ([`~orderBy`](#orderbyselectordesc)). A projection does not: `~with(nosuch)` and `~just(name,nosuch)` add `"nosuch": null` ([why that proves nothing](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists)). A misspelled *operator* is a `404` in the path of a request and fails quietly inside a selector — see [gotcha 24](common-gotchas.md#24-a-misspelled-operator-is-a-404-in-the-path-of-a-request-and-silent-inside-a-selector).

---

#### ~either(predicates)

Filter objects by predicate conditions, combined with **OR**. The companion to `~where`: `~where(A,B,C)` keeps rows matching **all** predicates (AND); `~either(A,B,C)` keeps rows matching **any** predicate (OR).

**Signature:** `~either(predicate1,predicate2,...)`

**Predicate syntax:** identical to [`~where`](#wherepredicates) — the same comparison operators (`=`, `!=`, `>`, `<`, `>=`, `<=`, `=~`, `!~`), the same truthy/falsy checks, the same nested-path support, the same value parsing, and the same [no-path form](#wherepredicates) (`~either(=Jean,=Martin)`).

**Examples:**
```
GET /v1/products~either(status=Active,status=Pending)
GET /v1/people/*givenName~either(=Jean,=Martin)
GET /v1/products~either(status=Inactive,name=~Apple)
GET /v1/products~either(status=Inactive,name=~Apple)~where(name=~Pro)
```

The third example expresses `(status=Inactive OR name=~Apple) AND name=~Pro`. Operators are applied in URL order, so `~either(A,B)~where(C)` is `(A OR B) AND C`, not `A OR (B AND C)`.

**Notes:**
- Predicates within `~either(...)` are OR-ed; use `~where` for AND semantics
- Predicates may reference the same field (set-membership) or different fields
- An empty predicate list (`~either()`) defaults to a truthy check on `$this`, matching `~where()`
- On a single-unit target, behaves as a pass/drop gate, matching `~where`: the element is let through, or the answer is `200` `null`
- Chain `~either` and `~where` to express combinations of AND and OR

---

#### ~neither(predicates)

Keep the items for which **none** of the predicates holds.

**Signature:** `~neither(predicate1,predicate2,...)`

**Predicate syntax:** identical to [`~where`](#wherepredicates).

**Example:**
```
GET /v1/products~neither(status=Active)~count
```

The answer is the count of products that are not `Active`.

---

#### ~only(values) and ~except(values)

Filter a list of scalars by value. `~only` keeps the values equal to one of the arguments; `~except` keeps the others.

**Signature:** `~only(value1,value2,...)`, `~except(value1,value2,...)`

**Example:**
```
GET /v1/products/*status~only(Active)~count      # counts the values equal to Active
GET /v1/products/*status~except(Active)~count    # counts the others
```

---

#### ~in(values) and ~notin(values)

Test one value against a list. `~in` answers `true` when the value is one of the arguments; `~notin` answers `true` when it is none of them.

**Signature:** `~in(value1,value2,...)`, `~notin(value1,value2,...)`

**Example:**
```
GET /v1/products~first/status~in(Active,Pending)   # true for an active product
GET /v1/products~first/status~notin(Active)        # false for an active product
```

---

### Ordering Operators

#### ~orderBy(selector[:desc])

> **Note:** the `/before/` and `/after/` time-relative endpoints return results in ascending `timestamp` order in mode `create`, so chaining `~orderBy(timestamp)` after them is redundant there: on the collections whose only mode is `create` (receipts, stock adjustments, the record collections), and on `/after(create)/` of the others. In mode `modify`, the default of trade orders and deliveries among others ([the mode table](operators.md#mode-parameter)), the answer is in order of the time each item was last modified, oldest change first. No member prints that time, and `timestamp` is the time of creation, so the list is not in `timestamp` order. Do not sort a feed of changes on `timestamp`: page it on `identifiers/key` as [Pulling Changes Without Losing Any](../guide/pulling-changes.md) does. For every other query — including `~where(timestamp...)` filters, plain collection listings, and any sort by a non-timestamp field — `~orderBy(...)` is still required when you want a specific order.

Sort a collection by a selector (ascending by default).

**Signature:** `~orderBy(selector)` or `~orderBy(selector:desc)`

**Examples:**
```
GET /v1/products~orderBy(name)
GET /v1/products~orderBy(name:desc)
GET /v1/trade-orders~orderBy(customer/name)
```

**Query param equivalent:** `?orderby=name` or `?orderby=name:desc`

> **What you can sort on.** `~orderBy(field)` — and the `?orderby=field` form — accepts any member the resource
> declares, whether or not every item has a value for it. Items missing a value sort first ascending and last
> descending. A key the resource does not declare is a `400 Invalid sort key '<field>': field not found`. There is no
> compound sort — `~orderBy(status,name)` asks for one member named `status,name` and is rejected on those grounds.
>
> A sort is a property of the collection, not of whichever item happens to come first, so `~skip`, `~take`, a preceding
> `~where` and a `fields=` projection all leave a sort's admissibility alone. A filter refuses an undeclared name as
> the sort does, each with a message of its own:
>
> ```
> GET /v1/stores~where(hidden=null)~take(5)        → 400   Invalid where key 'hidden': field not found
> GET /v1/stores~where(nosuchfield=null)~take(5)   → 400   Invalid where key 'nosuchfield': field not found
> GET /v1/stores~orderBy(hidden)~take(5)           → 400   Invalid sort key 'hidden': field not found
> ```
>
> The two checks are not the same check. A filter admits a member that any type of the collection declares and checks
> only the head of a path, and it checks an empty collection too — see the [`~where` notes](#wherepredicates).
>
> **The sort is a test, and so is the filter.** `~orderBy(X)~take(1)` against a non-empty collection is a `400` if and only if the
> resource does not declare `X` (or, for an identifier namespace or a dynamic property, no item holds a value). No response body answers that question: naming an undeclared member in a projection
> returns `"X": null` — the operator echoes back the name you gave it — while `fields=all` *omits* a declared member
> that happens to be empty. So a `null` proves nothing and an absence proves nothing
> ([worked example](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists)). One case the `400`
> does not reach is in the notes below: an empty collection.

**Where the empty ones land.** An item with no value for the sort field sorts **first** ascending and **last**
descending. It is a straight reversal, not a "nulls always last" convention:

```
GET /v1/stores~orderBy(organizationNumber)       → Example Stockholm (no number), then 5560000001 … 5560000009
GET /v1/stores~orderBy(organizationNumber:desc)  → 5560000009 … 5560000001, then Example Stockholm
```

On a sparsely-populated member that puts every blank record in one block at the head of an ascending sort, and the
block can fill the whole first page — `products~orderBy(unit)~take(6)` comes back as six products with no `unit` at
all. The sort will not drop them for you. If you want only the records that *have* the field, say so before you sort:

```
GET /v1/products~where(unit!=null)~orderBy(unit)~take(3)
```

On a cursor walk the direction decides where the [no-cursor stall](pagination.md#requirements-and-notes) bites:
ascending, the empty block is at the head, so a walk over a sparse member can stall on its very first page.

**Notes:**
- **There is no compound sort.** `~orderBy` accepts a single selector, and a comma does not start a second sort key — it becomes part of the selector, which then names a member no type declares, so `~orderBy(status,name)` (or `?orderby=status,name`) is a `400` with `details` of `Invalid sort key 'status,name': field not found`. That is the ordinary unknown-key rejection, so it inherits the empty-collection exception below: over a collection with nothing in it, `~orderBy(status,name)` is a `200`. With a cursor `after` token present the request is rejected one layer earlier, with `Cursor pagination with compound sort not yet supported`, and that layer has no such exception — it refuses an empty collection too ([both layers side by side](pagination.md#requirements-and-notes))
- Nested paths supported: `~orderBy(customer/name)`
- **A sort key names a member, and `$this` is the one spelling that does not.** `$this` means the item itself, so
  `~orderBy($this)` is [`~order`](#orderascdesc) under another name: on a collection of scalars it works and matches
  `~order(asc)`, and on a collection of resources it is a `400`, with a `details` of its own (not the text
  `~order` answers):
  ```
  GET /v1/people/{key}/languages~order(desc)~orderBy($this)  → 200  ["en","sv"]
  GET /v1/products~orderBy($this)~take(2)                    → 400
  ```
  ```
  orderBy cannot sort key '$this': at least one resolved value is an object;
  sort values must be scalars, Numeric values, dates, null or undefined
  ```
  The alias form `~orderBy(x:$this)`, the descending form `~orderBy($this:desc)` and the query parameter
  `?orderby=$this` all reach the same place. If you meant to sort objects, name the member.
- **An empty collection validates nothing.** With no items to sort the check short-circuits and any key is accepted, so a sort key confirmed against a test set that happens to be empty can still fail against real data:
  ```
  GET /v1/products~where(name=__nope__)~orderBy(nosuchfield)~take(5)  → 200, []
  GET /v1/products~orderBy(nosuchfield)~take(5)                       → 400
  ```
- **A key under `identifiers/` is admitted when an item holds it.** The identifier namespace is open, so there is no member list to check a name against. A key is admitted when it is written as **exactly three dot-separated segments, with no dash in the first** — `com.example.sku` — and at least one item of the collection holds a value under it. Every other key is a `400` with one and the same text:
  ```
  GET /v1/products~orderBy(identifiers/com.example.nope)~take(1)       → 400  well formed, and no product holds it
  GET /v1/products~orderBy(identifiers/nope)~take(4)                   → 400  one segment
  GET /v1/products~orderBy(identifiers/com.example.orders.id)~take(4)  → 400  four segments
  GET /v1/products~orderBy(identifiers/com-example.a.b)~take(4)        → 400  dash in the first segment
  ```
  The answer is `Invalid sort key '<key>': field not found` in each case, so it does not say which of the two was wrong.

  **Two operators refuse a malformed key; the rest do not.** `~orderBy` and [`~distinctBy`](#distinctbyselector) both answer `400` for `identifiers/com.example.orders.id` — `Invalid sort key …` and `Invalid distinct key …` respectively. `~where`, `~just`, `~with`, `~without` and `fields=` all take it at `200`, and what they do with it differs, no two of them agreeing. `~where` adds the literal path as a member name and leaves the real `identifiers` object alone. The projections act on the path's **first segment** instead — `~just`, `~with` and `fields=` render whatever the path resolved to *under the root's name*, so a leaf that resolves to nothing replaces the whole `identifiers` object with `null`, and `~without` drops that object outright. That last one is the same collapse that turns `identifiers` into a bare key string on a `fields=identifiers/key` walk. So a key that a filter or a projection accepts can still be a `400` on a sort — and accepting it is not free: under `~with` or `~without` it costs you the object you already had.

  **On a write the same shape is refused outright:** a malformed key in `identifiers`, on the record or on a reference inside it, fails the whole request with `400 failed coercion` naming the key, and nothing is stored. See [A Malformed Identifier Key Is Refused](overview.md#a-malformed-identifier-key-is-refused).

  A `null` root is not itself a diagnosis, though: `~just(name,parentGroup/name)` renders `"parentGroup": null` on a product with no parent group, and sorting on that same path is a `200`. The sort is still the only test.

  **Well formed, and held by no item: `400` too.** An identifier namespace (and a dynamic property) is admitted as a sort key when at least one item of the collection holds a value under it. One that no item holds is a `400` `Invalid sort key '<key>': field not found`, the same as a malformed one: `~orderBy(identifiers/com.example.nope)~take(1)` over products answers it, and so does `?orderby=identifiers/com.example.nope&limit=1&fields=name`. A case slip inside a namespace you own is refused the same way: of `com.example.itemId` and `com.example.itemID`, the one the items hold sorts with a `200` and the other is a `400`. So a sort key under `identifiers/` is a `400` when no item holds a value under it. A malformed key is one that no item can hold, so it is always a `400`. The text is the same in both cases.

  **Malformed, so always `400`.** `com.example.orders.id` is perfectly ordinary reverse-domain notation, and with its four segments it is a key no item can hold. The `details` read `Invalid sort key 'identifiers/com.example.orders.id': field not found`, the same text a well-formed key that no item holds gets. Count the segments before you go looking for the data. Typos *inside* a typed path are caught the same way — `identifiers/kye`, `prices/nosuchthing` and `nosuchparent/key` are all `400`.
- Collects all items in memory before sorting — not suitable for very large collections
- **Blocks the short-circuit.** A `~take`/`~first` after a sort still waits for the whole collection to be sorted; that is inherent, since the top N cannot be known without seeing every row. If you need *any* N rows rather than the *first* N, leave `~orderBy` out and the request stops early ([details](operators.md#limiters-stop-the-scan-early)).

---

#### ~order(asc|desc)

Sort a collection of **scalars** by the items themselves. Where [`~orderBy`](#orderbyselectordesc) takes a member to
sort on, `~order` has none to take — the item *is* the value — so this is the operator for a collection of strings or
numbers, and `~orderBy` is the one for a collection of objects.

**Signature:** `~order(asc)`, `~order(desc)`, or — for the ascending default — `~order()` or a bare `~order`. See the
first note below.

**Examples:**
```
GET /v1/people/{key}/languages             → ["en","sv"]
GET /v1/people/{key}/languages~order(asc)  → ["en","sv"]
GET /v1/people/{key}/languages~order(desc) → ["sv","en"]
```

Scalar collections are thinner on the ground than they look: a person's `languages` and a product's `gtin` are the two
you can navigate to directly. The result is an ordinary array, so the array operators chain onto it —
`languages~order(desc)~first` is `"sv"`.

> **Over a collection of resources it is a `400`, and the message names what to write instead.** `/v1/products` holds
> objects, not scalars, so `~order(asc)` on it is rejected with `details` of:
>
> ```
> order sorts items by their own value, which needs a collection of scalars:
> these items are objects — use orderBy(<member>) to sort on a member
> ```
>
> An object has no one value to be sorted *by*, so name the member you mean: `~orderBy(name)`.

**Notes:**
- **The argument is optional, and leaving it off means ascending.** `languages~order`, `languages~order()` and
  `languages~order(asc)` are the same request, and it genuinely sorts rather than passing its input through —
  `languages~order(desc)~order` comes back `["en","sv"]`. Write whichever spelling reads best; `~order()` makes the
  intent explicit. This is not an `~order` quirk: a bare argument-taking operator is
  [read as that operator with no arguments](operators.md#parameter-rules) throughout, and `~order` is only the one
  whose no-argument default happens to be the one people want
  ([gotcha 9](common-gotchas.md#9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error)).
- The argument is `asc` or `desc` exactly. Anything else — including a case slip — is a `404`, not a silent no-op:
  `~order(ASC)`, `~order(Desc)` and `~order(nonsense)` are all "The requested resource was not found."
- **An empty collection accepts it**, the same way it accepts any [sort key](#orderbyselectordesc):
  `products~where(name=__nope__)~order(asc)` is `200 []`. So a shape mismatch confirmed against a test set that
  happens to be empty can still be a `400` against real data.
- `~orderBy($this)` is the same read under another spelling — see the [`~orderBy` notes](#orderbyselectordesc).

---

### Distinct Operators

#### ~distinct

Deduplicate streams by value identity.

**Signature:** `~distinct` (no parameters)

**Example:**
```
GET /v1/people/{key}/languages~distinct
→ ["en","sv"]
```

**Notes:**
- Works on primitives (strings, numbers)
- Maintains first occurrence, drops subsequent duplicates
- **It needs a collection that already holds scalars.** No operator projects one out of a collection of resources;
  the [star segment](operators.md#star-segments) does: `GET /v1/products/*status~distinct` →
  `["Active","Inactive"]`. `~just(status)` still yields objects, so `products~just(status)~distinct` dedupes nothing and returns
  all 156 items; `products/status` and `products~map(status)` are both a `404` (`~map` applies a
  [registered mapped type](#maptypename) by name, not a member projection). To collapse a collection of resources by
  one of their members, reach for `~distinctBy(member)` instead.
- Empty parentheses are silent over a collection: `products~distinct()` is a `200` returning `null`, not an error. On
  one value (an object or a text) `~distinct()` answers as the bare operator. See
  [gotcha 9](common-gotchas.md#9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error).

---

#### ~distinctBy(selector)

Deduplicate objects by a selector value.

**Signature:** `~distinctBy(selector)`

**Examples:**
```
GET /v1/products~distinctBy(status)
GET /v1/trade-orders~distinctBy(customer/identifiers/key)
```

**Notes:**
- Evaluates selector per item
- Drops subsequent items with duplicate selector values
- Supports nested paths
- **A selector the resource does not declare is refused.** `~distinctBy(nosuchfield)` answers `400`, as an unknown sort key does on [`~orderBy`](#orderbyselectordesc), and also after a `~map(...)`:
  ```json
  {
    "@type": "bad request",
    "error": "The request was invalid and could not be processed.",
    "details": "Invalid distinct key 'nosuchfield': field not found"
  }
  ```
  Over an empty collection nothing is checked: `products~where(name=__nope__)~distinctBy(nosuchfield)` is `200 []`.
- **A member that holds one value on every item leaves one item.** `~distinctBy(status)` over a catalog where every product is Active answers a single product. `~distinctBy` reads its selector without projecting it, so the item that survives is the one the same request returns without the operator. [`~without`](#withoutselectors) checks no name: `~without(nosuchfield)` is a `200` and removes nothing

---

### Transformation Operators

#### ~map(typeName)

Apply a registered mapped type to transform each object.

**Signature:** `~map(mappedTypeName)`

**Example:**
```
GET /v1/products~map(com.example.export)
```

**Notes:**
- Looks up a mapped type by name in `/mapped-types`
- The name must match the `mappedTypeName` identifier exactly
- Strips `@type` annotations from output
- Map always returns **one result per source item**
- For single-result aggregation (collapsing multiple inputs to one), use an array-body mapped type with `$prior` and `"~first"` as its last step:
  ```json
  {
    "body": [{ "count": "$prior~count", "items": "$prior/*items~flat" }, "~first"]
  }
  ```

> **Note:** `"~first"` as the last step answers the first entry: one object where the answer would be a list. Without it the answer is a list with one entry for each element. See [Mapped Types → Array Body (Pipeline)](mapped-types.md#array-body-pipeline).

---

#### ~array

Build an array from the value piped into it, its arguments, or both.

**Signature:** `~array`, `~array()`, or `~array(selector|'literal', ...)`. It is the one operator whose parentheses
are optional: with no arguments all three spellings mean the same thing.

**Example:**
```
GET /v1/products/com.example.sku=ABC~array          # [{product}]
GET /v1/products/com.example.sku=ABC/name~array     # ["Widget"]
```

**Notes:**
- **What it collects.** A single value or object piped in gives a one-element array. Nothing piped in — a directory
  such as the API root or `/v1` — gives `[]`. Each argument then contributes one more element, in the order written:

  ```
  GET /v1/products~first/name~array              # ["1 kr"]
  GET /v1/products~first/name~array('a','b')     # ["1 kr","a","b"]
  GET /v1~array                                  # []
  GET /v1~array('a')                             # ["a"]
  ```
- **An argument is a resource selector or a single-quoted literal.** A selector contributes whatever it resolves to,
  with its type intact; a literal contributes the string. An unquoted word is read as a selector, so it is almost
  always a `null`:

  ```
  GET /v1/array(api/v1/products~count)                        # [156]
  GET /v1/array(api/v1/products~first/name,'x')               # ["1 kr","x"]
  GET /v1/array(abc)                                          # [null]   - unquoted, read as a selector
  ```
- **Arguments are positional.** A repeated argument repeats, and one that resolves to nothing holds its slot as
  `null` rather than being dropped — so the element count is the argument count (plus one for a piped value), and the
  positions are stable:

  ```
  GET /v1/array('a','a')                         # ["a","a"]
  GET /v1/array('a',api/v1/nosuchthing,'b')      # ["a",null,"b"]
  ```
- **Over a collection it applies per element**, like any other operator, so `[a,b]` becomes `[[a],[b]]` rather than
  one array holding both. Arguments go into each element's array. An **empty** collection has no elements to apply to,
  so it answers `[]` and the arguments never appear at all:

  ```
  GET /v1/products~take(2)~array                 # [[{product}],[{product}]]
  GET /v1/products~take(2)~array('x')            # [[{product},"x"],[{product},"x"]]
  GET /v1/products~first/gtin~array('x')         # []   - gtin is empty; 'x' is not reached
  ```

  An argument that resolves to a collection is *not* spliced — it contributes one element holding the whole
  collection: `GET /v1/array(api/v1/products~take(2))` → `[[{product},{product}]]`.
- **`array` is also a path segment at the root of the API, `/v1/array(…)`** (that is `/api/v1/array(…)`), where there is nothing piped in and the arguments are the
  whole list: `GET /v1/array('a','b')` → `["a","b"]`. This works only at the root — it is not a member of an entity
  type, so `/v1/products/{key}/array` is a `404`.
- Common in sync-webhook side-effect writes, where a collection target expects an array even for a single item: `"api/v1/stock-entries": "$this~map(com.example.entry)~array"` (see [`then.set` key routing](sync-webhooks.md#thenset-key-routing))
- **The name is `~array` — there is no `~arr` alias.** A misspelled operator is a `404` in the path of a request; inside a selector (a `~with` or `~just` argument, a mapped type body, a webhook's selectors and side-effect writes) it resolves silently to an empty value rather than erroring; see [gotcha 24](common-gotchas.md#24-a-misspelled-operator-is-a-404-in-the-path-of-a-request-and-silent-inside-a-selector)

---

#### ~flat

Flatten nested arrays one level deep.

**Signature:** `~flat` (no parameters)

**Example:**
```
GET /v1/trade-orders/*items~flat
```

**Notes:**
- `/v1/trade-orders/*items` answers one list of lines for each order; `~flat` makes one list of them
- Flattens one level of nesting
- Input: `[[a, b], [c, d]]`; Output: `[a, b, c, d]`

---

#### ~entries

Convert a keyed **object** into an array of its key-value pairs — the way to walk a member whose keys you do not know
ahead of time.

**Signature:** `~entries` (no parameters)

**Example:**
```
GET /v1/agents/{key}/addresses~entries
→ [{"@type":"entry","key":"main","value":{"@type":"address","line1":"Kungsgatan 10", ...}},
   {"@type":"entry","key":"home"},
   {"@type":"entry","key":"invoice"}]
```

**Output format:** `[{key, value}, ...]`. A slot the object leaves empty keeps its `key` and simply has no `value`,
which is the ordinary [null omission](overview.md#format-specific-behaviors) rather than anything to do with this
operator.

**Notes:**
- `@type` is not one of the entries — the operator walks the object's members, not its type annotation. Each entry
  carries an `@type` of its own (`"entry"`).
- **`index` is not in the output unless you ask for it.** `~entries~with(index)` adds a 1-based position to every
  entry; a plain `~entries` has no `index` member at all.
- **It needs an object, and over a collection it silently discards everything.** Given a collection — of scalars or of
  resources, it makes no difference — `~entries` returns one wrapper per element carrying **neither key nor value**:

  ```
  GET /v1/people/{key}/languages       → ["en","sv"]
  GET /v1/people/{key}/languages~entries → [{"@type":"entry"},{"@type":"entry"}]

  GET /v1/products~count               → 156
  GET /v1/products~entries~count       → 156        ← the count survives
  GET /v1/products~entries~first       → {"@type":"entry"}   ← and nothing else does
  ```

  The element count is preserved and every value is gone, at `200`, with no error. So reaching for `~entries` to index
  a collection is the one shape to avoid: to pair a scalar collection with positions, request the index
  (`~entries~with(index)`) and you get `[{"@type":"entry","index":null}, ...]` — the positions are lost too.
- **The tell is a missing `key`, and asking for the key outright is the sharper form of it.** An entry with a `key`
  and no `value` is an empty slot on a real object; an entry with *neither* means `~entries` had nothing to key on and
  you handed it a collection. The default output leaves that to be read off an **absent** member, so force the
  projection instead — `~just(key)` renders the key as `null` and puts the two cases side by side:

  ```
  GET /v1/agents/{key}/addresses~entries~just(key)  → [{"@type":"entry","key":"main"},{"@type":"entry","key":"home"}, ...]
  GET /v1/people/{key}/languages~entries~just(key)  → [{"@type":"entry","key":null},{"@type":"entry","key":null}]
  GET /v1/products~take(2)~entries~just(key)        → [{"@type":"entry","key":null},{"@type":"entry","key":null}]
  ```

  `~entries~withAll` separates them the same way. The `null` on its own still does not prove the member is real —
  that is [a different question](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists) — it
  simply is not the situation here, because on the object side the keys come back with values in them.
- **Empty parentheses are silent here, on every target.** `~entries()` is a `200` returning `null` over a collection,
  over a single object and over a string alike — it is the only parameterless operator with no target that surfaces
  the mistake. See
  [gotcha 9](common-gotchas.md#9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error).

---

#### ~typeless

Set context flag to strip `@type` from output.

**Signature:** `~typeless` (no parameters)

**Example:**
```
GET /v1/agents~typeless
```

**Notes:**
- Removes `@type` discriminators from polymorphic types
- Affects all items in the output stream

---

#### ~join(separator)

Join array elements into a string.

**Signature:** `~join(separator)`

**Example:**
```
GET /v1/products/com.example.sku=ABC/gtin~join(,)

# Re-punctuate a value: split on ":", join with "_"
GET /v1/products/com.example.sku=ABC/name//=%3A~join(_)
```

**Notes:**
- Default separator is `,` if not specified
- A single value is joined as a list of one and comes back as its text: `GET /v1/products~first/name~join(-)` answers the name unchanged
- The inverse of the string [`/={separator}`](primitives.md#splitting-a-string-into-an-array) split member, so the two compose into a single-request re-punctuation

---

#### ~toLower

Convert string to lowercase.

**Signature:** `~toLower` (no parameters)

**Example:**
```
GET /v1/products/com.example.sku=ABC/name~toLower
```

**Notes:**
- Answers `null` for a value that is not a text

---

#### ~toUpper

Convert string to uppercase.

**Signature:** `~toUpper` (no parameters)

**Example:**
```
GET /v1/products/com.example.sku=ABC/name~toUpper
```

**Notes:**
- Answers `null` for a value that is not a text

---

#### ~toString

Convert value to its string representation.

**Signature:** `~toString` (no parameters)

**Example:**
```
GET /v1/products~count~toString
```

**Notes:**
- Converts a value to its text
- Useful for converting numeric results for `text/plain` output

---

### Pagination Operators

#### ~take(n)

Take first N items from the stream.

**Signature:** `~take(N)`

**Example:**
```
GET /v1/products~take(10)

# Stable pagination with sorting
GET /v1/products~orderBy(name)~take(50)
```

**Query param equivalent:** `?limit=10`

**Notes:**
- `~take(0)` returns empty result
- `~take(1)` returns first item as part of a collection
- **Short-circuits the scan.** `~take` stops pulling items through the pipeline once it has N of them, so an upstream `~where` is never evaluated against the rest of the collection. Put the filter **before** the limiter — `~take(1)~where(...)` truncates first and then filters, which usually returns `[]`. See [Limiters stop the scan early](operators.md#limiters-stop-the-scan-early).
- An upstream `~orderBy` cancels the benefit: the sort has to consume everything before `~take` can slice it.
- Pair with `~orderBy(selector[:desc])` for stable pages (single selector only)
- Query params **can** be mixed with operators. See [Query Parameter Normalization](#query-parameter-normalization) below.

---

#### ~skip(n)

Skip first N items from the stream.

**Signature:** `~skip(N)`

**Example:**
```
GET /v1/products~skip(20)~take(10)

# Page 3 with stable sort
GET /v1/products~orderBy(name)~skip(100)~take(50)
```

**Query param equivalent:** `?offset=20`

**Notes:**
- `~skip(0)` is a no-op
- Combine with `~take` for pagination — `~skip(N)~take(M)` stops after N + M items rather than walking the whole collection
- **Skipped records are stepped over, not built** — but only when nothing filters, sorts or projects in front of the skip. `~skip(N)~take(M)` builds the M records it returns; `~where(...)~skip(N)~take(M)` and `~orderBy(...)~skip(N)~take(M)` have to read the earlier records to know which ones they are. See [A skip is only cheap while nothing filters, sorts or projects before it](operators.md#a-skip-is-only-cheap-while-nothing-filters-sorts-or-projects-before-it)
- **Write a projection after the skip, not before.** `~skip(1000)~take(10)~just(name)` projects the ten records returned; `~just(name)~skip(1000)~take(10)` projects all 1010. `?fields=` always produces the second shape — it is normalized ahead of the skip and cannot be moved
- The saving applies per record, not to the count — a page still starts by walking N records, so deep offsets stay proportional to the offset. Prefer a cursor or a time window for whole-collection exports
- Works the same on a member or relation collection: `GET /v1/products/com.example.sku=ABC/categories~skip(2)`
- Skipping past the end returns an empty collection (`[]` in JSON), not an error
- Use the same `~orderBy` selector on every page to avoid duplicates or gaps

---

#### ~repeat(n)

Repeat the input N times.

**Signature:** `~repeat(N)`

**Example:**
```
GET /v1/products/com.example.sku=ABC~repeat(3)
```

**Notes:**
- Repeats the input item N times in the output stream
- Default is 1 if not specified

---

### Reducer Operators

Reducers collapse a collection to a single value.

#### ~first

Return the first item from a collection.

**Signature:** `~first` or `~first(predicate)`

**Example:**
```
GET /v1/products~orderBy(name)~first

# Filter first, then reduce — stops at the first match
GET /v1/products~where(gtin~any(=7312345678909))~first
```

**Notes:**
- Returns `null` if collection is empty
- Returns a single object, not an array
- **Short-circuits the scan** like `~take(1)`: an upstream `~where` stops being evaluated as soon as one item matches. Keep the filter on the left of `~first`. See [Limiters stop the scan early](operators.md#limiters-stop-the-scan-early).
- **A predicate may be given in parentheses**, selecting the first matching item, with the same syntax as [`~where`](#wherepredicates) — including the no-path form (`~first(=Martin)`). *Empty* parentheses answer as the bare operator: `~first()` is `~first`, and `~last()` is `~last`, on a collection, on one object and on a text. An argument is a predicate, so `~first(1)` answers `null`.

---

#### ~last

Return the last item from a collection.

**Signature:** `~last` or `~last(predicate)`: with a predicate, the last item that matches it

**Example:**
```
GET /v1/products~orderBy(name)~last

# Split a composite value and keep the tail
GET /v1/products/com.example.sku=ABC/name//=%20~last
GET /v1/new~with(tail:'32891238%3Awdajdi21jdj2j123'//=%3A~last)
```

**Notes:**
- Returns `null` if collection is empty
- Returns a single object, not an array
- **Consumes the whole collection** — it has to reach the end to know which item is last. `~orderBy(selector:desc)~first` often answers the same question and stops at the first item.
- Applies to any array, including one produced by [splitting a string](primitives.md#splitting-a-string-into-an-array) with `/={separator}` — that pairing is the usual way to pull the tail off a composite identifier

---

#### ~count

Return the count of items as a number.

**Signature:** `~count` or `~count(predicates)`

**Example:**
```
GET /v1/products~where(status=Active)~count
```

**Notes:**
- Returns `0` for empty collections
- Returns a number, not an array
- **Consumes the whole collection** — unlike `~take`/`~first` there is nothing to short-circuit, since every matching item has to be seen to be counted. Use [`~any(...)`](#any) when all you need to know is whether an item matches; `~where(...)~take(1)~count` answers the same as `1` or `0`, and its limiter stops the scan at the first match.
- **A predicate may be given in parentheses**, filtering before the count: `~count(=Jean)` over a collection of strings counts only the items equal to `Jean` ([predicate syntax](#wherepredicates)). On one element it answers `1` or `0`: `<product>~count(status=Inactive)` is `0` for an active product. *Empty* parentheses answer as the bare operator: `~count()` is `~count`, on a collection, on one object and on a text
- **The answer is the bare number** (`156`), not an object. Under an alias in `~just` or `~with` it prints under the alias (`itemCount:items~count` gives `"itemCount": 9`); without an alias, under the member's own name (`~just(name,assortment~count)` gives `"assortment": 181`)
- Use `~count~toString` for `text/plain` output
- **Only a collection gets counted. Everything else answers `1`** — a single object, a scalar, and a `null` alike, since one value is one thing. So a count cannot tell you whether a lookup found anything: `products/com.example.sku=REAL~count` and `products/com.example.sku=NOPE~count` are both `1`, where the second request without the `~count` is the `200 null` that says the record is not there ([gotcha 39](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists)). Only an *empty collection* counts `0`, so `/gtin~count` is `0` on a product with no barcodes while `/parentGroup~count` is `1` on one with no parent group. **Count a collection; read anything else back and look at it**

---

#### ~any

Tell whether there is an element.

**Signature:** `~any` or `~any(predicates)`

**Example:**
```
GET /v1/products~any                                  → true
GET /v1/products~any(name=nope)                       → false
GET /v1/products/com.example.sku=PHONE/prices~any(amount>500)
GET /v1/products~where(labels~any(identifiers/com.example.labelId=sale))
GET /v1/products~where(!prices~any)
```

**Notes:**
- Answers a boolean: `true` where `~count` answers a number above zero, `false` where it answers `0`. A collection that is not there is a `404`, as with `~count`
- **Takes the predicates `~count` takes**, with the same syntax as [`~where`](#wherepredicates), the no-path form included (`gtin~any(=7312345000038)`). Several predicates must all hold. `~any()` answers as `~any`
- **Inside `~where` it filters on a list member**: `~where(prices~any)` is `~where(prices~count>0)`, `~where(!prices~any)` is `~where(prices~count=0)`, and `~where(labels~any(identifiers/com.example.labelId=sale))` selects the elements that carry the label. Without a projection after the filter each element carries one member more, named after the predicate, with the value `true`
- **The predicate goes inside the parentheses.** `~where(gtin~any=7312345000038)` compares the boolean with the value and answers `[]`
- **On one value it is `true`**, a `null` included: `products/com.example.sku=NOPE~any` is `true` for a product nobody has. Ask the collection: `products~any(identifiers/com.example.sku=NOPE)` is `false`
- After [`~entries`](#entries) it tells whether an object holds a key
- The answer goes on as a boolean: `~any/str` is `"true"`
- Full description: [`~any`](operators.md#any-whether-there-is-an-element)

---

### Describing and Rendering Operators

#### ~metadata

Describe whatever is piped into it: a collection, one object, one member, the answer of an operator, a config panel member.

**Signature:** `~metadata` (no parameters)

**Examples:**
```
GET /v1/products~metadata
GET /v1/products/com.example.sku=SKU-001~metadata
GET /v1/products/com.example.sku=SKU-001/name~metadata
GET /v1/products/com.example.sku=SKU-001~metadata/members/brand
GET /v1/config-panels/com.example.carrier/configuration/service~metadata
```

The answer is an object, `200`:

| Member | What it is |
|--------|------------|
| `type` | The type as the schema writes it: `"product"`, `"strict string?"`, `"brand?"`, `"'Active', 'Inactive' or 'Pending'"` |
| `description` | The schema's description |
| `examples` | Example values, where the schema has them |
| `title` | A localized title, where the schema has one |
| `members` | For a type with members: one entry for each, with `type` and `description` |
| `additionals` | `key` and `value`: what a namespaced member of the type may be |

```
GET /v1/products/com.example.sku=SKU-001/name~metadata
```
```json
{
  "type": "strict string?",
  "description": "The name of the product node",
  "examples": ["Explorer Gear"]
}
```

**Notes:**
- A collection answers `"type": "products"` and `"description": "A set of products"`, with the `members` of a product; one object answers `"type": "product"` with the same `members`.
- One member answers that member's entry. Addressed on its own, a member typed with a concept is described with the concept's `members` (`.../brand~metadata`); inside its owner's `members` the entry stops at `type` and `description`.
- A namespaced member (`.../com.example.custom~metadata`) answers `{"type": "string, number, boolean, date-time or null", "description": "The value of the dynamic property"}`.
- After `~map(...)` the type is `"dynamic[]"`: mapped rows have no declared type.
- A config panel answers from the panel's own schema, `title` included, at `/v1/config-panels/<name>/configuration~metadata`, at each member below it, and at `/v1/context/<name>/<member>~metadata`. A secret member says `"type": "secret?"`.
- A path into the answer works: `~metadata/type` answers `"product"`, `~metadata/members/brand` answers `{"type": "brand?", "description": "The brand of this product"}`.
- It has no scope of its own and describes what the caller can address: under `products:read`, `GET /v1/products/<id>/name~metadata` answers; under `geo:read`, `GET /v1/products~metadata` is a `404`.
- A member that the type or the panel's schema does not declare (`.../nosuch~metadata`) is a `404`.
- `~metadata()` answers as the bare operator. An argument indexes the answer: `~metadata(type)` answers what `~metadata/type` answers, and `~metadata(nonsense)` is a `404`.

---

#### ~renderTemplate(parameters)

Render a template against the piped object, or against each object of a piped collection, and answer the rendered text.

**Signature:** `~renderTemplate(templateId=<id>)`, optionally followed by `;locale=<tag>`, `;format=text` and `;rendition=electronic`

**Examples:**
```
GET /v1/receipts/receiptID=EXA00000000001~renderTemplate(templateId=receipt-line)
→ "Sold by Harbour store"

GET /v1/receipts~orderBy(timestamp)~renderTemplate(templateId=receipt-line)
→ ["Sold by Harbour store","Sold by Hill store","Sold by Harbour store"]

GET /v1/receipts/receiptID=EXA00000000001/seller~renderTemplate(templateId=store-line)
→ "Store: Harbour store"

GET /v1/receipts~just(identifiers)~with(receipt_string:~renderTemplate(templateId=receipt-line))
```

**Parameters:**

| Parameter | What it is |
|-----------|------------|
| `templateId` | The unique ID of the template |
| `locale` | An optional locale override for rendering the template, e.g. `sv-se`. If not provided, the user's preferred locale or the system default locale will be used |
| `format` | An optional format to convert the rendered text to. `text` answers plain text in lines of fixed width, for a template that has a converter to it, such as a receipt template written for a receipt printer. If not provided, the text is answered as the template renders it |
| `rendition` | An optional rendition of a receipt. `electronic` renders the receipt that a customer reads on a screen, as the receipt link does: it is marked as a copy only when the original went out on paper. If not provided, the receipt renders as the till would print it at the time of the request, which marks every receipt that has been delivered as a copy. Only for a template of the domain type Receipt |

**Notes:**
- One object answers one text. A collection answers a list, one text for each object, in the collection's order; an empty collection answers `[]`. An object that is not there answers `200 null`.
- The template's `domainType` says what may be piped: a `Receipt` template takes a receipt, a `Store` template a store. A related object can be piped: `<receipt>/seller~renderTemplate(templateId=store-line)`.
- As a member, `~with(receipt_string:~renderTemplate(templateId=...))` adds the text to each object, and a mapped type body may hold `"text": "$this~renderTemplate(templateId=...)"`. Write a `~just` before the `~with`, not after it: `~with(alias:...)~just(alias)` answers the alias as `null`.
- With `Accept: text/plain` the body is the text itself.
- **Scopes:** the operator is under `pos:read` and `pos:write`, as `/v1/templates` is, and the piped object must be within the caller's scopes too. `retail:read` with `pos:read` renders a receipt; under `retail:read` alone the request is a `404`, and the operator written as a member reads `null`.
- [`POST /v1/mapped-types/dry-run`](mapped-types-dry-run.md) refuses a mapping that holds `~renderTemplate`.
- **Refusals:** no parentheses or empty ones are a `400` (`Operator 'renderTemplate' requires an argument — write '~renderTemplate(<render template parameters>)'.`); a template nobody has is a `404` with `details` `No template found matching the provided identifiers.`, for an empty collection too; an object that is not of the template's domain type is a `400` (`Cannot pipe objects of type 'person' into renderTemplate().`). The whole list is in [Receipts → A Receipt as Text](receipts.md#a-receipt-as-text).

---

### Diagnostic Operators

These operators are for debugging and testing purposes.

#### ~test(flag)

Print metadata about the passed stream of objects.

**Signature:** `~test(flag)`

**Example:**
```
GET /v1/products~test(debug)
```

**Notes:**
- For diagnostic use only
- Logs stream metadata to console
- Does not affect output

---

#### ~throwAt(n)

Throw an exception after N elements have passed through.

**Signature:** `~throwAt(N)`

**Example:**
```
GET /v1/products~throwAt(5)
```

**Notes:**
- For testing error handling
- Zero-indexed: `~throwAt(0)` throws immediately
- Not for production use

---

## Query Parameter Equivalents Reference

| Operator | Query Parameter | Notes |
|----------|-----------------|-------|
| `~take(n)` | `?limit=n` | |
| `~skip(n)` | `?offset=n` | |
| `~orderBy(field)` | `?orderby=field` | |
| `~orderBy(field:desc)` | `?orderby=field:desc` | |
| `~withAll` | `?fields=all` | |
| `~just(a,b)` | `?fields=a,b` | Also applies `~simpleJust` |
| `~just()` | `?fields=none` | Empty selection |
| `~with(extra)` | `?fields=default,extra` | |
| `~where(field=value)` | `?field=value` | Each param becomes a predicate |

---

## Query Parameter Normalization

Query parameters and path operators **can be mixed** in the same request. The system normalizes all query parameters into operators and appends them after any path operators in the following **canonical order**:

```
format → where → orderBy → fields → skip → take → simpleJust
```

**Example - mixing works:**
```
GET /v1/products~orderBy(name)?limit=2
```
This is equivalent to:
```
GET /v1/products~orderBy(name)~take(2)
```

**Important:** among query parameters, sorting runs before pagination, whatever their order in the URL. A path operator runs before every query parameter: `~take(2)?orderby=name` takes two and then sorts them.

**Example - parameter order doesn't matter:**
```
GET /v1/products?limit=10&orderby=name
GET /v1/products?orderby=name&limit=10
```
Both produce identical results because `orderBy` is applied before `take` in the canonical pipeline.

**Each of `orderby`, `limit`, `offset`, `after` and `format` may be given once.** A request repeating one of them answers `400`. Repeated `fields` and repeated filters are unaffected — see [Repeated Query Parameters](pagination.md#repeated-query-parameters).

**Best practice:** For maximum clarity, prefer explicit operators when order matters:
```
GET /v1/products~orderBy(name)~skip(20)~take(10)
```

---

<a id="see-also"></a>
## Related

- [Operators Reference](operators.md) — Usage patterns and recipes
- [Mapped Types](mapped-types.md) — Custom type transformations for `~map`
- [Examples](../guide/examples.md) — Practical curl examples
- [Overview](overview.md) — API basics and authentication
