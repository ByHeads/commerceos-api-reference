# Working with Customers

This guide is the definitive playbook for customer management in CommerceOS. It covers the customer domain end-to-end: people, companies, stores, addresses, contact methods, trade relationships, customer groups, and integration patterns.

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

## Scopes

| Address | Read | Written |
|---|---|---|
| `/v1/people`, `/v1/companies`, `/v1/agents` | `supply-chains:write` only | `supply-chains:write` |
| `/v1/stores` | `org:read`, for the key's own stores; `supply-chains:write` | `supply-chains:write` |
| `/v1/customers` | `customers:read` | Stores nothing: write at `/v1/trade-relationships/{id}` |
| `/v1/trade-relationships`, `/v1/buyer-sub-trade-relationships`, `/v1/contact-person-relationships`, `/v1/confirmation-attempts` | `supply-chains:read`, `supply-chains:write` | `supply-chains:write` |
| `/v1/customer-groups` | `supply-chains:read`, `supply-chains:write`; `customers:read`, for the groups of the key's own organization | `supply-chains:write` |
| `/v1/labels` | `labels:read`, `labels:write` | `labels:write` |

Under `customers:read`, `suppliers:read`, `supply-chains:read`, `users:read` and `org:read`, `/v1/people`, `/v1/companies` and `/v1/agents` answer `404`. A key with `customers:read` reads people only through a customer, at `/v1/customers/{id}/customerAgent`. The scopes of trade relationships, buyer sub trade relationships, contact persons, the agent finder, customer groups and confirmation attempts are named in their sections too.

`supply-chains:write` does not open `/v1/customers`: without `customers:read` that collection answers `404`.

The read scopes of the first paragraph make an agent readable where another object names it: see [Credentials → A Read Scope on the Org or Geo Side Resolves, It Does Not List](../credentials.md#a-read-scope-on-the-org-or-geo-side-resolves-it-does-not-list).

A write under a read scope does not land, and most answer `200`: see [Credentials → What a Request Under a Read Twin Answers](../credentials.md#what-a-request-under-a-read-twin-answers).

The orders and prices that the examples of this page name take the scopes of their own pages: [Orders → Scopes](orders.md#scopes), [Prices → Scopes](prices.md#scopes). The names of all scopes are in [Credentials → Scope Names](../credentials.md#scope-names).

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
| `emailAddresses` | array of strings | "Every e-mail address of the agent. Written whole: the list replaces every e-mail address, and an empty list or null clears them. `contactMethods.email` reads the first". Not in a plain read. See [Every E-mail Address and Phone Number](#every-e-mail-address-and-phone-number) |
| `phoneNumbers` | array | "Every phone number of the agent, each with its role. Written whole: the list replaces every number of every role, and an empty list or null clears them. `contactMethods` reads one number of each role". Not in a plain read |
| `postalAddresses` | array | "Every postal address of the agent, each with its role. Written whole: the list replaces every address of every role, and an empty list or null clears them. `addresses` reads one address of each role". Not in a plain read. See [Every Postal Address](#every-postal-address) |
| `nationality` | string | ISO 3166-1 alpha-2 country code |
| `languages` | array | ISO 639-1 language codes |
| `vatId` | string | VAT identification number |
| `preferredCurrency` | reference | Default currency |
| `functionalCurrency` | reference (read-only) | "The currency the agent keeps its books in: its own `preferredCurrency`, else the nearest one up its organization (a store's `owner`, a company's `parent`); null when none is set. Change it through `preferredCurrency`." Not in a plain read: `~with(functionalCurrency)` or `/functionalCurrency`. A write to it answers `200` and changes nothing |
| `attachments` | array | Files attached to the agent: `name`, `mediaType`, `data` (write-only content), `accessControl` (`Public`, `Signed`, `Private`), `contentUrl`, `expiresAt`, `verified`, `verifiedAt`, `verifiedBy` (the user who marked the document as verified; read-only). `/v1/agents/{id}/attachments`; a file nothing holds any more is deleted. Scopes `media:read` / `media:write`, beside the scope that reaches the agent. See [Products → Files](products.md#files) for the members |
| `labels` | array | Custom labels |

### Person-Specific Fields

| Field | Type | Description |
|-------|------|-------------|
| `givenName` | string | First name |
| `familyName` | string | Last name |
| `fullName` | string | Combined name |
| `personalNumber` | string | National ID (SSN, personnummer) |
| `gdprForgotten` | boolean | GDPR erasure flag |
| `gdprExportData` | method | Answers everything CommerceOS holds about the person, to a write of `true`. Stores nothing and reads `null`. See [GDPR Considerations](#gdpr-considerations) |

### Company-Specific Fields

| Field | Type | Description |
|-------|------|-------------|
| `organizationNumber` | string | Business registration number |
| `parent` | reference | Parent company (for subsidiaries) |
| `fiscalYearStart` | datetime | Fiscal year start date |
| `gln` | string | "The Global Location Number (GLN) of the company: 13 digits, the last a GS1 check digit. A code that is not valid is refused; null clears it". Not in a plain read. See [The GLN of a Company and a Store](#the-gln-of-a-company-and-a-store) |
| `contactPersons` | array (read-only) | The contact persons of the company, each with a title and a description, one of them primary. "The list is read-only: they are created and deleted at /v1/contact-person-relationships". Not in a plain read. See [Contact Persons](#contact-persons) |

### Store-Specific Fields

| Field | Type | Description |
|-------|------|-------------|
| `owner` | reference | Owning company |
| `organizationNumber` | string | Store registration number |
| `openingHours` | string | Opening hours, as clauses `weekdays HH:MM-HH:MM` separated by `;`: `Mo-Fr 10:00-21:00; Sa-Su 10:00-18:00`. Each clause names its days: weekdays are two letters (`Mo Tu We Th Fr Sa Su`), ranges `Mo-Fr`, lists `Sa,Su` (no space after the comma). After the space, a comma separates time ranges of the same days (`Mo 10:00-12:00,13:00-17:00`), not clauses: `Mo-Fr 10:00-21:00, Sa-Su 10:00-18:00` answers `200` and reads back `Mo 10:00-21:00; Mo 10:00-18:00; Tu …`: the weekend is gone. The read is expanded to one clause per day. `""` and `null` clear it. A clause without days (`10:00-18:00`) answers `500` `Invalid syntax`, a three-letter name (`Mon-Fri`) `500` `Invalid weekday: 'Mon'`, and a time without minutes (`Mo-Fr 10-21`) `500` `Invalid time range` |
| `gln` | string | The Global Location Number of the store: 13 digits, the last a GS1 check digit. A code that is not valid is refused; `null` clears it. Not in a plain read |
| `fiscalYearStart` | datetime | "The date when the fiscal year starts for this store." The store's own: the company's is another value. A date without a time is midnight UTC; `null` clears it. Not in a plain read |
| `contactPersons` | array (read-only) | The contact persons of the store, as on a company. See [Contact Persons](#contact-persons) |

### The GLN of a Company and a Store

A company and a store have a `gln`, checked when it is written. Send the 13 digits bare. `PATCH /v1/companies/com.example.companyId=ACME` with `{"gln": "7350012000011"}` answers `200` and the member it wrote:

```json
{"@type": "company", "identifiers": {"@type": "common identifiers", "key": "c7f3…", "com.example.companyId": "ACME"}, "name": "Acme Supplies", "gln": "7350012000011"}
```

A code with a wrong check digit, with another length or with letters is refused with `400`, on a create too, and nothing is stored:

```json
{"@type": "bad request", "error": "The request was invalid and could not be processed.", "details": "The GLN code '7350012000013' is not valid."}
```

A GLN sent as a JSON number is a `400` `failed coercion` at `/gln` (`The input value was not a valid strict string`). A store's `fiscalYearStart` that is no date is a `400` `failed coercion` at `/fiscalYearStart` (`The input value was not a valid date-time`).

`gln` is not in a plain read: ask with `~just(name,gln)` or `~with(gln)`. It filters (`GET /v1/companies~where(gln=7350012000011)`), and it is not unique: two companies may hold the same GLN. A person has none.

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

# Response: fullName is in the answer; name is read with ~with(name)
{
  "@type": "person",
  "identifiers": {...},
  "fullName": "Anna Andersson",
  "givenName": "Anna",
  "familyName": "Andersson"
}

# Sort by name. People without a name come first
GET /v1/people~orderBy(name)~take(50)

# Query by name
GET /v1/people~where(familyName=Andersson)

# name is not in a plain read: ask for it with ~with(name)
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

A `POST` of one object creates and answers `409` when the identifier is taken; a `POST` of a list creates or updates each element and answers `200`, as the list-body examples of this page do. See [A `POST` of One Object Creates, a `POST` of a List Creates or Updates](../overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates).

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
    "email": "info@nordicindustries.example",
    "landlinePhone": "+46317001000"
  }
}
```

### Company with Subsidiary

The `parent` is named by external identifier or by database key (`identifiers.key`). The steps below use the key; `{"parent": {"identifiers": {"com.example.companyId": "CORP-001"}}}` names the same company.

```bash
# Step 1: Create parent company
POST /v1/companies
{
  "identifiers": {"com.example.companyId": "CORP-001"},
  "name": "Acme Corporation"
}

# Step 2: Retrieve the parent company's database key
# Note: /identifiers/key answers the key as a JSON string, in quotes (application/json);
# with "Accept: text/plain" it answers the bare text
GET /v1/companies/com.example.companyId=CORP-001/identifiers/key
# Response: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4"  (32 hex characters)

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

The `owner` is named by external identifier or by database key (`identifiers.key`). The steps below use the key.

```bash
# Step 1: Retrieve the owning company's database key
GET /v1/companies/com.example.companyId=COMP-001/identifiers/key
# Response: "b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5"  (32 hex characters, a JSON string)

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
| `owner` | Stores | Links store to owning company | An external identifier or `identifiers.key` (database key) |
| `parent` | Companies | Links subsidiary to parent company | An external identifier or `identifiers.key` (database key) |

```bash
# Store uses "owner"
{"owner": {"identifiers": {"key": "<database-key>"}}}

# Company uses "parent"
{"parent": {"identifiers": {"key": "<database-key>"}}}
```

Both references take an external identifier (`{"identifiers": {"com.example.companyId": "CORP-001"}}`) or the database key. An external identifier that names no agent is not refused: the write answers as any other (`201` for a `POST` of one object, `200` for a list) and makes an agent with that identifier: read the reference back after the write.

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

### Every Postal Address

Beside the slots, every agent has the list `postalAddresses`: "Every postal address of the agent, each with its role. Written whole: the list replaces every address of every role, and an empty list or null clears them. `addresses` reads one address of each role". Each entry is a `role` and the address members beside it.

| `role` | Slot of `addresses` that reads it |
|--------|-----------------------------------|
| `mainAddress` | `main` |
| `homeAddress` | `home` |
| `invoiceAddress` | `invoice` |
| `deliveryAddress` | `delivery` |
| `visitingAddress` | `visiting` |
| `postalAddress` | none: "The role postalAddress is an address without a role". It is in the list only |

The list is not in a plain read: ask with `~with(postalAddresses)` or read `/postalAddresses`. An agent without addresses reads `[]`. `PATCH /v1/companies/com.example.companyId=ACME` answers `200` with the list it wrote:

```bash
PATCH /v1/companies/com.example.companyId=ACME
{
  "postalAddresses": [
    {"role": "deliveryAddress", "line1": "Hamngatan 1", "postalCode": "111 47", "cityName": "Stockholm", "countryCode": "SE"},
    {"role": "mainAddress", "line1": "Sveavägen 23", "postalCode": "111 34", "cityName": "Stockholm", "countryCode": "SE"},
    {"role": "postalAddress", "line1": "Box 100", "postalCode": "101 21", "cityName": "Stockholm", "countryCode": "SE"}
  ]
}
```

```json
{
  "@type": "company",
  "identifiers": {"@type": "common identifiers", "key": "c7f3…", "com.example.companyId": "ACME"},
  "name": "Acme Supplies",
  "postalAddresses": [
    {"@type": "agent postal address", "role": "deliveryAddress", "line1": "Hamngatan 1", "postalCode": "111 47", "cityName": "Stockholm", "countryCode": "SE"},
    {"@type": "agent postal address", "role": "mainAddress", "line1": "Sveavägen 23", "postalCode": "111 34", "cityName": "Stockholm", "countryCode": "SE"},
    {"@type": "agent postal address", "role": "postalAddress", "line1": "Box 100", "postalCode": "101 21", "cityName": "Stockholm", "countryCode": "SE"}
  ]
}
```

`GET /v1/companies/com.example.companyId=ACME~just(addresses)` then reads the same data through the slots, without the address of role `postalAddress`:

```json
{
  "@type": "company",
  "addresses": {
    "@type": "agent addresses",
    "main": {"@type": "address", "line1": "Sveavägen 23", "postalCode": "111 34", "cityName": "Stockholm", "countryCode": "SE"},
    "delivery": {"@type": "address", "line1": "Hamngatan 1", "postalCode": "111 47", "cityName": "Stockholm", "countryCode": "SE"}
  }
}
```

- **The slots and the list are one set of addresses.** A write of `addresses.delivery` replaces the delivery address in the list and leaves the other roles.
- **The list is written whole, and on its own.** A `PATCH` of the agent with `postalAddresses` leaves `emailAddresses` and `phoneNumbers` as they were. `[]` and `null` clear it.
- **The list is not read in the order written.** Find an address by its `role`, not by its position.
- **`addresses` is for agents with one address of each role.** An agent that has several addresses of one role is read through the list.

| Request | Answer |
|---|---|
| An entry without `role` | `400` `Each entry of postalAddresses needs a role.` |
| A `role` outside the set | `400` `failed coercion` at `/postalAddresses:0/role`, one entry for each role of the set |
| `"countryCode": "Sweden"` | `400` `failed coercion` at `/postalAddresses:0/countryCode`, `The input value was not a valid country code` |

Nothing of a refused request is stored.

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

### Every E-mail Address and Phone Number

Beside the slots, every agent has two lists that hold all of its e-mail addresses and phone numbers. Neither is in a plain read: ask with `~with(emailAddresses,phoneNumbers)`. An agent with none reads `[]` for each.

| Member | What it holds |
|--------|---------------|
| `emailAddresses` | "Every e-mail address of the agent. Written whole: the list replaces every e-mail address, and an empty list or null clears them. `contactMethods.email` reads the first". A list of strings |
| `phoneNumbers` | "Every phone number of the agent, each with its role. Written whole: the list replaces every number of every role, and an empty list or null clears them. `contactMethods` reads one number of each role". Each entry is `{"role": …, "number": …}` |

The `role` of a phone number is `mobilePhone`, `landlinePhone` or `workPhone`, which the slot of the same name reads, or `phone`: "The role phone is a number without a role", which is in the list only.

`PATCH /v1/companies/com.example.companyId=ACME` answers `200` with the lists it wrote:

```bash
PATCH /v1/companies/com.example.companyId=ACME
{
  "emailAddresses": ["orders@acme.example", "invoices@acme.example"],
  "phoneNumbers": [
    {"role": "mobilePhone", "number": "+46701234567"},
    {"role": "workPhone", "number": "+4687654321"},
    {"role": "phone", "number": "+4681234567"}
  ]
}
```

```json
{
  "@type": "company",
  "identifiers": {"@type": "common identifiers", "key": "c7f3…", "com.example.companyId": "ACME"},
  "name": "Acme Supplies",
  "emailAddresses": ["invoices@acme.example", "orders@acme.example"],
  "phoneNumbers": [
    {"@type": "agent phone number", "role": "mobilePhone", "number": "+46701234567"},
    {"@type": "agent phone number", "role": "workPhone", "number": "+4687654321"},
    {"@type": "agent phone number", "role": "phone", "number": "+4681234567"}
  ]
}
```

`GET /v1/companies/com.example.companyId=ACME~just(contactMethods)` then answers `200`:

```json
{"@type": "company", "contactMethods": {"@type": "contact methods", "mobilePhone": "+46701234567", "workPhone": "+4687654321", "email": "invoices@acme.example"}}
```

- **The lists are not read in the order written.** The e-mail addresses above came back in another order than sent, and `contactMethods.email` is the first address of the list as read.
- **Each list is written whole, and on its own.** A `PATCH` with one list leaves the other and `postalAddresses`. `[]` and `null` clear a list.
- **A list is also written at its own address, with `PUT`.** `PUT /v1/companies/{id}/phoneNumbers` with a list replaces the numbers and answers the list. A `PATCH` or a `POST` of a list there is refused with `400` `Each entry of phoneNumbers needs a role.`
- **A write to a slot replaces what the list holds for it.** A write of `contactMethods.email` replaces every e-mail address of the agent with the one. A write of `contactMethods.mobilePhone` replaces every mobile number with the one and leaves the other roles. A client that keeps several addresses or numbers writes the list.

| Request | Answer |
|---|---|
| An entry of `phoneNumbers` without `role` | `400` `Each entry of phoneNumbers needs a role.` |
| A `role` outside the set | `400` `failed coercion` at `/phoneNumbers:0/role`, one entry for each role of the set |
| A number that is not international (`0812`) | `400` `failed coercion` at `/phoneNumbers:0/number`, `The input value was not a valid phone number`. Numbers start with `+` |
| `not an address` in `emailAddresses` | `400` `failed coercion` at `/emailAddresses:0`, `The input value was not a valid email address` |

Nothing of a refused request is stored.

---

## Trade Relationships

Trade relationships connect suppliers and customers for B2B or B2C commerce.

The examples below take your own company to carry `com.example.companyId=OUR-COMPANY`. Both agents must be there before the `POST`: an identifier that no agent has is not refused, see [Owner vs Parent](#owner-vs-parent).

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
  "customerAgent": {"identifiers": {"com.example.companyId": "COMP-002"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}},
  "creditAllowed": true,
  "acceptedMembershipTerms": true
}
```

### Relationship Fields

| Field | Type | Description |
|-------|------|-------------|
| `supplierAgent` | reference | Agent providing goods/services |
| `customerAgent` | reference | Agent receiving goods/services |
| `defaultCurrency` | reference | Default transaction currency |
| `creditAllowed` | boolean | Allow credit purchases |
| `intervalStart` | datetime | Validity start. Reads the time the relationship was created; a value sent in a write is answered `200` and not kept |
| `intervalEnd` | datetime | Validity end. Reads the open end, `"+275760-09-13T00:00:00.000Z"`; a value sent in a write (`POST`, `PATCH`, or `PUT` at the member) is answered `200` and not kept |
| `supplierId` | string | Supplier's local reference ID |
| `customerId` | string | Customer's local reference ID |
| `acceptedMembershipTerms` | boolean | Membership flag |
| `acceptedPromotionalMaterial` | boolean | Marketing consent |
| `supplierStatus` | `Active` \| `Inactive` \| `Pending` | "The status of the supplier, from the customer's side. A new relationship has Active; null clears it" |
| `customerStatus` | `Active` \| `Inactive` \| `Pending` | "The status of the customer, from the supplier's side. A new relationship has Active; null clears it" |
| `creditApproved` | boolean | "Whether the supplier has approved the customer for credit purchases, such as invoice payment methods. Apart from creditAllowed; null clears it, which reads false" |
| `customersDescription`, `suppliersDescription` | string | A description of the relationship, one for each side. `null` clears it |
| `customersNotes`, `suppliersNotes` | string | Free notes, one for each side. `null` clears it |
| `underdeliveryPolicy` | `LeaveOpen` \| `Cancel` | "How an underdelivery is handled on the orders of the relationship: a new order copies it. A new relationship has LeaveOpen; empty acts as LeaveOpen" |
| `overdeliveryPolicy` | `Accept` \| `Warn` \| `Reject` | How an overdelivery is handled on the orders of the relationship: a new order copies it. A new relationship has `Accept` |
| `subRelationships` | array (read-only) | The buyers that order under the relationship. See [Buyer Sub Trade Relationships](#buyer-sub-trade-relationships) |

### Statuses, Credit Approval, Texts and Delivery Policies

A trade relationship carries each side's view of the other: the two statuses, `creditApproved`, the four texts, and the two delivery policies that a new order copies. They are read under `supply-chains:read` and written under `supply-chains:write`.

**None of the nine is in a plain `GET` or in the answer of a `POST`.** Ask for them with `~with(…)` or `~just(…)`. `~withAll` holds the two statuses, `creditApproved` and the two policies, and a text only when it has a value. A new relationship, and one that an order makes, reads `200`:

```bash
GET /v1/trade-relationships/com.example.relId=REL-001~just(supplierStatus,customerStatus,creditApproved,underdeliveryPolicy,overdeliveryPolicy)
```

```json
{"@type": "trade relationship", "supplierStatus": "Active", "customerStatus": "Active", "creditApproved": false, "underdeliveryPolicy": "LeaveOpen", "overdeliveryPolicy": "Accept"}
```

A `PATCH` answers `200` with the members it wrote beside the plain ones:

```bash
PATCH /v1/trade-relationships/com.example.relId=REL-001
{
  "supplierStatus": "Inactive",
  "customerStatus": "Pending",
  "creditApproved": true,
  "customersDescription": "Our shoe wholesaler",
  "suppliersDescription": "A chain in the west",
  "customersNotes": "Call before delivery",
  "suppliersNotes": "Pays on time",
  "underdeliveryPolicy": "Cancel",
  "overdeliveryPolicy": "Reject"
}
```

```json
{
  "@type": "trade relationship",
  "identifiers": {"@type": "common identifiers", "key": "fc91…", "com.example.relId": "REL-001"},
  "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
  "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Chain AB"},
  "supplierStatus": "Inactive",
  "customerStatus": "Pending",
  "creditApproved": true,
  "customersDescription": "Our shoe wholesaler",
  "suppliersDescription": "A chain in the west",
  "customersNotes": "Call before delivery",
  "suppliersNotes": "Pays on time",
  "underdeliveryPolicy": "Cancel",
  "overdeliveryPolicy": "Reject"
}
```

- **A status is a record.** With both statuses `Inactive`, a new order between the two parties is still made.
- **`null` on a status reads `null` afterwards, not `Active`.** Write `Active` to put it back.
- **`creditApproved` and `creditAllowed` are two members.** A write of one leaves the other. What asks for `creditApproved` at a payment is the payment method's `requiresCreditApproval`: see [Working with Orders → Payment Methods](orders.md#payment-methods).
- **A new order copies both policies**, and an order made before a change keeps what it had. What the two do when a delivery is approved is in [Working with Purchasing → Delivery Actions](purchasing.md#delivery-actions).
- **A member is written at its own address as well.** `PUT /v1/trade-relationships/{id}/supplierStatus` with the JSON string `"Inactive"` answers `"Inactive"`. `DELETE /v1/trade-relationships/{id}/customersNotes` answers `{"deletedCount": 1, "info": "Deleted 1 items"}` and the text reads `null`.
- **Filters and sorting take them:** `~where(supplierStatus=Inactive)`, `~where(creditApproved=true)`, `~where(underdeliveryPolicy=Cancel)`, `~orderBy(customersNotes)`.
- **`/v1/suppliers/{id}` and `/v1/customers/{id}` read the same members** for the relationships of the agent that acts as supplier (or as customer) for the caller's organization, under `suppliers:read` and `customers:read`. Those two collections store nothing: write at `/v1/trade-relationships/{id}`.

| Request | Answer |
|---|---|
| A status or a policy outside its set (`"supplierStatus": "Closed"`) | `400` `failed coercion` at `/supplierStatus` (`/customerStatus`, `/underdeliveryPolicy`, `/overdeliveryPolicy`), one entry for each value of the set: `The input value was not a valid 'Active'` |
| A value in another case (`"active"`) | The same `400`: the match is case-sensitive |
| `"creditApproved": "yes"` | `400` `failed coercion` at `/creditApproved`, `The input value was not a valid boolean` |
| A text sent as a number | `400` `failed coercion` at `/customersNotes`, `The input value was not a valid strict string` |

Nothing of a refused request is stored.

### One Relationship for a Supplier and a Customer

There is one trade relationship for a supplier and a customer. Send one `POST` for each pair of parties, keep the identifier you gave the relationship, and change it by `PATCH` at its address: the members a `PATCH` does not name stay as they were. A `POST` that names a pair that is already related under another identifier does not make a second relationship and is not refused: it answers `201` with the relationship that is there, puts its statuses and delivery policies back to those of a new one, moves `intervalStart` to now and gives it the identifier of the body (a value of the same identifier key is replaced). Only the same identifier again is `409`. Look the pair up before a `POST`, and change a relationship by `PATCH` at its identifier.

### Deleting a Trade Relationship

"A DELETE ends a relationship whose supplier is a manufacturer; any other answers 409." The supplier is a manufacturer here in either of two ways: the relationship carries `supplierIsManufacturer: true`, as that of a factory that the customer uses does, or the supplier is the `manufacturer` of a [manufacturer relationship](supplier-compliance.md#manufacturer-relationships), whatever the flag reads. The request needs `supply-chains:write`.

For any other relationship `DELETE /v1/trade-relationships/com.example.relId=REL-001` answers `409` and the relationship stays:

```json
{"@type": "state conflict", "error": "The request conflicts with the current state of the resource.", "details": "Only a trade relationship with a manufacturer can be deleted."}
```

For a relationship with a manufacturer it answers `200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

After it, a `GET` at the relationship's identifier answers `200` `null`, a `PATCH` there is `404`, and neither the customer's `supplierRelations` nor the supplier's `customerRelations` lists it. The two agents stay, and the identifier is free again.

A `DELETE` does not remove a relationship whose supplier is not a manufacturer in either way. To mark such a relationship as ended, set the statuses.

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

An agent configured to trade under a parent — a store buying on its company's account — has no relationship of its own. The relationship belongs to the parent and is listed there, and a trade order posted for the store uses it. See [Resource Patterns → What the agent sub-collections contain](../resource-patterns.md#what-the-agent-sub-collections-contain) and [→ Relationships created implicitly by a trade order](../resource-patterns.md#relationships-created-implicitly-by-a-trade-order). What the store has under the parent's relationship is a record of its own, a buyer sub trade relationship, with the supplier's customer number for the store and the store's delivery address: see [Buyer Sub Trade Relationships](#buyer-sub-trade-relationships).

### Time-Relative Queries on Agent Relationships

Both `customerRelations` and `supplierRelations` support the same `/before/` and `/after/` path filters as the top-level `/v1/trade-relationships` collection, scoped to the parent agent and their role:

```bash
# Our customers added since the last sync cutoff
GET /v1/companies/com.example.companyId=OUR-COMPANY/customerRelations/after/2025-01-01T00:00:00Z~take(200)

# Our suppliers added before a window end
GET /v1/companies/com.example.companyId=OUR-COMPANY/supplierRelations/before/2025-03-01T00:00:00Z~take(200)

# Same shape on people and stores
GET /v1/people/com.example.customerId=CUST-001/supplierRelations/after/2025-01-01T00:00:00Z
```

Filtering is on the time the relationship was made **and** on the agent's role on the relationship — the customer-side collection only sees relationships where the agent is the `supplierAgent`, and vice versa. These reads list a relationship when it is made. A later `PATCH` of its members answers `200`, is stored, and does not bring the relationship back into the list: see [gotcha 114](../common-gotchas.md#114-a-patch-of-a-trade-relationship-does-not-move-it-in-after). A sync that pulls relationships by time never learns that a supplier was set `Inactive` or that a `customerId` changed: pull the relationships you keep whole on a schedule, paged on `identifiers/key`, and compare them with your copy. The default mode is `(modify)`; `(create)` is not supported for trade relationships and returns 404. See [Resource Patterns → Trade Relationships](../resource-patterns.md#time-relative-queries-on-agent-sub-collections) for the mode-parameter rules, and [Operators → Time-relative queries](../operators.md#time-relative-queries-before-and-after) for inclusivity and chaining.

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

A reference read in the map or by its number comes without `contactPerson`: read it at `…/projectReferences/{number}/contactPerson` or with `~with(contactPerson)` on the reference.

**Adding a reference.** A number the relationship lacks is added when it is written with `validFrom` and `validTo`, the end after the start. `contactPerson` may come with it. The write is a `PUT` or a `PATCH` of the map, a `PUT` at the number's own address, or the member `projectReferences` in a `PATCH` of the relationship or in the body that creates it:

```bash
PUT /v1/trade-relationships/com.example.relId=REL-001/projectReferences
{"REQ-1": {"validFrom": "2026-01-01T00:00:00Z", "validTo": "2027-12-31T00:00:00Z"}}
```

Response `200`, the map:

```json
{"@type": "assigned project references", "REQ-1": {"@type": "project reference", "identifiers": {"@type": "common identifiers", "key": "ee92dd948c9ced76090ab9fa830159af"}, "number": "REQ-1", "validFrom": "2026-01-01T00:00:00.000Z", "validTo": "2027-12-31T00:00:00.000Z"}}
```

```bash
# The same at the number's own address; the answer is the reference
PUT /v1/trade-relationships/com.example.relId=REL-001/projectReferences/REQ-1
{"validFrom": "2026-01-01T00:00:00Z", "validTo": "2027-12-31T00:00:00Z"}

# In a write of the relationship
PATCH /v1/trade-relationships/com.example.relId=REL-001
{"projectReferences": {"REQ-1": {"validFrom": "2026-01-01T00:00:00Z", "validTo": "2027-12-31T00:00:00Z"}}}
```

A write of the map touches the numbers it names, with `PUT` as with `PATCH`: the numbers a body leaves out stay, and the same body sent again changes nothing.

**Removing a reference.** `null` for a number removes it, and so does a `DELETE` at the number's address. A removed number reads `null` and can be written again.

```bash
PATCH /v1/trade-relationships/com.example.relId=REL-001/projectReferences
{"REQ-1": null}
```

| Request | Answer |
|---|---|
| `PUT` or `PATCH` of the map with `{"REQ-1": null}` | `200`, the map without `REQ-1` |
| `PATCH /v1/trade-relationships/{id} {"projectReferences": {"REQ-1": null}}` | `200`, the relationship |
| `PUT …/projectReferences/REQ-1` with the body `null` | `200` `null` |
| `DELETE …/projectReferences/REQ-1` | `200` `{"deletedCount": 1, "info": "Deleted 1 items"}` |
| `null`, or a `DELETE`, for a number the relationship lacks | `200`, and nothing changes |
| `PUT …/projectReferences` with the body `null` | `204`, and no reference is removed |
| `DELETE …/projectReferences` | `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and no reference is removed |

Remove number by number: no request empties the map at once. One body can add, change and remove: `{"REQ-1": null, "REQ-3": {"validFrom": "…", "validTo": "…"}}` removes the first and adds the second.

What a write of a new number is refused for:

| Request | Answer |
|---|---|
| A new number with one bound, or with none | `400` `State the window of the project reference in validFrom and validTo.` |
| A new number whose `validTo` is not after its `validFrom` | `400` `The validTo of a project reference must be after its validFrom.` |
| `PATCH …/projectReferences/{number}` for a number the relationship lacks | `404`, and nothing is added. Add with `PUT` |

A refused request stores none of its numbers: a complete number beside one without its end is not added, and a removal beside it is not made.

`addProjectReference` and `removeProjectReference` are not actions of a trade relationship. `POST …/actions/addProjectReference` and `POST …/actions/removeProjectReference` answer `404`. Named inside `actions` in a `PATCH` of the relationship they are ignored: the answer is `200` and the map is as it was. Write the map.

**Updating a reference's validity window.** For a number the relationship has, the bounds are merged over what is stored, and the resulting window is validated as a whole — so sending both in one call moves the window atomically, even to a period starting after the stored `validTo`:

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

A bound you omit keeps its stored value; a bound sent as `null` is cleared, leaving the reference open-ended in that direction: an open start reads `1970-01-01T00:00:00.000Z` and an open end `+275760-09-13T00:00:00.000Z`. The same members are written with `PATCH` at the number's own address. A resulting window whose `validTo` is not later than its `validFrom` — including a single-bound patch that inverts against the stored counterpart — is rejected with `400` and `The end date, if specified, must be greater than the start date.`, leaving the reference unchanged.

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

**A reference on an order.** A trade order names one of its relationship's references in `projectReference`, the number as a string: "The number of the order's project reference, one of those of its trade relationship. Another number is a 400." It is given when the order is created or by `PATCH`, `null` clears it, and it is not in a plain `GET`:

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
- **A relationship whose only reference has passed requires none**, and neither does one whose references were removed: once the valid number is removed, a new order is made without `projectReference`. An order that named the removed number keeps it.
- **The relationship is the one the order trades under.** For a store that buys on its company's account that is the company's relationship with the supplier: a reference on a relationship of the store's own is not asked of the order, and naming it is the `400` above.
- The member reads under `orders.sales:read` and is written under `orders.sales:write` alone.

**At the till.** A payment method's `requiresProjectReference` makes the till ask for one of the customer's valid references before it takes the payment; a customer without any pays without one. The flag is the till's rule and is not checked by `createPayment`: see [Working with Orders → Payment Methods](orders.md#payment-methods).

See [Resource Patterns → Validity Windows](../resource-patterns.md#validity-windows) for the shared start/end-pair rules.

### Buyer Sub Trade Relationships

A buyer sub trade relationship is "A buyer, such as a store, that orders from a supplier under the trade relationship between its parent company and that supplier, with the customer ID the supplier gives the buyer and the address the buyer's orders are delivered to." It is a collection of its own, `/v1/buyer-sub-trade-relationships`, read under `supply-chains:read` and written under `supply-chains:write`.

| Member | Type | Description |
|--------|------|-------------|
| `parent` | reference | "The trade relationship of the buyer's parent company with the supplier. Required on creation and cannot be changed." |
| `customerAgent` | reference | "The buyer. It cannot have a trade relationship of its own with the parent's supplier. Required on creation and cannot be changed." |
| `customerId` | string | "The ID the supplier gives the buyer, shown on its purchase orders" |
| `deliveryAddress` | address | "The address the buyer's orders from the supplier are delivered to". Written whole |

A plain `GET` holds every member. `POST /v1/buyer-sub-trade-relationships` answers `200`:

```bash
POST /v1/buyer-sub-trade-relationships
[{
  "identifiers": {"com.example.subRelId": "ACME-STORE-12"},
  "parent": {"identifiers": {"com.example.relId": "REL-001"}},
  "customerAgent": {"identifiers": {"com.example.storeId": "STORE-12"}},
  "customerId": "40012",
  "deliveryAddress": {"line1": "Lagergatan 4", "postalCode": "431 37", "cityName": "Mölndal", "countryCode": "SE"}
}]
```

```json
[{
  "@type": "buyer sub trade relationship",
  "identifiers": {"@type": "common identifiers", "key": "babe…", "com.example.subRelId": "ACME-STORE-12"},
  "parent": {
    "@type": "trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "fc91…", "com.example.relId": "REL-001"},
    "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
    "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Chain AB"}
  },
  "customerAgent": {"@type": "store", "identifiers": {…}, "name": "Store 12"},
  "customerId": "40012",
  "deliveryAddress": {"@type": "address", "line1": "Lagergatan 4", "postalCode": "431 37", "cityName": "Mölndal", "countryCode": "SE"}
}]
```

- **It is not a trade relationship.** `/v1/trade-relationships` does not grow, and the buyer's `supplierRelations` stays empty.
- **From the parent** the records are read at `GET /v1/trade-relationships/{id}/subRelationships`, or with `~with(subRelationships)`; they are not in a plain `GET` of the relationship. One element is read and changed at `/v1/trade-relationships/{id}/subRelationships/{subId}`.
- **`subRelationships` is a read-only list:** "The list is read-only: they are created and deleted at /v1/buyer-sub-trade-relationships". A `PUT` of `[]` to the list removes nothing.
- **At the collection** the records filter and sort: `~where(parent/identifiers/com.example.relId=REL-001)`, `~orderBy(customerId)`.
- **`customerId` and `deliveryAddress` are changed by `PATCH`.** A `deliveryAddress` is written whole: the members the body leaves out are gone.
- **A buyer may have a sub relationship under each of several suppliers.**
- **`DELETE /v1/buyer-sub-trade-relationships/{id}`** answers `{"deletedCount": 1, "info": "Deleted 1 items"}`. After it a `GET` at the identifier answers `200` `null` and a `PATCH` is `404`. The buyer and the parent stay.
- **An order placed under a relationship of the store's own reads nothing of the sub relationship.** When no supplier owner reaches the store, a purchase order whose `customer` is the store makes a trade relationship between the supplier and the store itself. The order's `relationship` is that one, its `deliveryAddresses` is empty, and its delivery policies are those of the store's own relationship (`LeaveOpen` and `Accept` on a new one), whatever the company's relationship has.
- **An order placed under the company's relationship reads the sub relationship's `deliveryAddress`.** A supplier owner reaches the store when `supplierOwner` is set on `/v1/config/root-trade-relationship` and the store's parents end at the root organization: the store's `owner`, that company's `parent`, up to the agent of `GET /v1/root-organization`. A purchase order whose `customer` is the store is then placed under the relationship between the supplier and the owner and makes none for the store. The order's `relationship` is the owner's, its `buyers` is the store, its `deliveryAddresses` holds the `deliveryAddress` of the store's sub relationship (`[]` when the store has none), and its delivery policies are those of the owner's relationship. A store whose company reads `"parent": null` is not reached. See [Working with Purchasing → What a New Purchase Order Takes, and from Where](purchasing.md#what-a-new-purchase-order-takes-and-from-where).

| Request | Answer |
|---|---|
| No `parent`, or one that is not stored | `400` `A buyer sub trade relationship needs a parent: name an existing trade relationship in "parent".` |
| No `customerAgent`, or one that is not stored | `400` `A buyer sub trade relationship needs a customer: name an existing agent in "customerAgent".` |
| A buyer that has a trade relationship of its own with the supplier, or the customer of the parent itself | `409` `The customer already has a trade relationship of its own with this supplier.` |
| A write under its identifier with another `parent` or `customerAgent` | `409` `The parent and the customer of a buyer sub trade relationship cannot be changed.` |

### Contact Persons

A contact person relationship is "A person who is a contact of an organization, with the person's title and role there. An organization has at most one primary contact. Deleting the relationship keeps the person." The collection is `/v1/contact-person-relationships`, read under `supply-chains:read` and written under `supply-chains:write`.

| Member | Type | Description |
|--------|------|-------------|
| `organization` | reference | A company or a store that exists. Required on creation, and cannot be changed |
| `contactPerson` | reference | A person that exists, named by an identifier, or a person the body describes, who is created with the names and contact methods given. Required on creation, and cannot be changed |
| `title` | string | "The person's title at the organization, e.g. 'Purchasing manager'". `null` clears it |
| `description` | string | "A free-text description of the contact, e.g. what the person handles". `null` clears it |
| `primary` | boolean | "Whether the person is the organization's primary contact. Setting it takes the mark from the organization's other contacts." `false` or `null` removes it |

A plain `GET` holds every member. `POST /v1/contact-person-relationships` answers `200`:

```bash
POST /v1/contact-person-relationships
[{
  "identifiers": {"com.example.contactId": "ACME-JANE"},
  "organization": {"identifiers": {"com.example.companyId": "ACME"}},
  "contactPerson": {
    "@type": "person",
    "identifiers": {"com.example.personId": "JANE"},
    "givenName": "Jane",
    "familyName": "Smith",
    "contactMethods": {"email": "jane@acme.example", "workPhone": "+4681234567"}
  },
  "title": "Key account manager",
  "description": "Handles clothing",
  "primary": true
}]
```

```json
[{
  "@type": "contact person relationship",
  "identifiers": {"@type": "common identifiers", "key": "bff7…", "com.example.contactId": "ACME-JANE"},
  "organization": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
  "contactPerson": {"@type": "person", "identifiers": {…}, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith"},
  "title": "Key account manager",
  "description": "Handles clothing",
  "primary": true
}]
```

- **Name a person that exists, or describe the person whole.** An identifier in `contactPerson` that names nobody creates a person with no name.
- **From the organization** the contacts are read whole at `GET /v1/companies/{id}/contactPersons` (a store has the same list), or with `~just(contactPersons)`; they are not in a plain `GET` of the organization. One element is read and changed at `/v1/companies/{id}/contactPersons/{contactId}`.
- **`contactPersons` is a read-only list:** "The list is read-only: they are created and deleted at /v1/contact-person-relationships". A `PATCH` of the organization with `"contactPersons": []` removes nothing.
- **The list needs `supply-chains:read`.** It reads `[]` under a key that reaches the organization without that scope, so an empty list is not proof that the organization has no contacts.
- **At the collection** the contacts filter by either side: `~where(organization/identifiers/com.example.companyId=ACME)`, `~where(contactPerson/identifiers/com.example.personId=JANE)`.
- **Trade relationships read the same contacts.** A relationship's `primarySupplierContact` is the primary contact of its supplier, also when its own `supplierContacts` is empty, and a new order takes that person as its `supplierContactPerson`.
- **`DELETE /v1/contact-person-relationships/{id}`** answers `{"deletedCount": 1, "info": "Deleted 1 items"}`. After it a `GET` at the identifier answers `200` `null`. The person stays, and so do the person's contacts at other organizations.

| Request | Answer |
|---|---|
| No `organization`, one that is not stored, or a person | `400` `A contact person relationship needs an organization: name an existing company or store in "organization".` |
| No `contactPerson` | `400` `A contact person relationship needs a contact person: name a person in "contactPerson".` |
| A write under its identifier with another `organization` or `contactPerson` | `409` `The organization and the contact person of a contact person relationship cannot be changed.` |

Under `supply-chains:read` a `POST` of a new contact answers `400` `Found no matching 'contact person relationship' using this index. Check identifiers.` It reads as a wrong identifier and is the missing write scope.

---

## Agent Finder

The agent finder provides heuristic lookup across agent types. It looks up by `email`, `phone` and `nationalId`, and by `search`, a text that finds an agent by its name, its email address, its phone number or the value of an identifier; `givenName` and `familyName` only narrow what `email`, `phone` or `nationalId` found. It answers under `supply-chains:write`: under `supply-chains:read` or `customers:read` alone it is a `404`, as `/v1/agents` is. The rules every finder follows — an empty filter answers everything, a filter of nulls nothing, a call without a body is a `400` — are in [Resource Patterns → Finders](../resource-patterns.md#finders).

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
{"nationalId": "198506151239"}
```

It finds a person by its `personalNumber` and a company by its `organizationNumber`. The whole text is compared as it is stored: a person whose `personalNumber` reads `198506151239` is not found by `19850615-1239`.

### Find by Search Text

```bash
PUT /v1/agents/@find
{"search": "Doe"}
```

It answers the agents whose name matches the text, people by given or family name and companies by `name`, whatever the case.

### Narrow by Name

A name alone finds nobody: `{"name": "John Doe"}`, `{"givenName": "John"}` and `{"familyName": "Doe"}` each answer an empty `results`. Beside `email`, `phone` or `nationalId`, `givenName` and `familyName` narrow what that member found:

```bash
PUT /v1/agents/@find
{"email": "john@example.com", "givenName": "John"}
```

`givenName` and `familyName` are matched by sound (metaphone): `"givenName": "Jon"` finds John Doe as well, and `"givenName": "Mary"` finds nobody. `name` narrows a company in the same way, by the sound of the name it stores: beside the email address of Acme Corporation, `"name": "Acme Corporation"` and `"name": "Acme Corporashun"` find the company, and `"name": "Nordic Industries"` finds nobody. A person is not found with `name`, with its full name either: `{"email": "john@example.com", "name": "John Doe"}` answers an empty `results`. Narrow a person with `givenName` and `familyName`. To find agents by name without an email, phone number or national ID, send the name in `search`: `PUT /v1/agents/@find` with `{"search": "Doe"}` answers the agents whose name matches the text, people by given or family name and companies by `name`, whatever the case. Or filter the collection: `GET /v1/people~where(familyName=Doe)`.

### What Finds Nobody, and What Finds Everybody

Leave a member out when it has no value. `{"email": null}` answers nobody, while `{}` answers every agent the caller's scopes reach:

```bash
PUT /v1/agents/@find/results
{"email": null}
# 200 []
```

### Finder Response

The finder returns an object with `modifiedTag` and `results`. On this finder `modifiedTag` is the time of the call, also when nobody is found. It is not a tag to pull agents by: sent back beside another member it filters nothing, and sent back alone (`{"modifiedTag": "2026-12-22T15:47:07.864Z"}`) the finder answers no agent.

```json
{
  "@type": "agent finder results",
  "modifiedTag": "2026-12-22T15:47:07.864Z",
  "results": [
    {
      "@type": "person",
      "identifiers": {"@type": "common identifiers", "key": "...", "com.example.customerId": "CUST-001"},
      "fullName": "John Doe",
      "givenName": "John",
      "familyName": "Doe"
    }
  ]
}
```

### Navigate Finder Results

```bash
# The whole answer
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

Scopes are unchanged: `supply-chains:write` to write; `supply-chains:read` or `customers:read` to read (a `PATCH` under a read scope answers `200` and changes nothing). `customers:read` reads the groups whose `owner` is the organization of the key: a key bound to no organization reads `[]` there, and its `PATCH` of a group is a `404`.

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
  "contactMethods": {"email": "pelle@example.com", "mobilePhone": "+46712345678"}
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

# Get all trade relationships with groups expanded
GET /v1/trade-relationships~with(groups)~take(50)

# The trade relationships that are in one group: the filter runs on the server
GET /v1/trade-relationships~where(groups~any(identifiers/com.example.groupId=EMPLOYEE-GROUP))~with(groups)~take(50)

# Get group with members expanded
GET /v1/customer-groups/com.example.groupId=EMPLOYEE-GROUP~with(members)

# List all customer groups owned by a company
GET /v1/companies/com.example.companyId=OUR-COMPANY/customerGroups
```

> **Note:** Posting to `/v1/people/{id}/customerGroups` sets the person as the group's **owner**, which is typically used for B2B scenarios where a company owns customer groups for their own customers. This does NOT add the person as a member.

#### Using Customer Groups in Discount Rules

Customer groups are referenced in discount rules via the **`buyer` condition**. When a customer group is included in a discount rule's `buyer.include`, the discount applies to orders where the buyer belongs to that group.

What must exist: the group `com.example.groupId=EMPLOYEE-GROUP` (made above) and the product category `com.example.categoryId=apparel`. A category identifier that nothing holds is not refused: the rule is created (`201`), its `include` reads an entry named `Unnamed product node`, and `/v1/product-categories` has no category with that identifier.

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

> **How it works:** A customer group is an agent, so `buyer.include` takes a customer group's identifiers. When the discount engine evaluates an order, it checks whether the order's buyer agent belongs to any of the included customer groups.

For more discount rule examples with buyer conditions, see [Discount Rules](../../guide/examples/discount-rules.md#example-9-staff-discount-with-floor-price).

#### End-to-End Example: Staff Discount

Complete workflow from creating the customer group to the discount on the employee's order.

What must exist: your company (`com.example.companyId=OUR-COMPANY`), a store of it (`com.example.storeId=store-1`), the product category `com.example.categoryId=fashion-clothes`, and the product `com.example.sku=JACKET-001` assigned to that category (`POST /v1/products/com.example.sku=JACKET-001/categories {"category": {"identifiers": {"com.example.categoryId": "fashion-clothes"}}}`) with a price in SEK.

```bash
# 1. Create the "Employees" customer group
#    (the owner is named by its key here; an external identifier of the company works as well)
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
  "supplierAgent": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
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
  "seller": {"include": [{"identifiers": {"com.example.companyId": "OUR-COMPANY"}}]},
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
  "supplier": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customer": {"identifiers": {"com.example.customerId": "pelle"}},
  "sellers": [{"identifiers": {"com.example.storeId": "store-1"}}],
  "currency": {"identifiers": {"currencyCode": "SEK"}},
  "items": [{"product": {"identifiers": {"com.example.sku": "JACKET-001"}}, "quantity": 1}]
}
# With a price of 1000 the line reads "unitAmountInclVat": "1000", "discountAmountInclVat": "100", "totalAmount": "900".
# A product that is not in the category reads "discountAmountInclVat": "0".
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
  "applicableOnlyTo": ["Person", "Company"]
}

# Assign label to a person
POST /v1/people/com.example.customerId=CUST-001/labels
{"identifiers": {"com.example.labelId": "vip"}}

# Get person's labels
GET /v1/people/com.example.customerId=CUST-001/labels

# Get people with labels expanded
GET /v1/people~with(labels)~take(20)

# The people that carry the label: the filter runs on the server
GET /v1/people~where(labels~any(identifiers/com.example.labelId=vip))~with(labels)~take(20)
```

**Supplier/Company Labels:**

```bash
# Create a label for suppliers
POST /v1/labels
{
  "identifiers": {"com.example.labelId": "preferred-supplier"},
  "title": "Preferred Supplier",
  "color": "#00AA00",
  "applicableOnlyTo": ["Company"]
}

# Assign label to a supplier (companies are at /v1/companies)
POST /v1/companies/com.example.companyId=SUP-001/labels
{"identifiers": {"com.example.labelId": "preferred-supplier"}}

# Get supplier's labels
GET /v1/companies/com.example.companyId=SUP-001/labels

# Get companies with labels expanded
GET /v1/companies~with(labels)~take(20)

# The companies that carry the label: the filter runs on the server
GET /v1/companies~where(labels~any(identifiers/com.example.labelId=preferred-supplier))~with(labels)~take(20)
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

### Orders That Wait for Incoming Goods

Which customer orders wait for goods that are on their way to a store is read from the delivery: a delivery to the store lists the customer orders that wait for its goods in `awaitingCustomerOrders`, each with its `customer`, and the units that go to them in `awaitedProducts`.

```json
GET /v1/deliveries/com.example.deliveryId=GR-3~just(awaitingCustomerOrders,awaitedProducts)
200
{ "@type": "delivery",
  "awaitingCustomerOrders": [ { "@type": "trade order", "identifiers": { "@type": "trade order identifiers", "key": "…", "com.example.orderId": "SO-3" },
                                "customer": { "@type": "company", "identifiers": { … "com.example.companyId": "COMP-001" }, "name": "Café Nova" },
                                "items": [ … ], "status": ["Committed"], … } ],
  "awaitedProducts": [ { "product": { "@type": "reference identifiers", "key": "…", "com.example.sku": "LAMP" }, "quantity": "4" } ] }
```

The read takes `deliveries:read` with `orders.sales:read`. Under those two alone the orders are listed without their `customer`: as on any order, the member is filled only when the key also reaches the customer. The members, and what they read once the delivery is approved, are in [Purchasing → The Customer Orders That Wait for a Delivery](purchasing.md#the-customer-orders-that-wait-for-a-delivery).

---

## Confirmation Attempts

A confirmation attempt is "a record of an attempt to verify something – like confirming an email address, phone number, or identity. Each attempt stores whether it succeeded, the value being verified, and when it happened." The attempts are listed at `/v1/confirmation-attempts`, and those of one agent in the agent's `confirmationAttempts`, which is not in a plain read.

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | object | Namespaced external IDs |
| `success` | boolean | "Indicates whether the confirmation attempt was successful" |
| `holder` | reference | "The agent responsible for this confirmation attempt" |
| `valueType` | string | "Specifies the type of value being confirmed", such as `email` or `phone` |
| `value` | string | "The value of the identifier that is being confirmed" |
| `timestamp` | date-time | "The date and time when the confirmation attempt occurred" |

The collection answers under `supply-chains:read` and is written under `supply-chains:write`. Under `customers:read` alone it answers `404`. A `PATCH` under `supply-chains:read` alone answers `200` and changes nothing.

```bash
# Record an attempt
POST /v1/confirmation-attempts
{
  "identifiers": {"com.example.attemptId": "ATT-001"},
  "valueType": "phone",
  "value": "+46701234567",
  "success": false,
  "holder": {"identifiers": {"com.example.customerId": "CUST-001"}},
  "timestamp": "2026-12-22T10:30:00Z"
}
# -> 201 {"@type": "confirmation attempt", "identifiers": {…, "com.example.attemptId": "ATT-001"}, "success": false,
#         "holder": {"@type": "person", "identifiers": {…, "com.example.customerId": "CUST-001"}, "fullName": "John Doe", "givenName": "John", "familyName": "Doe"},
#         "valueType": "phone", "value": "+46701234567", "timestamp": "2026-12-22T10:30:00.000Z"}

# The attempts of one person
GET /v1/people/com.example.customerId=CUST-001/confirmationAttempts
# -> [{"@type": "confirmation attempt", "identifiers": {…, "com.example.attemptId": "ATT-001"}, "success": false, "holder": {…}, "valueType": "phone", "value": "+46701234567", "timestamp": "2026-12-22T10:30:00.000Z"}]

# Change one
PATCH /v1/confirmation-attempts/com.example.attemptId=ATT-001
{"success": true}

GET /v1/confirmation-attempts/com.example.attemptId=ATT-001~just(success)
# -> {"@type": "confirmation attempt", "success": true}
```

`DELETE` removes an attempt: it answers `{"deletedCount": 1, "info": "Deleted 1 items"}`, and a `GET` of the attempt then answers `200` `null`.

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
| 400 | Invalid identifier format | Use `com.example.<name>` |
| 400 | Invalid phone format | Include country code (+46...) |
| 400 | Invalid country code | Use ISO 3166-1 alpha-2 |
| 404 | A `PATCH` at an identifier no agent has | Read first: a `GET` there answers `200` `null` |
| 409 | A `POST` of one object whose identifier exists | Send it in a list, or `PUT` it at its address ([one object or a list](../overview.md#a-post-of-one-object-creates-a-post-of-a-list-creates-or-updates)) |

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

4. **Stores use `owner`, companies use `parent`:**
   ```bash
   # WRONG - on a store `parent` is not a member: the write answers 200 and links nothing
   {"parent": {"identifiers": {"com.example.companyId": "..."}}}

   # RIGHT - by external identifier or by database key
   {"owner": {"identifiers": {"com.example.companyId": "..."}}}
   {"owner": {"identifiers": {"key": "<database-key>"}}}
   {"parent": {"identifiers": {"key": "<database-key>"}}}
   ```

### Preconditions

- A referenced agent (owner, parent, supplier, customer) need not exist: an external identifier that no agent holds is not refused, and an agent with that identifier is created (see [Owner vs Parent](#owner-vs-parent)). Read the reference back after the write
- A `defaultCurrency` whose code no currency has is not refused: the relationship is created (`201`) and so is a currency with only its code, which a `DELETE` does not remove (`200`, `deletedCount` `0`). Check the code at `/v1/currencies` before the write
- A label need not exist before assignment: `POST /v1/people/{id}/labels` with an identifier that no label holds answers `201` and creates a label without a title
- A person or a company without a name is created as it is sent: no name member is required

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

What must exist: your own company, here `com.example.companyId=OUR-COMPANY`. A `supplierAgent` whose identifier no agent has is not refused: an agent without a name is made and related to the customer.

```bash
POST /v1/trade-relationships
{
  "identifiers": {"com.example.relId": "REL-YOUR-ID"},
  "supplierAgent": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
  "customerAgent": {"identifiers": {"com.example.customerId": "YOUR-ID"}},
  "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}}
}
```

### Phase 4: Assign Groups/Labels

**Checkpoint:** Segmentation applied

The group and the label are made before they are assigned: an assignment that names a group or a label nothing holds is not refused (`201`) and makes a customer group without name and owner, or a label without a title. The group `VIP-CUSTOMERS` is the one made under [Customer Groups](#customer-groups).

```bash
# Assign customer to group via their trade relationship
# (Customer group membership is on trade relationships, not directly on agents)
POST /v1/trade-relationships/com.example.relId=REL-YOUR-ID/groups
{"identifiers": {"com.example.groupId": "VIP-CUSTOMERS"}}

# Create the label with its title
POST /v1/labels
{
  "identifiers": {"com.example.labelId": "new-customer"},
  "title": "New Customer",
  "applicableOnlyTo": ["Person"]
}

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
    "email": "orders@nordicretailers.example",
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
    "email": "erik.johansson@nordicretailers.example",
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
  "customerId": "WS-001"
}
```

### Step 4: Assign Wholesale Group

The group `WHOLESALE-BUYERS` is the one made under [Customer Groups](#customer-groups): a group identifier that nothing holds creates a customer group with that identifier, no name and no owner.

```bash
# Assign to wholesale customer group via the trade relationship (for pricing)
# Customer group membership is managed via trade relationships, not agent collections
POST /v1/trade-relationships/com.example.relId=REL-WS001/groups
{"identifiers": {"com.example.groupId": "WHOLESALE-BUYERS"}}

# Create the label with its title
POST /v1/labels
{
  "identifiers": {"com.example.labelId": "verified-business"},
  "title": "Verified Business",
  "applicableOnlyTo": ["Company"]
}

# Assign label directly to the company
POST /v1/companies/com.example.companyId=WHOLESALE-001/labels
{"identifiers": {"com.example.labelId": "verified-business"}}
```

### Step 5: Create Wholesale Prices

```bash
# Create wholesale price for products
# sellers, buyers, from and to are all optional: a price without sellers reads "sellers": [],
# without buyers "buyers": [], and without from/to it has no bounds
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

> **Note:** If `buyers` is omitted or empty `[]`, the price applies to all buyers. A price without `from`/`to` is always valid. The example above explicitly sets these for clarity.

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

The order does not copy the company's `invoice` and `delivery` addresses. Without addresses in the body it reads `deliveryAddresses` with the company's `main` address and `invoiceAddresses` `[]`. To ship to the dock and invoice the finance department, send both in the order: `"deliveryAddresses": [{"line1": "Warehouse Dock 3", "postalCode": "41252", "cityName": "Göteborg", "countryCode": "SE"}], "invoiceAddresses": [{"line1": "Box 500, Finance Department", "postalCode": "41251", "cityName": "Göteborg", "countryCode": "SE"}]`.

### Final Verification

```bash
# Verify complete customer setup
GET /v1/companies/com.example.companyId=WHOLESALE-001~with(addresses,contactMethods,labels,supplierRelations)

# Check relationship with group membership
GET /v1/trade-relationships/com.example.relId=REL-WS001~with(supplierAgent,customerAgent,groups)

# Get prices with buyers expanded
GET /v1/prices~with(buyers)~take(10)

# The prices that have one buyer: the filter runs on the server
GET /v1/prices~where(buyers~any(identifiers/com.example.companyId=WHOLESALE-001))~with(buyers)~take(10)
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

   # RIGHT - PUT (POST answers the same) with email, phone, nationalId or search
   PUT /v1/agents/@find
   {"email": "..."}
   ```

2. **Query params and operators can be mixed:**
   Query parameters are normalized into operators in canonical order: `format → where → orderBy → fields → skip → take → simpleJust`. Mixing is supported:
   ```bash
   # Both of these are valid and produce the same result:
   GET /v1/people~orderBy(name)?limit=10
   GET /v1/people~orderBy(name)~take(10)

   # The system normalizes query params after path operators
   ```

The four rules of [Validation Rules](#validation-rules) apply.

### Common Mistakes

| Mistake | Result | Fix |
|---------|--------|-----|
| `contactPoints` instead of `contactMethods` | Field ignored | Use `contactMethods` |
| Phone without `+` and country code (`0701234567`) | `400` `failed coercion` at `/contactMethods/mobilePhone`, `The input value was not a valid phone number`; nothing is stored | Include `+` and country code |
| `parent` on store | `200`, nothing linked | Use `owner` for stores |
| Bare identifier keys | `400` `failed coercion` for most bare keys; `id`, `url` and `code` are accepted (`201` for a `POST` of one object, `200` for a list), drop the identifier and make a new object on every repeat | Use `com.example.<name>` |
| GET for agent finder | `200` `null`, and the finder is not called | Call it with `PUT`, `PATCH` or `POST` and a body ([Methods and Actions](../methods-and-actions.md#calling-a-method)) |
| Agent finder called without a body | `400` `no request body` | Send a body; `{}` answers every agent |

### Address Considerations

- All address fields are stored as provided (no normalization)
- Every address member is optional; an address with only `countryCode` is a real address, and the one that places a supplier in a VAT area. `nationality` plays no part in that
- Country code validation uses ISO 3166-1 alpha-2 (an empty string is `400 failed coercion`)
- Postal code format is not validated (varies by country)
- An address whose every member is empty reads as `null`

### GDPR Considerations

**The export.** A person's `gdprExportData` "Answers everything CommerceOS holds about the person, as the back office's "GDPR Export" does: name, identifiers, addresses, trade relationships and consents, and the person's orders, payments, shipments and receipts. Invoked with `true`. For another person than the caller's own, the key needs a scope that reads orders, payments, shipments and receipts too." It is run by writing `true` to it, and stores nothing. `PATCH /v1/people/com.example.customerId=CUST-001/gdprExportData` with the body `true` answers `200` (a `PUT` and a `POST` answer the same):

```json
{
  "name": "Karin Kund",
  "nationalIds": [],
  "nationalities": [],
  "emailAddresses": ["karin@example.com"],
  "phoneNumbers": ["+46701234567"],
  "postalAddresses": ["SE\u001b\u001b11143\u001bStockholm\u001bKungsgatan 1\u001b"],
  "relationships": [
    {"supplier": "Chain AB", "consents": {"membershipTerms": true, "promotionalMaterial": false}, "from": "2026-12-22T02:13:40.295Z", "to": "+275760-09-13T00:00:00.000Z"}
  ],
  "orders": [
    {"suppliersId": "<number>", "timestamp": "2026-12-22T02:13:40.323Z", "customer": "Karin Kund", "supplier": "Chain AB", "currency": "SEK", "total": "0",
     "items": [{"name": "Widget", "quantity": "1", "totalAmount": "0", "vatPercentage": "0", …}]}
  ],
  "payments": [],
  "shipments": [],
  "receipts": []
}
```

- **The export is one object, and its parties are names, not references.** The relationships are those where the person is the customer; the orders, payments, shipments and receipts are those where the person is either party. An open end reads `+275760-09-13T00:00:00.000Z`, not `null`.
- **A postal address is one string, without its role.** Its parts are separated by the control character U+001B (`\u001b` in the JSON): country, region, postal code, city, line 1, line 2. A part the address does not have is empty. Split the string at that character before the export is shown to anyone.
- **Two members of an order line do not read as values.** `unitAmount` reads `"+"`, and `status` reads an object that names no status. Take a line's figures from `quantity` and `totalAmount`.
- **A receipt and a payment of the export do not read as figures.** A receipt holds `receiptId`, `timestamp` and `total` as values. Its `currency` reads an object, not a currency code, and of each of its lines only `name` reads: `quantity`, `unitAmount`, `totalAmount` and `vatPercentage` read `"+"`. A payment holds `processorsId`, `payeesId`, `payer`, `payee` and `method`, and each of its transactions holds `id`, `timestamp` and `actions`; a transaction's `amount` reads `"+"` and its `currency` reads an object. Read the figures of a receipt at `GET /v1/receipts/receiptID=<receiptId>~with(currencyCode)`: its lines hold `quantity`, `unitAmount`, `totalAmount` and `vatPercentage`, and the receipt holds `currencyCode`. Read those of a payment in that receipt's `payments` (the entry whose `identifiers.transactionId` is the transaction's `id`, with `amount` and `currencyCode`), or at `GET /v1/payment-orders/payeesId=<payeesId>`, which answers the payment order with `limitAmount` and `currency`. `/v1/payment-orders/processorsId=<processorsId>` answers `404`.
- **It is answered to a write of `true` only.** `false`, `null` and a `GET` of the member answer `200` `null`, `~just(gdprExportData)` reads `null`, and the member is not in `~withAll`. A `PATCH` of the person with `{"gdprExportData": true}` answers the person, not the export.
- **The same member is at `/v1/agents/{id}/gdprExportData` for a person**, at `…/customerAgent/gdprExportData` of a trade relationship (through `/v1/trade-relationships` under `supply-chains:read`, or `/v1/customers` under `customers:read`), and at `/v1/me/gdprExportData` for the caller's own person, which needs the scope `me` alone. A company has no such member (`404`).
- **The key needs the scope that reaches the person and one scope of each of four families:** `orders.sales:read` (or `:write`), `orders.payments:read` (or `:write`), `logistics:read` (or `:write`), and `retail:read` (or `retail:write`, `receipts:write`).

| Request | Answer |
|---|---|
| A key that lacks one of the four families | `403` `You are not authorized to perform this action.`, `details` `The export holds the person's orders, payments, shipments and receipts. The key needs a scope that reads each of them.` `authorizedScopes` names the families the key lacks: `["orders.sales:read","orders.payments:read","logistics:read","retail:read"]` when it holds none |
| A person erased with `gdprForgotten` | `409` `A forgotten person has no data to export.` |
| A body that is no boolean (`"yes"`) | `400` `failed coercion`, target type `person GDPR export or boolean` |
| A person that is not there | `404` |

**The erasure.**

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
| `PATCH /v1/people/{key} {"gdprForgotten": true}` | `200`; the person now reads `givenName "GDPR"`, `familyName "Forgotten"`, `fullName "GDPR Forgotten"`, `contactMethods.email` `null`, `emailAddresses` `[]`, `gdprForgotten true` |
| the same `PATCH` again | `200`, unchanged |
| `PATCH /v1/people/{key} {"gdprForgotten": false}` | `200`, and the flag still reads `true` — erasure cannot be undone |
| `GET /v1/companies~just(gdprForgotten)` | `null`: the member exists on people only |

Erasure also clears the national ID, nationality, every email address, phone number and postal address, removes the person's user login, and removes the person's confirmation attempts. It is **refused silently** when the person takes part in any trade order whose status is anything other than only `New` or only `Unreserved`: the `PATCH` answers `200` and the flag reads `false` afterwards. An approved, fulfilled or cancelled order blocks it for good. Read `gdprForgotten` back; a `200` alone does not mean the person was erased.

---

## Related Guides

- [Discount Rules](../../guide/examples/discount-rules.md) - Using customer groups in discount rules (buyer condition)
- [Products](products.md) - Product catalog
- [Assortments](assortments.md) - Which assortment a store or company uses, assortment contexts per owner
- [Prices](prices.md) - Buyer-specific pricing
- [Orders](orders.md) - Customer/supplier in trade orders
- [Supplier Compliance](supplier-compliance.md) - Manufacturer relationships, certification standards, certifications and site audits
- [Suppliers End to End](../../guide/examples/suppliers.md) - One story, request by request: a supplier with its contact lists, contact person and trade relationship, its factory with a certification and a site audit, a trade restriction, the first purchase orders, and a chain's stores under the company's relationship
- [Answering a GDPR Access Request](../../guide/gdpr-access-request.md) - One story, request by request: the scopes, finding the customer, the export and its parts, and a person's own export at `/v1/me`
- [Stock](stock.md) - Agent stock roots
- [Receipts](../receipts.md) - Transaction history
