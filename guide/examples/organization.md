# Organization Examples

Curl examples for agents, people, companies, and stores.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> `com.heads.id=ourcompany` stands for your own company. Read its identifiers with
> `GET /v1/company~just(identifiers,name)` and use one of them. The read takes `org:read` and answers
> the company the key is bound to. A key bound to a store, or to no organization, reads `null` there,
> and a store's key does not read its company at `GET /v1/store` either: the identifier then comes from
> whoever holds a key bound to the company.
> `com.heads.id=store1` stands for one of your stores: list them with `GET /v1/stores~just(identifiers,name)`.

> **See also:** [Examples Index](../examples.md) | [Reference Documentation](../../reference/)

---

## People

```bash
# List all people
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people"

# Get person by external ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.customerId=CUST-001"

# Get person with addresses included
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.customerId=CUST-001~with(addresses)"

# The relationships in which the person is the customer: supplierRelations.
# customerRelations holds those in which the person is the supplier, [] for a customer
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.customerId=CUST-001/supplierRelations"

# The currency the person keeps their books in: their own preferredCurrency, else null (a person has no organization above)
# Read-only, not in a plain read
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.customerId=CUST-001~with(functionalCurrency,preferredCurrency)"
# …, "functionalCurrency": null, "preferredCurrency": null

# Create a person (fullName is auto-derived from givenName + familyName)
# personalNumber is optional but recommended for Swedish/Nordic contexts
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/people" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.customerId": "CUST-001"},
    "givenName": "John",
    "familyName": "Doe"
  }'

# Create person with full details
# fullName will be auto-computed as "Jane Smith" from givenName + familyName
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/people" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.customerId": "CUST-002"},
    "givenName": "Jane",
    "familyName": "Smith",
    "personalNumber": "199001011234",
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
  }'

# Update person (partial)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.customerId=CUST-001" \
  -H "Content-Type: application/json" \
  -d '{"familyName": "Doe-Smith"}'

# A person is not deleted: the DELETE answers 200 {"deletedCount": 0, "info": "Nothing happened"} and the person reads as before
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/people/com.example.customerId=CUST-001"
```

---

## Companies

```bash
# List all companies the tenant knows, suppliers and customers among them. The scope is
# supply-chains:write; under a key without it the address answers 404.
# Your own company: GET /v1/company
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies"

# Get company by external ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany"

# Get company with supplier relations
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany~with(supplierRelations)"

# Get company's assortment (every product node it offers)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/assortment"

# Get company's assortment roots (every product node with its own entry in the assortment, not only categories)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/assortmentRoots"

# Create a company. One that acts for the tenant also sends "parent": see The Root Organization below
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.companyId": "COMP-001"},
    "name": "Acme Corporation",
    "organizationNumber": "556123-4567"
  }'

# A supplier abroad with no street address: an address with only countryCode is a real address.
# Every address member is optional; this is what places the supplier in a VAT area
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.supplierId": "SUP-SE-001"},
    "name": "Nordic Textiles AB",
    "addresses": {"main": {"countryCode": "SE"}}
  }'
# "addresses": {"@type": "agent addresses", "main": {"@type": "address", "countryCode": "SE"}}

# Find companies by the country of their main address (the value unquoted)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies~where(addresses/main/countryCode=SE)~just(identifiers,name)"

# Attach a document to a company: a certificate with an expiry, marked as checked.
# attachments holds files; accessControl is Public unless set (Signed: a link that expires after a day; Private: no link)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.supplierId=SUP-SE-001/attachments" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.fileId": "SUP-SE-001-iso-9001"}, "name": "iso-9001.pdf",
        "data": "data:application/pdf;base64,JVBERi0xLjQK…", "expiresAt": "2027-12-31T00:00:00Z", "verified": true}]'
# [{"@type": "file", "identifiers": {…}, "name": "iso-9001.pdf", "mediaType": "application/pdf",
#   "contentUrl": "https://example.app.heads.com/files/42a9e810877335d3b5cd8b5e0423b65c"}]

# The rest of the file's members; verifiedAt was recorded when verified was set
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.supplierId=SUP-SE-001/attachments~withAll"
# …, "accessControl": "Public", "expiresAt": "2027-12-31T00:00:00.000Z", "verified": true, "verifiedAt": "2026-10-15T23:04:27.905Z"

# Remove it. A file nothing holds any more is deleted, and its identifier is free again
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.supplierId=SUP-SE-001/attachments/com.example.fileId=SUP-SE-001-iso-9001"

# Create company with parent (subsidiary)
# The parent is named by external identifier or by database key (identifiers.key)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.companyId": "COMP-002"},
    "name": "Acme Subsidiary",
    "parent": {"identifiers": {"com.example.companyId": "COMP-001"}}
  }'
# Read the response back: "parent" must name COMP-001. A reference that matches nothing
# is not refused; it creates a nameless agent and hangs the company under it.

# Update company
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=COMP-001" \
  -H "Content-Type: application/json" \
  -d '{"name": "Acme Corp International"}'
```

---

## The Root Organization

The root organization is one agent at the top of the tenant's organization. A company that acts for the tenant owns stores, buys from suppliers and holds cash, and it names the root organization as its `parent`. A supplier or a customer is a company without `parent`. The root organization's name is the one the tenant's setup gave it, `System` in the answers below: find it at its address, not by name.

```bash
# Read the root organization. The scope is admin; under a key without it the address answers 404
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/root-organization"
# {"@type": "agent", "identifiers": {"@type": "common identifiers", "key": "<root key>", …}, "name": "System"}

# Its key alone
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/root-organization/identifiers/key"
# "<root key>"

# Create a company under it. The root organization is named by its key
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.companyId": "NORDIC-HOME"},
    "name": "Nordic Home AB",
    "parent": {"identifiers": {"key": "<root key>"}}
  }'
# 201
# {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB",
#  "parent": {"@type": "agent", "identifiers": {…}, "name": "System"}}

# parent is in the answer to the write and not in a plain read: ask for it
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=NORDIC-HOME~with(parent)"
# {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB",
#  "parent": {"@type": "agent", "identifiers": {…}, "name": "System"}}

# A company created without parent reads "parent": null
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=COMP-001~just(name,parent)"
# {"@type": "company", "name": "Acme Corporation", "parent": null}

# Put an existing company under the root organization
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=COMP-001" \
  -H "Content-Type: application/json" \
  -d '{"parent": {"identifiers": {"key": "<root key>"}}}'
# 200, the company with its "parent". {"parent": null} takes it out again

# The companies under the root organization
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies~where(parent/identifiers/key=<root key>)~just(name)"
# [{"@type": "company", "name": "Nordic Home AB"}, …]
```

A company that reads `"parent": null` is outside the organization, and so are its stores and the companies below it:

- **The supplier owner does not reach its stores.** A store's purchase order is placed under a trade relationship between the supplier and the store, not under the company's. See [A store's order under the company's relationship](suppliers.md#a-stores-order-under-the-companys-relationship).
- **A cash transfer refuses the company and its stores as owner.** The answer is `400` `Invalid sourceOwner — must match exactly one existing organization node.`, or the same for `destinationOwner`. With the root organization as the company's `parent` the same request answers `200`. See [gotcha 143](../../reference/common-gotchas.md#143-a-cash-transfers-owner-must-be-under-the-root-organization).
- **The tenant-wide assortment default does not reach it.** See [Working with Assortments](../../reference/working-with/assortments.md#organization-first).

The `parent` does not decide what a key reads. `org:read` reaches the organization of the key's `node`: a key whose node is the company reads the company's stores with or without a `parent`, and a key whose node is the root organization reads no store. Give a key the company as its node. See [gotcha 140](../../reference/common-gotchas.md#140-orgread-on-a-key-without-a-node-reaches-no-store).

---

## Stores

```bash
# List all stores
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores"

# Get store by external ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.heads.id=store1"

# Get store with opening hours
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.heads.id=store1~with(openingHours)"

# Get the assortment the store uses (products it carries).
# Most stores use their company's assortment: read it through assortmentOwner.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.heads.id=store1/assortmentOwner/assortment"

# Which assortment does the store use? null = its own; then read /stores/{id}/assortment instead
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.heads.id=store1~with(assortmentOwner)"

# The store's own entries only. [] for a store that uses its company's assortment
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.heads.id=store1/assortment"

# Get store's stock roots (warehouses/stock places)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.heads.id=store1/stockRoots"

# The currency the store keeps its books in: its own preferredCurrency, else the nearest one up the
# organization (the store's owner, then the company's parent), else null. Read-only; change it through preferredCurrency
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.heads.id=store1~with(functionalCurrency,preferredCurrency,owner)"
# …, "functionalCurrency": {"@type": "currency", "identifiers": {…, "currencyCode": "SEK"}}, …

# Create a store (uses "owner" not "parent" for ownership relationship)
# The owner is named by external identifier or by database key (identifiers.key).
# A store created without "owner" is outside the organization and uses its own assortment.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.storeId": "STORE-001"},
    "name": "Downtown Store",
    "owner": {"identifiers": {"com.heads.id": "ourcompany"}},
    "addresses": {
      "main": {
        "line1": "Drottninggatan 50",
        "postalCode": "11121",
        "cityName": "Stockholm",
        "countryCode": "SE"
      }
    }
  }'

# Create store with organization number
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stores" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.storeId": "STORE-002"},
    "name": "Mall Store",
    "owner": {"identifiers": {"com.heads.id": "ourcompany"}},
    "organizationNumber": "556789-0123"
  }'

# Update store
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=STORE-001" \
  -H "Content-Type: application/json" \
  -d '{"name": "Downtown Flagship Store"}'
```

---

## Generic Agents

```bash
# List all agents (people, companies, stores combined)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents"

# Agents of one type: read the typed collection. @type cannot be filtered on
# (~where(@type=person) answers 200 [] whatever the data holds).
# A customer group is an agent too, and reads with "@type": "customer group"
# (the three typed collections take supply-chains:write; /v1/stores is listed under org:read too)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/people"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.example.groupId=wholesale~just(identifiers,name,memberMoniker)"
# {"@type": "customer group", "identifiers": {…}, "name": "Wholesale", "memberMoniker": "Wholesaler"}

# Get agent by database key
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/key=abc123def456"

# Get agent's addresses
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.heads.id=ourcompany/addresses"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.heads.id=ourcompany/addresses/main"

# Get agent's contact methods
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.heads.id=ourcompany/contactMethods"

# Get agent's labels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.heads.id=ourcompany/labels"

# Get agent's attachments (contracts, certificates); the same files as under /companies/{id}/attachments
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.heads.id=ourcompany/attachments"

# The currency any agent keeps its books in (people, companies, stores, systems, /v1/me and /v1/us)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/agents/com.heads.id=ourcompany/functionalCurrency"
```

---

## Notes

- **Store Owner**: Stores use `owner` (not `parent`) to reference the owning company
- **Company Parent**: Companies use `parent` to reference a parent company (for subsidiary relationships)
- **External IDs**: Use reverse domain notation for namespacing (e.g., `com.example.customerId`)
- **Person fullName**: The `fullName` field is auto-derived from `givenName` + `familyName`. When both are set, `fullName = "${givenName} ${familyName}"`. When setting a person, you typically provide `givenName` and `familyName`; `fullName` is computed automatically.
- **Person personalNumber**: Optional field for personal identification numbers (e.g., Swedish personnummer). Not required for creation, but useful for identification in Nordic contexts.
- **`functionalCurrency`**: read-only on every agent, not in a plain read (`~with(functionalCurrency)` or `/functionalCurrency`). "The currency the agent keeps its books in: its own `preferredCurrency`, else the nearest one up its organization (a store's `owner`, a company's `parent`); null when none is set. Change it through `preferredCurrency`." A write to it answers `200` and changes nothing.
- **Addresses**: every member of an address is optional, and nothing is validated beyond `countryCode` being an ISO 3166-1 alpha-2 code (an empty string is `400 failed coercion`). An address reads back with the members it has, so `{"countryCode": "SE"}` reads as `{"@type": "address", "countryCode": "SE"}`, is found by `~where(addresses/main/countryCode=SE)`, and places a supplier in a VAT area (see [Working with VAT](../../reference/working-with/vat.md#the-model-in-brief)). An address whose every member is empty reads as no address (`null`).
- **Attachments**: `attachments` on any agent holds files (`name`, `mediaType`, `data`, `accessControl`, `contentUrl`, `expiresAt`, `verified`, `verifiedAt`); a file nothing holds any more is deleted, and a `GET` of its old `contentUrl` answers `500`, a `Signed` link still inside its day included. Scopes `media:read` / `media:write`, beside the scope that reaches the agent. The members are described under [Products → Files](../../reference/working-with/products.md#files).

### Relationship Setters (parent/owner)

`parent` on a company and `owner` on a store take a reference by **external identifier or by database key** (`identifiers.key`):

```json
{"parent": {"identifiers": {"com.example.companyId": "COMP-001"}}}
```

```json
{"owner": {"identifiers": {"key": "<database key of the company>"}}}
```

- **Read the response back.** A reference whose identifier matches nothing is not refused: the write answers as any other (`201` for a `POST` that creates), a nameless agent is created, and the company or store hangs under it. The response then shows a `parent` or `owner` without a name
- The database key of a company is read with `GET /v1/companies/com.example.companyId=COMP-001/identifiers/key`, which answers it as a JSON string
- The top company's `parent` is the root organization (`GET /v1/root-organization`; see [The Root Organization](#the-root-organization)). A company without `parent` and a store without `owner` are outside the organization, and the tenant-wide assortment default does not reach them. See [Working with Assortments](../../reference/working-with/assortments.md#organization-first)

### Customer Groups and Trade Relationships

A customer group is a type of agent: it reads with `"@type": "customer group"` under `/v1/agents` as well as `/v1/customer-groups`, carries `name`, `addresses` and `contactMethods` like any other agent, and can be created through `POST /v1/agents` with that `@type`. For customer group management (creating groups, assigning customers, using groups with discount rules), see:
- [Working with Customers — Customer Groups](../../reference/working-with/customers.md#customer-groups)
- [Configuration — Customer Groups](./configuration.md#customer-groups)
- [Discount Rules — Buyer Conditions](./discount-rules.md#customer-groups-and-buyer-conditions)

An agent's `customerRelations` / `supplierRelations` list established trade relationships only, and reconcile with the top-level collection:

```bash
# Who this company sells to, and who it buys from
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/customerRelations~take(50)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/supplierRelations~take(50)"

# Count them
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/customerRelations~count"

# Expand both parties on each row
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/supplierRelations~with(supplierAgent,customerAgent)~take(20)"
```

A store configured to buy on its parent company's account has **no** supplier relationships of its own — the relationship belongs to the parent, and a trade order posted for the store uses it. An empty `supplierRelations` on such a store is expected, not a missing record. See [Resource Patterns — Relationships created implicitly by a trade order](../../reference/resource-patterns.md#relationships-created-implicitly-by-a-trade-order).
