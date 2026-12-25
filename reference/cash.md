# Cash: Transfers, Float Slips and Cash Register Reports

Three collections hold the cash of the tills. `/v1/cash-transfers` moves cash between a till's cash box and the cash storage of a store. `/v1/cash-float-slips` lists the slips a till prints when cash is taken out of its drawer or put into it. `/v1/cash-register-reports` holds the report a till opens for its cash, which a back office or finance integration counts, reports, approves and revises.

---

## Table of Contents

1. [Scopes](#scopes)
2. [Cash Transfers](#cash-transfers)
3. [Cash Float Slips](#cash-float-slips)
4. [Cash Register Reports](#cash-register-reports)
5. [Counting](#counting)
6. [Report, Approve, Revise](#report-approve-revise)
7. [E-mailing a Report](#e-mailing-a-report)
8. [Pitfalls](#pitfalls)
9. [Related](#related)

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/cash-transfers` | `retail:read`, `retail:write` | `retail:write` |
| `/v1/cash-float-slips` | `retail:read`, `retail:write` | read-only |
| `/v1/cash-register-reports` | `retail:read`, `retail:write` | `retail:write`: `notes`, `diffExplanation`, `bankBagId` and the actions |

`read:api` carries `retail:read`. Under `pos:read` alone the three collections answer `404`.

**References follow the scopes of what they refer to.** A POS terminal on a transfer, a slip or a report is read and written under a scope that reaches POS terminals, such as `pos:read`; an organization node under a scope that reaches agents, such as `supply-chains:read` (under `org:read` on a key without a `node` it is not found); a user under a scope that reaches users; a currency denomination under a scope that reaches currency denominations, such as `pos:read`. Under `retail:read` alone a completed transfer reads without its two ends:

```json
{
  "@type": "cash transfer",
  "identifiers": { "@type": "cash transfer identifiers", "key": "b0d5ed74…", "transferId": "000001", "com.example.transferId": "CT-1" },
  "status": "Completed",
  "currencyCode": "SEK",
  "amount": "200",
  "timestamp": "2026-12-22T01:52:27.615Z"
}
```

**A write under the read scope is a silent answer, as everywhere.** Under `retail:read` a `PATCH` of a transfer or a report answers `200` and stores nothing, and a `POST` to `/v1/cash-transfers` answers `400` `Found no matching 'cash transfer' using this index. Check identifiers.` See [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Cash Transfers

"A movement of cash between the cash box of a POS terminal and the cash storage of an organization node, such as a store's safe. A new transfer can be changed until it is completed; completing it stamps its time, its user and its number, and the cash register reports of the terminal count it."

| Member | Type | In a plain GET | What it is |
|---|---|---|---|
| `identifiers` | `cash transfer identifiers` | ✓ | Your own identifiers, and `transferId`: "The number of the cash transfer, issued when it is completed". Six digits, counted from `000001` |
| `status` | `string`, read-only | ✓ | "New or Completed. A transfer is completed through actions/complete" |
| `currencyCode` | `currency code?` | ✓ | "The currency of the cash moved" |
| `amount` | `decimal?` | ✓ | "The amount moved, above zero" |
| `sourcePosTerminal` | `POS terminal?` | ✓ | "The POS terminal whose cash box the cash leaves. Name the source by this or by sourceOwner." |
| `sourceOwner` | `agent?` | ✓ | "The organization node whose cash storage the cash leaves. Name the source by this or by sourcePosTerminal." |
| `destinationPosTerminal` | `POS terminal?` | ✓ | "The POS terminal whose cash box the cash goes to. Name the destination by this or by destinationOwner." |
| `destinationOwner` | `agent?` | ✓ | "The organization node whose cash storage the cash goes to. Name the destination by this or by destinationPosTerminal." |
| `timestamp` | `date-time?`, read-only | ✓ | "When the transfer was completed; null while it is new" |
| `user` | `user?`, read-only | — | "The user who completed the transfer" |
| `actions` | `cash transfer actions` | — | `complete` |

A member that is not set is left out of the plain GET. An owner is an organization node: a company or a store whose parents end at the root organization (`GET /v1/root-organization`). A company of the tenant is not enough. A store is accepted when its company's `parent` is the root organization; a store whose company reads `"parent": null`, or whose company's `parent` is a company that reads `"parent": null`, is refused with `400` `Invalid destinationOwner — must match exactly one existing organization node.`

### Making and completing a transfer

`actions.complete` set to `true` completes a transfer. It can be sent in the `POST` that makes the transfer. Cash from a till to the safe of its store:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/cash-transfers" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.transferId": "CT-1"},
    "currencyCode": "SEK",
    "amount": "200",
    "sourcePosTerminal": {"identifiers": {"posTerminalName": "Till 1"}},
    "destinationOwner": {"identifiers": {"com.example.storeId": "STORE-1"}},
    "actions": {"complete": true}
  }]'
```

`200`:

```json
[
  {
    "@type": "cash transfer",
    "identifiers": { "@type": "cash transfer identifiers", "key": "b0d5ed74…", "transferId": "000001", "com.example.transferId": "CT-1" },
    "status": "Completed",
    "currencyCode": "SEK",
    "amount": "200",
    "sourcePosTerminal": { "@type": "POS terminal", "identifiers": { "posTerminalName": "Till 1" } },
    "destinationOwner": { "@type": "store", "identifiers": { "com.example.storeId": "STORE-1" }, "name": "Harbour Street" },
    "timestamp": "2026-12-22T01:52:27.615Z",
    "actions": { "@type": "cash transfer actions" }
  }
]
```

Without the action the transfer is made `New`, with no `transferId` and no `timestamp`, and its members can be changed. Complete it later with a `PATCH`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-transfers/com.example.transferId=CT-3~just(identifiers,status,amount,timestamp)" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"complete": true}}'
```

`200`:

```json
{
  "@type": "cash transfer",
  "identifiers": { "@type": "cash transfer identifiers", "key": "ab87be79…", "transferId": "000003", "com.example.transferId": "CT-3" },
  "status": "Completed",
  "amount": "500",
  "timestamp": "2026-12-22T01:56:16.962Z",
  "actions": { "@type": "cash transfer actions" }
}
```

`PUT /v1/cash-transfers/{id}/actions/complete` with the body `true` completes it too and answers `200` `null`: read the transfer for the outcome.

Once a transfer is completed, any change answers `409`. A write of a member with the value it already has answers `200`. A transfer is never deleted, new or completed: a wrong one is corrected by a transfer in the other direction.

### Reading by time

`/v1/cash-transfers/after/{timestamp}` and `/before/{timestamp}` list the transfers by the time they were completed. The only mode is `create`: see [Operators → Time-relative queries](operators.md#time-relative-queries-before-and-after). A new transfer has no time and is in neither list; `~where(status=New)` on the collection lists the transfers that wait.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/cash-transfers/after/2026-12-22T00:00:00Z~just(identifiers,status,timestamp)"
```

`200`:

```json
[
  { "@type": "cash transfer", "identifiers": { "@type": "cash transfer identifiers", "key": "b0d5ed74…", "transferId": "000001", "com.example.transferId": "CT-1" }, "status": "Completed", "timestamp": "2026-12-22T01:52:27.615Z" },
  { "@type": "cash transfer", "identifiers": { "@type": "cash transfer identifiers", "key": "df3fda7d…", "transferId": "000002", "com.example.transferId": "CT-2" }, "status": "Completed", "timestamp": "2026-12-22T01:53:31.741Z" }
]
```

### Refusals

| Request | Status | `details` |
|---|---|---|
| A `currencyCode` that is no currency | `400` | `Unknown currency code 'XYZ'.` |
| An `amount` of 0 or less | `400` | `The amount of a cash transfer must be positive.` |
| Both `sourcePosTerminal` and `sourceOwner` | `400` | `Name the source by sourcePosTerminal or by sourceOwner, not both.` The same for the destination |
| A POS terminal that is not found | `400` | `Invalid sourcePosTerminal — must match exactly one existing POS terminal.` |
| An owner that is no organization node, such as a customer, or a store whose company is not under the root organization | `400` | `Invalid destinationOwner — must match exactly one existing organization node.` |
| An owner whose identifier names nobody | `400` | `Invalid destinationOwner — must match exactly one existing agent.` |
| `complete` on a transfer that is completed | `409` | `Only a new cash transfer can be completed.` |
| `complete` on a transfer that lacks a member | `400` | The first that applies of `The cash transfer has no currency.`, `The cash transfer has no amount.`, `The cash transfer has no source.`, `The cash transfer has no destination.` |
| A change to a completed transfer | `409` | `Only a new cash transfer can be changed.` |
| `DELETE` | `400` | `A cash transfer cannot be deleted.` |

A refusal for a terminal or an owner carries the reference that was sent in `info.invalidItem`.

---

## Cash Float Slips

"The slip a POS terminal prints when cash is taken out of its cash box or put into it. Slips are made by the tills and are read-only; the cash moved is also a completed cash transfer."

| Member | Type | What it is |
|---|---|---|
| `identifiers` | `cash float slip identifiers` | `slipId`: "The number printed on the slip" |
| `timestamp` | `date-time`, read-only | "When the cash was moved" |
| `posTerminal` | `POS terminal?` | "The POS terminal the cash was moved at. Read under a scope that reaches POS terminals" |
| `user` | `user?` | "The user who moved the cash. Read under a scope that reaches users" |
| `amount` | `decimal`, read-only | "The amount moved, without sign" |
| `currencyCode` | `currency code`, read-only | "The currency of the cash moved" |
| `mode` | `string`, read-only | "Withdraw or Deposit" |
| `reason` | `string?`, read-only | "The reason given at the till" |

A slip is addressed by its `slipId`. Under `retail:read` alone it answers without `posTerminal` and `user`.

A slip is made by a till, and no request makes one. A till that took 200 out of its cash box with a reason reads:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/cash-float-slips/slipId=cf1700000000000-0a1b2c3d~just(identifiers,timestamp,amount,currencyCode,mode,reason)"
```

```json
{
  "@type": "cash float slip",
  "identifiers": { "@type": "cash float slip identifiers", "key": "…", "slipId": "cf1700000000000-0a1b2c3d" },
  "timestamp": "…",
  "amount": "200",
  "currencyCode": "SEK",
  "mode": "Withdraw",
  "reason": "Change for the day"
}
```

A plain `GET` carries `posTerminal` and `user` as well, under a key that reads them. A slip made without a reason has no `reason` in a plain `GET`; named in `~just` it reads `null`. The cash moved reads in `/v1/cash-transfers` as a transfer with `status` `Completed`, the till as `sourcePosTerminal`, the till's store as `destinationOwner`, and the slip's `timestamp` and `amount`.

`/v1/cash-float-slips/after/{timestamp}` and `/before/{timestamp}` list the slips by time, in the mode `create` only.

On a tenant whose tills made no slip the collection and its time lists answer `200` `[]`, and `GET /v1/cash-float-slips/slipId=<id>` for a slip that does not exist answers `200` `null`.

A `POST` to `/v1/cash-float-slips` makes nothing. Without `identifiers` in the body it answers `200` `[null]`; with a `slipId` it answers `400` `Found no matching 'cash float slip' using this index. Check identifiers.`

---

## Cash Register Reports

A cash register report is opened by the till and covers the cash of one POS terminal over an interval. While it is `pending` a client writes its notes and counts it; then the report is reported, and after that approved, or revised when it was wrong. [Closing the Till](../guide/examples/closing-the-till.md) walks one report from the start of the day to its approval.

**How a report comes to exist.** No request makes one. A till whose POS profile has `countables` shows its start-of-day dialog when the terminal has no report open, and the cashier's confirmation of the float opens the report. A profile without `countables` has no cash register report at all. The till's "End of day" closes the report, which makes it `pending`; a report left open is closed by the server in the first minute of the next day. To work with a report on a test tenant, open and close a day at a till first.

**The six values of `status`:**

| `status` | What brings it | What it takes | What it reads |
|---|---|---|---|
| `open` | The till's start of day, when the terminal's report before it is reported or the terminal has none; for a `locked` report whose day still runs, the `report` of the report before it | Nothing | No `intervalEnd`. `empty` is `true`, `cashSummation` has no currency, and `counting` holds `incoming` and `declaredInItStart` with every other figure `0`, whatever was sold |
| `locked` | The till's start of day, when the terminal's report before it is not reported yet. The report stays `locked` through its day and after the till's end of day, until the report before it is reported: it then turns `open` while its own day still runs, and `pending` when its day has ended. The reports of one terminal are reported in order | Nothing | As `open`; `intervalEnd` is set once the day has ended. `incoming` is `0` |
| `pending` | The till's end of day, or the first minute of the next day; for a `locked` report whose day has ended, the `report` of the report before it; for a revision, `revise` | `notes`, `diffExplanation`, `bankBagId`, `count`, `countDenominations`, `report` | `intervalEnd`, and `counting` with the transfers, the sales and `expected`. `incoming` is the `leaveForTomorrow` of the report before it. `empty` is `false` when `expected` is not `0`; a pending report whose `expected` is `0` reads `empty` `true` and a `cashSummation` without a currency, whatever is counted, until it is reported with an amount |
| `reported` | `actions.report` | `approve`, `revise` | `savedAt`, `reportedBy`, and `cashSummation` with the counted amounts |
| `inspected` | `actions.approve` | No note, no bank bag, no count and no revision | `inspectedBy` |
| `revised` | `actions.revise` on this report: its revision is a new `pending` report | Nothing | `revision` |

`actions.sendDocumentEmail` is taken in every state. What a state does not take is refused with `409`, in every state alike:

| Request | `details` |
|---|---|
| A write of `notes`, `diffExplanation` or `bankBagId`, `count` or `countDenominations`, on a report that is not `pending` | `Only a pending cash register report can be changed.` |
| `report` on a report that is not `pending` | `Only a pending cash register report can be reported.` |
| `approve` on a report that is not `reported` | `Only a reported cash register report can be approved.` |
| `revise` on a report that is not `reported` | `Only a reported cash register report can be revised.` |

A write of a member with the value it already has answers `200` on a report that is not `pending` too, and so does an action set to `false`. An `inspected` report is not revised: `revise` is for a report that is `reported`. `~where(status=pending)` lists the reports that wait for a count.

A terminal's next report does not wait for a revision: when a report is revised, the report after it stays `pending`, and its `incoming` keeps the amount the original left. A report opened after the revision is approved reads the original's amount in `incoming` too, not the revision's.

`/v1/cash-register-reports/{id}`: a report is addressed by `reportId`, the terminal's prefix followed by `CRR` and ten digits (`KASCRR0000000002`). A revision adds `-001`.

The plain GET answers `identifiers`, `intervalStart`, `posTerminal`, `status`, `bankBags`, `cashSummation`, `cashSummationEntries`, `empty` and, when they are set, `intervalEnd`, `savedAt`, `reportedBy`, `inspectedBy`, `lastReceipt`, `notes` and `diffExplanation`. Named in `~just(…)`, a member that is not set reads `null`.

| Member | When it is set | What it is |
|---|---|---|
| `savedAt` | `report` | "The timestamp when the report was saved" |
| `reportedBy` | `report` | "The agent that reported the cash register report": the person of the key's user |
| `inspectedBy` | `approve` | "The agent that inspected the cash register report": the person of the user who approved it. A report that is not approved has none |
| `lastReceipt` | The till's end of day, when the day had a receipt | "The last receipt in the report" |
| `bankBags` | A write of `bankBagId`, while the report is pending | One element with the bag's `bagId`; `[]` before. The bag is there from the write on, before `report` |
| `cashSummation`, `cashSummationEntries` | `pending` and after | `bank`, `leave`, `declared`, `expected` and `difference` for SEK, NOK, EUR and USD, and for no other currency. Of the four, a currency with nothing counted and no difference is left out. `bank`, `leave` and `declared` read `0` until the report is reported, whatever `counting` holds. For a report that counts another currency read `counting`, which has an entry for every currency of the profile |

The members below are read with `~with(…)`, `~just(…)` or `~withAll`:

| Member | Type | What it is |
|---|---|---|
| `name` | `string`, read-only | "The name of the report: the terminal's name and the report's number, with the revision number of a revision" (`Till 1-KASCRR0000000002`) |
| `node` | `agent?` | "The organization node the terminal belonged to when the report was opened. Read under a scope that reaches agents" |
| `device` | `device?` | "The device the terminal was assigned when the report was opened. Read under a scope that reaches devices" |
| `createdBy` | `agent?` | "The agent whose user opened the report" |
| `counting` | `cash register report counting[]`, read-only | "One entry for each currency the report counts, with its incoming, expected and counted figures. Written through actions/count and actions/countDenominations" |
| `denominationCounts` | `cash register report denomination count[]`, read-only | "The pieces of each denomination counted to the bank and left for tomorrow. Written through actions/countDenominations" |
| `incomingCashTransfers` | `cash transfer[]`, read-only | "The cash transfers into the terminal's cash box in the report's period". A transfer that is `New` has no time and is listed on every report of the terminal |
| `outgoingCashTransfers` | `cash transfer[]`, read-only | "The cash transfers out of the terminal's cash box in the report's period". A transfer that is `New` has no time and is listed on every report of the terminal |
| `bankBagId` | `string?` | "The id of the bank bag the money to the bank goes in. Written under retail:write while the report is pending" |
| `revisionNumber` | `number?`, read-only | "The number of the revision, from 1; null for an original report" |
| `revisionOf` | `cash register report?` | "The report this report is a revision of" |
| `revision` | `cash register report?` | "The revision made of this report through actions/revise" |
| `next` | `cash register report?` | "The next cash register report of the terminal" |
| `previous` | `cash register report?` | "The previous cash register report." A revision reads the `previous` of the report it revises, and no `next` |
| `actions` | `cash register report actions` | `count`, `countDenominations`, `report`, `approve`, `revise`, `sendDocumentEmail` |

`notes`, `diffExplanation` and `bankBagId` are written while `status` is `pending`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002" \
  -H "Content-Type: application/json" \
  -d '{"notes": "Counted twice.", "diffExplanation": "A 100 note was in the wrong drawer."}'
```

`200`:

```json
{
  "@type": "cash register report",
  "identifiers": { "@type": "POS report identifiers", "key": "7bbf3c27…", "reportId": "KASCRR0000000002" },
  "intervalStart": "2026-12-22T20:32:41.800Z",
  "intervalEnd": "2026-12-22T20:33:36.368Z",
  "posTerminal": { "…": "…" },
  "lastReceipt": { "…": "…" },
  "status": "pending",
  "bankBags": [],
  "notes": "Counted twice.",
  "diffExplanation": "A 100 note was in the wrong drawer.",
  "cashSummation": { "@type": "cash currency summation", "SEK": { "@type": "cash summation", "bank": "0", "leave": "0", "declared": "0", "expected": "340", "difference": "-340" } },
  "cashSummationEntries": [ { "@type": "cash summation entry", "bank": "0", "leave": "0", "declared": "0", "expected": "340", "difference": "-340", "currency": "SEK" } ],
  "empty": false
}
```

A write to a report that is not pending answers `409` `Only a pending cash register report can be changed.`

What the collection does not take:

| Request | Answer |
|---|---|
| `POST /v1/cash-register-reports` | Without `identifiers` in the body `200` `[null]`; with a `reportId` `400` `Found no matching 'cash register report' using this index. Check identifiers.` Nothing is made either way: a report is opened by the till, never by a `POST` ([how a report comes to exist](#cash-register-reports)) |
| `DELETE` | `200` `{"deletedCount": 0, "info": "Nothing happened"}` |
| `/v1/cash-register-reports/after/{timestamp}`, `/before/{timestamp}` | `404`: the collection has no time-relative lists |
| `PATCH /v1/cash-register-reports/properties/dynamic` | `200`, and nothing is registered: see [Dynamic Properties](resource-patterns.md#which-scope-registers-which-collection) |

---

## Counting

The currencies a report counts are the countables of the terminal's POS profile. `counting` has one entry for each:

| Member | What it is |
|---|---|
| `type` | "What is counted: an ISO 4217 currency code" |
| `incoming` | "The change left by the previous report" |
| `declaredInItStart` | "The change declared when the till opened" |
| `incomingTransfer` | "The cash transferred into the cash box in the period, once the report is reported" |
| `outgoingTransfer` | "The cash transferred out of the cash box in the period, once the report is reported" |
| `netSales` | "The cash sales of the period, less cash refunds" |
| `expected` | "The cash expected in the till" |
| `sendToBank` | "The cash counted to the bank" |
| `leaveForTomorrow` | "The cash counted to stay in the till" |

Every figure is a decimal string and read-only. The two counted figures are set through the actions. The two transfer figures are filled in when the report turns `pending`, not when it is reported, whatever their descriptions say.

**What the figures read, state by state.** While the report is `open` or `locked`, `incomingTransfer`, `outgoingTransfer`, `netSales` and `expected` read `0`. From `pending` on they are filled in, the two transfer figures with the transfers that were completed when the report turned `pending`. A transfer completed after that and before the till's next start of day is listed in `outgoingCashTransfers` or `incomingCashTransfers` and is in neither figure, nor in `expected`: see [Pitfalls](#pitfalls). A transfer completed after the till's next start of day is not on this report: the next report lists it, and counts it when it turns `pending`. `expected` is `incoming` plus `incomingTransfer` less `outgoingTransfer` plus `netSales`. `declaredInItStart` is not part of it: a till that declares a float of 500 on its first report, where `incoming` is `0`, reads an `expected` that is 500 below the cash in its drawer. The sum holds on an original report. A revision reads `"netSales": "0"` beside the `expected` of the report it revises.

**`actions.count`** takes one object or a list, one for each currency: `type` (the currency code), `sendToBank` and `leaveForTomorrow`. "An absent amount is left as it is."

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(status,counting)" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"count": [{"type": "SEK", "sendToBank": "40.00", "leaveForTomorrow": "300.00"}]}}'
```

`200`:

```json
{
  "@type": "cash register report",
  "status": "pending",
  "counting": [
    { "@type": "cash register report counting", "type": "SEK", "incoming": "320", "declaredInItStart": "300", "incomingTransfer": "0", "outgoingTransfer": "0", "netSales": "20", "expected": "340", "sendToBank": "40", "leaveForTomorrow": "300" }
  ],
  "actions": { "@type": "cash register report actions" }
}
```

The amounts are stored as they are sent. Nothing compares them with `expected`, and an amount below zero is stored too.

**`actions.countDenominations`** takes one object or a list: `denomination` (a [currency denomination](../guide/examples/pricing.md#currency-denominations)), `toBank` and `leaveForTomorrow`, in pieces. "An absent count is left as it is." The `sendToBank` and `leaveForTomorrow` of the currency are then summed again from the pieces, and an amount set by `count` before is replaced. 2 notes of 20 to the bank, 3 notes of 100 left in the till:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(counting,denominationCounts)" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"countDenominations": [
    {"denomination": {"identifiers": {"com.example.denomId": "SEK-20"}}, "toBank": 2},
    {"denomination": {"identifiers": {"com.example.denomId": "SEK-100"}}, "toBank": 0, "leaveForTomorrow": 3}
  ]}}'
```

`200`:

```json
{
  "@type": "cash register report",
  "counting": [
    { "@type": "cash register report counting", "type": "SEK", "incoming": "320", "declaredInItStart": "300", "incomingTransfer": "0", "outgoingTransfer": "0", "netSales": "20", "expected": "340", "sendToBank": "40", "leaveForTomorrow": "300" }
  ],
  "denominationCounts": [
    { "@type": "cash register report denomination count", "denomination": { "@type": "currency denomination", "identifiers": { "@type": "common identifiers", "key": "f0e3a268…", "com.example.denomId": "SEK-20" }, "name": "20 kr", "value": "20", "divisible": false, "instanceType": "Cash" }, "toBank": 2, "leaveForTomorrow": 0 },
    { "@type": "cash register report denomination count", "denomination": { "@type": "currency denomination", "identifiers": { "@type": "common identifiers", "key": "741fd3c0…", "com.example.denomId": "SEK-100" }, "name": "100 kr", "value": "100", "divisible": false, "instanceType": "Cash" }, "toBank": 0, "leaveForTomorrow": 3 }
  ],
  "actions": { "@type": "cash register report actions" }
}
```

`denominationCounts` holds one entry for each denomination counted, with the `denomination`, `toBank` and `leaveForTomorrow` in pieces. A count of 0 pieces of a denomination that was never counted answers `200` and adds no entry.

Only one side is summed again when only one side is sent: a request with `toBank` alone leaves `leaveForTomorrow` of the currency as it was.

A denomination is found under a scope that reaches currency denominations, such as `pos:read`. Under `retail:write` alone it is not found.

| Request | Status | `details` |
|---|---|---|
| A currency the report does not count | `400` | `The report does not count EUR.` |
| A denomination that is not found, or no `denomination` | `400` | `Invalid denomination — must match exactly one existing currency denomination.` The reference that was sent is in `info.invalidItem` |
| A report that is not pending | `409` | `Only a pending cash register report can be changed.` |

---

## Report, Approve, Revise

Three actions, each set to `true`:

| Action | What it does |
|---|---|
| `report` | "Reports a pending report. A bank bag id is needed when the terminal's profile makes it mandatory and money goes to the bank". `savedAt` and `reportedBy` are set |
| `approve` | "Approves a reported report. The credential's user needs the permission cos.pos.cashRegisterReport.approve". `status` reads `inspected` and `inspectedBy` is set |
| `revise` | "Makes a pending revision of a reported report, named by the member revision. The credential's user needs the permission cos.pos.cashRegisterReport.revise" |

The answer shows the report after the action. `bankBagId`, `notes`, a count and `report` go in one request: the members and the count are written first.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002" \
  -H "Content-Type: application/json" \
  -d '{"bankBagId": "BAG-1", "actions": {"report": true}}'
```

`200`:

```json
{
  "@type": "cash register report",
  "identifiers": { "@type": "POS report identifiers", "key": "7bbf3c27…", "reportId": "KASCRR0000000002" },
  "savedAt": "2026-12-22T20:42:59.726Z",
  "intervalStart": "2026-12-22T20:32:41.800Z",
  "intervalEnd": "2026-12-22T20:33:36.368Z",
  "posTerminal": { "…": "…" },
  "reportedBy": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "ea599711…", "com.example.personId": "P-1" }, "fullName": "Rita Berg", "givenName": "Rita", "familyName": "Berg" },
  "lastReceipt": { "…": "…" },
  "status": "reported",
  "bankBags": [ { "@type": "bank bag", "identifiers": { "@type": "bank bag identifiers", "key": "d27b62d3…", "bagId": "BAG-1" } } ],
  "notes": "Counted twice.",
  "diffExplanation": "A 100 note was in the wrong drawer.",
  "cashSummation": { "@type": "cash currency summation", "SEK": { "@type": "cash summation", "bank": "40", "leave": "300", "declared": "340", "expected": "340", "difference": "0" } },
  "cashSummationEntries": [ { "@type": "cash summation entry", "bank": "40", "leave": "300", "declared": "340", "expected": "340", "difference": "0", "currency": "SEK" } ],
  "empty": false,
  "bankBagId": "BAG-1",
  "actions": { "@type": "cash register report actions" }
}
```

`cashSummation` holds the count from here on: `declared` is `bank` plus `leave`, and `difference` is `declared` less `expected`. A report whose profile does not have `bankBagMandatory` is reported without a `bankBagId` too.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(status,reportedBy,inspectedBy)" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"approve": true}}'
```

`200`, sent with the key of another user than the one who reported:

```json
{
  "@type": "cash register report",
  "status": "inspected",
  "reportedBy": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "ea599711…", "com.example.personId": "P-1" }, "fullName": "Rita Berg", "givenName": "Rita", "familyName": "Berg" },
  "inspectedBy": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "1abdc34f…", "com.example.personId": "P-2" }, "name": "Arne Holm" },
  "actions": { "@type": "cash register report actions" }
}
```

**`reportedBy` and `inspectedBy` name who did it.** Each reads the person of the user whose key sent the action. Before the approval `GET …~just(reportedBy,inspectedBy)` answers `"inspectedBy": null` and the plain GET has no `inspectedBy`; after it both hold the member. The same user can report and approve, and the two members then read the same person. When the request that sets the member carries a `~just(…)` projection naming it, the person reads there with `name`; without a projection, and in every later `GET`, it reads with `fullName`, `givenName` and `familyName`.

**A revision is a copy.** `revise` leaves the original with `status` `revised` and makes a report that is `pending`, with `revisionNumber` 1, `revisionOf` the original, the original's `reportId` followed by `-001` and the original's `name` followed by `-001`. The original's `revision` reads the copy: send the `revise` to `…~just(status,revision)` and the answer holds it. The copy is counted and reported like any pending report. What it starts with:

| Of the original | In the copy |
|---|---|
| The interval, the terminal, `incoming`, `declaredInItStart`, the transfers, `expected` | The same |
| `netSales` | `0`. The copy keeps the original's `expected`, so on a revision `expected` is not the sum of the figures beside it: read `netSales` from the original |
| `sendToBank`, `leaveForTomorrow` | The same amounts |
| `denominationCounts` | `[]`. A `countDenominations` on the copy sums the copy's own pieces: count every denomination again, or set the amounts with `count` |
| `notes` | The same |
| `diffExplanation`, `bankBagId`, `bankBags` | Not set |
| `savedAt`, `reportedBy`, `inspectedBy`, `next` | Not set |

Read what a revision counted from its `counting`. Its `cashSummation` adds the amounts of the report it revises to its own: an original with 60 to the bank and a revision with 40 read `"bank": "100"` on the revision.

A revision that is `reported` can be revised again: it reads `revised`, and its revision has `-002`, `revisionNumber` 2 and the first revision as `revisionOf`.

**`approve` and `revise` need a user with the permission**, beside `retail:write`. Three things must hold, and each one missing answers the same `409`:

- The key has a user. The permission is checked before the status of the report, and an API key without a user is always refused.
- The key has a `node` ([API key credentials](credentials.md#api-key-credentials)).
- The user holds a role with the permission through a [role assignment](user-roles.md#role-assignments) whose `node` is the key's node or the root organization above it. An assignment without a `node` does not give it.

| Request | Status | `details` |
|---|---|---|
| `report` with money to the bank, no `bankBagId`, on a terminal whose profile has `bankBagMandatory` | `400` | `A bank bag id is required when money is sent to the bank.` |
| `report` on a report that is not pending | `409` | `Only a pending cash register report can be reported.` |
| `approve` or `revise` without the permission | `409` | `The user lacks the permission cos.pos.cashRegisterReport.approve.` (or `….revise.`) |
| `approve` on a report that is not reported | `409` | `Only a reported cash register report can be approved.` |
| `revise` on a report that is not reported | `409` | `Only a reported cash register report can be revised.` |

---

## E-mailing a Report

**`actions.sendDocumentEmail`** "e-mails the report, rendered with a template, as the back office's Export dialog does. The message is queued; read how it went from `/v1/message-deliveries`." It takes one object for each request; a list is refused.

| Member | Type | What it is |
|---|---|---|
| `templateId` | `string` | "A template whose `domainType` is `CashRegisterReport` and that exports as PDF or Excel." |
| `to` | `email address` | "The address to send to. Required: a report has no counterparty to take it from." |
| `subject` | `string?` | "Defaults to the document type's title and the report's caption, in the caller's locale. An empty text is refused." |
| `body` | `string?` | "The text of the e-mail. Required." |

A cash register report has no caption, so the default subject is the title alone: `Kassaregisterrapport` for a caller whose locale is Swedish.

A report that is `inspected` is e-mailed like one that is not:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(status)" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"sendDocumentEmail": {
    "templateId": "com.example.cash-report",
    "to": "finance@example.com",
    "body": "The report of today."
  }}}'
```

`200`:

```json
{ "@type": "cash register report", "status": "inspected", "actions": { "@type": "cash register report actions" } }
```

A `200` means queued, not delivered: the outcome is the delivery's `status` in [the message log](operations.md#the-message-log). The delivery of this request, on a tenant with no mail provider switched on:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/message-deliveries~orderBy(timestamp:desc)~take(1)~just(timestamp,messageType,status,error,subject,regardingType,recipients)"
```

```json
[
  {
    "@type": "message delivery",
    "timestamp": "2026-12-22T20:43:20.082Z",
    "messageType": "EmailMessage",
    "status": "Retrying",
    "error": "No email provider is active. Registered providers: SMTP, Microsoft Graph. Enable and configure at least one provider in Settings → Integrations → Email.",
    "subject": "Kassaregisterrapport",
    "regardingType": "CashRegisterReport",
    "recipients": [
      { "@type": "message recipient delivery", "recipient": { "@type": "agent", "identifiers": { "@type": "common identifiers", "key": "452e3a01…" } }, "address": "finance@example.com", "role": "to", "status": "Retrying", "error": "No email provider is active. …", "statusChangedAt": "2026-12-22T20:43:20.588Z" }
    ]
  }
]
```

The delivery's `regarding` holds the key of the report. The `recipient` is an agent that the server makes for the address.

| Request | Status | `details` |
|---|---|---|
| A list in `sendDocumentEmail` | `400` | `sendDocumentEmail sends one e-mail for each request: send one object.` |
| No `to` | `400` | `An address is required: name one in "to".` |
| No `body` | `400` | `A text is required: give one in "body".` |
| A `templateId` that no template has | `400` | `No template has the id 'nope'.` |
| A template of another `domainType` | `400` | `Template 'com.example.float-slip' is for CashFloatSlip documents, not for this document.` |

---

## Pitfalls

- **Naming a till or a store in a cash transfer needs a scope that reads it**, beside `retail:write`. Without it the end is "not found": `400` `Invalid sourcePosTerminal — must match exactly one existing POS terminal.`, which reads as a wrong identifier.
- **A transfer made without `actions.complete` stays `New`**, and no cash register report counts it. A new transfer into or out of a till is listed in `incomingCashTransfers` or `outgoingCashTransfers` of every report of the till, with `"status": "New"`: it has no time, so no period leaves it out, and reports that were reported, approved or revised before it was made list it too. `incomingTransfer` and `outgoingTransfer` of `counting` leave it out.
- **A completed transfer cannot be changed, and no transfer can be deleted.** Correct a wrong one by a transfer in the other direction.
- **A transfer completed after the report turned `pending`, when the till's next report is not started yet, is listed and not counted.** The pending report shows it in `outgoingCashTransfers` (or `incomingCashTransfers`), and its `outgoingTransfer` and `expected` stay as they were when the report turned `pending`, after `report` too. No action sums the report again, and the terminal's next report, started later, neither lists nor counts the transfer. Where the next report is already started, a transfer belongs to it: the pending report does not list it, and the next report counts it in `outgoingTransfer` and `expected` when it turns `pending`. Complete the transfers of a day before the till's end of day, or explain the difference in `diffExplanation`.
- **Counting by denomination needs a scope that reads denominations.** `retail:write` alone does not find them.
- **`approve` and `revise` need a user with the permission.** An API key without a user gets `409`, whatever its scopes. So does a key without a `node`, and a user whose role assignment has no `node`: see [Report, Approve, Revise](#report-approve-revise).
- **A report that follows an unreported one is `locked`**, from the start of its day. Report a terminal's reports in order.
- **Nothing checks a count.** `count` stores what is sent, an amount below zero too, and `report` takes a count that differs from `expected`.
- **A revision has the amounts and not the pieces.** After `revise`, a count of one denomination replaces the copied amount of that side by that one denomination.
- **A `POST` to a read-only collection answers `200` `[null]`** when its body has no `identifiers`: `/v1/cash-register-reports` and `/v1/cash-float-slips` make nothing.
- **A write under `retail:read` answers `200` and does nothing.** Read the report or the transfer back.

---

## Related

- [POS Audit](pos-audit.md) — the journal of the tills, the audit file of a till, X and Z reports
- [Sales Reports](sales-reports.md) — period reports and sales statistics
- [Pricing Examples → Currency Denominations](../guide/examples/pricing.md#currency-denominations) — the notes and coins a count names
- [Operations → The Message Log](operations.md#the-message-log) — how an e-mailed report went
- [User Roles](user-roles.md) — the permissions of `approve` and `revise`
- [Credentials → Scope names](credentials.md#scope-names)
