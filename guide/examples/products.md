# Products & Catalog Examples

Curl examples for products, categories, families, groups, labels, images, and the complete catalog hierarchy including product variants.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> `com.heads.id=ourcompany` stands for your own company. Read its identifiers with
> `GET /v1/company~just(identifiers,name)` and use one of them. The read takes `org:read` and answers
> the company the key is bound to. A key bound to a store, or to no organization, reads `null` there,
> and a store's key does not read its company at `GET /v1/store` either: the identifier then comes from
> whoever holds a key bound to the company.

> **See also:** [Examples Index](../examples.md) | [Reference Documentation](../../reference/) | [Working with Products](../../reference/working-with/products.md)

---

## Table of Contents

1. [Catalog Hierarchy Overview](#catalog-hierarchy-overview)
2. [Products](#products)
3. [Product Categories](#product-categories)
4. [Product Families (Variant Containers)](#product-families-variant-containers)
5. [Product Groups (Hierarchical Organizers)](#product-groups-hierarchical-organizers)
6. [Labels](#labels)
7. [Images](#images)
8. [Complete Variant Creation Workflow](#complete-variant-creation-workflow)
9. [Sales Channels and Assortment](#sales-channels-and-assortment)
10. [Option Groups](#option-groups)
11. [Copy Templates](#copy-templates)
12. [GS1 Codes on Request](#gs1-codes-on-request)
13. [Dangerous Goods and Fire Permits](#dangerous-goods-and-fire-permits)
14. [Notes](#notes)

---

## Catalog Hierarchy Overview

CommerceOS organizes catalog data in a hierarchical structure where **product node** is the base type:

```
Product Node (base type)
  ├── Product Group → organizes families and products
  │     └── Product Family → groups variant products
  │           └── Product → sellable items (variants)
  └── Product Category → browsing/navigation structure
```

**Key relationships:**
- `parentGroup` — attaches a product/family to its parent (group or family)
- `variantDimensions` — string listing dimension property names on families
- `attributes` — a variant's value for each of its family's dimensions (`Product::xSize`); `instanceProperties` are the properties of the product's instance types

> **Important:** All entities in the hierarchy—`product group`, `product family`, `product`, and `product category` (plus `product set` and `product package`)—are considered **product nodes** and share common fields like `identifiers`, `name`, `images`, `prices`, `categories`, and `labels`.

---

## Products

```bash
# List all products
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products"

# Get product by external ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.heads.id=iphone16"

# Get product by GTIN (use ~where, NOT direct indexer)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(gtin~any(=7311250449246))~first"

# Get product by PLU
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(plu~any(=4011))~first"

# Get product with prices
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.heads.id=iphone16~with(prices)"

# Get product with categories
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.heads.id=iphone16~with(categories)"

# Get product with assortment contexts
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.heads.id=iphone16/assortmentContexts"

# Get product's specific assortment context (by owner)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.heads.id=iphone16/assortmentContexts/com.heads.id=ourcompany"

# Get product's images
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.heads.id=iphone16/images"

# Get product's labels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.heads.id=iphone16/labels"

# Create a simple product
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.sku": "SKU-001"},
    "name": "Basic T-Shirt",
    "status": "Active"
  }'

# Create product with GTIN and PLU
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.sku": "SKU-002"},
    "name": "Premium Headphones",
    "gtin": ["7312345678909"],
    "plu": ["1234"],
    "status": "Active"
  }'

# Create product with assortment context
# Without an "assortmentOwners" array the product ALSO lands in the assortment of the owner
# of the key's node. Send "assortmentOwners": [] to place it in the named assortments only.
# See reference/working-with/assortments.md ("The default owner on create").
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.sku": "SKU-003"},
    "name": "Organic Coffee",
    "status": "Active",
    "assortmentContexts": [
      {
        "owner": {"identifiers": {"com.heads.id": "ourcompany"}},
        "articleNumber": "ART-12345"
      }
    ]
  }'

# Update product
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001" \
  -H "Content-Type: application/json" \
  -d '{"name": "Premium T-Shirt", "status": "Active"}'

# Add a second identifier to an existing product (@value envelope:
# the outer identifiers find the product, the inner ones are written onto it)
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.sku": "SKU-001"},
    "@value": {"identifiers": {"com.example.pimId": "PIM-00012345"}}
  }]'

# The product now answers to both keys, with every other member untouched
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.pimId=PIM-00012345"

# Update a product through the envelope (same effect as the flat PATCH above;
# note that an outer sibling would win over the same member inside @value)
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.sku": "SKU-001"},
    "@value": {"name": "Premium T-Shirt", "status": "Active"}
  }]'

# Assign product to category
# CAT-001 is created under Product Categories below; run that first. An assignment to a category
# nobody created makes one called "Unnamed product category", and the POST that creates CAT-001
# afterwards answers 409: name it with PATCH instead.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/categories" \
  -H "Content-Type: application/json" \
  -d '{"category": {"identifiers": {"com.example.catId": "CAT-001"}}}'

# Add product to assortment owner
# Name the agent whose assortment the stores use, usually the company. Naming a store
# that uses its company's assortment puts the product on the company.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/assortmentOwners" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.heads.id": "ourcompany"}}]'

# Remove product from an assortment owner (nothing on assortmentContexts removes)
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/assortmentOwners/com.heads.id=ourcompany"

# A DELETE of a product removes nothing: it answers 200 {"deletedCount": 0, "info": "Nothing happened"}.
# Retire a product with PATCH … {"status": "Inactive"}
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001" \
  -H "Content-Type: application/json" \
  -d '{"status": "Inactive"}'
```

---

## Product Categories

```bash
# List all product categories
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-categories"

# Get category by external ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-categories/com.heads.id=electronics"

# Get category with child categories
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-categories/com.heads.id=electronics~with(childCategories)"

# Get category members: its products and its child categories
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-categories/com.heads.id=electronics/members"

# Create a root category
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-categories" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.catId": "CAT-001"},
    "name": "Electronics"
  }'

# Create a child category (two-step: create category, then add to parent's childCategories)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-categories" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.catId": "CAT-002"},
    "name": "Smartphones"
  }'

# Add the child category to parent's childCategories collection
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-categories/com.example.catId=CAT-001/childCategories" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.catId": "CAT-002"}}'

# Update category
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-categories/com.example.catId=CAT-001" \
  -H "Content-Type: application/json" \
  -d '{"name": "Electronics & Gadgets"}'
```

---

## Product Families (Variant Containers)

Product families group products that are variants of each other (same base product, different size/color/storage, etc.). The family defines which dimensions vary across its variants via `variantDimensions`.

### Understanding Variant Dimensions

> **Critical:** `variantDimensions` is a **comma+space separated string**, NOT an array of objects. Each dimension name must be a valid property in the format `Type::property`. Unknown property names return `400`.

```bash
# List all product families
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families"

# Get product family with variants
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.heads.id=iphone-family~with(variants)"

# Create a product family with parent group.
# The group "apparel" exists before this request ("Create a root product group" below creates it).
# A parentGroup that names a group nobody created makes a group called "Unnamed product group node"
# with that identifier, and a group created afterwards under the same identifier is a second one:
# a request that names the group then answers 409
# "More than one 'product group node' carries the used identifier, so it names none of them."
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-families" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.familyId": "tshirt-basic"},
    "name": "Basic T-Shirt",
    "parentGroup": {"identifiers": {"com.example.groupId": "apparel"}}
  }'

# Set variant dimensions (MUST be a comma+space separated string).
# Product::xSize and Product::xColour are properties the tenant defines first,
# with PUT /v1/elements/properties/Product::xSize (see Tenant-Defined Attributes)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic" \
  -H "Content-Type: application/json" \
  -d '{
    "variantDimensions": "Product::xSize, Product::xColour"
  }'

# Which values the variants come in, for a dimension whose property takes its values from a list.
# A key the list does not have yet is added to it as a new value, so a feed need not register sizes first
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic" \
  -H "Content-Type: application/json" \
  -d '{"variantValues": {"Product::xSize": ["S", "M", "L"], "Product::xColour": ["Red", "Black"]}}'

# Read the lists in effect (its own, else the nearest group's). Not in the default body.
# A dimension is listed only when it is one of the family's variantDimensions (its own or its group's):
# on a family without dimensions the write answers 200 and the read is "variantValues": null
# until the dimensions are set. A list reads in the order of the property's own list of values,
# whatever order was written
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic~with(variantValues)"

# Fall back to the group's list for one dimension: null or [] clears the family's own
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic" \
  -H "Content-Type: application/json" \
  -d '{"variantValues": {"Product::xSize": null}}'

# Clear variant dimensions by setting to null
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic" \
  -H "Content-Type: application/json" \
  -d '{"variantDimensions": null}'
```

> `variantValues` names only dimensions whose property takes its values from a list. A free-text property is refused: `400` `Property '<name>' does not take its values from a list.` A list equal to the one the family gets from its group is not stored.

### Creating Variant Products

A family makes its own variants: with `variantDimensions` and `variantValues` in place, `ensureVariants` makes one product for each combination of values, named after the family and its values, numbered from the family's article number and placed in the family's assortments.

```bash
# A family whose dimensions are two properties of products, with an attribute for its variants
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-families" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.familyId": "tee"},
    "name": "Tee",
    "variantDimensions": "Product::xColour, Product::xSize",
    "variantValues": {"Product::xColour": ["White"], "Product::xSize": ["S", "M"]},
    "attributes": {"Product::xMaterial": "Cotton"},
    "assortmentOwners": [],
    "assortmentContexts": [{"owner": {"identifiers": {"com.example.companyId": "acme"}}, "articleNumber": "TEE-1"}]
  }]'

# Make every combination that has no variant yet. The answer holds the variants made
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tee/ensureVariants" \
  -H "Content-Type: application/json" \
  -d '{}'
# {"@type": "product family variant ensurer results", "variants": [
#   {"@type": "product", "identifiers": {"key": "3b41…"}, "name": "Tee White S", "gtin": [], "status": "Active"},
#   {"@type": "product", "identifiers": {"key": "54fc…"}, "name": "Tee White M", "gtin": [], "status": "Active"}]}

# Name the combinations to get each one's variant, made by the call or there already
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tee/ensureVariants" \
  -H "Content-Type: application/json" \
  -d '{"variants": [{"Product::xColour": "White", "Product::xSize": "M"}, {"Product::xColour": "Black", "Product::xSize": "L"}]}'
# {"@type": "product family variant ensurer results", "variants": [
#   {"@type": "product", "identifiers": {"key": "54fc…"}, "name": "Tee White M", "gtin": [], "status": "Active"},
#   {"@type": "product", "identifiers": {"key": "34ff…"}, "name": "Tee Black L", "gtin": [], "status": "Active"}]}

# What the family gave a variant: its attributes, and an article number from its own and the values' codes
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tee/variants~just(name,attributes,assortmentContexts~just(articleNumber))"
# [{"@type": "product", "name": "Tee White S",
#   "attributes": {"Product::xColour": "White", "Product::xMaterial": "Cotton", "Product::xSize": "S"},
#   "assortmentContexts": [{"@type": "assortment context", "articleNumber": "TEE-1-WH-S"}]}, …]

# Give an existing variant your identifier, and add one with a name of its own: variants by their values
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tee" \
  -H "Content-Type: application/json" \
  -d '{"variants": [
    {"identifiers": {"com.example.sku": "tee-white-s"}, "attributes": {"Product::xColour": "White", "Product::xSize": "S"}},
    {"identifiers": {"com.example.sku": "tee-green-s"}, "name": "Green tee, small", "attributes": {"Product::xColour": "Green", "Product::xSize": "S"}}
  ]}'

# A change of the family's attribute reaches the variants that still had the family's value
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tee" \
  -H "Content-Type: application/json" \
  -d '{"attributes": {"Product::xMaterial": "Wool"}}'
```

> A second `ensureVariants` with `{}` answers `{"variants": []}`: it answers only what it made. The rules, the name and article number of a made variant and the refusals are in [Working with Products → Creating Variant Products](../../reference/working-with/products.md#creating-variant-products). The properties `Product::xColour`, `Product::xSize` and `Product::xMaterial` are defined first: see [Tenant-Defined Attributes](#tenant-defined-attributes).

A variant can also be posted as a regular `product` with its `parentGroup` set to the family, named and numbered by you. Nothing checks the combination of values there. Its values for the family's dimensions go in `attributes`.

```bash
# Create variant product attached to family
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.sku": "tshirt-basic-s-red"},
    "name": "Basic T-Shirt S Red",
    "parentGroup": {"identifiers": {"com.example.familyId": "tshirt-basic"}},
    "attributes": {
      "Product::xSize": "S",
      "Product::xColour": "Red"
    },
    "status": "Active"
  }'

# Create another variant
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.sku": "tshirt-basic-m-blue"},
    "name": "Basic T-Shirt M Blue",
    "parentGroup": {"identifiers": {"com.example.familyId": "tshirt-basic"}},
    "attributes": {
      "Product::xSize": "M",
      "Product::xColour": "Blue"
    },
    "status": "Active"
  }'
```

### Reading Variants

```bash
# List family variants
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic~with(variants)"

# Get variants with specific fields
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic~with(variants~just(identifiers,name))"

# Get variants with prices. The path form ~with(variants/prices) answers "variants": null
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic~with(variants~just(name,prices))"

# Get variants with stock levels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic~with(variants~just(name,stockLevels))"

# Access variants collection directly
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic/variants"

# Count variants
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic/variants~count"
```

### Instance Properties Write Rules

`instanceProperties` values must follow these rules:
- **Property names must exist** — use `Type::property` format (e.g., `SecurityTagged::instruction`), with a type the tenant has
- **Supported types:** `string`, `number`, `boolean` only
- **Unknown properties return `400`**

```bash
# Valid: a string value
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=jacket-m" \
  -H "Content-Type: application/json" \
  -d '{
    "instanceProperties": {
      "SecurityTagged::instruction": "Remove the tag"
    }
  }'

# Invalid: unknown property (will return 400)
# curl -X PATCH ... -d '{"instanceProperties": {"invalid::prop": "value"}}'
```

`instanceProperties` reads the properties of every instance type the product has, keyed by the plain property name. It is not in the default body.

```bash
# A product whose types are PhysicalObject and SecurityTagged
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=jacket-m" \
  -H "Content-Type: application/json" \
  -d '{"instanceProperties": {"SecurityTagged::armed": true, "SecurityTagged::instruction": "Remove the tag"}}'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=jacket-m~just(instanceTypes,instanceProperties)"
# {"@type": "product", "instanceTypes": ["PhysicalObject", "SecurityTagged"],
#  "instanceProperties": {"physicalUnit": {"discrete": false}, "areaUnit": {}, "lengthUnit": {}, "massUnit": {},
#                         "volumeUnit": {}, "armed": true, "instruction": "Remove the tag"}}

# Refused, 400: a name without its type prefix
#   details: "Property 'armed' not found."
```

### Tenant-Defined Attributes

`attributes` carries a product's values for the attributes of products the tenant has defined, keyed by qualified name (`Product::xSeason`). It is not `instanceProperties`: those belong to the instance type, these to the product.

```bash
# Write some; the attributes left out are untouched
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=tshirt-basic-s-red" \
  -H "Content-Type: application/json" \
  -d '{"attributes": {"Product::xSeason": "SS26", "Product::xMaterial": "cotton", "Product::xWeightGrams": 180}}'

# Clear one with null
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=tshirt-basic-s-red" \
  -H "Content-Type: application/json" \
  -d '{"attributes": {"Product::xMaterial": null}}'

# Read them back. Not in the default body
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=tshirt-basic-s-red~with(attributes)"

# Refused, 400: a name no attribute has (or one without the Product:: prefix)
#   details: "Attribute 'Product::xCut' not found."
# Refused, 400: a non-numeric string for a number attribute
#   a failed coercion without details: failedCoercions[0] has path the attribute's name
#   and message "The input value was not a valid number"
```

A text, number or boolean attribute takes a value of that kind. An attribute that takes its values from a list takes the **key** of a value, and a key the list does not have yet is added as a new value.

#### Defining a property of products

The attributes are properties of products, defined in the back office or through the API under the scope `elements`. The id is `Product::x<Name>`: `x`, a capital letter, then letters and digits. `objectType` is `String`, `Numeral`, `Flag`, `UserDefinedEnum` or `UserFacet`.

```bash
# A property whose values come from a list of its own. PUT and POST define; PATCH does not (404)
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xColour" \
  -H "Content-Type: application/json" \
  -d '{"objectType": "UserDefinedEnum", "values": ["Black", "White"], "title": {"en-US": "Colour"}}'

# A free-text property, posted to the collection
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/elements/properties" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"elemId": "Product::xMaterial"}, "objectType": "String", "title": {"en-US": "Material"}}]'

# Read one, with the type it is declared on and the type of its value
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/properties/Product::xColour~with(subjectType,objectType)"
# {"@type": "property", "identifiers": {"elemId": "Product::xColour"}, "name": "xColour", "title": {"en-US": "Colour"},
#  "published": true, "subjectType": "Product", "objectType": "xColourEnum"}

# The list's values live on its type: their order, and each value's code and titles
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/elements/types/xColourEnum" \
  -H "Content-Type: application/json" \
  -d '{"values": ["Black", "White", "Red"], "enum": {"Red": {"code": "RD", "title": {"en-US": "Red", "sv-SE": "Röd"}}}}'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/elements/types/xColourEnum~just(values,enum)"
# {"@type": "type", "values": ["Black", "White", "Red"],
#  "enum": {"Black": {"title": {}}, "Red": {"title": {"en-US": "Red", "sv-SE": "Röd"}, "code": "RD"}, "White": {"title": {}}}}

# One value's code
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/elements/types/xColourEnum/enum/White/code" \
  -H "Content-Type: application/json" \
  -d '"WH"'
```

> A value left out of a written `values` is retired; products that carry it keep it. Sending `values` to the property once it exists is refused: `400` `The values of a property's list are written on its type, /v1/elements/types/xColourEnum.` See [Working with Products → Defining a property](../../reference/working-with/products.md#defining-a-property).

---

## Product Groups (Hierarchical Organizers)

Product groups organize products and families in a tree structure. They can hold variant dimensions and a VAT class that the products under them inherit.

> **Important:** Use `parentGroup` and `members` relationships — product groups do NOT have `parent` or `children` fields.

### Basic Operations

```bash
# List all product groups
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups"

# Get product group with members
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=GRP-001~with(members)"

# Get group's members (products, families, and sub-groups)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=GRP-001/members"

# Create a root product group
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-groups" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.groupId": "apparel"},
    "name": "Apparel"
  }'

# Create child group (use parentGroup, not parent)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-groups" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.groupId": "apparel-summer"},
    "name": "Summer Collection",
    "parentGroup": {"identifiers": {"com.example.groupId": "apparel"}}
  }'

# Assign product to group (via parentGroup on the product, NOT group's members)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001" \
  -H "Content-Type: application/json" \
  -d '{"parentGroup": {"identifiers": {"com.example.groupId": "apparel-summer"}}}'
```

### Variant Dimensions on Groups

A group's `variantDimensions` are the dimensions of every family under it that has none of its own: such a family reads the group's value, a change on the group shows on the family at once, and `ensureVariants` works with them. Set `variantDimensions` on the family only to give it other dimensions than its group's. A family with no group and no dimensions of its own reads `null`, and `ensureVariants` there answers `400` `The family has no variant dimensions.`

```bash
# Set variant dimensions on a group (applies to families in the group)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=apparel" \
  -H "Content-Type: application/json" \
  -d '{
    "variantDimensions": "Product::xSize, Product::xColour"
  }'

# variantValues on a group are inherited too: the values families in this group take, for every
# family under it that lists nothing of its own for the dimension
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=apparel" \
  -H "Content-Type: application/json" \
  -d '{"variantValues": {"Product::xSize": ["XS", "S", "M", "L", "XL"]}}'
```

### Instance Types, Property Bindings and Count Tolerances

A group carries settings for what is below it. None of these members is in the default body of a group.

```bash
# The instance types of the group. A group or family below without types of its own reads these,
# and a product takes them when it is made in the group
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-groups" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.groupId": "alarmed"}, "name": "Alarmed goods", "instanceTypes": ["SecurityTagged", "PhysicalObject"]}]'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=alarmed~just(instanceTypes,instanceType)"
# {"@type": "product group", "instanceTypes": ["PhysicalObject", "SecurityTagged"], "instanceType": "PhysicalObject"}

# A product has at least one instance type
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=jacket-m" \
  -H "Content-Type: application/json" \
  -d '{"instanceTypes": []}'
# 400, details: "A product has at least one instance type."

# Property bindings: the properties of products the group binds, with a default each.
# The list is written whole; a binding left out is removed.
# Take a property out of every group's propertyBindings and every family's variantDimensions
# before deleting it (DELETE /v1/elements/properties/{id}): a group that still binds a deleted
# property answers 500 on propertyBindings and on ~withAll until PATCH {"propertyBindings": []}
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=clothing" \
  -H "Content-Type: application/json" \
  -d '{"propertyBindings": [
    {"property": "Product::xSeason", "optionality": "Mandatory", "defaultValue": "Spring"},
    {"property": "Product::xMaterial"}
  ]}'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=clothing/propertyBindings"
# [{"@type": "product group property binding", "property": "Product::xMaterial", "optionality": "Optional"},
#  {"@type": "product group property binding", "property": "Product::xSeason", "optionality": "Mandatory", "defaultValue": "Spring"}]

# A product made in the group starts with the default as its attribute
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.sku": "shirt-1"}, "name": "Shirt", "status": "Active", "parentGroup": {"identifiers": {"com.example.groupId": "clothing"}}}]'
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=shirt-1~just(attributes)"
# {"@type": "product", "attributes": {"Product::xSeason": "Spring"}}

# One binding at its number, in the order the list reads (by property name)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=clothing/propertyBindings/1" \
  -H "Content-Type: application/json" \
  -d '{"defaultValue": "Autumn"}'
# {"@type": "product group property binding", "property": "Product::xSeason", "optionality": "Mandatory", "defaultValue": "Autumn"}

# Stock count tolerances: set on a group, read on every node below that sets none of its own
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=tools" \
  -H "Content-Type: application/json" \
  -d '{"stockCountShortageTolerancePercentage": "1.5", "stockCountShortageToleranceQuantity": "3.5"}'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hammer-500~just(stockCountShortageTolerancePercentage,stockCountShortageToleranceQuantity)"
# {"@type": "product", "stockCountShortageTolerancePercentage": "1.5", "stockCountShortageToleranceQuantity": "3.5"}

# Refused, 400: a percentage outside 0 to 100
#   details: "stockCountShortageTolerancePercentage must be between 0 and 100."
```

See [Working with Products → Setting Up a Product Group](../../reference/working-with/products.md#setting-up-a-product-group) for the eight tolerance members, the default return reason and the refusals.

### VAT Class Inheritance

`vatClass` can be set at any level in the group hierarchy. A product reads the class in effect: its own, else the nearest ancestor's. Set it on a group once; override on a product when needed; `null` on the product clears the override. See [Assigning VAT to products](../../reference/working-with/vat.md#assigning-vat-to-products).

```bash
# Set default VAT for entire group
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=apparel" \
  -H "Content-Type: application/json" \
  -d '{
    "vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
  }'

# Read the class in effect and the rates it gives per VAT area
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001~with(vatClass,vatRates)"

# Which node the class in effect comes from: the product itself or its nearest ancestor with a class
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001~just(vatClass,vatClassSource,vatClassInferred)"
# {"@type": "product",
#  "vatClass": {"@type": "VAT class", "identifiers": {"key": "cdda…", "com.heads.cid": "vat-class-standard"}, "name": "Normalskattesats"},
#  "vatClassSource": {"@type": "product group", "identifiers": {"key": "372d…", "com.example.groupId": "apparel"}, "name": "Apparel"},
#  "vatClassInferred": false}
```

> **Note:** `vatClass` is not in the default read of a product or group; ask with `~with(vatClass)`. It reads the class in effect, inherited or own. A product with no class, own or inherited, cannot be sold. See [VAT classes](../../reference/working-with/vat.md#vat-classes).

### Maximum Discount Percentage

`maxDiscountPercentage` (decimal, optional) caps the automatic discount on a product node: "The maximum discount percentage allowed on this product node. When set, discounts exceeding this percentage are capped." It is inherited like the VAT class — a value on a group or family applies to every product under it — and it caps what [discount rules](./discount-rules.md#discount-caps-and-vouchers) do; manual discounts at the till are exempt at recalculation.

```bash
# Cap automatic discounts on a whole group at 20%
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=apparel" \
  -H "Content-Type: application/json" \
  -d '{"maxDiscountPercentage": "20"}'

# Tighter cap on one product (a value of its own wins over the inherited one)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001" \
  -H "Content-Type: application/json" \
  -d '{"maxDiscountPercentage": "10"}'

# Read it back
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001~with(maxDiscountPercentage)"
```

See [Working with Products → Maximum Discount Percentage](../../reference/working-with/products.md#maximum-discount-percentage-maxdiscountpercentage).

### Querying the Hierarchy

```bash
# Get group with parent reference
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=apparel-summer~with(parentGroup)"

# Find root groups (those without a parent)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups~where(!parentGroup)~take(20)"

# Count members in a group
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-groups/com.example.groupId=apparel/members~count"
```

---

## Labels

```bash
# List all labels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/labels"

# Get label by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=sale"

# Create a label
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.labelId": "sale"},
    "title": "On Sale",
    "description": "Items currently on sale",
    "color": "#FF0000"
  }'

# Create label restricted to specific types
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.labelId": "vip-customer"},
    "title": "VIP Customer",
    "color": "#FFD700",
    "applicableOnlyTo": ["Person", "Company"]
  }'

# Assign label to entity
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/labels" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.labelId": "sale"}}'
```

> For the full labels guide covering all entity types, type restrictions, filtering, and integration patterns, see [Working with Labels](labels.md). For entity-specific examples, see [Orders](../../reference/working-with/orders.md#labels) and [Customers](../../reference/working-with/customers.md#labels).

---

## Images

An image either refers to a URL (`identifiers.url`) or carries its content, sent as `data`, which CommerceOS stores and serves at `contentUrl`. `images` and `imageRelations` list the images in the order they were added. There is no `altText`; the order an image is shown in is its `rank` in `imageRelations`. Writes need `media:write`.

```bash
# Get product's images
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/images"

# Add image to product by URL (CommerceOS fetches it when it is shown)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/images" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"url": "https://example.com/images/product-001.jpg"}}'

# Add another image (images are listed in the order they were added; the order of display is the rank in imageRelations)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/images" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"url": "https://example.com/images/product-001-back.jpg"}}'

# Add an image with content, under your own identifier: a data: URL or bare base64,
# JPEG, PNG, WebP, GIF, AVIF, TIFF or SVG, at most 20 MiB
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/images" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.imageId": "SKU-001-front"}, "name": "front.png", "data": "iVBORw0KGgoAAAANSUhEUgAAABQAAAAK…"}]'
# [{"@type": "image", "identifiers": {…, "com.example.imageId": "SKU-001-front"}, "name": "front.png",
#   "contentUrl": "https://example.app.heads.com/images/7e267ff8f5517a12580a81900410f8ae.png"}]

# mediaType, width and height come from the content; ask for them
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/images/com.example.imageId=SKU-001-front~withAll"
# …, "mediaType": "image/png", "width": 20, "height": 10

# Fetch the content. The extension picks the format; w and h (at most 2000) resize, fit says how
curl -o thumb.png "https://example.app.heads.com/images/7e267ff8f5517a12580a81900410f8ae.png?w=10"
curl -o thumb.webp "https://example.app.heads.com/images/7e267ff8f5517a12580a81900410f8ae.webp?w=10&h=10&fit=contain"

# Remove image by URL, or by your identifier
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/images/url=https%3A%2F%2Fexample.com%2Fimages%2Fproduct-001.jpg"
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/images/com.example.imageId=SKU-001-front"
```

### Image Rank and Sales Channels

Each image of a product node has a relation in `imageRelations`, with the image's `rank` on this node and the `salesChannels` it is shown in; none means every sales channel. `rank` is the image's place among the node's images where CommerceOS shows them, lowest first. The API does not sort by it: sort `imageRelations` by `rank` yourself. A relation comes and goes with the image: add and remove through `images`.

```bash
# Two images with a rank each; the first shows in the webshop only
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.sku": "hiking-boots"}, "name": "Hiking boots", "status": "Active",
    "images": [{"identifiers": {"url": "https://example.com/boot-front.jpg"}}, {"identifiers": {"url": "https://example.com/boot-side.jpg"}}],
    "imageRelations": [
      {"image": {"identifiers": {"url": "https://example.com/boot-front.jpg"}}, "rank": 1, "salesChannels": [{"identifiers": {"com.example.channelId": "webshop"}}]},
      {"image": {"identifiers": {"url": "https://example.com/boot-side.jpg"}}, "rank": "2.5"}
    ]
  }]'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hiking-boots/imageRelations"
# [{"@type": "product image relation",
#   "image": {"@type": "image", "identifiers": {"key": "4730…", "url": "https://example.com/boot-front.jpg"}, "name": "boot-front.jpg", "contentUrl": "https://example.app.heads.com/images/4730….jpeg"},
#   "rank": "1", "salesChannels": [{"@type": "sales channel", "identifiers": {"key": "ddda…", "com.example.channelId": "webshop"}, "name": "Webshop"}]},
#  {"@type": "product image relation", "image": {…}, "rank": "2.5", "salesChannels": []}]

# Change one relation, addressed by its image's URL (percent-encoded)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hiking-boots/imageRelations/url=https%3A%2F%2Fexample.com%2Fboot-side.jpg" \
  -H "Content-Type: application/json" \
  -d '{"rank": null, "salesChannels": [{"identifiers": {"com.example.channelId": "app"}}]}'
```

> The sales channels of an image relation are read and written only under `admin` (or `write:api`); a key without it reads `salesChannels: []`. See [Working with Products → Images: Rank and Sales Channels](../../reference/working-with/products.md#images-rank-and-sales-channels).

### Files

Documents — datasheets, manuals, certificates — are files, held as `files` on a product node (and as `attachments` on an agent, see [Organization](organization.md#companies)). There is no `/v1/files` collection: a file is reached through what holds it, and one that nothing holds any more is deleted.

```bash
# Attach a datasheet whose link expires after a day (accessControl Signed; Public is the default, Private has no link)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/files" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.fileId": "SKU-001-datasheet"}, "name": "datasheet.pdf",
        "data": "data:application/pdf;base64,JVBERi0xLjQK…", "accessControl": "Signed"}]'
# 200
# [{"@type": "file", "identifiers": {"@type": "file identifiers", "key": "4b7e1f0c9a2d48e6b3c5d7f8a1e09b62", "com.example.fileId": "SKU-001-datasheet"},
#   "name": "datasheet.pdf", "mediaType": "application/pdf",
#   "contentUrl": "https://example.app.heads.com/files/4b7e1f0c9a2d48e6b3c5d7f8a1e09b62?exp=1798055830&sig=EaF0q2BX…"}]

# Fetch the content: the link needs no credential. exp is its expiry in seconds since 1970, sig its signature
curl "https://example.app.heads.com/files/4b7e1f0c9a2d48e6b3c5d7f8a1e09b62?exp=1798055830&sig=EaF0q2BX…" -o datasheet.pdf
# 200 with Content-Type application/pdf; 403 without exp and sig, or with a sig that is not the link's

# A file that refers to a URL instead of carrying content
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/files" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"url": "https://example.com/docs/SKU-001-manual.pdf"}, "name": "manual.pdf"}]'

# Everything about the files: accessControl, expiresAt, verified, verifiedAt
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/files~withAll"

# The product with its files and images
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001~with(files,images)"

# Take a file off the product. Held by nothing else, it is deleted and its identifier is free again
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/files/com.example.fileId=SKU-001-datasheet"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/files"
# [{"@type": "file", "identifiers": {…, "url": "https://example.com/docs/SKU-001-manual.pdf"}, "name": "manual.pdf", "mediaType": "application/pdf"}]
# The datasheet is gone, the manual added above is still held.
```

---

## Complete Variant Creation Workflow

The whole flow, from the properties that are the dimensions to variants with article numbers, SKUs and GTINs, is a guide of its own: [From a Family to Its Variants](./product-variants.md). It defines the dimensions and their values, sets up the product group and the family, makes the variants with one `ensureVariants` and gives them codes from a GS1 series, with the answer to every request.

---

## Sales Channels and Assortment

Sales channels control where products are available (POS, webshop, mobile). The `salesChannels` member exists on `product` and `product family` (sellable nodes) only; `product category` and `product group` do not expose `salesChannels`.

```bash
# Get product's sales channels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001~with(salesChannels)"

# Get family's sales channels
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-families/com.example.familyId=tshirt-basic~with(salesChannels)"

# Assign product to sales channel
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/salesChannels" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.channelId": "webshop"}}'

# Get assortment contexts (per-owner article numbers)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=SKU-001/assortmentContexts"
```

For which assortment a store uses, where a new product lands and what makes it sell at the till, see [Working with Assortments](../../reference/working-with/assortments.md).

### Publishing to a Sales Channel

`salesChannelRelations` on a product or a family holds one relation for each sales channel the node is assigned to, with a `publishingStatus`: `Draft`, `Ready`, `Published` or `Unpublished`.

```bash
# Assign the product to a channel. The status is Draft unless the body says Ready or Published
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hiking-boots/salesChannelRelations/com.example.channelId=webshop" \
  -H "Content-Type: application/json" \
  -d '{}'
# {"@type": "product sales channel relation",
#  "salesChannel": {"@type": "sales channel", "identifiers": {"key": "ddda…", "com.example.channelId": "webshop"}, "name": "Webshop"},
#  "publishingStatus": "Draft"}

# Draft to Ready, at the member's own address
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hiking-boots/salesChannelRelations/com.example.channelId=webshop/publishingStatus" \
  -H "Content-Type: application/json" \
  -d '"Ready"'
# "Ready"

# Ready to Published
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hiking-boots/salesChannelRelations/com.example.channelId=webshop" \
  -H "Content-Type: application/json" \
  -d '{"publishingStatus": "Published"}'

# A step the status does not take: Published back to Ready
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hiking-boots/salesChannelRelations/com.example.channelId=webshop" \
  -H "Content-Type: application/json" \
  -d '{"publishingStatus": "Ready"}'
# 409, details: "The publishing status cannot change from Published to Ready."

# The relations of the product
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hiking-boots/salesChannelRelations"

# Unassign
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=hiking-boots/salesChannelRelations/com.example.channelId=webshop"
# {"deletedCount": 1, "info": "Deleted 1 items"}
```

> The status moves from `Draft` to `Ready` or `Published`, from `Ready` to `Published`, from `Published` to `Unpublished`, and from any of the three back to `Draft`. An assignment made through `salesChannels` has no status and can only be set to `Draft`. See [Working with Products → Publishing to a Sales Channel](../../reference/working-with/products.md#publishing-to-a-sales-channel).

---

## Option Groups

Option groups are the choices offered when a product is sold: a menu with a side and a drink. Each option is a product of its own, with an optional price delta. The list is written whole on the node; `[]` clears it. No route of the API sells with options yet.

```bash
# A mandatory side with a default, and an optional drink where the juice costs 10 more
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=lunch-menu" \
  -H "Content-Type: application/json" \
  -d '{"optionGroups": [
    {"name": "Side", "min": 1, "max": 1,
     "options": [{"product": {"identifiers": {"com.example.sku": "fries"}}, "default": true},
                 {"product": {"identifiers": {"com.example.sku": "salad"}}}]},
    {"name": "Drink",
     "options": [{"product": {"identifiers": {"com.example.sku": "soda"}}},
                 {"product": {"identifiers": {"com.example.sku": "juice"}}, "amount": "10.00",
                  "currency": {"identifiers": {"currencyCode": "SEK"}}, "includesTax": true}]}
  ]}'

# Not in the default body: ask for the member
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=lunch-menu~just(optionGroups)"
# {"@type": "product", "optionGroups": [
#   {"@type": "product option group", "name": "Side", "min": "1", "max": "1", "order": "0", "options": [
#     {"@type": "product option", "product": {"@type": "product", "identifiers": {…, "com.example.sku": "fries"}, "name": "Fries", "gtin": [], "status": "Active"},
#      "default": true, "order": "0", "includesTax": false},
#     {"@type": "product option", "product": {…, "name": "Salad", …}, "default": false, "order": "1", "includesTax": false}]},
#   {"@type": "product option group", "name": "Drink", "min": "0", "max": "1", "order": "1", "options": [
#     {"@type": "product option", "product": {…, "name": "Soda", …}, "default": false, "order": "0", "includesTax": false},
#     {"@type": "product option", "product": {…, "name": "Juice", …}, "default": false, "order": "1", "amount": "10",
#      "currency": {"@type": "currency", "identifiers": {…, "currencyCode": "SEK"}}, "includesTax": true}]}]}

# One group of the list by its name
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=lunch-menu/optionGroups~where(name=Drink)"

# Refused, 400: a group with min 1 and no default option
#   details: "Side: preselect between 1 and 1 options."
# Refused, 400: max above the number of options
#   details: "Side: allows 3 choices but has 1 options."
```

See [Working with Products → Option Groups](../../reference/working-with/products.md#option-groups) for the members and every refusal.

---

## Copy Templates

A product copy template says what a copy of a product takes with it. The API stores the templates; the back office offers them when a product is copied there, and no route of the API copies a product.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/product-copy-templates" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.templateId": "standard-copy"}, "name": "Standard copy",
    "owner": {"identifiers": {"com.example.companyId": "acme"}},
    "appliesTo": {"identifiers": {"com.example.groupId": "clothing"}},
    "copySuppliers": "PrimaryOnly", "copyManufacturers": "All", "copyPackages": "None",
    "copyImages": "All", "copyIdentifiers": "None",
    "copyPurchasePrices": "Current", "copySalesPrices": "CurrentAndFuture",
    "copyProductProperties": "Select", "copyInstanceProperties": "None",
    "selectedProductProperties": ["Product::xSeason", "Product::xMaterial"]
  }]'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-copy-templates/com.example.templateId=standard-copy"
# {"@type": "product copy template", "identifiers": {"key": "b9ba…", "com.example.templateId": "standard-copy"}, "name": "Standard copy",
#  "owner": {"@type": "company", "identifiers": {…}, "name": "Acme AB"}, "appliesTo": {"@type": "product group", "identifiers": {…}, "name": "Clothing"},
#  "copySuppliers": "PrimaryOnly", "copyManufacturers": "All", "copyPackages": "None", "copyImages": "All", "copyIdentifiers": "None",
#  "copyPurchasePrices": "Current", "copySalesPrices": "CurrentAndFuture", "copyProductProperties": "Select", "copyInstanceProperties": "None",
#  "selectedProductProperties": ["Product::xMaterial", "Product::xSeason"], "selectedInstanceProperties": []}

# One owner's templates
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-copy-templates~where(owner/identifiers/com.example.companyId=acme)~just(name)"

# Remove one
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/product-copy-templates/com.example.templateId=standard-copy"
```

The modes and their values are in [Working with Products → Copy Templates](../../reference/working-with/products.md#copy-templates).

---

## GS1 Codes on Request

`/v1/gs1-series/issue` hands out the next codes of an owner's series, and `actions.issueTo` on a series gives a GTIN to each product it is handed that has none.

```bash
# The next two GTIN-13 codes of the series of the assortment owner of the key's node. The codes are taken and attached to nothing
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/gs1-series/issue" \
  -H "Content-Type: application/json" \
  -d '{"count": 2}'
# {"@type": "gs1 series issue results", "codes": ["7350014000019", "7350014000026"]}

# A GTIN from one series for each product that has none; nib has one and keeps it
# The series must be owned by the assortment owner of the key's node: the node itself when it uses its own
# assortment, else the owner it follows. A key on a store that follows the owning company acts as that company;
# under a key on a store or a company that uses its own assortment the call answers 409,
# details: "This GS1 series belongs to another organization."
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/gs1-series/com.example.seriesId=main-gtin13" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"issueTo": {"products": [
    {"identifiers": {"com.example.sku": "pen"}}, {"identifiers": {"com.example.sku": "ink"}}, {"identifiers": {"com.example.sku": "nib"}}
  ]}}}'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=pen~just(gtin)"
# {"@type": "product", "gtin": ["7350014000033"]}

# More products than the series has codes left
#   409, details: "The series has only 2 numbers left."
```

See [Working with Products → Codes on request](../../reference/working-with/products.md#codes-on-request).

---

## Dangerous Goods and Fire Permits

A product carries its dangerous good, its net content and its fire category; a site has a fire permit. The whole of it is in [Working with Dangerous Goods](../../reference/working-with/dangerous-goods.md).

```bash
# The content marked on the container, with its unit
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=paint-white-1l" \
  -H "Content-Type: application/json" \
  -d '{"netVolume": "750", "volumeUnit": "Milliliter", "fireCategory": "FlammableLiquid"}'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=paint-white-1l~just(volumeUnit,netVolume,fireCategory)"
# {"@type": "product", "volumeUnit": "Milliliter", "netVolume": "750", "fireCategory": "FlammableLiquid"}

# The permit of a site. A site has one: a second POST for the site writes the same permit,
# and an identifier sent under the same key replaces the one it had
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/fire-permits" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.permitId": "permit-stockholm"},
    "site": {"identifiers": {"com.example.storeId": "store-stockholm"}},
    "reference": "BF-2026-014", "validUntil": "2027-06-30",
    "warningPercentage": 85, "flammableGasLitres": "60", "aerosolLitres": "100",
    "flammableLiquidLitres": "500", "combustibleLiquidLitres": "1000"
  }]'

# A permit cannot be deleted
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/fire-permits/com.example.permitId=permit-stockholm"
# 400, details: "A fire permit cannot be deleted."
```

---

## Notes

### Catalog Hierarchy
- **Product Groups**: Assign products via `parentGroup` on the product, NOT via the group's `members`
- **Product Families**: Use `parentGroup` to attach variants to a family
- **Category Hierarchy**: A category has no `parent` member — add child categories via parent's `childCategories` collection
- **Inherited members**: `vatClass` and `maxDiscountPercentage` set on a group or family apply to the products under it

### Variant Dimensions
- **`variantDimensions` is a STRING**, not an array: `"Product::xSize, Product::xColour"`. A family with none of its own reads its group's
- Property names must follow `Type::property` format
- Unknown property names return **`400`**
- Clear by setting to `null`
- **`variantValues`** is an object of arrays: `{"Product::xSize": ["S", "M"]}`, only for dimensions whose property takes its values from a list. A group's lists are inherited by the families under it; a new key becomes a new list value

### Tenant-Defined Attributes
- `attributes` on a product: `{"Product::xSeason": "SS26"}`, by the attribute's qualified name; `null` clears one, attributes left out are untouched
- A list attribute takes a value **key**; an unknown key is added to the list
- Unknown attribute names, and a non-numeric string for a number attribute, return **`400`**

### Instance Properties
- Read with `~with(instanceProperties)`: the properties of every instance type the product has, keyed by the plain property name
- Written with qualified keys: property names must exist and follow `Type::property` format
- `instanceTypes` lists a node's instance types; `instanceType` is the first of them by name, and writing another type to it replaces the whole list
- Only `string`, `number`, `boolean` values are supported

### Images and Files
- An image refers to a URL (`identifiers.url`) or carries content (`data`, write-only); `contentUrl` serves it, with `w`, `h` and `fit` to resize
- `images` and `imageRelations` list the images in the order they were added. There is no `altText`; the order an image is shown in is its `rank` in `imageRelations`
- Files live under a product's `files` (and an agent's `attachments`); a file nothing holds is deleted
- Both need `media:read` / `media:write`, beside the product's own scope

### Lookups
- **GTIN/PLU Lookup**: Use `~where(gtin~any(=...))~first` and `~where(plu~any(=...))~first`, NOT direct indexer. Without a `~just(...)` after it the answer carries one member more, named after the predicate ([GTIN Lookup Patterns](../../reference/working-with/products.md#gtin-lookup-patterns))
- **External IDs**: Use reverse domain notation for namespacing (e.g., `com.example.sku`)

### Reading Variants
- Use `~with(variants)` on product families to expand variants
- Use `~with(variants~just(name,prices))` or `~with(variants~just(name,stockLevels))` for nested expansions. The path forms `~with(variants/prices)` and `~with(variants/stockLevels)` answer `"variants": null`
