# Agent Instructions for CommerceOS API Reference

This document provides guidance for AI agents working with the CommerceOS API reference repository.

---

## Repository Purpose

This repository contains **external API reference documentation** for the CommerceOS REST API. It is designed for:

- Developers integrating with the CommerceOS API
- AI agents that need to understand API usage patterns
- Integration partners building on the platform

**Important:** This repository must NOT contain internal implementation details about API internals, Pillow framework internals, or CommerceOS platform internals.

---

## Repository Structure

```
commerceos-api-reference/
├── AGENTS.md                     # This file - agent instructions
├── README.md                     # Repository overview and quick start
├── STYLE.md                      # Style guide: how a page is written, and the checks before a commit
├── LICENSE                       # The license
├── getting-started/
│   └── learning-path.md          # Structured learning progression
├── guide/
│   ├── agent-guide.md            # Contextual usage guide, task recipes, troubleshooting
│   ├── examples.md               # Comprehensive curl examples
│   ├── examples/                 # Domain-specific example files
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
│   │   ├── advanced.md           # Advanced query patterns
│   │   ├── configuration.md      # System configuration examples
│   │   ├── epi.md                # EPI reference: what every kind of integration shares
│   │   ├── epi/                  # The calls every kind of integration may make on CommerceOS
│   │   │   └── commerceos-openapi.yaml # OpenAPI 3.1: the token, the configuration of a context, the key-value store
│   │   ├── payment-epi.md        # Build a Payment Integration: tutorial
│   │   ├── payment-epi/          # The payment EPI contract and its test material
│   │   │   ├── reference.md      # Contract reference: every call, header, step and error
│   │   │   ├── flows.md          # Decline, cancel, refund, asynchronous completion, troubleshooting
│   │   │   ├── epi-openapi.yaml  # OpenAPI 3.1: the calls CommerceOS makes to your integration
│   │   │   ├── commerceos-openapi.yaml # OpenAPI 3.1: the calls your integration makes to CommerceOS
│   │   │   ├── images/           # The till's screens during a payment
│   │   │   ├── sample/           # Piggy Bank, a runnable sample integration (Node 22, no dependencies); README.md
│   │   │   └── scenarios/        # The conformance scenarios, one JSON file each; README.md
│   │   ├── wallet-epi.md         # Wallet EPI contract: methods, the seven wallet calls, paying with a card
│   │   ├── wallet-epi/           # The wallet EPI contract as a document
│   │   │   └── epi-openapi.yaml  # OpenAPI 3.1: the calls CommerceOS makes to a wallet integration
│   │   ├── loyalty-epi.md        # Loyalty EPI contract: identify, member search, on-identify, rewards
│   │   ├── loyalty-epi/          # The loyalty EPI contract as a document
│   │   │   └── epi-openapi.yaml  # OpenAPI 3.1: the calls CommerceOS makes to a loyalty integration
│   │   ├── discount-rules.md     # Discount and pricing rules
│   │   ├── discount-coupons.md   # Coupon codes that activate discount rules
│   │   ├── inventory.md          # Stock and inventory management
│   │   ├── labels.md             # Labels on any entity
│   │   ├── orders.md             # Order operations
│   │   ├── organization.md       # Agents, stores, companies
│   │   ├── pos.md                # Point-of-sale operations, profiles and tile sets
│   │   ├── pricing.md            # Price management
│   │   ├── product-instances-tracking.md  # Instance-level stock tracking
│   │   ├── product-packages.md   # Packages, package classes and product sets
│   │   ├── products.md           # Product CRUD examples
│   │   ├── query-operators.md    # Operator usage examples
│   │   ├── receipt-discounts-surcharges.md  # Discounts and surcharges on receipts
│   │   ├── serial-number-tracking.md  # Serial numbers and IMEIs
│   │   ├── stock-inventory-guide.md   # End-to-end stock walkthrough
│   │   ├── surcharge-rules.md    # Surcharge rule configuration
│   │   ├── units-of-measure.md   # Units, divisibility and conversion
│   │   ├── users.md              # User and permission examples
│   │   └── wallets.md            # Gift cards and vouchers: issue with a balance, codes for the till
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
├── reference/
│   ├── overview.md               # API basics, auth, endpoints
│   ├── upgrading-to-26-2-7.md    # What changed for clients written against an older release; the one page that names versions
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
│   ├── operators.md              # Query operators reference
│   ├── operators-catalog.md      # Complete operator catalog
│   ├── pagination.md             # Pagination patterns and strategies
│   ├── primitives.md             # Primitive types and values
│   ├── receipts.md               # Receipt data model and operations
│   ├── stock-entries.md          # Set stock to a target quantity; the server writes the deltas
│   ├── trade-records.md          # Ledger log of order activity; trade-records:write markers
│   ├── mapped-types.md           # Data transformation
│   ├── mapped-types-dry-run.md   # Stateless dry-run endpoint for mapped types
│   ├── resource-patterns.md      # Common resource patterns
│   ├── type-members.md           # Type member reference
│   ├── openapi-extensions.md     # OpenAPI vendor extensions (x-* properties)
│   ├── common-gotchas.md         # Known pitfalls
│   ├── platform-takeaways.md     # Cross-cutting behaviors
│   ├── email-integrations.md     # Email provider config
│   ├── sync-webhooks.md          # Webhook synchronization, and receiving deliveries a sender pushes
│   ├── working-with/             # Domain-specific guides
│   │   ├── calendars-and-supply-routes.md  # Time zones, calendars, supply routes and their schedule
│   │   ├── replenishment.md      # Replenishment rules and order proposals
│   │   ├── supplier-compliance.md  # Manufacturers, certifications, site audits, trade restrictions
│   │   ├── dangerous-goods.md    # Dangerous goods, hazard classes, fire permits
│   │   ├── exchange-rates.md     # Currency pairs and rates; an order's rate
│   │   ├── assortments.md        # Assortment owners and contexts across stores and companies
│   │   ├── customers.md          # Customer management
│   │   ├── orders.md             # Order lifecycle and operations
│   │   ├── pos-carts.md          # POS carts, sessions and supervisor control
│   │   ├── configuration-store.md  # /v1/context: config panel values, key-value stores, EPI configurations, scopes, placeholders
│   │   ├── prices.md             # Price configuration
│   │   ├── purchasing.md         # Purchase orders, deliveries and supplier returns
│   │   ├── products.md           # Product catalog management
│   │   ├── stock.md              # Stock and inventory
│   │   └── vat.md                # VAT classes, areas and rules; prices including VAT
│   └── integration-templates/    # Comprehensive integration guides
│       ├── crm-customer-sync.md  # CRM customer synchronization
│       ├── pim-product-sync.md   # PIM product catalog sync
│       ├── orders-integration.md # External order system integration
│       ├── bi-receipts-analytics.md  # BI analytics for receipts
│       └── retail-implementation.md  # End-to-end retail setup
├── features/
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

## How to Use This Repository

### For Learning the API

1. Start with [`getting-started/learning-path.md`](getting-started/learning-path.md)
2. Review [`reference/overview.md`](reference/overview.md) for basics and authentication
3. Read [`guide/agent-guide.md`](guide/agent-guide.md) for task recipes and troubleshooting
4. Study [`guide/examples.md`](guide/examples.md) for practical patterns
5. Check [`reference/common-gotchas.md`](reference/common-gotchas.md) for pitfalls

### For Quick Reference

| Need | Location |
|------|----------|
| Authentication | [`reference/overview.md`](reference/overview.md) |
| Query syntax | [`reference/operators.md`](reference/operators.md) |
| Task recipes | [`guide/agent-guide.md`](guide/agent-guide.md) |
| Troubleshooting | [`guide/agent-guide.md`](guide/agent-guide.md) |
| Type members | [`reference/type-members.md`](reference/type-members.md) |
| Trade records (order audit trail) | [`reference/trade-records.md`](reference/trade-records.md) |
| Users, credentials, roles | [`reference/users.md`](reference/users.md), [`reference/credentials.md`](reference/credentials.md), [`reference/user-roles.md`](reference/user-roles.md) |
| Provisioning access | [`guide/provisioning-users.md`](guide/provisioning-users.md) |
| Writes that are safe to send twice | [`guide/idempotent-writes.md`](guide/idempotent-writes.md) |
| Pulling changes | [`guide/pulling-changes.md`](guide/pulling-changes.md) |
| Checking what a tenant holds (`/v1/assert`) | [`reference/assert.md`](reference/assert.md), [`guide/configuration-as-files.md`](guide/configuration-as-files.md) |
| Many paths in one request (`/v1/write`, `/v1/read`) | [`reference/write-and-read.md`](reference/write-and-read.md), [`guide/many-paths-in-one-request.md`](guide/many-paths-in-one-request.md) |
| Which server, which build (`/v1/about`) | [`reference/about.md`](reference/about.md), [`guide/which-server.md`](guide/which-server.md) |
| OAuth2: clients, tokens, the code flow | [`reference/oauth2.md`](reference/oauth2.md), [`guide/oauth2.md`](guide/oauth2.md) |
| Moving an installation | [`guide/moving-an-installation.md`](guide/moving-an-installation.md) |
| Calling methods, finders and actions | [`reference/methods-and-actions.md`](reference/methods-and-actions.md) |
| Common pitfalls | [`reference/common-gotchas.md`](reference/common-gotchas.md) |
| Data transformation | [`reference/mapped-types.md`](reference/mapped-types.md) |
| Config panels, key-value stores, `/v1/context` | [`reference/working-with/configuration-store.md`](reference/working-with/configuration-store.md) |
| Curl examples | [`guide/examples.md`](guide/examples.md) |
| Advanced queries | [`guide/advanced-queries.md`](guide/advanced-queries.md) |

### For Creating Claude Skills

See [`guide/creating-skills.md`](guide/creating-skills.md) for instructions on creating Claude Code skills from this documentation.

---

## Common API Patterns

### External Identifiers

Resources use reverse-domain notation for external IDs:

```
GET /v1/products/com.example.sku=WIDGET-001
```

### Query Operators

**Path operators** chain left-to-right as written in the URL:

```
GET /v1/products~where(status=Active)~take(10)~with(prices)
```

**Query parameters** (the older form) are applied in a fixed order, whatever their order in the URL:
`format → where → orderBy → fields → skip → take → simpleJust`

For example, `?orderby=name&limit=10` sorts before it skips and takes, so the pages of a sorted collection have the same boundaries on every request.

Common operators:
- `~where(predicate)` - Filter collections (AND across predicates)
- `~either(predicate)` - Filter collections (OR across predicates)
- `~take(N)` / `~skip(N)` - Pagination
- `~with(member)` - Add members that a plain read leaves out
- `~just(members)` - Answer the named members only
- `~orderBy(member:desc)` - Sort results
- `~map(name)` - Apply mapped type transformation

See [`reference/operators.md`](reference/operators.md) for detailed sequencing rules.

<a id="field-expansion"></a>

### Members a Plain Read Leaves Out

A plain read answers the essential members of a resource. Use `~with()` or `~withAll` for the others:

```
GET /v1/agents/123~with(addresses,contactMethods)
GET /v1/products/ABC~withAll
```

---

## Writing and Editing Pages

Read [`STYLE.md`](STYLE.md) before you write or correct a page. It holds every rule of how a page is written: what belongs on one, example data, how a request and an answer are shown, the words to use, headings and structure, and the decisions that a later writer must keep.

- Follow it for new text, and for the text you change.
- When you correct a statement, correct every page that makes it (part 9 of the guide).
- Before a commit run `node tools/style-check/check.mjs all` and the tests named in part 11 of the guide.

---

## Content Guidelines

### What Belongs Here

- HTTP requests and the answers to them
- Query operator usage and syntax
- Resource patterns and the members a read answers
- External identifier conventions
- Authentication and pagination patterns
- Error handling examples
- Feature specifications (from external perspective)

### What Does NOT Belong Here

- Internal class names or TypeScript interfaces
- Framework implementation details (Pillow internals)
- Database schema or internal data models
- Internal file paths or code references
- Test coverage or development plans
- Internal review documents

---

## Agent Tasks

When working with this repository, agents should:

1. **Reference only** - Use this repo to understand API usage, not to modify platform code
2. **Stay external** - Never add internal implementation details
3. **Keep examples practical** - Focus on HTTP requests and their answers
4. **Update cross-references** - When moving files, update all relative links

---

## Maintenance Notes

### Adding New Documentation

1. Determine the appropriate folder:
   - `getting-started/` - Onboarding content
   - `guide/` - Practical guides and examples
   - `reference/` - API reference material
   - `features/` - Feature specifications
   - `tools/` - Runnable tools: `epi-check`, which partners use against their own integration, and `style-check`, the checks for the pages of this repository

2. Use external-facing language only, and write the page as [`STYLE.md`](STYLE.md) says
3. Update README.md if adding major new sections
4. Update this file if changing structure: the tree above names every page
5. Run the checks of [`STYLE.md`](STYLE.md), part 11, before a commit

**Never add internal content to this repository.** Internal documents (test plans, implementation details, review docs) belong elsewhere.
