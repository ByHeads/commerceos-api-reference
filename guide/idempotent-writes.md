# Writes That Are Safe to Send Twice

A sync that retries sends some requests twice: after a timeout, after a restart, after a batch that failed half way. This guide takes a small catalogue sync from its first request to its last and shows, request by request, how to write so that the second send changes nothing. At the end you have brands, products, labels and one stock adjustment that were each written twice and exist once, and you know what every refusal on the way means for a retry.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Overview → External Identifiers](../reference/overview.md#external-identifiers) | [Overview → HTTP Methods](../reference/overview.md#http-methods) | [Resource Patterns → Write Envelopes](../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value) | [Resource Patterns → Array Write Operations](../reference/resource-patterns.md#array-write-operations)

---

## Before you start

**Scopes.** The requests of this guide write four areas:

| Scope | What the guide writes under it |
|---|---|
| `products:write` | Brands and products |
| `labels:write` | Labels, and the labels of a product |
| `stock:write` | A stock place, a stock adjustment reason and a stock adjustment ([step 6](#step-6--a-write-that-must-happen-once)) |
| `supply-chains:write` | The store that owns the stock place, in the setup below |

See [Credentials → Every write scope has a read twin](../reference/credentials.md#every-write-scope-has-a-read-twin) for the scope tables.

**What must exist.** Step 6 books stock at a stock place, so it needs a store, a stock place the store owns and a stock adjustment reason. If you have them, use yours. If not, these three requests make them:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/stores" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.storeId": "north"}, "name": "North store"}]'

curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/stock-places" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.placeId": "north-floor"}, "name": "North floor",
        "owner": {"identifiers": {"com.example.storeId": "north"}}}]'

curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustment-reasons" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.reasonId": "restock"}, "name": "Restock", "direction": "Increase"}]'
```

Each answers `200` with the object. Each is already written the way this guide teaches: a `PUT` to the collection, with an identifier of your own on the element. Send any of them a second time and the answer is `200` with the same object under the same `key`.

---

## Step 1 — Name every object by an identifier of your own

The rule everything else rests on: **every element you write carries an identifier from your own system**. A write to a collection looks each element up by its identifiers. It updates the object that carries them, and creates one when none does.

Write a brand:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/brands" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.brandId": "acme"}, "name": "Acme"}]'
```

The answer is `200`:

```json
[
  {
    "@type": "brand",
    "identifiers": {
      "@type": "common identifiers",
      "key": "<key of Acme>",
      "com.example.brandId": "acme"
    },
    "name": "Acme"
  }
]
```

Send the same request again. The answer is the same `200` with the same `key`: the brand was found by `com.example.brandId=acme` and written, and there is still one brand.

Write two products of the brand. The brand is named by its identifier too, so the request does not depend on a key you would have had to read first. The selection after the body indicator `@` keeps the answer short ([Overview → What a Write Answers](../reference/overview.md#what-a-write-answers)):

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/@products~just(identifiers,name,brand)" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.sku": "W-1"}, "name": "Widget",
        "brand": {"identifiers": {"com.example.brandId": "acme"}}},
       {"identifiers": {"com.example.sku": "W-2"}, "name": "Gadget",
        "brand": {"identifiers": {"com.example.brandId": "acme"}}}]'
```

The answer is `200`:

```json
[
  {
    "@type": "product",
    "identifiers": {"@type": "common identifiers", "key": "<key of W-1>", "com.example.sku": "W-1"},
    "name": "Widget",
    "brand": {
      "@type": "brand",
      "identifiers": {"@type": "common identifiers", "key": "<key of Acme>", "com.example.brandId": "acme"},
      "name": "Acme"
    }
  },
  {
    "@type": "product",
    "identifiers": {"@type": "common identifiers", "key": "<key of W-2>", "com.example.sku": "W-2"},
    "name": "Gadget",
    "brand": {"…": "the same brand"}
  }
]
```

Sent again it answers the same two products under the same keys. A count confirms it: `GET /v1/products~where(identifiers/com.example.sku=W-1)/length` answers `200` `1`.

An identifier key has exactly three dot-separated segments (`com.example.sku`). A key of another shape is refused with `400` `failed coercion`: see [Overview → A Malformed Identifier Key Is Refused](../reference/overview.md#a-malformed-identifier-key-is-refused).

**An element without an identifier is a new object every time.** The same body, sent twice:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '[{"title": "No identifier"}]'
```

Both answers are `200`, each with a label under a key of its own. There are two labels titled `No identifier` afterwards, and nothing in a retry can tell that the first one was its own.

**A single `POST`ed object is the one form that refuses a second send.** For a retry that is a refusal to handle, not a write that is safe:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/brands" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.brandId": "acme"}, "name": "Acme"}'
```

The answer is `409`:

```json
{
  "@type": "conflict",
  "error": "This resource, or a resource with these identifiers, already exists.",
  "suggestion": "Try PATCH with array body to modify array elements.",
  "conflictingResource": {
    "identifiers": {"com.example.brandId": "acme"},
    "name": "Acme"
  }
}
```

Send an array body, or a `PUT`, and the second send is an update.

---

## Step 2 — At an object's address, `PUT` creates and `PATCH` does not

An identifier is also an address. A `PUT` at an identifier that nothing holds creates the object with that identifier:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=outlet" \
  -H "Content-Type: application/json" \
  -d '{"title": "Outlet"}'
```

The answer is `200`:

```json
{
  "@type": "label",
  "identifiers": {
    "@type": "common identifiers",
    "key": "<key of outlet>",
    "com.example.labelId": "outlet"
  },
  "title": "Outlet",
  "appliedToCount": 0,
  "requiredProperties": [],
  "applicableOnlyTo": ["TraitInstance"]
}
```

The same request sent again answers the same label under the same `key`. So a `PUT` at an identifier is safe to send twice, whether or not the first send arrived.

A `PATCH` at an identifier that nothing holds creates nothing. No label has `com.example.labelId=clearance`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=clearance" \
  -H "Content-Type: application/json" \
  -d '{"title": "Clearance"}'
```

The answer is `404`:

```json
{
  "@type": "not found",
  "error": "The requested resource was not found.",
  "url": "/v1/labels/com.example.labelId=clearance"
}
```

Nothing is written. Read the `404` as "the object this update was meant for is not there": either the create that should have come first did not arrive, or the identifier is wrong. A `GET` of the same address answers `200` `null`, so use the write's status, not a read's, to tell. The table of what each verb answers at an address that names nothing is in [Overview → A Write Through an Element That Is Not There Answers `404`](../reference/overview.md#a-write-through-an-element-that-is-not-there-answers-404).

**A write needs a body.** A client that retries a request and loses the body on the way gets a refusal, and the object is untouched:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=outlet"
```

The answer is `400`:

```json
{
  "@type": "no request body",
  "error": "PUT requests require a request body."
}
```

The message names the verb. `{}` and `null` are bodies: see [Overview → A Write Needs a Body](../reference/overview.md#a-write-needs-a-body).

---

## Step 3 — Create only: `"@if": "!$this"`

Steps 1 and 2 write the same values on every send. That is wrong for an object your system creates and somebody else then edits: the retry, or the next run, would write the first values over the edit. Put the condition `"@if": "!$this"` on the element. `$this` is the object the identifiers find, so the element is written only when there is none:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.labelId": "new"}, "@if": "!$this", "title": "New this week"}]'
```

The answer is `200`, and the label is created:

```json
[
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of new>", "com.example.labelId": "new"},
    "title": "New this week",
    "appliedToCount": 0,
    "requiredProperties": [],
    "applicableOnlyTo": ["TraitInstance"]
  }
]
```

Somebody renames the label in the meantime (`PATCH /v1/labels/com.example.labelId=new` with `{"title": "Just in"}`). Then the sync sends its request again, unchanged. The answer is `200`:

```json
[
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of new>", "com.example.labelId": "new"},
    "title": "Just in",
    "appliedToCount": 0,
    "requiredProperties": [],
    "applicableOnlyTo": ["TraitInstance"]
  }
]
```

The write was skipped, and the answer is the label as it stands. **The status is `200` both times.** It does not tell "created" from "was there": compare the answer with what you sent. Here the title differs.

The condition can stand on one member instead of the whole element. The label `outlet` has a title, so this writes nothing:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=outlet" \
  -H "Content-Type: application/json" \
  -d '{"title": {"@if": "!$this", "@value": "Outlet goods"}}'
```

The answer is `200` with the label, `"title": "Outlet"`. On a member, `$this` is the member's stored value, so this form sets a value only where none is set.

The selector language and the other directives are in [Resource Patterns → Write Envelopes](../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value).

---

## Step 4 — Update only: `"@if": "$this"`

The opposite condition writes only an object that is there. Use it for a feed that may change objects and must never create them, such as a feed of corrections that can arrive before the objects it corrects. The label `outlet` exists and no label has `seasonal`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.labelId": "outlet"}, "@if": "$this", "title": "Outlet price"},
       {"identifiers": {"com.example.labelId": "seasonal"}, "@if": "$this", "title": "Seasonal"}]'
```

The answer is `200`:

```json
[
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of outlet>", "com.example.labelId": "outlet"},
    "title": "Outlet price",
    "appliedToCount": 0,
    "requiredProperties": [],
    "applicableOnlyTo": ["TraitInstance"]
  },
  null
]
```

The first element was written. The second answers `null` at its place: nothing was there, and nothing was created (`GET /v1/labels/com.example.labelId=seasonal` answers `200` `null`). The answer has one entry for each element of the body, in the body's order, so the place of a `null` says which element was skipped. Sent again, the request answers the same.

Compare with step 2: a `PATCH` at the address of an object that is not there answers `404`, and an update-only element in a collection body answers `200` with `null`. Choose the `PATCH` when a missing object is an error for you, and the condition when it is expected.

---

## Step 5 — A condition on another object

A condition can read something other than the element it stands on. A selector that begins with `api/v1/` is a path from the top of the API. This request makes a label for the range of each brand, and only for a brand that exists. The brand `acme` exists, and no brand has `bolt`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.labelId": "acme-range"},
        "@if": "api/v1/brands/com.example.brandId=acme", "title": "Acme range"},
       {"identifiers": {"com.example.labelId": "bolt-range"},
        "@if": "api/v1/brands/com.example.brandId=bolt", "title": "Bolt range"}]'
```

The answer is `200`:

```json
[
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of acme-range>", "com.example.labelId": "acme-range"},
    "title": "Acme range",
    "appliedToCount": 0,
    "requiredProperties": [],
    "applicableOnlyTo": ["TraitInstance"]
  },
  null
]
```

Sent again, the answer is the same: the first element is written with the values it has, the second is skipped. Once the brand `bolt` exists, the same request creates the second label too. A request written this way can be sent on every run, and each run writes what has become possible.

A leading `!` turns the condition round: `"@if": "!api/v1/brands/com.example.brandId=bolt"` writes the element only while no brand has `bolt`.

---

## Step 6 — A write that must happen once

Some objects do something when they are created. A stock adjustment moves stock, so writing it twice must not move the stock twice. Give the adjustment an identifier of your own and make it create only. The `timestamp` is resolved by the server when the adjustment is made:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/stock-adjustments" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.adjustmentId": "ADJ-1"},
        "@if": "!$this",
        "timestamp": {"@resolveValue": "api/v1/now"},
        "items": [{"product": {"identifiers": {"com.example.sku": "W-1"}},
                   "place": {"identifiers": {"com.example.placeId": "north-floor"}},
                   "reason": {"identifiers": {"com.example.reasonId": "restock"}},
                   "quantity": 12}]}]'
```

The answer is `200` with the adjustment, posted:

```json
[
  {
    "@type": "stock adjustment",
    "timestamp": "2026-12-22T02:36:15.672Z",
    "identifiers": {"@type": "stock adjustment identifiers", "key": "<key of ADJ-1>"},
    "posted": true,
    "items": [
      {
        "@type": "stock adjustment item",
        "product": {"…": "the product W-1"},
        "place": {"…": "the stock place north-floor"},
        "reason": {"…": "the reason restock"},
        "direction": "Increase",
        "quantity": "12",
        "…": "identifiers, productInstances"
      }
    ],
    "…": "owner, stock, actions"
  }
]
```

The answer of the send that creates the adjustment holds `key` and the identifier of the body. For the first adjustment ever written under a new identifier name it holds `key` alone, as printed above, and the identifier is in the answer from the second send on. A `GET` reads both in either case.

Send the same request again, two seconds later. The answer is `200` with the adjustment as it stands: the same adjustment, with the same `timestamp`, `2026-12-22T02:36:15.672Z`, not the time of the second request. Nothing was created. The stock place shows that the stock moved once:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stock-places/com.example.placeId=north-floor/entries"
```

The answer is `200`:

```json
[
  {
    "@type": "stock entry",
    "product": {"…": "the product W-1"},
    "physicalQuantity": "12",
    "availableQuantity": "12"
  }
]
```

The identifier is what makes this safe, so derive it from the event in your system (the goods receipt number, the message id), never from the time of the request or a counter that a restart resets. A retry must send the identifier the first attempt sent.

A condition and a resolved value work in the body of an object the request creates, as here: see [Resource Patterns → Write Envelopes](../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value). Actions (`tryApprove` on an order, and the like) are another kind of write that does something: what runs one, and what a call answers, is in [Methods and Actions](../reference/methods-and-actions.md).

---

## Step 7 — Lists of an object: `add`, `remove`, and a `PUT` by identifier

A list below an object (the labels of a product) is written with operations that are each safe to repeat. Put the label `outlet` on the product `W-1`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=W-1/labels" \
  -H "Content-Type: application/json" \
  -d '{"add": [{"identifiers": {"com.example.labelId": "outlet"}}]}'
```

The answer is `200`. Sent again it is `200` too, and the product holds the label once.

A `PUT` at an identifier below the list does both things at once: it creates the label when nothing holds the identifier, and puts it in the product's list ([Resource Patterns → What a Write Below a Parent Creates](../reference/resource-patterns.md#what-a-write-below-a-parent-creates)):

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=W-1/labels/com.example.labelId=fragile" \
  -H "Content-Type: application/json" \
  -d '{"title": "Fragile"}'
```

The answer is `200` with the label. Sent again it answers the same label under the same `key`. Read the list after the four requests:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=W-1/labels~just(identifiers,title)"
```

The answer is `200`, two labels, each once:

```json
[
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of outlet>", "com.example.labelId": "outlet"},
    "title": "Outlet price"
  },
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of fragile>", "com.example.labelId": "fragile"},
    "title": "Fragile"
  }
]
```

Taking an element out is as safe. `remove` answers `200` whether or not the element was in the list:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=W-1/labels" \
  -H "Content-Type: application/json" \
  -d '{"remove": [{"identifiers": {"com.example.labelId": "outlet"}}]}'
```

Both sends answer `200` with the list that is left, the label `fragile`.

A `DELETE` of one element reports what it did, and the second send reports that there was nothing to do:

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=W-1/labels/com.example.labelId=fragile"
```

The first answer is `200` with `{"deletedCount": 1, "info": "Deleted 1 items"}`. The second is `200` with no body. Neither is an error, so a retried `DELETE` needs no special handling. The label was taken off the product, and it still exists at `/v1/labels/com.example.labelId=fragile`. What the count means is in [Overview → What a `DELETE` Reports](../reference/overview.md#what-a-delete-reports).

To make a list exactly a given set, there is `replace`: see [Resource Patterns → Choosing an Operation](../reference/resource-patterns.md#choosing-an-operation).

---

## Step 8 — A large body is written in parts, so send it again whole

An array body sent to a collection is committed in parts of 200 elements, not as one transaction ([Transaction chunking](../features/streaming.md#3-transaction-chunking)). When an element is refused, the parts before its part stay written. The header `X-Transaction-Count` sets the size of a part. With `2`, a body of three elements shows what a body of several hundred does without the header. The third element has a title that is no text:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -H "X-Transaction-Count: 2" \
  -d '[{"identifiers": {"com.example.labelId": "batch-1"}, "title": "Batch one"},
       {"identifiers": {"com.example.labelId": "batch-2"}, "title": "Batch two"},
       {"identifiers": {"com.example.labelId": "batch-3"}, "title": 7}]'
```

The answer is `400` `failed coercion`, with the message `The input value was not a valid strict string`. The first part is written all the same: `GET /v1/labels/com.example.labelId=batch-1` and `…=batch-2` answer the labels, and `GET /v1/labels/com.example.labelId=batch-3` answers `200` `null`.

So a `400` on a large body does not mean that nothing was written. Because every element carries an identifier, the remedy needs no bookkeeping: correct the element and send the whole body again.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/@labels~just(identifiers,title)" \
  -H "Content-Type: application/json" \
  -H "X-Transaction-Count: 2" \
  -d '[{"identifiers": {"com.example.labelId": "batch-1"}, "title": "Batch one"},
       {"identifiers": {"com.example.labelId": "batch-2"}, "title": "Batch two"},
       {"identifiers": {"com.example.labelId": "batch-3"}, "title": "Batch three"}]'
```

The answer is `200`:

```json
[
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of batch-1>", "com.example.labelId": "batch-1"},
    "title": "Batch one"
  },
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of batch-2>", "com.example.labelId": "batch-2"},
    "title": "Batch two"
  },
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of batch-3>", "com.example.labelId": "batch-3"},
    "title": "Batch three"
  }
]
```

The first two labels were found and written again, the third was created. `X-Transaction-Count: all` makes the body one transaction when a partial write would be worse than none.

---

## Step 9 — When an identifier stops naming one object

Everything above depends on an identifier value being carried by one object. A collection body that lists its identifiers together in one `identifiers` object keeps it so: a value another object carries is refused with `400`. The check is against what is stored before the request: two elements of one body that share a value nobody carried yet are both written (`200`), and a `GET` by that value then answers `409`. Two writes do not check at all: a collection body that writes the identifier inside `@value`, and a `PATCH` at an object's own address, both take an identifier value that another object carries. Here a faulty mapping gives the label `batch-2` the identifier of `batch-1`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/com.example.labelId=batch-2/@~just(identifiers,title)" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.labelId": "batch-1"}}'
```

The answer is `200`: the label titled `Batch two` carries `"com.example.labelId": "batch-1"`. Two labels carry the value, and it names neither of them. The sync's next write meets a refusal:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/labels" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.labelId": "batch-1"}, "title": "Batch one"}]'
```

The answer is `409`:

```json
{
  "@type": "failed indexing",
  "error": "More than one 'label' carries the used identifier, so it names none of them.",
  "usedIndex": {
    "com.example.labelId": "batch-1"
  },
  "suggestion": "Check 'usedIndex' above. Merge or remove the duplicates so that exactly one 'label' carries the identifier; until then it cannot be read, filtered on or written through.",
  "indexerOwner": "labels",
  "indexType": "'COS database key' or 'common identifiers'"
}
```

A `GET` and a `PATCH` at `/v1/labels/com.example.labelId=batch-1` answer `409` `failed indexing` too, with the type written `'Label'` and without `indexerOwner` and `indexType`. **Sending the request again does not help.** The `409` stays until the duplicate is gone, so take it out of the retry loop and repair. A filter on the objects' own identifiers still finds every carrier:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/labels~where(identifiers/com.example.labelId=batch-1)~just(identifiers,title)"
```

The answer is `200`:

```json
[
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of batch-1>", "com.example.labelId": "batch-1"},
    "title": "Batch one"
  },
  {
    "@type": "label",
    "identifiers": {"@type": "common identifiers", "key": "<key of batch-2>", "com.example.labelId": "batch-1"},
    "title": "Batch two"
  }
]
```

Each is still reached by its `key`. Write the right value to the one that is wrong:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/labels/key=<key of batch-2>/@~just(identifiers,title)" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"com.example.labelId": "batch-2"}}'
```

The answer is `200` with the label, `"com.example.labelId": "batch-2"`. The body of step 8 sent once more answers `200` with the three labels under the keys they had.

To stay out of this, list a new identifier beside the one you find the object by, in one `identifiers` object of a collection body. See [Overview → An Identifier Value That Two Objects Carry Names Neither](../reference/overview.md#an-identifier-value-that-two-objects-carry-names-neither) and [Adding an Identifier to an Object You Can Only Find by Another One](../reference/overview.md#adding-an-identifier-to-an-object-you-can-only-find-by-another-one).

---

## Loading one installation's data into another

Data read from one installation carries that installation's database keys. In another installation those keys name nothing, and three rules decide what a load does with them.

### A `key` of the source is refused: send `key?`

`identifiers.key` in a body has to name an object. A brand read from the source, sent as it was read, with an identifier of your own beside the key:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/brands" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"key": "293b89c28afe25c848741fdce347a641", "com.example.brandId": "bolt"}, "name": "Bolt"}]'
```

The answer is `400`, and nothing is created:

```json
{
  "@type": "failed indexing",
  "error": "Found no matching 'brand' using this index. Check identifiers.",
  "usedIndex": {
    "key": "293b89c28afe25c848741fdce347a641",
    "com.example.brandId": "bolt"
  },
  "suggestion": "Check 'usedIndex' above. Ensure that those are the correct identifiers and that an object of type 'brand' exists with those identifiers.",
  "indexerOwner": "brands",
  "indexType": "'COS database key' or 'common identifiers'"
}
```

Send the key as `key?`, a database key the object may have. Where an object of the collection has the key, that object is written. Where none has it, the element is read as if `key?` had not been sent, and the identifier beside it finds the object or makes it:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/brands" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"key?": "293b89c28afe25c848741fdce347a641", "com.example.brandId": "bolt"}, "name": "Bolt"}]'
```

The answer is `200`, a brand under a key of its own:

```json
[
  {
    "@type": "brand",
    "identifiers": {
      "@type": "common identifiers",
      "key": "<key of Bolt>",
      "com.example.brandId": "bolt"
    },
    "name": "Bolt"
  }
]
```

The key that was sent is not kept, and no answer lists `key?`. The same body sent again answers the same brand under the same `key`: `com.example.brandId=bolt` finds it. So one file loads into an empty installation and, a second time, into the installation the first load made.

**Send an identifier of your own beside `key?`.** A `key?` alone that names nothing is read as no identifiers at all, and makes a new object on every send, as the label of step 1 did. `key` and `key?` together are refused: `400` `bad request` with the details `'key' and 'key?' cannot both be given.` The member and its rules are in [Resource Patterns → Database Key Lookup](../reference/resource-patterns.md#database-key-lookup).

### References are named by identifier

The same holds for every object a body refers to. A product of the source names its brand by the brand's key there. Send both as `key?` with your identifiers beside them:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/@products~just(identifiers,name,brand)" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"key?": "1a2b3c4d5e6f708192a3b4c5d6e7f809", "com.example.sku": "W-3"},
        "name": "Sprocket",
        "brand": {"identifiers": {"key?": "293b89c28afe25c848741fdce347a641", "com.example.brandId": "bolt"}}}]'
```

The answer is `200`:

```json
[
  {
    "@type": "product",
    "identifiers": {"@type": "common identifiers", "key": "<key of W-3>", "com.example.sku": "W-3"},
    "name": "Sprocket",
    "brand": {
      "@type": "brand",
      "identifiers": {"@type": "common identifiers", "key": "<key of Bolt>", "com.example.brandId": "bolt"},
      "name": "Bolt"
    }
  }
]
```

The product is new, and its brand is the brand loaded above, found by `com.example.brandId=bolt`. Sent again, the request answers the same product and the same brand. A reference by a `key` that names nothing (`"brand": {"identifiers": {"key": "293b…"}}`) answers the `400` `failed indexing` shown above.

### What a write creates

A reference by an identifier that nothing holds creates the object it names, with that identifier and nothing else. So the order of a load is free. This product names a brand that has not been loaded yet:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/@products~just(identifiers,name,brand)" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.sku": "W-4"}, "name": "Cogwheel",
        "brand": {"identifiers": {"com.example.brandId": "cog"}}}]'
```

The answer is `200`:

```json
[
  {
    "@type": "product",
    "identifiers": {"@type": "common identifiers", "key": "<key of W-4>", "com.example.sku": "W-4"},
    "name": "Cogwheel",
    "brand": {
      "@type": "brand",
      "identifiers": {"@type": "common identifiers", "key": "<key of cog>", "com.example.brandId": "cog"},
      "name": "Unnamed brand"
    }
  }
]
```

The brand exists with the identifier and the name `Unnamed brand`. When the brands are loaded, `PUT /v1/brands` with `[{"identifiers": {"com.example.brandId": "cog"}, "name": "Cog & Co"}]` finds that brand and names it, and the product reads `"brand": {…, "name": "Cog & Co"}`. The other side of this rule: a mistyped identifier in a reference is no refusal. It makes an object without a name. Look for names such as `Unnamed brand` after a load.

A list written below a parent that is not there creates the parent too. No product has `com.example.sku=W-5`:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products/com.example.sku=W-5/labels" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.labelId": "heavy"}, "title": "Heavy"}]'
```

The answer is `200` with the label. The product exists afterwards, named `Unnamed product`, and its `labels` holds the label. Sent again, the request answers the same label under the same `key`, and the product holds it once. Writing the product afterwards (`PUT /v1/products` with `[{"identifiers": {"com.example.sku": "W-5"}, "name": "Anvil"}]`) names it and leaves its labels in place.

Three more rules for a load, each in the reference:

- A `PUT` at an identifier nothing holds creates the object, and a `PATCH` there answers `404` (step 2, and [Overview → What a `PUT` Creates](../reference/overview.md#what-a-put-creates)).
- Some lists take no new element by naming an existing object: an order's `sellers`, `buyers`, `shipments` and `payments`, a delivery's `items`. See [Resource Patterns → An Existing Object Named in a List That Takes No New Elements](../reference/resource-patterns.md#an-existing-object-named-in-a-list-that-takes-no-new-elements).
- The text `null` as an identifier value names nothing. `PUT /v1/labels` with `[{"identifiers": {"com.example.labelId": "null"}, "title": "…"}]` answers `200` `[null]` and creates nothing, so a source row whose identifier column holds the word is not loaded.

---

## What this leaves on the tenant

The setup and the steps leave these objects behind. Take them away in the order of the table: the stock place is deleted only when it holds no stock.

| What | How to remove it |
|---|---|
| The labels `outlet`, `new`, `acme-range`, `fragile`, `batch-1`, `batch-2`, `batch-3` and `heavy` | `DELETE /v1/labels/com.example.labelId=<value>`, one request for each. It answers `200` `{"deletedCount": 1, …}` and the label reads `null`. A deleted label is taken off everything it was applied to ([Labels → Delete a label](examples/labels.md#delete-a-label)) |
| The two labels titled `No identifier` (step 1) | They carry no identifier of yours. Read the keys with `GET /v1/labels~just(identifiers,title)`, then `DELETE /v1/labels/key=<key>` for each; each answers `deletedCount` `1`, and the label reads `null` |
| The brands `acme`, `bolt` and `cog` | Cannot be removed through the API. `DELETE /v1/brands/com.example.brandId=<value>` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the brand is unchanged |
| The products `W-1` to `W-5` | Cannot be removed through the API. A `DELETE` of a product answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the product is unchanged ([Overview → What a `DELETE` Reports](../reference/overview.md#what-a-delete-reports)) |
| The 12 units of `W-1` at `north-floor` (step 6) | A stock entry that sets the quantity to 0, below |
| The stock adjustment `ADJ-1` | Cannot be removed through the API. `DELETE /v1/stock-adjustments/com.example.adjustmentId=ADJ-1` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the adjustment is unchanged. A row of a posted adjustment is not deleted either: `409` `Cannot change a posted stock adjustment.` ([Working with Stock → Draft Adjustments](../reference/working-with/stock.md#draft-adjustments)) |
| The stock adjustment reason `restock` | Cannot be removed through the API. `DELETE /v1/stock-adjustment-reasons/com.example.reasonId=restock` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the reason is unchanged. Retire it: `PATCH /v1/stock-adjustment-reasons/com.example.reasonId=restock` with `{"active": false}`, and it reads `"active": false` |
| The stock place `north-floor` | `DELETE /v1/stock-places/com.example.placeId=north-floor`, with a key that holds `stock:write`. While the place holds stock it answers `409` `state conflict` with `"details": "A stock place that holds stock, has places below it, or is named by an unfinished stock count or a draft stock adjustment cannot be deleted."`, and the place is unchanged. Once the stock entry below has set its stock to 0 it answers `200` `{"deletedCount": 1, …}`, and the place reads `null` ([Working with Stock → Deleting a Stock Place](../reference/working-with/stock.md#deleting-a-stock-place)) |
| The store `north` | Cannot be removed through the API. `DELETE /v1/stores/com.example.storeId=north` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the store is unchanged |

The stock entry names a target, and the server writes the difference ([Stock Entries](../reference/stock-entries.md)):

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/stock-entries" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.entryId": "ENT-1"},
        "timestamp": "2026-12-22T03:00:00Z",
        "entries": [{"product": {"identifiers": {"com.example.sku": "W-1"}},
                     "place": {"identifiers": {"com.example.placeId": "north-floor"}},
                     "physicalQuantity": 0}]}]'
```

It is a stock adjustment of its own, so it leaves one more adjustment on the tenant.

A `DELETE` answers `200` for nearly every address, whatever it did: see [gotcha 105](../reference/common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

---

## What can go wrong

| Status | Message | Cause, and what a retry should do |
|---|---|---|
| `404` `not found` | `The requested resource was not found.` | A `PATCH`, or any write below it, at an address that names no object. Nothing is written. The create has not arrived, or the identifier is wrong: do not repeat the request unchanged. A `PUT` at the identifier creates ([step 2](#step-2--at-an-objects-address-put-creates-and-patch-does-not)). |
| `400` `no request body` | `PUT requests require a request body.` (`PATCH requests…`, `POST requests…`) | The request had no body. Nothing is written. Send it again with its body. |
| `400` `failed indexing` | `Found no matching 'brand' using this index. Check identifiers.` | `identifiers.key` in a body, or in a reference, names no object of the collection. Nothing is created. For a key that may not be there send `key?` with an identifier of your own ([above](#a-key-of-the-source-is-refused-send-key)). |
| `400` `bad request` | `'key' and 'key?' cannot both be given.` | Both members in one `identifiers`. Send one. |
| `409` `failed indexing` | `More than one 'label' carries the used identifier, so it names none of them.` | Two objects carry the identifier value. Repeating the request does not help: find the carriers and repair one ([step 9](#step-9--when-an-identifier-stops-naming-one-object)). |
| `409` `conflict` | `This resource, or a resource with these identifiers, already exists.` | A single `POST`ed object whose identifiers an object carries. The first send arrived. Send a `PUT` or an array body to write it again ([step 1](#step-1--name-every-object-by-an-identifier-of-your-own)). |
| `400` `failed coercion` on a large array body | `The input value was not a valid …` | One element is refused. The parts of the body before its part are written. Correct the element and send the whole body again ([step 8](#step-8--a-large-body-is-written-in-parts-so-send-it-again-whole)). |
| `400` `unknown directive` | `Unknown directive key '@expect' in a write envelope. Registered directive keys are '@if', '@resolveValue', '@value'.` | A key that begins with `@` and is no directive, inside `identifiers` or anywhere else in a body. For "only an object that is there" send `"@if": "$this"` on the element, for "only one that is not" `"@if": "!$this"`. |
| `200` with `null` at an element's place | | A condition skipped the element and no object was there, or the element's identifier value is the text `null`. Nothing is created. |
| `200` with the object, values other than you sent | | A create-only element found the object and was skipped. The status does not tell "created" from "was there" ([step 3](#step-3--create-only-if-this)). |
| `200` with a new `key` on every send | | The element carries no identifier of your own, or a `key?` alone that names nothing ([step 1](#step-1--name-every-object-by-an-identifier-of-your-own)). |

The shapes of the error answers are in [Overview → Error Types](../reference/overview.md#error-types).

---

## Related

- [Overview → External Identifiers](../reference/overview.md#external-identifiers) — the shape of an identifier key, the `409` for a value two objects carry
- [Overview → HTTP Methods](../reference/overview.md#http-methods) — what a `PUT` creates, the `404` through an element that is not there, what a write answers, what a `DELETE` reports
- [Resource Patterns → Write Envelopes](../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value) — `@if`, `@resolveValue` and `@value`, the selectors, what a skipped write answers
- [Resource Patterns → Array Write Operations](../reference/resource-patterns.md#array-write-operations) — `add`, `replace` and `remove`, what a write below a parent creates
- [Resource Patterns → Database Key Lookup](../reference/resource-patterns.md#database-key-lookup) — `key` and `key?`
- [Methods and Actions](../reference/methods-and-actions.md) — writes that are calls
- [Streaming → Transaction chunking](../features/streaming.md#3-transaction-chunking) — the parts an array body is committed in, `X-Transaction-Count`
