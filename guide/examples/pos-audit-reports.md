# The Audit File of a Till

One till, from its journal to the export file in the format of SKVFS 2021:16. At the end you have read what the till wrote in its journal, made an X report of the day so far, made a POS audit report for a period and saved its export file, and you know which events the file holds.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [POS Audit](../../reference/pos-audit.md) | [Point of Sale](pos.md#pos-terminals) | [Receipts Data Guide](../../reference/receipts.md) | [Examples Index](../examples.md)

---

## Before You Start

**The key.** These scopes (see [Credentials → Scope names](../../reference/credentials.md#scope-names)):

| Scope | What it is for here |
|---|---|
| `retail:write` | Makes the audit report (step 4). It also reads the audit events, the audit reports, their file and the X reports; a key that only reads them takes `retail:read` |
| `pos:write` | Makes the X report (step 3). It also reads the POS terminal, which steps 1, 2 and 4 name; a key that makes no X report takes `pos:read` for that |

**The key has an organization node.** An audit report is made for a node, and without a `supplier` in the request that is the node of the key: the company in this guide. A key without a node is refused in step 4.

**The text of an audit event can name the customer and the cashier.** Every key with `retail:read`, and so every key with `read:api`, reads it. Give the scope with that in mind.

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| The company | Greenfield Hardware AB | Its `parent` is the root organization: see [Organization Examples](organization.md) |
| The store | Market Square | Its `owner` is the company. An X report is made for a till whose store is under a company of the organization |
| The till | `posTerminalName=Market Square 1`, register id `MSA` | A store that sells from a VAT area whose `taxingCountry` is Sweden or Norway: the area of the store's stock root, else of its `main` address, else of its `delivery` address. The store's owner is not read. See [The register id, `posPrefix`](pos.md#the-register-id-posprefix) |

The journal is written by the tills: sales, receipt prints, cash withdrawals, log-ins. Nothing in this guide writes a sale. The till of the example has rung up nothing today; a cashier made one X report on it in the morning.

---

## Step 1: The Till and Its Register Id

The audit report, its file and every event carry the register id of the till, `posPrefix`. Read it first:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Market%20Square%201"
```

Response `200`:

```json
{
  "@type": "POS terminal",
  "identifiers": { "@type": "POS terminal identifiers", "key": "125ae0a2…", "posTerminalName": "Market Square 1" },
  "status": "Active",
  "posPrefix": "MSA"
}
```

`MSA` begins the id of every event (`MSA-XReport-1`), of every X report (`MSAPXR0000000001`) and of every audit report (`MSASPR0000000001`) of this till.

---

## Step 2: Read the Journal

`/v1/pos-audit-events` is the journal, event by event. `/after/{timestamp}` lists the events from a moment on and `~where` narrows them to one till. The events of the till in December:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-events/after/2026-12-01T00:00:00Z~where(posTerminal/identifiers/posTerminalName=Market%20Square%201)~just(identifiers,timestamp,kind,description)"
```

Response `200`:

```json
[
  {
    "@type": "POS audit event",
    "identifiers": { "@type": "POS audit event identifiers", "key": "a0c47f3c…", "eventId": "MSA-XReport-1" },
    "timestamp": "2026-12-22T03:19:15.081Z",
    "kind": "XReport",
    "description": "XReport in MSA"
  }
]
```

Look at `kind` and `description`. `kind` says what happened, and `description` is the event in words. For an event of a sale the text names the customer and the user. The members of an event are in [POS Audit → POS Audit Events](../../reference/pos-audit.md#pos-audit-events).

The filter on the till needs a key that reads POS terminals. `~where(kind=XReport)` narrows by kind under `retail:read` alone.

---

## Step 3: An X Report on Request

An X report sums the till's report day up to the moment of the request and closes nothing. A report day runs from 01:00 to 01:00 on the server's clock: on a server whose clock is in Stockholm it starts and ends at `00:00:00.000Z` in winter and at `23:00:00.000Z` in summer. Make one when the auditor asks what the till has taken so far today. `actions.makeXReport` on the POS terminal, set to `true`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Market%20Square%201" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"makeXReport": true}}'
```

Response `200`, the terminal:

```json
{
  "@type": "POS terminal",
  "identifiers": { "@type": "POS terminal identifiers", "key": "125ae0a2…", "posTerminalName": "Market Square 1" },
  "status": "Active",
  "posPrefix": "MSA",
  "actions": { "@type": "POS terminal actions" }
}
```

The answer does not hold the report. Read it at `/v1/x-reports`, here every X report of the till made today:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/x-reports/after/2026-12-22T00:00:00Z~where(posTerminal/identifiers/posTerminalName=Market%20Square%201)~just(identifiers,timestamp,intervalStart,intervalEnd,empty,receiptCount,totalSaleAmount)"
```

Response `200`:

```json
[
  {
    "@type": "x report",
    "identifiers": { "@type": "POS report identifiers", "key": "a0c47f3c…", "reportId": "MSAPXR0000000001" },
    "timestamp": "2026-12-22T03:19:15.081Z",
    "intervalStart": "2026-12-22T00:00:00.000Z",
    "intervalEnd": "2026-12-22T03:19:15.081Z",
    "empty": true,
    "receiptCount": "0",
    "totalSaleAmount": "0"
  },
  {
    "@type": "x report",
    "identifiers": { "@type": "POS report identifiers", "key": "3e4dce4e…", "reportId": "MSAPXR0000000002" },
    "timestamp": "2026-12-22T03:19:29.785Z",
    "intervalStart": "2026-12-22T00:00:00.000Z",
    "intervalEnd": "2026-12-22T03:19:29.785Z",
    "empty": true,
    "receiptCount": "0",
    "totalSaleAmount": "0"
  }
]
```

The second report is yours: `intervalStart` is the start of the report day, 01:00 on the server's clock (`00:00:00.000Z` in winter and `23:00:00.000Z` in summer on a server whose clock is in Stockholm), and `intervalEnd` the moment of the request. One report is read at `GET /v1/x-reports/reportId=MSAPXR0000000002`, with every figure the till stored: see [POS Audit → X and Z Reports](../../reference/pos-audit.md#x-and-z-reports).

Making the report wrote an event in the journal, `MSA-XReport-2`. Its `key` is the key of the X report.

---

## Step 4: Make the Audit Report

`PATCH` or `POST /v1/pos-audit-reports/create` makes the export of one till's journal over a period and answers the report. `to` is later than `from` and before the start of tomorrow in the server's time zone; send the moment of the request for a file that reaches up to the present.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-reports/create" \
  -H "Content-Type: application/json" \
  -d '{
    "posTerminal": {"identifiers": {"posTerminalName": "Market Square 1"}},
    "from": "2026-12-01T00:00:00Z",
    "to": "2026-12-22T03:19:31Z"
  }'
```

Response `200`:

```json
{
  "@type": "Swedish POS audit report",
  "identifiers": { "@type": "POS audit report identifiers", "key": "06aaf331…", "reportId": "MSASPR0000000001" },
  "created": "2026-12-22T03:19:31.861Z",
  "intervalStart": "2026-12-01T00:00:00.000Z",
  "intervalEnd": "2026-12-22T03:19:31.000Z",
  "posTerminal": {
    "@type": "POS terminal",
    "identifiers": { "@type": "POS terminal identifiers", "key": "125ae0a2…", "posTerminalName": "Market Square 1" },
    "status": "Active",
    "posPrefix": "MSA"
  }
}
```

Keep `reportId`: the next steps address the report by it. The `@type` follows the jurisdiction of the till, here the Swedish format.

**Every request that succeeds makes a report and takes the next report number of the till.** There is no dry run, and a report is not deleted: a `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`. Make a report when the file is wanted.

The request is refused with `400` and these `details`:

| `details` | Cause |
|---|---|
| `Invalid posTerminal — must match exactly one existing POS terminal.` | No till has that name. Also the answer to a key with `retail:write` that reads no POS terminals |
| `from and to are required.` | One of the two is missing |
| `to must be later than from.` | |
| `The end of the period is in the future.` | `to` is on or after the start of tomorrow in the server's time zone |
| `A supplier is required: the caller has no organization node.` | The key has no node and the body no `supplier` |

A key with `retail:read` and not `retail:write` gets `200` and the body `null`, and no report is made. Look for `reportId` in the answer, not at the status.

---

## Step 5: Fetch the File

The file is a member of the report. `PUT` or `POST …/file` with the body `true` answers it:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-reports/reportId=MSASPR0000000001/file" \
  -H "Content-Type: application/json" \
  -d 'true'
```

Response `200`, with the XML cut short here:

```json
{
  "fileName": "AuditReport_MSASPR0000000001.xml",
  "mediaType": "application/xml",
  "content": "<utrein:ExportAvDataFranJournalminneEnligtSKVFS2021-16 xmlns:utrein=\"http://xmls.skatteverket.se/se/skatteverket/td/instans/utredningsstod/1.0\" …>\n  …\n</utrein:ExportAvDataFranJournalminneEnligtSKVFS2021-16>"
}
```

`content` is the whole file as one string. Write it to a file under the name in `fileName`:

```bash
curl -s -X PUT -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-reports/reportId=MSASPR0000000001/file" \
  -H "Content-Type: application/json" \
  -d 'true' | jq -r '.content' > AuditReport_MSASPR0000000001.xml
```

The file of this report begins with who exported, from which register and for which period, names the company, and then lists the events:

```xml
<utrein:ExportAvDataFranJournalminneEnligtSKVFS2021-16 xmlns:utrein="…" xmlns:utreko="…">
  <utreko:InloggadAnvandareVidExportAvDataFranJournalminnet>U00002</utreko:InloggadAnvandareVidExportAvDataFranJournalminnet>
  <utreko:BeteckningPaDetKassaregisterSomExportAvDataFranJournalminnetSkerIfran>MSA</utreko:BeteckningPaDetKassaregisterSomExportAvDataFranJournalminnetSkerIfran>
  <utreko:TidpunktForNarExportAvDataFranJournalminnetSker>2026-12-22T04:19:31</utreko:TidpunktForNarExportAvDataFranJournalminnetSker>
  <utreko:ValdPeriodForExportAvDataFranJournalminne>
    <utreko:ValdStarttidpunktForExportAvDataFranJournalminnet>2026-12-01T01:00:00</utreko:ValdStarttidpunktForExportAvDataFranJournalminnet>
    <utreko:ValdSluttidpunktForExportAvDataFranJournalminnet>2026-12-22T04:19:31</utreko:ValdSluttidpunktForExportAvDataFranJournalminnet>
  </utreko:ValdPeriodForExportAvDataFranJournalminne>
  …
  <utreko:InformationOmForetaget>
    <utreko:OrganisationsnummerEllerPersonnummer/>
    <utreko:ForetagetsNamn>Greenfield Hardware AB</utreko:ForetagetsNamn>
    …
  </utreko:InformationOmForetaget>
  …
  <utreko:RegistreringLISTA>
    <utreko:Handelse>
      <utreko:InloggadAnvandare>U00001</utreko:InloggadAnvandare>
      <utreko:Kassabeteckning>MSA</utreko:Kassabeteckning>
      <utreko:Registreringstidpunkt>2026-12-22T04:19:15</utreko:Registreringstidpunkt>
      <utreko:XDagrapport>
        …
      </utreko:XDagrapport>
    </utreko:Handelse>
    <utreko:Handelse>
      <utreko:InloggadAnvandare>U00002</utreko:InloggadAnvandare>
      <utreko:Kassabeteckning>MSA</utreko:Kassabeteckning>
      <utreko:Registreringstidpunkt>2026-12-22T04:19:29</utreko:Registreringstidpunkt>
      <utreko:XDagrapport>
        …
      </utreko:XDagrapport>
    </utreko:Handelse>
  </utreko:RegistreringLISTA>
</utrein:ExportAvDataFranJournalminneEnligtSKVFS2021-16>
```

Three things to look at:

- **The company named is the customer owner of the node the report was made for**: here the node of the key, Greenfield Hardware AB, on a tenant that configures no owner. On a tenant whose `/v1/config/root-trade-relationship` names a `customerOwner`, the file names that company, whichever store or company the report was made for. See [`customerOwner`](../../reference/resource-patterns.md#relationships-created-implicitly-by-a-trade-order).
- **The users are the user of the key that exported** (`U00002`) and, on each event, the user at the till. The X report of step 3 is an event of `U00002`: it was made with this key.
- **The times in the file are local times of the till**, without an offset: `04:19:31` is `03:19:31Z` of the request.

The request stores nothing and reads under `retail:read` too. Send it again whenever the file is wanted: the report keeps its number. A `GET` of `…/file` answers `200` `null`.

---

## Step 6: The Events the File Holds

`…/events` lists the audit events the report took when it was made, oldest first: those of the period that the journal held at that moment. An event written afterwards is not added. Use it to show what is in a file without reading the XML:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-reports/reportId=MSASPR0000000001/events~just(identifiers,timestamp,kind,description)"
```

Response `200`:

```json
[
  {
    "@type": "POS audit event",
    "identifiers": { "@type": "POS audit event identifiers", "key": "a0c47f3c…", "eventId": "MSA-XReport-1" },
    "timestamp": "2026-12-22T03:19:15.081Z",
    "kind": "XReport",
    "description": "XReport in MSA"
  },
  {
    "@type": "POS audit event",
    "identifiers": { "@type": "POS audit event identifiers", "key": "3e4dce4e…", "eventId": "MSA-XReport-2" },
    "timestamp": "2026-12-22T03:19:29.785Z",
    "kind": "XReport",
    "description": "XReport in MSA"
  }
]
```

The two events of the file: the cashier's X report of step 2 and yours of step 3.

One event is read at its key, or by a filter on its `eventId`. `eventId=…` in the path answers `404`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-events~where(identifiers/eventId=MSA-XReport-2)~just(identifiers,timestamp,kind,description,seqNo)"
```

Response `200`:

```json
[
  {
    "@type": "POS audit event",
    "identifiers": { "@type": "POS audit event identifiers", "key": "3e4dce4e…", "eventId": "MSA-XReport-2" },
    "timestamp": "2026-12-22T03:19:29.785Z",
    "kind": "XReport",
    "description": "XReport in MSA",
    "seqNo": 2
  }
]
```

---

## Step 7: The Reports Made So Far

The reports of a till stay. List them with their numbers before you make another one for a period you already have:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-audit-reports~where(posTerminal/identifiers/posTerminalName=Market%20Square%201)~just(identifiers,seqNo,created,intervalStart,intervalEnd)"
```

Response `200`:

```json
[
  {
    "@type": "Swedish POS audit report",
    "identifiers": { "@type": "POS audit report identifiers", "key": "06aaf331…", "reportId": "MSASPR0000000001" },
    "seqNo": 1,
    "created": "2026-12-22T03:19:31.861Z",
    "intervalStart": "2026-12-01T00:00:00.000Z",
    "intervalEnd": "2026-12-22T03:19:31.000Z"
  }
]
```

`seqNo` is the number of the report among the Swedish audit reports of the till. The ten digits of `reportId` come from a counter of their own: read both, and do not build one from the other. The file of an earlier report is fetched as in step 5.

---

## What This Leaves on the Tenant

Steps 1, 2, 5, 6 and 7 store nothing. Steps 3 and 4 do:

| What | How to remove it |
|---|---|
| The X report `MSAPXR0000000002` of step 3 | Cannot be removed through the API: `/v1/x-reports` is read-only |
| The audit event `MSA-XReport-2` that the X report wrote in the journal | Cannot be removed through the API: `/v1/pos-audit-events` is read-only |
| The audit report `MSASPR0000000001` of step 4, and the report number it took | Cannot be removed through the API. `DELETE /v1/pos-audit-reports/reportId=MSASPR0000000001` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the report stays |

---

## What Can Go Wrong

| Step | Status | `details` or body | Cause |
|---|---|---|---|
| 2 | `404` | | The key has neither `retail:read` nor `retail:write`: under `pos:read` alone the audit events, the audit reports and the X reports are not found |
| 3 | `404` | | `makeXReport` with a key that reads no POS terminals, such as `retail:write` alone |
| 3 | `200` | the terminal | `makeXReport` under `pos:read` and not `pos:write`: no report is made and no event is written. Read `/v1/x-reports` to see |
| 4 | `400` | `Invalid posTerminal — must match exactly one existing POS terminal.` | A name no till has, or a key with `retail:write` that reads no POS terminals |
| 4 | `400` | `from and to are required.` | `from` or `to` is missing |
| 4 | `400` | `to must be later than from.` | |
| 4 | `400` | `The end of the period is in the future.` | `to` is on or after the start of tomorrow in the server's time zone |
| 4 | `400` | `A supplier is required: the caller has no organization node.` | The key has no node and the body no `supplier` |
| 4 | `400` | `Invalid supplier — must match exactly one existing agent.` | A `supplier` that names nobody, or that the key does not read |
| 4 | `409` | `The POS terminal has no legal jurisdiction that supports audit reports.` | A till of a store that sells from a VAT area whose `taxingCountry` is not Sweden or Norway, or that reaches no VAT area: see [POS Audit → Refusals](../../reference/pos-audit.md#refusals). The store's owner is not read |
| 4 | `200` | `null` | `create` under `retail:read`: no report is made |
| 5 | `200` | `null` | A `GET` of `…/file`. The file is answered to a `PUT` or a `POST` of `true` |
| 5 | `404` | | `…/actions/file`: the file is a member of the report, at `…/file` |
| 5 | `409` | `The report has no stored file.` | A report that was stored without its file |
| 6 | `404` | | An event addressed as `/v1/pos-audit-events/eventId=…`. Use the key or `~where(identifiers/eventId=…)` |
| 4, 7 | `200` | `{"deletedCount": 0, "info": "Nothing happened"}` | A `DELETE` of an audit report: the report stays |

A `POST` to `/v1/pos-audit-events` or `/v1/x-reports` answers `200` `[null]` and makes nothing: the events and the X reports are read-only.

---

## Related

- [POS Audit](../../reference/pos-audit.md) — the members of an event, an audit report and an X or Z report, every refusal, `~renderTemplate` on a report
- [POS Audit → Scopes](../../reference/pos-audit.md#scopes) — what each scope reads of an event and a report
- [Point of Sale → POS Terminals](pos.md#pos-terminals) — the terminal, its `posPrefix` and `makeXReport`
- [Operators → Time-relative queries](../../reference/operators.md#time-relative-queries-before-and-after) — `/after/{timestamp}` and `/before/{timestamp}`
- [Cash](../../reference/cash.md) — cash transfers, cash float slips and cash register reports
- [Sales Figures for a Dashboard](sales-statistics.md) — what the tills sold, by store, till, product and day
- [Working with VAT → VAT in Receipts and Z Reports](../../reference/working-with/vat.md#vat-in-receipts-and-z-reports)
- [Credentials → Scope names](../../reference/credentials.md#scope-names)
