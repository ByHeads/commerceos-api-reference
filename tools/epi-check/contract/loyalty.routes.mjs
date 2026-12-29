// The route table of the loyalty kind: the thirteen routes that a loyalty integration serves. The four
// lifecycle routes come from routes.mjs. The calls back to CommerceOS are the shared ones, so the kind has
// no document of its own for them: guide/examples/epi/commerceos-openapi.yaml holds them.
import { TEXT_BODY, lifecycleRoutes } from "./routes.mjs";

const KEY = { key: "The session key: a UUID that the till makes for one member session, the same from identify or the first reward to complete or cancel." };
const NOT_CALLED = "CommerceOS does not call this route.";
const SILENT = "A non-2xx answer is logged and the cashier sees nothing; CommerceOS does not call again.";

/** The nine routes that are the loyalty kind's own. */
export const LOYALTY_ROUTES = [
    { method: "get", path: "/methods", tag: "Lifecycle", contextful: true, summary: "The loyalty programs that this configuration offers", response: "LoyaltyProvider[]",
      when: "The administrator runs configure on a configuration. CommerceOS keeps one loyalty provider for each item, by providerId, and writes its name, its four flags and its four namespaces again at every configure. A provider that a later answer leaves out stays. Answer one program. Current behavior: with two providers on the integration, supports.onIdentify and supports.rewards act only where both providers have the flag, and a provider cannot be removed, nor taken off its integration. It may change." },
    { method: "post", path: "/members/{key}/identify", tag: "Member", contextful: true, pathDescriptions: KEY, summary: "Identify a member", request: "LoyaltyIdentifyRequest", requestText: true, response: "LoyaltyMember",
      when: `A member code is scanned at the till; a cashier presses the tile of the member lookup while the till's search field holds a text, which arrives whole; a cashier's customer search finds nobody, on a till whose POS profile has memberLookupOnSearchMiss; or a card is tapped on a till that looks members up by card (the tapped card was not run: it needs a payment terminal). ${TEXT_BODY} The till makes a new key for each lookup. On 200 the customer with customerId is attached to the cart, made first where CommerceOS has none, and the key is the cart's session. For an identifier that no member has, answer a non-2xx with an error whose code is UnknownMember: that is no failure of the lookup. The cashier then sees the till's text for a failed lookup and 'Unknown member'. Current behavior: on a till with memberLookupOnSearchMiss the cashier sees nothing at all after UnknownMember. It may change. Any other non-2xx is a failed lookup: the cashier sees the till's text for it and '<code>: <message>' of your error body in a dialog. A scan while the cart has a member makes no call.` },
    { method: "post", path: "/member-search", tag: "Member", contextful: true, summary: "Search members by name", request: "LoyaltySearchRequest", requestText: true, response: "LoyaltySearchResult",
      when: `${NOT_CALLED} The contract: announced with supports.search; a hit's customerId identifies the member through identify.` },
    { method: "post", path: "/on-identify", tag: "Member", contextful: true, summary: "A customer was attached to a sale at the till", request: "LoyaltyOnIdentifyRequest", requestText: true, response: "none",
      when: `Announced with supports.onIdentify. The till sends it in the background when a customer is attached to a sale, however the customer was picked: identified, named by a reward, found in the till's customer search, made at the till or picked in the order wizard. ${TEXT_BODY} ${SILENT}` },
    { method: "post", path: "/members/{key}/complete", tag: "Member", contextful: true, pathDescriptions: KEY, summary: "The sale of the session is finished", request: "LoyaltyCompleteRequest", requestText: true, response: "none",
      when: `After payment, once the receipt is written. ${TEXT_BODY} The call settles the session and every reward reserved under it. The sale stands whatever you answer. ${SILENT}` },
    { method: "post", path: "/members/{key}/cancel", tag: "Member", contextful: true, pathDescriptions: KEY, summary: "The session ended without a sale", response: "none",
      when: `The cart of the session is cleared at the till, also one that was parked and taken back, or a supervisor's denial of an age control through the API cancels the sale of a self-checkout; or the customer is taken off the cart and the provider has no supports.rewards. The request has no body. The call releases every reward reserved under the session. ${SILENT}` },
    { method: "post", path: "/members/{key}/rewards/reserve", tag: "Reward", contextful: true, pathDescriptions: KEY, summary: "Reserve a reward or a coupon", request: "LoyaltyReserveRequest", requestText: true, response: "LoyaltyReward",
      when: `A coupon is scanned at the till. ${TEXT_BODY} A cart without a session gets a new key first, so the key is not always one that identify has seen. On 200 the till shows couponDescription, adds one piece of each product of lineItemCodes to the cart, and attaches member as identify does. A non-2xx shows the cashier 'Coupon reserve failed: Error: <code>: <message>' of your error body in a dialog, and nothing is reserved. Current behavior: the call is made also where the provider has supports.rewards false, and a code of lineItemCodes that names no product fails at the till after your 200, with no call that tells you. It may change.` },
    { method: "post", path: "/members/{key}/rewards/complete", tag: "Reward", contextful: true, pathDescriptions: KEY, summary: "A reserved reward was used", response: "none",
      when: `${NOT_CALLED} A reserved reward is settled by the session's complete.` },
    { method: "post", path: "/members/{key}/rewards/cancel", tag: "Reward", contextful: true, pathDescriptions: KEY, summary: "Release a reserved reward", response: "none",
      when: `${NOT_CALLED} A reserved reward is released by the session's cancel.` },
];

/** Every route that a loyalty integration serves. */
export const EPI_ROUTES = [...lifecycleRoutes({ record: "loyalty integration", root: "loyalty-integrations" }), ...LOYALTY_ROUTES];

/** The document of the loyalty kind. openapi.mjs writes it. */
export const documents = [
    {
        id: "loyalty-epi", side: "epi", file: "guide/examples/loyalty-epi/epi-openapi.yaml", schemas: ["dto.schema.json", "loyalty.schema.json"],
        page: "guide/examples/loyalty-epi.md",
        title: "Loyalty EPI: the routes that your integration serves",
        description: "The thirteen routes of a loyalty integration, as the loyalty EPI (External Partner Interface) specifies them, under the baseUrl of the loyalty integration record. CommerceOS calls ten of them; three are in the contract and are not called, and each says so. The routes install, uninstall and config-schema carry no context headers. Every other route carries the three X-EPI-Context headers, and nothing else identifies the caller: protect the endpoint at the network level. One loyalty integration is active in a tenant at a time. Each operation says when CommerceOS calls it; each schema member says what it means. The calls in the other direction are in ../epi/commerceos-openapi.yaml. Behavior that a schema cannot state, such as what the cashier sees, is in ../loyalty-epi.md.",
        tags: [{ name: "Lifecycle", description: "Outside a sale: install, configuration, the loyalty programs." }, { name: "Member", description: "One member session at a till: identify, the notice of an attached customer, complete, cancel." }, { name: "Reward", description: "Rewards and coupons of a session." }],
        server: { default: "https://loyalty.example.com/loyalty", description: "The baseUrl of the loyalty integration record in CommerceOS" },
        routes: EPI_ROUTES, extra: ["ErrorBody"],
    },
];
