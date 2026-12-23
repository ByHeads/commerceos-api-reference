# Methods and Actions

Most members of the API hold a value: you read it with `GET` and write it with `PUT` or `PATCH`. A **method** is a member that is *called*. The body you send is its input, and what it answers is its result. Three kinds exist:

| Kind | Where | Example |
|---|---|---|
| A finder | on a collection | `/v1/agents/find`, `/v1/trade-orders/find` |
| A method of an element | on one object | a sync webhook's `reactivate` and `runOnce` |
| An action | in the `actions` member of an element | an order's `tryApprove` and `changeDeliveryAddress` |

This page holds the rules all of them share: how a call is made, what it answers, what does not call it, and how a write envelope is read on a call. What each method takes and does is on the page of its resource: finders in [Working with Customers](working-with/customers.md), an order's actions in [Working with Orders → Available Actions](working-with/orders.md#available-actions), a sync webhook's methods in [Sync Webhooks](sync-webhooks.md).

## Table of Contents

1. [Calling a Method](#calling-a-method)
2. [A Path After the Method](#a-path-after-the-method)
3. [A List of Bodies](#a-list-of-bodies)
4. [An Element That Is Not There](#an-element-that-is-not-there)
5. [Actions](#actions)
6. [Write Envelopes on a Call](#write-envelopes-on-a-call)
7. [Refusals](#refusals)
8. [In the OpenAPI Document](#in-the-openapi-document)

---

## Calling a Method

A method is called by a `PUT`, a `PATCH` or a `POST` with a body, sent to the method's address. The three verbs do the same.

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/agents/find" \
  -H "Content-Type: application/json" \
  -d '{"search": "Berg"}'
```

The answer is `200` with the method's result:

```json
{
  "@type": "agent finder results",
  "modifiedTag": "2026-12-22T01:10:17.950Z",
  "results": [
    {
      "@type": "person",
      "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.personId": "P-1"},
      "fullName": "Ada Berg",
      "givenName": "Ada",
      "familyName": "Berg"
    }
  ]
}
```

What you need to know about the body:

- **A call needs a body.** A `PUT`, `PATCH` or `POST` without one answers `400` `no request body` and calls nothing.
- **`{}` and `null` are bodies.** A finder called with either answers every object it can find.
- **A parameter the method does not have is ignored.** `{"search": "Berg", "nosuch": 1}` answers what `{"search": "Berg"}` answers.
- **A parameter of the wrong type is refused** with `400` `failed coercion`. The `path` names the method and the parameter: `find/search`.

Two requests reach a method's address and call nothing:

| Request | Answer |
|---|---|
| `GET /v1/agents/find` | `200` `null` |
| `DELETE /v1/agents/find` | `200` `{"deletedCount": 1, "info": "Deleted 1 items"}` |

Nothing is deleted by that `DELETE`. See [What a `DELETE` Reports](overview.md#what-a-delete-reports).

A method that only reads is called in a read-only transaction: the call stores nothing. A method that stores something says so in the OpenAPI document ([below](#in-the-openapi-document)).

---

## A Path After the Method

A path after the method reads from the method's result. The request body still belongs to the method, so mark the method with the body indicator `@`:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/agents/@find/results~just(fullName)" \
  -H "Content-Type: application/json" \
  -d '{"search": "Berg"}'
```

The answer is `200`:

```json
[{"@type": "person", "fullName": "Ada Berg"}]
```

Without the indicator the body is aimed at the end of the path, where there is nothing to write: `PUT /v1/agents/find/results~count` answers `404` `not found`.

---

## A List of Bodies

A method that is sent an array calls itself once for each element and answers an array with one entry for each call, in the order of the body:

```bash
PUT /v1/agents/find
[{"search": "Berg"}, {"search": "Nobodyatall"}]
```

The answer is `200` with two finder results:

```json
[
  {"@type": "agent finder results", "modifiedTag": "2026-12-22T01:10:18.055Z", "results": [{"@type": "person", "identifiers": {"…": "…"}, "fullName": "Ada Berg", "givenName": "Ada", "familyName": "Berg"}]},
  {"@type": "agent finder results", "modifiedTag": "2026-12-22T01:10:18.057Z", "results": []}
]
```

A path after the method reads the result of each call:

```bash
PUT /v1/agents/@find/results~count
[{"search": "Berg"}, {"search": "Nobodyatall"}]
```

The answer is `200` `[1, 0]`.

No element of the list is left out, and an element that is itself an array is refused: `[{"search": "Berg"}, [{"search": "Berg"}]]` answers `400` `failed coercion` with `path` `:1` and `inputType` `array`, and no call is made. The same holds for an array body sent to a collection: see [Array Write Operations → An Array Inside an Array Body](resource-patterns.md#an-array-inside-an-array-body).

---

## An Element That Is Not There

A method of an element that does not exist is not called, and the element is not created. The answer is `404`, by `PUT`, `PATCH` and `POST`, for one body and for a list of bodies:

```bash
curl -X PUT -u ":banana" "https://example.app.heads.com/api/v1/sync-webhooks/com.example.hookId=NOPE/reactivate" \
  -H "Content-Type: application/json" \
  -d '{}'
```

```json
{
  "@type": "not found",
  "error": "The requested resource was not found.",
  "url": "/v1/sync-webhooks/com.example.hookId=NOPE/reactivate"
}
```

No sync webhook is created. The same rule holds for an action at its own address ([below](#an-action-of-an-element-that-is-not-there)).

---

## Actions

The members of an element's `actions` are methods that change the element. An order, a wallet, a delivery, a return, a stock transfer, a shipment order, a stock adjustment, a POS session and others have them. The members of `actions` are never read: `GET /v1/trade-orders/{id}/actions` answers `200` `{"@type": "trade order actions"}` without members. Most elements leave `actions` out of a plain read (a trade order, a wallet, a delivery); some read it as an object with `@type` only (a discount rule, a stock adjustment, a trade restriction, local credentials).

Three types cover most actions:

| Type | What it is |
|---|---|
| `boolean action` | An action of an entity. It is run by writing `true` to it. |
| `action` | A method that changes something and has no return value. It runs when it is written with a truthy value: `null`, `false`, `0` and `""` do not run it. |
| `address change action` | Changes an address of an order. It is run by writing the address to it. |

An action that takes other arguments has a type of its own, named on the page of its resource.

### Three Ways to Run One

At the action's own address, with `PUT`, `PATCH` or `POST`:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/trade-orders/com.example.orderId=O-1/actions/changeDeliveryAddress" \
  -H "Content-Type: application/json" \
  -d '{"line1": "Delivery Street 123", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}'
```

The answer is `200` `null`. In the actions object:

```bash
PUT /v1/trade-orders/com.example.orderId=O-1/actions
{"changeDeliveryAddress": {"line1": "Delivery Street 124", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}}
```

The answer is `200` `{"@type": "trade order actions"}`. In the body of the element:

```bash
PATCH /v1/trade-orders/com.example.orderId=O-1/@~just(deliveryAddresses)
{"actions": {"changeDeliveryAddress": {"line1": "Delivery Street 125", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}}}
```

The answer is `200` with the order as it stands after the action:

```json
{
  "@type": "trade order",
  "deliveryAddresses": [
    {"@type": "address", "line1": "Delivery Street 125", "postalCode": "11122", "cityName": "Stockholm", "countryCode": "SE"}
  ]
}
```

A boolean action is run the same three ways with `true`: `PUT …/actions/tryApprove` with the body `true`, `PUT …/actions` with `{"tryApprove": true}`, or `PATCH` of the order with `{"actions": {"tryApprove": true}}`.

### What an Action Answers

| Where the action was written | Answer |
|---|---|
| At its own address | `200` `null` |
| In the actions object | `200` with the empty actions object, for an order `{"@type": "trade order actions"}` |
| In the body of the element | `200` with the element |

**The status of a call at an action's address is not the outcome. The element is.** An action that ran and an action that decided to do nothing both answer `200`, and some actions answer `204` at their own address. Read the element after the call (an order's `status`, for one), or run the action in the body of the element and read the answer.

An action that cannot do what it was asked answers the refusal of its resource, as `tryApprove` does for an order that cannot be approved: `400` `bad request` with the reason in `details`.

### What Does Not Run a Boolean Action

| Request at `…/actions/tryApprove` | Answer | The action |
|---|---|---|
| `PUT`, `PATCH` or `POST` with `true` | `200` `null` | runs |
| `PUT`, `PATCH` or `POST` with `false` | `200` `null` | does not run |
| `PUT`, `PATCH` or `POST` with `null` | `200` `null` | does not run |
| `GET` | `200` `null` | does not run |
| `DELETE` | `200` `{"deletedCount": 1, "info": "Deleted 1 items"}` | does not run |
| `PUT`, `PATCH` or `POST` without a body | `400` `no request body` | does not run |

The `DELETE` reports a count of `1` and removes nothing.

### A List Runs the Action Once for Each Element

```bash
PUT /v1/trade-orders/com.example.orderId=O-1/actions/changeDeliveryAddress
[{"line1": "Delivery Street 126", "countryCode": "SE"}, {"line1": "Delivery Street 127", "countryCode": "SE"}]
```

The answer is `200` `[null, null]`: the action ran twice, and the order's delivery address is the second one. `[true]` sent to a boolean action runs it once and answers `[null]`.

### An Action of an Element That Is Not There

At the action's own address the answer is `404` `not found`, and nothing is created:

```bash
PUT /v1/trade-orders/com.example.orderId=NOPE/actions/tryApprove
true
```

```json
{
  "@type": "not found",
  "error": "The requested resource was not found.",
  "url": "/v1/trade-orders/com.example.orderId=NOPE/actions/tryApprove"
}
```

In the actions object the rules of the element's resource answer instead. For an order, `PUT /v1/trade-orders/com.example.orderId=NOPE/actions {"tryApprove": true}` answers `400` `No included items. An order must have at least one order item`: the resource reads the request as a new order. Use the action's own address when the element may not exist.

### A Name That Is No Action

At its own address a name the element has no action for answers `404` `not found`. In the actions object and in the body of the element it is ignored: `PATCH <order> {"actions": {"nosuch": true}}` answers `200` with the order and runs nothing.

### Scopes

An action needs the write scope of its element, `orders.sales:write` for an order. Under the read scope alone it is inert: see [gotcha 41](common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Write Envelopes on a Call

The body of a call is read as a [write envelope](resource-patterns.md#write-envelopes-if-resolvevalue-and-value), and so is each parameter.

**On the body.** With a false `@if` the method is not called, and the answer is what a `GET` of the method answers:

```bash
PUT /v1/agents/find
{"@if": "false", "search": "Berg"}
```

The answer is `200` `null`. With `@value` the method is called with the payload: `{"@value": {"search": "Berg"}}` answers what `{"search": "Berg"}` answers.

**On a parameter.** Each parameter can be an envelope of its own. A parameter under a false `@if` is left out of the call:

```bash
PUT /v1/agents/@find/results~count
{"search": {"@if": "false", "@value": "Berg"}}
```

The answer is `200` with the count of every agent: the finder was called without `search`. A parameter under `@resolveValue` takes what the selector answers:

```bash
PUT /v1/agents/@find/results~count
{"search": {"@resolveValue": "api/v1/people/com.example.personId=P-1/familyName"}}
```

The answer is `200` `1`.

Inside a parameter's envelope the selector heads read as follows:

| Written | Means |
|---|---|
| `$this` | `null`: a parameter holds no stored value |
| `$value` | the incoming `@value` |
| `$prior` | the method |
| `$prior/$prior` | what the method stands on: the collection or the element |

**On an action.** An action under a false `@if` does not run, and the answer is `200`:

```bash
PUT /v1/trade-orders/com.example.orderId=O-1/actions/changeDeliveryAddress
{"@if": "false", "@value": {"line1": "Skipped", "countryCode": "SE"}}
```

The answer is `200` `null`, and the order's delivery address is unchanged.

---

## Refusals

| Request | Answer |
|---|---|
| A call without a body | `400` `no request body`: `PUT requests require a request body.` (`PATCH requests…`, `POST requests…`) |
| A method or an action of an element that does not exist | `404` `not found` |
| A name that is no action, at its own address | `404` `not found` |
| A parameter of the wrong type | `400` `failed coercion`, `targetType` `agent finder or agent finder parameters`, `path` `find/search` |
| A wrong value for a boolean action | `400` `failed coercion`, `targetType` `boolean action or boolean`, `path` `tryApprove` |
| A wrong value for an address change action | `400` `failed coercion`, `targetType` `address change action or address`, `path` `changeDeliveryAddress` |
| An array as an element of a list of bodies | `400` `failed coercion`, `path` `:<index>`, `inputType` `array` |
| A key in the body that begins with `@` and is no directive (`{"search": "Berg", "@note": 1}`) | `400` `unknown directive`, the key in `keys` |
| A condition and nothing else (`{"@if": "true"}`) | `400` `bad request`: `Nothing to write at 'find': the envelope carries no '@value' and no members.` |
| The same in a parameter (`{"search": {"@if": "true"}}`) | `400` `bad request`: `Nothing to write at 'find/search': the envelope carries no '@value' and no members.` |
| A `@type` on the body that the method cannot be (`{"@type": "product", "search": "Berg"}`) | `400` `bad request`: `Invalid type annotation 'product' at 'find'. Type is not assignable to 'agent finder'` |

---

## In the OpenAPI Document

A member that is a method is published as what is written to it, with the extension `x-cos-method` beside it. An order's `tryApprove` is a `boolean`, its `changeDeliveryAddress` an `address`, a sync webhook's `reactivate` its `reactivate parameters`:

```json
{
  "tryApprove": {
    "$ref": "#/components/schemas/boolean",
    "description": "Attempts to approve the entire order.",
    "x-cos-method": {"parametersType": "boolean", "returnType": "void", "writes": true}
  }
}
```

| Field | Description |
|---|---|
| `parametersType` | The type of the body the method is called with |
| `returnType` | The type of the result; `void` for a method that answers nothing |
| `defaultParameters` | The parameters the method starts from, where it has such a default: `{}` on every finder. Left out on a method without one, as on a boolean action |
| `writes` | `true` on a method that stores something. A method without it is called in a read-only transaction |

- A method that takes any value (a sync webhook's `runOnce`, an integration's `install`) refers to the schema `action`, whose `parametersType` is `dynamic`.
- A method of a collection is listed in the collection's [`x-array-members`](openapi-extensions.md#x-array-members) as its method type: `find` on `agents` is an `agent finder`, with `parametersType` `agent finder parameters` and `returnType` `agent finder results?`.
- The document has a path for each finder (`/agents/find`, `/trade-orders/find`, …), published with `post`. It has no path for `…/actions/<name>`: read the actions from the schema of the element's actions type.

See [OpenAPI Extensions → `x-cos-method`](openapi-extensions.md#x-cos-method).

---

## Related

- [Resource Patterns → Write Envelopes](resource-patterns.md#write-envelopes-if-resolvevalue-and-value)
- [Overview → HTTP Methods](overview.md#http-methods)
- [Overview → Error Types](overview.md#error-types)
- [Writes That Are Safe to Send Twice](../guide/idempotent-writes.md)
- [Working with Orders → Available Actions](working-with/orders.md#available-actions)
