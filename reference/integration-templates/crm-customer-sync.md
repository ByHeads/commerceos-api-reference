# CRM Integration Guide: Customer Data Synchronization

This guide provides a comprehensive template for integrating CommerceOS with a Customer Relationship Management (CRM) system. It covers bidirectional customer data sync, identifier strategies, conflict resolution, GDPR compliance, and operational patterns for production deployments.

**Scopes:** `supply-chains:write` for people, companies, trade relationships and customer groups, `labels:write` for labels, `advanced` for mapped types and sync webhooks, `admin` for the OAuth2 clients of the webhooks and for naming a client on a webhook ([Before the Webhooks](#before-the-webhooks)), and for the GDPR export one scope of each of `orders.sales`, `orders.payments`, `logistics` and `retail`. The tables are in [Credentials → Scope names](../credentials.md#scope-names).

---

## Executive Summary

Customer data synchronization is the backbone of unified commerce. When your CRM and CommerceOS share accurate, up-to-date customer information, you unlock:

- **360-degree customer view** — Sales, support, and marketing teams see the same customer data
- **Personalized pricing** — Customer-specific pricing and discounts based on CRM segments
- **Accurate analytics** — Transaction data ties back to CRM customer records
- **Compliance confidence** — GDPR and consent handling flows through both systems

This guide provides a production-ready integration template with copy-paste payloads, sequence diagrams, and operational patterns.

---

## Table of Contents

1. [Business Value and ROI](#business-value-and-roi)
2. [Data Model Overview](#data-model-overview)
3. [Identifier Strategy](#identifier-strategy)
4. [Integration Architecture](#integration-architecture)
5. [Phase 1: Initial Customer Load](#phase-1-initial-customer-load)
6. [Phase 2: Bidirectional Sync](#phase-2-bidirectional-sync)
7. [Phase 3: Deduplication and Conflict Resolution](#phase-3-deduplication-and-conflict-resolution)
8. [Phase 4: GDPR and Consent Management](#phase-4-gdpr-and-consent-management)
9. [Webhook Configuration](#webhook-configuration)
10. [Pagination and Delta Sync](#pagination-and-delta-sync)
11. [Error Handling and Recovery](#error-handling-and-recovery)
12. [Production Checklist](#production-checklist)
13. [Copy-Paste Payload Reference](#copy-paste-payload-reference)

---

## Business Value and ROI

### Quantifiable Benefits

| Benefit | Impact | How CommerceOS Enables It |
|---------|--------|---------------------------|
| **Reduced data entry** | Less manual customer creation | PUT-based upserts from CRM master |
| **Faster checkout** | Less friction for a new customer | Agent finder locates existing records |
| **Accurate segmentation** | Customer groups drive dynamic pricing | Trade relationships + customer groups |
| **Compliance automation** | Automated GDPR erasure workflows | `gdprForgotten` flag propagation |
| **Single source of truth** | Eliminate "which system is correct?" debates | Clear identifier mapping |

### Integration Cost vs Value

The investment in proper CRM integration pays off through:

1. **Operational efficiency** — Staff don't manually re-key customer data
2. **Data quality** — Consistent customer records across systems
3. **Customer experience** — Staff see purchase history, preferences, and status
4. **Regulatory compliance** — Centralized consent and erasure handling

---

## Data Model Overview

### Agent Types in CommerceOS

CommerceOS uses an "agent" model where all parties (people, companies, stores) share common capabilities:

| Agent Type | Collection | Description | CRM Equivalent |
|------------|------------|-------------|----------------|
| `person` | `/v1/people` | Individual customers, contacts | Contact, Lead |
| `company` | `/v1/companies` | Business organizations | Account, Organization |
| `store` | `/v1/stores` | Retail locations | (Usually not in CRM) |

### Common Agent Members

All agents share these members relevant to CRM sync:

| Member | Type | Description |
|--------|------|-------------|
| `identifiers` | object | Namespaced external IDs (CRM ID goes here) |
| `name` | string | Display name |
| `addresses` | object | Named address slots (main, home, invoice, delivery, visiting) |
| `vatId` | string | VAT identification number |
| `contactMethods` | object | Email, phone, mobile |
| `emailAddresses`, `phoneNumbers`, `postalAddresses` | array | Every e-mail address, phone number (with its `role`) and postal address (with its `role`) of the agent. Each list is written whole. `contactMethods` and `addresses` read one value of each role from them, and a write to `contactMethods.email` replaces every e-mail address with the one: a CRM that keeps several per customer writes the lists. `~with(emailAddresses,phoneNumbers,postalAddresses)`. See [Every E-mail Address and Phone Number](../working-with/customers.md#every-e-mail-address-and-phone-number) |
| `labels` | array | Custom tags for segmentation |
| `customerGroups` | array | Customer groups **owned** by this agent (not membership) |
| `preferredCurrency` | reference | Default transaction currency |
| `functionalCurrency` | reference (read-only) | The currency the agent keeps its books in: its own `preferredCurrency`, else the nearest one up its organization; null when none is set. `~with(functionalCurrency)` |
| `nationality` | string | ISO 3166-1 alpha-2 country code. Plays no part in VAT placement; the address does |
| `languages` | array | Preferred languages |
| `addresses.*` | object | Every address member is optional; `{"countryCode": "SE"}` alone is a real address, found by `~where(addresses/main/countryCode=SE)`. An all-empty address reads as `null` |
| `attachments` | array | Files attached to the agent (contracts, certificates): `name`, `data`, `accessControl`, `contentUrl`, `expiresAt`, `verified`. Scopes `media:read` / `media:write`, beside the scope that reaches the agent |

### Person-Specific Fields

| Field | Type | Description |
|-------|------|-------------|
| `givenName` | string | First name |
| `familyName` | string | Last name |
| `fullName` | string | Computed from givenName + familyName |
| `personalNumber` | string | National ID (SSN, personnummer) |
| `gdprForgotten` | boolean | GDPR erasure flag |

### Company-Specific Fields

| Field | Type | Description |
|-------|------|-------------|
| `organizationNumber` | string | Business registration number |
| `parent` | reference | Parent company (subsidiaries) |
| `fiscalYearStart` | datetime | Fiscal year start date |

---

## Identifier Strategy

The identifier strategy is the **most critical decision** in your integration. Get this right and everything flows smoothly; get it wrong and you'll spend months debugging data mismatches.

### Recommended: Dual-Identifier Approach

Store both your CRM's internal ID and any business identifiers:

```json
{
  "identifiers": {
    "com.acme.crm-id": "CRM-CUST-00001234",
    "com.acme.email": "john.doe@example.com"
  }
}
```

### Namespace Convention

Use reverse-domain notation based on your actual domain:

| Your Domain | Namespace Prefix | Example Identifier |
|-------------|------------------|-------------------|
| `acme.com` | `com.acme.` | `com.acme.crm-id` |
| `retailcorp.se` | `se.retailcorp.` | `se.retailcorp.customer-id` |
| `example-retail.io` | `io.example-retail.` | `io.example-retail.crm-customer` |

> **Exactly three segments, and the count is worth checking before you commit.** `com.acme.crm-id` is recognised; `com.acme.crm.id` is not. Two shapes overshoot without looking wrong — nesting a namespace a level deeper (`com.acme.customers.id`), and reversing a country-code domain, where the domain alone uses all three (`acme.co.uk` → `uk.co.acme.` has no segment left for the identifier; use `uk.co-acme.crmId` or `com.acme.crmId`).
>
> A key outside the shape is **refused with `400 failed coercion`**; nothing is stored, so a retry creates no duplicate. The body names the key: `"failedCoercions": [{"path": "/identifiers/^com.acme.crm.id", "message": "The key 'com.acme.crm.id' is not a valid namespaced key", …}]` for a `PUT` at an identifier, with the path `:0/identifiers/^com.acme.crm.id` for a `POST` or a list body, and `/parent/identifiers/^com.acme.crm.id` for a key inside a reference such as `parent`. Treat that `400` as a configuration error, not a transient one. Full rules: [A Malformed Identifier Key Is Refused](../overview.md#a-malformed-identifier-key-is-refused).

### Identifier Key Naming

| CRM Entity | Recommended Key | Notes |
|------------|-----------------|-------|
| Customer ID | `com.acme.crm-id` | Primary CRM identifier |
| Email (canonical) | `com.acme.email` | For email-based dedup |
| External system ID | `com.acme.erp-id` | If syncing through multiple systems |
| Loyalty number | `com.acme.loyalty-id` | For loyalty program integration |

### Looking Up by Identifier

```bash
# Direct access by CRM ID
GET /v1/people/com.acme.crm-id=CRM-CUST-00001234

# Direct access by email
GET /v1/people/com.acme.email=john.doe@example.com

# Either identifier works — both point to the same record
```

### Why This Matters

1. **Upserts become trivial** — PUT by CRM ID creates or updates
2. **Dedup is deterministic** — Email identifier catches duplicates
3. **Cross-system tracing** — Follow a customer across CRM, CommerceOS, and ERP
4. **Migration flexibility** — Add new identifiers without breaking existing flows

---

## Integration Architecture

### Data Flow Patterns

```
┌─────────────────────────────────────────────────────────────────────┐
│                        CRM System                                    │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐ │
│  │ Contacts │  │ Accounts │  │ Segments │  │ Consent/Preferences  │ │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────┬───────────┘ │
└───────┼─────────────┼─────────────┼───────────────────┼─────────────┘
        │             │             │                   │
        ▼             ▼             ▼                   ▼
┌───────────────────────────────────────────────────────────────────────┐
│                    Integration Layer                                   │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────────────┐  │
│  │ Transform/Map  │  │ Dedup/Merge    │  │ Conflict Resolution    │  │
│  └───────┬────────┘  └───────┬────────┘  └──────────┬─────────────┘  │
└──────────┼───────────────────┼──────────────────────┼────────────────┘
           │                   │                      │
           ▼                   ▼                      ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      CommerceOS                                       │
│  ┌──────────┐  ┌──────────┐  ┌──────────────┐  ┌─────────────────┐  │
│  │  People  │  │Companies │  │ Trade        │  │ Customer        │  │
│  │          │  │          │  │ Relationships│  │ Groups/Labels   │  │
│  └──────────┘  └──────────┘  └──────────────┘  └─────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### Sync Direction Options

| Pattern | Description | Best For |
|---------|-------------|----------|
| **CRM → CommerceOS** | CRM is master; push to CommerceOS | Most integrations |
| **CommerceOS → CRM** | CommerceOS is master; push to CRM | POS-first retailers |
| **Bidirectional** | Both systems update; sync changes | Omnichannel operations |

### Recommended: CRM-Master with Transaction Feedback

```
CRM (Master)                    CommerceOS (Operational)
     │                                │
     │  ──── Customer Data ────────►  │
     │                                │
     │  ◄─── Transaction Events ────  │
     │       (receipts, orders)       │
```

---

## Phase 1: Initial Customer Load

### Sequence: Full Customer Export

```
CRM                              Integration                        CommerceOS
 │                                    │                                  │
 │  1. Export customers (paginated)   │                                  │
 │ ─────────────────────────────────► │                                  │
 │                                    │                                  │
 │                                    │  2. Transform to CommerceOS      │
 │                                    │     schema                       │
 │                                    │                                  │
 │                                    │  3. PUT /v1/people/{id}          │
 │                                    │ ─────────────────────────────────►
 │                                    │                                  │
 │                                    │  4. Record sync status           │
 │                                    │ ◄─────────────────────────────────
 │                                    │                                  │
 │  5. Mark as synced in CRM          │                                  │
 │ ◄───────────────────────────────── │                                  │
```

### Step 1: Create/Update People (Individuals)

```bash
# Upsert a person by CRM ID
PUT /v1/people/com.acme.crm-id=CRM-CUST-00001234
Content-Type: application/json

{
  "identifiers": {
    "com.acme.crm-id": "CRM-CUST-00001234",
    "com.acme.email": "john.doe@example.com"
  },
  "fullName": "John Doe",
  "givenName": "John",
  "familyName": "Doe",
  "personalNumber": "19850615-1234",
  "nationality": "SE",
  "languages": ["sv", "en"],
  "addresses": {
    "main": {
      "line1": "Kungsgatan 1",
      "line2": "Apt 4B",
      "postalCode": "11143",
      "cityName": "Stockholm",
      "countryCode": "SE"
    },
    "delivery": {
      "line1": "Drottninggatan 50",
      "postalCode": "11121",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "john.doe@example.com",
    "mobilePhone": "+46701234567",
    "landlinePhone": "+4687654321"
  }
}
```

The answer is `200` with the person, on the first write and on every repeat. `languages` reads back sorted (`["en", "sv"]`). A `PUT` at the identifier writes the members it names and keeps the others, so a later `PUT` that leaves out `addresses.delivery` or `nationality` does not clear them. See [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md).

### Step 2: Create/Update Companies (B2B Accounts)

```bash
# Upsert a company by CRM ID
PUT /v1/companies/com.acme.crm-id=CRM-ACCT-00005678
Content-Type: application/json

{
  "identifiers": {
    "com.acme.crm-id": "CRM-ACCT-00005678",
    "com.acme.org-number": "5561234567"
  },
  "name": "Acme Retail AB",
  "organizationNumber": "556123-4567",
  "vatId": "SE556123456701",
  "nationality": "SE",
  "languages": ["sv", "en"],
  "fiscalYearStart": "2024-01-01T00:00:00Z",
  "addresses": {
    "main": {
      "line1": "Industrivägen 10",
      "postalCode": "12345",
      "cityName": "Göteborg",
      "countryCode": "SE"
    },
    "invoice": {
      "line1": "Box 100, Ekonomiavdelningen",
      "postalCode": "12346",
      "cityName": "Göteborg",
      "countryCode": "SE"
    },
    "delivery": {
      "line1": "Lagervägen 5, Dock 3",
      "postalCode": "12347",
      "cityName": "Göteborg",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "info@acmeretail.example",
    "landlinePhone": "+46317001000"
  }
}
```

### Step 3: Create Company Subsidiaries (Parent-Child)

```bash
# Create parent company first
PUT /v1/companies/com.acme.crm-id=CRM-ACCT-PARENT
{
  "identifiers": {"com.acme.crm-id": "CRM-ACCT-PARENT"},
  "name": "Acme Corporation",
  "organizationNumber": "556000-0001"
}

# Create subsidiary with parent reference
PUT /v1/companies/com.acme.crm-id=CRM-ACCT-CHILD
{
  "identifiers": {"com.acme.crm-id": "CRM-ACCT-CHILD"},
  "name": "Acme Sweden AB",
  "organizationNumber": "556000-0002",
  "parent": {
    "identifiers": {"com.acme.crm-id": "CRM-ACCT-PARENT"}
  }
}
```

### Step 4: Establish Trade Relationships

Trade relationships define business connections between your company and customers. The examples assume that your own company exists and carries the identifier `com.acme.company-id=OUR-COMPANY`:

```bash
# Create trade relationship for B2B customer
POST /v1/trade-relationships
Content-Type: application/json

{
  "identifiers": {"com.acme.rel-id": "REL-ACCT-00005678"},
  "supplierAgent": {
    "identifiers": {"com.acme.company-id": "OUR-COMPANY"}
  },
  "customerAgent": {
    "identifiers": {"com.acme.crm-id": "CRM-ACCT-00005678"}
  },
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}},
  "creditAllowed": true,
  "customerId": "CUST-5678"
}
```

The answer is `201` with the relationship; `intervalStart` reads the time of creation. The same `POST` a second time, with the same identifier, answers `409` `This resource, or a resource with these identifiers, already exists.`: treat that `409` as "already loaded", and change an existing relationship with `PATCH /v1/trade-relationships/com.acme.rel-id=REL-ACCT-00005678`. A `POST` for the same pair under another identifier is not refused: it answers `201` with the relationship that is there, puts its statuses and delivery policies back to those of a new one, moves `intervalStart` to now and gives it the identifier of the body. Look the pair up before a `POST` ([One Relationship for a Supplier and a Customer](../working-with/customers.md#one-relationship-for-a-supplier-and-a-customer)). The `409` is the answer of a `POST` of one object; a list is create-or-update ([one object or a list](../overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates)).

> **A reference to an identifier that nothing holds creates the object.** If no agent carries `com.acme.company-id=OUR-COMPANY`, the `POST` still answers `201`, and the supplier of the relationship is a new agent with that identifier and no name, which reads `"@type": "agent"`: it is no company, and `/v1/companies` does not list it. Load your own company and the customers before the relationships, and read `supplierAgent` in the answer: it shows the `name` of the company you meant. See [What a write creates](../../guide/idempotent-writes.md#what-a-write-creates).

> **Name the agent that actually owns the relationship.** `POST /v1/trade-relationships` uses exactly the two agents in the payload — it does not resolve either of them to a parent. In a chain or franchise setup where individual stores trade on the parent company's account, `supplierAgent` must be that parent; a relationship created against a store is not the one a trade order will find, and you end up maintaining a record nobody trades on. See [Resource Patterns → Relationships created implicitly by a trade order](../resource-patterns.md#relationships-created-implicitly-by-a-trade-order).

### Step 5: Assign Customer Groups

Customer groups enable group-based pricing and segmentation. Groups are assigned via trade relationships (the supplier-customer link), not directly on agents:

```bash
# First, ensure customer group exists
PUT /v1/customer-groups/com.acme.group-id=VIP-CUSTOMERS
{
  "identifiers": {"com.acme.group-id": "VIP-CUSTOMERS"},
  "name": "VIP Customers",
  "owner": {"identifiers": {"com.acme.company-id": "OUR-COMPANY"}}
}

# Assign group via trade relationship
# The trade relationship's "groups" member links customers to groups
PATCH /v1/trade-relationships/com.acme.rel-id=REL-ACCT-00005678
{
  "groups": [
    {"identifiers": {"com.acme.group-id": "VIP-CUSTOMERS"}}
  ]
}

# Or add a group when creating the trade relationship
POST /v1/trade-relationships
{
  "identifiers": {"com.acme.rel-id": "REL-CUST-00001234"},
  "supplierAgent": {"identifiers": {"com.acme.company-id": "OUR-COMPANY"}},
  "customerAgent": {"identifiers": {"com.acme.crm-id": "CRM-CUST-00001234"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}},
  "groups": [
    {"identifiers": {"com.acme.group-id": "VIP-CUSTOMERS"}}
  ]
}
```

The `PUT` and the `PATCH` answer `200`, the `POST` `201`, each with `groups` holding the group and its `name`. A `PATCH` of a relationship that does not exist answers `404`. Create the group before a relationship names it: a group identifier that nothing holds creates a customer group with that identifier, no name and no owner.

> **Note**: The `/people/{id}/customerGroups` and `/companies/{id}/customerGroups` endpoints manage group *ownership*, not group *membership*. To add a customer to a group for pricing purposes, use the trade relationship's `groups` member as shown above.

A customer group is itself an agent (`"@type": "customer group"`, listed by `/v1/agents` beside people and companies), so a CRM that mirrors the agent list should expect the type and not treat it as a customer. See [Working with Customers → Customer Groups](../working-with/customers.md#customer-groups).

### Step 6: Apply Labels (Custom Tags)

Labels provide flexible tagging for segmentation:

```bash
# Create label
PUT /v1/labels/com.acme.label-id=high-value
{
  "identifiers": {"com.acme.label-id": "high-value"},
  "title": "High Value Customer",
  "color": "#FFD700"
}

# Assign label to customer
POST /v1/people/com.acme.crm-id=CRM-CUST-00001234/labels
{
  "identifiers": {"com.acme.label-id": "high-value"}
}
```

The `PUT` answers `200` and the `POST` `201`. The same `POST` again answers `409` `This resource, or a resource with these identifiers, already exists.`: the customer already carries the label.

### Bulk Loading Pattern

For large customer bases, send the people as NDJSON, one object per line. The answer is `200` with the list of people written, and the same body sent again answers the same:

```bash
PUT /v1/people
Content-Type: application/x-ndjson

{"identifiers":{"com.acme.crm-id":"CRM-CUST-001"},"fullName":"John Doe","givenName":"John","familyName":"Doe","contactMethods":{"email":"john@example.com"}}
{"identifiers":{"com.acme.crm-id":"CRM-CUST-002"},"fullName":"Jane Smith","givenName":"Jane","familyName":"Smith","contactMethods":{"email":"jane@example.com"}}
{"identifiers":{"com.acme.crm-id":"CRM-CUST-003"},"fullName":"Bob Wilson","givenName":"Bob","familyName":"Wilson","contactMethods":{"email":"bob@example.com"}}
```

---

## Phase 2: Bidirectional Sync

### CRM → CommerceOS: Customer Updates

When a customer record changes in your CRM, push the update:

```bash
# Customer updated in CRM → PUT to CommerceOS
PUT /v1/people/com.acme.crm-id=CRM-CUST-00001234
{
  "identifiers": {
    "com.acme.crm-id": "CRM-CUST-00001234",
    "com.acme.email": "john.doe@example.com"
  },
  "fullName": "John Doe-Smith",
  "givenName": "John",
  "familyName": "Doe-Smith",
  "addresses": {
    "main": {
      "line1": "New Address 123",
      "postalCode": "11144",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "john.doe@example.com",
    "mobilePhone": "+46709876543"
  }
}
```

### Before the Webhooks

Each sync webhook of this guide names an `oauth2Client`, and reads and writes with the scopes of that client. A webhook asks the token endpoint for nothing and holds no token: each run reads the client's record, and takes from it the `scopes`, the `node` and the user that holds the client. Create the four clients before the first webhook, on the integration's user, a user with an `agent` ([Provisioning Users and Access](../../guide/provisioning-users.md) makes one; here it carries the identifier `com.acme.user-id=CRM-SYNC`). The request takes the `admin` scope, and a scope that reads the company beside it, such as `supply-chains:read`, for the `node` to be stored: under `admin` alone the answer is `200` and the client has no `node` ([gotcha 180](../common-gotchas.md#180-an-oauth2-client-written-under-admin-alone-has-no-node)). Under a key without `admin` the answer is `404`.

```bash
POST /v1/users/com.acme.user-id=CRM-SYNC/oauth2Clients
Content-Type: application/json

[
  {
    "identifiers": {"clientID": "crm-receipt-feed"},
    "scopes": ["retail:read", "customers:read"],
    "node": {"identifiers": {"com.acme.company-id": "OUR-COMPANY"}}
  },
  {
    "identifiers": {"clientID": "crm-gdpr-sync"},
    "scopes": ["supply-chains:write"],
    "node": {"identifiers": {"com.acme.company-id": "OUR-COMPANY"}}
  },
  {
    "identifiers": {"clientID": "crm-customer-export"},
    "scopes": ["supply-chains:write"],
    "node": {"identifiers": {"com.acme.company-id": "OUR-COMPANY"}}
  },
  {
    "identifiers": {"clientID": "crm-new-pos-customers"},
    "scopes": ["supply-chains:write"],
    "node": {"identifiers": {"com.acme.company-id": "OUR-COMPANY"}}
  }
]
```

`OUR-COMPANY` is the company of [Step 4](#step-4-establish-trade-relationships); name your own company, which must exist before the request: a `node` whose identifier no company carries binds the client to a new agent and to no company ([What a write creates](../../guide/idempotent-writes.md#what-a-write-creates)). The answer is `200` with the four clients, each with its `scopes` list sorted, its `node` the company, `grants` `[]` and `isConfidential` `false`. `GET /v1/users/com.acme.user-id=CRM-SYNC/oauth2Clients` reads them back.

A webhook takes four things from its client:

- **`identifiers.clientID`**, the name the webhook's `oauth2Client` gives.
- **`scopes`**, which are all the webhook may read and write: the table below.
- **`node`**, the company or store the webhook acts within. Without it no run starts: the webhook stops with `when` `"never"` and the `error` `Webhook's oauth2Client has no node (tenant) set.`
- **The user that holds it.** A client that no user holds, because it was written at `/v1/oauth2-clients` or deleted under its user, stops the webhook the same way, with `Webhook's oauth2Client is not bound to a user. The OAuth2 client needs an owning user.`

`secret`, `grants` and `isConfidential` are for the token endpoint, and a webhook uses none of them, so these clients have none. A client that also asks for tokens of its own gets all three, with a secret that is kept: [OAuth2](../oauth2.md) says how such a client is made.

| Client | Scopes | What each scope is for |
|--------|--------|------------------------|
| `crm-receipt-feed` | `retail:read`, `customers:read` | `retail:read` reads the receipts. `customers:read` reads the `buyer` of each receipt, an agent read as a reference; without it the receipts are sent without `seller` and `buyer` |
| `crm-gdpr-sync` | `supply-chains:write` | Lists the people: `/v1/people` lists under `supply-chains:write` only |
| `crm-customer-export` | `supply-chains:write` | Lists the people and writes the `then.set` marker on each |
| `crm-new-pos-customers` | `supply-chains:write` | Lists the people |

A webhook keeps the client it names only when the key that writes it holds `admin` or `admin:read` beside `advanced`. Under a key with `advanced` alone the write answers `200` and the webhook reads back with `oauth2Client` `null`. Read `oauth2Client` back after the write.

None of these selections uses `{api/v1/context/webhook/lastStart}`. A webhook that does needs a client that also holds `me`, `admin:read`, `admin`, or the scope of a config panel or of a key-value store: see [Sync Webhooks → Authorized Scopes](../sync-webhooks.md#authorized-scopes). The scope tables are in [Credentials → Scope names](../credentials.md#scope-names).

### CommerceOS → CRM: Transaction Events

Configure sync webhooks to push transaction data back to CRM:

```bash
# Create sync webhook for customer timeline events
PUT /v1/sync-webhooks/com.acme.sync-id=customer-transactions
{
  "identifiers": {"com.acme.sync-id": "customer-transactions"},
  "name": "Customer Transaction Sync",
  "description": "Push receipt data to CRM for customer timeline",
  "when": "api/v1/now/+=0:5:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/receipts~orderBy(timestamp:desc)~take(100)~with(buyer)"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-crm.example.com/api/receipts",
      "auth": {
        "clientCredentials": {
          "tokenUrl": "https://your-crm.example.com/oauth/token",
          "client_id": "YOUR_CLIENT_ID",
          "client_secret": "YOUR_CLIENT_SECRET",
          "scope": "receipts.write"
        }
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "crm-receipt-feed"}},
  "verboseLogging": false
}
```

Each receipt is sent as its own `POST`, with its `buyer` in the body. Two things decide whether the webhook sends anything; see [Sync Webhooks](../sync-webhooks.md):

- **`out` is written as `{"http": {…}}`.** A request written flat, `"out": {"method": …, "url": …}`, is answered `200` and not stored: the webhook reads back `"out": {"@type": "webhook output"}` and has no target.
- **The webhook needs an `oauth2Client`**, whose scopes are what it may read and write: `retail:read` and `customers:read` for this selection. Without one the webhook is saved and paused, with `when` `"never"` and an `error` that starts `Cannot schedule`. [Before the Webhooks](#before-the-webhooks) creates the client.

This selection carries no marker, so every run sends the latest 100 receipts again. Keep the receiver idempotent on `identifiers.receiptID`, or select by time as [Pulling Changes Without Losing Any](../../guide/pulling-changes.md) does.

### Sync Frequency Recommendations

| Data Type | Direction | Recommended Frequency | Rationale |
|-----------|-----------|----------------------|-----------|
| Customer master | CRM → CommerceOS | Real-time or hourly | Critical for checkout |
| Contact methods | CRM → CommerceOS | Real-time | Affects communications |
| Trade relationships | CRM → CommerceOS | Daily | Changes infrequently |
| Receipts/transactions | CommerceOS → CRM | Every 5-15 minutes | Near-real-time analytics |
| Customer groups | CRM → CommerceOS | Hourly | Affects pricing |

---

## Phase 3: Deduplication and Conflict Resolution

### Finding Potential Duplicates

Use the agent finder to locate customers before creating:

```bash
# Find by email
POST /v1/agents/@find
{
  "email": "john.doe@example.com"
}

# Find by phone
POST /v1/agents/@find
{
  "phone": "+46701234567"
}

# Find by national ID
POST /v1/agents/@find
{
  "nationalId": "19850615-1234"
}

# Narrow an email match by a name
POST /v1/agents/@find
{
  "email": "john.doe@example.com",
  "givenName": "John"
}
```

The answer is `200` with an object: `modifiedTag` and `results`, the list of agents found, which is empty when there is no match. `POST /v1/agents/@find/results` answers the list alone. `name`, `givenName` and `familyName` only narrow what `email`, `phone` or `nationalId` found: `{"name": "John Doe"}` alone answers no results. To look for a duplicate by name alone, send the name in `search`: `{"search": "Doe"}` answers the agents whose name matches the text. A name is no proof of a duplicate: use it to list candidates for a person to review. See [Resource Patterns → Finders](../resource-patterns.md#finders).

### Dedup Decision Flow

```
                    ┌─────────────────────────┐
                    │  New Customer from CRM  │
                    └───────────┬─────────────┘
                                │
                                ▼
                    ┌─────────────────────────┐
                    │  Search by email/phone  │
                    │  POST /agents/@find     │
                    └───────────┬─────────────┘
                                │
                    ┌───────────┴───────────┐
                    │                       │
                    ▼                       ▼
            ┌───────────┐           ┌───────────┐
            │ No Match  │           │  Match    │
            └─────┬─────┘           └─────┬─────┘
                  │                       │
                  ▼                       ▼
        ┌─────────────────┐     ┌─────────────────────┐
        │ Create new      │     │ Merge: Add CRM ID   │
        │ PUT /people/... │     │ to existing record  │
        └─────────────────┘     └─────────────────────┘
```

### Merge Strategy: Add Identifier to Existing

When a duplicate is found, add the CRM identifier to the existing record:

```bash
# Existing record found with key abc123...
# Add CRM identifier to existing record
PATCH /v1/people/abc123def456789012345678901234ab
{
  "identifiers": {
    "com.acme.crm-id": "CRM-CUST-00001234"
  }
}
```

The answer is `200` with the person, the identifiers it had and `com.acme.crm-id` beside them.

### Conflict Resolution Matrix

| Field | CRM Value | CommerceOS Value | Resolution |
|-------|-----------|------------------|------------|
| `givenName` | "John" | "Johnny" | CRM wins (master) |
| `email` | "new@example.com" | "old@example.com" | CRM wins |
| `addresses.main` | (updated) | (original) | CRM wins |
| `timeline` | N/A | (receipts) | CommerceOS only |
| `trade-relationship.groups` | (from CRM segments) | (local assigns) | Merge both |

### Recommended Conflict Resolution Code

```javascript
// Pseudocode for conflict resolution
function resolveConflict(crmRecord, commerceOsRecord) {
  const merged = {
    // CRM-mastered fields
    givenName: crmRecord.givenName,
    familyName: crmRecord.familyName,
    addresses: crmRecord.addresses,
    contactMethods: crmRecord.contactMethods,

    // Preserve CommerceOS identifiers
    identifiers: {
      ...commerceOsRecord.identifiers,
      ...crmRecord.identifiers
    }
  };

  return merged;
}
```

> **Note**: Customer group membership for pricing is set via trade relationships (`trade-relationship.groups`), not directly on agents. The `agent.customerGroups` field manages groups *owned* by the agent. To merge CRM segment membership, update the relevant trade relationships separately.

---

## Phase 4: GDPR and Consent Management

### GDPR Access Request: the Export

When a customer asks what is held about them, one request answers it. Write `true` to the person's `gdprExportData`:

```bash
PATCH /v1/people/com.acme.crm-id=CRM-CUST-00001234/gdprExportData
true
```

The answer is `200` with one object: `name`, `nationalIds`, `nationalities`, `emailAddresses`, `phoneNumbers`, `postalAddresses`, `relationships` (each with its `supplier`, `consents`, `from` and `to`), `orders`, `payments`, `shipments` and `receipts`. Parties are names, not references. Nothing is stored.

- The key needs the scope that reaches the person and one scope of each of four families: `orders.sales:read`, `orders.payments:read`, `logistics:read` and `retail:read` (or the write scope of the family). Without one of them the answer is `403`, and `authorizedScopes` names the families the key lacks.
- A `GET` of the member, and `~just(gdprExportData)`, read `null`: the export is answered to the write only.
- A person erased with `gdprForgotten` answers `409` `A forgotten person has no data to export.` Run the export before the erasure when a request asks for both.

See [GDPR Considerations](../working-with/customers.md#gdpr-considerations) for the whole answer and the refusals, and [Answering a GDPR Access Request](../../guide/gdpr-access-request.md) for the request from finding the customer to the export.

### GDPR Erasure Flow

When a customer exercises their "right to be forgotten":

```
CRM                              Integration                     CommerceOS
 │                                    │                              │
 │  1. GDPR erasure request           │                              │
 │ ─────────────────────────────────► │                              │
 │                                    │                              │
 │                                    │  2. PATCH gdprForgotten=true │
 │                                    │ ──────────────────────────────►
 │                                    │                              │
 │                                    │  3. Confirm erasure          │
 │                                    │ ◄──────────────────────────────
 │                                    │                              │
 │  4. Mark erased in CRM             │                              │
 │ ◄───────────────────────────────── │                              │
```

### Mark Person as Forgotten

The erasure cannot be undone. The answer is `200` with the person, `fullName` `"GDPR Forgotten"` and `gdprForgotten` `true`.

```bash
PATCH /v1/people/com.acme.crm-id=CRM-CUST-00001234
{
  "gdprForgotten": true
}
```

**Effects of `gdprForgotten: true`:**
- The names are replaced (`givenName "GDPR"`, `familyName "Forgotten"`), and the national ID, nationality, email addresses, phone numbers, postal addresses and user login are cleared
- It cannot be undone: `{"gdprForgotten": false}` answers `200` and the flag stays `true`
- It is refused silently while the person takes part in a trade order that is not only `New` or only `Unreserved` — read the flag back, a `200` alone is not confirmation
- `DELETE /v1/people/{id}` is a `200` with `deletedCount: 0`; erasure is the only removal a person has — see [GDPR Considerations](../working-with/customers.md#gdpr-considerations)
- Every identifier is kept, so the person is still found by `com.acme.crm-id` and a later load does not recreate them. An identifier that holds personal data is kept too: `com.acme.email` still reads `john.doe@example.com` after the erasure. Clear it in the same sync, `PATCH /v1/people/com.acme.crm-id=CRM-CUST-00001234` with `{"identifiers": {"com.acme.email": null}}` (`200`)
- The person's trade relationships, labels and `languages` are kept

### Consent Fields via Trade Relationship

Track marketing consent through trade relationships:

```bash
PATCH /v1/trade-relationships/com.acme.rel-id=REL-CUST-00001234
{
  "acceptedPromotionalMaterial": true,
  "acceptedMembershipTerms": true
}
```

### Checking Customer Consent

```bash
# Get trade relationship with consent fields
GET /v1/trade-relationships/com.acme.rel-id=REL-CUST-00001234~with(acceptedPromotionalMaterial,acceptedMembershipTerms)
```

### GDPR Sync Pattern

```bash
# Sync webhook to propagate GDPR status to CRM
PUT /v1/sync-webhooks/com.acme.sync-id=gdpr-sync
{
  "identifiers": {"com.acme.sync-id": "gdpr-sync"},
  "name": "GDPR Status Sync",
  "description": "Push GDPR forgotten status to CRM",
  "when": "api/v1/now/+=0:1:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/people~where(gdprForgotten=true)~take(50)"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-crm.example.com/api/gdpr/forgotten",
      "auth": {
        "authorizationHeader": "Bearer YOUR_TOKEN"
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "crm-gdpr-sync"}},
  "verboseLogging": false
}
```

Each forgotten person is sent as its own `POST`: `identifiers`, `fullName` `"GDPR Forgotten"`, `givenName` and `familyName`. The selection carries no marker, so every run sends the same people again; the receiver matches on `identifiers` and treats a repeat as done. `out` is written as `{"http": {…}}` and the webhook runs as its `oauth2Client`, as in [CommerceOS → CRM: Transaction Events](#commerceos--crm-transaction-events).

---

## Webhook Configuration

A webhook that reshapes what it sends takes two steps: first create a mapped type, then create the webhook that names it in `map`. A webhook without `map` sends each object as the selection reads it, as the two above do.

### Step 1: Create Mapped Type for Customer Export

```bash
PUT /v1/mapped-types/com.acme.mapped-type=crm-customer-export
{
  "identifiers": {
    "mappedTypeName": "com.acme.crm-customer-export",
    "com.acme.mapped-type": "crm-customer-export"
  },
  "active": true,
  "body": {
    "crmId": "identifiers/com.acme.crm-id",
    "firstName": "givenName",
    "lastName": "familyName",
    "email": "contactMethods/email",
    "phone": "contactMethods/mobilePhone",
    "address": {
      "street": "addresses/main/line1",
      "city": "addresses/main/cityName",
      "postalCode": "addresses/main/postalCode",
      "country": "addresses/main/countryCode"
    }
  }
}
```

> **Note**: Mapped types use `identifiers.mappedTypeName` for naming—there is no top-level `name` field. The answer is `200` and shows `identifiers.key` (the database key) and `mappedTypeName`; your own identifier is stored and shows in a later `GET`. A webhook may name the mapped type by either.

### Step 2: Create Webhook Referencing the Mapped Type

To reference the mapped type by its database key, retrieve it first:

```bash
# Get the mapped type to obtain its database key
GET /v1/mapped-types/com.acme.mapped-type=crm-customer-export

# Response includes identifiers.key (the database key):
# {
#   "identifiers": {
#     "key": "abc123def456...",   <-- use this value
#     "mappedTypeName": "com.acme.crm-customer-export",
#     "com.acme.mapped-type": "crm-customer-export"
#   },
#   ...
# }
```

Then create the webhook using that database key:

```bash
PUT /v1/sync-webhooks/com.acme.sync-id=customer-export
{
  "identifiers": {"com.acme.sync-id": "customer-export"},
  "name": "Customer Export to CRM",
  "description": "Push customer changes to CRM system",
  "when": "api/v1/now/+=0:10:0",
  "repeat": true,
  "maxAttempts": 5,
  "in": {
    "url": "api/v1/people~where(identifiers/com.acme.synced-to-crm=null)~with(addresses,contactMethods)~take(100)"
  },
  "map": {
    "identifiers": {"key": "<mapped-type-db-key>"}
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-crm.example.com/api/customers/sync",
      "auth": {
        "clientCredentials": {
          "tokenUrl": "https://your-crm.example.com/oauth/token",
          "client_id": "YOUR_CLIENT_ID",
          "client_secret": "YOUR_CLIENT_SECRET",
          "scope": "customers.write"
        }
      }
    }
  },
  "then": {
    "set": {
      "identifiers": {
        "com.acme.synced-to-crm": "'true'"
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "crm-customer-export"}},
  "verboseLogging": true
}
```

Each person is sent as its own `POST` with the mapped body; for the customer as Phase 2 left them, `{"crmId": "CRM-CUST-00001234", "firstName": "John", "lastName": "Doe-Smith", "email": "john.doe@example.com", "phone": "+46709876543", "address": {"street": "New Address 123", "city": "Stockholm", "postalCode": "11144", "country": "SE"}}`. After the `2xx` the person carries the identifier `com.acme.synced-to-crm`, and the next run does not select them again.

> **Important**: The `map` field must reference an existing **active** mapped type. The reference may name it by its database key (`identifiers.key`) or by an identifier of your own (`{"identifiers": {"com.acme.mapped-type": "crm-customer-export"}}`); the webhook reads back with the mapped type in `map`. Always create a separate mapped type first and send the reference alone: a `body` inside the webhook's `map` is written to the mapped type it names, and a name that does not exist is created without a body.
>
> - **A value in `then.set` is a selector.** A fixed text is written in single quotes inside the string, `"'true'"`. Written `"true"`, the run sends the person and then fails with `Error while executing: Type mismatch`.
> - **The selection leaves out what was sent**, with `identifiers/com.acme.synced-to-crm=null`. A person sent once is not sent again when the CRM-mastered members change: this webhook exports new customers, not every change.
> - **The client needs a scope that writes people** (`supply-chains:write`) for the `then.set`, and `out` is written as `{"http": {…}}`, as in [CommerceOS → CRM: Transaction Events](#commerceos--crm-transaction-events).

### Webhook for New Customers from POS

```bash
PUT /v1/sync-webhooks/com.acme.sync-id=new-pos-customers
{
  "identifiers": {"com.acme.sync-id": "new-pos-customers"},
  "name": "New POS Customers to CRM",
  "description": "Push customers created at POS back to CRM",
  "when": "api/v1/now/+=0:5:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/people~where(identifiers/com.acme.crm-id=null)~with(addresses,contactMethods)~take(50)"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://your-crm.example.com/api/customers/new",
      "auth": {
        "basic": {
          "username": "api-user",
          "password": "YOUR_PASSWORD"
        }
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "crm-new-pos-customers"}},
  "verboseLogging": false
}
```

The request carries `Authorization: Basic …` and one person in the body. The selection takes every person without a `com.acme.crm-id`, staff and forgotten people among them, and takes them again on every run until the CRM writes its identifier back onto the person.

---

## Pagination and Delta Sync

### Initial Full Sync with Pagination

```bash
# First page: 500 customers, sorted on identifiers/key
GET /v1/people?orderby=identifiers/key&limit=500

# Next page: the X-Cursor-Next header of the answer, passed as after
GET /v1/people?orderby=identifiers/key&limit=500&after=<X-Cursor-Next>

# Continue while the answer carries X-Cursor-Next.
# X-Has-More: false is the last page.
# X-Has-More: true without X-Cursor-Next is a walk that stopped before the end.
```

The sort is on `identifiers/key` because it is unique and always present. See [Walking a collection](../pagination.md#walking-a-collection).

### Delta Sync Using Timestamp

Track the last sync timestamp and fetch only newer records:

```bash
# Store last sync timestamp: 2024-12-15T10:00:00Z

# Next sync: fetch customers modified after that timestamp
# Note: CommerceOS doesn't have a native updatedAt filter on agents,
# so use sync webhooks with "then.set" to mark synced records

# Alternative: Use identifier-based tracking
GET /v1/people~where(identifiers/com.acme.synced-to-crm=null)~take(500)
```

### Cursor-Style Pagination

For very large datasets, use cursor-based pagination with a sortable field:

```bash
# First page: order by identifiers/key
GET /v1/people~orderBy(identifiers/key)~take(500)

# Next page: start after the last key from the previous response
# Replace <last key> with the actual value, written without quotes
GET /v1/people~where(identifiers/key><last key>)~orderBy(identifiers/key)~take(500)
```

> **Write the value bare.** `~where(identifiers/key>11f1ac366f501a7cf6e7d935d4d717b3)` answers the people after that key. With the value in double quotes the answer is `200` and the first page again, so a walk written that way never ends.

> **Note**: Path members use `/` separators, not dots. For example, use `identifiers/key` not `identifiers.key`.
>
> **Sort on `identifiers/key` for a full walk, not on `fullName`.** The resume idiom above carries its position in the last value it saw, so it inherits the same two requirements as a [cursor walk](../pagination.md#requirements-and-notes): the sort field must be **unique** — two people sharing a `fullName` at a page boundary means one of them is skipped — and **always populated**, or the walk has nothing to resume from. `identifiers/key` satisfies both. Being read-only does not matter here; you are sorting on it, not writing it. Sort on a user-facing field only when the *order itself* is the point, and accept that such a walk can drop records.
>
> **The requirements are shared with the `after` token form; the consequence of breaking them is not.** You are writing the `~where(<field>><last value>)` predicate yourself, so nothing checks it: sorted on a field that is not unique, a run of equal values at a page boundary is skipped and the sync completes normally. The token form refuses to skip — a page whose last item shares its sort value with the next one mints no token and reports `X-Has-More: true`, so the same mistake stops the walk instead of quietly shortening it. That makes uniqueness something you have to establish up front here, rather than something the API will tell you about.
>
> On `people` the presence half is easy to underestimate, because a person with neither a `givenName` nor a `familyName` has no `fullName` at all. Such a record has nothing for the walk to resume from, so the page it ends on comes back with no continuation and the sync reports success part-way through the collection. Nothing about the earlier pages hints at it, which is why the requirement is worth honouring up front rather than testing for — and why `identifiers/key` is the recommendation even on a dataset where every person happens to be named today.
>
> **A sort value holding `,`, `&`, `?`, `~` or parentheses is safe on the `after` token form** — the token is replayed as a value rather than re-read as query syntax ([details](../pagination.md#requirements-and-notes)). In the hand-written predicate above, the value you paste in is part of the URL, so percent-encode it (`%2C`, `%26`, `%3F`, `%7E`).
>
> **If you switch to the `after` token form, project with `fields=` rather than `~just(...)`.** The sort value is added to your projection behind the scenes only when the request carries a `fields=` list, which is why such a list can be as narrow as you like alongside a nested sort selector such as `identifiers/key` — `fields=fullName` walks to the end of the collection. With `~just(fullName)` alone the cursor is minted only if the sort value can be read from what you projected, and it cannot: the request returns `X-Has-More: true` with no `X-Cursor-Next` and the walk never starts. Both ways out work, and the cheap one is to add the parameter: `~just(fullName)` with `&fields=fullName` walks the whole collection and returns exactly the items it returned before. Widening to `~just(fullName,identifiers)` completes the walk too, but puts an `identifiers` object on every person you sync. See [Cursor pagination](../pagination.md#requirements-and-notes).

---

## Error Handling and Recovery

### Retry Strategy

| Error Type | Retry? | Strategy |
|------------|--------|----------|
| 400 Bad Request | No | Fix the payload — or, on a `POST`, check the key's scopes first ([gotcha 41](../common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200)) |
| 401 Unauthorized | Yes | Refresh token, retry once |
| 403 Forbidden | No | From the API with `"@type": "forbidden"` and `authorizedScopes`: the configuration store under `/v1/context`, config panels, key-value stores, EPI configurations and the personal data export ([GDPR Access Request: the Export](#gdpr-access-request-the-export)). Without that body, from a gateway or proxy in front of the API |
| 404 Not Found | No | Create referenced entities first — or check the key reaches this collection |
| 409 Conflict | No | A `POST` of one object whose identifier already exists (a trade relationship under the same identifier, a label on a customer); a `POST` of a list answers `200` and changes what exists ([one object or a list](../overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates)): treat it as done, and change the object with `PATCH`. Any other `409` names its reason in `details` |
| 5xx Server Error | Yes | Exponential backoff, max 5 retries |

**A missing scope does not show up in this table as itself.** Outside the `403` row above, the API raises no permission error: a collection the key's scopes do not reach is absent rather than refused, so a read or a write against it answers `404`, and a write that landed on a read-only twin answers `200` and persists nothing. A `POST` there is the one that misleads — it answers `400` complaining that your identifiers matched nothing, so a create that has been working can start failing as a payload problem when the key was re-scoped. And a `200` is not evidence a write landed — read the value back. Check the key up front with `GET /v1/scopes` ([Checking what a key can do](../overview.md#checking-what-a-key-can-do-v1scopes)) and the whole question goes away. See [gotcha 41](../common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

### Idempotency with PUT

PUT operations are idempotent — safe to retry. The first write and each repeat answer `200`; a `POST` does not repeat, see [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md):

```bash
# This can be safely retried on network failure
PUT /v1/people/com.acme.crm-id=CRM-CUST-00001234
{
  "givenName": "John",
  "familyName": "Doe",
  ...
}
```

### Error Logging Format

```json
{
  "timestamp": "2024-12-15T14:30:00Z",
  "operation": "PUT /v1/people/com.acme.crm-id=CRM-CUST-00001234",
  "status": 400,
  "error": {
    "@type": "failed coercion",
    "error": "Invalid data format. A value could not be coerced to the expected target type.",
    "targetType": "person",
    "failedCoercions": [
      {
        "path": "/identifiers/^crm-id",
        "targetType": "namespaced key",
        "inputValue": "crm-id",
        "message": "The key 'crm-id' is not a valid namespaced key"
      }
    ]
  },
  "request": {
    "identifiers": {"crm-id": "CRM-CUST-00001234"}
  },
  "resolution": "Use namespaced identifier: com.acme.crm-id"
}
```

### Dead Letter Queue Pattern

For records that fail after all retries:

1. Log the failed record with full context
2. Move to dead letter queue/table
3. Alert operations team
4. Manual review and correction
5. Replay after fix

---

## Production Checklist

### Pre-Launch

- [ ] **Identifier namespace** — Confirm reverse-domain namespace (e.g., `com.acme.crm-id`), and that every key is **exactly three** dot-separated segments — a malformed key is refused with `400 failed coercion`; nothing is stored, so a retry creates no duplicate ([why](../overview.md#a-malformed-identifier-key-is-refused))
- [ ] **Field mapping** — Document CRM → CommerceOS field mapping
- [ ] **Dedup strategy** — Define dedup rules (email? phone? national ID?)
- [ ] **Conflict resolution** — Document which system wins for each field
- [ ] **GDPR handling** — Map CRM erasure to `gdprForgotten` flag

### Integration Setup

- [ ] **OAuth scopes** — Obtain required scopes: `supply-chains:write` for people, companies, trade relationships and customer groups, `labels:write` for labels, `advanced` for mapped types and sync webhooks, `admin` for the OAuth2 clients of the webhooks and for naming a client on a webhook, and for the GDPR export one scope of each of `orders.sales`, `orders.payments`, `logistics` and `retail`. `GET /v1/scopes` lists what a key holds ([Checking what a key can do](../overview.md#checking-what-a-key-can-do-v1scopes))
- [ ] **Test environment** — Validate integration in staging
- [ ] **Initial load** — Run full customer export/import
- [ ] **Webhook endpoints** — Configure and test sync webhooks against a receiver, and read what arrived: a webhook whose client does not reach the collection of `in.url` runs, reports success and sends nothing
- [ ] **Error handling** — Implement retry logic and dead letter queue

### Go-Live

- [ ] **Monitoring** — Set up sync status dashboards
- [ ] **Alerting** — Configure alerts for sync failures
- [ ] **Runbook** — Document manual intervention procedures
- [ ] **Rollback plan** — Define rollback procedure if issues arise

### Post-Launch

- [ ] **Reconciliation** — Schedule periodic full-sync verification
- [ ] **Performance** — Monitor sync latency and throughput
- [ ] **Data quality** — Track duplicate rate and resolution effectiveness

---

## Copy-Paste Payload Reference

### Complete Person Creation

```bash
PUT /v1/people/com.acme.crm-id=CRM-CUST-00001234
Content-Type: application/json

{
  "identifiers": {
    "com.acme.crm-id": "CRM-CUST-00001234",
    "com.acme.email": "john.doe@example.com",
    "com.acme.loyalty-id": "LOY-9876543"
  },
  "fullName": "John Doe",
  "givenName": "John",
  "familyName": "Doe",
  "personalNumber": "19850615-1234",
  "nationality": "SE",
  "languages": ["sv", "en"],
  "addresses": {
    "main": {
      "line1": "Kungsgatan 1",
      "line2": "Apt 4B",
      "postalCode": "11143",
      "cityName": "Stockholm",
      "countryCode": "SE"
    },
    "delivery": {
      "line1": "Drottninggatan 50",
      "postalCode": "11121",
      "cityName": "Stockholm",
      "countryCode": "SE"
    },
    "invoice": {
      "line1": "Kungsgatan 1",
      "line2": "Apt 4B",
      "postalCode": "11143",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "john.doe@example.com",
    "mobilePhone": "+46701234567",
    "landlinePhone": "+4687654321",
    "workPhone": "+4687651000"
  },
  "preferredCurrency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Complete Company Creation

```bash
PUT /v1/companies/com.acme.crm-id=CRM-ACCT-00005678
Content-Type: application/json

{
  "identifiers": {
    "com.acme.crm-id": "CRM-ACCT-00005678",
    "com.acme.org-number": "5561234567"
  },
  "name": "Acme Retail AB",
  "organizationNumber": "556123-4567",
  "vatId": "SE556123456701",
  "nationality": "SE",
  "languages": ["sv", "en"],
  "fiscalYearStart": "2024-01-01T00:00:00Z",
  "addresses": {
    "main": {
      "line1": "Industrivägen 10",
      "postalCode": "12345",
      "cityName": "Göteborg",
      "countryCode": "SE"
    },
    "invoice": {
      "line1": "Box 100",
      "line2": "Ekonomiavdelningen",
      "postalCode": "12346",
      "cityName": "Göteborg",
      "countryCode": "SE"
    },
    "delivery": {
      "line1": "Lagervägen 5",
      "line2": "Dock 3",
      "postalCode": "12347",
      "cityName": "Göteborg",
      "countryCode": "SE"
    },
    "visiting": {
      "line1": "Industrivägen 10",
      "line2": "Reception, Floor 1",
      "postalCode": "12345",
      "cityName": "Göteborg",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "info@acmeretail.example",
    "landlinePhone": "+46317001000"
  },
  "preferredCurrency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Complete Trade Relationship

```bash
POST /v1/trade-relationships
Content-Type: application/json

{
  "identifiers": {"com.acme.rel-id": "REL-ACCT-00005678"},
  "supplierAgent": {
    "identifiers": {"com.acme.company-id": "OUR-COMPANY"}
  },
  "customerAgent": {
    "identifiers": {"com.acme.crm-id": "CRM-ACCT-00005678"}
  },
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}},
  "creditAllowed": true,
  "acceptedMembershipTerms": true,
  "acceptedPromotionalMaterial": false,
  "customerId": "CUST-5678",
  "supplierId": "SUPP-001"
}
```

### Verification Queries

```bash
# Get person with all expansions
GET /v1/people/com.acme.crm-id=CRM-CUST-00001234~with(addresses,contactMethods,customerGroups,labels,supplierRelations)

# Get company with all expansions
# supplierRelations holds the relationships in which the company is the customer;
# customerRelations those in which it is the supplier, [] for a customer account
GET /v1/companies/com.acme.crm-id=CRM-ACCT-00005678~with(addresses,contactMethods,customerGroups,labels,supplierRelations)

# Get trade relationship with agents
GET /v1/trade-relationships/com.acme.rel-id=REL-ACCT-00005678~with(supplierAgent,customerAgent)

# List all people with CRM IDs
GET /v1/people~where(identifiers/com.acme.crm-id!=null)~take(100)
```

---

## Related Documentation

- [Working with Customers](../working-with/customers.md) — Detailed customer field reference
- [Sync Webhooks](../sync-webhooks.md) — Webhook configuration and troubleshooting
- [Mapped Types](../mapped-types.md) — Data transformation for sync
- [Pagination](../pagination.md) — Pagination patterns for large datasets
- [Common Gotchas](../common-gotchas.md) — Avoid common integration mistakes
- [Writes That Are Safe to Send Twice](../../guide/idempotent-writes.md) — `PUT` by identifier, and what a repeated `POST` answers
- [Pulling Changes Without Losing Any](../../guide/pulling-changes.md) — Time windows, and the same pull as a sync webhook
- [Answering a GDPR Access Request](../../guide/gdpr-access-request.md) — The export from the first request to the last
