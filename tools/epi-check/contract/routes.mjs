// The route tables that every kind of EPI integration shares. One home for each fact: a kind's route
// table (contract/<kind>.routes.mjs) takes these and adds its own, and openapi.mjs writes the documents.
//
// A route of an integration: { method, path, tag, contextful, summary, request?, requestText?, response, failure?, when }.
// `failure` is on a route whose answer outside 2xx CommerceOS reads no error body of: it says what CommerceOS does instead.
// `request` and `response` name a schema of contract/*.schema.json, or a literal shape. `when` says what
// makes CommerceOS call the route; it becomes the operation description.

/** CommerceOS sets no content-type on a call to an integration, so a body arrives labelled as text. */
export const TEXT_BODY = "The request carries Content-Type text/plain;charset=UTF-8, not application/json: parse the body as JSON whatever the header says.";

/**
 * The four lifecycle routes that an integration of every kind serves.
 * `kind.record` names the record ("payment integration"), `kind.root` its root in the API ("payment-integrations").
 */
export const lifecycleRoutes = kind => [
    { method: "post", path: "/install", tag: "Lifecycle", contextful: false, summary: "Install: receive the OAuth2 client for the calls back to CommerceOS", request: "InstallPayload", requestText: true, response: "none",
      failure: "A failed call. CommerceOS reads the status alone and no error body: the install action answers 409 with the message Could not install integration '<name>'. '<baseUrl>' answered <status>., and the integration stays as it was.",
      when: `An administrator runs the install action on the ${kind.record} record. Store the body: it is the only credential your integration gets. The request carries Content-Type text/plain;charset=UTF-8, not application/json, so parse the body as JSON whatever the header says. On any 2xx the integration becomes Active.` },
    { method: "post", path: "/uninstall", tag: "Lifecycle", contextful: false, summary: "Uninstall: the integration becomes Inactive", response: "none",
      failure: "A failed call. CommerceOS reads nothing of it: the integration becomes Inactive all the same.",
      when: "The administrator runs the uninstall action. Forget the stored client. A failure is logged and ignored." },
    { method: "get", path: "/config-schema", tag: "Lifecycle", contextful: false, summary: "The form that an administrator fills in per organization node", response: "ConfigSchema",
      failure: "A failed call. CommerceOS reads nothing of it, and neither the install nor the configure fails: CommerceOS then holds no declaration of yours, and a configuration reads with a schema made from its stored values.",
      when: "CommerceOS reads it at every install, after /install answers 2xx, and again before every configure, and stores the declaration. The back office renders one field per member when an administrator opens the configuration form of your integration on an organization node, and stores the values; your integration reads them back through GET /v1/context/{configId} on the CommerceOS side, where schema and configurationType are what you declared. Declare the configuration type with members: {} when you need no configuration." },
    { method: "post", path: "/test", tag: "Lifecycle", contextful: true, summary: "Test the configuration of the context", response: "boolean",
      when: `The administrator runs the test method on the integration: one call per configured node. Read the configuration behind the context id, check it against your provider, and answer the JSON literal true. The back office accepts only true: any other JSON body of a 2xx answer, and an empty one, fails there with 'The integration did not accept the configuration.' The test method of the API (POST /v1/${kind.root}/{id}/test) reports success for any truthy JSON body (\"ok\", {}, 1, []) and fail for false, null, 0, \"\", an empty body, a body that is not JSON, a non-2xx or a failed call. When you can name the reason, answer a non-2xx with an error body: the page of the configuration in the back office shows 'Test failed: <code>: <message>'. The API test method answers only success or fail per node name, with no reason.` },
];

/**
 * What an integration of every kind may call on CommerceOS, with the OAuth2 scope each call needs.
 * `kind.state` is an example of what an integration keeps, `kind.store` an example store name,
 * `kind.deleteWhen` says when a key is deleted.
 */
export const cosSharedRoutes = kind => [
    { method: "post", path: "/oauth2/v1/token", tag: "Token", summary: "A client-credentials token", scope: null,
      servers: [{ url: "{oauth2Origin}", variables: { oauth2Origin: { default: "https://example.app.heads.com", description: "The origin of tokenUrl from the install payload: tokenUrl is this origin plus the path below. Call tokenUrl as the install payload gives it" } } }],
      form: "TokenRequest", response: "TokenResponse", error: "TokenErrorBody",
      when: "Before the first call and after expires_in seconds. Send the form with grant_type client_credentials and the client from the install payload." },
    { method: "get", path: "/v1/context/{configId}", tag: "Configuration", summary: "The configuration behind a context id", scope: "me", response: "ContextConfig",
      when: "On a contextful call whose X-EPI-Context-Config-Hash you have not seen: read the values an administrator saved against your config schema, in clear, and cache them by configurationHash, which is the header's value. The answer is the EPI configuration element: identifiers with contextConfigId, configuration, configurationHash, configurationType and the schema as CommerceOS holds it. An id that is not a configuration of your integration answers 404." },
    { method: "get", path: "/v1/context/kv/{store}/{key}", tag: "Key-value store", summary: "Read a value of your store", scope: "{store}:write", response: "any",
      when: `Your own state, for example ${kind.state}, so that a restart of your integration loses nothing. store is the name of your key-value store, three dot-separated parts such as ${kind.store}. The administrator who creates your client puts {store}:write on it, and the install creates the store of that name ({store}:read reads only). A key never written answers 200 with null, not 404; a store your client has no scope for answers 404. A sub-path of a stored document is addressable on its own: /v1/context/kv/{store}/{key}/state. GET /v1/context/kv/{store} answers {} whatever the store holds: no route lists the keys, so keep your own index. Write the key in the path URL-encoded.` },
    { method: "put", path: "/v1/context/kv/{store}/{key}", tag: "Key-value store", summary: "Write a value of your store", scope: "{store}:write", request: "any", response: "any",
      when: "Any JSON value. The answer echoes it. A write replaces what is at the path, nothing merges: PATCH does the same as PUT. A body of null deletes the key." },
    { method: "patch", path: "/v1/context/kv/{store}/{key}", tag: "Key-value store", summary: "The same as PUT: a write replaces", scope: "{store}:write", request: "any", response: "any",
      when: "Identical to PUT. Nothing merges: to change one field, write that field's own sub-path." },
    { method: "delete", path: "/v1/context/kv/{store}/{key}", tag: "Key-value store", summary: "Delete a value of your store", scope: "{store}:write", response: "deleted",
      when: `${kind.deleteWhen} The answer is 200 with deletedCount, also for a key that was not there.` },
];
