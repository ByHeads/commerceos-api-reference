# Piggy Bank: A Sample Payment Integration

Piggy Bank is the smallest payment provider that CommerceOS can talk to: a payment integration on the payment EPI
(External Partner Interface) in four files. `bank.mjs` is an in-memory bank with sessions and a ledger,
`server.mjs` the ten contract routes on `node:http`, `play.mjs` a script that acts as CommerceOS.
`cos.mjs` stands in for the calls back to CommerceOS. Node 22, no dependencies, no install. The contract is in `../reference.md`.

## Run It

```bash
node server.mjs                 # the bank, at http://127.0.0.1:8787/piggy (PORT to change)
node play.mjs 10.00             # in a second terminal: install, read the methods, pay 10.00
node play.mjs 10.04             # a payment that waits for the customer's phone
node play.mjs 10.04 --cos       # the same, with the CommerceOS stand-in started in-process
```
The cents of the amount select the outcome as in the tutorial, section 6. Sample-specific: `.02` fails
with "the coin slot is jammed"; `.03` prints the cancel command and completes after the window if no
cancel comes; `.04` taps by itself after the window. Every transaction names the brand as its payment
means and echoes the request's specification, and every id carries a per-start prefix, because
CommerceOS requires a provider's payment id to be unique per method for all time.
A second `PUT` for a `.03` or `.04` payment that still waits continues the same session on the new
stream: `Cancellable` again for `.03`, the `Wait` step, then the outcome (reference, section 11).

`--payout` sends the money the other way. The play script sends no `debitSynchronously`, which a till sends on every request, so the payout gives `["Authorize"]`; under the flag the sample answers `["Authorize","Debit"]`, and that is what a till gets. The window is 3 seconds. Set
`PIGGY_WAIT_MS=60000` before `node server.mjs` to tap or cancel by hand. The tap, with the session id that the `Wait` step prints: `curl -X POST http://127.0.0.1:8787/piggy/tap/PB-<run>-1`

## Both Directions on One Laptop

The bank records a waiting `.04` session in its key-value store on CommerceOS, `/v1/context/kv/com.example.piggy/<payment key>` (reference, section 8).
Without CommerceOS that write fails, and the server logs `state pay-... not written`. `--cos` starts
`cos.mjs` inside the play script and installs the bank against it: a token endpoint, the configuration
behind a context id (`merchantId` and `environment`, which the bank's `/test` reads back and checks), the store,
and `PATCH /api/v1/payment-orders/{key}`, all in memory. The stand-in accepts any key and any record on that
`PATCH`: CommerceOS refuses a key that no payment order has and a record that carries `specification`
(reference, section 8), so test asynchronous completion against a CommerceOS before you rely on it.
Every call shows as a `[cos]` line in the play output. For an integration of your own: `node play.mjs 10.04 --base <your integration base url> --cos`
plays CommerceOS against it, and `node cos.mjs` runs the stand-in alone on port 8790 (`COS_PORT` to change): `cosBaseUrl` `http://localhost:8790`, `tokenUrl` `http://localhost:8790/oauth2/v1/token`, client `play` / `play-secret`.

## Test It

```bash
node --test '*.test.mjs'
```
The sample passes the `epi-check` conformance suite that Heads runs against every partner integration.
From the repository root, `node tools/epi-check/run.mjs --local http://127.0.0.1:8787/piggy --profile p.json`,
with `p.json` holding `{ "configuration": { "merchantId": "M-0001", "environment": "TEST" } }`, gives 20 pass,
0 fail, 0 skip, twice in a row without a restart. Installed on a CommerceOS with the tutorial's seven steps,
`--cos <cosBaseUrl> --key <apiKey> --integration Piggy` gives the same. `PIGGY_STATE=<file>` keeps the bank's state on disk across restarts.
