// Seat arithmetic for the delimitation calculator. Pure functions, no DOM; tested by
// tests/alloc.test.mjs (run: node apps/elections/tests/alloc.test.mjs).
//
// Scenarios (opts.mode):
//   "same"    543 seats shared among all units in proportion to population.
//   "bill"    the 2026 bill's design: 815 seats shared among the STATES only; UTs keep the
//             seats they have today. The bill capped UT seats at 35 but did not fix them, so
//             holding them is an assumption, stated on the page.
//   "expand"  an illustrative total (opts.total) shared among all units by population.
//   "uniform" every unit's seats raised by opts.uplift and rounded half up. No population
//             rule applies, so the small-state rule is ignored.
// Shared rules:
//   - largest-remainder (Hamilton) apportionment; every unit gets at least 1 seat;
//   - opts.keepSmall: "small" units keep today's seats. Article 81(1)(b)'s proviso exempts
//     states of 60 lakh people or fewer from the seats-to-population rule; UTs other than Delhi
//     and Jammu & Kashmir/Ladakh get their seats from Parliament, not by formula;
//   - opts.noLoss ("expand" only): no unit goes below today's seats.

export const SMALL_STATE = 6_000_000;
export const BILL_STATE_SEATS = 815;
export const BILL_UT_CAP = 35;
const FORMULA_UTS = new Set(["NCT of Delhi", "Jammu & Kashmir and Ladakh"]);

/** A unit Article 81's proviso (states) or Parliament (most UTs) takes out of the formula. */
export const isSmall = (u, base) => (u.ut ? !FORMULA_UTS.has(u.name) : u[base] <= SMALL_STATE);

/** Does this unit keep today's seats by rule under these options? */
export function keptByRule(u, opts) {
  if (opts.mode === "uniform") return false;
  if (opts.mode === "bill" && u.ut) return true;
  return Boolean(opts.keepSmall) && isSmall(u, opts.base);
}

/** Share `total` seats among `units` by `base` population, after pinning units kept by rule. */
function share(units, total, opts, floor) {
  const out = new Map();
  const { base } = opts;
  for (const u of units) if (keptByRule(u, opts)) out.set(u.name, u.seats);
  let free = units.filter((u) => !out.has(u.name));
  let remaining = total - units.filter((u) => out.has(u.name)).reduce((s, u) => s + u.seats, 0);
  // Units whose proportional share falls below their floor are pinned at it and the rest
  // re-shared, until nobody is below.
  for (;;) {
    const pop = free.reduce((s, u) => s + u[base], 0);
    const pinned = free.filter((u) => (u[base] / pop) * remaining < floor(u));
    if (!pinned.length) break;
    for (const u of pinned) { out.set(u.name, floor(u)); remaining -= floor(u); }
    free = free.filter((u) => !out.has(u.name));
    if (remaining <= 0 || !free.length) break;
  }
  if (free.length && remaining > 0) {
    const pop = free.reduce((s, u) => s + u[base], 0);
    const q = free.map((u) => ({ u, q: (u[base] / pop) * remaining }));
    q.forEach((x) => (x.n = Math.floor(x.q)));
    let left = remaining - q.reduce((s, x) => s + x.n, 0);
    q.sort((a, b) => (b.q - b.n) - (a.q - a.n) || b.u[base] - a.u[base]);
    for (const x of q) { if (left <= 0) break; x.n += 1; left -= 1; }
    for (const x of q) out.set(x.u.name, x.n);
  }
  for (const u of free) if (!out.has(u.name)) out.set(u.name, floor(u));
  return out;
}

/**
 * @param units  [{name, seats, ut, pop1971, pop2011, pop2026}]
 * @param opts   {mode, total?, uplift?, base: "pop1971"|"pop2011"|"pop2026", keepSmall?, noLoss?}
 * @returns Map name -> seats
 */
export function allocate(units, opts) {
  if (opts.mode === "uniform") {
    // Round half up, so a 1-seat unit becomes 2 at +50%.
    return new Map(units.map((u) => [u.name, Math.max(1, Math.floor(u.seats * (1 + opts.uplift) + 0.5 + 1e-9))]));
  }
  if (opts.mode === "bill") {
    const states = share(units.filter((u) => !u.ut), BILL_STATE_SEATS, opts, () => 1);
    for (const u of units.filter((x) => x.ut)) states.set(u.name, u.seats);
    return states;
  }
  const total = opts.mode === "same" ? 543 : opts.total;
  const floor = (u) => (opts.mode === "expand" && opts.noLoss ? Math.max(1, u.seats) : 1);
  return share(units, total, opts, floor);
}

/** Seats reserved for women nationally: one-third of the House (106th Amendment). */
export const womenTotal = (total) => Math.round(total / 3);
/** Per state: "as nearly as may be, one-third" (Article 330A), shown rounded. */
export const womenSeats = (n) => Math.round(n / 3);

/**
 * The vote value gap: most people per MP divided by fewest, among states of over 60 lakh
 * people (the states whose seats follow population). `seatsOf` maps a unit to its seats.
 */
export function voteGap(units, base, seatsOf) {
  const big = units.filter((u) => !u.ut && u[base] > SMALL_STATE).map((u) => ({ u, ppm: u[base] / seatsOf(u) }));
  big.sort((a, b) => b.ppm - a.ppm);
  return { ratio: big[0].ppm / big.at(-1).ppm, hi: big[0], lo: big.at(-1) };
}
