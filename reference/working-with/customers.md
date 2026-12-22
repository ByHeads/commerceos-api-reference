# Working with Customers

This guide is the definitive playbook for customer management in CommerceOS. It covers the customer domain end-to-end: people, companies, stores, addresses, contact methods, trade relationships, customer groups, and integration patterns.

---

## Table of Contents

1. [Overview](#overview)
2. [Glossary](#glossary)
3. [Agent Types](#agent-types)
4. [Field Reference](#field-reference)
5. [People (Individuals)](#people-individuals)
6. [Companies](#companies)
7. [Stores](#stores)
8. [Addresses](#addresses)
9. [Contact Methods](#contact-methods)
10. [Trade Relationships](#trade-relationships)
11. [Agent Finder](#agent-finder)
12. [Customer Groups and Labels](#customer-groups-and-labels)
13. [Timeline and History](#timeline-and-history)
14. [Endpoint Matrix](#endpoint-matrix)
15. [Error Handling and Validation](#error-handling-and-validation)
16. [Integration Playbook: Customer Sync](#integration-playbook-customer-sync)
17. [Case Study: B2B Customer Onboarding](#case-study-b2b-customer-onboarding)
18. [Business Rules and Pitfalls](#business-rules-and-pitfalls)
19. [Related Guides](#related-guides)

---

## Overview

Customers in CommerceOS are represented as **agents** - a unified concept that encompasses all parties in commercial transactions. The agent model provides consistent handling of identifiers, addresses, and contact methods across different entity types.

**Key Characteristics:**
- All agents share common members (addresses, contactMethods, identifiers, labels)
- Agents can be both customers AND suppliers in different contexts
- Trade relationships track business connections between agents
- Person `name` is computed from `givenName` + `familyName`

**Domain Relationships:**
```
Agents  ↔  Trade Relationships (supplier ↔ customer)
    ↔  Trade Orders (as supplier, customer, seller, buyer)
    ↔  Receipts (as seller, buyer)
    ↔  Prices (as seller, buyer scoping)
    ↔  Stock Places (as owner)
    ↔  Assortment Contexts (as owner)
    ↔  Customer Groups (segmentation)
```

---

## Glossary

| Term | Description |
|------|-------------|
| **Agent** | Base type for all parties (people, companies, stores) |
| **Person** | Individual customer or contact |
| **Company** | Business organization |
| **Store** | Retail location or warehouse |
| **Trade Relationship** | Business connection between supplier and customer |
| **Address Slot** | Named address (main, home, invoice, delivery, visiting) |
| **Contact Method** | Communication channel (email, phone) |
| **Timeline** | Historical receipts for an agent |
| **Customer Group** | Segmentation for pricing or marketing |
| **GDPR Forgotten** | Flag indicating data erasure request |

---

## Agent Types

CommerceOS uses four agent types for customers and suppliers (a fifth, `system`, is the platform's own):

| Type | Collection | Description |
|------|------------|-------------|
| `person` | `/v1/people` | Individual customers or contacts |
| `company` | `/v1/companies` | Business organizations |
| `store` | `/v1/stores` | Retail locations, warehouses |
| `customer group` | `/v1/customer-groups` | A segment of customers, owned by an agent — see [Customer Groups](#customer-groups) |

All agents share these common members:
- `identifiers` - External IDs (namespaced)
- `name` - Display name
- `addresses` - Named address slots
- `contactMethods` - Communication channels
- `labels` - Custom tags
- `customerRelations` / `supplierRelations` - Trade relationships
- `stockRoots` - Primary stock locations
- `assortmentOwner` / `assortment` / `assortmentRoots` - Which assortment the agent uses and what is in its own (see [Assortments](assortments.md))
- `timeline` - Receipt history
- `preferredCurrency` - Default currency
- `functionalCurrency` - The currency the agent keeps its books in (read-only, derived from `preferredCurrency` up the organization)
- `attachments` - Documents such as contracts or certificates (files)

---

## Field Reference

### Common Agent Fields

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | object | Namespaced external IDs |
| `identifiers.key` | string | System UUID (read-only) |
| `name` | string | Display name |
| `addresses` | object | Named address slots |
| `contactMethods` | object | Communication channels |
| `nationality` | string | ISO 3166-1 alpha-2 country code |
| `languages` | array | ISO 639-1 language codes |
| `vatId` | string | VAT identification number |
| `preferredCurrency` | reference | Default currency |
| `functionalCurrency` | reference (read-only) | "The currency the agent keeps its books in: its own `preferredCurrency`, else the nearest one up its organization (a store's `owner`, a company's `parent`); null when none is set. Change it through `preferredCurrency`." Not in a plain read: `~with(functionalCurrency)` or `/functionalCurrency`. A write to it answers `200` and changes nothing |
| `attachments` | array | Files attached to the agent: `name`, `mediaType`, `data` (write-only content), `accessControl` (`Public`, `Signed`, `Private`), `contentUrl`, `expiresAt`, `verified`, `verifiedAt`. `/v1/agents/{id}/attachments`; a file nothing holds any more is deleted. Scopes `media:read` / `media:write`. See [Products → Files](products.md#files) for the members |
| `labels` | array | Custom labels |

### Person-Specific Fields

| Field | Type | Description |
|-------|------|-------------|
| `givenName` | string | First name |
| `familyName` | string | Last name |
| `fullName` | string | Combined name |
| `personalNumber` | string | National ID (SSN, personnummer) |
| `gdprForgotten` | boolean | GDPR erasure flag |

### Company-Specific Fields

| Field | Type | Description |
|-------|------|-------------|
| `organizationNumber` | string | Business registration number |
| `parent` | reference | Parent company (for subsidiaries) |
| `fiscalYearStart` | datetime | Fiscal year start date |

### Store-Specific Fields

| Field | Type | Description |
|-------|------|-------------|
| `owner` | reference | Owning company |
| `organizationNumber` | string | Store registration number |
| `openingHours` | string | Opening hours, as clauses `[weekdays ]HH:MM-HH:MM` separated by `;`: `Mo-Fr 10:00-21:00; Sa-Su 10:00-18:00`. Weekdays are two letters (`Mo Tu We Th Fr Sa Su`), ranges `Mo-Fr`, lists `Sa,Su`; three-letter names or a comma between clauses are refused |

---

## People (Individuals)

### Creating a Person

```bash
POST /v1/people
{
  "identifiers": {"com.example.customerId": "CUST-001"},
  "givenName": "John",
  "familyName": "Doe"
}
```

### Person with Full Details

```bash
POST /v1/people
{
  "identifiers": {"com.example.customerId": "CUST-002"},
  "givenName": "Jane",
  "familyName": "Smith",
  "personalNumber": "19900101-1234",
  "nationality": "SE",
  "languages": ["sv", "en"],
  "addresses": {
    "main": {
      "line1": "Kungsgatan 1",
      "postalCode": "11143",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "jane@example.com",
    "mobilePhone": "+46701234567"
  }
}
```

### Person Name Behavior

The `name` field for people is computed from `givenName` + `familyName`:

```bash
# Create person
POST /v1/people
{
  "identifiers": {"com.example.customerId": "CUST-003"},
  "givenName": "Anna",
  "familyName": "Andersson"
}

# Response includes computed name
{
  "@type": "person",
  "identifiers": {...},
  "givenName": "Anna",
  "familyName": "Andersson",
  "fullName": "Anna Andersson",
  "name": "Anna Andersson"
}

# Query by name
GET /v1/people~orderBy(name)~take(50)

# Note: name requires ~with for expansion if not returned by default
GET /v1/people/com.example.customerId=CUST-003~with(name)
```

### Using PUT for Upsert

```bash
PUT /v1/people/com.example.customerId=CUST-001
{
  "givenName": "John",
  "familyName": "Doe",
  "contactMethods": {"email": "john.new@example.com"}
}
```

---

## Companies

### Creating a Company

```bash
POST /v1/companies
{
  "identifiers": {"com.example.companyId": "COMP-001"},
  "name": "Acme Corporation",
  "organizationNumber": "556123-4567"
}
```

### Company with Full Details

```bash
POST /v1/companies
{
  "identifiers": {"com.example.companyId": "COMP-002"},
  "name": "Nordic Industries AB",
  "organizationNumber": "556789-0123",
  "vatId": "SE556789012301",
  "fiscalYearStart": "2024-01-01T00:00:00Z",
  "nationality": "SE",
  "languages": ["sv", "en"],
  "addresses": {
    "main": {
      "line1": "Industrivägen 10",
      "postalCode": "12345",
      "cityName": "Göteborg",
      "countryCode": "SE"
    },
    "invoice": {
      "line1": "Box 100",
      "postalCode": "12346",
      "cityName": "Göteborg",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "info@nordicindustries.se",
    "landlinePhone": "+46317001000"
  }
}
```

### Company with Subsidiary

> **Important:** The `parent` setter uses `Agent.fromKey()` and only accepts `identifiers.key` (the database key). You must first retrieve the parent's database key, then use it to set the relationship.

```bash
# Step 1: Create parent company
POST /v1/companies
{
  "identifiers": {"com.example.companyId": "CORP-001"},
  "name": "Acme Corporation"
}

# Step 2: Retrieve the parent company's database key
# Note: /identifiers/key returns a raw string (not JSON-quoted)
GET /v1/companies/com.example.companyId=CORP-001/identifiers/key
# Response: a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4  (32-char hex string)

# Step 3: Create subsidiary using the database key
POST /v1/companies
{
  "identifiers": {"com.example.companyId": "CORP-002"},
  "name": "Acme Sweden AB",
  "parent": {"identifiers": {"key": "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4"}}
}

# Query subsidiaries (filter by parent reference)
GET /v1/companies~where(parent/identifiers/com.example.companyId=CORP-001)
```

---

## Stores

### Creating a Store

> **Important:** The `owner` setter uses `Agent.fromKey()` and only accepts `identifiers.key` (the database key). You must first retrieve the owner company's database key, then use it to set the relationship.

```bash
# Step 1: Retrieve the owning company's database key
GET /v1/companies/com.example.companyId=COMP-001/identifiers/key
# Response: b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5  (32-char hex string)

# Step 2: Create store using the database key
POST /v1/stores
{
  "identifiers": {"com.example.storeId": "STORE-001"},
  "name": "Downtown Store",
  "owner": {"identifiers": {"key": "b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5"}},
  "addresses": {
    "main": {
      "line1": "Drottninggatan 50",
      "postalCode": "11121",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  }
}
```

### Store with Full Details

```bash
# Assumes owner key retrieved via: GET /v1/companies/{id}/identifiers/key
POST /v1/stores
{
  "identifiers": {"com.example.storeId": "STORE-002"},
  "name": "Mall of Scandinavia",
  "owner": {"identifiers": {"key": "<owner-database-key>"}},
  "organizationNumber": "556123-4567-01",
  "openingHours": "Mo-Fr 10:00-21:00; Sa-Su 10:00-18:00",
  "addresses": {
    "main": {
      "line1": "Stjärntorget 2",
      "postalCode": "16979",
      "cityName": "Solna",
      "countryCode": "SE"
    },
    "visiting": {
      "line1": "Stjärntorget 2, Level 2",
      "postalCode": "16979",
      "cityName": "Solna",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "landlinePhone": "+468123456",
    "email": "mallstore@example.com"
  }
}
```

### Owner vs Parent

| Relationship | Used On | Field | Setter Requirement |
|--------------|---------|-------|-------------------|
| `owner` | Stores | Links store to owning company | Requires `identifiers.key` (database key) |
| `parent` | Companies | Links subsidiary to parent company | Requires `identifiers.key` (database key) |

```bash
# Store uses "owner" - must use database key
{"owner": {"identifiers": {"key": "<database-key>"}}}

# Company uses "parent" - must use database key
{"parent": {"identifiers": {"key": "<database-key>"}}}
```

> **Note:** Both `owner` and `parent` setters use `Agent.fromKey()`, which only accepts the database key. External identifiers (like `com.example.companyId`) will not work for these setters. Retrieve the key first via `GET /v1/{collection}/{id}/identifiers/key`.

---

## Addresses

All agents share a structured address pattern with named slots.

### Address Slots

| Slot | Description |
|------|-------------|
| `main` | Primary/default address |
| `home` | Home address (for people) |
| `invoice` | Billing address |
| `delivery` | Shipping address |
| `visiting` | Physical visit address |

### Address Structure

```json
{
  "line1": "Street Name 123",
  "line2": "Apt 4B",
  "postalCode": "12345",
  "cityName": "Stockholm",
  "regionName": "Stockholm",
  "countryCode": "SE"
}
```

### Address Fields

Every member is optional. Nothing is validated beyond `countryCode` being an ISO 3166-1 alpha-2 code — an empty string there is refused with `400 failed coercion` (path `:0/addresses/main/countryCode`).

| Field | Description |
|-------|-------------|
| `line1` | Street name and number |
| `line2` | Additional info (apt, suite) |
| `postalCode` | Postal/ZIP code |
| `cityName` | City name |
| `regionName` | State/province/region |
| `countryCode` | ISO 3166-1 alpha-2 |

An address reads back with the members it has. A country-only address is a real address: `{"countryCode": "SE"}` reads as `{"@type": "address", "countryCode": "SE"}`, is found by `~where(addresses/main/countryCode=SE)` (the value unquoted), and is enough to place a supplier in a VAT area — see [Working with VAT](vat.md#the-model-in-brief). An address whose every member is empty (`{"line1": ""}`) is accepted at `200` and reads as no address (`null`).

```bash
# A supplier abroad, no street address
POST /v1/companies
[{"identifiers": {"com.example.supplierId": "SUP-SE-001"}, "name": "Nordic Textiles AB",
  "addresses": {"main": {"countryCode": "SE"}}}]
# -> "addresses": {"@type": "agent addresses", "main": {"@type": "address", "countryCode": "SE"}}

GET /v1/companies~where(addresses/main/countryCode=SE)~just(identifiers,name)
```

### Reading Addresses

```bash
# Get agent with all addresses
GET /v1/people/com.example.customerId=CUST-001~with(addresses)

# Get specific address slot
GET /v1/people/com.example.customerId=CUST-001/addresses/main
GET /v1/people/com.example.customerId=CUST-001/addresses/delivery

# Check if slot exists
GET /v1/people/com.example.customerId=CUST-001/addresses/home
# Returns null if not set
```

### Updating Addresses

```bash
# Set or update delivery address
PATCH /v1/people/com.example.customerId=CUST-001
{
  "addresses": {
    "delivery": {
      "line1": "New Street 456",
      "postalCode": "11122",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  }
}

# Update multiple slots
PATCH /v1/people/com.example.customerId=CUST-001
{
  "addresses": {
    "main": {
      "line1": "Main Street 1",
      "postalCode": "11111",
      "cityName": "Stockholm",
      "countryCode": "SE"
    },
    "delivery": {
      "line1": "Delivery Ave 2",
      "postalCode": "11112",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  }
}
```

---

## Contact Methods

All agents share contact method slots.

### Contact Method Slots

| Slot | Description |
|------|-------------|
| `landlinePhone` | Landline phone |
| `mobilePhone` | Mobile phone |
| `workPhone` | Work phone |
| `email` | Email address |

### Phone Number Format

Phone numbers should include the country code:

```bash
# Correct formats
"+46701234567"   # Sweden mobile
"+4687654321"    # Sweden landline
"+1234567890"    # US
```

### Reading Contact Methods

```bash
# Get agent with contact methods
GET /v1/people/com.example.customerId=CUST-001~with(contactMethods)

# Get specific method
GET /v1/people/com.example.customerId=CUST-001/contactMethods/email
GET /v1/people/com.example.customerId=CUST-001/contactMethods/mobilePhone
```

### Updating Contact Methods

```bash
PATCH /v1/people/com.example.customerId=CUST-001
{
  "contactMethods": {
    "email": "new@example.com",
    "mobilePhone": "+46709876543"
  }
}
```

> **Important:** Use `contactMethods`, not `contactPoints`. This is a common mistake.

---

## Trade Relationships

Trade relationships connect suppliers and customers for B2B or B2C commerce.

### Creating a Relationship

```bash
POST /v1/trade-relationships
{
  "identifiers": {"com.example.relId": "REL-001"},
  "supplierAgent": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customerAgent": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Relationship with Terms

```bash
POST /v1/trade-relationships
{
  "identifiers": {"com.example.relId": "REL-002"},
  "supplierAgent": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customerAgent": {"identifiers": {"com.example.companyId": "WHOLESALE-CUST"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}},
  "creditAllowed": true,
  "allowsBackOrder": true,
  "acceptedMembershipTerms": true,
  "intervalStart": "2024-01-01T00:00:00Z",
  "intervalEnd": "2024-12-31T23:59:59Z"
}
```

### Relationship Fields

| Field | Type | Description |
|-------|------|-------------|
| `supplierAgent` | reference | Agent providing goods/services |
| `customerAgent` | reference | Agent receiving goods/services |
| `defaultCurrency` | reference | Default transaction currency |
| `creditAllowed` | boolean | Allow credit purchases |
| `allowsBackOrder` | boolean | Allow backorders |
| `intervalStart` | datetime | Validity start |
| `intervalEnd` | datetime | Validity end |
| `supplierId` | string | Supplier's local reference ID |
| `customerId` | string | Customer's local reference ID |
| `acceptedMembershipTerms` | boolean | Membership flag |
| `acceptedPromotionalMaterial` | boolean | Marketing consent |

### Querying Relationships

```bash
# List all relationships
GET /v1/trade-relationships~take(50)

# Get with agents expanded
GET /v1/trade-relationships/com.example.relId=REL-001~with(supplierAgent,customerAgent)

# Company's customers (where company is supplier)
GET /v1/companies/com.example.companyId=OUR-COMPANY/customerRelations

# Company's suppliers (where company is customer)
GET /v1/companies/com.example.companyId=OUR-COMPANY/supplierRelations

# Person's supplier relationships
GET /v1/people/com.example.customerId=CUST-001/supplierRelations
```

The agent sub-collections and the top-level collection are two views of the same set: every row in `customerRelations` / `supplierRelations` is a relationship that also appears in `/v1/trade-relationships`, so counts taken from either side reconcile.

An agent configured to trade under a parent — a store buying on its company's account — has no relationship of its own. The relationship belongs to the parent and is listed there, and a trade order posted for the store uses it. See [Resource Patterns → What the agent sub-collections contain](../resource-patterns.md#what-the-agent-sub-collections-contain) and [→ Relationships created implicitly by a trade order](../resource-patterns.md#relationships-created-implicitly-by-a-trade-order).

### Time-Relative Queries on Agent Relationships

Both `customerRelations` and `supplierRelations` support the same `/before/` and `/after/` path filters as the top-level `/v1/trade-relationships` collection, scoped to the parent agent and their role:

```bash
# Our customers added or amended since the last sync cutoff
GET /v1/companies/com.example.companyId=OUR-COMPANY/customerRelations/after/2025-01-01T00:00:00Z~take(200)

# Our suppliers amended before a window end
GET /v1/companies/com.example.companyId=OUR-COMPANY/supplierRelations/before/2025-03-01T00:00:00Z~take(200)

# Same shape on people and stores
GET /v1/people/com.example.customerId=CUST-001/supplierRelations/after/2025-01-01T00:00:00Z
```

Filtering is on `_modifiedTag` **AND** the agent's role on the relationship — the customer-side collection only sees relationships where the agent is the `supplierAgent`, and vice versa. The default mode is `(modify)`; `(create)` is not supported for trade relationships and returns 404. See [Resource Patterns → Trade Relationships](../resource-patterns.md#time-relative-queries-on-agent-sub-collections) for the mode-parameter rules, and [Operators → Time-relative queries](../operators.md#time-relative-queries-before-and-after) for inclusivity and chaining.

### Project References

Project references tag a relationship's orders with a project number, for cost allocation and tracking. They live on `projectReferences`, a map keyed by the project reference number:

```bash
GET /v1/trade-relationships/com.example.relId=REL-001/projectReferences
```

| Member | Type | Description |
|--------|------|-------------|
| `number` | string | The project reference number (also the map key) |
| `validFrom` | datetime | Start of the validity period |
| `validTo` | datetime | End of the validity period |
| `contactPerson` | reference | Optional contact person for the project |

**Updating a reference's validity window.** The bounds are merged over what is stored, and the resulting window is validated as a whole — so sending both in one call moves the window atomically, even to a period starting after the stored `validTo`:

```bash
# Reference valid 2026-02-01 → 2026-02-28; move the whole window into June
PATCH /v1/trade-relationships/com.example.relId=REL-001/projectReferences
{
  "REQ-2025-001": {
    "validFrom": "2026-06-04T05:00:00Z",
    "validTo": "2026-06-16T21:59:00Z"
  }
}
```

A bound you omit keeps its stored value; a bound sent as `null` is cleared, leaving the reference open-ended in that direction. A resulting window whose `validTo` is not later than its `validFrom` — including a single-bound patch that inverts against the stored counterpart — is rejected with `400` and `The end date, if specified, must be greater than the start date.`, leaving the reference unchanged.

> **Updates only.** A `PATCH` naming a key that is not already present is a silent no-op — it does not create the project reference.

**One reference** is read by its number: `GET /v1/trade-relationships/com.example.relId=REL-001/projectReferences/REQ-1` answers `200`:

```json
{"@type": "project reference", "identifiers": {"@type": "common identifiers", "key": "ee92dd948c9ced76090ab9fa830159af"}, "number": "REQ-1", "validFrom": "2026-01-01T00:00:00.000Z", "validTo": "2027-12-31T00:00:00.000Z"}
```

**Renaming a reference.** The trade relationship has the action `renameProjectReference`: "Gives a project reference a new number; its window and contact person stay. Orders that name the old number are not changed". It runs in `PATCH /v1/trade-relationships/{id} {"actions": {…}}` or at its own address, where it answers `200` `null`:

```bash
POST /v1/trade-relationships/com.example.relId=REL-001/actions/renameProjectReference
{"number": "REQ-1", "newNumber": "REQ-2"}
```

The map then holds `REQ-2` with the window of `REQ-1`. An order that named `REQ-1` still reads `"projectReference": "REQ-1"`.

| Request | Answer |
|---|---|
| A `number` the relationship lacks | `400` `The trade relationship has no project reference "NOPE".` |
| A `newNumber` the relationship already has | `409` `state conflict`, `The trade relationship already has a project reference "REQ-2".` |
| No `newNumber` | `400` `State the new number in "newNumber".` |
| No `number` | `400` `State the number of the project reference in "number".` |

The map and the action need `supply-chains:write`; the map reads under `supply-chains:read`. Under `orders.sales:write` alone the relationship is a `404`.

**A reference on an order.** A trade order names one of its relationship's references in `projectReference`, the number as a string: "The number of the order's project reference, one of those of its trade relationship. Another number is a 400. A relationship that has references valid today requires one of them on a new order." It is given when the order is created or by `PATCH`, `null` clears it, and it is not in a plain `GET`:

```bash
POST /v1/trade-orders
[{
  "identifiers": {"com.example.orderId": "ORD-001"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "STORE-001"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [{"product": {"identifiers": {"com.example.sku": "PROD-001"}}, "quantity": "1"}],
  "projectReference": "REQ-1"
}]

GET /v1/trade-orders/com.example.orderId=ORD-001~just(projectReference)
```

Response `200`:

```json
{"@type": "trade order", "projectReference": "REQ-1"}
```

What an order requires of a reference:

- **A relationship that has references valid today requires one of them on a new order.** A new order without `projectReference` is refused with `400` and is not created.
- **A new order that names a reference whose window has passed, while a valid one exists, is refused with `400`** and is not created.
- **A number the relationship lacks is a `400`** `The trade relationship has no project reference "NOPE".`, when the order is created and in a `PATCH`.
- **A relationship whose only reference has passed requires none.**
- The member reads under `orders.sales:read` and is written under `orders.sales:write` alone.

**At the till.** A payment method's `requiresProjectReference` makes the till ask for one of the customer's valid references before it takes the payment; a customer without any pays without one. The flag is the till's rule and is not checked by `createPayment`: see [Working with Orders → Payment Methods](orders.md#payment-methods).

See [Resource Patterns → Validity Windows](../resource-patterns.md#validity-windows) for the shared start/end-pair rules.

---

## Agent Finder

The agent finder provides heuristic lookup across agent types. It looks up by `email`, `phone` and `nationalId`; a name only narrows what those found. The rules every finder follows — an empty filter answers everything, a filter of nulls nothing, a call without a body is a `400` — are in [Resource Patterns → Finders](../resource-patterns.md#finders).

> **Important:** The agent finder is a **method**: send the filter as the body of a `PUT`. `POST` answers as `PUT` does. A `GET` carries no body and does not call it.

### Find by Email

```bash
PUT /v1/agents/@find
{"email": "john@example.com"}
```

### Find by Phone

```bash
PUT /v1/agents/@find
{"phone": "+46701234567"}
```

### Find by National ID

```bash
PUT /v1/agents/@find
{"nationalId": "1990010112345"}
```

### Narrow by Name

A name alone finds nobody: `{"name": "John Doe"}`, `{"givenName": "John"}` and `{"familyName": "Doe"}` each answer an empty `results`. Beside `email`, `phone` or `nationalId`, a name narrows what that member found:

```bash
PUT /v1/agents/@find
{"email": "john@example.com", "givenName": "John"}
```

Name matching uses metaphone (phonetic) for approximate name search. To list people by name without an email, phone number or national ID, filter the collection instead: `GET /v1/people~where(familyName=Doe)`.

### What Finds Nobody, and What Finds Everybody

Leave a member out when it has no value. `{"email": null}` answers nobody, while `{}` answers every agent the caller's scopes reach:

```bash
PUT /v1/agents/@find/results
{"email": null}
# 200 []
```

### Finder Response

The finder returns an object with `modifiedTag` and `results`:

```json
{
  "modifiedTag": "2024-01-15T10:30:00Z",
  "results": [
    {
      "@type": "person",
      "identifiers": {"com.example.customerId": "CUST-001", "key": "..."},
      "givenName": "John",
      "familyName": "Doe"
    }
  ]
}
```

### Navigate Finder Results

```bash
# Get results with modifiedTag for change tracking
PUT /v1/agents/@find
{"email": "john@example.com"}
# Response: { "modifiedTag": "...", "results": [...] }

# To get just the results array directly:
PUT /v1/agents/@find/results
{"email": "john@example.com"}
# Response: [{ "@type": "person", ... }]
```

---

## Customer Groups and Labels

### Customer Groups

Organize customers into groups for pricing, promotions, or segmentation. Customer groups are used to:

- **Target discount rules** — scope discounts to specific buyer groups (e.g., employee discounts, VIP pricing)
- **Segment customers** — categorize customers for reporting or marketing
- **Apply group-based pricing** — use buyer restrictions on prices to offer group-specific rates

> **Important:** The `/people|companies/{id}/customerGroups` collection lists groups **owned** by the agent, not group membership. Customer group membership is managed via the trade relationship's `groups` member.

#### Customer Group Fields

A customer group is a type of agent. It has four members of its own and inherits the rest from `agent`:

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | object | Namespaced external IDs |
| `name` | string | Display name (e.g., "VIP Customers", "Employees") |
| `memberMoniker` | string | Label for a single member (e.g., "Employee", "VIP") |
| `owner` | reference | The agent (company) that owns this group |
| `members` | array | Trade relationships in this group (read via expansion) |

Inherited from `agent`, optional on write and left out of a default read unless asked for with `~with(…)`: `nationality`, `languages`, `vatId`, `addresses`, `contactMethods`, `labels`, `customerRelations`, `supplierRelations`, `customerGroups`, `preferredCurrency`, `functionalCurrency`, `attachments`, `timeline`, `stockRoots`, `assortment`, `assortmentOwner`, `assortmentRoots` and the other [common agent fields](#common-agent-fields). `GET /v1/customer-groups/properties/declared` lists them all. The group reads with `"@type": "customer group"` — under `/v1/customer-groups`, and under `/v1/agents`, where `~where(name=~Wholesale)` finds it among the people, companies and stores.

#### Creating a Customer Group

The `owner` is named by external identifier or by database key (`identifiers.key`), like any agent reference.

```bash
# Create the group
POST /v1/customer-groups
{
  "identifiers": {"com.example.groupId": "EMPLOYEE-GROUP"},
  "name": "Employees",
  "memberMoniker": "Employee",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}}
}

# With the agent members a group may carry
POST /v1/customer-groups
{
  "identifiers": {"com.example.groupId": "WHOLESALE"},
  "name": "Wholesale",
  "memberMoniker": "Wholesaler",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "vatId": "SE556677889901",
  "contactMethods": {"email": "wholesale@example.com"},
  "addresses": {"main": {"line1": "123 Test Street", "postalCode": "12345", "cityName": "Stockholm", "countryCode": "SE"}}
}
GET /v1/customer-groups/com.example.groupId=WHOLESALE~with(addresses,contactMethods,vatId)

# The same group through the agents collection, with its type
GET /v1/agents/com.example.groupId=WHOLESALE
# -> {"@type": "customer group", "identifiers": {…}, "name": "Wholesale", "memberMoniker": "Wholesaler", "owner": {…}}

# Or create it there, naming the type
POST /v1/agents
[{"@type": "customer group", "identifiers": {"com.example.groupId": "STAFF"}, "name": "Staff",
  "memberMoniker": "Staffer", "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}}}]
```

Scopes are unchanged: `supply-chains:write` to write; `supply-chains:read` or `customers:read` to read (a `PATCH` under a read scope answers `200` and changes nothing).

Common group patterns:

```bash
# VIP customer group
POST /v1/customer-groups
{
  "identifiers": {"com.example.groupId": "VIP-CUSTOMERS"},
  "name": "VIP Customers",
  "memberMoniker": "VIP",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}}
}

# Wholesale customer group
POST /v1/customer-groups
{
  "identifiers": {"com.example.groupId": "WHOLESALE-BUYERS"},
  "name": "Wholesale Buyers",
  "memberMoniker": "Wholesaler",
  "owner": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}}
}
```

#### Assigning Customers to Groups

Customer group membership is managed through **trade relationships**, not directly on agents. This means a customer must have a trade relationship with a supplier before they can be assigned to a group.

**Step-by-step: Add a customer to a group:**

```bash
# 1. Create the customer (person)
POST /v1/people
{
  "identifiers": {"com.example.customerId": "EMP-001"},
  "givenName": "Pelle",
  "familyName": "Personalsson",
  "contactMethods": {"email": "pelle@company.se", "mobilePhone": "+46712345678"}
}

# 2. Create a trade relationship between your company and the customer
POST /v1/trade-relationships
{
  "identifiers": {"com.example.relId": "TR-EMP-001"},
  "supplierAgent": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customerAgent": {"identifiers": {"com.example.customerId": "EMP-001"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}}
}

# 3. Assign the customer to the group via the trade relationship's groups member
POST /v1/trade-relationships/com.example.relId=TR-EMP-001/groups
{"identifiers": {"com.example.groupId": "EMPLOYEE-GROUP"}}
```

**Assign multiple groups to one customer:**

```bash
# A customer can belong to multiple groups
POST /v1/trade-relationships/com.example.relId=TR-EMP-001/groups
{"identifiers": {"com.example.groupId": "VIP-CUSTOMERS"}}
```

**Remove a customer from a group:**

```bash
DELETE /v1/trade-relationships/com.example.relId=TR-EMP-001/groups/com.example.groupId=EMPLOYEE-GROUP
```

**Remove several groups at once (or swap one for another):**

```bash
# Detach two groups, leave the customer's other groups in place
PATCH /v1/trade-relationships/com.example.relId=TR-EMP-001/groups
{"remove": [
  {"identifiers": {"com.example.groupId": "EMPLOYEE-GROUP"}},
  {"identifiers": {"com.example.groupId": "VIP-CUSTOMERS"}}
]}

# Move the customer from one group to another in a single transaction
PATCH /v1/trade-relationships/com.example.relId=TR-EMP-001/groups
{
  "add":    [{"identifiers": {"com.example.groupId": "VIP-CUSTOMERS"}}],
  "remove": [{"identifiers": {"com.example.groupId": "EMPLOYEE-GROUP"}}]
}
```

`remove` is idempotent — removing a group the customer is not in returns `200` and changes nothing. See [Array Write Operations](../resource-patterns.md#array-write-operations) for how `add`, `replace`, and `remove` compare.

#### Querying Group Membership

```bash
# Get groups a customer belongs to (via their trade relationship)
GET /v1/trade-relationships/com.example.relId=TR-EMP-001/groups

# Get all trade relationships with groups expanded (filter client-side for specific group)
GET /v1/trade-relationships~with(groups)~take(50)

# Get group with members expanded
GET /v1/customer-groups/com.example.groupId=EMPLOYEE-GROUP~with(members)

# List all customer groups owned by a company
GET /v1/companies/com.example.companyId=OUR-COMPANY/customerGroups
```

> **Note:** Posting to `/v1/people/{id}/customerGroups` sets the person as the group's **owner**, which is typically used for B2B scenarios where a company owns customer groups for their own customers. This does NOT add the person as a member.

#### Using Customer Groups in Discount Rules

Customer groups are referenced in discount rules via the **`buyer` condition**. When a customer group is included in a discount rule's `buyer.include`, the discount applies to orders where the buyer belongs to that group.

```bash
# Create a discount rule scoped to the employee group
POST /v1/discount-rules
{
  "identifiers": {"com.example.ruleId": "employee-10pct"},
  "name": "Employee 10% off apparel",
  "buyer": {"include": [{"identifiers": {"com.example.groupId": "EMPLOYEE-GROUP"}}]},
  "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
  "phase": {"identifiers": {"com.example.phaseId": "loyalty"}, "name": "Loyalty", "priority": 300},
  "items": {
    "apparel": {
      "include": [{"identifiers": {"com.example.categoryId": "apparel"}}],
      "atLeast": 1
    }
  },
  "effects": [{
    "@type": "percentage discount rule effect",
    "items": ["apparel"],
    "percentage": "10",
    "multiplicity": "PerUnit",
    "targeting": "All"
  }],
  "includesTax": false,
  "reason": {"identifiers": {"com.example.reasonId": "employee"}, "name": "Employee discount"}
}
```

> **How it works:** Customer groups are a subtype of Agent in the data model (`CustomerGroup → Cohort → Agent`), so the `buyer.include` array accepts customer group identifiers directly. When the discount engine evaluates an order, it checks whether the order's buyer agent belongs to any of the included customer groups.

For more discount rule examples with buyer conditions, see [Discount Rules](../../guide/examples/discount-rules.md#example-9-staff-discount-with-floor-price).

#### End-to-End Example: Staff Discount

Complete workflow from creating the customer group to the discount applying at POS:

```bash
# 1. Create the "Employees" customer group
#    (first retrieve owner database key via GET .../identifiers/key)
POST /v1/customer-groups
{
  "identifiers": {"com.example.groupId": "employees"},
  "name": "Employees",
  "memberMoniker": "Employee",
  "owner": {"identifiers": {"key": "<company-database-key>"}}
}

# 2. Create employee persons + trade relationships
POST /v1/trade-relationships
{
  "identifiers": {"com.example.relId": "tr-employee-pelle"},
  "customerAgent": {
    "@type": "person",
    "identifiers": {"com.example.customerId": "pelle"},
    "givenName": "Pelle",
    "familyName": "Personalsson"
  },
  "supplierAgent": {"identifiers": {"com.example.companyId": "our-company"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}}
}

# 3. Add employee to the group
POST /v1/trade-relationships/com.example.relId=tr-employee-pelle/groups
{"identifiers": {"com.example.groupId": "employees"}}

# 4. Create the employee discount rule
POST /v1/discount-rules
{
  "identifiers": {"com.example.ruleId": "staff-discount"},
  "name": "Staff 10% off clothing",
  "buyer": {"include": [{"identifiers": {"com.example.groupId": "employees"}}]},
  "seller": {"include": [{"identifiers": {"com.example.companyId": "our-company"}}]},
  "currency": {"include": [{"identifiers": {"currencyCode": "SEK"}}]},
  "items": {
    "clothing": {
      "include": [{"identifiers": {"com.example.categoryId": "fashion-clothes"}}],
      "atLeast": 1
    }
  },
  "effects": [{
    "@type": "percentage discount rule effect",
    "items": ["clothing"],
    "percentage": "10",
    "multiplicity": "PerUnit",
    "targeting": "All"
  }],
  "reason": {"identifiers": {"com.example.reasonId": "staff"}, "name": "Staff discount"},
  "includesTax": false
}

# 5. Verify: Pelle's order should now receive the staff discount
#    when buying clothing items
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-PELLE-001"},
  "supplier": {"identifiers": {"com.example.companyId": "our-company"}},
  "customer": {"identifiers": {"com.example.customerId": "pelle"}},
  "sellers": [{"identifiers": {"com.example.storeId": "store-1"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [{"product": {"identifiers": {"com.example.sku": "JACKET-001"}}, "quantity": 1}]
}
# The order's items should have the employee discount applied
```

### Labels

Apply labels for custom segmentation:

```bash
# Create customer label (applicable to people and companies)
POST /v1/labels
{
  "identifiers": {"com.example.labelId": "vip"},
  "title": "VIP Customer",
  "color": "#FFD700",
  "applicableOnlyTo": ["person", "company"]
}

# Assign label to a person
POST /v1/people/com.example.customerId=CUST-001/labels
{"identifiers": {"com.example.labelId": "vip"}}

# Get person's labels
GET /v1/people/com.example.customerId=CUST-001/labels

# Get people with labels expanded (filter client-side)
GET /v1/people~with(labels)~take(20)
```

**Supplier/Company Labels:**

```bash
# Create a label for suppliers
POST /v1/labels
{
  "identifiers": {"com.example.labelId": "preferred-supplier"},
  "title": "Preferred Supplier",
  "color": "#00AA00",
  "applicableOnlyTo": ["company"]
}

# Assign label to a supplier (companies are at /v1/companies)
POST /v1/companies/com.example.companyId=SUP-001/labels
{"identifiers": {"com.example.labelId": "preferred-supplier"}}

# Get supplier's labels
GET /v1/companies/com.example.companyId=SUP-001/labels

# Get companies with labels expanded (filter client-side)
GET /v1/companies~with(labels)~take(20)
```

> See the [Labels guide](../../guide/examples/labels.md) for the complete reference covering all entity types, type restrictions, filtering, and integration patterns.

---

## Timeline and History

Access customer transaction history:

```bash
# Get customer's receipt timeline
GET /v1/people/com.example.customerId=CUST-001/timeline~take(50)

# With ordering
GET /v1/people/com.example.customerId=CUST-001/timeline~orderBy(timestamp:desc)~take(50)

# Company timeline
GET /v1/companies/com.example.companyId=COMP-001/timeline~take(50)
```

The `timeline` returns receipts where the agent is the buyer.

---

## Endpoint Matrix

### When to Use What

| Goal | Method | Endpoint | Notes |
|------|--------|----------|-------|
| List people | GET | `/v1/people~take(50)` | Paginate with `~skip` |
| List companies | GET | `/v1/companies~take(50)` | Paginate with `~skip` |
| List stores | GET | `/v1/stores~take(50)` | Paginate with `~skip` |
| Get single agent | GET | `/v1/{collection}/{id}` | By identifier |
| Create agent | POST | `/v1/{collection}` | Returns created agent |
| Create or update | PUT | `/v1/{collection}/{id}` | Upsert by identifier |
| Update agent | PATCH | `/v1/{collection}/{id}` | Partial update |
| Delete person | DELETE | `/v1/people/{id}` | Not supported — `200` with `deletedCount: 0`. Use `gdprForgotten` for erasure (see [GDPR Considerations](#gdpr-considerations)) |
| Find by email/phone | PUT | `/v1/agents/@find` | Method type (heuristic lookup) |
| Get relationships | GET | `/v1/{collection}/{id}/customerRelations` | As supplier |
| Get timeline | GET | `/v1/{collection}/{id}/timeline` | Receipt history |

---

## Error Handling and Validation

### Common 4xx Errors

| Status | Cause | Resolution |
|--------|-------|------------|
| 400 | Invalid identifier format | Use `com.namespace.key` |
| 400 | Missing required field | Include givenName/familyName (person), name (company) |
| 400 | Invalid phone format | Include country code (+46...) |
| 400 | Invalid country code | Use ISO 3166-1 alpha-2 |
| 404 | Agent not found | Verify identifier exists |
| 409 | Duplicate identifier | Use PUT for upsert |

### Validation Rules

1. **Namespaced identifiers required:**
   ```bash
   # WRONG
   {"identifiers": {"customerId": "..."}}

   # RIGHT
   {"identifiers": {"com.example.customerId": "..."}}
   ```

2. **Phone numbers need country code:**
   ```bash
   # WRONG
   {"mobilePhone": "0701234567"}

   # RIGHT
   {"mobilePhone": "+46701234567"}
   ```

3. **Use `contactMethods`, not `contactPoints`:**
   ```bash
   # WRONG
   {"contactPoints": {"email": "..."}}

   # RIGHT
   {"contactMethods": {"email": "..."}}
   ```

4. **Stores use `owner`, companies use `parent` (both require database key):**
   ```bash
   # WRONG - external identifiers don't work for owner/parent setters
   {"owner": {"identifiers": {"com.example.companyId": "..."}}}
   {"parent": {"identifiers": {"com.example.companyId": "..."}}}

   # RIGHT - use database key from GET /{collection}/{id}/identifiers/key
   {"owner": {"identifiers": {"key": "<database-key>"}}}
   {"parent": {"identifiers": {"key": "<database-key>"}}}
   ```

### Preconditions

- Referenced agents must exist (owner, parent, supplier, customer)
- Currency must exist for trade relationships
- Labels must exist before assignment

---

## Integration Playbook: Customer Sync

This section provides a phased approach to building a customer integration.

### Phase 1: Create Agents

**Checkpoint:** Customers and companies exist

```bash
# Create customers
PUT /v1/people/com.example.customerId=YOUR-ID
{
  "givenName": "John",
  "familyName": "Doe",
  "contactMethods": {"email": "john@example.com"}
}

# Create companies
PUT /v1/companies/com.example.companyId=COMP-001
{
  "name": "Customer Company",
  "organizationNumber": "556123-4567"
}
```

### Phase 2: Set Up Addresses

**Checkpoint:** Agents have proper addresses

```bash
PATCH /v1/people/com.example.customerId=YOUR-ID
{
  "addresses": {
    "main": {
      "line1": "Home Street 1",
      "postalCode": "12345",
      "cityName": "Stockholm",
      "countryCode": "SE"
    },
    "delivery": {
      "line1": "Delivery Street 2",
      "postalCode": "12346",
      "cityName": "Stockholm",
      "countryCode": "SE"
    }
  }
}
```

### Phase 3: Create Trade Relationships

**Checkpoint:** Business relationships established

```bash
POST /v1/trade-relationships
{
  "identifiers": {"com.example.relId": "REL-YOUR-ID"},
  "supplierAgent": {"identifiers": {"com.example.companyId": "YOUR-COMPANY"}},
  "customerAgent": {"identifiers": {"com.example.customerId": "YOUR-ID"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Phase 4: Assign Groups/Labels

**Checkpoint:** Segmentation applied

```bash
# Assign customer to group via their trade relationship
# (Customer group membership is on trade relationships, not directly on agents)
POST /v1/trade-relationships/com.example.relId=REL-YOUR-ID/groups
{"identifiers": {"com.example.groupId": "RETAIL-CUSTOMERS"}}

# Assign label directly to the person
POST /v1/people/com.example.customerId=YOUR-ID/labels
{"identifiers": {"com.example.labelId": "new-customer"}}
```

### Phase 5: Verification

```bash
# Verify customer with all expansions
GET /v1/people/com.example.customerId=YOUR-ID~with(addresses,contactMethods,labels,supplierRelations)

# Verify trade relationship with groups
GET /v1/trade-relationships/com.example.relId=REL-YOUR-ID~with(groups,customerAgent,supplierAgent)
```

---

## Case Study: B2B Customer Onboarding

This case study demonstrates onboarding a B2B wholesale customer.

### Scenario

- New wholesale company wanting to buy from your company
- Needs invoice and delivery addresses
- Requires credit terms
- Should have wholesale pricing

### Step 1: Create the Company

```bash
POST /v1/companies
{
  "identifiers": {"com.example.companyId": "WHOLESALE-001"},
  "name": "Nordic Retailers AB",
  "organizationNumber": "556999-8888",
  "vatId": "SE556999888801",
  "addresses": {
    "main": {
      "line1": "Grossistvägen 100",
      "postalCode": "41250",
      "cityName": "Göteborg",
      "countryCode": "SE"
    },
    "invoice": {
      "line1": "Box 500, Finance Department",
      "postalCode": "41251",
      "cityName": "Göteborg",
      "countryCode": "SE"
    },
    "delivery": {
      "line1": "Warehouse Dock 3",
      "postalCode": "41252",
      "cityName": "Göteborg",
      "countryCode": "SE"
    }
  },
  "contactMethods": {
    "email": "orders@nordicretailers.se",
    "landlinePhone": "+4631100100"
  }
}
```

### Step 2: Create Contact Person

```bash
POST /v1/people
{
  "identifiers": {"com.example.contactId": "CONTACT-WS001"},
  "givenName": "Erik",
  "familyName": "Johansson",
  "contactMethods": {
    "email": "erik.johansson@nordicretailers.se",
    "mobilePhone": "+46701234567"
  }
}
```

### Step 3: Establish Trade Relationship

```bash
POST /v1/trade-relationships
{
  "identifiers": {"com.example.relId": "REL-WS001"},
  "supplierAgent": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customerAgent": {"identifiers": {"com.example.companyId": "WHOLESALE-001"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}},
  "creditAllowed": true,
  "allowsBackOrder": true,
  "customerId": "WS-001"
}
```

### Step 4: Assign Wholesale Group

```bash
# Assign to wholesale customer group via the trade relationship (for pricing)
# Customer group membership is managed via trade relationships, not agent collections
POST /v1/trade-relationships/com.example.relId=REL-WS001/groups
{"identifiers": {"com.example.groupId": "WHOLESALE-CUSTOMERS"}}

# Assign label directly to the company
POST /v1/companies/com.example.companyId=WHOLESALE-001/labels
{"identifiers": {"com.example.labelId": "verified-business"}}
```

### Step 5: Create Wholesale Prices

```bash
# Create wholesale price for products
# Required fields: sellers, buyers, from, to (or defaults apply)
POST /v1/prices
{
  "identifiers": {"com.example.priceId": "PROD-001-WHOLESALE"},
  "products": [{"identifiers": {"com.example.sku": "PROD-001"}}],
  "sellers": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}],
  "buyers": [{"identifiers": {"com.example.companyId": "WHOLESALE-001"}}],
  "amount": "150.00",
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "from": "2024-01-01T00:00:00Z",
  "to": "2099-12-31T23:59:59Z"
}
```

> **Note:** If `buyers` is omitted or empty `[]`, the price applies to all buyers. If `from`/`to` are omitted, the price defaults to `Time.always` (always valid). The example above explicitly sets these for clarity.

### Step 6: First Order

```bash
POST /v1/trade-orders
{
  "identifiers": {"com.example.orderId": "ORD-WS001-001"},
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.companyId": "WHOLESALE-001"}},
  "sellers": [{"identifiers": {"com.example.storeId": "WAREHOUSE-MAIN"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [
    {
      "product": {"identifiers": {"com.example.sku": "PROD-001"}},
      "quantity": 100
    }
  ]
}
```

### Final Verification

```bash
# Verify complete customer setup
GET /v1/companies/com.example.companyId=WHOLESALE-001~with(addresses,contactMethods,labels,supplierRelations)

# Check relationship with group membership
GET /v1/trade-relationships/com.example.relId=REL-WS001~with(supplierAgent,customerAgent,groups)

# Get prices with buyers expanded (filter client-side for specific buyer)
GET /v1/prices~with(buyers)~take(10)
```

---

## Business Rules and Pitfalls

### Critical Rules

1. **Agent finder takes its filter in the body:**
   ```bash
   # WRONG - GET doesn't send body; ?email= is read as a filter key and is a 400
   GET /v1/agents/@find?email=...

   # WRONG - a name alone finds nobody
   PUT /v1/agents/@find
   {"familyName": "..."}

   # WRONG - a null makes the finder answer nobody; leave the member out
   PUT /v1/agents/@find
   {"email": null}

   # RIGHT - PUT (POST answers the same) with email, phone or nationalId
   PUT /v1/agents/@find
   {"email": "..."}
   ```

2. **Use `contactMethods`, not `contactPoints`:**
   ```bash
   # WRONG
   {"contactPoints": {"email": "..."}}

   # RIGHT
   {"contactMethods": {"email": "..."}}
   ```

3. **Phone numbers need country code:**
   ```bash
   # Include country code
   {"mobilePhone": "+46701234567"}
   ```

4. **Stores use `owner`, companies use `parent`:**
   ```bash
   # For stores
   {"owner": {"identifiers": {...}}}

   # For company subsidiaries
   {"parent": {"identifiers": {...}}}
   ```

5. **Namespaced identifiers required:**
   ```bash
   # WRONG
   {"identifiers": {"customerId": "..."}}

   # RIGHT
   {"identifiers": {"com.example.customerId": "..."}}
   ```

6. **Query params and operators can be mixed:**
   Query parameters are normalized into operators in canonical order: `format → where → orderBy → fields → skip → take → simpleJust`. Mixing is supported:
   ```bash
   # Both of these are valid and produce the same result:
   GET /v1/people~orderBy(name)?limit=10
   GET /v1/people~orderBy(name)~take(10)

   # The system normalizes query params after path operators
   ```

### Common Mistakes

| Mistake | Result | Fix |
|---------|--------|-----|
| `contactPoints` instead of `contactMethods` | Field ignored | Use `contactMethods` |
| Phone without country code | Finder may fail | Include `+` and country code |
| `parent` on store | Field rejected | Use `owner` for stores |
| Bare identifier keys | 400 Bad Request | Use `com.namespace.key` |
| GET for agent finder | `200` `null`, and the finder is not called | Call it with `PUT`, `PATCH` or `POST` and a body ([Methods and Actions](../methods-and-actions.md#calling-a-method)) |
| Agent finder called without a body | `400` `no request body` | Send a body; `{}` answers every agent |

### Address Considerations

- All address fields are stored as provided (no normalization)
- Every address member is optional; an address with only `countryCode` is a real address, and the one that places a supplier in a VAT area. `nationality` plays no part in that
- Country code validation uses ISO 3166-1 alpha-2 (an empty string is `400 failed coercion`)
- Postal code format is not validated (varies by country)
- An address whose every member is empty reads as `null`

### GDPR Considerations

```bash
# Mark person as forgotten (GDPR erasure)
PATCH /v1/people/com.example.customerId=CUST-001
{
  "gdprForgotten": true
}
```

**A person cannot be deleted through the API; `gdprForgotten` is the removal.** No agent resource (person, company, store) implements deletion, so `DELETE /v1/people/{id}` is the same no-op as on products and orders. Erasure through `gdprForgotten` is final:

| Request | Answer |
|---|---|
| `DELETE /v1/people/{key}` | `200 {"deletedCount": 0, "info": "Nothing happened"}` — the person is still there |
| `PATCH /v1/people/{key} {"gdprForgotten": true}` | `200`; the person now reads `givenName "GDPR"`, `familyName "Forgotten"`, `fullName "GDPR Forgotten"`, `emailAddress null`, `gdprForgotten true` |
| the same `PATCH` again | `200`, unchanged |
| `PATCH /v1/people/{key} {"gdprForgotten": false}` | `200`, and the flag still reads `true` — erasure cannot be undone |
| `GET /v1/companies~just(gdprForgotten)` | `null`: the member exists on people only |

Erasure also clears the national ID, nationality, every email address, phone number and postal address, and removes the person's user login. It is **refused silently** when the person takes part in any trade order whose status is anything other than only `New` or only `Unreserved`: the `PATCH` answers `200` and the flag reads `false` afterwards. An approved, fulfilled or cancelled order blocks it for good. Read `gdprForgotten` back; a `200` alone does not mean the person was erased.

---

## Related Guides

- [Discount Rules](../../guide/examples/discount-rules.md) - Using customer groups in discount rules (buyer condition)
- [Products](products.md) - Product catalog
- [Assortments](assortments.md) - Which assortment a store or company uses, assortment contexts per owner
- [Prices](prices.md) - Buyer-specific pricing
- [Orders](orders.md) - Customer/supplier in trade orders
- [Stock](stock.md) - Agent stock roots
- [Receipts](../receipts.md) - Transaction history
