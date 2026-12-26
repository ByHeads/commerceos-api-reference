# Mapped Types

Mapped types are named mapping definitions stored in the API and used to transform data in two places:
- **Response mapping** via the `~map(<mappedTypeName>)` operator.
- **Request mapping** via the `X-Request-Map` header on write operations.

This document covers the storage model, lookup rules, and the selector language used in mapped type bodies.

> **Iterating on a new mapping?** Use [`POST /v1/mapped-types/dry-run`](mapped-types-dry-run.md) to execute a mapping inline against a sample document without installing it. The endpoint maps as a sync webhook maps — same operators, same selectors — and stores nothing. It is the recommended way to validate a mapping before pushing it to a sync webhook.

---

## Body Formats

A mapped type `body` can be:
- **A single object** — the standard mapping definition where keys are output field names and values are selectors
- **An array** (pipeline) — a sequence of transformations applied in order
- **A string**: one selector, where the answer is a single value

### Array Body (Pipeline)

When `body` is an array, its elements are steps. They are applied in order, each to the result of the step before it.

**The steps over a collection:**

- The first step is applied to each element of the collection. It is an object (a template: output name to selector) or a string (one selector). Its result is a list with one entry for each element.
- Each later step is applied to the result of the step before it. A string is a selector read on that result as a whole. An object is a template: it is applied to each entry where the result is a list, and to the one value where it is not.
- A later step that is a string takes the operators a path takes. With `{"n": "name"}` as the first step over `/v1/products`: `"~count"` answers the number of products, `"~take(2)"` a list of two (`[{"n": "Gadget"}, {"n": "Widget"}]`), `"~last"` the last entry, `"~where(n=Widget)"` the entries with that name, and `"~orderBy(n:desc)"`, `"~take(2)"` as two steps the two last names. The names in such a step are those of the step before it (`n`), not those of the product.
- `"~first"` as the last step answers the first entry: one object where the answer would be a list.
- A position does not reach an element of every list: `"items/0/quantity"` reads the first row's quantity on a receipt and `null`, with `200`, on a trade order. `"items~first/quantity"` reads the first row's quantity on both, so write that.
- Without `"~first"` the answer is a list, also for an array body of one step.
- A path step that reads nothing answers `404`: with `{"n": "fullName"}` as the first step, a second step `"nosuch/thing"` answers `404`, and so does `"nosuch/thing"` followed by `"~count"`. An object step after it is still made, from nothing: `"nosuch/thing"` followed by `{"x": "n"}` answers `200` `{"x": null}`. `200` `null` is what a last step `"$first"` answers (below).

**The steps over one element** (`<element>~map(<name>)`): the steps run in order on the element. `"~first"` of one object is that object.

**Inside the template of the first step**, a bare name (`name`) and `$this` read the element. `$prior` reads what the element stands in, the collection: `"$prior~count"`, `"$prior~first/name"`, `"$prior~map(com.example.receipt-row)"`. `$root` reads the collection as it reached the `~map`: with the body `[{"n": "name", "all": "$root~count"}, "~first"]`, `GET /v1/products~take(3)~map(<name>)` answers `{"n": "Gadget", "all": 3}`. `$prior` is the collection before a `~where` or a `~take` in the path: `"$prior~count"` in the same request counts every product. Read [Aggregation with $root](#aggregation-with-root) for the two.

**One object for a whole collection.** Write one template whose members all read `$prior`, then `"~first"`:

```json
{
  "identifiers": { "mappedTypeName": "com.example.receipts-zip" },
  "active": true,
  "body": [
    {
      "receipts": "$prior~map(com.example.receipt-row)",
      "items": "$prior~just(items~map(com.example.receipt-item-row))/*items~flat"
    },
    "~first"
  ]
}
```

The template is evaluated once for each element and gives the same object each time; `"~first"` keeps one. Over a collection that was filtered or cut in the path, write `$root` where the template says `$prior`, or the object holds the whole collection.

Over an empty collection there is no first entry: a body that ends in `"~first"` answers `404` `not found`, a body that ends in `"~count"` answers `0`, and a body of one step answers `[]`.

**`"$first"` is not a step.** It is not read as an operator, so it is a step that reads nothing: a `GET` with `~map` of an array body that ends in `"$first"` answers `200` `null` over a collection, and `404` over one object. Write `"~first"`. See [gotcha 146](common-gotchas.md#146-first-in-an-array-body-is-not-read-the-step-is-first).

---

## Using the ~map Operator

The `~map` operator applies a mapped type to transform API responses.

**Basic usage:**
```bash
# Transform products using a custom export format
GET /v1/products~map(com.example.export)

# Chain with other operators
GET /v1/products~where(status=Active)~map(com.example.export)~take(10)

# Apply to single item
GET /v1/products/com.example.sku=ABC~map(com.example.export)
```

**Key behaviors:**
- Single items return a single mapped object
- Collections return an array of mapped objects
- Output automatically strips `@type` annotations — unless the mapping body declares one of its own (`"'@type'": "'fixed reduction manual discount'"`), which survives, also when the body is reached as a singleton through `~map(name)` from another mapping and in `POST /v1/mapped-types/dry-run`
- Only mapped fields appear in output (existing fields not in the mapping are excluded)

See [Operators Reference](operators.md) for more on `~map` and other operators.

---

## Mapped Type Body Structure

A mapped type body is a JSON object where:
- **Keys** are the output field names
- **Values** are selectors, expressions, or nested mappings

```json
{
  "outputField": "selector/path",
  "aliasedField": "selector",
  "nested": { "child": "path/to/value" },
  "literal": "'static text'",
  "computed": "field1+':'+field2"
}
```

### Field Aliasing

Mapped types alias fields by using the desired output name as the key:

```json
{
  "productName": "name",
  "sku": "identifiers/com.example.sku",
  "lastUpdate": "updatedAt"
}
```

The key is the output field name; the selector path determines what value is retrieved.

### Arrays in Mapped Types

Array values resolve each element as a selector:

```json
{
  "labels": ["tags~first", "tags~last"],
  "mixedData": ["name", "status", "'constant'"]
}
```

Each element in the array is resolved independently, producing an array of values in the output.

---

## Storage and Lookup

**Identifiers**
- `identifiers.mappedTypeName` is the canonical name used by `~map(...)` and `X-Request-Map`. Write it with a dot (`com.example.product-export`): see Lookup below.

**Body storage**
- `body` reads as it was written: one object, an array of steps, or one selector as a string.
- Within object bodies, array values in properties are treated as collections to resolve.

**Lookup**
- `~map(<name>)` resolves the mapped type by name. The name needs a dot: `~map` finds no mapped type whose `mappedTypeName` has none and answers `404`. Give every mapped type a reverse-domain name of your own (`com.example.product-export`).
- A name whose mapped type has no body answers `404` `There is no active mapped type with name '<name>'`.
- A mapped type is not deleted. `DELETE /v1/mapped-types/mappedTypeName=<name>` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the mapped type reads as before and still maps. `DELETE` does not set it inactive: one that read `"active": true` still reads `"active": true`. To stop it, write its `body` as `null`: `PATCH` with `{"body": null}`. See [gotcha 161](common-gotchas.md#161-delete-of-a-mapped-type-removes-nothing).
- `~map(<name>)` and `X-Request-Map` do not read `active`: the lookup only checks for a body. A sync webhook's `map` does: a webhook whose mapped type reads `"active": false` sends its elements unmapped. See [Sync Webhooks](sync-webhooks.md#2-transform-data-map).

---

## Map Operator Behavior

**Settings:**
- Output removes `@type` annotations; a type the body declares itself (`"'@type'": "'<type name>'"`) is kept, so a mapping that produces a typed write body — a discount, a stock entry — names its type this way
- Spaces inside selectors become concatenation boundaries
- Output contains only mapped fields (clears existing subunits)
- No implicit field expansion outside the mapping

**Single vs collection**
- Mapping a **single item** returns one mapped object.
- Mapping a **collection** returns an array of mapped objects.
- An array body that ends in `"~first"` answers one object over a collection; without that step the answer is a list. See [Array Body (Pipeline)](#array-body-pipeline).

---

## Aggregation with $root

Use `$root` when a mapping needs a figure of the whole collection it maps, such as the number of elements. `$root` is the input of the `~map`: see [`$root`: the input of the `~map`](#root-the-input-of-the-map).

**Example: Including collection count**
```json
{
  "name": "name",
  "totalInCollection": "$root~count"
}
```

When mapped over a collection, each result includes the number of elements mapped.

`$prior` is one step back from the element in the path that led to it. Over a top-level collection that was filtered, that is the collection before its `~where`, so `$prior~count` counts more than was mapped.

> **Note:** Use `$this` for the current item and `$root` for the collection being mapped (e.g., `$root~count` for collection totals).

### `$root`: the input of the `~map`

`$root` is the input of the `~map` the selector runs in: the collection as it reached the `~map` (after a `~where`, the filtered one), or the one object. Inside a nested `~map`, `$root` is the input of the inner one. It works in a mapped type body, in a sync webhook's `map` and in [`POST /v1/mapped-types/dry-run`](mapped-types-dry-run.md).

`$prior` is not the same thing on every collection. Over a top-level collection that was filtered, `$prior` is the collection before its `~where`; over the rows of an object, `$prior` is not the owner. `$root` says what you mean in both cases:

| Selector | What it reads |
|----------|---------------|
| `$root~first/name` | A member of the first element mapped |
| `$root/$prior/<member>` | A member of the owner of the mapped collection: the receipt of the mapped receipt rows |
| `name/=={$root~first/name}` | Names headed by `$` work inside `{...}`: `{$index}`, `{$root...}` |

The mapped type `com.example.receipt-line`, with the body

```json
{
  "description": "description",
  "first": "$root~first/description",
  "receipt": "$root/$prior/identifiers/receiptID"
}
```

mapped over the rows of one receipt:

```bash
GET /v1/receipts/receiptID=EXA00000000001/items~map(com.example.receipt-line)
```

`200`:

```json
[
  { "description": "Anchor bolt", "first": "Anchor bolt", "receipt": "EXA00000000001" }
]
```

Over those rows a plain `$prior/identifiers/receiptID` answers `null`, and `$prior/$prior/identifiers/receiptID` the receipt's ID. More `$prior` hops than there are levels answer `null`, and a `??` fallback applies: `($prior/$prior/$prior/$prior/$prior/name ?? 'none')` answers `"none"`.

---

## Selector Language (Mapping Body)

Mapped type bodies are objects whose values can be selectors or nested mappings.

### 1) URI selectors and operators

Selectors behave like API paths:
- `identifiers/receiptID`
- `items~count/str`
- `discounts~map(com.heads.receipt-item-discount-line)/*line~join(;)`

Selectors may start with:
- `/` to anchor at the current item
- `/api/v1/...` to anchor at the API root
- `~` to apply operators directly

### 2) Literals

Wrap in single quotes to force a literal string:
- `"buyer/name ?? 'unknown'"`
- `"reason/name+':'+amount/str"`

A literal is a string like any other, so it can be followed by a `/` member chain or a `~` operator pipe — every [string member](primitives.md#string-operations) applies:

```json
{
  "slug":     "'Brød & Melk'/ld",
  "shortCode": "'hello'/upper/length",
  "version":  "'42'/num"
}
```
→ `{ "slug": "brød-melk", "shortCode": 5, "version": 42 }`

Note that `version` is the **number** `42`, not the string `"42"` — a type-changing member such as `/num` or `/dec` changes the emitted JSON type.

Content inside the quotes is verbatim, including slashes: `'a/b'/upper` is the string `A/B`, and a fully quoted `'/not/a/path'` stays the string `/not/a/path`. An unknown member resolves to `null` rather than raising an error, so a literal-derived field that comes back `null` usually means a misspelled member name.

With `+` concatenation the operands are split before each is resolved, so a member binds to its own operand: `"'PRE'/lower+name"` emits `"pre"` followed by the value of `name`.

> **In a URL, not a mapping body?** The same literals work in `~with(...)` / `~just(...)` selectors, but a comma or `?` inside the quotes is consumed by the URL parser before the literal is read — percent-encode them as `%2C` and `%3F`. See [String Literals as a Starting Point](primitives.md#string-literals-as-a-starting-point).

### 3) Null-coalescing

Use ` ?? ` (note required spaces) to provide a fallback:
- `"buyer/name ?? ''"`

### 4) Ternary expressions

Use `cond ? trueExpr : falseExpr` for conditional output:
- `"paymentType ? paymentType : 'unknown'"`

> **The condition is read as a selector**
>
> The first branch is taken when the condition resolves to a value that is neither missing, `null`, empty nor `false`.

**What this means:**
- A plain member tests that the member has a value: `"description ? 'Yes' : 'No'"`. A decimal of `0` has a value.
- A comparison member makes the condition depend on the value: `"name/==Widget ? 'is widget' : 'other'"` answers `"is widget"` for the product named `Widget` and `"other"` for the others, and `"gtin~count/>1 ? 'many' : 'few'"` answers `"many"` for a product with two GTINs.
- `"name=Widget"` is read as `name/=Widget`, which is that comparison: alone it answers `true` or `false`.

**Correct patterns:**
```json
{
  "safePayment": "paymentType ? paymentType : 'Unknown'",
  "hasDiscount": "discount ? 'Yes' : 'No'",
  "isActive": "status=Active ? 'yes' : 'no'",
  "fallback": "nonexistent ? nonexistent : 'Default'"
}
```

### 5) Concatenation

Use `+` to concatenate values and literals:
- `"identifiers/receiptID+':'+timestamp/str"`

If all parts are primitive, the result becomes a string. If any part is non-primitive, a flattened array is returned.

### 6) Context references

Special prefixes navigate the data graph:
- `$this` -> current item
- `$prior` -> parent item (repeatable: `$prior/$prior/...`)
- `$root` -> the input of the `~map` the selector runs in; `$root/$prior/<member>` reads the owner of the mapped collection ([details](#root-the-input-of-the-map))
- `$index` -> the position of the current item in the list it stands in, from 0, inside a `~map` over a list. Over a top-level collection that a `~where` filtered it is not the position among the elements mapped: it is the element's position in the collection before the filter, also after `~take` and `~orderBy`; over one element it is no number. Number rows in a mapped type reached through `~map` over a list of the object (`items~map(<name>)`).

Names headed by `$` work inside `{...}` too: `name/+={$index}`, `name/=={$root~first/name}`.

Example from default mapped types:
```
"Receipt ID": "$prior/$prior/identifiers/receiptID"
```

> **In a sync webhook's `then.set`, these mean something different.** Selectors in a side-effect value are evaluated after delivery, so `$this` is the `out` **response data** and `$prior` is the **source object**. See [`then.set` key routing](sync-webhooks.md#thenset-key-routing). A member whose selector resolves to `undefined` is left out of the write, at any depth — a nested identifier the response does not carry stays on the record instead of being cleared; `null` clears.

**Config panel members.** `{<panel>/<member>}` in a selector reads a config panel member under the caller's scopes — `{com.example.vendor/tenantCode}`, shorthand for `{api/v1/context/com.example.vendor/tenantCode}`. A missing member resolves to nothing: a selector that is the placeholder alone answers `null`, a placeholder joined with `+` adds nothing (`"'x-'+{com.example.vendor/tenantCode}"` answers `"x-"`), and inside a member argument it is the text `null` (`"name/+={com.example.vendor/tenantCode}"` answers the name followed by `null`). The same holds for the short form on a name that is no panel; the long form `{api/v1/context/<name>/<member>}` on a name that is no panel answers `404` `No config panel is named <name>` (under a key that reads every panel; in the path of a request the short form answers `404` too, see [Placeholders](working-with/configuration-store.md#placeholders)). `{<panel>/<member>!}` is strict and fails the resolution. See [Working with the Configuration Store → Placeholders](working-with/configuration-store.md#placeholders).

### 7) Variables

A **key** that starts with `$` does not define a variable. The key is printed as a member of the answer, and a selector that reads `$name/…` resolves to `null`, in `~map` and in dry-run alike:
```
POST /v1/mapped-types/dry-run

{
  "mapping": {
    "$seller": "seller",
    "Seller name": "$seller/name",
    "plain": "seller/name"
  },
  "input": {"seller": {"name": "Harbour"}}
}
```
```json
{"@type": "mapped type dry-run response", "resolved": {"$seller": {"name": "Harbour"}, "Seller name": null, "plain": "Harbour"}}
```

Write each path in full: `"Seller name": "seller/name"`.

### 8) Nested objects and arrays

Mapping values can be objects (nested mappings) or arrays:
```
{
  "address": { "line1": "addresses/main/line1" },
  "tags": ["labels~first", "labels~last"]
}
```

Arrays are emitted as arrays of resolved values.

### 9) Mapping a value through a table: `~case`

`~case(key=value,…)` in a mapping value maps a value through a table. The first pair whose key equals the value wins, and the pair with an empty key is the default:
```
{
  "status": "state~case(on=Active,=Inactive)"
}
```

With this body in a mapped type named by `X-Request-Map` on `PUT /v1/products`, an item with `"state": "on"` is stored with `status` `Active` and an item with `"state": "off"` with `status` `Inactive`. `~case` belongs in the body of a mapped type, not in the address of a request.

---

## Request Mapping (X-Request-Map)

A `PUT` that names a mapped type in the `X-Request-Map` header has its body mapped before it is written: each item of the body is mapped with the mapped type's body, and the result is written as if it had been sent. The selectors read the members of the incoming JSON (`"sku"`, or `"article/number"` for a nested one).

```
PUT /v1/products
X-Request-Map: com.example.product-import

[
  {"sku":"P-1","title":"Widget","state":"Active"}
]
```

```json
[{"@type": "product", "identifiers": {"@type": "common identifiers", "key": "…", "com.example.sku": "P-1"}, "name": "Widget", "gtin": [], "status": "Active"}]
```

Mapped type body:
```json
{
  "identifiers": { "com.example.sku": "sku" },
  "name": "title",
  "status": "state"
}
```

- The body is one object or a list of them, on the collection or on one element (`PUT /v1/products/com.example.sku=P-1`). The answer is a list in each case
- A second `PUT` of the same body updates the same products
- A header that names no mapped type, or one without a body, answers `404` `There is no active mapped type with name '<name>'`, and nothing is written. `active` is not read: a mapped type that reads `"active": false` still maps the body
- **The header works on `PUT` only.** A `POST` or a `PATCH` that carries it answers `500` `internal error` with `details` `There is no active transaction.`, and nothing is stored: after such a `POST` of a new product, a `GET` at its identifier answers `200` `null`

### Alternative: Client-Side Preprocessing

For a `POST` or a `PATCH`, transform the data on your side before sending:

```javascript
// Client-side transformation
const externalData = [
  { sku: "P-1", title: "Widget", state: "Active" }
];

const apiPayload = externalData.map(item => ({
  identifiers: { "com.example.sku": item.sku },
  name: item.title,
  status: item.state
}));

// Send transformed data directly
PUT /v1/products
Content-Type: application/json

[
  {
    "identifiers": { "com.example.sku": "P-1" },
    "name": "Widget",
    "status": "Active"
  }
]
```

---

## Default Mapped Types

Key patterns:
- **Receipt CSV export**: `com.heads.receipt-csv`
- **Receipt item CSV export**: `com.heads.receipt-item-csv`
- **Receipt payment CSV export**: `com.heads.receipt-payment-csv`
- **Receipt discount line**: `com.heads.receipt-item-discount-line`
- **Receipt ZIP bundle**: `com.heads.receipts-zip`, an array body over `$prior`

Examples:
```
GET /v1/receipts~map(com.heads.receipt-csv)
GET /v1/receipts~just(items~map(com.heads.receipt-item-csv))/*items~flat
GET /v1/receipts~just(payments~map(com.heads.receipt-payment-csv))/*payments~flat
```

The body of `com.heads.receipts-zip` ends in `"$first"`, which is not read: `GET /v1/receipts~map(com.heads.receipts-zip)` answers `200` `null`. A bundle of your own takes the same template and ends in `"~first"`:
```json
[
  {
    "receipts": "$prior~map(com.heads.receipt-csv)",
    "items": "$prior~just(items~map(com.heads.receipt-item-csv))/*items~flat",
    "payments": "$prior~just(payments~map(com.heads.receipt-payment-csv))/*payments~flat"
  },
  "~first"
]
```
