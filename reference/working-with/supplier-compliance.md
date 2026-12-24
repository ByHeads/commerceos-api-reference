# Supplier Compliance: Manufacturer Relationships, Certifications and Site Audits

This page covers the records an organization keeps on the suppliers and factories it follows up: the manufacturer relationship, certification standards, the certifications issued under them, site audits, and who verified a certificate document.

---

## Table of Contents

1. [Overview](#overview)
2. [Scopes](#scopes)
3. [Manufacturer Relationships](#manufacturer-relationships)
4. [Certification Standards](#certification-standards)
5. [Certifications](#certifications)
6. [Site Audits](#site-audits)
7. [Who Verified a Document](#who-verified-a-document)
8. [Endpoint Matrix](#endpoint-matrix)
9. [Pitfalls](#pitfalls)
10. [Related Guides](#related-guides)

---

## Overview

- A **manufacturer relationship** (`/v1/manufacturer-relationships`) is the record of a manufacturer that an organization monitors, with a description and labels of the monitor's own.
- A **certification standard** (`/v1/certification-standards`) is "A standard an organization can be certified under, such as ISO 9001, GOTS or Fairtrade."
- A **certification** (`/v1/certifications`) is "A certifying body's attestation that an organization conforms to a certification standard, for a period."
- A **site audit** (`/v1/site-audits`) is "An audit of an organization's site, with its outcome and the corrective actions it asked for."

An organization has no list of its certifications or audits: `/v1/companies/{id}/certifications` and `/v1/companies/{id}/siteAudits` are `404`. Filter the two collections by the organization instead.

The certificate itself, as a document, is a file among the organization's `attachments`: see [Who Verified a Document](#who-verified-a-document).

---

## Scopes

All four collections are read under `supply-chains:read` and written under `supply-chains:write`. Under `suppliers:read` or `logistics:read` alone the certification and site audit collections are `404`.

Under `supply-chains:read`:

| Request | Answer |
|---|---|
| A `PATCH` | `200`, and nothing is stored |
| A `DELETE` | `200` `{"deletedCount": 0, "info": "Nothing happened"}` |
| A `POST` of a new certification standard, certification or site audit | `400` `Found no matching 'certification' using this index. Check identifiers.` (the type named is the one posted). It reads as a wrong identifier and is the missing write scope |

A manufacturer relationship's `labels` reads `[]` unless the key holds `labels:read` too.

---

## Manufacturer Relationships

| Member | Type | What it is |
|---|---|---|
| `identifiers` | object | "The identifiers used to identify this manufacturer relationship" |
| `manufacturerId` | string | "The ID assigned to this manufacturer from the monitor's perspective" |
| `monitor` | agent reference | "The agent that monitors the manufacturer". Set on create and read-only after it |
| `manufacturer` | agent reference | "The manufacturer in the relation". Set on create and read-only after it |
| `manufacturerStatus` | `Active` \| `Inactive` \| `Pending` | "The status of the manufacturer relationship, from the monitor's perspective". A new relationship reads `Active`. Another value answers `400` `failed coercion` |
| `intervalStart`, `intervalEnd` | datetime, read-only | The start and the end of the relationship. A new one starts at the time of the request and has an open end, which reads `+275760-09-13T00:00:00.000Z` |
| `monitorsDescription` | string | "A description of the manufacturer from the monitor's perspective". `null` clears it |
| `labels` | array | "The labels assigned to this manufacturer relationship" |

A plain `GET` holds every member that has a value. `POST /v1/manufacturer-relationships` answers `200`:

```bash
POST /v1/manufacturer-relationships
[{
  "identifiers": {"com.example.manufacturerRelId": "MR-1"},
  "manufacturerId": "M-1",
  "monitor": {"identifiers": {"com.example.companyId": "CHAIN"}},
  "manufacturer": {"identifiers": {"com.example.companyId": "MAKER"}},
  "monitorsDescription": "Makes our denim"
}]
```

```json
[{
  "@type": "manufacturer relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.manufacturerRelId": "MR-1"},
  "manufacturerId": "M-1",
  "monitor": {"@type": "company", "identifiers": {…}, "name": "Chain AB"},
  "manufacturer": {"@type": "company", "identifiers": {…}, "name": "Maker Ltd"},
  "manufacturerStatus": "Active",
  "intervalStart": "2026-12-22T02:13:05.776Z",
  "intervalEnd": "+275760-09-13T00:00:00.000Z",
  "monitorsDescription": "Makes our denim",
  "labels": []
}]
```

**Labels** are written as on other labelled objects: `{"labels": {"add": […]}}` and `{"labels": {"remove": […]}}` in a `PATCH`, or the whole list with `PUT …/labels`.

```bash
PATCH /v1/manufacturer-relationships/com.example.manufacturerRelId=MR-1
{"labels": {"add": [{"identifiers": {"com.example.labelId": "audited"}}]}}
```

The answer is `200` with the relationship, and its `labels` holds the label:

```json
"labels": [{"@type": "label", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.labelId": "audited"}, "title": "Audited", …}]
```

- A `PATCH` with `"labels": []` removes no label. `PUT /v1/manufacturer-relationships/{id}/labels` with `[]` removes them all and answers `[]`.
- `~where(monitorsDescription=…)` filters the collection.
- A `PATCH` of `monitor`, `manufacturer`, `intervalStart` or `intervalEnd` answers `200` and changes nothing: read the relationship back.
- A `DELETE` of a manufacturer relationship answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the relationship stays.

The trade relationship with a manufacturer is another object: the relationship in which the factory is the supplier and the party it manufactures for, a supplier of yours that uses the factory, is the customer, marked with `supplierIsManufacturer`. A `DELETE` removes a trade relationship that carries the mark, or whose supplier is the `manufacturer` of a manufacturer relationship, and no other: see [Working with Customers → Deleting a Trade Relationship](customers.md#deleting-a-trade-relationship).

---

## Certification Standards

"A standard an organization can be certified under, such as ISO 9001, GOTS or Fairtrade. A certification names one. A standard cannot be deleted."

| Member | Type | What it is |
|---|---|---|
| `identifiers` | object | "The identifiers used to identify this certification standard" |
| `name` | string | "The name of the certification standard" |

```bash
POST /v1/certification-standards
[{"identifiers": {"com.example.standardId": "iso-9001"}, "name": "ISO 9001"}]
```

`200`:

```json
[{"@type": "certification standard", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.standardId": "iso-9001"}, "name": "ISO 9001"}]
```

A standard is renamed by `PATCH`. `DELETE /v1/certification-standards/com.example.standardId=iso-9001` answers `400`:

```json
{"@type": "bad request", "error": "The request was invalid and could not be processed.", "details": "A certification standard cannot be deleted."}
```

---

## Certifications

"A certifying body's attestation that an organization conforms to a certification standard, for a period. List the certifications of one organization with a filter on `certifiedEntity`."

| Member | Type | What it is |
|---|---|---|
| `identifiers` | object | "The identifiers used to identify this certification" |
| `certifiedEntity` | agent reference | "The organization that is certified. Required on creation, and cannot be changed afterwards." |
| `certificationStandard` | reference | "The standard the certification is issued under. It cannot be cleared once set." |
| `certifyingBody` | agent reference | "The organization that issued the certification". `null` clears it |
| `validFrom` | datetime | "The start of the period the certification is valid for" |
| `validTo` | datetime | "The end of the period the certification is valid for" |
| `status` | string (read-only) | Where the period stands today: `Active` when it holds now, `Expired` when it has ended, `Pending` when it has not started. A certification with neither `validFrom` nor `validTo` reads `"status": null`; with one of the two, the status is computed from that one |

A plain `GET` holds every member that has a value. `POST /v1/certifications` answers `200`:

```bash
POST /v1/certifications
[{
  "identifiers": {"com.example.certificationId": "acme-iso-9001"},
  "certifiedEntity": {"identifiers": {"com.example.companyId": "ACME"}},
  "certificationStandard": {"identifiers": {"com.example.standardId": "iso-9001"}},
  "certifyingBody": {"identifiers": {"com.example.companyId": "DNV"}},
  "validFrom": "2024-01-01T00:00:00Z",
  "validTo": "2027-01-01T00:00:00Z"
}]
```

```json
[{
  "@type": "certification",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.certificationId": "acme-iso-9001"},
  "certifiedEntity": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
  "certificationStandard": {"@type": "certification standard", "identifiers": {…}, "name": "ISO 9001"},
  "certifyingBody": {"@type": "company", "identifiers": {…}, "name": "DNV"},
  "validFrom": "2024-01-01T00:00:00.000Z",
  "validTo": "2027-01-01T00:00:00.000Z",
  "status": "Active"
}]
```

- **`status` is computed from the period at the time of the read.** With the period moved to 2027-06-01 to 2028-01-01 the same certification reads `Pending`; with 2020-06-01 to 2021-01-01 it reads `Expired`. A write of `status` answers `200` and changes nothing.
- **Two certifications of one organization under one standard are allowed.**
- **The certifications of one organization** are a filter on the collection:

```bash
GET /v1/certifications~where(certifiedEntity/identifiers/com.example.companyId=ACME)~just(identifiers,status,validTo)
GET /v1/certifications~where(status=Active)~orderBy(validTo)
GET /v1/certifications~where(certificationStandard/identifiers/com.example.standardId=iso-9001)~just(identifiers,status,validTo)
```

- **`DELETE /v1/certifications/{id}`** answers `{"deletedCount": 1, "info": "Deleted 1 items"}`, and a `GET` at the identifier then answers `200` `null`. The standard and the organization stay. A certification made again under the old identifier is a new object with a new key.

| Request | Answer |
|---|---|
| A create without `certifiedEntity` | `400` `Missing or invalid member 'certifiedEntity' of the input object. Expected object of type agent` |
| A `PATCH` with another `certifiedEntity`, or `null` | `400` `The certified entity of a certification cannot be changed.` |
| `"certificationStandard": null` | `400` `The standard of a certification cannot be cleared.` |
| A `validTo` earlier than the `validFrom` | `400` `The end date, if specified, must be greater than the start date.` Equal dates are accepted: the certification is made, and its `validTo` reads one millisecond after its `validFrom` |
| A text that is no date | `400` `failed coercion` at `/validFrom`, `The input value was not a valid date-time` |

---

## Site Audits

"An audit of an organization's site, with its outcome and the corrective actions it asked for. List the audits of one organization with a filter on `audited`."

| Member | Type | What it is |
|---|---|---|
| `identifiers` | object | "The identifiers used to identify this site audit" |
| `audited` | agent reference | "The organization that was audited. Required on creation, and cannot be changed afterwards." |
| `auditor` | agent reference | "The person or organization that carried out the audit" |
| `timestamp` | datetime | "When the audit took place" |
| `outcome` | `Pass` \| `ConditionalPass` \| `Fail` \| null | "The outcome of the audit" |
| `correctiveActions` | string | "The corrective actions the audit asked for, as free text" |

`audited` is the only member a create needs. `null` clears each of the other four. A plain `GET` holds every member that has a value. `POST /v1/site-audits` answers `200`:

```bash
POST /v1/site-audits
[{
  "identifiers": {"com.example.auditId": "acme-audit-2026"},
  "audited": {"identifiers": {"com.example.companyId": "ACME"}},
  "auditor": {"identifiers": {"com.example.companyId": "DNV"}},
  "timestamp": "2026-03-14T08:30:00Z",
  "outcome": "ConditionalPass",
  "correctiveActions": "Fire exits to be kept clear; re-inspection in June."
}]
```

```json
[{
  "@type": "site audit",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.auditId": "acme-audit-2026"},
  "audited": {"@type": "company", "identifiers": {…}, "name": "Acme Supplies"},
  "auditor": {"@type": "company", "identifiers": {…}, "name": "DNV"},
  "timestamp": "2026-03-14T08:30:00.000Z",
  "outcome": "ConditionalPass",
  "correctiveActions": "Fire exits to be kept clear; re-inspection in June."
}]
```

The audits of one organization are a filter on the collection:

```bash
GET /v1/site-audits~where(audited/identifiers/com.example.companyId=ACME)~orderBy(timestamp:desc)~just(identifiers,timestamp,outcome)
GET /v1/site-audits~where(outcome=Fail)
```

`DELETE /v1/site-audits/{id}` answers `{"deletedCount": 1, "info": "Deleted 1 items"}` and the audit is gone.

| Request | Answer |
|---|---|
| A create without `audited` | `400` `Missing or invalid member 'audited' of the input object. Expected object of type agent` |
| A `PATCH` with another `audited` | `400` `The audited organization of a site audit cannot be changed.` |
| `"outcome": "Passed"` | `400` `failed coercion` at `/outcome`, one entry for each value of the set |
| `"timestamp": "soon"` | `400` `failed coercion` at `/timestamp`, `The input value was not a valid date-time` |

---

## Who Verified a Document

A certificate or an audit report is kept as a file among the organization's `attachments` (`/v1/companies/{id}/attachments`; see [Working with Products → Files](products.md#files) for the members of a file). A file has `verified`, `verifiedAt` and `verifiedBy`: "The user who last marked the document as verified; set by writing `verified`".

`PATCH /v1/companies/com.example.companyId=ACME/attachments/com.example.fileId=cert-1` with `{"verified": true}` answers `200`:

```json
{"@type": "file", "identifiers": {"@type": "file identifiers", "key": "<key>", "com.example.fileId": "cert-1"}, "name": "cert.pdf", "mediaType": "application/pdf", "contentUrl": "https://example.app.heads.com/files/<key>", "verified": true}
```

`GET …/attachments/com.example.fileId=cert-1~just(verified,verifiedAt,verifiedBy)` then answers `200`:

```json
{
  "@type": "file",
  "verified": true,
  "verifiedAt": "2026-12-22T02:13:28.865Z",
  "verifiedBy": {"@type": "user", "identifiers": {"@type": "user identifiers", "key": "<key>", "userId": "U00001"}, "agent": {"@type": "person", "identifiers": {…}}, …}
}
```

- **`verifiedBy` is read-only and is not in a plain `GET` of the file.** A write of it answers `200` and changes nothing.
- **It is the user of the key that wrote `verified: true`.** Written by a key without a user, `verified` and `verifiedAt` are set and `verifiedBy` reads `null`.
- **The first verifier stays.** `verified: true` on a file that is verified already stamps nothing.
- **`verified: false` empties `verifiedAt` and `verifiedBy`.** `true` after it stamps the new caller.
- **Scopes.** The attachment needs `media:read` beside the scope that reaches its owner; without it the attachment reads `null`. Writing `verified` takes `media:write` beside `supply-chains:write`. Under `supply-chains:write` with `media:read` the `PATCH` answers `200` with `"verified": false` in the file and stores nothing; with no media scope it answers `404`. `verifiedBy` needs `users:read` on top: without it the member reads `null`, which is not proof that nobody verified the document.

---

## Endpoint Matrix

| Operation | Method | Endpoint |
|---|---|---|
| List, create manufacturer relationships | GET, POST | `/v1/manufacturer-relationships` |
| Read, change one | GET, PATCH | `/v1/manufacturer-relationships/{id}` |
| Replace its labels | PUT | `/v1/manufacturer-relationships/{id}/labels` |
| List, create certification standards | GET, POST | `/v1/certification-standards` |
| Read, rename one | GET, PATCH | `/v1/certification-standards/{id}` |
| List, create certifications | GET, POST | `/v1/certifications` |
| Read, change, remove one | GET, PATCH, DELETE | `/v1/certifications/{id}` |
| List, create site audits | GET, POST | `/v1/site-audits` |
| Read, change, remove one | GET, PATCH, DELETE | `/v1/site-audits/{id}` |
| Mark a document as verified | PATCH | `/v1/companies/{id}/attachments/{fileId}` |

---

## Pitfalls

| Mistake | Result | Fix |
|---|---|---|
| Naming a standard or a certified organization by an identifier that names nothing | `200`, and a bare object is created: a standard with no name, an agent with no type of its own | Create the standard and the party first, or describe the standard whole in the body |
| `DELETE` of a certification standard | `400` `A certification standard cannot be deleted.` | Rename it, or leave it unused |
| `DELETE` of a manufacturer relationship | `200` `Nothing happened`, and it stays | No request removes it |
| `PATCH` with `"labels": []` on a manufacturer relationship | `200`, and no label is removed | `PUT …/labels` with `[]`, or `{"labels": {"remove": […]}}` |
| A `POST` under `supply-chains:read` | `400` `Found no matching '…' using this index. Check identifiers.` | Grant `supply-chains:write` |
| Reading `verifiedBy` without `users:read` | `null` | Grant `users:read` beside `media:read` |
| Writing `verified` with `media:read` and not `media:write` | `200` with `"verified": false`, and nothing is stored | Grant `media:write` beside `supply-chains:write` |
| Counting on a certification's key after it was deleted and made again | The new certification has a new key | Address it by your own identifier |

---

## Related Guides

- [Customers](customers.md) - Companies, contact persons, trade relationships and the `DELETE` of a relationship with a manufacturer
- [Suppliers End to End](../../guide/examples/suppliers.md) - One story, request by request: a supplier's factory with its manufacturer relationship, a certification, a verified certificate and a site audit
- [Purchasing](purchasing.md) - Purchase orders, and the manufacturer of an order row
- [Assortments](assortments.md#suppliers-and-manufacturers-as-owners) - Suppliers and manufacturers as assortment owners
- [Products → Files](products.md#files) - The members of a file
- [Labels](../../guide/examples/labels.md) - Creating labels
- [Credentials](../credentials.md) - Scopes
