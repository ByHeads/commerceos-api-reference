# Advanced Query Patterns

Complex filtering, deep path navigation, aggregations, mapped types, bulk operations, and SQL export.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Query Operators](./query-operators.md) | [Reference Documentation](../../reference/)

**Scopes.** What a key needs for the requests of this page:

| Collection | To read | To write |
|---|---|---|
| `/v1/receipts` | `retail:read` | |
| `/v1/products`, `/v1/product-categories` | `products:read` | `products:write` |
| `/v1/trade-orders` | `orders.sales:read` | |
| `/v1/prices` | `prices:read` | `prices:write` |
| `/v1/agents` | `supply-chains:write` | |
| `/v1/mapped-types` | `advanced` | `advanced` |

---

## Complex Filtering

```bash
# Filter with multiple conditions (AND logic via chaining)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(status=Active)~where(name=~Premium)~take(10)"

# Filter by nested property
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~where(supplier/name=~Acme)"

# Filter by count
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~where(items~count>5)~take(10)"

# Filter on a list member: the receipts that have an item with a quantity above 1
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~where(items~any(quantity>1))~take(10)"
```

---

## Deep Path Navigation

```bash
# Navigate through relationships
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=ORD-001/customer/addresses/main"

# Get nested count
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/product-categories/com.heads.id=electronics/members~count"

# Deep with clause
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~with(items~with(product~just(name)))~take(5)"
```

---

## Aggregations

```bash
# Count by status
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~where(status=Active)~count"

# Get distinct statuses - ~distinctBy collapses the collection, ~just renders the values
# (products/status and products~map(status) are both a 404 - there is no member projection across a collection)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~distinctBy(status)~just(status)"

# Get one product per status
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~distinctBy(status)~take(10)"

# Count items per receipt
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~just(receiptId:identifiers/receiptID,itemCount:items~count)~take(20)"
```

---

## Path Aliasing

```bash
# Simple alias
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~just(sku:identifiers/key,productName:name)"

# Nested alias
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders~just(orderId:identifiers/key,customerName:customer/name,supplierName:supplier/name)~take(10)"

# Alias with aggregation
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~just(id:identifiers/receiptID,items:items~count,total:totalAmount)"
```

---

## Body Indicators

Body indicators (`@`) mark where the request body is targeted in the URL path.

```http
PUT /v1/agents/@find
Content-Type: application/json

{ "email": "john@example.com", "familyName": "Smith" }
```

The agent finder looks up by `email`, `phone` or `nationalId`, or by `search`, a full-text term, which does find by name (`{"search": "Smith"}`); a name member only narrows what `email`, `phone` or `nationalId` found, and alone it finds nobody.

Nine collections have a finder:
- `/v1/agents/find`
- `/v1/audit-log-entries/find`
- `/v1/authn-attempts/find`
- `/v1/deliveries/find`
- `/v1/payment-orders/find`
- `/v1/receipts/find`
- `/v1/shipment-orders/find`
- `/v1/trade-orders/find`
- `/v1/trade-relationships/find`

The OpenAPI document lists `find` on seven more collections: `people`, `companies`, `stores`, `systems`, `customer-groups`, `customers` and `suppliers`. A call there finds nothing: it answers `200` `null` for every body. To look up a person, a company or a store call the finder of `agents`; to look up a customer or a supplier call the finder of `trade-relationships`.

Each of the nine follows one rule: `{}` answers everything, a filter whose named members are all `null` answers nothing, and a call without a body answers `400`. With an array of filters as the body and a path after `@find`, the finder answers once for each filter. See [Resource Patterns → Finders](../../reference/resource-patterns.md#finders).

---

## Mapped Type Patterns

```bash
# Create a mapped type using null coalescing
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/mapped-types" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"mappedTypeName": "com.example.receipt-summary"},
    "body": {
      "receiptId": "identifiers/receiptID",
      "buyerName": "buyer/name ?? '\'''\''",
      "buyerKey": "buyer/identifiers/key",
      "total": "totalAmount/str"
    }
  }'

# Apply the mapped type to a collection
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~map(com.example.receipt-summary)~take(5)"

# Bundle receipts + items with an array body whose last step is "~first"
# Note: ~map returns one result per source item; for aggregation use an array body ending with "~first"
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

# Use the bundle (returns a single object due to "~first")
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~map(com.example.receipt-bundle)"
```

---

## Bulk Operations (NDJSON)

```bash
# Bulk create products (NDJSON format)
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/x-ndjson" \
  --data-binary @- << 'EOF'
{"identifiers":{"com.example.sku":"BULK-001"},"name":"Bulk Product 1","status":"Active"}
{"identifiers":{"com.example.sku":"BULK-002"},"name":"Bulk Product 2","status":"Active"}
{"identifiers":{"com.example.sku":"BULK-003"},"name":"Bulk Product 3","status":"Active"}
EOF

# Bulk create prices
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/prices" \
  -H "Content-Type: application/x-ndjson" \
  --data-binary @- << 'EOF'
{"identifiers":{"com.example.priceId":"PRICE-BULK-001"},"products":[{"identifiers":{"com.example.sku":"BULK-001"}}],"sellers":[{"identifiers":{"com.heads.id":"ourcompany"}}],"amount":99.00,"currency":{"identifiers":{"currencyCode":"SEK"}}}
{"identifiers":{"com.example.priceId":"PRICE-BULK-002"},"products":[{"identifiers":{"com.example.sku":"BULK-002"}}],"sellers":[{"identifiers":{"com.heads.id":"ourcompany"}}],"amount":149.00,"currency":{"identifiers":{"currencyCode":"SEK"}}}
EOF
```

> **Streaming guide:** For controlling transaction chunk size (`X-Transaction-Count`), having the answer of a write delivered streamed, and handling mid-stream errors, see [`features/streaming.md`](../../features/streaming.md).

---

## SQL Export Serialization

The API supports SQL-compatible output serialization for exporting data to MSSQL Server and other SQL databases. SQL support is implemented as serializers that consume an intermediary format.

> **Specification:** See [SQL Export](../../features/sql-export.md) for the complete SQL export specification.

<a id="sqlstatement-intermediary-format"></a>
### The Statement Objects

The SQL serializer consumes an array of statement objects representing SQL operations:

| Statement object | Members |
|---|---|
| `{"DELETE FROM": …, "WHERE": {…}}` | the table as a text; `WHERE` is an object of column to a list of values |
| `{"INSERT INTO": …, "VALUES": […]}` | the table as a text; `VALUES` is a list of row objects, column to value |
| `{"MERGE INTO": …, "ON": […], "VALUES": […]}` | the table as a text; `ON` is a list of column names; `VALUES` is a list of row objects |
| `{"UPDATE": …, "SET": {…}, "WHERE": {…}}` | the table as a text; `SET` is an object of column to value; `WHERE` is an object of column to a list of values |
| `{"GO": true}` | a batch separator |
| `{"--": …}` | a comment line, a text |

### Statement Examples

**DELETE Statement:**
```javascript
// Input
{ "DELETE FROM": "HeadsReceipt", "WHERE": { "ReceiptObjectID": [1001, 1002] } }

// Output
DELETE FROM [HeadsReceipt] WHERE [ReceiptObjectID] IN (1001, 1002)
```

**INSERT Statement:**
```javascript
// Input
{ "INSERT INTO": "HeadsReceipt", "VALUES": [
  { ReceiptObjectID: 1001, SellerID: "S001", Total: 1250.25 },
  { ReceiptObjectID: 1002, SellerID: "S001", Total: 890.50 }
]}

// Output
INSERT INTO [HeadsReceipt] ([ReceiptObjectID], [SellerID], [Total])
VALUES (1001, N'S001', 1250.2500), (1002, N'S001', 890.5000)
```

**MERGE Statement (Upsert):**
```javascript
// Input
{ "MERGE INTO": "HeadsReceipt", "ON": ["ReceiptObjectID"], "VALUES": [
  { ReceiptObjectID: 1001, SellerID: "S001", Total: 1250.25 }
]}

// Output
MERGE INTO [HeadsReceipt] AS t
USING (VALUES (1001, N'S001', 1250.2500)) AS s ([ReceiptObjectID], [SellerID], [Total])
ON t.[ReceiptObjectID] = s.[ReceiptObjectID]
WHEN MATCHED THEN UPDATE SET t.[SellerID] = s.[SellerID], t.[Total] = s.[Total]
WHEN NOT MATCHED THEN INSERT ([ReceiptObjectID], [SellerID], [Total])
  VALUES (s.[ReceiptObjectID], s.[SellerID], s.[Total]);
```

**UPDATE Statement:**
```javascript
// Input
{ "UPDATE": "HeadsReceipt", "SET": { "Total": 1300.50 }, "WHERE": { "ReceiptObjectID": [1001] } }

// Output
UPDATE [HeadsReceipt] SET [Total] = 1300.5000 WHERE [ReceiptObjectID] IN (1001)
```

**Batch Separator:**
```javascript
// Input
{ "GO": true }

// Output
GO
```

**Comment:**
```javascript
// Input
{ "--": "Exported from CommerceOS API" }

// Output
-- Exported from CommerceOS API
```

### Delete-then-Insert Pattern (Sync Mode)

For synchronizing data to an external database, use the delete-then-insert pattern:

```javascript
[
  { "--": "Sync HeadsReceipt" },
  { "DELETE FROM": "HeadsReceipt", "WHERE": { "ReceiptObjectID": [1001, 1002] } },
  { "INSERT INTO": "HeadsReceipt", "VALUES": [
    { ReceiptObjectID: 1001, SellerID: "S001", Total: 1250.25 },
    { ReceiptObjectID: 1002, SellerID: "S001", Total: 890.50 }
  ]},
  { "GO": true },
  { "--": "Sync HeadsProductReceiptItem" },
  { "DELETE FROM": "HeadsProductReceiptItem", "WHERE": { "ReceiptObjectID": [1001, 1002] } },
  { "INSERT INTO": "HeadsProductReceiptItem", "VALUES": [
    { ReceiptItemObjectID: 10001, ReceiptObjectID: 1001, ProductID: "SKU-001", Quantity: 2 },
    { ReceiptItemObjectID: 10002, ReceiptObjectID: 1001, ProductID: "SKU-002", Quantity: 1 }
  ]},
  { "GO": true }
]
```

### Type Inference

The serializer writes each value by its JSON type:

| Value | SQL Output |
|---------|------------|
| text | `N'escaped value'` |
| whole number | `123` |
| number with decimals | `123.4500` |
| true/false | `1` or `0` |
| null | `NULL` |
| date-time | `'2024-12-18T10:30:00.000'` |

### Content Negotiation

`application/sql` prints statement objects, not records. To produce SQL, map the collection with a **mapped type** whose body answers statement objects.

**Important:** Raw API resources like `/receipts` return receipt objects, not SQL statements. `Accept: application/sql` on a plain resource such as `/v1/receipts` answers `400`.

**Default CSV Mapped Types:**

The following CSV-producing mapped types are there on a tenant set up with the default mapped types. `GET /v1/mapped-types/mappedTypeName=com.heads.receipt-csv` tells: it answers the mapped type, or `null` when the tenant has none, and `~map(com.heads.receipt-csv)` then answers `404`.

| Mapped Type | Description |
|-------------|-------------|
| `com.heads.receipt-csv` | Flattens receipt to CSV row columns |
| `com.heads.receipt-item-csv` | Flattens receipt items to CSV rows |
| `com.heads.receipt-payment-csv` | Flattens receipt payments to CSV rows |

`com.heads.receipts-zip` is there too and is no working bundle: its body ends in `"$first"`, and `~map(com.heads.receipts-zip)` answers `200` `null`. Make a bundle of your own that ends in `"~first"`, as `com.example.receipt-bundle` under [Mapped Type Patterns](#mapped-type-patterns); see [Mapped Types → Default Mapped Types](../../reference/mapped-types.md#default-mapped-types).

> **Note:** SQL-producing mapped types (INSERT, DELETE, MERGE) are **not included by default** and must be created manually using the custom mapped type examples below. The default mapped types are CSV export formats only.

**Usage examples with the default CSV types:**

```bash
# Export receipts as CSV
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~take(10)~map(com.heads.receipt-csv)" \
  -H "Accept: application/vnd.ms-sqlserver.csv"

# One object for all receipts (receipts + items), with the bundle com.example.receipt-bundle made above
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~map(com.example.receipt-bundle)" \
  -H "Accept: application/json"
# {"receipts": [{"Receipt ID": "EXA00000000001", …}, …], "items": [{"Receipt ID": "EXA00000000001", "Product name": "Anchor bolt", …}, …]}
```

**Usage with custom SQL mapped types (after creating them):**

```bash
# INSERT statement (after creating com.example.receipt-sql-insert)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~take(10)~map(com.example.receipt-sql-insert)" \
  -H "Accept: application/sql"

# DELETE statement (after creating com.example.receipt-sql-delete)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~take(10)~map(com.example.receipt-sql-delete)" \
  -H "Accept: application/sql"
```

**CSV format (works with flat objects):**

The CSV serializer (`application/vnd.ms-sqlserver.csv`) accepts flat object arrays and produces RFC 4180 CSV. This can work with existing CSV-producing mapped types:

```bash
# CSV export using existing mapped type
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~take(10)~map(com.heads.receipt-csv)" \
  -H "Accept: application/vnd.ms-sqlserver.csv"
```

**Serializer parameters, and what a bad one answers:**

```bash
# Batch size and streaming, both honored on the Accept header
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~take(10000)~map(com.example.receipt-sql-insert)" \
  -H "Accept: application/sql;stream=true;batchSize=100"

# The literal token null is a legal value for mode - "use the default"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/receipts~take(10)~map(com.example.receipt-sql-insert)" \
  -H "Accept: application/sql;mode=null"

# A value the parameter cannot take is a 400 naming it - not an empty body
curl -sS -u ":banana" "https://example.app.heads.com/api/v1/receipts~take(10)~map(com.example.receipt-sql-insert)" \
  -H "Accept: application/sql;mode=upsert"
# {"@type":"bad request","error":"The request was invalid and could not be processed.",
#  "details":"Invalid content type parameter 'mode=upsert', which takes 'insert' or 'sync' or 'merge' or null"}
```

A parameter *name* the serializer does not recognize is ignored instead — `;charset=utf-8` is fine, and so is `;batchSiz=100`, which quietly does nothing. See [Accept parameter tolerance](../../reference/overview.md#accept-parameter-tolerance).

**Creating custom SQL-producing mapped types:**

SQL mapped types use an array-body with `$prior` and `"~first"` to collect multiple items and emit statement objects. The `~map` operator always returns one result per source item; for aggregation into a single result, use an array body ending with `"~first"`.

**Example: INSERT mapped type**
```json
{
  "identifiers": {"mappedTypeName": "com.example.receipt-sql-insert"},
  "active": true,
  "body": [
    {
      "INSERT INTO": "@dbo.HeadsReceipt",
      "VALUES": "$prior~map(com.example.receipt-sql-row)"
    },
    "~first"
  ]
}
```

**Example: Row mapper for VALUES**
```json
{
  "identifiers": {"mappedTypeName": "com.example.receipt-sql-row"},
  "active": true,
  "body": {
    "ReceiptObjectID": "identifiers/key",
    "ReceiptID": "identifiers/receiptID",
    "SellerID": "seller/identifiers/com.example.storeId",
    "SellerName": "seller/name",
    "Timestamp": "timestamp",
    "CurrencyCode": "currencyCode",
    "TotalAmount": "totalAmount/num"
  }
}
```

**Example: DELETE mapped type**
```json
{
  "identifiers": {"mappedTypeName": "com.example.receipt-sql-delete"},
  "active": true,
  "body": [
    {
      "DELETE FROM": "@dbo.HeadsReceipt",
      "WHERE": {
        "ReceiptObjectID": "$prior/*identifiers/*key"
      }
    },
    "~first"
  ]
}
```

**Example: MERGE (upsert) mapped type**
```json
{
  "identifiers": {"mappedTypeName": "com.example.receipt-sql-merge"},
  "active": true,
  "body": [
    {
      "MERGE INTO": "@dbo.HeadsReceipt",
      "ON": ["@ReceiptObjectID"],
      "VALUES": "$prior~map(com.example.receipt-sql-row)"
    },
    "~first"
  ]
}
```

Key patterns:
- `[{...}, "~first"]`: An array body whose template reads `$prior` and whose last step is `"~first"` answers one object for the whole collection
- A leading `@`: makes the rest a literal string rather than a selector (e.g. `@dbo.HeadsReceipt` is the text `dbo.HeadsReceipt`). This is the mapping language's string literal, not the `@value` write directive — see [Resource Patterns → Write Envelopes](../../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value)
- `$prior~map(...)`: References the parent collection and maps each item
- `$prior/*identifiers/*key`: Collects a member of every item into an array (`$prior~just(identifiers)/*identifiers/*key` answers the same list). With `Accept: application/sql` the DELETE template answers `DELETE FROM [dbo].[HeadsReceipt] WHERE [ReceiptObjectID] IN (N'…', N'…')`
- `$prior` is the collection before a `~where` or a `~take` in the path: `/v1/receipts~take(10)~map(com.example.receipt-sql-insert)` emits a row for every receipt, not for ten. For the receipts that reached the `~map`, write `$root` where the templates above say `$prior`: `"VALUES": "$root~map(com.example.receipt-sql-row)"`, `"$root/*identifiers/*key"`
- Over no receipts at all the request answers `404` `not found`: there is no first entry for `"~first"`

### SQL Server CSV Format

The `application/vnd.ms-sqlserver.csv` content type produces RFC 4180 compliant CSV optimized for SQL Server BULK INSERT:

```csv
ReceiptObjectID,SellerID,SellerName,ReceiptDate,Total,Currency
1001,S001,Store Stockholm,2024-12-18T10:30:00.000,1250,SEK
1002,S001,Store Stockholm,2024-12-18T11:45:00.000,890.5,SEK
```

A value is quoted only where it holds a comma, a quote or a line break. A time mapped as text (`timestamp/str`) prints as in JSON, with the `Z`.

Import into SQL Server:
```sql
BULK INSERT [target_table]
FROM 'data.csv'
WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, CODEPAGE = '65001');
```

### Security

All identifiers and string values are properly escaped:

- **String values:** Single quotes escaped with `''`, wrapped in `N'...'` for Unicode
- **Identifiers:** Wrapped in `[brackets]`, closing brackets doubled `]]`
- **SQL injection protection:** The system generates SQL output but does NOT execute it

---

## Notes

1. **External IDs**: Use reverse domain notation for namespacing (e.g., `com.example.customerId`)
2. **URL Encoding**: Special characters must be URL-encoded (space = `%20`, etc.)
3. **camelCase Paths**: Nested members use camelCase: `customerRelations`, `childCategories`, `assortmentContexts`, `oauth2Clients`, `roleAssignments`
4. **Agent References**: Use `{"identifiers": {...}}` to reference existing agents in relationships
5. **Store Owner**: Stores use `owner` (not `parent`) to reference the owning company
6. **Product Groups**: Assign products via `parentGroup` on the product, NOT via the group's `members`
7. **DELETE Limitations**: A `DELETE` that routes is a `200` (a member that cannot be cleared refuses it with a `400` instead), but the body reports what it removed — `{"deletedCount": 0, "info": "Nothing happened"}`, or no body at all, means nothing was. Check the count rather than the status ([What a `DELETE` reports](../../reference/overview.md#what-a-delete-reports))
