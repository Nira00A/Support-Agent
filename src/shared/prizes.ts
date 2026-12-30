const MONEY = /\p{Sc}|\b(?:usd|eur|inr|gbp|cad|aud|sgd|aed|jpy|chf|rs|dollars?|euros?|rupees?|pounds?|lakhs?|crores?)\b/iu;
const NOT_CASH = /\b(?:no cash|credits?|vouchers?|coupons?|gift cards?|swag|goodies|merch\w*|licen[cs]es?|subscriptions?)\b/i;

/** True when a prize text promises money. Credits, swag and a prize that is not stated do not count. */
export function paysMoney(prize: string): boolean {
  return prize.split(/[;+&\n]|,\s|\band\b/i).some((part) => !NOT_CASH.test(part) && (/\bcash\b/i.test(part)
    || (MONEY.test(part) && (part.replaceAll(',', '').match(/\d+(?:\.\d+)?/g) ?? []).some((n) => Number(n) > 0))));
}
