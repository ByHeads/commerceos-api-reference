# Email Integrations (SMTP + Microsoft Graph)

## Overview

CommerceOS provides unified email delivery supporting both SMTP and Microsoft Graph (MS Graph) providers. A single **Email** settings page lets administrators enable providers using per-provider **active** toggles with mutual-exclusion behavior (enabling one provider disables the other).

The same settings are three documents of the API, under the `config` scope: `/v1/config/email` (which provider is chosen), `/v1/config/smtp` and `/v1/config/ms-graph-email` (each provider's settings). See [Through the API](#through-the-api).

---

## Settings Page

- **Route:** `/cos/integrations/email`
- **Menu location:** Integrations → Email

The page renders:

1. **No provider warning** – A cautionary alert shown when neither provider is enabled
2. **Microsoft Graph panel** – Collapsible expander card with MS Graph configuration
3. **SMTP panel** – Collapsible expander card with SMTP configuration

Each panel contains an **Enable** toggle. Enabling one provider automatically disables the other (mutual-exclusion).

### Provider Active Flags

Each provider has an **active** flag in its configuration:

| Provider | Toggle Label | Member |
|----------|--------------|--------|
| SMTP | "Enable SMTP" | `active` of `/v1/config/smtp` |
| MS Graph | "Enable Microsoft Graph" | `active` of `/v1/config/ms-graph-email` |

When a provider is enabled (active=true), its configuration **must** be valid or email sending will fail hard.

### SMTP Panel Fields

- Server URL, Username
- Password (basic auth, shown when OAuth2 disabled)
- OAuth2/XOAUTH2 toggle ("Use OAuth2 (XOAUTH2) - Required for Microsoft 365")
- OAuth2 Client ID, Client Secret, Tenant ID (shown when OAuth2 enabled)
- Default sender email and name
- Demand STARTTLS toggle

### Microsoft Graph Panel Fields

- Tenant ID, Client ID, Client Secret
- Sender email and name (default sender)
- Save to Sent Items toggle

---

## Configuration

### Provider Selection Rules

Which provider sends is decided by `provider` of `/v1/config/email` together with each provider's `active`:

1. **A provider is chosen:** mail goes through the provider that `provider` names (`"smtp"` or `"msgraph"`), and only if that provider's `active` is true.
2. **No provider was ever chosen** (`/v1/config/email` was never written): mail goes through the first provider whose `active` is true.
3. **A provider was chosen once and the choice was cleared** (`provider` reads nothing): the choice counts as `"smtp"`. An SMTP provider whose `active` is true still sends, and `"active": true` on `/v1/config/ms-graph-email` alone sends nothing.
4. If the provider these rules arrive at is not active, email sending fails.

The settings page handles this transparently: enabling a provider sets its `active` and chooses it in `/v1/config/email`, while disabling clears both.

### Required Fields

| Document | Required Fields |
|----------|-----------------|
| `/v1/config/smtp` | `url`, `username`, and either `password` (basic auth) or `oauth2ClientId` + `oauth2ClientSecret` (OAuth2) |
| `/v1/config/ms-graph-email` | `tenantId`, `clientId`, `clientSecret`, `defaultSender` |

### Optional Fields

| Document | Optional Fields |
|----------|-----------------|
| `/v1/config/smtp` | `defaultSender`, `defaultSenderName`, `demandSTARTTLS`, `oauth2TenantId` (defaults to `"common"`) |
| `/v1/config/ms-graph-email` | `defaultSenderName`, `saveToSentItems` |

- If a provider is **active** (`active` is true), its settings must include all required fields or sending fails hard.
- If a provider is **inactive**, it is ignored even if partially configured.

### Through the API

Three documents hold the settings, all under the `config` scope: `/v1/config/email`, `/v1/config/smtp` and `/v1/config/ms-graph-email`. They are read and written like every settings document: see [Configuration Examples → Config API](../guide/examples/configuration.md#config-api-system-settings).

> **Switching a provider on sends mail.** A tenant whose `/v1/config/smtp` or `/v1/config/ms-graph-email` holds working credentials sends its queued mail as soon as that provider's `active` is true. Before you choose a provider or write `active`, read both documents with `GET`. On a tenant that must not send, clear the credentials there first, or keep the queue empty.

**`/v1/config/email`** has one member:

| Member | Type | What it is |
|---|---|---|
| `provider` | `smtp`, `msgraph` or `null` | "The provider that sends e-mail, as chosen in the back office. Writing one switches `active` on in its settings (`/v1/config/smtp` or `/v1/config/ms-graph-email`) and off in the other's. Null switches the chosen one off. A write of `active` in either of those settings records no choice here." |

Before a provider is chosen the document reads `{"@type": "email config"}`, and it takes a `PATCH` at once. A provider is chosen by name:

```
PUT /v1/config/email
{"provider": "msgraph"}

200  {"@type": "email config", "provider": "msgraph"}

GET /v1/config/ms-graph-email

200  {"@type": "microsoft graph mail config", "active": true, "saveToSentItems": false}

PATCH /v1/config/email
{"provider": "smtp"}

200  {"@type": "email config", "provider": "smtp"}
```

After the last request `/v1/config/smtp` reads `"active": true` and `/v1/config/ms-graph-email` reads `"active": false`.

- Choosing a provider whose settings were never written creates them with `"active": true`, and leaves the other provider's settings unwritten.
- Choosing the other provider switches the first one off.
- `PUT /v1/config/email/provider` with the body `"msgraph"` chooses it as well.
- `{"provider": null}` switches off the provider that was chosen and leaves the other as it is; `provider` then reads nothing. `DELETE /v1/config/email/provider` does the same. The tenant is then not back where it was before a provider was ever chosen: an empty `provider` counts as `"smtp"` (rule 3 of [Provider Selection Rules](#provider-selection-rules)), so switching Microsoft Graph on by its own `active` sends nothing until `provider` is written as `"msgraph"`.
- A write of `active` on a provider's own document switches that provider on or off and leaves `provider` and the other provider's `active` as they are, so both can read `"active": true` at once. To move a tenant from one provider to the other, write `provider`.
- Any other value for `provider` is `400` `Invalid data format. A value could not be coerced to the expected target type.`

**`/v1/config/smtp`**:

| Member | Type | What it is |
|---|---|---|
| `active` | boolean | "Is the SMTP configuration active?" |
| `url` | URL | "The URL of the SMTP server", such as `smtp://mail.example.com:587` |
| `username` | text | "The username for SMTP authentication" |
| `password` | secret | "The password for SMTP authentication". Reads `********` |
| `defaultSender` | e-mail address | "The default email address of the sender" |
| `defaultSenderName` | text | "The default name of the sender" |
| `demandSTARTTLS` | boolean | "Whether to demand STARTTLS for the connection" |
| `useOAuth2` | boolean | "Whether to use OAuth2/XOAUTH2 authentication instead of basic auth" |
| `oauth2ClientId` | text | "The OAuth2 client ID (Application ID) from the identity provider" |
| `oauth2ClientSecret` | secret | "The OAuth2 client secret from the identity provider". Reads `********` |
| `oauth2TenantId` | text | "The OAuth2 tenant ID (for Microsoft 365, use Azure AD tenant ID)" |

**`/v1/config/ms-graph-email`**:

| Member | Type | What it is |
|---|---|---|
| `active` | boolean | "Is the ms graph configuration active?" |
| `tenantId` | text | "The Azure AD tenant ID (directory ID)" |
| `clientId` | text | "The OAuth2 client ID (Application ID)" |
| `clientSecret` | secret | "The OAuth2 client secret". Reads `********` |
| `defaultSender` | e-mail address | "The email address to send from" |
| `defaultSenderName` | text | "The display name for the sender" |
| `saveToSentItems` | boolean | "Whether to save sent emails to Sent Items folder" |

```
GET /v1/config/ms-graph-email

200  {"@type": "microsoft graph mail config", "active": false, "saveToSentItems": false}
```

The mask written back to a secret member changes nothing: see [Common Gotchas → The Mask Written Back to a Secret Changes Nothing](common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing).

---

## Runtime Behavior

When an e-mail is sent:

1. The provider is selected from `provider` of `/v1/config/email` and the providers' `active` (see [Provider Selection Rules](#provider-selection-rules)).
2. If no active provider is found, sending fails with a configuration error.
3. The selected provider's settings are validated; if they are invalid, sending fails with an error that lists the missing fields.
4. The e-mail is sent through that provider.

---

## Error Messages

Configuration errors direct users to the unified settings page:

| Scenario | Error Message |
|----------|---------------|
| No providers registered | The message begins "No email providers are registered." The server has no email provider to configure: this is a matter of how the server is installed, not of the settings, so contact your CommerceOS administrator |
| No provider active (providers registered) | "No email provider is active. Registered providers: SMTP, Microsoft Graph. Enable and configure at least one provider in Settings → Integrations → Email." |
| SMTP active but misconfigured | "SMTP is active but not properly configured. Missing: url, username. Configure it in Settings → Integrations → Email, or disable this provider." |
| MS Graph active but misconfigured | "Microsoft Graph is active but not properly configured. Missing: clientId, senderEmail. Configure it in Settings → Integrations → Email, or disable this provider." |

Note: The "Missing: ..." portion lists the specific fields that failed validation. `senderEmail` in the message is the member `defaultSender`.

---

## Security Notes

- Masked credential fields (password, client secrets) display as repeated asterisks in the UI
- When a masked field is left unchanged, the original secret is preserved (the UI does not overwrite with literal asterisks)
- Secrets, URLs, headers, and tokens never appear in UI labels or metrics

---
