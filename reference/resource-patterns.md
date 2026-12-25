# CommerceOS API Resource Patterns

This document highlights repeatable resource patterns observed in the CommerceOS API.

---

## Table of Contents

1. [Agents Overview](#agents-overview)
2. [Finders](#finders)
3. [Agent Members](#agent-members)
4. [Array Write Operations](#array-write-operations)
5. [The `@value` Write Envelope](#the-value-write-envelope)
6. [Write Envelopes: `@if`, `@resolveValue` and `@value`](#write-envelopes-if-resolvevalue-and-value)
7. [Dynamic Properties](#dynamic-properties)
8. [Product Node Hierarchy](#product-node-hierarchy)
9. [Product Node Members](#product-node-members)
10. [Products and Categories](#products-and-categories)
11. [Assortment Contexts](#assortment-contexts)
12. [Deep Indexing Patterns](#deep-indexing-patterns)
13. [Structured Slot Patterns](#structured-slot-patterns)
14. [Trade Orders](#trade-orders)
15. [Trade Relationships](#trade-relationships)
16. [Validity Windows](#validity-windows)
17. [Periods, Seasons and Campaigns](#periods-seasons-and-campaigns)
18. [Trade Rules](#trade-rules)
19. [Prices and Currencies](#prices-and-currencies)
20. [Stock Management](#stock-management)
21. [Receipts](#receipts)
22. [Shipments](#shipments)
23. [Payments and POS](#payments-and-pos)
24. [Users and Credentials](#users-and-credentials)

---

## Agents Overview

Agents represent entities that can participate in commerce: individuals (people), businesses (companies), and retail locations (stores).

**Concept focus:** This section covers how agents behave (fields, relationships, expansion, and write semantics). Use your tenant's `/api-docs` for the canonical endpoint list.

### Agent Name Fields

Agents expose name-related fields differently depending on their type:

| Agent Type | Essential Name Field | Requires `~with` |
|------------|---------------------|------------------|
| `person` | `fullName` | `name` |
| `company` | `name` | - |
| `store` | `name` | - |

**Person essentials:** `identifiers`, `fullName`, `givenName`, `familyName`, `personalNumber`
**Company/Store essentials:** `identifiers`, `name`

For **Person** entities, `fullName` is derived from `givenName` and `familyName` and is returned by default. The `name` field requires `~with(name)`:

```bash
# fullName is returned by default for people
GET /people~orderBy(fullName)~take(10)

# If you need the `name` alias, use ~with
GET /people~with(name)~orderBy(name)~take(10)
```

For **Company** and **Store** entities, `name` is returned by default:

```bash
# name is returned by default for companies/stores
GET /companies~orderBy(name)~take(10)
GET /stores~orderBy(name)~take(10)
```

**Key behaviors:**
- `fullName` is essential only for `person` type
- `name` is essential for `company` and `store` types
- For people, `name` is computed from `fullName` and requires `~with(name)` to include
- Writing `name` on a person writes `fullName`
- Use `givenName` and `familyName` for reliable filtering on people

### Agent Finder

The agent finder (`/agents/@find`) uses heuristic lookup:

```bash
# Find by email
PUT /agents/@find/results
{"email": "john@example.com"}

# Find by phone
PUT /agents/@find/results
{"phone": "+46701234567"}

# Navigate to first result's name
PUT /agents/@find/results/0/name
{"email": "john@example.com"}
```

```bash
# Find by national ID
PUT /agents/@find/results
{"nationalId": "198506151239"}
```

`nationalId` finds a person by its `personalNumber` and a company by its `organizationNumber`. The whole text is compared as it is stored: a person whose `personalNumber` reads `198506151239` is not found by `19850615-1239`.

`givenName` and `familyName` use metaphone (phonetic) matching, and they only narrow what `email`, `phone` or `nationalId` found: `{"email": "john@example.com", "givenName": "Jon"}` finds John Doe, `{"email": "john@example.com", "givenName": "Mary"}` finds nobody, and `{"givenName": "John"}` alone finds nobody. `name` narrows a company by the sound of the name it stores; a person is not found with it: `{"email": "john@example.com", "name": "John Doe"}` answers an empty `results`. The finder answers under `supply-chains:write`. The rules every finder follows are in [Finders](#finders).

---

## Finders

A finder is a method on a collection: `PUT /v1/<collection>/@find` with a filter object as the body. `POST` answers as `PUT` does. Nine collections have one: `agents`, `trade-orders`, `trade-relationships`, `payment-orders`, `shipment-orders`, `deliveries`, `receipts`, `authn-attempts` and `audit-log-entries`. The last two are in [Sign-In Attempts and the Audit Log](sign-in-and-audit.md); `authn-lockouts` beside them has none, and `PUT /v1/authn-lockouts/@find` answers `404`. The OpenAPI document lists `find` on seven more collections, each of which narrows another: `people`, `companies`, `stores`, `systems`, `customer-groups`, `customers` and `suppliers`. A call there finds nothing: `PUT` or `POST` with `{}` or with a filter answers `200` `null`. Call the finder of `agents` or of `trade-relationships`.

### Each finder's scope, tag and members

| Finder | Answers under | `modifiedTag` sent back | Members |
|--------|---------------|-------------------------|---------|
| `agents` | `supply-chains:write`. No read scope reaches it: under `supply-chains:read`, `customers:read`, `suppliers:read`, `org:read` or `users:read` alone the finder is a `404`, as `/v1/agents` is | The member in the answer is the time of the call. Beside another member it is ignored. Sent alone (`{"modifiedTag": "<time>"}`) it answers no agent | `search`, `email`, `phone`, `nationalId`, `givenName`, `familyName`, `name` |
| `trade-orders` | `orders.sales:read` | The orders modified after it: `results` is empty when there are none. A new order comes back, and so does an order that got a line or was approved; a write of `customersReference` alone does not bring it back | `supplier`, `customer`, `seller`, `buyer`, `keywords`, `payment`, `shipment` |
| `trade-relationships` | `supply-chains:write`. Under `supply-chains:read` alone the collection reads and the finder answers `200` `null` | The relationships made or modified after it. A write of `creditAllowed` brings the relationship back; a write of `customersNotes` alone does not | `supplierAgent`, `customerAgent` |
| `deliveries` | `deliveries:read` | The deliveries modified after it. `registerArrival` and a counted line bring the delivery back; a write of `sendersId` alone does not | `sender`, `receiver`, `order` |
| `payment-orders` | `orders.payments:read` | The payment orders whose payment was made after it. A payment order posted to the collection with no payment has no `timestamp`: `{}` answers it, a call with a tag does not | none: `payer`, `payee` and `method` are refused |
| `shipment-orders` | `logistics:read` | The shipment orders modified after it: sent back at once it answers no results, and an earlier time answers the shipment order again. A shipment order that CommerceOS makes when a store transfer is received has a modify time and is answered with a `modifiedTag`. A shipment order posted to the collection has none: `{}` answers it, a call with a tag does not | none: `sender`, `receiver` and `carrier` are refused |
| `receipts` | `retail:read` | It has none. `timestampFrom` answers the receipts whose `timestamp` is later | `timestampFrom`, `seller`, `prefix`, `ordinal`, and some other members of the receipt ([below](#the-receipt-finders-other-filters)) |
| `authn-attempts` | `admin:read` | It has none. `timestampFrom` answers the attempts made at that time or later, `timestampTo` those made before it | `participant`, `principal`, `source`, `successful`, `timestampFrom`, `timestampTo` |
| `audit-log-entries` | `admin:read` | It has none. `timestampFrom` and `timestampTo` bound the period | `participant`, `subject`, `timestampFrom`, `timestampTo` |

- **The write scope of each collection reaches its finder too**: `orders.sales:write`, `deliveries:write`, `orders.payments:write`, `logistics:write`, `retail:write` and `receipts:write`, and `admin` for the last two. Under a scope of another area (`stock:read`, `products:read`) each of the nine is a `404`.
- **Under the read scope alone a result lacks the members that point into another area.** A trade order is answered without `supplier`, `customer`, `currency` and the `product` of its lines; a delivery without `sender`, `receiver`, `currency` and the `product` of its lines; a payment order without `payer`, `payee`, `method` and `currency`; a receipt without `seller`, `buyer` and the `product` of its lines; a sign-in attempt without `provider`. Add the scope of the other area to read them ([Credentials → What Each Read Twin Opens](credentials.md#what-each-read-twin-opens)).
- **A filter by an agent needs a scope that reaches agents**: `customers:read`, `suppliers:read` or `supply-chains:read` beside the finder's own. Without one the receipt finder answers `400` `The filter 'seller' cannot be used: the caller's scopes reach no agents.`, and the trade order finder and the delivery finder answer `200` with no results. The delivery finder's `order` needs `orders.sales:read` in the same way: without it the answer is `200` with no results.
- **`modifiedTag` is a date-time written as a text**, the one the last answer held. An object (`{"modifiedTag": {"tag": "…"}}`) answers `400 failed coercion` with `path` `find/modifiedTag`.

### The filter

| Body | Answer |
|------|--------|
| `{}` or `null` | Everything |
| A filter whose named members are all `null`: `{"email": null}`, `{"customer": null}`, `{"sender": null, "receiver": null}` | Nothing |
| A `null` beside a member that has a value: `{"sender": {…}, "receiver": null}` | The `null` is left out: filtered by the sender |
| A lone `{"modifiedTag": null}` (on receipts `{"timestampFrom": null}`) | Everything: it means "from the start" |
| `{"modifiedTag": null, "email": null}` | Nothing |
| A member the finder does not have: `{"keywords": "x"}` on `agents`, `{"search": "x"}` on `trade-orders`, `{"modifiedTag": "…"}` on `receipts` or `authn-attempts` | The member is left out: the answer is that of `{}` |
| No body | `400` |

Leave a member out when it has no value. Sent as `null`, alone or beside other nulls, it makes the finder answer nothing.

```bash
PUT /v1/agents/@find/results~just(name)
{"email": "ada.finder@example.com"}
# 200 [{"@type":"person","name":"Ada Finder"}]

PUT /v1/agents/@find/results~just(name)
{"email": null}
# 200 []
```

A call without a body answers `400`:

```json
{
  "@type": "no request body",
  "error": "PUT requests require a request body."
}
```

A reference written as a text (`{"sender": "text"}`) answers `400 failed coercion`, with `path` `find/sender`, `targetType` `agent` and the message `The input value was not a valid agent`.

### The whole answer

`PUT /v1/agents/@find` answers an object, `PUT /v1/agents/@find/results` the list alone:

```json
{
  "@type": "agent finder results",
  "modifiedTag": "2026-12-22T01:12:19.433Z",
  "results": [
    {
      "@type": "person",
      "identifiers": { "@type": "common identifiers", "key": "590d2bc17889620eb3b50ab40038d20f", "com.example.personId": "P-1" },
      "fullName": "Ada Finder",
      "givenName": "Ada",
      "familyName": "Finder"
    }
  ]
}
```

- On the trade order, trade relationship, delivery, payment order and shipment order finders, `modifiedTag` is the value to send as `modifiedTag` in the next call, which then answers what was modified after it. Which writes bring an object back is in [the table above](#each-finders-scope-tag-and-members); for a trade order see also [Operators → Mode parameter](operators.md#mode-parameter). On the agent finder the member is the time of the call: beside another member it filters nothing, and sent alone it answers no agent, so it is not a tag to pull agents by. The receipt, sign-in attempt and audit log entry finders have no `modifiedTag`: their answer is `@type` and `results`, and `timestampFrom` does that work.
- A trade order, trade relationship, payment order, shipment order or delivery finder that answers nothing leaves `modifiedTag` out (`{"@type":"delivery finder results","results":[]}`): keep the tag you have. So does an answer whose results have no modify time, such as shipment orders posted to the collection. The agent finder keeps the member.
- A path after the method reads into the answer: `/@find/results`, `/@find/results/0/name`, `/@find/results~take(5)`. A filter there is judged by the type of the results: `PUT /v1/agents/@find/results~where(givenName=Ada)` filters, and a key no type declares is [refused](operators-catalog.md#wherepredicates).
- A projection on the whole answer reaches into `results`: `PUT /v1/agents/@find~with(results~just(identifiers))` answers each result as `@type` and `identifiers`, `@find~with(results~with(addresses))` adds `addresses` to each result, `@find~just(results)` drops `modifiedTag`, and `@find~typeless` drops every `@type`.

### A list of bodies

With an array as the body and a path after `@find`, the finder is called once for each body and the path is read on each answer. The answer is a list in the order of the bodies:

```bash
PUT /v1/receipts/@find/results~just(identifiers)~typeless
[{"seller": {"identifiers": {"com.example.storeId": "ST-A"}}},
 {"seller": {"identifiers": {"com.example.storeId": "ST-B"}}}]
```

`200`:

```json
[
  [ { "identifiers": { "key": "94142c1920905d057b507820bab21db6", "receiptID": "EXA00000000001" } },
    { "identifiers": { "key": "94e23c159f8fd30daa3a1e081e7e7a7d", "receiptID": "EXA00000000002" } } ],
  [ { "identifiers": { "key": "8390bbd9db4f187712722eb6e005d927", "receiptID": "EXB00000000001" } } ]
]
```

Without a path, `PUT /v1/agents/@find` with an array answers the list of whole answers.

### Each finder's members

| Finder | Member | Type | What it is |
|--------|--------|------|------------|
| `agents` | `search` | text | A text to search the agents for. It finds an agent by its name, its email address, its phone number or the value of an identifier. Examples in [Methods and Actions → Calling a Method](methods-and-actions.md#calling-a-method) |
| | `email` | text | The email address of the agent to search for |
| | `phone` | text | The phone number of the agent to search for |
| | `nationalId` | text | The national identification number of the agent to search for: the `personalNumber` of a person, the `organizationNumber` of a company. It is compared as the whole text, as stored |
| | `givenName`, `familyName` | text | A name, matched by sound. It narrows what `email`, `phone` or `nationalId` found; alone it finds nobody |
| | `name` | text | A name, matched by sound against the name a company stores. It narrows what `email`, `phone` or `nationalId` found; alone it finds nobody, and a person is not found with it |
| | `modifiedTag` | modified tag | Beside another member it filters nothing; alone it answers no agent |
| `trade-orders` | `supplier`, `customer`, `seller`, `buyer` | agent | The agent in that role on the order |
| | `keywords` | text | Words to search the orders for. It finds an order by the value of an identifier of the order, by the name of an agent on it (supplier, customer, buyer) and by the name of a product on its lines. It does not find by `customersReference`, by an identifier of a line or by an identifier of a product |
| | `payment` | payment order | The payment associated with the trade order. An order paid with `createPayment` was not found by its payment order: the answer was `200` with no results |
| | `shipment` | shipment order | The shipment associated with the trade order. A shipment order made when a store transfer is received names no order, and one posted to the collection is on no order: the filter answers no results |
| | `modifiedTag` | modified tag | A tag indicating the last modification to search for |
| `trade-relationships` | `customerAgent` | agent | The agent representing the customer in the relationship |
| | `supplierAgent` | agent | The agent representing the supplier in the relationship |
| | `modifiedTag` | modified tag | The tag used to filter the search results |
| `deliveries` | `sender` | agent | The party delivering the goods |
| | `receiver` | agent | The party receiving the goods |
| | `order` | trade order | A trade order the deliveries deliver against |
| | `modifiedTag` | modified tag | A tag indicating the last modification to search for |
| `payment-orders` | `modifiedTag` | modified tag | A tag indicating the last modification to search for |
| `shipment-orders` | `modifiedTag` | modified tag | A tag indicating the last modification to search for |
| `receipts` | `timestampFrom` | date-time | The receipts whose `timestamp` is later than this. A receipt at exactly this time is not answered |
| | `seller` | agent | The agent that sold the goods or services |
| | `prefix` | text | The receipt's own `prefix` |
| | `ordinal` | number | The receipt's own `ordinal`, written as a number |

<a id="the-receipt-finders-other-filters"></a>**The receipt finder takes more than its four members.** Some other members of the receipt are filters too, where the finder knows them by that name: `{"roundingAmount": 0}` answers the receipts whose rounding is zero. Not every member of a receipt is known: `totalAmount`, `timestamp` and `receiptID` are passed over, as a name no receipt has is, and the call answers every receipt. Two refusals are its own, both `400` `bad request`: `The filter '<name>' cannot be used with this value.` for a value of the wrong kind (`{"ordinal": "1"}`, `{"roundingAmount": "0"}`) and for a member that points at something else (`buyer`, `currency`), and `The filter 'seller' must be one agent.` for `{"seller": []}`. Count the answer of a filter before building on it.

Two finders refuse members their type declares. A payment order finder with `payer`, `payee` or `method` answers `400` `Querying by payer, payee or method not implemented.`, and a shipment order finder with `sender`, `receiver` or `carrier` answers `400` `Querying by sender, receiver or carrier not implemented.`

The members of the sign-in attempt finder and of the audit log entry finder are on their page. Each finder is on its resource's page: [Customers → Agent Finder](working-with/customers.md#agent-finder), [Purchasing → Finding Purchase Orders](working-with/purchasing.md#finding-purchase-orders), [Purchasing → Querying Deliveries](working-with/purchasing.md#querying-deliveries), [Stock → Shipment Finder](working-with/stock.md#shipment-finder-incremental-sync), [Sign-In Attempts and the Audit Log](sign-in-and-audit.md#finding-attempts). The receipt finder has rules of its own: see [Receipts → Receipt Finder](receipts.md#receipt-finder).

---

## Agent Members

Agents (person, company, store) share common members:

| Member | Description | Write Semantics |
|--------|-------------|-----------------|
| `identifiers` | External IDs + key | Via common identifiers |
| `name` | The agent's name; on a person the same value as `fullName` | Direct set |
| `nationality` | Agent nationality | Direct set |
| `languages` | Spoken languages | Direct set |
| `vatId` | VAT identification number | Direct set |
| `addresses` | Object with `main`, `home`, `invoice`, `delivery`, `visiting` | Each address settable |
| `contactMethods` | Object with `landlinePhone`, `mobilePhone`, `workPhone`, `email` | Each method settable |
| `confirmationAttempts` | Confirmation attempts for agent | Read-only |
| `customerGroups` | Groups **owned** by agent (not membership — see [Customer Groups](working-with/customers.md#customer-groups)) | Add/remove |
| `customerRelations` | Trade relationships where agent is supplier | Read-only |
| `supplierRelations` | Trade relationships where agent is customer | Read-only |
| `manufacturerRelations` | Manufacturer relationships | Read-only |
| `labels` | Assigned labels | Add/remove |
| `timeline` | Receipts for buyer | Read-only |
| `stockRoots` | Stock places attached to agent | Add/remove |
| `assortmentOwner` | The agent whose assortment this store or company uses. `null` means its own. Resolved through the organization when not set; see [How a Store Finds Its Assortment](working-with/assortments.md#how-a-store-finds-its-assortment) | Writable |
| `assortmentRoots` | Every product node with its own entry in the agent's assortment, not only top-level nodes | Read it; do not write it. Writes do not reach the till; see [Do not write `assortmentRoots`](working-with/assortments.md#do-not-write-assortmentroots) |
| `assortment` | All product nodes in the assortment, assigned and covered | Read-only. Writes answer `500` |
| `preferredCurrency` | Preferred currency | Set by currency key |

Notes:
- `timeline` fetches receipts where agent is the buyer.
- `assortmentOwner` is stored on the agent. `null` means "this agent itself", not "inherit", and there is no way to clear it on an agent. Assign products from the product side (`assortmentOwners`, `assortmentContexts`); see [Working with Assortments](working-with/assortments.md).

### Clearing Add/Remove Collections

To remove all items from an add/remove collection (e.g., `stockRoots`, `labels`), use `PUT` with an empty array:

```bash
# Clear all stock roots from a store
PUT /v1/stores/{key}/stockRoots
[]

# Or using PATCH replace
PATCH /v1/stores/{key}/stockRoots
{"replace": []}
```

Both methods remove all existing items. Individual items can still be removed with `DELETE /v1/{collection}/{key}/{member}/{itemKey}`.

To detach a specific subset without touching the rest, use the `remove` operation — see [Array Write Operations](#array-write-operations).

---

## Array Write Operations

Every writable array member — labels on any entity, `members` on a customer group, `prices` on a product, `stockRoots` on an agent, `categories` on a product, `applicableOnlyTo` on a label, the trade-rule relation collections, and so on — supports three write operations via `PATCH`:

| Operation | Effect on the array | Elements not listed |
|-----------|---------------------|---------------------|
| `add` | Appends the listed elements | Left in place |
| `replace` | Makes the array exactly the supplied set | Dropped |
| `remove` | Detaches exactly the listed elements | Left in place |

Read-only arrays stay read-only — these operations are only available where the array itself is writable.

**These are members of an entity.** The same three operations are published on root collections such as `/v1/products` and `/v1/stores`, and only `add` is available there — see [On a Root Collection](#on-a-root-collection).

### Two Ways to Invoke

**Envelope** — `PATCH` the array itself with the operation as the body key:

```bash
PATCH /v1/trade-orders/{key}/labels
{"remove": [{"identifiers": {"com.example.labelId": "sync-pending"}}]}
```

A single object is accepted where an array is expected:

```bash
PATCH /v1/trade-orders/{key}/labels
{"remove": {"identifiers": {"com.example.labelId": "sync-pending"}}}
```

That shorthand is a member-array one. In the envelope form on a root collection it is a `400` — see [On a Root Collection](#on-a-root-collection).

**Explicit sub-path** — `PATCH` the operation as a path segment, with the elements as the body:

```bash
PATCH /v1/trade-orders/{key}/labels/remove
[{"identifiers": {"com.example.labelId": "sync-pending"}}]
```

Both forms are equivalent. The same pair of forms works for `add` and `replace`.

### Identifying Elements

Elements are matched **by identity**, resolved the same way `replace` resolves them — so you can target by **any** namespaced identifier, not just the primary key:

```bash
# Removes the "sync-pending" label from this order
PATCH /v1/trade-orders/1a29.../labels
{"remove": {"identifiers": {"com.example.labelId": "sync-pending"}}}
```

- **Object arrays** (labels, group members, prices, categories): identify the element by its identifiers, e.g. `{"category": {"identifiers": {"com.example.catId": "PHONES"}}}` for `categories`.
- **Scalar `string[]` arrays** (e.g. a label's `applicableOnlyTo`): pass the string value itself, e.g. `{"remove": ["Product"]}`.

**A `key` has to name an object.** An element named by `identifiers.key` is looked up by that database key, and a key that no object of the collection has is refused: `400` `failed indexing`, `Found no matching 'label' using this index. Check identifiers.`, and nothing is created. That holds under `add`, for an element of a collection `PUT` or `POST`, and for a reference such as `"brand": {"identifiers": {"key": "…"}}`. For a key that may not be there, send `key?` instead: see [Database Key Lookup](#database-key-lookup).

### The Element Type Is Implied

An element does not need an `@type` — the array already fixes what it holds, so the plain identifier form above is the safe one. Sending a `@type` that is not that element type, or a subtype of it, is a `400` naming what the array holds:

```bash
# WRONG — `labels` holds a label, whatever the entity it hangs off
PATCH /v1/products/com.example.sku=WIDGET-001/labels
{"add": [{"@type": "product", "identifiers": {"com.example.labelId": "vip"}}]}
→ 400  Invalid type annotation 'product' at 'add'. Type is not assignable to 'label'
```

The same check runs on `add`, `replace` and `remove` alike, and in the sub-path form as well as the envelope one. It is measured against **the array you are writing to**, so the type a collection narrows down to is the one it takes: a `store` for `/v1/stores`, not the `agent` that `/v1/agents` holds.

A spelling that is not a bare type name is refused too, even when the name inside it is the right one: `{"@type": "label?"}` and `{"@type": "label or product"}` are both a `400` naming what to write instead, and so is a value that is not a string at all — `{"@type": ["label"]}` answers `Invalid type annotation ["label"]. A type annotation names one type, written as a string. Write 'label'.` That check is not about the array — it is the same wherever an object is written — but it is easy to hit here, because the type keys the generated spec publishes for a member carry those decorations, and because an element of an array is a natural place to wrap a value in one.

One wrong type is not refused. A *sibling* that happens to declare everything the element declares is accepted, built as the element, and whatever it declared on top of that is dropped — a `200` with no signal. See [gotcha 47](common-gotchas.md#47-a-declared-type-key-is-not-always-one-you-can-write), which is also where the exact messages are.

**Naming the exact element type is accepted, and does nothing.** `{"@type": "stock"}` on a store's `stocks`, or `{"@type": "label"}` on `labels`, is the type the array already holds, so the annotation is redundant rather than wrong. **Narrowing to a subtype works and is the one case where the annotation carries information**: where the array's element type has subtypes, the annotation picks which one to create — `{"effects": [{"@type": "percentage discount rule effect", "percentage": "5"}]}` on a discount rule creates a `percentage discount rule effect`. An element type with no subtypes, such as `stock`, can only ever be annotated with its exact name. Since every `GET` response carries `@type` on nested elements, a read-modify-write that echoes a response back sends such an annotation: the `PUT` is a `200`, and repeating it is idempotent.

### `remove` Is Idempotent

Removing an element that is not currently in the array — wrong identifier, or already removed — is a **silent no-op**: `200`, no error, nothing changed. Retries and double-sends are safe. This holds for every array type.

### Combining `add` and `remove`

`add` and `remove` may be sent in a **single** `PATCH` body and are applied together in one transaction:

```bash
PATCH /v1/trade-orders/1a29.../labels
{
  "add":    [{"identifiers": {"com.example.labelId": "vip"}}],
  "remove": [{"identifiers": {"com.example.labelId": "sync-pending"}}]
}
```

If the **same** element appears in both `add` and `remove`, it ends up **present** — `add` wins, deterministically, regardless of key order in the JSON.

On a root collection this form is refused outright, since `remove` itself is: the request is a `400` and the `add` half does not land either.

`replace` **cannot** be combined with either, since it sets the whole array. A body mixing `replace` with `add` or `remove` is rejected with **`400`** and the array is left unchanged. Send `replace` on its own, or `add`/`remove` together.

### On a Root Collection

The same three operations are published on `/v1/products`, `/v1/stores` and every other root collection, and only one of them is available there.

**`add` creates or updates, one record per element.** Each element in the list is handled on its own: one whose identifiers match an existing record updates it, one that matches nothing creates a new record.

```bash
PATCH /v1/products
{"add": [{"identifiers": {"com.example.sku": "A"}, "name": "Alpha"},
         {"identifiers": {"com.example.sku": "B"}, "name": "Bravo"},
         {"identifiers": {"com.example.sku": "C"}, "name": "Charlie"}]}

# 200 — the three are written, whichever of the three already existed
```

**At the root collection the body form answers the whole collection**, as it stands after the write, not the elements written: a `PATCH /v1/products {"add": […]}` of two products on a tenant with 167 products answers `200` with 167 products, and `PATCH /v1/people {"add": [{…}]}` with every person. On a full catalog that is a very large answer. Use the sub-path form, `PATCH /v1/products/add` with the array as the body, which answers the elements written (two for two), or a selection.

The sub-path form writes the same way (`PATCH /v1/products/add` with the array as the body, and `PUT` there too) and answers the elements written. One difference from a member array: the single-object shorthand is only accepted on the sub-path. `{"add": {…one object…}}` on a root collection is a `400 Invalid data format. A value could not be coerced to the expected target type.` — wrap it in an array.

**`replace` and `remove` are refused.** A root collection holds every instance of its type, so membership follows from the record existing rather than from a link that could be broken, and there is nothing to detach. Both are a `400` naming the collection you addressed, in the envelope form and the sub-path form alike:

```bash
PATCH /v1/products
{"remove": [{"identifiers": {"com.example.sku": "A"}}]}

# 400  Cannot remove an element from the 'products' collection. It holds every instance of its
#      type, so an element cannot be detached from it, and neither 'remove' nor 'replace' (which
#      removes whatever it omits) is available here. Use 'add' to create or update.
```

`{"replace": []}` gets the same answer — clearing a root collection would mean deleting every record in it. So does a combined body: `{"add": […], "remove": […]}` is refused as a whole and the `add` half does not land either.

**`PUT` with an empty array is not a way round it.** `PUT /v1/products []` answers `200` and writes nothing — a `PUT` of an array on a root collection is element-wise, exactly like `POST`, so an empty body is zero elements rather than an instruction to empty the collection. The [Choosing an Operation](#choosing-an-operation) row that pairs `replace: []` with `PUT []` describes a member array; on a root collection one is a `400` and the other is a silent no-op, and neither clears anything.

To remove a record, address it directly with `DELETE /v1/{collection}/{key}` — where the resource removes at all. `{"deletedCount": 0, "info": "Nothing happened"}` or an answer without a body says nothing was removed (a product, for instance, is not deletable). `{"deletedCount": 1, …}` says only that the resource took the `DELETE`, which is not always a removal: read the record. See [What a `DELETE` reports](overview.md#what-a-delete-reports) and [gotcha 105](common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

### Several roots in one body: `PATCH /v1`

`PATCH /v1` takes an object keyed by the names of root collections and writes every collection the body names, in one transaction. Each value is the body that the collection takes in a `PATCH` of its own.

```bash
PATCH /v1/@/config-panels/com.example.kiosk/configuration
{"people": [{"identifiers": {"com.example.personId": "anna"}, "givenName": "Anna", "familyName": "Lind"},
            {"identifiers": {"com.example.personId": "bo"}, "givenName": "Bo", "familyName": "Lind"}],
 "config-panels": [{"identifiers": {"name": "com.example.kiosk"}, "configuration": {"mode": "self-service"}}]}

# 200  {"storeName": "Kiosk North", "mode": "self-service", "apiKey": "********", "contact": "Bo Ek", "language": "sv-SE"}
```

- **The answer is the whole directory**, as `GET /v1` prints it, unless a return path narrows it. The request above answers the panel's values.
- **A refused value refuses the whole body.** With `"mode": "drive-in"`, a value outside the member's type, the request answers the `400` `failed coercion` of that value, and the people of the same body are not stored.
- **A key that is no root is ignored.** `{"peple": [{…}]}` answers `200` and creates nobody.

**A map of paths stores nothing here.** `PATCH /v1` with `{"api/v1/config-panels/com.example.kiosk/configuration/storeName": "Kiosk East"}` answers `200` with the directory, and `storeName` reads as before. The same holds with a leading `/` and without `api/v1/`: such a key is no root, and it is ignored as a mistyped root is. A map of paths goes to [`PUT /v1/write`](write-and-read.md), which writes the values and refuses a mistyped path by name.

Whole elements of several roots go in `PATCH /v1`. Values at paths (one member, one panel value, a method) go in `PUT /v1/write`.

### What a Write Below a Parent Creates

**A `PUT` by an identifier that nothing holds creates the element with that identifier**, in a list below a parent as in a root collection:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=W-1/labels/com.example.labelId=L5" \
  -H "Content-Type: application/json" \
  -d '{"title": "Five"}'
```

The answer is `200` with the label:

```json
{
  "@type": "label",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.labelId": "L5"},
  "title": "Five",
  "appliedToCount": 0,
  "requiredProperties": [],
  "applicableOnlyTo": ["TraitInstance"]
}
```

The label is created with the identifier of the path and put in the product's list. The same request sent again writes that label and creates no second one. A `PUT` at a member below such an address creates the element too: `PUT /v1/labels/com.example.labelId=L4/title` with `"Four"` creates the label and answers `200` `"Four"`.

A `PATCH` at such an address creates nothing. It answers `404`: see [Overview → A Write Through an Element That Is Not There](overview.md#a-write-through-an-element-that-is-not-there-answers-404).

**Below a parent that is not there, a list write creates the parent too.** No product has `com.example.sku=W-2`:

```bash
POST /v1/products/com.example.sku=W-2/labels
[{"identifiers": {"com.example.labelId": "L6"}, "title": "Six"}]
```

The answer is `200` with the label. The product exists afterwards, the label exists, and the product's `labels` holds it. A request that writes nothing creates nothing: after a read, a `DELETE`, a `remove` or a `PUT` of an empty list there is still no such product.

### An Existing Object Named in a List That Takes No New Elements

Some lists of an object hold objects that live in a collection of their own, and take no new element: an order's `sellers`, `buyers`, `shipments` and `payments`, a delivery's `items`, and other lists of this kind. An element the list holds can be written through it. An object that exists and is not in the list cannot be put there by naming it: the request is refused with `400` `failed indexing`, and nothing is written, a member written beside the refused element included.

The order `O-1` is sold by the store `north`. The store `south` exists and is no seller of the order:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=O-1" \
  -H "Content-Type: application/json" \
  -d '{"sellers": [{"identifiers": {"com.example.storeId": "south"}}]}'
```

The answer is `400`:

```json
{
  "@type": "failed indexing",
  "error": "The used identifiers name an existing 'agent' that is not in 'trade order agents', and it cannot be added there.",
  "usedIndex": {
    "com.example.storeId": "south",
    "key": "5671e98429ab5c9ed5c0b4e4f2d66cb2"
  },
  "suggestion": "Check 'usedIndex' above. It names an existing 'agent' outside 'trade order agents'. Write that 'agent' where it is, or name one that 'trade order agents' holds.",
  "indexerOwner": "trade order agents",
  "indexType": "'COS database key' or 'common identifiers'"
}
```

The refusal is the same for a plain list in a `PATCH` or `PUT` of the parent, in a `POST` of the parent's collection, for a `POST` or `PATCH` of the list itself (`…/trade-orders/{id}/sellers`) and for a `PUT` at the object's address below the list (`…/sellers/com.example.storeId=south`).

`usedIndex` holds what the request wrote to name the object, and the `key` of the object named. So for this refusal `usedIndex` holds one member more than the request sent, and the client can read the object it named without a second lookup.

An order's `items` has a refusal of its own: a line of another order, named in the order's body or at its list, answers `400` `bad request` with the details `Item does not belong to the order.`

### Elements That Name Nothing

An element whose identifiers name nothing, `{"identifiers": {"key": null}}`, is passed over. In a list of elements it answers `null` at its place:

```bash
PUT /v1/labels
[{"identifiers": {"key": null}}, {"identifiers": {"com.example.labelId": "L1"}, "title": "One"}]
```

The answer is `200` `[null, {…the label L1…}]`. The same holds for an element whose every identifier is `null` (`{"identifiers": {"com.example.labelId": null}}`, with or without `"key": null` beside it) and for an element that is `null` itself: `PUT /v1/people` with three such elements answers `200` `[null, null, null]` and creates nobody.

Two forms look alike and are read otherwise:

- A `null` key beside an identifier of your own is ignored, and the identifier decides: `{"identifiers": {"key": null, "com.example.personId": "P1"}, "givenName": "Ada"}` writes the person `P1`, and creates it where it is not there.
- An element without `identifiers`, with `"identifiers": null` or with `"identifiers": {}` is an element with no identifiers: it is created, with a new `key` on every send.

One such object `POST`ed alone answers `201` `null` and creates nothing; in an array body the answer is `200` `[null]`. Under `add` nothing is added, and a `replace` of only such elements leaves the list as it was. So does a `PUT` of the list with only such elements: `PUT /v1/products/com.example.sku=W-2/labels` with `[{"identifiers": {"key": null}}]` answers `200` `[]`, and the product keeps its labels.

A list that is `[null]` is different: where the write replaces the list, it is an empty list. `PUT /v1/products/com.example.sku=W-2/labels` with `[null]` answers `200` `[null]`, and the product has no labels afterwards. `PATCH /v1/products/com.example.sku=W-2` with `{"labels": {"replace": [null]}}` answers `200` with `"labels": []`. The labels themselves stay. The same holds for a product's `categories`.

Where the write does not replace, `[null]` changes nothing. `POST` and `PATCH` of the list (`…/com.example.sku=W-2/labels`) with `[null]` answer `200` `[null]`, and the product keeps its labels. So does `PATCH` of the product with `{"labels": [null]}`, with `{"labels": {"add": [null]}}` or with `{"labels": {"remove": [null]}}`.

### An Array Inside an Array Body

Each element of an array body is one body, and none is left out. An element that is itself an array is refused, and nothing of the body is written:

```bash
PUT /v1/labels
[{"identifiers": {"com.example.labelId": "L7"}, "title": "Seven"},
 [{"identifiers": {"com.example.labelId": "L8"}, "title": "Eight"}]]
```

The answer is `400` `failed coercion` with one entry: `"path": ":1"`, `"targetType": "label"`, `"inputType": "array"`, `"message": "The input value was not a valid label"`. The label `L7` is not written either.

### Choosing an Operation

| Goal | Use |
|------|-----|
| Attach one or more elements, keep the rest | `add` |
| Detach one or more elements, keep the rest | `remove` |
| Make the array exactly this set | `replace` |
| Clear the array entirely | `replace` with `[]` (or `PUT []`) |
| Detach a single element you already have the key for | `DELETE /v1/{collection}/{key}/{member}/{itemKey}` |

`DELETE` removes a single element; `remove` is the bulk/declarative form and the one that matches by arbitrary identifier. A `DELETE` reports what it removed — `{"deletedCount": 1, ...}` when the element was detached, `0` (or no body at all) when the key matched nothing, when the element was already detached by an earlier call, or when the token's scopes do not reach the member. `remove` reports nothing of the kind: it is idempotent and answers `200` whether or not the element was there. See [What a `DELETE` reports](overview.md#what-a-delete-reports).

---

## The `@value` Write Envelope

Every write payload does two things at once: it says *which* object to write to, and *what* to write. In the ordinary flat form the two are mixed together in one object — `identifiers` selects (or creates) the element, and the sibling members are what gets applied:

```bash
PUT /v1/labels
[{"identifiers": {"com.example.labelId": "vip"}, "title": "VIP customer"}]
```

The `@value` envelope pulls them apart. The outer object identifies the element; whatever sits under `@value` is what gets applied to it:

```bash
PUT /v1/labels
[{"identifiers": {"com.example.labelId": "vip"}, "@value": {"title": "VIP customer"}}]
```

Those two requests do exactly the same thing. With no overlap between the identifying members and the written ones, the envelope is just a longer way to write the same payload — pick whichever suits the client generating it. What the envelope makes possible is the case the flat form cannot express: **writing the very members that would otherwise be used for identification**, above all `identifiers` itself.

The envelope works on elements of a top-level collection `PUT`/`POST` and in the body of a direct `PATCH` on a single entity, on create and on update alike. It also works on the body of a method call and on each of the call's parameters: see [Methods and Actions → Write Envelopes on a Call](methods-and-actions.md#write-envelopes-on-a-call).

### The outer object wins

The two halves are merged before the write, with the outer object taking precedence. If the same member appears both as an outer sibling and inside `@value`, **the outer one is applied** and the enveloped one is discarded:

```bash
PUT /v1/labels
[{"identifiers": {"com.example.labelId": "vip"}, "title": "Outer", "@value": {"title": "Inner"}}]

# The label's title is "Outer".
```

This catches people out — the envelope looks like the more specific of the two, so the intuition runs the other way. Don't write the same member in both places; see [Common Gotchas → An Outer Member Beats the Same Member Inside `@value`](common-gotchas.md#30-an-outer-member-beats-the-same-member-inside-value).

### Rewriting identifiers

This is what the envelope exists for. With `identifiers` beside `@value`, the `identifiers` inside `@value` are **written**, not matched on — so a single request can say "find the object carrying this identifier, and give it that one":

```bash
PUT /v1/labels
[{
  "identifiers": {"com.example.labelId": "PROMO-Q1"},
  "@value": {"identifiers": {"com.example.campaignId": "CMP-2026-014"}}
}]
```

The label already known as `com.example.labelId=PROMO-Q1` is now **also** reachable as `com.example.campaignId=CMP-2026-014`. Both work; the object is the same one, with the same `identifiers.key`.

Three things to be clear about:

- **It adds, it does not replace.** The outer identifier stays on the object. Nothing in this form removes an identifier.
- **Nothing else is touched.** Members not mentioned anywhere in the payload keep their stored values, exactly as with any other partial write.
- **A value another object carries is not refused.** The write answers `200`, both objects carry the value, and it then names neither: see [gotcha 49](common-gotchas.md#49-identifiers-that-name-two-different-objects-are-refused). Read by the value before you write it.

The typical use is an integration adopting a second external ID — a new PIM namespace, a migration from a legacy key — that needs to stamp it onto objects it can currently only find by the old one, without a read-then-write round trip per object and without risking a collision with the other members.

### Identifiers inside `@value` only

An element with no `identifiers` beside `@value` is matched on the `identifiers` inside `@value`. With a label `L1` stored:

```bash
PATCH /v1/people/com.example.personId=P-1
{"labels": [{"@value": {"identifiers": {"com.example.labelId": "L1"}}}]}
  → 200   the person's labels hold the stored label L1

GET /v1/labels~where(identifiers/com.example.labelId=L1)~count
  → 200 1
```

`"@type": "label"` or `"@if": "true"` beside `@value` changes nothing of that, and the element is matched the same way under `add`: `{"labels": {"add": [{"@value": {"identifiers": {…}}}]}}`.

In the list of a root collection the stored object is changed, and no second one is made:

```bash
PUT /v1/labels
[{"@value": {"identifiers": {"com.example.labelId": "L1"}, "title": "Renamed"}}]
  → 200 [{"@type":"label","identifiers":{"key":"5d2e…","com.example.labelId":"L1"},"title":"Renamed",…}]

GET /v1/labels~where(identifiers/com.example.labelId=L1)~count
  → 200 1
```

A `PATCH` of the same list answers the same. When no label has the identifier, the element makes one, and the same body sent again changes that one. A `POST` of the one object, `POST /v1/labels {"@value": {"identifiers": {"com.example.labelId": "L1"}, "title": "Posted"}}`, answers `409` `This resource, or a resource with these identifiers, already exists.` and leaves the label as it was.

With `identifiers` beside `@value` the rules above stand: the outer ones name the element, the inner ones are written, and an outer member wins over the same member inside `@value`.

A directive key directly inside the `identifiers` of `@value` is refused as it is without the envelope: `{"@value": {"identifiers": {"@if": "true", "com.example.labelId": "L1"}, "title": "x"}}` answers `400` `'@if' is not allowed inside the identifying member 'identifiers': identification must be unconditional.` Write each identifier as a plain value. An envelope as the value of one identifier, `{"identifiers": {"com.example.labelId": {"@if": "true", "@value": "L1"}}}`, is not a form to send, with or without `@value` around it: the element is not matched on that identifier.

### Setting an element to `null`

An envelope of `null` removes the identified element:

```bash
PUT /v1/labels
[{"identifiers": {"com.example.labelId": "obsolete"}, "@value": null}]
```

The answer is `200` with the label emptied, a `key` and no title and no identifier of your own:

```json
[{"@type": "label", "identifiers": {"@type": "common identifiers", "key": "7c1d04e9a2b65f3880d1e6c4b9a7f520"}, "appliedToCount": 0, "requiredProperties": [], "applicableOnlyTo": []}]
```

The label is gone: `GET /v1/labels/com.example.labelId=obsolete` answers `200` `null`, so does a `GET` at the `key` of the answer, `GET /v1/labels~count` is one lower, and a product that carried the label has it no more. A `PUT` of `null` at the label's address (`PUT /v1/labels/com.example.labelId=obsolete` with `null`) does the same and answers the one emptied label. `DELETE /v1/labels/com.example.labelId=obsolete` removes it too, and answers `{"deletedCount": 1, "info": "Deleted 1 items"}`.

The three differ when no label has the identifier. The envelope and the `PUT` of `null` answer `200` with an emptied label again, under a `key` that names nothing; the `DELETE` answers `200` with no body. To learn whether something was removed, use `DELETE` and read `deletedCount`.

At a member's address `null` clears the member: `PUT /v1/labels/com.example.labelId=L2/title` with `null` answers `200` `null`, and the label reads without a title.

### On a direct `PATCH`

The same body shape is accepted when patching a single entity, where the URL already identifies the target:

```bash
PATCH /v1/labels/com.example.labelId=vip
{"@value": {"title": "VIP customer"}}
```

Here the envelope buys nothing on its own — it is equivalent to sending `{"title": "VIP customer"}`. It is worth knowing about because it means one payload shape travels unchanged between a bulk collection write and a single-entity patch, which is convenient for a client, a mapped type, or a sync webhook that emits the same body either way.

---

## Write Envelopes: `@if`, `@resolveValue` and `@value`

The `@value` envelope above is one member of a small family. A **write envelope** is a JSON object placed where a value is expected in a `POST`/`PUT`/`PATCH` body, carrying one or more *directive keys* — keys starting with `@`, other than the `@type` and `@self` annotations. It works on a member at any depth, on a collection element (the `{"identifiers": …, …}` object of a bulk body), and on the body of a direct member `PATCH`. Three more places read one:

- **The body of a method call, and each parameter of the call.** A finder, a method of an element and an action read their body as an envelope: under a false `@if` the method is not called. See [Methods and Actions → Write Envelopes on a Call](methods-and-actions.md#write-envelopes-on-a-call).
- **The body of an object the request creates.** A member of a new order or a new stock adjustment can stand under a directive, and the object is made from the values the directives give. A line under a false `@if` is left out before the object is made. What the resource requires of a new object it requires under a directive too: a stock adjustment whose only line stands under a false condition answers `400` `Items are required`, as `"items": []` does, and one whose `timestamp` stands under a false condition answers `400` `Timestamp is required`.
- **An element under `add`** on an object that exists: see [Worth stating](#worth-stating).

Three directives, evaluated in this order:

| Key | Argument | Meaning |
|---|---|---|
| `@if` | selector string | write only when the selector is truthy; otherwise the write is *skipped* |
| `@resolveValue` | selector string | write the selector's value (replaces `@value`) |
| `@value` | any JSON | the value to write |

### Selectors

Selectors are written in the same language as [mapped types](mapped-types.md). What a write envelope needs from it:

| Written | Means |
|---|---|
| `$this` | the target's current value — `null` when it does not exist yet or was never set |
| `$value` | the incoming `@value`; unbound when there is no `@value`, so `$value ?? 'x'` works |
| `$prior` | the parent, so `$prior/familyName` reads a sibling |
| `$root` | the position of the directive itself, not the top of the API: on a member, `$root/$prior/familyName` reads the object's family name |
| `api/v1/…` | a path from the top of the API: `api/v1/now`, `api/v1/people/com.example.personId=P-1/familyName` |
| `title` | a relative path, navigating from the current value |
| `'…'` | a string literal |
| `? :` | the conditional |
| `??` | null-coalesce |
| `!` | leading, negates |
| `+` | concatenates |
| `~op` | applies an operator — `$this~count`, `$value~toUpper` |

**`@this` is not a keyword.** A leading `@` makes a string literal, so `@this` is the text `this` and is always truthy. Write `$this`.

**On a new object `$this` is `null`**, also for a member that the creation gives a value. `"name": {"@if": "!$this", "@value": "First"}` names a new brand `First`, and the same member sent later with `Second` leaves `First`. `{"@resolveValue": "$this ?? 'Fallback'"}` writes `Fallback` on a new object.

**A `$prior` chain walked past the top answers nothing.** It is no error in itself, but in a directive it does not resolve: `@if` reads it as false, and `@resolveValue` answers the `400` under [Refusals](#refusals) unless the selector has a fallback, as in `$prior/$prior/$prior/$prior/$prior/title ?? 'Fallback'`.

**In the parameters of a method call** the heads read differently: `$this` is `null`, `$value` is the incoming value, `$prior` is the method, and `$prior/$prior` is what the method stands on. See [Methods and Actions → Write Envelopes on a Call](methods-and-actions.md#write-envelopes-on-a-call).

**Truthiness.** `null`, an unresolvable selector, `false`, `0` and `""` are falsy. *Everything else is truthy, including `[]` and `{}`* — test an array for emptiness with `!$this~count`. A stored **decimal zero is truthy**: on a decimal member (a price, a balance) holding `0`, `{"@if": "!$this", "@value": "1"}` is skipped, so set-if-unset does not overwrite a stored zero, and `{"@if": "$this"}` proceeds. JSON numbers keep the ordinary rule, where `0` is falsy.

### Examples

```bash
POST /v1/people        {"givenName":{"@if":"!$this","@value":"john"}}
  → 201 {"identifiers":{"key":"88af…"},"fullName":"john","givenName":"john"}   (set because unset)

PATCH /v1/people/key=88af…  {"givenName":{"@if":"!$this","@value":"jane"}}
  → 200 {…,"givenName":"john"}          (already set → skipped, current value echoed)

PATCH /v1/people/key=88af…  {"givenName":{"@resolveValue":"$this ? 'carl' : 'john'"}}
  → 200 {…,"givenName":"carl"}          ("john" had it been unset)

PATCH /v1/people/key=88af…/givenName  {"@if":"!$this","@value":"x"}
  → 200 "carl"                          (direct member PATCH; skipped, so the current value comes back)

PATCH /v1/people/key=88af…  {"givenName":{"@value":"john","@resolveValue":"$value~toUpper"}}
  → 200 {…,"givenName":"JOHN"}          (@resolveValue transforms the incoming @value)

POST /v1/people        {"givenName":{"@value":"John"}}
  → 201

PUT  /v1/labels  [{"identifiers":{"com.example.labelId":"a"},"@if":"!$this","@value":{"title":"New"}}]
  → 200 [{"identifiers":{"key":"39a1…","com.example.labelId":"a"},"title":"New"}]   (absent → created)
  → 200 [{…the same element, title still "New"…}]                                   (present → skipped, the existing element echoed)

PUT  /v1/labels  [{"identifiers":{"com.example.labelId":"zz"},"@if":"$this","@value":{"title":"Renamed"}}]
  → 200 [null]                          (absent → nothing created)

PATCH /v1/products/com.example.sku=SKU-1
      {"labels":{"@if":"!$this~count","@value":{"add":[{"identifiers":{"com.example.labelId":"a"}}]}}}
  → 200                                 (the label is added only when the product had no labels)
```

A condition can read another object, with a selector that starts at the top of the API:

```bash
PUT  /v1/labels  [{"identifiers":{"com.example.labelId":"b"},"@if":"api/v1/labels/com.example.labelId=a","title":"B"}]
  → 200 [{"identifiers":{"key":"8933…","com.example.labelId":"b"},"title":"B"}]     (the label "a" exists → written)

PUT  /v1/labels  [{"identifiers":{"com.example.labelId":"c"},"@if":"!api/v1/labels/com.example.labelId=a","title":"C"}]
  → 200 [null]                          (the label "a" exists → skipped, nothing created)
```

On a method call, the body and each parameter:

```bash
PUT  /v1/agents/find   {"@if":"false","search":"Berg"}
  → 200 null                            (the finder is not called)

PUT  /v1/agents/@find/results~count   {"search":{"@if":"false","@value":"Berg"}}
  → 200 10                              (every agent: the parameter was left out)
```

In the body of a new object. The stock adjustment is posted with the time of the request, and only when no adjustment has the identifier yet:

```bash
PUT /v1/stock-adjustments
[{"identifiers": {"com.example.adjustmentId": "ADJ-1"},
  "@if": "!$this",
  "timestamp": {"@resolveValue": "api/v1/now"},
  "items": [{"product": {"identifiers": {"com.example.sku": "W-1"}},
             "place": {"identifiers": {"com.example.placeId": "north-floor"}},
             "reason": {"identifiers": {"com.example.reasonId": "restock"}},
             "quantity": 2}]}]
  → 200 [{"@type":"stock adjustment","timestamp":"2026-12-22T01:11:22.736Z","posted":true,…,"items":[{…,"quantity":"2"}]}]
```

The same request sent again answers `200` with the adjustment as it stands, the same `timestamp` included, and the stock does not move a second time. The status does not tell "created" from "was there": compare the answer.

A server-produced date resolved into a `string` member is stored as its ISO 8601 text:

```bash
PUT /v1/people/{key}   {"givenName": {"@resolveValue": "api/v1/now"}}
→ 200 {…, "givenName": "2026-09-05T19:02:54.151Z", …}
```

Into a member that cannot hold it, it is an ordinary `failed coercion`, whose entry names the value's own kind rather than the JSON type it printed as:

```bash
PUT /v1/people/{key}   {"gdprForgotten": {"@resolveValue": "api/v1/now"}}
→ 400 failedCoercions[0] carries {"inputValue": "2026-09-05T19:02:54.186Z", "inputType": "date-time"}
```

A value made at random. [`api/v1/random(<pattern>)`](overview.md#random-text-v1random) in a `@resolveValue` makes the text when the write is applied and stores it. It runs on every write, so the `@if` on the element is what makes the code once:

```bash
PUT  /v1/labels  [{"identifiers":{"com.example.labelId":"batch-7"},"@if":"!$this","title":{"@resolveValue":"api/v1/random(AP-[1-9]{6})"}}]
  → 200 [{"identifiers":{"key":"a89d…","com.example.labelId":"batch-7"},"title":"AP-236831",…}]   (absent → created with a new code)
  → 200 [{…the same element, title still "AP-236831"…}]                                          (present → skipped, no new code)
```

### Statuses

**A skip never changes the status.** On the wire it is a write of the current value that changed nothing:

| Request | Answer |
|---|---|
| `PATCH /…/<entity>` | `200` with the entity echo; skipped members show their current value |
| `POST /…/<collection>`, single object | `201`; skipped members are simply absent |
| `PATCH /…/<entity>/<member>` | `200` with the current value — never `204` |
| bulk `PUT`/`POST`, per element | the existing element at that array position, or `null` when nothing matched |
| a create-only element (`"@if": "!$this"`) sent again | `200` with the object as it stands; nothing is created or changed |
| a method call, `PUT`/`PATCH`/`POST` | `200` `null`, which is what a `GET` of the method answers; the method is not called |
| an action at its own address | `200` `null`; the action does not run |

A **single** `POST` object whose identifiers match an existing element is `409` before `@if` is looked at — use `PUT` for create-if-absent. An **array** body is different on every concept, whatever the verb: each element is matched by its identifiers and updated in place when found, so `POST /v1/brands [{"identifiers": {"com.example.id": "x"}, "name": "Second"}]` after a first `POST` with `"First"` answers `200` with the same `identifiers.key` and the record reads `Second`. The single-object `POST` is the create-only form.

A skipped write's payload is **not** validated: `{"@if": "false", "@value": {"title": 123}}` is a `200`. A proceeding one is, and the `failed coercion` names the property (`…/title`), never `@value`.

Create only, update only and a condition on another object, each sent twice with its answers: [Writes That Are Safe to Send Twice](../guide/idempotent-writes.md).

### Refusals

- **An unknown directive key is a `400`**, typed `unknown directive`. The comparison is case-sensitive, so a capitalised `@If` is not the directive:

  ```bash
  POST /v1/people   {"givenName": "x", "familyName": "y", "@If": "!$this"}
  → 400 {"@type": "unknown directive",
         "error": "Unknown directive key '@If' in a write envelope. Registered directive keys are '@if', '@resolveValue', '@value'.",
         "keys": ["@If"],
         "registeredKeys": ["@if", "@resolveValue", "@value"],
         "suggestion": "…"}
  ```

  Branch on `keys` and `registeredKeys` rather than on the message. `@ref` is an unknown key like any other — there is no document-local reference directive.

- **A non-string argument** to `@if` or `@resolveValue` → `'@if' expects a selector string, got number.`
- **A `@resolveValue` selector that does not resolve** → `'@resolveValue' selector '$prior/nosuch' does not resolve.` A selector resolving to the literal `null` is not an error: it writes `null`, which unsets the member.
- **Members beside a non-object `@value`** → `Member 'title' at '…' cannot be merged into a string '@value'.` A top-level `key` beside a scalar `@value` on a collection element is refused the same way: `Member 'key' … cannot be merged into a null '@value'`.
- **A directive inside `identifiers`** → `'@if' is not allowed inside the identifying member 'identifiers': identification must be unconditional.`

- **A condition and nothing to write** → `400` `bad request`. `{"title": {"@if": "true"}}` carries no `@value` and no members, and the details name the place: `Nothing to write at 'title': the envelope carries no '@value' and no members.` On the body of an element, `PATCH /v1/labels/<key> {"@if": "true"}`, the details read `Nothing to write: the envelope carries no '@value' and no members.` On a method call they name the method, and the parameter where it is one: `Nothing to write at 'find': …`, `Nothing to write at 'find/search': …`. Under `add` on an object that exists, a true condition with identifiers alone, `{"add": [{"@if": "true", "identifiers": {…}}]}`, answers `Nothing to write at 'add': …`: put a bare condition around the list operation instead.
- **A key that begins with `@` and is no directive is refused wherever it stands** → the `unknown directive` above. On an object, in a member's object, in an element of a list: `{"givenName": "J1", "contactMethods": {"@x": 1, "@y": 2}}` answers `400` with `"keys": ["@x", "@y"]`, and `givenName` is not written. `@expect` inside `identifiers` is such a key: for "write only an object that is there" send `"@if": "$this"` on the element, and for "only one that is not" `"@if": "!$this"`.

### Not envelope positions

- **Index objects.** A directive inside `identifiers` is the refusal above; identification is never conditional.
- **Dynamic targets.** In a key-value store document or a `dynamic` member the object is *data*, not an envelope: `PUT /v1/context/kv/com.example.x/doc {"@value": 1, "@if": "anything"}` stores and reads back exactly `{"@value": 1, "@if": "anything"}`. The three directive keys and `@type` are stored as written, at the top of the document and below it. Any other key that begins with `@` is refused there as everywhere: `{"a": 1, "@z": 7}` answers `400` `unknown directive` with `"keys": ["@z"]`. A key of the store itself cannot begin with `@` either: `PUT /v1/context/kv/com.example.x/%40z` answers `400` `bad request` with the details `A key of a key-value store cannot begin with '@': '@z'`. The body of the store itself is another matter: on `/v1/key-value-stores`, `PUT` or `PATCH` of a store, or a list of stores, is an envelope position as any element's body is, so `{"identifiers": {"name": "com.example.once"}, "@if": "!$this", "@value": {"k": 1}}` makes the store and its key once ([Working with the Configuration Store](working-with/configuration-store.md#the-administrators-route-v1key-value-stores)). The `domain` of a product instance on an order line, a delivery row, a stock adjustment row, a stock transfer row and a stock entry is an envelope position too, and so is each member of it; the legacy `instance` of a stock row is not, and answers `400` `'instance' takes no directive.` See [Product Instances → Directives in domain](../guide/examples/product-instances-tracking.md#54-directives-in-domain-and-what-a-member-takes).
- **A body of configuration values.** In a config panel and an EPI configuration the path of one value is an envelope position: `PUT /v1/config-panels/com.example.carrier/configuration/retries {"@value": 6}` writes `6`. A body of values is not. A panel refuses the keys (`400` `Unknown config panel member '@if'`), and an EPI configuration stores `@if`, `@value` and `@resolveValue` as keys beside the others, so do not send them there. See [Working with the Configuration Store → Config Panel Values](working-with/configuration-store.md#config-panel-values).
- **Config panel placeholders are substituted first.** `{<panel>/<member>}` in a request path or a body is replaced by the member's value before the body is parsed — `PUT /v1/new {"a": "{com.example.carrier/defaultService}"}` answers `{"a": "standard"}` — so it is text substitution, not a directive. See [Working with the Configuration Store → Placeholders](working-with/configuration-store.md#placeholders).

### Worth stating

- The `{"identifiers": {…}, "@value": {…}}` element envelope keeps every semantic described above: the outer key wins over the same key inside `@value`, identifiers *inside* `@value` are written rather than matched on (an element with no `identifiers` beside `@value` is [matched on those inside](#identifiers-inside-value-only)), and `"@value": null` removes the identified element.
- **Members of one object are written in the type's declared order**, and `$prior/<member>` sees an earlier member's write from the same request. On `person`, `givenName` is declared before `familyName`, so `{"givenName": "John", "familyName": {"@if": "$prior/givenName", "@value": "Doe"}}` sets both — while conditioning `givenName` on `$prior/familyName` skips it.
- **An element under `add` reads a directive.** On an object that exists, `{"add": [{"@if": "false", "identifiers": {…}}]}` adds nothing, and `{"add": [{"@if": "true", "identifiers": {…}, "title": "One, added"}]}` adds the element and writes the member. A true condition with identifiers alone is the `Nothing to write at 'add'` refusal above. Directives inside `replace` and `remove` lists are unspecified: for those the supported form is an envelope *around* the list operation, as in the `labels` example above.
- **A mapped type's `body` takes the three directive keys and no other key that begins with `@`.** A `body` that holds a key such as `@foo`, at its top or below it, is refused when the mapped type is written: `400` `unknown directive`, with the key in `keys`. `@if`, `@value` and `@resolveValue` are not refused. At the top of `body` they are read as an envelope of the write itself: a `POST` of a mapped type with `"body": {"@if": "x", "a": {"@value": "b"}}` answers `200` and makes the mapped type with no `body`, since the `@if` was read as the member's own condition and skipped it. Below the top they are stored as keys: `"body": {"a": {"@value": "b"}, "c": {"@if": "false", "@value": "d"}}` is stored as sent, and the map then emits them: `~map` over a person answers `{"a": {}, "c": {"@if": false}}`.

---

## Dynamic Properties

A **dynamic property** is a namespaced member added to a concept — products, receipts, trade records — without a schema change. It is how an integration keeps its own state on records it does not own: a sync marker, a foreign system's status, a last-exported timestamp.

Using one is two steps, and they are separate operations with separate rules:

1. **Register the property on the concept**, once, at deploy time — a write to `/v1/{collection}/properties/dynamic`.
2. **Read and write its value on individual records**, as a top-level namespaced key.

Until a property is registered it is not a member of the type, so writing that key on a record is a silent no-op: `200`, and nothing on the readback.

### The registry

```bash
GET /v1/products/properties/dynamic
```

```json
{
  "@type": "dynamic properties",
  "com.example.tracking": {
    "@type": "dynamic property",
    "propertyType": "string",
    "description": "Carrier tracking id",
    "requiredOnCreate": false
  }
}
```

Register by naming the property in a `PATCH`:

```bash
PATCH /v1/products/properties/dynamic
{"com.example.tracking": {"propertyType": "string", "description": "Carrier tracking id"}}
```

`propertyType` is one of `string`, `number`, `boolean` or `date-time`, and `description` is required and may not be empty. Both are validated, and a bad definition is a `400`:

```
Invalid dynamic property type: guid, expected 'string', 'number', 'boolean' or 'date-time'
Missing property 'description'. Please provide a description for the dynamic property.
```

A property is also addressable on its own, with its two pieces of metadata as leaves under it:

```bash
GET   /v1/products/properties/dynamic/com.example.tracking
PATCH /v1/products/properties/dynamic/com.example.tracking                   # a complete definition
PATCH /v1/products/properties/dynamic/com.example.tracking/description       # body: "Carrier tracking id"
PATCH /v1/products/properties/dynamic/com.example.tracking/requiredOnCreate  # body: true
```

A `PATCH` at the property URL is a re-registration and needs a complete definition — a partial body such as `{"description": "…"}` is a `400` naming the missing `propertyType`. To change a description, use the `/description` leaf.

`requiredOnCreate` is the one optional member of a definition, and it defaults to `false`. Three spellings set it, and they all work: naming it in the registration body, naming it in a complete definition at the property URL, or writing its own leaf. That also makes a GET of a property a legal body to send back — round-tripping the read shape preserves the flag.

**Because a registration replaces rather than merges, a re-registration that leaves the flag out sets it back to `false`.** It is the only member where that is visible, since the other two are required and so cannot be omitted. Correcting a description by re-registering therefore clears the flag unless you send it again — which is one more reason to use the `/description` leaf instead.

The flag marks the property as required on the concept's create schema in the generated OpenAPI document, so it constrains a generated client rather than the server: a create that omits the property is still accepted. The text `"true"` is read as `true` (`200`, and the definition reads `"requiredOnCreate": true`). Another non-boolean value (`1`) is rejected before the definition is read, and the *message* names neither the member nor the property — `Invalid data format. A value could not be coerced to the expected target type.` — so check the flag first when a registration is refused with a message that says nothing about `propertyType` or `description`. The body does name it: that refusal carries a `failedCoercions` list whose `path` is the property and the member, `dynamic/com.example.tracking/requiredOnCreate` ([Error Types](overview.md#error-types)).

### Registering needs a write scope

**Reading the registry works under any scope that reaches the collection; writing it needs that collection's *write* scope.** A read-only resource exposes the registry get-only: listing the properties works; registering, removing or editing one is dropped.

Nothing in the response says so:

```bash
# the token holds products:read
PATCH /v1/products/properties/dynamic
{"com.example.tracking": {"propertyType": "string", "description": "Carrier tracking id"}}
→ 200 {"@type": "dynamic properties"}          # registered nothing
```

That is the ordinary read-only-scope behavior — see [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200) — and it means a deploy step that registers properties can stop working the day a key is re-scoped, with no error anywhere to notice.

**The response body is the check.** A `PATCH` on the registry answers with the registry as it stands, so a property that registered is in the response and one that was dropped is not — a deploy script can assert on that without a second request. The per-property URL behaves the same way: it answers with the definition as stored, so a refused re-registration comes back as the *old* definition.

**Two of the write surfaces answer `204` instead**, and they are the only place here where a dropped write is visible from the status alone: a `PATCH` on `.../description` or `.../requiredOnCreate` under a read scope is a `204` with no body, against `200` and the new value when it lands.

**If the token does not reach the collection at all, the request is a `404`** rather than a silent `200` — `/v1/picking-orders/properties/dynamic` under `shipment-records:write`, for instance. The same two shapes as any other scope problem, and never a `403`: absent means `404`, present-but-read-only means a `200` that registers nothing.

### Which scope registers which collection

The registry is keyed by the **concept**, not by the endpoint, so a concept reachable through both a read-only and a writable collection stays registrable through the writable one. For most collections the scope is the one you would guess. Two are not:

| Registry | Registers under | Note |
|---|---|---|
| `/v1/people/properties/dynamic` | `supply-chains:write` | |
| `/v1/picking-orders/properties/dynamic` | `logistics:write` | **not** `shipment-records:write`, which does not reach the collection — a `404` |
| `/v1/pos-slips/properties/dynamic` | `pos-slips:write` or `retail:write` | |
| `/v1/products/properties/dynamic` | `products:write` | |
| `/v1/receipts/properties/dynamic` | `receipts:write` | **not** `retail:write`, which reaches the read-only twin — a silent `200` |
| `/v1/stock-adjustments/…`, `/v1/stock-counts/…`, `/v1/stock-transfers/…` | `stock:write` | |
| `/v1/trade-orders/properties/dynamic` | `orders.sales:write` | |
| `/v1/trade-relationships/properties/dynamic` | `supply-chains:write` | |
| `/v1/trade-records/properties/dynamic` | `trade-records:write` | |

The two bolded rows are the ones that bite an integration that already works: `retail:write` and `shipment-records:write` are the scopes their endpoints look like they belong to. They also fail *differently* — the receipts one is a silent `200`, the picking-orders one a `404` — so a deploy that checks only for an error status catches one of them and not the other.

**Some concepts have no writable collection at all, so their registry is read-only for every token**: `z-reports`, `x-reports`, `payment-cards`, `payment-means`, `singleton-payment-means`, `picking-records` and `trade-record-items`. Registering on one of those is a `200` that registers nothing, even under the broadest scope there is. The registry of `cash-register-reports` is read-only in the same way, although `retail:write` writes a report's notes and counts and runs its actions ([Cash → Cash Register Reports](cash.md#cash-register-reports)).

### Re-registering, and what it costs

**Naming one property leaves the others alone.** The body is applied key by key, so `{"com.example.tracking": {…}}` does not disturb `com.example.exported`. A deploy does not have to send the whole registry to change one entry.

**Within a single property, though, a registration replaces rather than merges** — and what that costs turns on whether the `propertyType` changes:

| Operation | Effect on values already stored on records |
|---|---|
| register a new property | — |
| re-register with the same `propertyType` (a new description, say) | none — values keep reading normally |
| re-register with a different `propertyType` | values stop reading: every record answers `null` |
| remove it (`{"com.example.tracking": null}`) | values stop reading: every record answers `null` |

The last two are dangerous across the whole concept at once: one `PATCH` retyping a property from `string` to `number` blanks it on every product in the catalog, with a `200` and no warning. What a record answers afterwards is `"com.example.tracking": null` — the same shape as a property that was never registered and as a record that simply has no value, so the response does not say which of the three you are looking at ([gotcha 39](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists)). See [gotcha 44](common-gotchas.md#44-retyping-a-dynamic-property-blanks-it-on-every-record).

**It is a disappearance rather than a deletion, which is worth knowing before you reach for a backup.** A stored value is read through whatever `propertyType` is registered at the time, so restoring the original type under the same name makes the values read again. The recovery has one condition: there is a single value slot per property, so anything written while the other type was registered has replaced what was there. Put the type back before the next sync run writes to the property, not after.

To change only a description, use the `/description` leaf rather than re-registering — it never touches the values, and it does not reset `requiredOnCreate` the way a registration body that omits the flag does.

### Reading and writing a value

A registered property is an ordinary writable member on each record of the concept, addressed as a **top-level namespaced key** — not under `properties`, which carries the registry rather than the values:

```bash
PATCH /v1/products/com.example.sku=WIDGET-001
{"com.example.tracking": "TRK-99"}
```

Values are non-essential, so a plain `GET` does not carry them. Ask for one by name, or navigate to it:

```bash
GET /v1/products/com.example.sku=WIDGET-001~with(com.example.tracking)
GET /v1/products/com.example.sku=WIDGET-001/com.example.tracking
```

**Projection on open objects is exhaustive.** `~just` and `fields=` on an `identifiers` node, on a config panel and on a key-value document answer only what they name: `identifiers~just(key)` leaves every external identifier out unless it is named, an unnamed key is left out. A named member that has no value is `null` on a config panel and a key-value document, and is left out of an `identifiers` node. `~with`, `~without` and `fields=all` are not exhaustive: they answer the external identifiers too. See [`~just`](operators-catalog.md#justselectors).

**`~withAll` and `fields=all` do not include them**, which is the one place those two do not mean "everything". An audit of what a record carries has to name its dynamic properties explicitly, and the registry is where to get the list.

Setting a value follows the same read/write split as registering it: under a read-only scope the write is a `200` that persists nothing.

---

## Product Node Hierarchy

Products exist in a hierarchy with different node types:

- **Products**: Concrete sellable items
- **Product Families**: Abstract product groupings
- **Product Groups**: Groupings with hierarchy (variant containers)
- **Product Categories**: Categorization with membership
- **Product Nodes**: Unified view of all node types

**Concept focus:** The product node resource provides a unified view of all product node types with `assortmentOwners`, `assortmentContexts`, and `xrefs` expansions. Use your tenant's `/api-docs` for the canonical endpoint list.

---

## Product Node Members

Product nodes share common members:

| Member | Description | Write Semantics |
|--------|-------------|-----------------|
| `identifiers` | External IDs + key | Via common identifiers |
| `name` | Product node name | Direct set |
| `gtin` | Global Trade Item Numbers | Direct set |
| `plu` | Price Look-Up codes | Direct set |
| `hidden` | Hidden flag | Direct set |
| `createdAt`, `createdBy` | Declared on every product node; both read `null` on a product, a family, a group, a category and a package | Not in a plain `GET` |
| `promotionTitle` | Localized promotion title | Localized set |
| `promotionBanner` | Localized promotion banner | Localized set |
| `promotionDescription` | Localized promotion description | Localized set |
| `notesForPicking` | Picker instructions | Direct set |
| `images` | Image files | A list in the product body **adds**; `PUT …/images` replaces the whole list |
| `assortmentOwners` | Agents owning this node | Add/remove |
| `assortmentContexts` | Assortment relation contexts | **Nested fields writable** (see below) |
| `categories` | Category assignments with weight | Add/remove; weight settable per assignment |
| `labels` | Assigned labels | Add/remove |
| `prices` | Price rules for this product | **The whole list on set**: a price left out is ended and stays in the list |
| `xrefs.compatibles` | Compatible products | Add/remove |
| `xrefs.alternatives` | Alternative products | Add/remove |
| `xrefs.upsales` | Products to offer beside this one | Add/remove |
| `xrefs.accessories` | Accessories of the product | Add/remove |
| `xrefs.spareParts` | Spare parts of the product | Add/remove |
| `xrefs.replacements` | Products that replace this one | Add/remove |
| `application.webshop` | Webshop settings | Written in the node's body under `products:write`; read with `~with(application)` |

### assortmentContexts

One context per owner, with writable nested fields:

| Nested Field | Description | Write Semantics |
|--------------|-------------|-----------------|
| `owner` | Owning agent | Read-only. The address of the context |
| `articleNumber` | Custom article number for this owner | Settable; `null` clears it |
| `primarySupplier` | Primary supplier company | Settable; `null` clears it |
| `discontinued` | Discontinued flag for this owner | Settable |

`minimumOrderQuantity` is not a member; a write is accepted and dropped.

What the collection accepts:

- `POST …/assortmentContexts` adds the node to the owners named, one element per owner
- `PATCH …/assortmentContexts/{owner}` writes one owner's fields. At the address of a context the node does not have it answers `404` and adds nothing: a `PUT` at that address makes the context and adds the node to that owner
- A product `PATCH` or `PUT` carrying the array adds and updates; owners left out stay
- Nothing on `assortmentContexts` removes. `DELETE`, `{"remove": […]}` and `PUT` with `null` answer `200` or `204` and change nothing. Remove through `assortmentOwners`

See [Working with Assortments](working-with/assortments.md) for the full model.

### categories

Uses a wrapper object pattern:
- `category`: The assigned category
- `weight`: Child weight in the category

Because the element is a wrapper, [`remove`](#array-write-operations) identifies it through the wrapped category:

```bash
PATCH /v1/products/{key}/categories
{"remove": [{"category": {"identifiers": {"com.example.catId": "PHONES"}}}]}
```

### prices

Gets prices specific to this node.
- Setting the array is the product's whole list: a price left out is ended (`to` is set) and stays in the list. See [A product's price list](working-with/prices.md#a-products-price-list)
- `{"remove": […]}` takes a price off the product, and what is left depends on the price. A price that has started and has no other product is ended (`to` is set to the time of the request) and stays, in the product's list and at its address, as a price left out of the whole list does. A price that has another product leaves this one and stays as it was for the other, without a `to`. A price that is yet to start (`from` in the future) and has no other product is removed: a `GET` of it answers `200` `null`.

Detach selected prices without rewriting the whole array with [`remove`](#array-write-operations):

```bash
PATCH /v1/products/{key}/prices
{"remove": [{"identifiers": {"com.example.priceId": "CAMPAIGN-Q1"}}]}
```

---

## Products and Categories

### Products

Products represent sellable items with status, identifiers, and various attributes.

**Default Fields (returned without `~with`):**
- `status`: One of `Active`, `Inactive`, `Pending`
- `gtin`: Array of barcode identifiers (string array supporting index access)
- `name`: Product name (always returned)

**Non-essential Fields (require `~with`):**
- `plu`: Array of price look-up codes
- `hidden`: Boolean flag for visibility

**GTIN/PLU Array Access:**

```bash
# Access first GTIN
GET /products/{id}/gtin/0

# Access last GTIN
GET /products/{id}/gtin/-1

# Count GTINs
GET /products/{id}/gtin/count
```

**Localized Fields (require `~with`):**
- `promotionTitle`, `receiptText`, `signText`

```bash
# Filter active products with localized fields
GET /products~where(status=Active)~with(promotionTitle,receiptText)~take(20)

# Filter by name pattern
GET /products~where(name=~Widget)~take(10)
```

### Categories

**Category Fields:**
- Localized promotion fields (require `~with`)
- `images`, `labels` expansions
- `childCategories` for hierarchical navigation

```bash
# Categories with expansions
GET /product-categories~with(images,labels)~take(20)

# Members of a category with pagination
GET /product-categories/{id}/members~take(50)~skip(100)

# Count the members of a category (its products and its child categories)
GET /product-categories/{id}/members/count
```

### Category Membership

Products belong to categories through the `categories` member. Categories can contain other categories via `childCategories`:

```bash
# Product's categories (returns category assignments with weight)
GET /products/{id}/categories

# Category's child categories (hierarchical navigation)
GET /product-categories/{id}/childCategories

# Category members (products/nodes in this category)
GET /product-categories/{id}/members
```

> **Note:** Categories expose `childCategories` and `members`, not `parentCategories` or `parent`. To find a category's parent, query which categories include it as a child or access parent information via the product node's `categories` relation.

### Product Groups and Families

Groups define variant dimensions, a VAT class (`vatClass`, inherited by the families and products under them; see [Working with VAT](working-with/vat.md#assigning-vat-to-products)), instance types, and age restrictions.

---

## Assortment Contexts

Assortment contexts link products to owning agents with owner-specific metadata. The guide is [Working with Assortments](working-with/assortments.md).

### Structure

| Field | Description |
|-------|-------------|
| `owner` | Owning agent (company, store, supplier) |
| `articleNumber` | Owner-specific article number |
| `primarySupplier` | Primary supplier (company reference) |
| `discontinued` | Discontinued flag for this owner |

### Common Interactions (Examples)

Use these patterns when you need owner-specific assortment data or want to navigate an agent's assortment.

```bash
# Product's assortment contexts
GET /products/{id}/assortmentContexts

# Company's assortment
GET /companies/{id}/assortment

# The assortment a store uses. /stores/{id}/assortment lists only the store's
# own entries, which is usually none: most stores use their company's assortment.
GET /stores/{id}/assortmentOwner/assortment
```

### Product Expansions

```bash
# Product with assortment owners expanded
GET /products/{id}~with(assortmentOwners)

# Product node with xrefs expanded
GET /products/{id}~with(xrefs)
```

---

## Deep Indexing Patterns

The API supports deep navigation into resources using URL path segments.

### External Identifier Lookup

Objects whose `identifiers` are `common identifiers` can be accessed by any external identifier namespace:

```bash
# Access by namespace-qualified external ID
GET /people/com.example.userId=123

# Multiple identifiers on same object work interchangeably
GET /products/com.example.sku=ABC-001
GET /products/com.acme.productId=xyz789
# Both resolve to the same product if it has both identifiers
```

### Database Key Lookup

Every resource has an internal `key` in its identifiers:

```bash
# Access by database key
GET /products/key=abc123def456
GET /agents/key=987654321
```

**In a body, `key` has to name an object.** A key that no object of the collection has is refused, and nothing is created:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/people" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"key": "293b89c28afe25c848741fdce347a641"}, "givenName": "Ada"}]'
```

The answer is `400`:

```json
{
  "@type": "failed indexing",
  "error": "Found no matching 'person' using this index. Check identifiers.",
  "usedIndex": {
    "key": "293b89c28afe25c848741fdce347a641"
  },
  "suggestion": "Check 'usedIndex' above. Ensure that those are the correct identifiers and that an object of type 'person' exists with those identifiers.",
  "indexerOwner": "people",
  "indexType": "'COS database key' or 'common identifiers'"
}
```

The refusal is the same for an element of a collection `PUT`, for one `POST`ed object, for a key beside an external identifier, for a reference (`"brand": {"identifiers": {"key": "…"}}`) and for an element under `add`. A read is not refused: `GET /v1/people/key=293b89c28afe25c848741fdce347a641` answers `200` `null`.

#### `key?`: a database key the object may have

`identifiers` of every object that has a database key takes one more member on a write:

| Member | Type | What it is |
|---|---|---|
| `key?` | COS object key, write-only | A database key the object may have. If an object of the collection has it, that object is the one written. A key no such object has counts as not written. It cannot be given beside `key`. |

It is the way to send an export of one installation to another: the keys of the source name nothing in the target, and `key` would be refused there. The guide [Writes That Are Safe to Send Twice](../guide/idempotent-writes.md#loading-one-installations-data-into-another) walks through such a load.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/people" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"key?": "293b89c28afe25c848741fdce347a641", "com.example.personId": "P-1"}, "givenName": "Ada"}]'
```

Nobody has the key and nobody has `P-1`. The answer is `200` with a new person under a key of its own:

```json
[
  {
    "@type": "person",
    "identifiers": {
      "@type": "common identifiers",
      "key": "6790616ae8f02cfc03d8cb30be57ef23",
      "com.example.personId": "P-1"
    },
    "fullName": "Ada",
    "givenName": "Ada"
  }
]
```

The key that was sent is not kept. The same body sent again writes that person, found by `P-1`, and `{"key?": "6790616ae8f02cfc03d8cb30be57ef23"}` alone finds the person by the key.

- **No answer lists `key?`**, `~withAll` included. The answer carries `key`.
- **Send an identifier of your own beside it.** A lone `key?` that names nothing is read as empty identifiers are: in a collection it creates a new object each time it is sent.
- **With `"@if": "$this"` beside it the write is update only**: `200` `[null]` when no object has the key.
- **In a path it reads as `key` does.** `GET /v1/people/key%3F=<key>/givenName` answers the name, `GET /v1/people/key%3F=<a key nobody has>` answers `200` `null`, and a `PATCH` there answers `404`.

| Request | Answer |
|---|---|
| `key` beside `key?` | `400` `bad request`, details `'key' and 'key?' cannot both be given.` |
| A value that is no key (`"key?": "new"`) | `400` `failed coercion`, `path` `:0/identifiers/key?`, `targetType` `COS object key`, message `The input value was not a valid COS object key` |

### Array Index Access

A **plain array** — a list of scalars such as `gtin` or `plu` — supports numeric index access:

```bash
# Access first element (0-indexed)
GET /products/com.example.sku=ABC/gtin/0

# Access last element with -1
GET /products/com.example.sku=ABC/gtin/-1

# Get array length
GET /products/com.example.sku=ABC/gtin/count
```

> **A collection keyed by identifiers does not take a positional index.** Where the elements are addressed by database key or common identifiers — a trade order's `items`, and every collection you reach an element of as `/items/{itemKey}` — a number is just a key that matches nothing, so the request is a `404` rather than the first element:
>
> ```bash
> GET /trade-orders/com.example.orderId=ORD1/items/0        # 404 — 0 is not a key
> GET /trade-orders/com.example.orderId=ORD1/items~first    # the first element
> GET /trade-orders/com.example.orderId=ORD1/items~last
> ```
>
> `~first`, `~last`, `~take(n)` and `~skip(n)` work on both kinds. Reach for them whenever you are not naming a specific element, and the question of which kind of collection you are on stops mattering. See [gotcha 42](common-gotchas.md#42-a-positional-index-on-a-keyed-collection-is-a-404).

### Sub-Collection Navigation

Collections expose their elements as navigable paths:

```bash
# Stock place transactions sub-collection
GET /stock-places/com.example.placeId=WH1/transactions

# Product categories sub-collection
GET /products/com.example.sku=ABC/categories

# Category members: its products and its child categories
GET /product-categories/com.example.catId=ELEC/members

# Agent customer relations
GET /companies/com.example.id=CORP/customerRelations
```

**Indexing into a member array.** An element of a member array is addressed exactly the way it is in the collection that holds the same records — `/v1/stores/<key>/stocks/<namespace.key>=<value>` resolves the identifier and answers with the stock the store owns:

```bash
GET /v1/stores/com.example.storeId=T1/stocks/com.example.warehouseCode=T1-EXPO
→ the stock, as the record
```

A value that names **no** stock, or one owned by a different agent, is not a `404` — it is `200 null`, the same answer a member array gives for an element that is merely possible rather than present. `~count` on that path answers `1` whether or not anything is there, so it cannot be used as an existence check; read the value itself. See [gotcha 39](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists).

### Nested Relation Navigation

Navigate through relations to reach deeply nested data:

```bash
# Navigate from order to customer's addresses
GET /trade-orders/com.example.orderId=ORD1/customer/addresses/main

# Navigate to count of items in a collection
GET /trade-orders/com.example.orderId=ORD1/items/count

# Navigate through product to its category's child categories
GET /products/com.example.sku=ABC/categories~first/category/childCategories
```

> **Note:** Product categories do not expose a `parent` member. Use `childCategories` for hierarchical navigation downward.

### Receipt Date Indexing

Receipts are read by date on `/receipts/after/<time>` and `/receipts/before/<time>`. See [Receipts → Date-Indexed Access](#date-indexed-access) for the times the route takes and what it answers.

---

## Structured Slot Patterns

### Addresses

Agent addresses use a structured slot pattern with predefined keys:

| Slot | Description |
|------|-------------|
| `main` | Primary/default address |
| `home` | Home address |
| `invoice` | Billing address |
| `delivery` | Shipping address |
| `visiting` | Physical visit address |

Access and update via PATCH:

```bash
# Read main address
GET /people/com.example.id=123~with(addresses/main)

# Update delivery address
PATCH /people/com.example.id=123
{"addresses": {"delivery": {"line1": "123 Main St", "cityName": "Stockholm", "countryCode": "SE"}}}
```

### Contact Methods

Contact methods follow the same slot pattern:

| Slot | Description |
|------|-------------|
| `landlinePhone` | Landline telephone |
| `mobilePhone` | Mobile telephone |
| `workPhone` | Work telephone |
| `email` | Email address |

**Important:** Use `contactMethods`, not `contactPoints`.

```bash
# Read contact methods
GET /people/com.example.id=123~with(contactMethods)

# Update email
PATCH /people/com.example.id=123
{"contactMethods": {"email": "new@example.com"}}
```

---

## Trade Orders

Trade orders represent sales or purchase transactions between agents.

### Required Fields

- **`items`**: Must be non-empty (at least 1 item required)
- **`sellers`**: Must be non-empty (at least 1 seller required)
- **`customer`**: Must resolve to exactly one agent
- **`supplier`**: Must resolve to exactly one agent
- **`currency`**: Must resolve to exactly one currency

Orders missing any of these or failing to resolve to exactly one entity will fail validation.

### Product References

Product identifiers in trade order items require a **fully qualified namespace**:

```jsonc
// WRONG - bare key
{"product": {"identifiers": {"sku": "PHONE-001"}}}

// RIGHT - namespaced key
{"product": {"identifiers": {"com.example.sku": "PHONE-001"}}}
```

### Instance Tracking

For serialized products (devices, SIM cards), use `instances` instead of `quantity`:

| Instance Type | Instance Field | Description |
|---------------|----------------|-------------|
| MobileDevice | `imei` | Device IMEI number |
| MobilePlan | `phoneImei` | References a device IMEI from an earlier item |

**Order matters:** A MobilePlan item with `phoneImei` must reference an IMEI from a MobileDevice item that appears earlier in the items array.

> **Tip:** Products need the correct `instanceType` set during product creation (not on the order). This is handled by product setup, not order creation.

### Order Actions

| Action | Effect |
|--------|--------|
| `tryApprove` | Sets order status to `Committed` if currently `New` or `Reserved` |
| `tryFulfill` | Fulfills all eligible items (commits new/reserved/unreserved items first as needed) and performs a physical move from each item's source to its destination place for physical product instances. |
| `tryCancel` | Cancels the order if currently `Committed` — and only then: on any other order, a partly received one (`Committed` + `Fulfilled`) included, it is a `400` `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.` |
| `cancelRemainder` | Cancels the committed, not yet fulfilled part of every item, e.g. the outstanding remainder of a partly received purchase order; `400` when nothing is outstanding. Refunds what was paid towards the cancelled units; refused (`400`) while the order is in a POS checkout, or when such a payment was taken in a till, through a payment integration or from a wallet |
| `cancelItems` | Cancels part of an approved order, per item, to a target `cancelledQuantity`; idempotent and monotone; `400` when the target asks for more and no unit is left to cancel |
| `reversePayment` | Credits a payment for units released without a refund |
| `changeInvoiceAddress` | Updates the invoice address (only on `New`/`Reserved` orders) |
| `changeDeliveryAddress` | Updates the delivery address (only on `New`/`Reserved` orders) |
| `createPayment` | Creates a payment record (see constraints below) |
| `createWalletPayment` | Creates a wallet payment on the order |
| `commitReturn` | Commits a record-level customer return |
| `fulfillReturn` | Fulfills a committed return |
| `cancelReturn` | Cancels a return |

There is no `createShipment` action; a body that sends it is dropped. See [Working with Orders → Available Actions](working-with/orders.md#available-actions) for the full contract on each.

The rules every action shares (the three ways to run one, what does not run it, what it answers, a list of bodies, an order that does not exist) are in [Methods and Actions → Actions](methods-and-actions.md#actions).

#### createPayment Constraints

The `createPayment` action has these requirements:

| Requirement | Description |
|-------------|-------------|
| `transactionId` | **Required.** Unique payment transaction ID |
| `timestamp` | **Required.** Payment timestamp |
| `method` | **Required.** Must not be an integration-backed payment method. Use namespaced `methodId` (e.g., `com.heads.cash`). Query `/v1/payment-methods` for valid IDs. |
| `currency` | **Required.** Currency reference |
| `amount` | **Optional.** If omitted, defaults to what is still owed on the listed items, or on the whole order; an amount beyond that is refused with `400`. Must be non-zero if specified. |
| `items` | If specified, all items must belong to this order |
| Single seller/buyer | Order must have exactly one seller and one buyer |
| Order status | The order is `Reserved` or approved. On an order that is still `New` the action answers `200` and records a payment order that is not settled against the order: the order's `payments` stays `[]`. An `amount` above the amount of the listed lines is refused with `400` on a `New` order too |

```jsonc
// Example createPayment action
{
  "actions": {
    "createPayment": [{
      "transactionId": "TXN-12345",
      "timestamp": "2024-12-01T10:30:00Z",
      "method": { "identifiers": { "methodId": "com.heads.cash" } },
      "currency": { "identifiers": { "currencyCode": "SEK" } },
      "amount": 299.00
    }]
  }
}
```

> **Important:** Payment methods with an associated payment integration are not supported via `createPayment`. Use the payment integration's native flow instead. Query `GET /v1/payment-methods` to discover valid method IDs for your tenant.

> **Idempotent on retry.** `createPayment` is idempotent on the pair (`method`, `transactionId`): repeating the call with the same `transactionId` under the same payment method is a silent no-op (no duplicate, no error, other args ignored). This makes retries after network failures safe. See [Retry and idempotency](working-with/orders.md#create-payment) on the canonical reference for the full contract.

### Labels

Trade orders support labels for categorization. Labels use add/remove semantics — assign via `POST /v1/trade-orders/{id}/labels`, remove via `DELETE`.

> **Note:** Labels must have `applicableOnlyTo` include `"TradeOrder"` (or be unrestricted) to be assignable to orders. See the [Labels guide](../guide/examples/labels.md) for the full reference.

### Expansions

| Expansion | Description |
|-----------|-------------|
| `~with(manualDiscounts)` | Manual discounts applied to order |
| `~with(payments)` | Payment records for this order |
| `~with(labels)` | Assigned labels |

Each order item has a `discountable` flag indicating whether it accepts discounts.

---

## Trade Relationships

Trade relationships define B2B or B2C connections between agents.

### Required Fields

- **`supplierAgent`**: The agent providing goods/services
- **`customerAgent`**: The agent receiving goods/services

### Optional Fields

| Field | Description |
|-------|-------------|
| `creditAllowed` | Whether credit is allowed |
| `supplierId` / `customerId` | External IDs |
| `intervalStart` / `intervalEnd` | Validity period |
| `acceptedMembershipTerms` | Membership acceptance flag |
| `acceptedPromotionalMaterial` | Marketing consent flag |
| `supplierStatus` / `customerStatus` | Each side's status of the other: `Active` (a new relationship), `Inactive` or `Pending` |
| `creditApproved` | Whether the supplier has approved the customer for credit purchases. Apart from `creditAllowed` |
| `customersDescription` / `suppliersDescription`, `customersNotes` / `suppliersNotes` | Free texts, one of each for each side |
| `underdeliveryPolicy` / `overdeliveryPolicy` | How an underdelivery (`LeaveOpen`, `Cancel`) and an overdelivery (`Accept`, `Warn`, `Reject`) are handled on the orders of the relationship: a new order copies them |

The statuses, `creditApproved`, the texts and the policies are not in a plain `GET`: ask with `~just(…)` or `~with(…)`. See [Working with Customers → Statuses, Credit Approval, Texts and Delivery Policies](working-with/customers.md#statuses-credit-approval-texts-and-delivery-policies), and [→ Deleting a Trade Relationship](working-with/customers.md#deleting-a-trade-relationship) for what a `DELETE` does.

### Agent-Side Access

```bash
# Company's customers
GET /companies/{id}/customerRelations

# Company's suppliers
GET /companies/{id}/supplierRelations
```

Use `~with` to include non-essential fields in the response.

### What the Agent Sub-Collections Contain

Both sub-collections list **established relationships only** — the ones created explicitly through `POST /v1/trade-relationships`, or implicitly by a trade order (see below). Every row is the same object the top-level collection returns, so the two views reconcile:

```bash
# These return the same set, in the same shape
GET /v1/agents/com.example.supplierId=SUPPLIER-A/customerRelations
GET /v1/trade-relationships~where(supplierAgent/identifiers/key=<that agent's key>)
```

An organizational child that trades under a parent's relationship — a chain store ordering against the parent company's account with a supplier — does **not** get a row of its own. The relationship belongs to the parent and appears in the *parent's* `supplierRelations`, not the store's. To find which relationship a store trades under, resolve its owner first; see [Relationships created implicitly by a trade order](#relationships-created-implicitly-by-a-trade-order).

What such a child has under the parent's relationship is a **buyer sub trade relationship**: a record at `/v1/buyer-sub-trade-relationships` with the supplier's customer number for the buyer and the buyer's delivery address, listed in the relationship's `subRelationships`. It is not a trade relationship and is in neither sub-collection. See [Working with Customers → Buyer Sub Trade Relationships](working-with/customers.md#buyer-sub-trade-relationships).

`/v1/suppliers` and `/v1/customers` list trade relationships too, not agents: the relationships of the agent that acts as supplier (or as customer) for the caller's organization, under `suppliers:read` and `customers:read`. They read the members of the relationship, the statuses and policies among them, and reach the party through `…/supplierAgent` and `…/customerAgent`. They store nothing: write at `/v1/trade-relationships` and at the agent.

### Relationships Created Implicitly by a Trade Order

`POST /v1/trade-orders` establishes the trade relationship between the order's `customer` and `supplier` when one does not already exist. There is no need to `POST /v1/trade-relationships` first.

**Both parties are resolved through the ownership hierarchy before the relationship is created.** An agent may be configured to trade under another agent — a store buying on its parent company's account — and the relationship is attached to that owner, not to the agent named on the order:

| Order field | Relationship member it lands on |
|-------------|--------------------------------|
| `customer` | The customer's **supplier owner** (the agent that acts as customer towards suppliers), or the customer itself when none is configured |
| `supplier` | The supplier's **customer owner** (the agent that acts as supplier towards customers), or the supplier itself when none is configured |

The root-level owners are readable and writable at `GET /v1/config/root-trade-relationship` (`supplierOwner`, `customerOwner`); both are unset by default, in which case every agent owns its own relationships and the order's two agents are used verbatim. The same resource carries a third sibling, `assortmentOwner`: the tenant-wide default for whose assortment a store or company uses, resolved through the same hierarchy. See [How a Store Finds Its Assortment](working-with/assortments.md#how-a-store-finds-its-assortment).

**A supplier owner reaches an agent whose parents end at the root organization.** The chain is a store's `owner`, then a company's `parent`, upwards to the agent of `GET /v1/root-organization`. A company that reads `"parent": null` is not reached, and neither are its stores: their orders are placed under a relationship with the agent named on the order. See [What a New Purchase Order Takes, and from Where](working-with/purchasing.md#what-a-new-purchase-order-takes-and-from-where).

```bash
# STORE-01 is configured to buy under COMPANY. Post an order for the store:
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "PO-77"},
  "customer": {"identifiers": {"com.example.storeId": "STORE-01"}},
  "supplier": {"identifiers": {"com.example.supplierId": "SUPPLIER-A"}},
  "sellers": [{"identifiers": {"com.example.supplierId": "SUPPLIER-A"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [{"product": {"identifiers": {"com.example.sku": "PROD-001"}}, "quantity": 10}]
}

# The relationship carries COMPANY as its customerAgent, so it is listed here:
GET /v1/companies/com.example.companyId=COMPANY/supplierRelations

# ...and not here:
GET /v1/stores/com.example.storeId=STORE-01/supplierRelations   # empty
```

A second order for the same pair reuses that relationship rather than creating another.

**Explicit creation does not resolve owners.** `POST /v1/trade-relationships` uses exactly the two agents named in the payload. If either agent has an owner configured, a relationship created directly against the child is not the one a trade order will find or use — name the owner in the payload when the setup has one.

**What such a relationship reads.** A relationship that an order makes is as a new one: `supplierStatus` and `customerStatus` `Active`, `creditApproved` `false`, `underdeliveryPolicy` `LeaveOpen`, `overdeliveryPolicy` `Accept`, and no `customerId`. Its `supplierId` is the next supplier number of the root's serial (`supplierSerial` on `/v1/config/root-trade-relationship`) when the relationship lands on the supplier owner, `"supplierId": "1013"` where the serial stood at 1013; a relationship made for the caller's own company as customer (`parent` `null`) reads `null` for both. It has no identifier beyond its `key`: read it from the order's `relationship` or from the customer's `supplierRelations`.

**A supplier the system does not know is created when the order names it with a `name`.** A `supplier` reference that carries a `name` and matches nothing is created as a company, a trade relationship with the customer is made, and the order is placed on it. `sellers` may name the same new supplier. The request needs `supply-chains:write` beside the order's write scope. A supplier that exists is found by its identifier, and its name is left alone, whatever name the reference carries.

```bash
POST /v1/trade-orders
[{
  "identifiers": {"com.example.orderId": "PO-NEW"},
  "supplier": {"identifiers": {"com.example.supplierId": "NEW-SUP"}, "name": "New Supplier AB"},
  "customer": {"identifiers": {"com.example.companyId": "COMPANY"}},
  "sellers": [{"identifiers": {"com.example.supplierId": "NEW-SUP"}, "name": "New Supplier AB"}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [{"product": {"identifiers": {"com.example.sku": "PROD-001"}}, "quantity": "1"}]
}]
```

The order answers `200`, and `GET /v1/agents/com.example.supplierId=NEW-SUP` then answers:

```json
{"@type": "company", "identifiers": {"@type": "common identifiers", "key": "c931…", "com.example.supplierId": "NEW-SUP"}, "name": "New Supplier AB"}
```

A `supplier` reference without a `name` that matches nothing is refused with `400`, and nothing is created:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Invalid supplier match. All suppliers must match exactly one existing agent",
  "info": {"invalidItem": {"identifiers": {"com.example.supplierId": "NOBODY"}}}
}
```

### Time-Relative Queries on Agent Sub-Collections

Both `customerRelations` and `supplierRelations` accept the same `/before/` and `/after/` path filters as the global `/v1/trade-relationships` collection, scoped to the parent agent:

```bash
# Customer relationships (this agent is the supplier) made after a cutoff
GET /v1/agents/{id}/customerRelations/after/2025-01-01T00:00:00Z

# Customer relationships made before a cutoff
GET /v1/agents/{id}/customerRelations/before/2025-03-01T00:00:00Z

# Supplier relationships (this agent is the customer) made after a cutoff
GET /v1/agents/{id}/supplierRelations/after/2025-01-01T00:00:00Z
```

The agent-scoped variants also work on the concrete `/people`, `/companies`, and `/stores` collections (e.g. `/v1/companies/{id}/customerRelations/after/{ts}`).

The filter is on the time the relationship was made **and** on the agent's role. The read lists a relationship when it is made. A later `PATCH` of its members answers `200`, is stored, and does not bring the relationship back into the list: see [gotcha 114](common-gotchas.md#114-a-patch-of-a-trade-relationship-does-not-move-it-in-after).

- `/agents/SUPPLIER-A/customerRelations/after/{ts}` returns only relationships where `SUPPLIER-A` is the `supplierAgent` **and** the relationship was made after `ts`. It does **not** include relationships where some other agent is the supplier, nor relationships where this agent appears as the `customerAgent` — for that, use `supplierRelations`.

**Mode parameter** — matches the global `/v1/trade-relationships` endpoint:

- `before/<ts>` / `after/<ts>` (no parens) = `before(modify)/<ts>` — the default.
- `before(modify)/<ts>` / `after(modify)/<ts>` — explicit; for a trade relationship the time is that of its making, and a later `PATCH` does not move it.
- `(create)` and `(status)` answer `404` with the `details` `Supported modes: modify`.

See [Operators → Time-relative queries](operators.md#time-relative-queries-before-and-after) for the shared mode-parameter semantics, inclusivity rules, and chaining behavior.

**Response shape:** identical to the global `/v1/trade-relationships/before|after` — a JSON array of trade-relationship objects, sorted ascending by the time each relationship was made. The path returns an ordinary collection, so `~with(...)`, `~just(...)`, `~take(N)`, and `~skip(N)` chain in the usual way.

---

## Validity Windows

Several resources bound their period of validity with a **start/end pair**. The members are named differently on each resource, but they all behave identically on write: the payload is merged over what is stored, and the **resulting** window is validated as a whole.

| Resource | Endpoint | Window members |
|----------|----------|----------------|
| Trade rule (discount, surcharge) | `/v1/discount-rules`, `/v1/surcharge-rules` | `time.start` / `time.end` |
| Price | `/v1/prices`, `/v1/products/{key}/prices` | `from` / `to` |
| Trade restriction | `/v1/trade-restrictions` | `from` / `until` |
| Project reference | `/v1/trade-relationships/{key}/projectReferences` | `validFrom` / `validTo` |
| Period window | `/v1/seasons`, `/v1/campaigns` | `purchaseWindow.start` / `.end`, `salesWindow.start` / `.end` |

Only the trade rule keeps its bounds in a nested `time` object; on the other resources they are flat members of the resource itself. That difference is cosmetic — a flat pair sent in one payload is still applied atomically, exactly like a nested one.

### Merge semantics on `PATCH` and `PUT`

| In the payload | Result |
|----------------|--------|
| Bound present with a value | Set to that value |
| Bound absent | Keeps its stored value |
| Bound present as `null` | Cleared — open-ended in that direction |

Both bounds are optional on write everywhere in the table. A window with neither bound set is unbounded in both directions.

Validation always runs against the resulting window — what you sent, merged over what was stored — and the resulting end must not be earlier than the resulting start: an earlier end is `400` `The end date, if specified, must be greater than the start date.`, and an end equal to the start is stored (it reads back one millisecond after the start). A project reference is the exception: a `validTo` that is not after its `validFrom`, equal included, is `400` `The validTo of a project reference must be after its validFrom.`

### Send both bounds together when moving a window

A payload carrying both bounds in the same request is validated and applied **as a whole**, so a window can be moved to a period lying entirely after (or before) its current one in a single call:

```bash
# Price currently valid 2026-02-01 → 2026-02-28; move the whole window into June
PATCH /v1/prices/com.example.priceId=PROD-001-PROMO
{"from": "2026-06-04T05:00:00Z", "to": "2026-06-16T21:59:00Z"}
```

The new `from` (June) is later than the *stored* `to` (February), but that pairing is never the resulting window, so the request succeeds. Patching the far bound first and the near bound second, in two requests, works too.

### Clearing a bound

```bash
# Drop the expiry; the price stays valid indefinitely from its existing start
PATCH /v1/prices/com.example.priceId=PROD-001-PROMO
{"to": null}
```

### Invalid windows

A resulting window whose end is earlier than its start is rejected with **`400`** and the message:

```
The end date, if specified, must be greater than the start date.
```

The stored window is left untouched. This covers the single-bound case: patching only the start bound to a date after the stored end bound inverts the window and fails. Swapping the bounds of the example above — `{"from": "2026-06-16T21:59:00Z", "to": "2026-06-04T05:00:00Z"}` — fails the same way. When moving a bound past its stored counterpart, send both bounds.

### Resource-specific notes

**Project references** are a keyed map on the trade relationship (`/v1/trade-relationships/{key}/projectReferences`). The `validFrom` / `validTo` of a reference are updated this way. The map also adds and removes: a number the relationship lacks is added when it is written with both bounds, and `null` for a number removes it. A reference is given a new number with the relationship's action `renameProjectReference` (`{"number": "…", "newNumber": "…"}`), and an order names one of its relationship's references in `projectReference`. See [Working with Customers → Project References](working-with/customers.md#project-references).

**Period windows** are the two windows on a trade period — `purchaseWindow` (when buying happens) and `salesWindow` (when selling happens). Seasons and campaigns are both periods and carry both windows:

```bash
# Move a season's sales window; both bounds in one call, applied atomically
PATCH /v1/seasons/com.example.seasonId=SS26
{"salesWindow": {"start": "2026-06-04T05:00:00Z", "end": "2026-06-16T21:59:00Z"}}
```

Each window is merged and validated independently, so a payload may move `purchaseWindow` and `salesWindow` in the same request.

> **Create periods through `/v1/seasons` or `/v1/campaigns`.** A period created directly through `POST /v1/periods` cannot store window spans, a `node` or `responsibles`: each write answers `200` and the member reads empty. Its `purchaseWindow` / `salesWindow` read without bounds, `node` reads `null` and `responsibles` reads `[]`.

A read makes no window. A period, season or campaign that the API creates gets both windows when it is created, with or without bounds. A window that is not there reads `null`: `GET /v1/campaigns/{id}/salesWindow` below a campaign that does not exist answers `200` `null`, and so does `purchaseWindow`, below `/v1/periods` and `/v1/seasons` too. The first write to a window that is not there, or to a member below it, makes both windows. The other members of a period are in [Periods, seasons and campaigns](#periods-seasons-and-campaigns).

See [gotcha 27](common-gotchas.md#27-patching-one-validity-window-bound-can-invert-the-window) for the short form.

---

## Periods, Seasons and Campaigns

A period is a span of trading with two windows: `purchaseWindow` (when buying happens) and `salesWindow` (when selling happens). Seasons (`/v1/seasons`) and campaigns (`/v1/campaigns`) are both periods, and `/v1/periods` lists them together. The scopes are `periods:read` and `periods:write`. The guide [Run a Campaign](../guide/examples/campaigns.md) takes one campaign from its first request to its end.

| Member | In a plain read | What it is |
|---|---|---|
| `identifiers` | yes | Namespaced external IDs |
| `name` | yes | The name of the period |
| `node` | yes | "The organizational node where this period is defined": a store or a company |
| `purchaseWindow`, `salesWindow` | yes | "The time window within this period when purchasing takes place" and "… when selling takes place", each with `start` and `end`. See [Validity Windows](#validity-windows) |
| `products` | `~with(products)` | "The set of product nodes assigned to this period" |
| `subperiods` | `~with(subperiods)` | "Subperiods contained within this period (e.g., a campaign within a season)" |
| `responsibles` | `~with(responsibles)` | "The agents responsible for this period. Each is an agent that holds a user" |
| `salesPrices` | `~with(salesPrices)` | "The prices that are valid while this period's sales window is." |
| `purchasePrices` | `~with(purchasePrices)` | "The prices that are valid while this period's purchase window is. Read-only" |

A period cannot be deleted: `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`.

```bash
POST /v1/campaigns
[{
  "identifiers": {"com.example.periodId": "WINTER"},
  "name": "Winter sale",
  "node": {"identifiers": {"com.example.storeId": "STORE-001"}},
  "salesWindow": {"start": "2026-12-15T00:00:00Z", "end": "2027-01-15T00:00:00Z"},
  "products": [{"identifiers": {"com.example.sku": "BOOT"}}]
}]
```

`200`. A plain read of it:

```json
{"@type": "campaign", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.periodId": "WINTER"}, "name": "Winter sale", "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "STORE-001"}, "name": "City store"}, "purchaseWindow": {"@type": "period purchase window", "identifiers": {"@type": "common identifiers", "key": "<key>"}}, "salesWindow": {"@type": "period sales window", "identifiers": {"@type": "common identifiers", "key": "<key>"}, "start": "2026-12-15T00:00:00.000Z", "end": "2027-01-15T00:00:00.000Z"}}
```

### A period's prices

A price in `salesPrices` is valid while the period's sales window is. It gives up a validity period of its own: it reads the window's `start` and `end` as its `from` and `to`, and the period in its member `period`. When the window is moved, the price's `from` and `to` move with it. A window without bounds gives `from` and `to` `null`.

```bash
# Make a price and bind it in one request
POST /v1/campaigns/com.example.periodId=WINTER/salesPrices
[{
  "identifiers": {"com.example.priceId": "WINTER-BOOT"},
  "products": [{"identifiers": {"com.example.sku": "BOOT"}}],
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "amount": "799",
  "currency": {"identifiers": {"currencyCode": "SEK"}}
}]
```

`200`, the price with the window as its validity:

```json
[{"@type": "price", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.priceId": "WINTER-BOOT"}, "sellers": [{"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "STORE-001"}, "name": "City store"}], "buyers": [], "amount": "799", "includesTax": false, "currency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}}, "from": "2026-12-15T00:00:00.000Z", "to": "2027-01-15T00:00:00.000Z"}]
```

```bash
# Move the window; the price follows
PATCH /v1/campaigns/com.example.periodId=WINTER
{"salesWindow": {"start": "2027-02-01T00:00:00Z", "end": "2027-02-28T00:00:00Z"}}

GET /v1/prices/com.example.priceId=WINTER-BOOT~just(amount,from,to)
```

`200`:

```json
{"@type": "price", "amount": "799", "from": "2027-02-01T00:00:00.000Z", "to": "2027-02-28T00:00:00.000Z"}
```

- **An existing price is bound by reference:** `PATCH /v1/campaigns/{id}` with `{"salesPrices": [{"identifiers": {…}}]}`. The price loses its own `from` and `to` and reads the window's. A `PATCH` adds to the list; a `PUT` of `…/salesPrices` replaces it.
- **A price leaves the list** with `{"salesPrices": {"remove": [{"identifiers": {…}}]}}` or by a `PUT` that leaves it out. It is then removed altogether: a `GET` of it answers `200` `null`. A `DELETE` of a bound price at `/v1/prices/{id}` removes it too.
- **`purchasePrices` is read-only.** A write to it answers `400` `The purchase prices of a period are read-only.`
- **Both areas' scopes are needed.** Writing `salesPrices` takes `periods:write` with `prices:write`; reading it takes `periods:read` with `prices:read`. Under `periods:read` alone `salesPrices` reads `[]`. Under `periods:write` alone a `POST` to `salesPrices` answers `200` `[[]]` and stores nothing. The key must also reach the products, the agents and the currencies the price names. A reference it does not reach is dropped with `200`: under a key of exactly `periods:write` and `prices:write`, a price sent with `products`, `sellers` and the currency `SEK` answers `200` with `"sellers": []` and no `currency`, and is stored for no product and no seller in the default currency (it reads `"products": []`, `"sellers": []` and `USD`). Read the price back after the write.
- A period's price has no rank of its own when a sale looks for its price. See [Working with Prices → Price Selection Logic](working-with/prices.md#price-selection-logic) and [The Period of a Price](working-with/prices.md#the-period-of-a-price).

### A period's responsibles

`responsibles` is written as a list of references in a `PATCH`, or by a `POST` to `…/responsibles`; `{"responsibles": {"remove": [ … ]}}` takes one out. Each must be an agent that holds a user. An agent without one, a store for example, is refused with `400`:

```bash
PATCH /v1/campaigns/com.example.periodId=WINTER
{"responsibles": [{"identifiers": {"com.example.customerId": "CUST-001"}}]}
```

```json
{"@type": "bad request", "error": "The request was invalid and could not be processed.", "details": "A responsible of a period must be an agent that holds a user."}
```

The period scopes do not reach the agents. Under `periods:read` alone the list reads `[]`; with `users:read` beside it the responsibles show. Under `periods:write` alone a write of the list answers `200` and stores nothing: write it with a key that reaches the agents as well.

### The periods of an order

A trade order and each of its rows read the periods they fall in, in two read-only members that are not in a plain read:

| Member | What it is |
|---|---|
| `supplierPeriods` | "The seller's periods that the rows fall in: for each row the period that holds its product and whose sales window covers the time of the order." |
| `customerPeriods` | "The buyer's periods that the rows fall in: for each row the period that holds its product and whose purchase window covers the time of the order." |

A row falls in a period when the period lists the row's product in `products`, or a product group the product is in, belongs to the seller or to an organization above it (its `node`), and its sales window covers the time of the order. This is decided when the row is made, against the windows as they were then: moving a window later changes no order.

```bash
GET /v1/trade-orders/com.example.orderId=ORD-001~just(supplierPeriods,customerPeriods)
```

`200`:

```json
{"@type": "trade order", "supplierPeriods": [{"@type": "campaign", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.periodId": "WINTER"}, "name": "Winter sale", "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "STORE-001"}, "name": "City store"}, "purchaseWindow": {"@type": "period purchase window", "identifiers": {"@type": "common identifiers", "key": "<key>"}}, "salesWindow": {"@type": "period sales window", "identifiers": {"@type": "common identifiers", "key": "<key>"}, "start": "2026-12-15T00:00:00.000Z", "end": "2027-01-15T00:00:00.000Z"}}], "customerPeriods": []}
```

```bash
# The orders that fell in a period
GET /v1/trade-orders~where(supplierPeriods/com.example.periodId=WINTER)
```

An order made when the sales window does not cover its time reads `"supplierPeriods": []`. Seeing the periods takes `periods:read` beside the order's scope: under `orders.sales:read` alone the lists read `[]`.

---

## Trade Rules

Trade rules define discounting and pricing logic.

**Concept focus:** This section covers how trade rules behave (discount types, phases, and pricing logic). Use your tenant's `/api-docs` for the canonical endpoint list.

### Validity Window (`time`)

Discount rules and surcharge rules — `/v1/discount-rules`, `/v1/surcharge-rules` — share the same optional `time` member: the period during which the rule is eligible to fire.

```bash
POST /v1/discount-rules
{
  "identifiers": {"com.example.discountRuleId": "spring-sale"},
  "time": {"start": "2026-03-01T00:00:00", "end": "2026-05-31T23:59:59"},
  "items": { ... },
  "effects": [ ... ]
}
```

Both bounds are optional. A rule with no `time` at all — or with one bound left unset — is unbounded in that direction.

> **Not the same as a price's `from` / `to`.** Those bound an individual price; `time` bounds a *rule*. See [Working with Prices → Validity Periods](working-with/prices.md#validity-periods).

The rules below are the shared start/end-pair contract described under [Validity Windows](#validity-windows), stated here in terms of `time`.

#### Merge semantics on `PATCH` and `PUT`

| In the payload | Result |
|----------------|--------|
| Bound present with a value | Set to that value |
| Bound absent | Keeps its stored value |
| Bound present as `null` | Cleared — open-ended in that direction |

Validation always runs against the **resulting** window (what you sent, merged over what was stored), and the resulting `end` must not be earlier than the resulting `start`: an earlier `end` is `400` `The end date, if specified, must be greater than the start date.`, and an `end` equal to the `start` is stored.

#### Send both bounds together when moving a window

A payload carrying `start` and `end` in the same request is validated and applied **as a whole**, so a rule can be moved to a period that lies entirely after its current one in a single call:

```bash
# Currently valid 2026-03-01 → 2026-05-31; move the whole window to the autumn
PATCH /v1/discount-rules/com.example.discountRuleId=spring-sale
{"time": {"start": "2026-09-01T00:00:00", "end": "2026-11-30T23:59:59"}}
```

The new `start` (September) is later than the *stored* `end` (May), but that combination is never the resulting window, so the request succeeds. Patching `end` first and `start` second, in two requests, works too.

#### Clearing a bound

```bash
# Drop the expiry; the rule runs indefinitely from its existing start
PATCH /v1/discount-rules/com.example.discountRuleId=spring-sale
{"time": {"end": null}}
```

#### Invalid windows

A resulting window whose `end` is earlier than its `start` is rejected with **`400`** and the message:

```
The end date, if specified, must be greater than the start date.
```

The rule is left untouched. This covers the single-bound case too: patching only `start` to a date after the stored `end` inverts the window and fails. When you are moving a bound past its stored counterpart, send both bounds. See [gotcha 27](common-gotchas.md#27-patching-one-validity-window-bound-can-invert-the-window).

### Manual Discount Types

| `@type` | Member |
|------|-------------|
| `percentage manual discount` | `percentage`, from 0 to 100 |
| `fixed reduction manual discount` | `amount`, taken off |
| `fixed price manual discount` | `amount`, the price of the line |

The name is the `@type` of the discount; each type has a collection of its own beside `/v1/manual-discounts`.

---

## Prices and Currencies

### Price Fields

| Field | Required | Default | Description |
|-------|----------|---------|-------------|
| `identifiers` | Yes | - | Price identifiers |
| `amount` | No | `0` | Price amount (string for precision) |
| `currency` | No | `USD` | Currency reference |
| `sellers` | No | `[]` | Selling agents (company or store) |
| `buyers` | No | `[]` | Buying agents eligible for this price |
| `from` | No | none (no bound; `null` in a read) | Validity start date |
| `to` | No | none (no bound; `null` in a read) | Validity end date |
| `products` | No | - | Products this price applies to |
| `open` | No | - | Whether the price is open (set when sold) |

> **Note:** While `sellers`, `buyers`, `from`, and `to` are listed as essential fields in the schema (meaning they're always returned in responses), they have sensible defaults when creating prices:
> - Empty `sellers`/`buyers` arrays mean the price applies to all agents
> - A price without `from` and `to` has no bound: it is valid at any time
>
> For scoped pricing (wholesale vs retail, store-specific), explicitly specify `buyers` and `sellers`.

`from` and `to` follow the shared start/end-pair contract — see [Validity Windows](#validity-windows) for merge semantics, moving a window in one call, and the `400` on an inverted window.

### Sub-Collections

```bash
# Prices for a specific product
GET /products/{id}/prices

# Product with prices expanded
GET /products/{id}~with(prices)
```

### Currencies

Currencies are resources at `/currencies`:

```bash
GET /currencies
GET /currencies/currencyCode=SEK
```

---

## Stock Management

### Stock Places

Stock places represent physical or logical storage locations.

| Member | Description |
|--------|-------------|
| `owner` | Agent owning the stock place |
| `effectiveAddress` | Computed address (read-only) |
| `parent` / `children` | Hierarchical structure |
| `entries` | Current stock levels |
| `transactions` | Stock transaction history |

### Stock Transactions

```bash
# Transactions at a stock place
GET /stock-places/{id}/transactions
```

Transactions support positive, negative, and zero quantities with product and stock place references.

### Stock Adjustment Reasons

Adjustment reasons are managed at `/stock-adjustment-reasons`.

### Agent Stock Roots

Agents expose their stock places via `stockRoots`:

```bash
GET /companies/{id}~with(stockRoots)
GET /stores/{id}~with(stockRoots)
```

---

## Receipts

Receipts are read-only records of POS transactions.

### Read-Only Nature

Receipts are primarily read-only after creation. Use projections and ordering to query:

```bash
# Recent receipts ordered by timestamp
GET /receipts~orderBy(timestamp:desc)~take(20)

# Receipts with an expansion (the items and the payments are in the plain read)
GET /receipts~with(vatGroups)~take(10)
```

### Date-Indexed Access

Use `/receipts/after/` and `/receipts/before/` for efficient date queries. These endpoints accept an ISO 8601 timestamp (recommended) and the day-month-year form without weekday and comma (`01%20Jan%202024%2000:00:00%20GMT`); a time that holds a comma is not read:

```bash
# Receipts after a time (ISO 8601 recommended)
GET /receipts/after/2024-12-01T00:00:00Z

# Receipts before a time
GET /receipts/before/2024-12-31T23:59:59Z

# Chain with operators for additional filtering
GET /receipts/after/2024-12-01T00:00:00Z~take(100)

# The last 24 hours, counted
GET /receipts/after/-=24~count
```

> **Note:** Any date-time text is taken; one that cannot be read answers `200` `null`. Relative shorthand like `-=24` (24 hours back) is accepted; ISO 8601 is still recommended for clarity. A receipt's route goes by its creation time only: `GET /v1/receipts/after(modify)/<time>` answers `404` with the `details` `Supported modes: create`. Combined ranges are not supported via chained paths. For a time range, chain operators:

```bash
GET /receipts~where(timestamp>=2024-12-01T00:00:00Z)~where(timestamp<=2024-12-31T23:59:59Z)~orderBy(timestamp:desc)
```

---

## Shipments

A shipment order is read over the API; `release` is its one action and changes nothing on the shipment orders that exist. `tryFulfill` on an order makes none; an order's fulfillment is read from its `status` and `statusDetails`.

**Concept focus:** This section covers how shipments behave (orders, records, items, and delivery terms). Use your tenant's `/api-docs` for the canonical endpoint list.

### Sub-Collections

```bash
# Items in a shipment order
GET /shipment-orders/{id}/items
```

### Linking

Shipment records can link back to shipment orders. Delivery terms are classified by their Incoterm code — but that code *is* the term's type rather than a label on it, so it decides which collection the term lives in. See [Incoterms](working-with/stock.md#incotermcode-is-the-type-not-a-label).

---

## Payments and POS

### Payment Methods

| Member | Description |
|--------|-------------|
| `supportsIncoming` | Accepts incoming payments |
| `supportsOutgoing` | Supports outgoing payments |
| `supportsReversal` | Supports reversal transactions |
| `requiresTerminal` | Requires a payment terminal |
| `requiresSpecification` | Requires additional specification |
| `consumerFriendlyTitle` | Display title |
| `consumerFriendlyBanner` | Display banner |

### Payment Orders

| Member | Description |
|--------|-------------|
| `limitAmount` | The most the payment order may take. Read-only. The amount of one payment is `amount` on each element of `records` |
| `authorizedAmount`, `debitedAmount`, `creditedAmount`, `annulledAmount` | What was authorized, debited, credited and annulled. Read-only, not in a plain read |
| `status` | A list of `Authorized`, `Debited`, `Annulled`, `Credited`. Read-only |
| `currency` | Payment currency |
| `method` | Payment method |
| `payer` / `payee` | Payment parties |

Sub-collection: `/payment-orders/{id}/records`

### POS Terminals

| Member | Description |
|--------|-------------|
| `identifiers.posTerminalName` | The terminal's name, in its `identifiers` (required on create). `posPrefix` is a member: three upper-case letters that head its receipt numbers |
| `associatedNode` | Associated **agent** (store or company) |
| `status` | Terminal status |
| `profile` | Linked POS profile |
| `receiptSequence` | Receipt sequence serial |
| `assignedDevice` | Assigned device |
| `labels` | Assigned labels |
| `receiptPrinter` | Receipt printer |
| `receiptTemplate` | Receipt template |
| `emailReceiptTemplate` | Email receipt template |
| `slipTemplate` | Slip template |
| `pickingOrderTemplate` | Picking order template |

> **Important:** `associatedNode` should reference an agent (store or company). If you supply a non-agent identifier, the terminal still creates but `associatedNode` resolves to `null` (no match).

### POS Resources

POS resources include terminals, profiles, functions, devices, and printers. Use your tenant's `/api-docs` for the canonical endpoint list.

Device roles, device permissions and device role assignments are collections of their own under the `admin` scope — `/v1/device-roles`, `/v1/device-permissions`, `/v1/device-role-assignments` — mirroring the user-role resources; see [POS Examples → Device Roles](../guide/examples/pos.md#device-roles). Reports are collections of their own too: `/v1/z-reports`, `/v1/x-reports` and `/v1/pos-audit-reports` ([POS Audit](pos-audit.md)), `/v1/cash-register-reports` ([Cash](cash.md#cash-register-reports)) and `/v1/period-reports` ([Sales Reports](sales-reports.md#period-reports)).

---

## Users and Credentials

Full coverage lives on three dedicated pages — [Users](users.md), [Credentials](credentials.md) and [Roles, Permissions and Assignments](user-roles.md) — with an end-to-end walkthrough in [Provisioning Users and Access](../guide/provisioning-users.md). What follows is the shape of the resources.

> **Writes here need the `admin` scope.** `users:read` is read-only and there is no `users:write`. See [Users → Scopes](users.md#scopes).

### User Resources

| Member | Description | Write Semantics |
|--------|-------------|-----------------|
| `agent` | Linked agent reference | Settable |
| `inactive` | Deactivation flag. Not in a plain read; `true` under `~with(inactive)` on a deactivated user | Settable |
| `labels` | Assigned labels | Add/remove |
| `roleAssignments` | Role assignments | Add/remove |
| `config` | User configuration: `darkModeActive`, and `preferredLocale` as a locale tag (`sv-se`, `en-US`; `sv_SE` is `400 failed coercion`). Stored on create and on a `PATCH` of a user that has none | Settable |
| `posMode` | POS mode flag | Settable |
| `hidden` | Advisory flag; collection reads do not filter on it | Settable |

> **Note:** Users do not have a `name` field. The user's display name comes from their linked `agent`.

> **`roleAssignments`, `pinCredentials`, `scanTokenCredentials`, `oidcGenericCredentials`, `inactive`, `hidden`, `labels`, `config` and `posMode` are not in the default representation.** Ask for them with `~with(...)` or `~withAll` — see [gotcha 34](common-gotchas.md#34-roleassignments-is-missing-from-the-default-user-representation).

```bash
# User by key
GET /users/key={userKey}

# User with agent expanded
GET /users/key={userKey}~with(agent)

# Everything, including roles
GET /users/key={userKey}~withAll
```

### Credentials Sub-Collections

Each is also a root collection in its own right, addressable directly — `/v1/local-credentials/email=ada@example.com`. The root collection reads, changes and deletes a record that exists; it does not create one. A new record written at a root credential collection is refused with `400` `… are created under their user: PUT /v1/users/<user>/<sub-collection>/<identifier>.` — see [Credentials → Addressing a Credential](credentials.md#addressing-a-credential).

| Sub-Collection | Root collection | Identified by | Secret |
|----------------|-----------------|---------------|--------|
| `localCredentials` | `/v1/local-credentials` | `email` and/or `username` | `password` |
| `retailCredentials` | `/v1/retail-credentials` | `username` | — (Heads Retail holds it) |
| `pinCredentials` | `/v1/pin-credentials` | your own identifiers | `pin` |
| `scanTokenCredentials` | `/v1/scan-token-credentials` | your own identifiers | `token` |
| `apikeyCredentials` | `/v1/apikey-credentials` | your own identifiers | `apiKey` |
| `bankIDCredentials` | `/v1/bankid-credentials` | `personalNumber` | — |
| `mobileCredentials` | `/v1/mobile-credentials` | `phoneNumber` | — |
| `entraIdCredentials` | `/v1/entraid-credentials` | `subject`, `objectId` | — |
| `oidcGenericCredentials` | `/v1/oidc-generic-credentials` | `subject` | — |
| `oauth2Clients` | `/v1/oauth2-clients` | `clientID` | `secret` |

> **Secrets are write-only.** Reads return the fixed placeholder `"********"`, and that placeholder written back changes nothing: a secret that is set is kept, and one that is not stays empty. Send the value to set a secret and `null` to clear it — see [gotcha 33](common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing) and [Credentials](credentials.md#secrets-go-in-they-never-come-out).

### Roles and Permissions

```bash
# Role assignments for a user
GET /users/{id}/roleAssignments

# Available user roles, with their permissions expanded
GET /user-roles~with(permissions)

# Permissions collection
GET /user-permissions

# Every assignment in the tenant
GET /user-role-assignments
```

Roles and permissions govern what a signed-in user can do in the CommerceOS applications. They do **not** govern API access — that is set by the `scopes` on the credential making the request. See [Roles → What roles do not control](user-roles.md#what-roles-do-not-control).
