# Configuration & Reference Data Examples

Curl examples for countries, languages, templates, mapped types, dynamic properties, payment methods, discount/return reasons, delivery/payment terms, sales channels, customer groups, sync webhooks, shortened links, key-value stores, config API, order numbering serials, and EPI integrations.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> `com.heads.id=ourcompany` stands for your own company. Read its identifiers with
> `GET /v1/company~just(identifiers,name)` and use one of them. The read takes `org:read` and answers
> the company the key is bound to. A key bound to a store, or to no organization, reads `null` there,
> and a store's key does not read its company at `GET /v1/store` either: the identifier then comes from
> whoever holds a key bound to the company.

> **See also:** [Examples Index](../examples.md) | [Reference Documentation](../../reference/)

---

## Countries & Geography

```bash
# List all countries
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/countries"

# Get country by code
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/countries/countryCode=SE"

# Get country with child places (e.g., cities, regions)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/countries/countryCode=SE~with(children)"

# List all cities
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/cities"

# Update a country's name. A country cannot be made: every ISO 3166-1 alpha-2
# code is there from the start, and a code outside the list answers 404
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/countries/countryCode=NO" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"countryCode": "NO"},
    "name": "Norway"
  }'
```

---

## Languages

```bash
# List all languages
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/languages"

# Get language by code
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/languages/languageCode=sv"

# Create/update language
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/languages/languageCode=nb" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"languageCode": "nb"},
    "name": "Norwegian Bokmal"
  }'
```

---

## Templates

```bash
# List all templates
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/templates"

# Get template by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/templates/templateId=default-receipt-template-se"

# Create a template. templateLanguage is LiquidJS, the language the server renders;
# domainType names what the template renders, here a receipt
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/templates" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"templateId": "custom-receipt"},
    "name": "Custom Receipt Template",
    "templateLanguage": "LiquidJS",
    "mimeType": "text/plain",
    "domainType": "Receipt",
    "text": "RECEIPT\n========\n{% for item in items %}{{ item.quantity }} x {{ item.totalAmount }}\n{% endfor %}--------\nSold by {{ seller.name }}"
  }'

# Render a receipt with it (pos:read beside the scope of the receipt)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=EXA00000000001~renderTemplate(templateId=custom-receipt)"
# → "RECEIPT\n========\n1 x 1543.13\n--------\nSold by Harbour store"

# Update template
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/templates/templateId=custom-receipt" \
  -H "Content-Type: application/json" \
  -d '{"text": "RECEIPT v2\n========\n{% for item in items %}{{ item.quantity }} x {{ item.totalAmount }}\n{% endfor %}--------\nSold by {{ seller.name }}\nThank you!"}'
```

`templateLanguage` is stored as written, and only `LiquidJS` is rendered: a template stored as `handlebars` or `liquid` answers `400` `Template '<id>' is written in '<language>', which cannot be rendered.` at `~renderTemplate`. A template without a `domainType` is a building block of other templates and answers `400` `Template '<id>' has no domain type, so it cannot be rendered on its own.` See [Receipts → A Receipt as Text](../../reference/receipts.md#a-receipt-as-text).

---

## Mapped Types

```bash
# List all mapped types
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/mapped-types"

# Get mapped type by name
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/mapped-types/mappedTypeName=com.heads.receipt-csv"

# Create a mapped type
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/mapped-types" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"mappedTypeName": "com.example.product-export"},
    "body": {
      "sku": "identifiers/com.example.sku",
      "name": "name",
      "price": "prices~first/amount"
    }
  }'

# Use mapped type in query
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~map(com.example.product-export)~take(10)"

# One object for all receipts: a bundle of your own, an array body that ends in "~first"
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/mapped-types" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"mappedTypeName": "com.example.receipt-bundle"},
    "active": true,
    "body": [
      {
        "receipts": "$prior~map(com.heads.receipt-csv)",
        "items": "$prior~just(items~map(com.heads.receipt-item-csv))/*items~flat"
      },
      "~first"
    ]
  }'
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~map(com.example.receipt-bundle)"
# {"receipts": [{"Receipt ID": "EXA00000000001", …}, …], "items": [{"Receipt ID": "EXA00000000001", …}, …]}
# The default mapped type com.heads.receipts-zip ends in "$first" and answers 200 null: do not use it

# Map request bodies on write: a PUT whose body is mapped with the named mapped type
# (body {"identifiers": {"com.example.sku": "sku"}, "name": "title", "status": "state"}) before it is written
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -H "X-Request-Map: com.example.product-import" \
  -d '[{"sku":"P-001","title":"Mapped Product","state":"Active"}]'
```

> **`X-Request-Map` works on `PUT` only**
>
> A `POST` or a `PATCH` that carries the header answers `500` `internal error` with `details` `There is no active transaction.`, and nothing is stored. A header that names no mapped type, or one without a body, answers `404` `There is no active mapped type with name '<name>'`, and nothing is written. `active` is not read: a mapped type that reads `"active": false` still maps the body. See [Mapped Types → Request Mapping](../../reference/mapped-types.md#request-mapping-x-request-map).

---

## Dynamic Properties

Namespaced members an integration adds to a concept without a schema change. Register once at deploy time, then use the key on individual records. Full rules — including which write scope each collection's registry sits behind — in [Dynamic Properties](../../reference/resource-patterns.md#dynamic-properties).

```bash
# List the dynamic properties defined on products
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic"

# Register one (needs products:write)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic" \
  -H "Content-Type: application/json" \
  -d '{"com.example.tracking": {"propertyType": "string", "description": "Carrier tracking id"}}'

# The response is the registry as it stands - if com.example.tracking is not in it,
# the write was dropped for want of a write scope. There is no error to catch.

# Read one property's definition
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic/com.example.tracking"

# Change only the description - never re-register just to reword it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic/com.example.tracking/description" \
  -H "Content-Type: application/json" \
  -d '"Carrier tracking number"'

# requiredOnCreate can go straight in the registration body above; this leaf sets it
# without re-registering. Either way, a later registration that omits the flag clears it.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic/com.example.tracking/requiredOnCreate" \
  -H "Content-Type: application/json" \
  -d 'true'

# Set the value on a record - a top-level namespaced key, not under properties
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=WIDGET-001" \
  -H "Content-Type: application/json" \
  -d '{"com.example.tracking": "TRK-99"}'

# Read it back - values are non-essential, and ~withAll does NOT include them
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=WIDGET-001~with(com.example.tracking)"

# Remove the registration - this also stops every stored value reading
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic" \
  -H "Content-Type: application/json" \
  -d '{"com.example.tracking": null}'
```

> **Two things that surprise people.** Registering under a scope that only *reads* the collection is a `200` that registers nothing, so a deploy step can stop working silently after a key is re-scoped — check the response body rather than the status ([gotcha 43](../../reference/common-gotchas.md#43-registering-a-dynamic-property-under-a-read-scope-is-a-silent-200)). And re-registering a property with a *different* `propertyType`, or removing it, makes its values stop reading on every record of the concept at once; re-registering with the same `propertyType` is safe ([gotcha 44](../../reference/common-gotchas.md#44-retyping-a-dynamic-property-blanks-it-on-every-record)).

---

## Payment Methods

```bash
# List all payment methods
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-methods"

# Get payment method by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-methods/methodId=com.heads.cash"

# Create a payment method (no description field supported)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-methods" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"methodId": "com.example.gift-card"},
    "name": "Gift Card"
  }'

# Update payment method
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/payment-methods/methodId=com.example.gift-card" \
  -H "Content-Type: application/json" \
  -d '{"name": "Store Gift Card"}'
```

---

## Discount & Return Reasons

```bash
# List discount reasons
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/discount-reasons"

# Create discount reason (no description field supported). A reason is active
# unless `active` is set to `false`; to inactivate one later, PATCH {"active": false}
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.reasonId": "EMPLOYEE"},
    "name": "Employee Discount"
  }'

# A discount reason for certain product groups only. applicableProductGroups is in the plain read:
# "The product groups this reason applies to. Empty means every product. The till offers the
# reason for a product in one of the groups or below it."
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.reasonId": "DAMAGED"},
    "name": "Damaged",
    "applicableProductGroups": [{"identifiers": {"com.example.groupId": "shoes"}}]
  }'
# 201 {"@type":"discount reason","identifiers":{…,"com.example.reasonId":"DAMAGED"},"name":"Damaged","active":true,
#      "applicableProductGroups":[{"@type":"product group","identifiers":{…,"com.example.groupId":"shoes"},"name":"Shoes"}]}

# Add one group, take one out. A plain list in a PATCH, or a PUT at
# /discount-reasons/{id}/applicableProductGroups, replaces the list; [] empties it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-reasons/com.example.reasonId=DAMAGED" \
  -H "Content-Type: application/json" \
  -d '{"applicableProductGroups": {"add": [{"identifiers": {"com.example.groupId": "outlet"}}]}}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-reasons/com.example.reasonId=DAMAGED" \
  -H "Content-Type: application/json" \
  -d '{"applicableProductGroups": {"remove": [{"identifiers": {"com.example.groupId": "shoes"}}]}}'
# The groups are products' side: reading them takes products:read beside the discount scope
# (without it the list reads []), and a list written with a key that does not reach the
# product groups answers 200 and leaves the reason with no groups. A reference to a group
# that does not exist creates the group.

# List return reasons
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/return-reasons"

# Create return reason (no description field; use usedForReturns + restock)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/return-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.reasonId": "DEFECTIVE"},
    "name": "Defective Product",
    "usedForReturns": true,
    "restock": false
  }'

# A return reason for certain product groups only. applicableProductGroups is in the plain read,
# [] on a reason for every product: "The product groups this reason applies to. Empty means every
# product. The till offers the reason for a product in one of the groups or below it."
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/return-reasons/com.example.reasonId=DEFECTIVE" \
  -H "Content-Type: application/json" \
  -d '{"applicableProductGroups": [{"identifiers": {"com.example.groupId": "tools"}}]}'
# 200, the reason

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/return-reasons/com.example.reasonId=DEFECTIVE~just(name,applicableProductGroups)"
# {"@type":"return reason","name":"Defective Product",
#  "applicableProductGroups":[{"@type":"product group","identifiers":{"@type":"common identifiers","key":"…","com.example.groupId":"tools"},"name":"Tools"}]}

# A list in a PATCH, or a PUT at /return-reasons/{id}/applicableProductGroups, replaces the list;
# [] and null empty it. One group leaves the list with a DELETE; the group itself stays
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/return-reasons/com.example.reasonId=DEFECTIVE/applicableProductGroups/com.example.groupId=tools"
# 200 {"deletedCount": 1, "info": "Deleted 1 items"}

# The reason is under retail:read and retail:write, and the groups are products' side: under
# retail:read alone the list reads [], and with products:read beside it the groups. A reason created
# or changed under retail:write without a products scope answers 200 and stores no group: read it back.
```

---

## Delivery & Payment Terms

```bash
# List delivery terms
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/delivery-terms"

# Create a delivery term through the collection for its code.
# The collection fixes the code, so there is no incotermCode to send.
# The location is a place, named by an external identifier of its own or by its key (identifiers.key).
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/fob-delivery-terms" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.termId": "FOB-STOCKHOLM"},
    "location": {
      "identifiers": {"com.example.placeId": "STOCKHOLM-PORT"}
    }
  }'

# The same term through the generic collection, where the code selects the type.
# The response names what it became - a "fob delivery term", not the collection
# you posted to.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/incoterm-delivery-terms" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.termId": "FOB-GOTHENBURG"},
    "incotermCode": "FOB"
  }'

# List payment terms
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-terms"

# Create payment term (no description field supported)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-terms" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.termId": "NET30"},
    "name": "Net 30"
  }'
```

> **`incotermCode` decides the term's type, so a mismatched code moves the record.** Posting to `/v1/cfr-delivery-terms` with `"incotermCode": "DDP"` answers `200` naming a `ddp delivery term`, and that record is then absent from `/v1/cfr-delivery-terms` entirely. Omit the code when the collection already implies it, and check the `@type` you get back against the one the collection implies. See [Incoterms](../../reference/working-with/stock.md#incotermcode-is-the-type-not-a-label) and [gotcha 48](../../reference/common-gotchas.md#48-a-member-write-can-move-a-record-to-another-collection).

Each Incoterm code has a status of its own, `Active`, `Inactive` or `Pending`, at the collection for the code:

```bash
# Read the status of the FOB code: "Active" when none is set
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/fob-delivery-terms/status"

# Set it; the answer is the new value, "Inactive"
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/fob-delivery-terms/status" \
  -H "Content-Type: application/json" \
  -d '"Inactive"'
```

See [The Status of a Code](../../reference/working-with/stock.md#the-status-of-a-code).

---

## Sales Channels

```bash
# List all sales channels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sales-channels"

# Get sales channel by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sales-channels/com.example.channelId=webshop"

# Get sales channel products
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sales-channels/com.example.channelId=webshop/products"

# Create a sales channel
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/sales-channels" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.channelId": "webshop"},
    "name": "Online Webshop"
  }'
```

---

## Customer Groups

> For full documentation on customer group management, membership assignment, and using groups with discount rules, see [Working with Customers — Customer Groups](../../reference/working-with/customers.md#customer-groups) and [Discount Rules — Buyer Conditions](./discount-rules.md#customer-groups-and-buyer-conditions).

```bash
# List all customer groups
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customer-groups"

# Get customer group by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customer-groups/com.example.groupId=vip"

# Get customer group members: the trade relationships in this group whose supplier
# is the group's owner. A relationship can be put in another agent's group with 201
# (POST /v1/trade-relationships/<id>/groups); it is then in no group's members
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customer-groups/com.example.groupId=vip/members"

# Create a customer group
# The owner is named by an external identifier of its own, or by its key (identifiers.key).
#   (`com.heads.id=ourcompany` stands for an identifier of your own company: use the one your tenant has)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/customer-groups" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.groupId": "vip"},
    "name": "VIP Customers",
    "memberMoniker": "VIP",
    "owner": {"identifiers": {"com.heads.id": "ourcompany"}}
  }'

# Assign a customer to a group (via trade relationship)
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=REL-001/groups" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.groupId": "vip"}}'

# Remove a customer from a group
curl -X DELETE -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-relationships/com.example.relId=REL-001/groups/com.example.groupId=vip"
```

---

## Sync Webhooks

```bash
# List all sync webhooks
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks"

# Get sync webhook by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.webhookId=product-sync"

# Create a sync webhook. It runs as an OAuth2 client that exists, is held by a
# user, and has scopes and a node: without "oauth2Client" the answer is 201 with "when" as written,
# and the webhook parks itself within the next seconds: a read then shows "when": "never", and "error" says why
# Make the client first, with POST /v1/users/<user>/oauth2Clients (Credentials → OAuth2 clients):
# a "clientID" the tenant does not have is not refused. The answer is 201 (200 for a PATCH or PUT), a client of that
# name is made with no scopes, no node and no user, and the webhook runs nothing
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.webhookId": "product-sync"},
    "name": "Product Sync to ERP",
    "description": "Syncs new products to external ERP system",
    "oauth2Client": {"identifiers": {"clientID": "product-sync"}},
    "when": "api/v1/now/0_0_*_*_*",
    "repeat": true,
    "in": {
      "method": "GET",
      "url": "api/v1/products~where(status=Active)~take(100)"
    },
    "out": {
      "http": {
        "method": "POST",
        "url": "https://erp.example.com/api/products",
        "auth": {
          "basic": {
            "username": "api-user",
            "password": "api-secret"
          }
        }
      }
    }
  }'

# Update sync webhook
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{"repeat": false}'

# then.set doing both jobs at once: write to another resource AND clear a flag
# on the source product. Keys that look like a resource path (start with /, ~, $,
# or api/...) are side-effect writes; every other key is patched onto the source.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{
    "then": {
      "set": {
        "api/v1/stock-entries": "$this~map(com.example.inbound-stock-entry)~array",
        "com.example.stockSyncRequested": false
      }
    }
  }'

# Is a run executing right now, and is an abort pending?
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.webhookId=product-sync~just(inFlightSince,abortRequestedAt,error)"

# Stop the run that is currently executing (400 if none is in flight).
# The webhook keeps its schedule and runs again at the next `when`.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{"abort": true}'

# Stop a runaway webhook for good: pause first, then abort — in that order the
# aborted run has no schedule to return to.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{"when": "never"}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{"abort": true}'
```

> **`abort` stops a run, it does not pause the webhook.** Cancellation is cooperative — the run stops at its next checkpoint, an `out` request already on the wire is allowed to finish, and the aborted run is *not* a failure: no attempt is consumed and `lastStart` stays put, so the next run re-covers the same window. See [Aborting a Run in Progress](../../reference/sync-webhooks.md#aborting-a-run-in-progress).

> **Watch the operator spelling.** It is `~array`, never `~arr`. An unknown operator resolves silently to an empty value, so a typo here delivers nothing and still reports success. See [`then.set` key routing](../../reference/sync-webhooks.md#thenset-key-routing).

Retry *counts* are per-webhook (`maxAttempts`), but retry *timings* — the concurrency window, the recovery-sweep cadence, and the internal stale-snapshot retry budget — are tenant-wide on `/v1/config/api`. See [Config API](#config-api-system-settings) below for the curl recipes.

---

## Shortened Links

```bash
# List all shortened links
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/shortened-links"

# Create shortened link (url + validTo required; shortenedLinkID is auto-generated).
# validTo must be later than now: an earlier one is refused with
# "The end date, if specified, must be greater than the start date."
# The answer is 201 with identifiers.shortenedLinkID, validTo, shortenedLinkURL,
# validFrom (the time of the request) and expirationRedirect.
# A body without validTo is 400 "Missing validTo", one without url 400 "Missing URL".
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/shortened-links" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://shop.example.com/promotions/summer-2024",
    "validTo": "2030-12-31T23:59:59Z",
    "expirationRedirect": "https://shop.example.com/expired"
  }'
```

---

## Config Panels

A config panel is a named configuration document an administrator keeps for an integration: a **type schema** and the **values** that fit it. The back office renders the schema as a form, so an administrator fills in an integration's settings there — credentials, defaults, mappings — and the integration reads the values through [`/v1/context`](../../reference/working-with/configuration-store.md) with its own token. The administrator's routes below are `/v1/config-panels`, scope `config`.

Deploying a panel, a store and the tenant's settings from files, and checking the result with one request, is walked through in [Configuration as Files: Apply, Then Assert](../configuration-as-files.md).

The panel named `com.heads.i18n` holds a tenant's countries and languages: see [The countries and languages panel](../../reference/working-with/configuration-store.md#the-countries-and-languages-panel-comheadsi18n).

A panel is a concept: `GET /v1/config-panels` lists, `POST` (or `PUT` at `/v1/config-panels/<name>`) with `identifiers.name` creates, `DELETE` removes; a panel is addressed by its name, by its COS key or by an external identifier. The name is a [namespaced key](../../reference/primitives.md#namespaced-key) such as `com.example.carrier`, and one name is a panel or a key-value store, never both.

```bash
# Create a panel: a schema of named types, the type the values are an instance of, and the values
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/config-panels" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"name": "com.example.carrier"},
    "title": {"en-US": "Configuration for Example Carrier", "sv-SE": "Konfiguration för Example Carrier"},
    "documentationUrl": "https://docs.example-carrier.test/commerceos",
    "schema": {
      "carrier configuration": {
        "description": "A carrier integration'"'"'s settings.",
        "members": {
          "apiKey": {"type": "secret", "description": "The key the integration sends to the carrier.", "requiredOnCreate": true},
          "defaultService": {"type": "'"'"'standard'"'"' or '"'"'express'"'"' or '"'"'pickup'"'"'", "description": "The service booked when the order names none."},
          "sender": {"type": "carrier sender", "title": {"en-US": "Sender", "sv-SE": "Avsändare"}, "description": "The address printed as sender."},
          "parcels": {"type": "carrier parcel[]?", "description": "Parcel presets."},
          "since": {"type": "date-time?", "description": "Bookings before this instant are ignored."}
        }
      },
      "carrier sender": {
        "description": "A postal address.",
        "members": {"name": {"type": "string", "description": "Sender name."}, "city": {"type": "string", "description": "City."}}
      },
      "carrier parcel": {
        "description": "A parcel preset.",
        "members": {"weightKg": {"type": "number", "description": "Weight."}}
      }
    },
    "configurationType": "carrier configuration",
    "configuration": {
      "apiKey": "k-1",
      "defaultService": "standard",
      "sender": {"name": "Example AB", "city": "Stockholm"},
      "parcels": [{"weightKg": 2}]
    }
  }]'
# → [{ "@type": "config panel",
#      "identifiers": { "key": "…", "name": "com.example.carrier" },
#      "configuration": { "apiKey": "********", "defaultService": "standard", "sender": {…}, "parcels": [{…}] },
#      "configurationHash": "tEEJCjTFLcZGeeTO3nsYt_HPadK11elfulR-AOlRtfo" }]

# The default read is identifiers, configuration and configurationHash; ask for the rest
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier~with(title,documentationUrl,schema,configurationType)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier~withAll"

# A well-formed name no panel has is 200 null, the concept convention
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.nothere"
# → 200  null

# Replace one value and keep its siblings; any depth, and a map entry by its key
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/defaultService" \
  -H "Content-Type: application/json" \
  -d '"express"'
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/sender/city" \
  -H "Content-Type: application/json" \
  -d '"Göteborg"'

# A date-time member takes any offset and reads back as the UTC instant
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/since" \
  -H "Content-Type: application/json" \
  -d '"2026-10-01T02:00:00+02:00"'
# → "2026-10-01T00:00:00.000Z"

# An array member is stored whole and read with the collection operators; ~first of an empty match is 404
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/parcels" \
  -H "Content-Type: application/json" \
  -d '[{"weightKg": 2}, {"weightKg": 5}]'
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/parcels~where(weightKg=5)~first/weightKg"
# → 5

# Remove an optional value: DELETE, or PUT null. A requiredOnCreate member cannot be removed
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/since"
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/apiKey"
# → 400  Missing required config panel member 'apiKey'

# Write the values that change: the body is merged into the values the panel holds.
# The secret and every other member the body leaves out are kept; null removes a member
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration" \
  -H "Content-Type: application/json" \
  -d '{"defaultService": "standard"}'
# → { "apiKey": "********", "defaultService": "standard", "sender": { "name": "Example AB", "city": "Göteborg" }, "parcels": [{ "weightKg": 2 }, { "weightKg": 5 }] }

# An object written to a group is merged into the group
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/sender" \
  -H "Content-Type: application/json" \
  -d '{"city": "Stockholm"}'
# → { "name": "Example AB", "city": "Stockholm" }

# The declared type and description of a member
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/since~metadata"
# → { "type": "date-time?", "description": "Bookings before this instant are ignored." }

# Projection works as on any typed element
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier~just(title)"
# → { "@type": "config panel", "title": { "@type": "localized text", "en-US": "…", "sv-SE": "…" } }

# Delete the panel
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier"
```

**The element.** `identifiers` (`name`, the COS `key`, any external identifiers; `name` never changes), `title` (a `localized text` — a string is `400`), `documentationUrl` (one absolute http or https URL, else `400 '…' is not an absolute http or https URL`; `null` or a `DELETE` of the member removes it), `schema`, `configurationType` (the type of the schema that `configuration` is an instance of), `configuration` and `configurationHash`. `title` and `documentationUrl` are presentation only — the back office titles the panel with the one and links the other — and neither is part of the hash; the hash changes with the values.

**The schema** is written as the API's own type declarations are: types by name, each `{ "description", "members", "examples"? }`, a member `{ "type", "description", "title"?, "examples"?, "requiredOnCreate"?, "multiline"?, "hidden"?, "deprecated"?, "sortOrder"? }`. A member's `type` is a type expression (below). A map of free keys is a type with `additionals: { "key", "value" }`, each of the two a member with its own `type` and `description`. Descriptions and titles take a string (the en-US text) or the text by locale, `{"en-US": "…", "sv-SE": "…"}`. The back office labels a field by its `title`, keeps the `description` behind an info icon and uses the first of `examples` as the placeholder.

**A type expression** is read like this:

- It is split into alternatives at ` or ` and at `, `: `'standard', 'express' or 'pickup'` and `'standard' or 'express' or 'pickup'` are the same three.
- An alternative is the name of a type of the API (`string`, `number`, `boolean`, `date-time`, `secret`, `language code`, `null`), the name of another type of the panel for a nested object (`"sender": {"type": "carrier sender"}`), or a literal in single quotes (`'express'`).
- After a type name an alternative may carry `?` for a value that may be absent and `[]` for a list: `string?`, `string[]?`, `string or number?`, a list of nested objects `carrier parcel[]?`.
- **A quoted literal takes no `?`.** `'standard' or 'express'?` refuses the whole schema: `400` with `details` `Unknown type ''standard' or 'express'?' for 'carrier settings/service'`, naming the type and the member. A choice that may be absent is written `'standard' or 'express' or null`. The `?` is seldom needed on a choice: a member that is not `requiredOnCreate` may be left out of the values, and `null` in a write removes it, with `'standard' or 'express'` as its type too.
- Every type expression of the schema is resolved when the schema is written, in a type no value uses as well. One that names nothing is `400 Unknown type '<expression>' for '<type>/<member>'`; for the key or the value of a map the place reads `<type>/additionals/key` or `<type>/additionals/value`.

```bash
# A panel nobody has made yet
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.courier" \
  -H "Content-Type: application/json" \
  -d '{"schema": {"carrier settings": {"description": "Carrier", "members": {
         "service": {"type": "'"'"'standard'"'"' or '"'"'express'"'"'?", "description": "The service booked."}}}},
       "configurationType": "carrier settings", "configuration": {}}'
# → 400  { "@type": "bad request", "error": "The request was invalid and could not be processed.",
#          "details": "Unknown type ''standard' or 'express'?' for 'carrier settings/service'" }
```

**What a schema may not do.** A member or a type without a `description` fails the whole schema: `400` `failed coercion` with `The input value was not a valid type schema` in `failedCoercions`, at the path of `schema`. So does a schema that is not a map from type names to types. No member may be typed `dynamic`, in any type of the panel, alone, as a list or among alternatives (`dynamic`, `dynamic[]`, `string or dynamic`: `400 The member '<member>' of '<type>' is typed dynamic; a config panel member needs a declared type`) — declare a list of a row type instead and read a row with `…/rows~where(code=…)~first`. Nor may the key or the value of a map (`400 The key type of the entries of '<type>' is typed dynamic; a config panel member needs a declared type`, and `The value type of the entries …`). A type may not take a name the API already uses (`400 'secret' is a type of the API; a type schema's types need names of their own`). `configurationType` must name a type of the schema (`400 configurationType must name a type of the schema`), and a new panel needs both: `400 A config panel needs a schema`, `400 A config panel needs a configurationType naming the type of its configuration`.

**Writes.** A write of the element validates the complete resulting panel — `schema`, `configurationType` and `configuration` together — so a body that adds a type, a member and its value is one request. A member the body leaves out keeps its stored value; `configuration` given is merged into the values held: a value the body names is set, a value it leaves out is kept, `null` removes one, an object for a group is merged into the group and a list replaces the list. `{"configuration": null}` empties the values, unless the panel has a `requiredOnCreate` member (`400 Missing required config panel member '<member>'`). A `schema` written without a member that holds a value is `400 Unknown config panel member '<name>'` until the same body sends `null` for that member. The rules of a write below the values — a group that holds nothing, a key the schema does not take, lists, a write envelope at the path of one value — are in [Working with the Configuration Store](../../reference/working-with/configuration-store.md#config-panel-values). Values beside `schema` are `400 Unknown config panel member '<name>': values go under configuration`; an undeclared member under `configuration` is `400 Unknown config panel member '<name>'`, and inside a nested object `400 Unknown member '<name>' of '<type>'`. A value outside its member's type is `400` `failed coercion` naming the member; a list where the member is no list is `400 Expected a scalar config panel value`; an `@type` on a nested object that is not the member's type is `400 Type annotation '<type>' does not match the config panel schema`; and values that are no object are `400 Expected a configuration object`. In a map, a key that fails the key type is `400` `failed coercion` in a body, its place in `path` marked with a caret (`^SV` for a key typed `language code`), and `404` at its own path; a value that fails the value type is `400` `failed coercion`. Nothing of a refused write is stored. A map body keyed by name at `PUT /v1/config-panels` is `400`. Members typed `secret` read back `********` on these routes, nested and in lists too; the integration reads them in clear through [`/v1/context`](../../reference/working-with/configuration-store.md#secrets).

**Who reads it.** An integration's OAuth2 client or API key holding `com.example.carrier:read` or `com.example.carrier:write` reaches the values — and only the values — at `/v1/context/com.example.carrier`; `admin:read` reads every panel there with secrets masked and `admin` in clear. Neither creates or deletes a panel: that stays with `config` here. The route, the scopes and the `{com.example.carrier/apiKey}` placeholder for webhooks are in [Working with the Configuration Store](../../reference/working-with/configuration-store.md).

---

## Key-Value Stores

A key-value store keeps state the schema has no home for: a sync cursor, a feature flag, a small settings document, or the state an integration needs between calls. A store has a name of exactly three dot-separated parts, a [namespaced key](../../reference/primitives.md#namespaced-key) such as `com.example.settings`, and holds keys with any JSON value, no schema, each key written and read apart from the others. Sub-paths of a value can be read, written and deleted individually.

Two routes reach a store. An administrator with the `config` scope creates, lists and deletes stores under `/v1/key-value-stores`, and reads and writes their keys there. A client that holds the store's own scope, `com.example.settings:write` (reads and writes) or `com.example.settings:read` (reads), reaches the keys under `/v1/context/kv/com.example.settings/<key>`: that is the route for an integration, whose OAuth2 client the administrator gives the scope. Nothing else grants it, and the integration cannot create the store itself — with one exception: installing an [EPI integration](#epi-integrations--configurations) creates the store named by each `<name>:write` scope its client holds where no panel or store has that name. `admin:read` reads every store's keys and `admin` writes them, on the same `/v1/context/kv` route. The integration's side of the route is [Working with the Configuration Store](../../reference/working-with/configuration-store.md#key-value-stores).

```bash
# Create a store. PUT with {} creates it, and leaves an existing one as it is
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.settings" \
  -H "Content-Type: application/json" \
  -d '{}'
# → { "@type": "key value store", "identifiers": { "name": "com.example.settings" } }

# List the stores, or read one. A plain read has no keys: ask for them (below)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.settings"
# → 200 null when there is no such store

# A key, on the administrator's route
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.settings/cursor" \
  -H "Content-Type: application/json" \
  -d '{"since": "2026-10-11T00:00:00Z"}'
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.settings/cursor"

# The keys of the store, in alphabetical order; ~with(keys) adds them to the store
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.settings/keys"
# → ["cursor"]
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.settings~with(keys)"
# → { "@type": "key value store", "identifiers": { "@type": "key value store identifiers", "name": "com.example.settings" }, "keys": ["cursor"] }

# A store made once: the first request makes the store and its keys, a second one changes nothing
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"name": "com.example.once"}, "@if": "!$this", "@value": {"k": 1}}]'
# → [{ "@type": "key value store", "identifiers": { "@type": "key value store identifiers", "name": "com.example.once" } }]

# A store filled with values made at random, in one write
curl -g -X PUT -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.gen" \
  -H "Content-Type: application/json" \
  -d '{"@resolveValue": "api/v1/new~with(pin:api/v1/random([0-9]{4}),serial:api/v1/random([1-9]{15}))"}'
# → { "@type": "key value store", "identifiers": { "@type": "key value store identifiers", "name": "com.example.gen" } }
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.gen/keys"
# → ["pin", "serial"]

# Delete the store and every key in it
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.settings"
# → { "deletedCount": 1, "info": "Deleted 1 items" }
```

The keys, with a token or key that holds `com.example.settings:write`:

```bash
# The stores the token reaches, by name
curl -X GET -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv"
# → { "@type": "context key value stores", "com.example.settings": {} }

# This route does not list a store's keys: /v1/key-value-stores/<name>/keys does, under config
curl -X GET -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings"
# → {}

# Store a document. The answer echoes the body
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/config" \
  -H "Content-Type: application/json" \
  -d '{"n": 1, "nested": {"a": "b"}, "list": [1, 2, 3]}'

# Read the whole document back, or one sub-path
curl -X GET -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/config"
curl -X GET -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/config/nested/a"
# → "b"

# Write one leaf. Siblings and ancestors are left alone: the document now reads nested.a = "c"
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/config/nested/a" \
  -H "Content-Type: application/json" \
  -d '"c"'

# PATCH does the same as PUT: the document is now {"m": 2}
curl -X PATCH -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/config" \
  -H "Content-Type: application/json" \
  -d '{"m": 2}'

# An array body is stored whole, and the operators read it like a collection
curl -X PUT -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/list" \
  -H "Content-Type: application/json" \
  -d '[{"a": 1}, {"a": 2}, {"a": 3}]'
curl -X GET -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/list~count"   # → 3
curl -X GET -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/list?limit=1"  # → [{"a": 1}]

# Remove a key: DELETE, or PUT with a body of null
curl -X DELETE -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/config"
# → { "deletedCount": 1, "info": "Deleted 1 items" }

# A key never written, or deleted, answers 200 null, not 404
curl -X GET -H "Authorization: Bearer <token>" "https://example.app.heads.com/api/v1/context/kv/com.example.settings/config"
# → 200  null
```

**A write replaces what is at the path — nothing merges.** This is the rule to hold on to. `PATCH /v1/context/kv/com.example.settings/config` with `{"m": 2}` replaces the whole document with `{"m": 2}`; `PUT .../config/nested` with `{"b": 2}` replaces `nested` entirely. To update one field, write that field's own leaf. A document is stored as sent, an `@type` or the keys `@if`, `@value` and `@resolveValue` in it included: under a key they are data.

**The body of a store is another matter.** On the administrator's route, `PUT` or `PATCH /v1/key-value-stores/com.example.settings` with `{"cursor": {…}}` writes that key and keeps the store's other keys, `null` for a key removes the key, and the keys `@if`, `@value` and `@resolveValue` act as on any element's body — which is how the store made once and the store filled at random above work. `random` in a `@resolveValue` runs on every write, so put `"@if": "!$this"` on the store's body to make the values once. The rules are in [Working with the Configuration Store](../../reference/working-with/configuration-store.md#the-administrators-route-v1key-value-stores).

**`null` deletes.** `PUT` with a body of `null` answers `200 null` and the key is gone, the same as `DELETE`.

**The name is three parts, and one name is a panel or a store.** `PUT /v1/key-value-stores/com.test` is a `404`: a name of two or four parts does not route at all, unlike the same key in a request body ([namespaced key](../../reference/primitives.md#namespaced-key)). A name that a config panel already holds is a `409` `state conflict`, `A config panel is named com.example.settings`.

**What a store scope can and cannot do.** `com.example.settings:read` alone answers a write with `403` `This key-value store is read-only`. A client with `com.example.settings:write` cannot create or delete the store: `DELETE /v1/context/kv/com.example.settings` is a `403` `Store scopes cannot create or delete stores`, and `/v1/key-value-stores` is a `404` for it. A store the client has no scope for is a `404` on every key, and so is a store nobody has created yet, whatever scope the client holds: create the store first. `/v1/context/com.example.settings/…` — the store's name directly under the root — is a `404` `No config panel is named com.example.settings`: a namespaced key at the root is a panel's name only, and stores live under `kv`.

---

## Config API (System Settings)

The tenant's settings are documents under `/v1/config`. Every one of them takes the `config` scope, and no other scope reaches them: `write:api` holds `config`, while a key with `admin`, `admin:read`, `me` or `org:read` gets `404` on each path. `GET /v1/config` lists every document by name, with its type and description, and `GET /v1/config/<name>~metadata` answers a document's members.

| Path | What it holds | Before the first write |
|---|---|---|
| `/v1/config/api` | The API's own settings and the [sync-webhook timings](../../reference/sync-webhooks.md#system-configuration-v1configapi) | reads `null` |
| `/v1/config/webshop` | The webshop: store, currency, catalog, payment methods | reads `null` |
| `/v1/config/order` | [Purchasing settings](#purchasing-settings-v1configorder) at the caller's organization | an object with its default |
| `/v1/config/root-order` | The [numbering serials](#order-numbering-serials-v1configroot-order) and the purchasing settings of the root organization | an object with its default |
| `/v1/config/root-trade-relationship` | The tenant-wide owners of trade relationships and of the [assortment](../../reference/working-with/assortments.md) | an object |
| `/v1/config/email` | [Which provider sends e-mail](#the-e-mail-provider-v1configemail) | an object |
| `/v1/config/smtp`, `/v1/config/ms-graph-email` | The two e-mail providers' settings: [Email Integrations](../../reference/email-integrations.md#through-the-api) | reads `null` |
| `/v1/config/kivra` | [Kivra settings](#kivra-v1configkivra-and-v1configkivra-stores) at the caller's organization | an object with its defaults |
| `/v1/config/kivra-stores` | The Kivra store id of each store | a list, empty |
| `/v1/config/retail` | [Heads Retail](#heads-retail-v1configretail): where its REST API is and how to sign in to it | reads `null` |
| `/v1/config/customer-validation` | Validation rules for customer data: national ID, phone number, e-mail address, names and postal address | reads `null` |
| `/v1/config/mobile-customer-validation` | [Validation rules for customer data entered in the mobile app](#customer-validation-in-the-mobile-app-v1configmobile-customer-validation) | reads `null` |
| `/v1/config/validation-rules` | The validation rules the two documents above refer to | a list, empty |
| `/v1/config/mobile-pick` | [Mobile pick settings](#mobile-pick-v1configmobile-pick), one set for the tenant | an object with its defaults |
| `/v1/config/root-price-checking-terminal` | The settings the price checker uses: what it shows, its opening hours, rate limits, the QR code | an object with its defaults |
| `/v1/config/analytics-jobs` | [The batch worker's jobs](#analytics-jobs-v1configanalytics-jobs) | a list, empty |
| `/v1/config/tax-reference` | [The state of the VAT reference pack](#the-vat-reference-pack-v1configtax-reference); read-only | an object |
| `/v1/config/desktop-client` | The desktop client release the server offers for download and serves to its tills | an object |
| `/v1/config/authn-lockout`, `/v1/config/audit-log-rules`, `/v1/config/lifecycle-audit-log-rules`, `/v1/config/mutation-audit-log-rules` | The lockout policy and the audit log rules: [Sign-in and Audit](../../reference/sign-in-and-audit.md). `audit-log-rules` is a list of both kinds of rule; a rule is made with `POST` and removed with `DELETE` in the collection of its kind, and a `POST` at the list answers `201` and makes nothing ([Audit log rules](../../reference/sign-in-and-audit.md#audit-log-rules)) | `authn-lockout` reads `null` until its first `PUT`; the others are lists |
| `/v1/config/gateway-api`, `/v1/config/infrasec`, `/v1/config/spar` | The SMS provider, the fiscal control unit and the population register lookup | reads `null` |
| `/v1/config/click-and-collect` | [The templates of the "order picked" notification](#click-and-collect-v1configclick-and-collect-v1configroot-click-and-collect) at the caller's organization | an object |
| `/v1/config/root-click-and-collect` | The same two templates at the root organization | an object |
| `/v1/config/local-credentials` | [The e-mail templates of local sign-in](#the-e-mails-of-local-sign-in-v1configlocal-credentials): invitation, password reset, password changed | reads `null` |
| `/v1/config/file-signing` | [The secret that signs the links of `Signed` files](#file-signing-v1configfile-signing) | reads `null` |
| `/v1/config/booking` | The appointment booking service: its base URL, the operator's and the admin's e-mail address, the secret that signs its links, and the subject and body of the link, confirmation and cancellation e-mails | reads `null` |
| `/v1/config/bankID` | BankID: `environment`, `certificate`, `privateKey` (a secret) and `caCertificate` | reads `null` |
| `/v1/config/oauth2` | The built-in OAuth2 server: `publicURL`, the key pair (`privateKeyPem`, a secret, and `publicKeyPem`), `algorithm`, `requirePKCE`, and the action `rotateKeyPair` | reads `null` |
| `/v1/config/consumer-signin` | The consumer sign-in and registration pages: which sign-in methods are on, the lifetimes of tokens and links, texts, branding and the validation of customer data | reads `null` |

`/v1/config/order`, `/v1/config/kivra` and `/v1/config/click-and-collect` act at the caller's organization: the node the key or token is bound to, and the root for a caller bound to none. A read answers the value in effect there (the node's own, else the nearest ancestor's), a write is stored at that node, and `null` removes the node's own value.

The table holds every name `GET /v1/config` answers.

**Reading and writing a document.** The rules are the same on every path that reads `null` before its first write:

1. **`null` until written.** `GET` of the document answers `200` `null`, and so does each member's path (`GET /v1/config/retail/username`). The defaults show once the document exists. A tenant set up through the back office may have written a document already.
2. **The first write is a `PUT`.** `PUT` of the document creates it, with a body of `{}` too. A `PUT` at one member's path creates it as well and stores the member. The body at a member's path is JSON: a text is sent quoted.
3. **A `PATCH` before the document exists answers `404`** `The requested resource was not found.` and writes nothing. It works once the document exists.
4. **A `PUT` keeps what it leaves out.** A `PUT` with some of the members writes those and keeps the others, as a `PATCH` does. Send `null` for a member to clear it; a member with a default then reads its default again.
5. **A value of the wrong type is refused and nothing is stored**: `400` `Invalid data format. A value could not be coerced to the expected target type.`, with the member and the value in `failedCoercions`. A member typed `url` is a text: any text is stored, so check the address before you write it.

The documents that read an object before their first write take a `PATCH` at once.

```bash
# A document nobody has written
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/retail"
# → 200  null
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/retail" \
  -H "Content-Type: application/json" \
  -d '{"username": "cos-integration"}'
# → 404  The requested resource was not found.

# The first write is a PUT: of the document, or of one member
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/retail/username" \
  -H "Content-Type: application/json" \
  -d '"cos-integration"'
# → 200  "cos-integration"

# A PUT with other members keeps username. The two secrets read masked
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/retail" \
  -H "Content-Type: application/json" \
  -d '{"baseURL": "https://retail.example.com/api", "password": "pw-1", "importKey": "key-1", "importHostnameFilter": "retail01.example.com"}'
# → 200  { "@type": "retail config", "baseURL": "https://retail.example.com/api", "username": "cos-integration",
#          "password": "********", "importKey": "********", "importHostnameFilter": "retail01.example.com" }

# A number for a text member
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/retail" \
  -H "Content-Type: application/json" \
  -d '{"username": 5}'
# → 400  Invalid data format. A value could not be coerced to the expected target type.

# The type and description of one member
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/retail/importHostnameFilter~metadata"
# → { "type": "strict string?", "description": "The host name of the Heads Retail computer that makes import requests.", "examples": ["retail01.example.com"] }

# Clear a member
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/retail" \
  -H "Content-Type: application/json" \
  -d '{"importHostnameFilter": null}'
```

### The API's own settings and the webshop

```bash
# Get API config (singleton)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/api"

# Update API config
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/api" \
  -H "Content-Type: application/json" \
  -d '{
    "publicBaseURL": "https://api.example.com",
    "verboseLogging": true,
    "requestLogPath": "/var/log/commerceos/api"
  }'

# Inspect the tenant-wide sync-webhook timings
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/config/api~just(webhookInFlightWindowMs,webhookRecoveryIntervalMs,internalTooOldMaxRetries,internalTooOldRetryDelayMs)"

# Tune sync-webhook timings (all optional; unset reads back as the default).
# On a tenant where /v1/config/api was never written the first write is a PUT: a PATCH answers 404
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/api" \
  -H "Content-Type: application/json" \
  -d '{
    "webhookInFlightWindowMs": 120000,
    "webhookRecoveryIntervalMs": 60000,
    "internalTooOldMaxRetries": 20,
    "internalTooOldRetryDelayMs": 5000
  }'

# Clear an override and go back to the default
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/api" \
  -H "Content-Type: application/json" \
  -d '{ "internalTooOldRetryDelayMs": null }'

# Get webshop config
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/webshop"

# Update webshop config
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/webshop" \
  -H "Content-Type: application/json" \
  -d '{
    "siteURL": "https://shop.example.com",
    "siteTitle": {"en": "Example Shop"},
    "paymentMethods": []
  }'
```

The sync-webhook settings on `/v1/config/api` are **tenant-wide**: the four timings above, `webhookUnreachableRetryMs`, and the four idle-backoff members (`webhookIdleBackoffEnabled`, a boolean, and `webhookIdleBackoffAfter`, `webhookIdleBackoffFactor`, `webhookIdleBackoffMaxMs`). Only idle backoff has a per-webhook override, the webhook's `backoff`. See [System Configuration](../../reference/sync-webhooks.md#system-configuration-v1configapi) for what each one controls and when a change takes effect.

### The e-mail provider (`/v1/config/email`)

`/v1/config/email` has one member, `provider`: `"smtp"`, `"msgraph"` or `null`. Writing a provider's name chooses it: its settings (`/v1/config/smtp` or `/v1/config/ms-graph-email`) get `"active": true` and the other's `"active": false`. `null` switches the chosen provider off. Read both providers' settings before you choose: a tenant whose settings hold working credentials sends its queued mail as soon as a provider is switched on. The members of the three documents, and what a write of `active` does, are in [Email Integrations → Through the API](../../reference/email-integrations.md#through-the-api).

```bash
# Nothing chosen
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/email"
# → { "@type": "email config" }

# Choose Microsoft Graph by name
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/email" \
  -H "Content-Type: application/json" \
  -d '{"provider": "msgraph"}'
# → { "@type": "email config", "provider": "msgraph" }
```

### Kivra (`/v1/config/kivra` and `/v1/config/kivra-stores`)

`/v1/config/kivra` holds the Kivra settings at the caller's organization. Each member falls back on its own: a store that has written only `partnerId` reads the other members from the nearest ancestor that has them. Before anything is written the document reads `{"@type": "Kivra config", "active": false, "test": false}`, and it takes a `PATCH` at once.

| Member | Type | What it is |
|---|---|---|
| `active` | boolean | "Whether Kivra is activated" |
| `test` | boolean | "Whether Kivra's test environment is used" |
| `partnerId` | text | "The partner id at Kivra" |
| `partnerSecret` | secret | "The partner secret at Kivra". Reads `********` |
| `chainId` | text | "The chain id at Kivra" |

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/kivra" \
  -H "Content-Type: application/json" \
  -d '{"active": true, "test": true, "partnerId": "partner-1", "partnerSecret": "s3cret", "chainId": "chain-1"}'
# → { "@type": "Kivra config", "active": true, "test": true, "partnerId": "partner-1", "partnerSecret": "********", "chainId": "chain-1" }
```

`/v1/config/kivra-stores` is a collection: the Kivra store id of each store. An element has `identifiers`, `store` and `storeId` ("The store's id at Kivra"), both required when it is created. A store has one, and neither member changes afterwards; an element is not deleted. The same body posted again changes nothing. The list is filtered and sorted by `storeId`.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/config/kivra-stores" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.kivraId": "stockholm"}, "store": {"identifiers": {"com.example.storeId": "A"}}, "storeId": "kivra-A"}]'
# → [{ "@type": "Kivra store config", "identifiers": { "key": "…", "com.example.kivraId": "stockholm" },
#      "store": { "@type": "store", "identifiers": {…}, "name": "Store A" }, "storeId": "kivra-A" }]

# A second configuration for the same store
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/config/kivra-stores" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.kivraId": "stockholm-2"}, "store": {"identifiers": {"com.example.storeId": "A"}}, "storeId": "other"}]'
# → 409  The store already has a Kivra store configuration.
```

| Request | Answer |
|---|---|
| A create without `storeId` | `400` `A Kivra store configuration needs a storeId.` |
| A create without `store` | `400` `Missing or invalid member 'store' of the input object. Expected object of type store` |
| A second configuration for a store | `409` `The store already has a Kivra store configuration.` |
| A write of another `storeId` | `400` `The storeId of a Kivra store configuration cannot be changed.` |
| A write of another `store` | `400` `The store of a Kivra store configuration cannot be changed.` |
| `DELETE` | `400` `A Kivra store configuration cannot be deleted.` |

### Heads Retail (`/v1/config/retail`)

"Settings of the integration with Heads Retail: where its REST API is, how to sign in to it, and how its import requests are recognised." The document reads `null` until written; its requests are the example at the head of this section.

| Member | Type | What it is |
|---|---|---|
| `baseURL` | text | "The base URL of the Heads Retail REST API." |
| `username` | text | "The user name for the Heads Retail REST API." |
| `password` | secret | "The password for the Heads Retail REST API." Reads `********` |
| `importKey` | secret | "The secret key Heads Retail presents with an import request." Reads `********` |
| `importHostnameFilter` | text | "The host name of the Heads Retail computer that makes import requests." |

### Customer validation in the mobile app (`/v1/config/mobile-customer-validation`)

"Validation rules for the customer data entered in the mobile app: national ID, phone number and email address." The members are `nationalIDValidationRule`, `phoneNumberValidationRule` and `emailAddressValidationRule`, each a validation rule or nothing, named as in `/v1/config/customer-validation`. The two documents keep their own rules: a write to one leaves the other as it was. A rule is given by reference to an element of `/v1/config/validation-rules`, or as a nested body, which creates the rule there. The document reads `null` until written, so the first write is a `PUT`.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/mobile-customer-validation" \
  -H "Content-Type: application/json" \
  -d '{"phoneNumberValidationRule": {"identifiers": {"com.example.ruleId": "phone"}, "mandatory": true,
       "regexRule": "^\\+?[0-9]{10,15}$", "errorMessage": {"en-US": "Enter a valid phone number"}}}'
# → { "@type": "mobile customer validation config",
#     "phoneNumberValidationRule": { "@type": "validation rule", "identifiers": { "key": "…", "com.example.ruleId": "phone" },
#       "mandatory": true, "errorMessage": { "@type": "localized text", "en-US": "Enter a valid phone number" },
#       "regexRule": "^\\+?[0-9]{10,15}$" } }

# The same rule for the e-mail address, by reference
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/mobile-customer-validation" \
  -H "Content-Type: application/json" \
  -d '{"emailAddressValidationRule": {"identifiers": {"com.example.ruleId": "phone"}}}'
```

### Mobile pick (`/v1/config/mobile-pick`)

The document has one entry for each organization node, keyed by the node's name, and every entry holds the same seven booleans: the settings are one set for the whole tenant. A write under any node changes them for all, and `null` for a member changes nothing.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/mobile-pick" \
  -H "Content-Type: application/json" \
  -d '{"Store A": {"shouldScanShelf": true}}'
# → { "@type": "mobile pick config",
#     "Store A": { "@type": "mobile pick config node", "shouldScanShelf": true, "shouldScanBox": false, … },
#     "Store B": { "@type": "mobile pick config node", "shouldScanShelf": true, "shouldScanBox": false, … }, … }

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/mobile-pick/Store%20B"
# → { "@type": "mobile pick config node", "shouldScanShelf": true, "shouldScanBox": false, "shouldScanItem": false,
#     "allowSkipOfScanShelf": false, "allowSkipOfScanBox": false, "appendDescriptionToName": false, "defaultExpandedOrderRow": false }
```

### Analytics jobs (`/v1/config/analytics-jobs`)

A collection of the batch worker's jobs: `POST` creates one, `PUT` and `PATCH` change it, `DELETE` removes it. "A deployment that does not run the batch worker stores jobs and runs none."

| Member | Type | What it is |
|---|---|---|
| `identifiers` | identifiers | Your own identifiers for the job |
| `jobKeyword` | `archive-history-db`, `create-history-db`, `customer-club-full` or `customer-club-basics` | "What the job does" |
| `jobType` | `prerequisite` or `normal` | "A prerequisite job runs once before the next normal job and is then removed." |
| `reoccurring` | boolean | "Whether the job recurs" |
| `interval` | number | "The minutes between two runs of the job". `null` clears it |
| `periodStart`, `periodEnd` | date-time | The start and the end of the window the job runs in. "The batch worker uses the time of day only, in the server's time zone." |
| `nextStartTime` | date-time, read-only | "When the batch worker next starts the job; set by the batch worker". A body that names it is accepted and the member is left as it was |

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/config/analytics-jobs" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.jobId": "nightly-club"}, "jobKeyword": "customer-club-basics", "jobType": "normal",
        "reoccurring": true, "interval": 1440, "periodStart": "2026-01-01T01:00:00Z", "periodEnd": "2026-01-01T04:00:00Z"}]'
# → [{ "@type": "analytics job", "identifiers": { "key": "…", "com.example.jobId": "nightly-club" },
#      "jobKeyword": "customer-club-basics", "jobType": "normal", "reoccurring": true, "interval": 1440,
#      "periodStart": "2026-01-01T01:00:00.000Z", "periodEnd": "2026-01-01T04:00:00.000Z" }]

# The jobs of one type, by keyword
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/analytics-jobs~where(jobType=normal)~orderBy(jobKeyword)"

curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/config/analytics-jobs/com.example.jobId=nightly-club"
# → { "deletedCount": 1, "info": "Deleted 1 items" }
```

An unknown keyword or type, or a text for `reoccurring` or `interval`, is `400` `Invalid data format. A value could not be coerced to the expected target type.` A `periodEnd` earlier than `periodStart` is `400` `The end date, if specified, must be greater than the start date.` An end equal to the start is stored, and reads back one millisecond later.

### The VAT reference pack (`/v1/config/tax-reference`)

"The state of the VAT reference pack this build ships, in this tenant. Read-only: the system applies the pack at start and when a pack area is added." A `PATCH` or `PUT` answers `200` and changes nothing.

| Member | Type | What it is |
|---|---|---|
| `packVersion` | number | "The version of the reference pack this build ships" |
| `installedVersion` | number | "The pack version last applied in full; null before the first application" |
| `failure` | text | "Why the latest application of the reference pack failed. While it is set the tenant's VAT rules may differ from the pack." |
| `installedAreas` | list of texts | "The ids of the pack areas the tenant has" |
| `availableAreas` | list of texts | "The pack areas the tenant does not have." Add one as [VAT Areas and the Reference Pack](../../reference/working-with/vat.md#vat-areas-and-the-reference-pack) shows |

On a tenant that has the Swedish area only:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/tax-reference"
# → { "@type": "tax reference state", "packVersion": 3, "installedVersion": 3,
#     "installedAreas": ["vat-area-se"], "availableAreas": ["vat-area-no", "vat-area-dk", "vat-area-fi", "vat-area-ax"] }
```

### The desktop client (`/v1/config/desktop-client`)

The document reads which desktop client release the server offers for download and serves to its tills: `version` (a release tag such as `v1.2.0`, or `latest`; nothing means the release the server was tested with), and the read-only `effectiveVersion` and `releaseVersion`. Only a user with the Heads permission changes `version`; any other caller gets `409` `Only a user with the Heads permission can change the desktop client version.`

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/desktop-client"
# → { "@type": "desktop client config", "effectiveVersion": "v1.7.3", "releaseVersion": "v1.7.3" }
```

### Click and collect (`/v1/config/click-and-collect`, `/v1/config/root-click-and-collect`)

"Configuration for Click & Collect order fulfillment. Define the email and SMS templates sent to customers when their orders are ready for in-store pickup." Both documents are a `click & collect config` with two members, each a reference to one of `/v1/templates`:

| Member | Type | What it is |
|---|---|---|
| `orderPickedEmailTemplate` | `template?` | "The email template for the order picked notification." |
| `orderPickedSmsTemplate` | `template?` | "The SMS text template for the order picked notification." |

The two templates are kept for each organization node, as the [purchasing setting](#purchasing-settings-v1configorder) is.

- `/v1/config/click-and-collect` works at the caller's organization: the node the key or token is bound to, and the root for a caller bound to none. A read answers the templates in effect there, each member on its own: the node's own, else the nearest ancestor's. A write is stored at that node and changes nothing above or beside it. `null` for a member removes the node's own value, and the member reads the ancestor's again.
- `/v1/config/root-click-and-collect` reads the root's templates, whoever calls. For a caller bound to no node the two addresses hold the same: a write at `/v1/config/click-and-collect` by such a caller changes the root, and every store without a template of its own reads the new one.
- A plain read holds both members, each as the whole template with its `text`.
- `/v1/config/click-and-collect` takes a `PATCH` at a node that holds no template of its own. A `PUT` with `{}` changes nothing.
- A request on the document removes nothing: `PUT` of `null` answers `204` and `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the node's own templates stay. One member is removed with `null` in a body, or with `PUT` of `null` or `DELETE` at its path.
- A template is named by an identifier, as its `templateId`. A reference that matches no template makes a template with that `templateId` and nothing else, and the document refers to it: read the answer.

```bash
# A key bound to store B gives that store an SMS template of its own
curl -X PATCH -u ":<key bound to store B>" "https://example.app.heads.com/api/v1/config/click-and-collect" \
  -H "Content-Type: application/json" \
  -d '{"orderPickedSmsTemplate": {"identifiers": {"templateId": "store-b-order-picked-sms"}}}'
# → { "@type": "click & collect config",
#     "orderPickedEmailTemplate": { "@type": "template", "identifiers": { "key": "…", "templateId": "click-collect-order-picked-email-template-en", … }, "name": "Click & Collect order picked email template (EN)", … },
#     "orderPickedSmsTemplate": { "@type": "template", "identifiers": { "key": "…", "templateId": "store-b-order-picked-sms" }, "name": "Store B order picked SMS", … } }

# A key bound to store C reads the root's two templates
curl -X GET -u ":<key bound to store C>" "https://example.app.heads.com/api/v1/config/click-and-collect"
# → { "@type": "click & collect config",
#     "orderPickedEmailTemplate": { …, "templateId": "click-collect-order-picked-email-template-en", … },
#     "orderPickedSmsTemplate": { …, "templateId": "click-collect-order-picked-sms-template-en", … } }

# The root's templates, with any key
curl -X GET -u ":<key bound to store B>" "https://example.app.heads.com/api/v1/config/root-click-and-collect"

# Store B goes back to the root's SMS template
curl -X PATCH -u ":<key bound to store B>" "https://example.app.heads.com/api/v1/config/click-and-collect" \
  -H "Content-Type: application/json" \
  -d '{"orderPickedSmsTemplate": null}'
# → the root's two templates
```

A value that is no template is `400` `Invalid data format. A value could not be coerced to the expected target type.`

### The e-mails of local sign-in (`/v1/config/local-credentials`)

"Configuration for local sign-in (username or email address, plus password). Defines the email templates used when inviting a user to set a password, when resetting one, and when notifying that a password was changed." One document for the tenant, a `local credentials config`. It reads `null` until it is written, and each member's path does too. Each member is a reference to one of `/v1/templates`, typed `template?`:

| Member | What it is |
|---|---|
| `invitationEmailTemplate` | "The Template for the invitation email (LiquidJS "Mail" layout — subject/content/footer blocks — rendered against the binding grant, with `link` and `expiresAt` in scope)." |
| `resetEmailTemplate` | "The Template for the password-reset email (LiquidJS "Mail" layout — subject/content/footer blocks — rendered against the binding grant, with `link` and `expiresAt` in scope)." |
| `passwordChangedEmailTemplate` | "The Template for the notification sent after a password was reset (LiquidJS "Mail" layout — subject/content/footer blocks — rendered against the completed binding grant, with `changedAt` in scope)." |

The invitation and the reset themselves are in [Provisioning Users](../provisioning-users.md).

### File signing (`/v1/config/file-signing`)

"Configuration for cryptographic signing of downloadable files. File signing generates secure tokens that validate file authenticity, preventing unauthorized access to exported reports and documents." One document for the tenant, a `file signing config` with one member, `secret` (`secret?`): "The secret used to sign files." It reads `********` once set.

The secret signs the `contentUrl` of a file whose `accessControl` is `Signed` ([Working with Products → Files](../../reference/working-with/products.md#files)):

- Without a secret a `Signed` file has no `contentUrl`, and a link handed out before answers no content. The link answers again once the same secret is written back.
- `DELETE /v1/config/file-signing/secret` removes the secret. A `DELETE` or a `PUT` of `null` at the document answers `200` and [changes nothing](../../reference/common-gotchas.md#117-delete-and-put-null-on-a-v1config-document-change-nothing-and-the-first-write-is-a-put).

```bash
# On a tenant where /v1/config/file-signing was never written the first write is a PUT: a PATCH answers 404
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/file-signing" \
  -H "Content-Type: application/json" \
  -d '{"secret": "a-long-random-value"}'
# → { "@type": "file signing config", "secret": "********" }
```

---

## Order Numbering Serials (`/v1/config/root-order`)

The numbers the platform stamps on purchasing documents come from serials named on `/v1/config/root-order`. A serial is a prefix, a next ordinal and a padded length; the order configuration says which serial numbers what. Writing either needs the `config` scope, and a number is issued only when the party it belongs to sits under the root organization node.

| Serial on `/v1/config/root-order` | Numbers | Lands in |
|---|---|---|
| `incomingTradeOrderSerial` | purchase orders | `trade order.identifiers.customersId` |
| `outgoingTradeOrderSerial` | sales orders | `trade order.identifiers.suppliersId` |
| `supplierDeliverySerial` | goods receipts | `delivery.identifiers.receiversId` |
| `customerDeliverySerial` | outbound deliveries | `delivery.identifiers.sendersId` |
| `supplierReturnSerial` | supplier returns | `return.identifiers.returnersId` |

```bash
# Create a serial: PO-00001, PO-00002, ...
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/serials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.serialId": "PO-SERIAL"}, "prefix": "PO-", "nextOrdinal": 1, "length": 5}]'

# Point the order configuration at it - the next purchase order reads identifiers.customersId "PO-00001"
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/root-order" \
  -H "Content-Type: application/json" \
  -d '{"incomingTradeOrderSerial": {"identifiers": {"com.example.serialId": "PO-SERIAL"}}}'

# Goods-receipt and supplier-return numbers the same way
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/root-order" \
  -H "Content-Type: application/json" \
  -d '{"supplierDeliverySerial": {"identifiers": {"com.example.serialId": "GR-SERIAL"}},
       "supplierReturnSerial": {"identifiers": {"com.example.serialId": "RET-SERIAL"}}}'

# Read the configuration back
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/root-order"

# The issued numbers are indexes
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/customersId=PO-00001"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/deliveries/receiversId=GR-00001"
```

The issued order numbers are read-only — a `PATCH` on `identifiers.customersId` or `suppliersId` is a `200` that changes nothing. The delivery and return numbers are writable, so a document created outside the numbered node can be given one by hand. See [Working with Purchasing → Your Purchase Order Number](../../reference/working-with/purchasing.md#your-purchase-order-number-identifierscustomersid).

### Purchasing settings (`/v1/config/order`)

Beside the serials, `/v1/config/root-order` holds the purchasing setting `exportOnApproval`, a boolean: "Whether approving a supplier order or a supplier return in the back office opens its export dialog. True when not set. The back office reads it at the buyer of the order." It governs the back office only: an approval through the API opens no dialog.

The setting is kept for each organization node. `/v1/config/order` has this one member and works at the caller's organization, the node the key or token is bound to and the root for a caller bound to none: a read answers the value in effect there (the node's own, else the nearest ancestor's, else `true`), a write is stored at that node and changes nothing above or beside it, and `null` removes the node's own value. `/v1/config/root-order` reads and writes the root's value, whoever calls. Both take a `PATCH` at once, and `PUT /v1/config/order` with `{}` changes nothing.

```bash
# A key bound to store A switches the dialog off for that store
curl -X PATCH -u ":<key bound to store A>" "https://example.app.heads.com/api/v1/config/order" \
  -H "Content-Type: application/json" \
  -d '{"exportOnApproval": false}'
# → { "@type": "order config", "exportOnApproval": false }

# A key bound to store B reads the value in effect at store B
curl -X GET -u ":<key bound to store B>" "https://example.app.heads.com/api/v1/config/order"
# → { "@type": "order config", "exportOnApproval": true }

# The root's value
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/root-order~just(exportOnApproval)"
# → { "@type": "root order config", "exportOnApproval": true }

# Back to the value of the organization above: the key of store A again
curl -X PATCH -u ":<key bound to store A>" "https://example.app.heads.com/api/v1/config/order" \
  -H "Content-Type: application/json" \
  -d '{"exportOnApproval": null}'
# → { "@type": "order config", "exportOnApproval": true }
```

A value that is no boolean is `400` `Invalid data format. A value could not be coerced to the expected target type.`

---

## EPI Integrations & Configurations

To build the integration behind `baseUrl`, read [EPI Reference: What Every Integration Shares](./epi.md) and the reference of the kind it names; [Build a Payment Integration](./payment-epi.md) is the tutorial for a payment integration. The requests below are the same for every kind, at the root of the kind.

### OAuth2 Client Prerequisites

Installing an EPI integration requires exactly one **confidential OAuth2 client** associated with the integration's user: the user whose `agent` is the integration. The tenant's OAuth2 server must be configured, with a public address (`publicURL` of `/v1/config/oauth2`), since the install hands the integration its token address. Otherwise the `install` action answers `409` before it calls the integration, and the integration stays as it was:

| When | The `install` action answers `409` with |
|---|---|
| the integration's user has no OAuth2 client, or the integration has no user | `Could not install integration '<name>'. No associated OAuth2 client found.` |
| the user has several OAuth2 clients | `Could not install integration '<name>'. Multiple OAuth2 clients found.` |
| the client has no secret | `Could not install integration '<name>' with non-confidential client. Associated OAuth2 client with ID '<clientID>' has no secret.` |
| the tenant has no OAuth2 server configuration | `Could not install integration '<name>'. The OAuth2 Server is not configured.` |
| the OAuth2 server has no public address | `Could not install integration '<name>'. The OAuth2 Server is not configured: Missing public URL.` |

Response `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Could not install integration 'Mock'. No associated OAuth2 client found."
}
```

The install is also refused with `409` when the integration does not answer `POST {baseUrl}/install`, or answers it outside 2xx: [Lifecycle Endpoints](./epi.md#3-lifecycle-endpoints) has those two messages.

**The OAuth2 client of an integration in the Heads sample data:**

| Field | Value |
|-------|-------|
| **Scopes** | `me`, `geo:read`, `orders.sales:write`, `orders.payments:write`, `payment-records:write`, `payment-means:read` |
| **State store scope** | `<store>:write`, for example `com.example.piggy:write`: added by the administrator when the integration keeps state in a [key-value store](#key-value-stores). An install changes none of the client's scopes, and creates the store named by each `<name>:write` scope the client holds where no panel or store has that name |
| **Grant Type** | `client_credentials` |
| **Access Token Lifetime** | 3600 seconds (1 hour) |
| **Refresh Token Lifetime** | 2592000 seconds (30 days) |
| **Confidential** | `true` (client secret required) |

> **Where these defaults come from:** the Heads sample data creates each EPI user with an embedded OAuth2 client that has the scopes and grants listed above. On your own CommerceOS, create the user and client yourself, as step 2 of [Build a Payment Integration](./payment-epi.md#5-connect-it-to-commerceos) shows.

### Installation Flow

```bash
# 1) Create a payment integration (name + baseUrl required)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-integrations" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"name": "Mock"},
    "baseUrl": "https://mock-payment.example.com"
  }'

# 2) Create a user for the integration with an OAuth2 client
# The user must have the integration as its holder (agent).
# First, get the integration key:
#   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/epi-integrations/name=Mock/identifiers/key"
# Then create the user with embedded OAuth2 client:
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.userId": "user-mock-integration"},
    "agent": {"identifiers": {"key": "<integration key>"}},
    "oauth2Clients": [{
      "identifiers": {"clientID": "mock-integration-client"},
      "scopes": ["me", "geo:read", "orders.sales:write", "orders.payments:write", "payment-records:write", "payment-means:read", "com.example.mock:write"],
      "secret": "your-secure-client-secret",
      "accessTokenLifetimeSeconds": 3600,
      "refreshTokenLifetimeSeconds": 2592000,
      "grants": ["client_credentials"],
      "isConfidential": true,
      "node": {"identifiers": {"com.heads.id": "ourcompany"}}
    }]
  }'

# 2b) Create the key-value store for the integration's own state, once. The scope
# com.example.mock:write on the client above is what lets the integration reach it;
# leave both out for an integration that keeps no state. The integration cannot create it,
# but the install in step 3 does, for each <name>:write scope the client holds where no
# panel or store has the name — so this step is optional when the scope is already granted.
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.mock" \
  -H "Content-Type: application/json" \
  -d '{}'

# 3) Install the integration
# The install action sends installation payload to the integration's baseUrl
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/epi-integrations/name=Mock" \
  -H "Content-Type: application/json" \
  -d '{"install": true}'

# 4) Create EPI configuration for a specific node
# NOTE: integration and node are named by key here. Any other identifier of each works as well.
# First, get the integration key:
#   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/epi-integrations/name=Mock/identifiers/key"
# Then, get the node (agent) key:
#   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/company/identifiers/key"
#   (your own company, read under org:read with a key bound to it; any other key reads null there)
# Then use those keys. The answer carries identifiers.contextConfigId, schema (the integration's
# types, read-only), configurationType and configuration with every secret member masked as ********.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.configId": "company-mock-config"},
    "integration": {"identifiers": {"key": "<integration key>"}},
    "node": {"identifiers": {"key": "<node key>"}},
    "configuration": {
      "message": "You are Company Mock!"
    }
  }'

# 5) Configure the integration for first-time setup
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations/com.example.configId=company-mock-config" \
  -H "Content-Type: application/json" \
  -d '{"configure": true}'
```

### Changing a Configuration's Values

The values of an EPI configuration are written under `/v1/epi-configurations/…` (or under the integration, at `/v1/payment-integrations/<integration>/configurations/<contextConfigId>`), scope `integrations`. A body is merged into the values held; one member is written at its own path. The integration reads the result at `/v1/context/<contextConfigId>` and cannot write there.

```bash
# The configuration holds merchantId, apiKey, limit, regions and the group endpoint.
# A partial write: what the body leaves out is kept, the group is merged, null removes a member
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations/contextConfigId=Ab_9/configuration" \
  -H "Content-Type: application/json" \
  -d '{"endpoint": {"timeout": 30}}'
# → { "merchantId": "m-1", "apiKey": "********", "limit": 5, "regions": ["north"],
#     "endpoint": { "url": "https://a.example", "timeout": 30, "password": "********" } }

# One member, at its own path
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations/contextConfigId=Ab_9/configuration/limit" \
  -H "Content-Type: application/json" \
  -d '7'
# → 7

# The context route is a read-only view, for the integration and for admin alike
curl -X PUT -H "Authorization: Bearer <integration token>" "https://example.app.heads.com/api/v1/context/Ab_9/configuration" \
  -H "Content-Type: application/json" \
  -d '{"merchantId": "x"}'
# → 403  { "@type": "forbidden", "details": "This EPI configuration is read-only", "authorizedScopes": ["integrations"], … }
```

A body of values must not carry `@if`, `@value` or `@resolveValue`: an EPI configuration stores them as keys beside the others. The rules, and the keys that read `********` by their name, are in [Working with the Configuration Store](../../reference/working-with/configuration-store.md#writing-an-epi-configurations-values).
