# Pagination

Pagination keeps responses fast and predictable when working with large collections. CommerceOS supports offset
pagination (limit/offset query parameters or `~skip`/`~take` operators) and cursor pagination (an opaque `after` token).

## Choose a Pagination Approach
- **Query parameters (basic):** `?limit=N&offset=N&orderby=selector`
- **Operators (pipe-friendly):** `~orderBy(selector[:desc])~skip(N)~take(N)`
- **Cursor (stable under concurrent writes):** `?limit=N&orderby=selector&after=<token>` — see
  [Cursor Pagination](#cursor-pagination)

Use query parameters for simple, familiar pagination. Use operators when you need explicit control over evaluation order
or need to chain with other operators like `~where` or `~with`. Use a cursor when the collection is being written to
while you walk it, or when growing offsets are making pages slow.

## Query Parameter Normalization

Query parameters are internally translated to operators in a **canonical order** regardless of how you write them in the URL:

```
format → where → orderBy → fields → skip → take → simpleJust
```

This means:
- **Among query parameters, sorting always runs before pagination** — `?orderby=name&limit=10` and `?limit=10&orderby=name` produce identical results
- Query parameters can be **mixed** with path operators. The path operators run first, in the order written; the query parameters are then added after them in this order: `format` -> `where` -> `orderBy` -> `fields` -> `skip` -> `take` -> `simpleJust`. So `~take(2)?orderby=name` takes two and then sorts them; to sort first, write the sort in the path or the limit as `?limit=`
- **Filtering and sorting run before projection** — so `?status=Active&fields=name` filters on `status` even though `status` is not in the projection
- The `fields` projection lands **ahead of `skip`/`take`**, which is what makes `?fields=…&offset=…` more expensive than `?offset=…` alone (see [Operators: `~skip` and `~take`](#operators-skip-and-take) below)
- **`~skip` is only added when `offset` is present** — `?limit=50` translates to `~take(50)` (no `~skip`); `?limit=50&offset=0` translates to `~skip(0)~take(50)`

**Example**: These requests are equivalent:
```bash
# Query params only
GET /v1/products?limit=50&orderby=name&status=Active

# Mixed: query params + operators
GET /v1/products~where(status=Active)?orderby=name&limit=50

# Both translate to this operator sequence:
# ~where(status=Active)~orderBy(name)~take(50)
```

## Query Parameters: limit/offset

```bash
# Page 1 (sorted for stability)
GET /v1/products?orderby=name&limit=50

# Page 2
GET /v1/products?orderby=name&limit=50&offset=50

# Page 3
GET /v1/products?orderby=name&limit=50&offset=100
```

## Operators: `~skip` and `~take`

```bash
# Page 1 (stable ordering)
GET /v1/products~orderBy(name)~take(50)

# Page 2
GET /v1/products~orderBy(name)~skip(50)~take(50)

# Page 3
GET /v1/products~orderBy(name)~skip(100)~take(50)
```

Notes:
- `~orderBy` accepts a single selector; add `:desc` for descending (`~orderBy(name:desc)`). More than one field is a `400` — see [Compound sorting](#requirements-and-notes).
- Keep the sort consistent across pages to avoid duplicates or gaps when new records appear.
- Stop paging when a response returns fewer than `take` items.
- Put any `~where` filter **before** `~skip`/`~take`. Besides being the only order that gives the right answer, it lets the request stop scanning once the page is full — see [Limiters stop the scan early](operators.md#limiters-stop-the-scan-early).
- Skipping past the end of a collection returns an empty result, not an error.

**Offset cost.** On a plain collection — nothing filtering, sorting or projecting before the skip — `~skip(N)~take(M)` steps over the N skipped records without building them, and builds only the M it returns. A `~where` or `~orderBy` written *ahead* of the skip removes that, necessarily: after a filter the skip is counting matches, and a sort has to see everything before it can say what sits at position N. This makes the offset pages you already have cheaper; it does not make a deep offset cheap, since the request still walks N + M records either way. Details: [A skip is only cheap while nothing filters, sorts or projects before it](operators.md#a-skip-is-only-cheap-while-nothing-filters-sorts-or-projects-before-it).

**`?fields=` cancels it, and this is the one to watch.** `?offset=1000&limit=10` on its own is the cheap shape. Add `?fields=name` and it is not: the projection normalizes to a `~just(name)` placed *ahead* of the skip under the [canonical order](#query-parameter-normalization), so it is applied to all 1000 skipped records as well as the 10 you asked for. `orderby=` and filter parameters land ahead of the skip the same way. There is no query-parameter spelling that puts the projection after the skip — if you want a projected page at offset cost, write the operators yourself:

```bash
# Full cost — ~just(name) runs before the skip
GET /v1/people?fields=name&offset=1000&limit=10

# Same response, cheap — the projection is applied to the ten records returned
GET /v1/people~skip(1000)~take(10)~just(name)
```

## Cursor Pagination

Cursor pagination marks your position in a result set with an opaque token instead of a numeric offset. Because the
token encodes *where you left off* rather than *how many rows to skip*, pages stay stable when items are inserted or
removed while you are walking the collection, and page cost does not grow as you go deeper.

`limit` and `orderby` are both required on every request of a walk. The cursor is passed back as the `after` query
parameter.

### Walking a Collection

**1. First request** — send `limit` **and** `orderby`, no `after`. Both are required: with `orderby` alone the
response is the whole collection and carries no pagination headers at all, so there is nothing to walk from.

```bash
GET /v1/products?limit=50&orderby=identifiers/key
```

**2. Read the response headers:**

| Header | Description |
|--------|-------------|
| `Link` | RFC 8288 link with `rel="next"` pointing at the next page URL. Absent when no next cursor could be minted. |
| `X-Cursor-Next` | The raw opaque token for the next page. Absent when no next cursor could be minted. |
| `X-Has-More` | `true` if more pages exist, `false` on the last page. |

All three are listed in `Access-Control-Expose-Headers`, so browser clients can read them cross-origin.

**`X-Has-More: true` with no `X-Cursor-Next` is a real state, and it means the walk stops here.** It is not the last
page — more items exist — but no cursor could be minted for them. Three things cause it: the last item on the page has
no value for the sort field, so there is nothing to resume from; the next item shares that last item's sort value, and
a cursor would resume past it; or the request rendered an item the sort value cannot be read from, which is what a
path-operator projection does when it does not reach the sort field — `~just(name)` stalls under
`orderby=identifiers/key` and mints under `orderby=name`
([where the sort value comes from](#requirements-and-notes)). A page that ends on a sort value of digits only is a
fourth cause (below). A walk written as "repeat while `X-Has-More` is true"
spins on a request it cannot advance; one written as "repeat while a cursor is present" stops mid-collection and
reports success. Loop on the cursor, and read the two headers together: **a missing `X-Cursor-Next` on a page
reporting `X-Has-More: true` means stop and treat the walk as incomplete.** It is not the end of one, and retrying
will not help — nothing about the request will change.

Sorting on a field that is unique *and* always present — `identifiers/key` — avoids the first two causes, which is the
same recommendation the two requirements below make. A walk sorted on it does not stop this way, except in the rare
case of a key of digits only: change `limit` and pull again. It does not avoid the third: `~just(name)` alongside
`orderby=identifiers/key` stalls on page one. That cause is a property of what the request rendered rather than of the
field you sorted on, so the fix for it is to add a `fields=` parameter rather than to change the sort.

**A sort value of digits only can also end the walk early, with `X-Has-More: false`.** A cursor that stands on a sort
value of digits only (a key, or a text member that holds only digits) is compared as a number. With four labels titled
`111`, `222`, `alpha` and `beta`, sorted by `title` with `limit=1`: page 1 answers `111` with a cursor, and page 2
answers `222` with `X-Has-More: false` and no cursor. The two other labels are never served, and the walk reads as
complete. With `limit=2` the page that ends on `222` answers `X-Has-More: true` and no `X-Cursor-Next`; with `limit=3`
the page ends on `alpha` and has a cursor. A last value of `0222` gives no cursor either; `22x` gives one. When the
sort member can hold a value of digits only, check a walk that has ended against `~count`.

**3. Follow the cursor** — pass the `X-Cursor-Next` value as `after` (or just request the `Link` URL):

```bash
GET /v1/products?limit=50&orderby=identifiers/key&after=<token>
```

**4. Repeat** while `X-Cursor-Next` is present. `X-Has-More: false` is the normal end of the collection; a missing
cursor while `X-Has-More` is still `true` is the stalled walk described above, and should be surfaced rather than
treated as the end. Read `X-Has-More: false` as a walk over the *whole* collection only when the sort field is unique
and always present — sorting `:desc` on a field that is sometimes empty ends the walk early and still reports
completion, which is one of the two failures in this section that say nothing at all (the other is a sort value of
digits only, above).

Cursor pagination combines with the rest of the query pipeline — `~where` filters and a `:desc` sort direction work as
usual, as long as every request in the walk uses the *same* query apart from `after`. Projections compose too: a `fields=` list may
leave the sort field out, nested or not, and a projection written as a path operator has to reach it — see
[`fields` and the sort field](#requirements-and-notes) below.

### Requirements and Notes

**Sort on a field with unique values.** The cursor tracks position by sort value alone — the next page is fetched with
a strict `field > lastValue` filter, with no secondary tiebreaker — so it cannot resume *inside* a run of items that
share a value. Rather than skip that run, the walk stops: a page whose last item shares its sort value with the item
that would follow it mints no token and reports `X-Has-More: true`. On a low-cardinality member that is usually the
first page.

```bash
# Wrong: many products share a status, so the walk stops on page one
GET /v1/products?limit=50&orderby=status

# Right: identifiers/key is unique per resource
GET /v1/products?limit=50&orderby=identifiers/key
```

That is the [stalled-walk state](#walking-a-collection) above, and it is loud: treat it as an incomplete walk rather
than as the end of one, and do not retry — nothing about the request will change. `identifiers/key` is the safest
choice, and being always populated it avoids the stall for the other reason too. `name` is *not* guaranteed unique
either — the same product name can exist per currency or per store — and low-cardinality fields such as `status` are
never safe.

**Stopping costs only the pagination headers.** The page itself is untouched — same status, same items, same body — so
`limit` and `orderby` with `offset`, or `limit` on its own, keep working on any sort field, non-unique ones included.
Only the walk forward is withheld.

**Sort on a field that holds a single value.** A cursor carries your position as one value, so the sort field has to
*be* one value. A member that renders as a list, an object or a boolean is refused with a `400` on the first request,
and the `details` name the field and what it holds. A list and an object are refused by the sort itself, in every
spelling (`orderby=`, `~orderBy(…)`, with or without `limit`); a boolean is refused by the cursor:

```bash
GET /v1/products?limit=2&orderby=gtin
# 400  orderBy cannot sort key 'gtin': it resolves to a list, and a sort key has to be one value per item — sort on a scalar member of the item, or on one member of the list

GET /v1/products?limit=2&orderby=identifiers
# 400  orderBy cannot sort key 'identifiers': at least one resolved value is an object; sort values must be scalars, Numeric values, dates, null or undefined

GET /v1/product-nodes?limit=2&orderby=hidden&fields=name
# 400  Cursor pagination requires a sort field holding a single text or numeric value: 'hidden' holds a boolean
```

The object case is the one you are most likely to hit by accident: sort on `identifiers/key`, a member *inside* the
object, rather than on `identifiers` itself. The boolean example carries a `fields=` parameter deliberately: `hidden`
is outside that resource's default representation, and without a projection the request comes back `200` with
`X-Has-More: true` and no cursor — the stall described in the next requirement — rather than this error. The refusal
needs the sort value to have been resolved.

Three things about when it fires:

- **On every page, not only pages that have a successor.** A `limit` larger than the whole collection is still a
  `400`. That is deliberate — otherwise the sort field would appear to work until the collection outgrew one page.
- **The boolean refusal fires only on a request shaped as a page**, which means `orderby` together with a positive
  `limit`, including one paging by `offset` — that shape gets cursor headers too. The refusal of a list or an object
  does not depend on the shape: `~orderBy(gtin)~take(2)~just(name)` and `~orderBy(gtin)?limit=2&fields=name` are a
  `400` with the same `orderBy cannot sort key 'gtin'` text.
- **Not on an empty page.** `~where(status=__nope__)?limit=2&orderby=gtin` returns `200 []`; no item on the page has a
  value to carry, and an empty page is already a complete walk.

A field that is merely *empty* is a different answer and behaves differently — see the next requirement. "Holds a
list" and "holds nothing" are not the same problem: the first is refused outright, the second stops the walk without
erroring.

**Sort on a field that is always populated, too.** An item with no value for the sort field stalls the walk when it
lands at the end of a page, as described above — the response carries `X-Has-More: true` with no `X-Cursor-Next`,
because there is nothing to resume from. Items with no value
[sort first ascending](operators-catalog.md#orderbyselectordesc), so on a sparsely-populated member they land at the
end of the very first page and the walk never starts. Note that this is a requirement of the
*walk*, not of the sort — a sparse member sorts perfectly well on its own
([what you can sort on](operators-catalog.md#orderbyselectordesc)); it is carrying a position from one request to the
next that needs a value on every item.

**Sorting `:desc` on such a member is silent, as a sort value of digits only is, so treat it as the thing to get
right first.** Descending, the items holding no value sort last — but the resume request filters on the sort field
(`field < lastValue`), and an item that holds no value at all does not pass that filter. The walk therefore never
reaches them: it ends on the last item that *has* a value, reports `X-Has-More: false`, and is indistinguishable from
a walk over the whole collection.

```bash
# Returns 4 of the 5 stores, over 2 pages, ending X-Has-More: false. The one store with
# no organizationNumber is never returned, and nothing in the response says so.
GET /v1/stores?limit=2&orderby=organizationNumber:desc&fields=none
```

Neither the size of the loss nor the shape of the member is particular to that example. `unit` on `/v1/products` is a
string held by 100 of 156 products, and `?limit=98&orderby=unit:desc&fields=none` returns 100 items over 2 pages
ending `X-Has-More: false` — 56 records never returned, on a collection thirty times larger, reported as a completed
walk. (The `fields=` parameter is doing real work in both examples: `unit` and `organizationNumber` are outside their
resources' default representations, so without one the request stalls on the third cause above instead of reaching
this one.)

Ascending is safe from this, because those items sort *first* and are read before there is any boundary to resume
past. Sorting on a field that is unique and always present — `identifiers/key` — is what makes the difference between
a walk that tells you when it stopped and one that may not.

If you sort a walk on one of your own identifiers rather than on `identifiers/key`, a namespace that no item of the
collection holds is refused: `orderby=identifiers/com.example.Sku` when the items carry `com.example.sku` is a `400`
`Invalid sort key 'identifiers/com.example.Sku': field not found`
([details](operators-catalog.md#orderbyselectordesc)). A namespace that only some items hold sorts, and the walk then
stalls where an item without a value ends a page.

Compound sorting is not a workaround: **there is no compound sort.** `~orderBy` takes one selector, so `status,name`
is read as a single member name that no type declares, and `?orderby=status,name` fails with `details` of
`Invalid sort key 'status,name': field not found`.

**Two layers refuse it, and they do not refuse it the same way.** The operator form is rejected by the ordinary
unknown-key rule, which carries the ordinary exception: with no items to sort the check
[short-circuits](operators-catalog.md#orderbyselectordesc) and any key is accepted. The cursor layer has no such
exception — with an `after` token present the request is refused whatever the collection holds:

```bash
GET /v1/products?limit=2&orderby=status,name                         # 400 Invalid sort key 'status,name': field not found
GET /v1/products~where(status=__nope__)?limit=2&orderby=status,name  # 200 []
GET /v1/products?limit=2&orderby=status,name&after=<token>           # 400 Cursor pagination with compound sort not yet supported
GET /v1/products~where(status=__nope__)?limit=2&orderby=status,name&after=<token>   # 400 same, empty collection included
```

What decides is emptiness, not the filter — the same `~where` narrowed to the 156 products that *do* match is a `400`
again. The cost is that compound-sort support cannot be probed: a client testing for it with a filtered request, which
is the natural way to test without touching real data, gets that `200` and concludes it is supported. The `200` is not
a first page you could walk from either — it comes back `X-Has-More: false` with no `Link` and no `X-Cursor-Next`, so
there is no first page whose `Link` could point at a request that then fails.

**Sort values may contain anything — including `,`, `&`, `?`, `~`, `(` and `)`.** The token carries the last sort
value into the next request, and it is replayed as a value rather than re-read as query syntax, so a name like
`Black & Decker`, `Shirt, Blue` or `Gift Card (Variable Amount)` cannot rewrite the request it is sent with — the rest
of the query (`limit`, a filter such as `status=Active`) survives a `?` in the resumed-from value. Nothing about the
sort field's *content* constrains a walk; only its uniqueness and its presence do.

**The pagination headers require a buffered JSON response.** `Link`, `X-Cursor-Next` and `X-Has-More` are emitted only
for `application/json` without `;stream=true`. A streamed body starts before the headers could be computed, and the
line-oriented formats (`application/x-ndjson`, `text/csv`, `application/sql`) are not in a shape the header
post-processing can annotate — so neither gets them, streamed or not. This is inherent, not a bug.

An `after` token *is* still honored in every format — the response holds at most `limit` items starting after the
token — but with no next-cursor header there is nothing to continue from. **Walk the pages with buffered JSON**, then
re-request a page in the export format if you need the rows as NDJSON or CSV. See
[`features/streaming.md`](../features/streaming.md). When the format is selected by path suffix (see
[Format by path suffix](overview.md#format-by-path-suffix)) the same rule follows the suffix:
`/v1/products.json?limit=2&orderby=name` carries the headers, and `.csv`, `.ndjson` or any other non-JSON suffix does
not.

**`fields` may omit the sort field.** The API fetches the `orderby` selector internally to compute the next cursor and
removes it again before responding, so a projection that excludes it still paginates correctly and the response
contains exactly the fields you asked for:

```bash
# Paginates fine; each item comes back with status only, no name
GET /v1/products?limit=50&orderby=name&fields=status
```

Naming the sort field yourself (`fields=name,status`) changes nothing — it is already there, so nothing is added and
nothing is stripped. Nor does naming it in a *second* `fields` parameter: `fields=status&fields=name` is one
projection of both members, and `name` comes back on every item.

**A nested sort selector is no different.** Walking on `orderby=identifiers/key` places no constraint on how narrow a
`fields=` list may be — the sort value is fetched under a name of its own and removed again, so the projection never
has to reach it. `fields=name`, `fields=none`, the sort path itself, a sibling identifier and `fields=default` all mint
a cursor and walk to the end of the collection:

```bash
# Walks to completion; each item comes back with name only
GET /v1/products?limit=25&orderby=identifiers/key&fields=name
```

Three response shapes are worth knowing in advance, none of them a sign of trouble. Naming a **nested path** in
`fields=` gives you the value at the end of that path under the name of its first segment, rather than the object
containing it — so `fields=identifiers/com.example.sku` returns `"identifiers": "<your sku>"`, and
`fields=identifiers/key` returns the database key under that same name. That is how a nested projection renders
whether or not you are paginating. And `fields=default` returns `identifiers` as a **complete object**, for the reason
given under the `default` exception below.

The third only shows up once the walk is under way, so a check on page 1 will not find it: from the second page on,
a request that does not name its fields carries one member more than page 1 did — a literal `identifiers/key`
alongside the real `identifiers` object. Resuming means filtering on the sort path, the filter is a
[`~where`](operators-catalog.md#wherepredicates), and a `~where` on a nested path renders that path as a member of
its own. On `?orderby=identifiers/key` it is there under `fields=default`, under `fields=all` and with no
`fields=` at all; naming the members you want (`fields=name`, `fields=name,identifiers`, even `fields=none`) leaves
it out on every page. Name the members, and do not code against this shape.

> **A `fields=` parameter is what makes the projection irrelevant.** The sort value is fetched behind the scenes only
> when the request carries a `fields=` list — that is the one spelling the API rewrites for you. Without one you get
> whatever the rest of the request happens to render, and the cursor is minted only if the `orderby` selector can be
> read from that.
>
> So a path-operator projection behaves differently: `~just(name)` alongside `orderby=identifiers/key` returns
> `X-Has-More: true` with no `X-Cursor-Next`, and the walk never starts. There are two ways out and the cheap one is to
> add the parameter — the same request with `&fields=name` walks to the end of the collection and the response is
> unchanged. Widening the projection works too (`~just(name,identifiers)`) but costs an extra object on every item.
> Nothing about this is particular to a nested selector: with a flat one, `~just(name)` walks under `orderby=name` and
> stalls under `orderby=status`, for the same reason — you can read `name` off what it rendered and you cannot read
> `status`. And the parameter really is the whole of the difference, not a side effect of projecting differently. These
> two return the same items with the same keys and the same values, and only the second one mints:
>
> ```bash
> GET /v1/stores~just(name)?limit=2&orderby=organizationNumber              # X-Has-More: true, no cursor
> GET /v1/stores~just(name)?limit=2&orderby=organizationNumber&fields=name  # mints; identical body
> ```
>
> If you send both, `fields=` decides the response shape — `~just(name)` with `&fields=status` returns `status`, and
> `~just(name,status)` with `&fields=name` returns `name`. They are two spellings of one projection, not two that
> combine.
>
> Widening has to reach the selector's own path, not merely its value. An alias carries the value under a different
> name and still stalls (`~just(name,k:identifiers/key)`), and projecting a nested path onto its first segment leaves
> the selector with nothing to resolve through, which is a `400`
> (`~just(name,identifiers/key)` → `Invalid sort key 'identifiers/key': field not found`).

**Where the sort value comes from, in one rule.** A cursor is minted only if the `orderby` selector can be read from
the item as the request renders it. Three things can put it there: the resource's default representation; an operator
that projects it (`~just`, `~with`, even a `~where` predicate); or the API's own fetch-and-remove, which
fires **only when the request carries a `fields=` parameter**.

Read that as a description of the item that comes back, not as a checklist of what the request named:
`~simpleJust(status)` alongside `orderby=name` stalls because it removed the member the default representation had
already put there. Naming a member is not the same as adding one either — `~without(name)` alongside `orderby=name`
stalls even though `name` is in the product default representation, and `~orderBy` reads its own selector without
projecting it at all
([which operators add and which do not](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists)).

The rule covers the path-operator stall above and a second one you may have met on its own — a flat member outside the
default representation, which stalls with no projection at all:

```bash
GET /v1/stores?limit=2&orderby=organizationNumber                          # X-Has-More: true, no X-Cursor-Next
GET /v1/stores?limit=2&orderby=organizationNumber&fields=none              # mints; each item carries @type alone
GET /v1/stores~with(organizationNumber)?limit=2&orderby=organizationNumber # mints; organizationNumber is on the item
```

Those three show a cursor **appearing**, which is not the same as a walk worth running — minting says the sort value
was readable on the page you asked for, and nothing more. `organizationNumber` is not on every store, so the same
request at `limit=1` mints nothing at all: the store that comes back first has no value to resume from. The other
requirement stops the walk the same way, usually one page in. On `/v1/products`, `instanceType` is populated on every
product but holds one of a handful of values, so it fails the [uniqueness requirement](#requirements-and-notes)
above — at `limit=2` the first page's last item shares its value with the next item, and the walk stops there with
`X-Has-More: true` and no token.

**Whether such a walk finishes at all is a property of the data, not something you can tune.** A page mints a cursor
only when the next item's sort value differs from its last one's, so every page of a completed walk ends on the
boundary between two runs of equal values. A walk therefore visits at most one page per distinct value and covers at
most `limit × (number of distinct values)` items — and whether the page boundaries happen to line up with the value
boundaries is a property of where the runs fall, not one that moves in any particular direction as you change the page
size. Raising `limit` is not a fix: a page size whose boundaries align can walk the collection in full while the next
size up stops part-way. That gives you something to check before you run anything — **if `limit × distinct` is smaller
than the collection, the walk cannot finish, whatever the page size** — and nothing to check afterwards, because a
walk that could not finish says so. Minting is the first of this section's requirements, not a substitute for the
others.

**One exception: a projection built on `default`.** `fields=default` on `/v1/stores` alongside
`orderby=organizationNumber` returns `organizationNumber` as well, even though the default representation does not
cover it. Which members `default` covers is a property of the type rather than of your request, so the sort field is
added and then left in place rather than risk deleting a member you were entitled to — one extra member beats silent
data loss. Every other projection is returned exactly as requested on the first page, and on every page of a walk
whose `fields=` list names the members it wants — see the third response shape above for what the others pick up once
the walk resumes.

What gets added is the **root** of the sort selector, not the leaf. For a flat member the two are the same thing. For a
nested selector such as `identifiers/key` the root is `identifiers`, so `fields=default` comes back carrying the whole
`identifiers` object rather than the key on its own.

It is added on every record, whether or not that record has a value, so the first store back from the request above
carries `"organizationNumber": null`. The member's presence is the point; its value is that record's. Do not read the
`null` as evidence about the member itself — that shape is also
[what a member which does not exist looks like](common-gotchas.md#39-a-null-in-a-response-does-not-prove-the-field-exists).

**Other notes:**

- **`limit` is required to start a walk.** The first request emits pagination headers only when `orderby` *and* a
  positive `limit` are both present. Without `limit` the response is the whole collection — not a page, and with
  nothing to resume from. `limit=0` gets the same treatment — no pagination headers — since a zero-item page has no
  last item to mint a cursor from; it returns an empty collection rather than the whole one. On an `after` request
  `limit` falls back to 100, but there is no reason to lean on that: send the same `limit` on every request of a walk.
- **`orderby` is required with `after`.** Omitting it returns a `400` whose `details` read `Cursor pagination requires
  'orderby' to be specified`. A malformed or truncated token also returns 400, with `details` of
  `Malformed cursor token: …`. Both are ordinary error bodies — `@type` of `bad request`, framed to match your `Accept`
  header like any other error ([Error response framing](overview.md#error-response-framing)).
- **The `after` token must match the `orderby` it is sent with.** A token minted under `orderby=name` and replayed with
  `orderby=price`, or with `:desc` flipped, is a `400` — `Cursor token does not match 'orderby': the token was issued
  for 'name:asc' but the request asks for 'price:asc'`. This is worth designing around rather than discovering: the
  natural client bug is a stored token replayed after the user changed the sort control, and the alternative to the
  error is a walk that filters on one field while sorting by another.
- **Tokens longer than 4096 characters are rejected as malformed.** A cursor holds one sort value, so nothing this API
  mints comes close; a token that long did not come from a response header.
- **`offset` is ignored** when `after` is present — use one pagination style per request, not both.
- **A page holds at most `limit` items**, and exactly `limit` on every page but the last.
- **The token is opaque.** Do not parse, edit or construct it; always use the value from the response headers.
- **Cursors are stateless.** They encode a position, not a server-side session, and stay valid indefinitely as long as
  the sort field still exists.

### Repeated Query Parameters

**`orderby`, `limit`, `offset`, `after` and `format` may each be given once.** Each of them names one thing, so a
request carrying any of them twice is refused with a `400` whose `details` name the parameter and the count:

```bash
GET /v1/products?limit=2&orderby=name&orderby=status
# 400  {"@type":"bad request","error":"The request was invalid and could not be processed.",
#       "details":"Repeated query parameter 'orderby': it may be given at most once, but the request carries it 2 times"}

GET /v1/products?limit=2&orderby=name&limit=3
# 400  ... "details":"Repeated query parameter 'limit': it may be given at most once, but the request carries it 2 times"
```

The same sentence, with the name substituted, for `offset`, `after` and `format` (a single `format=` was already a
`404` for every value — [it is reserved](operators.md#query-parameter-equivalents) — and a repeat is refused before it
gets that far). The refusal does not depend on the response format, and it does not depend on the values agreeing:
`?limit=2&limit=2` is a `400` too. It fires whether or not the request is a cursor request — the rule is about reading
the query, not about the pagination headers.

**Repeated `fields` and repeated filters are fine, and still repeat.** The rule is "these five", not "do not repeat
anything". `fields` aggregates into one projection ([and keeps every member you named](#requirements-and-notes));
every other repeated name becomes a `~where` predicate of its own, and the predicates are ANDed
([query parameter equivalents](operators.md#query-parameter-equivalents)):

```bash
# Both predicates apply — nothing is both Active and Inactive
GET /v1/products?status=Active&status=Inactive&limit=2&orderby=name&fields=name
# 200  []

# The same filter twice walks normally
GET /v1/products?limit=2&orderby=name&status=Active&status=Active&fields=name
# 200  X-Has-More: true   X-Cursor-Next: …
```

A parameter carrying no `=` is not an occurrence of the reserved name. `?limit&limit=2` is a filter on a member called
`limit`, which no product has, plus a page size of 2: it answers `400` `Invalid where key 'limit': field not found`,
the refusal of any filter key that no type declares, and not the refusal of a repeated parameter.

**A malformed percent-escape is a `400` on every request.** `?limit=2&orderby=name&fields=%ZZ` answers `400` with
`details` of `Malformed query string: '%ZZ' is not a percent-escape`, byte for byte the same on a cursor request as on
a request carrying no pagination parameters at all.

**To keep in mind.** `X-Has-More: false` is a complete walk only on a sort field that is unique and always
present and holds no value of digits only; `X-Has-More: true` with no `X-Cursor-Next` means the walk cannot continue on this sort field, not that it is
done ([the stalled-walk state](#walking-a-collection)); and a descending sort over a sometimes-empty field drops the
items holding no value and still reports completion
([gotcha 26](common-gotchas.md#26-cursor-pagination-stops-early-on-a-non-unique-sort-field)).

## Resuming From the Last Sort Key (Without a Cursor Token)

Cursor pagination is query-parameter based. When you are working with the operator pipeline instead, you can get the
same "no growing offsets" effect by filtering on the last value you saw:

```bash
# First page
GET /v1/products~orderBy(identifiers/key)~take(200)

# Next page: use the last key from the previous page
GET /v1/products~where(identifiers/key>8f2c41d09b7e4a6f8c3d5e1a2b4c6d7e)~orderBy(identifiers/key)~take(200)
```

This pattern avoids growing offsets and keeps scans fast. Resume on a field that is unique, as `identifiers/key` is.
A `timestamp` is not: elements written in one request share it, and `~where(timestamp<last)` skips every element
that carries the last value and was not on the page. For a walk by time, read
`/after/{timestamp}` ([below](#time-relative-endpoints)) and page it on `identifiers/key`, as
[Pulling Changes Without Losing Any](../guide/pulling-changes.md) does.

## Time-Relative Endpoints

**For time-window reads, these are the recommended endpoints — use them in preference to `~where(timestamp...)` whenever the query has no non-time predicate.**

Several collections expose convenience endpoints for time-based filtering that simplify cursor-style pagination. The pattern is `/v1/{collection}/{before|after}[(create|modify)]/{timestamp}` and is supported on `trade-orders`, `trade-relationships`, `payment-orders`, `shipment-orders`, `deliveries`, `returns`, `stock-counts`, `receipts`, `x-reports`, `z-reports`, and the record and slip collections (`trade-records`, `payment-records`, `shipment-records`, `picking-orders`, `picking-records`, `pos-slips`, `pos-audit-events`, `stock-adjustments`, `stock-transactions`, `stock-transfers`, `stock-transfer-records`, `stock-count-records`, `stock-revaluations`, `cash-float-slips`, `cash-transfers`, `message-deliveries`, `notification-skipped-events`, `wallet-liability-records`). See [Operators → Time-relative queries](operators.md#time-relative-queries-before-and-after) for the full list, the supported modes per collection, and the optional `(create)`/`(modify)` qualifier.

The receipts examples below use the same shape as every other supported collection.

```bash
# Get all receipts after a specific timestamp
GET /v1/receipts/after/2025-02-01T00:00:00.000Z~take(200)

# Get all receipts before a specific timestamp
GET /v1/receipts/before/2025-02-01T00:00:00.000Z~take(200)
```

`/after/{timestamp}` answers the items after the time and `/before/{timestamp}` the items before it. Do not build on what happens to an item stamped exactly at the time, or within a few milliseconds of it: the boundary is not the same on every collection. Pull from a little before the last time seen, and drop repeats by `identifiers/key`.

**Paging through a time window** (works for any supported collection — receipts shown). Page with `limit` and `orderby`, sorted on `identifiers/key`, and follow the cursor. The `/after/` *path segment* is unrelated to the `after` *query parameter* of [cursor pagination](#cursor-pagination), which carries the token:

```bash
# First page
GET /v1/receipts/after/2025-01-01T00:00:00.000Z?orderby=identifiers/key&limit=100
# → 200, X-Cursor-Next: <token>, X-Has-More: true while the window holds more than 100
#   (a window that fits in one page answers X-Has-More: false and no X-Cursor-Next)

# Next page: the same request with the token
GET /v1/receipts/after/2025-01-01T00:00:00.000Z?orderby=identifiers/key&limit=100&after=<token>
# → continue until X-Has-More: false
```

The same walk applies to the other collections: substitute `/v1/trade-orders/after/...`, `/v1/payment-orders/after/...`, and so on. Do not page by moving the time in the path to the last timestamp read: the records that share that timestamp and did not fit in the page are then in neither page. A window that lies in the past is walked the same way.

**A live pull needs an overlap.** A pull that follows the collection as it grows loses records when it resumes from the last time it saw: the timestamp a record carries is the start of the transaction that wrote it, and the record becomes readable only after that transaction has committed, so a record can appear behind the point the pull has already passed. Keep the start time of each pull, ask from the last start minus a margin that covers the server's longest transaction (60 s is a safe default), page the window with `?orderby=identifiers/key&limit=100` and `X-Cursor-Next`, and deduplicate by `identifiers/key`. A walk sorted on `timestamp` stops where several elements share a timestamp (`X-Has-More: true` and no `X-Cursor-Next`); `identifiers/key` is unique, so a walk sorted on it does not. See [Operators → Polling efficiently](operators.md#polling-efficiently), and [Pulling Changes Without Losing Any](../guide/pulling-changes.md) for the loop request by request.

A time that does not parse answers `200 null` (`GET /v1/receipts/after/not-a-time`), not an error. A mode the collection does not accept answers `404` with `details` naming the modes it has (`Supported modes: create`), and a collection without the routes answers a plain `404`. `/v1/trade-records/after(modify)/…` and `before(modify)` answer the plain `404` too, without `details`.

## Every Key at Once: `/keys`

Every top-level collection answers `GET /v1/{collection}/keys` with a JSON array of the database keys of all its objects — "The database keys of all product objects in the set." — in the same order as the listing, so it agrees with `/count` and with `GET /v1/{collection}`, and every key resolves back as `GET /v1/{collection}/{key}`.

```bash
GET /v1/products/keys
→ ["551c2a7cf0d570810526609b70b35195", "0a93a8c1514322b856a3bf829ced0496", …]

GET /v1/products/keys/count         # the same number as /v1/products/count
GET /v1/products/keys~take(100)     # an ordinary array: ~take, ~skip, /0, /-1, ~count all work
```

- It is the cheap way to sweep a whole collection for reconciliation — a key list is a fraction of the cost of `~just(identifiers)` over the same records. Page the keys with `~skip`/`~take`, then read the records you need by key.
- **It lists the whole collection only.** After an operator it answers `200 null`, like `/count` does (`/v1/receipts~take(3)/keys` → `null`); for the keys of a filtered subset use `~where(…)~just(identifiers)`.
- Reachable exactly where `/count` is — the collection's own read scope — and `404` elsewhere. Read-only: `PUT` answers `204` and writes nothing, `PATCH`/`POST` are `400`.
- Member arrays that are collections in their own right have it too (`/v1/seasons/{id}/subperiods/keys`); ordinary member arrays (`/v1/products/{id}/categories/keys`) and the `before`/`after` windows do not (`404`).
- `Accept: application/x-ndjson` gives one quoted key per line; `text/csv` is not available for an array of plain values.

## Performance Tips for Large Exports

- Favor smaller, consistent page sizes (e.g., 100–500 items) and iterate until the last page is smaller than your page size.
- Prefer date-window filtering (`timestamp` ranges) over very large offsets. An unfiltered, unsorted `~skip(N)` steps over the skipped records cheaply, but it still steps over N of them — a deep offset is still proportional to its depth ([details](operators.md#a-skip-is-only-cheap-while-nothing-filters-sorts-or-projects-before-it)).
- **Filter before you limit.** `~where(...)~take(N)` stops scanning at the Nth match; `~take(N)~where(...)` truncates first and then filters, which is both slower to reason about and usually empty. An `~orderBy` between the two removes the benefit, because the sort must read every row first ([details](operators.md#limiters-stop-the-scan-early)).
- Sort by an indexed, unique-ish field (timestamps or identifiers) to keep page boundaries stable.
- **Prefer a cursor over deep offsets** when exporting a whole collection: `?limit=500&orderby=identifiers/key` and then
  follow `X-Cursor-Next`. Remember that `limit` is required on every request of the walk, that the sort field must be
  unique *and* always populated, and that the walk has to be buffered JSON — a streamed response, or any NDJSON/CSV/SQL
  response, never returns the cursor headers ([details](#cursor-pagination)).
- **Use `/after/{timestamp}` and `/before/{timestamp}` for any time-sliced export** — they are the recommended pattern on every collection that supports them ([list](operators.md#time-relative-queries-before-and-after)). They use the collection's time index, stay linear in returned rows, and produce stable cursor boundaries between pages. `~where(timestamp>...)` works but is a predicate scan that gets slower as page offsets grow; reach for it only when you need to combine the time filter with a non-time condition.

## Copy-Paste Recipes

```bash
# Full catalog sync (operators)
GET /v1/products~orderBy(name)~skip(0)~take(500)
GET /v1/products~orderBy(name)~skip(500)~take(500)
GET /v1/products~orderBy(name)~skip(1000)~take(500)

# Lightweight listing (query params)
GET /v1/people?orderby=name&limit=100&offset=0
GET /v1/people?orderby=name&limit=100&offset=100

# Time-sliced export (operators + date window)
GET /v1/trade-orders~where(timestamp>=2025-01-01)~where(timestamp<2025-02-01)~orderBy(timestamp:desc)~take(200)
GET /v1/trade-orders~where(timestamp>=2025-01-01)~where(timestamp<2025-02-01)~orderBy(timestamp:desc)~skip(200)~take(200)

# Full catalog sync (cursor) — buffered requests only; repeat while X-Cursor-Next is present.
# Send the same limit every time; X-Has-More: true with no cursor means the walk stalled.
GET /v1/products?limit=500&orderby=identifiers/key
GET /v1/products?limit=500&orderby=identifiers/key&after=<X-Cursor-Next from the previous response>
```
