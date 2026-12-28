# API Utils: Config Import/Export

This page describes the config import/export utility of the API utilities page (`/api-utils`), a page that runs in the browser. It exports a fixed set of configuration resources to a zip file and imports that zip into another environment. Everything it does to an installation it does through the API, with the requests stated below.

---

## What It Does

- It exports and imports configuration resources through the CommerceOS API, one request per resource, started by the user.
- It works from a fixed whitelist of resources. The list is part of the utility and is not read from the server.
- The export is a zip file that the import reads. The zip is not signed and not verified.
- It runs in the browser, with the API key or the OAuth2 token the user gave the page.

## What It Does Not Do

- It does not discover configuration resources from the OpenAPI document.
- It does not sign or verify anything.
- It does not carry product, customer, receipt or transactional data, except what a whitelisted resource holds inside it (a user's agent, for one).
- It does not carry a secret. A member that reads `"********"` is left out of the export, and its value is written on the target by other means ([Masked Secrets Handling](#masked-secrets-handling)).

---

## Configuration Resource Scope

### Must-include: Config API

Eighteen of the documents under `/v1/config` are in the whitelist:

- `/v1/config/api`
- `/v1/config/bankID`
- `/v1/config/booking`
- `/v1/config/consumer-signin`
- `/v1/config/customer-validation`
- `/v1/config/file-signing`
- `/v1/config/gateway-api`
- `/v1/config/infrasec`
- `/v1/config/mobile-pick`
- `/v1/config/oauth2`
- `/v1/config/root-click-and-collect`
- `/v1/config/root-order`
- `/v1/config/root-price-checking-terminal`
- `/v1/config/root-trade-relationship`
- `/v1/config/smtp`
- `/v1/config/spar`
- `/v1/config/validation-rules`
- `/v1/config/webshop`

`GET /v1/config` lists every document an installation has. The ones not named above are not exported: `/v1/config/order`, `/v1/config/click-and-collect`, `/v1/config/local-credentials`, `/v1/config/email`, `/v1/config/ms-graph-email`, `/v1/config/retail`, `/v1/config/kivra` and the audit log rules among them.

Thirteen of the eighteen do not read as an object on every installation:

- Twelve read `null` until their first write: `/v1/config/api`, `/v1/config/bankID`, `/v1/config/booking`, `/v1/config/consumer-signin`, `/v1/config/customer-validation`, `/v1/config/file-signing`, `/v1/config/gateway-api`, `/v1/config/infrasec`, `/v1/config/oauth2`, `/v1/config/smtp`, `/v1/config/spar` and `/v1/config/webshop`. The export file of such a document holds `null`. [Configuration examples](../guide/examples/configuration.md#config-api-system-settings) has the rules of the first write.
- `/v1/config/validation-rules` reads a list of validation rules.

Also in config scope:
- `/v1/serials`

### The other resources of the whitelist

These are additional resources that constitute configuration but are not in the config API.

**Admin / Access**
- `/v1/users`
- `/v1/user-roles`
- `/v1/user-role-assignments`
- `/v1/user-permissions`
- `/v1/root-organization`

`/v1/systems` is not in the whitelist: it is not exported, and a manifest entry for it is shown as "not in whitelist" on import.

**POS + Devices**
- `/v1/pos-terminals`
- `/v1/pos-profiles`
- `/v1/pos-functions`
- `/v1/payment-terminals`
- `/v1/devices`
- `/v1/device-roles`
- `/v1/device-role-assignments`
- `/v1/device-permissions`
- `/v1/templates`
- `/v1/printers`
- `/v1/star-webprnt-printers`
- `/v1/epson-epos-printers`
- `/v1/system-printers`
- `/v1/verifone-cloud-printers`
- `/v1/serial-printers`
- `/v1/esc-pos-serial-printers`
- `/v1/currency-denominations`

**Retail Config** *(reference data for retail operations)*
- `/v1/payment-methods`
- `/v1/return-reasons`
- `/v1/vat-classes`
- `/v1/vat-areas`
- `/v1/vat-rules`
- `/v1/vat-rate-defaults`
- `/v1/discount-phases`
- `/v1/discount-reasons`
- `/v1/sales-channels`

**Integrations**
- `/v1/payment-integrations`
- `/v1/shipment-integrations`
- `/v1/epi-integrations`
- `/v1/epi-configurations`

`/v1/epi-integrations` lists every integration, the payment integrations included, so a payment integration is in two export files. A native wallet integration reads as a `payment integration` in `/v1/payment-integrations`, without `currencyCode`, `providers` and the other members of a card type. In `/v1/epi-integrations` it reads as a `native wallet integration`, with them. After an import, read `GET /v1/native-wallet-integrations` on the target; a card type that is not there is created as [Gift Cards and Vouchers](../guide/examples/wallets.md) shows.

### Explicitly Excluded (Non-Config)

- Products, prices, assortments, stock
- Customers, agents (except users), trade relationships. The agent of each exported user is in the user's record and is written with it.
- Orders, receipts, payments, reports
- Any transactional or historical data
- `/v1/oauth2-clients` *(the collection is not exported; each user's clients are, inside `/v1/users`, without their secrets)*
- `/v1/sync-webhooks` *(environment-specific URLs and tokens)*
- `/v1/vat-registrations` *(belong to agents, which are excluded)*
- `/v1/config-panels` and `/v1/key-value-stores` *(not in the whitelist; [Configuration Store](../reference/working-with/configuration-store.md) has their routes, and a panel's secrets read in clear at `/v1/context/<panel>` under `admin`)*

### Configuration vs Data Decision Criteria

Resources are considered **configuration** if they:
1. Define HOW the system operates (settings, behaviors)
2. Are reference data that rarely changes (payment methods, VAT classes and rules, return reasons)
3. Control access and permissions (users, roles, permissions)
4. Configure hardware/devices (devices, printers, POS terminals)
5. Define integration settings

Resources are considered **data** (excluded) if they:
1. Are transactional records (orders, receipts, payments, shipments)
2. Are customer/business entity data (agents, companies, customers, trade relationships)
3. Are product/inventory data (products, prices, stock, assortments)
4. Are historical/reporting data (reports, logs)
5. Contain environment-specific secrets or URLs

---

## Export Format (Zip)

**Root files:**
- `manifest.json`
- `resources/` (one file per resource)

**manifest.json**

`environment` is the environment name of the installation the export was read from, and `baseUri` its address without a path. `resources` has one entry for each exported resource, in the order of the list on the screen: 54 for an export of every resource. Two of them:

```json
{
  "formatVersion": 1,
  "exportedAt": "2025-01-10T12:34:56.000Z",
  "environment": "production",
  "baseUri": "https://example.app.heads.com",
  "resources": [
    {
      "key": "config.oauth2",
      "path": "/v1/config/oauth2",
      "method": "PUT",
      "filename": "resources/config.oauth2.json",
      "type": "singleton"
    },
    {
      "key": "payment-methods",
      "path": "/v1/payment-methods",
      "method": "PUT",
      "filename": "resources/payment-methods.json",
      "type": "collection"
    }
  ]
}
```

**Resource files**
- JSON payloads: the API's answer with three things taken out.
  - Every member that reads `"********"` ([Masked Secrets Handling](#masked-secrets-handling)).
  - Every `identifiers.key`, at every depth. Keys belong to the installation that issued them; the other identifiers of a record are what the target matches it by. Where a record has no identifier but its key, the utility writes the key's value under an identifier of its own in its place.
  - From `/v1/users`, a user whose agent has the identifier `com.heads.seedID` `root-organization`.
- Collections are stored as JSON arrays.
- Singletons are stored as the API answers them: a JSON object, `null` for a document never written, an array for `/v1/config/validation-rules`.

A record that has no identifier but its key is made a second time when the export is imported into the installation it came from: the target holds no record with that identifier, so the write makes one. A second import of the same file changes nothing more. On another installation the record is made once. Give every record an identifier of your own before you export.

---

## Export Flow

1. Authenticate (reuse existing OAuth2/API key flows).
2. The whitelist is shown as a collapsible list grouped by category, with a checkbox for each resource.
3. On export:
   - For each selected resource:
     - Fetch it: `GET <path>~withAll` for a collection, `GET <path>?fields=all` for a singleton. Both answer every member; on a `/v1/config` document `?fields=all` and `~withAll` answer the same body.
     - Store the answer in `resources/*.json`, with the masks, the keys and the one user taken out ([Resource files](#export-format-zip)).
   - Build `manifest.json` describing resource paths/methods.
   - Create zip, download as `commerceos-config-YYYYMMDD.zip`.

**Notes:**
- A collection is fetched in one request and stored in one file. Nothing is paged.
- If a resource fails, the export continues and the failure is listed in the manifest ([Partial Export Handling](#partial-export-handling)).

---

## Import Flow

1. User selects a zip file (drag/drop or file picker).
2. Parse `manifest.json` and validate against whitelist.
3. Show a summary screen (resources found, missing/unsupported entries, counts).
4. Allow selecting a subset to import.
5. Execute import in dependency order:
   - Config API singletons first (foundational settings)
   - `/v1/serials`
   - Admin/Access: root-organization → permissions → roles → users → role-assignments
   - Devices: permissions → roles → devices → role-assignments
   - POS: templates → printers (all types) → currency-denominations → pos-functions → pos-profiles → pos-terminals
   - Retail Config: vat-classes → vat-areas → vat-rate-defaults → vat-rules → discount-phases → discount-reasons → sales-channels. Rows of the VAT reference pack travel by the area's `com.heads.cid`: a `POST` of the area installs them on the target, so only the tenant's own classes, rules and defaults need to be exported and imported as data. Re-importing an unchanged rule is accepted.
   - Payments: payment-methods → return-reasons → payment-terminals
   - Integrations: payment-integrations → shipment-integrations → epi-integrations → epi-configurations
6. For each resource:
   - `PUT` to collection endpoints with array payloads.
   - `PUT` to singleton endpoints with the file's content.
   - Log results per resource and show summary (success/fail).

**What the API does with these requests:**

- A `PUT` of an array to a collection is element by element. An element whose identifiers match a record updates that record in place; an element that matches none makes a record. Nothing is removed: a record the target holds and the file lacks stays. For an element that matches a record, the answer is `200` with the same `identifiers.key`, and the same request again adds no record.
- A `PUT` of a `/v1/config` document with its own export leaves the document as it was.
- A user is written with the credentials in its record: local credentials, API key credentials, OAuth2 clients, PIN credentials and scan token credentials are made on the target, each without its secret ([Users and their credentials](#users-and-their-credentials)).
- A user's `agent` that the target lacks is made by the write of the user, with the members the export holds. Users come before integrations in the order above, so an integration that holds a user is made at the users step, with the `status` the export read.
- An integration made at the users step reads `methods` `[]` on the target, and its payment method is made beside it. The `PUT` of `/v1/payment-integrations` that follows names that method in `methods` and is refused: `400` `failed indexing`, `The used identifiers name an existing 'payment method' that is not in 'assigned payment methods', and it cannot be added there.` Nothing of the file is written, and no `install` is sent. An integration the target held before the import, with its method, is written with `200`.
- `status` of an integration is taken as written. An integration exported as `Active` reads `Active` on the target after the `PUT`, before any `install` was sent to it.
- A `PUT` of `null` at a `/v1/config` document that exists changes nothing. At a document the target never wrote it makes the document: it reads as an object from then on, where it read `null` ([gotcha 117](../reference/common-gotchas.md#117-delete-and-put-null-on-a-v1config-document-change-nothing-and-the-first-write-is-a-put)). Leave a file that holds `null` out of the import when the target's document must stay unwritten.

**What the import takes for granted:**
- Import zip matches the exported format (no signing needed).
- Files in the zip that the manifest does not name are ignored.
- A member that reads `"********"` is taken out again before a file is sent, for a zip that still holds one.

**Validate Only** reads the selected files and sends nothing. It reports the file the export wrote for `/v1/config/validation-rules` as failed, with `Singleton resource should be an object, not an array`, and the summary reads `1 of 54 resource(s) failed validation` for an export of every resource. **Import Selected** sends that file all the same, and its `PUT` answers `200`.

### Whitelist Type Validation

During import, each manifest resource is validated against the whitelist for both **path** and **type**:

| Validation Result | Criteria | UI Behavior |
|-------------------|----------|-------------|
| **Valid** | Path in whitelist AND type matches (or manifest has no type) | Checkbox enabled, checked by default |
| **Type Mismatch** | Path in whitelist BUT type differs from whitelist | Checkbox disabled, shown as "blocked" with mismatch details (e.g., `type mismatch: collection ≠ singleton`) |
| **Invalid** | Path not in whitelist | Checkbox disabled, shown as "not in whitelist" |

This ensures that manifests exported from different API versions (where resource types may have changed) cannot corrupt the target environment by treating a singleton as a collection or vice versa.

---

## Masked Secrets Handling

Several configuration resources contain masked secret fields that return `"********"` from the API. No request reads the value behind the mask, so these fields cannot be exported. Written back, the mask changes nothing: a record that holds a secret keeps it, and a record that holds none still holds none. The utility takes the masked fields out on export, and again on import as a precaution.

### Affected Resources (in Whitelist)

| Resource | Masked Fields |
|----------|---------------|
| `/v1/config/oauth2` | `privateKeyPem` |
| `/v1/config/gateway-api` | `apiKey` |
| `/v1/config/infrasec` | `enrollmentPassphrase`, `ccuPassphrase`, `enrollmentKey`, `ccuKey`, `enrollmentCert`, `ccuCert` (each certificate holds the certificate and its encrypted private key, in PEM) |
| `/v1/config/bankID` | `privateKey` |
| `/v1/config/file-signing` | `secret` |
| `/v1/config/smtp` | `password`, `oauth2ClientSecret` |
| `/v1/config/spar` | `privateKey` |
| `/v1/config/booking` | `magicLinkSecret` |
| `/v1/config/root-price-checking-terminal` | `totpEncryptionSecret` |
| `/v1/config/consumer-signin` | `signinTokenSigningKey` |
| `/v1/users` | `password` of local credentials, `apiKey` of API key credentials, `secret` of an OAuth2 client, `pin` of PIN credentials, `token` of scan token credentials |
| `/v1/payment-integrations`, `/v1/epi-integrations` | `secret` of the OAuth2 clients of the integration's users; the secret members of each configuration's `configuration` |
| `/v1/epi-configurations` | the secret members of `configuration`, as the integration's schema types them |

Settings documents outside the whitelist mask their secrets the same way: `/v1/config/retail` (`password`, `importKey`), `/v1/config/kivra` (`partnerSecret`) and `/v1/config/ms-graph-email` (`clientSecret`).

### Export Behavior

When exporting resources:
1. The export flow fetches each resource from the API
2. Any field with the value `"********"` is **stripped** from the exported JSON
3. The log shows how many masked fields were omitted and their paths (e.g., `[2 masked field(s) omitted: password, oauth2ClientSecret]`)
4. The exported file contains all non-secret fields

### Import Behavior

When importing resources:
1. The import flow parses the resource JSON from the zip file
2. Any field with the value `"********"` (if present in old exports) is **stripped** before sending
3. The log shows how many masked fields were skipped and their paths (e.g., `[2 masked field(s) skipped: password, oauth2ClientSecret]`)
4. Only non-secret fields are PUT to the API

### Users and Their Credentials

`GET /v1/users~withAll` answers each user with all its credentials: local, API key, OAuth2 clients, PIN and scan token among them. The export holds them with their identifiers, scopes and grants and without `password`, `apiKey`, `secret`, `pin` and `token`.

- Imported to an installation that lacks the user, the `PUT` answers `200` and makes the user, its agent and its credentials, PIN and scan token credentials among them. Each is made without a secret: `GET /v1/local-credentials/username=<name>/password`, `GET /v1/oauth2-clients/clientID=<id>/secret`, `GET /v1/apikey-credentials/<identifier>/apiKey`, `GET /v1/pin-credentials/<identifier>/pin` and `GET /v1/scan-token-credentials/<identifier>/token` each answer `200` `null`. The secrets are written afterwards.
- Imported over the user it was exported from, nothing of the credentials changes: each secret still reads `"********"` and the API key still authenticates.
- `userId` is in the export and is written as it reads: a `PUT` of an array at `/v1/users` that makes a user stores the `userId` the element names, where the installation would otherwise give the next number of its own (a `POST` of an array or of one object does the same). That holds when `userId` is the first identifier in `identifiers`, or the only one; after another identifier it is not stored, and the installation gives its next number. The answer of that `PUT` does not show it; a `GET` of the user does. On a user that exists, a `userId` in the body changes nothing. (A `PUT` at one user's address, `/v1/users/<identifier>`, does not take a `userId` for a new user: it answers `200` and the installation gives its own.)
- **A `userId` that another user of the target holds joins the two users.** An element is matched by every identifier it names, `userId` among them. Where the target gave that number to a user of its own, the element is written onto that user, with `200`: the target's user then reads the element's identifiers, credentials and role assignments beside its own. An integration whose user was joined to another this way is refused at its own step: `400` `failed indexing`, `The used identifiers name an existing 'user' that is not in 'assigned users', and it cannot be added there.` Before an import of `/v1/users` into an installation that has users of its own, compare the `userId`s of the two installations.

### User Implications

- **After import, the secrets of the `/v1/config` documents, of users' credentials and of OAuth2 clients are written by hand** in the target environment, each from where it was first written. An integration whose client has no secret cannot be installed ([OAuth2 Client Prerequisite](#oauth2-client-prerequisite)).
- The secrets of an EPI configuration read in clear at `/v1/context/<contextConfigId>` under `admin` on the source, and can be written on the target at `/v1/epi-configurations/<identifier>/configuration`. The utility does not do this. [Configuration Store](../reference/working-with/configuration-store.md) has both routes.
- Affected resources will be imported with all non-secret settings intact
- Users should review imported configuration and add secrets via direct API calls or the UI

---

## EPI Integration Flow (Required Ordering)

EPI integrations and configurations are set up in this order ([Build a Payment Integration](../guide/examples/payment-epi.md) has every step with its request):

1. **Create integrations** (payment + shipment) with `identifiers.name` and `baseUrl`.
2. **Create OAuth2 clients/users** for those integrations.
3. **Install integrations** via `install` action.
4. **Create EPI configurations** per node with `configuration` payloads.
5. **Run `configure`** on configurations to finalize first-time setup.

### What the import sends

The import flow follows this ordering:

1. **Dependency Order**: integrations come before configurations:
   - `/v1/payment-integrations`
   - `/v1/shipment-integrations`
   - `/v1/epi-integrations`
   - `/v1/epi-configurations` (last)

2. **Post-Import Actions**: After PUT succeeds:
   - **Integrations**: For each item in the collection, call `PUT /{path}/{key}/install` with `{"install": true}`. `{key}` is the item's `identifiers.key` and, where the file has none, its `identifiers.name`. With a name the request answers `404` (see below)
   - **Configurations**: For each item, call `PUT /v1/epi-configurations/{key}/configure` with `{"configure": true}`. `{key}` is the item's `identifiers.key` and, where the file has none, its `identifiers.contextConfigId`. A file from the export has no key, so the request goes to the `contextConfigId` and answers `204`. With a key the request answers `404` (see below)

3. **Action Logging**: Install and configure actions are logged separately with success/failure counts

What the API answers to these two requests:

- `PUT /v1/payment-integrations/<key>/install` with `{"install": true}` answers `204`, and the integration reads `"status": "Active"`.
- An integration is not addressed by its bare name: `PUT /v1/payment-integrations/<name>/install` answers `404` `The requested resource was not found.`, and the integration stays as it was. By name the address is `/v1/payment-integrations/name=<name>`. An export file holds no `identifiers.key`, so for an integration from an export the name is what `{key}` holds: **the install step of an import fails for every integration that comes from an export file**, the log shows one `install:` error for each (`install: install failed: HTTP 404:` and the start of the answer), and each integration reads the `status` the file wrote. The summary does not count it: an import whose `PUT` succeeded and whose `install` failed ends with `All 1 resource(s) imported successfully`. After such an import, send `PUT /v1/payment-integrations/name=<name>/install` with `{"install": true}` yourself for each integration, once its OAuth2 client has a secret ([OAuth2 Client Prerequisite](#oauth2-client-prerequisite)).
- `PUT /v1/epi-configurations/<contextConfigId>/configure` with `{"configure": true}` answers `204`: a configuration is addressed by its bare `contextConfigId`. For a native wallet integration the request makes the wallet provider and its payment method.
- A configuration is not addressed by its bare key: `PUT /v1/epi-configurations/<key>/configure` answers `404` `The requested resource was not found.`, and `GET /v1/epi-configurations/<key>` answers `200` `null`. By key the address is `/v1/epi-configurations/key=<key>`, and `PUT /v1/epi-configurations/key=<key>/configure` answers `204`. So the configure step fails only for an item that carries `identifiers.key`: a file written by hand, or one that kept its keys. A file from the export never holds one ([Export Format → Resource files](#export-format-zip)), and its configurations are addressed by `contextConfigId`. For an item with a key, send the request yourself with `key=<key>` or with the `contextConfigId`.
- A configuration written with a `contextConfigId` in its identifiers keeps it: `PUT /v1/epi-configurations` with an array whose element names `"contextConfigId": "Ab_9"`, an integration and a node the target holds answers `200`, and the configuration reads that `contextConfigId`. A configuration the target holds already, matched by another identifier of the element, takes the element's `contextConfigId` in place of the one it had, and the configure step is then sent to the new one.

### OAuth2 Client Prerequisite

`install` fails for a payment integration that has no OAuth2 client, and for one whose client has no secret: the integration stays `Inactive`.

The users of an integration and their OAuth2 clients are in the export of `/v1/users`, and the import makes them, each client without its secret ([Users and Their Credentials](#users-and-their-credentials)). `/v1/oauth2-clients` itself is not in the whitelist. So before `install` can succeed, users must:
- Write each client's `secret` in the target environment: `PATCH /v1/oauth2-clients/clientID=<id>` with `{"secret": "<value>"}` answers `200`, and the token endpoint then issues a token to the client
- Or create the OAuth2 clients with a separate setup step/script

A `users` list inside the body of an integration does not attach a user to it: an element without an `agent` makes a user that no agent holds, and the integration's `users` stays empty. The user is attached by its own `agent`, in `/v1/users`.

### UI Guidance for OAuth2 Setup

The import UI displays a warning banner when any EPI integration resources are selected (`/v1/payment-integrations`, `/v1/shipment-integrations`, `/v1/epi-integrations`). This warning:

- Appears dynamically based on checkbox selection (shows when EPI integrations are checked, hides when unchecked)
- Explains that OAuth2 clients must exist before the `install` action can succeed
- Lists the required manual steps: create OAuth2 clients, configure per-integration auth, notes that `/v1/oauth2-clients` is excluded from export/import
- Uses a warning-styled box (amber/yellow) to draw attention without blocking the flow

The banner leaves one thing out: the clients of exported users are made by the import of `/v1/users`, without their secrets ([Users and Their Credentials](#users-and-their-credentials)).

---

## Partial Export Handling

When an export fails to fetch some resources (e.g., HTTP errors, permissions issues, unavailable endpoints), the export flow:

1. Continues exporting the remaining resources
2. Includes failed resources in the `manifest.errors` array with error details. An entry has the members of a resource entry, `"filename": null`, and `error`: `HTTP <status>` for an answer that was not a success, the browser's message where no answer came.

A key that holds `config` and not the scopes of the collections reads the `/v1/config` documents, and each collection answers `404` to it. An export of `/v1/config/root-order`, `/v1/config/smtp`, `/v1/payment-methods` and `/v1/payment-integrations` under such a key ends with `2 succeeded, 2 failed` on the screen, the two failed paths listed under "Failed" with `HTTP 404`, and a log line `HTTP 404:` with the start of the API's answer for each. The zip is downloaded all the same, with the two files that were read and this manifest:

```json
{
  "formatVersion": 1,
  "exportedAt": "2025-01-10T12:34:56.000Z",
  "environment": "production",
  "baseUri": "https://example.app.heads.com",
  "resources": [
    {
      "key": "config.root-order",
      "path": "/v1/config/root-order",
      "method": "PUT",
      "filename": "resources/config.root-order.json",
      "type": "singleton"
    },
    {
      "key": "config.smtp",
      "path": "/v1/config/smtp",
      "method": "PUT",
      "filename": "resources/config.smtp.json",
      "type": "singleton"
    }
  ],
  "errors": [
    {
      "key": "payment-methods",
      "path": "/v1/payment-methods",
      "method": "PUT",
      "filename": null,
      "type": "collection",
      "error": "HTTP 404"
    },
    {
      "key": "payment-integrations",
      "path": "/v1/payment-integrations",
      "method": "PUT",
      "filename": null,
      "type": "collection",
      "error": "HTTP 404"
    }
  ]
}
```

A manifest of an export in which nothing failed has no `errors` member.

### Import Preflight for Partial Exports

When importing a zip with `manifest.errors`:

1. **Manifest Info**: Shows the count of export failures (e.g., `⚠ Export failures: 2 resource(s) failed to export`)
2. **Warning Banner**: Displays a red-styled warning box listing each failed resource with its error message
3. **Resource List**: Only successfully exported resources appear in the selection list (errors are informational only)

This ensures users are aware that the export is incomplete and can take corrective action (e.g., re-export from source, or manually fetch missing resources).

---

## UI Notes

- The utility is the tab **Config Import/Export** of the API utilities page.
- It has two card groups: **Export** and **Import**.
- Resources are shown in collapsible lists grouped by category (Config API, POS, Integrations, etc.).
- It uses the page's sign-in and theme.
- When EPI integration resources are selected for import, it shows a non-blocking warning banner explaining that OAuth2 clients must be configured before the `install` action can succeed.

### JSZip Library Dependency

The Config Import/Export utility requires the JSZip library (loaded from CDN: `cdnjs.cloudflare.com`) to create and parse zip archives. If the library fails to load due to:

- **Content Security Policy (CSP)** blocking the CDN script
- **Network connectivity issues** to the CDN
- **Browser extensions** blocking external scripts

The UI will:

1. **Display a warning banner** at the top of the Config Import/Export panel explaining the issue and possible causes
2. **Show inline errors** when attempting export or import operations
3. **Log details to the browser console** for debugging
4. **Disable export/import functionality** until the library becomes available

Administrators should whitelist `https://cdnjs.cloudflare.com/ajax/libs/jszip/` in their CSP if zip functionality is required.
