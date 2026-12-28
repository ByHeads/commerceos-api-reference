// Holds each kind's page to the homes of its contract (contract/*.schema.json and contract/*.routes.mjs):
// a route is in a document only when it is on the kind's page, and the other way round, and every member
// of a schema file is named on the page that owns it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOCUMENTS } from "./openapi.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const page = file => readFileSync(join(root, file), "utf8");
const METHODS = "GET|POST|PUT|PATCH|DELETE";

/** The routes of an integration that a page names in backticks: `POST /install`, `POST {baseUrl}/install`. */
function routesOnPage(text) {
    const found = new Set();
    for (const [, method, path] of text.matchAll(new RegExp("`(" + METHODS + ") (?:\\{baseUrl\\})?(/[^`\\s]*)`", "g"))) {
        if (!/^\/(v1|api|oauth2)\b/.test(path)) found.add(`${method} ${path}`);
    }
    return found;
}

const routesOf = definition => definition.routes.map(route => `${route.method.toUpperCase()} ${route.path}`);

for (const definition of DOCUMENTS.filter(definition => definition.side === "epi")) {
    test(`${definition.id}: every route of the document is on ${definition.page}, and the other way round`, () => {
        const onPage = routesOnPage(page(definition.page)), inDocument = routesOf(definition);
        assert.deepEqual(inDocument.filter(route => !onPage.has(route)), [], "in the document and not on the page");
        // A page may print a route with a value in the place of a parameter: `POST /wallets/12345678`.
        const patterns = inDocument.map(route => new RegExp("^" + route.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\w+\}/g, "[^/]+") + "$"));
        assert.deepEqual([...onPage].filter(route => !patterns.some(pattern => pattern.test(route))), [], "on the page and not in the document");
    });
}

for (const definition of DOCUMENTS.filter(definition => definition.side === "cos")) {
    test(`${definition.id}: every route of the document is on ${definition.page}`, () => {
        const text = page(definition.page);
        const missing = definition.routes.map(route => route.path).filter(path => !text.includes(path === "/oauth2/v1/token" ? "{tokenUrl}" : path));
        assert.deepEqual(missing, []);
    });
}

/** The property names of a schema file, by definition. */
function membersOf(file, only) {
    const schema = JSON.parse(readFileSync(join(here, "contract", file), "utf8"));
    const names = new Set();
    const walk = node => {
        if (!node || typeof node !== "object") return;
        for (const [name, property] of Object.entries(node.properties ?? {})) { names.add(name); walk(property); }
        for (const key of ["items", "oneOf", "anyOf", "allOf"]) [].concat(node[key] ?? []).forEach(walk);
    };
    for (const [name, definition] of Object.entries(schema.$defs)) if (!only || only.includes(name)) walk(definition);
    return [...names];
}

/** What every kind shares, in the schema file of the payment contract. The shared page owns these. */
const SHARED_TYPES = ["InstallPayload", "EpiErrorDetail", "ErrorBody", "ConfigMember", "ConfigType", "ConfigSchema", "TokenRequest", "TokenResponse", "ContextConfig"];

for (const [file, only, owner] of [
    ["wallet.schema.json", null, "guide/examples/wallet-epi.md"],
    ["loyalty.schema.json", null, "guide/examples/loyalty-epi.md"],
    ["dto.schema.json", SHARED_TYPES, "guide/examples/epi.md"],
]) {
    test(`${file}: every member${only ? " of the shared types" : ""} is named on ${owner}`, () => {
        const text = page(owner);
        assert.deepEqual(membersOf(file, only).filter(name => !new RegExp(`(^|[^A-Za-z0-9_])${name}([^A-Za-z0-9_]|$)`).test(text)), []);
    });
}
