# CommerceOS API Reference

Comprehensive documentation for integrating with the **CommerceOS REST API**. This reference covers HTTP usage, authentication, pagination, query operators, content negotiation, and common workflows.

> **Audience:** Developers and AI agents building integrations with the CommerceOS API.

---

## What This Repository Is

This is a **high-level reference, example database and cookbook-style guide** for AI agents and developers who need broad contextual understanding of the CommerceOS API. It covers:

- Common workflows and task recipes
- Query patterns and operator usage
- Patterns for common integrations with CommerceOS
- Pitfalls and troubleshooting
- Practical curl examples

**Why no endpoint listings?** The API serves its own documentation at each deployed instance. Endpoint schemas and model definitions are always up-to-date there, so this repository focuses on the higher-level patterns that don't change between versions.

The one exception is the EPI contracts: CommerceOS calls *your* service there, so no running instance can document it. The payment, wallet and loyalty kinds each have their contract here as a page and an OpenAPI 3.1 document, and [EPI Reference: What Every Integration Shares](guide/examples/epi.md) lists them. The payment kind also has a tutorial, a sample integration and a conformance tool: see [Build a Payment Integration](guide/examples/payment-epi.md).

**Version.** This reference describes one release of the CommerceOS API: the one named in the title of the [upgrading page](reference/upgrading-to-26-2-7.md). Older releases differ in places; for one of those, use the documentation your tenant serves (`/api-docs` on the instance), and that page for what changed.

---

## Where to Find Documentation

| Location | Description |
|----------|-------------|
| `<base-uri>/api-docs` | **Tenant-specific docs** - human-friendly, always check here first |
| `<base-uri>/openapi/spec.json` | **OpenAPI spec** - machine-readable endpoints and model definitions |
| [dev.heads.com/api-docs](https://dev.heads.com/api-docs) | Global documentation (when no tenant available) |
| [dev.heads.com/openapi/spec.json](https://dev.heads.com/openapi/spec.json) | Global OpenAPI spec |

`<base-uri>` here is the URL to the running CommerceOS instance, for example `https://example.app.heads.com`. `dev.heads.com` hosts a public such instance for public documentation.

**Best practice:** Use the tenant's documentation when available - it reflects the specific API version and configuration for that deployment.

---

## Repository Structure

```
commerceos-api-reference/
├── AGENTS.md                     # Instructions for AI agents that work with this repository
├── STYLE.md                      # Style guide: how a page is written, and the checks before a commit
├── README.md                     # This file
├── LICENSE                       # The license
├── getting-started/              # Onboarding and learning resources
│   └── learning-path.md          # Structured learning progression
├── guide/                        # Practical guides and examples
│   ├── agent-guide.md            # Contextual usage guide, task recipes, troubleshooting
│   ├── examples.md               # Comprehensive curl examples (index)
│   ├── examples/                 # Example sub-guides by domain
│   │   ├── calendars-and-supply-routes.md  # Guide: calendars and supply route schedules
│   │   ├── replenishment.md      # Guide: from replenishment rule to purchase order
│   │   ├── purchase-orders.md    # Guide: a purchase order from draft to goods receipt
│   │   ├── suppliers.md          # Guide: suppliers end to end
│   │   ├── store-transfers.md    # Guide: a store transfer from setup to receipt
│   │   ├── stock-counts.md       # Guide: a stock count from queue to approval
│   │   ├── campaigns.md          # Guide: run a campaign
│   │   ├── product-variants.md   # Guide: from a family to its variants
│   │   ├── pos-audit-reports.md  # Guide: the audit file of a till
│   │   ├── sales-statistics.md   # Guide: sales figures for a dashboard
│   │   ├── till-hardware.md      # Guide: connect a till's hardware
│   │   ├── closing-the-till.md   # Guide: a till's cash from the float to the approved report
│   │   ├── organization.md       # Organization and agent examples
│   │   ├── products.md           # Product and catalog examples
│   │   ├── pricing.md            # Pricing and discount examples
│   │   ├── inventory.md          # Stock and inventory examples
│   │   ├── pos.md                # POS and receipt examples
│   │   ├── orders.md             # Trade order examples
│   │   ├── users.md              # User management examples
│   │   ├── configuration.md      # Settings and config examples
│   │   ├── epi.md                # EPI reference: what every kind of integration shares
│   │   ├── epi/                  # The calls every kind of integration may make on CommerceOS
│   │   │   └── commerceos-openapi.yaml # OpenAPI 3.1: the token, the configuration of a context, the key-value store
│   │   ├── payment-epi.md        # Build a Payment Integration: the tutorial
│   │   ├── wallet-epi.md         # Wallet EPI contract: methods, the seven wallet calls, paying with a card
│   │   ├── wallet-epi/           # The wallet EPI contract as a document
│   │   │   └── epi-openapi.yaml  # OpenAPI 3.1: the calls CommerceOS makes to a wallet integration
│   │   ├── loyalty-epi.md        # Loyalty EPI contract: identify, member search, on-identify, rewards
│   │   ├── loyalty-epi/          # The loyalty EPI contract as a document
│   │   │   └── epi-openapi.yaml  # OpenAPI 3.1: the calls CommerceOS makes to a loyalty integration
│   │   ├── payment-epi/          # The payment EPI contract and its test material
│   │   │   ├── reference.md      # Contract reference: every call, header, step and error
│   │   │   ├── flows.md          # Decline, cancel, refund, asynchronous completion, troubleshooting
│   │   │   ├── epi-openapi.yaml  # OpenAPI 3.1: the calls CommerceOS makes to your integration
│   │   │   ├── commerceos-openapi.yaml # OpenAPI 3.1: the calls your integration makes to CommerceOS
│   │   │   ├── images/           # The till's screens during a payment: pos-cancel.png, pos-cancellable.png, pos-decline.png, pos-fail.png, pos-wait.png
│   │   │   ├── sample/           # Piggy Bank, a runnable sample integration (Node 22, no dependencies); README.md
│   │   │   └── scenarios/        # The conformance scenarios, one JSON file each; README.md
│   │   ├── labels.md             # Labels guide (all entity types)
│   │   ├── query-operators.md    # Query operator examples
│   │   ├── advanced.md           # Advanced usage patterns
│   │   ├── discount-rules.md     # Discount rule examples
│   │   ├── discount-coupons.md   # Coupon codes that activate discount rules
│   │   ├── wallets.md            # Gift cards and vouchers: issue with a balance, codes for the till
│   │   ├── surcharge-rules.md    # Surcharge rule configuration
│   │   ├── receipt-discounts-surcharges.md # Discounts and surcharges on receipts
│   │   ├── product-packages.md   # Packages, package classes and product sets
│   │   ├── units-of-measure.md   # Units, divisibility and conversion
│   │   ├── product-instances-tracking.md # Instance-level stock tracking
│   │   ├── serial-number-tracking.md # Serial numbers and IMEIs
│   │   └── stock-inventory-guide.md # End-to-end stock walkthrough
│   ├── advanced-queries.md       # 315 advanced query examples
│   ├── provisioning-users.md     # End-to-end user, credential and role setup
│   ├── idempotent-writes.md      # Guide: writes that are safe to send twice
│   ├── pulling-changes.md        # Guide: pulling changes without losing any
│   ├── configuration-as-files.md # Guide: apply configuration from files, then assert
│   ├── many-paths-in-one-request.md # Guide: many paths in one request, with /v1/write and /v1/read
│   ├── which-server.md           # Guide: which server am I talking to
│   ├── oauth2.md                 # Guide: connect with OAuth2
│   ├── moving-an-installation.md # Guide: move an installation
│   ├── investigating-sign-in.md  # Guide: sign-in attempts, links and codes, the audit log
│   ├── gdpr-access-request.md    # Guide: answering a GDPR access request
│   └── creating-skills.md        # How to create Claude skills
├── reference/                    # API reference documentation
│   ├── overview.md               # API basics, auth, endpoints
│   ├── upgrading-to-26-2-7.md    # What changed for clients written against an older release
│   ├── assert.md                 # PUT /v1/assert: say what paths hold, get one answer
│   ├── write-and-read.md         # PUT /v1/write and PUT /v1/read: many paths in one request
│   ├── about.md                  # GET /v1/about: the build, the environment, the feature flags; where the OpenAPI documents are served
│   ├── oauth2.md                 # The OAuth2 server: clients, grants, tokens, revocation, introspection, discovery
│   ├── methods-and-actions.md    # How a method, a finder and an action are called and what they answer
│   ├── cash.md                   # Cash register reports, cash transfers, float slips
│   ├── pos-audit.md              # POS audit events and reports, X and Z reports
│   ├── sales-reports.md          # Period reports and sales statistics
│   ├── sign-in-and-audit.md      # Sign-in attempts, lockouts, the audit log
│   ├── operations.md             # System tasks and the message log
│   ├── users.md                  # User accounts and lifecycle
│   ├── credentials.md            # The ten credential types, auth providers
│   ├── user-roles.md             # Roles, permissions, role assignments
│   ├── operators.md              # Query operators (~where, ~with, etc.)
│   ├── operators-catalog.md      # Complete operator reference catalog
│   ├── pagination.md             # Pagination patterns and best practices
│   ├── primitives.md             # Primitive types and values
│   ├── receipts.md               # Receipt data model and operations
│   ├── stock-entries.md          # Set stock to a target quantity; the server writes the deltas
│   ├── trade-records.md          # Ledger log of order activity; writable sync markers
│   ├── mapped-types.md           # Data transformation
│   ├── mapped-types-dry-run.md   # Stateless dry-run endpoint for mapped types
│   ├── sync-webhooks.md          # Automated data synchronization, and receiving deliveries a sender pushes
│   ├── resource-patterns.md      # Common resource patterns
│   ├── type-members.md           # Type member reference
│   ├── openapi-extensions.md     # OpenAPI vendor extensions (x-* properties)
│   ├── common-gotchas.md         # Known pitfalls and solutions
│   ├── platform-takeaways.md     # Cross-cutting behaviors
│   ├── email-integrations.md     # Email provider configuration
│   ├── working-with/             # Domain-specific guides
│   │   ├── calendars-and-supply-routes.md  # Time zones, calendars, supply routes and their schedule
│   │   ├── replenishment.md      # Replenishment rules and order proposals
│   │   ├── supplier-compliance.md  # Manufacturers, certifications, site audits, trade restrictions
│   │   ├── dangerous-goods.md    # Dangerous goods, hazard classes, fire permits
│   │   ├── exchange-rates.md     # Currency pairs and rates; an order's rate
│   │   ├── assortments.md        # Assortment owners, contexts, what makes a product sell
│   │   ├── products.md           # Working with products
│   │   ├── customers.md          # Working with customers
│   │   ├── orders.md             # Working with trade orders
│   │   ├── pos-carts.md          # POS carts, sessions and supervisor control
│   │   ├── configuration-store.md  # /v1/context: config panel values, key-value stores, EPI configurations, scopes, placeholders
│   │   ├── prices.md             # Working with prices
│   │   ├── purchasing.md         # Purchase orders, deliveries and supplier returns
│   │   ├── stock.md              # Working with stock/inventory
│   │   └── vat.md                # VAT classes, areas and rules; prices including VAT
│   └── integration-templates/    # Comprehensive integration guides
│       ├── crm-customer-sync.md  # CRM customer synchronization
│       ├── pim-product-sync.md   # PIM product catalog sync
│       ├── orders-integration.md # Order management integration
│       ├── bi-receipts-analytics.md # BI/analytics receipt export
│       └── retail-implementation.md # Retail implementation patterns
├── features/                     # Feature-specific documentation
│   ├── streaming.md              # Streaming and batch processing guide
│   ├── sql-export.md             # SQL export specification
│   └── config-import-export.md   # The config import/export utility of the API utilities page, and the requests it sends
└── tools/
    ├── epi-check/                # Conformance tool for payment integrations (Node 22, no dependencies)
    │   ├── README.md             # How to run the tool and read its report
    │   ├── openapi.mjs           # Writes and checks the OpenAPI documents of every kind of EPI integration
    │   └── contract/             # The homes of the EPI contracts: a schema file and a route table for each kind, and what all share
    └── style-check/              # The checks of STYLE.md for the pages of this repository (Node 22, no dependencies); README.md
```

---

## Quick Start

1. **New to the API?** Start with [`getting-started/learning-path.md`](getting-started/learning-path.md)
2. **How do I...?** See [`guide/agent-guide.md`](guide/agent-guide.md) for task recipes and troubleshooting
3. **Need examples?** See [`guide/examples.md`](guide/examples.md) for curl examples
4. **Advanced queries?** Check [`guide/advanced-queries.md`](guide/advanced-queries.md) for 315 examples
5. **Looking for operators?** See [`reference/operators.md`](reference/operators.md)
6. **Avoiding pitfalls?** Read [`reference/common-gotchas.md`](reference/common-gotchas.md)
7. **Building a payment integration?** Start with [`guide/examples/payment-epi.md`](guide/examples/payment-epi.md), then test it with [`tools/epi-check`](tools/epi-check/README.md)

---

## Key Topics

| Topic | Documentation |
|-------|---------------|
| API Overview | [`reference/overview.md`](reference/overview.md) |
| Query Operators | [`reference/operators.md`](reference/operators.md) |
| Pagination | [`reference/pagination.md`](reference/pagination.md) |
| Mapped Types | [`reference/mapped-types.md`](reference/mapped-types.md) |
| Sync Webhooks | [`reference/sync-webhooks.md`](reference/sync-webhooks.md) |
| Type Members | [`reference/type-members.md`](reference/type-members.md) |
| Users & Credentials | [`reference/users.md`](reference/users.md), [`reference/credentials.md`](reference/credentials.md), [`reference/user-roles.md`](reference/user-roles.md) |
| Provisioning Users | [`guide/provisioning-users.md`](guide/provisioning-users.md) |
| Safe Retries | [`guide/idempotent-writes.md`](guide/idempotent-writes.md) |
| Pulling Changes | [`guide/pulling-changes.md`](guide/pulling-changes.md) |
| Configuration from Files, Assert | [`guide/configuration-as-files.md`](guide/configuration-as-files.md), [`reference/assert.md`](reference/assert.md) |
| Many Paths in One Request | [`reference/write-and-read.md`](reference/write-and-read.md), [`guide/many-paths-in-one-request.md`](guide/many-paths-in-one-request.md) |
| Which Server, Which Build | [`reference/about.md`](reference/about.md), [`guide/which-server.md`](guide/which-server.md) |
| OAuth2 | [`reference/oauth2.md`](reference/oauth2.md), [`guide/oauth2.md`](guide/oauth2.md) |
| Moving an Installation | [`guide/moving-an-installation.md`](guide/moving-an-installation.md) |
| Methods and Actions | [`reference/methods-and-actions.md`](reference/methods-and-actions.md) |
| Purchasing and Replenishment | [`guide/examples/purchase-orders.md`](guide/examples/purchase-orders.md), [`guide/examples/replenishment.md`](guide/examples/replenishment.md), [`guide/examples/calendars-and-supply-routes.md`](guide/examples/calendars-and-supply-routes.md), [`guide/examples/suppliers.md`](guide/examples/suppliers.md) |
| Stock Counts and Transfers | [`guide/examples/stock-counts.md`](guide/examples/stock-counts.md), [`guide/examples/store-transfers.md`](guide/examples/store-transfers.md) |
| Campaigns and Variants | [`guide/examples/campaigns.md`](guide/examples/campaigns.md), [`guide/examples/product-variants.md`](guide/examples/product-variants.md) |
| Tills: Hardware, Audit, Cash, Sales Figures | [`guide/examples/till-hardware.md`](guide/examples/till-hardware.md), [`guide/examples/pos-audit-reports.md`](guide/examples/pos-audit-reports.md), [`reference/cash.md`](reference/cash.md), [`guide/examples/closing-the-till.md`](guide/examples/closing-the-till.md), [`guide/examples/sales-statistics.md`](guide/examples/sales-statistics.md) |
| Sign-in, Audit Log, GDPR | [`guide/investigating-sign-in.md`](guide/investigating-sign-in.md), [`reference/sign-in-and-audit.md`](reference/sign-in-and-audit.md), [`guide/gdpr-access-request.md`](guide/gdpr-access-request.md) |
| OpenAPI Extensions | [`reference/openapi-extensions.md`](reference/openapi-extensions.md) |
| Streaming | [`features/streaming.md`](features/streaming.md) |
| Common Gotchas | [`reference/common-gotchas.md`](reference/common-gotchas.md) |
| Resource Patterns | [`reference/resource-patterns.md`](reference/resource-patterns.md) |
| Task Recipes | [`guide/agent-guide.md`](guide/agent-guide.md) |
| Troubleshooting | [`guide/agent-guide.md`](guide/agent-guide.md) |
| Curl Examples | [`guide/examples.md`](guide/examples.md) |
| Advanced Queries | [`guide/advanced-queries.md`](guide/advanced-queries.md) |
| Creating Skills | [`guide/creating-skills.md`](guide/creating-skills.md) |
| EPI Integrations: What Every Kind Shares | [`guide/examples/epi.md`](guide/examples/epi.md), [`guide/examples/epi/commerceos-openapi.yaml`](guide/examples/epi/commerceos-openapi.yaml) |
| Payment Integration (EPI) | [`guide/examples/payment-epi.md`](guide/examples/payment-epi.md), [`guide/examples/payment-epi/reference.md`](guide/examples/payment-epi/reference.md) |
| Payment Conformance Tool | [`tools/epi-check/README.md`](tools/epi-check/README.md) |
| Style Guide for Writers of These Pages | [`STYLE.md`](STYLE.md), checked with [`tools/style-check`](tools/style-check/README.md) |
| Wallet Integration (EPI) | [`guide/examples/wallet-epi.md`](guide/examples/wallet-epi.md), [`guide/examples/wallet-epi/epi-openapi.yaml`](guide/examples/wallet-epi/epi-openapi.yaml) |
| Loyalty Integration (EPI) | [`guide/examples/loyalty-epi.md`](guide/examples/loyalty-epi.md), [`guide/examples/loyalty-epi/epi-openapi.yaml`](guide/examples/loyalty-epi/epi-openapi.yaml) |

---

## Common Patterns

### Query Operators

```bash
# Filter and paginate
GET /v1/products~where(status=Active)~take(10)

# Expand fields
GET /v1/products/com.example.sku=ABC~with(prices,categories)

# Project specific fields only
GET /v1/trade-orders~just(identifiers,totalAmount,status)

# Apply mapped type transformation
GET /v1/receipts~map(com.heads.receipt-csv)
```

### External Identifiers

Resources support user-defined external identifiers using reverse-domain notation:

```bash
# Lookup by external ID
GET /v1/products/com.example.sku=WIDGET-001

# Create with external ID
PUT /v1/products
[{ "identifiers": { "com.example.sku": "WIDGET-001" }, "name": "Widget" }]
```

---

## Pitfalls

- A sync webhook's `in` that reads the API itself (a `url` that starts `api/v1/`) uses `url` only: `method`, `auth`, `headers` and `body` are not used. An external `in` uses them. `out.http.body` is ignored: the mapped item is sent, or what `resolveBody` answers where one is set.
- `~map` only accepts mapped type names, not inline selectors like `~map(name)`. Use `~just(...)` for simple projections or define a mapped type.
- `X-Request-Map` maps the body of a `PUT` with a mapped type before it is written. A `POST` or a `PATCH` that carries the header fails and stores nothing: use `PUT`, or transform the data on your side.
- Query parameters are normalized into a fixed operator order; `orderby` runs before `offset/limit`, so sorting happens before pagination. If you need a different operator sequence, use path operators.
- Customer group membership is managed on trade relationships (`/v1/trade-relationships/{id}/groups`); `/v1/people|companies/{id}/customerGroups` lists groups owned by the agent, not membership.
- A place's or stock place's `parent` is named by an external identifier or by its key (`identifiers.key`), in a `POST` and in a `PATCH`.
- `fields=a,b` uses projection (`~just`/`~simpleJust`) unless `fields=all/none/default`; use `~with(...)` when you need expansion semantics.
- Operator chains run in URL order; rearranging operators can change results, so keep them in a logical sequence.
- `~orderBy` accepts a single selector; there is no compound sort, and multi-field ordering is rejected with a `400`.
- `/after`/`/before` time-relative endpoints accept ISO 8601 timestamps, the day-month-year form without weekday and comma (`01%20Jan%202024%2000:00:00%20GMT`), and the relative `-=`/`+=` shorthand, where the leading number is **hours** — `-=2000` is ~83 days, not 2000 days.
- Operator chains are literal: `~where(...)~take(N)` stops scanning at the Nth match, while `~take(N)~where(...)` truncates first and then filters (usually returning nothing). Filter before you limit.
- Product category/group hierarchies do not accept a `parent` field or `/children` endpoints; use `childCategories` on the parent category and `parentGroup` + `members` on product group nodes.
- Product images are keyed by `identifiers.url` or by an external identifier, with no `altText`/`sortOrder` metadata. An image refers to a URL or carries its content, sent inline as `data`; CommerceOS then serves it at `contentUrl` (resize with `?w=`/`?h=`/`&fit=`). Documents go under a product's `files` or an agent's `attachments`. See [Working with Products → Images](reference/working-with/products.md#images).

---

## License

MIT License - see [LICENSE](LICENSE) for details.
