// PII scrubbing for free text and property keys. Search boxes regularly receive emails, phone
// numbers, order or card numbers and street addresses; none of that should reach analytics storage.

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?:\+?\d{1,2}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
/** Nine or more digits, optionally separated by spaces or dashes (card, account, ID numbers). */
const LONG_DIGITS = /\b\d(?:[ -]?\d){8,}\b/g;
/** A house number, one to three words, then a street suffix. "2 person tent" is not an address. */
const STREET_ADDRESS =
  /\b\d{1,6}\s+(?:[A-Za-z]+\s+){1,3}(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|place|pl|terrace|parkway|pkwy|highway|hwy)\b\.?/gi;

export const MAX_FREE_TEXT_LENGTH = 200;

/** Replaces emails, phone numbers, long digit runs and street addresses with placeholders, collapses whitespace and caps the length. */
export function scrubText(input: string, maxLength = MAX_FREE_TEXT_LENGTH): string {
  return input
    .replace(EMAIL, "[email]")
    .replace(PHONE, "[phone]")
    .replace(LONG_DIGITS, "[number]")
    .replace(STREET_ADDRESS, "[address]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Lower-cased, de-punctuated query used to group searches ("Tent!" and "tent" count together). */
export function normalizeQuery(query: string): string {
  return query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\[\]\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FORBIDDEN_KEYS = new Set([
  "email",
  "emailaddress",
  "hashedemail",
  "phone",
  "phonenumber",
  "mobile",
  "firstname",
  "lastname",
  "fullname",
  "customername",
  "address",
  "streetaddress",
  "street",
  "addressline1",
  "addressline2",
  "postalcode",
  "zip",
  "zipcode",
  "dateofbirth",
  "birthdate",
  "dob",
  "ssn",
  "password",
  "cardnumber",
  "cardlast4",
  "cvv",
  "cvc",
  "iban",
  "accountnumber",
  "routingnumber",
  "ipaddress",
  "ip",
]);

/** True for property keys that name personal data (case, `_` and `-` are ignored). */
export function isForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(key.toLowerCase().replace(/[_-]/g, ""));
}

/** Deep copy without forbidden keys. Arrays and plain objects are walked; everything else is kept as is. */
export function stripForbiddenKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripForbiddenKeys(v)) as T;
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!isForbiddenKey(k)) out[k] = stripForbiddenKeys(v);
    }
    return out as T;
  }
  return value;
}
