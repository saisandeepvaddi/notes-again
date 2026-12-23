export const GROUPS = ["Anywhere", "Notes list", "On a note", "Tabs", "Review"] as const;
export type ShortcutGroup = (typeof GROUPS)[number];

export interface Definition {
  group: ShortcutGroup;
  label: string;
  keys: readonly string[];
  whileTyping?: boolean;
  inPopover?: boolean;
}

const define = <T extends Record<string, Definition>>(map: T) => map;

export const SHORTCUTS = define({
  "app.palette": {
    group: "Anywhere",
    label: "Search and commands",
    keys: ["mod+/", "mod+k", "mod+shift+p", "/"],
  },
  "app.help": { group: "Anywhere", label: "Show keyboard shortcuts", keys: ["?"] },
  "app.new-note": { group: "Anywhere", label: "New note", keys: ["n"] },
  "app.sidebar": { group: "Anywhere", label: "Show or hide the sidebar", keys: ["[", "mod+\\"] },
  "app.open-file": { group: "Anywhere", label: "Open a Markdown file (desktop)", keys: ["mod+o"] },
  "go.notes": { group: "Anywhere", label: "Go to all notes", keys: ["g n"] },
  "go.review": { group: "Anywhere", label: "Go to review", keys: ["g r"] },
  "go.chat": { group: "Anywhere", label: "Go to chat (when AI is on)", keys: ["g c"] },
  "go.organize": { group: "Anywhere", label: "Go to organize", keys: ["g o"] },
  "go.trash": { group: "Anywhere", label: "Go to trash", keys: ["g t"] },
  "go.settings": { group: "Anywhere", label: "Go to settings", keys: ["g s"] },
  "list.next": { group: "Notes list", label: "Next note", keys: ["j"] },
  "list.previous": { group: "Notes list", label: "Previous note", keys: ["k"] },
  "list.open": { group: "Notes list", label: "Open", keys: ["enter"] },
  "list.open-tab": { group: "Notes list", label: "Open in a new tab", keys: ["o"] },
  "list.select": { group: "Notes list", label: "Select or deselect", keys: ["x"] },
  "note.edit": { group: "On a note", label: "Edit", keys: ["e"] },
  "note.read": { group: "On a note", label: "Read", keys: ["r"] },
  "note.source": { group: "On a note", label: "Markdown source", keys: ["m"] },
  "note.title": { group: "On a note", label: "Edit the title", keys: ["t"] },
  "note.copy": { group: "On a note", label: "Copy as Markdown", keys: ["c"] },
  "note.back": { group: "On a note", label: "Back to the list", keys: ["u"] },
  "note.trash": {
    group: "On a note",
    label: "Move to trash (asks first)",
    keys: ["mod+backspace"],
    whileTyping: false,
  },
  "note.zen": { group: "On a note", label: "Zen mode", keys: ["mod+shift+f"] },
  "tabs.new": { group: "Tabs", label: "New tab with an empty note", keys: ["alt+t"] },
  "tabs.close": { group: "Tabs", label: "Close the tab", keys: ["alt+w"] },
  "tabs.previous": { group: "Tabs", label: "Previous tab", keys: ["alt+["] },
  "tabs.next": { group: "Tabs", label: "Next tab", keys: ["alt+]"] },
  "tabs.side": { group: "Tabs", label: "Move the tab to the other side", keys: ["alt+\\"] },
  "review.reveal": { group: "Review", label: "Show the note", keys: ["space"] },
  "review.again": { group: "Review", label: "Rate: Again", keys: ["1"], inPopover: true },
  "review.hard": { group: "Review", label: "Rate: Hard", keys: ["2"], inPopover: true },
  "review.good": { group: "Review", label: "Rate: Good", keys: ["3"], inPopover: true },
  "review.easy": { group: "Review", label: "Rate: Easy", keys: ["4"], inPopover: true },
  "review.skip": { group: "Review", label: "Skip", keys: ["s"] },
  "review.undo": { group: "Review", label: "Undo the last rating", keys: ["z"] },
  "review.edit": { group: "Review", label: "Open the note to edit", keys: ["e"] },
});

export type ShortcutId = keyof typeof SHORTCUTS;
export const SHORTCUT_IDS = Object.keys(SHORTCUTS) as ShortcutId[];

export const FIXED: { group: ShortcutGroup; label: string; keys: string }[] = [
  { group: "On a note", label: "Find in the editor", keys: "mod+f" },
  { group: "On a note", label: "Leave the editor so single keys work", keys: "escape" },
  { group: "Notes list", label: "Clear the selection", keys: "escape" },
  { group: "Tabs", label: "Jump to a tab (1 to 9)", keys: "alt+1" },
  { group: "Tabs", label: "New tab (desktop app)", keys: "mod+t" },
  { group: "Tabs", label: "Close the tab (desktop app)", keys: "mod+w" },
];

export type Overrides = Partial<Record<ShortcutId, string[]>>;

export const bindingsFor = (id: ShortcutId, overrides: Overrides): readonly string[] =>
  overrides[id] ?? SHORTCUTS[id].keys;

interface KeyLike {
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const CODES: Record<string, string> = {
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Slash: "/",
};

export function chordOf(event: KeyLike): string | null {
  if (
    ["Shift", "Control", "Alt", "Meta", "CapsLock", "Dead", "AltGraph"].includes(event.key) &&
    !event.altKey
  )
    return null;
  if (["Shift", "Control", "Alt", "Meta", "AltGraph"].includes(event.key)) return null;
  const mod = event.metaKey || event.ctrlKey;
  let key = event.key === " " ? "space" : event.key.toLowerCase();
  if (event.altKey) {
    const physical = /^(?:Key|Digit)(.)$/.exec(event.code)?.[1] ?? CODES[event.code];
    if (physical) key = physical.toLowerCase();
  }
  const shiftMatters = key.length > 1 || /\p{L}/u.test(key) || mod;
  return [
    mod ? "mod" : "",
    event.altKey ? "alt" : "",
    event.shiftKey && shiftMatters ? "shift" : "",
    key,
  ]
    .filter(Boolean)
    .join("+");
}

const NAMES: Record<string, string> = {
  escape: "Esc",
  enter: "Enter",
  backspace: "⌫",
  space: "Space",
  arrowup: "↑",
  arrowdown: "↓",
  arrowleft: "←",
  arrowright: "→",
};

export function formatBinding(binding: string, mac: boolean): string {
  const modifiers: Record<string, string> = mac
    ? { mod: "⌘", alt: "⌥", shift: "⇧" }
    : { mod: "Ctrl", alt: "Alt", shift: "Shift" };
  return binding
    .split(" ")
    .map((chord) => {
      const parts = chord.split("+");
      const key = parts.pop() ?? "";
      const label = NAMES[key] ?? (parts.length ? key.toUpperCase() : key);
      return [...parts.map((part) => modifiers[part] ?? part), label].join(
        mac && parts.length ? "" : "+",
      );
    })
    .join(" then ");
}

const MODIFIER_WORDS: Record<string, string> = {
  mod: "ctrl cmd command",
  alt: "alt option",
  shift: "shift",
};

export function matchesShortcut(
  query: string,
  group: string,
  label: string,
  bindings: readonly string[],
  mac: boolean,
): boolean {
  const keys = bindings.flatMap((binding) => [
    binding,
    formatBinding(binding, mac),
    ...binding.split(/[+ ]/).map((part) => MODIFIER_WORDS[part] ?? ""),
  ]);
  const text = [group, label, ...keys].join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

export function highlightParts(text: string, query: string): { text: string; hit: boolean }[] {
  const lower = text.toLowerCase();
  const hits = Array.from({ length: text.length }, () => false);
  for (const word of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + 1)) {
      hits.fill(true, at, at + word.length);
    }
  }
  const parts: { text: string; hit: boolean }[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const last = parts[parts.length - 1];
    if (last && last.hit === hits[index]) last.text += text[index];
    else parts.push({ text: text[index], hit: hits[index] });
  }
  return parts;
}

export function keyMatches(binding: string, query: string, mac: boolean): boolean {
  const text = [
    binding,
    formatBinding(binding, mac),
    ...binding.split(/[+ ]/).map((part) => MODIFIER_WORDS[part] ?? ""),
  ]
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .some((word) => word !== "" && text.includes(word));
}

const overlaps = (a: ShortcutGroup, b: ShortcutGroup) =>
  a === b ||
  a === "Anywhere" ||
  b === "Anywhere" ||
  (a === "Tabs" && b === "On a note") ||
  (a === "On a note" && b === "Tabs");

const clashes = (a: string, b: string) => a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);

export function conflictsFor(id: ShortcutId, binding: string, overrides: Overrides): ShortcutId[] {
  return SHORTCUT_IDS.filter(
    (other) =>
      other !== id &&
      overlaps(SHORTCUTS[id].group, SHORTCUTS[other].group) &&
      bindingsFor(other, overrides).some((existing) => clashes(existing, binding)),
  );
}

export function assign(id: ShortcutId, binding: string, overrides: Overrides): Overrides {
  const next: Overrides = { ...overrides, [id]: [binding] };
  for (const other of conflictsFor(id, binding, overrides)) {
    next[other] = bindingsFor(other, overrides).filter((existing) => !clashes(existing, binding));
  }
  return next;
}

export function sanitizeOverrides(value: unknown): Overrides {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([id, keys]) =>
        id in SHORTCUTS && Array.isArray(keys) && keys.every((key) => typeof key === "string"),
    ),
  );
}
