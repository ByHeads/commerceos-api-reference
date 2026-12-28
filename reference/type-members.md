# Type Members Reference

Quick reference for the members of each resource type. The lists are a selection: they name the members an integration reads and writes most, not every member of a type, and a mark such as "(read-only)" or "(non-essential)" is not on every member it holds for. The whole list of a type is its schema in the OpenAPI document, which says for each member whether it is read-only. See [About → Where the OpenAPI Documents Are Served](about.md#where-the-openapi-documents-are-served).

A plain `GET` returns the default representation of a type. For most members that is the flag `x-cos-essential` in the OpenAPI document; a member that is an enumeration carries no flag there and is in the default representation of some types (a product's `status`, a trade order item's `classification`, a VAT rule's `treatment`, a surcharge rule's `kind`) and not of others (a product family's `status`). Where the lists below and the document differ, the line "A plain `GET` returns" is what a read answers. Where a type below has a line "A plain `GET` returns", that line is the default representation, and every other member of the type is asked for with `~with(...)` or `~withAll`, whether or not it carries the mark "(non-essential)" in the list. For a type without such a line, a member marked "(non-essential)" is asked for, and for the others the flag in the schema or a plain read says which it is.

---

## Agent Members (inherited by person, company, store, customer group)

```
identifiers, name, nationality, languages, vatId, addresses, contactMethods,
confirmationAttempts, customerGroups, customerRelations, supplierRelations,
manufacturerRelations, labels, timeline, stockRoots, assortmentOwner,
assortmentRoots, assortment, preferredCurrency,
functionalCurrency (read-only, non-essential), attachments (non-essential),
timeZone (non-essential), emailAddresses (non-essential),
phoneNumbers (non-essential), postalAddresses (non-essential),
users, stocks, transportStock, externalProductAvailability (all non-essential)
```

A plain `GET` returns `identifiers` and `name`.

`emailAddresses` (a list of strings), `phoneNumbers` (entries of `role`, `number`) and `postalAddresses` (entries of `role` and the address members) hold every e-mail address, phone number and postal address of the agent. Each is written whole; `contactMethods` and `addresses` read one value of each role from them. See [Working with Customers → Every E-mail Address and Phone Number](working-with/customers.md#every-e-mail-address-and-phone-number) and [→ Every Postal Address](working-with/customers.md#every-postal-address).

`timeZone` is a reference to a `time zone` (`{"identifiers": {"tzId": "Europe/Stockholm"}}`): "The time zone in which the agent keeps its business calendar. Reads the nearest owning organization's zone when not set on the agent itself; writes always set the agent's own zone." Ask with `~with(timeZone)`. It reads `null` without `geo:write`. See [Calendars and Supply Routes → Time Zones](working-with/calendars-and-supply-routes.md#time-zones).

`functionalCurrency` is "the currency the agent keeps its books in: its own `preferredCurrency`, else the nearest one up its organization (a store's `owner`, a company's `parent`); null when none is set. Change it through `preferredCurrency`." Ask with `~with(functionalCurrency)`; a write to it answers `200` and changes nothing.

`attachments` holds files (below): documents attached to the agent, such as contracts or certificates. `/v1/agents/{id}/attachments`.

Every member of an `address` is optional; an address with only `countryCode` is a real address. See [Working with Customers → Addresses](working-with/customers.md#addresses).

`vatId` reads and writes the agent's home VAT registration (the one with no country); registrations in other countries live in `/v1/vat-registrations`. See [Working with VAT → VAT Registrations and `vatId`](working-with/vat.md#vat-registrations-and-vatid).

`customerRelations` and `supplierRelations` list established trade relationships only — the same objects `/v1/trade-relationships` returns, filtered to this agent's role. An agent configured to trade under a parent has none of its own; the relationship belongs to the parent. See [Resource Patterns → What the agent sub-collections contain](resource-patterns.md#what-the-agent-sub-collections-contain).

## Person-specific Members

```
givenName, familyName, fullName, personalNumber, gdprForgotten,
gdprExportData (a method: answers the export to a write of true)
```

A plain `GET` returns `identifiers`, `givenName`, `familyName`, `fullName` and `personalNumber`.

See [Working with Customers → GDPR Considerations](working-with/customers.md#gdpr-considerations).

## Company-specific Members

```
organizationNumber, parent, fiscalYearStart, gln (non-essential),
contactPersons (read-only, non-essential)
```

## Store-specific Members

```
owner, organizationNumber, openingHours, gln (non-essential),
fiscalYearStart (non-essential), contactPersons (read-only, non-essential)
```

A plain `GET` of a company or a store returns `identifiers` and `name`.

`gln` is the Global Location Number: 13 digits, the last a GS1 check digit; a code that is not valid is refused. `contactPersons` lists the organization's contact person relationships. See [Working with Customers → The GLN of a Company and a Store](working-with/customers.md#the-gln-of-a-company-and-a-store) and [→ Contact Persons](working-with/customers.md#contact-persons).

## Customer Group-specific Members

```
memberMoniker, owner, members
```

A customer group is a type of agent and reads with `"@type": "customer group"`; `members` are trade relationships. A plain `GET` of a customer group returns `identifiers`, `name`, `owner` and `memberMoniker`; `members` is asked for with `~with(members)`. See [Working with Customers → Customer Groups](working-with/customers.md#customer-groups).

---

## Product Node Members (inherited by product, category, family, group)

```
identifiers, name, assortmentOwners, assortmentContexts, gtin, plu, hidden,
createdBy, createdAt (non-essential; both read `null`), promotionTitle, promotionBanner, promotionDescription,
notesForPicking, labels, images, files (non-essential), categories, prices, xrefs, application,
globalNotes (non-essential), optionGroups (non-essential),
imageRelations (non-essential), discountRules (non-essential), tradeRestrictions (non-essential)
```

A plain `GET` of a category, a family or a group returns `identifiers` and `name`. `/v1/product-nodes` lists each node as its own type: a product there reads as a product does.

`xrefs` holds six lists of product nodes: `compatibles`, `alternatives`, `upsales`, `accessories`, `spareParts`, `replacements`. `globalNotes` is free text, the global notes of the back office. `optionGroups` is the choices offered when the node is sold, written as a whole list. `imageRelations` holds the `rank` and the `salesChannels` of each of the node's images. See [Working with Products](working-with/products.md#option-groups).

`files` holds the documents attached to the node, such as datasheets (the `file` type, below). `autoGtin` is a member of a product, a family and a group (a category has none); it reads the setting in effect (its own, else the nearest ancestor's) for getting a GTIN from the buyer's own GS1 series when an order is approved; written, the node's own setting, cleared with `null`. See [Working with Products → Getting a GTIN from your own series](working-with/products.md#getting-a-gtin-from-your-own-series).

## Product/Family/Group Members

```
vatClass (non-essential), vatClassSource (read-only, non-essential),
vatClassInferred (read-only, non-essential), instanceTypes (non-essential),
stockCountShortageTolerancePercentage, stockCountOverageTolerancePercentage,
stockCountShortageToleranceQuantity, stockCountOverageToleranceQuantity,
stockCountShortageToleranceValue, stockCountOverageToleranceValue,
stockCountHitMissTolerancePercentage, stockCountHitMissToleranceQuantity (all non-essential),
autoGtin, parentGroup, instanceType, members, ageRestriction, unit, hsCode, cnCode, taricCode,
defaultVatCode, maxDiscountPercentage, tracking (all non-essential)
```

`vatClassSource` is the group, family or product whose own class is the one in effect; `null` when no class applies. `instanceTypes` lists the node's instance types by type name, in order of name; `instanceType` is the first of them. The eight tolerances read the value in effect (the node's own, else the nearest ancestor's) and are written as the node's own. See [Working with Products → Setting Up a Product Group](working-with/products.md#setting-up-a-product-group).

`vatClass` reads the VAT class in effect, the node's own or the nearest ancestor's; written, it is the node's own class, cleared with `null`. Ask with `~with(vatClass)`. See [Working with VAT → Assigning VAT to Products](working-with/vat.md#assigning-vat-to-products).

## Product/Family Members

```
salesChannels, salesChannelRelations (non-essential), pickingInstructions (non-essential),
fireCategory ('FlammableGas', 'Aerosol', 'FlammableLiquid', 'CombustibleLiquid', 'Other') (non-essential),
brand, supplyRelations, hiddenInPos, hiddenInSeeker, hiddenInMatrix, standalone,
priceComparisonUnit, priceComparisonFactor, countryOfOrigin, dangerousGood (all non-essential)
```

`salesChannelRelations` holds one relation for each sales channel the node is assigned to, with its `publishingStatus` (`'Draft'`, `'Ready'`, `'Published'`, `'Unpublished'`). `pickingInstructions` reads the text in effect, the node's own or else its family's. A product **family** also carries `attributes` (non-essential): the values it holds for its variants. See [Working with Products → Publishing to a Sales Channel](working-with/products.md#publishing-to-a-sales-channel).

A product **family** also carries `status ('Active', 'Inactive', 'Pending')`, but **non-essential** —
unlike the essential `status` on a product below, it is absent from a default representation until
you ask for it with `~with(status)` or a `fields=` list.

## Product-specific Members

```
status ('Active', 'Inactive', 'Pending'), instanceProperties, keywords,
stockLevels, receiptText, signText,
vatRates (read-only, non-essential), attributes (non-essential),
netVolume, volumeUnit, netMass, massUnit (all non-essential),
stockEntries, stockAccounts, stockPlaceAccounts, instancesStock, nextArrival,
warning, walletProduct (all non-essential)
```

A plain `GET` returns `identifiers`, `name`, `gtin` and `status`. The product's stock members are `stockLevels`, `stockEntries`, `stockAccounts`, `stockPlaceAccounts` and `instancesStock`.

`instanceProperties` (non-essential) reads the properties of every instance type the product has, keyed by the plain property name, and is written with qualified keys (`SecurityTagged::armed`). `netVolume` and `netMass` are the net content of one unit, in `volumeUnit` (litres when unset) and `massUnit` (kilograms when unset). See [Working with Dangerous Goods](working-with/dangerous-goods.md#net-content-of-a-product).

`attributes` carries the product's values for the tenant-defined attributes of products, by qualified name (`Product::xSeason`); `null` clears one, attributes left out are untouched. See [Working with Products → Tenant-Defined Attributes](working-with/products.md#tenant-defined-attributes).

`vatRates` lists the treatment and percentage the product's class carries in each VAT area right now, one entry per area whose rules cover it.

`replenishment` (read-only, non-essential) is what the replenishment rules resolve to for the product at each store today, one element for each store: the policy, the forecast method, the safety stock, the stock ceiling and the curves, with the rule each comes from. Ask with `~with(replenishment)`, or read one store at `/v1/products/{id}/replenishment/{site}`. See [Replenishment → What Resolves for a Product at a Store](working-with/replenishment.md#what-resolves-for-a-product-at-a-store).

## Product Category Members

```
identifiers, members, childCategories
```

## Product Group Members

```
identifiers, name, parentGroup, members (computed), variantDimensions,
variantValues (non-essential), instanceType, ageRestriction,
receiptReturnDefaultReason (non-essential), propertyBindings (non-essential)
```
- Plus `vatClass`, `vatClassSource`, `instanceTypes` and the stock count tolerances (non-essential), above
- `receiptReturnDefaultReason` is the return reason preselected when a product of the group is returned against its receipt. `propertyBindings` lists the properties of products the group binds, each with `property`, `optionality` (`'Optional'`, `'Mandatory'`) and `defaultValue`; written as a whole list. Both are the group's own: a group below does not read them
- `variantValues` is on families too: the values variants (families: the families under the group) take in each dimension that takes its values from a list, as arrays of value keys by qualified name. Read, the lists in effect — its own, else the nearest group's. See [Working with Products → Product Families](working-with/products.md#product-families-variant-containers)

## Image Members

```
identifiers (key, external ids, url), name, contentUrl (read-only),
mediaType (read-only, non-essential), width (read-only, non-essential), height (read-only, non-essential),
data (write-only)
```

A plain `GET` returns `identifiers`, `name` and `contentUrl`.

`data` is the content, as a `data:` URL or base64 (JPEG, PNG, WebP, GIF, AVIF, TIFF or SVG, at most 20 MiB); `contentUrl` serves it, with `w`, `h` and `fit` to resize. Reached as `images` on a product node. Scopes `media:read` / `media:write`, beside the product's own scope. See [Working with Products → Images](working-with/products.md#images).

## File Members

```
identifiers (key, external ids, url), name, mediaType, contentUrl (read-only),
data (write-only), accessControl ('Public', 'Signed', 'Private') (non-essential),
expiresAt (non-essential), verified (non-essential), verifiedAt (read-only, non-essential),
verifiedBy (read-only, non-essential)
```

A plain `GET` returns `identifiers`, `name`, `mediaType` and `contentUrl`.

`verifiedBy` is "The user who last marked the document as verified; set by writing `verified`". It reads `null` without `users:read`.

Reached only as `files` on a product node and `attachments` on an agent; there is no `/v1/files`. A file that nothing holds any more is deleted. See [Working with Products → Files](working-with/products.md#files).

---

## VAT Class Members

```
identifiers, name, supplyKind ('Goods', 'Services') (non-essential), asService (non-essential)
```

`asService` names the VAT class that applies when goods of this class are supplied as a service; `null` clears it.

## VAT Area Members

```
identifiers, name, taxingCountry, timeZone (non-essential), euVatScope (non-essential)
```
- A VAT area's `timeZone` is a plain IANA string (`"Europe/Stockholm"`); an agent's `timeZone` is a reference to a `time zone`

## VAT Rule Members

```
identifiers, vatArea, vatClass, treatment ('Standard', 'ZeroRated', 'Exempt', 'OutsideScope'),
percentage, exemptionReason, from, to
```
- All but `to` are fixed at creation; `to` can only be moved earlier. See [Working with VAT → VAT Rules](working-with/vat.md#vat-rules)

## VAT Rate Default Members

```
identifiers, vatArea, percentage, vatClass
```

## VAT Registration Members

```
identifiers, holder, country, number
```
- `holder` is read back as the agent's database key; `country` is omitted on the home registration, which `agent.vatId` reads and writes

## Country Members (VAT)

```
vatArea (non-essential)
```

## Surcharge Rule Members

```
identifiers, name, products, currency, kind ('Fixed', 'Percentage'), amount, includesTax,
percentage, worthAtLeast, worthAtMost, reason, seller (non-essential), buyer (non-essential),
time (non-essential), items (non-essential), effects (non-essential), where (non-essential)
```
- `amount` is per unit for a `Fixed` rule, gross when `includesTax` is true; `percentage` is for a `Percentage` rule. See [Surcharge Rules](../guide/examples/surcharge-rules.md)

---

## Trade Order Node Members (inherited by trade order and trade order item)

```
status (read-only array), items (required on create),
supplierInstruction (read-only, non-essential),
requestedArrivalTime, confirmedArrivalTime, expectedDepartureTime, expectedArrivalTime,
underdeliveryPolicy, overdeliveryPolicy, paymentTerm, deliveryTerm (all non-essential)
```
- The four dates, the two delivery policies and the two terms are members of both an order and a row. A date or a policy written on the order is set on every row; a term is set on the rows that held the order's previous term; a row may be given its own. See [Working with Orders → The Four Dates](working-with/orders.md#the-four-dates) and [Policies, Terms and Contacts](working-with/orders.md#policies-terms-and-contacts)
- `supplierInstruction` is the supplier instruction the order took when it was created, on the order and on each of its rows; a write to it answers `200` and changes nothing. See [Working with Purchasing → Supplier Instructions](working-with/purchasing.md#supplier-instructions)

## Trade Order Members

```
identifiers, suppliersId, customersId, currency, customer, relationship,
supplier, sellers, buyers, timestamp, labels, reservedUntil, invoiceAddresses,
deliveryAddresses, totalAmount, balanceAmount, records, payments, shipments,
supplierNotifications, customerNotifications, createdBy, manualDiscounts, actions,
supplierContactPerson, customerContactPerson, carrier, projectReference,
exchangeRate, fixedExchangeRate, diningOption, storeTransfer,
totalAmountExclVat, totalDiscountAmountInclVat, totalDiscountAmountExclVat,
totalSurchargeAmountInclVat, totalSurchargeAmountExclVat,
matchingCustomerOrders, matchingSupplierOrders, costs, totalFreightAmount, totalDutyAmount,
pickingOrders, supplierConfirmed, receiverNotes, suppliersReference, customersReference,
suppliersInternalNotes, suppliersExternalNotes, customersInternalNotes, customersExternalNotes,
deliveryDiscrepancy (read-only), deliveries, returns
```
- Plus inherited: `status`, `items`, the four dates, the two delivery policies and the two terms
- A plain `GET` returns `identifiers`, `timestamp`, `supplier`, `customer`, `currency`, `invoiceAddresses`, `deliveryAddresses`, `items`, `status`, `totalAmount` and `balanceAmount`. Every other member is non-essential, among them `suppliersId`, `customersId`, `relationship`, `sellers`, `buyers`, `labels`, `reservedUntil`, `records`, `payments`, `shipments`, the notifications, `createdBy`, `manualDiscounts`, `actions`, `storeTransfer` and `diningOption`
- `timestamp`, `totalAmount`, `balanceAmount`, the other sums, the matching orders, `costs`, `totalFreightAmount`, `totalDutyAmount` and `deliveryDiscrepancy` are read-only. See [Working with Orders → Field Reference](working-with/orders.md#field-reference)

## Trade Order Item Members

```
identifiers, product, quantity, reservedUntil, classification, seller, buyer,
statusDetails, totalAmount, unitAmountInclVat, discountAmountInclVat,
unitAmountExclVat, vatPercentage, package, splitFrom, shipmentItems, instances,
manualDiscount, discountable,
suppliersInternalNotes, suppliersExternalNotes, customersInternalNotes,
customersExternalNotes, manufacturer,
sellerStock, buyerStock, deliveryAddresses, splitRoot, productInstances
```

A plain `GET` returns `identifiers`, `product`, `quantity`, `classification`, `totalAmount`, `unitAmountInclVat`, `discountAmountInclVat` and `vatPercentage`. Every other member is non-essential.

- Plus inherited: `status`, `items`, the four dates, the two delivery policies and the two terms
- `totalAmount`, `unitAmountInclVat`, `discountAmountInclVat`, `vatPercentage` and `splitFrom` are read-only
- The four notes and `manufacturer` are the row's own and non-essential; `discountable` is taken when the line is created

## Trade Record Members

```
identifiers, items, orders (non-essential), timestamp (non-essential),
user (read-only, non-essential)
```
- `items` and `orders` are read-only; `identifiers` and any registered dynamic properties are writable under `trade-records:write`
- See [Trade Records](trade-records.md#member-reference)

## Trade Record Item Members

```
identifiers, actions
```
- Read-only under both trade-record scopes

## Trade Record Item Action Members

```
type, quantity, amount, product (non-essential), currency (non-essential),
tradeOrderItemEffects (non-essential), return (non-essential)
```
- `type` is one of `Reserve`, `Unreserve`, `Commit`, `Fulfill`, `Cancel`, `CommitReturn`, `FulfillReturn`, `CancelReturn`
- `return` is present only on a `FulfillReturn`

## Trade Relationship Members

```
identifiers, supplierAgent, supplierContacts, primarySupplierContact,
customerAgent, customerContacts, primaryCustomerContact, supplierId, customerId,
defaultDeliveryTerm, defaultPaymentTerm, defaultCurrency, groups, intervalStart,
intervalEnd, acceptedMembershipTerms, acceptedPromotionalMaterial, creditAllowed,
supplierIsManufacturer, defaultSupplierInstruction (non-essential),
supplierStatus, customerStatus, creditApproved, customersDescription,
suppliersDescription, customersNotes, suppliersNotes, underdeliveryPolicy,
overdeliveryPolicy (the nine non-essential), subRelationships (read-only, non-essential),
labels, minimumOrderValue, projectReferences, echo, actions (all non-essential)
```

A plain `GET` returns `identifiers`, `supplierAgent` and `customerAgent`.

`supplierStatus` and `customerStatus` are `Active`, `Inactive` or `Pending`; `underdeliveryPolicy` is `LeaveOpen` or `Cancel` and `overdeliveryPolicy` is `Accept`, `Warn` or `Reject`, and a new order copies both. See [Working with Customers → Statuses, Credit Approval, Texts and Delivery Policies](working-with/customers.md#statuses-credit-approval-texts-and-delivery-policies).

`defaultSupplierInstruction` is a reference to a supplier instruction: "The supplier instruction pre-selected on new purchase orders in the trade relationship". `null` clears it. See [Working with Purchasing → Supplier Instructions](working-with/purchasing.md#supplier-instructions).

`supplierIsManufacturer` (boolean): "Indicates if the supplier manufactures for the customer, e.g. a factory that a supplier uses. Such a supplier is listed among the customer's manufacturers (Fabriker), and changes to the link are logged in the activity history of both." See [Working with Assortments → Suppliers and Manufacturers as Owners](working-with/assortments.md#suppliers-and-manufacturers-as-owners).

## Buyer Sub Trade Relationship Members

```
identifiers, parent, customerAgent, customerId, deliveryAddress
```

`/v1/buyer-sub-trade-relationships`, and `subRelationships` of a trade relationship. See [Working with Customers → Buyer Sub Trade Relationships](working-with/customers.md#buyer-sub-trade-relationships).

## Contact Person Relationship Members

```
identifiers, organization, contactPerson, title, description, primary
```

`/v1/contact-person-relationships`, and `contactPersons` of a company and a store. See [Working with Customers → Contact Persons](working-with/customers.md#contact-persons).

## Manufacturer Relationship Members

```
identifiers, manufacturerId, monitor, manufacturer, manufacturerStatus,
intervalStart, intervalEnd, monitorsDescription, labels
```

## Certification Standard Members

```
identifiers, name
```

## Certification Members

```
identifiers, certifiedEntity, certificationStandard, certifyingBody,
validFrom, validTo, status (read-only)
```

## Site Audit Members

```
identifiers, audited, auditor, timestamp, outcome ('Pass', 'ConditionalPass', 'Fail'),
correctiveActions
```

`/v1/manufacturer-relationships`, `/v1/certification-standards`, `/v1/certifications` and `/v1/site-audits`: see [Supplier Compliance](working-with/supplier-compliance.md).

---

## Receipt Members

```
identifiers (receiptID), ordinal (read-only), prefix (read-only), currencyCode (read-only),
seller, buyer, relationship, user, device, posTerminal, timestamp (read-only, essential),
type ('Sale', 'Return', 'Mixed', 'Other') (non-essential),
items, labels, totalAmount (read-only), totalTaxAmount (read-only), totalDiscountAmount (read-only),
roundingAmount (read-only), totalPayableAmount (read-only), totalPaidAmount (read-only),
totalExternalSettlementsAmount (read-only), externalSettlements (read-only), vatGroups (read-only),
payments (read-only), orders (read-only, non-essential),
checkoutId, diningOption, surcharges, totalAmountInclVat, totalAmountExclVat, totalVatAmount,
totalDiscountAmountExclVat, totalDiscountAmountInclVat, walletIssuanceLines, couponUses, related,
checkoutSiblings, siteName, buyerName, userName, posTerminalName, deviceName, projectReference,
manualNotes, deliveryMediums, lastPrintError
```

A plain `GET` returns `identifiers`, `checkoutId` (on a receipt a till made; an imported receipt, or a till receipt written before receipts carried the member, has no such key), `seller`, `buyer`, `timestamp`, `totalAmount`, `roundingAmount`, `items`, `payments` and `externalSettlements`. Every other member is non-essential, among them `ordinal`, `prefix`, `currencyCode`, `relationship`, `user`, `device`, `posTerminal`, `labels`, `totalTaxAmount`, `totalDiscountAmount`, `totalPayableAmount`, `totalPaidAmount`, `totalExternalSettlementsAmount` and `vatGroups`.

## Receipt Item Members

```
type ('Sale', 'Return', 'Other') (non-essential),
description (read-only), product, instances, quantity (read-only), unitAmount (read-only),
discounts, taxAmount (read-only), salesAmount (read-only), totalAmount (read-only),
discountAmount (read-only), vatAmount (read-only), vatPercentage (read-only),
discountPercentage (read-only), currencyCode (read-only), manualNotes (read-only),
unitAmountExclVat (read-only, non-essential), unitAmountInclVat (read-only, non-essential),
unitAmountAfterDiscountInclVat (read-only, non-essential),
vatArea (read-only, non-essential), vatTreatment (read-only, non-essential),
vatExemptionReason (read-only, non-essential), supplyKind (read-only, non-essential),
receipt (read-only, non-essential), related (read-only, non-essential),
orderItems (read-only, non-essential),
receiptText, package, packageQuantity, packageUnitAmount, surchargeAmount,
identifiers, productInstances, surcharges, the other amounts ending in InclVat and ExclVat,
returnReason, returnReasonName, returnNotes, restock, returnInternalNotes, manualReturn,
productName, articleNumber, discountReasonName, manualDiscountReasonName, manualWeight,
parentItem, option (from identifiers on: non-essential)
```

A plain `GET` returns `description`, `receiptText`, `product`, `quantity`, `unitAmount`, `salesAmount`, `taxAmount`, `discountAmount`, `surchargeAmount`, `totalAmount`, `vatPercentage` and `discountPercentage`, and `package`, `packageQuantity` and `packageUnitAmount` on a line sold as a package. Every other member is non-essential, `instances`, `discounts`, `vatAmount`, `currencyCode` and `manualNotes` among them.

`vatArea`, `vatTreatment`, `vatExemptionReason` and `supplyKind` record what the line was taxed by. The receipt's `vatGroups` are keyed by area, treatment, percentage and exemption reason. See [Working with VAT → VAT in Receipts and Z Reports](working-with/vat.md#vat-in-receipts-and-z-reports).

`unitAmountExclVat` / `unitAmountInclVat` are the VAT-explicit unit prices, mirroring the pair on
`trade order item`. Both are read-only here; on an order item `unitAmountExclVat` is written and
`unitAmountInclVat` is read-only. `unitAmountExclVat` is the same number as the essential
`unitAmount`. See [Receipts → Item Unit Amounts](receipts.md#item-unit-amounts-vat-explicit).

`unitAmountAfterDiscountInclVat` is the *net* unit price including VAT — `totalAmount / quantity`,
i.e. what was actually charged per unit, where the three above are pre-discount list prices. Use it
to price part of a line (a per-unit return credit). See
[Receipts → The net unit price](receipts.md#the-net-unit-price-unitamountafterdiscountinclvat).

`receipt` names the receipt that **owns** the item — for lines reached through `related` that is the
*other* receipt, not the one you navigated from, and it is `null` for lines recorded outside any
receipt. See [Receipts → Item → Receipt Navigation](receipts.md#item-to-receipt-navigation-the-receipt-backlink).

`orderItems` is a `trade order item[]` naming the order lines this receipt line settles — the per-line
counterpart of the receipt-level `orders`. Under a scope that reads orders a walk-in line of a till
receipt reads one order item too, the line of the till's own order (`Fulfilled`, without an order
number); under a key that does not read orders it reads `[]`. See
[Receipts → Item → Order Navigation](receipts.md#item-to-order-navigation-the-orderitems-member).

---

## Price Members

```
identifiers, sellers, buyers, products, amount, includesTax, open, currency, from, to,
period (read-only, non-essential), changeReason (write-only)
```

A plain `GET` returns `identifiers`, `sellers`, `buyers`, `amount`, `includesTax` and `currency`, and `from` and `to` when they are set.

`includesTax` (boolean, default `false`, essential) says whether `amount` is gross. See [Working with Prices → Prices That Include VAT](working-with/prices.md#prices-that-include-vat).

`from` and `to` are in a plain read only when they are set. `period` is the period, season or campaign whose sales window the price is valid in, `null` for a price with a validity period of its own. `changeReason` is a reference to one of `/v1/price-change-reasons`, sent beside a change and never read back. See [Working with Prices → The Period of a Price](working-with/prices.md#the-period-of-a-price) and [Reasons for a Price Change](working-with/prices.md#reasons-for-a-price-change).

## Price Change Reason Members

```
identifiers, name, active
```

## Period Members (period, season, campaign)

```
identifiers, name, node, purchaseWindow, salesWindow, products (non-essential),
subperiods (non-essential), responsibles (non-essential), salesPrices (non-essential),
purchasePrices (read-only, non-essential)
```

A trade order and each of its rows read the periods they fall in, in `supplierPeriods` and `customerPeriods` (read-only, non-essential). See [Resource Patterns → Periods, Seasons and Campaigns](resource-patterns.md#periods-seasons-and-campaigns).

## Discount Rule Members

```
identifiers, name, seller, buyer, time, currency, items, itemOrder, where, effects, status,
reason, phase, includesTax, ignoresProductMaxDiscount, includesAllCurrencies, timeOfDay,
daysOfWeek, daysOfMonth, labels, coupon, errors (read-only), warnings (read-only), actions,
ageRestriction (non-essential)
```

See [Discount Rules → Discount Rule Anatomy](../guide/examples/discount-rules.md#discount-rule-anatomy). A discount reason has `identifiers`, `name`, `active` and `applicableProductGroups`; a manual discount reads `cappedByProductMaxDiscount` (read-only).

## Exchange Rate Members

```
fx pair: identifiers, base, quote
fx rate: identifiers, pair, entity, rate, effectiveFrom
```

A plain `GET` of an fx pair returns `identifiers`. `base` and `quote` are written and cannot be read back: `~with(base,quote)` reads both as `null`. A plain `GET` of an fx rate returns all five members.

A trade order reads and writes `exchangeRate` and `fixedExchangeRate` (non-essential); a return has `exchangeRate`. See [Exchange Rates](working-with/exchange-rates.md).

## Stock Place Members

```
identifiers, name, code, parent, placeType, children, effectiveAddress (read-only), labels, owner,
entries, transactions, transactionItems
```

A plain `GET` returns `identifiers`, `name`, `code` and `parent`.

## Assortment Context Members

```
owner (agent), articleNumber, primarySupplier (company, non-essential), discontinued (non-essential),
receiptPaper ('Thermal', 'Plain') (non-essential), primaryManufacturer (company, non-essential)
```

`receiptPaper` is the receipt paper that sales of the node are printed on in this assortment; `null` when the context sets none. `primaryManufacturer` is the owner's primary manufacturer of the node, on the context of a product or a family only.

A context with only `owner` puts the node in that owner's assortment. `primarySupplier` is who the owner buys the node from; on a context owned by one of your suppliers it is the factory that supplier makes it at. `~with(assortmentContexts~with(primarySupplier))` on the product includes it. See [Working with Assortments](working-with/assortments.md#editing-a-context).

## User Members

```
identifiers, agent, localCredentials, retailCredentials, bankIDCredentials,
mobileCredentials, entraIdCredentials, oauth2Clients, apikeyCredentials,
pinCredentials (non-essential), scanTokenCredentials (non-essential),
oidcGenericCredentials (non-essential), roleAssignments (non-essential), inactive (non-essential),
hidden (non-essential), labels (non-essential), config (non-essential),
posMode (non-essential)
```

A user has **no `name` member** — the display name comes from the linked `agent`. `identifiers.userId` is given by the server (`U00001`, …) unless the body that makes the user names one as the first identifier in `identifiers`; on a user that exists it cannot be changed ([Users](users.md#identifiersuserid-is-assigned-by-the-system)).

The non-essential members are absent from a plain `GET`; ask for them with `~with(...)` or `~withAll`. `roleAssignments` is the one that misleads — a plain read of a fully provisioned user shows no roles at all. See [Users → Members](users.md#members) and [gotcha 34](common-gotchas.md#34-roleassignments-is-missing-from-the-default-user-representation).

## User Role Members

```
identifiers (userRoleID), name, permissions (non-essential)
```

`permissions` holds user-permission **objects** (`{"identifiers": {"permissionName": "…"}}`), not strings. There is no `description` member. See [Roles, Permissions and Assignments](user-roles.md).

## User Role Assignment Members

```
identifiers, role, node
```

`node` is the agent (usually a store or company) the role applies at; omit it for an assignment that is not tied to one. The subject — which user is granted the role — comes from the path you create it under, `/v1/users/{id}/roleAssignments`.
