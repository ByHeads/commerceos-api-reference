# Retail Integration Template: ERP/Back-Office to Heads

**Scopes:** `products:write` (products), `supply-chains:write` (the company, stores), `pos:write` (POS terminals, payment terminals), `stock:write` (stock places, stock adjustments and their reasons), `geo:read` (the `parent` of a stock place), `prices:write` (prices), `discounts.system:write` (discount rules and reasons), `retail:write` (return reasons; it reads receipts), `advanced` (sync webhooks), `admin` (the root organization, the OAuth2 clients of the webhooks, and naming a client on a webhook); the tables are in [Credentials](../credentials.md#scope-names).

This guide provides a practical integration template for connecting an ERP or back-office system (such as BC) to Heads (CommerceOS) in a typical retail rollout.

---

## Executive Summary

A successful retail integration coordinates catalog, pricing, inventory, and receipts across systems. The business impact is direct: **stock accuracy, correct pricing at POS, and reliable financial reporting** depend on well-designed data flows.

In this model:
- **Heads** is the operational platform handling POS, inventory, and transactions
- **BC** (or your ERP) is the master data source for products, pricing, and configuration

This guide provides a project-style roadmap for integrators—not an endpoint list, but a pattern to follow.

---

## Data Flow Overview

Data flows in two directions:

```
┌─────────────────┐                        ┌─────────────────┐
│                 │  Master data, config   │                 │
│   BC / ERP      │ ─────────────────────► │   Heads         │
│   (Back-Office) │                        │   (CommerceOS)  │
│                 │ ◄───────────────────── │                 │
└─────────────────┘  Transactions, stock   └─────────────────┘
```

### BC → Heads (Master Data + Configuration)

Push products, stores, pricing, terminals, and stock from BC to Heads.

### Heads → BC (Transactional Outcomes)

Pull or push receipts, stock movements, and inventory changes back to BC.

**Heads → BC options:**
- **Pull model:** BC polls Heads at a regular cadence (simpler to start)
- **Push model:** Heads uses sync-webhooks to send data to BC (lower latency)

---

## Integration Phases

Follow these phases for a structured rollout:

| Phase | Focus | Key Activities |
|-------|-------|----------------|
| **1. Foundation** | Identifiers, stores, terminals, scopes | Establish namespace conventions, configure stores/terminals, obtain OAuth scopes |
| **2. Catalog & Pricing** | Products, price lists, discounts | Initial catalog load, pricing rules, discount configuration |
| **3. Inventory & Stock** | Stock places, stock adjustments | Map stock locations, run initial stock load |
| **4. Operations** | Receipts, stock movements | Configure receipt export, stock adjustment roundtrip |
| **5. Monitoring** | Retries, reconciliation, exceptions | Track sync status, handle failures, reconcile data |

---

## BC → Heads Flows

### Product Data

**Business purpose:** Products form the core catalog powering orders and POS. Without accurate product data, pricing, inventory, and sales cannot function.

**Direction:** BC → Heads

**Cadence:** Initial full load, then an upsert by external ID for each product that changes in BC.

**Example:**

```bash
# Batch upsert products (JSON array)
PUT /v1/products
[
  {
    "identifiers": {
      "com.northwind-retail.bc-id": "SKU-001",
      "com.northwind-retail.gtin": "0731234567891"
    },
    "name": "Wireless Headphones",
    "status": "Active",
    "gtin": ["0731234567891"]
  },
  {
    "identifiers": {
      "com.northwind-retail.bc-id": "SKU-002",
      "com.northwind-retail.gtin": "0731234567907"
    },
    "name": "Noise Cancelling Earbuds",
    "status": "Active",
    "gtin": ["0731234567907"]
  }
]
```

For larger catalogs, send the batch updates as NDJSON, one object per line:

```bash
# Batch upsert products (NDJSON)
PUT /v1/products
Content-Type: application/x-ndjson
{"identifiers":{"com.northwind-retail.bc-id":"SKU-003"},"name":"Canvas Tote","status":"Active"}
{"identifiers":{"com.northwind-retail.bc-id":"SKU-004"},"name":"Insulated Bottle","status":"Active"}
```

For incremental updates, upsert by external ID:

```bash
# Update a specific product by external ID
PUT /v1/products/com.northwind-retail.bc-id=SKU-001
{
  "name": "Wireless Headphones",
  "identifiers": { "com.northwind-retail.bc-id": "SKU-001" },
  "status": "Active"
}
```

All three answer `200` with the products.

A product needs a VAT class before it can be sold: a sale or a receipt of a product without a VAT rate is refused. Send `vatClass` with the product, or set it afterwards:

```bash
# Give a product the standard rate of the installed VAT reference pack
PATCH /v1/products/com.northwind-retail.bc-id=SKU-001
{
  "vatClass": { "identifiers": { "com.heads.cid": "vat-class-standard" } }
}
```

`vatClass` is not in a plain read of a product: ask for it with `~with(vatClass)`. See [Working with VAT](../working-with/vat.md).

---

### Stores

**Business purpose:** Stores define the operational scope for stock and sales. Each store needs correct address and contact data for receipts and logistics.

**Direction:** BC → Heads

**Cadence:** Initial setup, then on change.

**Example:**

```bash
# The company that owns the stores comes first, with the root organization as its parent
GET /v1/root-organization/identifiers/key
# "<root key>"

PUT /v1/companies/com.northwind-retail.org-id=ORG-001
{
  "identifiers": { "com.northwind-retail.org-id": "ORG-001" },
  "name": "Northwind Retail AB",
  "parent": { "identifiers": { "key": "<root key>" } }
}

# Upsert stores in bulk
PUT /v1/stores
[
  {
    "identifiers": { "com.northwind-retail.store-id": "STORE-001" },
    "name": "Downtown Flagship",
    "owner": { "identifiers": { "com.northwind-retail.org-id": "ORG-001" } },
    "addresses": {
      "main": {
        "line1": "Sveavagen 100",
        "postalCode": "11121",
        "cityName": "Stockholm",
        "countryCode": "SE"
      }
    }
  }
]
```

The two writes answer `200`. The company's answer has its `parent`, the root organization, which `GET /v1/root-organization` answers under `admin`. A company without `parent` is outside the organization: see [The Root Organization](../../guide/examples/organization.md#the-root-organization). A store is placed under its company with `owner`; `owner` and `addresses` are not in a plain read of a store, so read them with `~with(owner,addresses)`. The `countryCode` of the address is what gives the store's sales their VAT area.

---

### POS Terminals

**Business purpose:** Device provisioning and POS pairing. Terminals must exist before receipts can be generated.

**Direction:** BC → Heads

**Cadence:** Initial setup, then on hardware changes.

**Example:**

```bash
# Upsert POS terminals
PUT /v1/pos-terminals
[
  {
    "identifiers": { "posTerminalName": "Register 1" },
    "profile": { "identifiers": { "posProfileId": "default" } },
    "associatedNode": { "identifiers": { "com.northwind-retail.store-id": "STORE-001" } }
  }
]
```

`200`, the terminal with its `status` (`Active`), a `posPrefix` the server assigns (the prefix of the terminal's receipt IDs), its `profile` and its `associatedNode`.

> **Note:** A POS terminal has no `name` member: its name is `identifiers.posTerminalName`, and a `name` sent in the body is not stored. Create the POS profile before the terminal that names it. A `posProfileId` that no profile has does not refuse the write: it creates an empty profile with that ID. See [POS Examples → POS Profiles](../../guide/examples/pos.md#pos-profiles) and [POS Terminals](../../guide/examples/pos.md#pos-terminals).

---

### Payment Terminals

**Business purpose:** Payment device configuration (e.g., Adyen terminals). Required for card payment flows.

**Direction:** BC → Heads

**Cadence:** Initial setup, then on device changes.

**Example:**

```bash
# Upsert payment terminals
PUT /v1/payment-terminals
[
  {
    "identifiers": { "com.northwind-retail.terminal-id": "TERM-001" },
    "name": "Card Terminal 1"
  }
]
```

`200`. A plain read of a payment terminal is `identifiers`, `name` and `methods`.

If your integration supports direct terminal communication, include the optional fields:
`method` (payment method reference) and `directUrl` (terminal API endpoint, an absolute URL). `store` assigns the terminal to a store, and `connectedDevice` to the device that drives it.

> **Note:** A payment terminal is created with just `identifiers` and `name`. Payment terminals have no `associatedNode`: the store is `store`. An `associatedNode` sent in the body is answered `200` and not stored. See [POS Examples → Payment Terminals](../../guide/examples/pos.md#payment-terminals) and [Connect a Till's Hardware](../../guide/examples/till-hardware.md).

---

### Stock Places

**Business purpose:** Inventory locations for stock movements. Stock places define where stock lives.

**Direction:** BC → Heads

**Cadence:** Initial setup, then on location changes.

**Example:**

```bash
# Upsert stock places (warehouse + zone)
PUT /v1/stock-places
[
  {
    "identifiers": { "com.northwind-retail.stock-place-id": "WH-001" },
    "name": "Main Warehouse",
    "owner": { "identifiers": { "com.northwind-retail.org-id": "ORG-001" } }
  },
  {
    "identifiers": { "com.northwind-retail.stock-place-id": "WH-001-A" },
    "name": "Zone A",
    "parent": { "identifiers": { "com.northwind-retail.stock-place-id": "WH-001" } }
  }
]
```

`200`. The zone reads the `owner` of its parent (`~with(owner)`), so only the root place needs one.

Stock places are written under `stock:write`; under `geo:write` without it the `PUT` answers `404`. The references are kept only when the key reads what they name: without `geo:read` the zone is stored with `parent` `null`, and without `supply-chains:read` (or `supply-chains:write`) the root place is stored with `owner` `null`, both under a `200`. Read the places back with `~with(owner,parent)` after the first load.

---

### Stock Adjustments (Deliveries In)

**Business purpose:** Stock intake and reconciliation. Adjustments record goods received, counted, or transferred.

**Direction:** BC → Heads

**Cadence:** Per delivery or on a schedule.

**Example:**

```bash
# Create a stock adjustment (uses items with product, place, and reason)
POST /v1/stock-adjustments
{
  "identifiers": { "com.northwind-retail.adjustment-id": "ADJ-2024-001" },
  "timestamp": "2024-01-15T10:00:00Z",
  "items": [
    {
      "product": { "identifiers": { "com.northwind-retail.bc-id": "SKU-001" } },
      "place": { "identifiers": { "com.northwind-retail.stock-place-id": "WH-001" } },
      "reason": { "identifiers": { "com.northwind-retail.reason-id": "DELIVERY" } },
      "quantity": 50
    }
  ]
}
```

`201`, the adjustment with `"posted": true`, its `owner` (the company that owns the place), the `stock` it was booked on, and the line with `"direction": "Increase"` and `"quantity": "50"`.

> **Note:** `quantity` defaults to 1 if omitted. The `owner` is taken from the place if not specified.
>
> The place and the reason are loaded first ([Stock Places](#stock-places), [Stock Adjustment Reasons](#stock-adjustment-reasons)):
>
> | Body | Answer |
> |------|--------|
> | A `place` whose identifier names no stock place, and no `owner` | `400` `Could not determine owner for stock adjustment, please specify an owner manually or use a root place.` |
> | A line without `reason` | `400` `Missing or invalid member 'reason' of the input object. Expected object of type stock adjustment reason` |
> | No `timestamp` | `400` `Timestamp is required` |
> | A `reason` whose identifier names no reason | `201`, and a reason with that identifier and no name is created |
>
> See [Working with Stock → Stock Adjustments](../working-with/stock.md#stock-adjustments).

---

### Price Data

**Business purpose:** Ensures POS uses correct price rules. Prices have validity windows and currency scoping.

**Direction:** BC → Heads

**Cadence:** Initial load, then on price changes.

**Example:**

```bash
# Upsert prices in bulk (with `buyers`, `from` and `to` stated: a price stored without them applies to all buyers and has no start and no end)
PUT /v1/prices
[
  {
    "identifiers": { "com.northwind-retail.price-id": "PRICE-001" },
    "products": [{ "identifiers": { "com.northwind-retail.bc-id": "SKU-001" } }],
    "sellers": [{ "identifiers": { "com.northwind-retail.org-id": "ORG-001" } }],
    "buyers": [],
    "amount": "799.00",
    "currency": { "identifiers": { "currencyCode": "SEK" } },
    "from": "2024-01-01T00:00:00Z",
    "to": "2099-12-31T23:59:59Z"
  }
]
```

`200`. The answer also holds `"includesTax": false`: the amount is excluding VAT unless the price says otherwise.

> **Note:** Essential fields are `identifiers`, `sellers`, `buyers`, `amount`, `includesTax`, `currency`, `from`, `to`. An empty `buyers` array means "applies to all buyers". Use a far-future `to` date for prices without expiration. See [Working with Prices](../working-with/prices.md) for which price applies when several match.

---

### Discount Rules

**Business purpose:** Centralized discount behavior in POS. Rules define automatic discounts and promotions with item conditions and effects. The collection is `/v1/discount-rules`; `/v1/trade-rules` answers `404`.

**Direction:** BC → Heads

**Cadence:** Initial load, then on rule changes.

**Example:**

```bash
# Upsert discount rules
PUT /v1/discount-rules
[
  {
    "identifiers": { "com.northwind-retail.rule-id": "DISC-2024-SUMMER" },
    "name": "Summer Sale 20%",
    "currency": { "include": [{ "identifiers": { "currencyCode": "SEK" } }] },
    "reason": { "identifiers": { "com.northwind-retail.reason-id": "CAMPAIGN" } },
    "items": {
      "apparel": {
        "@type": "product condition",
        "include": [{ "identifiers": { "com.northwind-retail.bc-id": "SKU-001" } }],
        "atLeast": 1
      }
    },
    "effects": [{
      "@type": "percentage discount rule effect",
      "items": ["apparel"],
      "percentage": "20",
      "multiplicity": "PerUnit",
      "targeting": "All"
    }],
    "time": {
      "start": "2024-06-01T00:00:00Z",
      "end": "2024-08-31T23:59:59Z"
    }
  }
]
```

`200`, the rule with `"status": "Active"`, the phase it was placed in, and two lists to read: `errors` and `warnings`. Both are `[]` for the body above. Without `currency` the rule is stored and warns `No currency selected — without one, the rule applies to no transactions.`, and applies all the same, in every currency; without `reason` it warns `No reason selected — set one so the discount is attributed correctly in reports.` Load the [discount reasons](#discount-reasons) before the rules that name them.

> **Note:** A discount rule has `items` (product conditions), `effects` (discount rule effects), and `time` (validity window). `discountPercentage`, `validFrom`, and `validTo` are not members of a rule: a body that sends them is answered `200` and they are not stored.
>
> When rescheduling a campaign later, send `time.start` and `time.end` together — the window is merged with what is stored and then validated as a whole, so a single-bound patch that pushes `start` past the stored `end` is rejected with `400` `The end date, if specified, must be greater than the start date.` See [Resource Patterns → Validity Window (`time`)](../resource-patterns.md#validity-window-time) and [Discount Rules](../../guide/examples/discount-rules.md).

---

### Discount Reasons

**Business purpose:** Consistent discount classification for reporting and auditing.

**Direction:** BC → Heads

**Cadence:** Initial setup.

**Example:**

```bash
# Upsert discount reasons
PUT /v1/discount-reasons
[
  {
    "identifiers": { "com.northwind-retail.reason-id": "EMPLOYEE" },
    "name": "Employee Discount"
  },
  {
    "identifiers": { "com.northwind-retail.reason-id": "CAMPAIGN" },
    "name": "Campaign"
  }
]
```

`200`, each reason with `"active": true`.

---

### Return Reasons

**Business purpose:** Standard return codes for reporting and accounting.

**Direction:** BC → Heads

**Cadence:** Initial setup.

**Example:**

```bash
# Upsert return reasons
PUT /v1/return-reasons
[
  {
    "identifiers": { "com.northwind-retail.reason-id": "DEFECT" },
    "name": "Defective Item",
    "usedForReturns": true
  }
]
```

`200`, the reason in a list, with `"active": true`, `"usedForReturns": true` and `"usedForComplaints": false`. `usedForReturns` and `usedForComplaints` say which of the two the reason is for; a body that names neither stores both as `false`.

---

### Stock Adjustment Reasons

**Business purpose:** Enforce reason codes on stock adjustments for audit trails.

**Direction:** BC → Heads

**Cadence:** Initial setup.

**Example:**

```bash
# Upsert stock adjustment reasons
PUT /v1/stock-adjustment-reasons
[
  {
    "identifiers": { "com.northwind-retail.reason-id": "DAMAGED" },
    "name": "Damaged Goods",
    "direction": "Decrease"
  },
  {
    "identifiers": { "com.northwind-retail.reason-id": "DELIVERY" },
    "name": "Delivery",
    "direction": "Increase"
  }
]
```

`200`. `direction` (`Increase` or `Decrease`) is the default direction of an adjustment that uses the reason. Load the reasons before the first adjustment that names one: an adjustment line whose `reason` names no reason creates a nameless one.

---

## Heads → BC Flows

### Before the Webhooks

The two webhooks of this section read as the OAuth2 clients `bc-receipt-export` and `bc-stock-sync`, and no other step of this guide makes them. A webhook asks the token endpoint for nothing and holds no token: each run reads the client's record, and takes from it the `scopes`, the `node` and the user that holds the client. Create the clients on the integration's user, here `com.northwind-retail.user-id=U-1`, a user with an `agent`, made as in [Provisioning Users and Access → Step 2](../../guide/provisioning-users.md#step-2--the-user-account). Name a user that exists: a path that names no user makes one, with no person. The request takes the `admin` scope, and a scope that reads the company beside it, such as `supply-chains:read`, for the `node` to be stored: under `admin` alone the answer is `200` and the client has no `node` ([gotcha 180](../common-gotchas.md#180-an-oauth2-client-written-under-admin-alone-has-no-node)). Under a key without `admin` the answer is `404`.

`bc-receipt-export` holds `retail:read` to read the receipts and `customers:read` to reach the agents a receipt names as `seller` and `buyer`; under `org:read` in its place the receipts are sent without them. `bc-stock-sync` holds `stock:read` to read the stock adjustments, and three scopes for what an adjustment names: `customers:read` for its `owner`, `products:read` for the `product` of each item and `geo:read` for its `place`. Without one of them the adjustments are sent with that member left out.

```bash
POST /v1/users/com.northwind-retail.user-id=U-1/oauth2Clients
[
  {
    "identifiers": { "clientID": "bc-receipt-export" },
    "scopes": ["retail:read", "customers:read"],
    "node": { "identifiers": { "com.northwind-retail.org-id": "ORG-001" } }
  },
  {
    "identifiers": { "clientID": "bc-stock-sync" },
    "scopes": ["stock:read", "customers:read", "products:read", "geo:read"],
    "node": { "identifiers": { "com.northwind-retail.org-id": "ORG-001" } }
  }
]
```

`200`, with the two clients: the `scopes` are sorted, the `node` is the company, `grants` reads `[]` and `isConfidential` `false`. `GET /v1/users/com.northwind-retail.user-id=U-1/oauth2Clients` reads them back.

A webhook takes four things from its client:

- **`identifiers.clientID`**, the name the webhook's `oauth2Client` gives.
- **`scopes`**, which are all the webhook may read and write.
- **`node`**, the company or store the webhook acts within. Without it no run starts: the webhook stops with `when` `"never"` and the `error` `Webhook's oauth2Client has no node (tenant) set.`
- **The user that holds it.** A client that no user holds, because it was written at `/v1/oauth2-clients` or deleted under its user, stops the webhook the same way, with `Webhook's oauth2Client is not bound to a user. The OAuth2 client needs an owning user.`

`secret`, `grants` and `isConfidential` are for the token endpoint, and a webhook uses none of them, so these clients have none. A client that also asks for tokens of its own gets all three, with a secret that is kept: [OAuth2](../oauth2.md) says how such a client is made.

### Receipt Data

**Business purpose:** Financial reporting and accounting. Receipts are the source of truth for sales transactions.

**Direction:** Heads → BC

**Approach:** Pull or sync-webhook.

**Pull example:**

```bash
# Fetch recent receipts
GET /v1/receipts~orderBy(timestamp:desc)~take(100)
```

**Sync-webhook example:**

```json
{
  "identifiers": { "com.northwind-retail.sync-id": "receipt-export" },
  "name": "Receipt Export to BC",
  "description": "Push receipts to back-office for accounting",
  "when": "api/v1/now/+=0:5:0",
  "repeat": true,
  "in": {
    "url": "api/v1/receipts~orderBy(timestamp:desc)~take(50)"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://bc.example.com/webhooks/receipts",
      "auth": {
        "authorizationHeader": "Bearer REPLACE_WITH_TOKEN"
      }
    }
  },
  "oauth2Client": { "identifiers": { "clientID": "bc-receipt-export" } }
}
```

Send it with `PUT /v1/sync-webhooks/com.northwind-retail.sync-id=receipt-export`; it answers `200`. Each receipt is sent as one `POST` of its own. Three things in this body decide whether the webhook runs at all:

- **`oauth2Client`.** The webhook reads the API as this client, with the client's scopes: `retail:read` here, and `customers:read` if BC needs the receipt's `seller` and `buyer`, which are left out of the receipt without it. The client belongs to a user and has a `node`. The key that writes the webhook holds `admin` or `admin:read` beside `advanced`: under a key without either the write answers `200` and the webhook reads back with `oauth2Client` `null`, so read `oauth2Client` back after the write. Without a client the webhook is saved and paused, with `when` `"never"` and an `error` that starts `Cannot schedule`; a run started by hand ends with the `error` `Webhook has no oauth2Client. Set one (with a node and at least one scope) to enable execution.` `authorizedScopes` does not set this: a value sent in a write is not kept. See [Sync Webhooks → Authorized Scopes](../sync-webhooks.md#authorized-scopes).
- **`out.http`.** The target is written inside `http`. A target written flat (`"out": {"method": …, "url": …}`) is answered `200` and not stored: the webhook reads back `"out": {"@type": "webhook output"}`, runs, and sends nothing.
- **`in.url` starts with `api/v1/`**, without a leading slash.

Check a webhook after its first run with `GET /v1/sync-webhooks/com.northwind-retail.sync-id=receipt-export~just(error,lastSuccess,lastFailed)`. A webhook whose client does not reach the collection of `in.url` runs, reports success and sends nothing.

This selection sends the latest fifty receipts on every run. For a selection of what is new since the last run, see [Pulling Changes Without Losing Any → The same pull as a sync webhook](../../guide/pulling-changes.md#step-7--the-same-pull-as-a-sync-webhook).

---

### Stock Adjustments / Stocktaking

**Business purpose:** Inventory accuracy and reconciliation in BC. Stock movements from Heads must flow back to keep BC in sync.

**Direction:** Heads → BC

**Approach:** Pull or sync-webhook.

**Pull example:**

```bash
# Fetch recent stock adjustments
GET /v1/stock-adjustments~orderBy(timestamp:desc)~take(100)
```

**Sync-webhook example:**

```json
{
  "identifiers": { "com.northwind-retail.sync-id": "stock-sync" },
  "name": "Stock Adjustment Sync",
  "description": "Push stock adjustments to back-office",
  "when": "api/v1/now/+=0:10:0",
  "repeat": true,
  "in": {
    "url": "api/v1/stock-adjustments~orderBy(timestamp:desc)~take(50)"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://bc.example.com/webhooks/stock/adjustments",
      "auth": {
        "basic": { "username": "api", "password": "REPLACE_WITH_PASSWORD" }
      }
    }
  },
  "oauth2Client": { "identifiers": { "clientID": "bc-stock-sync" } }
}
```

The client holds `stock:read`, with `customers:read`, `products:read` and `geo:read` for the `owner`, `product` and `place` of each adjustment. The rules of the [receipt webhook](#receipt-data) apply.

---

## Directional Strategy: Push vs Pull

| Approach | Best For | Considerations |
|----------|----------|----------------|
| **Pull** | Nightly/hourly sync, simpler setup | BC drives timing; may miss urgent changes |
| **Push (Webhooks)** | High-volume stores, near-real-time | Lower latency; requires BC webhook endpoint |

**Recommendation:**
- Start with pull for initial implementation and testing
- Migrate to webhooks for receipts and frequent inventory changes
- Keep pull as a fallback for reconciliation and error recovery

---

## Identifiers and Mapping

**Use namespaced external IDs for all cross-system entities.** This is the most critical integration requirement.

### Namespace Convention

Use a reverse-domain prefix based on your real domain to avoid clashes:
- If your integrator domain is `northwind-retail.com`, use `com.northwind-retail.*`
- Example product ID key: `com.northwind-retail.bc-id`

Keep the same namespace across all entities (products, price lists, discount rules, stores) so references stay consistent.

### Common Identifier Strategies

- **BC-native ID:** `com.northwind-retail.bc-id` for internal ERP keys
- **GTIN/EAN as common ID:** `com.northwind-retail.gtin` when barcodes are the primary identifier
- **Dual identifiers:** store both BC IDs and GTIN/EAN so you can look up by either

### Cross-Entity Referencing

Use the same namespace keys everywhere you reference entities. For example, if product IDs are stored as
`com.northwind-retail.bc-id`, then price rules, discount rules, and stock adjustments should reference
products using that same key.

### Why It Matters

- **Lookups:** Access resources directly by external ID
- **Updates:** Upsert with PUT using the external ID path
- **Merges:** Tie records across systems unambiguously

### Example

```bash
# Create or update a product by external ID
PUT /v1/products/com.northwind-retail.bc-id=SKU-001
{
  "name": "Phone",
  "identifiers": {
    "com.northwind-retail.bc-id": "SKU-001",
    "com.northwind-retail.gtin": "0731234567891"
  }
}

# Look up the same product later
GET /v1/products/com.northwind-retail.bc-id=SKU-001
```

---

## Data Quality and Validation

### Required Fields

Be aware of required fields for key resources:
- **Prices:** `identifiers`, `amount`, `currency`, `sellers`, `buyers`, `from`, `to` (note: a price written without them is stored: currency defaults to USD, amount to 0, buyers to [], and without `from`/`to` the price has no start and no end)
- **Trade orders:** `items`, `sellers`, `supplier`, `customer`, `currency`. `identifiers` is optional: an order without one is reached by its key only
- **Stock adjustments:** `timestamp`, `items` (each item needs `product`, `place`, `reason`; `quantity` defaults to 1). `identifiers` is optional: an adjustment without one is reached by its key only
- **Products:** a `vatClass` before the first sale

### Common Pitfalls

| Issue | Impact | Prevention |
|-------|--------|------------|
| Missing identifiers | Cannot look up or update resources | Always include namespaced identifier |
| Invalid scope | On a collection a `404`, or a silent `200` that persists nothing | Check the key with `GET /v1/scopes`, and read back after a write ([gotcha 41](../common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)) |
| Missing `instanceType` | IMEI/instance tracking fails | Set `instanceType: "MobileDevice"` or `"MobilePlan"` on products |
| Missing required fields | 400 Bad Request | Check required fields for each resource type |
| A reference by an identifier that names nothing | The write answers `200` or `201` and creates an empty object with that identifier (a POS profile, an adjustment reason) | Load what is referenced first; see [Writes That Are Safe to Send Twice → What a write creates](../../guide/idempotent-writes.md#what-a-write-creates) |
| Filtering on `updatedAt` | `400` `Invalid where key 'updatedAt': field not found` | No type declares it; read changes by time with the `/after/<time>` routes |

### Query Layer: Canonical Normalization Order

Query parameters and operators **can be mixed**; the query parameters are put into a canonical order and run after the path operators:

`format → where → orderBy → fields → skip → take → simpleJust`

**All of these are equivalent:**
```bash
# Query params only
GET /v1/products?orderby=name&limit=10

# Operators only
GET /v1/products~orderBy(name)~take(10)

# Mixed (supported)
GET /v1/products~orderBy(name)?limit=10
```

> **Note:** The system normalizes query params into operators after any path operators, following the canonical order above.

---

## Operational Cadence and Failure Handling

### Data Load Strategy

1. **Initial load:** Full catalog, stores, stock places, prices, configuration
2. **Incremental:** BC → Heads, upsert each changed record by external ID. Heads → BC, read by time: `/v1/receipts/after/<time>` and `/v1/stock-adjustments/after/<time>`, walked as in [Pulling Changes Without Losing Any](../../guide/pulling-changes.md). There is no `updatedAt` to filter on, and `/v1/products` has no `after` route
3. **Reconciliation:** Periodic full comparison to catch drift

### Retry Strategy

- **Idempotent writes:** Use PUT with external ID for safe retries
- **Retry backoff:** Implement exponential backoff for transient failures
- **Dead letter:** Track failed records for manual review

### Monitoring

- Track last successful sync timestamp per data type
- Alert on sync gaps exceeding expected cadence
- Monitor webhook retry counts (`attempts` field)

---

## Project Checklist

Use this checklist to track integration progress:

### Phase 1: Foundation
- [ ] Obtain a key with the scopes of the scope line at the top: `products:write`, `supply-chains:write`, `pos:write`, `stock:write`, `geo:read`, `prices:write`, `discounts.system:write`, `retail:write`, `advanced` and `admin`
- [ ] Establish identifier namespace conventions (e.g., `com.northwind-retail.*`)
- [ ] Document identifier mapping for products, stores, people

### Phase 2: Catalog & Pricing
- [ ] Run initial catalog sync (products with categories)
- [ ] Load price lists with validity windows
- [ ] Configure discount rules and reasons

### Phase 3: Inventory
- [ ] Map BC locations to Heads stock places
- [ ] Run initial stock load
- [ ] Configure stock adjustment reasons

### Phase 4: Operations
- [ ] Validate sample store + terminal setup
- [ ] Test receipt generation and export
- [ ] Validate stock adjustment roundtrip

### Phase 5: Monitoring
- [ ] Set up sync status tracking
- [ ] Configure failure alerts
- [ ] Document reconciliation procedures

---

## Related Documentation

For more detail on specific topics:

- [Operators Catalog](../operators-catalog.md) — Full operator reference with signatures and examples
- [Mapped Types](../mapped-types.md) — Transform data during sync with mapped types
- [Sync Webhooks](../sync-webhooks.md) — Configure push-based data flows
- [Primitives Guide](../primitives.md) — URL path operations for strings, numbers, dates
- [Common Gotchas](../common-gotchas.md) — Avoid common integration mistakes
- [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md) — Upserts by identifier, and what a write creates
- [Pulling Changes Without Losing Any](../../guide/pulling-changes.md) — The pull and the webhook for the Heads → BC flows
- [Configuration as Files](../../guide/configuration-as-files.md) — A tenant's configuration kept in a repository and applied with requests that are safe to repeat
- [Provisioning Users](../../guide/provisioning-users.md) — Users, credentials and roles for store staff
- [Working with VAT](../working-with/vat.md), [Prices](../working-with/prices.md), [Stock](../working-with/stock.md) — The domains behind the catalog, pricing and inventory phases
- [POS Examples](../../guide/examples/pos.md) and [Connect a Till's Hardware](../../guide/examples/till-hardware.md) — Terminals, profiles, printers and payment terminals
- [Receipts](../receipts.md), [Sales Reports](../sales-reports.md), [Cash](../cash.md) — What the tills produce

---

## Adapting This Template

This guide uses "BC" as a placeholder for your back-office system. The patterns apply to any ERP or master data source:

- Replace `com.northwind-retail.*` with your organization's namespace
- Adjust cadence to match your business requirements
- Add or remove data types based on your integration scope

The key principles remain constant: **use namespaced identifiers, know the order the query parameters are applied in, and design for idempotent operations.**
