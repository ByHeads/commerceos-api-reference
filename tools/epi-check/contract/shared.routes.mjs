// The document of what an integration of every kind may call on CommerceOS: the token, the configuration
// behind a context id, and the key-value store. The routes come from routes.mjs. A kind that calls more
// has a document of its own with these routes and its own (payment.routes.mjs).
import { cosSharedRoutes } from "./routes.mjs";

export const documents = [
    {
        id: "shared-cos", side: "cos", file: "guide/examples/epi/commerceos-openapi.yaml", schemas: ["dto.schema.json"],
        page: "guide/examples/epi.md",
        title: "CommerceOS for EPI integrations: the routes that every integration may call",
        description: "The three things an integration of every kind does on CommerceOS, with the OAuth2 client it received in the install payload: get a token, read the configuration behind a context id, and keep its own state in its key-value store. Every call carries Authorization: Bearer <token>, content-type application/json and accept application/json. The scopes of the client bound what it can do: these routes need me and, for the key-value store, {store}:write, which the administrator who creates the client puts on it. What a kind calls beyond these routes is on the page of the kind. The full CommerceOS API is documented at {cosBaseUrl}/api-docs.",
        tags: [{ name: "Token" }, { name: "Configuration" }, { name: "Key-value store", description: "Your integration's own state, under /v1/context/kv/{store}/{key}. The install creates the store; the scope {store}:write is written with the store's name, for example com.example.partner:write." }],
        scopes: {
            me: "Read the configuration behind a context id (and the integration's own user).",
            "{store}:write": "Read, write and delete the keys of the key-value store named {store}, for example com.example.partner:write. Granted by the administrator who creates your client; {store}:read reads only.",
        },
        routes: cosSharedRoutes({ state: "a session at your provider behind a key of yours", store: "com.example.partner", deleteWhen: "When you are done with the state." }),
        extra: ["CosErrorBody"],
    },
];
