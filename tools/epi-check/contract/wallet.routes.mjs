// The route table of the wallet kind: the seventeen routes that a wallet integration serves. The four
// lifecycle routes come from routes.mjs and the six payment routes from payment.routes.mjs, taken and not
// copied: a wallet integration is a payment integration with seven routes more. The calls back to
// CommerceOS are the shared ones, so the kind has no document of its own for them:
// guide/examples/epi/commerceos-openapi.yaml holds them.
import { TEXT_BODY, lifecycleRoutes } from "./routes.mjs";
import { PAYMENT_ROUTES } from "./payment.routes.mjs";

const CODE = { code: "The card's code, percent-encoded: the code of POST /wallets, or what the cashier scanned or typed." };
const FAILURE = "For a failure answer a non-2xx with an error body.";
const EMPTY = { type: "object", description: "An empty object." };

/** GET /methods of a wallet integration answers the wallet's own item; the other five payment routes are the payment kind's. */
const METHODS = {
    summary: "The kinds of card that this configuration offers", response: "WalletMethod[]",
    when: "The administrator runs configure on a configuration. For each item CommerceOS keeps one wallet provider and one payment method, both with the item's methodId, and writes every member again at every configure, with the default where a member is absent: a flag that an administrator changed on the provider is yours again. An item needs methodId and name alone. A method that a later answer leaves out stays. A method reaches the POS pay screen once it is added to the POS profile.",
};

/** The seven routes that are the wallet kind's own. */
export const WALLET_ROUTES = [
    { method: "post", path: "/wallets", tag: "Wallet", contextful: true, summary: "Issue a new card", request: "WalletIssueRequest", requestText: true, response: "WalletIssueResult",
      when: `A card without a code is made: the action issue of /v1/wallets in the API, and at the till the payment of a sale that holds a wallet product for which no card was scanned. ${TEXT_BODY} CommerceOS makes a wallet from the answer: id is its walletId, code its code, transactionId its issueTransactionId, validThru the end of its validity. ${FAILURE} No wallet is made. Current behavior: the API's action then answers 500 with '<code>: <message>' of your error in details. It may change.` },
    { method: "post", path: "/wallets/{code}", tag: "Wallet", contextful: true, pathDescriptions: CODE, summary: "The state and the balance of a card", request: EMPTY, requestText: true, response: "WalletInfo",
      when: `A card is scanned at the till's cart; a code is entered in the till's balance check, top-up or buy-back; a card with a code is sold, before and after its activation; an order is paid by a wallet through the API; the action checkBalance of a wallet in the API. ${TEXT_BODY} The body is {}. It is a POST and not a GET. CommerceOS stores nothing of the answer, except at the sale of a card: the wallet it then makes takes id and validityPeriod.thru of the answer. ${FAILURE} The till shows the cashier '<code>: <message>' of your error in a dialog. Answer a card you do not know that way: an unknown code is a failure. Current behavior: the API's action answers a failure with 500, and the same text in details. It may change.` },
    { method: "post", path: "/wallets/{code}/activate", tag: "Wallet", contextful: true, pathDescriptions: CODE, summary: "Activate a card that exists", request: "WalletAmountRequest", requestText: true, response: "WalletTransactionResult",
      when: `The sale of a card with a code is paid at the till: a card whose state you answered as unactivated when it was scanned. ${TEXT_BODY} CommerceOS reads the card with POST /wallets/{code} before this call and once more after it, and makes its wallet from that last answer: id is the walletId, validityPeriod.thru the end of its validity, and transactionId of this call the issueTransactionId. ${FAILURE} The cashier then sees '<code>: <message>' of your error, no wallet is made, and the sale is not finished; the next try makes the call again.` },
    { method: "post", path: "/wallets/{code}/add-funds", tag: "Wallet", contextful: true, pathDescriptions: CODE, summary: "Top up a card", request: "WalletAmountRequest", requestText: true, response: "WalletTransactionResult",
      when: `The action addFunds of a wallet in the API, and at the till the payment of a sale that holds a top-up. ${TEXT_BODY} CommerceOS adds the amount to the balance of its wallet and books a wallet transaction with your transactionId. ${FAILURE} The wallet stays as it was. The till shows the cashier '<code>: <message>' of your error and does not finish the sale. Current behavior: the API's action answers a failure with 500, and the same text in details. It may change.` },
    { method: "post", path: "/wallets/{code}/cancel", tag: "Wallet", contextful: true, pathDescriptions: CODE, summary: "Cancel a card", request: "WalletReasonRequest", requestText: true, response: "WalletTransactionResult",
      when: `The action cancel of a wallet in the API. ${TEXT_BODY} tags.reason is cancellation. ${FAILURE} The wallet stays as it was. Current behavior: after your 200 the wallet in CommerceOS reads as before and the action can run again, so the same card can arrive twice; because of that, answer a card that is cancelled already as your provider does. The API's action answers a failure with 500, and '<code>: <message>' of your error in details. It may change.` },
    { method: "post", path: "/wallets/{code}/repurchase", tag: "Wallet", contextful: true, pathDescriptions: CODE, summary: "Buy a card back", request: "WalletReasonRequest", requestText: true, response: "WalletTransactionResult",
      when: `The action repurchase of a wallet in the API, and at the till the end of a sale that holds a buy-back. ${TEXT_BODY} tags.reason is the reason of the API's action, repurchase where it gave none, and pos-repurchase from the till. After the API's action CommerceOS sets the balance of its wallet to zero and books a wallet transaction with your transactionId. ${FAILURE} The wallet stays as it was, and the till shows the cashier '<code>: <message>' of your error. Current behavior: the API's action answers a failure with 500, and the same text in details; a buy-back at the till does not finish after your 200, and each new try makes the call again, so answer a second repurchase of one card without paying twice. It may change.` },
    { method: "post", path: "/wallets/{code}/redeem", tag: "Wallet", contextful: true, pathDescriptions: { code: "The walletId of the Wallet means that your payment answered: your id of the card, not the code that was scanned." }, summary: "Redeem at the end of the sale", request: EMPTY, requestText: true, response: "none",
      when: `Announced with wallet.supportsDeferredRedemption. A sale that a card of the method paid is finished at the till: the call comes after the payment's stream ended in Complete and before the receipt is written, once for each such payment. ${TEXT_BODY} The body is {}. ${FAILURE} The cashier then sees 'Could not redeem bonus check <id>.', the payment is taken out of the sale and the cashier pays that amount another way. Current behavior: CommerceOS sends no refund for the payment it took out, so release what your payment took yourself when you refuse. It may change.` },
];

/** Every route that a wallet integration serves. */
export const EPI_ROUTES = [
    ...lifecycleRoutes({ record: "wallet integration", root: "wallet-integrations" }),
    ...PAYMENT_ROUTES.map(route => route.path === "/methods" ? { ...route, ...METHODS } : route),
    ...WALLET_ROUTES,
];

/** The document of the wallet kind. openapi.mjs writes it. */
export const documents = [
    {
        id: "wallet-epi", side: "epi", notes: ["stream"], file: "guide/examples/wallet-epi/epi-openapi.yaml", schemas: ["dto.schema.json", "wallet.schema.json"],
        page: "guide/examples/wallet-epi.md",
        title: "Wallet EPI: the routes that your integration serves",
        description: "The seventeen routes that CommerceOS calls on a wallet integration, as the wallet EPI (External Partner Interface) specifies them, under the baseUrl of the wallet integration record. A wallet integration is a payment integration that holds the balance of gift cards, vouchers or bonus checks: it serves the ten routes of the payment contract, where GET /methods answers the wallet's own item, and seven routes for the cards. The routes install, uninstall and config-schema carry no context headers. Every other route carries the three X-EPI-Context headers, and nothing else identifies the caller: protect the endpoint at the network level. Each operation says when CommerceOS calls it; each schema field says what it means. The calls in the other direction are those of every kind: epi/commerceos-openapi.yaml. What a schema cannot state, such as what the cashier sees, is in wallet-epi.md, and for a payment in payment-epi/reference.md.",
        tags: [{ name: "Lifecycle", description: "Outside a sale: install, configuration, methods, terminals." }, { name: "Payment", description: "One payment by a card: the stream, a refund, cancel. The payment reference owns these routes." }, { name: "Wallet", description: "One card: issue, state and balance, activate, top up, cancel, buy back, redeem." }],
        server: { default: "https://cards.example.com/wallet", description: "The baseUrl of the wallet integration record in CommerceOS" },
        routes: EPI_ROUTES, extra: ["ErrorBody", "PaymentStep"],
    },
];
