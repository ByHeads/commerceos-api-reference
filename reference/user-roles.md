# Roles, Permissions and Assignments

Three separate objects make up the authorization side of a [user](users.md) account:

```
user permission        a single named capability            "cos.products.edit"
        ↑
   user role           a named bundle of permissions        "Store Manager"
        ↑
user role assignment   gives a user that role at a node     Ada is Manager at Store 2
```

A permission is a capability. A role bundles permissions. An assignment gives one user one role, optionally scoped to one organizational node — so the same person can be a Manager at one store and a Cashier at another.

> **All three collections are `admin`-scoped, read *and* write.** Unlike users and their credentials, there is no read-only variant: a `users:read` key cannot list roles, permissions or assignments at all, nor can `admin:read`. An assignment's `node` names an agent: the key that writes it needs a scope that reads agents beside `admin`, such as `users:read`, `admin:read` or `supply-chains:read` (`supply-chains:write` reads them as well). See [Users → Scopes](users.md#scopes) and [Users → Creating a User](users.md#creating-a-user).

---

## What Roles Do *Not* Control

**Roles and permissions do not govern API access.** They govern what a signed-in user can do inside the CommerceOS applications — which POS functions appear on a terminal, what the back office exposes.

What an API request may reach is decided by the **scopes on the credential that made it** — the `scopes` array on an API key, or the scopes granted to an OAuth2 client. Attaching a narrow role to a user does not narrow what that user's API key can do, and removing a role does not revoke a key.

To restrict an integration, edit its [credential's scope list](credentials.md#scope-names). To restrict a person using the applications, edit their roles.

The same holds for **device roles**: `/v1/device-roles`, `/v1/device-permissions` and `/v1/device-role-assignments` govern what a till or kiosk device may do at its organizational node, not what any credential may reach. They mirror the three resources on this page; see [POS Examples → Device Roles](../guide/examples/pos.md#device-roles).

---

## User Permissions

A permission is little more than a name.

```bash
GET  /v1/user-permissions
POST /v1/user-permissions
[{ "identifiers": { "permissionName": "cos.products.edit" } }]
```

| Member | Notes |
|---|---|
| `identifiers.permissionName` | The permission's name — a free-form string, e.g. `cos.products.edit` or `can_process_refunds`. Plus `key` and any namespaced identifiers you add |
| `shortDescription`, `longDescription` | The texts the back office shows for the permission, each by locale. Read-only, and absent where the permission has none |

The two texts belong to the permissions the applications register: the application writes them when it starts. A permission you create has none, and a write of either member answers `200` and stores nothing.

```bash
GET /v1/user-permissions/permissionName=cos.login.backoffice
→ 200 { "@type": "user permission", "identifiers": { "@type": "authz permission identifiers", "key": "98555400…", "permissionName": "cos.login.backoffice" }, "shortDescription": { "@type": "localized text", "en-US": "Log in to the backoffice system", … } }
```

The name has no meaning to the API itself: it is a token that the applications interpret. **The applications make their permissions when the server starts** (`cos.heads`, `cos.administrator`, `cos.login.backoffice` and the rest), so the list is not empty on an instance that has started. Read `/v1/user-permissions` and pick from it; a permission of your own is made beside them.

### `user-permissions` vs `authz-permissions`

`/v1/authz-permissions` is the polymorphic parent collection: user permissions are one kind of authorization permission among others. Reading it returns the whole mixed set.

**Use `/v1/user-permissions`.** That is the collection whose elements go into a role, and it is almost certainly what you want.

---

## User Roles

The server makes one role itself: `cos.heads`, which holds every permission the applications make. The other roles depend on how the tenant was set up. The default roles, `cos.cashier` among them, are there where a POS is in use. `GET /v1/user-roles` lists the roles of a tenant.

```bash
GET  /v1/user-roles
GET  /v1/user-roles/userRoleID=cashier
POST /v1/user-roles
[{
  "identifiers": { "userRoleID": "cashier" },
  "name": "Cashier",
  "permissions": [
    { "identifiers": { "permissionName": "com.example.pos.operate" } },
    { "identifiers": { "permissionName": "com.example.receipts.view" } }
  ]
}]
```

| Member | Type | In the default representation | Notes |
|---|---|---|---|
| `identifiers.userRoleID` | string | ✓ | Your handle for the role |
| `name` | `string?` | ✓ | Display name |
| `permissions` | `user permission[]` | — | Request with `~with(permissions)` |

Two things trip people up:

- **`permissions` holds objects, not strings.** Each element is a user-permission reference — `{"identifiers": {"permissionName": "…"}}` — not the bare name. A `["com.example.pos.operate"]` array is not the same thing.
- **There is no `description` member.** `name` is the only human-readable field.

```bash
# Roles with their permissions expanded
GET /v1/user-roles~with(permissions)

# Rename
PATCH /v1/user-roles/userRoleID=cashier
{ "name": "Senior Cashier" }
```

### Changing a Role's Permissions

`permissions` is an array, so the [array write operations](resource-patterns.md#array-write-operations) apply. A bare `permissions` array in a `PATCH` or `PUT` of the role adds the permissions it names and drops none. To set the exact set send `{"permissions": {"replace": […]}}`, or `PUT` the list at `/v1/user-roles/{id}/permissions`.

```bash
# Grant one more capability, leave the rest alone
PATCH /v1/user-roles/userRoleID=cashier
{ "permissions": { "add": [ { "identifiers": { "permissionName": "com.example.returns.process" } } ] } }

# Withdraw one
PATCH /v1/user-roles/userRoleID=cashier
{ "permissions": { "remove": [ { "identifiers": { "permissionName": "com.example.returns.process" } } ] } }

# Set the exact set (drops anything unlisted)
PATCH /v1/user-roles/userRoleID=cashier
{ "permissions": { "replace": [
  { "identifiers": { "permissionName": "com.example.pos.operate" } },
  { "identifiers": { "permissionName": "com.example.receipts.view" } }
] } }

# The same, as a PUT of the list
PUT /v1/user-roles/userRoleID=cashier/permissions
[
  { "identifiers": { "permissionName": "com.example.pos.operate" } },
  { "identifiers": { "permissionName": "com.example.receipts.view" } }
]
```

A `POST` of a role that names a permission nobody has made creates that permission. The answer is therefore no proof that a name is one an application reads: check the names against `/v1/user-permissions` first.

### Removing a Role

`DELETE` on a role removes the role **and every assignment of it**: each user who held the role loses it in the same request.

```bash
DELETE /v1/user-roles/userRoleID=cashier
→ 200 { "deletedCount": 1, "info": "Deleted 1 items" }

GET /v1/user-roles/userRoleID=cashier
→ 200 null
```

---

## Role Assignments

An assignment is the join: it gives one user one role.

```bash
POST /v1/users/com.example.userId=U-1/roleAssignments
[{
  "role": { "identifiers": { "userRoleID": "cashier" } },
  "node": { "identifiers": { "com.example.storeId": "S-1" } }
}]
```

| Member | Type | Notes |
|---|---|---|
| `identifiers` | `common identifiers` | `key`, plus any namespaced identifiers you add |
| `role` | `user role?` | The role being granted |
| `node` | `agent?` | The organizational node the role applies at. Written under a key that reads agents beside `admin`: read `node` in the answer |

An assignment that names a role nobody has made creates it: a role with that `userRoleID`, no `name` and no permissions, and the user holds that empty role. A `node` that names no agent creates one, an object of type `agent` when the reference carries no `@type`. The answer is `201` for one object and `200` for a list either way: read `/v1/user-roles/userRoleID=<id>` and the store or company before you assign.

The subject — which user is being granted the role — comes from the URL you post to. Creating an assignment through `/v1/users/{id}/roleAssignments` is what attaches it to that user.

Reading one back expands the role inline. Here for an assignment created without a `node` — when one is set it appears alongside, expanded the same way:

```bash
GET /v1/users/com.example.userId=U-1/roleAssignments
```

```json
[{
  "@type": "user role assignment",
  "identifiers": { "@type": "common identifiers", "key": "6a76af1c…" },
  "role": {
    "@type": "user role",
    "identifiers": { "key": "6bfbe6b4…", "userRoleID": "cashier" },
    "name": "Cashier"
  }
}]
```

> **`roleAssignments` is not in a user's default representation.** `GET /v1/users/{id}` says nothing about roles — ask with `~with(roleAssignments)` or `~withAll`. See [gotcha 34](common-gotchas.md#34-roleassignments-is-missing-from-the-default-user-representation).

### The `node` Scopes the Assignment

"Role assignment" on its own suggests a plain user↔role pair; `node` is what makes it more than that. It names the agent — usually a store or a company — that the role's permissions apply at.

In the two examples the roles `manager` and `admin` and the stores `S-1` and `S-2` exist: an assignment that names one that does not creates it ([above](#role-assignments)).

```bash
# Manager at one store, Cashier at another
POST /v1/users/com.example.userId=U-1/roleAssignments
[
  { "role": { "identifiers": { "userRoleID": "manager" } },
    "node": { "identifiers": { "com.example.storeId": "S-2" } } },
  { "role": { "identifiers": { "userRoleID": "cashier" } },
    "node": { "identifiers": { "com.example.storeId": "S-1" } } }
]
```

Omit `node` and the assignment is not tied to a particular part of the organization:

```bash
POST /v1/users/com.example.userId=U-1/roleAssignments
[{ "role": { "identifiers": { "userRoleID": "admin" } } }]
```

To name the top of the organization explicitly rather than by omission, `/v1/root-organization` is a singleton resolving to the root agent.

`node` is an agent reference like any other, so it needs the nested `identifiers` form — see [gotcha 8](common-gotchas.md#8-agent-references-require-nested-identifiers).

### Listing and Removing Assignments

```bash
# Every assignment in the tenant
GET /v1/user-role-assignments

# One user's assignments
GET /v1/users/com.example.userId=U-1/roleAssignments

# Take one off the user
DELETE /v1/users/com.example.userId=U-1/roleAssignments/key=6a76af1c…
→ 200 { "deletedCount": 1, "info": "Deleted 1 items" }

# Remove one, at the collection
DELETE /v1/user-role-assignments/key=6a76af1c…
→ 200 { "deletedCount": 1, "info": "Deleted 1 items" }
```

The two are not the same. `DELETE /v1/users/{user}/roleAssignments/key=…` takes the assignment off the user: the user no longer has the role, and the assignment is no longer listed at `/v1/user-role-assignments`, but it stays as an object and still answers at `/v1/user-role-assignments/key=…`, with its `role` and no user. `DELETE /v1/user-role-assignments/key=…` removes it, on a user or off one: an assignment still on a user leaves the user too, and a `GET` of the same address answers `200` `null`. The same holds for credentials: see [Credentials → Removing a Credential](credentials.md#removing-a-credential). To withdraw a role from everyone at once, delete the role ([Removing a Role](#removing-a-role)).

Give assignments your own namespaced identifier when you create them if an integration will need to remove them later — otherwise the database `key` from the read-back is the only handle you have.

---

## Anti-Patterns

- **Don't use roles to restrict an API key.** They constrain the applications, not API scopes. The key's `scopes` array is the control.
- **Don't send permission names as strings.** `permissions` takes user-permission objects.
- **Don't assume a permission exists.** The applications make theirs when the server starts: read `/v1/user-permissions` and pick from it, or create your own beside them.
- **Don't send a bare `permissions` array to take a permission away.** A bare array adds the permissions it names and drops none: a client that sends one without a permission has taken nothing away. Use `remove`, or `replace` for the exact set.
- **Don't assign a role you have not read.** An assignment that names a role nobody has made creates an empty role.
- **Don't check a user's roles against the default representation.** They are absent from it, so every user looks role-less.
- **Don't reach for `/v1/authz-permissions`** unless you specifically want the polymorphic set. `/v1/user-permissions` is the one roles are built from.

---

## Related

- [Users](users.md) — the account being granted roles
- [Credentials](credentials.md) — how a request is authenticated, and the scopes that govern it
- [Provisioning Users and Access](../guide/provisioning-users.md) — the end-to-end walkthrough
- [Users & Authentication Examples](../guide/examples/users.md) — runnable curl
- [Array Write Operations](resource-patterns.md#array-write-operations) — `add` / `replace` / `remove` on `permissions`
- [POS Examples → Device Roles](../guide/examples/pos.md#device-roles) — the device-side mirror: device roles, device permissions and device role assignments
