# Investigate a Sign-in Problem

A user says they cannot sign in. This guide takes support and security staff from the e-mail address the user gives to an answer: what the credentials hold, every attempt made under the name and from the same network address, whether a lockout is in the way, which reset links and codes are outstanding, and what the audit log holds about the account. At the end the attempts show the user signed in.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Sign-in and Audit](../reference/sign-in-and-audit.md) | [Credentials → The links and codes](../reference/credentials.md#the-links-and-codes) | [Users](../reference/users.md) | [Provisioning Users and Access](provisioning-users.md)

---

## Before you start

**The key.** `banana` holds `admin:read` and nothing else. It reads everything in this guide except the lockout policy, and it writes nothing.

| Scope | What it is for here | Steps |
|---|---|---|
| `admin:read` | The credentials, the user, the sign-in attempts, the lockouts, the links and codes, the audit log | 1 to 4, 6 to 8 |
| `config` | Reading the lockout policy at `/v1/config/authn-lockout` | 5 |
| `admin` | The three writes: lifting a lockout, revoking links and codes, issuing a reset code | 4, 6 |

`config` has no read variant and `admin` writes users and credentials, so the examples send those requests with a colleague's key, shown as `banana-config` and `banana-admin`. Give the `admin` key to a user of its own: the name of that user's agent is what a revoked code and a lifted lockout record.

**A write sent with `banana` does not fail.** Under `admin:read` a `PATCH` answers `200` and changes nothing, and a code issuer answers `204` and issues nothing. Step 6 shows both. Read the object again after a write, or you take a silent answer for a done job.

**None of these collections is among an OpenAPI document's paths**, so a generated client has no operation for them; the document's models hold their types. `/v1/authn-attempts`, `/v1/authn-lockouts`, `/v1/audit-log-entries` and `/v1/local-credentials-binding-grants` are described in [Sign-in and Audit](../reference/sign-in-and-audit.md) and [Credentials](../reference/credentials.md#the-links-and-codes).

**What must exist.**

| Object | In this guide |
|---|---|
| The user who cannot sign in | Jane Smith, user `com.example.userId=U-1042`, with local credentials under `jane.smith@example.com` and a password |
| A sign-in page that offers username and password | An active provider at `/v1/local-auth-providers` ([Auth providers](../reference/credentials.md#auth-providers)) |
| The colleague whose key holds `admin` | Sam Support, a person with a user of their own |

**What happened before the first request.** Jane signed in at 03:25. A colleague then issued a reset code for her credentials by mistake. Between 03:25:30 and 03:26:15 four sign-ins failed from her network address. She calls support.

Keys are shortened in the answers below, and `203.0.113.24` stands for the network address of Jane's client.

---

## Step 1 — The credentials behind the address

Start from what the user gives you: the name they type. Local credentials are addressed by their `email` or `username`. The answer is `200`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=jane.smith@example.com"
```

```json
{
  "@type": "local credentials",
  "identifiers": { "@type": "local credentials identifiers", "key": "a059a07a…", "email": "jane.smith@example.com" },
  "passwordResetRequired": false,
  "password": "********"
}
```

- `"password": "********"` says a password is set. Credentials without the member have none: the user was invited and has not chosen one, and step 6 shows whether the invitation can still be used.
- `passwordResetRequired` `true` means the password does not sign the user in: the sign-in page sends the user to its password reset page, to choose a new password with a reset link or a reset code. Such a login writes no sign-in attempt.
- An answer of `200` `null` means no local credentials carry the address. Try `username=…`, or the user signs in through another provider and has credentials of [another type](../reference/credentials.md#the-ten-types).

The credentials do not name their user. The attempts do.

---

## Step 2 — The latest attempt, and the user

`PUT /v1/authn-attempts/@find/results` answers the attempts that match every filter in the body. `principal` is the sign-in name, compared trimmed and in lower case. The finder answers in no particular order, so sort by `timestamp`. The latest attempt under Jane's address, whole. The answer is `200`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/authn-attempts/@find/results~orderBy(timestamp:desc)~take(1)" \
  -H "Content-Type: application/json" \
  -d '{"principal": "jane.smith@example.com"}'
```

```json
[{
  "@type": "authentication attempt",
  "identifiers": { "@type": "common identifiers", "key": "b9558e29…" },
  "timestamp": "2026-12-22T03:26:11.800Z",
  "successful": false,
  "principal": "jane.smith@example.com",
  "source": "203.0.113.24",
  "user": {
    "@type": "user",
    "identifiers": { "@type": "user identifiers", "key": "49c533af…", "userId": "U00039", "com.example.userId": "U-1042" },
    "agent": { "@type": "person", "identifiers": { "key": "14fc8cdb…", "com.example.personId": "P-1042" }, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith" },
    "localCredentials": [{ "@type": "local credentials", "identifiers": { "key": "a059a07a…", "email": "jane.smith@example.com" }, "passwordResetRequired": false, "password": "********" }],
    "retailCredentials": [], "bankIDCredentials": [], "mobileCredentials": [], "entraIdCredentials": [], "oauth2Clients": [], "apikeyCredentials": []
  },
  "holder": { "@type": "person", "identifiers": { "key": "14fc8cdb…", "com.example.personId": "P-1042" }, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith" }
}]
```

- `successful` `false`: the last sign-in under this name failed.
- `source` is the network address the attempt came from. Keep it for step 3.
- `user` is the account the name matched, and `holder` the person behind it. Keep the user's `key`: the finders of steps 3 and 7 take keys.
- The attempt has no `provider` here. That member needs a key that also reads auth providers; under `admin:read` alone it is absent.

An answer of `[]` does not say that nobody tried. The user may type another name (step 3 finds it by address and time) or sign in somewhere else, and some sign-ins leave no attempt: the right password of a deactivated user, a sign-in refused by a lockout (step 4), the right password of credentials that must be reset first (step 1), and every sign-in at the sign-in page of the OAuth2 server, where an app that signs people in sends them. [Sign-in Attempts](../reference/sign-in-and-audit.md#sign-in-attempts) lists them. For the same reason the last attempt of a list can be older than the user's last try.

Read the account before you read on. `inactive` is not in a plain read of a user, so ask for it. The answer is `200`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/key=49c533af…~just(identifiers,agent,inactive)"
```

```json
{
  "@type": "user",
  "identifiers": { "@type": "user identifiers", "key": "49c533af…", "userId": "U00039", "com.example.userId": "U-1042" },
  "agent": { "@type": "person", "identifiers": { "key": "14fc8cdb…", "com.example.personId": "P-1042" }, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith" },
  "inactive": null
}
```

`inactive` `null` is an active account. `true` is a [deactivated user](../reference/users.md#deactivating-a-user): the sign-in page refuses it whatever the password, and the remedy is to reactivate the account, which needs `admin`. A deactivated user who types the right password leaves no attempt, so the list above can end at a successful sign-in from before the deactivation while the user is turned away today; a wrong password still leaves a failed attempt.

---

## Step 3 — Every attempt, by name and by address

The history under the name, newest first, cut to the three members that tell the story. The answer is `200`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/authn-attempts/@find/results~orderBy(timestamp:desc)~just(timestamp,successful,source)" \
  -H "Content-Type: application/json" \
  -d '{"principal": "jane.smith@example.com"}'
```

```json
[
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:26:11.800Z", "successful": false, "source": "203.0.113.24" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:49.751Z", "successful": false, "source": "203.0.113.24" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:38.719Z", "successful": false, "source": "203.0.113.24" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:27.285Z", "successful": true, "source": "203.0.113.24" }
]
```

One sign-in that worked, then three that failed, all from one address. A password that worked at 03:25:27 and not eleven seconds later is a mistyped or forgotten password, not a broken account. Failures from an address the user does not know are another matter: those are someone else's attempts.

**By the account.** `participant` takes the key of the user, or of the person that holds it, and finds the attempts that matched the account under any of its sign-in names. Combined with `successful` and a start time. The answer is `200`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/authn-attempts/@find/results~orderBy(timestamp:desc)~just(timestamp,successful,principal)" \
  -H "Content-Type: application/json" \
  -d '{"participant": "49c533af…", "successful": false, "timestampFrom": "2026-12-22T03:25:30Z"}'
```

```json
[
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:26:11.800Z", "successful": false, "principal": "jane.smith@example.com" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:49.751Z", "successful": false, "principal": "jane.smith@example.com" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:38.719Z", "successful": false, "principal": "jane.smith@example.com" }
]
```

`participant` is a key and nothing else. An external identifier is refused with `400`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/authn-attempts/@find/results" \
  -H "Content-Type: application/json" \
  -d '{"participant": "com.example.userId=U-1042"}'
```

```json
{
  "@type": "failed coercion",
  "error": "Invalid data format. A value could not be coerced to the expected target type.",
  "targetType": "authentication attempt finder or authentication attempt finder parameters",
  "failedCoercions": [
    {
      "success": false,
      "path": "find/participant",
      "targetType": "COS object key",
      "inputValue": "com.example.userId=U-1042",
      "inputType": "string",
      "message": "The input value was not a valid COS object key"
    }
  ],
  "suggestion": "Check 'failedCoercions' above. Somewhere in your input data one or more values could not be converted to their expected target types."
}
```

**By the address.** Jane says she tried four times, and the name shows three failures. Ask for everything from her address in the period, whatever the name. `timestampFrom` is inclusive and `timestampTo` exclusive. The answer is `200`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/authn-attempts/@find/results~orderBy(timestamp)~just(timestamp,successful,principal)" \
  -H "Content-Type: application/json" \
  -d '{"source": "203.0.113.24", "timestampFrom": "2026-12-22T03:25:30Z", "timestampTo": "2026-12-22T03:26:15Z"}'
```

```json
[
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:38.719Z", "successful": false, "principal": "jane.smith@example.com" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:25:49.751Z", "successful": false, "principal": "jane.smith@example.com" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:26:00.767Z", "successful": false, "principal": "jane.smyth@example.com" },
  { "@type": "authentication attempt", "timestamp": "2026-12-22T03:26:11.800Z", "successful": false, "principal": "jane.smith@example.com" }
]
```

The fourth is there, under a name with a typing error: `jane.smyth@example.com`. No account has that name, so the attempt has no `user` and no `holder`, and neither the name nor `participant` finds it. Only the address and the time do.

A period that ends before it starts is refused with `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "The period ends before it starts."
}
```

---

## Step 4 — Is a lockout in the way?

A lockout is a block the system imposes after repeated failed sign-ins, on one sign-in name from one network address or on a whole address, in both cases through one authentication provider. While one is active, the right password does not help. `/v1/authn-lockouts` has no finder: filter it with `~where`. The lockouts under Jane's name, then every lockout in effect. Both answers are `200`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/authn-lockouts~where(principal=jane.smith@example.com)"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/authn-lockouts~where(active=true)"
```

```json
[]
```

No lockout, past or present, and nothing blocks her address. Step 5 says why three failures in a row imposed none.

**Where the list is not empty**, each element is a lockout with the `principal`, the `source`, `from`, `until` and `active`; the members are in [Sign-in Lockouts](../reference/sign-in-and-audit.md#sign-in-lockouts). A lockout with `active` `true` and no `until` ends only when someone lifts it. Lifting needs `admin`:

```bash
curl -X PATCH -u ":banana-admin" "https://example.app.heads.com/api/v1/authn-lockouts/key=LOCKOUT-KEY" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"lift": true}}'
```

The tenant of this guide has no lockout to lift, so the request is printed without an answer. [Lifting a lockout](../reference/sign-in-and-audit.md#lifting-a-lockout) prints one: `200` with the lockout, `active` `false`, `until` the time of the request and `liftedBy` the agent of the calling key's user; `409` `The lockout is not active.` for a lockout that has ended. While a lockout is active a refused sign-in leaves no attempt, so the attempts of step 3 stop at the failure that imposed it. Sent with `banana` the request answers `200` and lifts nothing: read `active` afterwards.

---

## Step 5 — The lockout policy

Whether failures lead to a lockout, after how many and for how long, is one document under the scope `config`. Read it, do not write it: it is the tenant's security setting. With `banana` the answer is `404`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/authn-lockout"
```

```json
{
  "@type": "not found",
  "error": "The requested resource was not found.",
  "url": "/v1/config/authn-lockout"
}
```

With a key that holds `config` the answer is `200`:

```bash
curl -X GET -u ":banana-config" "https://example.app.heads.com/api/v1/config/authn-lockout"
```

```json
null
```

`null` is a policy that was never set. This tenant records every failed attempt and imposes no lockout: failed sign-ins leave `/v1/authn-lockouts` empty while there is no policy. That settles step 4 for Jane, and it is worth a line to whoever owns the tenant's security.

Where the document is set, it reads as an object: `enabled`, `maxFailedAttempts` within `failureResetSeconds`, `baseLockoutSeconds` doubling up to `maxLockoutSeconds`, and `permanentAtCap`, which makes the longest lockout one without an end. Compare the failures of step 3 with `maxFailedAttempts` and `failureResetSeconds` to see whether a lockout was due. The members are in [The Lockout Policy](../reference/sign-in-and-audit.md#the-lockout-policy).

---

## Step 6 — The links and codes

The attempts say Jane's password does not match. The last thing to read on the credentials is what was issued for choosing a new one: every reset link, invitation link and code is an element of `bindingGrants`. The answer is `200`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=jane.smith@example.com/bindingGrants"
```

```json
[{
  "@type": "local credentials binding grant",
  "identifiers": { "@type": "common identifiers", "key": "cf6d743d…" },
  "purpose": "Reset",
  "proofType": "Code",
  "credentials": { "@type": "local credentials", "identifiers": { "key": "a059a07a…", "email": "jane.smith@example.com" }, "passwordResetRequired": false, "password": "********" },
  "holder": { "@type": "person", "identifiers": { "key": "14fc8cdb…", "com.example.personId": "P-1042" }, "fullName": "Jane Smith", "givenName": "Jane", "familyName": "Smith" },
  "issuer": { "@type": "person", "identifiers": { "key": "ffe2dbd1…", "com.example.personId": "P-7" }, "fullName": "Sam Support", "givenName": "Sam", "familyName": "Support" },
  "from": "2026-12-22T03:25:30.808Z",
  "until": "2026-12-22T11:25:30.808Z",
  "active": true
}]
```

A reset code (`purpose` `Reset`, `proofType` `Code`), issued by Sam Support at 03:25:30, valid for eight hours and still `active`: nobody has used it. Jane did not ask for it and does not have it. A code that is out and unaccounted for can set a new password, so it goes. The grant holds neither the code nor a link, and no request reads them.

What to look for in other cases:

| The grant reads | It means |
|---|---|
| `purpose` `Invitation`, `active` `true`, and the credentials have no `password` | The user was invited and has not chosen a password. The link or code still works |
| `active` `false`, `until` in the past, no `completedAt` | The link or code expired unused. Issue a new one |
| `completedAt` set | A password was chosen with it at that time. A password the user did not choose themselves starts here |
| `revokedAt` set | It was revoked, by `revokedBy` where the caller was a user |
| `proofType` `Token` with a `message` | A link sent by e-mail. `message` is the delivery and needs `supply-chains:read` beside `admin:read` |

**Revoking.** `actions.revokeLinksAndCodes` ends every unused link and code of the credentials. It needs `admin`. Sent with `banana` the answer is `200`, and the answer is all that happens:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=jane.smith@example.com" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"revokeLinksAndCodes": true}}'
```

```json
{
  "@type": "local credentials",
  "identifiers": { "@type": "local credentials identifiers", "key": "a059a07a…", "email": "jane.smith@example.com" },
  "passwordResetRequired": false,
  "password": "********"
}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=jane.smith@example.com/bindingGrants~just(purpose,proofType,active,revokedAt)"
```

```json
[{ "@type": "local credentials binding grant", "purpose": "Reset", "proofType": "Code", "active": true, "revokedAt": null }]
```

The code is still active. The same request with the key that holds `admin` answers `200` with the credentials, this time with their `actions` member:

```bash
curl -X PATCH -u ":banana-admin" "https://example.app.heads.com/api/v1/local-credentials/email=jane.smith@example.com" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"revokeLinksAndCodes": true}}'
```

```json
{
  "@type": "local credentials",
  "identifiers": { "@type": "local credentials identifiers", "key": "a059a07a…", "email": "jane.smith@example.com" },
  "passwordResetRequired": false,
  "password": "********",
  "actions": { "@type": "local credentials actions" }
}
```

Read the grant again with `banana`. The answer is `200`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=jane.smith@example.com/bindingGrants~just(purpose,proofType,from,until,revokedAt,revokedBy,active)"
```

```json
[{
  "@type": "local credentials binding grant",
  "purpose": "Reset",
  "proofType": "Code",
  "from": "2026-12-22T03:25:30.808Z",
  "until": "2026-12-22T11:25:30.808Z",
  "revokedAt": "2026-12-22T03:26:15.753Z",
  "revokedBy": { "@type": "person", "identifiers": { "key": "ffe2dbd1…", "com.example.personId": "P-7" }, "fullName": "Sam Support", "givenName": "Sam", "familyName": "Support" },
  "active": false
}]
```

`active` is `false`, and the grant keeps who revoked it and when.

**A new code for the user.** Jane is on the phone and has forgotten her password. A reset code is issued at its own address with the body `true`, needs `admin`, and answers `200`. The code is in this answer and nowhere else:

```bash
curl -X POST -u ":banana-admin" "https://example.app.heads.com/api/v1/local-credentials/email=jane.smith@example.com/issueResetCode" \
  -H "Content-Type: application/json" \
  -d 'true'
```

```json
{ "code": "U252SDD2" }
```

The same request with `banana` answers `204` with no body and issues nothing. Jane types the code on the sign-in page under "I forgot my password" and chooses a new password. A reset link by e-mail and a new password at the next login are the other two ways: see [Credentials → Local credentials](../reference/credentials.md#local-credentials).

The grants afterwards, newest first. The answer is `200`:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=jane.smith@example.com/bindingGrants~orderBy(from:desc)~just(purpose,proofType,from,until,revokedAt,active)"
```

```json
[
  { "@type": "local credentials binding grant", "purpose": "Reset", "proofType": "Code", "from": "2026-12-22T03:26:15.822Z", "until": "2026-12-22T11:26:15.822Z", "revokedAt": null, "active": true },
  { "@type": "local credentials binding grant", "purpose": "Reset", "proofType": "Code", "from": "2026-12-22T03:25:30.808Z", "until": "2026-12-22T11:25:30.808Z", "revokedAt": "2026-12-22T03:26:15.753Z", "active": false }
]
```

---

## Step 7 — The audit log

The audit log answers a different question: did someone change the account in the back office? `participant` finds the entries whose history the object is in, as the changed object, as context, or as the user who made the change. The answer is `200`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/audit-log-entries/@find/results" \
  -H "Content-Type: application/json" \
  -d '{"participant": "49c533af…"}'
```

```json
[]
```

Nothing, and that is no proof that nothing changed. Know what the log holds before you rely on it:

- **A change made through the API writes no entry.** The reset code of step 6, its revocation and every request of this guide left the log as it was. The log shows what signed-in users did in the back office and what background jobs did.
- **Only objects that an audit log rule covers have a history.** `/v1/config/audit-log-rules`, under `config`, is the list of the rules, and no rule is made at it. A rule is made and removed at `/v1/config/lifecycle-audit-log-rules` or `/v1/config/mutation-audit-log-rules`: see [Audit log rules](../reference/sign-in-and-audit.md#audit-log-rules).
- **A sign-in is not an audited change.** It is an attempt, and the attempts are steps 2 and 3.

`subject` narrows the search to the entries that changed the object itself, and `timestampFrom` and `timestampTo` to a period: `{"subject": "49c533af…", "timestampFrom": "2026-12-01T00:00:00Z"}` answered `200` `[]` here as well. Where entries exist, ask for the changes with `~with(changes)`; what an entry and a change read is in [The Audit Log](../reference/sign-in-and-audit.md#the-audit-log). Values of credentials read `********` there.

The user and the person are two objects, and each has a history of its own. A name, an e-mail address or a phone number is the person's: to find who changed those, send the person's key, `14fc8cdb…` here. On a tenant where a colleague had typed an e-mail address on the person's back-office page, this request found the entry:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/audit-log-entries/@find/results~with(changes)~just(kind,timestamp,until,subject,changes)" \
  -H "Content-Type: application/json" \
  -d '{"participant": "14fc8cdb…"}'
```

```json
[
  {
    "@type": "audit log entry",
    "kind": "Update",
    "timestamp": "2026-12-22T20:41:04.412Z",
    "until": "2026-12-22T20:41:06.817Z",
    "subject": {
      "@type": "audit log reference",
      "identifiers": { "@type": "reference identifiers", "key": "14fc8cdb…", "com.example.personId": "P-1042" },
      "type": "Person",
      "caption": "Jane Smith"
    },
    "changes": [
      {
        "@type": "audit log change",
        "property": "Agent::email",
        "operation": "Set",
        "added": [{ "@type": "audit log reference", "type": "EmailAddress", "caption": "jane.smith@example.com" }],
        "removed": [{ "@type": "audit log reference", "type": "EmailAddress" }]
      }
    ]
  }
]
```

`added` is the address that was typed. `removed` has no `caption`: the person had no address before. `timestamp` is the first change on the page and `until` the save. Without `~just`, the entry also reads its `user`: who made the change. [What an entry reads](../reference/sign-in-and-audit.md#what-an-entry-reads) prints the entries of a company that was made and then changed.

---

## Step 8 — Confirm

Jane signs in. The latest attempt under her name says so. The answer is `200`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/authn-attempts/@find/results~orderBy(timestamp:desc)~take(1)~just(timestamp,successful,source)" \
  -H "Content-Type: application/json" \
  -d '{"principal": "jane.smith@example.com"}'
```

```json
[{ "@type": "authentication attempt", "timestamp": "2026-12-22T03:26:23.778Z", "successful": true, "source": "203.0.113.24" }]
```

`successful` `true`, from her address. A successful sign-in says the name and the password were right. What the user may do after it is a matter of roles: see [User Roles](../reference/user-roles.md).

---

## What this leaves on the tenant

The requests sent with `banana` read, or answer and change nothing. Three requests of this guide write, each with the key that holds `admin`.

| What | How to remove it |
|---|---|
| The reset code issued in step 6, while nobody has used it | `PATCH /v1/local-credentials/email=jane.smith@example.com` with `{"actions": {"revokeLinksAndCodes": true}}`, sent with `banana-admin`. Step 6 shows the request with its answer. The grant stays, and reads `active` `false` with `revokedAt` |
| The grant of the code revoked in step 6, and the grant of every other code, used or not | Cannot be removed through the API. Nothing in the collection of links and codes can be written ([Credentials → The links and codes](../reference/credentials.md#the-links-and-codes)) |
| A lockout lifted in step 4, on a tenant that had one | Cannot be removed through the API, and the lift is not taken back: a lockout cannot be made, changed or deleted ([Sign-in Lockouts](../reference/sign-in-and-audit.md#sign-in-lockouts)) |

The audit log holds no entry for any of the three: a change made through the API writes none (step 7).

---

## What can go wrong

| Status | Message | Cause |
|---|---|---|
| `404` | `The requested resource was not found.` | `/v1/authn-attempts`, `/v1/authn-lockouts` or `/v1/audit-log-entries` with a key that holds neither `admin:read` nor `admin`; `bindingGrants` with a key that does not reach `/v1/local-credentials`; `/v1/config/authn-lockout` with a key that does not hold `config` (step 5); `/v1/authn-lockouts/@find`, which does not exist (step 4) |
| `200` `null` | | `/v1/local-credentials/email=…` for an address no local credentials carry (step 1) |
| `200` `[]` | | Nobody tried to sign in under that name: look by `source` and period (step 3) |
| `200` `[]` | | `bindingGrants` under `users:read`: the list reads `[]` there, whatever links and codes the credentials hold. Read it with `admin:read` or `admin` |
| `200` `[]` | | A finder body whose filters are all `null`. Leave a member out when it has no value |
| `400` | `failed coercion`, `The input value was not a valid COS object key` | `participant` given as an external identifier: send the `key` (step 3) |
| `400` | `The period ends before it starts.` | `timestampTo` earlier than `timestampFrom` (step 3) |
| `200`, nothing changed | | `lift` or `revokeLinksAndCodes` sent with a key that holds `admin:read` only (steps 4 and 6) |
| `204`, no code | | `issueResetCode` sent with a key that holds `admin:read` only (step 6) |
| `409` | `The lockout is not active.` | `lift` on a lockout that has ended or was lifted (step 4) |
| `409` | `These credentials have no password. A reset code is for credentials that have one.` | `issueResetCode` for a user who was invited and never chose a password: issue an invitation code instead |

---

## Related

- [Sign-in and Audit](../reference/sign-in-and-audit.md) - The attempts, the lockouts, the lockout policy and the audit log, member by member
- [Credentials → The links and codes](../reference/credentials.md#the-links-and-codes) - What a grant reads, and [the refusals on local credentials](../reference/credentials.md#refusals-on-local-credentials)
- [Credentials → The two restricted twins](../reference/credentials.md#the-two-restricted-twins-integrationsread-and-adminread) - What `admin:read` reaches
- [Users → Deactivating a user](../reference/users.md#deactivating-a-user) - `inactive`, and what it does to the user's credentials
- [Provisioning Users and Access](provisioning-users.md) - Creating the user, the credentials and the keys
