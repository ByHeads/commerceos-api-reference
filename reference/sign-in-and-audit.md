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

**The three collections are among no OpenAPI document's paths.** A generated client has no operation for them; the document's models hold their types (`authentication attempt`, `authentication lockout`, `audit log entry` and the two finders' parameters), with the members this page lists.

The attempts and the audit log each have a finder, called as [every finder](resource-patterns.md#finders) is: `PUT /v1/<collection>/@find` answers an object with `results`, `PUT /v1/<collection>/@find/results` the list alone. Each finder answers under `admin:read` and under `admin`, and is a `404` under `users:read`. Neither answer has a `modifiedTag`, and a `modifiedTag` in the filter is left out: `timestampFrom` is the member to pull by. The lockouts have none: `PUT /v1/authn-lockouts/@find` answers `404`, and the collection is filtered with `~where`.

---

## Sign-in Attempts

`/v1/authn-attempts` holds the sign-ins at a CommerceOS sign-in page: one element for each sign-in that succeeded, and one for each that failed for a wrong password, for credentials that are not valid or for a name no account has. A request made with an API key is not a sign-in and leaves no attempt.

**Not every sign-in leaves an attempt.** These leave none:

- The right password of a [deactivated user](users.md#deactivating-a-user). The sign-in page says the user is not active, and the collection stays as it was. A wrong password of the same user leaves a failed attempt.
- A sign-in refused while a [lockout](#sign-in-lockouts) is active, with the right password or a wrong one.
- The right password of credentials with `passwordResetRequired`: the page asks for a new password and no attempt is written until the user signs in with it.
- A sign-in that fails at the authentication provider for any other reason.
- A sign-in at the sign-in page of the [OAuth2 server](oauth2.md#the-authorization-code-flow), between `/authorize` and the redirect back: a right password and a wrong one both leave nothing.

An empty answer under a name does not say that nobody tried.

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

`/v1/authn-lockouts` holds one element for each block the system imposed after repeated failed sign-ins: a block on signing in with one login identifier from one network address through one authentication provider, or on every login from one network address through one authentication provider. [The lockout policy](#the-lockout-policy) decides when a lockout is imposed and how long it lasts. A lockout is not a sign-in attempt, and its key answers `200` `null` at `/v1/authn-attempts`.

| Member | Type | What it is |
|---|---|---|
| `identifiers` | `common identifiers` | The identifiers used to identify this lockout |
| `principal` | `string?` | The login identifier that is locked out, such as an e-mail address. `null` when every login from the source through the provider is locked out |
| `source` | `string?` | The network address the lockout applies to |
| `provider` | `auth provider?` | The authentication provider the lockout applies to |
| `from` | `date-time?` | When the lockout starts |
| `until` | `date-time?` | When the lockout ends. `null` for a lockout without an end |
| `user` | `user?` | The user account whose credentials the failed sign-in matched. `null` for a lockout of a login no account matched, or of a network address |
| `holder` | `agent?` | The agent that holds that user account |
| `liftedBy` | `agent?` | The agent who lifted the lockout. `null` for a lockout nobody has lifted |
| `active` | `boolean` | Whether the lockout is in effect at the time of the read |
| `actions` | `authentication lockout actions` | `lift` |

A plain read of a lockout nobody has lifted leaves `liftedBy` out.

`GET /v1/authn-lockouts~where(active=true)` lists the lockouts in effect. One lockout, imposed by the second failed sign-in under a policy of `"maxFailedAttempts": 2` and a first lockout of 60 seconds. The answer is `200`:

```json
[{
  "@type": "authentication lockout",
  "identifiers": { "@type": "common identifiers", "key": "36898fc4…" },
  "principal": "jane.smith@example.com",
  "source": "203.0.113.24",
  "provider": { "@type": "local auth provider", "identifiers": { "…": "…" }, "active": true, "displayName": "Username and password", "rank": 0 },
  "from": "2026-12-22T15:45:54.680Z",
  "until": "2026-12-22T15:46:54.680Z",
  "user": { "@type": "user", "…": "…" },
  "holder": { "@type": "person", "…": "…" },
  "active": true,
  "actions": { "@type": "authentication lockout actions" }
}]
```

While the lockout is active the sign-in page refuses the right password too, and a sign-in it refuses leaves no element in `/v1/authn-attempts`: the two failures that led to the lockout are the last attempts until it ends.

### Lifting a lockout

`actions.lift` set to `true` ends an active lockout at once: `until` becomes the time of the request, `active` reads `false`, and `liftedBy` is the agent of the calling key's user. It needs `admin`. The answer is `200` with the lockout:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/authn-lockouts/key=LOCKOUT-KEY" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"lift": true}}'
```

The lockout above, lifted twelve seconds after it began:

```json
{
  "@type": "authentication lockout",
  "identifiers": { "@type": "common identifiers", "key": "36898fc4…" },
  "principal": "jane.smith@example.com",
  "source": "203.0.113.24",
  "provider": { "@type": "local auth provider", "…": "…" },
  "from": "2026-12-22T15:45:54.680Z",
  "until": "2026-12-22T15:46:06.486Z",
  "user": { "@type": "user", "…": "…" },
  "holder": { "@type": "person", "…": "…" },
  "liftedBy": { "@type": "person", "identifiers": { "@type": "common identifiers", "key": "ddbc9497…", "…": "…" } },
  "active": false,
  "actions": { "@type": "authentication lockout actions" }
}
```

A read afterwards answers the same `until`, `liftedBy` and `active`, and the next sign-in with the right password is a successful attempt.

Nothing else can be written. A lockout cannot be made, changed or deleted: a `POST` answers `200` `[null]` and makes nothing, and a `PATCH` of a member answers `200` and changes nothing.

| Status | `details` | When |
|---|---|---|
| `409` | `The lockout is not active.` | `lift` on a lockout that has ended or was lifted |
| `400` | `A lockout cannot be deleted.` | `DELETE` of a lockout |

Under `admin:read` the `lift` is the silent answer of a read scope: `200`, and the lockout is as it was.

---

## The Lockout Policy

The policy is one document at `/v1/config/authn-lockout`, read and written under `config`. It reads `null` until it is set, and a tenant whose policy reads `null` records failed attempts and imposes no lockout. Once it is set it does not read `null` again: a `PUT` of `null` and a `DELETE` answer `200` and change nothing, and `{"enabled": false}` is the way to switch lockouts off. Failures are counted for each principal, source and provider; a name that no account has is treated as one that an account has.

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

A policy of five failures in fifteen minutes, a first lockout of one minute that doubles up to one hour, and no source lockouts. A `PUT` of it answers `200` with the document, these twelve members under `"@type": "Authentication lockout config"`:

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

A member left out of the first `PUT` gets a value: `{"enabled": true, "maxFailedAttempts": 2}` written to a policy that read `null` answers the document with the other ten members as above.

---

## The Audit Log

`/v1/audit-log-entries` holds one entry for each audited change of one object: its creation, an update with its property changes, or its deletion.

**What is logged.** An entry is written when a signed-in user or a background job changes an object that an audit log rule covers. **A change made through the API or at the till writes no entry**: the audit log shows what users did in the back office and what background jobs did, not what an integration did. The rules that say which types are audited are under `/v1/config`: see [Audit log rules](#audit-log-rules).

No entry can be produced through the API: with a lifecycle rule and a mutation rule on a type, an object of the type created and then changed through the API leaves `/v1/audit-log-entries` as it was. The entries printed under [What an entry reads](#what-an-entry-reads) were made by a user signed in to the back office.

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

`user` reads the whole user, as `/v1/users` does: the identifiers, the `agent` and the credentials, with every secret masked. An entry without a device has no `device` member under `~withAll`, and reads `"device": null` when the member is asked for by name.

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
| `type` | `string?` | The name of the object's type, or of the plain value's type: `String`, `Numeral`, `Time`, `Flag`, `EmailAddress` or an enumeration's name |
| `caption` | `string?` | The text the back office's history prints for the object or value |

A period reads in a `caption` as `<start>/<end>`, with `..` for an open end.

The `caption` of a `subject` is the object's name when the entry is read, not when it was written: the entry of a company's creation reads the name the company has today.

**Secrets are masked.** A `caption` reads `********` for every value of a credentials or configuration object, of a token, and for a stored secret of another object, such as a wallet's PIN or a one-time code. The mask stays after the object is removed. A plain value that a rule's `context` path ends in reads `********` too.

### What an entry reads

Two entries of one company, read with `GET /v1/audit-log-entries~with(context,changes)`. The tenant has a lifecycle rule on `Company` and mutation rules on `Agent` `name` and `Agent` `nationality`, among others. A user made the company as a supplier on its back-office page and saved, and later changed its name and its nationality there. `user` is cut here.

The creation, the entry of the lifecycle rule:

```json
{
  "@type": "audit log entry",
  "identifiers": { "@type": "common identifiers", "key": "6c67ebf6…" },
  "kind": "Create",
  "timestamp": "2026-12-22T20:32:02.250Z",
  "until": "2026-12-22T20:32:10.395Z",
  "subject": {
    "@type": "audit log reference",
    "identifiers": { "@type": "reference identifiers", "key": "20f4a933…", "com.example.companyId": "S-1" },
    "type": "Company",
    "caption": "Nordic Tools Norge AB"
  },
  "user": { "@type": "user", "identifiers": { "@type": "user identifiers", "key": "c7ff23c9…", "userId": "U00044" }, "agent": { "…": "…" }, "localCredentials": [ … ] },
  "context": [],
  "changes": [
    {
      "@type": "audit log change",
      "property": "TradeRelationship::supplierId",
      "operation": "Set",
      "added": [{ "@type": "audit log reference", "type": "String", "caption": "1017" }],
      "removed": [],
      "changedObject": { "@type": "audit log reference", "type": "TradeRelationship" }
    },
    {
      "@type": "audit log change",
      "property": "TradeRelationship::supplierStatus",
      "operation": "Set",
      "added": [{ "@type": "audit log reference", "type": "ActiveStatus", "caption": "Active" }],
      "removed": [],
      "changedObject": { "@type": "audit log reference", "type": "TradeRelationship" }
    },
    {
      "@type": "audit log change",
      "property": "Instance::name",
      "operation": "Set",
      "added": [{ "@type": "audit log reference", "type": "String", "caption": "Nordic Tools" }],
      "removed": []
    }
  ]
}
```

A `Create` entry holds the values the object was made with, as changes with nothing in `removed`: here the name and what the page set on the supplier relationship, two of whose four changes are printed. The `subject` reads the identifier and the name the company got afterwards. The same save wrote a second entry, an `Update` of the company that buys from the new supplier, with the same `timestamp` and `until` and one change, `TradeRelationship::customerStatus`.

The later change, an entry of the mutation rules:

```json
{
  "@type": "audit log entry",
  "identifiers": { "@type": "common identifiers", "key": "afd62a7f…" },
  "kind": "Update",
  "timestamp": "2026-12-22T20:33:19.796Z",
  "until": "2026-12-22T20:33:34.034Z",
  "subject": {
    "@type": "audit log reference",
    "identifiers": { "@type": "reference identifiers", "key": "20f4a933…", "com.example.companyId": "S-1" },
    "type": "Company",
    "caption": "Nordic Tools Norge AB"
  },
  "user": { "@type": "user", "identifiers": { "@type": "user identifiers", "key": "c7ff23c9…", "userId": "U00044" }, "agent": { "…": "…" }, "localCredentials": [ … ] },
  "context": [],
  "changes": [
    {
      "@type": "audit log change",
      "property": "Agent::nationality",
      "operation": "Set",
      "added": [{ "@type": "audit log reference", "identifiers": { "@type": "reference identifiers", "key": "ed7baa46…" }, "type": "Country", "caption": "Norway" }],
      "removed": []
    },
    {
      "@type": "audit log change",
      "property": "Instance::name",
      "operation": "Set",
      "added": [{ "@type": "audit log reference", "type": "String", "caption": "Nordic Tools Norge AB" }],
      "removed": [{ "@type": "audit log reference", "type": "String", "caption": "Nordic Tools AB" }]
    }
  ]
}
```

What the two show:

- **One save is one entry for each object it changed**, with every audited property changed on the page in `changes`. `timestamp` is the first change on the page, `until` the save: fourteen seconds apart in the second entry.
- **`property` names the type that declares the property**, not the type of the subject: a company's name reads `Instance::name`, its nationality `Agent::nationality`.
- **`added` is the new value and `removed` the old one.** A reference to an object, such as the country, has `identifiers` with its key; a plain value has `type` and `caption` only. A property that had no value before reads `"removed": []`, or one reference with its `type` and no `caption`.
- **`changedObject` is there when the change was made on another object than the subject**, here the supplier relationship of the company. It read its `type` alone.
- **Every change of these entries read `"operation": "Set"`**, a language added to the company's list of languages in the second save, left out above, too: `added` held the language that came and `removed` was empty.
- **A change through the API is in no entry of its own.** Between the two saves the company was renamed `Nordic Tools AB` through the API. No entry was written for it, and the second entry reads that name in `removed`.

### Audit log rules

A rule names a type whose changes are audited. There are two kinds, each in a collection of its own under `config`, and one list that shows both:

| Path | What it is |
|---|---|
| `/v1/config/lifecycle-audit-log-rules` | The rules that audit the creation and the deletion of objects of a type. A rule is made with `POST` and removed with `DELETE` |
| `/v1/config/mutation-audit-log-rules` | The rules that audit the changes of one property of a type. A rule is made with `POST` and removed with `DELETE` |
| `/v1/config/audit-log-rules` | A list of the rules of both kinds. Make no rule at it |

The two bodies. Each `POST` answers `201` with the rule:

```bash
# Audit the creation and deletion of trade orders
POST /v1/config/lifecycle-audit-log-rules
{"identifiers": {"com.example.ruleId": "orders-lifecycle"}, "targetType": "TradeOrder"}
# → 201  {"@type": "lifecycle audit log rule", "identifiers": {"@type": "common identifiers", "key": "857d66e7…", "com.example.ruleId": "orders-lifecycle"}, "targetType": "TradeOrder", "context": []}

# Audit the changes of one property of trade orders
POST /v1/config/mutation-audit-log-rules
{"identifiers": {"com.example.ruleId": "orders-labels"}, "targetType": "TradeOrder", "path": "appliedLabels"}
# → 201  {"@type": "mutation audit log rule", "identifiers": {"@type": "common identifiers", "key": "6f3bf995…", "com.example.ruleId": "orders-labels"}, "targetType": "TradeOrder", "context": [], "path": "appliedLabels"}

# With a context path
POST /v1/config/lifecycle-audit-log-rules
{"identifiers": {"com.example.ruleId": "orders-by-supplier"}, "targetType": "TradeOrder", "context": ["supplier"]}
# → 201  {"@type": "lifecycle audit log rule", "identifiers": {…}, "targetType": "TradeOrder", "context": ["supplier"]}

# Both kinds in one list, each with its own @type
GET /v1/config/audit-log-rules
# → 200  [{"@type": "mutation audit log rule", …, "path": "appliedLabels"}, {"@type": "lifecycle audit log rule", …}, …]

# One rule, at its collection or at the list
GET /v1/config/mutation-audit-log-rules/com.example.ruleId=orders-labels
GET /v1/config/audit-log-rules/com.example.ruleId=orders-labels
# → 200  the rule

# Remove a rule
DELETE /v1/config/mutation-audit-log-rules/com.example.ruleId=orders-labels
# → 200  {"deletedCount": 1, "info": "Deleted 1 items"}
```

After the `DELETE` the rule reads `200` `null` at its collection and is in neither list. A `DELETE` of a rule addressed at `/v1/config/audit-log-rules` removes it too. A `DELETE` of a rule that is not there answers `200` with an empty body.

| Member | In | What it is |
|---|---|---|
| `targetType` | both | The name of the type the rule audits |
| `path` | a mutation rule | The property whose changes are audited |
| `context` | both, optional | Paths to the objects whose history also shows the entry |

Send `path` with every mutation rule. A mutation rule without `path` answers `500` and makes no rule. A rule that names something the type does not have is refused with `400` `bad request`, and no rule is made:

| Body | `details` |
|---|---|
| A `targetType` that is no type | `Invalid value for targetType. No type found matching name 'NoSuchType'` |
| A `path` the type does not have | `Invalid audit log rule: Property not found: 'noSuchMember' in path: 'noSuchMember'.` |
| A `context` path the type does not have | `Invalid audit log rule: Property not found: 'noSuch' in path: 'noSuch'.` |

**A write at `/v1/config/audit-log-rules` makes no rule, unless the body names the kind.** A `POST` there with no `@type` answers `201` with the rule's members under `"@type": "audit log rule"`, and a `PUT` answers `200`. No list shows the rule afterwards: not `/v1/config/audit-log-rules`, and neither of the two collections. Nothing is audited by it, its key reads `200` `null` at all three paths, and a `DELETE` of it answers `{"deletedCount": 0, "info": "Nothing happened"}`. A body there with `"@type": "lifecycle audit log rule"` does make a rule of that kind: it reads at the list and at `/v1/config/lifecycle-audit-log-rules`, and is removed at either. Write a rule at the collection of its kind.

### Finding entries

`PUT /v1/audit-log-entries/@find` answers the entries that match every filter given.

| Member | Type | What it is |
|---|---|---|
| `participant` | key | The key of an object whose history the entries are in: as subject, context, user or device |
| `subject` | key | The key of the object the entries changed |
| `timestampFrom` | date-time | Finds the entries whose `until` is later than this time. An entry whose `until` is exactly this time is not answered |
| `timestampTo` | date-time | Finds the entries whose `timestamp` is before this time. An entry whose `timestamp` is exactly this time is not answered |

A period matches the entries whose span overlaps it, so `timestampFrom` alone answers every entry saved after that time.

`participant` and `subject` take a key. An external identifier there, such as `com.example.companyId=S-1`, answers `400`, a `failed coercion`. The entries a user made are found with the user's key as `participant`, not as `subject`.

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

- **No attempt under a name does not say nobody tried.** A deactivated user with the right password, a sign-in refused by a lockout, credentials that must be reset first and every sign-in at the OAuth2 server's sign-in page leave no attempt ([Sign-in Attempts](#sign-in-attempts)).
- **The audit log does not show what an integration did.** A change made through the API writes no entry. Keep your own record of the requests you send.
- **An object without a rule has no history.** No entry is written for a type that no audit log rule covers.
- **A rule written at `/v1/config/audit-log-rules` is a `201` or a `200` and no rule**, unless its body carries the `@type` of a kind. Make a rule at `/v1/config/lifecycle-audit-log-rules` or `/v1/config/mutation-audit-log-rules` ([Audit log rules](#audit-log-rules)).
- **A lockout can outlive its cause.** With `permanentAtCap` a lockout has no `until`: it ends when someone lifts it.
- **`lift` under `admin:read` answers `200` and lifts nothing.** Read `active` afterwards, or use a key that holds `admin`.
- **A filter sent as `null` is not "no filter".** A finder body whose filters are all `null` answers nothing. Leave a member out when it has no value.
- **No generated client has an operation for these collections.** They are among no OpenAPI document's paths; the document's models hold their types.

---

## Related

- [Investigate a Sign-in Problem](../guide/investigating-sign-in.md) — one user's attempts, lockouts, links and codes and audit entries, request by request
- [Users](users.md) — the accounts the attempts and lockouts are about
- [Credentials](credentials.md) — the credentials a sign-in uses; [the links and codes](credentials.md#the-links-and-codes) of local credentials
- [Operations](operations.md) — system tasks and the message log
- [Resource Patterns → Finders](resource-patterns.md#finders) — how a finder is called and what it answers
