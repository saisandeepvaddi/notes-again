const CONTROLS =
  'button, a, input, select, textarea, label, [role="button"], [role="tab"], [role="radio"], [draggable="true"], [contenteditable="true"]';

const EDGE = 16;

export function dragsWindow(target: Element, y: number): boolean {
  if (target.closest(CONTROLS)) return false;
  return (
    y < EDGE ||
    target.hasAttribute("data-window-drag-self") ||
    target.closest("[data-window-drag]") !== null
  );
}
