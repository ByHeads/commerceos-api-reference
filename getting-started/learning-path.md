# CommerceOS API Learning Path

Use this as a structured path for building API proficiency.

## 1) Orientation (why + where)

- Read [`../reference/overview.md`](../reference/overview.md) for the API graph and resource model.
- Read [`../reference/platform-takeaways.md`](../reference/platform-takeaways.md) for key API patterns.

## 2) Core operator fluency (how to query)

- Study [`../reference/operators.md`](../reference/operators.md).
- Practice with [`../guide/examples.md`](../guide/examples.md).
- Exercise: reproduce a `~where` query using both `~where(...)` and query params to compare behavior.

## 3) Mapped types and transforms (how to reshape)

- Read [`../reference/mapped-types.md`](../reference/mapped-types.md).
- Exercise: create a mapped type with variables and null coalescing, then `~map(...)` it on `receipts`.
- Exercise: use an array-body mapped type with `$this` and `"~first"` to build a bundle (receipts + items) from a collection.

**Example bundle mapped type:**
```json
{
  "identifiers": { "mappedTypeName": "com.example.receipt-bundle" },
  "active": true,
  "body": [
    {
      "receipt": "$this",
      "items": "$this/items",
      "payments": "$this/payments"
    },
    "~first"
  ]
}
```

This creates a mapped type that:
1. Uses `$this` to reference the current receipt being mapped
2. Uses the array-body pipeline format
3. Ends with `"~first"` to return a single result instead of an array when mapping a collection: the first receipt's bundle

**Note on `$this` vs `$root`:** When mapping a collection, `$this` resolves to the current item being mapped (e.g., the individual receipt), while `$root` is the collection being mapped. Use `$root` when you need aggregate data from the collection (e.g., `$root~count`). See [Mapped Types → Aggregation with $root](../reference/mapped-types.md#aggregation-with-root).

## 4) Resource patterns (how to navigate)

- Read [`../reference/resource-patterns.md`](../reference/resource-patterns.md).
- Exercise: pick 3 resources and list their typical sub-collections (members, relations, labels).

## 5) Cross-cutting behaviors

- Read [`../reference/common-gotchas.md`](../reference/common-gotchas.md) for the pitfalls, and [`../reference/pagination.md`](../reference/pagination.md) before you read a large collection.

## 5b) Identity and access (when you need to provision, not just query)

- Walk [`../guide/provisioning-users.md`](../guide/provisioning-users.md) end to end: person → user → credentials → permissions → role → assignment.
- Reference: [`../reference/users.md`](../reference/users.md), [`../reference/credentials.md`](../reference/credentials.md), [`../reference/user-roles.md`](../reference/user-roles.md).
- Note before you start: every write in this area needs the `admin` scope (`users:read` reads users and the four credential collections below, and writes nothing), and the OpenAPI document has only part of it. It describes `/v1/users` and four credential collections (`/v1/local-credentials`, `/v1/retail-credentials`, `/v1/entraid-credentials`, `/v1/oidc-generic-credentials`); for the other credential collections, roles, permissions and role assignments this documentation is the contract.

## 5c) Writing and reading for real (when the client goes to production)

- [`../guide/idempotent-writes.md`](../guide/idempotent-writes.md): writes a retry can send twice.
- [`../guide/pulling-changes.md`](../guide/pulling-changes.md): a pull that loses no record.
- [`../reference/methods-and-actions.md`](../reference/methods-and-actions.md): how finders, methods and actions are called.
- [`../guide/configuration-as-files.md`](../guide/configuration-as-files.md) and [`../reference/assert.md`](../reference/assert.md): apply, then check what the tenant holds.
- [`../guide/many-paths-in-one-request.md`](../guide/many-paths-in-one-request.md) and [`../reference/write-and-read.md`](../reference/write-and-read.md): many paths written, or read, in one request.
- [`../guide/which-server.md`](../guide/which-server.md) and [`../reference/about.md`](../reference/about.md): which build a server runs and what it can do.
- [`../guide/oauth2.md`](../guide/oauth2.md) and [`../reference/oauth2.md`](../reference/oauth2.md): clients, tokens and the sign-in of a person.
- [`../guide/moving-an-installation.md`](../guide/moving-an-installation.md): what is carried from one installation to another, and what is not.
- [`../guide/examples/closing-the-till.md`](../guide/examples/closing-the-till.md) and [`../reference/cash.md`](../reference/cash.md): a till's cash, from the float to the approved report.
- [`../guide/investigating-sign-in.md`](../guide/investigating-sign-in.md): what a sign-in problem leaves behind, from the attempts to the audit log.
- [`../guide/gdpr-access-request.md`](../guide/gdpr-access-request.md): answering a GDPR access request.

## 6) Targeted practice

- Create new examples in [`../guide/examples.md`](../guide/examples.md) when you learn a new pattern.
- Explore the features in [`../features/`](../features/) for advanced use cases.
