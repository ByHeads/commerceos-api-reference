# Sync Webhooks

Sync webhooks are automated data synchronization tasks that pull data from the API, optionally transform it, and push it to an external endpoint. They support scheduling, retries, and post-sync mutations. A webhook with `receive` starts from its inbox in place of `in`: a sender pushes the data to a route of the webhook ([Receiving Deliveries (`receive`)](#receiving-deliveries-receive)).

---

## Table of Contents

1. [Overview](#overview)
2. [Resource & Endpoint](#resource--endpoint)
3. [Configuration Fields](#configuration-fields)
4. [URL Template Variables](#url-template-variables)
5. [Request Configuration](#request-configuration)
6. [Pagination (for `in` requests)](#pagination-for-in-requests)
7. [Receiving Deliveries (`receive`)](#receiving-deliveries-receive)
8. [Execution Flow](#execution-flow)
9. [Scheduling with `when`](#scheduling-with-when)
10. [Execution Semantics](#execution-semantics)
11. [System Configuration (`/v1/config/api`)](#system-configuration-v1configapi)
12. [Security & Safety](#security--safety)
13. [Examples](#examples-1)
14. [Troubleshooting](#troubleshooting-1)
15. [Related Documentation](#related-documentation)

---

## Overview

Use sync webhooks when you need to:
- **Push data to external systems** on a schedule (e.g., sync products to an external catalog)
- **Transform data** before sending using mapped types
- **Apply mutations** to synced objects after successful delivery
- **Retry failed deliveries** with configurable attempts

**Execution flow:**
1. **Pull** - Fetch data from the API using the `in` request configuration
2. **Map** - Optionally transform the response using a mapped type
3. **Push** - Send each item to the external endpoint defined in `out`
4. **Mutate** - Apply `then` actions: write back to the source objects, and/or write to other resources as side effects
5. **Reschedule** - If `repeat` is enabled, schedule the next run

---

## Resource & Endpoint

Sync webhooks are managed via the `/v1/sync-webhooks` collection. Use your tenant's `/api-docs` for the canonical endpoint list. The collection supports standard REST operations (GET, POST, PUT, PATCH, DELETE).

**Lookup by external identifier:**
```bash
GET /v1/sync-webhooks/com.example.hookId=product-sync
```

---

## Configuration Fields

### Core Fields

| Field | Type | Description |
|-------|------|-------------|
| `identifiers` | object | Common identifiers for the webhook (includes `key` and external IDs) |
| `name` | string | Human-readable name for the webhook |
| `description` | string | Description of what the webhook does |

### Input/Output Configuration

| Field | Type | Description |
|-------|------|-------------|
| `in` | request | The API request to fetch source data |
| `receive` | webhook receive | Deliveries pushed to the webhook, in place of `in`: see [Receiving Deliveries (`receive`)](#receiving-deliveries-receive). A webhook has `in` or `receive`, not both |
| `out` | request \| webhook output | The external delivery target. Either an HTTP request, written as `{ "http": { ... } }` with `method`/`url`/`auth`/`headers` inside it, or a direct SQL Server write via `{ "tds": { ... } }`. A request written flat, as `"out": {"method": …, "url": …}` without the `http` member, is accepted and not stored (`201` for a `POST` of one webhook, `200` for a `PUT` or for a list): the webhook reads back `"out": {"@type": "webhook output"}` and has no target. Use one or the other — specifying both `http` and `tds` is rejected on write. **TDS targets do not support [resume-from-failure](#resume-after-failure)**: the entire batch is re-sent on retry, so make sure the target schema is idempotent (e.g. use `MERGE` rather than blind `INSERT`s). |
| `map` | mapped type | Reference to a mapped type for data transformation |
| `then` | object | Actions to perform after successful sync. Keys in `then.set` that look like a resource path become side-effect writes against that resource; all other keys are written back onto the source object. See [`then.set` key routing](#thenset-key-routing). |

### Scheduling

| Field | Type | Description |
|-------|------|-------------|
| `when` | string or object | API request URL that returns a date-time for the next run, or an object of time-of-day windows (see [Time-of-day windows](#time-of-day-windows)). Re-read each time the webhook repeats or is unpaused; `"never"` or `null` pauses |
| `backoff` | boolean or object | Idle backoff for this webhook: `true` uses the API config's parameters, `false` turns it off here, an object of `after`, `factor` and `max` sets its own; absent follows `webhookIdleBackoffEnabled` on `/v1/config/api`. See [Idle backoff](#idle-backoff) |
| `repeat` | boolean | Whether to reschedule after each successful run |
| `lastWhen` | string or object (read-only) | The previous `when` value, a URL or an object of time-of-day windows, cached when `when` is changed or cleared due to errors. Used by [`reactivate`](#operator-methods). |
| `next` | date-time (read-only) | The next scheduled execution time |
| `last` | date-time (read-only) | The start of the most recent attempt, successful or not: a run sets it when it claims the webhook and again at its end. Not the same as `lastStart`, which moves only when a run succeeds. Do not use `last` as a delta lower bound |
| `lastStart` | date-time (read-only) | When the last successful run started fetching its `in` selection. Advances only on success — useful as the lower bound for delta queries (e.g. `{api/v1/context/webhook/lastStart}` in URL templates). |
| `lastFinished` | date-time (read-only) | When the last run finished, regardless of success. Pair with `lastStart` for run-window observability. |
| `lastSuccess` | date-time (read-only) | When the last successful run finished. Only advances on success — answers "when was this webhook last healthy?". |
| `lastFailed` | date-time (read-only) | When the last failed run finished. Only advances on failure. Pair with `lastSuccess` for at-a-glance health ("last error: 12 min ago"). |

### Retry Configuration

| Field | Type | Description |
|-------|------|-------------|
| `attempts` | number | Current retry count since last successful run |
| `maxAttempts` | number | How many retries a failed run gets: N allows N retries, N+1 runs. Without it there is no retry, and the first failure sets `when` to `"never"`. See [Task-scheduler retry](#task-scheduler-retry-whole-run) |
| `error` | string | Error message from the last failed attempt (system-managed but writable for manual clearing). Set while the webhook retries and when it has parked; cleared by the next success. Reads `Unreachable: <reason>` while a run that could not reach its target is re-run, which consumes no attempt (see [the unreachable-target retry](#task-scheduler-retry-whole-run)) |
| `errorDetails` | object | Diagnostic payload stored beside `error`, set whenever `error` is. Its `stage` names what failed. Not in the default read: ask with `~with(errorDetails)`. Cleared with `error`. See [What went wrong in a run](#what-went-wrong-in-a-run) |
| `lastError` | string (read-only) | "Message of the last failed run — the `error` text at the moment `lastFailed` was stamped. Survives later successful runs; pairs with `lastFailed`. Cleared by `reset` and `catchUp`." In the default read once a run has failed. Before that a plain `GET` leaves it out, and `~just(lastError)` reads `null` |

**Reading `error`.** An armed `when` with `error` set means the webhook is *retrying*, and the text is the last attempt's message; `when` of `"never"` with `error` set means it has *parked*. A later success clears `error` and `errorDetails`, and so do setting `when`, `runOnce` and `reactivate`; these leave `lastError` and `lastFailed`, which only `reset` and `catchUp` clear — so `lastFailed > lastSuccess` still says "the last run failed", and `lastError` says why even after the webhook has recovered. `~where(when=never,error)` selects the parked ones only. A transient conflict with another write (retried after 10 s) stamps `error`, `lastError` and `lastFailed` too, so a later transient text can overwrite an earlier `400` text in `lastError`.

These are the only per-webhook retry controls; `backoff` paces an idle webhook and is not one of them (see [Idle backoff](#idle-backoff)). The retry *timings* — the per-request stale-snapshot budget, the concurrency window, and the recovery cadence — are tenant-wide on the `API config` singleton; see [System Configuration](#system-configuration-v1configapi).

### Security & Logging

| Field | Type | Description |
|-------|------|-------------|
| `oauth2Client` | object | The OAuth2 client this webhook authenticates as for internal API calls. Its `node` (tenant) and `scopes` define the identity and authorization used when resolving `in` URLs and `then.set` mutations. Required for every webhook, one whose `in` and `out` are both addresses outside the API included: without it the webhook is not scheduled and a run started by hand sends nothing. See [Authorized Scopes](#authorized-scopes) |
| `verboseLogging` | boolean | Enable detailed logging for debugging |

### Configuration for a webhook: config panels

A webhook's configuration — API keys, passwords, signing secrets, base URLs, tenant codes, page sizes — lives in a **config panel**: a named configuration document an administrator creates under `/v1/config-panels` with a type schema and the values that fit it, which the back office renders as a form. The webhook reads the panel through `/v1/context/<panel>` with its `oauth2Client`'s scopes, as any integration does. The route, the scopes and the placeholder are in [Working with the Configuration Store](working-with/configuration-store.md); the administrator's routes are in [Configuration examples → Config Panels](../guide/examples/configuration.md#config-panels).

There are no `secrets` or `variables` members on a sync webhook. A write that names either answers `200` and stores nothing — the member is undeclared and dropped, as any undeclared member is — so a body that still carries them loses its values silently. Put them in a panel.

One panel for a webhook, created once by an administrator (`config` scope):

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/config-panels" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"name": "com.example.vendor"},
    "title": {"en-US": "Vendor sync"},
    "schema": {
      "vendor configuration": {
        "description": "What the vendor sync needs.",
        "members": {
          "apiKey":     {"type": "secret", "description": "The vendor API key.", "requiredOnCreate": true},
          "tenantCode": {"type": "string", "description": "Our tenant at the vendor."},
          "pageSize":   {"type": "number", "description": "Items per page."}
        }
      }
    },
    "configurationType": "vendor configuration",
    "configuration": {"apiKey": "vk-live-…", "tenantCode": "ACME", "pageSize": 100}
  }]'
```

Then grant the webhook's `oauth2Client` the panel's scope, `com.example.vendor:read` (or `:write` when a `then.set` must write to it). The webhook reaches the panel in three ways:

| Where | Form | What it reads |
|---|---|---|
| A URL template (`in.url`, `out.http.url`), a `resolveBody` selector, a `then.set` target | `{com.example.vendor/tenantCode}` — shorthand for `{api/v1/context/com.example.vendor/tenantCode}`, the panel's route | The member's value, URL-encoded in a URL. A member that is not set, or a panel the client's scopes do not reach, resolves to the text `null`. A panel that does not exist, under a client with `admin` or `admin:read` (a scope that reads every panel), fails the run with `Error while executing: The requested resource was not found.`; `{com.example.vendor/tenantCode!}` is **strict**: a member that resolves to nothing fails the run. The webhook's `error` then reads `Error while executing: The request was invalid and could not be processed.` and does not name the placeholder; the same placeholder in the path of a request answers `400` with `details` `Placeholder {com.example.vendor/tenantCode} resolved to nothing (strict)`, which is the way to find out which one it is |
| A credential: `auth.authorizationHeader`, a `customHeader` value, `auth.basic.username` / `password`, `auth.clientCredentials.client_secret`, `auth.sign.secret`, `receive.pathToken`, `receive.verification.secret` | `com.example.vendor/apiKey` — the bare `<panel>/<member>` form, no braces | The member's value at run time. `authorizationHeader`, a `customHeader` value, `password` and `client_secret` read back `********`, whatever they name. `username`, a `sign.secret` that is a reference, `receive.pathToken` and `receive.verification.secret` read back as written |
| The credential members above, **in clear** | — | The webhook's client must hold `<panel>:read`, `<panel>:write` or `admin`. For `receive.pathToken` and `receive.verification.secret` it must be `<panel>:read` or `<panel>:write`: `admin` does not read them for the route. A client that reaches the panel only through `admin:read` sees `********`, and the run **stops with a configuration error** naming the scopes that read in clear — `Config panel credential is masked: the webhook's client reads the panel through admin:read; give it <panel>:read or admin` — rather than sending the mask as a credential. A client with no scope on the panel stops with `Config panel credential is missing or not a string` |

A placeholder in a URL template is not guarded the same way: under `admin:read` alone it interpolates `********`. Give the webhook's client the panel's own scope.

The three auth shapes with a panel member, and the signing secret:

```json
{
  "auth": {
    "authorizationHeader": "com.example.vendor/bearerToken"
  }
}
```
```json
{
  "auth": {
    "customHeader": { "X-API-Key": "com.example.vendor/apiKey" }
  }
}
```
```json
{
  "auth": {
    "basic": { "username": "com.example.vendor/user", "password": "com.example.vendor/password" },
    "sign": { "scheme": "standard-webhooks", "secret": "com.example.vendor/signingSecret" }
  }
}
```

`sign.secret`'s own description: "The signing key. Name a config panel member (`com.partner.configuration/signingSecret`) so the key stays vault-encrypted and masked; the webhook's client must hold the panel's scope. Any other value is used as the key itself, and reads back as `********`." The same holds for every credential member: a value that is not a `<panel>/<member>` reference is used literally. A `sign.secret` that is a reference reads back as written (`"secret": "com.example.vendor/signingSecret"`), and one written as the key itself reads `********`. `basic.username` reads back as written whatever it holds. `receive.pathToken` and `receive.verification.secret` read back as written too, and they are references always: a value of another shape answers `400`. `authorizationHeader`, a `customHeader` value, `password` and `client_secret` read `********` either way — see [What a read shows of a secret](#what-a-read-shows-of-a-secret). That is the read of `in` and `out`: a `customHeader` on an `out` is printed in `errorDetails` after a failed call, in clear unless its name is one that is redacted there, and `X-API-Key` is not ([which names](#what-errordetails-shows-of-a-header)).

> **Panel members are typed, and the type is checked where the value is used.** A credential must resolve to a string — a `number` member in `authorizationHeader` is a configuration error at run time, not at write. Declare credentials as `secret`, everything else by its type, and keep a `requiredOnCreate` on what the webhook cannot run without, so the administrator's form will not save a panel that would stop the webhook.

### Operator Methods

The webhook resource exposes a few operator methods callable via POST against the resource (or as method-form PATCHes — see your tenant's `/api-docs`). A `POST` to a method needs a body, `true` for one; without a body it answers `400` `no request body`:

| Method | Effect |
|--------|--------|
| `runOnce` | Trigger a one-shot run. Pass `true` to schedule it 3 to 5 s from now, or a number `N` to schedule it `N` seconds from now; a negative number is taken as "now". The run itself starts when the scheduler next looks, a few seconds after `next`. In the answer of the `PATCH` itself `next` reads the moment of the write (or `null`), not the scheduled instant: read the webhook again. A failed `runOnce` run on a paused webhook (`"when": "never"`) is not retried, whatever `maxAttempts` says: retries need an armed `when`. |
| `reactivate` | Reactivate a paused or errored webhook by restoring its previous schedule from `lastWhen`. Clears `error` and resets `attempts` to 0. It takes an object: `{"reactivate": {}}`. `{"reactivate": true}` answers `400` `failed coercion`. |
| `reset` | Clear all `last*` timestamps (`last`, `lastStart`, `lastFinished`, `lastSuccess`, `lastFailed`) and `lastError`. The next run starts as a first run does, with `lastStart` `null`. That is not a full sync for a selection on the API's own `/after/` routes: an `in.url` on `/after/{api/v1/context/webhook/lastStart}` selects nothing while `lastStart` is `null`, and the run sets `lastStart` and sends nothing. Load what is older another way; see [Pulling Changes Without Losing Any](../guide/pulling-changes.md#step-8--the-first-run-sends-nothing). |
| `catchUp` | Mark the webhook as if it had just completed a successful run. Sets `last`, `lastStart`, `lastFinished`, and `lastSuccess` to *now*; clears `error`, `attempts`, `lastFailed` and `lastError`. Use this to activate a webhook on a system with existing historical data without replaying that history. Inverse of `reset`. `"catchUp": "<date-time>"` sets the four to that moment instead of now: the way to start a delta pull from a known boundary. A text that is no date, or a moment in the future, answers `400`. |
| `clearProgress` | Clear any pending resume snapshot in `resumeState`, so the next run starts from page 1. See [Resume After Failure](#resume-after-failure). |
| `abort` | Stop the run that is executing **right now**. Rejected with `400` when no run is in flight — to stop *future* runs, pause the webhook instead. Cancellation is cooperative: the run can go on for up to half a minute, and a run that ends before it has noticed the request ends as a success. An aborted run does not count as a failure. See [Aborting a Run in Progress](#aborting-a-run-in-progress). |

`runOnce`, `reactivate`, `reset` and `catchUp` also reset `idleRuns` to 0, so a webhook stretched by [idle backoff](#idle-backoff) returns to its configured interval.

```bash
# Run immediately (well, 3 to 5 s from now).
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=my-webhook" \
  -H "Content-Type: application/json" \
  -d '{"runOnce": true}'

# Run 60 seconds from now.
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=my-webhook" \
  -H "Content-Type: application/json" \
  -d '{"runOnce": 60}'

# Stop the run that is currently executing.
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=my-webhook" \
  -H "Content-Type: application/json" \
  -d '{"abort": true}'
```

### Sync-State Fields

| Field | Type | Description |
|-------|------|-------------|
| `resumeState` | object (read-only) | The pending resume snapshot, if any. Empty when there's no interrupted run to resume — i.e. either the webhook hasn't run, the last run completed cleanly, or its `out` request isn't marked `idempotent`. When present, contains the strategy that was active and the saved continuation token (`cursor` resolved request fragments, or `linkHeader` / `nextUrl` URL). Use it to diagnose stalled paginated runs; clear with `clearProgress` to force a full restart. See [Resume After Failure](#resume-after-failure). |
| `inFlightSince` | date-time (read-only) | When the currently-running run claimed the webhook, or empty when no run is in flight. Refreshed as a heartbeat while the run proceeds, so it is the best "is this webhook alive right now?" signal — unlike `last`, which records the *start* of the last attempt and never advances mid-run. Unaffected by `reset` and `catchUp`. How long a stale value keeps the slot locked is governed by `webhookInFlightWindowMs`; see [System Configuration](#system-configuration-v1configapi). |
| `abortRequestedAt` | date-time (read-only) | When an operator last requested an [`abort`](#aborting-a-run-in-progress), or empty when there is no pending request. A non-empty value means the abort has been recorded but the run has not yet reached the checkpoint where it stops. Consumed (cleared) when the targeted run ends, or when a fresh run claims the slot — so a request can never spill over and cancel a later run. |
| `idleRuns` | number (read-only) | Consecutive successful runs that found nothing to process, which [idle backoff](#idle-backoff) works from. A run that finds something, `runOnce`, `reactivate`, `reset`, `catchUp` and a new `when` reset it to 0. |

---

## URL Template Variables

The `in.url`, `out.http.url`, and `resolveBody` selectors support template variables resolved against API resources at run time. Use the `{path}` syntax with `/` as the path separator.

**Per-item variables (in `out` requests):** resolved against the unmapped output item.

```
"url": "https://api.vendor.example.com/products/{identifiers/com.example.sku}"
```

**Global virtual paths:**

| Path | Resolves to |
|------|-------------|
| `{api/v1/uuid}` | A random identifier of 32 hexadecimal characters, a UUID written without hyphens. Append `/..N` for the first N characters (`{api/v1/uuid/..8}`). |
| `{api/v1/now}` | The current ISO timestamp. |

**Webhook-context variables** (during execution, the running webhook is reachable via the `api/v1/context/webhook/` path):

| Path | Resolves to |
|------|-------------|
| `{api/v1/context/webhook/lastStart}` | The start time of the previous successful run. Recommended lower bound for delta sync. |
| `{api/v1/context/webhook/last}` | The start of the most recent attempt, successful or not. A delta selection on it skips what a failed run did not send: use `lastStart`. |
| `{api/v1/context/webhook/lastFinished}` | When the previous run finished, regardless of outcome. |
| `{api/v1/context/webhook/lastSuccess}` | When the previous successful run finished. |
| `{api/v1/context/webhook/lastFailed}` | When the previous failed run finished. |
| `{api/v1/context/webhook/name}` | The webhook's `name`. |
| `{api/v1/context/webhook/attempts}` | The current attempt count. |

A webhook-context variable resolves only when the webhook's `oauth2Client` holds one of these scopes: `me`, `admin:read`, `admin`, or the scope of a config panel or of a key-value store (`<name>:read` or `<name>:write`). Under a client with none of them (`orders.sales:read` alone or with `advanced`, `config`, `users:read`, `integrations`, `integrations:read`), `{api/v1/context/webhook/lastStart}` and `{api/v1/context/webhook/name}` resolve to the text `null`: an `in.url` of `api/v1/trade-orders/after/{api/v1/context/webhook/lastStart}` then reads `/after/null`, which selects nothing, and every run succeeds and sends nothing, with `error` `null` and `lastStart` moving on. Before the first run `lastStart` is `null` under any client, so a first run on an `/after/` route selects nothing either. [Pulling Changes Without Losing Any](../guide/pulling-changes.md#step-7--the-same-pull-as-a-sync-webhook) shows both.

**Config panel members:**

| Path | Resolves to |
|------|-------------|
| `{<panel>/<member>}` | The value of a config panel member, read under the webhook's client's scopes — `{com.example.vendor/tenantCode}`. Shorthand for `{api/v1/context/<panel>/<member>}`, the panel's route under `/v1/context`; there is no `/configuration/` segment. A member that is not set, or a panel the scopes do not reach, resolves to the text `null`. A panel that does not exist fails the run under `admin` or `admin:read`, with `error` `Error while executing: The requested resource was not found.`, and resolves to `null` under a client with no scope on panels; a `secret` member under `admin:read` alone resolves to `********`. |
| `{<panel>/<member>!}` | The same, **strict**: a member that resolves to nothing fails the run. The webhook's `error` then reads `Error while executing: The request was invalid and could not be processed.` and does not name the placeholder; the same placeholder in the path of a request answers `400` with `details` `Placeholder {<panel>/<member>} resolved to nothing (strict)`, which is the way to find out which one it is. Use it for anything the request cannot do without. |

Values are URL-encoded automatically. `%7B…%7D` is accepted for `{…}`. See [Configuration for a webhook](#configuration-for-a-webhook-config-panels).

> **Delta sync pattern.** Combine `{api/v1/context/webhook/lastStart}` with a server-side filter to fetch only items modified since the last successful run: `https://api.vendor.example.com/products?modifiedSince={api/v1/context/webhook/lastStart}`. `lastStart` is the canonical delta-sync lower bound. `last` is the start of the most recent attempt, failed ones included, so a delta selection on `{api/v1/context/webhook/last}` skips what a failed run did not send. On the first run `lastStart` is `null`, and the placeholder is sent as the text `null`: the request reads `…?modifiedSince=null`. Design the upstream query so that `null` behaves as "fetch everything", or set the boundary first with `catchUp`.

> **Query from `lastStart` minus an overlap, and deduplicate.** `lastStart` is the time the last successful run started fetching its `in` selection. A record carries the start of the transaction that wrote it and becomes readable only after that transaction has committed, so a delta query from exactly `lastStart` misses, for good, every record whose transaction began before the run and committed after it. Subtract an overlap that covers the server's longest transaction (60 s is a safe default) and deduplicate by `identifiers/key`. The same holds for an `in` selection on the API's own `/after/` routes — see [Operators → Polling efficiently](operators.md#polling-efficiently).

---

## Request Configuration

`in` and `out.http` are request objects with the following structure:

```json
{
  "method": "POST",
  "url": "https://api.example.com/receive",
  "auth": { ... },
  "headers": { ... },
  "body": { ... }
}
```

### Request Fields

| Field | Type | Description |
|-------|------|-------------|
| `method` | string | HTTP method. Not used by an internal `in` (a `url` that starts `api/v1/`). On an external `in` it defaults to `GET`. On `out.http` it defaults to `PUT` for an internal target and `POST` for an external one |
| `url` | string | Target URL: an API path (`api/v1/…`) or an external URL, on `in` and on `out.http` alike. Supports `{path}` template variables resolved per item against the unmapped output, the global virtual paths and the webhook context — and "a config panel member can be injected with the bare `{com.partner.panel/member}` shorthand, which expands to `api/v1/context/com.partner.panel/member`, the panel's route under `/v1/context`". See [URL Template Variables](#url-template-variables) |
| `auth` | object | Authentication configuration, its `sign` included. Used on `out.http` and on an external `in`; not used by an internal `in` |
| `headers` | object | Additional HTTP headers. Used on `out.http` and on an external `in`; not used by an internal `in` |
| `body` | object | On an external `in`: the body of the request, with `resolveBody` (see [Pagination](#pagination-for-in-requests)). **Ignored** on `out.http`, which always sends the mapped item as the body |
| `wrapBody` | string | Optional. Set to `"array"` to wrap a non-array request body in a single-element JSON array immediately before the request is sent. Honored on **both** `in` and `out.http`. See [Request Body Wrapping](#request-body-wrapping). |
| `fail` | object | Optional per-item failure policy. Honored only on `out.http`. Maps HTTP status codes (`"404"`) or class wildcards (`"4xx"`, `"5xx"`) to `"skip"`, `"stop"` or `"success"`. See [Request Failure Policy](#request-failure-policy). |

**Notes:**
- **An internal `in` uses only `url`** — a `url` that starts `api/v1/` is read inside the API, and `method`, `auth`, `headers` and `body` are not used. An external `in` uses `method` (default `GET`), `auth` (its `sign` included), `headers`, `body` and `resolveBody`
- **`out.http.body` is ignored** — the payload is always the mapped (or unmapped) item JSON
- **Content-Type defaults to `application/json`** — but `out.http.headers["Content-Type"]` can override it (custom headers are merged after the default)
- **`fail` is honored only on `out.http`** — ignored on the `in` request and on `out.tds` targets
- **`then.set` alone needs `"out": null`** — for a mutation-only webhook write `"out": null`, or an `out.http` without `url`: `then.set` then runs for each item. When the `out` member is left out of the write altogether, the run logs `'out' has no http or tds target configured. Nothing to send.` and `then.set` does not run. A webhook written without `out` and one written with `"out": null` both read back `"out": null`, and the run without `out` ends as a success (`lastSuccess` set, `error` `null`): nothing tells the writer that `then.set` did not run. Check the record the `then.set` was to change
- **`then.set` keys are routed by shape** — resource-path keys write to other resources, everything else writes back to the source object. See [`then.set` key routing](#thenset-key-routing).

### Request Body Wrapping

Some target APIs require an array envelope around the request body even when sending a single item. Set `wrapBody: "array"` on the request to have the webhook wrap the body in a single-element JSON array immediately before sending.

- **Only value supported:** `"array"`. Omitting `wrapBody` (or setting any other value) leaves the body unchanged.
- **Idempotent.** A body that is already a JSON array (or absent/null) is sent unchanged. Setting `wrapBody: "array"` twice — or on an already-array body — is a no-op; the wrap happens at most once.
- **Scope.** Honored uniformly on:
  - The `in` request body — both `body` and `resolveBody` participate. For paginated `in` requests, pagination body-overrides are shallow-merged first and the merged object is then wrapped.
  - The `out.http` request body — the mapped output (or `resolveBody`) is wrapped before delivery. Applies to both internal `api/v1/...` targets and external HTTP targets.

**Example — `out` delivering single items in an array envelope:**

```json
{
  "out": {
    "http": {
      "method": "POST",
      "url": "https://api.example.com/v1/products/import",
      "wrapBody": "array"
    }
  }
}
```

Each mapped product `{ "sku": "X", "name": "..." }` is POSTed as `[{ "sku": "X", "name": "..." }]`.

**Example — `in` POST-search whose endpoint requires an array body:**

```json
{
  "in": {
    "method": "POST",
    "url": "https://api.example.com/v1/search",
    "body": { "query": "active" },
    "wrapBody": "array"
  }
}
```

The fetch is sent with body `[{ "query": "active" }]`.

### Request Failure Policy

By default, any 4xx or 5xx response from the `out.http` target aborts the entire webhook run — the failing item and every remaining item in the batch are left undelivered, and the task scheduler retries the whole run (see [Retries & Failure Handling](#retries--failure-handling)). Some integrations need to tolerate specific statuses instead — e.g. a `404` on a target where the upstream resource has been removed should typically be skipped, not abort the rest of the batch.

Set `fail` on the `out.http` request to declare what a status does: skip the item, stop the run, or count as an answer:

```json
{
  "out": {
    "http": {
      "method": "PUT",
      "url": "https://api.example.com/v1/products/{identifiers/com.example.sku}",
      "fail": { "404": "skip", "4xx": "stop", "5xx": "stop" }
    }
  }
}
```

**Keys** are either an exact HTTP status code as a string (e.g. `"404"`, `"409"`, `"503"`) or a status-class wildcard (`"4xx"`, `"5xx"`, lowercase).

**Values** are one of:

| Value | Behavior |
|-------|-----------|
| `"skip"` | Log the failure and continue with the next item. The failed item is **not** delivered, and its `then.set` is **not** applied. |
| `"stop"` | Abort the whole webhook run. This is the default. |
| `"success"` | Treat the status as a final answer. `then.set` runs exactly as after a `2xx`, with the parsed error body as the response, and the run goes on to the next item. |

**Precedence.** An exact status code wins over a wildcard. Any status not matched by an exact key or a wildcard key defaults to `"stop"`. Omitting `fail` entirely ⇒ every 4xx/5xx stops (the unchanged default, equivalent to `{ "4xx": "stop", "5xx": "stop" }`).

**Scope and limits:**

- **`out.http` only.** Set on the `in` request or on `out.tds`, `fail` is ignored.
- **Network-level failures always stop the run.** Connection refused, DNS resolution failures, request timeouts — anything that prevents an HTTP response from coming back — abort the run regardless of `fail`. The policy is about HTTP status codes, not transport errors. For a scheduled run, the aborted run is re-run on `webhookUnreachableRetryMs` without consuming an attempt; see [the unreachable-target retry](#task-scheduler-retry-whole-run). On a [receive webhook](#receiving-deliveries-receive) it counts as a failed attempt of the delivery.
- **`fail` does not apply to `out.tds`.** An item that fails does not stop the items after it: they are still written, and the run then fails with `TDS: <n>/<m> items failed`. The retry sends the whole batch again, which is why the target must be idempotent.
- **401 refresh runs first.** For auth schemes that cache credentials (e.g. [`clientCredentials`](#authentication-options), [`customSignin`](#authentication-options)), a `401` first triggers a one-shot credential refresh + retry. `fail` is only consulted if the *retried* response is still an error.

**Example — best-effort delivery (skip all client errors, stop on server errors):**

```json
{
  "out": {
    "http": {
      "method": "POST",
      "url": "https://api.example.com/v1/ingest",
      "fail": { "4xx": "skip", "5xx": "stop" }
    }
  }
}
```

> **Skipped items don't get `then.set` applied.** If `then.set` is what marks items as synced, a skipped delivery means the source object will be picked up again by the next run's `in` query. Scope the `in` query so items that will be skipped (e.g. a deleted-upstream 404) are also filtered out of future runs, or accept that they re-appear and re-skip on each run.

### Authentication Options

Every credential value below may be written literally or as a reference to a config panel member, `<panel>/<member>` — the recommended form for anything secret, since the secret then stays in the panel. See [Configuration for a webhook](#configuration-for-a-webhook-config-panels) for the scopes the webhook's client needs.

One method is applied to a request. With several set, the first of `basic`, `clientCredentials`, `customSignin`, `authorizationHeader`, `customHeader` is used and the others are not sent. `sign` is separate and always applied.

**Basic Authentication:**
```json
{
  "auth": {
    "basic": {
      "username": "user",
      "password": "com.example.vendor/password"
    }
  }
}
```

Basic auth needs a non-empty `password`. With an empty or missing one the run stops before the request with `Invalid configuration for basic auth. Missing password.` For a provider that takes a key as the user name with no password, send the header itself with `authorizationHeader`.

**OAuth 2.0 Client Credentials:**
```json
{
  "auth": {
    "clientCredentials": {
      "tokenUrl": "https://auth.example.com/oauth/token",
      "client_id": "your-client-id",
      "client_secret": "com.example.vendor/clientSecret",
      "scope": "write:data"
    }
  }
}
```

A run needs all four: `tokenUrl`, `client_id`, `client_secret` and `scope`. Without `scope` the run stops with a configuration error, although the schema shows `scope` as optional. The token request is a form post.

**Token caching:** Access tokens are cached per `out.http.url` and automatically reused until 90 seconds before expiration. This avoids redundant token requests when the webhook processes multiple items or runs frequently.

**Authorization Header:**
```json
{
  "auth": {
    "authorizationHeader": "com.example.vendor/bearerToken"
  }
}
```

The member holds the whole header value, `Bearer …` included.

**Custom Header:**
```json
{
  "auth": {
    "customHeader": {
      "X-API-Key": "com.example.vendor/apiKey"
    }
  }
}
```

A header named `X-API-Key` on an `out` reads in clear in `errorDetails.requestHeaders` after a failed call, with the key the reference resolved to: see [What `errorDetails` shows of a header](#what-errordetails-shows-of-a-header) for the names that read `[redacted]` there.

<a id="request-signing"></a>
**Request signing** (Standard Webhooks), composable with any of the above:
```json
{
  "auth": {
    "sign": {
      "scheme": "standard-webhooks",
      "secret": "com.example.vendor/signingSecret"
    }
  }
}
```

Every request is stamped with `webhook-id`, `webhook-timestamp` and `webhook-signature` (`v1,<base64(HMAC-SHA256(key, "{id}.{timestamp}.{body}"))>`) over the exact serialized body; the key is the `whsec_`-prefixed base64 secret decoded to bytes, or the raw bytes of any other secret string. Only `standard-webhooks` is supported.

**Custom Signin (vendor-specific handshake):**

Use `customSignin` when the vendor requires a signin handshake that returns credentials to be replayed on subsequent requests — e.g. a token endpoint that returns an access token plus a TTL, or a non-OAuth login that returns a session key. The webhook performs the signin request, evaluates the `scheme` expressions against the JSON response, then writes the resulting `Authorization` header on every subsequent request to `out.http.url` (or `in.url`).

```json
{
  "auth": {
    "customSignin": {
      "method": "POST",
      "signinUrl": "https://api.example.com/oauth/token",
      "body": { "username": "...", "password": "..." },
      "scheme": { "bearer": "accessToken" },
      "tokenExpirationSeconds": "expiresIn"
    }
  }
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `method` | yes | HTTP method for the signin request (e.g. `GET`, `POST`, `PUT`). |
| `signinUrl` | yes | The signin endpoint URL. |
| `headers` | no | Headers sent with the signin request. |
| `body` | no | Request body sent with the signin request, always as JSON: the member is serialized as JSON, and the content type is `application/json` unless `headers` overrides the header. A text goes out as a JSON string in double quotes, under whatever content type `headers` names, so a form-encoded signin cannot be expressed with `customSignin`. For an OAuth2 token endpoint use `clientCredentials`, which posts a form. |
| `scheme` | yes | How to format the response into the outgoing `Authorization` header — see below. |
| `tokenExpirationSeconds` | no | Expression evaluated against the signin response for the cache TTL (in seconds). Defaults to **3600** when omitted or when the expression doesn't resolve to a positive number. |

**`scheme` variants — exactly one must be set:**

| Variant | Outgoing header | Use when |
|---------|-----------------|----------|
| `scheme.bearer: "<expression>"` | `Authorization: Bearer <resolved>` | The vendor returns a token that should ride on a bearer header. |
| `scheme.basic: { user: "<expression>", password: "<expression>" }` | `Authorization: Basic <base64(user:password)>` | The vendor expects the dynamically-fetched credential on a Basic header — e.g. the token as the password with a fixed username. |

Setting neither (or both) is rejected at execution time.

**Expression mini-language.** Each expression slot in `scheme` and `tokenExpirationSeconds` is evaluated against the **signin response JSON** using the same path syntax as `resultSelector`:

| Expression | Resolves to |
|------------|-------------|
| `accessToken` | The top-level `accessToken` field of the response. |
| `data/token` | Nested path: `response.data.token`. |
| `'0'` (single-quoted) | The literal string `"0"`. |
| `'7200'` | The literal string `"7200"` (used in `tokenExpirationSeconds` for a fixed TTL). |

If an expression fails to resolve, the webhook records an error and the run stops.

**Example — token as the Basic password, literal `"0"` as the username:**

Some vendors (e.g. Tripletex) issue a session token via a signin endpoint and expect it as the password on a Basic header, with a fixed username (often `"0"`). The signin response carries the token at `value/token`:

```json
{
  "auth": {
    "customSignin": {
      "method": "PUT",
      "signinUrl": "https://api.tripletex.io/v2/token/session/:create?consumerToken={com.example.vendor/consumerToken}&employeeToken={com.example.vendor/employeeToken}&expirationDate=...",
      "scheme": {
        "basic": {
          "user": "'0'",
          "password": "value/token"
        }
      },
      "tokenExpirationSeconds": "'3600'"
    }
  }
}
```

The two tokens are placeholders, so a read of the webhook shows the placeholders; they read resolved in `error` while the address cannot be reached (below).

Given a response of `{ "value": { "token": "abc123", ... } }`, the webhook resolves `user` to `"0"` (literal) and `password` to `"abc123"` (path lookup), then sends `Authorization: Basic <base64("0:abc123")>` on every subsequent request.

`signinUrl` reads as written, to every key that reads the webhook: a read masks the values in `customSignin.headers` and `customSignin.body`, and not the address. Write a token the address carries as a config panel placeholder, `{<panel>/<member>}`, as above: the placeholder resolves when the signin request is sent, under the scopes of the webhook's client, and a read of `out` shows the placeholder. A placeholder keeps the token out of that read, and not out of `error` and `errorDetails.url`: while the address cannot be reached (a refused connection, a DNS miss, a timeout, a reset), both hold the whole address with every placeholder resolved, `Unreachable: Connection refused when contacting signin endpoint 'https://…?consumerToken=<the token>&…'`, and `error` is in a plain read of the webhook. A signin that answers a status prints no address. Where the vendor takes the token in a header or in the body, write it in `customSignin.headers` or `customSignin.body`. `scheme.basic.password` reads `********` although it holds an expression and no secret; the mask goes by the member's name.

**Token caching.** The full `Authorization` header value (`Bearer ...` or `Basic ...`) is cached per `out.http.url` for `tokenExpirationSeconds` seconds (default 3600). The cache is invalidated on a 401 from the target — a fresh signin handshake runs and the next request is retried with the new header.

---

## Pagination (for `in` requests)

External APIs typically split large collections across many HTTP responses. Configure pagination on the `in` request and the webhook will follow the chain page by page, mapping and pushing items as it goes — so progress is visible after each page rather than after the whole sync.

> Pagination is configured under `in.pagination`. It is **only honored on `in` requests**; setting it on `out` has no effect.

### Choose a strategy

| Strategy     | When to use it                                           | Typical APIs                              |
|--------------|----------------------------------------------------------|-------------------------------------------|
| `cursor`     | Response carries an opaque cursor (token / last item ID) | Stripe, Square, HubSpot                   |
| `nextUrl`    | Response body contains a full URL for the next page      | Salesforce, Dynamics 365 BC (OData)       |
| `linkHeader` | Server returns RFC 8288 `Link` header with `rel="next"`  | Shopify REST, GitHub REST, WooCommerce    |
| `pageNumber` | Client increments a page counter (`?page=1`, `?page=2`)  | Fortnox, Visma eAccounting, WooCommerce, Xero |
| `offset`     | Client increments a row offset by page size              | QuickBooks Online, NetSuite               |

Place **one** of these keys on `in.pagination`. With several, the write is accepted and the run uses the first of `cursor`, `nextUrl`, `linkHeader`, `pageNumber`, `offset`; the others are ignored without a message.

```jsonc
{
  "in": {
    "url": "https://api.example.com/items",
    "resultSelector": "data",
    "pagination": {
      "cursor": { /* strategy-specific config */ }
    }
  }
}
```

### Common fields

Every strategy supports the same set of common fields (in addition to its strategy-specific fields):

| Field        | Type      | Description |
|--------------|-----------|-------------|
| `parameters` | object    | Key-value pairs sent as query string parameters. See [Parameter value types](#parameter-value-types) below. |
| `headers`    | object    | Key-value pairs sent as HTTP headers. Same value types as `parameters`. |
| `body`       | object    | Key-value pairs shallow-merged into the request body each page. Same value types as `parameters`. Use this for POST-based search APIs. |
| `maxPages`   | number    | Safety cap on the number of pages fetched. **Default: 500.** |
| `maxItems`   | number    | Stop after accumulating this many items across all pages. |
| `delayMs`    | number    | Milliseconds to wait between page fetches. **Default: 0.** Use to respect rate limits. |
| `while`      | string    | Predicate expression evaluated against each page response; pagination continues while this resolves to a truthy value. See [The `while` expression](#the-while-expression). |

Strategy-specific fields:

| Field         | Strategy                | Description |
|---------------|-------------------------|-------------|
| `selector`    | `nextUrl`               | **Required.** Path in the response body to the next-page URL (e.g., `nextRecordsUrl`, `@odata.nextLink`). |
| `rel`         | `linkHeader`            | Link relation to follow. **Default: `"next"`.** |
| `stableOrder` | `pageNumber`, `offset`  | Opt in to [resume-from-failure](#resume-after-failure) on positional strategies. **Default: `false`.** Asserts that already-paginated pages stay frozen across attempts — see the [`stableOrder` contract](#the-stableorder-contract) before enabling. Ignored on `cursor` / `linkHeader` / `nextUrl` (their resume identity is intrinsic to the server-issued continuation token). |

### Parameter value types

Each entry in `parameters`, `headers`, and `body` accepts one of three value shapes:

| Value form                   | Example                                  | Behavior                                                                                                                                 |
|------------------------------|------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------|
| **Number** (literal)         | `"limit": 100`                           | Sent as-is on **every** page request.                                                                                                    |
| **String** (resolver)        | `"starting_after": "data~last/id"`       | Skipped on the first request (no previous response). On subsequent requests, evaluated against the previous page response. If it resolves to `null`/`undefined`, pagination stops. |
| **Object** (counter)         | `"page": { "from": 1, "step": 1 }`       | Auto-incrementing counter. Sent on **every** request, starting at `from`, advancing by `step` (default `1`) after each page.             |

**Parameters vs body — first-request scope:**
- For `nextUrl` and `linkHeader` strategies, `parameters` are sent on the **first** request only — subsequent requests follow the URL returned by the response/header (which already encodes the right params).
- `body` fields are sent on **every** page request for all strategies.

### Resolver and predicate syntax

Resolver expressions in `parameters` / `headers` / `body` and the `while` predicate use the same path syntax as `resultSelector`. A few notes:

- `/` separates path segments: `paging/next/after` walks `response.paging.next.after`.
- `~last` and `~first` pick the last/first element of an array: `data~last/id` resolves to the `id` of the last item in `data`.
- `length` returns array length: `Articles/length` resolves to the size of the `Articles` array.
- The expression is evaluated against the **full response body**, **before** `resultSelector` is applied — cursors and stop signals are usually siblings of the items array, not inside it.

### The `while` expression

`while` continues paging while a predicate is truthy on each page response. The predicate grammar:

| Form                          | Meaning                                  |
|-------------------------------|------------------------------------------|
| `path`                        | Truthy at `path`                         |
| `!path`                       | Falsy at `path` (e.g., `!done`)          |
| `path=value`, `path!=value`   | Equality / inequality                    |
| `path>value`, `path>=value`   | Numeric / lexicographic comparison       |
| `path<value`, `path<=value`   | Numeric / lexicographic comparison       |

**Examples:**
- `has_more` — continue while `response.has_more` is truthy.
- `!done` — continue while `response.done` is falsy (Salesforce inverts).
- `Articles/length>=500` — continue while the page returned at least 500 items (heuristic: a "full" page suggests more).
- `paging/next/after` — continue while a next-cursor field is present (truthy).

> **Operator placement.** The operator may follow the path directly or after a `/`: `Articles/length>=500` and `Articles/length/>=500` both work.

### Stop conditions

Pagination stops as soon as **any** of the following becomes true (checked after each page):

1. `maxPages` reached.
2. `maxItems` reached (accumulated count ≥ `maxItems`).
3. **Strategy signal:**
   - `cursor` — a string resolver in `parameters` resolved to `null` / `undefined`.
   - `nextUrl` — `selector` resolved to `null` / `undefined` / empty.
   - `linkHeader` — no link with the configured `rel` was returned.
   - `pageNumber` / `offset` — no inherent stop signal; rely on `while` or an empty page.
4. `while` resolved to a falsy value.
5. The page returned **0 items** (always checked as a final fallback).

### Per-page streaming

The webhook **streams one page at a time**: each page is mapped, pushed to `out`, and then `then.set` is applied — before the next page is fetched. This means:

- Memory stays bounded regardless of total result size.
- Progress is durable: if page 7 fails, items from pages 1–6 are already synced and marked.
- On retry, a status-based `in` query (e.g., `~where(syncStatus!=synced)`) naturally skips already-processed items.

### Examples

#### Cursor (Stripe)

Stripe returns a `data` array with `has_more`. The cursor is the ID of the last item — passed as `starting_after` on the next request.

```json
{
  "in": {
    "method": "GET",
    "url": "https://api.stripe.com/v1/customers",
    "auth": { "authorizationHeader": "Bearer <key>" },
    "resultSelector": "data",
    "pagination": {
      "cursor": {
        "parameters": {
          "limit": 100,
          "starting_after": "data~last/id"
        },
        "while": "has_more",
        "maxPages": 200
      }
    }
  }
}
```

- **First request:** `?limit=100` (the `starting_after` resolver is skipped — no previous response).
- **Subsequent requests:** `?limit=100&starting_after=cus_Z9` (resolved from the previous page's last item).
- **Stops** when `has_more` is `false`.

#### Next URL (Dynamics 365 BC, Salesforce)

OData returns `@odata.nextLink` containing an absolute URL with an opaque `$skiptoken`. The field is absent on the last page.

```json
{
  "in": {
    "method": "GET",
    "url": "https://api.businesscentral.dynamics.com/v2.0/env/api/v2.0/items",
    "auth": { "customHeader": { "Authorization": "Bearer ..." } },
    "resultSelector": "value",
    "pagination": {
      "nextUrl": {
        "selector": "@odata.nextLink",
        "maxPages": 500
      }
    }
  }
}
```

Salesforce variant — relative URL plus an inverted `done` flag:

```json
{
  "in": {
    "method": "GET",
    "url": "https://myorg.salesforce.com/services/data/v59.0/query/?q=SELECT+Id,Name+FROM+Account",
    "auth": { "clientCredentials": { "tokenUrl": "...", "client_id": "...", "client_secret": "...", "scope": "..." } },
    "resultSelector": "records",
    "pagination": {
      "nextUrl": {
        "selector": "nextRecordsUrl",
        "while": "!done"
      }
    }
  }
}
```

Relative URLs in the `selector` are resolved against the original request URL.

#### Link header (Shopify)

Shopify returns an RFC 8288 `Link` header with `rel="next"`. `parameters` are sent on the first request only — subsequent requests follow the URL from the header (which already encodes `limit`).

```json
{
  "in": {
    "method": "GET",
    "url": "https://mystore.myshopify.com/admin/api/2024-01/products.json",
    "auth": { "customHeader": { "X-Shopify-Access-Token": "shpat_..." } },
    "resultSelector": "products",
    "pagination": {
      "linkHeader": {
        "parameters": { "limit": 250 },
        "maxPages": 200
      }
    }
  }
}
```

To follow a different relation, set `rel` (default is `"next"`).

#### Page number (Fortnox)

A page counter starting at `1`, incrementing by `1`, plus a heuristic stop: continue while the page returned a full batch.

```json
{
  "in": {
    "method": "GET",
    "url": "https://api.fortnox.se/3/articles",
    "auth": { "customHeader": { "Access-Token": "your-access-token" } },
    "resultSelector": "Articles",
    "pagination": {
      "pageNumber": {
        "parameters": {
          "page": { "from": 1 },
          "limit": 500
        },
        "while": "Articles/length>=500"
      }
    }
  }
}
```

- **Request sequence:** `?page=1&limit=500`, `?page=2&limit=500`, `?page=3&limit=500`, …
- **Stops** the first time `Articles` returns fewer than 500 items, or after `maxPages` (default 500).

#### Offset (NetSuite)

An offset counter starting at `0`, advancing by the page size, with a `hasMore` flag from the response.

```json
{
  "in": {
    "method": "GET",
    "url": "https://xxx.suitetalk.api.netsuite.com/services/rest/record/v1/customer",
    "auth": { "customHeader": { "Authorization": "OAuth ..." } },
    "resultSelector": "items",
    "pagination": {
      "offset": {
        "parameters": {
          "offset": { "from": 0, "step": 1000 },
          "limit": 1000
        },
        "while": "hasMore",
        "maxPages": 100
      }
    }
  }
}
```

- **Request sequence:** `?offset=0&limit=1000`, `?offset=1000&limit=1000`, `?offset=2000&limit=1000`, …
- For 1-based offsets (e.g., QuickBooks `STARTPOSITION`), use `{ "from": 1, "step": 1000 }`.

#### Body-based pagination (POST search)

Some APIs accept pagination fields in the request body rather than the query string (e.g., a `POST /SearchProducts` endpoint). Use `body` instead of `parameters`:

```json
{
  "in": {
    "method": "POST",
    "url": "https://omnium.example.com/api/Products/SearchProducts",
    "auth": { "customHeader": { "Authorization": "Bearer ..." } },
    "body": {
      "storeId": "example-store",
      "marketId": "SE",
      "isDeleted": false
    },
    "resultSelector": "items",
    "pagination": {
      "pageNumber": {
        "body": {
          "page": { "from": 1 },
          "take": 100
        },
        "while": "items/length>=100",
        "maxPages": 500
      }
    }
  }
}
```

`body` fields are shallow-merged on top of the request's base body each page (`{ ...baseBody, ...paginationBody }`) and sent on **every** page — including the first.

### Troubleshooting

| Symptom                                              | Likely cause                                                                                  | Fix                                                                                                              |
|------------------------------------------------------|-----------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------|
| Sync stops after exactly 500 pages with more data    | Hit the default `maxPages` safety cap                                                         | Raise `maxPages` explicitly. Confirm you actually want to fetch this much in one run.                            |
| Sync stops after page 1 even though more data exists | First-page resolver returned `null`, or `while` is falsy on page 1                            | Inspect the response with `verboseLogging: true`. Verify the path you used in the resolver / `while`.            |
| Sync loops forever (rate-limited / 429s)             | No stop condition is firing on a `pageNumber` / `offset` strategy                             | Add a `while` expression (e.g., `Items/length>=100`) and/or a tighter `maxPages`. Use `delayMs` for rate limits. |
| `cursor` strategy refetches the same page            | Resolver path doesn't actually advance (e.g., points at the request param, not a response field) | Verify the cursor field exists on the response. Walk it with the same path syntax you'd use in `resultSelector`. |
| `nextUrl` strategy fetches the wrong host            | Response returned a relative URL the engine can't resolve                                     | Check `selector` resolves to a full URL or a path. Relative paths are resolved against the original request URL.  |
| `linkHeader` doesn't advance                         | Wrong `rel` (server uses something other than `next`), or the header isn't returned at all    | Inspect headers with `verboseLogging: true`. Set `rel` to whatever the server uses.                              |
| `while` expression always falsy / always truthy      | Wrong path                                                                                    | Check the path against a response: the predicate is evaluated against the full response body.                    |
| Items from later pages aren't marked synced          | A page failed; everything before it is synced, the failing page and after aren't              | The next run resumes (status-based `in` query skips already-marked items).                   |

Use `verboseLogging: true` while developing — each page fetch is logged. The totals come once at the end, as `'in' pagination complete: <n> pages, <m> items`, and a resumed run logs `Resuming pagination from page <n> (strategy '<name>')`. No response size is logged per page.

---

## Receiving Deliveries (`receive`)

A webhook with `receive` does not fetch its source data: a sender pushes it. The webhook then has a route of its own, outside `/api/v1`:

```
POST /hooks/<com.heads.id of the webhook>/<path token>
```

A delivery that is accepted is stored in the webhook's inbox and goes through `map`, `out` and `then` in a run a few seconds later. The route takes no API key and no bearer token: the path token and the signature of the delivery are what it checks.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.heads.id": "vendor-stock", "com.example.hookId": "H-2"},
    "name": "Stock pushed by the vendor",
    "when": "never",
    "oauth2Client": {"identifiers": {"clientID": "vendor-feed"}},
    "receive": {
      "verification": {"scheme": "standard-webhooks", "secret": "com.example.vendor/webhookSecret"},
      "pathToken": "com.example.vendor/pathToken"
    },
    "out": {"http": {"method": "POST", "url": "https://example.com/webhooks/stock"}}
  }]'
```

- `pathToken` and `verification.secret` each name a `secret` member of a config panel, as `<panel>/<member>`. They are references always: a value of another shape answers `400`. The webhook's client holds the panel's own scope, `<panel>:read` or `<panel>:write`, belongs to a user and has a `node`, as for any webhook ([Authorized Scopes](#authorized-scopes)). `admin` does not read the two members for the route: with `admin` and without the panel's scope, a signed delivery answers `404`.
- The write checks the shape of the two references and nothing more. A reference to a member that is not typed `secret`, to a member the panel does not have, or to a panel the client's scopes do not reach is stored with `200`, and the route then answers `404` (the path token) or `401` (the signing secret) to every delivery. The webhook's `error` stays `null`: read the route's answer, not the webhook.
- The route is `/hooks/vendor-stock/<the value of pathToken>`. The first segment is the webhook's `com.heads.id`.
- With the scheme `standard-webhooks` the sender signs as [Standard Webhooks](https://www.standardwebhooks.com) says: the headers `webhook-id`, `webhook-timestamp` and `webhook-signature`, the signature over `<id>.<timestamp>.<body>`. The header names `svix-id`, `svix-timestamp` and `svix-signature` are taken too. A signing secret that begins `whsec_` is base64-decoded to the key, and any other secret is used as its bytes, as for [`auth.sign`](#request-signing). The other schemes are `stripe`, `github`, `shopify` and `hmac` ([below](#the-members-of-receive)).
- A webhook has `in` or `receive`, never both: a write that would give it both answers `400`.
- `receive` is written whole. A `PATCH` that names `receive` without `verification` answers `400` with the details "`receive.verification` is required: an unverified delivery is never stored.", so a change of one member sends the others again.

### The members of `receive`

| Member | Default | What it does |
|---|---|---|
| `verification` | required | How a delivery proves its origin (next table). An unverified delivery is never stored |
| `pathToken` | required | The config panel member that holds the last segment of the route, as `<panel>/<member>` |
| `enabled` | `true` | `false` closes the route (`404`) and keeps the configuration. The inbox and its runs go on |
| `maxBodyBytes` | `262144` (256 kB) | The largest body the route takes. A larger delivery answers `413` |
| `maxPending` | `10000` | How many deliveries may wait for a run |
| `overflow` | `reject` | What a full inbox does with a new delivery. `reject`: `429` with `retry-after: 30` until a run has caught up. `dropOldest`: the oldest pending delivery is discarded and the new one stored, for a feed where the latest state replaces the earlier ones |
| `rateLimit` | `{"perSecond": 50, "burst": 200}` | The rate of the route for this webhook: `burst` deliveries at once, `perSecond` after that. Beyond it a delivery answers `429` with `retry-after: 1` |
| `retentionDays` | `7` | How long a processed or failed delivery stays in the inbox, and so how long its `webhook-id` is known as a duplicate |
| `maxAttempts` | `5` | How many runs one delivery gets before it reads `failed`. The inbox goes on past it. Not the webhook's own `maxAttempts` |
| `maxPerRun` | `1000` | How many deliveries one run takes. The rest go to a run that follows at once |
| `resultSelector` | none | A path into the body of a delivery that selects what goes through `map` and `out`, `data` for `{"type": "contact.updated", "data": {…}}`. An array there is one item for each element. Without it the whole body is one item |

`verification`:

| Member | Default | What it does |
|---|---|---|
| `scheme` | required | `standard-webhooks`; `stripe` (`Stripe-Signature: t=…,v1=…` over `<t>.<body>`, with the endpoint's `whsec_…` secret as it is); `github` (`X-Hub-Signature-256: sha256=<hex>` over the body, the id from `X-GitHub-Delivery`); `shopify` (`X-Shopify-Hmac-Sha256: <base64>` over the body, the id from `X-Shopify-Webhook-Id`); or `hmac`, which the `hmac` member describes |
| `secret` | required | The config panel member that holds the sender's signing secret, as `<panel>/<member>`. Several references separated by spaces for a rotation: a delivery that verifies under any of them is taken |
| `toleranceSeconds` | `300` | How far the timestamp of a delivery may lie from the server's clock, behind or ahead, for a scheme that carries one |
| `hmac` | none | For the scheme `hmac` only: how the sender signs |

`verification.hmac`, for a sender that signs the payload with an HMAC in a way of its own:

| Member | Default | What it does |
|---|---|---|
| `signatureHeader` | required | The header that holds the signature |
| `algorithm` | `sha256` | `sha1`, `sha256` or `sha512` |
| `encoding` | `hex` | How the digest is written in the header: `hex` or `base64` |
| `prefix` | none | A text before the digest, `sha256=` for one |
| `template` | `{body}` | What is signed, over `{body}`, `{timestamp}` and `{id}` |
| `timestampHeader` | none | The header that holds a timestamp in Unix seconds. When set, `toleranceSeconds` applies |
| `idHeader` | none | The header that holds the sender's message id, by which a duplicate is known |
| `secretEncoding` | `raw` | How the secret becomes the key: `raw` or `base64` |

A sender that gives no message id is known as a duplicate by a hash of the body.

### What the route answers

Every answer has an empty body.

| Answer | When |
|---|---|
| `202` | The delivery is stored. It reads in `deliveries` with `"status": "pending"`, and `"processed"` after the run |
| `200` | A delivery with a `webhook-id` the inbox already holds. Nothing is stored and nothing is sent again. An id is known for `retentionDays`; after that the delivery is stored again |
| `401` | The signature does not verify; the `webhook-timestamp` is more than `toleranceSeconds` from the server's clock, behind or ahead; the delivery lacks the three headers; or `verification.secret` names no `secret` member the webhook's client reads |
| `404` | No webhook of that `com.heads.id`; a wrong path token; `"enabled": false` in `receive`; or a `pathToken` that names no `secret` member the webhook's client reads. They cannot be told apart |
| `413` | The body is larger than `maxBodyBytes`, 262,144 bytes unless set |
| `429` with `retry-after: 1` | More deliveries than the webhook's rate limit allows |
| `429` with `retry-after: 30` | The inbox holds `maxPending` deliveries that wait for a run, with `overflow` `reject`, the default |
| `503` with `retry-after: 30` | The server could not read the webhook just now. Send again |

The webhook's client reads the two `secret` members for the route with `<panel>:read` or `<panel>:write` only: `admin` does not count here. The write of the webhook checks neither reference beyond its shape, and neither answer sets the webhook's `error`: a `404` or a `401` on every delivery of a webhook just written is first a reference to check.

A sender treats `200` and `202` as delivered, waits for the seconds of `retry-after` on a `429`, sends again after any `5xx`, and does not send a `401`, a `404` or a `413` again unchanged.

### The rate limit

No request under `/api/v1` is answered `429`. This route is.

- The limit is counted for each webhook: a burst of 200 deliveries, and 50 a second after that. Of 400 deliveries within a second, about 200 and what the second refills go through, and the rest answer `429`. Do not size a sender to the numbers: read `retry-after`.
- A duplicate counts as a delivery. The signature is checked first: a delivery that does not verify answers `401` and is not counted.
- `receive.rateLimit` sets another limit for the webhook. With `{"perSecond": 1, "burst": 3}`, three of ten deliveries sent at once go through and seven answer `429`.
- `receive.maxPending`, 10,000 unless set, is the other bound. With `"maxPending": 2` and `overflow` `reject`, two of six new deliveries sent at once answer `202` and four answer `429` with `retry-after: 30`, and so does every later one until a run has taken the two.

### Reading the inbox

```
GET /v1/sync-webhooks/com.example.hookId=H-2~with(deliveries)
```

```json
"deliveries": [
  {"@type": "webhook delivery", "key": "7e00b18c…", "deliveryId": "msg_2ZkX81", "receivedAt": "2026-03-02T11:10:46.289Z", "status": "processed", "attempts": 1, "lastAttemptAt": "2026-03-02T11:11:04.211Z"}
]
```

- `status` is `pending` while the delivery waits for a run, `processed` when it has gone through `map`, `out` and `then`, and `failed` after `receive.maxAttempts` runs that did not get it through. A delivery that failed has the error of its last attempt in `error`.
- The `replay` action of a delivery puts it back in the inbox as `pending`, with all its attempts again, and starts a run.
- `body` is the delivery as it was received, kept with the delivery for `retentionDays`. It is read with `…/deliveries~with(body)`, under `admin` only: under `advanced` without `admin`, and under `admin:read`, it reads `null`.
- A run that fails before it reaches the inbox leaves the delivery `pending` and sets the webhook's `error` (`Webhook's oauth2Client has no node (tenant) set.` for a client without a `node`); the delivery goes out on the next run that reaches the inbox. `"runOnce": true` on the webhook runs the inbox at once.
- A target that cannot be reached counts as a failed attempt of the delivery. The [unreachable-target retry](#task-scheduler-retry-whole-run) is for scheduled runs: here a `429`, `502`, `503`, `504` or no connection from the `out` target spends one of the delivery's `receive.maxAttempts`, and an outage that outlasts them leaves the delivery `failed`. The route has answered `202`; after the first run the delivery reads `"status": "pending", "attempts": 1, "error": "Connection refused when contacting webhook 'out' endpoint '…'"`, and the webhook itself shows nothing: `error`, `lastFailed` and `errorDetails` are `null` and `lastSuccess` is set, since the run ends as a success. With `"maxAttempts": 2` in `receive` the delivery is `failed` after two runs.
- On a paused webhook a delivery left `pending` after a failed attempt is not run again by itself: it waits for the next delivery or a `runOnce`.

---

## Execution Flow

A webhook with `receive` starts from its inbox in place of step 1: each stored delivery goes through steps 2 to 4 ([Receiving Deliveries (`receive`)](#receiving-deliveries-receive)).

### 1. Fetch Source Data (`in`)

The webhook fetches data from the API using the `in` configuration:
```json
{
  "in": {
    "url": "api/v1/products~where(status=Active)"
  }
}
```

The URL is relative to the API root. Standard query operators (`~where`, `~take`, etc.) are supported.

### 2. Transform Data (`map`)

The `map` field references an **existing, active mapped type** by its name. The webhook looks up the mapped type in the `/v1/mapped-types` collection and uses its body for transformation.

**Important:** Create the mapped type separately, then reference it by its identifier alone. The `map` member of a webhook write is a write of the mapped type it names: a `map` with a `body` answers `200` and replaces the body of that mapped type, for every request that maps with it.

**Step 1: Create the mapped type**
```bash
POST /v1/mapped-types
{
  "identifiers": { "mappedTypeName": "com.example.product-export" },
  "active": true,
  "body": {
    "sku": "identifiers/com.example.sku",
    "title": "name",
    "price": "prices~first/amount"
  }
}
```

**Step 2: Reference it in the webhook**
```json
{
  "map": {
    "identifiers": { "mappedTypeName": "com.example.product-export" }
  }
}
```

**Requirements for the mapped type reference:**
- The mapped type must exist. The write of the webhook does not check it: a `map` that names a mapped type that does not exist answers `200` and creates it, with `"active": false` and no body
- The mapped type must have `active: true` — inactive mapped types are skipped. The write of the webhook does not check this either: a `map` that names a mapped type that reads `"active": false`, or one without a body, answers `200`. Read the webhook's `map` back and look at `active` and `body`. (`~map(<name>)` in a URL does not look at `active`: see [Mapped Types](mapped-types.md))
- Send the reference alone. A `body` beside it is written to the mapped type

See [Mapped Types](mapped-types.md) for the full selector language.

### 3. Send to External Endpoint (`out`)

Each transformed item is sent to the external endpoint:
```json
{
  "out": {
    "http": {
      "method": "POST",
      "url": "https://external-api.example.com/products",
      "auth": {
        "basic": { "username": "api", "password": "secret" }
      }
    }
  }
}
```

The webhook sends each item as a separate request with `Content-Type: application/json`.

**Spreading a mapped array (`out.http.spread`).** With `"spread": true` the per-input mapped output must be an array, and each element drives its own request: the URL template and the body (or `resolveBody`) are interpolated against that element. After the batch, `then.set` runs once for the source input, with `$this` set to the array of per-element response bodies in input order; an empty mapped array makes no request but still runs `then.set`. A `"stop"` outcome of the `fail` policy on any element aborts the whole batch and `then.set` does not run. This works for an external target and for an internal `api/v1/…` target alike — an internal target receives each element's value as its own write.

### 4. Apply Post-Sync Actions (`then`)

After successful delivery, the `then.set` object is applied:
```json
{
  "then": {
    "set": {
      "identifiers": {
        "com.example.synced": "'true'"
      }
    }
  }
}
```

This allows you to mark objects as synced or update tracking fields.

**A member that resolves to `undefined` is left out.** Both the write back to the source record and a side-effect write drop every member whose value resolves to `undefined`, at any depth — as a JSON body would, since `undefined` has no JSON form. A nested identifier the `out` answer does not carry is therefore kept on the record rather than cleared. `null` still clears: write `null` on purpose when a member must be unset. One exception at the top level: a key written without `?` that cannot be resolved at all still clears the member, so guard a top-level key with `?` when the answer may lack it.

**A `then.set` that fails after the send does not send the element again.** After the `2xx` the webhook records that the element was sent, before it applies `then.set`. When `then.set` then fails, the next run finds the record, sends nothing for that element and applies `then.set` from the response it stored. A receiver therefore gets one delivery, not a repeat on every run until the write succeeds.

- [`reset`](#operator-methods) drops the records, so the next run sends again. Run it when a resend is what you want.
- A record older than seven days is dropped.
- A crash between the `2xx` and the record still sends twice: delivery stays at-least-once, so keep the receiver idempotent.

**A `then.set` may write a key-value store.** A side-effect key of `api/v1/context/kv/<store>/<key>` writes the store under the webhook's client's `<store>:write` scope — a cursor, a last-seen id, anything the next run needs. Under `<store>:read` the write is refused and the delivery fails: the run stays pending after one attempt with `You are not authorized to perform this action.`.

#### `then.set` key routing

Every key in `then.set` is classified by its **shape**, and that classification decides where the value is written:

| Key shape | Where the value goes |
|-----------|----------------------|
| A **resource path** — the key starts with `/`, `~`, `$`, or the API base `api/…` | Applied as a **side-effect write** against that target resource |
| **Anything else** (member names, `identifiers`, namespaced property keys) | Collected into a single value object that is written back onto the **source object** — the record selected by `in` |

Both kinds are applied in the same transaction, so a run either records its side effects and its source-object bookkeeping together, or neither.

A single `then.set` can mix both. The following clears a flag on the source product *and* creates child stock entries in one pass:

```json
{
  "then": {
    "set": {
      "api/v1/stock-entries": "$this~map(com.example.inbound-stock-entry)~array",
      "com.example.stockSyncRequested": false
    }
  }
}
```

- `api/v1/stock-entries` → starts with the API base, so it is a **side-effect write**: the mapped array is posted to that collection.
- `com.example.stockSyncRequested` → an ordinary key, so it is **patched onto each selected source product**.

#### Writing back to the source object

**Supported mutation paths:**
- **External identifiers**: `identifiers.com.example.synced` — set custom identifier values
- **Defined members**: Any writable member on the source type (e.g., `name`, `status`)
- **Pre-defined dynamic properties**: Top-level namespaced keys that have been defined via `properties.dynamic` (e.g., `com.example.lastSynced` if that property has been created on the type)

> **Important:** `properties.dynamic.com.example.synced` is **not valid**. The `properties` member exposes metadata about defined properties, not actual values. To set a namespaced dynamic property value, use it as a top-level key (e.g., `"com.example.synced": "'2024-01-15'"`) — but only if the property has been pre-defined via `properties.dynamic`. A text value in `then.set` is read as a selector on the receiver's answer. A fixed text is written inside single quotes, `"'2024-01-15'"`. Without them the words `true` and `false` are read as booleans (on an identifier, which is a text, the run then fails after the send with `Error while executing: Type mismatch`), and any other text is read as a member of the answer. When the answer has no such member, a member inside an object such as `identifiers` is left out and the run ends as a success; a key at the top level of `then.set` is written as `null`, which clears the member, unless the key ends in `?`.

Defining it is a separate deploy-time step with its own scope requirement: `PATCH /v1/{collection}/properties/dynamic` needs that collection's **write** scope, and under a read scope it answers `200` and registers nothing. A webhook whose `then.set` writes an undefined property is silent in the same way — the run succeeds and the value is not stored. See [Dynamic Properties](resource-patterns.md#dynamic-properties) and [gotcha 43](common-gotchas.md#43-registering-a-dynamic-property-under-a-read-scope-is-a-silent-200).

#### Side-effect writes to other resources

The value of a resource-path key is a resolver expression, evaluated the same way mapped-type selectors are. Two context references matter here, and they are **not** the same as in the `map` step:

| Reference | Resolves to |
|-----------|-------------|
| `$this` | The **`out` response data** — what the delivery request returned |
| `$prior` | The **source object** — the record selected by `in` that this item came from |

So a side-effect key that needs the response body (e.g. an external ID the target just allocated) reads it from `$this`; a side-effect key that needs the original record reaches back through `$prior`.

> **Note:** When the `out.http` response is fanned out into several elements (via `out.http.resultSelector`), `$this` is the **individual element** currently being processed, not the whole response body.

> **The operator is `~array`, not `~arr`.** [`~array`](operators-catalog.md#array) builds a list from the value piped into it **and/or** its arguments: a value gives `[value]`, which is what a collection target such as `api/v1/stock-entries` expects, and each argument — a resource selector or a single-quoted literal — contributes one more element in the order written. Piping a value in, as here, is the usual form; a chain that pipes in nothing at all answers `[]`. There are no operator aliases. In a webhook's selectors and side-effect writes an unknown or misspelled operator does **not** raise an error — it silently resolves to an empty value, so `~arr` drops the mapped payload and writes nothing, with no entry in the run log. This is a common cause of "the webhook reports success but no records were written." In the path of a request the same misspelling is a `404`. See [gotcha 24](common-gotchas.md#24-a-misspelled-operator-is-a-404-in-the-path-of-a-request-and-silent-inside-a-selector).

### 5. Reschedule

If `repeat` is `true`, the webhook reschedules based on the `when` expression. If `repeat` is `false`, the webhook sets `when` to `"never"` after completion.

---

## Scheduling with `when`

The `when` field contains an API request URL that returns a date-time value. The webhook uses this to determine when to run next.

**Common patterns:**

```bash
# Run 5 seconds from now (useful for testing)
api/v1/now/+=0:0:5

# Run 24 hours from now
api/v1/now/+=24:0:0

# Run at the next midnight of the server's time zone (cron expression: use underscores for spaces)
api/v1/now/0_0_*_*_*

# Run at the time a config panel member holds
api/v1/context/com.example.sync-time/value
```

A panel's value is read at `/v1/context/<panel>/<member>`, and the webhook's client needs the panel's scope, here `com.example.sync-time:read`. Without the scope, or on a path that is no route (`api/v1/config/com.example.sync-time/value`), the schedule does not resolve: `when` becomes `"never"` and `error` reads `Error while getting date for 'when' using '<path>': The response for '<path>' was not a date. Result was: undefined. Could be a permissions issue.`

**Supported date-time syntax:**
- **Relative**: `+=HH:MM:SS` or `-=HH:MM:SS` (add/subtract time)
- **Cron expressions**: Use underscores instead of spaces (e.g., `0_0_*_*_*` for midnight of the server's time zone)
- **ISO 8601 dates**: Absolute timestamps

> **Note:** There is no `floor(...)` operator. Use cron expressions for scheduling at specific times of day.

The date-time result determines the next execution. If the webhook fails to resolve the schedule, it sets `error` and stops (`when` becomes `"never"`).

### Time-of-day windows

`when` can also be an object. Each key is a time window, its value the schedule URL that applies while the
window is open; `default` applies while no window is open, `timeZone` names the IANA zone of the wall-clock
times (the server's zone when absent). The next run is the earliest moment any entry would fire: an open
window resolves its URL, a closed one contributes its next opening, so polling speeds up at the minute a
window opens.

```json
{
  "when": {
    "Mo-Fr 08:00-21:00": "api/v1/now/+=0:0:20",
    "12:00-13:00": "api/v1/now/+=0:0:10",
    "default": "api/v1/now/+=0:1:0",
    "timeZone": "Europe/Stockholm"
  }
}
```

- Window keys: `[weekdays ]HH:MM-HH:MM`, one clause of a store's `openingHours` grammar, except that the
  days may be left out here; a store's clause must name its days.
  Weekdays `Mo Tu We Th Fr Sa Su`, ranges `Mo-Fr`, lists `Sa,Su`; none means every day. Plain hyphen, no
  seconds. Start inclusive, end exclusive; an end before the start wraps past midnight (`22:00-06:00`);
  `00:00-24:00` is a whole day.
- Without `default` the webhook does not run outside its windows (`next` shows the next opening).
- A `GET` echoes the object, and so does `lastWhen` after a pause.
- An invalid object is refused with `400` before anything is written, the offending key named in the message:

  ```
  when: 'Monday 08:00-17:00' is neither a window ('[Mo-Fr ]HH:MM-HH:MM', as in a store's openingHours, hyphen between the times), 'default' nor 'timeZone'.
  when: the window '08:00-08:00' has equal start and end.
  when: 'Mo-Fr 08:00-21:00' must be a schedule URL (a non-empty string).
  when: at least one window or 'default' is required.
  when: unknown time zone 'Mars/Olympus'.
  ```
- An entry whose URL does not resolve to a date-time stops the webhook as a plain `when` does, naming
  the entry.
- Retries after a failed or unreachable run keep their fixed intervals regardless of windows.

### Idle backoff

A run that selects nothing (or drains an empty inbox) is *idle*. With backoff on, after `after` consecutive
idle runs each further idle run multiplies the next interval by `factor`, up to `max`; the first run that
finds something returns to the configured interval. Only `+=` interval rules stretch; cron and absolute
rules never do, and a window's opening is never delayed.

```json
{ "backoff": { "after": 3, "factor": 2, "max": "0:10:0" } }
```

`backoff: true` uses the API config's parameters, `backoff: false` turns it off for this webhook, and an
absent `backoff` follows `webhookIdleBackoffEnabled` on `/v1/config/api` (default off; parameters
`webhookIdleBackoffAfter` 3, `webhookIdleBackoffFactor` 2, `webhookIdleBackoffMaxMs` 600000; see
[System Configuration](#system-configuration-v1configapi)). The read-only `idleRuns` shows the current
count; a run that finds something, `runOnce`, `reactivate`, `reset`, `catchUp` and a new `when` reset it to 0.

A `backoff` that is not `true`, `false` or an object of `after` (integer ≥ 1), `factor` (number > 1) and
`max` (`H:M:S`, at least `0:0:1`) is a `400` that leaves the stored value:

```
`backoff` must be true, false or an object with `after`, `factor` and `max`.
`backoff.after` must be an integer >= 1.
`backoff.factor` must be a number > 1.
`backoff.max` must be an `H:M:S` interval of at least 0:0:1.
`backoff.<key>` is not a member; use `after`, `factor` and `max`.
```

---

## Execution Semantics

### Authorization Check

A webhook whose `when` is an expression needs an `oauth2Client` to resolve it. Without one:
- The webhook is saved (`201`) and **is not scheduled**
- `error` reads `"Cannot schedule 'WebHook '<name>'' — webhook has no oauth2Client. Resolving the schedule ('<when>') requires an authorized client. Set an oauth2Client on the webhook, then unpause it. Webhook paused."`, and `errorDetails` carries `"stage": "schedule"` and `"reason": "no oauth2Client"`
- `when` is set to `"never"`; the expression is kept in `lastWhen`

The answer of the write itself reads `when` as it was sent and no `error`; a read a moment later shows the three. A client with an empty `scopes` list stops the schedule in the same way, with `"reason": "no scopes"` and the `error` `"Cannot schedule 'WebHook '<name>'' — its oauth2Client has no usable scopes. Add scopes to the OAuth2 client, then unpause the webhook. Webhook paused."`

Set `oauth2Client` and write `when` again.

### Schedule Resolution (`when`)

The `when` field is resolved as an API URL that returns a date-time (each entry of a [window object](#time-of-day-windows) the same way). If resolution fails:
- An error is recorded with details about the failure
- `when` is set to `"never"` (webhook stops)

Invalid `when` expressions (e.g., URLs that don't return a date-time) immediately stop the webhook.

### Retries & Failure Handling

Failures are handled in two layers — a **per-request transient retry** inside a single run (fires only for internal-target operations that hit a known-transient transaction error), and the **task-scheduler retry** that reschedules the whole webhook after the run finishes.

#### Per-request transient retry (internal targets)

When the `out.http.url` is an internal API path (starts with `api/v1/...`), a per-item operation that fails with a **stale-snapshot** error is transparently re-issued on a fresh transaction before the failure escapes to the task-scheduler layer. The error surfaces to the webhook as a wrapped 500 response whose body looks like:

```json
{ "error": "Internal server error.", "details": "Unexpected error: -2" }
```

It means the item's read was overtaken by later writes while the server was under load.

The operation retries up to **`internalTooOldMaxRetries`** times (default **50**) with a flat **`internalTooOldRetryDelayMs`** delay (default **3000 ms**) between attempts. The implicit per-operation ceiling is `maxRetries × delayMs` — **150 s** at the defaults — after which the error propagates to the task-scheduler retry layer below.

**Optimistic-lock conflicts are not retried here.** A conflict (`"The transaction conflicted with another transaction"` in `details`) is retried by the server itself on the normal write path; when it does escape — the upsert-PUT-to-a-potential-target case, where auto-retry is off — it goes straight to the task-scheduler layer and takes the fast **10 s** reschedule described below. The `internalTooOld*` knobs have no effect on it.

**External (`http://...`) targets do not engage this retry** — stale-snapshot semantics don't apply across the network. The 401-refresh path on external targets is independent and unaffected by these knobs, as is the [unreachable-target retry](#task-scheduler-retry-whole-run) below.

Both knobs are **system-wide** on the API configuration (no per-webhook override) — see [System Configuration](#system-configuration-v1configapi) for the full set and for tuning examples.

> **Don't disable the retry.** Setting `internalTooOldMaxRetries: 0` reverts to fail-fast, which forces the task-scheduler layer to absorb every transient flake. The scheduler's fast back-off (below) was sized assuming this inner retry catches the common case; bypassing it produces noisier pauses and more `attempts`-counter churn without any throughput gain.

#### Task-scheduler retry (whole run)

For a scheduled run, a run that cannot reach its target is not a failure (a delivery of a [receive webhook](#reading-the-inbox) is another matter: there it counts as a failed attempt of the delivery): a connection refused, a DNS miss, a connect timeout, a connection reset or lost while the response body was being read, a `502`, `503` or `504` (no other 5xx) or a `429` reschedules the run on a fixed interval, `webhookUnreachableRetryMs` on `/v1/config/api` (default 60 000 ms, one minute), without consuming an attempt, so an outage never parks the webhook. While it retries, `error` reads `Unreachable: <reason>` (`Unreachable: Connection refused when contacting webhook 'out' endpoint 'http://…'`); `attempts`, `maxAttempts`, `lastFailed` and `lastError` are untouched, and `next` is one minute after `lastFinished`. The interval is fixed: neither [time-of-day windows](#time-of-day-windows) nor [idle backoff](#idle-backoff) move it.

When a run finishes with an error — either because the failure wasn't transient, or because the per-request retry budget above was exhausted — the scheduler reschedules the whole webhook:

1. **Error recorded** — The `error` field is set with `"Error while executing: <message>"`, and stays set while the retries run; `lastFailed` is stamped and `lastError` takes the same text.
2. **Retry scheduled** — While the stored `attempts` is below `maxAttempts`, the run is retried and `attempts` then goes up by one:
   - **Transient transaction errors** (stale snapshot, or an escaped optimistic-lock conflict): retry **10 s** later.
   - **All other errors**: retry **60 s** later.
3. **Stopped** — The failure that comes when `attempts` has reached `maxAttempts` stops the webhook (`when` becomes `"never"`) and does not raise `attempts`.

So `maxAttempts` N allows N retries, N+1 runs: with `"maxAttempts": 3` the fourth failure in a row stops the webhook, with `attempts` reading 3. Without `maxAttempts` there is no retry: the first failure sets `when` to `"never"`. Retries also need an armed `when`: a failed run that `runOnce` started on a paused webhook is not retried.

A sustained contention storm — every per-request retry exhausted, run after run — still increments `attempts` and eventually exhausts `maxAttempts`, pausing the webhook. The two layers compose; they don't shield each other from the `maxAttempts` ceiling.

### Successful Execution

On success:
- `attempts` is reset to **0**
- `error` and `errorDetails` are cleared; `lastError` and `lastFailed` are **not** — they keep the last failure until `reset` or `catchUp`
- `lastStart`, `lastFinished`, and `lastSuccess` are updated
- If `repeat` is `true`: the webhook reschedules using `when`
- If `repeat` is `false`: `when` is set to `"never"` (one-time execution complete)

### Aborting a Run in Progress

A long-running webhook — a full catalog sync started by mistake, a paginated run walking far more pages than expected, a delivery loop hammering a target that is having a bad day — can be stopped mid-flight with the [`abort`](#operator-methods) method:

```bash
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=my-webhook" \
  -H "Content-Type: application/json" \
  -d '{"abort": true}'
```

`abort` acts on the **current execution only**. It is not a pause: the webhook keeps its schedule and will run again at its next `when`.

#### It only works while a run is in flight

The call is rejected with **`400`** ``No run is currently in flight; nothing to abort. (A pending schedule can be stopped by pausing the webhook: set `when` to null.)`` when nothing is currently running — that is, when [`inFlightSince`](#sync-state-fields) is empty or has already gone stale (older than `webhookInFlightWindowMs`, see [Concurrency guard](#concurrency-guard--webhookinflightwindowms)). There is no "abort the next run" queueing; a request that found no run does not linger.

To stop *future* runs, pause the webhook instead — clear `when` (`null`) or set it to `"never"`; see [Pause and Stop Behavior](#pause-and-stop-behavior).

#### Cancellation is cooperative

The run is not killed. It notices the request some seconds after it was made, and then stops at its next checkpoint:

- between attempts of the [per-request transient retry](#per-request-transient-retry-internal-targets);
- between items of the `out` batch;
- between elements of a fanned-out `out` response (`out.http.resultSelector`);
- between page fetches of a paginated `in`.

Count on up to half a minute, during which the run goes on sending items. A run that ends before it has noticed the request ends as a success: `lastStart` and `lastSuccess` move, `abortRequestedAt` is cleared, and `error` stays `null`. Read `error` after the run to know which of the two happened.

Two consequences worth planning around:

- **An `out` request already on the wire is allowed to finish**, so its outcome is known and recorded rather than left ambiguous. Abort never leaves you wondering whether the last delivery landed.
- **A run sitting inside one long database resolve stops when that resolve completes or fails** — there is no checkpoint inside it. On a heavy `in` selection, expect the abort to take effect at the end of that step rather than instantly.

Between the request and the stop, [`abortRequestedAt`](#sync-state-fields) is non-empty. That is the signal that an abort is pending but the run has not reached its checkpoint yet.

#### An aborted run is not a failure

This is the part that matters for retry budgets and delta windows. An abort:

- **consumes no attempt** — `attempts` is untouched, so aborting repeatedly can never exhaust `maxAttempts` and pause the webhook;
- **does not stamp `lastFailed`**, and does not count as a failed run for health monitoring;
- **leaves the delta high-water mark alone** — `lastStart` is not advanced, so the next run re-covers the same window. At-least-once delivery is preserved: nothing selected by the aborted run is silently dropped, and items it had already delivered are delivered again (make sure the target tolerates that, the same way [resume](#resume-after-failure) requires).

The webhook then reschedules on its normal `when` cadence. Until the next clean run finishes, `error` reads:

```text
Previous run was aborted by operator request.
```

That string is informational — it records why the run ended, not that anything is broken. `errorDetails` reads `{"stage": "abort", "reason": "operator", "timestamp": "…"}` beside it, and `lastFailed` stays `null`.

The abort is recorded on a webhook that has a schedule. On a paused webhook (`"when": "never"`) the run stops and nothing is stored: `error`, `lastError`, `lastFailed` and `errorDetails` read `null`, and only `lastFinished` is set.

#### Stopping a runaway webhook for good

Because an aborted run reschedules normally, aborting alone will not stop a webhook that is misbehaving every cycle. Pause first, then abort:

```bash
# 1. Take it off the schedule so nothing new starts.
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=my-webhook" \
  -H "Content-Type: application/json" \
  -d '{"when": "never"}'

# 2. Stop the run that is still executing.
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=my-webhook" \
  -H "Content-Type: application/json" \
  -d '{"abort": true}'
```

In that order the aborted run has no schedule to return to. Reverse the order and the webhook simply starts again on its next tick. To bring it back afterwards, restore the schedule directly or call [`reactivate`](#operator-methods).

After this sequence the abort leaves no `error` and no `errorDetails`: read `lastFinished` and `lastSuccess` to tell a stopped run from one that finished.

### Resume After Failure

When the `out` request is marked `idempotent: true` **and** the `in` request uses a resumable pagination strategy, the webhook can resume an interrupted run from the page boundary it failed on rather than restarting from page 1.

#### Resumable strategies

| Strategy     | Resume eligibility |
|--------------|--------------------|
| `cursor`     | Resumable. The cursor is server-issued and intrinsically stable. |
| `linkHeader` | Resumable. The next-link URL is server-issued and intrinsically stable. |
| `nextUrl`    | Resumable. The next-page URL is server-issued and intrinsically stable. |
| `pageNumber` | Resumable **only when `stableOrder: true`** is set on the strategy block. See the [`stableOrder` contract](#the-stableorder-contract) below. |
| `offset`     | Resumable **only when `stableOrder: true`** is set on the strategy block. See the [`stableOrder` contract](#the-stableorder-contract) below. |

`cursor` / `linkHeader` / `nextUrl` do **not** need `stableOrder` — their resume identity is intrinsic to the server-issued continuation token. The flag belongs on positional strategies only.

#### How it works

1. After each successful page push, the engine snapshots the active continuation token (or, for positional strategies, the per-counter state) into `resumeState`.
2. If a subsequent page fails, retries pick up from the snapshot rather than re-running pages 1..N-1.
3. On the first fully-successful run, `resumeState` is cleared.
4. To force a full restart (e.g. after upstream data changes invalidate the cursor, or after realising `stableOrder` was set incorrectly), call [`clearProgress`](#operator-methods).
5. A stored resume position is dropped when `in.url` or `in.pagination` has been edited since it was written: the next run starts from page 1. The answer of that `PATCH` itself still reads the old `resumeState`.

#### Engagement rules

For `cursor` / `linkHeader` / `nextUrl`, the single gate is `out.http.idempotent: true`. For `pageNumber` / `offset`, **both** of the following must hold — if either is absent, the next attempt restarts from page 1:

1. `out.http.idempotent: true` — the operator's promise that re-posting an item is safe.
2. `pagination.<strategy>.stableOrder: true` — the operator's promise that source-side order is stable across attempts (see the contract below).

`out.http.idempotent` defaults to `false`, and resume after a failed page is on only with `out.http.idempotent: true`, for an internal target too. Set it there: a `PUT` by identifier can be sent again. External POST targets need explicit confirmation that re-sending items 1..N-1 of a failed page won't duplicate side-effects before the flag is set.

#### The `stableOrder` contract

> **`stableOrder: true` is your promise that pages you've already paginated through stay frozen across attempts.** Items added to the source since the last run must appear *after* everything we've already seen — never inserted into or before an already-paginated page.
>
> The canonical fit is a feed sorted on **timestamp ascending** (oldest first, append-only) — newly created items land at the tail and don't affect any prior offset.
>
> **Reverse-chronological / descending-timestamp feeds do NOT satisfy this.** New items prepend at the head and every page shifts by one — resuming at `page=3` after such a shift silently processes items the previous attempt already saw or (worse) skips items that have moved across a page boundary. Don't enable `stableOrder` for descending feeds.
>
> Other unsafe shapes: alphabetically/name-sorted feeds where inserts can fall anywhere; status-filtered feeds where items can enter or leave the result set between attempts; any feed whose total page count can shrink (deletes upstream).
>
> Drift caused by mis-setting this flag surfaces as **silent gaps or duplicates** in the `out` target, not as an error. The flag is an operator-asserted invariant; the platform does not — and structurally cannot — verify it.

**Safe — append-only feed with ascending timestamp:**

```jsonc
// GET /orders?page=N&sort=createdAt:asc — append-only feed
{
  "in": {
    "url": "https://api.example.com/orders?sort=createdAt:asc",
    "pagination": {
      "pageNumber": {
        "parameters": {
          "page": { "from": 1, "step": 1 },
          "limit": 100
        },
        "while": "items/length>=100",
        "stableOrder": true
      }
    }
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://destination.example.com/orders",
      "idempotent": true
    }
  }
}
```

**Unsafe — do NOT enable on a descending feed:**

```jsonc
// GET /orders?page=N&sort=createdAt:desc — newest first
// Item 743 created between attempts → page 3 today != page 3 yesterday.
// Enabling stableOrder here silently corrupts the out target.
```

**Anti-patterns:**

- Don't set `stableOrder` on a descending-timestamp feed.
- Don't set `stableOrder` on a status-filtered feed where items can enter or leave the result set.
- Don't rely on `stableOrder` for a feed that supports upstream deletes.

If you realise `stableOrder` was set incorrectly, call [`clearProgress`](#operator-methods) to drop the now-misleading snapshot, then either remove the flag or re-sort the source feed before the next run.

**TDS targets do not support resume-from-failure** — the entire batch is re-sent on the next attempt, regardless of where in the batch it failed. Integrators using TDS should ensure their target schema is idempotent (e.g. `MERGE` statements rather than blind `INSERT`s), or accept the duplicate-write risk on retries.

```bash
# Inspect a stalled run's resume snapshot
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=my-webhook~with(resumeState)"

# Force the next run to start from page 1
curl -X POST -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=my-webhook/clearProgress" \
  -H "Content-Type: application/json" -d 'true'
```

### Common Failure Causes

- **No `oauth2Client`** - the webhook parks at scheduling with `errorDetails.stage` `schedule`
- **External endpoint failure** - Non-2xx status from `out.http.url`
- **Authentication failure** - Invalid or expired credentials
- **Masked panel credential** - The webhook's client reads the config panel through `admin:read` only, so a credential member resolves to `********`; the run stops before sending. Give the client `<panel>:read` or `admin`
- **Invalid `in` query** - Unauthorized scopes or malformed URL
- **Invalid `when` expression** - URL doesn't return a date-time

---

## System Configuration (`/v1/config/api`)

A handful of sync-webhook timings are **system-wide**, not per-webhook. They live on the `API config` singleton at `GET /v1/config/api` and apply to every webhook on the tenant. There is no per-webhook override, except for idle backoff, which a webhook's `backoff` sets for that webhook; the other per-webhook knobs are `maxAttempts`, `repeat` and `when` ([Retry Configuration](#retry-configuration), [Scheduling](#scheduling), [Idle backoff](#idle-backoff)).

All nine fields are optional: eight numbers and one boolean, `webhookIdleBackoffEnabled`. Leaving a field unset (or setting it to `null`) means "use the default"; the defaults are what a healthy deployment should run with, so change them only in response to an observed problem.

| Field | Unit | Default | Controls |
|-------|------|---------|----------|
| `webhookInFlightWindowMs` | ms | `60000` (60 s) | How long a webhook's in-flight marker stays trusted by the concurrent-execution guard. |
| `webhookRecoveryIntervalMs` | ms | `300000` (5 min) | How often the periodic recovery sweep runs. |
| `internalTooOldMaxRetries` | count | `50` | Per-request retry budget for stale-snapshot failures on internal-target calls. |
| `internalTooOldRetryDelayMs` | ms | `3000` (3 s) | Flat delay between those per-request retries. |
| `webhookUnreachableRetryMs` | ms | `60000` (1 min) | Cadence for re-running a webhook whose external target is down or unreachable; such runs consume no attempt. |
| `webhookIdleBackoffEnabled` | boolean | `false` | Idle backoff for every sync webhook that has no `backoff` member of its own. |
| `webhookIdleBackoffAfter` | count | `3` | Consecutive idle runs before idle backoff stretches the interval for the first time. |
| `webhookIdleBackoffFactor` | number | `2` | Multiplier per further idle run. |
| `webhookIdleBackoffMaxMs` | ms | `600000` (10 min) | Cap on an idle-stretched interval. |

### Concurrency guard — `webhookInFlightWindowMs`

A webhook must never run twice concurrently: two workers pushing the same delta window produce duplicate `out` deliveries. Before starting a run, the runner checks the webhook's read-only `inFlightSince` marker — if it is set and younger than `webhookInFlightWindowMs`, another worker is assumed to be running and this attempt is skipped.

A running webhook refreshes that marker as a heartbeat, so the window is a **staleness threshold, not a run-duration cap**: a run that legitimately takes an hour keeps its marker fresh the whole time and is never mistaken for a crash. What the window does bound is how long a *crashed* run keeps the slot locked — the marker stops being refreshed, goes stale after one window, and the next attempt (or the recovery sweep) takes over.

- **Raise it** if you see spurious skips because workers are heavily contended and heartbeats are being delayed. The cost is a slower rescue of genuinely crashed runs.
- **Lower it** to recover faster from crashed runs. The cost is a higher risk of two workers overlapping under load — and more heartbeat writes, since the heartbeat cadence tracks the window.

The marker is read-only over the API, and `reset` / `catchUp` deliberately leave it alone — it belongs to the worker holding the slot, not to the delta high-water mark. To stop *future* runs, set `when` to `"never"` (see [Pause and Stop Behavior](#pause-and-stop-behavior)); to stop the run currently holding the slot, call [`abort`](#aborting-a-run-in-progress); to release a slot held by a *crashed* worker, wait for the window to lapse or for the recovery sweep below — `abort` cannot help there, since it needs a live run to reach a checkpoint.

### Recovery sweep — `webhookRecoveryIntervalMs`

A background sweep runs every `webhookRecoveryIntervalMs` and repairs webhooks that fell out of the normal schedule chain. Each pass:

- clears in-flight markers older than `webhookInFlightWindowMs` (releasing slots held by crashed runs);
- schedules a fresh task for any **active** webhook (`when` set and not `"never"`) that no longer has one.

It never touches a paused or stopped webhook — a webhook whose `when` is `"never"` stays stopped. Recovery is not a substitute for fixing a failing webhook; it only restores webhooks that lost their schedule to a crash or an unclean shutdown.

Lowering the interval detects a lost schedule sooner at the cost of a periodic scan of every webhook. Because the next sweep is scheduled when the current one finishes, a change to this field takes effect only after the currently-pending sweep fires — expect up to one *old* interval of lag.

### Stale-snapshot retry — `internalTooOldMaxRetries` / `internalTooOldRetryDelayMs`

These are the two knobs behind the [per-request transient retry](#per-request-transient-retry-internal-targets). They apply **only** to internal-target calls (`out.http.url` starting with `api/v1/...`); external HTTP targets are unaffected.

`internalTooOldMaxRetries × internalTooOldRetryDelayMs` is an implicit wall-clock ceiling per failing operation — **150 s** at the defaults. Raising either value widens that ceiling, which also means a run can sit longer in a single operation before the failure reaches the scheduler; the recovery sweep accounts for this, so a webhook stuck in a long retry budget is not mistaken for a dead one.

Optimistic-lock conflicts are handled elsewhere and are not governed by these knobs — see the [retry section](#per-request-transient-retry-internal-targets).

### Unreachable target — `webhookUnreachableRetryMs`

The cadence for re-running a sync webhook whose external target is down or unreachable. Unreachable runs (connection failure, premature close, gateway 5xx, or rate-limit) reschedule on this fixed interval without consuming the attempts budget, so a prolonged outage never parks the webhook. See [the unreachable-target retry](#task-scheduler-retry-whole-run) for what counts as unreachable and what the webhook reads meanwhile.

### Idle backoff — `webhookIdleBackoff*`

`webhookIdleBackoffEnabled` switches [idle backoff](#idle-backoff) on for every webhook that has no `backoff` of its own; a webhook's `backoff: true` takes the three parameters from here, `backoff: false` opts out, and an object on the webhook overrides them. `webhookIdleBackoffMaxMs` is in milliseconds where a webhook's own `backoff.max` is `H:M:S`.

### Inspecting and tuning

```bash
# Inspect the current sync-webhook timings
curl -X GET -u ":banana" \
  "https://example.app.heads.com/api/v1/config/api~just(webhookInFlightWindowMs,webhookRecoveryIntervalMs,internalTooOldMaxRetries,internalTooOldRetryDelayMs,webhookUnreachableRetryMs,webhookIdleBackoffEnabled,webhookIdleBackoffAfter,webhookIdleBackoffFactor,webhookIdleBackoffMaxMs)"

# Adjust individual knobs (PATCH leaves every other config field untouched)
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/config/api" \
  -H "Content-Type: application/json" \
  -d '{
    "webhookInFlightWindowMs": 120000,
    "webhookRecoveryIntervalMs": 60000,
    "internalTooOldMaxRetries": 20,
    "internalTooOldRetryDelayMs": 5000
  }'

# Return a knob to its default
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/config/api" \
  -H "Content-Type: application/json" \
  -d '{ "internalTooOldRetryDelayMs": null }'
```

> **Once the document exists, an unset field reads back as its default.** `GET /v1/config/api` then reports the value actually in force. Before the first write the whole document reads `null`, and a `PATCH` answers `404`: create it with `PUT /v1/config/api` and a body of `{}` ([Configuration Examples → Config API](../guide/examples/configuration.md#config-api-system-settings)). To tell "explicitly set to the default value" apart from "never set", you'd have to track that yourself — for tuning purposes the two are equivalent. Send `null` to clear an override.

Changes take effect on the **next** run that reads the field: `internalTooOld*` at the start of the next retried operation, `webhookInFlightWindowMs` at the next claim or sweep, `webhookRecoveryIntervalMs` only after the currently-pending sweep fires, `webhookUnreachableRetryMs` at the next unreachable run, and the `webhookIdleBackoff*` knobs at the next reschedule.

---

## Security & Safety

### Authorized Scopes

A sync webhook reads and writes the API as its `oauth2Client`, with that client's scopes and no others. Give the client the scopes the `in` selection and `then.set` need, and `me` when a request uses a [webhook-context variable](#url-template-variables) such as `{api/v1/context/webhook/lastStart}`; `admin:read`, `admin` and the scope of a config panel or of a key-value store resolve the variable as well.

```json
{
  "oauth2Client": {"identifiers": {"clientID": "order-feed"}}
}
```

A webhook asks the token endpoint for nothing and holds no token. Each run reads the client's record and takes four things from it:

| From the client | What it is for | Without it |
|-----------------|----------------|------------|
| `identifiers.clientID` | The name the webhook's `oauth2Client` gives | The webhook is not scheduled; a run started by hand stops with `Webhook has no oauth2Client. …` |
| `scopes` | All the webhook may read and write: the read scope of what `in.url` selects, the scopes of what the selection names by reference, the write scope of what `then.set` writes, and `<panel>:read` for every config panel the webhook takes a value or a credential from | With an empty list the webhook is not scheduled, and a run started by hand stops with `Webhook's oauth2Client has no usable scopes. …`. With scopes that do not reach the collection of `in.url` the run succeeds and sends nothing |
| `node` | The company or store the webhook acts within | A run stops with `Webhook's oauth2Client has no node (tenant) set.` |
| The user that holds the client | A run needs one. The client is made under a user, with `POST /v1/users/{id}/oauth2Clients` | A run stops with `Webhook's oauth2Client is not bound to a user. The OAuth2 client needs an owning user.` That is a client written at `/v1/oauth2-clients` with no user, or one deleted under its user |

A run that stops with one of these texts parks the webhook: `when` reads `"never"`, `lastFailed` is set, `attempts` stays as it was and `errorDetails.stage` is `config`. A scope added to the client or cut from it applies to the next run. A parked webhook has no next run: mending the client (its scopes, its `node`) does not start it again. Write `when` again, or call `reactivate`, which takes the schedule back from `lastWhen`.

The client's `secret`, `grants`, `isConfidential` and token lifetimes play no part in a webhook: a client made with `identifiers.clientID`, `scopes` and `node` alone runs one. They matter when the same client also asks the token endpoint for tokens: see [OAuth2](oauth2.md), which says how a client is made.

The webhook itself is written under a key that holds `admin` or `admin:read` beside `advanced`. Under a key with neither, the write answers `200` and the webhook is stored without its client: read `oauth2Client` back after the write.

A sync webhook has no member `authorizedScopes`. A write that names it answers `200` and stores nothing, as for any member a webhook does not have, and `~just(authorizedScopes)` reads `null` as it does for any unknown name. A webhook without an `oauth2Client` is not scheduled (see [Authorization Check](#authorization-check)).

### Credential Security

- **Keep credentials in a config panel** - Name them as `<panel>/<member>` in `auth` and type the member `secret`: the webhook reads the value at run time, every API read of the webhook and of the panel outside `/v1/context` shows `********`, and an administrator rotates the key in the back office without touching the webhook. See [Configuration for a webhook](#configuration-for-a-webhook-config-panels)
- **Give the webhook's client the panel's own scope** - `<panel>:read` reads secrets in clear; a client that reaches the panel only through `admin:read` stops with a configuration error, and a URL placeholder under it interpolates the mask
- **A failed call keeps the headers it sent** - `errorDetails.requestHeaders` prints `[redacted]` for a header whose name holds `authorization`, `password`, `secret`, `token`, `apikey` or `api_key`, and prints any other header as it was sent, a header written from `auth.customHeader` included: `X-Api-Key` reads in clear there. See [What `errorDetails` shows of a header](#what-errordetails-shows-of-a-header)
- **A read masks by member name** - The credential members of `auth` read `********`, and the mask written back keeps the secret. A member of the same name elsewhere in `in` or `out` reads `********` too. A key written under any other name in a request's `headers` or `body`, or in its `url`, reads in clear. See [What a read shows of a secret](#what-a-read-shows-of-a-secret)
- **Use OAuth 2.0** when possible - Tokens are cached and refreshed automatically
- **Keep secrets out of `url`, `headers` and `body`** - They read in clear to every key that reads the webhook, and a URL is printed in `error` and `errorDetails`. Put a credential in `auth`, in `authorizationHeader` where the receiver takes it, and use authorized scopes for an `in` on the API itself
- **Scope hygiene** - Only authorize the minimum scopes needed

### What a read shows of a secret

The default read of a webhook has neither `in` nor `out`, so it shows no credential at all. Where `in` and `out` are read, at their own paths, under `~with(in,out)` or under `~withAll`, these members read `********`:

| Where | What reads `********` |
|-------|-----------------------|
| `auth.basic` | `password` |
| `auth.clientCredentials` | `client_secret` |
| `auth` | `authorizationHeader` |
| `auth.customHeader` | Every value |
| `auth.customSignin` | Every value in `headers`, and every value in `body` (a body that is one text reads `********` whole) |
| `auth.clientCertificate` | `privateKey`. `certificate` and `caCert` read in clear |
| `auth.sign` | `secret`, when it holds the key itself |
| `out.tds` | `password` |

**The mask goes by the member's name, wherever the name stands in `in` or `out`.** A member of a request's `headers` or `body` that is named `password`, `client_secret` or `authorizationHeader` reads `********` at any depth. So does every value of an object named `customHeader`, every value in the `headers` and the `body` of an object named `customSignin`, a `privateKey` in an object named `clientCertificate` and a `secret` in an object named `sign`. A `body` that is posted back as it was read loses each such member: the copy has the body without them, and the write answers `200`. Give a body member that the receiver needs another name, or write it again in the copy.

**Everything else reads in clear.** A request's `url`, and its `headers` and `body` under any other name, read as they were written:

```json
{
  "@type": "request",
  "method": "POST",
  "url": "https://api.vendor.example.com/items?api_key=vk-live-1f0c",
  "auth": { "@type": "authorization", "authorizationHeader": "********" },
  "headers": { "@type": "headers", "X-Api-Key": "vk-live-1f0c" },
  "body": { "token": "vk-live-1f0c", "data": "$this" }
}
```

A key placed in `headers`, in a query string or in a `body` under a name the mask does not go by is read by every key that reads the webhook, and it travels with a copy of the webhook. A URL is also printed in `error` and in `errorDetails` when a run fails on it, with every placeholder resolved: a `{<panel>/<member>}` in the address reads there as the value it stands for, a `secret` member included. Write a credential in `auth`: a header that carries a key goes in `auth.customHeader`, not in `headers`.

<a id="what-errordetails-shows-of-a-header"></a>
**`auth` keeps a key out of a read of `in` and `out`, and not out of `errorDetails`.** When a call to an external `out` fails, `errorDetails.requestHeaders` holds the headers that were sent, those written from `auth` included, with the value a `<panel>/<member>` reference resolved to. A header reads `[redacted]` there when its name holds `authorization`, `password`, `secret`, `token`, `apikey` or `api_key`, in upper or lower case; a header of any other name reads as it was sent:

| Reads `[redacted]` in `errorDetails.requestHeaders` | Reads in clear |
|---|---|
| `Authorization`, `X-Token`, `X-Auth-Token`, `X-Access-Token`, `X-Secret`, `X-Client-Secret`, `X-Password`, `Apikey`, `X-ApiKey`, `api_key` | `X-Api-Key`, `X-API-Key`, `Api-Key`, `X-Auth`, `X-Functions-Key`, `Ocp-Apim-Subscription-Key`, `Cookie` |

The hyphen in `X-Api-Key` is enough for the name to read in clear: a webhook with `"customHeader": {"X-Api-Key": "com.example.vendor/apiKey"}` reads `"X-Api-Key": "********"` in `out`, and after a call the receiver answers `400` to it reads `"X-Api-Key": "vk-live-1f0c"` in `errorDetails.requestHeaders`, until the next success or the next write of `when` clears it. `errorDetails` is read with `~with(errorDetails)` by every key that reads the webhook, which is every key with the `advanced` scope. So:

- Where the receiver takes the key in `Authorization`, write it in `auth.authorizationHeader`: that header reads `[redacted]`.
- Where the receiver names the header and the name reads in clear (`X-Api-Key` is the common one), the key is in `errorDetails` after every failed call. Give `advanced` only to keys that may read that key, and ask the receiver whether it takes another spelling: `X-ApiKey` reads `[redacted]`.

`basic.username`, a `sign.secret` that names a config panel member (`"secret": "com.example.vendor/signingSecret"`), `receive.pathToken` and `receive.verification.secret` read as written: a reference is not the secret. A key written as itself in `basic.username` reads in clear. The two `receive` members hold a reference always: a value of another shape answers `400` and is not stored. The other credential members (`authorizationHeader`, a `customHeader` value, `password`, `client_secret`, and a `sign.secret` written as the key itself) read `********` whether they hold the key itself or a reference.

```bash
GET /v1/sync-webhooks/com.example.hookId=H-1/out/http/auth
```

`200`:

```json
{
  "@type": "authorization",
  "clientCredentials": {
    "@type": "client credentials",
    "tokenUrl": "https://auth.example.com/oauth/token",
    "client_id": "your-client-id",
    "client_secret": "********"
  },
  "authorizationHeader": "********",
  "customHeader": { "@type": "custom header", "X-Api-Key": "********" },
  "sign": { "@type": "request signing", "scheme": "standard-webhooks", "secret": "********" }
}
```

This webhook stores three methods, and a request carries one: the first of `basic`, `clientCredentials`, `customSignin`, `authorizationHeader`, `customHeader` that is set, here `clientCredentials`. The `authorizationHeader` and the `customHeader` are not sent. `sign` is applied beside it. See [Authentication Options](#authentication-options).

`~metadata` says which members are secrets: `.../in/auth/basic/password~metadata` answers `"type": "secret?"`, and so do `client_secret`, `authorizationHeader`, a custom header value and the `tds` password. `sign.secret` answers `"type": "string"`, because it may hold a reference.

**The mask written back keeps the secret.** `********` where a secret is stored keeps the secret, in a `PATCH` of the webhook and in a `PUT` of `in` or `out`. A new text beside masks replaces that one secret. `********` where nothing is stored stores nothing.

**Take `@type` out of `customHeader` and of `customSignin.headers` before you write a read back.** Every name in these two is a header, `@type` included: a `customHeader` written as it reads, `{"@type": "custom header", "X-Api-Key": "********"}`, answers `200` and then reads `{"@type": "********", "X-Api-Key": "********"}`. The next run cannot send, and `error` reads `Unreachable: Failed to reach webhook 'out' endpoint '<url>': @type is not a legal HTTP header name`; an armed webhook repeats that run every minute without consuming an attempt. Write the member again without `@type` to mend it. A request's own `headers` take their `@type` back without storing it.

`"customHeader": null` and `"customSignin": null` are stored and read back as `null`. A `customSignin.body` may be stored as one text, but it is sent as a JSON string in double quotes, not as a form: see [Authentication Options](#authentication-options).

### Payload Safety

- Ensure external endpoints use HTTPS
- Validate that `out` URLs point to trusted destinations
- Review mapped type transformations to avoid leaking sensitive data

---

## Examples

### Minimal Sync: Push Inventory to External API

Push latest inventory items to an external system without any transformation:

```json
{
  "identifiers": { "com.example.syncId": "inventory-push" },
  "name": "Inventory Push",
  "description": "Push latest inventory items to external system",
  "when": "api/v1/now/+=0:5:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/products~with(stockLevels)"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://example.com/webhooks/inventory",
      "auth": {
        "authorizationHeader": "Bearer REPLACE_WITH_TOKEN"
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "inventory-push"}},
  "verboseLogging": false
}
```

### Full Example: Map, Sync, and Mark as Synced

A complete webhook with mapping, retries, and post-sync mutation. First, create the mapped type:

**Step 1: Create the mapped type**
```bash
POST /v1/mapped-types
{
  "identifiers": { "mappedTypeName": "com.example.people-export" },
  "active": true,
  "body": {
    "externalId": "identifiers/com.example.personId",
    "fullName": "fullName",
    "email": "contactMethods/email",
    "mainAddress": "addresses/main"
  }
}
```

**Step 2: Create the webhook referencing the mapped type**
```json
{
  "identifiers": { "com.example.syncId": "people-sync" },
  "name": "People Sync",
  "description": "Map people into external schema and mark synced flag",
  "when": "api/v1/now/+=0:10:0",
  "repeat": true,
  "maxAttempts": 3,
  "in": {
    "url": "api/v1/people~with(identifiers,addresses,contactMethods)"
  },
  "map": {
    "identifiers": { "mappedTypeName": "com.example.people-export" }
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://example.com/webhooks/people",
      "auth": {
        "basic": { "username": "api", "password": "REPLACE_WITH_PASSWORD" }
      }
    }
  },
  "then": {
    "set": {
      "identifiers": {
        "com.example.syncedAt": "'2024-01-15T10:00:00Z'"
      }
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "people-sync"}},
  "verboseLogging": true
}
```

A text value in `then.set` is read as a selector on the receiver's answer. A fixed text is written inside single quotes, as the date above is (and `'true'` in [4. Apply Post-Sync Actions](#4-apply-post-sync-actions-then)). Without them the words `true` and `false` are read as booleans (on an identifier, which is a text, the run then fails after the send with `Error while executing: Type mismatch`), and any other text is read as a member of the answer. When the answer has no such member, a member inside an object such as `identifiers` is left out and the run ends as a success; a key at the top level of `then.set` is written as `null`, which clears the member, unless the key ends in `?`.

### Testing with a Sandbox Endpoint

For development and testing, use a request logging service:

```json
{
  "identifiers": { "com.example.id": "test-webhook" },
  "name": "Test Webhook",
  "when": "api/v1/now/+=0:0:10",
  "repeat": false,
  "in": {
    "url": "api/v1/products~take(5)"
  },
  "out": {
    "http": {
      "method": "POST",
      "url": "https://webhook.site/your-unique-id"
    }
  },
  "oauth2Client": {"identifiers": {"clientID": "test-webhook"}},
  "verboseLogging": true
}
```

**Tips for testing:**
- Use `verboseLogging: true` to see detailed execution logs
- Set `repeat: false` for one-time test runs
- Use short `when` intervals (e.g., `+=0:0:10` for 10 seconds)
- Check the `error` field if the webhook stops unexpectedly
- The example has no `maxAttempts`, so there is no retry: its first failure sets `when` to `"never"`. Add `maxAttempts` to a webhook that is to retry

### OAuth 2.0 Client Credentials Authentication

For outgoing requests that require OAuth 2.0 client credentials:

```json
{
  "method": "POST",
  "url": "https://example.com/webhooks/sync",
  "auth": {
    "clientCredentials": {
      "tokenUrl": "https://example.com/oauth2/token",
      "client_id": "com.example.vendor/clientId",
      "client_secret": "com.example.vendor/clientSecret",
      "scope": "webhook.write"
    }
  }
}
```

The webhook automatically fetches and caches access tokens, refreshing them when they expire. `clientId` and `clientSecret` are members of the `com.example.vendor` config panel; the webhook's `oauth2Client` holds `com.example.vendor:read`.

### Config Panel Members in URL Templates

A config panel holds the configuration that varies per environment — base URLs, page sizes, tenant codes, region selectors, feature flags — beside the secrets, and a URL template reads a member with `{<panel>/<member>}`. The administrator changes the values in the back office; the webhook picks them up on its next run.

```bash
# The panel, once (config scope). A typed schema, and the values
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/config-panels" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"name": "com.example.vendor"},
    "schema": {
      "vendor configuration": {
        "description": "The vendor sync.",
        "members": {
          "apiKey":     {"type": "secret", "description": "Vendor API key.", "requiredOnCreate": true},
          "tenantCode": {"type": "string", "description": "Our tenant at the vendor."},
          "pageSize":   {"type": "number", "description": "Items per page."}
        }
      }
    },
    "configurationType": "vendor configuration",
    "configuration": {"apiKey": "vk-live-…", "tenantCode": "ACME", "pageSize": 100}
  }]'

# The webhook's `in.url` reads the members; the API key goes on a header
# → resolves to:  https://api.vendor.example.com/products?tenant=ACME&limit=100
curl -X PATCH -u ":banana" \
  "https://example.app.heads.com/api/v1/sync-webhooks/com.example.id=product-sync" \
  -H "Content-Type: application/json" \
  -d '{
    "in": {
      "url": "https://api.vendor.example.com/products?tenant={com.example.vendor/tenantCode!}&limit={com.example.vendor/pageSize}",
      "method": "GET",
      "auth": {"customHeader": {"X-API-Key": "com.example.vendor/apiKey"}}
    }
  }'

# Change a value later: the administrator's route, or the back office form
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.vendor/configuration/pageSize" \
  -H "Content-Type: application/json" \
  -d '250'
```

`tenantCode` is written strict (`!`): a run without it fails at resolution instead of calling the vendor with `tenant=null`. `pageSize` is not, so a missing value reaches the vendor as `limit=null` — write the strict form for anything the request cannot do without. The webhook's `oauth2Client` holds `com.example.vendor:read`; see [Working with the Configuration Store](working-with/configuration-store.md).

### Pause and Stop Behavior

To pause or stop a webhook:

- **Pause/stop:** Set `"when": "never"` to prevent further executions
- **One-time run:** If `repeat` is `false`, the webhook automatically sets `when` to `"never"` after a successful run
- **Resume:** Set `when` to a valid schedule expression (e.g., `"api/v1/now/+=0:5:0"`) to restart

```bash
# Pause a webhook
PATCH /v1/sync-webhooks/com.example.syncId=my-webhook
{ "when": "never" }

# Resume a webhook
PATCH /v1/sync-webhooks/com.example.syncId=my-webhook
{ "when": "api/v1/now/+=0:5:0" }
```

Pausing only affects **future** runs — a run that is already executing keeps going until it finishes. To stop that one too, follow the pause with [`abort`](#aborting-a-run-in-progress):

```bash
# Stop the run that is executing right now (400 if none is)
PATCH /v1/sync-webhooks/com.example.syncId=my-webhook
{ "abort": true }
```

Aborting on its own is not a pause: the aborted run reschedules on the normal `when` cadence.

---

## Troubleshooting

### Webhook Not Running

| Symptom | Cause | Solution |
|---------|-------|----------|
| `when` is `"never"` | Webhook stopped due to error or exhausted attempts | Check `error` field, fix the issue, reset `when` |
| `when` is armed and `error` is set | The webhook is retrying; `error` is the last attempt's message | Read `error` and `errorDetails`; the run will retry on its own until `maxAttempts` |
| `error` is empty but `lastFailed` is recent | A later run succeeded; the failure's text is kept in `lastError` | Read `lastError` for what went wrong; `reset` or `catchUp` clears it |
| `next` is in the past | Task queue delay or system restart | The webhook will run on next queue processing |
| `when` is `"never"` and `errorDetails.stage` is `schedule` | The webhook has no `oauth2Client` (`reason` `no oauth2Client`), or its client has no scopes (`reason` `no scopes`) | Set `oauth2Client`, or give the client its scopes, then write `when` again |
| `when` is `"never"`, `errorDetails.stage` is `config` and `error` begins `Webhook's oauth2Client` | The client has no scopes, no `node`, or no user that holds it | See [Authorized Scopes](#authorized-scopes); correct the client, then write `when` again |
| `when` is `"never"`, `errorDetails.stage` is `config` and `error` begins `Webhook has no oauth2Client.` | A run was started by hand on a webhook that has no `oauth2Client` | Set `oauth2Client`, then write `when` again |
| Runs succeed and nothing is sent, `error` is `null` | The first run of a selection on `/after/{…lastStart…}`; or a client that holds none of `me`, `admin:read`, `admin` and the scope of a config panel or of a key-value store, for which the `lastStart` placeholder resolves to the text `null`; or an `out` written without the `http` member, which is not stored | See [Pulling Changes Without Losing Any](../guide/pulling-changes.md#what-can-go-wrong); read `out` back and write it as `{"http": {…}}` |

### Common Errors

| Error | Cause | Solution |
|-------|-------|----------|
| `"Cannot schedule 'WebHook '<name>'' — webhook has no oauth2Client. … Webhook paused."` | The webhook has no `oauth2Client` | Set `oauth2Client`, then write `when` again |
| `"Webhook has no oauth2Client. Set one (with a node and at least one scope) to enable execution."` | A run was started by hand (`runOnce`) on a webhook that has no `oauth2Client`. The run sends nothing, `when` reads `"never"`, `lastFailed` is set, `attempts` stays `0` and `errorDetails.stage` is `config` | Set `oauth2Client`, then write `when` again |
| `"Webhook's oauth2Client has no usable scopes. Add scopes to the OAuth2 client."` | A run was started by hand on a webhook whose client has an empty `scopes`. The webhook parks in the same way, with `errorDetails.stage` `config` | Give the client the scopes the run needs |
| `"Cannot schedule 'WebHook '<name>'' — its oauth2Client has no usable scopes. Add scopes to the OAuth2 client, then unpause the webhook. Webhook paused."` | The webhook's client has an empty `scopes`. `when` reads `"never"` and `errorDetails` carries `"stage": "schedule"` and `"reason": "no scopes"` | Give the client the scopes the run needs, then write `when` again |
| `"Webhook's oauth2Client has no node (tenant) set."` | A run started on a webhook whose client has no `node`. The webhook parks with `errorDetails.stage` `config` | `PATCH /v1/oauth2-clients/clientID=<id>` with the `node`, then write `when` again |
| `"Webhook's oauth2Client is not bound to a user. The OAuth2 client needs an owning user."` | A run started on a webhook whose client no user holds: the client was written at `/v1/oauth2-clients`, or deleted under its user, which takes it off the user and leaves the record. The webhook parks with `errorDetails.stage` `config` | Make the client under a user, with `POST /v1/users/{id}/oauth2Clients`, name it on the webhook, then write `when` again |
| `"Error while executing: Request to {url} with item N in sequence failed with: {status}: {statusText} – {body}"` | External endpoint returned non-2xx status | Check `out.http.auth` credentials and external API permissions |
| `"Error while getting date for 'when' using '<when>': The response for '<path>' was not a date. Result was: <result>. Could be a permissions issue."` | Invalid `when` expression | Ensure `when` URL returns a date-time value, or check authorized scopes |
| `"Invalid configuration for client credentials. Missing tokenUrl, client_id"` | Missing OAuth fields | Provide all required fields: `tokenUrl`, `client_id`, `client_secret`, `scope` |
| `"Invalid configuration for basic auth. Missing password."` | Basic auth without password | Provide the password field |
| `"Config panel credential is masked: the webhook's client reads the panel through admin:read; give it <panel>:read or admin"` | A credential names a config panel member, and the webhook's `oauth2Client` reaches the panel only through `admin:read`, which masks secrets | Grant the client `<panel>:read` (or `:write`, or `admin`). See [Configuration for a webhook](#configuration-for-a-webhook-config-panels) |
| `"Config panel credential is missing or not a string"` | A credential names a panel member that does not exist, is not a string, or is on a panel the client's scopes do not reach | Check the member name and type on `/v1/config-panels/<name>~with(schema)` and the client's scopes |
| The webhook saved (`200`) with a reference to a panel or member that does not exist, or that the client's scopes do not reach | Only the *form* of a reference is checked on write; whether the panel and member exist, whether the member is a string and whether the client reaches it are checked when the value is used | The first run stops with `Config panel credential is missing or not a string`. Check the reference against `/v1/config-panels/<name>~with(schema)` and the client's scopes before arming the webhook |
| `"Error while executing: The request was invalid and could not be processed."` on a webhook whose URL, body or `then.set` holds a strict placeholder | A strict `{<panel>/<member>!}` placeholder found no value | Set the value on the panel, or drop the `!` to let the text `null` through |
| `400` with the details ``A sync webhook polls (`in`) or is pushed to (`receive`), never both. Clear `in` first.`` | A write gives `receive` to a webhook that has `in`, or names both | Take `in` off the webhook first |
| `400` with the details ``A sync webhook polls (`in`) or is pushed to (`receive`), never both. Clear `receive` first.`` | A write gives `in` to a webhook that has `receive` | Take `receive` off the webhook first |
| `400` with the details `` `receive.verification` is required: an unverified delivery is never stored.`` | A write names `receive` without `verification`, a `PATCH` of one member of `receive` among them | Send `receive` whole |
| `400` with the details `` `receive.pathToken` must name a config panel secret by its path (e.g. `com.partner.configuration/pathToken`).``, or the like for `receive.verification.secret` | The member holds a value that is not of the shape `<panel>/<member>` | Put the value in a `secret` member of a config panel and name the member |
| `abort` rejected with `400` | No run is in flight — `inFlightSince` is empty or has gone stale | Nothing is running to stop. To prevent *future* runs, pause the webhook (`when: "never"`). See [Aborting a Run in Progress](#aborting-a-run-in-progress) |
| `"Previous run was aborted by operator request."` in `error` | An operator called `abort` on a webhook that has a schedule, and the run stopped at its next checkpoint, up to half a minute after the request | Informational, not a failure — no attempt was consumed and `lastStart` is unchanged. It clears on the next clean run |

### What went wrong in a run

`error` holds the message of the last failed attempt. `errorDetails` holds the rest: it is set whenever `error` is, and it is not in the default read.

```bash
GET /v1/sync-webhooks/com.example.id=my-webhook~just(error,lastError,lastFailed,when)~with(errorDetails)
```

On a webhook that has not failed, both read `null`:

```json
{ "@type": "sync webhook", "error": null, "lastError": null, "lastFailed": null, "when": "never", "errorDetails": null }
```

`errorDetails.stage` names what failed, and decides which other members are there. `timestamp` is always present, and `error` holds the error that was thrown (`message`, `stack`, `errorClass`, `code`) where one was.

| `stage` | What failed | Members beside `stage` and `timestamp` | What to do |
|---------|-------------|-----------------------------------------|------------|
| `out.http` | The call for one item | `item`, `method`, `urlTemplate`, `resolvedUrl`, `sourceInput`, `mappedOutput`, `requestBody`, `responseData` (`responseData` reads `"{}"` whatever the receiver answered), and for an external `out` `requestHeaders` and `responseHeaders` (a header whose name holds `authorization`, `password`, `secret`, `token`, `apikey` or `api_key` reads `[redacted]`; any other, `X-Api-Key` among them, reads as sent: [What `errorDetails` shows of a header](#what-errordetails-shows-of-a-header)) | Read `error` for the receiver's status and body (`… failed with: 400: Bad Request – <body>`) and `requestBody` for what was sent; correct the mapping or the receiver |
| `run` | The run, before or outside a call for one item | `transient`: `true` for a conflict with another write or a stale snapshot, which is retried within seconds | Wait when `transient` is `true`; read `error` otherwise |
| `config` | The webhook's configuration | — | Correct the webhook or the config panel it names ([Common Errors](#common-errors)) |
| `unreachable` | A target could not be reached | `endpoint` (`in`, `out`, `signin` or `token`) and `url` | Check the address and the network; the run is repeated without consuming an attempt ([Unreachable target](#unreachable-target--webhookunreachableretryms)) |
| `schedule` | `when` did not resolve to a time | `when`, with `reason` or `result` | Correct `when` ([Scheduling with `when`](#scheduling-with-when)) |
| `abort` | An operator stopped the run of a webhook that has a schedule. On a paused webhook the abort stores no `errorDetails` | `reason` (`operator`) | Nothing: see [Aborting a Run in Progress](#aborting-a-run-in-progress) |

A run that passed over one item's failure and then ended on another error describes the error that ended the run (stage `run`), not the earlier item's.

`error` and `errorDetails` are cleared together: by the next successful run, by setting `when`, and by `runOnce`, `reactivate` and `catchUp`. After a recovery `lastError` still says what the last failure was.

**A `then.set` that is pending.** When the send answered `2xx` and `then.set` failed, the element is not sent again: the next run applies `then.set` from the stored response ([Apply Post-Sync Actions](#4-apply-post-sync-actions-then)). To send it again on purpose, run `reset`.

**What a run writes to the log.** The server's log is read by whoever operates the installation, not through the API. Four lines are worth knowing when you ask for it:

| Log line | When |
|----------|------|
| `response body (<status>)` followed by the body as compact JSON, on one line | A successful `out` call for the first item of each page (or batch), when the webhook has `"verboseLogging": true`. The items after it are not logged |
| `<name> 'in' is unreachable; tried '<url>'; retrying in 1 min without consuming an attempt.` | Once for each run that could not reach a target |
| `selected 0` | A run that found nothing |
| `then.set pending — retrying then.set only` | A run that applies a `then.set` left over from an earlier send, when the webhook has `"verboseLogging": true` |

A run that resumes a paginated selection logs `Resuming pagination from page <n> (strategy '<name>')` once, when the webhook has `"verboseLogging": true`.

### Copying a webhook without its secrets

The credential members of `auth` read `********` ([What a read shows of a secret](#what-a-read-shows-of-a-secret)), so a copy made from a read does not carry them. The default read is not enough to copy from: it has no `in`, `receive`, `out`, `map`, `then`, `oauth2Client` or `backoff`. Ask for them:

```bash
# Read it where it works
GET /v1/sync-webhooks/com.example.id=my-webhook~with(in,receive,out,map,then,oauth2Client,backoff)
```

The body is not posted as it reads. Before you send it to another tenant:

| In the body as read | Do this | Otherwise |
|---------------------|---------|-----------|
| `identifiers.key`, on the webhook, on `map` and on `oauth2Client` | Take every one out | A key the target does not have is `400` `failed indexing`, `Found no matching 'sync webhook' using this index. Check identifiers.` (or `'mapped type'`), and nothing is made |
| `map`, which reads the whole mapped type | Send the reference alone: `{"identifiers": {"mappedTypeName": "…"}}`. Make the mapped type on the target first | A `body` beside the reference replaces the body of that mapped type on the target; a name the target does not have creates an inactive mapped type with no body ([Transform Data](#2-transform-data-map)) |
| `oauth2Client`, which reads the whole client | Send the reference alone: `{"identifiers": {"clientID": "…"}}`. Make the client on the target first, under a user, with its `scopes` and `node` | A `clientID` the target does not have answers `200` and creates a client no user holds, which runs nothing ([Authorized Scopes](#authorized-scopes)) |
| `"@type"` in `auth.customHeader` and in `auth.customSignin.headers` | Take it out | It is stored as a header named `@type`, and no run can send |
| A member of a request's `headers` or `body` named `password`, `client_secret` or `authorizationHeader`, which reads `********` | Write it again with its value | The copy is stored without the member, and the write answers `200` ([What a read shows of a secret](#what-a-read-shows-of-a-secret)) |
| `when` | Send `"never"` | The copy is armed as soon as it is written |
| `error`, `lastError` and the `last…` times | Leave them out | They describe the runs of the original |

```bash
# Create it elsewhere, paused
POST /v1/sync-webhooks
[{
  "identifiers": {"com.example.id": "my-webhook"},
  "name": "…",
  "when": "never",
  "in": { … },
  "out": { … },
  "map": {"identifiers": {"mappedTypeName": "com.example.product-export"}},
  "oauth2Client": {"identifiers": {"clientID": "order-feed"}}
}]
```

`********` where nothing is stored stores nothing, so the copy has no credentials: its `authorizationHeader` and `password` are absent, and a `customHeader` has lost the header, name and value. Four credential members read as written and so travel with the copy: `basic.username`, a `sign.secret` that names a config panel member (`<panel>/<member>`), `receive.pathToken` and `receive.verification.secret`. Where one of them is a reference, the secret itself then lives in the target tenant's panel. Before you arm the copy, write every other credential again, as itself or as a `<panel>/<member>` reference.

What is not in `auth` travels under any name the mask does not go by: a key written in a request's `url`, or in its `headers` or `body` under such a name, reads in clear and is in the copy. A member of `headers` or `body` named `password`, `client_secret` or `authorizationHeader` does not travel.

### Checking Status

```bash
# View webhook configuration and status
GET /v1/sync-webhooks/com.example.id=my-webhook

# Check specific fields
GET /v1/sync-webhooks/com.example.id=my-webhook~just(error,lastError,lastFailed,lastSuccess,attempts,next,when)

# Is a run executing right now, and is an abort pending?
GET /v1/sync-webhooks/com.example.id=my-webhook~just(inFlightSince,abortRequestedAt,error)
```

### Resetting a Failed Webhook

To restart a webhook that stopped due to errors:

```bash
# Reset attempts and set a new schedule
PATCH /v1/sync-webhooks/com.example.id=my-webhook
{
  "attempts": 0,
  "when": "api/v1/now/+=0:0:30"
}
```

---

## Related Documentation

- [Mapped Types](mapped-types.md) - Data transformation for sync webhooks
- [Query Operators](operators.md) - Filter and transform data in `in` requests
- [Pagination](pagination.md) - Pagination for the CommerceOS API itself (vs. external API pagination configured on `in` requests)
- [Overview](overview.md) - API authentication and basics
- [Pulling Changes Without Losing Any](../guide/pulling-changes.md) - A delta pull keyed on `lastStart`, from setup to a failed run
