// Motion helpers shared by India Votes pages. Everything respects prefers-reduced-motion:
// durations drop to 0, so every transition and count becomes instant.
const mq = matchMedia("(prefers-reduced-motion: reduce)");
let still = 0;
export const reduced = () => mq.matches;
/** Transition length in ms: `ms` normally, 0 under reduced motion or inside instantly(). */
export const dur = (ms = 350) => (mq.matches || still ? 0 : ms);
/** Run `fn` with every transition instant (first paint: nothing to animate from). */
export function instantly(fn) { still += 1; try { return fn(); } finally { still -= 1; } }
export const EASE = d3.easeCubicOut;

/** A named, interruptible D3 transition on `sel`, so rapid changes cut over cleanly. */
export const tr = (sel, name = "u", ms = 350, delay = 0) =>
  sel.interrupt(name).transition(name).duration(dur(ms)).delay(dur(ms) ? delay : 0).ease(EASE);

/**
 * Counts numbers in `root` from their previous values to new ones. Mark each number as
 * <span class="tw" data-k="key" data-v="123.4" data-f="int|x1|p1|r1|lakh">…</span>; `memo`
 * keeps the last shown value per key between renders (the DOM may be rebuilt in between).
 */
const FMT = {
  int: (v) => Math.round(v).toLocaleString("en-IN"),
  x1: (v) => `${v.toFixed(1)}×`,
  r1: (v) => v.toFixed(1),
  p1: (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`,
  s0: (v) => { const r = Math.round(v); return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : "0"; },
  lakh: (v) => (v / 1e5).toFixed(1),
};
export function countUp(root, memo) {
  root.querySelectorAll(".tw").forEach((el) => {
    const k = el.dataset.k, to = +el.dataset.v, f = FMT[el.dataset.f] || FMT.int;
    const from = memo.has(k) ? memo.get(k) : to;
    memo.set(k, to);
    if (from === to || !dur()) { el.textContent = f(to); return; }
    const i = d3.interpolateNumber(from, to);
    el.textContent = f(from);
    d3.select(el).interrupt("n").transition("n").duration(dur(380)).ease(EASE)
      .tween("text", () => (t) => { el.textContent = f(i(t)); });
  });
}
export const tw = (k, v, f = "int") => `<span class="tw" data-k="${k}" data-v="${v}" data-f="${f}">${FMT[f](v)}</span>`;

/** Fade sections up once as they enter the viewport (no-op with reduced motion). */
export function reveal(selector) {
  const els = document.querySelectorAll(selector);
  if (mq.matches || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add("in");
    io.unobserve(e.target);
  }), { rootMargin: "0px 0px -8% 0px" });
  els.forEach((el) => { el.classList.add("reveal"); io.observe(el); });
}

/** Run `fn` at most once per animation frame (for slider drags, scroll). */
export function rafThrottle(fn) {
  let queued = false, last;
  return (...args) => {
    last = args;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; fn(...last); });
  };
}
