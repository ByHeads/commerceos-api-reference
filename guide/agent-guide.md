# CommerceOS API Usage Guide

A contextual usage guide for developers and AI agents working with the CommerceOS ERP/POS API.

---

## Table of Contents

1. [Purpose and Scope](#1-purpose-and-scope)
2. [First 30 Minutes Quickstart](#2-first-30-minutes-quickstart)
3. [Common Task Recipes](#3-common-task-recipes)
4. [Data Modeling Tips](#4-data-modeling-tips)
5. [Operator Usage Cheat Sheet](#5-operator-usage-cheat-sheet)
6. [Finder Patterns and Body Indicators](#6-finder-patterns-and-body-indicators)
7. [Content Negotiation and Export](#7-content-negotiation-and-export)
8. [Troubleshooting: When Things Go Wrong](#8-troubleshooting-when-things-go-wrong)
9. [Glossary](#9-glossary)
10. [Common Identifier Patterns](#10-common-identifier-patterns)

---

## 1. Purpose and Scope

### What This Document Is

This is a **contextual usage guide** designed to answer real "how do I..." questions when working with the CommerceOS API. It focuses on:

- Decision trees for choosing the right approach
- Complete workflows for common tasks
- Common pitfalls and how to avoid them
- Troubleshooting guidance for errors

### How to Use This Document

**For AI Agents:**
1. **"How do I..."** → Section 3 (Task Recipes)
2. **"What's wrong with..."** → Section 8 (Troubleshooting)
3. **"What operator..."** → Section 5 (Operator Cheat Sheet)
4. **"How do I query..."** → Section 6 (Finder Patterns)
5. **"What format..."** → Section 7 (Content Negotiation)
6. **"What does X mean..."** → Section 9 (Glossary)

**For Humans:**
Start with the Quickstart (Section 2), then jump to Task Recipes (Section 3) for specific workflows.

### Document Links

| Need | Document |
|------|----------|
| Full endpoint reference | OpenAPI: `/openapi/spec.json` |
| Operator behavior details | [Operators Reference](../reference/operators.md) |
| Mapped type syntax | [Mapped Types Reference](../reference/mapped-types.md) |
| Curl examples | [Examples](./examples.md) |

---

## 2. First 30 Minutes Quickstart

### 2.1 Base URL and Environment

**Base URL:**
```
https://example.app.heads.com/api/v1
```

**Health Check:**
```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/void"
```

A successful response confirms the API is running and your authentication works.

### 2.2 Authentication

#### Option A: API Key (Development)

The simplest method:

```bash
# Via Basic Auth (recommended - password only, empty username)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents"

# Via header
curl -H "X-Api-Key: banana" "https://example.app.heads.com/api/v1/agents"
```

#### Option B: OAuth 2.0 (Production)

For production systems using client credentials:

```bash
# 1. Get token
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&client_id=YOUR_ID&client_secret=YOUR_SECRET"

# 2. Use token
curl -H "Authorization: Bearer YOUR_TOKEN" "https://example.app.heads.com/api/v1/agents"
```

#### When to Use Which

| Scenario | Method |
|----------|--------|
| Scripts and tools | API Key |
| CI/CD pipelines | API Key or OAuth2 |
| Production integrations | OAuth2 |

### 2.3 Error Response Decoding

All error responses include an `Error-Info` header and a JSON body. Recognized errors carry an `@type` discriminator, a general `error` message and an occurrence-specific `details` message:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "No included items. An order must have at least one order item"
}
```

A `500` carries the same three members: `"@type": "internal error"`, `"error": "Internal server error."` and a `details` text:

```json
{
  "@type": "internal error",
  "error": "Internal server error.",
  "details": "Record creation requires either a parent or a timestamp."
}
```

**Response headers:**
- `Error-Info`: Contains machine-readable error info (present for both known and unknown errors), as compact single-line JSON, identical on every content type. It has no length limit: an error that quotes a refused value of 20,000 characters has a header that long. Node drops an answer whose headers pass 16 kB (`fetch` throws with `cause.code` `UND_ERR_HEADERS_OVERFLOW`, `node:http` gives `HPE_HEADER_OVERFLOW`), with no status and no body. Read errors from the body, and treat a header overflow as a refused request — see [Error response framing](../reference/overview.md#error-response-framing)
- `Content-Type`: always present on an error response — `application/x-ndjson` if you asked for NDJSON, `application/json` otherwise

**The body is the same document whatever you asked for; only its framing follows `Accept`.** Request `application/x-ndjson` and the error arrives as a single newline-terminated line, so it parses as one more record of the stream you were already reading — which also means a client that `jq`s every line will happily parse an error as data. Check the status code. Every other content type, `text/csv` and `application/sql` included, gets the indented JSON form: errors are never rendered as CSV or SQL rows. See [Error response framing](../reference/overview.md#error-response-framing).

**Quick Reference:**

| Status | Meaning | Common Cause |
|--------|---------|--------------|
| 400 | Bad Request | Missing required field, invalid data format, or a bad value on an `Accept` parameter |
| 401 | Unauthorized | Missing or invalid authentication |
| 403 | Forbidden | A request your key's scopes reach but do not allow, on the configuration store under `/v1/context`, a config panel, a key-value store or an EPI configuration; the personal data export under a key that lacks a scope it needs. The body carries `"@type": "forbidden"` and `authorizedScopes` |
| 404 | Not Found | Wrong endpoint path, resource doesn't exist, or your key's scopes do not reach it |
| 409 | Conflict | The write is refused by the state of the resource (`state conflict`; `details` names the reason), a `POST` of one object whose identifier exists (`conflict`; [one object or a list](../reference/overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates)), or an identifier value that two objects carry (`failed indexing`). An assertion sent to `/v1/assert` that does not hold answers `409` too |
| 500 | Server Error | A fault of the server. The body is an `internal error` with a `details` text: report it with the request |

**A missing scope hides in this table rather than appearing in it.** A collection raises no permission error — a `403` comes from the configuration store under `/v1/context`, config panels, key-value stores, EPI configurations and the personal data export — so a collection your key does not reach is simply absent and answers `404`, and a write that lands on a read-only resource answers `200` and persists nothing. Before you debug either one, ask the key what it holds:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/scopes"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/scopes~where(\$this=products:write)"
```

See [Checking what a key can do](../reference/overview.md#checking-what-a-key-can-do-v1scopes) and [gotcha 41](../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

### 2.4 Pagination Basics

**Using Operators (Recommended):**
```bash
# First 10 results
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~take(10)"

# Skip 20, take next 10
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~skip(20)~take(10)"
```

**Using Query Parameters:**
```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products?limit=10&offset=20"
```

A plain `~skip(N)~take(M)` (equivalently `?offset=N&limit=M`) steps over the skipped records without building them, so an offset page costs about what its own page size costs. Three things written ahead of the skip take that away: a `~where` (the skip is then counting *matches*, so earlier records have to be read), a `~orderBy` (a sort reads everything first), and a projection such as `~just(...)` (it is applied to the skipped records too). Either way the request still walks N + M records, so deep offsets remain expensive; use a cursor or a time window for whole-collection walks.

The projection case is the one to watch, because `?fields=` always lands ahead of the skip and there is no query-parameter spelling that moves it:

```bash
# Full cost - ~just(name) is applied to all 1010 records
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people?fields=name&offset=1000&limit=10"

# Same response, cheap - the projection is applied to the ten returned
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people~skip(1000)~take(10)~just(name)"
```

See [`reference/operators.md`](../reference/operators.md#a-skip-is-only-cheap-while-nothing-filters-sorts-or-projects-before-it).

**Using a Cursor (for whole-collection walks):**
```bash
# First page - BOTH limit and orderby are required, and the sort field must hold
# a single value that is unique and always populated. Omit limit and you get the
# whole collection with no pagination headers, so the walk can never start.
curl -X GET -u ":banana" -D - "https://example.app.heads.com/api/v1/products?limit=100&orderby=identifiers/key"

# Follow X-Cursor-Next from the response headers; send the same limit every time
curl -X GET -u ":banana" -D - "https://example.app.heads.com/api/v1/products?limit=100&orderby=identifiers/key&after=<token>"
```

Cursor pages stay stable while the collection is being written to, and don't slow down as you go deeper. Loop on the
presence of `X-Cursor-Next`, not on `X-Has-More` — `X-Has-More: true` with no cursor header means the walk *cannot*
continue, and it is an error rather than the end of the collection. Seven more things to watch: `limit` is required on
every request; sorting on a non-unique field (e.g. `status`) stops the walk rather than skipping items, usually on
page one, so check how much you got back; sorting `:desc` on a field that is sometimes empty reports
`X-Has-More: false` without the items it never reached; a sort value of digits only can end the walk early with
`X-Has-More: false` too, so when the sort member can hold a value of digits only, check a finished walk against
`~count`; a sort field holding a list, an object or a boolean is
a `400` on the first request (sort on `identifiers/key`, never on `identifiers`); streamed responses never emit the
cursor headers; and a `fields=` projection can be as narrow as you like — because that is the one spelling the API
adds the sort value to for you, so prefer `fields=` on a request you intend to paginate. Without
it (`~just(name)` alone) the cursor is minted only if the sort value can be read from what you rendered. See
[`reference/pagination.md`](../reference/pagination.md#cursor-pagination).

One more thing about the request itself: `limit`, `orderby`, `offset`, `after` and `format` may each be given only
once. A repeat is a `400` naming the parameter — see
[Repeated Query Parameters](../reference/pagination.md#repeated-query-parameters). Repeated `fields` and repeated
filters are fine.

**Important:** There is no `totalCount` in list responses. To count items:
```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~count"
```

---

## 3. Common Task Recipes

### 3.1 Stock Adjustment with IMEI Tracking

**When to use:** Receiving tracked devices, returns, damage recording

**Prerequisites:**
- Stock place exists with an owner
- Stock adjustment reason exists
- Product supports instance tracking (for IMEI-based adjustments)

**Step 1: Verify stock place exists and has owner**
```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.placeId=WAREHOUSE-001~with(owner)"
```

**Step 2: Verify adjustment reason exists**
```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons"
```

Use the identifier of a reason the list answers. An identifier that no stock adjustment reason carries is not refused: the adjustment answers `201`, a reason with that identifier and no name or direction is created, and the row reads `"direction": "Increase"`.

**Step 3: Create the adjustment**
```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '{
    "timestamp": "2025-12-20T10:00:00Z",
    "items": [{
      "product": {"identifiers": {"com.example.sku": "IPHONE-15"}},
      "place": {"identifiers": {"com.example.placeId": "WAREHOUSE-001"}},
      "reason": {"identifiers": {"com.example.reasonId": "returned"}},
      "quantity": 1,
      "productInstances": [{"serialNumber": "352916109123456"}]
    }]
  }'
```

**Scope:** `stock:write`.

**Common Errors:**

| Error | Cause | Fix |
|-------|-------|-----|
| "Could not determine owner for stock adjustment, please specify an owner manually or use a root place." | Stock place has no owner | Add owner via `PUT /stock-places/{id}` |
| "Timestamp is required" | Missing timestamp | Add ISO 8601 timestamp |
| "Items are required" | Empty items array | Add at least one item |

---

### 3.2 Trade Order Creation (Sales Order)

**When to use:** Customer places order, B2B sales, reservations

**Scope:** `orders.sales:write`, with the scopes that reach the agents, products and currencies the order names.

**Decision Tree: What fields do I need?**

```
Creating order?
├── Required (always):
│   ├── supplier (agent selling)
│   ├── customer (agent buying)
│   ├── sellers (array of selling agents - usually stores)
│   ├── currency
│   └── items (at least 1)
│
└── For each item:
    ├── product (required)
    └── Either:
        ├── quantity (for non-tracked products)
        └── OR instances (for tracked devices/plans)
            ├── {imei: "..."} for MobileDevice
            └── {phoneImei: "..."} for MobilePlan (links to device in same order)
```

**Create order with quantity-based items:**

> `com.heads.id=ourcompany` stands for your own company. Read its identifiers with
> `GET /v1/company~just(identifiers,name)` and use one of them. The read takes `org:read` and answers
> the company the key is bound to. A key bound to a store, or to no organization, reads `null` there,
> and a store's key does not read its company at `GET /v1/store` either: the identifier then comes from
> whoever holds a key bound to the company. `com.heads.id=store1` stands for a store of your own.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.orderId": "ORD-2024-001"},
    "supplier": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
    "sellers": [{"identifiers": {"com.heads.id": "store1"}}],
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "PRODUCT-001"}},
        "quantity": 2
      }
    ]
  }'
```

**Order Status Progression:**
```
(created with reservedUntil) → Reserved
New|Reserved → (tryApprove) → Committed
Committed → (tryCancel) → Cancelled
Committed → (tryFulfill) → Fulfilled
```

`reservedUntil` is sent in the request that creates the order, and the order then reads `Reserved` from the start. Written to an order that exists, it answers `200`, the order stays `New`, and the member reads `null`.

> **Note:** Trade orders use a status array (not a single value). Common statuses include: `New`, `Reserved`, `Unreserved`, `Committed`, `Fulfilled`, `Cancelled`, and return-related statuses. The `tryApprove` action commits the order; there is no `Shipped` or `Completed` status. A fulfilled order reads `Fulfilled`; `tryFulfill` creates no shipment order, so follow the order's `status` and `statusDetails`.

**Required Fields:**
- `items` must be non-empty (at least 1 item required)
- `sellers` must be non-empty (at least 1 seller required)

**Product Identifiers:**

Product identifiers require a **fully qualified namespace**. A bare key is not always refused: `sku`, `gtin`, `name` and `key` answer `400`; `id`, `url` and `code` answer `200`, the identifier is dropped, and each repeat makes one more product with no identifier. Use a namespaced key:

```bash
# WRONG - bare key
{"product": {"identifiers": {"sku": "PHONE-001"}}}

# RIGHT - namespaced key
{"product": {"identifiers": {"com.example.sku": "PHONE-001"}}}
```

**Instance Tracking (for serialized products):**

For serialized products (devices, SIM cards), use `instances` instead of `quantity`:

```bash
# MobileDevice with IMEI
{
  "product": {"identifiers": {"com.example.sku": "PHONE-001"}},
  "instances": [{"imei": "352916109123456"}]
}

# MobilePlan referencing device in same order
{
  "product": {"identifiers": {"com.example.sku": "PLAN-001"}},
  "instances": [{"phoneImei": "352916109123456"}]
}
```

**Order matters:** A MobilePlan item with `phoneImei` must reference an IMEI from a MobileDevice item that appears earlier in the items array. Write the device line with `instances` when a plan refers to it: a plan's `phoneImei` does not find a device line written with `productInstances`, and the order is refused with `400` `Invalid phone reference with IMEI <imei>. A mobile device order item with this IMEI must be included before the mobile plan referencing it`. A device line that no plan refers to can be written either way.

> **Tip:** Products need the correct `instanceType` set during product creation (not on the order).

**Expansions:**
- `~with(manualDiscounts)` - Manual discounts applied to order
- `~with(payments)` - Payment records for this order
- Item-level: `discountable` flag indicates if item accepts discounts

---

### 3.3 Payment Order Creation

**When to use:** Recording payment for trade order

**Scope:** the scopes of [recipe 3.2](#32-trade-order-creation-sales-order).

**Before the request:** the order must be approved (`{"actions": {"tryApprove": true}}`, the order reads `Committed`) or `Reserved` (created with `reservedUntil`). A `createPayment` on an order that is still `New` answers `200` and records a payment order that is not settled against the order: the order's `payments` stays `[]` (an `amount` above the amount of the listed lines is refused with `400` on a `New` order too). The `transactionId` it was sent with cannot be used again for the order: a second `createPayment` with the same `transactionId`, sent after the approval, answers `200` and adds nothing either. Send a new `transactionId`, and read `payments` and `balanceAmount` back after every payment.

**Via Trade Order Actions (Recommended):**

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-2024-001" \
  -H "Content-Type: application/json" \
  -d '{
    "actions": {
      "createPayment": {
        "transactionId": "TXN-2024-001",
        "timestamp": "2025-12-20T14:30:00Z",
        "method": {"identifiers": {"methodId": "com.heads.cash"}},
        "currency": {"identifiers": {"currencyCode": "SEK"}}
      }
    }
  }'
```

**Required Fields:**

| Field | Required | Notes |
|-------|----------|-------|
| `transactionId` | Yes | Unique payment identifier |
| `timestamp` | Yes | ISO 8601 timestamp |
| `method` | Yes | Payment method (must not have integration) |
| `currency` | Yes | Currency for the payment |
| `amount` | No | Defaults to what is still owed on the listed items, or on the whole order; an amount beyond that is refused with `400` |
| `items` | No | Defaults to all order items |

> **Important:** The `currency` field is required. Omitting it results in a "Currency not found" error.

---

### 3.4 Receipt Creation and Querying

**When to use:** POS transactions, sales records

**Creating (Importing) a Receipt:**

Receipt creation is used for importing receipt data from external systems. All fields below are required but `payments`.

**Scope:** `POST /v1/receipts` takes `receipts:write`. Under `retail:write` the receipts are read-only; what a write there answers is in [gotcha 41](../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

**Before the request:** the `posTerminal` must exist and belong to the `seller`, and the seller must be under VAT rules (have a country a VAT rule covers).

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/receipts" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"receiptID": "RCP-2024-00001"},
    "prefix": "RCP",
    "ordinal": 1,
    "timestamp": "2025-12-20T10:00:00Z",
    "seller": {"identifiers": {"com.heads.id": "store1"}},
    "buyer": {"identifiers": {"com.example.customerId": "CUST-001"}},
    "posTerminal": {"identifiers": {"posTerminalName": "Kassa 1"}},
    "currencyCode": "SEK",
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "PRODUCT-001"}},
        "quantity": 1,
        "unitAmount": 159.20
      }
    ],
    "payments": [
      {
        "method": "com.heads.cash",
        "amount": 199.00,
        "consumerPrintout": "CASH PAYMENT\nAmount: 199.00 SEK",
        "merchantPrintout": "CASH PAYMENT\nAmount: 199.00 SEK\nKeep this receipt"
      }
    ]
  }'
```

**Receipt Fields:**
- `identifiers.receiptID` - Unique receipt identifier
- `prefix` - Receipt number prefix
- `ordinal` - Receipt sequence number
- `timestamp` - ISO 8601 timestamp for the receipt
- `seller` - Selling agent (store)
- `buyer` - Buying agent (customer)
- `posTerminal` - POS terminal reference
- `currencyCode` - Currency code (e.g., "SEK")
- `items` - At least one item
- `payments` - the payments; a receipt without any is stored with `payments` `[]`

**What the import answers:**

| Body | Answer |
|------|--------|
| Whole | `201` |
| Without `payments` | `201`; the receipt reads `"payments": []` |
| Without `posTerminal` | `400` `Missing or invalid member 'posTerminal' of the input object. Expected object of type POS terminal` |
| Without `currencyCode` | `400` `Could not establish an identity of type currency from {"identifiers":{}}` |
| Without `prefix` | `400` `Missing or invalid prefix. Expected a string` |
| Without `ordinal` | `400` `Missing or invalid ordinal. Expected a number` |
| Without `buyer` | `400` `Missing or invalid member 'buyer' of the input object. Expected object of type agent` |
| Without `timestamp` | `500` `internal error` with `details` `Record creation requires either a parent or a timestamp.`; nothing is stored |
| A `posTerminal` reference to a name no terminal has | `400` `Missing or invalid member 'associatedNode' …` |
| A `posTerminal` of another store than the seller | `500` `internal error` with `details` `POS terminal must be in the designated site.`; nothing is stored |
| A seller without a country, or a product without a VAT class | `400` `No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.` |

**Item Fields:**
- `product` - Product reference (required)
- `quantity` - Number of items
- `unitAmount` - Unit price (VAT-exclusive)
- `discounts` - line discounts (optional)

**Payment Fields:**
- `method` - Payment method ID string (e.g., `"com.heads.cash"`)
- `amount` - Payment amount (positive for payment, negative for refund)
- `consumerPrintout` - Receipt text for the consumer (required on create)
- `merchantPrintout` - Receipt text for the merchant (required on create)

**Querying Receipts:**

| Need | Query |
|------|-------|
| Last 24 hours | `/receipts/after/-=24` |
| Last 7 days | `/receipts/after/-=168` |
| Last 30 minutes | `/receipts/after/-=0:30` |
| After specific time | `/receipts/after/2024-12-01T00:00:00Z` |
| Before specific time | `/receipts/before/2024-12-31T23:59:59Z` |
| Date range | `/receipts~where(timestamp>2024-12-01T00:00:00Z,timestamp<2024-12-31T23:59:59Z)` |
| With item count | `/receipts~with(items/count)` |

> **Important:** The `/receipts/after/` and `/receipts/before/` endpoints cannot be chained together (e.g., `/receipts/after/{ts}/before/{ts}` is not supported). For date ranges, use `~where` with multiple timestamp conditions.

**Performance Tip:** The `/receipts/after/` and `/receipts/before/` endpoints use database indexes and are recommended for time-based queries. Relative date syntax (`-=24`, `-=0:30`) is supported.

---

### 3.5 User and Role Setup

**When to use:** Onboarding employees, access control

> **Needs the scopes `supply-chains:write` and `admin`.** There is no `users:write` — `users:read` is read-only. The full flow (person → user → credentials → permissions → role → assignment) is walked through in [Provisioning Users and Access](provisioning-users.md), with reference material in [Users](../reference/users.md), [Credentials](../reference/credentials.md) and [Roles, Permissions and Assignments](../reference/user-roles.md).

**Create User:**

Users must be linked to an existing agent (person). First create or identify the person, then create the user:

```bash
# Step 1: Create the person (if not exists)
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=PERSON-001" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.personId": "PERSON-001"},
    "givenName": "John",
    "familyName": "Cashier"
  }'

# Step 2: Create the user linked to the person
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.userId": "USER-001"},
    "agent": {"identifiers": {"com.example.personId": "PERSON-001"}}
  }'
```

> **Note:** Users do not have a `name` field. The user's display name comes from the linked agent (person).

**Assign Role to User:**

The role `cashier` and the store `com.heads.id=store1` exist before the request: an assignment that names a role or a store that does not exist creates it, a role without a name and permissions or an agent without a name (see [Role Assignments](../reference/user-roles.md#role-assignments)).

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/roleAssignments" \
  -H "Content-Type: application/json" \
  -d '{
    "role": {"identifiers": {"userRoleID": "cashier"}},
    "node": {"identifiers": {"com.heads.id": "store1"}}
  }'
```

> **Note:** Role assignments use `node` (not `scope`) to specify the organizational scope.

**Attach a credential** — the account cannot be signed in to until it has one:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/localCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"email": "john@example.com"}, "password": "Secret1!"}]'
```

**Verify:**

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001~withAll"
```

> **A plain `GET` on a user shows no roles.** `roleAssignments` is not in the default representation, nor are `pinCredentials`, `scanTokenCredentials`, `oidcGenericCredentials`, `inactive`, `hidden`, `labels`, `config` or `posMode`. Use `~withAll` or `~with(roleAssignments)`, or you will conclude a fully provisioned user has no access at all.
>
> **And the mask is not a value.** Secrets read back as `"********"`; that placeholder written back changes nothing, so a credentials record read and written back whole keeps its secret, and a record created with the placeholder has none. See [gotcha 33](../reference/common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing).

---

## 4. Data Modeling Tips

### 4.1 Identifiers and External IDs

Every resource has two types of identifiers:

**Internal Key (`identifiers.key`):**
- Auto-generated, immutable
- Format: hex string like `abc123def456`
- Use for stable references within the system

**External IDs:**
- User-defined, using reverse-domain notation
- Format: `com.example.<name>`
- Primary way to reference objects in integrations

**When to use key vs external ID:**

| Use Case | Use |
|----------|-----|
| Integrations with external systems | External ID |
| Internal references within API | Either |
| References that must hold on another installation | External ID |
| A reference inside one installation, read from an answer | Key |

### 4.2 Essential vs Non-Essential Fields

**Default responses include only essential fields.** Essential fields vary by type:

| Type | Essential Fields |
|------|-----------------|
| Products | `identifiers`, `name`, `gtin`, `status` |
| People | `identifiers`, `fullName`, `givenName`, `familyName`, `personalNumber` |
| Companies/Stores | `identifiers`, `name` |
| Trade Orders | `identifiers`, `timestamp`, `supplier`, `customer`, `currency`, `invoiceAddresses`, `deliveryAddresses`, `items`, `status`, `totalAmount`, `balanceAmount` |
| Receipts | `identifiers`, `checkoutId` (on a receipt a till made; an imported receipt, or a till receipt written before receipts carried the member, has no such key), `seller`, `buyer`, `timestamp`, `totalAmount`, `roundingAmount`, `items`, `payments`, `externalSettlements` |
| Users | `identifiers`, `agent`, and seven of the ten credential collections (`localCredentials`, `retailCredentials`, `bankIDCredentials`, `mobileCredentials`, `entraIdCredentials`, `oauth2Clients`, `apikeyCredentials`) — but **not** `roleAssignments`, `pinCredentials`, `scanTokenCredentials`, `oidcGenericCredentials`, `inactive`, `hidden`, `labels`, `config` or `posMode` |

> **Note:** Essential fields are defined per type in the schema. The list above shows common examples. Use `~withAll` to retrieve all fields, or consult the OpenAPI spec for the complete schema.

**To include more fields:**

| Need | Operator | Example |
|------|----------|---------|
| Specific fields | `~with(field1,field2)` | `~with(prices,categories)` |
| All fields | `~withAll` | `/products~withAll` |
| Only certain fields | `~just(field1,field2)` | `~just(name,identifiers)` |

### 4.3 Object References

When referencing another object, use the `identifiers` wrapper:

```json
{
  "product": {
    "identifiers": {"com.example.sku": "SKU-001"}
  }
}
```

**When `@type` is needed:**

`@type` is not needed to refer to an agent that exists. It decides the type of an agent that the reference creates: without it the new agent has no type and no name. A `@type` that does not fit the object found answers `400` `Invalid type annotation '<type>'. Type is not assignable to '<type>'`.

```json
{
  "customer": {
    "@type": "person",
    "identifiers": {"com.example.customerId": "CUST-001"}
  }
}
```

### 4.4 Write Semantics

| Method | Behavior |
|--------|----------|
| POST | A single object creates and answers `409` when the identifier exists; an array body matches each item by identifier and updates what it finds, so a bulk `POST` is safe to re-run |
| PUT | Upsert: creates, or writes the members sent and keeps the others; a list member that is sent is replaced |
| PATCH | Merge - update only specified fields |

### 4.5 Asking the API What It Holds

`~metadata` after any path describes what the path addresses: the type, its description, and for a type with members each member's type and description. It is the way for a tool or an agent to learn a resource from the API itself, without the OpenAPI document. It has no scope of its own: it describes what your key can address, and answers `404` for a path the key does not reach.

**A collection.** The answer names the type and lists every member of an element:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~metadata"
```

`200` (three of the 83 members shown):

```json
{
  "type": "products",
  "description": "A set of products",
  "members": {
    "name": { "type": "strict string?", "description": "The name of the product node", "examples": ["Explorer Gear"] },
    "status": { "type": "'Active', 'Inactive' or 'Pending'", "description": "The status of the product, indicating whether it is active, inactive, or pending" },
    "brand": { "type": "brand?", "description": "The brand of this product" }
  },
  "additionals": {
    "key": { "type": "namespaced key", "description": "The name of a dynamic property" },
    "value": { "type": "string, number, boolean, date-time or null", "description": "The value of the dynamic property" }
  }
}
```

`type` is written as the schema writes it: `"strict string?"` is a text that may be null, `"'Active', 'Inactive' or 'Pending'"` is one of three values, `"brand?"` is a reference to a brand. `additionals` says what a namespaced member (`com.example.custom`) may be. One object answers the same `members` under `"type": "product"`.

**A member.** Address it on an element, or read it out of the collection's answer:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/status~metadata"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~metadata/members/status"
```

Both answer `200`:

```json
{
  "type": "'Active', 'Inactive' or 'Pending'",
  "description": "The status of the product, indicating whether it is active, inactive, or pending"
}
```

A member typed with a concept (`.../brand~metadata`) is described with that concept's `members` when addressed on its own. A member the type does not declare is a `404` on an element (`.../nosuch~metadata`) and `null` in the collection's `members` (`~metadata/members/nosuch`): a quick check of a name before you filter or sort on it, because `~where` and `~orderBy` refuse a name no type declares.

**A config panel.** The answer comes from the panel's own schema, so a form can be built from it: each member's `type`, `description` and, where the schema has one, its localized `title`.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration~metadata"
```

`200`:

```json
{
  "type": "carrier configuration",
  "description": "A carrier integration's settings.",
  "members": {
    "apiKey": { "type": "secret?", "description": "The key the integration sends to the carrier." },
    "service": {
      "type": "'standard' or 'express'",
      "description": "The service level",
      "title": { "@type": "localized text", "en-US": "Service" }
    }
  }
}
```

A secret member says `"type": "secret?"`: render it as a password field, and expect `********` when you read its value. One member is at `.../configuration/service~metadata`, and an integration reads the same description through its own route, `/v1/context/com.example.carrier/service~metadata`.

The operator's full entry is in the [Operators Catalog](../reference/operators-catalog.md#metadata).

---

## 5. Operator Usage Cheat Sheet

### 5.1 Essential Operators

| Operator | Purpose | Example | Pitfall |
|----------|---------|---------|---------|
| `~where(cond)` | Filter | `~where(status=Active)` | In-memory filter, not indexed |
| `~take(N)` | Limit results | `~take(10)` | Put it **after** `~where`, never before |
| `~skip(N)` | Offset | `~skip(20)` | Combine with `~take` for pagination |
| `~orderBy(field)` | Sort ascending | `~orderBy(name)` | Collects ALL items before sorting |
| `~orderBy(field:desc)` | Sort descending | `~orderBy(name:desc)` | Same memory concern |
| `~first` | First element | `~first` | Returns `null` when empty, NOT `[]` |
| `~count` | Count elements | `~count` | Returns number, not object; always scans everything |
| `~with(field)` | Expand field | `~with(items)` | Multiple: `~with(a,b)` |
| `~just(fields)` | Project only | `~just(name,key:identifiers/key)` | Clears ALL other fields |
| `~map(type)` | Transform | `~map(com.heads.receipt-csv)` | **Only accepts mapped type names**, and the name needs a dot. `com.heads.receipt-csv` is there on a tenant set up with the default mapped types: `GET /v1/mapped-types/mappedTypeName=com.heads.receipt-csv` tells; `/v1/mapped-types` takes the scope `advanced` |
| `~flat` | Flatten arrays | `/trade-orders/*items~flat` | NO parentheses |
| `~distinct` | Unique values | `/people/{key}/languages~distinct` | NO parentheses; needs a collection that already holds scalars |

> **Important:** `~map` only accepts registered mapped type names (e.g., `com.heads.receipt-csv`). It does NOT accept field names as inline selectors. `products/status` is a `404` (a member path applies to one object, not across a collection), and `~just(status)` keeps the objects rather than yielding their values. A [star segment](../reference/operators.md#star-segments) reads a member from every element: `products/*status` answers the list of values, and `products/*status~distinct` the distinct ones. To collapse a collection of resources by one of their members, use `~distinctBy(status)`.

### 5.2 Parameterless Operators (NO Parentheses!)

These operators take no arguments - don't add `()`:

| Correct | WRONG |
|---------|-------|
| `~flat` | `~flat()` (`404`) |
| `~distinct` | `~distinct()` (`200 null` over a collection) |
| `~typeless` | `~typeless()` (`200 null` over a collection) |

`~first`, `~last`, `~count` and `~any` are written bare too; with empty parentheses they answer as the bare operator
(`products~count()` is the count), and with a predicate in them they filter first (`~count(status=Active)`,
`~any(status=Active)`).

`~array` is not on this list — it takes arguments, so `~array`, `~array()` and `~array('a','b')` are all valid; see
[`~array`](../reference/operators-catalog.md#array). For the operators that *do* take an argument, leaving it off is
rarely an error: only `~take`, `~orderBy`, `~distinctBy`, `~map` and `~renderTemplate` return a `400`, while `~where`, `~just` and the
rest answer `200` having done nothing.

### 5.3 Operators That Don't Exist

| Wrong Pattern | Correct Alternative |
|---------------|---------------------|
| `~reverse()` | `~orderBy(field:desc)` |
| `~contains()` | `~where(field=~pattern)` |
| `~filter()` | `~where()` |
| `~limit()` | `~take()` |
| `~offset()` | `~skip()` |

`~any` exists. `~any(cond)` answers `true` or `false`, and inside `~where` it filters on a list member on the server:
`/products~where(labels~any(identifiers/com.example.labelId=sale))` answers the products that carry the label, with
no need to expand `labels` and filter on the client. See
[`~any`](../reference/operators.md#any-whether-there-is-an-element).

### 5.4 Indexed Properties (Performance)

Use these instead of `~where()` for date filtering - they use database indexes:

```bash
# FAST (uses index)
/receipts/after/-=168

# SLOW (in-memory filter)
/receipts~where(timestamp>2024-12-14)
```

**Relative Date Syntax:** the leading number is **hours** — the full form is `-=h[:m[:s[.ms]]]`.

| Syntax | Meaning |
|--------|---------|
| `-=168` | 168 hours ago (1 week) |
| `-=24` | 24 hours ago |
| `-=0:30` | 30 minutes ago |
| `+=48` | 48 hours in future |

> **Watch the magnitude.** A number that looks like a day count isn't one: `-=2000` is 2000 hours — roughly 83 days — not 2000 days and not 2000 minutes. For 30 days write `-=720`.

### 5.5 Filter Before You Limit

Operators run in the order you write them, like a pipe. A `~take(N)` or `~first` placed **after** a `~where` stops the scan as soon as it has N matches; placed **before** it, it truncates the collection first and then filters whatever is left.

```bash
# RIGHT - "the first active product". Stops at the first match.
/products~where(status=Active)~first

# WRONG - "the first product, if it happens to be active". Usually returns [].
/products~take(1)~where(status=Active)
```

The wrong order fails quietly — `200` with an empty collection, which looks just like "nothing matched".

Two operators can't short-circuit no matter where you put them: `~count` and `~last` both have to read to the end of the stream. And `~orderBy` between the filter and the limiter removes the benefit, since the sort has to see every match before it can hand over the first N.

See [Operators → Limiters stop the scan early](../reference/operators.md#limiters-stop-the-scan-early).

---

## 6. Finder Patterns and Body Indicators

### 6.1 Body Indicator Basics

The `@` marker in a URL path indicates where the request body is targeted. Path segments after `@` navigate through the result.

**Pattern:**
```
METHOD /resource/@target/navigation/path BODY
```

**Example:**
```bash
# Send body to /trade-orders/find, then navigate to results
PUT /trade-orders/@find/results
Body: { "modifiedTag": "2025-12-17" }
```

### 6.2 Common Finders

| Resource | Endpoint | Common Parameters |
|----------|----------|-------------------|
| Trade Orders | `PUT /trade-orders/@find/results` | `modifiedTag`, `customer`, `supplier`, `buyer`, `seller` |
| Agents | `PUT /agents/@find/results` | `email`, `phone`, `nationalId`; `givenName`, `familyName` and `name` narrow what those found |
| Receipts | `PUT /receipts/@find/results` | `timestampFrom`, `seller`, and the receipt's own `prefix` and `ordinal` |
| Deliveries | `PUT /deliveries/@find/results` | `sender`, `receiver`, `order`, `modifiedTag` |

Every finder follows one rule: `{}` answers everything, a filter whose named members are all `null` answers nothing, and a call without a body answers `400`. The receipt finder has no upper bound on the time and no terminal filter: bound a window with `/v1/receipts/before/<time>`. See [Resource Patterns → Finders](../reference/resource-patterns.md#finders) and [Receipts → Receipt Finder](../reference/receipts.md#receipt-finder).

**Trade Order Finder Example:**
```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/@find/results" \
  -H "Content-Type: application/json" \
  -d '{"modifiedTag": "2025-12-17"}'
```

**Agent Finder Example (by email):**
```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/agents/@find/results" \
  -H "Content-Type: application/json" \
  -d '{"email": "john@example.com"}'
```

**Agent Finder Behavior:**
- Uses heuristic lookup by email, phone, or nationalId
- Name filtering uses metaphone (phonetic) matching, and only narrows what email, phone or nationalId found: a name alone finds nobody. `search`, a full-text term, does find by name
- Returns results array; navigate to specific result with `/@find/results/0`

### 6.3 Navigating Finder Results

After finding results, you can navigate into specific elements:

```bash
# Get first result's name
PUT /agents/@find/results/0/name
Body: {"email": "john@example.com"}

# Apply operators to results
PUT /agents/@find/results~take(5)
Body: {}

# A projection on the whole answer reaches into results
PUT /agents/@find~with(results~just(identifiers))
Body: {"email": "john@example.com"}
```

---

## 7. Content Negotiation and Export

### 7.1 Response Formats

| Accept Header | Format | Use Case |
|---------------|--------|----------|
| `application/json` | JSON array | Default, code parsing |
| `application/x-ndjson` | NDJSON (line-delimited) | Line-delimited; large exports with `;stream=true` |
| `text/csv` | CSV | Spreadsheet export |
| `text/plain` | Plain text | One text value, such as `…/name`. A collection, an object or a number answers `406` |
| `text/html` | HTML | One text value in a bare HTML page. A collection, an object or a number answers `406` |
| `application/sql` | SQL statements | Database export (requires mapped type) |
| `application/vnd.ms-sqlserver.csv` | SQL Server CSV | SQL Server bulk import format |

> **Note:** A declared file extension on the last path segment picks the same formats without a header — `/v1/products.csv`, `.ndjson`, `.json`; `.txt` and `.html` on a path that answers one text value; `.sql` after a mapped type that produces SQL statements — and each extension doubles as a short name in `Accept`. See [Format by path suffix](../reference/overview.md#format-by-path-suffix).

> **Note:** `application/sql` requires a mapped type that produces SQL statements; on ordinary resources it answers `400`. `application/vnd.ms-sqlserver.csv` needs none: it prints any flat rows, and a list member as its JSON text.

> **Note:** `text/csv` takes `delimiter`, `arrayDelimiter` and `quoteChar` alongside `stream`. Two things about them are worth knowing before you script an export: an **array member is always quoted** while a scalar is quoted only when it contains the delimiter, and a comma, a semicolon and whitespace **must be quoted** — they are separators in the header itself, so `;delimiter=";"` is semicolon-separated CSV while a bare `;delimiter=;` is a `400` and `;delimiter=,` a `200` with every field run together. See [CSV serializer parameters](../reference/overview.md#csv-serializer-parameters) and [Gotcha 45](../reference/common-gotchas.md#45-three-csv-delimiters-must-be-quoted-in-an-accept-header).

### 7.2 Response Format Options

For large result sets, add **`;stream=true`** to the Accept header — the collection is then serialized and sent as it advances, so the first bytes arrive long before the export is finished. NDJSON is the best pairing for very large exports, because each line parses on its own:

```bash
# NDJSON streaming - one object per line (recommended for large exports)
curl -X GET -u ":banana" -H "Accept: application/x-ndjson;stream=true" \
  "https://example.app.heads.com/api/v1/products~just(identifiers,stockLevels)"
```

**Response Format Modes:**

| Accept Header | Behavior | First Byte | Use Case |
|---------------|----------|------------|----------|
| `application/json` | Buffered - waits for all items | After the whole body is built | Small datasets, simple parsing |
| `application/json;stream=true` | One well-formed array, serialized incrementally | After the first read batch (200 records) | Large exports, standard JSON parser |
| `application/x-ndjson` | Line-delimited - one object per line | After the whole body is built | CLI pipelines |
| `application/x-ndjson;stream=true` | Line-delimited, built incrementally | After the first read batch (200 records) | Large exports, row-by-row processing |
| `text/csv;stream=true` | Header row, then rows incrementally | After the first read batch (200 records) | Large tabular exports |

### 7.3 Transaction and Streaming Semantics

**Buffered (the default, no `stream=true`):**
All items are read from the database within a single transaction and the whole body is assembled before anything is sent. This guarantees:
- **Snapshot consistency**: The entire result set reflects one point-in-time
- **Atomicity**: Either all items are returned, or none (on error)
- **No partial results**: An error returns a proper HTTP error status, not a truncated array

**With `stream=true`:**

Every collection format — JSON, NDJSON, CSV, SQL — serializes and sends the items a read batch (200 records) at a time. On a small collection that reads without a failure you will see no difference at all; on `application/sql` what is sent is a whole `batchSize` group (default 1000), so lower `batchSize` for an earlier first byte.

The point is time-to-first-byte, and the reason it matters is that a long query behind a 60-second first-byte timeout gets killed having sent nothing. It does **not** let you parse a JSON array incrementally (use NDJSON for that), and it does **not** reduce server memory.

It costs the guarantees above: reads are batched across separate transactions, and a failure on any record after the first answers `200` with the records before it (a request whose first record cannot be built answers an ordinary error status). On the line-delimited formats it arrives as a final `{"@type": "mid-stream error", ...}` line; on `application/json` the array closes itself and the marker is its **last element**. Always check for it — a `200` does not mean the export is complete.

Two envelope differences to plan for when switching a call to `stream=true`: an empty result is `200` with an empty body instead of `204` (JSON excepted — it returns `[]`), and a buffered `application/json` body ends with a newline the streamed one lacks (NDJSON, CSV and SQL are byte-identical either way; a buffered JSON answer to a request with `orderby` and `limit` can end without the newline too, so a client that compares bytes trims one trailing newline). See [Streaming](../features/streaming.md).

**Spelling the parameter matters, and the two ways of getting it wrong fail in opposite directions.** A misspelled parameter *name* is ignored — `;strem=true` is a successful buffered response with no warning, so a stream that never streams is a name typo. An invalid *value* on a name the format recognizes is a `400` whose `details` names it: `;stream=truex` → `Invalid content type parameter 'stream=truex', which takes boolean?`. Two parameters also accept the literal token `null` for "use the default" — `application/sql;mode=null` and `application/json;numberHandling=null` — while an ordinary optional parameter such as `skipNulls` rejects it. See [Accept parameter tolerance](../reference/overview.md#accept-parameter-tolerance).

### 7.4 Mapped Type Exports

Transform data using mapped types:

```bash
# Export receipts as CSV format
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/after/-=24~map(com.heads.receipt-csv)"
```

> **Note:** `~map` returns **one result per source item**. To aggregate a collection into a single result, use an array-body mapped type ending with `"~first"` (see [Mapped Types Reference](../reference/mapped-types.md)).

### 7.5 Bulk Import (NDJSON)

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/x-ndjson" \
  --data-binary @products.ndjson
```

A bulk write commits in chunks of **200 items**, so a failure part-way through leaves the earlier chunks written and answers with an ordinary error status. `PUT` upserts by identifier, which makes the safe recovery a replay of the whole file rather than an attempt to resume — the `path` of a failed coercion begins with the element's place in the part that failed (`:0/name` is the first element of that part), not its place in the file; under `X-Transaction-Count: all` the whole body is one part and the place is the element's place in the body. Add `X-Transaction-Count: all` when a partial write would be worse than no write; it puts the entire array in one transaction, at a cost that grows with the array. See [Transaction chunking](../features/streaming.md#3-transaction-chunking).

---

## 8. Troubleshooting: When Things Go Wrong

<a id="81-http-400-bad-request"></a>
### 8.1 `400`

**Meaning:** Your request is malformed or contains invalid data.

| Error Message | Cause | Fix |
|---------------|-------|-----|
| A required member is missing (the text differs by member) | Missing required property | Check required fields in OpenAPI |
| `failed coercion` | An identifier key that is not a namespaced key of three dot-separated segments | Use reverse-domain: `com.example.id` |
| "No included items. An order must have at least one order item" (a trade order); "No included items. A receipt must have at least one receipt item" (a receipt) | Empty items array | Add at least one item |
| A reference names an object that does not exist (the text differs by member) | Reference to non-existent object | Verify referenced object exists first |
| "No included sellers. An order must have at least one seller" | Empty sellers array | Add seller agent to order |
| "Timestamp is required" (a stock adjustment) | Missing timestamp | Add ISO 8601 timestamp |

<a id="82-http-404-not-found"></a>
### 8.2 `404`

**Meaning:** The endpoint or resource doesn't exist.

| Symptom | Cause | Fix |
|---------|-------|-----|
| Endpoint not found | Wrong path casing | Use kebab-case for top-level, camelCase for nested |
| Resource not found | Object doesn't exist | Verify identifier value |
| Wrong namespace | External ID not found | Check namespace spelling |

**Path Casing Rules:**
```bash
# TOP-LEVEL: kebab-case
/trade-orders      # Correct
/tradeOrders       # WRONG - 404

# NESTED: camelCase
/agents/{key}/customerRelations    # Correct
/agents/{key}/customer-relations   # WRONG - 404
```

<a id="83-http-409-conflict"></a>
### 8.3 `409`

**Meaning:** the request is refused by what is stored. Four bodies answer it, told apart by `@type`.

| Error | Cause | Fix |
|-------|-------|-----|
| `state conflict`, with the reason in `details` and the state in `info` | The resource is in a state that does not take the write: a line that is no longer `New`, a delivery that is approved, a count that is closed | Read `details`; change the state first or leave the write. Sending it again unchanged answers the same |
| "This resource, or a resource with these identifiers, already exists." | A single-object `POST` on a concept collection with an identifier that exists | Send the array body `[{…}]` — a bulk `POST` with a known identifier updates the record in place on every concept — or `PUT`, or a new identifier |
| "More than one '<type>' carries the used identifier, so it names none of them." (`failed indexing`) | Two objects carry the same value of one identifier; a read or a write by it names neither | Find them with `~where(identifiers/<name>=<value>)`, reach each by its `key`, and take the identifier off one. See [An Identifier Value That Two Objects Carry Names Neither](../reference/overview.md#an-identifier-value-that-two-objects-carry-names-neither) |
| `failed assertion`, with the paths in `failures` | An assertion sent to `/v1/assert` does not hold | Read `failures`; nothing was written by the request. See [Assert](../reference/assert.md) |

### 8.4 Common Request Mistakes

| Mistake | Symptom | Fix |
|---------|---------|-----|
| Wrong path casing | 404 | `/customerRelations` not `/customer-relations` (nested) |
| Missing `identifiers` wrapper | `201`/`200`, and an object nobody asked for | A reference written `{"com.example.id": "..."}` names nothing. On a trade order's `customer` the order is created (`201`) for a new agent without type, name or identifier. Write `{"identifiers": {"com.example.id": "..."}}`, and read the reference back in the answer |
| Bare key inside `identifiers` | `400` for `sku`, `gtin`, `name` and `key`; `200` for `id`, `url` and `code` | A bare key inside `identifiers` is not always refused: `sku`, `gtin`, `name` and `key` answer `400`; `id`, `url` and `code` answer `200`, the identifier is dropped, and each repeat makes one more product with no identifier. Use a namespaced key. |
| Empty parentheses on a parameterless operator | `404` for `~flat()` — or, for `~distinct()` / `~typeless()` / `~withAll()` over a collection, a silent `200 null`, and for `~entries()` a silent `200 null` whatever the target. `~first()`, `~last()`, `~count()` and `~any()` answer as the bare operator | `~flat` not `~flat()`. `~array()` is not on this list — `~array` takes arguments |
| Argument left off an argument-taking operator | `400` for `~take` / `~orderBy` / `~distinctBy` / `~map` / `~renderTemplate`; otherwise a silent `200` running the operator with no argument — `~where` filters nothing, `~just` keeps nothing | Supply the argument: `~take(2)`, `~where(status=Active)`, `~just(name)` |
| Currency as string | 400 | `{"identifiers": {"currencyCode": "SEK"}}` |
| Wrong reference field | `200`, and nothing is written | A member the type does not have is left out without a refusal: a store written with `parent` answers `200` and has no owner from it. Stores use `owner` |
| POST vs PUT confusion | 409 or incomplete | A single-object POST creates only (`409` when it exists); an array POST, a PATCH on the collection and PUT update by identifier |
| `@type` that does not fit the object found | 400 `Invalid type annotation '<type>'. Type is not assignable to '<type>'` | Leave `@type` out of a reference to an object that exists, or send its type |

### 8.5 Debug Checklist

When something doesn't work:

1. **Authentication working?**
   ```bash
   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/void"
   ```

2. **Endpoint exists?**
   ```bash
   # Check OpenAPI spec for available endpoints
   curl -X GET -u ":banana" "https://example.app.heads.com/openapi/spec.json"

   # Or query the elements API for schema introspection. Every element carries a
   # title and a description; an enum type lists its values with their titles
   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/types"
   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/properties"
   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/types/CameraBarcodeScannerDecoder~just(identifiers,enum)"

   # Title an external identifier before any record carries it (under Instance::, namespaced
   # keys only; GET of a key nobody has defined is 200 null, PATCH on it 404)
   curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Instance::com.example.sku" \
     -H "Content-Type: application/json" -d '{"title": {"en-US": "SKU"}}'

   # Define a property of products: PUT at Product::x<Name> with an objectType
   # (scope elements; see Working with Products → Defining a property)
   curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xMaterial" \
     -H "Content-Type: application/json" -d '{"objectType": "String", "title": {"en-US": "Material"}}'
   ```

3. **Referenced objects exist?**
   - Check each object referenced in your payload

4. **Request syntax correct?**
   - Valid JSON?
   - Correct HTTP method?
   - Right Content-Type header?

5. **Operator syntax correct?**
   - No parentheses on parameterless operators, and an actual argument supplied to every operator that takes one?
     (A `400` naming an operator means its argument is missing. A response of `{"@type":"<an operator name>"}` means
     something upstream produced a `null` — usually empty parentheses on a parameterless operator.)
   - Correct operator name?

---

## 9. Glossary

| Term | Definition |
|------|------------|
| **Agent** | Abstract entity representing a person, company, or store |
| **External ID** | User-defined identifier using reverse-domain notation (e.g., `com.example.userId`) |
| **Operator** | Query modifier (e.g., `~where`, `~take`, `~with`) |
| **Mapped Type** | Transform definition for reshaping data on export |
| **Finder** | Parameterized query endpoint that accepts body parameters |
| **Body Indicator** | `@` marker in URL path showing where request body targets |
| **Essential Field** | Field included in default response without expansion |
| **Non-Essential Field** | Field requiring `~with` or `~withAll` to include |
| **Upsert** | Create if not exists, update if exists: `PUT`, and every array-body write matched on identifiers |
| **NDJSON** | Newline-delimited JSON, one object per line |

---

## 10. Common Identifier Patterns

| Resource | Identifier Pattern | Example |
|----------|-------------------|---------|
| Products | `com.example.sku=VALUE` | `com.example.sku=SKU-001` |
| People | `com.example.customerId=VALUE` | `com.example.customerId=CUST-001` |
| Companies | `com.example.companyId=VALUE` | `com.example.companyId=COMP-001` |
| Stores | `com.example.storeId=VALUE` | `com.example.storeId=STORE-001` |
| Orders | `com.example.orderId=VALUE` | `com.example.orderId=ORD-001` |
| Currencies | `currencyCode=VALUE` | `currencyCode=SEK` |
| Countries | `countryCode=VALUE` | `countryCode=SE` |
| POS Terminals | `posTerminalName=VALUE` | `posTerminalName=Kassa%201` |
| User Roles | `userRoleID=VALUE` | `userRoleID=cos.cashier` |
| Payment Methods | `methodId=VALUE` | `methodId=com.heads.cash` |
| Receipts | `receiptID=VALUE` | `receiptID=RCP-2024-00001` |
| Mapped Types | `mappedTypeName=VALUE` | `mappedTypeName=com.heads.receipt-csv` |
