# Answering a GDPR Access Request

A customer asks what you hold about them. This guide takes a customer service tool from the request to the answer: the key it needs, finding the customer, reading who it is, and one request that answers everything CommerceOS holds about the person. It closes with the export a signed-in person asks for themselves.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Working with Customers → GDPR Considerations](../reference/working-with/customers.md#gdpr-considerations) | [Credentials](../reference/credentials.md) | [Provisioning Users and Access](provisioning-users.md)

---

## Before You Start

**The key.** Steps 1 to 3 were sent with one key that holds these five scopes and has your company as its `node` (see [API-Key Credentials](../reference/credentials.md#api-key-credentials)):

| Scope | What it is for here |
|---|---|
| `customers:read` | The customers of your organization at `/v1/customers`, and the person behind each of them |
| `orders.sales:read` | The person's orders in the export |
| `orders.payments:read` | The person's payments in the export |
| `logistics:read` | The person's shipments in the export |
| `retail:read` | The person's receipts in the export |

The export holds orders, payments, shipments and receipts, and the key must read each of the four. The write scope of a family serves as well: `orders.sales:write`, `orders.payments:write`, `logistics:write`, and `retail:write` or `receipts:write`. A key that lacks one is refused with `403`: see step 3.

None of the five scopes writes anything. The export itself is asked for with a `PATCH` and stores nothing.

Step 4 is sent by the person's own credentials and needs the scope `me` alone.

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| Your company | `com.example.companyId=NORDIC-HOME`, Nordic Home AB | Nothing more |
| The customer | `com.example.customerId=CUST-1001`, Karin Kund, a person | A trade relationship with the agent that acts as supplier for your company (the company itself unless a customer owner is set), `com.example.relId=NORDIC-CUST-1001`, with your customer number `1001` in `customerId` |

On this page the customer has two e-mail addresses, a mobile number, a home address and a delivery address, has accepted the membership terms, and has one order of two widgets.

---

## Step 1 — Find the Customer

`/v1/customers` lists the trade relationships in which the agent that acts as supplier for your organization is the supplier: your company itself, or its customer owner where one is set (see [Relationships Created Implicitly by a Trade Order](../reference/resource-patterns.md#relationships-created-implicitly-by-a-trade-order)). Where a customer owner is set, a relationship that names your company as its supplier is not in the list: `~where(customerId=…)` answers `200` `[]` for it, a `GET` of `/v1/customers/{id}/customerAgent` answers `200` `null` and the export at `/v1/customers/{id}/customerAgent/gdprExportData` answers `404`. The customer is then found through the relationship with the customer owner, which an order of the customer creates.

The request usually comes with a customer number. Filter on it:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customers~where(customerId=1001)"
```

Response `200`:

```json
[{
  "@type": "trade relationship",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.relId": "NORDIC-CUST-1001"},
  "supplierAgent": {"@type": "company", "identifiers": {…}, "name": "Nordic Home AB"},
  "customerAgent": {"@type": "person", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.customerId": "CUST-1001"}, "fullName": "Karin Kund", "givenName": "Karin", "familyName": "Kund"},
  "customerId": "1001"
}]
```

What you carry on is the identifier of the relationship, here `com.example.relId=NORDIC-CUST-1001`, or its `key`. The person is reached through it.

Without a customer number, filter on the person: by family name, or by the identifier your own system has for the person.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customers~where(customerAgent/familyName=Kund)~just(identifiers,customerId,customerAgent)"

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customers~where(customerAgent/identifiers/com.example.customerId=CUST-1001)~just(identifiers,customerId)"
```

Both answer `200` with the same relationship. A filter that matches nobody answers `200` `[]`.

**`/v1/people` is not open to this key.** `GET /v1/people/com.example.customerId=CUST-1001` answers `404` under the five scopes: `customers:read` reaches a person as the customer of a relationship, not the collection of people. A key that holds `supply-chains:write` reads `/v1/people` and can ask for the export there, see [the other addresses](#the-other-addresses-of-the-export).

---

## Step 2 — Read Who It Is

Before you hand anything out, compare what the customer told you with what the register holds. The person is at `customerAgent` of the relationship. The three contact lists hold every e-mail address, phone number and postal address of the person; they are not in a plain read.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customers/com.example.relId=NORDIC-CUST-1001/customerAgent~with(emailAddresses,phoneNumbers,postalAddresses)"
```

Response `200`:

```json
{
  "@type": "person",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.customerId": "CUST-1001"},
  "fullName": "Karin Kund",
  "givenName": "Karin",
  "familyName": "Kund",
  "emailAddresses": ["karin.kund@work.example", "karin@example.com"],
  "phoneNumbers": [
    {"@type": "agent phone number", "role": "mobilePhone", "number": "+46701234567"}
  ],
  "postalAddresses": [
    {"@type": "agent postal address", "role": "deliveryAddress", "line1": "Kontorsvägen 2", "postalCode": "431 37", "cityName": "Mölndal", "countryCode": "SE"},
    {"@type": "agent postal address", "role": "homeAddress", "line1": "Ekgatan 7", "postalCode": "413 01", "cityName": "Göteborg", "countryCode": "SE"}
  ]
}
```

Read the lists, not the slots. `contactMethods` and `addresses` read one value of each role, so `contactMethods.email` is one of the two addresses above. The lists are not read in the order they were written: see [Every E-mail Address and Phone Number](../reference/working-with/customers.md#every-e-mail-address-and-phone-number) and [Every Postal Address](../reference/working-with/customers.md#every-postal-address).

---

## Step 3 — Ask for the Export

The export is the member `gdprExportData` of the person. It is run by writing `true` to it:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/customers/com.example.relId=NORDIC-CUST-1001/customerAgent/gdprExportData" \
  -H "Content-Type: application/json" \
  -d 'true'
```

Response `200`. The answer is one object (two values of an order line are left out here):

```json
{
  "name": "Karin Kund",
  "nationalIds": [],
  "nationalities": [],
  "emailAddresses": ["karin.kund@work.example", "karin@example.com"],
  "phoneNumbers": ["+46701234567"],
  "postalAddresses": ["SE\u001b\u001b413 01\u001bGöteborg\u001bEkgatan 7\u001b", "SE\u001b\u001b431 37\u001bMölndal\u001bKontorsvägen 2\u001b"],
  "relationships": [
    {"supplier": "Nordic Home AB", "consents": {"membershipTerms": true, "promotionalMaterial": false}, "from": "<time>", "to": "+275760-09-13T00:00:00.000Z"}
  ],
  "orders": [
    {"suppliersId": "<number>", "timestamp": "<time>", "customer": "Karin Kund", "supplier": "Nordic Home AB", "currency": "SEK", "total": "250",
     "items": [{"name": "Widget", "quantity": "2", "totalAmount": "250", "vatPercentage": "25", …}]}
  ],
  "payments": [],
  "shipments": [],
  "receipts": []
}
```

What the parts hold:

| Part | What it is |
|---|---|
| `name`, `nationalIds`, `nationalities` | The person's name, national IDs and nationalities |
| `emailAddresses`, `phoneNumbers`, `postalAddresses` | Every e-mail address, phone number and postal address of the person: the lists of step 2. A phone number is the number without its role. `postalAddresses` has one entry for each address: one string without its role, its parts separated by the control character U+001B (`\u001b` in the JSON): country, region, postal code, city, line 1, line 2. A part the address does not have is empty: the address of the example has no region and no line 2 |
| `relationships` | The trade relationships in which the person is the customer: the supplier by name, the two consents, and the period. An open end reads `+275760-09-13T00:00:00.000Z`, not `null` |
| `orders` | The orders in which the person is either party, each with its order number (`suppliersId`), time, parties, currency, total and lines |
| `payments`, `shipments`, `receipts` | The payments, shipments and receipts in which the person is either party. This customer has none. What a receipt and a payment hold is said below the table |

The parties in the export are names, not references: the answer is not made to be read back into the API. Before it is handed over, split each postal address at U+001B, and take an order line's figures from `quantity` and `totalAmount`: its `unitAmount` reads `"+"` and its `status` reads an object that names no status. Nothing is stored by the request, and it can be sent again at any time.

**A receipt and a payment of the export do not read as figures.** A receipt holds `receiptId`, `timestamp` and `total` as values. Its `currency` reads an object, not a currency code, and of each of its lines only `name` reads: `quantity`, `unitAmount`, `totalAmount` and `vatPercentage` read `"+"`. A payment holds `processorsId`, `payeesId`, `payer`, `payee` and `method`, and each of its transactions holds `id`, `timestamp` and `actions`; a transaction's `amount` reads `"+"` and its `currency` reads an object. Before the export is handed over, read the figures of a receipt at `GET /v1/receipts/receiptID=<receiptId>~with(currencyCode)`: its lines hold `quantity`, `unitAmount`, `totalAmount` and `vatPercentage`, and the receipt holds `currencyCode`. Read those of a payment in that receipt's `payments` (the entry whose `identifiers.transactionId` is the transaction's `id`, with `amount` and `currencyCode`), or at `GET /v1/payment-orders/payeesId=<payeesId>`, which answers the payment order with `limitAmount` and `currency`. `/v1/payment-orders/processorsId=<processorsId>` answers `404`.

**The export is answered to a write of `true` only.** A `GET` of the member answers `200` `null`, and so does a write of `false` or `null`. A body that is no boolean, such as `"yes"`, answers `400` `failed coercion` with the target type `person GDPR export or boolean` (`The input value was not a valid boolean`).

**A key that lacks one of the four families is refused.** The same request under a key with `customers:read`, `orders.sales:read` and `orders.payments:read` answers `403`, and `authorizedScopes` names the families the key lacks:

```json
{
  "@type": "forbidden",
  "error": "You are not authorized to perform this action.",
  "details": "The export holds the person's orders, payments, shipments and receipts. The key needs a scope that reads each of them.",
  "suggestion": "Try expanding the set of authorized scopes.",
  "authorizedScopes": ["logistics:read", "retail:read"]
}
```

There is no partial export: add the scopes to the key and send the request again.

**A relationship that is not there** answers `404`: `PATCH /v1/customers/com.example.relId=NO-SUCH/customerAgent/gdprExportData`.

### The Other Addresses of the Export

The same member answers at three more addresses, for a key that reaches the person there and holds the four families:

| Address | The scope that reaches the person |
|---|---|
| `/v1/people/{id}/gdprExportData` | `supply-chains:write` |
| `/v1/agents/{id}/gdprExportData`, for a person | `supply-chains:write` |
| `/v1/trade-relationships/{id}/customerAgent/gdprExportData` | `supply-chains:read` |

A company has no such member: the export is a person's.

---

## Step 4 — The Person's Own Export

A person who is signed in asks for their own data at `/v1/me`. The request needs the scope `me` and none of the four families: a customer app or a self-service page sends it with the person's own credentials.

```bash
curl -X PATCH -u ":karins-own-key" "https://example.app.heads.com/api/v1/me/gdprExportData" \
  -H "Content-Type: application/json" \
  -d 'true'
```

Response `200`, with the same object as in step 3: the name, the contact data, the relationship with its consents, the order.

`/v1/me` is the person of the caller's user, so no identifier is sent and one person cannot ask for another's data. `GET /v1/me` under the same credentials answers `200`:

```json
{"@type": "person", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.customerId": "CUST-1001"}, "fullName": "Karin Kund", "givenName": "Karin", "familyName": "Kund"}
```

The service desk key of steps 1 to 3 does not hold `me`: `PATCH /v1/me/gdprExportData` under it answers `404`.

---

## What Follows: Erasure

An access request is often followed by a request to be forgotten. The erasure is `gdprForgotten` on the person, it is final, and it is refused silently for a person who takes part in a trade order whose status is anything other than only `New` or only `Unreserved`: see [GDPR Considerations](../reference/working-with/customers.md#gdpr-considerations). It is written at `/v1/people/{id}`, which the key of this guide does not reach: a `PATCH` there under the five scopes answers `404`.

After the erasure there is nothing to export. The request of step 3 for a person who was forgotten answers `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "A forgotten person has no data to export."
}
```

---

## What This Leaves on the Tenant

Nothing. Steps 1 and 2 read. The export of steps 3 and 4 is asked for with a `PATCH` and stores nothing, and the requests that were refused changed nothing.

| What | How to remove it |
|---|---|
| Nothing is created or changed by the requests of this guide | There is nothing to remove |

The erasure is not sent in this guide.

---

## What Can Go Wrong

| Status | Message | Cause |
|---|---|---|
| `404` | `The requested resource was not found.` | `/v1/people/{id}` or `/v1/people/{id}/gdprExportData` under `customers:read`: reach the person through `/v1/customers/{id}/customerAgent` (step 1) |
| `200` `[]` | | A filter on `/v1/customers` that matches no customer of your organization (step 1) |
| `200` `null` | | A `GET` of `gdprExportData`, or a write of `false` or `null`: write `true` (step 3) |
| `400` | `failed coercion`, target type `person GDPR export or boolean`, `The input value was not a valid boolean` | A body that is no boolean, such as `"yes"` (step 3) |
| `403` | `You are not authorized to perform this action.` `details`: `The export holds the person's orders, payments, shipments and receipts. The key needs a scope that reads each of them.` | The key lacks one or more of the four families; `authorizedScopes` names them (step 3) |
| `404` | `The requested resource was not found.` | A relationship or a person that is not there (step 3); `/v1/me/gdprExportData` under a key without the scope `me` (step 4) |
| `409` | `A forgotten person has no data to export.` | The person was erased with `gdprForgotten` |

---

## Related

- [Working with Customers → GDPR Considerations](../reference/working-with/customers.md#gdpr-considerations) - The export's member and the erasure
- [Working with Customers → Every Postal Address](../reference/working-with/customers.md#every-postal-address) and [Every E-mail Address and Phone Number](../reference/working-with/customers.md#every-e-mail-address-and-phone-number) - The contact lists of an agent
- [Working with Customers → Trade Relationships](../reference/working-with/customers.md#trade-relationships) - The relationship between your company and a customer, and its consents
- [Credentials](../reference/credentials.md) - Scopes, and what `customers:read` reaches
- [Provisioning Users and Access](provisioning-users.md) - Creating the key
