# Operations: System Tasks and the Message Log

Two collections show the work the server does on its own. `/v1/system-tasks` lists the tasks that wait, run or fail: sending a message, running a sync webhook, releasing a reservation. `/v1/message-deliveries` is the log of every e-mail and text message the system queued, with how the sending went for each recipient. Use them to answer "was the invitation sent?" and "why did the webhook not run?" without access to the server.

---

## Table of Contents

1. [System Tasks](#system-tasks)
2. [The Message Log](#the-message-log)
3. [Pitfalls](#pitfalls)
4. [Related](#related)

---

## System Tasks

- **Scopes:** `admin:read` reads; `admin` reads and writes (`write:api` holds `admin`). Other scopes answer `404`.
- **The three writes need more than the scope**: `retryNow`, `unschedule` and `DELETE` need a caller whose user holds the Heads permission. See [Changing a task](#changing-a-task).
- The collection is among no OpenAPI document's paths: a generated client has no operation for it; the document's models hold the type `system task`.

A task that runs once (`SendEmailTask`, a reservation's release) is deleted when it has run. A task that repeats (`PosCreateZReportTask`, one for each POS terminal; `OAuth2PurgeTask`; `WalletExpirySweepTask`) stays in the collection and reads its next time in `next`. So the collection holds the tasks that wait, run or fail, and a task with `attempts` `0` and a `next` in the future has not failed. `attempts` above `0` means the last attempt failed; the task is tried again at `next`.

| Member | Type | In a plain GET | What it is |
|---|---|---|---|
| `identifiers` | `common identifiers` | ✓ | The identifiers used to identify this system task |
| `kind` | `string?` | ✓ | The name of the task's type, such as `SendEmailTask` or `SyncWebHookTask` |
| `next` | `date-time?` | ✓ | When the task is due. Absent for a task that is off the schedule |
| `attempts` | `number` | ✓ | The number of attempts that have failed after the task was made or last retried by hand |
| `lastError` | `string?` | ✓ | The text of the error of the last failed attempt |
| `locked` | `boolean` | ✓ | Whether an attempt holds the task at the time of the read |
| `description` | `string?` | — | What the task does, in English |
| `details` | object | — | The task's own values by property name: the webhook of a `SyncWebHookTask`, the message delivery of a `SendEmailTask`. A related object reads as its `key` and a caption |
| `actions` | `system task actions` | — | `retryNow`, `unschedule` |

The e-mail tasks that wait, with everything on them. The answer is `200`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/system-tasks~where(kind=SendEmailTask)~withAll"
```

```json
[
  {
    "@type": "system task",
    "identifiers": { "@type": "common identifiers", "key": "0e51db3d…" },
    "kind": "SendEmailTask",
    "next": "2026-12-22T01:26:27.372Z",
    "attempts": 0,
    "locked": false,
    "description": "Send Email",
    "details": { "delivery": { "key": "02bc0382…", "caption": "02bc0382…" } },
    "actions": { "@type": "system task actions" }
  }
]
```

`details.delivery.key` is the key of the delivery in [the message log](#the-message-log): `GET /v1/message-deliveries/key=02bc0382…`.

### Changing a task

| Write | What it does |
|---|---|
| `actions.retryNow` set to `true` | Forgets the failure and makes the task due at once: `attempts` becomes `0`, `lastError` is emptied and `next` is the time of the request. The task then runs within seconds, or when its lock ends |
| `actions.unschedule` set to `true` | Takes the task off the schedule: it reads without `next`. It is not deleted and does not run until `retryNow` |
| `DELETE /v1/system-tasks/{id}` | Removes the task. It answers `{"deletedCount": 1, "info": "Deleted 1 items"}` and a `GET` of the task answers `200` `null` |

All three work on a task that is `locked` too.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/system-tasks/key=TASK-KEY" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"retryNow": true}}'
```

`200`, for a task that had failed twice:

```json
{
  "@type": "system task",
  "identifiers": { "@type": "common identifiers", "key": "01ec80b2…" },
  "kind": "SendEmailTask",
  "next": "2026-12-22T01:28:42.435Z",
  "attempts": 0,
  "locked": false,
  "actions": { "@type": "system task actions" }
}
```

**The caller's user must hold the Heads permission** (`cos.heads`): at the organization the key acts within, or at the root organization for a key without a `node`. The permission comes from a [role assignment](user-roles.md#role-assignments) of the key's user, and for a key without a `node` the assignment's `node` is the root organization. Without it every one of the three writes is refused, whatever scopes the key holds, `write:api` included:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "Only a user with the Heads permission can change a system task."
}
```

The status is `409`. A key that has no user is refused in the same way.

Under `admin:read` the writes are the silent answers of a read scope: a `PATCH` with an action answers `200` with the task unchanged, and a `DELETE` answers `{"deletedCount": 0, "info": "Nothing happened"}`.

---

## The Message Log

- **Scopes:** `supply-chains:read` and `supply-chains:write` (`write:api` holds both). `admin` alone answers `404`.
- The collection is in the OpenAPI document.
- Nothing can be written: a `DELETE` answers `{"deletedCount": 0, "info": "Nothing happened"}`.
- The OpenAPI document lists `post` and `patch` for `/message-deliveries` and `put` and `patch` for `/message-deliveries/{key}={index}`. The collection is read-only under both scopes: these writes store nothing, and a client generated from the document gets write calls that do nothing.

`/v1/message-deliveries` holds one element for each e-mail or text message the system queued: when, from whom, to whom, about what, and how it went. The text of a message is not read.

| Member | Type | In a plain GET | What it is |
|---|---|---|---|
| `identifiers` | `common identifiers` | ✓ | The identifiers used to identify this message delivery |
| `timestamp` | `date-time` | ✓ | When sending started |
| `messageType` | `string?` | ✓ | The kind of message: `EmailMessage`, `SmsMessage` or `InternalMessage` |
| `status` | `Pending`, `Retrying`, `Delivered` or `Failed` | ✓ | `Pending` until the first attempt, `Retrying` after a failed attempt or while a recipient is refused for now, then `Delivered` or `Failed` |
| `error` | `string?` | ✓ | The reason of the latest failure. For a failed delivery whose recipients all read `Delivered`, the reason is only here: the mail server refused an address that is not among the recipients |
| `sender` | `agent?` | ✓ | The agent the message is from, if it has one |
| `subject` | `string?` | ✓ | The subject line of an e-mail |
| `regarding` | `reference identifiers?` | ✓ | The identifiers of the object the message is about, for example the order that was e-mailed. `regardingType` names its type; fetch it from that type's collection |
| `regardingType` | `string?` | ✓ | The type of the object the message is about, such as `TradeOrder`, `Delivery`, `Return`, `Receipt` or `CashRegisterReport` |
| `recipients` | `message recipient delivery[]` | ✓ | The delivery to each recipient |
| `queued` | `boolean` | — | Whether the system still holds the message to attempt it. Request with `~with(queued)` |
| `attachments` | `message attachment[]` | — | The files attached to an e-mail. Request with `~with(attachments)` |

Each of `recipients`:

| Member | Type | What it is |
|---|---|---|
| `recipient` | `agent?` | The agent the message went to. An address that no known agent owns has an agent without a name |
| `address` | `string?` | The e-mail address or phone number the message went to |
| `role` | `to`, `cc` or `bcc` | Whether the recipient is a main recipient or gets a copy. A copy that is refused does not fail the delivery |
| `status` | `Pending`, `Retrying`, `Delivered` or `Failed` | How the delivery to this recipient went |
| `error` | `string?` | The reason the mail server or gateway gave for refusing this recipient |
| `statusChangedAt` | `date-time?` | When `status` last changed |

Each of `attachments`: `name` (the file name), `mediaType` (such as `application/pdf`) and `contentUrl`, a link to the attachment's content that is valid for a day. Anyone who has the link can fetch the file.

The latest delivery, here the invitation e-mail of [local credentials](credentials.md#inviting-a-user-by-e-mail) just after it was queued. The answer is `200`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/message-deliveries~orderBy(timestamp:desc)~take(1)~with(queued)"
```

```json
[
  {
    "@type": "message delivery",
    "identifiers": { "@type": "common identifiers", "key": "02bc0382…" },
    "timestamp": "2026-12-22T01:26:27.372Z",
    "messageType": "EmailMessage",
    "status": "Pending",
    "subject": "…",
    "recipients": [
      {
        "@type": "message recipient delivery",
        "recipient": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "417e3359…", "com.example.personId": "P-1" }, "fullName": "Ada Lovelace", "givenName": "Ada", "familyName": "Lovelace" },
        "address": "ada@example.com",
        "role": "to",
        "status": "Pending",
        "statusChangedAt": "2026-12-22T01:26:27.372Z"
      }
    ],
    "queued": true
  }
]
```

### Reading the outcome

- **`Delivered` and `Failed` are final.** `Pending` and `Retrying` are not: read the delivery again by its key.
- **A delivery that is `Pending` or `Retrying` and not `queued` is not tried again: treat it as failed.** That is what a delivery reads once its [system task](#system-tasks) was deleted.
- After a failed attempt the delivery and the recipient read `Retrying` and carry the reason in `error`. Where the tenant has no active e-mail provider, the reason says so.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/message-deliveries~just(timestamp,status,queued)"
# 200 [{"@type":"message delivery","timestamp":"2026-12-22T01:26:18.727Z","status":"Retrying","queued":false}, …]
```

### Reading by time

`/v1/message-deliveries/after/{time}` and `/v1/message-deliveries/before/{time}` filter on `timestamp`, when sending started. **A delivery has no modification time**, so a poll by `/after/` does not bring back a delivery whose status changed since: keep the keys of the deliveries that were not final and read each again.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/message-deliveries/after/2026-12-22T01:26:20Z~just(timestamp,status)"
```

`~where` filters on the delivery's own members, such as `~where(status=Retrying)`, and not on a recipient's.

---

## Pitfalls

- **`admin` does not read the message log.** It is under the supply chain scopes: a key with `admin` alone gets `404` at `/v1/message-deliveries`, and the `message` of a link in [`bindingGrants`](credentials.md#the-links-and-codes) reads `null`.
- **A `200` from an action that sends an e-mail means queued, not delivered.** The outcome is the delivery's `status`.
- **`Retrying` is not always "will be tried again".** Ask for `queued`: without it, a delivery that will never be sent looks like one that waits.
- **A scope is not enough to change a system task.** `retryNow`, `unschedule` and `DELETE` answer `409` for a key that has no user or whose user lacks the Heads permission.
- **Deleting a task does not fail its delivery.** The delivery stays `Pending` or `Retrying` with `queued: false`.
- **`/v1/system-tasks` is among no OpenAPI document's paths.** A generated client has no operation for it; the document's models hold the type `system task`.

---

## Related

- [Credentials → Inviting a User by E-mail](credentials.md#inviting-a-user-by-e-mail) — the e-mails of an invitation and a reset
- [Email Integrations](email-integrations.md) — the providers that send
- [Sync Webhooks](sync-webhooks.md) — the webhooks a `SyncWebHookTask` runs
- [Sign-in and Audit](sign-in-and-audit.md) — sign-in attempts, lockouts, the audit log
