// Order status derived from transactions, as CommerceOS computes the status of a payment order
// (reference section 9).

/**
 * Parses a decimal string into integer minor units at the given scale.
 * "100.5" at scale 2 is 10050. Never a float.
 */
export function toMinor(amount, scale) {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(amount));
    if (!match) throw new Error(`Not a decimal string: ${JSON.stringify(amount)}`);
    const [, sign, whole, fraction = ""] = match;
    if (fraction.length > scale) throw new Error(`More decimals than scale ${scale}: ${amount}`);
    const digits = whole + fraction.padEnd(scale, "0");
    const value = BigInt(digits);
    return sign ? -value : value;
}

/** The number of decimals needed to hold every amount exactly. */
export function scaleOf(amounts) {
    let scale = 0;
    for (const amount of amounts) {
        const fraction = /\.(\d+)$/.exec(String(amount));
        if (fraction) scale = Math.max(scale, fraction[1].length);
    }
    return scale;
}

/*
 * Status computation:
 *
 *   result = []; total = 0
 *   if authorizedAmount > 0: push "Authorized"; total += authorizedAmount
 *   if annulledAmount   > 0: push "Annulled";   total += annulledAmount
 *   if debitedAmount    > 0: push "Debited";    total += debitedAmount
 *   if creditedAmount   > 0: push "Credited";   total += creditedAmount
 *   if total < limitAmount:  push "New"
 *
 * The four amounts measure the money that moved between three accounts, one move per action:
 *
 *   account     owner   role
 *   source      payer   the money the payer gives
 *   transit     payee   money in flight
 *   destination payee   money the payee holds
 *
 *   Authorize   move transit     -> destination
 *   Annul       move destination -> transit
 *   Debit       move source      -> transit
 *   Credit      move destination -> source
 *
 *   annulled   = what moved destination -> transit
 *   debited    = what moved source -> transit
 *   credited   = what moved destination -> source
 *   authorized = what moved transit -> destination, minus what was annulled, debited or credited
 *
 * Credited money is always debited money. So in amounts:
 *   authorizedAmount = everAuthorized - annulledAmount - debitedAmount.
 * `total` in the status sums debited and credited separately, which is why a refunded sale
 * reads ["Credited", "Debited"] without "New".
 *
 * What each action may take; CommerceOS checks it when a record is added:
 *   authorizable = limit - everAuthorized   (annulled money is not authorizable again)
 *   annullable   = authorized
 *   debitable    = authorized
 *   creditable   = debited, or nothing once credited equals debited
 * This model reads the last rule in amounts, as debited - credited. The reference, section 9,
 * has the status and action values.
 *
 * A record applies its actions in the fixed order Authorize, Annul, Debit, Credit
 * in CommerceOS, whatever the order in the `actions` array.
 */
export function deriveStatus({ limitAmount, transactions = [] }) {
    const scale = scaleOf([limitAmount, ...transactions.map(t => t.amount)]);
    const limit = toMinor(limitAmount, scale);
    let everAuthorized = 0n, annulled = 0n, debited = 0n, credited = 0n;
    const authorized = () => everAuthorized - annulled - debited;

    for (const [index, transaction] of transactions.entries()) {
        const amount = toMinor(transaction.amount, scale);
        if (amount <= 0n) throw new Error(`Transaction ${index}: amount must be positive.`);
        const actions = new Set(transaction.actions);
        for (const action of actions) {
            if (!["Authorize", "Annul", "Debit", "Credit"].includes(action)) throw new Error(`Transaction ${index}: bad payment action ${JSON.stringify(action)}.`);
        }
        if (actions.has("Authorize")) {
            if (amount > limit - everAuthorized) throw new Error(`Transaction ${index}: designated amount is not authorizable.`);
            everAuthorized += amount;
        }
        if (actions.has("Annul")) {
            if (amount > authorized()) throw new Error(`Transaction ${index}: designated amount is not annullable.`);
            annulled += amount;
        }
        if (actions.has("Debit")) {
            if (amount > authorized()) throw new Error(`Transaction ${index}: designated amount is not debitable.`);
            debited += amount;
        }
        if (actions.has("Credit")) {
            if (amount > debited - credited) throw new Error(`Transaction ${index}: designated amount is not creditable.`);
            credited += amount;
        }
    }

    const result = [];
    let total = 0n;
    if (authorized() > 0n) { result.push("Authorized"); total += authorized(); }
    if (annulled > 0n) { result.push("Annulled"); total += annulled; }
    if (debited > 0n) { result.push("Debited"); total += debited; }
    if (credited > 0n) { result.push("Credited"); total += credited; }
    if (total < limit) result.push("New");
    return result.sort();
}
