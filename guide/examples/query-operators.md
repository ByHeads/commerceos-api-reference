# Query Operators Reference

Comprehensive reference for all query operators available in the CommerceOS API.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Advanced Query Patterns](./advanced.md) | [Reference Documentation](../../reference/)

---

## Collection Operators

```bash
# ~take(n) - Limit results
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~take(10)"

# ~skip(n) - Skip first n results
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~skip(20)~take(10)"

# ~first - Get first element
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~first"

# ~last - Get last element
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~last"

# ~count - Count elements. The answer is the bare number: 156
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~count"

# ~any - Whether there is an element: true or false
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~any"

# ~any(...) - Whether an element meets the predicates (false when no product has the name)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~any(name=nope)"

# On a list member of one product: whether it has a price above 500
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=ABC/prices~any(amount>500)"

# ~distinct - Unique values in a collection of scalars (NO parentheses!)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/{key}/languages~distinct"

# A plain member step does not project a member of a collection into a stream of scalars:
# products/status and products~map(status) are both a 404. Use ~distinctBy for objects,
# or a star segment for the values: products/*status~distinct answers ["Active"].

# ~distinctBy(field) - Unique objects by field
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~distinctBy(status)~take(10)"

# ~flat - Flatten nested arrays one level (NO parentheses!)
# A member step after a collection is a 404, so address one receipt and read its items
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=EXA00000000001/items~flat~take(100)"

# ~orderBy(field) - Sort ascending
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~orderBy(name)"

# ~orderBy(field:desc) - Sort descending
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~orderBy(name:desc)"
```

---

## Projection Operators

```bash
# ~just(...) - Select specific fields
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~just(name,identifiers)"

# ~just with path aliasing
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~just(sku:identifiers/key,productName:name)"

# ~with(...) - Include related entities
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~with(prices,categories)"

# ~with nested take
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~with(prices~take(3))~take(10)"

# ~without(...) - Exclude fields
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents~without(addresses)"
```

---

## Filter Operators

```bash
# ~where(condition) - Filter by condition
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(status=Active)"

# Equality check
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people~where(givenName=Ann)"

# @type cannot be filtered on: ~where(@type=person) answers 200 [] whatever the data holds.
# Read the typed collection instead: /people, /companies, /stores, /product-families

# Not equal
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(status!=Inactive)"

# Pattern match (contains)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(name=~iPhone)"

# Not contains
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(name!~test)"

# Greater than / less than
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices~where(amount>100)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/prices~where(amount<=50)"

# Truthy check (field exists and has value)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships~where(creditAllowed)"

# Falsy check
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(!hidden)"

# Nested path filter
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(customer/identifiers/com.example.customerId=C-1)"

# ~either(...) - OR semantics: rows matching any predicate
# (~where AND-combines predicates; ~either OR-combines them)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~either(status=Active,status=Pending)"

# ~either across different fields (a case ~where cannot express)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~either(status=Inactive,name=~Apple)"

# Combine ~either with ~where for (A OR B) AND C
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~either(status=Inactive,name=~Apple)~where(name=~Pro)"

# A predicate with no field name compares the piped value ("=Martin" is "$this=Martin").
# /people/*givenName reads the member from every person, so the filter sees plain strings
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/*givenName~where(=Martin)"

# Contains, the same way
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/*givenName~where(=~Mar)"

# Either spelling, each condition tested on its own
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/*givenName~either(=Jean,=Martin)"

# How many of them are "Jean"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/*givenName~count(=Jean)"

# Whether one of them is "Martin": true
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/*givenName~any(=Martin)"

# Filter on a list member, on the server: the products that carry a label
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(labels~any(identifiers/com.example.labelId=sale))~just(name)"
# Response: [{"@type": "product", "name": "Phone Pro"}]

# The products that have a price above 500, and those that have no price at all
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(prices~any(amount>500))~just(name)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(!prices~any)~just(name)"

# ~where(prices~any) selects what ~where(prices~count>0) selects
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(prices~any)~count"

# WRONG - the predicate outside the parentheses compares true or false with the code: []
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(gtin~any=7312345000038)"
# RIGHT
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(gtin~any(=7312345000038))~just(name,gtin)"
```

> Without a `~just(…)` after it, a filter with `~any` or `~count` in its predicate adds one member to each element of
> the answer, named after the predicate: `"labels~any(identifiers/com.example.labelId=sale)": true`,
> `"prices~count": 1`. See [`~any`](../../reference/operators.md#any-whether-there-is-an-element).

> The long form `~where($this=Martin)` is an equivalent spelling.
>
> Use the no-field-name predicate once the pipeline has narrowed to scalars and there is no member left to name; on a collection of objects,
> keep naming the member (`/v1/people~where(givenName=Martin)`). Every comparison operator takes the form — `=`,
> `!=`, `>`, `<`, `>=`, `<=`, `=~`, `!~` — wherever predicates are accepted. Two edges: `~where(=)` means "equals the
> empty string", and a bare `!` is a `400` because negation needs a path (`~where(!done)`).
> See [Predicates](../../reference/operators.md#a-predicate-may-open-with-its-operator).

---

## Star Segments

A segment that begins with `*` reads the rest of the segment on each part of what is before it.

```bash
# On a list: the member of every element, as a list
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people~take(2)/*fullName"
# Response: ["Carl Shade", "Jean Globe"]

# On an object: the segment on every member the object shows, as an object without @type
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=anna/*length"
# Response: {"identifiers": null, "fullName": 9, "givenName": 4, "familyName": 4}

# Choose the members before the star
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=anna~just(givenName,fullName)/*length"
# Response: {"givenName": 4, "fullName": 9}

# A segment that reads nothing is not a 404: every member is null
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=anna/*nosuch"
# Response: {"identifiers": null, "fullName": null, "givenName": null, "familyName": null}

# Add the answer to the object under an alias (~just(x:*length) answers "x": {})
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=anna~with(lengths:*length)"

# On an object it is read only: 400
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=anna/*length" \
  -H "Content-Type: application/json" -d '5'
# "details": "A path that reads '*<segment>' on the members of an object is read only: '/v1/people/com.example.personId=anna/*length'"

# On a scalar it is not there: 404
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=anna/fullName/*length"
```

See [Star Segments](../../reference/operators.md#star-segments).

---

## Transformation Operators

```bash
# ~map(mappedTypeName) - Transform using a pre-defined mapped type
# NOTE: ~map ONLY accepts mapped type names, not field selectors!
# Use path navigation or ~just to extract fields instead
# com.heads.receipt-csv is there on a tenant set up with the default mapped types;
# GET /v1/mapped-types/mappedTypeName=com.heads.receipt-csv tells (null when it is not)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~map(com.heads.receipt-csv)"

# To read one member of one element, use path navigation:
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/name"

# To project specific fields, use ~just:
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~just(name,status)"

# ~typeless - Remove @type annotations (NO parentheses!)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~first~typeless"

# ~entries - Convert a keyed object to an array of {key, value}
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.heads.id=ourcompany/addresses~entries"

# ~entries~with(index) - add a 1-based position (a plain ~entries has no index member)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.heads.id=ourcompany/addresses~entries~with(index)"
```

> **`~entries` needs an object.** Pointed at a *collection* — of scalars or of resources — it returns one wrapper per
> element carrying neither key nor value (`[{"@type":"entry"},{"@type":"entry"}]`), at `200` and with no error. The
> count survives and the data does not. See [`~entries`](../../reference/operators-catalog.md#entries).

### Splitting a String

`/={separator}` on a string returns a real array, so the array operators chain onto it.

```bash
# Split a product name on "-" (written //= because the member follows the usual /)
# If name is "AB-CD" → ["AB","CD"]
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=ABC/name//=-"

# Split, then keep one piece — the usual way to pull the tail off a composite identifier
# If name is "AB CD EF" → "EF"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=ABC/name//=%20~last"

# An operator does not chain onto a separator that ends in "-": park the split in an alias
# If name is "AB-CD-EF" → "EF"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=ABC~with(parts:name//=-)/parts~last"

# Response: { "tail": "wdajdi21jdj2j123" }
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/new~with(tail:'32891238%3Awdajdi21jdj2j123'//=%3A~last)"

# ~join is the inverse: re-punctuate a value in one request
# If name is "AB:CD" → "AB_CD"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=ABC/name//=%3A~join(_)"

# Percent-encode a separator the surrounding syntax already uses: %2F for "/"
# (a raw "/" would be read as the next path step, leaving an empty separator)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=ABC/name//=%2F~count"

# A bare space is never read as a separator — send it encoded
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=ABC/name//=%20~last"
```

> **A separator that never occurs is not an error.** The split returns a one-element array holding the whole string, with a `200` — so a mis-encoded separator looks like a successful split. See [Splitting a String into an Array](../../reference/primitives.md#splitting-a-string-into-an-array).

---

## Parameterless Operators (NO parentheses!)

| Operator | Purpose |
|----------|---------|
| `~first` | First element |
| `~last` | Last element |
| `~count` | Count elements |
| `~any` | Whether there is an element |
| `~distinct` | Unique values in a collection of scalars (`languages~distinct`); for objects use `~distinctBy(member)` |
| `~flat` | Flatten arrays |
| `~typeless` | Remove @type |

Empty parentheses do not mean one thing on these. `~first()`, `~last()`, `~count()` and `~any()` answer as the bare
operator: `products~count()` is the count, and `products~first()~just(name)` the first product. `~flat()` is a `404`,
while `~distinct()` and `~typeless()` answer `200 null` over a collection and leave you
hunting for an error that never arrives. Write them all bare.

`~first`, `~last`, `~count` and `~any` do take one thing between parentheses — a *predicate*, filtering before the reduce
(`~count(=Jean)`). `~last(1)` is a filter that matches nothing and answers `null`.

For an operator that *takes* an argument the rule is different: parentheses are not what matters, the argument is. A
bare `~where` and a `~where()` are the same request, and only five operators refuse to run without an argument —
`~take`, `~orderBy`, `~distinctBy`, `~map` and `~renderTemplate`, each with a `400` naming itself and the shape it wants:

```bash
# WRONG - 400 "Operator 'take' requires an argument — write '~take(<number>)'."
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~take"

# RIGHT
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~take(2)"
```

Every other one answers `200` and runs with no argument, so a forgotten predicate or projection is silent —
`products~where~count` is the whole collection and `products~just` strips every member. `~order`, `~join` and `~array`
are the ones where the no-argument default is what you wanted, so `~array`, `~array()` and `~array('a','b')` are all
valid ([details](../../reference/operators-catalog.md#array)).

See [gotcha 9](../../reference/common-gotchas.md#9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error).

---

## Encoded Comparators, `~metadata`, `~renderTemplate`, a Finder with Several Filters

```bash
# < and > may arrive percent-encoded (%3C, %3E), as a browser sends them. Encode the comparator only, never the =
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(name%3E=N)~just(name)"
# → names are compared by character code: "Product 1" matches and "Canvas Tote" does not, and every
#   name that opens in lower case matches, because lower case sorts after capitals
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~where(timestamp%3E2026-01-01T00:00:00.000Z)"

# A filter key that no type of the collection declares is a 400, in ~where and as a query parameter
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(nmae=~A)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products?nosuchparam=1"
# → 400 {"@type":"bad request", …, "details":"Invalid where key 'nmae': field not found"}

# ~metadata - describe a collection, an element, one member
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~metadata"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/name~metadata"
# → {"type":"strict string?","description":"The name of the product node","examples":["Explorer Gear"]}
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~metadata/members/status"
# → {"type":"'Active', 'Inactive' or 'Pending'","description":"The status of the product, indicating whether it is active, inactive, or pending"}

# ~renderTemplate(templateId=…) - one text for each object (pos:read beside the scope of the object)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=EXA00000000001~renderTemplate(templateId=receipt-line)"
# → "Sold by Harbour store"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~orderBy(timestamp)~just(identifiers)~with(receipt_string:~renderTemplate(templateId=receipt-line))"

# A finder with a list of filters and a path after @find answers once for each filter, in order
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/receipts/@find/results~just(identifiers)" \
  -H "Content-Type: application/json" \
  -d '[{"seller": {"identifiers": {"com.example.storeId": "ST-A"}}}, {"seller": {"identifiers": {"com.example.storeId": "ST-B"}}}]'
# → [[{…EXA00000000001…},{…EXA00000000002…},…],[{…EXB00000000001…}]]
```

See [`~metadata`](../../reference/operators-catalog.md#metadata), [`~renderTemplate`](../../reference/operators-catalog.md#rendertemplateparameters) and [Finders](../../reference/resource-patterns.md#finders).

---

## Query Parameter Alternatives

```bash
# Filter and limit with query params
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products?status=Active&limit=3"

# Sort and paginate with query params
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products?orderby=name&offset=2&limit=2"

# Sort descending with query params
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products?orderby=name:desc&limit=3"

# Request all fields
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products?fields=all&limit=1"
```

---

## System Resources

```bash
# Get current timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/now"

# Generate UUID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/uuid"

# Connection test (returns constant string, not empty)
# Response: "･*★`ﾟ+✧`*ﾟ✦´★･ﾟ✧'*･"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/void"

# Build an ad-hoc object from selectors
# Response: {"id":"brod-melk","at":"2026-08-12T09:00:00.000Z"}
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/new~with(id:'Brod%20Melk'/ld,at:api/v1/now)"

# String literals accept members, including type-changing ones
# Response: {"shortCode":5,"version":42}
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/new~with(shortCode:'hello'/upper/length,version:'42'/num)"

# A literal that holds "," or "&" cannot be written inside ~with(…): the argument list is split
# at the character, bare or percent-encoded

# What this key is allowed to do
# Response: ["products:read","products:write","stock:read"]
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/scopes"

# One-request pre-flight check
# Response: ["products:write"] when granted, [] when not
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/scopes~where(\$this=products:write)"
```

> **Note:** The `/void` endpoint returns a constant string (`"･*★\`ﾟ+✧\`*ﾟ✦´★･ﾟ✧'*･"`) rather than an empty response. This is useful for testing API connectivity—a successful response confirms the API is reachable and responding.

> **`/v1/scopes` is the only way to find out whether a key may write.** It lists the credential's fine-grained scopes, with the legacy `read:api` and `write:api` groups already expanded into the names they stand for. Probing an endpoint cannot answer the same question: a read-only resource and its writable twin sit at the same path and answer a `GET` identically. Careful with the filtered form — a misspelled scope name answers `[]` just like one that is not granted, so compare against the whole array when the name comes from configuration. A misspelled *collection* is a plain `404`, so the two mistakes at least look different. See [Checking what a key can do](../../reference/overview.md#checking-what-a-key-can-do-v1scopes).

> **`/new` returns a bare object.** There is no `@type` key on the response — the endpoint assembles an ad-hoc object rather than materializing a declared type. See [Utility Endpoints](../../reference/overview.md#utility-endpoints) for the full description and [String Literals](../../reference/primitives.md#string-literals-as-a-starting-point) for what a quoted selector can do.

---

## Schema Introspection

Use the `/api/v1/elements/` endpoints to discover available types, properties, and methods in the API schema. This is useful for understanding what resources exist and what operations are available.

```bash
# Get all registered types
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/types"

# Get all properties across all types
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/properties"

# Get all methods across all types
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/methods"

# One type. An enum type lists its values under "enum", each with its title in every language
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/types/CameraBarcodeScannerDecoder~just(identifiers,enum)"
# → {"enum": {"Auto": {"title": {"en-US": "Auto (recommended)", "sv-SE": "Auto (rekommenderas)", …}}, "Native": {…}, …}}

# Define a property of products: a PUT at Product::x<Name> with an objectType (String, Numeral,
# Flag, or UserDefinedEnum with its "values"). Scope: elements. Another Product:: id that names
# no property answers 400 with the rule for the name. See Working with Products → Defining a property
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xSize" \
  -H "Content-Type: application/json" \
  -d '{"objectType": "UserDefinedEnum", "values": ["S", "M", "L"], "title": {"en-US": "Size"},
       "description": {"en-US": "The size printed on the label"}}'

# Every element carries a title and a description: "An explanation of the element for
# its users; a field shows it in a tooltip beside its label"
# (Product::xSize is the property that the PUT above defines)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xSize~just(identifiers,title,description)"
# → {"@type": "property", "identifiers": {"elemId": "Product::xSize"}, "title": {"en-US": "Size"},
#    "description": {"en-US": "The size printed on the label"}}

# The type a property is declared on and the type of its value; for a method, thisType and
# resultType. Each is the id of an element under /v1/elements/types/. Not in the default body
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xSize~with(subjectType,objectType)"
# → {"@type": "property", "identifiers": {"elemId": "Product::xSize"}, "name": "xSize", "title": {"en-US": "Size"}, "published": true,
#    "subjectType": "Product", "objectType": "xSizeEnum"}
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/methods~where(thisType=Product)~take(1)~with(thisType,resultType)"
# → [{"@type": "method", "identifiers": {"elemId": "Product::…()"}, "name": "…", "title": {},
#     "published": false, "thisType": "Product", "resultType": "Numeral"}]

# Title an external identifier before any record carries it, so the back office shows
# the title instead of the raw key. Under Instance::, only a namespaced key (exactly three
# dot-separated parts) can be defined this way; a key of another shape answers 404.
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Instance::com.example.promotionCode" \
  -H "Content-Type: application/json" \
  -d '{"title": {"en-US": "Promotion code", "sv-SE": "Kampanjkod"}}'
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Instance::com.example.promotionCode"
# → {"@type": "property", "identifiers": {"elemId": "Instance::com.example.promotionCode"}, "name": "com.example.promotionCode", "title": {…}, "published": false}
# A record posted afterwards with "identifiers": {"com.example.promotionCode": "6789"} carries it,
# and /v1/<collection>/com.example.promotionCode=6789 resolves. GET of a key nobody has
# defined is 200 null (not 404); PATCH on it is 404.
```

For detailed resource schemas, use the OpenAPI specification:

```bash
# Get the full OpenAPI specification. It is served as JSON
curl -X GET -u ":banana" "https://example.app.heads.com/openapi/spec.json"
```

The elements endpoints return:
- **types**: All registered entity types and their descriptions
- **properties**: All properties with their owning types and metadata
- **methods**: All available operations/methods

---

## Quick Reference

### HTTP Methods

| Method | Purpose | Example |
|--------|---------|---------|
| GET | Read | `GET /products` |
| POST | Create | `POST /products {...}` |
| PUT | Upsert (create, or update the members sent) | `PUT /products/key=123 {...}` |
| PATCH | Partial update | `PATCH /products/key=123 {"name": "..."}` |
| DELETE | Remove | `DELETE /labels/com.example.labelId=L1` |

### Common Identifier Patterns

| Resource | Identifier Pattern |
|----------|-------------------|
| Products | `com.example.sku=SKU-001` |
| People | `com.example.customerId=CUST-001` |
| Companies | `com.example.companyId=COMP-001` |
| Stores | `com.example.storeId=STORE-001` |
| Orders | `com.example.orderId=ORD-001` |
| Currencies | `currencyCode=SEK` |
| Countries | `countryCode=SE` |
| Languages | `languageCode=sv` |
| POS Terminals | `posTerminalName=Kassa%201` |
| POS Profiles | `posProfileId=default` |
| User Roles | `userRoleID=cos.cashier` |
| Templates | `templateId=default-receipt-template-se` |
| Mapped Types | `mappedTypeName=com.heads.receipt-csv` |
| Payment Methods | `methodId=com.heads.cash` |
| Receipts | `receiptID=RCP-2024-00001` |
