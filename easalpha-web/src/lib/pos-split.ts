// Splitting one bill between several people at the till (a group of students, colleagues at one table). Pure, tested
// in pos-split.test.ts. Each person gets a part with their own method; a khata part goes on that person's own account.

export interface SplitPerson { id: string; name: string; phone: string | null; balance_minor?: number; credit_limit_minor?: number | null; is_walk_in?: boolean }

export interface SplitRow {
  key: string;
  /** Who this part is for; null until the cashier picks someone. */
  person: SplitPerson | null;
  /** The part in minor units. In an equal split every row is recomputed from the total; in a custom split the cashier types it. */
  amount_minor: number;
  method_code: string;
  reference: string;
}

/**
 * Equal shares in whole rupees (nothing owes Rs 92.80): the amount is divided by the people, each share rounded down to
 * the rupee, and the odd rupees go on the first person (the host, who is paying anyway). A total under a rupee a head
 * falls back to equal paisa so the parts still add up.
 */
export function splitEqually(total_minor: number, people: number): number[] {
  if (people <= 0 || total_minor <= 0) return [];
  let each = Math.floor(total_minor / people / 100) * 100;
  if (each <= 0) each = Math.floor(total_minor / people);
  const parts = Array.from({ length: people }, () => each);
  parts[0] += total_minor - each * people;
  return parts;
}

/** The rows with equal shares written in (the first row carries the rounding). */
export function applyEqualSplit(rows: SplitRow[], total_minor: number): SplitRow[] {
  const parts = splitEqually(total_minor, rows.length);
  return rows.map((r, i) => ({ ...r, amount_minor: parts[i] ?? 0 }));
}

export interface SplitCheck {
  assigned_minor: number;
  /** total minus assigned: positive when parts are still missing, negative when they add up to more than the bill. */
  left_minor: number;
  /** What stops the split from being taken, in the cashier's words; empty when it can be. */
  problems: string[];
}

/**
 * Whether the rows can be taken as payments: every row has a person and a positive amount, the parts add up to the
 * bill, a khata part is on a named account (never the walk-in), one method per row, references where a method needs
 * them, and offline no khata part that would pass the saved limit (the server cannot refuse it later without losing
 * the sale, as the single khata line is refused offline too).
 */
export function checkSplit(
  rows: SplitRow[], total_minor: number,
  methods: { code: string; kind: string; needs_reference?: boolean; works_offline?: boolean }[],
  opts: { offline?: boolean; money: (minor: number) => string },
): SplitCheck {
  const assigned_minor = rows.reduce((s, r) => s + Math.max(0, r.amount_minor), 0);
  const left_minor = total_minor - assigned_minor;
  const problems: string[] = [];
  if (rows.length < 2) problems.push("Add at least two people to split the bill.");
  rows.forEach((r, i) => {
    const who = r.person?.name ?? `Person ${i + 1}`;
    const method = methods.find((m) => m.code === r.method_code);
    if (!r.person) problems.push(`Person ${i + 1}: pick who this part is for.`);
    if (r.amount_minor <= 0) problems.push(`${who}: the part must be more than zero.`);
    if (!method) problems.push(`${who}: pick a payment method.`);
    if (method && opts.offline && method.works_offline === false) problems.push(`${who}: ${method.code} needs the internet.`);
    if (method?.needs_reference && !r.reference.trim()) problems.push(`${who}: ${method.code} needs a reference.`);
    if (method?.kind === "khata" && r.person) {
      if (r.person.is_walk_in) problems.push(`${who}: the walk-in customer has no account.`);
      const limit = r.person.credit_limit_minor;
      const balance = r.person.balance_minor;
      if (opts.offline && limit != null && balance !== undefined && balance + r.amount_minor > limit) problems.push(`${who}: ${opts.money(r.amount_minor)} on khata passes the limit of ${opts.money(limit)}. With no internet the till cannot take it; use cash or a smaller part.`);
      if (limit === 0) problems.push(`${who}: khata is not allowed for this customer.`);
    }
  });
  const ids = rows.map((r) => r.person?.id).filter(Boolean);
  if (new Set(ids).size !== ids.length) problems.push("The same person is listed twice. Give them one part.");
  if (rows.length >= 2 && left_minor > 0) problems.push(`${opts.money(left_minor)} is still to be split.`);
  if (left_minor < 0) problems.push(`The parts add up to ${opts.money(-left_minor)} more than the bill.`);
  return { assigned_minor, left_minor, problems };
}

/** Rows as the payment lines the server takes: one per person, the person on each, cash tendered as the part. */
export function splitToPayments(rows: SplitRow[], methods: { code: string; kind: string }[]): { method_code: string; amount_minor: number; tendered_minor?: number; reference?: string; customer_id?: string }[] {
  return rows.map((r) => {
    const cash = methods.find((m) => m.code === r.method_code)?.kind === "cash";
    return { method_code: r.method_code, amount_minor: r.amount_minor, tendered_minor: cash ? r.amount_minor : undefined, reference: r.reference.trim() || undefined, customer_id: r.person?.id };
  });
}
