export interface ChromeState {
  hidden: boolean;
  anchor: number;
}

export const SHOWN_CHROME: ChromeState = { hidden: false, anchor: 0 };

const TOP_ZONE = 48;
const HIDE_AFTER = 24;
const SHOW_AFTER = 24;

export function nextChrome(state: ChromeState, offset: number, maxOffset: number): ChromeState {
  if (offset <= TOP_ZONE) return { hidden: false, anchor: offset };
  if (offset > maxOffset) return state;
  const moved = offset - state.anchor;
  if (state.hidden) {
    if (moved <= -SHOW_AFTER) return { hidden: false, anchor: offset };
    return moved > 0 ? { hidden: true, anchor: offset } : state;
  }
  if (moved >= HIDE_AFTER) return { hidden: true, anchor: offset };
  return moved < 0 ? { hidden: false, anchor: offset } : state;
}
