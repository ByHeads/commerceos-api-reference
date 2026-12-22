# Assert: `PUT /v1/assert`

`PUT /v1/assert` says what a set of paths should hold and gets one answer: `200` with `null` when every assertion holds, `409` `failed assertion` with an entry for each path that does not. It writes nothing. Use it to check a tenant against files (master data, configuration) before or after a deployment, and to learn what to write where the two differ.

---

## Table of Contents

1. [The Request](#the-request)
2. [The Six Expectations](#the-six-expectations)
3. [How a Value Is Compared](#how-a-value-is-compared)
4. [The Failure Document](#the-failure-document)
5. [Suggestions](#suggestions)
6. [Directives in an Expectation](#directives-in-an-expectation)
7. [An Array Body](#an-array-body)
8. [What Is Not Compared](#what-is-not-compared)
9. [Asserting a Secret](#asserting-a-secret)
10. [Refusals](#refusals)
11. [Pitfalls](#pitfalls)

---

## The Request

```
PUT /v1/assert
Content-Type: application/json
```

- **Scope:** none of its own. The endpoint is open to every credential, whatever its scopes, as `/v1/uuid` is. Each path is read under the caller's scopes: a path they do not reach fails with `The path could not be read.` ([What Is Not Compared](#what-is-not-compared)).
- **The body** is a JSON object. A key is a path from the base, `api/v1/…` (a leading `/` is accepted). Its value is an assertion: an object with one or more of `is`, `is not`, `is in`, `is not in`, `same as`, `not same as` and, if wanted, `description`, `suggest` and `resolveSuggest`.
- **A path reads what a `GET` of it prints.** Operators work (`~where`, `~orderBy`, `~just`, `/length`). A query string and a format suffix (`.json`) do not.
- **Every assertion is evaluated**: a failure does not stop the others. Nothing is written.
- `POST` and `PATCH` answer as `PUT` does. `GET /v1/assert` answers `200` `{}`.

Every assertion holds, and the answer is `200` with `null`. A body of `{}` or `[]` holds too.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/people/com.example.personId=anna/givenName": {"is": "Anna"}}'
```
```json
null
```

One or more do not hold, and the answer is `409` `failed assertion`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d '{"api/v1/people/com.example.personId=anna": {
        "description": "Anna took the name Berg",
        "is": {"givenName": "Anna", "familyName": "Berg"}}}'
```
```json
{
  "@type": "failed assertion",
  "error": "One or more assertions failed.",
  "details": "1 of 1 assertion failed.",
  "failures": {
    "api/v1/people/com.example.personId=anna": {
      "description": "Anna took the name Berg",
      "was": { "givenName": "Anna", "familyName": "Lind" },
      "expected": { "is": { "givenName": "Anna", "familyName": "Berg" } },
      "suggestion": { "givenName": "Anna", "familyName": "Berg" },
      "type": "person",
      "members": {
        "givenName": { "type": "strict string?" },
        "familyName": { "type": "strict string?" }
      }
    }
  }
}
```

`details` counts the failures (`1 of 3 assertions failed.`). `failures` holds an entry for each failed path, keyed as the request wrote it, in request order. A path that holds is not in it.

---

## The Six Expectations

| Key | Value | Holds when |
|---|---|---|
| `is` | Any JSON value | The path holds this value |
| `is not` | Any JSON value | The path does not hold it |
| `is in` | An array of alternatives | The path holds one of them. An alternative can be an object. An empty array never holds |
| `is not in` | An array of alternatives | The path holds none of them. An empty array always holds |
| `same as` | One selector: a path from the base, or a literal such as `'Anna'` | The path and the selector read the same |
| `not same as` | One selector | They do not read the same |

Several of them in one assertion must all hold. `expected` in the failure lists the ones that did not.

The other keys of an assertion:

| Key | Value | What it is |
|---|---|---|
| `description` | Any JSON | Handed back as sent in the failure of its assertion. A tool puts there what it shows a person |
| `suggest` | Any JSON value | A value to write instead ([Suggestions](#suggestions)). `null` is as if not given |
| `resolveSuggest` | A selector or an array of selectors | Resolved only when the assertion fails; what they answer is suggested |

A key the assertion does not know is ignored, unless it begins with `@`: such a key makes the request invalid (`400`).

Assertions of `api/v1/people/com.example.personId=anna/givenName`, which holds `Anna`, and their entries in `failures`:

```
{ "is not": "Anna" }
  → { "was": "Anna", "expected": { "is not": "Anna" }, "type": "strict string?" }

{ "is in": ["Ann", "Anne"] }
  → { "was": "Anna", "expected": { "is in": ["Ann", "Anne"] }, "type": "strict string?" }

{ "same as": "api/v1/people/com.example.personId=bo/givenName" }
  → { "expected": { "same as": "api/v1/people/com.example.personId=bo/givenName" }, "type": "strict string?" }

{ "is": "Bo", "is in": ["Bo", "Cia"], "same as": "'Bo'" }
  → { "was": "Anna", "expected": { "is": "Bo", "is in": ["Bo", "Cia"], "same as": "'Bo'" }, "suggestion": "Bo", "type": "strict string?" }

{ "is": "Anna", "is in": ["Bo", "Cia"] }
  → { "was": "Anna", "expected": { "is in": ["Bo", "Cia"] }, "type": "strict string?" }
```

---

## How a Value Is Compared

- **An object is compared by the members it names, and only those.** `{"is": {"givenName": "Anna"}}` holds whatever else the person has. A member that is not set reads `null`, so `{"is": {"givenName": "Anna", "personalNumber": null}}` holds for a person without a personal number. A name the type does not have never holds. `@type` is compared as printed.
- **An array is compared element by element and by length.** An object in it names only what it compares.
- **A value is compared with what a `GET` prints.** In a document without declared types (a key-value document) a number is not its text: `10` does not hold against `"10"`. A member with a declared type is compared as its type: a `date-time` that holds `2026-12-23T14:00:00.000Z` holds against `"2026-12-23T15:00:00+01:00"`.
- **An identifier that no element has reads `null`.** `{"is": null}` holds there and `{"is not": null}` fails. That is the way to assert that an element is absent, or present:

```
"api/v1/people/com.example.personId=nobody": { "is not": null }
  → { "was": null, "expected": { "is not": null }, "type": "person" }
```

A view of a collection is compared as an array, so a list can be asserted in an order of its own:

```
"api/v1/people~where(familyName=Lind)~orderBy(givenName)~just(givenName)":
  { "is": [{ "givenName": "Anna" }, { "givenName": "Bo" }] }          holds
"api/v1/people~where(familyName=Lind)/length": { "is": 2 }            holds
```

---

## The Failure Document

A `409` body is a `failed assertion`: the members of every error (`@type`, `error`, `details`) and `failures`.

| Member of `failed assertion` | Type | What it is |
|---|---|---|
| `failures` | object, or array of objects | The failed assertions, by path. For an array body: one such object per element of the body, at the element's index, empty where every assertion of the element holds |

An entry of `failures`:

| Member | Type | What it is |
|---|---|---|
| `description` | any JSON | The `description` of the assertion, as the request wrote it. Present when the assertion has one |
| `was` | any JSON | What the path read. For an expected object, the members the expectation names and no others. Left out for a failed `same as` or `not same as`, and when the path could not be read |
| `expected` | object | The expectations that did not hold, under the keys of the request. A selector is as written; a directive shows as the value it resolved to. For an assertion that was not compared: every expectation it has |
| `suggestion` | any JSON | A value that makes the assertion hold if written to the path, when one is known ([Suggestions](#suggestions)) |
| `suggestions` | array | Every suggestion, in the order written, when `resolveSuggest` answers two or more. The first is `suggestion` |
| `type` | string | The type of the path, as `GET <path>~metadata` names it: `strict string?`, `secret?`, `number`, `person`, `dynamic` for a document. Left out when the path could not be read |
| `members` | object | For an expected object, the type of each member it names, by member name: `{"givenName": {"type": "strict string?"}}`. Left out when the path could not be read |
| `message` | string | Why the assertion was not compared ([What Is Not Compared](#what-is-not-compared)). It stands in for `was` |
| `error` | error | The error a `GET` answers for the path or the selector that could not be read |

`type` and `members` tell a client which failed value is a secret ([Asserting a Secret](#asserting-a-secret)).

---

## Suggestions

`suggestion` is a value that makes the assertion hold if written to the path. It is, in this order:

1. the assertion's `suggest`;
2. the first value its `resolveSuggest` answers;
3. the failed `is`.

It is left out when there is none of the three (a failed `is not` alone) and for a path no write changes (a length). With two or more values from `resolveSuggest`, all of them are in `suggestions` too. A `resolveSuggest` selector whose identifier no element has answers nothing, and the next source is used.

Assertions of `…/com.example.personId=anna/familyName`, which holds `Lind`:

```
{ "is": "Berg", "suggest": "Berg-Lind" }
  → { "was": "Lind", "expected": { "is": "Berg" }, "suggestion": "Berg-Lind", "type": "strict string?" }

{ "is not": "Lind", "resolveSuggest": ["api/v1/people/com.example.personId=bo/givenName", "'Berg'"] }
  → { "was": "Lind", "expected": { "is not": "Lind" }, "suggestion": "Bo", "suggestions": ["Bo", "Berg"], "type": "strict string?" }

"api/v1/people~where(familyName=Lind)/length": { "is": 3, "suggest": 3 }
  → { "was": 2, "expected": { "is": 3 }, "type": "number" }
```

---

## Directives in an Expectation

A value of `is`, `is not`, `is in`, `is not in` or `suggest` can be, or hold, a [write envelope](resource-patterns.md#write-envelopes-if-resolvevalue-and-value):

- `{"@resolveValue": "<selector>"}` stands for what the selector answers.
- `{"@if": "<condition>", "@value": …}` stands for a value that is there only when the condition holds. `$this` in a condition is what the path holds.

A false `@if` leaves the value out: a member of an expected object is then not compared, an alternative of `is in` is dropped, and an assertion whose one expectation is left out holds. A selector that answers nothing because no element has the identifier is `null` to the comparison. `expected` in a failure shows the value a directive resolved to:

```
"…=anna/givenName": { "is": { "@resolveValue": "api/v1/people/com.example.personId=bo/givenName" } }
  → { "was": "Anna", "expected": { "is": "Bo" }, "suggestion": "Bo", "type": "strict string?" }

"…=anna/givenName": { "is in": ["Ann", { "@if": "false", "@value": "Anna" }] }
  → { "was": "Anna", "expected": { "is in": ["Ann"] }, "type": "strict string?" }

"…=anna": { "is": { "givenName": "Anna", "familyName": { "@if": "false", "@value": "Berg" } } }
  holds: familyName is not compared
```

The body is read as an envelope too: `{"@if": "false", …}` asserts nothing and answers `200` `{}`, and `{"@value": {…}}` is evaluated as the object in `@value`.

---

## An Array Body

The body can be an array of such objects, one per file of a configuration repository, say. Every assertion of every element is evaluated, `details` counts over all of them, and `failures` is an array with one object per element of the body, at the element's index, empty where every assertion of the element holds.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d '[{"api/v1/people/com.example.personId=anna/givenName": {"is": "Anna"}},
       {"api/v1/people/com.example.personId=anna/familyName": {"is": "Berg"},
        "api/v1/people/com.example.personId=bo/givenName": {"is": "Bo"}},
       {"api/v1/people/com.example.personId=bo/givenName": {"is": "Bob"}}]'
```

The answer is `409`:

```json
{
  "@type": "failed assertion",
  "error": "One or more assertions failed.",
  "details": "2 of 4 assertions failed.",
  "failures": [
    {},
    { "api/v1/people/com.example.personId=anna/familyName": {
        "was": "Lind", "expected": { "is": "Berg" }, "suggestion": "Berg", "type": "strict string?" } },
    { "api/v1/people/com.example.personId=bo/givenName": {
        "was": "Bo", "expected": { "is": "Bob" }, "suggestion": "Bob", "type": "strict string?" } }
  ]
}
```

---

## What Is Not Compared

Each of these is a failed assertion (`409`) with a `message` in its entry and no `was`. The other assertions of the request are evaluated as usual.

| The path or selector | `message` | Do instead |
|---|---|---|
| A whole collection | `A concept is not compared: 'api/v1/people'.` | Assert a view of it (`~where(…)~orderBy(…)`), its `/length`, or one element |
| A directory (`api/v1`, `api/v1/config`) | `A directory is not compared: 'api/v1/config'.` | Assert the paths below it |
| A masked value on either side of `same as` or `not same as` | `A masked value is not compared.` | [Asserting a Secret](#asserting-a-secret) |
| A path that answers an error to a `GET`: a member the type does not have, a path the caller's scopes do not reach, a path with a format suffix | `The path could not be read.` with that error in `error`. The entry still carries `expected` and `suggestion`, and no `type` | Run the assert with a key that reads what it names |
| A `same as` selector that answers an error | `The 'same as' selector could not be read.` with the error in `error` | |

```
"api/v1/people/com.example.personId=anna/nickname": { "is": "Annie" }
  → { "message": "The path could not be read.",
      "error": { "@type": "not found", "error": "The requested resource was not found.",
                 "url": "/v1/people/com.example.personId=anna/nickname" },
      "expected": { "is": "Annie" }, "suggestion": "Annie" }

"api/v1/people": { "is": [] }
  → { "message": "A concept is not compared: 'api/v1/people'.", "expected": { "is": [] }, "type": "people" }
```

A path or a selector that does not parse is an invalid request instead: `400`, and nothing is evaluated ([Refusals](#refusals)).

---

## Asserting a Secret

A secret is compared as the caller reads it.

- **Where it reads masked**, `{"is not": null}` holds when it is set and `{"is": null}` when it is not. `{"is": "********"}` holds when it is set too. `{"is": "<the value>"}` fails, with `"was": "********"` and the secret's type in `type` (`"secret?"`, or `"secret"` for a required one).
- **Where the caller reads it in clear** the value is compared. Under the scope `com.example.carrier:read`, `api/v1/context/com.example.carrier/apiKey` with `{"is": "k-1"}` holds, and so does `{"is": "********"}`. The same path under `admin:read` fails with `"was": "********"`, and so does the administrator's path `api/v1/config-panels/com.example.carrier/configuration/apiKey`. Where a secret reads in clear is in [Working with the Configuration Store → Secrets](working-with/configuration-store.md#secrets).
- **A masked value is not compared through a selector.** `same as` gives the entry `"message": "A masked value is not compared."`, and a `@resolveValue` that answers one is `400`.
- **An expected object that names a secret fails the same way**, and `members` says which member it was.

`"api/v1/config-panels/com.example.carrier/configuration": {"is": {"defaultService": "standard", "apiKey": "k-1"}}` fails with the entry:

```json
{
  "was": { "defaultService": "standard", "apiKey": "********" },
  "expected": { "is": { "defaultService": "standard", "apiKey": "k-1" } },
  "suggestion": { "defaultService": "standard", "apiKey": "k-1" },
  "type": "carrier configuration",
  "members": {
    "defaultService": { "type": "'standard' or 'express' or 'pickup'" },
    "apiKey": { "type": "secret" }
  }
}
```

Writing that `suggestion` back does not make the assertion hold: the secret reads masked after the write as before. A tool that writes `suggestion` back on a failure asserts a secret with `"is not": null` and not by value.

---

## Refusals

An invalid request is `400`, and nothing is evaluated. The first two are `no request body`, with the text in `error`. The others are `bad request` with the text in `details`, unless said.

| Request | Message |
|---|---|
| No body | `PUT requests require a request body.` |
| A body of `null`; `DELETE /v1/assert` | `Assert requests require a request body.` |
| A path that does not start at the base (`v1/…`, `/v1/…`) | `The path 'v1/people/com.example.personId=anna/givenName' must start at the base: 'api/…'.` |
| An assertion that is no object | `The assertion of '<path>' must be a JSON object, not a string.` |
| An assertion without an expectation | `The assertion of '<path>' has none of 'is', 'is not', 'is in', 'is not in', 'same as', 'not same as'.` |
| A path with a query string | `The path 'api/v1/people?limit=1' could not be read: Unexpected '?' in URI at position 10: '?limit=1'` |
| `is in` or `is not in` that is no array | `The 'is in' of '<path>' must be an array of alternatives.` |
| `same as` that is no text, or empty | `The 'same as' of '<path>' must be a non-empty string: one selector.` |
| A `same as` selector that does not parse | `The 'same as' selector 'api/v1/people)/x' of '<path>' could not be resolved: Unmatched closing parenthesis in URI at position 10: ')/x'` |
| `resolveSuggest` that is no text and no array of texts | `The 'resolveSuggest' of '<path>' must be a non-empty string or an array of them.` |
| The assertion fails and a `resolveSuggest` selector is a path that answers `404` | `The 'resolveSuggest' selector '<selector>' of '<path>' could not be resolved: it addresses nothing.` |
| A `@resolveValue` in an expectation whose selector is a path that answers `404` | `The 'is' of '<path>' could not be resolved: the '@resolveValue' selector '<selector>' addresses nothing.` |
| A `@resolveValue` that answers a whole collection | `The 'is' of '<path>' could not be resolved: the '@resolveValue' selector 'api/v1/people' answers a concept, which is not compared.` |
| A `@resolveValue` that answers a masked value | `The 'is' of '<path>' could not be resolved: the '@resolveValue' selector '<selector>' answers a masked value, which is not compared.` |
| A directive as `is in` that answers no array | `The 'is in' of '<path>' could not be resolved: it answers a string, not an array of alternatives.` |
| An unknown `@` key inside an expectation | `The 'is' of '<path>' holds the key '@nope': a key that begins with '@' is one of '@if', '@resolveValue', '@value'.` |
| An unknown `@` key beside the paths | `unknown directive`, with `error` `Unknown directive key '@nope' in a write envelope. Registered directive keys are '@if', '@resolveValue', '@value'.` |

---

## Pitfalls

- **`409` is the answer, not a fault.** Read `failures`. A pass is `200` with `null`.
- **An assertion on a path the key's scopes do not reach fails** with `The path could not be read.` Run the assert with a key that can read what it names.
- **A secret asserted by value never holds where it reads masked**, and writing `suggestion` back does not make it hold. Assert `"is not": null`.
- **A whole collection is not compared.** Assert a view, a length or one element.
- **A member the type does not have is not `null`.** As a path it fails with `The path could not be read.`; as a member of an expected object it never holds. A member that exists and is not set reads `null`.

Related: [Overview → Utility Endpoints](overview.md#utility-endpoints), [Write Envelopes](resource-patterns.md#write-envelopes-if-resolvevalue-and-value), [Credentials → Secrets go in, they never come out](credentials.md#secrets-go-in-they-never-come-out), [Working with the Configuration Store](working-with/configuration-store.md), [Configuration as Files: Apply, Then Assert](../guide/configuration-as-files.md).
