# Users & Authentication Examples

Curl examples for users, user roles, role assignments, and OAuth2 clients.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Provisioning guide](../provisioning-users.md) | [Users](../../reference/users.md) | [Credentials](../../reference/credentials.md) | [Roles & Permissions](../../reference/user-roles.md)

> **Every write on this page needs the `admin` scope, and a write that names an agent needs a scope that reads agents beside it.** `users:read` is read-only and covers users plus local, retail, Entra ID and generic OIDC credentials; there is no `users:write`. A user's `agent`, and the `node` of a key, a client or an assignment, need a key that also holds a scope that reads agents, such as `users:read`, `admin:read` or `supply-chains:read` (`supply-chains:write` reads them as well). Current behavior: under `admin` alone a `POST /v1/users` with an `agent` answers `201` (`200` for a list body) and the user has no `agent`; it may change. Read the member in the answer. Creating the person takes `supply-chains:write` beside `admin`. See [Users → Scopes](../../reference/users.md#scopes).

> **What must exist.** The examples write under the user they create, `com.example.userId=USER-001`. They name things the page does not make: the people `com.example.personId=PERSON-001` and `PERSON-002`, the store `com.heads.id=store1` and the role `userRoleID=admin`. Create them first, or put your own identifiers in their place. A reference to a store or a role that is not there is not refused. A key's or an assignment's `node` that names no agent makes one: a store without a name when the reference carries `"@type": "store"`, an object of type `agent` when it carries no `@type`. A user's `agent` that names no agent makes one too under `admin` with `users:read` or `supply-chains:write`, and answers `400` under `admin` with another scope that reads agents. An assignment whose `role` names no role makes a role with that `userRoleID`, no name and no permissions, and the user holds that empty role.

---

## Users

```bash
# List all users
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users"

# Get user by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001"

# Get user with role assignments
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001~with(roleAssignments)"

# Get user's OAuth2 clients
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/oauth2Clients"

# Create a user (linked to an existing person/agent)
# Note: Users do NOT have a "name" field. The user's display name
# comes from the linked agent (person). Create the person first,
# then link them via the "agent" field.
# Read "agent" in the answer: under a key that holds admin and no scope that reads
# agents, the answer is 201 (200 for a list body) and the user has NO agent. Such a
# user cannot sign in,
# and its API keys and tokens answer 401.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.userId": "USER-001"},
    "agent": {"identifiers": {"com.example.personId": "PERSON-001"}}
  }'

# Create a user with its preferences in the same request. preferredLocale is a
# locale tag (sv-se, en-US, nb-NO); "sv_SE" is refused with 400 failed coercion
# and nothing is stored.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"com.example.userId": "USER-002"},
    "agent": {"identifiers": {"com.example.personId": "PERSON-002"}},
    "config": {"preferredLocale": "sv-se", "darkModeActive": true}
  }'

# Preferences on an existing user. A PATCH of config on a user that has none stores it.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001" \
  -H "Content-Type: application/json" \
  -d '{"config": {"preferredLocale": "nb-no"}}'

# config is not in the default representation: ask for it
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001~just(identifiers,config)"

# Update user (change linked agent or credentials)
# To change a user's display name, update the linked person instead.
# As on create, the key needs a scope that reads agents beside admin: read "agent" in the answer.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001" \
  -H "Content-Type: application/json" \
  -d '{"agent": {"identifiers": {"com.example.personId": "PERSON-002"}}}'

# Update user to set POS mode
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001" \
  -H "Content-Type: application/json" \
  -d '{"posMode": true}'

# Delete user (deactivates the user, does not purge)
# Note: DELETE deactivates the user (sets inactive) but does not remove the record.
# A later GET by key still answers the user; ask with ~with(inactive) to read
# "inactive": true. While it is
# inactive its API keys answer 401 and its OAuth2 clients get invalid_client from the
# token endpoint; {"inactive": false} brings them back.
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001"

# Bring the user back before the examples below: they write under this user, and
# while it is inactive its keys answer 401.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001" \
  -H "Content-Type: application/json" \
  -d '{"inactive": false}'

# Everything on the account — a plain GET shows NO roles, and no PIN or
# scan-token credentials. Use ~withAll or ~with(roleAssignments).
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001~withAll"

# Active users only. "inactive" is ABSENT (not false) on an active user,
# so use the falsy check — ~where(inactive=false) matches nothing.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users~where(!inactive)~take(100)"

# Deactivated users only
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users~where(inactive)~take(100)"
```

---

## Credentials

Credentials attach as a sub-collection of a user; each is also a root collection you can address directly afterwards. A new record is created under its user: posted to a root collection it is refused with `400`, except an OAuth2 client, which `/v1/oauth2-clients` stores (`201` for one object, `200` for a list) under no user, and the API takes none of its tokens. All ten types and their members are in the [Credentials reference](../../reference/credentials.md).

> **Secrets are write-only.** Reads return `"********"` where a secret is set. That placeholder sent back changes nothing: a secret that is set is kept, and a credential created with the placeholder has no secret. Send the value to set a secret and `null` to clear it.

```bash
# Email + password
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/localCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"email": "ada@example.com"},
    "password": "Secret1!"
  }]'

# Username instead of email (both are login principals; either may be used)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/localCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"username": "ada"}, "password": "Secret1!"}]'

# Read it back — the password reads as "********", which only tells you one is set
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com"

# Change a password
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com" \
  -H "Content-Type: application/json" \
  -d '{"password": "NewSecret2!"}'

# Change the email WITHOUT touching the password — say nothing about it
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=ada@example.com" \
  -H "Content-Type: application/json" \
  -d '{"identifiers": {"email": "ada@new.example.com"}}'

# Credentials WITHOUT a password, and an invitation: the user gets an e-mail with a
# link (valid for seven days) and chooses the password. 200 means queued, not delivered.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-002/localCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"email": "grace@example.com"}, "actions": {"sendInvitationEmail": true}}]'

# The same for credentials that exist. Every call sends a NEW link, and the earlier
# link keeps working. 409 when the credentials already have a password.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=grace@example.com" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"sendInvitationEmail": true}}'

# A code instead of a link, for a user without e-mail: eight letters and digits,
# valid for 24 hours, answered ONCE ({"code":"XKCUG476"}). Called at its own address
# with the body true; a new code ends the earlier one. Named inside "actions"
# ({"actions": {"issueInvitationCode": true}}) it is not refused: the answer is 200
# with the credentials, and no code is issued.
# The credentials must be without a password: 409 when they have one.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-002/localCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"username": "grace"}}]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/username=grace/issueInvitationCode" \
  -H "Content-Type: application/json" \
  -d 'true'

# The links and codes of the credentials: purpose, proofType, from, until, active,
# completedAt, revokedAt. Not in a plain GET.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=grace@example.com~with(bindingGrants)"

# Revoke every link and code that was not used
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=grace@example.com" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"revokeLinksAndCodes": true}}'

# For credentials that HAVE a password: a reset link by e-mail (valid for one hour),
# a reset code (valid for 8 hours), or passwordResetRequired, which sends the user to the
# password reset page at the next login (the user then needs a reset link or a code).
# The credentials are addressed by the e-mail they hold after the change above.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=ada@new.example.com" \
  -H "Content-Type: application/json" \
  -d '{"actions": {"sendResetEmail": true}}'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=ada@new.example.com/issueResetCode" \
  -H "Content-Type: application/json" \
  -d 'true'

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/local-credentials/email=ada@new.example.com" \
  -H "Content-Type: application/json" \
  -d '{"passwordResetRequired": true}'

# Retail credentials carry NO password — Heads Retail holds the secret and
# performs the authentication. A password sent here is simply ignored.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/retailCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"username": "cashier001"}}]'

# PIN, for unlocking a POS terminal. The PIN must be one no other PIN credentials
# hold: a second record with the same PIN is refused with 409
# "Another PIN already holds this value."
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/pinCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.pinId": "cashier-01"},
    "pin": "1234",
    "userPrefix": "C01"
  }]'

# Scan token (the QR card scanned at a self-checkout terminal)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/scanTokenCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.cardId": "card-01"}, "token": "ABCDEFGHJKMNPQRS"}]'

# PIN and scan-token credentials are NOT in the default user representation
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001~with(pinCredentials,scanTokenCredentials)"

# API key. You supply the value — the API does not generate one, and no read
# ever returns it. Capture it now or the credential has to be replaced. The value
# must be new: one another record holds is refused with 409
# "Another API key already holds this value."
# "node" names an agent: the key that writes it needs a scope that reads agents
# beside admin. Read "node" in the answer.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/apikeyCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"com.example.keyId": "erp-integration"},
    "name": "ERP integration",
    "apiKey": "generate-a-long-random-value-here",
    "scopes": ["products:read", "products:write", "stock:read"],
    "node": {"@type": "store", "identifiers": {"com.heads.id": "store1"}}
  }]'

# "name" tells the key apart from the user's other keys. Change it, or clear it with null
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/apikey-credentials/com.example.keyId=erp-integration" \
  -H "Content-Type: application/json" \
  -d '{"name": "ERP integration (production)"}'

# Narrow what an integration may reach, without reissuing the key
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/apikey-credentials/com.example.keyId=erp-integration" \
  -H "Content-Type: application/json" \
  -d '{"scopes": ["products:read"]}'

# Check what a key can actually do — run this AS that key, not as the admin key.
# A GET succeeds under a read-only scope and its writable twin alike, so no
# endpoint probe can answer this; /v1/scopes answers it directly.
curl -X GET -u ":generate-a-long-random-value-here" "https://example.app.heads.com/api/v1/scopes"

# Same question, one scope: ["products:write"] when granted, [] when not.
# A misspelled scope name also answers [] - a misspelled collection is a 404.
curl -X GET -u ":generate-a-long-random-value-here" "https://example.app.heads.com/api/v1/scopes~where(\$this=products:write)"

# Revoke one key. DELETE on a CREDENTIAL purges it (unlike DELETE on a user,
# which only deactivates). The account and its other logins are untouched.
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/apikey-credentials/com.example.keyId=erp-integration"

# BankID and mobile — identifier-only, no secret stored
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/bankIDCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"personalNumber": "199001011234"}}]'

curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/mobileCredentials" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"phoneNumber": "+46701234567"}}]'

# Microsoft Entra ID. Note the sub-collection casing: entraIdCredentials
# (and bankIDCredentials above — the two irregular ones).
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/entraIdCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {
      "subject": "00000000-0000-0000-0000-000000000001",
      "objectId": "22222222-2222-2222-2222-222222222222"
    },
    "email": "ada@contoso.onmicrosoft.com",
    "tenantId": "11111111-1111-1111-1111-111111111111",
    "issuer": "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0"
  }]'

# Generic OIDC: bind the provider's identity to the user BEFORE the first sign-in.
# A sign-in is matched on issuer and subject together; no two records hold the same pair (409).
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/oidcGenericCredentials" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": {"subject": "110169484474386276334"},
    "issuer": "https://idp.example.com",
    "email": "ada@example.com"
  }]'

# oidcGenericCredentials is NOT in the default user representation either
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001~with(oidcGenericCredentials)"

# Swap a user's whole set of one credential type in one call.
# A key dropped this way is taken off the user and not removed: it answers 401, it
# still reads at /v1/apikey-credentials/{identifier}, and its value stays taken
# (409 "Another API key already holds this value." for a new key with that value).
# DELETE /v1/apikey-credentials/{identifier} removes it.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001" \
  -H "Content-Type: application/json" \
  -d '{"apikeyCredentials": {"replace": [{
    "identifiers": {"com.example.keyId": "erp-integration"},
    "apiKey": "the-new-value",
    "scopes": ["products:read"]
  }]}}'
```

---

## Auth Providers

Auth providers configure which sign-in methods the login screen offers, and how an external identity provider is reached. See [Credentials → Auth Providers](../../reference/credentials.md#auth-providers).

```bash
# Every configured provider, whatever its kind
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/auth-providers"

# Provider-kind collections
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/local-auth-providers"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/retail-auth-providers"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/entra-id-auth-providers~withAll"
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/oidc-generic-auth-providers~withAll"

# Take a provider off the login screen without deleting its configuration
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/auth-providers/key=PROVIDER-KEY" \
  -H "Content-Type: application/json" \
  -d '{"active": false}'
```

---

## User Permissions

```bash
# What permissions exist. The applications make theirs when the server starts
# (cos.heads, cos.administrator, cos.login.backoffice and the rest), so the list
# is not empty on an instance that has started. Read it and pick from it.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/user-permissions"

# Create permissions of your own beside them. No application reads a permission
# of your own: a role opens something in the back office or at the till only
# through permissions from the list (cos.login.backoffice, cos.products.edit, …)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/user-permissions" \
  -H "Content-Type: application/json" \
  -d '[
    {"identifiers": {"permissionName": "com.example.pos.operate"}},
    {"identifiers": {"permissionName": "com.example.receipts.view"}}
  ]'

# /v1/authz-permissions is the polymorphic parent set — user permissions are
# one kind among others. For roles, you want /v1/user-permissions.
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/authz-permissions"
```

---

## User Roles

```bash
# List all user roles
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/user-roles"

# Roles with their permissions expanded (permissions is not in the default view)
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/user-roles~with(permissions)"

# Get user role by ID
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/user-roles/userRoleID=admin"

# Create a user role
# Note: User roles only have identifiers, name, and permissions.
# There is no "description" field.
# Permissions are user permission objects (NOT string arrays).
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/user-roles" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"userRoleID": "cashier"},
    "name": "Cashier",
    "permissions": [
      {"identifiers": {"permissionName": "com.example.pos.operate"}}
    ]
  }'
# Name permissions that exist (here one of those created above). A POST of a role
# that names a permission nobody has made is not refused: it creates the permission,
# and the role then holds a permission no application reads.

# Update user role (name or permissions)
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/user-roles/userRoleID=cashier" \
  -H "Content-Type: application/json" \
  -d '{"name": "Senior Cashier"}'

# Update user role permissions
# Permissions are user permission objects (NOT string arrays).
# A bare array in a PATCH or PUT of the role ADDS the permissions it names and
# drops none: the role holds com.example.pos.operate and com.example.receipts.view after this.
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/user-roles/userRoleID=cashier" \
  -H "Content-Type: application/json" \
  -d '{
    "permissions": [
      {"identifiers": {"permissionName": "com.example.receipts.view"}}
    ]
  }'

# Grant one more capability, leaving the rest of the role alone: the same, said with add
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/user-roles/userRoleID=cashier" \
  -H "Content-Type: application/json" \
  -d '{"permissions": {"add": [{"identifiers": {"permissionName": "com.example.receipts.view"}}]}}'

# Withdraw one
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/user-roles/userRoleID=cashier" \
  -H "Content-Type: application/json" \
  -d '{"permissions": {"remove": [{"identifiers": {"permissionName": "com.example.receipts.view"}}]}}'

# Set the exact set (drops anything unlisted): replace ...
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/user-roles/userRoleID=cashier" \
  -H "Content-Type: application/json" \
  -d '{"permissions": {"replace": [
    {"identifiers": {"permissionName": "com.example.pos.operate"}},
    {"identifiers": {"permissionName": "com.example.receipts.view"}}
  ]}}'

# ... or a PUT of the list at the role's permissions
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/user-roles/userRoleID=cashier/permissions" \
  -H "Content-Type: application/json" \
  -d '[
    {"identifiers": {"permissionName": "com.example.pos.operate"}},
    {"identifiers": {"permissionName": "com.example.receipts.view"}}
  ]'
```

---

## Role Assignments

```bash
# Get user's role assignments.
# A plain GET on the user shows NONE of these — roleAssignments is not in
# the default representation. Use this path, or ~with(roleAssignments).
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/roleAssignments"

# Every assignment in the tenant
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/user-role-assignments"

# Assign role to user at a specific organizational node (e.g., store)
# Note: The organizational scope field is "node" (not "scope").
# The key needs a scope that reads agents beside admin for "node" to be stored:
# read it in the answer.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/roleAssignments" \
  -H "Content-Type: application/json" \
  -d '{
    "role": {"identifiers": {"userRoleID": "cashier"}},
    "node": {"identifiers": {"com.heads.id": "store1"}}
  }'

# Assign role without a specific node (applies globally)
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/roleAssignments" \
  -H "Content-Type: application/json" \
  -d '{
    "role": {"identifiers": {"userRoleID": "admin"}}
  }'

# Take a role assignment off the user. The user no longer has the role and the
# assignment is no longer listed at /v1/user-role-assignments, but it stays as an
# object and still answers at /v1/user-role-assignments/key=assignment-key.
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/roleAssignments/key=assignment-key"

# Remove the assignment, on a user or off one: the DELETE at the collection.
# A GET of the same address then answers 200 null.
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/user-role-assignments/key=assignment-key"

# Delete a role. This removes the role AND every assignment of it:
# {"deletedCount": 1, "info": "Deleted 1 items"}, and every user who held it loses it.
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/user-roles/userRoleID=cashier"
```

---

## OAuth2 Clients

```bash
# Get user's OAuth2 clients
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/oauth2Clients"

# Create OAuth2 client for user. Write it under a user that exists and has an agent:
# a POST under an identifier that names no user is not refused. It answers 201 (200 for
# a list body) and makes the client and a user without an agent; the token endpoint then answers 200
# to the client and the API answers 401 to every token of it.
# "scopes" takes the same fine-grained scope names as an API key —
# see reference/credentials.md#scope-names. "secret" is write-only. A token
# never carries a scope the client lacks. Lifetimes left out default to
# 3600 s (access) and 2592000 s (refresh) and read back 0 until set.
# "isConfidential": true and a "secret" are what client credentials need.
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/oauth2Clients" \
  -H "Content-Type: application/json" \
  -d '{
    "identifiers": {"clientID": "my-integration-client"},
    "secret": "generate-a-long-random-value-here",
    "grants": ["client_credentials"],
    "scopes": ["products:read", "trade-records:read"],
    "isConfidential": true,
    "accessTokenLifetimeSeconds": 3600
  }'

# A client-credentials token. Read "scope" in the answer: a requested scope the
# client lacks is dropped silently, a request naming only unheld scopes gets
# "scope": "" (and 401 on every API call), a name outside the catalogue is 400 invalid_scope.
curl -X POST "https://example.app.heads.com/oauth2/v1/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&client_id=my-integration-client&client_secret=generate-a-long-random-value-here&scope=products:read"
# → {"token_type": "Bearer", "expires_in": 3599, "access_token": "...", "scope": "products:read"}
# expires_in is the seconds left when the answer is built (3599 or 3600): cache by it, do not compare it

# Introspect a token (RFC 7662): client authentication plus the token. The client that asks
# is confidential and holds client_credentials; it may ask about any token of the server.
# {"active": true, ...claims} for a token the API would take; {"active": false} for every
# other value: expired, revoked, no token at all, or one whose client or user is gone or inactive.
curl -X POST "https://example.app.heads.com/oauth2/v1/introspect" \
  -u "my-integration-client:generate-a-long-random-value-here" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "token=<access token>"

# Revoke a token (RFC 7009): the client it was issued to, plus the token. 200 with an empty
# body, also when nothing was revoked; the token then answers 401 on the API.
curl -X POST "https://example.app.heads.com/oauth2/v1/revoke" \
  -u "my-integration-client:generate-a-long-random-value-here" \
  -d "token=<access token>"

# A DELETE under the user answers {"deletedCount": 1, ...} and only takes
# the client off the user: it stays in /v1/oauth2-clients, still gets tokens from the
# token endpoint, and the API answers 401 to them.
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/users/com.example.userId=USER-001/oauth2Clients/clientID=my-integration-client"

# Delete OAuth2 client: at /v1/oauth2-clients. Read the address afterwards: 200 null says it is gone.
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/oauth2-clients/clientID=my-integration-client"
```

The grants, the authorization code flow, refresh and what the API checks when a token arrives are in [OAuth2](../../reference/oauth2.md). [Connect with OAuth2](../oauth2.md) walks them from the first request to the last.

A `DELETE` of a client under its user takes the client off the user and does not remove it: it stays in `/v1/oauth2-clients`. Delete it at `/v1/oauth2-clients/clientID=…`. See [gotcha 137](../../reference/common-gotchas.md#137-an-oauth2-client-deleted-under-its-user-stays-in-v1oauth2-clients).
