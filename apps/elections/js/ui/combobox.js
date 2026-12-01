// Accessible "find" combobox (ARIA 1.2 pattern: an input with a popup listbox).
//   combobox(input, listbox, items, { onSelect(item|null), label(item), match(item, q) })
// Keyboard: ↓/↑ move, Enter picks, Esc closes (a second Esc clears), Home/End in the list.
export function combobox(input, list, items, { onSelect, label = (x) => x.label, match }) {
  let open = false, active = -1, shown = [];
  const id = list.id;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", id);
  input.setAttribute("aria-expanded", "false");
  list.setAttribute("role", "listbox");
  const m = match || ((x, q) => label(x).toLowerCase().includes(q));

  function render() {
    const q = input.value.trim().toLowerCase();
    shown = items.filter((x) => !q || m(x, q));
    list.innerHTML = shown.length
      ? shown.map((x, i) => `<li role="option" id="${id}-${i}" aria-selected="${i === active}">${label(x)}</li>`).join("")
      : `<li class="empty" role="option" aria-disabled="true">No match</li>`;
    input.setAttribute("aria-activedescendant", active >= 0 ? `${id}-${active}` : "");
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }
  function setOpen(v) {
    open = v; list.hidden = !v; input.setAttribute("aria-expanded", String(v));
    if (!v) { active = -1; input.setAttribute("aria-activedescendant", ""); }
  }
  function pick(i) {
    const x = shown[i];
    if (!x) return;
    input.value = label(x);
    setOpen(false);
    onSelect(x);
  }
  input.addEventListener("input", () => {
    setOpen(true);
    const q = input.value.trim().toLowerCase();
    active = items.some((x) => !q || m(x, q)) ? 0 : -1;
    render();
  });
  input.addEventListener("focus", () => { input.select(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!open) setOpen(true); active = Math.min(shown.length - 1, active + 1); render(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); render(); }
    else if (e.key === "Home" && open) { e.preventDefault(); active = 0; render(); }
    else if (e.key === "End" && open) { e.preventDefault(); active = shown.length - 1; render(); }
    else if (e.key === "Enter") { if (open && active >= 0) { e.preventDefault(); pick(active); } }
    else if (e.key === "Escape") { if (open) setOpen(false); else { input.value = ""; onSelect(null); } }
  });
  list.addEventListener("pointerdown", (e) => e.preventDefault()); // keep focus in the input
  list.addEventListener("click", (e) => {
    const li = e.target.closest("li[id]");
    if (li) pick(+li.id.slice(id.length + 1));
  });
  input.addEventListener("blur", () => setOpen(false));
  setOpen(false);
  return {
    set(x) { input.value = x ? label(x) : ""; },
  };
}
