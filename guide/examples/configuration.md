# Configuration & Reference Data Examples

Curl examples for countries, languages, templates, mapped types, dynamic properties, payment methods, discount/return reasons, delivery/payment terms, sales channels, customer groups, sync webhooks, shortened links, key-value stores, config API, order numbering serials, and EPI integrations.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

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

# Create/update country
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
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/templates/templateId=default-receipt"

# Create a template (templateLanguage + mimeType required)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/templates" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"templateId": "custom-receipt"},
    "name": "Custom Receipt Template",
    "templateLanguage": "handlebars",
    "mimeType": "text/html",
    "text": "RECEIPT\n========\n{{items}}\n--------\nTotal: {{total}}"
  }'

# Update template
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/templates/templateId=custom-receipt" \
  -H "Content-Type: application/json" \
  -d '{"text": "RECEIPT v2\n========\n{{items}}\n--------\nTotal: {{total}}\nThank you!"}'
```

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
    "identifiers": {"mappedTypeName": "com.myapp.product-export"},
    "body": {
      "sku": "identifiers/com.myapp.sku",
      "name": "name",
      "price": "prices~first/amount"
    }
  }'

# Use mapped type in query
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~map(com.myapp.product-export)~take(10)"

# Map a receipts bundle (default mapped type)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~map(com.heads.receipts-zip)"

# Map request bodies on write (NOT CURRENTLY WORKING - see note below)
# This example shows intended usage but X-Request-Map is blocked pending resolver changes.
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -H "X-Request-Map: com.myapp.product-import" \
  -d '[{"sku":"P-001","title":"Mapped Product","state":"Active"}]'
```

> **Important: X-Request-Map is currently blocked**
>
> Request-body mapping via `X-Request-Map` is not reliable yet. The resolver treats selectors like `"sku"` as reference paths (`regularStringsMapping="reference"`), but raw JSON has no Pillow type context, so resolution fails. Until the resolver supports literal mapping of raw JSON, this feature is effectively unsupported. Use normal payloads or `~map(...)` on reads instead.

---

## Dynamic Properties

Namespaced members an integration adds to a concept without a schema change. Register once at deploy time, then use the key on individual records. Full rules — including which write scope each collection's registry sits behind — in [Dynamic Properties](../../reference/resource-patterns.md#dynamic-properties).

```bash
# List the dynamic properties defined on products
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic"

# Register one (needs products:write)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic" \
  -H "Content-Type: application/json" \
  -d '{"com.myapp.tracking": {"propertyType": "string", "description": "Carrier tracking id"}}'

# The response is the registry as it stands - if com.myapp.tracking is not in it,
# the write was dropped for want of a write scope. There is no error to catch.

# Read one property's definition
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic/com.myapp.tracking"

# Change only the description - never re-register just to reword it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic/com.myapp.tracking/description" \
  -H "Content-Type: application/json" \
  -d '"Carrier tracking number"'

# requiredOnCreate can go straight in the registration body above; this leaf sets it
# without re-registering. Either way, a later registration that omits the flag clears it.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic/com.myapp.tracking/requiredOnCreate" \
  -H "Content-Type: application/json" \
  -d 'true'

# Set the value on a record - a top-level namespaced key, not under properties
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.myapp.sku=WIDGET-001" \
  -H "Content-Type: application/json" \
  -d '{"com.myapp.tracking": "TRK-99"}'

# Read it back - values are non-essential, and ~withAll does NOT include them
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.myapp.sku=WIDGET-001~with(com.myapp.tracking)"

# Remove the registration - this also stops every stored value reading
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/properties/dynamic" \
  -H "Content-Type: application/json" \
  -d '{"com.myapp.tracking": null}'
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
    "identifiers": {"methodId": "com.myapp.gift-card"},
    "name": "Gift Card"
  }'

# Update payment method
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/payment-methods/methodId=com.myapp.gift-card" \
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
    "identifiers": {"com.myapp.reasonId": "EMPLOYEE"},
    "name": "Employee Discount"
  }'

# A discount reason for certain product groups only. applicableProductGroups is in the plain read:
# "The product groups this reason applies to. Empty means every product. The till offers the
# reason for a product in one of the groups or below it."
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/discount-reasons" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.reasonId": "DAMAGED"},
    "name": "Damaged",
    "applicableProductGroups": [{"identifiers": {"com.myapp.groupId": "shoes"}}]
  }'
# 201 {"@type":"discount reason","identifiers":{…,"com.myapp.reasonId":"DAMAGED"},"name":"Damaged","active":true,
#      "applicableProductGroups":[{"@type":"product group","identifiers":{…,"com.myapp.groupId":"shoes"},"name":"Shoes"}]}

# Add one group, take one out. A plain list in a PATCH, or a PUT at
# /discount-reasons/{id}/applicableProductGroups, replaces the list; [] empties it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-reasons/com.myapp.reasonId=DAMAGED" \
  -H "Content-Type: application/json" \
  -d '{"applicableProductGroups": {"add": [{"identifiers": {"com.myapp.groupId": "outlet"}}]}}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/discount-reasons/com.myapp.reasonId=DAMAGED" \
  -H "Content-Type: application/json" \
  -d '{"applicableProductGroups": {"remove": [{"identifiers": {"com.myapp.groupId": "shoes"}}]}}'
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
    "identifiers": {"com.myapp.reasonId": "DEFECTIVE"},
    "name": "Defective Product",
    "usedForReturns": true,
    "restock": false
  }'
```

---

## Delivery & Payment Terms

```bash
# List delivery terms
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/delivery-terms"

# Create a delivery term through the collection for its code.
# The collection fixes the code, so there is no incotermCode to send.
# NOTE: location setter requires a database key. First, get the place key:
#   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/places/address.cityName=Stockholm/identifiers/key"
# Then use that key in the location field:
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/fob-delivery-terms" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.termId": "FOB-STOCKHOLM"},
    "location": {
      "identifiers": {"key": "plc123456789012345678901234567890"}
    }
  }'

# The same term through the generic collection, where the code selects the type.
# The response names what it became - a "fob delivery term", not the collection
# you posted to.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/incoterm-delivery-terms" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.termId": "FOB-GOTHENBURG"},
    "incotermCode": "FOB"
  }'

# List payment terms
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-terms"

# Create payment term (no description field supported)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-terms" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.termId": "NET30"},
    "name": "Net 30"
  }'
```

> **`incotermCode` decides the term's type, so a mismatched code moves the record.** Posting to `/v1/cfr-delivery-terms` with `"incotermCode": "DDP"` answers `200` naming a `ddp delivery term`, and that record is then absent from `/v1/cfr-delivery-terms` entirely. Omit the code when the collection already implies it, and check the `@type` you get back against the one the collection implies. See [Incoterms](../../reference/working-with/stock.md#incotermcode-is-the-type-not-a-label) and [gotcha 48](../../reference/common-gotchas.md#48-a-member-write-can-move-a-record-to-another-collection).

---

## Sales Channels

```bash
# List all sales channels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sales-channels"

# Get sales channel by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sales-channels/com.myapp.channelId=webshop"

# Get sales channel products
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sales-channels/com.myapp.channelId=webshop/products"

# Create a sales channel
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/sales-channels" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.channelId": "webshop"},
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
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customer-groups/com.myapp.groupId=vip"

# Get customer group members (trade relationships in this group)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/customer-groups/com.myapp.groupId=vip/members"

# Create a customer group
# NOTE: owner setter requires a database key. First, get the agent key:
#   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/identifiers/key"
#   (`com.heads.id=ourcompany` stands for an identifier of your own company: use the one your tenant has)
# Then use that key in the owner field:
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/customer-groups" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.groupId": "vip"},
    "name": "VIP Customers",
    "memberMoniker": "VIP",
    "owner": {"identifiers": {"key": "agt123456789012345678901234567890"}}
  }'

# Assign a customer to a group (via trade relationship)
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-relationships/com.myapp.relId=REL-001/groups" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.myapp.groupId": "vip"}}'

# Remove a customer from a group
curl -X DELETE -u ":banana" \
  "https://example.app.heads.com/api/v1/trade-relationships/com.myapp.relId=REL-001/groups/com.myapp.groupId=vip"
```

---

## Sync Webhooks

```bash
# List all sync webhooks
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks"

# Get sync webhook by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.myapp.webhookId=product-sync"

# Create a sync webhook
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.webhookId": "product-sync"},
    "name": "Product Sync to ERP",
    "description": "Syncs new products to external ERP system",
    "when": "api/v1/now/0_0_*_*_*",
    "repeat": true,
    "in": {
      "method": "GET",
      "url": "api/v1/products~where(status=Active)~take(100)"
    },
    "out": {
      "method": "POST",
      "url": "https://erp.example.com/api/products",
      "auth": {
        "basic": {
          "username": "api-user",
          "password": "api-secret"
        }
      }
    }
  }'

# Update sync webhook
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.myapp.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{"repeat": false}'

# then.set doing both jobs at once: write to another resource AND clear a flag
# on the source product. Keys that look like a resource path (start with /, ~, $,
# or api/...) are side-effect writes; every other key is patched onto the source.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.myapp.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{
    "then": {
      "set": {
        "api/v1/stock-entries": "$this~map(com.myapp.inbound-stock-entry)~array",
        "com.myapp.stockSyncRequested": false
      }
    }
  }'

# Is a run executing right now, and is an abort pending?
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.myapp.webhookId=product-sync~just(inFlightSince,abortRequestedAt,error)"

# Stop the run that is currently executing (400 if none is in flight).
# The webhook keeps its schedule and runs again at the next `when`.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.myapp.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{"abort": true}'

# Stop a runaway webhook for good: pause first, then abort — in that order the
# aborted run has no schedule to return to.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.myapp.webhookId=product-sync" \
  -H "Content-Type: application/json" \
  -d '{"when": "never"}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.myapp.webhookId=product-sync" \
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

# Create shortened link (url + validTo required; shortenedLinkID is auto-generated)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/shortened-links" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://shop.example.com/promotions/summer-2024",
    "validTo": "2025-12-31T23:59:59Z",
    "expirationRedirect": "https://shop.example.com/expired"
  }'
```

---

## Config Panels

A config panel is a named configuration document an administrator keeps for an integration: a **type schema** and the **values** that fit it. The back office renders the schema as a form, so an administrator fills in an integration's settings there — credentials, defaults, mappings — and the integration reads the values through [`/v1/context`](../../reference/working-with/configuration-store.md) with its own token. The administrator's routes below are `/v1/config-panels`, scope `config`.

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
      "sender": {"name": "Shade AB", "city": "Stockholm"},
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
# → { "apiKey": "********", "defaultService": "standard", "sender": { "name": "Shade AB", "city": "Göteborg" }, "parcels": [{ "weightKg": 2 }, { "weightKg": 5 }] }

# An object written to a group is merged into the group
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/sender" \
  -H "Content-Type: application/json" \
  -d '{"city": "Stockholm"}'
# → { "name": "Shade AB", "city": "Stockholm" }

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

**The schema** is written as the API's own type declarations are: types by name, each `{ "description", "members", "examples"? }`, a member `{ "type", "description", "title"?, "examples"?, "requiredOnCreate"?, "multiline"?, "hidden"?, "sortOrder"? }`. A member's `type` is a type expression over the API's primitive types — `string`, `number`, `boolean`, `date-time`, `secret`, `'a' or 'b'`, a trailing `?` for optional, `[]` for a list — or the name of another type of the panel for a nested object (`"sender": {"type": "carrier sender"}`, a list of them `"carrier parcel[]?"`). A map of free keys is a type with `additionals: { "key", "value" }`. Descriptions and titles take a string (the en-US text) or the text by locale, `{"en-US": "…", "sv-SE": "…"}`. The back office labels a field by its `title`, keeps the `description` behind an info icon and uses the first of `examples` as the placeholder.

**What a schema may not do.** A member without a `description` fails the whole schema (`400 Expected a type schema: a map from type names to their descriptions and members`). No member may be typed `dynamic`, in any type of the panel (`400 The member '<member>' of '<type>' is typed dynamic; a config panel member needs a declared type`) — declare a list of a row type instead and read a row with `…/rows~where(code=…)~first`. A type may not take a name the API already uses (`400 'secret' is a type of the API; a type schema's types need names of their own`). `configurationType` must name a type of the schema.

**Writes.** A write of the element validates the complete resulting panel — `schema`, `configurationType` and `configuration` together — so a body that adds a type, a member and its value is one request. A member the body leaves out keeps its stored value; `configuration` given is merged into the values held: a value the body names is set, a value it leaves out is kept, `null` removes one, an object for a group is merged into the group and a list replaces the list. `{"configuration": null}` empties the values, unless the panel has a `requiredOnCreate` member (`400 Missing required config panel member '<member>'`). A `schema` written without a member that holds a value is `400 Unknown config panel member '<name>'` until the same body sends `null` for that member. The rules of a write below the values — a group that holds nothing, a key the schema does not take, lists, a write envelope at the path of one value — are in [Working with the Configuration Store](../../reference/working-with/configuration-store.md#config-panel-values). Values beside `schema` are `400 Unknown config panel member '<name>': values go under configuration`; an undeclared member under `configuration` is `400 Unknown config panel member '<name>'`, and inside a nested object `400 Unknown member '<name>' of '<type>'`. A map body keyed by name at `PUT /v1/config-panels` is `400`. Members typed `secret` read back `********` on these routes, nested and in lists too; the integration reads them in clear through [`/v1/context`](../../reference/working-with/configuration-store.md#secrets).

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

# Tune sync-webhook timings (all optional numbers; unset reads back as the default)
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

The four sync-webhook timings on `/v1/config/api` are **tenant-wide** — they apply to every webhook and have no per-webhook override. See [System Configuration](../../reference/sync-webhooks.md#system-configuration-v1configapi) for what each one controls and when a change takes effect.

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
  -d '[{"identifiers": {"com.myapp.serialId": "PO-SERIAL"}, "prefix": "PO-", "nextOrdinal": 1, "length": 5}]'

# Point the order configuration at it - the next purchase order reads identifiers.customersId "PO-00001"
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/root-order" \
  -H "Content-Type: application/json" \
  -d '{"incomingTradeOrderSerial": {"identifiers": {"com.myapp.serialId": "PO-SERIAL"}}}'

# Goods-receipt and supplier-return numbers the same way
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/config/root-order" \
  -H "Content-Type: application/json" \
  -d '{"supplierDeliverySerial": {"identifiers": {"com.myapp.serialId": "GR-SERIAL"}},
       "supplierReturnSerial": {"identifiers": {"com.myapp.serialId": "RET-SERIAL"}}}'

# Read the configuration back
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/root-order"

# The issued numbers are indexes
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/customersId=PO-00001"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/deliveries/receiversId=GR-00001"
```

The issued order numbers are read-only — a `PATCH` on `identifiers.customersId` or `suppliersId` is a `200` that changes nothing. The delivery and return numbers are writable, so a document created outside the numbered node can be given one by hand. See [Working with Purchasing → Your Purchase Order Number](../../reference/working-with/purchasing.md#your-purchase-order-number-identifierscustomersid).

---

## EPI Integrations & Configurations

To build the integration behind `baseUrl`, read [Build a payment integration](./payment-epi.md).

### OAuth2 Client Prerequisites

Installing an EPI integration requires a **confidential OAuth2 client** associated with the integration's user (`User.byHolder(integration)`). The install action will fail if:

- No associated OAuth2 client exists
- Multiple OAuth2 clients exist for the integration user
- The OAuth2 client has no secret (non-confidential)
- The OAuth2 Server is not configured

**Default OAuth2 Client Configuration (from API-gen seeds):**

| Field | Value |
|-------|-------|
| **Scopes** | `me`, `geo:read`, `orders.sales:write`, `orders.payments:write`, `payment-records:write`, `payment-means:read` |
| **State store scope** | `<store>:write`, for example `com.example.piggy:write`: added by the administrator when the integration keeps state in a [key-value store](#key-value-stores). An install changes none of the client's scopes, and creates the store named by each `<name>:write` scope the client holds where no panel or store has that name |
| **Grant Type** | `client_credentials` |
| **Access Token Lifetime** | 3600 seconds (1 hour) |
| **Refresh Token Lifetime** | 2592000 seconds (30 days) |
| **Confidential** | `true` (client secret required) |

> **Where these defaults come from:** the Heads sample data creates each EPI user with an embedded OAuth2 client that has the scopes and grants listed above. On your own CommerceOS, create the user and client yourself, as step 2 of [Build a payment integration](./payment-epi.md#5-connect-it-to-commerceos) shows.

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
    "identifiers": {"com.myapp.userId": "user-mock-integration"},
    "agent": {"identifiers": {"key": "<integration-db-key>"}},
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
#   curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/companies/com.heads.id=ourcompany/identifiers/key"
#   (`com.heads.id=ourcompany` stands for an identifier of your own company: use the one your tenant has)
# Then use those keys. The answer carries identifiers.contextConfigId, schema (the integration's
# types, read-only), configurationType and configuration with every secret member masked as ********.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.myapp.configId": "company-mock-config"},
    "integration": {"identifiers": {"key": "epi123456789012345678901234567890"}},
    "node": {"identifiers": {"key": "agt123456789012345678901234567890"}},
    "configuration": {
      "message": "You are Company Mock!"
    }
  }'

# 5) Configure the integration for first-time setup
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/epi-configurations/com.myapp.configId=company-mock-config" \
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

---

## Metrics: Sync Webhooks

Example metrics emitted per webhook run using the webhook `logName`:

```text
cos_sync_webhook_runs_total{webhook_log_name="WebHook 'product-sync'",status="success"} 12
cos_sync_webhook_runs_total{webhook_log_name="WebHook 'product-sync'",status="failure"} 2
cos_sync_webhook_retries_total{webhook_log_name="WebHook 'product-sync'"} 1
cos_sync_webhook_attempts_exhausted_total{webhook_log_name="WebHook 'product-sync'"} 0
cos_sync_webhook_last_success_timestamp_ms{webhook_log_name="WebHook 'product-sync'"} 1734514825012
cos_sync_webhook_last_failure_timestamp_ms{webhook_log_name="WebHook 'product-sync'"} 1734514750123
cos_sync_webhook_duration_ms_bucket{webhook_log_name="WebHook 'product-sync'",le="1000"} 10
cos_sync_webhook_duration_ms_bucket{webhook_log_name="WebHook 'product-sync'",le="+Inf"} 14
```

Notes:
- Labels use `logName` for human-readable identification.
- Do not include URLs, secrets, or error messages in labels.
- Cardinality of 10-30 per tenant is acceptable.
