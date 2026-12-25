# From a Family to Its Variants

Load a product that comes in several colours and sizes without posting each variant yourself: define the dimensions once, describe the family, and let CommerceOS make one product for each combination. At the end the family Tee has seven variants, each with a name and an article number made from the family and its values, your own SKU as an identifier, a GTIN from your GS1 series, and the instance types of its product group.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Products & Catalog Examples](./products.md) | [Working with Products](../../reference/working-with/products.md)

---

## Before You Start

| To do this | The credential needs |
|---|---|
| Define properties and write the values of their lists (steps 1 and 2) | `elements`. There is no read scope for elements: a key without `elements` gets `404` at `/v1/elements` |
| Create the group and the family, make the variants, write identifiers and attributes, register the series and issue GTINs (steps 3 to 9) | `products:write` |

`write:api` carries everything on this page. Steps 4 and 7 name a company as an owner: a key that is to do the same without `write:api` also needs `supply-chains:read`, the scope under which it reads that company. Without it both requests answer `200` all the same: the family is stored with its owner and the answer does not show the owner, and the series is stored without an `owner`.

**What must exist:**

| What | In the examples |
|---|---|
| The company whose assortment the family goes into. The key is bound to it: the key's `node` is this company | `com.example.companyId=COMPANY-A` |
| A GS1 company prefix of your own, for step 7 | `7350022` |

The names of properties are the tenant's: `Product::xColour` is one property for every product of the tenant. Read `GET /v1/elements/properties/Product::xColour` first. `null` means the name is free.

---

## What Makes a Variant

A variant is a product in a product family. The family says in which dimensions its variants differ and which values each dimension takes, and everything a made variant carries comes from four places:

| On the variant | Comes from | Step |
|---|---|---|
| Its value in each dimension, in `attributes` | The family's `variantDimensions` and `variantValues` | [4](#step-4-create-the-family), [5](#step-5-make-the-variants) |
| `name` | The family's name, then the title of each value in the language of the key's user (the user's preferred language, else the tenant's default). A value without a title there gives its key | [2](#step-2-give-the-values-codes-and-titles) |
| `articleNumber` in each assortment | The family's article number, then the code of each value. A value without a code gives its key | [2](#step-2-give-the-values-codes-and-titles) |
| The other `attributes` | The family's `attributes` | [4](#step-4-create-the-family), [9](#step-9-change-an-attribute-for-the-whole-family) |
| `instanceTypes` | The product group the family is in | [3](#step-3-the-group-and-its-instance-types) |
| `gtin` | A GS1 series of your organization | [7](#step-7-the-gtins), [8](#step-8-later-variants-get-their-gtin-when-they-are-made) |

The order of the steps follows from the table: codes and titles are read when a variant is made, so they are set before the family makes any.

---

## Step 1: Define the Dimensions

A dimension is a property of products that takes its values from a list. Define one with a `PUT` at its id, `Product::x<Name>`. The values are keys: the texts your feed sends for a colour or a size.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xColour" \
  -H "Content-Type: application/json" \
  -d '{ "objectType": "UserDefinedEnum", "values": ["navy", "offwhite"],
        "title": { "en-US": "Colour", "sv-SE": "Färg" } }'

curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xSize" \
  -H "Content-Type: application/json" \
  -d '{ "objectType": "UserDefinedEnum", "values": ["S", "M", "L"],
        "title": { "en-US": "Size", "sv-SE": "Storlek" } }'
```

Both answer `200`. The material is the same for every variant, so it is no dimension: it is a free-text property, which the family fills in for its variants in step 4. A `POST` to the collection defines a property too, with the id as `identifiers.elemId`:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/elements/properties" \
  -H "Content-Type: application/json" \
  -d '[{ "identifiers": { "elemId": "Product::xMaterial" }, "objectType": "String",
         "title": { "en-US": "Material", "sv-SE": "Material" } }]'
```

Response `200`. Read a property back with the type it is declared on and the type of its value:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xColour~with(subjectType,objectType)"
```

Response `200`:

```json
{ "@type": "property",
  "identifiers": { "@type": "element identifiers", "elemId": "Product::xColour" },
  "name": "xColour",
  "title": { "@type": "localized text", "en-US": "Colour", "sv-SE": "Färg" },
  "published": true,
  "subjectType": "Product",
  "objectType": "xColourEnum" }
```

`objectType` names the list the property got: `xColourEnum`, and `xSizeEnum` for the size. Step 2 writes to them. `Product::xMaterial` reads `"objectType": "String"`.

Only `PUT` and `POST` define a property. A `PATCH` at an id that names no property answers `404` `The requested resource was not found.` and defines nothing. The rules for the name and the other refusals are in [Working with Products → Defining a property](../../reference/working-with/products.md#defining-a-property).

---

## Step 2: Give the Values Codes and Titles

The values of a list live on the list's type, `/v1/elements/types/<name>Enum`. Each value has a `code`, a short text for identifiers made from the value, and a `title` per language. The family uses both when it makes a variant: the title in the variant's name, the code in its article number.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/elements/types/xColourEnum" \
  -H "Content-Type: application/json" \
  -d '{ "enum": {
        "navy":     { "code": "NV", "title": { "en-US": "Navy", "sv-SE": "Navy" } },
        "offwhite": { "code": "OW", "title": { "en-US": "Off-white", "sv-SE": "Off-white" } } } }'
```

Response `200`. Read the list:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/types/xColourEnum~just(values,enum)"
```

Response `200`:

```json
{ "@type": "type",
  "values": ["navy", "offwhite"],
  "enum": { "@type": "enum type value map",
    "navy":     { "@type": "enum type value",
                  "title": { "@type": "localized text", "en-US": "Navy", "sv-SE": "Navy" }, "code": "NV" },
    "offwhite": { "@type": "enum type value",
                  "title": { "@type": "localized text", "en-US": "Off-white", "sv-SE": "Off-white" }, "code": "OW" } } }
```

Give a value its title in every language the tenant uses: a variant's name takes the title in the language of the key's user (the user's preferred language, else the tenant's default), or the value's key when it has no title there. The sizes get neither a code nor a title here: `S`, `M` and `L` are what the name and the article number should say, and a value's key stands in for both. `xSizeEnum` reads `"S": { "title": {} }` for each of them.

A code is distinct within its list. Writing `"NV"` to `offwhite` as well answers `400` `Another value already has the code NV.`

---

## Step 3: The Group and Its Instance Types

The instance types say how the products behave: here the shirts are physical goods that carry a security tag. Set them once on the product group, and every family and product made below it has them.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-groups" \
  -H "Content-Type: application/json" \
  -d '[{ "identifiers": { "com.example.groupId": "TOPS" }, "name": "Tops",
         "instanceTypes": ["SecurityTagged", "PhysicalObject"] }]'
```

Response `200`:

```json
[ { "@type": "product group",
    "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.groupId": "TOPS" },
    "name": "Tops",
    "instanceTypes": ["PhysicalObject", "SecurityTagged"] } ]
```

The list reads in order of name, and `instanceType` is the first of it:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=TOPS~just(instanceTypes,instanceType)"
```

Response `200`:

```json
{ "@type": "product group", "instanceTypes": ["PhysicalObject", "SecurityTagged"], "instanceType": "PhysicalObject" }
```

Neither member is in the default body of a group. A name no type has answers `400` `Type '<name>' not found.` What else a group passes down is in [Working with Products → Setting Up a Product Group](../../reference/working-with/products.md#setting-up-a-product-group).

---

## Step 4: Create the Family

The family names its dimensions, the values it comes in, what every variant has in common, and its article number in the company's assortment.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-families" \
  -H "Content-Type: application/json" \
  -d '[{ "identifiers": { "com.example.familyId": "TEE" },
         "name": "Tee",
         "parentGroup": { "identifiers": { "com.example.groupId": "TOPS" } },
         "variantDimensions": "Product::xColour, Product::xSize",
         "variantValues": { "Product::xColour": ["navy", "offwhite"], "Product::xSize": ["S", "M", "L"] },
         "attributes": { "Product::xMaterial": "Cotton" },
         "assortmentOwners": [],
         "assortmentContexts": [{ "owner": { "identifiers": { "com.example.companyId": "COMPANY-A" } },
                                  "articleNumber": "TEE-1" }] }]'
```

Response `200`:

```json
[ { "@type": "product family",
    "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.familyId": "TEE" },
    "name": "Tee",
    "assortmentOwners": [ { "@type": "company", "identifiers": { …, "com.example.companyId": "COMPANY-A" } } ],
    "assortmentContexts": [ { "@type": "assortment context",
                              "owner": { "@type": "company", "identifiers": { …, "com.example.companyId": "COMPANY-A" } },
                              "articleNumber": "TEE-1" } ],
    "parentGroup": { "@type": "product group", "identifiers": { …, "com.example.groupId": "TOPS" }, "name": "Tops" },
    "variantDimensions": "Product::xColour, Product::xSize",
    "variantValues": { "Product::xColour": ["navy", "offwhite"], "Product::xSize": ["S", "M", "L"] },
    "attributes": { "Product::xMaterial": "Cotton" } } ]
```

- `variantDimensions` is one text, the qualified names separated by a comma and a space. The variants are named and numbered in this order: colour, then size.
- `variantValues` holds keys of the lists' values. The family comes in these, whatever else the lists hold.
- `assortmentOwners: []` with one context puts the family in the assortment of `COMPANY-A` and nowhere else: see [Working with Assortments](../../reference/working-with/assortments.md).

The family has no instance types of its own and reads the group's:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE~just(instanceTypes,variantValues,attributes)"
```

Response `200`:

```json
{ "@type": "product family",
  "instanceTypes": ["PhysicalObject", "SecurityTagged"],
  "variantValues": { "Product::xColour": ["navy", "offwhite"], "Product::xSize": ["S", "M", "L"] },
  "attributes": { "Product::xMaterial": "Cotton" } }
```

What the family refuses here, all `400`:

| Request | `details` |
|---|---|
| A dimension no property has | `Property 'Product::xCut' not found.` |
| `variantValues` for a property that is free text | `Property 'Product::xMaterial' does not take its values from a list.` |
| A dimension of the family among its `attributes` | `Attribute 'Product::xColour' not found.` |

---

## Step 5: Make the Variants

One call makes a product for every combination of the family's values that has none yet. The body is an empty object.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE/ensureVariants" \
  -H "Content-Type: application/json" \
  -d '{}'
```

Response `200`: the six variants it made.

```json
{ "@type": "product family variant ensurer results",
  "variants": [
    { "@type": "product", "identifiers": { "@type": "common identifiers", "key": "<key>" }, "name": "Tee Navy S", "gtin": [], "status": "Active" },
    { "@type": "product", "identifiers": { … }, "name": "Tee Navy M", "gtin": [], "status": "Active" },
    { "@type": "product", "identifiers": { … }, "name": "Tee Navy L", "gtin": [], "status": "Active" },
    { "@type": "product", "identifiers": { … }, "name": "Tee Off-white S", "gtin": [], "status": "Active" },
    { "@type": "product", "identifiers": { … }, "name": "Tee Off-white M", "gtin": [], "status": "Active" },
    { "@type": "product", "identifiers": { … }, "name": "Tee Off-white L", "gtin": [], "status": "Active" } ] }
```

Each name is the family's name and the titles of step 2 in the language of the key's user (the user's preferred language, else the tenant's default), with the key where a value has no title there. Read what else a variant got:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE/variants~just(name,attributes,instanceTypes,assortmentContexts~just(articleNumber))"
```

Response `200`, the first of six shown:

```jsonc
[ { "@type": "product",
    "name": "Tee Navy S",
    "attributes": { "Product::xColour": "navy", "Product::xMaterial": "Cotton", "Product::xSize": "S" },
    "instanceTypes": ["PhysicalObject", "SecurityTagged"],
    "assortmentContexts": [ { "@type": "assortment context", "articleNumber": "TEE-1-NV-S" } ] },
  … ]
```

The article numbers are `TEE-1-NV-S`, `TEE-1-NV-M`, `TEE-1-NV-L`, `TEE-1-OW-S`, `TEE-1-OW-M` and `TEE-1-OW-L`: the family's number, the colour's code and the size's key. Each variant holds its two values and the family's material in `attributes`, and took the group's instance types as its own.

**The call answers what it made.** Send it again and nothing is missing:

```json
{ "@type": "product family variant ensurer results", "variants": [] }
```

So the call is safe to repeat, and a repeat does not tell you which variants there are. Step 8 shows the form that does.

A family without `variantDimensions` answers `400` `The family has no variant dimensions.`, and a family that does not exist `404`.

---

## Step 6: Put Your SKUs on the Variants

The variants have a `key` and no identifier of yours. Name each one by its values in the family's `variants` list: an entry that carries a value for every dimension in `attributes` is the variant with those values, and that variant takes the entry's identifiers.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE" \
  -H "Content-Type: application/json" \
  -d '{ "variants": [
    { "identifiers": { "com.example.sku": "TEE-NAVY-S" },     "attributes": { "Product::xColour": "navy",     "Product::xSize": "S" } },
    { "identifiers": { "com.example.sku": "TEE-NAVY-M" },     "attributes": { "Product::xColour": "navy",     "Product::xSize": "M" } },
    { "identifiers": { "com.example.sku": "TEE-NAVY-L" },     "attributes": { "Product::xColour": "navy",     "Product::xSize": "L" } },
    { "identifiers": { "com.example.sku": "TEE-OFFWHITE-S" }, "attributes": { "Product::xColour": "offwhite", "Product::xSize": "S" } },
    { "identifiers": { "com.example.sku": "TEE-OFFWHITE-M" }, "attributes": { "Product::xColour": "offwhite", "Product::xSize": "M" } },
    { "identifiers": { "com.example.sku": "TEE-OFFWHITE-L" }, "attributes": { "Product::xColour": "offwhite", "Product::xSize": "L" } } ] }'
```

Response `200`: the family with its variants. The keys are those of step 5: no product was made.

```jsonc
{ "@type": "product family",
  "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.familyId": "TEE" },
  "name": "Tee",
  "variants": [
    { "@type": "product", "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.sku": "TEE-NAVY-S" },
      "name": "Tee Navy S", "gtin": [], "status": "Active" },
    { "@type": "product", "identifiers": { …, "com.example.sku": "TEE-NAVY-M" }, "name": "Tee Navy M", "gtin": [], "status": "Active" },
    … ] }
```

From here every variant is addressed as any product: `GET /v1/products/com.example.sku=TEE-OFFWHITE-M` answers `Tee Off-white M`.

A combination the family has no variant for is made by the same entry, so steps 5 and 6 can be one request for a family you load with your own SKUs from the start. A variant made this way gets no GTIN, whatever `autoGtin` says: only `ensureVariants` gives a new variant one at once, and only under a key whose node has the owner of the series as its assortment owner (step 8), so give these theirs in step 7. An entry with a `name` keeps that name instead of the made one.

Another identifier for a variant that has an external identifier is refused, in the same namespace or in a new one. Sending `com.example.sku` `TEE-NAVY-SMALL` for navy and `S` answers `400`, and so does `com.example.ean` for it. A second identifier is added by addressing the variant as a product: `PATCH /v1/products/com.example.sku=TEE-NAVY-S` with `{"identifiers": {"com.example.ean": "…"}}`.

```json
{ "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "The family already has a variant with these values: 'Tee Navy S'." }
```

---

## Step 7: The GTINs

The variants were made with `"gtin": []`. GTINs come from a GS1 series: your GS1 company prefix and the range of numbers you hold under it, registered once and owned by your company, the one the key is bound to.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/gs1-series" \
  -H "Content-Type: application/json" \
  -d '[{ "identifiers": { "com.example.seriesId": "main-gtin13" },
         "name": "Main GTIN-13 series",
         "owner": { "identifiers": { "com.example.companyId": "COMPANY-A" } },
         "codeType": "GTIN13", "prefix": "7350022", "seriesStart": 1, "seriesEnd": 99999 }]'
```

Response `200`:

```json
[ { "@type": "gs1 series",
    "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.seriesId": "main-gtin13" },
    "name": "Main GTIN-13 series",
    "owner": { "@type": "company", "identifiers": { …, "com.example.companyId": "COMPANY-A" } },
    "codeType": "GTIN13", "prefix": "7350022", "seriesStart": 1, "seriesEnd": 99999,
    "offset": 0, "alertThreshold": "0", "capacity": 99999, "remaining": 99999, "exhausted": false,
    "nextCode": "7350022000018" } ]
```

The action `issueTo` of the series gives its next code to each product it is handed that has none. It is called under a key whose node has the company that owns the series as its assortment owner: the company itself, or a store that follows it:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/gs1-series/com.example.seriesId=main-gtin13" \
  -H "Content-Type: application/json" \
  -d '{ "actions": { "issueTo": { "products": [
    { "identifiers": { "com.example.sku": "TEE-NAVY-S" } },
    { "identifiers": { "com.example.sku": "TEE-NAVY-M" } },
    { "identifiers": { "com.example.sku": "TEE-NAVY-L" } },
    { "identifiers": { "com.example.sku": "TEE-OFFWHITE-S" } },
    { "identifiers": { "com.example.sku": "TEE-OFFWHITE-M" } },
    { "identifiers": { "com.example.sku": "TEE-OFFWHITE-L" } } ] } } }'
```

Response `200`: the series, six codes further on.

```json
{ "@type": "gs1 series", …,
  "offset": 6, "alertThreshold": "0", "capacity": 99999, "remaining": 99993, "exhausted": false,
  "nextCode": "7350022000070",
  "actions": { "@type": "gs1 series actions" } }
```

The answer does not list the codes. Read them on the variants:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE/variants~just(name,gtin)"
```

Response `200`:

```json
[ { "@type": "product", "name": "Tee Navy S", "gtin": ["7350022000018"] },
  { "@type": "product", "name": "Tee Navy M", "gtin": ["7350022000025"] },
  { "@type": "product", "name": "Tee Navy L", "gtin": ["7350022000032"] },
  { "@type": "product", "name": "Tee Off-white S", "gtin": ["7350022000049"] },
  { "@type": "product", "name": "Tee Off-white M", "gtin": ["7350022000056"] },
  { "@type": "product", "name": "Tee Off-white L", "gtin": ["7350022000063"] } ]
```

The codes go out in the order the products are named. A product that has a GTIN is left out, so the request is safe to send again: a second `issueTo` for `TEE-NAVY-S` answers `200` with the series at `"offset": 6`, and the product keeps `7350022000018`.

What `issueTo` refuses here, `400` unless said:

| Request | `details` |
|---|---|
| An empty `products` | `issueTo requires at least one product.` |
| An entry that names no product | `Each product must reference exactly one existing product node.` |
| The group among `products` | `A GTIN is issued to a product, a product family or a package: 'Tops' is none of these.` |
| A key whose node has another assortment owner than the owner of the series: a store or a company that uses its own assortment | `409` `This GS1 series belongs to another organization.` |

The other refusals, and the call that hands out codes without attaching them, are in [Working with Products → Codes on request](../../reference/working-with/products.md#codes-on-request).

---

## Step 8: Later Variants Get Their GTIN When They Are Made

With `autoGtin` on the family, a variant the family makes takes the next code of the series at once, when the assortment owner of the key's `node` is the company that owns the series: the node itself when it uses its own assortment, else the owner it follows (see [Assortments → How a Store Finds Its Assortment](../../reference/working-with/assortments.md#how-a-store-finds-its-assortment)). A key on a store that follows the company acts as the company. A key without a `node`, or on a store that uses its own assortment, makes the variant without a GTIN. The setting holds for the family and the products in it.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE" \
  -H "Content-Type: application/json" \
  -d '{ "autoGtin": true }'
```

Response `200`, with `"autoGtin": true` in the body. The member is not in the default body: read it at `…/autoGtin`.

The navy shirt is to come in XL too. This time the body of `ensureVariants` names the combinations, each a value for every dimension by the dimension's qualified name:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE/ensureVariants" \
  -H "Content-Type: application/json" \
  -d '{ "variants": [
        { "Product::xColour": "navy", "Product::xSize": "L" },
        { "Product::xColour": "navy", "Product::xSize": "XL" } ] }'
```

Response `200`: one variant for each combination, in the order sent. The first was there, the second is made by the call and has its GTIN.

```json
{ "@type": "product family variant ensurer results",
  "variants": [
    { "@type": "product", "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.sku": "TEE-NAVY-L" },
      "name": "Tee Navy L", "gtin": ["7350022000032"], "status": "Active" },
    { "@type": "product", "identifiers": { "@type": "common identifiers", "key": "<key>" },
      "name": "Tee Navy XL", "gtin": ["7350022000070"], "status": "Active" } ] }
```

This is the form to use when you need the variants back, made or not: a sync that sends its combinations gets each one's product in the same position.

`XL` was not a value of the size list. The call added it: `xSizeEnum` reads `"values": ["S", "M", "L", "XL"]` afterwards, and the new variant has the article number `TEE-1-NV-XL`. The family's `variantValues` are as they were, with three sizes, so a later `{}` call does not make an off-white XL. Give the new variant its SKU as in step 6.

What the call refuses, all `400`:

| Request | `details` |
|---|---|
| A combination without a value for a dimension, or a dimension named without `Product::` | `Each combination needs a value for 'Product::xColour', 'Product::xSize'.` |
| An empty value | `A value of property 'Product::xSize' must be a non-empty string.` |
| `variants` that is not an array | `'variants' must be an array of combinations of values.` |
| More variants to make than the series has codes left | `Could not make the variants. The GS1 series cannot issue that many codes.` No variant is made |

---

## Step 9: Change an Attribute for the Whole Family

The family holds the material for its variants. Write it on the family, and every variant that still has the family's value follows.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE" \
  -H "Content-Type: application/json" \
  -d '{ "attributes": { "Product::xMaterial": "Organic cotton" } }'
```

Response `200`:

```json
{ "@type": "product family",
  "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.familyId": "TEE" },
  "name": "Tee",
  "attributes": { "Product::xMaterial": "Organic cotton" } }
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=TEE/variants~just(name,attributes)"
```

Response `200`, the first and the last of seven shown:

```jsonc
[ { "@type": "product", "name": "Tee Navy S",
    "attributes": { "Product::xColour": "navy", "Product::xMaterial": "Organic cotton", "Product::xSize": "S" } },
  …,
  { "@type": "product", "name": "Tee Navy XL",
    "attributes": { "Product::xColour": "navy", "Product::xMaterial": "Organic cotton", "Product::xSize": "XL" } } ]
```

All seven read `Organic cotton`. A variant that has been given a material of its own keeps it: see [Working with Products → A family's attributes](../../reference/working-with/products.md#a-familys-attributes).

The family is loaded. Its variants are products like any other: they take prices, stock and labels by their SKU.

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The seven variants, each with its SKU and its GTIN (steps 5 to 8). `Tee Navy XL` has a SKU only if you gave it one | Cannot be removed through the API. A `DELETE` of a product answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the product is unchanged: see [What a `DELETE` Reports](../../reference/overview.md#what-a-delete-reports). Retire each one: `PATCH /v1/products/com.example.sku=TEE-NAVY-S` with `{"status": "Inactive"}` |
| `autoGtin` on the family (step 8) | `PATCH /v1/product-families/com.example.familyId=TEE` with `{"autoGtin": null}` clears the family's own setting: see [Getting a GTIN from your own series](../../reference/working-with/products.md#getting-a-gtin-from-your-own-series) |
| The family `TEE` (step 4), with the material of step 9 | Cannot be removed through the API. `DELETE /v1/product-families/com.example.familyId=TEE` answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, and the family reads as before, with its variants. Retire it: `PATCH /v1/product-families/com.example.familyId=TEE` with `{"status": "Inactive"}` |
| The product group `TOPS` (step 3) | Cannot be removed through the API. `DELETE /v1/product-groups/com.example.groupId=TOPS` answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, and the group reads as before, with the family in it. A group has no `status` |
| The GS1 series `main-gtin13` (step 7), seven codes further on | `DELETE /v1/gs1-series/com.example.seriesId=main-gtin13`. It answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}` and the series is removed: its address reads `null`. The variants keep the GTINs it issued |
| The value `XL` that step 8 added to `xSizeEnum` | `PATCH /v1/elements/types/xSizeEnum` with `{"values": ["S", "M", "L"]}` retires it. A product that carries a retired value keeps it: see [Defining a property](../../reference/working-with/products.md#defining-a-property) |
| The properties `Product::xColour`, `Product::xSize` and `Product::xMaterial` (step 1), with the codes and titles of step 2 | First clear `variantDimensions` on the family: `PATCH /v1/product-families/com.example.familyId=TEE` with `{"variantDimensions": null}`. A family whose dimension properties are deleted reads `"variantDimensions": "::, ::"`, and `ensureVariants` there answers `500`. Then `DELETE /v1/elements/properties/Product::xColour`, and the same for the other two. It answers `{"deletedCount": 1, …}` and the id then reads `null`: see [Defining a property](../../reference/working-with/products.md#defining-a-property). The lists stay, with their codes and titles: `DELETE /v1/elements/types/xColourEnum` and `DELETE /v1/elements/types/xSizeEnum` remove them. With the three properties deleted, the family and each of its variants read `"attributes": null` |

A `DELETE` answers `200` for nearly every address, whatever it did. See [gotcha 105](../../reference/common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

---

## What Can Go Wrong

| Status | Message | Cause |
|---|---|---|
| `404` `not found` | `The requested resource was not found.` at `/v1/elements/…` | A `PATCH` at a property id that names nothing: define with `PUT` or `POST` (step 1). Or the key lacks `elements` |
| `400` | `Another value already has the code NV.` | Two values of one list with the same `code` (step 2) |
| `400` | `Type '<name>' not found.` | An entry of `instanceTypes` that names no type (step 3) |
| `400` | `Property 'Product::xCut' not found.` | `variantDimensions` or `variantValues` names a property that is not defined, or leaves out `Product::` (step 4) |
| `400` | `Property 'Product::xMaterial' does not take its values from a list.` | `variantValues` for a free-text property (step 4) |
| `400` | `Attribute 'Product::xColour' not found.` | The family's `attributes` name one of its dimensions, or a name no attribute has (step 4) |
| `400` | `The family has no variant dimensions.` | `ensureVariants` on a family without `variantDimensions` (step 5) |
| `200`, `"variants": []` | none | `ensureVariants` with `{}` when every combination has its variant. Name the combinations to get the variants (step 8) |
| `200` `null`, nothing made or issued | none | `ensureVariants` or `issueTo` under `products:read`: the calls need `products:write` |
| `400` | `The family already has a variant with these values: 'Tee Navy S'.` | A `variants` entry with a new identifier for a variant that has an external identifier, in that namespace or another (step 6) |
| `400` | `issueTo requires at least one product.` | An empty `products` (step 7) |
| `400` | `Each product must reference exactly one existing product node.` | An entry of `products` that names no product (step 7) |
| `400` | `A GTIN is issued to a product, a product family or a package: 'Tops' is none of these.` | A group or a category among `products` (step 7) |
| `409` | `This GS1 series belongs to another organization.` | The assortment owner of the key's `node` is not the company that owns the series: the node is a store or a company that uses its own assortment. A store that follows the owning company is not refused (step 7) |
| `400` | `Each combination needs a value for 'Product::xColour', 'Product::xSize'.` | A combination that lacks a dimension, or names one without its prefix (step 8) |
| `400` | `A value of property 'Product::xSize' must be a non-empty string.` | An empty value in a combination (step 8) |
| `400` | `'variants' must be an array of combinations of values.` | `variants` of `ensureVariants` is not an array (step 8) |
| `400` | `Could not make the variants. The GS1 series cannot issue that many codes.` | `autoGtin` is on and the series has fewer codes left than there are variants to make. Nothing is made (step 8) |
| `200`, a name or an article number with a value's key in it | none | The value had no title in the language of the key's user (the user's preferred language, else the tenant's default), or no code, when the variant was made. Set them before `ensureVariants` (step 2) |

---

## Related

- [Working with Products → Creating Variant Products](../../reference/working-with/products.md#creating-variant-products): the two bodies of `ensureVariants`, the `variants` list, a variant posted as a product
- [Working with Products → Defining a property](../../reference/working-with/products.md#defining-a-property): the members of a property and of a list's type, retiring a value, every refusal
- [Working with Products → Product Families](../../reference/working-with/products.md#product-families-variant-containers): `variantValues` on a family and on a group, a family's attributes
- [Working with Products → Getting a GTIN from your own series](../../reference/working-with/products.md#getting-a-gtin-from-your-own-series): `autoGtin` and the code a product gets when an order is approved
- [Working with Products → Instance Types](../../reference/working-with/products.md#instance-types): what a group passes down, `instanceProperties`
- [Products & Catalog Examples](./products.md): the same calls one at a time
- [Working with Assortments](../../reference/working-with/assortments.md): owners, contexts and article numbers
- [Methods and Actions](../../reference/methods-and-actions.md): how a call to an action is made and what it answers
