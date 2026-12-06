import { isForbiddenKey, normalizeQuery, scrubText, stripForbiddenKeys } from "../src/scrub";

describe("scrubText", () => {
  it("redacts emails, phone numbers, long digit runs and street addresses", () => {
    expect(scrubText("order for jane.doe@example.com")).toBe("order for [email]");
    expect(scrubText("call 206-555-0142 please")).toBe("call [phone] please");
    expect(scrubText("(206) 555 0142")).toBe("[phone]");
    expect(scrubText("card 4242 4242 4242 4242")).toBe("card [number]");
    expect(scrubText("ship to 1200 Pine Valley Road")).toBe("ship to [address]");
  });

  it("keeps ordinary product searches intact", () => {
    expect(scrubText("2 person tent")).toBe("2 person tent");
    expect(scrubText("usb-c cable 2m")).toBe("usb-c cable 2m");
    expect(scrubText("4k monitor 27 inch")).toBe("4k monitor 27 inch");
  });

  it("collapses whitespace and caps the length", () => {
    expect(scrubText("  tent   stakes ")).toBe("tent stakes");
    expect(scrubText("x".repeat(500))).toHaveLength(200);
  });
});

describe("normalizeQuery", () => {
  it("lower-cases and strips punctuation", () => {
    expect(normalizeQuery("  Tent!!  Stakes? ")).toBe("tent stakes");
    expect(normalizeQuery("[email] receipt")).toBe("[email] receipt");
  });
});

describe("forbidden keys", () => {
  it("recognises personal-data keys in any casing", () => {
    for (const k of ["email", "Email_Address", "first_name", "phoneNumber", "card-number", "postalCode"]) expect(isForbiddenKey(k)).toBe(true);
    for (const k of ["productName", "price", "category", "listId"]) expect(isForbiddenKey(k)).toBe(false);
  });

  it("strips them deeply", () => {
    expect(stripForbiddenKeys({ productId: 1, email: "a@b.co", items: [{ productId: 2, phone: "1" }] })).toEqual({ productId: 1, items: [{ productId: 2 }] });
  });
});
