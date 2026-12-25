# Pulling Changes Without Losing Any

An integration that polls asks the same question again and again: what changed after my last pull? This guide takes one order feed from its first request to its last. At the end you have a pull that pages a time window to its end, starts each window 60 seconds before the start of the pull before it, and writes what it reads by key so that a record read twice is stored once. The feed carries the changes that move an order's modify time, and not every write does: [step 1](#step-1--pick-the-route-and-its-mode) says which. The second half sets up the same pull as a sync webhook that pushes the orders to an address of yours.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Operators → Time-relative queries](../reference/operators.md#time-relative-queries-before-and-after) | [Pagination → Cursor pagination](../reference/pagination.md#cursor-pagination) | [Sync Webhooks](../reference/sync-webhooks.md)

---

## Before you start

**Scopes.**

| Scope | Who holds it | What it is for |
|---|---|---|
| `orders.sales:read` | The key that pulls (steps 1 to 6), and the webhook's OAuth2 client (steps 7 to 10) | `GET /v1/trade-orders` and its `after` route |
| `org:read` | Whoever sets the guide up, on a key bound to the company | `GET /v1/company`, for the identifier of your own company that the examples write as `com.heads.id=ourcompany` |
| `me` | The webhook's OAuth2 client | The placeholder `{api/v1/context/webhook/lastStart}` in the webhook's own request. Without it, or one of the other scopes that step 7 names, the placeholder resolves to the text `null` ([step 7](#step-7--the-same-pull-as-a-sync-webhook)) |
| `admin` | Whoever sets the webhook up | Creating the OAuth2 client ([Credentials → OAuth2 clients](../reference/credentials.md#oauth2-clients)) |
| `advanced` | Whoever sets the webhook up | Creating and running the sync webhook |

`GET /v1/now` answers under `orders.sales:read` alone. Under that scope alone an order reads without `supplier`, `customer`, `currency` and the `product` of its lines: give the key the read scopes of those collections too if your feed needs them ([Credentials → Every write scope has a read twin](../reference/credentials.md#every-write-scope-has-a-read-twin)).

**What must exist.** Orders. The guide follows the orders of one store, and these requests make the store, a customer, a product and three orders: `SO-1001` on its own, then `SO-1002` and `SO-1003` in one request. They are not part of the pull: send them with a key that writes orders, products and parties, and skip them if you have orders of your own.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/agents" \
  -H "Content-Type: application/json" \
  -d '[{"@type": "store",   "identifiers": {"com.example.storeId": "quay"},   "name": "Quay store"},
       {"@type": "company", "identifiers": {"com.example.customerId": "C-1"}, "name": "Brygga AB"}]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.sku": "ROPE-10"}, "name": "Rope 10 m"}]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.orderId": "SO-1001"},
    "supplier": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"identifiers": {"com.example.customerId": "C-1"}},
    "sellers": [{"identifiers": {"com.example.storeId": "quay"}}],
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [{"product": {"identifiers": {"com.example.sku": "ROPE-10"}}, "quantity": "2", "unitAmountExclVat": "80.00"}]
  }'
```

> `com.heads.id=ourcompany` stands for your own company. Read its identifiers with
> `GET /v1/company~just(identifiers,name)` and use one of them. The read takes `org:read` and answers
> the company the key is bound to. A key bound to a store, or to no organization, reads `null` there,
> and a store's key does not read its company at `GET /v1/store` either: the identifier then comes from
> whoever holds a key bound to the company.

The first two answer `200`, the order `201`. `SO-1002` (one unit) and `SO-1003` (four units) go in one request, as an array of two bodies of the same shape; it answers `200`, and both orders carry the same `timestamp`, to the millisecond. [Step 3](#step-3--page-the-window-to-its-end) comes back to that.

A user, for the second half: step 7 creates the webhook's OAuth2 client on the user `com.example.userId=U-1`. [Provisioning Users and Access → Step 2](provisioning-users.md#step-2--the-user-account) creates that user.

In this guide the integration goes live at `2026-12-22T02:41:10.782Z`, and the three orders are made in the two seconds after it.

---

## Step 1 — Pick the route and its mode

A collection that can be read by time has two routes, `/after/<time>` and `/before/<time>`. `after` answers the records whose time is after the one you give. A record stamped at exactly that time can be left out of the answer, and on some collections one stamped a millisecond after it too, so never rely on the boundary: the overlap of step 5 covers it.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after/2026-12-22T02:41:10.782Z"
```

`200`, the three orders (lines trimmed):

```json
[
  {
    "@type": "trade order",
    "identifiers": {"@type": "trade order identifiers", "key": "<key of SO-1001>", "suppliersId": "<order number>", "com.example.orderId": "SO-1001"},
    "timestamp": "2026-12-22T02:41:11.790Z",
    "invoiceAddresses": [],
    "deliveryAddresses": [],
    "items": [{"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key of the line>"},
               "quantity": "2", "classification": "Goods", "totalAmount": "160", "unitAmountInclVat": "80",
               "discountAmountInclVat": "0", "vatPercentage": "0"}],
    "status": ["New"],
    "totalAmount": "160",
    "balanceAmount": "0"
  },
  {"@type": "trade order", "identifiers": {"key": "<key of SO-1002>", "suppliersId": "<order number>", "com.example.orderId": "SO-1002"}, "timestamp": "2026-12-22T02:41:12.842Z", "…": "…"},
  {"@type": "trade order", "identifiers": {"key": "<key of SO-1003>", "suppliersId": "<order number>", "com.example.orderId": "SO-1003"}, "timestamp": "2026-12-22T02:41:12.842Z", "…": "…"}
]
```

`suppliersId` is the order number, issued at creation where the tenant numbers the orders its own company sells; an order made on a tenant without such a serial reads without it.

**The mode decides which time the route compares.** Trade orders have two: written without a mode, the route goes by the time an order was last modified, and `/after(create)/<time>` goes by the time it was created. Take the route without a mode for a feed of changes, and `after(create)` when you only want the orders placed in a window. [Step 5](#step-5--the-next-pull-starts-60-seconds-before-the-last-start) shows the two apart. Each collection has its own modes and its own default; the table is in [Operators → Mode parameter](../reference/operators.md#mode-parameter).

**Not every write moves an order into the window.** A trade order's modify time is moved by a line added, a line's price changed and a line removed; by the status actions `tryApprove`, `tryCancel` and `tryFulfill`; by `changeDeliveryAddress` and `changeInvoiceAddress`; and by a payment (`createPayment` on a `Committed` order). A write of the order's dates, its references, its notes or `supplierConfirmed` does not move it, and neither does a date or a note written on one of its lines: the write answers `200`, the change is stored, and the order is not in the next window. The `modifiedTag` of the order finder (`POST /v1/trade-orders/find`) goes by the same time and misses the same writes. Do not build on it. A pull that needs those members reads the open orders in full at an interval beside the feed and compares them with its copy. The open orders are those whose `status` holds `New`, `Reserved` or `Committed`: `GET /v1/trade-orders~either(status=~New,status=~Reserved,status=~Committed)`, paged on `identifiers/key`. An order that is fulfilled in part reads both `Committed` and `Fulfilled` and is among them.

Three answers of this route are not a list of records, and a poller must tell them apart:

| Request | Answer | What it means |
|---|---|---|
| `GET /v1/trade-relationships/after(create)/2026-12-22T02:41:10.782Z` | `404` `{"@type": "not found", "error": "The requested resource was not found.", "details": "Supported modes: modify"}` | The collection has the route, not that mode. `details` lists the modes it has |
| `GET /v1/products/after/2026-12-22T02:41:10.782Z` | `404` `{"@type": "not found", "error": "The requested resource was not found.", "url": "/v1/products/after/2026-12-22T02:41:10.782Z"}` | The collection has no such route, or the key's scopes do not reach the collection: `GET /v1/receipts/after/…` answers the same under a key that holds `orders.sales:read` alone. Or the word in parentheses is no mode: `/v1/trade-orders/after(nosuch)/…` answers this one. `details` comes only for `create` or `modify` on a collection that has the other |
| `GET /v1/trade-orders/after/yesterday` | `200` `null` | The time does not parse. It is not an error status, and it is not an empty list: a window with nothing in it answers `[]` |

Treat `null` from an `after` route as a failed pull. A poller that reads it as "nothing changed" and moves on has skipped a window.

---

## Step 2 — Note the start time before you pull

Every pull begins by noting the time, before its first request for records. The next pull's window is counted from this value, not from the time the pull ended and not from the last record it read.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/now"
```

`200`:

```json
"2026-12-22T02:41:13.964Z"
```

Asking the server keeps the start time and the records' times on one clock. Your own clock serves as well when it is kept in step; the 60 seconds of step 5 are not there to absorb a clock that drifts.

Hold the value in memory for the length of the pull. It is saved in [step 4](#step-4--save-the-start-time-when-the-walk-has-ended), and only there.

---

## Step 3 — Page the window to its end

The first pull has no earlier start to count from, so its window begins where the feed begins: here the go-live time, or a time before your oldest order when you want the whole history. Page the window with `limit` and `orderby`, and sort on `identifiers/key`.

```bash
curl -i -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after/2026-12-22T02:41:10.782Z?orderby=identifiers/key&limit=2"
```

`200`, two orders (`SO-1003` and `SO-1002`: the order is that of the keys), and the headers that carry the walk:

```
X-Cursor-Next: eyJ2IjoiYmQyMzk0…IiwiZCI6ImFzYyJ9
X-Has-More: true
Link: </api/v1/trade-orders/after/2026-12-22T02:41:10.782Z?orderby=identifiers%2Fkey&limit=2&after=eyJ2IjoiYmQyMzk0…IiwiZCI6ImFzYyJ9>; rel="next"
```

Send the same request again with the token as the `after` query parameter. That parameter is the cursor; it has nothing to do with the `/after/` in the path.

```bash
curl -i -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after/2026-12-22T02:41:10.782Z?orderby=identifiers/key&limit=2&after=eyJ2IjoiYmQyMzk0…IiwiZCI6ImFzYyJ9"
```

`200`, the third order (`SO-1001`), and:

```
X-Has-More: false
```

`X-Has-More: false` is the end of the window. Use a `limit` of 100 or so in a real pull; 2 is here to make a second page out of three orders.

**Do not sort the walk on `timestamp`.** A cursor resumes after the last value it saw, so it cannot resume inside a run of records that share the value, and orders made in one request share their `timestamp`. The same window, sorted by time:

```bash
curl -i -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after/2026-12-22T02:41:10.782Z?orderby=timestamp&limit=2"
```

`200`, `SO-1001` and `SO-1002`, and one header:

```
X-Has-More: true
```

There is more (`SO-1003`, which carries the time of `SO-1002`) and no `X-Cursor-Next` to reach it with. Repeating the request changes nothing. `identifiers/key` is unique and always there, so a walk sorted on it does not stop this way, except in the rare case of a key of digits only: change `limit` and pull again. A sort value of digits only (a key, or a text member that holds only digits) can also end the walk early, with `X-Has-More: false` while records remain, not only stop it without a cursor. If a page ever does answer `X-Has-More: true` without a cursor, the pull has failed: do not save its start time. See [Pagination → Walking a collection](../reference/pagination.md#walking-a-collection).

---

## Step 4 — Save the start time when the walk has ended

Write every order of every page to your store first. When the last page has answered `X-Has-More: false` and all of it is stored, save the start time of step 2 as the last start: `2026-12-22T02:41:13.964Z`.

A pull that stopped half way (a timeout, a `5xx`, a page without a cursor, a `null`) saves nothing. The next pull then counts from the start it had before, reads the same window again, and what the failed pull had already stored arrives a second time. Step 6 makes that harmless.

---

## Step 5 — The next pull starts 60 seconds before the last start

Two things happen in the store before the next pull: a line is added to `SO-1001`, and a fourth order, `SO-1004`, is placed.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=SO-1001/items" \
  -H "Content-Type: application/json" \
  -d '{"product": {"identifiers": {"com.example.sku": "ROPE-10"}}, "quantity": "1", "unitAmountExclVat": "80.00"}'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.orderId": "SO-1004"},
    "supplier": {"identifiers": {"com.heads.id": "ourcompany"}},
    "customer": {"identifiers": {"com.example.customerId": "C-1"}},
    "sellers": [{"identifiers": {"com.example.storeId": "quay"}}],
    "currency": {"identifiers": {"currencyCode": "SEK"}},
    "items": [{"product": {"identifiers": {"com.example.sku": "ROPE-10"}}, "quantity": "3", "unitAmountExclVat": "80.00"}]
  }'
```

The line answers `201`, and so does the order. The next pull notes its own start first (`GET /v1/now` answers `"2026-12-22T02:41:16.084Z"`), then asks from the saved start minus 60 seconds: `02:41:13.964` becomes `02:40:13.964`.

```bash
curl -i -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after/2026-12-22T02:40:13.964Z?orderby=identifiers/key&limit=100"
```

`200`, `X-Has-More: false`, four orders (trimmed to what tells them apart):

```json
[
  {"identifiers": {"key": "<key of SO-1003>", "suppliersId": "<order number>", "com.example.orderId": "SO-1003"}, "timestamp": "2026-12-22T02:41:12.842Z", "totalAmount": "320"},
  {"identifiers": {"key": "<key of SO-1004>", "suppliersId": "<order number>", "com.example.orderId": "SO-1004"}, "timestamp": "2026-12-22T02:41:15.033Z", "totalAmount": "240"},
  {"identifiers": {"key": "<key of SO-1002>", "suppliersId": "<order number>", "com.example.orderId": "SO-1002"}, "timestamp": "2026-12-22T02:41:12.842Z", "totalAmount": "80"},
  {"identifiers": {"key": "<key of SO-1001>", "suppliersId": "<order number>", "com.example.orderId": "SO-1001"}, "timestamp": "2026-12-22T02:41:11.790Z", "totalAmount": "240"}
]
```

`SO-1004` is new, `SO-1001` has its second line, and `SO-1002` and `SO-1003` are here a second time, unchanged, because the window reaches back over the first pull.

**Why the 60 seconds.** The time a record carries is the start of the transaction that wrote it, not the moment the record became readable. A record can be read only after its transaction has committed: a fraction of a second later on a quiet server, seconds under load. A pull that asks from exactly its last start therefore misses, for good, every record whose transaction began before that start and committed after the pull had passed. Nothing in a later answer points at such a record. The margin has to cover the server's longest transaction, and 60 seconds is a safe default. On a quiet server the loss does not show: asking from the exact start answers the two changes and looks correct.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after/2026-12-22T02:41:13.964Z"
# 200: SO-1001 and SO-1004

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/after(create)/2026-12-22T02:41:13.964Z"
# 200: SO-1004 alone
```

The second request is the mode of step 1 at work: `SO-1001` was created before the time asked for and changed after it, so the route without a mode answers it and `after(create)` does not.

Save `2026-12-22T02:41:16.084Z` as the last start when this walk has ended, as in step 4.

---

## Step 6 — Write by key, and a record read twice is stored once

The overlap makes doubles a part of every pull: each one reads the last minute of the pull before it again. Make the write to your own store an upsert on `identifiers/key`, the one identifier every record has and no two records share. Then the second copy of `SO-1002` replaces the first with the same content, and nothing is counted twice.

Two things the answers above show:

- **Replace, do not skip.** A key you already hold is not a reason to drop the record. `SO-1001` came with a key the store already held, and it had changed.
- **`timestamp` does not say whether an order changed.** It is the time the order was created: `SO-1001` reads `2026-12-22T02:41:11.790Z` in both pulls, with one line in the first and two in the second. If your side must act only on a real change (send a mail, post to a ledger), compare what you read with what you hold.

If what you do with a record is itself a write to another system, make that write safe to send twice as well: [Writes That Are Safe to Send Twice](idempotent-writes.md).

The loop, whole:

1. Note the start time (`GET /v1/now`).
2. Ask `/after/<last start minus 60 s>?orderby=identifiers/key&limit=100`; on the first pull, from the time the feed begins.
3. Follow `X-Cursor-Next` until `X-Has-More: false`, upserting every record by `identifiers/key`.
4. Save the start time of 1 as the last start. On any failure, save nothing.
5. For the members whose write does not move an order (step 1), read the open orders in full at an interval and compare.

---

## Step 7 — The same pull as a sync webhook

A [sync webhook](../reference/sync-webhooks.md) runs the loop on the server: on a schedule it reads a selection (`in`), sends each element to an address of yours (`out`), and keeps the start of its last successful run in `lastStart`. The window is written into the selection.

The webhook reads with an OAuth2 client of its own. Create it on the integration's user ([Provisioning Users and Access](provisioning-users.md) makes one), with the scope that reads the orders and with `me`:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=U-1/oauth2Clients" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"clientID": "order-feed"},
    "secret": "generate-a-long-random-value-here",
    "grants": ["client_credentials"],
    "scopes": ["orders.sales:read", "me"],
    "isConfidential": true,
    "node": {"identifiers": {"com.heads.id": "ourcompany"}}
  }]'
```

`200`; the client reads back with `"secret": "********"` and `"scopes": ["me", "orders.sales:read"]`. The request takes the `admin` scope, and a scope that reads the company beside it, such as `supply-chains:read`, for the `node` to be stored: under `admin` alone the answer is `200` and the client has no `node` ([gotcha 180](../reference/common-gotchas.md#180-an-oauth2-client-written-under-admin-alone-has-no-node)). The webhook takes the `scopes`, the `node` and the user that holds the client; without a `node` no run starts. It asks the token endpoint for nothing: `secret`, `grants` and `isConfidential` are there for a client that also asks for tokens, and can be left out of one that only runs a webhook ([Sync Webhooks → Authorized Scopes](../reference/sync-webhooks.md#authorized-scopes)).

Then the webhook:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.hookId": "order-feed"},
    "name": "Order feed",
    "when": "api/v1/now/+=0:5:0",
    "repeat": true,
    "maxAttempts": 3,
    "in": {"url": "api/v1/trade-orders/after/{api/v1/context/webhook/lastStart/-=0:1:0}"},
    "out": {"http": {"method": "POST", "url": "https://sync.example.com/orders"}},
    "oauth2Client": {"identifiers": {"clientID": "order-feed"}}
  }'
```

`201`:

```json
{
  "@type": "sync webhook",
  "identifiers": {"@type": "common identifiers", "key": "<key of the webhook>", "com.example.hookId": "order-feed"},
  "name": "Order feed",
  "when": "api/v1/now/+=0:5:0",
  "lastWhen": "api/v1/now/+=0:5:0",
  "repeat": true,
  "attempts": 0,
  "maxAttempts": 3,
  "verboseLogging": false,
  "in": {"@type": "request", "url": "api/v1/trade-orders/after/{api/v1/context/webhook/lastStart/-=0:1:0}"},
  "out": {"@type": "webhook output", "http": {"@type": "request", "method": "POST", "url": "https://sync.example.com/orders"}},
  "oauth2Client": {"@type": "oauth2 client", "identifiers": {"clientID": "order-feed", "…": "…"}, "secret": "********", "scopes": ["me", "orders.sales:read"], "…": "…"}
}
```

What to look at:

- **`in.url` holds the window.** `{api/v1/context/webhook/lastStart}` is the start of the webhook's last successful run, and `/-=0:1:0` takes one minute off it (hours, minutes, seconds, as in [relative timestamps](../reference/operators.md#relative-timestamps)). Written without `/-=0:1:0`, the webhook asks from its exact last start and loses the records of step 5.
- **`when` and `repeat`** run it every five minutes ([Scheduling with `when`](../reference/sync-webhooks.md#scheduling-with-when)).
- **`out`** is written as `{"http": {…}}`, and it reads back with the `http` member in it.

Three ways this setup goes wrong without a refusal:

| What was written | What happens |
|---|---|
| No `oauth2Client` | The webhook is saved, does not run, and reads `"when": "never"` with `"error": "Cannot schedule 'WebHook 'Order feed'' — webhook has no oauth2Client. Resolving the schedule ('api/v1/now/+=0:5:0') requires an authorized client. Set an oauth2Client on the webhook, then unpause it. Webhook paused."` Set the client and write `when` again |
| A client without `me` (`orders.sales:read` alone, or with `advanced`) | The placeholder resolves to the text `null`, the selection is `/v1/trade-orders/after/null`, which answers `null` (step 1), and every run succeeds and sends nothing. `error` stays `null` and `lastStart` moves on. The placeholder resolves for a client that holds `me`, `admin:read`, `admin`, or the scope of a config panel or of a key-value store |
| The window with no `/-=0:1:0` | Runs succeed and send; the records of step 5 are lost |

After the first run that should have sent something, check at the receiver that it did.

---

## Step 8 — The first run sends nothing

Do not wait five minutes for the first run:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.hookId=order-feed" \
  -H "Content-Type: application/json" \
  -d '{"runOnce": true}'
```

`200`. The run starts a few seconds later. Then read the webhook's state:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.hookId=order-feed~just(when,next,error,lastStart,lastSuccess,attempts)"
```

`200`:

```json
{
  "@type": "sync webhook",
  "when": "api/v1/now/+=0:5:0",
  "next": "2026-12-22T02:46:25.440Z",
  "error": null,
  "lastStart": "2026-12-22T02:41:25.440Z",
  "lastSuccess": "2026-12-22T02:41:25.446Z",
  "attempts": 0
}
```

The run succeeded and the receiver got no request. Before the first run `lastStart` is `null`, so the first selection has no time to ask from and selects nothing. What the first run does is set `lastStart`: the feed begins there. The four orders that were there before it are not sent by this webhook. Load them with the pull of steps 1 to 6, which also tells you they arrived.

---

## Step 9 — A change, and the run that sends it

A line is added to `SO-1002` and a fifth order, `SO-1005` (one unit), is placed, with the two requests of [step 5](#step-5--the-next-pull-starts-60-seconds-before-the-last-start) (`POST /v1/trade-orders/com.example.orderId=SO-1002/items`, then `POST /v1/trade-orders`); each answers `201`. The next run (again `{"runOnce": true}`, or the schedule) starts at `02:41:31.228` and asks from the last start minus a minute, `02:40:25.440`. The receiver gets five requests, one for each order, each a `POST` with the order as its body:

```
POST /orders   SO-1003
POST /orders   SO-1001
POST /orders   SO-1004
POST /orders   SO-1002   (two lines)
POST /orders   SO-1005
```

```json
{
  "@type": "trade order",
  "identifiers": {"@type": "trade order identifiers", "key": "<key of SO-1002>", "suppliersId": "<order number>", "com.example.orderId": "SO-1002"},
  "timestamp": "2026-12-22T02:41:12.842Z",
  "invoiceAddresses": [],
  "deliveryAddresses": [],
  "items": [
    {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key of line 1>"}, "quantity": "1", "classification": "Goods", "totalAmount": "80", "unitAmountInclVat": "80", "discountAmountInclVat": "0", "vatPercentage": "0"},
    {"@type": "trade order item", "identifiers": {"@type": "common identifiers", "key": "<key of line 2>"}, "quantity": "1", "classification": "Goods", "totalAmount": "80", "unitAmountInclVat": "80", "discountAmountInclVat": "0", "vatPercentage": "0"}
  ],
  "status": ["New"],
  "totalAmount": "160",
  "balanceAmount": "0"
}
```

Two of the five are the changes. The other three were created or changed in the minute before the first run, and the window reaches back over them. A third run nine seconds later, with nothing changed in between, sends the same five again: its window still covers them. A run whose window holds no change sends nothing: at the end of this guide a run starts at `02:44:30.925`, asks from `02:42:18.965`, after the last change, and the receiver gets no request.

So the receiver sees every change that moves an order (step 1) at least once and most of them more than once, exactly as the pull of step 5 does. It needs the rule of step 6: upsert by `identifiers/key`, replace and do not skip.

The webhook reads `"lastStart": "2026-12-22T02:41:31.228Z"` after this run. Each successful run moves it to that run's own start.

---

## Step 10 — A run that fails keeps its window

The receiver is down and answers `500`. A line is added to `SO-1003` (`POST /v1/trade-orders/com.example.orderId=SO-1003/items`, as in step 5), and the next run starts.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.hookId=order-feed~just(when,next,error,lastStart,lastSuccess,lastFailed,attempts)"
```

`200`:

```json
{
  "@type": "sync webhook",
  "when": "api/v1/now/+=0:5:0",
  "next": "2026-12-22T02:42:49.056Z",
  "error": "Error while executing: Request to https://sync.example.com/orders with item 1 in sequence failed with: 500: Internal Server Error – {\"error\":\"down for maintenance\"}",
  "lastStart": "2026-12-22T02:41:40.128Z",
  "lastSuccess": "2026-12-22T02:41:40.170Z",
  "lastFailed": "2026-12-22T02:41:49.055Z",
  "attempts": 1
}
```

What to look at:

- **The run stopped at the first element that was refused.** The receiver got one request, for the first order of the selection, and none for the others.
- **`lastStart` did not move.** It is still the start of the last run that succeeded.
- **`next` is one minute after the failure**, not five: the webhook tries again by itself. The second attempt, at `02:42:50`, fails the same way and reads `"attempts": 2`. The failure after `maxAttempts` retries stops the webhook, which then reads `"when": "never"`; see [Retries & Failure Handling](../reference/sync-webhooks.md#retries--failure-handling).
- `~with(errorDetails)` adds what was being sent: `"stage": "out.http"`, `"item": "1/5"`, the URL, the element and the receiver's answer ([What went wrong in a run](../reference/sync-webhooks.md#what-went-wrong-in-a-run)).

The receiver comes back, and the next run, at `02:43:18.965`, succeeds:

```json
{
  "@type": "sync webhook",
  "when": "api/v1/now/+=0:5:0",
  "next": "2026-12-22T02:48:18.964Z",
  "error": null,
  "lastStart": "2026-12-22T02:43:18.965Z",
  "lastSuccess": "2026-12-22T02:43:19.016Z",
  "lastFailed": "2026-12-22T02:42:50.291Z",
  "attempts": 0
}
```

It asked from `02:40:40.128`, a minute before the last successful start, however long the outage had lasted, and the receiver got five requests: `SO-1001`, `SO-1004`, `SO-1002`, `SO-1005` and `SO-1003` with its two lines. `SO-1001` arrived three times in this step, twice to a receiver that answered `500` and once to one that answered `200`. Nothing was lost over the outage, and the receiver's upsert took care of the rest. `lastError` keeps the text of the failure after the recovery.

**A webhook that marks what it has sent.** This guide's webhook writes nothing back. One that does, with `then.set`, has a case of its own: when the receiver answered `2xx` and the write of `then.set` failed, the next run does not send that element again and applies `then.set` from the answer it stored; `reset` makes it send again. This guide did not run that case. It is described in [Sync Webhooks → Apply Post-Sync Actions](../reference/sync-webhooks.md#4-apply-post-sync-actions-then).

To end the feed, pause it with `{"when": "never"}` (`200`), or remove it: `DELETE /v1/sync-webhooks/com.example.hookId=order-feed` answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`.

---

## What this leaves on the tenant

| What | How to remove it |
|---|---|
| The sync webhook `order-feed` | `DELETE /v1/sync-webhooks/com.example.hookId=order-feed` answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, and the webhook reads `null` after it |
| The OAuth2 client `order-feed` on the user `U-1` | `DELETE /v1/oauth2-clients/clientID=order-feed` answers `200` `{"deletedCount": 1, …}`; the client reads `null` after it and is gone from the user's list. A `DELETE` under the user (`/v1/users/com.example.userId=U-1/oauth2Clients/key=<key of the client>`) answers `deletedCount` `1` and takes the client off the user only: `GET /v1/oauth2-clients/clientID=order-feed` still reads it, unchanged |
| The orders `SO-1001` to `SO-1005` and their lines | Cannot be removed through the API. `DELETE /v1/trade-orders/{id}` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` on any order ([Working with Purchasing → Cancelling, and Closing the Rest of a Partly Received Order](../reference/working-with/purchasing.md#cancelling-and-closing-the-rest-of-a-partly-received-order)), and on an order that reads `["New"]` the action `{"tryCancel": true}` answers `400` `Cannot cancel order: Only a wholly committed order can be cancelled as a whole.` ([Working with Orders → What the Cancel Actions Answer](../reference/working-with/orders.md#what-the-cancel-actions-answer)) |
| The product `ROPE-10` | Cannot be removed through the API. A `DELETE` of a product answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the product is unchanged ([Overview → What a `DELETE` Reports](../reference/overview.md#what-a-delete-reports)) |
| The company `C-1` (Brygga AB) | Cannot be removed through the API. `DELETE /v1/companies/com.example.customerId=C-1` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the company is unchanged |
| The store `quay` | Cannot be removed through the API. `DELETE /v1/stores/com.example.storeId=quay` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the store is unchanged |

A `DELETE` answers `200` for nearly every address, whatever it did: see [Common Gotchas → 105](../reference/common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

The user `U-1` is not made by this guide: see [Users → Deactivating a user](../reference/users.md#deactivating-a-user).

---

## What can go wrong

| Status | Message | Cause, and what the pull should do |
|---|---|---|
| `404` `not found` | `The requested resource was not found.` with `"details": "Supported modes: modify"` (or `create`, or `modify, create`) | The collection does not have the mode in parentheses. Use one that `details` lists ([step 1](#step-1--pick-the-route-and-its-mode)) |
| `404` `not found` | `The requested resource was not found.` with the request's `url` | The collection has no `after` and `before` routes, or the key's scopes do not reach it. `/v1/trade-records/after(modify)/…` answers this one too, not the `details` of the row above. Or the word in parentheses is no mode: `/v1/trade-orders/after(nosuch)/…` answers this one. `details` comes only for `create` or `modify` on a collection that has the other. The list of collections is in [Operators → Mode parameter](../reference/operators.md#mode-parameter) |
| `200` | `null` | The time in the path does not parse. Not an empty window: that is `[]`. Fail the pull and save no start time |
| `200`, `X-Has-More: true`, no `X-Cursor-Next` | (the page itself is complete) | The walk is sorted on a value two records share, such as `timestamp`. The rest of the window cannot be reached. Sort on `identifiers/key`, and save no start time for this pull ([step 3](#step-3--page-the-window-to-its-end)) |
| `200` on every pull, an order's change never arrives | none | The change was a write of the order's dates, references, notes or `supplierConfirmed`, or a date or a note on one of its lines. Those writes do not move the order. Read the open orders in full at an interval and compare ([step 1](#step-1--pick-the-route-and-its-mode)) |
| `200` on every pull, a record missing for good | none | The window began at the last start, or at the last record read, without a margin. Begin 60 seconds earlier ([step 5](#step-5--the-next-pull-starts-60-seconds-before-the-last-start)) |
| `200`, records counted twice on your side | none | The write to your store is an insert. Upsert by `identifiers/key` ([step 6](#step-6--write-by-key-and-a-record-read-twice-is-stored-once)) |
| Webhook: `"when": "never"` | `Cannot schedule 'WebHook '<name>'' — webhook has no oauth2Client. … Webhook paused.` | No `oauth2Client` on the webhook. Set one and write `when` again ([step 7](#step-7--the-same-pull-as-a-sync-webhook)) |
| Webhook: runs succeed, nothing is sent, `error` is `null` | none | The first run ([step 8](#step-8--the-first-run-sends-nothing)); or a client that holds none of `me`, `admin:read`, `admin` and the scope of a config panel or of a key-value store, for which the `lastStart` placeholder resolves to `null` ([step 7](#step-7--the-same-pull-as-a-sync-webhook)) |
| Webhook: `error` set, `attempts` above 0 | `Error while executing: Request to <url> with item <n> in sequence failed with: <status>: <status text> – <body>` | The receiver refused an element. The run stopped there, `lastStart` stayed, and the webhook retries a minute later, `maxAttempts` times; the failure after the last retry stops it ([step 10](#step-10--a-run-that-fails-keeps-its-window)) |

---

## Related

- [Operators → Time-relative queries](../reference/operators.md#time-relative-queries-before-and-after) — the routes, relative times, the modes of every collection
- [Operators → Polling efficiently](../reference/operators.md#polling-efficiently) — why a tight window costs less than a generous one
- [Pagination → Cursor pagination](../reference/pagination.md#cursor-pagination) — the headers, the sort field, the walk that stops
- [Pagination → Time-relative endpoints](../reference/pagination.md#time-relative-endpoints) — paging a window that lies in the past
- [Sync Webhooks](../reference/sync-webhooks.md) — `lastStart` and the other placeholders, `runOnce`, `reset` and `catchUp`, retries, `errorDetails`
- [Credentials → OAuth2 clients](../reference/credentials.md#oauth2-clients) — the webhook's client and its scopes
- [Working with the Configuration Store → Scopes](../reference/working-with/configuration-store.md#scopes) — what `me` and `admin:read` reach under `/v1/context`
- [Orders examples → Time-relative queries](examples/orders.md#time-relative-queries) — the order routes in curl
- [Writes That Are Safe to Send Twice](idempotent-writes.md) — the other half of a sync: writes a retry can repeat
