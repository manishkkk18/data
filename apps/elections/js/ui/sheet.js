// Bottom sheet built on <dialog>: showModal() gives the focus trap and Esc to close.
// Also closes on a tap on the backdrop and on a downward swipe of the sheet's handle area.
//   sheet(dialog, { onOpen, onClose }) -> { open(), close() }
import { reduced } from "./motion.js";

export function sheet(dlg, { onOpen, onClose } = {}) {
  const panel = dlg.querySelector(".sheet-panel");
  const grip = dlg.querySelector(".sheet-grip");
  let startY = null, dy = 0;

  function open() {
    onOpen?.();
    dlg.showModal();
    dlg.classList.remove("closing");
  }
  function close() {
    if (!dlg.open) return;
    if (reduced()) { dlg.close(); return; }
    dlg.classList.add("closing");
    setTimeout(() => { dlg.classList.remove("closing"); dlg.close(); panel.style.transform = ""; }, 200);
  }
  dlg.addEventListener("close", () => { panel.style.transform = ""; onClose?.(); });
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  dlg.querySelector("[data-close]")?.addEventListener("click", close);

  grip.addEventListener("pointerdown", (e) => { startY = e.clientY; dy = 0; grip.setPointerCapture(e.pointerId); panel.style.transition = "none"; });
  grip.addEventListener("pointermove", (e) => {
    if (startY == null) return;
    dy = Math.max(0, e.clientY - startY);
    panel.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (startY == null) return;
    startY = null;
    panel.style.transition = "";
    if (dy > 80) close(); else panel.style.transform = "";
  };
  grip.addEventListener("pointerup", end);
  grip.addEventListener("pointercancel", end);
  return { open, close };
}
