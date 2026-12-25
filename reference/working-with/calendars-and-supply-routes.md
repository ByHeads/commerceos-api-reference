# Working with Calendars and Supply Routes

This page covers the schedule side of purchasing: the **time zone** an agent keeps its days in, **calendars** that say which days and hours are open, and **supply routes** that turn four calendars and a transit time into the moments an order can be placed and the moments its goods arrive.

---

## Table of Contents

1. [Overview](#overview)
2. [Scopes](#scopes)
3. [Time Zones](#time-zones)
4. [Calendars](#calendars)
5. [Supply Routes](#supply-routes)
6. [Endpoint Matrix](#endpoint-matrix)
7. [Pitfalls](#pitfalls)
8. [Related Guides](#related-guides)

---

## Overview

| Resource | What it holds |
|---|---|
| **Time zone** (`/v1/time-zones`) | A zone of the [IANA time zone database](https://www.iana.org/time-zones), such as `Europe/Stockholm`. An agent names one in `timeZone` |
| **Calendar** (`/v1/calendars`) | A set of civil days and hours, built from ordered rules that include, exclude or replace. A calendar has no time zone of its own: its use gives it one |
| **Calendar rule** (`<calendar>/rules`, `/v1/calendar-rules`) | One step of a calendar: a date pattern, another calendar, date bounds and daily hours |
| **Supply route** (`/v1/supply-routes`) | How goods get from a `sender` to a `receiver`: a calendar for each of four stages, a `transitTime`, and the computed `cycles` and stage windows |

**Key characteristics:**

- A calendar says nothing about what it is for. "Their use determines what inclusion means, such as opening hours or days on which ordering is possible."
- Three reads are computed on each request over the 60 days ahead: a calendar's `intervals`, a route's `cycles` and a route's four window lists. Each has a member beside it that says why nothing could be computed.
- The three reads use three clocks. A calendar's `intervals` are civil time without a zone, from 00:00 of today's date in UTC. A route's `cycles` and windows are instants in UTC, from the moment of the read. The days of an [order proposal](replenishment.md#order-proposals) are dates at the store.
- A reference outside the key's scopes reads `null`, and a write that names one answers `200` and stores nothing. See [Scopes](#scopes).

---

## Scopes

| Collection | Reads under | Writes under |
|---|---|---|
| `/v1/time-zones`, and `timeZone` on an agent | `geo:write` | `geo:write` |
| `/v1/calendars`, `/v1/calendar-rules` | `calendars:write` | `calendars:write` |
| `/v1/supply-routes` | `logistics:read`, `logistics:write` | `logistics:write` |

`write:api` carries all three write scopes. `read:api` carries none of the three rows: under it `/v1/time-zones`, `/v1/calendars` and `/v1/supply-routes` are each a `404`.

**Time zones have no read scope.** `/v1/time-zones` is a `404` under `geo:read`, and an agent's `timeZone` reads `null` unless the key holds `geo:write` beside the scope that reaches the agent:

| Scope set | `GET /v1/stores/{id}~just(timeZone)` |
|---|---|
| `org:read` + `geo:read` | `{"@type": "store", "timeZone": null}` |
| `read:api` | `{"@type": "store", "timeZone": null}` |
| `supply-chains:write` | `{"@type": "store", "timeZone": null}` |
| `org:read` + `geo:write` | the zone |

A key that only reads does not read a store's zone. A write follows the same rule: under `supply-chains:write` alone, `PATCH /v1/stores/{id} {"timeZone": {…}}` answers `200` and the zone is unchanged. Writing `null` needs no `geo:write`.

**Calendars have no read scope either.** `calendars:write` reads and writes them, and there is no `calendars:read`. `/v1/calendars` is a `404` under `read:api`, `logistics:read`, `logistics:write` and `supply-chains:write`.

**A supply route's references follow the scopes of what they refer to.** Under `logistics:read` or `logistics:write` alone a route reads its own values and nothing it refers to:

```json
GET /v1/supply-routes/com.example.routeId=main          (logistics:read alone)
200
{ "@type": "supply route", "identifiers": { … }, "name": "Supplier AB to Store 1", "products": [],
  "fromDate": "2026-01-01", "untilDate": "2028-01-01", "maxSafetyDays": 14, "transitTime": "P2D" }
```

| Member | Reads with |
|---|---|
| `orderingCalendar`, `sendingCalendar`, `transitCalendar`, `receivingCalendar` | `calendars:write` beside the logistics scope |
| `sender`, `receiver`, `carrier` | a scope that reaches agents beside it: `supply-chains:read` or `suppliers:read`. With `org:read`, only the agents of the key's own organization |
| `cycles`, the four window lists, `cyclesUnavailable`, `windowsUnavailable` | `logistics:read` alone |

Writes follow the same rule. Under `logistics:write` alone, a `PATCH` that names a calendar or a `sender` answers `200` and stores neither; `transitTime`, `maxSafetyDays` and the dates in the same request are stored. Read the route back with a `GET` after a write whose scope you are unsure of. The answer of a `PATCH` of a route carries the `cycles` and the `cyclesUnavailable` of the route as it was before the write, beside the new value of the member written.

**The scope set for an integration that maintains schedules** is `calendars:write`, `logistics:write`, `geo:write` and a scope that reaches the agents it names.

---

## Time Zones

A time zone has `identifiers` only, and its identifier is `tzId`. A `name` sent with it is ignored.

```json
POST /v1/time-zones
[{ "identifiers": { "tzId": "Europe/Stockholm" } }]
```

Response `200`:

```json
[{ "@type": "time zone",
   "identifiers": { "@type": "time zone identifiers", "key": "<key>", "tzId": "Europe/Stockholm" } }]
```

- A zone that is not stored is created the first time a write names it by `tzId`, at the collection or in an agent's `timeZone`. A second `POST` of the same `tzId` answers the same zone.
- A zone is addressed as `tzId=<id>` with the slash encoded, or as `key=<key>`: `GET /v1/time-zones/tzId=Europe%2FStockholm`, `GET /v1/time-zones/key=<key>`.
- A zone cannot be removed: `DELETE /v1/time-zones/tzId=Europe%2FHelsinki` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the zone stays.

### An agent's `timeZone`

Every agent type has `timeZone`: "The time zone in which the agent keeps its business calendar. Reads the nearest owning organization's zone when not set on the agent itself; writes always set the agent's own zone." It is not part of a plain `GET`: ask with `~with(timeZone)`.

```json
PATCH /v1/stores/com.example.storeId=STORE-1
{ "timeZone": { "identifiers": { "tzId": "Europe/Stockholm" } } }

GET /v1/stores/com.example.storeId=STORE-1~just(timeZone)
200
{ "@type": "store",
  "timeZone": { "@type": "time zone",
                "identifiers": { "@type": "time zone identifiers", "key": "<key>", "tzId": "Europe/Stockholm" } } }
```

A store without a zone of its own reads its company's. With `Europe/London` on the company:

| Request on the store | `timeZone` reads |
|---|---|
| none | `Europe/London` |
| `PATCH {"timeZone": {"identifiers": {"tzId": "Europe/Dublin"}}}` | `Europe/Dublin` |
| `PATCH {"timeZone": null}` | `Europe/London` again |

The zone is what the dates of this area are read in: a route's cycles and windows (the sender's and the receiver's zone, UTC for an agent without one), the days of an order proposal (the store's), a replenishment rule's `validFrom` ("at the site") and an order rule's `validFrom` ("in the buyer's time zone").

### Refusals

| Request | Answer |
|---|---|
| `POST /v1/time-zones [{"identifiers": {"tzId": "Mars/Olympus"}}]` | `400` `failed coercion`, path `:0/identifiers/tzId`, target type `tz id`, `The input value was not a valid tz id` |
| `PATCH <agent> {"timeZone": "Europe/Stockholm"}` | `400` `failed coercion`, path `/timeZone`, `The input value was not a valid time zone`. The member takes a reference, not a string |
| `PATCH <agent> {"timeZone": {"identifiers": {"tzId": "Mars/Olympus"}}}` | `400` `failed coercion`, path `/timeZone/identifiers/tzId`, `The input value was not a valid tz id` |

---

## Calendars

"A calendar defining a set of civil days and hours through ordered inclusion, exclusion, and replacement calendar rules. Calendars can reference other calendars."

| Member | Type | Description |
|---|---|---|
| `identifiers` | identifiers | Database key and namespaced external identifiers |
| `name` | string | The calendar's name |
| `rules` | calendar rule[] | "Rules in ascending position order; later rules can override earlier ones." |
| `owner` | agent | "The organization node the calendar belongs to. Defaults to the caller's node when the calendar is created. The back office lists and offers a calendar only at the node that owns it." Not in a plain `GET`: `~with(owner)` |
| `intervals` | calendar interval[], read-only | "The civil days and hours the calendar includes over the 60 days from today, sorted and merged where they touch. Empty when the rules cannot be evaluated; intervalsUnavailable then says why." Not in a plain `GET`: `~with(intervals)` |
| `intervalsUnavailable` | string, read-only | "Why the calendar's rules cannot be evaluated, such as two rules at one position; null otherwise." Not in a plain `GET` |

### Calendar Rules

"A named inclusion, exclusion, or replacement using a referenced calendar, a local date pattern, or their intersection. Optional date bounds and daily hours further restrict the selection. Without constraints, the rule selects all civil time."

| Member | Type | Description |
|---|---|---|
| `identifiers` | identifiers | "Stable identifiers for this rule within its owning calendar." |
| `name` | string | "The rule's name, such as Regular Hours or Lunch Break." |
| `position` | number | "Application order, ascending. Must be finite and distinct within the calendar. New rules append when omitted." |
| `operation` | `"Include"` \| `"Exclude"` \| `"Replace"` | "Include adds the selected days or hours; Exclude removes them. Replace excludes the selected whole days, then includes the specified hours (or whole days if omitted). The reference and date restrictions apply to both steps. Defaults to Include for new rules." |
| `reference` | calendar | "A calendar whose membership contributes to the rule. Null removes this restriction." |
| `pattern` | date pattern | "An optional local restriction, intersected with the referenced calendar when both are present. Null removes this restriction." |
| `fromDate` | string | "Inclusive lower bound on the resulting ISO starting date, YYYY-MM-DD, after any pattern offset." |
| `untilDate` | string | "Exclusive upper bound on ISO starting dates. Overnight hours from an admitted date may extend beyond it." |
| `startTime` | string | "Inclusive start as HH:MM[:SS]. Omit or clear both times for whole days." |
| `endTime` | string | "Exclusive end as HH:MM[:SS]. Earlier than startTime means the next date; 00:00 means midnight. Supply both distinct endpoints or neither." |

What a rule selects is the intersection of its `reference`, its `pattern`, its date bounds and its hours. A rule with a `reference` alone gives that calendar's days and hours.

### Date Patterns

A pattern is created inside its rule and needs an `@type`. Patterns have no collection of their own.

| `@type` | Members | What it matches |
|---|---|---|
| `gregorian date pattern`, `julian date pattern` | `months`, `weekdays`, `daysOfMonth`, `weekdayPosition`, `weekPeriod`, `anchorMonday` | A recurrence. "Constraints intersect; values within each set are alternatives. Empty constraints are unrestricted, and nonexistent dates never match." |
| `easter date pattern` | `convention`: `"Gregorian"` or `"Julian"` | "Easter Sunday under an explicit ecclesiastical convention." |
| `offset date pattern` | `source` (a pattern), `days` (a signed whole number) | "A source pattern's ISO dates shifted by a signed number of days." Good Friday is Easter with `days: -2` |

The members of a Gregorian or Julian pattern:

| Member | Type | Description |
|---|---|---|
| `months` | string[] | "Matching month names, interpreted in the subtype's calendar. An empty array means every month." `January` to `December` |
| `weekdays` | string[] | "Matching weekdays. An empty array means every weekday." `Monday` to `Sunday`. They read back in alphabetical order, whatever order was sent |
| `daysOfMonth` | number[] | "Matching days of the month, integers 1–31. An empty array means every day." |
| `weekdayPosition` | number | "Weekday occurrence within the entire month: 1–5 or -1–-5. Requires exactly one weekday. Other constraints do not renumber occurrences." |
| `weekPeriod` | number | "Positive integer active-week cycle length. Null or 1 means every week." |
| `anchorMonday` | string | "ISO date YYYY-MM-DD of a Monday in an active week. Required for weekPeriod greater than 1. Aligns the cycle in both directions without setting a lower date bound." |

Five more pattern types are stored and not evaluated: `chinese date pattern`, `hebrew date pattern`, `tabular islamic date pattern`, `umm al-qura date pattern` and `solar term date pattern`. A calendar with a rule of one of them reads no intervals, and `intervalsUnavailable` names the pattern as unsupported.

### Creating a Calendar

Store hours on weekdays, closed for lunch, shorter hours on Christmas Eve, closed on Good Friday:

```json
POST /v1/calendars
[{
  "identifiers": { "com.example.calendarId": "store-hours" }, "name": "Store hours",
  "rules": [
    { "identifiers": { "com.example.ruleId": "weekdays" }, "name": "Weekdays",
      "pattern": { "@type": "gregorian date pattern", "weekdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] },
      "startTime": "08:00", "endTime": "16:00" },
    { "identifiers": { "com.example.ruleId": "lunch" }, "name": "Lunch", "operation": "Exclude",
      "pattern": { "@type": "gregorian date pattern", "weekdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] },
      "startTime": "12:00", "endTime": "13:00" },
    { "identifiers": { "com.example.ruleId": "xmas-eve" }, "name": "Christmas Eve", "operation": "Replace",
      "pattern": { "@type": "gregorian date pattern", "months": ["December"], "daysOfMonth": [24] },
      "startTime": "09:00", "endTime": "13:00" },
    { "identifiers": { "com.example.ruleId": "good-friday" }, "name": "Good Friday", "operation": "Exclude",
      "pattern": { "@type": "offset date pattern", "source": { "@type": "easter date pattern", "convention": "Gregorian" }, "days": -2 } }
  ]
}]
```

Response `200`, the calendar as a plain `GET` reads it:

```json
[{ "@type": "calendar", "identifiers": { …, "com.example.calendarId": "store-hours" }, "name": "Store hours",
   "rules": [
     { "@type": "calendar rule", "identifiers": { …, "com.example.ruleId": "weekdays" }, "name": "Weekdays",
       "position": 1, "operation": "Include",
       "pattern": { "@type": "gregorian date pattern", "identifiers": { … }, "months": [],
                    "weekdays": ["Friday", "Monday", "Thursday", "Tuesday", "Wednesday"], "daysOfMonth": [] },
       "startTime": "08:00", "endTime": "16:00" },
     { …, "name": "Lunch", "position": 2, "operation": "Exclude", …, "startTime": "12:00", "endTime": "13:00" },
     { …, "name": "Christmas Eve", "position": 3, "operation": "Replace",
       "pattern": { "@type": "gregorian date pattern", …, "months": ["December"], "weekdays": [], "daysOfMonth": [24] },
       "startTime": "09:00", "endTime": "13:00" },
     { …, "name": "Good Friday", "position": 4, "operation": "Exclude",
       "pattern": { "@type": "offset date pattern",
                    "source": { "@type": "easter date pattern", "identifiers": { … }, "convention": "Gregorian" }, "days": -2 } }
   ] }]
```

Rules sent without a `position` get 1, 2, 3, 4 in the order of the body, and `operation` defaults to `Include`.

A calendar can build on another. This one takes the store hours and adds Saturdays:

```json
POST /v1/calendars
[{ "identifiers": { "com.example.calendarId": "store-hours-saturdays" }, "name": "Store hours with Saturdays",
   "rules": [
     { "name": "As the store", "reference": { "identifiers": { "com.example.calendarId": "store-hours" } } },
     { "name": "Saturdays", "pattern": { "@type": "gregorian date pattern", "weekdays": ["Saturday"] },
       "startTime": "10:00", "endTime": "14:00" }
   ] }]
```

Response `200`; the first rule reads back with the referenced calendar embedded whole in `reference`.

### Previewing a Calendar: `intervals`

```json
GET /v1/calendars/com.example.calendarId=store-hours~just(intervals,intervalsUnavailable)
```

Response `200`, read on Tuesday 22 December 2026. The list holds 87 intervals; these are the first seven:

```jsonc
{ "@type": "calendar",
  "intervals": [
    { "@type": "calendar interval", "start": "2026-12-22T08:00", "end": "2026-12-22T12:00" },
    { "@type": "calendar interval", "start": "2026-12-22T13:00", "end": "2026-12-22T16:00" },
    { "@type": "calendar interval", "start": "2026-12-23T08:00", "end": "2026-12-23T12:00" },
    { "@type": "calendar interval", "start": "2026-12-23T13:00", "end": "2026-12-23T16:00" },
    { "@type": "calendar interval", "start": "2026-12-24T09:00", "end": "2026-12-24T13:00" },
    { "@type": "calendar interval", "start": "2026-12-25T08:00", "end": "2026-12-25T12:00" },
    { "@type": "calendar interval", "start": "2026-12-25T13:00", "end": "2026-12-25T16:00" },
    …
  ],
  "intervalsUnavailable": null }
```

- An interval is civil time without a zone, `YYYY-MM-DDTHH:MM`, and `end` is exclusive.
- The lunch hour splits each weekday in two. On 24 December the `Replace` rule removes the whole day and puts back 09:00 to 13:00, with no lunch break: a later rule overrides an earlier one.
- The span starts at today's date at 00:00 and is not cut at the moment of the read: a read at 10:00 still lists that day's 08:00 interval. Today is the date in UTC, whatever the zone of the calendar's owner: read at 23:00 UTC on 22 December, which is 00:00 on the 23rd in Stockholm, the calendar of a store in `Europe/Stockholm` still starts at `2026-12-22T00:00`. A calendar whose one rule has no constraint reads a single interval of 60 days.
- `GET <calendar>/intervals~count` answers the number of intervals.
- A calendar without rules includes nothing: `intervals` is `[]` and `intervalsUnavailable` is `null`.

When the rules cannot be evaluated, `intervals` is `[]` and `intervalsUnavailable` says why. Two rules at one position are accepted by the write and read:

```json
{ "@type": "calendar", "intervals": [],
  "intervalsUnavailable": "Rule positions must be finite and distinct within a calendar" }
```

### The Owner

A calendar made by a key bound to a company is owned by the company, and one made by a key bound to a store by the store. Filter by owner with `~where(owner/identifiers/com.example.storeId=STORE-1)~just(identifiers,name)`; the calendars without one are `~where(owner=null)`.

Under `calendars:write` alone a caller names as owner only an agent of its own organization: a key at the company names a store under it. A key at a store that names its company or another store gets `400` `Found no matching 'agent' using this index. Check identifiers.` The scope opens no agent collection.

### Changing and Deleting

| Request | Answer |
|---|---|
| `POST <calendar>/rules [{…}]` | `200`, the new rule appended at the next position |
| `PATCH /v1/calendar-rules/{id} {"position": 2}` | `200`, the rule |
| `DELETE /v1/calendar-rules/{id}`, `DELETE <calendar>/rules/{id}` | `200` `{"deletedCount": 1, "info": "Deleted 1 items"}` |
| `PATCH <calendar>/rules {"remove": [{"identifiers": {…}}]}` | `200`. The rule is removed, not detached: a `GET` of it at `/v1/calendar-rules/{id}` then answers `200` `null` |
| `DELETE /v1/calendars/{id}` | `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`. The calendar and its rules are removed; a `GET` of it then answers `200` `null` |
| `DELETE /v1/calendars/{id}` for a calendar that is not there | `200` with no body |

`/v1/calendar-rules` reads, changes and deletes the rules of every calendar. It does not create one.

### Refusals

| Request | Answer |
|---|---|
| `POST /v1/calendar-rules` | `400` `Create calendar rules under a calendar's rules collection.` |
| A pattern without `@type`, or with `"@type": "date pattern"` | `400` `Creating a date pattern requires @type naming a concrete date pattern subtype.` |
| A pattern whose `@type` names another type, or no type at all | `400` `bad request`: `Invalid type annotation 'calendar'. Type is not assignable to parent relation return type 'date pattern'` for a type that exists, `The provided type key 'lunar date pattern' is not defined in the current type schema` for a name that is no type |
| A rule of another calendar posted to a calendar's `rules` | `400` `The rule belongs to another calendar.` |
| `"operation": "Sometimes"` | `400` `failed coercion`, path `:0/operation` |
| A weekday that is not one, such as `"Funday"` | `400` `bad request`; `details` lists the seven weekday names |
| `DELETE` of a calendar that a supply route names, or that a rule of another calendar references | `409` `state conflict`, `The calendar is referenced by a calendar rule or a supply route and cannot be deleted.` |

---

## Supply Routes

A supply route says how goods get from one agent to another and when. A plain `GET` holds `identifiers`, `name` and `products`, and each of `sender`, `receiver`, `carrier`, the four calendars (embedded whole, with their rules), `fromDate`, `untilDate`, `maxSafetyDays` and `transitTime` that has a value. A member without a value is left out of a plain `GET` and reads `null` when it is asked for by name.

| Member | Type | Description |
|---|---|---|
| `sender` | agent | "The sending agent of this route; may designate a group of agents" |
| `receiver` | agent | "The receiving agent of this route; may designate a group of agents" |
| `carrier` | agent | "The carrier responsible for transportation" |
| `products` | product node[] | The products the route carries |
| `orderingCalendar` | calendar | "When orders can be accepted; unassigned means unrestricted" |
| `sendingCalendar` | calendar | "When goods can be sent; unassigned means unrestricted" |
| `transitCalendar` | calendar | "When transit time accumulates; unassigned means unrestricted" |
| `receivingCalendar` | calendar | "When arriving goods can be received; unassigned means unrestricted" |
| `transitTime` | duration | "Required for scheduling: an ISO duration in weeks, days, hours, minutes and seconds. A day ends at the same time of day on the next date the transit calendar includes, hours elapse within the calendar; PT0S explicitly means zero" |
| `fromDate` | string | "First date on which this route is eligible for selection, in the sender time zone (YYYY-MM-DD). Independent of recurring ordering availability" |
| `untilDate` | string | "Exclusive end date of route eligibility, in the sender time zone (YYYY-MM-DD). An expired route is skipped during selection; a closed ordering calendar instead delays acceptance" |
| `maxSafetyDays` | number | "Warn on an order proposal when the stock would cover more calendar days than this past the next delivery after the proposal's; 0 warns at the first day covered past it, absent never warns." |
| `cycles` | supply route cycle[], read-only | "The route's cycles over the 60 days from now: each receipt from now on, with the order moment that makes it. Empty when the route cannot be scheduled; cyclesUnavailable then says why." Not in a plain `GET` |
| `cyclesUnavailable` | string, read-only | "Why no cycles can be computed, such as a missing transit time; null otherwise." Not in a plain `GET` |
| `orderingWindows`, `sendingWindows`, `transitWindows`, `receivingWindows` | supply route window[], read-only | When the stage's calendar is open over the 60 days from now. "One window for the whole span when no calendar is assigned." Not in a plain `GET` |
| `windowsUnavailable` | string, read-only | "Why a stage's windows cannot be computed, one line per stage as <stage>: <reason>; null otherwise." Not in a plain `GET` |

A route has one `sender` and one `receiver`, and its schedule is the four calendars with `transitTime`. A client written for other members of a route: see [Upgrading → Supply routes, calendars and time zones](../upgrading-to-26-2-7.md#c1-supply-routes-calendars-and-time-zones).

### Creating a Route

```json
POST /v1/supply-routes
[{
  "identifiers": { "com.example.routeId": "main" }, "name": "Supplier AB to Store 1",
  "sender":   { "identifiers": { "com.example.companyId": "SUPPLIER" } },
  "receiver": { "identifiers": { "com.example.storeId": "STORE-1" } },
  "carrier":  { "identifiers": { "com.example.companyId": "CARRIER" } },
  "orderingCalendar":  { "identifiers": { "com.example.calendarId": "order-days" } },
  "sendingCalendar":   { "identifiers": { "com.example.calendarId": "working" } },
  "transitCalendar":   { "identifiers": { "com.example.calendarId": "transit-days" } },
  "receivingCalendar": { "identifiers": { "com.example.calendarId": "working" } },
  "transitTime": "P2D", "fromDate": "2026-01-01", "untilDate": "2028-01-01", "maxSafetyDays": 14
}]
```

Response `200`: the route with each agent and each calendar embedded.

The three calendars of the example: `order-days` is open on Mondays and Thursdays from 06:00 to 12:00, `working` on weekdays from 08:00 to 16:00, and `transit-days` on weekdays, whole days. The supplier's `timeZone` is `Europe/Helsinki` and the store's is `Europe/Stockholm`.

### The Schedule: `cycles`

```json
GET /v1/supply-routes/com.example.routeId=main~just(cycles,cyclesUnavailable)
```

Response `200`, read on Tuesday 22 December 2026 at 01:26 UTC. The list holds 18 cycles; these are the first four:

```jsonc
{ "@type": "supply route",
  "cycles": [
    { "@type": "supply route cycle", "orderingAt": "2026-12-21T04:00:00.000Z", "receivingAt": "2026-12-23T07:00:00.000Z" },
    { "@type": "supply route cycle", "orderingAt": "2026-12-24T04:00:00.000Z", "receivingAt": "2026-12-28T07:00:00.000Z" },
    { "@type": "supply route cycle", "orderingAt": "2026-12-28T04:00:00.000Z", "receivingAt": "2026-12-30T07:00:00.000Z" },
    { "@type": "supply route cycle", "orderingAt": "2026-12-31T04:00:00.000Z", "receivingAt": "2027-01-04T07:00:00.000Z" },
    …
  ],
  "cyclesUnavailable": null }
```

| Member | Description |
|---|---|
| `orderingAt` | "When the route accepts an order placed at the start of the last day, in the sender's time zone, that makes this receipt" |
| `receivingAt` | "When the receiver has the goods" |

- Both are instants in UTC. Ordering opens at 06:00 in Helsinki, which is `04:00Z` in winter. Receiving opens at 08:00 in Stockholm, which is `07:00Z`.
- Monday's order is there on Wednesday. Thursday's order is there on Monday: the transit calendar leaves out the weekend, so Saturday and Sunday add no transit day.
- A cycle lists while its receipt is ahead, so the first cycle's `orderingAt` can be in the past, as here.
- `GET <route>/cycles~count` answers the number of cycles, and `GET <route>/cycles/0` the first one.

What cannot be scheduled reads no cycles and says why:

| The route | `cycles` | `cyclesUnavailable` |
|---|---|---|
| no `transitTime` | `[]` | `Scheduling requires one explicit transit time.` |
| `"transitTime": "P1M"` | `[]` | `Transit time supports weeks, days, hours, minutes and seconds only.` |

`P1M` and `P1Y` are stored by the write and cannot be scheduled. `P2W`, `PT36H` and `P1DT12H` can.

### The Stage Windows

The four window lists say when each stage's calendar is open over the same 60 days, as UTC instants. Ordering, sending and transit hours are on the sender's clock, receiving hours on the receiver's; an agent without a time zone counts as UTC.

```json
GET /v1/supply-routes/com.example.routeId=main~just(orderingWindows,sendingWindows,transitWindows,receivingWindows,windowsUnavailable)
```

Response `200`, read at the same moment; the first windows of each list:

| List | Windows | The first ones |
|---|---|---|
| `orderingWindows` | 17 | `2026-12-24T04:00:00.000Z` to `2026-12-24T10:00:00.000Z`, `2026-12-28T04:00:00.000Z` to `2026-12-28T10:00:00.000Z` |
| `sendingWindows` | 44 | `2026-12-22T06:00:00.000Z` to `2026-12-22T14:00:00.000Z`, `2026-12-23T06:00:00.000Z` to `2026-12-23T14:00:00.000Z` |
| `transitWindows` | 9 | the moment of the read to `2026-12-25T22:00:00.000Z`, `2026-12-27T22:00:00.000Z` to `2027-01-01T22:00:00.000Z` |
| `receivingWindows` | 44 | `2026-12-22T07:00:00.000Z` to `2026-12-22T15:00:00.000Z`, `2026-12-23T07:00:00.000Z` to `2026-12-23T15:00:00.000Z` |

Each window is `{ "@type": "supply route window", "start": …, "end": … }`, and `windowsUnavailable` reads `null`.

- A window that is open at the moment of the read starts at that moment: the first transit window above.
- Only `orderingWindows` is kept "within the route's validity", between `fromDate` and `untilDate`. The other three are not.
- A write to `cycles` or to a window list answers `200` and stores nothing.

### Refusals, and `DELETE`

| Request | Answer |
|---|---|
| `"transitTime": "tomorrow"` | `400` `failed coercion`, path `/transitTime`, target type `duration`, `The input value was not a valid duration` |
| `DELETE /v1/supply-routes/{id}` | `200` `{"deletedCount": 0, "info": "Nothing happened"}`, and the route stays. A route is not removed through the API |

---

## Endpoint Matrix

| Operation | Method | Endpoint | Notes |
|---|---|---|---|
| List time zones | GET | `/v1/time-zones` | `geo:write` |
| Create a time zone | POST | `/v1/time-zones` | By `tzId` |
| Get a time zone | GET | `/v1/time-zones/tzId={id}`, `/v1/time-zones/key={key}` | The slash of the id encoded as `%2F` |
| Set an agent's zone | PATCH | `/v1/stores/{id}`, `/v1/companies/{id}` | `timeZone`, a reference; `null` clears the agent's own |
| List calendars | GET | `/v1/calendars` | `calendars:write` |
| Create a calendar | POST | `/v1/calendars` | With its `rules` |
| Preview a calendar | GET | `/v1/calendars/{id}~just(intervals,intervalsUnavailable)` | 60 days from today |
| Add a rule | POST | `/v1/calendars/{id}/rules` | |
| Change a rule | PATCH | `/v1/calendar-rules/{id}` | |
| Delete a rule | DELETE | `/v1/calendar-rules/{id}`, `/v1/calendars/{id}/rules/{ruleId}` | |
| Delete a calendar | DELETE | `/v1/calendars/{id}` | `409` while a route or a rule of another calendar names it |
| List supply routes | GET | `/v1/supply-routes` | `logistics:read` |
| Create a supply route | POST | `/v1/supply-routes` | |
| Change a supply route | PATCH | `/v1/supply-routes/{id}` | |
| Read the schedule | GET | `/v1/supply-routes/{id}~just(cycles,cyclesUnavailable)` | 60 days from now |
| Read the stage windows | GET | `/v1/supply-routes/{id}~just(orderingWindows,sendingWindows,transitWindows,receivingWindows,windowsUnavailable)` | |

---

## Pitfalls

- **A route's calendars, `sender`, `receiver` and `carrier` read `null` unless the key reaches them**, and a write that names one under `logistics:write` alone answers `200` and stores nothing. Hold `calendars:write` and a scope that reaches agents beside it.
- **An agent's `timeZone` reads `null` without `geo:write`**, and a write of a zone without `geo:write` is a silent `200`.
- **A time zone is addressed as `tzId=<id>` with the slash encoded, or as `key=<key>`.**
- **Three clocks.** A calendar's `intervals`, a route's `cycles` and windows, and the days of an order proposal each read on a clock of their own: see [Overview](#overview). The first window of a route is cut at the moment of the read.
- **A route without `transitTime` has no cycles**, and `P1M` or `P1Y` is stored and cannot be scheduled. Read `cyclesUnavailable` with a `GET` after every change to a route: the answer of the `PATCH` itself carries the `cycles` and the `cyclesUnavailable` of the route as it was before the write.
- **`DELETE` does not mean the same everywhere.** A calendar and a calendar rule are removed. A supply route and a time zone stay, and the answer says `deletedCount: 0`.
- **Two rules at one position are accepted**, and the calendar then reads no intervals. Read `intervalsUnavailable` after you change positions.

---

## Related Guides

- [Calendars and Supply Route Schedules](../../guide/examples/calendars-and-supply-routes.md): one story, request by request, from two time zones to a route's cycles
- [Replenishment and Order Proposals](replenishment.md): the rules, the proposals whose ordering occasions follow a route's cycles, and the orders placed from them
- [Purchasing](purchasing.md): the purchase order itself, deliveries and returns
- [Credentials → Scopes](../credentials.md#scope-names)
- [Type Members → Agent Members](../type-members.md#agent-members-inherited-by-person-company-store-customer-group): `timeZone` beside the other agent members
