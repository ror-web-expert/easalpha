import { describe, expect, it } from "vitest";
import { COUNTRIES, countryByCode, countryForPhone, countryForTimeZone, detectCountry, detectSignupCountry, isValidPhone, DISCOUNT_PERCENT, PLANS, TRIAL_DAYS, displayListPriceMinor, displayPriceMinor, formatMoney, isValidEmail, isValidPakistaniPhone, mailtoLink, monthlyMinor, normalizePhone, passwordStrength, signupPayload, toggleCurrency, validateSignup, whatsappLink, yearlyMinor, yearlyPerMonthMinor, yearlySavingMinor, type SignupInput, UI, t, toggleLang, isLang, telLink, contactFromPlatform, displayPhone, CONTACT } from "./site-helpers";

const starter = PLANS[0];
const pro = PLANS[1];
const business = PLANS[2];

describe("plans", () => {
  it("mirrors the API seed prices", () => {
    expect(monthlyMinor(starter, "PKR")).toBe(182500);
    expect(monthlyMinor(pro, "PKR")).toBe(364900);
    expect(monthlyMinor(business, "PKR")).toBe(656900);
    expect(monthlyMinor(starter, "USD")).toBe(1387);
    expect(monthlyMinor(pro, "USD")).toBe(2847);
    expect(monthlyMinor(business, "USD")).toBe(5037);
  });
  it("carries the seed limits", () => {
    expect(starter.limits).toEqual({ tills: 2, staff: 10, branches: 1, whatsappMessages: 300 }); // 25 Dec 2026
    expect(starter.features.riders).toBe(true);
    expect(pro.limits.branches).toBe(2);
    expect(pro.limits.staff).toBeNull();
    expect(pro.limits.tills).toBe(10); // 17 Oct 2026, as Plan::DEFAULTS
    expect(business.limits.tills).toBeNull(); // unlimited
    expect(business.limits.branches).toBe(20);
  });
  it("uses the API trial length", () => {
    expect(TRIAL_DAYS).toBe(40);
  });
});

describe("yearly maths", () => {
  it("charges ten months for a year", () => {
    expect(yearlyMinor(250000)).toBe(2500000);
    expect(yearlySavingMinor(250000)).toBe(500000);
  });
  it("spreads the yearly price over twelve months", () => {
    expect(yearlyPerMonthMinor(250000)).toBe(208333);
    expect(yearlyPerMonthMinor(1900)).toBe(1583);
  });
  it("is 27% below the list price on every plan, in both currencies (25 Dec 2026)", () => {
    expect(DISCOUNT_PERCENT).toBe(27);
    expect(PLANS.map((p) => [p.listPricePkrMinor, p.listPriceUsdMinor])).toEqual([[250000, 1900], [499900, 3900], [899900, 6900]]);
    for (const p of PLANS) {
      expect(p.pricePkrMinor).toBe(Math.floor((p.listPricePkrMinor * 73) / 10000) * 100);
      expect(p.priceUsdMinor).toBe(Math.round((p.listPriceUsdMinor * 73) / 100));
    }
    expect(displayListPriceMinor(pro, "PKR", "monthly")).toBe(499900);
    expect(displayListPriceMinor(pro, "PKR", "yearly")).toBe(416583);
  });
  it("shows the monthly price or the yearly equivalent", () => {
    expect(displayPriceMinor(pro, "PKR", "monthly")).toBe(364900);
    expect(displayPriceMinor(pro, "PKR", "yearly")).toBe(304083);
    expect(displayPriceMinor(pro, "USD", "yearly")).toBe(2373);
  });
});

describe("formatMoney", () => {
  it("formats rupees with a thousands separator and no decimals when whole", () => {
    expect(formatMoney(250000, "PKR")).toBe("Rs 2,500");
    expect(formatMoney(899900, "PKR")).toBe("Rs 8,999");
  });
  it("formats dollars", () => {
    expect(formatMoney(1900, "USD")).toBe("$19");
    expect(formatMoney(1583, "USD")).toBe("$15.83");
  });
  it("keeps two decimals when there are minor units", () => {
    expect(formatMoney(208333, "PKR")).toBe("Rs 2,083.33");
  });
});

describe("currency toggle", () => {
  it("flips between PKR and USD", () => {
    expect(toggleCurrency("PKR")).toBe("USD");
    expect(toggleCurrency("USD")).toBe("PKR");
  });
});

describe("email", () => {
  it("accepts ordinary addresses", () => {
    expect(isValidEmail("owner@restaurant.pk")).toBe(true);
    expect(isValidEmail("  a.b+c@example.com ")).toBe(true);
  });
  it("rejects malformed addresses", () => {
    expect(isValidEmail("owner")).toBe(false);
    expect(isValidEmail("owner@")).toBe(false);
    expect(isValidEmail("owner@x")).toBe(false);
    expect(isValidEmail("a b@example.com")).toBe(false);
  });
});

describe("phone", () => {
  it("normalises local and international spellings to +92", () => {
    expect(normalizePhone("0300 1234567")).toBe("+923001234567");
    expect(normalizePhone("0300-1234567")).toBe("+923001234567");
    expect(normalizePhone("92 300 1234567")).toBe("+923001234567");
    expect(normalizePhone("+92 (300) 1234567")).toBe("+923001234567");
    expect(normalizePhone("00923001234567")).toBe("+923001234567");
  });
  it("accepts a valid Pakistani number", () => {
    expect(isValidPakistaniPhone("+923001234567")).toBe(true);
    expect(isValidPakistaniPhone("03001234567")).toBe(true);
  });
  it("rejects other numbers", () => {
    expect(isValidPakistaniPhone("+92300123456")).toBe(false);
    expect(isValidPakistaniPhone("+4420123456789")).toBe(false);
    expect(isValidPakistaniPhone("")).toBe(false);
    expect(isValidPakistaniPhone("+92300123456789")).toBe(false);
  });
  it("normalises and accepts numbers from any country by its dialling code", () => {
    expect(normalizePhone("07700 900123", "+44")).toBe("+447700900123");
    expect(normalizePhone("44 7700 900123", "+44")).toBe("+447700900123");
    expect(normalizePhone("050 123 4567", "+971")).toBe("+971501234567");
    expect(isValidPhone("+1 (415) 555-0132", "+1")).toBe(true);
    expect(isValidPhone("0501234567", "+971")).toBe(true);
    expect(isValidPhone("12345", "+44")).toBe(false);
    expect(isValidPhone("", "+44")).toBe(false);
  });
  it("knows the countries' dialling codes, currencies and time zones", () => {
    expect(COUNTRIES[0].code).toBe("PK");
    expect(countryByCode("ae")).toMatchObject({ dial: "+971", currency: "AED", timeZone: "Asia/Dubai" });
    expect(countryByCode("zz").code).toBe("PK");
    expect(detectCountry("en-GB")).toBe("GB");
    expect(detectCountry("ar_AE")).toBe("AE");
    expect(detectCountry("en")).toBe("PK");
    expect(detectCountry("xx-QQ")).toBe("PK");
  });
  // S3: Chrome in en-US with its clock on Asia/Karachi and a +92 phone made a US business billed in dollars.
  it("takes the country from the phone, then the time zone, before the browser language, and Pakistan when unsure", () => {
    expect(detectSignupCountry({ timeZone: "Asia/Karachi", locale: "en-US" })).toBe("PK");
    expect(detectSignupCountry({ phone: "+92 300 1234567", timeZone: "America/New_York", locale: "en-US" })).toBe("PK");
    expect(detectSignupCountry({ phone: "+971 50 123 4567", timeZone: "Asia/Karachi", locale: "en-US" })).toBe("AE");
    expect(detectSignupCountry({ phone: "+1 415 555 0132", timeZone: "America/Vancouver", locale: "en-US" })).toBe("CA"); // +1 says nothing
    expect(detectSignupCountry({ timeZone: "America/Chicago", locale: "en" })).toBe("US");
    expect(detectSignupCountry({ timeZone: "Australia/Perth" })).toBe("AU");
    expect(detectSignupCountry({ timeZone: "Europe/Kyiv", locale: "en-GB" })).toBe("GB");
    expect(detectSignupCountry({ timeZone: "Europe/Kyiv", locale: "en" })).toBe("PK");
    expect(detectSignupCountry({})).toBe("PK");
  });
  it("reads a dialling code only from a number written with it", () => {
    expect(countryForPhone("+92 ")).toBeNull(); // the form's untouched prefix
    expect(countryForPhone("0300 1234567")).toBeNull();
    expect(countryForPhone("00971501234567")).toBe("AE");
    expect(countryForPhone("+880 1712 345678")).toBe("BD");
    expect(countryForTimeZone("Asia/Calcutta")).toBe("IN");
    expect(countryForTimeZone("Mars/Base")).toBeNull();
  });
});

describe("password", () => {
  it("grades by length and character variety", () => {
    expect(passwordStrength("short")).toBe("too short");
    expect(passwordStrength("abcdefgh")).toBe("weak");
    expect(passwordStrength("abcdefg1")).toBe("good");
    expect(passwordStrength("Abcdefg1234!")).toBe("strong");
  });
});

describe("validateSignup", () => {
  const good: SignupInput = { name: "Ali Raza", businessName: "Karachi Grill", email: "ali@karachigrill.pk", phone: "0300 1234567", password: "spicy-biryani-1", agree: true, country: "PK" };
  it("passes a complete form", () => {
    expect(validateSignup(good)).toEqual({});
  });
  it("reports every missing field", () => {
    const errors = validateSignup({ name: "", businessName: "K", email: "nope", phone: "123", password: "1234567", agree: false, country: "PK" });
    expect(Object.keys(errors).sort()).toEqual(["agree", "businessName", "email", "name", "password", "phone"]);
  });
  it("builds the API payload with a normalised phone and lower-case email", () => {
    expect(signupPayload({ ...good, email: " Ali@KarachiGrill.pk " })).toEqual({
      name: "Ali Raza", business_name: "Karachi Grill", email: "ali@karachigrill.pk", password: "spicy-biryani-1", phone: "+923001234567", country: "PK", currency: "PKR", time_zone: "Asia/Karachi",
    });
  });
  it("sends the browser's own zone when it lies in the chosen country, else the country's", () => {
    expect(signupPayload({ ...good, country: "US", phone: "+1 415 555 0132", timeZone: "America/Chicago" }).time_zone).toBe("America/Chicago");
    expect(signupPayload({ ...good, country: "PK", timeZone: "America/Chicago" }).time_zone).toBe("Asia/Karachi");
  });
});

describe("contact links", () => {
  it("builds a WhatsApp click-to-chat link", () => {
    expect(whatsappLink()).toBe("https://wa.me/923437172731");
    expect(whatsappLink("Hi EasAlpha")).toBe("https://wa.me/923437172731?text=Hi%20EasAlpha");
  });
  it("maps the product owner's platform settings onto the contact block, keeping defaults for blanks", () => {
    const c = contactFromPlatform({ support_email: "help@easalpha.com", support_whatsapp: "+92 311 0000000", support_hours: "", product_name: null });
    expect(c.email).toBe("help@easalpha.com");
    expect(c.whatsapp).toBe("+92 311 0000000");
    expect(c.whatsappDisplay).toBe("+92 311 0000000");
    expect(c.hours).toBe(CONTACT.hours);
    expect(c.productName).toBe("EasAlpha");
    expect(whatsappLink("Hi", c)).toBe("https://wa.me/923110000000?text=Hi");
    expect(contactFromPlatform(null)).toEqual(CONTACT);
    expect(displayPhone("+923001234567")).toBe("+92 300 1234567");
    expect(displayPhone("042-111-222")).toBe("042-111-222");
  });
  it("keeps a separate call number only when the platform sets one", () => {
    const one = contactFromPlatform({ support_whatsapp: "+92 311 0000000", support_phone: null });
    expect(one.phone).toBe(one.whatsapp);
    expect(one.phoneDisplay).toBe("+92 311 0000000");
    const two = contactFromPlatform({ support_whatsapp: "+92 311 0000000", support_phone: "+92 42 1234567" });
    expect(two.whatsapp).toBe("+92 311 0000000");
    expect(two.phone).toBe("+92 42 1234567");
    expect(telLink(two)).toBe("tel:+92 42 1234567");
    expect(CONTACT.address).toBe("161 P Block, Gulberg 3, Lahore, Pakistan");
  });
  it("builds a mailto with an encoded subject and body", () => {
    expect(mailtoLink("Demo request", "Name: Ali\nPhone: +92")).toBe("mailto:hello@easalpha.com?subject=Demo%20request&body=Name%3A%20Ali%0APhone%3A%20%2B92");
  });
});

describe("language dictionary", () => {
  it("has English and Urdu for every key", () => {
    for (const [k, v] of Object.entries(UI)) {
      expect(v.en.trim().length, k).toBeGreaterThan(0);
      expect(v.ur.trim().length, k).toBeGreaterThan(0);
      expect(/[؀-ۿ]/.test(v.ur), `${k} Urdu script`).toBe(true);
    }
  });
  it("translates and falls back to English", () => {
    expect(t("cta.start", "en")).toBe("Start free");
    expect(t("cta.start", "ur")).toBe("مفت شروع کریں");
    expect(t("hero.trial", "en")).toBe("40-day free trial");
  });
  it("toggles and validates languages", () => {
    expect(toggleLang("en")).toBe("ur");
    expect(toggleLang("ur")).toBe("en");
    expect(isLang("ur")).toBe(true);
    expect(isLang("fr")).toBe(false);
  });
  it("builds a phone link", () => {
    expect(telLink()).toBe("tel:+923437172731");
  });
});
