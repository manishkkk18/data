// Segmented control with a sliding "active" indicator. Markup:
//   <div class="seg" role="group"><button data-v="a" aria-pressed="true">…</button>…</div>
// The indicator is a span positioned with transform only (no layout work while it moves).
export function segmented(el, onChange) {
  const ind = document.createElement("span");
  ind.className = "seg-ind";
  ind.setAttribute("aria-hidden", "true");
  el.prepend(ind);
  const place = () => {
    const b = el.querySelector('button[aria-pressed="true"]');
    if (!b || !el.offsetParent) return;
    ind.style.width = `${b.offsetWidth}px`;
    ind.style.height = `${b.offsetHeight}px`;
    ind.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
  };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.getAttribute("aria-pressed") === "true") return;
    setPressed(el, b.dataset.v);
    onChange(b.dataset.v);
  });
  new ResizeObserver(place).observe(el);
  el._place = place;
  requestAnimationFrame(() => { place(); requestAnimationFrame(() => el.classList.add("ready")); });
  return place;
}
export function setPressed(el, v) {
  el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === v)));
  el._place?.();
}
