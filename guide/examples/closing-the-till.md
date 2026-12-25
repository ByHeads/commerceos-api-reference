# Closing the Till

One day of cash at one till, from the float in the morning to the approved cash register report. The till opens the report and closes it; no request does either. Between and after, an integration moves cash to the safe, counts the drawer, reports the count, and a second person revises it and approves the revision. At the end the day's report is `revised`, its revision is `inspected`, and finance has it by e-mail.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Keys:** `rita-key` for the person who counts and `arne-key` for the person who approves (Basic Auth with an empty username: `-u ":rita-key"`). `banana` is the key that sets things up.

> **See also:** [Cash](../../reference/cash.md) | [POS Examples](pos.md) | [Provisioning Users and Access](../provisioning-users.md) | [Examples Index](../examples.md)

---

## Before You Start

**Who does what.** Three steps are done in the till, by a cashier, and are marked so. The rest are requests.

| Step | Where | Who |
|---|---|---|
| 1. A till with a cash profile, two users, one role | API | `banana` |
| 2. Start of day: the float | **In the till** | The cashier |
| 3. Cash to the safe | API | `rita-key` |
| 4. Sales, then end of day | **In the till** | The cashier |
| 5. Read the pending report | API | `rita-key` |
| 6. Count the drawer | API | `rita-key` |
| 7. Report | API | `rita-key` |
| 8. Revise, count again, report again | API | `arne-key`, then `rita-key` |
| 9. Approve | API | `arne-key` |
| 10. E-mail the report | API | `rita-key` |

**The two keys.** Both hold the same scopes (see [Credentials → Scopes](../../reference/credentials.md#scope-names)):

| Scope | What it is for here |
|---|---|
| `retail:write` | The cash transfer, the report's notes, counts and actions |
| `pos:read` | The till named in the transfer, and the denominations named in the count |
| `supply-chains:read` | The store named in the transfer, and the message log of step 10 |
| `users:read` | The people a report reads in `reportedBy` and `inspectedBy` |

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| The store | `com.example.storeId=STORE-1`, Harbour Street | Its company's `parent` is the root organization, or the transfer of step 3 refuses it: see [Cash Transfers](../../reference/cash.md#cash-transfers) |
| The till | `posTerminalName=Till 1`, prefix `KAS`, with a device | A device that a cashier has associated with a browser. Its last report left 300 (`leaveForTomorrow`), the amount the cashier declares as the float in step 2 |
| A POS profile with cash | `posProfileId=cash` | `countables` holds the currency, here `["SEK"]`. A profile whose `countables` is `[]` opens no report |
| Denominations | `com.example.denomId=SEK-100`, `SEK-20` | See [Currency Denominations](pricing.md#currency-denominations) |
| A template | `templateId=com.example.cash-report` | Its `domainType` is `CashRegisterReport` |

---

## Step 1: The Till, Two Users, One Role

Put the till on the profile that counts cash:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Till%201~just(identifiers,profile)" \
  -H "Content-Type: application/json" \
  -d '{"profile": {"identifiers": {"posProfileId": "cash"}}}'
```

`200`:

```json
{
  "@type": "POS terminal",
  "identifiers": { "@type": "POS terminal identifiers", "key": "d927f0c2…", "posTerminalName": "Till 1" },
  "profile": { "@type": "POS profile", "identifiers": { "@type": "POS profile identifiers", "key": "8437a2ac…", "posProfileId": "cash" }, "name": "Cash" }
}
```

Two people, a user for each, and a key for each user. The key names the store as its `node`: `approve` and `revise` look for the user's permission at the node of the key.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/agents" \
  -H "Content-Type: application/json" \
  -d '[
    {"@type": "person", "identifiers": {"com.example.personId": "P-1"}, "givenName": "Rita", "familyName": "Berg"},
    {"@type": "person", "identifiers": {"com.example.personId": "P-2"}, "givenName": "Arne", "familyName": "Holm"}
  ]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users" \
  -H "Content-Type: application/json" \
  -d '[
    {"identifiers": {"com.example.userId": "U-1"}, "agent": {"identifiers": {"com.example.personId": "P-1"}}},
    {"identifiers": {"com.example.userId": "U-2"}, "agent": {"identifiers": {"com.example.personId": "P-2"}}}
  ]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=U-2/apikeyCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.keyId": "arne"},
    "apiKey": "arne-key",
    "scopes": ["retail:write", "pos:read", "users:read", "supply-chains:read"],
    "node": {"identifiers": {"com.example.storeId": "STORE-1"}}
  }]'
```

The last request answers `200` with the key's record, `"apiKey": "********"` and the store as `node`. Rita's key is made the same way under `com.example.userId=U-1`, with `"apiKey": "rita-key"`.

The role that approves and revises, and Arne's hold on it at the store:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/user-roles" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"userRoleID": "cash-approver"},
    "name": "Cash approver",
    "permissions": [
      {"identifiers": {"permissionName": "cos.pos.cashRegisterReport.approve"}},
      {"identifiers": {"permissionName": "cos.pos.cashRegisterReport.revise"}}
    ]
  }]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=U-2/roleAssignments" \
  -H "Content-Type: application/json" \
  -d '[{
    "role": {"identifiers": {"userRoleID": "cash-approver"}},
    "node": {"identifiers": {"com.example.storeId": "STORE-1"}}
  }]'
```

`200`:

```json
[
  {
    "@type": "user role assignment",
    "identifiers": { "@type": "common identifiers", "key": "6b6c9f03…" },
    "node": { "@type": "store", "identifiers": { "@type": "common identifiers", "key": "cee45876…", "com.example.storeId": "STORE-1" }, "name": "Harbour Street" },
    "role": { "@type": "user role", "identifiers": { "@type": "user role identifiers", "key": "c849b4e2…", "userRoleID": "cash-approver" }, "name": "Cash approver" }
  }
]
```

The assignment names the node. An assignment without a `node` does not give the permission to a key, and neither does a key without a `node`: both end in the `409` of [What Can Go Wrong](#what-can-go-wrong).

---

## Step 2: Start of Day (in the Till)

**Done in the till.** The cashier opens the till. It shows the start-of-day dialog, the cashier enters the float by denomination, here 3 notes of 100, and confirms. That opens the report. What the API reads afterwards:

```bash
curl -X GET -u ":rita-key" "https://example.app.heads.com/api/v1/cash-register-reports~where(status=open)~just(identifiers,name,status,intervalStart)"
```

```json
[
  {
    "@type": "cash register report",
    "identifiers": { "@type": "POS report identifiers", "key": "7ac00dc1…", "reportId": "KASCRR0000000002" },
    "name": "Till 1-KASCRR0000000002",
    "status": "open",
    "intervalStart": "2026-12-22T20:39:24.135Z"
  }
]
```

The report has no `intervalEnd`. Its `counting` holds the float and what the report before it left in the till, and nothing else yet:

```bash
curl -X GET -u ":rita-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(counting)"
```

```json
{
  "@type": "cash register report",
  "counting": [
    { "@type": "cash register report counting", "type": "SEK", "incoming": "300", "declaredInItStart": "300", "incomingTransfer": "0", "outgoingTransfer": "0", "netSales": "0", "expected": "0", "sendToBank": "0", "leaveForTomorrow": "0" }
  ]
}
```

An open report takes no write. If the report reads `locked` and not `open`, the till's report of the day before is not reported yet: report that one first (steps 6 and 7), and this one follows.

---

## Step 3: Cash to the Safe

During the day 200 is taken from the drawer to the store's safe. A cash transfer records it, and `actions.complete` in the same request completes it:

```bash
curl -X POST -u ":rita-key" "https://example.app.heads.com/api/v1/cash-transfers" \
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
    "identifiers": { "@type": "cash transfer identifiers", "key": "e5b3ae39…", "transferId": "000005", "com.example.transferId": "CT-1" },
    "status": "Completed",
    "currencyCode": "SEK",
    "amount": "200",
    "sourcePosTerminal": { "@type": "POS terminal", "identifiers": { "@type": "POS terminal identifiers", "key": "d927f0c2…", "posTerminalName": "Till 1" }, "…": "…" },
    "destinationOwner": { "@type": "store", "identifiers": { "@type": "common identifiers", "key": "cee45876…", "com.example.storeId": "STORE-1" }, "name": "Harbour Street" },
    "timestamp": "2026-12-22T20:39:36.826Z",
    "actions": { "@type": "cash transfer actions" }
  }
]
```

The open report lists the transfer in `outgoingCashTransfers` at once. Its `counting` still reads `"outgoingTransfer": "0"`: the figures are filled in when the day ends.

---

## Step 4: Sales and End of Day (in the Till)

**Done in the till.** The cashier sells: here three cash sales of 20 each, each paid with a note of 20. At closing time the cashier presses the till's end-of-day function and confirms. That closes the report, and it reads `pending`. A report that nobody closes is closed by the server in the first minute of the next day.

---

## Step 5: Read the Pending Report

```bash
curl -X GET -u ":rita-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(identifiers,name,status,intervalStart,intervalEnd,counting,empty)"
```

```json
{
  "@type": "cash register report",
  "identifiers": { "@type": "POS report identifiers", "key": "7ac00dc1…", "reportId": "KASCRR0000000002" },
  "name": "Till 1-KASCRR0000000002",
  "status": "pending",
  "intervalStart": "2026-12-22T20:39:24.135Z",
  "intervalEnd": "2026-12-22T20:40:49.573Z",
  "counting": [
    { "@type": "cash register report counting", "type": "SEK", "incoming": "300", "declaredInItStart": "300", "incomingTransfer": "0", "outgoingTransfer": "200", "netSales": "60", "expected": "160", "sendToBank": "0", "leaveForTomorrow": "0" }
  ],
  "empty": false
}
```

`expected` is what should be in the drawer: `incoming`, the 300 that the report before this one left in the till, less the 200 to the safe, plus the 60 of cash sales. It is counted from `incoming` and not from the float the cashier declared (`declaredInItStart`): here the two are the same. On a till's first report `incoming` is `0`, and so `expected` is 300 lower than here. `GET /v1/cash-register-reports~where(status=pending)` lists every report that waits for its count.

---

## Step 6: Count the Drawer

The drawer holds one note of 100 and three notes of 20: two of the three notes of the float went to the safe, and each sale brought a 20. The 100 stays for tomorrow and the three 20s go to the bank. Counting by denomination sets the pieces, and the server sums the two amounts:

```bash
curl -X PATCH -u ":rita-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(counting)" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"countDenominations": [
    {"denomination": {"identifiers": {"com.example.denomId": "SEK-100"}}, "leaveForTomorrow": 1},
    {"denomination": {"identifiers": {"com.example.denomId": "SEK-20"}}, "toBank": 3}
  ]}}'
```

`200`:

```json
{
  "@type": "cash register report",
  "counting": [
    { "@type": "cash register report counting", "type": "SEK", "incoming": "300", "declaredInItStart": "300", "incomingTransfer": "0", "outgoingTransfer": "200", "netSales": "60", "expected": "160", "sendToBank": "60", "leaveForTomorrow": "100" }
  ],
  "actions": { "@type": "cash register report actions" }
}
```

A client that only knows the two amounts sends them with `actions.count`, as step 8 does. Nothing compares a count with `expected`: the difference is shown, not refused.

---

## Step 7: Report

The note, the bank bag and the action go in one request:

```bash
curl -X PATCH -u ":rita-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(status,savedAt,reportedBy,notes,bankBagId,bankBags,cashSummation)" \
  -H "Content-Type: application/json" \
  -d '{"notes": "Counted twice.", "bankBagId": "BAG-1", "actions": {"report": true}}'
```

`200`:

```json
{
  "@type": "cash register report",
  "status": "reported",
  "savedAt": "2026-12-22T20:41:04.905Z",
  "reportedBy": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "ea599711…", "com.example.personId": "P-1" }, "name": "Rita Berg" },
  "notes": "Counted twice.",
  "bankBagId": "BAG-1",
  "bankBags": [ { "@type": "bank bag", "identifiers": { "@type": "bank bag identifiers", "key": "f381bafd…", "bagId": "BAG-1" } } ],
  "cashSummation": { "@type": "cash currency summation", "SEK": { "@type": "cash summation", "bank": "60", "leave": "100", "declared": "160", "expected": "160", "difference": "0" } },
  "actions": { "@type": "cash register report actions" }
}
```

The report takes no note, no bank bag and no count from here on. A next report of the till that waited as `locked` with its day ended turns `pending`, and its `incoming` reads the 100 left here.

---

## Step 8: Revise, Count Again, Report Again

Arne finds that one of the three notes of 20 never went into the bag: the bag holds 40, and the drawer the 100 and a 20. A reported report is not changed: it is revised, and the revision is counted. `revise` needs the permission, so Rita's key is refused with `409` `The user lacks the permission cos.pos.cashRegisterReport.revise.` Arne's key:

```bash
curl -X PATCH -u ":arne-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002~just(identifiers,status,revision)" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"revise": true}}'
```

`200`:

```json
{
  "@type": "cash register report",
  "identifiers": { "@type": "POS report identifiers", "key": "7ac00dc1…", "reportId": "KASCRR0000000002" },
  "status": "revised",
  "revision": {
    "@type": "cash register report",
    "identifiers": { "@type": "POS report identifiers", "key": "e9840052…", "reportId": "KASCRR0000000002-001" },
    "intervalStart": "2026-12-22T20:39:24.135Z",
    "intervalEnd": "2026-12-22T20:40:49.573Z",
    "posTerminal": { "…": "…" },
    "lastReceipt": { "…": "…" },
    "status": "pending",
    "bankBags": [],
    "notes": "Counted twice.",
    "cashSummation": { "…": "…" },
    "cashSummationEntries": [ "…" ],
    "empty": false
  },
  "actions": { "@type": "cash register report actions" }
}
```

The revision is a report of its own, `KASCRR0000000002-001`. It starts with the amounts and the note of the original, without its bank bag and without its pieces:

```bash
curl -X GET -u ":rita-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002-001~just(identifiers,name,status,revisionNumber,notes,bankBagId,counting,denominationCounts)"
```

```json
{
  "@type": "cash register report",
  "identifiers": { "@type": "POS report identifiers", "key": "e9840052…", "reportId": "KASCRR0000000002-001" },
  "name": "Till 1-KASCRR0000000002-001",
  "status": "pending",
  "revisionNumber": 1,
  "notes": "Counted twice.",
  "bankBagId": null,
  "counting": [
    { "@type": "cash register report counting", "type": "SEK", "incoming": "300", "declaredInItStart": "300", "incomingTransfer": "0", "outgoingTransfer": "200", "netSales": "0", "expected": "160", "sendToBank": "60", "leaveForTomorrow": "100" }
  ],
  "denominationCounts": []
}
```

A revision reads `"netSales": "0"` and keeps the `expected` of the original: on a revision `expected` is not the sum of the figures beside it. The 60 of cash sales are read from the original report.

Rita sets the right amounts, names the bag again and reports, in one request:

```bash
curl -X PATCH -u ":rita-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002-001~just(status,savedAt,notes,bankBagId,counting)" \
  -H "Content-Type: application/json" \
  -d '{
    "notes": "A 20 note was counted to the bank; it stays in the till.",
    "bankBagId": "BAG-1",
    "actions": {
      "count": {"type": "SEK", "sendToBank": "40", "leaveForTomorrow": "120"},
      "report": true
    }
  }'
```

`200`:

```json
{
  "@type": "cash register report",
  "status": "reported",
  "savedAt": "2026-12-22T20:41:05.009Z",
  "notes": "A 20 note was counted to the bank; it stays in the till.",
  "bankBagId": "BAG-1",
  "counting": [
    { "@type": "cash register report counting", "type": "SEK", "incoming": "300", "declaredInItStart": "300", "incomingTransfer": "0", "outgoingTransfer": "200", "netSales": "0", "expected": "160", "sendToBank": "40", "leaveForTomorrow": "120" }
  ],
  "actions": { "@type": "cash register report actions" }
}
```

Read what a revision counted from its `counting`. Its `cashSummation` adds the amounts of the report it revises to its own: here it reads `"bank": "100"` and `"leave": "220"`.

---

## Step 9: Approve

```bash
curl -X PATCH -u ":arne-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002-001~just(status,reportedBy,inspectedBy)" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"approve": true}}'
```

`200`:

```json
{
  "@type": "cash register report",
  "status": "inspected",
  "reportedBy": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "ea599711…", "com.example.personId": "P-1" }, "fullName": "Rita Berg", "givenName": "Rita", "familyName": "Berg" },
  "inspectedBy": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "1abdc34f…", "com.example.personId": "P-2" }, "name": "Arne Holm" },
  "actions": { "@type": "cash register report actions" }
}
```

`inspectedBy` is the person who approved, and it is there only once the report is approved: the same read one request earlier answered `"inspectedBy": null`. An `inspected` report takes no note, no bank bag and no count, and is not revised. `sendDocumentEmail` is still taken: step 10 sends it to this report.

---

## Step 10: E-mail the Report

```bash
curl -X PATCH -u ":rita-key" "https://example.app.heads.com/api/v1/cash-register-reports/reportId=KASCRR0000000002-001~just(status)" \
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

The `200` says that the message is queued. How it went is in the message log:

```bash
curl -X GET -u ":rita-key" "https://example.app.heads.com/api/v1/message-deliveries~orderBy(timestamp:desc)~take(1)~just(timestamp,messageType,status,error,subject,regardingType)"
```

On a tenant with no mail provider switched on, the log says so:

```json
[
  {
    "@type": "message delivery",
    "timestamp": "2026-12-22T20:41:05.082Z",
    "messageType": "EmailMessage",
    "status": "Retrying",
    "error": "No email provider is active. Registered providers: SMTP, Microsoft Graph. Enable and configure at least one provider in Settings → Integrations → Email.",
    "subject": "Kassaregisterrapport",
    "regardingType": "CashRegisterReport"
  }
]
```

The request named no `subject`, so the message has the default: the title of the document type in the caller's locale, here Swedish. Send `subject` in `sendDocumentEmail` to choose it.

The states of a delivery are in [Operations → The Message Log](../../reference/operations.md#the-message-log).

---

## What Can Go Wrong

| Step | Status | `details` | Cause |
|---|---|---|---|
| 2 | — | No report is opened | The till's profile has no `countables` |
| 6, 7 | `409` | `Only a pending cash register report can be changed.` | A note, a bank bag or a count on a report that is `open`, `locked`, `reported`, `inspected` or `revised` |
| 6 | `400` | `The report does not count EUR.` | A `count` for a currency that is not among the profile's `countables` |
| 6 | `400` | `Invalid denomination — must match exactly one existing currency denomination.` | A denomination that is not found, or a key without a scope that reads denominations |
| 7 | `409` | `Only a pending cash register report can be reported.` | `report` on a report in any other state. A `locked` report waits for the report before it |
| 8, 9 | `409` | `The user lacks the permission cos.pos.cashRegisterReport.revise.` (or `….approve.`) | The key has no user, or no `node`, or the user's role assignment is not at the key's node or the root organization above it |
| 8 | `409` | `Only a reported cash register report can be revised.` | `revise` on a report that is `pending`, `inspected` or `revised` |
| 9 | `409` | `Only a reported cash register report can be approved.` | `approve` before `report`, or twice |
| 10 | `400` | `No template has the id 'nope'.` | A `templateId` that no template has |

Two more things to know:

- **A count by denomination on a revision starts from nothing.** The revision has the amounts of the original and none of its pieces. One denomination sent with `toBank` replaces `sendToBank` by that denomination alone. Count every denomination again, or send the amounts with `count`.
- **An action at its own address answers `null`.** `PUT …/actions/report` with the body `true` answers `200` `null` when the report was reported, and the same `409` when it was not.

---

## What This Guide Leaves on the Tenant

Nothing here can be taken back with a `DELETE`.

- The report `KASCRR0000000002`, `revised`, and its revision `KASCRR0000000002-001`, `inspected`. A `DELETE` of a report answers `200` `{"deletedCount": 0, "info": "Nothing happened"}`.
- The completed cash transfer `CT-1`. A transfer is never deleted: `400` `A cash transfer cannot be deleted.` A wrong one is corrected by a transfer in the other direction.
- Two bank bags with the `bagId` `BAG-1`, one on the report and one on its revision.
- The three receipts of step 4.
- One message delivery, and an agent that the server made for `finance@example.com`.
- The two people, their users and keys, the role `cash-approver` and its assignment. Remove the keys and the assignment when the guide is done: see [Removing a Credential](../../reference/credentials.md#removing-a-credential) and [Role Assignments](../../reference/user-roles.md#role-assignments).
- The till on the profile `cash`. Its next start of day opens `KASCRR0000000003` with `"incoming": "100"`: the amount the original report left, not the 120 of its revision. The cashier declares the 120 in the float, and the report reads `"declaredInItStart": "120"`.

---

## Related

- [Cash](../../reference/cash.md) — every member of a transfer, a float slip and a report; the six states of a report and what each takes
- [Cash → Report, Approve, Revise](../../reference/cash.md#report-approve-revise) — the permission of `approve` and `revise`, what a revision copies
- [POS Examples → POS Profiles](pos.md#pos-profiles) — the profile of a till
- [Currency Denominations](pricing.md#currency-denominations) — the notes and coins a count names
- [Provisioning Users and Access](../provisioning-users.md) — people, users, keys, roles
- [The Audit File of a Till](pos-audit-reports.md) — the journal of the same till
- [Operations → The Message Log](../../reference/operations.md#the-message-log) — how an e-mail went
