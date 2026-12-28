import { describe, expect, it } from "vitest";
import {
  averageRatingLabel, balanceLabel, balanceVariant, bestTier, daysSinceLastOrder, discountValueLabel, insertVariable, listToText, MESSAGE_STATUSES, messageStatusLabel, messageStatusVariant,
  phoneLinkPoll, phoneLinkState, ratingWord, readableOn, renderTemplate,
  sendableTemplates, slugify, sortTiers, templateFits, templateVariables, textToList, unknownVariables, voucherBatchState, voucherExpiryLabel, voucherStatusLabel, voucherTerms, websiteFieldLabel, websiteFieldType, orderedWebsiteKeys, WEBSITE_GROUPS,
  websiteSectionLabel, withinDaysLabel,
} from "./marketing-helpers";

const now = new Date("2026-10-11T12:00:00");

describe("balance label", () => {
  it("reads Settled at zero and To Receive when the customer owes", () => {
    expect(balanceLabel(0)).toBe("Settled");
    expect(balanceLabel(null)).toBe("Settled");
    expect(balanceLabel(12500)).toBe("To Receive");
  });
  it("reads In credit when the customer paid ahead", () => {
    expect(balanceLabel(-500)).toBe("In credit");
    expect(balanceVariant(-500)).toBe("info");
    expect(balanceVariant(500)).toBe("warning");
    expect(balanceVariant(0)).toBe("success");
  });
});

const tier = (id: string, within_days: number, extra: Partial<{ active: boolean; excluded_order_types: string[] }> = {}) =>
  ({ id, name: id, within_days, kind: "percent" as const, value: 10, min_order_minor: 0, excluded_product_ids: [], excluded_category_ids: [], excluded_order_types: [], active: true, ...extra });

describe("regular discount tiers", () => {
  it("sorts by window, smallest first", () => {
    expect(sortTiers([tier("week", 7), tier("day", 1), tier("month", 30)]).map((t) => t.id)).toEqual(["day", "week", "month"]);
  });
  it("picks the smallest window the customer falls inside", () => {
    const tiers = [tier("week", 7), tier("day", 1), tier("month", 30)];
    expect(bestTier(tiers, 0)?.id).toBe("day");
    expect(bestTier(tiers, 1)?.id).toBe("day");
    expect(bestTier(tiers, 2)?.id).toBe("week");
    expect(bestTier(tiers, 20)?.id).toBe("month");
    expect(bestTier(tiers, 45)).toBeNull();
  });
  it("gives nothing to customers who never ordered or are blocked", () => {
    expect(bestTier([tier("day", 1)], null)).toBeNull();
    expect(bestTier([tier("day", 1)], 0, { blocked: true })).toBeNull();
  });
  it("skips tiers that exclude the order type and inactive tiers", () => {
    const tiers = [tier("day", 1, { excluded_order_types: ["delivery"] }), tier("week", 7)];
    expect(bestTier(tiers, 0, { orderType: "delivery" })?.id).toBe("week");
    expect(bestTier([tier("day", 1, { active: false }), tier("week", 7)], 0)?.id).toBe("week");
  });
  it("counts whole days since the last order", () => {
    expect(daysSinceLastOrder("2026-10-10T13:00:00", now)).toBe(0);
    expect(daysSinceLastOrder("2026-10-09T11:00:00", now)).toBe(2);
    expect(daysSinceLastOrder(null, now)).toBeNull();
  });
  it("labels values and windows", () => {
    expect(discountValueLabel("percent", 10)).toBe("10%");
    expect(discountValueLabel("percent", 12.5)).toBe("12.5%");
    expect(discountValueLabel("fixed", 150)).toBe("Rs 150");
    expect(withinDaysLabel(1)).toBe("Within 1 day");
    expect(withinDaysLabel(7)).toBe("Within 7 days");
  });
});

describe("vouchers", () => {
  it("reads the batch state in API order", () => {
    expect(voucherBatchState({ active: true, expired: false, exhausted: false }).label).toBe("Active");
    expect(voucherBatchState({ active: true, expired: true, exhausted: false }).label).toBe("Expired");
    expect(voucherBatchState({ active: true, expired: false, exhausted: true }).label).toBe("Used up");
    expect(voucherBatchState({ active: false, expired: true, exhausted: true }).label).toBe("Inactive");
  });
  it("labels expiry against today", () => {
    expect(voucherExpiryLabel(null, now)).toBe("No expiry");
    expect(voucherExpiryLabel("2026-10-11", now)).toBe("Expires today");
    expect(voucherExpiryLabel("2026-12-31", now)).toBe("Expires 31 Dec 2026");
    expect(voucherExpiryLabel("2026-10-01", now)).toBe("Expired 1 Oct 2026");
  });
  it("labels voucher status and terms", () => {
    expect(voucherStatusLabel("issued")).toBe("Issued");
    expect(voucherStatusLabel("redeemed")).toBe("Redeemed");
    expect(voucherTerms({ value_kind: "percent", value: 20, min_spend_minor: 100000 })).toBe("20% off, minimum spend Rs 1,000");
    expect(voucherTerms({ value_kind: "fixed", value: 500, min_spend_minor: 0 })).toBe("Rs 500 off");
  });
});

describe("reviews", () => {
  it("shows the rating as a word", () => {
    expect(ratingWord(1)).toBe("Poor");
    expect(ratingWord(3)).toBe("Good");
    expect(ratingWord(5)).toBe("Excellent");
    expect(ratingWord(null)).toBe("Pending");
  });
  it("formats the average", () => {
    expect(averageRatingLabel(4.25)).toBe("4.3");
    expect(averageRatingLabel(null)).toBe("-");
  });
});

describe("whatsapp templates", () => {
  it("renders {variables} and {{variables}}", () => {
    expect(renderTemplate("{business_name}: {customer_name} owes Rs {{new_balance}}.", { business_name: "Cafe", customer_name: "Ali", new_balance: 1200 })).toBe("Cafe: Ali owes Rs 1200.");
  });
  it("leaves unknown names visible and blanks null values", () => {
    expect(renderTemplate("Hi {customer_name}, {unknown}", { customer_name: null })).toBe("Hi , {unknown}");
  });
  it("lists variables once, in order of use", () => {
    expect(templateVariables("{a} and {b} then {{a}}")).toEqual(["a", "b"]);
    expect(unknownVariables("{customer_name} {foo}", ["customer_name"])).toEqual(["foo"]);
  });
  it("inserts a variable at the caret", () => {
    expect(insertVariable("Hello ", 6, "customer_name")).toEqual({ text: "Hello {customer_name}", caret: 21 });
    expect(insertVariable("ab", 99, "x").text).toBe("ab{x}");
  });
  it("fills double braces whole, with no brace left around the value", () => {
    expect(renderTemplate("Salam {{customer_name}}", { customer_name: "Ali" })).toBe("Salam Ali");
  });
  // Manual and Bulk Send offer a template only when every variable in it can be filled there (29 Dec 2026 review:
  // login_otp went out to customers with "{code}" in it).
  it("says whether a template can be filled from the names given", () => {
    const customer = ["customer_name", "new_balance", "business_name"];
    expect(templateFits("{business_name}: {customer_name}, your balance is Rs {{new_balance}}.", customer)).toBe(true);
    expect(templateFits("Your EasAlpha code is {{code}}", customer)).toBe(false);
    expect(templateFits("Order {order_number} for {customer_name}", customer)).toBe(false);
    expect(templateFits("Order {order_number} for {customer_name}", [...customer, "order_number"])).toBe(true);
    expect(templateFits("No variables at all", [])).toBe(true);
  });
  // "account_read_only" fills from the business name alone, yet it is EasAlpha's notice to an owner, not a message for customers.
  it("offers a send screen only templates for customers that it can fill", () => {
    const list = [
      { name: "account_statement", body: "{business_name}: {customer_name}, your balance is Rs {new_balance}.", for_customers: true },
      { name: "account_receipt", body: "Order {order_number} for Rs {order_total}. New balance Rs {new_balance}.", for_customers: true },
      { name: "account_read_only", body: "{{business_name}}: your EasAlpha account is now read-only.", for_customers: false },
      { name: "login_otp", body: "Your EasAlpha code is {{code}}.", for_customers: false },
      { name: "older API, no flag", body: "Hello {customer_name}" },
    ];
    const customer = ["customer_name", "new_balance", "business_name"];
    expect(sendableTemplates(list, customer).map((t) => t.name)).toEqual(["account_statement", "older API, no flag"]);
    expect(sendableTemplates(list, [...customer, "order_number", "order_total"]).map((t) => t.name)).toEqual(["account_statement", "account_receipt", "older API, no flag"]);
    // Before the variable lists have loaded: still no notices for owners.
    expect(sendableTemplates(list, undefined).map((t) => t.name)).toEqual(["account_statement", "account_receipt", "older API, no flag"]);
    expect(sendableTemplates(undefined, customer)).toEqual([]);
  });
  // The server sends the business's own text when it has overridden a shared template, so that is the row to show,
  // preview and judge. Both rows carry the same name; the shared one was listed first.
  it("offers one row for each name: the business's own text over EasAlpha's, and EasAlpha's English over its Urdu", () => {
    const customer = ["customer_name", "new_balance", "business_name"];
    const order = [...customer, "order_number", "order_total", "link"];
    const list = [
      { id: "s1", name: "account_receipt", language: "en", shared: true, body: "Order {order_number} for Rs {order_total}. New balance Rs {new_balance}.", for_customers: true },
      { id: "o1", name: "account_receipt", language: "en", shared: false, body: "Thanks {customer_name}, your balance is Rs {new_balance}", for_customers: true },
      { id: "s2", name: "account_statement", language: "en", shared: true, body: "{business_name}: {customer_name}, your balance is Rs {new_balance}.", for_customers: true },
      { id: "o2", name: "account_statement", language: "en", shared: false, body: "{customer_name}, see {link}", for_customers: true },
      { id: "s3", name: "feedback_request", language: "ur", shared: true, body: "{customer_name} shukriya", for_customers: true },
      { id: "s4", name: "feedback_request", language: "en", shared: true, body: "Thank you {customer_name}", for_customers: true },
    ];
    // The override of account_receipt needs no order, so a bulk send may use it; the override of account_statement
    // needs a link no bulk send has, so it is not offered there (the server would refuse it), and EasAlpha's text is
    // not offered in its place.
    expect(sendableTemplates(list, customer).map((t) => t.id)).toEqual(["o1", "s4"]);
    expect(sendableTemplates(list, order).map((t) => t.id)).toEqual(["o1", "o2", "s4"]);
    expect(sendableTemplates(list, undefined).map((t) => t.id)).toEqual(["o1", "o2", "s4"]);
  });
});

describe("whatsapp message statuses", () => {
  it("offers the statuses a message can have, and none it cannot", () => {
    expect(MESSAGE_STATUSES.map((s) => s.value)).toEqual(["queued", "sent", "delivered", "read", "failed", "logged"]);
  });
  it("calls a stored-only message not sent, in a warning colour", () => {
    expect(messageStatusLabel("logged")).toBe("not sent");
    expect(messageStatusVariant("logged")).toBe("warning");
    expect(messageStatusLabel("queued")).toBe("waiting");
    expect(messageStatusLabel("delivered")).toBe("delivered");
    expect(messageStatusLabel(null)).toBe("-");
  });
});

describe("whatsapp phone link", () => {
  const link = (status: "disconnected" | "qr" | "connecting" | "connected" | "unavailable", linked = false, last_error: string | null = null, gateway_configured = true) => ({ status, linked, last_error, gateway_configured });

  it("reads Connected, Waiting for scan and Not connected", () => {
    expect(phoneLinkState(link("connected", true))).toEqual({ kind: "connected", label: "Connected", tone: "success" });
    expect(phoneLinkState(link("qr"))).toMatchObject({ kind: "scan", label: "Waiting for scan" });
    expect(phoneLinkState(link("disconnected"))).toMatchObject({ kind: "none", label: "Not connected" });
    expect(phoneLinkState(link("disconnected", false, "The code ran out before it was scanned. Start pairing for a new one."))).toMatchObject({ kind: "none" });
  });
  // The fault of 29 Dec 2026: a linked phone whose connection dropped read "Not connected" and the page stopped asking.
  it("reads Reconnecting for a linked phone that lost its connection", () => {
    expect(phoneLinkState(link("connecting", true, "The connection to WhatsApp closed (408). Reconnecting."))).toEqual({ kind: "reconnecting", label: "Reconnecting", tone: "warning" });
  });
  it("reads Connecting while a code is asked for, right after a scan and at a restart", () => {
    expect(phoneLinkState(link("connecting"))).toMatchObject({ kind: "opening", label: "Connecting" });
    expect(phoneLinkState(link("connecting", true))).toMatchObject({ kind: "opening", label: "Connecting" });
  });
  it("tells a linked phone that was stopped from one that was never linked", () => {
    expect(phoneLinkState(link("disconnected", true, "Another connection took over this WhatsApp link. Press Connect again."))).toEqual({ kind: "stopped", label: "Linked, not connected", tone: "danger" });
    expect(phoneLinkState(link("unavailable"))).toMatchObject({ kind: "unavailable", tone: "danger" });
  });
  it("keeps asking while something can still change by itself", () => {
    expect(phoneLinkPoll(undefined)).toBe(false);
    expect(phoneLinkPoll(link("qr"))).toBe(3000);
    expect(phoneLinkPoll(link("connecting"))).toBe(3000);
    expect(phoneLinkPoll(link("connecting", true, "The connection to WhatsApp closed (408). Reconnecting."))).toBe(3000);
    expect(phoneLinkPoll(link("connected", true))).toBe(30000);
    expect(phoneLinkPoll(link("unavailable"))).toBe(10000);
  });
  it("stops asking when only a person can change it", () => {
    expect(phoneLinkPoll(link("disconnected"))).toBe(false);
    expect(phoneLinkPoll(link("disconnected", true, "Another connection took over this WhatsApp link. Press Connect again."))).toBe(false);
    expect(phoneLinkPoll(link("unavailable", false, "Gateway not configured: set WHATSAPP_GATEWAY_URL", false))).toBe(false);
  });
});

describe("website config fields", () => {
  it("types fields from the key name before the value", () => {
    expect(websiteFieldType("identity", "theme_color", "#1976d2")).toBe("color");
    expect(websiteFieldType("delivery", "min_order_minor", 0)).toBe("money");
    expect(websiteFieldType("delivery", "free_above_minor", null)).toBe("money");
    expect(websiteFieldType("identity", "logo_key", null)).toBe("image");
    expect(websiteFieldType("mobile_app", "android_url", null)).toBe("url");
    expect(websiteFieldType("social", "facebook", null)).toBe("url");
    expect(websiteFieldType("location", "lat", null)).toBe("number");
    expect(websiteFieldType("identity", "description", null)).toBe("textarea");
    expect(websiteFieldType("contact", "email", null)).toBe("email");
    expect(websiteFieldType("whatsapp", "number", null)).toBe("phone");
  });
  it("ARFAPOS fields (24 Dec 2026): fixed choices, times and colours by key, spec labels and order", () => {
    expect(websiteFieldType("theme", "style", "classic")).toBe("select");
    expect(websiteFieldType("availability", "order_types", ["dine_in"])).toBe("choices");
    expect(websiteFieldType("availability", "opening_time", null)).toBe("time");
    expect(websiteFieldType("footer", "background_color", "#10294D")).toBe("color");
    expect(websiteFieldType("pricing", "tax_percent", null)).toBe("number");
    expect(websiteFieldLabel("style", "theme")).toBe("Theme");
    expect(websiteFieldLabel("phone", "contact")).toBe("Support Phone");
    expect(websiteFieldLabel("phone")).toBe("Phone");
    expect(orderedWebsiteKeys("pricing", ["show_prices", "min_order_minor", "currency_code", "tax_percent"])).toEqual(["currency_code", "tax_percent", "min_order_minor", "show_prices"]);
    expect(WEBSITE_GROUPS.map((g) => g.label)).toEqual(["Storefront", "Business", "Reach", "Advanced"]);
  });
  it("types the rest from the value", () => {
    expect(websiteFieldType("pages", "home", true)).toBe("switch");
    expect(websiteFieldType("seo", "keywords", [])).toBe("list");
    expect(websiteFieldType("delivery", "eta_minutes", 45)).toBe("number");
    expect(websiteFieldType("system", "analytics_id", null)).toBe("text");
  });
  it("labels keys and sections plainly", () => {
    expect(websiteFieldLabel("theme_color")).toBe("Theme colour");
    expect(websiteFieldLabel("free_above_minor")).toBe("Free above");
    expect(websiteFieldLabel("android_url")).toBe("Android URL");
    expect(websiteSectionLabel("signups")).toBe("Customer Sign-ups");
    expect(websiteSectionLabel("made_up")).toBe("Made Up");
  });
  it("round-trips lists one item per line, objects as JSON", () => {
    expect(listToText(["a", { label: "Menu", url: "/menu" }])).toBe('a\n{"label":"Menu","url":"/menu"}');
    expect(textToList('a\n\n{"label":"Menu","url":"/menu"}\n')).toEqual(["a", { label: "Menu", url: "/menu" }]);
  });
  it("slugs and picks readable text colours", () => {
    expect(slugify("Lahore Grill House!")).toBe("lahore-grill-house");
    expect(readableOn("#1976d2")).toBe("#ffffff");
    expect(readableOn("#ffeb3b")).toBe("#191c23");
    expect(readableOn("nope")).toBe("#ffffff");
  });
});
