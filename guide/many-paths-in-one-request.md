# Many Paths in One Request

How to read a set of values in one request and write a set of values that must land together. The guide takes a kiosk's settings and two people from a first read to a guarded write. At the end you have read three values under names of your own, written three paths in one transaction, seen a write refused whole because one path was mistyped, and made a write that goes through only if nobody changed the value after you read it.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Write and Read](../reference/write-and-read.md) | [Assert](../reference/assert.md) | [Resource Patterns → Several roots in one body](../reference/resource-patterns.md#several-roots-in-one-body-patch-v1)

---

## Before you start

**Scopes.** `/v1/read`, `/v1/write` and `/v1/assert` have no scope of their own. The key needs what each path needs, as for a `GET` or a `PUT` of the path alone:

| Scope | What the guide reaches under it |
|---|---|
| `config` | The config panel `com.example.kiosk` and its values at `/v1/config-panels` |
| `supply-chains:write` | The people at `/v1/people` |
| `products:read` | The count of products in step 1 |

`GET /v1/scopes` under the key of this guide answers `["supply-chains:write","products:read","config"]`.

A key that holds the panel's own scope, `com.example.kiosk:write`, and not `config`, writes the same value at `api/v1/context/com.example.kiosk/storeName`. The path `api/v1/config-panels/…` is `not found` for it.

**The story.** A kiosk is configured through a config panel, `com.example.kiosk`. Two people, identified under `com.example.personId`, stand for the records a screen shows beside it.

**What must exist.** A panel with three values and one person. These two requests make them:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.kiosk" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"name": "com.example.kiosk"},
    "title": {"en-US": "Example Kiosk"},
    "schema": {
      "kiosk configuration": {
        "description": "The settings of the kiosk.",
        "members": {
          "storeName": {"type": "string?", "description": "The name shown on the screen."},
          "mode": {"type": "'\''counter'\'' or '\''self-service'\''", "description": "How the kiosk sells."},
          "contact": {"type": "string?", "description": "Who to call when the kiosk is out of order."},
          "language": {"type": "string?", "description": "The language of the screen."},
          "apiKey": {"type": "secret?", "description": "The key the kiosk sends."}
        }
      }
    },
    "configurationType": "kiosk configuration",
    "configuration": {"storeName": "Kiosk South", "mode": "counter", "apiKey": "k-1"}
  }'

curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=anna" \
  -H "Content-Type: application/json" \
  -d '{"givenName": "Anna", "familyName": "Lind"}'
```

Both answer `200`. How a panel and its schema are made is in [Configuration as Files → Step 1](configuration-as-files.md#step-1--the-panel-and-its-schema).

---

## Step 1 — One screen, one request

A screen needs the kiosk's name, the number of products and one person. `PUT /v1/read` takes an object that gives each path a name, and answers under the names:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/read" \
  -H "Content-Type: application/json" \
  -d '{"store": "api/v1/config-panels/com.example.kiosk/configuration/storeName",
       "products": "api/v1/products~count",
       "anna": "api/v1/people/com.example.personId=anna~just(givenName,familyName)"}'
```
```json
{
  "store": "Kiosk South",
  "products": 396,
  "anna": { "@type": "person", "givenName": "Anna", "familyName": "Lind" }
}
```

- A path is written from the base: `api/v1/…`.
- Each value is what a `GET` of the path prints.
- Operators go in the path (`~count`, `~just(…)`). A path takes no query string and no `.csv`:

```
PUT /v1/read
{ "store": "api/v1/config-panels/com.example.kiosk/configuration/storeName?fields=x",
  "people": "api/v1/people.csv",
  "anna": "api/v1/people/com.example.personId=anna/givenName" }

400
{ "@type": "refused paths", "error": "One or more paths were refused.",
  "details": "2 of 3 paths were refused. Nothing is answered.",
  "failures": {
    "store": { "@type": "bad request", "error": "The request was invalid and could not be processed.",
               "details": "Unexpected '?' in URI at position …: '?fields=x'" },
    "people": { "@type": "not found", "error": "The requested resource was not found.", "url": "/v1/people.csv" } } }
```

Where one path cannot be read, no value is answered, also not the one of the path that could be read.

---

## Step 2 — The same as a list

With an array of paths the answer is keyed by the paths as written:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/read" \
  -H "Content-Type: application/json" \
  -d '["api/v1/config-panels/com.example.kiosk/configuration",
       "api/v1/people/com.example.personId=anna~just(givenName,familyName)"]'
```
```json
{
  "api/v1/config-panels/com.example.kiosk/configuration": {
    "storeName": "Kiosk South", "mode": "counter", "apiKey": "********"
  },
  "api/v1/people/com.example.personId=anna~just(givenName,familyName)": {
    "@type": "person", "givenName": "Anna", "familyName": "Lind"
  }
}
```

That answer is a body for `PUT /v1/write`. Sent back unchanged, it answers `200` with the same document and changes nothing:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d @answer-of-the-read.json
```

The secret read as its mask and was written as its mask, and it holds its value: the kiosk's own key, with the scope `com.example.kiosk:read`, reads `"k-1"` at `/v1/context/com.example.kiosk/apiKey` after the write as before. So a client can read a set of paths, change the values it means to change, and send the document back.

---

## Step 3 — One value only

A path after the method reads on its answer. The body belongs to the method, so mark the method with `@`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/@read/store" \
  -H "Content-Type: application/json" \
  -d '{"store": "api/v1/config-panels/com.example.kiosk/configuration/storeName",
       "products": "api/v1/products~count"}'
```
```json
"Kiosk South"
```

Every path of the body is still read. More forms are in [Write and Read → A Path After the Method](../reference/write-and-read.md#a-path-after-the-method).

---

## Step 4 — A set that must land together

The kiosk moves, Anna takes a new family name and Bo is new. `PUT /v1/write` takes a map of path to value and writes all of it in one transaction:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk North",
       "api/v1/people/com.example.personId=anna/familyName": "Berg",
       "api/v1/people/com.example.personId=bo": {"givenName": "Bo", "familyName": "Lind"}}'
```

The answer is `200`. Each path holds what a `PUT` of the value to that path answers: the value for a member, the element for a new person.

```json
{
  "api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk North",
  "api/v1/people/com.example.personId=anna/familyName": "Berg",
  "api/v1/people/com.example.personId=bo": {
    "@type": "person",
    "identifiers": { "@type": "common identifiers", "key": "…", "com.example.personId": "bo" },
    "fullName": "Bo Lind",
    "givenName": "Bo",
    "familyName": "Lind"
  }
}
```

The same kind of request with one path misspelled, `storNam` for `storeName`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/config-panels/com.example.kiosk/configuration/storNam": "Kiosk East",
       "api/v1/people/com.example.personId=anna/familyName": "Holm",
       "api/v1/people/com.example.personId=bo": {"givenName": "Bosse"}}'
```

The answer is `400`:

```json
{
  "@type": "refused paths",
  "error": "One or more paths were refused.",
  "details": "1 of 3 paths was refused. Nothing is written.",
  "failures": {
    "api/v1/config-panels/com.example.kiosk/configuration/storNam": {
      "@type": "not found",
      "error": "The requested resource was not found.",
      "url": "/v1/config-panels/com.example.kiosk/configuration/storNam"
    }
  }
}
```

`failures` holds, for each refused path, the error that a `PUT` to that path alone answers, under the path as the request wrote it. The two paths that were not refused are not in it, and they are not stored either. A read shows the values of before:

```
PUT /v1/read
[ "api/v1/config-panels/com.example.kiosk/configuration/storeName",
  "api/v1/people/com.example.personId=anna/familyName",
  "api/v1/people/com.example.personId=bo/givenName" ]

200
{ "api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk North",
  "api/v1/people/com.example.personId=anna/familyName": "Berg",
  "api/v1/people/com.example.personId=bo/givenName": "Bo" }
```

---

## Step 5 — Order matters

The paths are written in the order of the body, and a path reads what a path above it wrote. Here the first path gives Bo a new family name, and the second sets the kiosk's contact from Bo's full name with a [`@resolveValue`](../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value):

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/people/com.example.personId=bo": {"givenName": "Bo", "familyName": "Ek"},
       "api/v1/config-panels/com.example.kiosk/configuration/contact":
         {"@resolveValue": "api/v1/people/com.example.personId=bo/fullName"}}'
```
```json
{
  "api/v1/people/com.example.personId=bo": {
    "@type": "person",
    "identifiers": { "@type": "common identifiers", "key": "…", "com.example.personId": "bo" },
    "fullName": "Bo Ek",
    "givenName": "Bo",
    "familyName": "Ek"
  },
  "api/v1/config-panels/com.example.kiosk/configuration/contact": "Bo Ek"
}
```

The contact is `Bo Ek`, the name the first path wrote, not the `Bo Lind` that was stored when the request came in. The panel reads:

```json
{ "storeName": "Kiosk North", "mode": "counter", "apiKey": "********", "contact": "Bo Ek" }
```

---

## Step 6 — Guard it

A client read Anna's family name as `Berg` and wants to change it, unless somebody else changed it meanwhile. Put `api/v1/assert` first among the paths, with the value that was read:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/write" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/assert": {"api/v1/people/com.example.personId=anna/familyName": {"is": "Berg"}},
       "api/v1/people/com.example.personId=anna/familyName": "Berg-Lind"}'
```
```json
{ "api/v1/assert": null, "api/v1/people/com.example.personId=anna/familyName": "Berg-Lind" }
```

The assertion held: its path answers `null`, and the name is written. Send the same request a second time. The name is `Berg-Lind`, the assertion fails, and the answer is `400` with the `failed assertion` inside `failures`:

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
        "api/v1/people/com.example.personId=anna/familyName": {
          "was": "Berg-Lind",
          "expected": { "is": "Berg" },
          "suggestion": "Berg",
          "type": "strict string?"
        }
      }
    }
  }
}
```

`was` is the value somebody wrote in between. Read again, decide, and send the write with the new value in the assertion.

---

## Step 7 — Check before, without writing

`PUT /v1/assert` alone checks and writes nothing. The assertion of step 6, on its own, answers `409` with the same entry:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/people/com.example.personId=anna/familyName": {"is": "Berg"}}'
```
```json
{
  "@type": "failed assertion",
  "error": "One or more assertions failed.",
  "details": "1 of 1 assertion failed.",
  "failures": {
    "api/v1/people/com.example.personId=anna/familyName": {
      "was": "Berg-Lind",
      "expected": { "is": "Berg" },
      "suggestion": "Berg",
      "type": "strict string?"
    }
  }
}
```

With `{"is": "Berg-Lind"}` it answers `200` `null`.

**A value that must be set** is asserted with `"is not": null`, and `default` names what to write when it is not. The kiosk has a mode and no language:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/config-panels/com.example.kiosk/configuration/mode": {"is not": null, "default": "counter"},
       "api/v1/config-panels/com.example.kiosk/configuration/language": {"is not": null, "default": "sv-SE"}}'
```

The answer is `409`, with the default of the assertion that failed:

```json
{
  "@type": "failed assertion",
  "error": "One or more assertions failed.",
  "details": "1 of 2 assertions failed.",
  "failures": {
    "api/v1/config-panels/com.example.kiosk/configuration/language": {
      "was": null,
      "expected": { "is not": null },
      "default": "sv-SE",
      "type": "string?"
    }
  }
}
```

The server wrote nothing. Write the default, here with `PUT /v1/write` and the body `{"api/v1/config-panels/com.example.kiosk/configuration/language": "sv-SE"}`, which answers `200` with the value under its path. The same assert then answers `200` `null`.

**A path written alone** asserts that the path holds something. The body is a JSON string:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d '"api/v1/people~any(familyName=Berg-Lind)"'
```

It answers `200` `null`: somebody has the name. With a name nobody has, `"api/v1/people~any(familyName=Nobodyatall)"`, the answer is `409`:

```json
{
  "@type": "failed assertion",
  "error": "One or more assertions failed.",
  "details": "1 of 1 assertion failed.",
  "failures": {
    "api/v1/people~any(familyName=Nobodyatall)": { "was": false, "expected": "truthy", "type": "boolean" }
  }
}
```

See [Assert → A Default](../reference/assert.md#a-default) and [Assert → A Path Written Alone](../reference/assert.md#a-path-written-alone).

---

## Step 8 — When `PATCH /v1` is the better form

Whole elements of several collections, each with its own identifiers, go in `PATCH /v1`. The body is keyed by the names of the root collections, and each value is the body the collection takes. It is one transaction. Here both people get their names back and the panel a new mode, and the return path narrows the answer to the panel's values:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/@/config-panels/com.example.kiosk/configuration" \
  -H "Content-Type: application/json" \
  -d '{"people": [{"identifiers": {"com.example.personId": "anna"}, "givenName": "Anna", "familyName": "Lind"},
                  {"identifiers": {"com.example.personId": "bo"}, "givenName": "Bo", "familyName": "Lind"}],
       "config-panels": [{"identifiers": {"name": "com.example.kiosk"}, "configuration": {"mode": "self-service"}}]}'
```
```json
{ "storeName": "Kiosk North", "mode": "self-service", "apiKey": "********", "contact": "Bo Ek", "language": "sv-SE" }
```

Both people read the family name `Lind` afterwards.

**A map of paths sent there stores nothing.** `PATCH /v1` with the body `{"api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk East"}` answers `200` with the directory of the API, and `storeName` still reads `"Kiosk North"`. A key of that body that is no root collection is ignored. A map of paths goes to `PUT /v1/write`.

---

## Step 9 — Limits

- **The whole write is one transaction.** `X-Transaction-Count` does not divide it. Keep a write to the paths that must land together.
- **A refusal undoes what the server stored, and nothing else.** Send a method or an action that calls another system (a payment terminal, a wallet provider) in a request of its own.
- **`order-proposal-recalculation` is refused among the paths.** `PUT /v1/write` with `{"api/v1/order-proposal-recalculation": {}}` answers `400` `refused paths`, and the entry is a `bad request` with `details` `'/v1/order-proposal-recalculation' runs after the transaction of its request, so it cannot be written together with other paths. Send it in a request of its own.`
- **`/v1/read` answers a collection whole**, in the one document. Take a part of a long one (`~take(100)`).
- **The paths of one request are read at one moment:** every path sees the database as it was when the read began. A value that does not come from the database is outside that moment: `api/v1/now` read twice in one long request answers two times, and a statistic or a full-text search may be newer or older than the rest.
- **A value that nothing takes is not refused.** A count sent back to `/v1/write` answers `null` under its path. Compare the answer with what was sent.
- **A path the key reads and cannot write is not refused either.** Under a key that holds a read scope of a path and not its write scope, the path answers `200` with the value it holds, stores nothing, and the other paths are written. Write under a key that holds the write scope of every path. See [Write and Read → A path the key reads and cannot write](../reference/write-and-read.md#a-path-the-key-reads-and-cannot-write).

---

## What this leaves on the tenant

| Left on the tenant | How to remove it |
|---|---|
| The config panel `com.example.kiosk`: its schema and its values `storeName`, `mode`, `contact`, `language` and the secret `apiKey` | `DELETE /v1/config-panels/com.example.kiosk`. It answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, and the panel then reads `200` `null` |
| The people `com.example.personId=anna` and `com.example.personId=bo`, both with the family name `Lind` | Cannot be removed through the API. `DELETE /v1/people/com.example.personId=bo` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the person reads as before |

The reads and the asserts of the guide write nothing. The two refused writes (steps 4 and 6) and the map of paths sent to `PATCH /v1` (step 8) stored nothing.

---

## What can go wrong

| Status | Message | Cause |
|---|---|---|
| `400`, or a server error | `refused paths`, `1 of 3 paths was refused. Nothing is written.` | One or more paths of a write were refused. Nothing is stored. Read `failures`: the error of each refused path |
| `400`, or a server error | `refused paths`, `… Nothing is answered.` | One or more paths of a read could not be read. No value is answered |
| `400` | In `failures`: `not found` with the `url` of the path | A mistyped member, or a path the key's scopes do not reach |
| `400` | In `failures`, under `api/v1/assert`: `failed assertion` | The guard of a write did not hold. `was` is what the path holds |
| `400` | `The path 'v1/…' must start at the base: 'api/…'.` | A path was written without `api/`. No path is written or read |
| `400` | `The path 'Anna' must start at the base: 'api/…'.` | A write body was sent to `/v1/read`: the value is read as the path |
| `409` | `failed assertion` | The answer of `PUT /v1/assert` alone when an assertion does not hold. Read `failures` |
| `200` | The directory of the API, for a map of paths sent to `PATCH /v1` | Nothing was stored. Send the map to `PUT /v1/write` |
| `200` | Under a path of a write, the value the path held and not the value sent | The key reads the path and cannot write it. Nothing was stored at that path; the other paths were written |
| `200` | `null` under a path of a write | The `PUT` of that path answers no content, or nothing takes the value. Compare with what was sent |

---

## Related

- [Write and Read](../reference/write-and-read.md) — the two endpoints, body shapes, `refused paths`, every refusal
- [Assert](../reference/assert.md) — the expectations, `default`, a path written alone, the failure document
- [Resource Patterns → Several roots in one body: `PATCH /v1`](../reference/resource-patterns.md#several-roots-in-one-body-patch-v1)
- [Write Envelopes](../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value) — `@if`, `@value` and `@resolveValue`
- [Configuration as Files: Apply, Then Assert](configuration-as-files.md) — a panel, its values and an assert of the whole
- [Writes That Are Safe to Send Twice](idempotent-writes.md)
