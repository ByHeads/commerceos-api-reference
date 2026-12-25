# CommerceOS API Examples

Comprehensive curl examples demonstrating the full capabilities of the CommerceOS API.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** The [reference documentation](../reference/) for detailed API specifications.

---

## Examples by Topic

| Topic | Description | File |
|-------|-------------|------|
| [Organization](./examples/organization.md) | People, companies, stores, and generic agents | CRUD, relations, addresses |
| [Products & Catalog](./examples/products.md) | Products, categories, families, groups, labels, images | GTIN/PLU lookup, assortment contexts |
| [Pricing](./examples/pricing.md) | Prices (net or including VAT), currencies, VAT classes | Validity periods, buyer restrictions |
| [Orders & Fulfillment](./examples/orders.md) | Trade orders, relationships, shipments, payments | Order lifecycle, fulfillment |
| [Labels](./examples/labels.md) | Labels across all entity types | Type restrictions, filtering, integration patterns |
| [Discount Rules](./examples/discount-rules.md) | Discount rules, manual discounts, trade restrictions | Promotions, bundles, volume tiers |
| [Discount Coupons](./examples/discount-coupons.md) | Coupon codes that activate discount rules | Literal codes, regex patterns, redemption caps, stackable |
| [Gift Cards & Vouchers](./examples/wallets.md) | Wallets: issue a card with a balance, hand out its code, take it at the till, move in cards from another system | Native wallet integration, `wallets/issue`, POS profile, balance |
| [Calendars & Supply Routes](./examples/calendars-and-supply-routes.md) | Guide: time zones, a calendar with exclusions, a route with its calendars, the cycles | Supply schedules |
| [Replenishment](./examples/replenishment.md) | Guide: a rule, the resolved rule, a proposal, a decision, the orders placed | Automated purchasing |
| [Purchase Orders](./examples/purchase-orders.md) | Guide: a purchase order from draft to goods receipt | Purchasing, goods receipt |
| [Suppliers](./examples/suppliers.md) | Guide: the company, contacts, the relationship, certifications, restrictions, a chain's stores | Supplier register |
| [Store Transfers](./examples/store-transfers.md) | Guide: setup, the transfer order, pick, send, receive | Moving goods between stores |
| [Stock Counts](./examples/stock-counts.md) | Guide: the count queue, counting, recount, tolerance, approval | Stocktaking |
| [Campaigns](./examples/campaigns.md) | Guide: a campaign, its prices, its window, the orders that fell in it | Campaign pricing |
| [Product Variants](./examples/product-variants.md) | Guide: dimensions, a family, its variants, GTINs | Loading an assortment |
| [POS Audit Reports](./examples/pos-audit-reports.md) | Guide: the audit events of a till, a report for a period, its file | Tax authority files |
| [Sales Statistics](./examples/sales-statistics.md) | Guide: figures by dimension, a time series, product rows, period reports | Dashboards, reporting |
| [Till Hardware](./examples/till-hardware.md) | Guide: a device, scanner, printers, scale, payment terminal, device roles | Store roll-out |
| [Closing the Till](./examples/closing-the-till.md) | Guide: the float, cash to the safe, the count, the report, its revision and approval | Cash handling |
| [Investigate a Sign-in Problem](./investigating-sign-in.md) | Guide: credentials, sign-in attempts, lockouts, links and codes, the audit log | Support, security |
| [Answering a GDPR Access Request](./gdpr-access-request.md) | Guide: find the person, export what is held, hand it over | Privacy requests |
| [Surcharge Rules](./examples/surcharge-rules.md) | Surcharge rules, surcharge reasons, pant (deposits) | Bottle deposits, environmental fees, tariffs |
| [Receipt Discounts & Surcharges](./examples/receipt-discounts-surcharges.md) | Extracting discount/surcharge data from receipts | Field expansion, per-rule breakdown, ERP integration |
| [Product Packages](./examples/product-packages.md) | Package classes, product packages, supply relations | Cartons, pallets, product vs size, package discount rules |
| [Units of Measure](./examples/units-of-measure.md) | Product units — Piece, Kilogram, Meter, Liter, etc. | Weight-based goods, measured goods, inheritance |
| [Inventory](./examples/inventory.md) | Stock places, adjustments, resets | Stock queries, warehouse zones |
| [Stock & Inventory Guide](./examples/stock-inventory-guide.md) | Comprehensive stock management | Two-dimensional model, counts, transfers, tracking, batches |
| [Serial Number Tracking](./examples/serial-number-tracking.md) | Track individual units by serial number | Quick start: configure, receive, sell, read back |
| [Product Instances & Tracking](./examples/product-instances-tracking.md) | Serial numbers, batches, instance types | MobileDevice, Artifact, productInstances, batch tracking |
| [Point of Sale](./examples/pos.md) | Terminals, carts, sessions, supervisor control, profiles, tile sets, receipts, devices, printers | Tile layouts, receipt creation, payment terminals |
| [Users & Auth](./examples/users.md) | Users, credentials, permissions, roles, role assignments, OAuth2, auth providers | User management, authentication (needs the `admin` scope, and a scope that reads agents beside it — see the [provisioning guide](./provisioning-users.md)) |
| [Configuration](./examples/configuration.md) | Countries, languages, templates, mapped types, dynamic properties, webhooks | System settings, integrations |
| [Build a payment integration](./examples/payment-epi.md) | A payment provider integration: sample server, the call set, setup in CommerceOS, go-live checklist | Sequence diagram, contract reference, conformance fixtures, [four more flows and troubleshooting](./examples/payment-epi/flows.md) |
| [Loyalty EPI reference](./examples/loyalty-epi.md) | A loyalty provider integration: the calls CommerceOS makes, the session key, capability flags | `identify`, `member-search`, `on-identify`, rewards; shares the lifecycle, headers and errors of the payment EPI |
| [Query Operators](./examples/query-operators.md) | Operators reference | Filtering, pagination, projection |
| [Advanced Patterns](./examples/advanced.md) | Complex queries, bulk operations, SQL export | Aggregations, NDJSON, mapped types |
| [Streaming](../features/streaming.md) | Output streaming, batch mutations, transaction chunking | NDJSON, `X-Transaction-Count`, error handling |

---

## Quick Reference

### HTTP Methods

| Method | Purpose | Example |
|--------|---------|---------|
| GET | Read | `GET /products` |
| POST | Create | `POST /products {...}` |
| PUT | Upsert (create, or update the members sent) | `PUT /products/key=123 {...}` |
| PATCH | Partial update | `PATCH /products/key=123 {"name": "..."}` |
| DELETE | Remove | `DELETE /labels/com.example.labelId=L1` |

### Parameterless Operators (NO parentheses!)

| Operator | Purpose |
|----------|---------|
| `~distinct` | Unique values in a collection of scalars (`languages~distinct`); for objects use `~distinctBy(member)` |
| `~flat` | Flatten arrays |
| `~typeless` | Remove @type |

`~first` (first element), `~last` (last element), `~count` (count elements) and `~any` (whether there is an element;
`~where(labels~any(…))` filters on a list member) are written bare, or with a predicate in parentheses that filters
first (`~count(status=Active)`).

Every *other* operator takes an argument, and there the parentheses are not the point — the argument is. `~take`,
`~orderBy`, `~distinctBy`, `~map` and `~renderTemplate` refuse to run without one (`400`, with a message naming the operator); the rest
answer `200` and run with no argument at all, so `products~where` returns the whole collection unfiltered and
`products~just` strips every member. See
[gotcha 9](../reference/common-gotchas.md#9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error).

### Common Identifier Patterns

| Resource | Identifier Pattern |
|----------|-------------------|
| Products | `com.myapp.sku=SKU-001` |
| People | `com.myapp.customerId=CUST-001` |
| Companies | `com.myapp.companyId=COMP-001` |
| Stores | `com.myapp.storeId=STORE-001` |
| Orders | `com.myapp.orderId=ORD-001` |
| Currencies | `currencyCode=SEK` |
| Countries | `countryCode=SE` |
| Languages | `languageCode=sv` |
| POS Terminals | `posTerminalName=Kassa%201` |
| POS Profiles | `posProfileId=default` |
| User Roles | `userRoleID=cos.cashier` |
| Receipts | `receiptID=RCP-2024-00001` |

### Receipt Date Filtering

Receipt `/after` and `/before` endpoints accept an ISO 8601 timestamp and the day-month-year form without weekday and comma, plus the relative `-=` / `+=` shorthand:

```bash
# ISO 8601 (recommended)
GET /v1/receipts/after/2024-01-01T00:00:00.000Z
GET /v1/receipts/before/2024-12-31T23:59:59.999Z

# Day, month, year: spaces are sent as %20. A time that holds a comma
# (the form with the weekday, "Mon, 01 Jan 2024 …") is not read and answers 200 null
GET /v1/receipts/after/01%20Jan%202024%2000:00:00%20GMT

# Relative to now — the leading number is HOURS
GET /v1/receipts/after/-=24
GET /v1/receipts/after/-=0:30
```

> **Note:** A time that cannot be read answers `200` `null`. `404` is for a mode the collection does not have. In the relative form the leading number is hours (`-=h[:m[:s[.ms]]]`), so `-=2000` is about 83 days, not 2000 days — see [Operators → Relative timestamps](../reference/operators.md#relative-timestamps).

---

## Notes

1. **External IDs**: Use reverse domain notation for namespacing (e.g., `com.myapp.customerId`)
2. **URL Encoding**: Special characters must be URL-encoded (space = `%20`, etc.)
3. **camelCase Paths**: Nested members use camelCase: `customerRelations`, `childCategories`, `assortmentContexts`
4. **Agent References**: Use `{"identifiers": {...}}` to reference existing agents in relationships
5. **Store Owner**: Stores use `owner` (not `parent`) to reference the owning company
6. **Product Groups**: Assign products via `parentGroup` on the product, NOT via the group's `members`
