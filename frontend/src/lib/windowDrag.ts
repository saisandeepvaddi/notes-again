const CONTROLS =
  'button, a, input, select, textarea, label, [role="button"], [role="tab"], [role="radio"], [draggable="true"], [contenteditable="true"]';

export function dragsWindow(target: Element): boolean {
  if (target.closest(CONTROLS)) return false;
  return (
    target.hasAttribute("data-window-drag-self") || target.closest("[data-window-drag]") !== null
  );
}
