// Writes the OpenAPI 3.1 documents of the EPI contracts, one or two for each kind of integration:
//
//   guide/examples/<kind>-epi/epi-openapi.yaml         the routes that an integration of the kind serves
//   guide/examples/<kind>-epi/commerceos-openapi.yaml  the CommerceOS routes that the integration calls back
//
// Every member description comes from a schema file of contract/, and every route from a route table of
// contract/: contract/routes.mjs holds what every kind shares, contract/<kind>.routes.mjs a kind's own
// routes and the documents made of them. So each contract fact has one home. Generation is deterministic.
//
//   node tools/epi-check/openapi.mjs            # writes every document
//   node tools/epi-check/openapi.mjs --check    # exit 1 when a file on disk differs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { documents as paymentDocuments } from "./contract/payment.routes.mjs";
import { documents as loyaltyDocuments } from "./contract/loyalty.routes.mjs";
import { documents as sharedDocuments } from "./contract/shared.routes.mjs";
import { documents as walletDocuments } from "./contract/wallet.routes.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..", "..");
const CONTRACT_DIR = join(here, "contract");
/** The schema file of the payment contract and of the types that every kind shares. */
export const SCHEMA_PATH = join(CONTRACT_DIR, "dto.schema.json");

/** Every document, in the order they are written. A kind adds its own in contract/<kind>.routes.mjs. */
export const DOCUMENTS = [...paymentDocuments, ...sharedDocuments, ...loyaltyDocuments, ...walletDocuments];

export const pathOf = definition => join(ROOT, definition.file);
const byId = id => DOCUMENTS.find(definition => definition.id === id);
/** The two documents of the payment kind. The conformance tool's tests read them. */
export const OUTPUT_PATHS = { epi: pathOf(byId("payment-epi")), cos: pathOf(byId("payment-cos")) };
/** @deprecated The EPI document of the payment kind. Tests and older callers read it. */
export const OUTPUT_PATH = OUTPUT_PATHS.epi;

const CONTEXT = ["ConfigId", "ConfigHash", "DebugInfo"];

const ref = name => ({ $ref: `#/components/schemas/${name}` });
const json = schema => ({ "application/json": { schema } });
/** A schema of a route table: a name of a schema file's definition, or a literal schema. */
const schemaOf = value => typeof value === "string" ? ref(value) : value;
const ERROR_RESPONSE = { description: "A failed call: a non-2xx status with an error body.", content: json(ref("ErrorBody")) };
const STREAM_ERROR_RESPONSE = { description: "A failed call: a non-2xx status. CommerceOS discards its body.", content: json(ref("ErrorBody")) };
const COS_ERROR_RESPONSE = { description: "A failed call: a non-2xx status with a CommerceOS error body: the text in error, and mostly the reason in details.", content: json(ref("CosErrorBody")) };
const TOKEN_ERROR_RESPONSE = { description: "A refused token request, in OAuth2 shape: 400 invalid_scope for a scope that does not exist, 401 invalid_client for a wrong client id or secret.", content: json(ref("TokenErrorBody")) };

/** `kind` is a keyword, a schema name, a schema name with `[]`, or `{ status?, description, schema? }`. */
function responseOf(kind) {
    if (typeof kind === "object") return { [kind.status ?? "200"]: { description: kind.description, ...(kind.schema ? { content: json(schemaOf(kind.schema)) } : {}) } };
    if (kind === "none") return { "2XX": { description: "Accepted. The body is ignored, and an empty body is fine." } };
    if (kind === "boolean") return { "200": { description: "true: the configuration works. false: it does not; the node is reported as fail.", content: json({ type: "boolean" }) } };
    if (kind === "deleted") return { "200": { description: "Deleted." } };
    if (kind === "any") return { "200": { description: "The stored JSON value.", content: json({}) } };
    if (kind === "stream") return { "200": { description: "One SSE message per step, see the operation description. Each data line, with the event type added as type, is a PaymentStep.", content: { "text/event-stream": { schema: ref("PaymentStep") } } } };
    if (kind.endsWith("[]")) return { "200": { description: "OK", content: json({ type: "array", items: ref(kind.slice(0, -2)) }) } };
    return { "200": { description: "OK", content: json(ref(kind)) } };
}

function pathParameters(route) {
    return (route.path.match(/\{(\w+)\}/g) ?? []).map(name => name.slice(1, -1)).map(name => ({ name, in: "path", required: true, schema: { type: "string" }, ...(route.pathDescriptions?.[name] ? { description: route.pathDescriptions[name] } : {}) }));
}

/**
 * An operation of an integration. A route with `failure` has that text as the description of its answer
 * outside 2xx and no error body: CommerceOS reads the status of such an answer alone.
 */
function epiOperation(route) {
    const parameters = pathParameters(route);
    if (route.contextful) parameters.push(...CONTEXT.map(name => ({ $ref: `#/components/parameters/${name}` })));
    const operation = { tags: [route.tag], summary: route.summary, description: route.when, ...(parameters.length ? { parameters } : {}) };
    // CommerceOS sends every body as a string with no content-type header, so it arrives as text/plain JSON.
    if (route.request) operation.requestBody = { required: route.requestRequired !== false, content: route.requestText
        ? { "text/plain": { schema: { type: "string", contentMediaType: "application/json", contentSchema: schemaOf(route.request) } } }
        : json(schemaOf(route.request)) };
    // `default` and not `4XX`: CommerceOS takes every status outside 2xx as a failure, a 500 as a 422.
    operation.responses = { ...responseOf(route.response), default: route.failure ? { description: route.failure } : route.response === "stream" ? STREAM_ERROR_RESPONSE : ERROR_RESPONSE };
    return operation;
}

function cosOperation(route) {
    const parameters = pathParameters(route);
    const operation = { tags: [route.tag], summary: route.summary, description: route.when, ...(route.servers ? { servers: route.servers } : {}), ...(parameters.length ? { parameters } : {}) };
    if (route.form) operation.requestBody = { required: true, content: { "application/x-www-form-urlencoded": { schema: ref(route.form) } } };
    if (route.request) operation.requestBody = { required: true, content: json(route.request === "any" ? {} : schemaOf(route.request)) };
    operation.security = route.scope === null ? [] : [{ oauth2: [].concat(route.scope) }];
    operation.responses = { ...responseOf(route.response), "4XX": route.error === "TokenErrorBody" ? TOKEN_ERROR_RESPONSE : COS_ERROR_RESPONSE };
    return operation;
}

/** Rewrites `#/$defs/X` to `#/components/schemas/X` throughout a schema. */
function rewriteRefs(value) {
    if (Array.isArray(value)) return value.map(rewriteRefs);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "$ref" && typeof v === "string" ? v.replace("#/$defs/", "#/components/schemas/") : rewriteRefs(v)]));
    return value;
}

/** The schema names that `value` references, directly or through other schemas, in schema order. */
function reachable(defs, value, found = new Set()) {
    const visit = node => {
        if (Array.isArray(node)) node.forEach(visit);
        else if (node && typeof node === "object") {
            for (const [k, v] of Object.entries(node)) {
                if (k === "$ref" && typeof v === "string") {
                    const name = v.replace(/^#\/(\$defs|components\/schemas)\//, "");
                    if (!found.has(name)) { found.add(name); visit(defs[name]); }
                } else visit(v);
            }
        }
    };
    visit(value);
    return Object.fromEntries(Object.keys(defs).filter(name => found.has(name)).map(name => [name, rewriteRefs(defs[name])]));
}

/** The definitions of the schema files that a document names, as one map. A name stands in one file alone. */
export function loadDefs(files) {
    const defs = {};
    for (const file of files) {
        for (const [name, definition] of Object.entries(JSON.parse(readFileSync(join(CONTRACT_DIR, file), "utf8")).$defs)) {
            if (name in defs) throw new Error(`${file}: the definition ${name} is in another schema file already`);
            defs[name] = definition;
        }
    }
    return defs;
}

const header = (name, description) => ({ name, in: "header", required: true, schema: { type: "string" }, description });
const CONTEXT_PARAMETERS = {
    ConfigId: header("X-EPI-Context-Config-Id", "The four-character id of the EPI configuration that this call runs under. Look the values up with GET /v1/context/{configId} on CommerceOS."),
    ConfigHash: header("X-EPI-Context-Config-Hash", "A SHA-256 of the configuration values, URL-safe base64, 43 characters: the configurationHash that GET /v1/context/{configId} answers. A changed configuration has a new value, so it is your cache key."),
    DebugInfo: header("X-EPI-Debug-Info", "JSON with nodeName, baseUrl and name. Logging only. CommerceOS always sends all three headers; check at least X-EPI-Context-Config-Id."),
};

/**
 * A description of a schema file may have sentences that are true of some documents only, under `x-notes`:
 * `{ description, "x-notes": { <note>: <sentence> } }`. A document names the notes it takes in `notes`;
 * each such sentence follows the description, and `x-notes` itself is never written.
 */
function withNotes(value, notes) {
    if (Array.isArray(value)) return value.map(item => withNotes(item, notes));
    if (!value || typeof value !== "object") return value;
    const { "x-notes": own, ...rest } = value;
    const result = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, withNotes(v, notes)]));
    if (own) result.description = [rest.description, ...Object.entries(own).filter(([note]) => notes.includes(note)).map(([, sentence]) => sentence)].join(" ");
    return result;
}

/** A document of the routes that an integration serves. */
function buildEpi(definition, defs) {
    const paths = {};
    for (const route of definition.routes) (paths[route.path] ??= {})[route.method] = epiOperation(route);
    const parameters = CONTEXT_PARAMETERS;
    const schemas = reachable(defs, { paths, parameters, extra: (definition.extra ?? []).map(ref) });
    return {
        openapi: "3.1.0",
        info: { title: definition.title, version: "1.0.0", description: definition.description },
        tags: definition.tags,
        servers: [{ url: "{baseUrl}", variables: { baseUrl: definition.server } }],
        paths,
        components: { parameters, schemas },
    };
}

/** A document of the CommerceOS routes that an integration calls. */
function buildCos(definition, defs) {
    const paths = {};
    for (const route of definition.routes) (paths[route.path] ??= {})[route.method] = cosOperation(route);
    const schemas = reachable(defs, { paths, extra: (definition.extra ?? []).map(ref) });
    return {
        openapi: "3.1.0",
        info: { title: definition.title, version: "1.0.0", description: definition.description },
        tags: definition.tags,
        servers: [{ url: "{cosBaseUrl}/api", variables: { cosBaseUrl: { default: "https://example.app.heads.com", description: "cosBaseUrl from the install payload" } } }],
        paths,
        components: {
            securitySchemes: {
                oauth2: {
                    type: "oauth2",
                    description: "Client credentials of the OAuth2 client from the install payload. Request the token at the tokenUrl of the install payload; the URL below is the example instance.",
                    flows: { clientCredentials: { tokenUrl: "https://example.app.heads.com/oauth2/v1/token", scopes: definition.scopes } },
                },
            },
            schemas,
        },
    };
}

/** One document, by its definition or its id. */
export function build(definition, defs) {
    if (typeof definition === "string") definition = byId(definition);
    defs = withNotes(defs ?? loadDefs(definition.schemas), definition.notes ?? []);
    return definition.side === "cos" ? buildCos(definition, defs) : buildEpi(definition, defs);
}

/** The document of the routes that a payment integration serves. */
export const buildDocument = schemaDoc => build(byId("payment-epi"), schemaDoc?.$defs);
/** The document of the CommerceOS routes that a payment integration calls. */
export const buildCosDocument = schemaDoc => build(byId("payment-cos"), schemaDoc?.$defs);

const BARE_KEY = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const scalar = value => typeof value === "string" ? JSON.stringify(value) : String(value);
const key = name => BARE_KEY.test(name) ? name : JSON.stringify(name);

/** A deterministic YAML writer for JSON values: block mappings and sequences, double-quoted strings. */
export function toYaml(value, indent = 0) {
    const pad = " ".repeat(indent);
    if (Array.isArray(value)) {
        if (value.length === 0) return `${pad}[]\n`;
        return value.map(item => item && typeof item === "object"
            ? Object.keys(item).length === 0 ? `${pad}- ${Array.isArray(item) ? "[]" : "{}"}\n` : `${pad}- ${toYaml(item, indent + 2).slice(indent + 2)}`
            : `${pad}- ${scalar(item)}\n`).join("");
    }
    if (value && typeof value === "object") {
        const entries = Object.entries(value);
        if (entries.length === 0) return `${pad}{}\n`;
        return entries.map(([name, item]) => {
            const nested = Array.isArray(item) ? item.length > 0 : item && typeof item === "object" && Object.keys(item).length > 0;
            return nested ? `${pad}${key(name)}:\n${toYaml(item, indent + 2)}` : `${pad}${key(name)}: ${Array.isArray(item) ? "[]" : item && typeof item === "object" ? "{}" : scalar(item)}\n`;
        }).join("");
    }
    return `${pad}${scalar(value)}\n`;
}

const headerLine = definition => `# Generated by tools/epi-check/openapi.mjs from ${definition.schemas.map(file => `tools/epi-check/contract/${file}`).join(" and ")}. Do not edit by hand.\n`;

/** One document as YAML text. */
export const renderDocument = definition => headerLine(definition) + toYaml(build(definition));

/** The two documents of the payment kind as YAML text, keyed as OUTPUT_PATHS. */
export function renderAll(schemaDoc) {
    return { epi: headerLine(byId("payment-epi")) + toYaml(buildDocument(schemaDoc)), cos: headerLine(byId("payment-cos")) + toYaml(buildCosDocument(schemaDoc)) };
}

/** The EPI document of the payment kind as YAML text. */
export function render(schemaDoc) {
    return renderAll(schemaDoc).epi;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
    const check = process.argv.includes("--check");
    let stale = false;
    for (const definition of DOCUMENTS) {
        const path = pathOf(definition), text = renderDocument(definition);
        if (check) {
            let onDisk = null;
            try { onDisk = readFileSync(path, "utf8"); } catch { /* missing counts as different */ }
            if (onDisk === text) console.log(`${path} is up to date`);
            else { console.error(`${path} differs from the generated document. Run node tools/epi-check/openapi.mjs`); stale = true; }
        } else {
            mkdirSync(dirname(path), { recursive: true });
            writeFileSync(path, text);
            console.log(`wrote ${path} (${text.split("\n").length - 1} lines)`);
        }
    }
    process.exit(stale ? 1 : 0);
}
