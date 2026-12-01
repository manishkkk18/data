// Seat arithmetic for the delimitation calculator. Pure functions, no DOM.
//
// Every scenario is plain apportionment: hand out a total number of seats in proportion to
// population (largest-remainder / Hamilton method), with these optional rules:
//   - "small" units keep the seats they have today. Article 81(1)(b)'s proviso exempts states of
//     6 million people or fewer from the seats-to-population rule; UTs other than Delhi and
//     Jammu & Kashmir/Ladakh get their seats from Parliament, not by formula. The tiny ones
//     would get 1 seat by formula anyway.
//   - every unit gets at least 1 seat;
//   - optionally, no unit goes below the seats it has today.

export const SMALL_STATE = 6_000_000;
const FORMULA_UTS = new Set(["NCT of Delhi", "Jammu & Kashmir and Ladakh"]);

export const isSmall = (u, base) => (u.ut ? !FORMULA_UTS.has(u.name) : u[base] <= SMALL_STATE);

/**
 * @param units  [{name, seats, ut, pop1971, pop2011, pop2026}]
 * @param opts   {mode: "same"|"expand"|"uniform", total, uplift, base: "pop2011"|"pop2026",
 *                keepSmall: bool, noLoss: bool}
 * @returns Map name -> seats
 */
export function allocate(units, opts) {
  const out = new Map();
  const { base } = opts;
  const fixed = units.filter((u) => opts.keepSmall && isSmall(u, base));
  for (const u of fixed) out.set(u.name, u.seats);
  let free = units.filter((u) => !out.has(u.name));

  if (opts.mode === "uniform") {
    for (const u of free) out.set(u.name, Math.max(1, Math.round(u.seats * (1 + opts.uplift))));
    return out;
  }

  const total = opts.mode === "same" ? 543 : opts.total;
  let remaining = total - fixed.reduce((s, u) => s + u.seats, 0);
  // Lower bounds: 1 seat, or today's seats under "no state loses". Units whose share falls
  // below their bound are pinned there and the rest re-shared, until nobody is below.
  const floor = (u) => (opts.noLoss ? Math.max(1, u.seats) : 1);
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

/** Seats reserved for women in a unit: one-third "as nearly as may be" (Article 330A). */
export const womenSeats = (n) => Math.round(n / 3);
