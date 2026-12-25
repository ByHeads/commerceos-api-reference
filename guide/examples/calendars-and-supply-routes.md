# Calendars and Supply Route Schedules

Give a store and its supplier their time zones, describe when the store receives goods and when the supplier takes orders, sends and drives, and put the four calendars on a supply route. At the end the route answers two questions for every delivery of the next 60 days: when the route accepts its order, and when the goods are in the store.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Key:** `banana` (passed via Basic Auth with empty username: `-u ":banana"`)

> **See also:** [Examples Index](../examples.md) | [Calendars and Supply Routes reference](../../reference/working-with/calendars-and-supply-routes.md) | [From Replenishment Rule to Purchase Order](./replenishment.md) | [Credentials reference](../../reference/credentials.md)

---

## Before You Start

| To do this | The credential needs |
|---|---|
| Read and set an agent's `timeZone` (step 1) | `geo:write`, beside a scope that reaches the agent. There is no read scope for time zones: without `geo:write` the zone reads `null`, and a write that names a zone answers `200` and changes nothing. A write of `null` clears the agent's own zone without it |
| Create, read and change calendars (steps 2 to 4, 8) | `calendars:write`. It has no read twin |
| Create and change the route (step 5) | `logistics:write`, with `calendars:write` and a scope that reaches the two agents beside it, such as `supply-chains:write`. Under `logistics:write` alone a calendar or a `sender` named in the request is not stored, and the answer is `200` |
| Read the cycles and the windows (steps 6 and 7) | `logistics:read` is enough |

`write:api` carries all of them. The reasons are in [Calendars and Supply Routes → Scopes](../../reference/working-with/calendars-and-supply-routes.md#scopes).

**What must exist:** the store that receives the goods and the company that supplies them. The examples use Store 1 (`com.example.storeId=STORE-1`) in Stockholm and Supplier AB (`com.example.companyId=SUPPLIER`) in Helsinki.

**Three clocks appear on the way.** A calendar holds civil days and hours without a zone. The route reads the supplier's calendars on the supplier's clock and the store's calendar on the store's clock, and answers in UTC. Keep the three apart when you compare an answer with a timetable on paper.

The answers below were read on Tuesday 22 December 2026 at 02:46 UTC.

---

## Step 1: Set the Two Time Zones

A route counts the hours of its sender and its receiver in their own zones, and an agent without a zone counts as UTC. A new store reads none:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=STORE-1~just(timeZone)"
```

Response `200`:

```json
{ "@type": "store", "timeZone": null }
```

`timeZone` takes a reference to a time zone by its `tzId`, an id of the IANA time zone database. The zone is created the first time a write names it.

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=STORE-1" \
  -H "Content-Type: application/json" \
  -d '{ "timeZone": { "identifiers": { "tzId": "Europe/Stockholm" } } }'

curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/companies/com.example.companyId=SUPPLIER" \
  -H "Content-Type: application/json" \
  -d '{ "timeZone": { "identifiers": { "tzId": "Europe/Helsinki" } } }'
```

Response `200` to the second request; the zone is in the answer:

```json
{ "@type": "company",
  "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.companyId": "SUPPLIER" },
  "name": "Supplier AB",
  "timeZone": { "@type": "time zone",
                "identifiers": { "@type": "time zone identifiers", "key": "<key>", "tzId": "Europe/Helsinki" } } }
```

`timeZone` is not part of a plain `GET`. Read it back with `~just(timeZone)` or `~with(timeZone)`; a store without a zone of its own reads its company's.

Two refusals meet a zone that is written wrongly. The member takes a reference, not a string:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/stores/com.example.storeId=STORE-1" \
  -H "Content-Type: application/json" \
  -d '{ "timeZone": "Europe/Stockholm" }'
```

Response `400` `failed coercion`:

```json
{ "@type": "failed coercion",
  "error": "Invalid data format. A value could not be coerced to the expected target type.",
  "targetType": "store",
  "failedCoercions": [
    { "success": false, "path": "/timeZone", "targetType": "time zone",
      "inputValue": "Europe/Stockholm", "inputType": "string",
      "message": "The input value was not a valid time zone" } ],
  "suggestion": "Check 'failedCoercions' above. Somewhere in your input data one or more values could not be converted to their expected target types." }
```

An id that the time zone database does not hold, such as `"tzId": "Europe/Helsingfors"`, answers `400` `failed coercion` too, with `path` `/timeZone/identifiers/tzId`, `targetType` `tz id` and `message` `The input value was not a valid tz id`.

---

## Step 2: The Store's Goods Reception as a Calendar

A calendar is a list of rules, applied in order. Each rule includes, excludes or replaces the days and hours that its pattern, its dates and its hours select, and a later rule overrides an earlier one. This calendar says when Store 1 takes in deliveries:

- weekdays from 08:00 to 16:00,
- not during lunch, 12:00 to 13:00: an exclusion,
- on Christmas Eve only from 08:00 to 12:00: a replacement day,
- not on Christmas Day,
- not on Good Friday: a holiday that moves, written as Easter Sunday minus two days.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/calendars" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.calendarId": "goods-reception" },
    "name": "Goods reception, Store 1",
    "owner": { "identifiers": { "com.example.storeId": "STORE-1" } },
    "rules": [
      { "name": "Weekdays",
        "pattern": { "@type": "gregorian date pattern", "weekdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] },
        "startTime": "08:00", "endTime": "16:00" },
      { "name": "Lunch", "operation": "Exclude",
        "pattern": { "@type": "gregorian date pattern", "weekdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] },
        "startTime": "12:00", "endTime": "13:00" },
      { "name": "Christmas Eve", "operation": "Replace",
        "pattern": { "@type": "gregorian date pattern", "months": ["December"], "daysOfMonth": [24] },
        "startTime": "08:00", "endTime": "12:00" },
      { "name": "Christmas Day", "operation": "Exclude",
        "pattern": { "@type": "gregorian date pattern", "months": ["December"], "daysOfMonth": [25] } },
      { "name": "Good Friday", "operation": "Exclude",
        "pattern": { "@type": "offset date pattern",
                     "source": { "@type": "easter date pattern", "convention": "Gregorian" }, "days": -2 } }
    ]
  }]'
```

Response `200`. Each rule has its `position` in the order of the body, and `operation` reads `Include` where the request left it out:

```json
[{ "@type": "calendar",
   "identifiers": { "@type": "common identifiers", "key": "<key>", "com.example.calendarId": "goods-reception" },
   "name": "Goods reception, Store 1",
   "rules": [
     { "@type": "calendar rule", "identifiers": { "@type": "common identifiers", "key": "<key>" },
       "name": "Weekdays", "position": 1, "operation": "Include",
       "pattern": { "@type": "gregorian date pattern", "identifiers": { … }, "months": [],
                    "weekdays": ["Friday", "Monday", "Thursday", "Tuesday", "Wednesday"], "daysOfMonth": [] },
       "startTime": "08:00", "endTime": "16:00" },
     { …, "name": "Lunch", "position": 2, "operation": "Exclude", …, "startTime": "12:00", "endTime": "13:00" },
     { …, "name": "Christmas Eve", "position": 3, "operation": "Replace",
       "pattern": { "@type": "gregorian date pattern", …, "months": ["December"], "weekdays": [], "daysOfMonth": [24] },
       "startTime": "08:00", "endTime": "12:00" },
     { …, "name": "Christmas Day", "position": 4, "operation": "Exclude", … },
     { …, "name": "Good Friday", "position": 5, "operation": "Exclude",
       "pattern": { "@type": "offset date pattern",
                    "source": { "@type": "easter date pattern", "identifiers": { … }, "convention": "Gregorian" },
                    "days": -2 } }
   ],
   "owner": { "@type": "store", "identifiers": { … }, "name": "Store 1" } }]
```

What to look at:

- `weekdays` read back in alphabetical order, whatever order was sent.
- `Exclude` with hours takes those hours away. `Exclude` without hours takes the whole day.
- `Replace` first removes the whole day and then puts back the hours it names. That is why Christmas Eve needs no second lunch rule.
- `owner` is the organization the calendar belongs to. Left out, it is the organization of the key.

**A pattern needs its `@type`.** A rule whose pattern has none is refused, and nothing of the request is stored:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/calendars" \
  -H "Content-Type: application/json" \
  -d '[{ "identifiers": { "com.example.calendarId": "bad" }, "name": "Bad",
         "rules": [{ "name": "No type", "pattern": { "weekdays": ["Monday"] } }] }]'
```

Response `400`:

```json
{ "@type": "bad request",
  "error": "The request was invalid and could not be processed.",
  "details": "Creating a date pattern requires @type naming a concrete date pattern subtype." }
```

The pattern types and their members are in [Calendars and Supply Routes → Date Patterns](../../reference/working-with/calendars-and-supply-routes.md#date-patterns).

---

## Step 3: Preview the Calendar

A calendar's `intervals` are what its rules add up to over the 60 days from today, where today is the date in UTC, whatever the zone of the calendar's owner. Read them before you put the calendar to use: the write accepts rules that say something other than you meant.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/calendars/com.example.calendarId=goods-reception~just(intervals,intervalsUnavailable)"
```

Response `200`. The list holds 85 intervals, from 22 December 2026 to 19 February 2027; these are the ones of 23 to 29 December:

```jsonc
{ "@type": "calendar",
  "intervals": [
    …,
    { "@type": "calendar interval", "start": "2026-12-23T08:00", "end": "2026-12-23T12:00" },
    { "@type": "calendar interval", "start": "2026-12-23T13:00", "end": "2026-12-23T16:00" },
    { "@type": "calendar interval", "start": "2026-12-24T08:00", "end": "2026-12-24T12:00" },
    { "@type": "calendar interval", "start": "2026-12-28T08:00", "end": "2026-12-28T12:00" },
    { "@type": "calendar interval", "start": "2026-12-28T13:00", "end": "2026-12-28T16:00" },
    { "@type": "calendar interval", "start": "2026-12-29T08:00", "end": "2026-12-29T12:00" },
    { "@type": "calendar interval", "start": "2026-12-29T13:00", "end": "2026-12-29T16:00" },
    …
  ],
  "intervalsUnavailable": null }
```

- Wednesday the 23rd is an ordinary day, split in two by the lunch rule.
- Thursday the 24th has the one interval of the replacement rule.
- Friday the 25th is gone, and so is the weekend.
- The times are civil time without a zone, and `end` is exclusive. The calendar does not know that it belongs to a store in Stockholm; the route that uses it does.
- Good Friday 2027 is 26 March, past the end of the preview. The rule is stored and shows when the 60 days reach it.

When the rules cannot be evaluated, `intervals` is `[]` and `intervalsUnavailable` says why; see [Previewing a Calendar](../../reference/working-with/calendars-and-supply-routes.md#previewing-a-calendar-intervals).

---

## Step 4: The Supplier's Three Calendars

A route has a calendar for each of four stages: when the supplier accepts orders, when it sends, when the goods travel, and when the store receives. The store's calendar is made. The other three belong to the supplier and its carrier, and one request makes them:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/calendars" \
  -H "Content-Type: application/json" \
  -d '[
    { "identifiers": { "com.example.calendarId": "order-days" }, "name": "Supplier AB, order days",
      "rules": [{ "name": "Monday and Thursday mornings",
                  "pattern": { "@type": "gregorian date pattern", "weekdays": ["Monday", "Thursday"] },
                  "startTime": "06:00", "endTime": "12:00" }] },
    { "identifiers": { "com.example.calendarId": "dispatch" }, "name": "Supplier AB, dispatch",
      "rules": [{ "name": "Weekdays",
                  "pattern": { "@type": "gregorian date pattern", "weekdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] },
                  "startTime": "07:00", "endTime": "16:00" }] },
    { "identifiers": { "com.example.calendarId": "transit-days" }, "name": "Road transit",
      "rules": [{ "name": "Weekdays",
                  "pattern": { "@type": "gregorian date pattern", "weekdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] } }] }
  ]'
```

Response `200`: the three calendars, each with its one rule at `position` 1.

Supplier AB takes orders on Monday and Thursday mornings, sends on weekdays from 07:00 to 16:00, and its lorries drive on weekdays. The transit calendar has no hours: a rule without `startTime` and `endTime` selects whole days.

---

## Step 5: Create the Route

The route names the two agents, the four calendars and the transit time. `transitTime` is an ISO duration in weeks, days, hours, minutes and seconds, and a route without one cannot be scheduled.

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/supply-routes" \
  -H "Content-Type: application/json" \
  -d '[{
    "identifiers": { "com.example.routeId": "supplier-store-1" },
    "name": "Supplier AB to Store 1",
    "sender":   { "identifiers": { "com.example.companyId": "SUPPLIER" } },
    "receiver": { "identifiers": { "com.example.storeId": "STORE-1" } },
    "orderingCalendar":  { "identifiers": { "com.example.calendarId": "order-days" } },
    "sendingCalendar":   { "identifiers": { "com.example.calendarId": "dispatch" } },
    "transitCalendar":   { "identifiers": { "com.example.calendarId": "transit-days" } },
    "receivingCalendar": { "identifiers": { "com.example.calendarId": "goods-reception" } },
    "transitTime": "P2D",
    "fromDate": "2026-01-01"
  }]'
```

Response `200`: the route, with each agent and each calendar embedded whole. Read it back in short to see that every reference was stored:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/supply-routes/com.example.routeId=supplier-store-1~just(name,sender~just(name),receiver~just(name),orderingCalendar~just(name),sendingCalendar~just(name),transitCalendar~just(name),receivingCalendar~just(name),transitTime,fromDate,untilDate)"
```

Response `200`:

```json
{ "@type": "supply route",
  "name": "Supplier AB to Store 1",
  "sender": { "@type": "company", "name": "Supplier AB" },
  "receiver": { "@type": "store", "name": "Store 1" },
  "orderingCalendar": { "@type": "calendar", "name": "Supplier AB, order days" },
  "sendingCalendar": { "@type": "calendar", "name": "Supplier AB, dispatch" },
  "transitCalendar": { "@type": "calendar", "name": "Road transit" },
  "receivingCalendar": { "@type": "calendar", "name": "Goods reception, Store 1" },
  "transitTime": "P2D",
  "fromDate": "2026-01-01",
  "untilDate": null }
```

**A member that reads `null` here was not stored, or is not readable by the key.** A calendar reads only with `calendars:write`, and an agent only with a scope that reaches it. A request that names one without that scope answers `200` all the same, so this read is the check.

**A `transitTime` that is no duration is refused.** With `"transitTime": "two days"` the request answers `400` `failed coercion` with `path` `:0/transitTime`, `targetType` `duration` and `message` `The input value was not a valid duration`, and no route is made.

---

## Step 6: Read the Cycles

A cycle is one delivery: the moment the route accepts its order, and the moment the store has the goods. `orderingAt` is not a deadline. It is the opening of the last ordering window that makes the receipt, and the window takes the order until it closes.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/supply-routes/com.example.routeId=supplier-store-1~just(cycles,cyclesUnavailable)"
```

Response `200`. The list holds 18 cycles; these are the second to the sixth:

```jsonc
{ "@type": "supply route",
  "cycles": [
    …,
    { "@type": "supply route cycle", "orderingAt": "2026-12-24T04:00:00.000Z", "receivingAt": "2026-12-28T07:00:00.000Z" },
    { "@type": "supply route cycle", "orderingAt": "2026-12-28T04:00:00.000Z", "receivingAt": "2026-12-30T07:00:00.000Z" },
    { "@type": "supply route cycle", "orderingAt": "2026-12-31T04:00:00.000Z", "receivingAt": "2027-01-04T07:00:00.000Z" },
    { "@type": "supply route cycle", "orderingAt": "2027-01-04T04:00:00.000Z", "receivingAt": "2027-01-06T07:00:00.000Z" },
    { "@type": "supply route cycle", "orderingAt": "2027-01-07T04:00:00.000Z", "receivingAt": "2027-01-11T07:00:00.000Z" },
    …
  ],
  "cyclesUnavailable": null }
```

Both members are instants in UTC. Read them back into the two clocks:

- `04:00Z` is 06:00 in Helsinki in winter: the moment Supplier AB's order days open.
- `07:00Z` is 08:00 in Stockholm: the moment Store 1's goods reception opens.

**Why a Thursday order arrives on Monday.** Take the cycle of Thursday 24 December. The order is in at 06:00 Helsinki time, and dispatch is open that day. The transit time is two days, and "a day ends at the same time of day on the next date the transit calendar includes". The transit calendar includes weekdays only, so the first day ends on Friday the 25th and the second on Monday the 28th: Saturday and Sunday add no transit day. The goods are at the door on Monday morning, and the store has them when its reception opens at 08:00. Monday's order has no weekend in its way and is there on Wednesday.

The first cycle of the list, left out above, is the one whose receipt is still ahead at the moment of the read. Its `orderingAt` can be in the past. `GET <route>/cycles/1` answers one cycle, counted from 0.

---

## Step 7: Read the Stage Windows

The four window lists say when each stage is open over the same 60 days, as UTC instants. Use them to see which calendar holds a delivery back.

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/supply-routes/com.example.routeId=supplier-store-1~just(orderingWindows,sendingWindows,transitWindows,receivingWindows,windowsUnavailable)"
```

Response `200`. Each window is `{ "@type": "supply route window", "start": …, "end": … }`, and `windowsUnavailable` reads `null`:

| List | Windows | The second and the third |
|---|---|---|
| `orderingWindows` | 17 | `2026-12-28T04:00:00.000Z` to `2026-12-28T10:00:00.000Z`, `2026-12-31T04:00:00.000Z` to `2026-12-31T10:00:00.000Z` |
| `sendingWindows` | 44 | `2026-12-23T05:00:00.000Z` to `2026-12-23T14:00:00.000Z`, `2026-12-24T05:00:00.000Z` to `2026-12-24T14:00:00.000Z` |
| `transitWindows` | 9 | `2026-12-27T22:00:00.000Z` to `2027-01-01T22:00:00.000Z`, `2027-01-03T22:00:00.000Z` to `2027-01-08T22:00:00.000Z` |
| `receivingWindows` | 85 | `2026-12-22T12:00:00.000Z` to `2026-12-22T15:00:00.000Z`, `2026-12-23T07:00:00.000Z` to `2026-12-23T11:00:00.000Z` |

- Ordering, sending and transit are on the supplier's clock. A transit window runs from Monday 00:00 to Saturday 00:00 in Helsinki, which is `22:00Z` the evening before.
- Receiving is on the store's clock, and its windows are the intervals of step 3 moved to UTC: 08:00 to 12:00 in Stockholm is `07:00Z` to `11:00Z`.
- A window that is open at the moment of the read starts at that moment, so the first window of a list depends on when you ask. Compare from the second one.

---

## Step 8: Change a Calendar, and Watch the Route Follow

The cycles are computed on each read from the calendars as they are. Supplier AB takes no orders on New Year's Eve, which is a Thursday this year. One more rule on its order days says so:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/calendars/com.example.calendarId=order-days/rules" \
  -H "Content-Type: application/json" \
  -d '[{ "name": "No orders on 31 December", "operation": "Exclude",
         "pattern": { "@type": "gregorian date pattern", "months": ["December"], "daysOfMonth": [31] } }]'
```

Response `200`: the new rule, appended at `position` 2.

```json
[{ "@type": "calendar rule", "identifiers": { "@type": "common identifiers", "key": "<key>" },
   "name": "No orders on 31 December", "position": 2, "operation": "Exclude",
   "pattern": { "@type": "gregorian date pattern", "identifiers": { … },
                "months": ["December"], "weekdays": [], "daysOfMonth": [31] } }]
```

The same read of the cycles answers 17 cycles, and the one of 31 December is gone: after the order of Monday 28 December the next is Monday 4 January.

```json
{ "@type": "supply route cycle", "orderingAt": "2026-12-28T04:00:00.000Z", "receivingAt": "2026-12-30T07:00:00.000Z" },
{ "@type": "supply route cycle", "orderingAt": "2027-01-04T04:00:00.000Z", "receivingAt": "2027-01-06T07:00:00.000Z" },
{ "@type": "supply route cycle", "orderingAt": "2027-01-07T04:00:00.000Z", "receivingAt": "2027-01-11T07:00:00.000Z" }
```

A closed order day delays the order to the next open one. It does not end the route: that is what `fromDate` and `untilDate` are for.

---

## Step 9: When the Route Has No Cycles

`cycles` reads `[]` when the route cannot be scheduled, and `cyclesUnavailable` says why. The write that causes it answers `200`. The route above, read with a `GET` after `PATCH {"transitTime": null}`:

```json
{ "@type": "supply route", "transitTime": null, "cycles": [],
  "cyclesUnavailable": "Scheduling requires one explicit transit time." }
```

After `PATCH {"transitTime": "P1M"}`, which is stored though a month is not a length the schedule can count:

```json
{ "@type": "supply route", "transitTime": "P1M", "cycles": [],
  "cyclesUnavailable": "Transit time supports weeks, days, hours, minutes and seconds only." }
```

With `"transitTime": "P2D"` written again, `cyclesUnavailable` reads `null` and the cycles are back. Read `cyclesUnavailable` with a `GET` after every change to a route. The answer of the `PATCH` itself, asked with `~just(transitTime,cycles,cyclesUnavailable)`, carries the new `transitTime` beside the `cycles` and the `cyclesUnavailable` of the route as it was before the write.

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The `timeZone` of Store 1 and of Supplier AB (step 1) | `PATCH /v1/stores/com.example.storeId=STORE-1` and `PATCH /v1/companies/com.example.companyId=SUPPLIER`, each with `{"timeZone": null}`. `null` clears the agent's own zone, and a store without one reads its company's: see [An agent's `timeZone`](../../reference/working-with/calendars-and-supply-routes.md#an-agents-timezone) |
| The time zones `Europe/Stockholm` and `Europe/Helsinki`, where the writes of step 1 were the first to name them | Cannot be removed through the API. `DELETE /v1/time-zones/tzId=Europe%2FHelsinki` answers `200` with `"deletedCount": 0`, and the zone stays: see [Time Zones](../../reference/working-with/calendars-and-supply-routes.md#time-zones) |
| The rule `No orders on 31 December` on `order-days` (step 8) | `DELETE /v1/calendars/com.example.calendarId=order-days/rules/<key>`, with the rule's `key` from the answer of step 8. The rule is removed. It also goes with its calendar |
| The four calendars `goods-reception`, `order-days`, `dispatch` and `transit-days`, with their rules (steps 2 and 4) | `DELETE /v1/calendars/com.example.calendarId=goods-reception`, and the same for the other three. The calendar and its rules are removed: see [Changing and Deleting](../../reference/working-with/calendars-and-supply-routes.md#changing-and-deleting). While the route names a calendar the answer is `409` ([What Can Go Wrong](#what-can-go-wrong)), so take the four off the route first, with the request below the table |
| The route `supplier-store-1` (step 5) | Cannot be removed through the API. `PATCH /v1/supply-routes/com.example.routeId=supplier-store-1` with `{"untilDate": "<date>"}` ends it: see [Refusals, and `DELETE`](../../reference/working-with/calendars-and-supply-routes.md#refusals-and-delete) |

Take the four calendars off the route before you delete them. `null` clears each member:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/supply-routes/com.example.routeId=supplier-store-1" \
  -H "Content-Type: application/json" \
  -d '{ "orderingCalendar": null, "sendingCalendar": null, "transitCalendar": null, "receivingCalendar": null }'

curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/supply-routes/com.example.routeId=supplier-store-1~just(orderingCalendar~just(name),sendingCalendar~just(name),transitCalendar~just(name),receivingCalendar~just(name),transitTime,cyclesUnavailable)"
```

Response `200` to the read:

```json
{ "@type": "supply route",
  "orderingCalendar": null, "sendingCalendar": null, "transitCalendar": null, "receivingCalendar": null,
  "transitTime": "P2D", "cyclesUnavailable": null }
```

The route keeps its transit time and can still be scheduled. Each `DELETE` of a calendar then answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`, and a `GET` of the calendar answers `200` `null`.

Step 9 ends with `transitTime` written back to `P2D`, as step 5 set it. The requests that were refused stored nothing.

---

## What Can Go Wrong

| Status | Message | Cause |
|---|---|---|
| `400` `failed coercion` | `The input value was not a valid time zone`, path `/timeZone` | `timeZone` was sent as a string. It takes `{"identifiers": {"tzId": …}}` |
| `400` `failed coercion` | `The input value was not a valid tz id`, path `/timeZone/identifiers/tzId` | The id is not in the IANA time zone database |
| `200`, and `timeZone` reads `null` | none | The key lacks `geo:write`. A zone is neither read nor set without it; `null` clears the agent's own zone without it |
| `400` `bad request` | `Creating a date pattern requires @type naming a concrete date pattern subtype.` | A rule's `pattern` has no `@type`. Nothing of the request is stored |
| `200`, and `intervals` is `[]` | `intervalsUnavailable` says why | The rules cannot be evaluated, such as two rules at one `position` |
| `400` `failed coercion` | `The input value was not a valid duration`, path `:0/transitTime` | `transitTime` is not an ISO duration |
| `200`, and a calendar or an agent of the route reads `null` | none | The key does not reach it: `calendars:write` for the calendars, a scope that reaches agents for `sender` and `receiver`. A write that names one without that scope stores nothing |
| `200`, and `cycles` is `[]` | `cyclesUnavailable`: `Scheduling requires one explicit transit time.` | The route has no `transitTime` |
| `200`, and `cycles` is `[]` | `cyclesUnavailable`: `Transit time supports weeks, days, hours, minutes and seconds only.` | `transitTime` is in months or years |
| `409` `state conflict` | `The calendar is referenced by a calendar rule or a supply route and cannot be deleted.` | `DELETE` of a calendar that a route names. Take it off the route first |
| `200` `{"deletedCount": 0, "info": "Nothing happened"}` | none | `DELETE` of a supply route. A route is not removed through the API; end it with `untilDate` |

---

## Related

- [Calendars and Supply Routes](../../reference/working-with/calendars-and-supply-routes.md): every member of a time zone, a calendar, a rule, a pattern and a route, and the refusals
- [From Replenishment Rule to Purchase Order](./replenishment.md): the order proposals whose ordering occasions follow a route's cycles
- [Replenishment and Order Proposals](../../reference/working-with/replenishment.md): the rules and the proposals in reference form
- [Credentials → Scopes](../../reference/credentials.md#scope-names)
- [Common Gotchas → 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200): a write under a scope that does not reach its target
