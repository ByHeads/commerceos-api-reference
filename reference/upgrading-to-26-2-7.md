# Upgrading to 26.2.7

This reference describes the CommerceOS API as of release **26.2.7**. This page is for an integrator whose client was written against an older release: what a client wrote or relied on, what the API answers on this release, and what to write instead. It is the only page in the reference that names releases: every other page states what the API does on 26.2.7 and nothing about when it began to.

Seven parts, the newest release first. Find the release your client was written against, start at the part named for it, and read that part and every part above it on the page.

| Your client was written against | Start at | Then read |
|---------------------------------|----------|-----------|
| 26.2.6 | [Part G: new in 26.2.7](#part-g-new-in-2627) | nothing more |
| 26.2.5 | [Part F: new in 26.2.6](#part-f-new-in-2626) | G |
| 26.2.4.1 | [Part E: new in 26.2.5](#part-e-new-in-2625) | F, G |
| 26.2.4 | [Part D: new in 26.2.4.1](#part-d-new-in-26241) | E, F, G |
| 26.2.3 | [Part C: new in 26.2.4](#part-c-new-in-2624) | D, E, F, G |
| 26.2.2 | [Part A: new in 26.2.3](#part-a-new-in-2623) | C, D, E, F, G |
| a release before 26.2.2 | [Part B: changes in 26.2.2](#part-b-changes-in-2622) | A, C, D, E, F, G |

Part C ends with [Later builds of 26.2.3](#c7-later-builds-of-2623): what builds of the 26.2.3 line made after Part A was written answer otherwise than Part A says. A client written against 26.2.3 reads it whichever build it ran on.

**How the parts are lettered.** Parts A and B keep the letters and numbers they had (A1 to A21, B1 to B9), because pages and clients link to them. The five newer parts are lettered on from there in release order, C for 26.2.4 up to G for 26.2.7, so the letters do not run in page order: the page reads G, F, E, D, C, A, B. Within a part the sections are numbered (F1, F2, …) and grouped by subject. "Additive members, for strict consumers" lists what a part only adds, for a client that rejects members it does not know, and "Fixed" lists answers that were wrong and are right.

---

## Part G: new in 26.2.7

### G1. Identifiers

- **The VAT reference pack is addressed by `com.heads.cid`.** `GET /v1/vat-classes/com.heads.cid=vat-class-standard` answers `200` with the class, and `GET /v1/vat-classes/com.heads.seedID=vat-class-standard` answers `200` `null`; the same holds for an area (`/v1/vat-areas/com.heads.cid=vat-area-se`). A client that addressed the pack's classes, areas or rules by `com.heads.seedID`, in a URL or in a body, writes `com.heads.cid`. See [Working with VAT → VAT Classes](working-with/vat.md#vat-classes).

    | You wrote | Write |
    |-----------|-------|
    | `GET /v1/vat-classes/com.heads.seedID=vat-class-food` | `GET /v1/vat-classes/com.heads.cid=vat-class-food` |
    | `GET /v1/vat-areas/com.heads.seedID=vat-area-se` | `GET /v1/vat-areas/com.heads.cid=vat-area-se` |
    | `"vatClass": {"identifiers": {"com.heads.seedID": "vat-class-standard"}}` | `"vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}` |

- **A pack id under any other key makes an empty area.** `POST /v1/vat-areas` with `[{"identifiers": {"com.heads.seedID": "vat-area-no"}}]` answers `200` and makes an area without a name, a country or a rule; the pack area is not installed. Send the id under `com.heads.cid`. See [Working with VAT → Installing a Pack Area](working-with/vat.md#installing-a-pack-area-one-request) and [gotcha 168](common-gotchas.md#168-a-vat-pack-id-under-any-key-but-comheadscid-makes-an-empty-area).

- **`com.heads.id` in an example is an example identifier.** The examples of the OpenAPI documents and of this reference write `com.heads.id=ourcompany`, `com.heads.id=store1` and the like where they wrote `com.heads.seedID=…`. These name example data, not rows of a tenant: a tenant holds none of them unless it created them. Use identifiers of your own (`com.example.storeId=…`), as [External Identifiers](overview.md#external-identifiers) describes.

### G2. OAuth2: requests that stop working

- **Client credentials need a confidential client with a stored secret.** A client without `isConfidential: true`, or with it and no secret, got a token without sending a secret. It gets `401` `invalid_client`.

    | You wrote | Write |
    |-----------|-------|
    | a token request with `client_id` alone, for a client with no `isConfidential` | `PATCH /v1/oauth2-clients/clientID=<id>` with `{"isConfidential": true, "secret": "<secret>"}`, then the token request with the secret |

    See [OAuth2 → Client Credentials](oauth2.md#client-credentials) and [gotcha 179](common-gotchas.md#179-an-oauth2-client-that-is-not-marked-confidential-is-public).
- **A token whose user has no `agent` is `401` on the API.** The token endpoint still answers `200` to the client; the API answers `401` to the token, introspection reads `{"active": false}` and `/userinfo` answers `401`. Give the user an `agent`: the same token then works. See [OAuth2 → Access Tokens](oauth2.md#access-tokens) and [gotcha 141](common-gotchas.md#141-an-api-key-or-a-token-of-a-user-without-an-agent-answers-401).
- **A public client cannot introspect.** `POST /oauth2/v1/introspect` answers `401` `invalid_client` to a client that is not confidential. Introspect with a confidential client that holds the grant `client_credentials`. See [OAuth2 → Introspection](oauth2.md#introspection).
- **Introspection answers `{"active": false}` for every token the API would not take**: a token changed after it was signed (it read active, with the changed claims), the token of an inactive user, of a user with no `agent`, of a deleted client and of a client no user holds, and a refresh token that is revoked or rotated out. A service that read `"active": true` as "the signature is good" reads it as "the API takes this token". See [OAuth2 → Introspection](oauth2.md#introspection).
- **An authorization code lives 60 seconds.** It lived 15 minutes. Exchange the code at once. See [OAuth2 → Step 2: the code and its exchange](oauth2.md#step-2-the-code-and-its-exchange).
- **`/authorize` takes a `redirect_uri` only when it is a registered address of the client, compared whole**: scheme, port, path and query. Any other answers `401` `invalid_client`, `Invalid redirect_uri`. Only an `http` address on `localhost`, `127.0.0.1` or `[::1]` may vary its port. Register every address the client uses, exactly. See [OAuth2 → Step 1: `/authorize`](oauth2.md#step-1-authorize).
- **`/authorize` refuses a client that does not hold the grant `authorization_code`** with `unauthorized_client`. An unknown client is `401` `invalid_client`; it was `500`. Give a login client the grant.
- **An inactive user cannot sign in through `/authorize` and gets no refresh** (`400`, `Token has been revoked`), and a code issued before is refused at the exchange. See [OAuth2 → Refresh](oauth2.md#refresh).
- **Discovery names less.** `response_types_supported` is `["code"]` and `token_endpoint_auth_methods_supported` is `client_secret_basic`, `client_secret_post` and `none`. `id_token`, `token id_token`, `private_key_jwt` and `token_endpoint_auth_signing_alg_values_supported` are not in the document; they were. A client that picked a flow from discovery uses the code flow. See [OAuth2 → Discovery and the Key List](oauth2.md#discovery-and-the-key-list).
- **A client that holds a scope outside the catalog gets `400` `invalid_scope` for a token request with no `scope`**, under a Basic header too. Under Basic it answered `200` with an empty scope. Take the name off the client's `scopes`, or name the scopes in the request. See [gotcha 91](common-gotchas.md#91-a-client-credentials-token-never-carries-a-scope-its-client-does-not-hold).
- **A confidential client that sends an empty secret under Basic is `401` `invalid_client`.** It was `400` `invalid_request`. See [OAuth2 → How a Client Authenticates](oauth2.md#how-a-client-authenticates).
- **A write to `/v1/config/oauth2` applies at the next request.** A key pair, an `algorithm`, a `publicURL` or `requirePKCE` written there applied at the next restart. A key pair written there ends every token at the next request: the API answers `401` to a token from before it, introspection `{"active": false}`, and a refresh `400`. To change the key and end no token, use the action `rotateKeyPair`. See [OAuth2 → Signing Keys](oauth2.md#signing-keys).
- **A stored signing key that is no key, or that does not fit the `algorithm`, turns the OAuth2 server off.** Every route of `/oauth2/v1` answers `404` `not_found` and the API answers `401` to every token. Such a key answered `500`, or signed tokens that nothing could verify. Write a key pair that fits the algorithm: the tokens signed under it work again. See [OAuth2 → The Server at a Glance](oauth2.md#the-server-at-a-glance).
- **A token signed under another algorithm than the configured one is refused.** After a change of `algorithm` alone the API answers `401` to the tokens the current key signed under the earlier algorithm and introspection `{"active": false}`; a token under a retired key verifies until that key's time is out. The clients ask for new tokens. See [OAuth2 → Signing Keys](oauth2.md#signing-keys).

### G3. Requests and writes

- **`passwordHash` on local credentials is a write.** A body that named `passwordHash` was ignored with `200`. It gives the credentials the password the text stands for, or answers `400` for a text that is no stored password. A client that sent the name by accident changes passwords: take it out of the body. See [Credentials → A Stored Password: `passwordHash`](credentials.md#a-stored-password-passwordhash).
- **A write through a star segment on an object is `400`.** A path with `*<segment>` on an object answered `404` to a read and to a write, and `200` to a `DELETE`. A read answers `200` with an object, and `PUT`, `PATCH`, `POST` and `DELETE` answer `400`. A client that took the `404` for "no such member" looks at the values. See [Operators → Star Segments, On an object](operators.md#on-an-object).
- **`default` in an assertion of `/v1/assert` is read.** It was ignored. Beside `is`, `is in`, `same as` or `not same as` the request answers `400`, also where the assertion would hold. Take `default` out of such an assertion. See [Assert → A Default](assert.md#a-default).
- **A JSON string as the body of `/v1/assert` is an assertion.** It answered `400`. It is a path written alone, and answers `200` or `409`. Four refusal texts of `/v1/assert` changed with it: the text for a body that is no object, the text for an element of an array body, the text for a key that begins with `@` (it names `'default'` among the places a directive stands), and `an object` where a text said `a object`. A client that matched the texts reads the status and `@type`. See [Assert → A Path Written Alone](assert.md#a-path-written-alone) and [Refusals](assert.md#refusals).
- **`actions.addProjectReference` and `actions.removeProjectReference` of a trade relationship are gone.** A `POST` at their address answers `404`, and named inside `actions` in a `PATCH` of the relationship they are ignored with `200`.

    | You wrote | Write |
    |-----------|-------|
    | `actions.addProjectReference` with a number and its window | `PATCH /v1/trade-relationships/{id}` with `{"projectReferences": {"<number>": {"validFrom": "…", "validTo": "…"}}}` |
    | `actions.removeProjectReference` with a number | `{"projectReferences": {"<number>": null}}` |

    See [Working with Customers → Project References](working-with/customers.md#project-references) and [gotcha 171](common-gotchas.md#171-addprojectreference-inside-actions-in-a-patch-answers-200-and-does-nothing).
- **`primaryManufacturer` of an assortment context takes one of the owner's manufacturers.** Another company answers `400`; it was stored. The member shares its value with `primarySupplier`: a write of it sets both, and `null` on it clears both. A client that wrote any company there writes the trade relationship with `supplierIsManufacturer` first. See [Assortments → The primary manufacturer](working-with/assortments.md#the-primary-manufacturer).
- **`addFunds` on a gift card is taken only where its card type takes top-ups.** `supportsAddFunds` of a wallet provider was read by nothing, and `addFunds` topped up any card of the tenant's own card types. A card type holds the member off until it is written, so after the upgrade `addFunds` fails with a server error and leaves the card as it was. Write `PATCH /v1/wallet-providers/<id>` with `{"supportsAddFunds": true}` on each card type whose cards are topped up. See [Wallets → Top up](../guide/examples/wallets.md#top-up) and [gotcha 198](common-gotchas.md#198-addfunds-is-not-taken-on-a-card-whose-provider-takes-no-top-ups).

### G4. Reads

- **A cancelled shortfall stays in an order's `deliveryDiscrepancy`.** An order whose shortfall was cancelled (`cancelRemainder`, `cancelItems`, the `Cancel` underdelivery policy) reads `Underdelivery` or `ZeroDelivery` where it read `None`. Units cancelled that no approved delivery expected still read `None`. A client that took `None` for "received in full" reads `status` and the rows' `statusDetails`. See [Working with Purchasing → Cancelling, and Closing the Rest of a Partly Received Order](working-with/purchasing.md#cancelling-and-closing-the-rest-of-a-partly-received-order).

### G5. OAuth2: what else changed

- **Introspection answers `200` `{"active": false}` for a value that is no token.** It answered `500`.
- **`/revoke` takes the request of RFC 7009**: `token` with the client's authentication, for an access token or a refresh token, expired or not. A request with no token is `401`, now with `WWW-Authenticate: Bearer`. A value that is no token is `200` with nothing done; sent as a Bearer it answered `500`. The token in the form body with the client's own authentication (RFC 7009) is new; it answered `401`. A token of another client is `400` `invalid_grant`. See [OAuth2 → Revocation](oauth2.md#revocation) and [gotcha 177](common-gotchas.md#177-a-200-from-revoke-does-not-say-a-token-was-revoked).
- **`/userinfo` answers `401` with a `WWW-Authenticate` header** for a request with no token and for a value that is no token. The second was `500`. See [OAuth2 → Userinfo](oauth2.md#userinfo).
- **A token request with no `scope` gets the client's scopes under a Basic header too.** It got `"scope": ""`. A refresh with no `scope` keeps the scopes of the token; it answered `400` `invalid_scope` or `"scope": ""`.
- **A refresh that names a scope its client has lost answers the scopes the client still holds.** It answered the old scope. A scope cut from a client is cut from the tokens it has issued, at their next request. See [OAuth2 → The Client Record](oauth2.md#the-client-record).
- **A secret with `+`, `/`, `=`, `&` or a space works in a form body**, url-encoded. A JSON body that does not parse is `400` `invalid_request`; it was `500`.
- **An error of `/authorize` for a loopback address sent with a port goes back to that port.**
- **Every token carries `kid` in its header, an access token carries `iss`, and the key list can hold more than one key.** A client that verifies tokens itself picks the key by the token's `kid`. See [OAuth2 → Discovery and the Key List](oauth2.md#discovery-and-the-key-list).
- **New: the action `rotateKeyPair` of `/v1/config/oauth2`.** `POST /v1/config/oauth2/actions/rotateKeyPair` with `true` makes a new key pair of the stored algorithm and keeps the old public key in the key list: the tokens from before work on the API, introspect active and refresh. On a configuration with a `publicURL` and no key it makes the first pair. See [OAuth2 → Signing Keys](oauth2.md#signing-keys).
- **The API goes by the server's record of an access token, not by the token's signed claims**: its scopes, its client and its expiry are the record's. A token as issued is answered as before.

### G6. What else changed

- **A second delivery row for one order row shares the order row's units.** It copied the committed quantity, so two rows expected the units twice. See [Working with Purchasing → Several Rows for One Order Row](working-with/purchasing.md#several-rows-for-one-order-row).
- **An age restriction lists its overrides**, in `overrides` of its read (the member read `[]`) and at `/v1/age-restrictions/{id}/overrides`, and an override is read, written and deleted by its key or an identifier of yours below its restriction. See [Working with Products → Age Restrictions](working-with/products.md#age-restrictions) and [gotcha 172](common-gotchas.md#172-an-age-restriction-override-is-deleted-below-its-restriction-only).

### G7. Additive, for strict consumers

**Endpoints.** `PUT /v1/write` writes a set of paths in one transaction, all or none, and `PUT /v1/read` reads a set of paths; a path that is refused refuses the whole request with a `refused paths` document. See [Write and Read](write-and-read.md) and [Many Paths in One Request](../guide/many-paths-in-one-request.md).

**Operators and paths.** `~any` and `~any(<predicate>)` answer whether there is an element: a client that filtered a list member on its side filters on the server, `~where(labels~any(…))`. `*<segment>` on an object reads the segment on each member. See [Operators → `~any`](operators.md#any-whether-there-is-an-element) and [Star Segments](operators.md#star-segments).

**`/v1/assert`.** An assertion takes `default` beside `is not` and `is not in`, and a path written alone as a body asserts that the path holds a truthy value. See [Assert → A Default](assert.md#a-default) and [A Path Written Alone](assert.md#a-path-written-alone).

**`/v1/about`.** `env` and `cos-base-version` in the object, and the feature flag `cos-config-api`. See [About](about.md) and [Which Server Am I Talking To](../guide/which-server.md).

**Members.** `passwordHash` on local credentials, write-only and in no read.

**Config panels.** The config panel `com.heads.i18n` says which countries a tenant is used in and which languages in each. On a tenant that has it and has written no country, `GET /v1/context/com.heads.i18n` answers `{}`; on a tenant without the panel the same request answers `404`. See [Configuration Store → Config Panel Values](working-with/configuration-store.md#config-panel-values).

**In the OpenAPI document.** Two paths are new, `/read` and `/write`, with the schemas `read method`, `write method`, `path values`, `path failures` and `refused paths`; no path is gone, and no verb and no scope of a path changed. New schemas beside them: `oauth2 config actions`, `any` (the operator `~any`) and `lowercase country code`, a text of two lowercase letters (`^[a-z]{2}$`) that a config panel's schema can use as a named type (the panel `com.heads.i18n` does). Gone with the two trade relationship actions of [G3](#g3-requests-and-writes): `project reference add action`, `project reference remove action` and `project reference args`. `error` has one more child type, `refused paths`, in its `x-child-types`: a client that switches on the `@type` of an error gets one more value, the `@type` of a `/v1/write` or a `/v1/read` that was refused for one of its paths.

**Development and test servers only.** On a development or test server, `/v1/next` and `/v1/test-secrets` exist under `admin`, with the schemas `next method` and `test secrets` in the OpenAPI document. A production server has neither.

### G8. Corrected in the reference

- **The last step of a mapped type's array body is `"~first"`.** Nothing changed on the server: the reference printed `"$first"`. `"$first"` is not read as a step, and a `~map` of such a body answers `200` `null` over a collection and `404` over one element. A mapped type written from the old pages is rewritten with `"~first"`. See [Mapped Types → Array Body (Pipeline)](mapped-types.md#array-body-pipeline) and [gotcha 146](common-gotchas.md#146-first-in-an-array-body-is-not-read-the-step-is-first).

---

## Part F: new in 26.2.6

### F1. Requests and writes

- **A `PUT`, `PATCH` or `POST` without a body is `400` `no request body`.** A `PUT` without a body removed the element, a finder called without a body answered everything (the order finders, the delivery finder) or nothing (the agent finder, the receipt finder), and an action without a body answered `200`. Send `null` to remove, `{}` to a finder for everything, `true` to an action. See [A Write Needs a Body](overview.md#a-write-needs-a-body).
- **A method or an action of an element that is not there is `404`, by every verb.** A `PUT` made the element first and then called the method. Create the element, then call. See [Methods and Actions → An Element That Is Not There](methods-and-actions.md#an-element-that-is-not-there).
- **A `POST` at an action's address runs the action.** `POST /v1/deliveries/{id}/actions/approve` with `true` approves; it answered `405`. A list sent to an action runs it once for each element; it answered `400`. A `DELETE` at a boolean action runs nothing, as before, and answers `{"deletedCount": 1, "info": "Deleted 1 items"}` where it answered `Nothing happened`: never read that count as a run. A value an action refuses names `"targetType": "boolean action or boolean"`; it named `boolean`. A client that sent a `POST` to an action's address expecting the `405` now runs the action. See [Methods and Actions → Three Ways to Run One](methods-and-actions.md#three-ways-to-run-one) and [What Does Not Run a Boolean Action](methods-and-actions.md#what-does-not-run-a-boolean-action).
- **The status of a call at an action's address is not the outcome.** `createPayment` at its own address answers `200` `null` where it answered `204`, and both statuses occur among the actions. Read the element after the call. See [What an Action Answers](methods-and-actions.md#what-an-action-answers).
- **A method call reads `@if`, `@value` and `@resolveValue` as directives.** At the top of the body of a finder, of a method of an element and of `/v1/new`, and on each parameter, the three keys are a write envelope; they were data. A body that carried one of these keys as a value to pass now has it applied: under a false `@if` the method is not called. See [Methods and Actions → Write Envelopes on a Call](methods-and-actions.md#write-envelopes-on-a-call).
- **A `@type` that names a type the position cannot be is `400`.** It answered `200` and the body was dropped. Send the type of the element, or none. See [gotcha 47](common-gotchas.md#47-a-declared-type-key-is-not-always-one-you-can-write).
- **An array as an element of an array body is `400`**, unless the target takes any JSON. Its elements were dropped with a `200`. Send one flat array.
- **A key that begins with `@` and is no directive is refused in a stored JSON document too**: a key-value document, the `body` of a mapped type, a config panel's map. It was stored. The keys that pass are `@type`, `@self`, `@if`, `@value` and `@resolveValue`, and a key of a key-value store cannot begin with `@`. Rename such keys before the upgrade. See [gotcha 50](common-gotchas.md#50-a-typo-in-a-directive-key-is-a-400-not-a-silent-unconditional-write).
- **An object that exists elsewhere, named in a list that takes none in, is `400` `failed indexing`.** An order's `sellers`, `buyers`, `shipments` and `payments` and a delivery's `items` hold objects of their own: an identifier in such a list that names an object of another parent is refused. A line of another order in an order's `items` answers `400` `Item does not belong to the order.`, as before. See [Error Types](overview.md#error-types) and [Working with Orders → Adding, Replacing and Removing Lines](working-with/orders.md#adding-replacing-and-removing-lines).
- **Below a parent that is not there, a list write creates the parent and the element.** It created the parent alone, so the element had to be sent twice. And the first write to one member of a `/v1/config/…` document that nobody has written is stored; the first such request answered `200` `null` and stored nothing. See [What a `PUT` Creates](overview.md#what-a-put-creates).
- **In the body of a new object a directive is decided before the object is made.** A reference under a false `@if` is not linked, and a member the resource requires is required under a false `@if` too: a create that hid a required member behind a condition is refused when the condition is false. See [Resource Patterns → Write Envelopes](resource-patterns.md#write-envelopes-if-resolvevalue-and-value).
- **A `replace` that leaves a return row without a unit is `400`.** `PATCH /v1/return-items/<row>` with `{"productInstances": {"replace": []}}` answers `400` `A return item must have a quantity greater than zero.`, and the row keeps its units. It answered `200` and changed nothing. See [Product Instances → Replacing a Row's Units](../guide/examples/product-instances-tracking.md#48-replacing-a-rows-units).
- **A `replace` of a row's `productInstances` holds every element sent, and an empty `replace` empties the row.** It kept the last element, and an empty one did nothing. The form is `{"productInstances": {"replace": […]}}` in a `PATCH` of the row. A `New` return row refuses an empty one (the entry above), and a delivered, fulfilled or posted row answers `409` to any. See [Product Instances → Replacing a Row's Units](../guide/examples/product-instances-tracking.md#48-replacing-a-rows-units) and [gotcha 158](common-gotchas.md#158-a-put-of-units-at-a-rows-productinstances-stores-nothing).
- **A number member of a unit takes a number.** A text that is not all of one number (`"storage": "128GB"` in a unit's `domain`) answers `400` `'storage' takes a number.` Another number was stored. Send `128` or `"128"`. See [Product Instances → Directives in domain, and What a Member Takes](../guide/examples/product-instances-tracking.md#54-directives-in-domain-and-what-a-member-takes).
- **A directive in a unit's `domain` is decided.** `domain` and each member of it take a write envelope. See [Product Instances → Directives in domain, and What a Member Takes](../guide/examples/product-instances-tracking.md#54-directives-in-domain-and-what-a-member-takes).
- **A list element written as `{"@value": {"identifiers": {…}}}` links the stored object.** It made a second object with the same identifier. A tenant that used the form can hold such pairs from before: a read by the identifier answers `409` for them, and one of the two is given another value by its key. See [Resource Patterns → Identifiers inside `@value` only](resource-patterns.md#identifiers-inside-value-only).

### F2. Reads and filters

- **A finder called with a list of bodies and a path after it answers a list**, one entry for each body. It answered `null`. See [Methods and Actions → A List of Bodies](methods-and-actions.md#a-list-of-bodies).
- **A filter on a value of more than sixteen digits matches that value only.** It matched every value with the same first sixteen digits, so a filter on a long number or a long numeric identifier can answer fewer rows than it did.
- **`~where(toString=…)` is `400`**, and so is a filter on any other name every object has (`hasOwnProperty`, `constructor`, `valueOf`, `__proto__`). See [Operators Catalog → `~where`](operators-catalog.md#wherepredicates).
- **Under a read scope, more than forty members read their value where they read `null`.** A client that took the `null` of a read-only key for "not set" reads values. See [Credentials → Every Write Scope Has a Read Twin](credentials.md#every-write-scope-has-a-read-twin).
- **`text/csv` prints dates, decimals and objects as their values.** A date is its ISO text (it printed `""`), a decimal its number (it printed `value=…`), and an object in a list `key=value` pairs (it printed `[object Object]`). An empty list prints `""`. A loader that worked around the old output is changed. See [Response Formats → What a Value Prints](overview.md#what-a-value-prints).
- **A product without a warning reads `"warning": null`** where the member is named, and has no `warning` in `~withAll`, under the read scopes as under `products:write`. Under the read scopes it read `""`. A client that tested for the empty text tests for `null`. See [Working with Products → Optional Fields](working-with/products.md#optional-fields-require-with-to-include).

### F3. Configuration

- **An EPI configuration under `/v1/context` takes no write.** A write of its values at `/v1/context/<contextConfigId>` is `403` `This EPI configuration is read-only`, for the integration itself and for `admin` too.

    | You wrote | Write |
    |-----------|-------|
    | `PUT /v1/context/<contextConfigId>` with the values | the values at `/v1/epi-configurations/…`, under the scope `integrations` |

    See [Configuration Store → Writing an EPI configuration's values](working-with/configuration-store.md#writing-an-epi-configurations-values).
- **Values written to a config panel or an EPI configuration are merged** into the values held. A client that sent a short body to drop the other members sends `null` for each member to drop, or `{"configuration": null}` first. A client that always sent every value sees no change. See [Configuration Store → Config Panel Values](working-with/configuration-store.md#config-panel-values).
- **In an EPI configuration `null` removes a member** (`{"limit": null}`; the `null` was stored), and values that are no object are `400` `Expected a configuration object` (they were stored).
- **A panel's `schema` written without a member that holds a value is `400`** until the same body sends `null` for that value. See [Configuration Examples → Config Panels](../guide/examples/configuration.md#config-panels).
- **More secrets of `/v1/config` documents read `********`**: `privateKey` of `/v1/config/spar`, `enrollmentKey`, `ccuKey`, `enrollmentCert` and `ccuCert` of `/v1/config/infrasec`, `totpEncryptionSecret` of `/v1/config/root-price-checking-terminal`, `magicLinkSecret` of `/v1/config/booking` and `signinTokenSigningKey` of `/v1/config/consumer-signin`. A client that read them to copy or back up a configuration gets the mask, and the mask written to the target changes nothing: carry the values from where they were issued. See [gotcha 33](common-gotchas.md#33-the-mask-written-back-to-a-secret-changes-nothing).
- **`/v1/key-value-stores/<name>/keys` is the list of the store's keys.** An entry that is itself named `keys` is reached at `/v1/context/kv/<name>/keys` only. See [Configuration Store → The administrator's route](working-with/configuration-store.md#the-administrators-route-v1key-value-stores).
- **A key-value document that carries `@type` is stored as sent**: no `400` for a member of the wrong type, and no member dropped. A client that relied on the type check validates the document itself. See [Configuration Store → Key-Value Stores](working-with/configuration-store.md#key-value-stores).
- **The body of a store written at `/v1/key-value-stores` applies `@if`, `@value` and `@resolveValue`.** They were stored as keys of the store.
- **A single value written over a list under a key is stored as sent** (it became a list of one), and a `PATCH` of a list stores the list (it became a list in a list). A client that unwrapped either stops.
- **At the path of a list in a panel, an EPI configuration or a document, `DELETE` and `null` remove the list** (they did nothing), and a `PUT` answers the list written (it answered the old one).
- **`/v1/config/mobile-pick` is one set of values for the tenant.** Every node's address answers the same values, and a write under one node changes them for all; each node had its own. Write the values once, and do not write per store. See [Configuration Examples → Mobile pick](../guide/examples/configuration.md#mobile-pick-v1configmobile-pick).
- **`/v1/config/mobile-pick` and `/v1/config/root-price-checking-terminal` hold the values the mobile app and the price checker use.** A tenant that wrote these settings through the API before the upgrade writes them once more after the upgrade and reads them back.

### F4. Orders

- **A new order takes more from its trade relationship**: both delivery policies, the payment term, the delivery term and the supplier's contact person. Values the request gives itself win. An integration that relied on these members being empty on a new order sends its own. See [Working with Orders → Policies, Terms and Contacts](working-with/orders.md#policies-terms-and-contacts) and [Working with Purchasing → What a Fresh Order Reads](working-with/purchasing.md#what-a-fresh-order-reads).
- **An order is refused without a project reference where the relationship has one valid today.** A new order between two parties whose trade relationship has a project reference valid today answers `400` unless it names one of them in `projectReference`. See [Working with Purchasing → Project References on a Purchase Order](working-with/purchasing.md#project-references-on-a-purchase-order).

### F5. Deliveries and picking

- **A `DELETE` of a delivery deletes.** A `New` delivery is removed with its rows and answers `deletedCount` 1; it answered `deletedCount` 0 and nothing happened. An approved delivery answers `409` `Approved deliveries cannot be removed.` where it answered `200`. A client that sent the `DELETE` and went on to use the delivery stops sending it. See [Working with Purchasing → What Can Be Changed, and When](working-with/purchasing.md#what-can-be-changed-and-when).
- **An emptied delivery reads `discrepancy` `["None"]`**, where it read `["Underdelivery", "ZeroDelivery"]`.
- **`approve` on a delivery can answer `409`.** A row whose order row was cancelled or changed on its order, was received on another delivery or is on another open delivery refuses the approval. The approval of a delivery whose order was cancelled answered `200` and put the units into stock. Remove such rows, and receive goods that did arrive as rows without an order row. See [Working with Purchasing → Delivery Actions](working-with/purchasing.md#delivery-actions).
- **`cancelRemainder` comes after the approval of the open delivery.** Run first, it makes that approval answer `409`. Approve what was received, then close the rest of the order. See [Working with Purchasing → Cancelling, and Closing the Rest of a Partly Received Order](working-with/purchasing.md#cancelling-and-closing-the-rest-of-a-partly-received-order).
- **Picking is written under `logistics:write`.** The scope begins, finishes and cancels picking rows and deletes `New` rows and `New` picking orders; picking was read-only. Review which keys hold `logistics:write`. See [Working with Purchasing → Picking Rows](working-with/purchasing.md#picking-rows).

### F6. Parties and trade relationships

- **`DELETE /v1/trade-relationships/{id}` answers `409`** `Only a trade relationship with a manufacturer can be deleted.`, or removes the relationship when it carries `supplierIsManufacturer: true` or its supplier is the `manufacturer` of a manufacturer relationship. It answered `{"deletedCount": 1, "info": "Deleted 1 items"}` and removed nothing. See [Working with Customers → Deleting a Trade Relationship](working-with/customers.md#deleting-a-trade-relationship).
- **`DELETE /v1/trade-restrictions/{id}` removes the restriction.** It answered `{"deletedCount": 0, "info": "Nothing happened"}`.
- **`actions.revoke` on a trade restriction ends the restriction.** It answered `200` and did nothing. See [Suppliers → A Trade Restriction, and Its Revoke](../guide/examples/suppliers.md#step-8-a-trade-restriction-and-its-revoke).
- **Members that a write ignored are stored or refused.** A trade relationship's `supplierStatus`, `customerStatus`, `underdeliveryPolicy` or `overdeliveryPolicy` outside its set, a `gln` that is not valid, a phone number that is not international and an entry without a `role` in `phoneNumbers` or `postalAddresses` answer `400` where they answered `200`. Inside their sets the statuses and policies are stored, and a new order copies the policies. See [Working with Customers → Statuses, Credit Approval, Texts and Delivery Policies](working-with/customers.md#statuses-credit-approval-texts-and-delivery-policies), [The GLN of a Company and a Store](working-with/customers.md#the-gln-of-a-company-and-a-store) and [Phone Number Format](working-with/customers.md#phone-number-format).

### F7. Prices and discounts

- **The price of a sale is the most specific eligible price, not the lowest.** A cheaper price without sellers or buyers does not undercut a price for the store or for the customer, and a price for a customer or a customer group applies also when it is higher than the general one. A tenant that relied on "the lowest wins" reviews its store and customer prices before the upgrade. See [Working with Prices → Price Selection Logic](working-with/prices.md#price-selection-logic).
- **`DELETE /v1/prices/{id}` ends a price that has started instead of removing it.** The answer is the same `{"deletedCount": 1, …}`; the price stays at its address, in `/v1/prices` and in its product's `prices`, with `to` set. A client that lists prices leaves out those with a `to` in the past. See [Working with Prices → Ending and Deleting a Price](working-with/prices.md#ending-and-deleting-a-price).
- **The identifier of a deleted price stays taken.** A `PUT` or a `PATCH` at it writes the ended price and keeps its end; the `PATCH` answered `404` and the `PUT` made a new price. Send `"to": null` to have the price apply again, or a new identifier for a new price. See [Writing an ended price, and reopening it](working-with/prices.md#writing-an-ended-price-and-reopening-it).
- **`PUT /v1/products/{id}/prices` ends the prices it leaves out** instead of removing them, and `PUT … []` answers the ended prices instead of `[]`. The list of a product only grows. See [A product's price list](working-with/prices.md#a-products-price-list).
- **A manual discount out of range is `400`**: a percentage outside 0 to 100 or `null`, or a negative amount, wherever it is written, an order's `POST` included. It was stored. See [Working with Orders → Manual Discounts](working-with/orders.md#manual-discounts).
- **`DELETE /v1/discount-phases/{id}` removes the phase**, or answers `409` for the Default phase and for a phase that a rule or a manual discount names. It answered `200` and did nothing. See [Discount Rules → Deleting the rule's phase](../guide/examples/discount-rules.md#deleting-the-rules-phase).
- **`DELETE /v1/fx-rates/{id}` removes the rate.** It answered `200` and did nothing. See [Exchange Rates → Changing and Removing a Rate](working-with/exchange-rates.md#changing-and-removing-a-rate).

### F8. Stock

- **`POST /v1/stock-counts` makes a saved count in `New` with its rows, or answers `400`.** It answered `200` with an empty object. See [Stock & Inventory Guide, Part 4](../guide/examples/stock-inventory-guide.md#part-4-stock-counts--physical-inventory).
- **A stock count is moved by actions on the count.** Counting alone does not complete it, and the states `PendingReview` and `Cancelled` are new. A client that counted every line and waited for `Completed` runs the action. See [A Stock Count from Queue to Approval](../guide/examples/stock-counts.md).
- **Three writes that answered `200` and changed nothing take effect**: `default` on a stock is written, `placeType` on a stock place is stored, and a `DELETE` of a stock place removes it. A client that sent one of them as a no-op changes data. See [Working with Stock → Logical Stocks and the Default Stock](working-with/stock.md#logical-stocks-and-the-default-stock), [The Type of a Stock Place](working-with/stock.md#the-type-of-a-stock-place) and [Deleting a Stock Place](working-with/stock.md#deleting-a-stock-place).
- **`"posted": false` on a stock adjustment makes a draft** that books nothing until `actions.post`. A body that carried the member with `false` and expected a posted adjustment drops it. See [Working with Stock → Draft Adjustments](working-with/stock.md#draft-adjustments).

### F9. Products

- **`instanceType` is the first of a node's instance types, by name.** A node with several types read `instanceType` `null` and its products read `instanceProperties` `{}`; both answer. Writing `instanceType` with another type than the one read replaces every type of the node: write `instanceTypes` to keep several. See [Working with Products → Instance Types](working-with/products.md#instance-types).
- **A `PATCH` of a commodity code with another `identifiers.code` changes the code**, at `/v1/hs-codes`, `/v1/cn-codes`, `/v1/taric-codes` and `/v1/hts-codes`. It answered `200` and changed nothing. It can answer `409` (the code is taken) and `400` (not a code of that type).
- **A `PUT` at `/v1/elements/properties/Product::<name>` defines a property of products or is refused.** With a name of the form `x<Name>` and an `objectType` it defines the property; otherwise it answers `400`. It answered `200` `null`. See [Working with Products → Defining a property](working-with/products.md#defining-a-property).

### F10. POS

- **A profile's `functions` write does not make a POS function.** The member reads empty and a write to it is accepted and discarded. Create functions at `/v1/pos-functions` and place them with tiles. See [POS Examples → The Profile's Settings](../guide/examples/pos.md#the-profiles-settings).
- **POS function members that were dropped in silence are stored and read back**, and a `pos:read` key reads all of them. A client that sent settings a function did not keep now sets them. See [POS Examples → What Each Subtype Carries](../guide/examples/pos.md#what-each-subtype-carries).
- **A serial barcode scanner created without its serial members reads `baudRate` 9600, `dataBits` 8, `stopBits` 1, `parity` `None` and `hostProtocol` `Generic`.** They read `null` (see [A19](#a19-devices-and-peripherals)). See [POS Examples → Scanners](../guide/examples/pos.md#scanners-and-the-read-only-device-collections).
- **A `DELETE` of a payment terminal or a device role removes it.** It answered `Nothing happened`. A payment terminal in use answers `409`. See [POS Examples → Payment Terminals](../guide/examples/pos.md#payment-terminals) and [Device Roles](../guide/examples/pos.md#device-roles).

### F11. Retail money and reports

- **A cash register report is written under `retail:write`**: its notes, its counts and its actions (report, approve, revise, e-mail). A client that sent such writes expecting them to be ignored changes the report. See [Cash → Cash Register Reports](cash.md#cash-register-reports).
- **`retail:read`, and so every `read:api` key, reads the POS audit event texts**, which can name customers and cashiers, and cash transfers, cash float slips, period reports and sales statistics. `retail:write` writes cash transfers and period reports and makes POS audit reports. Review which keys hold the two scopes. See [POS Audit → Scopes](pos-audit.md#scopes).
- **`inspectedBy` of a cash register report is the person who approved it.** The member is absent from a plain `GET` until the report is approved (named in `~just(…)` it reads `null`), and then names the approver. It named the reporter. A client that read the reporter there reads `reportedBy`. See [Cash → Cash Register Reports](cash.md#cash-register-reports).

### F12. Wallets and payments

- **The answer to `cancel` on a wallet carries the balance after the action**. It carried the balance from before. See [Wallets → Top Up, Cancel, Buy Back](../guide/examples/wallets.md#top-up-cancel-buy-back).
- **`wallets/issue` with an `amount` of 0 or below is `400`** `Invalid amount. Must be a positive number.` It answered `500` with the same text. See [Wallets → When a Request Is Refused](../guide/examples/wallets.md#when-a-request-is-refused).
- **A payment order's `identifiers` hold `payersId` and `payeesId`** where the payer or the payee numbers its payments, in every answer that holds the identifiers. A `PATCH` naming either answers `200` and stores nothing; it answered `400`. See [Working with Orders → Payment Orders](working-with/orders.md#payment-orders).

### F13. Credentials and users

- **Writing `password` through the API revokes every outstanding invitation, reset link and code** of those credentials. Set the password after the user has used the link, or send a new invitation after the write. See [Credentials → Revoking Links and Codes](credentials.md#revoking-links-and-codes).
- **A PIN that other PIN credentials hold is `409`** `Another PIN already holds this value.` It was stored. See [Credentials → PIN Credentials](credentials.md#pin-credentials).
- **`DELETE /v1/user-roles/{id}` removes the role and every assignment of it, and `DELETE /v1/user-role-assignments/{id}` removes the assignment.** Both answered `Nothing happened`, so a client that sent them as a no-op removes data. See [Roles → Removing a Role](user-roles.md#removing-a-role) and [Listing and Removing Assignments](user-roles.md#listing-and-removing-assignments).
- **A `name` sent on an API key is stored**, and a read carries it. It was dropped. See [Credentials → API-Key Credentials](credentials.md#api-key-credentials).

### F14. Sync webhooks

- **`out.http.auth.sign.secret` written as the key itself reads `********`.** It read in clear. A client that copied a webhook by its `GET` carries the mask, not the key. See [Sync Webhooks → What a read shows of a secret](sync-webhooks.md#what-a-read-shows-of-a-secret).

### F15. Additive members, for strict consumers

**In a plain `GET`.** `identifiers` and `actions` on a picking row; `applicableProductGroups` on a return reason and on a discount reason; `notes`, `imposer`, `releaser` and `actions` on a trade restriction; `monitorsDescription` and `labels` on a manufacturer relationship; `includesAllCurrencies`, `timeOfDay`, `daysOfWeek`, `daysOfMonth`, `errors`, `warnings` and `actions` on a discount rule; `cappedByProductMaxDiscount` on a manual discount; `active` on a product package class; `countryOfOrigin` on a batch, once set; `orderLimitMode` on a hazard class, once set, also under the read scopes; three more lists in a product's `xrefs`; 23 more figures on an X and a Z report, and as many more columns in a CSV export of them; `serialNumber` on a Z report; `shortDescription` and `longDescription` on a permission, once set; `createdBy` on a stock adjustment and `manualNotes` on its rows, once set; `passwordResetRequired` on local credentials (`false` by default); `identifiers.userId` on a user read under `users:read` or `admin:read`; `exportOnApproval` in `/v1/config/root-order` (`true` when not set).

**With `~with` or `~withAll`.** A row's members are asked for on the row: at the rows' path (`…/items~withAll`) or by name inside the parent (`~with(items~with(…))`); `~withAll` on the order, the delivery or the return leaves its rows in their plain read. On an order and its rows the four dates, `paymentTerm`, `deliveryTerm`, `supplierInstruction` and, on a row, the two delivery policies; on an order `supplierContactPerson`, `customerContactPerson`, `carrier`, `projectReference`, five sums, `matchingCustomerOrders`, `matchingSupplierOrders`, `costs`, `totalFreightAmount`, `totalDutyAmount`, `exchangeRate` and `fixedExchangeRate`; on an order row four notes and `manufacturer`; `requiresCreditApproval` on a payment method; `user` on a trade record. On a delivery `approvalTime`, `isArrivalRegistered`, `isPicked`, `totalAmount`, `totalAmountExclVat`, `costs`, `totalFreightAmount`, `totalDutyAmount`, `awaitingCustomerOrders` and `awaitedProducts`; on a delivery row and a return row `unitAmountExclVat`, `unitAmountInclVat`, `discountAmountInclVat` and `vatPercentage`; on a return `totalAmount`, `totalAmountExclVat`, `carrier` and `exchangeRate`. On an agent the three contact lists; on a trade relationship the statuses, `creditApproved`, the policies, `subRelationships` and `actions`. On every product node `globalNotes` and `imageRelations`; on a group, a family and a product `instanceTypes`, `vatClassSource`, `vatClassInferred` and the eight stock count tolerances; on a product and a family `pickingInstructions` and `salesChannelRelations`; on a product `replenishment`, `stockAccounts`, `stockPlaceAccounts` and `nextArrival`, and `totalStockValue` and `unitStockValue` on each row of `stockAccounts`; on a family `attributes`; on a group `receiptReturnDefaultReason` and `propertyBindings`; on an assortment context `receiptPaper` and `primaryManufacturer`; on a property `subjectType` and `objectType`; on a method `thisType` and `resultType`; on a type `values`, and `code` on each value of a tenant-defined list. On a stock count item `recountReason`, `recountRequestedBy`, `recountRequestedAt`, `withinTolerance` and `varianceValue`; `description` on a stock count; `timestamp` and `parent` on an observation. On a calendar `owner` and `intervals`; on a supply route `maxSafetyDays`, `cycles` and the four stage windows; a product's stock progression; `supplierInstruction` on an order rule. On a currency denomination `instanceType`, `divisible` and `actions.remove` (a `DELETE` still only inactivates). New members on receipts and their rows: see [Receipts → Names, Notes and Delivery](receipts.md#names-notes-and-delivery-the-members-the-back-office-shows).

This list is a selection. 26.2.6 added more members that a plain `GET` leaves out: more on the types named above (`customerPeriods` and `supplierPeriods` on an order and its rows, the four description and notes members of a trade relationship, `actions` on a stock count and on a stock count item), and members on local credentials, a user, a person, a company and a store, a device, a wallet, a wallet provider, a price and a period, a cash register report, the delivery term types, a shipment integration, a loyalty integration, a file, a property, a calendar and a supply route. The schema of a type in the OpenAPI document names every member of the type, and `x-cos-essential`, where a member carries it, says whether a plain `GET` answers the member. See [OpenAPI Extensions → `x-cos-essential`](openapi-extensions.md#x-cos-essential).

**Collections.** Under `supply-chains:read` and `supply-chains:write`, and so readable under `read:api`: `/v1/replenishment-rules`, `/v1/order-proposals`, `/v1/contact-person-relationships`, `/v1/buyer-sub-trade-relationships`, `/v1/message-deliveries`, `/v1/certification-standards`, `/v1/certifications` and `/v1/site-audits`. Under `products:read` and `products:write`: `/v1/product-copy-templates`, `/v1/fire-permits` and `/v1/dangerous-good-limit-overrides` (read-only under both). Under the stock scopes: `/v1/stock-count-requests`, `/v1/stock-revaluations` and `/v1/stock-revaluation-items`. Under the retail scopes: `/v1/cash-transfers`, `/v1/cash-float-slips`, `/v1/pos-audit-events`, `/v1/pos-audit-reports`, `/v1/period-reports` and `/v1/sales-statistics`. Under `pos:read` and `pos:write`: `/v1/comparison-report-configurations`, `/v1/scales`, `/v1/serial-scales`, `/v1/dummy-scales`, `/v1/star-bluetooth-printers`, `/v1/epson-label-usb-printers` and `/v1/epson-label-serial-printers`. Under the price scopes: `/v1/price-change-reasons`. Under the wallet scopes: `/v1/wallet-liability-records`. Under `integrations:read` and `integrations`: `/v1/loyalty-providers`. Under `admin:read` and `admin`: `/v1/system-tasks`, `/v1/authn-attempts`, `/v1/authn-lockouts`, `/v1/audit-log-entries` and `/v1/local-credentials-binding-grants`. Under `users:read`, `admin:read` and `admin`: `/v1/oidc-generic-credentials`. Read-only under the order scopes: `/v1/manual-costs` and `/v1/notification-skipped-events`.

**Config documents.** Under the scope `config`: `/v1/config/click-and-collect`, `/v1/config/mobile-customer-validation`, `/v1/config/email`, `/v1/config/order`, `/v1/config/kivra`, `/v1/config/kivra-stores`, `/v1/config/desktop-client`, `/v1/config/analytics-jobs`, `/v1/config/tax-reference` and `/v1/config/retail`.

**Actions and calls.** On an order `addManualFreight`, `addManualDuty`, `removeManualCost`, `sendDocumentEmail`, `applyHeaderTermsToItems` and `pickInternal`; on a delivery `addManualFreight`, `addManualDuty`, `removeManualCost`, `sendDocumentEmail` and `addItemsFromOrder`; `sendDocumentEmail` on a return; `begin`, `finish` and `cancel` on a picking row; `addProjectReference`, `renameProjectReference` and `removeProjectReference` on a trade relationship (the first and the last are gone in 26.2.7, see [G3](#g3-requests-and-writes)); `revoke` on a trade restriction; `remove` on a discount rule; `ensureVariants` on a product family; `/v1/gs1-series/issue` and `actions.issueTo` on a GS1 series; `actions.makeXReport` on a POS terminal (`pos:write`); `count`, `countDenominations`, `report`, `approve`, `revise` and `sendDocumentEmail` on a cash register report; `actions.post` on a draft stock adjustment; on a stock count `addProducts`, `resume`, `complete`, `zeroUncountedItems`, `excludeUncountedItems`, `submitForReview`, `approve`, `approveOutOfTolerance` and `cancel`, and on a stock count item `reset`, `requestRecount`, `withdrawRecount` and `sendToQueue`; `repurchase` on a wallet; on local credentials the actions `sendResetEmail` and `revokeLinksAndCodes` and the calls `issueInvitationCode` and `issueResetCode`. The new collections have actions of their own: `decide` and `applyProposal` on an order proposal, `createStockCount` on a stock count request, `complete` on a cash transfer, `recalculate` on a period report, `retryNow` and `unschedule` on a system task and `lift` on an element of `/v1/authn-lockouts`. In the request of a call: `walletProduct` and `activate` in `/v1/wallets/issue`, and `product` and `site` in `/v1/order-proposal-recalculation`. A new root: `/v1/random`, which answers a text made at random.

**In the OpenAPI document.** The members of `actions` carry `x-cos-method`, and the ten actions of a sync webhook and of an integration are typed `action`; they were `void method`. A generator that switched on the type name updates. See [OpenAPI Extensions → `x-cos-method`](openapi-extensions.md#x-cos-method).

**What the new members do and refuse.** A delivery row's `unitAmountExclVat` is written by a key bound to an organization; a key bound to none gets `400`. See [Working with Purchasing → Reading a Delivery](working-with/purchasing.md#reading-a-delivery). A key with `calendars:write` alone names as a calendar's `owner` the node it is bound to, or a store directly under it; another agent answers `400`. See [Calendars and Supply Routes → The Owner](working-with/calendars-and-supply-routes.md#the-owner). A revaluation row that names units of a batch revalues that batch's units. See [Working with Stock → Revaluation Item Fields](working-with/stock.md#revaluation-item-fields). `totalStockValue` and `unitStockValue` on a row of a product's `stockAccounts` need a stock scope beside the product scope, and read `null` without. See [Working with Stock → A Product's Stock per Stock and per Place](working-with/stock.md#a-products-stock-per-stock-and-per-place).

A consumer that rejects unknown members updates its schema. That holds for every list above. "Collections", "Config documents" and "Actions and calls" name every addition of their kind, and "In a plain `GET`" names the members a client meets without asking for them. "With `~with` or `~withAll`" names a selection: a consumer that asks for `~withAll`, or for `~with` members of the types named under it, takes the member names from the OpenAPI document. The pages: [Working with Orders → Field Reference](working-with/orders.md#field-reference), [Working with Purchasing → Reading a Delivery](working-with/purchasing.md#reading-a-delivery), [Replenishment and Order Proposals](working-with/replenishment.md), [Calendars and Supply Routes](working-with/calendars-and-supply-routes.md), [Dangerous Goods](working-with/dangerous-goods.md), [Working with Stock → Stock Revaluations](working-with/stock.md#stock-revaluations), [Cash](cash.md), [POS Audit](pos-audit.md), [Sales Reports](sales-reports.md) and [Type Members](type-members.md).

### F16. Fixed

- `addFunds` on a gift card tops the card up and answers `200`; it answered `500`. See [Wallets → Top up](../guide/examples/wallets.md#top-up).
- `PATCH {"status": "Active"}` on a discount rule that an older back office stored without a validity period makes the rule apply. It read `Active` and gave nothing. See [Discount Rules → Discount Rule Anatomy](../guide/examples/discount-rules.md#discount-rule-anatomy).
- An observation, or a `replace` of the counted units, on a stock count that is not `New` or `Ongoing` answers `409`; it answered `500`. See [Stock & Inventory Guide → Recording Observations](../guide/examples/stock-inventory-guide.md#42-recording-observations).
- `POST /v1/receipts` with a negative `quantity` or `unitAmount` on a line answers `400`; it answered `500`. See [Receipts → What an Import Refuses on a Line](receipts.md#what-an-import-refuses-on-a-line).
- The OpenAPI documents hold no reference that leads nowhere: every `$ref` resolves inside its document, and a list of a type is an array of its component. A generator that patched the documents stops. See [About → Where the OpenAPI Documents Are Served](about.md#where-the-openapi-documents-are-served).

### F17. Calendars

- **`DELETE /v1/calendars/{id}` removes the calendar and its rules**, or answers `409` `The calendar is referenced by a calendar rule or a supply route and cannot be deleted.` It answered `{"deletedCount": 0, "info": "Nothing happened"}`. A client that sent the `DELETE` as a no-op removes data.
- **A calendar rule that is deleted, or taken off its calendar by `remove` or `replace`, is gone.** It was kept without a calendar, and still answered at `/v1/calendar-rules`.

---

## Part E: new in 26.2.5

### E1. Requests and writes

- **A `key` in a body that names nothing is `400` `failed indexing`.** It made a new object under another key.

    | You wrote | Write |
    |-----------|-------|
    | `"identifiers": {"key": "<a key that may not exist>"}` | `"identifiers": {"key?": "<the key>"}`, for "this key if it is there" |

    See [A Database Key That May Not Be There: `key?`](overview.md#a-database-key-that-may-not-be-there-key).
- **A `PATCH`, `PUT` or `POST` through an element that is not there is `404`.** It answered `200` `null`, and `204` at a member, so a write that reached nothing looked like a write. Create the element first. See [A Write Through an Element That Is Not There Answers `404`](overview.md#a-write-through-an-element-that-is-not-there-answers-404).
- **A read of a name the type does not have, below an element that is not there, is `404`.** It answered `200` `null`.
- **`@expect` inside `identifiers` is refused** with `400` `unknown directive`.

    | You wrote | Write |
    |-----------|-------|
    | `"identifiers": {"@expect": …}` for "only an object that is there" | `"@if": "$this"` on the element |
    | the same for "only one that is not there" | `"@if": "!$this"` on the element |

    See [gotcha 50](common-gotchas.md#50-a-typo-in-a-directive-key-is-a-400-not-a-silent-unconditional-write).
- **The text `null`, in any casing, is read as null** in a text member and as an identifier value. `"NULL"` as an identifier value made an object, and a name `Null` was stored. See [Primitives → Strict String](primitives.md#strict-string).
- **A decimal sent as `"1e1"` is stored as 10.** It was stored as 1. `"0x10"` and `"Infinity"` are refused; `"0x10"` was stored as 0. See [Primitives → Text Forms a Decimal Reads](primitives.md#text-forms-a-decimal-reads).
- **A selection after a write shapes the answer.** A projection in the return path of a write (`PATCH <element>~just(…)`), on a finder's whole answer and after `~distinct` is applied; it was ignored and the default body came back. A client that wrote one and read the default body reads the projected body: drop the selection or read what it names. See [What a Write Answers](overview.md#what-a-write-answers).

### E2. Reads and finders

- **Finders follow one rule.** A filter whose named members are all `null` answers nothing; the order finders and the delivery finder answered everything. `{}` answers everything; the agent finder and the receipt finder answered nothing. Leave a member out when it has no value. See [Resource Patterns → Finders](resource-patterns.md#finders).
- **The receipt finder takes `seller` and the receipt's own text and number properties**, and answers `400` where it answered `500`. See [Receipts → Receipt Finder](receipts.md#receipt-finder).
- **`(a ?? b)/@type` answers `null`.** It answered the type's name.
- **`~distinct()`, `~typeless()`, `~withAll()`, `~toLower()`, `~toUpper()` and `~toString()` on one value answer as the bare operator.** They answered `404`. See [gotcha 9](common-gotchas.md#9-parentheses-are-forbidden-on-parameterless-operators-and-a-missing-argument-is-not-always-an-error).

### E3. Configuration

- **Below a panel's values, a key the schema does not declare is `404`**: for a `GET` (it was `200` `null`), for a `PUT` (it was `400` `Unknown config panel member`) and for a `PUT` of `null` (it was `204`). A member of a declared group that holds nothing reads `200` `null`; it was `404`. See [Configuration Store → Config Panel Values](working-with/configuration-store.md#config-panel-values).
- **A write of one member of an EPI configuration answers `200` with the value and stores it.** It answered `204`.
- **`********` written where a secret holds nothing stores nothing.** Local credentials created with `"password": "********"` have no password, and a required secret of a panel created with the mask is `400`. A client that restored a configuration from a `GET` sends the real values. See [Credentials → Secrets Go In, They Never Come Out](credentials.md#secrets-go-in-they-never-come-out).

### E4. Order actions

- **A cancel action that cannot cancel is `400`.** `tryCancel` on an order that is not wholly `Committed`, `cancelRemainder` with nothing outstanding and `cancelItems` with no unit left to cancel answered `200` and did nothing. A retry after a lost answer can be refused although the first call worked: read `status` before the retry. See [Working with Orders → What the Cancel Actions Answer](working-with/orders.md#what-the-cancel-actions-answer) and [gotcha 54](common-gotchas.md#54-trycancel-on-a-partly-received-order-is-refused-with-400).
- **Order rules are new, and a new order takes values from the rules that match it.** The rules that match its seller and buyer set its currency, terms, delivery address, contacts and supplier instruction, and its trade relationship's `defaultSupplierInstruction` gives it a supplier instruction. On 26.2.5 the order takes the instruction; the API shows it as the member `supplierInstruction` of an order and its rows from 26.2.6 on, see [F15](#f15-additive-members-for-strict-consumers). Values the request gives itself replace what the rules set, except the currency: an integration that sends a `currency` gets its orders in the rule's currency once a matching rule carries one, so read `currency` in the answer. A tenant with no order rule and no supplier instruction sees no change. See [Working with Purchasing → What a New Purchase Order Takes, and from Where](working-with/purchasing.md#what-a-new-purchase-order-takes-and-from-where).
- **`createPayment` on a line that is not priced yet answers otherwise.** Without `amount`: `400` `Nothing to pay: the listed items are not priced yet.`; it was `Nothing to pay: nothing is owed on the listed items.` With `amount`: the payment is recorded, without a cap; it was `400` `Amount exceeds the unpaid amount (0).` See [Working with Orders → Create Payment](working-with/orders.md#create-payment).

### E5. Stock

Nothing here: the transport stock of a store is an addition, see [E8](#e8-additive-members-for-strict-consumers).

### E6. POS

- **`renderRootTilesetPanel` is gone from a POS profile.** A write of it is a `200` that stores nothing. Place tile sets with `tileSetPlacements`. See [POS Examples → Tile set placements](../guide/examples/pos.md#lay-out-the-tills-screens-tile-set-placements).
- **`hasPayments` on a cart is also `true` when store credit was issued**, and such a cart cannot be discarded. See [POS Carts → The Cart](working-with/pos-carts.md#the-cart).

### E7. Sync webhooks

- **A sync webhook written back as it was read keeps its secrets.** It stored `********` over them, so a client that did a `GET`, changed a member and `PUT` the body had to send the secrets again; it need not. Take `@type` out of `auth.customHeader` and `auth.customSignin.headers` before the write: it is stored as a header, and the webhook cannot send. See [Sync Webhooks → What a read shows of a secret](sync-webhooks.md#what-a-read-shows-of-a-secret).
- **`errorDetails` is set with every `error` and carries `stage`.** Setting `when` clears `error` and `errorDetails`; it left `error`. A monitor that read a kept `error` after a re-arm reads `lastError`. See [Sync Webhooks → What went wrong in a run](sync-webhooks.md#what-went-wrong-in-a-run).

### E8. Additive members, for strict consumers

Local credentials read `"actions": {"@type": "local credentials actions"}` under `admin` and `write:api`: a client that round-trips the record sends the member back harmlessly, but an action set to `true` sends an e-mail each time. `posted` on a stock adjustment. `diningOption` and `storeTransfer` on an order; `transportStock` on a store and `transportPlace` on a stock; `tileSetPlacements` on a POS profile; `diningOption` on a receipt and `parentItem` and `option` on a receipt row. `diningOption` on a POS profile and a POS cart, and `emailReceiptToCustomer`, `confirmAlertHotkey`, `dismissAlertHotkey` and `backHotkey` on a POS profile, all read with `~with`. `optionGroups` on every product node; `asService` on a VAT class. `defaultSupplierInstruction` on a trade relationship. The collections `/v1/supplier-instructions` and `/v1/order-rules`, under `supply-chains:read` and `supply-chains:write` and so readable under `read:api`, and `/v1/pos-tile-set-placements` under `pos:read` and `pos:write`. The endpoint `PUT /v1/assert` ([Assert](assert.md)), the operator `~metadata`, the action `fetchTerminals` of a payment integration and the action `receiveInternal` on an order. In the OpenAPI document the secret members reference the type `secret`, and a `failed coercion` on one says `"targetType": "secret"`. See [Credentials → Local Credentials](credentials.md#local-credentials), [Working with Products → Option Groups](working-with/products.md#option-groups) and [Working with Purchasing → Order Rules and Supplier Instructions](working-with/purchasing.md#order-rules-and-supplier-instructions).

**What the new members do and refuse.** `diningOption` on an order re-prices its lines. See [Working with Orders → Dining Option and Store Transfer](working-with/orders.md#dining-option-and-store-transfer). `storeTransfer: true` makes the approval require two stores of one organization. Goods on their way to a store that has a transport stock count in that store's `totalQuantity` and not in its `availableQuantity`: a tenant that sets a transport stock on a store reads `totalQuantity` as "here or on the way" and uses `availableQuantity` for what can be sold. See [Working with Purchasing → Store Transfers](working-with/purchasing.md#store-transfers). A tile set placement in a slot its surface lacks is `400`, and so is every later write of a profile that holds one; a placement whose tile set leaves the profile is dropped at the next profile write, and a self-checkout orders its tabs by placement. See [gotcha 116](common-gotchas.md#116-a-tile-set-placement-in-a-slot-its-surface-lacks-blocks-every-write-of-the-profile).

### E9. Fixed

- A label whose `applicableOnlyTo` or `requiredProperties` names nothing answers `400`; it answered `500`.
- A category made by a `PUT` at `<product>/categories/<new id>` holds the product. See [Working with Products → Assigning Products to Categories](working-with/products.md#assigning-products-to-categories).
- A `GET` of `purchaseWindow` or `salesWindow` below a period that does not exist answers `200` `null`; it answered `500`.
- `assignedTerminals` of a payment integration lists terminals and answers `200`; it answered `500`, also under `~withAll` on `/v1/agents`, `/v1/systems` and the integration collections. A read does not call the integration. See [Payment EPI → The Terminals an Integration Serves](../guide/examples/payment-epi.md#the-terminals-an-integration-serves).

---

## Part D: new in 26.2.4.1

### D1. Orders

- **Order lines are written through the order.** `POST <order>/items` adds a real line (it answered `201` and an empty line the order did not get), a `DELETE` of a `New` line removes it (it answered `200` and removed nothing), and a `PUT` of the list replaces it. A client that sent such writes without effect changes orders.

    | You wrote | Write |
    |-----------|-------|
    | `POST /v1/trade-order-items` (`201`, an empty line) | `POST /v1/trade-orders/{id}/items`; the old address is `400` |

    See [Working with Orders → Adding, Replacing and Removing Lines](working-with/orders.md#adding-replacing-and-removing-lines).
- **A price on a `Reserved` line is `409`**, unless it is the price the line reads. On a `Committed` line it is still a `200` that changes nothing. Set prices while the line is `New`. See [Working with Orders → Constraints](working-with/orders.md#constraints).
- **A write of an order's lines answers each line as it stands when the request ends.**

### D2. POS

- **A preset discount function reads as `preset discount function`.** It read as `manual discount function`, and the preset row note and receipt note functions read under their own `@type` too. A client that picked functions out by `@type` adds the three types. See [POS Examples → The Preset Discount Function](../guide/examples/pos.md#the-preset-discount-function).
- **The write that creates a POS function answers the members of the function's own type.** See [POS Examples → POS Functions](../guide/examples/pos.md#pos-functions).
- **The membership consent settings of a POS profile are checked together.** A profile write that leaves them inconsistent answers `400`: send them in one body. See [POS Examples → The Create-Customer Form](../guide/examples/pos.md#the-create-customer-form).
- **`{"customer": null}` on a cart with a loyalty session is `409`.** It detached the customer. The customer is removed at the till, which cancels the session. Where the active loyalty provider supports rewards, the request answers `200`: the customer is removed and the session is kept. See [POS Carts → The Cart's Customer, Note and Visibility](working-with/pos-carts.md#the-carts-customer-note-and-visibility).

### D3. Fixed

- A write that names an existing payment order or payment record by key in its body could block the server; it does not. On 26.2.4 and older, do not send such a write: name the payment order in the URL instead.

### D4. Wallets

- **`code` and `validThru` in a `wallets/issue` request are read.** They were ignored: the request answered `200` with a generated code and the card type's validity. The card gets that code and that expiry, or the request answers `400`. A client that sent either member gets another card than before, or a refusal. See [Wallets → Cards the Customers Already Hold](../guide/examples/wallets.md#cards-the-customers-already-hold).

<a id="d4-additive-for-strict-consumers"></a>
### D5. Additive Members, for Strict Consumers

`membershipConsentMandatory`, `sparLookupVisibility` and `memberLookupOnSearchMiss` on a POS profile, and `barcodePattern` on a wallet provider. All four are read with `~with`; none is in a plain `GET`.

---

## Part C: new in 26.2.4

### C1. Supply routes, calendars and time zones

- **A supply route has one `sender`, one `receiver` and a schedule of calendars.** `senders` and `receivers` (lists) are `sender` and `receiver` (one agent each). `frequency`, `leadDays`, `orderTime` and `deliveryTime` are gone: a schedule is `transitTime` with four stage calendars. A write that still sends an old member answers `200` and stores nothing, a filter on one answers `400` `Invalid where key 'leadDays': field not found`, and `<route>/senders` is `404`. Read each route back after the upgrade and complete it: without a `transitTime` it has no cycles.

    | You wrote | Write |
    |-----------|-------|
    | `"senders": [{…}]`, `"receivers": [{…}]` | `"sender": {…}`, `"receiver": {…}` |
    | `frequency`, `leadDays`, `orderTime`, `deliveryTime` | `transitTime` and the stage calendars |

    See [Calendars and Supply Routes → Supply Routes](working-with/calendars-and-supply-routes.md#supply-routes).
- **A purchase order can be refused at its commit** with `400` `Exceeding the allowed maximum order point is not possible: …`, once a hazard class has `orderLimitMode` `Hard` and a replenishment rule sets a ceiling for the product at the buying site. See [Dangerous Goods → The Order Limit of a Hazard Class](working-with/dangerous-goods.md#the-order-limit-of-a-hazard-class).

### C2. Reads

- **`~renderTemplate` renders.** It answers texts where it answered `500` or `[{}]`, for a template written in LiquidJS. A missing template is `404` with the sentence in `details` (it was in `url`), also over an empty collection (it was `[]`). See [Receipts → A Receipt as Text](receipts.md#a-receipt-as-text).
- **`text/csv` of values that are not objects is `406`.** It was `500`. See [Response Formats](overview.md#response-formats-accept-header).
- **Under `org:read`, a relation to a store of the caller's own organization reads as the store.** It read `null`.
- **The change cursor is gone.** `GET /v1/<collection>/changes/<generation>` and a sync webhook's `lastGeneration`, which some later builds of 26.2.3 answered, are not part of the API.

    | You wrote | Write |
    |-----------|-------|
    | `GET /v1/<collection>/changes/<generation>` | `GET /v1/<collection>/after/<timestamp>` |

    See [Pulling Changes Without Losing Any](../guide/pulling-changes.md).

### C3. POS

- **The supervisor's `denyAgeRestriction` on a lane whose profile has `cancelOnAgeDenial` discards the cart and ends the session.** It kept the cart. With moved money it answers `409`. See [POS Carts → An Age-Restricted Sale on a Self-Checkout Lane](working-with/pos-carts.md#an-age-restricted-sale-on-a-self-checkout-lane).
- **`projectReferenceRequired` on a cart is `true` only when the till's default payment method requires a project reference**, and attaching a customer clears a project reference that is not valid for that customer. See [POS Carts → The Cart](working-with/pos-carts.md#the-cart).

### C4. Wallets and payments

- **A payment made with a gift card, a voucher or store credit reads its `means` as `"@type": "wallet payment means"`** with a `title` such as `Gift Card **** 244K`. It read `"@type": "payment means"` and `"title": "--"`. A client that picked wallet payments out by that type or that title does not find them: filter on `means/walletId` or `means/providerId`. See [Receipts → Payments Structure](receipts.md#payments-structure).

### C5. Additive members, for strict consumers

`timeZone` on an agent; `orderInterval` on a supply relation; `requiresProjectReference` on a payment method; `netVolume`, `volumeUnit`, `netMass` and `massUnit` on a product, `fireCategory` on a product and a family. None of these members is in a plain `GET`. `orderLimitMode` on a hazard class. `ageRestriction` on a discount rule. `printStoreCopyOnNoReceipt`, `lightTowerCyclesWhilePaying`, `logoutAfterUnlock`, `scoMemberButtonVisibility`, `scoThankYouVisibility`, `dealsRequireCustomer` and `dealsShowProducts` on a POS profile, and `showsFeaturedRow` on a tile set, all read with `~with`. `featured`, `ignoresExternalAvailability` and `externalRank` on a POS tile. `carrier`, `fromDate` and `untilDate` on a supply route, each in a plain `GET` once set. `providerId` on the `means` of a wallet payment, beside `walletId`. `~renderTemplate` is reachable under `pos:read`. The collections `/v1/time-zones` (`geo:write`), `/v1/calendars` and `/v1/calendar-rules` (`calendars:write`), `/v1/order-proposal-recalculation` (`supply-chains:write`) and `/v1/usb-hid-pos-barcode-scanners` (`pos:read` and `pos:write`). `prefixToRemove` and `prefixes` on a barcode scanner, both in a plain `GET`: `prefixes` always (`[]` when empty), `prefixToRemove` once set. See [Calendars and Supply Routes](working-with/calendars-and-supply-routes.md) and [Dangerous Goods → Dangerous Goods on a Product](working-with/dangerous-goods.md#dangerous-goods-on-a-product).

**What the new members and collections need.** The scope `calendars:write` has no read twin: it reads and writes `/v1/calendars` and `/v1/calendar-rules`, and a key that reads or sets a route's calendars needs it beside `logistics:read` or `logistics:write`. See [Calendars and Supply Routes → Scopes](working-with/calendars-and-supply-routes.md#scopes). `/v1/time-zones`, and `timeZone` on every agent, are under `geo:write`: without it an agent's `timeZone` reads `null`. See [Calendars and Supply Routes → Time Zones](working-with/calendars-and-supply-routes.md#time-zones).

### C6. Fixed

- `directUrl` on a payment terminal that is not an absolute URL answers `400`; it answered `500`. See [POS Examples → Payment Terminals](../guide/examples/pos.md#payment-terminals).

### C7. Later builds of 26.2.3

What follows came in builds of the 26.2.3 line made after [Part A](#part-a-new-in-2623) was written.

**Identifiers**

- **An identifier value that two objects carry is `409` `failed indexing`**, on a read and on a write by it. The read answered one object merged from both. Give one of the two another value, addressing it by its key. See [An Identifier Value That Two Objects Carry Names Neither](overview.md#an-identifier-value-that-two-objects-carry-names-neither).
- **A `PUT` below a parent by an identifier nothing holds creates the element with that identifier.** It was created without it, so a second `PUT` made a second element. A client that worked around this by a `POST` with the identifier in the body can use the `PUT`. See [What a `PUT` Creates](overview.md#what-a-put-creates).

**Reads and filters**

- **A `~where`, `~either` or `~neither` key, or a query parameter, that no type of the collection declares is `400`** `Invalid where key '<key>': field not found`. It answered `200` with nothing, or with everything. Check the member's name and the collection. See [gotcha 39](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists).
- **`/v1/fx-rates/after|before/…` and `/v1/cash-register-reports/after|before/…` are gone.** They never listed anything. `/v1/x-reports/after|before/…` lists where it answered `null`. See [Pagination → Time-Relative Endpoints](pagination.md#time-relative-endpoints).
- **Mapped types have `$root`.** A `$prior` chain past the root answers nothing (it answered `500`), and `{$this/…}` and `{$index}` resolve inside a placeholder (they spliced the text `null`). See [Mapped Types → `$root`](mapped-types.md#root-the-input-of-the-map).

**Order actions**

- **`returnedQuantity` is honoured.** `commitReturn` and `fulfillReturn` return and refund the part named; the member was ignored and the whole line was returned and refunded. A line with a part returned refuses a whole-line return without the member, and other return parameters on a later part. A client that sent `returnedQuantity` and relied on the whole line coming back sends the whole quantity. See [Working with Orders → Returning a Part of a Line](working-with/orders.md#returning-a-part-of-a-line).
- **`tryFulfill` leaves cancelled units alone.**
- **`discountable: false` on a line when it is created is honoured from the start.** Such a line read the flag and was still priced with the discount rules, so totals of new orders can differ. See [Working with Orders → Item Discountability](working-with/orders.md#item-discountability).
- **A purchase order that names an unknown supplier with a `@type` and a `name` creates the supplier.** It answered `400`. The refusal for a supplier given by identifiers alone reads `Invalid supplier match. All suppliers must match exactly one existing agent`, where it said `Invalid seller match…`. A client that relied on the `400` to catch an unknown supplier sends identifiers alone. See [Resource Patterns → Relationships Created Implicitly by a Trade Order](resource-patterns.md#relationships-created-implicitly-by-a-trade-order).

**Credentials and users**

- **A credential is created under its user.** A `POST` or a `PUT` that creates one at a top-level credential collection (`/v1/local-credentials`, `/v1/apikey-credentials`, …) is `400`.

    | You wrote | Write |
    |-----------|-------|
    | `POST /v1/local-credentials` with the user in the body | `PUT /v1/users/<user>/localCredentials/<identifier>` |

    See [Credentials → Addressing a Credential](credentials.md#addressing-a-credential).

**Sync webhooks**

- **A sync webhook does not send an element again when only its `then.set` failed.** The next run applies `then.set` from the stored response. A target that relied on the repeat gets one delivery. See [Sync Webhooks → What went wrong in a run](sync-webhooks.md#what-went-wrong-in-a-run).

---

## Part A: new in 26.2.3

### A1. `/v1/kv` and the `kv` scope are gone

`GET /v1/kv/...` is a `404`, and a token request naming `kv` is refused whole with `400 invalid_scope`. What an integration kept there goes in a **key-value store** — `GET`/`PUT`/`PATCH`/`DELETE /v1/context/kv/<store>/<key>` under the store's own `<store>:write` scope — and its configuration in a **config panel**, read as values at `GET /v1/context/<panel>`. An administrator creates both under `/v1/key-value-stores` and `/v1/config-panels` (scope `config`) and grants the scopes; a hosted plugin's install creates the store named by each `<name>:write` scope its client holds.

| You wrote | Write |
|-----------|-------|
| `PUT /v1/kv/com.example.state/cursor` with the `kv` scope | `PUT /v1/context/kv/com.example.state/cursor` with `com.example.state:write` |
| `GET /v1/context/<store>/<key>` | `GET /v1/context/kv/<store>/<key>` — a name directly under `/v1/context` is a config panel's |
| `GET /v1/context/config/<configId>` (payment EPI) | `GET /v1/context/<configId>` — the answer is the EPI configuration element, `configurationHash` in the default body |
| scope `me kv orders.payments:write` on a payment EPI client | `me orders.payments:write payment-records:write` plus the store's `:write` scope |

See [Working with the Configuration Store](working-with/configuration-store.md).

### A2. Sync webhooks lost `secrets` and `variables`

A write naming either is a `200` that stores nothing, and `~with(secrets,variables)` reads `null`. The values move into a config panel the webhook's client reads in clear. Where you wrote `{api/v1/context/webhook/secrets/com.example.token}` in a URL template or body selector, write `{com.example.carrier/token}` (`<panel>/<member>`); `auth.customHeader`, `auth.authorizationHeader`, `auth.basic` values, the `sign` secret and the `receive` token name a panel member the same way, without braces. A client that reaches the panel only through `admin:read` stops with a configuration error instead of sending `********`. See [Sync Webhooks → Configuration for a webhook](sync-webhooks.md#configuration-for-a-webhook-config-panels).

### A3. A client-credentials token is capped to the client's scopes

The token endpoint narrows the request to the scopes the client holds; the response's `scope` says what was granted, and a token granted `scope ""` is `401` everywhere. A client that minted scopes it did not hold loses them at its next token request: grant it what it needs. `POST /oauth2/v1/introspect` works. See [Credentials → OAuth2 Clients](credentials.md#oauth2-clients).

### A4. Order actions

- `tryCancel`, `cancelRemainder`, `cancelItems` and `fulfillReturn` refund the released units' money themselves, by recording a Credit on each payment, and are refused with `400`, cancelling nothing, when that money was taken in a till, through a payment integration or from a wallet.
- New actions: `cancelRemainder` (the committed, not yet fulfilled part of every line), `cancelItems` (a cancelled-quantity target per item, idempotent and monotone), `reversePayment` (a Credit on one payment for units released without a refund).
- `createPayment` defaults `amount` to what is still owed and refuses more: `400 Amount exceeds the unpaid amount (<n>).`, `400 Nothing to pay: nothing is owed on the listed items.`. `Currency not found.` and `Order item not found.` are `400` (one was a `500`, the other another text).
- `cancelReturn` leaves the line as `ReturnCancelled`; it cannot be returned again.
- `suppliersId.id` and `customersId.id` are written on `POST` and `PATCH` (they used to be accepted and ignored).
- An order created with its own number no longer consumes one from the serial: the owner's order serial issues a number only for an order created without `suppliersId.id` / `customersId.id`.

See [Working with Orders → Order Actions](working-with/orders.md#order-actions).

### A5. Physical stock follows the trade

`tryFulfill`, a delivery's `approve` and the return actions move the units between the item's source and destination places; a buyer without a stock root or an address gets a stock root. So:

- `physicalQuantity` at the seller's place goes down on every sale, a person with no address included (it used to move only when the buyer had a place).
- A stock entry or a stocktake after a goods receipt books nothing: the received units are already on the place (it used to book them a second time). Drop any "re-enter after approval" step.
- A party with several stock roots is refused when an order or a bare delivery is created: `400 <name> has several stock roots; a trade needs exactly one.`
- A restocking return of goods sold through the API works (`500` → `200`).

See [Stock Entries](stock-entries.md#what-physicalquantity-is-measured-against) and [gotcha 57](common-gotchas.md#57-tryfulfill-moves-physicalquantity-from-the-sellers-place-to-the-buyers).

### A6. One open delivery per order row

`POST /v1/deliveries` with `order` or `orderItems`, and `POST /v1/deliveries/{key}/items` with `orderItem`, do not take an order row that already sits on another unapproved delivery: the request fails and nothing is stored, no delivery is made and no row is added. Approve the open delivery first, or pick the free rows with `orderItems`. Two open deliveries on one row used to share the same units. See [gotcha 52](common-gotchas.md#52-a-second-open-delivery-on-an-order-row-is-refused).

### A7. Own GTINs on approval

With `autoGtin` set on a product (or inherited from its family or group), `tryApprove` and `tryFulfill` assign GTINs from the buyer's own GS1 series, and are refused with `400` when the series are short. A product without the flag is unchanged. See [Working with Products → Getting a GTIN from your own series](working-with/products.md#getting-a-gtin-from-your-own-series).

### A8. POS profiles and carts

- A value outside the vocabulary of `showProductFamiliesAs`, `scoStartScreen`, `scoReceiptMode` or `receiptOptions` is `400 Invalid value '…' for '<member>'. Expected '…' or '…'.` (it used to be a stored `200`).
- A value outside the vocabulary of a tile set's `layout` or a tile's `defaultDisplayMode`, both enums, is a `400` that names the enum: `Invalid value '…' for enum 'PosTileSetLayout'. Expected 'Grid' or 'List'.`, `… for enum 'ProductDisplayMode'. Expected 'Grid' or 'List'.`
- Every setting of a POS profile, tile set, product tile and terminal is a declared member, with a `pos:read` twin; tile placement is `layout` with `row`/`column` (see [POS Profiles](../guide/examples/pos.md#pos-profiles)). New `separateOrderCheckout`.
- A cart `visibility` outside its three values is `400` (was `500`); `resumeCart` of a cart parked for another terminal of the store is `409`; adding a line to a self-checkout that waits for the payment method is `409` (was `201`); `resumableCarts` lists parked carts only.

### A9. Identifiers

- A malformed external identifier key — not exactly three dot-separated segments — fails the whole request with `400 failed coercion` on every write, nested references included (it used to be dropped with a `200`, and every retry created another record). See [gotcha 40](common-gotchas.md#40-a-malformed-identifier-key-fails-the-whole-request).
- A bulk `POST` with a known identifier updates in place; a single-object `POST` on a concept collection is the one that answers `409`.

### A10. Projections narrow open objects

`~just` and `fields=` on a config panel's values, a key-value document or an `identifiers` node answer only what they name (they used to answer the whole document). `~just(key)` on `identifiers` leaves the external ids out unless named. See [gotcha 97](common-gotchas.md#97-just-and-fields-on-identifiers-leave-the-external-ids-out-unless-named).

### A11. Receipts

`checkoutId` is in the default body of a till receipt, and left out of the body of a receipt created before the member existed or imported with `POST /v1/receipts` (a path read or a projection answers `null`); `checkoutSiblings` (`~with`) lists the other receipts of the same checkout; `restock` (`~with`) on a return line says whether the units went back into stock. A strict consumer adds the column as optional. See [Receipts → Receipts of One Checkout](receipts.md#receipts-of-one-checkout-checkoutid-and-checkoutsiblings).

### A12. Stock count items

`settled` and `excluded` are in the default body of a stock count item, both `false` on lines approved before the members existed. A settled line reads `counted: true`. See [gotcha 95](common-gotchas.md#95-a-settled-stock-count-line-reads-counted-true).

### A13. Credentials and users

A duplicate API key value is `409 Another API key already holds this value.`; a deactivated user's keys and clients stop working and its live tokens die; a client created without lifetimes mints 3600 s access tokens; `preferredLocale` must be a locale tag (`sv-se`; `sv_SE` is `400`); `config` on a user is stored on create and on a first `PATCH`.

### A14. `then.set` on a sync webhook

A `then.set` write drops members whose value resolves to `undefined`, at any depth, as a JSON body does — a nested identifier the answer leaves out is kept instead of cleared. `null` still clears, and so does a top-level key written without `?` that cannot be resolved. `lastError` keeps the last failure's message after later successes, and a retrying webhook keeps its `error` between attempts.

### A15. Deliveries

`approve` stamps `actualArrivalTime` when the receiver is in the organization under the root, otherwise `actualDepartureTime` when the sender is, unless already registered.

### A16. Additive members, for strict consumers

`functionalCurrency` on agents; `attachments` on agents and `files` on product nodes (the new `file` type); `data`, `contentUrl`, `mediaType`, `width`, `height` on images; `attributes` on products and `variantValues` on families and groups; `autoGtin`; `supplierIsManufacturer` on trade relationships; `lastError`, `backoff` and `idleRuns` on sync webhooks, and `when` as an object; `separateOrderCheckout` and the other POS profile members; `posPrefix` in a POS terminal's default body; `serialPrinter` on devices; `skipPreflightCheck` on serial printers; `sellerStock`/`buyerStock` on order items; `labels` on discount rules; `description` on elements; `keys` on every collection (`/v1/products/keys`); the scope `enrollment:read` and the device read twins under `pos:read`; the collections `/v1/device-roles`, `/v1/device-permissions`, `/v1/device-role-assignments` (scope `admin`), `/v1/serial-payment-terminals`, `/v1/verifone-psdk-printers` and the scanner subtypes `/v1/hid-`, `/v1/camera-`, `/v1/zebra-` and `/v1/dummy-barcode-scanners`; four `webhookIdleBackoff*` fields on `/v1/config/api` (`webhookIdleBackoffEnabled`, `webhookIdleBackoffAfter`, `webhookIdleBackoffFactor`, `webhookIdleBackoffMaxMs`); `schema` and `configurationType` on an EPI configuration, both in a plain `GET`; `context` on an audit log rule. A consumer that rejects unknown members updates its schema.

### A17. The pre-26.2.2 shapes are accepted, translated and marked deprecated

26.2.3 and later accept two shapes 26.2.2 refused, translated into the current model and marked `deprecated: true` in the OpenAPI document: the old surcharge rule members (`items`, `effects`, `currency.include`) and `/v1/vat-codes`. Write the new shape; the old one is for clients you cannot change yet, and what it cannot express is `400`. Part B says what to write instead.

### A18. Sync webhook scheduling

- `when` takes an object of time-of-day windows beside the URL form; a `GET` echoes it. See [Sync Webhooks → Time-of-day windows](sync-webhooks.md#time-of-day-windows).
- Idle backoff: `backoff` on the webhook, `idleRuns` read-only, and `webhookIdleBackoffEnabled` (default `false`), `webhookIdleBackoffAfter`, `webhookIdleBackoffFactor`, `webhookIdleBackoffMaxMs` on `/v1/config/api`. Off unless switched on, so nothing changes for an existing webhook. See [Sync Webhooks → Idle backoff](sync-webhooks.md#idle-backoff).
- A run that cannot reach its external target is re-run on `webhookUnreachableRetryMs` without consuming an attempt. The default changed from 5 minutes to 1 (`300000` → `60000`). See [Sync Webhooks → Task-scheduler retry](sync-webhooks.md#task-scheduler-retry-whole-run).

### A19. Devices and peripherals

- `POST /v1/barcode-scanners` without a concrete `@type`, or with the abstract `barcode scanner` itself, is `400 A barcode scanner needs a concrete @type: '…', '…'.` (it used to create a row of the abstract type that nothing could drive). See [POS Examples → Scanners](../guide/examples/pos.md#scanners-and-the-read-only-device-collections).
- `baudRate`, `dataBits` and `stopBits` of a serial printer or a serial barcode scanner created without them read `null` until set (they read `0`), on the `pos:read` twins too. A client that read `0` as "unset" sees `null`. A serial barcode scanner reads 9600, 8 and 1 instead from 26.2.6 on: see [F10](#f10-pos).
- `posPrefix` on a POS terminal is set once, on create, and a `PATCH` with another value is `409`. See [POS Examples → The register id](../guide/examples/pos.md#the-register-id-posprefix).
- Device roles, device permissions and device role assignments are collections under `admin`, so a till's hardware and roles can be collected through the API and restored through it. See [POS Examples → Device Roles](../guide/examples/pos.md#device-roles).

### A20. Fixed

- `tryFulfill` on a ship-to-customer order answered `400` with `Thing can't already be in excess at the to account.` in `errorMessage` when the customer had been attached to a till cart after the order's creation and had later returned the product over the till; the order fulfills.
- A request that created something and then referenced it could answer `400` for its own creation when the database restarted the transaction after a commit conflict: `POST /v1/trade-orders` with `actions.createPayment` naming a line of the same body answered a `400` naming the line. The retried attempt now starts clean and answers `201`. See [Working with Orders → Action-Specific Errors](working-with/orders.md#action-specific-errors).
- A purchase is `IntraEuSupply` at 0 % when the buyer's organizational ancestors hold the registration in another EU country than the supplier: a store without a VAT number of its own inherits its company's, as the seller side already did. See [Working with VAT](working-with/vat.md#vat-registrations-and-vatid).
- A new EPI configuration's id never ends in `-`, so `GET /v1/context/<id>~just(configuration)` works on it; an id issued before may, see [gotcha 102](common-gotchas.md#102-an-epi-configuration-id-ending-in---takes-no-path-operator).

### A21. Loyalty EPI

Two capability flags in a provider's `supports`, `search` and `onIdentify`, and the two calls they announce, `POST {baseUrl}/member-search` and `POST {baseUrl}/on-identify`. An integration that declares neither is called as before. See [Loyalty EPI Reference](../guide/examples/loyalty-epi.md).

---

## Part B: changes in 26.2.2

### B1. VAT: codes become classes, areas and rules

VAT codes are not part of the model any more (26.2.3 and later still answer `/v1/vat-codes` as a deprecated view of the VAT rate defaults, see [A17](#a17-the-pre-2622-shapes-are-accepted-translated-and-marked-deprecated)). VAT is now modeled as **VAT classes** (a country-neutral classification of products), **VAT areas** (a territory with one set of rules) and **VAT rules** (how one class is treated in one area over a period), with **VAT rate defaults** and **VAT registrations** alongside. Five collections, all under `products:read` / `products:write`:

| Collection | Holds |
|------------|-------|
| `/v1/vat-classes` | Food, Books, Standard rate, … |
| `/v1/vat-areas` | Sweden, Norway, Åland, … |
| `/v1/vat-rules` | Class × area × period → treatment and rate |
| `/v1/vat-rate-defaults` | Which class a bare percentage stands for in an area |
| `/v1/vat-registrations` | An agent's VAT numbers per country |

**Products, families and groups carry `vatClass`.** Where you wrote

```json
"defaultVatCode": {"identifiers": {"percentage": "25"}}
```

write

```json
"vatClass": {"identifiers": {"com.heads.cid": "vat-class-standard"}}
```

The reference pack's classes, by the percentage you used to write in Sweden:

| You wrote | Write | Unless the product is |
|-----------|-------|-----------------------|
| `25` | `vat-class-standard` | |
| `12` | `vat-class-food` (food and non-alcoholic drinks) | something else at 12 %: `vat-class-reduced-12`, or `vat-class-accommodation` |
| `6` | `vat-class-books` | `vat-class-newspapers`, `vat-class-passenger-transport`, `vat-class-culture-events`, or `vat-class-reduced-6` |
| `0` | `vat-class-zero-rated` | exempt: `vat-class-exempt` |

The full list is in [Working with VAT → VAT Classes](working-with/vat.md#vat-classes). `vatClass` reads the class in effect, inherited or own, and is not in the default read: `~with(vatClass)`. `vatRates` (read-only, `~with(vatRates)`) shows the treatment and rate per area.

**A tenant with no VAT area installs one before any sale**, one request, idempotent:

```http
POST /v1/vat-areas
[{"identifiers": {"com.heads.cid": "vat-area-se"}}]
```

**Products without a class cannot be sold.** See [B5](#b5-what-a-line-is-taxed-by).

### B2. Surcharge rules reshaped

A surcharge rule now carries its products, currency and value itself. The former `items`, `itemOrder`, `where`, `effects` and `currency.include` / `currency.exclude` members, and the collections `/v1/surcharge-rule-effects`, `/v1/fixed-surcharge-rule-effects`, `/v1/percentage-surcharge-rule-effects`, `/v1/trade-rule-effects` and `/v1/price-rules`, are no longer part of the model. 26.2.3 and later still accept the old members on a write, translated and marked deprecated ([A17](#a17-the-pre-2622-shapes-are-accepted-translated-and-marked-deprecated)); write the new shape.

| You wrote | Write |
|-----------|-------|
| `items.<name>.include: [...]` | `products: [...]` (product nodes and categories; replaces on set) |
| `items.<name>.worthAtLeast` / `worthAtMost` | `worthAtLeast` / `worthAtMost` on the rule |
| `currency.include[0]` | `currency` (one reference) |
| an effect of type `fixed surcharge rule effect` with `amount` | `"kind": "Fixed"` and `amount` on the rule; `includesTax` says whether `amount` is gross (`true`) or net (`false`, the default) |
| an effect of type `percentage surcharge rule effect` with `percentage` | `"kind": "Percentage"` and `percentage` on the rule |

A 1 kr deposit on a 12 % beverage, before and after:

```json
{"effects": [{"@type": "fixed surcharge rule effect", "items": ["thing"], "amount": "0.892857"}]}

{"kind": "Fixed", "amount": "1", "includesTax": true, "currency": {"identifiers": {"currencyCode": "SEK"}}}
```

The receipt side (`surchargeAmount`, `surcharges[]`) did not change. See [Surcharge Rules](../guide/examples/surcharge-rules.md).

### B3. Discount rules: unchanged on the wire

Discount rule payloads, their `@type` values and the five effect collections are the same as before. Nothing to do.

### B4. Prices and fixed surcharges may include VAT

`price.includesTax` (boolean, default `false`, in every price read): `true` makes `amount` the gross unit price, and the net is derived at sale time from the product's rate in the VAT area of the sale. Existing prices read `includesTax: false`; the upgrade flips none. The same member exists on a fixed surcharge rule. If your integration converted shelf prices to net before sending them, you can stop: send the shelf price with `includesTax: true`. See [Working with Prices → Prices That Include VAT](working-with/prices.md#prices-that-include-vat).

### B5. What a line is taxed by

One rule per line: the nearest class up the product chain, in the VAT area of the place the sale is supplied from, at the receipt or delivery timestamp.

- A product with its own class under a differently classed group is charged **its own** rate.
- A line no rule covers reads `vatPercentage: "0"` and cannot be posted. `POST /v1/receipts` answers `400 No VAT rate applies to <product>; the line cannot be posted until a VAT rule covers it.`; `tryApprove` and `tryFulfill` answer `400` with the same text after `Could not approve order.` / `Could not fulfill order.`. On receipts this used to be a `500`.

### B6. Receipts and Z reports

- `vatGroups` are keyed by **area, treatment, percentage and exemption reason** and carry `vatArea`, `treatment` and (when present) `exemptionReason`. Two groups can share a percentage, for example a `ZeroRated` domestic line and an `Export` line. A consumer that keys by percentage alone must sum the groups.
- Receipt items carry four new read-only, non-essential stamps: `vatArea`, `vatTreatment`, `vatExemptionReason`, `supplyKind` (`~with(...)`).
- On a Z report, `vatSummation` is unchanged; `vatSummationEntries[]` gain `vatArea`, `treatment` and `exemptionReason` and can hold several entries with the same rate.

See [Working with VAT → VAT in Receipts and Z Reports](working-with/vat.md#vat-in-receipts-and-z-reports).

### B7. `agent.vatId` and VAT registrations

`vatId` on a person, company or store reads and writes the agent's **home** VAT registration (the one with no country): writing it creates the registration, changes its number, or removes it on `""` / `null`. Registrations in other countries are made in `/v1/vat-registrations`, one per holder and country. See [Working with VAT → VAT Registrations and `vatId`](working-with/vat.md#vat-registrations-and-vatid).

### B8. Jurisdiction follows the VAT area

- `POS profile.legalJurisdiction` has no effect: it reads `null`, and a write is accepted and discarded. A terminal's fiscal regime is the taxing country of its store's VAT area.
- `country.vatArea` (non-essential, `~with(vatArea)`, written under `geo:write`) binds a country to an area.
- New `409 POS terminal '<name>' has issued receipts under its jurisdiction.` on `PATCH /v1/countries/{code}` with `vatArea`, `PATCH /v1/vat-areas/{key}` with `taxingCountry` and `PATCH /v1/pos-terminals/{key}` with `associatedNode`, when a terminal that has issued receipts would end up under another taxing country.

### B9. `/v1/stores` lists the whole subtree

`GET /v1/stores` with a key on a company lists the stores of the company's whole organizational subtree, not only its direct children.

### B10. A Receipt Row's `receipt` Names the Receipt That Owns the Row

These two changes are older than 26.2.2: they came in 26.2.0, and in the 26.1 line in 26.1.10. A client written against 26.1.9 or older meets them.

- **`receipt` on a row reached through `related` names the receipt that owns that row**, at any depth of `related`. It named the receipt the request started from. A related row that was recorded outside any receipt reads `null`. An export that took the starting receipt from this member gets another receipt, or `null`: check what it reads. See [Receipts → Owner semantics across `related`](receipts.md#owner-semantics-across-related).
- **A receipt row read under `retail:read` alone carries `receipt`.** The member was not in that read. A strict consumer adds it as optional. See [Receipts → Where the backlink works](receipts.md#where-the-backlink-works).

---

## Where to go next

- [Working with the Configuration Store](working-with/configuration-store.md) — `/v1/context`, config panels, key-value stores, scopes
- [Working with Orders → Order Actions](working-with/orders.md#order-actions) — the cancel actions, the refund gate, `reversePayment`

- [Working with VAT](working-with/vat.md) — the model, the five collections, the pack, the case study
- [Working with Prices](working-with/prices.md) — `includesTax`
- [Surcharge Rules](../guide/examples/surcharge-rules.md) — the current shape with every example
- [Common Gotchas → 87](common-gotchas.md#87-a-product-with-no-vat-class-cannot-be-sold) — a product with no VAT class cannot be sold
