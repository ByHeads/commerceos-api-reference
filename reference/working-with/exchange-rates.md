# Working with Exchange Rates

This page covers the exchange rates an organization maintains: the currency pairs, the rates with their dates, how a rate is changed and removed, and the rate that an order and a return read.

---

## Table of Contents

1. [Overview](#overview)
2. [Scopes](#scopes)
3. [Currency Pairs](#currency-pairs)
4. [Rates](#rates)
5. [Changing and Removing a Rate](#changing-and-removing-a-rate)
6. [The Exchange Rate of an Order](#the-exchange-rate-of-an-order)
7. [The Exchange Rate of a Return](#the-exchange-rate-of-a-return)
8. [Endpoint Matrix](#endpoint-matrix)
9. [Pitfalls](#pitfalls)
10. [Related Guides](#related-guides)

---

## Overview

An exchange rate is "a general, maintained exchange rate for a currency pair, scoped to a legal entity and effective from a business date. The rate is the number of quote-currency units per one unit of the base currency; a rate applies from its effective date until a later-dated rate for the same pair takes over. Used for currency conversion in valuation and reporting."

- A **pair** (`/v1/fx-pairs`) names two currencies: the base and the quote.
- A **rate** (`/v1/fx-rates`) gives a pair its rate for one organization from one date. The rates of a pair form a journal: the one with the latest `effectiveFrom` that has been reached is the one in effect.
- An **order** in another currency than the organization's own reads the journal's rate of today, or a rate that was fixed on the order.

Prices are not converted. A price is in one currency and applies to sales in that currency; see [Working with Prices → Currency Management](prices.md#currency-management).

---

<a id="scope"></a>
## Scopes

Both collections are under `geo:write` only, for reading too. Under `geo:read` both answer `404`, and a `DELETE` under it answers `200` without a body and removes nothing.

---

## Currency Pairs

| Member | Type | What it is |
|---|---|---|
| `identifiers` | object | "The identifiers used to identify this pair" |
| `base` | currency reference | "The base currency of the pair" |
| `quote` | currency reference | "The quote currency of the pair" |

```bash
POST /v1/fx-pairs
[{
  "identifiers": {"com.example.fxId": "NOK-SEK"},
  "base": {"identifiers": {"currencyCode": "NOK"}},
  "quote": {"identifiers": {"currencyCode": "SEK"}}
}]
```

`200`:

```json
[{"@type": "fx pair", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.fxId": "NOK-SEK"}, "base": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "NOK"}}, "quote": {"@type": "currency", "identifiers": {"@type": "currency identifiers", "key": "<key>", "currencyCode": "SEK"}}}]
```

- `base` and `quote` show in the answer of the write that sets them and cannot be read afterwards: a plain `GET` of a pair holds its `identifiers` only, `~with(base,quote)` reads both as `null`, `~withAll` leaves them out, and `GET /v1/fx-pairs/<key>/base` answers `null`. Keep the two currency codes in an identifier of the pair.
- A pair cannot be deleted: `DELETE` answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the pair stays.
- A `POST` does not look for a pair the two currencies already have: it makes another. With two pairs for the same currencies an order still reads the journal's rate, and a write of its rate is refused (see [Pitfalls](#pitfalls)).

---

## Rates

| Member | Type | What it is |
|---|---|---|
| `identifiers` | object | "The identifiers used to identify this rate" |
| `pair` | pair reference | "The currency pair this rate applies to" |
| `entity` | agent reference | "The legal entity for which this rate is valid" |
| `rate` | decimal | "The rate: quote-currency units per one base-currency unit" |
| `effectiveFrom` | date | "The business date (entity-local, in ISO 8601 format) from which this rate applies" |

All five are in a plain read.

```bash
# 1 NOK is 0.95 SEK from the first of January, and 0.98 SEK from the first of December
POST /v1/fx-rates
[
  {
    "identifiers": {"com.example.fxId": "NOK-SEK-2026-01"},
    "pair": {"identifiers": {"com.example.fxId": "NOK-SEK"}},
    "entity": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
    "rate": "0.95",
    "effectiveFrom": "2026-01-01"
  },
  {
    "identifiers": {"com.example.fxId": "NOK-SEK-2026-12"},
    "pair": {"identifiers": {"com.example.fxId": "NOK-SEK"}},
    "entity": {"identifiers": {"com.example.companyId": "OUR-COMPANY"}},
    "rate": "0.98",
    "effectiveFrom": "2026-12-01"
  }
]
```

`200`, the two rates. One of them read by itself:

```bash
GET /v1/fx-rates/com.example.fxId=NOK-SEK-2026-01
```

`200`:

```json
{"@type": "fx rate", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.fxId": "NOK-SEK-2026-01"}, "pair": {"@type": "fx pair", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.fxId": "NOK-SEK"}}, "entity": {"@type": "company", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.companyId": "OUR-COMPANY"}}, "rate": "0.95", "effectiveFrom": "2026-01-01"}
```

The journal of one pair:

```bash
GET /v1/fx-rates~where(pair/identifiers/com.example.fxId=NOK-SEK)~orderBy(effectiveFrom)~just(identifiers,rate,effectiveFrom)
```

`200`:

```json
[
  {"@type": "fx rate", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.fxId": "NOK-SEK-2026-01"}, "rate": "0.95", "effectiveFrom": "2026-01-01"},
  {"@type": "fx rate", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.fxId": "NOK-SEK-2026-12"}, "rate": "0.98", "effectiveFrom": "2026-12-01"}
]
```

A rate is not validated beyond its type: a rate of `0` and a rate without an `entity` are stored. Send both members, and a rate above zero.

---

## Changing and Removing a Rate

A `PATCH` of `rate` writes a new value on the same date:

```bash
PATCH /v1/fx-rates/com.example.fxId=NOK-SEK-2026-12
{"rate": "0.97"}
```

`200`, the rate with `"rate": "0.97"` and the same `effectiveFrom`.

A `DELETE` removes the rate:

```bash
DELETE /v1/fx-rates/com.example.fxId=NOK-SEK-2026-12
```

`200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

A `GET` of it then answers `200` `null`, the identifier can be used again, and the earlier rate of the pair applies again: an order that read `0.97` reads `0.95`. A `DELETE` of a rate that is not there answers `200` without a body.

To change a rate from a day on and keep what applied before, add a rate with a later `effectiveFrom` instead of changing the one in effect.

---

## The Exchange Rate of an Order

A trade order reads two members that are not in a plain read:

| Member | What it is |
|---|---|
| `exchangeRate` | The rate in effect for the caller's organization: "units of its functional currency per one unit of the order's currency. A number fixes the rate; null or 0 lets the order follow the journal, whose rate of today is then read. Null when the order is in the functional currency or no rate is known." |
| `fixedExchangeRate` | "Whether the caller's organization has fixed the exchange rate of this order. True fixes the rate in effect; false lets the order follow the exchange rate journal again." |

Both are read under `orders.sales:read` and written under `orders.sales:write`, and both are seen from the organization of the calling credential: its functional currency is the currency it keeps its books in (`functionalCurrency`, set through `preferredCurrency`; see [Organization examples](../../guide/examples/organization.md)). A credential that is bound to no organization reads `null` and cannot write, and another organization that reads the same order reads its own rate.

For a company that keeps its books in SEK, with the two rates above, an order in NOK follows the journal:

```bash
GET /v1/trade-orders/com.example.orderId=ORD-NOK-1~just(fixedExchangeRate,exchangeRate)
```

`200`:

```json
{"@type": "trade order", "fixedExchangeRate": false, "exchangeRate": "0.98"}
```

A number fixes the rate on the order:

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-NOK-1
{"exchangeRate": "1.01"}
```

`200`; the order then reads:

```json
{"@type": "trade order", "fixedExchangeRate": true, "exchangeRate": "1.01"}
```

A later change of the journal does not move a fixed rate: with the December rate changed to `0.97` the order still reads `1.01`. `null` or `0` lets the order follow the journal again:

```bash
PATCH /v1/trade-orders/com.example.orderId=ORD-NOK-1
{"exchangeRate": null}
```

`200`; the order then reads:

```json
{"@type": "trade order", "fixedExchangeRate": false, "exchangeRate": "0.97"}
```

- `{"fixedExchangeRate": true}` fixes the rate that is in effect at that moment; `false` releases it.
- An order can be created with its rate: send `exchangeRate` in the `POST`.
- While no rate is known the order reads `false` and `null`.
- A number written on an order whose two currencies have no pair is taken, and makes the pair.
- `~where(fixedExchangeRate=true)` finds the orders with a fixed rate.

Refusals, all `400`:

| Sent | `details` |
|---|---|
| a rate that is not positive, `"-1"` | `Could not fix the exchange rate: The pinned rate must be positive.` |
| `"abc"` | a `failed coercion` |
| a write by a credential that is bound to no organization | `The exchange rate is set from the perspective of an organization; this credential is bound to none.` |
| `{"fixedExchangeRate": true}` on an order in the organization's own currency | `There is no exchange rate to fix for this order.` |
| a rate on an order in the organization's own currency | `Could not fix the exchange rate: The trade currency is the entity's functional currency; there is no rate to pin.` |

---

## The Exchange Rate of a Return

A return has `exchangeRate` under the same rule, and no `fixedExchangeRate`: "The exchange rate in effect for the caller's organization: units of its functional currency per one unit of the return's currency. A number fixes the rate on the return and all its rows; null or 0 releases it. Null when the return is in the functional currency or no rate is known."

- It is not in a plain read: `~with(exchangeRate)`. It is read under `returns:read` and written under `returns:write`, from the organization the credential is bound to.
- Until a rate is fixed it reads the journal's rate of today, as an order does: with a rate of `1.45` in the journal for the organization, a return in that currency reads `"exchangeRate": "1.45"`. It reads `null` when the journal holds no rate for the pair, and for a credential bound to no organization. A rate written by a credential bound to a store reads for that store.
- `"0"` and `null` release it, and the return reads the journal's rate again. A return can be created with its rate.

Refusals, `400` unless said:

| Sent | `details` |
|---|---|
| a write by a credential that is bound to no organization | `The exchange rate is set from the perspective of an organization; this credential is bound to none.` |
| a negative rate | `Could not set the exchange rate: The pinned rate must be positive.` |
| a rate on a return in the organization's own currency | `Could not set the exchange rate: The trade currency is the entity's functional currency; there is no rate to pin.` |
| a write on a return whose rows hold different rates | `409` `The rows of this return hold different exchange rates.` A rate written on the return goes to all its rows, so a return written through this member alone does not come to that |

A write under `returns:read` answers `200` and stores nothing.

---

## Endpoint Matrix

| Goal | Method | Endpoint | Notes |
|---|---|---|---|
| List the pairs | GET | `/v1/fx-pairs` | `identifiers` only; `base` and `quote` cannot be read back |
| Create a pair | POST | `/v1/fx-pairs` | `base`, `quote` |
| List the rates | GET | `/v1/fx-rates` | |
| The rates of a pair | GET | `/v1/fx-rates~where(pair/identifiers/{scheme}={id})~just(identifiers,rate,effectiveFrom)` | |
| Create a rate | POST | `/v1/fx-rates` | `pair`, `entity`, `rate`, `effectiveFrom` |
| Change a rate | PATCH | `/v1/fx-rates/{id}` | A new value on the same date |
| Remove a rate | DELETE | `/v1/fx-rates/{id}` | The earlier rate of the pair applies again |
| Read an order's rate | GET | `/v1/trade-orders/{id}~just(fixedExchangeRate,exchangeRate)` | |
| Fix or release an order's rate | PATCH | `/v1/trade-orders/{id}` | `exchangeRate`, or `fixedExchangeRate` |

---

## Pitfalls

| Mistake | Result | Fix |
|---|---|---|
| Asking with a `geo:read` key | `404` on both collections | The collections are under `geo:write`, for reading too |
| Reading a pair's currencies | `identifiers` only from a plain `GET`; `~with(base,quote)` reads both as `null`, `~withAll` leaves them out, `GET …/base` answers `null` | Keep the currencies in the pair's identifier, or in your own records |
| Expecting `DELETE` of a pair to remove it | `200`, "Nothing happened" | A pair stays; remove its rates instead |
| Making a second pair for the same two currencies | A write of an order's `exchangeRate` is refused with `400` `Could not fix the exchange rate: Ambiguous FX pair.` | One pair for each two currencies. Read `/v1/fx-pairs` before you create one, and create the pair before any rate is fixed on an order in those currencies (next row) |
| Fixing a rate on an order before the pair exists | The write answers `200` and a pair for the two currencies is made, with `key` as its only identifier. A pair posted for the same currencies afterwards is a second one, and every later write of `exchangeRate` or `fixedExchangeRate` on an order in those currencies is refused with `Ambiguous FX pair.` Neither pair can be deleted | Post the pair first. A pair in `/v1/fx-pairs` that has only a `key` was made this way |
| Changing the rate in effect to enter tomorrow's rate | The earlier value is gone, and orders that follow the journal read the new one at once | Add a rate with a later `effectiveFrom` |
| Reading `exchangeRate` with a credential bound to no organization | `null` | The rate is read from the perspective of an organization |
| A rate of `0`, or a rate without an `entity` | Stored as sent | Send both, and a rate above zero |

---

## Related Guides

- [Prices](prices.md) - Prices in several currencies
- [Orders → The Exchange Rate of an Order](orders.md#the-exchange-rate-of-an-order) - The same two members on the orders page
- [Purchasing](purchasing.md) - Purchase orders, deliveries and supplier returns
- [A Purchase Order from Draft to Goods Receipt](../../guide/examples/purchase-orders.md) - A guide in which a pair and a rate are made and a rate is fixed on one purchase order
- [Credentials](../credentials.md) - Scopes
