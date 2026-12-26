# Platform Takeaways (API Usage)

Concise notes on key CommerceOS API patterns and behavior.

---

## 1) Operators and Selectors

### Path Operators

Operators in URL paths chain left-to-right as written:

- `~where(condition)` - Filter collections (AND-combine predicates)
- `~either(condition)` - Filter collections (OR-combine predicates)
- `~with(field)` - Expand non-essential fields
- `~just(fields)` - Project specific fields only
- `~map(name)` - Apply a mapped type transformation
- `~take(N)` and `~skip(N)` - Pagination
- `~orderBy(field:desc)` - Sorting
- `~distinct` and `~distinctBy(key)` - Deduplication

Order is literal, and it decides cost as well as meaning: a limiter placed after a filter stops the scan at the Nth match (placed before it, the answer changes too), and a `~skip` with nothing filtering or sorting in front of it steps over the skipped records without building them. See [Operators → Operator Application Order](operators.md#operator-application-order).

**Reach an element with an operator, not with a number.** `/{collection}/0` means "the element whose key is `0`", so on a collection addressed by key or identifiers — a trade order's `items`, for one — it is a `404` rather than the first element. A plain array of scalars such as `gtin` does take `/0`, and the two are indistinguishable in a response. `~first`, `~last`, `~take(n)` and `~skip(n)` work on both (see [gotcha 42](common-gotchas.md#42-a-positional-index-on-a-keyed-collection-is-a-404)).

### Query Parameter Order

When using query parameters instead of path operators, they are canonicalized to a fixed order regardless of how they appear in the URL:

```
format → where → orderBy → fields → skip → take → simpleJust
```

This means `?offset=10&orderby=name:asc` is equivalent to `?orderby=name:asc&offset=10` — sorting always runs before pagination.

The words of the order line (`orderBy`, `skip`, `take`) are the operators the parameters become, not parameter names. The parameter names are `format`, `orderby`, `offset` and `limit` (and `fields`, `after`), in that exact spelling; every other query entry becomes a filter. So `?skip=2&orderBy=name:asc&limit=1&fields=name` is a `400` `Invalid where key 'skip': field not found`, and `?offset=2&orderby=name&limit=1&fields=name` is a `200`.

Selector syntax supports:
- `$prior`, `$this`, `$index` for context references
- Concatenation with `+`
- Null coalescing with ` ?? ` (spaces required)
- Ternary expressions `cond ? a : b`
- Type coercion via `->string`, `->number`, `->boolean`

---

## 2) Mapped Types

Mapped types provide reusable transformations for data export:

- Stored in the `mapped-types` resource
- Applied via `~map(<name>)` operator
- Returns one result per source item when mapping collections

### Aggregation with `$prior` and `~first`

To aggregate multiple source items into a single result, use an array-body mapped type with `"~first"` as its last step:

```json
{
  "body": [
    {
      "receipts": "$prior",
      "items": "$prior/*items~flat",
      "payments": "$prior/*payments~flat"
    },
    "~first"
  ]
}
```

The `$prior` selector reads the collection the mapped element stands in. `"~first"` as the last step answers the first entry: one object where the answer would be a list. Without it the answer is a list with one entry for each element. See [Mapped Types → Array Body (Pipeline)](mapped-types.md#array-body-pipeline).

### Request Mapping (X-Request-Map)

A `PUT` with the header `X-Request-Map: <mapped type name>` has each item of its body mapped with that mapped type before it is written. The header works on `PUT` only: a `POST` or a `PATCH` that carries it answers `500` `internal error` with `details` `There is no active transaction.`, and nothing is stored. See [Mapped Types → Request Mapping](mapped-types.md#request-mapping-x-request-map).

---

## 3) Common Resource Patterns

### Agents

Agents represent people, companies, or stores:

- `identifiers` - External ID support with reverse-domain keys — exactly three dot-separated segments; anything else is [refused with `400 failed coercion`](overview.md#a-malformed-identifier-key-is-refused)
- `name` - Full name
- `nationality`, `languages`, `vatId`
- `addresses` - Nested object with `main`, `home`, `invoice`, `delivery`, `visiting`
- `contactMethods` - Phone numbers, email addresses
- `customerRelations`, `supplierRelations`, `manufacturerRelations` - Trade relationships. Established relationships only, so they reconcile with `/v1/trade-relationships`; an agent that trades under a parent has none of its own
- `timeline` - List of receipts where this agent is the buyer

### Product Nodes

Products in the catalog:

- `identifiers` - External ID support
- `name`, `gtin`, `plu`, `hidden`
- `images` - Replaced only at the member's own path (`PUT …/images`); a list in the product body adds, and `POST …/images` adds
- `assortmentOwners` - Add/remove pattern
- `labels` - Assigned labels
- `xrefs.compatibles/alternatives/upsales/accessories/spareParts/replacements` - Cross-references

---

## 4) Essential vs Non-Essential Fields

Most API responses include only "essential" fields by default:

- Use `~with(field)` or `~withAll` to expand additional fields
- Use `~just(a,b,c)` to return only specified fields
- Query params `fields=...` or `fields=all` also work

---

## 5) External Identifiers

Resources support user-defined external identifiers:

- Reverse-domain notation: `com.example.id`
- Access via `identifiers` member
- Multiple external IDs can exist on the same object
- Used for integration and cross-system references
- To add one to an existing object, use the `@value` envelope — the outer `identifiers` select the object, the ones inside `@value` are written onto it (see [Resource Patterns → The `@value` Write Envelope](resource-patterns.md#the-value-write-envelope))

---

## 6) Identity and Access

- A **user** is an account, not a person — it holds credentials and points at an `agent` that carries the name. Users have no `name` member (see [Users](users.md))
- **API access is decided by the scopes on the credential making the request** — the `scopes` array on an API key, or an OAuth2 client's granted scopes. User roles and permissions govern the CommerceOS applications, not the API (see [Roles → What roles do not control](user-roles.md#what-roles-do-not-control))
- **Provisioning takes `admin`, and more than `admin`.** There is no `users:write`; `users:read` is read-only. A user's `agent` and the `node` of a key, a client or an assignment are stored only when the key also reads agents, and the person is created under `supply-chains:write` (see [Users → Scopes](users.md#scopes)). A collection that only `admin` and `admin:read` reach is among no OpenAPI document's paths: API keys, OAuth2 clients, PIN credentials, roles, role assignments and permissions among them. `/v1/users` and the four credential collections a `users:read` key reads (`/v1/local-credentials`, `/v1/retail-credentials`, `/v1/entraid-credentials`, `/v1/oidc-generic-credentials`) are in the document, because `users:read` reads them, and their entries name `admin` beside it
- **Credential secrets are write-only.** Reads return `"********"`; that placeholder written back changes nothing, so it keeps a secret that is set and never sets one (see [gotcha 33](common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing))
- `DELETE` on a **user** deactivates; `DELETE` on a **credential** purges. Both answer `deletedCount: 1` — the count does not say that a record is gone (see [What a `DELETE` reports](overview.md#what-a-delete-reports))
- **A scope problem on a collection answers `200` or `404`.** A scope the token lacks makes its resources absent rather than refused, so a read or a write against one is a `404`. Every resource family exists twice, read-only under `<area>:read` and writable under `<area>:write`, at the same path, and a write that lands on the read-only twin is a `200` that persists nothing. Confirm a write by reading it back, never by its status (see [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)). A `403` carries `"@type": "forbidden"` and `authorizedScopes`. It comes from the configuration store under `/v1/context`, config panels, key-value stores, EPI configurations and the personal data export ([Refusals](working-with/configuration-store.md#refusals)). Everywhere else a missing scope is a `404`, and on a `DELETE` a `200` that removes nothing.
- **Writes through the API are not audit-logged.** The back office's activity history records changes made on a page; a write through the API, a sync webhook or the till leaves no history event. Keep your own log of what you wrote (see [gotcha 100](common-gotchas.md#100-writes-through-the-api-leave-no-activity-history))
- **`GET /v1/scopes` is the one request that answers "what can this key do".** It lists the credential's fine-grained scopes with the legacy `read:api`/`write:api` groups already expanded. No status code distinguishes a read-only resource from its writable twin, so probing endpoints cannot answer it (see [Checking what a key can do](overview.md#checking-what-a-key-can-do-v1scopes))
- **Registering a dynamic property is a write, so it needs the collection's `:write` scope** — and the registry for `receipts` is behind `receipts:write` rather than `retail:write`, and for `picking-orders` behind `logistics:write` rather than `shipment-records:write`. A refusal is a `200` that registers nothing (see [Dynamic Properties](resource-patterns.md#dynamic-properties))
