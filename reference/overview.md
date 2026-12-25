# CommerceOS API Overview

This document summarizes how CommerceOS API resources are structured and accessed.

---

## Table of Contents

1. [About the API Reference](#about-the-api-reference)
2. [Resource Groups & Examples](#resource-groups--examples)
3. [API Basics](#api-basics)
4. [Authentication](#authentication)
5. [Resource Model and Endpoint Tree](#resource-model-and-endpoint-tree)
6. [Common Resource Families](#common-resource-families)
7. [External Identifiers](#external-identifiers)
8. [Common Identifiers and Dynamic Properties](#common-identifiers-and-dynamic-properties)
9. [Field Expansion](#field-expansion)
10. [Query Operators](#query-operators)
11. [HTTP Methods](#http-methods)
12. [Content Types](#content-types)
13. [Transaction and Buffering Semantics](#transaction-and-buffering-semantics)

---

## About the API Reference

This reference explains how to integrate with CommerceOS at a practical level. It focuses on workflows, operator syntax, and real examples.

**Audience:** Developers and AI agents building integrations with CommerceOS.

**Scope:** This reference covers HTTP usage, authentication, query operators, content negotiation, and common patterns. For endpoint schemas and model definitions specific to your deployment, use your tenant's `/api-docs`.

**Version:** This reference describes one release of the API, the one that [Upgrading](upgrading-to-26-2-7.md) names in its title. If your tenant runs an older release, that page lists what changed.

**Navigation ladder:**
1. **Start here** - This overview for API basics and authentication
2. **Learn operators** - [`operators.md`](operators.md) for query syntax and recipes
3. **Handle pagination** - [`pagination.md`](pagination.md) for paging patterns and performance tips
4. **See examples** - [`../guide/examples.md`](../guide/examples.md) for practical curl examples
5. **Dive deeper** - [`mapped-types.md`](mapped-types.md), [`sync-webhooks.md`](sync-webhooks.md), [`primitives.md`](primitives.md), [`receipts.md`](receipts.md), [`streaming`](../features/streaming.md), and other reference docs

**Domain Guides (Working with...):**
- [Products](working-with/products.md) — Catalog management, variants, GTIN/PLU, categories, assortments
- [Assortments](working-with/assortments.md) — One assortment or many across stores and companies, assortment owners and contexts, what makes a product sell
- [Prices](working-with/prices.md) — Price creation, validity periods, seller/buyer scoping
- [VAT](working-with/vat.md) — VAT classes, areas and rules, prices including VAT, net/gross formulas
- [Customers](working-with/customers.md) — People, companies, stores, addresses, contact methods
- [Orders](working-with/orders.md) — Trade orders, items, instances (IMEI), discounts, payments
- [Stock](working-with/stock.md) — Stock places, transactions, adjustments, shipments
- [POS Carts](working-with/pos-carts.md) — A till's session, its active and parked carts, cart lines, supervisor control of a self-checkout lane

**Integration Templates:**
- [CRM Customer Sync](integration-templates/crm-customer-sync.md) — Bidirectional customer sync with CRM systems, identifier strategies, GDPR handling
- [PIM Product Sync](integration-templates/pim-product-sync.md) — Full catalog sync with PIM systems, variants, pricing, assortments
- [Orders Integration](integration-templates/orders-integration.md) — Trade order lifecycle, payments, shipments, status polling and webhooks
- [BI Receipts Analytics](integration-templates/bi-receipts-analytics.md) — Incremental receipt export for BI/analytics, returns handling, data transformation
- [Retail Implementation (ERP/BC to Heads)](integration-templates/retail-implementation.md) — End-to-end integration guide for connecting a back-office or ERP system to Heads

> **Tip:** Your tenant's `/api-docs` is authoritative for endpoints and schemas. This reference complements it with patterns and examples.

---

## Resource Groups & Examples

The API organizes resources into logical groups. Each group maps to OAuth2 scopes and has practical examples.

| Group | Description | Guide | Examples |
|-------|-------------|-------|----------|
| Organization | People, companies, and stores used across orders and inventory | [Customers guide](working-with/customers.md) | [Examples](../guide/examples/organization.md) |
| Products | Catalog items, categories, groups/families, and pricing metadata | [Products guide](working-with/products.md) | [Examples](../guide/examples/products.md) |
| Pricing | Prices (net or including VAT), validity periods, currency handling, VAT classes, areas and rules | [Prices guide](working-with/prices.md), [VAT guide](working-with/vat.md) | [Examples](../guide/examples/pricing.md) |
| Orders | Trade orders, items, payments, returns, and the trade records logging what was done to them | [Orders guide](working-with/orders.md), [Trade Records](trade-records.md) | [Examples](../guide/examples/orders.md) |
| Inventory | Stock places, stock transactions, and adjustment reasons | [Stock guide](working-with/stock.md) | [Examples](../guide/examples/inventory.md) |
| POS | Terminals, profiles, carts and sessions, receipts, and payment methods | [Receipts](receipts.md), [POS Carts guide](working-with/pos-carts.md) | [Examples](../guide/examples/pos.md) |
| Users | User accounts, credentials, and role assignments | [Users](users.md), [Credentials](credentials.md), [Roles & Permissions](user-roles.md), [Provisioning guide](../guide/provisioning-users.md) | [Examples](../guide/examples/users.md) |
| Configuration | System settings and serial number sequences | — | [Examples](../guide/examples/configuration.md) |
| Advanced | Mapped types and sync webhooks (requires `advanced` scope) | [Sync Webhooks](sync-webhooks.md), [Mapped Types](mapped-types.md) | [Examples](../guide/examples/advanced.md) |

> **Note:** Use your tenant's `/api-docs` for the canonical endpoint list and OAuth2 scope requirements.

---

## API Basics

The CommerceOS API is a RESTful Web API using:
- **OAuth 2.0 / OpenID Connect** for authentication
- **OpenAPI 3.1** for specification
- **JSON** for data exchange (also supports NDJSON, CSV)

**Base URL**: `/api/v1`

> **Note:** Path examples throughout this document (e.g., `/products`, `/people`) are relative to the base URL. The full path would be `/api/v1/products`, `/api/v1/people`, etc.

---

## Authentication

### API Key
```bash
# Via header
curl -H "X-Api-Key: banana" "https://example.app.heads.com/api/v1/void"

# Via Basic Auth (password only)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/void"
```

### OAuth 2.0
```bash
# Get token
curl -X POST example.app.heads.com/oauth2/v1/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&client_id=ID&client_secret=SECRET"

# Use token
curl -H "Authorization: Bearer TOKEN" example.app.heads.com/api/v1/void
```

Client credentials need a confidential client (`isConfidential: true`) with a secret. The server has three grants, `client_credentials`, `authorization_code` and `refresh_token`, and answers at `/oauth2/v1/`, beside `/api/v1`: `token`, `authorize`, `revoke`, `introspect`, `userinfo`, `.well-known/openid-configuration` and `.well-known/jwks.json`. See [OAuth2](oauth2.md).

Both an API key and an OAuth2 client are **credentials on a user** — that is what makes a request attributable to someone. Creating them, and choosing the scopes they carry, is covered in [Credentials](credentials.md); the whole provisioning flow is walked through in [Provisioning Users and Access](../guide/provisioning-users.md).

### Checking What a Key Can Do (`/v1/scopes`)

`GET /v1/scopes` answers with the fine-grained scopes the requesting credential holds, as a plain array of strings.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/scopes"
```
```json
["products:read", "products:write", "labels:write"]
```

The list arrives already expanded. A key granted one of the broad legacy scopes gets the fine-grained names that scope stands for, and the legacy name itself does not appear in the answer: `read:api` reports the fixed set of read scopes it covers, and `write:api` reports every fine-grained scope there is. [Scope Names](credentials.md#scope-names) has both expansions in full. One consequence worth knowing: `read:api` does **not** reach `/v1/context` — the config panels and key-value stores an integration reads — while `write:api` does, because it holds `admin`. A client-credentials token never carries a scope its OAuth2 client does not hold: the token endpoint narrows the request to the client's scopes and the response's `scope` says what was granted ([Working with the Configuration Store → Scopes](working-with/configuration-store.md#scopes)).

**This is the only way to ask the question.** No status code separates a read-only resource from its writable twin — `GET /v1/products` is a `200` under `products:read` and under `products:write` alike, and a write that lands on the read-only twin is *also* a `200`, one that persists nothing ([gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)). So no amount of probing endpoints tells you whether this key may write products. This endpoint says so directly, in one request, without touching any data.

It is an ordinary collection of strings, so operators apply to it and a pre-flight check is a single request:

```bash
GET /v1/scopes~where($this=products:write)
→ ["products:write"]    # granted
→ []                    # not granted
```

Two things to know before you build a gate on that:

- **A misspelled scope name answers `[]`, exactly like one that is not granted.** If the name comes from configuration, fetch the whole array and compare there instead, so a typo reads as a name that matches nothing rather than as a missing grant. Same silence as [gotcha 39](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists).
- **A typo in the *endpoint* fails loudly, so the two mistakes look different.** `/v1/scope~where(…)` — collection misspelled — is a plain `404`, where a misspelled *scope* is a `200` with an empty array. A gate can therefore treat any non-`200` as "I asked the wrong question" and an empty array as "not granted". Appending `~count` is fine if a number is easier to test than an array (`1` granted, `0` not); it does not change either failure.

> **EPI Integration OAuth2 Requirements:** External Payment Integrations (EPI) require a confidential OAuth2 client with specific scopes for the `install` action to succeed. See [EPI Integrations & Configurations](../guide/examples/configuration.md#epi-integrations--configurations) for required scopes and setup.

---

## Resource Model and Endpoint Tree

Resources follow a nested structure that mirrors the data model. Any JSON member in a response can be navigated to by extending the URL path.

Key behaviors:
- `@type` discriminator on polymorphic types (agents, product nodes)
- External identifiers use reverse-domain keys (e.g., `com.example.id`)
- Endpoint tree follows schema structure: collections, members, sub-collections
- **Primitive values** (strings, numbers, dates) support operations directly in the URL path — see [`primitives.md`](primitives.md) for dynamic members like string slicing, arithmetic, and date math

### Path Casing Rules

- **Top-level collections**: kebab-case (e.g., `/trade-orders`, `/product-categories`)
- **Nested member paths**: camelCase (e.g., `/customerRelations`, `/childCategories`)

Example: `/agents/com.heads.id=store1/customerRelations` (NOT `customer-relations`)

### Utility Endpoints

A handful of endpoints are not backed by stored data — they compute a value on the spot.

| Endpoint | Returns |
|----------|---------|
| `/v1/now` | The current timestamp |
| `/v1/uuid` | A new UUID as 32 hexadecimal digits, without hyphens |
| `/v1/void` | A constant string, for connectivity checks |
| `/v1/new` | An ad-hoc object assembled from the selectors you supply |
| `/v1/scopes` | The fine-grained scopes the requesting credential holds — see [Checking what a key can do](#checking-what-a-key-can-do-v1scopes) |
| `/v1/about` | Which build the server runs: the release its code is based on, the kind of environment, the feature flags. Open to every credential — see [About the Server](about.md), which also says where the OpenAPI documents are served |
| `/v1/random` | Text made at random: 32 letters and digits, or text that fits a pattern — see [Random text](#random-text-v1random) |
| `/v1/assert` | `PUT` what a set of paths should hold and get one answer: `200` `null` when every assertion holds, `409` with an entry for each path that does not. It writes nothing — see [Assert](assert.md) |
| `/v1/write` | `PUT` a map of path to value and have every path written in one transaction, or none: `200` with what each path answers; where a path is refused, nothing is written and the answer is a `refused paths` document with the error of each refused path — see [Write and Read → A Refused Path](write-and-read.md#a-refused-path) |
| `/v1/read` | `PUT` a list of paths, or an object of name to path, and get what a `GET` of each prints in one document. It writes nothing — see [Write and Read](write-and-read.md#read-put-v1read) |

The table is not the whole list of such endpoints.

See [Query Operator Examples](../guide/examples/query-operators.md#system-resources) for runnable curl versions.

#### `/v1/new` — build an object from selectors

`GET /v1/new` returns an empty object. Add `~with(...)` selectors to fill it in; each argument uses the usual `alias:selector` form, and the selector can be a [string literal](primitives.md#string-literals-as-a-starting-point), a cross-fetch into the API root, or any operator pipe.

```
GET /v1/new~with(tail:'32891238%3Awdajdi21jdj2j123'//=%3A~last,at:api/v1/now)
```
```json
{ "tail": "wdajdi21jdj2j123", "at": "2026-08-12T09:00:00.000Z" }
```

`PUT /v1/new` accepts the object template in the request body instead of the URL, and behaves the same way.

> **The response is a bare object: there is no `@type` key.** `/v1/new` assembles an ad-hoc object, and the OpenAPI document declares no type for it.

#### Random text (`/v1/random`)

`GET /v1/random` answers a JSON string of 32 letters and digits. `GET /v1/random(<pattern>)` answers text that fits a pattern. Both are open to every credential, whatever its scopes.

```
GET /v1/random                           → "fPgGkMxSHenZYcpocnxdVSrw6HLeAbzj"
GET /v1/random([0-9]{6})                 → "620672"
GET /v1/random(AP-[1-9]{6})              → "AP-597627"
GET /v1/random([0-9A-F]{8}-[a-z]{2,4})   → "8C9D9BCE-ypvc"
GET /v1/new~with(pin:api/v1/random([0-9]{4}),serial:api/v1/random([1-9]{15}))
                                         → { "pin": "3754", "serial": "541969854844755" }
```

A pattern holds text that stands for itself, classes such as `[0-9A-F]` that stand for one of their characters, and counts such as `{8}` or `{2,4}` after either. Nothing else of a regular expression is taken, and a pattern makes at most 1000 characters.

| Part of a pattern | Rule |
|---|---|
| Text | Letters, digits, `-`, a space, `,`, `:` and `/` stand for themselves: `AP-[1-9]{6}`, `SE[0-9]{3}/[A-Z]{2}`. Outside a class, `\ ^ $ . \| ? * + ( ) ] }` are refused, and so are `[` and `{` where they open no class and no count. In a URL a `?` starts the query string, so a pattern cannot hold one |
| Class | `[0-9A-F]` stands for one of its characters. Inside a class a character stands for itself (`[-_.]{3}`). A class is not negated |
| Count | `{n}` or `{n,m}`, after text or a class. `{0}` makes an empty text. The braces can be sent as they are or as `%7B`, `%7D` |

Every call answers a new text, drawn from a cryptographic source. **The texts are random, not unique**: a short pattern can answer the same text twice. Each mention in a request is a call of its own, so two in one `~with(…)` differ. `/length` and `~metadata` work on the answer.

**In a write**, a `@resolveValue` selector names it, and the text is made when the write is applied and stored as the value: a code, a serial number or a secret is made and stored by one request ([Write Envelopes](resource-patterns.md#write-envelopes-if-resolvevalue-and-value)). A selector can join it to text (`'M-'+api/v1/random([0-9]{8})`) or the pattern can hold the text (`api/v1/random(M-[0-9]{8})`). It runs on every write: sent twice, the request makes two values. To make a value once and keep it, put `"@if": "!$this"` beside it.

A pattern that is not taken is `400` `bad request`, with `details` `Invalid pattern '<pattern>' for random: <why>. A pattern holds text, classes such as [0-9A-F] and counts such as {8} or {2,4}.` where `<why>` is one of:

| `<why>` | For |
|---|---|
| `'\' at position 0 is not supported` | One of `\ ^ $ . \| ? * + ( ) ] }` outside a class, with its position. A parenthesis or a `?` reaches the pattern only percent-encoded (`%28`, `%29`, `%3F`) |
| `the class at position 0 is negated, which is not supported` | `[^a]` |
| `the class opened at position 0 is not closed` | `[abc` |
| `the class at position 0 is empty` | `[]` |
| `the range 'z-a' at position 1 is out of order` | `[z-a]` |
| `the count at position 5 is not of the form {n} or {n,m}` | `abcde{2,}`, `abcde{a}` |
| `the count at position 5 has its bounds out of order` | `abcde{4,2}` |
| `the count at position 0 follows nothing it can repeat` | `{2}` |
| `it can make 1001 characters, and the most is 1000` | `[a]{1001}` |

`POST /v1/random` is `405` `method not available`, `POST is restricted to array types, found random result`.

---

## Common Resource Families

The API is organized around resource families like Agents, Products, Orders, Inventory, Payments, Shipments, and POS. Each family has collections and sub-collections that follow the resource model and endpoint tree. Use the OpenAPI browser (your tenant's `/api-docs`) for the canonical path list, and use the patterns in this documentation for how to navigate and expand these resources safely.

### Scope Map (Concepts, Not Endpoints)

| Scope | Concepts |
|-------|----------|
| **org** | People, companies, and stores in your organization; identifiers and contact data live here. `org:read` lists `/v1/stores` and reads `/v1/company` and `/v1/store`. `/v1/company` answers the company a key is bound to, and `200` `null` for a key bound to a store or to no organization; `/v1/store` answers the store of a key bound to one, without the store's `owner`, and `200` `null` for any other key. A store's key reads its company at neither. There is no `org:write`: people, companies, stores, agents and systems are written under `supply-chains:write`. |
| **me** | `/v1/me`, the agent the key acts as, `/v1/us`, and `/v1/context`, the context of the request. |
| **suppliers** / **customers** | `suppliers:read` lists `/v1/suppliers`; `customers:read` lists `/v1/customers` and customer groups. Both are read-only families. See [Customers](working-with/customers.md). |
| **products** | Catalog items, categories, groups/families, and pricing metadata used by ordering and stock. Also brands, batches, package classes, age restrictions, hazard classes and dangerous goods, fire permits and the journal of dangerous goods limit overrides, product copy templates, commodity codes and GS1 series, and the VAT areas, classes, codes, rules, rate defaults and registrations ([VAT](working-with/vat.md)). |
| **stock** | Stock places, stock transactions, and adjustment reasons tied to products and stores. Also the logical stocks, stock entries, placement rules, stock counts and count requests, stock revaluations with their reasons, and stock transfers. |
| **orders.sales** / **orders.payments** | Trade orders and trade order items, plus payment orders for capturing order payments. Each has a `:write` and a `:read` half. The `orders.sales` scopes also read `/v1/manual-costs` (the freight and duty costs entered on orders) and `/v1/notification-skipped-events`. An order's payment term, delivery term, contact persons and carrier need `supply-chains:read` beside the order scope, to read and to be stored; adding a line needs a scope that reads products. |
| **discounts.system** / **discounts.manual** | Discount rules with their effects, phases, reasons and coupons, and the manual discounts a cashier can give. See [Discount Rules](../guide/examples/discount-rules.md). |
| **periods** | Trade periods, seasons and campaigns. |
| **logistics** | Picking orders and picking records, shipment orders, supply routes and delivery terms. A supply route's `sender`, `receiver` and `carrier` read only with a scope that reaches agents beside it, and its four calendars only with `calendars:write`; its cycles and stage windows read under `logistics:read` alone. See [Calendars and Supply Routes](working-with/calendars-and-supply-routes.md). |
| **payment-records** / **shipment-records** | The records of payment orders and of shipment orders. |
| **trade-records** | The ledger's log of what was actually done to an order — reservations, deliveries, returns, cancellations. `trade-records:read` reads it; `trade-records:write` additionally opens external identifiers and registered dynamic properties on a record, and includes the reads. See [`trade-records.md`](trade-records.md). |
| **pos** | Terminals, profiles, functions, devices, tiles, tile sets and tile set placements, templates, printers, barcode scanners, scales, payment terminals, report configurations, and currency denominations for in-store flows. |
| **pos.carts** / **pos.supervisor** | What a till is doing: a terminal's session, its active and parked carts and their lines (`pos.carts:read`, `pos.carts:write`), and the supervisor's control of a self-checkout lane (`pos.supervisor:write`, no read half). See [POS Carts](working-with/pos-carts.md). |
| **prices** | Price definitions, validity windows, and currency-scoped pricing. Also price change reasons, under `prices:read` and `prices:write` only. |
| **surcharges** | Surcharge rules and surcharge reasons. See [Surcharge Rules](../guide/examples/surcharge-rules.md). |
| **deliveries** / **returns** | Deliveries with their items, and returns with their items. Each has a `:write` and a `:read` half, and neither is part of `logistics`. See [Purchasing → Scopes](working-with/purchasing.md#scopes). |
| **supply-chains** | Trade relationships, delivery terms, and payment terms between agents. Delivery terms are also readable under `logistics:read`. Also sub relationships, contact person and manufacturer relationships, trade restrictions with their reasons, customer groups, confirmation attempts, certification standards, certifications and site audits ([Supplier Compliance](working-with/supplier-compliance.md)), and the message log, `/v1/message-deliveries`, which is read-only under both ([The Message Log](operations.md#the-message-log)). Also supplier instructions, order rules, replenishment rules and order proposals; `/v1/order-proposal-recalculation` is under `supply-chains:write` only. See [Replenishment and Order Proposals](working-with/replenishment.md) and [Purchasing → Order Rules and Supplier Instructions](working-with/purchasing.md#order-rules-and-supplier-instructions). |
| **users** | User accounts and credentials for access and identity. `users:read` is read-only and covers users plus local, retail, Entra ID and generic OIDC credentials; **there is no `users:write`** — every write, and everything to do with roles and permissions, needs `admin`. See [Users → Scopes](users.md#scopes). |
| **admin** / **admin:read** | "Administrative access to system management, and read and write access to every config panel and key-value store under /v1/context, secrets in clear; creating or deleting a panel or store needs config (restricted)." `admin:read`: "Read access to users, systems, OAuth2 clients, credential sets, and every config panel and key-value store under /v1/context; secrets stay masked (restricted)." `admin` is part of `write:api`; `read:api` does not include `admin:read`. See [Working with the Configuration Store](working-with/configuration-store.md#scopes). |
| **`<name>:read`** / **`<name>:write`** | One config panel or key-value store, by its namespaced name (`com.example.carrier:read`): the integration's own scope, reaching the panel's values or the store's keys under `/v1/context`. `:write` reads in clear and writes; `:read` reads only. Neither creates or deletes the panel or store. See [Working with the Configuration Store](working-with/configuration-store.md). |
| **enrollment:read** | "Read access to device enrollment token metadata. Secrets are never returned." Lists `/v1/enrollment-tokens` with the agents they belong to, without the secret. |
| **retail** | Receipts, payment methods, payment cards/means, Z/X and cash register reports, return reasons, and mobile device/plans. Also cash transfers, cash float slips, period reports, POS audit events and POS audit reports, and the sales statistics. `retail:write` writes payment methods, return reasons, mobile devices and plans, cash transfers and period reports, counts, reports, approves and revises cash register reports, and makes POS audit reports; receipts, X/Z reports, cash float slips and POS audit events stay read-only under it. See [`receipts.md`](receipts.md) for BI/analytics usage, [Cash](cash.md), [POS Audit](pos-audit.md) and [Sales Reports](sales-reports.md). |
| **geo** | Currencies, languages, countries, cities and places for localization, and the exchange rate pairs and rates ([Exchange Rates](working-with/exchange-rates.md)); the collections list under `geo:write`. Also time zones, under `geo:write` only: under `geo:read`, `/v1/time-zones` is a `404` and an agent's `timeZone` reads `null`. |
| **calendars:write** | Calendars and calendar rules (`/v1/calendars`, `/v1/calendar-rules`), read and write. There is no `calendars:read`. See [Calendars and Supply Routes](working-with/calendars-and-supply-routes.md). |
| **media** | Images and files: `images` and `files` on product nodes, `attachments` on agents — content sent inline as `data`, served at `contentUrl`. A write without `media:write` is not refused and stores nothing (`204` for one object, `200` for a list). See [Working with Products → Images](working-with/products.md#images). |
| **labels** | Labels (`/v1/labels`). See [Labels](../guide/examples/labels.md). |
| **wallet** | Wallets (gift cards, store credits, vouchers) and wallet liability records. See [Gift Cards & Vouchers](../guide/examples/wallets.md). |
| **payment-means** | `payment-means:read` reads payment means, payment cards and singleton payment means, as `retail:read` does. It has no write scope. |
| **integrations** | Payment, shipment, wallet, loyalty and EPI integrations with their configurations, and the wallet and loyalty providers. `integrations` is the single full-access scope; `integrations:read` lists them without the configuration bodies. |
| **links** | Shortened links. |
| **config** | System settings and serial number sequences, and the settings documents under `/v1/config` ([the table of the documents](../guide/examples/configuration.md#config-api-system-settings)); config panels (`/v1/config-panels`) and key-value stores (`/v1/key-value-stores`) — the administrator's routes that create, read, write and delete them. See [Configuration examples → Config Panels](../guide/examples/configuration.md#config-panels). |
| **elements** | The types, properties and methods of the API under `/v1/elements`; a property of products is defined under it. See [Defining a property of products](../guide/examples/products.md#defining-a-property-of-products). |
| **advanced** | Mapped types and sync webhooks for custom data transformations and integrations. See [`mapped-types.md`](mapped-types.md), [`mapped-types-dry-run.md`](mapped-types-dry-run.md), and [`sync-webhooks.md`](sync-webhooks.md). |

> **Note:** Scopes control what API clients can access. Most `:write` scopes have a `:read` twin that exposes the same collections read-only. `calendars:write` and `pos.supervisor:write` have none, and `geo:read` does not reach the time zones that `geo:write` lists. `me`, `advanced`, `config` and `elements` have no read variant; `integrations` and `admin` have restricted ones. See [Credentials → Every Write Scope Has a Read Twin](credentials.md#every-write-scope-has-a-read-twin) for the full table, and your OAuth2 client configuration for assigned scopes.

---

## External Identifiers

Objects with `common identifiers` can hold dynamic external identifiers:

```bash
# Create person with external ID
POST /people '{"identifiers": {"com.example.userId": "123"}}'

# Or use PUT (creates if not exists)
PUT /people/com.example.userId=123 '{"givenName": "John"}'

# Access by external ID
GET /people/com.example.userId=123
```

**The shape of a namespaced key.** What the API recognizes as a namespaced identifier key is **exactly three dot-separated segments**, at most 128 characters, with **no dash in the first** — `com.example.userId`, `com.example.sku`. A dash is fine in the second and third segments, and case is not significant to the shape. Full grammar: [namespaced key](primitives.md#namespaced-key). A key with four segments in a request body is **refused**: the request answers `400` `failed coercion`, "The key 'com.example.orders.id' is not a valid namespaced key", and nothing is stored ([below](#a-malformed-identifier-key-is-refused)). Count the segments first.

"Exactly three" is the part to check, because the natural way to overshoot it is to write something that looks *more* correct rather than less:

```
com.example.thing     valid        com.example.orders.id   INVALID  four segments
com.he-ads.b          valid        com.example             INVALID  two
com.a.b-c             valid        sku                     INVALID  one
com_x.a.b             valid        com-heads.a.b           INVALID  dash in the first segment
a.b.c                 valid        uk.co.acme.customerId   INVALID  four — see below
```

That last row is the one worth planning around. Reversing a domain with a country-code second level — `acme.co.uk`, `acme.com.au` — spends all three segments on the domain alone, so there is nothing left to name the identifier with. Pick a prefix that leaves you a third segment (`uk.co-acme.customerId`, or simply `com.acme.customerId`) before you write it into an integration.

**Where the shape is enforced, and where it is not.** `~orderBy` and `~distinctBy` reject a key outside the shape with a `400` — `Invalid sort key 'identifiers/com.example.orders.id': field not found`, and `Invalid distinct key …` respectively. The message reads as "you have no such identifier" when it means "that is not a key I will accept", so count the segments before going to look for the data. `~where` and `~just` take a key of any shape at `200` and pass it through without complaint, so a key that reads fine in a filter can still be a `400` in a sort. See [what you can sort on](operators-catalog.md#orderbyselectordesc) for both sides of that line. On a **write**, the shape decides whether the key is stored at all — which is the half that costs the most, and is next.

### A Malformed Identifier Key Is Refused

A key outside the shape, sent in a request **body**, fails the whole request: `400` typed `failed coercion`, naming the key, and nothing is stored — the rest of the payload does not land either. The same on `POST`, `PATCH` and `PUT`, on the record's own `identifiers` and on a reference inside it:

```bash
POST /v1/products
[{"identifiers": {"com.example.sku": "W-1", "com.example.orders.id": "ORD-1"}, "name": "Widget"}]
→ 400 {"@type": "failed coercion",
       "error": "Invalid data format. A value could not be coerced to the expected target type.",
       "targetType": "product",
       "failedCoercions": [{
         "success": false,
         "path": ":0/identifiers/^com.example.orders.id",
         "targetType": "namespaced key",
         "inputValue": "com.example.orders.id",
         "message": "The key 'com.example.orders.id' is not a valid namespaced key",
         "inputType": "string"}],
       "suggestion": "Check 'failedCoercions' above. …"}

POST /v1/products
[{"identifiers": {"com.example.sku": "W-2"}, "name": "Widget", "brand": {"identifiers": {"com.example": "B"}}}]
→ 400   "path": ":0/brand/identifiers/^com.example"
```

The `path` follows the body's shape: `:0/…` is the first element of an array body, a single-object `PATCH` of one record reads `/identifiers/^com.example`, and a reference's key sits under the reference's member name. Branch on `targetType: "namespaced key"` and the `^`-prefixed key in `path` rather than on the message.

**Why this is the right answer.** Identifiers are what an upsert matches an incoming record against. A write whose *only* identifier is malformed has nothing to recognize itself by on the next run — if it were stored without the key, a scheduled sync that retries would create a new record every time. Refusing the request keeps the retry idempotent: fix the key, send again, and the record is created once.

**In a URL segment the same key does not route.** `PUT /v1/key-value-stores/com.test` and `GET /v1/products/com.example.orders.id=ORD-1` are `404` — the segment is not recognized as an identifier at all — where the identical key in a body is the `400` above. Position decides which you get; neither stores anything.

**Not every string-keyed map is this strict.** Dynamic properties on a record, `localized text` and headers still drop a key outside their key type without a word. `identifiers` — on every resource, and on every reference — is the one that refuses. Full grammar: [namespaced key](primitives.md#namespaced-key).

### Adding an Identifier to an Object You Can Only Find by Another One

Identifiers listed alongside the payload are used to *select* the object. The `@value` envelope keeps the two apart: the identifiers beside it select, the identifiers inside it are written:

```bash
PUT /people
[{
  "identifiers": {"com.example.userId": "123"},
  "@value": {"identifiers": {"com.example.crmId": "CRM-9981"}}
}]
```

The person is now reachable as both `com.example.userId=123` and `com.example.crmId=CRM-9981`; no other member changes. See [The `@value` Write Envelope](resource-patterns.md#the-value-write-envelope).

**The identifier you are adding has to be unowned, and the envelope does not check it.** The `@value` body above is stored whoever carries `CRM-9981`: when a *different* person already has it, the answer is `200` and both people carry it afterwards. So is a `PATCH` at the object's own address (`PATCH /people/com.example.userId=123` with `{"identifiers": {"com.example.crmId": "CRM-9981"}}`). One body is checked: identifiers listed together in one `identifiers` object of a collection body must refer to the same object.

```bash
PUT /people
[{"identifiers": {"com.example.userId": "123", "com.example.crmId": "CRM-9981"}}]
```

The person is found by the identifier it has and is given the other, in place of the value it had under that name, when no one carries it. A `com.example.crmId` that belongs to a different person is refused with a `400` `failed indexing` and nothing is written — see [Error types](#error-types) and [gotcha 49](common-gotchas.md#49-identifiers-that-name-two-different-objects-are-refused). To add an identifier, list it beside the one you find the object by, in one `identifiers` object. Where you need the envelope, count the carriers first with `GET /people~where(identifiers/com.example.crmId=CRM-9981)~count`.

### An Identifier Value That Two Objects Carry Names Neither

When two objects of a collection carry the same value of an identifier, the identifier names neither of them. A read by it, a write at that address and a body that names the object by it all answer `409` `failed indexing`, and nothing is read or written:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=L1"
```

```json
{
  "@type": "failed indexing",
  "error": "More than one 'Label' carries the used identifier, so it names none of them.",
  "usedIndex": {
    "com.example.labelId": "L1"
  },
  "suggestion": "Check 'usedIndex' above. Merge or remove the duplicates so that exactly one 'Label' carries the identifier; until then it cannot be read, filtered on or written through."
}
```

A body that names the object (`PUT /labels [{"identifiers": {"com.example.labelId": "L1"}, …}]`) answers the same `409`, with the type as the collection writes it (`'label'`) and with `indexerOwner` and `indexType` beside `usedIndex`.

A filter on the objects' own identifiers still finds every carrier, and that is how to find the duplicates:

```bash
GET /labels~where(identifiers/com.example.labelId=L1)~just(identifiers,title)
```

The answer is `200` with both labels. Each is still reached by its `key`. Write another value to the identifier of one of them at its key (`PATCH /labels/key=<key>` with `{"identifiers": {"com.example.labelId": "L2"}}`), or delete one of them, and the identifier names one object again.

### A Database Key That May Not Be There: `key?`

`identifiers.key` in a body has to name an object: a key that no object of the collection has answers `400` `failed indexing`, and nothing is created. `identifiers` also takes the write-only member `key?`, a database key the object may have. If an object of the collection has it, that object is the one written; otherwise the element is read as if `key?` had not been sent. See [Resource Patterns → Database Key Lookup](resource-patterns.md#database-key-lookup).

---

## Common Identifiers and Dynamic Properties

`identifiers` of the type `common identifiers` hold `key` plus all dynamic, namespaced external IDs:
- Supports namespaced keys (e.g., `com.example.id`)
- Enables lookup by external identifier

`definedProperties` exposes:
- `declared`: Static members from schema definitions
- `dynamic`: Properties with `propertyType`, `description`, `requiredOnCreate`

A **dynamic property** is a namespaced member an integration adds to a concept without a schema change — a sync marker, a foreign system's status. Register it once on the collection (`PATCH /v1/{collection}/properties/dynamic`), then read and write its value on individual records as a top-level namespaced key. Two things to know before you rely on it: **registering needs the collection's write scope**, and a refusal is a `200` that registers nothing; and a dynamic property's *value* is not included by `~withAll` or `fields=all`, so it has to be named. See [Dynamic Properties](resource-patterns.md#dynamic-properties).

---

## Field Expansion

Most resources return essential fields only. Non-essential fields are accessed via:
- `~with(...)` / `~withAll`
- `fields=...` or `fields=all` query parameters

**Essential fields** (always returned):
- `identifiers` (including `key`)
- `name`
- `@type` (for polymorphic types)
- `status` (for products)
- `gtin` (for products)

**Non-essential fields** (require `~with`):
- Relations: `categories`, `prices`
- Extended properties: `hidden`, `plu`, `vatClass`

```bash
# Include specific non-essential fields
GET /products/com.example.sku=ABC~with(hidden,plu,vatClass)

# Include ALL fields
GET /products/com.example.sku=ABC~withAll
```

---

## Query Operators

The API supports query operators that modify responses:

```
~with(...)     include non-essential fields
~just(...)     include only specified fields
~without(...)  exclude specified fields
~withAll       include all fields
~where(...)    filter by conditions (AND)
~either(...)   filter by conditions (OR)
~orderBy(...)  sort results
~take(n)       limit result count
~skip(n)       skip first n results
```

> **Mixing Query Layers**
>
> You can combine `~` operators and query parameters in a single request. Query parameters are parsed at the `?` position and applied as a fixed block (`format → where → orderBy → fields → skip → take → simpleJust`) regardless of their order in the URL. Prefer a single style when operator ordering matters.

**Path operators (`~`):** Applied in the order they appear in the URL. Think of `~` as a pipe operator: each step consumes the output of the previous step.

**Query parameters (`?`):** Applied in a fixed internal order (not the order they appear in the URL). Use them for simple, standard filtering/sorting/paging.

See [`operators.md`](operators.md) for the full operator reference, or [`operators-catalog.md`](operators-catalog.md) for a complete catalog with detailed signatures and examples.

---

## HTTP Methods

| Method | Usage |
|--------|-------|
| `GET` | Read resources |
| `POST` | Create new resources |
| `PUT` | Create or update (upsert) |
| `PATCH` | Partial update |
| `DELETE` | Remove resources |

`PATCH` on a writable array member additionally accepts the `add`, `replace`, and `remove` operations — see [Array Write Operations](resource-patterns.md#array-write-operations).

Any write body may also wrap its payload in `@value` to separate the identifiers that select an object from the members applied to it — see [The `@value` Write Envelope](resource-patterns.md#the-value-write-envelope).

A `POST`, `PATCH` or `PUT` with an **array** body is committed in chunks of 200 items rather than as one transaction, so a failure part-way through leaves the earlier chunks written. Set `X-Transaction-Count: all` when a partial write would be worse than no write — see [Transaction chunking](../features/streaming.md#3-transaction-chunking).

For a client that retries, the guide [Writes That Are Safe to Send Twice](../guide/idempotent-writes.md) takes these rules in order, from an identifier of your own to each refusal a second send can meet.

### A Write Needs a Body

A `PUT`, a `PATCH` or a `POST` without a body answers `400` and writes nothing: at an element, at a member, at a collection, and at a finder or an action.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=L1"
```

```json
{
  "@type": "no request body",
  "error": "PUT requests require a request body."
}
```

The message names the verb: `PATCH requests require a request body.`, `POST requests require a request body.`

`null`, `{}`, `true` and `false` are bodies. `{}` at an element changes nothing and answers the element, and `null` at a member clears it. `null` at an element's own address is not `{}`: it removes the element ([Setting an element to `null`](resource-patterns.md#setting-an-element-to-null)).

### Calling a Method

A finder (`/v1/agents/find`), a method of an element and an action are *called*, not stored: by a `PUT`, a `PATCH` or a `POST` with a body at the method's address. A `GET` of a method answers `200` `null` and calls nothing. See [Methods and Actions](methods-and-actions.md).

### A `POST` of One Object Creates, a `POST` of a List Creates or Updates

`POST` with one object creates: `201`, or `409` `This resource, or a resource with these identifiers, already exists.` when the identifier is taken, and nothing changes. `POST` with a list is create-or-update for each element: `200`, existing objects are changed. For an upsert of one object, send it in a list, or `PUT` it at its address (`PUT /v1/products/{id}`) or in a list at the collection. One object sent with `PUT` to the collection, with no identifier in the address, answers `400` `failed coercion`.

### What a `PUT` Creates

A `PUT` at an address that names one element by an external identifier creates the element when nothing holds the identifier, and gives it that identifier:

```bash
PUT /v1/labels/com.example.labelId=L3
{"title": "Three"}
```

The answer is `200` with the new label, `"com.example.labelId": "L3"` in its identifiers. The same holds for a `PUT` at a member below such an address, for a list below a parent (`PUT /v1/products/{id}/labels/com.example.labelId=L5`), and for a list write below a parent that does not exist yet, which creates the parent too: see [Resource Patterns → What a Write Below a Parent Creates](resource-patterns.md#what-a-write-below-a-parent-creates).

The first write to a member of a `/v1/config/…` document that nobody has written is stored like any later one. A `PATCH` of a document nobody has written answers `404`; a `PUT` writes it.

### A Write Through an Element That Is Not There Answers `404`

A `PATCH`, a `PUT` or a `POST` whose address goes through an element that does not exist answers `404`, and nothing is written:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/key=293b89c28afe25c848741fdce347a641" \
  -H "Content-Type: application/json" \
  -d '{"title": "Nobody"}'
```

```json
{
  "@type": "not found",
  "error": "The requested resource was not found.",
  "url": "/v1/labels/key=293b89c28afe25c848741fdce347a641"
}
```

| Request | Answer |
|---|---|
| `PATCH`, `PUT` or `POST` at `key=<a key nothing has>`, or at a member below it (`…/title`) | `404` |
| `PATCH` at `…~where(…)~first` that finds nothing | `404` |
| `PATCH` at `<namespace>=<a value nothing holds>` | `404` |
| `PUT` at `<namespace>=<a value nothing holds>` | `200`, the element is created ([above](#what-a-put-creates)) |
| `GET` of an element that is not there | `200` `null` |
| `GET` of a member below it that the type has (`…/title`) | `200` `null` |
| `GET` of a name below it that the type does not have (`…/titlee`) | `404` |
| `POST` at an element that is there | `405` `method not available`, details `POST is restricted to array types, found label` |

So a `200` on a write means the address reached something. A method or an action of an element that is not there answers `404` too: see [Methods and Actions → An Element That Is Not There](methods-and-actions.md#an-element-that-is-not-there).

### What a Write Answers

A write answers what it wrote: the element for a write at an element, the list of elements for a collection, the member's value for a write at a member's address. A selection after the body indicator `@` shapes the answer, and the answer is then the selection alone:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.personId=P-1/@~just(identifiers)" \
  -H "Content-Type: application/json" \
  -d '{"givenName": "Ada"}'
```

The answer is `200`:

```json
{
  "@type": "person",
  "identifiers": {
    "@type": "common identifiers",
    "key": "6790616ae8f02cfc03d8cb30be57ef23",
    "com.example.personId": "P-1"
  }
}
```

For a collection the indicator stands before the collection: `PUT /v1/@labels~just(title)` answers each written label as `{"@type": "label", "title": "…"}`.

### A Write That Reaches Nothing Writable Answers `204`

A write can be addressed correctly, parsed, accepted — and still reach nothing that can be written. The answer then is **`204`, with no body at all**, and that is how a client tells a dropped write from an applied one without a read-back: an applied write echoes the new value with `200`.

Same route, adjacent leaf, same request shape:

```bash
PATCH /v1/products/properties/dynamic/com.example.shelfLife/description    "Edited"   # 200  "Edited"
PATCH /v1/products/properties/dynamic/com.example.shelfLife/propertyType   "number"   # 204  no body
```

The first leaf is writable and says so by handing the value back; the second is read-only for every caller, a full-scope key included, and re-reading the registry after that call still shows `"propertyType": "string"`. A declared member answers the same way — `PATCH /v1/products/properties/declared/name/type` with `"number"` is a `204`.

**A `204` is not a `404` and not a `400`.** A resource that does not exist is a `404`; a payload the target cannot take is a `400`. A `204` means neither of those happened: the address resolved, the body was accepted, and nothing moved.

The entity-level cousin of this is [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200), where a write the token's scopes do not reach answers `200` and persists nothing. Different status, same lesson — when it matters that a write landed, read the value back.

### What a `DELETE` Reports

`DELETE` answers `200` for anything that routes — there is no `404` for a key that does not exist, and none for a path the token's scopes do not reach ([gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)). A member that cannot be cleared refuses it outright instead, with a `400` saying so ([Incoterms](working-with/stock.md#the-code-cannot-be-cleared)). Otherwise what it reports is a count, and there are three response shapes:

| Response body | Meaning |
|---|---|
| `{"deletedCount": 1, "info": "Deleted 1 items"}` | the resource took the `DELETE`. What it did with it is the resource's own: removed the record, ended it, set it inactive, or left it as it was — or the address is a method ([below](#a-delete-at-a-method-reports-1-and-calls-nothing)) |
| `{"deletedCount": 0, "info": "Nothing happened"}` | nothing was removed |
| *no body at all* | nothing was removed |

A `DELETE` that removes nothing reports `0` or answers without a body: `0` where the target is there and is not removed, and for a well-formed database key that no record has (`DELETE /v1/labels/key=293b89c28afe25c848741fdce347a641`); no body for an identifier that nobody carries (`DELETE /v1/labels/com.example.labelId=NOPE`) and for an ill-formed key (`key=123`). A `DELETE` of a member that is already empty has nothing to write and reports `0`.

**A zero, or an absent body, is a reliable "nothing was removed".** That is what makes the response worth reading: a scope that does not cover the target, an element key matching nothing, and a clear that turned out to have nothing to write each report zero. Most records that cannot be removed report zero too (a product, a person, a trade order), but not all of them: a product group, a product family and a product category answer `1` and read as before.

```bash
DELETE /v1/products/com.example.sku=SKU-1        # 0 — products are not deletable, so zero even with write:api
DELETE /v1/people/com.example.customerId=CUST-1  # 0 — nor are people; erasure is PATCH {"gdprForgotten": true}
DELETE /v1/products/com.example.sku=SKU-1/prices/{key}   # 0 from a token holding products:write but not prices:write
DELETE /v1/trade-restrictions/com.example.restrictionId=REST-1   # 1 — the restriction is removed
DELETE /v1/trade-relationships/com.example.relId=REL-1   # 409 unless its supplier is a manufacturer; then 1
DELETE /v1/products/com.example.sku=SKU-1/unit   # 0 — the member is empty, so there is nothing to write
```

**A clear reports zero the second time, and that is the one thing the count cannot tell apart from a refusal.** The first call writes and counts; the second finds nothing to write and counts nothing:

```bash
DELETE /v1/products/com.example.sku=SKU-1/name   # 1 — the name is cleared
DELETE /v1/products/com.example.sku=SKU-1/name   # 0 — the same request again
```

So a `0` on a request you expected to work means *either* it was refused *or* it had already been done, and only the record says which. Read the record back when that distinction matters. (Deleting a whole record twice is the same story with a different shape: the second call answers `200` with no body at all.)

**A count of `1` is weaker: it does not say that anything was removed or changed.** A resource is free to interpret a removal as something other than a purge, and one that declines the value still counts:

```bash
DELETE /v1/users/com.example.userId=U-1          # 1 — and the user is deactivated, not purged
DELETE /v1/prices/com.example.priceId=PRICE-1    # 1 — a price that has started is ended and kept, with `to` set; one that is yet to start is removed
DELETE /v1/products/com.example.sku=SKU-1/instanceType   # 1 — and the value is unchanged
```

Nor does it prove there was anything there in the first place, so do not read the repeat rule backwards: a removal that is carried out whatever the member holds counts every time, and both requests above report `1` however often they are repeated.

So read the count as *nothing happened* or *something ran*, and read the record back when the question is what this particular resource does with a removal. Which resources purge, which reinterpret and which ignore is documented per resource — see [Users → Deactivating a User](users.md#deactivating-a-user) and [Credentials → Removing a Credential](credentials.md#removing-a-credential) for the two that sit on opposite sides of it.

<a id="a-delete-at-a-method-reports-1-and-calls-nothing"></a>**A `DELETE` at a method reports `1` and calls nothing.** A finder and a boolean action are called by a write with a body, never by a `DELETE`, and still the count is `1`:

```bash
DELETE /v1/agents/find                                              # 1 — and no finder is called
DELETE /v1/trade-orders/com.example.orderId=O-1/actions/tryApprove  # 1 — and the order is not approved
```

Here a `1` does not even say that anything was called. Never use `DELETE` on a method or an action: see [Methods and Actions](methods-and-actions.md#what-does-not-run-a-boolean-action).

**`DELETE` addresses one target.** A collection path removes nothing at all — `DELETE /v1/labels`, `DELETE /v1/labels~where(...)` and `DELETE /v1/products/{key}/labels` are each a `0`, not a bulk delete. To clear an array member use `PUT []` or `PATCH {"replace": []}`, and to detach a subset use `PATCH {"remove": [...]}` — see [gotcha 22](common-gotchas.md#22-clearing-array-properties) and [Array Write Operations](resource-patterns.md#array-write-operations).

---

## Content Types

### Response Formats (Accept Header)

| Accept Header | Shorthand | Use Case |
|---------------|-----------|----------|
| `application/json` | `json` | Default, buffered response |
| `application/x-ndjson` | `ndjson` | Line-delimited; large exports with `;stream=true` |
| `text/csv` | `csv` | Tabular export |
| `text/plain` | `txt` | A single text value, unquoted (see below) |
| `text/html` | `html` | A single text value in a minimal HTML document (see below) |
| `application/sql` | `sql` | SQL INSERT/UPDATE/DELETE statements (requires mapped type output) |
| `application/vnd.ms-sqlserver.csv` | - | SQL Server CSV format for bulk import (needs no mapped type: it prints any flat rows, and a list member as its JSON text) |

**`text/plain` and `text/html` serve one text value, not a document.** They apply to a request that resolves to a single text value — a member such as `/v1/products/{key}/name` — and return it with no JSON quoting, `text/html` wrapping it in a minimal HTML document. Anything else is a **406**, including a whole object, a collection, and a numeric value such as `~count`. A member the record leaves empty is a `204`. If you want a whole object or collection as text, `text/csv` is the format that takes one.

```bash
curl -X GET -u ":banana" -H "Accept: text/plain" "https://example.app.heads.com/api/v1/products/{key}/name"  # 200 → Widget
curl -X GET -u ":banana" -H "Accept: text/plain" "https://example.app.heads.com/api/v1/products?limit=1"     # 406
```

**`text/csv` serves objects.** A list of objects answers a header row and a line for each (`@type,name,status`). A value that is not an object — one text such as `/v1/products/{key}/name`, a list of texts, a number — answers **406**, with `Accept: text/csv` and with the `.csv` suffix, with or without `;stream=true`:

```json
{
  "@type": "not acceptable",
  "error": "The server cannot convert the response to CSV.",
  "suggestion": "Try a different accept header, for example application/json."
}
```

Nothing to answer is a `204`.

**Default behavior:** If no Accept header is provided or `*/*` is used, `application/json` is returned.

**Shorthand values:** The Accept header supports shorthand values like `Accept: json` or `Accept: ndjson`. Every shorthand in the table above is also the format's path suffix — see [Format by path suffix](#format-by-path-suffix).

**Content-Type defaults for input:** When sending data via POST/PUT/PATCH, if no Content-Type header is provided, `application/json` is assumed.

### Format by Path Suffix

A declared extension on the **last path segment** selects the format, ahead of whatever the `Accept` header asks for:

```bash
GET /v1/products.csv?limit=10
GET /v1/products.ndjson~take(5)
GET /v1/products/gtin=1.json
GET /v1/products/gtin=1/name.txt
```

The extensions are `.json`, `.ndjson`, `.csv`, `.sql`, `.txt` and `.html` — the same set as the shorthands in the table above.

**The suffix stands on the member or at the end of the path, before the query.** `/v1/products.csv~just(name)~take(1)` and `/v1/products~just(name)~take(1).csv` answer the same CSV. On the member it must be in the last path segment: an operator after it whose argument holds a `/` (`/v1/products.csv~where(identifiers/com.example.sku)`) starts a new segment, and the request answers `404`. Put the suffix at the end of such a path.

**The `Accept` entry naming the same type supplies the parameters.** `/v1/products.csv` with `Accept: text/csv;delimiter=|` is pipe-delimited. Parameters sitting on some *other* type's entry are ignored, because that entry is not the one that won: `Accept: application/json;stream=true` with `.csv` is a buffered CSV, not a streamed one. Put the parameters on the entry for the format the suffix selects.

**Every extension doubles as a short name** in `Accept` and `Content-Type`: `csv`, `html`, `txt`, `json`, `ndjson` and `sql`.

**`text/plain` and `text/html` read parameters like every other format.** `;stream=true` is taken and changes nothing, since the answer is one text value; `;stream=1` is the same `400` any other format answers with — see [Accept parameter tolerance](#accept-parameter-tolerance).

**An unrecognized suffix stays part of the name.** `/v1/products.xml` is a `404 not found` — nothing is stripped, and the request is read as asking for a resource with a dot in its name. `?format=` is reserved and answers `404`.

**Cursor pagination follows the suffix.** `/v1/products.json?orderby=name&limit=2` carries `X-Has-More` and `X-Cursor-Next`; a non-JSON suffix carries neither, exactly as a non-JSON `Accept` does — see [Pagination](pagination.md).

**One gap to know about:** an error answering a request that asked for NDJSON *by suffix* is framed as indented JSON rather than as a single line — see [Error response framing](#error-response-framing).

### Request Content-Type Defaults

When sending data:
- If no Content-Type header is provided, `application/json` is assumed
- For NDJSON import, explicitly set `Content-Type: application/x-ndjson`
- NDJSON accepts trailing newlines on import
- CSV import parses header row and supports quoted values

### JSON Serializer Parameters

The JSON content type accepts parameters to control output:

```bash
# Skip null fields (enabled by default)
Accept: application/json; skipNulls=true

# Include null fields (useful with ~with to show explicitly null values)
Accept: application/json; skipNulls=false

# Strip @type annotations
Accept: application/json; skipTypes=true

# Serialize numbers as strings (for precision)
Accept: application/json; numberHandling=string

# Use the default (numbers stay JSON numbers) — the literal token null
Accept: application/json; numberHandling=null

# Serialize and send the array incrementally (faster first byte)
Accept: application/json; stream=true

# Skip specific members from output
Accept: application/json; skipMembers=prices,images
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `skipNulls` | boolean | `true` | Omit null fields from output |
| `skipTypes` | boolean | `false` | Strip `@type` discriminators |
| `numberHandling` | `string`, `number` or `null` | `number` | `string` serializes numbers as strings for precision; `null` selects the default — see [The literal `null`](#the-literal-null-as-a-parameter-value) |
| `stream` | boolean | `false` | Serialize and send the collection incrementally instead of building the whole body first — see [Streaming](../features/streaming.md) |
| `skipMembers` | comma-separated | — | Member names to exclude from output |

**`skipNulls` + `~with` interaction:** When `skipNulls=true` (default), null fields are omitted. However, if a field is explicitly requested via `~with()`, a null value is included to indicate the field exists but is empty.

### CSV Serializer Parameters

`text/csv` takes four parameters. Three of them describe the shape of the output; `stream` is the delivery flag every collection format has.

```bash
# Pipe-separated instead of comma-separated
Accept: text/csv;delimiter=|

# Join the elements of an array member with something other than [+]
Accept: text/csv;arrayDelimiter=/

# Quote with single quotes instead of double quotes
Accept: text/csv;quoteChar='

# Emit the header row, then the rows a read batch (200) at a time
Accept: text/csv;stream=true
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `delimiter` | string | `,` | Separates fields. Three values must be quoted — see [Three delimiters that must be quoted](#three-delimiters-that-must-be-quoted) |
| `arrayDelimiter` | string | `[+]` | Joins the elements of an array member inside a single field |
| `quoteChar` | string | `"` | Wraps a quoted field. An empty value disables quoting |
| `stream` | boolean | `false` | Serialize and send the collection incrementally instead of building the whole body first — see [Streaming](../features/streaming.md) |

A record that renders as `{"@type": "product", "name": "Shirt, Blue", "gtin": ["7312345678909", "7312345678916"], "unit": null}` comes back like this at the defaults:

```
@type,name,gtin,unit
product,"Shirt, Blue","7312345678909[+]7312345678916",
```

**The same four parameters serve a CSV *upload*.** `Content-Type: text/csv;delimiter=|` is read by the same parser out of the same settings, so a request body is split on the delimiter, array delimiter and quote character you name — and the three delimiters that need quoting below need it there too.

**`arrayDelimiter` and `quoteChar` belong to `text/csv` alone.** The SQL Server CSV format has its own smaller set — `delimiter`, `nullValue` and `stream`, and no way to change the quoting or to join an array. Sent to `application/vnd.ms-sqlserver.csv`, `arrayDelimiter` and `quoteChar` are simply names it does not recognize, so they are absorbed and ignored with no error. See [SQL export → Serializer parameters](../features/sql-export.md#22-serializer-parameters).

#### What a Value Prints

A field holds the member's value as the JSON of the same request prints it, laid out as CSV. A date is its ISO text. A decimal is its number, without the quotes JSON puts around it. An object and a list are one quoted field each.

| Member value | Field, at the defaults |
|---|---|
| A date | `2028-12-21T19:52:08.670Z` |
| A decimal (`"12.5"` in JSON) | `12.5` |
| An object | `"@type=wallet balance,available=500,currency=SEK,validThru=2028-12-21T19:52:08.670Z,status=active"`: `key=value` pairs joined by the delimiter, in one quoted field |
| An object inside an object | a quoted field inside the field, its quotes doubled: `"@type=wallet provider,identifiers=""@type=wallet provider identifiers,key=56961453415866638a0db6a10392b15e,providerId=com.heads.gift-card"",providerId=com.heads.gift-card"` |
| A list of scalars | `"7312345678909[+]7312345678916"`: joined by `arrayDelimiter`, always quoted |
| A list of objects | `"@type=label,title=Sale,appliedToCount=1[+]@type=label,title=""New, in"",appliedToCount=1"`: each object as its pairs, inside the list's one pair of quotes |
| An empty list | `""` |
| `null` | an empty field |

`GET /v1/wallets~just(walletId,initialAmount,validThru)` with `Accept: text/csv`:

```
@type,walletId,initialAmount,validThru
wallet,10000001,500,2028-12-21T19:52:08.670Z
wallet,10000002,125.5,2028-12-21T19:52:08.704Z
```

The pairs of an object are joined by the `delimiter` of the request, and the elements of a list by its `arrayDelimiter`. With `Accept: text/csv;delimiter=|;arrayDelimiter=/` the fields above read `"@type=label|title=Sale|appliedToCount=1/@type=label|title=New, in|appliedToCount=1"` and `"7312345678909/7312345678916"`.

An object is not printed as JSON here. A loader that needs JSON in the field asks for `application/vnd.ms-sqlserver.csv`, which prints an object or a list as its JSON text, or narrows the request to scalar members with `~just(...)`.

#### What Gets Quoted

Quoting is decided per field, and it is not a fixed "a comma is quoted" rule — it follows whatever `delimiter` and `quoteChar` you asked for.

| Member value | Field, at the defaults |
|---|---|
| `["7312345678909", "7312345678916"]` | `"7312345678909[+]7312345678916"` — joined, then quoted |
| `["7312345678909"]` | `"7312345678909"` — one element, still quoted |
| `Shirt, Blue` | `"Shirt, Blue"` — it contains the delimiter |
| `Widget` | `Widget` — nothing to escape |
| `a;b` | `a;b` — a semicolon is not the delimiter |
| unset, or `null` | *(empty, and unquoted)* |

**An array member is always quoted**, whatever it holds and however few elements it has. A scalar is quoted only when it contains the delimiter, the quote character or a newline, and a quote character inside the value is doubled (`x "z"` becomes `"x ""z"""`). So quoting is a property of the member's shape as much as of its value: a one-element `gtin` comes back quoted on the same line as a bare, unquoted `name`.

**Change the delimiter and the quoting changes with it.** Under `;delimiter=|` the name above is no longer quoted, because it no longer contains the delimiter:

```
@type|name|gtin|unit
product|Shirt, Blue|"7312345678909[+]7312345678916"|
```

A loader that assumes a field containing a comma is always quoted will misread that row.

#### `quoteChar` Is a String, Not a Character

Nothing limits it to a single character, and nothing checks it against the delimiter:

```
Accept: text/csv;quoteChar='    →  product,'Shirt, Blue','7312345678909[+]7312345678916',
Accept: text/csv;quoteChar=~~   →  product,~~Shirt, Blue~~,~~7312345678909[+]7312345678916~~,
```

**An empty `quoteChar` disables quoting altogether**, as the parameter's description promises, and it is the only way to get an unquoted field. It is also the only way to get a row that does not line up:

```
Accept: text/csv;quoteChar=
@type,name,gtin,unit
product,Shirt, Blue,7312345678909[+]7312345678916,
```

The header declares four columns and the data row now has five, because nothing protects the comma inside `Shirt, Blue`. Reach for this only when you know no value can contain the delimiter.

#### Three Delimiters That Must Be Quoted

**A comma, a semicolon and whitespace are separators in the header itself**, so written plainly they never reach the serializer — and they are the three an integrator is most likely to want. Wrap the value in double quotes and it arrives intact:

```bash
Accept: text/csv;delimiter=";"        # semicolon-separated, the Excel default across much of Europe
Accept: text/csv;delimiter=","        # the documented default, written out
Accept: text/csv;delimiter="<a tab>"  # tab-separated
Accept: text/csv;delimiter=" "        # a single space
```

That is the RFC 2045 quoted-string form, and it is not specific to `delimiter` or to `Accept`. It works on `Content-Type` for an upload, on `application/vnd.ms-sqlserver.csv` as well as `text/csv`, and on every parameter — `;arrayDelimiter=","` joins an array's elements on a comma, and `;nullValue=";"` is a semicolon. Inside the quotes a backslash escapes the next character, so a delimiter of `"` is `;delimiter="\""` and one of `\` is `;delimiter="\\"`.

**Quoting is a spelling, not a cast.** A quoted value is coerced exactly as an unquoted one, so `;stream="true"` is the boolean `true` and `;batchSize="100"` is the number `100`, not the strings.

**Quoting has to close to count.** An unbalanced or early-closing quote is ordinary text: `;delimiter="` is the one character `"`, `;delimiter=a"b` is the three characters `a"b`, and `;delimiter="a"b` is the four characters `"a"b`.

**Write one of the three plainly and it is lost, in one of two ways.**

| What you write | What you get |
|---|---|
| `;delimiter=,` | `200`, empty delimiter — the comma ends the media type, and every parameter after it goes with it |
| `;delimiter=<tab>`, `;delimiter=<space>` | `200`, empty delimiter — an all-whitespace value is trimmed to nothing |
| `;delimiter=;` | **`400`** — `Invalid content type parameter '=', which takes string`. The message names a bare `=` rather than the parameter you wrote |
| `;delimiter=;arrayDelimiter=/` | `200`, empty delimiter — with a parameter after the semicolon there is no empty one left to reject, and that parameter still applies |
| `;delimiter=%3B` | `200`, and the delimiter is the three literal characters `%3B` — nothing percent-decodes a parameter value |

**An empty delimiter does not produce a broken file — it produces a plausible one.** Every field is quoted (an empty string is contained in every value), the quotes run together, and a reader takes the whole line as a single column:

```
Accept: text/csv;delimiter=,
"@type""name""gtin""unit"
"product""Shirt, Blue""7312345678909[+]7312345678916"
```

That parses cleanly, as one column named `@type"name"gtin"unit`. Nothing in the status code or the body says the delimiter was dropped.

**Unquoted, the two are lost at different stages, and that is why a comma takes the rest of the header with it.** A semicolon reaches the parameters and ends one assignment; a comma never reaches them at all, because the header is a comma-separated *list of media types* and is cut there first. So `;delimiter=;arrayDelimiter=/` loses the delimiter and keeps the array delimiter, while `;delimiter=,;arrayDelimiter=/` loses both — everything past the comma has become a second media type that matches nothing. The same is true of any parameter, not just the array delimiter: `;delimiter=,;quoteChar=~~` returns a body byte-identical to `;delimiter=,` on its own. Quoted, neither cut happens: `;delimiter=",";quoteChar=~~` keeps both, and `text/csv;delimiter=",", application/json` is still a two-entry list whose first entry matches.

**`arrayDelimiter` has the same three holes and the same fix**, and unquoted its failure is quieter still — `;arrayDelimiter=,` joins an array's elements with nothing at all, so `["7312345678909", "7312345678916"]` comes back as `"73123456789097312345678916"` and there is no boundary left to find. A value is also read only as far as its first comma, so `;arrayDelimiter=x,y` sets it to `x`. Quote it and both go away: `;arrayDelimiter=","` joins on a comma and `;arrayDelimiter="x,y"` on the three characters you wrote.

**Anything else needs no quoting, at any length** — `|`, `::`, `[+]`, even `a b`. Unquoted, **leading whitespace is kept and trailing whitespace is trimmed**, so `;delimiter= |` is a two-character delimiter (space, then pipe) while `;delimiter=| ` is just `|`. That asymmetry is also why an all-whitespace value ends up empty, and quoting is how you keep whitespace at either end.

**The one value you will see written down needs the quotes.** Both CSV formats document `delimiter` in the generated spec as *"default is comma"* — accurate about the **setting**, and the one spelling of it a header cannot carry plainly, so writing the documented default out explicitly is the request in this section a reader is likeliest to make by accident. `;delimiter=","` sends it.

**The examples beside that description are safer than the description.** The CSV and SQL serializer, deserializer and settings types each carry example objects of their own, and every one of them that sets a `delimiter` names `|` — a value that needs no quoting. Look for them on the type's own model page: nothing else in the spec references any of these types, so that page is the only place they appear.

### Accept Parameter Tolerance

Every content type that serializes a collection — `application/json`, `application/x-ndjson`, `text/csv`, `application/sql`, `application/vnd.ms-sqlserver.csv` — accepts parameters it does not recognize and ignores them. A standards-compliant header is safe to send:

```bash
Accept: text/csv;charset=utf-8          # charset ignored, rows returned
Accept: application/json;q=0.9          # q ignored, array returned
Accept: text/csv;delimiter=|;charset=utf-8   # delimiter honored, charset ignored
```

A misspelled parameter **name** falls into the same bucket: it is ignored, silently, so `;strem=true` is a perfectly successful buffered response and nothing reports the typo.

> **An invalid *value* on a parameter the format does recognize is a `400`, and the message names it.** Settings are coerced as one set, so a single value the declaration cannot accept fails all of them — but the response says which parameter, and what it would have taken:
>
> ```
> Accept: application/json;stream=truex
> → 400  Invalid content type parameter 'stream=truex', which takes boolean?
>
> Accept: application/json;skipNulls=1
> → 400  Invalid content type parameter 'skipNulls=1', which takes boolean?
>
> Accept: application/sql;mode=upsert
> → 400  Invalid content type parameter 'mode=upsert', which takes 'insert' or 'sync' or 'merge' or null
>
> Accept: application/sql;batchSize=abc
> → 400  Invalid content type parameter 'batchSize=abc', which takes number?
> ```
>
> The `details` names the **first** parameter it cannot accept, so a header with two bad values reports the leftmost and you fix them one at a time. The body is an ordinary error document with `@type` of `bad request`, framed to the `Accept` header like any other — see [Error response framing](#error-response-framing).
>
> Booleans must be spelled `true` or `false` — `1`, `0`, `yes` and `on` are all rejected. The two enums are strict about their own values but both also accept `null`; see [The literal `null` as a parameter value](#the-literal-null-as-a-parameter-value) below. Any value may be wrapped in double quotes without changing what it means — `;stream="true"` is still the boolean — which is how a value containing a `;` or a `,` is sent at all; see [Three delimiters that must be quoted](#three-delimiters-that-must-be-quoted).

> A value the parameter cannot take is never answered with an empty body on a success status. On a `GET` of a collection in a line-delimited format, a `204` means the collection was empty.

### The Literal `null` as a Parameter Value

Two serializer parameters accept `null` alongside their named values. A serializer parameter is written in the `Accept` header, where every value is text, so `null` here is the six literal characters — and it means **use the default**:

| Parameter | Formats | Accepted values |
|---|---|---|
| `mode` | `application/sql` | `insert`, `sync`, `merge`, `null` |
| `numberHandling` | `application/json`, `application/x-ndjson` | `string`, `number`, `null` |

The token is case-insensitive and tolerates surrounding spaces — `;mode=NULL` and `;mode= null ` both work — but nothing else near it does: `;mode=nullx` and an empty `;mode=` are both the `400` above.

```bash
Accept: application/json;numberHandling=null   # numbers stay JSON numbers, as by default
Accept: application/sql;mode=null              # same statements as any other mode
```

> **This is not "header values are text, so anything parses".** Only a parameter whose declaration includes `null` takes the token. Every other parameter reads it as ordinary text and does whatever that means for its own type:
>
> ```
> Accept: application/json;skipNulls=null
> → 400  Invalid content type parameter 'skipNulls=null', which takes boolean?
>
> Accept: application/vnd.ms-sqlserver.csv;nullValue=null    # the string "null" — a usable NULL placeholder
> Accept: application/json;skipMembers=null                  # a member list holding one name, "null"
> ```
>
> An *optional* parameter is not a nullable one: `skipNulls`, `skipTypes` and `stream` are all `boolean?`, and a `boolean?` accepts the flag or nothing at all — never the token.

Only `numberHandling` makes the choice observable. `null`, `number` and the bare content type all serialize `"id": 0`, against `"id": "0"` for `numberHandling=string`. `mode` is a hint the SQL serializer does not act on, so `insert`, `sync`, `merge` and `null` produce byte-identical output — see [SQL export](../features/sql-export.md#22-serializer-parameters).

> **In the OpenAPI spec the token is carried by `nullable`, not by the enum.** Both parameters publish their named values only — `"enum": ["insert", "sync", "merge"]` and `"enum": ["string", "number"]` — with `"nullable": true` beside them, and each one's `description` says what `null` selects. So a generated client that types `mode` as a three-value enum is not contradicting this page: the fourth spelling is the nullable flag rather than a missing enum member. See [OpenAPI extensions](openapi-extensions.md#properties-with-a-fixed-set-of-values-carry-none-of-these).

### Error Response Framing

An error body is **the same JSON document on every content type** — same members, same `@type` discriminator, same status code. Only its *framing* follows the `Accept` header, and the response's `Content-Type` tells you which one you got:

| Accept header | Error `Content-Type` | Error body |
|---------------|----------------------|------------|
| `application/x-ndjson` or `ndjson`, with or without `;stream=true` | `application/x-ndjson` | One newline-terminated line |
| `application/json`, `json`, `text/csv`, `application/sql`, `application/vnd.ms-sqlserver.csv`, `text/plain`, `text/html`, `*/*`, or no `Accept` at all | `application/json` | Indented JSON |

A client reading NDJSON therefore gets an error as one more line of the stream it was already parsing, rather than as a multi-line document a line-oriented reader can make nothing of:

```bash
curl -sS "https://example.app.heads.com/api/v1/products?limit=50&orderby=identifiers/key&after=not-a-token" \
  -H "Accept: application/x-ndjson" -u ":banana"
```

```json
{"@type":"bad request","error":"The request was invalid and could not be processed.","details":"Malformed cursor token: invalid base64url or JSON"}
```

That single line is valid input to `jq`, and appending a failed request's output to a `.ndjson` file leaves the file readable. Ask for the same failure as `application/json` and you get the identical document, indented over several lines.

This is framing, not a new error type: no new `@type`, no new members. A client that already parses error bodies needs no change; one that splits responses on newlines might.

**Errors are never rendered as CSV or SQL rows.** A failed `text/csv` or `application/sql` export answers with the indented JSON error body, so check the status code before handing a response to a CSV or SQL parser — see [Gotcha 36](common-gotchas.md#36-an-error-response-is-json-whatever-format-you-asked-for).

**A `.ndjson` path suffix does not reach the framing.** The table above reads the `Accept` header, and only that: a request that asked for NDJSON by [path suffix](#format-by-path-suffix) — `/v1/products.ndjson~take(5)` — gets its *data* as NDJSON but its *errors* as indented JSON, where the same failure under `Accept: application/x-ndjson` is a single line. Send the header as well as the suffix when line-framed errors are what your reader depends on.

**Every error response carries a `Content-Type`.** There is no need to sniff the body to find out what an error response contains.

**`Error-Info` is unaffected by framing.** Every error response also carries the same document as compact, single-line JSON in the `Error-Info` response header, identically on every content type. A character outside ASCII is written as `\uXXXX` there. For `failed assertion` and `refused paths` the header carries the document without `failures`; the body has them.

**`Error-Info` can be large, and a large one costs a Node client the whole answer.** The header has no length limit. An error that quotes the refused value holds the value whole, in the body and in the header: a `PUT` of `{"text": "<20,000 characters>"}` to a text value of a config panel answers `400` `failed coercion` with an `Error-Info` of 20,462 characters.

| Client | What it does with that answer |
|--------|-------------------------------|
| `curl` | Reads it: status `400`, header and body. It reads a header line of 100 kB; past that it stops with `A value or data field grew larger than allowed` |
| Node `fetch` | Throws `TypeError: fetch failed`, whose `cause.code` is `UND_ERR_HEADERS_OVERFLOW`. No status, no body |
| Node `node:http` | An `error` event with code `HPE_HEADER_OVERFLOW`. No status, no body |
| Node started with `--max-http-header-size=1000000` | Reads it, through `fetch` and through `node:http` |

Node gives up when the headers of a response pass 16 kB. So:

- Read an error from the body, not from the header.
- Treat a header overflow as a refused request. Nothing was written. To read why, send the request again with a client that takes large headers.
- Keep a large value out of a write that carries other values, where you can: a refusal of one member quotes what was sent for it.

> **Not the same thing as a mid-stream error.** Everything above is the ordinary HTTP error response — the status code is real and the body is the whole response. A `"@type": "mid-stream error"` element instead appears *inside* an otherwise successful `200` body, when a streamed read fails on a record after the first. Both are line-framed for NDJSON, so one line-oriented reader handles both; only the status code distinguishes them. See [Streaming → Error handling](../features/streaming.md#4-error-handling).

### Error Types

Every error body names what went wrong in its `@type` discriminator. **Branch on `@type` rather than on the status code.** The status codes below are the ordinary ones each type is raised with, not a contract — treat the column as indicative, and read `@type` when you need to know what actually happened.

No request under `/api/v1` is answered `429`. A route outside `/api/v1` does: the route on which a sync webhook receives deliveries ([Sync Webhooks → The rate limit](sync-webhooks.md#the-rate-limit)).

| `@type` | Typical status | Meaning | Type-specific members |
|---------|----------------|---------|-----------------------|
| `bad request` | 400 | The request was invalid and could not be processed — also the answer to a bad value on an `Accept` parameter, where `details` names the parameter, and to a value outside a member's vocabulary, where `details` names every value that member does accept | — |
| `no request body` | 400 | A `PUT`, `PATCH` or `POST` was sent without a body: at an element, a member, a collection, a finder or an action. `error` names the verb ([A Write Needs a Body](#a-write-needs-a-body)) | — |
| `invalid uri syntax` | 400 | The request URI could not be parsed | `uri`, `invalidSection` |
| `failed indexing` | 400, 409 | Identifiers in the request named no existing object of the expected type (`400`) — or named two different ones (`400`) — or named an existing object in a list that cannot take it in (`400`) — or held a value that two objects carry (`409`). The four messages are told apart below | `usedIndex`, `indexerOwner`, `indexType` |
| `unknown directive` | 400 | A key of the body begins with `@` and is neither an annotation (`@type`, `@self`) nor a directive (`@if`, `@value`, `@resolveValue`). Nothing is written ([Write Envelopes → Refusals](resource-patterns.md#refusals)) | `keys`, `registeredKeys` |
| `invalid index` | 400 | The index value is not valid for the indexer — e.g. a bare number where identifiers were expected | `usedIndex`, `indexerOwner`, `indexType` |
| `failed coercion` | 400 | A value could not be coerced to the type the target expects | `targetType`, `failedCoercions` |
| `unauthorized` | 401 | Missing or unusable credentials | — |
| `forbidden` | 403 | A request that the caller's scopes reach but do not allow, on the configuration store under `/v1/context`, a config panel, a key-value store or an EPI configuration ([Refusals](working-with/configuration-store.md#refusals)), and the personal data export under a key that lacks a scope it needs ([Answering a GDPR Access Request](../guide/gdpr-access-request.md)). A scope problem anywhere else is a `404` or a silent `200` (see below) | `authorizedScopes` |
| `not found` | 404 | No such resource | `url` |
| `method not available` | 405 | The method is not supported on this target | `method` |
| `not acceptable` | 406 | The value cannot be printed in the format asked for: an object, a list or a number as `text/plain` or `text/html`, one text or a number as `text/csv`. An `Accept` type the API does not know is not refused: the answer is `200` in JSON | — |
| `conflict` | 409 | Duplicate or conflicting resource | `conflictingResource` |
| `state conflict` | 409 | The write is refused by the state of the resource. It is the type of most business refusals of a write | `details`, `info` |
| `failed assertion` | 409 | An assertion sent to `/v1/assert` does not hold ([Assert](assert.md)) | `failures` |
| `refused paths` | 400 | One or more paths of a `/v1/write` or `/v1/read` were refused; inside `/v1/write` a failed assertion comes as this ([Write and Read → A Refused Path](write-and-read.md#a-refused-path)) | `failures` |
| `unsupported media type` | 415 | No deserializer for the request `Content-Type` | — |
| `internal error` | 500 | An unexpected server-side failure, sanitized | — |

**Every type draws on the same three base members**, whatever its discriminator: `error` (the general category — always present), `details` (the occurrence-specific message) and `suggestion` (advice for avoiding the failure next time). Only `error` is guaranteed; `details` and `suggestion` appear when there is something specific to say. The type-specific members above are added on top.

Three details worth knowing before you write the switch:

- **`failed indexing` is a write-side failure, and it echoes your input back.** It means a nested reference in your payload — `{"product": {"identifiers": {"com.example.sku": "NOPE"}}}` — named no object that exists. The identifiers you sent come back in `usedIndex`, and `suggestion` names the type that was being looked for, so you can tell a typo from a genuinely absent record without a second request. One other thing raises it, and the payload is blameless there: a `POST` that has to *create* a record while the token only reaches the read-only twin of the collection reports the same error about its own identifiers — see [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

    **It has a second cause: identifiers that name two *different* objects.** Every identifier inside one `identifiers` object — and every identifier inside one path segment, as in `GET /v1/people/com.example.a=1;com.example.b=2` — has to refer to the same object. One identifier that resolves alongside others no object owns yet resolves to that object and *assigns* the new identifiers to it; that is how an identifier is added to a record you can only find by another one. Identifiers that resolve to two different objects are refused instead, and nothing is written — an array body is refused whole, not element by element. `identifiers.key` takes part like any other identifier, so the key of one record sent together with an identifier owned by another is refused too.

    ```json
    {
      "@type": "failed indexing",
      "error": "The used identifiers belong to more than one existing 'person'. Writing them would introduce a duplicate.",
      "usedIndex": { "com.example.customerNo": "12345", "com.example.memberId": "M-9" },
      "indexerOwner": "people",
      "indexType": "'COS database key' or 'common identifiers'",
      "suggestion": "Check 'usedIndex' above. Every identifier must refer to the same instance of 'person'. In this case, some other 'person' already uses one of them."
    }
    ```

    This reaches top-level collections, nested references (`owner`, `customerAgent`, `product` on an order item) and path lookups alike. A single-object `POST` of an identifier that is already taken answers `409 conflict`. Some nested references are resolved by the parent resource rather than by the collection, and those answer the parent's ordinary `400 bad request` with `details` reading `Could not establish an identity of type agent from the data included in the "customerAgent" member of the input object: the index refers to more than one object`. To find out which objects the identifiers actually point at, ask for each one on its own: `GET /v1/people~where(identifiers/com.example.memberId=M-9)~just(identifiers)`. See [gotcha 49](common-gotchas.md#49-identifiers-that-name-two-different-objects-are-refused).

    **It has a third cause: an existing object named in a list that takes no new elements.** An order's `sellers`, `buyers`, `shipments` and `payments`, a delivery's `items` and other lists of this kind hold objects that live in a collection of their own. An object that exists and is not in the list cannot be put there by naming it: the write is refused, and nothing is written.

    ```json
    {
      "@type": "failed indexing",
      "error": "The used identifiers name an existing 'agent' that is not in 'trade order agents', and it cannot be added there.",
      "usedIndex": { "com.example.storeId": "south", "key": "5671e98429ab5c9ed5c0b4e4f2d66cb2" },
      "suggestion": "Check 'usedIndex' above. It names an existing 'agent' outside 'trade order agents'. Write that 'agent' where it is, or name one that 'trade order agents' holds.",
      "indexerOwner": "trade order agents",
      "indexType": "'COS database key' or 'common identifiers'"
    }
    ```

    For this cause `usedIndex` holds one member more than the request sent: the `key` of the object named. See [Resource Patterns → An Existing Object Named in a List That Takes No New Elements](resource-patterns.md#an-existing-object-named-in-a-list-that-takes-no-new-elements).

    **And a fourth, the one that is a `409`: an identifier value that two objects carry.** It names neither of them, on a read as on a write, until one of the two gives it up. See [An Identifier Value That Two Objects Carry Names Neither](#an-identifier-value-that-two-objects-carry-names-neither).

    Tell the four apart by `error`:

    | `error` begins | Status | Cause |
    |---|---|---|
    | `Found no matching '<type>' using this index.` | 400 | the identifiers, or the `key`, name nothing |
    | `The used identifiers belong to more than one existing '<type>'.` | 400 | they name two different objects |
    | `The used identifiers name an existing '<type>' that is not in '<list>'` | 400 | they name one object, outside a list that takes no new elements |
    | `More than one '<type>' carries the used identifier` | 409 | one identifier value is carried by two objects |
- **A `403` carries `"@type": "forbidden"` and `authorizedScopes`.** It comes from the configuration store under `/v1/context`, config panels, key-value stores, EPI configurations and the personal data export ([Refusals](working-with/configuration-store.md#refusals), [Answering a GDPR Access Request](../guide/gdpr-access-request.md)); the export lists the scopes the key lacks. Everywhere else a missing scope is a `404`, and a token that is short a scope does not get refused: the resources its scopes do not cover are simply absent from the graph it can see, so a read or a write against one is a `404` whatever the path spelling (a `DELETE` answers `200` and removes nothing: see [What a `DELETE` Reports](#what-a-delete-reports)), and a write that landed on a read-only twin is a `200` that persists nothing. **Confirm a write by reading the value back, not by its status** — see [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200), and ask [`/v1/scopes`](#checking-what-a-key-can-do-v1scopes) what the key actually holds. A `403` without an error body in the shape above did not come from the API: it came from something in front of it — a gateway, proxy or load balancer.
- **`failedCoercions` is a list, not a message.** This is the one type that carries **no `details` member at all** — its `error` string says only that *something* could not be converted, and everything specific is in the list. (Its sibling refusal for a value outside a named vocabulary is a `bad request`, which does the opposite: the specifics are in `details`.) Each entry describes one value that could not be converted — `success`, `targetType`, `inputValue`, `inputType`, `path` (where in the body it sat) and `message` — so it is the fastest way to find which member was wrong, and reading it is the whole point of the type. Three things to know before you rely on the shape:
    - **A member typed as a fixed set of values contributes one entry per value it would have accepted**, each naming that value in `targetType`. Sending `"status": "Nonsense"` to a product returns three entries at `path` `/status`, for `'Active'`, `'Inactive'` and `'Pending'` — so the list doubles as the vocabulary you missed. That is where to look when the message itself names nothing: a *free-string* member checked against a named vocabulary is a `bad request` whose `details` spells the values out, while a fixed-set member is refused here first and says it in the body instead.
    - **`path` is a location in the body.** `/member` addresses a member of the body's root object, `:index` addresses an element of an array body — of the chunk it was written in, when the body is longer than one chunk (200 elements unless `X-Transaction-Count` says otherwise) — and the two compose left to right:

      | Request | `failedCoercions[].path` |
      |---|---|
      | `PATCH /v1/products/{sku}` `{"status": "Nonsense"}` | `/status` |
      | `POST /v1/prices` `{"amount": "not-a-number"}` | `:0/amount` |
      | `POST /v1/prices` `[{…}, {"amount": "not-a-number"}]` | `:1/amount` |
      | `POST /v1/products` `[{…}, {"prices": [{"amount": "not-a-number"}]}]` | `:1/prices:0/amount` |

      Row two is the one to read carefully. A **lone object** sent to a collection is wrapped into a one-element list before anything is validated, so it reads `:0/amount` and not `/amount`. Only a `PATCH` or `PUT` against an already-addressed resource — row one — produces the bare `/member` form. A reader who takes "`:index` for an element of an array" literally will expect `/amount` for row two and go looking in the wrong place.

      **Coercion stops at the first failure, and that is deliberate.** `[bad, ok, bad]` reports `:0/status`; `[ok, bad, bad]` reports `:1/status`. Fix the one it names and re-send — the index that comes back next time is how you tell you made progress. The index starts over in each chunk, so on a body longer than one chunk it does not count from the top of the file; under `X-Transaction-Count: all` the whole body is one chunk. So the list enumerates every bad *member* of the first bad element, not every bad element.
    - **`inputType` names the kind of the value where `inputValue` only shows it.** It is the JSON type of what arrived — `string`, `number`, `boolean`, `null`, `array`, `object` — or, for a value the server produced itself that a JSON body could never have carried, `date-time` or `decimal`. `inputValue` is serialized, so a date and the ISO text of that same date look identical in it; `inputType` is what tells the two apart:

      ```json
      {"success":false,"path":"/gdprForgotten","targetType":"boolean","inputValue":"2026-09-05T19:02:54.186Z","inputType":"date-time","message":"The input value was not a valid boolean"}
      ```

      Related, and the reason a `date-time` shows up here at all: a server-produced date written into a `string` member is stored as its ISO 8601 text rather than refused. Only a date, and only into string members — a JSON body cannot carry a date, so nothing a client sends behaves differently.

**Treat an unrecognized `@type` as a plain error rather than as a parse failure.** New types can be added, so the forward-compatible default branch reports `error` — the one member every type is guaranteed to have — along with `details` when it is present. Two values will never turn up as an HTTP error body: `mid-stream error`, which appears only *inside* a committed `200` (see [Streaming → Error handling](../features/streaming.md#4-error-handling)); and `error` itself, which is the base every type above inherits from rather than something the API emits on its own.

### Format-Specific Behaviors

**JSON (`application/json`):**
- Empty collections return `[]` — never an empty body, so JSON is `200` and never `204`
- `~count` returns a number
- POST accepts arrays for bulk creation
- Add `;stream=true` to serialize and send array elements incrementally (see [Streaming](../features/streaming.md)). A mid-collection failure closes the array and becomes its last element

**NDJSON (`application/x-ndjson`):**
- One JSON object per line
- Empty collections yield empty output (no lines) — returned as `204` buffered, or `200` with an empty body when `;stream=true`
- Add `;stream=true` to build and send lines incrementally (see [Streaming](../features/streaming.md))
- Trailing newlines are accepted on import
- An error response is framed as one line too, so it parses as a record of the stream — check the status code before treating a parsed line as data ([Error response framing](#error-response-framing))

**CSV (`text/csv`):**
- Header row derived from first item's fields
- A value containing the delimiter, the quote character or a newline is quoted; an array member is always quoted, whatever it holds — see [CSV serializer parameters](#csv-serializer-parameters)
- `delimiter`, `arrayDelimiter` and `quoteChar` change the field separator, the separator *inside* an array field, and the quote character. A comma, a semicolon and whitespace are separators in the header itself, so a delimiter of one of them must be quoted — `;delimiter=";"` ([Gotcha 45](common-gotchas.md#45-three-csv-delimiters-must-be-quoted-in-an-accept-header))
- Empty collections yield empty output (no header) — `204` buffered, `200` with an empty body when `;stream=true`
- Add `;stream=true` to emit the header row, then the rows a read batch (200) at a time
- Single item yields header + 1 data row
- A failed request answers with a JSON error body, never CSV rows ([Error response framing](#error-response-framing))

**text/plain and text/html:**
- Require string output; non-string values cause error
- Use `~toString` to convert numeric results: `/products~count~toString`
- HTML wraps non-HTML string content in basic HTML structure

**SQL (`application/sql`) and SQL Server CSV (`application/vnd.ms-sqlserver.csv`):**
- Output-only formats (no input/deserialization support)
- `application/sql` requires a mapped type that produces SQL statements; on ordinary resources it answers `400`. `application/vnd.ms-sqlserver.csv` needs none: it prints any flat rows, and a list member as its JSON text — see [`features/sql-export.md`](../features/sql-export.md)
- `application/sql` supports a `batchSize` parameter for streaming batches (e.g., `Accept: application/sql; batchSize=100`); `application/vnd.ms-sqlserver.csv` does not declare one, and takes `delimiter` and `nullValue` instead — see [SQL export → Serializer parameters](../features/sql-export.md#22-serializer-parameters)
- Add `;stream=true` to send statements incrementally. A chunk is a whole `batchSize` group, so lower `batchSize` for an earlier first byte (see [Streaming](../features/streaming.md))
- SQL Server CSV escapes special characters for BULK INSERT compatibility
- A failed request answers with a JSON error body, never SQL statements or CSV rows ([Error response framing](#error-response-framing))

### Request Content Types

| Content-Type | Use Case |
|--------------|----------|
| `application/json` | Standard JSON body |
| `application/x-ndjson` | Bulk import (one object per line) |
| `text/csv` | Tabular import (header + rows) |

`text/csv` on the way in takes the same parameters as on the way out, from the same settings: `Content-Type: text/csv;delimiter=|` parses the body on pipes. See [CSV serializer parameters](#csv-serializer-parameters).

---

## Transaction and Buffering Semantics

### Default: Buffered (Transaction-Bounded)

Without `stream=true`, all items are read from the database within a single transaction and the complete body is assembled before any of it is written. This guarantees:

- **Snapshot consistency:** The entire result set reflects one point-in-time view of the data
- **Atomicity:** Either all items are returned, or none (on error)
- **No partial results:** An error returns a proper HTTP error status and no data, rather than a truncated array

### With `stream=true`

`;stream=true` makes the computation itself incremental: the items are serialized and sent a read batch (200 records) at a time, rather than the whole collection being built first. This applies to **every collection format** — `application/json`, `application/x-ndjson`, `text/csv`, `application/sql` and `application/vnd.ms-sqlserver.csv`.

| Format | First byte arrives |
|--------|--------------------|
| any collection format *without* `stream=true` | After the whole body is assembled |
| `application/x-ndjson; stream=true` | After the first read batch (200 records) — the lines are built a batch at a time |
| `application/json; stream=true` | After the first read batch (200 records) — the array elements are built a batch at a time |
| `text/csv; stream=true` | After the first read batch (200 records) — header row, then the rows a batch at a time |
| `application/sql; stream=true` | After the first read batch (200 `batchSize` groups), or at the end of the collection |
| `text/plain`, `text/html` | No collection path; `stream=true` does nothing |

**Key point:** the win is time-to-first-byte, and the reason it matters is connection liveness — a long-running query behind a proxy or client with a first-byte timeout stays alive because the first chunk ships early. It is *not* a way to parse a JSON array incrementally (a JSON array is only parseable once you hold all of it — use NDJSON for that), and it does *not* bound server memory.

**On a small collection that reads without a failure there is no observable difference.** For `application/sql` what is sent is a whole `batchSize` group (default 1000), so lower `batchSize` if you want bytes sooner. See [When the first bytes leave](../features/streaming.md#when-the-first-bytes-leave).

Streaming trades the guarantees above for that latency: items are read in batches across separate read transactions (so no single-point-in-time snapshot), and a failure on any record after the first answers `200` with the records before it (a request whose first record cannot be built answers an ordinary error status). It arrives as a `mid-stream error` object inside the body — appended as one more line on the line-delimited formats, or as the **last element of the array** on `application/json`.

**Two envelope differences** catch integrators switching an existing call to `stream=true`: an empty result is `200` with an empty body rather than `204` (JSON excepted — it serializes to `[]`), and a buffered `application/json` body ends with a newline the streamed one does not have (a buffered answer to a request with `orderby` and `limit` can end without it too: see [Streaming](../features/streaming.md#two-response-differences-when-you-switch-to-streamtrue)). For the line-oriented formats the two forms are byte-identical, so an exact-comparison client can diff raw bytes across the switch; only JSON needs the trailing newline accounted for.

> **Streaming in depth:** For transaction chunking, batch mutations, `X-Transaction-Count` header, and mid-stream error handling, see [`features/streaming.md`](../features/streaming.md).
