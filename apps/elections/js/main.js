// India Votes, part 1: the delimitation calculator.
import { allocate, keptByRule, womenSeats, womenTotal, voteGap, BILL_STATE_SEATS, BILL_UT_CAP } from "./alloc.js";
import { TILES, COLS, ROWS } from "./tiles.js";

const css = getComputedStyle(document.documentElement);
const tok = (n) => css.getPropertyValue(`--${n}`).trim();
const C = { gain: tok("gain"), loss: tok("loss"), steel: tok("steel"), today: tok("today"), accent: tok("accent"), ink: tok("ink"), rule: tok("rule"),
  paper: tok("paper"), neutral: tok("paper-3"), years: { pop1971: tok("y1971"), pop2011: tok("y2011"), pop2026: tok("y2026") } };
const YEARS = [["pop1971", "1971"], ["pop2011", "2011"], ["pop2026", "2026 (projected)"]];
const REGIONS = ["North", "Central", "East", "Northeast", "West", "South"];
const BASE_LABEL = { pop2011: "Census 2011", pop2026: "projected 2026" };

const int = (v) => Math.round(v).toLocaleString("en-IN");
const lakh = (v) => `${(v / 1e5).toFixed(1)} lakh`;
const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
const times = (v) => `${v.toFixed(1)}×`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const short = (n) => (innerWidth < 560 ? n.replace("Andhra Pradesh & Telangana", "AP + Telangana").replace("Dadra & Nagar Haveli and Daman & Diu", "DNH & Daman Diu") : n)
  .replace("Jammu & Kashmir and Ladakh", "J&K and Ladakh").replace("Dadra & Nagar Haveli and Daman & Diu", "DNH and Daman & Diu")
  .replace("Andhra Pradesh & Telangana", "Andhra Pradesh + Telangana").replace("Andaman & Nicobar Islands", "Andaman & Nicobar");
const track = (name) => window.goatcounter?.count?.({ path: `india-votes/${name}`, title: name, event: true });
const $ = (id) => document.getElementById(id);

function tooltip(tipEl, container) {
  return {
    show(html, x, y) {
      tipEl.innerHTML = html; tipEl.hidden = false;
      const cw = container.clientWidth, w = tipEl.offsetWidth, h = tipEl.offsetHeight;
      let left = x + 14; if (left + w > cw) left = Math.max(0, x - w - 14);
      let top = y - h - 10; if (top < 0) top = y + 16;
      tipEl.style.left = `${left}px`; tipEl.style.top = `${top}px`;
    },
    hide() { tipEl.hidden = true; },
  };
}
const rel = (ev, el) => { const r = el.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
/** Tooltip position for keyboard focus: the element's centre, relative to the container. */
const relEl = (target, el) => { const r = target.getBoundingClientRect(), c = el.getBoundingClientRect(); return [r.left + r.width / 2 - c.left, r.top - c.top]; };
function onResize(el, fn) {
  let w = el.clientWidth, t;
  new ResizeObserver(() => { if (el.clientWidth === w) return; w = el.clientWidth; clearTimeout(t); t = setTimeout(fn, 120); }).observe(el);
}
function segmented(el, onChange) {
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.getAttribute("aria-pressed") === "true") return;
    setPressed(el, b.dataset.v);
    onChange(b.dataset.v);
  });
}
const setPressed = (el, v) => el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === v)));

const data = await (await fetch("data/states.json")).json();
const U = data.units;
const ppm = (u, y) => u[y] / u.seats;
const byName = new Map(U.map((u) => [u.name, u]));

// ---------------------------------------------------------------- tile map (shared)
function tileColour(r, maxAbs) {
  if (r.kept) return C.steel;
  if (r.d === 0) return C.neutral;
  const t = Math.min(1, Math.abs(r.d) / maxAbs);
  return d3.interpolateLab(C.neutral, r.d > 0 ? C.gain : C.loss)(0.25 + 0.75 * t);
}
const textOn = (fill) => (d3.lab(fill).l < 58 ? "#fff" : C.ink);

/** Draws the tile map of `rows` ({u, now, next, d, kept}) into `el`. `tip` is optional. */
function drawTiles(el, rows, tip, label) {
  const W = el.clientWidth, gap = 3;
  const cell = Math.min(64, (W - gap) / COLS);
  const H = cell * ROWS;
  const maxAbs = d3.max(rows.filter((r) => !r.kept), (r) => Math.abs(r.d)) || 1;
  const svg = d3.select(el).html("").append("svg").attr("width", cell * COLS).attr("height", H).attr("role", "img")
    .attr("aria-label", label);
  const g = svg.selectAll("g").data(rows).join("g").attr("class", "tile")
    .attr("transform", (r) => `translate(${TILES[r.u.name][1] * cell},${TILES[r.u.name][2] * cell})`);
  g.append("rect").attr("width", cell - gap).attr("height", cell - gap).attr("rx", 5).attr("fill", (r) => tileColour(r, maxAbs));
  const small = cell < 40;
  g.append("text").attr("x", (cell - gap) / 2).attr("y", (cell - gap) / 2 - (small ? 1 : 3)).attr("fill", (r) => textOn(tileColour(r, maxAbs)))
    .style("font-size", small ? "10px" : null).text((r) => TILES[r.u.name][0]);
  g.append("text").attr("class", "n").attr("x", (cell - gap) / 2).attr("y", (cell - gap) / 2 + (small ? 10 : 13)).attr("fill", (r) => textOn(tileColour(r, maxAbs)))
    .style("font-size", small ? "9.5px" : null).text((r) => r.next);
  if (!tip) return;
  const html = (r) => `<b>${esc(r.u.name)}</b><div class="row"><span>Seats today</span><span>${r.now}</span></div>` +
    `<div class="row"><span>Under this scenario</span><span>${r.next} (${signed(r.d)})</span></div>` +
    (r.kept ? `<div class="dim">${keptWhy(r.u)}</div>` : "");
  g.attr("tabindex", 0).attr("role", "button").attr("aria-label", (r) => `${r.u.name}: ${r.now} seats today, ${r.next} under this scenario`)
    .on("pointermove", (ev, r) => { const [x, y] = rel(ev, el.parentElement); tip.show(html(r), x, y); })
    .on("pointerleave blur", () => tip.hide())
    .on("focus", (ev, r) => { const [x, y] = relEl(ev.currentTarget, el.parentElement); tip.show(html(r), x, y); });
}
const keptWhy = (u) => (S.mode === "bill" && u.ut ? "UT: holds today's seats (assumption; the bill set only a 35-seat cap)"
  : u.ut ? "Keeps today's seats: UT seats are set by Parliament" : "Keeps today's seats: state of 60 lakh or fewer (Article 81)");

// ---------------------------------------------------------------- hero
const heroOpts = { mode: "same", base: "pop2011", keepSmall: true };
const heroMap = allocate(U, heroOpts);
const heroRows = U.map((u) => ({ u, now: u.seats, next: heroMap.get(u.name), kept: keptByRule(u, heroOpts) })).map((r) => ({ ...r, d: r.next - r.now }));
const gapToday = voteGap(U, "pop2026", (u) => u.seats);
{
  const { hi, lo } = gapToday;
  $("stat-hi").textContent = lakh(hi.ppm).replace(" lakh", "L");
  $("stat-hi-name").textContent = `per MP in ${short(hi.u.name)}`;
  $("stat-lo").textContent = lakh(lo.ppm).replace(" lakh", "L");
  $("stat-lo-name").textContent = `per MP in ${short(lo.u.name)}`;
  $("stat-gap-cap").textContent = `The most and fewest people per MP among states of over 60 lakh people. (L = lakh; 10 lakh = 1 million.)`;

  const m26 = allocate(U, { mode: "same", base: "pop2026", keepSmall: true });
  const g26 = voteGap(U, "pop2026", (u) => m26.get(u.name));
  $("stat-vgap").textContent = times(gapToday.ratio);
  const g11 = voteGap(U, "pop2011", (u) => u.seats);
  $("stat-vgap-cap").textContent = `With today's seats and projected 2026 population, an MP from ${short(hi.u.name)} represents ${times(gapToday.ratio)} as many people as one from ${short(lo.u.name)}. ` +
    `Re-sharing the 543 seats on that population would bring the gap down to ${times(g26.ratio)}. (On the Census 2011 count, the calculator's default, today's gap is ${times(g11.ratio)}.)`;

  const s = [...heroRows].sort((a, b) => b.d - a.d);
  const g = s[0], l = s.at(-1);
  $("stat-gain").textContent = signed(g.d);
  $("stat-gain-name").textContent = `${short(g.u.name)} (${g.now} → ${g.next})`;
  $("stat-loss").textContent = signed(l.d);
  $("stat-loss-name").textContent = `${short(l.u.name)} (${l.now} → ${l.next})`;
  $("stat-move-cap").textContent = `${d3.sum(heroRows, (r) => Math.max(0, r.d))} of the 543 seats would change states. The calculator shows every state and the other scenarios.`;

  const el = $("hero-tiles");
  const draw = () => el.offsetParent && drawTiles(el, heroRows, null, "Tile map: seats per state if today's 543 were shared on the 2011 census. The calculator below gives every figure.");
  draw();
  onResize(el, draw);
}

// ---------------------------------------------------------------- 1. people per MP
{
  const el = $("weight-chart");
  const tip = tooltip($("weight-tip"), el.parentElement);
  const avg = data.india.pop2026 / 543;
  const hl = new Set([gapToday.hi.u.name, gapToday.lo.u.name]);
  let sort = "ppm";
  const growth = (u) => u.pop2026 / u.pop1971;
  $("weight-legend").innerHTML = YEARS.map(([k, l]) => `<span class="key"><span class="${k === "pop1971" ? "ring" : "dot"}" style="${k === "pop1971" ? "" : `background:${C.years[k]}`}"></span>${l}</span>`).join("");
  segmented($("wsort"), (v) => { sort = v; draw(); track(`wsort-${v}`); });

  const k = byName.get("Kerala"), tn = byName.get("Tamil Nadu");
  const top3 = [...U].filter((u) => !u.ut && u.pop2026 > 6e6).sort((a, b) => ppm(b, "pop2026") - ppm(a, "pop2026")).slice(0, 3);
  $("weight-lede").innerHTML =
    `On the 1971 census most states had close to the national average of ${lakh(data.india.pop1971 / 543)} people per MP. ` +
    `By 2026 the average is projected at <b>${lakh(avg)}</b>, but it ranges from ${top3.map((u) => `${short(u.name)} (${lakh(ppm(u, "pop2026"))})`).join(", ")} ` +
    `down to Kerala (${lakh(ppm(k, "pop2026"))}) and Tamil Nadu (${lakh(ppm(tn, "pop2026"))}), whose populations grew more slowly.`;

  function draw() {
    const rows = [...U].sort(sort === "ppm" ? (a, b) => ppm(b, "pop2026") - ppm(a, "pop2026") : (a, b) => growth(b) - growth(a));
    const W = el.clientWidth, narrow = W < 560;
    const M = { t: 26, r: 50, b: 8, l: narrow ? 128 : 210 }, rh = 22;
    const H = M.t + rows.length * rh + M.b;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (u) => ppm(u, "pop2026")) * 1.02]).range([M.l, W - M.r]).nice();
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "People per Lok Sabha seat in each state in 1971, 2011 and 2026. The table under the calculator gives the figures.");
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${M.t - 6})`)
      .call(d3.axisTop(x).ticks(narrow ? 4 : 7).tickFormat((v) => (v ? `${v / 1e5}L` : "0")).tickSize(0)).call((g) => g.select(".domain").remove());
    svg.append("g").attr("class", "grid").selectAll("line").data(x.ticks(narrow ? 4 : 7)).join("line")
      .attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("line").attr("x1", x(avg)).attr("x2", x(avg)).attr("y1", M.t - 2).attr("y2", H - M.b)
      .attr("stroke", C.ink).attr("stroke-dasharray", "3 3").attr("opacity", .55);
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("class", (u) => `row${hl.has(u.name) ? " hl" : ""}`)
      .attr("transform", (_, i) => `translate(0,${M.t + i * rh})`);
    g.append("rect").attr("class", "hit").attr("x", 0).attr("width", W).attr("height", rh).attr("rx", 3);
    g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", rh / 2).attr("dy", ".35em").attr("text-anchor", "end").text((u) => short(u.name));
    g.append("line").attr("x1", (u) => x(Math.min(ppm(u, "pop1971"), ppm(u, "pop2026")))).attr("x2", (u) => x(Math.max(ppm(u, "pop1971"), ppm(u, "pop2026"))))
      .attr("y1", rh / 2).attr("y2", rh / 2).attr("stroke", C.rule).attr("stroke-width", 2);
    // 1971 as a hollow ring, 2011 and 2026 filled: the legend doesn't rely on colour alone.
    g.append("circle").attr("cx", (u) => x(ppm(u, "pop1971"))).attr("cy", rh / 2).attr("r", 4.5).attr("fill", C.paper).attr("stroke", C.years.pop1971).attr("stroke-width", 2);
    for (const k of ["pop2011", "pop2026"])
      g.append("circle").attr("cx", (u) => x(ppm(u, k))).attr("cy", rh / 2).attr("r", 5).attr("fill", C.years[k]).attr("stroke", "#fff").attr("stroke-width", 1.5);
    g.append("text").attr("class", "end").attr("x", (u) => x(Math.max(ppm(u, "pop2026"), ppm(u, "pop1971"), ppm(u, "pop2011"))) + 9).attr("y", rh / 2).attr("dy", ".35em")
      .text((u) => `${(ppm(u, "pop2026") / 1e5).toFixed(1)}L`);
    g.on("pointermove", (ev, u) => {
      const [px, py] = rel(ev, el.parentElement);
      tip.show(`<b>${esc(u.name)}</b><div class="dim">${u.seats} seat${u.seats > 1 ? "s" : ""} today</div>` +
        YEARS.map(([k, l]) => `<div class="row"><span><i style="background:${C.years[k]}"></i>${l}</span><span>${lakh(ppm(u, k))}</span></div>`).join("") +
        `<div class="row"><span>Population growth 1971–2026</span><span>${growth(u).toFixed(1)}×</span></div>` +
        `<div class="dim">India average 2026: ${lakh(avg)}</div>`, px, py);
    }).on("pointerleave", () => tip.hide());
  }
  draw();
  onResize(el, draw);
}

// ---------------------------------------------------------------- 2. calculator
const DEFAULT = { mode: "same", total: 815, uplift: 0.5, base: "pop2011", keepSmall: true, noLoss: false };
const S = { ...DEFAULT };
const MODE_HELP = {
  same: "Today's 543 seats, re-shared among all states and UTs by population.",
  bill: `The 2026 bill's design: ${BILL_STATE_SEATS} seats shared among the 28 states by population. The bill allowed up to ${BILL_UT_CAP} seats for UTs but did not fix them; here the UTs keep today's 19 (an assumption), counted separately.`,
  expand: "Illustrative: all states and UTs share this total by population.",
  uniform: "Every state and UT gets the same percentage rise, rounded half up, so a 1-seat UT becomes 2 at +50%. Shares barely move.",
};
const MODE_NAME = { same: "Keep 543 seats", bill: "Bill's design", expand: "Illustrative total", uniform: "Same rise everywhere" };

// URL hash: #calc=same-2011-keep, bill-2026-keep, expand-815-2011-keep-noloss, uniform-50-2011
function encode() {
  const p = [S.mode];
  if (S.mode === "expand") p.push(S.total);
  if (S.mode === "uniform") p.push(Math.round(S.uplift * 100));
  p.push(S.base.slice(3));
  if (S.mode !== "uniform") p.push(S.keepSmall ? "keep" : "all");
  if (S.mode === "expand" && S.noLoss) p.push("noloss");
  return p.join("-");
}
function decode(hash) {
  const m = /^#calc=([a-z0-9-]+)$/.exec(hash);
  if (!m) return null;
  const [mode, ...rest] = m[1].split("-");
  if (!MODE_HELP[mode]) return null;
  const s = { ...DEFAULT, mode };
  const nums = rest.filter((x) => /^\d+$/.test(x));
  if (mode === "expand" && nums[0]) s.total = Math.min(1000, Math.max(543, +nums[0]));
  if (mode === "uniform" && nums[0]) s.uplift = Math.min(100, Math.max(0, +nums[0])) / 100;
  if (rest.includes("2026")) s.base = "pop2026";
  if (rest.includes("all")) s.keepSmall = false;
  s.noLoss = rest.includes("noloss");
  return s;
}
function syncControls() {
  setPressed($("mode"), S.mode);
  setPressed($("base"), S.base);
  $("total").value = S.total;
  $("uplift").value = Math.round(S.uplift * 100);
  $("keep-small").checked = S.keepSmall;
  $("no-loss").checked = S.noLoss;
}

let interacted = false;
const changed = (name) => { interacted = true; if (name) track(name); update(); };
segmented($("mode"), (v) => { S.mode = v; changed(`mode-${v}`); });
segmented($("base"), (v) => { S.base = v; changed(`base-${v}`); });
$("total").addEventListener("input", (e) => { S.total = +e.target.value; changed(); });
$("uplift").addEventListener("input", (e) => { S.uplift = e.target.value / 100; changed(); });
$("keep-small").addEventListener("change", (e) => { S.keepSmall = e.target.checked; changed("keep-small"); });
$("no-loss").addEventListener("change", (e) => { S.noLoss = e.target.checked; changed("no-loss"); });
document.querySelector(".presets").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  S.total = +b.dataset.t; $("total").value = S.total; changed("preset");
});
$("copy-link").addEventListener("click", async () => {
  const url = `${location.origin}${location.pathname}#calc=${encode()}`;
  history.replaceState(null, "", `#calc=${encode()}`);
  try { await navigator.clipboard.writeText(url); $("share-msg").textContent = "Link copied"; }
  catch { $("share-msg").textContent = url; }
  track("copy-link");
});
let pinned = null;
$("pin").addEventListener("click", () => {
  if (pinned) { pinned = null; } else { pinned = { label: describe(), seats: new Map(result.map((r) => [r.u.name, r.next])) }; $("table-view").open = true; }
  $("pin").setAttribute("aria-pressed", String(Boolean(pinned)));
  $("pin").textContent = pinned ? "Unpin" : "Pin to compare";
  $("share-msg").textContent = pinned ? "Pinned. Change the settings to compare in the table." : "";
  track(pinned ? "pin" : "unpin");
  table();
});
addEventListener("hashchange", () => { const s = decode(location.hash); if (s) { Object.assign(S, s); syncControls(); update(); } });

const describe = () => S.mode === "same" ? `543 seats, ${BASE_LABEL[S.base]}${S.keepSmall ? "" : ", no exemptions"}`
  : S.mode === "bill" ? `Bill's design (${BILL_STATE_SEATS} + UTs), ${BASE_LABEL[S.base]}`
  : S.mode === "expand" ? `${S.total} seats, ${BASE_LABEL[S.base]}${S.noLoss ? ", no state loses" : ""}`
  : `Same ${Math.round(S.uplift * 100)}% rise everywhere`;

let result = [];
let keptOpen = false;
const changeEl = $("change-chart"), regionEl = $("region-chart"), calcTiles = $("calc-tiles");
const ctip = tooltip($("change-tip"), changeEl.parentElement);
const rtip = tooltip($("region-tip"), regionEl.parentElement);
const ttip = tooltip($("tiles-tip"), calcTiles.parentElement);

function update() {
  $("total-ctl").hidden = S.mode !== "expand";
  $("uplift-ctl").hidden = S.mode !== "uniform";
  $("noloss-wrap").hidden = S.mode !== "expand";
  $("total-out").textContent = S.total;
  $("uplift-out").textContent = `${Math.round(S.uplift * 100)}%`;
  $("mode-help").textContent = MODE_HELP[S.mode];
  const uni = S.mode === "uniform";
  $("keep-small").disabled = uni;
  $("keep-small-wrap").title = uni ? "Not used in a uniform rise: no population rule applies, so every unit rises by the same share." : "";
  $("keep-small-why").hidden = !uni;

  const opts = { ...S, noLoss: S.mode === "expand" && S.noLoss };
  const m = allocate(U, opts);
  result = U.map((u) => ({ u, now: u.seats, next: m.get(u.name), kept: keptByRule(u, opts) })).map((r) => ({ ...r, d: r.next - r.now }));
  if (interacted) history.replaceState(null, "", `#calc=${encode()}`);
  $("share-msg").textContent = pinned ? `Pinned: ${pinned.label}` : "";
  tiles(); drawTileMap(); drawChange(); table(); drawRegions();
}

function tiles() {
  const total = d3.sum(result, (r) => r.next);
  const g0 = voteGap(U, S.base, (u) => u.seats), g1 = voteGap(U, S.base, (u) => result.find((r) => r.u === u).next);
  const shareUp = [...result].sort((a, b) => (b.next / total - b.now / 543) - (a.next / total - a.now / 543));
  const winner = shareUp[0], loser = shareUp.at(-1);
  const pp = (r) => (r.next / total - r.now / 543) * 100;
  const pts = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} pts`;
  const utSeats = d3.sum(result.filter((r) => r.u.ut), (r) => r.next);
  const tile = (label, big, cap) => `<div class="tile"><p class="t-label">${label}</p><p class="t-big">${big}</p><p class="t-cap">${cap}</p></div>`;
  $("tiles").innerHTML =
    tile(`Vote value gap, ${BASE_LABEL[S.base]}`, `${times(g0.ratio)} → ${times(g1.ratio)}`,
      `Most ÷ fewest people per MP among states of over 60 lakh: today's seats, then this scenario. Today: ${short(g0.hi.u.name)} vs ${short(g0.lo.u.name)}; here: ${short(g1.hi.u.name)} vs ${short(g1.lo.u.name)}.`) +
    tile("Lok Sabha seats", int(total), S.mode === "bill" ? `${total - utSeats} from states + ${utSeats} from UTs (held at today's seats)`
      : total === 543 ? "Same as today" : `${signed(total - 543)} on today's 543${uni() && total !== Math.round(543 * (1 + S.uplift)) ? `; rounding each unit up adds ${total - Math.round(543 * (1 + S.uplift))}` : ""}`) +
    tile("Lok Sabha : Rajya Sabha", `${(total / data.rajya_sabha).toFixed(1)} : 1`, `Today 2.2 : 1 (Rajya Sabha: ${data.rajya_sabha} members). Matters in joint sittings.`) +
    tile("Seats for women", `${int(womenTotal(total))}`, `One-third of ${int(total)}, once the 106th Amendment takes effect`) +
    (uni()
      ? tile("Shares barely move", `±${d3.max(result, (r) => Math.abs(pp(r))).toFixed(1)} pts`,
        "The largest change in any state's or UT's share of all seats: a uniform rise keeps today's proportions, apart from rounding.")
      : tile("Biggest change in share", pts(pp(winner)),
        `${short(winner.u.name)} (${winner.now} → ${winner.next}). Biggest fall: ${short(loser.u.name)}, ${pts(pp(loser))} (${loser.now} → ${loser.next}).`));

  $("announce").textContent = `${describe()}: ${int(total)} seats. Vote value gap ${times(g0.ratio)} today, ${times(g1.ratio)} under this scenario. ` +
    `Biggest share gain ${short(winner.u.name)}, ${winner.next} seats; biggest fall ${short(loser.u.name)}, ${loser.next} seats.`;

  const kept = result.filter((r) => r.kept);
  const how = S.mode === "same" ? `The 543 seats shared by ${BASE_LABEL[S.base]} population`
    : S.mode === "bill" ? `${BILL_STATE_SEATS} seats shared among the states by ${BASE_LABEL[S.base]} population. UTs are held at today's ${utSeats} seats, an assumption: the bill set only a ${BILL_UT_CAP}-seat cap. So Delhi stays at ${delhi.seats}, although its share of India's population would give it about ${Math.round((delhi[S.base] / data.india[S.base]) * BILL_STATE_SEATS)} of ${BILL_STATE_SEATS} seats`
    : S.mode === "expand" ? `Illustrative: ${S.total} seats shared among all states and UTs by ${BASE_LABEL[S.base]} population${S.noLoss ? ", with no state going below today's seats" : ""}`
    : `Every state and UT's seats raised by ${Math.round(S.uplift * 100)}% and rounded half up, so 1-seat units ${Math.floor(1 + S.uplift + 0.5) > 1 ? `become ${Math.floor(1 + S.uplift + 0.5)}` : "stay at 1"} and the total is ${total}`;
  $("change-note").textContent = `${how}. ${kept.length ? `${kept.length} small states and UTs keep today's seats (grey; the summary row opens to list them).` : "No unit is exempt."} ` +
    `Bars show the change from today's seats; the number is the new total.${S.mode !== "same" ? " When the House grows, almost every state gains seats: the share chart below shows who gains relative to the rest." : ""}`;
}
const uni = () => S.mode === "uniform";
const delhi = byName.get("NCT of Delhi");

function drawTileMap() {
  drawTiles(calcTiles, result, ttip, `Tile map of seats per state and UT under this scenario: ${describe()}. The table below gives every figure.`);
}

function drawChange() {
  const el = changeEl, W = el.clientWidth, narrow = W < 560;
  const formula = result.filter((r) => !r.kept).sort((a, b) => b.d - a.d || b.u.pop2011 - a.u.pop2011);
  const kept = result.filter((r) => r.kept).sort((a, b) => b.u.pop2011 - a.u.pop2011);
  const rows = [...formula];
  if (kept.length) rows.push({ summary: true }, ...(keptOpen ? kept : []));
  const M = { t: 24, r: 44, b: 8, l: narrow ? 128 : 210 }, rh = 21;
  const H = M.t + rows.length * rh + M.b;
  const ds = result.map((r) => r.d), ext = d3.max(ds, Math.abs) || 1;
  const x = d3.scaleLinear().domain([Math.min(-ext * .1, d3.min(ds)), Math.max(ext * .1, d3.max(ds))]).range([M.l, W - M.r]).nice();
  const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", "Change in Lok Sabha seats per state under the chosen scenario. The table below gives every figure.");
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${M.t - 6})`)
    .call(d3.axisTop(x).ticks(narrow ? 4 : 8).tickFormat((v) => signed(v)).tickSize(0)).call((g) => g.select(".domain").remove());
  svg.append("g").attr("class", "grid").selectAll("line").data(x.ticks(narrow ? 4 : 8)).join("line").attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
  svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", M.t - 2).attr("y2", H - M.b).attr("stroke", C.ink).attr("stroke-width", 1);
  const all = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (_, i) => `translate(0,${M.t + i * rh})`)
    .attr("class", (r) => (r.summary ? "summary" : "row"));
  all.append("rect").attr("class", "hit").attr("x", 0).attr("width", W).attr("height", rh).attr("rx", 3);

  const sum = all.filter((r) => r.summary);
  const keptSeats = d3.sum(kept, (r) => r.next);
  const keptChange = d3.sum(kept, (r) => r.d);
  sum.attr("tabindex", 0).attr("role", "button").attr("aria-expanded", String(keptOpen))
    .attr("aria-label", `${kept.length} small states and UTs kept by rule, ${keptSeats} seats. ${keptOpen ? "Hide" : "Show"} them.`);
  sum.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", rh / 2).attr("dy", ".35em").attr("text-anchor", "end")
    .text(`${keptOpen ? "▾" : "▸"} ${kept.length} ${narrow ? "kept by rule" : "small states & UTs"}`);
  sum.append("circle").attr("cx", x(0)).attr("cy", rh / 2).attr("r", 3.5).attr("fill", C.steel);
  sum.append("text").attr("class", "val").attr("x", x(0) + 8).attr("y", rh / 2).attr("dy", ".35em")
    .text(keptChange === 0 ? `unchanged, ${keptSeats} seats` : `${signed(keptChange)}, ${keptSeats} seats`);
  const toggle = () => { keptOpen = !keptOpen; drawChange(); el.querySelector(".summary")?.focus(); };
  sum.on("click", toggle).on("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); } });

  const g = all.filter((r) => !r.summary);
  g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", rh / 2).attr("dy", ".35em").attr("text-anchor", "end").text((r) => short(r.u.name));
  g.filter((r) => r.d !== 0).append("rect")
    .attr("x", (r) => Math.min(x(0), x(r.d))).attr("width", (r) => Math.abs(x(r.d) - x(0))).attr("y", 4).attr("height", rh - 8).attr("rx", 3)
    .attr("fill", (r) => (r.kept ? C.steel : r.d > 0 ? C.gain : C.loss));
  g.filter((r) => r.d === 0).append("circle").attr("cx", x(0)).attr("cy", rh / 2).attr("r", 3.5).attr("fill", (r) => (r.kept ? C.steel : C.ink));
  g.append("text").attr("class", "val").attr("y", rh / 2).attr("dy", ".35em").attr("x", (r) => x(Math.max(0, r.d)) + 6).text((r) => `${r.next}`);
  g.on("pointermove", (ev, r) => {
    const [px, py] = rel(ev, el.parentElement);
    ctip.show(`<b>${esc(r.u.name)}</b>` +
      `<div class="row"><span>Seats today</span><span>${r.now}</span></div>` +
      `<div class="row"><span>Under this scenario</span><span>${r.next} (${signed(r.d)})</span></div>` +
      `<div class="row"><span>People per MP</span><span>${lakh(r.u[S.base] / r.next)}</span></div>` +
      (r.kept ? `<div class="dim">${keptWhy(r.u)}</div>` : ""), px, py);
  }).on("pointerleave", () => ctip.hide());
}

function table() {
  const rows = [...result].sort((a, b) => b.u.pop2011 - a.u.pop2011);
  const T = (k) => d3.sum(rows, (r) => r[k]);
  const total = T("next");
  const pin = pinned ? (r) => pinned.seats.get(r.u.name) : null;
  const pinCols = pin ? `<th class="pin">Pinned</th><th class="pin">Δ vs pinned</th>` : "";
  const pinCells = (r) => {
    if (!pin) return "";
    const dd = r.next - pin(r);
    return `<td class="pin">${pin(r)}</td><td class="pin ${dd > 0 ? "up" : dd < 0 ? "down" : ""}">${signed(dd)}</td>`;
  };
  const pinTotal = pin ? d3.sum(rows, pin) : 0;
  $("calc-table").innerHTML = `<table><thead><tr><th>State / UT</th><th>Pop. 1971</th><th>Pop. 2011</th><th>Pop. 2026 (proj.)</th><th>Seats today</th><th>Scenario</th><th>Change</th>${pinCols}<th>Women's seats*</th><th>People per MP</th></tr></thead><tbody>` +
    rows.map((r) => `<tr><td>${esc(r.u.name)}${r.kept ? " †" : ""}</td><td>${int(r.u.pop1971)}</td><td>${int(r.u.pop2011)}</td><td>${int(r.u.pop2026)}${r.u.name.startsWith("Dadra") ? " ‡" : ""}</td><td>${r.now}</td><td>${r.next}</td>` +
      `<td class="${r.d > 0 ? "up" : r.d < 0 ? "down" : ""}">${signed(r.d)}</td>${pinCells(r)}<td>${womenSeats(r.next)}</td><td>${int(r.u[S.base] / r.next)}</td></tr>`).join("") +
    `</tbody><tfoot><tr><td>India</td><td>${int(data.india.pop1971)}</td><td>${int(data.india.pop2011)}</td><td>${int(data.india.pop2026)}</td><td>${T("now")}</td><td>${total}</td><td>${signed(T("d"))}</td>` +
    (pin ? `<td class="pin">${pinTotal}</td><td class="pin">${signed(total - pinTotal)}</td>` : "") +
    `<td>${womenTotal(total)}</td><td>${int(data.india[S.base] / total)}</td></tr></tfoot></table>` +
    `<p class="note">${pin ? `Pinned scenario: ${esc(pinned.label)}. ` : ""}* Women's seats per state: about one-third of each state's seats, rounded (Article 330A says "as nearly as may be"), so the states' figures need not add up to the national one-third shown in the total row. ` +
    `† Keeps today's seats by rule. ‡ As published in the projection report (Table 21): 15.4 lakh in 2026 against 5.9 lakh in 2011, far faster growth than any other unit; it doesn't change any result here, since these UTs keep their seats. People per MP uses ${BASE_LABEL[S.base]} population. State 2026 figures are rounded to thousands in the source.</p>`;
}

function drawRegions() {
  const el = regionEl, W = el.clientWidth, narrow = W < 560;
  const total = d3.sum(result, (r) => r.next);
  const reg = REGIONS.map((name) => {
    const rs = result.filter((r) => r.u.region === name);
    return { name, now: d3.sum(rs, (r) => r.now), next: d3.sum(rs, (r) => r.next), members: rs.map((r) => short(r.u.name)),
      pop: d3.sum(rs, (r) => r.u.pop2011) / data.india.pop2011 };
  }).map((r) => ({ ...r, a: r.now / 543 * 100, b: r.next / total * 100 }));
  const south = reg.find((r) => r.name === "South"), north = reg.find((r) => r.name === "North");
  $("regions-lede").innerHTML = `Under the scenario chosen above (${esc(describe())}), the South (${south.members.join(", ")}) would go from <b>${south.a.toFixed(1)}%</b> of Lok Sabha seats to <b>${south.b.toFixed(1)}%</b>, ` +
    `and the North from <b>${north.a.toFixed(1)}%</b> to <b>${north.b.toFixed(1)}%</b>. Change the scenario and these move with it.`;
  $("region-note").textContent = "Regions here: North (Punjab, Haryana, Himachal, Uttarakhand, Uttar Pradesh, Rajasthan, Delhi, Chandigarh, J&K and Ladakh); Central (Madhya Pradesh, Chhattisgarh); East (Bihar, Jharkhand, Odisha, West Bengal, Andaman & Nicobar); Northeast (the eight states); West (Gujarat, Maharashtra, Goa, DNH and Daman & Diu); South (Andhra Pradesh, Telangana, Karnataka, Kerala, Tamil Nadu, Puducherry, Lakshadweep).";

  const M = { t: 8, r: 56, b: 8, l: narrow ? 92 : 120 }, gh = 44;
  const H = M.t + reg.length * gh + M.b;
  const x = d3.scaleLinear().domain([0, d3.max(reg, (r) => Math.max(r.a, r.b)) * 1.05]).range([M.l, W - M.r]);
  const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", "Each region's share of Lok Sabha seats today and under the chosen scenario.");
  const g = svg.selectAll("g").data(reg).join("g").attr("class", "row").attr("transform", (_, i) => `translate(0,${M.t + i * gh})`);
  g.append("rect").attr("class", "hit").attr("width", W).attr("height", gh - 4).attr("rx", 3);
  g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", (gh - 4) / 2).attr("dy", ".35em").attr("text-anchor", "end").text((r) => r.name);
  for (const [k, y, col] of [["a", 4, C.today], ["b", 20, C.accent]]) {
    g.append("rect").attr("x", M.l).attr("y", y).attr("height", 14).attr("rx", 3).attr("fill", col).attr("width", (r) => Math.max(1, x(r[k]) - M.l));
    g.append("text").attr("class", "val").attr("x", (r) => x(r[k]) + 6).attr("y", y + 7).attr("dy", ".35em").text((r) => `${r[k].toFixed(1)}%`);
  }
  g.on("pointermove", (ev, r) => {
    const [px, py] = rel(ev, el.parentElement);
    rtip.show(`<b>${r.name}</b><div class="row"><span>Seats today</span><span>${r.now} (${r.a.toFixed(1)}%)</span></div>` +
      `<div class="row"><span>Scenario</span><span>${r.next} (${r.b.toFixed(1)}%)</span></div>` +
      `<div class="row"><span>Share of 2011 population</span><span>${(r.pop * 100).toFixed(1)}%</span></div><div class="dim">${esc(r.members.join(", "))}</div>`, px, py);
  }).on("pointerleave", () => rtip.hide());
}

// A shared link restores its scenario and opens at the calculator.
const fromHash = decode(location.hash);
if (fromHash) { Object.assign(S, fromHash); syncControls(); interacted = true; }
update();
// Scroll once web fonts have loaded, so the layout doesn't shift under us afterwards.
if (fromHash) document.fonts.ready.then(() => requestAnimationFrame(() => $("calculator").scrollIntoView({ behavior: "instant" })));
onResize(changeEl, () => { drawTileMap(); drawChange(); drawRegions(); });
