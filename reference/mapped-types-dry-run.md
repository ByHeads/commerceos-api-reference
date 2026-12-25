# Mapped Types — Dry-Run Endpoint

`POST /v1/mapped-types/dry-run` executes a mapped type body against an inline input document and returns the resolved output. Nothing is stored, no stored data is read and no other resource is called. It maps as a sync webhook maps: the same operators and the same selectors, with the exceptions under [Operator Support](#operator-support). Integrators can iterate on mappings end-to-end before installing them.

Read [Mapped Types](mapped-types.md) first if you haven't yet — this page assumes you already know what a mapped type body looks like.

---

## When to Use It

There are two ways to validate a mapped type; pick the one that matches what you're trying to learn:

| Tool | What it runs | Network / auth | Fidelity | Use it for |
|---|---|---|---|---|
| `POST /v1/mapped-types/dry-run` | The mapping alone | Network + `advanced` scope, no tenant data | **Full.** Every production operator works the same way as in a real webhook send, with the exceptions under [Operator Support](#operator-support). Nothing is stored and no stored data is read. | Iterating on a new mapping; verifying an output shape; reproducing a webhook-side defect. |
| Install + push from a sync webhook to a real target | The mapping and the delivery to the target | Network + `advanced` scope, on a real tenant | **Exact.** Includes side effects (audit log, schedule churn, downstream system writes). | Pre-flight before shipping to a production tenant. |

The dry-run endpoint is production-fidelity, stateless, no footprint. The live-tenant push stays useful when you need to verify the side-effecting delivery path end-to-end.

---

## Endpoint, Method, Authentication

```
POST /v1/mapped-types/dry-run
Content-Type: application/json
Authorization: Bearer <token>
```

- **Scope:** `advanced` — the same scope used to install mapped types and sync webhooks. No other scope implies it: under `integrations` alone the route answers `404`.
- **Tenant:** the endpoint is stateless. The token's tenant is irrelevant to the result; two identical requests from any two tenants produce byte-identical responses.
- **Idempotent:** repeating the same request always produces the same output. Nothing is written, no audit log entry, no scheduling.

> `PATCH /v1/mapped-types/dry-run` is also accepted (the API treats `PATCH` and `POST` identically here). Use `POST` for clarity.

---

## Request Body

Two required fields and six optional fields. Every field is documented end-to-end below.

```jsonc
{
  "mapping":          <required, any non-null JSON>,
  "input":            <required, any JSON>,
  "siblingMappings":  { /* optional, object */ },
  "stubs":            { /* optional, object */ },
  "variables":        { /* optional, object */ },
  "outputType":       "<optional, string>",
  "trace":            false,
  "templates":        { /* accepted and not used — see below */ }
}
```

### `mapping` — required, any non-null JSON

The mapped type body to execute. Same JSON shape as the `body` field of an installed mapped type. Three forms are accepted; pick the one that matches the output you want to produce.

- **Object** — the per-key form. Each key is an output property; each value is a selector. By far the most common shape.

  ```json
  {
    "name":   "name",
    "lines":  "items~map(com.example.line-item)"
  }
  ```

  `$index` has a number only inside a `~map` over a list: in a sibling reached through `~map` over an array it is 0, 1, … and `"$index/+=1/%2503d"` reads `"001"`, `"002"` ([Example B](#example-b--operators-and-a-sibling-mapping)). At the top level of a mapping over a single-object `input` it is no number: the same selector resolves to `"000"`, and the trace has no `$index` step.

- **Array** — per-row record output. Used when the mapped type produces a list of objects rather than a single shaped object.

  ```json
  [
    { "orderId": "id", "lineItemIds": "items/*id" }
  ]
  ```

- **String** — a bare selector expression. Used when the output is a single computed value rather than a structured object. Example: a Norwegian phone-number normaliser that prepends `+47` when the input does not already start with `+`.

  ```json
  "$this/0/==%2B ? $this : $this/-~%2B47"
  ```

Only `null` is rejected. All three shapes work the same way in `PUT /v1/mapped-types/{name}` and inside an installed mapped type referenced from `~map(<name>)`.

### `input` — required, any JSON value

The source document the mapping is applied to. May be a JSON **object**, **array**, or **scalar** — there is no shape requirement.

- For a single source document, pass a JSON object.
- For an array of source documents, pass a JSON array and write the mapping in the array form, `[{…}]`: it is then applied to each element. With `"input": [{"name": "a"}, {"name": "b"}]`, the mapping `[{"n": "name"}]` resolves to `[{"n": "a"}, {"n": "b"}]`, and `[{"n": "name"}, "~count"]` to `2`. An object mapping reads the array as one value: `{"n": "name"}` on the same input resolves to `{"n": null}`.
- Scalars (strings, numbers, booleans) are accepted for testing literal-only mappings.

### `siblingMappings` — optional, object keyed by mapped-type name

Additional mapped type bodies available to `~map(<name>)` invocations in `mapping`. A stored mapped type is never used: any `~map(<name>)` reference whose `<name>` does not appear here returns a 400.

Each value follows the same shape rules as `mapping` — object (per-key form), array (per-row record), or bare string selector. Only `null` is rejected.

```json
{
  "com.example.line-item":   { "id": "$index", "label": "name" },
  "com.example.order-row":   [ { "orderId": "id", "lineItemIds": "items/*id" } ],
  "com.example.phone-norm":  "$this/0/==%2B ? $this : $this/-~%2B47"
}
```

Direct self-recursion is allowed: a mapping named `A` may include itself in `siblingMappings.A` to support recursive `~map(A)` patterns. Indirect cycles (`A → B → A`) are detected pre-flight and rejected with a 400 listing the cycle path.

### `stubs` — optional, object keyed by URL path

Stubs for cross-fetch references the mapping makes via `api/v1/...`. Keys are the URL paths (with or without a leading `/`); values are the JSON the reference reads. The endpoint **never** reaches out to the network — even to other resources within the same API. Any unstubbed `api/v1/...` reference returns a 400.

```json
{
  "api/v1/now":  "2026-05-17T10:00:00Z",
  "api/v1/uuid": "00112233445566778899aabbccddeeff"
}
```

Stub keys may include or omit the leading `/` — both `api/v1/now` and `/api/v1/now` resolve to the same stub. Use the form without the slash: it is the one the error messages print.

Stubs that are not referenced by the mapping are silently ignored — there's no penalty for over-stubbing.

### `variables` — optional, object keyed by variable name

Variables that the mapping references via `$<name>`.

```json
{
  "tenantCode": "demo",
  "currency":   "EUR"
}
```

> **Important: keys are bare names, no `$` prefix.** Write `"tenantCode": "demo"`, then reference it from the mapping as `"$tenantCode"`. The endpoint adds the `$` itself.

A value is any JSON: `$tenantCode` reads the value as given, and a member of an object value by path (`$seller/name`).

### `outputType` — optional, string

A COS API type name (`agent`, `trade order`, `product`, `discount coupon`, ...). The name is written as `@type` reads it, with spaces: `trade-order` answers the `400` of an unknown type. When supplied, the resolved output is validated against the named type with the same coercion a write of that type goes through. The response gains a `validation` object enumerating any errors and warnings.

- A type name the schema doesn't recognise produces a 400 (`Unknown outputType ...`). The error message hints at known types.
- A valid type name with a structurally-wrong output **does not** produce a 400. The response is still 200 with a non-empty `validation.errors[]` array. This mirrors how inbound writes surface coercion failures.
- Unknown keys in the resolved output are silently accepted, matching inbound-write semantics for types without additionals.
- An empty `outputType` is accepted: the answer is `200` with `resolved`.

### `trace` — optional, boolean (default `false`)

When `true`, the response includes a per-property `trace[]` array showing how each top-level mapping key was resolved (operator chain, intermediate values, final value).

The trace grows with the number of steps of the mapping. Use it on small mappings while debugging — leaving it on by default makes responses large and slow. Trace entries are emitted in mapping key order.

### `templates`: accepted and not used

The field is accepted and nothing reads it.

- Any `~renderTemplate(<name>)` in `mapping` answers `400`, whether or not `templates` holds the name. The fix is to resolve the rendered string upstream and pass it inline through `input` (or as a stub) instead.
- If the mapping has no `~renderTemplate` references, the `templates` field is silently ignored — you can keep it in your request payloads without changing behaviour.

---

## Response Body

<a id="200-ok"></a>
### `200`

```jsonc
{
  "@type": "mapped type dry-run response",
  "resolved": {
    "name":   "Coffee",
    "lines":  [
      { "id": 0, "label": "Coffee" },
      { "id": 1, "label": "Bun" }
    ]
  },

  // Present iff `outputType` was provided.
  "validation": {
    "errors":   [],
    "warnings": []
  },

  // Present iff `trace: true` was in the request.
  "trace": [
    { "key": "name", "path": "name", "steps": [ { "op": "/name", "result": "Coffee" } ] }
  ]
}
```

Every object of the answer carries its `@type`: `mapped type dry-run response` on the answer, `mapped type dry-run validation` on `validation`, `mapped type dry-run validation error` on each entry of `errors`, `mapped type dry-run trace entry` on each entry of `trace`, `mapped type dry-run trace step` on each step. The block above shows the first only, and Examples B and C below leave them out.

| Field | When present | Description |
|---|---|---|
| `resolved` | When the mapping answers a value | The mapped output, as mapped. Verbatim — not coerced even when `outputType` validation runs. Left out when the mapping answers nothing: an array mapping that ends in `"$first"` answers `200` with no `resolved` |
| `validation` | When `outputType` was in the request | `{ errors: [], warnings: [] }`. Each `errors[]` entry has a `path` (the JSON path inside `resolved`) and an `error` string. A non-empty `errors` array does **not** make the response a 4xx — the response is still 200. |
| `trace` | When `trace: true` was in the request | One entry per top-level mapping key (in mapping order), skipping `'@type'` markers. Each entry has the `key`, the original `path` from the mapping, and a `steps[]` array of `{ op, result }`. A bare literal selector (`'fixed'`) has an empty `steps` array — the key was visited but no path navigation happened. A variable and a stubbed `api/v1/...` reference have an empty `steps` array too. A literal continued with members (`'fixed'/upper`) does record those steps. A printf operator written `/%2503d` is printed decoded in a step, as `/%03d`. |

<a id="400-bad-request"></a>
### `400`

Returned for any input-side defect the caller can fix. See [Errors](#errors) below for the table of causes and exact messages.

<a id="500-internal-server-error"></a>
### `500`

Not an answer of a dry run that works as described. Report a `500` to Heads support.

---

## Operator Support

Every operator that works inside a real webhook send works the same way here. See the [operators reference](operators.md) and [operators catalog](operators-catalog.md) for the full list. The three exceptions are:

- **`~renderTemplate(<name>)`** — any `~renderTemplate(<name>)` in `mapping` answers `400`, whether or not `templates` holds the name. The fix is to resolve the rendered string upstream (in the client code that builds the request) and pass it inline via `input` or `stubs`.
- **`api/v1/...` cross-fetches** — must be stubbed via `stubs`. The endpoint never reaches the network, even to itself. Any unstubbed `api/v1/...` reference returns a 400.
- **A position and `/count` on a list of `input`** read `null`: `"tags/0"`, `"tags/-1"`, `"items/0/q"`, `"tags/count"`, `"items/count"`. On stored data the same selectors read the element and the number (`"gtin/0"` on a product, `"items/count/str"` on a receipt). Write `"tags~first"`, `"tags~last"`, `"items~first/q"` and `"items~count"`, which read the same in a dry run and on stored data.

All other operators (brace interpolation `/+={path}`, decimal arithmetic, printf `/%2503d`, wildcard `*` segments, `$prior/$prior` chains, ternary, null-coalescing, concatenation, variables) behave identically to a webhook send.

`$root` resolves over `input`: with `"input": [{"name": "a"}, {"name": "b"}]`, the mapping `{"first": "$root~first/name"}` resolves to `{"first": "a"}`. See [Mapped Types → `$root`](mapped-types.md#root-the-input-of-the-map).

---

## Sibling Mappings and Cycle Detection

When a mapping uses `~map(<name>)`, the named mapping must be present in `siblingMappings` — there is no fallback to installed mapped types.

```jsonc
// 400: "Mapping references `~map(com.example.line-item)` but
//       `siblingMappings` does not include that name. Add it to `siblingMappings`."
{
  "mapping": { "lines": "items~map(com.example.line-item)" },
  "input":   { "items": [] }
}
```

**A type the sibling declares is kept.** A sibling body with `"'@type'": "'fixed reduction manual discount'"` keeps that `@type` in the resolved output when reached through `~map(<name>)`, as a real send does — the dry-run shows the typed element the webhook would write.

**Self-recursion is allowed.** A mapping named `com.example.node` may include itself in `siblingMappings` and use `~map(com.example.node)` against a child collection — useful for recursive tree structures, provided the input data has a base case.

**Indirect cycles are rejected.** If `A → B → A` (or any longer chain that loops back), the endpoint detects it before resolution begins and returns a 400 with the cycle path:

```jsonc
// 400: "Cyclic sibling mapping detected: __top__ → A → B → A.
//       Remove the cycle or restructure the mappings."
{
  "mapping": { "x": "items~map(com.example.A)" },
  "input":   { "items": [] },
  "siblingMappings": {
    "com.example.A": { "y": "items~map(com.example.B)" },
    "com.example.B": { "z": "items~map(com.example.A)" }
  }
}
```

The references in **every** sibling body are checked before the mapping runs, so a missing reference deep inside a chain is reported up-front.

---

## Stateless Guarantees

The endpoint reads no stored data (no stored mapped type, no template), writes nothing, calls nothing, writes no audit log entry and schedules nothing. Any `api/v1/...` reference in the mapping must be stubbed via `stubs`.

**Idempotency.** Two identical requests against an empty tenant and a fully-seeded tenant produce byte-identical responses.

---

## Errors

| Cause | Example request fragment | Answer |
|---|---|---|
| Request body is not a JSON object | `"hello"` | `400` `failed coercion` |
| Request body is `null` | `null` | `400`, `details` `` Request body is missing required field `mapping`. `` |
| Missing `mapping` | `{ "input": {} }` | `400`, `details` `` Request body is missing required field `mapping`. `` |
| Missing `input` | `{ "mapping": { "name": "name" } }` | `400`, `details` `` Request body is missing required field `input`. `` |
| `mapping` is `null` | `{ "mapping": null, "input": {} }` | `400`, `details` `` `mapping` must not be null. `` |
| `siblingMappings` is not an object | `{ "siblingMappings": [] }` | `400`, `details` `` `siblingMappings` must be a JSON object keyed by mappedTypeName. `` |
| `siblingMappings.<name>` is `null` | `{ "siblingMappings": { "x": null } }` | `400`, `details` `` `siblingMappings.x` must not be null. `` |
| `stubs` is not an object | `{ "stubs": [] }` | `400`, `details` `` `stubs` must be a JSON object keyed by URL path. `` |
| `templates` is not an object | `{ "templates": [] }` | `400`, `details` `` `templates` must be a JSON object keyed by template ID. `` |
| `templates.<name>` is not a string | `{ "templates": { "tpl": 42 } }` | `400` `failed coercion`, `path` `dry-run/templates/tpl` |
| `variables` is not an object | `{ "variables": [] }` | `400`, `details` `` `variables` must be a JSON object keyed by variable name. `` |
| `outputType` is not a string | `{ "outputType": 42 }` | `400` `failed coercion`, `path` `dry-run/outputType` |
| `trace` is not a boolean | `{ "trace": "yes" }` | `400` `failed coercion`, `path` `dry-run/trace` |
| Unterminated `~map(` in a selector | `{ "mapping": { "x": "items~map(unfinished" } }` | `400`, `details` `` Selector contains unterminated `~map(` reference at position N: "...". `` |
| Unterminated `~renderTemplate(` | `{ "mapping": { "x": "~renderTemplate(unfinished" } }` | `400`, `details` `` Selector contains unterminated `~renderTemplate(` reference at position N: "...". `` |
| Cyclic sibling mappings | `A → B → A` | `400`, `details` `Cyclic sibling mapping detected: __top__ → A → B → A. Remove the cycle or restructure the mappings.` |
| Missing sibling mapping | `~map(com.example.x)` with no entry | `400`, `details` `` Mapping references `~map(com.example.x)` but `siblingMappings` does not include that name. Add it to `siblingMappings`. `` |
| Any `~renderTemplate(...)` reference | `~renderTemplate(rcpt-se)` | `400`, `details` `` `~renderTemplate(rcpt-se)` is not supported by the dry-run endpoint in v1. Resolve the rendered string upstream and pass it inline via `input` instead; full template injection is tracked for a future v2. `` |
| Missing stub for an `api/v1/...` reference | `api/v1/now` with no stub | `400`, `details` `` Mapping references cross-fetch path `api/v1/now` but `stubs` does not include that path. Add it to `stubs` with the JSON value the resolver should return. `` |
| Unknown `outputType` | `"outputType": "totally-bogus"` | `400`, `details` `` Unknown outputType `totally-bogus`. Pass a valid COS API type name (e.g. `agent`, `trade order`, `product`). `` |

A `500` is not an answer of a dry run that works as described. Report a `500` to Heads support.

---

## Worked Examples

The examples build progressively from a smoke test to a fully-loaded request with stubs, variables, output validation, and trace.

### Example A — Smoke test

A bare-path mapping that aliases one input field to one output field.

**Request**

```json
{
  "mapping": { "name": "name" },
  "input":   { "name": "Hello" }
}
```

**Response (`200`)**

```json
{
  "@type": "mapped type dry-run response",
  "resolved": { "name": "Hello" }
}
```

### Example B — Operators and a sibling mapping

A receipt-shaped input transformed into a row-per-line export. Uses zero-based `$index` plus printf padding (`/%2503d`) for a line number, a literal currency code, and a sibling mapping for nested items.

**Request**

```json
{
  "mapping": {
    "receiptId": "identifiers/receiptID",
    "currency":  "'SEK'",
    "lines": "items~map(com.example.line-item)"
  },
  "siblingMappings": {
    "com.example.line-item": {
      "no":    "$index/+=1/%2503d",
      "name":  "name",
      "price": "price"
    }
  },
  "input": {
    "identifiers": { "receiptID": "R-0042" },
    "items": [
      { "name": "Coffee", "price": "39.00" },
      { "name": "Bun",    "price": "25.00" }
    ]
  }
}
```

**Response (`200`)**

```json
{
  "resolved": {
    "receiptId": "R-0042",
    "currency":  "SEK",
    "lines": [
      { "no": "001", "name": "Coffee", "price": "39.00" },
      { "no": "002", "name": "Bun",    "price": "25.00" }
    ]
  }
}
```

### Example C — Stubs, variables, output validation, trace

A mapping that pulls the current time from `api/v1/now`, uses a `$tenantCode` variable in the output, validates against an `agent` shape, and asks for a trace.

**Request**

```json
{
  "mapping": {
    "identifiers": {
      "com.example.agentId": "id"
    },
    "name":      "displayName",
    "tenant":    "$tenantCode",
    "createdAt": "api/v1/now"
  },
  "input": {
    "id":          "ag-0001",
    "displayName": "Spring 2026 Sync"
  },
  "stubs": {
    "api/v1/now": "2026-05-26T08:30:00Z"
  },
  "variables": {
    "tenantCode": "demo-eu"
  },
  "outputType": "agent",
  "trace": true
}
```

**Response (`200`, abbreviated)**

```jsonc
{
  "resolved": {
    "identifiers": { "com.example.agentId": "ag-0001" },
    "name":        "Spring 2026 Sync",
    "tenant":      "demo-eu",
    "createdAt":   "2026-05-26T08:30:00Z"
  },
  "validation": {
    "errors":   [],
    "warnings": []
  },
  "trace": [
    {
      "key":   "identifiers",
      "path":  "{\"com.example.agentId\":\"id\"}",
      "steps": [ { "op": "/id", "result": "ag-0001" } ]
    },
    { "key": "name",      "path": "displayName",   "steps": [ { "op": "/displayName", "result": "Spring 2026 Sync" } ] },
    { "key": "tenant",    "path": "$tenantCode",   "steps": [] },
    { "key": "createdAt", "path": "api/v1/now",    "steps": [] }
  ]
}
```

### Example D — Missing sibling reference (error case)

A `~map(...)` reference without a matching entry in `siblingMappings` is rejected before resolution begins.

**Request**

```json
{
  "mapping": { "lines": "items~map(com.example.line-item)" },
  "input":   { "items": [] }
}
```

**Response (`400`)**

```json
{
  "@type":   "bad request",
  "error":   "The request was invalid and could not be processed.",
  "details": "Mapping references `~map(com.example.line-item)` but `siblingMappings` does not include that name. Add it to `siblingMappings`."
}
```

---

## Calling It With curl

Save the request body to a file and pipe the response through `jq`:

```bash
curl -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  --data @body.json \
  https://example.app.heads.com/api/v1/mapped-types/dry-run \
  | jq .
```

For one-off calls, use a here-doc:

```bash
curl -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  https://example.app.heads.com/api/v1/mapped-types/dry-run \
  --data @- <<'JSON' | jq .
{
  "mapping": { "name": "name" },
  "input":   { "name": "Hello" }
}
JSON
```

---

<a id="see-also"></a>
## Related

- [Mapped Types](mapped-types.md) — the storage model, the selector language, and how installed mappings are looked up at run time.
- [Operators](operators.md) and [Operators Catalog](operators-catalog.md) — the full operator set.
- [Sync Webhooks](sync-webhooks.md) — how installed mapped types are referenced from `map` and applied during a real sync.
