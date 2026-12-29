# Style Guide for the CommerceOS API Reference

How a page of this repository is written. Read it before you write or correct a page. A page that follows it passes the checks of part 11.

The rules are in eleven parts, numbered 1 to 11.

---

## 1. Who Reads a Page, and What Belongs on One

The reader is a developer or an agent outside the company who integrates with the API over HTTP. They see requests, answers, members and scopes, and nothing behind them.

- Write only what a client can see or send: a request, an answer, a header, a status code, a member, a scope, a behavior.
- Name no internal type, class, function, file or framework. The key `x-pillow-type` of the served OpenAPI document is a key a client reads, and may be named.
- Name no release and tell no history outside `reference/upgrading-to-26-2-7.md`. That page alone says what changed between releases. A pointer to it may say "an older release".

  Right: `A draft has no \`timestamp\` member in a plain read.`
  Wrong: `Since 26.2.4 a draft no longer has a \`timestamp\`.`

- Do not say how a page was made, measured or reviewed. State the behavior.

  Right: `The second request answers \`409\`.`
  Wrong: `Measured on a test server: the second request answered \`409\`.`

- Do not write about plans, fixes or faults of the product: no "known bug", "until fixed", "not yet", "for now", "by design", "planned". A behavior that looks like a fault is stated as what the server does, with what the client should do about it (see the mark in part 2).
- Keep test plans, review notes and work lists out of the repository.

## 2. Statements and Evidence

- Print an answer (a status, a body, a figure, a message) only when it was read from a server. Never make one up.
- State what the server does. Where a description in the OpenAPI document says one thing and the server does another, the page states what the server does and does not quote the description.
- Send every request of a sequence, from its first step, before the sequence is printed. A later step may only use what an earlier step or "What must exist" has made.
- When a figure in an example changes, compute every figure that depends on it again.
- There are two marks, each with one wording.

  **An example that could not be run.** Use it only where a real provider or real hardware is needed (a payment terminal, a mail or SMS provider, a third party's service). Say why in one clause:

  ```
  This example was not run: it needs a payment terminal.
  ```

  For a single statement: `… was not run: <why>.` Everything that a test server, a till in a browser or a second server can show is run, and carries no mark.

  An answer whose figures are made up to show a shape is called an illustration in its lead-in: `One item of such an answer (an illustration):`.

  **A behavior a client should not build on.** Where the server does something a client should not rely on (it accepts what it should refuse, it answers `500`), state it and mark it:

  ```
  > **Current behavior.** The `DELETE` answers `200` and removes nothing. It may change.
  ```

  The mark is "Current behavior", and the sentence that it may change follows it. Do not use it for ordinary behavior.

- Introduce a printed answer with a line of its own before the block:

  ```
  Response `200`:
  ```

  Not `**Response:**`, not `Response (200 OK):`, and not as a `# Response:` comment inside the block of the request. A shortened answer says so: ``Response `200`, shortened:``.

  On a page of an EPI contract the reader's integration answers CommerceOS too. Such an answer is introduced with ``Your answer `200`:``, and `Response` stays the lead-in of what CommerceOS answers.

## 3. Example Data

- An example identifier is in the namespace `com.example`: `com.example.sku=WIDGET-001`. One sequence uses one namespace from its first request to its last.
- Where a page shows two systems side by side, the second has `com.acme`. The integration templates use `com.acme` as the name of the integrator.
- A placeholder for "a namespace of your own" is `com.example.<name>`. Not `com.myapp`, `com.yourcompany`, `com.namespace`.
- `com.heads.…` is the API's own namespace. Use it only for identifiers the API itself gives.
- `com.heads.id` stands on some twenty pages as an identifier of the caller's own (`"com.heads.id": "summer-single"`, `com.heads.id=store1`), as the examples of the served OpenAPI document have it. It stays there until the page is next edited, and then becomes `com.example.<name>` in the whole sequence. Do not write it in new text. The namespace check passes `com.heads` whole; list the lines to read with `git grep -n 'com\.heads\.id' -- '*.md' ':!STYLE.md'`.
- The host is `https://example.app.heads.com/api/v1`. The key is `banana`, sent as `-u ":banana"`. A second caller of an example has a key that says who it is: `:banana-downtown`, `:readonly-key`.
- A placeholder in a route is `{name}`, as the OpenAPI document writes it: `/v1/products/{id}`. A value the reader puts into a request that can otherwise be run is `<name>`: `"https://example.app.heads.com/api/v1/receipts/<key>"`. No `YOUR_…`.
- Show no name, number or key of the server an answer was read on:
  - a company is "Example AB" or "ACME", a store "Example Store" or a made-up name;
  - a receipt number has the series `EXA`: `EXA00000000001`;
  - a key is `<key>`, or its first eight characters and "…": `"key": "4ca73089…"`. Never a key in full.
- A person of an example has a made-up name. An e-mail address is at `example.com`.
- Example dates are ISO 8601 in UTC with a `Z`. The dates of one sequence follow each other as the steps do.
- An amount in an example follows from the example's own prices, quantities and VAT rate.

## 4. Requests and Answers

There are two notations, by the kind of page.

- **A guide and an example page** (`guide/`, `guide/examples/`, `getting-started/`) show requests that can be run, in curl, in this order:

  ```bash
  curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/products~take(10)"

  curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/products" \
    -H "Content-Type: application/json" \
    -d '{ "identifiers": { "com.example.sku": "WIDGET-001" }, "name": "Widget" }'
  ```

  `-X <METHOD>` first, also for a `GET`; then `-u`; then the URL in double quotes; then headers; then the body.

- **A reference page** (`reference/`, `features/`) may list bare request lines with `/v1`. It then has this line at its top:

  ```
  **Base URL:** `https://example.app.heads.com/api/v1`
  ```

  A bare request line stands in a `bash` fence, where a `#` comment can stand beside it. Not in a fence without a language, and not on top of its body in a `json` fence:

  ```bash
  GET /v1/products~where(status=Active)~take(10)   # the first ten active products
  ```

- Do not turn from one notation to the other inside one section.
- Fences: `bash` for a request, `json` for JSON that parses, `jsonc` for JSON with a comment or an elision (`…`), `javascript` (not `js`), `yaml`, `http` for a raw HTTP message with headers.
- A status code is the bare code in backticks: `` `400` ``. No reason phrase and no "HTTP" before it. In a comment inside a code block it is the bare number.

  Right: ``The request answers `404`.``
  Wrong: `The request answers 404 Not Found.`

- An error is given as its status, then its message as the server sends it, in backticks: `` `400` `Invalid where key 'nosuch': field not found` ``.
- **Scopes.** A page that sends a request names the scopes its requests need:
  - a reference page in a section "Scopes", with a table of route, method and scope;
  - a guide and an example page in a lead `**Scopes.**` under "Before You Start", or under the title where the page has no such section.

  The scope of a route is in `reference/credentials.md`. Check it with a key that holds only that scope before you write it.

## 5. Language

- Write American English: "organization", "catalog", "fulfill", "behavior", "analyze", "color", "recognize", "labeled", "modeled", "program", "gray", "serialize", "normalize".
- The rule does not reach into a code block, inline code, a path, or a description or message of the API quoted in double quotes: those stay as the API has them. `Cancelled` and "cancelled" stay everywhere: that is how the API spells its value.
- Write plain, short sentences. Say "you" to the reader. One statement a sentence.
- Use one word for each thing:

| Thing | Write | Do not write |
|---|---|---|
| what the server sends back | the server **answers**; "the answer" | returns, responds, "the response" (the lead-in `Response \`200\`:` is the one fixed use) |
| a key of a JSON object | **member** | field, property, attribute (a "dynamic property" is a thing of the API and keeps its name) |
| a request the server does not carry out | is **refused** | rejected, denied |
| the customer's system | the **tenant** | installation, instance, environment (except in the guide on moving an installation, where it is the subject) |
| a line of an order | **a line of an order**, order line | order item, order row ("item" only for the member `items`) |
| a line of a receipt | **a line of a receipt**, receipt line | receipt item, receipt row |
| a read without operators | **plain read**, a plain `GET` | default read, default response, default body |
| | **e-mail** in prose; `email` for the member | email in prose |
| | **back office** | back-office, backoffice |
| | **webshop** | web shop, e-commerce, ecommerce |
| the place and the device where a cashier sells | **till** | POS, register, checkout ("POS terminal" is the resource `/v1/pos-terminals`) |
| | **stock place** | stock location |
| | **purchase order** | supplier order |
| | **sign-in**, to sign in | login, log in |
| a percentage | `25 %` | `25%` |
| an older form the API still takes | **deprecated** where the API's own description says so; else "the older form" | legacy, back-compat |

- Words to watch. Each of these usually speaks of a release, of a plan or of a time, which a page must not do. Each may stand in its plain sense, or inside a quoted description or message of the API:
  "earlier release", "older release" (only in a pointer to the upgrading page), "used to" (fine as "the key used to sign"), "no longer" (fine for a state inside one sequence: "the order no longer reserves stock"), "previously", "formerly", "legacy", "deprecated" (see the glossary), "not yet", "yet", "for now", "at the moment", "currently", "today", "planned", "fixed in", "by design", "known bug", "until fixed", "historical", and a version number.
- Small marks: ✓ and ✗, not ✅ and ❌. `e.g.` and "for example" are both fine.

## 6. Notes and Pointers

- A note is a block quote that opens with a bold label and a colon inside the bold:

  ```
  > **Note:** A draft has no `timestamp`.
  ```

  The labels are `Note`, `Important`, `Warning` and `Tip`. Not `> **Note**:`, not `**Note:**` without the quote mark, not a plain `Note:`.

- A pointer to another page or section is:

  ```
  > **See also:** [Pagination](../reference/pagination.md#cursor-walks)
  ```

  Not `> **See:**`.

- A block quote that opens with a bold sentence of its own (`> **A key without a node issues nothing.** …`) is fine as it is.
- A pointer to a gotcha links to its numbered anchor: `[gotcha 26](../reference/common-gotchas.md#26-cursor-pagination-stops-early-on-a-non-unique-sort-field)`. Take the anchor from the heading.
- A link is relative, and its target and anchor exist.

## 7. Headings and Structure

- Headings and page titles are in Title Case: every word capitalized, except articles, conjunctions and prepositions of three letters or fewer, and "with", "from" and "into", where they are neither first nor last: `## Connect with OAuth2`, `## What Belongs on a Page`. Code in a heading keeps its own case: `## What \`tryApprove\` Does to Stock`.
- A heading that is renamed keeps its old anchor, so that a link from outside still lands. Put the old anchor on the line above:

  ```
  <a id="see-also"></a>

  ## Related
  ```

- No page has a table of contents: GitHub shows an outline of the headings beside every page. A list of other pages, or of the routes of a resource, is not one and may stand.
- The closing section of a page is "Related". The pages of `reference/working-with/` call it "Related Guides" and the integration templates "Related Documentation".
- Each family of pages has one skeleton.

  **A page of `reference/working-with/`.** Title "Working with …". Then, in this order: "Overview", "Scopes", the sections of the subject, "Endpoint Matrix", the pitfalls ("Pitfalls" or "Business Rules and Pitfalls"), "Glossary" where the subject has words of its own, "Related Guides".

  **A step guide** (`guide/examples/` pages that walk one flow, and the guides of `guide/`). An introduction that says what the reader has at the end. Then "Before You Start" with the leads `**What must exist.**` and `**Scopes.**`, then "Step 1: …" to "Step N: …", then "What Can Go Wrong", then "Related".

  **An integration template** (`reference/integration-templates/`). "Executive Summary", the data model and the identifier strategy, the phases as "Phase N: …", "Error Handling and Recovery", "Production Checklist", "Related Documentation".

  **A reference page** (`reference/`, `features/`). An introduction, the "Base URL" line where the page lists bare request lines, "Scopes", the sections of the subject, "Related".

## 8. Fixed Structures

- The gotchas of `reference/common-gotchas.md` are numbered, and a number is never given to another gotcha. A new gotcha takes the next number at the end. A gotcha that no longer holds is corrected in place; it is not removed and the ones after it are not renumbered.
- The parts of `reference/upgrading-to-26-2-7.md` keep their letters and numbers (A1, B3, F15, G7). A new entry takes the next number of its part.
- `AGENTS.md` and `README.md` each hold a tree of the repository. Every page is named in both. When you add, move or remove a page, change both trees and every link to the page.
- The count of numbered examples of `guide/advanced-queries.md` is named on other pages. When an example is added, change the count wherever it is named.
- An EPI contract has one home for each fact, under `tools/epi-check/contract/`. A member is described in one schema file, a route in one route table:

  | What | Schema file | Route table |
  |---|---|---|
  | What every kind shares: the four lifecycle routes, the install payload, the configuration schema, the error body, the token, the configuration of a context, the key-value store | `dto.schema.json` | `routes.mjs`, and `shared.routes.mjs` for the document of the shared calls back |
  | Payment | `dto.schema.json` | `payment.routes.mjs` |
  | Wallet | `wallet.schema.json`; the payment types come from `dto.schema.json` | `wallet.routes.mjs`, which takes the payment routes from `payment.routes.mjs` |
  | Loyalty | `loyalty.schema.json` | `loyalty.routes.mjs` |

  The OpenAPI documents under `guide/examples/` (`<kind>-epi/epi-openapi.yaml`, `payment-epi/commerceos-openapi.yaml`, `epi/commerceos-openapi.yaml`) are generated from them by `tools/epi-check/openapi.mjs`. After a change to a home, run `node openapi.mjs` in `tools/epi-check`, then the tests of part 11. Do not edit a generated document by hand. A sentence of a shared description that is true of some documents only stands under `x-notes` beside the description, and a document names the notes it takes in `notes` of its entry in the route table. A test of `tools/epi-check` holds each kind's page to its home: every route of a document is on the page and the other way round, and every member of the kind's schema file is named on the page.

## 9. One Subject, One Text

Most faults of these pages were of one make: a statement was corrected on one page and stood as it was on another.

- When you correct a statement, correct every page that makes it.
- Find them by search, from the root of the repository. Search for the member, for the route and for the status code, not for the sentence:

  ```bash
  git grep -n "availableQuantity" -- '*.md'
  git grep -n "cash-float-slips" -- '*.md'
  git grep -n -e '`409`' -- reference/working-with/orders.md
  ```

- Each subject has one page that owns it: the page of `reference/` or `reference/working-with/` that describes the resource. A guide, an example page, a template and a gotcha say the same in short and point to the owner. When they differ, the owner is corrected first and the others follow it.
- `guide/agent-guide.md`, `reference/platform-takeaways.md` and `reference/common-gotchas.md` are summaries. A change to a rule on its own page is carried to them in the same commit.

## 10. Standing Decisions

Decisions of the owner of the reference. A later writer keeps them.

- The scope `debug` and its route are not documented: not in a scope table, not in an example.
- Which roles a tenant has depends on how it was set up. The server itself makes `cos.heads`, which holds every permission. The default roles, `cos.cashier` among them, are there where a till is in use, and an example may name `cos.cashier`. `GET /v1/user-roles` lists the roles of a tenant.
- A route that only a development or test server serves is named on the upgrading page alone, marked "development and test servers only".
- The member lists of `reference/type-members.md` are a selection. The page says for each type what a plain `GET` returns and points to the OpenAPI schema for the whole list. Do not make the lists complete.
- The additive lists of the upgrading page: the short lists, the actions and the config documents are whole; the long tail of members that come with `~with` is described, not listed. The sentence on unknown members says which lists are whole.
- The card-acquisition extension is not part of the published payment EPI contract. The payment contract has ten routes.
- A layer that lets clients of an older release go on working is not documented.
- A user is not removed by `DELETE`: it is deactivated (it still reads, with `inactive: true`). Say "deactivated".
- A mapped type is not removed by `DELETE` (`200` `{"deletedCount": 0, "info": "Nothing happened"}`): it maps until its body is set to `null`.
- A payment and the status of its order, wherever a page speaks of paying before approval: on an order that is `New` the payment is recorded and is not settled against the order, and a wallet is debited all the same; on a `Reserved` or `Committed` order it is settled against the order.
- Lack of stock refuses nothing: an approval or a fulfillment goes through and the level goes below zero.
- An exchange at a till is two receipts of one checkout, a `Return` and a `Sale`.
- The pointers to the upgrading page that say "an older release" stay.
- The constant `CONTRACT_VERSION` in `tools/epi-check/run.mjs` names a release and stays.

## 11. Checks Before a Commit

Run these from the root of the repository. Node 22 or later; nothing to install.

```bash
node tools/style-check/check.mjs all
```

It runs nine checks. Each can be run alone, and on one path: `node tools/style-check/check.mjs spelling reference/receipts.md`.

| Command | What it checks | Its output must be |
|---|---|---|
| `node tools/style-check/check.mjs links` | every relative link and anchor; every page named in the trees of `AGENTS.md` and `README.md` | no finding |
| `node tools/style-check/check.mjs blocks` | fences close; JSON and curl bodies parse; the OpenAPI documents resolve | no finding |
| `node tools/style-check/check.mjs gotchas` | the gotchas are numbered 1 to N without a gap; every "gotcha NN" names one that exists | no finding; the summary prints N |
| `node tools/style-check/check.mjs words` | the words to watch of part 5 | a list to read: each line is a plain sense or a quote, or it is rewritten |
| `node tools/style-check/check.mjs leaks` | internal names; hosts, names and identifiers of test servers; work IDs; source paths | no finding |
| `node tools/style-check/check.mjs namespace` | example identifiers outside `com.example`, `com.acme` and `com.heads` | no finding |
| `node tools/style-check/check.mjs spelling` | British forms in prose | no finding |
| `node tools/style-check/check.mjs status` | a status code with its reason phrase | no finding |
| `node tools/style-check/check.mjs headings` | headings not in Title Case | a list to read: a heading listed is a name or code that keeps its case, or it is rewritten |

A line that a check prints and that is right as it stands goes into `tools/style-check/<check>-allow.txt`, after it was read. `tools/style-check/README.md` says how.

The checks of wording leave this file out, since it names the words they look for.

Then the tests of the EPI tool and the generated documents of every kind:

```bash
(cd tools/epi-check && node --test)                         # every test passes; one is skipped without a server to test
(cd guide/examples/payment-epi/sample && node --test)       # every test passes
(cd tools/epi-check && node openapi.mjs --check)            # every document "up to date"
```

Last, read your own diff once from top to bottom: `git diff`. A script that changed many pages is not checked until its whole diff was read.
