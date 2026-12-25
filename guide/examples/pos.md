# Point of Sale (POS) Examples

Curl examples for POS terminals, carts, sessions, supervisor control, profiles, tile sets, functions, slips, receipts, devices, scales, device roles, scanners, printers, and payment terminals.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Reference Documentation](../../reference/)

---

## Table of Contents

1. [POS Terminals](#pos-terminals)
2. [POS Carts, Sessions and Supervisor Control](#pos-carts-sessions-and-supervisor-control)
3. [POS Profiles](#pos-profiles)
4. [POS Functions](#pos-functions)
5. [POS Tile Sets](#pos-tile-sets)
6. [POS Slips](#pos-slips)
7. [Receipts](#receipts)
8. [Z Reports — Time-Relative Queries](#z-reports--time-relative-queries)
9. [Devices](#devices)
10. [Printers](#printers)
11. [Payment Terminals](#payment-terminals)

---

## POS Terminals

```bash
# List all POS terminals
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals"

# Get POS terminal by name
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201"

# Get terminal with its printers
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201~with(receiptPrinter,documentPrinter)"

# Create a POS terminal
# Required: identifiers.posTerminalName, associatedNode
# Optional: profile, status, assignedDevice, receiptPrinter, etc.
# Optional: posPrefix, the register id - three upper-case letters, set once on create, random when omitted
# Note: POS terminals do NOT have a `name` field; use identifiers.posTerminalName
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"posTerminalName": "Kassa 2"},
    "posPrefix": "KAS",
    "status": "Active",
    "profile": {"identifiers": {"posProfileId": "default"}},
    "associatedNode": {"identifiers": {"com.heads.id": "store1"}}
  }'

# Update POS terminal
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%202" \
  -H "Content-Type: application/json" \
  -d '{"status": "Inactive"}'

# The plain-paper (A4/Letter) printer and its template, beside receiptPrinter / receiptTemplate,
# and the customer display's screen and scale
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%202" \
  -H "Content-Type: application/json" \
  -d '{
    "documentPrinter": {"identifiers": {"com.example.printerId": "OFFICE-A4"}},
    "documentTemplate": {"identifiers": {"templateId": "<the templateId of one of your templates>"}},
    "secondaryScreenIndex": 2,
    "customerDisplayScale": 120
  }'

# None of the printer, template, display or sequence members is in the default body
# (a plain GET is identifiers, status, posPrefix, profile, assignedDevice and associatedNode;
# assignedDevice is absent on a terminal no device is bound to) - name them
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%202~just(receiptPrinter,receiptTemplate,documentPrinter,documentTemplate,secondaryScreenIndex,customerDisplayScale,receiptSequence,receiptCopySequence)"
```

A `templateId` that no template has is not refused: the `PATCH` answers `200` and creates a template with that id and nothing else, which the terminal then points at. List the templates first with `GET /v1/templates~just(identifiers,name)`.

| Member | Type | Meaning |
|---|---|---|
| `documentPrinter` | printer | The plain-paper (A4/Letter) printer. Empty means everything prints on `receiptPrinter`. |
| `documentTemplate` | template | The template for receipts printed on the `documentPrinter`. Empty means `receiptTemplate`. |
| `secondaryScreenIndex` | number | The screen index of the customer display (secondary screen). Empty means 1. |
| `customerDisplayScale` | number | Scale factor of the customer display in percent (0–200), sizing its text, logo and other elements. Empty means 100. |
| `receiptCopySequence` | serial, read-only | The sequence number for receipt copies printed by the POS terminal; copies carry a sequence of their own. `null` on a new terminal until the till prints its first copy; from then on its own serial, with the prefix `COPY_` in front of the receipt prefix. |

A `pos:read` key reads every one of these, printers and templates included, exactly as a `pos:write` key does. A terminal's `receiptSequence` and `receiptCopySequence` are serials, whose root lies outside the `pos:*` scopes: a key holding only `pos:read` or `pos:write` reads both as `null`, which is indistinguishable from a terminal that has none — the admin key, or a key that also holds the scope serving serials, sees them.

A terminal also has an `actions` member with one action, `makeXReport`: `PATCH /v1/pos-terminals/{id}` with `{"actions": {"makeXReport": true}}` makes an X report of the terminal from the start of its report day until the moment of the request, recorded as made by the terminal's assigned device and the caller. It needs `pos:write`, and the report reads at `/v1/x-reports`. See [POS Audit → An X Report on Request](../../reference/pos-audit.md#an-x-report-on-request).

### The Register Id, `posPrefix`

`posPrefix` is the register's id: three upper-case letters no other terminal holds, which prefix its receipt numbers and name it in audit files (the SAF-T `registerID`). It is in the default read and on the `pos:read` twin. Set once, on create, and issued at random when omitted; a later change answers `409`. A terminal restored with its old prefix after a reset continues the old register's receipt series.

| Request | Answer |
|---|---|
| `POST /v1/pos-terminals` with `{…, "posPrefix": "KAS"}` | `201` for a single object as the body, `200` for a list (`[{…}]`); the receipt series exists from creation, so `/v1/serials/<key>` can set the next receipt number at once |
| a malformed value (`"ka1"`) | `400 posPrefix is three upper-case letters (A-Z).` |
| a prefix another terminal holds | `409 The posPrefix 'KAS' belongs to another POS terminal.` |
| `PATCH` with another value | `409 posPrefix is set when the terminal is created and never changes: it is the register's id in receipts and audit files.` |

---

## POS Carts, Sessions and Supervisor Control

Everything hangs off the terminal. The API adds, changes and removes lines and parks, resumes and discards carts; it never starts or completes a sale. Full contract: [Working with POS Carts](../../reference/working-with/pos-carts.md).

```bash
# What the till is doing: mode, status, locks, age control, its cart and parked carts
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/session"

# The active cart (null when there is none); with its lines, validation and draft order
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart?fields=all"

# Add a line - opens the cart when there is none. The answer is the line the units landed on:
# the same product merges into the last line unless that line has a manual price, discount or note.
# The key needs products:read beside pos.carts:write.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart/items" \
  -H "Content-Type: application/json" \
  -d '{"@type": "POS trade item", "product": {"identifiers": {"com.example.sku": "WIDGET-001"}}, "quantity": 2}'

# A line at a manual price (409 if these units would merge into the last line - give that line a note first)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart/items" \
  -H "Content-Type: application/json" \
  -d '{"@type": "POS trade item", "product": {"identifiers": {"com.example.sku": "WIDGET-001"}}, "quantity": 1, "unitAmountInclVat": "149.00"}'

# Change a line: quantity, manual price (null clears), manual discount (null clears), note
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart/items/<line key>" \
  -H "Content-Type: application/json" -d '{"quantity": 4}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart/items/<line key>" \
  -H "Content-Type: application/json" -d '{"unitAmountInclVat": "80.00"}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart/items/<line key>" \
  -H "Content-Type: application/json" \
  -d '{"manualDiscount": {"@type": "percentage manual discount", "percentage": "10", "reason": {"identifiers": {"com.example.reasonId": "STAFF"}}, "notes": "staff"}}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart/items/<line key>" \
  -H "Content-Type: application/json" -d '{"manualNotes": "gift wrap"}'

# Remove a line (removing the last one closes the cart)
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart/items/<line key>"

# The customer (null detaches) and the receipt note (null clears)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart" \
  -H "Content-Type: application/json" -d '{"customer": {"identifiers": {"com.example.customerId": "CUST-001"}}}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/cart" \
  -H "Content-Type: application/json" -d '{"manualNotes": "Called ahead, picks up at 17:00"}'

# Park (This terminal | This store | Everywhere; true keeps the cart's visibility), list, resume elsewhere, discard
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/session/actions" \
  -H "Content-Type: application/json" -d '{"parkCart": "This store"}'
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%201/parkedCarts"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%202/resumableCarts"
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%202/session/actions" \
  -H "Content-Type: application/json" -d '{"resumeCart": {"identifiers": {"key": "<cart key>"}}}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Kassa%202/session/actions" \
  -H "Content-Type: application/json" -d '{"discardCart": true}'

# Supervisor control of a self-checkout lane (pos.supervisor:write)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=SCO-01/supervisor"
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=SCO-01/supervisor/actions" \
  -H "Content-Type: application/json" -d '{"lock": "spot-check"}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=SCO-01/supervisor/actions" \
  -H "Content-Type: application/json" -d '{"unlock": true}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=SCO-01/supervisor/actions" \
  -H "Content-Type: application/json" -d '{"confirmAgeRestriction": true}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=SCO-01/supervisor/actions" \
  -H "Content-Type: application/json" -d '{"resetSession": true}'
```

> **Note:** The `actions` answers are empty (`{"@type": "POS session actions"}`); read the session or the cart to see what happened. A key that lacks the scope gets `200 null`, not a `403`.

---

## POS Profiles

```bash
# List all POS profiles
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles"

# Get POS profile by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=default"

# Get profile with its tile sets (the buttons the terminal shows)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=default~with(tileSets)"

# Create a POS profile
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"posProfileId": "quick-service"},
    "name": "Quick Service Profile",
    "defaultCurrency": {"identifiers": {"currencyCode": "SEK"}}
  }'

# Update POS profile
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service" \
  -H "Content-Type: application/json" \
  -d '{"name": "Fast Food Profile"}'

# Everything beyond name is outside the default body (a plain GET is identifiers and name):
# name the settings you want, or ~withAll
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service~just(showProductFamiliesAs,productFamilyInteraction,cartItemCountVisibility,separateOrderCheckout)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service~withAll"

# How a product family opens, whether the cart counts its articles, and orders checked out on their own
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service" \
  -H "Content-Type: application/json" \
  -d '{"showProductFamiliesAs": "Show as category", "productFamilyInteraction": "Matrix", "cartItemCountVisibility": "Visible", "separateOrderCheckout": true}'

# Per-language titles of the five search categories on the till (a locale left empty shows the shipped text)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service" \
  -H "Content-Type: application/json" \
  -d '{"productSearchTitle": {"en-US": "Articles", "sv-SE": "Artiklar"}, "receiptSearchTitle": {"en-US": "Receipts", "sv-SE": "Kvitton"}}'

# The self-checkout's "before you go" step: the products it offers (empty disables the step),
# its heading and sub-heading, the per-product ceiling and when it is shown
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service" \
  -H "Content-Type: application/json" \
  -d '{
    "scoUpsellProducts": [{"identifiers": {"com.example.sku": "BAG-L"}}],
    "scoUpsellTitle": {"en-US": "Before you go"},
    "scoUpsellSubtitle": {"en-US": "Would you like to add a bag?"},
    "scoUpsellMaxQuantity": 5,
    "scoUpsellPlacement": "After start"
  }'

# scoUpsellProducts is a collection of product references: list it, replace it, remove one product
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service/scoUpsellProducts"
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service/scoUpsellProducts" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.sku": "BAG-L"}}, {"identifiers": {"com.example.sku": "BAG-S"}}]'
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service/scoUpsellProducts/com.example.sku=BAG-S"
```

### The Profile's Settings

A profile holds well over a hundred settings; the ones below are the ones a back-office editor shows under the profile's main topic, product families, cart, search and self-checkout. None of them is essential, so a plain `GET` shows none of them: ask with `~with(...)`, `~just(...)` or `~withAll`. A `string` member whose description names its values accepts those values and nothing else: any other value is a `400` naming the vocabulary — see [A Refused Value Names the Values It Would Have Accepted](#a-refused-value-names-the-values-it-would-have-accepted).

| Member | Type | Meaning |
|---|---|---|
| `showProductFamiliesAs` | string | How to show product families in the POS: `Show as category` (opens as a sub-tile) or `Show all items` (renders items inline). |
| `productFamilyInteraction` | string | How a product family opens on the till when `showProductFamiliesAs` is `Show as category`: `Cards` (a flat list of variant cards), `Stepwise` (one variant dimension at a time; the default when unset) or `Matrix` (every dimension at once, confirm to add). |
| `cartItemCountVisibility` | string | Whether the cart shows a line with the total number of articles: `Visible` or `Hidden` (default). |
| `separateOrderCheckout` | boolean | Whether a customer order is checked out on its own in the POS: a cart that puts lines on an order (Add to order) cannot sell or return other lines in the same checkout, so the order and the sale never share a receipt. Pay is refused until the cashier puts the remaining lines on the order or removes them. Default `false`. |
| `productSearchTitle`, `customerSearchTitle`, `customerOrderSearchTitle`, `pickingOrderSearchTitle`, `receiptSearchTitle` | localized text | Title of the product / customer / customer-order / put-aside (picking order) / receipt search category on the till; a locale left empty shows the shipped text. |
| `scoStartScreen` | string | How a self-checkout lane opens: `Button` (the default), `Scan` (on the first item scanned), `Payment method` (the customer first presses card or one of `scoStartPaymentMethods`) or `Tap card` (the payment terminal waits for a card on the idle screen; the other methods are buttons). With either payment-first screen nothing goes in the cart until a method is chosen. |
| `scoReceiptMode` | string | How the self-checkout hands over the receipt once a sale completes: `Print` (the paper receipt prints, the default) or `QR first` (the lane shows a QR code for the digital receipt and lets the customer print it or take none). |
| `receiptOptions` | string[] | The receipt options the cashier may choose between when the receipt options modal is shown: any of `Paper`, `Email`, `SMS` and `No receipt`. Empty offers all of them. An option that cannot be used for the sale at hand, such as email or SMS on a return, is left out regardless. |
| `scoUpsellProducts` | product references | Products offered on the self-checkout's "before you go" step (typically carrier bags). Empty disables the step. A sub-collection: `GET` and `PUT` on `.../scoUpsellProducts`, `DELETE .../scoUpsellProducts/{product key}`. |
| `scoUpsellTitle`, `scoUpsellSubtitle` | localized text | Heading and sub-heading of the "before you go" step; the shipped text when empty. |
| `scoUpsellMaxQuantity` | number | Per-product ceiling of the step's quantity steppers. Empty means 10. |
| `scoUpsellPlacement` | string | When the step is offered: `After payment` (the first Pay press, the default when unset) or `After start` (right after Start; a customer who begins by scanning is offered once, at payment). Offered at most once per session. |

**`separateOrderCheckout` and the documents a checkout produces.** With the flag on, a basket that puts lines on an order is an order and nothing else: the till never writes a sale receipt and an order out of one checkout, so a receipt feed and an order feed never have to split a mixed basket between them. The receipts that *do* come out of one checkout share a `checkoutId` and list each other as `checkoutSiblings` — see [Receipts of One Checkout](../../reference/receipts.md#receipts-of-one-checkout-checkoutid-and-checkoutsiblings). The order itself is an ordinary trade order; see [Orders Placed at the Till](../../reference/working-with/orders.md#orders-placed-at-the-till-collect-in-store-and-ship-to-customer).

**A `pos:read` key reads every profile setting a `pos:write` key reads** — `~withAll` under either names the same members. The exception is a relation whose root lies outside the `pos:*` scopes: `defaultCurrency`, `rootCategory` and `scoUpsellProducts` are served from the currency, category and product collections, so a key holding only `pos:read` reads them empty; give it the matching read scope (`products:read` for `scoUpsellProducts`) beside `pos:read`.

**A member that reads `null` under `~just()` has not necessarily been stored.** `~just(member)` answers `{"@type": "POS profile", "member": null}` for a member the type does not declare, exactly as it does for one that is declared and unset, and a write naming an undeclared member is a `200` that stores nothing. Two profile settings a back-office editor shows are deliberately not on the API: `benchTiles`, the tile editor's pool of unassigned tiles (a bench tile is never rendered), and a device permission as a tile's `requiredPermission` (the API takes user permissions only). The check that tells the two `null`s apart is `~withAll`: a declared member is a key in that body, an undeclared one is not. See [gotcha 46](../../reference/common-gotchas.md#46-deprecated-does-not-tell-you-whether-a-member-still-works).

> **`functions` is inert — use `tileSets`.** The `functions` member is retained on `POS profile` for backwards compatibility only. It **always reads as an empty array**, whatever the profile is configured with, and a write to it is accepted and discarded: `POST`ing a profile with `functions`, or `PUT`ting the collection directly, returns `200` and stores nothing. There is no configuration under which it returns anything. What decides the buttons a terminal shows is [`tileSets`](#pos-tile-sets). (`DELETE .../functions` is the one request that says so, reporting `deletedCount: 0`.) See [gotcha 46](../../reference/common-gotchas.md#46-deprecated-does-not-tell-you-whether-a-member-still-works).

### The Create-Customer Form

Seven settings configure the form a cashier fills in to create a customer at the till: a membership consent checkbox, a lookup in the Swedish population register (SPAR), and a member lookup when a customer search finds nobody. None is in a plain `GET`.

| Member | Type | Meaning |
|---|---|---|
| `membershipConsentVisibility` | string | Whether the form offers the membership consent checkbox: `Visible` or `Hidden` (default). Saving `Visible` without a `membershipTermsText` is a `400`. |
| `membershipConsentMandatory` | boolean | When `true`, the form does not create or update a customer until the checkbox is ticked. Needs `membershipConsentVisibility` `Visible`; saving it `true` while `Hidden` is a `400`. |
| `membershipTermsText` | localized text | The checkbox's label, e.g. "I accept the terms of the customer club". |
| `membershipTermsLinkUrl` | string | Absolute `https` URL of the membership terms or information page, linked beside the checkbox. Left empty, no link is shown; any other scheme is a `400`. |
| `membershipTermsLinkTitle` | localized text | The link's text. Left empty, the link shows the URL's host. |
| `sparLookupVisibility` | string | Whether the form offers the SPAR lookup that fills the name and address from the Swedish population register: `Visible` or `Hidden` (default). Needs the SPAR configuration at `/v1/config/spar` to work. |
| `memberLookupOnSearchMiss` | boolean | Whether a customer search on the till that finds nobody asks the loyalty provider for the member and, when there is none, offers to create the customer with the searched value. |

On a new profile the two visibility members read `null` (which means `Hidden`), the two booleans `false`, the two texts `{"@type": "localized text"}` and the link `null`.

**The consent settings are checked together, once the whole request is read.** The order of the members in the body does not matter: a body that sets all of them at once passes, and a body that leaves them inconsistent with what is stored is refused and stores nothing.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service" \
  -H "Content-Type: application/json" \
  -d '{"membershipConsentMandatory": true}'
```

`400`:

```json
{"@type": "bad request",
 "error": "The request was invalid and could not be processed.",
 "details": "membershipConsentMandatory needs membershipConsentVisibility 'Visible'."}
```

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service~just(membershipConsentVisibility,membershipConsentMandatory,membershipTermsText,membershipTermsLinkUrl,membershipTermsLinkTitle)" \
  -H "Content-Type: application/json" \
  -d '{
    "membershipConsentMandatory": true,
    "membershipConsentVisibility": "Visible",
    "membershipTermsText": {"en-US": "I accept the terms of the customer club", "sv-SE": "Jag godkänner villkoren"},
    "membershipTermsLinkUrl": "https://example.com/terms",
    "membershipTermsLinkTitle": {"en-US": "Terms"}
  }'
```

`200`:

```json
{"@type": "POS profile",
 "membershipConsentVisibility": "Visible",
 "membershipConsentMandatory": true,
 "membershipTermsText": {"@type": "localized text", "en-US": "I accept the terms of the customer club", "sv-SE": "Jag godkänner villkoren"},
 "membershipTermsLinkUrl": "https://example.com/terms",
 "membershipTermsLinkTitle": {"@type": "localized text", "en-US": "Terms"}}
```

| Request | Answer |
|---|---|
| `membershipConsentMandatory: true` while the checkbox is hidden | `400` `membershipConsentMandatory needs membershipConsentVisibility 'Visible'.` |
| `membershipConsentVisibility: "Visible"` with no `membershipTermsText` stored or sent | `400` `membershipConsentVisibility 'Visible' needs a membershipTermsText.` |
| `membershipTermsText: null` while the checkbox is visible | the same `400`. `null` clears the texts, so it is accepted only while the checkbox is hidden |
| `membershipTermsText: {}` | `200`; the stored texts are kept |
| `membershipTermsLinkUrl: "http://example.com/terms"`, or any value that is not an absolute `https` URL | `400` `membershipTermsLinkUrl must be an absolute https URL.` |
| a visibility outside its values | `400` `Invalid value 'Bogus' for enum 'Visibility'. Expected 'Hidden' or 'Visible'.` |

### Receipts, Alert Keys, Self-Checkout and the Deals Panel

Eleven more settings, none of them in a plain `GET`.

| Member | Type | Meaning |
|---|---|---|
| `emailReceiptToCustomer` | boolean | Whether a sale's receipts are emailed, without asking, to the customer's email address when the customer has one. Without one, the receipt is delivered as the other settings say. |
| `printStoreCopyOnNoReceipt` | boolean | Whether a receipt with returns still prints the store's copy, the part the customer signs, when the cashier chooses "No receipt". The customer's receipt goes to the digital trash as usual. The terminal's receipt template must be able to print that copy alone, as the default receipt templates are. |
| `confirmAlertHotkey` | string | The key that confirms the alert on screen at a manned till, in the format of a tile's hotkey (e.g. `F8`). A modal alert goes before one in the cart's corner. Empty: no key. |
| `dismissAlertHotkey` | string | The key that dismisses the alert on screen at a manned till, in the format of a tile's hotkey (e.g. `F9`). A modal alert goes before one in the cart's corner. Empty: no key. |
| `backHotkey` | string | The key that steps back at a manned till (search to its start state, then out of the tile category), in the format of a tile's hotkey (e.g. `F7`). Empty: Esc. |
| `lightTowerCyclesWhilePaying` | boolean | When `true`, a self-checkout's light tower cycles red, yellow and green while the customer pays. |
| `logoutAfterUnlock` | boolean | When `true`, staff who unlock a self-checkout on its own screen after anything but an age check (a cancelled purchase, a spot check, a printer error) are logged out. Does not affect the remote supervisor monitoring view. |
| `scoMemberButtonVisibility` | string | When the self-checkout shows the member button carrying the loyalty invitation or greeting: `Visible` (default), `Hidden`, `Until identified` (only before a member identifies) or `When identified` (only once a member has). A value never set reads `null` and is treated as `Visible`. |
| `scoThankYouVisibility` | string | Whether the self-checkout covers the lane with a thank-you while a paid sale's last tasks run, e.g. while the receipt prints: `Hidden` (default) or `Visible`. Hidden, the receipt step or the payment screen stays up for that time. A value never set reads `null` and is treated as `Hidden`. |
| `dealsRequireCustomer` | boolean | Whether the deals panel shows only once a customer is identified on the cart, such as a loyalty member at a self-checkout: `false` (default) or `true`. |
| `dealsShowProducts` | boolean | Whether a deal in the deals panel opens the products that complete it: `true` (default) or `false`. With `false`, a deal shows its name and price only. |

On a new profile the booleans read `false`, except `dealsShowProducts`, which reads `true`; the three hotkeys and the two visibilities read `null`. A hotkey is a text: it is stored as sent, so write it in the format of a tile's `hotkey`.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service~just(confirmAlertHotkey,dismissAlertHotkey,backHotkey)" \
  -H "Content-Type: application/json" \
  -d '{"confirmAlertHotkey": "F8", "dismissAlertHotkey": "F9", "backHotkey": "F7"}'
# → 200 {"@type": "POS profile", "confirmAlertHotkey": "F8", "dismissAlertHotkey": "F9", "backHotkey": "F7"}

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service~just(scoMemberButtonVisibility,scoThankYouVisibility,dealsShowProducts,dealsRequireCustomer)" \
  -H "Content-Type: application/json" \
  -d '{"scoMemberButtonVisibility": "Until identified", "scoThankYouVisibility": "Visible", "dealsShowProducts": false, "dealsRequireCustomer": true}'
# → 200 {"@type": "POS profile", "scoMemberButtonVisibility": "Until identified", "scoThankYouVisibility": "Visible", "dealsShowProducts": false, "dealsRequireCustomer": true}
```

A `scoMemberButtonVisibility` outside its values is `400` `Invalid value 'Bogus' for enum 'MemberButtonVisibility'. Expected 'Hidden', 'Until identified', 'Visible' or 'When identified'.`

`scanLoginInputMask`, the pattern that opts a self-checkout profile into scan-login with a QR card, is checked before any barcode lookup and a match never falls through, so a mask that fits product codes takes those scans too.

### The Dining Option

`diningOption` on a profile is the dining option a new cart starts with: `EatIn` or `TakeAway`, or `Ask` for a self-checkout customer to choose on the start screen. Unset leaves carts without one. Like the other settings it is outside a plain `GET`.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=quick-service~just(diningOption)" \
  -H "Content-Type: application/json" \
  -d '{"diningOption": "TakeAway"}'
# → 200 {"@type": "POS profile", "diningOption": "TakeAway"}
```

Any other value is `400` `Invalid value 'Bogus' for 'diningOption'. Expected 'Ask', 'EatIn' or 'TakeAway'.`

A cart opened on a terminal with this profile reads `diningOption: "TakeAway"`; on a self-checkout profile with `Ask` it reads `null` until the customer has chosen. The cart's own member, and how to change it for one sale, is in [Working with POS Carts → The Cart's Dining Option](../../reference/working-with/pos-carts.md#the-carts-dining-option). A [dining option function](#what-each-subtype-carries) puts the choice on a button.

---

## POS Functions

```bash
# List all POS functions
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-functions"

# Get POS function by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-functions/posFunctionId=open-drawer"

# Create a POS function
# Note: POS functions have NO `description` field
# Available fields: identifiers, name, requiredPermissions
#   - a function carries behaviour; its presentation lives on the tile that invokes it
#
# Subtype-specific fields (require @type):
#   - "pay function" → paymentMethod, promptForAmount
#   - "manual discount function" → phase, reason
#   - "preset discount function" → phase, reason, discountValue, discountType, applyToAll
#   - "add product function" → product
#   - "park function" / "get parked function" → cartVisibility
#   - "manual return function" → returnReason, receiptNoteMode, predefinedReceiptNote
#   - "order function" → fulfillmentMode, paymentMode, defaultLabels, pickableLabels, allowAllApplicableLabels,
#       shipToCustomerStores, collectInStoreStores, shipToCustomerCurrentStore, collectInStoreCurrentStore
#   - the others → see "What each subtype carries" below
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-functions" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"posFunctionId": "void-sale"},
    "name": "Void Sale"
  }'

# Create a pay function with payment method
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-functions" \
  -H "Content-Type: application/json" \
  -d '{
    "@type": "pay function",
    "identifiers": {"posFunctionId": "pay-card"},
    "name": "Card Payment",
    "paymentMethod": {"identifiers": {"methodId": "com.heads.card"}}
  }'
```

<a id="a-function-carries-behaviour-not-presentation"></a>

### A Function Carries Behavior, Not Presentation

A plain `POS function` read back carries three members and no more — `identifiers`, `name` and `requiredPermissions` — and `~withAll` adds nothing to that. A subtype adds the settings of its behavior, listed in [What Each Subtype Carries](#what-each-subtype-carries), and nothing about how the button looks:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-functions/posFunctionId=void-sale~withAll"
```

```json
{"@type": "POS function",
 "identifiers": {"@type": "POS function identifiers", "key": "e890a9af…", "posFunctionId": "void-sale"},
 "name": "Void Sale",
 "requiredPermissions": []}
```

**How the button looks is decided by the tile that invokes it, not by the function.** A function is the behavior; a [function tile](#pos-tile-sets) is where it appears on the grid and what it looks like there. So every presentation member is a member of the tile:

| On the tile | What it does |
|---|---|
| `icon` | The icon shown on the button |
| `color` | The button color |
| `hotkey` | The keyboard shortcut that triggers it |
| `order` | Position when the tile set auto-flows |
| `visibility` | `Visible` or `Hidden` |

Note `icon`, not `iconKey` — the tile has its own names. So the function above is given its appearance by the tile that references it:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"posProfileId": "till"},
    "name": "Till",
    "tileSets": [{
      "@type": "POS tile set",
      "identifiers": {"tileId": "actions"},
      "name": "Actions",
      "columns": 4,
      "tiles": [{
        "@type": "function tile",
        "identifiers": {"tileId": "tile-void-sale"},
        "name": "Void Sale",
        "icon": "cancel",
        "color": "red",
        "hotkey": "F9",
        "order": 100,
        "visibility": "Visible",
        "function": {"identifiers": {"posFunctionId": "void-sale"}}
      }]
    }]
  }'
```

All five come back on the tile, and the nested `function` is resolved alongside them, so one read gives you both halves of the button.

**A presentation member sent to the function is dropped in silence.** `iconKey`, `hotkey`, `order`, `color`, `visibility` and `visibleInPos` are not members of `POS function`, so a `POST` or `PATCH` naming them is a `200` that stores nothing — the ordinary [unrecognized-member](../../reference/common-gotchas.md#46-deprecated-does-not-tell-you-whether-a-member-still-works) behavior. Addressing one directly says so:

```bash
GET /v1/pos-functions/posFunctionId=void-sale/iconKey    # 404
PUT /v1/pos-functions/posFunctionId=void-sale/order  7   # 404
GET /v1/pos-functions/posFunctionId=void-sale/name       # 200  "Void Sale"
```

> **A `404` on a leaf means "no such member"; a `200 null` does not.** The four members a subtype narrows are declared on every function: `cartVisibility` (park and get parked), `reason` (manual discount and preset discount), `returnReason` and `paymentMethod` are carried by their own subtypes only. On a function that is not one of those subtypes they answer `200 null` rather than `404`. Reading `null` there tells you this function does not carry the member; reading `404` tells you nothing does. (`DELETE` distinguishes neither — it never answers `404`, so it is not a probe; see [What a `DELETE` reports](../../reference/overview.md#what-a-delete-reports).)

### The Order Function: Collect in Store and Ship to Customer

The "Add to order" tile invokes a function of subtype `order function`. It is what lets a cashier turn cart lines into a customer order — collected in a store or shipped to the customer, paid now or later — and its members decide which stores the cashier may order from and which labels the order gets. What the resulting order looks like through the API is in [Working with Orders → Orders Placed at the Till](../../reference/working-with/orders.md#orders-placed-at-the-till-collect-in-store-and-ship-to-customer).

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-functions/posFunctionId=order-default?fields=all"
```

```json
{ "@type": "order function",
  "identifiers": { "@type": "POS function identifiers", "key": "26f71cddd749734de579a3ff7809f0e1", "posFunctionId": "order-default" },
  "requiredPermissions": [],
  "defaultLabels": [], "pickableLabels": [], "allowAllApplicableLabels": false,
  "shipToCustomerStores": [], "collectInStoreStores": [],
  "shipToCustomerCurrentStore": false, "collectInStoreCurrentStore": false }
```

| Member | What it does |
|---|---|
| `shipToCustomerStores`, `collectInStoreStores` | The stores the cashier may order from under that delivery mode. Empty = every store in the till's company, with the till's own store preselected. One store listed = preselected outright |
| `shipToCustomerCurrentStore`, `collectInStoreCurrentStore` | `true` admits the till's own store beside the listed ones; with nothing listed it is then the only choice. This is how a chain confines pickups to the ordering store while shipping from a central warehouse |
| `defaultLabels` | Applied to every order the tile creates — where an e-commerce integration that syncs only labeled orders gets its label |
| `pickableLabels` | Offered to the cashier to pick from |
| `allowAllApplicableLabels` | Offers every label applicable to trade orders instead of only `pickableLabels` |
| `fulfillmentMode` | Locks the tile to one delivery mode: `ShipToCustomer` or `CollectInStore`. Unset lets the cashier choose |
| `paymentMode` | Locks the tile to one payment mode: `PayNow` or `PayLater`. Unset lets the cashier choose |

`fulfillmentMode` and `paymentMode` are left out of the body while unset, as in the read above, and read `null` when named with `~just(...)`. A value outside the two is a `400` `failed coercion`.

```bash
# Add stores - a plain array ADDS to the list, it does not replace it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-functions/posFunctionId=order-default" \
  -H "Content-Type: application/json" \
  -d '{
    "collectInStoreStores": [{"identifiers": {"com.heads.id": "store-gothenburg"}}],
    "shipToCustomerStores": [{"identifiers": {"com.heads.id": "store-gothenburg"}}],
    "collectInStoreCurrentStore": true
  }'

# Remove a store - an empty array is a no-op (200, list unchanged); use remove
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-functions/posFunctionId=order-default" \
  -H "Content-Type: application/json" \
  -d '{"collectInStoreStores": {"remove": [{"identifiers": {"com.heads.id": "store-gothenburg"}}]}}'
```

Send these writes without a projection, with the list projected whole (`~just(collectInStoreStores)`) or with another member projected (`~just(name)`). Under an address that projects into the list (`~just(collectInStoreStores~just(name))`, `~with(collectInStoreStores~just(name))`), `add` and `remove` answer `200` and store nothing, and the plain array answers `400` `Found no matching 'store' using this index. Check identifiers.` for a store that exists ([Operators → Projections on a write](../../reference/operators.md#projections-on-a-write)).

With `collectInStoreStores` = one other store and `collectInStoreCurrentStore: true`, the store picker on a till offers exactly that store and the till's own, the till's own preselected.

### What Each Subtype Carries

The settings a back-office editor shows on a function are members of its subtype. Apart from the four references named above (`cartVisibility`, `reason`, `returnReason`, `paymentMethod`), each is served on its subtype only: on a function of another type, a write naming it is a `200` that stores nothing, and its address (`/v1/pos-functions/{id}/url`) is a `404`.

| `@type` | Members | Values |
|---|---|---|
| `pay function` | `paymentMethod`, `promptForAmount` | `promptForAmount` is a boolean, `false` until set |
| `manual return function` | `returnReason`, `receiptNoteMode`, `predefinedReceiptNote` | `receiptNoteMode` is `None`, `Optional`, `Mandatory` or `Fixed`; `predefinedReceiptNote` is the note attached when the mode is `Fixed` |
| `dining option function` | `option` | `EatIn` or `TakeAway` |
| `order function` | `fulfillmentMode`, `paymentMode`, the labels and the stores | See [The order function](#the-order-function-collect-in-store-and-ship-to-customer) |
| `enhanced order function` | `fulfillmentMode`, `paymentMode`, `defaultLabels`, `pickableLabels`, `allowAllApplicableLabels`, `allowCustomerCreation` | As on the order function |
| `create customer function` | `defaultLabels`, `pickableLabels`, `allowAllApplicableLabels` | `defaultLabels` are applied to every customer the function creates; `pickableLabels` are offered to the cashier beside them; `allowAllApplicableLabels` offers every label applicable to a customer relationship instead. A function created without them reads `[]`, `[]` and `false` |
| `open external link function` | `url` | An absolute `http` or `https` address |
| `launch local app function` | `macosPath`, `windowsPath`, `webFallback` | The program's path on each system; `webFallback` is an absolute `http` or `https` address, opened when no program is configured |
| `send sms function` | `message`, `link` | The text, with `%link%` replaced by `link` |
| `markdown function` | `markdownContent` | Markdown text |
| `preset receipt note function` | `note` | The receipt's note |
| `preset row notes function` | `note` | The selected row's note |
| `browse label products function` | `label` | A label reference |
| `xref display function` | `xrefType` | `Compatibles`, `Alternatives`, `Upsales`, `Accessories` or `All`; unset lists all |
| `preset discount function` | `discountValue`, `discountType`, `applyToAll`, `reason`, `phase` | See [The Preset Discount Function](#the-preset-discount-function) |

The table holds the subtypes a deployment with the POS application installs; which of them yours has is read as [The Subtype Vocabulary Is per Deployment](#the-subtype-vocabulary-is-per-deployment) describes.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-functions" \
  -H "Content-Type: application/json" \
  -d '[
    {"@type": "manual return function", "identifiers": {"posFunctionId": "return-no-receipt"}, "name": "Return",
     "receiptNoteMode": "Fixed", "predefinedReceiptNote": "Returned without receipt"},
    {"@type": "open external link function", "identifiers": {"posFunctionId": "open-help"}, "name": "Help",
     "url": "https://example.com/help"},
    {"@type": "send sms function", "identifiers": {"posFunctionId": "sms-ready"}, "name": "Order ready",
     "message": "Your order is ready: %link%", "link": "https://example.com/orders"}
  ]'
```

`200`, each function with the members of its type that the body sent:

```json
[{"@type": "manual return function",
  "identifiers": {"@type": "POS function identifiers", "key": "bf29…", "posFunctionId": "return-no-receipt"},
  "name": "Return", "requiredPermissions": [],
  "receiptNoteMode": "Fixed", "predefinedReceiptNote": "Returned without receipt"},
 {"@type": "open external link function",
  "identifiers": {"@type": "POS function identifiers", "key": "2836…", "posFunctionId": "open-help"},
  "name": "Help", "requiredPermissions": [],
  "url": "https://example.com/help"},
 {"@type": "send sms function",
  "identifiers": {"@type": "POS function identifiers", "key": "6e69…", "posFunctionId": "sms-ready"},
  "name": "Order ready", "requiredPermissions": [],
  "message": "Your order is ready: %link%", "link": "https://example.com/orders"}]
```

| Request | Answer |
|---|---|
| `url` or `webFallback` that is not an absolute `http` or `https` URL (`"example.com"`, `"ftp://example.com/x"`) | `400` `The URL must be an absolute http or https URL.` |
| `url: ""`, a text of only spaces, or `null` | `200`; the member is cleared |
| `macosPath` or `windowsPath`, sent by any caller but a user who holds the Heads permission | `409` `Only a user with the Heads permission can change the path of a local app function.` Nothing is stored. A key gets this refusal too |
| `option: "Ask"`, or any value but the two | `400` `Invalid value 'Ask' for enum 'DiningOption'. Expected 'EatIn' or 'TakeAway'.` |
| `receiptNoteMode`, `fulfillmentMode`, `paymentMode` or `xrefType` outside its values | `400` `failed coercion`: the values are fixed in the schema, so the refusal lists them under `failedCoercions` and not in a message — see [A Refused Value Names the Values It Would Have Accepted](#a-refused-value-names-the-values-it-would-have-accepted) |
| a `PATCH` or `PUT` whose `@type` names another type than the function has | `400` `Invalid type annotation 'manual return function'. Type is not assignable to 'pay function'` |

**A `pos:read` key reads every one of these settings, as a `pos:write` key does.** The exception is a reference into a collection outside the `pos:*` scopes: `reason`, `phase`, `returnReason`, `paymentMethod`, `product`, the labels and the stores read only when the key also reaches the collection they live in (`discounts.manual:read` or `discounts.system:read`, `retail:read`, `products:read`, `labels:read`, `org:read`), under `pos:read` and `pos:write` alike. Without that scope the member is left out of the body.

### The Preset Discount Function

A `preset discount function` is a discount button that applies its discount when pressed, without a dialog.

| Member | Type | Meaning |
|---|---|---|
| `discountValue` | number, answered as a string | The percentage (`10` is 10 %) or the amount |
| `discountType` | string | `PercentageDiscount` or `FixedReductionDiscount`. Stored as sent; the till applies any other text as a percentage |
| `applyToAll` | boolean | `true` takes every line of the cart, `false` the selected lines |
| `reason` | discount reason | The reason the discount is given for. The button works when the function has a `reason` and a `discountValue` above 0; without a reason the till shows it disabled |
| `phase` | discount phase | The phase the discount applies in. Reads the default phase when none is set |

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/pos-functions/posFunctionId=student10" \
  -H "Content-Type: application/json" \
  -d '{
    "@type": "preset discount function",
    "identifiers": {"posFunctionId": "student10"},
    "name": "Student 10 %",
    "discountValue": 10,
    "discountType": "PercentageDiscount",
    "applyToAll": true,
    "reason": {"identifiers": {"com.example.reasonId": "campaign"}}
  }'
```

`200`:

```json
{"@type": "preset discount function",
 "identifiers": {"@type": "POS function identifiers", "key": "9ba0…", "posFunctionId": "student10"},
 "name": "Student 10 %",
 "requiredPermissions": [],
 "reason": {"@type": "discount reason", "identifiers": {"@type": "common identifiers", "key": "9dfd…", "com.example.reasonId": "campaign"}, "name": "Campaign", "active": true, "applicableProductGroups": []},
 "discountValue": "10",
 "discountType": "PercentageDiscount",
 "applyToAll": true}
```

The answer of the write that creates a function holds the members of its type that the body sent. A `GET` shows the rest: here it adds `phase`, the default phase.

- A `discountValue` that is not a number is a `400` `failed coercion`.
- **A function keeps the type it was created with.** A `preset discount function` is a type of its own beside `manual discount function`, as `preset row notes function` is beside `manual notes function` and `preset receipt note function` beside `receipt note function`: each reads back under the `@type` it was created with, and a write cannot turn one into the other. To turn a manual discount button into a preset, create the preset under another `posFunctionId` and point the tile's `function` at it.

What a key reads and writes of a preset discount function:

| Scopes | `discountValue`, `discountType`, `applyToAll` | `reason` | `phase` |
|---|---|---|---|
| `pos:read` | read | not read | not read |
| `pos:read` + `discounts.system:read` | read | read | read |
| `pos:write` | read and written | not read; a write of it answers `200` and stores nothing | not read |
| `pos:write` + `discounts.manual:read` | read and written | read and written | not read |
| `pos:write` + `discounts.system:read` | read and written | read and written | read and written |

### The Subtype Vocabulary Is per Deployment

A POS function's `@type` names a subtype the deployment installed — `lock function`, `pay function`, `open drawer function` and so on. The ones named in the comment above are examples, and so are the extra members listed beside them — neither is a fixed list. The set is whatever functions the POS application registered, so read it off the deployment rather than hard-coding it. Two places to read it:

- `GET /v1/pos-functions` — every function comes back carrying its own `@type`.
- The deployment's OpenAPI document, where the `POS function` schema carries an `x-child-types` array naming every subtype, and each subtype has a component schema of its own, showing any extra members it carries.

Every one of these names is lower case with its words separated by single spaces (`lock function`, `xref multi display function`), and the spelling is exact: `Lock Function` is a `400`. Copy the name from a response rather than reconstructing it.

```bash
# Names a subtype the deployment installed
POST /v1/pos-functions   {"@type": "lock function", "identifiers": {...}, "name": "Lock"}   # 201

# Names the base type
POST /v1/pos-functions   {"@type": "POS function",  "identifiers": {...}, "name": "Lock"}   # 400

# Names nothing
POST /v1/pos-functions   {"identifiers": {...}, "name": "Lock"}                             # 201
```

Omitting `@type` is not an error — it creates a plain `POS function`, which reads back as `"@type": "POS function"`. Writing that same name explicitly is the one spelling that is refused, because only a subtype can be named here.

> **The refusal is the best vocabulary listing there is.** Naming the base type answers a `400` whose `info` carries every subtype this deployment accepts:
>
> ```json
> {"@type": "bad request",
>  "error": "The request was invalid and could not be processed.",
>  "details": "Unknown POS function type: 'POS function'",
>  "info": {"availableTypes": ["lock function", "open drawer function", "..."]}}
> ```
>
> A name the deployment does not carry at all fails earlier and differently — `The provided type key 'no such function' is not defined in the current type schema`, with no list — so the two mistakes are distinguishable from the response alone.

You never have to name a subtype to *reference* an existing function: `{"identifiers": {"posFunctionId": "lock-pos"}}` resolves it wherever a function is expected, and the response names the subtype back to you even though the request did not. That is the portable spelling, since it does not depend on which functions a deployment installed.

The `/v1/pos-functions` collection itself is entirely alive — this is where the functions live, and a tile references one of them by identifier. It is only the `functions` member *on a profile* that is dead.

---

## POS Tile Sets

A profile's `tileSets` is what a terminal renders. A tile set is a grid holding tiles; a tile is one of three subtypes, chosen with `@type`:

| `@type` | What it does | Carries |
|---|---|---|
| `function tile` | Invokes a POS function when pressed | `function` |
| `product tile` | Adds a product, or opens a category | `productNode`, `defaultDisplayMode` |
| `POS tile set` | Opens a nested tile set (a sub-menu) | `layout`, `rows`, `columns`, `renderAllEmptyCells`, `tiles` |

Every tile also takes `name`, `icon`, `imageUrl`, `color`, `hotkey`, `visibility` (`Visible` / `Hidden`), `requiredPermission` (only users holding that permission see the tile), and `inputMask` (a scanner pattern that triggers it). On a `function tile` those are the whole appearance of the button — the function it invokes carries none of them; see [A Function Carries Behavior, Not Presentation](#a-function-carries-behavior-not-presentation). Placement is decided by the set's `layout`. In `Grid`, only tiles with an explicit `row` and `column` (both 1-indexed, with optional `rowSpan` / `columnSpan`) render, each at its cell inside the set's `rows` × `columns`. In `List` — the default when `layout` is unset — every tile renders in `order`, flowing across the panel and wrapping; `row`, `column`, `rowSpan`, `columnSpan`, `rows` and `columns` are stored and read back, and ignored. See [Layout, Empty Cells and a Product Tile's View](#layout-empty-cells-and-a-product-tiles-view).

### Create a Profile With a Tile Set

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "posProfileId": "standard" },
    "name": "Standard Checkout",
    "tileSets": [{
      "@type": "POS tile set",
      "identifiers": { "tileId": "main" },
      "name": "Main",
      "layout": "Grid",
      "rows": 2,
      "columns": 5,
      "tiles": [{
        "@type": "function tile",
        "identifiers": { "tileId": "tile-pay-card" },
        "name": "Card Payment",
        "icon": "CreditCard",
        "hotkey": "F12",
        "row": 1,
        "column": 5,
        "order": 1,
        "color": "green",
        "visibility": "Visible",
        "function": { "identifiers": { "posFunctionId": "pay-card" } }
      }]
    }]
  }'
```

> **The `@type` on a tile is load-bearing.** `tiles` holds the abstract `POS tile`, so the discriminator is what selects which subtype is being written — a tile sent without one carries neither `function` nor `productNode`. (`"@type": "POS tile set"` on the set itself is harmless to include and worth keeping for symmetry.) A tile's `function` needs no `@type` of its own: reference an existing function by `identifiers` alone and the response resolves it, subtype and all. Naming the subtype (`"@type": "lock function"`) works too — see [The Subtype Vocabulary Is per Deployment](#the-subtype-vocabulary-is-per-deployment) for which names a deployment accepts, and for the one that is refused. A wrong-but-plausible `@type` has a quieter failure mode elsewhere in the API, where the object is built as the target type and the members you sent on top of it are dropped — see [gotcha 47](../../reference/common-gotchas.md#47-a-declared-type-key-is-not-always-one-you-can-write).

### Read the Tile Sets Back

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=standard/tileSets"
```

The nested `function` on each function tile is resolved in the response, so one request gives you the whole button layout.

### A Product Tile and a Nested Set

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": { "posProfileId": "kiosk" },
    "name": "Kiosk",
    "tileSets": [{
      "@type": "POS tile set",
      "identifiers": { "tileId": "drinks" },
      "name": "Drinks",
      "columns": 4,
      "tiles": [
        {
          "@type": "product tile",
          "identifiers": { "tileId": "tile-cola" },
          "name": "Cola",
          "order": 1,
          "productNode": { "identifiers": { "com.example.sku": "COLA-33CL" } }
        },
        {
          "@type": "POS tile set",
          "identifiers": { "tileId": "tile-hot-drinks" },
          "name": "Hot Drinks",
          "order": 2,
          "rows": 2,
          "columns": 3,
          "tiles": []
        }
      ]
    }]
  }'
```

This set has no `layout`, so it is a `List`: its tiles render in `order`, flowing across the panel and wrapping, and the `columns` it carries is stored and ignored until its `layout` is `Grid`. The second tile is a nested `POS tile set` — a tile that opens a panel of its own rather than doing anything itself.

> **A nested set is `"@type": "POS tile set"`, the same spelling as the outer one.** There is no separate type for a nested set: the tile-set type is itself a `POS tile`, which is exactly what lets it sit in another set's `tiles`. Anything else there — a shortened `"tile set"`, an invented `"nesting tile"` — is a `400` saying the type key is not defined in the current type schema.

`order` is not part of a nested set's default representation the way it is on a function or product tile, so reading one back does not show it. It is stored — ask for it with `~with(order)`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=kiosk/tileSets/tileId=drinks/tiles~with(order)"
```

### The Featured Row, External Availability and Rank

| Member | On | Type | Meaning |
|---|---|---|---|
| `showsFeaturedRow` | `POS tile set` | boolean | Whether up to five `featured` tiles show in a row of their own above the others, in `List`. When `false` they take their place by `order` like any other tile. |
| `featured` | every tile | boolean | Whether the tile shows in its tile set's featured row, when the tile set has one (`showsFeaturedRow`). |
| `ignoresExternalAvailability` | `product tile` | boolean | Whether the tile shows whatever an external system reports about its product, in a tile set with `followsExternalAvailability`. |
| `externalRank` | `product tile` | number | The product's place in an external system's ranking, 1 first. Writing it does not move the tile; sorting the tile set by rank in the POS profile editor does. |

`followsExternalAvailability` on a tile set is whether a product tile shows only while an external system reports its product available at the terminal's store, unless the tile has `ignoresExternalAvailability`.

```bash
# A tile set with a featured row, and one tile in it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-tile-sets/tileId=drinks~just(showsFeaturedRow)" \
  -H "Content-Type: application/json" -d '{"showsFeaturedRow": true}'
# → 200 {"@type": "POS tile set", "showsFeaturedRow": true}

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-product-tiles/tileId=tile-cola~just(featured,ignoresExternalAvailability,externalRank)" \
  -H "Content-Type: application/json" -d '{"featured": true, "ignoresExternalAvailability": true, "externalRank": 3}'
# → 200 {"@type": "product tile", "featured": true, "ignoresExternalAvailability": true, "externalRank": 3}
```

`showsFeaturedRow` is not in a tile set's default body and reads `false` until set: name it with `~just(...)` or `~with(...)`. A tile's default body holds `featured` and `ignoresExternalAvailability`, on a function tile too; a product tile also `externalRank` once it has one. A function tile takes `featured` and reads `externalRank` as `null`. All four are on the standalone collections `/v1/pos-tile-sets`, `/v1/pos-product-tiles` and `/v1/pos-function-tiles` as well as on a profile's nested `tileSets`.

### Layout, Empty Cells and a Product Tile's View

| Member | On | Type | Meaning |
|---|---|---|---|
| `layout` | `POS tile set` | string | How the set renders: `List` (every tile in `order`, flowing across the panel and wrapping; the default when unset) or `Grid` (only tiles with an explicit `row` and `column` render, at that cell). `row`/`column`/`rowSpan`/`columnSpan` and `rows`/`columns` take effect in `Grid` only. |
| `renderAllEmptyCells` | `POS tile set` | boolean, nullable | In `Grid`, whether empty cells are drawn for every configured row (`true`) or only up to the last tile (`false`). `null`, the default: a manned till pads, a self-checkout does not. An explicit `null` puts that default back. |
| `defaultDisplayMode` | `product tile` | string | The view a tile that opens a category, family or group shows its products in: `Grid` or `List`. Unset keeps the till's current view. Ignored on a tile that adds a single product. |

```bash
# Switch a set to a grid; put it back to a list; hand the empty-cell decision back to the per-mode default
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-tile-sets/tileId=main" \
  -H "Content-Type: application/json" -d '{"layout": "Grid", "renderAllEmptyCells": false}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-tile-sets/tileId=main" \
  -H "Content-Type: application/json" -d '{"layout": "List"}'
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-tile-sets/tileId=main" \
  -H "Content-Type: application/json" -d '{"renderAllEmptyCells": null}'

# The view a category tile opens in
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-product-tiles/tileId=tile-drinks" \
  -H "Content-Type: application/json" -d '{"defaultDisplayMode": "List"}'

# layout and renderAllEmptyCells are not in a tile set's default body (that is identifiers, name, rows, columns, tiles) - name them
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-tile-sets/tileId=main~just(layout,renderAllEmptyCells,rows,columns)"
```

The three are on the standalone collections `/v1/pos-tile-sets`, `/v1/pos-product-tiles` and `/v1/pos-function-tiles` as well as on a profile's nested `tileSets`, and a `pos:read` key reads them. `defaultDisplayMode` is declared on every tile "only applicable to product tiles": a function tile takes it without a `400`, and it does nothing there — a `POST` drops it (the tile reads back `null`), a `PATCH` stores it, and the till reads it on product tiles only. A value outside the vocabulary is a `400` that names it: `Invalid value 'Nonsense' for enum 'PosTileSetLayout'. Expected 'Grid' or 'List'.` on a tile set, `… for enum 'ProductDisplayMode'. Expected 'Grid' or 'List'.` on a product tile.

### Lay Out the Till's Screens: Tile Set Placements

The tile sets directly on the profile are its library of top-level panels. Where each of them appears is decided per screen, by the profile's `tileSetPlacements`: a **placement** puts one of the profile's top-level tile sets in one slot of one POS surface. The tile set is referenced, not owned, so the same tile set can be placed on several surfaces.

| `surface` | `slot` | What the slot is |
|---|---|---|
| `Manned desktop` | `section` | A section of the manned till's screen. `size` is its relative size among the sections |
| `Manned mobile` | `home`, `cart` | The Home slot and the Cart slot of the till on a phone. Each holds one tile set |
| `Self-checkout` | `tab` | A tab of the self-checkout |

A surface with no placements shows every tile set in `order`: as sections, in both mobile slots, or as tabs.

| Member | Type | Meaning |
|---|---|---|
| `identifiers` | identifiers | The identifiers used to identify this placement. Give each placement an identifier of your own, so that you can address it later |
| `surface` | string | The surface the tile set appears on: `Manned desktop`, `Manned mobile` or `Self-checkout` |
| `slot` | string | The slot of the surface: `section` on the manned desktop, `home` or `cart` on a phone, `tab` on a self-checkout |
| `tileSet` | POS tile set | The placed tile set, one of the profile's top-level `tileSets` |
| `order` | number | Position among the placements of the same surface and slot, 0 first |
| `size` | number | Relative size of a manned desktop section among its siblings; unset gives the section the share its row count gives it |

**Place the tile sets.** The profile's own `PATCH` takes the tile sets and their placements in one request. Here a manned till shows two sections, Products more than twice as large as Functions, and the phone shows Functions in its Cart slot:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=till~just(tileSetPlacements)" \
  -H "Content-Type: application/json" \
  -d '{
    "tileSets": [
      {"identifiers": {"tileId": "products"}, "name": "Products", "tiles": []},
      {"identifiers": {"tileId": "functions"}, "name": "Functions", "tiles": []}
    ],
    "tileSetPlacements": [
      {"identifiers": {"com.example.placementId": "D1"}, "surface": "Manned desktop", "slot": "section",
       "tileSet": {"identifiers": {"tileId": "products"}}, "order": 0, "size": 5},
      {"identifiers": {"com.example.placementId": "D2"}, "surface": "Manned desktop", "slot": "section",
       "tileSet": {"identifiers": {"tileId": "functions"}}, "order": 1, "size": 2},
      {"identifiers": {"com.example.placementId": "M1"}, "surface": "Manned mobile", "slot": "cart",
       "tileSet": {"identifiers": {"tileId": "functions"}}, "order": 0}
    ]
  }'
```

`200`:

```json
{"@type": "POS profile",
 "tileSetPlacements": [
   {"@type": "POS tile set placement", "surface": "Manned desktop", "slot": "section",
    "tileSet": {"@type": "POS tile set", "identifiers": {"@type": "POS tile identifiers", "key": "0a40…", "tileId": "products"}, "name": "Products", "tiles": []}},
   {"@type": "POS tile set placement", "surface": "Manned desktop", "slot": "section",
    "tileSet": {"@type": "POS tile set", "identifiers": {"@type": "POS tile identifiers", "key": "c752…", "tileId": "functions"}, "name": "Functions", "tiles": []}},
   {"@type": "POS tile set placement", "surface": "Manned mobile", "slot": "cart",
    "tileSet": {"@type": "POS tile set", "identifiers": {"@type": "POS tile identifiers", "key": "c752…", "tileId": "functions"}, "name": "Functions", "tiles": []}}
 ],
 "tileSets": [ … ]}
```

A later `PATCH` of the profile that names `tileSetPlacements` adds the placements it does not hold yet and keeps the others. Project the list whole, as above, or another member (`~just(name)`): under an address that projects into the list (`~just(tileSetPlacements~just(identifiers))`) a new placement answers `400` `Found no matching 'POS tile set placement' using this index.` ([Operators → Projections on a write](../../reference/operators.md#projections-on-a-write)).

A `POST` to the profile's `tileSetPlacements` adds the placements it names and keeps the others; an identifier the list already holds is `409` when the body is one object; in a list body it answers `200` and changes nothing. A `PUT` there replaces the list: every placement the list held is removed, and the placements that are new to the list are stored. A placement the list already held is removed even when the `PUT` names it, and the answer still shows it, so read the list afterwards. Neither checks the slot against the surface: see [gotcha 116](../../reference/common-gotchas.md#116-a-tile-set-placement-in-a-slot-its-surface-lacks-blocks-every-write-of-the-profile).

**Read them back.** `tileSetPlacements` is not in a profile's default body. A placement's own default body is `surface`, `slot` and `tileSet`; `identifiers`, `order` and `size` are named with `~with(...)`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=till/tileSetPlacements~with(identifiers,order,size)"
```

`200` (the first of the three):

```jsonc
[{"@type": "POS tile set placement",
  "surface": "Manned desktop",
  "slot": "section",
  "tileSet": {"@type": "POS tile set", "identifiers": {"@type": "POS tile identifiers", "key": "0a40…", "tileId": "products"}, "name": "Products", "tiles": []},
  "identifiers": {"@type": "common identifiers", "key": "43c2…", "com.example.placementId": "D1"},
  "order": 0,
  "size": 5},
 …]
```

**Move or resize one.** Every placement is also an element of the collection `/v1/pos-tile-set-placements`, addressed by its identifier:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-tile-set-placements/com.example.placementId=D2~just(order,size)" \
  -H "Content-Type: application/json" -d '{"size": 3}'
# → 200 {"@type": "POS tile set placement", "order": 1, "size": 3}
```

**The slot must be one the surface has.** It is checked when the profile is written with its placements and when a placement is created or changed at `/v1/pos-tile-set-placements`. A refused request stores nothing:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-tile-set-placements/com.example.placementId=D2" \
  -H "Content-Type: application/json" -d '{"slot": "home"}'
```

`400`:

```json
{"@type": "bad request",
 "error": "The request was invalid and could not be processed.",
 "details": "Slot 'home' is not a slot of surface 'Manned desktop'; expected one of: section."}
```

A `surface` outside the three is `400` `Invalid value 'Kiosk' for enum 'PosSurface'. Expected 'Manned desktop', 'Manned mobile' or 'Self-checkout'.`

**Remove one.** `DELETE` on the placement, at `/v1/pos-tile-set-placements/{id}` or at `/v1/pos-profiles/{id}/tileSetPlacements/{id}`, takes it off its profile and removes it: `200 {"deletedCount": 1, "info": "Deleted 1 items"}`, and the placement then reads `null` at both addresses.

**A placement follows its tile set off the profile.** When a tile set is removed from the profile's `tileSets`, its placements are dropped at the next write of the profile. Until then they are still listed, and the till ignores them.

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=till/tileSets/tileId=functions"
# tileSetPlacements still lists D1, D2 and M1
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=till" \
  -H "Content-Type: application/json" -d '{"name": "Till"}'
# tileSetPlacements lists D1 alone; /v1/pos-tile-set-placements/com.example.placementId=D2 reads null
```

**A placement created at `/v1/pos-tile-set-placements` belongs to no profile.** A `POST` there answers `200` with the placement, for any tile set, and no till shows it: a placement reaches a till only through a profile's `tileSetPlacements`.

A key holding only `pos:read` reads a profile's `tileSetPlacements` and the collection.

#### Pills and Sibling Panels

Two more members on the **profile** — not on the tile set — decide how the panels are presented:

| Member | Type | Meaning |
|---|---|---|
| `tilesetCategoryPillsVisibility` | `Visible` / `Hidden` (default `Hidden`) | Whether the category pills are shown |
| `nestedSiblingTilesetsVisibility` | `Visible` (default) / `Hidden` | Whether sibling panels stay visible while a nested set is open |

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=kiosk" \
  -H "Content-Type: application/json" \
  -d '{ "tilesetCategoryPillsVisibility": "Visible" }'
```

Neither is in a profile's default representation, so a plain `GET` does not show them — name them to read them back:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-profiles/posProfileId=kiosk~just(tilesetCategoryPillsVisibility,nestedSiblingTilesetsVisibility)"
```

Both read back as `null` until you set one, and `null` there means the default in the table above rather than "hidden".

### A Refused Value Names the Values It Would Have Accepted

A value a member does not accept is a `400`, and the refusal is a vocabulary listing — so a member whose values you do not know can be discovered with one deliberately wrong request:

```
"tilesetCategoryPillsVisibility": "Nonsense"
400  details: Invalid value 'Nonsense' for enum 'Visibility'. Expected 'Hidden' or 'Visible'.
```

That matters more than it looks, because most of a profile's settings are members like this and their vocabularies are not tabulated anywhere in this reference. Send one wrong value and the refusal tells you the rest:

| Member | Values it names |
|---|---|
| `tilesetCategoryPillsVisibility`, `nestedSiblingTilesetsVisibility`, `oskVisibility`, `cartItemCountVisibility`, `membershipConsentVisibility`, `sparLookupVisibility`, `scoThankYouVisibility` | `Hidden`, `Visible` |
| `scoMemberButtonVisibility` | `Hidden`, `Until identified`, `Visible`, `When identified` |
| `diningOption` | `Ask`, `EatIn`, `TakeAway` |
| `surface` (tile set placement) | `Manned desktop`, `Manned mobile`, `Self-checkout` |
| `mode` | `Manned`, `Self-checkout` |
| `stockDisplay` | `Always`, `Low`, `Never`, `Out` |
| `oskKeyboardLayout` | `Auto`, `English`, `Norwegian`, `Swedish` |
| `cartPlacement` | `Left`, `Right` |
| `searchGridMode` | `Inline`, `Overlay` |
| `showProductFamiliesAs` | `Show all items`, `Show as category` |
| `productFamilyInteraction` | `Cards`, `Matrix`, `Stepwise` |
| `scoStartScreen` | `Button`, `Payment method`, `Scan`, `Tap card` |
| `scoReceiptMode` | `Print`, `QR first` |
| `scoUpsellPlacement` | `After payment`, `After start` |
| `receiptOptions` (each entry) | `Email`, `No receipt`, `Paper`, `SMS` |
| `layout` (tile set) | `Grid`, `List` |
| `defaultDisplayMode` (product tile) | `Grid`, `List` |

The values are comma-separated with `or` before the last, and the whole vocabulary is listed — for a wider member than any of these, see [a wrong unit naming all forty-eight units](./units-of-measure.md#a-wrong-value-is-a-400-that-names-every-unit-there-is).

The members typed as a plain `string` whose description names the values — `showProductFamiliesAs`, `productFamilyInteraction`, `scoStartScreen`, `scoReceiptMode`, `scoUpsellPlacement`, `diningOption` and each entry of `receiptOptions` — refuse the same way, with the values in alphabetical order; their message names the member rather than an enum type:

```
"showProductFamiliesAs": "Nonsense"
400  details: Invalid value 'Nonsense' for 'showProductFamiliesAs'. Expected 'Show all items' or 'Show as category'.

"receiptOptions": ["Paper", "Fax"]
400  details: Invalid value 'Fax' for 'receiptOptions'. Expected 'Email', 'No receipt', 'Paper' or 'SMS'.
```

The refusal is the whole answer: a `PUT` carrying a wrong value creates nothing, and a `PATCH` changes nothing.

A tile set placement's `slot` is checked against its `surface`, and that refusal names the slots the surface has:

```
"surface": "Self-checkout", "slot": "home"
400  details: Slot 'home' is not a slot of surface 'Self-checkout'; expected one of: tab.
```

**A member whose type is fixed in the schema rather than checked against a vocabulary is refused one step earlier, and its message says nothing at all.** `emailReceiptToCustomer` is a plain boolean; `product.status` and a device's `status` are fixed sets of values. A bad value on any of them never reaches the vocabulary check:

```
"emailReceiptToCustomer": "Nonsense"
400  error: Invalid data format. A value could not be coerced to the expected target type.
```

So one class of mistake has two refusals, and which one you get is decided by how the member is declared rather than by what you sent. **The two do not even put their message in the same place**, which is worth knowing before you write the error handler: the vocabulary refusal is a `bad request` carrying its message in `details`, while this one is a `failed coercion` with **no `details` member at all** — its message is the generic `error` string, and everything specific is in a `failedCoercions` list naming the member that failed and the value you sent — with one entry per alternative the member's type allows, so a fixed set of values contributes one entry per value. So the second tells you no less than the first; it says it in the body rather than the message. Branch on `@type`, not on either string. See [Error Types](../../reference/overview.md#error-types).

Coercion runs first, so an object carrying both kinds of mistake reports only the coercion one — fix that and re-send to see the other.

There is no separate panel resource: a panel *is* a root tile set, so `/v1/pos-profiles/{key}/panels` is a `404`.

---

## POS Slips

A **POS slip** is the till's record of what it did against orders — the paper-trail side of a terminal session, one document per slip. Its `actions[]` summarises each action the till took: `type` (what it did, e.g. `Cancel`), `productName` (the product as named at the time) and `quantity`.

```bash
# List slips
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-slips~take(50)"

# The flat action summary on one slip
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-slips/{key}~just(actions~just(type,productName,quantity))"

# The checkout the slip came out of, shared with the receipts and slips of the same finalize
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-slips/{key}~just(identifiers,slipKind,checkoutId)"
```

A slip carries a read-only `checkoutId`: "The identifier of the checkout that produced this slip, shared with the receipts and slips of the same POS finalize. Null on slips created before the member existed." It is the same value as `checkoutId` on the receipts of that finalize, so a slip and the receipt rung up in the same basket can be matched on it. The receipt side — `checkoutId` in a till receipt's default body (left out on imported receipts), `checkoutSiblings` for the other receipts of the checkout — is in [Receipts of One Checkout](../../reference/receipts.md#receipts-of-one-checkout-checkoutid-and-checkoutsiblings).

### Which Order Line an Action Moved (`tradeOrderItemEffects`)

Each entry in `actions[]` carries `tradeOrderItemEffects` — an array of effects, each naming an `affectedItem` (a trade order item) together with `affectedQuantity` and `affectedAmount`. It is the member that says *which line* an action moved, and by how much.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-slips/{key}~just(actions~just(type,productName,quantity,tradeOrderItemEffects~just(affectedQuantity,affectedItem~just(identifiers))))"
```

```json
{
  "actions": [
    {
      "type": "Cancel",
      "productName": "Oak Table Lamp",
      "quantity": "1",
      "tradeOrderItemEffects": [
        {
          "affectedQuantity": "1",
          "affectedItem": {
            "identifiers": {
              "key": "c88fed13c2edd02d",
              "com.example.lineItemId": "2000165:64b243af"
            }
          }
        }
      ]
    }
  ]
}
```

**Why it matters.** Two lines of the same product produce two `Cancel` actions with identical `productName` and identical `quantity`. Nothing else in `actions[]` tells them apart, and matching on the name is fragile anyway: rename the product between order creation and cancellation and the name in the slip no longer matches the name in your catalog. `tradeOrderItemEffects` is the member to key a line-addressed export on.

**It is a shortcut, not new information.** The same effects have always been reachable one level down, through the order's trade records: `tradeRecords/*items/*actions/*tradeOrderItemEffects/*affectedItem`. That path still works and returns the same data. The member on `actions[]` is the flat route to it — worth knowing if you read only `actions[]` and concluded the platform could not answer the question at all. See [Trade Records → Items, Actions and Effects](../../reference/trade-records.md#items-actions-and-effects).

> **Scope caveat.** `affectedItem` resolves through the trade order items collection. A token that does not reach that collection reads **every** `affectedItem` as absent rather than failing — the response is a `200` with the effects present and their `affectedItem` missing, which looks like "this action moved no line" rather than like a permission problem. Check the token's scopes before concluding the data is not there. See [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200) for the same shape on the write side.

---

## Receipts

```bash
# List all receipts
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts"

# Get receipt by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001"

# Get receipt with its VAT groups (the items and the payments are in the plain read)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001~with(vatGroups)"

# Get receipt items
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items"

# Get specific receipt item
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items/0"

# Get receipt payments
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/payments"

# Get receipt items with both VAT-explicit unit prices (non-essential, so ~with is required).
# unitAmountExclVat equals the default unitAmount; unitAmountInclVat is the gross unit price.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~with(unitAmountExclVat,unitAmountInclVat)"

# Same, expanded from the receipt in one request
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001~with(items~with(unitAmountExclVat,unitAmountInclVat))"

# Project just the columns an export needs
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~just(description,quantity,unitAmountExclVat,unitAmountInclVat,vatPercentage)"

# Get the NET unit price incl. VAT (totalAmount / quantity) — what was actually charged per unit,
# where unitAmountInclVat is the pre-discount list price. Non-essential, so ~with is required.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~with(unitAmountAfterDiscountInclVat)"

# List price and net price side by side, for every line on the receipt
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001~with(items~with(unitAmountInclVat,unitAmountAfterDiscountInclVat))"

# Credit one unit of a discounted line: multiply this by the unit count.
# It is a positive magnitude even on return lines — apply the credit sign yourself.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~first~just(description,quantity,unitAmountAfterDiscountInclVat,totalAmount)"

# Get receipt items with the owning receipt inlined (non-essential, so ~with is required)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~with(receipt)"

# From a return line, find the SALE receipt that owns the matched line.
# The `receipt` on a related item names the receipt owning THAT line,
# not the return receipt you started from.
# `related` is found through the product instances the two lines share. A return made without
# the sale's receipt (`manualReturn` `true`) has no related line: `related` reads `[]` and both
# paths answer `200` `null`.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~first/related~where(type=Sale,unitAmount!=0)~first/receipt/identifiers/receiptID"

# Same pick, the matched line's own key — consistent with the receipt id above
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~first/related~where(type=Sale,unitAmount!=0)~first/identifiers/key"

# Get receipt items with the order lines they settle inlined (non-essential, so ~with is required).
# Under a scope that reads orders every line reads one order item: the till's cart is a trade order,
# so a walk-in line reads the line of that order (`Fulfilled`, without an order number), and a line
# that settles a click-and-collect or pickup order reads the line of that order. Under a key that
# does not read orders, `orderItems` and `orders` read `[]`. To tell an order placed beforehand from
# a walk-in sale, read the order (`orders~just(identifiers,orderNumber,status)`: the till's own
# order has no number), not the emptiness of `orderItems`.
# An import (POST /v1/receipts) makes a fulfilled trade order for the receipt: its lines read one
# order item each in orderItems, and orders reads that order, under a scope that reads orders.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~with(orderItems)"

# The order line behind a single receipt line
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001/items~first/orderItems~first/identifiers/key"

# Receipt-level counterpart: every trade order this receipt touches (no per-line attribution)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/receiptID=RCP-2024-00001~with(orders)"

# Receipts from last 24 hours
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/after/-=24"

# Receipts from last 30 minutes
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/after/-=0:30"

# Receipts from last week with item count
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/after/-=168~with(items/count)"

# Receipts in date range (use ~where for timestamp filtering)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~where(timestamp>2024-12-01T00:00:00Z,timestamp<2024-12-31T23:59:59Z)"

# Alternatively, chain ~where operators
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~where(timestamp>2024-12-01T00:00:00Z)~where(timestamp<2024-12-31T23:59:59Z)"

# Map receipts to custom format
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts/after/-=24~map(com.heads.receipt-csv)"

# Create/import a receipt (typically done by POS system)
# Required: identifiers.receiptID, prefix, ordinal, seller, buyer, posTerminal, currencyCode, timestamp, items.
# payments is optional, and so are consumerPrintout and merchantPrintout of a payment.
# payments[].method names a payment method by its methodId. An id that no payment method has is not
# refused: the import creates a payment method with that id and no name. Create your payment methods
# first, or check GET /v1/payment-methods/methodId=<id>.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/receipts" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"receiptID": "RCP-2024-00002"},
    "prefix": "RCP",
    "ordinal": 2,
    "currencyCode": "SEK",
    "timestamp": "2024-12-20T10:00:00Z",
    "seller": {"identifiers": {"com.heads.id": "store1"}},
    "buyer": {"identifiers": {"com.example.customerId": "CUST-001"}},
    "posTerminal": {"identifiers": {"posTerminalName": "Kassa 1"}},
    "items": [
      {
        "product": {"identifiers": {"com.example.sku": "SKU-001"}},
        "quantity": 1,
        "unitAmount": "159.20"
      }
    ],
    "payments": [
      {
        "method": "com.heads.cash",
        "amount": "199.00",
        "consumerPrintout": "CASH PAYMENT\nAmount: 199.00 SEK",
        "merchantPrintout": "CASH PAYMENT\nAmount: 199.00 SEK\nKeep this receipt"
      }
    ]
  }'
```

### Relative Date Syntax (for Receipts)

| Pattern | Meaning |
|---------|---------|
| `-=24` | 24 hours ago |
| `-=1` | 1 hour ago |
| `-=0:30` | 30 minutes ago |
| `-=168` | 1 week ago (168 hours) |

The same `/before/` and `/after/` pattern works for **many other collections** beyond receipts (trade orders, payment orders, stock adjustments, z-reports, x-reports, cash transfers, cash float slips, POS audit events, etc.). See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after) for the full list and the optional `(create)`/`(modify)` qualifier.

---

## Z Reports — Time-Relative Queries

A Z report holds the sums of one till's report day. The server makes it in the night after the day ends (see [POS Audit → X and Z Reports](../../reference/pos-audit.md#x-and-z-reports)). No end of shift makes one. The `/before/` and `/after/` endpoints are the standard way to export them on a daily schedule.

```bash
# Default mode: z-reports issued after the given ISO timestamp
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/z-reports/after/2025-02-01T00:00:00.000Z~take(100)"

# Z reports issued before a cutoff, oldest first
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/z-reports/before/2025-03-01T00:00:00.000Z~take(100)"
```

> **Default:** `create` — and it is the **only** supported mode. Z reports are immutable audit events with no separate "last modified" time, so `(modify)` returns a 404. The default is what you want for daily exports. See [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after).
>
> **Recommended:** use `/after/` and `/before/` for any time-windowed read of z-reports — they are index-backed and the canonical pattern. Use `~where(timestamp...)` only when you need to combine the time filter with a non-time predicate.

---

## Devices

> **Guide:** [Connect a Till's Hardware](till-hardware.md) takes one store from its devices to a scanner, printers, a scale, a payment terminal and a device role, request by request.

```bash
# List all devices
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/devices"

# Get device by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/devices/com.example.deviceId=DEV-001"

# Create a device
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/devices" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.deviceId": "DEV-001"},
    "name": "Store 1 Tablet",
    "status": "Active"
  }'

# Update device status
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/devices/com.example.deviceId=DEV-001" \
  -H "Content-Type: application/json" \
  -d '{"status": "Inactive"}'

# The device's own peripherals: a barcode scanner of any subtype, and a serial printer of its own
# (serialPrinter: when the device drives a printer of its own rather than a shared one)
# (both must exist: the scanner is created under Scanners below, the printer under Printers; a scanner
# that does not exist answers 400 "A barcode scanner needs a concrete @type: …" and nothing is stored)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/devices/com.example.deviceId=DEV-001" \
  -H "Content-Type: application/json" \
  -d '{
    "barcodeScanner": {"identifiers": {"com.example.scannerId": "SCAN-001"}},
    "serialPrinter": {"identifiers": {"com.example.printerId": "SERIAL-001"}}
  }'

# A till on this device never asks for a PIN code; and the device's scale
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/devices/com.example.deviceId=DEV-001~just(optOutOfPin,scale)" \
  -H "Content-Type: application/json" \
  -d '{"optOutOfPin": true, "scale": {"identifiers": {"com.example.scaleId": "SCALE-001"}}}'
```

`200`:

```json
{"@type": "device",
 "optOutOfPin": true,
 "scale": {"@type": "serial scale",
           "identifiers": {"@type": "common identifiers", "key": "b15a…", "com.example.scaleId": "SCALE-001"},
           "name": "Counter scale", "port": "COM5", "baudRate": 9600, "dataBits": 8, "stopBits": 1, "parity": "None"}}
```

| Member | Type | Meaning |
|---|---|---|
| `optOutOfPin` | boolean | Whether a till on this device never asks for a PIN code. `false` until set |
| `scale` | scale | The weighing scale connected to this device |

A device's default body is `identifiers`, `status` and `name`: name `optOutOfPin` and `scale` to read them. A key holding only `pos:read` reads both.

### Scales

A **scale** is a weighing scale connected to a device through that device's `scale` member. There are two kinds, told apart by `@type`: a `serial scale`, connected through a serial interface such as RS-232, USB serial or Bluetooth SPP, and a `dummy scale`, a virtual scale for testing without hardware that is not for production use. `/v1/scales` lists both and creates either by `@type`; each kind also has a collection of its own.

| Collection | `@type` | Members |
|---|---|---|
| `/v1/scales` | either | `identifiers`, `name` |
| `/v1/serial-scales` | `serial scale` | `port` (e.g. `COM1`, `/dev/ttyUSB0`), `baudRate`, `dataBits`, `stopBits`, `parity` (`None`, `Even` or `Odd`) |
| `/v1/dummy-scales` | `dummy scale` | — |

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/scales" \
  -H "Content-Type: application/json" \
  -d '[{"@type": "serial scale", "identifiers": {"com.example.scaleId": "SCALE-001"}, "name": "Counter scale", "port": "COM5"},
       {"@type": "dummy scale", "identifiers": {"com.example.scaleId": "SCALE-TEST"}, "name": "Test scale"}]'
```

`200`:

```json
[{"@type": "serial scale",
  "identifiers": {"@type": "common identifiers", "key": "b15a…", "com.example.scaleId": "SCALE-001"},
  "name": "Counter scale", "port": "COM5", "baudRate": 9600, "dataBits": 8, "stopBits": 1, "parity": "None"},
 {"@type": "dummy scale",
  "identifiers": {"@type": "common identifiers", "key": "2d9e…", "com.example.scaleId": "SCALE-TEST"},
  "name": "Test scale"}]
```

A serial scale created without them gets `baudRate` 9600, `dataBits` 8, `stopBits` 1 and `parity` `None`. A plain `GET` holds every member, and a key holding only `pos:read` reads the three collections. `DELETE` removes a scale.

| Request | Answer |
|---|---|
| a scale without a concrete `@type` | `400` `A scale needs a concrete @type: 'serial scale', 'dummy scale'.` |
| a device's `scale` that names no existing scale | the same `400`; the device is unchanged and no scale is created |
| a `parity` outside `None`, `Even`, `Odd` | `400` `failed coercion` |

### Device Roles

A **device role** is a named collection of device permissions that defines what a device may do, such as "Webshop kiosk". A **device permission** is a single capability that can be granted to devices; permissions are grouped into roles, and a role is assigned to a device through a **device role assignment**, which also names the organizational node the role applies in: a kiosk tablet is a webshop kiosk in its own store and nowhere else. The three collections mirror the user-role resources ([Roles, Permissions and Assignments](../../reference/user-roles.md)) and, like them, need the `admin` scope; `admin:read` does not open them. A device role is not a user role, and a device permission is not a user permission, though a device permission also reads on `/v1/authz-permissions` as `@type: "device permission"`. A new installation has one device role, `deviceRoleID` `cos.webshopKiosk`, named "Webshop kiosk".

| Collection | Identifier | Members |
|---|---|---|
| `/v1/device-permissions` | `permissionName` | — |
| `/v1/device-roles` | `deviceRoleID` | `name`, `permissions` (device permission references); `DELETE` removes the role and its assignments |
| `/v1/device-role-assignments` | your own external id | `device`, `role`, `node` (essential); `DELETE` removes one |

```bash
# A permission, a role holding it, and the role on one device in one store
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/device-permissions" \
  -H "Content-Type: application/json" -d '[{"identifiers": {"permissionName": "com.example.kiosk"}}]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/device-roles" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"deviceRoleID": "myapp.kiosk"}, "name": "Kiosk",
        "permissions": [{"identifiers": {"permissionName": "com.example.kiosk"}}]}]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/device-role-assignments" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.assignmentId": "KIOSK-1-kiosk"},
        "device": {"identifiers": {"com.example.deviceId": "KIOSK-1"}},
        "role":   {"identifiers": {"deviceRoleID": "myapp.kiosk"}},
        "node":   {"identifiers": {"com.example.storeId": "STORE-001"}}}]'

# Read back, and revoke
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/device-roles/deviceRoleID=myapp.kiosk~with(permissions)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/device-role-assignments~with(device,role,node)"
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/device-role-assignments/com.example.assignmentId=KIOSK-1-kiosk"
```

The `POST` of an assignment answers `200` with the assignment, its `device`, `node` and `role` expanded:

```json
[{"@type": "device role assignment",
  "identifiers": {"@type": "common identifiers", "key": "b868…", "com.example.assignmentId": "KIOSK-1-kiosk"},
  "device": {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "69df…", "com.example.deviceId": "KIOSK-1"}, "status": "Active", "name": "Kiosk tablet"},
  "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "691e…", "com.example.storeId": "STORE-001"}, "name": "Main street store"},
  "role": {"@type": "device role", "identifiers": {"@type": "device role identifiers", "key": "d629…", "deviceRoleID": "myapp.kiosk"}, "name": "Kiosk"}}]
```

An assignment grants the role's permissions to the device at its node, and `DELETE` revokes them. Give assignments your own identifier when you create them, as for user role assignments, so an integration can remove them later.

`DELETE` of a role removes the role and every assignment of it:

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/device-roles/deviceRoleID=myapp.kiosk"
# → 200 {"deletedCount": 1, "info": "Deleted 1 items"}
```

Afterwards the role reads `null`, and so does each assignment that named it.

### Scanners and the Read-Only Device Collections

Barcode scanners live in collections of their own, and a key holding only `pos:read` reads them, as it reads the printers. `/v1/barcode-scanners` lists every scanner; each of the six concrete kinds is created through it by `@type`, or through its own collection, and a device links any of them through `barcodeScanner`.

| Collection | `@type` | Members and defaults |
|---|---|---|
| `/v1/serial-barcode-scanners` | `serial barcode scanner` | A scanner on a serial port: `port`, `baudRate`, `dataBits`, `stopBits`, `parity`, `hostProtocol`. Created without them it gets `baudRate` 9600, `dataBits` 8, `stopBits` 1, `parity` `None` and `hostProtocol` `Generic`; a value in the body wins. `usbVendorId` and `usbProductId`: the USB ids of the scanner model as hexadecimal strings, e.g. `05f9` and `1900`, by which the client picks the port; `productName`: the product name of the scanner's USB descriptor, a further thing to match on. The three are left out of the body until set. |
| `/v1/usb-hid-pos-barcode-scanners` | `USB HID POS barcode scanner` | A scanner in USB HID POS mode (usage page 0x8C), such as a Honeywell Genesis XP set to TRMUSB131. It sends no keystrokes; only the desktop client reads it. `usbVendorId` and `usbProductId`: the scanner's USB ids as hexadecimal strings, e.g. `0c2e` and `1007`; the client then reads only a HID POS scanner with these ids. Without USB ids the client reads the first such scanner it finds. |
| `/v1/hid-barcode-scanners` | `HID barcode scanner` | A scanner connected as a USB or Bluetooth HID keyboard (a "keyboard wedge"); the till tells a scan from typing by the control characters the scanner wraps each code in. `prefix`: the ASCII code sent before each code, e.g. 2 (STX); created without one it gets 2; `null` means no prefix. `suffix`: likewise, 3 (ETX). |
| `/v1/camera-barcode-scanners` | `camera barcode scanner` | A software scanner that decodes codes from the device's camera; scanning opens the camera as a modal, so it suits tablets and phones. `decoder` (`Auto` picks the browser's BarcodeDetector where it exists and Zbar elsewhere; `Native` forces BarcodeDetector; `Zxing` and `Zbar` force a WASM decoder), `cameraResolution`, `continuousAutofocus` (default `true`), `showInfoPanel`. A decoder or resolution outside the vocabulary is a `400` naming the values. |
| `/v1/zebra-barcode-scanners` | `Zebra barcode scanner` | Driven through Zebra's scanner SDK, such as the DS2278; such scanners can usually be configured as a HID or a serial scanner instead. |
| `/v1/dummy-barcode-scanners` | `dummy barcode scanner` | A virtual scanner for testing and development: the till takes the code from a prompt. Not for production tills. |

```bash
# Every scanner, and one kind - read-only under pos:read, writable under pos:write
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/barcode-scanners"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/hid-barcode-scanners"

# Create by @type on the base collection; it reads back from both collections
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/barcode-scanners" \
  -H "Content-Type: application/json" \
  -d '[{"@type": "HID barcode scanner", "identifiers": {"com.example.scannerId": "SCAN-001"}, "name": "Wedge 1"}]'
# → prefix 2, suffix 3

# A camera scanner created with nothing but a name gets the decoder, resolution and focus defaults
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/camera-barcode-scanners" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.scannerId": "CAM-001"}, "name": "Tablet camera"}]'

# ESC/POS USB printers, likewise
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/esc-pos-usb-printers"
```

A `POST /v1/barcode-scanners` without a concrete `@type`, or with the abstract `barcode scanner` itself, is `400 A barcode scanner needs a concrete @type: '…', '…'.` The message lists five kinds and leaves out `USB HID POS barcode scanner`, which is created like the others. A serial scanner created without its serial members gets the defaults in the table above. A serial printer does not: created without `baudRate`, `dataBits`, `stopBits` or `parity` it gets no default: the body leaves them out, and `~just(…)` reads them `null`, on the `pos:read` twin too. Send the four values.

#### A Prefix to Remove From Every Scan

Every scanner kind has two members for a prefix the scanner puts in front of each code. A scanner's default body holds `prefixes`, and `prefixToRemove` once one is set:

| Member | Type | Meaning |
|---|---|---|
| `prefixToRemove` | string | Exact common prefix removed once from every scanned code when `prefixes` is empty. An absent prefix is returned as `null`. Commas, equals signs and spaces are literal characters. |
| `prefixes` | list of `symbology` and `prefix` | Exact prefix per barcode symbology, used by scanners that report a symbology (USB HID POS or camera). `PATCH` replaces the whole list; omission preserves it and `[]` clears it. Each symbology may appear once. A non-empty list takes precedence over `prefixToRemove`, including for unlisted symbologies. `[]` until set. |

`symbology` is one of `aztec`, `codabar`, `code_128`, `code_39`, `code_93`, `data_matrix`, `ean_13`, `ean_8`, `itf`, `pdf417`, `qr_code`, `upc_a` and `upc_e`. `prefix` is a non-empty exact text, stored without trimming or parsing.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/barcode-scanners" \
  -H "Content-Type: application/json" \
  -d '[{"@type": "USB HID POS barcode scanner", "identifiers": {"com.example.scannerId": "SCAN-HID-POS"},
        "name": "Genesis", "usbVendorId": "0c2e", "prefixToRemove": "A"}]'
```

`200`:

```json
[{"@type": "USB HID POS barcode scanner",
  "identifiers": {"@type": "common identifiers", "key": "02b9…", "com.example.scannerId": "SCAN-HID-POS"},
  "name": "Genesis", "hideScanTargetChip": false,
  "prefixToRemove": "A", "prefixes": [], "usbVendorId": "0c2e"}]
```

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/barcode-scanners/com.example.scannerId=SCAN-HID-POS~just(prefixes,prefixToRemove)" \
  -H "Content-Type: application/json" \
  -d '{"prefixes": [{"symbology": "ean_13", "prefix": "F"}, {"symbology": "qr_code", "prefix": "]Q1"}]}'
```

`200`:

```json
{"@type": "USB HID POS barcode scanner",
 "prefixes": [{"symbology": "ean_13", "prefix": "F"}, {"symbology": "qr_code", "prefix": "]Q1"}],
 "prefixToRemove": "A"}
```

| Request | Answer |
|---|---|
| the same symbology twice in `prefixes` | `400` `Duplicate prefixes.symbology 'ean_13'` |
| an entry with `"prefix": ""` | `400` `prefixes.prefix must be a non-empty string` |
| a `symbology` outside the list | `400` `failed coercion` |

A write under `pos:read` is a silent `200`, as for every read-only twin — see [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200). Each read twin declares the members its writable resource declares: the Zebra label USB printer's twin serves `device` (the lsusb hex pair) and `transport`, as the writable resource does.

### Enrollment Tokens

An **enrollment token** is the credential a machine presents on first boot to claim its pre-registered POS terminal and receive a device identity. Its `secret` is write-only: at least 64 characters, stored hashed, never returned by any read. A token names the organization node it can claim terminals under (`orgNode`, the node itself or any descendant), must carry an `expiresAt` at most 30 days ahead, and can be capped with `maxUses` and stopped with `revoked`. A time that has passed is not refused.

```bash
# Create a token for a rollout wave (enrollment:write, and a scope that reads the node: see below)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/enrollment-tokens" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.tokenId": "stockholm-wave-1"},
    "name": "Stockholm rollout wave 1",
    "orgNode": {"identifiers": {"com.heads.id": "store1"}},
    "expiresAt": "<a time at most 30 days ahead>",
    "secret": "pet_<at least 64 random characters>"
  }]'

# List the tokens with the node each belongs to (enrollment:read)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/enrollment-tokens"

# The expiry, the cap, how many new device bindings it has created, and whether it is revoked
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/enrollment-tokens/com.example.tokenId=stockholm-wave-1~withAll"

# Stop it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/enrollment-tokens/com.example.tokenId=stockholm-wave-1" \
  -H "Content-Type: application/json" -d '{"revoked": true}'
```

The scope `enrollment:read` is "Read access to device enrollment token metadata. Secrets are never returned." — it lists `/v1/enrollment-tokens` with `name` and `orgNode` in the default body and `expiresAt`, `maxUses`, `uses` and `revoked` under `~withAll`, and no `secret` under any projection; the admin key sees the same. `enrollment:write` creates, changes and revokes tokens. A key holding only `pos:read` or `pos:write` does not reach the collection (`404`), and `enrollment:read` reaches nothing else: `/v1/pos-terminals` under it is a `404`. A `POST` without `expiresAt` is `400 enrollment tokens must set expiresAt (at most 30 days ahead)`.

`orgNode` is stored only when the key reads the node (`supply-chains:read` or `org:read` beside `enrollment:write`); otherwise the token is made without it and the answer is still `200`. Read `orgNode` back. A `POST` that names no `orgNode` also answers `200`, and the token is made without one.

---

## Printers

```bash
# List all printers
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/printers"

# Get printer by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/printers/com.heads.id=receipt-printer-1"

# Create Star WebPRNT printer
# Note: Use lowercase endpoint /v1/star-webprnt-printers
# Alternatively use /v1/printers with @type discriminator
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/star-webprnt-printers" \
  -H "Content-Type: application/json" \
  -d '{
    "@type": "star webPRNT printer",
    "identifiers": {"com.example.printerId": "STAR-001"},
    "name": "Receipt Printer 1",
    "url": "http://192.168.1.100:8080/StarWebPRNT/SendMessage",
    "associatedNode": {"identifiers": {"com.heads.id": "store1"}}
  }'

# Create Epson ePOS printer
# Note: Use lowercase endpoint /v1/epson-epos-printers
# Alternatively use /v1/printers with @type discriminator
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/epson-epos-printers" \
  -H "Content-Type: application/json" \
  -d '{
    "@type": "epson ePOS printer",
    "identifiers": {"com.example.printerId": "EPSON-001"},
    "name": "Kitchen Printer",
    "url": "http://192.168.1.101:8080",
    "deviceID": "local_printer",
    "associatedNode": {"identifiers": {"com.heads.id": "store1"}}
  }'

# Create serial printer
# skipPreflightCheck: skips the status query (paper, cover) before each print, for printers whose status reporting is unreliable
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/serial-printers" \
  -H "Content-Type: application/json" \
  -d '{
    "@type": "serial printer",
    "identifiers": {"com.example.printerId": "SERIAL-001"},
    "name": "Label Printer",
    "port": "COM1",
    "baudRate": 9600,
    "dataBits": 8,
    "stopBits": 1,
    "parity": "None",
    "skipPreflightCheck": false
  }'

# The built-in receipt printer of a Verifone Android payment terminal, driven through the terminal's
# peripherals service. Only usable when the POS app runs on that terminal; it has no address of its own.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/verifone-psdk-printers" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.printerId": "VF-001"}, "name": "Terminal printer"}'
```

A serial printer created without `baudRate`, `dataBits`, `stopBits` or `parity` gets no default: the body leaves them out, and `~just(…)` reads them `null`. Send the four values. A device that drives a printer of its own rather than a shared one links it through `serialPrinter` (see [Devices](#devices)).

### Label Printers and Bluetooth Printers

Five more printer kinds, each with a collection of its own and each also listed and created by `@type` on `/v1/printers`. A key holding only `pos:read` reads them.

| Collection | `@type` | What it is, and its members |
|---|---|---|
| `/v1/epson-label-usb-printers` | `Epson label USB printer` | An Epson label printer driven with ESC/POS (TM-L90), connected via direct USB. It needs the desktop client. Used for product price tags and barcode labels. `device`: the USB identifier as the hexadecimal `VID:PID` pair every USB tool prints (lsusb, Device Manager); Epson's vendor ID is `04b8`. Optional. `transport`: unset auto-derives (the OS device interface first, then libusb); `libusb` and `device` force one of the two. |
| `/v1/epson-label-serial-printers` | `Epson label serial printer` | An Epson label printer driven with ESC/POS (TM-L90) on a serial port. Used for product price tags and barcode labels. It is a serial printer: it has that type's members (`port`, `baudRate`, `dataBits`, `stopBits`, `parity`, `skipPreflightCheck`) and also reads on `/v1/serial-printers`. |
| `/v1/star-bluetooth-printers` | `star Bluetooth printer` | A Star receipt printer paired over Bluetooth with the iOS app. Only the native iOS app can print to it. `deviceID`: the printer's identifier, e.g. its Bluetooth address `00:11:62:00:00:00`. Unset prints to the first Star Bluetooth printer paired with the device. |
| `/v1/zebra-label-usb-printers` | `Zebra label USB printer` | A Zebra label printer (e.g. GK420d, ZD421d) connected via direct USB. Labels are sent to it as raw ZPL, where the Epson label printers are driven with ESC/POS. It needs the desktop client. Used for product price tags and barcode labels. `device` and `transport`: as on the Epson label USB printer; Zebra's vendor ID is `0a5f`. `dpi`: the print resolution in dots per inch (203 for a GK420d or a ZD421d). Optional; a printer made without it reads `"dpi": 0`. |
| `/v1/zebra-label-network-printers` | `Zebra label network printer` | A Zebra label printer (e.g. GK420d, ZD421d) reached over the network. Labels are sent as raw ZPL to the printer's print server. Used for product price tags and barcode labels. `url`: the base URL of the printer, where the USB printer has `device` and `transport`. `dpi`: as on the Zebra label USB printer. |

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/epson-label-usb-printers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.printerId": "LABEL-USB-1"}, "name": "TM-L90 USB", "device": "04b8:0202"}]'
# → 200 [{"@type": "Epson label USB printer", "identifiers": {…, "com.example.printerId": "LABEL-USB-1"}, "name": "TM-L90 USB", "device": "04b8:0202"}]

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/epson-label-serial-printers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.printerId": "LABEL-SERIAL-1"}, "name": "TM-L90 serial", "port": "COM3"}]'
# → 200 [{"@type": "Epson label serial printer", "identifiers": {…, "com.example.printerId": "LABEL-SERIAL-1"}, "name": "TM-L90 serial", "port": "COM3", "skipPreflightCheck": false}]

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/star-bluetooth-printers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.printerId": "STAR-BT-1"}, "name": "mC-Print3", "deviceID": "00:11:62:00:00:00"}]'
# → 200 [{"@type": "star Bluetooth printer", "identifiers": {…, "com.example.printerId": "STAR-BT-1"}, "name": "mC-Print3", "deviceID": "00:11:62:00:00:00"}]

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/zebra-label-usb-printers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.printerId": "ZEBRA-USB-1"}, "name": "GK420d USB", "device": "0a5f:0080"}]'
# → 200 [{"@type": "Zebra label USB printer", "identifiers": {…, "com.example.printerId": "ZEBRA-USB-1"}, "name": "GK420d USB", "device": "0a5f:0080", "dpi": 0}]

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/zebra-label-network-printers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.printerId": "ZEBRA-NET-1"}, "name": "GK420d", "url": "http://192.168.1.50/"}]'
# → 200 [{"@type": "Zebra label network printer", "identifiers": {…, "com.example.printerId": "ZEBRA-NET-1"}, "name": "GK420d", "url": "http://192.168.1.50/", "dpi": 0}]

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/zebra-label-usb-printers/com.example.printerId=ZEBRA-USB-1" \
  -H "Content-Type: application/json" \
  -d '{"dpi": 203, "transport": "libusb"}'
# → 200 {"@type": "Zebra label USB printer", "identifiers": {…, "com.example.printerId": "ZEBRA-USB-1"}, "name": "GK420d USB", "device": "0a5f:0080", "transport": "libusb", "dpi": 203}
```

An Epson label serial printer created without `baudRate`, `dataBits`, `stopBits` or `parity` gets no default, as no serial printer does: the body leaves them out, and `~just(…)` reads them `null`. Send the four values. `DELETE` removes a printer of any of the five kinds: it answers `{"deletedCount": 1, "info": "Deleted 1 items"}`, and a `GET` of the printer then answers `200` `null`.

| Request | Answer |
|---|---|
| a `device` that is not a `VID:PID` pair (`"usb0"`) | `400` `device must be a hexadecimal VID:PID pair as printed by lsusb, e.g. '04b8:0e2d'` |
| a `transport` other than `libusb` or `device` | `400` `failed coercion` |

---

## Payment Terminals

```bash
# List all payment terminals
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals"

# Get payment terminal by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals/com.example.terminalId=TERM-001"

# Create a payment terminal
# Required: identifiers (with external ID)
# Optional: name, method, directUrl, connectedDevice, store
# Note: directUrl must be an absolute URL (tcp://192.168.20.93:9600 is one); "" clears it.
#       There is NO `associatedNode` field on payment terminals: the store it is assigned to is `store`.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.terminalId": "TERM-001"},
    "name": "Card Terminal 1"
  }'

# Create a payment terminal with method and directUrl
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.terminalId": "TERM-002"},
    "name": "Card Terminal 2",
    "method": {"identifiers": {"methodId": "com.heads.card"}},
    "directUrl": "https://payment-gateway.example.com/terminals/TERM-002"
  }'

# Update a payment terminal
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals/com.example.terminalId=TERM-001" \
  -H "Content-Type: application/json" \
  -d '{"name": "Main Card Terminal"}'

# A serial payment terminal: one the POS machine drives over a serial port (RS-232 or a USB-serial
# adapter), such as a Nets/Baxi terminal. port names the machine's serial device ('COM4', '/dev/ttyUSB0');
# baudRate must match the terminal's setting. Created by @type here or on /v1/serial-payment-terminals.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals" \
  -H "Content-Type: application/json" \
  -d '[{"@type": "serial payment terminal", "identifiers": {"com.example.terminalId": "BAXI-1"},
        "name": "Baxi 1", "port": "COM4", "baudRate": 9600}]'
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/serial-payment-terminals/com.example.terminalId=BAXI-1~with(port,baudRate)"
```

A `pos:read` key reads `/v1/serial-payment-terminals` as it reads the other device collections.

**`directUrl` is checked.** It is the URL that defines how to communicate directly with the terminal, and it must be an absolute URL; `""` clears it. A refused value leaves the stored one as it was:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals/com.example.terminalId=TERM-001" \
  -H "Content-Type: application/json" \
  -d '{"directUrl": "not a URL"}'
```

`400`:

```json
{"@type": "bad request",
 "error": "The request was invalid and could not be processed.",
 "details": "Direct URL must be an absolute URL, for example tcp://192.168.20.93:9600."}
```

**`DELETE` removes a payment terminal**, at `/v1/payment-terminals/{id}` or, for a serial one, at `/v1/serial-payment-terminals/{id}` too:

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals/com.example.terminalId=TERM-002"
# → 200 {"deletedCount": 1, "info": "Deleted 1 items"}
```

Afterwards the terminal reads `null` at both collections. A terminal is kept while a till has a payment in progress on it: the `DELETE` answers `409`, `@type` `state conflict`, `details` `This terminal is currently in use by <POS terminal name>.`, and the terminal still reads. No request puts a terminal in use. Once the payment has ended the same `DELETE` answers `200`, and a terminal whose `connectedDevice` is the device of a POS terminal is removed like any other. Under a key holding only `pos:read` the `DELETE` answers `200 {"deletedCount": 0, "info": "Nothing happened"}` and the terminal stays, as every write under a read-only twin does.

Which stored terminals a payment integration serves is read from the integration: see [Build a Payment Integration → The Terminals an Integration Serves](./payment-epi.md#the-terminals-an-integration-serves).
