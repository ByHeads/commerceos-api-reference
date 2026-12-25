# Suppliers End to End

One supplier taken from the first request to a register that is complete: the company with its GLN, addresses and contact lists, its contact person, the trade relationship with your company, the factory it uses with a certification, a verified certificate and a site audit, a trade restriction and its revoke, and the first purchase orders. The second half puts a chain's stores under the company's relationship with the supplier, each with the customer number and the delivery address the supplier has for it.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Working with Customers](../../reference/working-with/customers.md) | [Supplier Compliance](../../reference/working-with/supplier-compliance.md) | [Working with Purchasing](../../reference/working-with/purchasing.md) | [A Purchase Order from Draft to Goods Receipt](purchase-orders.md) | [Examples Index](../examples.md)

---

## Table of Contents

1. [Before You Start](#before-you-start)
2. [Step 1: The Supplier](#step-1-the-supplier)
3. [Step 2: The Contact Person](#step-2-the-contact-person)
4. [Step 3: The Trade Relationship](#step-3-the-trade-relationship)
5. [Step 4: The Factory](#step-4-the-factory)
6. [Step 5: A Certification](#step-5-a-certification)
7. [Step 6: The Certificate, Verified](#step-6-the-certificate-verified)
8. [Step 7: A Site Audit](#step-7-a-site-audit)
9. [Step 8: A Trade Restriction, and Its Revoke](#step-8-a-trade-restriction-and-its-revoke)
10. [Step 9: The First Purchase Order](#step-9-the-first-purchase-order)
11. [Step 10: An Order to a Supplier the Register Does Not Have](#step-10-an-order-to-a-supplier-the-register-does-not-have)
12. [Step 11: The Supplier Stops Using the Factory](#step-11-the-supplier-stops-using-the-factory)
13. [Step 12: The Stores Under the Company's Relationship](#step-12-the-stores-under-the-companys-relationship)
14. [Step 13: Read Them from the Relationship](#step-13-read-them-from-the-relationship)
15. [Step 14: Change a Store's Number and Address](#step-14-change-a-stores-number-and-address)
16. [Step 15: Remove a Store's Record](#step-15-remove-a-stores-record)
17. [What This Leaves on the Tenant](#what-this-leaves-on-the-tenant)
18. [What Can Go Wrong](#what-can-go-wrong)
19. [Related](#related)

---

## Before You Start

**The key.** Every request on this page was sent with one key that holds these scopes and has your company as its `node` (see [API-Key Credentials](../../reference/credentials.md#api-key-credentials)):

| Scope | What it is for here |
|---|---|
| `supply-chains:write` | The companies, the contact person, the trade relationships, the manufacturer relationship, the certification standard, the certification, the site audit, the trade restriction and the buyer sub trade relationships |
| `geo:read` | The currency that the trade relationship and the orders name (steps 3, 9 and 10) |
| `labels:write` | The label on the manufacturer relationship (step 4). A key that only reads the label takes `labels:read` |
| `media:write` | The certificate attached to the factory (step 6) |
| `users:read` | `verifiedBy` on the certificate (step 6) |
| `orders.sales:write`, `products:read` | The purchase orders and the product they name (steps 9 and 10) |

A scope that is missing does not always refuse. Without `geo:read` the `defaultCurrency` of step 3 answers `200` and is not stored, and without `users:read` the `verifiedBy` of step 6 reads `null`. Under `media:read` in place of `media:write` the `verified` write of step 6 answers `200` with `"verified": false` and stores nothing, and with no media scope it answers `404`. Under `supply-chains:read` in place of `supply-chains:write` a `PATCH` answers `200` and stores nothing, and a `POST` of a new contact, certification standard, certification or site audit answers `400` `Found no matching '…' using this index. Check identifiers.`: see [Supplier Compliance → Scopes](../../reference/working-with/supplier-compliance.md#scopes).

The key belongs to a user. Two steps record the agent of that user: who verified a document (step 6) and who imposed and released a trade restriction (step 8). On this page the user is a service account held by the company.

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| Your company | `com.example.companyId=NORDIC-HOME`, Nordic Home AB | `preferredCurrency` `SEK` and a main address with its `countryCode` (see [Organization examples](organization.md)) |
| Two stores | `com.example.storeId=STORE-12`, `STORE-14` | The company as `owner` |
| A product | `com.example.sku=WIDGET` | A VAT class: see [VAT](../../reference/working-with/vat.md) |

---

## Step 1: The Supplier

A supplier is a company. Create it with its organization number, its GLN and the three contact lists: every e-mail address, every phone number with its role and every postal address with its role.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.companyId": "ACME"},
    "name": "Acme Supplies",
    "organizationNumber": "556677-8899",
    "gln": "7350012000011",
    "emailAddresses": ["orders@acme.example", "invoices@acme.example"],
    "phoneNumbers": [
      {"role": "workPhone", "number": "+4687654321"},
      {"role": "mobilePhone", "number": "+46701234567"},
      {"role": "phone", "number": "+4681234567"}
    ],
    "postalAddresses": [
      {"role": "mainAddress", "line1": "Sveavägen 23", "postalCode": "111 34", "cityName": "Stockholm", "countryCode": "SE"},
      {"role": "deliveryAddress", "line1": "Hamngatan 1", "postalCode": "111 47", "cityName": "Stockholm", "countryCode": "SE"},
      {"role": "invoiceAddress", "line1": "Box 100", "postalCode": "101 21", "cityName": "Stockholm", "countryCode": "SE"}
    ]
  }]'
```

Response `200`. The e-mail addresses come back in another order than sent, and a later `GET` reads the phone numbers and the postal addresses in another order as well: find an entry by its `role`, not by its place.

```json
[{
  "@type": "company",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.companyId": "ACME"},
  "name": "Acme Supplies",
  "emailAddresses": ["invoices@acme.example", "orders@acme.example"],
  "phoneNumbers": [
    {"@type": "agent phone number", "role": "workPhone", "number": "+4687654321"},
    {"@type": "agent phone number", "role": "mobilePhone", "number": "+46701234567"},
    {"@type": "agent phone number", "role": "phone", "number": "+4681234567"}
  ],
  "postalAddresses": [
    {"@type": "agent postal address", "role": "mainAddress", "line1": "Sveavägen 23", "postalCode": "111 34", "cityName": "Stockholm", "countryCode": "SE"},
    {"@type": "agent postal address", "role": "deliveryAddress", "line1": "Hamngatan 1", "postalCode": "111 47", "cityName": "Stockholm", "countryCode": "SE"},
    {"@type": "agent postal address", "role": "invoiceAddress", "line1": "Box 100", "postalCode": "101 21", "cityName": "Stockholm", "countryCode": "SE"}
  ],
  "organizationNumber": "556677-8899",
  "gln": "7350012000011"
}]
```

Two refusals are met here, and neither creates the company:

- **A GLN that is not valid.** Send the 13 digits bare; the last is a GS1 check digit. `"gln": "7350012000013"` answers `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "The GLN code '7350012000013' is not valid."
}
```

- **A phone number that is not international.** Numbers start with `+`. `"number": "08-765 43 21"` answers `400` `failed coercion` at `:0/phoneNumbers:0/number`, `The input value was not a valid phone number`.

**None of this is in a plain read.** `GET /v1/companies/com.example.companyId=ACME` answers the identifiers and the name. Ask for the rest by name. The slots `contactMethods` and `addresses` read one value of each role out of the lists:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=ACME~just(name,gln,contactMethods,addresses)"
```

Response `200`:

```json
{
  "@type": "company",
  "name": "Acme Supplies",
  "gln": "7350012000011",
  "contactMethods": {"@type": "contact methods", "mobilePhone": "+46701234567", "workPhone": "+4687654321", "email": "invoices@acme.example"},
  "addresses": {
    "@type": "agent addresses",
    "main": {"@type": "address", "line1": "Sveavägen 23", "postalCode": "111 34", "cityName": "Stockholm", "countryCode": "SE"},
    "invoice": {"@type": "address", "line1": "Box 100", "postalCode": "101 21", "cityName": "Stockholm", "countryCode": "SE"},
    "delivery": {"@type": "address", "line1": "Hamngatan 1", "postalCode": "111 47", "cityName": "Stockholm", "countryCode": "SE"}
  }
}
```

`contactMethods.email` is the first address of the list as read, and the number of role `phone` is in the list only. When the supplier's data changes, write the list again, whole: a write to a slot replaces what the list holds for that role. The rules are in [Every E-mail Address and Phone Number](../../reference/working-with/customers.md#every-e-mail-address-and-phone-number), [Every Postal Address](../../reference/working-with/customers.md#every-postal-address) and [The GLN of a Company and a Store](../../reference/working-with/customers.md#the-gln-of-a-company-and-a-store).

---

## Step 2: The Contact Person

A contact is an object of its own, a contact person relationship: a person, the organization the person is a contact of, a title, a description and the mark `primary`. The person is described in the body here and is created with the contact.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/contact-person-relationships" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.contactId": "ACME-JANE"},
    "organization": {"identifiers": {"com.example.companyId": "ACME"}},
    "contactPerson": {
      "@type": "person",
      "identifiers": {"com.example.personId": "JANE"},
      "givenName": "Jane",
      "familyName": "Smith",
      "contactMethods": {"email": "jane@acme.example", "workPhone": "+4687654322"}
    },
    "title": "Key account manager",
    "description": "Handles our orders and price lists",
    "primary": true
  }]'
```

Response `200`:

```json
[{
  "@type": "contact person relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.contactId": "ACME-JANE"},
  "organization": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
  "contactPerson": {"@type": "person", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.personId": "JANE"}, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith"},
  "title": "Key account manager",
  "description": "Handles our orders and price lists",
  "primary": true
}]
```

An `organization` that is not stored is refused with `400`, and nobody is created:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "A contact person relationship needs an organization: name an existing company or store in \"organization\"."
}
```

Describe the person whole, or name one that exists. An identifier in `contactPerson` that names nobody creates a person with no name.

The supplier's contacts are read from the company. `GET /v1/companies/com.example.companyId=ACME/contactPersons` answers `200` with the list, each element as above. The list is for reading: a contact is created and deleted at `/v1/contact-person-relationships`. An organization has one primary contact, and setting the mark on another contact takes it from this one. See [Contact Persons](../../reference/working-with/customers.md#contact-persons).

---

## Step 3: The Trade Relationship

The trade relationship is where your company keeps what it has agreed with the supplier. There is one for each pair of parties: send one `POST`, keep the identifier you give it, and change it by `PATCH` afterwards.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.relId": "ACME-NORDIC"},
    "supplierAgent": {"identifiers": {"com.example.companyId": "ACME"}},
    "customerAgent": {"identifiers": {"com.example.companyId": "NORDIC-HOME"}},
    "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}},
    "supplierId": "S-2041",
    "customerId": "C-100",
    "creditAllowed": true
  }]'
```

`supplierId` is your number for the supplier and `customerId` is the supplier's number for you. Response `200`:

```json
[{
  "@type": "trade relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "ACME-NORDIC"},
  "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
  "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"},
  "supplierId": "S-2041",
  "customerId": "C-100",
  "defaultCurrency": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}},
  "creditAllowed": true
}]
```

A new relationship has two statuses, a credit approval and two delivery policies that the answer above does not show. Ask for them:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=ACME-NORDIC~just(supplierStatus,customerStatus,creditApproved,underdeliveryPolicy,overdeliveryPolicy)"
```

Response `200`:

```json
{"@type": "trade relationship", "supplierStatus": "Active", "customerStatus": "Active", "creditApproved": false, "underdeliveryPolicy": "LeaveOpen", "overdeliveryPolicy": "Accept"}
```

Now write your side of the relationship. The supplier is under evaluation, it has approved your company for credit, what it cannot deliver is cancelled and what it delivers beyond the order is rejected. `customersDescription` and `customersNotes` are the customer's texts about the supplier.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=ACME-NORDIC" \
  -H "Content-Type: application/json" \
  -d '{
    "supplierStatus": "Pending",
    "creditApproved": true,
    "customersDescription": "Our kitchenware wholesaler",
    "customersNotes": "Call before delivery",
    "underdeliveryPolicy": "Cancel",
    "overdeliveryPolicy": "Reject"
  }'
```

Response `200`, with the members the request wrote beside the plain ones:

```json
{
  "@type": "trade relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "ACME-NORDIC"},
  "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
  "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"},
  "supplierStatus": "Pending",
  "creditApproved": true,
  "customersDescription": "Our kitchenware wholesaler",
  "customersNotes": "Call before delivery",
  "underdeliveryPolicy": "Cancel",
  "overdeliveryPolicy": "Reject"
}
```

A status is `Active`, `Inactive` or `Pending`, matched by case. `"supplierStatus": "Approved"` answers `400` `failed coercion` at `/supplierStatus`, with one entry for each value of the set (`The input value was not a valid 'Active'`), and nothing is stored.

A plain `GET` of the relationship answers its identifiers and the two parties and nothing more. The numbers, the status and the contact are read by name. `primarySupplierContact` is the primary contact of step 2: the relationship reads the supplier's contacts, and nothing was written to the relationship for it.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=ACME-NORDIC~just(supplierId,customerId,supplierStatus,primarySupplierContact)"
```

Response `200`:

```json
{
  "@type": "trade relationship",
  "supplierId": "S-2041",
  "customerId": "C-100",
  "supplierStatus": "Pending",
  "primarySupplierContact": {"@type": "person", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.personId": "JANE"}, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith"}
}
```

The members and their rules are in [Statuses, Credit Approval, Texts and Delivery Policies](../../reference/working-with/customers.md#statuses-credit-approval-texts-and-delivery-policies).

---

## Step 4: The Factory

Acme Supplies has its cast iron made at a factory, Maker Ltd. The register holds three things about it: the factory as a company, the trade relationship in which it manufactures for the supplier, and your own record of the factory, a manufacturer relationship.

### 4a. The factory and its relationship with the supplier

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.companyId": "MAKER"},
    "name": "Maker Ltd",
    "postalAddresses": [{"role": "visitingAddress", "line1": "12 Mill Road", "postalCode": "LE1 5XY", "cityName": "Leicester", "countryCode": "GB"}]
  }]'
```

Response `200` with the company and its `postalAddresses`. The relationship has the factory as supplier and Acme Supplies as customer, and `supplierIsManufacturer` marks it:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.relId": "MAKER-ACME"},
    "supplierAgent": {"identifiers": {"com.example.companyId": "MAKER"}},
    "customerAgent": {"identifiers": {"com.example.companyId": "ACME"}},
    "supplierIsManufacturer": true
  }]'
```

Response `200`:

```json
[{
  "@type": "trade relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "MAKER-ACME"},
  "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Maker Ltd"},
  "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
  "supplierIsManufacturer": true
}]
```

### 4b. Your record of the factory

A manufacturer relationship has your company as `monitor` and the factory as `manufacturer`, with your number for the factory and a description of your own.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/manufacturer-relationships" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.manufacturerRelId": "NORDIC-MAKER"},
    "manufacturerId": "M-17",
    "monitor": {"identifiers": {"com.example.companyId": "NORDIC-HOME"}},
    "manufacturer": {"identifiers": {"com.example.companyId": "MAKER"}},
    "monitorsDescription": "Makes the cast iron range for Acme Supplies"
  }]'
```

Response `200`:

```json
[{
  "@type": "manufacturer relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.manufacturerRelId": "NORDIC-MAKER"},
  "manufacturerId": "M-17",
  "monitor": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"},
  "manufacturer": {"@type": "company", "identifiers": {…}, "name": "Maker Ltd"},
  "manufacturerStatus": "Active",
  "intervalStart": "<time>",
  "intervalEnd": "+275760-09-13T00:00:00.000Z",
  "monitorsDescription": "Makes the cast iron range for Acme Supplies",
  "labels": []
}]
```

An open end reads `+275760-09-13T00:00:00.000Z`, not `null`.

### 4c. A label on it

Labels sort the factories in your register. Create the label, then add it to the relationship.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.labelId": "audited"}, "title": "Audited"}]'

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/manufacturer-relationships/com.example.manufacturerRelId=NORDIC-MAKER" \
  -H "Content-Type: application/json" \
  -d '{"labels": {"add": [{"identifiers": {"com.example.labelId": "audited"}}]}}'
```

Both answer `200`. The second answers the relationship as in 4b, and its `labels` holds the label:

```json
"labels": [{"@type": "label", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.labelId": "audited"}, "title": "Audited", …}]
```

A `PATCH` with `"labels": []` removes no label: take one off with `{"labels": {"remove": […]}}`. See [Manufacturer Relationships](../../reference/working-with/supplier-compliance.md#manufacturer-relationships).

---

## Step 5: A Certification

A certification says that an organization conforms to a standard for a period, and names the body that issued it. The standard and the certifying body are objects of their own: create both before the certification, since a standard or a party named by an identifier that names nothing is created bare.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/certification-standards" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.standardId": "iso-9001"}, "name": "ISO 9001"}]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.companyId": "DNV"}, "name": "DNV"}]'
```

Both answer `200`. Then the certification of the factory:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/certifications" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.certificationId": "maker-iso-9001"},
    "certifiedEntity": {"identifiers": {"com.example.companyId": "MAKER"}},
    "certificationStandard": {"identifiers": {"com.example.standardId": "iso-9001"}},
    "certifyingBody": {"identifiers": {"com.example.companyId": "DNV"}},
    "validFrom": "2025-03-01T00:00:00Z",
    "validTo": "2028-03-01T00:00:00Z"
  }]'
```

Response `200`. `status` is computed from the period at the time of the read:

```json
[{
  "@type": "certification",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.certificationId": "maker-iso-9001"},
  "certifiedEntity": {"@type": "company", "identifiers": {…}, "name": "Maker Ltd"},
  "certificationStandard": {"@type": "certification standard", "identifiers": {…}, "name": "ISO 9001"},
  "certifyingBody": {"@type": "company", "identifiers": {…}, "name": "DNV"},
  "validFrom": "2025-03-01T00:00:00.000Z",
  "validTo": "2028-03-01T00:00:00.000Z",
  "status": "Active"
}]
```

A `validTo` earlier than the `validFrom` is refused with `400`, and no certification is made; equal dates are accepted:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "The end date, if specified, must be greater than the start date."
}
```

A company has no list of its certifications. Filter the collection by the certified organization:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/certifications~where(certifiedEntity/identifiers/com.example.companyId=MAKER)~just(identifiers,validTo,status)"
```

Response `200`:

```json
[{"@type": "certification", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.certificationId": "maker-iso-9001"}, "validTo": "2028-03-01T00:00:00.000Z", "status": "Active"}]
```

The members and the other refusals are in [Certifications](../../reference/working-with/supplier-compliance.md#certifications).

---

## Step 6: The Certificate, Verified

The certificate itself is a file among the factory's `attachments`. Send its content as `data`, and the day it stops being valid as `expiresAt`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=MAKER/attachments" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.fileId": "maker-iso-9001"},
    "name": "maker-iso-9001.pdf",
    "data": "data:application/pdf;base64,JVBERi0xLjQK…",
    "expiresAt": "2028-03-01T00:00:00Z"
  }]'
```

Response `200`:

```json
[{
  "@type": "file",
  "identifiers": {"@type": "file identifiers", "key": "<key>", "com.example.fileId": "maker-iso-9001"},
  "name": "maker-iso-9001.pdf",
  "mediaType": "application/pdf",
  "contentUrl": "https://example.app.heads.com/files/<key>"
}]
```

When somebody has checked the document against the certifying body's register, mark it:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=MAKER/attachments/com.example.fileId=maker-iso-9001" \
  -H "Content-Type: application/json" \
  -d '{"verified": true}'
```

Response `200` with the file and `"verified": true`. When it was verified, and by whom, is read by name:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=MAKER/attachments/com.example.fileId=maker-iso-9001~just(name,expiresAt,verified,verifiedAt,verifiedBy)"
```

Response `200`. `verifiedBy` is the user of the key that wrote `verified`, here the service account of the company:

```json
{
  "@type": "file",
  "name": "maker-iso-9001.pdf",
  "expiresAt": "2028-03-01T00:00:00.000Z",
  "verified": true,
  "verifiedAt": "<time>",
  "verifiedBy": {"@type": "user", "identifiers": {"@type": "user identifiers", "key": "<key>", "userId": "U00024"}, "agent": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"}, …}
}
```

The first verifier stays: `verified: true` on a file that is verified already stamps nothing. See [Who Verified a Document](../../reference/working-with/supplier-compliance.md#who-verified-a-document).

---

## Step 7: A Site Audit

An audit of the factory is recorded with who carried it out, when, its outcome and the corrective actions it asked for. `audited` is the only member a create needs.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/site-audits" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.auditId": "maker-audit-2026"},
    "audited": {"identifiers": {"com.example.companyId": "MAKER"}},
    "auditor": {"identifiers": {"com.example.companyId": "DNV"}},
    "timestamp": "2026-11-18T08:30:00Z",
    "outcome": "Fail",
    "correctiveActions": "Fire exits blocked on the second floor; re-inspection within 60 days."
  }]'
```

Response `200`:

```json
[{
  "@type": "site audit",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.auditId": "maker-audit-2026"},
  "audited": {"@type": "company", "identifiers": {…}, "name": "Maker Ltd"},
  "auditor": {"@type": "company", "identifiers": {…}, "name": "DNV"},
  "timestamp": "2026-11-18T08:30:00.000Z",
  "outcome": "Fail",
  "correctiveActions": "Fire exits blocked on the second floor; re-inspection within 60 days."
}]
```

A create without `audited` is refused with `400` `Missing or invalid member 'audited' of the input object. Expected object of type agent`. An `outcome` is `Pass`, `ConditionalPass` or `Fail`.

The audits of one organization are a filter on the collection, as for certifications:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/site-audits~where(audited/identifiers/com.example.companyId=MAKER)~just(identifiers,timestamp,outcome)"
```

Response `200`:

```json
[{"@type": "site audit", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.auditId": "maker-audit-2026"}, "timestamp": "2026-11-18T08:30:00.000Z", "outcome": "Fail"}]
```

See [Site Audits](../../reference/working-with/supplier-compliance.md#site-audits).

---

## Step 8: A Trade Restriction, and Its Revoke

The audit failed, and your company records that it is not to purchase from the factory until the re-inspection. A trade restriction names who complies, who is restricted, for which activities and from when, with a note that says why.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-restrictions" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.restrictionId": "maker-audit-hold"},
    "complyingParties": [{"identifiers": {"com.example.companyId": "NORDIC-HOME"}}],
    "restrictedParties": [{"identifiers": {"com.example.companyId": "MAKER"}}],
    "restrictedActivities": ["Purchase"],
    "from": "2026-11-19T00:00:00Z",
    "notes": "No goods made at Maker Ltd until the fire exits are re-inspected"
  }]'
```

Response `200`. `imposer` is the agent of the key's user, and the restriction has no end:

```json
[{
  "@type": "trade restriction",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.restrictionId": "maker-audit-hold"},
  "complyingParties": [{"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"}],
  "restrictedParties": [{"@type": "company", "identifiers": {…}, "name": "Maker Ltd"}],
  "restrictedProducts": [],
  "restrictedActivities": ["Purchase"],
  "from": "2026-11-19T00:00:00.000Z",
  "until": "+275760-09-13T00:00:00.000Z",
  "notes": "No goods made at Maker Ltd until the fire exits are re-inspected",
  "imposer": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"},
  "actions": {"@type": "trade restriction actions"}
}]
```

When the factory has passed its re-inspection, end the restriction with the action `revoke`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-restrictions/com.example.restrictionId=maker-audit-hold" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"revoke": true}}'
```

Response `200`. `until` is the time of the request and `releaser` is the agent of the key's user (the parties, products and activities are left out here):

```json
{
  "@type": "trade restriction",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.restrictionId": "maker-audit-hold"},
  "from": "2026-11-19T00:00:00.000Z",
  "until": "<time>",
  "notes": "No goods made at Maker Ltd until the fire exits are re-inspected",
  "imposer": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"},
  "releaser": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"},
  "actions": {"@type": "trade restriction actions"}
}
```

A `revoke` at a restriction that is not there answers `404`. The revoked restriction stays in the register as a record of what was imposed and released; `DELETE /v1/trade-restrictions/{id}` removes it altogether. See [Trade Restrictions](../../reference/working-with/supplier-compliance.md#trade-restrictions).

---

## Step 9: The First Purchase Order

A purchase order is a trade order with the supplier as `supplier` and sole seller and your company as `customer`. This order shows what an order takes from the register and is not received. An order whose goods are to land in a store's stock names that store as `customer`: a delivery to a company completes and raises no store's stock level (see [The Receiving Store Is the `customer`](../../reference/working-with/purchasing.md#the-receiving-store-is-the-customer)). Send `currency`: an order without it is refused with `400` `Missing or invalid member 'currency' of the input object. Expected object of type currency`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.orderId": "PO-1"},
    "supplier": {"identifiers": {"com.example.companyId": "ACME"}},
    "sellers": [{"identifiers": {"com.example.companyId": "ACME"}}],
    "customer": {"identifiers": {"com.example.companyId": "NORDIC-HOME"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {"identifiers": {"com.example.itemId": "PO-1-1"}, "product": {"identifiers": {"com.example.sku": "WIDGET"}}, "quantity": "10", "unitAmountExclVat": "40.00"}
    ]
  }]'
```

Response `200` with the order in status `["New"]`. The order is made although the supplier's status is `Pending`: a status is a record and stops nothing. What the order took from the register is read by name:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-1~just(relationship,underdeliveryPolicy,overdeliveryPolicy,supplierContactPerson)"
```

Response `200`. The order is on the relationship of step 3, it copied the two delivery policies written there, and its contact at the supplier is the primary contact of step 2:

```json
{
  "@type": "trade order",
  "relationship": {
    "@type": "trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "ACME-NORDIC"},
    "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
    "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"}
  },
  "underdeliveryPolicy": "Cancel",
  "overdeliveryPolicy": "Reject",
  "supplierContactPerson": {"@type": "person", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.personId": "JANE"}, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith"}
}
```

An order copies the policies when it is created: a later change of the relationship leaves the orders that exist. The order from here to the goods on the shelf is in [A Purchase Order from Draft to Goods Receipt](purchase-orders.md).

---

## Step 10: An Order to a Supplier the Register Does Not Have

A purchasing system sometimes knows a supplier before the register does. An order whose `supplier` carries a `name` and matches no agent creates the supplier as a company, makes the trade relationship with the customer and is placed on it. `sellers` names the same new supplier.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.orderId": "PO-2"},
    "supplier": {"identifiers": {"com.example.companyId": "BRASS"}, "name": "Brass & Co"},
    "sellers": [{"identifiers": {"com.example.companyId": "BRASS"}, "name": "Brass & Co"}],
    "customer": {"identifiers": {"com.example.companyId": "NORDIC-HOME"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {"identifiers": {"com.example.itemId": "PO-2-1"}, "product": {"identifiers": {"com.example.sku": "WIDGET"}}, "quantity": "2", "unitAmountExclVat": "95.00"}
    ]
  }]'
```

Response `200` with the order, and `GET /v1/companies/com.example.companyId=BRASS` then answers `200`:

```json
{"@type": "company", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.companyId": "BRASS"}, "name": "Brass & Co"}
```

Without the `name` the same order is refused with `400`, and nothing is created:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Invalid supplier match. All suppliers must match exactly one existing agent",
  "info": {"invalidItem": {"identifiers": {"com.example.companyId": "BRASS"}}}
}
```

Your company's suppliers now read two relationships. The list is not in the order of creation:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=NORDIC-HOME/supplierRelations~just(identifiers,supplierAgent,supplierId,supplierStatus)"
```

Response `200`:

```json
[
  {
    "@type": "trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "ACME-NORDIC"},
    "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
    "supplierId": "S-2041",
    "supplierStatus": "Pending"
  },
  {
    "@type": "trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "<key>"},
    "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Brass & Co"},
    "supplierId": null,
    "supplierStatus": "Active"
  }
]
```

The relationship that the order made has the values of a new one and no identifier of yours. Give it one, and your number for the supplier, with a `PATCH` at its key. That brings the supplier into the register without a second `POST` for the pair:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/<key>" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.relId": "BRASS-NORDIC"}, "supplierId": "S-2042"}'
```

Response `200`:

```json
{
  "@type": "trade relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "BRASS-NORDIC"},
  "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Brass & Co"},
  "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"},
  "supplierId": "S-2042"
}
```

From here the new supplier is completed as Acme Supplies was in steps 1 to 3.

---

## Step 11: The Supplier Stops Using the Factory

A `DELETE` removes a trade relationship whose supplier is a manufacturer: one that carries `supplierIsManufacturer: true`, or one whose supplier is the `manufacturer` of a manufacturer relationship. The relationship of step 4a is both.

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=MAKER-ACME"
```

Response `200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

A `GET` at the identifier then answers `200` `null`. The two companies stay, and so does your manufacturer relationship with the factory, with its certification and its audit.

The relationship with Acme Supplies itself cannot be removed. `DELETE /v1/trade-relationships/com.example.relId=ACME-NORDIC` answers `409`, and the relationship stays:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Only a trade relationship with a manufacturer can be deleted."
}
```

To mark that your company has stopped buying from a supplier, set `supplierStatus` to `Inactive`. A write of `intervalEnd` to a trade relationship answers `200` and is not stored. See [Deleting a Trade Relationship](../../reference/working-with/customers.md#deleting-a-trade-relationship).

---

## Step 12: The Stores Under the Company's Relationship

The agreement with Acme Supplies is the company's, and the supplier keeps a customer number and a delivery address for each store of the chain. That record is a buyer sub trade relationship: it names the company's relationship as `parent` and the store as `customerAgent`. `customerId` and `deliveryAddress` are optional.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/buyer-sub-trade-relationships" \
  -H "Content-Type: application/json" \
  -d '[
    {
      "identifiers": {"com.example.subRelId": "ACME-STORE-12"},
      "parent": {"identifiers": {"com.example.relId": "ACME-NORDIC"}},
      "customerAgent": {"identifiers": {"com.example.storeId": "STORE-12"}},
      "customerId": "C-100-12",
      "deliveryAddress": {"line1": "Lagergatan 4", "postalCode": "431 37", "cityName": "Mölndal", "countryCode": "SE"}
    },
    {
      "identifiers": {"com.example.subRelId": "ACME-STORE-14"},
      "parent": {"identifiers": {"com.example.relId": "ACME-NORDIC"}},
      "customerAgent": {"identifiers": {"com.example.storeId": "STORE-14"}},
      "customerId": "C-100-14"
    }
  ]'
```

Response `200`. Each record shows its parent with the two parties of the agreement:

```json
[
  {
    "@type": "buyer sub trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.subRelId": "ACME-STORE-12"},
    "parent": {
      "@type": "trade relationship",
      "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "ACME-NORDIC"},
      "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
      "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"}
    },
    "customerAgent": {"@type": "store", "identifiers": {…}, "name": "Store 12"},
    "customerId": "C-100-12",
    "deliveryAddress": {"@type": "address", "line1": "Lagergatan 4", "postalCode": "431 37", "cityName": "Mölndal", "countryCode": "SE"}
  },
  {
    "@type": "buyer sub trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.subRelId": "ACME-STORE-14"},
    "parent": {"@type": "trade relationship", "identifiers": {…}, "supplierAgent": {…}, "customerAgent": {…}},
    "customerAgent": {"@type": "store", "identifiers": {…}, "name": "Store 14"},
    "customerId": "C-100-14"
  }
]
```

Two refusals are met here:

- **A `parent` that is not stored** answers `400` `A buyer sub trade relationship needs a parent: name an existing trade relationship in "parent".` A `customerAgent` that is not stored answers the same sentence for the customer: `A buyer sub trade relationship needs a customer: name an existing agent in "customerAgent".`
- **A buyer that has a trade relationship of its own with the supplier**, or the customer of the parent itself, answers `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "The customer already has a trade relationship of its own with this supplier."
}
```

### A store's order under the company's relationship

A purchase order whose `customer` is a store is placed under the company's relationship when two things hold: the store's parents end at the root organization, and the company is the tenant's supplier owner. A store's parent is its `owner`, and a company's is its `parent`. Without the two, the order makes a trade relationship between the supplier and the store itself, and reads nothing of the records above.

The first three requests here were sent with a key that also holds `admin` and `config`. `admin` reads `/v1/root-organization`, and `config` reads and writes `/v1/config/root-trade-relationship`. Under the key of this page both addresses answer `404`.

**The root organization.** It is one agent, and its key is what a company names as `parent`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/root-organization"
```

Response `200`:

```json
{"@type": "agent", "identifiers": {"@type": "common identifiers", "key": "<root key>", "com.heads.seedID": "root-organization"}, "name": "System"}
```

**The company under it.** Nordic Home AB reads `"parent": null`. Give it the root organization:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=NORDIC-HOME" \
  -H "Content-Type: application/json" \
  -d '{"parent": {"identifiers": {"key": "<root key>"}}}'
```

Response `200`:

```json
{
  "@type": "company",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.companyId": "NORDIC-HOME"},
  "name": "Nordic Home AB",
  "parent": {"@type": "agent", "identifiers": {"@type": "common identifiers", "key": "<root key>", "com.heads.seedID": "root-organization"}, "name": "System"}
}
```

**The supplier owner.** `supplierOwner` names the agent that is the customer towards suppliers for every store and company under the root organization:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/root-trade-relationship" \
  -H "Content-Type: application/json" \
  -d '{"supplierOwner": {"identifiers": {"com.example.companyId": "NORDIC-HOME"}}}'
```

Read the configuration back with `GET /v1/config/root-trade-relationship`. It holds `customerSerial`, `supplierSerial`, `manufacturerSerial`, `customerOwner`, `supplierOwner` and `assortmentOwner`; the member written reads:

```json
"supplierOwner": {"@type": "company", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.companyId": "NORDIC-HOME"}, "name": "Nordic Home AB"}
```

**The order.** Store 12 orders from Acme Supplies:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.orderId": "PO-3"},
    "supplier": {"identifiers": {"com.example.companyId": "ACME"}},
    "sellers": [{"identifiers": {"com.example.companyId": "ACME"}}],
    "customer": {"identifiers": {"com.example.storeId": "STORE-12"}},
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [
      {"identifiers": {"com.example.itemId": "PO-3-1"}, "product": {"identifiers": {"com.example.sku": "WIDGET"}}, "quantity": "10", "unitAmountExclVat": "40.00"}
    ]
  }]'
```

Response `200` with the order in status `["New"]`. What it took:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=PO-3~just(relationship,buyers,deliveryAddresses,underdeliveryPolicy,overdeliveryPolicy)"
```

Response `200`. The order is on the company's relationship, the store is its buyer, the delivery address is the one on the store's record, and the two policies are those of step 3:

```json
{
  "@type": "trade order",
  "relationship": {
    "@type": "trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "ACME-NORDIC"},
    "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
    "customerAgent": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"}
  },
  "buyers": [{"@type": "store", "identifiers": {…}, "name": "Store 12"}],
  "deliveryAddresses": [{"@type": "address", "line1": "Lagergatan 4", "postalCode": "431 37", "cityName": "Mölndal", "countryCode": "SE"}],
  "underdeliveryPolicy": "Cancel",
  "overdeliveryPolicy": "Reject"
}
```

The order made no relationship for the store: `GET /v1/stores/com.example.storeId=STORE-12/supplierRelations` answers `200` `[]`.

What to know before you rely on it:

- **A store with no record under the relationship** orders under the company's relationship too. Its order reads the relationship and the policies as above, and `"deliveryAddresses": []`.
- **A company whose `parent` is `null` is not reached.** With the supplier owner set, the first order of a store of such a company makes a trade relationship between the supplier and the store. That order reads the store's relationship in `relationship`, `"deliveryAddresses": []` and the policies of a new relationship, `LeaveOpen` and `Accept`, and `supplierRelations` of the store then lists the new relationship.
- **The supplier owner is one agent for the tenant.** A store of another company under the root organization orders under Nordic Home AB's relationship with the supplier as well.
- **An order finds its relationship when it is read.** After `{"supplierOwner": null}` is written to `/v1/config/root-trade-relationship`, `PO-3` reads `"relationship": null`, or the store's own relationship with the supplier once the store has one. The delivery address and the policies it took stay on the order.

---

## Step 13: Read Them from the Relationship

The records are read from the company's relationship. They are not in a plain `GET` of it: read the list at its own address, or ask with `~with(subRelationships)`.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=ACME-NORDIC/subRelationships~just(identifiers,customerAgent,customerId,deliveryAddress)"
```

Response `200`. The list is not in the order of creation: find a record by its identifier or its buyer.

```json
[
  {
    "@type": "buyer sub trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.subRelId": "ACME-STORE-14"},
    "customerAgent": {"@type": "store", "identifiers": {…}, "name": "Store 14"},
    "customerId": "C-100-14",
    "deliveryAddress": null
  },
  {
    "@type": "buyer sub trade relationship",
    "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.subRelId": "ACME-STORE-12"},
    "customerAgent": {"@type": "store", "identifiers": {…}, "name": "Store 12"},
    "customerId": "C-100-12",
    "deliveryAddress": {"@type": "address", "line1": "Lagergatan 4", "postalCode": "431 37", "cityName": "Mölndal", "countryCode": "SE"}
  }
]
```

The collection filters by the parent and sorts:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/buyer-sub-trade-relationships~where(parent/identifiers/com.example.relId=ACME-NORDIC)~orderBy(customerId)~just(identifiers,customerId)"
```

Response `200`:

```json
[
  {"@type": "buyer sub trade relationship", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.subRelId": "ACME-STORE-12"}, "customerId": "C-100-12"},
  {"@type": "buyer sub trade relationship", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.subRelId": "ACME-STORE-14"}, "customerId": "C-100-14"}
]
```

A buyer sub trade relationship is not a trade relationship. `GET /v1/stores/com.example.storeId=STORE-14/supplierRelations` still answers `200` `[]`.

---

## Step 14: Change a Store's Number and Address

The supplier gives Store 14 a new number, and the store takes deliveries at its goods entrance. Both are changed by `PATCH` at the collection. A `deliveryAddress` is written whole: the members the body leaves out are gone.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/buyer-sub-trade-relationships/com.example.subRelId=ACME-STORE-14" \
  -H "Content-Type: application/json" \
  -d '{
    "customerId": "C-100-14B",
    "deliveryAddress": {"line1": "Godsmottagningen, Storgatan 9", "postalCode": "503 31", "cityName": "Borås", "countryCode": "SE"}
  }'
```

Response `200`:

```json
{
  "@type": "buyer sub trade relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.subRelId": "ACME-STORE-14"},
  "parent": {"@type": "trade relationship", "identifiers": {…}, "supplierAgent": {…}, "customerAgent": {…}},
  "customerAgent": {"@type": "store", "identifiers": {…}, "name": "Store 14"},
  "customerId": "C-100-14B",
  "deliveryAddress": {"@type": "address", "line1": "Godsmottagningen, Storgatan 9", "postalCode": "503 31", "cityName": "Borås", "countryCode": "SE"}
}
```

`parent` and `customerAgent` cannot be changed: a write under the record's identifier with another parent or buyer answers `409` `The parent and the customer of a buyer sub trade relationship cannot be changed.`

---

## Step 15: Remove a Store's Record

Store 14 closes. Its record is removed at the collection, not through the relationship's list: `subRelationships` is a read-only list, and a `PUT` of `[]` to it answers `200` with both records and removes nothing.

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/buyer-sub-trade-relationships/com.example.subRelId=ACME-STORE-14"
```

Response `200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

A `GET` at the identifier then answers `200` `null`, and the relationship's list holds the record of Store 12 alone:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=ACME-NORDIC/subRelationships~just(identifiers,customerId)"
```

```json
[{"@type": "buyer sub trade relationship", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.subRelId": "ACME-STORE-12"}, "customerId": "C-100-12"}]
```

The store and the company's relationship stay. See [Buyer Sub Trade Relationships](../../reference/working-with/customers.md#buyer-sub-trade-relationships).

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The companies `ACME`, `MAKER`, `DNV` and `BRASS` | Cannot be removed through the API. No agent is deleted: see [GDPR Considerations](../../reference/working-with/customers.md#gdpr-considerations) |
| The contact `ACME-JANE` | `DELETE /v1/contact-person-relationships/com.example.contactId=ACME-JANE`. The person stays: see [Contact Persons](../../reference/working-with/customers.md#contact-persons) |
| The person `JANE` | Stays. `DELETE /v1/people/com.example.personId=JANE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the person reads as before. Erasing a person's data is not a clean-up: it is final, and it is described in [GDPR Considerations](../../reference/working-with/customers.md#gdpr-considerations) |
| The trade relationships `ACME-NORDIC` and `BRASS-NORDIC` | Cannot be removed through the API: the `409` of step 11. Set `supplierStatus` to `Inactive` |
| The trade relationship `MAKER-ACME` | Step 11 removed it |
| The manufacturer relationship `NORDIC-MAKER` | Cannot be removed through the API. `DELETE /v1/manufacturer-relationships/com.example.manufacturerRelId=NORDIC-MAKER` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the relationship stays: see [Manufacturer Relationships](../../reference/working-with/supplier-compliance.md#manufacturer-relationships) |
| The label `audited` on the manufacturer relationship | `PATCH /v1/manufacturer-relationships/com.example.manufacturerRelId=NORDIC-MAKER` with `{"labels": {"remove": [{"identifiers": {"com.example.labelId": "audited"}}]}}` (step 4c) |
| The label `audited` itself | `DELETE /v1/labels/com.example.labelId=audited`. It also takes the label off everything that carries it: see [Delete a Label](labels.md#delete-a-label) |
| The certification standard `iso-9001` | Cannot be removed through the API. `DELETE /v1/certification-standards/com.example.standardId=iso-9001` answers `400` `A certification standard cannot be deleted.`: see [Certification Standards](../../reference/working-with/supplier-compliance.md#certification-standards) |
| The certification `maker-iso-9001` | `DELETE /v1/certifications/com.example.certificationId=maker-iso-9001`. The standard and the factory stay: see [Certifications](../../reference/working-with/supplier-compliance.md#certifications) |
| The certificate, the file `maker-iso-9001` | `DELETE /v1/companies/com.example.companyId=MAKER/attachments/com.example.fileId=maker-iso-9001`, as in the [Organization examples](organization.md) |
| The site audit `maker-audit-2026` | `DELETE /v1/site-audits/com.example.auditId=maker-audit-2026`: see [Site Audits](../../reference/working-with/supplier-compliance.md#site-audits) |
| The trade restriction `maker-audit-hold`, revoked | `DELETE /v1/trade-restrictions/com.example.restrictionId=maker-audit-hold` (step 8) |
| The purchase orders `PO-1`, `PO-2` and `PO-3` | Cannot be removed through the API. `DELETE /v1/trade-orders/com.example.orderId=PO-1` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the order stays. On an order that reads `["New"]` every cancel action answers `400`; approved with `tryApprove` first, `tryCancel` leaves it `["Cancelled"]`: see [What the Cancel Actions Answer](../../reference/working-with/orders.md#what-the-cancel-actions-answer) |
| The supplier owner (step 12) | `PATCH /v1/config/root-trade-relationship` with `{"supplierOwner": null}`. The orders placed under the company's relationship for a store then read another `relationship`, or `null`: see step 12 |
| The root organization as `parent` of the company (step 12) | `PATCH /v1/companies/com.example.companyId=NORDIC-HOME` with `{"parent": null}`. The company reads `"parent": null` again |
| The store record `ACME-STORE-12` | `DELETE /v1/buyer-sub-trade-relationships/com.example.subRelId=ACME-STORE-12`, as step 15 does for Store 14 |
| The store record `ACME-STORE-14` | Step 15 removed it |

A `DELETE` answers `200` for nearly every address, whatever it did: see [gotcha 105](../../reference/common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

---

## What Can Go Wrong

| Status | Message | Cause |
|---|---|---|
| `400` | `The GLN code '7350012000013' is not valid.` | A `gln` with a wrong check digit, another length or letters (step 1) |
| `400` | `failed coercion` at `:0/phoneNumbers:0/number`, `The input value was not a valid phone number` | A phone number that does not start with `+` (step 1) |
| `400` | `A contact person relationship needs an organization: name an existing company or store in "organization".` | No `organization`, one that is not stored, or a person (step 2) |
| `400` | `failed coercion` at `/supplierStatus`, `The input value was not a valid 'Active'` | A status outside `Active`, `Inactive`, `Pending`, or in another case (step 3) |
| `200`, nothing stored | | `defaultCurrency` written by a key without `geo:read` (step 3); any `PATCH` under `supply-chains:read` |
| `400` | `The end date, if specified, must be greater than the start date.` | A certification whose `validTo` is earlier than its `validFrom` (step 5) |
| `400` | `Missing or invalid member 'audited' of the input object. Expected object of type agent` | A site audit without `audited` (step 7) |
| `400` | `Found no matching 'site audit' using this index. Check identifiers.` (the type named is the one posted) | A `POST` of a new contact, certification standard, certification or site audit under `supply-chains:read`: the write scope is missing |
| `404` | `The requested resource was not found.` | A `revoke` at a trade restriction that is not there (step 8) |
| `400` | `Missing or invalid member 'currency' of the input object. Expected object of type currency` | An order without `currency` (step 9) |
| `400` | `Could not establish an identity of type currency from the data included in the "currency" member of the input object` | An order sent with a key without `geo:read` (step 9) |
| `400` | `Invalid supplier match. All suppliers must match exactly one existing agent` | An order whose `supplier` matches no agent and carries no `name` (step 10) |
| `409` | `Only a trade relationship with a manufacturer can be deleted.` | `DELETE` of a trade relationship that does not carry `supplierIsManufacturer: true` and whose supplier is the `manufacturer` of no manufacturer relationship (step 11) |
| `400` | `A buyer sub trade relationship needs a parent: name an existing trade relationship in "parent".` | No `parent`, or one that is not stored (step 12) |
| `400` | `A buyer sub trade relationship needs a customer: name an existing agent in "customerAgent".` | No `customerAgent`, or one that is not stored (step 12) |
| `409` | `The customer already has a trade relationship of its own with this supplier.` | A sub relationship for a buyer that has a trade relationship of its own with the supplier, or for the customer of the parent (step 12) |
| `409` | `The parent and the customer of a buyer sub trade relationship cannot be changed.` | A write under a sub relationship's identifier with another `parent` or `customerAgent` (step 14) |
| `200`, nothing removed | | `[]` written to `contactPersons` or `subRelationships`: both lists are read-only (steps 2 and 15) |

---

## Related

- [Working with Customers](../../reference/working-with/customers.md) - Agents, the contact lists, contact persons, trade relationships and buyer sub trade relationships
- [Supplier Compliance](../../reference/working-with/supplier-compliance.md) - Manufacturer relationships, certification standards, certifications, site audits and verified documents
- [Trade Restrictions](../../reference/working-with/supplier-compliance.md#trade-restrictions) - The validity window, notes, `revoke` and `DELETE`
- [Working with Purchasing](../../reference/working-with/purchasing.md) - Purchase orders, deliveries, and what a new order takes from the trade relationship
- [A Purchase Order from Draft to Goods Receipt](purchase-orders.md) - The order of step 9, continued to the goods receipt
- [Calendars and Supply Route Schedules](calendars-and-supply-routes.md) - When the supplier delivers
- [Labels](labels.md) - Creating labels
- [Credentials](../../reference/credentials.md) - Scopes and API keys
