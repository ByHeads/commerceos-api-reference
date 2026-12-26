# Configuration as Files: Apply, Then Assert

How to keep a tenant's configuration in a repository and deploy it with requests that are safe to send on every run. At the end you have a config panel with its schema, the values your files own beside the values an administrator owns, two secrets that no file holds, a key-value store with its first keys, one tenant setting, and one request that says whether the tenant holds all of it.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [Assert](../reference/assert.md) | [Working with the Configuration Store](../reference/working-with/configuration-store.md) | [Configuration examples](examples/configuration.md#config-panels)

---

## Before You Start

**The key needs the `config` scope, and nothing else.** `config` reaches the three places this guide writes: `/v1/config-panels`, `/v1/key-value-stores` and the documents under `/v1/config`. The broad `write:api` scope holds it.

- `PUT /v1/assert` has no scope of its own, and reads each path under the caller's scopes. Every path this guide asserts is on the three routes above, so the same key runs the assert.
- `/v1/random` is open to every credential.
- A `config` key reads every secret as `********`. The deployment never needs a secret back, so that is the key to give a pipeline. The integration reads its panel in clear at `/v1/context/com.example.carrier` under the panel's own scope, `com.example.carrier:read` ([Scopes](../reference/working-with/configuration-store.md#scopes)).

**The story.** A carrier integration is configured through a panel, `com.example.carrier`, and keeps its state in a key-value store, `com.example.carrier-state`. The repository holds one file for each thing it deploys:

```
config/
├── panels/com.example.carrier.json         the panel: its title and schema
├── values/com.example.carrier.json         the values this repository owns
├── stores/com.example.carrier-state.json   the store and its first keys
├── settings/retail.json                    members of /v1/config/retail
└── assert.json                             what the tenant holds after a deployment
```

No file holds a secret. The carrier's API key comes from the pipeline's secret store ([step 4](#step-4--a-secret-written-once-and-the-mask-after)) and the webhook key is made by the server ([step 5](#step-5--a-secret-made-at-random-once)).

Every request below can be sent again with the same body and leaves the tenant as it was. That is what makes "apply everything on every run" a safe deployment.

---

## Step 1 — The Panel and Its Schema

`config/panels/com.example.carrier.json` declares the panel: a schema of named types and the type the values are an instance of. It carries no `configuration`, so applying it never touches a value.

```json
{
  "identifiers": {"name": "com.example.carrier"},
  "title": {"en-US": "Example Carrier"},
  "schema": {
    "carrier configuration": {
      "description": "The settings of the carrier integration.",
      "members": {
        "apiKey": {"type": "secret?", "description": "The key the integration sends to the carrier."},
        "webhookKey": {"type": "secret?", "description": "The key the carrier sends with its callbacks."},
        "defaultService": {"type": "'standard' or 'express' or 'pickup'", "description": "The service booked when the order names none."},
        "sender": {"type": "carrier sender?", "description": "The address printed as sender."},
        "parcels": {"type": "carrier parcel[]?", "description": "Parcel presets."},
        "since": {"type": "date-time?", "description": "Bookings before this instant are ignored."}
      }
    },
    "carrier sender": {
      "description": "A postal address.",
      "members": {
        "name": {"type": "string?", "description": "Sender name."},
        "city": {"type": "string?", "description": "City."}
      }
    },
    "carrier parcel": {
      "description": "A parcel preset.",
      "members": {"weightKg": {"type": "number", "description": "Weight."}}
    }
  },
  "configurationType": "carrier configuration"
}
```

A `PUT` at the panel's name creates it, and changes it when it is there:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier" \
  -H "Content-Type: application/json" \
  -d @config/panels/com.example.carrier.json
```

The answer is `200` with the panel. Its values are empty, and `configurationHash` is a hash of the panel's name, its schema and type, and its values, so it reads a value for a panel with none:

```json
{
  "@type": "config panel",
  "identifiers": { "@type": "config panel identifiers", "key": "…", "name": "com.example.carrier" },
  "configuration": {},
  "configurationHash": "HsBk2Z_F4nwIOM1O0dFHUN1Jmb7nSFJoNznavuPTL5c"
}
```

The schema decides what every later step may write, so read a member's type from the server and not from memory. `~metadata` answers it, for one member or for the values as a whole:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/defaultService~metadata"
```
```json
{ "type": "'standard' or 'express' or 'pickup'", "description": "The service booked when the order names none." }
```

What a schema may hold, and what it refuses, is in [Configuration examples → Config Panels](examples/configuration.md#config-panels).

---

## Step 2 — Write Only the Values You Own

A panel is shared ground. An administrator fills in part of it in the back office, and the repository owns the rest. Here the administrator has entered the parcel presets, the sender's name and a start date, and the panel holds:

```json
{ "parcels": [{ "weightKg": 2 }, { "weightKg": 5 }], "sender": { "name": "Example AB" }, "since": "2026-10-01T00:00:00.000Z" }
```

To follow along, write these values first, in the administrator's place. The answer is `200` with the values above.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration" \
  -H "Content-Type: application/json" \
  -d '{"parcels": [{"weightKg": 2}, {"weightKg": 5}], "sender": {"name": "Example AB"}, "since": "2026-10-01T00:00:00.000Z"}'
```

`config/values/com.example.carrier.json` names the values the repository owns and no others:

```json
{"defaultService": "express", "sender": {"city": "Göteborg"}}
```

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration" \
  -H "Content-Type: application/json" \
  -d @config/values/com.example.carrier.json
```

The answer is `200` with every value after the write. The body was merged into the values held: `parcels` and `since` are kept, and inside the group `sender` the name is kept beside the new city.

```json
{
  "parcels": [{ "weightKg": 2 }, { "weightKg": 5 }],
  "sender": { "name": "Example AB", "city": "Göteborg" },
  "since": "2026-10-01T00:00:00.000Z",
  "defaultService": "express"
}
```

A list is the exception to the merge: a list in the body replaces the list held. Leave `parcels` out of the file while the administrator owns it.

Applying the panel file of step 1 again keeps the values too. The same `PUT` answers `200` with `"configuration"` as above, so the schema and the values deploy apart.

**Two refusals meet a values file here.** A key the schema does not declare is `400`, and nothing is written:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Unknown config panel member 'defualtService'"
}
```

Inside a group the message names the group's type: `Unknown member 'town' of 'carrier sender'`. A value outside the member's type (`"defaultService": "overnight"`) is `400` `failed coercion`, with the member in `failedCoercions[].path`:

```json
{
  "@type": "failed coercion",
  "error": "Invalid data format. A value could not be coerced to the expected target type.",
  "targetType": "'standard' or 'express' or 'pickup'",
  "failedCoercions": [
    { "success": false, "path": "defaultService", "targetType": "'standard'", "inputValue": "overnight",
      "inputType": "string", "message": "The input value was not a valid 'standard'" },
    "…"
  ],
  "suggestion": "Check 'failedCoercions' above. Somewhere in your input data one or more values could not be converted to their expected target types."
}
```

Both stop a typing error in a file at the deployment, before the integration reads the panel.

---

## Step 3 — `null` Removes

Left out means kept, so a value is not removed by deleting its line from the file. The file says `null`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration" \
  -H "Content-Type: application/json" \
  -d '{"since": null}'
```

The answer is `200`, and `since` is gone:

```json
{
  "parcels": [{ "weightKg": 2 }, { "weightKg": 5 }],
  "sender": { "name": "Example AB", "city": "Göteborg" },
  "defaultService": "express"
}
```

Sent again, the request answers `200` with the same values. Keep the `null` in the values file for as long as the value must stay away: it removes what an administrator enters in the meantime, and step 8 asserts it.

```json
{"defaultService": "express", "sender": {"city": "Göteborg"}, "since": null}
```

---

## Step 4 — A Secret Written Once, and the Mask After

The carrier's API key is not in the repository. The pipeline takes it from its secret store and writes it at the member's own path, when the key is issued and each time it is replaced:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/apiKey" \
  -H "Content-Type: application/json" \
  -d '"k-1"'
```

The answer is `200` with the mask. On this route a secret reads `********` whatever the key's scopes:

```json
"********"
```

After that the values file has two ways to live with the secret, and both keep it. It can leave `apiKey` out (left out means kept), or carry the mask, which changes nothing when written back. The second lets a file that was made from a read be applied as it is:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration" \
  -H "Content-Type: application/json" \
  -d '{"apiKey": "********", "defaultService": "express", "sender": {"city": "Göteborg"}, "since": null}'
```

The answer is `200`:

```json
{
  "parcels": [{ "weightKg": 2 }, { "weightKg": 5 }],
  "sender": { "name": "Example AB", "city": "Göteborg" },
  "defaultService": "express",
  "apiKey": "********"
}
```

The secret is still `k-1`: the integration reads that value at `/v1/context/com.example.carrier/apiKey`. A `config` key cannot read it, but it can see that nothing moved. `configurationHash` changes with the values, a secret included (and with the schema, which this request does not touch), and reads the same before and after the request:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier~just(configurationHash)"
```
```json
{ "@type": "config panel", "configurationHash": "ASHqrri2V5b68dsxNRRx9u0zST4zsSwMKAe6LMJuFZk" }
```

**`null` removes a panel's secret; an empty text does not.** `""` written to `apiKey` answers `200` `"********"` and stores an empty text: the integration reads `""`, and the secret counts as set, so the `"is not": null` of step 8 holds for it. A pipeline whose secret variable is empty must stop before this request, not send it. `{"apiKey": null}` answers `200` with the values without `apiKey`. This is a panel's secret: on a credential's secret an empty text clears, as `null` does ([Credentials](../reference/credentials.md#secrets-go-in-they-never-come-out)). The rules of the mask are in [Common Gotchas → 33](../reference/common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing).

---

## Step 5 — A Secret Made at Random Once

The webhook key is a secret nobody has to choose: the carrier is told it once and sends it with its callbacks. The server makes it. A [write envelope](../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value) at the secret's own path stores a text from [`/v1/random`](../reference/overview.md#random-text-v1random), and its condition `!$this` holds only while the panel has no such value:

```bash
curl -g -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration/webhookKey" \
  -H "Content-Type: application/json" \
  -d '{"@if": "!$this", "@resolveValue": "api/v1/random([0-9A-F]{32})"}'
```

The answer is `200` with the mask, and the panel holds a new key of 32 hexadecimal characters:

```json
"********"
```

The hash has moved with it:

```json
{ "@type": "config panel", "configurationHash": "-Ng5xET3JvsNp-0WKMkshRRbq0xH482OmbjL_Un2nMM" }
```

**Sent again, the request changes nothing.** It answers `200` `"********"`, the hash reads `-Ng5xET3JvsNp-0WKMkshRRbq0xH482OmbjL_Un2nMM` as before, and the integration reads the same key. Without `"@if": "!$this"` every deployment would make a new key and the carrier's callbacks would fail after each one: `random` runs on every write that reaches it.

**The envelope works at the path of one value, not inside a body of values.** The same envelope as the value of `webhookKey` in the values file is `400`:

```json
{
  "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Unknown member '@if' of 'secret'"
}
```

So this step is a request of its own in the deployment, not a line in `values/com.example.carrier.json`.

---

## Step 6 — A Key-Value Store Made Once

The integration keeps a cursor between its runs, and the repository decides which stores the integration is switched on for. Both live in a key-value store. Its name cannot be the panel's: one name is a panel or a store, and `PUT /v1/key-value-stores/com.example.carrier` answers `409`:

```json
{
  "@type": "state conflict",
  "error": "The request conflicts with the current state of the resource.",
  "details": "A config panel is named com.example.carrier"
}
```

`config/stores/com.example.carrier-state.json` makes the store `com.example.carrier-state` with its first keys. The condition is on the store's body: `"@if": "!$this"` holds only while there is no such store, and `@value` holds the keys.

```json
[{
  "identifiers": {"name": "com.example.carrier-state"},
  "@if": "!$this",
  "@value": {"cursor": {"since": "2026-01-01T00:00:00Z"}, "rollout": "pilot"}
}]
```

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores" \
  -H "Content-Type: application/json" \
  -d @config/stores/com.example.carrier-state.json
```

The answer is `200` with the store. A store reads without its keys:

```json
[{ "@type": "key value store", "identifiers": { "@type": "key value store identifiers", "name": "com.example.carrier-state" } }]
```

`/keys` lists them, in alphabetical order:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.carrier-state/keys"
```
```json
["cursor", "rollout"]
```

**The next deployment does not reset the cursor.** The integration has moved it to `2026-12-22T09:30:00Z` in the meantime. The same `POST` answers `200` with the same body as above, and the cursor is where the integration left it:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.carrier-state/cursor"
```
```json
{ "since": "2026-12-22T09:30:00Z" }
```

**A key the repository owns is written without the condition.** The body of a store names keys as a panel's values name members: a key it leaves out is kept.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.carrier-state" \
  -H "Content-Type: application/json" \
  -d '{"rollout": "all"}'
```

The answer is `200` with the store. `rollout` reads `"all"`, and `cursor` still reads `{"since": "2026-12-22T09:30:00Z"}`.

The merge ends at the key. A write to a key replaces the document under it whole, and `@if`, `@value` and `@resolveValue` in a document are data, not directives. That is why "made once" is said on the store's body ([the administrator's route](../reference/working-with/configuration-store.md#the-administrators-route-v1key-value-stores)).

---

## Step 7 — A Tenant Setting

The tenant's own settings are documents under `/v1/config`, shared by everyone who works in the tenant. Read a document before you write it. The repository owns one member of `/v1/config/retail`, the host that import requests come from, in `config/settings/retail.json`:

```json
{"importHostnameFilter": "retail01.example.com"}
```

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/config/retail"
```

The answer is `200`. Here the document exists and holds nothing:

```json
{ "@type": "retail config" }
```

On a tenant where nobody has written the document the answer is `200` `null`, and that matters for the method: a `PATCH` of a document that reads `null` answers `404` `The requested resource was not found.` and writes nothing. Apply a settings file with `PUT`. It creates the document where there is none, and where there is one it writes the members the body names and keeps the others ([Reading and writing a document](examples/configuration.md#config-api-system-settings)).

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config/retail" \
  -H "Content-Type: application/json" \
  -d @config/settings/retail.json
```

The answer is `200` with the document:

```json
{ "@type": "retail config", "importHostnameFilter": "retail01.example.com" }
```

A value of the wrong type (`"importHostnameFilter": 5`) is `400` `failed coercion`, `Invalid data format. A value could not be coerced to the expected target type.`, with `"path": "retail/importHostnameFilter"` in `failedCoercions`, and nothing is stored.

To take a setting back, the file says `null` for the member: `{"importHostnameFilter": null}` answers `200` `{"@type": "retail config"}`. A `DELETE` of the document, and a `PUT` of `null` at it, answer `200` and change nothing.

The secrets of these documents (`password` and `importKey` here) follow steps 4 and 3: written from the secret store, masked in every read, kept when left out, removed by `null`. Some documents switch something on for the whole tenant, the e-mail provider among them: read [the table of documents](examples/configuration.md#config-api-system-settings) before a file names one.

---

## Step 8 — Assert the Whole Result

Every request of the deployment answered `200`. That says each write was taken. `PUT /v1/assert` says what the tenant holds. `config/assert.json` is an array with one object for each file, a path from `api/v1/…` for each thing to check, and a `description` that a person can read in the pipeline's log:

```json
[
  {
    "api/v1/config-panels/com.example.carrier/configuration": {
      "description": "carrier panel: the values this repository owns",
      "is": {"defaultService": "express", "sender": {"city": "Göteborg"}, "since": null}
    },
    "api/v1/config-panels/com.example.carrier/configuration/apiKey": {
      "description": "carrier panel: the API key is set",
      "is not": null
    },
    "api/v1/config-panels/com.example.carrier/configuration/webhookKey": {
      "description": "carrier panel: the webhook key is set",
      "is not": null
    }
  },
  {
    "api/v1/key-value-stores/com.example.carrier-state/keys": {
      "description": "carrier state: the keys",
      "is": ["cursor", "rollout"]
    },
    "api/v1/key-value-stores/com.example.carrier-state/rollout": {
      "description": "carrier state: rolled out to every store",
      "is": "all"
    }
  },
  {
    "api/v1/config/retail/importHostnameFilter": {
      "description": "Heads Retail: the import host",
      "is": "retail01.example.com"
    }
  }
]
```

Three things in it follow from the steps above:

- **The panel is asserted by the members the repository owns.** An object is compared by the members it names, at every depth: `parcels` and the sender's name are the administrator's and are not in it. `"since": null` holds while the value is absent.
- **A secret is asserted with `"is not": null`.** It reads masked here, so an assertion by its value never holds.
- **The cursor is not asserted.** The integration owns it. The list of keys says that it is there.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/assert" \
  -H "Content-Type: application/json" \
  -d @config/assert.json
```

Every assertion holds, and the answer is `200`:

```json
null
```

The assert writes nothing, so it can also run first. Sent before step 1, the same body answers `409` with `6 of 6 assertions failed.` and `"was": null` in every entry: a list of what the deployment is about to make.

---

## Step 9 — A `409`, and Writing `suggestion`

Some days later an administrator has set the default service to `pickup` and entered a start date in the back office, and the integration's support has set `rollout` back to `pilot`. The pipeline runs the same assert on a schedule. The answer is `409`:

```json
{
  "@type": "failed assertion",
  "error": "One or more assertions failed.",
  "details": "2 of 6 assertions failed.",
  "failures": [
    {
      "api/v1/config-panels/com.example.carrier/configuration": {
        "description": "carrier panel: the values this repository owns",
        "was": { "defaultService": "pickup", "sender": { "city": "Göteborg" }, "since": "2026-11-01T00:00:00.000Z" },
        "expected": { "is": { "defaultService": "express", "sender": { "city": "Göteborg" }, "since": null } },
        "suggestion": { "defaultService": "express", "sender": { "city": "Göteborg" }, "since": null },
        "type": "carrier configuration",
        "members": {
          "defaultService": { "type": "'standard' or 'express' or 'pickup'" },
          "sender": { "type": "carrier sender?" },
          "since": { "type": "date-time?" }
        }
      }
    },
    {
      "api/v1/key-value-stores/com.example.carrier-state/rollout": {
        "description": "carrier state: rolled out to every store",
        "was": "pilot",
        "expected": { "is": "all" },
        "suggestion": "all",
        "type": "dynamic"
      }
    },
    {}
  ]
}
```

To follow along, write the three changed values first, then send the assert of step 8. The first answers `200` with every value of the panel, `"defaultService": "pickup"` and `"since": "2026-11-01T00:00:00.000Z"` among them, and the second `200` `"pilot"`.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration" \
  -H "Content-Type: application/json" \
  -d '{"defaultService": "pickup", "since": "2026-11-01T00:00:00.000Z"}'

curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.carrier-state/rollout" \
  -H "Content-Type: application/json" \
  -d '"pilot"'
```

`409` is the answer, not a fault. `failures` has one object for each element of the body, at the element's index, and the third is empty: the tenant setting holds. In an entry, `was` is what the path read, limited to the members the expectation names, and `suggestion` is a value that makes the assertion hold when it is written to the path. The members are in [The Failure Document](../reference/assert.md#the-failure-document).

Whether to write it is the pipeline's decision: show `description`, `was` and `expected` to a person, or put the tenant back. To put it back, write each `suggestion` with a `PUT` at the key of its entry, behind the host:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/config-panels/com.example.carrier/configuration" \
  -H "Content-Type: application/json" \
  -d '{"defaultService": "express", "sender": {"city": "Göteborg"}, "since": null}'
```

The answer is `200`. The suggestion was merged as a values file is: `defaultService` is `express`, `since` is removed, and what the administrator owns is as it was.

```json
{
  "parcels": [{ "weightKg": 2 }, { "weightKg": 5 }],
  "sender": { "name": "Example AB", "city": "Göteborg" },
  "defaultService": "express",
  "apiKey": "********",
  "webhookKey": "********"
}
```

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/key-value-stores/com.example.carrier-state/rollout" \
  -H "Content-Type: application/json" \
  -d '"all"'
```

The answer is `200` `"all"`. The assert of step 8, sent again, answers `200` `null`.

**Not every failure is mended by its `suggestion`.**

- An entry for a failed `"is not": null` has no `suggestion`: a secret that is missing is written from the secret store (step 4) or made again (step 5). For a value that is not a secret and that the repository can name, the assertion can carry a `default`, which the entry hands back to write ([Assert → A Default](../reference/assert.md#a-default)).
- The list at `…/keys` is read-only. A write to it answers `200` and changes nothing, so a missing key is mended by writing the key.
- A `suggestion` for the values of a panel that is not there cannot be written: `PUT …/config-panels/<name>/configuration` answers `400` `A config panel needs a schema`. Apply the panel file first.

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The config panel `com.example.carrier`: its schema, its values and its two secrets | `DELETE /v1/config-panels/com.example.carrier`. It answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`. The panel then reads `200` `null`, and `/v1/context/com.example.carrier` answers `404` `No config panel is named com.example.carrier` ([Configuration examples → Config Panels](examples/configuration.md#config-panels)) |
| The key-value store `com.example.carrier-state` and its keys `cursor` and `rollout` | `DELETE /v1/key-value-stores/com.example.carrier-state`. It answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}` and deletes the store and every key in it: the store, its `/keys` and `/rollout` read `200` `null` ([Configuration examples → Key-Value Stores](examples/configuration.md#key-value-stores)) |
| `importHostnameFilter` in `/v1/config/retail` | `PUT /v1/config/retail` with `{"importHostnameFilter": null}`. It answers `200` `{"@type": "retail config"}` |
| The document `/v1/config/retail`, on a tenant where it read `null` before step 7 | Cannot be removed through the API. A `DELETE` of the document answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}` and changes nothing: it reads `{"@type": "retail config"}` afterwards |

The assert of steps 8 and 9 writes nothing, and `/v1/random` leaves nothing. After the four removals the assert of step 8 answers `409` with `6 of 6 assertions failed.`, as it did before step 1.

---

## What Can Go Wrong

| Status | Message | Cause |
|---|---|---|
| `400` | `Unknown config panel member 'defualtService'` | The values file has a key the schema does not declare. Inside a group: `Unknown member 'town' of 'carrier sender'` |
| `400` | `failed coercion`, `Invalid data format. A value could not be coerced to the expected target type.` | A value outside the member's declared type, in a panel or in a `/v1/config` document. The member is in `failedCoercions[].path`. Nothing is stored |
| `400` | `A config panel needs a schema` | Values were written to a panel that does not exist. Apply the panel file before the values file |
| `400` | `Unknown member '@if' of 'secret'` | A write envelope stands inside a body of values. Write the one value at its own path (step 5) |
| `409` | `A config panel is named com.example.carrier` | A key-value store was given the name of a panel. One name is a panel or a store |
| `404` | `The requested resource was not found.` | A `PATCH` of a `/v1/config` document that reads `null`. The first write is a `PUT` |
| `200` | `"********"` for `""` written to a panel's secret | An empty text was stored as the panel's secret, and `"is not": null` holds for it. Only `null` removes a panel's secret |
| `200` | `{"deletedCount": 1, "info": "Deleted 1 items"}` for a `DELETE` of a `/v1/config` document | Nothing changed: the document reads as before. Clear a member with `null` |
| `409` | `failed assertion`, `One or more assertions failed.` | The answer of an assert whose paths do not all hold. Read `failures` |
| `409` | In an entry: `"message": "The path could not be read."`, with the error of a `GET` in `error` | The key's scopes do not reach the path, or the path names a key the schema does not declare. A `config` key does not read `api/v1/context/…`: assert the panel at `api/v1/config-panels/<name>/configuration` |
| `409` | In an entry: `"was": "********"`, `"type": "secret?"` | A secret was asserted by its value where it reads masked. Assert `"is not": null` |
| `409` | In an entry: `"message": "A concept is not compared: 'api/v1/config-panels'."` | A whole collection was asserted. Assert one element or a view of it |
| `401` | `The request requires user authentication.` | `/v1/assert` was called without a credential. It needs no scope, but it needs a key or a token |

Every invalid assert body and its `400` is in [Assert → Refusals](../reference/assert.md#refusals), and every refusal below a panel's values in [Working with the Configuration Store → Refusals](../reference/working-with/configuration-store.md#refusals).

---

## Related

- [Assert](../reference/assert.md) — the six expectations, how a value is compared, the failure document, asserting a secret
- [Working with the Configuration Store](../reference/working-with/configuration-store.md) — the integration's side: reading the panel and the store through `/v1/context`, the scopes, where a secret reads in clear
- [Configuration examples → Config Panels](examples/configuration.md#config-panels) — the panel element, what a schema may hold
- [Configuration examples → Key-Value Stores](examples/configuration.md#key-value-stores) — stores and keys on both routes
- [Configuration examples → Config API](examples/configuration.md#config-api-system-settings) — the table of `/v1/config` documents and the rules of a write
- [Overview → Random text](../reference/overview.md#random-text-v1random) — the patterns `/v1/random` takes
- [Write Envelopes](../reference/resource-patterns.md#write-envelopes-if-resolvevalue-and-value) — `@if`, `@value` and `@resolveValue`
- [Common Gotchas → 33](../reference/common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing) — the mask written back to a secret
