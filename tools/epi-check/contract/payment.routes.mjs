// The route tables of the payment kind: the ten routes that a payment integration serves, and the seven
// that it calls on CommerceOS. The four lifecycle routes and six of the calls back come from routes.mjs.
import { TEXT_BODY, lifecycleRoutes, cosSharedRoutes } from "./routes.mjs";

const STEPS ="Create, Cancellable, Wait, ShowImage, VisitPage, RenderView (intermediate); Complete, Decline, Cancel, Fail (final)";

/** The six routes that are the payment kind's own. A wallet integration serves them too. */
export const PAYMENT_ROUTES = [
    { method: "get", path: "/methods", tag: "Lifecycle", contextful: true, summary: "The payment methods that this configuration offers", response: "MethodDto[]",
      when: "The administrator runs configure on a configuration. CommerceOS creates one payment method record per item. A method reaches the POS pay screen once it is added to the POS profile." },
    { method: "get", path: "/terminals", tag: "Lifecycle", contextful: true, summary: "The terminals that this configuration knows", response: "TerminalDto[]",
      when: "An administrator lists the terminals of a configuration. Answer [] when no method of yours requires a terminal." },
    { method: "get", path: "/terminals/{terminalId}", tag: "Lifecycle", contextful: true, summary: "One terminal", response: "TerminalDto",
      when: "CommerceOS creates its own payment terminal record for one of your terminals and reads it first." },
    { method: "put", path: "/payments/{paymentKey}", tag: "Payment", contextful: true, summary: "Start a payment: a stream of steps", request: "PaymentInitDto", requestText: true, response: "stream",
      when: `The cashier chooses your method on the POS. ${TEXT_BODY} CommerceOS allocates a key, paymentKey, and calls this route; the payment order itself exists after your first Create or Complete step. The response is a Server-Sent-Events stream: per step one line \`event: <type>\`, one line \`data: <JSON>\`, a blank line. Step types: ${STEPS}. A stream holds zero or more intermediate steps and exactly one final step. The \`data:\` JSON, with the type added, matches the schema Step<Type>, or PaymentStep for any of them. A step with no fields, such as Cancel, can omit the \`data:\` line. CommerceOS sets no timeout of its own, except that a self-checkout till cancels a payment that sent Cancellable and then ShowImage after 60 seconds, and makes no retry: a dropped stream is a transport error to the cashier, and the next attempt reuses the same paymentKey when no order exists yet, so answer a repeated PUT for a completed key with the same result.` },
    { method: "post", path: "/payments/{paymentKey}/transactions", tag: "Payment", contextful: true, summary: "Capture, release or refund", request: "TransactionInitDto", requestText: true, response: "TransactionDto",
      when: TEXT_BODY + " CommerceOS calls this route only for a refund from a till: actions [Credit] with reversalArgs, one call per refunded payment. A refund's request carries a token other than the sale's: answer each transaction with the token of its request. The contract also allows a capture (Debit) or a release (Annul) of a reservation; no CommerceOS flow sends those. CommerceOS adds one payment record from the answer. It calls once and does not retry. Treat every call as a new transaction: CommerceOS never retries this call, and two equal partial refunds of one line arrive with the same token and body, so answering the second with the first would refund the customer once instead of twice. Refuse a call for more than the payment has left: answer a non-2xx with an error body. Every non-2xx status is handled the same way. One error is shown to the cashier as '<code>: <message>' ('<message>' alone when it has no code), several as 'Multiple errors occurred: a; b', in a dialog that the cashier closes with OK, and the refund is not recorded. A body without errors shows 'Payment failed: Error: Request failed: <status>.' instead. A key whose stream did not end in Complete has no payment: answer 404 with an error body." },
    { method: "post", path: "/payments/{cancellationToken}/cancel", tag: "Payment", contextful: true, summary: "Cancel a payment that sent a Cancellable step", request: "CancelDto", requestText: true, response: "none",
      when: TEXT_BODY + " The cashier presses Cancel on the waiting dialog, after your stream sent Cancellable and then Wait. CommerceOS calls once per press, in parallel with the open stream. Answer 2xx, then end the stream with a Cancel step: the final step closes the payment, not this call. Answer 2xx for every known token, also when your provider can no longer cancel: then end the stream with the real outcome. A non-2xx answer to the cancel call shows the cashier 'Cancel failed: <code>: <message>' from your error body, with an OK button. The payment is not cancelled: the waiting dialog and its cancel button stay, the stream keeps running, and the cashier can press cancel again." },
];

/** The ten routes of the tutorial, section 3. */
export const EPI_ROUTES = [...lifecycleRoutes({ record: "payment integration", root: "payment-integrations" }), ...PAYMENT_ROUTES];

/** What the integration calls on CommerceOS. */
export const COS_ROUTES = [
    ...cosSharedRoutes({ state: "a provider session behind a paymentKey", store: "com.example.piggy", deleteWhen: "After the payment is settled and you no longer need the state." }),
    { method: "patch", path: "/v1/payment-orders/{paymentKey}", tag: "Payment orders", summary: "Add payment records: complete a payment asynchronously", scope: ["orders.payments:write", "payment-records:write"], request: "PaymentOrderPatch", response: "PaymentOrder",
      when: "Your provider confirms a payment after the stream dropped, for example through a callback. The order exists once your stream sent Create or Complete; for a key that no payment order has, the answer is 404 'not found'. The record is written under payment-records:write: with orders.payments:write alone the answer is 200 and nothing is stored. A record's means must name a payment means CommerceOS holds, readable under payment-means:read; otherwise the answer is 400 'Could not establish an identity of type payment means from {...}'. A repeat of the identical record on the same order is a no-op, so a repeated callback with the same body is safe; a record that reuses a transactionId with any field changed is refused. When the cashier pays again, CommerceOS finds the order Debited for the amount and attaches it without a new call to your integration." },
];

/** The two documents of the payment kind. openapi.mjs writes them. */
export const documents = [
    {
        id: "payment-epi", side: "epi", notes: ["stream", "paymentClient"], file: "guide/examples/payment-epi/epi-openapi.yaml", schemas: ["dto.schema.json"],
        page: "guide/examples/payment-epi/reference.md",
        title: "Payment EPI: the routes that your integration serves",
        description: "The ten routes that CommerceOS calls on a payment integration, as the payment EPI (External Partner Interface) specifies them, under the baseUrl of the payment integration record. Bare routes carry no context headers, because they run before any configuration exists. Contextful routes carry the three X-EPI-Context headers, and nothing else identifies the caller: protect the endpoint at the network level. Each operation says when CommerceOS calls it; each schema field says what it means. The calls in the other direction are in commerceos-openapi.yaml. Behavior that a schema cannot state, such as what the cashier sees and the ledger effect of each action, is in reference.md.",
        tags: [{ name: "Lifecycle", description: "Outside a payment: install, configuration, methods, terminals." }, { name: "Payment", description: "One payment: the stream, later transactions, cancel." }],
        server: { default: "https://piggy.example.com/piggy", description: "The baseUrl of the payment integration record in CommerceOS" },
        routes: EPI_ROUTES, extra: ["ErrorBody", "PaymentStep"],
    },
    {
        id: "payment-cos", side: "cos", notes: ["stream", "paymentClient"], file: "guide/examples/payment-epi/commerceos-openapi.yaml", schemas: ["dto.schema.json"],
        page: "guide/examples/payment-epi/reference.md",
        title: "CommerceOS for payment integrations: the routes that your integration calls",
        description: "The four things a payment integration does on CommerceOS, with the OAuth2 client it received in the install payload: get a token, read the configuration behind a context id, keep its own state in its key-value store, and complete a payment asynchronously. Every call carries Authorization: Bearer <token>, content-type application/json and accept application/json. The scopes of the client bound what it can do; a client created in the back office for an integration has me geo:read orders.sales:write orders.payments:write payment-records:write payment-means:read, and the administrator adds {store}:write for the integration's key-value store. These routes need me, orders.payments:write, payment-records:write and that store scope. Other resources, such as payment integrations and payment terminals, are not available to the client. The full CommerceOS API is documented at {cosBaseUrl}/api-docs.",
        tags: [{ name: "Token" }, { name: "Configuration" }, { name: "Key-value store", description: "Your integration's own state, under /v1/context/kv/{store}/{key}. The install creates the store; the scope {store}:write is written with the store's name, for example com.example.piggy:write." }, { name: "Payment orders" }],
        scopes: {
            me: "Read the configuration behind a context id (and the integration's own user).",
            "{store}:write": "Read, write and delete the keys of the key-value store named {store}, for example com.example.piggy:write. Granted by the administrator who creates your client; {store}:read reads only.",
            "orders.payments:write": "Add payment records to a payment order.",
            "geo:read": "In the default client. Not needed by these routes.",
            "orders.sales:write": "In the default client. Not needed by these routes.",
            "payment-records:write": "Writes the payment record of PATCH /v1/payment-orders/{paymentKey}: with orders.payments:write alone that call answers 200 and stores nothing.",
            "payment-means:read": "In the default client. Lets a payment record name its means: without it a record with means is 400.",
        },
        routes: COS_ROUTES, extra: ["CosErrorBody"],
    },
];
