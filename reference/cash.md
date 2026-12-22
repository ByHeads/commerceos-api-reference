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

A slip is addressed by its `slipId`. Under `retail:read` alone it answers without `posTerminal` and `user`. This example was not run:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/cash-float-slips/slipId=cf1700000000000-0a1b2c3d"
```

```json
{
  "@type": "cash float slip",
  "identifiers": { "@type": "cash float slip identifiers", "key": "…", "slipId": "cf1700000000000-0a1b2c3d" },
  "timestamp": "…",
  "amount": "500",
  "currencyCode": "SEK",
  "mode": "Withdraw",
  "reason": "To the safe"
}
```

`/v1/cash-float-slips/after/{timestamp}` and `/before/{timestamp}` list the slips by time, in the mode `create` only.

A `POST` to `/v1/cash-float-slips` answers `200` `[null]` and makes nothing.

---

## Cash Register Reports

A cash register report is opened by the till and covers the cash of one POS terminal over an interval. While it is `pending` a client writes its notes and counts it; then the report is reported, approved, and revised when it was wrong.

**How a report comes to exist.** No request makes one. A till whose POS profile has `countables` shows its start-of-day dialog when the terminal has no report open, and the cashier's confirmation of the float opens the report. A profile without `countables` has no cash register report at all. The till's "End of day" closes the report, which makes it `pending`; a report left open is closed by the server in the first minute of the next day. To work with a report on a test tenant, open and close a day at a till first.

**The six values of `status`:**

| `status` | What brings it | What it takes |
|---|---|---|
| `open` | The till's start of day. The report has no end yet | Nothing: every write and every action answers `409` |
| `locked` | The report is closed, and the terminal's report before it is not reported yet. The reports of one terminal are reported in order | Nothing: every write and every action answers `409` |
| `pending` | The till's end of day, or the first minute of the next day | `notes`, `diffExplanation`, `bankBagId`, `count`, `countDenominations`, `report` |
| `reported` | `actions.report` | `approve`, `revise` |
| `inspected` | `actions.approve` | No write |
| `revised` | `actions.revise` on this report: its revision is a new `pending` report | No write |

The refusals are `409` `Only a pending cash register report can be changed.` for a write or a count and `409` `Only a pending cash register report can be reported.` for `report`. The states `open` and `locked` are described from the till's behaviour and were not read from a report.

`/v1/cash-register-reports/{id}`: a report is addressed by `reportId`, the terminal's prefix followed by `CRR` and ten digits (`KASCRR0000000001`). A revision adds `-001`.

The plain GET answers `identifiers`, `intervalStart`, `intervalEnd`, `posTerminal`, `status`, `bankBags`, `cashSummation`, `cashSummationEntries`, `empty` and, when they are set, `savedAt`, `reportedBy`, `lastReceipt`, `notes` and `diffExplanation`. The members below are read with `~with(…)`, `~just(…)` or `~withAll`:

| Member | Type | What it is |
|---|---|---|
| `name` | `string`, read-only | "The name of the report: the terminal's name and the report's number, with the revision number of a revision" (`Till 1-KASCRR0000000001`) |
| `node` | `agent?` | "The organization node the terminal belonged to when the report was opened. Read under a scope that reaches agents" |
| `device` | `device?` | "The device the terminal was assigned when the report was opened. Read under a scope that reaches devices" |
| `counting` | `cash register report counting[]`, read-only | "One entry for each currency the report counts, with its incoming, expected and counted figures. Written through actions/count and actions/countDenominations" |
| `denominationCounts` | `cash register report denomination count[]`, read-only | "The pieces of each denomination counted to the bank and left for tomorrow. Written through actions/countDenominations" |
| `incomingCashTransfers` | `cash transfer[]`, read-only | "The cash transfers into the terminal's cash box in the report's period" |
| `outgoingCashTransfers` | `cash transfer[]`, read-only | "The cash transfers out of the terminal's cash box in the report's period" |
| `bankBagId` | `string?` | "The id of the bank bag the money to the bank goes in. Written under retail:write while the report is pending" |
| `revisionNumber` | `number?`, read-only | "The number of the revision, from 1; null for an original report" |
| `revisionOf` | `cash register report?` | "The report this report is a revision of" |
| `revision` | `cash register report?` | "The revision made of this report through actions/revise" |
| `next` | `cash register report?` | "The next cash register report of the terminal" |
| `actions` | `cash register report actions` | `count`, `countDenominations`, `report`, `approve`, `revise`, `sendDocumentEmail` |

`notes`, `diffExplanation` and `bankBagId` are written while `status` is `pending`. This example was not run:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000001" \
  -H "Content-Type: application/json" \
  -d '{"notes": "Counted twice.", "diffExplanation": "A 100 note was in the wrong drawer."}'
```

`200`:

```json
{
  "@type": "cash register report",
  "…": "…",
  "status": "pending",
  "notes": "Counted twice.",
  "diffExplanation": "A 100 note was in the wrong drawer."
}
```

A write to a report that is not pending answers `409` `Only a pending cash register report can be changed.`

What the collection does not take:

| Request | Answer |
|---|---|
| `POST /v1/cash-register-reports` | `200` `[null]`: a report is opened by the till, never by a `POST` ([how a report comes to exist](#cash-register-reports)) |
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

Every figure is a decimal string and read-only. The two counted figures are set through the actions.

**`actions.count`** takes one object or a list, one for each currency: `type` (the currency code), `sendToBank` and `leaveForTomorrow`. "An absent amount is left as it is." This example was not run:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000001" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"count": [{"type": "SEK", "sendToBank": "4500.00", "leaveForTomorrow": "1500.00"}]}}'
```

**`actions.countDenominations`** takes one object or a list: `denomination` (a [currency denomination](../guide/examples/pricing.md#currency-denominations)), `toBank` and `leaveForTomorrow`, in pieces. "An absent count is left as it is." The `sendToBank` and `leaveForTomorrow` of the currency are then summed again from the pieces. 9 notes of 500 and 2 of 100 to the bank, 3 notes of 100 left in the till. This example was not run:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000001" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"countDenominations": [
    {"denomination": {"identifiers": {"com.example.denomId": "SEK-500"}}, "toBank": 9},
    {"denomination": {"identifiers": {"com.example.denomId": "SEK-100"}}, "toBank": 2, "leaveForTomorrow": 3}
  ]}}'
```

`200`, cut to the counted figures of `counting`:

```json
{
  "@type": "cash register report",
  "…": "…",
  "counting": [
    { "type": "SEK", "…": "…", "sendToBank": "4700", "leaveForTomorrow": "300" }
  ]
}
```

`denominationCounts` then holds one entry for each denomination counted, with the `denomination`, `toBank` and `leaveForTomorrow` in pieces. A count of 0 pieces of a denomination that was never counted answers `200`.

A denomination is found under a scope that reaches currency denominations, such as `pos:read`. Under `retail:write` alone it is not found.

| Request | Status | `details` |
|---|---|---|
| A currency the report does not count | `400` | `The report does not count EUR.` |
| A denomination that is not found | `400` | `Invalid denomination — must match exactly one existing currency denomination.` |
| A report that is not pending | `409` | `Only a pending cash register report can be changed.` |

---

## Report, Approve, Revise

Three actions, each set to `true`:

| Action | What it does |
|---|---|
| `report` | "Reports a pending report. A bank bag id is needed when the terminal's profile makes it mandatory and money goes to the bank". `savedAt` and `reportedBy` are set |
| `approve` | "Approves a reported report. The credential's user needs the permission cos.pos.cashRegisterReport.approve". `status` reads `inspected` |
| `revise` | "Makes a pending revision of a reported report, named by the member revision. The credential's user needs the permission cos.pos.cashRegisterReport.revise" |

The answer shows the report after the action. `bankBagId` and `report` go in one request. These two examples were not run:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000001" \
  -H "Content-Type: application/json" \
  -d '{"bankBagId": "BAG-1", "actions": {"report": true}}'
```

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000001" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"approve": true}}'
```

Both answer `200` with the report: the first with `savedAt` and `reportedBy`, the second with `"status": "inspected"`.

**A revision is a copy.** `revise` leaves the original with `status` `revised` and makes a report that is `pending`, with `revisionNumber` 1, `revisionOf` the original, the original's `reportId` followed by `-001` and the original's `name` followed by `-001`. The copy is counted and reported like any pending report.

**`approve` and `revise` need a user with the permission**, beside `retail:write`. The permission comes from a [role assignment](user-roles.md#role-assignments) of the key's user. It is checked before the status of the report, and an API key without a user is always refused.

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

This example was not run:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000001" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"sendDocumentEmail": {
    "templateId": "com.example.cash-report",
    "to": "finance@example.com",
    "body": "The report of today."
  }}}'
```

A `200` means queued, not delivered: the outcome is the delivery's `status` in [the message log](operations.md#the-message-log). A `templateId` that no template has answers `400` `No template has the id 'nope'.`

---

## Pitfalls

- **Naming a till or a store in a cash transfer needs a scope that reads it**, beside `retail:write`. Without it the end is "not found": `400` `Invalid sourcePosTerminal — must match exactly one existing POS terminal.`, which reads as a wrong identifier.
- **A transfer made without `actions.complete` stays `New`**, and no cash register report counts it.
- **A completed transfer cannot be changed, and no transfer can be deleted.** Correct a wrong one by a transfer in the other direction.
- **Counting by denomination needs a scope that reads denominations.** `retail:write` alone does not find them.
- **`approve` and `revise` need a user with the permission.** An API key without a user gets `409`, whatever its scopes.
- **A `POST` to a read-only collection answers `200` `[null]`**: `/v1/cash-register-reports` and `/v1/cash-float-slips` make nothing and refuse nothing.
- **A write under `retail:read` answers `200` and does nothing.** Read the report or the transfer back.

---

## Related

- [POS Audit](pos-audit.md) — the journal of the tills, the audit file of a till, X and Z reports
- [Sales Reports](sales-reports.md) — period reports and sales statistics
- [Pricing Examples → Currency Denominations](../guide/examples/pricing.md#currency-denominations) — the notes and coins a count names
- [Operations → The Message Log](operations.md#the-message-log) — how an e-mailed report went
- [User Roles](user-roles.md) — the permissions of `approve` and `revise`
- [Credentials → Scope names](credentials.md#scope-names)
