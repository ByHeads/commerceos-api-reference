# Write and Read: `PUT /v1/write`, `PUT /v1/read`

`PUT /v1/write` writes a set of paths in one request and one transaction: where a path is refused, none is written. `PUT /v1/read` reads a set of paths in one request and answers them in one document. A path that is refused, in either, answers `400`, or a server error where a path met a fault ([below](#a-refused-path)), with a `refused paths` document that has the error of each such path. A path the caller reads and may not write is not refused: it [answers its stored value and writes nothing](#a-path-the-key-reads-and-cannot-write). Use them for a screen that needs six values, and for a set of values that must land together.

---

## Table of Contents

1. [Write: `PUT /v1/write`](#write-put-v1write)
2. [What a Path and a Value Can Be](#what-a-path-and-a-value-can-be)
3. [Order and Transaction](#order-and-transaction)
4. [An Array Body](#an-array-body)
5. [Read: `PUT /v1/read`](#read-put-v1read)
6. [A Read Answer Is a Write Body](#a-read-answer-is-a-write-body)
7. [A Refused Path](#a-refused-path)
8. [A Path After the Method](#a-path-after-the-method)
9. [An Assertion Among the Paths](#an-assertion-among-the-paths)
10. [Beside `PATCH /v1` and `/v1/new`](#beside-patch-v1-and-v1new)
11. [Refusals](#refusals)
12. [Limits and Pitfalls](#limits-and-pitfalls)

---

## Write: `PUT /v1/write`

```
PUT /v1/write
Content-Type: application/json
```

- **Scope:** none of its own. The endpoint is open to every credential, as `/v1/assert` is. Each path is written under the caller's scopes, as the caller's own `PUT` to it. A path outside the caller's scopes is refused with the error that `PUT` answers. A path the caller reads and cannot write is not refused: its entry in the answer is the value the path holds, and nothing is written to it ([below](#a-path-the-key-reads-and-cannot-write)).
- **The body** is a JSON object. A key is a path from the base, `api/v1/…` (a leading `/` is accepted). Its value is what a `PUT` to that path takes.
- **The answer** is `200` with an object: under each path, as the request wrote it and in the order of the body, what a `PUT` of the value to the path answers.
- **All or none.** Where a path is refused, nothing is stored and the answer is a [`refused paths`](#a-refused-path) document: `400`, or a server error where a path met a fault.
- `POST` and `PATCH` answer as `PUT` does. `GET /v1/write` answers `200` `{}`.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk North",
       "api/v1/people/com.example.personId=anna/givenName": "Anna-Maria"}'
```
```json
{
  "api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk North",
  "api/v1/people/com.example.personId=anna/givenName": "Anna-Maria"
}
```

A `GET` of each path reads the new value. `{}` answers `{}` and writes nothing.

What a path answers:

| The `PUT` of the value to the path answers | The path holds |
|---|---|
| `200` with a value | The value: a scalar, or the element with its identifiers for a `PUT` of an element |
| `204` | `null` |
| A secret | Its mask, `"********"` |

`{"api/v1/about/cos-tag": "x"}` answers `200` `{"api/v1/about/cos-tag": null}`: nothing takes the value, a `PUT` of it alone answers `204`, and nothing is stored. Compare the answer with what was sent.

---

## What a Path and a Value Can Be

A path is what a `PUT` takes in its address. A value is what that `PUT` takes as its body.

| In a path | Example |
|---|---|
| An identifier | `api/v1/people/com.example.personId=anna/givenName` |
| An element that is not there: the write creates it | `api/v1/people/com.example.personId=eve` with `{"givenName": "Eve"}` |
| A selection, which shapes the answer of that path alone | `api/v1/people/com.example.personId=anna~just(givenName)` answers `{"@type": "person", "givenName": "Anna"}` |
| A return path | `api/v1/people/com.example.personId=anna/@/familyName` with `{"givenName": "Anna"}` answers `"Lind"` |
| A method, with its body as the value | `api/v1/agents/find` with `{"search": "Berg"}`; `api/v1/agents/@find/results~just(fullName)` |

A path takes no query string and no format suffix: `…/storeName?x=1` is refused as a `bad request` whose `details` begin `Unexpected '?' in URI`, and `…/storeName.json` as `not found`.

| A value | What it does |
|---|---|
| A scalar, an object, a list | Written as the `PUT` writes it |
| `null` | What a `PUT` of `null` does there: on a member of a config panel's values it removes the member |
| A [write envelope](resource-patterns.md#write-envelopes-if-resolvevalue-and-value) | `{"@resolveValue": "<selector>"}` writes what the selector answers. `{"@if": "false", "@value": …}` writes nothing, and the path answers the value it holds |

---

## Order and Transaction

The paths are written in the order of the body, in one transaction. A path reads what a path above it wrote. Here the first path creates a person, and the second sets a panel value from the person it created:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/people/com.example.personId=eve": {"givenName": "Eve"},
       "api/v1/config-panels/com.example.kiosk/configuration/storeName":
         {"@resolveValue": "api/v1/people/com.example.personId=eve/givenName"}}'
```
```json
{
  "api/v1/people/com.example.personId=eve": {
    "@type": "person",
    "identifiers": { "@type": "common identifiers", "key": "…", "com.example.personId": "eve" },
    "fullName": "Eve",
    "givenName": "Eve"
  },
  "api/v1/config-panels/com.example.kiosk/configuration/storeName": "Eve"
}
```

A path may be `api/v1/read`, `api/v1/assert` or `api/v1/write` itself. Its value is that method's body, and it sees what the paths above it wrote:

```
PUT /v1/write
{ "api/v1/people/com.example.personId=anna/givenName": "Annika",
  "api/v1/read": { "full": "api/v1/people/com.example.personId=anna/fullName" } }

200
{ "api/v1/people/com.example.personId=anna/givenName": "Annika",
  "api/v1/read": { "full": "Annika Lind" } }
```

`X-Transaction-Count` does not divide the write. With `X-Transaction-Count: 1` and an array body of two objects of which the second holds a refused path, nothing of the first is stored.

---

## An Array Body

The body can be an array of such objects. It is still one transaction, written element by element. The answer is an array with one object for each element, `{}` for an element that holds no path. `[]` answers `[]`.

```
PUT /v1/write
[ { "api/v1/people/com.example.personId=anna/givenName": "A" },
  {},
  { "api/v1/people/com.example.personId=anna/givenName": "B" } ]

200
[ { "api/v1/people/com.example.personId=anna/givenName": "A" },
  {},
  { "api/v1/people/com.example.personId=anna/givenName": "B" } ]
```

The person reads `B`. An array is the way to write one path twice: a JSON object holds a key once.

---

## Read: `PUT /v1/read`

```
PUT /v1/read
Content-Type: application/json
```

- **Scope:** none of its own. Each path is read under the caller's scopes, as the caller's own `GET` of it.
- **The body** is an object that gives each path a name, or an array of paths. A path is written from the base, `api/v1/…` (a leading `/` is accepted). Two names may hold the same path.
- **A path is what a `GET` takes in its address**: an identifier, operators (`~where`, `~just`, `~count`), a [placeholder](working-with/configuration-store.md#placeholders), a fallback (`<path> ?? 'none'`). It takes no query string. A format suffix is read as a part of the last segment: `api/v1/people.csv` is `not found`.
- **Each value is what a `GET` of the path prints**, `null` where the `GET` prints `null`: an identifier that nobody has.
- **Nothing is written.** Where a path cannot be read, nothing is answered but a [`refused paths`](#a-refused-path) document: `400`, or a server error where a path met a fault.
- `POST` and `PATCH` answer as `PUT` does. `GET /v1/read` answers `200` `{}`. `[]` and `{}` answer `{}`.

An object answers under its names, in the order of the body:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/read" \
  -H "Content-Type: application/json" \
  -d '{"store": "api/v1/config-panels/com.example.kiosk/configuration/storeName",
       "products": "api/v1/products~count",
       "anna": "api/v1/people/com.example.personId=anna~just(givenName,familyName)"}'
```
```json
{
  "store": "Kiosk North",
  "products": 396,
  "anna": { "@type": "person", "givenName": "Anna", "familyName": "Lind" }
}
```

An array answers an object keyed by the paths as written. A path listed twice is read once and has one key.

```
PUT /v1/read
[ "api/v1/config-panels/com.example.kiosk/configuration/storeName",
  "api/v1/people/com.example.personId=anna~just(givenName,familyName)" ]

200
{ "api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk North",
  "api/v1/people/com.example.personId=anna~just(givenName,familyName)":
    { "@type": "person", "givenName": "Anna", "familyName": "Lind" } }
```

```
{ "a": "api/v1/people/com.example.personId=nobody/givenName" }             → { "a": null }
{ "a": "api/v1/people/com.example.personId=nobody/givenName ?? 'none'" }   → { "a": "none" }
```

The paths of one request are read at one moment: every path sees the database as it was when the read began. A value that does not come from the database is outside that moment: `api/v1/now` read twice in one long request answers two times, and a statistic or a full-text search may be newer or older than the rest.

A collection is answered whole, inside the one document. Take a part of a long one: `api/v1/products~take(100)`.

---

## A Read Answer Is a Write Body

The answer of a read with an array body is a body that `PUT /v1/write` takes. Sent back unchanged, it answers `200` with the same document and changes nothing. A secret reads as its mask and the mask written back keeps the secret.

```
PUT /v1/read
[ "api/v1/config-panels/com.example.kiosk/configuration",
  "api/v1/people/com.example.personId=anna~just(givenName,familyName)" ]

200
{ "api/v1/config-panels/com.example.kiosk/configuration":
    { "storeName": "Kiosk North", "mode": "counter", "apiKey": "********" },
  "api/v1/people/com.example.personId=anna~just(givenName,familyName)":
    { "@type": "person", "givenName": "Anna", "familyName": "Lind" } }
```

`PUT /v1/write` with that answer as its body answers `200` and the same document. The panel's `apiKey` holds the value it held.

A path that no write changes is the exception. A count sent back is not refused, and its path answers `null`:

```
PUT /v1/write
{ "api/v1/products~count": 396 }

200
{ "api/v1/products~count": null }
```

---

## A Refused Path

Every path is tried, in the order of the body, also after one was refused. Then the request is refused whole: `400`, or a server error where a path met a fault ([below](#the-status-of-a-refusal)), with a `refused paths` document. A write stores nothing of any path. A read answers no value.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/config-panels/com.example.kiosk/configuration/storNam": "Kiosk East",
       "api/v1/people/com.example.personId=anna/givenName": "Annie"}'
```
```json
{
  "@type": "refused paths",
  "error": "One or more paths were refused.",
  "details": "1 of 2 paths was refused. Nothing is written.",
  "failures": {
    "api/v1/config-panels/com.example.kiosk/configuration/storNam": {
      "@type": "not found",
      "error": "The requested resource was not found.",
      "url": "/v1/config-panels/com.example.kiosk/configuration/storNam"
    }
  }
}
```

The person's `givenName` reads as before.

| Member of `refused paths` | Type | What it is |
|---|---|---|
| `@type`, `error` | string | `refused paths`, `One or more paths were refused.` |
| `details` | string | The count and what it means: `1 of 2 paths was refused. Nothing is written.`, `2 of 3 paths were refused. Nothing is written.`, `1 of 1 path was refused. Nothing is written.` For a read the last sentence is `Nothing is answered.` |
| `failures` | object, or array of objects | For each refused path, the error document that its own `PUT` or `GET` answers, keyed as the request wrote the path, or by the name a read gave it, in the order of the body. A path that was not refused is not in it. For an array body of a write: one such object per element of the body, `{}` for an element of which no path was refused |

The `Error-Info` response header carries the document without `failures`.

<a id="the-status-of-a-refusal"></a>**The status is `400` where every refused path was refused for the request.** Where a path met a fault of the server instead, the answer is a server error and not `400`. The document is still `refused paths`, the entry of that path in `failures` is an `internal error`, and nothing is stored or answered then either. Read the entries of `failures`, not the status alone, to tell a path to correct from a fault to report.

Three paths, the first a value outside the type of a panel member and the last a member the panel lacks, answer `2 of 3 paths were refused. Nothing is written.` with both errors in `failures`, in body order:

```
"failures": {
  "api/v1/config-panels/com.example.kiosk/configuration/mode": {
    "@type": "failed coercion",
    "error": "Invalid data format. A value could not be coerced to the expected target type.",
    "targetType": "'counter' or 'self-service'",
    "failedCoercions": [ … ],
    "suggestion": "Check 'failedCoercions' above. …" },
  "api/v1/config-panels/com.example.kiosk/configuration/colour": {
    "@type": "not found", "error": "The requested resource was not found.",
    "url": "/v1/config-panels/com.example.kiosk/configuration/colour" } }
```

A read:

```
PUT /v1/read
{ "name": "api/v1/people/com.example.personId=anna/givenName",
  "code": "api/v1/people/com.example.personId=anna/code" }

400
{ "@type": "refused paths", "error": "One or more paths were refused.",
  "details": "1 of 2 paths was refused. Nothing is answered.",
  "failures": { "code": { "@type": "not found", "error": "The requested resource was not found.",
                          "url": "/v1/people/com.example.personId=anna/code" } } }
```

What you need to know about a refusal:

- **A path the key's scopes do not reach is refused as its own request is.** Under a key that holds `products:read` alone, a person's path is `not found` in a read and in a write.
- **A path that needs what a refused path would have made is refused too.** A panel that the first path fails to create makes the path of its value `not found`. Read `failures` from the top.
- **A method among the paths that is refused** has its own document under its path: an `api/v1/assert` that fails holds a `failed assertion` ([below](#an-assertion-among-the-paths)), an `api/v1/read` with a refused path holds a `refused paths`.
- **One path is refused by `/v1/write` itself.** `api/v1/order-proposal-recalculation` answers, in `failures`, a `bad request` with `details` `'/v1/order-proposal-recalculation' runs after the transaction of its request, so it cannot be written together with other paths. Send it in a request of its own.` It is refused when it is the one path of the body too.

### A path the key reads and cannot write

Such a path is not refused. Under a key that holds `products:read` alone, a write of a product's `name` answers `200` with the name the product has, and stores nothing, as the key's own `PUT` to the path does. The request is not refused and the other paths are written. Compare each value of the answer with the value sent, or write under a key that holds the write scope of every path ([gotcha 210](common-gotchas.md#210-a-v1write-under-a-read-scope-answers-200-and-stores-nothing)).

---

## A Path After the Method

A path that goes on after the method is read on the method's answer. The body still belongs to the method, so mark the method with the body indicator `@`, or put `/@/` after it, as for [any method](methods-and-actions.md#a-path-after-the-method).

```
PUT /v1/@read/store
{ "store": "api/v1/config-panels/com.example.kiosk/configuration/storeName",
  "anna": "api/v1/people/com.example.personId=anna~just(givenName,familyName)" }

200
"Kiosk North"
```

| Request, with the body above | Answer |
|---|---|
| `PUT /v1/@read/store`, `PUT /v1/read/@/store` | `"Kiosk North"` |
| `PUT /v1/@read/anna/familyName` | `"Lind"` |
| `PUT /v1/@read~just(store)` | `{"store": "Kiosk North"}` |
| `PUT /v1/@read/nosuch` | `200` `null`: a name the answer lacks |

All paths of the body are still read or written. Where one is refused, the request is refused as without the path after the method.

Where the keys of the answer are paths (a write, and a read with an array body), a key is one segment of the address and is percent-encoded: `/` as `%2F`, `=` as `%3D`, `~` as `%7E`, `(` and `)` as `%28` and `%29`.

```
PUT /v1/@write/api%2Fv1%2Fconfig-panels%2Fcom.example.kiosk%2Fconfiguration%2FstoreName
{ "api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk North",
  "api/v1/config-panels/com.example.kiosk/configuration/contact": "Bo Lind" }

200
"Kiosk North"
```

Both values are stored. For an array body the index comes first: `PUT /v1/@write/1/api%2Fv1%2F…`.

```
PUT /v1/@read/api%2Fv1%2Fpeople%2Fcom.example.personId%3Danna%7Ejust%28givenName%2CfamilyName%29/familyName
[ "api/v1/people/com.example.personId=anna~just(givenName,familyName)" ]

200
"Lind"
```

A key that is partly encoded matches nothing and answers `200` `null`. `encodeURIComponent` leaves `~`, `(` and `)` as they are: encode the three as well. With `~` or a parenthesis left as it is, the request above answers `null`. A key with its slashes left plain is not looked up in the answer at all: the rest of the address is read as a path from the API root and answers what that path holds. `PUT /v1/@read/api/v1/products~count` answers the count of products, whatever the body holds.

---

## An Assertion Among the Paths

`api/v1/assert` as a path takes the body of [`PUT /v1/assert`](assert.md). While it holds, its path answers `null` and the write goes through. When it fails, the write is refused and nothing is stored. That is a write that happens only if a value is what the client last read:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/assert": {"api/v1/people/com.example.personId=anna/givenName": {"is": "Anna"}},
       "api/v1/people/com.example.personId=anna/givenName": "Annie"}'
```
```json
{ "api/v1/assert": null, "api/v1/people/com.example.personId=anna/givenName": "Annie" }
```

Sent a second time, the name is `Annie`, the assertion fails, and the answer is `400`:

```json
{
  "@type": "refused paths",
  "error": "One or more paths were refused.",
  "details": "1 of 2 paths was refused. Nothing is written.",
  "failures": {
    "api/v1/assert": {
      "@type": "failed assertion",
      "error": "One or more assertions failed.",
      "details": "1 of 1 assertion failed.",
      "failures": {
        "api/v1/people/com.example.personId=anna/givenName": {
          "was": "Annie",
          "expected": { "is": "Anna" },
          "suggestion": "Anna",
          "type": "strict string?"
        }
      }
    }
  }
}
```

The place of the assertion decides what it sees. First in the body, it guards on the state before the request. After a path, it checks what that path wrote: `{"…/givenName": "Annika", "api/v1/assert": {"…/fullName": {"is": "Anna Lind"}}}` is refused with `"was": "Annika Lind"`, and the name is not stored.

---

## Beside `PATCH /v1` and `/v1/new`

| Request | Body | Use it for |
|---|---|---|
| `PUT /v1/write` | A map of path to value | Values at paths: one member, one panel value, a method. A mistyped path is refused by name |
| [`PATCH /v1`](resource-patterns.md#several-roots-in-one-body-patch-v1) | An object keyed by root names (`people`, `config-panels`) | Whole elements of several root collections, in the bodies the collections take, in one transaction |
| `PUT /v1/read` | Names or a list of paths | Values that must all be there: a path that cannot be read refuses the request by name |
| `PUT /v1/new` | `{"name": "<path>"}` | A document filled from paths, where a path that leads nowhere may read `null` |

A map of paths sent to `PATCH /v1` answers `200` and stores nothing ([Several roots in one body](resource-patterns.md#several-roots-in-one-body-patch-v1)). The same member that is not there, in the two reads:

```
PUT /v1/new   { "name": "api/v1/people/com.example.personId=anna/givenName",
                "code": "api/v1/people/com.example.personId=anna/code" }
200           { "name": "Anna", "code": null }

PUT /v1/read  the same body
400           refused paths, "1 of 2 paths was refused. Nothing is answered."
```

---

## Refusals

An invalid request is `400`, and no path is written or read. The rows marked `no request body` have the text in `error`. The others are `bad request` with the text in `details`. Every other refusal is of a path and comes as [`refused paths`](#a-refused-path).

`/v1/write`:

| Request | Message |
|---|---|
| No body | `no request body`: `PUT requests require a request body.` |
| A body of `null`; `DELETE /v1/write`, with a body or without | `no request body`: `Write requests require a request body.` |
| A body that is a string, a number or a boolean | `The body of a write request must be a JSON object of path to value, or an array of these, not a string.` |
| An element of an array body that is no object | `The element at index 1 of the body of a write request must be a JSON object of path to value, not a number.` Also `not an array`, `not null` |
| A key that does not start at the base (`v1/…`, `api`, `https://…/api/v1/…`) | `The path 'v1/people/com.example.personId=anna/givenName' must start at the base: 'api/…'.` One such key refuses the whole request |

`/v1/read`:

| Request | Message |
|---|---|
| A body of `null`; `DELETE /v1/read`, with a body or without | `no request body`: `Read requests require a request body.` |
| A body that is a string or a number | `The body of a read request must be an array of paths or a JSON object of name to path, not a string.` |
| An element of an array that is no text | `An element of the body of a read request must be a path, not a number.` Also `not an object` |
| A name whose value is no text | `'a' of the body of a read request must be a path, not null.` Also `not a number` |
| A path that does not start at the base | `The path 'v1/site' must start at the base: 'api/…'.` |
| A write body sent to `/v1/read` | `The path 'Anna' must start at the base: 'api/…'.` for `{"api/v1/people/com.example.personId=anna/givenName": "Anna"}`: the value is read as the path |

Without a credential both answer `401` `unauthorized`.

---

## Limits and Pitfalls

- **The whole write is one transaction**, whatever its size and whatever `X-Transaction-Count` says. An array body of 450 objects whose last path is refused stores nothing.
- **A refusal undoes what the server stored, and nothing else.** Send a method or an action that calls another system (a payment terminal, a wallet provider) in a request of its own, not beside paths that may be refused.
- **A path the key reads and cannot write** answers `200` and stores nothing: see [A path the key reads and cannot write](#a-path-the-key-reads-and-cannot-write).
- **A value that nothing takes is not refused.** The path answers `null` (`api/v1/about/cos-tag`, a panel's `configurationHash`, a count), and nothing is stored. Compare the answer with what was sent.
- **The paths of one request are read at one moment:** every path sees the database as it was when the read began. A value that does not come from the database is outside that moment: `api/v1/now` read twice in one long request answers two times, and a statistic or a full-text search may be newer or older than the rest.
- **`/v1/read` answers a collection whole.** Take a part: `~take(100)`.
- **A write body sent to `/v1/read` is refused with a text about the value**, not about the body: `The path '<value>' must start at the base: 'api/…'.`
- **A map of paths sent to `PATCH /v1` is a `200` that stores nothing.** A map of paths goes to `PUT /v1/write`.
- **A format suffix after an identifier is a part of the identifier.** `api/v1/people/com.example.personId=anna.csv` in a read is the person whose identifier is `anna.csv`, and reads `null`.
- **`api/v1/order-proposal-recalculation` is refused among the paths.** Call it at its own address.
- **A key after `/v1/@write/` or `/v1/@read/` that is partly percent-encoded, or has `~`, `(` or `)` left as it is, answers `200` `null`.** A key with its slashes left plain is not looked up in the answer: the rest of the address is read as a path from the API root and answers what that path holds.

Related: [Assert](assert.md), [Overview → Utility Endpoints](overview.md#utility-endpoints), [Several roots in one body: `PATCH /v1`](resource-patterns.md#several-roots-in-one-body-patch-v1), [Write Envelopes](resource-patterns.md#write-envelopes-if-resolvevalue-and-value), [Methods and Actions → A Path After the Method](methods-and-actions.md#a-path-after-the-method), [Many Paths in One Request](../guide/many-paths-in-one-request.md).
