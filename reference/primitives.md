# Primitive Operations & Dynamic Members

This reference documents how to navigate and transform primitive values directly in URL paths.

> **Key Concept:** When you navigate to a primitive value (string, number, boolean, date-time), you can continue the path with operations that transform or query that value. These "dynamic members" let you build powerful single-request queries.

---

## Overview

After navigating to a resource property that holds a primitive value, you can append additional path segments to:
- Transform the value (case conversion, arithmetic, date math)
- Compare the value (equality, range checks)
- Extract parts (string slicing, date components)

**Example URL chain:**
```
GET /v1/people/com.example.id=123/name/length/neg
        └── resource lookup ──────┘    │      └── negate the number (returns negative length)
                                       └───────── get string length
```

To compare with a value, add a comparison operator:
```
GET /v1/people/com.example.id=123/name/length/>=10
        └── resource lookup ──────┘    │      └── comparison (returns boolean: is length >= 10?)
                                       └───────── get string length
```

---

## String Operations

Strings support character access, slicing, case conversion, and comparisons.

### Static Members

| Member | Returns | Description |
|--------|---------|-------------|
| `length` | number | Number of characters in the string |
| `lower` | string | Lowercase version |
| `upper` | string | Uppercase version |
| `trimmed` | string | Leading/trailing whitespace removed |
| `tr` | string | Same as `trimmed` |
| `urlEncode` | string | URL-encoded version |
| `urlDecode` | string | URL-decoded version |
| `base64` | string | Base64-encoded version |
| `true` | boolean | Truthy check (non-empty = true) |
| `bool` | boolean | Parse as boolean (`"true"` → true, `"false"` → false) |
| `num` | number | Parse as number (`null` if the text is no number) |
| `dec` | decimal | Parse as decimal |
| `hexint` | number | Parse hexadecimal text as an integer (`"ff"` → 255) |
| `str` | string | The string itself |
| `ld` | string | Lowercase with non-word chars replaced by dashes |
| `ls` | string | Lowercase with non-word chars replaced by underscores |
| `dash` | string | Non-word chars replaced by dashes |
| `score` | string | Non-word chars replaced by underscores |
| `fold` | string | ASCII folding (converts accented/special characters to ASCII equivalents) |
| `od` | string or null | The string itself; `null` stays `null` |
| `ordinal` | string | Each letter as two digits: `A` to `Z` become `01` to `26`, `a` to `z` become `28` to `53`, and a space, a dash or an underscore becomes `00`; digits stay (`'B'` → `"02"`, `'abc'` → `"282930"`) |
| `deformat` | string | Plain text of HTML or Markdown: tags and formatting marks are removed, and a block element becomes a line break (`'**Warm** _wool_'` → `"Warm wool"`) |

This table is a selection of a string's members.

### Dynamic Members (Index & Range)

| Pattern | Returns | Description |
|---------|---------|-------------|
| `{index}` | string | Character at position (0-based) |
| `-1` | string | Last character (negative indexing) |
| `{start}..{end}` | string | Substring from start to end (exclusive) |
| `..{end}` | string | Substring from beginning to end |
| `{start}..` | string | Substring from start to end of string |

**Index examples:**
```
GET /v1/products/com.example.sku=ABC/name/0        → first character
GET /v1/products/com.example.sku=ABC/name/-1       → last character
GET /v1/products/com.example.sku=ABC/name/2..5     → characters 2,3,4
GET /v1/products/com.example.sku=ABC/name/..3      → first 3 characters
GET /v1/products/com.example.sku=ABC/name/5..      → from position 5 to end
```

### Dynamic Members (Comparisons & Concatenation)

| Pattern | Returns | Description |
|---------|---------|-------------|
| `=={text}` | boolean | Equals comparison |
| `!={text}` | boolean | Not equals comparison |
| `>={text}` | boolean | Greater than or equal (lexicographic) |
| `<={text}` | boolean | Less than or equal (lexicographic) |
| `=~{text}` | boolean | Contains substring |
| `!~{text}` | boolean | Does not contain substring |
| `+={suffix}` | string | Append suffix |
| `-={prefix}` | string | Prepend prefix |
| `+~{text}` | string | Smart concatenation (avoids duplicate overlap) |
| `-~{text}` | string | Smart prefix: prepends, without repeating an overlap (`"abc"` with `-~xab` → `"xabc"`) |
| `<~{a;b;c}` | boolean | The value is one of a `;`-separated list |
| `~~{pattern}` | boolean | Regular expression test |
| `!!` | string or null | The string itself, or `null` when it is empty |
| `==null` / `!=null` | boolean | Is / is not null |
| `/={separator}` | string[] | Split into an array on the separator — see [Splitting a String into an Array](#splitting-a-string-into-an-array) |

**Examples:**
```
GET /v1/products/com.example.sku=ABC/name/upper
# Returns: "PRODUCT NAME" (uppercase)

GET /v1/products/com.example.sku=ABC/name/=~Widget
# Returns: true if name contains "Widget"

GET /v1/products/com.example.sku=ABC/name/+=_v2
# Returns: "Product Name_v2" (appended)

GET /v1/products/com.example.sku=ABC/name/==Widget
# Returns: true if name equals "Widget"

# Smart concatenation (+~) avoids duplicate overlap:
# If name is "Product ABC" and we use +~ABC123:
GET /v1/products/com.example.sku=ABC/name/+~ABC123
# Returns: "Product ABC123" (overlap "ABC" detected, not duplicated)

# ASCII folding for search normalization:
GET /v1/people/com.example.id=123/fullName/fold
# If fullName is "Müller" → returns: "Muller"
# If fullName is "Æther" → returns: "AEther"
# If fullName is "naïve" → returns: "naive"
```

A member with a fixed set of values, such as a product's `status`, reads `length` and a character by its index, and nothing else of this table: `status/==Active`, `status/=~Act` and `status/upper` are a `404`. To test such a member, filter: `GET /v1/products/com.example.sku=ABC~any(status=Active)`.

> **A literal `~` in an operand must be written `%7E`.** A `~` normally ends the current segment and starts an operator, so a suffix, prefix or comparison operand that contains one has to be encoded — `name/+=%7Ev2` appends `~v2`. See [Escaping a Tilde in an Operand](#escaping-a-tilde-in-an-operand) for the exact rule.

### Splitting a String into an Array

`/={separator}` splits the string on the separator and returns a **`string[]`**. In a URL the member follows the usual `/` path separator, so it is written with two slashes:

```
GET /v1/products/com.example.sku=ABC/name//=-
# If name is "AB-CD" → returns: ["AB","CD"]
```

The separator is everything after `/=`, taken literally — it can be more than one character (`//=--`), and it is not a pattern or regular expression.

Two properties are worth stating explicitly:

- **`/=` is one token with two behaviours, chosen by the type of the value it is applied to.** On a [number](#dynamic-members-arithmetic) or [decimal](#decimal-operations) it divides (`amount//=2` halves a price's amount); on a string it splits (`name//=-`). There is no separate split token to remember.
- **A separator that does not occur yields a one-element array** holding the whole string — not `null`, not an error. `"ABCD"//=-` returns `["ABCD"]`.

#### Chaining array operators onto the result

The result is a real array, so the [array operators](operators-catalog.md) apply to it directly: `~first`, `~last`, `~count`, `~take(N)`, `~skip(N)`, `~flat`, `~join(...)`.

"Split, then keep one piece" is the usual reason to reach for the member at all — pulling the tail off a composite external identifier, for example:

```
GET /v1/products/com.example.sku=ABC/name//=%20~last
# If name is "AB CD EF" → returns: "EF"

GET /v1/new~with(tail:'32891238%3Awdajdi21jdj2j123'//=%3A~last)
# Returns: { "tail": "wdajdi21jdj2j123" }
```

`~join(...)` is the inverse and re-assembles the pieces, so a split/join pair can re-punctuate a value in one request:

```
GET /v1/products/com.example.sku=ABC/name//=%3A~join(_)
# If name is "AB:CD" → returns: "AB_CD"
```

The pieces are reachable only through the `~` operators — an array index is not a member of the result, so `//=%3A/0` does not return the first piece. (`/length` does work, and equals `~count`.)

An operator does not chain onto a separator that ends in `-`: `//=-` splits, and `//=-~last` answers the whole string in a one-element array, because `-~` is read as a member token ([Escaping a Tilde in an Operand](#escaping-a-tilde-in-an-operand)). Park the split in an alias and navigate to it: `~with(parts:name//=-)/parts~last`.

#### Encoding the separator

The separator sits inside a URL, and the URL is parsed before the separator is read. Encode any character the surrounding syntax already uses:

| Separator | Write it as | Why |
|-----------|-------------|-----|
| `/` | `%2F` | A raw `/` ends the segment — see the empty-separator note below |
| space | `%20` | Whitespace is expression syntax, never a separator |
| `?` | `%3F` | A bare `?` starts the query string |
| `(` / `)` | `%28` / `%29` | Closes an operator's argument list |
| `,` | `%2C` | In a path, `//=%2C` splits on a comma. Inside `~with(...)` / `~just(...)` a comma ends the current argument, encoded or bare, and no spelling splits on it there |
| `:` | `%3A` | Inside `~with(...)` / `~orderBy(...)`, separates the alias from the selector |

A `-` is written bare: `//=-` splits on hyphens. A split on `+` or on `~` is not described here: neither splits and chains as written.

An **empty** separator splits the string into individual characters, and that is what a raw `/` degrades into rather than an error: in `//=/` the separator ends at the second `/` and the rest is read as the next path step, so `"AB-CD"` comes back as `["A","B","-","C","D"]`. Write `//=%2F` to split on a slash.

#### Escaping a Tilde in an Operand

A `~` ends the current selector segment and starts an operator — **except** directly after `+`, `<`, `-`, `~`, `=` or `!`, where it is read as part of a two-character member token (`+~`, `<~`, `-~`, `~~`, `=~`, `!~`).

So an ordinary member operand that needs a literal `~` — a suffix, a prefix or a comparison value — must encode it as `%7E`, or it will be read as the start of an operator:

```
GET /v1/products/com.example.sku=ABC/name/+=%7Ev2
# Appends "~v2"
```

The same rule decides where an operand ends, so it also blocks an operator from chaining onto a member whose operand ends in one of those six characters. In `/+=z-~count` the `-~` is read as a member token and `~count` becomes operand text rather than an operator. The way round it is to park the member in a `~with(...)` alias and navigate to it — the `/` before the alias name ends the segment, so the operator that follows is read as an operator (`~with(b:name/+=z-)/b~count`).

The `//={separator}` position follows the same rule: an operator does not chain onto a separator that ends in one of those characters, so `//=-~last` does not keep the last piece. Use the alias form above.

### Printf Formatting

Strings support printf-style formatting:

| Pattern | Description |
|---------|-------------|
| `%s` | String value |
| `%.{n}s` | String truncated to n characters |
| `%{width}s` | Pad to a minimum width (use `-` for left align, `0` for zero-pad) |
| `%%` | Literal percent sign |

In a URL the `%` of a format is followed by characters that can form a percent-escape. Where the two characters after `%` are hexadecimal digits (`%30s`, `%05d`, `%5d`, where `5d` is an escape), write the `%` as `%25`: `name/%2530s` pads to 30, `length/%2505d` answers `"00018"`. `%-30s`, `%.10s`, `%5s`, `%d` and `%.2f` are written as they stand.

**Example:**
```
GET /v1/products/com.example.sku=ABC/name/%.10s
# Returns: first 10 characters of name
```

### String Literals as a Starting Point

Everything above works on a value you navigated to. It also works on a **string literal** — a value you write inline, wrapped in single quotes. A literal can be followed by a `/` path or a `~` operator pipe exactly like any other string:

```
GET /v1/new~with(tail:'32891238%3Awdajdi21jdj2j123'//=%3A~last)
# Returns: { "tail": "wdajdi21jdj2j123" }
```

Literals are accepted anywhere a selector is: `~with(...)` and `~just(...)` arguments, [mapped type](mapped-types.md#2-literals) bodies, and sync-webhook `body` / `url` selectors. (`/v1/new` above is the [utility endpoint](overview.md#utility-endpoints) that builds an object out of whatever selectors you hand it — handy for trying a literal in isolation.)

**Chaining works the same way as on a navigated string:**

| Selector | Result |
|----------|--------|
| `'hello'/upper/length` | `5` |
| `'42'/num` | `42` (a number, not the string `"42"`) |
| `'a/b'/upper` | `"A/B"` |

Two properties are worth stating explicitly:

- **Literal content is preserved verbatim** — spaces, punctuation and slashes inside the quotes are part of the string, not path separators. Only the first `/` *after* the closing quote begins the member chain, so `'a/b'/upper` uppercases the three-character string `a/b`, and a fully quoted `'/not/a/path'` is just the string `/not/a/path`.
- **An unknown member resolves to `null`** inside a selector — a `~with(...)` or `~just(...)` argument, a mapped type body — for a literal and for a navigated string alike. In the path of a request it is a `404`: `GET /v1/products/com.example.sku=ABC/name/nosuch`. A field that unexpectedly comes back `null` is usually a misspelled member name.

**Concatenation splits first.** In an expression using `+`, the operands are separated before each one is resolved, so a member binds to its own operand:

```
'PRE'/lower+name
# Resolves as ("PRE" lowercased) + name  →  "pre" + the value of name
```

**Encoding caveats.** A literal is still part of a URL, and the URL is parsed before the literal is:

| Character in the literal | Write it as | Why |
|--------------------------|-------------|-----|
| `?` | `%3F` | A bare `?` starts the query string |

A ternary therefore reads `~with(v:cond %3F 'A'/ld : 'B')`. See [gotcha 28](common-gotchas.md#28-commas-inside-string-literals-split-operator-arguments).

---

## Number Operations

Numbers (integers and floating-point) support arithmetic, comparisons, and rounding.

### Static Members

| Member | Returns | Description |
|--------|---------|-------------|
| `str` | string | Number as string |
| `true` | boolean | Truthy check (non-zero = true) |
| `neg` | number | Negation (-x) |
| `abs` | number | Absolute value |
| `evn` | boolean | Is even number |
| `dec` | decimal | Convert to decimal type |
| `hex` | string | Hexadecimal text (255 → `"ff"`) |
| `od` | number | The number itself; `0` where the value is `null` |

### Dynamic Members (Comparisons)

| Pattern | Returns | Description |
|---------|---------|-------------|
| `=={n}` | boolean | Equals |
| `!={n}` | boolean | Not equals |
| `>={n}` | boolean | Greater than or equal |
| `<={n}` | boolean | Less than or equal |

### Dynamic Members (Arithmetic)

| Pattern | Returns | Description |
|---------|---------|-------------|
| `+={n}` | number | Add n |
| `-={n}` | number | Subtract n |
| `*={n}` | number | Multiply by n |
| `/={n}` | number | Divide by n |
| `+={n}%` | number | Add n percent of value |
| `-={n}%` | number | Subtract n percent of value |

> **`/=` is shared with strings.** On a number or decimal `/={n}` divides; applied to a string the same token splits it into an array (`name//=-`). The type of the value decides which behaviour you get — see [Splitting a String into an Array](#splitting-a-string-into-an-array).

### Dynamic Members (Rounding)

| Pattern | Returns | Description |
|---------|---------|-------------|
| `r0` | number | Round to integer (0 decimal places) |
| `r1` | number | Round to 1 decimal place |
| `r2` | number | Round to 2 decimal places |
| `r{n}` | number | Round to n decimal places (any non-negative integer) |
| `r` | number | Round to 10 decimal places (default) |

> **Note:** Multi-digit precision is supported (e.g., `r12` rounds to 12 decimal places). The `r` shorthand without a number defaults to 10 decimal places.

### Printf Formatting

| Pattern | Description |
|---------|-------------|
| `%d`, `%i` | Integer |
| `%u` | Unsigned integer |
| `%f` | Fixed-point (default 6 decimals) |
| `%.{n}f` | Fixed-point with n decimals |
| `%e`, `%E` | Scientific notation |
| `%g`, `%G` | Shortest representation |
| `%x`, `%X` | Hexadecimal |
| `%o` | Octal |
| `%s` | Value as string |
| `%c` | Character from code point |

**Examples:**
```
GET /v1/products/com.example.sku=ABC/name/length/neg
# Returns: -12 (negated string length)

GET /v1/prices/com.example.priceId=P1/amount/+=10%
# Returns: amount + 10% (e.g., 100 → 110)

GET /v1/prices/com.example.priceId=P1/amount/r2
# Returns: amount rounded to 2 decimals

GET /v1/prices/com.example.priceId=P1/amount/%.2f
# Returns: "99.99" (formatted string)

GET /v1/people/com.example.id=123/name/length/==-4
# Returns: false (a length is never -4)
```

---

## Decimal Operations

Decimals (precision-preserving numbers encoded as strings) share most number operations.

### Text Forms a Decimal Reads

On a write, a decimal reads a text with an exponent as the number it denotes, and a percentage as its fraction:

| Written | Stored |
|---|---|
| `"1e1"` | `"10"` |
| `"1.5E+01"` | `"15"` |
| `"12.5%"` | `"0.125"` |
| `"0x10"` | refused |
| `"Infinity"` | refused |

```bash
PATCH /v1/products/com.example.sku=W-1/maxDiscountPercentage
"1e1"
```

The answer is `200` `"10"`. A refused text answers `400` `failed coercion` with `targetType` `decimal` and the message `The input value was not a valid decimal`.

### Static Members

| Member | Returns | Description |
|--------|---------|-------------|
| `str` | string | Decimal as string |
| `true` | boolean | Truthy check (non-zero = true) |
| `num` | number | Convert to a number |
| `neg` | decimal | Negation |
| `abs` | decimal | Absolute value |
| `evn` | boolean | Is even |
| `hex` | string | Hexadecimal text (`"125"` → `"7d"`) |
| `od` | decimal | The decimal itself; `"0"` where the value is `null` |

### Dynamic Members

Same patterns as numbers: `==`, `!=`, `>=`, `<=`, `+=`, `-=`, `*=`, `/=`, `+=%`, `-=%`, rounding (`r{n}` for any non-negative integer n, with default `r` = 10 decimals), and printf formatting.

---

## Boolean Operations

Booleans support conversion and inversion.

### Static Members

| Member | Returns | Description |
|--------|---------|-------------|
| `str` | string | Boolean as `"true"` or `"false"` |
| `int` | number | Boolean as `1` or `0` |
| `inv` | boolean | Inverse (NOT) |
| `assert` | boolean or null | Returns the boolean if true, otherwise null |
| `od` | boolean | The boolean itself |

**Examples:**
```
GET /v1/products/com.example.sku=ABC/hidden/inv
# Returns: true if product is NOT hidden

GET /v1/products/com.example.sku=ABC/hidden/int
# Returns: 1 if hidden, 0 if not

GET /v1/products/com.example.sku=ABC/hidden/assert
# Returns: true if hidden, null if not (useful for conditional checks)
```

---

## Date-Time Operations

Date-time values support relative math, component extraction, and cron-based scheduling.

### Static Members

| Member | Returns | Description |
|--------|---------|-------------|
| `local` | date-time | Date in local timezone (affects JSON serialization) |
| `ms` | number | Milliseconds since Unix epoch |
| `date` | string | Date part only (`YYYY-MM-DD`) |
| `time` | string | Time part only (`HH:MM:SS`) |
| `str` | string | Full ISO 8601 string |
| `true` | boolean | Truthy check (the Unix epoch is falsy) |
| `od` | date-time | The date-time itself; `1970-01-01T00:00:00.000Z` where the value is `null` |

### Dynamic Members (Relative Math)

Add or subtract time from a date-time value:

| Pattern | Description |
|---------|-------------|
| `+={h}:{m}:{s}` | Add hours:minutes:seconds |
| `-={h}:{m}:{s}` | Subtract hours:minutes:seconds |
| `+={h}:{m}:{s}.{ms}` | Add with milliseconds |
| `-={h}:{m}:{s}.{ms}` | Subtract with milliseconds |
| `+={date}` / `-={date}` | Add or subtract a date text (`2026-01-01`): the time from 1970-01-01 to that date is added or subtracted |

The time format is `hours:minutes:seconds[.milliseconds]`. Any component can be omitted from the right.

**Examples:**
```
GET /v1/trade-orders/com.example.id=ORD1/timestamp/+=1:00:00
# Returns: timestamp + 1 hour

GET /v1/trade-orders/com.example.id=ORD1/timestamp/-=0:30:0
# Returns: timestamp - 30 minutes

GET /v1/trade-orders/com.example.id=ORD1/timestamp/+=24:0:0
# Returns: timestamp + 24 hours (next day)
```

### Dynamic Members (Cron Expressions)

Calculate the next occurrence from a cron expression. Use underscores (`_`) instead of spaces in URL paths:

```
GET /v1/now/0_0_*_*_1
# Returns: next Monday at midnight (cron: "0 0 * * 1")

GET /v1/trade-orders/com.example.id=ORD1/timestamp/0_9_*_*_*
# Returns: next 9:00 AM occurrence after timestamp
```

> **Note:** Cron expressions use standard 5-field format: minute, hour, day-of-month, month, day-of-week.

---

## Practical Examples

### Chaining Operations

Multiple operations can be chained in a single URL path:

```bash
# Get product name, uppercase it, check if contains "WIDGET"
GET /v1/products/com.example.sku=ABC/name/upper/=~WIDGET

# Get order date, add 7 days, extract date part
GET /v1/trade-orders/com.example.id=ORD1/timestamp/+=168:0:0/date

# Get a price's amount, add 25% VAT, round to 2 decimals
GET /v1/prices/com.example.priceId=P1/amount/+=25%/r2

# Get person name length, check if greater than 10
GET /v1/people/com.example.id=123/name/length/>=10
```

### Copy-Paste Reference Examples

```bash
# Navigate to person, get name length, negate (returns negative number)
GET /v1/people/com.example.id=123/name/length/neg
# If name is "John Doe" (length 8), returns: -8

# Navigate to person, check if name length equals 4 (without negation)
GET /v1/people/com.example.id=123/name/length/==4
# Returns: true or false

# Navigate to product, get name, convert to uppercase
GET /v1/products/com.example.sku=ABC/name/upper

# Navigate to product name, get length, round to 2 decimals (useful after division)
GET /v1/products/com.example.sku=ABC/name/length/r2

# Navigate to order creation date, add 1 hour
GET /v1/trade-orders/com.example.id=ORD1/timestamp/+=1:00:00
```

### Real-World Scenarios

```bash
# Check if product name starts with "ELEC-"
GET /v1/products/com.example.id=123/name/..5/==ELEC-

# Calculate 30-day expiry from order date
GET /v1/trade-orders/com.example.id=ORD1/timestamp/+=720:0:0

# Get formatted price string with 2 decimals
GET /v1/prices/com.example.priceId=P1/amount/%.2f

# Check if the length of a product name is even
GET /v1/products/com.example.sku=ABC/name/length/evn

# Get slug-friendly version of product name
GET /v1/products/com.example.sku=ABC/name/ld
# Returns: "my-product-name" (lowercase, dashes for spaces)
```

---

## Specialized Primitive Types

In addition to the core primitives above, the API uses specialized string types for validation and semantic clarity.

### Strict String

A strict string is a validated string that cannot be:
- The empty string (`""`)
- Only whitespace characters
- The literal string `"0"` (treated as empty)
- The text `null`, in any casing and with blanks around it (read as `null`)

Strict strings ensure that meaningful values are provided. If you pass `"0"` or `"   "` where a strict string is expected, it is treated as no value.

**The text `null` is read as `null`.** A title written as `"null"` or `" NULL "` is not stored: the member is cleared, and `PATCH /v1/labels/com.example.labelId=L2` with `{"title": "null"}` answers `200` with the label without its `title`, and `GET /v1/labels/com.example.labelId=L2~just(title)` then reads `"title": null`. A text that only contains the word is kept: `"Nullable"` is stored as written. As the value of an identifier the text names nothing: `PUT /v1/labels` with `[{"identifiers": {"com.example.labelId": "null"}, "title": "x"}]` answers `200` `[null]` and creates nothing, and `GET` and `PUT` at `/v1/labels/com.example.labelId=null` answer `404`.

**Used for:** Fields where empty or placeholder values are not acceptable, such as `sku`, `barcode`, `externalId`.

### URL

The URL type is a **strict string with URL semantics**. It inherits all `strict string` validation (rejects empty, whitespace-only, and `"0"` values) but does **not** perform URL parsing or validation.

> **Note:** The API accepts any non-empty string as a URL value. URL format validation (protocol, domain structure, etc.) is the responsibility of the client application.

**Examples:**
```
https://example.com
https://example.com/page?query=value
```

**Used for:** Image URLs, external links, webhook endpoints, integration URLs.

### Namespaced Key

A namespaced key is a unique identifier in [reverse domain name notation](https://en.wikipedia.org/wiki/Reverse_domain_name_notation). It **must contain exactly two dots** (three segments) and be **no longer than 128 characters**.

**Format:** `{tld}.{domain}.{identifier}`

**Regex:** `/^\w+\.[\w-]+\.[\w$-]+$/`

**Constraints:**
- Exactly three segments separated by two dots
- First segment: word characters only (`[A-Za-z0-9_]`)
- Second segment: word characters or hyphens
- Third segment: word characters, hyphens, or dollar signs
- Maximum total length: 128 characters

**Examples:**
```
com.example.myapp
com.heads.retailID
se.integrator.ProductId
com.my-company.customer_123
```

**Invalid examples:**
```
example.id               # Only 2 segments (1 dot)
com.mycompany.erp.id     # 4 segments (3 dots) - not allowed
com-mycompany.erp.id     # Dash in the first segment
uk.co.acme.customerId    # A co.uk domain reversed is already 3 segments
```

**What happens to a key that is not one.** Where the key is decides the answer:

| Where the key appears | A key outside the format |
|---|---|
| A request **body** — `identifiers` on any resource, and on a reference inside it such as `brand: {"identifiers": {…}}` | `400 failed coercion` naming the key; **the whole request fails and nothing is stored** |
| A **URL segment** (`/v1/key-value-stores/com.test`, `/v1/config-panels/com.test`, `/v1/products/com.a.b.c=X`) | `404` — the request does not route |
| A config panel's or key-value store's **name**, and the `<name>:read` / `<name>:write` scope built from it | A two- or four-part name does not route (`404`); a scope built from one is not in the catalogue |
| `~orderBy(identifiers/…)` / `~distinctBy(identifiers/…)` | `400`, naming the key |
| `~where(identifiers/…)` / `~just(identifiers/…)` | `200`, passed through untouched |

The first row is the one to design for: the refusal carries a `failedCoercions` list whose `path` names the key (`:0/identifiers/^com.example.orders.id` for the first element of an array body, `:0/brand/identifiers/^com.example` for a reference inside it), and because nothing is stored, a retry creates no duplicate. Other string-keyed maps — dynamic properties on a record, localized text, headers — still drop a malformed key; do not generalise from `identifiers`. See [A Malformed Identifier Key Is Refused](overview.md#a-malformed-identifier-key-is-refused).

**Used for:** External identifier keys (the left side of identifier assignments like `com.example.id=123`).

### Null

The null type represents the intentional absence of a value. On a write, the text `null` in any casing is read as a null value (see [Strict String](#strict-string)). In a filter the value is written in lower case: `~where(brand=null)` selects the products without a brand, and `~where(brand=NULL)` compares with the text `NULL` and selects none.

**Example:**
```
GET /v1/products~where(brand=null)
# Filters products where brand is not set
```

**Used for:** Filtering by missing values, explicit null assignments.

---

## Type Summary

| Type | Key Operations |
|------|----------------|
| **string** | `length`, `lower`/`upper`, `fold`, indexing (`0`, `-1`), ranges (`2..5`), contains (`=~`), concat (`+=`, `+~`), split (`/={separator}`) |
| **strict string** | Same as string; rejects `""`, whitespace-only, and `"0"`; reads the text `null` as `null` |
| **url** | Strict string with URL semantics (no validation) |
| **namespaced key** | Exactly two dots, max 128 chars (e.g., `com.example.id`); a malformed one in `identifiers` is `400 failed coercion` |
| **number** | `neg`, `abs`, `evn`, arithmetic (`+=`, `-=`, `*=`, `/=`), percent (`+=10%`), rounding (`r{n}` for any n, default `r`=10), formatting (`%c`, `%0{width}d`) |
| **decimal** | Same as number, with precision preservation |
| **boolean** | `str`, `int`, `inv`, `assert` (returns null if false) |
| **date-time** | `date`, `time`, `ms`, `local`, relative math (`+=h:m:s`), cron expressions (`_` for spaces) |
| **null** | Parses `"null"` literal |

---

<a id="see-also"></a>

## Related

- [Operators Reference](operators.md) - Query operators for filtering and transforming collections
- [Operators Catalog](operators-catalog.md) - Complete operator reference with examples
- [Mapped Types](mapped-types.md) - Custom type transformations
