// Sticky-nav helpers: a thin bar showing progress through the current section, and the
// nav link for that section marked aria-current. Scroll work is rAF-throttled and the bar
// moves with transform only.
import { rafThrottle } from "./motion.js";

export function sectionProgress(bar, nav, sectionIds) {
  const sections = sectionIds.map((id) => document.getElementById(id)).filter(Boolean);
  const links = new Map([...nav.querySelectorAll('a[href^="#"]')].map((a) => [a.getAttribute("href").slice(1), a]));
  const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || 56;
  const update = rafThrottle(() => {
    const y = header + 1;
    let cur = null;
    for (const s of sections) { const r = s.getBoundingClientRect(); if (r.top <= y && r.bottom > y) cur = { s, r }; }
    for (const [id, a] of links) a.toggleAttribute("aria-current", cur?.s.id === id);
    const p = cur ? Math.min(1, Math.max(0, (y - cur.r.top) / Math.max(1, cur.r.height - innerHeight + y))) : 0;
    bar.style.transform = `scaleX(${p})`;
    bar.style.opacity = cur ? "1" : "0";
  });
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  update();
}
