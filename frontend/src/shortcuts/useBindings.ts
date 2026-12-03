import { bindingsFor, formatBinding, type ShortcutId } from "./registry";
import { overridesStore } from "./store";
import { IS_MAC } from "./useShortcuts";

export function useShortcutLabel(id: ShortcutId): string | undefined {
  const overrides = overridesStore.useValue();
  const first = bindingsFor(id, overrides)[0];
  return first ? formatBinding(first, IS_MAC) : undefined;
}
