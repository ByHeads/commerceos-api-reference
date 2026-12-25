# POS Audit: Events, Audit Reports, X and Z Reports

The tills keep a journal of what happens at them. `/v1/pos-audit-events` is that journal, event by event. `/v1/pos-audit-reports` holds the exports of one till's journal over a period, in the format its legal jurisdiction prescribes, with the export file in the format of SKVFS 2021:16 or of SAF-T Cash Register. `/v1/x-reports` and `/v1/z-reports` hold the sums of a till's report day. A report day runs from 01:00 to 01:00 on the server's clock.

---

## Table of Contents

1. [Scopes](#scopes)
2. [POS Audit Events](#pos-audit-events)
3. [POS Audit Reports](#pos-audit-reports)
4. [An X Report on Request](#an-x-report-on-request)
5. [X and Z Reports](#x-and-z-reports)
6. [Pitfalls](#pitfalls)
7. [Related](#related)

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/pos-audit-events` | `retail:read`, `retail:write` | read-only |
| `/v1/pos-audit-reports`, a report's `file` and `events` | `retail:read`, `retail:write` | `retail:write` makes a report through `/v1/pos-audit-reports/create` |
| `/v1/x-reports`, `/v1/z-reports` | `retail:read`, `retail:write` | read-only |
| `actions.makeXReport` of a POS terminal | | `pos:write` |

`read:api` carries `retail:read`. Under `pos:read` alone the four collections answer `404`.

**The text of an audit event can name the customer and the cashier.** `description` is read under any scope that reads the event: `retail:read`, and so `read:api`. Give `retail:read` to a key with that in mind.

**References follow the scopes of what they refer to.** `posTerminal`, `device`, `user` and `seller` of an event or a report are read under a scope that reaches POS terminals, devices, users and agents. Under `retail:read` alone an event answers `identifiers`, `timestamp`, `kind` and `description`, and an audit report answers `identifiers`, `created`, `intervalStart` and `intervalEnd`.

**Naming the POS terminal of a new audit report needs a scope that reads POS terminals**, such as `pos:read`, beside `retail:write`. Under `retail:write` alone `create` answers `400` `Invalid posTerminal — must match exactly one existing POS terminal.`

**Rendering a report needs `pos:read` or `pos:write`** beside `retail:read`: see [Rendering a report](#rendering-a-report).

---

## POS Audit Events

"One thing that happened at a POS terminal: a sale, a print, a cash withdrawal, a log-in. Events are made by the tills and are read-only."

| Member | Type | In a plain GET | What it is |
|---|---|---|---|
| `identifiers` | `POS audit event identifiers` | ✓ | `eventId`: "The terminal's prefix, the kind and the sequence number of the event" (`KAS-ZReport-1`) |
| `timestamp` | `date-time`, read-only | ✓ | "When the event happened" |
| `kind` | `string`, read-only | ✓ | "What happened, such as SalesReceiptCreated, ReceiptPrinted, CashWithdrawal or EmployeeLogIn" |
| `posTerminal` | `POS terminal?` | ✓ | "The POS terminal the event happened at. Read under a scope that reaches POS terminals" |
| `user` | `user?` | ✓ | "The user at the till. Read under a scope that reaches users" |
| `description` | `string`, read-only | ✓ | "The event as the back office words it. The text can name the customer and the cashier, under any scope that reads the event" |
| `seqNo` | `number`, read-only | — | "The sequence number of the event at its POS terminal" |
| `seller` | `agent?` | — | "The seller of the event. Read under a scope that reaches agents" |
| `device` | `device?` | — | "The device the event happened on. Read under a scope that reaches devices" |
| `receipt` | `receipt?` | — | "The receipt that was created, printed or failed to print; null for other events" |

A member that is not set is left out of the plain GET.

`/v1/pos-audit-events/after/{timestamp}` and `/before/{timestamp}` list the events by time, in the mode `create` only: see [Operators → Time-relative queries](operators.md#time-relative-queries-before-and-after). `~where` narrows by `kind` (`~where(kind=XReport)`) or, for a key that also reads POS terminals, by terminal. The events of one till from midnight on:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-events/after/2026-12-22T00:00:00Z~where(posTerminal/identifiers/posTerminalName=Till%201)~just(identifiers,timestamp,kind,description)"
```

`200`:

```json
[
  {
    "@type": "POS audit event",
    "identifiers": { "@type": "POS audit event identifiers", "key": "e7274ef6…", "eventId": "KAS-ZReport-1" },
    "timestamp": "2026-12-22T01:52:28.800Z",
    "kind": "ZReport",
    "description": "ZReport in KAS"
  },
  {
    "@type": "POS audit event",
    "identifiers": { "@type": "POS audit event identifiers", "key": "6613ebc3…", "eventId": "KAS-XReport-2" },
    "timestamp": "2026-12-22T01:54:08.737Z",
    "kind": "XReport",
    "description": "XReport in KAS"
  }
]
```

The text of an event of a sale names the customer and the user: `Cart discarded for customer  with 2 items by user U00001.` for a cart without a customer.

One event is read at its key, `GET /v1/pos-audit-events/{key}`, or by a filter on its `eventId`: `~where(identifiers/eventId=KAS-ZReport-1)`.

A `POST` to `/v1/pos-audit-events` answers `200` `[null]` and makes nothing.

---

## POS Audit Reports

"An export of one POS terminal's audit journal over a period, in the format its legal jurisdiction prescribes. Making one issues the next report number of the terminal."

The type of a report follows the jurisdiction of its till: `Swedish POS audit report` ("An export of a POS terminal's journal in the Swedish format (SKVFS 2021:16)") or `Norwegian POS audit report` ("An export of a POS terminal's journal in the Norwegian SAF-T Cash Register format").

| Member | Type | In a plain GET | What it is |
|---|---|---|---|
| `identifiers` | `POS audit report identifiers` | ✓ | `reportId`: "The unique ID of the report, issued when it was made". The terminal's prefix, `SPR` and ten digits on a Swedish report (`KASSPR0000000001`) |
| `created` | `date-time`, read-only | ✓ | "When the report was made" |
| `intervalStart` | `date-time`, read-only | ✓ | "The start of the period the report covers" |
| `intervalEnd` | `date-time`, read-only | ✓ | "The end of the period the report covers" |
| `posTerminal` | `POS terminal?`, read-only | ✓ | "The POS terminal whose journal the report exports" |
| `seqNo` | `number?`, read-only | — | "The sequence number of the report among the Swedish audit reports of its POS terminal" |
| `supplier` | `agent?`, read-only | — | "The node the report was made for" |
| `device` | `device?`, read-only | — | "The device assigned to the POS terminal when the report was made" |
| `user` | `user?`, read-only | — | "The user who made the report, on a Norwegian report" |
| `events` | `POS audit event[]`, read-only | — | "The audit events of the report, oldest first." Read with `~with(events)` or at `…/events` |
| `file` | method | — | "The export file as stored when the report was made." |

### Making a report

`PATCH` or `POST /v1/pos-audit-reports/create` makes the report and answers it. The body:

| Member | Type | What it is |
|---|---|---|
| `posTerminal` | `POS terminal` | "The POS terminal whose journal is exported (required). Its legal jurisdiction decides the format." |
| `from` | `date-time` | "The start of the period (required)" |
| `to` | `date-time` | "The end of the period (required): later than `from` and before the start of tomorrow". Tomorrow starts in the server's time zone |
| `supplier` | `agent?` | "The node the report is made for. Defaults to the caller's node." |

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-reports/create" \
  -H "Content-Type: application/json" \
  -d '{
    "posTerminal": {"identifiers": {"posTerminalName": "Till 1"}},
    "from": "2026-12-20T00:00:00Z",
    "to": "2026-12-22T01:53:00Z"
  }'
```

`200`:

```json
{
  "@type": "Swedish POS audit report",
  "identifiers": { "@type": "POS audit report identifiers", "key": "032c1435…", "reportId": "KASSPR0000000003" },
  "created": "2026-12-22T01:54:08.656Z",
  "intervalStart": "2026-12-20T00:00:00.000Z",
  "intervalEnd": "2026-12-22T01:53:00.000Z",
  "posTerminal": { "@type": "POS terminal", "identifiers": { "posTerminalName": "Till 1" }, "posPrefix": "KAS" }
}
```

Every report made takes the next number of its terminal: this one is the third, and `~just(identifiers,seqNo)` answers `"seqNo": 3`. `seqNo` and the ten digits of `reportId` are issued by two counters: read each where it is wanted, and do not build one from the other. A Norwegian report has no `seqNo`. A report is not deleted: a `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`. Make a report when the file is wanted, not to try the request.

### The file

`PUT` or `POST …/file` with the body `true` answers the export file. It stores nothing, and `retail:read` is enough:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-reports/reportId=KASSPR0000000003/file" \
  -H "Content-Type: application/json" \
  -d 'true'
```

`200`:

```json
{
  "fileName": "AuditReport_KASSPR0000000003.xml",
  "mediaType": "application/xml",
  "content": "<utrein:ExportAvDataFranJournalminneEnligtSKVFS2021-16 xmlns:utrein=\"http://xmls.skatteverket.se/se/skatteverket/td/instans/utredningsstod/1.0\" …>\n  …\n</utrein:ExportAvDataFranJournalminneEnligtSKVFS2021-16>"
}
```

| Member | What it is |
|---|---|
| `fileName` | "The file name: AuditReport_<reportId>.xml" |
| `mediaType` | "The media type of the content" |
| `content` | "The content of the file": the XML as one string |

A `GET` of `…/file` answers `200` `null`: the file is answered to a `PUT` or a `POST` only. The file is the one stored when the report was made. A report that has no stored file answers `409` `The report has no stored file.`

The company the file names is the customer owner of the node the report was made for. On a tenant whose `/v1/config/root-trade-relationship` names a `customerOwner`, that is the company named, whichever store or company the report was made for; where none is configured it is the node itself. See [`customerOwner`](resource-patterns.md#relationships-created-implicitly-by-a-trade-order).

### The events of a report

`…/events` lists the audit events the report took when it was made, oldest first: the events of the terminal in the report's period that existed at that moment. An event written later is not added, also when its time is inside the period. The file holds the same events.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-reports/reportId=KASSPR0000000003/events~just(identifiers,timestamp,kind,description)"
```

`200`:

```json
[
  {
    "@type": "POS audit event",
    "identifiers": { "@type": "POS audit event identifiers", "key": "e7274ef6…", "eventId": "KAS-ZReport-1" },
    "timestamp": "2026-12-22T01:52:28.800Z",
    "kind": "ZReport",
    "description": "ZReport in KAS"
  }
]
```

`~with(events)` on the report answers the same list inside it. A period without events answers `[]`. A report whose period ends later than the moment it was made is closed at that moment all the same: an X report made a second after the audit report, inside its period, is in the journal and not in the report.

### Rendering a report

[`~renderTemplate(templateId=…)`](operators-catalog.md#rendertemplateparameters) "renders it with a template of its format, such as the control strip". A `templateId` that no template has answers `404` `No template found matching the provided identifiers.`

The operator is under `pos:read` and `pos:write`, as templates are: a key that renders an audit report holds one of them beside `retail:read`. Under `retail:read` alone the request answers `404`.

### Refusals

| Request | Status | `details` |
|---|---|---|
| A POS terminal that is not found | `400` | `Invalid posTerminal — must match exactly one existing POS terminal.` |
| No `from` or no `to` | `400` | `from and to are required.` |
| `to` on or after the start of tomorrow in the server's time zone | `400` | `The end of the period is in the future.` |
| `to` not later than `from` | `400` | `to must be later than from.` |
| A `supplier` whose identifier names nobody | `400` | `Invalid supplier — must match exactly one existing agent.` |
| No `supplier`, and a caller without an organization node | `400` | `A supplier is required: the caller has no organization node.` |
| A terminal whose jurisdiction has no audit report: the VAT area its store sells from has another `taxingCountry` than Sweden or Norway, or the store reaches no VAT area. The area is that of the store's stock root, else of its `main` address, else of its `delivery` address, else the tenant's only VAT area when the tenant has exactly one (see [How an agent gets its area](working-with/vat.md#the-model-in-brief)). The store's owner is not read | `409` | `The POS terminal has no legal jurisdiction that supports audit reports.` |

Under `retail:read`, `create` answers `200` `null` and makes nothing.

---

## An X Report on Request

`actions.makeXReport` of a POS terminal, set to `true`, makes an X report of the terminal from the start of its report day until the moment of the request, as made by the terminal's assigned device and the caller. The report's `intervalStart` is the start of the report day, 01:00 on the server's clock: on a server whose clock is in Stockholm it reads `00:00:00.000Z` in winter and `23:00:00.000Z` in summer. A request sent between midnight and 01:00 answers a report that starts at 01:00 the day before. The report reads at `/v1/x-reports`. It needs `pos:write`. Under `retail:write` alone the terminal is not found: `404`.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Till%201" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"makeXReport": true}}'
```

`200`, the terminal. The report is then the newest of the terminal in `/v1/x-reports`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/x-reports/after/2026-12-22T00:00:00Z~just(identifiers,timestamp,intervalStart,intervalEnd,empty,receiptCount,totalSaleAmount)"
```

`200`:

```json
[
  {
    "@type": "x report",
    "identifiers": { "@type": "POS report identifiers", "key": "6613ebc3…", "reportId": "KASPXR0000000001" },
    "timestamp": "2026-12-22T01:54:08.737Z",
    "intervalStart": "2026-12-22T00:00:00.000Z",
    "intervalEnd": "2026-12-22T01:54:08.737Z",
    "empty": true,
    "receiptCount": "0",
    "totalSaleAmount": "0"
  }
]
```

---

## X and Z Reports

`/v1/x-reports` lists X reports only, and `/v1/z-reports` Z reports. Both are read-only: a `POST` answers `200` `[null]` and makes nothing. Both have `/after/{timestamp}` and `/before/{timestamp}`, in the mode `create` only; see [Z Reports — Time-relative queries](../guide/examples/pos.md#z-reports--time-relative-queries).

**The server makes the Z reports, at night.** A report day runs from 01:00 to 01:00 on the server's clock, whatever the store's `timeZone`. A Z report says its report day in `intervalStart` and `intervalEnd`: on a server whose clock is in Stockholm both read `00:00:00.000Z` in winter and `23:00:00.000Z` in summer. The end is the same clock time on the next calendar day, so the day that holds a clock change is 23 or 25 hours long. Between 01:00 and 04:00 on the server's clock the server makes each terminal's Z report for the day that just ended, in a run every quarter of an hour. A terminal that lacks earlier days gets them first, oldest first, three in a run, and the rest the next night. No request asks for a Z report, and the Z report of today does not exist until the next night: read an X report for the day so far. A terminal created between 01:00 and 04:00 on the server's clock gets its first Z report within seconds: an empty report for the report day before (`"serialNumber": 1`, `"empty": true`, `"receiptCount": "0"`). A terminal created at any other hour gets its first Z report in the night that follows, for the report day it was created in, with what it sold that day. From 00:30 on the server's clock, the open and the parked carts of the terminal are discarded, so that they fall in the day that ends; a cart that has taken a payment is kept.

A report's `reportId` is the terminal's prefix, `PXR` or `PZR`, and ten digits. A Z report also answers `serialNumber`: "The sequence number of the z report among the z reports of its POS terminal".

The plain GET answers `identifiers`, `timestamp`, `empty`, `intervalStart`, `intervalEnd`, `posTerminal`, `node`, the VAT, payment, external settlement and wallet issuance summations (see [VAT in Receipts and Z Reports](working-with/vat.md#vat-in-receipts-and-z-reports)), and the figures the till stored. A report of a terminal that has cash register reports also holds `cashRegisterReport`, "The cash register report of the day this z report represents", with that report's plain body; a Z report also `serialNumber`. Each figure is a decimal string. An empty report reads `"0"` for each figure of sales, returns, receipts and rows. `currentChangeFloat` is not one of them: it moves with the completed cash transfers of the terminal, so a report with `"empty": true` reads the transfers in `currentChangeFloat`: `"-910"` after transfers of 910 out of the terminal's cash box, beside `"openingChangeFloat": "0"`.

| Figure | What it is |
|---|---|
| `totalSaleAmount`, `totalDeliveredAmount`, `totalReturnAmount`, `totalNetSaleAmount` | "The total sale amount for the interval", the delivered amount, the return amount, the net sale amount. `totalSaleAmount` sums what was paid on the receipts that have sales, and `totalReturnAmount` what was paid on the receipts that have returns, both less what the receipt issued onto wallets (a gift card sold, for one). `totalNetSaleAmount` sums the receipts' `totalAmount`. So `totalSaleAmount` is after cash rounding and `totalNetSaleAmount` before it: on a day with rounded cash receipts, `totalSaleAmount` plus `totalReturnAmount` differs from `totalNetSaleAmount` by the receipts' `roundingAmount`. An exchange at the till makes two receipts, one for the return and one for the sale: a return of 20 against a sale of 149.25 read `-20`, `149.25` and a net amount of `129.25`. A gift card sold beside goods adds nothing to the three figures: a receipt of 20 in goods and a card of 100, paid with 120, added 20 to `totalSaleAmount` and to `totalNetSaleAmount`, and the 100 reads in the wallet issuance summation. A receipt that sells a gift card and nothing else is in none of the figures, nor in `receiptCount`. The figures count the receipts the till made: a receipt written with `POST /v1/receipts` on the till is in none of them, nor in the counts |
| `grandTotalSaleAmount`, `grandTotalReturnAmount`, `grandTotalNetSaleAmount` | The grand totals of sales, returns and net sales |
| `receiptCount` | "The number of receipts for the interval" |
| `totalParkedAmount`, `totalParkedCount` | The amount and the number of parked receipts |
| `automaticRegisterOpenedCount`, `manualRegisterOpenedCount` | "The number of times the register was automatically opened", and manually |
| `manualDiscountCount`, `manualDiscountAmount` | The number and the amount of manual discounts |
| `totalSaleCount` | "The number of sale receipts in the period, as stored when the report was made." It reads the same number as `receiptCount`: a return receipt is counted too |
| `totalReturnCount`, `totalDeliveredCount` | "The number of returns in the period", "The number of delivered sales in the period" |
| `receiptCopyCount`, `receiptCopyAmount` | The number and the total amount of the receipt copies printed |
| `receiptDiscountAmount` | "The total receipt discount amount in the period" |
| `soldProductsCount`, `soldProductsAmount`, `soldServicesCount`, `soldServicesAmount` | The number and the total amount of the products sold, and of the services sold |
| `manualPriceCutCount`, `manualPriceCutAmount` | The number and the total amount of the manual price cuts |
| `deletedRowCount`, `deletedRowAmount` | The number and the total amount of the rows removed from carts |
| `quantityReductionCount`, `quantityReductionAmount` | The number and the total amount of the quantity reductions on cart rows |
| `unfinishedSaleCount`, `unfinishedSaleAmount` | "Parked sales that were not resumed, plus discarded carts.", and their total amount |
| `discardedCartCount` | "The number of carts cleared without a sale in the period" |
| `openingChangeFloat`, `currentChangeFloat` | "The change float when the period opened", "The change float when the report was made". "In the POS profile's default currency." |
| `mainGroupSummationEntries` | "The sales and returns of the period per product main group" |
| `otherPaymentSummationEntries` | "The money taken in or paid out in the period that is no sale, such as a prepayment, per kind and payment method" |
| `cashRegisterReport` | A cash register report of the terminal for the report's day ([Cash](cash.md#cash-register-reports)). Left out when the terminal has none |

A CSV export of the reports (`Accept: text/csv`) has a column for each figure.

---

## Pitfalls

- **Every `read:api` key reads the audit event texts**, which can name customers and cashiers.
- **Making an audit report takes a report number of the till.** There is no dry run and no delete.
- **The file is answered to a `PUT` or a `POST` of `true`**, not to a `GET`, which answers `null`.
- **`create` under `retail:read` answers `200` `null`.** The status does not tell that no report was made: look for the `reportId` in the answer.
- **`makeXReport` is under `pos:write`, the report under `retail:read`.** A key that makes the report and reads it holds both.
- **An audit report holds the events that existed when it was made.** An event written later is not added, also when its time is inside the report's period. Make the report after the period has ended.
- **The Z report of today does not exist yet.** The server makes it in the night that follows, between 01:00 and 04:00 on the server's clock. For the day so far, make an X report.
- **A `POST` to `/v1/pos-audit-events`, `/v1/x-reports` or `/v1/z-reports` answers `200` `[null]`** and makes nothing.

---

## Related

- [Cash](cash.md) — cash transfers, cash float slips, cash register reports
- [Sales Reports](sales-reports.md) — period reports and sales statistics
- [The Audit File of a Till](../guide/examples/pos-audit-reports.md) — a guide: the journal of one till, an X report on request, an audit report and its file
- [Receipts Data Guide](receipts.md) — the receipts the events and the reports refer to
- [POS Examples → POS Terminals](../guide/examples/pos.md#pos-terminals) — the terminal, its `posPrefix` and `makeXReport`
- [Working with VAT → VAT in Receipts and Z Reports](working-with/vat.md#vat-in-receipts-and-z-reports)
- [Credentials → Scope names](credentials.md#scope-names)
