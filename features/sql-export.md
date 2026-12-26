# SQL Output Serialization

## 1. Overview

The CommerceOS API prints SQL text for loading data into Microsoft SQL Server and other SQL databases. SQL output is a response format, asked for with the `Accept` header. It prints statement objects, and a [mapped type](../reference/mapped-types.md) makes them: the mapped type turns each record into one or more statement objects, and the format writes each as a line of SQL.

### 1.1 Key Characteristics

| Aspect | Behavior |
|--------|----------|
| Input | Statement objects (`{"INSERT INTO": …, "VALUES": […]}` and the others of [§ 3](#3-intermediary-format)), made by a mapped type. A collection of ordinary resources answers `400` |
| Primary Format | `application/sql` — SQL INSERT/DELETE/MERGE/UPDATE statements |
| Secondary Format | `application/vnd.ms-sqlserver.csv` — CSV for SQL Server BULK INSERT, from flat rows |
| Table Names | Written in the statement objects, not in a parameter |
| Streaming | With `;stream=true`, sent in groups of `batchSize` statements (default 1000) |
| Array/Object Handling | **SQL:** refused with `400`; flatten in the mapped type. **CSV:** printed as JSON text |
| Mode Parameter | `mode=insert|sync|merge|null` is accepted and changes nothing: the four values answer the same bytes |
| Operator | None — SQL output is a format only |

### 1.2 Scope

**Available:**
- SQL INSERT, DELETE, MERGE, UPDATE, GO, and comment statement serialization
- Content negotiation via `Accept: application/sql` and `Accept: application/vnd.ms-sqlserver.csv`
- Configurable batch sizes for streaming large datasets
- Proper SQL escaping for injection prevention

**Not Available:**
- Direct database connections (output only)
- Built-in schema generation endpoints
- API-type-to-SQL-type mapping layer
- ZIP bundle exports
- Real-time CDC replication

---

## 2. Using SQL Output

### 2.1 Content Negotiation

Request SQL output by setting the `Accept` header:

```http
GET /v1/products~map(com.example.product-sql-insert)
Accept: application/sql
```

Or for CSV format compatible with SQL Server BULK INSERT:

```http
GET /v1/products~map(com.example.product-csv-row)
Accept: application/vnd.ms-sqlserver.csv
```

Short-form content type is also accepted:

```http
GET /v1/products~map(com.example.product-sql-insert)
Accept: sql
```

The same short name also works as a file extension, selecting the format without a
header — `GET /v1/products~map(com.example.product-sql-insert).sql`. Put it at the end of the path: on the member
(`/v1/products.sql~map(…)`) it is not read where an operator after it holds a `/`. See
[Format by path suffix](../reference/overview.md#format-by-path-suffix).

A collection that was not mapped to statement objects answers `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "SQL output expects data in the SQL intermediate format, not ordinary API resources. Convert the resource data with a type mapping first, then request SQL from the mapped result (for example, /v1/people~map(<sql-mapped-type>).sql)."
}
```

### 2.2 Serializer Parameters

Parameters are passed via the Accept header after a semicolon:

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `batchSize` | int | 1000 | Statements per batch (a multi-row INSERT counts as one statement) |
| `stream` | boolean | `false` | Serialize and send batches incrementally instead of assembling the whole body first — see [§ 8.1](#81-sql-statement-batching) |
| `mode` | `insert` \| `sync` \| `merge` \| `null` | `insert` | Accepted, and changes nothing in the output — see the note below. `null` is a legal fourth spelling meaning "use the default" |

**Example:**
```http
Accept: application/sql; batchSize=500
```

> **Note:** The `mode` parameter is accepted and not used: a mapped type cannot read it, and the statements are printed as the mapped type made them. Which statements an export holds is decided in the mapped type.

> **A value outside the enum is a `400` that names the parameter.** `mode` accepts `insert`, `sync`, `merge` and the literal token `null` — nothing else:
>
> ```
> Accept: application/sql;mode=upsert
> → 400  Invalid content type parameter 'mode=upsert', which takes 'insert' or 'sync' or 'merge' or null
>
> Accept: application/sql;batchSize=abc
> → 400  Invalid content type parameter 'batchSize=abc', which takes number?
> ```
>
> The same holds for a non-boolean `stream` (`;stream=truex`). Parameters the format does not recognize at all — `charset`, `q`, a misspelled name — are ignored harmlessly, so a typo in the *name* is silent where a typo in the *value* is not. See [Accept parameter tolerance](../reference/overview.md#accept-parameter-tolerance).
>
> `null` is case-insensitive and tolerates surrounding spaces (`;mode=NULL`, `;mode= null `), but `;mode=nullx` and an empty `;mode=` are both rejected. Since `mode` has no effect on the output, all four accepted values produce byte-identical SQL — the token is worth knowing only so that a client emitting `null` for "unset" is not surprised by a `400`.
>
> In the OpenAPI spec the parameter publishes `"enum": ["insert", "sync", "merge"]` with `"nullable": true` beside it — the token is the nullable flag rather than a fourth enum member, and the property's `description` says so. A generated client typing `mode` as a three-value enum is not contradicting this page.

**`application/vnd.ms-sqlserver.csv` has a different set.** The two formats do not share their parameters: `batchSize` and `mode` are declared by `application/sql`, and the SQL Server CSV format declares these instead.

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `delimiter` | string | `,` | Field separator |
| `nullValue` | string | *(empty string)* | The text written in place of a null |
| `stream` | boolean | `false` | Serialize and send incrementally — see [Streaming](streaming.md) |

Anything else is a name it does not recognize, so it is absorbed and ignored without an error — including `arrayDelimiter` and `quoteChar`, which belong to `text/csv` and have no counterpart here.

> **A comma, a semicolon and whitespace must be quoted as a `delimiter`**, on this format or on `text/csv` — they separate the header itself, so `;delimiter=";"` is the RFC 2045 spelling that carries one through. Written plainly they are lost: `;delimiter=,` and `;delimiter=<whitespace>` answer `200` with the fields run together, `;delimiter=;` answers `400`, and `;delimiter=%3B` sets the delimiter to the literal text `%3B`. Any other string needs no quotes, and `nullValue` takes the same treatment (`;nullValue=";"`). See [Gotcha 45](../reference/common-gotchas.md#45-three-csv-delimiters-must-be-quoted-in-an-accept-header) and [CSV serializer parameters](../reference/overview.md#csv-serializer-parameters).

---

## 3. Intermediary Format

`application/sql` prints a list of statement objects. A mapped type makes them. Table names, column names and values stand in the statement objects. Read the same request as JSON to see the objects a mapped type made.

### 3.1 Statement Types

| Statement object | Members |
|---|---|
| `{"DELETE FROM": …, "WHERE": {…}}` | the table; `WHERE` is an object of column to a list of values |
| `{"INSERT INTO": …, "VALUES": […]}` | the table; `VALUES` is a list of rows, each an object of column to value |
| `{"MERGE INTO": …, "ON": […], "VALUES": […]}` | the table; `ON` is the list of key columns; `VALUES` as for an insert |
| `{"UPDATE": …, "SET": {…}, "WHERE": {…}}` | the table; `SET` is an object of column to value; `WHERE` as for a delete |
| `{"GO": true}` | a batch separator. The value is the boolean `true`; the text `"true"` answers `400` `SQL serialization error: GO must be true` |
| `{"--": …}` | a comment line |

### 3.2 Statement Examples

Each block shows the statement object as the mapped request answers it in JSON, then the line `application/sql` prints for it.

**DELETE:**
```javascript
{ "DELETE FROM": "dbo.Products", "WHERE": { "SKU": ["SKU-001", "SKU-002"] } }
```
```sql
DELETE FROM [dbo].[Products] WHERE [SKU] IN (N'SKU-001', N'SKU-002')
```

**INSERT:** one statement for all rows of `VALUES`, on two lines. The columns are those of the first row. A later row prints `NULL` for a column it lacks, and a column that only a later row has is not printed.
```javascript
{ "INSERT INTO": "dbo.Products", "VALUES": [
  { "SKU": "SKU-001", "Name": "Shirt, Blue", "Price": 29.99, "Qty": 3 },
  { "SKU": "SKU-002", "Name": "it's a test", "Price": 49.99 }
]}
```
```sql
INSERT INTO [dbo].[Products] ([SKU], [Name], [Price], [Qty])
            VALUES (N'SKU-001', N'Shirt, Blue', 29.9900, 3), (N'SKU-002', N'it''s a test', 49.9900, NULL)
```

**MERGE (upsert):**
```javascript
{ "MERGE INTO": "dbo.Products", "ON": ["SKU"], "VALUES": [
  { "SKU": "SKU-001", "Name": "Shirt, Blue", "Price": 29.99 }
]}
```
```sql
MERGE INTO [dbo].[Products] AS t
USING (VALUES (N'SKU-001', N'Shirt, Blue', 29.9900)) AS s ([SKU], [Name], [Price])
ON t.[SKU] = s.[SKU]
WHEN MATCHED THEN UPDATE SET t.[Name] = s.[Name], t.[Price] = s.[Price]
WHEN NOT MATCHED THEN INSERT ([SKU], [Name], [Price]) VALUES (s.[SKU], s.[Name], s.[Price]);
```

**UPDATE:**
```javascript
{ "UPDATE": "dbo.Products", "SET": { "Price": 34.99 }, "WHERE": { "SKU": ["SKU-001"] } }
```
```sql
UPDATE [dbo].[Products]
            SET [Price] = 34.9900
            WHERE [SKU] IN (N'SKU-001')
```

**Batch separator:**
```javascript
{ "GO": true }
```
```sql
GO
```

**Comment:**
```javascript
{ "--": "Exported from CommerceOS API" }
```
```sql
-- Exported from CommerceOS API
```

### 3.3 Delete-then-Insert Pattern

A common sync pattern that clears and repopulates data: a comment, a delete, an insert and a separator for each record. A mapped type whose body is one object makes one statement for each record. For several, write an array body of two steps: a template with the statements in a list, then a step that flattens the lists into one. [§ 10](#10-complete-example) runs it.

```json
[
  { "statements": [
      { "--": "'Product sync'" },
      { "DELETE FROM": "'dbo.Products'", "WHERE": { "SKU": ["identifiers/com.example.sku"] } },
      { "INSERT INTO": "'dbo.Products'", "VALUES": [{ "SKU": "identifiers/com.example.sku", "Name": "name" }] },
      { "GO": true }
  ]},
  "*statements~flat"
]
```

An array body whose elements are the statements themselves does not do this: the elements of an array body are [steps](../reference/mapped-types.md#array-body-pipeline), each applied to the result of the one before, and the answer is the last step's.

---

## 4. Creating Mapped Types for SQL Export

A mapped type turns each record into statement objects. A text in a mapped type is a selector, so a table name and a comment are written as literals, in single quotes: `"'dbo.Products'"`.

### 4.1 Single-Row INSERT Mapped Type

Each source item produces one INSERT statement:

```http
POST /v1/mapped-types
Content-Type: application/json

[{
  "identifiers": { "mappedTypeName": "com.example.product-sql-insert" },
  "active": true,
  "body": {
    "INSERT INTO": "'dbo.Products'",
    "VALUES": [{
      "SKU": "identifiers/com.example.sku",
      "ProductName": "name",
      "Status": "status"
    }]
  }
}]
```

The answer is `200` with the mapped type. Sent again under the same `mappedTypeName`, the request replaces the body.

Usage:
```http
GET /v1/products~where(identifiers/com.example.sku)~map(com.example.product-sql-insert)~take(100)
Accept: application/sql
```

**Output:**
```sql
INSERT INTO [dbo].[Products] ([SKU], [ProductName], [Status])
            VALUES (N'SKU-001', N'Shirt, Blue', N'Active')
INSERT INTO [dbo].[Products] ([SKU], [ProductName], [Status])
            VALUES (N'SKU-002', N'Widget', N'Active')
```

Each record gives its own INSERT statement.

The `~where(identifiers/com.example.sku)` keeps the products that have the identifier. Without it the export fails: a column whose selector reads an identifier the record does not have is refused, and the whole request answers `400` (`SQL serialization error`, with the column's name). A member that is `null`, and a path through one (`unit/name` on a product without a unit), prints `NULL`. Give a fallback where a value may be missing: `"identifiers/com.example.sku ?? ''"` prints `N''`.

### 4.2 DELETE Mapped Type

```http
POST /v1/mapped-types
Content-Type: application/json

[{
  "identifiers": { "mappedTypeName": "com.example.product-sql-delete" },
  "active": true,
  "body": {
    "DELETE FROM": "'dbo.Products'",
    "WHERE": {
      "SKU": ["identifiers/com.example.sku"]
    }
  }
}]
```

`GET /v1/products~where(identifiers/com.example.sku)~map(com.example.product-sql-delete)` with `Accept: application/sql`:

```sql
DELETE FROM [dbo].[Products] WHERE [SKU] IN (N'SKU-001')
DELETE FROM [dbo].[Products] WHERE [SKU] IN (N'SKU-002')
```

### 4.3 Flat Row Export for CSV

For CSV export, create a mapped type that makes flat rows, not statement objects:

```http
POST /v1/mapped-types
Content-Type: application/json

[{
  "identifiers": { "mappedTypeName": "com.example.product-csv-row" },
  "active": true,
  "body": {
    "SKU": "identifiers/com.example.sku",
    "ProductName": "name",
    "MaxDiscount": "maxDiscountPercentage/num",
    "Unit": "unit/name",
    "Status": "status"
  }
}]
```

Usage:
```http
GET /v1/products~where(identifiers/com.example.sku)~map(com.example.product-csv-row)~take(100)
Accept: application/vnd.ms-sqlserver.csv
```

**Output:**
```csv
SKU,ProductName,MaxDiscount,Unit,Status
SKU-001,"Shirt, Blue",12.5,,Active
SKU-002,Widget,0,,Active
```

Read a decimal member with `/num` (or `/str`) in a mapped row for this format, as `MaxDiscount` does. A mapped row that holds the decimal as it is (`"MaxDiscount": "maxDiscountPercentage"`) fails the export. A decimal of a record that was not mapped (`GET /v1/products~just(name,maxDiscountPercentage)`) needs nothing.

---

## 5. Value Conversion

`application/sql` writes each value of a statement as a SQL literal:

| Value in the statement object | SQL Output | Notes |
|---------|------------|-------|
| A text | `N'Shirt, Blue'` | Unicode string, single quotes doubled |
| A whole number (`3`, `123456789012345`) | `3`, `123456789012345` | As it is |
| A number with decimals (`29.99`, `1.23456`) | `29.9900`, `1.2346` | Four decimal places, rounded |
| A decimal member of the API (`"12.5"` in JSON, such as `maxDiscountPercentage`) | `12.5` | As it reads. With `/num` it is a number: `12.5000` |
| `true`, `false` | `1`, `0` | BIT-compatible |
| `null`, or a column the row lacks | `NULL` | SQL NULL |
| A date (`"2028-12-21T19:52:08.670Z"` in JSON) | `'2028-12-21T19:52:08.670'` | ISO 8601 without the `Z`, for DATETIME2 |
| An object | `400` | Flatten it in the mapped type |
| A list | `400` | Join it to one text, or write it to a table of its own |

### 5.1 Handling Nested Data

`application/sql` refuses a list or an object as a value with `400`. `application/vnd.ms-sqlserver.csv` prints one as its JSON text in one quoted field. `text/csv` prints an object as `key=value` pairs, not as JSON: see [What a value prints](../reference/overview.md#what-a-value-prints). For SQL output, flatten in the mapped type:

1. **Flatten nested objects** with paths:
   ```javascript
   // Instead of: { "Balance": "balance" }
   // Use flattened fields:
   {
     "Available": "balance/available",
     "Currency": "balance/currency",
     "ValidThru": "balance/validThru"
   }
   ```

2. **Join a list of texts** if you need it in a single column:
   ```javascript
   { "Gtins": "gtin~join(;)" }
   ```
   prints `N'7312345678909;7312345678916'`.

3. **Export to separate tables** for one-to-many relationships by creating multiple mapped types.

---

## 6. SQL Escaping and Security

### 6.1 String Escaping

All string values are escaped by doubling single quotes and wrapped in `N'...'` for Unicode:

| Value | Printed |
|---|---|
| `it's a test` | `N'it''s a test'` |
| `日本語` | `N'日本語'` |

### 6.2 Identifier Escaping

All identifiers (table names, column names) are wrapped in brackets with bracket-doubling. A dot in a table name separates schema and table:

| Name | Printed |
|---|---|
| `Column Name` | `[Column Name]` |
| `dbo.Products` | `[dbo].[Products]` |
| `Table]Name` | `[Table]]Name]` |

### 6.3 Security Notes

- Every text value is printed with its single quotes doubled
- Every identifier is printed in brackets
- The API does **not** execute the SQL it prints: the output is for a client to run
- An export reads through the same key as any other request, with its scopes

---

## 7. CSV Format Details

The `application/vnd.ms-sqlserver.csv` format prints CSV for SQL Server BULK INSERT. It takes rows that are objects: a mapped type's flat rows ([§ 4.3](#43-flat-row-export-for-csv)), or the records of a collection as they are.

### 7.1 Format Characteristics

- Header row with column names
- `null` is an empty field, or the text of the `nullValue` parameter (`;nullValue=NULL` prints `NULL`)
- Dot (`.`) decimal separator; a decimal prints as its number (`12.5`)
- A date prints as ISO 8601 without the `Z`: `2028-12-21T19:52:08.670`. A time mapped as text (`timestamp/str`) prints as in JSON, with the `Z`
- A field that holds the delimiter or a double quote is in double quotes, with the quotes inside it doubled: `"Shirt, Blue"`
- An object or a list prints as its JSON text in one quoted field: `"[""7312345678909"",""7312345678916""]"`, `"{""@type"":""wallet balance"",""available"":""500"",""currency"":""SEK"",""validThru"":""2028-12-21T19:52:08.670Z"",""status"":""active""}"`. An empty list prints `[]`. Inside the JSON text a date keeps its `Z` and a decimal its quotes

`GET /v1/wallets~just(walletId,initialAmount,validThru)` in this format:

```csv
@type,walletId,initialAmount,validThru
wallet,10000001,500,2028-12-21T19:52:08.670
wallet,10000002,125.5,2028-12-21T19:52:08.704
```

### 7.2 SQL Server Import

Import the CSV using BULK INSERT:

```sql
BULK INSERT [dbo].[Products]
FROM 'products.csv'
WITH (
    FORMAT = 'CSV',
    FIELDQUOTE = '"',
    FIRSTROW = 2,
    CODEPAGE = '65001'
);
```

---

## 8. Streaming and Batching

### 8.1 SQL Statement Batching

For large exports, the output is made in groups of `batchSize` statements. The parameter does not change the bytes of the body: there is no separator between two groups.

```http
GET /v1/receipts~map(com.example.receipt-sql-sync)
Accept: application/sql; batchSize=500
```

By default the whole body is assembled before any of it is sent. Add `;stream=true` to send the groups as the collection advances, a read batch of 200 groups at a time:

```http
GET /v1/receipts~map(com.example.receipt-sql-sync)
Accept: application/sql; stream=true; batchSize=500
```

What is sent is a whole `batchSize` group rather than a single statement. With 201 statements of which the last cannot be written, the default `batchSize` answers `400`, `batchSize=150` answers `200` with 150 statements and the marker of [§ 9.2](#92-mid-stream-errors), and `batchSize=100` answers `200` with 200 statements and the marker. Lower `batchSize` if you want bytes sooner.

> **Streaming does not bound memory.** It spreads memory growth over the response window, but peak usage is still proportional to the size of the export. The benefit is time-to-first-byte — which is what keeps a long export alive behind a client or proxy first-byte timeout.

### 8.2 CSV Row Streaming

`application/vnd.ms-sqlserver.csv;stream=true` sends the header row, then the rows a read batch (200) at a time. The body holds the same bytes as without the parameter. A row that cannot be built after the first ends the body with the marker of [§ 9.2](#92-mid-stream-errors) as its last line, without the `-- ` in front.

---

## 9. Error Handling

### 9.1 Validation Errors

Each statement is checked before it is written. A statement that cannot be written answers `400` `bad request`, with one of these texts in `details`:

| Condition | `details` |
|-----------|---------------|
| An object that is no statement (an ordinary resource, an unknown statement key) | `SQL output expects data in the SQL intermediate format, not ordinary API resources. …` ([§ 2.1](#21-content-negotiation)) |
| Empty `WHERE` | `SQL serialization error: DELETE statement requires at least one WHERE condition` |
| Empty `VALUES` list | `SQL serialization error: INSERT statement requires at least one row in VALUES` |
| `GO` with a value that is not `true` | `SQL serialization error: GO must be true` |
| A list as a value | `SQL serialization error: Arrays must be serialized as JSON columns or separate tables in column 'Gtins'. Value: ["7312345678909","7312345678916"]` |
| An object as a value | `SQL serialization error: Objects must be flattened or serialized as JSON columns in column 'Balance'. Value: {"available":"500","currency":"SEK",…}` |

### 9.2 Mid-Stream Errors

With `;stream=true`, a request whose first record cannot be built answers an ordinary error status. A failure on any later record answers `200` with the records before it. It is appended to the body as one more line, written as a SQL comment:

```sql
INSERT INTO [dbo].[Products] ([SKU], [ProductName])
            VALUES (N'SKU-200', N'Gizmo')
-- {"@type":"mid-stream error","error":"An error occured while streaming the response body. The status code and headers might still indicate success.","innerError":{"@type":"bad request","error":"The request was invalid and could not be processed.","details":"SQL serialization error: …"}}
```

A failure in the first `batchSize` group is not such a failure: nothing was sent, and the request answers `400`.

`innerError` is the ordinary error body the same failure would have produced as an HTTP error response, `@type` included — so the handler you already have for error responses reads it unchanged.

Without `;stream=true` the same failure is reported as a proper HTTP error status and carries no SQL at all — so a buffered export gives you a clean failure signal, at the cost of a slower first byte.

**An export that answers an error status has a JSON error body, never SQL statements.** That holds for `application/sql` and `application/vnd.ms-sqlserver.csv` alike, buffered or streamed, so check the status code before feeding a response file to a SQL client, and the last line of a streamed one — see [Error response framing](../reference/overview.md#error-response-framing). Either way, test your mapped types with small datasets before production use to catch validation errors early. See [Streaming](streaming.md#4-error-handling) for the full contract.

---

## 10. Complete Example

### 10.1 Setup: Create SQL Export Mapped Type

```http
POST /v1/mapped-types
Content-Type: application/json

[{
  "identifiers": { "mappedTypeName": "com.example.receipt-sql-sync" },
  "active": true,
  "body": [
    {
      "statements": [
        { "--": "'Receipt sync'" },
        {
          "DELETE FROM": "'dbo.Receipts'",
          "WHERE": { "ReceiptID": ["identifiers/receiptID"] }
        },
        {
          "INSERT INTO": "'dbo.Receipts'",
          "VALUES": [{
            "ReceiptID": "identifiers/receiptID",
            "Store": "seller/name",
            "Timestamp": "timestamp",
            "Total": "totalAmount"
          }]
        },
        { "GO": true }
      ]
    },
    "*statements~flat"
  ]
}]
```

The first step makes, for each receipt, an object with the four statements in a list. The second step reads the lists and joins them into one list of statements.

### 10.2 Export Receipts to SQL

```http
GET /v1/receipts~where(timestamp>=2026-12-01)~map(com.example.receipt-sql-sync)
Accept: application/sql; batchSize=100
```

**Response:**
```sql
-- Receipt sync
DELETE FROM [dbo].[Receipts] WHERE [ReceiptID] IN (N'S0100000000001')
INSERT INTO [dbo].[Receipts] ([ReceiptID], [Store], [Timestamp], [Total])
            VALUES (N'S0100000000001', N'Example Floby', '2026-12-10T10:00:00.000', 250)
GO
-- Receipt sync
DELETE FROM [dbo].[Receipts] WHERE [ReceiptID] IN (N'S0200000000001')
INSERT INTO [dbo].[Receipts] ([ReceiptID], [Store], [Timestamp], [Total])
            VALUES (N'S0200000000001', N'Example Stockholm', '2026-12-22T10:01:00.000', 125)
GO
```

The export leaves the mapped types on the tenant and nothing else. `PATCH /v1/mapped-types/mappedTypeName=com.example.receipt-sql-sync` with `{"body": null}` empties one: `~map` with its name then answers `404`.

---

## 11. References

- [RFC 4180 - CSV Format](https://tools.ietf.org/html/rfc4180)
- [SQL Server BULK INSERT](https://learn.microsoft.com/en-us/sql/t-sql/statements/bulk-insert-transact-sql)
- [SQL Server MERGE](https://learn.microsoft.com/en-us/sql/t-sql/statements/merge-transact-sql)
