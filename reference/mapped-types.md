# Mapped Types

Mapped types are named mapping definitions stored in the API and used to transform data in two places:
- **Response mapping** via the `~map(<mappedTypeName>)` operator.
- **Request mapping** via the `X-Request-Map` header on write operations.

This document covers the storage model, lookup rules, and the selector language used in mapped type bodies.

> **Iterating on a new mapping?** Use [`POST /v1/mapped-types/dry-run`](mapped-types-dry-run.md) to execute a mapping inline against a sample document without installing it. The endpoint runs the production resolver statelessly — same operators, same primitives — and is the recommended way to validate a mapping before pushing it to a sync webhook.

---

## Body Formats

A mapped type `body` can be:
- **A single object** — the standard mapping definition where keys are output field names and values are selectors
- **An array** (pipeline) — a sequence of transformations applied in order

### Array Body (Pipeline)

When `body` is an array, its elements are steps. They are applied in order, each to the result of the step before it.

**The steps over a collection:**

- The first step is applied to each element of the collection. It is an object (a template: output name to selector) or a string (one selector). Its result is a list with one entry for each element.
- Each later step is applied to the result of the step before it. A string is a selector read on that result as a whole. An object is a template: it is applied to each entry where the result is a list, and to the one value where it is not.
- A later step that is a string takes the operators a path takes. With `{"n": "name"}` as the first step over `/v1/products`: `"~count"` answers the number of products, `"~take(2)"` a list of two (`[{"n": "1 kr"}, {"n": "2 kr"}]`), `"~last"` the last entry, `"~where(n=Widget)"` the entries with that name, and `"~orderBy(n:desc)"`, `"~take(2)"` as two steps the two last names. The names in such a step are those of the step before it (`n`), not those of the product.
- `"~first"` as the last step answers the first entry: one object where the answer would be a list.
- Without `"~first"` the answer is a list, also for an array body of one step.
- A step that reads nothing ends the steps there, and the map answers `null` with `200`.

**The steps over one element** (`<element>~map(<name>)`): the steps run in order on the element. `"~first"` of one object is that object.

**Inside the template of the first step**, a bare name (`name`) and `$this` read the element. `$prior` reads what the element stands in, the collection: `"$prior~count"`, `"$prior~first/name"`, `"$prior~map(com.example.receipt-row)"`. `$root` reads the collection as it reached the `~map`: with the body `[{"n": "name", "all": "$root~count"}, "~first"]`, `GET /v1/products~take(3)~map(<name>)` answers `{"n": "1 kr", "all": 3}`. `$prior` is the collection before a `~where` or a `~take` in the path: `"$prior~count"` in the same request counts every product. Read [Aggregation with $root](#aggregation-with-root) for the two.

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
  "labels": ["tags/0", "tags/1", "tags/2"],
  "mixedData": ["name", "status", "'constant'"]
}
```

Each element in the array is resolved independently, producing an array of values in the output.

---

## Storage and Lookup

**Identifiers**
- `identifiers.mappedTypeName` is the canonical name used by `~map(...)` and `X-Request-Map`. Write it with a dot (`com.example.product-export`): see Lookup below.

**Body storage**
- `body` is stored as a JSON string.
- On read, `body` is parsed as either a single object or an array (pipeline format).
- Within object bodies, array values in properties are treated as collections to resolve.

**Lookup**
- `~map(<name>)` resolves the mapped type by name. The name needs a dot: `~map` finds no mapped type whose `mappedTypeName` has none and answers `404`. Give every mapped type a reverse-domain name of your own (`com.example.product-export`).
- If the mapped type has no body, `NotFound` is thrown with: `There is no active mapped type with name '<name>'`.
- Note: The `active` flag is purely metadata; the lookup only checks for presence of a body.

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

**Note:** Use `$this` for the current item and `$root` for the collection being mapped (e.g., `$root~count` for collection totals).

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
- `items/count/str`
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

> **Critical: Existence-based, not value-based**
>
> The condition is an **existence check**, not a value comparison. It tests whether the selector resolves to a truthy value (exists and is not null/undefined/empty).

**What this means:**
- `"status ? status : 'none'"` — returns the status value if it exists, otherwise `'none'`
- `"field=value"` — this is NOT a comparison; it resolves as a path `field/=value`

**Correct patterns:**
```json
{
  "safePayment": "paymentType ? paymentType : 'Unknown'",
  "hasDiscount": "discount ? 'Yes' : 'No'",
  "fallback": "nonexistent ? nonexistent : 'Default'"
}
```

**For value-based logic**, use `~where()` filtering before mapping:
```bash
# Filter first, then map
GET /v1/products~where(status=Active)~map(com.example.active-export)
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
- `$index` -> array index of the current item

Names headed by `$` work inside `{...}` too: `name/+={$index}`, `name/=={$root~first/name}`.

Example from default mapped types:
```
"Receipt ID": "$prior/$prior/identifiers/receiptID"
```

> **In a sync webhook's `then.set`, these mean something different.** Selectors in a side-effect value are evaluated after delivery, so `$this` is the `out` **response data** and `$prior` is the **source object**. See [`then.set` key routing](sync-webhooks.md#thenset-key-routing). A member whose selector resolves to `undefined` is left out of the write, at any depth — a nested identifier the response does not carry stays on the record instead of being cleared; `null` clears.

**Config panel members.** `{<panel>/<member>}` in a selector reads a config panel member under the caller's scopes — `{com.example.vendor/tenantCode}`, shorthand for `{api/v1/context/com.example.vendor/tenantCode}`. A missing member resolves to the text `null`; `{<panel>/<member>!}` is strict and fails the resolution. See [Working with the Configuration Store → Placeholders](working-with/configuration-store.md#placeholders).

### 7) Variables

If a **key** in the mapping object starts with `$`, it defines a variable instead of emitting a field:
```
{
  "$seller": "seller",
  "Seller name": "$seller/name"
}
```

Variables can be reused in later selectors within the same mapping.

### 8) Nested objects and arrays

Mapping values can be objects (nested mappings) or arrays:
```
{
  "address": { "line1": "addresses/main/line1" },
  "tags": ["labels/0", "labels/1"]
}
```

Arrays are emitted as arrays of resolved values.

---

## Request Mapping (X-Request-Map)

> **⚠️ Experimental Feature**
>
> The `X-Request-Map` header is currently **experimental and non-functional** for most use cases. Selectors in mapped type bodies become REST paths during resolution, which requires type context that raw JSON request bodies lack. Until the resolver is updated to handle literal selectors for raw JSON input, **preprocessing data client-side is the recommended approach**.

Write operations can transform incoming JSON by specifying the `X-Request-Map` header.

**Intended behavior:**
- The incoming body is deserialized.
- Each item is mapped using the mapped type body.
- The mapped result is JSON-serialized to materialize computed values before write.

**Example (currently non-functional):**
```
PUT /v1/products
X-Request-Map: com.myapp.product-import

[
  {"sku":"P-1","title":"Widget","state":"Active"}
]
```

Mapped type body:
```json
{
  "identifiers": { "com.myapp.sku": "sku" },
  "name": "title",
  "status": "state"
}
```

### Why X-Request-Map Fails

The core issue is that selectors (e.g., `"sku"`, `"title"`, `"state"`) are resolved with `regularStringsMapping="reference"`, which converts them to REST paths (e.g., `/sku`). The REST pipeline then attempts to navigate these paths against the raw JSON object, but:

1. **Raw JSON lacks type information** — the resolver needs the API's type descriptors to navigate property paths
2. **No property descriptors** — `unify()` creates a dynamic Unit without `possibleTypes` or member definitions
3. **Path resolution fails** — without type context, the pipeline cannot resolve property access

**Potential future fixes:**
- Add a "dynamic object" type that wraps JSON and exposes properties as members
- Modify the resolver to use `regularStringsMapping="literal"` for X-Request-Map operations
- Create a custom Unit wrapper that provides type descriptors for JSON object keys

### Alternative: Client-Side Preprocessing

Until X-Request-Map is fixed, transform data client-side before sending:

```javascript
// Client-side transformation
const externalData = [
  { sku: "P-1", title: "Widget", state: "Active" }
];

const apiPayload = externalData.map(item => ({
  identifiers: { "com.myapp.sku": item.sku },
  name: item.title,
  status: item.state
}));

// Send transformed data directly
PUT /v1/products
Content-Type: application/json

[
  {
    "identifiers": { "com.myapp.sku": "P-1" },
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
