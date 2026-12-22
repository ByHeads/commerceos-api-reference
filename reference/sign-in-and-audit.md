# Sign-in and Audit

Three read-only collections say what happened around the accounts of a tenant: who tried to sign in and from where (`/v1/authn-attempts`), which logins the system blocked after repeated failures (`/v1/authn-lockouts`), and what signed-in users and background jobs changed (`/v1/audit-log-entries`). An integration reads them to investigate a sign-in problem or to export the history to a monitoring system. The one write is `lift`, which ends a lockout.

---

## Table of Contents

1. [Scopes](#scopes)
2. [Sign-in Attempts](#sign-in-attempts)
3. [Sign-in Lockouts](#sign-in-lockouts)
4. [The Lockout Policy](#the-lockout-policy)
5. [The Audit Log](#the-audit-log)
6. [Pitfalls](#pitfalls)
7. [Related](#related)

---

## Scopes

| Collection | Reads | Writes |
|---|---|---|
| `/v1/authn-attempts` | `admin:read`, `admin` | nothing can be written |
| `/v1/authn-lockouts` | `admin:read`, `admin` | `admin`: `actions.lift` |
| `/v1/audit-log-entries` | `admin:read`, `admin` | nothing can be written |
| `/v1/config/authn-lockout` | `config` | `config` |

`write:api` holds `admin` and so reaches all of them. Under any other scope the three collections answer `404`: `users:read` does not reach them, and neither does `config`.

**The three collections are in no OpenAPI document.** A generated client does not have them; this page is their contract.

The attempts and the audit log each have a finder, called as [every finder](resource-patterns.md#finders) is: `PUT /v1/<collection>/@find` answers an object with `results`, `PUT /v1/<collection>/@find/results` the list alone. The lockouts have none: `PUT /v1/authn-lockouts/@find` answers `404`, and the collection is filtered with `~where`.

---

## Sign-in Attempts

`/v1/authn-attempts` holds one element for each sign-in at a CommerceOS sign-in page, successful or failed. A request made with an API key is not a sign-in and leaves no attempt.

| Member | Type | What it is |
|---|---|---|
| `identifiers` | `common identifiers` | The identifiers used to identify this sign-in attempt |
| `timestamp` | `date-time` | When the attempt was made |
| `successful` | `boolean` | Whether the attempt signed the client in |
| `principal` | `string?` | The sign-in name the client claimed, trimmed and in lower case. For an Entra ID or OIDC sign-in it is the provider's subject identifier |
| `source` | `string?` | The network address of the client |
| `provider` | `auth provider?` | The authentication provider the attempt went through |
| `user` | `user?` | The user account the sign-in name matched |
| `holder` | `agent?` | The agent that holds the matched user account |

- An attempt for a name that no account has carries no `user` and no `holder`: a plain read leaves the two members out, and `~just(user,holder)` reads them as `null`.
- `provider` and `holder` are references to objects of other areas. A key that holds `admin:read` alone reads an attempt without `provider`, and a key that holds `admin` alone reads it without `holder` and its `user` without `agent`.
- `~where` and `~orderBy` go by each member: `GET /v1/authn-attempts~where(successful=false)~orderBy(timestamp:desc)~take(50)`.
- Nothing can be written. A `POST` answers `200` `[null]` and makes nothing, and a `DELETE` answers `{"deletedCount": 0, "info": "Nothing happened"}`.

### Finding attempts

`PUT /v1/authn-attempts/@find` answers the attempts that match every filter given.

| Member | Type | What it is |
|---|---|---|
| `participant` | key | The key of a user, or of the agent that holds one |
| `principal` | text | The sign-in name of the attempts to find, compared trimmed and in lower case |
| `source` | text | The network address of the attempts to find |
| `successful` | boolean | `true` finds successful attempts only, `false` failed ones only |
| `timestampFrom` | date-time | Finds the attempts made at or after this time |
| `timestampTo` | date-time | Finds the attempts made before this time |

The failed attempts under one sign-in name, newest first. The name is compared trimmed and in lower case, so the body below finds what was typed as `jane.smith@example.com`. The finder answers in no particular order: sort with `~orderBy(timestamp)`. The answer is `200`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/authn-attempts/@find/results~orderBy(timestamp:desc)~just(timestamp,successful,source)" \
  -H "Content-Type: application/json" \
  -d '{"principal": " Jane.Smith@example.com ", "successful": false}'
```

```json
[
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:26:11.800Z", "successful": false, "source": "203.0.113.24" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:49.751Z", "successful": false, "source": "203.0.113.24" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:38.719Z", "successful": false, "source": "203.0.113.24" }
]
```

A whole attempt, read with a key that holds `admin:read` alone:

```json
{
  "@type": "authentication attempt",
  "identifiers": { "@type": "common identifiers", "key": "b9558e29…" },
  "timestamp": "2026-12-22T03:26:11.800Z",
  "successful": false,
  "principal": "jane.smith@example.com",
  "source": "203.0.113.24",
  "user": { "@type": "user", "identifiers": { "@type": "user identifiers", "key": "49c533af…", "userId": "U00039" }, "agent": { "…": "…" }, "localCredentials": [ … ] },
  "holder": { "@type": "person", "identifiers": { "key": "14fc8cdb…" }, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith" }
}
```

Where nothing matches, `@find/results` answers `200` `[]` and `@find` answers `{"@type": "authentication attempt finder results", "results": []}`.

| Body | Answer |
|---|---|
| `{}` | Every attempt |
| A body whose filters are all `null`: `{"principal": null, "successful": null}` | Nothing |
| A lone `{"timestampFrom": null}` | Every attempt |
| `timestampTo` earlier than `timestampFrom` | `400` `bad request`, `details` `The period ends before it starts.` |

To read everything one person did, send the key of the user or of the person as `participant`: it finds the attempts whose `user` or `holder` it is. `participant` takes a key only: an external identifier such as `com.example.userId=U-1` is refused with `400` `failed coercion`, `The input value was not a valid COS object key`. An attempt under a name no account has is found by `principal` or by `source` and a period, not by `participant`.

---

## Sign-in Lockouts

`/v1/authn-lockouts` holds one element for each block the system imposed after repeated failed sign-ins: a block on signing in with one login identifier from one network address through one authentication provider, or on every login from one network address. [The lockout policy](#the-lockout-policy) decides when a lockout is imposed and how long it lasts. A lockout is not a sign-in attempt, and its key answers `200` `null` at `/v1/authn-attempts`.

| Member | Type | What it is |
|---|---|---|
| `identifiers` | `common identifiers` | The identifiers used to identify this lockout |
| `principal` | `string?` | The login identifier that is locked out, such as an e-mail address. `null` when every login from the source is locked out |
| `source` | `string?` | The network address the lockout applies to |
| `provider` | `auth provider?` | The authentication provider the lockout applies to |
| `from` | `date-time?` | When the lockout starts |
| `until` | `date-time?` | When the lockout ends. `null` for a lockout without an end |
| `user` | `user?` | The user account whose credentials the failed sign-in matched. `null` for a lockout of a login no account matched, or of a network address |
| `holder` | `agent?` | The agent that holds that user account |
| `liftedBy` | `agent?` | The agent who lifted the lockout. `null` for a lockout nobody has lifted |
| `active` | `boolean` | Whether the lockout is in effect at the time of the read |
| `actions` | `authentication lockout actions` | `lift` |

`GET /v1/authn-lockouts~where(active=true)` lists the lockouts in effect.

### Lifting a lockout

`actions.lift` set to `true` ends an active lockout at once: `until` becomes the time of the request, `active` reads `false`, and `liftedBy` is the agent of the calling key's user. It needs `admin`. The answer is `200` with the lockout:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/authn-lockouts/key=LOCKOUT-KEY" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"lift": true}}'
```

This example was not run: it shows the shape of the answer, cut to the members the lift changes.

```json
{
  "@type": "authentication lockout",
  "identifiers": { "@type": "common identifiers", "key": "e90e…" },
  "principal": "jane.smith@example.com",
  "source": "203.0.113.24",
  "from": "2026-12-06T05:21:14.538Z",
  "until": "2026-12-06T05:21:14.912Z",
  "active": false,
  "…": "…"
}
```

Nothing else can be written. A lockout cannot be made, changed or deleted: a `POST` answers `200` `[null]` and makes nothing, and a `PATCH` of a member answers `200` and changes nothing.

| Status | `details` | When |
|---|---|---|
| `409` | `The lockout is not active.` | `lift` on a lockout that has ended or was lifted |
| `400` | `A lockout cannot be deleted.` | `DELETE` of a lockout |

Under `admin:read` the `lift` is the silent answer of a read scope: `200`, and the lockout is as it was.

---

## The Lockout Policy

The policy is one document at `/v1/config/authn-lockout`, read and written under `config`. It reads `null` until it is set, and a tenant whose policy reads `null` records failed attempts and imposes no lockout. Failures are counted for each principal, source and provider; a name that no account has is treated as one that an account has.

| Member | Type | What it is |
|---|---|---|
| `enabled` | boolean | Whether authentication lockout is enforced. While disabled, failed attempts are still recorded, but no lockout is imposed or enforced |
| `maxFailedAttempts` | number | The number of failed attempts within `failureResetSeconds` that triggers the first principal lockout. During escalation, one failed attempt triggers another lockout. A successful login or expiry of `decayWindowSeconds` resets the threshold |
| `baseLockoutSeconds` | number | The first lockout's duration in seconds; it doubles per lockout after the last successful login within `decayWindowSeconds`, up to `maxLockoutSeconds` |
| `maxLockoutSeconds` | number | The maximum lockout duration in seconds |
| `permanentAtCap` | boolean | Whether a lockout that reaches `maxLockoutSeconds` gets no end instead, so only a [lift](#lifting-a-lockout) can end it. When `baseLockoutSeconds` is at or above `maxLockoutSeconds`, the first lockout is already permanent |
| `failureResetSeconds` | number | How long a failed attempt counts toward `maxFailedAttempts`, in seconds |
| `decayWindowSeconds` | number | Lockouts older than this many seconds stop escalating the next lockout's duration |
| `showLockoutCountdown` | boolean | Whether the lockout error shows the remaining time. Off by default, because exact durations help an attacker |
| `sourceLockoutEnabled` | boolean | Whether source lockouts are imposed and enforced. Disabled by default. Disabling this setting suspends enforcement of existing source lockouts; re-enabling it enforces those that are still active |
| `maxFailedAttemptsPerSource` | number | The failed-attempt threshold for a source lockout, counted across all principals using the same source and provider within `sourceFailureWindowSeconds`. Clients sharing an IP address share this threshold |
| `sourceFailureWindowSeconds` | number | How long a failed attempt counts toward `maxFailedAttemptsPerSource`, in seconds |
| `sourceLockoutSeconds` | number | The duration of a source lockout in seconds. A source lockout does not escalate and is never permanent |

A policy of five failures in fifteen minutes, a first lockout of one minute that doubles up to one hour, and no source lockouts. This example was not run:

```json
{
  "enabled": true,
  "maxFailedAttempts": 5,
  "baseLockoutSeconds": 60,
  "maxLockoutSeconds": 3600,
  "permanentAtCap": false,
  "failureResetSeconds": 900,
  "decayWindowSeconds": 7200,
  "showLockoutCountdown": false,
  "sourceLockoutEnabled": false,
  "maxFailedAttemptsPerSource": 100,
  "sourceFailureWindowSeconds": 900,
  "sourceLockoutSeconds": 900
}
```

---

## The Audit Log

`/v1/audit-log-entries` holds one entry for each audited change of one object: its creation, an update with its property changes, or its deletion.

**What is logged.** An entry is written when a signed-in user or a background job changes an object that an audit log rule covers. **A change made through the API or at the till writes no entry**: the audit log shows what users did in the back office and what background jobs did, not what an integration did. The rules that say which types are audited are under `/v1/config`: see [Audit log rules](#audit-log-rules).

No entry can be produced through the API, so the member tables below are those of the types and were not read from an entry.

| Member | Type | In a plain GET | What it is |
|---|---|---|---|
| `identifiers` | `common identifiers` | ✓ | The identifiers used to identify this audit log entry |
| `kind` | `Create`, `Update` or `Delete` | ✓ | Whether the entry records the object's creation, an update or its deletion |
| `timestamp` | `date-time` | ✓ | When the change was made; for a page saved later, its first change |
| `until` | `date-time?` | ✓ | When the change was saved |
| `subject` | `audit log reference?` | ✓ | The object that was created, updated or deleted |
| `user` | `user?` | ✓ | The user who made the change |
| `device` | `device?` | — | The device the change was made on |
| `context` | `audit log reference[]` | — | The objects whose history also shows the entry, as the rule's `context` paths name them |
| `changes` | `audit log change[]` | — | The property changes of the entry |

Ask for the last three with `~with(device,context,changes)` or `~withAll`. A change made on a back-office page that is saved later is one entry that spans from its first change (`timestamp`) to the save (`until`).

**A change** is one property of the entry:

| Member | Type | What it is |
|---|---|---|
| `property` | `string` | The changed property, as `<Type>::<name>` |
| `operation` | `Set`, `Add` or `Remove` | Whether the property was set, or values were added to it or removed from it |
| `added` | `audit log reference[]` | The values the change added |
| `removed` | `audit log reference[]` | The values the change removed |
| `changedObject` | `audit log reference?` | The object the change was made on, when it is not the entry's subject |

**A reference** stands for an object or a plain value. It is what `subject`, `context`, `added`, `removed` and `changedObject` hold:

| Member | Type | What it is |
|---|---|---|
| `identifiers` | `reference identifiers?` | The key and the external identifiers of the object; absent for a plain value |
| `type` | `string?` | The name of the object's type, or of the plain value's type: `String`, `Numeral`, `Time`, `Flag` or an enumeration's name |
| `caption` | `string?` | The text the back office's history prints for the object or value |

A period reads in a `caption` as `<start>/<end>`, with `..` for an open end.

**Secrets are masked.** A `caption` reads `********` for every value of a credentials or configuration object, of a token, and for a stored secret of another object, such as a wallet's PIN or a one-time code. The mask stays after the object is removed. A plain value that a rule's `context` path ends in reads `********` too.

### Audit log rules

A rule names a type whose changes are audited. There are two kinds, each in a collection of its own under `config`, and one list that shows both:

| Path | What it is |
|---|---|
| `/v1/config/lifecycle-audit-log-rules` | The rules that audit the creation and the deletion of objects of a type. A rule is made with `POST` and removed with `DELETE` |
| `/v1/config/mutation-audit-log-rules` | The rules that audit the changes of one property of a type. A rule is made with `POST` and removed with `DELETE` |
| `/v1/config/audit-log-rules` | A read-only list of the rules of both kinds |

The two bodies. These examples were not run:

```bash
# Audit the creation and deletion of trade orders
POST /v1/config/lifecycle-audit-log-rules
{"identifiers": {"com.example.ruleId": "orders-lifecycle"}, "targetType": "TradeOrder"}

# Audit the changes of one property of trade orders
POST /v1/config/mutation-audit-log-rules
{"identifiers": {"com.example.ruleId": "orders-labels"}, "targetType": "TradeOrder", "path": "appliedLabels"}

# Remove a rule
DELETE /v1/config/mutation-audit-log-rules/com.example.ruleId=orders-labels
```

| Member | In | What it is |
|---|---|---|
| `targetType` | both | The name of the type the rule audits |
| `path` | a mutation rule | The property whose changes are audited |
| `context` | both, optional | Paths to the objects whose history also shows the entry |

**A write at `/v1/config/audit-log-rules` makes no rule.** A `PUT` or a `POST` there answers `200` with the rule's members, and no list shows it afterwards: not `/v1/config/audit-log-rules`, and neither of the two collections. Nothing is audited by it. Write a rule at the collection of its kind.

### Finding entries

`PUT /v1/audit-log-entries/@find` answers the entries that match every filter given.

| Member | Type | What it is |
|---|---|---|
| `participant` | key | The key of an object whose history the entries are in: as subject, context, user or device |
| `subject` | key | The key of the object the entries changed |
| `timestampFrom` | date-time | Finds the entries whose span reaches this time or later |
| `timestampTo` | date-time | Finds the entries whose span starts before this time |

A period matches the entries whose span overlaps it, so `timestampFrom` alone answers every entry saved at or after that time.

```bash
# Everything in the history of one object from the first of December on
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/audit-log-entries/@find/results~with(changes)" \
  -H "Content-Type: application/json" \
  -d '{"participant": "3dc795ab138e41aeb05e64f20d5c038e", "timestampFrom": "2026-12-01T00:00:00Z"}'
```

The answer is `200` with the list of entries, `[]` where the object has none. `@find` without `/results` answers `{"@type": "audit log entry finder results", "results": […]}`.

| Body | Answer |
|---|---|
| `{}` | Every entry |
| A body whose filters are all `null` | Nothing |
| A period of no length: `timestampFrom` equal to `timestampTo` | Nothing |
| `timestampTo` earlier than `timestampFrom` | `400` `bad request`, `details` `The period ends before it starts.` |

`~where` and `~orderBy` go by `kind` and the times: `GET /v1/audit-log-entries~where(kind=Update)~orderBy(timestamp:desc)~take(50)`.

Nothing can be written: a `DELETE` answers `{"deletedCount": 0, "info": "Nothing happened"}`.

---

## Pitfalls

- **The audit log does not show what an integration did.** A change made through the API writes no entry. Keep your own record of the requests you send.
- **An object without a rule has no history.** No entry is written for a type that no audit log rule covers.
- **A rule written at `/v1/config/audit-log-rules` is a `200` and no rule.** The list is read-only: make a rule at `/v1/config/lifecycle-audit-log-rules` or `/v1/config/mutation-audit-log-rules` ([Audit log rules](#audit-log-rules)).
- **A lockout can outlive its cause.** With `permanentAtCap` a lockout has no `until`: it ends when someone lifts it.
- **`lift` under `admin:read` answers `200` and lifts nothing.** Read `active` afterwards, or use a key that holds `admin`.
- **A filter sent as `null` is not "no filter".** A finder body whose filters are all `null` answers nothing. Leave a member out when it has no value.
- **No generated client has these collections.** They are in no OpenAPI document.

---

## Related

- [Investigate a Sign-in Problem](../guide/investigating-sign-in.md) — one user's attempts, lockouts, links and codes and audit entries, request by request
- [Users](users.md) — the accounts the attempts and lockouts are about
- [Credentials](credentials.md) — the credentials a sign-in uses; [the links and codes](credentials.md#the-links-and-codes) of local credentials
- [Operations](operations.md) — system tasks and the message log
- [Resource Patterns → Finders](resource-patterns.md#finders) — how a finder is called and what it answers
